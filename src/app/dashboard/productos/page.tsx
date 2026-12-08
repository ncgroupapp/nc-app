'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  LayoutGrid,
  List,
  Package,
  PackageX,
  Pencil,
  Plus,
  Trash2,
  Truck,
} from "lucide-react"

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable, DataTableColumn, TablePagination } from '@/components/ui/data-table'
import { ActionCell } from '@/components/ui/data-table-cells'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { MultiSelectSearch } from '@/components/ui/multi-select-search'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { showSnackbar } from '@/components/ui/snackbar'
import { handleActionError } from '@/lib/error-handler'

import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { SearchInput } from '@/components/common/search-input'
import { ProductForm } from '@/components/productos/product-form'

import { useConfirm } from '@/hooks/use-confirm'
import { useDebounce } from '@/hooks/use-debounce'
import { useProductsStore } from '@/stores/products/productsStore'
import { proveedoresService } from '@/services/proveedores.service'
import { CreateProductForm, Product, productsService } from '@/services/products.service'
import { stockService } from '@/services/stock.service'
import { Proveedor } from '@/types/proveedor'

type ViewMode = 'grid' | 'list'

const VIEW_STORAGE_KEY = 'productos-view'

/** Same threshold as the Stock page's "pocas unidades" */
const LOW_STOCK_UNITS = 2

interface CatalogSummary {
  total: number
  inStock: number
  lowStock: number
}

const getStockStatus = (stock?: number) => {
  const stockValue = stock ?? 0
  if (stockValue === 0) return { label: 'Sin stock', className: 'bg-slate-100 text-slate-600 border-slate-200' }
  if (stockValue <= LOW_STOCK_UNITS) return { label: 'Pocas unidades', className: 'bg-amber-50 text-amber-800 border-amber-200' }
  return { label: 'Disponible', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
}

const providerNames = (product: Product) => product.providers?.map((p) => p.name).join(', ') || 'Sin proveedor'

function StockBadge({ stock }: { stock?: number }) {
  const status = getStockStatus(stock)
  return (
    <Badge variant="outline" className={`gap-1.5 rounded-full font-semibold ${status.className}`}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {status.label}
    </Badge>
  )
}

function ProductImage({ product, className }: { product: Product; className: string }) {
  const image = product.images?.[0]
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#fff_0,#EEF3F9_75%)] ${className}`}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={product.name} className="max-h-[88%] max-w-[88%] object-contain mix-blend-multiply" />
      ) : (
        <Package className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
      )}
    </div>
  )
}

function BrandChips({ product }: { product: Product }) {
  if (!product.brand && !product.model) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {product.brand && (
        <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-bold tracking-wide text-brand-blue">{product.brand}</span>
      )}
      {product.model && (
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{product.model}</span>
      )}
    </div>
  )
}

interface SummaryCardProps {
  label: string
  value: number | null
  icon: React.ElementType
  iconClassName: string
}

function SummaryCard({ label, value, icon: Icon, iconClassName }: SummaryCardProps) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-xs">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${iconClassName}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        {value === null ? (
          <Skeleton className="mt-1 h-7 w-14" />
        ) : (
          <p className="text-2xl font-bold tabular-nums text-brand-navy">{value.toLocaleString('es-UY')}</p>
        )}
      </div>
    </div>
  )
}

