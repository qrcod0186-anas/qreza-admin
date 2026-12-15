# Edge Function: `publish-app-release` (Source Only — Not Deployed Yet)

هذه الوظيفة السحابية مخصصة لنشر تحديثات Android (APK) عبر GitHub Releases ثم تسجيل الإصدار في Supabase عبر `admin_publish_app_version`.

> **حالة النشر الحالية:** ملف مصدري جاهز داخل المستودع فقط، ولم يُنشر أو يُفعّل بعد على مشروع Supabase.

## المتطلبات والأسرار (Edge Function Secrets)

يجب ضبط المتغيرات التالية داخل إعدادات Edge Function Secrets في Supabase فقط (يُمنع وضعها في واجهة المتصفح أو `VITE_*`):

- `GITHUB_TOKEN`: رمز GitHub (Fine-grained PAT أو Token) بصلاحية `Contents: Read and write` على مستودع تطبيق QREZA المستهدف.
- `GITHUB_APP_REPO`: اسم المستودع بصيغة `owner/repo` الخاص بتطبيق QREZA.
- `ALLOWED_ORIGIN`: النطاقات المسموح لها باستدعاء الوظيفة (مثل رابط لوحة الإدارة على Cloudflare Pages).
- `SUPABASE_URL` و `SUPABASE_ANON_KEY`: متاحان تلقائيًا داخل بيئة Supabase Edge Functions.

## التسلسل الخادمي المطبّق

1. التحقق من الجلسة الحالية عبر `Authorization: Bearer <jwt>` وصلاحية `settings.manage` عبر `admin_get_current_access()`.
2. استقبال ملف `.apk` والتحقق من الامتداد والحجم وتوقيع ZIP (`PK\x03\x04`).
3. منع تكرار أو خفض `version_code` مقارنة بآخر إصدار منشور من `check_app_update`.
4. حساب بصمة `SHA-256` على الخادم.
5. إنشاء GitHub Release جديد والتحقق من عدم تكرار الوسم `android-v<version_name>-<version_code>`.
6. رفع ملف `.apk` كـ Release Asset، مع حذف الـ Release تلقائيًا إذا فشل الرفع وعدم تسجيل أي إصدار في قاعدة البيانات.
7. استدعاء `admin_publish_app_version` بالرابط الدائم والوسم والبصمة والحجم فقط بعد نجاح رفع الملف.

## أمر النشر المقترح عند التفعيل

```bash
supabase secrets set GITHUB_TOKEN=... GITHUB_APP_REPO=owner/qreza-app ALLOWED_ORIGIN=https://admin.qreza.com
supabase functions deploy publish-app-release --no-verify-jwt
```

*(ملاحظة: الدالة تتحقق يدويًا من JWT وصلاحيات `admin_get_current_access()` في السطر الأول قبل أي إجراء.)*
