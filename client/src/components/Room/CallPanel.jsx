import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Video as VideoIcon, VideoOff, ScreenShare, ScreenShareOff, PhoneOff, TriangleAlert, X, Minus, Plus, Maximize } from 'lucide-react';

// <video> needs its media stream attached imperatively (there is no srcObject attribute).
// Inline `style` is only used by the enlarged stage, where zoom scales the video up.
function Video({ stream, muted, mirror, style }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.srcObject = stream || null;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={mirror ? 'mirror' : ''} style={style} />;
}

const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// One participant: their video if we have it, otherwise an avatar placeholder while they connect
// (or when their camera is off). A small badge shows their mic / camera / screen-share state.
function Tile({ stream, label, color, muted, mirror, call, onExpand }) {
  return (
    <div
      className={`call-tile${stream ? '' : ' empty'}`}
      onClick={stream ? onExpand : undefined}
      title={stream ? `${label} — click to enlarge` : label}
    >
      {stream
        ? <Video stream={stream} muted={muted} mirror={mirror} />
        : <div className="call-tile-avatar" style={color ? { background: color } : undefined}>{initial(label)}</div>}
      {stream && <button className="call-expand" onClick={(e) => { e.stopPropagation(); onExpand(); }} title="Enlarge"><Maximize size={12} /></button>}
      <span className="call-name" style={color ? { background: color } : undefined}>{label}</span>
      <span className="call-flags" title="Audio / video / screen share">
        {call?.mic ? <Mic size={11} /> : <MicOff size={11} />}
        {call?.cam ? <VideoIcon size={11} /> : null}
        {call?.screen ? <ScreenShare size={11} /> : null}
      </span>
    </div>
  );
}

/**
 * Call controls for the room header. The room is already collaborative, so there is no "join" step:
 * pressing the microphone or camera button starts the call and turns that device on. Each button is
 * highlighted while its device is live.
 */
export function CallControls({ call }) {
  const { inCall, micOn, camOn, screenOn, error, leave, toggleMic, toggleCam, toggleScreen } = call;
  return (
    <div className="call-cluster">
      <button className={`call-head-btn${micOn ? ' on' : ''}`} onClick={toggleMic} title={micOn ? 'Turn microphone off' : 'Turn microphone on'} aria-pressed={micOn}>{micOn ? <Mic size={18} /> : <MicOff size={18} />}</button>
      <button className={`call-head-btn${camOn ? ' on' : ''}`} onClick={toggleCam} title={camOn ? 'Turn camera off' : 'Turn camera on'} aria-pressed={camOn}>{camOn ? <VideoIcon size={18} /> : <VideoOff size={18} />}</button>
      <button className={`call-head-btn${screenOn ? ' on' : ''}`} onClick={toggleScreen} title={screenOn ? 'Stop sharing your screen' : 'Share your screen'} aria-pressed={screenOn}>{screenOn ? <ScreenShareOff size={18} /> : <ScreenShare size={18} />}</button>
      {inCall && <button className="call-head-btn leave" onClick={leave} title="Leave the call"><PhoneOff size={18} /></button>}
      {error && <span className="call-error" title={error}><TriangleAlert size={16} /></span>}
    </div>
  );
}

/**
 * Participant panel for the right sidebar: one tile per person in the call (from the room's awareness
 * `call` field) with their live video, or an avatar placeholder until their stream arrives.
 *
 * Any tile can be enlarged into a large overlay (click it or the enlarge button) with zoom + fullscreen,
 * which is what makes a shared screen readable.
 *
 * `peers` is the room's presence list; `myId` is our awareness clientID (so we render our own tile).
 */
export default function CallPanel({ call, peers, me, myId }) {
  const { localStream, screenStream, remotes, screenOn, error, leave } = call;
  const [stagePid, setStagePid] = useState(null); // clientId of the enlarged tile
  const [zoom, setZoom] = useState(1);            // 1 = fit; >1 scales the video up inside a scrollable stage
  const stageRef = useRef(null);

  const localPreview = screenOn && screenStream ? screenStream : localStream;
  // The awareness list includes us, so this is everyone currently in the call.
  const tiles = peers.filter((p) => p.call).map((p) => {
    const isMine = String(p.clientId) === String(myId);
    return {
      pid: String(p.clientId),
      stream: isMine ? localPreview : (remotes.find((r) => String(r.pid) === String(p.clientId))?.stream || null),
      label: isMine ? `${me?.name || 'You'} (you)` : (p.name || 'Guest'),
      color: isMine ? me?.color : p.color,
      mine: isMine,
      call: p.call,
    };
  });

  const stageTile = stagePid ? tiles.find((t) => t.pid === stagePid) : null;
  const stageStream = stageTile?.stream || null;
  const stageMirror = !!stageTile?.mine && !screenOn;

  // Close the enlarged view if its peer leaves (or their screen share ends and we lose the stream).
  useEffect(() => { if (stagePid && !stageStream) setStagePid(null); }, [stagePid, stageStream]);
  useEffect(() => {
    if (!stagePid) return;
    const onKey = (e) => { if (e.key === 'Escape') setStagePid(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stagePid]);

  const openStage = (pid) => { setZoom(1); setStagePid(pid); };
  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.();
  };

  return (
    <div className="call-pane">
      <div className="call-pane-head">
        <span className="call-pane-title">Call</span>
        <span className="call-pane-count">{tiles.length} in call</span>
        <span className="panel-spacer" />
        <button className="panel-x" onClick={leave} title="Leave the call"><X size={15} /></button>
      </div>
      <div className="call-tiles">
        {tiles.map((t) => (
          <Tile
            key={t.pid}
            stream={t.stream}
            label={t.label}
            color={t.color}
            call={t.call}
            muted={t.mine}
            mirror={t.mine && !screenOn}
            onExpand={() => openStage(t.pid)}
          />
        ))}
      </div>
      {error && <div className="call-error-bar">{error}</div>}

      {stageStream && (
        <div className="call-stage-backdrop" onClick={() => setStagePid(null)}>
          <div className="call-stage" ref={stageRef} onClick={(e) => e.stopPropagation()}>
            <div className="call-stage-head">
              <span className="call-stage-title">{stageTile.label}</span>
              <div className="call-stage-tools">
                <button className="call-btn" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))} title="Zoom out"><Minus size={15} /></button>
                <span className="call-zoom">{Math.round(zoom * 100)}%</span>
                <button className="call-btn" onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))} title="Zoom in"><Plus size={15} /></button>
                <button className="call-btn" onClick={() => setZoom(1)} title="Reset zoom">Fit</button>
                <button className="call-btn" onClick={toggleFullscreen} title="Fullscreen"><Maximize size={15} /></button>
                <button className="call-btn" onClick={() => setStagePid(null)} title="Close (Esc)"><X size={15} /></button>
              </div>
            </div>
            <div className="call-stage-body">
              {/* Muted: the tile behind the overlay keeps playing the audio, so we don't double it up. */}
              <Video
                stream={stageStream}
                muted
                mirror={stageMirror}
                style={zoom !== 1 ? { width: `${zoom * 100}%`, maxWidth: 'none', maxHeight: 'none', height: 'auto' } : undefined}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
