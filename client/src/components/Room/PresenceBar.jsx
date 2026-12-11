export default function PresenceBar({ peers, status }) {
  return (
    <span className="presence">
      <span className={`dot ${status}`} title={status} />
      {peers.map((p) => (
        <span key={p.clientId} className="avatar" style={{ background: p.color }} title={p.name}>
          {p.name?.[0]?.toUpperCase()}
        </span>
      ))}
    </span>
  );
}
