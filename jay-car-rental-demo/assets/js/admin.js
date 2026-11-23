/* Owner dashboard preview — J.A.Y Car Rental demo */
(function () {
  'use strict';
  var J = window.JAY, U = J.util, esc = J.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var statusFilter = 'All', query = '', openRef = null;
  var t = U.today();
  var tlMonth = new Date(t.getFullYear(), t.getMonth(), 1);

  $('#todayLabel').textContent = t.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  function bookings() { return J.state().bookings; }
  function reqDone(bk) { return J.REQUIREMENTS.filter(function (r) { return bk.requirements && bk.requirements[r.key]; }).length; }
  function pill(s) { return '<span class="status-pill st-' + s + '">' + s + '</span>'; }
  function short(iso) { return J.fmt(iso, { month: 'short', day: 'numeric' }); }
  function toast(msg) { var el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('show'); }, 2200); }

  /* ---------- Tabs ---------- */
  function showTab(name) {
    $$('.tabs [role=tab]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === name); });
    $$('.tab-panel').forEach(function (p) { p.hidden = p.id !== 'tab-' + name; });
    try { sessionStorage.setItem('jay-admin-tab', name); } catch (e) {}
    renderAll();
  }
  $$('.tabs [role=tab]').forEach(function (b) { b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); }); });
  $$('[data-goto]').forEach(function (b) { b.addEventListener('click', function () { showTab(b.getAttribute('data-goto')); }); });

  /* ---------- Overview ---------- */
  function renderOverview() {
    var all = bookings(), todayIso = U.iso(t);
    var pending = all.filter(function (b) { return b.status === 'Pending'; });
    var upcoming = all.filter(function (b) { return b.status === 'Approved' && b.ret >= todayIso; }).sort(function (a, b) { return a.pickup < b.pickup ? -1 : 1; });
    var onRoad = all.filter(function (b) { return b.status === 'Approved' && b.pickup <= todayIso && b.ret >= todayIso; });
    $('#kpis').innerHTML =
      kpi('Pending requests', pending.length, true) + kpi('Upcoming approved', upcoming.length) +
      kpi('Units out today', onRoad.length + ' / ' + J.VEHICLES.length) + kpi('Total requests', all.length);
    $('#recentList').innerHTML = pending.length ? pending.map(rowItem).join('') : '<p class="muted">No pending requests. 🎉</p>';
    $('#upcomingList').innerHTML = upcoming.length ? upcoming.slice(0, 6).map(rowItem).join('') : '<p class="muted">No upcoming releases.</p>';
    bindOpen($('#tab-overview'));
  }
  function kpi(label, val, hl) { return '<div class="kpi' + (hl ? ' hl' : '') + '"><small>' + label + '</small><strong>' + val + '</strong></div>'; }
  function rowItem(bk) {
    var v = J.vehicle(bk.vehicleId);
    return '<div class="row-item" data-open="' + esc(bk.ref) + '" tabindex="0" role="button"><div class="thumb">' + J.media(v, '') + '</div>' +
      '<div class="grow"><b>' + esc(bk.name) + '</b><div>' + esc(v.name) + ' · ' + short(bk.pickup) + ' → ' + short(bk.ret) + '</div></div>' + pill(bk.status) + '</div>';
  }
  function bindOpen(root) {
    $$('[data-open]', root).forEach(function (el) {
      el.addEventListener('click', function () { openDrawer(el.getAttribute('data-open')); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDrawer(el.getAttribute('data-open')); } });
    });
  }

  /* ---------- Bookings table ---------- */
  function renderFilters() {
    $('#statusFilters').innerHTML = ['All'].concat(J.STATUSES).map(function (s) {
      var n = s === 'All' ? bookings().length : bookings().filter(function (b) { return b.status === s; }).length;
      return '<button type="button" class="chip" aria-pressed="' + (s === statusFilter) + '" data-s="' + s + '">' + s + ' (' + n + ')</button>';
    }).join('');
    $$('#statusFilters .chip').forEach(function (b) { b.addEventListener('click', function () { statusFilter = b.getAttribute('data-s'); renderBookings(); }); });
  }
  function renderBookings() {
    renderFilters();
    var q = query.toLowerCase();
    var rows = bookings().filter(function (b) {
      return (statusFilter === 'All' || b.status === statusFilter) &&
        (!q || (b.name + ' ' + b.phone + ' ' + b.ref).toLowerCase().indexOf(q) > -1);
    });
    $('#bookingTable tbody').innerHTML = rows.map(function (b) {
      var v = J.vehicle(b.vehicleId), done = reqDone(b), tot = J.REQUIREMENTS.length;
      return '<tr data-open="' + esc(b.ref) + '" tabindex="0">' +
        '<td><b>' + esc(b.ref) + '</b>' + (b.sample ? '<span class="sample-tag">SAMPLE</span>' : '<span class="new-tag">NEW</span>') + '<div class="sub">' + new Date(b.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) + '</div></td>' +
        '<td><b>' + esc(b.name) + '</b><div class="sub">' + esc(b.phone) + '</div></td>' +
        '<td>' + esc(v.name) + '</td>' +
        '<td>' + short(b.pickup) + ' → ' + short(b.ret) + '<div class="sub">' + U.daysBetween(b.pickup, b.ret) + ' day(s) · ' + esc(b.pickupTime || '') + '</div></td>' +
        '<td style="max-width:200px">' + esc(b.location) + '</td>' +
        '<td>' + done + '/' + tot + '<div class="progress"><span style="width:' + (done / tot * 100) + '%"></span></div></td>' +
        '<td>' + pill(b.status) + '</td></tr>';
    }).join('');
    $('#emptyMsg').hidden = rows.length > 0;
    bindOpen($('#bookingTable'));
  }
  $('#search').addEventListener('input', function () { query = this.value; renderBookings(); });

  /* ---------- Drawer ---------- */
  function openDrawer(ref) {
    openRef = ref;
    var bk = bookings().filter(function (b) { return b.ref === ref; })[0];
    if (!bk) return;
    var v = J.vehicle(bk.vehicleId), done = reqDone(bk), tot = J.REQUIREMENTS.length;
    var conflict = bk.status !== 'Approved' && !rangeFreeExcept(bk);
    var phoneDigits = (bk.phone || '').replace(/[^\d+]/g, '');
    $('#drawerBody').innerHTML =
      '<div class="eyebrow">' + esc(bk.ref) + (bk.sample ? ' · sample' : '') + '</div>' +
      '<h2 id="drawerTitle">' + esc(bk.name) + '</h2>' + pill(bk.status) +
      '<h4>Customer</h4><dl class="kv">' +
      '<dt>Mobile</dt><dd>' + esc(bk.phone) + '</dd>' +
      '<dt>Email</dt><dd>' + (bk.email ? esc(bk.email) : '—') + '</dd>' +
      '<dt>Facebook</dt><dd>' + (bk.facebook ? esc(bk.facebook) : '—') + '</dd>' +
      '<dt>Notes</dt><dd>' + (bk.notes ? esc(bk.notes) : '—') + '</dd></dl>' +
      (bk.sample ? '' : '<div class="contact-row"><a class="btn btn-ghost btn-sm" href="tel:' + esc(phoneDigits) + '">Call</a><a class="btn btn-ghost btn-sm" href="sms:' + esc(phoneDigits) + '">Text</a></div>') +
      '<h4>Rental</h4><dl class="kv">' +
      '<dt>Vehicle</dt><dd>' + esc(v.name) + '</dd>' +
      '<dt>Pickup</dt><dd>' + J.fmt(bk.pickup) + ' · ' + esc(bk.pickupTime || '') + '</dd>' +
      '<dt>Return</dt><dd>' + J.fmt(bk.ret) + '</dd>' +
      '<dt>Duration</dt><dd>' + U.daysBetween(bk.pickup, bk.ret) + ' day(s)</dd>' +
      '<dt>Location</dt><dd>' + esc(bk.location) + '</dd></dl>' +
      '<h4>Release checklist (' + done + '/' + tot + ')</h4>' +
      J.REQUIREMENTS.map(function (r) {
        return '<label class="req-toggle"><input type="checkbox" data-req="' + r.key + '"' + (bk.requirements[r.key] ? ' checked' : '') + '>' + esc(r.label) + '</label>';
      }).join('') +
      (done < tot && bk.status === 'Approved' ? '<div class="warnbox">Reminder: no complete requirements = no rental. Do not release the unit until every item is checked.</div>' : '') +
      '<h4>Update status</h4><div class="status-btns">' +
      J.STATUSES.map(function (s) { return '<button type="button" class="btn btn-ghost btn-sm" data-status="' + s + '" aria-pressed="' + (bk.status === s) + '">' + s + '</button>'; }).join('') + '</div>' +
      (conflict ? '<div class="warnbox">These dates overlap another approved booking or blocked date. Approving is disabled.</div>' : '') +
      '<p class="muted" style="font-size:.78rem;margin-top:18px">In production, status changes could trigger an SMS/email to the customer. This demo does not send any messages.</p>';

    $$('[data-req]', $('#drawerBody')).forEach(function (c) {
      c.addEventListener('change', function () {
        bk.requirements[c.getAttribute('data-req')] = c.checked;
        J.save(J.state()); openDrawer(ref); renderAll();
      });
    });
    $$('[data-status]', $('#drawerBody')).forEach(function (b) {
      var s = b.getAttribute('data-status');
      if (s === 'Approved' && conflict) b.disabled = true;
      b.addEventListener('click', function () {
        J.updateBooking(ref, { status: s }); toast(bk.ref + ' marked ' + s); openDrawer(ref); renderAll();
      });
    });
    $('#drawer').hidden = false; $('#drawerBg').hidden = false;
    $('#drawerClose').focus();
  }
  function rangeFreeExcept(bk) {
    var un = J.unavailableDates(bk.vehicleId, bk.ref);
    for (var d = U.parse(bk.pickup); d <= U.parse(bk.ret); d = U.addDays(d, 1)) {
      var s = un[U.iso(d)]; if (s === 'Approved' || s === 'Blocked') return false;
    }
    return true;
  }
  function closeDrawer() { $('#drawer').hidden = true; $('#drawerBg').hidden = true; openRef = null; }
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#drawerBg').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#drawer').hidden) closeDrawer(); });

  /* ---------- Timeline calendar ---------- */
  function renderTimeline() {
    var y = tlMonth.getFullYear(), m = tlMonth.getMonth(), days = new Date(y, m + 1, 0).getDate();
    var first = U.iso(new Date(y, m, 1)), last = U.iso(new Date(y, m, days)), todayIso = U.iso(t);
    $('#tlMonth').textContent = tlMonth.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
    var cols = '150px repeat(' + days + ', minmax(30px, 1fr))';
    var html = '<div class="tl" style="grid-template-columns:' + cols + '"><div class="tl-cell tl-head tl-veh" style="background:var(--bg-2)">Vehicle</div>';
    for (var d = 1; d <= days; d++) {
      var dt = new Date(y, m, d), iso = U.iso(dt), we = dt.getDay() === 0 || dt.getDay() === 6;
      html += '<div class="tl-cell tl-head' + (iso === todayIso ? ' today' : '') + (we ? ' we' : '') + '">' + d + '</div>';
    }
    J.VEHICLES.forEach(function (v) {
      var blocked = J.state().blocked[v.id] || [];
      html += '<div class="tl-cell tl-veh">' + esc(v.name) + '</div>';
      for (var d = 1; d <= days; d++) {
        var iso = U.iso(new Date(y, m, d)), cell = '<div class="tl-cell' + (blocked.indexOf(iso) > -1 ? ' tl-blocked' : '') + '">';
        bookings().forEach(function (b) {
          if (b.vehicleId !== v.id || ['Approved', 'Pending', 'Completed'].indexOf(b.status) < 0) return;
          if (b.ret < first || b.pickup > last) return;
          var startIso = b.pickup < first ? first : b.pickup;
          if (startIso !== iso) return;
          var endIso = b.ret > last ? last : b.ret, span = U.daysBetween(startIso, endIso);
          cell += '<button type="button" class="tl-bar ' + b.status + '" data-open="' + esc(b.ref) + '" style="left:3px;width:calc(' + span * 100 + '% + ' + (span - 1) + 'px - 6px)" title="' + esc(b.name + ' · ' + b.status) + '">' + esc(b.name) + '</button>';
        });
        html += cell + '</div>';
      }
    });
    $('#timeline').innerHTML = html + '</div>';
    bindOpen($('#timeline'));
  }
  $('#tlPrev').addEventListener('click', function () { tlMonth = new Date(tlMonth.getFullYear(), tlMonth.getMonth() - 1, 1); renderTimeline(); });
  $('#tlNext').addEventListener('click', function () { tlMonth = new Date(tlMonth.getFullYear(), tlMonth.getMonth() + 1, 1); renderTimeline(); });

  /* ---------- Vehicles ---------- */
  var vehCals = {};
  function renderVehicles() {
    $('#vehGrid').innerHTML = J.VEHICLES.map(function (v) {
      var active = bookings().filter(function (b) { return b.vehicleId === v.id && (b.status === 'Approved' || b.status === 'Pending'); }).length;
      return '<div class="card"><div class="veh-top"><div class="thumb">' + J.media(v, '') + '</div><div><h3>' + esc(v.name) + '</h3>' +
        '<div class="muted" style="font-size:.85rem">' + esc(v.type) + ' · ' + active + ' active booking(s)' + (/mirage|strada/.test(v.id) ? ' · <span class="gold">photo needed</span>' : '') + '</div></div></div>' +
        '<label class="field" style="display:block"><span style="font-size:.8rem;font-weight:600">Display rate</span></label>' +
        '<div class="inline-field"><input data-rate="' + v.id + '" placeholder="e.g. ₱ ____ / day (leave blank = Ask for rate)" value="' + esc(J.rate(v) || '') + '" aria-label="Rate for ' + esc(v.name) + '">' +
        '<button class="btn btn-gold btn-sm" type="button" data-saverate="' + v.id + '">Save</button></div>' +
        '<div style="font-size:.8rem;font-weight:600;margin-bottom:6px">Block / unblock dates <span class="muted" style="font-weight:400">(tap a date)</span></div>' +
        '<div data-vcal="' + v.id + '"></div></div>';
    }).join('');
    $$('[data-vcal]').forEach(function (el) {
      var id = el.getAttribute('data-vcal');
      var c = new window.JAYCalendar(el, {
        vehicleId: id, mode: 'block', compact: true,
        onToggle: function (iso) {
          var un = J.unavailableDates(id);
          if (un[iso] && un[iso] !== 'Blocked') { toast('That date has a booking — change the booking instead.'); return; }
          J.toggleBlocked(id, iso); c.render(); toast((J.state().blocked[id].indexOf(iso) > -1 ? 'Blocked ' : 'Unblocked ') + J.fmt(iso, { month: 'short', day: 'numeric' }));
        }
      });
      if (vehCals[id]) { c.view = vehCals[id].view; c.render(); }
      vehCals[id] = c;
    });
    $$('[data-saverate]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-saverate'), val = $('[data-rate="' + id + '"]').value.trim();
        J.setRate(id, val); toast(val ? 'Rate saved — now shown on the website' : 'Rate cleared — website shows "Ask for rate"');
      });
    });
  }

  function renderAll() {
    var p = bookings().filter(function (b) { return b.status === 'Pending'; }).length;
    $('#pendingBadge').textContent = p || '';
    var tab = ($('.tabs [aria-selected="true"]') || {}).getAttribute ? $('.tabs [aria-selected="true"]').getAttribute('data-tab') : 'overview';
    if (tab === 'overview') renderOverview();
    if (tab === 'bookings') renderBookings();
    if (tab === 'calendar') renderTimeline();
    if (tab === 'vehicles') renderVehicles();
  }

  $('#resetDemo').addEventListener('click', function () {
    if (confirm('Reset all demo data? Test bookings made in this browser will be removed.')) { J.reset(); closeDrawer(); renderAll(); toast('Demo data reset'); }
  });

  // Pick up bookings made in another tab.
  window.addEventListener('storage', function () { window.location.reload(); });

  var saved = 'overview';
  try { saved = sessionStorage.getItem('jay-admin-tab') || 'overview'; } catch (e) {}
  showTab(saved);
})();
