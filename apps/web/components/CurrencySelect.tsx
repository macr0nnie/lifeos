import { CURRENCIES } from '@lifeos/shared';

const names = new Intl.DisplayNames('en', { type: 'currency' });

export function CurrencySelect({ value, onChange }: { value: string; onChange: (currency: string) => void }) {
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {[...new Set([...CURRENCIES, value])].map((c) => <option key={c} value={c}>{names.of(c)} ({c})</option>)}
    </select>
  );
}
