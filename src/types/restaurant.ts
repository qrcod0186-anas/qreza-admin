export type RestaurantRegistrationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

/**
 * Mapped strictly from verified public.restaurants columns used in Phase 1.
 * Does not include owner_name or any unverified/sensitive fields.
 */
export interface RestaurantRequest {
  id: string;
  restaurantName: string;
  legalName: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  registrationStatus: RestaurantRegistrationStatus;
  adminNotes: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface RestaurantFilterParams {
  search?: string;
  status?: RestaurantRegistrationStatus | 'all';
}

/**
 * Mapped strictly from verified Phase 2 public.restaurants columns.
 * Excludes owner_user_id, service_id, approved_by, and non-existent owner_name.
 */
export interface RestaurantRecord {
  id: string;
  restaurantName: string;
  legalName: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  registrationStatus: RestaurantRegistrationStatus;
  adminNotes: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/**
 * Strictly the 8 editable restaurant profile fields permitted in Phase 2.
 */
export interface RestaurantProfileUpdateInput {
  restaurantName: string;
  legalName?: string | null;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
}

export type RestaurantProfileFieldKey = keyof RestaurantProfileUpdateInput;

export interface RestaurantProfileUpdatePayload {
  restaurant_name: string;
  legal_name: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logo_url: string | null;
  banner_url: string | null;
}

export type RestaurantRecordAllowedNextStatus = 'suspended' | 'approved';
