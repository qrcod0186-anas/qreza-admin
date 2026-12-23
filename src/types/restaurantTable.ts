import type { CardStatus } from './card';
import type { RestaurantRegistrationStatus } from './restaurant';

/**
 * Internal restaurant projection for Phase 4 Tables Management.
 * serviceId is used strictly internally to query restaurant-service QR cards
 * via admin_list_cards and MUST NEVER be displayed in the UI.
 */
export interface TableRestaurantOption {
  id: string;
  restaurantName: string;
  legalName: string | null;
  registrationStatus: RestaurantRegistrationStatus;
  serviceId: string | null;
  createdAt: string;
}

/**
 * Verified columns of public.restaurant_tables:
 * id, restaurant_id, table_number, table_name, seats, qr_card_id,
 * sort_order, is_active, archived_at, created_at, updated_at
 */
export interface RestaurantTableRecord {
  id: string;
  restaurantId: string;
  tableNumber: string;
  tableName: string | null;
  seats: number;
  qrCardId: string | null;
  sortOrder: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Strictly the 5 editable fields permitted in the general table form.
 * Never includes id, restaurant_id, created_at, updated_at, or qr_card_id.
 */
export interface RestaurantTableFormInput {
  tableNumber: string;
  tableName?: string | null;
  seats: number | string;
  sortOrder: number | string;
  isActive: boolean;
}

export type RestaurantTableValidationErrorCode =
  | 'required'
  | 'invalid_table_number_length'
  | 'invalid_seats'
  | 'too_long'
  | 'invalid_integer';

export type RestaurantTableArchiveFilter = 'active' | 'archived' | 'all';

/**
 * Safe minimal projection of an available QR card returned by admin_list_cards.
 * NEVER contains qr_token or secret URLs.
 */
export interface AssignableQrCard {
  id: string;
  serialNumber: string;
  serviceId: string;
  status: CardStatus;
}

export interface CardsPageResult {
  cards: AssignableQrCard[];
  page: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  totalCount: number | null;
}

export interface RestaurantTablePermissionContext {
  canManageRestaurants: boolean;
  canManageCards: boolean;
}
