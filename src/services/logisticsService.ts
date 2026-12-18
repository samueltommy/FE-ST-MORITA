import { apiClient } from '../lib/apiClient';
import type {
  LogisticsDashboardSummary,
  DeliveryPlan,
  DeliveryPlanItem,
  DeliveryOrderRecord,
  DeliveryOrderItem,
  DeliveryMonitoringResponse,
  DeliveryMonitoringRow,
  DeliveryTimeliness,
  ShippingMethod,
} from '../types/logisticsRmStock';

export type LogisticsDocType = 'pod_photo' | 'delivery_note' | 'bc_document';

// ─── Shared Helpers ───────────────────────────────────────────

export function extractLogisticsError(
  err: any,
  fallback: string = 'Terjadi kesalahan'
): {
  message: string;
  code: string;
  isHoldLockout: boolean;
  isInsufficientStock: boolean;
  isDeliveryPlanRequired: boolean;
} {
  const data = err?.response?.data;
  const detail = data?.detail;
  const code = String(detail?.code || data?.code || '').toUpperCase();
  const isHoldLockout = err?.response?.status === 422 && code === 'HOLD_LOCKOUT';
  const isInsufficientStock = err?.response?.status === 422 && code === 'INSUFFICIENT_STOCK';
  const isDeliveryPlanRequired = err?.response?.status === 422 && code === 'DELIVERY_PLAN_REQUIRED';

  let message = err?.message || fallback;
  if (detail && typeof detail === 'object' && typeof detail.message === 'string') {
    message = detail.message;
  } else if (typeof detail === 'string' && detail.trim()) {
    message = detail;
  } else if (typeof data?.message === 'string' && data.message.trim()) {
    message = data.message;
  }
  return { message, code, isHoldLockout, isInsufficientStock, isDeliveryPlanRequired };
}

export function resolveLogisticsFileUrl(fileUrl?: string | null): string | null {
  if (!fileUrl || !fileUrl.trim()) return null;
  const trimmed = fileUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  const baseApi = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const backendOrigin = baseApi.replace(/\/api\/v1\/?$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${backendOrigin}${normalizedPath}`;
}

export async function uploadLogisticsDocument(docType: LogisticsDocType, file: File): Promise<string> {
  const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const token = localStorage.getItem('samhance_access_token') || '';
  const formData = new FormData();
  formData.append('doc_type', docType);
  formData.append('file', file);

  const res = await fetch(`${baseUrl}/logistics/upload-document`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.detail || 'Gagal mengunggah dokumen logistik');
  }
  return json?.data?.file_url || json?.data?.fileUrl || json?.file_url || json?.fileUrl || '';
}

export async function printLogisticsHtmlReport(path: string): Promise<void> {
  const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const token = localStorage.getItem('samhance_access_token') || '';
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const res = await fetch(`${baseUrl}${normalized}`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Gagal memuat dokumen cetak (${res.status})`);
  }
  const html = await res.text();
  const win = window.open('', '_blank', 'width=1024,height=760');
  if (!win) {
    throw new Error('Popup browser diblokir, mohon izinkan pop-up untuk mencetak.');
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // ignore
    }
  }, 350);
}

// ─── Dashboard Summary (5 KPI) ───────────────────────────────

export async function getLogisticsDashboardSummaryApi(): Promise<LogisticsDashboardSummary> {
  try {
    const res = await apiClient.get('/logistics/dashboard-summary');
    const d = (res.data?.data || res.data || {}) as any;
    return {
      deliveryPlansTotal: Number(d.deliveryPlansTotal ?? d.delivery_plans_total ?? 0),
      deliveryPlansActive: Number(d.deliveryPlansActive ?? d.delivery_plans_active ?? 0),
      totalPlannedBox: Number(d.totalPlannedBox ?? d.total_planned_box ?? 0),
      totalPlannedJumbo: Number(d.totalPlannedJumbo ?? d.total_planned_jumbo ?? 0),
      doTotal: Number(d.doTotal ?? d.do_total ?? 0),
      doPreparing: Number(d.doPreparing ?? d.do_preparing ?? 0),
      doOnTheWay: Number(d.doOnTheWay ?? d.do_on_the_way ?? 0),
      doDelivered: Number(d.doDelivered ?? d.do_delivered ?? 0),
      doOntimeCount: Number(d.doOntimeCount ?? d.do_ontime_count ?? 0),
      doOverdueCount: Number(d.doOverdueCount ?? d.do_overdue_count ?? 0),
      ontimeRatePct: Number(d.ontimeRatePct ?? d.ontime_rate_pct ?? 0),
    };
  } catch {
    return {
      deliveryPlansTotal: 0,
      deliveryPlansActive: 0,
      totalPlannedBox: 0,
      totalPlannedJumbo: 0,
      doTotal: 0,
      doPreparing: 0,
      doOnTheWay: 0,
      doDelivered: 0,
      doOntimeCount: 0,
      doOverdueCount: 0,
      ontimeRatePct: 0,
    };
  }
}

