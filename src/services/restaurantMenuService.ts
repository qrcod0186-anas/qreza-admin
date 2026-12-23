import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabase, SupabaseIntegrationError } from '@/src/lib/supabase';
import {
  getSafeImageUrl,
  toRestaurantIntegrationError,
} from '@/src/services/restaurantsService';
import type {
  ItemSizeFormInput,
  MenuCategoryFormInput,
  MenuItemFormInput,
  MenuRestaurantSummary,
  MenuValidationErrorCode,
  ModifierGroupFormInput,
  ModifierOptionFormInput,
  RestaurantItemModifierGroupLink,
  RestaurantItemSize,
  RestaurantMenuCategory,
  RestaurantMenuItem,
  RestaurantMenuSnapshot,
  RestaurantModifierGroup,
  RestaurantModifierOption,
  RestaurantRegistrationStatus,
  ServiceResult,
} from '@/src/types';
import {
  asRecord,
  pickBoolean,
  pickNullableString,
  pickNumber,
  pickString,
  type DbRecord,
} from '@/src/utils/mappers';

/**
 * Verified explicit column projections for Phase 3 Menu Management.
 * ZERO select('*') usage anywhere.
 */
export const MENU_RESTAURANT_SELECT_COLUMNS = [
  'id',
  'restaurant_name',
  'legal_name',
  'logo_url',
  'registration_status',
  'created_at',
].join(', ');

export const MENU_CATEGORY_SELECT_COLUMNS = [
  'id',
  'restaurant_id',
  'title_ar',
  'title_en',
  'icon',
  'sort_order',
  'is_active',
  'archived_at',
  'created_at',
  'updated_at',
].join(', ');

export const MENU_ITEM_SELECT_COLUMNS = [
  'id',
  'restaurant_id',
  'category_id',
  'name',
  'description',
  'price',
  'image_url',
  'prep_time_minutes',
  'is_available',
  'is_out_of_stock',
  'available_hours',
  'sort_order',
  'archived_at',
  'created_at',
  'updated_at',
].join(', ');

export const ITEM_SIZE_SELECT_COLUMNS = [
  'id',
  'restaurant_id',
  'item_id',
  'name',
  'price',
  'sort_order',
  'is_active',
  'archived_at',
  'created_at',
  'updated_at',
].join(', ');

export const MODIFIER_GROUP_SELECT_COLUMNS = [
  'id',
  'restaurant_id',
  'name',
  'is_required',
  'min_selections',
  'max_selections',
  'is_active',
  'sort_order',
  'archived_at',
  'created_at',
  'updated_at',
].join(', ');

export const MODIFIER_OPTION_SELECT_COLUMNS = [
  'id',
  'restaurant_id',
  'modifier_group_id',
  'name',
  'price',
  'is_active',
  'sort_order',
  'archived_at',
  'created_at',
  'updated_at',
].join(', ');

export const ITEM_MODIFIER_LINK_SELECT_COLUMNS = [
  'restaurant_id',
  'item_id',
  'modifier_group_id',
  'sort_order',
  'created_at',
].join(', ');

const VALID_STATUSES: RestaurantRegistrationStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

function normalizeStatus(raw: string): RestaurantRegistrationStatus {
  const lower = raw.trim().toLowerCase();
  if (VALID_STATUSES.includes(lower as RestaurantRegistrationStatus)) {
    return lower as RestaurantRegistrationStatus;
  }
  return 'pending';
}

function normalizeOptionalText(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseNonNegativeNumber(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const str = typeof raw === 'number' ? String(raw) : raw.trim();
  if (!str) return null;
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function parseNonNegativeInteger(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const str = typeof raw === 'number' ? String(raw) : raw.trim();
  if (!str) return null;
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < 0) return null;
  return num;
}

function parseOptionalNullableInteger(raw: number | string | null | undefined): {
  empty: boolean;
  value: number | null;
  valid: boolean;
} {
  if (raw === null || raw === undefined) return { empty: true, value: null, valid: true };
  const str = typeof raw === 'number' ? String(raw) : raw.trim();
  if (!str) return { empty: true, value: null, valid: true };
  if (!/^\d+$/.test(str)) return { empty: false, value: null, valid: false };
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < 0) return { empty: false, value: null, valid: false };
  return { empty: false, value: num, valid: true };
}

function parseAvailableHoursInput(raw?: string | null): {
  valid: boolean;
  value: unknown;
} {
  const trimmed = normalizeOptionalText(raw);
  if (trimmed === null) return { valid: true, value: null };
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { valid: true, value: JSON.parse(trimmed) as unknown };
    } catch {
      return { valid: false, value: null };
    }
  }
  return { valid: true, value: trimmed };
}

export function formatAvailableHoursForInput(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

function toMenuIntegrationError(error: unknown, fallbackContext?: string): SupabaseIntegrationError {
  if (error instanceof SupabaseIntegrationError) return error;

  const rec = asRecord(error);
  const code = pickNullableString(rec, ['code']) ?? undefined;
  const message =
    pickNullableString(rec, ['message', 'details', 'hint']) ??
    fallbackContext ??
    'Menu database operation failed.';

  if (code === '23503') {
    return new SupabaseIntegrationError(
      'Cannot complete this action because related records depend on this entry (foreign key RESTRICT constraint). Archive instead or unlink dependent records first.',
      '23503',
    );
  }
  if (code === '23505') {
    return new SupabaseIntegrationError(
      'A duplicate record or link already exists. Please reload and check existing entries.',
      '23505',
    );
  }
  if (code === '42501' || code === 'PGRST301') {
    return new SupabaseIntegrationError(
      message || 'Permission or RLS policy denied this menu action.',
      code,
    );
  }

  return toRestaurantIntegrationError({ message, code });
}

function assertRestaurantId(restaurantId: string): string {
  const clean = restaurantId.trim();
  if (!clean) {
    throw new SupabaseIntegrationError('A restaurant must be selected first.', 'VALIDATION_ERROR');
  }
  return clean;
}

function assertRecordId(id: string, label: string): string {
  const clean = id.trim();
  if (!clean) {
    throw new SupabaseIntegrationError(`${label} ID is required.`, 'VALIDATION_ERROR');
  }
  return clean;
}

function filterRecordArray(raw: unknown): DbRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is DbRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)),
  );
}

