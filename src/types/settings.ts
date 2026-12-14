export interface PlatformSettings {
  general: {
    platformNameAr: string;
    platformNameEn: string;
    supportEmail: string;
    defaultLanguage: 'ar' | 'en';
    maintenanceNoticeEnabled: boolean;
  };
  services: {
    allowMultiServicePerUser: boolean;
    maxCardsPerUserDefault: number;
    requireOwnerPhoneVerification: boolean;
  };
  security: {
    autoSuspendAfterReports: number;
    maxScansPerDeviceHourly: number;
    requireConfirmForSensitiveActions: boolean;
    sessionTimeoutMinutes: number;
  };
  notifications: {
    alertOwnerOnSuspiciousScan: boolean;
    notifyAdminsOnHighRiskReport: boolean;
    dailySummaryEnabled: boolean;
  };
  ui: {
    compactTables: boolean;
    defaultPageSize: 10 | 25 | 50;
  };
}
