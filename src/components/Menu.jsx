import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

// A button that opens a small menu of actions. Children get `close` via render prop.
export default function Menu({ label, icon = 'more', buttonLabel, children }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const panel = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    panel.current?.querySelector('button, [tabindex]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={`menu ${open ? 'open' : ''}`} ref={root}>
      <button
        className={buttonLabel ? 'nav-pill menu-trigger' : 'icon-btn menu-trigger'}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {buttonLabel && <span className="menu-trigger-label">{buttonLabel}</span>}
        <Icon name={icon} />
      </button>
      {open && (
        <div className="menu-panel" role="menu" ref={panel}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon, label, detail, danger, onClick, right }) {
  return (
    <button role="menuitem" className={`menu-item ${danger ? 'danger' : ''}`} onClick={onClick}>
      <span className="menu-item-icon">
        <Icon name={icon} size={20} />
      </span>
      <span className="menu-item-text">
        <span>{label}</span>
        {detail && <small>{detail}</small>}
      </span>
      {right}
    </button>
  );
}
