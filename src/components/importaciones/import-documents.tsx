'use client'

import { useRef, useState } from 'react'
import { FileText, FileUp, Loader2, Trash2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { showSnackbar } from '@/components/ui/snackbar'
import { PdfPreviewDialog, PdfRequest } from '@/components/remitos/pdf-preview-dialog'
import { useConfirm } from '@/hooks/use-confirm'
import { handleActionError } from '@/lib/error-handler'
import { ImportDocument, ImportDocumentType, importacionesService } from '@/services/importaciones.service'

const SECTIONS: { type: ImportDocumentType; title: string }[] = [
  { type: 'factura_despachante', title: 'Facturas del despachante' },
  { type: 'factura_mercaderia', title: 'Facturas de la mercadería' },
  { type: 'otro', title: 'Otros documentos' },
]

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

interface ImportDocumentsProps {
  importId: number
  /** null while loading */
  documents: ImportDocument[] | null
  onChange: (update: (documents: ImportDocument[]) => ImportDocument[]) => void
}

export function ImportDocuments({ importId, documents, onChange }: ImportDocumentsProps) {
  const { confirm } = useConfirm()
  const inputRef = useRef<HTMLInputElement>(null)
  const targetType = useRef<ImportDocumentType>('otro')
  const [uploading, setUploading] = useState<ImportDocumentType | null>(null)
  const [preview, setPreview] = useState<PdfRequest | null>(null)

  const upload = async (files: File[]) => {
    const type = targetType.current
    setUploading(type)
    try {
      for (const file of files) {
        const saved = await importacionesService.uploadDocument(importId, type, file)
        onChange((current) => [...current, saved])
      }
      showSnackbar(files.length === 1 ? 'PDF guardado en la carpeta' : 'PDF guardados en la carpeta', 'success')
    } catch (error) {
      handleActionError(error, 'No se pudo guardar el PDF')
    } finally {
      setUploading(null)
    }
  }

  const remove = async (document: ImportDocument) => {
    const accepted = await confirm({
      title: 'Eliminar PDF',
      message: `Se va a eliminar "${document.fileName}" de la carpeta. No se puede deshacer.`,
      confirmText: 'Eliminar',
      variant: 'destructive',
    })
    if (!accepted) return
    try {
      await importacionesService.deleteDocument(importId, document.id)
      onChange((current) => current.filter((item) => item.id !== document.id))
      showSnackbar('PDF eliminado', 'success')
    } catch (error) {
      handleActionError(error, 'No se pudo eliminar el PDF')
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3 border-b bg-muted/30">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <FileText className="size-5" />
          Documentos
          <Badge variant="outline">{documents?.length ?? 0}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 space-y-5">
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length > 0) void upload(files)
          }}
        />
        {SECTIONS.map(({ type, title }) => {
          const items = documents?.filter((document) => document.type === type) ?? []
          return (
            <div key={type} className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-sm font-medium">{title}</h4>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={uploading !== null || documents === null}
                  onClick={() => {
                    targetType.current = type
                    inputRef.current?.click()
                  }}
                >
                  {uploading === type ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
                  {uploading === type ? 'Subiendo...' : 'Subir PDF'}
                </Button>
              </div>
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground">{documents === null ? 'Cargando...' : 'Sin PDF cargados'}</p>
              ) : (
                items.map((document) => (
                  <div key={document.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                    <button
                      type="button"
                      className="min-w-0 text-left hover:underline"
                      onClick={() =>
                        setPreview({
                          title: document.fileName,
                          fileName: document.fileName,
                          load: () => importacionesService.getDocumentFile(importId, document.id),
                        })
                      }
                    >
                      <span className="block truncate text-sm font-medium">{document.fileName}</span>
                      <span className="text-xs text-muted-foreground">{formatSize(document.fileSize)}</span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Eliminar ${document.fileName}`}
                      className="text-destructive hover:text-destructive"
                      onClick={() => remove(document)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          )
        })}
      </CardContent>
      <PdfPreviewDialog request={preview} onClose={() => setPreview(null)} />
    </Card>
  )
}
