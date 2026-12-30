import { ArrowLeftRight, Banknote, Building2, Coins, HandCoins, Landmark, LucideIcon, Package, ReceiptText, Ship, Tag, Truck, User } from 'lucide-react'

import { cn } from '@/lib/utils'
import { BankAccount, today } from '@/services/banks.service'

/** Every account keeps its color in the whole module; all of them take white text on top */
const ACCOUNT_COLORS: Record<string, string> = {
  'nc-usd': '#1E2846',
  'nc-uyu': '#0A6EB4',
  'nicolas-cornalino': '#0F6E56',
  'gaston-mariottini': '#6D4AA8',
  'nicolas-mariottini': '#A3481F',
}
export const accountColor = (account: Pick<BankAccount, 'code'>) => ACCOUNT_COLORS[account.code] ?? '#475569'
export const accountIcon = (account: Pick<BankAccount, 'kind' | 'currency'>): LucideIcon =>
  account.kind === 'personal' ? User : account.currency === 'USD' ? Landmark : Coins
/** "CUENTA USD - NC GROUP SAS" -> "USD - NC GROUP SAS" */
export const accountLabel = (account: Pick<BankAccount, 'name'>) => account.name.replace(/^CUENTA /, '')

const CATEGORY_STYLES: Record<string, [LucideIcon, string]> = {
  Importaciones: [Ship, '#0A6EB4'],
  Proveedores: [Package, '#7C5CBF'],
  Impuestos: [ReceiptText, '#A66B00'],
  'Gastos bancarios': [Landmark, '#50628A'],
  'Vehículos': [Truck, '#C2571F'],
  'Oficina y servicios': [Building2, '#0F8268'],
  'Retiros de socios': [HandCoins, '#B8407A'],
  Cobros: [Banknote, '#3B8A1B'],
  Transferencias: [ArrowLeftRight, '#4B6BD6'],
}
const OTHER_COLORS = ['#0E7490', '#9A5B13', '#8B3FA8', '#5B7A1E', '#B4433A']
export const categoryStyle = (name: string): [LucideIcon, string] =>
  CATEGORY_STYLES[name] ?? [Tag, OTHER_COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % OTHER_COLORS.length]]

/** Icon of a category on its own color; the name always goes next to it */
export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const [Icon, color] = categoryStyle(name)
  return (
    <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', className)} style={{ color, backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)` }}>
      <Icon className="size-[55%]" />
    </span>
  )
}

/** How long is left for something pending, said in words and in color */
export function DueTag({ date }: { date: string | null }) {
  if (!date) return null
  const days = Math.round((Date.parse(date) - Date.parse(today())) / 86_400_000)
  const [text, tone] =
    days < 0 ? [days === -1 ? 'Venció ayer' : `Vencido hace ${-days} días`, 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200']
    : days <= 3 ? [days === 0 ? 'Vence hoy' : days === 1 ? 'Vence mañana' : `En ${days} días`, 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200']
    : [`En ${days} días`, 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200']
  return <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', tone)}>{text}</span>
}
