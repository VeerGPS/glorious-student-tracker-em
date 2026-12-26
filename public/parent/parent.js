// GPS Parents: a separate app for parents. One sign-in shows every child
// registered with the parent's mobile number.

const TOKEN_KEY = 'gpsParent.token';
const CHILD_KEY = 'gpsParent.child';
const app = document.getElementById('app');
const store = { overview: null, detail: {}, childId: null };
let installPrompt = null;

const esc = v => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
const setToken = t => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } };

function toast(text, kind = 'bad') {
  const area = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  area.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

async function call(path, options = {}) {
  const res = await fetch(`/api/p${path}`, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) }
  });
  if (res.status === 401 && getToken()) { signOut(); throw new Error('Please sign in again.'); }
  if (options.raw && res.ok) return res;
  let data = {};
  try { data = await res.json(); } catch { /* not json */ }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function signOut() {
  setToken(null);
  store.overview = null;
  store.detail = {};
  location.hash = '';
  renderLogin();
}

// ------------------------------------------------------------ helpers

const fmtDate = iso => {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
const fmtMonth = ym => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const fmtDay = iso => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const pctText = v => (v === null || v === undefined ? '-' : `${v}%`);
const tone = v => (v === null || v === undefined ? '' : v >= 75 ? 'good' : v >= 50 ? 'warn' : 'bad');
const barClass = v => (v < 40 ? 'low' : v < 60 ? 'mid' : '');
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  check: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 9h18"/><path d="M8.5 15l2.5 2.5 4.5-5"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.4 0 4 1.5 4.5 4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  teacher: '<circle cx="12" cy="7" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/>',
  chat: '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'
};
function ICON(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

// Each tab uses the same colour as the matching section of the teacher app.
const TABS = [
  { name: 'home', label: 'Home', icon: 'home', module: 'home' },
  { name: 'marks', label: 'Marks', icon: 'pen', module: 'marks' },
  { name: 'attendance', label: 'Attendance', icon: 'check', module: 'attendance' },
  { name: 'insights', label: 'Insights', icon: 'chart', module: 'students' },
  { name: 'more', label: 'More', icon: 'menu', module: 'teachers' }
];

function route() {
  const name = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
  return ['home', 'marks', 'attendance', 'insights', 'more'].includes(name) ? name : 'home';
}

// ------------------------------------------------------------ sign in

function renderLogin(message = '') {
  document.body.dataset.module = 'home';
  app.innerHTML = `
    <div class="login">
      <div class="logo">
        <div class="logo-badge"><img src="/img/logo.png" alt=""></div>
        <h1>Glorious Public School</h1>
        <p class="muted">Parents</p>
      </div>
      <div class="card">
        <h2>Sign in</h2>
        <p class="muted">Enter your mobile number and the details of any one of your children. All your children in the school will then appear together.</p>
        ${message ? `<div class="banner bad" role="alert">${esc(message)}</div>` : ''}
        <form id="login" autocomplete="off">
          <label class="field"><span>Your mobile number (registered with the school)</span><input name="mobile" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10-digit mobile number" required></label>
          <label class="field"><span>Child's full name</span><input name="name" autocomplete="off" placeholder="As written on the school records" required></label>
          <div class="inline-fields">
            <label class="field"><span>GR number</span><input name="gr" autocomplete="off" required></label>
            <label class="field"><span>Roll number</span><input name="roll" inputmode="numeric" autocomplete="off" required></label>
          </div>
          <button class="btn primary block" type="submit">See my children</button>
        </form>
      </div>
    </div>`;
  const first = app.querySelector('input');
  if (first) first.focus();
  document.getElementById('login').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const btn = form.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Checking...';
    try {
      const body = Object.fromEntries(new FormData(form).entries());
      const { token } = await call('/login', { method: 'POST', body: JSON.stringify(body) });
      setToken(token);
      await start();
    } catch (err) {
      renderLogin(err.message);
    }
  });
}

// ------------------------------------------------------------ data

async function loadOverview() {
  store.overview = await call('/overview');
  const ids = store.overview.children.map(c => c.id);
  let saved = null;
  try { saved = localStorage.getItem(CHILD_KEY); } catch { /* ignore */ }
  store.childId = ids.includes(store.childId) ? store.childId : ids.includes(saved) ? saved : ids[0];
}

async function loadDetail(id) {
  store.detail[id] = await call(`/child/${encodeURIComponent(id)}`);
  return store.detail[id];
}

