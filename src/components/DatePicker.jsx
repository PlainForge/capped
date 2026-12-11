import { useMemo, useState } from 'react';
import Icon from './Icon';

const dayKey = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
const sameDay = (a, b) => a && b && dayKey(a) === dayKey(b);

// Month calendar. Days outside [min, max] can't be picked.
export default function DatePicker({ value, min, max, onChange }) {
  const [view, setView] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const today = new Date();

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
    const monday = new Date(2024, 0, 1); // a Monday
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, monday.getDate() + i)));
  }, []);

  const cells = useMemo(() => {
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: count }, (_, i) => new Date(view.getFullYear(), view.getMonth(), i + 1)),
    ];
  }, [view]);

  const monthIndex = (d) => d.getFullYear() * 12 + d.getMonth();
  const canPrev = !min || monthIndex(view) > monthIndex(min);
  const canNext = !max || monthIndex(view) < monthIndex(max);
  const out = (d) => (min && dayKey(d) < dayKey(min)) || (max && dayKey(d) > dayKey(max));

  return (
    <div className="datepicker">
      <div className="datepicker-head">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous month"
          disabled={!canPrev}
          onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}
        >
          <Icon name="left" />
        </button>
        <span className="datepicker-title" aria-live="polite">
          {view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next month"
          disabled={!canNext}
          onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}
        >
          <Icon name="right" />
        </button>
      </div>
      <div className="datepicker-grid" role="grid">
        {weekdays.map((w, i) => (
          <span key={`w${i}`} className="datepicker-weekday" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((d, i) =>
          d ? (
            <button
              key={i}
              type="button"
              className={`datepicker-day ${sameDay(d, value) ? 'selected' : ''} ${sameDay(d, today) ? 'today' : ''}`}
              disabled={out(d)}
              aria-pressed={sameDay(d, value)}
              aria-label={d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
              onClick={() => onChange(d)}
            >
              {d.getDate()}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </div>
  );
}
