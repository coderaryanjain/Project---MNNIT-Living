import { ownPhoto } from '../lib/chats.js';
import './ChatPhoto.css';

// A photo in a chat, in its own shape unless that is very tall or very wide.
export function ChatPhoto({ message, alt, onOpen }) {
  const { photo, clientId } = message;
  if (!photo) return <p className="message-gone">Photo removed</p>;
  const { width, height, medium, color } = photo;
  const src = ownPhoto(clientId) ?? medium;
  const shape = Math.min(Math.max(width / height, 0.6), 1.8);
  const look = {
    className: 'message-photo',
    style: { '--shape': shape.toFixed(3), '--most': `${width}px`, backgroundColor: color },
    'aria-label': alt,
  };
  // It wasn't sent, and the browser has lost it since.
  if (!src) return <div role="img" {...look} />;
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} {...look}>
      <img src={src} alt={alt} width={width} height={height} loading="lazy" />
    </button>
  );
}
