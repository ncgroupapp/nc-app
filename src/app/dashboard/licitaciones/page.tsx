"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MultiSelectSearch } from "@/components/ui/multi-select-search";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable, DataTableColumn } from "@/components/ui/data-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { clientesService } from "@/services/clientes.service";
import { useDebounce } from "@/hooks/use-debounce";
import {
  CreateLicitationDto,
  licitacionesService,
  Licitation,
  LicitationStatus,
} from "@/services/licitaciones.service";
import { Product, productsService } from "@/services/products.service";
import { Cliente } from "@/types";
import { LicitacionDraft, SolicitudStatus, solicitudesService } from "@/services/solicitudes.service";
import { RequestDraftNotice } from "@/components/solicitudes/request-draft-notice";
import { AlertCircle, CheckCircle, Clock, Eye, FileText, Loader2, Lock, Plus, Search, Trash2, XCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { showSnackbar } from "@/components/ui/snackbar";
import { handleActionError } from "@/lib/error-handler";
import { DatePicker } from "@/components/ui/date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { format } from "date-fns";
import { FadeIn } from "@/components/common/fade-in";
import { LicitationsMonthlyCharts } from "@/components/licitaciones/licitations-monthly-charts";
import { useConfirm } from "@/hooks/use-confirm";

// Map backend status to Spanish display labels
const statusLabels: Record<LicitationStatus, string> = {
  [LicitationStatus.PENDING]: "En espera",
  [LicitationStatus.PARTIAL_ADJUDICATION]: "Adjudicación Parcial",
  [LicitationStatus.NOT_ADJUDICATED]: "No Adjudicada",
  [LicitationStatus.TOTAL_ADJUDICATION]: "Adjudicación Total",
  [LicitationStatus.QUOTED]: "Cotizada",
  [LicitationStatus.CLOSED]: "Cerrada",
};

// Tinted background and border of each status card, matching its icon color
const STATUS_CARD_CLASS: Record<LicitationStatus, string> = {
  [LicitationStatus.PENDING]: "border-yellow-200 bg-yellow-50/70",
  [LicitationStatus.QUOTED]: "border-blue-200 bg-blue-50/70",
  [LicitationStatus.PARTIAL_ADJUDICATION]: "border-orange-200 bg-orange-50/70",
  [LicitationStatus.NOT_ADJUDICATED]: "border-red-200 bg-red-50/70",
  [LicitationStatus.TOTAL_ADJUDICATION]: "border-green-200 bg-green-50/70",
  [LicitationStatus.CLOSED]: "border-gray-200 bg-gray-50/70",
};

// Interface para productos con cantidad
interface ProductWithQuantity {
  product: Product;
  quantity: number;
}

// useSearchParams needs a Suspense boundary for the static build
export default function LicitacionesPage() {
  return (
    <Suspense>
      <LicitacionesContent />
    </Suspense>
  );
}

/** Domain of an email address, e.g. "compras@imm.gub.uy" → "imm.gub.uy". */
function emailDomain(email?: string | null): string {
  return email?.split("@")[1]?.trim().toLowerCase() ?? "";
}

function LicitacionesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Set when the dialog was opened from a request ("Armar licitación")
  const [fromSolicitudId, setFromSolicitudId] = useState<number | null>(null);
  // What was read from that request's mail and PDFs (closing date, products, missing items)
  const [requestDraft, setRequestDraft] = useState<LicitacionDraft | null>(null);
  const [draftLoading, setDraftLoading] = useState(false);
  // Correlative internal number the new licitation will get (assigned by the backend on create)
  const [nextInternalNumber, setNextInternalNumber] = useState("");
  const [licitaciones, setLicitaciones] = useState<Licitation[]>([]);
  /** Licitations per status over all of them, for the stats cards (the list is paginated). */
  const [statusCounts, setStatusCounts] = useState<Partial<Record<LicitationStatus, number>>>({});
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedEstado, setSelectedEstado] = useState<string>("all");
  const [selectedClients, setSelectedClients] = useState<number[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  const debouncedClientSearch = useDebounce(clientSearch, 300);
  const [createClientSearch, setCreateClientSearch] = useState("");
  const debouncedCreateClientSearch = useDebounce(createClientSearch, 300);
  const [createClientResults, setCreateClientResults] = useState<Cliente[]>([]);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState<Date | undefined>(undefined);
  const [dateTo, setDateTo] = useState<Date | undefined>(undefined);

  // Paginación
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [dateError, setDateError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    startDate: "",
    startTime: undefined as Date | undefined,
    deadlineDate: "",
    deadlineTime: undefined as Date | undefined,
    clientId: "",
    callNumber: "",
    internalNumber: "",
    productsWithQuantity: [] as ProductWithQuantity[],
  });

  const estados = Object.values(LicitationStatus);

  const { confirm } = useConfirm();

  const handleDelete = async (licitation: Licitation) => {
    let impact: Awaited<ReturnType<typeof licitacionesService.getDeleteImpact>>;
    try {
      impact = await licitacionesService.getDeleteImpact(licitation.id);
    } catch (err) {
      handleActionError(err, "No se pudo revisar la licitación antes de eliminarla.");
      return;
    }

    if (!impact.canDelete) {
      showSnackbar(
        `No se puede eliminar ${licitation.callNumber}: tiene ${impact.adjudications} adjudicación(es) y ${impact.deliveries} entrega(s).`,
        "error",
      );
      return;
    }

    const quotationsText = impact.quotations.length
      ? ` También se eliminarán ${impact.quotations.length === 1 ? "su cotización" : `sus ${impact.quotations.length} cotizaciones`}: ${impact.quotations.map((q) => q.identifier).join(", ")}.`
      : "";
    const confirmed = await confirm({
      title: "Eliminar Licitación",
      message: `¿Eliminar la licitación ${licitation.callNumber} (${licitation.internalNumber})?${quotationsText} Esta acción no se puede deshacer.`,
      confirmText: "Eliminar",
      cancelText: "Cancelar",
      variant: "destructive",
    });
    if (!confirmed) return;

    try {
      setLoading(true);
      await licitacionesService.delete(licitation.id);
      showSnackbar("Licitación eliminada", "success");
      await fetchLicitaciones(currentPage, searchTerm, selectedEstado, selectedClients, dateFrom, dateTo);
    } catch (err) {
      console.error("Error deleting licitation:", err);
      handleActionError(err, "Error al eliminar la licitación.");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = async (licitation: Licitation) => {
    const confirmed = await confirm({
      title: "Cerrar Licitación",
      message: `¿Está seguro que desea cerrar la licitación ${licitation.callNumber}? Esta acción cambiará el estado a "Cerrada" y finalizará las cotizaciones relacionadas.`,
      confirmText: "Cerrar",
      cancelText: "Cancelar",
      variant: "default",
    });

    if (confirmed) {
      try {
        setLoading(true);
        await licitacionesService.close(licitation.id);
        showSnackbar("Licitación cerrada correctamente", "success");
        await fetchLicitaciones(currentPage, searchTerm, selectedEstado, selectedClients, dateFrom, dateTo);
      } catch (err) {
        console.error("Error closing licitation:", err);
        handleActionError(err, "Error al cerrar la licitación. Por favor, intente nuevamente.");
      } finally {
        setLoading(false);
      }
    }
  };

  const fetchLicitaciones = async (
    page: number,
    search?: string,
    status?: string,
    clients?: number[],
    from?: Date,
    to?: Date,
  ) => {
    try {
      setLoading(true);
      setError(null);

      const filters = {
        page,
        search: search || undefined,
        status: status !== "all" ? (status as LicitationStatus) : undefined,
        clientIds: clients && clients.length > 0 ? clients.join(',') : undefined,
        dateFrom: from ? format(from, "yyyy-MM-dd") : undefined,
        dateTo: to ? format(to, "yyyy-MM-dd") : undefined,
      };

      const [licitacionesRes, counts] = await Promise.all([
        licitacionesService.getAll(filters),
        licitacionesService.getStatusCounts(),
      ]);
      setStatusCounts(counts);

      setLicitaciones(licitacionesRes.data || []);
      setTotalPages(licitacionesRes.meta?.lastPage || 1);
      setTotalItems(licitacionesRes.meta?.total || 0);
    } catch (err) {
      console.error("Error loading licitaciones:", err);
      setError("Error al cargar los datos. Por favor, intente nuevamente.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [clientesRes, productosRes] = await Promise.all([
          clientesService.getAll(),
          productsService.getAll(),
        ]);
        setClientes(clientesRes.data || []);
        setSearchResults(productosRes.data || []);
      } catch (err) {
        console.error("Error loading initial data:", err);
      }
    };
    loadInitialData();
    fetchLicitaciones(1, "", "all", [], dateFrom, dateTo).finally(() =>
      setInitialLoading(false),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setCurrentPage(1);
      fetchLicitaciones(1, searchTerm, selectedEstado, selectedClients, dateFrom, dateTo);
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [searchTerm, selectedEstado, selectedClients, dateFrom, dateTo]);

  const handleEstadoChange = (value: string) => {
    setSelectedEstado(value);
    setCurrentPage(1);
    fetchLicitaciones(1, searchTerm, value, selectedClients, dateFrom, dateTo);
  };

  const handleClienteChange = (newClients: number[]) => {
    setSelectedClients(newClients);
    setCurrentPage(1);
    fetchLicitaciones(1, searchTerm, selectedEstado, newClients, dateFrom, dateTo);
  };

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    fetchLicitaciones(newPage, searchTerm, selectedEstado, selectedClients, dateFrom, dateTo);
  };

  const handleDateFromChange = (date: Date | undefined) => {
    if (dateTo && date && date > dateTo) {
      showSnackbar("La fecha 'Desde' no puede ser posterior a 'Hasta'", "error");
      return;
    }
    setDateFrom(date);
    setCurrentPage(1);
    fetchLicitaciones(1, searchTerm, selectedEstado, selectedClients, date, dateTo);
  };

  const handleDateToChange = (date: Date | undefined) => {
    if (dateFrom && date && date < dateFrom) {
      showSnackbar("La fecha 'Hasta' no puede ser anterior a 'Desde'", "error");
      return;
    }
    setDateTo(date);
    setCurrentPage(1);
    fetchLicitaciones(1, searchTerm, selectedEstado, selectedClients, dateFrom, date);
  };

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const response = await productsService.getAll({
          search: productSearch,
        });
        setSearchResults(response.data || []);
      } catch (error) {
        console.error("Error searching products:", error);
      }
    };

    const timeoutId = setTimeout(fetchProducts, 300);
    return () => clearTimeout(timeoutId);
  }, [productSearch]);

  useEffect(() => {
    const fetchClients = async () => {
      try {
        const isSearching = debouncedClientSearch.trim().length > 0;
        const response = await clientesService.getAll({
          search: isSearching ? debouncedClientSearch : undefined,
          limit: isSearching ? 20 : 5,
        });
        setClientes(response.data || []);
      } catch (error) {
        console.error("Error searching clients:", error);
      }
    };
    fetchClients();
  }, [debouncedClientSearch]);

  useEffect(() => {
    if (!isCreateDialogOpen) return;
    const fetchCreateClients = async () => {
      try {
        const isSearching = debouncedCreateClientSearch.trim().length > 0;
        const response = await clientesService.getAll({
          search: isSearching ? debouncedCreateClientSearch : undefined,
          limit: 20,
        });
        setCreateClientResults(response.data || []);
      } catch (error) {
        console.error("Error searching clients for create dialog:", error);
      }
    };
    fetchCreateClients();
  }, [debouncedCreateClientSearch, isCreateDialogOpen]);

  useEffect(() => {
    if (!isCreateDialogOpen) return;
    licitacionesService
      .getNextInternalNumber()
      .then(setNextInternalNumber)
      .catch((error) => console.error("Error loading next internal number:", error));
  }, [isCreateDialogOpen]);

  // "Armar licitación" from a request: open the dialog prefilled with its data
  useEffect(() => {
    if (searchParams.get("nueva") !== "1") return;
    const solicitudId = Number(searchParams.get("solicitud"));
    const email = searchParams.get("email");
    setFromSolicitudId(Number.isFinite(solicitudId) && solicitudId > 0 ? solicitudId : null);
    setFormData((prev) => ({
      ...prev,
      callNumber: searchParams.get("numero") ?? prev.callNumber,
      startDate: searchParams.get("fecha") ?? prev.startDate,
    }));
    setIsCreateDialogOpen(true);
    router.replace("/dashboard/licitaciones");

    if (Number.isFinite(solicitudId) && solicitudId > 0) {
      setRequestDraft(null);
      setDraftLoading(true);
      solicitudesService
        .getLicitacionDraft(solicitudId)
        .then(async (draft) => {
          setRequestDraft(draft);
          const received = new Date(draft.startDate);
          const deadline = draft.deadline ? new Date(draft.deadline.date) : null;
          // Products found by code, each once; ambiguous ones are left for the user to pick
          const found = await Promise.all(
            draft.products
              .filter((p) => !p.ambiguous)
              .map(async (p) => ({ product: await productsService.getById(p.productId), quantity: p.quantity ?? 1 })),
          );
          setFormData((prev) => ({
            ...prev,
            startDate: format(received, "yyyy-MM-dd"),
            startTime: received,
            deadlineDate: deadline ? format(deadline, "yyyy-MM-dd") : prev.deadlineDate,
            deadlineTime: deadline && draft.deadline?.hasTime ? deadline : prev.deadlineTime,
            productsWithQuantity: [
              ...prev.productsWithQuantity,
              ...found.filter((f) => !prev.productsWithQuantity.some((p) => p.product.id === f.product.id)),
            ],
          }));
          const missing = draft.unmatched.length;
          const unreadable = draft.sources.filter((s) => !s.readable).length;
          if (missing > 0 || unreadable > 0) {
            showSnackbar(
              missing > 0
                ? `${missing} ${missing === 1 ? "producto pedido no está cargado" : "productos pedidos no están cargados"} en la app`
                : "Hay archivos de la solicitud que no se pudieron leer",
              "warning",
            );
          }
        })
        .catch((error) => console.error("Error reading request draft:", error))
        .finally(() => setDraftLoading(false));
    }

    // Preselect the client whose email shares the sender's domain
    const domain = emailDomain(email);
    if (!domain) return;
    clientesService
      .getAll({ limit: 100 })
      .then((response) => {
        const match = (response.data || []).find(
          (c) => emailDomain(c.email) === domain || c.contacts?.some((contact) => emailDomain(contact.email) === domain),
        );
        if (!match) return;
        setCreateClientResults((prev) => (prev.some((c) => c.id === match.id) ? prev : [match, ...prev]));
        setFormData((prev) => (prev.clientId ? prev : { ...prev, clientId: match.id.toString() }));
      })
      .catch((error) => console.error("Error matching client for request:", error));
  }, [searchParams, router]);

  const getEstadoInfo = (status: LicitationStatus) => {
    switch (status) {
      case LicitationStatus.PENDING:
        return { icon: Clock, color: "text-yellow-600", bgColor: "bg-yellow-100", label: "En espera" };
      case LicitationStatus.QUOTED:
        return { icon: FileText, color: "text-blue-600", bgColor: "bg-blue-100", label: "Cotizada" };
      case LicitationStatus.PARTIAL_ADJUDICATION:
        return { icon: AlertCircle, color: "text-orange-600", bgColor: "bg-orange-100", label: "Adjudicación Parcial" };
      case LicitationStatus.NOT_ADJUDICATED:
        return { icon: XCircle, color: "text-red-600", bgColor: "bg-red-100", label: "No Adjudicada" };
      case LicitationStatus.TOTAL_ADJUDICATION:
        return { icon: CheckCircle, color: "text-green-600", bgColor: "bg-green-100", label: "Adjudicación Total" };
      case LicitationStatus.CLOSED:
        return { icon: Lock, color: "text-gray-600", bgColor: "bg-gray-100", label: "Cerrada" };
      default:
        return { icon: Clock, color: "text-gray-600", bgColor: "bg-gray-100", label: status };
    }
  };

  const isVencida = (deadlineDate: string, status: LicitationStatus) => {
    return new Date(deadlineDate) < new Date() && status === LicitationStatus.PENDING;
  };

  const handleAddProduct = (product: Product) => {
    const exists = formData.productsWithQuantity.some((p) => p.product.id === product.id);
    if (!exists) {
      setFormData((prev) => ({
        ...prev,
        productsWithQuantity: [...prev.productsWithQuantity, { product, quantity: 1 }],
      }));
    }
  };

  const handleRemoveProduct = (productId: number) => {
    setFormData((prev) => ({
      ...prev,
      productsWithQuantity: prev.productsWithQuantity.filter((p) => p.product.id !== productId),
    }));
  };

  // Adds a product suggested by the request (e.g. one of two products sharing a code)
  const handleAddDraftProduct = async (productId: number, quantity: number | null) => {
    try {
      const product = await productsService.getById(productId);
      setFormData((prev) =>
        prev.productsWithQuantity.some((p) => p.product.id === productId)
          ? prev
          : { ...prev, productsWithQuantity: [...prev.productsWithQuantity, { product, quantity: quantity ?? 1 }] },
      );
    } catch (error) {
      handleActionError(error, "No se pudo agregar el producto");
    }
  };

  const handleUpdateQuantity = (productId: number, quantity: number) => {
    setFormData((prev) => ({
      ...prev,
      productsWithQuantity: prev.productsWithQuantity.map((p) =>
        p.product.id === productId ? { ...p, quantity: Math.max(1, quantity) } : p,
      ),
    }));
  };

  const handleStartDateChange = (value: string) => {
    setFormData((prev) => ({ ...prev, startDate: value }));
    if (formData.deadlineDate && new Date(formData.deadlineDate) < new Date(value)) {
      setDateError("La fecha límite no puede ser menor que la fecha de inicio");
    } else {
      setDateError(null);
    }
  };

  const handleDeadlineDateChange = (value: string) => {
    setFormData((prev) => ({ ...prev, deadlineDate: value }));
    if (formData.startDate && new Date(value) < new Date(formData.startDate)) {
      setDateError("La fecha límite no puede ser menor que la fecha de inicio");
    } else {
      setDateError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.clientId || !formData.callNumber || !formData.startDate || !formData.deadlineDate) {
      showSnackbar("Por favor complete todos los campos requeridos", "error");
      return;
    }

    // Combine date and time
    const startDateTime = new Date(formData.startDate + "T00:00:00");
    if (formData.startTime) {
      startDateTime.setHours(formData.startTime.getHours(), formData.startTime.getMinutes(), 0, 0);
    }

    const deadlineDateTime = new Date(formData.deadlineDate + "T00:00:00");
    if (formData.deadlineTime) {
      deadlineDateTime.setHours(formData.deadlineTime.getHours(), formData.deadlineTime.getMinutes(), 0, 0);
    }

    if (deadlineDateTime <= startDateTime) {
      showSnackbar("La fecha límite no puede ser menor que la fecha de inicio", "error");
      return;
    }

    if (formData.productsWithQuantity.length === 0) {
      showSnackbar("Debe agregar al menos un producto", "error");
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const createData: CreateLicitationDto = {
        startDate: startDateTime.toISOString(),
        deadlineDate: deadlineDateTime.toISOString(),
        clientId: parseInt(formData.clientId),
        callNumber: formData.callNumber,
        products: formData.productsWithQuantity.map((p) => ({
          productId: p.product.id,
          quantity: p.quantity,
        })),
      };
      await licitacionesService.create(createData);
      setFormData({
        startDate: "",
        startTime: undefined,
        deadlineDate: "",
        deadlineTime: undefined,
        clientId: "",
        callNumber: "",
        internalNumber: "",
        productsWithQuantity: []
      });
      setIsCreateDialogOpen(false);
      if (fromSolicitudId) {
        // The request is now being worked on
        await solicitudesService
          .update(fromSolicitudId, { status: SolicitudStatus.IN_PROGRESS })
          .catch((error) => console.error("Error updating request status:", error));
        setFromSolicitudId(null);
      }
      await fetchLicitaciones(1, searchTerm, selectedEstado, selectedClients, dateFrom, dateTo);
      showSnackbar("Licitación creada correctamente", "success");
    } catch (err) {
      console.error("Error creating licitation:", err);
      handleActionError(err, "Error al crear la licitación. Por favor, intente nuevamente.");
    } finally {
      setSubmitting(false);
    }
  };

  const getStatsByEstado = () => {
    return estados.map((status) => ({
      status,
      label: statusLabels[status],
      count: statusCounts[status] ?? 0,
    }));
  };

  const columns: DataTableColumn<Licitation>[] = [
    {
      key: "callNumber",
      header: "Número",
      render: (licitacion) => (
        <div>
          <div className="font-medium">{licitacion.callNumber}</div>
          <div className="text-sm text-muted-foreground">{licitacion.internalNumber}</div>
        </div>
      ),
    },
    {
      key: "client",
      header: "Cliente",
      render: (licitacion) => licitacion.client?.name,
    },
    {
      key: "startDate",
      header: "Fecha Inicio",
      render: (licitacion) => (
        <>
          {new Date(licitacion.startDate).toLocaleDateString()}
          <span className="text-muted-foreground text-sm ml-1">
            {new Date(licitacion.startDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </>
      ),
    },
    {
      key: "deadlineDate",
      header: "Fecha Límite",
      render: (licitacion) => {
        const vencida = isVencida(licitacion.deadlineDate, licitacion.status);
        return (
          <div className="flex items-center space-x-2">
            <span>
              {new Date(licitacion.deadlineDate).toLocaleDateString()}
              <span className="text-muted-foreground text-sm ml-1">
                {new Date(licitacion.deadlineDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </span>
            {vencida && <Badge variant="destructive" className="text-xs">Vencida</Badge>}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Estado",
      render: (licitacion) => {
        const estadoInfo = getEstadoInfo(licitacion.status);
        return (
          <Badge className={`${estadoInfo.bgColor} ${estadoInfo.color} border-none`}>
            <estadoInfo.icon className="mr-1 h-3 w-3" />
            {estadoInfo.label}
          </Badge>
        );
      },
    },
    {
      key: "actions",
      header: "Acciones",
      className: "text-right",
      render: (licitacion) => (
        <div className="flex justify-end space-x-2">
          <Link href={`/dashboard/licitaciones/${licitacion.id}`}>
            <Button variant="outline" size="sm">
              <Eye className="h-4 w-4" />
            </Button>
          </Link>
          {licitacion.status !== LicitationStatus.CLOSED && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleClose(licitacion)}
              className="text-gray-600 hover:text-gray-700"
              title="Cerrar licitación"
            >
              <Lock className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleDelete(licitacion)}
            className="text-red-600 hover:text-red-700"
            title="Eliminar licitación"
            aria-label="Eliminar licitación"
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
            <h1 className="text-3xl font-bold tracking-tight">Licitaciones</h1>
            <p className="text-muted-foreground">
              Gestión del ciclo completo de licitaciones
            </p>
          </div>
          <Dialog
            open={isCreateDialogOpen}
            onOpenChange={(open) => {
              setIsCreateDialogOpen(open);
              if (!open) {
                setFromSolicitudId(null);
                setRequestDraft(null);
                setCreateClientSearch("");
                setCreateClientResults([]);
              }
            }}
          >
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Nueva Licitación
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[800px]">
              <DialogHeader>
                <DialogTitle>Crear Nueva Licitación</DialogTitle>
                <DialogDescription>
                  Complete los datos para crear una nueva licitación.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmit}>
                {error && (
                  <div className="mb-4 p-3 bg-destructive/10 border border-destructive/20 text-destructive rounded-md flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 flex-shrink-0" />
                      <span>{error}</span>
                    </div>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setError(null)} className="h-6 w-6 p-0 hover:bg-destructive/20">
                      <XCircle className="h-4 w-4" />
                    </Button>
                  </div>
                )}
                {fromSolicitudId && (
                  <div className="mb-4">
                    <RequestDraftNotice
                      draft={requestDraft}
                      isLoading={draftLoading}
                      addedProductIds={formData.productsWithQuantity.map((p) => p.product.id)}
                      onAddProduct={handleAddDraftProduct}
                    />
                  </div>
                )}
                <Tabs defaultValue="datos" className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="datos" className="cursor-pointer">Datos Generales</TabsTrigger>
                    <TabsTrigger value="productos" className="cursor-pointer">Productos Solicitados</TabsTrigger>
                  </TabsList>
                  <TabsContent value="datos" className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="callNumber">Número de Llamado *</Label>
                        <Input id="callNumber" value={formData.callNumber} onChange={(e) => setFormData((prev) => ({ ...prev, callNumber: e.target.value }))} placeholder="Ej: LIC-2024-001" required />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="internalNumber">Número Interno</Label>
                        <Input id="internalNumber" value={nextInternalNumber} readOnly disabled placeholder="Se asigna al crear" className="font-mono" />
                        <p className="text-xs text-muted-foreground">Correlativo automático, se asigna al crear.</p>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="clientId">Cliente *</Label>
                      <MultiSelectSearch
                        options={createClientResults.map((c) => ({ id: c.id, label: `${c.name} (${c.identifier})` }))}
                        selectedValues={formData.clientId ? [parseInt(formData.clientId)] : []}
                        onSelect={(id) => {
                          const client = createClientResults.find((c) => c.id === id);
                          if (client) { setFormData((prev) => ({ ...prev, clientId: client.id.toString() })); }
                        }}
                        onRemove={() => { setFormData((prev) => ({ ...prev, clientId: "" })); }}
                        placeholder="Seleccionar cliente..."
                        searchPlaceholder="Buscar cliente por nombre o RUT..."
                        emptyMessage="No se encontraron clientes."
                        searchValue={createClientSearch}
                        onSearchValueChange={setCreateClientSearch}
                        hideTags={true}
                        shouldFilter={false}
                        single={true}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="startDate">Fecha de Inicio *</Label>
                        <div className="flex gap-2">
                          <DatePicker
                            date={formData.startDate ? new Date(formData.startDate + "T12:00:00") : undefined}
                            setDate={(date) => handleStartDateChange(date ? format(date, "yyyy-MM-dd") : "")}
                            className="flex-1"
                          />
                          <TimePicker
                            date={formData.startTime}
                            setDate={(date) => setFormData((prev) => ({ ...prev, startTime: date }))}
                            placeholder="Hora"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="deadlineDate">Fecha Límite *</Label>
                        <div className="flex gap-2">
                          <DatePicker
                            date={formData.deadlineDate ? new Date(formData.deadlineDate + "T12:00:00") : undefined}
                            setDate={(date) => handleDeadlineDateChange(date ? format(date, "yyyy-MM-dd") : "")}
                            disabled={(date) => formData.startDate ? date < new Date(formData.startDate + "T00:00:00") : false}
                            className={dateError ? "border-red-500 flex-1" : "flex-1"}
                          />
                          <TimePicker
                            date={formData.deadlineTime}
                            setDate={(date) => setFormData((prev) => ({ ...prev, deadlineTime: date }))}
                            placeholder="Hora"
                          />
                        </div>
                      </div>
                    </div>
                    {dateError && <p className="text-sm text-red-500 mt-2">{dateError}</p>}
                  </TabsContent>
                  <TabsContent value="productos" className="space-y-4">
                    <div className="space-y-2">
                      <Label>Agregar Producto</Label>
                      <MultiSelectSearch
                        options={searchResults.map((p) => ({ id: p.id, label: `${p.name} ${p.code ? `[${p.code}]` : ""} (Stock: ${p.stockQuantity || 0})` }))}
                        selectedValues={formData.productsWithQuantity.map((p) => p.product.id)}
                        onSelect={(id) => { const product = searchResults.find((p) => p.id === id); if (product) handleAddProduct(product); }}
                        onRemove={(id) => handleRemoveProduct(Number(id))}
                        placeholder="Seleccionar producto para agregar..." searchPlaceholder="Buscar producto..." emptyMessage="No se encontraron productos." searchValue={productSearch} onSearchValueChange={setProductSearch} shouldFilter={false} hideTags={true}
                      />
                    </div>
                    {formData.productsWithQuantity.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">No hay productos agregados. Busque y seleccione productos.</div>
                    ) : (
                      <div className="space-y-2">
                        <Label>Productos Seleccionados</Label>
                        <div className="space-y-2 max-h-60 overflow-y-auto">
                          {formData.productsWithQuantity.map(({ product, quantity }) => (
                            <div key={product.id} className="flex items-center justify-between p-3 border rounded-lg gap-3">
                              <div className="flex-1"><span className="font-medium">{product.name}</span><span className="text-sm text-muted-foreground ml-2">(Stock: {product.stockQuantity || 0})</span></div>
                              <div className="flex items-center gap-2"><Label htmlFor={`qty-${product.id}`} className="text-sm whitespace-nowrap">Cantidad:</Label><Input id={`qty-${product.id}`} type="number" min="1" value={quantity} onChange={(e) => handleUpdateQuantity(product.id, parseInt(e.target.value) || 1)} className="w-20" /></div>
                              <Button type="button" variant="outline" size="sm" onClick={() => handleRemoveProduct(product.id)} className="text-red-600 hover:text-red-700"><XCircle className="h-4 w-4" /></Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
                <DialogFooter className="mt-6">
                  <Button type="button" variant="outline" onClick={() => setIsCreateDialogOpen(false)}>Cancelar</Button>
                  <Button type="submit" disabled={submitting || formData.productsWithQuantity.length === 0 || !!dateError}>{submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creando...</> : "Crear Licitación"}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </FadeIn>

      {/* Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {getStatsByEstado().map(({ status, label, count }, index) => {
          const estadoInfo = getEstadoInfo(status);
          return (
            <FadeIn key={status} delay={(index + 1) * 100} className="h-full">
              <Card className={`h-full gap-0 py-0 shadow-sm ${STATUS_CARD_CLASS[status]}`}>
                <CardContent className="flex items-center gap-4 p-5">
                  <div className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${estadoInfo.bgColor}`}>
                    <estadoInfo.icon className={`h-6 w-6 ${estadoInfo.color}`} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-muted-foreground">{label}</p>
                    {initialLoading ? (
                      <Skeleton className="mt-1 h-8 w-12" />
                    ) : (
                      <p className={`text-3xl font-bold tabular-nums ${estadoInfo.color}`}>{count}</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </FadeIn>
          );
        })}
      </div>

      {/* Monthly amounts per status */}
      <FadeIn delay={400}>
        <LicitationsMonthlyCharts />
      </FadeIn>

      {/* Filters */}
      <FadeIn delay={500}>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Search className="h-5 w-5" />
              Filtros y Búsqueda
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 items-center flex-wrap">
              <div className="flex-1 min-w-[200px]">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                  <Input placeholder="Buscar por número de llamado o cliente..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-10" />
                </div>
              </div>
              <div className="w-full md:w-48">
                <Select value={selectedEstado} onValueChange={handleEstadoChange}>
                  <SelectTrigger><SelectValue placeholder="Todos los estados" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los estados</SelectItem>
                    {estados.map((status) => (<SelectItem key={status} value={status}>{statusLabels[status]}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-full md:w-[250px]">
                <MultiSelectSearch
                  options={clientes.map((c) => ({ id: c.id, label: c.name }))}
                  selectedValues={selectedClients}
                  onSelect={(id) => handleClienteChange(selectedClients.includes(Number(id)) ? selectedClients : [...selectedClients, Number(id)])}
                  onRemove={(id) => handleClienteChange(selectedClients.filter(c => c !== Number(id)))}
                  placeholder="Filtrar por Cliente/s" searchPlaceholder="Buscar cliente..." searchValue={clientSearch} onSearchValueChange={setClientSearch} shouldFilter={true} single={false}
                />
              </div>
              <div className="w-full md:w-[150px]">
                <DatePicker
                  date={dateFrom}
                  setDate={handleDateFromChange}
                  placeholder="Desde"
                  className="w-full"
                />
              </div>
              <div className="w-full md:w-[150px]">
                <DatePicker
                  date={dateTo}
                  setDate={handleDateToChange}
                  placeholder="Hasta"
                  className="w-full"
                  disabled={(date) => dateFrom ? date < dateFrom : false}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </FadeIn>

      {/* Licitaciones Table */}
      <FadeIn delay={600}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <FileText className="h-5 w-5" />
              <span>Listado de Licitaciones</span>
              <Badge variant="outline">{totalItems} licitaciones</Badge>
            </CardTitle>
            <CardDescription>Gestione todas las licitaciones del sistema</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={licitaciones}
              isLoading={loading || initialLoading}
              pagination={{
                page: currentPage,
                limit: 10,
                total: totalItems,
                totalPages: totalPages,
                onPageChange: handlePageChange,
              }}
              emptyMessage="No hay licitaciones que coincidan con los filtros seleccionados."
            />
          </CardContent>
        </Card>
      </FadeIn>
    </div>
  );
}
