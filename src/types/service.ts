export interface PlatformService {
  id: string;
  serviceCode: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  sortOrder: number;
  linkedCardsCount: number;
  activeCardsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceFormInput {
  serviceCode: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  isActive: boolean;
}
