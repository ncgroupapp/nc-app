"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Building2, ExternalLink, Trophy } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTableColumn } from "@/components/ui/data-table";
import { DataView } from "@/components/common/data-view";
import { cn } from "@/lib/utils";

interface ProductWinnersTabProps {
  winners: unknown[];
  productId: number;
}

/** An entry of the product's adjudication history, as recorded by the app or read from an ARCE acta */
interface RawWinner {
  adjudicationDate?: string;
  date?: string;
  createdAt?: string;
  status?: string;
  licitationNumber?: string;
  callNumber?: string;
  licitationId?: string | number;
  contractId?: string;
  competitorName?: string;
  providerName?: string;
  winnerName?: string;
  brand?: string;
  marca?: string;
  model?: string;
  modelo?: string;
  quantity?: number;
  totalQuantity?: number;
  unitPrice?: number;
  price?: number;
  winnerPrice?: number;
  currency?: string;
  totalPrice?: number;
  competitorPrice?: number;
  competitorBrand?: string;
  competitorRut?: string;
  /** ARCE entries: where it was read from, the buyer, the price with VAT, the acta and the buyer's material name */
  source?: string;
  sapMaterial?: string;
  buyer?: string;
  priceWithTax?: number;
  actaUrl?: string;
  material?: string;
}

interface Winner {
  key: string;
  date: string;
  purchase: string;
  winner: string;
  brand: string;
  model: string;
  quantity: number;
  /** Unit price without VAT */
  net: number | null;
  /** Unit price with VAT, when known */
  gross: number | null;
  currency: string | null;
  buyer: string | null;
  material: string | null;
  actaUrl: string | null;
  /** IMM's SAP material number, when the entry comes from an adjudication notification */
  sapMaterial: string | null;
  /** Read from an official document (ARCE acta or IMM notification): price with and without VAT both known */
  official: boolean;
  isOurs: boolean;
}

/** Our own company, to highlight the purchases we won */
const OUR_COMPANY = /NC\s*GROUP/i;

const toNumber = (value: unknown): number | null => {
  const n = typeof value === "string" ? parseFloat(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
};

const normalize = (raw: RawWinner, index: number): Winner => {
  const winner = raw.competitorName || raw.providerName || raw.winnerName || "Desconocido";
  return {
    key: `${raw.callNumber ?? raw.licitationId ?? "x"}-${index}`,
    date: raw.adjudicationDate || raw.date || raw.createdAt || "",
    purchase: String(raw.callNumber || raw.licitationNumber || raw.licitationId || "-"),
    winner,
    brand: raw.competitorBrand && raw.competitorBrand !== "N/A" ? raw.competitorBrand : raw.marca || raw.brand || "",
    model: raw.model || raw.modelo || "",
    quantity: raw.quantity || raw.totalQuantity || 0,
    net: toNumber(raw.competitorPrice ?? raw.price ?? raw.winnerPrice ?? raw.unitPrice),
    gross: toNumber(raw.priceWithTax),
    currency: raw.currency || null,
    buyer: raw.buyer || null,
    material: raw.material || null,
    actaUrl: raw.actaUrl || null,
    sapMaterial: raw.sapMaterial || null,
    official: toNumber(raw.priceWithTax) !== null,
    isOurs: OUR_COMPANY.test(winner),
  };
};

const formatMoney = (amount: number | null, currency: string | null) => {
  if (amount === null) return "—";
  const number = amount.toLocaleString("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${number}` : number;
};

/** A date saved without a time (midnight UTC, as the ARCE actas give it) is that calendar day, not the evening before in Uruguay */
const parseDate = (value: string) => {
  const dayOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})(T00:00:00(\.000)?Z)?$/);
  return dayOnly ? new Date(Number(dayOnly[1]), Number(dayOnly[2]) - 1, Number(dayOnly[3])) : new Date(value);
};

