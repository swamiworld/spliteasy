import { useEffect, useState } from 'react';
import { APP } from './appConfig';

const AMOUNTS = [50, 100, 200, 500];

/** upi://pay link understood by GPay, PhonePe, Paytm, BHIM and bank apps. */
export function upiLink(amount?: number) {
  const p = new URLSearchParams({ pa: APP.donate.upiId, pn: APP.donate.payeeName || APP.name, cu: 'INR', tn: `Support ${APP.name}` });
  if (amount) p.set('am', amount.toFixed(2));
  return `upi://pay?${p.toString().replace(/\+/g, '%20')}`;
}

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export default function Support() {
  const [amount, setAmount] = useState<number | undefined>(100);
  const [qr, setQr] = useState('');
  const link = APP.donate.upiId ? upiLink(amount) : '';

  useEffect(() => {
    if (!link) return;
    let live = true;
    import('qrcode').then((q) => q.toDataURL(link, { margin: 1, width: 240 })).then((u) => live && setQr(u)).catch(() => {});
    return () => { live = false; };
  }, [link]);

  if (!APP.donate.upiId)
    return <main><h2>Support {APP.name}</h2><p className="muted">Donations are not set up yet. Thanks for thinking of it!</p></main>;

  return (
    <main className="support">
      <h2>Support {APP.name} ❤️</h2>
      <p>
        {APP.name} is free and has no ads. If it saves your group some arguments, a small UPI contribution helps pay for hosting
        and new features. It is completely optional.
      </p>

      <div className="chips">
        {AMOUNTS.map((a) => (
          <button key={a} className={amount === a ? 'primary' : ''} onClick={() => setAmount(a)}>₹{a}</button>
        ))}
        <button className={amount === undefined ? 'primary' : ''} onClick={() => setAmount(undefined)}>Any amount</button>
      </div>

      {isMobile() && <a className="btnlike primary big" href={link}>Pay {amount ? `₹${amount} ` : ''}with a UPI app</a>}

      <div className="qrbox">
        {qr ? <img src={qr} width={240} height={240} alt="UPI QR code" /> : <div className="qrph">Loading QR…</div>}
        <p className="muted small-text">Scan with any UPI app{amount ? ` (₹${amount} is pre-filled; you can change it)` : ''}.</p>
      </div>

      <p className="between upi">
        <span>UPI ID: <b>{APP.donate.upiId}</b></span>
        <button className="link" onClick={() => navigator.clipboard.writeText(APP.donate.upiId).then(() => alert('UPI ID copied'))}>Copy</button>
      </p>

      <p className="muted small-text">
        Donations are voluntary gifts to the developer. They do not unlock features, are not refundable, and are not tax-deductible.
        If the button does not open your UPI app, or the app refuses the payment, scan the QR code or pay the UPI ID directly.
      </p>
    </main>
  );
}
