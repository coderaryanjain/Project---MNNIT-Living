import { useEffect, useId, useRef } from 'react';
import { Icon } from './Icon.jsx';
import './Dialog.css';

// A real <dialog>, so the browser keeps focus inside, closes on Escape and dims the page.
// On phones it comes up from the bottom edge.
export function Dialog({ open, onClose, title, children }) {
  const element = useRef(null);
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
      onClick={(event) => event.target === element.current && onClose()}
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