async function start() {
  app.innerHTML = '<div class="login"><div class="card"><p>Loading...</p></div></div>';
  try {
    await loadOverview();
    await applyHashChild();
    if (!store.detail[store.childId]) await loadDetail(store.childId);
    render();
    refreshPushState().then(() => render(true)).catch(() => {});
  } catch (err) {
    if (getToken()) {
      app.innerHTML = `<div class="login"><div class="card"><div class="banner bad">${esc(err.message)}</div><button class="btn primary block" id="retry">Try again</button></div></div>`;
      document.getElementById('retry').addEventListener('click', start);
    }
  }
}

// ------------------------------------------------------------ phone alerts

const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let pushState = 'unknown'; // unknown | on | off | blocked | needs-install | unsupported

function keyToBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, ch => ch.charCodeAt(0));
}

async function refreshPushState() {
  if (!canPush()) pushState = isIos && !isStandalone() ? 'needs-install' : 'unsupported';
  else if (Notification.permission === 'denied') pushState = 'blocked';
  else {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      pushState = sub && Notification.permission === 'granted' ? 'on' : 'off';
      // Keep the school's list of phones up to date.
      if (pushState === 'on') call('/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) }).catch(() => {});
    } catch {
      pushState = 'unsupported';
    }
  }
}

async function enablePush() {
  const { enabled, publicKey } = await call('/push/key');
  if (!enabled) throw new Error('Phone alerts are not available right now. Please try again later.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') { await refreshPushState(); throw new Error('Alerts were not allowed. You can allow them in your browser settings.'); }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
  await call('/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
  await refreshPushState();
}

async function disablePush() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await call('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe();
  }
  await refreshPushState();
}

function alertsCard(compact) {
  if (pushState === 'off') {
    return `<div class="banner"><span class="grow"><strong>Get an alert on your phone</strong> when your child is marked absent.</span><button class="btn primary small" data-push="on">Turn on alerts</button></div>`;
  }
  if (pushState === 'needs-install') {
    return `<div class="banner"><span class="grow"><strong>Want absence alerts on your iPhone?</strong> Tap the Share button, choose <strong>Add to Home Screen</strong>, then open the app from your home screen and turn on alerts.</span></div>`;
  }
  if (compact) return '';
  if (pushState === 'on') {
    return `<div class="banner good"><span class="grow"><strong>Absence alerts are on</strong> for this phone.</span><button class="btn small" data-push="off">Turn off</button></div>`;
  }
  if (pushState === 'blocked') {
    return `<div class="banner warn"><span class="grow">Alerts are blocked for this app. To get absence alerts, allow notifications for this site in your phone or browser settings.</span></div>`;
  }
  return '';
}

function absentToday(d) {
  const o = store.overview;
  const m = d.attendance && d.attendance.missed && d.attendance.missed[0];
  return m && m.status === 'A' && m.date === o.today;
}

// A tapped notification opens the app on the right child (#/attendance?child=ID).
async function applyHashChild() {
  const m = location.hash.match(/[?&]child=([^&]+)/);
  if (!m || !store.overview) return;
  const id = decodeURIComponent(m[1]);
  if (!store.overview.children.some(c => c.id === id) || id === store.childId) return;
  store.childId = id;
  if (!store.detail[id]) await loadDetail(id).catch(() => {});
}

// ------------------------------------------------------------ views

const TITLES = {
  home: { icon: 'users', title: c => c.name, sub: c => `Class ${c.std}-${c.section} · Roll ${c.roll}${c.grNo ? ` · GR ${c.grNo}` : ''}` },
  marks: { icon: 'pen', title: () => 'Marks', sub: c => c.name },
  attendance: { icon: 'check', title: () => 'Attendance', sub: c => c.name },
  insights: { icon: 'chart', title: () => 'Insights', sub: c => c.name },
  more: { icon: 'menu', title: () => 'More', sub: c => c.name }
};

