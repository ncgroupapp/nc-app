'use client'

import { useEffect, useState } from 'react'
import { LayoutGrid, List, Package } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Product photo on the soft background used by the product and stock cards */
export function ProductImage({ src, alt, className }: { src?: string | null; alt: string; className?: string }) {
  return (
    <div className={cn('flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#fff_0,#EEF3F9_75%)]', className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="max-h-[88%] max-w-[88%] object-contain mix-blend-multiply" />
      ) : (
        <Package className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
      )}
    </div>
  )
}

/** Brand and model as small chips; nothing when the product has neither */
export function BrandChips({ brand, model }: { brand?: string | null; model?: string | null }) {
  if (!brand && !model) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {brand && <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-bold tracking-wide text-brand-blue">{brand}</span>}
      {model && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{model}</span>}
    </div>
  )
}

/** Product code over the top-left corner of a card photo */
export function CodeTag({ code }: { code?: string | null }) {
  if (!code) return null
  return (
    <span className="absolute left-3 top-3 rounded-md border bg-background/95 px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-navy">
      {code}
    </span>
  )
}

/** Card grid used by Productos and Stock: 1 to 4 columns depending on the width */
export const PRODUCT_GRID_CLASS = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'

export type ProductViewMode = 'grid' | 'list'

/** Grid or list, remembered per page on this computer */
export function useProductViewMode(storageKey: string): [ProductViewMode, (mode: ProductViewMode) => void] {
  const [view, setView] = useState<ProductViewMode>('grid')

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved === 'grid' || saved === 'list') setView(saved)
    } catch {
      // Storage blocked: keep the default view
    }
  }, [storageKey])

  const change = (mode: ProductViewMode) => {
    setView(mode)
    try {
      localStorage.setItem(storageKey, mode)
    } catch {
      // Storage blocked: the view still changes for this visit
    }
  }

  return [view, change]
}

/** The two buttons that switch between grid and list */
export function ViewToggle({ view, onChange, className }: { view: ProductViewMode; onChange: (mode: ProductViewMode) => void; className?: string }) {
  const option = (mode: ProductViewMode, label: string, Icon: React.ElementType) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={view === mode}
      onClick={() => onChange(mode)}
      className={view === mode ? 'bg-background text-brand-blue shadow-xs hover:bg-background' : 'text-muted-foreground'}
    >
      <Icon className="h-4 w-4" />
    </Button>
  )
  return (
    <div role="group" aria-label="Vista" className={cn('flex shrink-0 gap-1 rounded-xl bg-muted p-1', className)}>
      {option('grid', 'Ver en grilla', LayoutGrid)}
      {option('list', 'Ver en lista', List)}
    </div>
  )
}
