import './Count.css';

export function Count({ of, what }) {
  if (!of) return null;
  return (
    <span className="count">
      {of > 99 ? '99+' : of}
      <span className="unseen"> {what}</span>
    </span>
  );
}
