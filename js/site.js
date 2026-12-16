(function() {
  var box = document.getElementById('q');
  var items = document.querySelectorAll('[data-search]');
  var none = document.getElementById('noresults');

  // T-07: the river renders only the top clusters, so the DOM filter alone cannot
  // find a headline we fetched but did not display. The full index lives in its own
  // file — compact rows [title, source, link, ts, region] — and is fetched the first
  // time someone actually searches, so readers who never search pay nothing for it.
  // Pages without the data-index attribute (brand/topic/reviews) keep DOM-only
  // search, exactly as before. A failed fetch degrades to DOM-only silently.
  var fireBox = document.getElementById('firehits');
  var fireList = document.getElementById('firehitslist');
  var indexUrl = null;
  var fire = null;
  var indexState = 'idle';   // idle -> loading -> ready | failed

  function withIndex(then) {
    if (indexState === 'ready' || indexState === 'failed' || !indexUrl) return then();
    if (indexState === 'loading') return;          // in flight; its own callback re-runs
    indexState = 'loading';
    fetch(indexUrl, { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
      .then(function (rows) { fire = rows; indexState = 'ready'; then(); })
      .catch(function () { indexState = 'failed'; });
  }

  function domLinks() {
    var set = {};
    document.querySelectorAll('.item a[href], .fire a[href]').forEach(function(a) {
      set[a.getAttribute('href')] = 1;
    });
    return set;
  }

  function renderFirehose(q) {
    if (!fire || !fireBox || !fireList) return 0;
    if (!q) { fireBox.hidden = true; fireList.textContent = ''; return 0; }
    var onPage = domLinks();
    var out = document.createDocumentFragment();
    var n = 0;
    for (var i = 0; i < fire.length && n < 50; i++) {
      var row = fire[i];
      if ((row[0] + ' ' + row[1]).toLowerCase().indexOf(q) === -1) continue;
      if (onPage[row[2]]) continue;           // already visible in the river
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = row[2];
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = row[0];                 // textContent: never inject markup
      var s = document.createElement('span');
      s.className = 'srcname';
      s.textContent = ' ' + row[1];
      li.appendChild(a);
      li.appendChild(s);
      out.appendChild(li);
      n++;
    }
    fireList.textContent = '';
    fireList.appendChild(out);
    fireBox.hidden = n === 0;
    return n;
  }

  function run() {
    var q = box.value.trim().toLowerCase();
    var shownMain = 0;
    items.forEach(function(el) {
      var hit = !q || el.getAttribute('data-search').indexOf(q) !== -1;
      el.style.display = hit ? '' : 'none';
      if (hit && el.classList.contains('item')) shownMain++;
    });
    document.querySelectorAll('.river-sep, .sp-inline').forEach(function(sep) {
      sep.style.display = q ? 'none' : '';
    });
    // The DOM filter above is instant and never waits on the network. The index
    // fills in the rest as soon as it lands; re-reading box.value here (rather than
    // closing over q) keeps a slow fetch from painting results for a stale query.
    function settle() {
      var cur = box.value.trim().toLowerCase();
      var extra = renderFirehose(cur);
      none.style.display = (cur && shownMain === 0 && extra === 0) ? 'block' : 'none';
    }
    if (q) { withIndex(settle); } else { settle(); }
  }
  // Search wiring only exists on the river pages (index/reviews/brand). Guarded
  // so this same file can be reused on the prose pages (advertise/support), which
  // have no #q/#searchform — without it, box.addEventListener would throw and
  // abort the whole IIFE before the theme toggle below ever runs.
  if (box) {
    var searchform = document.getElementById('searchform');
    indexUrl = searchform && searchform.getAttribute('data-index');
    // Warm the index on focus so the first keystroke usually has it already.
    if (indexUrl) box.addEventListener('focus', function() { withIndex(function() { run(); }); }, { once: true });
    box.addEventListener('input', run);
    if (searchform) searchform.addEventListener('submit', function(e) { e.preventDefault(); run(); });
  }
  document.querySelectorAll('.flt').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.flt').forEach(function(b) { b.classList.remove('active'); });
      btn.classList.add('active');
      var f = btn.getAttribute('data-filter');
      document.querySelectorAll('.item').forEach(function(el) {
        if (!f) { el.style.display = ''; return; }
        var reg = el.getAttribute('data-region') || '';
        var show = (f === 'ph' && reg === 'ph')
                || (f === 'world' && (reg === 'global' || reg === 'asia'));
        el.style.display = show ? '' : 'none';
      });
      document.querySelectorAll('.river-sep').forEach(function(sep) {
        sep.style.display = (f === 'ph') ? 'none' : '';
      });
      none.style.display = 'none';
      // Region filter is a different lens than search — clear any firehose hits so
      // the two never stack up confusingly.
      if (fireBox) { fireBox.hidden = true; }
    });
  });
  document.querySelectorAll('.copy').forEach(function(b) {
    b.addEventListener('click', function() {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(b.getAttribute('data-link')).then(function() {
        var t = b.textContent;
        b.textContent = 'Copied'; b.classList.add('done');
        setTimeout(function() { b.textContent = t; b.classList.remove('done'); }, 1500);
      });
    });
  });
  // Phones keep search behind the topbar icon (it cost two rows above the news).
  var searchbtn = document.getElementById('searchbtn');
  if (searchbtn && box) searchbtn.addEventListener('click', function() {
    var open = box.closest('header').classList.toggle('searchopen');
    searchbtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) box.focus();
  });
  // PWA install — a small topbar icon, not a banner. It appears only when installing
  // is actually possible: Chrome/Edge/Android fire beforeinstallprompt, and do not
  // when the app is already installed; iOS and macOS Safari have no install API, so
  // there the icon shows the Share-menu steps. Never shown inside the installed app.
  // Firefox desktop cannot install web apps, so it gets no icon at all.
  var deferredInstall = null;
  var installbtn = document.getElementById('installbtn');
  var installhint = document.getElementById('installhint');
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var ua = navigator.userAgent;
  var iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var safari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg|Firefox|Android/.test(ua);
  function hideInstall() {
    if (installbtn) installbtn.hidden = true;
    if (installhint) installhint.hidden = true;
  }
  if (installbtn && !standalone && (iOS || safari)) installbtn.hidden = false;
  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();              // capture so the icon can fire it on demand
    deferredInstall = e;
    if (installbtn && !standalone) installbtn.hidden = false;
  });
  if (installbtn) installbtn.addEventListener('click', function() {
    if (deferredInstall) {           // Android / desktop Chrome & Edge — native prompt
      deferredInstall.prompt();
      // a prompt event is single-use, so the icon goes either way
      deferredInstall.userChoice.then(function() { deferredInstall = null; hideInstall(); });
      return;
    }
    if (!installhint) return;        // Safari: no API — toggle the manual steps
    if (!installhint.hidden) { installhint.hidden = true; return; }
    installhint.textContent = iOS
      ? 'To install RideMeme: tap the Share icon, then “Add to Home Screen”.'
      : 'To install RideMeme: click Share, then “Add to Dock”.';
    installhint.hidden = false;
  });
  window.addEventListener('appinstalled', hideInstall);
  // Newsletter signup — the single approved auto-popup (once/session, delayed).
  var nlm = document.getElementById('nlmodal');
  if (nlm) {
    var nlSeen = false;
    try { nlSeen = sessionStorage.getItem('ridememe-nl') === '1'; } catch (e) {}
    var showNl = function() {
      if (nlSeen) return; nlSeen = true;
      try { sessionStorage.setItem('ridememe-nl', '1'); } catch (e) {}
      nlm.hidden = false;
    };
    var nlTimer = setTimeout(showNl, 40000);
    var onNlScroll = function() {
      if ((window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight * 0.5) {
        clearTimeout(nlTimer); window.removeEventListener('scroll', onNlScroll); showNl();
      }
    };
    window.addEventListener('scroll', onNlScroll, { passive: true });
    var closeNl = function() { nlm.hidden = true; };
    document.getElementById('nlclose').addEventListener('click', closeNl);
    nlm.addEventListener('click', function(e) { if (e.target === nlm) closeNl(); });
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape') closeNl(); });
    var nlf = nlm.querySelector('form');
    if (nlf) nlf.addEventListener('submit', function() { setTimeout(closeNl, 400); });
  }
  // GCash tip modal — click-to-open only (no auto-popup, by design). Guarded, so
  // it no-ops when the Tip button isn't emitted (support.qr_image unset).
  var tb = document.getElementById('tipbtn'), tm = document.getElementById('tipmodal');
  if (tb && tm) {
    var tc = document.getElementById('tipclose');
    var closeTip = function() { tm.classList.remove('open'); };
    tb.addEventListener('click', function() { tm.classList.add('open'); });
    if (tc) tc.addEventListener('click', closeTip);
    tm.addEventListener('click', function(e) { if (e.target === tm) closeTip(); });
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape') closeTip(); });
  }
  // Dark-mode toggle — overrides the OS preference and remembers the choice.
  var themebtn = document.getElementById('themebtn');
  if (themebtn) {
    themebtn.addEventListener('click', function() {
      var cur = document.documentElement.getAttribute('data-theme');
      if (!cur) cur = 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('ridememe-theme', next); } catch (e) {}
    });
  }
  // "NEW" badge: stories published in the last FRESH_HOURS, or newer than the
  // reader's last visit. First-ever visit still marks age-fresh stories (unlike
  // the old visit-only rule). Persist the visit baseline on pagehide / tab hide
  // — not on every paint — so a same-session refresh or SW soft-reload does not
  // wipe the badges immediately.
  try {
    var VKEY = 'ridememe_lastvisit';
    var FRESH_HOURS = 12;
    var nowSec = Math.floor(Date.now() / 1000);
    var prev = parseInt(localStorage.getItem(VKEY) || '0', 10);
    var ageFloor = nowSec - FRESH_HOURS * 3600;
    document.querySelectorAll('.item[data-ts]').forEach(function(el) {
      var ts = parseInt(el.getAttribute('data-ts'), 10);
      if (ts > ageFloor || (prev > 0 && ts > prev)) el.classList.add('fresh');
    });
    var persistVisit = function () {
      try { localStorage.setItem(VKEY, String(nowSec)); } catch (err) {}
    };
    window.addEventListener('pagehide', persistVisit);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') persistVisit();
    });
  } catch (e) {}

  // Content freshness. The SW update check below only ever sees sw.js, which the
  // hourly build never rewrites — so an installed PWA sat on stale feeds until a
  // real navigation happened to refetch the document. Compare the rendered build
  // stamp against the server's Last-Modified and either fix it or offer to.
  //
  // Which of the two depends on *when* we notice, and the split is the whole point:
  //   first paint — nothing to lose. Correct it silently.
  //   foreground  — the reader may be mid-scroll or mid-tap, so only offer, because
  //                 auto-reloading there costs them their place and can move a story
  //                 out from under a thumb.
  //
  // Both comparisons are between two server-rendered clocks (data-built and
  // Last-Modified), never the device's — a reader with a wrong phone clock is
  // unaffected.
  try {
    var stampEl = document.querySelector('.updated[data-built]');
    var built = stampEl ? parseInt(stampEl.getAttribute('data-built'), 10) : 0;
    if (built > 0) {
      var CHECK_GAP_MS = 5 * 60 * 1000;  // don't re-probe on every tab flick
      // NOT clock skew — these are two different events. data-built is when
      // aggregate.py rendered; Last-Modified is when Pages finished deploying,
      // one rsync + Pages build later. Measured 72s on 2026-07-26, and it varies.
      // At 60s this fired on a freshly loaded, current page: crying wolf, which
      // is the one failure that teaches you to ignore the pill.
      // 900s sits ~12x above the observed lag and well under the hourly build
      // interval, so a real new build (≈3600s newer) always clears it. That
      // margin is pinned by tests/test_pwa_refresh.py against build.yml's cron —
      // if the build ever runs more often than every 30 min, revisit this.
      var SKEW_S = 900;
      var lastCheck = 0;
      var pill = null;
      // Last-Modified moves on ANY Pages deploy, not only a new build. On
      // 2026-09-24 a custom-domain reset redeployed the same 04:00 build at 04:24,
      // so every load showed the pill and clicking it reloaded the same document —
      // the pill came straight back. Remember the build the reader refreshed FROM
      // and the deploy (Last-Modified) that prompted it; landing back on that same
      // build under that same deploy means the refresh has nothing newer to give.
      // Keyed on the deploy too, not the build alone: a reader who stays on that
      // page must still be offered the NEXT real build, which arrives as a new
      // Last-Modified while their data-built has not changed.
      var PILL_KEY = 'ridememe_pill_from';
      var showPill = function (lm) {
        if (pill) return;
        var from = String(built) + '|' + (lm || '');
        try { if (sessionStorage.getItem(PILL_KEY) === from) return; } catch (err) {}
        pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'freshpill';
        pill.textContent = 'New stories — refresh';
        pill.addEventListener('click', function () {
          try { sessionStorage.setItem(PILL_KEY, from); } catch (err) {}
          location.reload();
        });
        document.body.appendChild(pill);
      };
      var checkFresh = function (onStale) {
        var t = Date.now();
        if (t - lastCheck < CHECK_GAP_MS) return;
        lastCheck = t;
        fetch(location.href, { method: 'HEAD', cache: 'no-store' })
          .then(function (r) {
            var lm = r.headers.get('Last-Modified');
            if (!lm) return;
            var serverS = Math.floor(new Date(lm).getTime() / 1000);
            if (serverS - built > SKEW_S) (onStale || showPill)(lm);
          })
          .catch(function () {});  // offline or edge blocked: stay silent
      };
      // First paint is NOT proof the document is current — that assumption is what
      // left Android readers on old feeds. Reopening an installed PWA on Chrome
      // paints a document straight out of the HTTP disk cache (Pages sends
      // Cache-Control: max-age=600 with nothing forcing revalidation), and neither
      // trigger below fires: the page loads already visible, so no visibilitychange,
      // and a re-parsed document is not a bfcache restore. Measured with a real
      // Chromium in tests/test_pwa_refresh_client.py, which fails without this call.
      var RELOADED_KEY = 'ridememe_reloaded_from';
      var RELOADED_AT_KEY = 'ridememe_reloaded_at';
      var RELOAD_FLOOR_MS = 60 * 1000;
      var selfHeal = function (lm) {
        var tried = null;
        var at = 0;
        try {
          tried = sessionStorage.getItem(RELOADED_KEY);
          at = parseInt(sessionStorage.getItem(RELOADED_AT_KEY) || '0', 10);
        } catch (err) {}
        // We already reloaded away from this exact stamp and landed back on it, so
        // reloading again would loop forever. The pill is always safe; take it.
        if (tried === String(built)) { showPill(lm); return; }
        // Belt and braces, and not hypothetical: the check above is only a loop
        // guard while `built` is stable for a given deployed page. It is — but a
        // CI run on a slow box proved that keying on the stamp *alone* reloads
        // again the moment two loads disagree about it. Rate-limit regardless of
        // what the stamps say. Only ever a delta between two readings on this
        // device, so a wrong phone clock cannot mute it.
        if (at && Date.now() - at < RELOAD_FLOOR_MS) { showPill(lm); return; }
        // Scroll was restored, so the reader was mid-river when they left. Offer.
        if (window.scrollY > 0) { showPill(lm); return; }
        try {
          sessionStorage.setItem(RELOADED_KEY, String(built));
          sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
        } catch (err) {}
        location.reload();
      };
      checkFresh(selfHeal);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') checkFresh();
      });
      // Restored from bfcache (the installed-PWA resume path): no fetch happened.
      window.addEventListener('pageshow', function (e) {
        if (e.persisted) checkFresh();
      });
    }
  } catch (e) {}

  // PWA service worker — auto-update, zero user friction.
  // When a new SW activates (chrome changes, cache strategy bumps), the page
  // reloads once. We also call registration.update() on open / foreground so
  // an installed mobile PWA picks up changes without clear-site-data steps.
  if ('serviceWorker' in navigator) {
    var swRefreshing = false;
    var softReload = function () {
      if (swRefreshing) return;
      swRefreshing = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', softReload);
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'RM_SW_UPDATED') softReload();
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      var poke = function () { try { reg.update(); } catch (err) {} };
      poke();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') poke();
      });
      // Same cadence as the hourly rebuild — catch a new SW if the PWA stays open.
      setInterval(poke, 60 * 60 * 1000);
    }).catch(function () {});
  }
})();