// ---------- Mappers ----------

export function mapMenuRestaurantSummary(rec: DbRecord): MenuRestaurantSummary {
  return {
    id: pickString(rec, ['id']),
    restaurantName: pickString(rec, ['restaurant_name'], ''),
    legalName: pickNullableString(rec, ['legal_name']),
    logoUrl: pickNullableString(rec, ['logo_url']),
    registrationStatus: normalizeStatus(pickString(rec, ['registration_status'], 'pending')),
    createdAt: pickString(rec, ['created_at'], ''),
  };
}

export function mapMenuCategoryRow(rec: DbRecord): RestaurantMenuCategory {
  return {
    id: pickString(rec, ['id']),
    restaurantId: pickString(rec, ['restaurant_id']),
    titleAr: pickString(rec, ['title_ar'], ''),
    titleEn: pickNullableString(rec, ['title_en']),
    icon: pickNullableString(rec, ['icon']),
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    isActive: pickBoolean(rec, ['is_active'], true),
    archivedAt: pickNullableString(rec, ['archived_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickNullableString(rec, ['updated_at']),
  };
}

export function mapMenuItemRow(rec: DbRecord): RestaurantMenuItem {
  return {
    id: pickString(rec, ['id']),
    restaurantId: pickString(rec, ['restaurant_id']),
    categoryId: pickString(rec, ['category_id']),
    name: pickString(rec, ['name'], ''),
    description: pickNullableString(rec, ['description']),
    price: pickNumber(rec, ['price'], 0),
    imageUrl: pickNullableString(rec, ['image_url']),
    prepTimeMinutes:
      rec.prep_time_minutes === null || rec.prep_time_minutes === undefined
        ? null
        : pickNumber(rec, ['prep_time_minutes'], 0),
    isAvailable: pickBoolean(rec, ['is_available'], true),
    isOutOfStock: pickBoolean(rec, ['is_out_of_stock'], false),
    availableHours: rec.available_hours ?? null,
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    archivedAt: pickNullableString(rec, ['archived_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickNullableString(rec, ['updated_at']),
  };
}

export function mapItemSizeRow(rec: DbRecord): RestaurantItemSize {
  return {
    id: pickString(rec, ['id']),
    restaurantId: pickString(rec, ['restaurant_id']),
    itemId: pickString(rec, ['item_id']),
    name: pickString(rec, ['name'], ''),
    price: pickNumber(rec, ['price'], 0),
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    isActive: pickBoolean(rec, ['is_active'], true),
    archivedAt: pickNullableString(rec, ['archived_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickNullableString(rec, ['updated_at']),
  };
}

export function mapModifierGroupRow(rec: DbRecord): RestaurantModifierGroup {
  return {
    id: pickString(rec, ['id']),
    restaurantId: pickString(rec, ['restaurant_id']),
    name: pickString(rec, ['name'], ''),
    isRequired: pickBoolean(rec, ['is_required'], false),
    minSelections: pickNumber(rec, ['min_selections'], 0),
    maxSelections: pickNumber(rec, ['max_selections'], 1),
    isActive: pickBoolean(rec, ['is_active'], true),
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    archivedAt: pickNullableString(rec, ['archived_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickNullableString(rec, ['updated_at']),
  };
}

export function mapModifierOptionRow(rec: DbRecord): RestaurantModifierOption {
  return {
    id: pickString(rec, ['id']),
    restaurantId: pickString(rec, ['restaurant_id']),
    modifierGroupId: pickString(rec, ['modifier_group_id']),
    name: pickString(rec, ['name'], ''),
    price: pickNumber(rec, ['price'], 0),
    isActive: pickBoolean(rec, ['is_active'], true),
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    archivedAt: pickNullableString(rec, ['archived_at']),
    createdAt: pickString(rec, ['created_at'], ''),
    updatedAt: pickNullableString(rec, ['updated_at']),
  };
}

export function mapItemModifierLinkRow(rec: DbRecord): RestaurantItemModifierGroupLink {
  return {
    restaurantId: pickString(rec, ['restaurant_id']),
    itemId: pickString(rec, ['item_id']),
    modifierGroupId: pickString(rec, ['modifier_group_id']),
    sortOrder: pickNumber(rec, ['sort_order'], 0),
    createdAt: pickString(rec, ['created_at'], ''),
  };
}

// ---------- Validation & Payload Builders ----------

export interface ValidationOutcome<K extends string, P> {
  valid: boolean;
  errors: Partial<Record<K, MenuValidationErrorCode>>;
  payload: P;
}

export function validateCategoryForm(input: MenuCategoryFormInput): ValidationOutcome<
  'titleAr' | 'titleEn' | 'icon' | 'sortOrder',
  {
    title_ar: string;
    title_en: string | null;
    icon: string | null;
    sort_order: number;
    is_active: boolean;
  }
> {
  const errors: Partial<Record<'titleAr' | 'titleEn' | 'icon' | 'sortOrder', MenuValidationErrorCode>> = {};

  const titleAr = (input.titleAr ?? '').trim();
  if (!titleAr) errors.titleAr = 'required';
  else if (titleAr.length > 160) errors.titleAr = 'too_long';

  const titleEn = normalizeOptionalText(input.titleEn);
  if (titleEn && titleEn.length > 160) errors.titleEn = 'too_long';

  const icon = normalizeOptionalText(input.icon);
  if (icon && icon.length > 100) errors.icon = 'too_long';

  const sortOrder = parseNonNegativeInteger(input.sortOrder);
  if (sortOrder === null) errors.sortOrder = 'invalid_integer';

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      title_ar: titleAr,
      title_en: titleEn,
      icon,
      sort_order: sortOrder ?? 0,
      is_active: Boolean(input.isActive),
    },
  };
}

export function validateMenuItemForm(input: MenuItemFormInput): ValidationOutcome<
  | 'categoryId'
  | 'name'
  | 'description'
  | 'price'
  | 'imageUrl'
  | 'prepTimeMinutes'
  | 'availableHours'
  | 'sortOrder',
  {
    category_id: string;
    name: string;
    description: string | null;
    price: number;
    image_url: string | null;
    prep_time_minutes: number | null;
    is_available: boolean;
    is_out_of_stock: boolean;
    available_hours: unknown;
    sort_order: number;
  }
> {
  const errors: Partial<
    Record<
      | 'categoryId'
      | 'name'
      | 'description'
      | 'price'
      | 'imageUrl'
      | 'prepTimeMinutes'
      | 'availableHours'
      | 'sortOrder',
      MenuValidationErrorCode
    >
  > = {};

  const categoryId = (input.categoryId ?? '').trim();
  if (!categoryId) errors.categoryId = 'required';

  const name = (input.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > 200) errors.name = 'too_long';

  const description = normalizeOptionalText(input.description);
  if (description && description.length > 2000) errors.description = 'too_long';

  const price = parseNonNegativeNumber(input.price);
  if (price === null) errors.price = 'invalid_price';

  const rawImageUrl = normalizeOptionalText(input.imageUrl);
  let imageUrl: string | null = null;
  if (rawImageUrl) {
    const safeUrl = getSafeImageUrl(rawImageUrl);
    if (!safeUrl) errors.imageUrl = 'invalid_url';
    else imageUrl = safeUrl;
  }

  const prepParsed = parseOptionalNullableInteger(input.prepTimeMinutes);
  if (!prepParsed.valid) errors.prepTimeMinutes = 'invalid_integer';

  const hoursParsed = parseAvailableHoursInput(input.availableHours);
  if (!hoursParsed.valid) errors.availableHours = 'invalid_json';

  const sortOrder = parseNonNegativeInteger(input.sortOrder);
  if (sortOrder === null) errors.sortOrder = 'invalid_integer';

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      category_id: categoryId,
      name,
      description,
      price: price ?? 0,
      image_url: imageUrl,
      prep_time_minutes: prepParsed.value,
      is_available: Boolean(input.isAvailable),
      is_out_of_stock: Boolean(input.isOutOfStock),
      available_hours: hoursParsed.value,
      sort_order: sortOrder ?? 0,
    },
  };
}

export function validateItemSizeForm(input: ItemSizeFormInput): ValidationOutcome<
  'itemId' | 'name' | 'price' | 'sortOrder',
  {
    item_id: string;
    name: string;
    price: number;
    sort_order: number;
    is_active: boolean;
  }
> {
  const errors: Partial<Record<'itemId' | 'name' | 'price' | 'sortOrder', MenuValidationErrorCode>> = {};

  const itemId = (input.itemId ?? '').trim();
  if (!itemId) errors.itemId = 'required';

  const name = (input.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > 120) errors.name = 'too_long';

  const price = parseNonNegativeNumber(input.price);
  if (price === null) errors.price = 'invalid_price';

  const sortOrder = parseNonNegativeInteger(input.sortOrder);
  if (sortOrder === null) errors.sortOrder = 'invalid_integer';

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      item_id: itemId,
      name,
      price: price ?? 0,
      sort_order: sortOrder ?? 0,
      is_active: Boolean(input.isActive),
    },
  };
}

export function validateModifierGroupForm(input: ModifierGroupFormInput): ValidationOutcome<
  'name' | 'minSelections' | 'maxSelections' | 'sortOrder',
  {
    name: string;
    is_required: boolean;
    min_selections: number;
    max_selections: number;
    is_active: boolean;
    sort_order: number;
  }
> {
  const errors: Partial<
    Record<'name' | 'minSelections' | 'maxSelections' | 'sortOrder', MenuValidationErrorCode>
  > = {};

  const name = (input.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > 160) errors.name = 'too_long';

  const minSelections = parseNonNegativeInteger(input.minSelections);
  if (minSelections === null) {
    errors.minSelections = 'invalid_integer';
  } else if (input.isRequired && minSelections < 1) {
    errors.minSelections = 'required_min_at_least_one';
  }

  // max_selections is integer NOT NULL DEFAULT 1 in public.restaurant_modifier_groups
  const maxSelections = parseNonNegativeInteger(input.maxSelections);
  if (maxSelections === null) {
    errors.maxSelections = 'invalid_integer';
  } else if (minSelections !== null && maxSelections < minSelections) {
    errors.maxSelections = 'invalid_min_max';
  }

  const sortOrder = parseNonNegativeInteger(input.sortOrder);
  if (sortOrder === null) errors.sortOrder = 'invalid_integer';

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      name,
      is_required: Boolean(input.isRequired),
      min_selections: minSelections ?? 0,
      max_selections: maxSelections ?? 1,
      is_active: Boolean(input.isActive),
      sort_order: sortOrder ?? 0,
    },
  };
}

