'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, FileDown, Landmark, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react'

import { BalanceChart } from '@/components/bancos/balance-chart'
import { accountColor, accountIcon, CategoryIcon } from '@/components/bancos/bank-style'
import { CategoryDialog } from '@/components/bancos/category-dialog'
import { DateRangeFilter, Period } from '@/components/bancos/date-range-filter'
import { MovementDialog, OPERATIONS, SELECT } from '@/components/bancos/movement-dialog'
import { PageHeader } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { showSnackbar } from '@/components/ui/snackbar'
import { useConfirm } from '@/hooks/use-confirm'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { BankCollection, BankMovement, BankMovementWithBalance, BankOverview, BankStatement, bankMoney, banksService, parseAmount, plainAmount } from '@/services/banks.service'
import { shortDate } from '@/services/collections.service'

const monthName = (iso: string) => new Date(`${iso.slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-UY', { month: 'long', year: 'numeric' }).toUpperCase()
const HEAD = 'px-3 py-2.5 text-left font-semibold whitespace-nowrap'
const CELL = 'px-3 py-2.5 whitespace-nowrap'

const NO_FILTERS = { search: '', category: 0, operation: '', direction: '' }

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Every word has to be somewhere in the movement: detail, category, voucher, client, invoice or amount */
const matches = (m: BankMovement, search: string) => {
  const content = plain([
    m.detail, m.category, m.concept, m.operation, m.voucher, plainAmount(m.amount), m.amount.toFixed(2).replace('.', ','),
    m.collection?.clientName, ...(m.collection?.invoices.map((i) => `factura ${i.label}`) ?? []),
  ].filter(Boolean).join(' '))
  return plain(search).split(/\s+/).every((word) => content.includes(word))
}

/** Who paid and which invoices. */
function CollectionDetail({ collection }: { collection: BankCollection }) {
  return (
    <>
      <p className="font-medium">
        {collection.clientName}
        {collection.clientKind === 'publico' && (
          <span className="ml-2 inline-block rounded bg-accent px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-brand-navy">Ente público</span>
        )}
      </p>
      <ul className="mt-0.5 text-xs text-muted-foreground tabular-nums">
        {collection.invoices.map((i) => (
          <li key={i.label} className="whitespace-nowrap">
            Factura {i.label} · {shortDate(i.issueDate)}{` · ${bankMoney(i.total, i.currency)}`}
          </li>
        ))}
      </ul>
    </>
  )
}

/** Statement of one account: balance, movements by month, and the forecast that comes from what is pending */
export function BankAccountView({ id }: { id: number }) {
  const { confirm } = useConfirm()
  const [data, setData] = useState<BankStatement | null>(null)
  const [overview, setOverview] = useState<BankOverview | null>(null)
  const [failed, setFailed] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [dialog, setDialog] = useState<{ status: BankMovement['status']; movement: BankMovement | null } | null>(null)
  const [opening, setOpening] = useState<{ balance: string; date: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [filters, setFilters] = useState(NO_FILTERS)
  const [period, setPeriod] = useState<Period | null>(null)
  const [downloading, setDownloading] = useState(false)

  const load = useCallback(async () => {
    try {
      const [statement, lists] = await Promise.all([banksService.statement(id), banksService.overview()])
      setData(statement)
      setOverview(lists)
      setFailed(false)
    } catch (error) {
      setFailed(true)
      handleActionError(error, 'Error al cargar la cuenta')
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  if (!data || !overview) return failed ? <Button variant="outline" onClick={load}>Reintentar</Button> : <Skeleton className="h-96 w-full" />

  const { account } = data
  const usd = account.currency === 'USD'
  const company = account.kind === 'empresa'
  const columns = usd ? 12 : 11

  const filtering = !!(filters.search.trim() || filters.category || filters.operation || filters.direction)
  const categoryName = overview.categories.find((c) => c.id === filters.category)?.name
  const visible = (m: BankMovement) => {
    const date = (m.date ?? m.dueDate)!
    return (
      (!period || (date >= period.from && date <= period.to)) &&
      (!filters.category || m.category === categoryName) &&
      (!filters.operation || m.operation === filters.operation) &&
      (!filters.direction || m.direction === filters.direction) &&
      matches(m, filters.search.trim())
    )
  }
  const movements = data.movements.filter(visible)
  const pending = data.pending.filter(visible)
  const total = (direction: BankMovement['direction']) => movements.reduce((sum, m) => sum + (m.direction === direction ? m.amount : 0), 0)
  // With only dates chosen the period starts with the balance the account had until then
  const previous = period ? data.movements.filter((m) => m.date! < period.from).at(-1)?.balance ?? account.openingBalance : 0
  const operations = [...new Set([...OPERATIONS, ...data.movements.flatMap((m) => m.operation ?? [])])]

  const download = async () => {
    setDownloading(true)
    try {
      await banksService.downloadStatement(account, period)
    } catch (error) {
      handleActionError(error, 'No se pudo descargar el resumen')
    } finally {
      setDownloading(false)
    }
  }

  const remove = async (m: BankMovement) => {
    const ok = await confirm({ title: 'Eliminar movimiento', message: `¿Eliminar "${m.detail || m.concept}" por ${bankMoney(m.amount, account.currency)}? ${m.shares.length ? 'También se borra de las cuentas personales donde aparece. ' : ''}El saldo se recalcula y no se puede deshacer.`, confirmText: 'Eliminar', cancelText: 'Cancelar', variant: 'destructive' })
    if (!ok) return
    try {
      await banksService.removeMovement(m.id)
      load()
    } catch (error) {
      handleActionError(error, 'No se pudo eliminar')
    }
  }

  const saveOpening = async () => {
    if (!opening?.date) return
    setSaving(true)
    try {
      await banksService.updateAccount(account.id, { openingBalance: parseAmount(opening.balance), openingDate: opening.date })
      showSnackbar('Saldo inicial guardado', 'success')
      setOpening(null)
      load()
    } catch (error) {
      handleActionError(error, 'No se pudo guardar el saldo inicial')
    } finally {
      setSaving(false)
    }
  }

  const row = (m: BankMovementWithBalance) => (
    <tr key={m.id} className="border-b last:border-0 hover:bg-muted/40">
      <td className={cn(CELL, 'tabular-nums')}>{shortDate(m.date ?? m.dueDate)}</td>
      <td className={CELL}>{m.operation}</td>
      <td className={CELL}><span className="flex items-center gap-2"><CategoryIcon name={m.category} className="size-8 rounded-lg" /><span><span className="block font-medium">{m.concept}</span><span className="block text-xs text-muted-foreground">{m.category}</span></span></span></td>
      {m.collection ? <td className="min-w-64 px-3 py-2.5"><CollectionDetail collection={m.collection} /></td> : (
        <td className={cn(CELL, 'max-w-64 truncate')} title={m.detail ?? undefined}>{m.detail}</td>
      )}
      <td className={CELL}>{m.voucher}</td>
      <td className={cn(CELL, 'tabular-nums')}>{m.dueDate && shortDate(m.dueDate)}</td>
      {usd && <td className={cn(CELL, 'text-right tabular-nums')}>{m.amountUyu && plainAmount(m.amountUyu)}</td>}
      <td className={cn(CELL, 'text-right tabular-nums')}>{m.exchangeRate?.toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</td>
      <td className={cn(CELL, 'text-right tabular-nums text-red-700')}>{m.direction === 'salida' && plainAmount(m.amount)}</td>
      <td className={cn(CELL, 'text-right tabular-nums text-emerald-700')}>{m.direction === 'entrada' && plainAmount(m.amount)}</td>
      <td className={cn(CELL, 'text-right font-bold tabular-nums', m.balance < 0 && 'text-red-700')}>{plainAmount(m.balance)}</td>
      <td className="px-2 whitespace-nowrap">
        {m.parentId ? (
          <span className="text-xs text-muted-foreground" title="Se cambia desde la cuenta de NC GROUP">De NC GROUP</span>
        ) : (
          <>
            <Button size="icon" variant="ghost" className="size-8" aria-label="Editar" onClick={() => setDialog({ status: m.status, movement: m })}><Pencil /></Button>
            {m.collectionId ? (
              <span className="text-xs text-muted-foreground" title="Se cambia o se elimina desde Cobranzas">De Cobranzas</span>
            ) : (
              <Button size="icon" variant="ghost" className="size-8" aria-label="Eliminar" onClick={() => remove(m)}><Trash2 /></Button>
            )}
          </>
        )}
      </td>
    </tr>
  )

  const color = accountColor(account)
  const AccountIcon = accountIcon(account)
  const forecast = [
    { label: 'Previsiones a pagar', value: data.toPay },
    { label: 'Previsiones a cobrar', value: data.toCollect },
    { label: 'Saldo proyectado', value: data.projected },
  ]
  // The dates apply to the chart too; the other filters would leave gaps in the balance
  const inPeriod = data.movements.filter((m) => !period || (m.date! >= period.from && m.date! <= period.to))
  const points = [
    { date: shortDate(period?.from ?? account.openingDate), label: period ? 'Saldo anterior' : 'Saldo inicial', balance: period ? previous : account.openingBalance },
    ...inPeriod.map((m) => ({ date: shortDate(m.date), label: m.detail || m.concept, balance: m.balance })),
  ]
  const moved = (direction: string) => inPeriod.filter((m) => m.direction === direction).reduce((sum, m) => sum + m.amount, 0)
  const flows = [
    { label: 'Entró', value: moved('entrada'), icon: ArrowDownLeft, text: 'text-emerald-700', bar: 'bg-emerald-600' },
    { label: 'Salió', value: moved('salida'), icon: ArrowUpRight, text: 'text-red-700', bar: 'bg-red-600' },
  ]
  const highest = Math.max(...flows.map((f) => f.value))
  const net = flows[0].value - flows[1].value

  return (
    <div className="space-y-5">
      <PageHeader
        title={account.name}
        subtitle={usd ? 'Cuenta en dólares' : 'Cuenta en pesos'}
        icon={Landmark}
        className="mb-5"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={download} disabled={downloading}>{downloading ? <Loader2 className="animate-spin" /> : <FileDown />}Bajar PDF</Button>
            <Button variant="outline" onClick={() => setCategoryOpen(true)}><Plus />Agregar rubro</Button>
            {company && <Button variant="outline" onClick={() => setDialog({ status: 'pendiente', movement: null })}><Plus />Pendiente</Button>}
            <Button onClick={() => setDialog({ status: 'realizado', movement: null })}><Plus />Movimiento</Button>
          </div>
        }
      />
      <div className="relative overflow-hidden rounded-2xl p-5 text-white shadow-md md:p-6" style={{ backgroundColor: color }}>
        <span aria-hidden className="absolute -top-16 -right-10 size-52 rounded-full bg-white/10" />
        <span aria-hidden className="absolute right-24 -bottom-24 size-48 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="flex items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-white/20"><AccountIcon className="size-7" /></span>
            <div>
              <p className="text-sm text-white/85">Saldo actual</p>
              <p className="text-3xl font-extrabold tabular-nums md:text-4xl">{bankMoney(data.balance, account.currency)}</p>
              {data.balance < 0 && <p className="mt-1 inline-block rounded-full bg-white px-2 py-0.5 text-xs font-bold text-red-700">Saldo en negativo</p>}
            </div>
          </div>
          {company && (
            <dl className="flex flex-wrap gap-2">
              {forecast.map((f) => (
                <div key={f.label} className="rounded-xl bg-white/15 px-3.5 py-2">
                  <dt className="text-xs text-white/90">{f.label}</dt>
                  <dd className="text-lg font-bold tabular-nums">{bankMoney(f.value, account.currency)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="gap-0 py-0 shadow-sm lg:col-span-2">
          <CardContent className="p-4 md:p-5">
            <h2 className="mb-2 font-bold">Cómo se movió el saldo</h2>
            <BalanceChart points={points} color={color} currency={account.currency} />
          </CardContent>
        </Card>
        <Card className="gap-0 py-0 shadow-sm">
          <CardContent className="space-y-5 p-4 md:p-5">
            <h2 className="font-bold">Entró y salió</h2>
            {flows.map((f) => (
              <div key={f.label}>
                <p className={cn('flex items-center justify-between gap-2', f.text)}>
                  <span className="flex items-center gap-1.5 text-sm font-medium"><f.icon className="size-4" />{f.label}</span>
                  <strong className="text-lg tabular-nums">{bankMoney(f.value, account.currency)}</strong>
                </p>
                <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-muted">
                  <div className={cn('h-full rounded-full', f.bar)} style={{ width: `${highest ? (f.value / highest) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
            <p className="border-t pt-3 text-sm text-muted-foreground">
              {net === 0 ? 'Entró lo mismo que salió.' : <>{net > 0 ? 'Entró más de lo que salió: ' : 'Salió más de lo que entró: '}<strong className={cn('tabular-nums', net > 0 ? 'text-emerald-700' : 'text-red-700')}>{bankMoney(Math.abs(net), account.currency)}</strong></>}
            </p>
          </CardContent>
        </Card>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Buscar movimientos" className="pl-9" placeholder="Buscar por detalle, cliente, factura, comprobante o importe" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
          </div>
          <DateRangeFilter value={period} onChange={setPeriod} />
          <select aria-label="Filtrar por rubro" className={cn(SELECT, 'w-auto')} value={filters.category} onChange={(e) => setFilters({ ...filters, category: Number(e.target.value) })}>
            <option value={0}>Todos los rubros</option>
            {overview.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label="Filtrar por operación" className={cn(SELECT, 'w-auto')} value={filters.operation} onChange={(e) => setFilters({ ...filters, operation: e.target.value })}>
            <option value="">Todas las operaciones</option>
            {operations.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <select aria-label="Filtrar por debe o haber" className={cn(SELECT, 'w-auto')} value={filters.direction} onChange={(e) => setFilters({ ...filters, direction: e.target.value })}>
            <option value="">Debe y haber</option>
            <option value="salida">Debe (sale)</option>
            <option value="entrada">Haber (entra)</option>
          </select>
          {(filtering || period) && <Button variant="ghost" onClick={() => { setFilters(NO_FILTERS); setPeriod(null) }}><X />Limpiar</Button>}
        </div>
        {(filtering || period) && (
          <p className="text-sm text-muted-foreground">
            {movements.length} {movements.length === 1 ? 'movimiento' : 'movimientos'} · Debe <strong className="text-red-700 tabular-nums">{bankMoney(total('salida'), account.currency)}</strong> · Haber <strong className="text-emerald-700 tabular-nums">{bankMoney(total('entrada'), account.currency)}</strong>
            {filtering && ' · El PDF trae todos los movimientos de las fechas elegidas, sin los otros filtros.'}
          </p>
        )}
      </div>
      <Card className="gap-0 overflow-hidden py-0 shadow-sm">
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                {['Fecha', 'Operación', 'Rubro y concepto', 'Detalle', 'Comprob.', 'Vto.'].map((h) => <th key={h} className={HEAD}>{h}</th>)}
                {[...(usd ? ['Valor en $'] : []), 'T.C.', 'Debe', 'Haber', 'Saldo'].map((h) => <th key={h} className={cn(HEAD, 'text-right')}>{h}</th>)}
                <th className={HEAD}><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {period && !filtering && (
                <tr className="border-b">
                  <td className={cn(CELL, 'tabular-nums')}>{shortDate(period.from)}</td>
                  <td className={CELL} colSpan={columns - 3}>Saldo anterior</td>
                  <td className={cn(CELL, 'text-right font-bold tabular-nums', previous < 0 && 'text-red-700')}>{plainAmount(previous)}</td>
                  <td />
                </tr>
              )}
              {!period && !filtering && <tr className="border-b">
                <td className={cn(CELL, 'tabular-nums')}>{shortDate(account.openingDate)}</td>
                <td className={CELL} colSpan={columns - 3}>Saldo inicial</td>
                <td className={cn(CELL, 'text-right font-bold tabular-nums', account.openingBalance < 0 && 'text-red-700')}>{plainAmount(account.openingBalance)}</td>
                <td className="px-2">
                  <Button size="icon" variant="ghost" className="size-8" aria-label="Editar saldo inicial" onClick={() => setOpening({ balance: String(account.openingBalance).replace('.', ','), date: account.openingDate })}><Pencil /></Button>
                </td>
              </tr>}
              {movements.map((m, i) => (
                <Fragment key={m.id}>
                  {m.date!.slice(0, 7) !== movements[i - 1]?.date!.slice(0, 7) && (
                    <tr className="bg-accent"><td colSpan={columns} className="px-3 py-2 font-bold text-brand-navy">{monthName(m.date!)}</td></tr>
                  )}
                  {row(m)}
                </Fragment>
              ))}
              {!movements.length && <tr><td colSpan={columns} className="px-3 py-8 text-center text-muted-foreground">{filtering || period ? 'No hay movimientos con esa búsqueda.' : 'Todavía no hay movimientos en esta cuenta.'}</td></tr>}
              {pending.length > 0 && (
                <tr className="bg-brand-navy text-white"><td colSpan={columns} className="px-3 py-2 font-bold">PREVISIONES <span className="font-normal">(todavía no se movieron, salen de los pendientes)</span></td></tr>
              )}
              {pending.map(row)}
            </tbody>
          </table>
        </div>
      </Card>
      <CategoryDialog open={categoryOpen} categories={overview.categories} onOpenChange={setCategoryOpen} onSaved={(categories) => setOverview({ ...overview, categories })} />
      <MovementDialog open={!!dialog} status={dialog?.status ?? 'realizado'} movement={dialog?.movement ?? null} accounts={overview.accounts} categories={overview.categories} accountId={account.id} onOpenChange={(open) => !open && setDialog(null)} onSaved={load} />
      <Dialog open={!!opening} onOpenChange={(open) => !open && setOpening(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Saldo inicial</DialogTitle>
            <DialogDescription>Todos los saldos de la cuenta se calculan a partir de este.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="saldo-inicial">Saldo en {usd ? 'dólares' : 'pesos'}</Label>
              <Input id="saldo-inicial" value={opening?.balance ?? ''} onChange={(e) => setOpening((o) => o && { ...o, balance: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fecha-inicial">Desde</Label>
              <Input id="fecha-inicial" type="date" value={opening?.date ?? ''} onChange={(e) => setOpening((o) => o && { ...o, date: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpening(null)}>Cancelar</Button>
            <Button onClick={saveOpening} disabled={saving}>{saving && <Loader2 className="animate-spin" />}Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
