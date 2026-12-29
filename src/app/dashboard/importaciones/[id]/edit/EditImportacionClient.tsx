'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { ImportacionForm } from '../../../../../components/importaciones/importacion-form'
import { showSnackbar } from '@/components/ui/snackbar'

import { importacionesService } from '@/services/importaciones.service'
import { handleActionError } from '@/lib/error-handler'
import { useImportacionesStore } from '@/stores/importaciones/importacionesStore'
import { Importacion, CreateImportacionForm } from '@/types/importacion'

interface EditImportacionClientProps {
  importacion: Importacion
}

export function EditImportacionClient({ importacion }: EditImportacionClientProps) {
  const router = useRouter()
  const { updateImportacion } = useImportacionesStore()
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (data: CreateImportacionForm, brokerInvoices: File[]) => {
    setIsLoading(true)
    try {
      await updateImportacion(importacion.id.toString(), data)
      let failed = 0
      for (const file of brokerInvoices) {
        await importacionesService.uploadDocument(importacion.id, 'factura_despachante', file).catch(() => { failed++ })
      }
      if (failed > 0) showSnackbar('Los datos se guardaron, pero no el PDF. Subilo desde Documentos', 'error')
      else showSnackbar('Importación actualizada correctamente', 'success')
      router.push(`/dashboard/importaciones/${importacion.id}`)
      router.refresh()
    } catch (error: unknown) {
      console.error('Error updating importacion:', error)
      handleActionError(error, 'Error al actualizar la importación')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <FadeIn direction="none">
        <PageHeader
          title={`Editar Importación ${importacion.folder}`}
          subtitle="Modificá los datos y costos de esta importación"
          backButton
        />
      </FadeIn>

      <FadeIn delay={100}>
        <ImportacionForm
          defaultValues={importacion}
          defaultProveedor={importacion.provider}
          onSubmit={handleSubmit}
          isLoading={isLoading}
        />
      </FadeIn>
    </div>
  )
}
