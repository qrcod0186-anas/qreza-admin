import { activationsService } from './activationsService';
import { adminManagementService } from './adminManagementService';
import { alertsService } from './alertsService';
import { auditLogsService } from './auditLogsService';
import { cardsService } from './cardsService';
import { dashboardService } from './dashboardService';
import { servicesService } from './servicesService';
import { settingsService } from './settingsService';
import { usersService } from './usersService';
import { visitorProtectionService } from './visitorProtectionService';

export {
  activationsService,
  adminManagementService,
  alertsService,
  auditLogsService,
  cardsService,
  dashboardService,
  servicesService,
  settingsService,
  usersService,
  visitorProtectionService,
};

export function resetAllDemoStores(): void {
  cardsService.resetDemo();
  usersService.resetDemo();
  servicesService.resetDemo();
  activationsService.resetDemo();
  visitorProtectionService.resetDemo();
  alertsService.resetDemo();
  auditLogsService.resetDemo();
  adminManagementService.resetDemo();
  settingsService.resetDemo();
}
