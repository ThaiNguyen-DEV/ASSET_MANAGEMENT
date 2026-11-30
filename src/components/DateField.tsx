import { useRef } from 'react';
import { CalendarDays } from 'lucide-react';

const parseDmy = (value: string): string | null => {
  const raw = value.trim();
  if (!raw) return '';
  const match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
};

export function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const pickerValue = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : (parseDmy(value) || '');
  const displayValue = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`
    : value;
  return <div className="date-field">
    <input type="text" inputMode="numeric" placeholder="dd/mm/yyyy" aria-label="Ngày theo định dạng ngày/tháng/năm" value={displayValue} onChange={event => onChange(parseDmy(event.target.value) ?? event.target.value)} />
    <button type="button" className="date-picker-button" aria-label="Chọn ngày" onClick={() => {
      const input = picker.current;
      if (!input) return;
      if (input.showPicker) input.showPicker(); else input.click();
    }}><CalendarDays size={15} /></button>
    <input ref={picker} className="date-picker-native" type="date" tabIndex={-1} aria-hidden="true" value={pickerValue} onChange={event => onChange(event.target.value)} />
  </div>;
}
