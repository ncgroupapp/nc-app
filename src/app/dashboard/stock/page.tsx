'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowRight, Package, Receipt, ReceiptText, Truck, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Card, CardContent } from '@/components/ui/card'
import { DataTable, DataTableColumn, TablePagination } from '@/components/ui/data-table'
import { Skeleton } from '@/components/ui/skeleton'

import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { SearchInput } from '@/components/common/search-input'
import { CountUp } from '@/components/dashboard/overview/count-up'
import {
  BrandChips,
  CodeTag,
  PRODUCT_GRID_CLASS,
  ProductImage,
  ViewToggle,
  useProductViewMode,
} from '@/components/productos/product-visuals'
import { StockPurchasesDialog } from '@/components/stock/stock-purchases-dialog'

import { useDebounce } from '@/hooks/use-debounce'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { StockItem, StockSummary, formatMoney, stockService } from '@/services/stock.service'
import { PaginationMeta } from '@/types/api'

/** 24 per page: whole rows in the grid at 2, 3 or 4 columns */
const PAGE_SIZE = 24
/** Same threshold as the server's "pocas unidades" */
const LOW_STOCK_UNITS = 2

type StockView = 'todos' | 'pocas' | 'sin_costo'

const METRIC_TONES = {
  blue: { card: 'border-blue-200 bg-blue-50/70', icon: 'bg-brand-blue', value: 'text-brand-navy', label: 'text-blue-900/70' },
  teal: { card: 'border-teal-200 bg-teal-50/70', icon: 'bg-teal-600', value: 'text-teal-900', label: 'text-teal-900/70' },
  amber: { card: 'border-amber-200 bg-amber-50', icon: 'bg-amber-500', value: 'text-amber-900', label: 'text-amber-900/70' },
  quiet: { card: 'border-slate-200 bg-slate-50', icon: 'bg-slate-400', value: 'text-slate-800', label: 'text-slate-600' },
} as const

function Metric({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string
  value: React.ReactNode
  hint: string
  /** A Lucide icon element, or a short text such as "USD" */
  icon: React.ReactNode
  tone: keyof typeof METRIC_TONES
}) {
  const style = METRIC_TONES[tone]
  return (
    <Card className={cn('h-full gap-0 py-0 shadow-sm', style.card)}>
      <CardContent className="flex items-center gap-3.5 p-4">
        <div className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm', style.icon)}>{icon}</div>
        <div className="min-w-0">
          <p className={cn('text-sm font-medium', style.label)}>{label}</p>
          <p className={cn('whitespace-nowrap text-2xl font-extrabold leading-tight tracking-tight tabular-nums', style.value)}>{value}</p>
          <p className={cn('text-xs leading-snug', style.label)}>{hint}</p>
        </div>
      </CardContent>
    </Card>
  )
}

/** Units left, amber when only a few remain */
function UnitsPill({ units }: { units: number }) {
  const few = units <= LOW_STOCK_UNITS
  return (
    <span
      className={cn(
        'inline-flex h-7 min-w-10 items-center justify-center rounded-full px-2.5 text-sm font-extrabold tabular-nums',
        few ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
      )}
      title={few ? 'Quedan pocas unidades' : undefined}
    >
      {units}
    </span>
  )
}

