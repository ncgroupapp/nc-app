import api from '@/lib/axios';
import { Proveedor, CreateProveedorForm } from '@/types/proveedor';
import { ApiResponse, PaginatedResponse } from '@/types/api';

/** uy: Uruguayan providers, ext: foreign ones, incomplete: Uruguayan without RUT or no email/phone */
export type ProviderScope = 'uy' | 'ext' | 'incomplete';

export interface ProviderFilters {
  page?: number;
  limit?: number;
  search?: string;
  scope?: ProviderScope;
}

export interface ProviderSummary {
  total: number;
  uruguay: number;
  foreign: number;
  withoutRut: number;
  withoutContact: number;
  countries: Array<{ country: string; providers: number }>;
}

export const proveedoresService = {
  getAll: async (filters: ProviderFilters = {}): Promise<PaginatedResponse<Proveedor>> => {
    const params = new URLSearchParams();
    if (filters.page) params.append('page', filters.page.toString());
    if (filters.limit) params.append('limit', filters.limit.toString());
    if (filters.search) params.append('search', filters.search);
    if (filters.scope) params.append('scope', filters.scope);
    const response = await api.get<PaginatedResponse<Proveedor>>(`/providers?${params.toString()}`);
    return response.data;
  },

  getSummary: async (): Promise<ProviderSummary> => {
    const response = await api.get<ApiResponse<ProviderSummary>>('/providers/summary');
    return response.data.data;
  },

  getById: async (id: string): Promise<Proveedor> => {
    const response = await api.get<ApiResponse<Proveedor>>(`/providers/${id}`);
    return response.data.data;
  },

  create: async (data: CreateProveedorForm): Promise<Proveedor> => {
    const response = await api.post<ApiResponse<Proveedor>>('/providers', data);
    return response.data.data;
  },

  update: async (id: string, data: Partial<Proveedor>): Promise<Proveedor> => {
    const response = await api.patch<ApiResponse<Proveedor>>(`/providers/${id}`, data);
    return response.data.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/providers/${id}`);
  }
};
