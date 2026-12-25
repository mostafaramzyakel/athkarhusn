export default async function handler(req, res) {
  // 1. Verify CRON_SECRET
  const auth = req.headers.authorization;
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // 2. Determine location (falls back to Alexandria, Egypt)
  const lat = req.query.lat || '31.2001';
  const lng = req.query.lng || '29.9187';
  const tz = req.query.tz || 'Africa/Cairo';
  const athkarOffsetMins = Number(req.query.offset ?? 30); // minutes after Fajr/Asr for Athkar

  // 3. Get current date & time in the target timezone
  const now = new Date();
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // YYYY-MM-DD

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const curHour = Number(timeParts.find((p) => p.type === 'hour').value);
  const curMin = Number(timeParts.find((p) => p.type === 'minute').value);
  const nowMins = curHour * 60 + curMin;

  // 4. Fetch prayer times by coordinates (AlAdhan API)
  // method=5 is Egyptian General Authority of Survey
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
    const clean = hhmm.split(' ')[0]; // strip any "(EET)" suffix
    const [h, m] = clean.split(':').map(Number);
    return h * 60 + m;
  };

  // 5. All targets: 2 Athkar reminders (+offset) + 5 exact Prayer reminders
  const targets = [
    // Athkar reminders (Fajr + 30 min, Asr + 30 min)
    {
      key: 'morning',
      type: 'morning',
      prayer: 'Fajr',
      targetMins: (toMins(data.timings.Fajr) + athkarOffsetMins) % 1440,
    },
    {
      key: 'evening',
      type: 'evening',
      prayer: 'Asr',
      targetMins: (toMins(data.timings.Asr) + athkarOffsetMins) % 1440,
    },
    // Exact 5 daily prayers
    { key: 'prayer:fajr', type: 'fajr', prayer: 'Fajr', targetMins: toMins(data.timings.Fajr) },
    { key: 'prayer:dhuhr', type: 'dhuhr', prayer: 'Dhuhr', targetMins: toMins(data.timings.Dhuhr) },
    { key: 'prayer:asr', type: 'asr', prayer: 'Asr', targetMins: toMins(data.timings.Asr) },
    { key: 'prayer:maghrib', type: 'maghrib', prayer: 'Maghrib', targetMins: toMins(data.timings.Maghrib) },
    { key: 'prayer:isha', type: 'isha', prayer: 'Isha', targetMins: toMins(data.timings.Isha) },
  ];

  // 6. Upstash Redis REST config
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const locTag = `${Number(lat).toFixed(2)}_${Number(lng).toFixed(2)}`;
  const results = [];

  for (const { key, type, prayer, targetMins } of targets) {
    // Handle midnight wrap-around safely (0–14 minutes past target time)
    const diff = (nowMins - targetMins + 1440) % 1440;
    if (diff >= 15) continue;

    const sentKey = `athkar:sent:${key}:${locTag}:${dateKey}`;

    // Atomic check-and-set in Redis so it only fires once per day (24h expiry)
    const setRes = await fetch(
      `${redisUrl}/set/${encodeURIComponent(sentKey)}/1?EX=86400&NX`,
      { headers: { Authorization: `Bearer ${redisToken}` } }
    );
    const setJson = await setRes.json();
    if (setJson.result !== 'OK') {
      results.push({ key, prayer, status: 'already_sent' });
      continue;
    }

    // Trigger your push sender
    const sendRes = await fetch(
      `https://athkarhusn.vercel.app/api/send-athkar?type=${encodeURIComponent(type)}`,
      { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }
    );
    results.push({ key, prayer, type, status: sendRes.status });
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
      Isha: data.timings.Isha,
    },
    results,
  });
}
