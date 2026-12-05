import { html, busy, toast, fmtDate, openDialog, closeDialog } from '../ui.js';
import { api, replaceTest, state } from '../data.js';

export function comingPapers(t) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return t.papers.filter(p => !p.date || p.date >= today).sort((x, y) => String(x.date || '9999').localeCompare(String(y.date || '9999')));
}

// "Tell parents about this test": dates and topics go out as a notice and a phone notification.
export function openAnnounce(t, onDone) {
  const coming = comingPapers(t);
  if (!coming.length) { toast('All the dates of this test have already passed.', 'bad'); return; }
  openDialog({
    title: 'Tell parents about this test',
    body: html`<form data-submit="announce-submit">
      <p><strong>${t.name}</strong> · Class ${t.std}. Parents will get a notification on their phone, and this will show in the Parents app under "From the school".</p>
      <ul class="plain-list">${coming.map(p => html`<li><strong>${p.date ? fmtDate(p.date) : 'Date to be announced'}</strong> · ${p.subject}${p.topic ? html` · <em>${p.topic}</em>` : ''}</li>`)}</ul>
      ${coming.some(p => !p.topic) ? html`<p class="muted small">Tip: edit the test to add the topic name for each subject so parents know what to prepare.</p>` : ''}
      ${t.announced ? html`<p class="muted small">Parents were last told on ${new Date(t.announced.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Sending again replaces that notice and notifies them again.</p>` : ''}
      <label class="field"><span>Extra message (optional)</span><textarea name="note" rows="2" maxlength="400" placeholder="e.g. Please bring the geometry box."></textarea></label>
      <div class="form-actions">
        <button type="button" class="btn" data-act="dialog-close">Cancel</button>
        <button type="submit" class="btn primary">Send to parents</button>
      </div>
    </form>`,
    handlers: {
      'announce-submit': form => busy(form.querySelector('[type=submit]'), async () => {
        const res = await api('POST', `/tests/${t.id}/announce`, { note: String(new FormData(form).get('note') || '').trim() });
        if (res.test) replaceTest(res.test);
        if (res.revision) state.data.revision = res.revision;
        closeDialog();
        toast(`Parents informed. ${res.reachable} parent${res.reachable === 1 ? '' : 's'} with a mobile number will be notified.`, 'good');
        if (onDone) onDone();
      }, 'Sending...')
    }
  });
}
