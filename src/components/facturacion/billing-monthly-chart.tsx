'use client'

import { formatFullMoney } from '@/components/dashboard/overview/format'
import {
  ChartCurrency, currentYear, MonthlyCurrencyChart, MonthValue, monthsOf, YearSeries,
} from '@/components/common/monthly-currency-chart'
import { billingService, BillingSummaryRow } from '@/services/billing.service'

/** One request per month: the list summary already gives the totals per currency for a date range */
async function loadYear(year: number): Promise<YearSeries> {
  const months = monthsOf(year)
  const summaries = await Promise.all(
    months.map((month, i) => {
      const lastDay = new Date(Date.UTC(year, i + 1, 0)).getUTCDate()
      return billingService
        .getAll({ limit: 1, dateFrom: `${month}-01`, dateTo: `${month}-${lastDay}` })
        .then((r) => r.summary)
    }),
  )
  const pick = (rows: BillingSummaryRow[], currency: ChartCurrency, month: string): MonthValue => {
    const row = rows.find((r) => r.currency === currency)
    const credited = row?.creditNoteTotal ?? 0
    return {
      month,
      value: row?.net ?? 0,
      extra: credited,
      detail: credited > 0
        ? `Facturado ${formatFullMoney(row?.invoiceTotal ?? 0, currency)} · NC − ${formatFullMoney(credited, currency)}`
        : undefined,
    }
  }
  return {
    UYU: summaries.map((rows, i) => pick(rows, 'UYU', months[i])),
    USD: summaries.map((rows, i) => pick(rows, 'USD', months[i])),
  }
}

/** Year of the oldest dated document */
async function loadFirstYear(): Promise<number> {
  const filters = { limit: 1, sort: 'fecha_desc' as const, dateTo: '2999-12-31' }
  const { meta } = await billingService.getAll(filters)
  if (!meta.total) return currentYear()
  const oldest = await billingService.getAll({ ...filters, page: meta.total })
  return Number(oldest.data[0]?.issueDate?.slice(0, 4)) || currentYear()
}

const creditNotesFooter = (currency: ChartCurrency, months: MonthValue[]) => {
  const credited = months.reduce((sum, m) => sum + (m.extra ?? 0), 0)
  return credited > 0 ? (
    <>Incluye notas de crédito por <b className="text-amber-700">− {formatFullMoney(credited, currency)}</b></>
  ) : null
}

/** Net billing per month of the chosen year, in pesos and in dollars */
export function BillingMonthlyChart() {
  return (
    <MonthlyCurrencyChart
      title="Facturación por mes"
      subtitle="Facturas menos notas de crédito, por fecha de emisión"
      totalLabel="Neto del año"
      emptyText="Sin facturación en {moneda} este año"
      errorText="No se pudo cargar el gráfico de facturación"
      loadYear={loadYear}
      loadFirstYear={loadFirstYear}
      footer={creditNotesFooter}
    />
  )
}
