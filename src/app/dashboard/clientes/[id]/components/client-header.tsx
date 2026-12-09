"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ClientLogo } from "@/components/clientes/client-logo";
import { Cliente } from "@/types";

interface ClientHeaderProps {
  client: Cliente;
}

export function ClientHeader({ client }: ClientHeaderProps) {
  const router = useRouter();

  return (
    <div className="flex items-center gap-4">
      <Button
        variant="outline"
        size="icon"
        onClick={() => router.back()}
        aria-label="Volver"
        className="h-9 w-9 shrink-0 rounded-full"
      >
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <div className="flex min-w-0 items-center gap-4 rounded-2xl border bg-card p-3 pr-6 shadow-xs">
        <ClientLogo client={client} className="h-16 w-24 rounded-xl border bg-white p-1.5 sm:h-20 sm:w-32" />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-brand-navy sm:text-3xl">{client.name}</h1>
          <p className="mt-1 font-medium text-muted-foreground">{client.identifier ? `RUT ${client.identifier}` : "Sin RUT cargado"}</p>
        </div>
      </div>
    </div>
  );
}
