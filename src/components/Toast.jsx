import { createPortal } from 'react-dom';

export default function Toast({ toast, onAction }) {
  if (!toast) return null;
  return createPortal(
    <div className="toast" role="status" key={toast.key}>
      <span>{toast.text}</span>
      {toast.actionLabel && (
        <button className="toast-action" onClick={onAction}>
          {toast.actionLabel}
        </button>
      )}
    </div>,
    document.body,
  );
}
