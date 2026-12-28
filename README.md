# بُكرةً وأصيلا — Vercel Ready PWA

Ready-to-deploy Athkar Progressive Web App configured with:
- **Home Screen Name:** `بكرة وأصيلا` (`apple-mobile-web-app-title` + `manifest.json` `short_name`)
- **Full Name:** `بُكرةً وأصيلا — أذكار الصباح والمساء`
- **Icons:** Custom geometric crescent, rising-sun & star emblem (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `icon.svg`)
- **Adhkar:** 29 authentic entries split into **Morning (الصباح)**, **Evening (المساء)**, and **All (الكل)** tabs, plus a general-purpose **Counter (عداد)** tab (`/?mode=counter`) with editable names, optional targets (`33` / `99` / `100` / custom / open), `−1` undo, safe two-tap reset, and multiple saved counters persisted across days with page-by-page navigation, counter ring, auto-advance, local daily progress saving, reset option, and optional English transliteration/translation toggle
- **Scheduled Web Push Notifications:** Complete Vercel serverless backend (`api/config.js`, `api/subscribe.js`, `api/unsubscribe.js`, `api/send-athkar.js`) using `web-push` + Upstash Redis REST API

## File Structure

```text
├── index.html
├── manifest.json
├── sw.js
├── vercel.json
├── package.json
├── .env.example
├── icon.svg
├── badge.png
├── icon-192.png
├── icon-512.png
├── apple-touch-icon.png
└── api/
    ├── _redis.js
    ├── config.js
    ├── subscribe.js
    ├── unsubscribe.js
    ├── _messages.js
    ├── check-prayer-times.js
    └── send-athkar.js
```

## Deploy to Vercel

> Important: Because this project includes serverless `api/` functions for push notifications, deploy via **GitHub → Vercel** or **Vercel CLI** (`vercel --prod`), not static drag-and-drop.

1. Unzip this folder and push it to your GitHub repository connected to `athkarhusn.vercel.app` (or run `vercel --prod` from inside the folder).
2. In **Vercel Dashboard → Project → Storage / Marketplace**, add **Upstash Redis** and connect it to the project. Vercel automatically adds:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
3. Generate VAPID keys once on your computer:
   ```bash
   npx web-push generate-vapid-keys
   ```
4. Add these in **Vercel → Project Settings → Environment Variables**:
   - `VAPID_PUBLIC_KEY` (from step 3)
   - `VAPID_PRIVATE_KEY` (from step 3)
   - `VAPID_SUBJECT` (e.g. `mailto:your-email@example.com`)
   - `CRON_SECRET` (any long random string, e.g. from `openssl rand -hex 24`)
5. **Redeploy** the project in Vercel so the new environment variables take effect.

## Update the iPhone Home Screen Icon

1. Delete the old Home Screen icon (iOS caches the label from when it was installed).
2. Open `https://athkarhusn.vercel.app/` in **Safari**.
3. Tap **Share → Add to Home Screen** — it will appear as **بكرة وأصيلا**.
4. Open **بكرة وأصيلا** from the Home Screen, tap the **bell icon**, and tap **تفعيل إشعارات الصباح والمساء**.

## Schedule Notifications (one cron job)

All notifications (أذكار الصباح، أذكار المساء، مواقيت الصلاة، الإقامة) are now scheduled per user by `api/check-prayer-times.js`, using each user's own location and the minutes they chose in **الإعدادات → مواعيد إشعارات الأذكار** (defaults: 20 min after Fajr, 15 min after Asr).

Create **one** cron job on **cron-job.org**:

- URL: `https://athkarhusn.vercel.app/api/check-prayer-times`
- Schedule: **every 5 minutes**
- Header: `Authorization: Bearer <YOUR_CRON_SECRET>`

Delete the old fixed-time jobs that call `/api/send-athkar?type=morning` and `?type=evening`, otherwise users get the reminder twice.

Test without sending anything: call `https://athkarhusn.vercel.app/api/check-prayer-times?dry=1` with the same header. The response shows each place's prayer times and what would be sent right now.

`/api/send-athkar?type=morning` still works for sending a manual broadcast to everyone.

Clicking a Morning notification opens `/?mode=morning` directly; clicking an Evening notification opens `/?mode=evening`.

## القرآن وتدقيق التلاوة
- مجلد `quran/` يجب رفعه كاملاً مع الموقع. حجم الموقع كله نحو 95 ميجابايت، وحد الخطة المجانية في Vercel هو 100 ميجابايت، فاستبدل المجلد القديم كله ولا تدمجه مع الجديد.
- `quran/mushaf/`: صفحات مصحف المدينة النبوية الـ604 (كل 12 صفحة في ملف)، طبعة 1441هـ، من النسخة الرقمية لمجمع الملك فهد. `quran/mushaf-v1.json`: موضع كل كلمة على الصفحة.
- الموقع كله أقل من 100 ملف، فيمكن رفعه من صفحة GitHub دفعة واحدة.
- كل صفحة تُحفظ على الجهاز عند فتحها، ويمكن تنزيلها كلها (نحو 44 ميجابايت) من تبويب القرآن.
- `quran/tafsir-v1.json`: التفسير الميسر لكل الآيات، يُحفظ على الجهاز تلقائياً ويعمل بدون إنترنت.
- الاستماع آية بآية (المنشاوي والحصري) من islamic.network وعند تعذّره everyayah.com، ويحتاج إلى الإنترنت.
- المدقّق (نحو 45 ميجابايت) يُنزَّل مرة واحدة عند أول تسميع ثم يعمل بدون إنترنت. ملف `.wasm.bin` مضغوط عمداً، فلا تغيّر اسمه.
- الصوت يُعالج على هاتف المستخدم ولا يُحفظ ولا يُرسل.
- عند تغيير أي ملف داخل `quran/` غيّر اسمه (مثل `text-v2.json`)، لأن النسخة المحفوظة على الأجهزة لا تُحدَّث.
