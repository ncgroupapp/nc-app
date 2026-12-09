"use client";

import { FadeIn } from "@/components/common/fade-in";
import { SearchInput } from "@/components/common/search-input";
import { OfferForm, OfferPrefill } from "@/components/ofertas/offer-form";
import {
  groupOffers,
  isForeignProvider,
  OffersGroupedView,
} from "@/components/ofertas/offers-grouped-view";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable, DataTableColumn } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MultiSelectSearch } from "@/components/ui/multi-select-search";
import { Skeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/hooks/use-confirm";
import { useDebounce } from "@/hooks/use-debounce";
import {
  CreateOfferDto,
  Offer,
  offersService,
} from "@/services/offers.service";
import { Product, productsService } from "@/services/products.service";
import { proveedoresService } from "@/services/proveedores.service";
import { Proveedor } from "@/types";
import {
  Calendar,
  DollarSign,
  Edit,
  LayoutList,
  Package,
  Plus,
  Search,
  Table2,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

/** How many offers are loaded at most for the grouped view and the summary */
const ALL_OFFERS_LIMIT = 2000;
const GROUPS_PER_PAGE = 15;
const DEFAULT_USD_RATE = 40;
const USD_RATE_STORAGE_KEY = "ofertas-tipo-cambio";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type QuickFilter = "semana" | "varios" | "exterior";

const QUICK_FILTERS: Array<{ id: QuickFilter; label: string }> = [
  { id: "semana", label: "Esta semana" },
  { id: "varios", label: "Varios proveedores" },
  { id: "exterior", label: "Del exterior" },
];

export default function OfertasPage() {
  const { confirm } = useConfirm();
  const [ofertas, setOfertas] = useState<Offer[]>([]);
  const [productos, setProductos] = useState<Product[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const [selectedProducts, setSelectedProducts] = useState<number[]>([]);
  const [selectedProviders, setSelectedProviders] = useState<number[]>([]);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [productSearch, setProductSearch] = useState("");
  const debouncedProductSearch = useDebounce(productSearch, 300);

  const [providerSearch, setProviderSearch] = useState("");
  const debouncedProviderSearch = useDebounce(providerSearch, 300);

  // Dialog states
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);
  const [prefill, setPrefill] = useState<OfferPrefill | null>(null);

  // Grouped view: every offer matching the filters, grouped by purchase (CD)
  const [view, setView] = useState<"grupos" | "tabla">("grupos");
  const [allOffers, setAllOffers] = useState<Offer[]>([]);
  const [allTotal, setAllTotal] = useState(0);
  const [loadingAll, setLoadingAll] = useState(true);
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>([]);
  const [visibleGroups, setVisibleGroups] = useState(GROUPS_PER_PAGE);
  const [usdRate, setUsdRate] = useState(DEFAULT_USD_RATE);
  const [usdRateText, setUsdRateText] = useState(String(DEFAULT_USD_RATE));

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(USD_RATE_STORAGE_KEY));
    if (saved > 0) {
      setUsdRate(saved);
      setUsdRateText(String(saved));
    }
  }, []);

  const handleUsdRateChange = (text: string) => {
    setUsdRateText(text);
    const value = Number(text.replace(",", "."));
    if (value > 0) {
      setUsdRate(value);
      window.localStorage.setItem(USD_RATE_STORAGE_KEY, String(value));
    }
  };

  const fetchAllOffers = async () => {
    try {
      setLoadingAll(true);
      const res = await offersService.getAll({
        page: 1,
        limit: ALL_OFFERS_LIMIT,
        search: debouncedSearchTerm,
        productId: selectedProducts.length > 0 ? selectedProducts : undefined,
        providerId: selectedProviders.length > 0 ? selectedProviders : undefined,
      });
      setAllOffers(res.data || []);
      setAllTotal(res.meta?.total ?? res.data?.length ?? 0);
    } catch (err) {
      console.error("Error loading offers:", err);
      toast.error("Error", {
        description: "Error al cargar las ofertas. Por favor, intente nuevamente.",
      });
    } finally {
      setLoadingAll(false);
    }
  };

  useEffect(() => {
    fetchAllOffers();
    setVisibleGroups(GROUPS_PER_PAGE);
  }, [debouncedSearchTerm, selectedProducts, selectedProviders]);

  const weekAgo = useMemo(() => new Date(Date.now() - WEEK_MS).toISOString(), [allOffers]);
  const allGroups = useMemo(() => groupOffers(allOffers), [allOffers]);
  const summary = useMemo(
    () => ({
      thisWeek: allOffers.filter((o) => o.createdAt >= weekAgo).length,
      compared: allGroups.filter((g) => g.providerCount > 1).length,
      providers: new Set(allOffers.map((o) => o.providerId)).size,
    }),
    [allOffers, allGroups, weekAgo],
  );
  const filteredGroups = useMemo(
    () =>
      allGroups.filter(
        (g) =>
          (!quickFilters.includes("semana") || g.latest >= weekAgo) &&
          (!quickFilters.includes("varios") || g.providerCount > 1) &&
          (!quickFilters.includes("exterior") || g.offers.some(isForeignProvider)),
      ),
    [allGroups, quickFilters, weekAgo],
  );

  const toggleQuickFilter = (id: QuickFilter) => {
    setQuickFilters((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]));
    setVisibleGroups(GROUPS_PER_PAGE);
  };

  // "Cargar oferta" from a licitation's cost comparison lands here with the CD, product and quantity
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const productId = Number(params.get("productId"));
    if (params.get("nuevaOferta") !== "1" || !productId) return;
    setPrefill({
      name: params.get("cd") || "",
      productId,
      productName: params.get("producto") || "",
      quantity: Number(params.get("cantidad")) || 1,
    });
    setEditingOffer(null);
    setIsDialogOpen(true);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const fetchOffers = async (page: number) => {
    try {
      setLoading(true);
      const filters = {
        page,
        limit: pagination.limit,
        search: debouncedSearchTerm,
        productId: selectedProducts.length > 0 ? selectedProducts : undefined,
        providerId:
          selectedProviders.length > 0 ? selectedProviders : undefined,
      };
      const ofertasRes = await offersService.getAll(filters);
      setOfertas(ofertasRes.data || []);
      if (ofertasRes.meta) {
        setPagination({
          page: ofertasRes.meta.page,
          limit: ofertasRes.meta.limit,
          total: ofertasRes.meta.total,
          totalPages: ofertasRes.meta.lastPage,
        });
      }
    } catch (err) {
      console.error("Error loading data:", err);
      toast.error("Error", {
        description:
          "Error al cargar los datos. Por favor, intente nuevamente.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOffers(1);
  }, [debouncedSearchTerm, selectedProducts, selectedProviders]);

  // Dynamically load products for filters
  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const isSearching = debouncedProductSearch.trim().length > 0;
        const productsRes = await productsService.getAll({
          search: isSearching ? debouncedProductSearch : undefined,
          limit: isSearching ? 20 : 5,
        });
        setProductos(productsRes.data || []);
      } catch (err) {
        console.error("Error loading products:", err);
      }
    };
    fetchProducts();
  }, [debouncedProductSearch]);

  // Dynamically load providers for filters
  useEffect(() => {
    const fetchProviders = async () => {
      try {
        const isSearching = debouncedProviderSearch.trim().length > 0;
        const providersRes = await proveedoresService.getAll({
          search: isSearching ? debouncedProviderSearch : undefined,
          limit: isSearching ? 20 : 5,
        });
        setProveedores(providersRes.data || []);
      } catch (err) {
        console.error("Error loading providers:", err);
      }
    };
    fetchProviders();
  }, [debouncedProviderSearch]);

  const handleSubmit = async (data: CreateOfferDto) => {
    try {
      setSubmitting(true);
      if (editingOffer) {
        await offersService.update(editingOffer.id, data);
        toast.success("Éxito", {
          description: "Oferta actualizada correctamente",
        });
      } else {
        await offersService.create(data);
        toast.success("Éxito", {
          description: "Oferta creada correctamente",
        });
      }
      setIsDialogOpen(false);
      fetchOffers(pagination.page);
      fetchAllOffers();
    } catch (err) {
      console.error("Error saving offer:", err);
      toast.error("Error", {
        description: "Error al guardar la oferta. Verifique los datos.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingOffer(null);
    setPrefill(null);
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (offer: Offer) => {
    setEditingOffer(offer);
    setPrefill(null);
    setIsDialogOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (
      !(await confirm({
        title: "Eliminar Oferta",
        message: "¿Está seguro de eliminar esta oferta?",
        variant: "destructive",
      }))
    )
      return;

    try {
      await offersService.delete(id);
      toast.success("Éxito", {
        description: "Oferta eliminada correctamente",
      });
      fetchOffers(pagination.page);
      fetchAllOffers();
    } catch (err) {
      console.error("Error deleting offer:", err);
      toast.error("Error", {
        description: "Error al eliminar la oferta",
      });
    }
  };

  const columns: DataTableColumn<Offer>[] = [
    {
      key: "id",
      header: "ID",
      accessorKey: "id",
      className: "w-12 text-center text-sm text-muted-foreground",
    },
    {
      key: "name",
      header: "Nombre CD",
      accessorKey: "name",
      className: "font-medium",
    },
    {
      key: "productName",
      header: "Producto",
      render: (row) => row.product?.name,
    },
    {
      key: "productCode",
      header: "Número de Pieza",
      render: (row) => row.product?.code || "-",
    },
    {
      key: "productBrand",
      header: "Marca",
      render: (row) => row.product?.brand || "-",
    },
    {
      key: "providerName",
      header: "Proveedor",
      render: (row) => row.provider?.name,
    },
    { key: "quantity", header: "Cantidad", accessorKey: "quantity" },
    {
      key: "price",
      header: "Precio Unit. (S/IVA)",
      render: (row) =>
        `${row.currency || "CLP"} $${Number(row.price).toFixed(2)}`,
    },
    {
      key: "priceWithIva",
      header: "Precio Unit. (C/IVA)",
      render: (row) => {
        const iva = row.iva ?? 22;
        const priceWithIva = Number(row.price) * (1 + iva / 100);
        return `${row.currency || "CLP"} $${priceWithIva.toFixed(2)}`;
      },
    },
    {
      key: "total",
      header: "Total (C/IVA)",
      render: (row) => {
        const iva = row.iva ?? 22;
        const priceWithIva = Number(row.price) * (1 + iva / 100);
        return `${row.currency || "CLP"} $${(priceWithIva * Number(row.quantity)).toFixed(2)}`;
      },
      className: "font-bold",
    },

    {
      key: "delivery",
      header: "Entrega (días)",
      render: (row) => (
        <div className="flex items-center text-sm text-muted-foreground">
          <Calendar className="mr-2 h-3 w-3" />
          {row.delivery
            ? `${row.delivery} día${row.delivery > 1 ? "s" : ""}`
            : "-"}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Acciones",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end space-x-2">
          <Button
            variant="outline"
            size="icon"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenEdit(row);
            }}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="text-red-500 hover:text-red-600"
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(row.id);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <FadeIn direction="none">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              Gestión de Ofertas
            </h1>
            <p className="text-muted-foreground">
              Agrupadas por compra, para comparar precios de un vistazo
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-sm text-muted-foreground">
              <DollarSign className="h-4 w-4" aria-hidden="true" />
              <span className="whitespace-nowrap">US$ 1 = $</span>
              <Input
                aria-label="Tipo de cambio del dólar en pesos"
                inputMode="decimal"
                value={usdRateText}
                onChange={(e) => handleUsdRateChange(e.target.value)}
                className="h-7 w-16 px-2 text-right"
              />
            </label>
            <Button onClick={handleOpenCreate}>
              <Plus className="mr-2 h-4 w-4" />
              Nueva Oferta
            </Button>
          </div>
        </div>
      </FadeIn>

      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        {[
          { label: "Ofertas cargadas", value: allTotal, icon: Package },
          { label: "Esta semana", value: summary.thisWeek, icon: Calendar },
          { label: "Compras comparadas", value: summary.compared, icon: LayoutList, hint: "con 2 o más proveedores" },
          { label: "Proveedores", value: summary.providers, icon: Users },
        ].map((kpi, i) => (
          <FadeIn key={kpi.label} delay={100 + i * 50}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{kpi.label}</CardTitle>
                <kpi.icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {loadingAll ? (
                  <div className="h-8 w-12 pt-1">
                    <Skeleton className="h-full w-full" />
                  </div>
                ) : (
                  <div className="text-2xl font-bold">{kpi.value.toLocaleString("es-UY")}</div>
                )}
                {kpi.hint && <p className="text-xs text-muted-foreground">{kpi.hint}</p>}
              </CardContent>
            </Card>
          </FadeIn>
        ))}
      </div>

      <FadeIn delay={400}>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Search className="h-5 w-5" />
              Filtros y Búsqueda
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col md:flex-row gap-4 items-end">
              <div className="flex-1 w-full">
                <SearchInput
                  placeholder="Buscar por nombre, producto, codigo y marca del producto o proveedor..."
                  value={searchTerm}
                  onChange={setSearchTerm}
                />
              </div>
              <div className="w-full md:w-64">
                <MultiSelectSearch
                  options={productos.map((prod) => ({
                    id: prod.id,
                    label: prod.name,
                  }))}
                  selectedValues={selectedProducts}
                  onSelect={(id) =>
                    setSelectedProducts((prev) => {
                      const numId = Number(id);
                      return prev.includes(numId) ? prev : [...prev, numId];
                    })
                  }
                  onRemove={(id) =>
                    setSelectedProducts((prev) =>
                      prev.filter((p) => p !== Number(id)),
                    )
                  }
                  placeholder="Filtrar por Producto/s"
                  searchPlaceholder="Buscar producto..."
                  searchValue={productSearch}
                  onSearchValueChange={setProductSearch}
                  shouldFilter={false}
                  single={false}
                />
              </div>
              <div className="w-full md:w-64">
                <MultiSelectSearch
                  options={proveedores.map((prov) => ({
                    id: prov.id,
                    label: prov.name,
                  }))}
                  selectedValues={selectedProviders}
                  onSelect={(id) =>
                    setSelectedProviders((prev) => {
                      const numId = Number(id);
                      return prev.includes(numId) ? prev : [...prev, numId];
                    })
                  }
                  onRemove={(id) =>
                    setSelectedProviders((prev) =>
                      prev.filter((p) => p !== Number(id)),
                    )
                  }
                  placeholder="Filtrar por Proveedor/es"
                  searchPlaceholder="Buscar proveedor..."
                  searchValue={providerSearch}
                  onSearchValueChange={setProviderSearch}
                  shouldFilter={false}
                  single={false}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </FadeIn>

      <FadeIn delay={500}>
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center space-x-2">
                  <span>{view === "grupos" ? "Ofertas por compra" : "Listado de Ofertas"}</span>
                  <Badge variant="outline">
                    {view === "grupos"
                      ? `${filteredGroups.length} ${filteredGroups.length === 1 ? "compra" : "compras"}`
                      : `${pagination.total} ${pagination.total === 1 ? "oferta" : "ofertas"}`}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  {view === "grupos"
                    ? "El mejor precio de cada repuesto queda en verde; los dólares se pasan a pesos con el tipo de cambio de arriba"
                    : "Historial de ofertas recibidas"}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setView((v) => (v === "grupos" ? "tabla" : "grupos"))}
              >
                {view === "grupos" ? (
                  <>
                    <Table2 className="mr-2 h-4 w-4" />
                    Ver como tabla
                  </>
                ) : (
                  <>
                    <LayoutList className="mr-2 h-4 w-4" />
                    Ver por compra
                  </>
                )}
              </Button>
            </div>
            {view === "grupos" && (
              <div className="flex flex-wrap gap-2 pt-2">
                {QUICK_FILTERS.map((f) => {
                  const active = quickFilters.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleQuickFilter(f.id)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs transition-colors",
                        active
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            )}
          </CardHeader>
          <CardContent>
            {view === "grupos" ? (
              loadingAll ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-40 w-full rounded-xl" />
                  ))}
                </div>
              ) : filteredGroups.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No hay ofertas que coincidan con los filtros.
                </p>
              ) : (
                <>
                  <OffersGroupedView
                    groups={filteredGroups.slice(0, visibleGroups)}
                    usdRate={usdRate}
                    onEdit={handleOpenEdit}
                    onDelete={handleDelete}
                  />
                  {filteredGroups.length > visibleGroups && (
                    <div className="mt-4 flex justify-center">
                      <Button variant="outline" onClick={() => setVisibleGroups((n) => n + GROUPS_PER_PAGE)}>
                        Ver más compras ({filteredGroups.length - visibleGroups} restantes)
                      </Button>
                    </div>
                  )}
                </>
              )
            ) : (
            <DataTable
              columns={columns}
              data={ofertas}
              isLoading={loading}
              pagination={{
                page: pagination.page,
                limit: pagination.limit,
                total: pagination.total,
                totalPages: pagination.totalPages,
                onPageChange: fetchOffers,
              }}
              emptyMessage="No hay ofertas registradas que coincidan con los filtros."
            />
            )}
          </CardContent>
        </Card>
      </FadeIn>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[750px] p-6">
          <DialogHeader>
            <DialogTitle className="text-xl text-primary font-bold">
              {editingOffer ? "Editar Oferta" : "Nueva Oferta"}
            </DialogTitle>
            <DialogDescription className="text-sm">
              Complete los detalles de la oferta. Todos los campos marcados con{" "}
              <span className="text-red-500">*</span> son obligatorios.
            </DialogDescription>
          </DialogHeader>
          <OfferForm
            initialData={editingOffer}
            prefill={prefill}
            onSubmit={handleSubmit}
            onCancel={() => setIsDialogOpen(false)}
            isLoading={submitting}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
