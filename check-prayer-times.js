import crypto from 'node:crypto';
import { isRedisConfigured, loadAllSubscriptions, redisCommand } from './_redis.js';
import { setupVapid, sendToRecord } from './_messages.js';

/*
  Call this every 5 minutes (cron-job.org) with:
    Authorization: Bearer <CRON_SECRET>
  Each subscriber gets, on their own location's prayer times:
    - أذكار الصباح  : Fajr + athkarDelays.morning minutes  (default 20)
    - أذكار المساء  : Asr  + athkarDelays.evening minutes  (default 15)
    - prayer times  : at each adhan          (if prayerNotifs)
    - iqama         : adhan + iqamaDelays[x] (if iqamaNotifs)
  Add ?dry=1 to see what would be sent without sending anything.
*/

const WINDOW_MINS = 15; // a reminder is still sent if the check runs up to 15 min late
const DEFAULT_LOCATION = { lat: 31.2001, lng: 29.9187, tz: 'Africa/Cairo' };
const DEFAULT_ATHKAR_DELAYS = { morning: 20, evening: 15 };
const DEFAULT_IQAMA_DELAYS = { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 };
const PRAYERS = [
  { id: 'fajr', name: 'Fajr' },
  { id: 'dhuhr', name: 'Dhuhr' },
  { id: 'asr', name: 'Asr' },
  { id: 'maghrib', name: 'Maghrib' },
  { id: 'isha', name: 'Isha' }
];

function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.authorization || '');
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function clampMins(raw, fallback, min, max) {
  const hasValue = raw !== null && raw !== undefined && raw !== '';
  const v = hasValue ? Number(raw) : NaN;
  return Number.isFinite(v) && v >= min ? Math.min(max, Math.round(v)) : fallback;
}

function nowIn(tz) {
  const d = new Date();
  const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour').value) % 24;
  const m = Number(parts.find((p) => p.type === 'minute').value);
  return { dateKey, nowMins: h * 60 + m, label: `${h}:${String(m).padStart(2, '0')}` };
}

const toMins = (hhmm) => {
  const [h, m] = String(hhmm || '').trim().split(' ')[0].split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

async function getTimings(loc, dateKey) {
  const cacheKey = `hisn:pt:${loc.lat.toFixed(2)}_${loc.lng.toFixed(2)}_${loc.tz}:${dateKey}`;
  try {
    const cached = await redisCommand(['GET', cacheKey]);
    if (cached) return JSON.parse(cached);
  } catch {}
  const [y, mo, d] = dateKey.split('-');
  const url = `https://api.aladhan.com/v1/timings/${d}-${mo}-${y}` +
    `?latitude=${encodeURIComponent(loc.lat)}&longitude=${encodeURIComponent(loc.lng)}` +
    `&timezonestring=${encodeURIComponent(loc.tz)}&method=5`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`AlAdhan HTTP ${r.status}`);
  const t = (await r.json())?.data?.timings;
  if (!t || !t.Fajr) throw new Error('AlAdhan returned no timings');
  const timings = { Fajr: t.Fajr, Dhuhr: t.Dhuhr, Asr: t.Asr, Maghrib: t.Maghrib, Isha: t.Isha };
  try { await redisCommand(['SET', cacheKey, JSON.stringify(timings), 'EX', '172800']); } catch {}
  return timings;
}

function normLocation(loc) {
  const lat = Number(loc?.lat), lng = Number(loc?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { ...DEFAULT_LOCATION };
  let tz = DEFAULT_LOCATION.tz;
  if (typeof loc.tz === 'string' && loc.tz.trim()) {
    try { Intl.DateTimeFormat(undefined, { timeZone: loc.tz.trim() }); tz = loc.tz.trim(); } catch {}
  }
  return { lat, lng, tz };
}

export default async function handler(req, res) {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });
  if (!isRedisConfigured()) return res.status(503).json({ error: 'Upstash Redis is not configured.' });
  const dry = req.query.dry === '1';
  if (!dry && !setupVapid()) return res.status(503).json({ error: 'VAPID keys are not configured.' });

  const subs = await loadAllSubscriptions();

  // Group subscribers by location so prayer times are fetched once per place per day
  const groups = new Map();
  for (const item of subs) {
    const loc = normLocation(item.location);
    const gk = `${loc.lat.toFixed(2)}_${loc.lng.toFixed(2)}_${loc.tz}`;
    if (!groups.has(gk)) groups.set(gk, { loc, items: [] });
    groups.get(gk).items.push(item);
  }

  const results = [];
  const counts = { sent: 0, already_sent: 0, failed: 0, pruned: 0, due: 0 };
  const places = [];

  for (const [gk, { loc, items }] of groups) {
    const { dateKey, nowMins, label } = nowIn(loc.tz);
    let timings;
    try {
      timings = await getTimings(loc, dateKey);
    } catch (err) {
      results.push({ place: gk, error: String(err.message || err) });
      continue;
    }
    places.push({ place: gk, date: dateKey, now: label, timings, subscribers: items.length });
    const adhan = Object.fromEntries(PRAYERS.map(({ id, name }) => [id, toMins(timings[name])]));

    await Promise.all(items.map(async (item) => {
      const ad = item.athkarDelays || {};
      const iq = item.iqamaDelays || {};
      const due = [];
      if (adhan.fajr != null) due.push({ type: 'morning', at: adhan.fajr + clampMins(ad.morning, DEFAULT_ATHKAR_DELAYS.morning, 0, 240) });
      if (adhan.asr != null) due.push({ type: 'evening', at: adhan.asr + clampMins(ad.evening, DEFAULT_ATHKAR_DELAYS.evening, 0, 240) });
      for (const { id } of PRAYERS) {
        if (adhan[id] == null) continue;
        if (item.prayerNotifs) due.push({ type: id, at: adhan[id] });
        if (item.iqamaNotifs) due.push({ type: `iqama_${id}`, at: adhan[id] + clampMins(iq[id], DEFAULT_IQAMA_DELAYS[id], 1, 60) });
      }

      for (const { type, at } of due) {
        const target = ((at % 1440) + 1440) % 1440;
        const late = (nowMins - target + 1440) % 1440;
        if (late >= WINDOW_MINS) continue;
        counts.due += 1;
        const entry = { type, user: item.key.slice(0, 8), place: gk, at: `${Math.floor(target / 60)}:${String(target % 60).padStart(2, '0')}` };
        if (dry) { results.push({ ...entry, status: 'would_send' }); continue; }
        const sentKey = `hisn:sent:${type}:${item.key}:${dateKey}`;
        const ok = await redisCommand(['SET', sentKey, '1', 'EX', '86400', 'NX']).catch(() => null);
        if (ok !== 'OK') { counts.already_sent += 1; continue; }
        const r = await sendToRecord(item, type);
        if (r === 'failed') await redisCommand(['DEL', sentKey]).catch(() => {}); // retry on the next check
        counts[r] = (counts[r] || 0) + 1;
        results.push({ ...entry, status: r });
      }
    }));
  }

  return res.status(200).json({ ok: true, dry, subscribers: subs.length, places, counts, results });
}
