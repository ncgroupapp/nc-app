import { notFound } from 'next/navigation'
import { BankAccountView } from '@/components/bancos/bank-account'

export default async function BancoCuentaPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  return <BankAccountView id={id} />
}
