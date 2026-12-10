import { QuotationItem } from "@/services/cotizaciones.service";

export interface QuotationTotals {
  subtotal: number;
  iva: number;
  total: number;
}

export const calcularTotales = (items: QuotationItem[] | undefined): QuotationTotals => {
  if (!items || items.length === 0) {
    return { subtotal: 0, iva: 0, total: 0 };
  }
  
  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.priceWithoutIVA) * Number(item.quantity)),
    0
  );
  
  const total = items.reduce(
    (sum, item) => sum + (Number(item.priceWithIVA) * Number(item.quantity)),
    0
  );
  
  const iva = total - subtotal;
  
  return { subtotal, iva, total };
};

/** "USD 3.190,00" for dollars, "$ 28.320,00" for pesos */
export const formatQuotationAmount = (value: number, currency?: string | null): string => {
  const amount = Number(value || 0).toLocaleString("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency === "USD" ? "USD" : "$"} ${amount}`;
};

/** The currency of a quotation: the one its items are quoted in */
export const getQuotationCurrency = (items: QuotationItem[] | undefined): string | null =>
  items?.find((item) => item.currency)?.currency ?? null;
