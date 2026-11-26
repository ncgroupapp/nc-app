"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Loader2, Package, Pencil, Trash2, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelectSearch } from "@/components/ui/multi-select-search";
import { showSnackbar } from "@/components/ui/snackbar";
import { TimePicker } from "@/components/ui/time-picker";
import { ClientPicker, PickedClient } from "@/components/facturacion/client-picker";
import { handleActionError } from "@/lib/error-handler";
import { Licitation, licitacionesService } from "@/services/licitaciones.service";
import { Product, productsService } from "@/services/products.service";

interface EditLicitationDialogProps {
  licitation: Licitation;
}

/** A product of the licitation being edited, with what the list shows */
interface EditableProduct {
  productId: number;
  name: string;
  code?: string;
  brand?: string;
  model?: string;
  quantity: number;
}

/** Joins a "yyyy-MM-dd" day and the hour of `time` into a local date. */
const joinDateTime = (day: string, time: Date | undefined) => {
  const date = new Date(`${day}T00:00:00`);
  if (time) date.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return date;
};

const productLabel = (p: Pick<Product, "name" | "code" | "stockQuantity">) =>
  `${p.name}${p.code ? ` [${p.code}]` : ""} (Stock: ${p.stockQuantity || 0})`;

/** "Editar" button in the licitation header: every field of the licitation and its requested products. */
export function EditLicitationDialog({ licitation }: EditLicitationDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [callNumber, setCallNumber] = useState("");
  const [internalNumber, setInternalNumber] = useState("");
  const [client, setClient] = useState<PickedClient | null>(null);
  const [startDay, setStartDay] = useState("");
  const [startTime, setStartTime] = useState<Date | undefined>();
  const [deadlineDay, setDeadlineDay] = useState("");
  const [deadlineTime, setDeadlineTime] = useState<Date | undefined>();
  const [products, setProducts] = useState<EditableProduct[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [searchResults, setSearchResults] = useState<Product[]>([]);

  // Start from the current data each time the dialog opens
  useEffect(() => {
    if (!open) return;
    const start = new Date(licitation.startDate);
    const deadline = new Date(licitation.deadlineDate);
    setCallNumber(licitation.callNumber ?? "");
    setInternalNumber(licitation.internalNumber ?? "");
    setClient(licitation.client ? { id: Number(licitation.client.id), name: licitation.client.name } : null);
    setStartDay(format(start, "yyyy-MM-dd"));
    setStartTime(start);
    setDeadlineDay(format(deadline, "yyyy-MM-dd"));
    setDeadlineTime(deadline);
    setProducts(
      (licitation.licitationProducts ?? []).map((lp) => ({
        productId: lp.productId,
        name: lp.product.name,
        code: (lp.product as { code?: string }).code,
        brand: lp.product.brand,
        model: lp.product.model,
        quantity: lp.quantity,
      })),
    );
    setProductSearch("");
  }, [open, licitation]);

  // Product search for the "add product" box
  useEffect(() => {
    if (!open) return;
    const timeoutId = setTimeout(async () => {
      try {
        const response = await productsService.getAll({ search: productSearch });
        setSearchResults(response.data || []);
      } catch (error) {
        console.error("Error searching products:", error);
      }
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [open, productSearch]);

  const addProduct = (product: Product) => {
    setProducts((prev) =>
      prev.some((p) => p.productId === product.id)
        ? prev
        : [
            ...prev,
            { productId: product.id, name: product.name, code: product.code, brand: product.brand, model: product.model, quantity: 1 },
          ],
    );
  };

  const removeProduct = (productId: number) => setProducts((prev) => prev.filter((p) => p.productId !== productId));

  const setQuantity = (productId: number, quantity: number) =>
    setProducts((prev) => prev.map((p) => (p.productId === productId ? { ...p, quantity: Math.max(1, quantity) } : p)));

  const handleSave = async () => {
    if (!callNumber.trim() || !client || !startDay || !deadlineDay) {
      showSnackbar("Completá el número, el cliente y las dos fechas", "error");
      return;
    }
    if (products.length === 0) {
      showSnackbar("La licitación tiene que tener al menos un producto", "error");
      return;
    }
    const start = joinDateTime(startDay, startTime);
    const deadline = joinDateTime(deadlineDay, deadlineTime);
    if (deadline <= start) {
      showSnackbar("La fecha límite tiene que ser posterior a la de inicio", "error");
      return;
    }
    try {
      setSaving(true);
      await licitacionesService.update(licitation.id, {
        callNumber: callNumber.trim(),
        ...(internalNumber.trim() ? { internalNumber: internalNumber.trim() } : {}),
        clientId: client.id,
        startDate: start.toISOString(),
        deadlineDate: deadline.toISOString(),
        products: products.map((p) => ({ productId: p.productId, quantity: p.quantity })),
      });
      showSnackbar("Licitación actualizada", "success");
      setOpen(false);
      router.refresh();
    } catch (error) {
      handleActionError(error, "No se pudo guardar la licitación");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Pencil className="mr-2 h-4 w-4" aria-hidden="true" /> Editar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[720px]">
          <DialogHeader>
            <DialogTitle>Editar licitación</DialogTitle>
            <DialogDescription>
              Cambiá los datos de la licitación y sus productos. Un producto que ya está en la cotización no se puede quitar.
            </DialogDescription>
          </DialogHeader>

          <div className="min-w-0 space-y-4">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <Label htmlFor="edit-callNumber">Número de llamado *</Label>
                <Input id="edit-callNumber" value={callNumber} onChange={(e) => setCallNumber(e.target.value)} />
              </div>
              <div className="min-w-0 space-y-2">
                <Label htmlFor="edit-internalNumber">N.º interno</Label>
                <Input
                  id="edit-internalNumber"
                  value={internalNumber}
                  onChange={(e) => setInternalNumber(e.target.value)}
                  placeholder="NC-2026-001"
                />
              </div>
            </div>

            <div className="min-w-0 space-y-2">
              <Label>Cliente *</Label>
              <div className="flex items-center gap-2">
                <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border px-3 text-sm">
                  <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{client?.name ?? "Sin cliente"}</span>
                </div>
                <ClientPicker trigger={<span>Cambiar</span>} onSelect={setClient} />
              </div>
            </div>

            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <Label>Fecha de inicio *</Label>
                <div className="flex gap-2">
                  <DatePicker
                    date={startDay ? new Date(`${startDay}T12:00:00`) : undefined}
                    setDate={(date) => setStartDay(date ? format(date, "yyyy-MM-dd") : "")}
                    className="min-w-0 flex-1"
                  />
                  <TimePicker date={startTime} setDate={setStartTime} placeholder="Hora" />
                </div>
              </div>
              <div className="min-w-0 space-y-2">
                <Label>Fecha límite *</Label>
                <div className="flex gap-2">
                  <DatePicker
                    date={deadlineDay ? new Date(`${deadlineDay}T12:00:00`) : undefined}
                    setDate={(date) => setDeadlineDay(date ? format(date, "yyyy-MM-dd") : "")}
                    className="min-w-0 flex-1"
                  />
                  <TimePicker date={deadlineTime} setDate={setDeadlineTime} placeholder="Hora" />
                </div>
              </div>
            </div>

            <div className="min-w-0 space-y-2 border-t pt-4">
              <Label>Productos solicitados *</Label>
              <MultiSelectSearch
                // Already-added products are left out: the list below shows them, and the box only adds
                options={searchResults
                  .filter((p) => !products.some((added) => added.productId === p.id))
                  .map((p) => ({ id: p.id, label: productLabel(p) }))}
                selectedValues={[]}
                onSelect={(id) => {
                  const product = searchResults.find((p) => p.id === id);
                  if (product) addProduct(product);
                }}
                onRemove={() => undefined}
                placeholder="Agregar producto..."
                searchPlaceholder="Buscar por nombre o código..."
                emptyMessage="No se encontraron productos."
                searchValue={productSearch}
                onSearchValueChange={setProductSearch}
                shouldFilter={false}
                hideTags={true}
              />

              {products.length === 0 ? (
                <div className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
                  No hay productos. Buscá y agregá al menos uno.
                </div>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-y-auto">
                  {products.map((p) => (
                    <li key={p.productId} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                      <Package className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{p.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {[p.code && `Código: ${p.code}`, [p.brand, p.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Label htmlFor={`edit-qty-${p.productId}`} className="text-sm">
                          Cantidad
                        </Label>
                        <Input
                          id={`edit-qty-${p.productId}`}
                          type="number"
                          min={1}
                          value={p.quantity}
                          onChange={(e) => setQuantity(p.productId, parseInt(e.target.value) || 1)}
                          className="w-20"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => removeProduct(p.productId)}
                        aria-label={`Quitar ${p.name}`}
                        className="text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Guardar cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