export function validateModifierOptionForm(input: ModifierOptionFormInput): ValidationOutcome<
  'modifierGroupId' | 'name' | 'price' | 'sortOrder',
  {
    modifier_group_id: string;
    name: string;
    price: number;
    is_active: boolean;
    sort_order: number;
  }
> {
  const errors: Partial<
    Record<'modifierGroupId' | 'name' | 'price' | 'sortOrder', MenuValidationErrorCode>
  > = {};

  const modifierGroupId = (input.modifierGroupId ?? '').trim();
  if (!modifierGroupId) errors.modifierGroupId = 'required';

  const name = (input.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > 160) errors.name = 'too_long';

  const price = parseNonNegativeNumber(input.price);
  if (price === null) errors.price = 'invalid_price';

  const sortOrder = parseNonNegativeInteger(input.sortOrder);
  if (sortOrder === null) errors.sortOrder = 'invalid_integer';

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      modifier_group_id: modifierGroupId,
      name,
      price: price ?? 0,
      is_active: Boolean(input.isActive),
      sort_order: sortOrder ?? 0,
    },
  };
}

// ---------- Pure WithClient Helpers ----------

export async function listMenuRestaurantsWithClient(
  client: SupabaseClient,
): Promise<MenuRestaurantSummary[]> {
  const { data, error } = await client
    .from('restaurants')
    .select(MENU_RESTAURANT_SELECT_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) throw toMenuIntegrationError(error, 'Failed to load restaurants.');
  return filterRecordArray(data).map(mapMenuRestaurantSummary);
}

