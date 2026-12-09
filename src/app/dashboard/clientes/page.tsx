'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { FileText, ImagePlus, Mail, MapPin, Pencil, Phone, Plus, Trash2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable, DataTableColumn } from '@/components/ui/data-table'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { showSnackbar } from '@/components/ui/snackbar'

import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { SearchInput } from '@/components/common/search-input'
import { ClientForm } from '@/components/clientes/client-form'
import { ClientLogo } from '@/components/clientes/client-logo'
import type { LogoChange } from '@/components/clientes/client-logo-field'
import { ImportLogosDialog } from '@/components/clientes/import-logos-dialog'

import { useConfirm } from '@/hooks/use-confirm'
import { useDebounce } from '@/hooks/use-debounce'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { ClientStats, ClientsSummary, clientesService } from '@/services/clientes.service'
import { PaginationMeta } from '@/types/api'
import { Cliente, CreateClienteForm } from '@/types/cliente'

const PAGE_SIZE = 15

const money = (currency: string, total: number) =>
  `${currency === 'USD' ? 'US$' : '$'} ${Math.round(total).toLocaleString('es-UY')}`

const firstEmail = (c: Cliente) => c.email || c.contacts?.find((x) => x.email?.trim())?.email || ''
const firstPhone = (c: Cliente) => c.phone || c.contacts?.find((x) => x.phone?.trim())?.phone || ''
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-UY', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

function SummaryTile({ label, value, hint, tone = 'plain' }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'dark' | 'warn' | 'plain' }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-2xl p-4 shadow-xs',
        tone === 'dark' && 'bg-[linear-gradient(120deg,var(--brand-navy)_55%,var(--brand-blue))] text-white',
        tone === 'warn' && 'border border-amber-200 bg-amber-50',
        tone === 'plain' && 'border bg-card',
      )}
    >
      <span className={cn('text-sm', tone === 'dark' ? 'text-white/75' : tone === 'warn' ? 'text-amber-800' : 'text-muted-foreground')}>{label}</span>
      <span className={cn('text-2xl font-extrabold tabular-nums', tone === 'warn' && 'text-amber-900')}>{value}</span>
      {hint && <span className={cn('text-xs', tone === 'dark' ? 'text-white/75' : tone === 'warn' ? 'text-amber-800' : 'text-muted-foreground')}>{hint}</span>}
    </div>
  )
}

function BilledCell({ stats }: { stats?: ClientStats }) {
  const billed = stats?.billed ?? []
  if (!billed.length) return <span className="text-sm text-muted-foreground">—</span>
  return (
    <div className="space-y-0.5 text-right">
      {billed.map((b) => (
        <p key={b.currency} className="text-sm font-bold tabular-nums">{money(b.currency, b.total)}</p>
      ))}
    </div>
  )
}

export default function ClientesPage() {
  return (
    <Suspense fallback={null}>
      <ClientesPageContent />
    </Suspense>
  )
}

function ClientesPageContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { confirm } = useConfirm()

  // Page and search live in the URL, so coming back from a client returns to the same page
  const initialPage = Math.max(1, Number(searchParams.get('page')) || 1)
  const initialSearch = searchParams.get('q') ?? ''

  const [clients, setClients] = useState<Cliente[]>([])
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: initialPage, lastPage: 1, limit: PAGE_SIZE })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<ClientsSummary | null>(null)
  const [summaryFailed, setSummaryFailed] = useState(false)
  const [searchTerm, setSearchTerm] = useState(initialSearch)
  const debouncedSearch = useDebounce(searchTerm, 300)
  const [selected, setSelected] = useState<Cliente | null>(null)
  const [editing, setEditing] = useState<Cliente | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [importingLogos, setImportingLogos] = useState(false)

  const currentPage = useRef(initialPage)
  const lastSearch = useRef(initialSearch)

  const statsById = new Map((summary?.perClient ?? []).map((s) => [String(s.clientId), s]))

  const syncUrl = (page: number, search: string) => {
    const params = new URLSearchParams()
    if (page > 1) params.set('page', String(page))
    if (search) params.set('q', search)
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  const load = useCallback(async (page: number, search: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await clientesService.getAll({ page, limit: PAGE_SIZE, search: search || undefined })
      setClients(response.data)
      setMeta(response.meta)
    } catch (err) {
      setError('Error al cargar los clientes')
      handleActionError(err, 'Error al cargar los clientes')
    } finally {
      setIsLoading(false)
    }
  }, [])

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await clientesService.getSummary())
      setSummaryFailed(false)
    } catch (err) {
      console.error('Error loading clients summary:', err)
      setSummaryFailed(true)
    }
  }, [])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  // A real change of search goes back to page 1 (comparing values keeps the page when React runs this twice in development)
  useEffect(() => {
    if (debouncedSearch !== lastSearch.current) {
      lastSearch.current = debouncedSearch
      currentPage.current = 1
      syncUrl(1, debouncedSearch)
    }
    load(currentPage.current, debouncedSearch)
    // syncUrl only writes the URL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, load])

  const goToPage = (page: number) => {
    currentPage.current = page
    syncUrl(page, debouncedSearch)
    load(page, debouncedSearch)
  }

  const refresh = () => {
    load(currentPage.current, debouncedSearch)
    loadSummary()
  }

  const handleFormSubmit = async (data: CreateClienteForm, logo: LogoChange) => {
    try {
      setIsSaving(true)
      let clientId = editing?.id
      if (editing) {
        await clientesService.update(editing.id, {
          ...data,
          contacts: data.contacts?.map((c) => ({ name: c.name ?? '', email: c.email, phone: c.phone, address: c.address })),
        })
      } else {
        clientId = (await clientesService.create(data)).data.id
      }
      if (logo && clientId) {
        try {
          if (logo.action === 'upload') await clientesService.uploadLogo(clientId, logo.logo)
          else await clientesService.removeLogo(clientId)
        } catch (err) {
          console.error('Error saving client logo:', err)
          showSnackbar('El cliente se guardó, pero no se pudo guardar el logo', 'error')
        }
      }
      showSnackbar(editing ? 'Cliente actualizado correctamente' : 'Cliente creado correctamente', 'success')
      setIsFormOpen(false)
      setEditing(null)
      refresh()
    } catch (err) {
      handleActionError(err, 'Error al guardar el cliente')
    } finally {
      setIsSaving(false)
    }
  }

  const openEdit = (client: Cliente) => {
    setSelected(null)
    setEditing(client)
    setIsFormOpen(true)
  }

  const handleDelete = async (client: Cliente) => {
    if (!(await confirm({ title: 'Eliminar Cliente', message: `¿Está seguro que desea eliminar a ${client.name}?`, variant: 'destructive' }))) return
    try {
      await clientesService.delete(client.id)
      showSnackbar('Cliente eliminado correctamente', 'success')
      setSelected(null)
      refresh()
    } catch (err) {
      handleActionError(err, 'Error al eliminar el cliente')
    }
  }

  const columns: DataTableColumn<Cliente>[] = [
    {
      key: 'name',
      header: 'Cliente',
      className: 'min-w-[260px] whitespace-normal',
      render: (c) => (
        <div className="flex items-center gap-3">
          <ClientLogo client={c} className="size-10 rounded-xl" />
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-brand-navy">{c.name}</p>
            <p className="text-xs text-muted-foreground">{c.identifier ? `RUT ${c.identifier}` : 'Sin RUT'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'licitations',
      header: 'Licitaciones',
      className: 'w-[150px]',
      render: (c) => {
        const s = statsById.get(String(c.id))
        if (!s?.licitations) return <span className="text-sm text-muted-foreground">—</span>
        return (
          <div className="space-y-1">
            <p className="font-bold tabular-nums">{s.licitations}</p>
            <div className="flex flex-wrap gap-1">
              {s.awarded > 0 && <Badge variant="outline" className="rounded-full border-emerald-200 bg-emerald-50 text-[11px] text-emerald-700">{plural(s.awarded, 'ganada', 'ganadas')}</Badge>}
              {s.pending > 0 && <Badge variant="outline" className="rounded-full border-amber-200 bg-amber-50 text-[11px] text-amber-800">{plural(s.pending, 'pendiente', 'pendientes')}</Badge>}
            </div>
          </div>
        )
      },
    },
    { key: 'billed', header: 'Facturado 12 meses', className: 'w-[160px] text-right', render: (c) => <BilledCell stats={statsById.get(String(c.id))} /> },
    { key: 'last', header: 'Última licitación', className: 'w-[140px]', render: (c) => <span className="text-sm text-muted-foreground">{formatDate(statsById.get(String(c.id))?.lastLicitation ?? null)}</span> },
    { key: 'contact', header: 'Contacto', className: 'min-w-[180px] max-w-[240px]', render: (c) => <div className="max-w-[230px] truncate text-sm text-muted-foreground">{firstEmail(c) || firstPhone(c) || '—'}</div> },
  ]

  const usd = summary?.billedLast12Months.find((b) => b.currency === 'USD')
  const uyu = summary?.billedLast12Months.find((b) => b.currency !== 'USD')
  const selectedStats = selected ? statsById.get(String(selected.id)) : undefined

  return (
    <div className="space-y-6">
      <FadeIn direction="none">
        <PageHeader
          title="Clientes"
          subtitle="Organismos y empresas a los que les cotizás y facturás"
          backButton={false}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setImportingLogos(true)}><ImagePlus className="mr-2 h-4 w-4" /> Importar logos</Button>
              <Button onClick={() => { setEditing(null); setIsFormOpen(true) }}><Plus className="mr-2 h-4 w-4" /> Nuevo Cliente</Button>
            </div>
          }
        />
      </FadeIn>
      <ImportLogosDialog open={importingLogos} onOpenChange={setImportingLogos} onDone={refresh} />

      {!summaryFailed && <FadeIn delay={50}>
        <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summary === null ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
          ) : (
            <>
              <SummaryTile tone="dark" label="Clientes" value={summary.clients} hint={`${summary.clientsWithLicitations} con licitaciones cargadas`} />
              <SummaryTile
                label="Facturado últimos 12 meses"
                value={usd ? money('USD', usd.total) : uyu ? money(uyu.currency, uyu.total) : '—'}
                hint={usd && uyu ? `+ ${money(uyu.currency, uyu.total)} en pesos` : `${summary.billedLast12Months.reduce((n, b) => n + b.documents, 0)} documentos`}
              />
              <SummaryTile label="Licitaciones" value={summary.licitations} hint={`${summary.quoted} cotizadas · ${summary.pending} pendientes · ${summary.awarded} ganadas`} />
              <SummaryTile tone="warn" label="Cotizadas sin resultado" value={summary.quoted} hint="Cargá si se ganaron o no para ver tu tasa de éxito" />
            </>
          )}
        </section>
      </FadeIn>}

      <FadeIn delay={100}>
        <section aria-label="Buscar" className="rounded-2xl border bg-card p-3 shadow-xs">
          <SearchInput placeholder="Buscar por nombre, RUT o email..." value={searchTerm} onChange={setSearchTerm} />
        </section>
      </FadeIn>

      <FadeIn delay={150}>
        <p className="mb-3 text-sm text-muted-foreground">
          {isLoading ? 'Cargando clientes…' : `${meta.total.toLocaleString('es-UY')} clientes${debouncedSearch ? ' con esta búsqueda' : ''}`}
        </p>
        <div className="rounded-2xl border bg-card p-2 shadow-xs">
          <DataTable
            columns={columns}
            data={clients}
            isLoading={isLoading}
            onRowClick={setSelected}
            pagination={{ page: meta.page, limit: meta.limit, total: meta.total, totalPages: meta.lastPage, onPageChange: goToPage }}
            emptyMessage={error ?? 'No se encontraron clientes'}
          />
        </div>
      </FadeIn>

      {/* Client card in the middle of the screen */}
      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-y-auto p-0 sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader className="gap-3 border-b px-6 py-5 pr-12 text-left">
                <div className="flex items-center gap-3">
                  <ClientLogo client={selected} className="size-12 rounded-xl" />
                  <div className="min-w-0">
                    <DialogTitle className="text-lg leading-snug text-brand-navy">{selected.name}</DialogTitle>
                    <DialogDescription>{selected.identifier ? `RUT ${selected.identifier}` : 'Sin RUT'}</DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-5 px-6 py-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Licitaciones</p>
                    <p className="text-xl font-extrabold tabular-nums">{selectedStats?.licitations ?? 0}</p>
                    <p className="text-xs text-muted-foreground">{plural(selectedStats?.awarded ?? 0, 'ganada', 'ganadas')} · {plural(selectedStats?.pending ?? 0, 'pendiente', 'pendientes')}</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Facturado 12 meses</p>
                    {selectedStats?.billed.length ? (
                      selectedStats.billed.map((b) => <p key={b.currency} className="text-lg font-extrabold tabular-nums">{money(b.currency, b.total)}</p>)
                    ) : (
                      <p className="text-xl font-extrabold">—</p>
                    )}
                    <p className="text-xs text-muted-foreground">{plural(selectedStats?.billed.reduce((n, b) => n + b.documents, 0) ?? 0, 'documento', 'documentos')}</p>
                  </div>
                </div>
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-4 w-4" aria-hidden="true" /> Última licitación: <strong className="text-foreground">{formatDate(selectedStats?.lastLicitation ?? null)}</strong>
                </p>

                <section className="space-y-2">
                  <h3 className="text-xs font-bold tracking-wide text-muted-foreground">CONTACTO</h3>
                  {(selected.email || selected.phone || selected.address) && (
                    <div className="space-y-1 rounded-xl border p-3 text-sm">
                      {selected.email && <p className="flex items-center gap-2 text-muted-foreground"><Mail className="h-3.5 w-3.5" aria-hidden="true" />{selected.email}</p>}
                      {selected.phone && <p className="flex items-center gap-2 text-muted-foreground"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{selected.phone}</p>}
                      {selected.address && <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{selected.address}</p>}
                    </div>
                  )}
                  {(selected.contacts || []).filter((c) => c.email || c.phone || c.address || c.name).map((c, i) => (
                    <div key={i} className="space-y-1 rounded-xl border p-3 text-sm">
                      {c.name && <p className="font-semibold">{c.name}</p>}
                      {c.email && <p className="flex items-center gap-2 text-muted-foreground"><Mail className="h-3.5 w-3.5" aria-hidden="true" />{c.email}</p>}
                      {c.phone && <p className="flex items-center gap-2 text-muted-foreground"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{c.phone}</p>}
                      {c.address && <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{c.address}</p>}
                    </div>
                  ))}
                  {!firstEmail(selected) && !firstPhone(selected) && !selected.address && !selected.contacts?.length && (
                    <p className="text-sm text-muted-foreground">Sin datos de contacto cargados.</p>
                  )}
                  {firstEmail(selected) && (
                    <Button variant="outline" className="w-full" asChild>
                      <a href={`mailto:${firstEmail(selected)}`}><Mail className="mr-2 h-4 w-4" aria-hidden="true" />Escribir mail</a>
                    </Button>
                  )}
                </section>
              </div>
              <div className="mt-auto flex flex-wrap gap-2 border-t px-6 py-4">
                <Button className="flex-1" onClick={() => router.push(`/dashboard/clientes/${selected.id}`)}>Ver ficha completa</Button>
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
            <DialogTitle>{editing ? 'Editar Cliente' : 'Nuevo Cliente'}</DialogTitle>
            <DialogDescription>{editing ? 'Modifique los datos del cliente.' : 'Complete la información para registrar un nuevo cliente.'}</DialogDescription>
          </DialogHeader>
          <ClientForm initialData={editing} onSubmit={handleFormSubmit} onCancel={() => setIsFormOpen(false)} isLoading={isSaving} />
        </DialogContent>
      </Dialog>
    </div>
  )
}
