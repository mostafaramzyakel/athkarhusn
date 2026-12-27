import { isRedisConfigured, parseBody, deleteSubscriptionByEndpoint } from './_redis.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isRedisConfigured()) {
    return res.status(503).json({ error: 'Push storage is not configured.' });
  }

  const body = parseBody(req);
  if (!body.endpoint || typeof body.endpoint !== 'string') {
    return res.status(400).json({ error: 'Missing endpoint.' });
  }

  try {
    await deleteSubscriptionByEndpoint(body.endpoint);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('unsubscribe error:', err);
    return res.status(500).json({ error: 'Failed to remove subscription.' });
  }
}
