import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  open: boolean;
  busy: boolean;
  error?: string;
  email?: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function AccountRegistrationPrompt({ open, busy, error, email, onClose, onConfirm }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => primaryRef.current?.focus(), 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = bodyOverflow;
      previous?.focus();
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  return createPortal(<div className="ca-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="ca-modal" role="dialog" aria-modal="true" aria-labelledby="account-prompt-title" aria-describedby="account-prompt-description" ref={dialogRef}>
      <p className="ca-modal-eyebrow">Đồi Bông Gòn</p>
      <h2 id="account-prompt-title">Bạn có muốn đăng ký tài khoản luôn không?</h2>
      <p id="account-prompt-description">
        Thông tin từ đơn vừa thanh toán sẽ được điền sẵn để bạn kiểm tra lại.
        {email ? <> Tài khoản sẽ dùng email <strong>{email}</strong>.</> : null}
        {' '}Bạn có thể sửa trước khi xác nhận.
      </p>
      {error && <p className="ca-alert" role="alert">{error}</p>}
      <div className="ca-modal-actions">
        <button type="button" className="ca-button ca-secondary" onClick={onClose} disabled={busy}>Để sau</button>
        <button ref={primaryRef} type="button" className="ca-button" onClick={onConfirm} disabled={busy}>{busy ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</button>
      </div>
    </div>
  </div>, document.body);
}
