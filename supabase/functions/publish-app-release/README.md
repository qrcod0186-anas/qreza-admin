# Edge Function: `publish-app-release` (Source Only — Not Deployed Yet)

هذه الوظيفة السحابية مخصصة لنشر تحديثات Android (APK) عبر GitHub Releases ثم تسجيل الإصدار في Supabase عبر `admin_publish_app_version`.

> **حالة النشر الحالية:** ملف مصدري جاهز ومُصلَّد داخل المستودع فقط، ولم يُنشر أو يُفعّل بعد على مشروع Supabase.

## المتطلبات والأسرار (Edge Function Secrets)

يجب ضبط المتغيرات التالية داخل إعدادات Edge Function Secrets في Supabase فقط (يُمنع وضعها في واجهة المتصفح أو `VITE_*`):

- `GITHUB_TOKEN`: رمز GitHub (Fine-grained PAT أو Token) بصلاحية `Contents: Read and write` على مستودع تطبيق QREZA المستهدف.
- `GITHUB_APP_REPO`: اسم المستودع بصيغة `owner/repo` الخاص بتطبيق QREZA.
- `ALLOWED_ORIGIN`: **إلزامي** — قائمة النطاقات المسموح لها باستدعاء الوظيفة مفصولة بفاصلة (مثل `https://admin.qreza.com`). تُرفض أي طلبات متصفح من نطاق غير مدرج برمز `403`، كما تتوقف الدالة برفض صريح عند غياب المتغير (Fail-Closed CORS).
- `SUPABASE_URL` و `SUPABASE_ANON_KEY`: متاحان تلقائيًا داخل بيئة Supabase Edge Functions.

## التسلسل الخادمي المطبّق وضمانات الأمان

1. **CORS صارم:** التحقق من `ALLOWED_ORIGIN` ورفض النطاقات غير المصرح بها (بما فيها `OPTIONS`) برمز `403` دون أي fallback لنطاق آخر.
2. **التحقق من الهوية والصلاحية:** تمرير JWT المستخدم عبر `Authorization: Bearer <jwt>` والتحقق من `settings.manage` عبر `admin_get_current_access()` (بدون `service_role`).
3. **فحص مبدئي لهيكل حاوية APK (`verifyApkContainerStructure`):** التحقق من امتداد `.apk` والحجم وتوقيع رأس ZIP (`PK\x03\x04`) وتذييل Central Directory (`PK\x05\x06`).
   - *تنبيه واضح:* هذا فحص **مبدئي لهيكل الحاوية فقط** وليس تحققًا من التوقيع التشفيري لملف APK (APK Signature Scheme v1/v2/v3/v4).
4. **منع التضارب وحساب البصمة:** منع تكرار/خفض `version_code` مبكرًا عبر `check_app_update` ومعالجة تعارضات التوازي (`409 Conflict`) عند تكرار Tag على GitHub أو خطأ التكرار من قاعدة البيانات، مع حساب `SHA-256` على الخادم.
5. **التحقق من مصدر الرابط:** التأكد قبل حفظ البيانات من أن `browser_download_url` يبدأ فعليًا بـ `https://github.com/<GITHUB_APP_REPO>/releases/download/` ويطابق اسم الملف المتوقع.
6. **التنظيف التلقائي الكامل عند الفشل (Rollback):** حذف الـ Asset المرفوع والـ Release المنشأ تلقائيًا عبر GitHub API عند فشل رفع الملف أو فشل التحقق من الرابط أو فشل استدعاء `admin_publish_app_version`، مع إعادة حالة التنظيف بشكل آمن ودون تسريب أي أسرار.

## أمر النشر المقترح عند التفعيل

```bash
supabase secrets set GITHUB_TOKEN=... GITHUB_APP_REPO=owner/qreza-app ALLOWED_ORIGIN=https://admin.qreza.com
supabase functions deploy publish-app-release --no-verify-jwt
```

*(ملاحظة: الدالة تتحقق يدويًا من JWT وصلاحيات `admin_get_current_access()` في السطر الأول قبل أي إجراء.)*
