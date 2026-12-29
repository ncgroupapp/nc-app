"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Offer } from "@/services/offers.service";
import { Edit, Trash2 } from "lucide-react";

/** One purchase (CD) with all the offers received for it, grouped by product. */
export interface OfferGroup {
  key: string;
  name: string;
  latest: string;
  providerCount: number;
  products: OfferProductGroup[];
  offers: Offer[];
}

interface OfferProductGroup {
  productId: number;
  name: string;
  code?: string;
  offers: Offer[];
}

/** Same CD written in different ways ("IMM - D196612", "I.MM - D196612") ends in the same group. */
function groupKey(name?: string): string {
  const key = (name || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return key || "SINCOMPRA";
}

function cleanName(name?: string): string {
  return (name || "").replace(/\s+/g, " ").trim() || "Sin compra";
}

/** Price in pesos, or null when the currency cannot be converted with the exchange rate. */
export function priceInPesos(offer: Offer, usdRate: number): number | null {
  const price = Number(offer.price);
  const currency = offer.currency || "UYU";
  if (currency === "UYU") return price;
  if (currency === "USD") return price * usdRate;
  return null;
}

export function isForeignProvider(offer: Offer): boolean {
  const country = (offer.provider?.country || "").trim().toUpperCase();
  return country !== "" && country !== "URUGUAY";
}

export function groupOffers(offers: Offer[]): OfferGroup[] {
  const groups = new Map<string, Offer[]>();
  for (const offer of offers) {
    const key = groupKey(offer.name);
    groups.set(key, [...(groups.get(key) || []), offer]);
  }

  return [...groups.entries()]
    .map(([key, groupOffersList]) => {
      // The most used spelling of the CD is the one shown
      const spellings = new Map<string, number>();
      for (const offer of groupOffersList) {
        const name = cleanName(offer.name);
        spellings.set(name, (spellings.get(name) || 0) + 1);
      }
      const name = [...spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];

      const products = new Map<number, OfferProductGroup>();
      for (const offer of groupOffersList) {
        const product = products.get(offer.productId) || {
          productId: offer.productId,
          name: offer.product?.name || offer.productName || "Producto",
          code: offer.product?.code,
          offers: [],
        };
        product.offers.push(offer);
        products.set(offer.productId, product);
      }

      return {
        key,
        name,
        latest: groupOffersList.reduce((max, o) => (o.createdAt > max ? o.createdAt : max), ""),
        providerCount: new Set(groupOffersList.map((o) => o.providerId)).size,
        products: [...products.values()],
        offers: groupOffersList,
      };
    })
    .sort((a, b) => b.latest.localeCompare(a.latest));
}

function money(value: number, currency: string): string {
  const amount = value.toLocaleString("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (currency === "UYU") return `$ ${amount}`;
  if (currency === "USD") return `US$ ${amount}`;
  return `${currency} ${amount}`;
}

function percent(value: number): string {
  return value.toLocaleString("es-UY", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function shortDate(value: string): string {
  if (!value) return "";
  return new Date(value).toLocaleDateString("es-UY", { day: "numeric", month: "short" });
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const pill = "inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground whitespace-nowrap";

interface OffersGroupedViewProps {
  groups: OfferGroup[];
  usdRate: number;
  onEdit: (offer: Offer) => void;
  onDelete: (id: number) => void;
}

export function OffersGroupedView({ groups, usdRate, onEdit, onDelete }: OffersGroupedViewProps) {
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <OfferGroupCard key={group.key} group={group} usdRate={usdRate} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </div>
  );
}

function OfferGroupCard({ group, usdRate, onEdit, onDelete }: { group: OfferGroup } & Omit<OffersGroupedViewProps, "groups">) {
  const multiProduct = group.products.length > 1;

  // Totals per provider, only for providers that quoted every product of the purchase
  const providerTotals = multiProduct
    ? [...new Set(group.offers.map((o) => o.providerId))]
        .map((providerId) => {
          let total = 0;
          for (const product of group.products) {
            const prices = product.offers
              .filter((o) => o.providerId === providerId)
              .map((o) => priceInPesos(o, usdRate))
              .filter((p): p is number => p !== null);
            if (prices.length === 0) return null;
            total += Math.min(...prices);
          }
          const name = group.offers.find((o) => o.providerId === providerId)?.provider?.name || "Proveedor";
          return { providerId, name, total };
        })
        .filter((t): t is { providerId: number; name: string; total: number } => t !== null)
        .sort((a, b) => a.total - b.total)
    : [];
  const saving =
    providerTotals.length >= 2 ? providerTotals[providerTotals.length - 1].total - providerTotals[0].total : 0;
  const savingPct = saving > 0 ? (saving / providerTotals[providerTotals.length - 1].total) * 100 : 0;

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span className="font-semibold">{group.name}</span>
          <span className="ml-2 text-xs text-muted-foreground">
            {multiProduct ? plural(group.products.length, "repuesto", "repuestos") : group.products[0].name}
            {" · "}
            {plural(group.offers.length, "oferta", "ofertas")}
            {group.providerCount > 1 && ` · ${group.providerCount} proveedores`}
            {group.latest && ` · ${shortDate(group.latest)}`}
          </span>
        </div>
        {saving > 0 && (
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            Ahorro {money(saving, "UYU")} ({percent(savingPct)}%)
          </span>
        )}
      </div>

      <div className="mt-3 overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_70px_130px_70px_64px] gap-2 px-2 pb-1 text-[11px] text-muted-foreground">
            <span>{multiProduct ? "Repuesto / proveedor" : "Proveedor"}</span>
            <span>Marca / origen</span>
            <span>Entrega</span>
            <span className="text-right">Precio s/IVA</span>
            <span className="text-right">Dif.</span>
            <span />
          </div>
          {group.products.map((product) => (
            <ProductOffers
              key={product.productId}
              product={product}
              showProduct={multiProduct}
              usdRate={usdRate}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      </div>

      {providerTotals.length >= 2 && (
        <div className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2 text-sm">
          <span className="text-muted-foreground">Total por proveedor (precios unitarios)</span>
          <span>
            {providerTotals.map((t, i) => (
              <span key={t.providerId}>
                {i > 0 && " · "}
                {t.name} <span className={cn(i === 0 && "font-semibold")}>{money(t.total, "UYU")}</span>
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
}

function ProductOffers({
  product,
  showProduct,
  usdRate,
  onEdit,
  onDelete,
}: {
  product: OfferProductGroup;
  showProduct: boolean;
  usdRate: number;
  onEdit: (offer: Offer) => void;
  onDelete: (id: number) => void;
}) {
  const sorted = [...product.offers].sort((a, b) => {
    const pa = priceInPesos(a, usdRate);
    const pb = priceInPesos(b, usdRate);
    if (pa === null) return 1;
    if (pb === null) return -1;
    return pa - pb;
  });
  const comparable = sorted.map((o) => priceInPesos(o, usdRate)).filter((p): p is number => p !== null);
  const best = comparable.length >= 2 ? comparable[0] : null;

  return (
    <div className={cn(showProduct && "border-t pt-1 first:border-t-0")}>
      {showProduct && (
        <div className="px-2 pt-1 text-sm font-medium">
          {product.name}
          {product.code && <span className="ml-2 text-xs font-normal text-muted-foreground">{product.code}</span>}
        </div>
      )}
      {sorted.map((offer) => {
        const pesos = priceInPesos(offer, usdRate);
        const currency = offer.currency || "UYU";
        const isBest = best !== null && pesos === best;
        const diff = best !== null && pesos !== null && pesos > best ? ((pesos - best) / best) * 100 : 0;
        const origin = [offer.brand?.trim(), offer.origin?.trim()].filter(Boolean);
        const delivery = Number(offer.delivery) || 0;

        return (
          <div
            key={offer.id}
            className={cn(
              "grid grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_70px_130px_70px_64px] items-center gap-2 rounded-md px-2 py-1.5 text-sm",
              isBest && "bg-emerald-50 dark:bg-emerald-950/40",
            )}
          >
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="truncate">{offer.provider?.name || "Proveedor"}</span>
              {isForeignProvider(offer) && <span className={pill}>{offer.provider?.country}</span>}
              <span className={pill}>{offer.quantity} u.</span>
              {offer.loadedBy && <span className={pill}>Cargó {offer.loadedBy}</span>}
            </span>
            <span className="truncate text-xs">
              {origin.length > 0 ? (
                <>
                  {origin[0]}
                  {origin[1] && <span className="ml-1 text-muted-foreground">{origin[1]}</span>}
                </>
              ) : (
                <span className="text-muted-foreground">Sin dato</span>
              )}
            </span>
            <span>
              {delivery > 0 ? (
                <span
                  className={cn(
                    pill,
                    delivery >= 15 && "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
                  )}
                >
                  {plural(delivery, "día", "días")}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">-</span>
              )}
            </span>
            <span className="text-right">
              {pesos !== null ? (
                <>
                  <span className={cn(isBest && "font-semibold")}>{money(pesos, "UYU")}</span>
                  {currency !== "UYU" && (
                    <span className="block text-[11px] text-muted-foreground">{money(Number(offer.price), currency)}</span>
                  )}
                </>
              ) : (
                <span>{money(Number(offer.price), currency)}</span>
              )}
            </span>
            <span className="text-right text-xs">
              {pesos === null ? (
                <span className="text-muted-foreground">en {currency}</span>
              ) : isBest ? (
                <span className="font-medium text-emerald-700 dark:text-emerald-300">Mejor</span>
              ) : diff > 0 ? (
                <span className="text-red-600 dark:text-red-400">+{percent(diff)}%</span>
              ) : null}
            </span>
            <span className="flex justify-end gap-0.5">
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Editar oferta" onClick={() => onEdit(offer)}>
                <Edit className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-red-500 hover:text-red-600"
                aria-label="Eliminar oferta"
                onClick={() => onDelete(offer.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
