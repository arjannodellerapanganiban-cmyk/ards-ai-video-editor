/* The Dumaguete Ice Cream — interactions & motion (ARDS Digital Marketing) */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(pointer: fine)').matches;
  var PHONE_SMS = '+639172729396';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  $('#yr').textContent = new Date().getFullYear();

  /* ---------- Reveal on scroll ---------- */
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: .12, rootMargin: '0px 0px -40px 0px' });
  $$('.reveal').forEach(function (el) { io.observe(el); });
  requestAnimationFrame(function () { $$('.hero .reveal').forEach(function (el) { el.classList.add('in'); }); });

  /* ---------- Scroll-driven: nav, mobile CTA, quote fill ---------- */
  var nav = $('#nav'), mcta = $('.m-cta'), hero = $('.hero'), fill = $('#fillText');
  fill.innerHTML = fill.textContent.split(/(\s+)/).map(function (w) { return /^\s+$/.test(w) ? w : '<span>' + w + '</span>'; }).join('');
  var words = $$('span', fill), ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      nav.classList.toggle('solid', scrollY > 20);
      var form = $('#reserve').getBoundingClientRect();
      mcta.classList.toggle('show', scrollY > hero.offsetHeight * .7 && !(form.top < innerHeight && form.bottom > 0));
      var r = fill.getBoundingClientRect(), p = (innerHeight * .85 - r.top) / (r.height + innerHeight * .45);
      p = Math.max(0, Math.min(1, p)); var n = reduce ? words.length : Math.round(p * words.length);
      words.forEach(function (w, i) { w.classList.toggle('on', i < n); });
    });
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- Sprinkles canvas ---------- */
  (function () {
    var c = $('#sprinkles'); if (!c || reduce) return;
    var ctx = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W, H, P = [], vis = true;
    var COLS = ['#e88aa3', '#f7efe1', '#aebd9c', '#c99a66', '#e8a24a', '#8fc27a'];
    function size() { W = c.clientWidth; H = c.clientHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size(); addEventListener('resize', size);
    var count = Math.round(Math.min(46, W / 28));
    for (var i = 0; i < count; i++) P.push(make(true));
    function make(any) { return { x: Math.random() * W, y: any ? Math.random() * H : -10, v: .25 + Math.random() * .5, a: Math.random() * 6.28, va: (Math.random() - .5) * .04, c: COLS[(Math.random() * COLS.length) | 0], l: 7 + Math.random() * 6, o: .35 + Math.random() * .45 }; }
    new IntersectionObserver(function (e) { vis = e[0].isIntersecting; }).observe(c);
    (function loop() {
      if (vis) {
        ctx.clearRect(0, 0, W, H);
        P.forEach(function (p, i) {
          p.y += p.v; p.a += p.va; p.x += Math.sin(p.y / 60) * .15;
          if (p.y > H + 12) P[i] = make(false);
          ctx.save(); ctx.globalAlpha = p.o; ctx.translate(p.x, p.y); ctx.rotate(p.a);
          ctx.fillStyle = p.c; ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-p.l / 2, -1.6, p.l, 3.2, 1.6); else ctx.rect(-p.l / 2, -1.6, p.l, 3.2);
          ctx.fill(); ctx.restore();
        });
      }
      requestAnimationFrame(loop);
    })();
  })();

  /* ---------- Pointer: cone tilt + magnetic buttons ---------- */
  if (fine && !reduce) {
    var stage = $('#coneStage');
    hero.addEventListener('mousemove', function (e) {
      var r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      stage.style.transform = 'perspective(900px) rotateY(' + (x * 12) + 'deg) rotateX(' + (-y * 8) + 'deg) translate(' + (x * 10) + 'px,' + (y * 10) + 'px)';
    });
    hero.addEventListener('mouseleave', function () { stage.style.transform = ''; });
    document.addEventListener('mousemove', function (e) {
      var b = e.target.closest && e.target.closest('.magnetic');
      $$('.magnetic').forEach(function (m) { if (m !== b) { m.style.setProperty('--mx', '0px'); m.style.setProperty('--my', '0px'); } });
      if (b) { var r = b.getBoundingClientRect(); b.style.setProperty('--mx', ((e.clientX - r.left - r.width / 2) * .15) + 'px'); b.style.setProperty('--my', ((e.clientY - r.top - r.height / 2) * .25) + 'px'); }
    });
  }

  /* ---------- Reservation request -> ready-to-send SMS ---------- */
  var tomorrow = new Date(); tomorrow.setHours(0, 0, 0, 0); tomorrow.setDate(tomorrow.getDate() + 1);
  $('#rDate').min = iso(tomorrow);
  function mark(id, bad) { var f = $(id).closest('.f'); f.classList.remove('bad'); void f.offsetWidth; f.classList.toggle('bad', bad); return !bad; }
  $('#reserve').addEventListener('submit', function (e) {
    e.preventDefault();
    var ok = true;
    ok = mark('#rName', $('#rName').value.trim().length < 2) && ok;
    ok = mark('#rPhone', !/^(09\d{9}|\+?639\d{9})$/.test($('#rPhone').value.replace(/[\s-]/g, ''))) && ok;
    ok = mark('#rDate', !$('#rDate').value || $('#rDate').value < iso(tomorrow)) && ok;
    ok = mark('#rAddr', $('#rAddr').value.trim().length < 3) && ok;
    if (!ok) { var f = $('.f.bad input'); f && f.focus(); return; }
    var d = new Date($('#rDate').value + 'T00:00');
    var msg = 'Hi The Dumaguete Ice Cream! I would like to reserve ice cream.\n' +
      'Name: ' + $('#rName').value.trim() + '\n' +
      'Mobile: ' + $('#rPhone').value.trim() + '\n' +
      'Date: ' + d.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + '\n' +
      'Occasion: ' + $('#rOcc').value + '\n' +
      'Deliver to: ' + $('#rAddr').value.trim() +
      ($('#rNotes').value.trim() ? '\nNotes: ' + $('#rNotes').value.trim() : '');
    var box = $('#sent'), pre = document.createElement('pre'); pre.textContent = msg;
    box.innerHTML = '<h4>Your reservation message is ready 🍦</h4><p class="muted" style="margin:0">Send it by text, or copy it into Facebook Messenger. We’ll confirm your order.</p>';
    box.appendChild(pre);
    var acts = document.createElement('div'); acts.className = 'acts';
    acts.innerHTML = '<a class="btn btn-green" href="sms:' + PHONE_SMS + '?&body=' + encodeURIComponent(msg) + '"><span>Text 0917-272-9396</span></a>' +
      '<button type="button" class="btn btn-cream" id="copyMsg" style="border-color:#e2d5bd"><span>Copy message</span></button>' +
      '<a class="btn btn-cream" style="border-color:#e2d5bd" href="https://www.facebook.com/profile.php?id=100086018619991" target="_blank" rel="noopener"><span>Open Facebook</span></a>';
    box.appendChild(acts); box.hidden = false;
    $('#copyMsg').addEventListener('click', function () {
      var b = this;
      (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(function () { b.firstChild.textContent = 'Copied ✓'; }, function () { b.firstChild.textContent = 'Select & copy above'; });
    });
    box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  });
})();
