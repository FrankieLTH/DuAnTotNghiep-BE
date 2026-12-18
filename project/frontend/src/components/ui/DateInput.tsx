import { type InputHTMLAttributes, useEffect, useRef, useState } from 'react';
import { formatDate, formatDateTime, parseDateInput } from '../../utils/dateDisplay';
import './date-input.css';

type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange'> & {
  value?: string | null;
  withTime?: boolean;
  onValueChange: (iso: string) => void;
};

export function DateInput({
  value: currentValue,
  withTime = false,
  onValueChange,
  min,
  max,
  disabled,
  readOnly,
  onBlur,
  placeholder,
  ...props
}: DateInputProps) {
  const value = currentValue ?? '';
  const [edit, setEdit] = useState<{ text: string; iso: string }>();
  const [blurred, setBlurred] = useState(false);
  const textInput = useRef<HTMLInputElement>(null);
  const format = withTime ? formatDateTime : formatDate;
  const displayed = edit?.iso === value ? edit.text : value ? format(value) : '';
  const parsed = parseDateInput(displayed, withTime);
  const tooEarly = (iso: string) => typeof min === 'string' && iso < min;
  const tooLate = (iso: string) => typeof max === 'string' && iso > max;
  const error = !displayed.trim() ? '' : !parsed
    ? withTime ? 'Nhập ngày giờ theo dạng dd/mm/yyyy hh:mm.' : 'Nhập ngày hợp lệ theo dạng dd/mm/yyyy.'
    : tooEarly(parsed) ? 'Chọn từ ' + format(String(min)) + ' trở đi.'
    : tooLate(parsed) ? 'Chọn đến ' + format(String(max)) + '.'
    : '';

  useEffect(() => {
    textInput.current?.setCustomValidity(error);
  }, [error]);

  function updateText(text: string) {
    const candidate = parseDateInput(text, withTime);
    const iso = candidate && !tooEarly(candidate) && !tooLate(candidate) ? candidate : '';
    setEdit({ text, iso });
    if (iso !== value) onValueChange(iso);
  }

  return (
    <span className="site-date-field">
      <span className={'site-date-control' + (readOnly ? '' : ' site-date-control-picker')}>
        <input
          {...props}
          ref={textInput}
          type="text"
          inputMode={withTime ? 'text' : 'numeric'}
          size={props.size ?? (withTime ? 18 : 12)}
          placeholder={placeholder ?? (withTime ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy')}
          value={displayed}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={blurred && !!error || undefined}
          onChange={(event) => updateText(event.target.value)}
          onBlur={(event) => {
            setBlurred(true);
            if (!error) setEdit(undefined);
            onBlur?.(event);
          }}
        />
        {!readOnly && (
          <span className="site-date-picker">
            <span className="site-date-icon" aria-hidden="true" />
            <input
              type={withTime ? 'datetime-local' : 'date'}
              value={value}
              min={min}
              max={max}
              step={props.step}
              disabled={disabled}
              aria-label={props['aria-label'] ? props['aria-label'] + ' · chọn từ lịch' : 'Chọn ngày từ lịch'}
              onClick={(event) => {
                try {
                  event.currentTarget.showPicker?.();
                } catch {
                  // The browser can still handle its own calendar control.
                }
              }}
              onChange={(event) => {
                setBlurred(false);
                const iso = event.target.value;
                updateText(iso ? format(iso) : '');
              }}
            />
          </span>
        )}
      </span>
      {blurred && error && !disabled && !readOnly && <span className="site-date-error">{error}</span>}
    </span>
  );
}
