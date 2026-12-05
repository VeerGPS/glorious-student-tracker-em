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

function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 3500);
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

function ICON(name) {
  const p = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    marks: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 9h18"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'
  }[name];
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
}

function route() {
  const name = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
  return ['home', 'marks', 'attendance', 'insights', 'more'].includes(name) ? name : 'home';
}

// ------------------------------------------------------------ sign in

function renderLogin(message = '') {
  app.innerHTML = `
    <div class="welcome"><div class="panel">
      <div class="logo"><img src="/img/logo.png" alt=""></div>
      <h1>GPS Parents</h1>
      <p class="sub muted">Glorious Public School</p>
      ${message ? `<div class="err" role="alert">${esc(message)}</div>` : ''}
      <form id="login" autocomplete="off">
        <label class="f"><span>Your mobile number (registered with the school)</span><input name="mobile" inputmode="numeric" autocomplete="tel" placeholder="10-digit mobile number" required></label>
        <label class="f"><span>Child's full name</span><input name="name" autocomplete="off" placeholder="As written on the school records" required></label>
        <div class="row2">
          <label class="f"><span>GR number</span><input name="gr" autocomplete="off" required></label>
          <label class="f"><span>Roll number</span><input name="roll" inputmode="numeric" autocomplete="off" required></label>
        </div>
        <button class="btn primary block" type="submit">See my children</button>
        <p class="muted small" style="margin-top:12px;text-align:center">Enter the details of any one child. If you have more children in the school with the same mobile number, they all appear together.</p>
      </form>
    </div></div>`;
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
  app.innerHTML = '<div class="welcome"><div class="panel"><p class="sub muted">Loading...</p></div></div>';
  try {
    await loadOverview();
    await loadDetail(store.childId);
    render();
  } catch (err) {
    if (getToken()) {
      app.innerHTML = `<div class="welcome"><div class="panel"><div class="err">${esc(err.message)}</div><button class="btn primary block" id="retry">Try again</button></div></div>`;
      document.getElementById('retry').addEventListener('click', start);
    }
  }
}

// ------------------------------------------------------------ views

function shell(body) {
  const o = store.overview;
  const tab = (name, label, icon) => `<a href="#/${name}" ${route() === name ? 'aria-current="page"' : ''}>${ICON(icon)}${label}</a>`;
  const kids = o.children.length > 1
    ? `<div class="kids" role="group" aria-label="Choose child">${o.children.map(c => `<button class="kid" data-child="${esc(c.id)}" aria-pressed="${c.id === store.childId}">${esc(c.name.split(' ')[0])} · ${esc(c.std)}-${esc(c.section)}</button>`).join('')}</div>`
    : '';
  app.innerHTML = `
    <header class="top"><div class="line"><div class="school"><strong>${esc(o.school.name)}</strong><span>Parents app</span></div><button class="out" data-out>Sign out</button></div>${kids}</header>
    <main>${body}</main>
    <nav class="tabs" aria-label="Main">${tab('home', 'Home', 'home')}${tab('marks', 'Marks', 'marks')}${tab('attendance', 'Attendance', 'cal')}${tab('insights', 'Insights', 'spark')}${tab('more', 'More', 'more')}</nav>`;
}

function tiles(c) {
  const att = c.attendance;
  return `<div class="tiles">
    <div class="tile ${tone(c.pct)}"><b>${pctText(c.pct)}</b><span>Overall marks</span></div>
    <div class="tile"><b>${esc(c.grade || '-')}</b><span>Grade</span></div>
    <div class="tile"><b>${c.rank ? `${c.rank.rank}<small class="muted" style="font-size:.9rem"> / ${c.rank.of}</small>` : '-'}</b><span>Class rank</span></div>
    <div class="tile ${att ? tone(att.pct) : ''}"><b>${att ? pctText(att.pct) : '-'}</b><span>Attendance</span></div>
  </div>`;
}

function noticeList(list, limit) {
  const items = list.slice(0, limit || list.length);
  if (!items.length) return '<p class="empty">No notices from the school yet.</p>';
  return `<div class="list">${items.map(n => `<div class="item notice"><h3>${esc(n.title)}</h3><span class="muted small">${esc(fmtDate(n.createdAt.slice(0, 10)))} · ${n.std === 'all' ? 'All classes' : `Class ${esc(n.std)}`}</span><p>${esc(n.body)}</p></div>`).join('')}</div>`;
}

