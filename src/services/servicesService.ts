import { callAdminRpc, callListRpc } from '@/src/lib/supabase';
import type { PlatformService, ServiceFormInput, ServiceResult } from '@/src/types';
import {
  asRecord,
  asRecordArray,
  pickBoolean,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

function mapServiceRow(rec: DbRecord): PlatformService {
  return {
    id: pickString(rec, ['id', 'service_id']),
    slug: pickString(rec, ['slug', 'code']),
    nameAr: pickString(rec, ['name_ar', 'nameAr', 'title_ar'], '—'),
    nameEn: pickString(rec, ['name_en', 'nameEn', 'title_en'], '—'),
    descriptionAr: pickString(rec, ['description_ar', 'descriptionAr'], ''),
    descriptionEn: pickString(rec, ['description_en', 'descriptionEn'], ''),
    isActive: pickBoolean(rec, ['is_active', 'isActive', 'active'], true),
    displayOrder: pickNumber(rec, ['display_order', 'displayOrder', 'sort_order'], 1),
    linkedCardsCount: pickNumber(rec, ['linked_cards_count', 'linkedCardsCount', 'total_cards'], 0),
    activeCardsCount: pickNumber(rec, ['active_cards_count', 'activeCardsCount', 'active_cards'], 0),
    createdAt: pickString(rec, ['created_at', 'createdAt']),
    updatedAt: pickString(rec, ['updated_at', 'updatedAt', 'created_at']),
  };
}

export const servicesService = {
  async listServices(): Promise<ServiceResult<PlatformService[]>> {
    const raw = await callListRpc<unknown>('admin_list_services');
    const sorted = asRecordArray(raw)
      .map(mapServiceRow)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    return { data: sorted, isDemoData: false };
  },

  async upsertService(
    input: ServiceFormInput,
    existingId?: string,
  ): Promise<ServiceResult<PlatformService>> {
    const raw = await callAdminRpc<unknown>('admin_upsert_service', {
      p_id: existingId ?? null,
      p_slug: input.slug.trim(),
      p_name_ar: input.nameAr.trim(),
      p_name_en: input.nameEn.trim(),
      p_description_ar: input.descriptionAr.trim(),
      p_description_en: input.descriptionEn.trim(),
      p_display_order: input.displayOrder,
      p_is_active: input.isActive,
    });
    const rec = asRecord(raw);
    return { data: mapServiceRow(rec), isDemoData: false };
  },
};
