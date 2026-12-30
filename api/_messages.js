import webpush from 'web-push';
import { deleteSubscriptionByKey } from './_redis.js';

export const MESSAGES = {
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
  },
  friday: {
    ar: {
      title: 'جمعة مباركة',
      body: 'اقرأ سورة الكهف، وأكثر من الصلاة على النبي ﷺ',
      tag: 'friday',
      url: '/?mode=kahf',
      dir: 'rtl',
      lang: 'ar'
    },
    en: {
      title: 'Blessed Friday',
      body: 'Read Surah Al-Kahf and send salawat upon the Prophet ﷺ',
      tag: 'friday',
      url: '/?mode=kahf',
      dir: 'ltr',
      lang: 'en'
    }
  }
};

let vapidReady = false;
export function setupVapid() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:admin@athkarhusn.vercel.app').trim();
  if (!publicKey || !privateKey) return false;
  if (!vapidReady) { webpush.setVapidDetails(subject, publicKey, privateKey); vapidReady = true; }
  return true;
}

const DEFAULT_TTL_SECS = 3600;
const isTemporary = (code) => !code || code === 429 || code >= 500; // network problem or busy push service

/* Sends one notification type to one stored subscription record.
   ttlSecs: how long Google/Apple keep it for a phone that is offline; it arrives when the phone reconnects.
   Returns 'sent' | 'pruned' | 'failed'. */
export async function sendToRecord(item, type, ttlSecs = DEFAULT_TTL_SECS) {
  const lang = item.lang === 'en' ? 'en' : 'ar';
  const payload = JSON.stringify(MESSAGES[type][lang]);
  const options = { TTL: Math.max(60, Math.round(ttlSecs)), urgency: 'high', topic: type, timeout: 6000 };
  try {
    try {
      await webpush.sendNotification(item.subscription, payload, options);
    } catch (err) {
      if (!isTemporary(err?.statusCode)) throw err;
      await webpush.sendNotification(item.subscription, payload, options); // one quick retry
    }
    return 'sent';
  } catch (err) {
    const code = err?.statusCode;
    if (code === 404 || code === 410) {
      await deleteSubscriptionByKey(item.key).catch(() => {});
      return 'pruned';
    }
    console.error(`Push failed (${code || 'unknown'}) for ${type}:`, err?.body || err?.message);
    return 'failed';
  }
}
