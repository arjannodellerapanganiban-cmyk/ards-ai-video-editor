// PREVIEW ONLY: an in-memory stand-in for Supabase so the admin dashboard can be
// clicked through without a database. Sample bookings are labelled "(sample)".
// Nothing is saved; reloading the page resets everything.
(function () {
  const FLEET = window.PREVIEW_FLEET;               // the 15 real units (rates not set yet)
  const SITE = window.PREVIEW_SITE;
  const today = (o = 0) => { const d = new Date(Date.now() + 8 * 3600e3); d.setUTCDate(d.getUTCDate() + o); return d.toISOString().slice(0, 10); };
  const days = (a, b) => Math.max(Math.round((Date.parse(b) - Date.parse(a)) / 864e5), 1);
  const now = () => new Date().toISOString();
  const uid = () => 'p-' + Math.random().toString(36).slice(2, 10);
  const err = (hint, message) => ({ data: null, error: { hint, message, code: 'P0001' } });

  const vehicles = FLEET.map((v, i) => ({ ...v, is_listed: true, sort_order: (i + 1) * 10 }));
  const V = name => vehicles.find(v => v.name.startsWith(name));
  const customers = [
    { id: 'c1', full_name: 'Juan Dela Cruz (sample)', phone: '09170000001', email: 'juan.sample@example.com', created_at: now() },
    { id: 'c2', full_name: 'Maria Santos (sample)', phone: '09170000002', email: null, created_at: now() },
    { id: 'c3', full_name: 'Mark Rivera (sample)', phone: '09170000003', email: null, created_at: now() },
    { id: 'c4', full_name: 'Ana Reyes (sample)', phone: '09170000004', email: null, created_at: now() },
  ];
  const ref = s => 'NN-' + today().slice(2).replace(/-/g, '') + '-' + s;
  const hours = h => new Date(Date.now() + h * 3600e3).toISOString();
  const bookings = [
    { id: 'b1', ref: ref('SMPL1'), customer_id: 'c1', requested_vehicle_id: V('Toyota Hiace Commuter Deluxe (Gray)').id, vehicle_id: V('Toyota Hiace Commuter Deluxe (Gray)').id, wants_any: false, any_category: null,
      pickup_date: today(4), return_date: today(6), pickup_location: 'Pob. Mabinay', message: 'Family trip to Dumaguete (sample request)', status: 'pending', payment_status: 'unpaid', amount_paid: 0, daily_rate: null, total_amount: null, expires_at: hours(30), created_at: hours(-2) },
    { id: 'b2', ref: ref('SMPL2'), customer_id: 'c2', requested_vehicle_id: null, vehicle_id: null, wants_any: true, any_category: 'motorcycle',
      pickup_date: today(2), return_date: today(2), pickup_location: 'Mabinay public market', message: null, status: 'pending', payment_status: 'unpaid', amount_paid: 0, daily_rate: null, total_amount: null, expires_at: hours(5), created_at: hours(-1) },
    { id: 'b3', ref: ref('SMPL3'), customer_id: 'c3', requested_vehicle_id: V('Toyota Vios (Silver)').id, vehicle_id: V('Toyota Vios (Silver)').id, wants_any: false, any_category: null,
      pickup_date: today(1), return_date: today(3), pickup_location: 'Bais City', message: null, status: 'approved', payment_status: 'partial', amount_paid: 1000, daily_rate: null, total_amount: 4500, expires_at: hours(-20), created_at: hours(-26), decided_at: hours(-25) },
    { id: 'b4', ref: ref('SMPL4'), customer_id: 'c4', requested_vehicle_id: V('Toyota Vios (Silver)').id, vehicle_id: V('Toyota Vios (Silver)').id, wants_any: false, any_category: null,
      pickup_date: today(2), return_date: today(2), pickup_location: 'Pob. Mabinay', message: null, status: 'pending', payment_status: 'unpaid', amount_paid: 0, daily_rate: null, total_amount: null, expires_at: hours(40), created_at: hours(-0.5) },
    { id: 'b5', ref: ref('SMPL5'), customer_id: 'c1', requested_vehicle_id: V('Nissan Navara').id, vehicle_id: V('Nissan Navara').id, wants_any: false, any_category: null,
      pickup_date: today(-6), return_date: today(-5), pickup_location: 'Pob. Mabinay', message: null, status: 'rejected', payment_status: 'unpaid', amount_paid: 0, daily_rate: null, total_amount: null, decision_reason: 'Unit under maintenance (sample)', expires_at: hours(-150), created_at: hours(-170) },
  ];
  const events = { b1: [['submitted', hours(-2)]], b2: [['submitted', hours(-1)]], b3: [['submitted', hours(-26)], ['approved', hours(-25), 'Vehicle: Toyota Vios (Silver)'], ['payment', hours(-24), 'unpaid ₱0 → partial ₱1000 (total ₱4500)']], b4: [['submitted', hours(-0.5)]], b5: [['submitted', hours(-170)], ['rejected', hours(-160), 'Unit under maintenance (sample)']] };
  const log = (id, event, note) => (events[id] = events[id] || []).push([event, now(), note || null]);

  const overlap = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2;
  const isFree = (vid, p, r, ignore) => !bookings.some(b => b.vehicle_id === vid && ['approved', 'completed'].includes(b.status) && b.id !== ignore && overlap(b.pickup_date, b.return_date, p, r));
  const vj = v => v && ({ id: v.id, name: v.name, model: v.model, category: v.category, seats: v.seats, transmission: v.transmission, daily_rate: v.daily_rate, photo_path: v.photo_path, description: v.description, is_available: v.is_available });
  const json = b => {
    const c = customers.find(x => x.id === b.customer_id);
    return { ...b, days: days(b.pickup_date, b.return_date), customer: c, vehicle: vj(vehicles.find(v => v.id === b.vehicle_id)), requested_vehicle: vj(vehicles.find(v => v.id === b.requested_vehicle_id)),
      has_conflict: b.status === 'pending' && !!b.vehicle_id && !isFree(b.vehicle_id, b.pickup_date, b.return_date, b.id),
      balance: b.total_amount == null ? null : Math.max(b.total_amount - b.amount_paid, 0) };
  };
  const order = (a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.created_at.localeCompare(a.created_at);
  const find = id => bookings.find(b => b.id === id);

  const H = {
    admin_whoami: () => ({ is_admin: true }),
    get_site: () => SITE,
    admin_save_settings: ({ p }) => Object.assign(SITE, p),
    admin_dashboard: () => {
      const t = today(), n = s => bookings.filter(b => b.status === s).length;
      return { today: t, total: bookings.length, pending: n('pending'), approved: n('approved'), rejected: n('rejected'), cancelled: n('cancelled'), expired: n('expired'), completed: n('completed'),
        unpaid: bookings.filter(b => ['approved', 'completed'].includes(b.status) && ['unpaid', 'partial'].includes(b.payment_status)).length,
        out_today: bookings.filter(b => b.status === 'approved' && b.pickup_date <= t && t <= b.return_date).length,
        vehicles: vehicles.filter(v => v.is_listed).length, vehicles_available: vehicles.filter(v => v.is_listed && v.is_available).length };
    },
    admin_list_bookings: ({ p_status, p_search, p_payment, p_limit = 50, p_offset = 0 }) => {
      const q = (p_search || '').toLowerCase();
      const rows = bookings.filter(b => (!p_status || b.status === p_status) && (!p_payment || b.payment_status === p_payment)).map(json)
        .filter(b => !q || [b.ref, b.customer.full_name, b.customer.phone, b.vehicle?.name || ''].some(s => s.toLowerCase().includes(q))).sort(order);
      return { total: rows.length, rows: rows.slice(p_offset, p_offset + p_limit) };
    },
    admin_get_booking: ({ p_id }) => {
      const b = find(p_id);
      return { ...json(b), events: (events[b.id] || []).map(([event, created_at, note]) => ({ event, created_at, note })), notifications: [],
        candidates: vehicles.filter(v => v.is_listed && (!b.any_category || v.category === b.any_category || v.id === b.vehicle_id))
          .map(v => ({ ...vj(v), free: v.is_available && isFree(v.id, b.pickup_date, b.return_date, b.id) })).sort((x, y) => y.free - x.free),
        customer_history: bookings.filter(o => o.customer_id === b.customer_id && o.id !== b.id).map(o => ({ id: o.id, ref: o.ref, status: o.status })) };
    },
    admin_approve_booking: ({ p_id, p_vehicle_id }) => {
      const b = find(p_id);
      if (b.status !== 'pending') return err('INVALID_STATUS', 'Only pending requests can be approved.');
      const v = vehicles.find(x => x.id === (p_vehicle_id || b.vehicle_id)) || vehicles.find(x => x.is_listed && x.is_available && (!b.any_category || x.category === b.any_category) && isFree(x.id, b.pickup_date, b.return_date, b.id));
      if (!v) return err('NO_VEHICLE_AVAILABLE', 'No vehicle is free for these dates.');
      if (!isFree(v.id, b.pickup_date, b.return_date, b.id)) return err('DATE_CONFLICT', v.name + ' already has an approved booking on these dates.');
      Object.assign(b, { status: 'approved', vehicle_id: v.id, daily_rate: v.daily_rate, total_amount: v.daily_rate == null ? null : v.daily_rate * days(b.pickup_date, b.return_date), decided_at: now() });
      log(b.id, 'approved', 'Vehicle: ' + v.name); return json(b);
    },
    admin_set_status: ({ p_id, p_status, p_reason }) => {
      const b = find(p_id), from = b.status;
      const okMove = { rejected: ['pending'], cancelled: ['pending', 'approved'], completed: ['approved'] }[p_status] || [];
      if (!okMove.includes(from)) return err('INVALID_STATUS', `A ${from} booking cannot be marked ${p_status}.`);
      b.status = p_status; if (p_reason) b.decision_reason = p_reason; log(b.id, p_status, p_reason); return json(b);
    },
    admin_update_payment: ({ p_id, p_payment_status, p_amount_paid, p_total_amount }) => {
      const b = find(p_id); b.payment_status = p_payment_status; b.amount_paid = p_amount_paid; if (p_total_amount != null) b.total_amount = p_total_amount;
      log(b.id, 'payment', `${p_payment_status} ₱${p_amount_paid}${p_total_amount != null ? ` (total ₱${p_total_amount})` : ''}`); return json(b);
    },
    admin_update_note: ({ p_id, p_note }) => { const b = find(p_id); b.admin_note = p_note; return json(b); },
    admin_list_vehicles: () => vehicles.map(v => ({ ...v,
      out_now: bookings.some(b => b.vehicle_id === v.id && b.status === 'approved' && b.pickup_date <= today() && today() <= b.return_date),
      upcoming: bookings.filter(b => b.vehicle_id === v.id && b.status === 'approved' && b.return_date >= today()).map(b => ({ id: b.id, ref: b.ref, pickup_date: b.pickup_date, return_date: b.return_date })) })),
    admin_save_vehicle: ({ p }) => {
      const v = p.id ? vehicles.find(x => x.id === p.id) : (vehicles.push({ id: uid(), is_listed: true, photo_path: null }), vehicles[vehicles.length - 1]);
      Object.assign(v, Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'id'))); return v;
    },
    admin_remove_vehicle: ({ p_id }) => {
      if (bookings.some(b => b.vehicle_id === p_id && b.status === 'approved' && b.return_date >= today())) return err('VEHICLE_IN_USE', 'This vehicle has upcoming approved bookings. Cancel or move them first.');
      const v = vehicles.find(x => x.id === p_id); v.is_listed = false; v.is_available = false; return { archived: true };
    },
    admin_schedule: ({ p_from, p_to }) => bookings.filter(b => ['approved', 'completed', 'pending'].includes(b.status) && b.vehicle_id && overlap(b.pickup_date, b.return_date, p_from, p_to))
      .map(b => ({ id: b.id, ref: b.ref, status: b.status, vehicle_id: b.vehicle_id, pickup_date: b.pickup_date, return_date: b.return_date, customer: customers.find(c => c.id === b.customer_id).full_name })),
    admin_list_customers: ({ p_search }) => customers.filter(c => !p_search || (c.full_name + c.phone).toLowerCase().includes(p_search.toLowerCase())).map(c => {
      const mine = bookings.filter(b => b.customer_id === c.id);
      return { ...c, bookings: mine.length, approved: mine.filter(b => ['approved', 'completed'].includes(b.status)).length, unpaid: mine.filter(b => ['approved', 'completed'].includes(b.status) && b.payment_status !== 'paid').length };
    }),
  };

  const client = {
    rpc: async (fn, args = {}) => { const h = H[fn]; if (!h) return err('PREVIEW', 'Not available in the preview.'); const r = h(args); return r && r.error ? r : { data: r, error: null }; },
    auth: {
      getSession: async () => ({ data: { session: { user: { email: 'owner (preview)' } } } }),
      getUser: async () => ({ data: { user: { email: 'Preview mode, not signed in' } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ error: null }), signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({ error: { message: 'Not available in the preview.' } }), updateUser: async () => ({ error: null }),
    },
    storage: { from: () => ({ getPublicUrl: p => ({ data: { publicUrl: p } }), upload: async () => ({ error: { message: 'Photo upload is not available in the preview' } }), remove: async () => ({}) }) },
    functions: { invoke: async () => ({ data: { sent: [], failed: [], not_configured: ['approved|email|customer', 'approved|sms|customer'] }, error: null }) },
  };
  window.supabase = { createClient: () => client };
})();
