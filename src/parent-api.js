'use strict';

/**
 * API for the separate Parents app (served at /parent/ and on parent.<your-domain>).
 * A parent signs in once with the mobile number, the child's full name, GR number and
 * roll number. After that they see every child registered with the same mobile number.
 * Parent tokens only work here: the staff API rejects them.
 */

const express = require('express');
const { signToken, verifyToken, RateLimiter } = require('./auth');
const { cleanText, normRoll, parseMobiles, sameName, todayIso, nowIso, round1 } = require('./util');
const { buildReport, insightsFor, sortTests } = require('./reports');
const { renderReportCards, reportFileName } = require('./pdf');

function createParentApi({ store, config = {}, HttpError, push }) {
  const api = express.Router();
  const ipLimiter = new RateLimiter(20, 15 * 60000);
  const mobileLimiter = new RateLimiter(10, 15 * 60000);

  api.use(express.json({ limit: '50kb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use((req, res, next) => {
    if (store.ready) return next();
    return res.status(503).json({ error: 'The school database is starting up. Please try again in a moment.' });
  });

  const secret = () => config.sessionSecret || store.settings.tokenSecret;
  const norm = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  function childrenOf(mobile) {
    return store.filter('students', s => parseMobiles(s.mobile).includes(mobile))
      .sort((a, b) => (parseInt(a.std, 10) - parseInt(b.std, 10)) || String(a.section).localeCompare(String(b.section)) || a.roll - b.roll);
  }

  function authenticate(req, res, next) {
    const header = req.get('authorization') || '';
    const payload = header.startsWith('Bearer ') ? verifyToken(header.slice(7), secret()) : null;
    if (!payload || payload.r !== 'parent' || !payload.m) throw new HttpError(401, 'Please sign in again.', { code: 'AUTH' });
    req.mobile = payload.m;
    req.children = childrenOf(payload.m);
    if (!req.children.length) throw new HttpError(401, 'Please sign in again.', { code: 'AUTH' });
    next();
  }

  function childOf(req) {
    const child = req.children.find(c => c.id === req.params.id);
    if (!child) throw new HttpError(404, 'This student is not linked to your mobile number.');
    return child;
  }

  // ------------------------------------------------------------ sign in

  api.post('/login', async (req, res) => {
    if (!ipLimiter.hit(req.ip)) throw new HttpError(429, 'Too many attempts. Please wait 15 minutes and try again.');
    const body = req.body || {};
    const mobile = parseMobiles(body.mobile)[0];
    const name = cleanText(body.name, 80);
    const gr = norm(body.gr);
    const roll = normRoll(body.roll);
    if (!mobile || !name || !gr || !roll) throw new HttpError(400, "Enter your mobile number, the child's full name, GR number and roll number.");
    if (!mobileLimiter.hit(mobile)) throw new HttpError(429, 'Too many attempts. Please wait 15 minutes and try again.');
    const match = childrenOf(mobile).find(s => s.roll === roll && norm(s.grNo) === gr && sameName(s.name, name));
    if (!match) {
      throw new HttpError(404, 'These details do not match the school records. Check the spelling of the name, the GR number, the roll number and the mobile number registered with the school.');
    }
    // Remember the sign-in on every child of this mobile number (for the office report).
    const stamp = nowIso();
    await Promise.all(childrenOf(mobile).map(s => {
      s.parentFirstLoginAt = s.parentFirstLoginAt || stamp;
      s.parentLastLoginAt = stamp;
      s.parentLoginCount = (s.parentLoginCount || 0) + 1;
      return store.put('students', s, { quiet: true }).catch(() => {});
    }));
    res.json({ token: signToken({ r: 'parent', m: mobile }, secret()) });
  });

  api.use(authenticate);

  // ------------------------------------------------------------ data

  function noticesFor(stds) {
    return store.list('notices')
      .filter(n => n.std === 'all' || stds.includes(n.std))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 40)
      .map(n => ({ id: n.id, title: n.title, body: n.body, std: n.std, createdAt: n.createdAt, by: n.createdByName || 'School' }));
  }

  function upcomingFor(student) {
    const today = todayIso();
    return sortTests(store.filter('tests', t => t.std === student.std))
      .map(t => ({
        id: t.id,
        name: t.name,
        date: t.date,
        papers: (t.papers || [])
          .map(p => ({ subject: p.subject, topic: p.topic || '', date: p.date || t.date, max: p.max }))
          .filter(p => p.date >= today)
          .sort((a, b) => a.date.localeCompare(b.date))
      }))
      .filter(t => t.papers.length)
      .map(t => ({ ...t, date: t.papers[0].date }));
  }

  function summaryOf(student) {
    const tests = sortTests(store.filter('tests', t => t.std === student.std));
    const peers = store.filter('students', s => s.std === student.std && s.section === student.section);
    const overall = buildReport(store, student, null, { tests, peers });
    return {
      id: student.id,
      name: student.name,
      std: student.std,
      section: student.section,
      roll: student.roll,
      grNo: student.grNo || '',
      pct: overall.total.pct,
      grade: overall.total.grade,
      rank: overall.rank,
      attendance: overall.attendance,
      upcoming: upcomingFor(student).slice(0, 3)
    };
  }

  api.get('/overview', (req, res) => {
    // Note when the parent last opened the app (at most once an hour per child).
    const seen = nowIso();
    req.children.forEach(c => {
      if (c.parentLastSeenAt && Date.now() - Date.parse(c.parentLastSeenAt) < 3600000) return;
      c.parentLastSeenAt = seen;
      store.put('students', c, { quiet: true }).catch(() => {});
    });
    const stds = req.children.map(c => c.std);
    res.json({
      school: { name: store.settings.school.name, address: store.settings.school.address || '', phone: store.settings.school.phone || '' },
      today: todayIso(),
      children: req.children.map(summaryOf),
      notices: noticesFor(stds)
    });
  });

  function attendanceDetail(student) {
    const records = store.list('attendance')
      .filter(r => r.std === student.std && r.section === student.section && r.status && r.status[student.id])
      .sort((a, b) => a.date.localeCompare(b.date));
    const months = new Map();
    const missed = [];
    records.forEach(r => {
      const st = r.status[student.id];
      const m = months.get(r.date.slice(0, 7)) || { month: r.date.slice(0, 7), present: 0, absent: 0, leave: 0 };
      if (st === 'P') m.present += 1;
      else if (st === 'A') m.absent += 1;
      else if (st === 'L') m.leave += 1;
      months.set(m.month, m);
      if (st === 'A' || st === 'L') missed.push({ date: r.date, status: st });
    });
    const monthList = Array.from(months.values()).map(m => {
      const total = m.present + m.absent + m.leave;
      return { ...m, total, pct: total ? round1((m.present / total) * 100) : null };
    }).reverse();
    return { months: monthList, missed: missed.reverse().slice(0, 60) };
  }

  // Report cards the school has sent to the parent portal for this child.
  function reportCardsFor(student) {
    return store.filter('tests', t => t.std === student.std && t.published)
      .filter(t => t.marks && t.marks[student.id] && Object.values(t.marks[student.id]).some(v => v !== undefined && v !== null))
      .map(t => ({ id: t.id, name: t.name, date: t.date, publishedAt: t.published.at, template: t.published.template }))
      .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  }

  api.get('/child/:id', (req, res) => {
    const student = childOf(req);
    const tests = sortTests(store.filter('tests', t => t.std === student.std));
    const peers = store.filter('students', s => s.std === student.std && s.section === student.section);
    const overall = buildReport(store, student, null, { tests, peers });
    const byTest = tests
      .map(t => ({ id: t.id, name: t.name, date: t.date, report: buildReport(store, student, [t.id], { tests: [t], peers, skipAttendance: true }) }))
      .filter(t => t.report.rows.length)
      .reverse();
    const upcoming = upcomingFor(student);
    const { report: _skip, ...insights } = insightsFor(store, student, { upcoming, today: todayIso() });
    const teachers = store.filter('teachers', t => t.status === 'active' && (t.classes || []).includes(student.std))
      .map(t => ({ name: t.name, subjects: t.subjects || [] }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({
      student: { ...overall.student, parentName: student.parentName || '' },
      overall,
      tests: byTest,
      insights,
      attendance: attendanceDetail(student),
      upcoming,
      reportCards: reportCardsFor(student),
      teachers,
      notices: noticesFor([student.std])
    });
  });

  api.get('/child/:id/report.pdf', (req, res) => {
    const student = childOf(req);
    const testId = typeof req.query.test === 'string' && req.query.test !== 'all' ? req.query.test : null;
    let options = { template: 'modern', heading: 'PROGRESS REPORT / RESULT CARD' };
    if (testId) {
      // A single test's report card is available only after the teacher has sent it.
      const test = store.get('tests', testId);
      if (!test || test.std !== student.std || !test.published) {
        throw new HttpError(403, 'The school has not sent this report card yet.');
      }
      options = { template: test.published.template, heading: test.published.heading || options.heading };
    }
    const report = buildReport(store, student, testId ? [testId] : null);
    const pdf = renderReportCards([report], store.settings.school, options);
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `attachment; filename="${reportFileName(report)}"`);
    res.send(pdf);
  });

  // ------------------------------------------------------------ phone notifications

  api.get('/push/key', (req, res) => {
    res.json({ enabled: Boolean(push && push.ready), publicKey: push && push.ready ? push.publicKey : null });
  });

  api.post('/push/subscribe', async (req, res) => {
    if (!push || !push.ready) throw new HttpError(503, 'Phone notifications are not available right now.');
    const ok = await push.subscribe(req.mobile, (req.body || {}).subscription);
    if (!ok) throw new HttpError(400, 'This phone could not be registered for notifications.');
    res.json({ ok: true });
  });

  api.post('/push/unsubscribe', async (req, res) => {
    if (push) await push.unsubscribe(req.mobile, (req.body || {}).endpoint);
    res.json({ ok: true });
  });

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  api.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request could not be read.' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    console.error('Parent API error:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return api;
}

module.exports = { createParentApi };
