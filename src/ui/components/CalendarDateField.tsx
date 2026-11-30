import { useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { enIN, hi, te } from 'react-day-picker/locale';
import { getLanguageOption, type IndianLanguageCode } from '../../core/types/language';

const locales = { en: enIN, hi, te };
const navigation = {
  en: { previous: 'Previous month', next: 'Next month', clear: 'Clear date', close: 'Close calendar' },
  hi: { previous: 'पिछला महीना', next: 'अगला महीना', clear: 'तारीख हटाएँ', close: 'कैलेंडर बंद करें' },
  te: { previous: 'మునుపటి నెల', next: 'తదుపరి నెల', clear: 'తేదీ తొలగించండి', close: 'క్యాలెండర్ మూసివేయండి' },
};

interface CalendarDateFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  language?: IndianLanguageCode;
  required?: boolean;
}

export function CalendarDateField({ label, value, onChange, language = 'en', required }: CalendarDateFieldProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = value ? new Date(`${value}T00:00:00`) : undefined;
  const copy = navigation[language];
  const select = (date: Date | undefined) => {
    const iso = date
      ? [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
      : '';
    onChange(iso);
    dialog.current?.close();
  };

  return (
    <div>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200"
      >
        <CalendarDays size={15} aria-hidden="true" />
        {selected ? new Intl.DateTimeFormat(getLanguageOption(language).bcp47).format(selected) : label}
      </button>
      <dialog ref={dialog} aria-label={label} className="m-auto max-w-[95vw] rounded-xl border border-slate-700 bg-slate-900 p-3 text-slate-100 backdrop:bg-black/65">
        <DayPicker
          mode="single"
          locale={locales[language]}
          defaultMonth={selected}
          selected={selected}
          onSelect={select}
          required={required}
          autoFocus
          labels={{ labelPrevious: () => copy.previous, labelNext: () => copy.next }}
          classNames={{
            month_caption: 'flex min-h-9 items-center text-sm font-semibold',
            nav: 'absolute right-3 top-3 flex gap-2',
            button_previous: 'size-8 rounded border border-slate-700 [&_svg]:fill-current',
            button_next: 'size-8 rounded border border-slate-700 [&_svg]:fill-current',
            weekdays: 'text-xs text-slate-300',
            day_button: 'size-9 rounded hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-400',
            selected: 'rounded bg-emerald-800',
            today: 'font-bold text-emerald-300',
          }}
        />
        <div className="mt-2 flex justify-end gap-3 text-xs">
          {!required && <button type="button" onClick={() => select(undefined)}>{copy.clear}</button>}
          <button type="button" onClick={() => dialog.current?.close()}>{copy.close}</button>
        </div>
      </dialog>
    </div>
  );
}
