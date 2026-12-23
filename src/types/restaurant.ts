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
