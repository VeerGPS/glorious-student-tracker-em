'use strict';

/**
 * Phone notifications for the Parents app (web push).
 * The server makes its own push keys the first time it starts and keeps them in the
 * school settings, so nothing has to be set up by hand.
 */

const crypto = require('crypto');
const { parseMobiles, nowIso } = require('./util');

let webpush;
function lib() {
  if (webpush === undefined) {
    try {
      webpush = require('web-push');
    } catch {
      webpush = null;
    }
  }
  return webpush;
}

class PushService {
  constructor({ store, env = process.env }) {
    this.store = store;
    this.env = env;
    this.ready = false;
    this.publicKey = null;
  }

  async init() {
    const wp = lib();
    if (!wp) {
      console.warn('Phone notifications are off: the "web-push" package is not installed. Run npm install.');
      return;
    }
    let keys = this.env.VAPID_PUBLIC_KEY && this.env.VAPID_PRIVATE_KEY
      ? { publicKey: this.env.VAPID_PUBLIC_KEY, privateKey: this.env.VAPID_PRIVATE_KEY }
      : this.store.settings.vapid;
    if (!keys || !keys.publicKey || !keys.privateKey) {
      keys = wp.generateVAPIDKeys();
      this.store.settings.vapid = keys;
      await this.store.saveSettings();
    }
    wp.setVapidDetails(this.env.VAPID_SUBJECT || 'mailto:gloriouspschool2009@gmail.com', keys.publicKey, keys.privateKey);
    this.publicKey = keys.publicKey;
    this.ready = true;
  }

  idFor(endpoint) {
    return `ps_${crypto.createHash('sha1').update(endpoint).digest('hex')}`;
  }

  async subscribe(mobile, subscription) {
    const ok = subscription && typeof subscription.endpoint === 'string' && /^https:\/\//.test(subscription.endpoint)
      && subscription.endpoint.length < 1000 && subscription.keys && subscription.keys.p256dh && subscription.keys.auth;
    if (!ok) return false;
    const mine = this.store.filter('pushsubs', s => s.mobile === mobile);
    const id = this.idFor(subscription.endpoint);
    if (!mine.some(s => s.id === id) && mine.length >= 6) {
      const oldest = mine.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0];
      await this.store.remove('pushsubs', oldest.id);
    }
    await this.store.put('pushsubs', {
      id,
      mobile,
      subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
      createdAt: nowIso()
    }, { quiet: true });
    return true;
  }

  async unsubscribe(mobile, endpoint) {
    const sub = this.store.get('pushsubs', this.idFor(String(endpoint || '')));
    if (sub && sub.mobile === mobile) await this.store.remove('pushsubs', sub.id);
  }

  async sendTo(mobiles, payload) {
    const wp = lib();
    if (!this.ready || !wp) return 0;
    const subs = this.store.filter('pushsubs', s => mobiles.includes(s.mobile));
    const body = JSON.stringify(payload);
    let sent = 0;
    await Promise.allSettled(subs.map(async s => {
      try {
        await wp.sendNotification(s.subscription, body, { TTL: 12 * 3600, urgency: 'high' });
        sent += 1;
      } catch (err) {
        // The phone no longer wants these (app removed or permission withdrawn).
        if (err && (err.statusCode === 404 || err.statusCode === 410)) await this.store.remove('pushsubs', s.id).catch(() => {});
        else console.warn('Phone notification failed:', err && (err.statusCode || err.message));
      }
    }));
    return sent;
  }

  // "Your child was marked absent today": sent once per child per day.
  async notifyAbsent(student, date) {
    if (!this.ready || student.absentAlertDate === date) return 0;
    const mobiles = parseMobiles(student.mobile);
    if (!mobiles.length) return 0;
    student.absentAlertDate = date;
    this.store.put('students', student, { quiet: true }).catch(() => {});
    const school = (this.store.settings.school && this.store.settings.school.name) || 'School';
    return this.sendTo(mobiles, {
      title: school,
      body: `Dear Glorious Parent, TODAY your child ${student.name} was Marked Absent in the school.`,
      tag: `absent-${student.id}-${date}`,
      url: `/parent/#/attendance?child=${student.id}`,
      childId: student.id
    });
  }
  // "New notice": one notification per parent mobile in the notice's class (or all classes).
  async notifyNotice(notice) {
    if (!this.ready) return 0;
    const school = (this.store.settings.school && this.store.settings.school.name) || 'School';
    const students = this.store.filter('students', s => notice.std === 'all' || s.std === notice.std);
    const mobiles = [...new Set(students.flatMap(s => parseMobiles(s.mobile)))];
    if (!mobiles.length) return 0;
    const text = String(notice.pushBody || notice.body || '').replace(/\s+/g, ' ').trim();
    return this.sendTo(mobiles, {
      title: `${school}: ${notice.title}`,
      body: text.length > 120 ? `${text.slice(0, 117)}...` : text,
      tag: `notice-${notice.id}`,
      url: '/parent/#/home'
    });
  }

  // "Report card sent": one notification per child with marks in the test.
  async notifyReportCards(students, test) {
    if (!this.ready) return 0;
    const school = (this.store.settings.school && this.store.settings.school.name) || 'School';
    const stamp = (test.published && test.published.at) || '';
    let sent = 0;
    const queue = students.slice();
    const worker = async () => {
      while (queue.length) {
        const student = queue.shift();
        const mobiles = parseMobiles(student.mobile);
        if (!mobiles.length) continue;
        sent += await this.sendTo(mobiles, {
          title: school,
          body: `Dear Glorious Parent, the report card of ${student.name} for ${test.name} is now available in the Parents app.`,
          tag: `report-${student.id}-${test.id}-${stamp}`,
          url: `/parent/#/marks?child=${student.id}`,
          childId: student.id
        }).catch(() => 0);
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    return sent;
  }
}

module.exports = { PushService };