/** The product in stock in the middle of the screen: photo, units, cost and last purchase */
function StockProductDialog({ item, onClose, onView, onPurchases }: { item: StockItem | null; onClose: () => void; onView: (item: StockItem) => void; onPurchases: (item: StockItem) => void }) {
  const purchase = item?.lastPurchase
  return (
    <Dialog open={!!item} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-3xl">
        {item && (
          <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <ProductImage src={item.image} alt={item.name} className="h-64 w-full p-6 md:h-full md:min-h-[420px] md:rounded-l-lg" />
            <div className="flex min-w-0 flex-col">
              <DialogHeader className="gap-2 px-6 pt-6 text-left">
                <p className="font-mono text-xs font-semibold text-muted-foreground">{item.code || 'Sin código'}</p>
                <DialogTitle className="pr-6 text-2xl leading-snug text-brand-navy">{item.name}</DialogTitle>
                <DialogDescription className="sr-only">Producto en stock</DialogDescription>
                <div className="flex flex-wrap items-center gap-2">
                  <BrandChips brand={item.brand} model={item.model} />
                  <UnitsPill units={item.stockQuantity} />
                  <span className="text-xs text-muted-foreground">unidades</span>
                </div>
              </DialogHeader>
              <dl className="mx-6 mt-5 grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Último costo</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums">{purchase ? formatMoney(purchase.unitCost, purchase.currency) : 'Sin costo'}</dd>
                </div>
                <div className="text-right">
                  <dt className="text-xs text-muted-foreground">Valor en stock</dt>
                  <dd className="mt-0.5 text-lg font-extrabold tabular-nums text-brand-navy">{purchase ? formatMoney(purchase.unitCost * item.stockQuantity, purchase.currency) : '—'}</dd>
                </div>
              </dl>
              <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-3 px-6 py-5 text-sm">
                <dt className="text-muted-foreground">Proveedor</dt>
                <dd className="font-medium">{purchase?.providerName ?? 'Sin compras cargadas'}</dd>
                {purchase?.purchaseDate && (
                  <>
                    <dt className="text-muted-foreground">Última compra</dt>
                    <dd className="font-medium">
                      {new Date(purchase.purchaseDate).toLocaleDateString('es-UY', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' })}
                      {purchase.orderNumber ? ` · Orden ${purchase.orderNumber}` : ''}
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">Compras</dt>
                <dd className="font-medium">{item.purchasesCount}</dd>
              </dl>
              <div className="mt-auto flex flex-wrap gap-2 border-t px-6 py-4">
                <Button className="flex-1" onClick={() => onView(item)}>Ver ficha completa</Button>
                <Button variant="outline" className="flex-1" onClick={() => onPurchases(item)}>
                  <Receipt className="mr-2 h-4 w-4" aria-hidden="true" />
                  {item.purchasesCount > 0 ? 'Compras' : 'Agregar costo'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** One product in stock as a card: the same look as the Productos grid, plus cost and value */
function StockCard({ item, onOpen, onPurchases }: { item: StockItem; onOpen: () => void; onPurchases: () => void }) {
  const purchase = item.lastPurchase
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition hover:-translate-y-0.5 hover:shadow-md">
      <button
        type="button"
        onClick={onOpen}
        className="relative block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Ver ${item.name}`}
      >
        <ProductImage src={item.image} alt={item.name} className="h-44 w-full p-3" />
        <CodeTag code={item.code} />
      </button>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <BrandChips brand={item.brand} model={item.model} />
        <h2 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-brand-navy">{item.name}</h2>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-muted/50 p-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Último costo</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
              {purchase ? formatMoney(purchase.unitCost, purchase.currency) : 'Sin costo'}
            </dd>
          </div>
          <div className="text-right">
            <dt className="text-muted-foreground">Valor en stock</dt>
            <dd className="mt-0.5 font-bold tabular-nums text-brand-navy">
              {purchase ? formatMoney(purchase.unitCost * item.stockQuantity, purchase.currency) : '—'}
            </dd>
          </div>
        </dl>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={purchase?.providerName ?? undefined}>
          <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{purchase?.providerName ?? 'Sin compras cargadas'}</span>
          {item.purchasesCount > 1 && (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">{item.purchasesCount} compras</span>
          )}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
          <div className="flex items-center gap-2">
            <UnitsPill units={item.stockQuantity} />
            <span className="text-xs text-muted-foreground">unidades</span>
          </div>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-9" onClick={onPurchases}>
              <Receipt className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {item.purchasesCount > 0 ? 'Compras' : 'Agregar costo'}
            </Button>
            <Button variant="ghost" size="icon" className="size-9 text-brand-blue" aria-label={`Ver ${item.name}`} onClick={onOpen}>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}

/** Brands with the most products in stock; clicking one filters the table by it */
function TopBrands({
  brands,
  selected,
  onSelect,
}: {
  brands: NonNullable<StockSummary['topBrands']>
  selected: string | null
  onSelect: (brand: string | null) => void
}) {
  const max = Math.max(...brands.map((b) => b.products), 1)
  return (
    <Card className="gap-0 py-0 shadow-sm">
      <CardContent className="p-4 md:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold">Marcas con más productos en stock</h2>
          <span className="text-xs text-muted-foreground">Tocá una para filtrar</span>
        </div>
        <div className="space-y-2">
          {brands.map((brand, i) => (
            <button
              key={brand.brand}
              type="button"
              onClick={() => onSelect(selected === brand.brand ? null : brand.brand)}
              className={cn(
                'grid w-full grid-cols-[120px_1fr_110px] items-center gap-3 rounded-md px-1.5 py-1 text-left text-[13px] transition-colors hover:bg-muted/60',
                selected === brand.brand && 'bg-[#EAF3FB]',
              )}
            >
              <span className="truncate font-medium">{brand.brand}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                <span
                  className="nc-fill block h-full rounded-full"
                  style={{
                    width: `${(brand.products / max) * 100}%`,
                    background: i < 3 ? 'var(--brand-blue)' : '#85B7EB',
                    animationDelay: `${i * 100}ms`,
                  }}
                />
              </span>
              <span className="text-right text-xs tabular-nums text-muted-foreground">
                {brand.products} prod. · {brand.units.toLocaleString('es-UY')} u.
              </span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export default function StockPage() {
  const router = useRouter()

  const [items, setItems] = useState<StockItem[]>([])
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, lastPage: 1, limit: PAGE_SIZE })
  const [summary, setSummary] = useState<StockSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const debouncedSearch = useDebounce(searchTerm, 300)
  const [view, setView] = useState<StockView>('todos')
  const [brand, setBrand] = useState<string | null>(null)
  const [selectedItem, setSelectedItem] = useState<StockItem | null>(null)
  const [openedItem, setOpenedItem] = useState<StockItem | null>(null)
  const [layout, changeLayout] = useProductViewMode('stock-view')

  const loadPage = useCallback(
    async (page: number) => {
      setIsLoading(true)
      try {
        const response = await stockService.getInStock({
          page,
          limit: PAGE_SIZE,
          search: debouncedSearch || undefined,
          view: view === 'todos' ? undefined : view,
          brand: brand ?? undefined,
        })
        setItems(response.data)
        setMeta(response.meta)
      } catch (error) {
        handleActionError(error, 'Error al cargar el stock')
      } finally {
        setIsLoading(false)
      }
    },
    [debouncedSearch, view, brand],
  )

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await stockService.getSummary())
    } catch (error) {
      console.error('Error loading stock summary:', error)
    }
  }, [])

  useEffect(() => {
    loadPage(1)
  }, [loadPage])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  const refresh = () => {
    loadPage(meta.page)
    loadSummary()
  }

  const withoutCost = summary ? summary.productsInStock - summary.productsWithCost : 0
  const usdValue = summary?.valueByCurrency.find((row) => row.currency === 'USD')
  const otherValues = summary?.valueByCurrency.filter((row) => row.currency !== 'USD') ?? []

  const tabs: Array<{ value: StockView; label: string; count?: number; warn?: boolean }> = [
    { value: 'todos', label: 'Todos', count: summary?.productsInStock },
    { value: 'pocas', label: 'Pocas unidades', count: summary?.lowStock, warn: true },
    { value: 'sin_costo', label: 'Sin costo', count: summary ? withoutCost : undefined },
  ]

  const columns: DataTableColumn<StockItem>[] = [
    {
      key: 'product',
      header: 'Producto',
      // Long names wrap instead of widening the table past the screen
      className: 'min-w-[280px] whitespace-normal',
      render: (item) => (
        <div className="flex items-center gap-3">
          <ProductImage src={item.image} alt={item.name} className="size-14 shrink-0 rounded-xl border" />
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-brand-navy">{item.name}</p>
            <p className="font-mono text-xs text-muted-foreground">{item.code || 'Sin código'}</p>
            <BrandChips brand={item.brand} model={item.model} />
          </div>
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Stock',
      className: 'w-[90px] text-center',
      render: (item) => <UnitsPill units={item.stockQuantity} />,
    },
    {
      key: 'cost',
      header: 'Último costo',
      className: 'w-[130px] text-right',
      render: (item) =>
        item.lastPurchase ? (
          <span className="font-semibold tabular-nums">{formatMoney(item.lastPurchase.unitCost, item.lastPurchase.currency)}</span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">Sin costo</span>
        ),
    },
    {
      key: 'provider',
      header: 'Comprado a',
      className: 'min-w-[150px] whitespace-normal',
      render: (item) =>
        item.lastPurchase ? (
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">{item.lastPurchase.providerName}</span>
            {item.purchasesCount > 1 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{item.purchasesCount} compras</span>
            )}
          </div>
        ) : (
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setSelectedItem(item)}>
            + Agregar costo
          </Button>
        ),
    },
    {
      key: 'value',
      header: 'Valor en stock',
      className: 'w-[120px] text-right',
      render: (item) =>
        item.lastPurchase ? (
          <span className="font-bold tabular-nums text-brand-navy">
            {formatMoney(item.lastPurchase.unitCost * item.stockQuantity, item.lastPurchase.currency)}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      className: 'w-[150px] text-right',
      render: (item) => (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpenedItem(item)}>
            Ver
          </Button>
          {item.purchasesCount > 0 && (
            <Button variant="outline" size="sm" onClick={() => setSelectedItem(item)}>
              <Receipt className="mr-1.5 h-4 w-4" /> Compras
            </Button>
          )}
        </div>
      ),
    },
  ]

  const paginationProps = {
    page: meta.page,
    limit: meta.limit,
    total: meta.total,
    totalPages: meta.lastPage,
    onPageChange: (page: number) => loadPage(page),
  }

  const emptyMessage = view === 'todos' && !brand && !searchTerm ? 'No hay productos con stock' : 'No hay productos con esos filtros'

  return (
    <div className="space-y-6">
      <FadeIn direction="none">
        <PageHeader title="Stock" subtitle="Productos en depósito, su costo y a quién se compraron" backButton={false} />
      </FadeIn>

      <FadeIn delay={80} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summary ? (
          <>
            <Metric
              label="Valor del stock"
              tone="blue"
              icon={<span className="text-sm font-extrabold tracking-wide">USD</span>}
              value={usdValue ? <CountUp value={usdValue.value} format={(n) => formatMoney(n, 'USD')} /> : '—'}
              hint={otherValues.length ? `+ ${otherValues.map((row) => formatMoney(row.value, row.currency)).join(' + ')}` : 'Al último costo de compra'}
            />
            <Metric
              label="Productos en stock"
              tone="teal"
              icon={<Package className="h-6 w-6" aria-hidden="true" />}
              value={<CountUp value={summary.productsInStock} format={(n) => Math.round(n).toLocaleString('es-UY')} />}
              hint={`${summary.unitsInStock.toLocaleString('es-UY')} unidades`}
            />
            <Metric
              label="Pocas unidades"
              tone={summary.lowStock ? 'amber' : 'quiet'}
              icon={<AlertTriangle className="h-6 w-6" aria-hidden="true" />}
              value={<CountUp value={summary.lowStock ?? 0} format={(n) => String(Math.round(n))} />}
              hint={`Con ${LOW_STOCK_UNITS} o menos en depósito`}
            />
            <Metric
              label="Sin costo cargado"
              tone="quiet"
              icon={<ReceiptText className="h-6 w-6" aria-hidden="true" />}
              value={<CountUp value={withoutCost} format={(n) => String(Math.round(n))} />}
              hint={`${summary.productsWithCost} de ${summary.productsInStock} tienen costo`}
            />
          </>
        ) : (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)
        )}
      </FadeIn>

      {summary?.topBrands && summary.topBrands.length > 0 && (
        <FadeIn delay={140}>
          <TopBrands brands={summary.topBrands} selected={brand} onSelect={setBrand} />
        </FadeIn>
      )}

      <FadeIn delay={200}>
        <Card className="gap-0 overflow-hidden py-0 shadow-sm">
          <CardContent className="p-0">
            <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Qué productos ver">
                {tabs.map((tab) => {
                  const active = view === tab.value
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setView(tab.value)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors',
                        active ? 'bg-brand-navy text-white shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      {tab.label}
                      {tab.count !== undefined && (
                        <span
                          className={cn(
                            'rounded-full px-1.5 text-xs tabular-nums',
                            active ? 'bg-white/20' : tab.warn && tab.count > 0 ? 'bg-amber-100 text-amber-800' : 'bg-muted',
                          )}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  )
                })}
                {brand && (
                  <span className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-full border bg-[#EAF3FB] px-3 text-sm font-medium text-brand-navy">
                    {brand}
                    <button type="button" aria-label="Quitar filtro de marca" onClick={() => setBrand(null)} className="text-muted-foreground hover:text-foreground">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                )}
              </div>
              <div className="flex flex-1 items-center gap-2 lg:justify-end">
                <div className="w-full lg:max-w-sm">
                  <SearchInput placeholder="Buscar nombre, código, marca o modelo..." value={searchTerm} onChange={setSearchTerm} />
                </div>
                <ViewToggle view={layout} onChange={changeLayout} />
              </div>
            </div>
            {layout === 'grid' ? (
              <div className="space-y-4 p-4">
                {isLoading && items.length === 0 ? (
                  <div className={PRODUCT_GRID_CLASS}>
                    {Array.from({ length: 8 }).map((_, i) => (
                      <Skeleton key={i} className="h-[380px] rounded-2xl" />
                    ))}
                  </div>
                ) : items.length === 0 ? (
                  <div className="rounded-2xl border border-dashed py-16 text-center text-muted-foreground">
                    <Package className="mx-auto mb-3 h-10 w-10 opacity-40" aria-hidden="true" />
                    {emptyMessage}
                  </div>
                ) : (
                  <ul className={cn(PRODUCT_GRID_CLASS, isLoading && 'opacity-60')}>
                    {items.map((item) => (
                      <li key={item.id}>
                        <StockCard
                          item={item}
                          onOpen={() => setOpenedItem(item)}
                          onPurchases={() => setSelectedItem(item)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {meta.total > 0 && <TablePagination {...paginationProps} isLoading={isLoading} />}
              </div>
            ) : (
              <div className="px-4 pb-4">
                <DataTable
                  columns={columns}
                  data={items}
                  isLoading={isLoading}
                  pagination={paginationProps}
                  emptyMessage={emptyMessage}
                />
              </div>
            )}
          </CardContent>
        </Card>
      </FadeIn>

      <StockProductDialog
        item={openedItem}
        onClose={() => setOpenedItem(null)}
        onView={(item) => router.push(`/dashboard/productos/${item.id}`)}
        onPurchases={(item) => { setOpenedItem(null); setSelectedItem(item) }}
      />

      <StockPurchasesDialog
        item={selectedItem}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null)
        }}
        onChanged={refresh}
      />
    </div>
  )
}
