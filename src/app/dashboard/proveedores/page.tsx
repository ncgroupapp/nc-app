'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Building2, ExternalLink, Globe2, Mail, MapPin, Package, Pencil, Phone, Plus, Trash2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable, DataTableColumn, TablePagination } from '@/components/ui/data-table'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { showSnackbar } from '@/components/ui/snackbar'

import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { SearchInput } from '@/components/common/search-input'
import { ViewToggle, useProductViewMode } from '@/components/productos/product-visuals'
import { ProveedorForm } from '@/components/proveedores/proveedor-form'

import { useConfirm } from '@/hooks/use-confirm'
import { useDebounce } from '@/hooks/use-debounce'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { Product, productsService } from '@/services/products.service'
import { ProviderScope, ProviderSummary, proveedoresService } from '@/services/proveedores.service'
import { CreateProveedorForm, Proveedor } from '@/types/proveedor'
import { PaginationMeta } from '@/types/api'

const PAGE_SIZE = 12

const SCOPES: Array<{ value: ProviderScope | 'all'; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'uy', label: 'Uruguay' },
  { value: 'ext', label: 'Exterior' },
  { value: 'incomplete', label: 'Datos incompletos' },
]

const isUruguay = (p: Proveedor) => (p.country || '').trim().toUpperCase() === 'URUGUAY'
const countryName = (c?: string) => (c || '').trim().toLowerCase().replace(/(^|\s)\S/g, (s) => s.toUpperCase()) || 'Sin país'
const initials = (name: string) => name.replace(/[^A-Za-zÁÉÍÓÚÑ0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'
// 'S/D' or '-' are not data: an email needs an @ and a phone at least six digits
const isEmail = (v?: string) => !!v && v.includes('@')
const isPhone = (v?: string) => !!v && /\d{6}/.test(v.replace(/[\s.-]/g, ''))
const firstEmail = (p: Proveedor) => p.contacts?.find((c) => isEmail(c.email))?.email?.trim() || (isEmail(p.email) ? p.email! : '')
const firstPhone = (p: Proveedor) => p.contacts?.find((c) => isPhone(c.phone))?.phone?.trim() || (isPhone(p.telefono) ? p.telefono! : '')
const websiteUrl = (w?: string) => {
  const v = (w || '').trim()
  return v ? (/^https?:\/\//i.test(v) ? v : `https://${v}`) : ''
}

/** What is missing to have the provider complete: Uruguayan without RUT, or no email and no phone */
const missingData = (p: Proveedor) => {
  const missing: string[] = []
  if (isUruguay(p) && !p.rut?.trim()) missing.push('RUT')
  if (!firstEmail(p) && !firstPhone(p)) missing.push('contacto')
  return missing
}

/** A WhatsApp link when the phone says WhatsApp or is a Uruguayan mobile (09…) */
const whatsappUrl = (phone: string) => {
  // The field may hold several numbers ("2924 7323 / WhatsApp 099 467 806"): take the first mobile one
  for (const mobile of phone.matchAll(/(\+?598\s?)?\b(0?9\d[\d\s]{6,})/g)) {
    const digits = mobile[2].replace(/\D/g, '').replace(/^0/, '')
    if (digits.length === 8) return `https://wa.me/598${digits}`
  }
  return ''
}

function SummaryTile({ label, value, hint, tone = 'plain', onClick }: { label: string; value: React.ReactNode; hint?: string; tone?: 'dark' | 'warn' | 'plain'; onClick?: () => void }) {
  const body = (
    <>
      <span className={cn('text-sm', tone === 'dark' ? 'text-white/75' : tone === 'warn' ? 'text-amber-800' : 'text-muted-foreground')}>{label}</span>
      <span className={cn('text-2xl font-extrabold tabular-nums', tone === 'warn' && 'text-amber-900')}>{value}</span>
      {hint && <span className={cn('text-xs', tone === 'dark' ? 'text-white/75' : tone === 'warn' ? 'text-amber-800' : 'text-muted-foreground')}>{hint}</span>}
    </>
  )
  const className = cn(
    'flex flex-col gap-1 rounded-2xl p-4 text-left shadow-xs',
    tone === 'dark' && 'bg-[linear-gradient(120deg,var(--brand-navy)_55%,var(--brand-blue))] text-white',
    tone === 'warn' && 'border border-amber-200 bg-amber-50',
    tone === 'plain' && 'border bg-card',
    onClick && 'transition hover:-translate-y-0.5 hover:shadow-md',
  )
  return onClick ? <button type="button" onClick={onClick} className={className}>{body}</button> : <div className={className}>{body}</div>
}

function MissingBadge({ provider }: { provider: Proveedor }) {
  const missing = missingData(provider)
  return missing.length ? (
    <Badge variant="outline" className="gap-1 rounded-full border-amber-200 bg-amber-50 font-semibold text-amber-800">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Falta {missing.join(' y ')}
    </Badge>
  ) : (
    <Badge variant="outline" className="rounded-full border-emerald-200 bg-emerald-50 font-semibold text-emerald-700">Datos completos</Badge>
  )
}

function BrandList({ brands, max = 3 }: { brands?: string[]; max?: number }) {
  const list = (brands || []).filter(Boolean)
  if (!list.length) return <span className="text-xs text-muted-foreground">Sin marcas cargadas</span>
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.slice(0, max).map((b) => (
        <span key={b} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">{b}</span>
      ))}
      {list.length > max && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">+{list.length - max}</span>}
    </div>
  )
}

export default function ProveedoresPage() {
  return (
    <Suspense fallback={null}>
      <ProveedoresPageContent />
    </Suspense>
  )
}

function ProveedoresPageContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { confirm } = useConfirm()

  // Page, search and filter live in the URL, so coming back from a provider returns to the same page
  const initialPage = Math.max(1, Number(searchParams.get('page')) || 1)
  const initialSearch = searchParams.get('q') ?? ''
  const initialScope = (['uy', 'ext', 'incomplete'].includes(searchParams.get('filtro') ?? '') ? searchParams.get('filtro') : 'all') as ProviderScope | 'all'

  const [providers, setProviders] = useState<Proveedor[]>([])
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: initialPage, lastPage: 1, limit: PAGE_SIZE })
  const [isLoading, setIsLoading] = useState(true)
  const [summary, setSummary] = useState<ProviderSummary | null>(null)
  const [summaryFailed, setSummaryFailed] = useState(false)
  const [searchTerm, setSearchTerm] = useState(initialSearch)
  const debouncedSearch = useDebounce(searchTerm, 300)
  const [scope, setScope] = useState<ProviderScope | 'all'>(initialScope)
  const [view, changeView] = useProductViewMode('proveedores-view')
  const [selected, setSelected] = useState<Proveedor | null>(null)
  const [selectedProducts, setSelectedProducts] = useState<{ items: Product[]; total: number } | null>(null)
  const [editing, setEditing] = useState<Proveedor | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const currentPage = useRef(initialPage)
  const lastFilters = useRef(`${initialSearch}|${initialScope}`)

  const syncUrl = (page: number, search: string, filter: string) => {
    const params = new URLSearchParams()
    if (page > 1) params.set('page', String(page))
    if (search) params.set('q', search)
    if (filter !== 'all') params.set('filtro', filter)
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  const load = useCallback(async (page: number, search: string, filter: ProviderScope | 'all') => {
    setIsLoading(true)
    try {
      const response = await proveedoresService.getAll({ page, limit: PAGE_SIZE, search: search || undefined, scope: filter === 'all' ? undefined : filter })
      setProviders(response.data)
      setMeta(response.meta)
    } catch (error) {
      handleActionError(error, 'Error al cargar los proveedores')
    } finally {
      setIsLoading(false)
    }
  }, [])

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await proveedoresService.getSummary())
      setSummaryFailed(false)
    } catch (error) {
      console.error('Error loading providers summary:', error)
      setSummaryFailed(true)
    }
  }, [])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  // A real change of search or filter goes back to page 1 (comparing values keeps the page when React runs this twice in development)
  useEffect(() => {
    const filters = `${debouncedSearch}|${scope}`
    if (filters !== lastFilters.current) {
      lastFilters.current = filters
      currentPage.current = 1
      syncUrl(1, debouncedSearch, scope)
    }
    load(currentPage.current, debouncedSearch, scope)
    // syncUrl only writes the URL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, scope, load])

  const goToPage = (page: number) => {
    currentPage.current = page
    syncUrl(page, debouncedSearch, scope)
    load(page, debouncedSearch, scope)
  }

  // Products of the provider opened on the side
  useEffect(() => {
    if (!selected) return
    setSelectedProducts(null)
    let cancelled = false
    productsService
      .getAll({ providerId: Number(selected.id), limit: 5 })
      .then((r) => { if (!cancelled) setSelectedProducts({ items: r.data, total: r.meta.total }) })
      .catch(() => { if (!cancelled) setSelectedProducts({ items: [], total: 0 }) })
    return () => { cancelled = true }
  }, [selected])

  const refresh = () => {
    load(currentPage.current, debouncedSearch, scope)
    loadSummary()
  }

  const handleFormSubmit = async (data: unknown) => {
    try {
      setIsSaving(true)
      if (editing) {
        await proveedoresService.update(editing.id, data as Partial<Proveedor>)
        showSnackbar('Proveedor actualizado correctamente', 'success')
      } else {
        await proveedoresService.create(data as CreateProveedorForm)
        showSnackbar('Proveedor creado correctamente', 'success')
      }
      setIsFormOpen(false)
      setEditing(null)
      setSelected(null)
      refresh()
    } catch (error) {
      handleActionError(error, 'Error al guardar el proveedor')
    } finally {
      setIsSaving(false)
    }
  }

  const openEdit = (provider: Proveedor) => {
    setSelected(null)
    setEditing(provider)
    setIsFormOpen(true)
  }

  const handleDelete = async (provider: Proveedor) => {
    if (!(await confirm({ title: 'Eliminar Proveedor', message: `¿Está seguro que desea eliminar a ${provider.name}?`, variant: 'destructive' }))) return
    try {
      await proveedoresService.delete(provider.id)
      showSnackbar('Proveedor eliminado correctamente', 'success')
      setSelected(null)
      refresh()
    } catch (error) {
      handleActionError(error, 'Error al eliminar el proveedor')
    }
  }

  const columns: DataTableColumn<Proveedor>[] = [
    {
      key: 'name',
      header: 'Proveedor',
      className: 'min-w-[240px] whitespace-normal',
      render: (p) => (
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-extrabold text-brand-blue">{initials(p.name)}</span>
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-brand-navy">{p.name}</p>
            <p className="text-xs text-muted-foreground">{countryName(p.country)}{p.rut ? ` · RUT ${p.rut}` : ''}</p>
          </div>
        </div>
      ),
    },
    { key: 'brands', header: 'Marcas', className: 'min-w-[160px] whitespace-normal', render: (p) => <BrandList brands={p.brands} /> },
    { key: 'products', header: 'Productos', className: 'w-[100px] text-right', render: (p) => <span className="font-bold tabular-nums">{p.productCount ?? 0}</span> },
    { key: 'contact', header: 'Contacto', className: 'min-w-[180px] max-w-[240px]', render: (p) => <div className="max-w-[230px] truncate text-sm text-muted-foreground">{firstEmail(p) || firstPhone(p) || '—'}</div> },
    { key: 'status', header: 'Datos', className: 'w-[170px]', render: (p) => <MissingBadge provider={p} /> },
  ]

  const ContactButtons = ({ provider, compact = false }: { provider: Proveedor; compact?: boolean }) => {
    const email = firstEmail(provider)
    const phone = firstPhone(provider)
    const wa = phone ? whatsappUrl(phone) : ''
    const web = websiteUrl(provider.website)
    const size = compact ? 'h-9 flex-1 text-xs' : 'h-10 flex-1'
    return (
      <div className="flex gap-1.5">
        <Button variant="outline" className={size} disabled={!email} asChild={!!email}>
          {email ? <a href={`mailto:${email}`}><Mail className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Mail</a> : <span><Mail className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Mail</span>}
        </Button>
        {wa ? (
          <Button variant="outline" className={size} asChild><a href={wa} target="_blank" rel="noopener noreferrer"><Phone className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />WhatsApp</a></Button>
        ) : phone ? (
          <Button variant="outline" className={size} asChild><a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Phone className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Llamar</a></Button>
        ) : web ? (
          <Button variant="outline" className={size} asChild><a href={web} target="_blank" rel="noopener noreferrer"><Globe2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Web</a></Button>
        ) : (
          <Button variant="outline" className={size} onClick={() => openEdit(provider)}><Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Completar</Button>
        )}
      </div>
    )
  }

  const pagination = { page: meta.page, limit: meta.limit, total: meta.total, totalPages: meta.lastPage, onPageChange: goToPage }
  const setScopeFilter = (value: ProviderScope | 'all') => setScope(value)

  return (
    <div className="space-y-6">
      <FadeIn direction="none">
        <PageHeader
          title="Proveedores"
          subtitle="Quién te vende cada repuesto, sus marcas y cómo contactarlos"
          backButton={false}
          actions={<Button onClick={() => { setEditing(null); setIsFormOpen(true) }}><Plus className="mr-2 h-4 w-4" /> Nuevo Proveedor</Button>}
        />
      </FadeIn>

      {!summaryFailed && <FadeIn delay={50}>
        <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summary === null ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
          ) : (
            <>
              <SummaryTile tone="dark" label="Proveedores" value={summary.total} hint={`${summary.uruguay} de Uruguay · ${summary.foreign} del exterior`} />
              <SummaryTile label="Países" value={summary.countries.length} hint={summary.countries.slice(0, 4).map((c) => `${c.country} ${c.providers}`).join(' · ')} />
              <SummaryTile tone="warn" label="Uruguayos sin RUT" value={summary.withoutRut} hint="Tocá para ver los datos incompletos" onClick={() => setScopeFilter('incomplete')} />
              <SummaryTile tone="warn" label="Sin mail ni teléfono" value={summary.withoutContact} hint="Tocá para ver los datos incompletos" onClick={() => setScopeFilter('incomplete')} />
            </>
          )}
        </section>
      </FadeIn>}

      <FadeIn delay={100}>
        <section aria-label="Buscar y filtrar" className="flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-xs lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <SearchInput placeholder="Buscar por nombre, RUT, país o marca..." value={searchTerm} onChange={setSearchTerm} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar proveedores">
            {SCOPES.map((s) => (
              <button
                key={s.value}
                type="button"
                aria-pressed={scope === s.value}
                onClick={() => setScopeFilter(s.value)}
                className={cn(
                  'h-9 rounded-full px-3.5 text-sm font-medium transition-colors',
                  scope === s.value ? 'bg-brand-navy text-white shadow-sm' : s.value === 'incomplete' ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {s.label}
              </button>
            ))}
            <ViewToggle view={view} onChange={changeView} className="ml-1" />
          </div>
        </section>
      </FadeIn>

      <FadeIn delay={150}>
        <p className="mb-3 text-sm text-muted-foreground">
          {isLoading ? 'Cargando proveedores…' : `${meta.total.toLocaleString('es-UY')} proveedores${debouncedSearch || scope !== 'all' ? ' con este filtro' : ''}`}
        </p>
        {view === 'grid' ? (
          <div className="space-y-4">
            {isLoading && providers.length === 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}
              </div>
            ) : providers.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-card py-16 text-center text-muted-foreground">
                <Building2 className="mx-auto mb-3 h-10 w-10 opacity-40" aria-hidden="true" />
                No se encontraron proveedores
              </div>
            ) : (
              <ul className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-3', isLoading && 'opacity-60')}>
                {providers.map((p) => (
                  <li key={p.id}>
                    <article className="flex h-full flex-col gap-3 rounded-2xl border bg-card p-4 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md">
                      <button type="button" onClick={() => setSelected(p)} className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Ver ficha de ${p.name}`}>
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-extrabold text-brand-blue">{initials(p.name)}</span>
                        <span className="min-w-0">
                          <span className="block font-bold leading-snug text-brand-navy">{p.name}</span>
                          <span className="block text-xs text-muted-foreground">{countryName(p.country)}{p.rut ? ` · RUT ${p.rut}` : ''}</span>
                        </span>
                      </button>
                      <BrandList brands={p.brands} />
                      <div className="mt-auto flex items-center justify-between border-t pt-3">
                        <span className="text-sm"><strong className="text-lg tabular-nums">{p.productCount ?? 0}</strong> productos</span>
                        <MissingBadge provider={p} />
                      </div>
                      <ContactButtons provider={p} compact />
                    </article>
                  </li>
                ))}
              </ul>
            )}
            {meta.total > 0 && <TablePagination {...pagination} isLoading={isLoading} />}
          </div>
        ) : (
          <div className="rounded-2xl border bg-card p-2 shadow-xs">
            <DataTable columns={columns} data={providers} isLoading={isLoading} onRowClick={setSelected} pagination={pagination} emptyMessage="No se encontraron proveedores" />
          </div>
        )}
      </FadeIn>

      {/* Provider card in the middle of the screen */}
      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-y-auto p-0 sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader className="gap-3 border-b px-6 py-5 pr-12 text-left">
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-base font-extrabold text-white">{initials(selected.name)}</span>
                  <div className="min-w-0">
                    <DialogTitle className="text-lg leading-snug text-brand-navy">{selected.name}</DialogTitle>
                    <DialogDescription>{countryName(selected.country)}{selected.rut ? ` · RUT ${selected.rut}` : ''}</DialogDescription>
                  </div>
                </div>
                <MissingBadge provider={selected} />
              </DialogHeader>
              <div className="space-y-5 px-6 py-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Productos</p><p className="text-xl font-extrabold tabular-nums">{selected.productCount ?? selectedProducts?.total ?? 0}</p></div>
                  <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Marcas</p><div className="mt-1"><BrandList brands={selected.brands} max={4} /></div></div>
                </div>

                <section className="space-y-2">
                  <h3 className="text-xs font-bold tracking-wide text-muted-foreground">CONTACTO</h3>
                  {(selected.contacts || []).filter((c) => c.email || c.phone || c.address || (c.name && c.name !== 'Sin contacto')).map((c, i) => (
                    <div key={i} className="space-y-1 rounded-xl border p-3 text-sm">
                      {c.name && <p className="font-semibold">{c.name}</p>}
                      {c.email && <p className="flex items-center gap-2 text-muted-foreground"><Mail className="h-3.5 w-3.5" aria-hidden="true" />{c.email}</p>}
                      {c.phone && <p className="flex items-center gap-2 text-muted-foreground"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{c.phone}</p>}
                      {c.address && <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{c.address}</p>}
                    </div>
                  ))}
                  {websiteUrl(selected.website) && (
                    <a href={websiteUrl(selected.website)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-blue hover:underline">
                      <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />{selected.website} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  <ContactButtons provider={selected} />
                </section>

                <section className="space-y-2">
                  <h3 className="text-xs font-bold tracking-wide text-muted-foreground">PRODUCTOS QUE PROVEE</h3>
                  {selectedProducts === null ? (
                    <Skeleton className="h-24 rounded-xl" />
                  ) : selectedProducts.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Todavía no tiene productos asociados.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedProducts.items.map((prod) => (
                        <li key={prod.id}>
                          <button type="button" onClick={() => router.push(`/dashboard/productos/${prod.id}`)} className="flex w-full items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2 text-left text-sm hover:bg-muted">
                            <span className="flex min-w-0 items-center gap-2"><Package className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{prod.name}</span></span>
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">{prod.code}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <div className="mt-auto flex flex-wrap gap-2 border-t px-6 py-4">
                <Button className="flex-1" onClick={() => router.push(`/dashboard/proveedores/${selected.id}`)}>Ver ficha completa</Button>
                <Button variant="outline" className="flex-1" onClick={() => openEdit(selected)}><Pencil className="mr-2 h-4 w-4" /> Editar</Button>
                <Button variant="outline" size="icon" className="text-red-600 hover:text-red-700" aria-label={`Eliminar ${selected.name}`} onClick={() => handleDelete(selected)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isFormOpen} onOpenChange={(open) => { setIsFormOpen(open); if (!open) setTimeout(() => setEditing(null), 300) }}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar Proveedor' : 'Nuevo Proveedor'}</DialogTitle>
            <DialogDescription>{editing ? 'Modifique los datos del proveedor y sus contactos.' : 'Complete la información para registrar un nuevo proveedor.'}</DialogDescription>
          </DialogHeader>
          <ProveedorForm initialData={editing} onSubmit={handleFormSubmit} onCancel={() => setIsFormOpen(false)} isLoading={isSaving} />
        </DialogContent>
      </Dialog>
    </div>
  )
}
