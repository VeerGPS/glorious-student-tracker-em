import { html, mount, fmtDate } from '../ui.js';
import { state, isAdmin } from '../data.js';
import { backLink } from './common.js';
import { openAnnounce, comingPapers } from './announce.js';

const byClass = (a, b) => String(a.std).localeCompare(String(b.std), undefined, { numeric: true });

export default {
  render(ctx) {
    const list = state.data.tests
      .map(t => ({ t, coming: comingPapers(t) }))
      .filter(x => x.coming.length)
      .sort((a, b) => String(a.coming[0].date || '9999').localeCompare(String(b.coming[0].date || '9999')) || byClass(a.t, b.t));

    mount(ctx.main, html`
      ${backLink(isAdmin() ? '#/overview' : '#/home', isAdmin() ? 'School overview' : 'Home')}
      <div class="page-head"><div><h1>Upcoming tests</h1><p>Tell parents the dates and topic names. They get a phone notification and a notice in the Parents app.</p></div></div>
      ${list.length ? list.map(({ t, coming }) => html`
        <div class="card upcoming-card">
          <div class="row between">
            <div>
              <h2>${t.name}</h2>
              <div class="muted small">Class ${t.std} · ${coming.length} paper${coming.length === 1 ? '' : 's'} coming</div>
            </div>
            ${t.announced ? html`<span class="badge good">Parents told ${new Date(t.announced.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>` : html`<span class="badge warn">Parents not told yet</span>`}
          </div>
          <ul class="plain-list">${coming.map(p => html`<li><strong>${p.date ? fmtDate(p.date) : 'Date to be announced'}</strong> · ${p.subject}${p.topic ? html` · <em>${p.topic}</em>` : html` · <span class="muted">no topic yet</span>`}</li>`)}</ul>
          <div class="form-actions">
            <a class="btn small" href="#/marks/${t.id}">Open test</a>
            <button class="btn primary small" data-act="announce" data-id="${t.id}">${t.announced ? 'Tell parents again' : 'Tell parents'}</button>
          </div>
        </div>`) : html`<div class="card"><p class="muted">No upcoming tests. Create a test with its dates and topics, and it will show here.</p></div>`}
    `);
    return {
      announce: el => {
        const t = state.data.tests.find(x => x.id === el.dataset.id);
        if (t) openAnnounce(t, () => ctx.rerender());
      }
    };
  }
};
