// All values from the API are UTC ISO strings; everything here renders in the viewer's local timezone.
export const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const dateFmt = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const eur = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });

export const fmtDate = (v) => (v ? dateFmt.format(new Date(v)) : '—');
export const fmtDateTime = (v) => (v ? dateTimeFmt.format(new Date(v)) : '—');
export const fmtMoney = (v) => (v === null || v === undefined || v === '' ? '—' : eur.format(Number(v)));
export const fmtPct = (v) => (v === null || v === undefined || v === '' ? '—' : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`);
export function fmtDuration(days) {
  if (days === null || days === undefined) return '—';
  if (Math.abs(days) < 1) return `${Math.round(days * 24)} h`;
  return `${days.toLocaleString(undefined, { maximumFractionDigits: 1 })} d`;
}
export function relTime(v) {
  if (!v) return '';
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (Math.abs(diff) < 60) return 'just now';
  if (Math.abs(diff) < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (Math.abs(diff) < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  return rtf.format(-Math.round(diff / 86400), 'day');
}

// <input type="datetime-local"> works in local time; convert to/from UTC ISO.
export function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (s) => (s ? new Date(s).toISOString() : null);

export const avg = (arr) => {
  const v = arr.filter((x) => typeof x === 'number' && Number.isFinite(x));
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};
