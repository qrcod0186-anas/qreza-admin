import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type { PlatformService, ServiceFormInput, ServiceResult } from '@/src/types';
import { asRecord, asRecordArray, mapServiceRecord } from '@/src/utils/mappers';

export const servicesService = {
  async listServices(): Promise<ServiceResult<PlatformService[]>> {
    const raw = await callListRpc<unknown>('admin_list_services');
    const sorted = asRecordArray(raw, ['services'])
      .map(mapServiceRecord)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    return { data: sorted, isDemoData: false };
  },

  async upsertService(
    input: ServiceFormInput,
    existingId?: string,
  ): Promise<ServiceResult<PlatformService>> {
    const raw = await callAdminRpc<unknown>('admin_upsert_service', {
      p_service_id: existingId ?? null,
      p_service_code: input.serviceCode.trim(),
      p_service_name_ar: input.nameAr.trim(),
      p_service_name_en: input.nameEn.trim(),
      p_is_active: input.isActive,
      p_sort_order: input.sortOrder,
    });

    const unwrapped = Array.isArray(raw) ? raw[0] : raw;
    const rawRecord = asRecord(unwrapped);
    const rec =
      rawRecord.service && typeof rawRecord.service === 'object' && !Array.isArray(rawRecord.service)
        ? asRecord(rawRecord.service)
        : rawRecord;

    return { data: mapServiceRecord(rec), isDemoData: false };
  },
};
