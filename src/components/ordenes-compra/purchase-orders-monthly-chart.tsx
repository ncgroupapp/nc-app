'use client'

import { ChartCurrency, currentYear, MonthlyCurrencyChart, MonthValue, monthsOf, YearSeries } from '@/components/common/monthly-currency-chart'
import { PurchaseOrder, purchaseOrdersService } from '@/services/purchase-orders.service'

const PAGE = 200

/** Every order (there are a few hundred at most), so the months can be added up here */
async function loadAllOrders(): Promise<PurchaseOrder[]> {
  const first = await purchaseOrdersService.getAll({ page: 1, limit: PAGE })
  const rest = await Promise.all(
    Array.from({ length: first.meta.lastPage - 1 }, (_, i) => purchaseOrdersService.getAll({ page: i + 2, limit: PAGE })),
  )
  return [first, ...rest].flatMap((list) => list.data)
}

const ordersLabel = (n: number) => `${n} ${n === 1 ? 'orden' : 'órdenes'}`

async function loadYear(year: number): Promise<YearSeries> {
  const orders = await loadAllOrders()
  const series = (currency: ChartCurrency): MonthValue[] =>
    monthsOf(year).map((month) => {
      const inMonth = orders.filter((o) => o.currency === currency && o.issueDate?.startsWith(month))
      return {
        month,
        value: inMonth.reduce((sum, o) => sum + Number(o.total ?? 0), 0),
        extra: inMonth.length,
        detail: inMonth.length ? ordersLabel(inMonth.length) : undefined,
      }
    })
  return { UYU: series('UYU'), USD: series('USD') }
}

/** Year of the oldest dated order */
async function loadFirstYear(): Promise<number> {
  const years = (await loadAllOrders()).map((o) => Number(o.issueDate?.slice(0, 4))).filter(Boolean)
  return years.length ? Math.min(...years) : currentYear()
}

const countFooter = (_currency: ChartCurrency, months: MonthValue[]) => {
  const count = months.reduce((sum, m) => sum + (m.extra ?? 0), 0)
  return count ? `${ordersLabel(count)} en el año` : null
}

/** Amount of the purchase orders received per month of the chosen year, in pesos and in dollars */
export function PurchaseOrdersMonthlyChart({ refreshKey }: { refreshKey?: unknown }) {
  return (
    <MonthlyCurrencyChart
      title="Órdenes recibidas por mes"
      subtitle="Monto de las órdenes de compra, por fecha de emisión"
      totalLabel="Total del año"
      emptyText="Sin órdenes en {moneda} este año"
      errorText="No se pudo cargar el gráfico de órdenes de compra"
      loadYear={loadYear}
      loadFirstYear={loadFirstYear}
      footer={countFooter}
      className=""
      refreshKey={refreshKey}
    />
  )
}
