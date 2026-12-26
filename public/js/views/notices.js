import { html, mount, busy, toast, confirmDialog, $ } from '../ui.js';
import { api } from '../data.js';
import { state, isAdmin } from '../data.js';
import { backLink } from './common.js';

function dateText(iso) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default {
  async render(ctx) {
    mount(ctx.main, html`<div class="card"><p>Loading notices...</p></div>`);
    let data;
    try {
      data = await api('GET', '/notices');
    } catch (err) {
      mount(ctx.main, html`<div class="card"><p>${err.message}</p></div>`);
      return {};
    }
    const admin = state.me.role === 'admin';

    mount(ctx.main, html`
      ${backLink(isAdmin() ? '#/overview' : '#/home', isAdmin() ? 'School overview' : 'Home')}
      <div class="page-head"><div><h1>Notices for parents</h1><p>Parents see these in the GPS Parents app.</p></div></div>
      <div class="card">
        <h2>New notice</h2>
        <form data-submit="notice-save">
          <label class="field"><span>Send to</span>
            <select name="std" required>
              ${admin ? html`<option value="all">All classes</option>` : ''}
              ${data.classes.map(c => html`<option value="${c}">Class ${c}</option>`)}
            </select>
          </label>
          <label class="field"><span>Title</span><input name="title" maxlength="100" required placeholder="e.g. Parent-teacher meeting on Saturday"></label>
          <label class="field"><span>Notice</span><textarea name="body" rows="4" maxlength="1500" required placeholder="Write the notice for parents"></textarea></label>
          <div class="form-actions"><button class="btn primary" type="submit">Publish notice</button></div>
        </form>
      </div>
      <div class="card">
        <h2>Published notices</h2>
        ${data.notices.length ? data.notices.map(n => html`
          <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px;padding:12px 0;border-top:2px solid var(--border)">
            <div>
              <strong>${n.title}</strong>
              <div class="muted small">${n.std === 'all' ? 'All classes' : `Class ${n.std}`} · ${dateText(n.createdAt)} · ${n.createdByName || ''}</div>
              <p style="white-space:pre-wrap;margin:4px 0 0">${n.body}</p>
            </div>
            ${admin || n.createdBy === state.me.id ? html`<button class="btn small danger" data-act="notice-delete" data-id="${n.id}">Delete</button>` : ''}
          </div>`) : html`<p class="muted">No notices yet.</p>`}
      </div>
    `);

    return {
      'notice-save': form => busy(form.querySelector('[type=submit]'), async () => {
        const body = Object.fromEntries(new FormData(form).entries());
        await api('POST', '/notices', body);
        toast('Notice published. Parents can see it now.', 'good');
        ctx.rerender();
      }, 'Publishing...'),
      'notice-delete': async el => {
        if (!(await confirmDialog('Delete this notice?', 'Parents will no longer see it.', { ok: 'Delete', danger: true }))) return;
        await busy(el, async () => {
          await api('DELETE', `/notices/${el.dataset.id}`);
          toast('Notice deleted.', 'good');
          ctx.rerender();
        });
      }
    };
  }
};
