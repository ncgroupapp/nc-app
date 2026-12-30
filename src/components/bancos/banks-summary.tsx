'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, Table2 } from 'lucide-react'

import { CategoryDialog } from '@/components/bancos/category-dialog'
import { PageHeader } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { handleActionError } from '@/lib/error-handler'
import { BankSummary, bankMoney, banksService, today } from '@/services/banks.service'

/** Money out in the month: categories in rows, accounts in columns, each column in its own currency */
export function BanksSummary() {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [data, setData] = useState<BankSummary | null>(null)
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [categoryOpen, setCategoryOpen] = useState(false)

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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gastos por rubro"
        subtitle="Lo que salió de cada cuenta en el mes"
        icon={Table2}
        className="mb-0"
        actions={
          <div className="flex flex-wrap gap-2">
            <Input type="month" aria-label="Mes" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
            <Button variant="outline" disabled={!data} onClick={() => setCategoryOpen(true)}><Plus />Agregar rubro</Button>
          </div>
        }
      />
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
                          {open.has(c.id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{c.name}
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
