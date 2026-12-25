export default async function handler(req, res) {
  // 1. Verify CRON_SECRET
  const auth = req.headers.authorization;
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // 2. Get current date & time in Africa/Cairo
  const now = new Date();
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // YYYY-MM-DD

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const curHour = Number(timeParts.find((p) => p.type === 'hour').value);
  const curMin = Number(timeParts.find((p) => p.type === 'minute').value);
  const nowMins = curHour * 60 + curMin;

  // 3. Fetch Alexandria prayer times (method 5 = Egyptian General Authority of Survey)
  const prayerRes = await fetch(
    'https://api.aladhan.com/v1/timingsByCity?city=Alexandria&country=Egypt&method=5'
  );
  if (!prayerRes.ok) {
    return res.status(502).json({ error: 'Failed to fetch prayer times' });
  }
  const { data } = await prayerRes.json();
  const toMins = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  const OFFSET = 30; // minutes after prayer
  const targets = [
    { type: 'morning', targetMins: toMins(data.timings.Fajr) + OFFSET },
    { type: 'evening', targetMins: toMins(data.timings.Asr) + OFFSET },
  ];

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const results = [];

  for (const { type, targetMins } of targets) {
    const diff = nowMins - targetMins;
    // Trigger if we are 0–14 minutes past target time
    if (diff < 0 || diff >= 15) continue;

    const sentKey = `athkar:sent:${type}:${dateKey}`;

    // Atomic check-and-set in Redis so it only fires once per day (expires in 24h)
    const setRes = await fetch(
      `${redisUrl}/set/${encodeURIComponent(sentKey)}/1?EX=86400&NX`,
      { headers: { Authorization: `Bearer ${redisToken}` } }
    );
    const setJson = await setRes.json();
    if (setJson.result !== 'OK') {
      results.push({ type, status: 'already_sent' });
      continue;
    }

    // Trigger your existing push sender
    const sendRes = await fetch(
      `https://athkarhusn.vercel.app/api/send-athkar?type=${type}`,
      { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }
    );
    results.push({ type, status: sendRes.status });
  }

  return res.status(200).json({
    date: dateKey,
    now: `${curHour}:${String(curMin).padStart(2, '0')}`,
    fajr: data.timings.Fajr,
    asr: data.timings.Asr,
    results,
  });
}