// ─── Incoming Order Dropdown (limit <= 100) ──────────────────

export async function listIncomingOrdersDropdownApi(): Promise<
  { id: string; ioNumber: string; customerId?: string; customerName?: string }[]
> {
  try {
    const res = await apiClient.get('/sales/incoming-orders', { params: { page: 1, limit: 100 } });
    const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((x: any) => ({
        id: String(x.id),
        ioNumber: String(x.ioNumber || x.number || x.id),
        customerId: x.customerId ? String(x.customerId) : undefined,
        customerName: x.customerName || x.customer?.name || '',
      }));
    }
  } catch {
    // fallback to /finance/incoming-orders
  }
  try {
    const res = await apiClient.get('/finance/incoming-orders', { params: { page: 1, limit: 100 } });
    const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
    return Array.isArray(raw)
      ? raw.map((x: any) => ({
          id: String(x.id),
          ioNumber: String(x.ioNumber || x.number || x.id),
          customerId: x.customerId ? String(x.customerId) : undefined,
          customerName: x.customerName || x.customer?.name || '',
        }))
      : [];
  } catch {
    return [];
  }
}

// ─── Tab 1: Delivery Plans (Format Excel 11 Kolom) ───────────

function normalizePlan(p: any): DeliveryPlan {
  const items: DeliveryPlanItem[] = Array.isArray(p.items)
    ? p.items.map((it: any) => ({
        id: it.id ? String(it.id) : undefined,
        itemId: String(it.itemId ?? it.item_id ?? ''),
        itemCode: it.itemCode ?? it.item_code ?? null,
        itemName: it.itemName ?? it.item_name ?? '-',
        unit: it.unit || 'PCS',
        plannedQty: Number(it.plannedQty ?? it.planned_qty ?? 0),
        productionStatus: it.productionStatus ?? it.production_status ?? p.productionStatus ?? p.production_status ?? 'proses',
        boxQty: Number(it.boxQty ?? it.box_qty ?? 0),
        jumboQty: Number(it.jumboQty ?? it.jumbo_qty ?? 0),
        lotNumber: it.lotNumber ?? it.lot_number ?? null,
        notes: it.notes || null,
      }))
    : [];

  const sumQty = items.reduce((acc, it) => acc + (Number(it.plannedQty) || 0), 0);
  const sumBox = items.reduce((acc, it) => acc + (Number(it.boxQty) || 0), 0);
  const sumJumbo = items.reduce((acc, it) => acc + (Number(it.jumboQty) || 0), 0);

  return {
    id: String(p.id),
    planNumber: String(p.planNumber ?? p.plan_number ?? '-'),
    planDate: String(p.planDate ?? p.plan_date ?? '').split('T')[0],
    customerId: p.customerId ?? p.customer_id ? String(p.customerId ?? p.customer_id) : null,
    customerName: p.customerName ?? p.customer_name ?? '-',
    incomingOrderId: p.incomingOrderId ?? p.incoming_order_id ? String(p.incomingOrderId ?? p.incoming_order_id) : null,
    ioNumber: p.ioNumber ?? p.io_number ?? null,
    vehicleNumber: p.vehicleNumber ?? p.vehicle_number ?? null,
    driverName: p.driverName ?? p.driver_name ?? null,
    shippingMethod: p.shippingMethod ?? p.shipping_method ?? 'OWN_VEHICLE',
    destinationAddress: p.destinationAddress ?? p.destination_address ?? null,
    area: p.area ?? p.zoning ?? null,
    zoning: p.zoning ?? p.area ?? null,
    branch: p.branch ?? null,
    productionStatus: p.productionStatus ?? p.production_status ?? 'proses',
    spkNumbers: Array.isArray(p.spkNumbers ?? p.spk_numbers)
      ? (p.spkNumbers ?? p.spk_numbers).map((x: any) => String(x))
      : [],
    estimatedDepartureTime: p.estimatedDepartureTime ?? p.estimated_departure_time ?? null,
    priority: String(p.priority || 'NORMAL').toUpperCase(),
    status: String(p.status || 'PLANNED').toUpperCase(),
    plannedBy: p.plannedBy ?? p.planned_by ?? null,
    notes: p.notes || null,
    totalQty: Number(p.totalQty ?? p.total_qty ?? sumQty),
    totalBox: Number(p.totalBox ?? p.total_box ?? sumBox),
    totalJumbo: Number(p.totalJumbo ?? p.total_jumbo ?? sumJumbo),
    items,
    createdAt: p.createdAt ?? p.created_at ? String(p.createdAt ?? p.created_at).split('T')[0] : null,
  };
}

