import { useEffect, useRef, useState } from 'react';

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

function Tile({ stream, label, color, muted, mirror, onExpand }) {
  return (
    <div className="call-tile" onClick={onExpand} title={`${label} — click to enlarge`}>
      <Video stream={stream} muted={muted} mirror={mirror} />
      <button className="call-expand" onClick={onExpand} title="Enlarge">⤢</button>
      <span className="call-name" style={color ? { background: color } : undefined}>{label}</span>
    </div>
  );
}

/**
 * Floating call bar (bottom-right). Until you join it is a single "Join call" pill, so the
 * camera and mic are never touched without an explicit click. Once joined it shows a draggable
 * panel of participant tiles (your preview + one per remote peer) and mic / camera / screen / leave controls.
 *
 * Any tile can be enlarged into a large overlay (click it or the ⤢ button) with zoom + fullscreen,
 * which is what makes a shared screen readable.
 *
 * `call` is the useCall result; `peers` is the room's presence list (awareness) used for names.
 */
export default function CallBar({ call, peers, me }) {
  const { joined, localStream, screenStream, remotes, micOn, camOn, screenOn, error, join, leave, toggleMic, toggleCam, toggleScreen } = call;
  const [pos, setPos] = useState(null);        // {x, y} top-left once dragged; null = anchored bottom-right
  const [stagePid, setStagePid] = useState(null); // 'me' | remote pid | null — which tile is enlarged
  const [zoom, setZoom] = useState(1);         // 1 = fit; >1 scales the video up inside a scrollable stage
  const panelRef = useRef(null);
  const stageRef = useRef(null);

  const nameFor = (pid) => peers.find((p) => String(p.clientId) === String(pid))?.name || 'Guest';
  const colorFor = (pid) => peers.find((p) => String(p.clientId) === String(pid))?.color || 'var(--muted)';
  const count = remotes.length + 1;

  // Resolve the enlarged stream from live state so it stays correct if the peer toggles camera/screen.
  const localPreview = screenOn && screenStream ? screenStream : localStream;
  const localLabel = `${me?.name || 'You'} (you)`;
  const stageRemote = stagePid && stagePid !== 'me' ? remotes.find((r) => r.pid === stagePid) : null;
  const stageStream = stagePid === 'me' ? localPreview : stageRemote?.stream;
  const stageLabel = stagePid === 'me' ? localLabel : (stageRemote ? nameFor(stagePid) : '');
  const stageMirror = stagePid === 'me' ? !screenOn : false;

  const openStage = (pid) => { setZoom(1); setStagePid(pid); };

  // Close the enlarged view if its peer leaves or the call ends.
  useEffect(() => { if (stagePid && !stageStream) setStagePid(null); }, [stagePid, stageStream]);
  useEffect(() => { if (!joined) setStagePid(null); }, [joined]);
  useEffect(() => {
    if (!stagePid) return;
    const onKey = (e) => { if (e.key === 'Escape') setStagePid(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stagePid]);

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.();
  };

  // Drag the panel by its header (pointer capture, like the Splitter).
  const onDragStart = (e) => {
    const rect = panelRef.current.getBoundingClientRect();
    const origin = pos || { x: rect.left, y: rect.top };
    const sx = e.clientX;
    const sy = e.clientY;
    const el = e.currentTarget;
    el.setPointerCapture?.(e.pointerId);
    const move = (ev) => setPos({
      x: Math.max(8, Math.min(window.innerWidth - 120, origin.x + ev.clientX - sx)),
      y: Math.max(8, Math.min(window.innerHeight - 60, origin.y + ev.clientY - sy)),
    });
    const up = () => {
      el.releasePointerCapture?.(e.pointerId);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };

  if (!joined) {
    return (
      <div className="callbar call-pill">
        <span className="call-status">👥 {peers.length} online</span>
        <button className="call-btn join" onClick={join} title="Join the voice / video call">📞 Join call</button>
        {error && <span className="call-error" title={error}>⚠</span>}
      </div>
    );
  }

  return (
    <>
      <div ref={panelRef} className={`callbar call-panel${pos ? ' placed' : ''}`} style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}>
        <div className="call-head" onPointerDown={onDragStart}>
          <span className="call-title">Call</span>
          <span className="call-status">{count} in call</span>
        </div>
        <div className="call-tiles">
          {localPreview && (
            <Tile stream={localPreview} label={localLabel} color={me?.color} muted mirror={!screenOn} onExpand={() => openStage('me')} />
          )}
          {remotes.map((r) => (
            <Tile key={r.pid} stream={r.stream} label={nameFor(r.pid)} color={colorFor(r.pid)} onExpand={() => openStage(r.pid)} />
          ))}
        </div>
        {error && <div className="call-error-bar">{error}</div>}
        <div className="call-controls">
          <button className={`call-btn${micOn ? '' : ' off'}`} onClick={toggleMic} title={micOn ? 'Mute microphone' : 'Unmute microphone'}>{micOn ? '🎤' : '🔇'}</button>
          <button className={`call-btn${camOn ? '' : ' off'}`} onClick={toggleCam} title={camOn ? 'Turn camera off' : 'Turn camera on'}>{camOn ? '🎥' : '📷'}</button>
          <button className={`call-btn${screenOn ? ' active' : ''}`} onClick={toggleScreen} title={screenOn ? 'Stop sharing your screen' : 'Share your screen'}>🖥</button>
          <button className="call-btn leave" onClick={leave} title="Leave the call">📞 Leave</button>
        </div>
      </div>

      {stageStream && (
        <div className="call-stage-backdrop" onClick={() => setStagePid(null)}>
          <div className="call-stage" ref={stageRef} onClick={(e) => e.stopPropagation()}>
            <div className="call-stage-head">
              <span className="call-stage-title">{stageLabel}</span>
              <div className="call-stage-tools">
                <button className="call-btn" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))} title="Zoom out">−</button>
                <span className="call-zoom">{Math.round(zoom * 100)}%</span>
                <button className="call-btn" onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))} title="Zoom in">+</button>
                <button className="call-btn" onClick={() => setZoom(1)} title="Reset zoom">Fit</button>
                <button className="call-btn" onClick={toggleFullscreen} title="Fullscreen">⛶</button>
                <button className="call-btn" onClick={() => setStagePid(null)} title="Close (Esc)">✕</button>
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
    </>
  );
}
