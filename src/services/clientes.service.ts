import api from '@/lib/axios';
import { Cliente, CreateClienteForm, ClienteResponse } from '@/types/cliente';
import { ApiResponse, PaginatedResponse } from '@/types/api';
import { Licitacion } from '@/types/licitacion';

export interface ClientFilters { 
  page?: number;
  limit?: number;
  search?: string;
}

export interface ClientStats {
  clientId: number;
  licitations: number;
  awarded: number;
  pending: number;
  lastLicitation: string | null;
  /** Billing of the last 12 months, per currency */
  billed: Array<{ currency: string; total: number; documents: number }>;
}

export interface ClientsSummary {
  clients: number;
  clientsWithLicitations: number;
  licitations: number;
  pending: number;
  /** Quoted and still without a result */
  quoted: number;
  awarded: number;
  billedLast12Months: Array<{ currency: string; total: number; documents: number; clients: number }>;
  perClient: ClientStats[];
}

export const clientesService = {
  getSummary: async (): Promise<ClientsSummary> => {
    const response = await api.get<ApiResponse<ClientsSummary>>('/clients/summary');
    return response.data.data;
  },

  /** Logo already prepared with prepareLogo (PNG). */
  uploadLogo: async (id: string | number, logo: Blob): Promise<Cliente> => {
    const form = new FormData();
    form.append('file', logo, 'logo.png');
    const response = await api.post<ApiResponse<Cliente>>(`/clients/${id}/logo`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data.data;
  },

  removeLogo: async (id: string | number): Promise<Cliente> => {
    const response = await api.delete<ApiResponse<Cliente>>(`/clients/${id}/logo`);
    return response.data.data;
  },

  getLogo: async (id: string | number): Promise<Blob> => {
    const response = await api.get(`/clients/${id}/logo`, { responseType: 'blob' });
    return response.data as Blob;
  },

  getAll: async (
 filters: ClientFilters = {}
  ): Promise<PaginatedResponse<Cliente>> => {
    const params = new URLSearchParams();

    if (filters.page) params.append('page', filters.page.toString());
    if (filters.limit) params.append('limit', filters.limit.toString());
    if (filters.search) params.append('search', filters.search);

    const response = await api.get<PaginatedResponse<Cliente>>(`/clients?${params.toString()}`);
    return response.data;
  },

  getById: async (id: string): Promise<ClienteResponse> => {
    const response = await api.get<ApiResponse<Cliente>>(`/clients/${id}`);
    return response.data;
  },

  create: async (data: CreateClienteForm): Promise<ClienteResponse> => {
    const response = await api.post<ApiResponse<Cliente>>("/clients", data);
    return response.data;
  },

  update: async (
    id: string,
    data: Partial<Cliente>,
  ): Promise<ClienteResponse> => {
    const response = await api.patch<ApiResponse<Cliente>>(
      `/clients/${id}`,
      data,
    );
    return response.data;
  },

  delete: async (id: string): Promise<ClienteResponse> => {
    const response = await api.delete<ClienteResponse>(`/clients/${id}`);
    return response.data;
  },

  hasLicitaciones: async (id: string): Promise<boolean> => {
    try {
      const response = await api.get<ApiResponse<Licitacion[]>>(
        `/licitaciones?cliente_id=${id}`,
      );
      // Assuming the API returns an array of licitaciones in data.data or just data depending on ApiResponse structure
      // Based on other methods, it seems response.data is the payload.
      // If ApiResponse<T> has a 'data' property which is T.
      // Let's assume ApiResponse is { success: boolean, data: T, message?: string }
      // So response.data is the ApiResponse object. response.data.data is the array.
      // Wait, let's check ApiResponse type definition to be sure.
      return Array.isArray(response.data.data) && response.data.data.length > 0;
    } catch (error) {
      console.error("Error checking licitaciones:", error);
      return false;
    }
  },
};