export interface DeliveryPlanPayload {
  planDate: string;
  customerId?: string | null;
  incomingOrderId?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  shippingMethod: ShippingMethod;
  destinationAddress?: string | null;
  area?: string | null;
  zoning?: string | null;
  branch?: string | null;
  productionStatus?: string;
  estimatedDepartureTime?: string | null;
  priority: 'NORMAL' | 'URGENT';
  notes?: string | null;
  items: DeliveryPlanItem[];
}

export async function listDeliveryPlansApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  planDate?: string;
  area?: string;
  branch?: string;
  productionStatus?: string;
  readyForDo?: boolean;
}) {
  const query: Record<string, unknown> = {
    page: params.page || 1,
    limit: Math.min(200, params.limit || 20),
  };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.planDate) query.plan_date = params.planDate;
  if (params.area && params.area !== 'ALL') query.area = params.area;
  if (params.branch && params.branch !== 'ALL') query.branch = params.branch;
  if (params.productionStatus && params.productionStatus !== 'ALL') {
    query.production_status = params.productionStatus;
  }
  if (params.readyForDo) query.ready_for_do = true;
  const res = await apiClient.get('/logistics/delivery-plans', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizePlan) : [], meta };
}

export async function createDeliveryPlanApi(payload: DeliveryPlanPayload): Promise<DeliveryPlan> {
  const res = await apiClient.post('/logistics/delivery-plans', payload);
  return normalizePlan(res.data?.data || res.data);
}

export async function updateDeliveryPlanApi(
  id: string,
  payload: Partial<DeliveryPlanPayload>
): Promise<DeliveryPlan> {
  const res = await apiClient.put(`/logistics/delivery-plans/${id}`, payload);
  return normalizePlan(res.data?.data || res.data);
}

export async function deleteDeliveryPlanApi(id: string): Promise<void> {
  await apiClient.delete(`/logistics/delivery-plans/${id}`);
}

// ─── Tab 2: Delivery Orders (DO / Surat Jalan) ───────────────

