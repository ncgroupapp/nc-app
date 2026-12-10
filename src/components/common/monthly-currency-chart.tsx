'use client'

import { ReactNode, useEffect, useState } from 'react'

import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCompactMoney, formatFullMoney, longMonth, shortMonth } from '@/components/dashboard/overview/format'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'

export type ChartCurrency = 'UYU' | 'USD'

export interface MonthValue {
  /** "2026-03" */
  month: string
  value: number
  /** Extra number per month for the footer to add up (credit notes, number of orders...) */
  extra?: number
  /** Extra line of the tooltip, e.g. what was invoiced and credited */
  detail?: string
}

export type YearSeries = Record<ChartCurrency, MonthValue[]>

const CURRENCIES: ReadonlyArray<{ code: ChartCurrency; label: string; bar: string; barHover: string; total: string }> = [
  { code: 'UYU', label: 'Pesos', bar: 'bg-emerald-400', barHover: 'group-hover:bg-emerald-600', total: 'text-emerald-900' },
  { code: 'USD', label: 'Dólares', bar: 'bg-[#9CC8EA]', barHover: 'group-hover:bg-brand-blue', total: 'text-brand-navy' },
]

export const currentYear = () => Number(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Montevideo' }).slice(0, 4))

/** ["2026-01", ..., "2026-12"] */
export const monthsOf = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)

/** Rounds the top of the axis to a readable step (1, 2, 2.5, 5 × 10ⁿ). */
function niceMax(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value) ?? 10
  return step * power
}

interface MonthlyBarsProps {
  months: MonthValue[]
  currency: (typeof CURRENCIES)[number]
  totalLabel: string
  emptyText: string
  footer?: ReactNode
}

