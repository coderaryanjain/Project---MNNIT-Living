import { Icon } from './Icon.jsx';
import './Trouble.css';

export function Trouble({ error, retry }) {
  return (
    <div className="trouble" role="alert">
      <Icon name="alert" />
      <p>{error.message}</p>
      {retry && (
        <button type="button" className="plain" onClick={() => retry()}>
          Try again
        </button>
      )}
    </div>
  );
}
