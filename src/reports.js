'use strict';

const { grade, round1, rankOf, formatDate } = require('./util');

function markOf(test, studentId, paperId) {
  const row = test.marks && test.marks[studentId];
  if (!row) return null;
  const v = row[paperId];
  return v === undefined || v === null ? null : v;
}

function sortTests(tests) {
  return tests.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.name.localeCompare(b.name));
}

function selectTests(store, std, testIds) {
  let tests = store.filter('tests', t => t.std === std);
  if (Array.isArray(testIds) && testIds.length) tests = tests.filter(t => testIds.includes(t.id));
  return sortTests(tests);
}

function percentOver(studentId, papers) {
  let obt = 0;
  let max = 0;
  papers.forEach(({ test, paper }) => {
    const v = markOf(test, studentId, paper.id);
    if (v === null) return;
    obt += v === 'AB' ? 0 : v;
    max += paper.max;
  });
  return max > 0 ? (obt / max) * 100 : null;
}

function attendanceFor(store, student) {
  let present = 0;
  let absent = 0;
  let leave = 0;
  store.list('attendance').forEach(rec => {
    if (rec.std !== student.std || rec.section !== student.section) return;
    const st = rec.status && rec.status[student.id];
    if (st === 'P') present += 1;
    else if (st === 'A') absent += 1;
    else if (st === 'L') leave += 1;
  });
  const total = present + absent + leave;
  return total ? { present, absent, leave, total, pct: round1((present / total) * 100) } : null;
}

function remarksFor(pct, weak, strong, firstName) {
  if (pct === null) return 'No marks have been entered yet.';
  const weakText = weak.length ? ` Extra practice in ${weak.join(', ')} will help.` : '';
  if (pct >= 85) return `Excellent performance! ${firstName} is doing very well.${strong.length ? ` Outstanding in ${strong.join(', ')}.` : ''} Keep it up.`;
  if (pct >= 70) return `Very good work. ${firstName} has a strong understanding of most subjects.${weakText}`;
  if (pct >= 50) return `Good effort. Regular revision at home will improve results further.${weakText}`;
  if (pct >= 33) return `${firstName} needs to work harder.${weakText} Please encourage daily study at home.`;
  return `${firstName} needs special attention.${weakText} Please meet the class teacher.`;
}

/**
 * Computes a student's report for the chosen tests (all tests of the class when
 * testIds is empty). `peers` defaults to the student's own class and section.
 */
