// Public website: fleet, availability, booking request, booking status check.
(function () {
  const A = window.App;
  const $ = s => document.querySelector(s);
  const f = $('#bookingForm');
  const el = { vehicle: $('#vehicle'), pickup: $('#pickup'), ret: $('#return'), name: $('#fullName'), phone: $('#phone'), email: $('#email'),
    location: $('#location'), message: $('#message'), website: $('#website'), help: $('#vehicleHelp'), estimate: $('#estimate'), error: $('#formError'), submit: $('#submitBtn') };
  let fleet = [];          // vehicles with available_for_dates for the current dates
  let filter = 'all';
  let site = {};
  let busy = false;

  $('#year').textContent = new Date().getFullYear();
  const today = A.manilaToday();
  el.pickup.min = today; el.ret.min = today;

  const carIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11v6a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H8v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-6Zm2.5 3a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm9 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM7.2 10h9.6l-1-3H8.2l-1 3Z"/></svg>';
  const motoIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm0-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm14 2a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm0-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM14 5h3l2.6 6.1A4.9 4.9 0 0 0 19 11a5 5 0 0 0-4.6 3H10l-2-4H5V8h4.2l2 4h1.9L14.6 7H14V5Z"/></svg>';
  const seatIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5Z"/></svg>';

  // ---------- site settings ----------
  async function loadSite() {
    try { site = await A.call('get_site') || {}; } catch { return; }
    document.querySelectorAll('[data-site]').forEach(n => { const v = site[n.dataset.site]; if (v) n.textContent = v; });
    const phones = [site.phone_primary, site.phone_secondary].filter(Boolean);
    if (phones.length) {
      $('#phones').innerHTML = phones.map(p => `<li><a href="${A.telHref(p)}">${A.esc(p)}</a></li>`).join('');
      document.querySelectorAll('[data-tel="primary"]').forEach(a => a.href = A.telHref(phones[0]));
    }
    if (site.facebook_url) $('#fbLink').href = site.facebook_url;
    else if (site.business_name) $('#fbLink').href = 'https://www.facebook.com/search/top?q=' + encodeURIComponent(site.business_name);
    if (site.downpayment_percent > 0) {
      const dp = `${site.downpayment_percent}% down payment by GCash or bank transfer within ${site.payment_deadline_hours} hours`;
      $('#fineDp').textContent = ` Once approved, a ${dp} confirms your booking.`;
      $('#stepApprove').textContent = `We approve it, then you pay a ${site.downpayment_percent}% down payment by GCash or bank within ${site.payment_deadline_hours} hours.`;
      $('#stepConfirm').textContent = 'Confirmed as soon as we receive your down payment.';
      $('#nextDp').textContent = ` When we approve it, you'll need to pay a ${dp}. Check your booking below to see the amount and where to pay.`;
    }
    $('#mapLink').href = site.map_url || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(site.location || 'Mabinay, Negros Oriental'));
    const hero = A.photoUrl(site.hero_photo_path);
    if (hero) {
      const img = new Image();
      img.onload = () => { const bg = $('#heroBg'); bg.style.backgroundImage = `url("${hero}")`; bg.classList.add('has-photo'); $('#heroBadge').classList.add('photo-mode'); };
      img.src = hero;
    }
  }

  // ---------- fleet ----------
  async function loadFleet() {
    const p = el.pickup.value, r = el.ret.value;
    const dated = p && r && r >= p;
    try {
      fleet = await A.call('get_fleet', dated ? { p_pickup: p, p_return: r } : {}) || [];
    } catch (e) {
      $('#fleet').innerHTML = `<div class="empty"><b>Vehicles could not be loaded</b>${A.esc(A.errMessage(e))}</div>`;
      el.vehicle.innerHTML = '<option value="">Vehicles unavailable — please call us</option>';
      return;
    }
    renderFilter(); renderFleet(dated); renderSelect(dated);
  }

  function renderFilter() {
    const cats = [...new Set(fleet.map(v => v.category))];
    const opts = [['all', 'All'], ...A.CATEGORIES.filter(c => cats.includes(c)).map(c => [c, A.categoryLabel(c) + 's'])];
    const box = $('#fleetFilter');
    box.hidden = cats.length < 2;
    box.innerHTML = opts.map(([k, l]) => `<button type="button" class="chip" role="tab" aria-selected="${k === filter}" data-k="${k}">${l}</button>`).join('');
    box.querySelectorAll('.chip').forEach(b => b.onclick = () => { filter = b.dataset.k; renderFilter(); renderFleet(!!(el.pickup.value && el.ret.value)); });
  }

  function badge(v, dated) {
    if (!v.is_available) return '<span class="badge off">Not available</span>';
    if (dated && !v.available_for_dates) return '<span class="badge busy">Booked on your dates</span>';
    return `<span class="badge">${dated ? 'Available on your dates' : 'Available'}</span>`;
  }

  function renderFleet(dated) {
    const list = fleet.filter(v => filter === 'all' || v.category === filter);
    const note = $('#fleetNote');
    note.hidden = !dated;
    if (dated) note.textContent = `Showing availability for ${A.fmtDate(el.pickup.value)} – ${A.fmtDate(el.ret.value)}.`;
    if (!fleet.length) {
      const phone = site.phone_primary || '0916 506 5410';
      $('#fleet').innerHTML = `<div class="empty"><b>Our vehicles are being added to the website.</b>You can still send a request for any available vehicle below, or call <a href="${A.telHref(phone)}">${A.esc(phone)}</a>.</div>`;
      return;
    }
    $('#fleet').innerHTML = list.map(v => {
      const img = A.photoUrl(v.photo_path);
      const can = v.is_available && (!dated || v.available_for_dates);
      return `<article class="card">
        <div class="ph">${img ? `<img src="${A.esc(img)}" alt="${A.esc(v.name)}" loading="lazy" width="640" height="400">` : (v.category === 'motorcycle' ? motoIcon : carIcon)}${badge(v, dated)}</div>
        <div class="body">
          <h3>${A.esc(v.name)}</h3>
          <div class="meta"><span>${A.esc(A.categoryLabel(v.category))}${v.model ? ' · ' + A.esc(v.model) : ''}</span><span>${seatIcon}${v.seats} seat${v.seats > 1 ? 's' : ''}</span>${v.transmission ? `<span>${v.transmission === 'automatic' ? 'Automatic' : 'Manual'}</span>` : ''}</div>
          ${v.description ? `<p class="desc">${A.esc(v.description)}</p>` : ''}
          <div class="price">${v.daily_rate == null ? '<span class="ask">Ask for rate</span>' : `${A.peso(v.daily_rate)} <small>/ day</small>`}</div>
          <button class="btn ${can ? 'btn-primary' : 'btn-ghost'} btn-block" type="button" data-book="${v.id}" ${v.is_available ? '' : 'disabled'}>${!v.is_available ? 'Not available' : can ? 'Book this vehicle' : 'Choose other dates'}</button>
        </div></article>`;
    }).join('') || '<div class="empty">No vehicles in this group.</div>';
    $('#fleet').querySelectorAll('[data-book]').forEach(b => b.onclick = () => {
      el.vehicle.value = b.dataset.book; onVehicleChange();
      $('#formCard').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      (el.pickup.value ? el.name : el.pickup).focus({ preventScroll: true }); // immediately, so it never steals focus from typing
    });
  }

  function renderSelect(dated) {
    const keep = el.vehicle.value;
    const cats = [...new Set(fleet.filter(v => v.is_available).map(v => v.category))];
    const opt = (val, label, disabled) => `<option value="${val}"${disabled ? ' disabled' : ''}>${A.esc(label)}</option>`;
    let html = opt('', 'Choose a vehicle…');
    if (fleet.length) {
      html += '<optgroup label="Specific vehicle">' + fleet.map(v => {
        const off = !v.is_available || (dated && !v.available_for_dates);
        const tag = !v.is_available ? ' — not available' : (dated && !v.available_for_dates ? ' — booked on these dates' : '');
        return opt(v.id, `${v.name} (${v.seats} seat${v.seats > 1 ? 's' : ''})${v.daily_rate == null ? '' : ' – ' + A.peso(v.daily_rate) + '/day'}${tag}`, off);
      }).join('') + '</optgroup>';
    }
    html += '<optgroup label="Let us assign one">';
    html += opt('any:', 'Any available vehicle');
    if (cats.length > 1) A.CATEGORIES.filter(c => cats.includes(c)).forEach(c => { html += opt('any:' + c, 'Any available ' + A.categoryLabel(c).toLowerCase()); });
    html += '</optgroup>';
    el.vehicle.innerHTML = html;
    if ([...el.vehicle.options].some(o => o.value === keep && !o.disabled)) el.vehicle.value = keep;
    else if (keep) { el.vehicle.value = ''; el.help.textContent = 'The vehicle you picked is booked on these dates. Choose another one or "Any available vehicle".'; el.help.className = 'help warn'; }
    updateEstimate();
  }

  function selected() {
    const v = el.vehicle.value;
    if (!v) return null;
    if (v.startsWith('any:')) return { any: true, category: v.slice(4) || null };
    return { any: false, vehicle: fleet.find(x => x.id === v) };
  }

  function updateEstimate() {
    const s = selected(), p = el.pickup.value, r = el.ret.value;
    if (!(p && r && r >= p)) { el.estimate.hidden = true; return; }
    const days = A.rentalDays(p, r);
    if (s && !s.any && s.vehicle && s.vehicle.daily_rate != null) {
      el.estimate.textContent = `${days} day${days > 1 ? 's' : ''} × ${A.peso(s.vehicle.daily_rate)} = ${A.peso(days * s.vehicle.daily_rate)} estimated. Final price is confirmed by the owner.`;
    } else {
      el.estimate.textContent = `${days} day${days > 1 ? 's' : ''}. The owner will confirm which vehicle and the price.`;
    }
    el.estimate.hidden = false;
  }

  function onVehicleChange() { el.help.textContent = ''; el.help.className = 'help'; el.vehicle.classList.remove('invalid'); updateEstimate(); }

  let dateTimer;
  function onDatesChange() {
    el.ret.min = el.pickup.value || today;
    if (el.pickup.value && el.ret.value && el.ret.value < el.pickup.value) el.ret.value = el.pickup.value;
    if (el.pickup.value && !el.ret.value) el.ret.value = el.pickup.value;
    [el.pickup, el.ret].forEach(i => i.classList.remove('invalid'));
    updateEstimate();
    clearTimeout(dateTimer); dateTimer = setTimeout(loadFleet, 200);
  }

  el.vehicle.addEventListener('change', onVehicleChange);
  el.pickup.addEventListener('change', onDatesChange);
  el.ret.addEventListener('change', onDatesChange);
  [el.name, el.phone, el.email, el.location].forEach(i => i.addEventListener('input', () => i.classList.remove('invalid')));

  // ---------- validation + submit ----------
  const phoneOk = p => { const d = p.replace(/[^0-9+]/g, ''); return /^(09\d{9}|\+?639\d{9}|9\d{9}|\+\d{8,15})$/.test(d); };
  function validate() {
    const errs = [];
    const bad = (input, msg) => { input.classList.add('invalid'); errs.push([input, msg]); };
    if (!el.vehicle.value) bad(el.vehicle, 'Choose a vehicle, or "Any available vehicle".');
    if (!el.pickup.value) bad(el.pickup, 'Choose your pick-up date.');
    else if (el.pickup.value < A.manilaToday()) bad(el.pickup, 'The pick-up date cannot be in the past.');
    if (!el.ret.value) bad(el.ret, 'Choose your return date.');
    else if (el.pickup.value && el.ret.value < el.pickup.value) bad(el.ret, 'The return date must be on or after the pick-up date.');
    if (el.name.value.trim().length < 2) bad(el.name, 'Enter your full name.');
    if (!phoneOk(el.phone.value)) bad(el.phone, 'Enter a valid mobile number, for example 0916 506 5410.');
    if (el.email.value.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.email.value.trim())) bad(el.email, 'Check your email address, or leave it empty.');
    if (el.location.value.trim().length < 2) bad(el.location, 'Enter where you will pick up the vehicle.');
    return errs;
  }
  function showError(msg) { el.error.textContent = msg; el.error.hidden = !msg; }

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    showError('');
    const errs = validate();
    if (errs.length) { showError(errs[0][1]); errs[0][0].focus(); return; }
    const s = selected();
    busy = true; el.submit.disabled = true; el.submit.querySelector('span').textContent = 'Sending…';
    try {
      const res = await A.call('submit_booking', {
        p_full_name: el.name.value.trim(), p_phone: el.phone.value.trim(), p_email: el.email.value.trim() || null,
        p_vehicle_id: s.any ? null : s.vehicle.id, p_any_category: s.any ? s.category : null,
        p_pickup: el.pickup.value, p_return: el.ret.value, p_location: el.location.value.trim(),
        p_message: el.message.value.trim() || null, p_website: el.website.value || null });
      showSuccess(res, s);
      A.notify(res.id); // tells the owner; result is not shown to the customer
      loadFleet();
    } catch (err) {
      const code = err.hint;
      showError(A.errMessage(err));
      if (code === 'VEHICLE_UNAVAILABLE' || code === 'INVALID_VEHICLE') { el.vehicle.classList.add('invalid'); loadFleet(); }
      if (code === 'INVALID_DATES') el.pickup.classList.add('invalid');
      if (code === 'INVALID_PHONE') el.phone.classList.add('invalid');
      if (code === 'INVALID_NAME') el.name.classList.add('invalid');
      if (code === 'INVALID_EMAIL') el.email.classList.add('invalid');
    } finally {
      busy = false; el.submit.disabled = false; el.submit.querySelector('span').textContent = 'Send booking request';
    }
  });

  function showSuccess(res, s) {
    $('#refNo').textContent = res.ref;
    const vehicleLabel = res.vehicle || (s.category ? 'Any available ' + A.categoryLabel(s.category).toLowerCase() : 'Any available vehicle');
    const rows = [['Vehicle', vehicleLabel], ['Dates', `${A.fmtDate(el.pickup.value)} – ${A.fmtDate(el.ret.value)} (${res.days} day${res.days > 1 ? 's' : ''})`],
      ['Pick-up', el.location.value.trim()], ...(res.estimated_total ? [['Estimate', A.peso(res.estimated_total)]] : [])];
    $('#summary').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${A.esc(v)}</dd>`).join('');
    $('#sPhone').textContent = el.phone.value.trim();
    $('#sExpires').textContent = A.fmtDateTime(res.expires_at);
    $('#trackRef').value = res.ref; $('#trackPhone').value = el.phone.value.trim();
    f.hidden = true; $('#success').hidden = false; $('#success').focus();
    $('#formCard').scrollIntoView({ block: 'start' });
  }
  $('#copyRef').onclick = () => A.copy($('#refNo').textContent);
  $('#newRequest').onclick = () => {
    ['pickup', 'ret', 'message'].forEach(k => el[k].value = ''); el.vehicle.value = '';
    $('#success').hidden = true; f.hidden = false; el.estimate.hidden = true; loadFleet(); el.vehicle.focus();
  };

  // ---------- status check ----------
  $('#track').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('#trackResult');
    const ref = $('#trackRef').value.trim(), phone = $('#trackPhone').value.trim();
    if (!ref || !phone) { out.innerHTML = '<p class="err">Enter your reference number and mobile number.</p>'; return; }
    out.textContent = 'Checking…';
    try {
      renderStatus(await A.call('check_booking', { p_ref: ref, p_phone: phone }), phone);
    } catch (err) { out.innerHTML = `<p class="err">${A.esc(A.errMessage(err))}</p>`; }
  });

  function payDetails(p) {
    const rows = [];
    if (p?.gcash_number) rows.push(`<div class="pay-row"><span>GCash</span><b class="sel">${A.esc(p.gcash_number)}</b>${p.gcash_name ? `<small>${A.esc(p.gcash_name)}</small>` : ''}<button type="button" class="copy-mini" data-copy="${A.esc(p.gcash_number)}">Copy</button></div>`);
    if (p?.bank_account_number) rows.push(`<div class="pay-row"><span>${A.esc(p.bank_name || 'Bank')}</span><b class="sel">${A.esc(p.bank_account_number)}</b>${p.bank_account_name ? `<small>${A.esc(p.bank_account_name)}</small>` : ''}<button type="button" class="copy-mini" data-copy="${A.esc(p.bank_account_number)}">Copy</button></div>`);
    if (p?.notes) rows.push(`<p class="muted">${A.esc(p.notes)}</p>`);
    if (!rows.length) {
      const ph = site.phone_primary || '0916 506 5410';
      rows.push(`<p>Please call or text <a href="${A.telHref(ph)}">${A.esc(ph)}</a> for the GCash or bank details.</p>`);
    }
    return rows.join('');
  }

  function renderStatus(b, phone) {
    const out = $('#trackResult');
    const label = { pending: 'Pending approval', awaiting_payment: 'Approved · down payment needed', approved: 'Confirmed', rejected: 'Not accepted', cancelled: 'Cancelled', expired: 'Expired', completed: 'Completed' }[b.status] || b.status;
    const vehicle = b.vehicle || (b.any_category ? 'Any available ' + b.any_category : 'Any available vehicle');
    const waiting = b.status === 'awaiting_payment';
    out.innerHTML = `<div class="box"><b>${A.esc(b.ref)} · <span class="pill pill-${b.status}">${label}</span></b>
      <span>${A.esc(vehicle)} · ${A.fmtDate(b.pickup_date)} – ${A.fmtDate(b.return_date)}</span>
      ${b.status === 'pending' ? `<span class="muted">Waiting for the owner. Expires ${A.esc(A.fmtDateTime(b.expires_at))}.</span>` : ''}
      ${b.total_amount && ['approved', 'awaiting_payment', 'completed'].includes(b.status) ? `<span>Total: ${A.peso(b.total_amount)}${Number(b.amount_paid) > 0 ? ` · paid ${A.peso(b.amount_paid)}` : ''}</span>` : ''}
      ${b.decision_reason ? `<span class="muted">Note: ${A.esc(b.decision_reason)}</span>` : ''}
      ${waiting ? `<div class="dp">
        <p class="dp-amount">Down payment: <b>${A.peso(b.downpayment_due)}</b> <small>(${A.esc(b.downpayment_percent)}%)</small></p>
        <p class="dp-deadline">Pay by <b>${A.esc(A.fmtDateTime(b.payment_deadline))}</b> to keep your booking. After that the dates are released.</p>
        ${payDetails(b.payment)}
        ${b.proof_submitted_at ? `<p class="dp-sent">✓ Receipt sent ${A.esc(A.fmtDateTime(b.proof_submitted_at))}. The owner will confirm your booking. You can send another one below if needed.</p>` : ''}
        <div id="proofForm" class="proof" role="group" aria-label="Send payment receipt">
          <label for="proofRef">GCash / bank reference number</label>
          <input id="proofRef" inputmode="numeric" maxlength="60" placeholder="e.g. 5012 345 678901">
          <label for="proofFile">Receipt screenshot <span class="opt">(optional if you entered the reference number)</span></label>
          <input id="proofFile" type="file" accept="image/jpeg,image/png,image/webp">
          <p class="proof-err" id="proofErr" role="alert" hidden></p>
          <button class="btn btn-primary btn-block" type="button" id="proofBtn">Send payment receipt</button>
        </div>
      </div>` : ''}
      ${b.refund_policy && ['awaiting_payment', 'approved'].includes(b.status) ? `<details class="refund"><summary>Cancellation &amp; refund policy</summary><p>${A.esc(b.refund_policy)}</p></details>` : ''}
    </div>`;
    out.querySelectorAll('[data-copy]').forEach(x => x.onclick = () => A.copy(x.dataset.copy));
    // (a nested <form> is not allowed inside the status-check form, so this is a button with its own handler)
    const pb = $('#proofBtn');
    if (pb) pb.addEventListener('click', e => sendProof(e, b, phone));
    $('#proofRef')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pb.click(); } });
  }

  async function sendProof(e, b, phone) {
    e.preventDefault();
    const err = $('#proofErr'), btn = $('#proofBtn'), refNo = $('#proofRef').value.trim(), file = $('#proofFile').files[0];
    err.hidden = true;
    if (!refNo && !file) { err.textContent = 'Enter the reference number, or attach a screenshot of the receipt.'; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = file ? 'Uploading receipt…' : 'Sending…';
    try {
      let path = null;
      if (file) {
        const blob = await A.resizeImage(file);
        path = `${b.ref}/${A.newId()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
        const { error } = await A.sb.storage.from('payment-proofs').upload(path, blob, { contentType: blob.type, upsert: false });
        if (error) throw { message: /row-level|security|Unauthorized/i.test(error.message || '') ? 'The receipt could not be uploaded. The payment time may have ended, or 3 receipts were already sent. Please call us.' : 'The receipt could not be uploaded. Please try again.', hint: 'UPLOAD' };
      }
      const res = await A.call('submit_payment_proof', { p_ref: b.ref, p_phone: phone, p_reference: refNo || null, p_proof_path: path });
      if (res?.id) A.notify(res.id); // tells the owner a receipt arrived (if notifications are set up)
      renderStatus(await A.call('check_booking', { p_ref: b.ref, p_phone: phone }), phone);
      A.toast('Receipt sent');
    } catch (ex) {
      err.textContent = A.errMessage(ex); err.hidden = false; btn.disabled = false; btn.textContent = 'Send payment receipt';
    }
  }

  if (!A.configured) {
    showError('The booking system is not connected yet. Please call us to book.');
    el.submit.disabled = true;
  }
  loadSite();
  loadFleet();
})();
