import crypto from 'node:crypto';

export const SUBS_HASH_KEY = 'hisn:subscriptions';

export function isRedisConfigured() {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

export function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint)).digest('hex');
}

export async function redisCommand(commandArray) {
  const baseUrl = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || '';

  if (!baseUrl || !token) {
    throw new Error('Upstash Redis environment variables are not configured.');
  }

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commandArray)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Upstash Redis HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  if (data.error) {
    throw new Error(`Upstash Redis error: ${data.error}`);
  }
  return data.result;
}

export async function saveSubscription(endpoint, record) {
  const key = hashEndpoint(endpoint);
  await redisCommand(['HSET', SUBS_HASH_KEY, key, JSON.stringify(record)]);
  return key;
}

export async function loadSubscriptionByEndpoint(endpoint) {
  const raw = await redisCommand(['HGET', SUBS_HASH_KEY, hashEndpoint(endpoint)]);
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export async function deleteSubscriptionByEndpoint(endpoint) {
  const key = hashEndpoint(endpoint);
  await redisCommand(['HDEL', SUBS_HASH_KEY, key]);
}

export async function deleteSubscriptionByKey(key) {
  await redisCommand(['HDEL', SUBS_HASH_KEY, key]);
}

export async function loadAllSubscriptions() {
  const raw = await redisCommand(['HGETALL', SUBS_HASH_KEY]);
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const list = [];
  for (let i = 0; i < raw.length; i += 2) {
    const key = raw[i];
    const value = raw[i + 1];
    try {
      const parsed = JSON.parse(value);
      if (parsed && parsed.subscription && parsed.subscription.endpoint) {
        list.push({ key, ...parsed });
      }
    } catch {
      // ignore corrupted entries
    }
  }
  return list;
}

export function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}
