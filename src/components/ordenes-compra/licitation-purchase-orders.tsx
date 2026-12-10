'use client'

import { useEffect, useState } from 'react'
import { FileText, Loader2, ReceiptText, Truck } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PdfPreviewDialog, PdfRequest } from '@/components/remitos/pdf-preview-dialog'
import { handleActionError } from '@/lib/error-handler'
import { billingService, formatBillingNumber, formatMoney } from '@/services/billing.service'
import { PurchaseOrder, PurchaseOrderInvoice, PurchaseOrderRemito, purchaseOrdersService } from '@/services/purchase-orders.service'
import { formatIsoDate, remitosService } from '@/services/remitos.service'

interface LicitationPurchaseOrdersProps {
  licitationId: number
}

/** The purchase orders of a licitation, with the invoices and remitos already linked to each one */
export function LicitationPurchaseOrders({ licitationId }: LicitationPurchaseOrdersProps) {
  const [orders, setOrders] = useState<PurchaseOrder[] | null>(null)
  const [preview, setPreview] = useState<PdfRequest | null>(null)

  useEffect(() => {
    let cancelled = false
    purchaseOrdersService
      .getAll({ licitationId, limit: 50 })
      .then((list) => { if (!cancelled) setOrders(list.data) })
      .catch((error) => {
        if (cancelled) return
        setOrders([])
        handleActionError(error, 'No se pudieron cargar las órdenes de compra')
      })
    return () => { cancelled = true }
  }, [licitationId])

  const openOrder = (order: PurchaseOrder) =>
    setPreview({
      title: `Orden de compra ${order.number}`,
      fileName: order.fileName ?? `${order.number}.pdf`,
      load: () => purchaseOrdersService.getFile(order),
    })

  const openInvoice = (invoice: PurchaseOrderInvoice) => {
    const label = `${invoice.type === 'nota_credito' ? 'Nota de crédito' : 'Factura'} ${formatBillingNumber(invoice)}`
    setPreview({
      title: label,
      fileName: `${label}.pdf`,
      load: () => billingService.getFile({ id: invoice.id, mimeType: 'application/pdf' }),
    })
  }

  const openRemito = (remito: PurchaseOrderRemito) =>
    setPreview({ title: `Remito ${remito.number}`, fileName: `Remito ${remito.number}.pdf`, load: () => remitosService.getPdf(remito.id) })

  if (orders === null) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Cargando órdenes de compra...
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ReceiptText className="h-5 w-5" />
            Orden de compra, facturas y remitos
          </CardTitle>
          <CardDescription>Lo que está vinculado a la orden de compra de esta licitación</CardDescription>
        </CardHeader>
        <CardContent>
          {orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Esta licitación todavía no tiene una orden de compra cargada.</p>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <div key={order.id} className="space-y-3 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{order.number}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatIsoDate(order.issueDate)} · {formatMoney(order.total, order.currency)}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => openOrder(order)} disabled={!order.fileName}>
                      <FileText className="mr-2 h-4 w-4" />
                      Ver orden
                    </Button>
                  </div>

                  <DocumentList title="Facturas" icon={<ReceiptText className="h-4 w-4" />} empty="Sin facturas vinculadas">
                    {order.invoices.map((invoice) => (
                      <DocumentRow
                        key={invoice.id}
                        label={formatBillingNumber(invoice)}
                        badge={invoice.type === 'nota_credito' ? 'Nota de crédito' : undefined}
                        detail={`${formatIsoDate(invoice.issueDate)} · ${formatMoney(invoice.total, invoice.currency)}`}
                        onOpen={() => openInvoice(invoice)}
                      />
                    ))}
                  </DocumentList>

                  <DocumentList title="Remitos" icon={<Truck className="h-4 w-4" />} empty="Sin remitos vinculados">
                    {order.remitos.map((remito) => (
                      <DocumentRow
                        key={remito.id}
                        label={`Remito ${remito.number}`}
                        detail={formatIsoDate(remito.date)}
                        onOpen={() => openRemito(remito)}
                      />
                    ))}
                  </DocumentList>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <PdfPreviewDialog request={preview} onClose={() => setPreview(null)} />
    </>
  )
}

interface DocumentListProps {
  title: string
  icon: React.ReactNode
  empty: string
  children: React.ReactNode[]
}

function DocumentList({ title, icon, empty, children }: DocumentListProps) {
  return (
    <div>
      <h4 className="mb-2 flex items-center gap-2 text-sm font-medium">
        {icon}
        {title}
      </h4>
      {children.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="space-y-2">{children}</div>
      )}
    </div>
  )
}

interface DocumentRowProps {
  label: string
  detail: string
  badge?: string
  onOpen: () => void
}

function DocumentRow({ label, detail, badge, onOpen }: DocumentRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{label}</span>
        {badge && <Badge variant="outline">{badge}</Badge>}
        <span className="text-sm text-muted-foreground">{detail}</span>
      </div>
      <Button variant="outline" size="sm" onClick={onOpen}>
        Ver documento
      </Button>
    </div>
  )
}
