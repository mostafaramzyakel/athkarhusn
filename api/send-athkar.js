import crypto from 'node:crypto';
import webpush from 'web-push';
import {
  isRedisConfigured,
  loadAllSubscriptions,
  deleteSubscriptionByKey
} from './_redis.js';

const PRAYER_TYPES = new Set(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
const IQAMA_TYPES = new Set([
  'iqama_fajr',
  'iqama_dhuhr',
  'iqama_asr',
  'iqama_maghrib',
  'iqama_isha'
]);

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
  },
  fajr: {
    ar: {
      title: 'حان وقت صلاة الفجر',
      body: 'الصلاة خير من النوم — أقم صلاتك ثم ابدأ يومك بأذكار الصباح',
      tag: 'prayer-fajr',
      url: '/?mode=morning',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Fajr Prayer Time',
      body: 'Time for Fajr prayer. Start your day with remembrance.',
      tag: 'prayer-fajr',
      url: '/?mode=morning',
      dir: 'ltr',
      lang: 'en'
    }
  },
  dhuhr: {
    ar: {
      title: 'حان وقت صلاة الظهر',
      body: 'استرح من مشاغل يومك وأقم صلاة الظهر',
      tag: 'prayer-dhuhr',
      url: '/?mode=after_salah',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Dhuhr Prayer Time',
      body: 'Pause your day for Dhuhr prayer and find calm.',
      tag: 'prayer-dhuhr',
      url: '/?mode=after_salah',
      dir: 'ltr',
      lang: 'en'
    }
  },
  asr: {
    ar: {
      title: 'حان وقت صلاة العصر',
      body: 'حان وقت صلاة العصر — لا تنسَ أذكار المساء بعدها',
      tag: 'prayer-asr',
      url: '/?mode=evening',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Asr Prayer Time',
      body: 'Time for Asr prayer. Evening athkar follow.',
      tag: 'prayer-asr',
      url: '/?mode=evening',
      dir: 'ltr',
      lang: 'en'
    }
  },
  maghrib: {
    ar: {
      title: 'حان وقت صلاة المغرب',
      body: 'أقم صلاة المغرب واختم نهارك بذكر الله',
      tag: 'prayer-maghrib',
      url: '/?mode=after_salah',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Maghrib Prayer Time',
      body: 'Time for Maghrib prayer as the day comes to a close.',
      tag: 'prayer-maghrib',
      url: '/?mode=after_salah',
      dir: 'ltr',
      lang: 'en'
    }
  },
  isha: {
    ar: {
      title: 'حان وقت صلاة العشاء',
      body: 'أقم صلاة العشاء واجعلها طمأنينة لليلتك',
      tag: 'prayer-isha',
      url: '/?mode=after_salah',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Isha Prayer Time',
      body: 'Time for Isha prayer. End your night in peace.',
      tag: 'prayer-isha',
      url: '/?mode=after_salah',
      dir: 'ltr',
      lang: 'en'
    }
   },

    iqama_fajr: {
    ar: {
      title: 'إقامة صلاة الفجر',
      body: 'حان وقت إقامة صلاة الفجر — حيّ على الفلاح',
      tag: 'iqama-fajr',
      url: '/?mode=morning',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Fajr Iqama',
      body: 'Fajr prayer is about to begin.',
      tag: 'iqama-fajr',
      url: '/?mode=morning',
      dir: 'ltr',
      lang: 'en'
    }
  },
  iqama_dhuhr: {
    ar: {
      title: 'إقامة صلاة الظهر',
      body: 'حان وقت إقامة صلاة الظهر — أقم صلاتك',
      tag: 'iqama-dhuhr',
      url: '/?mode=after_salah',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Dhuhr Iqama',
      body: 'Dhuhr prayer is about to begin.',
      tag: 'iqama-dhuhr',
      url: '/?mode=after_salah',
      dir: 'ltr',
      lang: 'en'
    }
  },
  iqama_asr: {
    ar: {
      title: 'إقامة صلاة العصر',
      body: 'حان وقت إقامة صلاة العصر — أقم صلاتك',
      tag: 'iqama-asr',
      url: '/?mode=evening',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Asr Iqama',
      body: 'Asr prayer is about to begin.',
      tag: 'iqama-asr',
      url: '/?mode=evening',
      dir: 'ltr',
      lang: 'en'
    }
  },
  iqama_maghrib: {
    ar: {
      title: 'إقامة صلاة المغرب',
      body: 'حان وقت إقامة صلاة المغرب — أقم صلاتك',
      tag: 'iqama-maghrib',
      url: '/?mode=after_salah',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Maghrib Iqama',
      body: 'Maghrib prayer is about to begin.',
      tag: 'iqama-maghrib',
      url: '/?mode=after_salah',
      dir: 'ltr',
      lang: 'en'
    }
  },
  iqama_isha: {
    ar: {
      title: 'إقامة صلاة العشاء',
      body: 'حان وقت إقامة صلاة العشاء — أقم صلاتك',
      tag: 'iqama-isha',
      url: '/?mode=after_salah',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Isha Iqama',
      body: 'Isha prayer is about to begin.',
      tag: 'iqama-isha',
      url: '/?mode=after_salah',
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
    if (auth.status >= 500) console.error('send-athkar auth error:', auth.message);
    return res.status(auth.status).json({ error: auth.message });
  }

  const type = String(req.query.type || '').toLowerCase();
  if (!Object.hasOwn(MESSAGES, type)) {
    return res.status(400).json({
      error: `Invalid ?type=. Allowed values: ${Object.keys(MESSAGES).join(', ')}.`
    });
  }

  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:admin@athkarhusn.vercel.app').trim();

  if (!publicKey || !privateKey) {
    console.error('send-athkar: missing VAPID keys');
    return res.status(503).json({ error: 'VAPID keys are not configured.' });
  }
  if (!isRedisConfigured()) {
    console.error('send-athkar: Upstash Redis not configured');
    return res.status(503).json({ error: 'Upstash Redis is not configured.' });
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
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
        if (isIqama && !item.iqamaNotifs) {
          skipped += 1;
          return;
        }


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
      skipped,
      failed,
      pruned
    });
  } catch (err) {
    console.error('send-athkar error:', err);
    return res.status(500).json({ error: 'Failed to dispatch notifications.' });
  }
}
