import { MoneyApp } from './MoneyApp';
import './money.css';

// The month depends on the browser's date, so the page loads its data in the browser.
export default function MoneyPage() {
  return <MoneyApp />;
}
