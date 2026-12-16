'use client';
/** Big digit keypad (BR-27-57, BR-27-60, BR-27-63): every key is a button with a digit label; Western digits. */
import { useT } from '@/lib/i18n';

export function Keypad({
  value,
  onChange,
  maxLength,
  label,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  /** Accessible name of the keypad group. */
  label: string;
  disabled?: boolean;
}) {
  const { t } = useT();
  const press = (d: string) => value.length < maxLength && onChange(value + d);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <div role="group" aria-label={label} className="grid max-w-[22rem] grid-cols-3 gap-[var(--g-gap)]">
      {keys.map(k => (
        <button
          key={k}
          type="button"
          className="g-btn h-[3.75rem] text-[1.75rem]"
          disabled={disabled}
          onClick={() => press(k)}
        >
          {k}
        </button>
      ))}
      <button
        type="button"
        className="g-btn h-[3.75rem]"
        disabled={disabled || !value}
        onClick={() => onChange('')}
      >
        {t('gate.visitor.keypad.clear')}
      </button>
      <button
        type="button"
        className="g-btn h-[3.75rem] text-[1.75rem]"
        disabled={disabled}
        onClick={() => press('0')}
      >
        0
      </button>
      <button
        type="button"
        className="g-btn h-[3.75rem] text-[1.5rem]"
        aria-label={t('gate.visitor.keypad.back')}
        disabled={disabled || !value}
        onClick={() => onChange(value.slice(0, -1))}
      >
        ⌫
      </button>
    </div>
  );
}
