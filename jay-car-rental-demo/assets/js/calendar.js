/* Availability calendar — shared by the booking page and the admin preview. */
(function (global) {
  'use strict';
  var U = global.JAY.util;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /**
   * opts: {
   *   vehicleId, mode: 'select' | 'view' | 'block',
   *   start, end (ISO strings, select mode), onPick(start, end, message), onToggle(iso) (block mode)
   *   maxMonthsAhead (default 6), compact (bool)
   * }
   */
  function Calendar(el, opts) {
    this.el = el;
    this.opts = opts || {};
    var t = U.today();
    this.view = new Date(t.getFullYear(), t.getMonth(), 1);
    this.render();
  }

  Calendar.prototype.set = function (patch) {
    Object.assign(this.opts, patch);
    this.render();
  };

  Calendar.prototype.goTo = function (iso) {
    var d = U.parse(iso);
    this.view = new Date(d.getFullYear(), d.getMonth(), 1);
    this.render();
  };

  Calendar.prototype.shift = function (n) {
    this.view = new Date(this.view.getFullYear(), this.view.getMonth() + n, 1);
    this.render();
  };

  Calendar.prototype.render = function () {
    var o = this.opts, self = this, t = U.today(), todayIso = U.iso(t);
    var y = this.view.getFullYear(), m = this.view.getMonth();
    var un = o.vehicleId ? global.JAY.unavailableDates(o.vehicleId) : {};
    var minView = new Date(t.getFullYear(), t.getMonth(), 1);
    var maxView = new Date(t.getFullYear(), t.getMonth() + (o.maxMonthsAhead || 6), 1);
    var canPrev = o.mode === 'block' || this.view > minView;
    var canNext = this.view < maxView;

    var html = '<div class="cal' + (o.compact ? ' mini-cal' : '') + '">' +
      '<div class="cal-head"><h4 aria-live="polite">' + MONTHS[m] + ' ' + y + '</h4>' +
      '<div class="cal-nav">' +
      '<button type="button" class="icon-btn" data-nav="-1" aria-label="Previous month"' + (canPrev ? '' : ' disabled') + '>' + chev('l') + '</button>' +
      '<button type="button" class="icon-btn" data-nav="1" aria-label="Next month"' + (canNext ? '' : ' disabled') + '>' + chev('r') + '</button>' +
      '</div></div><div class="cal-grid" role="grid">';
    DOW.forEach(function (d) { html += '<div class="cal-dow" role="columnheader">' + d + '</div>'; });

    var first = new Date(y, m, 1).getDay();
    var days = new Date(y, m + 1, 0).getDate();
    for (var i = 0; i < first; i++) html += '<div class="day empty" aria-hidden="true"></div>';
    for (var d = 1; d <= days; d++) {
      var date = new Date(y, m, d), iso = U.iso(date), cls = ['day'], state = un[iso], label = MONTHS[m] + ' ' + d;
      var disabled = false;
      if (date < t && o.mode !== 'block') { cls.push('past'); disabled = true; label += ', past'; }
      else if (state === 'Approved' || state === 'Blocked') { cls.push('booked'); disabled = o.mode !== 'block'; label += state === 'Blocked' ? ', blocked by owner' : ', booked'; }
      else if (state === 'Pending') { cls.push('pending-hold'); disabled = o.mode !== 'block'; label += ', on hold (pending request)'; }
      else { cls.push('available'); label += ', available'; }
      if (iso === todayIso) cls.push('today');
      if (o.mode === 'select' && o.start) {
        if (iso === o.start) cls.push('start');
        if (o.end && iso === o.end) cls.push('end');
        if (o.end && iso > o.start && iso < o.end) cls.push('in-range');
      }
      var tag = o.mode === 'view' ? 'div' : 'button';
      html += '<' + tag + (tag === 'button' ? ' type="button"' : '') + ' class="' + cls.join(' ') + '" data-date="' + iso + '" aria-label="' + label + '"' +
        (disabled && tag === 'button' ? ' disabled' : '') + '>' + d + '</' + tag + '>';
    }
    html += '</div>';
    if (!o.noLegend) {
      html += '<div class="legend"><span><i class="lg-av"></i>Available</span><span><i class="lg-bk"></i>Booked</span>' +
        '<span><i class="lg-pd"></i>On hold (pending)</span>' + (o.mode === 'select' ? '<span><i class="lg-sel"></i>Your dates</span>' : '') + '</div>';
    }
    html += '</div>';
    this.el.innerHTML = html;

    this.el.querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', function () { self.shift(+b.getAttribute('data-nav')); });
    });
    if (o.mode === 'select') {
      this.el.querySelectorAll('button.day').forEach(function (b) {
        b.addEventListener('click', function () { self.pick(b.getAttribute('data-date')); });
      });
    }
    if (o.mode === 'block') {
      this.el.querySelectorAll('button.day').forEach(function (b) {
        b.addEventListener('click', function () { o.onToggle && o.onToggle(b.getAttribute('data-date')); });
      });
    }
  };

  /* First tap = pickup, second tap = return (same day allowed). Range must be free. */
  Calendar.prototype.pick = function (iso) {
    var o = this.opts, msg = '';
    if (!o.start || (o.start && o.end) || iso < o.start) {
      o.start = iso; o.end = null; msg = 'Now tap your return date (tap the same day for a 1-day rental).';
    } else {
      if (global.JAY.rangeIsFree(o.vehicleId, o.start, iso)) { o.end = iso; }
      else { msg = 'Those dates overlap an existing booking. Please choose a different range.'; o.start = iso; o.end = null; }
    }
    this.render();
    o.onPick && o.onPick(o.start, o.end, msg);
  };

  function chev(dir) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (dir === 'l' ? '<path d="M15 18l-6-6 6-6"/>' : '<path d="M9 6l6 6-6 6"/>') + '</svg>';
  }

  global.JAYCalendar = Calendar;
})(window);
