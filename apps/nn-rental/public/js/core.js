// Shared helpers for the website and the admin dashboard.
(function () {
  const cfg = window.APP_CONFIG || {};
  const configured = cfg.supabaseUrl && !/YOUR-PROJECT-REF/.test(cfg.supabaseUrl) && cfg.supabaseAnonKey && !/YOUR-ANON/.test(cfg.supabaseAnonKey);
  if (cfg.theme === 'green') document.documentElement.dataset.brand = 'green';

  const sb = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'nn-rental-admin' }
  }) : null;

  const TZ = 'Asia/Manila';
  const manilaToday = (offset = 0) => {
    const d = new Date(Date.now() + 8 * 3600e3);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const rentalDays = (a, b) => Math.max(daysBetween(a, b), 1);
  const peso = n => n == null || n === '' ? '—' : '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
  const fmtDate = (d, opts) => d ? new Date(d + 'T00:00:00+08:00').toLocaleDateString('en-PH', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', ...opts }) : '';
  const fmtDateTime = t => t ? new Date(t).toLocaleString('en-PH', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const telHref = p => 'tel:' + String(p || '').replace(/[^0-9+]/g, '');
  const smsHref = p => 'sms:' + String(p || '').replace(/[^0-9+]/g, '');
  // Photos bundled with the site live under assets/; uploaded ones are in Supabase Storage.
  const isBundled = path => /^assets\//.test(path || '');
  const photoUrl = path => !path ? null : isBundled(path) ? path : sb ? sb.storage.from('vehicle-photos').getPublicUrl(path).data.publicUrl : null;
  const categoryLabel = c => ({ car: 'Car', van: 'Van', pickup: 'Pick-up', motorcycle: 'Motorcycle' }[c] || c);
  const CATEGORIES = ['car', 'van', 'pickup', 'motorcycle'];

  function errMessage(error) {
    if (!error) return '';
    if (error.hint && error.message) return error.message;               // our own validation messages
    if (/Failed to fetch|NetworkError|Load failed/i.test(error.message || '')) return 'Cannot reach the booking server. Check your internet connection and try again.';
    if (error.code === '42501') return 'You do not have permission to do that. Please sign in again.';
    return 'Something went wrong. Please try again, or call us.';
  }
  async function call(fn, args) {
    if (!sb) throw { message: 'The booking system is not connected yet (missing Supabase settings in js/config.js).', hint: 'NOT_CONFIGURED' };
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw error;
    return data;
  }
  async function notify(bookingId) {
    if (!sb) return null;
    try {
      const { data, error } = await sb.functions.invoke('notify', { body: { booking_id: bookingId } });
      if (error) return { error: true };
      return data;
    } catch { return { error: true }; }
  }

  // Shrinks a photo before upload (max 1600px) so uploads are quick on mobile data.
  async function resizeImage(file, max = 1600) {
    if (!/^image\//.test(file.type)) throw { message: 'Please choose a photo (JPG, PNG or WebP).', hint: 'BAD_FILE' };
    if (file.size > 25 * 1024 * 1024) throw { message: 'That photo is too large (over 25 MB).', hint: 'BAD_FILE' };
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) throw { message: 'That photo could not be read. Try a screenshot in JPG or PNG.', hint: 'BAD_FILE' };
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return blob;
  }
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

  let toastTimer;
  function toast(msg, kind = 'ok') {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.textContent = msg; el.className = 'toast show ' + kind;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3800);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Press and hold to copy: ' + text); }
  }

  window.App = { sb, configured, cfg, manilaToday, daysBetween, rentalDays, peso, fmtDate, fmtDateTime, esc, telHref, smsHref, photoUrl, isBundled, categoryLabel, CATEGORIES, errMessage, call, notify, toast, copy, resizeImage, newId };
})();
