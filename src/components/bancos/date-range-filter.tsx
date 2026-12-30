'use client'

import { useState } from 'react'
import { endOfMonth, format, startOfMonth, startOfYear, subDays, subMonths } from 'date-fns'
import { es } from 'date-fns/locale'
import { CalendarDays } from 'lucide-react'
import { DateRange } from 'react-day-picker'

import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { shortDate } from '@/services/collections.service'

/** Both ends included, YYYY-MM-DD */
export interface Period {
  from: string
  to: string
}

const iso = (date: Date) => format(date, 'yyyy-MM-dd')
const local = (day: string) => new Date(`${day}T12:00:00`)
const PRESETS: [string, () => [Date, Date]][] = [
  ['Últimos 7 días', () => [subDays(new Date(), 6), new Date()]],
  ['Este mes', () => [startOfMonth(new Date()), endOfMonth(new Date())]],
  ['Mes pasado', () => [startOfMonth(subMonths(new Date(), 1)), endOfMonth(subMonths(new Date(), 1))]],
  ['Este año', () => [startOfYear(new Date()), new Date()]],
]

/** Calendar to pick from which day to which day; the first click alone is that one day */
export function DateRangeFilter({ value, onChange }: { value: Period | null; onChange: (period: Period | null) => void }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<DateRange | undefined>()

  const toggle = (next: boolean) => {
    if (next) setDraft(value ? { from: local(value.from), to: local(value.to) } : undefined)
    setOpen(next)
  }
  const pick = (range: DateRange | undefined, day: Date) => {
    // With a whole range already chosen, a click starts a new one
    const next = draft?.from && draft.to ? { from: day, to: undefined } : range
    setDraft(next)
    onChange(next?.from ? { from: iso(next.from), to: iso(next.to ?? next.from) } : null)
    if (next?.from && next.to) setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn('justify-start font-normal', !value && 'text-muted-foreground')}>
          <CalendarDays />
          {value ? (value.from === value.to ? shortDate(value.from) : `${shortDate(value.from)} al ${shortDate(value.to)}`) : 'Desde / hasta'}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end">
        <div className="flex max-w-72 flex-wrap gap-1.5 border-b p-3">
          {PRESETS.map(([label, range]) => (
            <Button key={label} size="sm" variant="secondary" onClick={() => {
              const [from, to] = range()
              onChange({ from: iso(from), to: iso(to) })
              setOpen(false)
            }}>{label}</Button>
          ))}
        </div>
        <Calendar mode="range" locale={es} selected={draft} defaultMonth={draft?.from} onSelect={pick} initialFocus />
        <div className="flex items-center justify-between gap-3 border-t p-3 text-sm text-muted-foreground">
          <span>{draft?.from && !draft.to ? 'Ahora elegí hasta qué día' : 'Elegí desde qué día'}</span>
          {value && <Button size="sm" variant="ghost" onClick={() => { onChange(null); setOpen(false) }}>Borrar</Button>}
        </div>
      </PopoverContent>
    </Popover>
  )
}