function shell(body, c) {
  const o = store.overview;
  const r = route();
  const link = it => `<a href="#/${it.name}" data-module="${it.module}" ${it.name === r ? 'aria-current="page"' : ''}>${ICON(it.icon)}<span>${it.label}</span></a>`;
  const kids = o.children.length > 1
    ? `<div class="picker"><div class="chips" role="group" aria-label="Choose child"><span class="chip-label">Child</span>${o.children.map(k => `<button class="chip" data-child="${esc(k.id)}" aria-pressed="${k.id === store.childId}">${esc(k.name.split(' ')[0])} · ${esc(k.std)}-${esc(k.section)}</button>`).join('')}</div></div>`
    : '';
  const brandParts = String(o.school.name || 'Glorious Public School').trim().split(/\s+/);
  const brandLead = brandParts[0];
  const brandRest = brandParts.slice(1).join(' ');
  const t = TITLES[r];
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-in">
        <a class="brand-link" href="#/home">
          <span class="logo" aria-hidden="true"><img src="/img/logo.png" alt=""></span>
          <div class="brand"><strong><span class="brand-lead">${esc(brandLead)}</span>${brandRest ? ` <span class="brand-rest">${esc(brandRest)}</span>` : ''}</strong><span>Parent view</span></div>
        </a>
        <nav class="nav" aria-label="Main">${TABS.map(link).join('')}</nav>
        <div class="hud">
          <button class="hud-pill" data-out>Sign out</button>
        </div>
      </div>
    </header>
    <main>
      ${kids}
      <div class="page-head"><div><span class="head-icon" aria-hidden="true">${ICON(t.icon)}</span><h1>${esc(t.title(c))}</h1><p>${esc(t.sub(c))}</p></div></div>
      ${body}
    </main>
    <footer class="foot">${esc(o.school.name)} · GPS Parents · Saved securely to your school account</footer>
    <nav class="nav bottom" aria-label="Main">${TABS.map(link).join('')}</nav>`;
}

function tiles(c) {
  const att = c.attendance;
  return `<div class="grid-tiles">
    <div class="tile"><div class="label">Overall marks</div><div class="value ${tone(c.pct)}">${pctText(c.pct)}</div></div>
    <div class="tile"><div class="label">Grade</div><div class="value">${esc(c.grade || '-')}</div></div>
    <div class="tile"><div class="label">Class rank</div><div class="value">${c.rank ? `${c.rank.rank}<span class="muted" style="font-size:1rem"> / ${c.rank.of}</span>` : '-'}</div></div>
    <div class="tile"><div class="label">Attendance</div><div class="value ${att ? tone(att.pct) : ''}">${att ? pctText(att.pct) : '-'}</div></div>
  </div>`;
}

function noticeList(list, limit) {
  const items = list.slice(0, limit || list.length);
  if (!items.length) return '<p class="empty">No notices from the school yet.</p>';
  return `<div class="list-plain">${items.map(n => `<div class="entry"><h3>${esc(n.title)}</h3><span class="muted small">${esc(fmtDate(n.createdAt.slice(0, 10)))} · ${n.std === 'all' ? 'All classes' : `Class ${esc(n.std)}`}</span><p style="white-space:pre-wrap;margin:4px 0 0">${esc(n.body)}</p></div>`).join('')}</div>`;
}

function upcomingList(list, limit) {
  const items = list.slice(0, limit || list.length);
  if (!items.length) return '<p class="empty">No upcoming tests have been announced.</p>';
  return `<div class="list-plain">${items.map(t => `<div class="entry"><h3>${esc(t.name)} <span class="badge warn">${esc(fmtDate(t.date))}</span></h3>
    <div class="table-wrap"><table class="table"><tbody>${t.papers.map(p => `<tr><td><strong>${esc(p.subject)}</strong>${p.topic ? `<div class="muted small">${esc(p.topic)}</div>` : ''}</td><td class="r nowrap">${esc(fmtDay(p.date))}</td><td class="r muted">${esc(p.max)} marks</td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>`;
}

function viewHome(c, d) {
  const o = store.overview;
  const multi = o.children.length > 1
    ? `<section class="card"><h2>Your children</h2><div class="list-plain">${o.children.map(k => `<div class="entry row between"><div><h3>${esc(k.name)}</h3><span class="muted small">Class ${esc(k.std)}-${esc(k.section)} · Marks ${pctText(k.pct)} · Attendance ${k.attendance ? pctText(k.attendance.pct) : '-'}</span></div><button class="btn small" data-child="${esc(k.id)}">Open</button></div>`).join('')}</div></section>`
    : '';
  return `
    ${absentToday(d) ? `<div class="banner bad"><span class="grow"><strong>Dear Glorious Parent,</strong> TODAY your child ${esc(c.name)} was Marked Absent in the school.</span></div>` : ''}
    ${newReportBanner(d)}
    ${alertsCard(true)}
    ${tiles(c)}
    <section class="card"><h2>Next tests</h2>${upcomingList(d.upcoming, 2)}</section>
    <section class="card"><h2>From the school</h2>${noticeList(d.notices, 3)}${d.notices.length > 3 ? '<p style="margin:10px 0 0"><a href="#/more">See all notices</a></p>' : ''}</section>
    <button class="btn primary block" data-pdf="all">${ICON('download')} Full report card (PDF)</button>
    ${multi}`;
}

function testBlock(t, sentIds) {
  const r = t.report;
  return `<details class="test"><summary><span>${esc(t.name)}<span class="muted small" style="display:block;font-weight:400">${esc(fmtDate(t.date))}</span></span><span class="badge ${tone(r.total.pct) || 'info'}">${pctText(r.total.pct)} · ${esc(r.total.grade)}</span></summary>
    <div class="table-wrap" style="margin-top:8px"><table class="table"><thead><tr><th>Subject</th><th class="r">Marks</th><th class="c">Grade</th><th class="r">Avg</th><th class="c">Rank</th></tr></thead><tbody>
    ${r.rows.map(x => `<tr><td><strong>${esc(x.subject)}</strong>${x.topic ? `<div class="muted small">${esc(x.topic)}</div>` : ''}</td>
      <td class="r nowrap">${x.marks === 'AB' ? '<span class="badge bad">Absent</span>' : `<strong>${esc(x.marks)}</strong> <span class="muted">/ ${esc(x.max)}</span>`}</td>
      <td class="c">${esc(x.grade)}</td><td class="r num">${x.average === null ? '-' : esc(x.average)}</td><td class="c num">${x.rank ? `${x.rank}<span class="muted">/${x.of}</span>` : '-'}</td></tr>`).join('')}
    </tbody><tfoot><tr><th>Total</th><th class="r">${esc(r.total.obtained)} / ${esc(r.total.max)}</th><th></th><th></th><th class="c">${r.rank ? `${r.rank.rank}<span class="muted">/${r.rank.of}</span>` : '-'}</th></tr></tfoot></table></div>
    ${sentIds.has(t.id) ? `<p style="margin:10px 0 0"><button class="btn small" data-view="${esc(t.id)}">View report card</button> <button class="btn small" data-pdf="${esc(t.id)}">${ICON('download')} Download PDF</button></p>` : ''}</details>`;
}

const barRow = (label, pct, text) => `<div class="bar-row" style="margin:8px 0"><span class="bar-label">${esc(label)}</span><div class="bar-track"><div class="bar-fill ${pct < 40 ? 'critical' : ''}" style="width:${Math.max(2, Math.min(100, pct))}%"></div></div><span class="bar-value">${esc(text)}</span></div>`;

function reportCardsCard(d) {
  const list = d.reportCards || [];
  if (!list.length) return '';
  return `<section class="card"><h2>Report cards from the school</h2><p class="card-sub">Released by your child's teacher. View it here or download the PDF.</p>
    <div class="list-plain">${list.map(r => `<div class="entry row between"><div><h3>${esc(r.name)}</h3><span class="muted small">Test on ${esc(fmtDate(r.date))} · sent ${esc(fmtDate(String(r.publishedAt).slice(0, 10)))}</span></div><span class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn small" data-view="${esc(r.id)}">View</button><button class="btn small primary" data-pdf="${esc(r.id)}">${ICON('download')} PDF</button></span></div>`).join('')}</div></section>`;
}

function newReportBanner(d) {
  const r = (d.reportCards || [])[0];
  if (!r || Date.now() - Date.parse(r.publishedAt) > 14 * 86400000) return '';
  return `<div class="banner good"><span class="grow"><strong>New report card:</strong> ${esc(r.name)} is ready to download.</span><a class="btn small primary" href="#/marks">Open</a></div>`;
}

function viewMarks(c, d) {
  const o = d.overall;
  const subs = o.subjects.map(s => barRow(s.subject, s.pct, s.allAbsent ? 'AB' : `${s.pct}%`)).join('');
  return `
    ${reportCardsCard(d)}
    ${tiles(c)}
    <section class="card"><h2>Subjects (all tests)</h2>${subs || '<p class="empty">No marks have been entered yet.</p>'}</section>
    <section class="card"><h2>Test by test</h2>${d.tests.length ? d.tests.map(t => testBlock(t, new Set((d.reportCards || []).map(x => x.id)))).join('') : '<p class="empty">No marks have been entered yet.</p>'}</section>
    <section class="card"><h2>Teacher's remark</h2><p>${esc(o.remarks)}</p></section>
    <button class="btn primary block" data-pdf="all">${ICON('download')} Full report card (PDF)</button>`;
}

function ringSvg(pct) {
  const r = 52; const circ = 2 * Math.PI * r; const v = Math.max(0, Math.min(100, pct || 0));
  const color = pct >= 75 ? 'var(--good)' : pct >= 60 ? 'var(--warn)' : 'var(--bad)';
  return `<svg class="ring" viewBox="0 0 132 132" role="img" aria-label="Attendance ${pctText(pct)}"><circle cx="66" cy="66" r="${r}" fill="none" stroke="var(--bar-track)" stroke-width="13"/><circle cx="66" cy="66" r="${r}" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round" stroke-dasharray="${(circ * v / 100).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 66 66)"/><text x="66" y="73" text-anchor="middle" font-size="24" font-weight="800" fill="var(--text)">${esc(pctText(pct))}</text></svg>`;
}

function viewAttendance(c, d) {
  const a = c.attendance;
  if (!a) return '<section class="card"><p class="empty">Attendance has not been taken yet.</p></section>';
  const att = d.attendance;
  return `
    ${absentToday(d) ? `<div class="banner bad"><span class="grow"><strong>Dear Glorious Parent,</strong> TODAY your child ${esc(c.name)} was Marked Absent in the school.</span></div>` : ''}
    <section class="card">${ringSvg(a.pct)}
      <div class="grid-tiles" style="margin-top:14px">
        <div class="tile"><div class="label">Present days</div><div class="value good">${a.present}</div></div>
        <div class="tile"><div class="label">Absent days</div><div class="value ${a.absent ? 'bad' : ''}">${a.absent}</div></div>
        <div class="tile"><div class="label">Leave days</div><div class="value">${a.leave}</div></div>
        <div class="tile"><div class="label">Days recorded</div><div class="value">${a.total}</div></div>
      </div>
      ${a.pct < 75 ? '<div class="banner warn" style="margin:14px 0 0">Attendance is below 75%. Regular attendance helps your child learn better.</div>' : ''}
    </section>
    <section class="card"><h2>Month by month</h2>${att.months.map(m => barRow(fmtMonth(m.month), m.pct || 0, pctText(m.pct))).join('')}</section>
    <section class="card"><h2>Days missed</h2>${att.missed.length ? `<div class="list-plain">${att.missed.map(m => `<div class="entry row between"><span>${esc(fmtDay(m.date))}</span><span class="badge ${m.status === 'A' ? 'bad' : 'warn'}">${m.status === 'A' ? 'Absent' : 'Leave'}</span></div>`).join('')}</div>` : '<p class="empty">No days missed. Well done!</p>'}</section>`;
}

function trendSvg(timeline) {
  if (timeline.length < 2) return '<p class="muted small">The trend chart appears after two or more tests.</p>';
  const W = 320; const H = 130; const px = 26; const py = 14;
  const x = i => px + (i * (W - px * 2)) / (timeline.length - 1);
  const y = v => H - py - (Math.max(0, Math.min(100, v)) / 100) * (H - py * 2);
  const line = (key, color, dash) => {
    const pts = timeline.filter(t => t[key] !== null && t[key] !== undefined).map(t => `${x(timeline.indexOf(t)).toFixed(1)},${y(t[key]).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" ${dash ? 'stroke-dasharray="5 4"' : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  const dots = timeline.map((t, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(t.pct).toFixed(1)}" r="4" fill="var(--accent)"/><text x="${x(i).toFixed(1)}" y="${(y(t.pct) - 8).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--text)">${esc(Math.round(t.pct))}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Marks trend across tests"><line x1="${px}" x2="${W - px}" y1="${y(0)}" y2="${y(0)}" stroke="var(--border)"/><line x1="${px}" x2="${W - px}" y1="${y(50)}" y2="${y(50)}" stroke="var(--border)" stroke-dasharray="2 4"/>${line('classAvg', 'var(--muted)', true)}${line('pct', 'var(--accent)')}${dots}</svg>
    <p class="muted small" style="margin:6px 0 0"><span style="color:var(--accent)">&#9632;</span> Your child &nbsp; <span style="color:var(--muted)">&#9632;</span> Class average (dashed)</p>`;
}

function viewInsights(c, d) {
  const i = d.insights;
  const kind = { exceptional: 'good', steady: '', intervention: 'warn', critical: 'bad' }[i.tier] || '';
  const subj = (list, cls) => list.length ? `<div class="chips">${list.map(s => `<span class="badge ${cls}">${esc(s.subject)} ${esc(s.pct)}%</span>`).join('')}</div>` : '<p class="muted small" style="margin:0">None yet.</p>';
  const ord = n => { const v = n % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')}`; };
  const arrow = t => (t.direction === 'up' ? `<span class="badge good">&#8593; ${esc(t.change)}</span>` : t.direction === 'down' ? `<span class="badge bad">&#8595; ${esc(Math.abs(t.change))}</span>` : t.direction === 'steady' ? '<span class="badge">Steady</span>' : '<span class="badge info">New</span>');
  const vs = t => (t.vsClass === null ? '' : t.vsClass >= 0 ? `${esc(t.vsClass)} points above the class` : `${esc(Math.abs(t.vsClass))} points below the class`);

  const cc = i.classCompare;
  const compare = cc ? `<div class="grid-tiles"><div class="tile"><div class="label">Your child</div><div class="value">${esc(cc.pct)}%</div></div><div class="tile"><div class="label">Class average</div><div class="value">${esc(cc.classAvg)}%</div></div></div>` : '';
  const ranks = (i.rankTrend || []).length ? `<h4 style="margin:14px 0 6px">Class rank, test by test</h4><div class="chips">${i.rankTrend.map(r => `<span class="badge info">${esc(r.name)}: ${ord(r.rank)} of ${esc(r.of)}</span>`).join('')}</div>` : '';

  const trends = (i.subjectTrends || []).map(t => `<div style="margin:12px 0">
      <div class="row between" style="flex-wrap:nowrap"><strong>${esc(t.subject)}</strong>${arrow(t)}</div>
      ${barRow('Latest', t.latest, `${t.latest}%`)}
      <div class="muted small">${t.points.map(p => `${esc(p.test)} ${esc(p.pct)}%`).join(' &rarr; ')}${vs(t) ? ` · ${vs(t)}` : ''}</div>
    </div>`).join('');

  const adv = (i.upcomingAdvice || []).map(a => `<div class="entry"><h3>${esc(a.subject)} <span class="badge warn">${a.days === 0 ? 'Today' : a.days === 1 ? 'Tomorrow' : `In ${esc(a.days)} days`}</span></h3>${a.topic ? `<span class="muted small">${esc(a.topic)}</span>` : ''}<p style="margin:4px 0 0">${esc(a.text)}</p></div>`).join('');

  const r = d.overall;
  const st = d.student;
  const tier = { exceptional: ['tier-good', '🏆'], steady: ['tier-info', '📈'], intervention: ['tier-warn', '⚠️'], critical: ['tier-bad', '🚨'] }[i.tier] || ['tier-info', 'ℹ️'];
  const hasRows = r.rows && r.rows.length;
  const tl = i.timeline || [];
  return `
    <section class="card ins-head">
      <h2 class="ins-name">${esc(st.name)}</h2>
      <div class="muted small">Class ${esc(st.std)}-${esc(st.section)} · Roll ${esc(st.roll)}${st.grNo ? ` · GR ${esc(st.grNo)}` : ''}</div>
      <div class="tier-box ${tier[0]}"><div class="tier-emoji" aria-hidden="true">${tier[1]}</div><div><strong>${esc(i.headline)}</strong><p>${esc(i.message)}</p></div></div>
      <div class="ins-stats">
        <div><span>Overall</span><strong>${r.total.pct === null ? '-' : `${esc(r.total.pct)}%`}</strong><small>Grade ${esc(r.total.grade)}</small></div>
        <div><span>Class rank</span><strong>${r.rank ? esc(r.rank.rank) : '-'}</strong><small>${r.rank ? `of ${esc(r.rank.of)}` : 'not ranked'}</small></div>
        <div><span>Best subject</span><strong>${i.topSubject ? esc(i.topSubject.subject) : '-'}</strong><small>${i.topSubject ? `${esc(i.topSubject.pct)}%` : ''}</small></div>
        <div><span>Needs focus</span><strong>${i.focusSubject ? esc(i.focusSubject.subject) : '-'}</strong><small>${i.focusSubject ? `${esc(i.focusSubject.pct)}%` : ''}</small></div>
        <div><span>Attendance</span><strong>${r.attendance ? `${esc(r.attendance.pct)}%` : '-'}</strong><small>${r.attendance ? `${esc(r.attendance.present)}/${esc(r.attendance.total)} days` : 'not recorded'}</small></div>
      </div>
      ${hasRows ? `<div class="chart-grid two">
        <div class="chart-card"><h4>Subject strength</h4><div class="chart-box"><canvas id="ins-radar" role="img" aria-label="Percentage in each subject: ${esc(r.subjects.map(x => `${x.subject} ${x.pct}%`).join(', '))}"></canvas></div></div>
        <div class="chart-card"><h4>Test by test, compared with the class</h4><div class="chart-box"><canvas id="ins-trend" role="img" aria-label="${esc(tl.map(t => `${t.name}: ${t.pct}% (class ${t.classAvg}%)`).join(', '))}"></canvas></div></div>
      </div>` : ''}
      ${ranks}
    </section>
    ${(i.story || []).length ? `<section class="card"><h2>In plain words</h2>${i.story.map(x => `<p>${esc(x)}</p>`).join('')}</section>` : ''}
    ${trends ? `<section class="card"><h2>Subject by subject</h2>${trends}</section>` : ''}
    ${(i.notes || []).length ? `<section class="card"><h2>What we noticed</h2><div class="list-plain">${i.notes.map(n => `<div class="entry">${n.kind === 'up' ? '&#8599;' : n.kind === 'down' ? '&#8600;' : '&#8594;'} ${esc(n.text)}</div>`).join('')}</div></section>` : ''}
    <section class="card"><h2>Strong subjects</h2>${subj(i.strengths || [], 'good')}<h2 style="margin-top:16px">Needs more practice</h2>${subj(i.weaknesses || [], 'bad')}</section>
    ${adv ? `<section class="card"><h2>Getting ready for the next tests</h2><div class="list-plain">${adv}</div></section>` : ''}
    ${(i.tips || []).length ? `<section class="card"><h2>What you can do at home</h2><div class="list-plain">${i.tips.map(t => `<div class="entry"><h3>${esc(t.title)}</h3><p style="margin:2px 0 0">${esc(t.text)}</p></div>`).join('')}</div></section>` : ''}
    <p class="muted small" style="text-align:center">These insights are worked out automatically from your child's marks and attendance.</p>`;
}

function viewMore(c, d) {
  const o = store.overview;
  const teacherRows = d.teachers.length
    ? `<div class="list-plain">${d.teachers.map(t => `<div class="entry"><h3>${esc(t.name)}</h3><span class="muted small">${t.subjects.length ? esc(t.subjects.join(', ')) : 'Class teacher'}</span></div>`).join('')}</div>`
    : '<p class="empty">Teacher details are not available yet.</p>';
  const mode = window.gpsTheme ? window.gpsTheme.get() : 'light';
  return `
    ${alertsCard(false)}
    <section class="card">
      <h2>Appearance</h2>
      <div class="pref-row">
        <div><strong>Display mode</strong><div class="muted small">Warm light mode or dark mode.</div></div>
        <div class="theme-seg" role="group" aria-label="Display mode">
          <button type="button" data-theme="light" aria-pressed="${mode === 'light'}">${ICON('sun')} Light</button>
          <button type="button" data-theme="dark" aria-pressed="${mode === 'dark'}">${ICON('moon')} Dark</button>
        </div>
      </div>
    </section>
    <section class="card"><h2>Notices from the school</h2>${noticeList(d.notices)}</section>
    <section class="card"><h2>Upcoming tests</h2>${upcomingList(d.upcoming)}</section>
    <section class="card"><h2>${d.teachers.length} teacher${d.teachers.length === 1 ? '' : 's'} for ${esc(c.name.split(' ')[0])}</h2>${teacherRows}</section>
    <section class="card"><h2>Student details</h2><div class="list-plain">
      <div class="entry"><span class="muted small">Name</span><br>${esc(d.student.name)}</div>
      <div class="entry"><span class="muted small">Class / Roll / GR</span><br>${esc(c.std)}-${esc(c.section)} · ${esc(c.roll)} · ${esc(c.grNo || '-')}</div>
      ${d.student.parentName ? `<div class="entry"><span class="muted small">Parent</span><br>${esc(d.student.parentName)}</div>` : ''}
      ${d.student.dateOfBirth ? `<div class="entry"><span class="muted small">Date of birth</span><br>${esc(fmtDate(d.student.dateOfBirth))}</div>` : ''}
    </div></section>
    <section class="card"><h2>School</h2><p>${esc(o.school.name)}</p>${o.school.address ? `<p class="muted small">${esc(o.school.address)}</p>` : ''}${o.school.phone ? `<p style="margin:8px 0 0"><a href="tel:${esc(o.school.phone.replace(/[^0-9+]/g, ''))}">Call ${esc(o.school.phone)}</a></p>` : ''}</section>
    ${installPrompt ? '<button class="btn primary block" data-install>Install this app on your phone</button>' : ''}
    <button class="btn block" data-out>Sign out</button>`;
}

let chartsMod = null;
async function drawInsightCharts(d) {
  const r = d.overall;
  if (!r.rows || !r.rows.length || !document.getElementById('ins-radar')) return;
  chartsMod = chartsMod || await import('/js/charts.js');
  const { ensureCharts, makeChart, palette, percentAxis } = chartsMod;
  await ensureCharts();
  const p = palette();
  const subjects = r.subjects;
  makeChart(document.getElementById('ins-radar'), {
    type: subjects.length >= 3 ? 'radar' : 'bar',
    data: { labels: subjects.map(x => x.subject), datasets: [{ label: 'Percentage', data: subjects.map(x => (x.allAbsent ? 0 : x.pct)), backgroundColor: subjects.length >= 3 ? `${p.violet}26` : p.violet, borderColor: p.violet, borderWidth: 2, pointBackgroundColor: p.violet, pointBorderColor: p.surface, pointBorderWidth: 2, pointRadius: 4, maxBarThickness: 24, borderRadius: 4 }] },
    options: subjects.length >= 3
      ? { plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${c.raw}%` } } }, scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent', callback: v => `${v}%` }, grid: { color: p.grid }, angleLines: { color: p.grid }, pointLabels: { color: p.ink, font: { size: 12, weight: '600' } } } } }
      : { plugins: { legend: { display: false } }, scales: { y: percentAxis(p), x: { grid: { display: false } } } }
  });
  const tl = d.insights.timeline || [];
  makeChart(document.getElementById('ins-trend'), {
    type: 'line',
    data: { labels: tl.map(t => t.name), datasets: [
      { label: 'Your child', data: tl.map(t => t.pct), borderColor: p.series1, backgroundColor: p.series1, borderWidth: 2, pointRadius: 4, pointBorderColor: p.surface, pointBorderWidth: 2, tension: 0.25 },
      { label: 'Class average', data: tl.map(t => t.classAvg), borderColor: p.series2, backgroundColor: p.series2, borderWidth: 2, pointRadius: 4, pointBorderColor: p.surface, pointBorderWidth: 2, tension: 0.25 }] },
    options: { interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.raw}%` } } }, scales: { y: percentAxis(p), x: { grid: { display: false }, ticks: { maxRotation: 40, autoSkip: true } } } }
  });
}

const VIEWS = { home: viewHome, marks: viewMarks, attendance: viewAttendance, insights: viewInsights, more: viewMore };

function render(keepScroll) {
  if (!store.overview) return;
  const c = store.overview.children.find(k => k.id === store.childId);
  const d = store.detail[store.childId];
  if (!c || !d) return;
  const tab = TABS.find(t => t.name === route());
  document.body.dataset.module = tab ? tab.module : 'home';
  shell(VIEWS[route()](c, d), c);
  if (route() === 'insights') drawInsightCharts(d).catch(() => { /* charts are optional */ });
  if (keepScroll !== true) window.scrollTo(0, 0);
}

// ------------------------------------------------------------ events

app.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.theme && window.gpsTheme) {
    window.gpsTheme.set(t.dataset.theme);
    render(true);
    return;
  }
  if (t.hasAttribute('data-out')) { signOut(); return; }
  if (t.dataset.child) {
    store.childId = t.dataset.child;
    try { localStorage.setItem(CHILD_KEY, store.childId); } catch { /* ignore */ }
    if (!store.detail[store.childId]) {
      try { await loadDetail(store.childId); } catch (err) { toast(err.message); return; }
    }
    if (route() === 'more') location.hash = '#/home';
    render();
    return;
  }
  if (t.dataset.push) {
    t.disabled = true;
    try {
      if (t.dataset.push === 'on') { await enablePush(); toast('Alerts are on. You will be told when your child is marked absent.', 'good'); } else { await disablePush(); toast('Alerts are off.', 'good'); }
    } catch (err) {
      toast(err.message);
    }
    render(true);
    return;
  }
  if (t.hasAttribute('data-install') && installPrompt) {
    installPrompt.prompt();
    installPrompt = null;
    return;
  }
  if (t.dataset.view) {
    // Open the report card in a new tab so it can be checked without downloading.
    const label = t.innerHTML;
    const win = window.open('', '_blank');
    t.disabled = true;
    t.textContent = 'Opening...';
    try {
      const res = await call(`/child/${encodeURIComponent(store.childId)}/report.pdf?test=${encodeURIComponent(t.dataset.view)}`, { raw: true });
      const url = URL.createObjectURL(await res.blob());
      if (win) { win.location.href = url; } else { window.location.href = url; }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (win) win.close();
      toast(err.message);
    } finally {
      t.disabled = false;
      t.innerHTML = label;
    }
    return;
  }
  if (t.dataset.pdf) {
    const label = t.innerHTML;
    t.disabled = true;
    t.textContent = 'Preparing...';
    try {
      const res = await call(`/child/${encodeURIComponent(store.childId)}/report.pdf${t.dataset.pdf === 'all' ? '' : `?test=${encodeURIComponent(t.dataset.pdf)}`}`, { raw: true });
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const name = (cd.match(/filename="([^"]+)"/) || [])[1] || 'Report_Card.pdf';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (err) {
      toast(err.message);
    } finally {
      t.disabled = false;
      t.innerHTML = label;
    }
  }
});

window.addEventListener('hashchange', async () => { await applyHashChild(); render(); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (route() === 'more') render(); });
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !getToken() || !store.overview) return;
  try { await loadOverview(); await loadDetail(store.childId); render(true); } catch { /* keep what is shown */ }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/parent/sw.js', { scope: '/parent/' }).catch(() => {}));
}

if (getToken()) start(); else renderLogin();
