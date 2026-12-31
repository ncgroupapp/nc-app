'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, Coins, CopyX, FileText, Pencil, ReceiptText, Truck, Undo2, type LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { formatBillingNumber, formatMoney } from '@/services/billing.service'
import { ControlDocument, ControlFinding, ControlReport, FindingKind } from '@/services/purchase-orders.service'
import { formatIsoDate } from '@/services/remitos.service'

export type ControlPeriod = '3' | '12' | 'all'

interface GroupInfo {
  id: string
  label: string
  hint: string
  icon: LucideIcon
  kinds: FindingKind[]
  color: string
}

const GROUPS: GroupInfo[] = [
  { id: 'sin_factura', label: 'Sin facturar', hint: 'Órdenes que no tienen ninguna factura vinculada', icon: ReceiptText, kinds: ['sin_factura'], color: 'bg-amber-500' },
  { id: 'sin_remito', label: 'Sin remito', hint: 'Órdenes que no tienen ningún remito vinculado', icon: Truck, kinds: ['sin_remito'], color: 'bg-brand-blue' },
  {
    id: 'importe',
    label: 'Importe distinto',
    hint: 'Lo facturado no coincide con el total de la orden',
    icon: AlertTriangle,
    kinds: ['falta_facturar', 'facturado_de_mas', 'otra_moneda'],
    color: 'bg-red-600',
  },
  { id: 'duplicada', label: 'Posibles duplicadas', hint: 'Facturas al mismo cliente por el mismo importe, con menos de 60 días entre una y otra', icon: CopyX, kinds: ['duplicada'], color: 'bg-violet-600' },
  { id: 'chica', label: 'Diferencia chica', hint: 'Lo facturado y la orden difieren en 5 o menos, casi siempre por centavos', icon: Coins, kinds: ['diferencia_chica'], color: 'bg-slate-500' },
]

const DAY = 86_400_000

function daysSince(date: string | null): string | null {
  if (!date) return null
  const days = Math.floor((Date.now() - new Date(`${date}T00:00:00`).getTime()) / DAY)
  return days <= 0 ? 'de hoy' : days === 1 ? 'hace 1 día' : `hace ${days} días`
}

/** What is wrong, in words */
function explain(finding: ControlFinding): string {
  const amount = formatMoney(Math.abs(finding.difference ?? 0), finding.currency)
  switch (finding.kind) {
    case 'sin_factura':
      return 'Todavía no tiene factura'
    case 'sin_remito':
      return 'Todavía no tiene remito'
    case 'falta_facturar':
      return `Faltan facturar ${amount}`
    case 'facturado_de_mas':
      return `Se facturaron ${amount} de más`
    case 'diferencia_chica':
      return `${amount} de ${(finding.difference ?? 0) > 0 ? 'más' : 'menos'} en las facturas`
    case 'otra_moneda':
      return 'La factura y la orden están en monedas distintas'
    case 'duplicada':
      return `${finding.documents.length} facturas por ${formatMoney(finding.documents[0]?.total ?? null, finding.currency)}`
  }
}

interface PurchaseOrderControlProps {
  report: ControlReport | null
  period: ControlPeriod
  onPeriodChange: (period: ControlPeriod) => void
  onOpenOrder: (id: number) => void
  onShowOrderFile: (order: NonNullable<ControlFinding['order']>) => void
  onShowInvoice: (document: ControlDocument) => void
  onReview: (finding: ControlFinding, reviewed: boolean) => void
}

