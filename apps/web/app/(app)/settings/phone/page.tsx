import { PhoneSteps } from './PhoneSteps';
import './phone.css';

export default function PhonePage() {
  return (
    <div className="split">
      <div className="split-main sheets">
        <header className="page-top"><div><h1>LifeOS on your phone</h1><p className="sub" style={{ marginBottom: 0 }}>Put LifeOS on your home screen and open it like any other app. There is no app store and nothing to download.</p></div></header>
        <PhoneSteps />
      </div>
    </div>
  );
}
