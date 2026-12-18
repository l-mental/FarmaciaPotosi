import React, { useState, useEffect, useRef } from 'react';

interface DecimalInputProps {
  value: number | '' | undefined | null;
  onChangeValue: (val: number | '') => void;
  allowDecimal?: boolean;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  required?: boolean;
  title?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

export const parseLocaleNumber = (raw: string): number | '' => {
  const trimmed = raw.trim().replace(/,/g, '.');
  if (trimmed === '' || trimmed === '.' || trimmed === '-') return '';
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : '';
};

const DecimalInput: React.FC<DecimalInputProps> = ({
  value,
  onChangeValue,
  allowDecimal = true,
  min,
  max,
  placeholder,
  className = '',
  required = false,
  title,
  autoFocus = false,
  disabled = false
}) => {
  const [text, setText] = useState<string>(() =>
    value !== undefined && value !== null && value !== '' ? String(value) : ''
  );
  const isFocusedRef = useRef(false);

  useEffect(() => {
    const extStr = value !== undefined && value !== null && value !== '' ? String(value) : '';
    if (!isFocusedRef.current) {
      setText(extStr);
      return;
    }
    const parsedLocal = parseLocaleNumber(text);
    const extNum = value === '' || value === undefined || value === null ? '' : Number(value);
    if (extNum === '' && text !== '') {
      // External clear
      setText('');
    } else if (typeof extNum === 'number' && parsedLocal !== extNum) {
      // External programmatic update (e.g., auto-calculated price from cost/margin)
      setText(extStr);
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;

    if (raw === '') {
      setText('');
      onChangeValue('');
      return;
    }

    if (allowDecimal) {
      // Allow digits and a single dot or comma anywhere, plus optional leading minus only if min < 0
      const allowNeg = typeof min === 'number' && min < 0;
      const pattern = allowNeg ? /^-?\d*(?:[.,]\d*)?$/ : /^\d*(?:[.,]\d*)?$/;
      if (!pattern.test(raw)) return;

      setText(raw);

      if (raw === '.' || raw === ',' || raw === '-' || raw === '-.' || raw === '-,') {
        return;
      }

      const normalized = raw.replace(/,/g, '.');
      const parsed = parseFloat(normalized);
      if (!Number.isNaN(parsed)) {
        let clamped = parsed;
        if (typeof max === 'number' && clamped > max) clamped = max;
        if (typeof min === 'number' && clamped < min && !raw.endsWith('.') && !raw.endsWith(',')) {
          clamped = min;
        }
        onChangeValue(clamped);
      }
    } else {
      if (!/^\d*$/.test(raw)) return;
      setText(raw);
      const parsed = parseInt(raw, 10);
      if (!Number.isNaN(parsed)) {
        let clamped = parsed;
        if (typeof max === 'number' && clamped > max) clamped = max;
        if (typeof min === 'number' && clamped < min) clamped = min;
        onChangeValue(clamped);
      }
    }
  };

  const handleBlur = () => {
    isFocusedRef.current = false;
    if (text === '' || text === '.' || text === ',' || text === '-') {
      setText('');
      onChangeValue('');
      return;
    }
    const parsed = parseLocaleNumber(text);
    if (parsed === '') {
      setText('');
      onChangeValue('');
      return;
    }
    let finalNum = parsed;
    if (typeof min === 'number' && finalNum < min) finalNum = min;
    if (typeof max === 'number' && finalNum > max) finalNum = max;
    setText(String(finalNum));
    if (finalNum !== value) {
      onChangeValue(finalNum);
    }
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={text}
      onChange={handleChange}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onBlur={handleBlur}
      placeholder={placeholder}
      className={className}
      required={required}
      title={title}
      autoFocus={autoFocus}
      disabled={disabled}
    />
  );
};

export default DecimalInput;
