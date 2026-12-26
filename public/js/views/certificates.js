import { html, mount, busy, toast, icon, downloadBlob, confirmDialog, fmtWhen } from '../ui.js';
import { state, api, refresh, students, classesForUser, fetchFile } from '../data.js';
import { backLink } from './common.js';

// Same rule as the server: an academic year runs April to March.
function sessionFor(iso) {
  const y = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.readAsDataURL(file);
  });
}

// Downloads one student's bonafide certificate. Also used from the Students list.
export async function downloadBonafide(student, { session, date, domicile } = {}) {
  if (!student) return;
  const status = await api('GET', '/certificates/status');
  if (!status.bonafide) {
    toast('Upload the bonafide certificate first: Menu > Certificates.', 'bad');
    return;
  }
  const q = new URLSearchParams({ student: student.id });
  if (session) q.set('session', session);
  if (date) q.set('date', date);
  if (domicile) q.set('domicile', domicile);
  const { blob, fileName } = await fetchFile(`/certificates/bonafide.pdf?${q}`);
  downloadBlob(blob, fileName);
}

const form = { std: null, studentId: '' };

export default {
  async render(ctx) {
    const status = await api('GET', '/certificates/status');
    const classes = classesForUser();
    if (!form.std || !classes.includes(form.std)) form.std = classes[0] || null;
    const list = form.std ? students(form.std).slice().sort((a, b) => a.roll - b.roll) : [];
    if (!list.some(s => s.id === form.studentId)) form.studentId = list[0] ? list[0].id : '';
    const student = list.find(s => s.id === form.studentId) || null;
    const uploaded = status.bonafide;
    const ready = Boolean(uploaded && student && student.parentName);

    mount(ctx.main, html`
      ${backLink('#/overview', 'School overview')}
      <div class="page-head">
        <div><h1>Certificates</h1><p>Official certificates filled in automatically on the school's own template.</p></div>
      </div>

      ${!status.fonts ? html`<div class="banner warn"><span class="grow">The certificate font (Georgia-style) is not installed on this server, so the filled-in text uses Times instead. See <strong>src/assets/fonts/certificate/README.txt</strong>.</span></div>` : ''}

      <div class="card">
        <h2>Bonafide Student Certificate</h2>
        ${uploaded
          ? html`<p>Template: <strong>${uploaded.name}</strong> · uploaded ${fmtWhen(uploaded.uploadedAt)}</p>`
          : html`<p class="muted">Upload the blank certificate once (PDF). After that, any student's certificate is filled in automatically, in the same design.</p>`}
        <div class="row">
          <label class="btn primary">${icon('upload')} ${uploaded ? 'Replace template' : 'Upload template (PDF)'}<input type="file" accept="application/pdf,.pdf" class="sr-only" data-change="cert-file"></label>
          ${uploaded ? html`<button class="btn danger" data-act="cert-remove">Remove template</button>` : ''}
        </div>
      </div>

      <div class="card">
        <h2>Make a certificate</h2>
        ${!uploaded ? html`<p class="muted">Upload the template above first.</p>` : ''}
        ${!classes.length ? html`<p class="muted">Add classes and students first.</p>` : html`
          <div class="inline-fields">
            <label class="field"><span>Class</span>
              <select data-change="cert-class">${classes.map(c => html`<option value="${c}" ${c === form.std ? 'selected' : ''}>Class ${c}</option>`)}</select>
            </label>
            <label class="field"><span>Student</span>
              <select data-change="cert-student">${list.map(s => html`<option value="${s.id}" ${s.id === form.studentId ? 'selected' : ''}>${s.roll}. ${s.name}</option>`)}</select>
            </label>
          </div>
          ${student && !student.parentName ? html`<div class="banner warn">${student.name} has no parent / guardian name yet. Add it in Students &gt; Edit before making the certificate.</div>` : ''}
          <div class="inline-fields">
            <label class="field"><span>Academic year</span><input name="session" value="${sessionFor(state.data.today)}" pattern="\\d{4}-\\d{2}" placeholder="2026-27"></label>
            <label class="field"><span>Date of issue</span><input name="date" type="date" value="${state.data.today}" max="${state.data.today}"></label>
            <label class="field"><span>Domicile state</span><input name="domicile" value="${student && student.domicile ? student.domicile : ''}" placeholder="Gujarat"></label>
          </div>
          <button class="btn primary" data-act="cert-download" ${ready ? '' : 'disabled'}>${icon('download')} Download certificate (PDF)</button>
        `}
      </div>
    `);

    const readValues = () => ({
      session: ctx.main.querySelector('input[name=session]')?.value.trim() || '',
      date: ctx.main.querySelector('input[name=date]')?.value || '',
      domicile: ctx.main.querySelector('input[name=domicile]')?.value.trim() || ''
    });

    return {
      'cert-class': el => { form.std = el.value; form.studentId = ''; ctx.rerender(); },
      'cert-student': el => { form.studentId = el.value; ctx.rerender(); },
      'cert-file': async el => {
        const file = el.files && el.files[0];
        if (!file) return;
        if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
          toast('Choose a PDF file.', 'bad');
          return;
        }
        try {
          const dataBase64 = await readFileBase64(file);
          await api('PUT', '/certificates/bonafide/template', { name: file.name, dataBase64 });
          toast('Certificate template saved.', 'good');
          ctx.rerender();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
      'cert-remove': async el => {
        const ok = await confirmDialog('Remove the certificate template?', 'Certificates cannot be made until a new template is uploaded.', { ok: 'Remove', danger: true });
        if (!ok) return;
        await busy(el, async () => {
          await api('DELETE', '/certificates/bonafide/template');
          toast('Template removed.');
          ctx.rerender();
        });
      },
      'cert-download': el => busy(el, async () => {
        const v = readValues();
        if (!/^\d{4}-\d{2}$/.test(v.session)) {
          toast('Enter the academic year like 2026-27.', 'bad');
          return;
        }
        await downloadBonafide(state.data.students.find(s => s.id === form.studentId), v);
      }, 'Preparing...')
    };
  }
};
