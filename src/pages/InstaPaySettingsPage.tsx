import { useState } from 'react';
import { AlertTriangle, Info, Lock, Settings2 } from 'lucide-react';
import { StatusTag } from '@/src/components/StatusTag';
import { useCurrentAdmin } from '@/src/hooks/useCurrentAdmin';
import { useLanguage } from '@/src/i18n/LanguageContext';
import {
  EMPTY_INSTAPAY_SETTINGS_DRAFT,
  type InstaPayReceivingSettingsDraft,
} from '@/src/types/subscriptionPaymentReview';

export function InstaPaySettingsPage() {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const { hasPermission } = useCurrentAdmin();

  const canManageSubscriptions = hasPermission('subscriptions.manage');

  // Deliberately empty — no real or fake InstaPay account/phone/beneficiary details.
  const [draft, setDraft] = useState<InstaPayReceivingSettingsDraft>(
    EMPTY_INSTAPAY_SETTINGS_DRAFT,
  );

  if (!canManageSubscriptions) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-300/60 bg-white px-6 py-12 text-center dark:border-red-900/60 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5E9C6]">
          {isAr
            ? 'صلاحية subscriptions.manage مطلوبة'
            : 'subscriptions.manage Permission Required'}
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {isAr
            ? 'إعدادات استقبال InstaPay متاحة فقط للمسؤول المخوّل بصلاحية subscriptions.manage.'
            : 'InstaPay receiving settings require subscriptions.manage permission.'}
        </p>
      </div>
    );
  }

  const isConfigured =
    Boolean(draft.handleOrPhone.trim()) && Boolean(draft.beneficiaryName.trim());

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'إعدادات استقبال InstaPay' : 'InstaPay Receiving Settings'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAr
              ? 'إدارة بيانات حساب استقبال مدفوعات اشتراكات المطاعم عبر InstaPay.'
              : 'Configure QREZA receiving account details for InstaPay subscription transfers.'}
          </p>
        </div>
        <StatusTag
          label={
            isAr
              ? 'غير مُعدّ بعد'
              : 'Not Configured'
          }
          tone="warning"
        />
      </div>

      {/* Explicit UI-only notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          {isAr
            ? 'تصور واجهة فقط (UI Only): لا توجد بيانات حساب حقيقية أو افتراضية، ولا يتم حفظ أي تعديلات في قاعدة البيانات أو التخزين المحلي في هذه المرحلة. ستُفعّل عملية الحفظ بعد اعتماد الربط الخادمي.'
            : 'UI-only concept: No real or fake account details are stored here, and changes are not persisted to Supabase or localStorage in this phase.'}
        </p>
      </div>

      {/* Settings Form Card */}
      <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 sm:p-6 dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2 border-b border-[#b89024]/15 pb-3 dark:border-[#D4AF37]/15">
          <Settings2 className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr ? 'بيانات حساب الاستقبال' : 'Receiving Account Details'}
          </h3>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr
                ? 'عنوان InstaPay أو رقم الهاتف'
                : 'InstaPay Address (IPA) or Phone Number'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={draft.handleOrPhone}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, handleOrPhone: e.target.value }))
              }
              placeholder={
                isAr
                  ? 'غير مُعدّ بعد — يتطلب إدخال البيانات الفعلية بعد الربط'
                  : 'Not configured yet'
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isAr ? 'اسم المستفيد' : 'Beneficiary Name'}
            </label>
            <input
              type="text"
              value={draft.beneficiaryName}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, beneficiaryName: e.target.value }))
              }
              placeholder={
                isAr
                  ? 'غير مُعدّ بعد — يتطلب إدخال اسم المستفيد الرسمي'
                  : 'Not configured yet'
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/50">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isAr
                  ? 'حالة تفعيل بيانات الدفع للمطاعم'
                  : 'Enable Payment Details for Restaurants'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'لن تظهر بيانات الدفع للمطاعم إلا بعد إعداد الحساب الرسمي وتفعيله.'
                  : 'Payment details remain hidden until configured and enabled.'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.isEnabled}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, isEnabled: e.target.checked }))
              }
              className="h-4 w-4 shrink-0 rounded accent-[#D4AF37]"
            />
          </label>

          <div className="flex items-start gap-2 rounded-lg border border-[#b89024]/25 bg-[#D4AF37]/5 px-3 py-2.5 text-[11px] text-slate-700 dark:border-[#D4AF37]/20 dark:bg-[#D4AF37]/10 dark:text-slate-300">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9f7b16] dark:text-[#E2C15A]" />
            <span>
              {isConfigured
                ? isAr
                  ? 'ملاحظة: القيم المكتوبة هنا للعرض فقط في المتصفح ولن تُحفظ في Supabase حتى يتم إنشاء وتأمين جدول/واجهة الإعدادات الخادمية.'
                  : 'Values entered here are local UI draft only and are not saved to Supabase.'
                : isAr
                  ? 'الحقول فارغة عمدًا لعدم وجود بيانات استقبال رسمية مُعدّة حتى الآن. لا تُدرج أي بيانات وهمية.'
                  : 'Fields are intentionally empty until official receiving account details are configured.'}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled
              className="min-h-[42px] cursor-not-allowed rounded-lg bg-[#D4AF37]/45 px-5 py-2 text-xs font-semibold text-[#070709]/70"
            >
              {isAr
                ? 'حفظ الإعدادات (يتطلب الربط الخادمي)'
                : 'Save Settings (Requires Backend)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