function buildReport(store, student, testIds, options = {}) {
  const tests = options.tests || selectTests(store, student.std, testIds);
  const peers = options.peers || store.filter('students', s => s.std === student.std && s.section === student.section);
  const rows = [];
  const usedPapers = [];

  tests.forEach(test => {
    (test.papers || []).forEach(paper => {
      usedPapers.push({ test, paper });
      const v = markOf(test, student.id, paper.id);
      if (v === null) return;
      const obtained = v === 'AB' ? 0 : v;
      const pct = paper.max > 0 ? (obtained / paper.max) * 100 : 0;
      const peerValues = peers.map(p => markOf(test, p.id, paper.id)).filter(x => typeof x === 'number');
      rows.push({
        testId: test.id,
        test: test.name,
        subject: paper.subject,
        topic: paper.topic || '',
        date: paper.date || test.date || '',
        max: paper.max,
        marks: v,
        pct: round1(pct),
        grade: v === 'AB' ? 'AB' : grade(pct),
        rank: v === 'AB' ? null : rankOf(v, peerValues),
        of: peerValues.length,
        highest: peerValues.length ? Math.max(...peerValues) : null,
        average: peerValues.length ? round1(peerValues.reduce((a, b) => a + b, 0) / peerValues.length) : null
      });
    });
  });

  const obtained = rows.reduce((sum, r) => sum + (r.marks === 'AB' ? 0 : r.marks), 0);
  const max = rows.reduce((sum, r) => sum + r.max, 0);
  const pct = max > 0 ? round1((obtained / max) * 100) : null;

  let rank = null;
  if (pct !== null) {
    const round3 = x => Math.round(x * 1000) / 1000;
    const peerPcts = peers.map(p => percentOver(p.id, usedPapers)).filter(x => x !== null).map(round3);
    rank = { rank: rankOf(round3((obtained / max) * 100), peerPcts), of: peerPcts.length };
  }

  const bySubject = new Map();
  rows.forEach(r => {
    const s = bySubject.get(r.subject) || { subject: r.subject, obtained: 0, max: 0, count: 0, absent: 0 };
    s.obtained += r.marks === 'AB' ? 0 : r.marks;
    s.max += r.max;
    s.count += 1;
    if (r.marks === 'AB') s.absent += 1;
    bySubject.set(r.subject, s);
  });
  const subjects = Array.from(bySubject.values()).map(s => ({
    ...s,
    obtained: round1(s.obtained),
    pct: s.max ? round1((s.obtained / s.max) * 100) : 0,
    allAbsent: s.absent === s.count
  }));
  const weak = subjects.filter(s => !s.allAbsent && s.pct < 40).map(s => s.subject);
  const strong = subjects.filter(s => s.pct >= 80).map(s => s.subject);
  const missed = subjects.filter(s => s.allAbsent).map(s => s.subject);
  const firstName = (student.name || 'Your child').split(' ')[0];

  let title = 'All Tests';
  if (Array.isArray(testIds) && testIds.length === 1 && tests.length === 1) title = tests[0].name;
  else if (Array.isArray(testIds) && testIds.length > 1) title = tests.map(t => t.name).join(', ');

  return {
    student: {
      id: student.id,
      name: student.name,
      std: student.std,
      section: student.section,
      roll: student.roll,
      grNo: student.grNo || '',
      dateOfBirth: student.dateOfBirth || '',
      photo: student.photo || ''
    },
    title,
    tests: tests.map(t => ({ id: t.id, name: t.name, date: t.date })),
    rows,
    total: { obtained: round1(obtained), max, pct, grade: pct === null ? '-' : grade(pct) },
    rank,
    subjects,
    weak,
    strong,
    attendance: options.skipAttendance ? null : attendanceFor(store, student),
    remarks: remarksFor(pct, weak, strong, firstName) + (missed.length ? ` Was absent for the ${missed.join(', ')} test${missed.length > 1 ? 's' : ''}.` : '')
  };
}

// "AI Insights": a plain-language reading of a student's results across tests.
// Everything here is worked out from the school's own marks and attendance.