/** Everything that does not match between orders, invoices and remitos, grouped by problem. */
export function PurchaseOrderControl({ report, period, onPeriodChange, onOpenOrder, onShowOrderFile, onShowInvoice, onReview }: PurchaseOrderControlProps) {
  const [groupId, setGroupId] = useState(GROUPS[0].id)
  const [showReviewed, setShowReviewed] = useState(false)
  const group = GROUPS.find((g) => g.id === groupId)!

  const pendingByGroup = useMemo(() => {
    const counts = new Map<string, number>()
    for (const g of GROUPS) counts.set(g.id, report?.findings.filter((f) => !f.reviewed && g.kinds.includes(f.kind)).length ?? 0)
    return counts
  }, [report])

  const inGroup = report?.findings.filter((f) => group.kinds.includes(f.kind)) ?? []
  const reviewedCount = inGroup.filter((f) => f.reviewed).length
  const shown = inGroup.filter((f) => showReviewed || !f.reviewed)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {GROUPS.map((g) => {
          const count = pendingByGroup.get(g.id) ?? 0
          const active = g.id === groupId
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={active}
              onClick={() => setGroupId(g.id)}
              className={cn(
                'flex items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-sm transition hover:border-brand-blue/50',
                active && 'border-brand-blue ring-2 ring-brand-blue/20',
              )}
            >
              <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg text-white', count > 0 ? g.color : 'bg-emerald-600')}>
                {count > 0 ? <g.icon className="h-5 w-5" aria-hidden="true" /> : <Check className="h-5 w-5" aria-hidden="true" />}
              </span>
              <span className="min-w-0">
                {report ? <span className="block text-2xl font-extrabold leading-tight tabular-nums">{count}</span> : <Skeleton className="h-7 w-10" />}
                <span className="block text-xs text-muted-foreground">{g.label}</span>
              </span>
            </button>
          )
        })}
      </div>

      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <div className="min-w-0">
              <h2 className="font-semibold">{group.label}</h2>
              <p className="text-sm text-muted-foreground">
                {group.hint}
                {group.id === 'sin_remito' && report?.firstRemitoDate && `. Se controlan desde el ${formatIsoDate(report.firstRemitoDate)}, cuando se hizo el primer remito en la app`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reviewedCount > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setShowReviewed((v) => !v)}>
                  {showReviewed ? 'Ocultar revisados' : `Ver revisados (${reviewedCount})`}
                </Button>
              )}
              <Select value={period} onValueChange={(value) => onPeriodChange(value as ControlPeriod)}>
                <SelectTrigger className="w-[170px]" aria-label="Período"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">Últimos 3 meses</SelectItem>
                  <SelectItem value="12">Últimos 12 meses</SelectItem>
                  <SelectItem value="all">Todo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!report ? (
            <div className="space-y-3 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
              <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden="true" />
              No queda nada para revisar acá.
            </div>
          ) : (
            <ul className="divide-y">
              {shown.map((finding) => (
                <li key={finding.key} className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 p-4', finding.reviewed && 'opacity-60')}>
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-semibold">
                      {finding.order ? finding.order.number : finding.clientName ?? 'Sin cliente'}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {finding.date ? `${formatIsoDate(finding.date)} · ${daysSince(finding.date)}` : 'Sin fecha'}
                      </span>
                    </p>
                    {finding.order && <p className="truncate text-sm text-muted-foreground">{finding.clientName ?? 'Sin cliente'}</p>}
                    {finding.documents.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {finding.documents.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => onShowInvoice(doc)}
                            title="Ver PDF"
                            className="rounded-md bg-[#EAF3FB] px-2 py-0.5 text-left text-xs font-medium text-brand-blue hover:underline"
                          >
                            {doc.type === 'nota_credito' ? 'Nota de crédito ' : ''}{formatBillingNumber(doc)} · {formatIsoDate(doc.issueDate)} · {formatMoney(doc.total, doc.currency)}
                            {finding.kind === 'duplicada' && ` · ${doc.orderNumber ?? 'sin orden'}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="basis-52 text-sm">
                    <p className="font-medium">{explain(finding)}</p>
                    {finding.order && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Orden {formatMoney(finding.order.total, finding.currency)}
                        {finding.billed !== null && ` · facturado ${formatMoney(finding.billed, finding.currency)}`}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {finding.order?.fileName && (
                      <Button variant="ghost" size="icon" title="Ver PDF de la orden" aria-label={`Ver PDF de ${finding.order.number}`} onClick={() => onShowOrderFile(finding.order!)}>
                        <FileText className="h-4 w-4" />
                      </Button>
                    )}
                    {finding.order && (
                      <Button variant="outline" size="sm" onClick={() => onOpenOrder(finding.order!.id)}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Vincular
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => onReview(finding, !finding.reviewed)}>
                      {finding.reviewed ? <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> : <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
                      {finding.reviewed ? 'Volver a mostrar' : 'Revisado'}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
