import { useEffect, useRef } from 'react';
import { playUiClick, playUiClose, playUiOpen, playWarning } from '../sound.js';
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

  // The dialog owns its own cues, so every caller gets them for free.
  useEffect(() => {
    if (danger) playWarning();
    else playUiOpen();
  }, [danger]);

  const cancel = (): void => {
    playUiClose();
    onCancel();
  };
  const confirm = (): void => {
    playUiClick();
    onConfirm();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="backdrop" onClick={cancel}>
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
          onClick={cancel}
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
            onClick={confirm}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className="bankrupt-cancel-btn"
            onClick={cancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
