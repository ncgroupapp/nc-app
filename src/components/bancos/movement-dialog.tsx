'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { showSnackbar } from '@/components/ui/snackbar'
import { handleActionError } from '@/lib/error-handler'
import { cn } from '@/lib/utils'
import { BankAccount, BankCategory, BankMovement, bankMoney, banksService, parseAmount, parseRate, plainAmount, today } from '@/services/banks.service'

export const SELECT = 'h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring'
export const OPERATIONS = ['Transferencia de plaza', 'Transferencia al exterior', 'Retiro efectivo', 'Compra T/Debito', 'Compra T/Credito', 'Gastos Transferencia']
const text = (value: number | null | undefined) => (value ? String(value).replace('.', ',') : '')

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100
/** What goes to a personal account, in dollars: its % of the movement */
const shareOf = (percent: number | null | undefined, totalUsd: number) => round2((totalUsd * (percent ?? 0)) / 100)

/** Of a collection each one gets a part of the profit, the same as in Cobranzas; of the rest, a % of the total */
const partOf = (movement: BankMovement | null, account: BankAccount | undefined, totalUsd: number, rate: number) => {
  if (!movement?.collectionId) return shareOf(account?.share, totalUsd)
  const partner = movement.partners.find((p) => account?.name === `CUENTA ${p.name}`)
  return partner && rate > 0 ? round2(partner.amount / rate) : 0
}

/** An empty amount means "the part that corresponds to it" */
type ShareDraft = { accountId: number; direction: BankMovement['direction']; amount: string }

