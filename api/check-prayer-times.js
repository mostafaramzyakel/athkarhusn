import {
  isRedisConfigured,
  loadAllSubscriptions,
  redisCommand
} from './_redis.js';

const DEFAULT_IQAMA_DELAYS = {
  fajr: 20,
  dhuhr: 15,
  asr: 15,
  maghrib: 10,
  isha: 15
};

const PRAYERS = [
  { id: 'fajr', name: 'Fajr' },
  { id: 'dhuhr', name: 'Dhuhr' },
  { id: 'asr', name: 'Asr' },
  { id: 'maghrib', name: 'Maghrib' },
  { id: 'isha', name: 'Isha' }
];

function normalizeDelay(raw, fallback) {
  const hasValue = raw !== null && raw !== undefined && raw !== '';
  const val = hasValue ? Number(raw) : NaN;
  return Number.isFinite(val) && val > 0
    ? Math.min(60, Math.max(1, Math.round(val)))
    : fallback;
}

export default async function handler(req, res) {
  // 1. Verify CRON_SECRET
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization;
  if (!secret || auth !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!isRedisConfigured()) {
    return res.status(503).json({ error: 'Upstash Redis is not configured.' });
  }

  // 2. Determine location (falls back to Alexandria, Egypt)
  const lat = req.query.lat || '31.2001';
  const lng = req.query.lng || '29.9187';
  const tz = req.query.tz || 'Africa/Cairo';
  const athkarOffsetMins = Number(req.query.offset ?? 30);

  // 3. Get current date & time in the target timezone
  const now = new Date();
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now); // YYYY-MM-DD

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);

  const curHour = Number(timeParts.find((p) => p.type === 'hour').value) % 24;
  const curMin = Number(timeParts.find((p) => p.type === 'minute').value);
  const nowMins = curHour * 60 + curMin;

  // 4. Fetch prayer times by coordinates (AlAdhan API, method=5 Egyptian Survey)
  const url =
    `https://api.aladhan.com/v1/timings` +
    `?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lng)}` +
    `&timezonestring=${encodeURIComponent(tz)}` +
    `&method=5`;

  const prayerRes = await fetch(url);
  if (!prayerRes.ok) {
    return res.status(502).json({ error: 'Failed to fetch prayer times' });
  }

  const { data } = await prayerRes.json();
  const toMins = (hhmm) => {
    const clean = hhmm.split(' ')[0];
    const [h, m] = clean.split(':').map(Number);
    return h * 60 + m;
  };

  // 5. Broadcast targets: 2 Athkar reminders (+offset) + 5 exact Prayer reminders
  const targets = [
    {
      key: 'morning',
      type: 'morning',
      prayer: 'Fajr',
      targetMins: (toMins(data.timings.Fajr) + athkarOffsetMins) % 1440
    },
    {
      key: 'evening',
      type: 'evening',
      prayer: 'Asr',
      targetMins: (toMins(data.timings.Asr) + athkarOffsetMins) % 1440
    },
    ...PRAYERS.map(({ id, name }) => ({
      key: `prayer:${id}`,
      type: id,
      prayer: name,
      targetMins: toMins(data.timings[name])
    }))
  ];

  const locTag = `${Number(lat).toFixed(2)}_${Number(lng).toFixed(2)}`;
  const results = [];

  for (const { key, type, prayer, targetMins } of targets) {
    const diff = (nowMins - targetMins + 1440) % 1440;
    if (diff >= 15) continue;

    const sentKey = `athkar:sent:${key}:${locTag}:${dateKey}`;
    const setRes = await redisCommand(['SET', sentKey, '1', 'EX', '86400', 'NX']);
    if (setRes !== 'OK') {
      results.push({ key, prayer, status: 'already_sent' });
      continue;
    }

    const sendRes = await fetch(
      `https://athkarhusn.vercel.app/api/send-athkar?type=${encodeURIComponent(type)}`,
      { headers: { Authorization: `Bearer ${secret}` } }
    );
    results.push({ key, prayer, type, status: sendRes.status });
  }

  // 6. Per-user Iqama reminders (only query Redis if any prayer is 1–74 min ago)
  const iqamaCandidates = PRAYERS.map(({ id, name }) => {
    const adhanMins = toMins(data.timings[name]);
    const sinceAdhan = (nowMins - adhanMins + 1440) % 1440;
    return { id, name, adhanMins, sinceAdhan };
  }).filter((p) => p.sinceAdhan >= 1 && p.sinceAdhan < 75);

  if (iqamaCandidates.length > 0) {
    const subs = await loadAllSubscriptions();
    const iqamaSubs = subs.filter((item) => item.iqamaNotifs);

    for (const item of iqamaSubs) {
      const delays = item.iqamaDelays || {};
      for (const { id, name, adhanMins } of iqamaCandidates) {
        const delay = normalizeDelay(delays[id], DEFAULT_IQAMA_DELAYS[id]);
        const targetMins = (adhanMins + delay) % 1440;
        const diff = (nowMins - targetMins + 1440) % 1440;
        if (diff >= 15) continue;

        const sentKey = `athkar:sent:iqama:${id}:${item.key}:${dateKey}`;
        const setRes = await redisCommand(['SET', sentKey, '1', 'EX', '86400', 'NX']);
        if (setRes !== 'OK') {
          results.push({ key: `iqama:${id}`, prayer: name, user: item.key.slice(0, 8), status: 'already_sent' });
          continue;
        }

        const type = `iqama_${id}`;
        const sendRes = await fetch(
          `https://athkarhusn.vercel.app/api/send-athkar?type=${encodeURIComponent(type)}&key=${encodeURIComponent(item.key)}`,
          { headers: { Authorization: `Bearer ${secret}` } }
        );
        results.push({ key: `iqama:${id}`, prayer: name, delay, user: item.key.slice(0, 8), status: sendRes.status });
      }
    }
  }

  return res.status(200).json({
    date: dateKey,
    timezone: tz,
    location: { lat: Number(lat), lng: Number(lng) },
    athkarOffsetMinutes: athkarOffsetMins,
    now: `${curHour}:${String(curMin).padStart(2, '0')}`,
    timings: {
      Fajr: data.timings.Fajr,
      Dhuhr: data.timings.Dhuhr,
      Asr: data.timings.Asr,
      Maghrib: data.timings.Maghrib,
      Isha: data.timings.Isha
    },
    results
  });
}
