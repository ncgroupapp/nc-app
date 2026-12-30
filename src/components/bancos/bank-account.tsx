'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { Landmark, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'

import { CategoryDialog } from '@/components/bancos/category-dialog'
import { MovementDialog } from '@/components/bancos/movement-dialog'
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
      <td className={CELL}>{m.category}: {m.concept}</td>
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

  const metrics = [
    { label: 'Saldo actual', value: data.balance, tone: data.balance < 0 ? 'text-red-700' : 'text-brand-navy' },
    ...(company
      ? [
          { label: 'Previsiones a pagar', value: data.toPay, tone: 'text-red-700' },
          { label: 'Previsiones a cobrar', value: data.toCollect, tone: 'text-emerald-700' },
          { label: 'Saldo proyectado', value: data.projected, tone: data.projected < 0 ? 'text-red-700' : 'text-brand-blue' },
        ]
      : []),
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title={account.name}
        subtitle={usd ? 'Cuenta en dólares' : 'Cuenta en pesos'}
        icon={Landmark}
        className="mb-0"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setCategoryOpen(true)}><Plus />Agregar rubro</Button>
            {company && <Button variant="outline" onClick={() => setDialog({ status: 'pendiente', movement: null })}><Plus />Pendiente</Button>}
            <Button onClick={() => setDialog({ status: 'realizado', movement: null })}><Plus />Movimiento</Button>
          </div>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((m) => (
          <Card key={m.label} className="gap-0 py-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">{m.label}</p>
              <p className={cn('text-2xl font-extrabold tabular-nums', m.tone)}>{bankMoney(m.value, account.currency)}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="gap-0 overflow-hidden py-0 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                {['Fecha', 'Operación', 'Rubro y concepto', 'Detalle', 'Comprob.', 'Vto.'].map((h) => <th key={h} className={HEAD}>{h}</th>)}
                {[...(usd ? ['Valor en $'] : []), 'T.C.', 'Debe', 'Haber', 'Saldo'].map((h) => <th key={h} className={cn(HEAD, 'text-right')}>{h}</th>)}
                <th className={HEAD}><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <td className={cn(CELL, 'tabular-nums')}>{shortDate(account.openingDate)}</td>
                <td className={CELL} colSpan={columns - 3}>Saldo inicial</td>
                <td className={cn(CELL, 'text-right font-bold tabular-nums', account.openingBalance < 0 && 'text-red-700')}>{plainAmount(account.openingBalance)}</td>
                <td className="px-2">
                  <Button size="icon" variant="ghost" className="size-8" aria-label="Editar saldo inicial" onClick={() => setOpening({ balance: String(account.openingBalance).replace('.', ','), date: account.openingDate })}><Pencil /></Button>
                </td>
              </tr>
              {data.movements.map((m, i) => (
                <Fragment key={m.id}>
                  {m.date!.slice(0, 7) !== data.movements[i - 1]?.date!.slice(0, 7) && (
                    <tr className="bg-accent"><td colSpan={columns} className="px-3 py-2 font-bold text-brand-navy">{monthName(m.date!)}</td></tr>
                  )}
                  {row(m)}
                </Fragment>
              ))}
              {!data.movements.length && <tr><td colSpan={columns} className="px-3 py-8 text-center text-muted-foreground">Todavía no hay movimientos en esta cuenta.</td></tr>}
              {data.pending.length > 0 && (
                <tr className="bg-brand-navy text-white"><td colSpan={columns} className="px-3 py-2 font-bold">PREVISIONES <span className="font-normal">(todavía no se movieron, salen de los pendientes)</span></td></tr>
              )}
              {data.pending.map(row)}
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