export default function ProductosPage() {
  const router = useRouter()
  const {
    products,
    isLoading,
    pagination,
    fetchProducts,
    createProduct,
    updateProduct,
    deleteProduct,
  } = useProductsStore()

  const { confirm } = useConfirm()

  const [searchTerm, setSearchTerm] = useState('')
  const debouncedSearch = useDebounce(searchTerm, 300)
  const [selectedProveedor, setSelectedProveedor] = useState<string>('all')
  const [proveedorSearch, setProveedorSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Proveedor[]>([])
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [view, setView] = useState<ViewMode>('grid')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [summary, setSummary] = useState<CatalogSummary | null>(null)

  // Remember the chosen view (grid or list) on this computer
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_STORAGE_KEY)
      if (saved === 'grid' || saved === 'list') setView(saved)
    } catch {
      // Storage blocked: keep the default view
    }
  }, [])

  const changeView = (next: ViewMode) => {
    setView(next)
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next)
    } catch {
      // Storage blocked: the view still changes for this visit
    }
  }

  // Catalog totals for the cards at the top (whole catalog, not the current filter)
  const loadSummary = async () => {
    try {
      const [all, stock] = await Promise.all([productsService.getAll({ page: 1, limit: 1 }), stockService.getSummary()])
      setSummary({ total: all.meta.total, inStock: stock.productsInStock, lowStock: stock.lowStock ?? 0 })
    } catch (error) {
      console.error('Error loading catalog summary:', error)
    }
  }

  useEffect(() => {
    loadSummary()
  }, [])

  // Search and provider filter
  useEffect(() => {
    const providerId = selectedProveedor !== 'all' ? parseInt(selectedProveedor) : undefined
    fetchProducts(1, debouncedSearch || undefined, providerId)
  }, [debouncedSearch, selectedProveedor, fetchProducts])

  // Provider search for filter
  useEffect(() => {
    const fetchProviders = async () => {
      try {
        const response = await proveedoresService.getAll({
          search: proveedorSearch,
        })
        setSearchResults(response.data || [])
      } catch (error) {
        console.error('Error searching providers:', error)
      }
    }

    const timeoutId = setTimeout(fetchProviders, 300)
    return () => clearTimeout(timeoutId)
  }, [proveedorSearch])

  const goToPage = (page: number) => {
    const providerId = selectedProveedor !== 'all' ? parseInt(selectedProveedor) : undefined
    fetchProducts(page, debouncedSearch || undefined, providerId)
  }

  const handleProductSubmit = async (data: CreateProductForm) => {
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, data)
        showSnackbar('Producto actualizado correctamente', 'success')
      } else {
        await createProduct(data)
        showSnackbar('Producto creado correctamente', 'success')
      }
      setIsCreateDialogOpen(false)
      setEditingProduct(null)
      loadSummary()
    } catch (error: unknown) {
      console.error('Error saving product:', error)
      handleActionError(error, 'Error al guardar el producto');
    }
  }

  const handleView = (product: Product) => {
    router.push(`/dashboard/productos/${product.id}`)
  }

  const handleEdit = (product: Product) => {
    setSelectedProduct(null)
    setEditingProduct(product)
    setIsCreateDialogOpen(true)
  }

  const handleDelete = async (id: number) => {
    const confirmed = await confirm({
      title: 'Eliminar Producto',
      message: '¿Está seguro que desea eliminar este producto?',
      variant: 'destructive'
    })

    if (confirmed) {
      try {
        await deleteProduct(id)
        setSelectedProduct(null)
        showSnackbar('Producto eliminado correctamente', 'success')
        loadSummary()
      } catch (error) {
        console.error('Error deleting product:', error)
        handleActionError(error, "Error al eliminar el producto");
      }
    }
  }

  const columns: DataTableColumn<Product>[] = [
    {
      key: 'product',
      header: 'Producto',
      // Long names wrap instead of widening the table past the screen
      className: 'min-w-[280px] whitespace-normal',
      render: (product) => (
        <div className="flex items-center gap-3">
          <ProductImage product={product} className="size-14 shrink-0 rounded-xl border" />
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-brand-navy">{product.name}</p>
            <p className="font-mono text-xs text-muted-foreground">{product.code || 'Sin código'}</p>
          </div>
        </div>
      )
    },
    {
      key: 'brand_model',
      header: 'Marca / Modelo',
      className: 'min-w-[140px] whitespace-normal',
      render: (product) => (
        <div className="flex flex-col gap-0.5 text-xs">
          <span className="font-bold text-brand-blue">{product.brand || '—'}</span>
          {product.model && <span className="text-muted-foreground">{product.model}</span>}
        </div>
      )
    },
    {
      key: 'provider',
      header: 'Proveedores',
      className: 'min-w-[160px] max-w-[220px]',
      render: (product) => (
        <div title={providerNames(product)} className="max-w-[200px] truncate text-sm text-muted-foreground">
          {providerNames(product)}
        </div>
      )
    },
    {
      key: 'stock',
      header: 'Stock',
      className: 'w-[160px]',
      render: (product) => (
        <div className="flex items-center gap-2">
          <span className="w-8 text-right text-base font-extrabold tabular-nums text-brand-navy">{product.stockQuantity ?? 0}</span>
          <StockBadge stock={product.stockQuantity} />
        </div>
      )
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'text-right w-[100px]',
      render: (product) => (
        <div className="flex justify-end">
          <ActionCell
            row={product}
            onView={handleView}
            onEdit={handleEdit}
            onDelete={(p) => handleDelete(p.id)}
          />
        </div>
      )
    }
  ]

  const paginationProps = {
    page: pagination.page,
    limit: pagination.limit,
    total: pagination.total,
    totalPages: pagination.lastPage,
    onPageChange: goToPage,
  }

  const outOfStock = summary ? Math.max(0, summary.total - summary.inStock) : null

  return (
    <div className="space-y-6">
      <FadeIn direction="none">
        <PageHeader
          title="Productos"
          subtitle="Catálogo de repuestos, fotos, proveedores y stock"
          backButton={false}
          actions={
            <Button onClick={() => { setEditingProduct(null); setIsCreateDialogOpen(true); }}>
              <Plus className="mr-2 h-4 w-4" /> Nuevo Producto
            </Button>
          }
        />
      </FadeIn>

      <FadeIn delay={50}>
        <section aria-label="Resumen del catálogo" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="flex flex-col justify-center gap-1 rounded-2xl bg-[linear-gradient(120deg,var(--brand-navy)_55%,var(--brand-blue))] p-4 text-white shadow-xs">
            <p className="flex items-center gap-2 text-sm text-white/80"><Boxes className="h-4 w-4" aria-hidden="true" /> Productos en catálogo</p>
            {summary === null ? (
              <Skeleton className="h-8 w-20 bg-white/20" />
            ) : (
              <p className="text-3xl font-bold tabular-nums">{summary.total.toLocaleString('es-UY')}</p>
            )}
          </div>
          <SummaryCard label="Con stock" value={summary?.inStock ?? null} icon={CheckCircle2} iconClassName="bg-emerald-50 text-emerald-700" />
          <SummaryCard label={`Pocas unidades (1 o ${LOW_STOCK_UNITS})`} value={summary?.lowStock ?? null} icon={AlertTriangle} iconClassName="bg-amber-50 text-amber-700" />
          <SummaryCard label="Sin stock" value={outOfStock} icon={PackageX} iconClassName="bg-slate-100 text-slate-600" />
        </section>
      </FadeIn>

      <FadeIn delay={100}>
        <section aria-label="Buscar y filtrar" className="flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-xs md:flex-row md:items-center">
          <div className="min-w-0 flex-1">
            <SearchInput
              placeholder="Buscar por nombre, código, marca o modelo..."
              value={searchTerm}
              onChange={setSearchTerm}
            />
          </div>
          <div className="w-full md:w-64">
            <MultiSelectSearch
              single={true}
              options={[
                { id: "all", label: "Todos los proveedores" },
                ...searchResults.map((p) => ({ id: p.id, label: p.name }))
              ]}
              selectedValues={selectedProveedor === "all" ? ["all"] : [parseInt(selectedProveedor)]}
              onSelect={(val) => {
                if (val === "all") {
                  setSelectedProveedor("all");
                } else {
                  const id = typeof val === "string" ? parseInt(val) : val;
                  setSelectedProveedor(id.toString());
                }
              }}
              onRemove={() => setSelectedProveedor("all")}
              placeholder="Filtrar por proveedor"
              searchPlaceholder="Buscar proveedor..."
              searchValue={proveedorSearch}
              onSearchValueChange={setProveedorSearch}
              shouldFilter={false}
            />
          </div>
          <div role="group" aria-label="Vista" className="flex shrink-0 gap-1 self-start rounded-xl bg-muted p-1 md:self-auto">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Ver en grilla"
              aria-pressed={view === 'grid'}
              onClick={() => changeView('grid')}
              className={view === 'grid' ? 'bg-background text-brand-blue shadow-xs hover:bg-background' : 'text-muted-foreground'}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Ver en lista"
              aria-pressed={view === 'list'}
              onClick={() => changeView('list')}
              className={view === 'list' ? 'bg-background text-brand-blue shadow-xs hover:bg-background' : 'text-muted-foreground'}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        </section>
      </FadeIn>

      <FadeIn delay={150}>
        <p className="mb-3 text-sm text-muted-foreground">
          {isLoading ? 'Cargando productos…' : `${pagination.total.toLocaleString('es-UY')} productos${debouncedSearch || selectedProveedor !== 'all' ? ' con este filtro' : ''}`}
        </p>

        {view === 'grid' ? (
          <div className="space-y-4">
            {isLoading && products.length === 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-[340px] rounded-2xl" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-card py-16 text-center text-muted-foreground">
                <Package className="mx-auto mb-3 h-10 w-10 opacity-40" aria-hidden="true" />
                No se encontraron productos
              </div>
            ) : (
              <ul className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 ${isLoading ? 'opacity-60' : ''}`}>
                {products.map((product) => (
                  <li key={product.id}>
                    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition hover:-translate-y-0.5 hover:shadow-md">
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(product)}
                        className="relative block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Ver ficha de ${product.name}`}
                      >
                        <ProductImage product={product} className="h-44 w-full p-3" />
                        {product.code && (
                          <span className="absolute left-3 top-3 rounded-md border bg-background/95 px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-navy">
                            {product.code}
                          </span>
                        )}
                      </button>
                      <div className="flex flex-1 flex-col gap-2 p-4">
                        <BrandChips product={product} />
                        <h2 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-brand-navy">{product.name}</h2>
                        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={providerNames(product)}>
                          <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{providerNames(product)}</span>
                        </p>
                        <div className="mt-auto flex items-center justify-between border-t pt-3">
                          <StockBadge stock={product.stockQuantity} />
                          <div className="flex gap-1">
                            <Button variant="ghost" size="icon" className="size-9" aria-label={`Editar ${product.name}`} onClick={() => handleEdit(product)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="size-9 text-brand-blue" aria-label={`Ver ficha de ${product.name}`} onClick={() => setSelectedProduct(product)}>
                              <ArrowRight className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            )}
            {pagination.total > 0 && <TablePagination {...paginationProps} isLoading={isLoading} />}
          </div>
        ) : (
          <div className="rounded-2xl border bg-card p-2 shadow-xs">
            <DataTable
              columns={columns}
              data={products}
              isLoading={isLoading}
              onRowClick={setSelectedProduct}
              pagination={paginationProps}
              emptyMessage="No se encontraron productos"
            />
          </div>
        )}
      </FadeIn>

      {/* Product card on the side: opened from a card or a row, without leaving the page */}
      <Sheet open={!!selectedProduct} onOpenChange={(open) => { if (!open) setSelectedProduct(null) }}>
        <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
          {selectedProduct && (
            <>
              <ProductImage product={selectedProduct} className="h-64 w-full shrink-0 p-6" />
              <SheetHeader className="gap-2 px-6 pt-5">
                <p className="font-mono text-xs font-semibold text-muted-foreground">{selectedProduct.code || 'Sin código'}</p>
                <SheetTitle className="text-xl leading-snug text-brand-navy">{selectedProduct.name}</SheetTitle>
                <SheetDescription className="sr-only">Ficha del producto</SheetDescription>
                <div className="flex flex-wrap items-center gap-2">
                  <BrandChips product={selectedProduct} />
                  <StockBadge stock={selectedProduct.stockQuantity} />
                </div>
              </SheetHeader>
              <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-3 px-6 py-5 text-sm">
                <dt className="text-muted-foreground">Proveedores</dt>
                <dd className="font-medium">{providerNames(selectedProduct)}</dd>
                <dt className="text-muted-foreground">Stock</dt>
                <dd className="font-medium">{selectedProduct.stockQuantity ?? 0} unidades</dd>
                {selectedProduct.details && (
                  <>
                    <dt className="text-muted-foreground">Detalles</dt>
                    <dd className="whitespace-pre-line font-medium">{selectedProduct.details}</dd>
                  </>
                )}
                {selectedProduct.observations && (
                  <>
                    <dt className="text-muted-foreground">Observaciones</dt>
                    <dd className="whitespace-pre-line font-medium">{selectedProduct.observations}</dd>
                  </>
                )}
              </dl>
              <div className="mt-auto flex flex-wrap gap-2 border-t px-6 py-4">
                <Button className="flex-1" onClick={() => handleView(selectedProduct)}>
                  Ver ficha completa
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => handleEdit(selectedProduct)}>
                  <Pencil className="mr-2 h-4 w-4" /> Editar
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="text-red-600 hover:text-red-700"
                  aria-label={`Eliminar ${selectedProduct.name}`}
                  onClick={() => handleDelete(selectedProduct.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={isCreateDialogOpen} onOpenChange={(open) => {
        setIsCreateDialogOpen(open);
        if (!open) setTimeout(() => setEditingProduct(null), 300);
      }}>
        <DialogContent className="sm:max-w-[650px]">
          <DialogHeader>
            <DialogTitle>{editingProduct ? "Editar Producto" : "Crear Nuevo Producto"}</DialogTitle>
            <DialogDescription>
              Complete los datos del producto para {editingProduct ? "actualizar" : "crear"} el registro.
            </DialogDescription>
          </DialogHeader>
          <ProductForm
            initialData={editingProduct}
            onSubmit={handleProductSubmit}
            onCancel={() => setIsCreateDialogOpen(false)}
            isLoading={isLoading}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}
