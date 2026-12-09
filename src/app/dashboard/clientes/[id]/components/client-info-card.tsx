"use client";

import { Calendar, ExternalLink, FileText, Mail, MapPin, Phone } from "lucide-react";
import { format, isValid } from "date-fns";
import { es } from "date-fns/locale";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Cliente } from "@/types";

interface ClientInfoCardProps {
  client: Cliente;
}

/** Non-empty values, without repeats (the same email in two contacts shows once) */
const unique = (values: Array<string | undefined>) =>
  [...new Set(values.map((v) => (v ?? "").trim()).filter((v) => v && !/^(s\/?d|-+)$/i.test(v)))];

function InfoRow({ icon: Icon, label, children }: { icon: typeof Mail; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="flex min-w-0 flex-col">
        <span className="text-xs font-semibold uppercase text-muted-foreground">{label}</span>
        {children}
      </div>
    </div>
  );
}

export function ClientInfoCard({ client }: ClientInfoCardProps) {
  const created = client.createdAt ?? client.created_at;
  const createdAt = created && isValid(new Date(created)) ? format(new Date(created), "PPP", { locale: es }) : null;

  // The data is saved in the client's contacts; the client's own fields are older and usually empty
  const contacts = client.contacts ?? [];
  const emails = unique([client.email, ...contacts.map((c) => c.email)]);
  const phones = unique([client.phone, ...contacts.map((c) => c.phone)]);
  const addresses = unique([client.address, ...contacts.map((c) => c.address)]);

  // The map looks the client up by name plus the first address with a street number: the saved streets
  // carry no city, and some "addresses" are sections ("Compras", "Almacén 11")
  const street = addresses.find((a) => /[a-zA-Z].*\d|\d.*[a-zA-Z]/.test(a) && !/almac[eé]n|dep[oó]sito/i.test(a));
  const mapQuery = street ? `${client.name.trim()}, ${street}, Uruguay` : `${client.name.trim()}, Uruguay`;
  const mapEmbed = `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=15&output=embed`;
  const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg font-semibold">Información del Cliente</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-4">
          <InfoRow icon={FileText} label="RUT">
            <span className="text-sm font-medium">{client.identifier || "Sin RUT cargado"}</span>
          </InfoRow>

          {emails.length > 0 && (
            <InfoRow icon={Mail} label="Correo electrónico">
              {emails.map((email) => (
                <a key={email} href={`mailto:${email}`} className="break-all text-sm font-medium text-brand-blue hover:underline">
                  {email}
                </a>
              ))}
            </InfoRow>
          )}

          {phones.length > 0 && (
            <InfoRow icon={Phone} label="Teléfono">
              {phones.map((phone) => (
                <a key={phone} href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-sm font-medium hover:underline">
                  {phone}
                </a>
              ))}
            </InfoRow>
          )}

          <InfoRow icon={MapPin} label="Dirección">
            {addresses.length > 0 ? (
              addresses.map((address) => (
                <span key={address} className="text-sm font-medium">{address}</span>
              ))
            ) : (
              <span className="text-sm text-muted-foreground">Sin dirección cargada</span>
            )}
          </InfoRow>

          {createdAt && (
            <InfoRow icon={Calendar} label="Registrado el">
              <span className="text-sm font-medium">{createdAt}</span>
            </InfoRow>
          )}
        </div>

        <section aria-label="Ubicación" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase text-muted-foreground">Ubicación</span>
            <a href={mapLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-brand-blue hover:underline">
              Abrir en Google Maps <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <iframe
            title={`Ubicación de ${client.name}`}
            src={mapEmbed}
            className="h-56 w-full rounded-xl border"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          {!street && (
            <p className="text-xs text-muted-foreground">Ubicación buscada por el nombre del cliente. Cargá la dirección en un contacto para que sea exacta.</p>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
