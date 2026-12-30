'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, Table2 } from 'lucide-react'

import { accountColor, accountIcon, accountLabel, CategoryIcon, categoryStyle } from '@/components/bancos/bank-style'
import { CategoryDialog } from '@/components/bancos/category-dialog'
import { PageHeader } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { BankSummary, bankMoney, banksService, today } from '@/services/banks.service'

/** Money out in the month: categories in rows, accounts in columns, each column in its own currency */
export function BanksSummary() {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [data, setData] = useState<BankSummary | null>(null)
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [accountId, setAccountId] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await banksService.summary(month))
    } catch (error) {
      handleActionError(error, 'Error al cargar los gastos')
    }
  }, [month])
  useEffect(() => {
    if (month) load()
  }, [load, month])

  const toggle = (id: number) =>
    setOpen((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const cells = (match: (r: BankSummary['rows'][number]) => boolean) =>
    data!.accounts.map((a) => {
      const total = data!.rows.filter((r) => r.accountId === a.id && match(r)).reduce((sum, r) => sum + r.amount, 0)
      return <td key={a.id} className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{total ? bankMoney(total, a.currency) : '—'}</td>
    })

  const account = data?.accounts.find((a) => a.id === accountId) ?? data?.accounts[0]
  const spent = data?.rows.filter((r) => r.accountId === account?.id) ?? []
  const spentTotal = spent.reduce((sum, r) => sum + r.amount, 0)
  const bars = (data?.categories ?? [])
    .map((c) => ({ ...c, amount: spent.filter((r) => r.categoryId === c.id).reduce((sum, r) => sum + r.amount, 0) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gastos por rubro"
        subtitle="Lo que salió de cada cuenta en el mes"
        icon={Table2}
        className="mb-5"
        actions={
          <div className="flex flex-wrap gap-2">
            <Input type="month" aria-label="Mes" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
            <Button variant="outline" disabled={!data} onClick={() => setCategoryOpen(true)}><Plus />Agregar rubro</Button>
          </div>
        }
      />
      {data && account && (
        <Card className="gap-0 py-0 shadow-sm">
          <CardContent className="space-y-5 p-4 md:p-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Cuenta">
              {data.accounts.map((a) => {
                const Icon = accountIcon(a)
                const active = a.id === account.id
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAccountId(a.id)}
                    style={active ? { backgroundColor: accountColor(a), borderColor: accountColor(a) } : undefined}
                    className={cn('flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium', active ? 'text-white' : 'hover:bg-accent')}
                  >
                    <Icon className="size-4" />{accountLabel(a)}
                  </button>
                )
              })}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Salió en el mes</p>
              <p className="text-3xl font-extrabold tabular-nums">{bankMoney(spentTotal, account.currency)}</p>
            </div>
            {!bars.length && <p className="py-6 text-center text-sm text-muted-foreground">Esta cuenta no tuvo gastos en el mes.</p>}
            <ul className="space-y-4">
              {bars.map((c) => (
                <li key={c.id} className="flex items-center gap-3">
                  <CategoryIcon name={c.name} className="size-10" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium">{c.name}</span>
                      <span className="tabular-nums"><strong>{bankMoney(c.amount, account.currency)}</strong> <span className="text-sm text-muted-foreground">· {((c.amount / spentTotal) * 100).toLocaleString('es-UY', { maximumFractionDigits: 1 })} %</span></span>
                    </p>
                    <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full" style={{ width: `${(c.amount / bars[0].amount) * 100}%`, backgroundColor: categoryStyle(c.name)[1] }} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {data && <h2 className="text-lg font-bold">Todas las cuentas, por rubro y concepto</h2>}
      {!data ? <Skeleton className="h-96 w-full" /> : (
        <Card className="gap-0 overflow-hidden py-0 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold">Rubro</th>
                  {data.accounts.map((a) => <th key={a.id} className="px-3 py-2.5 text-right font-semibold">{a.name.replace('CUENTA ', '')}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.categories.map((c) => (
                  <Fragment key={c.id}>
                    <tr className="border-b font-medium">
                      <td className="px-1.5 py-1">
                        <button type="button" aria-expanded={open.has(c.id)} onClick={() => toggle(c.id)} className="flex items-center gap-1.5 rounded px-1.5 py-1.5 text-left hover:text-brand-blue">
                          {open.has(c.id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<CategoryIcon name={c.name} className="size-7 rounded-lg" />{c.name}
                        </button>
                      </td>
                      {cells((r) => r.categoryId === c.id)}
                    </tr>
                    {open.has(c.id) && c.concepts.map((x) => (
                      <tr key={x.id} className="border-b bg-muted/40 text-muted-foreground">
                        <td className="py-2 pl-10 pr-3">{x.name}</td>
                        {cells((r) => r.conceptId === x.id)}
                      </tr>
                    ))}
                  </Fragment>
                ))}
                <tr className="bg-accent font-bold text-brand-navy"><td className="px-3 py-2.5">Total del mes</td>{cells(() => true)}</tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {data && <CategoryDialog open={categoryOpen} categories={data.categories} onOpenChange={setCategoryOpen} onSaved={load} />}
    </div>
  )
}
