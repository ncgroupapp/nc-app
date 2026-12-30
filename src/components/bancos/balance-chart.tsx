'use client'

import { PointerEvent, useState } from 'react'

import { bankMoney } from '@/services/banks.service'

export interface BalancePoint {
  /** "30/12/2026" */
  date: string
  label: string
  balance: number
}

const WIDTH = 600
const HEIGHT = 170
const PAD = { left: 10, right: 12, top: 16, bottom: 14 }

/** Balance after each movement, one step per movement */
export function BalanceChart({ points, color, currency }: { points: BalancePoint[]; color: string; currency: string }) {
  const [hover, setHover] = useState<number | null>(null)
  if (points.length < 2) return <p className="py-10 text-center text-sm text-muted-foreground">La gráfica aparece con el primer movimiento.</p>

  const values = points.map((p) => p.balance)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const step = (WIDTH - PAD.left - PAD.right) / (points.length - 1)
  const x = (i: number) => PAD.left + i * step
  const y = (value: number) => PAD.top + (1 - (value - min) / (max - min || 1)) * (HEIGHT - PAD.top - PAD.bottom)
  const line = points.map((p, i) => (i ? `H${x(i)} V${y(p.balance)}` : `M${x(0)} ${y(p.balance)}`)).join(' ')
  const active = hover ?? points.length - 1
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const index = Math.round((((e.clientX - box.left) / box.width) * WIDTH - PAD.left) / step)
    setHover(Math.min(points.length - 1, Math.max(0, index)))
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{points[active].date} · {points[active].label}</span>
        <strong className="tabular-nums">{bankMoney(points[active].balance, currency)}</strong>
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-1 w-full touch-pan-y text-brand-navy dark:text-foreground"
        role="img"
        aria-label={`Saldo después de cada movimiento: empieza en ${bankMoney(values[0], currency)} y termina en ${bankMoney(values.at(-1)!, currency)}. El más bajo es ${bankMoney(min, currency)} y el más alto ${bankMoney(max, currency)}.`}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
      >
        <path d={`${line} V${HEIGHT} H${PAD.left} Z`} fill={color} opacity={0.12} />
        {min < 0 && max > 0 && <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.4} strokeDasharray="6 4" />}
        <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
        {hover !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT} stroke="currentColor" strokeOpacity={0.25} />}
        <circle cx={x(active)} cy={y(points[active].balance)} r={6} fill={color} stroke="var(--card)" strokeWidth={2.5} />
      </svg>
      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{points[0].date}</span>
        <span>{points.at(-1)!.date}</span>
      </div>
    </div>
  )
}
