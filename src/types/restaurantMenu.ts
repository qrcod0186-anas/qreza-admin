import type { RestaurantRegistrationStatus } from './restaurant';

/**
 * Lightweight projection of public.restaurants used strictly for selecting
 * a restaurant in Phase 3 Menu Management. Read-only — never mutates status.
 */
export interface MenuRestaurantSummary {
  id: string;
  restaurantName: string;
  legalName: string | null;
  logoUrl: string | null;
  registrationStatus: RestaurantRegistrationStatus;
  createdAt: string;
}

/**
 * Verified columns of public.restaurant_menu_categories:
 * id, restaurant_id, title_ar, title_en, icon, sort_order, is_active,
 * archived_at, created_at, updated_at
 */
export interface RestaurantMenuCategory {
  id: string;
  restaurantId: string;
  titleAr: string;
  titleEn: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/**
 * Verified columns of public.restaurant_menu_items:
 * id, restaurant_id, category_id, name, description, price, image_url,
 * prep_time_minutes, is_available, is_out_of_stock, available_hours,
 * sort_order, archived_at, created_at, updated_at
 *
 * NOTE: public.restaurant_menu_items has NO is_active column.
 */
export interface RestaurantMenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  isAvailable: boolean;
  isOutOfStock: boolean;
  availableHours: unknown;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/**
 * Verified columns of public.restaurant_item_sizes:
 * id, restaurant_id, item_id, name, price, sort_order, is_active,
 * archived_at, created_at, updated_at
 */
export interface RestaurantItemSize {
  id: string;
  restaurantId: string;
  itemId: string;
  name: string;
  price: number;
  sortOrder: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/**
 * Verified columns of public.restaurant_modifier_groups:
 * id, restaurant_id, name, is_required, min_selections, max_selections,
 * is_active, sort_order, archived_at, created_at, updated_at
 */
export interface RestaurantModifierGroup {
  id: string;
  restaurantId: string;
  name: string;
  isRequired: boolean;
  minSelections: number;
  maxSelections: number | null;
  isActive: boolean;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/**
 * Verified columns of public.restaurant_modifier_options:
 * id, restaurant_id, modifier_group_id, name, price, is_active,
 * sort_order, archived_at, created_at, updated_at
 */
export interface RestaurantModifierOption {
  id: string;
  restaurantId: string;
  modifierGroupId: string;
  name: string;
  price: number;
  isActive: boolean;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/**
 * Verified columns of public.restaurant_item_modifier_groups:
 * restaurant_id, item_id, modifier_group_id, sort_order, created_at
 */
export interface RestaurantItemModifierGroupLink {
  restaurantId: string;
  itemId: string;
  modifierGroupId: string;
  sortOrder: number;
  createdAt: string;
}

export interface RestaurantMenuSnapshot {
  restaurantId: string;
  categories: RestaurantMenuCategory[];
  items: RestaurantMenuItem[];
  sizes: RestaurantItemSize[];
  modifierGroups: RestaurantModifierGroup[];
  modifierOptions: RestaurantModifierOption[];
  itemModifierLinks: RestaurantItemModifierGroupLink[];
}

export type MenuArchiveFilter = 'active' | 'archived' | 'all';

export type MenuValidationErrorCode =
  | 'required'
  | 'too_long'
  | 'invalid_price'
  | 'invalid_integer'
  | 'invalid_url'
  | 'invalid_min_max'
  | 'required_min_at_least_one'
  | 'invalid_json';

export interface MenuCategoryFormInput {
  titleAr: string;
  titleEn?: string | null;
  icon?: string | null;
  sortOrder: number | string;
  isActive: boolean;
}

export interface MenuItemFormInput {
  categoryId: string;
  name: string;
  description?: string | null;
  price: number | string;
  imageUrl?: string | null;
  prepTimeMinutes?: number | string | null;
  isAvailable: boolean;
  isOutOfStock: boolean;
  availableHours?: string | null;
  sortOrder: number | string;
}

export interface ItemSizeFormInput {
  itemId: string;
  name: string;
  price: number | string;
  sortOrder: number | string;
  isActive: boolean;
}

export interface ModifierGroupFormInput {
  name: string;
  isRequired: boolean;
  minSelections: number | string;
  maxSelections?: number | string | null;
  isActive: boolean;
  sortOrder: number | string;
}

export interface ModifierOptionFormInput {
  modifierGroupId: string;
  name: string;
  price: number | string;
  isActive: boolean;
  sortOrder: number | string;
}
