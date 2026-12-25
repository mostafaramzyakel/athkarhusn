import crypto from 'node:crypto';
import webpush from 'web-push';
import {
  isRedisConfigured,
  loadAllSubscriptions,
  deleteSubscriptionByKey
} from './_redis.js';

const MESSAGES = {
  morning: {
    ar: {
      title: 'أذكار الصباح',
      body: 'ابدأ يومك بالسكينة — دقائق تحفظ بها قلبك ويومك',
      tag: 'morning-athkar',
      url: '/?mode=morning',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Morning Athkar',
      body: 'Start your day in peace. Take a quiet moment for your athkar.',
      tag: 'morning-athkar',
      url: '/?mode=morning',
      dir: 'ltr',
      lang: 'en'
    }
  },
  evening: {
    ar: {
      title: 'أذكار المساء',
      body: 'اختم يومك بطمأنينة — وقت أذكار المساء',
      tag: 'evening-athkar',
      url: '/?mode=evening',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Evening Athkar',
      body: 'Wind down with calm. Your evening athkar are ready.',
      tag: 'evening-athkar',
      url: '/?mode=evening',
      dir: 'ltr',
      lang: 'en'
    }
  }
};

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
    return res.status(auth.status).json({ error: auth.message });
  }

  const type = String(req.query.type || '').toLowerCase();
  if (type !== 'morning' && type !== 'evening') {
    return res.status(400).json({ error: 'Query parameter ?type=morning or ?type=evening is required.' });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@athkarhusn.vercel.app';

  if (!publicKey || !privateKey) {
    return res.status(503).json({ error: 'VAPID keys are not configured.' });
  }
  if (!isRedisConfigured()) {
    return res.status(503).json({ error: 'Upstash Redis is not configured.' });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  try {
    const records = await loadAllSubscriptions();
    let sent = 0;
    let failed = 0;
    let pruned = 0;

    await Promise.all(
      records.map(async (item) => {
        const lang = item.lang === 'en' ? 'en' : 'ar';
        const payload = JSON.stringify(MESSAGES[type][lang]);
        try {
          await webpush.sendNotification(item.subscription, payload, {
            TTL: 3600,
            urgency: 'normal'
          });
          sent += 1;
        } catch (err) {
          const code = err?.statusCode;
          if (code === 404 || code === 410) {
            await deleteSubscriptionByKey(item.key);
            pruned += 1;
          } else {
            failed += 1;
            console.error(`Push failed (${code || 'unknown'}):`, err?.body || err?.message);
          }
        }
      })
    );

    return res.status(200).json({
      ok: true,
      type,
      total: records.length,
      sent,
      failed,
      pruned
    });
  } catch (err) {
    console.error('send-athkar error:', err);
    return res.status(500).json({ error: 'Failed to dispatch notifications.' });
  }
}
