'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Banknote, ChevronLeft, ChevronRight, Eye, FileCheck2, FileText, MoreHorizontal, Pencil, Plus, ReceiptText, Trash2, type LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { showSnackbar } from '@/components/ui/snackbar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { SearchInput } from '@/components/common/search-input'
import { CountUp } from '@/components/dashboard/overview/count-up'
import { ControlPeriod, PurchaseOrderControl } from '@/components/ordenes-compra/purchase-order-control'
import { PurchaseOrderInbox } from '@/components/ordenes-compra/purchase-order-inbox'
import { PurchaseOrderDialog } from '@/components/ordenes-compra/purchase-order-dialog'
import { PurchaseOrdersMonthlyChart } from '@/components/ordenes-compra/purchase-orders-monthly-chart'
import { PdfPreviewDialog, PdfRequest } from '@/components/remitos/pdf-preview-dialog'
import { useConfirm } from '@/hooks/use-confirm'
import { useDebounce } from '@/hooks/use-debounce'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { billingService, formatBillingNumber, formatMoney } from '@/services/billing.service'
import {
  ControlFinding,
  ControlReport,
  InboxOrder,
  InboxOrderList,
  PurchaseOrder,
  PurchaseOrderList,
  PurchaseOrderMetrics,
  purchaseOrdersService,
} from '@/services/purchase-orders.service'
import { formatIsoDate } from '@/services/remitos.service'

const PAGE_SIZE = 25

/** First day of the control period, YYYY-MM-DD */
function periodStart(period: ControlPeriod): string | undefined {
  if (period === 'all') return undefined
  const date = new Date()
  date.setMonth(date.getMonth() - Number(period))
  return date.toLocaleDateString('en-CA')
}

const TabCount = ({ value, urgent }: { value: number; urgent?: boolean }) =>
  value > 0 ? (
    <span className={cn('ml-1.5 rounded-full px-1.5 text-xs font-bold tabular-nums', urgent ? 'bg-red-600 text-white' : 'bg-amber-200 text-amber-900')}>{value}</span>
  ) : null

const METRIC_TONES = {
  navy: { card: 'border-blue-200 bg-blue-50/70', icon: 'bg-brand-navy text-white', value: 'text-brand-navy' },
  green: { card: 'border-emerald-200 bg-emerald-50/70', icon: 'bg-emerald-600 text-white', value: 'text-emerald-800' },
  sky: { card: 'border-sky-200 bg-sky-50/60', icon: 'bg-brand-blue text-white', value: 'text-brand-blue' },
  amber: { card: 'border-amber-200 bg-amber-50', icon: 'bg-amber-500 text-white', value: 'text-amber-800' },
  quiet: { card: 'border-slate-200 bg-slate-50', icon: 'bg-slate-400 text-white', value: 'text-slate-700' },
} as const

