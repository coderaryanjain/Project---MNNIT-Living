import './Logo.css';

// An enamel door plate with a stencilled M. Its middle stroke points down: pick it up here.
export function Plate() {
  return (
    <svg className="plate" viewBox="0 6 64 52" aria-hidden="true">
      <rect className="plate-back" x="2" y="8" width="60" height="48" rx="3" />
      <path className="plate-front" d="M13 19h9v26h-9zM42 19h9v26h-9z" />
      <path className="plate-arrow" d="M24.5 19 32 31l7.5-12v12L32 43l-7.5-12z" />
      <circle className="plate-front" cx="7.5" cy="32" r="1.5" />
      <circle className="plate-front" cx="56.5" cy="32" r="1.5" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <Plate />
      <span className="wordmark">MNNIT Living</span>
    </span>
  );
}
