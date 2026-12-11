import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { useScrollLock } from '../lib/scrollLock';

// Without a title the sheet shows only its close button; pass label so screen readers still get a name.
export default function Sheet({ open, onClose, title, label, children }) {
  useScrollLock(open);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  // Portalled to <body> so page enter animations (transforms) never move it.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title || label}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`sheet-head ${title ? '' : 'bare'}`}>
          {title && <h2>{title}</h2>}
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
