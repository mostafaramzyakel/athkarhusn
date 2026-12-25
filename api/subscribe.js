import { isRedisConfigured, parseBody, saveSubscription } from './_redis.js';

function isValidSubscription(sub) {
  if (!sub || typeof sub !== 'object') return false;
  if (typeof sub.endpoint !== 'string') return false;
  try {
    const parsedUrl = new URL(sub.endpoint);
    if (parsedUrl.protocol !== 'https:') return false;
  } catch {
    return false;
  }
  if (!sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string') {
    return false;
  }
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isRedisConfigured()) {
    return res.status(503).json({
      error: 'Push storage is not configured. Connect Upstash Redis in Vercel environment variables.'
    });
  }

  const body = parseBody(req);
  const subscription = body.subscription || (body.endpoint ? body : null);
  const lang = body.lang === 'en' ? 'en' : 'ar';

  if (!isValidSubscription(subscription)) {
    return res.status(400).json({ error: 'Invalid PushSubscription payload.' });
  }

  try {
    await saveSubscription(subscription.endpoint, {
      subscription: {
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime ?? null,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth
        }
      },
      lang,
      updatedAt: new Date().toISOString()
    });
    return res.status(201).json({ ok: true, lang });
  } catch (err) {
    console.error('subscribe error:', err);
    return res.status(500).json({ error: 'Failed to save subscription.' });
  }
}
