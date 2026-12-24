import './RupeeInput.css';

export const RupeeInput = (props) => (
  <span className="rupees">
    <span aria-hidden="true">₹</span>
    <input {...props} inputMode="numeric" maxLength={9} autoComplete="off" />
  </span>
);
