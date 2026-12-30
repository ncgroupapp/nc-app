'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Landmark, Pencil, Plus, Table2, Trash2 } from 'lucide-react'

import { CategoryDialog } from '@/components/bancos/category-dialog'
import { MovementDialog } from '@/components/bancos/movement-dialog'
import { PageHeader } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { showSnackbar } from '@/components/ui/snackbar'
import { useConfirm } from '@/hooks/use-confirm'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { BankMovement, BankOverview, bankMoney, banksService, today } from '@/services/banks.service'
import { shortDate } from '@/services/collections.service'

/** Accounts (without balances) and what is pending in the two company accounts */
export function BanksHome() {
  const { confirm } = useConfirm()
  const [data, setData] = useState<BankOverview | null>(null)
  const [failed, setFailed] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [dialog, setDialog] = useState<{ status: BankMovement['status']; movement: BankMovement | null } | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await banksService.overview())
      setFailed(false)
    } catch (error) {
      setFailed(true)
      handleActionError(error, 'Error al cargar Bancos')
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const settle = async (m: BankMovement, currency: string) => {
    const verb = m.direction === 'salida' ? 'Pagado' : 'Cobrado'
    const ok = await confirm({
      title: `Marcar como ${verb.toLowerCase()}`,
      message: `${m.detail || m.concept}: ${bankMoney(m.amount, currency)}. Pasa a los movimientos de la cuenta con fecha de hoy.`,
      confirmText: verb,
      cancelText: 'Cancelar',
    })
    if (!ok) return
    try {
      await banksService.settle(m.id, today())
      showSnackbar(`${verb}: ya está en los movimientos de la cuenta`, 'success')
      load()
    } catch (error) {
      handleActionError(error, 'No se pudo marcar')
    }
  }

  const remove = async (m: BankMovement) => {
    const ok = await confirm({ title: 'Eliminar pendiente', message: `¿Eliminar "${m.detail || m.concept}"? No se puede deshacer.`, confirmText: 'Eliminar', cancelText: 'Cancelar', variant: 'destructive' })
    if (!ok) return
    try {
      await banksService.removeMovement(m.id)
      load()
    } catch (error) {
      handleActionError(error, 'No se pudo eliminar')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bancos"
        subtitle="Cuentas y pendientes"
        icon={Landmark}
        backButton={false}
        className="mb-0"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><Link href="/dashboard/bancos/rubros"><Table2 />Gastos por rubro</Link></Button>
            <Button variant="outline" disabled={!data} onClick={() => setCategoryOpen(true)}><Plus />Agregar rubro</Button>
            <Button variant="outline" disabled={!data} onClick={() => setDialog({ status: 'pendiente', movement: null })}><Plus />Pendiente</Button>
            <Button disabled={!data} onClick={() => setDialog({ status: 'realizado', movement: null })}><Plus />Movimiento</Button>
          </div>
        }
      />
      {!data && (failed ? <Button variant="outline" onClick={load}>Reintentar</Button> : <Skeleton className="h-64 w-full" />)}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {data.accounts.map((a) => (
              <Link key={a.id} href={`/dashboard/bancos/${a.id}`} className="group rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
                <Card className="h-full gap-0 py-0 shadow-sm transition-colors group-hover:border-brand-blue">
                  <CardContent className="flex h-full flex-col justify-between gap-4 p-4">
                    <p className="font-bold text-brand-navy">{a.name}</p>
                    <p className="flex items-center text-sm font-medium text-brand-blue">Entrar a la cuenta<ChevronRight className="size-4" /></p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {data.accounts.filter((a) => a.kind === 'empresa').map((a) => {
              const rows = data.pending.filter((m) => m.accountId === a.id)
              const total = (d: string) => rows.filter((m) => m.direction === d).reduce((sum, m) => sum + m.amount, 0)
              return (
                <Card key={a.id} className="gap-0 py-0 shadow-sm">
                  <CardContent className="p-4 md:p-5">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-bold">Pendientes · {a.currency === 'USD' ? 'Dólares' : 'Pesos'}</h2>
                      <p className="text-sm tabular-nums">
                        <span className="text-red-700">A pagar {bankMoney(total('salida'), a.currency)}</span>
                        <span className="mx-2 text-muted-foreground">·</span>
                        <span className="text-emerald-700">A cobrar {bankMoney(total('entrada'), a.currency)}</span>
                      </p>
                    </div>
                    {!rows.length && <p className="py-6 text-center text-sm text-muted-foreground">No hay pendientes en esta cuenta.</p>}
                    <ul className="divide-y">
                      {rows.map((m) => {
                        const late = !!m.dueDate && m.dueDate < today()
                        return (
                          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                            <span className={cn('w-24 text-sm tabular-nums text-muted-foreground', late && 'font-bold text-red-700')}>
                              {shortDate(m.dueDate)}{late && <span className="block text-xs">Vencido</span>}
                            </span>
                            <div className="min-w-32 flex-1">
                              <p className="text-sm font-medium">{m.detail || m.concept}</p>
                              <p className="text-xs text-muted-foreground">{m.category}: {m.concept}</p>
                            </div>
                            <span className={cn('text-sm font-bold tabular-nums', m.direction === 'salida' ? 'text-red-700' : 'text-emerald-700')}>{bankMoney(m.amount, a.currency)}</span>
                            <div className="flex">
                              <Button size="sm" variant="outline" onClick={() => settle(m, a.currency)}>{m.direction === 'salida' ? 'Pagado' : 'Cobrado'}</Button>
                              <Button size="icon" variant="ghost" className="size-8" aria-label="Editar pendiente" onClick={() => setDialog({ status: 'pendiente', movement: m })}><Pencil /></Button>
                              <Button size="icon" variant="ghost" className="size-8" aria-label="Eliminar pendiente" onClick={() => remove(m)}><Trash2 /></Button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </CardContent>
                </Card>
              )
            })}
          </div>
          <CategoryDialog open={categoryOpen} categories={data.categories} onOpenChange={setCategoryOpen} onSaved={(categories) => setData({ ...data, categories })} />
          <MovementDialog open={!!dialog} status={dialog?.status ?? 'realizado'} movement={dialog?.movement ?? null} accounts={data.accounts} categories={data.categories} onOpenChange={(open) => !open && setDialog(null)} onSaved={load} />
        </>
      )}
    </div>
  )
}
