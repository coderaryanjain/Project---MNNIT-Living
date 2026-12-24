import { ownPhoto } from '../lib/chats.js';
import './ChatPhoto.css';

// A photo in a chat, in its own shape unless that is very tall or very wide.
export function ChatPhoto({ message, alt, onOpen }) {
  const { photo, clientId } = message;
  if (!photo) return <p className="message-gone">Photo removed</p>;
  const { width, height, medium, color } = photo;
  const src = ownPhoto(clientId) ?? medium;
  const shape = Math.min(Math.max(width / height, 0.6), 1.8);
  return (
    <button
      type="button"
      className="message-photo"
      aria-label={alt}
      aria-haspopup="dialog"
      style={{ '--shape': shape.toFixed(3), '--most': `${width}px`, backgroundColor: color }}
      onClick={onOpen}
    >
      {src && <img src={src} alt={alt} width={width} height={height} loading="lazy" />}
    </button>
  );
}
