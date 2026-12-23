import { useStore } from '../lib/store.js';
import { toast } from '../lib/toast.js';
import './Toast.css';

export function Toast() {
  const current = useStore(toast);
  return (
    <div className="toast-place" role="status">
      {current && (
        <p key={current.id} className="toast">
          {current.text}
        </p>
      )}
    </div>
  );
}
