const pad = (n: number) => String(n).padStart(2, '0');

/** ms -> "YYYY-MM-DD" in local time (value for <input type="date">). */
export function toISODate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" -> ms at local noon (avoids timezone day-shifts). */
export function fromISODate(s: string): number {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

export function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtDateTime(ms: number): string {
  return new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** ms -> "HH:MM" in local time (value for <input type="time">). */
export function toTimeStr(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "YYYY-MM-DD" + "HH:MM" -> ms in local time. No time means local noon, as dates were stored before times existed. */
export function fromDateTime(date: string, time: string): number {
  if (!time) return fromISODate(date);
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
}

// Expenses added before times were recorded (Dec 2026) sit at exactly local noon: show their date only.
const TIMES_SINCE = new Date(2026, 11, 14).getTime();
export function hasTime(e: { date: number; createdAt?: number }): boolean {
  const d = new Date(e.date);
  const noon = d.getHours() === 12 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
  return !noon || (e.createdAt ?? 0) >= TIMES_SINCE;
}

/** "13 Dec, 9:52 am" (time only when recorded; year only when not this year). */
export function fmtWhen(e: { date: number; createdAt?: number }): string {
  const d = new Date(e.date);
  const day = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  return hasTime(e) ? `${day}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : day;
}
