// Admin dashboard. Every action goes through admin_* database functions,
// which check that the signed-in user is listed in public.admins.
(function () {
  const A = window.App, sb = A.sb;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = A.esc;
  const state = { view: 'dashboard', status: '', payment: '', search: '', offset: 0, rows: [], total: 0, vehicles: [], calStart: A.manilaToday(), current: null, settings: null };
  const PAGE = 40;

  // ---------------- auth ----------------
  async function boot() {
    if (!sb) { showLogin('The dashboard is not connected yet. Add your Supabase URL and anon key in js/config.js.'); $('#loginBtn').disabled = true; return; }
    sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') { $('#authView').hidden = false; $('#appView').hidden = true; $('#loginForm').hidden = true; $('#resetForm').hidden = false; }
      if (event === 'SIGNED_OUT') showLogin();
    });
    const { data } = await sb.auth.getSession();
    if (data.session && !/type=recovery/.test(location.hash)) await enter(); else if (!/type=recovery/.test(location.hash)) showLogin();
  }
  function showLogin(msg) {
    $('#appView').hidden = true; $('#authView').hidden = false; $('#loginForm').hidden = false; $('#resetForm').hidden = true;
    $('#loginError').hidden = !msg; $('#loginError').textContent = msg || '';
  }
  async function enter() {
    try {
      const who = await A.call('admin_whoami');
      if (!who?.is_admin) { await sb.auth.signOut(); showLogin('This account is not an admin. Ask the developer to add it to the admins list.'); return; }
    } catch (e) { showLogin(A.errMessage(e)); return; }
    const { data } = await sb.auth.getUser();
    $('#whoami').textContent = data?.user?.email || '';
    try { state.settings = await A.call('admin_get_settings'); } catch { /* settings view will retry */ }
    $('#authView').hidden = true; $('#appView').hidden = false;
    show(location.hash.slice(1) || 'dashboard');
  }
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#loginBtn'); btn.disabled = true; btn.textContent = 'Signing in…'; $('#loginError').hidden = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('#loginEmail').value.trim(), password: $('#loginPassword').value });
    btn.disabled = false; btn.textContent = 'Sign in';
    if (error) { $('#loginError').textContent = /invalid/i.test(error.message) ? 'Wrong email or password.' : A.errMessage(error); $('#loginError').hidden = false; return; }
    $('#loginPassword').value = '';
    await enter();
  });
  $('#forgotBtn').onclick = async () => {
    const email = $('#loginEmail').value.trim();
    if (!email) { $('#loginError').textContent = 'Type your email above first, then tap "Forgot password?".'; $('#loginError').hidden = false; return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    $('#loginError').hidden = false;
    $('#loginError').textContent = error ? A.errMessage(error) : 'If that email belongs to an admin, a reset link is on its way. Check your inbox.';
  };
  $('#resetForm').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('#newPassword').value;
    if (pw.length < 8) { $('#resetError').textContent = 'Use at least 8 characters.'; $('#resetError').hidden = false; return; }
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) { $('#resetError').textContent = A.errMessage(error); $('#resetError').hidden = false; return; }
    history.replaceState(null, '', location.pathname); A.toast('Password updated'); await enter();
  });
  const logout = async () => { await sb.auth.signOut(); showLogin(); };
  $('#logoutBtn').onclick = logout;

  // ---------------- navigation ----------------
  function show(view) {
    if (!['dashboard', 'bookings', 'calendar', 'vehicles', 'customers', 'settings'].includes(view)) view = 'dashboard';
    state.view = view;
    $$('.view').forEach(v => v.hidden = v.id !== 'view-' + view);
    $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
    ({ dashboard: loadDashboard, bookings: () => loadBookings(true), calendar: loadCalendar, vehicles: loadVehicles, customers: loadCustomers, settings: loadSettings })[view]();
    window.scrollTo(0, 0);
  }
  $$('#nav button').forEach(b => b.onclick = () => show(b.dataset.view));
  $$('[data-refresh]').forEach(b => b.onclick = () => show(state.view));
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-goto]');
    if (g) { state.status = g.dataset.status ?? ''; setTab(); show(g.dataset.goto); }
  });

  const fail = e => A.toast(A.errMessage(e), 'bad');
  const pill = (s, label) => `<span class="pill ${esc(s)}">${esc(label || String(s).replace('_', ' '))}</span>`;
  const dpPct = () => Number(state.settings?.downpayment_percent ?? 30);
  const vehicleLabel = b => b.vehicle?.name || b.requested_vehicle?.name || (b.any_category ? 'Any ' + b.any_category : 'Any available');

  function rowHtml(b) {
    return `<button class="row" type="button" data-open="${b.id}">
      <span class="ref">${esc(b.ref)}<small>${esc(A.fmtDateTime(b.created_at))}</small></span>
      <span class="who"><b>${esc(b.customer?.full_name)}</b><small>${esc(b.customer?.phone)}</small></span>
      <span class="c-veh">${esc(vehicleLabel(b))}${b.wants_any && !b.vehicle ? '<small>Customer chose "any"</small>' : ''}${b.has_conflict ? '<small class="warn-chip">Dates clash with another booking</small>' : ''}${b.status === 'awaiting_payment' ? (b.proof_submitted_at ? '<small class="ok-chip">Receipt sent: check and confirm</small>' : `<small>Down payment ${A.peso(b.downpayment_due)} due ${esc(A.fmtDateTime(b.payment_deadline))}</small>`) : ''}</span>
      <span class="c-date">${esc(A.fmtDate(b.pickup_date, { year: undefined }))} – ${esc(A.fmtDate(b.return_date))}<small>${b.days} day${b.days > 1 ? 's' : ''}</small></span>
      <span class="c-status">${pill(b.status)}</span>
      <span class="c-pay">${['approved', 'completed'].includes(b.status) ? pill(b.payment_status) : ''}</span>
    </button>`;
  }
  function bindRows(root) { root.querySelectorAll('[data-open]').forEach(r => r.onclick = () => openBooking(r.dataset.open)); }

  // ---------------- dashboard ----------------
  async function loadDashboard() {
    try {
      const [s, pend, waiting, recent] = await Promise.all([A.call('admin_dashboard'), A.call('admin_list_bookings', { p_status: 'pending', p_limit: 10 }),
        A.call('admin_list_bookings', { p_status: 'awaiting_payment', p_limit: 20 }), A.call('admin_list_bookings', { p_limit: 8 })]);
      pend.rows = waiting.rows.filter(b => b.proof_submitted_at).concat(pend.rows);
      const cards = [['Pending', s.pending, 'pending', 'bookings', 'pending'], ['Awaiting payment' + (s.proofs_to_check ? ` · ${s.proofs_to_check} receipt${s.proofs_to_check > 1 ? 's' : ''} to check` : ''), s.awaiting_payment, 'awaiting', 'bookings', 'awaiting_payment'], ['Approved', s.approved, 'approved', 'bookings', 'approved'],
        ['Unpaid / partial', s.unpaid, 'unpaid', 'bookings', 'approved'], ['Out today', s.out_today, '', 'calendar', ''], ['Vehicles available', `${s.vehicles_available}/${s.vehicles}`, '', 'vehicles', '']];
      $('#stats').innerHTML = cards.map(([l, n, cls, go, st]) => `<button class="stat ${cls}" data-goto="${go}" data-status="${st}"><b>${esc(n)}</b><span>${l}</span></button>`).join('');
      const todo = s.pending + (s.proofs_to_check || 0);
      $('#navPending').hidden = !todo; $('#navPending').textContent = todo;
      $('#pendingList').innerHTML = pend.rows.length ? pend.rows.map(rowHtml).join('') : '<div class="empty">No requests waiting. New requests will show up here.</div>';
      $('#recentList').innerHTML = recent.rows.length ? recent.rows.map(rowHtml).join('') : '<div class="empty">No bookings yet. Share your website link to start receiving requests.</div>';
      bindRows($('#view-dashboard'));
      $('#noVehicles')?.remove();
      if (!s.vehicles) $('#pendingList').insertAdjacentHTML('beforebegin', '<div class="alert info" id="noVehicles">Add your vehicles first so customers can choose them. <button class="link" data-goto="vehicles">Add vehicles →</button></div>');
    } catch (e) { fail(e); }
  }

  // ---------------- bookings ----------------
  function setTab() { $$('#statusTabs button').forEach(b => b.classList.toggle('active', b.dataset.s === state.status)); }
  $$('#statusTabs button').forEach(b => b.onclick = () => { state.status = b.dataset.s; setTab(); loadBookings(true); });
  let searchTimer;
  $('#bookingSearch').addEventListener('input', e => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.search = e.target.value; loadBookings(true); }, 300); });
  $('#paymentFilter').onchange = e => { state.payment = e.target.value; loadBookings(true); };
  $('#moreBtn').onclick = () => loadBookings(false);

  async function loadBookings(reset) {
    if (reset) { state.offset = 0; state.rows = []; }
    try {
      const r = await A.call('admin_list_bookings', { p_status: state.status || null, p_search: state.search || null, p_payment: state.payment || null, p_limit: PAGE, p_offset: state.offset });
      state.rows = state.rows.concat(r.rows); state.total = r.total; state.offset += r.rows.length;
      $('#bookingList').innerHTML = state.rows.length ? state.rows.map(rowHtml).join('') : '<div class="empty">No bookings match.</div>';
      bindRows($('#bookingList'));
      $('#moreBtn').hidden = state.rows.length >= state.total;
    } catch (e) { fail(e); }
  }

  // ---------------- booking drawer ----------------
  const drawer = $('#drawer');
  function closeDrawer() { drawer.hidden = true; state.current = null; }
  drawer.querySelectorAll('[data-close]').forEach(b => b.onclick = closeDrawer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#confirmModal').hidden) return; if (!$('#vehicleModal').hidden) closeVehicle(); else if (!drawer.hidden) closeDrawer(); } });

  async function openBooking(id) {
    drawer.hidden = false; $('#drawerBody').innerHTML = '<p class="muted">Loading…</p>'; $('#dTitle').textContent = '';
    try { renderBooking(await A.call('admin_get_booking', { p_id: id })); } catch (e) { $('#drawerBody').innerHTML = `<div class="alert bad">${esc(A.errMessage(e))}</div>`; }
  }

  function renderBooking(b, notice) {
    state.current = b;
    $('#dTitle').textContent = b.ref;
    $('#dStatus').innerHTML = pill(b.status) + (['approved', 'completed'].includes(b.status) ? ' ' + pill(b.payment_status) : '');
    const c = b.customer;
    const free = b.candidates.filter(v => v.free);
    const pending = b.status === 'pending', waiting = b.status === 'awaiting_payment';
    const expiresSoon = pending && (new Date(b.expires_at) - Date.now()) < 6 * 3600e3;
    const smsText = encodeURIComponent(`Hi ${c.full_name}, this is N&N Rentals about your booking ${b.ref}.`);
    $('#drawerBody').innerHTML = `
      ${notice ? `<div class="alert ${notice.kind}">${notice.html}</div>` : ''}
      ${pending ? `<div class="alert ${expiresSoon ? 'bad' : 'warn'}">Waiting for your decision. Expires ${esc(A.fmtDateTime(b.expires_at))}.</div>` : ''}
      ${b.has_conflict ? '<div class="alert bad">The requested vehicle already has a booking on these dates. Assign another vehicle or reject.</div>' : ''}
      ${waiting ? `<div class="alert ${b.proof_submitted_at ? 'ok' : 'info'}">${b.proof_submitted_at ? 'The customer sent a payment receipt. Check it, then confirm below.' : `Waiting for the ${A.peso(b.downpayment_due)} down payment. If it isn't confirmed by ${esc(A.fmtDateTime(b.payment_deadline))}, the dates are released automatically.`}</div>` : ''}
      <div class="box"><h3>Customer</h3>
        <dl class="kv"><dt>Name</dt><dd>${esc(c.full_name)}</dd><dt>Mobile</dt><dd>${esc(c.phone)}</dd>${c.email ? `<dt>Email</dt><dd>${esc(c.email)}</dd>` : ''}</dl>
        <div class="acts-row"><a class="btn btn-ghost btn-sm" href="${A.telHref(c.phone)}">Call</a><a class="btn btn-ghost btn-sm" href="${A.smsHref(c.phone)}?body=${smsText}">Text</a>${c.email ? `<a class="btn btn-ghost btn-sm" href="mailto:${esc(c.email)}?subject=${encodeURIComponent('Your booking ' + b.ref)}">Email</a>` : ''}</div>
        ${b.customer_history.length ? `<p class="muted">Previous bookings: ${b.customer_history.map(h => `${esc(h.ref)} (${esc(h.status)})`).join(', ')}</p>` : ''}
      </div>
      <div class="box"><h3>Request</h3>
        <dl class="kv">
          <dt>Vehicle</dt><dd>${esc(vehicleLabel(b))}${b.requested_vehicle && b.vehicle && b.requested_vehicle.id !== b.vehicle.id ? ` <span class="muted">(asked for ${esc(b.requested_vehicle.name)})</span>` : ''}</dd>
          <dt>Dates</dt><dd>${esc(A.fmtDate(b.pickup_date))} – ${esc(A.fmtDate(b.return_date))} · ${b.days} day${b.days > 1 ? 's' : ''}</dd>
          <dt>Pick-up</dt><dd>${esc(b.pickup_location)}</dd>
          ${b.message ? `<dt>Message</dt><dd>${esc(b.message)}</dd>` : ''}
          <dt>${['approved', 'completed', 'awaiting_payment'].includes(b.status) ? 'Total' : 'Estimate'}</dt><dd>${b.total_amount != null ? A.peso(b.total_amount) + (b.daily_rate != null ? ` <span class="muted">(${A.peso(b.daily_rate)}/day)</span>` : '') : (['approved', 'completed'].includes(b.status) ? 'No price yet. Enter the total under Payment.' : 'Set when you approve (vehicles without a rate: enter the total after approving)')}</dd>
          ${b.decision_reason ? `<dt>Reason</dt><dd>${esc(b.decision_reason)}</dd>` : ''}
          <dt>Submitted</dt><dd>${esc(A.fmtDateTime(b.created_at))}</dd>
        </dl>
      </div>
      ${pending ? `<div class="box"><h3>Decision</h3>
        <label>Assign vehicle
          <select id="assignVehicle">${b.candidates.map(v => `<option value="${v.id}" ${v.free ? '' : 'disabled'} ${(b.vehicle?.id === v.id && v.free) ? 'selected' : ''}>${esc(v.name)}${v.daily_rate == null ? '' : ' · ' + A.peso(v.daily_rate) + '/day'}${v.free ? '' : (v.is_available ? ' — booked' : ' — switched off')}</option>`).join('')}</select>
        </label>
        <label>Total price (₱)<input id="approveTotal" type="number" min="0" step="1" placeholder="Required for vehicles without a daily rate"></label>
        <p class="muted" id="dpPreview"></p>
        ${free.length ? '' : '<div class="alert bad">No vehicle is free for these dates.</div>'}
        <div class="acts-row"><button class="btn btn-ok" id="approveBtn" ${free.length ? '' : 'disabled'}>${dpPct() > 0 ? `Approve &amp; request ${dpPct()}% down payment` : 'Approve booking'}</button><button class="btn btn-danger" id="rejectBtn">Reject</button></div>
      </div>` : ''}
      ${waiting ? `<div class="box"><h3>Down payment</h3>
        <dl class="kv"><dt>Due</dt><dd>${A.peso(b.downpayment_due)} <span class="muted">(${A.peso(b.total_amount)} total)</span></dd>
          <dt>Deadline</dt><dd>${esc(A.fmtDateTime(b.payment_deadline))}</dd>
          <dt>Reference no.</dt><dd>${b.proof_reference ? `<span class="sel">${esc(b.proof_reference)}</span>` : '<span class="muted">Not sent yet</span>'}</dd>
          <dt>Receipt</dt><dd>${b.proof_path ? '<button class="btn btn-ghost btn-sm" id="viewProof">View receipt</button>' : '<span class="muted">No screenshot yet</span>'}</dd></dl>
        <div id="proofImg"></div>
        <label>Amount received (₱), at least ${A.peso(b.downpayment_due)}<input id="dpAmount" type="number" min="${Number(b.downpayment_due) || 1}" step="1" value="${Number(b.downpayment_due) || ''}"></label>
        <div class="acts-row"><button class="btn btn-ok" id="confirmPayBtn">Down payment received: confirm booking</button><button class="btn btn-danger" id="cancelBtn">Cancel booking</button></div>
      </div>` : ''}
      ${['approved', 'completed'].includes(b.status) ? `<div class="box"><h3>Payment</h3>
        <div class="grid2">
          <label>Status<select id="payStatus">${['unpaid', 'partial', 'paid', 'refunded'].map(s => `<option value="${s}" ${b.payment_status === s ? 'selected' : ''}>${({ unpaid: 'Unpaid', partial: 'Partially paid', paid: 'Paid', refunded: 'Refunded' })[s]}</option>`).join('')}</select></label>
          <label>Amount paid (₱)<input id="payAmount" type="number" min="0" step="1" value="${Number(b.amount_paid)}"></label>
          <label class="span2">Total price (₱)<input id="payTotal" type="number" min="0" step="1" value="${b.total_amount ?? ''}" placeholder="Agreed total for this booking"></label>
        </div>
        <p class="muted">Balance: <b>${A.peso(b.balance)}</b></p>
        <button class="btn btn-primary btn-sm" id="paySave">Save payment</button>
      </div>` : ''}
      ${b.status === 'approved' ? `<div class="box"><h3>Booking</h3><div class="acts-row"><button class="btn btn-ghost" id="completeBtn">Mark as returned / completed</button><button class="btn btn-danger" id="cancelBtn">Cancel booking</button></div></div>` : ''}
      ${pending ? `<div class="acts-row"><button class="btn btn-ghost btn-sm" id="cancelBtn">Cancel request</button></div>` : ''}
      <div class="box"><h3>Private note</h3><textarea id="noteText" rows="2" maxlength="2000" placeholder="Only you can see this">${esc(b.admin_note || '')}</textarea><button class="btn btn-ghost btn-sm" id="noteSave">Save note</button></div>
      <div class="box"><h3>History</h3><ul class="timeline">${b.events.map(e => `<li><time>${esc(A.fmtDateTime(e.created_at))}</time><span><b>${esc(e.event)}</b>${e.note ? ' — ' + esc(e.note) : ''}</span></li>`).join('')}</ul></div>
      <div class="box"><h3>Notifications sent</h3>${b.notifications.length ? `<ul class="timeline">${b.notifications.map(n => `<li><time>${esc(A.fmtDateTime(n.created_at))}</time><span>${esc(n.event)} · ${esc(n.channel)} to ${esc(n.audience)} (${esc(n.recipient || '')}): <b>${esc(n.status)}</b></span></li>`).join('')}</ul>` : '<p class="muted">None recorded. If notifications are not set up, contact the customer directly.</p>'}</div>`;

    const on = (id, fn) => { const n = $('#' + id); if (n) n.onclick = fn; };
    on('approveBtn', () => act('approve'));
    on('confirmPayBtn', () => act('confirm'));
    on('viewProof', async () => {
      const { data, error } = await sb.storage.from('payment-proofs').createSignedUrl(b.proof_path, 600);
      if (error || !data?.signedUrl) { fail({ message: 'The receipt could not be opened. Please try again.', hint: 'PROOF' }); return; }
      $('#proofImg').innerHTML = `<a href="${esc(data.signedUrl)}" target="_blank" rel="noopener"><img class="proof-img" src="${esc(data.signedUrl)}" alt="Payment receipt sent by the customer"></a>`;
    });
    const sel = $('#assignVehicle'), tot = $('#approveTotal');
    const preview = () => {
      if (!sel) return;
      const v = b.candidates.find(x => x.id === sel.value);
      const rateTotal = v && v.daily_rate != null ? v.daily_rate * b.days : null;
      tot.placeholder = rateTotal != null ? `${A.peso(rateTotal)} from the daily rate (type to change)` : 'Required: this vehicle has no daily rate';
      const total = tot.value !== '' ? Number(tot.value) : rateTotal;
      $('#dpPreview').textContent = dpPct() > 0
        ? (total != null ? `Customer pays ${A.peso(Math.round(total * dpPct() / 100))} (${dpPct()}% of ${A.peso(total)}) within ${state.settings?.payment_deadline_hours ?? 12} hours to confirm.` : 'Enter the total price to calculate the down payment.')
        : (total != null ? `Total ${A.peso(total)}.` : '');
    };
    if (sel) { sel.onchange = preview; tot.oninput = preview; preview(); }
    on('rejectBtn', () => ask('Reject this request?', 'The customer will be told it could not be accepted.', true, r => act('rejected', r)));
    on('cancelBtn', () => ask('Cancel this booking?', 'The dates become free for other customers.', true, r => act('cancelled', r)));
    on('completeBtn', () => ask('Mark as completed?', 'Use this after the vehicle is returned.', false, () => act('completed')));
    on('paySave', async () => {
      try { renderBooking(await A.call('admin_update_payment', { p_id: b.id, p_payment_status: $('#payStatus').value, p_amount_paid: Number($('#payAmount').value || 0), p_total_amount: $('#payTotal').value === '' ? null : Number($('#payTotal').value) }).then(() => A.call('admin_get_booking', { p_id: b.id })), { kind: 'ok', html: 'Payment saved.' }); refreshBehind(); } catch (e) { fail(e); }
    });
    on('noteSave', async () => { try { await A.call('admin_update_note', { p_id: b.id, p_note: $('#noteText').value }); A.toast('Note saved'); } catch (e) { fail(e); } });
  }

  async function act(kind, reason) {
    const b = state.current; if (!b) return;
    const btns = $$('#drawerBody .btn'); btns.forEach(x => x.disabled = true);
    try {
      if (kind === 'approve') {
        const t = $('#approveTotal')?.value;
        var res = await A.call('admin_approve_booking', { p_id: b.id, p_vehicle_id: $('#assignVehicle')?.value || null, p_total: t ? Number(t) : null });
      } else if (kind === 'confirm') {
        res = await A.call('admin_confirm_payment', { p_id: b.id, p_amount: Number($('#dpAmount').value || 0) });
      } else res = await A.call('admin_set_status', { p_id: b.id, p_status: kind, p_reason: reason || null });
    } catch (e) {
      btns.forEach(x => x.disabled = false);
      const fresh = await A.call('admin_get_booking', { p_id: b.id }).catch(() => b);
      renderBooking(fresh, { kind: 'bad', html: esc(A.errMessage(e)) }); return;
    }
    let notice = { kind: 'ok', html: { approve: res.status === 'awaiting_payment' ? `Approved. Down payment of ${A.peso(res.downpayment_due)} requested; the customer has until ${esc(A.fmtDateTime(res.payment_deadline))}.` : 'Booking approved.',
      confirm: 'Down payment recorded. The booking is confirmed.', rejected: 'Request rejected.', cancelled: 'Booking cancelled.', completed: 'Marked as completed.' }[kind] };
    if (kind !== 'completed') {
      const n = await A.notify(b.id);
      const phone = esc(b.customer.phone);
      if (!n || n.error) notice = { kind: 'warn', html: `${notice.html} The notification service did not respond. Please call or text the customer: <a href="${A.telHref(b.customer.phone)}">${phone}</a>.` };
      else {
        const sent = (n.sent || []).filter(k => k.endsWith('customer'));
        const failed = (n.failed || []).filter(k => k.endsWith('customer'));
        if (sent.length) notice.html += ` Customer notified by ${sent.map(k => k.split('|')[1] === 'sms' ? 'SMS' : 'email').join(' and ')}.`;
        if (failed.length) notice = { kind: 'warn', html: notice.html + ` Sending by ${failed.map(k => k.split('|')[1]).join(' and ')} failed. Please call or text <a href="${A.telHref(b.customer.phone)}">${phone}</a>.` };
        else if (!sent.length) notice = { kind: 'warn', html: notice.html + ` Automatic customer notifications are not set up. Please call or text <a href="${A.telHref(b.customer.phone)}">${phone}</a>.` };
      }
    }
    renderBooking(await A.call('admin_get_booking', { p_id: b.id }), notice);
    refreshBehind();
  }
  function refreshBehind() { if (state.view === 'bookings') loadBookings(true); else if (state.view === 'dashboard') loadDashboard(); else if (state.view === 'calendar') loadCalendar(); }

  // ---------------- confirm dialog ----------------
  function ask(title, text, withReason, onOk) {
    const m = $('#confirmModal');
    $('#cTitle').textContent = title; $('#cText').textContent = text; $('#cReasonWrap').hidden = !withReason; $('#cReason').value = '';
    m.hidden = false; (withReason ? $('#cReason') : $('#cOk')).focus();
    const close = () => { m.hidden = true; $('#confirmForm').onsubmit = null; };
    $('#cCancel').onclick = close;
    $('#confirmForm').onsubmit = e => { e.preventDefault(); const r = $('#cReason').value.trim(); close(); onOk(r); };
  }

  // ---------------- calendar ----------------
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  $('#calPrev').onclick = () => { state.calStart = addDays(state.calStart, -14); loadCalendar(); };
  $('#calNext').onclick = () => { state.calStart = addDays(state.calStart, 14); loadCalendar(); };
  $('#calToday').onclick = () => { state.calStart = A.manilaToday(); loadCalendar(); };
  async function loadCalendar() {
    const N = 14, start = state.calStart, end = addDays(start, N - 1), today = A.manilaToday();
    $('#calLabel').textContent = `${A.fmtDate(start, { year: undefined })} – ${A.fmtDate(end)}`;
    try {
      const [vehicles, items] = await Promise.all([A.call('admin_list_vehicles'), A.call('admin_schedule', { p_from: start, p_to: end })]);
      const vs = vehicles.filter(v => v.is_listed);
      const cal = $('#calendar');
      cal.style.gridTemplateColumns = `170px repeat(${N}, 1fr)`;
      if (!vs.length) { cal.style.gridTemplateColumns = '1fr'; cal.innerHTML = '<div class="empty">Add vehicles to see their schedule.</div>'; return; }
      let html = '<div class="c hd"></div>';
      for (let i = 0; i < N; i++) { const d = addDays(start, i); const dt = new Date(d + 'T00:00:00Z'); html += `<div class="c hd ${d === today ? 'today' : ''}">${dt.toLocaleDateString('en-PH', { weekday: 'short', timeZone: 'UTC' })}<br>${dt.getUTCDate()}</div>`; }
      for (const v of vs) {
        html += `<div class="c vn">${esc(v.name)}</div>`;
        for (let i = 0; i < N; i++) {
          const d = addDays(start, i);
          const bars = items.filter(b => b.vehicle_id === v.id && b.pickup_date <= d && b.return_date >= d && (b.pickup_date === d || i === 0));
          html += `<div class="c ${v.is_available ? '' : 'off-cell'}">${bars.map(b => {
            const s = b.pickup_date < start ? start : b.pickup_date; const e = b.return_date > end ? end : b.return_date;
            const span = A.daysBetween(s, e) + 1;
            return `<button class="bar ${b.status}" data-open="${b.id}" style="left:3px;width:calc(${span * 100}% + ${(span - 1)}px - 6px)" title="${esc(b.ref)} · ${esc(b.customer)}">${esc(b.customer)}</button>`;
          }).join('')}</div>`;
        }
      }
      cal.innerHTML = html; bindRows(cal);
    } catch (e) { fail(e); }
  }

  // ---------------- vehicles ----------------
  async function loadVehicles() {
    try {
      state.vehicles = await A.call('admin_list_vehicles');
      const box = $('#vehicleList');
      if (!state.vehicles.length) { box.innerHTML = '<div class="empty">No vehicles yet. Tap "+ Add vehicle" to add your first car or motorcycle.</div>'; return; }
      box.innerHTML = state.vehicles.map(v => {
        const img = A.photoUrl(v.photo_path);
        return `<article class="vcard ${v.is_listed ? '' : 'archived'}">
          <div class="ph">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : 'No photo'}</div>
          <div class="b"><h3>${esc(v.name)}</h3>
            <span class="muted">${esc(A.categoryLabel(v.category))} · ${v.seats} seats${v.model ? ' · ' + esc(v.model) : ''}</span>
            <span class="rate">${v.daily_rate == null ? 'No rate set <small class="muted">(site shows "Ask for rate")</small>' : A.peso(v.daily_rate) + ' / day'}</span>
            ${!v.is_listed ? '<span class="pill cancelled">Archived (hidden from website)</span>' : `<label class="switch"><input type="checkbox" data-toggle="${v.id}" ${v.is_available ? 'checked' : ''}> ${v.is_available ? 'Available' : 'Not available'}</label>`}
            ${v.out_now ? '<span class="pill approved">Rented out today</span>' : ''}
            ${v.upcoming.length ? `<span class="up">Upcoming: ${v.upcoming.slice(0, 3).map(u => `${esc(A.fmtDate(u.pickup_date, { year: undefined }))}–${esc(A.fmtDate(u.return_date, { year: undefined }))}`).join(', ')}${v.upcoming.length > 3 ? ` +${v.upcoming.length - 3} more` : ''}</span>` : '<span class="up">No upcoming bookings</span>'}
          </div>
          <div class="acts"><button class="btn btn-ghost btn-sm" data-edit="${v.id}">Edit</button>${v.is_listed ? `<button class="btn btn-ghost btn-sm" data-remove="${v.id}">Remove</button>` : `<button class="btn btn-ghost btn-sm" data-restore="${v.id}">Show on website</button>`}</div>
        </article>`;
      }).join('');
      box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openVehicle(state.vehicles.find(v => v.id === b.dataset.edit)));
      box.querySelectorAll('[data-toggle]').forEach(t => t.onchange = async () => {
        const v = state.vehicles.find(x => x.id === t.dataset.toggle);
        try { await A.call('admin_save_vehicle', { p: { ...pick(v), is_available: t.checked } }); A.toast(t.checked ? `${v.name} is available` : `${v.name} is marked not available`); loadVehicles(); } catch (e) { fail(e); t.checked = !t.checked; }
      });
      box.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => {
        const v = state.vehicles.find(x => x.id === b.dataset.remove);
        ask(`Remove ${v.name}?`, 'Vehicles with past bookings are archived (hidden from the website) so your history stays intact.', false, async () => {
          try { const r = await A.call('admin_remove_vehicle', { p_id: v.id }); if (r.deleted && v.photo_path && !A.isBundled(v.photo_path)) await sb.storage.from('vehicle-photos').remove([v.photo_path]); A.toast(r.deleted ? 'Vehicle deleted' : 'Vehicle archived'); loadVehicles(); } catch (e) { fail(e); }
        });
      });
      box.querySelectorAll('[data-restore]').forEach(b => b.onclick = async () => {
        const v = state.vehicles.find(x => x.id === b.dataset.restore);
        try { await A.call('admin_save_vehicle', { p: { ...pick(v), is_listed: true, is_available: true } }); loadVehicles(); } catch (e) { fail(e); }
      });
    } catch (e) { fail(e); }
  }
  const pick = v => ({ id: v.id, name: v.name, model: v.model, category: v.category, seats: v.seats, transmission: v.transmission, daily_rate: v.daily_rate, description: v.description, is_available: v.is_available, is_listed: v.is_listed, sort_order: v.sort_order });

  // photo resize -> webp/jpeg, max 1600px, keeps pages fast
  async function resizeImage(file, max = 1600) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw { message: 'Please choose a JPG, PNG or WebP photo.', hint: 'BAD_FILE' };
    if (file.size > 25 * 1024 * 1024) throw { message: 'That photo is too large (over 25 MB).', hint: 'BAD_FILE' };
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) throw { message: 'That photo could not be read. Try another one.', hint: 'BAD_FILE' };
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return blob;
  }
  async function uploadPhoto(file, folder) {
    const blob = await resizeImage(file);
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${folder}/${crypto.randomUUID ? crypto.randomUUID() : Date.now()}.${ext}`;
    const { error } = await sb.storage.from('vehicle-photos').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
    if (error) throw { message: 'Photo upload failed: ' + (error.message || 'please try again') + '.', hint: 'UPLOAD' };
    return path;
  }

  const vm = $('#vehicleModal'), vf = $('#vehicleForm');
  let editing = null, newPhoto = null, removePhoto = false;
  function openVehicle(v) {
    editing = v || null; newPhoto = null; removePhoto = false;
    $('#vTitle').textContent = v ? 'Edit vehicle' : 'Add vehicle';
    vf.reset();
    const set = (n, val) => { vf.elements[n].value = val ?? ''; };
    if (v) { ['name', 'model', 'category', 'seats', 'transmission', 'daily_rate', 'sort_order', 'description'].forEach(n => set(n, v[n] ?? '')); vf.elements.is_available.checked = v.is_available; }
    else { set('seats', 5); set('sort_order', state.vehicles.length); vf.elements.is_available.checked = true; }
    setPreview(v ? A.photoUrl(v.photo_path) : null);
    $('#vehicleError').hidden = true; vm.hidden = false; vf.elements.name.focus();
  }
  function setPreview(url) { const p = $('#vPhotoPrev'); p.style.backgroundImage = url ? `url("${url}")` : ''; p.innerHTML = url ? '' : '<span class="muted">No photo</span>'; }
  function closeVehicle() { vm.hidden = true; }
  vm.querySelectorAll('[data-vclose]').forEach(b => b.onclick = closeVehicle);
  $('#addVehicle').onclick = () => openVehicle(null);
  $('#vPhoto').onchange = e => { const f = e.target.files[0]; if (!f) return; newPhoto = f; removePhoto = false; setPreview(URL.createObjectURL(f)); };
  $('#vPhotoRemove').onclick = () => { newPhoto = null; removePhoto = true; $('#vPhoto').value = ''; setPreview(null); };
  vf.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#vehicleError'); err.hidden = true;
    const el = vf.elements;
    const p = { id: editing?.id || null, name: el.name.value.trim(), model: el.model.value.trim(), category: el.category.value, seats: Number(el.seats.value),
      transmission: el.transmission.value, daily_rate: Number(el.daily_rate.value), sort_order: Number(el.sort_order.value || 0),
      description: el.description.value.trim(), is_available: el.is_available.checked, is_listed: editing ? editing.is_listed : true };
    if (p.name.length < 2) { err.textContent = 'Enter the vehicle name.'; err.hidden = false; return; }
    if (!(p.seats >= 1 && p.seats <= 30)) { err.textContent = 'Seats must be between 1 and 30.'; err.hidden = false; return; }
    if (el.daily_rate.value === '') p.daily_rate = null;
    else if (!(p.daily_rate >= 0)) { err.textContent = 'The daily rate must be a number in pesos, or empty.'; err.hidden = false; return; }
    const save = $('#vSave'); save.disabled = true; save.textContent = newPhoto ? 'Uploading photo…' : 'Saving…';
    const oldPath = editing?.photo_path || null;
    try {
      if (newPhoto) p.photo_path = await uploadPhoto(newPhoto, 'vehicles');
      else if (removePhoto) p.photo_path = '';
      await A.call('admin_save_vehicle', { p });
      if ((newPhoto || removePhoto) && oldPath && !A.isBundled(oldPath)) await sb.storage.from('vehicle-photos').remove([oldPath]);
      closeVehicle(); A.toast('Vehicle saved'); loadVehicles();
    } catch (ex) { err.textContent = A.errMessage(ex); err.hidden = false; }
    finally { save.disabled = false; save.textContent = 'Save vehicle'; }
  });

  // ---------------- customers ----------------
  let custTimer;
  $('#customerSearch').addEventListener('input', () => { clearTimeout(custTimer); custTimer = setTimeout(loadCustomers, 300); });
  async function loadCustomers() {
    try {
      const list = await A.call('admin_list_customers', { p_search: $('#customerSearch').value || null });
      $('#customerList').innerHTML = list.length ? list.map(c => `<div class="row" style="cursor:default">
        <span class="who"><b>${esc(c.full_name)}</b><small>Since ${esc(A.fmtDate(c.created_at.slice(0, 10)))}</small></span>
        <span><a href="${A.telHref(c.phone)}">${esc(c.phone)}</a><small>${esc(c.email || '')}</small></span>
        <span class="c-veh">${c.bookings} booking${c.bookings === 1 ? '' : 's'}<small>${c.approved} approved</small></span>
        <span class="c-date">${c.unpaid ? `<span class="pill unpaid">${c.unpaid} unpaid</span>` : ''}</span>
        <span class="c-status"><button class="link" data-find="${esc(c.phone)}">See bookings</button></span><span class="c-pay"></span></div>`).join('') : '<div class="empty">No customers yet.</div>';
      $('#customerList').querySelectorAll('[data-find]').forEach(b => b.onclick = () => { state.status = ''; setTab(); $('#bookingSearch').value = b.dataset.find; state.search = b.dataset.find; show('bookings'); });
    } catch (e) { fail(e); }
  }

  // ---------------- settings ----------------
  const sf = $('#settingsForm');
  const SETTINGS_FIELDS = ['business_name', 'contact_names', 'phone_primary', 'phone_secondary', 'facebook_url', 'location', 'map_url',
    'downpayment_percent', 'payment_deadline_hours', 'gcash_name', 'gcash_number', 'bank_name', 'bank_account_name', 'bank_account_number', 'payment_instructions', 'refund_policy'];
  async function loadSettings() {
    const fields = [...sf.elements];
    fields.forEach(x => x.disabled = true); sf.setAttribute('aria-busy', 'true');
    try {
      state.settings = await A.call('admin_get_settings');
      SETTINGS_FIELDS.forEach(n => sf.elements[n].value = state.settings[n] ?? '');
      heroPreview(A.photoUrl(state.settings.hero_photo_path));
    } catch (e) { fail(e); }
    finally { fields.forEach(x => x.disabled = false); sf.removeAttribute('aria-busy'); }
  }
  function heroPreview(url) { const p = $('#heroPreview'); p.style.backgroundImage = url ? `url("${url}")` : ''; p.innerHTML = url ? '' : '<span class="muted">No hero photo. The logo is shown instead.</span>'; $('#heroRemove').hidden = !url; }
  const settingsPayload = extra => ({ ...Object.fromEntries(SETTINGS_FIELDS.map(n => [n, sf.elements[n].value.trim()])), ...extra });
  sf.addEventListener('submit', async e => {
    e.preventDefault(); $('#settingsError').hidden = true;
    try { state.settings = await A.call('admin_save_settings', { p: settingsPayload({}) }); A.toast('Settings saved'); }
    catch (ex) { $('#settingsError').textContent = A.errMessage(ex); $('#settingsError').hidden = false; }
  });
  $('#heroFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const old = state.settings?.hero_photo_path;
    try { A.toast('Uploading photo…'); const path = await uploadPhoto(f, 'hero'); state.settings = await A.call('admin_save_settings', { p: settingsPayload({ hero_photo_path: path }) }); if (old) await sb.storage.from('vehicle-photos').remove([old]); heroPreview(A.photoUrl(path)); A.toast('Hero photo updated'); }
    catch (ex) { fail(ex); } finally { e.target.value = ''; }
  };
  $('#heroRemove').onclick = async () => {
    const old = state.settings?.hero_photo_path; if (!old) return;
    try { state.settings = await A.call('admin_save_settings', { p: settingsPayload({ hero_photo_path: '' }) }); await sb.storage.from('vehicle-photos').remove([old]); heroPreview(null); A.toast('Hero photo removed'); } catch (ex) { fail(ex); }
  };
  // Sign out on phones (sidebar footer is hidden there)
  sf.insertAdjacentHTML('afterend', '<div class="panel"><h2>Account</h2><p class="muted" id="whoami2"></p><button class="btn btn-ghost" id="logout2">Sign out</button></div>');
  $('#logout2').onclick = logout;
  new MutationObserver(() => { $('#whoami2').textContent = 'Signed in as ' + $('#whoami').textContent; }).observe($('#whoami'), { childList: true, characterData: true, subtree: true });

  boot();
})();
