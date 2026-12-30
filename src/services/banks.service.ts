import api from '@/lib/axios'
import { ApiResponse } from '@/types/api'

export interface BankAccount {
  id: number
  code: string
  name: string
  kind: 'empresa' | 'personal'
  currency: 'USD' | 'UYU'
  /** % of each company payment or collection; null in the company accounts */
  share: number | null
}

export interface BankCategory {
  id: number
  name: string
  concepts: { id: number; name: string }[]
}

/** The same payment or collection, shown in a personal account too */
export interface BankShare {
  accountId: number
  direction: 'salida' | 'entrada'
  amount: number
}

/** The collection a movement comes from: who paid and which invoices */
export interface BankCollection {
  number: string
  clientName: string
  clientKind: 'publico' | 'privado'
  invoices: { label: string; issueDate: string | null; currency: string; total: number }[]
}

export interface BankMovement {
  id: number
  accountId: number
  conceptId: number
  concept: string
  category: string
  status: 'realizado' | 'pendiente'
  /** "salida" is Debe, "entrada" is Haber */
  direction: 'salida' | 'entrada'
  date: string | null
  dueDate: string | null
  operation: string | null
  detail: string | null
  voucher: string | null
  amount: number
  amountUyu: number | null
  exchangeRate: number | null
  /** Set when it comes from a company account: it is changed there */
  parentId: number | null
  /** Set when it comes from Cobranzas: date, client and amount are changed there */
  collectionId: number | null
  /** Profit of the collection, in the account currency, and what each partner gets of it */
  profit: number | null
  /** Also set in the personal accounts, for their part of a collection */
  collection: BankCollection | null
  partners: { name: string; share: number; amount: number }[]
  shares: BankShare[]
}

export type BankMovementWithBalance = BankMovement & { balance: number }

export interface BankOverview {
  accounts: BankAccount[]
  categories: BankCategory[]
  pending: BankMovement[]
}

export interface BankStatement {
  account: BankAccount & { openingBalance: number; openingDate: string }
  movements: BankMovementWithBalance[]
  pending: BankMovementWithBalance[]
  balance: number
  toPay: number
  toCollect: number
  projected: number
}

export interface BankSummary {
  month: string
  accounts: BankAccount[]
  categories: BankCategory[]
  rows: { accountId: number; categoryId: number; conceptId: number; amount: number }[]
}

export type BankMovementForm = Omit<BankMovement, 'id' | 'concept' | 'category' | 'amount' | 'parentId' | 'collectionId' | 'profit' | 'partners' | 'collection'> & { amount: number | null }

const data = async <T>(request: Promise<{ data: ApiResponse<T> }>): Promise<T> => (await request).data.data

export const banksService = {
  overview: () => data<BankOverview>(api.get('/banks')),
  statement: (id: number) => data<BankStatement>(api.get(`/banks/accounts/${id}`)),
  /** Downloads the statement, whole or between two dates */
  downloadStatement: async (account: Pick<BankAccount, 'id' | 'name'>, period: { from: string; to: string } | null): Promise<void> => {
    const response = await api.get(`/banks/accounts/${account.id}/pdf`, { params: period ?? {}, responseType: 'blob' })
    const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `Resumen ${account.name}${period ? ` ${period.from} a ${period.to}` : ''}.pdf`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
  summary: (month: string) => data<BankSummary>(api.get(`/banks/summary?month=${month}`)),
  updateAccount: (id: number, form: { openingBalance: number; openingDate: string }) =>
    data<BankAccount>(api.patch(`/banks/accounts/${id}`, form)),
  saveCategory: (form: { name: string; concepts: string[] }) => data<BankCategory[]>(api.post('/banks/categories', form)),
  createMovement: (form: BankMovementForm) => data<BankMovement>(api.post('/banks/movements', form)),
  updateMovement: (id: number, form: BankMovementForm) => data<BankMovement>(api.patch(`/banks/movements/${id}`, form)),
  settle: (id: number, date: string) => data<BankMovement>(api.post(`/banks/movements/${id}/settle`, { date })),
  removeMovement: (id: number) => data<{ id: number }>(api.delete(`/banks/movements/${id}`)),
}

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Montevideo' })

const format = (value: number) => value.toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const plainAmount = format
export const bankMoney = (value: number, currency: string) =>
  `${value < 0 ? '−' : ''}${currency === 'USD' ? 'USD' : '$'} ${format(Math.abs(value))}`

/** "1.234,50", "1234.50" and "1.234" (thousands) all read as people write them here */
export const parseAmount = (text: string): number => {
  const clean = text.trim().replace(/\s/g, '')
  const plain = clean.includes(',')
    ? clean.replace(/\./g, '').replace(',', '.')
    : /^-?\d{1,3}(\.\d{3})+$/.test(clean)
      ? clean.replace(/\./g, '')
      : clean
  const value = Number(plain)
  return plain && Number.isFinite(value) ? Math.round(value * 100) / 100 : 0
}
/** An exchange rate has decimals, never thousands: "41.454" is 41,454 */
export const parseRate = (text: string): number => {
  const value = Number(text.trim().replace(',', '.'))
  return Number.isFinite(value) ? Math.round(value * 10000) / 10000 : 0
}
