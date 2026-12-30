import { deleteSubscriptionByEndpoint, isRedisConfigured, loadSubscriptionByEndpoint, parseBody, saveSubscription } from './_redis.js';

const DEFAULT_LOCATION = {
  lat: 31.2001,
  lng: 29.9187,
  tz: 'Africa/Cairo',
  isDefault: true
};

const DEFAULT_IQAMA_DELAYS = {
  fajr: 20,
  dhuhr: 15,
  asr: 15,
  maghrib: 10,
  isha: 15
};

const DEFAULT_ATHKAR_DELAYS = { morning: 20, evening: 15 };

function sanitizeAthkarDelays(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const [k, fallback] of Object.entries(DEFAULT_ATHKAR_DELAYS)) {
    const raw = src[k];
    const v = raw !== null && raw !== undefined && raw !== '' ? Number(raw) : NaN;
    out[k] = Number.isFinite(v) && v >= 0 ? Math.min(240, Math.round(v)) : fallback;
  }
  return out;
}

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

function sanitizeLocation(loc) {
  if (!loc || typeof loc !== 'object') return DEFAULT_LOCATION;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return DEFAULT_LOCATION;
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return DEFAULT_LOCATION;

  let tz = DEFAULT_LOCATION.tz;
  if (typeof loc.tz === 'string' && loc.tz.trim()) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: loc.tz.trim() });
      tz = loc.tz.trim();
    } catch {
      tz = DEFAULT_LOCATION.tz;
    }
  }

  return {
    lat: Number(lat.toFixed(3)),
    lng: Number(lng.toFixed(3)),
    tz,
    isDefault: Boolean(loc.isDefault)
  };
}

function sanitizeIqamaDelays(input) {
  const out = {};
  const src = input && typeof input === 'object' ? input : {};
  for (const [prayer, fallback] of Object.entries(DEFAULT_IQAMA_DELAYS)) {
    const raw = src[prayer];
    const hasValue = raw !== null && raw !== undefined && raw !== '';
    const val = hasValue ? Number(raw) : NaN;
    out[prayer] =
      Number.isFinite(val) && val > 0
        ? Math.min(60, Math.max(1, Math.round(val)))
        : fallback;
  }
  return out;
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

  let body = parseBody(req);
  // The browser swapped the subscription by itself: keep the user's saved settings
  const replaces = typeof body.replaces === 'string' && body.replaces !== body.subscription?.endpoint ? body.replaces : null;
  if (replaces) {
    const old = await loadSubscriptionByEndpoint(replaces).catch(() => null);
    if (!old) return res.status(404).json({ error: 'Unknown previous subscription.' });
    body = { ...old, subscription: body.subscription };
  }
  const subscription = body.subscription || (body.endpoint ? body : null);
  const lang = body.lang === 'en' ? 'en' : 'ar';
  const prayerNotifs = Boolean(body.prayerNotifs);
  const iqamaNotifs = Boolean(body.iqamaNotifs);
  const fridayNotif = body.fridayNotif !== false;
  const iqamaDelays = sanitizeIqamaDelays(body.iqamaDelays);
  const athkarDelays = sanitizeAthkarDelays(body.athkarDelays);
  const location = sanitizeLocation(body.location);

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
      prayerNotifs,
      iqamaNotifs,
      fridayNotif,
      iqamaDelays,
      athkarDelays,
      location,
      updatedAt: new Date().toISOString()
    });
    if (replaces) await deleteSubscriptionByEndpoint(replaces).catch(() => {});
    return res.status(201).json({
      ok: true,
      lang,
      prayerNotifs,
      iqamaNotifs,
      fridayNotif,
      iqamaDelays,
      athkarDelays,
      location
    });
  } catch (err) {
    console.error('subscribe error:', err);
    return res.status(500).json({ error: 'Failed to save subscription.' });
  }
}
