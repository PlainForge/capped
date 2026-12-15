import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { useScrollLock } from '../lib/scrollLock';

const DialogContext = createContext(null);

// const ask = useDialog();
// await ask({ title, message, confirmLabel, danger })            -> true / false
// await ask({ title, input: { label, initial, match } })          -> text / null
// await ask({ title, message, confirmLabel, altLabel })            -> true / 'alt' / false
export function useDialog() {
  return useContext(DialogContext);
}

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);

  const ask = useCallback(
    (options) =>
      new Promise((resolve) => {
        setDialog({ ...options, resolve, id: Date.now() });
      }),
    [],
  );

  const close = (result) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  return (
    <DialogContext.Provider value={ask}>
      {children}
      {dialog && <Dialog key={dialog.id} {...dialog} onClose={close} />}
    </DialogContext.Provider>
  );
}

function Dialog({ title, message, icon, confirmLabel = 'OK', cancelLabel = 'Cancel', altLabel, danger, input, onClose }) {
  useScrollLock(true);
  const [text, setText] = useState(input?.initial ?? '');
  const [leaving, setLeaving] = useState(null);
  const confirmRef = useRef(null);
  const inputRef = useRef(null);

  const ready = !input || (input.match != null ? text.trim() === input.match : text.trim().length > 0);
  const finish = useCallback(
    (ok) => {
      if (leaving) return;
      setLeaving({ ok });
      setTimeout(() => onClose(ok === 'alt' ? 'alt' : ok ? (input ? text.trim() : true) : input ? null : false), 140);
    },
    [leaving, onClose, input, text],
  );

  useEffect(() => {
    (inputRef.current || confirmRef.current)?.focus();
    // Capture phase, so Escape closes only this popup and not a sheet underneath it.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      finish(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [finish]);

  return createPortal(
    <div className={`dialog-backdrop ${leaving ? 'leaving' : ''}`} onClick={() => finish(false)}>
      <form
        className={`dialog ${danger ? 'danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) finish(true);
        }}
      >
        <span className="dialog-icon" aria-hidden="true">
          <Icon name={icon || (danger ? 'trash' : 'check')} size={24} />
        </span>
        <h2 id="dialog-title">{title}</h2>
        {message && <p className="dialog-message">{message}</p>}
        {input && (
          <label className="field dialog-field">
            {input.label && <span className="field-label">{input.label}</span>}
            <input
              ref={inputRef}
              className="input"
              value={text}
              maxLength={input.maxLength || 60}
              placeholder={input.placeholder}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}
        <div className={`dialog-actions ${altLabel ? 'three' : ''}`}>
          <button type="button" className="btn" onClick={() => finish(false)}>
            {cancelLabel}
          </button>
          {altLabel && (
            <button type="button" className="btn" onClick={() => finish('alt')}>
              {altLabel}
            </button>
          )}
          <button ref={confirmRef} className={`btn ${danger ? 'danger' : 'primary'}`} disabled={!ready}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
