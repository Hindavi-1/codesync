import { useCallback, useEffect, useRef, useState } from 'react';
import { SIGNAL_URL } from '../lib/constants.js';
import { getToken } from '../api/client.js';

// A public STUN server is enough to discover our addresses; media then flows peer-to-peer.
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

/**
 * Voice/video calling for one room, over WebRTC.
 *
 * The room is already collaborative, so there is no separate "join" step: the call starts lazily
 * the first time a device button is pressed (mic / camera / screen). Nothing is captured before that.
 *
 * The call is a full mesh: every participant holds one RTCPeerConnection per other participant.
 * Media never touches the server — only SDP offers/answers and ICE candidates are relayed through
 * the `/signal/<roomId>` WebSocket (see server/src/sync/signalServer.js). Peer ids are the Yjs
 * awareness clientIDs, so presence avatars and call tiles line up. The peer that arrives *last*
 * sends the offer, which avoids offer "glare".
 *
 * While connected we publish a `call` field on the awareness state ({ mic, cam, screen }) so other
 * users in the room can see who is in the call and get notified when someone starts one.
 *
 * Returns { inCall, localStream, screenStream, remotes, micOn, camOn, screenOn, error,
 *           leave, toggleMic, toggleCam, toggleScreen }.
 */
export function useCall(roomId, awareness) {
  const [inCall, setInCall] = useState(false);
  const [localStream, setLocalStream] = useState(null);   // our mic + camera tracks, added on demand
  const [screenStream, setScreenStream] = useState(null); // set while screen sharing
  const [remotes, setRemotes] = useState([]);             // [{ pid, stream }]
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [error, setError] = useState('');

  const wsRef = useRef(null);
  const pcsRef = useRef(new Map());    // pid -> RTCPeerConnection
  const localRef = useRef(null);       // MediaStream we own (mic + camera)
  const camTrackRef = useRef(null);    // the camera video track (restored after screen share)
  const screenTrackRef = useRef(null); // the active screen-share track
  const screenStreamRef = useRef(null);
  const inCallRef = useRef(false);
  const micOnRef = useRef(false);
  const camOnRef = useRef(false);
  const screenOnRef = useRef(false);

  // Tell the room what we are doing, so peers can render our tile and show a "joined" notice.
  const publishPresence = () => {
    awareness?.setLocalStateField('call', inCallRef.current
      ? { mic: micOnRef.current, cam: camOnRef.current, screen: screenOnRef.current }
      : null);
  };

  const sendSig = (to, payload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'sig', to, payload }));
  };

  const dropPeer = (pid) => {
    const pc = pcsRef.current.get(pid);
    if (pc) { try { pc.close(); } catch { /* already closed */ } pcsRef.current.delete(pid); }
    setRemotes((list) => (list.some((r) => r.pid === pid) ? list.filter((r) => r.pid !== pid) : list));
  };

  // One RTCPeerConnection per peer, seeded with our current tracks.
  const ensurePc = (pid) => {
    let pc = pcsRef.current.get(pid);
    if (pc) return pc;
    pc = new RTCPeerConnection(ICE);
    pcsRef.current.set(pid, pc);
    for (const track of localRef.current.getTracks()) pc.addTrack(track, localRef.current);
    pc.onicecandidate = (e) => { if (e.candidate) sendSig(pid, { cand: e.candidate }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0];
      setRemotes((list) => [...list.filter((r) => r.pid !== pid), { pid, stream }]);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') dropPeer(pid);
    };
    return pc;
  };

  const makeOffer = async (pid) => {
    try {
      const pc = ensurePc(pid);
      await pc.setLocalDescription(await pc.createOffer());
      sendSig(pid, { sdp: pc.localDescription });
    } catch { dropPeer(pid); }
  };

  const onSignal = async (from, payload) => {
    if (payload?.sdp) {
      const pc = ensurePc(from);
      await pc.setRemoteDescription(payload.sdp);
      if (payload.sdp.type === 'offer') {
        await pc.setLocalDescription(await pc.createAnswer());
        sendSig(from, { sdp: pc.localDescription });
      }
    } else if (payload?.cand) {
      const pc = pcsRef.current.get(from) || ensurePc(from);
      try { await pc.addIceCandidate(payload.cand); } catch { /* candidate arrived before its description */ }
    }
  };

  const onServerMessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    // We just registered: offer to everyone already in the call (we are the newcomer).
    if (msg.t === 'welcome') { for (const pid of msg.peers) makeOffer(pid); }
    // Someone else joined; they will offer to us, so we simply wait.
    else if (msg.t === 'left') dropPeer(msg.pid);
    else if (msg.t === 'sig') onSignal(msg.from, msg.payload);
  };

  // Re-offer to every connected peer (used after adding a track late, e.g. camera switched on).
  const renegotiate = async () => {
    for (const pid of [...pcsRef.current.keys()]) {
      const pc = pcsRef.current.get(pid);
      try {
        await pc.setLocalDescription(await pc.createOffer());
        sendSig(pid, { sdp: pc.localDescription });
      } catch { /* peer went away */ }
    }
  };

  // Close the signaling socket and every peer connection without touching React state.
  const dropAll = () => {
    for (const pid of [...pcsRef.current.keys()]) dropPeer(pid);
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) { ws.onclose = null; try { ws.close(); } catch { /* already closing */ } }
  };

  // Stop the camera/mic (and screen share) and forget the local stream.
  const stopLocal = () => {
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    camTrackRef.current = null;
    setLocalStream(null);
  };

  const stopScreenShare = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    screenTrackRef.current = null;
    const cam = camTrackRef.current;
    for (const pc of pcsRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (sender && cam) sender.replaceTrack(cam);
    }
    if (cam) cam.enabled = camOnRef.current;
    screenOnRef.current = false;
    setScreenOn(false);
    setScreenStream(null);
  }, []);

  // Open the signaling socket and register with our awareness clientID. Idempotent: the first
  // device button press calls it, later presses reuse the same connection.
  const ensureConnected = useCallback(async () => {
    if (wsRef.current) return true;
    const pid = String(awareness?.clientID ?? '');
    if (!pid) { setError('Still connecting to the room — try again in a moment.'); return false; }
    if (!navigator.mediaDevices?.getUserMedia) { setError('This browser does not support camera or microphone access.'); return false; }
    setError('');

    // One stream we own; device tracks are added to it as the user switches them on.
    const stream = new MediaStream();
    localRef.current = stream;
    setLocalStream(stream);

    const ws = new WebSocket(`${SIGNAL_URL}/${roomId}`, ['bearer', getToken()]);
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', pid }));
    ws.onmessage = onServerMessage;
    // An unexpected close (server/network) ends the call; our own leave() nulls this handler first.
    ws.onclose = () => {
      if (!inCallRef.current) return;
      inCallRef.current = false;
      dropAll();
      stopScreenShare();
      stopLocal();
      setInCall(false);
      setRemotes([]);
      micOnRef.current = false; setMicOn(false);
      camOnRef.current = false; setCamOn(false);
      publishPresence();
      setError('Disconnected from the call.');
    };
    inCallRef.current = true;
    setInCall(true);
    publishPresence();
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awareness, roomId, stopScreenShare]);

  const leave = useCallback(() => {
    inCallRef.current = false;
    dropAll();
    stopScreenShare();
    stopLocal();
    setInCall(false);
    setRemotes([]);
    micOnRef.current = false; setMicOn(false);
    camOnRef.current = false; setCamOn(false);
    publishPresence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopScreenShare]);

  useEffect(() => () => {
    inCallRef.current = false;
    dropAll();
    localRef.current?.getTracks().forEach((t) => t.stop());
    awareness?.setLocalStateField('call', null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMic = useCallback(async () => {
    const s = localRef.current;
    const track = s?.getAudioTracks()[0];
    // Not in the call yet: this press starts it and turns the microphone on.
    if (!track) {
      let mic;
      try { mic = (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks()[0]; }
      catch { setError('Microphone is not available.'); return; }
      if (!(await ensureConnected())) { mic.stop(); return; }
      mic.enabled = true;
      localRef.current.addTrack(mic);
      for (const pc of pcsRef.current.values()) pc.addTrack(mic, localRef.current);
      await renegotiate();
      micOnRef.current = true;
      setMicOn(true);
      publishPresence();
      return;
    }
    const next = !micOnRef.current;
    track.enabled = next;
    micOnRef.current = next;
    setMicOn(next);
    publishPresence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensureConnected]);

  const toggleCam = useCallback(async () => {
    const s = localRef.current;
    const track = s?.getVideoTracks()[0];
    // Not in the call yet: this press starts it and turns the camera on.
    if (!track) {
      let cam;
      try { cam = (await navigator.mediaDevices.getUserMedia({ video: true })).getVideoTracks()[0]; }
      catch { setError('Camera is not available.'); return; }
      if (!(await ensureConnected())) { cam.stop(); return; }
      cam.enabled = true;
      camTrackRef.current = cam;
      localRef.current.addTrack(cam);
      for (const pc of pcsRef.current.values()) pc.addTrack(cam, localRef.current);
      await renegotiate();
      camOnRef.current = true;
      setCamOn(true);
      publishPresence();
      return;
    }
    const next = !camOnRef.current;
    track.enabled = next;
    camOnRef.current = next;
    setCamOn(next);
    publishPresence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensureConnected]);

  const toggleScreen = useCallback(async () => {
    if (screenOnRef.current) { stopScreenShare(); publishPresence(); return; }
    let display;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: true });
    } catch { return; } // the user cancelled the picker
    if (!(await ensureConnected())) { display.getTracks().forEach((t) => t.stop()); return; }
    const track = display.getVideoTracks()[0];
    screenTrackRef.current = track;
    screenStreamRef.current = display;
    if (camTrackRef.current) camTrackRef.current.enabled = false;

    const senders = [...pcsRef.current.values()]
      .map((pc) => pc.getSenders().find((s) => s.track && s.track.kind === 'video'))
      .filter(Boolean);
    if (senders.length) {
      for (const sender of senders) await sender.replaceTrack(track);
    } else {
      // No video track existed yet: add the screen track and renegotiate.
      const stream = new MediaStream([track, ...(localRef.current?.getAudioTracks() || [])]);
      for (const pc of pcsRef.current.values()) pc.addTrack(track, stream);
      await renegotiate();
    }
    track.onended = () => { stopScreenShare(); publishPresence(); }; // the browser's own "Stop sharing" button
    screenOnRef.current = true;
    setScreenOn(true);
    setScreenStream(display);
    publishPresence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensureConnected, stopScreenShare]);

  return { inCall, localStream, screenStream, remotes, micOn, camOn, screenOn, error, leave, toggleMic, toggleCam, toggleScreen };
}
