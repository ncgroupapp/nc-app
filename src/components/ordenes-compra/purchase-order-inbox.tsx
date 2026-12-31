'use client'

import { AlertTriangle, Check, Eye, Loader2, MailSearch, MailCheck, RefreshCw, Trash2, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatMoney } from '@/services/billing.service'
import { InboxOrder, InboxOrderList } from '@/services/purchase-orders.service'
import { formatIsoDate } from '@/services/remitos.service'

interface PurchaseOrderInboxProps {
  list: InboxOrderList | null
  discarded: boolean
  syncing: boolean
  onToggleDiscarded: () => void
  onSync: () => void
  onShowFile: (order: InboxOrder) => void
  onConfirm: (order: InboxOrder) => void
  onDiscard: (order: InboxOrder, discarded: boolean) => void
}

const receivedOn = (value: string) =>
  new Date(value).toLocaleString('es-UY', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Orders found in the mail: nothing is loaded until someone confirms it. */
export function PurchaseOrderInbox({ list, discarded, syncing, onToggleDiscarded, onSync, onShowFile, onConfirm, onDiscard }: PurchaseOrderInboxProps) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div className="min-w-0">
            <h2 className="font-semibold">{discarded ? 'Órdenes descartadas' : 'Órdenes que llegaron por mail'}</h2>
            <p className="text-sm text-muted-foreground">
              {discarded
                ? 'No se cargaron. Si alguna iba, la podés recuperar.'
                : `La app revisa las casillas cada 10 minutos. Ninguna se carga hasta que la confirmes.${list?.lastSyncAt ? ` Última búsqueda: ${receivedOn(list.lastSyncAt)}.` : ''}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onToggleDiscarded}>{discarded ? 'Volver a las pendientes' : 'Ver descartadas'}</Button>
            {!discarded && (
              <Button variant="outline" size="sm" onClick={onSync} disabled={syncing}>
                {syncing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
                {syncing ? 'Buscando...' : 'Buscar ahora'}
              </Button>
            )}
          </div>
        </div>

        {!list ? (
          <div className="space-y-3 p-4">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div>
        ) : list.orders.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
            {discarded ? <Trash2 className="h-8 w-8" aria-hidden="true" /> : <MailCheck className="h-8 w-8 text-emerald-600" aria-hidden="true" />}
            {discarded ? 'No descartaste ninguna orden.' : 'No hay órdenes nuevas para confirmar.'}
          </div>
        ) : (
          <ul className="divide-y">
            {list.orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-blue text-white">
                  <MailSearch className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-semibold">
                    {order.number ?? order.purchaseNumber ?? 'Sin número'}
                    <span className="ml-2 text-sm font-normal">{order.client?.name ?? order.clientName ?? 'Cliente sin identificar'}</span>
                  </p>
                  <p className="truncate text-sm text-muted-foreground" title={order.subject ?? undefined}>
                    {order.subject ?? '(sin asunto)'} · {order.fromName ?? order.fromEmail} · {receivedOn(order.receivedAt)}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    {order.licitation && <span className="rounded-md bg-[#EAF3FB] px-2 py-0.5 font-medium text-brand-blue">{order.licitation.callNumber}</span>}
                    {!order.readable && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" /> PDF escaneado: completá los datos
                      </span>
                    )}
                    {order.existingOrderId && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 font-medium text-red-800">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Ya hay una orden con ese número
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums">{order.total !== null ? formatMoney(order.total, order.currency) : 'Sin total'}</p>
                  <p className="text-xs text-muted-foreground">{order.issueDate ? formatIsoDate(order.issueDate) : 'Sin fecha'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button variant="ghost" size="icon" title="Ver PDF" aria-label={`Ver PDF de ${order.number ?? order.fileName}`} onClick={() => onShowFile(order)}>
                    <Eye className="h-4 w-4" />
                  </Button>
                  {discarded ? (
                    <Button variant="outline" size="sm" onClick={() => onDiscard(order, false)}>
                      <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Recuperar
                    </Button>
                  ) : (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => onDiscard(order, true)}>Descartar</Button>
                      <Button size="sm" onClick={() => onConfirm(order)}>
                        <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Revisar y confirmar
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
