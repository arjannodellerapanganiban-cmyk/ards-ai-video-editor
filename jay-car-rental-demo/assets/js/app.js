/* Public site logic — J.A.Y Car Rental demo */
(function () {
  'use strict';
  var J = window.JAY, U = J.util, esc = J.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var booking = { vehicleId: null, start: null, end: null };
  var step = 1, cal = null;

  /* ---------- Static bits ---------- */
  $('#yr').textContent = new Date().getFullYear();
  $('#fleetCount').textContent = J.VEHICLES.length;
  ['#fbCard', '#fbReviews'].forEach(function (s) { $(s).href = J.BUSINESS.facebookUrl; });

  var tick = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>';
  $('#reqList').innerHTML = J.REQUIREMENTS.map(function (r) { return '<li>' + tick + esc(r.label) + '</li>'; }).join('');

  var menuBtn = $('#menuBtn'), mnav = $('#mobile-nav');
  menuBtn.addEventListener('click', function () {
    var open = mnav.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', open);
  });
  $$('#mobile-nav a').forEach(function (a) { a.addEventListener('click', function () { mnav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); }); });

  /* ---------- Fleet ---------- */
  var types = ['All'].concat(J.VEHICLES.map(function (v) { return v.type; }).filter(function (t, i, a) { return a.indexOf(t) === i; }));
  var filter = 'All';
  function renderFilters() {
    $('#filters').innerHTML = types.map(function (t) {
      return '<button type="button" class="chip" aria-pressed="' + (t === filter) + '" data-type="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('');
    $$('#filters .chip').forEach(function (b) { b.addEventListener('click', function () { filter = b.getAttribute('data-type'); renderFilters(); renderFleet(); }); });
  }
  function specList(v) {
    return '<dl class="spec-list">' + v.specs.map(function (s) {
      return '<div><dt>' + esc(s[0]) + '</dt><dd' + (/confirm/i.test(s[1]) ? ' class="tbc"' : '') + '>' + esc(s[1]) + '</dd></div>';
    }).join('') + '</dl>';
  }
  function rateHtml(v) { var r = J.rate(v); return r ? '<b>' + esc(r) + '</b>' : '<b>Ask for rate</b>'; }
  function renderFleet() {
    $('#fleetGrid').innerHTML = J.VEHICLES.filter(function (v) { return filter === 'All' || v.type === filter; }).map(function (v) {
      return '<article class="car">' +
        '<div class="car-media">' + J.media(v) + '<span class="tag">' + esc(v.type) + '</span></div>' +
        '<div class="car-body"><h3>' + esc(v.name) + '</h3><p>' + esc(v.blurb) + '</p>' + specList(v) +
        '<div class="car-foot"><div class="price"><small>Rate</small>' + rateHtml(v) + '</div>' +
        '<div style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" type="button" data-details="' + v.id + '">Details</button>' +
        '<button class="btn btn-gold btn-sm" type="button" data-book="' + v.id + '">Book</button></div></div></div></article>';
    }).join('');
    $$('[data-book]').forEach(function (b) { b.addEventListener('click', function () { startBooking(b.getAttribute('data-book')); }); });
    $$('[data-details]').forEach(function (b) { b.addEventListener('click', function () { openModal(b.getAttribute('data-details')); }); });
  }

  /* ---------- Modal ---------- */
  var modal = $('#carModal'), lastFocus = null;
  function openModal(id) {
    var v = J.vehicle(id);
    lastFocus = document.activeElement;
    $('#modalMedia').innerHTML = J.media(v);
    $('#modalBody').innerHTML = '<div class="eyebrow">' + esc(v.type) + '</div><h3 id="modalTitle" style="font-size:2rem;text-transform:uppercase">' + esc(v.name) + '</h3>' +
      '<p class="muted">' + esc(v.blurb) + '</p>' + specList(v) +
      '<h4 style="margin-top:22px;text-transform:uppercase">Availability</h4><div id="modalCal"></div>' +
      '<div class="form-actions"><span class="price"><small>Rate</small>' + rateHtml(v) + '</span>' +
      '<button class="btn btn-gold" type="button" id="modalBook">Book this vehicle</button></div>';
    new window.JAYCalendar($('#modalCal'), { vehicleId: id, mode: 'view', compact: true });
    $('#modalBook').addEventListener('click', function () { closeModal(); startBooking(id); });
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    $('[data-close]', modal).focus();
  }
  function closeModal() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }
  $('[data-close]', modal).addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.classList.contains('open')) closeModal(); });

  /* ---------- Booking flow ---------- */
  function renderVehiclePick() {
    var last = null;
    $('#vehiclePick').innerHTML = J.VEHICLES.map(function (v) {
      var head = v.type !== last ? '<div class="vp-group" role="presentation">' + esc(v.type) + ' · ' + esc(v.specs[1][1]) + '</div>' : '';
      last = v.type;
      return head + '<button type="button" class="vp" role="radio" aria-checked="' + (booking.vehicleId === v.id) + '" data-vid="' + v.id + '">' +
        '<div class="vp-img">' + J.media(v, '') + '</div><span>' + esc(v.name) + '<em>' + esc(v.specs[2][1]) + '</em></span></button>';
    }).join('');
    $$('#vehiclePick .vp').forEach(function (b) {
      b.addEventListener('click', function () { selectVehicle(b.getAttribute('data-vid')); });
    });
  }
  function selectVehicle(id) {
    if (booking.vehicleId !== id) { booking.start = booking.end = null; }
    booking.vehicleId = id;
    $('#vehicleMsg').textContent = '';
    renderVehiclePick();
    renderSummary();
  }
  function startBooking(id) {
    selectVehicle(id);
    goStep(2);
    $('#book').scrollIntoView({ behavior: 'smooth' });
  }

  var ready = false;
  function goStep(n) {
    if (n === 2) {
      if (!booking.vehicleId) { $('#vehicleMsg').textContent = 'Please choose a vehicle to continue.'; return; }
      if (!cal) {
        cal = new window.JAYCalendar($('#bookingCal'), {
          vehicleId: booking.vehicleId, mode: 'select', start: booking.start, end: booking.end,
          onPick: function (s, e, msg) { booking.start = s; booking.end = e; $('#calMsg').textContent = msg || ''; updateDates(); renderSummary(); }
        });
      } else cal.set({ vehicleId: booking.vehicleId, start: booking.start, end: booking.end });
      updateDates();
    }
    if (n === 3 && (!booking.start || !booking.end)) {
      $('#calMsg').textContent = booking.start ? 'Please tap your return date.' : 'Please select your pickup and return dates.';
      return;
    }
    step = n;
    $$('.form-step').forEach(function (f) { f.classList.toggle('active', +f.getAttribute('data-step') === n); });
    $$('.stepper span').forEach(function (s, i) { s.classList.toggle('on', i < Math.min(n, 3)); });
    var h = $('.form-step.active h3'); if (h && ready) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
  $$('[data-next]').forEach(function (b) { b.addEventListener('click', function () { goStep(step + 1); }); });
  $$('[data-prev]').forEach(function (b) { b.addEventListener('click', function () { goStep(step - 1); }); });

  function updateDates() {
    $('#pickLabel').textContent = booking.start ? J.fmt(booking.start) : 'Select a date';
    $('#retLabel').textContent = booking.end ? J.fmt(booking.end) : 'Select a date';
  }

  function renderSummary() {
    var v = booking.vehicleId && J.vehicle(booking.vehicleId);
    if (!v) { $('#summary').innerHTML = '<p class="muted">Choose a vehicle to begin.</p>'; return; }
    var days = booking.start && booking.end ? U.daysBetween(booking.start, booking.end) : null;
    $('#summary').innerHTML = '<div class="sum-car"><div class="thumb">' + J.media(v, '') + '</div><div><b style="font-size:1.05rem">' + esc(v.name) + '</b><div class="muted" style="font-size:.82rem">' + esc(v.type) + '</div></div></div>' +
      '<dl class="sum-rows">' +
      '<div><dt>Pickup</dt><dd>' + (booking.start ? J.fmt(booking.start, { month: 'short', day: 'numeric', year: 'numeric' }) : '—') + '</dd></div>' +
      '<div><dt>Return</dt><dd>' + (booking.end ? J.fmt(booking.end, { month: 'short', day: 'numeric', year: 'numeric' }) : '—') + '</dd></div>' +
      '<div><dt>Duration</dt><dd>' + (days ? days + ' day' + (days > 1 ? 's' : '') : '—') + '</dd></div>' +
      '<div><dt>Rate</dt><dd>' + (J.rate(v) ? esc(J.rate(v)) : 'Quoted on review') + '</dd></div>' +
      '<div><dt>Status</dt><dd><span class="status-pill st-Pending">Not yet submitted</span></dd></div></dl>';
  }

  $('#fLoc').addEventListener('change', function () { $('#locOtherWrap').hidden = !/^Other/.test(this.value); });

  function setErr(id, bad) { $(id).closest('.field').classList.toggle('error', bad); return bad; }
  $('#bookingForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('#fName').value.trim(), phone = $('#fPhone').value.replace(/[\s-]/g, ''), email = $('#fEmail').value.trim();
    var bad = false;
    bad = setErr('#fName', name.length < 3) || bad;
    bad = setErr('#fPhone', !/^(09\d{9}|\+639\d{9}|639\d{9})$/.test(phone)) || bad;
    bad = setErr('#fEmail', !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || bad;
    bad = setErr('#fLoc', !$('#fLoc').value) || bad;
    $('#agreeMsg').textContent = $('#fAgree').checked ? '' : 'Please confirm you understand the booking terms.';
    if (bad || !$('#fAgree').checked) { var f = $('.field.error input, .field.error select'); if (f) f.focus(); return; }

    if (!J.rangeIsFree(booking.vehicleId, booking.start, booking.end)) {
      goStep(2); booking.end = null; cal.set({ end: null });
      $('#calMsg').textContent = 'Sorry — those dates were just taken. Please choose new dates.';
      return;
    }
    var loc = $('#fLoc').value + ($('#fLocOther').value.trim() ? ' — ' + $('#fLocOther').value.trim() : '');
    var bk = J.addBooking({
      vehicleId: booking.vehicleId, pickup: booking.start, ret: booking.end, pickupTime: $('#pickupTime').value,
      name: name, phone: $('#fPhone').value.trim(), email: email, facebook: $('#fFb').value.trim(),
      location: loc, notes: $('#fNotes').value.trim()
    });
    showConfirmation(bk);
  });

  function showConfirmation(bk) {
    var v = J.vehicle(bk.vehicleId), days = U.daysBetween(bk.pickup, bk.ret);
    $('#confirmBox').innerHTML =
      '<div class="seal"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg></div>' +
      '<h3 style="font-size:1.9rem">Request received!</h3>' +
      '<p class="muted" style="margin-bottom:6px">Thank you, ' + esc(bk.name.split(' ')[0]) + '. Your reference number is:</p>' +
      '<div class="ref">' + esc(bk.ref) + '</div>' +
      '<p><span class="status-pill st-Pending">● Pending review</span></p>' +
      '<p class="muted">' + esc(v.name) + ' · ' + J.fmt(bk.pickup) + ' → ' + J.fmt(bk.ret) + ' (' + days + ' day' + (days > 1 ? 's' : '') + ')</p>' +
      '<p style="font-weight:600">This is not yet a confirmed reservation.</p>' +
      '<ol class="next-list"><li>Our team reviews availability and contacts you at <strong>' + esc(bk.phone) + '</strong>.</li>' +
      '<li>Prepare your 2 valid IDs, selfie with ID and driver\'s license (front &amp; back).</li>' +
      '<li>Settle 100% payment and the security deposit, then sign the rental agreement.</li>' +
      '<li>Meet us in daytime at our official location for vehicle inspection and release.</li></ol>' +
      '<div class="form-actions" style="justify-content:center"><button class="btn btn-ghost" type="button" id="newReq">Make another request</button>' +
      '<a class="btn btn-gold" href="tel:+639289373378">Call 0928-937-3378</a></div>' +
      '<p class="muted" style="font-size:.78rem;margin-top:16px">Demo: this request is saved only in your browser and appears in the <a href="admin.html">owner dashboard preview</a>.</p>';
    $('#summary').innerHTML = $('#summary').innerHTML.replace('st-Pending">Not yet submitted', 'st-Pending">Pending review');
    goStep(4);
    $('#newReq').addEventListener('click', function () {
      $('#bookingForm').reset(); $('#locOtherWrap').hidden = true;
      booking = { vehicleId: null, start: null, end: null }; cal = null; $('#bookingCal').innerHTML = '';
      renderVehiclePick(); renderSummary(); goStep(1);
    });
  }

  renderFilters();
  renderFleet();
  renderVehiclePick();
  renderSummary();
  goStep(1);
  ready = true;
})();
