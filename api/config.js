import { isRedisConfigured } from './_redis.js';

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || null;
  const hasVapid = Boolean(vapidPublicKey && process.env.VAPID_PRIVATE_KEY);
  const hasRedis = isRedisConfigured();

  return res.status(200).json({
    vapidPublicKey,
    hasVapid,
    hasRedis,
    pushConfigured: hasVapid && hasRedis
  });
}
