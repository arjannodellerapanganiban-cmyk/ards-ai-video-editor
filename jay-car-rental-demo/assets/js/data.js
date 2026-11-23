/* =========================================================
   J.A.Y Car Rental Services — DEMO DATA LAYER
   Prepared by ARDS Digital Marketing.
   Everything here runs in the visitor's browser (localStorage).
   No server, no real customer database, no payments.
   ========================================================= */
(function (global) {
  'use strict';

  var BUSINESS = {
    name: 'J.A.Y Car Rental Services',
    shortName: 'J.A.Y Car Rental',
    city: 'Bacolod City',
    postal: '6100',
    phoneDisplay: '0928-937-3378',
    phoneIntl: '+639289373378',
    whatsapp: '639289373378',
    email: 'workwiththedubrias@gmail.com',
    facebookName: 'Bacolod Rent a Car - J.A.Y',
    // TODO(client): replace with the real Facebook page URL.
    facebookUrl: 'https://www.facebook.com/search/top?q=Bacolod%20Rent%20a%20Car%20-%20J.A.Y',
    recommend: '100% recommend',
    reviewCount: 6
  };

  /* Fleet from the client's "Units Available for Rent" flyer (categories, seats, transmission, year).
     Rates and fuel type still to be confirmed by the client. */
  var VEHICLES = [
    {
      "id": "wigo",
      "name": "Toyota Wigo",
      "type": "Sedan",
      "image": "assets/img/fleet-wigo.jpg",
      "blurb": "Easy-to-drive 5-seater for city errands, airport runs and day trips around Negros.",
      "specs": [
        [
          "Category",
          "Sedan"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "spresso",
      "name": "Suzuki S-Presso",
      "type": "Sedan",
      "image": "assets/img/fleet-spresso.jpg",
      "blurb": "Easy-to-drive 5-seater for city errands, airport runs and day trips around Negros.",
      "specs": [
        [
          "Category",
          "Sedan"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "vios",
      "name": "Toyota Vios",
      "type": "Sedan",
      "image": "assets/img/fleet-vios.jpg",
      "blurb": "Easy-to-drive 5-seater for city errands, airport runs and day trips around Negros.",
      "specs": [
        [
          "Category",
          "Sedan"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "mirage",
      "name": "Mitsubishi Mirage",
      "type": "Sedan",
      "image": "assets/img/fleet-mirage.jpg",
      "blurb": "Easy-to-drive 5-seater for city errands, airport runs and day trips around Negros.",
      "specs": [
        [
          "Category",
          "Sedan"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "ecosport",
      "name": "Ford EcoSport",
      "type": "Sedan",
      "image": "assets/img/fleet-ecosport.jpg",
      "blurb": "Easy-to-drive 5-seater for city errands, airport runs and day trips around Negros.",
      "specs": [
        [
          "Category",
          "Sedan"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "raize",
      "name": "Toyota Raize",
      "type": "Sedan",
      "image": "assets/img/fleet-raize.jpg",
      "blurb": "Easy-to-drive 5-seater for city errands, airport runs and day trips around Negros.",
      "specs": [
        [
          "Category",
          "Sedan"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "montero",
      "name": "Mitsubishi Montero 4x2",
      "type": "SUV",
      "image": "assets/img/fleet-montero.jpg",
      "blurb": "Spacious 7–8 seater SUV for family trips and out-of-town drives.",
      "specs": [
        [
          "Category",
          "SUV"
        ],
        [
          "Seating",
          "7–8 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "2025"
        ]
      ],
      "rate": null
    },
    {
      "id": "fortuner",
      "name": "Toyota Fortuner 4x2",
      "type": "SUV",
      "image": "assets/img/fleet-fortuner.jpg",
      "blurb": "Spacious 7–8 seater SUV for family trips and out-of-town drives.",
      "specs": [
        [
          "Category",
          "SUV"
        ],
        [
          "Seating",
          "7–8 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "2025"
        ]
      ],
      "rate": null
    },
    {
      "id": "innova",
      "name": "Toyota Innova",
      "type": "MPV",
      "image": "assets/img/fleet-innova.jpg",
      "blurb": "Roomy 7–8 seater MPV — great for families and barkada road trips.",
      "specs": [
        [
          "Category",
          "MPV"
        ],
        [
          "Seating",
          "7–8 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "2025"
        ]
      ],
      "rate": null
    },
    {
      "id": "ertiga",
      "name": "Suzuki Ertiga",
      "type": "MPV",
      "image": "assets/img/fleet-ertiga.jpg",
      "blurb": "Roomy 7–8 seater MPV — great for families and barkada road trips.",
      "specs": [
        [
          "Category",
          "MPV"
        ],
        [
          "Seating",
          "7–8 seats"
        ],
        [
          "Transmission",
          "Manual"
        ],
        [
          "Model year",
          "2025"
        ]
      ],
      "rate": null
    },
    {
      "id": "avanza",
      "name": "Toyota Avanza",
      "type": "MPV",
      "image": "assets/img/fleet-avanza.jpg",
      "blurb": "Roomy 7–8 seater MPV — great for families and barkada road trips.",
      "specs": [
        [
          "Category",
          "MPV"
        ],
        [
          "Seating",
          "7–8 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "2025"
        ]
      ],
      "rate": null
    },
    {
      "id": "xpander",
      "name": "Mitsubishi Xpander",
      "type": "MPV",
      "image": "assets/img/fleet-xpander.jpg",
      "blurb": "Roomy 7–8 seater MPV — great for families and barkada road trips.",
      "specs": [
        [
          "Category",
          "MPV"
        ],
        [
          "Seating",
          "7–8 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Model year",
          "2024"
        ]
      ],
      "rate": null
    },
    {
      "id": "dmax",
      "name": "Isuzu D-Max",
      "type": "Pickup",
      "image": "assets/img/fleet-dmax.jpg",
      "blurb": "5-seater pickup with a 1-ton cargo bed for gear, cargo and provincial roads.",
      "specs": [
        [
          "Category",
          "Pickup"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Cargo",
          "1-ton cargo bed"
        ]
      ],
      "rate": null
    },
    {
      "id": "strada",
      "name": "Mitsubishi Strada",
      "type": "Pickup",
      "image": "assets/img/fleet-strada.jpg",
      "blurb": "5-seater pickup with a 1-ton cargo bed for gear, cargo and provincial roads.",
      "specs": [
        [
          "Category",
          "Pickup"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Cargo",
          "1-ton cargo bed"
        ]
      ],
      "rate": null
    },
    {
      "id": "triton",
      "name": "Mitsubishi Triton",
      "type": "Pickup",
      "image": "assets/img/fleet-triton.jpg",
      "blurb": "5-seater pickup with a 1-ton cargo bed for gear, cargo and provincial roads.",
      "specs": [
        [
          "Category",
          "Pickup"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Cargo",
          "1-ton cargo bed"
        ]
      ],
      "rate": null
    },
    {
      "id": "navara",
      "name": "Nissan Navara",
      "type": "Pickup",
      "image": "assets/img/fleet-navara.jpg",
      "blurb": "5-seater pickup with a 1-ton cargo bed for gear, cargo and provincial roads.",
      "specs": [
        [
          "Category",
          "Pickup"
        ],
        [
          "Seating",
          "5 seats"
        ],
        [
          "Transmission",
          "Automatic"
        ],
        [
          "Cargo",
          "1-ton cargo bed"
        ]
      ],
      "rate": null
    },
    {
      "id": "carry",
      "name": "Suzuki Carry UV",
      "type": "Cargo Van",
      "image": "assets/img/fleet-carry.jpg",
      "blurb": "15–16 seater utility van with 800 kg cargo capacity — people or goods.",
      "specs": [
        [
          "Category",
          "Cargo Van"
        ],
        [
          "Seating",
          "15–16 seats"
        ],
        [
          "Transmission",
          "To be confirmed"
        ],
        [
          "Cargo",
          "800 kg cargo"
        ]
      ],
      "rate": null
    },
    {
      "id": "l300",
      "name": "Mitsubishi L300",
      "type": "Cargo Van",
      "image": "assets/img/fleet-l300.jpg",
      "blurb": "15–16 seater utility van with 800 kg cargo capacity — people or goods.",
      "specs": [
        [
          "Category",
          "Cargo Van"
        ],
        [
          "Seating",
          "15–16 seats"
        ],
        [
          "Transmission",
          "To be confirmed"
        ],
        [
          "Cargo",
          "800 kg cargo"
        ]
      ],
      "rate": null
    },
    {
      "id": "nv350",
      "name": "Nissan NV350 High Roof",
      "type": "Urvan",
      "image": "assets/img/fleet-nv350.jpg",
      "blurb": "15–16 seater passenger van for group tours, events and company trips.",
      "specs": [
        [
          "Category",
          "Urvan"
        ],
        [
          "Seating",
          "15–16 seats"
        ],
        [
          "Transmission",
          "Automatic & Manual"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "hiace",
      "name": "Toyota Hi-Ace Commuter",
      "type": "Urvan",
      "image": "assets/img/fleet-hiace.jpg",
      "blurb": "15–16 seater passenger van for group tours, events and company trips.",
      "specs": [
        [
          "Category",
          "Urvan"
        ],
        [
          "Seating",
          "15–16 seats"
        ],
        [
          "Transmission",
          "Manual"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    },
    {
      "id": "grandia",
      "name": "Toyota Hi-Ace Grandia",
      "type": "Urvan",
      "image": "assets/img/fleet-grandia.jpg",
      "blurb": "15–16 seater passenger van for group tours, events and company trips.",
      "specs": [
        [
          "Category",
          "Urvan"
        ],
        [
          "Seating",
          "15–16 seats"
        ],
        [
          "Transmission",
          "Automatic & Manual"
        ],
        [
          "Model year",
          "To be confirmed"
        ]
      ],
      "rate": null
    }
  ];

  var STATUSES = ['Pending', 'Approved', 'Declined', 'Completed', 'Cancelled'];

  /* Requirements taken from the client's own "Car Rental Safety Checklist". */
  var REQUIREMENTS = [
    { key: 'ids', label: '2 valid IDs + selfie with ID (names must match)' },
    { key: 'license', label: "Valid driver's license (front & back photos)" },
    { key: 'payment', label: '100% payment + security deposit (no partial payments)' },
    { key: 'agreement', label: 'Signed rental agreement' },
    { key: 'info', label: 'Complete details & verified contact info' },
    { key: 'emergency', label: '1–2 verified emergency contacts' },
    { key: 'photos', label: 'Vehicle photos: exterior, interior, odometer, fuel level' }
  ];

  var KEY = 'jay-demo-v3';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function today() { var t = new Date(); t.setHours(0, 0, 0, 0); return t; }

  /* Fictional sample bookings, generated relative to today so the demo always looks alive. */
  function seed() {
    var t = today();
    function b(ref, vid, start, len, status, name, phone, loc, createdOffset, reqs) {
      var req = {};
      REQUIREMENTS.forEach(function (r) { req[r.key] = reqs.indexOf(r.key) > -1; });
      return {
        ref: ref, vehicleId: vid,
        pickup: iso(addDays(t, start)), ret: iso(addDays(t, start + len - 1)),
        pickupTime: '09:00', status: status, name: name, phone: phone,
        email: '', location: loc, notes: 'Sample record for demo purposes.',
        createdAt: addDays(t, createdOffset).toISOString(), requirements: req, sample: true
      };
    }
    var all = REQUIREMENTS.map(function (r) { return r.key; });
    return {
      blocked: { vios: [iso(addDays(t, 12))], strada: [iso(addDays(t, 9))], hiace: [iso(addDays(t, 6)), iso(addDays(t, 7))] },
      bookings: [
        b('JAY-D1001', 'vios', 2, 2, 'Approved', 'Sample Customer A', '09XX-XXX-0001', 'Official meet-up point', -3, all),
        b('JAY-D1002', 'l300', 4, 1, 'Approved', 'Sample Customer B', '09XX-XXX-0002', 'Official meet-up point', -2, all),
        b('JAY-D1003', 'vios', 8, 3, 'Pending', 'Sample Customer C', '09XX-XXX-0003', 'Bacolod–Silay Airport (subject to approval)', -1, ['ids', 'license']),
        b('JAY-D1004', 'l300', 10, 2, 'Pending', 'Sample Customer D', '09XX-XXX-0004', 'Official meet-up point', 0, []),
        b('JAY-D1005', 'vios', -6, 2, 'Completed', 'Sample Customer E', '09XX-XXX-0005', 'Official meet-up point', -10, all),
        b('JAY-D1006', 'l300', 15, 1, 'Declined', 'Sample Customer F', '09XX-XXX-0006', 'Other (subject to approval)', -1, ['info']),
        b('JAY-D1007', 'mirage', 1, 3, 'Approved', 'Sample Customer G', '09XX-XXX-0007', 'Official meet-up point', -4, all),
        b('JAY-D1008', 'strada', 5, 2, 'Pending', 'Sample Customer H', '09XX-XXX-0008', 'Official meet-up point', 0, ['ids']),
        b('JAY-D1009', 'innova', 3, 4, 'Approved', 'Sample Customer I', '09XX-XXX-0009', 'Official meet-up point', -5, all),
        b('JAY-D1010', 'grandia', 11, 2, 'Pending', 'Sample Customer J', '09XX-XXX-0010', 'Other location in Bacolod (subject to approval)', 0, []),
        b('JAY-D1011', 'fortuner', 0, 3, 'Approved', 'Sample Customer K', '09XX-XXX-0011', 'Official meet-up point', -6, all)
      ]
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* storage unavailable — fall through */ }
    var s = seed();
    save(s);
    return s;
  }
  var memory = null;
  function save(state) {
    memory = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* in-memory only */ }
  }
  function state() { if (!memory) memory = load(); return memory; }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} memory = null; return state(); }

  /* Rental days are inclusive: pickup date through return date.
     A date is unavailable if an Approved/Pending booking covers it or the owner blocked it. */
  var HOLDING = { Approved: 1, Pending: 1 };
  function unavailableDates(vehicleId, ignoreRef) {
    var st = state(), set = {};
    st.bookings.forEach(function (bk) {
      if (bk.vehicleId !== vehicleId || !HOLDING[bk.status] || bk.ref === ignoreRef) return;
      for (var d = parse(bk.pickup); d <= parse(bk.ret); d = addDays(d, 1)) {
        if (set[iso(d)] !== 'Approved') set[iso(d)] = bk.status;
      }
    });
    (st.blocked[vehicleId] || []).forEach(function (d) { set[d] = 'Blocked'; });
    return set;
  }

  function rangeIsFree(vehicleId, from, to) {
    var un = unavailableDates(vehicleId);
    for (var d = parse(from); d <= parse(to); d = addDays(d, 1)) if (un[iso(d)]) return false;
    return true;
  }

  function daysBetween(from, to) { return Math.round((parse(to) - parse(from)) / 864e5) + 1; }

  function addBooking(data) {
    var st = state();
    var ref = 'JAY-' + Date.now().toString(36).toUpperCase().slice(-6);
    var req = {}; REQUIREMENTS.forEach(function (r) { req[r.key] = false; });
    var bk = Object.assign({ ref: ref, status: 'Pending', createdAt: new Date().toISOString(), requirements: req, sample: false }, data);
    st.bookings.unshift(bk);
    save(st);
    return bk;
  }

  function updateBooking(ref, patch) {
    var st = state();
    st.bookings.forEach(function (bk) { if (bk.ref === ref) Object.assign(bk, patch); });
    save(st);
  }

  function toggleBlocked(vehicleId, date) {
    var st = state();
    var list = st.blocked[vehicleId] = st.blocked[vehicleId] || [];
    var i = list.indexOf(date);
    if (i > -1) list.splice(i, 1); else list.push(date);
    save(st);
  }

  function rate(v) { var r = state().rates; return (r && r[v.id]) || v.rate || ''; }
  function setRate(id, val) { var st = state(); st.rates = st.rates || {}; st.rates[id] = val; save(st); }

  function vehicle(id) { return VEHICLES.filter(function (v) { return v.id === id; })[0]; }


  /* Vehicle image, or a branded placeholder when the client photo isn't in the project yet. */
  var SIL = {
    Sedan: 'M6 40c0-6 4-9 10-10l10-8c3-2 6-3 10-3h22c4 0 7 1 10 4l8 7c8 1 14 4 14 10v6H6z',
    'Compact car': 'M8 40c0-5 3-8 9-9l9-9c3-3 6-4 10-4h18c4 0 7 2 9 4l8 9c8 1 11 4 11 9v6H8z',
    Van: 'M6 44V22c0-4 3-7 7-7h44c3 0 5 1 7 3l12 12c3 1 6 4 6 8v6z',
    Pickup: 'M4 40v-8h40l8-12c2-2 4-3 7-3h12c3 0 5 1 6 3l6 10c6 1 9 4 9 8v6H4z'
  };
  function media(v, alt) {
    if (v.image) return '<img src="' + v.image + '" alt="' + (alt || v.name) + '" loading="lazy" data-vid="' + v.id + '" onerror="JAY.imgFail(this)">';
    return placeholder(v);
  }
  function imgFail(img) {
    var v = vehicle(img.getAttribute('data-vid'));
    var wrap = document.createElement('div');
    wrap.innerHTML = placeholder(v);
    img.replaceWith(wrap.firstChild);
  }
  function placeholder(v) {
    var path = SIL[v.type] || SIL.Sedan;
    return '<div class="placeholder" role="img" aria-label="' + v.name + ' (photo coming soon)">' +
      '<svg viewBox="0 0 100 60" aria-hidden="true"><path d="' + path + '" fill="currentColor"/>' +
      '<circle cx="26" cy="46" r="8" fill="#121316" stroke="#e3bd3c" stroke-width="3"/><circle cx="76" cy="46" r="8" fill="#121316" stroke="#e3bd3c" stroke-width="3"/></svg>' +
      '<small>Photo coming soon</small></div>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(isoStr, opts) { return parse(isoStr).toLocaleDateString('en-PH', opts || { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }

  global.JAY = {
    BUSINESS: BUSINESS, VEHICLES: VEHICLES, STATUSES: STATUSES, REQUIREMENTS: REQUIREMENTS,
    rate: rate, setRate: setRate, media: media, imgFail: imgFail, esc: esc, fmt: fmt, state: state, save: save, reset: reset, vehicle: vehicle,
    unavailableDates: unavailableDates, rangeIsFree: rangeIsFree,
    addBooking: addBooking, updateBooking: updateBooking, toggleBlocked: toggleBlocked,
    util: { daysBetween: daysBetween, iso: iso, parse: parse, addDays: addDays, today: today, pad: pad }
  };
})(window);
