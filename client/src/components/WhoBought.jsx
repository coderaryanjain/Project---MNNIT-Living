import { Dialog } from './Dialog.jsx';
import { Badge } from './Person.jsx';
import './WhoBought.css';

// `people` wrote about the listing. Picking one of them asks both how it went.
export function WhoBought({ people, busy, onPick, onClose }) {
  return (
    <Dialog open={Boolean(people)} onClose={onClose} title="Who bought it?">
      <p>If it was someone from your chats, you’ll both be asked how it went.</p>
      <ul className="buyers">
        {people?.map((person) => (
          <li key={person.id}>
            <button
              type="button"
              className="buyer"
              disabled={busy}
              onClick={() => onPick(person.id)}
            >
              <span className="buyer-name">{person.name}</span>
              {person.verified && <Badge />}
              {person.deal && <span className="muted small">Reserved for them</span>}
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="buyer" disabled={busy} onClick={() => onPick(null)}>
            <span className="buyer-name">Someone else</span>
          </button>
        </li>
      </ul>
    </Dialog>
  );
}
