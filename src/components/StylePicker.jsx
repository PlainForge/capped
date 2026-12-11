import { CATEGORY_ICONS, COLORS } from '../lib/categoryStyle';
import Icon from './Icon';

// Icon, icon color and card color for a category.
export default function StylePicker({ icon, iconColor, color, onChange }) {
  return (
    <div className="style-picker">
      <div className="field">
        <span className="field-label">Icon</span>
        <div className="icon-grid" role="radiogroup" aria-label="Icon">
          {CATEGORY_ICONS.map(([key, name]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={icon === key}
              aria-label={name}
              title={name}
              className={`icon-choice ${icon === key ? 'on' : ''}`}
              onClick={() => onChange({ icon: key })}
            >
              <Icon name={key} size={22} />
            </button>
          ))}
        </div>
      </div>

      <Swatches label="Icon color" value={iconColor} onChange={(v) => onChange({ iconColor: v })} />
      <Swatches label="Card color" value={color} allowNone onChange={(v) => onChange({ color: v })} soft />
    </div>
  );
}

function Swatches({ label, value, onChange, allowNone, soft }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {allowNone && (
          <button
            type="button"
            role="radio"
            aria-checked={!value}
            aria-label="No color"
            title="No color"
            className={`swatch none ${!value ? 'on' : ''}`}
            onClick={() => onChange(null)}
          />
        )}
        {COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            role="radio"
            aria-checked={value === c.key}
            aria-label={c.name}
            title={c.name}
            className={`swatch ${value === c.key ? 'on' : ''}`}
            style={{ '--swatch': soft ? c.soft : c.strong, '--swatch-ring': c.strong }}
            onClick={() => onChange(c.key)}
          >
            {value === c.key && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>
    </div>
  );
}