function normalizeDo(d: any): DeliveryOrderRecord {
  const items: DeliveryOrderItem[] = Array.isArray(d.items)
    ? d.items.map((it: any) => ({
        id: it.id ? String(it.id) : undefined,
        itemId: String(it.itemId ?? it.item_id ?? ''),
        itemCode: it.itemCode ?? it.item_code ?? null,
        itemName: it.itemName ?? it.item_name ?? '-',
        unit: it.unit || 'PCS',
        stockInventoryId: it.stockInventoryId ?? it.stock_inventory_id ? String(it.stockInventoryId ?? it.stock_inventory_id) : null,
        qtyShipped: Number(it.qtyShipped ?? it.qty_shipped ?? 0),
        boxQty: Number(it.boxQty ?? it.box_qty ?? 0),
        jumboQty: Number(it.jumboQty ?? it.jumbo_qty ?? 0),
        lotNumber: it.lotNumber ?? it.lot_number ?? '',
        notes: it.notes || null,
      }))
    : [];

  const sumQty = items.reduce((acc, it) => acc + (Number(it.qtyShipped) || 0), 0);
  const sumBox = items.reduce((acc, it) => acc + (Number(it.boxQty) || 0), 0);
  const sumJumbo = items.reduce((acc, it) => acc + (Number(it.jumboQty) || 0), 0);

  return {
    id: String(d.id),
    doNumber: String(d.doNumber ?? d.do_number ?? '-'),
    deliveryPlanId: d.deliveryPlanId ?? d.delivery_plan_id ? String(d.deliveryPlanId ?? d.delivery_plan_id) : null,
    planNumber: d.planNumber ?? d.plan_number ?? null,
    incomingOrderId: d.incomingOrderId ?? d.incoming_order_id ? String(d.incomingOrderId ?? d.incoming_order_id) : null,
    ioNumber: d.ioNumber ?? d.io_number ?? null,
    customerId: d.customerId ?? d.customer_id ? String(d.customerId ?? d.customer_id) : null,
    customerName: d.customerName ?? d.customer_name ?? '-',
    doDate: String(d.doDate ?? d.do_date ?? '').split('T')[0],
    plannedDeliveryDate: d.plannedDeliveryDate ?? d.planned_delivery_date ? String(d.plannedDeliveryDate ?? d.planned_delivery_date).split('T')[0] : null,
    actualDeliveryDate: d.actualDeliveryDate ?? d.actual_delivery_date ? String(d.actualDeliveryDate ?? d.actual_delivery_date).split('T')[0] : null,
    deliveryTimeliness: (d.deliveryTimeliness ?? d.delivery_timeliness ?? 'pending') as DeliveryTimeliness,
    salesPerson: d.salesPerson ?? d.sales_person ?? null,
    branch: d.branch ?? null,
    deliveryRemarks: d.deliveryRemarks ?? d.delivery_remarks ?? null,
    vehicleNumber: d.vehicleNumber ?? d.vehicle_number ?? null,
    driverName: d.driverName ?? d.driver_name ?? null,
    shippingMethod: d.shippingMethod ?? d.shipping_method ?? 'OWN_VEHICLE',
    customsDocType: d.customsDocType ?? d.customs_doc_type ?? 'NONE',
    customsDocNumber: d.customsDocNumber ?? d.customs_doc_number ?? null,
    deliverTo: d.deliverTo ?? d.deliver_to ?? null,
    recipientName: d.recipientName ?? d.recipient_name ?? null,
    recipientPhone: d.recipientPhone ?? d.recipient_phone ?? null,
    coaNumber: d.coaNumber ?? d.coa_number ?? null,
    oqcInspectionId: d.oqcInspectionId ?? d.oqc_inspection_id ? String(d.oqcInspectionId ?? d.oqc_inspection_id) : null,
    podFileUrl: d.podFileUrl ?? d.pod_file_url ?? null,
    deliveredAt: d.deliveredAt ?? d.delivered_at ?? null,
    issuedBy: d.issuedBy ?? d.issued_by ?? null,
    status: String(d.status || 'PREPARING_LOADING').toUpperCase(),
    notes: d.notes || null,
    totalQty: Number(d.totalQty ?? d.total_qty ?? sumQty),
    totalBox: Number(d.totalBox ?? d.total_box ?? sumBox),
    totalJumbo: Number(d.totalJumbo ?? d.total_jumbo ?? sumJumbo),
    items,
    createdAt: d.createdAt ?? d.created_at ? String(d.createdAt ?? d.created_at).split('T')[0] : null,
  };
}

export interface DeliveryOrderPayload {
  doNumber?: string | null;
  deliveryPlanId?: string | null;
  incomingOrderId?: string | null;
  customerId?: string | null;
  doDate: string;
  plannedDeliveryDate?: string | null;
  actualDeliveryDate?: string | null;
  salesPerson?: string | null;
  branch?: string | null;
  deliveryRemarks?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  shippingMethod?: string | null;
  customsDocType?: string | null;
  customsDocNumber?: string | null;
  deliverTo?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  coaNumber?: string | null;
  oqcInspectionId?: string | null;
  notes?: string | null;
  items: DeliveryOrderItem[];
}

export interface DeliveryOrderStatusPayload {
  status: 'PREPARING_LOADING' | 'ON_THE_WAY' | 'DELIVERED_RECEIVED' | 'DELIVERY_FAILED_RETURNED';
  actualDeliveryDate?: string | null;
  recipientName?: string | null;
  podFileUrl?: string | null;
  deliveryRemarks?: string | null;
  notes?: string | null;
}

export async function listDeliveryOrdersApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  customerId?: string;
  branch?: string;
  timeliness?: string;
}) {
  const query: Record<string, unknown> = {
    page: params.page || 1,
    limit: Math.min(100, params.limit || 20),
  };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.customerId) query.customer_id = params.customerId;
  if (params.branch && params.branch !== 'ALL') query.branch = params.branch;
  if (params.timeliness && params.timeliness !== 'ALL') query.timeliness = params.timeliness;
  const res = await apiClient.get('/logistics/delivery-orders', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizeDo) : [], meta };
}

export async function createDeliveryOrderApi(
  payload: DeliveryOrderPayload
): Promise<DeliveryOrderRecord> {
  const res = await apiClient.post('/logistics/delivery-orders', payload);
  return normalizeDo(res.data?.data || res.data);
}