export async function loadRestaurantMenuSnapshotWithClient(
  client: SupabaseClient,
  restaurantId: string,
): Promise<RestaurantMenuSnapshot> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);

  const [catRes, itemRes, sizeRes, groupRes, optionRes, linkRes] = await Promise.all([
    client
      .from('restaurant_menu_categories')
      .select(MENU_CATEGORY_SELECT_COLUMNS)
      .eq('restaurant_id', cleanRestaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('restaurant_menu_items')
      .select(MENU_ITEM_SELECT_COLUMNS)
      .eq('restaurant_id', cleanRestaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('restaurant_item_sizes')
      .select(ITEM_SIZE_SELECT_COLUMNS)
      .eq('restaurant_id', cleanRestaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('restaurant_modifier_groups')
      .select(MODIFIER_GROUP_SELECT_COLUMNS)
      .eq('restaurant_id', cleanRestaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('restaurant_modifier_options')
      .select(MODIFIER_OPTION_SELECT_COLUMNS)
      .eq('restaurant_id', cleanRestaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('restaurant_item_modifier_groups')
      .select(ITEM_MODIFIER_LINK_SELECT_COLUMNS)
      .eq('restaurant_id', cleanRestaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (catRes.error) throw toMenuIntegrationError(catRes.error, 'Failed to load categories.');
  if (itemRes.error) throw toMenuIntegrationError(itemRes.error, 'Failed to load menu items.');
  if (sizeRes.error) throw toMenuIntegrationError(sizeRes.error, 'Failed to load item sizes.');
  if (groupRes.error) throw toMenuIntegrationError(groupRes.error, 'Failed to load modifier groups.');
  if (optionRes.error) throw toMenuIntegrationError(optionRes.error, 'Failed to load modifier options.');
  if (linkRes.error) throw toMenuIntegrationError(linkRes.error, 'Failed to load item modifier links.');

  return {
    restaurantId: cleanRestaurantId,
    categories: filterRecordArray(catRes.data).map(mapMenuCategoryRow),
    items: filterRecordArray(itemRes.data).map(mapMenuItemRow),
    sizes: filterRecordArray(sizeRes.data).map(mapItemSizeRow),
    modifierGroups: filterRecordArray(groupRes.data).map(mapModifierGroupRow),
    modifierOptions: filterRecordArray(optionRes.data).map(mapModifierOptionRow),
    itemModifierLinks: filterRecordArray(linkRes.data).map(mapItemModifierLinkRow),
  };
}

// --- Ownership Verification Helpers ---

async function assertBelongsToRestaurant(
  client: SupabaseClient,
  table: string,
  selectColumns: string,
  id: string,
  restaurantId: string,
  entityLabel: string,
): Promise<DbRecord> {
  const { data, error } = await client
    .from(table)
    .select(selectColumns)
    .eq('id', id)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (error) throw toMenuIntegrationError(error, `Failed to verify ${entityLabel}.`);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new SupabaseIntegrationError(
      `${entityLabel} was not found under the selected restaurant.`,
      'OWNERSHIP_MISMATCH',
    );
  }
  return asRecord(data);
}

function throwZeroRowsConflict(expectedUpdatedAt?: string | null): never {
  throw new SupabaseIntegrationError(
    expectedUpdatedAt
      ? 'Update affected 0 rows. This record may have been modified concurrently or denied by RLS policies. Please reload and try again.'
      : 'Update affected 0 rows. The record may not belong to this restaurant or RLS policies denied this update. Please reload and try again.',
    expectedUpdatedAt ? 'CONCURRENCY_CONFLICT' : '42501',
  );
}

// ---------- Categories CRUD + Archive/Restore ----------

export async function createCategoryWithClient(
  client: SupabaseClient,
  restaurantId: string,
  input: MenuCategoryFormInput,
): Promise<RestaurantMenuCategory> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const validation = validateCategoryForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid category fields.', 'VALIDATION_ERROR');
  }

  const { data, error } = await client
    .from('restaurant_menu_categories')
    .insert({ restaurant_id: cleanRestaurantId, ...validation.payload })
    .select(MENU_CATEGORY_SELECT_COLUMNS)
    .single();

  if (error) throw toMenuIntegrationError(error, 'Failed to create category.');
  const createdId = pickString(asRecord(data), ['id']);
  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    MENU_CATEGORY_SELECT_COLUMNS,
    createdId,
    cleanRestaurantId,
    'Category',
  );
  return mapMenuCategoryRow(verified);
}

export async function updateCategoryWithClient(
  client: SupabaseClient,
  restaurantId: string,
  categoryId: string,
  input: MenuCategoryFormInput,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantMenuCategory> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(categoryId, 'Category');
  const validation = validateCategoryForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid category fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Category',
  );

  let query = client
    .from('restaurant_menu_categories')
    .update(validation.payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MENU_CATEGORY_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, 'Failed to update category.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    MENU_CATEGORY_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Category',
  );
  return mapMenuCategoryRow(verified);
}

export async function setCategoryArchiveStateWithClient(
  client: SupabaseClient,
  restaurantId: string,
  categoryId: string,
  archived: boolean,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantMenuCategory> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(categoryId, 'Category');

  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Category',
  );

  // Strictly updates archived_at only; preserves the original is_active state.
  const payload = archived ? { archived_at: new Date().toISOString() } : { archived_at: null };

  let query = client
    .from('restaurant_menu_categories')
    .update(payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MENU_CATEGORY_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, archived ? 'Failed to archive category.' : 'Failed to restore category.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    MENU_CATEGORY_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Category',
  );
  return mapMenuCategoryRow(verified);
}

// ---------- Menu Items CRUD + Archive/Restore (NO is_active column!) ----------

export async function createMenuItemWithClient(
  client: SupabaseClient,
  restaurantId: string,
  input: MenuItemFormInput,
): Promise<RestaurantMenuItem> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const validation = validateMenuItemForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid menu item fields.', 'VALIDATION_ERROR');
  }

  // Verify category belongs to the exact same restaurant (composite FK requirement)
  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    'id, restaurant_id',
    validation.payload.category_id,
    cleanRestaurantId,
    'Category',
  );

  const { data, error } = await client
    .from('restaurant_menu_items')
    .insert({ restaurant_id: cleanRestaurantId, ...validation.payload })
    .select(MENU_ITEM_SELECT_COLUMNS)
    .single();

  if (error) throw toMenuIntegrationError(error, 'Failed to create menu item.');
  const createdId = pickString(asRecord(data), ['id']);
  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_menu_items',
    MENU_ITEM_SELECT_COLUMNS,
    createdId,
    cleanRestaurantId,
    'Menu item',
  );
  return mapMenuItemRow(verified);
}

