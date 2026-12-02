/* Compte à rebours — tout l'état voyage dans l'URL :
   ?s=<sujet>&t=<fin, ISO UTC>&k=<ambiance>&c=<création, ISO UTC>
   La fin est un instant absolu (UTC) : chaque visiteur voit le même
   compte à rebours, quel que soit son fuseau horaire. */
(() => {
  'use strict';

  const THEMES = ['aurore', 'braise', 'abysse', 'neon', 'ivoire'];
  const THEME_BG = { aurore: '#050b1a', braise: '#12060a', abysse: '#020c14', neon: '#0b0314', ivoire: '#f4eee3' };
  const MAX_SUBJECT = 80;
  const LABELS = { d: ['jour', 'jours'], h: ['heure', 'heures'], m: ['minute', 'minutes'], s: ['seconde', 'secondes'] };
  const PLACEHOLDERS = ['Mon anniversaire', 'Le grand départ en vacances', 'Le lancement', 'Notre mariage', 'La soutenance', 'Le concert'];

  const $ = (sel, root = document) => root.querySelector(sel);
  const body = document.body;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pad2 = (n) => String(n).padStart(2, '0');

  /* ───────────── Dates & URL ───────────── */
  const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z$/;
  const parseInstant = (v) => {
    if (!v || !ISO_RE.test(v)) return null;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : null;
  };
  const toIso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const toLocalInput = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };

  function readState(params) {
    const t = parseInstant(params.get('t'));
    if (t === null) return null;
    const c = parseInstant(params.get('c'));
    const k = params.get('k');
    return {
      t,
      s: (params.get('s') || '').trim().slice(0, MAX_SUBJECT),
      k: THEMES.includes(k) ? k : 'aurore',
      c: c !== null && c < t ? c : null,
    };
  }

  function buildQuery(st, extra) {
    const q = [];
    if (extra) q.push(extra);
    if (st.s) q.push('s=' + encodeURIComponent(st.s));
    q.push('t=' + toIso(st.t), 'k=' + st.k);
    if (st.c) q.push('c=' + toIso(st.c));
    return '?' + q.join('&');
  }
  const shareUrl = (st) => new URL(buildQuery(st), location.href).href;

  const fmtWhen = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  });
  const fmtPct = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  /* ───────────── Éléments ───────────── */
  const el = {
    create: $('#create'), show: $('#show'), form: $('#form'),
    subject: $('#subject'), when: $('#when'), err: $('#err'),
    kicker: $('#kicker'), title: $('#show-title'),
    whenPrefix: $('#when-prefix'), whenTime: $('#when-time'),
    timer: $('#timer'), stage: $('#stage'),
    progress: $('#progress'), progressFill: $('#progress-fill'), progressText: $('#progress-text'),
    link: $('#link'), edit: $('#edit'), nativeShare: $('#native-share'),
    bg: $('#bg'), themeMeta: $('meta[name="theme-color"]'),
  };
  const units = [...document.querySelectorAll('.unit')].map((u) => ({
    key: u.dataset.u, num: $('.num', u), label: $('.label', u), digits: [],
  }));
  const rings = [...document.querySelectorAll('.ring')].map((r, i) => ({
    el: r, dot: r.firstElementChild, w: 0, h: 0, period: [86400000, 3600000, 60000][i],
  }));

  /* ───────────── État ───────────── */
  let state = null;     // compte à rebours affiché
  let isDone = null;    // null = pas encore évalué
  let lastTotal = null;
  let lastMinute = null;

  /* ───────────── Navigation ───────────── */
  function route() {
    const params = new URLSearchParams(location.search);
    const st = readState(params);
    if (st && !params.has('edit')) showView(st);
    else createView(st);
  }

  function go(url) {
    const run = () => { history.pushState(null, '', url); route(); window.scrollTo(0, 0); };
    if (document.startViewTransition && !reduce.matches) document.startViewTransition(run);
    else run();
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-nav]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(a.getAttribute('href'));
  });
  addEventListener('popstate', route);

  function applyTheme(k) {
    body.dataset.theme = k;
    el.themeMeta.content = THEME_BG[k];
    setTimeout(readPalette, 950);
    readPalette();
  }

  /* ───────────── Écran de création ───────────── */
  let placeholderTimer = null;

  function createView(prefill) {
    state = null;
    body.dataset.view = 'create';
    body.dataset.state = '';
    el.show.hidden = true;
    el.create.hidden = false;
    document.title = 'Compte à rebours';

    el.when.min = toLocalInput(Date.now() + 60000);
    el.subject.value = prefill ? prefill.s : '';
    el.when.value = prefill ? toLocalInput(prefill.t) : '';
    const k = prefill ? prefill.k : (el.form.elements.k.value || 'aurore');
    el.form.elements.k.value = k;
    applyTheme(k);
    clearError();

    clearInterval(placeholderTimer);
    let i = 0;
    placeholderTimer = setInterval(() => {
      if (document.activeElement !== el.subject && !el.subject.value) {
        el.subject.placeholder = PLACEHOLDERS[++i % PLACEHOLDERS.length];
      }
    }, 3200);
    $('#create-title').focus({ preventScroll: true });
  }

  function clearError() {
    el.err.textContent = '';
    el.subject.removeAttribute('aria-invalid');
    el.when.removeAttribute('aria-invalid');
  }
  function fail(field, message) {
    el.err.textContent = message;
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }

  el.form.addEventListener('input', clearError);
  el.form.addEventListener('change', (e) => {
    if (e.target.name === 'k') applyTheme(e.target.value);
  });

  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearError();
    const s = el.subject.value.trim().slice(0, MAX_SUBJECT);
    const t = el.when.value ? new Date(el.when.value).getTime() : NaN;
    if (!s) return fail(el.subject, 'Dites-nous d’abord ce que vous attendez.');
    if (!Number.isFinite(t)) return fail(el.when, 'Choisissez une date et une heure de fin.');
    if (t <= Date.now() + 1000) return fail(el.when, 'Cet instant est déjà passé : choisissez une date future.');
    const st = { s, t, k: el.form.elements.k.value, c: Math.floor(Date.now() / 1000) * 1000 };
    go(buildQuery(st));
  });

  /* Raccourcis */
  function nextAnnual(month, day) {
    const now = new Date();
    let d = new Date(now.getFullYear(), month, day);
    if (d <= now) d = new Date(now.getFullYear() + 1, month, day);
    return d.getTime();
  }
  const QUICK = {
    noel: () => ({ s: 'Noël', t: nextAnnual(11, 25) }),
    nouvelan: () => ({ s: 'Le Nouvel An', t: nextAnnual(0, 1) }),
    '24h': () => ({ s: '', t: Math.ceil((Date.now() + 864e5) / 6e4) * 6e4 }),
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick]');
    if (!b) return;
    const q = QUICK[b.dataset.quick]();
    if (q.s && !el.subject.value.trim()) el.subject.value = q.s;
    el.when.value = toLocalInput(q.t);
    clearError();
  });

  /* ───────────── Écran du compte à rebours ───────────── */
  function showView(st) {
    state = st; isDone = null; lastTotal = null; lastMinute = null;
    body.dataset.view = 'show';
    el.create.hidden = true;
    el.show.hidden = false;
    clearInterval(placeholderTimer);
    applyTheme(st.k);

    const subject = st.s || 'Le grand jour';
    el.title.textContent = subject;
    el.whenTime.textContent = fmtWhen.format(new Date(st.t));
    el.whenTime.dateTime = toIso(st.t);
    el.link.value = shareUrl(st);
    el.edit.href = buildQuery(st, 'edit');
    el.nativeShare.hidden = !navigator.share;
    el.progress.hidden = !st.c;
    el.progressFill.style.transform = 'scaleX(0)';
    units.forEach((u) => { u.num.replaceChildren(); u.digits = []; });
    measureRings();
    updateTimer();
    el.title.focus({ preventScroll: true });
  }

  function measureRings() {
    rings.forEach((r) => { r.w = r.el.clientWidth; r.h = r.el.clientHeight; });
  }
  new ResizeObserver(measureRings).observe(el.stage);

  function setNumber(u, value) {
    const str = String(value).padStart(2, '0');
    if (u.digits.length !== str.length) {
      u.num.replaceChildren();
      u.digits = [...str].map((ch) => {
        const d = document.createElement('span');
        d.className = 'd';
        d.textContent = ch;
        u.num.append(d);
        return d;
      });
    } else {
      for (let i = 0; i < str.length; i++) {
        const d = u.digits[i];
        if (d.textContent === str[i]) continue;
        d.textContent = str[i];
        if (!reduce.matches) {
          d.animate(
            [{ transform: 'translateY(.28em)', opacity: 0, filter: 'blur(8px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }],
            { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' }
          );
        }
      }
    }
    u.label.textContent = LABELS[u.key][value < 2 ? 0 : 1];
  }

  function updateTimer() {
    const now = Date.now();
    const rem = state.t - now;
    const done = rem <= 0;
    const diff = done ? now - state.t : rem;
    const total = done ? Math.floor(diff / 1000) : Math.ceil(diff / 1000);

    if (done !== isDone) {
      const crossed = isDone === false;
      isDone = done;
      body.dataset.state = done ? 'done' : 'live';
      el.kicker.textContent = done ? 'C’est l’heure !' : 'Compte à rebours';
      el.whenPrefix.textContent = done ? 'Écoulé depuis le ' : 'Le ';
      if (done && (crossed || diff < 864e5)) setTimeout(burst, crossed ? 0 : 500);
    }

    // Points en orbite : heures, minutes, secondes
    const ms = reduce.matches ? total * 1000 : diff;
    for (const r of rings) {
      const p = (ms % r.period) / r.period;
      const f = done ? p : 1 - p;
      const th = -Math.PI / 2 + f * Math.PI * 2;
      r.dot.style.transform = `translate(${(r.w / 2) * (1 + Math.cos(th))}px, ${(r.h / 2) * (1 + Math.sin(th))}px)`;
    }

    if (total === lastTotal) return;
    lastTotal = total;

    const parts = {
      d: Math.floor(total / 86400),
      h: Math.floor((total % 86400) / 3600),
      m: Math.floor((total % 3600) / 60),
      s: total % 60,
    };
    units.forEach((u) => setNumber(u, parts[u.key]));

    const subject = state.s || 'Le grand jour';
    document.title = done ? `✦ ${subject}` : `${parts.d}j ${pad2(parts.h)}:${pad2(parts.m)}:${pad2(parts.s)} · ${subject}`;

    if (state.c) {
      const p = done ? 1 : clamp((now - state.c) / (state.t - state.c), 0, 1);
      el.progressFill.style.transform = `scaleX(${p})`;
      el.progressText.textContent = done ? 'Objectif atteint' : `${fmtPct.format(p * 100)} % du chemin parcouru`;
    }

    // Annonce vocale : une fois par minute seulement
    const minute = Math.floor(total / 60);
    if (minute !== lastMinute) {
      lastMinute = minute;
      const w = (n, k) => `${n} ${LABELS[k][n < 2 ? 0 : 1]}`;
      el.timer.setAttribute('aria-label',
        `${done ? 'Écoulé depuis' : 'Il reste'} ${w(parts.d, 'd')}, ${w(parts.h, 'h')} et ${w(parts.m, 'm')}`);
    }
  }

  /* ───────────── Copier / partager ───────────── */
  const copyTimers = new WeakMap();
  let lastMessage = '';

  function report(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? 'Lien copié' : 'Copie impossible';
    if (message === lastMessage) message += ' '; // VoiceOver ignore deux annonces identiques
    lastMessage = message;
    tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => { tip.textContent = message; });
    copyTimers.set(button, setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      tip.textContent = '';
    }, 2200));
  }

  function legacyCopy(text) {
    const previous = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try { return document.execCommand('copy'); }
    finally { field.remove(); previous?.focus({ preventScroll: true }); }
  }

  async function copy(button, target) {
    const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
    if (!text) return;
    try {
      try { await navigator.clipboard.writeText(text); }
      catch { if (!legacyCopy(text)) throw new Error('copy'); }
      report(button, true);
    } catch {
      target.select?.();
      report(button, false);
    }
  }

  if ('CommandEvent' in window) {
    // Les événements `command` ne remontent pas : écoute en capture.
    document.addEventListener('command', (e) => {
      if (e.command === '--copy') copy(e.source, e.target);
    }, true);
  } else {
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented) return;
      const b = e.target.closest('button[command="--copy"]');
      const target = b && document.getElementById(b.getAttribute('commandfor'));
      if (target) copy(b, target);
    });
  }

  el.link.addEventListener('focus', () => el.link.select());
  el.nativeShare.addEventListener('click', async () => {
    try {
      await navigator.share({ title: state.s || 'Compte à rebours', text: `Compte à rebours : ${state.s || 'Le grand jour'}`, url: shareUrl(state) });
    } catch { /* annulé par l'utilisateur */ }
  });

  /* ───────────── Effets : constellation + confettis ───────────── */
  const cv = $('#fx');
  const ctx = cv.getContext('2d');
  const fx = { W: 0, H: 0, dpr: 1, stars: [], confetti: [], palette: ['#19e3b1', '#6b5cff', '#1ea7ff'], line: '#fff', light: false, dirty: true };
  const pointer = { x: -9999, y: -9999, sx: 0.5, sy: 0.4, tx: 0.5, ty: 0.4 };

  function readPalette() {
    const cs = getComputedStyle(body);
    const g = (n) => cs.getPropertyValue(n).trim();
    fx.palette = [g('--a'), g('--b'), g('--c')].filter(Boolean);
    if (!fx.palette.length) fx.palette = ['#19e3b1', '#6b5cff', '#1ea7ff'];
    fx.light = body.dataset.theme === 'ivoire';
    fx.line = fx.light ? g('--ink') : g('--hi');
    fx.stars.forEach((s) => { s.c = fx.palette[s.ci % fx.palette.length]; });
    fx.dirty = true;
  }

  function resize() {
    fx.dpr = Math.min(devicePixelRatio || 1, 2);
    fx.W = innerWidth; fx.H = innerHeight;
    cv.width = Math.round(fx.W * fx.dpr); cv.height = Math.round(fx.H * fx.dpr);
    ctx.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
    const n = Math.round(clamp((fx.W * fx.H) / 17000, 28, 95));
    fx.stars = Array.from({ length: n }, () => {
      const ci = Math.floor(Math.random() * 3);
      return {
        x: rand(0, fx.W), y: rand(0, fx.H), vx: rand(-.2, .2), vy: rand(-.2, .2),
        r: rand(.7, 2.1), tw: rand(0, 6.3), ts: rand(.4, 1.6), ci, c: fx.palette[ci % fx.palette.length],
      };
    });
    fx.dirty = true;
  }

  function drawStars(dt, animate) {
    const { W, H } = fx;
    ctx.globalCompositeOperation = fx.light ? 'source-over' : 'lighter';
    const stars = fx.stars;
    const px = pointer.x, py = pointer.y;
    for (const s of stars) {
      if (animate) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.tw += s.ts * dt * .03;
        const dx = s.x - px, dy = s.y - py, d2 = dx * dx + dy * dy;
        if (d2 < 22500 && d2 > 1) { const d = Math.sqrt(d2), f = (1 - d / 150) * .9 * dt; s.x += (dx / d) * f; s.y += (dy / d) * f; }
        if (s.x < -10) s.x = W + 10; else if (s.x > W + 10) s.x = -10;
        if (s.y < -10) s.y = H + 10; else if (s.y > H + 10) s.y = -10;
      }
      const a = .4 + .6 * (.5 + .5 * Math.sin(s.tw));
      ctx.fillStyle = s.c;
      ctx.globalAlpha = a * (fx.light ? .55 : .9);
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fill();
      ctx.globalAlpha = a * (fx.light ? .08 : .13);
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 5, 0, 6.2832); ctx.fill();
    }
    // Constellations (et lien avec le curseur)
    ctx.strokeStyle = fx.line; ctx.lineWidth = 1;
    const maxD = 112, maxD2 = maxD * maxD;
    for (let i = 0; i < stars.length; i++) {
      const a = stars[i];
      for (let j = i + 1; j < stars.length; j++) {
        const b = stars[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 > maxD2) continue;
        ctx.globalAlpha = (1 - Math.sqrt(d2) / maxD) * (fx.light ? .18 : .2);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      const dx = a.x - px, dy = a.y - py, d2 = dx * dx + dy * dy;
      if (d2 < 32400) {
        ctx.globalAlpha = (1 - Math.sqrt(d2) / 180) * (fx.light ? .35 : .5);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(px, py); ctx.stroke();
      }
    }
  }

  function shoot(x, y, angle, spread, n, power) {
    const cols = [...fx.palette, fx.light ? '#1b1730' : '#ffffff', fx.palette[0]];
    for (let i = 0; i < n; i++) {
      const ang = angle + rand(-spread, spread), v = rand(.35, 1) * power;
      fx.confetti.push({
        x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v,
        w: rand(6, 12), h: rand(3, 6), rot: rand(0, 6.28), vr: rand(-.3, .3),
        c: cols[Math.floor(Math.random() * cols.length)], life: 0, max: rand(190, 300), round: Math.random() < .25,
      });
    }
  }
  function burst() {
    if (reduce.matches || body.dataset.view !== 'show') return;
    const { W, H } = fx, p = Math.max(14, H / 38);
    shoot(W * .1, H, -1.15, .3, 70, p * 1.5);
    shoot(W * .9, H, -Math.PI + 1.15, .3, 70, p * 1.5);
    setTimeout(() => shoot(W / 2, H * .42, 0, Math.PI, 90, p * .55), 320);
  }

  function drawConfetti(dt) {
    ctx.globalCompositeOperation = 'source-over';
    const keep = [];
    for (const p of fx.confetti) {
      p.life += dt;
      p.vx *= Math.pow(.985, dt); p.vy = p.vy * Math.pow(.985, dt) + .3 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.life > p.max || p.y > fx.H + 40) continue;
      ctx.globalAlpha = clamp((p.max - p.life) / 50, 0, 1);
      ctx.fillStyle = p.c;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.h, 0, 6.2832); ctx.fill(); }
      else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
      keep.push(p);
    }
    fx.confetti = keep;
  }

  let lastTs = performance.now();
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(3, (ts - lastTs) / 16.667); lastTs = ts;
    if (state) updateTimer();

    const animate = !reduce.matches;
    if (animate) {
      // Halo lumineux qui suit le curseur en douceur
      pointer.sx += (pointer.tx - pointer.sx) * .08 * dt; pointer.sy += (pointer.ty - pointer.sy) * .08 * dt;
      el.bg.style.setProperty('--mx', (pointer.sx * 100).toFixed(2) + '%');
      el.bg.style.setProperty('--my', (pointer.sy * 100).toFixed(2) + '%');
    }
    if (animate || fx.dirty || fx.confetti.length) {
      ctx.clearRect(0, 0, fx.W, fx.H);
      drawStars(dt, animate);
      if (fx.confetti.length) drawConfetti(dt);
      ctx.globalAlpha = 1;
      fx.dirty = false;
    }
  }

  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.tx = e.clientX / innerWidth; pointer.ty = e.clientY / innerHeight;
  }, { passive: true });
  addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });
  document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });
  addEventListener('resize', resize);
  reduce.addEventListener('change', () => { fx.dirty = true; });

  /* ───────────── Démarrage ───────────── */
  resize();
  readPalette();
  route();
  requestAnimationFrame(frame);
})();
