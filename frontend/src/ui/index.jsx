import { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function Button({ variant = 'primary', type = 'button', busy, disabled, className = '', ...props }) {
  return <button {...props} type={type} className={`cc-button ${className}`} data-variant={variant}
    disabled={disabled || busy} aria-busy={busy || undefined} />;
}

export function Field({ as: Control = 'input', label, hint, error, id, className = '', ...props }) {
  const generated = useId();
  const key = id || generated;
  const description = [props['aria-describedby'], hint && key + '-hint', error && key + '-error']
    .filter(Boolean).join(' ');
  return (
    <div className="cc-field">
      <label htmlFor={key}>{label}</label>
      <Control {...props} id={key} className={`cc-control ${className}`}
        aria-invalid={error ? true : props['aria-invalid']} aria-describedby={description || undefined} />
      {hint && <small id={key + '-hint'}>{hint}</small>}
      {error && <small id={key + '-error'} role="alert">{error}</small>}
    </div>
  );
}

export function Card({ as: Container = 'div', className = '', ...props }) {
  return <Container {...props} className={`cc-card ${className}`} />;
}

export function Heading({ as: Tag = 'h2', className = '', ...props }) {
  return <Tag {...props} className={`cc-heading ${className}`} />;
}

export function Notice({ tone = 'info', ...props }) {
  return <p {...props} className="cc-notice" data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'} />;
}

export function Modal({ open, title, onClose, children, footer }) {
  const dialog = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, [open]);
  return (
    <dialog ref={dialog} className="cc-modal" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      {open && <>
        <header>
          <Heading id={titleId}>{title}</Heading>
          <Button variant="quiet" aria-label="Close dialog" onClick={onClose}><X aria-hidden="true" size={20} /></Button>
        </header>
        {children}
        {footer && <footer>{footer}</footer>}
      </>}
    </dialog>
  );
}
