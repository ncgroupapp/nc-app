'use client'

import { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileUp, Loader2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { showSnackbar } from '@/components/ui/snackbar'
import { handleActionError } from '@/lib/error-handler'
import { BrokerInvoice, importacionesService } from '@/services/importaciones.service'

export interface ReadInvoice {
  file: File
  invoice: BrokerInvoice
}

interface BrokerInvoiceReaderProps {
  invoices: ReadInvoice[]
  /** Returns an error message when the invoices cannot be used */
  onChange: (invoices: ReadInvoice[]) => string | null
}

const pesos = (value: number, currency: string) =>
  `${currency === 'USD' ? 'USD' : '$'} ${value.toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Reads the customs broker invoices so the form fills itself; the PDFs are kept in the folder on save */
export function BrokerInvoiceReader({ invoices, onChange }: BrokerInvoiceReaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isReading, setIsReading] = useState(false)

  const handleFiles = async (files: File[]) => {
    setIsReading(true)
    let next = invoices
    try {
      for (const file of files) {
        const invoice = await importacionesService.readBrokerInvoice(file)
        const folder = next[0]?.invoice.folder
        if (folder && invoice.folder && folder !== invoice.folder) {
          showSnackbar(`${file.name} es de la carpeta ${invoice.folder}, no de la ${folder}`, 'error')
          continue
        }
        if (invoice.number && next.some((item) => item.invoice.number === invoice.number)) {
          showSnackbar(`La factura ${invoice.number} ya está cargada`, 'error')
          continue
        }
        const candidate = [...next, { file, invoice }]
        const problem = onChange(candidate)
        if (problem) {
          showSnackbar(problem, 'error')
          continue
        }
        next = candidate
      }
    } catch (error) {
      handleActionError(error, 'No se pudo leer la factura')
    } finally {
      setIsReading(false)
    }
  }

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <CardTitle className="text-base">Facturas del despachante</CardTitle>
        <CardDescription>
          Subí el PDF y se completan solos los datos y los costos. Si son dos (tributos y honorarios), subí las dos. Quedan
          guardadas en la carpeta.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {invoices.map(({ file, invoice }, index) => (
          <div key={invoice.number ?? index} className="rounded-md border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                <span className="truncate">Factura {invoice.number ?? file.name}</span>
                {invoice.total !== null && (
                  <span className="shrink-0 font-normal text-muted-foreground">{pesos(invoice.total, invoice.currency)}</span>
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Quitar factura"
                onClick={() => onChange(invoices.filter((_, i) => i !== index))}
              >
                <X className="size-4" />
              </Button>
            </div>
            {invoice.otherConcepts.length > 0 && (
              <p className="mt-1 text-muted-foreground">
                En &quot;Otros pagos exentos&quot;: {invoice.otherConcepts.join(', ').toLowerCase()}.
              </p>
            )}
            {invoice.unknown.map((item) => (
              <Warning key={item.concept}>
                No supe dónde poner {item.concept} ({pesos(item.amount, invoice.currency)}): cargalo a mano.
              </Warning>
            ))}
            {!invoice.balanced && (
              <Warning>Los conceptos leídos no suman el total de la factura. Revisá los costos antes de guardar.</Warning>
            )}
          </div>
        ))}

        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length > 0) void handleFiles(files)
          }}
        />
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={isReading}>
          {isReading ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
          {isReading ? 'Leyendo...' : invoices.length > 0 ? 'Subir otra factura' : 'Subir factura del despachante'}
        </Button>
      </CardContent>
    </Card>
  )
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