function upcomingList(list, limit) {
  const items = list.slice(0, limit || list.length);
  if (!items.length) return '<p class="empty">No upcoming tests have been announced.</p>';
  return `<div class="list">${items.map(t => `<div class="item"><h3>${esc(t.name)} <span class="pill warn">${esc(fmtDate(t.date))}</span></h3>
    <div class="wrap"><table><tbody>${t.papers.map(p => `<tr><td><strong>${esc(p.subject)}</strong>${p.topic ? `<div class="muted small">${esc(p.topic)}</div>` : ''}</td><td class="r nowrap">${esc(fmtDay(p.date))}</td><td class="r muted">${esc(p.max)} marks</td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>`;
}

function viewHome(c, d) {
  const o = store.overview;
  const multi = o.children.length > 1
    ? `<section class="card"><h2>Your children</h2><div class="list">${o.children.map(k => `<div class="item"><button class="btn small" data-child="${esc(k.id)}" style="float:right">Open</button><h3>${esc(k.name)}</h3><span class="muted small">Class ${esc(k.std)}-${esc(k.section)} · Marks ${pctText(k.pct)} · Attendance ${k.attendance ? pctText(k.attendance.pct) : '-'}</span></div>`).join('')}</div></section>`
    : '';
  return `
    <section class="card hero"><div class="avatar" aria-hidden="true">${esc(initials(c.name))}</div><div><h1>${esc(c.name)}</h1><p>Class ${esc(c.std)}-${esc(c.section)} · Roll ${esc(c.roll)}${c.grNo ? ` · GR ${esc(c.grNo)}` : ''}</p></div></section>
    ${tiles(c)}
    <section class="card"><h2>Next tests</h2>${upcomingList(d.upcoming, 2)}</section>
    <section class="card"><h2>From the school</h2>${noticeList(d.notices, 3)}${d.notices.length > 3 ? '<p style="margin-top:10px"><a href="#/more">See all notices</a></p>' : ''}</section>
    <button class="btn primary block" data-pdf="all">Download full report card (PDF)</button>
    ${multi}`;
}

function testBlock(t) {
  const r = t.report;
  return `<details class="test"><summary><span>${esc(t.name)}<span class="muted small" style="display:block;font-weight:400">${esc(fmtDate(t.date))}</span></span><span class="pill ${tone(r.total.pct)}">${pctText(r.total.pct)} · ${esc(r.total.grade)}</span></summary>
    <div class="wrap" style="margin-top:8px"><table><thead><tr><th>Subject</th><th class="r">Marks</th><th class="c">Grade</th><th class="r">Class avg</th><th class="c">Rank</th></tr></thead><tbody>
    ${r.rows.map(x => `<tr><td><strong>${esc(x.subject)}</strong>${x.topic ? `<div class="muted small">${esc(x.topic)}</div>` : ''}</td>
      <td class="r nowrap">${x.marks === 'AB' ? '<span class="pill bad">Absent</span>' : `<strong>${esc(x.marks)}</strong> <span class="muted">/ ${esc(x.max)}</span>`}</td>
      <td class="c">${esc(x.grade)}</td><td class="r num">${x.average === null ? '-' : esc(x.average)}</td><td class="c num">${x.rank ? `${x.rank}/${x.of}` : '-'}</td></tr>`).join('')}
    </tbody><tfoot><tr><th>Total</th><th class="r">${esc(r.total.obtained)} / ${esc(r.total.max)}</th><th></th><th></th><th class="c">${r.rank ? `${r.rank.rank}/${r.rank.of}` : '-'}</th></tr></tfoot></table></div>
    <p style="margin-top:10px"><button class="btn small" data-pdf="${esc(t.id)}">Download this test (PDF)</button></p></details>`;
}

function viewMarks(c, d) {
  const o = d.overall;
  const subs = o.subjects.map(s => `<div class="mrow"><span>${esc(s.subject)}</span><div class="bar ${barClass(s.pct)}"><i style="width:${Math.max(2, Math.min(100, s.pct))}%"></i></div><b class="r num">${s.allAbsent ? 'AB' : `${s.pct}%`}</b></div>`).join('');
  return `
    ${tiles(c)}
    <section class="card"><h2>Subjects (all tests)</h2>${subs || '<p class="empty">No marks have been entered yet.</p>'}</section>
    <section class="card"><h2>Test by test</h2>${d.tests.length ? d.tests.map(testBlock).join('') : '<p class="empty">No marks have been entered yet.</p>'}</section>
    <section class="card"><h2>Teacher's remark</h2><p>${esc(o.remarks)}</p></section>
    <button class="btn primary block" data-pdf="all">Download full report card (PDF)</button>`;
}

function ringSvg(pct) {
  const r = 52; const circ = 2 * Math.PI * r; const v = Math.max(0, Math.min(100, pct || 0));
  const color = pct >= 75 ? '#15803d' : pct >= 60 ? '#b45309' : '#be123c';
  return `<svg class="ring" viewBox="0 0 132 132" role="img" aria-label="Attendance ${pctText(pct)}"><circle cx="66" cy="66" r="${r}" fill="none" stroke="#ece7da" stroke-width="13"/><circle cx="66" cy="66" r="${r}" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round" stroke-dasharray="${(circ * v / 100).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 66 66)"/><text x="66" y="73" text-anchor="middle" font-size="24" font-weight="800" fill="#1f2933">${esc(pctText(pct))}</text></svg>`;
}

function viewAttendance(c, d) {
  const a = c.attendance;
  if (!a) return '<section class="card"><p class="empty">Attendance has not been taken yet.</p></section>';
  const att = d.attendance;
  return `
    <section class="card">${ringSvg(a.pct)}
      <div class="tiles" style="margin-top:12px"><div class="tile good"><b>${a.present}</b><span>Present days</span></div><div class="tile ${a.absent ? 'bad' : ''}"><b>${a.absent}</b><span>Absent days</span></div><div class="tile"><b>${a.leave}</b><span>Leave days</span></div><div class="tile"><b>${a.total}</b><span>School days recorded</span></div></div>
      ${a.pct < 75 ? '<p class="err" style="margin:12px 0 0">Attendance is below 75%. Regular attendance helps your child learn better.</p>' : ''}
    </section>
    <section class="card"><h2>Month by month</h2>${att.months.map(m => `<div class="mrow" style="grid-template-columns:110px 1fr 52px"><span>${esc(fmtMonth(m.month))}</span><div class="bar ${m.pct < 60 ? 'low' : m.pct < 75 ? 'mid' : ''}"><i style="width:${Math.max(2, m.pct || 0)}%"></i></div><b class="r num">${pctText(m.pct)}</b></div>`).join('')}</section>
    <section class="card"><h2>Days missed</h2>${att.missed.length ? `<div class="list">${att.missed.map(m => `<div class="item" style="display:flex;justify-content:space-between"><span>${esc(fmtDay(m.date))}</span><span class="pill ${m.status === 'A' ? 'bad' : 'warn'}">${m.status === 'A' ? 'Absent' : 'Leave'}</span></div>`).join('')}</div>` : '<p class="empty">No days missed. Well done!</p>'}</section>`;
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
  const dots = timeline.map((t, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(t.pct).toFixed(1)}" r="4" fill="#0f766e"/><text x="${x(i).toFixed(1)}" y="${(y(t.pct) - 8).toFixed(1)}" text-anchor="middle" font-size="10" fill="#1f2933">${esc(Math.round(t.pct))}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Marks trend across tests"><line x1="${px}" x2="${W - px}" y1="${y(0)}" y2="${y(0)}" stroke="#e4dfd3"/><line x1="${px}" x2="${W - px}" y1="${y(50)}" y2="${y(50)}" stroke="#eee9dc"/>${line('classAvg', '#9aa5b1', true)}${line('pct', '#0f766e')}${dots}</svg>
    <p class="muted small"><span style="color:#0f766e">&#9632;</span> Your child &nbsp; <span style="color:#9aa5b1">&#9632;</span> Class average (dashed)</p>`;
}

function viewInsights(c, d) {
  const i = d.insights;
  const subj = (list, cls) => list.length ? `<div class="chips">${list.map(s => `<span class="pill ${cls}">${esc(s.subject)} ${esc(s.pct)}%</span>`).join('')}</div>` : '<p class="muted small" style="margin-top:6px">None yet.</p>';
  return `
    <section class="card insight ${esc(i.tier)}"><h2>${esc(i.headline)}</h2><p>${esc(i.message)}</p></section>
    <section class="card"><h2>Progress across tests</h2>${trendSvg(i.timeline || [])}</section>
    ${(i.notes || []).length ? `<section class="card"><h2>What we noticed</h2><div class="list">${i.notes.map(n => `<div class="item">${n.kind === 'up' ? '&#8599;' : n.kind === 'down' ? '&#8600;' : '&#8594;'} ${esc(n.text)}</div>`).join('')}</div></section>` : ''}
    <section class="card"><h2>Strong subjects</h2>${subj(i.strengths || [], 'good')}<h2 style="margin-top:14px">Needs more practice</h2>${subj(i.weaknesses || [], 'bad')}</section>
    <p class="muted small" style="text-align:center">These insights are generated automatically from your child's marks and attendance.</p>`;
}

function viewMore(c, d) {
  const o = store.overview;
  const teacherRows = d.teachers.length
    ? `<div class="list">${d.teachers.map(t => `<div class="item"><h3>${esc(t.name)}</h3><span class="muted small">${t.subjects.length ? esc(t.subjects.join(', ')) : 'Class teacher'}</span></div>`).join('')}</div>`
    : '<p class="empty">Teacher details are not available yet.</p>';
  return `
    <section class="card"><h2>Notices from the school</h2>${noticeList(d.notices)}</section>
    <section class="card"><h2>Upcoming tests</h2>${upcomingList(d.upcoming)}</section>
    <section class="card"><h2>${d.teachers.length} teacher${d.teachers.length === 1 ? '' : 's'} for ${esc(c.name.split(' ')[0])}</h2>${teacherRows}</section>
    <section class="card"><h2>Student details</h2><div class="list">
      <div class="item"><span class="muted small">Name</span><br>${esc(d.student.name)}</div>
      <div class="item"><span class="muted small">Class / Roll / GR</span><br>${esc(c.std)}-${esc(c.section)} · ${esc(c.roll)} · ${esc(c.grNo || '-')}</div>
      ${d.student.parentName ? `<div class="item"><span class="muted small">Parent</span><br>${esc(d.student.parentName)}</div>` : ''}
      ${d.student.dateOfBirth ? `<div class="item"><span class="muted small">Date of birth</span><br>${esc(fmtDate(d.student.dateOfBirth))}</div>` : ''}
    </div></section>
    <section class="card"><h2>School</h2><p>${esc(o.school.name)}</p>${o.school.address ? `<p class="muted small">${esc(o.school.address)}</p>` : ''}${o.school.phone ? `<p style="margin-top:8px"><a href="tel:${esc(o.school.phone.replace(/[^0-9+]/g, ''))}">Call ${esc(o.school.phone)}</a></p>` : ''}</section>
    ${installPrompt ? '<button class="btn block" data-install>Install this app on your phone</button>' : ''}
    <button class="btn block" data-out>Sign out</button>`;
}

const VIEWS = { home: viewHome, marks: viewMarks, attendance: viewAttendance, insights: viewInsights, more: viewMore };

function render(keepScroll) {
  if (!store.overview) return;
  const c = store.overview.children.find(k => k.id === store.childId);
  const d = store.detail[store.childId];
  if (!c || !d) return;
  shell(VIEWS[route()](c, d));
  if (keepScroll !== true) window.scrollTo(0, 0);
}

// ------------------------------------------------------------ events

app.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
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
  if (t.hasAttribute('data-install') && installPrompt) {
    installPrompt.prompt();
    installPrompt = null;
    return;
  }
  if (t.dataset.pdf) {
    const label = t.textContent;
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
      t.textContent = label;
    }
  }
});

window.addEventListener('hashchange', () => render());
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (route() === 'more') render(); });
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !getToken() || !store.overview) return;
  try { await loadOverview(); await loadDetail(store.childId); render(true); } catch { /* keep what is shown */ }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/parent/sw.js', { scope: '/parent/' }).catch(() => {}));
}

if (getToken()) start(); else renderLogin();