interface MovementDialogProps {
  open: boolean
  status: BankMovement['status']
  /** Movement being edited; null to add one */
  movement: BankMovement | null
  accounts: BankAccount[]
  categories: BankCategory[]
  accountId?: number
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

export function MovementDialog({ open, status, movement, accounts, categories, accountId, onOpenChange, onSaved }: MovementDialogProps) {
  const pending = status === 'pendiente'
  const options = pending ? accounts.filter((a) => a.kind === 'empresa') : accounts
  const [saving, setSaving] = useState(false)
  const [account, setAccount] = useState(0)
  const [direction, setDirection] = useState<BankMovement['direction']>('salida')
  const [category, setCategory] = useState(0)
  const [concept, setConcept] = useState(0)
  const [date, setDate] = useState(today())
  const [dueDate, setDueDate] = useState('')
  const [operation, setOperation] = useState('')
  const [detail, setDetail] = useState('')
  const [voucher, setVoucher] = useState('')
  const [amount, setAmount] = useState('')
  const [amountUyu, setAmountUyu] = useState('')
  const [rate, setRate] = useState('')
  const [shares, setShares] = useState<ShareDraft[]>([])

  useEffect(() => {
    if (!open) return
    setAccount(movement?.accountId ?? accountId ?? options[0]?.id ?? 0)
    setDirection(movement?.direction ?? 'salida')
    setCategory(categories.find((c) => c.concepts.some((x) => x.id === movement?.conceptId))?.id ?? 0)
    setConcept(movement?.conceptId ?? 0)
    setDate(movement?.date ?? today())
    setDueDate(movement?.dueDate ?? '')
    setOperation(movement?.operation ?? OPERATIONS[0])
    setDetail(movement?.detail ?? '')
    setVoucher(movement?.voucher ?? '')
    setAmount(movement?.amountUyu ? '' : text(movement?.amount))
    setAmountUyu(text(movement?.amountUyu))
    setRate(text(movement?.exchangeRate))
    const owner = accounts.find((a) => a.id === movement?.accountId)
    const saved = owner?.currency === 'UYU' ? (movement?.exchangeRate ? movement.amount / movement.exchangeRate : 0) : (movement?.amount ?? 0)
    // An amount that is just the percentage stays empty, so it follows the total if that changes
    setShares(
      movement?.shares.map((s) => ({
        ...s,
        amount: partOf(movement, accounts.find((a) => a.id === s.accountId), saved, owner?.currency === 'UYU' ? (movement.exchangeRate ?? 0) : 1) === s.amount ? '' : text(s.amount),
      })) ?? [],
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, [open, movement])

  const selected = options.find((a) => a.id === account)
  const currency = selected?.currency ?? 'USD'
  const personal = selected?.kind === 'empresa' ? accounts.filter((a) => a.kind === 'personal') : []
  const inPesos = currency === 'USD' && (!!amountUyu.trim() || !!rate.trim())
  const converted = inPesos && parseRate(rate) > 0 ? parseAmount(amountUyu) / parseRate(rate) : 0
  const concepts = categories.find((c) => c.id === category)?.concepts ?? []

  const total = Math.round((inPesos ? converted : parseAmount(amount)) * 100) / 100
  // The collection decides these; here only its category and who it is split with are chosen
  const locked = !!movement?.collectionId
  const splitting = personal.length > 0 && shares.length > 0
  // Personal accounts are in dollars: a movement in pesos needs the exchange rate
  const totalUsd = currency === 'USD' ? total : parseRate(rate) > 0 ? total / parseRate(rate) : 0
  const part = (id: number) => partOf(movement, personal.find((a) => a.id === id), totalUsd, currency === 'UYU' ? parseRate(rate) : 1)
  const shareAmount = (s: ShareDraft) => (s.amount.trim() ? parseAmount(s.amount) : part(s.accountId))
  const changeShare = (id: number, change: Partial<ShareDraft>) =>
    setShares((list) => list.map((s) => (s.accountId === id ? { ...s, ...change } : s)))

  const pickCategory = (id: number) => {
    setCategory(id)
    const list = categories.find((c) => c.id === id)?.concepts ?? []
    setConcept(list.length === 1 ? list[0].id : 0)
  }

  const save = async () => {
    if (!concept) return showSnackbar('Elegí el rubro y el concepto', 'error')
    if (pending ? !dueDate : !date) return showSnackbar(pending ? 'Poné el vencimiento' : 'Poné la fecha', 'error')
    if (inPesos ? converted <= 0 : parseAmount(amount) <= 0) {
      return showSnackbar(inPesos ? 'Poné el valor en pesos y el tipo de cambio' : 'Poné el importe', 'error')
    }
    const kept = shares.filter((s) => personal.some((a) => a.id === s.accountId))
    if (kept.some((s) => shareAmount(s) <= 0)) return showSnackbar(currency === 'UYU' ? 'Poné el tipo de cambio para pasar la parte de cada uno a dólares' : 'Revisá el importe de cada cuenta personal', 'error')
    setSaving(true)
    try {
      const form = {
        accountId: account,
        conceptId: concept,
        status,
        direction,
        date: pending ? null : date,
        dueDate: dueDate || null,
        operation: operation.trim() || null,
        detail: detail.trim() || null,
        voucher: voucher.trim() || null,
        amount: inPesos ? null : parseAmount(amount),
        amountUyu: inPesos ? parseAmount(amountUyu) : null,
        exchangeRate: inPesos || (currency === 'UYU' && (splitting || locked) && parseRate(rate) > 0) ? parseRate(rate) : null,
        shares: kept.map((s) => ({ accountId: s.accountId, direction: s.direction, amount: shareAmount(s) })),
      }
      if (movement) await banksService.updateMovement(movement.id, form)
      else await banksService.createMovement(form)
      showSnackbar(pending ? 'Pendiente guardado' : 'Movimiento guardado', 'success')
      onOpenChange(false)
      onSaved()
    } catch (error) {
      handleActionError(error, 'No se pudo guardar')
    } finally {
      setSaving(false)
    }
  }

  const kinds = [
    { value: 'salida', label: pending ? 'A pagar' : 'Debe (sale)' },
    { value: 'entrada', label: pending ? 'A cobrar' : 'Haber (entra)' },
  ] as const

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{movement ? 'Editar' : 'Agregar'} {pending ? 'pendiente' : 'movimiento'}</DialogTitle>
          <DialogDescription>
            {locked ? 'Viene de Cobranzas: la fecha, el cliente y el importe se cambian ahí. Acá elegís en qué cuentas personales aparece.' : pending ? 'No mueve el saldo hasta que lo marques como pagado o cobrado.' : 'Mueve el saldo de la cuenta.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="cuenta">Cuenta</Label>
            <select id="cuenta" className={SELECT} disabled={locked} value={account} onChange={(e) => {
                setAccount(Number(e.target.value))
                setRate('')
                setAmountUyu('')
              }}>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2">
            {kinds.map((k) => (
              <Button key={k.value} type="button" disabled={locked} variant="outline" aria-pressed={direction === k.value} onClick={() => {
                setDirection(k.value)
                setShares((list) => list.map((s) => ({ ...s, direction: k.value })))
              }}
                className={cn(direction === k.value && (k.value === 'salida' ? 'border-red-600 bg-red-50 text-red-700 hover:bg-red-50' : 'border-emerald-600 bg-emerald-50 text-emerald-700 hover:bg-emerald-50'))}>
                {k.label}
              </Button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rubro-mov">Rubro</Label>
            <select id="rubro-mov" className={SELECT} value={category} onChange={(e) => pickCategory(Number(e.target.value))}>
              <option value={0}>Elegir…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="concepto-mov">Concepto</Label>
            <select id="concepto-mov" className={SELECT} value={concept} disabled={!category} onChange={(e) => setConcept(Number(e.target.value))}>
              <option value={0}>Elegir…</option>
              {concepts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {!pending && (
            <div className="space-y-1.5">
              <Label htmlFor="fecha-mov">Fecha</Label>
              <Input id="fecha-mov" type="date" disabled={locked} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="vto-mov">Vencimiento{pending ? '' : ' (opcional)'}</Label>
            <Input id="vto-mov" type="date" disabled={locked} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="op-mov">Operación</Label>
            <select id="op-mov" className={SELECT} disabled={locked} value={operation} onChange={(e) => setOperation(e.target.value)}>
              {/* A movement saved with another operation keeps it until it is changed */}
              {!OPERATIONS.includes(operation) && <option value={operation}>{operation || 'Elegir…'}</option>}
              {OPERATIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="comp-mov">Comprobante</Label>
            <Input id="comp-mov" disabled={locked} maxLength={60} value={voucher} onChange={(e) => setVoucher(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="det-mov">Detalle</Label>
            <Input id="det-mov" disabled={locked} maxLength={200} value={detail} onChange={(e) => setDetail(e.target.value)} />
          </div>
          {currency === 'USD' && !locked && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="uyu-mov">Valor en pesos (si fue en $)</Label>
                <Input id="uyu-mov" inputMode="decimal" value={amountUyu} onChange={(e) => setAmountUyu(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tc-mov">Tipo de cambio</Label>
                <Input id="tc-mov" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
              </div>
            </>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="imp-mov">Importe en {currency === 'USD' ? 'dólares' : 'pesos'}</Label>
            {inPesos ? (
              <p className="flex h-9 items-center text-lg font-bold tabular-nums">{converted > 0 ? bankMoney(converted, 'USD') : 'Falta el valor en pesos o el tipo de cambio'}</p>
            ) : (
              <Input id="imp-mov" disabled={locked} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            )}
          </div>
          {!locked && !pending && selected?.kind === 'empresa' && categories.find((c) => c.id === category)?.name === 'Cobros' && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2">
              Si este cobro está cargado en Cobranzas, ya aparece solo en la cuenta: no lo cargues de nuevo.
            </p>
          )}
          {personal.length > 0 && (
            <fieldset className="space-y-2 rounded-lg border p-3 sm:col-span-2">
              <legend className="px-1 text-sm font-medium">Que aparezca también en</legend>
              {shares.length < personal.length && (
                <Button type="button" size="sm" variant="outline" onClick={() => setShares(personal.map((a) => shares.find((s) => s.accountId === a.id) ?? { accountId: a.id, direction, amount: '' }))}>
                  Dividir entre los tres
                </Button>
              )}
              {locked && (
                <p className={cn('text-sm', (movement?.profit ?? 0) <= 0 ? 'text-red-700' : 'text-muted-foreground')}>
                  Ganancia de la cobranza: <strong>{bankMoney(movement?.profit ?? 0, currency)}</strong>. A cada uno le corresponde su porcentaje de la ganancia.
                </p>
              )}
              {currency === 'UYU' && (splitting || locked) && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="tc-reparto" className="flex-1 font-normal">Tipo de cambio, para pasar su parte a dólares</Label>
                  <Input id="tc-reparto" className="w-28 text-right" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
                </div>
              )}
              {personal.map((a) => {
                const share = shares.find((s) => s.accountId === a.id)
                return (
                  <div key={a.id} className="flex min-h-9 flex-wrap items-center gap-2">
                    <Label className="min-w-52 flex-1 font-normal">
                      <Checkbox checked={!!share} onCheckedChange={(on) => setShares((list) => (on ? [...list, { accountId: a.id, direction, amount: '' }] : list.filter((s) => s.accountId !== a.id)))} />
                      {a.name.replace('CUENTA ', '')} ·&nbsp;{a.share}&nbsp;%
                    </Label>
                    {share && (
                      <>
                        <select aria-label={`Tipo en ${a.name}`} className={cn(SELECT, 'w-36')} value={share.direction} onChange={(e) => changeShare(a.id, { direction: e.target.value as BankMovement['direction'] })}>
                          <option value="salida">Debe (sale)</option>
                          <option value="entrada">Haber (entra)</option>
                        </select>
                        <Input aria-label={`Importe en dólares en ${a.name}`} className="w-28 text-right" inputMode="decimal" placeholder={part(a.id) ? plainAmount(part(a.id)) : 'USD'} value={share.amount} onChange={(e) => changeShare(a.id, { amount: e.target.value })} />
                      </>
                    )}
                  </div>
                )
              })}
              {pending && <p className="text-xs text-muted-foreground">Pasa a la cuenta personal cuando lo marques como pagado o cobrado.</p>}
            </fieldset>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="animate-spin" />}Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
