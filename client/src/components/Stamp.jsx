import './Stamp.css';

const words = { sold: 'Sold', reserved: 'Reserved' };

export function Stamp({ status, fresh = false }) {
  if (!words[status]) return null;
  return (
    <span className={`stamp stamp-${status}${fresh ? ' stamp-fresh' : ''}`}>{words[status]}</span>
  );
}