function Metric({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string
  value: React.ReactNode
  hint: string
  /** A Lucide icon, or a short text such as "USD" */
  icon: LucideIcon | string
  tone: keyof typeof METRIC_TONES
}) {
  const style = METRIC_TONES[tone]
  return (
    <Card className={cn('h-full gap-0 py-0 shadow-sm', style.card)}>
      <CardContent className="flex items-center gap-3.5 p-4">
        <div className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl shadow-sm', style.icon)}>
          {typeof Icon === "string" ? (
            <span className="text-sm font-extrabold tracking-wide" aria-hidden="true">{Icon}</span>
          ) : (
            <Icon className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className={cn('whitespace-nowrap text-2xl font-extrabold leading-tight tracking-tight tabular-nums', style.value)}>{value}</p>
          <p className="text-xs leading-snug text-muted-foreground">{hint}</p>
        </div>
      </CardContent>
    </Card>
  )
}

const Chip = ({ children, tone }: { children: React.ReactNode; tone: 'blue' | 'green' | 'amber' }) => (
  <span
    className={cn(
      'mb-1 mr-1 inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium',
      tone === 'blue' && 'bg-[#EAF3FB] text-brand-blue',
      tone === 'green' && 'bg-emerald-100 text-emerald-800',
      tone === 'amber' && 'bg-amber-100 text-amber-800',
    )}
  >
    {children}
  </span>
)

export default function OrdenesCompraPage() {
  const { confirm } = useConfirm()
  const [list, setList] = useState<PurchaseOrderList | null>(null)
  const [metrics, setMetrics] = useState<PurchaseOrderMetrics | null>(null)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)
  const [page, setPage] = useState(1)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<PurchaseOrder | null>(null)
  const [preview, setPreview] = useState<PdfRequest | null>(null)

  const [control, setControl] = useState<ControlReport | null>(null)
  const [period, setPeriod] = useState<ControlPeriod>('12')
  const [inbox, setInbox] = useState<InboxOrderList | null>(null)
  const [discarded, setDiscarded] = useState<InboxOrderList | null>(null)
  const [showDiscarded, setShowDiscarded] = useState(false)
  const [confirming, setConfirming] = useState<InboxOrder | null>(null)
  const [syncing, setSyncing] = useState(false)

  const loadControl = useCallback(async () => {
    try {
      setControl(await purchaseOrdersService.getControl(periodStart(period)))
    } catch (error) {
      handleActionError(error, 'No se pudo cargar el control de órdenes')
    }
  }, [period])

  const loadInbox = useCallback(async () => {
    try {
      const [pending, dropped] = await Promise.all([purchaseOrdersService.getInbox(), purchaseOrdersService.getInbox('descartada')])
      setInbox(pending)
      setDiscarded(dropped)
    } catch (error) {
      handleActionError(error, 'No se pudieron cargar las órdenes del mail')
    }
  }, [])

  useEffect(() => {
    loadControl()
  }, [loadControl])

  useEffect(() => {
    loadInbox()
  }, [loadInbox])

  const load = useCallback(async () => {
    try {
      const [orders, totals] = await Promise.all([
        purchaseOrdersService.getAll({ search: debouncedSearch || undefined, page, limit: PAGE_SIZE }),
        purchaseOrdersService.getMetrics(),
      ])
      setList(orders)
      setMetrics(totals)
    } catch (error) {
      handleActionError(error, 'No se pudieron cargar las órdenes de compra')
    }
  }, [debouncedSearch, page])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => setPage(1), [debouncedSearch])

  const reloadAll = () => {
    load()
    loadControl()
    loadInbox()
  }

  const openFromControl = async (id: number) => {
    try {
      openEdit(await purchaseOrdersService.getOne(id))
    } catch (error) {
      handleActionError(error, 'No se pudo abrir la orden')
    }
  }

  const review = async (finding: ControlFinding, reviewed: boolean) => {
    try {
      await purchaseOrdersService.reviewFinding(finding.key, reviewed)
      setControl((current) => current && { ...current, findings: current.findings.map((f) => (f.key === finding.key ? { ...f, reviewed } : f)) })
    } catch (error) {
      handleActionError(error, 'No se pudo guardar')
    }
  }

  const syncInbox = async () => {
    try {
      setSyncing(true)
      const found = await purchaseOrdersService.syncInbox()
      showSnackbar(found === 0 ? 'No hay órdenes nuevas en los mails' : found === 1 ? 'Apareció 1 orden nueva' : `Aparecieron ${found} órdenes nuevas`, 'success')
      await loadInbox()
    } catch (error) {
      handleActionError(error, 'No se pudieron revisar los mails')
    } finally {
      setSyncing(false)
    }
  }

  const discard = async (order: InboxOrder, value: boolean) => {
    try {
      await purchaseOrdersService.discardInbox(order.id, value)
      showSnackbar(value ? 'Orden descartada. La podés recuperar en "Ver descartadas"' : 'La orden volvió a las pendientes', 'success')
      loadInbox()
    } catch (error) {
      handleActionError(error, 'No se pudo guardar')
    }
  }

  const confirmInbox = (order: InboxOrder) => {
    setEditing(null)
    setConfirming(order)
    setDialogOpen(true)
  }

  const openNew = () => {
    setConfirming(null)
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (order: PurchaseOrder) => {
    setConfirming(null)
    setEditing(order)
    setDialogOpen(true)
  }

  const remove = async (order: PurchaseOrder) => {
    const ok = await confirm({
      title: 'Eliminar orden de compra',
      message: `¿Eliminar la orden ${order.number} y su PDF? Las facturas, remitos y la licitación vinculados no se borran.`,
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
      variant: 'destructive',
    })
    if (!ok) return
    try {
      await purchaseOrdersService.delete(order.id)
      showSnackbar(`Orden ${order.number} eliminada`, 'success')
      reloadAll()
    } catch (error) {
      handleActionError(error, 'No se pudo eliminar la orden')
    }
  }

  const pendingFindings = control?.findings.filter((f) => !f.reviewed && f.kind !== 'diferencia_chica').length ?? 0

  const showFile = (order: Pick<PurchaseOrder, 'id' | 'number' | 'fileName'>) =>
    setPreview({ title: `Orden de compra ${order.number}`, fileName: order.fileName ?? `${order.number}.pdf`, load: () => purchaseOrdersService.getFile(order) })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Órdenes de compra"
        subtitle="Las órdenes que mandan los clientes, con su PDF, licitación, facturas y remitos"
        icon={FileCheck2}
        backButton={false}
        actions={
          <Button onClick={openNew}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" /> Nueva orden
          </Button>
        }
      />

      <Tabs defaultValue="ordenes" className="gap-6">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="ordenes">Órdenes</TabsTrigger>
          <TabsTrigger value="mail">Del mail <TabCount value={inbox?.orders.length ?? 0} urgent /></TabsTrigger>
          <TabsTrigger value="control">Control <TabCount value={pendingFindings} /></TabsTrigger>
        </TabsList>

        <TabsContent value="mail">
          <PurchaseOrderInbox
            list={showDiscarded ? discarded : inbox}
            discarded={showDiscarded}
            syncing={syncing}
            onToggleDiscarded={() => setShowDiscarded((v) => !v)}
            onSync={syncInbox}
            onShowFile={(order) =>
              setPreview({ title: `Orden del mail ${order.number ?? ''}`.trim(), fileName: order.fileName, load: () => purchaseOrdersService.getInboxFile(order.id) })
            }
            onConfirm={confirmInbox}
            onDiscard={discard}
          />
        </TabsContent>

        <TabsContent value="control">
          <PurchaseOrderControl
            report={control}
            period={period}
            onPeriodChange={setPeriod}
            onOpenOrder={openFromControl}
            onShowOrderFile={showFile}
            onShowInvoice={(doc) =>
              setPreview({
                title: `${doc.type === 'nota_credito' ? 'Nota de crédito' : 'Factura'} ${formatBillingNumber(doc)}`,
                fileName: `${formatBillingNumber(doc)}.pdf`,
                load: () => billingService.getFile({ id: doc.id, mimeType: 'application/pdf' }),
              })
            }
            onReview={review}
          />
        </TabsContent>

        <TabsContent value="ordenes" className="space-y-6">
      <FadeIn className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics ? (
          <>
            <Metric
              label="Órdenes cargadas"
              icon={FileCheck2}
              tone="navy"
              value={<CountUp value={metrics.total} format={(n) => String(Math.round(n))} />}
              hint={`${metrics.thisMonth} ${metrics.thisMonth === 1 ? 'cargada' : 'cargadas'} este mes`}
            />
            <Metric
              label="Total en pesos"
              icon={Banknote}
              tone="green"
              value={<CountUp value={metrics.amounts.UYU} format={(n) => formatMoney(n, 'UYU')} />}
              hint="Suma de las órdenes en pesos"
            />
            <Metric
              label="Total en dólares"
              icon="USD"
              tone="sky"
              value={<CountUp value={metrics.amounts.USD} format={(n) => formatMoney(n, 'USD')} />}
              hint="Suma de las órdenes en dólares"
            />
            <Metric
              label="Sin facturar"
              icon={ReceiptText}
              tone={metrics.withoutInvoice > 0 ? 'amber' : 'quiet'}
              value={<CountUp value={metrics.withoutInvoice} format={(n) => String(Math.round(n))} />}
              hint={metrics.withoutInvoice > 0 ? 'Órdenes sin factura vinculada' : 'Todas tienen factura'}
            />
          </>
        ) : (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)
        )}
      </FadeIn>

      {/* The totals change when orders are added, edited or deleted, not when searching or paging */}
      <PurchaseOrdersMonthlyChart refreshKey={metrics && `${metrics.total}|${metrics.amounts.UYU}|${metrics.amounts.USD}`} />

      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          <div className="p-4">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por número, cliente o licitación..." />
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>N.º orden</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Licitación</TableHead>
                  <TableHead>Facturas</TableHead>
                  <TableHead>Remitos</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="w-[90px] text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!list ? (
                  <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">Cargando...</TableCell></TableRow>
                ) : list.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                      {search ? 'No hay órdenes con esa búsqueda.' : 'Todavía no cargaste órdenes de compra. Tocá "Nueva orden" para subir la primera.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  list.data.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell>
                        <div className="font-semibold">{order.number}</div>
                        {order.fileName ? (
                          <button type="button" onClick={() => showFile(order)} className="flex items-center gap-1 text-xs text-brand-blue hover:underline">
                            <FileText className="h-3 w-3" aria-hidden="true" /> Ver PDF
                          </button>
                        ) : (
                          <span className="text-xs text-amber-700">Sin archivo</span>
                        )}
                      </TableCell>
                      <TableCell>{formatIsoDate(order.issueDate)}</TableCell>
                      <TableCell>{order.clientName ?? <span className="text-muted-foreground">-</span>}</TableCell>
                      <TableCell>
                        {order.licitation ? (
                          <Link href={`/dashboard/licitaciones/${order.licitation.id}`} className="hover:underline">
                            <Chip tone="blue">{order.licitation.callNumber}</Chip>
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {order.invoices.length > 0 ? (
                          order.invoices.map((invoice) => <Chip key={invoice.id} tone="green">{formatBillingNumber(invoice)}</Chip>)
                        ) : (
                          <Chip tone="amber">Sin factura</Chip>
                        )}
                      </TableCell>
                      <TableCell>
                        {order.remitos.length > 0 ? (
                          order.remitos.map((remito) => <Chip key={remito.id} tone="green">Remito {remito.number}</Chip>)
                        ) : (
                          <Chip tone="amber">Sin remito</Chip>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{formatMoney(order.total, order.currency)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {order.fileName && (
                            <Button variant="ghost" size="icon" title="Ver PDF" aria-label={`Ver PDF de ${order.number}`} onClick={() => showFile(order)}>
                              <Eye className="h-4 w-4" />
                            </Button>
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label="Más acciones">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEdit(order)}>
                                <Pencil className="mr-2 h-4 w-4" /> Editar y vincular
                              </DropdownMenuItem>
                              <DropdownMenuItem className="text-red-600 focus:text-red-700" onClick={() => remove(order)}>
                                <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {list && list.meta.lastPage > 1 && (
            <div className="flex items-center justify-end gap-2 border-t p-3 text-sm">
              <span className="text-muted-foreground">Página {list.meta.page} de {list.meta.lastPage}</span>
              <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Página anterior">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" disabled={page >= list.meta.lastPage} onClick={() => setPage((p) => p + 1)} aria-label="Página siguiente">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>

      <PurchaseOrderDialog open={dialogOpen} order={editing} inbox={confirming} onOpenChange={setDialogOpen} onSaved={reloadAll} />
      <PdfPreviewDialog request={preview} onClose={() => setPreview(null)} />
    </div>
  )
}
