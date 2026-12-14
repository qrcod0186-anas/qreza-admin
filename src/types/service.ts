export interface PlatformService {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  isActive: boolean;
  displayOrder: number;
  linkedCardsCount: number;
  activeCardsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceFormInput {
  nameAr: string;
  nameEn: string;
  slug: string;
  descriptionAr: string;
  descriptionEn: string;
  displayOrder: number;
  isActive: boolean;
}