export async function updateDeliveryOrderApi(
  id: string,
  payload: Partial<DeliveryOrderPayload>
): Promise<DeliveryOrderRecord> {
  const res = await apiClient.put(`/logistics/delivery-orders/${id}`, payload);
  return normalizeDo(res.data?.data || res.data);
}

export async function deleteDeliveryOrderApi(id: string): Promise<void> {
  await apiClient.delete(`/logistics/delivery-orders/${id}`);
}

export async function updateDeliveryOrderStatusApi(
  id: string,
  payload: DeliveryOrderStatusPayload
): Promise<DeliveryOrderRecord> {
  const res = await apiClient.patch(`/logistics/delivery-orders/${id}/status`, payload);
  return normalizeDo(res.data?.data || res.data);
}

// ─── Tab 3: Monitoring Pengiriman Incoming Order (ONTIME/OVERDUE) ──

export async function listDeliveryMonitoringApi(params: {
  page?: number;
  limit?: number;
  dateFrom?: string;
  dateTo?: string;
  branch?: string;
  timeliness?: string;
  salesPerson?: string;
  search?: string;
}): Promise<DeliveryMonitoringResponse> {
  const query: Record<string, unknown> = {
    page: params.page || 1,
    limit: Math.min(200, params.limit || 50),
  };
  if (params.dateFrom) query.date_from = params.dateFrom;
  if (params.dateTo) query.date_to = params.dateTo;
  if (params.branch && params.branch !== 'ALL') query.branch = params.branch;
  if (params.timeliness && params.timeliness !== 'ALL') query.timeliness = params.timeliness;
  if (params.salesPerson) query.sales_person = params.salesPerson;
  if (params.search) query.search = params.search;

  const res = await apiClient.get('/logistics/delivery-monitoring', { params: query });
  const d = res.data?.data || res.data || {};
  const rawSummary = d.summary || {};
  const rawItems: any[] = Array.isArray(d.items) ? d.items : Array.isArray(d) ? d : [];

  const items: DeliveryMonitoringRow[] = rawItems.map((r: any, idx: number) => ({
    no: Number(r.no ?? idx + 1),
    incomingOrderId: String(r.incomingOrderId ?? r.incoming_order_id ?? r.id ?? ''),
    deliveryPlanId: r.deliveryPlanId ?? r.delivery_plan_id ?? null,
    deliveryOrderId: r.deliveryOrderId ?? r.delivery_order_id ?? null,
    ioDate: String(r.ioDate ?? r.io_date ?? '').split('T')[0],
    ioNumber: String(r.ioNumber ?? r.io_number ?? '-'),
    customerId: r.customerId ?? r.customer_id ?? null,
    customerName: String(r.customerName ?? r.customer_name ?? '-'),
    rencKirim: r.rencKirim ?? r.renc_kirim ? String(r.rencKirim ?? r.renc_kirim).split('T')[0] : null,
    deliveryDate: r.deliveryDate ?? r.delivery_date ? String(r.deliveryDate ?? r.delivery_date).split('T')[0] : null,
    timeliness: (String(r.timeliness ?? 'pending').toLowerCase() as DeliveryTimeliness),
    doNumber: r.doNumber ?? r.do_number ?? null,
    keterangan: r.keterangan ?? null,
    salesPerson: r.salesPerson ?? r.sales_person ?? null,
    branch: r.branch ?? null,
    doStatus: r.doStatus ?? r.do_status ?? null,
  }));

  return {
    summary: {
      totalIo: Number(rawSummary.totalIo ?? rawSummary.total_io ?? items.length),
      ontimeCount: Number(rawSummary.ontimeCount ?? rawSummary.ontime_count ?? 0),
      overdueCount: Number(rawSummary.overdueCount ?? rawSummary.overdue_count ?? 0),
      pendingCount: Number(rawSummary.pendingCount ?? rawSummary.pending_count ?? 0),
      ontimeRatePct: Number(rawSummary.ontimeRatePct ?? rawSummary.ontime_rate_pct ?? 0),
    },
    items,
    meta: res.data?.meta || { totalPages: 1, page: 1, total: items.length },
  };
}

export async function updateDeliveryMonitoringApi(
  incomingOrderId: string,
  payload: {
    rencKirim?: string | null;
    deliveryDate?: string | null;
    keterangan?: string | null;
    salesPerson?: string | null;
    branch?: string | null;
  }
): Promise<any> {
  const res = await apiClient.patch(`/logistics/delivery-monitoring/${incomingOrderId}`, payload);
  return res.data?.data || res.data;
}
