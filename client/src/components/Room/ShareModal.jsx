import { useEffect, useState } from 'react';
import { roomsApi } from '../../api/endpoints.js';

/**
 * Owner-only dialog: invite link (copy / regenerate), the role invite links grant,
 * and the member list (change role / remove). Role changes also kick or downgrade
 * the member's live sockets on the server.
 */
export default function ShareModal({ room, onClose, onRoomChange }) {
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const link = `${window.location.origin}/join/${room.shareToken}`;
  const run = async (fn) => { setError(''); try { await fn(); } catch (e) { setError(e.message); } };
  const loadMembers = () => run(async () => setMembers((await roomsApi.members(room.id)).members));
  useEffect(() => { loadMembers(); }, [room.id]);

  const copy = () => run(async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  });
  const changeShareRole = (shareRole) => run(async () => onRoomChange((await roomsApi.updateShare(room.id, { shareRole })).room));
  const regenerate = () => run(async () => {
    if (!confirm('Regenerate the invite link? The old link will stop working.')) return;
    onRoomChange((await roomsApi.updateShare(room.id, { regenerate: true })).room);
  });
  const changeMemberRole = (userId, role) => run(async () => { await roomsApi.setMemberRole(room.id, userId, role); await loadMembers(); });
  const remove = (m) => run(async () => {
    if (!confirm(`Remove ${m.name || m.email || 'this member'} from the room?`)) return;
    await roomsApi.removeMember(room.id, m.userId);
    await loadMembers();
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal" role="dialog" aria-label="Share room" onClick={(e) => e.stopPropagation()}>
        <h3>Share “{room.title}”</h3>

        <label>Invite link</label>
        <div className="row">
          <input readOnly value={link} onFocus={(e) => e.target.select()} style={{ flex: 1 }} />
          <button onClick={copy}>{copied ? 'Copied!' : 'Copy'}</button>
        </div>

        <div className="row">
          <label>People with the link join as</label>
          <select value={room.shareRole} onChange={(e) => changeShareRole(e.target.value)}>
            <option value="viewer">Viewer (read only)</option>
            <option value="editor">Editor</option>
          </select>
          <button className="link" onClick={regenerate}>Regenerate link</button>
        </div>

        <label>Members</label>
        {members.length === 0 && <p className="muted">Nobody has joined yet.</p>}
        <ul className="members">
          {members.map((m) => (
            <li key={m.userId}>
              <span>{m.name || 'Unknown'} <small>{m.email}</small></span>
              <span className="actions">
                <select value={m.role} onChange={(e) => changeMemberRole(m.userId, e.target.value)}>
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
                <button className="link" onClick={() => remove(m)}>Remove</button>
              </span>
            </li>
          ))}
        </ul>

        {error && <p className="error">{error}</p>}
        <button onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
