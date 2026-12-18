import React, { useId } from 'react';

interface FloatingInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'placeholder'> {
  label: string;
  requiredMark?: boolean;
  hint?: string;
}

export function FloatingInput({
  label,
  requiredMark,
  hint,
  className = '',
  id,
  value,
  ...props
}: FloatingInputProps) {
  const autoId = useId();
  const inputId = id || autoId;
  const hasValue = value !== undefined && value !== null && String(value).length > 0;

  return (
    <div className="w-full">
      <div className="mono-float">
        <input
          id={inputId}
          value={value}
          placeholder=" "
          data-filled={hasValue ? 'true' : 'false'}
          className={`mono-float-input ${className}`}
          {...props}
        />
        <label htmlFor={inputId} className="mono-float-label max-w-[calc(100%-20px)] truncate whitespace-nowrap">
          {label}
          {requiredMark && <span className="ml-0.5 text-red-600">*</span>}
        </label>
      </div>
      {hint && (
        <div className="mt-1.5 px-1 text-xs font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {hint}
        </div>
      )}
    </div>
  );
}

interface FloatingTextareaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'placeholder'> {
  label: string;
  requiredMark?: boolean;
}

export function FloatingTextarea({
  label,
  requiredMark,
  className = '',
  id,
  value,
  ...props
}: FloatingTextareaProps) {
  const autoId = useId();
  const inputId = id || autoId;
  const hasValue = value !== undefined && value !== null && String(value).length > 0;

  return (
    <div className="mono-float">
      <textarea
        id={inputId}
        value={value}
        placeholder=" "
        data-filled={hasValue ? 'true' : 'false'}
        className={`mono-float-input mono-float-textarea ${className}`}
        {...props}
      />
      <label htmlFor={inputId} className="mono-float-label">
        {label}
        {requiredMark && <span className="ml-0.5 text-red-600">*</span>}
      </label>
    </div>
  );
}
