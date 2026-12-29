import api from '@/lib/axios';
import { ApiResponse, PaginatedResponse } from '@/types/api';

// Types matching backend entity
export enum LicitationStatus {
  PENDING = 'Pending',
  QUOTED = 'Quoted',
  PARTIAL_ADJUDICATION = 'Partial Adjudication',
  NOT_ADJUDICATED = 'Not Adjudicated',
  TOTAL_ADJUDICATION = 'Total Adjudication',
  CLOSED = 'Closed',
}

export interface LicitationProduct {
  id: number;
  productId: number;
  quantity: number;
  product: {
    id: number;
    name: string;
    stockQuantity?: number;
    brand?: string;
    model?: string;
  };
}

export interface Licitation {
  id: number;
  startDate: string;
  deadlineDate: string;
  clientId: number;
  callNumber: string;
  internalNumber: string;
  status: LicitationStatus;
  createdAt: string;
  updatedAt: string;
  client?: {
    id: number;
    name: string;
    identifier: string;
    contacts?: Array<{
      name: string;
      email: string;
      phone?: string;
      address?: string;
    }>;
  };
  /** @deprecated Use licitationProducts instead */
  products?: Array<{
    id: number;
    name: string;
    stockQuantity?: number;
    brand?: string;
    model?: string;
  }>;
  licitationProducts?: LicitationProduct[];
  quotations?: Array<{
    id: number;
    quotationIdentifier: string;
    status: string;
  }>;
}

export interface ProductWithQuantityDto {
  productId: number;
  quantity: number;
}

export interface CreateLicitationDto {
  startDate: string;
  deadlineDate: string;
  clientId: number;
  callNumber: string;
  /** Optional: the backend assigns the next correlative (NC-<year>-<nnn>) */
  internalNumber?: string;
  products?: ProductWithQuantityDto[];
  /** @deprecated Use products instead */
  productIds?: number[];
}

export interface UpdateLicitationDto {
  startDate?: string;
  deadlineDate?: string;
  clientId?: number;
  callNumber?: string;
  internalNumber?: string;
  products?: ProductWithQuantityDto[];
  /** @deprecated Use products instead */
  productIds?: number[];
  status?: LicitationStatus;
}

export interface LicitationFilters {
  page?: number;
  search?: string;
  status?: LicitationStatus;
  clientId?: number;
  clientIds?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface CostComparisonOffer {
  offerId: number;
  providerId: number;
  providerName: string;
  /** Brand the provider offers (null when it was not loaded). */
  brand: string | null;
  currency: string;
  /** Unit price without VAT. */
  price: number;
  /** VAT percentage (e.g. 22). */
  iva: number;
  /** Delivery time in days. */
  delivery: number;
  origin: string | null;
  /** Person who loaded the offer (null in older offers). */
  loadedBy: string | null;
}

export interface CostComparisonProduct {
  productId: number;
  name: string;
  code: string | null;
  productBrand: string | null;
  quantity: number;
  /** Cheapest (with VAT) first. */
  offers: CostComparisonOffer[];
}

/** Quoted amount (with IVA) per month of one year, status and currency */
export interface LicitationMonthlyAmounts {
  firstYear: number;
  months: Array<{ month: number; status: LicitationStatus; currency: string; total: number; count: number }>;
}

export const licitacionesService = {
  getMonthlyAmounts: async (year: number): Promise<LicitationMonthlyAmounts> => {
    const response = await api.get<ApiResponse<LicitationMonthlyAmounts>>('/licitations/monthly-amounts', { params: { year } });
    return response.data.data;
  },

  /** Licitations per status over all of them. */
  getStatusCounts: async (): Promise<Record<LicitationStatus, number>> => {
    const response = await api.get<ApiResponse<Record<LicitationStatus, number>>>('/licitations/status-counts');
    return response.data.data;
  },
  getCostComparison: async (id: number): Promise<CostComparisonProduct[]> => {
    const response = await api.get<ApiResponse<CostComparisonProduct[]>>(`/licitations/${id}/cost-comparison`);
    return response.data.data;
  },

  getAll: async (filters: LicitationFilters = {}): Promise<PaginatedResponse<Licitation>> => {
    const params = new URLSearchParams();
    if (filters.page) params.append('page', filters.page.toString());
    if (filters.search) params.append('search', filters.search);
    if (filters.status) params.append('status', filters.status);
    if (filters.clientId) params.append('clientId', filters.clientId.toString());
    if (filters.clientIds) params.append('clientIds', filters.clientIds);
    if (filters.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.append('dateTo', filters.dateTo);

    const response = await api.get<PaginatedResponse<Licitation>>(`/licitations?${params.toString()}`);
    return response.data;
  },

  /** Quotations that would be deleted with the licitation, and whether deleting is allowed. */
  getDeleteImpact: async (
    id: number,
  ): Promise<{ quotations: Array<{ id: number; identifier: string; status: string }>; adjudications: number; deliveries: number; canDelete: boolean }> => {
    const response = await api.get<ApiResponse<{ quotations: Array<{ id: number; identifier: string; status: string }>; adjudications: number; deliveries: number; canDelete: boolean }>>(`/licitations/${id}/delete-impact`);
    return response.data.data;
  },

  getNextInternalNumber: async (): Promise<string> => {
    const response = await api.get<ApiResponse<{ internalNumber: string }>>('/licitations/next-internal-number');
    return response.data.data.internalNumber;
  },

  getById: async (id: number): Promise<Licitation> => {
    const response = await api.get<ApiResponse<Licitation>>(`/licitations/${id}`);
    return response.data.data;
  },

  create: async (data: CreateLicitationDto): Promise<Licitation> => {
    const response = await api.post<ApiResponse<Licitation>>('/licitations', data);
    return response.data.data;
  },

  update: async (id: number, data: UpdateLicitationDto): Promise<Licitation> => {
    const response = await api.patch<ApiResponse<Licitation>>(`/licitations/${id}`, data);
    return response.data.data;
  },

  delete: async (id: number): Promise<void> => {
    await api.delete(`/licitations/${id}`);
  },

  close: async (id: number): Promise<Licitation> => {
    const response = await api.patch<ApiResponse<Licitation>>(`/licitations/${id}/close`);
    return response.data.data;
  },
};
