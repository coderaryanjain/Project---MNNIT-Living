import { Icon } from './Icon.jsx';
import './PhotoTool.css';
import './PhotoTray.css';

// What was picked for a chat, until it's sent.
export function PhotoTray({ photos, adding, onRemove }) {
  if (!photos.length && !adding) return null;
  return (
    <ul className="tray" aria-label="Photos to send">
      {photos.map((photo, i) => (
        <li key={photo.key}>
          <img src={photo.url} alt={`Photo ${i + 1}`} />
          <button
            type="button"
            className="photo-tool photo-remove"
            aria-label={`Take out photo ${i + 1}`}
            onClick={() => onRemove(photo)}
          >
            <Icon name="close" size={20} />
          </button>
        </li>
      ))}
      {adding && (
        <li className="tray-adding" role="status">
          Adding…
        </li>
      )}
    </ul>
  );
}