export async function updateMenuItemWithClient(
  client: SupabaseClient,
  restaurantId: string,
  itemId: string,
  input: MenuItemFormInput,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantMenuItem> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(itemId, 'Menu item');
  const validation = validateMenuItemForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid menu item fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_items',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Menu item',
  );
  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_categories',
    'id, restaurant_id',
    validation.payload.category_id,
    cleanRestaurantId,
    'Category',
  );

  let query = client
    .from('restaurant_menu_items')
    .update(validation.payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MENU_ITEM_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, 'Failed to update menu item.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_menu_items',
    MENU_ITEM_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Menu item',
  );
  return mapMenuItemRow(verified);
}

export async function setMenuItemArchiveStateWithClient(
  client: SupabaseClient,
  restaurantId: string,
  itemId: string,
  archived: boolean,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantMenuItem> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(itemId, 'Menu item');

  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_items',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Menu item',
  );

  // Strictly uses archived_at only — restaurant_menu_items has NO is_active column.
  const payload = archived ? { archived_at: new Date().toISOString() } : { archived_at: null };

  let query = client
    .from('restaurant_menu_items')
    .update(payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MENU_ITEM_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, archived ? 'Failed to archive menu item.' : 'Failed to restore menu item.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_menu_items',
    MENU_ITEM_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Menu item',
  );
  return mapMenuItemRow(verified);
}

// ---------- Item Sizes CRUD + Archive/Restore ----------

export async function createItemSizeWithClient(
  client: SupabaseClient,
  restaurantId: string,
  input: ItemSizeFormInput,
): Promise<RestaurantItemSize> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const validation = validateItemSizeForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid size fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_menu_items',
    'id, restaurant_id',
    validation.payload.item_id,
    cleanRestaurantId,
    'Menu item',
  );

  const { data, error } = await client
    .from('restaurant_item_sizes')
    .insert({ restaurant_id: cleanRestaurantId, ...validation.payload })
    .select(ITEM_SIZE_SELECT_COLUMNS)
    .single();

  if (error) throw toMenuIntegrationError(error, 'Failed to create size.');
  const createdId = pickString(asRecord(data), ['id']);
  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_item_sizes',
    ITEM_SIZE_SELECT_COLUMNS,
    createdId,
    cleanRestaurantId,
    'Size',
  );
  return mapItemSizeRow(verified);
}

export async function updateItemSizeWithClient(
  client: SupabaseClient,
  restaurantId: string,
  sizeId: string,
  input: ItemSizeFormInput,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantItemSize> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(sizeId, 'Size');
  const validation = validateItemSizeForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid size fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_item_sizes',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Size',
  );

  let query = client
    .from('restaurant_item_sizes')
    .update({
      name: validation.payload.name,
      price: validation.payload.price,
      sort_order: validation.payload.sort_order,
      is_active: validation.payload.is_active,
    })
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(ITEM_SIZE_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, 'Failed to update size.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_item_sizes',
    ITEM_SIZE_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Size',
  );
  return mapItemSizeRow(verified);
}

export async function setItemSizeArchiveStateWithClient(
  client: SupabaseClient,
  restaurantId: string,
  sizeId: string,
  archived: boolean,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantItemSize> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(sizeId, 'Size');

  await assertBelongsToRestaurant(
    client,
    'restaurant_item_sizes',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Size',
  );

  // Strictly updates archived_at only; preserves the original is_active state.
  const payload = archived ? { archived_at: new Date().toISOString() } : { archived_at: null };

  let query = client
    .from('restaurant_item_sizes')
    .update(payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(ITEM_SIZE_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, archived ? 'Failed to archive size.' : 'Failed to restore size.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_item_sizes',
    ITEM_SIZE_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Size',
  );
  return mapItemSizeRow(verified);
}

// ---------- Modifier Groups CRUD + Archive/Restore ----------

export async function createModifierGroupWithClient(
  client: SupabaseClient,
  restaurantId: string,
  input: ModifierGroupFormInput,
): Promise<RestaurantModifierGroup> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const validation = validateModifierGroupForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid modifier group fields.', 'VALIDATION_ERROR');
  }

  const { data, error } = await client
    .from('restaurant_modifier_groups')
    .insert({ restaurant_id: cleanRestaurantId, ...validation.payload })
    .select(MODIFIER_GROUP_SELECT_COLUMNS)
    .single();

  if (error) throw toMenuIntegrationError(error, 'Failed to create modifier group.');
  const createdId = pickString(asRecord(data), ['id']);
  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_groups',
    MODIFIER_GROUP_SELECT_COLUMNS,
    createdId,
    cleanRestaurantId,
    'Modifier group',
  );
  return mapModifierGroupRow(verified);
}

