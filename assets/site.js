(function () {
  'use strict';
  var EMAIL = 'aomeios.support@gmail.com';
  var LANG_KEY = 'cuewheel_site_lang';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WHEEL_COLORS = ['#ffce4e', '#ffa244', '#ff724c', '#ff6080', '#ec4698', '#ac52e8', '#508ef7', '#22b898'];
  var FALLBACK_MEMBERS = [
    { id: '1', name: 'Maya', group: 'Team Coral' },
    { id: '2', name: 'Leo', group: 'Team Gold' },
    { id: '3', name: 'Aria', group: 'Team Mint' },
    { id: '4', name: 'Noah', group: 'Team Sky' },
    { id: '5', name: 'Iris', group: 'Team Rose' },
    { id: '6', name: 'Owen', group: 'Team Grape' },
    { id: '7', name: 'Zoe', group: 'Team Peach' },
    { id: '8', name: 'Kai', group: 'Team Berry' }
  ];
  var DEFAULT_STRINGS = {
    ready: 'Ready. Press CUE!',
    locked: 'Locked before spin. Verify offline any time.',
    win: 'Winner',
    selfSafe: '0% self-draw derangement',
    pick: 'Tap a member chip to trace the neon track',
    allRevealed: 'All {n} tracks revealed',
    noCandidates: 'No eligible participants',
    roundDone: 'Round complete. Press Reset Round.',
    roundCount: '{k} / {n} drawn',
    emptySeat: 'Open seat',
    teacherView: 'Teacher Podium View',
    studentView: 'Student View (facing blackboard)',
    ladderNeed: 'Need at least 2 active members',
    drumDone: 'All prizes revealed. Press Reset.'
  };
  var state = {
    data: null, strings: {}, members: [], absent: {}, drawn: {}, noRepeat: false,
    speed: 2800, tab: 'wheel', spinning: false, wheelRotation: 0, wheelAnimId: 0,
    wheelFinish: null, wheelPool: [], ladderMembers: [], ladderPerm: [],
    ladderPaths: [], ladderTopNodes: [], ladderBottomNodes: [], ladderAllRevealed: false,
    ladderSelected: '', seatingRows: 3, seatingCols: 4, seatingSeats: [],
    seatingCanonical: '', seatingHash: '', seatingFlipped: false,
    drumDrawn: {}, drumPrizeIdx: 0, drumBusy: false
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function on(el, ev, fn) { if (el) { el.addEventListener(ev, fn); } }
  function setText(id, text) { var el = document.getElementById(id); if (el) { el.textContent = text; } }
  function t(key) {
    var s = state.strings && state.strings[key];
    return (typeof s === 'string' && s) ? s : (DEFAULT_STRINGS[key] || key);
  }
  function pctEncode(str) {
    return encodeURIComponent(String(str)).replace(/[!'()*]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }
  function toHex(buf) {
    var b = new Uint8Array(buf), s = '', i;
    for (i = 0; i < b.length; i++) { s += (b[i] < 16 ? '0' : '') + b[i].toString(16); }
    return s;
  }
  function randomSeedHex() {
    var a = new Uint8Array(32);
    window.crypto.getRandomValues(a);
    return toHex(a.buffer);
  }
  function secureRandomInt(n) {
    if (n <= 1) { return 0; }
    var limit = Math.floor(4294967296 / n) * n;
    var arr = new Uint32Array(1);
    while (true) {
      window.crypto.getRandomValues(arr);
      if (arr[0] < limit) { return arr[0] % n; }
    }
  }
  function sha256Hex(text) {
    var data = new TextEncoder().encode(text);
    return window.crypto.subtle.digest('SHA-256', data).then(function (buf) { return toHex(buf); });
  }
  function b64url(text) {
    var bytes = new TextEncoder().encode(text), bin = '', i;
    for (i = 0; i < bytes.length; i++) { bin += String.fromCharCode(bytes[i]); }
    return window.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function clipName(name, max) {
    var s = String(name || '');
    return s.length > max ? s.slice(0, max - 1) + '\u2026' : s;
  }
  function showToast(msg) {
    if (!msg) { return; }
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function getStoredLang() {
    try { return window.localStorage.getItem(LANG_KEY); } catch (e) { return null; }
  }
  function setStoredLang(lang) {
    try { window.localStorage.setItem(LANG_KEY, lang); } catch (e) { /* ignore */ }
  }
  function initLang() {
    $$('[data-set-lang]').forEach(function (el) {
      on(el, 'click', function () { setStoredLang(el.getAttribute('data-set-lang')); });
    });
    var body = document.body;
    if (!body || body.getAttribute('data-root-gateway') !== 'true') { return; }
    if (body.getAttribute('data-gateway-home') !== 'true') { return; }
    var params = new URLSearchParams(window.location.search);
    if (params.get('stay') === '1') { return; }
    var saved = getStoredLang();
    if (saved === 'zh') { window.location.replace('./zh/index.html'); return; }
    if (saved === 'ja') { window.location.replace('./ja/index.html'); return; }
    if (saved === 'en') { return; }
    var nav = String(navigator.language || navigator.userLanguage || '').toLowerCase();
    if (nav.indexOf('zh') === 0) {
      setStoredLang('zh');
      window.location.replace('./zh/index.html');
    } else if (nav.indexOf('ja') === 0) {
      setStoredLang('ja');
      window.location.replace('./ja/index.html');
    } else if (nav.indexOf('en') === 0) {
      setStoredLang('en');
    }
  }

  function initCopyEmail() {
    $$('[data-copy-email]').forEach(function (btn) {
      on(btn, 'click', function (ev) {
        ev.preventDefault();
        copyText(EMAIL).then(function () {
          showToast(btn.getAttribute('data-toast') || ('Copied: ' + EMAIL));
        });
      });
    });
  }

  function initMailto() {
    $$('[data-diagnostic-mail]').forEach(function (link) {
      var subj = link.getAttribute('data-subject') || 'CueWheel Support Diagnostic';
      var body = link.getAttribute('data-body') || '';
      body = (body ? body + '\n\n' : '') + 'Support: ' + EMAIL + '\nApp: CueWheel\nPlatform: iOS';
      link.setAttribute('href', 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body));
    });
  }

  function initFaq() {
    var input = document.getElementById('faq-search');
    if (!input) { return; }
    var items = $$('.faq-item');
    var empty = $('.faq-empty');
    function apply() {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      items.forEach(function (item) {
        var hit = !q || item.textContent.toLowerCase().indexOf(q) >= 0;
        item.hidden = !hit;
        if (hit) { shown++; }
      });
      if (empty) { empty.hidden = shown !== 0; }
    }
    on(input, 'input', apply);
    apply();
  }

  function initModal() {
    var modal = document.getElementById('android-modal');
    if (!modal) { return; }
    function open(ev) {
      if (ev) { ev.preventDefault(); }
      modal.hidden = false;
      document.body.classList.add('modal-open');
    }
    function close() {
      modal.hidden = true;
      document.body.classList.remove('modal-open');
    }
    $$('[data-open-android-modal]').forEach(function (btn) { on(btn, 'click', open); });
    $$('[data-close-modal]', modal).forEach(function (btn) { on(btn, 'click', close); });
    on(modal, 'click', function (ev) { if (ev.target === modal) { close(); } });
    on(document, 'keydown', function (ev) { if (ev.key === 'Escape' && !modal.hidden) { close(); } });
  }

  function initReveal() {
    var els = $$('[data-reveal]');
    if (!els.length) { return; }
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });
    els.forEach(function (el) { io.observe(el); });
  }

  function svgNode(tag, attrs, text) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    }
    if (text !== undefined && text !== null) { el.textContent = text; }
    return el;
  }
  function readPlaygroundData() {
    var el = document.getElementById('playground-data');
    if (!el) { return {}; }
    try { return JSON.parse(el.textContent) || {}; } catch (e) { return {}; }
  }
  function activeMembers() {
    return state.members.filter(function (m) { return !state.absent[m.id]; });
  }
  function eligibleWheel() {
    var active = activeMembers();
    if (!state.noRepeat) { return active.slice(); }
    return active.filter(function (m) { return !state.drawn[m.id]; });
  }
  function updateSpinButtons(spinning) {
    var spin = document.getElementById('spinBtn');
    var skip = document.getElementById('skipSpin');
    if (spin) { spin.disabled = !!spinning; }
    if (skip) { skip.disabled = !spinning; }
  }
  function setShaEl(el, hash) {
    if (!el) { return; }
    el.textContent = 'SHA-256: ' + hash.slice(0, 8);
    el.setAttribute('title', hash);
    el.setAttribute('data-sha256', hash);
    el.classList.add('ok');
  }
  function setStatus(msg) { setText('wheelStatus', msg); }
  function renderWheelChips() {
    var box = document.getElementById('wheelChips');
    if (!box) { return; }
    while (box.firstChild) { box.removeChild(box.firstChild); }
    state.members.forEach(function (m) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'member-chip';
      btn.setAttribute('data-member-id', m.id);
      var isAbsent = !!state.absent[m.id];
      btn.classList.toggle('absent', isAbsent);
      btn.setAttribute('aria-pressed', isAbsent ? 'false' : 'true');
      if (state.noRepeat && state.drawn[m.id]) { btn.classList.add('drawn'); }
      btn.textContent = m.name;
      on(btn, 'click', function () {
        if (state.spinning && state.wheelFinish) { state.wheelFinish(); }
        if (state.absent[m.id]) { delete state.absent[m.id]; } else { state.absent[m.id] = true; }
        onRosterChanged();
      });
      box.appendChild(btn);
    });
  }
  function renderLadderChips() {
    var box = document.getElementById('ladderChips');
    if (!box) { return; }
    while (box.firstChild) { box.removeChild(box.firstChild); }
    activeMembers().forEach(function (m) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'member-chip';
      btn.setAttribute('data-member-id', m.id);
      if (state.ladderSelected === m.id) { btn.classList.add('selected'); }
      btn.textContent = m.name;
      on(btn, 'click', function () { selectLadder(m.id); });
      box.appendChild(btn);
    });
  }
  function onRosterChanged() {
    buildLadder();
    renderWheel();
    renderWheelChips();
    updateRoundCount();
  }
  function applyWheelRotation(deg) {
    var rotor = document.getElementById('wheelRotor');
    if (rotor) { rotor.setAttribute('transform', 'rotate(' + deg.toFixed(2) + ' 180 180)'); }
  }
  function renderWheel() {
    var svg = document.getElementById('wheelSvg');
    if (!svg) { return; }
    while (svg.firstChild) { svg.removeChild(svg.firstChild); }
    svg.setAttribute('viewBox', '0 0 360 360');
    svg.appendChild(svgNode('circle', { cx: 180, cy: 180, r: 164, fill: '#fffaf5', stroke: 'rgba(249,115,22,0.18)', 'stroke-width': 2.5 }));
    svg.appendChild(svgNode('circle', { cx: 180, cy: 180, r: 151, fill: 'none', stroke: '#f5b83a', 'stroke-width': 2.4, opacity: 0.6 }));
    var rotor = svgNode('g', { id: 'wheelRotor', transform: 'rotate(' + state.wheelRotation.toFixed(2) + ' 180 180)' });
    var pool = eligibleWheel();
    state.wheelPool = pool;
    var n = pool.length;
    var cx = 180, cy = 180, stepDeg = n ? 360 / n : 360;
    var i;
    for (i = 0; i < n; i++) {
      var a0 = i * stepDeg * Math.PI / 180;
      var a1 = (i + 1) * stepDeg * Math.PI / 180;
      var am = (a0 + a1) / 2;
      var x0 = cx + 50 * Math.cos(a0), y0 = cy + 50 * Math.sin(a0);
      var x1 = cx + 128 * Math.cos(a0), y1 = cy + 128 * Math.sin(a0);
      var xm = cx + 143 * Math.cos(am), ym = cy + 143 * Math.sin(am);
      var x2 = cx + 128 * Math.cos(a1), y2 = cy + 128 * Math.sin(a1);
      var x3 = cx + 50 * Math.cos(a1), y3 = cy + 50 * Math.sin(a1);
      var d = 'M ' + x0.toFixed(2) + ' ' + y0.toFixed(2) +
        ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
        ' Q ' + xm.toFixed(2) + ' ' + ym.toFixed(2) + ' ' + x2.toFixed(2) + ' ' + y2.toFixed(2) +
        ' L ' + x3.toFixed(2) + ' ' + y3.toFixed(2) +
        ' A 50 50 0 0 0 ' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' Z';
      var sec = svgNode('path', { d: d, fill: WHEEL_COLORS[i % 8], stroke: '#fffaf5', 'stroke-width': 2.6, 'stroke-linejoin': 'round' });
      rotor.appendChild(sec);
      var lx = cx + 90 * Math.cos(am), ly = cy + 90 * Math.sin(am);
      var fs = n > 10 ? 8 : (n > 8 ? 9.5 : 11);
      rotor.appendChild(svgNode('text', { x: lx.toFixed(1), y: ly.toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': fs, class: 'wheel-label' }, clipName(pool[i].name, 6)));
    }
    svg.appendChild(rotor);
    svg.appendChild(svgNode('circle', { cx: cx, cy: cy, r: 49, fill: '#fffaf5', stroke: '#f59e0b', 'stroke-width': 3 }));
    var ca0 = 34 * Math.PI / 180, ca1 = 326 * Math.PI / 180;
    var c1x = cx + 30 * Math.cos(ca0), c1y = cy + 30 * Math.sin(ca0);
    var c2x = cx + 30 * Math.cos(ca1), c2y = cy + 30 * Math.sin(ca1);
    svg.appendChild(svgNode('path', { d: 'M ' + c1x.toFixed(2) + ' ' + c1y.toFixed(2) + ' A 30 30 0 1 1 ' + c2x.toFixed(2) + ' ' + c2y.toFixed(2), fill: 'none', stroke: '#182860', 'stroke-width': 11, 'stroke-linecap': 'round' }));
    svg.appendChild(svgNode('polygon', { points: '172,166 172,194 195,180', fill: '#f59e0b', stroke: '#ffffff', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
    svg.appendChild(svgNode('path', { d: 'M 180 49 C 166 33 169 11 180 7 C 191 11 194 33 180 49 Z', fill: '#ff724c', stroke: '#fffaf5', 'stroke-width': 4, 'stroke-linejoin': 'round' }));
    svg.appendChild(svgNode('circle', { cx: 180, cy: 20, r: 4, fill: '#ffce4e' }));
  }
  function updateRoundCount() {
    var el = document.getElementById('wheelRoundCount');
    if (!el) { return; }
    var active = activeMembers();
    var k = active.filter(function (m) { return !!state.drawn[m.id]; }).length;
    el.textContent = t('roundCount').replace('{k}', String(k)).replace('{n}', String(active.length));
  }
  function renderWheelResult(winner, pool, hash) {
    var res = document.getElementById('wheelResult');
    if (res) {
      var pct = pool.length ? (100 / pool.length).toFixed(1) : '0.0';
      res.textContent = t('win') + ': ' + winner.name + ' (' + pct + '%)';
    }
    setShaEl(document.getElementById('wheelSha'), hash);
  }
  async function cueWheel() {
    if (state.spinning) { return; }
    var active = activeMembers();
    var pool = eligibleWheel();
    if (!pool.length) {
      setStatus(active.length ? t('roundDone') : t('noCandidates'));
      return;
    }
    state.spinning = true;
    updateSpinButtons(true);
    var seed, winnerIdx, hash, payload, winner;
    try {
      seed = randomSeedHex();
      winnerIdx = secureRandomInt(pool.length);
      winner = pool[winnerIdx];
      var ts = new Date().toISOString();
      var prize = (state.data && state.data.prize) || 'Headline Prize';
      var rosterStr = pool.map(function (m) {
        return 'u' + m.id + ':' + pctEncode(m.name) + ':1';
      }).join(',');
      payload = 'CW1|' + ts + '|WHEEL|' + pctEncode(prize) + '|' + rosterStr + '|' + seed;
      hash = await sha256Hex(payload);
    } catch (err) {
      state.spinning = false;
      updateSpinButtons(false);
      setStatus('WebCrypto unavailable');
      return;
    }
    setShaEl(document.getElementById('wheelSha'), hash);
    setText('wheelSeed', 'Seed: ' + seed);
    var link = document.getElementById('wheelVerifyLink');
    if (link) {
      var base = pgEl.getAttribute('data-verify-href') || '../verify.html';
      link.setAttribute('href', base + '#' + b64url(payload));
      link.classList.add('ready');
    }
    setStatus(t('locked'));
    var n = pool.length;
    var stepDeg = 360 / n;
    var mid = winnerIdx * stepDeg + stepDeg / 2;
    var desired = ((270 - mid) % 360 + 360) % 360;
    var cur = ((state.wheelRotation % 360) + 360) % 360;
    var delta = ((desired - cur) % 360 + 360) % 360;
    var turns = state.speed >= 5000 ? 7 : (state.speed >= 2000 ? 5 : 3);
    var startRot = state.wheelRotation;
    var total = turns * 360 + delta;
    var duration = state.speed;
    var startedAt = performance.now();
    var finished = false;
    var finish = function () {
      if (finished) { return; }
      finished = true;
      if (state.wheelAnimId) { cancelAnimationFrame(state.wheelAnimId); state.wheelAnimId = 0; }
      state.spinning = false;
      state.wheelRotation = startRot + total;
      applyWheelRotation(state.wheelRotation);
      if (state.noRepeat) { state.drawn[winner.id] = true; }
      state.wheelFinish = null;
      updateSpinButtons(false);
      renderWheelResult(winner, pool, hash);
      renderWheel();
      renderWheelChips();
      updateRoundCount();
      if (state.noRepeat && activeMembers().every(function (m) { return !!state.drawn[m.id]; })) {
        setStatus(t('roundDone'));
      }
    };
    state.wheelFinish = finish;
    var tick = function (now) {
      if (finished) { return; }
      var p = Math.min(1, (now - startedAt) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      state.wheelRotation = startRot + total * eased;
      applyWheelRotation(state.wheelRotation);
      if (p < 1) {
        state.wheelAnimId = requestAnimationFrame(tick);
      } else {
        finish();
      }
    };
    state.wheelAnimId = requestAnimationFrame(tick);
  }
  function resetWheelRound() {
    if (state.spinning && state.wheelFinish) { state.wheelFinish(); }
    state.drawn = {};
    state.wheelRotation = 0;
    var res = document.getElementById('wheelResult');
    if (res) { res.textContent = t('ready'); }
    var sha = document.getElementById('wheelSha');
    if (sha) {
      sha.textContent = 'SHA-256: ---';
      sha.removeAttribute('title');
      sha.removeAttribute('data-sha256');
      sha.classList.remove('ok');
    }
    setText('wheelSeed', '');
    var link = document.getElementById('wheelVerifyLink');
    if (link) {
      link.setAttribute('href', pgEl.getAttribute('data-verify-href') || '../verify.html');
      link.classList.remove('ready');
    }
    setStatus(t('ready'));
    renderWheel();
    renderWheelChips();
    updateRoundCount();
  }

  function uniformDerangement(n) {
    if (n <= 0) { return []; }
    if (n === 1) { return [0]; }
    while (true) {
      var perm = [], i, j, k, tmp, ok = true;
      for (i = 0; i < n; i++) { perm.push(i); }
      for (j = n - 1; j > 0; j--) {
        k = secureRandomInt(j + 1);
        tmp = perm[j];
        perm[j] = perm[k];
        perm[k] = tmp;
      }
      for (i = 0; i < n; i++) { if (perm[i] === i) { ok = false; break; } }
      if (ok) { return perm; }
    }
  }
  function ladderSwaps(perm) {
    var n = perm.length, target = new Array(n), arr = [], swaps = [], i;
    for (i = 0; i < n; i++) { target[perm[i]] = i; arr.push(i); }
    for (var pos = 0; pos < n; pos++) {
      if (arr[pos] === target[pos]) { continue; }
      var idx = arr.indexOf(target[pos]);
      while (idx > pos) {
        var tmp = arr[idx - 1];
        arr[idx - 1] = arr[idx];
        arr[idx] = tmp;
        swaps.push(idx - 1);
        idx--;
      }
    }
    return swaps;
  }
  function buildLadder() {
    var active = activeMembers();
    state.ladderMembers = active;
    state.ladderSelected = '';
    state.ladderAllRevealed = false;
    state.ladderPerm = uniformDerangement(active.length);
    renderLadderSvg();
    renderLadderChips();
    var msg = active.length < 2 ? t('ladderNeed') : t('pick');
    setText('ladderResult', msg);
    setText('ladderStatus', msg);
  }
  function renderLadderSvg() {
    var svg = document.getElementById('ladderSvg');
    if (!svg) { return; }
    while (svg.firstChild) { svg.removeChild(svg.firstChild); }
    state.ladderPaths = [];
    state.ladderTopNodes = [];
    state.ladderBottomNodes = [];
    var members = state.ladderMembers;
    var n = members.length;
    if (!n) {
      svg.setAttribute('viewBox', '0 0 560 160');
      svg.appendChild(svgNode('text', { x: 280, y: 86, 'text-anchor': 'middle', class: 'ladder-label' }, t('noCandidates')));
      return;
    }
    var perm = state.ladderPerm;
    var swaps = ladderSwaps(perm);
    var width = 560, xMargin = 64;
    var xs = [], i;
    for (i = 0; i < n; i++) {
      xs.push(n === 1 ? width / 2 : xMargin + i * (width - 2 * xMargin) / (n - 1));
    }
    var yTop = 62;
    var rows = swaps.length;
    var span = Math.max(240, (rows + 1) * 18);
    var yBottom = yTop + span;
    var height = yBottom + 66;
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    var defs = svgNode('defs');
    var grad = svgNode('linearGradient', { id: 'ladderGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    grad.appendChild(svgNode('stop', { offset: '0%', 'stop-color': '#ff724c' }));
    grad.appendChild(svgNode('stop', { offset: '50%', 'stop-color': '#ffce4e' }));
    grad.appendChild(svgNode('stop', { offset: '100%', 'stop-color': '#ec4698' }));
    defs.appendChild(grad);
    svg.appendChild(defs);
    svg.appendChild(svgNode('rect', { x: 8, y: 8, width: width - 16, height: height - 16, rx: 22, fill: '#fffaf5', stroke: 'rgba(249,115,22,0.16)' }));
    for (i = 0; i < n; i++) {
      svg.appendChild(svgNode('line', { x1: xs[i].toFixed(1), y1: yTop, x2: xs[i].toFixed(1), y2: yBottom, stroke: '#f3c9b4', 'stroke-width': 3, 'stroke-linecap': 'round' }));
    }
    var rowYs = [];
    for (var r = 0; r < rows; r++) {
      var ry = yTop + (r + 1) * span / (rows + 1);
      rowYs.push(ry);
      var rc = swaps[r];
      svg.appendChild(svgNode('line', { x1: xs[rc].toFixed(1), y1: ry.toFixed(1), x2: xs[rc + 1].toFixed(1), y2: ry.toFixed(1), stroke: '#eeb196', 'stroke-width': 4.5, 'stroke-linecap': 'round' }));
    }
    for (i = 0; i < n; i++) {
      var col = i;
      var d = 'M ' + xs[col].toFixed(1) + ' ' + yTop;
      for (var r2 = 0; r2 < rows; r2++) {
        var c2 = swaps[r2];
        var yy = rowYs[r2];
        if (col === c2) {
          d += ' L ' + xs[col].toFixed(1) + ' ' + yy.toFixed(1) + ' L ' + xs[col + 1].toFixed(1) + ' ' + yy.toFixed(1);
          col = col + 1;
        } else if (col === c2 + 1) {
          d += ' L ' + xs[col].toFixed(1) + ' ' + yy.toFixed(1) + ' L ' + xs[col - 1].toFixed(1) + ' ' + yy.toFixed(1);
          col = col - 1;
        }
      }
      d += ' L ' + xs[col].toFixed(1) + ' ' + yBottom;
      var path = svgNode('path', { d: d, class: 'ladder-path', 'data-from': i, 'data-to': perm[i] });
      svg.appendChild(path);
      state.ladderPaths.push(path);
    }
    var pillW = n === 1 ? 116 : Math.max(44, Math.min(72, (width - 2 * xMargin) / (n - 1) - 6));
    for (i = 0; i < n; i++) {
      var topG = svgNode('g', { class: 'ladder-node ladder-top-node', 'data-index': i });
      topG.appendChild(svgNode('rect', { x: xs[i] - pillW / 2, y: 12, width: pillW, height: 38, rx: 13, fill: '#ffffff', stroke: 'rgba(249,115,22,0.28)', 'stroke-width': 1.4 }));
      topG.appendChild(svgNode('text', { x: xs[i], y: 36, 'text-anchor': 'middle', class: 'ladder-label' }, clipName(members[i].name, 5)));
      topG.style.cursor = 'pointer';
      (function (mid) { on(topG, 'click', function () { selectLadder(mid); }); })(members[i].id);
      svg.appendChild(topG);
      state.ladderTopNodes.push(topG);
      var botG = svgNode('g', { class: 'ladder-node ladder-bottom-node', 'data-index': i });
      botG.appendChild(svgNode('rect', { x: xs[i] - pillW / 2, y: yBottom + 12, width: pillW, height: 38, rx: 13, fill: '#fff3eb', stroke: 'rgba(249,115,22,0.28)', 'stroke-width': 1.4 }));
      botG.appendChild(svgNode('text', { x: xs[i], y: yBottom + 36, 'text-anchor': 'middle', class: 'ladder-label ladder-end-label' }, clipName(members[i].name, 5)));
      svg.appendChild(botG);
      state.ladderBottomNodes.push(botG);
    }
  }
  function selectLadder(id) {
    var idx = -1, i;
    for (i = 0; i < state.ladderMembers.length; i++) {
      if (state.ladderMembers[i].id === id) { idx = i; break; }
    }
    if (idx < 0) { return; }
    state.ladderSelected = id;
    var perm = state.ladderPerm;
    state.ladderPaths.forEach(function (p, k) {
      p.classList.toggle('active', k === idx);
      if (state.ladderAllRevealed) { p.classList.add('revealed'); }
    });
    state.ladderTopNodes.forEach(function (g, k) { g.classList.toggle('highlight', k === idx); });
    state.ladderBottomNodes.forEach(function (g, k) { g.classList.toggle('highlight', k === perm[idx]); });
    var from = state.ladderMembers[idx], to = state.ladderMembers[perm[idx]];
    setText('ladderResult', from.name + ' \u2192 ' + to.name + ' \u00b7 ' + t('selfSafe'));
    setText('ladderStatus', t('selfSafe'));
    renderLadderChips();
  }
  function revealAllLadder() {
    if (state.ladderMembers.length < 2) { return; }
    state.ladderAllRevealed = true;
    state.ladderSelected = '';
    state.ladderPaths.forEach(function (p) { p.classList.remove('active'); p.classList.add('revealed'); });
    state.ladderTopNodes.forEach(function (g) { g.classList.add('highlight'); });
    state.ladderBottomNodes.forEach(function (g) { g.classList.add('highlight'); });
    var parts = [], i;
    for (i = 0; i < state.ladderMembers.length; i++) {
      parts.push(state.ladderMembers[i].name + ' \u2192 ' + state.ladderMembers[state.ladderPerm[i]].name);
    }
    setText('ladderResult', t('allRevealed').replace('{n}', String(state.ladderMembers.length)) + ': ' + parts.join(' | '));
    renderLadderChips();
  }

  function canonicalSeating(rows, cols, seats) {
    var parts = [], i;
    for (i = 0; i < seats.length; i++) {
      var m = seats[i];
      if (m) { parts.push(i + ':u' + m.id + ':' + pctEncode(m.name) + ':' + pctEncode(m.group || '')); }
    }
    return 'SEATING_V1|' + rows + 'x' + cols + '|' + parts.join('|');
  }
  function renderSeating() {
    var grid = document.getElementById('seatingGrid');
    if (!grid) { return; }
    while (grid.firstChild) { grid.removeChild(grid.firstChild); }
    var rows = state.seatingRows, cols = state.seatingCols, seats = state.seatingSeats;
    var flipped = state.seatingFlipped;
    for (var vr = 0; vr < rows; vr++) {
      var rowEl = document.createElement('div');
      rowEl.className = 'seat-row';
      for (var desk = 0; desk < cols / 2; desk++) {
        var deskEl = document.createElement('div');
        deskEl.className = 'double-desk';
        for (var k = 0; k < 2; k++) {
          var vc = desk * 2 + k;
          var sr = flipped ? (rows - 1 - vr) : vr;
          var sc = flipped ? (cols - 1 - vc) : vc;
          var idx = sr * cols + sc;
          var m = seats[idx];
          var card = document.createElement('div');
          card.className = 'seat-card' + (m ? '' : ' empty');
          card.setAttribute('data-seat-index', String(idx));
          card.setAttribute('data-row', String(sr));
          card.setAttribute('data-col', String(sc));
          if (m) { card.setAttribute('data-member-id', m.id); }
          var no = document.createElement('span');
          no.className = 'seat-no';
          no.textContent = m ? ('#' + m.id) : '#-';
          var nm = document.createElement('span');
          nm.className = 'seat-name';
          nm.textContent = m ? m.name : t('emptySeat');
          var grp = document.createElement('span');
          grp.className = 'seat-group';
          grp.textContent = m ? (m.group || '') : '\u00b7';
          card.appendChild(no);
          card.appendChild(nm);
          card.appendChild(grp);
          deskEl.appendChild(card);
        }
        rowEl.appendChild(deskEl);
      }
      grid.appendChild(rowEl);
    }
    var vl = document.getElementById('seatingViewLabel');
    if (vl) { vl.textContent = flipped ? t('studentView') : t('teacherView'); }
    var ori = document.getElementById('seatingOrientation');
    if (ori) { ori.textContent = (flipped ? '180\u00b0' : '0\u00b0') + ' \u00b7 SHA-256'; }
    var sha = document.getElementById('seatingSha');
    if (sha && state.seatingHash) {
      sha.textContent = 'SHA-256: ' + state.seatingHash.slice(0, 16);
      sha.setAttribute('title', state.seatingHash);
      sha.setAttribute('data-sha256', state.seatingHash);
      sha.classList.add('ok');
    }
  }
  async function shuffleSeating() {
    var rows = Number((state.data && state.data.rows) || 3);
    var cols = Number((state.data && state.data.cols) || 4);
    if (!(rows > 0 && cols > 0)) { rows = 3; cols = 4; }
    var seats = new Array(rows * cols), i;
    for (i = 0; i < seats.length; i++) { seats[i] = null; }
    var indices = [];
    for (i = 0; i < seats.length; i++) { indices.push(i); }
    for (var j = indices.length - 1; j > 0; j--) {
      var k = secureRandomInt(j + 1);
      var tmp = indices[j];
      indices[j] = indices[k];
      indices[k] = tmp;
    }
    var members = state.members;
    for (i = 0; i < members.length && i < indices.length; i++) { seats[indices[i]] = members[i]; }
    state.seatingRows = rows;
    state.seatingCols = cols;
    state.seatingSeats = seats;
    state.seatingCanonical = canonicalSeating(rows, cols, seats);
    state.seatingHash = await sha256Hex(state.seatingCanonical);
    state.seatingFlipped = false;
    renderSeating();
    var fb = document.getElementById('flipSeating');
    if (fb) { fb.setAttribute('aria-pressed', 'false'); }
  }
  function flipSeating() {
    if (!state.seatingSeats.length) { return; }
    state.seatingFlipped = !state.seatingFlipped;
    renderSeating();
    var grid = document.getElementById('seatingGrid');
    if (grid) {
      grid.classList.remove('flip-anim');
      void grid.offsetWidth;
      grid.classList.add('flip-anim');
    }
    var fb = document.getElementById('flipSeating');
    if (fb) { fb.setAttribute('aria-pressed', state.seatingFlipped ? 'true' : 'false'); }
    if (state.seatingCanonical) {
      sha256Hex(state.seatingCanonical).then(function (h) {
        if (h !== state.seatingHash) {
          state.seatingHash = h;
          renderSeating();
        }
      });
    }
  }

  function renderDrumSvg() {
    var svg = document.getElementById('drumSvg');
    if (!svg) { return; }
    while (svg.firstChild) { svg.removeChild(svg.firstChild); }
    svg.setAttribute('viewBox', '0 0 360 304');
    var defs = svgNode('defs');
    var grad = svgNode('radialGradient', { id: 'drumGlow', cx: '50%', cy: '42%', r: '62%' });
    grad.appendChild(svgNode('stop', { offset: '0%', 'stop-color': '#2b3f8c' }));
    grad.appendChild(svgNode('stop', { offset: '100%', 'stop-color': '#182860' }));
    defs.appendChild(grad);
    svg.appendChild(defs);
    svg.appendChild(svgNode('circle', { cx: 180, cy: 152, r: 126, fill: 'url(#drumGlow)', stroke: '#f5b83a', 'stroke-width': 8 }));
    svg.appendChild(svgNode('circle', { cx: 180, cy: 152, r: 101, fill: 'none', stroke: 'rgba(255,206,78,0.42)', 'stroke-width': 3 }));
    var colors = ['#ffce4e', '#ffa244', '#ff724c', '#ff6080', '#ec4698', '#ac52e8', '#508ef7', '#22b898', '#ffffff'];
    for (var i = 0; i < 9; i++) {
      var ang = (i * 40 + 12) * Math.PI / 180;
      var rad = (i % 3 === 0) ? 34 : (i % 3 === 1 ? 62 : 84);
      svg.appendChild(svgNode('circle', {
        cx: (180 + Math.cos(ang) * rad).toFixed(1),
        cy: (152 + Math.sin(ang) * rad).toFixed(1),
        r: (i % 2 ? 15 : 18),
        fill: colors[i % colors.length],
        stroke: '#ffffff',
        'stroke-width': 2
      }));
    }
  }
  async function cueDrum() {
    if (state.drumBusy) { return; }
    var active = activeMembers();
    if (!active.length) {
      setText('drumResult', t('noCandidates'));
      return;
    }
    var prizes = (state.data && state.data.prizes && state.data.prizes.length) ? state.data.prizes : ['Grand Prize'];
    if (state.drumPrizeIdx >= prizes.length) {
      state.drumPrizeIdx = 0;
      state.drumDrawn = {};
      setText('drumResult', t('drumDone'));
      return;
    }
    var pool = active.filter(function (m) { return !state.drumDrawn[m.id]; });
    if (!pool.length) {
      state.drumDrawn = {};
      pool = active.slice();
    }
    state.drumBusy = true;
    try {
      var prize = prizes[state.drumPrizeIdx];
      var seed = randomSeedHex();
      var winner = pool[secureRandomInt(pool.length)];
      var ts = new Date().toISOString();
      var roster = pool.map(function (m) {
        return 'u' + m.id + ':' + pctEncode(m.name) + ':1';
      }).join(',');
      var payload = 'CW1|' + ts + '|DRUM|' + pctEncode(prize) + '|' + roster + '|' + seed;
      var hash = await sha256Hex(payload);
      setShaEl(document.getElementById('drumSha'), hash);
      setText('drumResult', prize + ': ' + winner.name);
      state.drumDrawn[winner.id] = true;
      state.drumPrizeIdx += 1;
      setText('drumProgress', String(state.drumPrizeIdx) + ' / ' + String(prizes.length));
    } finally {
      state.drumBusy = false;
    }
  }
  function resetDrum() {
    state.drumDrawn = {};
    state.drumPrizeIdx = 0;
    var prizes = (state.data && state.data.prizes && state.data.prizes.length) ? state.data.prizes : [];
    setText('drumProgress', '0 / ' + String(prizes.length || 1));
    setText('drumResult', t('ready'));
    var sha = document.getElementById('drumSha');
    if (sha) {
      sha.textContent = 'SHA-256: ---';
      sha.removeAttribute('title');
      sha.removeAttribute('data-sha256');
      sha.classList.remove('ok');
    }
  }

  var pgEl = null;
  function setTab(tab) {
    if (state.spinning && state.wheelFinish) { state.wheelFinish(); }
    state.tab = tab;
    $$('.pg-tab').forEach(function (b) {
      var active = b.getAttribute('data-pg-tab') === tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $$('.pg-panel').forEach(function (p) { p.hidden = p.getAttribute('data-pg-panel') !== tab; });
    $$('.pg-ctrl').forEach(function (c) { c.hidden = c.getAttribute('data-pg-ctrl') !== tab; });
  }
  function initPlayground() {
    var pg = document.getElementById('playground');
    if (!pg) { return; }
    pgEl = pg;
    state.data = readPlaygroundData();
    state.strings = state.data.strings || {};
    if (Array.isArray(state.data.members) && state.data.members.length) {
      state.members = state.data.members.map(function (m, idx) {
        return {
          id: String(m.id || (idx + 1)),
          name: String(m.name || ('P' + (idx + 1))),
          group: String(m.group || '')
        };
      });
    } else {
      state.members = FALLBACK_MEMBERS.slice();
    }
    state.speed = 2800;
    $$('.pg-tab', pg).forEach(function (btn) {
      on(btn, 'click', function () { setTab(btn.getAttribute('data-pg-tab')); });
    });
    var dualBtns = $$('[data-toggle-dualscreen]', pg);
    dualBtns.forEach(function (dualBtn) {
      on(dualBtn, 'click', function () {
        var isOn = !pg.classList.contains('dual-on');
        pg.classList.toggle('dual-on', isOn);
        dualBtns.forEach(function (b) { b.setAttribute('aria-pressed', isOn ? 'true' : 'false'); });
        document.body.classList.toggle('dual-view', isOn);
      });
    });
    $$('.speed-btn', pg).forEach(function (btn) {
      var isDefault = String(btn.getAttribute('data-speed')) === '2800';
      btn.classList.toggle('active', isDefault);
      btn.setAttribute('aria-pressed', isDefault ? 'true' : 'false');
      on(btn, 'click', function () {
        if (state.spinning) { return; }
        var sp = parseInt(btn.getAttribute('data-speed'), 10);
        if (!sp) { return; }
        state.speed = sp;
        $$('.speed-btn', pg).forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      });
    });
    on(document.getElementById('spinBtn'), 'click', function () { cueWheel(); });
    on(document.getElementById('skipSpin'), 'click', function () {
      if (state.wheelFinish) { state.wheelFinish(); }
    });
    var nr = document.getElementById('noRepeatToggle');
    on(nr, 'click', function () {
      if (state.spinning && state.wheelFinish) { state.wheelFinish(); }
      state.noRepeat = !state.noRepeat;
      nr.setAttribute('aria-pressed', state.noRepeat ? 'true' : 'false');
      nr.classList.toggle('active', state.noRepeat);
      renderWheel();
      renderWheelChips();
      updateRoundCount();
    });
    on(document.getElementById('resetRound'), 'click', resetWheelRound);
    on(document.getElementById('ladderRevealAll'), 'click', revealAllLadder);
    on(document.getElementById('ladderReset'), 'click', function () { buildLadder(); });
    on(document.getElementById('flipSeating'), 'click', flipSeating);
    on(document.getElementById('shuffleSeating'), 'click', function () {
      shuffleSeating().catch(function () { setText('seatingStatus', 'WebCrypto unavailable'); });
    });
    on(document.getElementById('drumCueBtn'), 'click', function () { cueDrum(); });
    on(document.getElementById('drumReset'), 'click', resetDrum);
    setTab('wheel');
    renderWheel();
    renderWheelChips();
    updateRoundCount();
    updateSpinButtons(false);
    buildLadder();
    renderDrumSvg();
    resetDrum();
    shuffleSeating().catch(function () { setText('seatingStatus', 'WebCrypto unavailable'); });
  }

  function initAll() {
    initLang();
    initCopyEmail();
    initMailto();
    initFaq();
    initModal();
    initReveal();
    initPlayground();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
