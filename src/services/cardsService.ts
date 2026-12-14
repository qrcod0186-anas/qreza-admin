import { DEMO_CARDS, DEMO_SERVICES } from '@/src/data/demoData';
import type {
  BatchCreateCardsInput,
  CardFilterParams,
  CardStatus,
  CreateCardInput,
  QRCard,
  ServiceResult,
} from '@/src/types';

// In-memory local preview store (replace with Supabase client queries in Stage 2)
let cardsStore: QRCard[] = structuredClone(DEMO_CARDS);

const delay = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

export const cardsService = {
  async listCards(filters: CardFilterParams = {}): Promise<ServiceResult<QRCard[]>> {
    await delay();
    const query = filters.search?.trim().toLowerCase() ?? '';
    const filtered = cardsStore.filter((card) => {
      if (query) {
        const matchesSerial = card.serialNumber.toLowerCase().includes(query);
        const matchesBatch = (card.batchCode ?? '').toLowerCase().includes(query);
        const matchesOwner = (card.ownerName ?? '').toLowerCase().includes(query);
        if (!matchesSerial && !matchesBatch && !matchesOwner) return false;
      }
      if (filters.serviceId && filters.serviceId !== 'all' && card.serviceId !== filters.serviceId) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && card.status !== filters.status) {
        return false;
      }
      if (filters.createdFrom && card.createdAt.slice(0, 10) < filters.createdFrom) {
        return false;
      }
      if (filters.createdTo && card.createdAt.slice(0, 10) > filters.createdTo) {
        return false;
      }
      if (filters.activatedFrom) {
        if (!card.activatedAt || card.activatedAt.slice(0, 10) < filters.activatedFrom) {
          return false;
        }
      }
      if (filters.activatedTo) {
        if (!card.activatedAt || card.activatedAt.slice(0, 10) > filters.activatedTo) {
          return false;
        }
      }
      return true;
    });

    return { data: filtered, isDemoData: true };
  },

  async createCard(input: CreateCardInput): Promise<ServiceResult<QRCard>> {
    await delay();
    const service = DEMO_SERVICES.find((s) => s.id === input.serviceId) ?? DEMO_SERVICES[0];
    // NOTE: QR tokens are NEVER generated on the client. Token state stays backend_pending.
    const newCard: QRCard = {
      id: `crd_demo_${Date.now()}`,
      serialNumber: input.serialNumber.trim(),
      batchCode: null,
      serviceId: service.id,
      serviceNameAr: service.nameAr,
      serviceNameEn: service.nameEn,
      status: input.initialStatus,
      ownerId: null,
      ownerName: null,
      ownerPhone: null,
      tokenIssuanceStatus: 'backend_pending',
      scanCount: 0,
      createdAt: new Date().toISOString(),
      activatedAt: null,
      lastScanAt: null,
      notes: input.notes?.trim() || undefined,
    };
    cardsStore = [newCard, ...cardsStore];
    return { data: newCard, isDemoData: true };
  },

  async createBatchCards(input: BatchCreateCardsInput): Promise<ServiceResult<QRCard[]>> {
    await delay(240);
    const service = DEMO_SERVICES.find((s) => s.id === input.serviceId) ?? DEMO_SERVICES[0];
    const now = new Date().toISOString();
    const created: QRCard[] = input.serialNumbers.map((serial, idx) => ({
      id: `crd_batch_${Date.now()}_${idx}`,
      serialNumber: serial.trim(),
      batchCode: input.batchCode.trim() || `BATCH-${Date.now().toString().slice(-4)}`,
      serviceId: service.id,
      serviceNameAr: service.nameAr,
      serviceNameEn: service.nameEn,
      status: input.initialStatus,
      ownerId: null,
      ownerName: null,
      ownerPhone: null,
      tokenIssuanceStatus: 'backend_pending',
      scanCount: 0,
      createdAt: now,
      activatedAt: null,
      lastScanAt: null,
    }));
    cardsStore = [...created, ...cardsStore];
    return { data: created, isDemoData: true };
  },

  async updateCardStatus(cardId: string, nextStatus: CardStatus): Promise<ServiceResult<QRCard>> {
    await delay();
    const target = cardsStore.find((c) => c.id === cardId);
    if (!target) {
      throw new Error('Card not found in local preview store');
    }
    const updated: QRCard = {
      ...target,
      status: nextStatus,
      activatedAt:
        nextStatus === 'active' && !target.activatedAt ? new Date().toISOString() : target.activatedAt,
    };
    cardsStore = cardsStore.map((c) => (c.id === cardId ? updated : c));
    return { data: updated, isDemoData: true };
  },

  resetDemo(): void {
    cardsStore = structuredClone(DEMO_CARDS);
  },

  getSnapshot(): QRCard[] {
    return cardsStore;
  },
};
