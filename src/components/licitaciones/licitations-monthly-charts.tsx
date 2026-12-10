'use client'

import { useEffect, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { currentYear } from '@/components/common/monthly-currency-chart'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { LicitationMonthlyAmounts, LicitationStatus, licitacionesService } from '@/services/licitaciones.service'

type Currency = 'UYU' | 'USD'

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const CURRENCIES: ReadonlyArray<{ code: Currency; label: string }> = [
  { code: 'UYU', label: 'Pesos' },
  { code: 'USD', label: 'Dólares' },
]

/** Always shown, in this order; "No adjudicada" and "Cerrada" only when they have amounts that year */
const STATUSES: ReadonlyArray<{ status: LicitationStatus; label: string; bar: string; text: string; always: boolean }> = [
  { status: LicitationStatus.PENDING, label: 'En espera', bar: 'bg-yellow-400', text: 'text-yellow-700', always: true },
  { status: LicitationStatus.QUOTED, label: 'Cotizada', bar: 'bg-blue-400', text: 'text-blue-700', always: true },
  { status: LicitationStatus.PARTIAL_ADJUDICATION, label: 'Adjudicación parcial', bar: 'bg-orange-400', text: 'text-orange-700', always: true },
  { status: LicitationStatus.TOTAL_ADJUDICATION, label: 'Adjudicación total', bar: 'bg-green-500', text: 'text-green-700', always: true },
  { status: LicitationStatus.NOT_ADJUDICATED, label: 'No adjudicada', bar: 'bg-red-400', text: 'text-red-700', always: false },
  { status: LicitationStatus.CLOSED, label: 'Cerrada', bar: 'bg-gray-400', text: 'text-gray-700', always: false },
]

/** "USD 12.795" / "$ 45.018" */
const formatMoney = (value: number, currency: Currency) =>
  `${currency === 'USD' ? 'USD' : '$'} ${Math.round(value).toLocaleString('es-UY')}`

/** "USD 12,8 mil" / "$ 1,2 M", for the axis of the big chart */
function formatShort(value: number, currency: Currency) {
  const symbol = currency === 'USD' ? 'USD' : '$'
  if (value >= 1_000_000) return `${symbol} ${(value / 1_000_000).toLocaleString('es-UY', { maximumFractionDigits: 1 })} M`
  if (value >= 1_000) return `${symbol} ${(value / 1_000).toLocaleString('es-UY', { maximumFractionDigits: 1 })} mil`
  return `${symbol} ${Math.round(value)}`
}

/** Rounds the top of the axis to a readable step (1, 2, 2.5, 5 × 10ⁿ) */
function niceMax(value: number) {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return ([1, 2, 2.5, 5, 10].find((s) => s * power >= value) ?? 10) * power
}

interface Series {
  values: number[]
  counts: number[]
}

interface StatusChartProps {
  label: string
  currency: Currency
  series: Series
  bar: string
  text: string
  /** The big chart under the row, instead of the small card */
  expanded: boolean
  /** The small card whose big chart is open */
  selected?: boolean
  onToggle: () => void
}

function StatusChart({ label, currency, series, bar, text, expanded, selected = false, onToggle }: StatusChartProps) {
  const [hovered, setHovered] = useState<number | null>(null)
  const total = series.values.reduce((sum, v) => sum + v, 0)
  const count = series.counts.reduce((sum, v) => sum + v, 0)
  const top = niceMax(Math.max(...series.values))
  const currencyName = currency === 'USD' ? 'dólares' : 'pesos'

  return (
    <div
      className={cn(
        'min-w-0 rounded-xl border bg-card p-3 transition-colors',
        expanded ? 'mt-3 p-4' : 'cursor-pointer hover:border-foreground/25',
        selected && 'border-foreground/40 ring-1 ring-foreground/15',
      )}
      onClick={expanded ? undefined : onToggle}
      aria-current={selected || undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
          <p className={cn('font-bold tabular-nums', text, expanded ? 'text-xl' : 'text-[15px]')}>{formatMoney(total, currency)}</p>
          {expanded && (
            <p className="text-xs text-muted-foreground">
              {count} {count === 1 ? 'licitación' : 'licitaciones'} en {currencyName} en el año
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggle() }}
          className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={expanded ? `Achicar ${label} en ${currencyName}` : `Agrandar ${label} en ${currencyName}`}
          aria-expanded={expanded || selected}
        >
          {expanded || selected ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className={cn('flex gap-2', expanded ? 'mt-4' : 'mt-2')}>
        {expanded && (
          <div className="relative h-56 w-20 shrink-0 text-[11px] text-muted-foreground" aria-hidden="true">
            {[1, 0.5, 0].map((f) => (
              <span key={f} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>
                {formatShort(top * f, currency)}
              </span>
            ))}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className={cn('relative', expanded ? 'h-56' : 'h-12')} onMouseLeave={() => setHovered(null)}>
            {expanded && [0, 0.5, 1].map((f) => (
              <div key={f} className="absolute inset-x-0 border-t border-dashed border-muted" style={{ top: `${f * 100}%` }} aria-hidden="true" />
            ))}
            <div className={cn('absolute inset-0 flex items-end', expanded ? 'gap-1 sm:gap-2' : 'gap-[2px]')}>
              {series.values.map((value, i) => (
                <div
                  key={i}
                  className="relative flex h-full flex-1 items-end justify-center"
                  onMouseEnter={() => expanded && setHovered(i)}
                  role={expanded ? 'img' : undefined}
                  aria-label={expanded ? `${MONTHS_LONG[i]}: ${formatMoney(value, currency)}` : undefined}
                >
                  <div
                    className={cn('w-full rounded-t-[3px]', bar, expanded && 'max-w-[34px]', hovered === i && 'opacity-80')}
                    style={{ height: `${(value / top) * 100}%`, minHeight: value > 0 ? 2 : 0 }}
                  />
                  {expanded && hovered === i && value > 0 && (
                    <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-[#121A2E] px-2.5 py-1.5 shadow-lg">
                      <span className="block text-[10.5px] capitalize text-[#AEB8CC]">{MONTHS_LONG[i]}</span>
                      <span className="block text-[13px] font-bold text-white">{formatMoney(value, currency)}</span>
                      <span className="block text-[10.5px] text-[#AEB8CC]">
                        {series.counts[i]} {series.counts[i] === 1 ? 'licitación' : 'licitaciones'}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          {expanded && (
            <div className="mt-1.5 flex gap-1 sm:gap-2" aria-hidden="true">
              {MONTHS.map((m) => (
                <span key={m} className="flex-1 text-center text-[11px] text-muted-foreground">{m}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Quoted amount per month of the chosen year, one small chart per status and currency; each grows when clicked */
export function LicitationsMonthlyCharts({ refreshKey }: { refreshKey?: unknown }) {
  const [year, setYear] = useState(currentYear)
  const [data, setData] = useState<LicitationMonthlyAmounts | null>(null)
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    licitacionesService
      .getMonthlyAmounts(year)
      .then((result) => { if (!cancelled) setData(result) })
      .catch((error) => { if (!cancelled) handleActionError(error, 'No se pudieron cargar las gráficas de licitaciones') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [year, refreshKey])

  const seriesOf = (status: LicitationStatus, currency: Currency): Series => {
    const values = Array(12).fill(0)
    const counts = Array(12).fill(0)
    for (const row of data?.months ?? []) {
      if (row.status === status && row.currency === currency) {
        values[row.month - 1] += row.total
        counts[row.month - 1] += row.count
      }
    }
    return { values, counts }
  }

  const lastYear = currentYear()
  const years = Array.from({ length: lastYear - Math.min(data?.firstYear ?? lastYear, year) + 1 }, (_, i) => lastYear - i)
  const shown = STATUSES.filter((s) => s.always || data?.months.some((row) => row.status === s.status))

  return (
    <Card className="gap-0 py-0 shadow-sm">
      <CardContent className="p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">Licitaciones por mes</h2>
            <p className="text-[12.5px] text-muted-foreground">
              Monto cotizado con IVA, por estado y por mes de inicio. Tocá una gráfica para agrandarla.
            </p>
          </div>
          <Select value={String(year)} onValueChange={(value) => { setYear(Number(value)); setExpanded(null) }}>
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
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : (
          <div className={cn('space-y-4 transition-opacity', loading && 'opacity-50')}>
            {CURRENCIES.map((currency) => (
              <div key={currency.code}>
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{currency.label}</h3>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {shown.map((s) => {
                    const key = `${currency.code}-${s.status}`
                    return (
                      <StatusChart
                        key={key}
                        label={s.label}
                        currency={currency.code}
                        series={seriesOf(s.status, currency.code)}
                        bar={s.bar}
                        text={s.text}
                        expanded={false}
                        selected={expanded === key}
                        onToggle={() => setExpanded((current) => (current === key ? null : key))}
                      />
                    )
                  })}
                </div>
                {shown.filter((s) => expanded === `${currency.code}-${s.status}`).map((s) => (
                  <StatusChart
                    key={`big-${s.status}`}
                    label={s.label}
                    currency={currency.code}
                    series={seriesOf(s.status, currency.code)}
                    bar={s.bar}
                    text={s.text}
                    expanded
                    onToggle={() => setExpanded(null)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
