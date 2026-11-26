import { useId, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, useState } from 'react';
import { STATE_WORD } from '@stridewise/shared';

export type BandStateT = 'within' | 'close' | 'outside' | 'info';

/** State is never colour alone: dot + word (+ optional direction). */
export function StateMark({ state, direction, className }: { state: BandStateT; direction?: string; className?: string }) {
  return (
    <span className={`state ${className ?? ''}`}>
      <span className={`dot dot-${state}`} aria-hidden="true" />
      {STATE_WORD[state]}
      {direction ? ` · ${direction}` : ''}
    </span>
  );
}

export function QualityBadge({ overall }: { overall: 'good' | 'fair' | 'poor' }) {
  const dot = overall === 'good' ? 'within' : overall === 'fair' ? 'close' : 'outside';
  return (
    <span className="pill">
      <span className={`dot dot-${dot}`} aria-hidden="true" />
      Video quality: {overall}
    </span>
  );
}

export function ConfidenceMark({ level }: { level: 'high' | 'medium' | 'low' }) {
  return <span className="small">confidence {level}</span>;
}

type FieldBase = { label: string; error?: string | null; hint?: ReactNode; className?: string };

export function Field({ label, error, hint, className, ...rest }: FieldBase & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const hintId = `${id}-hint`,
    errId = `${id}-err`;
  const isPassword = rest.type === 'password';
  const [shown, setShown] = useState(false);
  const input = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={[hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ') || undefined}
      {...rest}
      type={isPassword && shown ? 'text' : rest.type}
    />
  );
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      {isPassword ? (
        <div className="pw-wrap">
          {input}
          <button type="button" className="pw-toggle" aria-pressed={shown} aria-controls={id} onClick={() => setShown((v) => !v)}>
            {shown ? 'Hide' : 'Show'}
            <span className="visually-hidden"> password</span>
          </button>
        </div>
      ) : (
        input
      )}
      {hint && (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      )}
      {error && (
        <span className="error-text" id={errId} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function SelectField({ label, error, hint, className, children, ...rest }: FieldBase & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} aria-invalid={error ? true : undefined} {...rest}>
        {children}
      </select>
      {hint && <span className="hint">{hint}</span>}
      {error && (
        <span className="error-text" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function TextAreaField({ label, error, hint, className, ...rest }: FieldBase & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} aria-invalid={error ? true : undefined} {...rest} />
      {hint && <span className="hint">{hint}</span>}
      {error && (
        <span className="error-text" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Segmented single choice rendered as a radio group of buttons. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="stack-2">
      <span className="label" id={id}>
        {label}
      </span>
      <div className="seg-group" role="radiogroup" aria-labelledby={id}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className="seg"
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="row" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span className="small">{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice notice-error stack-2" role="alert">
      <strong>That didn’t load.</strong>
      <span>{message}</span>
      {onRetry && (
        <div>
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card empty">
      <h2 className="heading">{title}</h2>
      {children && <p className="small">{children}</p>}
      {action}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice ${kind === 'warn' ? 'notice-warn' : kind === 'error' ? 'notice-error' : ''}`} role={kind === 'error' ? 'alert' : undefined}>
      {children}
    </div>
  );
}

export function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}
