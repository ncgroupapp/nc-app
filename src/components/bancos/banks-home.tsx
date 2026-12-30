'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CircleCheck, Landmark, Pencil, Plus, Table2, Trash2 } from 'lucide-react'

import { accountColor, accountIcon, accountLabel, CategoryIcon, DueTag } from '@/components/bancos/bank-style'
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
        className="mb-5"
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {data.accounts.map((a) => {
              const Icon = accountIcon(a)
              return (
                <Link
                  key={a.id}
                  href={`/dashboard/bancos/${a.id}`}
                  style={{ backgroundColor: accountColor(a) }}
                  className="group relative flex min-h-40 flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-md transition hover:-translate-y-1 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transform-none"
                >
                  <span aria-hidden className="absolute -top-10 -right-8 size-32 rounded-full bg-white/10" />
                  <span aria-hidden className="absolute -right-12 -bottom-14 size-36 rounded-full bg-white/5" />
                  <span className="relative flex items-start justify-between">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-white/20"><Icon className="size-6" /></span>
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold">{a.currency === 'USD' ? 'Dólares' : 'Pesos'}</span>
                  </span>
                  <span className="relative">
                    <span className="block text-xs text-white/85">{a.kind === 'empresa' ? 'Cuenta de la empresa' : 'Cuenta personal'}</span>
                    <span className="block leading-tight font-bold">{accountLabel(a)}</span>
                    <span className="mt-2 flex items-center gap-1 text-sm">Entrar<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span>
                  </span>
                </Link>
              )
            })}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {data.accounts.filter((a) => a.kind === 'empresa').map((a) => {
              const rows = data.pending.filter((m) => m.accountId === a.id)
              const total = (d: string) => rows.filter((m) => m.direction === d).reduce((sum, m) => sum + m.amount, 0)
              return (
                <Card key={a.id} className="gap-0 overflow-hidden py-0 shadow-sm">
                  <span aria-hidden className="block h-1.5" style={{ backgroundColor: accountColor(a) }} />
                  <CardContent className="p-4 md:p-5">
                    <h2 className="text-lg font-bold">Pendientes en {a.currency === 'USD' ? 'dólares' : 'pesos'}</h2>
                    <div className="my-3 grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-200">
                        <p className="flex items-center gap-1 text-xs font-medium"><ArrowUpRight className="size-4" />A pagar</p>
                        <p className="text-xl font-extrabold tabular-nums">{bankMoney(total('salida'), a.currency)}</p>
                      </div>
                      <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                        <p className="flex items-center gap-1 text-xs font-medium"><ArrowDownLeft className="size-4" />A cobrar</p>
                        <p className="text-xl font-extrabold tabular-nums">{bankMoney(total('entrada'), a.currency)}</p>
                      </div>
                    </div>
                    {!rows.length && <p className="flex flex-col items-center gap-2 py-6 text-sm text-muted-foreground"><CircleCheck className="size-8 text-emerald-600" />Estás al día: no hay pendientes en esta cuenta.</p>}
                    <ul className="divide-y">
                      {rows.map((m) => (
                        <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                          <CategoryIcon name={m.category} />
                          <div className="min-w-32 flex-1">
                            <p className="text-sm font-medium">{m.detail || m.concept}</p>
                            <p className="text-xs text-muted-foreground">{m.category}: {m.concept}</p>
                            <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground tabular-nums"><DueTag date={m.dueDate} />{shortDate(m.dueDate)}</p>
                          </div>
                          <span className={cn('text-sm font-bold tabular-nums', m.direction === 'salida' ? 'text-red-700' : 'text-emerald-700')}>{bankMoney(m.amount, a.currency)}</span>
                          <div className="flex">
                            <Button size="sm" variant="outline" onClick={() => settle(m, a.currency)}>{m.direction === 'salida' ? 'Pagado' : 'Cobrado'}</Button>
                            <Button size="icon" variant="ghost" className="size-8" aria-label="Editar pendiente" onClick={() => setDialog({ status: 'pendiente', movement: m })}><Pencil /></Button>
                            <Button size="icon" variant="ghost" className="size-8" aria-label="Eliminar pendiente" onClick={() => remove(m)}><Trash2 /></Button>
                          </div>
                        </li>
                      ))}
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