export async function updateModifierGroupWithClient(
  client: SupabaseClient,
  restaurantId: string,
  groupId: string,
  input: ModifierGroupFormInput,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantModifierGroup> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(groupId, 'Modifier group');
  const validation = validateModifierGroupForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid modifier group fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_groups',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Modifier group',
  );

  let query = client
    .from('restaurant_modifier_groups')
    .update(validation.payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MODIFIER_GROUP_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, 'Failed to update modifier group.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_groups',
    MODIFIER_GROUP_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Modifier group',
  );
  return mapModifierGroupRow(verified);
}

export async function setModifierGroupArchiveStateWithClient(
  client: SupabaseClient,
  restaurantId: string,
  groupId: string,
  archived: boolean,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantModifierGroup> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(groupId, 'Modifier group');

  await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_groups',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Modifier group',
  );

  // Strictly updates archived_at only; preserves the original is_active state.
  const payload = archived ? { archived_at: new Date().toISOString() } : { archived_at: null };

  let query = client
    .from('restaurant_modifier_groups')
    .update(payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MODIFIER_GROUP_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, archived ? 'Failed to archive modifier group.' : 'Failed to restore modifier group.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_groups',
    MODIFIER_GROUP_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Modifier group',
  );
  return mapModifierGroupRow(verified);
}

// ---------- Modifier Options CRUD + Archive/Restore ----------

export async function createModifierOptionWithClient(
  client: SupabaseClient,
  restaurantId: string,
  input: ModifierOptionFormInput,
): Promise<RestaurantModifierOption> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const validation = validateModifierOptionForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid modifier option fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_groups',
    'id, restaurant_id',
    validation.payload.modifier_group_id,
    cleanRestaurantId,
    'Modifier group',
  );

  const { data, error } = await client
    .from('restaurant_modifier_options')
    .insert({ restaurant_id: cleanRestaurantId, ...validation.payload })
    .select(MODIFIER_OPTION_SELECT_COLUMNS)
    .single();

  if (error) throw toMenuIntegrationError(error, 'Failed to create modifier option.');
  const createdId = pickString(asRecord(data), ['id']);
  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_options',
    MODIFIER_OPTION_SELECT_COLUMNS,
    createdId,
    cleanRestaurantId,
    'Modifier option',
  );
  return mapModifierOptionRow(verified);
}

export async function updateModifierOptionWithClient(
  client: SupabaseClient,
  restaurantId: string,
  optionId: string,
  input: ModifierOptionFormInput,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantModifierOption> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(optionId, 'Modifier option');
  const validation = validateModifierOptionForm(input);
  if (!validation.valid) {
    throw new SupabaseIntegrationError('Please fix invalid modifier option fields.', 'VALIDATION_ERROR');
  }

  await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_options',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Modifier option',
  );

  let query = client
    .from('restaurant_modifier_options')
    .update({
      name: validation.payload.name,
      price: validation.payload.price,
      is_active: validation.payload.is_active,
      sort_order: validation.payload.sort_order,
    })
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MODIFIER_OPTION_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, 'Failed to update modifier option.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_options',
    MODIFIER_OPTION_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Modifier option',
  );
  return mapModifierOptionRow(verified);
}

export async function setModifierOptionArchiveStateWithClient(
  client: SupabaseClient,
  restaurantId: string,
  optionId: string,
  archived: boolean,
  expectedUpdatedAt?: string | null,
): Promise<RestaurantModifierOption> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanId = assertRecordId(optionId, 'Modifier option');

  await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_options',
    'id, restaurant_id',
    cleanId,
    cleanRestaurantId,
    'Modifier option',
  );

  // Strictly updates archived_at only; preserves the original is_active state.
  const payload = archived ? { archived_at: new Date().toISOString() } : { archived_at: null };

  let query = client
    .from('restaurant_modifier_options')
    .update(payload)
    .eq('id', cleanId)
    .eq('restaurant_id', cleanRestaurantId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select(MODIFIER_OPTION_SELECT_COLUMNS).maybeSingle();
  if (error) throw toMenuIntegrationError(error, archived ? 'Failed to archive modifier option.' : 'Failed to restore modifier option.');
  if (!data) throwZeroRowsConflict(expectedUpdatedAt);

  const verified = await assertBelongsToRestaurant(
    client,
    'restaurant_modifier_options',
    MODIFIER_OPTION_SELECT_COLUMNS,
    cleanId,
    cleanRestaurantId,
    'Modifier option',
  );
  return mapModifierOptionRow(verified);
}

// ---------- Item <-> Modifier Group Junction Link/Unlink ----------

