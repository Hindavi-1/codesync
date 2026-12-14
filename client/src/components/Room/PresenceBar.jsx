export default function PresenceBar({ peers, status, onFollow, activeId }) {
  return (
    <span className="presence">
      <span className={`dot ${status}`} title={status} />
      {peers.map((p) => (
        <button
          key={p.clientId}
          type="button"
          className={`avatar${activeId === p.clientId ? ' following' : ''}`}
          style={{ background: p.color }}
          title={activeId === p.clientId ? `Following ${p.name} — click to stop` : `Follow ${p.name}'s cursor`}
          onClick={() => onFollow?.(p.clientId)}
        >
          {p.name?.[0]?.toUpperCase()}
        </button>
      ))}
    </span>
  );
}
