// `as="div"` for controls that aren't native inputs (a <label> would re-click them).
export function Field({ label, hint, children, as: Tag = 'label' }) {
  return (
    <Tag className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </Tag>
  );
}

export function MoneyInput({ value, onChange, symbol, ...rest }) {
  return (
    <span className="money-input">
      <span className="money-symbol">{symbol}</span>
      <input inputMode="decimal" value={value} onChange={onChange} placeholder="0" {...rest} />
    </span>
  );
}
