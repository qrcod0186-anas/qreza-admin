import type { PlatformSettings, ServiceResult } from '@/src/types';

export interface SettingsPersistenceClassification {
  key: string;
  section: 'general' | 'services' | 'security' | 'notifications' | 'ui';
  labelAr: string;
  labelEn: string;
  persistenceStatus: 'needs_db_table' | 'browser_ui_only';
  suggestedColumn: string;
}

export const SETTINGS_FIELD_CATALOG: SettingsPersistenceClassification[] = [
  {
    key: 'general.platformNameAr',
    section: 'general',
    labelAr: 'اسم المنصة (عربي)',
    labelEn: 'Platform Name (Arabic)',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'platform_name_ar',
  },
  {
    key: 'general.platformNameEn',
    section: 'general',
    labelAr: 'اسم المنصة (إنجليزي)',
    labelEn: 'Platform Name (English)',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'platform_name_en',
  },
  {
    key: 'general.supportEmail',
    section: 'general',
    labelAr: 'بريد الدعم الفني',
    labelEn: 'Support Email',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'support_email',
  },
  {
    key: 'general.maintenanceNoticeEnabled',
    section: 'general',
    labelAr: 'تنبيه الصيانة العام',
    labelEn: 'Global Maintenance Notice',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'maintenance_notice_enabled',
  },
  {
    key: 'services.allowMultiServicePerUser',
    section: 'services',
    labelAr: 'السماح بتعدد الخدمات للمستخدم الواحد',
    labelEn: 'Allow Multiple Services Per User',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'allow_multi_service_per_user',
  },
  {
    key: 'services.maxCardsPerUserDefault',
    section: 'services',
    labelAr: 'الحد الافتراضي للبطاقات لكل مستخدم',
    labelEn: 'Default Max Cards Per User',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'max_cards_per_user_default',
  },
  {
    key: 'services.requireOwnerPhoneVerification',
    section: 'services',
    labelAr: 'اشتراط توثيق هاتف المالك قبل التفعيل',
    labelEn: 'Require Owner Phone Verification',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'require_owner_phone_verification',
  },
  {
    key: 'security.autoSuspendAfterReports',
    section: 'security',
    labelAr: 'تعليق البطاقة تلقائيًا عند عدد بلاغات محدد',
    labelEn: 'Auto-Suspend Report Threshold',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'auto_suspend_after_reports',
  },
  {
    key: 'security.maxScansPerDeviceHourly',
    section: 'security',
    labelAr: 'الحد الأقصى للمسحات في الساعة لكل جهاز',
    labelEn: 'Max Hourly Scans Per Device',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'max_scans_per_device_hourly',
  },
  {
    key: 'security.requireConfirmForSensitiveActions',
    section: 'security',
    labelAr: 'تأكيد العمليات الحساسة',
    labelEn: 'Require Confirmation for Sensitive Actions',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'require_confirm_sensitive_actions',
  },
  {
    key: 'security.sessionTimeoutMinutes',
    section: 'security',
    labelAr: 'مهلة انتهاء الجلسة (بالدقائق)',
    labelEn: 'Session Timeout (Minutes)',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'session_timeout_minutes',
  },
  {
    key: 'notifications.alertOwnerOnSuspiciousScan',
    section: 'notifications',
    labelAr: 'تنبيه المالك عند المسح المشبوه',
    labelEn: 'Alert Owner on Suspicious Scan',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'alert_owner_on_suspicious_scan',
  },
  {
    key: 'notifications.notifyAdminsOnHighRiskReport',
    section: 'notifications',
    labelAr: 'إشعار المديرين عند البلاغات عالية الخطورة',
    labelEn: 'Notify Admins on High-Risk Reports',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'notify_admins_on_high_risk_report',
  },
  {
    key: 'notifications.dailySummaryEnabled',
    section: 'notifications',
    labelAr: 'تفعيل الملخص التشغيلي اليومي',
    labelEn: 'Enable Daily Operational Digest',
    persistenceStatus: 'needs_db_table',
    suggestedColumn: 'daily_summary_enabled',
  },
  {
    key: 'ui.defaultLanguage',
    section: 'ui',
    labelAr: 'لغة عرض لوحة الإدارة',
    labelEn: 'Console Display Language',
    persistenceStatus: 'browser_ui_only',
    suggestedColumn: 'N/A (Browser UI Preference)',
  },
];

const READONLY_BASELINE: PlatformSettings = {
  general: {
    platformNameAr: 'QREZA',
    platformNameEn: 'QREZA',
    supportEmail: 'admin@qreza.com',
    defaultLanguage: 'ar',
    maintenanceNoticeEnabled: false,
  },
  services: {
    allowMultiServicePerUser: true,
    maxCardsPerUserDefault: 10,
    requireOwnerPhoneVerification: true,
  },
  security: {
    autoSuspendAfterReports: 3,
    maxScansPerDeviceHourly: 25,
    requireConfirmForSensitiveActions: true,
    sessionTimeoutMinutes: 45,
  },
  notifications: {
    alertOwnerOnSuspiciousScan: true,
    notifyAdminsOnHighRiskReport: true,
    dailySummaryEnabled: true,
  },
  ui: {
    compactTables: false,
    defaultPageSize: 10,
  },
};

export const settingsService = {
  isServerPersistenceAvailable: false,

  async getSettings(): Promise<ServiceResult<PlatformSettings>> {
    return {
      data: structuredClone(READONLY_BASELINE),
      isDemoData: false,
      message: 'No approved platform settings table exists in Supabase yet.',
    };
  },

  async updateSettings(): Promise<never> {
    throw new Error(
      'Persistent settings storage is not available yet: no approved settings table exists in Supabase.',
    );
  },
};
