/** Coloured chips for everyone currently in the room (same colours as their cursors). */
export default function PresenceBar({ peers }) {
  return (
    <ul className="presence" aria-label="People in this room">
      {peers.map((p) => (
        <li key={p.clientId} className="chip" title={p.isMe ? 'You' : p.name}>
          <span className="dot" style={{ background: p.color }} />
          {p.isMe ? `${p.name} (you)` : p.name}
        </li>
      ))}
    </ul>
  );
}
