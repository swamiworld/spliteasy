import { APP } from './appConfig';

/** name@bank, as accepted by UPI apps. Must match upiId() in firestore.rules. */
export const isUpiId = (v: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(v) && v.length <= 100;

export const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** upi://pay link understood by GPay, PhonePe, Paytm, BHIM and bank apps. Amount in paise. */
export function upiPayLink(upi: string, name: string, paise: number | undefined, note: string) {
  const p = new URLSearchParams({ pa: upi, pn: name, cu: 'INR', tn: note.slice(0, 50) });
  if (paise) p.set('am', (paise / 100).toFixed(2));
  return `upi://pay?${p.toString().replace(/\+/g, '%20')}`;
}

/** Opens WhatsApp (app or web) with a message; the person picks whom to send it to. */
export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Address of the app itself (the main domain when set), for links inside messages. */
export const appUrl = (hash: string) => `${APP.canonicalOrigin || location.origin + location.pathname.replace(/\/$/, '')}/${hash}`;
