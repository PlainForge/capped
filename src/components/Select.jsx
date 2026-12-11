import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon';

// A styled single-select dropdown. options: [{ value, label, hint? }]
export default function Select({ value, onChange, options, label, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const id = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const current = options[selectedIndex];

  useLayoutEffect(() => {
    if (!open) return;
    const r = root.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    setUp(below < 300 && r.top > below);
    setActive(Math.max(0, selectedIndex));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function choose(i) {
    if (options[i] && options[i].value !== value) onChange(options[i].value);
    setOpen(false);
    trigger.current?.focus();
  }

  function onKeyDown(e) {
    const last = options.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') setActive((a) => Math.min(last, a + 1));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Tab') {
      setOpen(false);
      return;
    } else if (e.key.length === 1) {
      // Type-ahead: jump to the first option starting with what was typed.
      const now = Date.now();
      typed.current.text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current.at = now;
      const hit = options.findIndex((o) => String(o.label).toLowerCase().startsWith(typed.current.text));
      if (hit !== -1) setActive(hit);
    } else return;
    e.preventDefault();
  }

  return (
    <div className={`select ${open ? 'open' : ''}`} ref={root}>
      <button
        ref={trigger}
        type="button"
        className="input select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={label ? `${label}: ${current?.label ?? 'not set'}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
      >
        <span className="select-value">{current?.label ?? 'Choose…'}</span>
        <Icon name="down" size={20} className="select-chevron" />
      </button>
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label={label} className={`select-list ${up ? 'up' : ''}`}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              className={`${i === active ? 'active' : ''} ${o.value === value ? 'selected' : ''}`}
              onPointerMove={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span className="select-option-text">
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </span>
              {o.value === value && <Icon name="check" size={18} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
