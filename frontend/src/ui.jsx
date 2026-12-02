import { useState } from 'react';
export const Msg = ({ m }) => (m ? <p className={`msg ${m.type}`} role="status">{m.text}</p> : null);
export const Tabs = ({ tabs, value, onChange }) => (
  <div className="tabs" role="tablist">
    {tabs.map(([k, label]) => (
      <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{label}</button>
    ))}
  </div>
);
export const Field = ({ label, hint, ...p }) => (
  <label className="field"><span>{label}{hint && <small> {hint}</small>}</span><input {...p} /></label>
);
export function useMsg() {
  const [m, setM] = useState(null);
  return [m, (text, type = 'err') => setM(text ? { text, type } : null)];
}
export const CATEGORIES = ['Vegetables', 'Fruits', 'Grains', 'Pulses', 'Spices', 'Dairy', 'Other'];
