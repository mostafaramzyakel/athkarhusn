import crypto from 'node:crypto';
import { isRedisConfigured, loadAllSubscriptions } from './_redis.js';
import { MESSAGES, setupVapid, sendToRecord } from './_messages.js';

const PRAYER_TYPES = new Set(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
const IQAMA_TYPES = new Set(['iqama_fajr', 'iqama_dhuhr', 'iqama_asr', 'iqama_maghrib', 'iqama_isha']);

function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return { ok: false, status: 500, message: 'CRON_SECRET is not configured.' };

  const header = req.headers.authorization || '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, message: 'Unauthorized' };
  }
  return { ok: true };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = isAuthorized(req);
   if (!auth.ok) {
    if (auth.status >= 500) console.error('send-athkar auth error:', auth.message);
    return res.status(auth.status).json({ error: auth.message });
  }

  const type = String(req.query.type || '').toLowerCase();
  if (!Object.hasOwn(MESSAGES, type)) {
    return res.status(400).json({
      error: `Invalid ?type=. Allowed values: ${Object.keys(MESSAGES).join(', ')}.`
    });
  }

  if (!setupVapid()) {
    console.error('send-athkar: missing VAPID keys');
    return res.status(503).json({ error: 'VAPID keys are not configured.' });
  }
  if (!isRedisConfigured()) {
    console.error('send-athkar: Upstash Redis not configured');
    return res.status(503).json({ error: 'Upstash Redis is not configured.' });
  }

  try {
        const targetKey = typeof req.query.key === 'string' && req.query.key.trim()
      ? req.query.key.trim()
      : null;
    const allRecords = await loadAllSubscriptions();
    const records = targetKey
      ? allRecords.filter((item) => item.key === targetKey)
      : allRecords;

    const isPrayer = PRAYER_TYPES.has(type);
    const isIqama = IQAMA_TYPES.has(type);
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    let pruned = 0;

    await Promise.all(
      records.map(async (item) => {
        if (isPrayer && !item.prayerNotifs) {
          skipped += 1;
          return;
        }
        if (type === 'friday' && item.fridayNotif === false) {
          skipped += 1;
          return;
        }
        if (isIqama && !item.iqamaNotifs) {
          skipped += 1;
          return;
        }


        const r = await sendToRecord(item, type);
        if (r === 'sent') sent += 1;
        else if (r === 'pruned') pruned += 1;
        else failed += 1;
      })
    );

    return res.status(200).json({
      ok: true,
      type,
      total: records.length,
      sent,
      skipped,
      failed,
      pruned
    });
  } catch (err) {
    console.error('send-athkar error:', err);
    return res.status(500).json({ error: 'Failed to dispatch notifications.' });
  }
}
