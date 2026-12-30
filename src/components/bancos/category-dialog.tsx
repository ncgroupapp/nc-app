'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { showSnackbar } from '@/components/ui/snackbar'
import { Textarea } from '@/components/ui/textarea'
import { handleActionError } from '@/lib/error-handler'
import { BankCategory, banksService } from '@/services/banks.service'

interface CategoryDialogProps {
  open: boolean
  categories: BankCategory[]
  onOpenChange: (open: boolean) => void
  onSaved: (categories: BankCategory[]) => void
}

/** One list of categories for every account: creates one, or adds concepts to an existing one. */
export function CategoryDialog({ open, categories, onOpenChange, onSaved }: CategoryDialogProps) {
  const [name, setName] = useState('')
  const [concepts, setConcepts] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName('')
    setConcepts('')
  }, [open])

  const existing = categories.find((c) => c.name.toLowerCase() === name.trim().toLowerCase())

  const save = async () => {
    const list = concepts.split('\n').map((c) => c.trim()).filter(Boolean)
    if (!name.trim()) return showSnackbar('Poné el nombre del rubro', 'error')
    if (!list.length) return showSnackbar('Agregá al menos un concepto', 'error')
    setSaving(true)
    try {
      onSaved(await banksService.saveCategory({ name: name.trim(), concepts: list }))
      showSnackbar(existing ? 'Conceptos agregados' : 'Rubro agregado', 'success')
      onOpenChange(false)
    } catch (error) {
      handleActionError(error, 'No se pudo guardar el rubro')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agregar rubro</DialogTitle>
          <DialogDescription>Queda disponible en las 5 cuentas y en los pendientes.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rubro">Rubro</Label>
            <Input id="rubro" list="rubros" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            <datalist id="rubros">{categories.map((c) => <option key={c.id} value={c.name} />)}</datalist>
            {existing && (
              <p className="text-xs text-muted-foreground">
                Ya existe, con: {existing.concepts.map((c) => c.name).join(', ')}. Los conceptos nuevos se le suman.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conceptos">Conceptos, uno por línea</Label>
            <Textarea id="conceptos" rows={4} value={concepts} onChange={(e) => setConcepts(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="animate-spin" />}Guardar rubro</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