function MonthlyBars({ months, currency, totalLabel, emptyText, footer }: MonthlyBarsProps) {
  const [hovered, setHovered] = useState<number | null>(null)
  const values = months.map((m) => Math.max(0, m.value))
  const top = niceMax(Math.max(...values, 0))
  const ticks = [1, 0.5, 0].map((f) => top * f)
  const yearTotal = months.reduce((sum, m) => sum + m.value, 0)
  const empty = months.every((m) => m.value === 0)

  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-muted-foreground">{currency.label}</h3>
        <p className="text-right text-[12.5px] text-muted-foreground">
          {totalLabel}{' '}
          <b className={cn('text-base font-extrabold tabular-nums', currency.total)}>{formatFullMoney(yearTotal, currency.code)}</b>
        </p>
      </div>

      {empty ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
          {emptyText.replace('{moneda}', currency.label.toLowerCase())}
        </div>
      ) : (
        <div className="flex gap-2">
          <div className="relative h-48 w-11 shrink-0 text-[11px] text-muted-foreground" aria-hidden="true">
            {ticks.map((tick, i) => (
              <span key={i} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - tick / top) * 100}%` }}>
                {tick === 0 ? '0' : formatCompactMoney(tick, currency.code).replace(/^(US)?\$\s/, '')}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-48" onMouseLeave={() => setHovered(null)}>
              {ticks.map((tick, i) => (
                <div
                  key={i}
                  className={cn('absolute inset-x-0 border-t', tick === 0 ? 'border-slate-300' : 'border-slate-100')}
                  style={{ top: `${(1 - tick / top) * 100}%` }}
                  aria-hidden="true"
                />
              ))}
              <div className="absolute inset-0 flex items-end gap-[2px] sm:gap-1">
                {months.map((month, i) => {
                  const value = values[i]
                  return (
                    <button
                      key={month.month}
                      type="button"
                      className="group relative flex h-full flex-1 items-end justify-center focus:outline-none"
                      onMouseEnter={() => setHovered(i)}
                      onFocus={() => setHovered(i)}
                      onBlur={() => setHovered(null)}
                      aria-label={`${longMonth(month.month)}: ${formatFullMoney(month.value, currency.code)}`}
                    >
                      <span
                        className={cn(
                          'nc-bar w-full max-w-[26px] rounded-t-[4px] transition-colors',
                          currency.bar,
                          currency.barHover,
                          hovered === i && 'brightness-90',
                        )}
                        style={{ height: `${(value / top) * 100}%`, minHeight: value > 0 ? 2 : 0, animationDelay: `${i * 40}ms` }}
                      />
                      {hovered === i && (
                        <span
                          className={cn(
                            'pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-[#121A2E] px-2.5 py-1.5 text-left shadow-lg',
                            i > 5 ? 'right-0' : 'left-0',
                          )}
                          style={{ bottom: `calc(${(value / top) * 100}% + 8px)` }}
                        >
                          <span className="block text-[10.5px] capitalize text-[#AEB8CC]">{longMonth(month.month)}</span>
                          <span className="block text-[13px] font-bold text-white">{formatFullMoney(month.value, currency.code)}</span>
                          {month.detail && <span className="block text-[10.5px] text-[#AEB8CC]">{month.detail}</span>}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="mt-1.5 flex gap-[2px] sm:gap-1" aria-hidden="true">
              {months.map((month) => (
                <span key={month.month} className="flex-1 text-center text-[10px] text-muted-foreground sm:text-[11px]">
                  {shortMonth(month.month)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {footer ? <p className="mt-2 text-[12px] text-muted-foreground">{footer}</p> : null}
    </div>
  )
}

interface MonthlyCurrencyChartProps {
  title: string
  subtitle: string
  /** Label before the yearly total of each currency, e.g. "Neto del año" */
  totalLabel: string
  /** Shown when a currency has nothing that year; "{moneda}" is replaced by "pesos" or "dólares" */
  emptyText: string
  errorText: string
  loadYear: (year: number) => Promise<YearSeries>
  /** Oldest year with data, so the selector only offers years that have something */
  loadFirstYear: () => Promise<number>
  /** Line under each chart, e.g. the credit notes included */
  footer?: (currency: ChartCurrency, months: MonthValue[]) => ReactNode
  className?: string
  /** Change it to load the chosen year again */
  refreshKey?: unknown
}

/** Bars per month of the chosen year, one chart in pesos and one in dollars */
export function MonthlyCurrencyChart({
  title, subtitle, totalLabel, emptyText, errorText, loadYear, loadFirstYear, footer, className = 'mb-5', refreshKey,
}: MonthlyCurrencyChartProps) {
  const [year, setYear] = useState(currentYear)
  const [firstYear, setFirstYear] = useState<number | null>(null)
  const [data, setData] = useState<YearSeries | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadFirstYear().then(setFirstYear).catch(() => setFirstYear(currentYear()))
  }, [loadFirstYear])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    loadYear(year)
      .then((result) => { if (!cancelled) setData(result) })
      .catch((error) => { if (!cancelled) handleActionError(error, errorText) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [year, refreshKey, loadYear, errorText])

  const lastYear = currentYear()
  const years = Array.from({ length: lastYear - Math.min(firstYear ?? lastYear, year) + 1 }, (_, i) => lastYear - i)

  return (
    <Card className={cn('gap-0 py-0 shadow-sm', className)}>
      <CardContent className="p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">{title}</h2>
            <p className="text-[12.5px] text-muted-foreground">{subtitle}</p>
          </div>
          <Select value={String(year)} onValueChange={(value) => setYear(Number(value))}>
            <SelectTrigger className="w-28" aria-label="Año">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading && !data ? (
          <div className="grid gap-8 lg:grid-cols-2">
            <Skeleton className="h-60" />
            <Skeleton className="h-60" />
          </div>
        ) : data ? (
          <div className={cn('grid gap-8 transition-opacity lg:grid-cols-2', loading && 'opacity-50')}>
            {CURRENCIES.map((currency) => (
              <MonthlyBars
                key={`${year}-${currency.code}`}
                months={data[currency.code]}
                currency={currency}
                totalLabel={totalLabel}
                emptyText={emptyText}
                footer={footer?.(currency.code, data[currency.code])}
              />
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
