import Icon from './Icon';

const DAY = 86400000;

function untilText(date) {
  const days = Math.round((date - new Date(new Date().toDateString())) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 14) return `In ${days} days`;
  const weeks = Math.round(days / 7);
  if (days < 60) return `In ${weeks} weeks`;
  return `In ${Math.round(days / 30.44)} months`;
}

// The "Choose a date" reset day, shown as a calendar tile with a Change button.
// Pass `start` to show how far through the period you are.
export default function ResetDateCard({ date, start, onChange, title = 'Budget resets on' }) {
  if (!date) {
    return (
      <button type="button" className="reset-card empty" onClick={onChange}>
        <span className="reset-tile blank" aria-hidden="true">
          <Icon name="calendar" size={26} />
        </span>
        <span className="reset-text">
          <small>{title}</small>
          <strong>No date picked</strong>
          <span className="reset-until">Tap to choose the next reset day</span>
        </span>
      </button>
    );
  }

  const progress = start ? Math.min(100, Math.max(0, ((Date.now() - start) / (date - start)) * 100)) : null;

  return (
    <div className="reset-card">
      <button type="button" className="reset-tile" onClick={onChange} aria-label="Change the reset date">
        <span className="reset-tile-month">{date.toLocaleDateString(undefined, { month: 'short' })}</span>
        <span className="reset-tile-day">{date.getDate()}</span>
        <span className="reset-tile-weekday">{date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
      </button>
      <span className="reset-text">
        <small>{title}</small>
        <strong>{date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</strong>
        <span className="reset-until">{untilText(date)}</span>
      </span>
      <button type="button" className="change-btn" onClick={onChange}>
        <Icon name="calendar" size={18} />
        <span>Change</span>
      </button>
      {progress != null && (
        <div className="reset-progress" aria-label={`${Math.round(progress)}% of this period has passed`}>
          <div className="bar">
            <span style={{ width: `${progress}%` }} />
          </div>
          <div className="reset-progress-labels">
            <span>Started {start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
            <span>{Math.round(progress)}% through</span>
          </div>
        </div>
      )}
    </div>
  );
}
