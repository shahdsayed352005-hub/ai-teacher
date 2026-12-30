# AI Teacher — معلّمك الذكي التفاعلي

## ١. التشغيل السريع (على جهازك مباشرة)
افتح مجلد `ai_chatbot_project` في VS Code ثم شغّل في التيرمينال:
```bash
python -m http.server 5500
```
وافتح المتصفح على `http://localhost:5500`.

## ٢. التشغيل مع الخادم الوسيط الآمن (لإخفاء مفتاح API عند النشر)
1. ادخل إلى مجلد الخادم وثبّت الحزمة:
   ```bash
   cd backend
   npm install
   ```
2. أنشئ ملف `.env` (أو مرّر المفتاح في التيرمينال) ثم شغّل الخادم:
   ```bash
   GEMINI_API_KEY=مفتاحك_هنا node server.js
   ```
3. افتح المتصفح على `http://localhost:3000` وفعّل خيار **«استخدام الخادم الوسيط الآمن»** من الإعدادات.

## المزامنة بين الأجهزة (Supabase + حساب Google)
1. شغّل `supabase_setup.sql` في Supabase ← SQL Editor.
2. فعّل Google في Authentication ← Providers، وأضف رابط موقعك في Authentication ← URL Configuration (Site URL وRedirect URLs).
3. أعد نشر المشروع على Vercel.