export async function linkModifierGroupToItemWithClient(
  client: SupabaseClient,
  restaurantId: string,
  itemId: string,
  modifierGroupId: string,
  sortOrder: number | string = 0,
): Promise<RestaurantItemModifierGroupLink> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanItemId = assertRecordId(itemId, 'Menu item');
  const cleanGroupId = assertRecordId(modifierGroupId, 'Modifier group');
  const parsedSort = parseNonNegativeInteger(sortOrder);
  if (parsedSort === null) {
    throw new SupabaseIntegrationError('Sort order must be a non-negative integer.', 'VALIDATION_ERROR');
  }

  await Promise.all([
    assertBelongsToRestaurant(
      client,
      'restaurant_menu_items',
      'id, restaurant_id',
      cleanItemId,
      cleanRestaurantId,
      'Menu item',
    ),
    assertBelongsToRestaurant(
      client,
      'restaurant_modifier_groups',
      'id, restaurant_id',
      cleanGroupId,
      cleanRestaurantId,
      'Modifier group',
    ),
  ]);

  const existing = await client
    .from('restaurant_item_modifier_groups')
    .select(ITEM_MODIFIER_LINK_SELECT_COLUMNS)
    .eq('restaurant_id', cleanRestaurantId)
    .eq('item_id', cleanItemId)
    .eq('modifier_group_id', cleanGroupId)
    .maybeSingle();

  if (existing.error) {
    throw toMenuIntegrationError(existing.error, 'Failed to check existing modifier link.');
  }
  if (existing.data) {
    throw new SupabaseIntegrationError(
      'This modifier group is already linked to the selected item.',
      'DUPLICATE_LINK',
    );
  }

  const { error: insertError } = await client
    .from('restaurant_item_modifier_groups')
    .insert({
      restaurant_id: cleanRestaurantId,
      item_id: cleanItemId,
      modifier_group_id: cleanGroupId,
      sort_order: parsedSort,
    });

  if (insertError) throw toMenuIntegrationError(insertError, 'Failed to link modifier group.');

  const verified = await client
    .from('restaurant_item_modifier_groups')
    .select(ITEM_MODIFIER_LINK_SELECT_COLUMNS)
    .eq('restaurant_id', cleanRestaurantId)
    .eq('item_id', cleanItemId)
    .eq('modifier_group_id', cleanGroupId)
    .maybeSingle();

  if (verified.error || !verified.data) {
    throw new SupabaseIntegrationError(
      'Modifier group link could not be verified after saving.',
      'VERIFICATION_FAILED',
    );
  }

  return mapItemModifierLinkRow(asRecord(verified.data));
}

/**
 * Updates sort_order on restaurant_item_modifier_groups.
 * NOTE: This junction table has NO updated_at column, so optimistic conflict protection
 * compares against expectedSortOrder when provided.
 */
export async function updateItemModifierLinkSortOrderWithClient(
  client: SupabaseClient,
  restaurantId: string,
  itemId: string,
  modifierGroupId: string,
  sortOrder: number | string,
  expectedSortOrder?: number,
): Promise<RestaurantItemModifierGroupLink> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanItemId = assertRecordId(itemId, 'Menu item');
  const cleanGroupId = assertRecordId(modifierGroupId, 'Modifier group');
  const parsedSort = parseNonNegativeInteger(sortOrder);
  if (parsedSort === null) {
    throw new SupabaseIntegrationError('Sort order must be a non-negative integer.', 'VALIDATION_ERROR');
  }

  let query = client
    .from('restaurant_item_modifier_groups')
    .update({ sort_order: parsedSort })
    .eq('restaurant_id', cleanRestaurantId)
    .eq('item_id', cleanItemId)
    .eq('modifier_group_id', cleanGroupId);

  if (expectedSortOrder !== undefined) {
    query = query.eq('sort_order', expectedSortOrder);
  }

  const { data, error } = await query.select(ITEM_MODIFIER_LINK_SELECT_COLUMNS).maybeSingle();

  if (error) throw toMenuIntegrationError(error, 'Failed to update modifier link order.');
  if (!data) {
    throw new SupabaseIntegrationError(
      expectedSortOrder !== undefined
        ? 'Update affected 0 rows. The link sort order may have changed concurrently or been denied by RLS policies. Please reload and try again.'
        : 'Update affected 0 rows. The link may not exist under this restaurant or RLS policies denied this update. Please reload and try again.',
      expectedSortOrder !== undefined ? 'CONCURRENCY_CONFLICT' : '42501',
    );
  }

  // Re-read to verify persisted sort_order
  const verified = await client
    .from('restaurant_item_modifier_groups')
    .select(ITEM_MODIFIER_LINK_SELECT_COLUMNS)
    .eq('restaurant_id', cleanRestaurantId)
    .eq('item_id', cleanItemId)
    .eq('modifier_group_id', cleanGroupId)
    .maybeSingle();

  if (verified.error || !verified.data) {
    throw new SupabaseIntegrationError(
      'Modifier link order could not be verified after saving.',
      'VERIFICATION_FAILED',
    );
  }

  const mapped = mapItemModifierLinkRow(asRecord(verified.data));
  if (mapped.sortOrder !== parsedSort) {
    throw new SupabaseIntegrationError(
      'Modifier link sort order did not match after reloading from the database.',
      'VERIFICATION_FAILED',
    );
  }
  return mapped;
}

export async function unlinkModifierGroupFromItemWithClient(
  client: SupabaseClient,
  restaurantId: string,
  itemId: string,
  modifierGroupId: string,
): Promise<void> {
  const cleanRestaurantId = assertRestaurantId(restaurantId);
  const cleanItemId = assertRecordId(itemId, 'Menu item');
  const cleanGroupId = assertRecordId(modifierGroupId, 'Modifier group');

  // Strictly removes ONLY the junction row scoped by restaurant_id + item_id + modifier_group_id.
  const { data, error } = await client
    .from('restaurant_item_modifier_groups')
    .delete()
    .eq('restaurant_id', cleanRestaurantId)
    .eq('item_id', cleanItemId)
    .eq('modifier_group_id', cleanGroupId)
    .select(ITEM_MODIFIER_LINK_SELECT_COLUMNS);

  if (error) throw toMenuIntegrationError(error, 'Failed to unlink modifier group.');
  if (!Array.isArray(data) || data.length === 0) {
    throw new SupabaseIntegrationError(
      'Unlink affected 0 rows. The link may have already been removed or denied by RLS policies. Please reload.',
      '42501',
    );
  }

  const check = await client
    .from('restaurant_item_modifier_groups')
    .select(ITEM_MODIFIER_LINK_SELECT_COLUMNS)
    .eq('restaurant_id', cleanRestaurantId)
    .eq('item_id', cleanItemId)
    .eq('modifier_group_id', cleanGroupId)
    .maybeSingle();

  if (check.error) throw toMenuIntegrationError(check.error, 'Failed to verify unlink.');
  if (check.data) {
    throw new SupabaseIntegrationError(
      'Modifier group link still exists after unlink attempt.',
      'VERIFICATION_FAILED',
    );
  }
}

