import api from '@/lib/axios'
import { ApiResponse, PaginatedResponse } from '@/types/api'
import { Importacion, CreateImportacionForm } from '@/types/importacion'

const toIsoDate = (date: string): string => {
  if (!date) return new Date().toISOString()
  if (date.includes('T')) return date
  return `${date}T00:00:00.000Z`
}

export type ImportDocumentType = 'factura_despachante' | 'factura_mercaderia' | 'otro'

export interface ImportDocument {
  id: number
  importId: number
  type: ImportDocumentType
  fileName: string
  fileSize: number
  createdAt: string
}

export type BrokerCostKey =
  | 'advanceVat'
  | 'transitGuide'
  | 'imaduni'
  | 'vat'
  | 'surcharge'
  | 'consularFees'
  | 'tcu'
  | 'auriStamps'
  | 'tsa'
  | 'otherExempt'
  | 'dispatchExpenses'
  | 'customsSurcharge'
  | 'fees'
  | 'externalFreight'
  | 'insuranceTax'
  | 'internalFreight'

/** What the API reads from a customs broker invoice; it is not stored */
export interface BrokerInvoice {
  number: string | null
  issueDate: string | null
  folder: string | null
  dua: string | null
  currency: 'UYU' | 'USD'
  exchangeRate: number | null
  cifUsd: number | null
  weight: number | null
  supplier: string | null
  costs: Partial<Record<BrokerCostKey, number>>
  otherConcepts: string[]
  unknown: { concept: string; amount: number }[]
  total: number | null
  balanced: boolean
}

const fileForm = (file: File): FormData => {
  const form = new FormData()
  form.append('file', file, file.name)
  return form
}
const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } }

export interface ImportacionFilters {
  page?: number
  limit?: number
  search?: string
  status?: string
  providerId?: string
  importDate?: string
  fromDate?: string
  toDate?: string
}

export const importacionesService = {
  getAll: async (
    filters: ImportacionFilters = {},
  ): Promise<PaginatedResponse<Importacion>> => {
    const params = new URLSearchParams()
    if (filters.page) params.append('page', filters.page.toString())
    if (filters.limit) params.append('limit', filters.limit.toString())
    if (filters.search) params.append('search', filters.search)
    if (filters.status) params.append('status', filters.status)
    if (filters.providerId) params.append('providerId', filters.providerId)
    if (filters.importDate) params.append('importDate', filters.importDate)
    if (filters.fromDate) params.append('fromDate', filters.fromDate)
    if (filters.toDate) params.append('toDate', filters.toDate)
    const response = await api.get<PaginatedResponse<Importacion>>(
      `/imports?${params.toString()}`,
    )
    return response.data
  },

  getById: async (id: string): Promise<Importacion> => {
    const response = await api.get<ApiResponse<Importacion>>(
      `/imports/${id}`,
    )
    return response.data.data
  },

  create: async (data: CreateImportacionForm): Promise<Importacion> => {
    const payload = {
      ...data,
      importDate: toIsoDate(data.importDate),
    }
    const response = await api.post<ApiResponse<Importacion>>('/imports', payload)
    return response.data.data
  },

  update: async (
    id: string,
    data: Partial<CreateImportacionForm>,
  ): Promise<Importacion> => {
    if (
      !data.folder ||
      data.providerId === undefined ||
      !data.transport ||
      data.exchangeRate === undefined ||
      data.packageCount === undefined ||
      data.totalWeight === undefined ||
      !data.originCurrency ||
      !data.importDate
    ) {
      throw new Error('Payload incompleto para actualizar importación')
    }

    const payload = {
      ...data,
      importDate: toIsoDate(data.importDate),
    }
    const response = await api.patch<ApiResponse<Importacion>>(
      `/imports/${id}`,
      payload,
    )
    return response.data.data
  },

  close: async (id: number): Promise<Importacion> => {
    const response = await api.post<ApiResponse<Importacion>>(`/imports/${id}/close`)
    return response.data.data
  },

  reopen: async (id: number): Promise<Importacion> => {
    const response = await api.post<ApiResponse<Importacion>>(`/imports/${id}/reopen`)
    return response.data.data
  },

  getNextFolder: async (): Promise<string> => {
    const response = await api.get<ApiResponse<{ folder: string }>>('/imports/next-folder')
    return response.data.data.folder
  },

  readBrokerInvoice: async (file: File): Promise<BrokerInvoice> => {
    const response = await api.post<ApiResponse<BrokerInvoice>>('/imports/read-broker-invoice', fileForm(file), MULTIPART)
    return response.data.data
  },

  getDocuments: async (id: number): Promise<ImportDocument[]> => {
    const response = await api.get<ApiResponse<ImportDocument[]>>(`/imports/${id}/documents`)
    return response.data.data
  },

  uploadDocument: async (id: number, type: ImportDocumentType, file: File): Promise<ImportDocument> => {
    const response = await api.post<ApiResponse<ImportDocument>>(
      `/imports/${id}/documents?type=${type}`,
      fileForm(file),
      MULTIPART,
    )
    return response.data.data
  },

  getDocumentFile: async (id: number, documentId: number): Promise<Blob> => {
    const response = await api.get(`/imports/${id}/documents/${documentId}/file`, { responseType: 'blob' })
    return new Blob([response.data], { type: 'application/pdf' })
  },

  deleteDocument: async (id: number, documentId: number): Promise<void> => {
    await api.delete(`/imports/${id}/documents/${documentId}`)
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/imports/${id}`)
  },

  changeEstado: async (
    id: string,
    status: Importacion['status'],
  ): Promise<Importacion> => {
    const response = await api.patch<ApiResponse<Importacion>>(
      `/imports/${id}`,
      { status },
    )
    return response.data.data
  },

  addLicitacion: async (
    id: string,
    licitacion_id: string,
  ): Promise<void> => {
    await api.post(`/imports/${id}/licitations`, { licitation_id: licitacion_id })
  },

  removeLicitacion: async (
    id: string,
    licitacion_id: string,
  ): Promise<void> => {
    await api.delete(`/imports/${id}/licitations/${licitacion_id}`)
  },
}
