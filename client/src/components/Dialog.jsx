import { useEffect, useId, useRef } from 'react';
import { Icon } from './Icon.jsx';
import './Dialog.css';

// A real <dialog>, so the browser keeps focus inside, closes on Escape and dims the page.
// On phones it comes up from the bottom edge.
export function Dialog({ open, onClose, title, children }) {
  const element = useRef(null);
  const pressed = useRef(null);
  const heading = useId();

  useEffect(() => {
    const dialog = element.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={element}
      className="dialog"
      aria-labelledby={heading}
      onClose={onClose}
      onPointerDown={(event) => {
        pressed.current = event.target;
      }}
      // Dragging a selection out of a text box ends on the backdrop too, but doesn't start there.
      onClick={(event) => {
        const outside = [event.target, pressed.current].every((at) => at === element.current);
        if (outside) onClose();
      }}
    >
      {open && (
        <div className="dialog-inside">
          <div className="dialog-top">
            <h2 id={heading} className="subtitle">
              {title}
            </h2>
            <button type="button" className="square" aria-label="Close" onClick={onClose}>
              <Icon name="close" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