// ---------- Service Facade ----------

export const restaurantMenuService = {
  async listRestaurants(): Promise<ServiceResult<MenuRestaurantSummary[]>> {
    const data = await listMenuRestaurantsWithClient(requireSupabase());
    return { data, isDemoData: false };
  },

  async loadMenuSnapshot(restaurantId: string): Promise<ServiceResult<RestaurantMenuSnapshot>> {
    const data = await loadRestaurantMenuSnapshotWithClient(requireSupabase(), restaurantId);
    return { data, isDemoData: false };
  },

  async createCategory(restaurantId: string, input: MenuCategoryFormInput): Promise<RestaurantMenuCategory> {
    return createCategoryWithClient(requireSupabase(), restaurantId, input);
  },
  async updateCategory(
    restaurantId: string,
    categoryId: string,
    input: MenuCategoryFormInput,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantMenuCategory> {
    return updateCategoryWithClient(requireSupabase(), restaurantId, categoryId, input, expectedUpdatedAt);
  },
  async setCategoryArchived(
    restaurantId: string,
    categoryId: string,
    archived: boolean,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantMenuCategory> {
    return setCategoryArchiveStateWithClient(requireSupabase(), restaurantId, categoryId, archived, expectedUpdatedAt);
  },

  async createItem(restaurantId: string, input: MenuItemFormInput): Promise<RestaurantMenuItem> {
    return createMenuItemWithClient(requireSupabase(), restaurantId, input);
  },
  async updateItem(
    restaurantId: string,
    itemId: string,
    input: MenuItemFormInput,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantMenuItem> {
    return updateMenuItemWithClient(requireSupabase(), restaurantId, itemId, input, expectedUpdatedAt);
  },
  async setItemArchived(
    restaurantId: string,
    itemId: string,
    archived: boolean,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantMenuItem> {
    return setMenuItemArchiveStateWithClient(requireSupabase(), restaurantId, itemId, archived, expectedUpdatedAt);
  },

  async createSize(restaurantId: string, input: ItemSizeFormInput): Promise<RestaurantItemSize> {
    return createItemSizeWithClient(requireSupabase(), restaurantId, input);
  },
  async updateSize(
    restaurantId: string,
    sizeId: string,
    input: ItemSizeFormInput,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantItemSize> {
    return updateItemSizeWithClient(requireSupabase(), restaurantId, sizeId, input, expectedUpdatedAt);
  },
  async setSizeArchived(
    restaurantId: string,
    sizeId: string,
    archived: boolean,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantItemSize> {
    return setItemSizeArchiveStateWithClient(requireSupabase(), restaurantId, sizeId, archived, expectedUpdatedAt);
  },

  async createModifierGroup(restaurantId: string, input: ModifierGroupFormInput): Promise<RestaurantModifierGroup> {
    return createModifierGroupWithClient(requireSupabase(), restaurantId, input);
  },
  async updateModifierGroup(
    restaurantId: string,
    groupId: string,
    input: ModifierGroupFormInput,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantModifierGroup> {
    return updateModifierGroupWithClient(requireSupabase(), restaurantId, groupId, input, expectedUpdatedAt);
  },
  async setModifierGroupArchived(
    restaurantId: string,
    groupId: string,
    archived: boolean,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantModifierGroup> {
    return setModifierGroupArchiveStateWithClient(requireSupabase(), restaurantId, groupId, archived, expectedUpdatedAt);
  },

  async createModifierOption(restaurantId: string, input: ModifierOptionFormInput): Promise<RestaurantModifierOption> {
    return createModifierOptionWithClient(requireSupabase(), restaurantId, input);
  },
  async updateModifierOption(
    restaurantId: string,
    optionId: string,
    input: ModifierOptionFormInput,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantModifierOption> {
    return updateModifierOptionWithClient(requireSupabase(), restaurantId, optionId, input, expectedUpdatedAt);
  },
  async setModifierOptionArchived(
    restaurantId: string,
    optionId: string,
    archived: boolean,
    expectedUpdatedAt?: string | null,
  ): Promise<RestaurantModifierOption> {
    return setModifierOptionArchiveStateWithClient(requireSupabase(), restaurantId, optionId, archived, expectedUpdatedAt);
  },

  async linkModifierGroupToItem(
    restaurantId: string,
    itemId: string,
    modifierGroupId: string,
    sortOrder: number | string = 0,
  ): Promise<RestaurantItemModifierGroupLink> {
    return linkModifierGroupToItemWithClient(requireSupabase(), restaurantId, itemId, modifierGroupId, sortOrder);
  },
  async updateItemModifierLinkSortOrder(
    restaurantId: string,
    itemId: string,
    modifierGroupId: string,
    sortOrder: number | string,
    expectedSortOrder?: number,
  ): Promise<RestaurantItemModifierGroupLink> {
    return updateItemModifierLinkSortOrderWithClient(
      requireSupabase(),
      restaurantId,
      itemId,
      modifierGroupId,
      sortOrder,
      expectedSortOrder,
    );
  },
  async unlinkModifierGroupFromItem(
    restaurantId: string,
    itemId: string,
    modifierGroupId: string,
  ): Promise<void> {
    return unlinkModifierGroupFromItemWithClient(requireSupabase(), restaurantId, itemId, modifierGroupId);
  },
};
