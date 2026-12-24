import { useEffect, useId, useRef, useState } from 'react';
import './Menu.css';

// A button with a panel under it. Closes on Escape, when a link in it is followed, on a click
// outside and when focus leaves.
export function Menu({ label, children, className = '', align = 'start', buttonClass = 'plain' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => !box.current.contains(event.target) && setOpen(false);
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <div
      ref={box}
      className={`menu ${className}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          button.current.focus();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !box.current.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={buttonClass}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      <div
        id={id}
        className={`menu-panel menu-${align}`}
        hidden={!open}
        // Clicking a label puts the focus on whatever holds it. Without this that's the page
        // behind, which would close the menu before the click lands.
        tabIndex={-1}
        onClick={(event) => event.target.closest('a') && setOpen(false)}
      >
        {open && children}
      </div>
    </div>
  );
}
