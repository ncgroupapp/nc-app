'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { FadeIn } from '@/components/common/fade-in'
import { PageHeader } from '@/components/common/page-header'
import { ImportacionForm } from '@/components/importaciones/importacion-form'
import { showSnackbar } from '@/components/ui/snackbar'

import { importacionesService } from '@/services/importaciones.service'
import { handleActionError } from '@/lib/error-handler'
import { useImportacionesStore } from '@/stores/importaciones/importacionesStore'
import { CreateImportacionForm } from '@/types/importacion'

export default function NuevaImportacionPage() {
  const router = useRouter()
  const { createImportacion } = useImportacionesStore()
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (data: CreateImportacionForm, brokerInvoices: File[]) => {
    setIsLoading(true)
    try {
      const created = await createImportacion(data)
      let failed = 0
      for (const file of brokerInvoices) {
        await importacionesService.uploadDocument(created.id, 'factura_despachante', file).catch(() => { failed++ })
      }
      if (failed > 0) showSnackbar('La carpeta se creó, pero no se pudo guardar el PDF. Subilo desde Documentos', 'error')
      else showSnackbar(`Carpeta ${created.folder} creada`, 'success')
      router.push(`/dashboard/importaciones/${created.id}`)
    } catch (error: unknown) {
      console.error('Error creating importacion:', error)
      handleActionError(error, 'Error al crear la importación')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <FadeIn direction="none">
        <PageHeader
          title="Nueva Importación"
          subtitle="Registrá una nueva importación con todos sus costos asociados"
          backButton
        />
      </FadeIn>

      <FadeIn delay={100}>
        <ImportacionForm onSubmit={handleSubmit} isLoading={isLoading} />
      </FadeIn>
    </div>
  )
}
