import { useEffect, useRef } from 'react';
import { useFocusTrap } from '../useFocusTrap.js';

interface ConfirmModalProps {
  title: string;
  message: string;
  note?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Styled in-game confirmation dialog replacing browser window.confirm(). */
export function ConfirmModal({
  title,
  message,
  note,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps): JSX.Element {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="backdrop" onClick={onCancel}>
      <div
        ref={modalRef}
        className="modal bankrupt-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="modal-close-x"
          aria-label="Close"
          onClick={onCancel}
        >
          &times;
        </button>
        <h3 id="confirm-modal-title">{title}</h3>
        <p>{message}</p>
        {note && <p className="bankrupt-warn">{note}</p>}
        <div className="bankrupt-actions">
          <button
            type="button"
            className={danger ? 'bankrupt-confirm-btn' : 'primary'}
            style={danger ? undefined : { padding: '8px 20px', borderRadius: 8, fontWeight: 700 }}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className="bankrupt-cancel-btn"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