const formatDate = (value: string, pattern = "dd/MM/yyyy") => {
  if (!value) return "-";
  try {
    return format(parseDate(value), pattern, { locale: es });
  } catch {
    return value;
  }
};

const shortName = (name: string) => name.replace(/\s+(SOCIEDAD ANONIMA|S\.?\s?A\.?|SAS|SRL\.?|S\.R\.L\.?|LTDA\.?)$/i, "").trim();

function SummaryTile({ label, value, hint, tone = "plain" }: { label: string; value: string; hint?: string; tone?: "dark" | "ours" | "plain" }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-2xl p-4",
        tone === "dark" && "bg-[linear-gradient(120deg,var(--brand-navy)_55%,var(--brand-blue))] text-white",
        tone === "ours" && "border border-sky-200 bg-sky-50 text-brand-blue",
        tone === "plain" && "border bg-card",
      )}
    >
      <span className={cn("text-sm", tone === "dark" ? "text-white/75" : tone === "ours" ? "text-brand-blue" : "text-muted-foreground")}>{label}</span>
      <span className="text-2xl font-extrabold tabular-nums">{value}</span>
      {hint && <span className={cn("text-xs", tone === "dark" ? "text-white/75" : tone === "ours" ? "text-brand-blue" : "text-muted-foreground")}>{hint}</span>}
    </div>
  );
}

