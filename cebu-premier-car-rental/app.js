/* Cebu Premier Car Rental — booking page logic & motion (ARDS Digital Marketing demo)
   Fleet, rates, delivery fees, payment modes and carwash fees mirror cebupremier.com/booking/. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(pointer: fine)').matches;

  /* ---------- Data (from cebupremier.com) ---------- */
  var CARS = [
    { id: 'wigo', name: 'Toyota Wigo AT', cat: 'Hatchback', seats: '4', daily: 1500, weekly: 10500, monthly: 45000, wash: 300 },
    { id: 'vios', name: 'Toyota Vios AT', cat: 'Sedan', seats: '4–5', daily: 1800, weekly: 12600, monthly: 54000, wash: 300 },
    { id: 'xpander', name: 'Mitsubishi Xpander AT', cat: 'MPV', seats: '6–7', daily: 2600, weekly: 18200, monthly: 78000, wash: 300 },
    { id: 'rush', name: 'Toyota Rush AT', cat: 'SUV', seats: '6–7', daily: 2600, weekly: 18200, monthly: 78000, wash: 350 },
    { id: 'innova', name: 'Toyota Innova AT', cat: 'SUV', seats: '7–8', daily: 2800, weekly: 19600, monthly: 84000, wash: 350 },
    { id: 'veloz', name: 'Toyota Veloz', cat: 'MPV', seats: '7', daily: 2800, weekly: null, monthly: null, wash: 350 },
    { id: 'fortuner', name: 'Toyota Fortuner AT', cat: 'SUV', seats: '8–9', daily: 3500, weekly: 24500, monthly: 105000, wash: 350 },
    { id: 'montero', name: 'Mitsubishi Montero AT', cat: 'SUV', seats: '7–8', daily: 3500, weekly: 24500, monthly: 105000, wash: 350 },
    { id: 'pickup', name: 'Pickup AT', cat: 'Pick Up Truck', seats: '4–5', daily: 3500, weekly: null, monthly: null, wash: 350 },
    { id: 'van', name: 'Van AT 12 Seaters', cat: 'Van', seats: '12', daily: 4500, weekly: 31500, monthly: 135000, wash: 350 }
  ];
  var CATS = ['All', 'Hatchback', 'Sedan', 'MPV', 'SUV', 'Van', 'Pick Up Truck'];
  var LOCS = [['Mactan Airport', 600], ['Mandaue City', 600], ['Cebu City', 700], ['Talisay City', 800], ['Marco Polo Hotel', 800]];
  var PAY = ['Cash', 'GCash', 'Bank Transfer'];
  var SVC = ['Self-drive', 'With driver (ask rate)'];
  var PKG = { daily: { label: 'Daily', unit: 'day', days: 1 }, weekly: { label: 'Weekly', unit: 'week', days: 7 }, monthly: { label: 'Monthly', unit: 'month', days: 30 } };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function peso(n) { return '₱' + Math.round(n).toLocaleString('en-PH'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function fmt(s, o) { return parse(s).toLocaleDateString('en-PH', o || { weekday: 'short', month: 'short', day: 'numeric' }); }
  function today() { var t = new Date(); t.setHours(0, 0, 0, 0); return t; }
  function car(id) { return CARS.filter(function (c) { return c.id === id; })[0]; }
  function img(c) { return 'assets/img/car-' + c.id + '.webp'; }

  $('#yr').textContent = new Date().getFullYear();

  /* ---------- Nav, mobile CTA, parallax ---------- */
  var nav = $('#nav'), mBook = $('.m-book'), hero = $('.hero'), heroImg = $('.hero-bg img');
  var parallax = $$('.why-bg img, .cta-bg img');
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = scrollY;
      nav.classList.toggle('solid', y > 30);
      var b = $('#book').getBoundingClientRect();
      mBook.classList.toggle('show', y > hero.offsetHeight * .7 && !(b.top < innerHeight && b.bottom > 0));
      if (reduce) return;
      if (y < innerHeight * 1.2) heroImg.parentNode.style.transform = 'translate3d(0,' + (y * .3) + 'px,0)';
      parallax.forEach(function (im) {
        var r = im.parentNode.parentNode.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        var p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        im.style.transform = 'translate3d(0,' + (p * -60) + 'px,0)';
      });
    });
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- Reveal + counters ---------- */
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: .12, rootMargin: '0px 0px -40px 0px' });
  $$('.reveal, .why-item').forEach(function (el) { io.observe(el); });
  requestAnimationFrame(function () { $$('.hero .reveal').forEach(function (el) { el.classList.add('in'); }); });
  $$('[data-count]').forEach(function (el) {
    var to = +el.getAttribute('data-count'), t0 = null;
    if (reduce) { el.textContent = to; return; }
    function st(ts) { if (!t0) t0 = ts; var p = Math.min(1, (ts - t0) / 1300); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(st); }
    setTimeout(function () { requestAnimationFrame(st); }, 500);
  });

  /* ---------- Sparkles ---------- */
  (function () {
    var c = $('#sparkles'); if (!c || reduce) return;
    var ctx = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W, H, P = [], vis = true;
    function size() { W = c.clientWidth; H = c.clientHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size(); addEventListener('resize', size);
    for (var i = 0; i < Math.min(60, W / 20); i++) P.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + .3, s: Math.random() * .25 + .05, a: Math.random() * 6 });
    new IntersectionObserver(function (e) { vis = e[0].isIntersecting; }).observe(c);
    (function loop() {
      if (vis) {
        ctx.clearRect(0, 0, W, H);
        P.forEach(function (p) {
          p.y -= p.s; p.a += .02; if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fillStyle = 'rgba(243,220,149,' + (.3 + Math.sin(p.a) * .3).toFixed(3) + ')'; ctx.fill();
        });
      }
      requestAnimationFrame(loop);
    })();
  })();

  /* ---------- Pointer effects ---------- */
  if (fine && !reduce) {
    document.addEventListener('mousemove', function (e) {
      var b = e.target.closest && e.target.closest('.magnetic');
      $$('.magnetic').forEach(function (m) { if (m !== b) { m.style.setProperty('--mx', '0px'); m.style.setProperty('--my', '0px'); } });
      if (b) { var r = b.getBoundingClientRect(); b.style.setProperty('--mx', ((e.clientX - r.left - r.width / 2) * .15) + 'px'); b.style.setProperty('--my', ((e.clientY - r.top - r.height / 2) * .25) + 'px'); }
    });
  }
  document.addEventListener('pointermove', function (e) {
    var el = e.target.closest && e.target.closest('.glow-card'); if (!el) return;
    var r = el.getBoundingClientRect(); el.style.setProperty('--gx', (e.clientX - r.left) + 'px'); el.style.setProperty('--gy', (e.clientY - r.top) + 'px');
  });

  /* =========================================================
     FLEET
     ========================================================= */
  var ICON = {
    seat: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4a3 3 0 010 6M21 20c0-2.6-1.6-4.8-4-5.6"/></svg>',
    gear: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><path d="M6 8v8M12 8v8M18 8v4H6"/></svg>'
  };
  var filter = 'All';
  CARS.sort(function (a, b) { return a.daily - b.daily; });
  function renderFilters() {
    $('#filters').innerHTML = CATS.map(function (c) { return '<button type="button" class="chip" aria-pressed="' + (c === filter) + '" data-c="' + c + '">' + c + '</button>'; }).join('');
    $$('#filters .chip').forEach(function (b) { b.addEventListener('click', function () { filter = b.getAttribute('data-c'); renderFilters(); renderCars(true); }); });
  }
  function tier(lbl, v) { return '<div' + (v ? '' : ' class="na"') + '><small>' + lbl + '</small><b>' + (v ? peso(v) : 'Ask us') + '</b></div>'; }
  function renderCars(animate) {
    var i = 0;
    $('#cars').innerHTML = CARS.map(function (c) {
      var show = filter === 'All' || c.cat === filter;
      return '<article class="car-card' + (show ? '' : ' hide') + (show && animate ? ' enter' : '') + '"' + (show ? ' style="--i:' + (i++ * .06) + 's"' : '') + '>' +
        '<div class="cc-media"><img src="' + img(c) + '" alt="' + esc(c.name) + '" loading="lazy" width="800" height="500"><span class="cc-tag">' + c.cat + '</span>' +
        '<div class="cc-price"><small>Listed from</small><b>' + peso(c.daily) + '<span> /day</span></b></div></div>' +
        '<div class="cc-body"><h3>' + esc(c.name) + '</h3>' +
        '<ul class="specs"><li>' + ICON.seat + c.seats + ' seats</li><li>' + ICON.gear + 'Automatic</li></ul>' +
        '<div class="tiers">' + tier('Daily', c.daily) + tier('Weekly', c.weekly) + tier('Monthly', c.monthly) + '</div>' +
        '<div class="cc-foot"><button type="button" class="btn btn-navy" data-book="' + c.id + '">Book this car</button></div></div></article>';
    }).join('');
    $$('[data-book]').forEach(function (b) { b.addEventListener('click', function () { choose(b.getAttribute('data-book')); go(2, true); scrollToBook(); }); });
  }
  renderFilters(); renderCars(false);

  /* =========================================================
     BOOKING STATE
     ========================================================= */
  var S = { car: null, pkg: 'daily', qty: 1, start: null, time: '09:00', loc: null, pay: 'Cash', svc: 'Self-drive' };
  var step = 1;
  function ret() { return S.start ? addDays(S.start, S.qty * PKG[S.pkg].days) : null; }
  function locFee() { var l = LOCS.filter(function (x) { return x[0] === S.loc; })[0]; return l ? l[1] : 0; }
  function total() { var c = car(S.car); if (!c) return 0; return (c[S.pkg] || 0) * S.qty + locFee() + c.wash; }

  /* Step 1 picker */
  $('#pick').innerHTML = CARS.map(function (c) {
    return '<button type="button" class="pk" role="radio" aria-checked="false" data-v="' + c.id + '"><img src="' + img(c) + '" alt="" loading="lazy"><span>' + esc(c.name.replace(/ AT$/, '')) + '<small>' + c.seats + ' seats · ' + peso(c.daily) + '/day</small></span></button>';
  }).join('');
  $$('#pick .pk').forEach(function (b) { b.addEventListener('click', function () { choose(b.getAttribute('data-v')); $('#err1').textContent = ''; }); });
  function choose(id) {
    S.car = id;
    $$('#pick .pk').forEach(function (b) { b.setAttribute('aria-checked', b.getAttribute('data-v') === id); });
    var c = car(id);
    if (!c[S.pkg]) { S.pkg = 'daily'; S.qty = 1; }
    renderPkg(); update(true);
  }

  /* Step 2 controls */
  function renderPkg() {
    var c = car(S.car);
    $('#pkgSeg').innerHTML = Object.keys(PKG).map(function (k) {
      var v = c ? c[k] : null;
      return '<button type="button" role="radio" aria-checked="' + (S.pkg === k) + '" data-v="' + k + '"' + (c && !v ? ' disabled title="Ask the team about this package"' : '') + '>' + PKG[k].label + '<small>' + (v ? peso(v) : c ? 'Ask us' : '—') + '</small></button>';
    }).join('');
    $$('#pkgSeg button').forEach(function (b) {
      b.addEventListener('click', function () { S.pkg = b.getAttribute('data-v'); S.qty = 1; renderPkg(); renderCal(); update(); });
    });
    $('#qtyLbl').textContent = 'Number of ' + PKG[S.pkg].unit + 's';
    $('#qty').textContent = S.qty;
  }
  $$('[data-qty]').forEach(function (b) {
    b.addEventListener('click', function () { var max = S.pkg === 'daily' ? 30 : S.pkg === 'weekly' ? 8 : 12; S.qty = Math.max(1, Math.min(max, S.qty + +b.getAttribute('data-qty'))); $('#qty').textContent = S.qty; renderCal(); update(); });
  });
  var times = []; for (var h = 6; h <= 21; h++) { times.push(pad(h) + ':00'); if (h < 21) times.push(pad(h) + ':30'); }
  function tLabel(t) { var hh = +t.slice(0, 2); return ((hh % 12) || 12) + ':' + t.slice(3) + (hh < 12 ? ' AM' : ' PM'); }
  $('#pTime').innerHTML = times.map(function (t) { return '<option value="' + t + '"' + (t === '09:00' ? ' selected' : '') + '>' + tLabel(t) + '</option>'; }).join('');
  $('#pTime').addEventListener('change', function () { S.time = this.value; update(); });
  function seg(sel, list, key, render) {
    $(sel).innerHTML = list.map(function (x) {
      var v = Array.isArray(x) ? x[0] : x;
      return '<button type="button" role="radio" aria-checked="' + (S[key] === v) + '" data-v="' + esc(v) + '">' + (render ? render(x) : esc(v)) + '</button>';
    }).join('');
    $$(sel + ' button').forEach(function (b) {
      b.addEventListener('click', function () { S[key] = b.getAttribute('data-v'); $$(sel + ' button').forEach(function (x) { x.setAttribute('aria-checked', x === b); }); $('#err2').textContent = ''; update(); });
    });
  }
  seg('#locSeg', LOCS, 'loc', function (l) { return '<span>' + l[0] + '</span><b>+' + peso(l[1]) + '</b>'; });
  seg('#paySeg', PAY, 'pay');
  seg('#svcSeg', SVC, 'svc');

  /* Calendar (pickup date; return derived from package) */
  var view = new Date(today().getFullYear(), today().getMonth(), 1);
  function renderCal() {
    var two = matchMedia('(min-width: 760px)').matches, t = today(), r = ret(), html = '';
    var canPrev = view > new Date(t.getFullYear(), t.getMonth(), 1);
    html += '<div class="cal-h"><b>Pickup date</b><div class="cal-nav"><button type="button" data-cn="-1" aria-label="Previous month"' + (canPrev ? '' : ' disabled') + '>‹</button><button type="button" data-cn="1" aria-label="Next month">›</button></div></div><div class="cal-months">';
    for (var k = 0; k < (two ? 2 : 1); k++) {
      var m = new Date(view.getFullYear(), view.getMonth() + k, 1), y = m.getFullYear(), mo = m.getMonth();
      html += '<div class="cal-m"><h4>' + MONTHS[mo] + ' ' + y + '</h4><div class="cal-g">';
      ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(function (d) { html += '<span class="dow">' + d + '</span>'; });
      for (var i = 0; i < m.getDay(); i++) html += '<span></span>';
      for (var d = 1, n = new Date(y, mo + 1, 0).getDate(); d <= n; d++) {
        var dt = new Date(y, mo, d), id = iso(dt), cls = ['day'];
        if (id === iso(t)) cls.push('today');
        if (S.start === id) cls.push('s');
        if (r === id) cls.push('e');
        if (S.start && r && id > S.start && id < r) cls.push('mid');
        html += '<button type="button" class="' + cls.join(' ') + '" data-d="' + id + '"' + (dt < t ? ' disabled' : '') + ' aria-label="' + MONTHS[mo] + ' ' + d + '">' + d + '</button>';
      }
      html += '</div></div>';
    }
    $('#cal').innerHTML = html + '</div>';
    $$('#cal [data-cn]').forEach(function (b) { b.addEventListener('click', function () { view = new Date(view.getFullYear(), view.getMonth() + +b.getAttribute('data-cn'), 1); renderCal(); }); });
    $$('#cal .day').forEach(function (b) {
      b.addEventListener('click', function () {
        S.start = b.getAttribute('data-d'); $('#err2').textContent = ''; renderCal(); update();
        var nb = $('#cal [data-d="' + S.start + '"]'); nb && nb.classList.add('pop');
      });
    });
    $('#retHint').textContent = S.start ? 'Return ' + fmt(r, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + tLabel(S.time) : 'Select a date';
  }
  renderPkg(); renderCal();
  addEventListener('resize', (function () { var w = innerWidth < 760; return function () { if ((innerWidth < 760) !== w) { w = innerWidth < 760; renderCal(); } }; })());

  /* ---------- Steps ---------- */
  function scrollToBook() { var top = $('#bookForm').getBoundingClientRect().top + scrollY - 90; scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' }); }
  function go(n, force) {
    var back = n < step;
    if (!back && !force && !valid(step)) return;
    step = n;
    $$('.step').forEach(function (s) { var on = +s.getAttribute('data-step') === n; s.classList.toggle('active', on); s.classList.toggle('back', on && back); });
    $$('.stepper li').forEach(function (li, i) { li.classList.toggle('on', i + 1 === n || (n === 5 && i === 3)); li.classList.toggle('done', i + 1 < n); });
    $('#stepBar').style.width = (Math.min(n, 4) - 1) / 3 * 100 + '%';
    if (n === 2) renderCal();
    if (n === 4) review();
    if (!force) { var top = $('#bookForm').getBoundingClientRect().top; if (top < 60 || top > innerHeight * .5) scrollToBook(); }
  }
  $$('[data-next]').forEach(function (b) { b.addEventListener('click', function () { go(step + 1); }); });
  $$('[data-prev]').forEach(function (b) { b.addEventListener('click', function () { go(step - 1); }); });

  function valid(n) {
    if (n === 1) { if (!S.car) { $('#err1').textContent = 'Please choose a vehicle to continue.'; return false; } return true; }
    if (n === 2) {
      var m = !S.start ? 'Please select your pickup date.' : !S.loc ? 'Please choose a pick up & delivery location.' : '';
      $('#err2').textContent = m; return !m;
    }
    if (n === 3) {
      var ok = true;
      ok = mark('#fName', $('#fName').value.trim().length < 3) && ok;
      ok = mark('#fPhone', !/^(09\d{9}|\+?639\d{9}|\+?\d{10,15})$/.test($('#fPhone').value.replace(/[\s()-]/g, ''))) && ok;
      ok = mark('#fEmail', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('#fEmail').value.trim())) && ok;
      if (!ok) { var f = $('.field.bad input'); f && f.focus(); }
      return ok;
    }
    return true;
  }
  function mark(sel, bad) { var f = $(sel).closest('.field'); f.classList.remove('bad'); void f.offsetWidth; f.classList.toggle('bad', bad); return !bad; }

  /* ---------- Live ticket ---------- */
  var shownTotal = 0, raf;
  function animateTotal(to) {
    cancelAnimationFrame(raf);
    if (reduce) { shownTotal = to; $('#tTotal').textContent = peso(to); return; }
    var from = shownTotal, t0 = null;
    raf = requestAnimationFrame(function stepT(ts) {
      if (!t0) t0 = ts; var p = Math.min(1, (ts - t0) / 600), v = from + (to - from) * (1 - Math.pow(1 - p, 3));
      $('#tTotal').textContent = peso(v); shownTotal = v; if (p < 1) raf = requestAnimationFrame(stepT);
    });
  }
  var lastCar = null;
  function update(carChanged) {
    var c = car(S.car), r = ret();
    if (c && c.id !== lastCar) { lastCar = c.id; $('#tMedia').innerHTML = '<img src="' + img(c) + '" alt="' + esc(c.name) + '">'; }
    $('#tCar').textContent = c ? c.name : 'No vehicle yet';
    $('#tFrom').textContent = S.start ? fmt(S.start) : '—';
    $('#tFromLoc').textContent = S.loc || 'Choose location';
    $('#tTo').textContent = r ? fmt(r) : '—';
    $('#tPkg').textContent = S.qty + ' ' + PKG[S.pkg].unit + (S.qty > 1 ? 's' : '') + ' · ' + tLabel(S.time);
    var lines = [];
    if (c) {
      lines.push([PKG[S.pkg].label + ' rate × ' + S.qty, c[S.pkg] ? peso(c[S.pkg] * S.qty) : 'Ask us']);
      lines.push(['Pick up & delivery', S.loc ? peso(locFee()) : '—']);
      lines.push(['Carwash', peso(c.wash)]);
      lines.push(['Payment', S.pay]);
    }
    $('#tLines').innerHTML = lines.map(function (l) { return '<div><dt>' + l[0] + '</dt><dd>' + l[1] + '</dd></div>'; }).join('');
    animateTotal(total());
    var p = $('#tStatus');
    if (!p.classList.contains('sent')) { var ready = c && S.start && S.loc; p.textContent = ready ? 'Ready' : 'Draft'; p.classList.toggle('ready', !!ready); }
    if (step === 2) $('#retHint').textContent = S.start ? 'Return ' + fmt(r) + ' · ' + tLabel(S.time) : 'Select a date';
    syncQuick();
  }

  function review() {
    var c = car(S.car), r = ret();
    var rows = [
      ['Vehicle', esc(c.name) + ' · ' + c.seats + ' seats'],
      ['Package', PKG[S.pkg].label + ' × ' + S.qty + ' (' + peso(c[S.pkg]) + ' each)'],
      ['Pickup', fmt(S.start, { weekday: 'long', month: 'long', day: 'numeric' }) + ', ' + tLabel(S.time)],
      ['Return', fmt(r, { weekday: 'long', month: 'long', day: 'numeric' }) + ', ' + tLabel(S.time)],
      ['Pick up & delivery', esc(S.loc) + ' (+' + peso(locFee()) + ')'],
      ['Carwash', peso(c.wash)],
      ['Payment · Service', esc(S.pay) + ' · ' + esc(S.svc)],
      ['Name', esc($('#fName').value.trim())],
      ['Phone · Email', esc($('#fPhone').value.trim()) + ' · ' + esc($('#fEmail').value.trim())]
    ];
    $('#review').innerHTML = rows.map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b></div>'; }).join('') +
      '<div class="tot"><span>Estimated total</span><b>' + peso(total()) + '</b></div>';
  }

  /* ---------- Submit ---------- */
  $('#bookForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!$('#agree').checked) { $('#err4').textContent = 'Please confirm you understand this is a booking request.'; return; }
    $('#err4').textContent = '';
    var c = car(S.car), ref = 'CP-' + Date.now().toString(36).toUpperCase().slice(-6);
    var data = { ref: ref, vehicle: c.name, package: PKG[S.pkg].label, qty: S.qty, pickup: S.start + ' ' + S.time, ret: ret(), location: S.loc, payment: S.pay, service: S.svc,
      estimate: total(), name: $('#fName').value.trim(), phone: $('#fPhone').value.trim(), email: $('#fEmail').value.trim(), notes: $('#fNotes').value.trim(), createdAt: new Date().toISOString() };
    try { var all = JSON.parse(localStorage.getItem('cp-demo-requests') || '[]'); all.unshift(data); localStorage.setItem('cp-demo-requests', JSON.stringify(all)); } catch (err) { /* demo only */ }
    var first = esc(data.name.split(' ')[0]);
    $('#done').innerHTML = '<div class="burst" aria-hidden="true">' + burst() + '</div>' +
      '<svg class="done-check" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45" fill="none" stroke="#d4ad55" stroke-width="5"/><path d="M30 52l13 13 27-29" fill="none" stroke="#0b1a33" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<h3>Thank you, ' + first + '!</h3><p class="muted">Your booking request reference</p><div class="ref">' + ref + '</div>' +
      '<ol class="next"><li>The Cebu Premier team checks availability for your ' + esc(c.name) + '.</li><li>They confirm the final quote (estimate ' + peso(data.estimate) + '), deposit and requirements by phone or email.</li><li>Your car is delivered to <b>' + esc(S.loc) + '</b> on ' + fmt(S.start, { month: 'long', day: 'numeric' }) + '.</li></ol>' +
      '<div class="cta-row"><a class="btn btn-gold magnetic" href="https://www.facebook.com/cebupremiercarrentalservices" target="_blank" rel="noopener"><span>Message us on Facebook</span></a>' +
      '<button type="button" class="btn btn-ghost" id="again">New booking</button></div>' +
      '<p class="muted" style="font-size:.8rem;margin-top:16px">Demo: this request is stored only in your browser.</p>';
    var p = $('#tStatus'); p.textContent = 'Sent · ' + ref; p.classList.remove('ready'); p.classList.add('sent');
    go(5, true); scrollToBook();
    $('#again').addEventListener('click', function () { location.hash = '#book'; location.reload(); });
  });
  function burst() {
    if (reduce) return '';
    var out = '', cols = ['#d4ad55', '#f3dc95', '#0b1a33', '#b88a33'];
    for (var i = 0; i < 28; i++) { var a = Math.random() * 6.283, d = 70 + Math.random() * 120; out += '<i style="--x:' + (Math.cos(a) * d).toFixed(0) + 'px;--y:' + (Math.sin(a) * d - 30).toFixed(0) + 'px;--r:' + (Math.random() * 540 - 270).toFixed(0) + 'deg;background:' + cols[i % 4] + ';animation-delay:' + (Math.random() * .15).toFixed(2) + 's"></i>'; }
    return out;
  }

  /* ---------- Hero quick booking ---------- */
  var qCar = $('#qCar'), qPkg = $('#qPkg'), qDate = $('#qDate'), qLoc = $('#qLoc');
  qCar.innerHTML = '<option value="">Select a vehicle…</option>' + CARS.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + ' — ' + c.seats + ' seats</option>'; }).join('');
  qLoc.innerHTML = '<option value="">Select location…</option>' + LOCS.map(function (l) { return '<option value="' + l[0] + '">' + l[0] + ' (+' + peso(l[1]) + ')</option>'; }).join('');
  qDate.min = iso(today());
  function quickPkgs() {
    var c = car(qCar.value), cur = qPkg.value || 'daily';
    qPkg.innerHTML = Object.keys(PKG).filter(function (k) { return !c || c[k]; }).map(function (k) { return '<option value="' + k + '">' + PKG[k].label + '</option>'; }).join('');
    qPkg.value = c && !c[cur] ? 'daily' : cur;
    var v = c ? c[qPkg.value] : null;
    $('#qRate').textContent = v ? peso(v) + ' / ' + PKG[qPkg.value].unit : 'From ₱1,500 / day';
  }
  qCar.addEventListener('change', quickPkgs); qPkg.addEventListener('change', quickPkgs); quickPkgs();
  var syncing = false;
  function syncQuick() { if (syncing) return; if (S.car) qCar.value = S.car; }
  $('#quick').addEventListener('submit', function (e) {
    e.preventDefault();
    syncing = true;
    if (qCar.value) choose(qCar.value);
    if (qPkg.value && (!S.car || car(S.car)[qPkg.value])) { S.pkg = qPkg.value; S.qty = 1; renderPkg(); }
    if (qDate.value && qDate.value >= iso(today())) { S.start = qDate.value; view = new Date(parse(S.start).getFullYear(), parse(S.start).getMonth(), 1); }
    if (qLoc.value) { S.loc = qLoc.value; $$('#locSeg button').forEach(function (b) { b.setAttribute('aria-checked', b.getAttribute('data-v') === S.loc); }); }
    syncing = false;
    renderCal(); update();
    go(S.car ? 2 : 1, true); scrollToBook();
  });

  update();
})();
