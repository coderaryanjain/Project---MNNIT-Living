import { ownPhoto } from '../lib/chats.js';
import './ChatPhoto.css';

// A photo in a chat, in its own shape unless that is very tall or very wide.
export function ChatPhoto({ message, alt }) {
  const { photo, clientId } = message;
  if (!photo) return <p className="message-gone">Photo removed</p>;
  const { width, height, medium, color } = photo;
  const src = ownPhoto(clientId) ?? medium;
  const shape = Math.min(Math.max(width / height, 0.6), 1.8);
  return (
    <div
      className="message-photo"
      style={{ '--shape': shape.toFixed(3), maxWidth: width, backgroundColor: color }}
    >
      {src && <img src={src} alt={alt} width={width} height={height} loading="lazy" />}
    </div>
  );
}