export function ProductWinnersTab({ winners = [] }: ProductWinnersTabProps) {
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const limit = 10;

  // Newest first
  const entries = useMemo(
    () =>
      (Array.isArray(winners) ? (winners as RawWinner[]) : [])
        .map(normalize)
        .sort((a, b) => (b.date || "").localeCompare(a.date || "")),
    [winners],
  );

  const filteredData = useMemo(() => {
    if (!searchTerm) return entries;
    const lowerSearch = searchTerm.toLowerCase();
    return entries.filter((item) =>
      [item.purchase, item.winner, item.brand, item.model, item.buyer, item.material].filter(Boolean).join(" ").toLowerCase().includes(lowerSearch),
    );
  }, [entries, searchTerm]);

  const paginatedData = useMemo(() => filteredData.slice((page - 1) * limit, page * limit), [filteredData, page]);
  const totalPages = Math.ceil(filteredData.length / limit) || 1;

  // Summary and chart use the prices in the currency of the latest adjudication, so amounts are comparable
  const priced = entries.filter((e) => e.net !== null);
  const latest = priced[0];
  const sameCurrency = latest ? priced.filter((e) => e.currency === latest.currency) : [];
  const latestYear = latest ? parseDate(latest.date).getFullYear() : null;
  const yearRows = sameCurrency.filter((e) => parseDate(e.date).getFullYear() === latestYear);
  const yearMin = yearRows.length ? Math.min(...yearRows.map((e) => e.net as number)) : null;
  const yearMax = yearRows.length ? Math.max(...yearRows.map((e) => e.net as number)) : null;
  const ours = sameCurrency.find((e) => e.isOurs);
  const years = entries.map((e) => parseDate(e.date).getFullYear()).filter(Number.isFinite);
  const suppliers = new Set(entries.map((e) => e.winner)).size;
  // Only the acta prices are known to be without VAT; prices typed in the app don't say
  const allFromActas = sameCurrency.length > 0 && sameCurrency.every((e) => e.official);
  const taxNote = allFromActas ? "sin IVA · " : "";
  const unitsInYear = yearRows.reduce((s, e) => s + e.quantity, 0);
  const firstYear = years.length ? Math.min(...years) : null;
  const lastYear = years.length ? Math.max(...years) : null;
  const yearSpan = firstYear === null ? "" : firstYear === lastYear ? String(firstYear) : `${firstYear} a ${lastYear}`;
  const chart = sameCurrency.slice(0, 12).reverse();
  const chartMax = Math.max(...chart.map((e) => e.net as number), 1);
  const fromActas = entries.some((e) => e.official);
  const hasActas = entries.some((e) => e.actaUrl);
  const hasNotifications = entries.some((e) => e.sapMaterial);

  const hasBrandOrModel = entries.some((e) => e.brand || e.model);

  const allColumns: DataTableColumn<Winner>[] = [
    {
      key: "fecha",
      header: "Fecha",
      className: "w-[96px]",
      render: (w) => <span className="text-sm text-muted-foreground">{formatDate(w.date)}</span>,
    },
    {
      key: "compra",
      header: "Compra",
      className: "min-w-[150px] whitespace-normal",
      render: (w) => (
        <div className="flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold">{w.purchase}</span>
            {w.actaUrl && (
              <a href={w.actaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-brand-blue hover:underline">
                Ver acta <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
            {w.sapMaterial && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Notificación IMM · SAP {w.sapMaterial}</span>}
          </span>
          {(w.buyer || w.material) && <span className="text-xs text-muted-foreground">{[w.buyer, w.material].filter(Boolean).join(" · ")}</span>}
        </div>
      ),
    },
    {
      key: "ganador",
      header: "Ganador",
      className: "min-w-[130px] whitespace-normal",
      render: (w) => (
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-2">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className={cn("text-sm font-semibold", w.isOurs && "text-brand-blue")}>{w.winner}</span>
          </span>
          {w.isOurs && <Badge className="ml-5 w-fit bg-brand-blue text-white">Nosotros</Badge>}
        </div>
      ),
    },
    {
      key: "marca_modelo",
      header: "Marca / Modelo",
      render: (w) => (
        <div className="flex flex-col text-sm">
          <span className="font-medium">{w.brand || "-"}</span>
          {w.model && <span className="text-xs text-muted-foreground">{w.model}</span>}
        </div>
      ),
    },
    {
      key: "cantidad",
      header: "Cant.",
      className: "text-right",
      render: (w) => <span className="font-mono text-sm tabular-nums">{w.quantity}</span>,
    },
    {
      key: "sin_iva",
      header: fromActas ? "Sin IVA" : "Precio unit.",
      className: "text-right",
      render: (w) => <span className="font-mono text-sm font-bold tabular-nums">{formatMoney(w.net, w.currency)}</span>,
    },
    {
      key: "con_iva",
      header: "Con IVA",
      className: "text-right",
      render: (w) => <span className="font-mono text-sm tabular-nums text-muted-foreground">{formatMoney(w.gross, w.currency)}</span>,
    },
  ];
  // The ARCE actas carry no brand or model: drop that column when no entry has one.
  // Without acta entries there is no price with VAT to show.
  const columns = allColumns.filter((c) => (c.key !== "marca_modelo" || hasBrandOrModel) && (c.key !== "con_iva" || fromActas));

  return (
    <Card className="overflow-hidden border bg-card shadow-sm">
      <CardHeader className="px-6 pb-4 pt-6">
        <CardTitle className="flex items-center gap-2 text-xl">
          <Trophy className="h-5 w-5 text-yellow-500" aria-hidden="true" />
          Historial de Ganadores
        </CardTitle>
        <CardDescription>Quién ganó cada compra de este producto y a qué precio, incluidas las adjudicaciones de la Intendencia de Montevideo leídas de las actas de ARCE</CardDescription>
      </CardHeader>
      <CardContent className="@container space-y-6 px-6 pb-6">
        {latest && (
          <>
            {/* Columns follow the width of the tab, not the window: the tab sits beside the product card */}
            <section aria-label="Resumen de precios" className="grid gap-3 @lg:grid-cols-2 @5xl:grid-cols-4">
              <SummaryTile
                tone="dark"
                label="Última adjudicación"
                value={formatMoney(latest.net, latest.currency)}
                hint={`${taxNote}${shortName(latest.winner)} · ${formatDate(latest.date)}`}
              />
              <SummaryTile
                label={`Rango ${latestYear}${allFromActas ? " (sin IVA)" : ""}`}
                value={yearMin === yearMax ? formatMoney(yearMin, latest.currency) : `${formatMoney(yearMin, latest.currency)} – ${(yearMax as number).toLocaleString("es-UY", { minimumFractionDigits: 2 })}`}
                hint={`${yearRows.length} ${yearRows.length === 1 ? "compra" : "compras"} · ${unitsInYear.toLocaleString("es-UY")} ${unitsInYear === 1 ? "unidad" : "unidades"}`}
              />
              {ours ? (
                <SummaryTile tone="ours" label="Tu última adjudicación" value={formatMoney(ours.net, ours.currency)} hint={`${ours.official ? "sin IVA · " : ""}${ours.quantity} u. · ${formatDate(ours.date)} · ${ours.purchase}`} />
              ) : (
                <SummaryTile tone="ours" label="Tu última adjudicación" value="—" hint="No ganaste ninguna de estas compras" />
              )}
              <SummaryTile
                label="Compras registradas"
                value={String(entries.length)}
                hint={`${yearSpan ? `${yearSpan} · ` : ""}${suppliers} ${suppliers === 1 ? "proveedor" : "proveedores"}`}
              />
            </section>

            {chart.length > 1 && (
              <section aria-label="Evolución del precio" className="rounded-2xl border p-5">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-bold">
                    Precio unitario adjudicado{latest.currency || allFromActas ? ` (${[latest.currency, allFromActas ? "sin IVA" : ""].filter(Boolean).join(" ")})` : ""}
                  </h3>
                  <span className="flex gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-blue" aria-hidden="true" />NC GROUP</span>
                    <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-slate-300" aria-hidden="true" />Otros proveedores</span>
                  </span>
                </div>
                <div
                  role="img"
                  aria-label={`Precio por compra: ${chart.map((e) => `${formatDate(e.date, "MMM yyyy")} ${shortName(e.winner)} ${formatMoney(e.net, e.currency)}`).join("; ")}`}
                  className="flex h-52 items-end gap-3 border-b px-1 sm:gap-5"
                >
                  {chart.map((e) => (
                    <div key={e.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                      <span className="text-xs font-bold tabular-nums">{(e.net as number).toLocaleString("es-UY", { minimumFractionDigits: 2 })}</span>
                      <div
                        className={cn("w-full max-w-[72px] rounded-t-lg", e.isOurs ? "bg-brand-blue" : "bg-slate-300")}
                        style={{ height: `${Math.max(4, ((e.net as number) / chartMax) * 160)}px` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex gap-3 px-1 sm:gap-5">
                  {chart.map((e) => (
                    <div key={e.key} className="flex flex-1 flex-col items-center text-center">
                      <span className="text-xs font-semibold capitalize">{formatDate(e.date, "MMM yyyy")}</span>
                      <span className="line-clamp-1 text-[11px] text-muted-foreground">{shortName(e.winner)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        <DataView
          data={paginatedData}
          columns={columns}
          emptyMessage="No se encontraron resultados en el historial de ganadores."
          search={{
            placeholder: "Buscar por compra, ganador, marca...",
            onSearch: (q) => {
              setSearchTerm(q);
              setPage(1);
            },
            value: searchTerm,
          }}
          pagination={{
            page,
            limit,
            total: filteredData.length,
            totalPages,
            onPageChange: setPage,
          }}
        />

        {(hasActas || hasNotifications) && (
          <p className="text-xs text-muted-foreground">
            Fuente de las compras de la IMM:{" "}
            {[hasActas && "actas de adjudicación publicadas por ARCE", hasNotifications && "notificaciones de adjudicación de la IMM (con N° de material SAP)"].filter(Boolean).join(" y ")}.
            {" "}Moneda y precio con IVA tomados de cada documento.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