function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10]) || 'th'}`;
}

const SUBJECT_TIPS = [
  [/math|maths|ganit|arith/i, 'Practise 10 to 15 sums every day, learn tables and formulas by heart, and redo every sum that went wrong in the last test.'],
  [/english/i, 'Read aloud for 15 minutes daily, write five sentences about the day, and revise spellings and grammar from the notebook.'],
  [/hindi|gujarati|sanskrit/i, 'Read one page aloud every day, practise neat handwriting, and write ten new words with their meanings.'],
  [/science|evs|environment/i, 'Revise the diagrams and key words, and ask your child to explain one concept in their own words each day.'],
  [/social|sst|history|geography|civics/i, 'Make short notes for each chapter, practise map work, and revise dates and names in small daily bites.'],
  [/computer|it\b/i, 'Let your child practise on a computer for 15 minutes a day and revise the main terms from the book.']
];

function subjectTip(subject) {
  const hit = SUBJECT_TIPS.find(([re]) => re.test(subject));
  return hit ? hit[1] : 'Revise the chapters for 20 minutes every day and redo the questions that went wrong in the last test.';
}

function daysUntil(isoDate, todayIso) {
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
}

function insightsFor(store, student, options = {}) {
  const tests = selectTests(store, student.std, null);
  const peers = store.filter('students', s => s.std === student.std && s.section === student.section);
  const report = buildReport(store, student, null, { tests, peers });
  const timeline = [];
  const subjectMap = new Map(); // subject -> test points
  let classObt = 0;
  let classMax = 0;

  tests.forEach(t => {
    const one = buildReport(store, student, [t.id], { tests: [t], peers, skipAttendance: true });
    if (!one.rows.length) return;
    let obt = 0;
    let max = 0;
    peers.forEach(p => t.papers.forEach(paper => {
      const v = markOf(t, p.id, paper.id);
      if (v === null) return;
      obt += v === 'AB' ? 0 : v;
      max += paper.max;
    }));
    classObt += obt;
    classMax += max;
    timeline.push({
      id: t.id,
      name: t.name,
      date: t.date,
      pct: one.total.pct,
      classAvg: max ? round1((obt / max) * 100) : null,
      rank: one.rank ? one.rank.rank : null,
      of: one.rank ? one.rank.of : null
    });

    // One point per subject per test (several papers of a subject are added together).
    const perSubject = new Map();
    one.rows.forEach(r => {
      const x = perSubject.get(r.subject) || { obtained: 0, max: 0, avgSum: 0, avgMax: 0, absent: 0, count: 0 };
      x.count += 1;
      if (r.marks === 'AB') x.absent += 1;
      else { x.obtained += r.marks; x.max += r.max; }
      if (r.average !== null && r.marks !== 'AB') { x.avgSum += r.average; x.avgMax += r.max; }
      perSubject.set(r.subject, x);
    });
    perSubject.forEach((x, subject) => {
      if (x.absent === x.count || !x.max) return;
      const list = subjectMap.get(subject) || [];
      list.push({
        test: t.name,
        date: t.date,
        pct: round1((x.obtained / x.max) * 100),
        classPct: x.avgMax ? round1((x.avgSum / x.avgMax) * 100) : null
      });
      subjectMap.set(subject, list);
    });
  });

  const pct = report.total.pct;
  const first = (student.name || 'The student').split(' ')[0];
  const sorted = report.subjects.filter(s => !s.allAbsent).slice().sort((a, b) => b.pct - a.pct);
  const top = sorted[0] || null;
  const focus = sorted.length > 1 ? sorted[sorted.length - 1] : null;
  let tier = 'none';
  let headline = 'Not enough marks yet';
  let message = 'Insights appear once marks are entered for this student.';
  if (pct !== null) {
    if (pct >= 85) {
      tier = 'exceptional';
      headline = 'Exceptional performance';
      message = `${first} is performing at an outstanding level (${pct}%). Suggested: olympiad preparation, advanced problem-solving worksheets, and helping classmates as a peer tutor.`;
    } else if (pct >= 60) {
      tier = 'steady';
      headline = 'Steady foundations';
      message = `${first} shows consistent understanding (${pct}%). Focused revision${focus ? ` in ${focus.subject}` : ''} can lift results into the top band.`;
    } else if (pct >= 40) {
      tier = 'intervention';
      headline = 'Needs targeted support';
      message = `${first} (${pct}%) needs structured daily practice and a weekly check of concepts${focus ? `, starting with ${focus.subject}` : ''}.`;
    } else {
      tier = 'critical';
      headline = 'High-priority support';
      message = `Overall performance is low (${pct}%). A parent-teacher meeting and a personal remedial plan are recommended.`;
    }
  }

  // ---- subject by subject: where the child stands and which way the marks are moving
  const subjectTrends = Array.from(subjectMap.entries()).map(([subject, points]) => {
    points.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const latest = points[points.length - 1];
    const earlier = points.slice(0, -1);
    const base = earlier.length ? earlier.reduce((a, p) => a + p.pct, 0) / earlier.length : null;
    const change = base === null ? null : round1(latest.pct - base);
    const avg = round1(points.reduce((a, p) => a + p.pct, 0) / points.length);
    return {
      subject,
      points,
      latest: latest.pct,
      average: avg,
      change,
      direction: change === null ? 'new' : change >= 5 ? 'up' : change <= -5 ? 'down' : 'steady',
      vsClass: latest.classPct === null ? null : round1(latest.pct - latest.classPct)
    };
  }).sort((a, b) => b.average - a.average);

  // ---- overall against the class
  const classAvg = classMax ? round1((classObt / classMax) * 100) : null;
  const classCompare = pct !== null && classAvg !== null ? { pct, classAvg, diff: round1(pct - classAvg) } : null;

  // ---- rank journey
  const rankTrend = timeline.filter(t => t.rank !== null).map(t => ({ name: t.name, date: t.date, rank: t.rank, of: t.of }));

  // ---- notes (short headlines)
  const notes = [];
  if (timeline.length >= 2) {
    const last = timeline[timeline.length - 1];
    const before = timeline.slice(0, -1);
    const prevAvg = before.reduce((a, t) => a + t.pct, 0) / before.length;
    const diff = round1(last.pct - prevAvg);
    if (diff >= 5) notes.push({ kind: 'up', text: `Improving: ${diff} points better in ${last.name} than in earlier tests.` });
    else if (diff <= -5) notes.push({ kind: 'down', text: `Dropped ${Math.abs(diff)} points in ${last.name} compared with earlier tests.` });
    else notes.push({ kind: 'flat', text: `Results are steady across ${timeline.length} tests.` });
  }
  if (rankTrend.length >= 2) {
    const a = rankTrend[rankTrend.length - 2];
    const b = rankTrend[rankTrend.length - 1];
    if (b.rank < a.rank) notes.push({ kind: 'up', text: `Class rank improved from ${ordinal(a.rank)} to ${ordinal(b.rank)} in ${b.name}.` });
    else if (b.rank > a.rank) notes.push({ kind: 'down', text: `Class rank moved from ${ordinal(a.rank)} to ${ordinal(b.rank)} in ${b.name}.` });
  }
  if (classCompare && Math.abs(classCompare.diff) >= 3) {
    notes.push({ kind: classCompare.diff > 0 ? 'up' : 'down', text: `${Math.abs(classCompare.diff)} points ${classCompare.diff > 0 ? 'above' : 'below'} the class average (${classCompare.classAvg}%).` });
  }
  subjectTrends.filter(s => s.direction === 'down').slice(0, 2).forEach(s => notes.push({ kind: 'down', text: `${s.subject} fell ${Math.abs(s.change)} points in the latest test.` }));
  subjectTrends.filter(s => s.direction === 'up').slice(0, 1).forEach(s => notes.push({ kind: 'up', text: `${s.subject} improved ${s.change} points in the latest test.` }));
  // Attendance is only judged once enough school days have been recorded.
  const att = report.attendance && report.attendance.total >= 10 ? report.attendance : null;
  if (att && att.pct < 75) {
    notes.push({ kind: 'down', text: `Attendance is low (${att.pct}%). Regular attendance will help.` });
  }
  const absentTests = report.rows.filter(r => r.marks === 'AB').length;
  if (absentTests >= 2) notes.push({ kind: 'down', text: `Absent for ${absentTests} test papers.` });

  const strengths = sorted.filter(s => s.pct >= 75).map(s => ({ subject: s.subject, pct: s.pct }));
  const weaknesses = sorted.filter(s => s.pct < 50).map(s => ({ subject: s.subject, pct: s.pct })).reverse();

  // ---- the story, in plain sentences for parents
  const story = [];
  if (pct !== null) {
    let line = `${first} has scored ${pct}% overall`;
    if (classCompare) {
      line += classCompare.diff >= 1 ? `, which is ${classCompare.diff} points above the class average of ${classCompare.classAvg}%`
        : classCompare.diff <= -1 ? `, which is ${Math.abs(classCompare.diff)} points below the class average of ${classCompare.classAvg}%`
          : `, in line with the class average of ${classCompare.classAvg}%`;
    }
    if (report.rank) line += `, and ranks ${ordinal(report.rank.rank)} among ${report.rank.of} students`;
    story.push(`${line}.`);
  }
  if (timeline.length >= 2) {
    const firstT = timeline[0];
    const lastT = timeline[timeline.length - 1];
    const diff = round1(lastT.pct - firstT.pct);
    if (diff >= 3) story.push(`Over the year, results have risen from ${firstT.pct}% in ${firstT.name} to ${lastT.pct}% in ${lastT.name}.`);
    else if (diff <= -3) story.push(`Results have slipped from ${firstT.pct}% in ${firstT.name} to ${lastT.pct}% in ${lastT.name}, so it is worth finding out why.`);
    else story.push(`Results have stayed steady, from ${firstT.pct}% in ${firstT.name} to ${lastT.pct}% in ${lastT.name}.`);
  }
  if (top && focus && top.pct - focus.pct >= 5) {
    story.push(`${top.subject} is the strongest subject (${top.pct}%). ${focus.subject} is the one that needs the most attention (${focus.pct}%).`);
  } else if (top && sorted.length === 1) {
    story.push(`${top.subject} is the only subject with marks so far (${top.pct}%).`);
  } else if (top && focus) {
    story.push(`Marks are well balanced across subjects, from ${focus.pct}% in ${focus.subject} to ${top.pct}% in ${top.subject}.`);
  }
  if (att) {
    if (att.pct >= 90) story.push(`Attendance is excellent at ${att.pct}%.`);
    else if (att.pct >= 75) story.push(`Attendance is ${att.pct}%. Try to keep it above 90%.`);
    else story.push(`Attendance is only ${att.pct}%${pct !== null && pct < 60 ? ', and missed classes are likely holding the marks back' : ''}.`);
  }

  // ---- what a parent can do
  const tips = [];
  const addTip = (title, text) => { if (tips.length < 5 && !tips.some(t => t.title === title)) tips.push({ title, text }); };
  weaknesses.slice(0, 2).forEach(w => {
    const t = subjectTrends.find(x => x.subject === w.subject);
    addTip(`Help with ${w.subject}`, `${first} has ${w.pct}% in ${w.subject}${t && t.vsClass !== null && t.vsClass < 0 ? `, ${Math.abs(t.vsClass)} points below the class average` : ''}. ${subjectTip(w.subject)}`);
  });
  subjectTrends.filter(s => s.direction === 'down' && !weaknesses.some(w => w.subject === s.subject)).slice(0, 1).forEach(s => {
    addTip(`Look into ${s.subject}`, `${s.subject} fell by ${Math.abs(s.change)} points. Ask ${first} to show the corrected answers from the last test and talk to the subject teacher if something is unclear.`);
  });
  if (att && att.pct < 75) addTip('Improve attendance', `${first} attended ${att.pct}% of school days. Regular attendance is the quickest way to improve marks.`);
  if (absentTests >= 1) addTip('Missed test papers', `${first} was absent for ${absentTests} test paper${absentTests > 1 ? 's' : ''}. Please ask the class teacher how the missed work can be covered.`);
  if (tier === 'critical') addTip('Meet the class teacher', `Please meet the class teacher this week to agree a simple plan for ${first}.`);
  if (tier === 'exceptional') addTip('Keep challenging', `${first} can take on olympiad papers, puzzles and extra reading. Praise the effort, not only the marks.`);
  else if (tier === 'steady' && top) addTip('Build on strengths', `${first} is strong in ${top.subject}. Use that confidence to set a goal in ${focus ? focus.subject : 'the weaker subjects'}.`);
  addTip('A daily routine', 'A fixed time for homework, 20 minutes of reading and enough sleep help every subject.');

  // ---- advice for the tests that are coming up
  const upcomingAdvice = [];
  (options.upcoming || []).slice(0, 3).forEach(t => {
    (t.papers || []).forEach(p => {
      const days = options.today ? daysUntil(p.date, options.today) : null;
      if (days === null || days < 0 || days > 45) return;
      const st = subjectTrends.find(x => x.subject.toLowerCase() === String(p.subject).toLowerCase());
      let text;
      if (!st) text = `There are no earlier marks in ${p.subject}, so start revising the whole portion early.`;
      else if (st.latest < 50) text = `${first} scored ${st.latest}% last time in ${p.subject}. Start revising now and practise questions daily.`;
      else if (st.latest < 75) text = `${first} scored ${st.latest}% last time in ${p.subject}. Steady revision can lift this.`;
      else text = `${first} is doing well in ${p.subject} (${st.latest}%). A short revision each day will keep it up.`;
      upcomingAdvice.push({ subject: p.subject, test: t.name, date: p.date, days, topic: p.topic || '', text });
    });
  });
  upcomingAdvice.sort((a, b) => a.days - b.days);

  if (pct === null) tips.length = 0;

  return {
    student: report.student,
    report,
    timeline,
    tier,
    headline,
    message,
    notes,
    strengths,
    weaknesses,
    story,
    tips,
    subjectTrends,
    rankTrend,
    classCompare,
    upcomingAdvice: upcomingAdvice.slice(0, 5),
    topSubject: top ? { subject: top.subject, pct: top.pct } : null,
    focusSubject: focus && focus.pct < (top ? top.pct : 101) ? { subject: focus.subject, pct: focus.pct } : null
  };
}

function describeTests(report) {
  if (!report.tests.length) return '';
  if (report.tests.length === 1) return `${report.tests[0].name} (${formatDate(report.tests[0].date)})`;
  return report.title;
}

module.exports = { buildReport, insightsFor, selectTests, markOf, attendanceFor, describeTests, sortTests };
