import { apiClient } from '../lib/apiClient';
import type { WorkOrderSpk, QcInspectionRecord as LegacyQcRecord, QcStatus } from '../types';
import type {
  ProductionQCSummary,
  StockBatch,
  StockStatus,
  ProductionPlan,
  PlanLineItem,
  PlanSourceType,
  PlanSourceOption,
  SPKSectionRow,
  SPKProcessStage,
  SPKProcessStagesMap,
  BOMAllocationItem,
  ProductionOutputRecord,
  HandoverProcessResult,
  HandoverLineItem,
  ProductDevelopment,
  PQCREntry,
  PQCRSampleRow,
  OQCREntry,
  QCInspectionRecord,
  QCType,
  ReworkOrder,
  WasteRecord,
  WasteType,
  WasteSeverity,
} from '../types/productionQc';

export type ProductionDocType = 'spec_document' | 'tds_report' | 'qc_photo' | 'coa_attachment';

// ─── Shared Helpers ───────────────────────────────────────────

export function extractProductionError(err: any, fallback: string = 'Terjadi kesalahan'): { message: string; isHoldLockout: boolean } {
  const data = err?.response?.data;
  const detail = data?.detail;
  const code = detail?.code || data?.code || '';
  const isHoldLockout = err?.response?.status === 422 && String(code).toUpperCase() === 'HOLD_LOCKOUT';

  if (detail && typeof detail === 'object' && typeof detail.message === 'string') {
    return { message: detail.message, isHoldLockout };
  }
  if (typeof detail === 'string' && detail.trim()) {
    return { message: detail, isHoldLockout };
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return { message: data.message, isHoldLockout };
  }
  return { message: err?.message || fallback, isHoldLockout };
}

export function resolveProductionFileUrl(fileUrl?: string | null): string | null {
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

export async function uploadProductionDocument(docType: ProductionDocType, file: File): Promise<string> {
  const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const token = localStorage.getItem('samhance_access_token') || '';
  const formData = new FormData();
  formData.append('doc_type', docType);
  formData.append('file', file);

  const res = await fetch(`${baseUrl}/production/upload-document`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.detail || 'Gagal mengunggah dokumen produksi/QC');
  }
  return json?.data?.file_url || json?.data?.fileUrl || json?.file_url || json?.fileUrl || '';
}

export async function printProductionHtmlReport(path: string): Promise<void> {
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
  const win = window.open('', '_blank', 'width=960,height=740');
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

// ─── Dashboard Summary ───────────────────────────────────────

function normalizeDashboardSummary(d: any): ProductionQCSummary {
  return {
    plansTotal: Number(d.plansTotal ?? d.plans_total ?? 0),
    plansPlanned: Number(d.plansPlanned ?? d.plans_planned ?? 0),
    spkActive: Number(d.spkActive ?? d.spk_active ?? 0),
    spkCompleted: Number(d.spkCompleted ?? d.spk_completed ?? 0),
    outputsGoodQty: Number(d.outputsGoodQty ?? d.outputs_good_qty ?? 0),
    outputsNgQty: Number(d.outputsNgQty ?? d.outputs_ng_qty ?? 0),
    outputsTotal: Number(d.outputsTotal ?? d.outputs_total ?? 0),
    stockAvailableBatches: Number(d.stockAvailableBatches ?? d.stock_available_batches ?? 0),
    stockHoldBatches: Number(d.stockHoldBatches ?? d.stock_hold_batches ?? 0),
    qcTotal: Number(d.qcTotal ?? d.qc_total ?? 0),
    qcIqcCount: Number(d.qcIqcCount ?? d.qc_iqc_count ?? 0),
    qcPqcCount: Number(d.qcPqcCount ?? d.qc_pqc_count ?? 0),
    qcOqcCount: Number(d.qcOqcCount ?? d.qc_oqc_count ?? 0),
    qcPassRatePct: Number(d.qcPassRatePct ?? d.qc_pass_rate_pct ?? 0),
    reworkOpen: Number(d.reworkOpen ?? d.rework_open ?? 0),
    reworkPassed: Number(d.reworkPassed ?? d.rework_passed ?? 0),
    reworkScrapped: Number(d.reworkScrapped ?? d.rework_scrapped ?? 0),
    rmWasteQty: Number(d.rmWasteQty ?? d.rm_waste_qty ?? 0),
    productWasteQty: Number(d.productWasteQty ?? d.product_waste_qty ?? 0),
    productWasteCriticalCount: Number(d.productWasteCriticalCount ?? d.product_waste_critical_count ?? 0),
    rndProjectsTotal: Number(d.rndProjectsTotal ?? d.rnd_projects_total ?? 0),
    rndPendingApproval: Number(d.rndPendingApproval ?? d.rnd_pending_approval ?? 0),
    rndApproved: Number(d.rndApproved ?? d.rnd_approved ?? 0),
  };
}

export async function getProductionDashboardSummaryApi(): Promise<ProductionQCSummary> {
  try {
    const res = await apiClient.get('/production/dashboard-summary');
    return normalizeDashboardSummary(res.data?.data || res.data || {});
  } catch {
    return normalizeDashboardSummary({});
  }
}

export async function getQcDashboardSummaryApi(): Promise<ProductionQCSummary> {
  try {
    const res = await apiClient.get('/qc/dashboard-summary');
    return normalizeDashboardSummary(res.data?.data || res.data || {});
  } catch {
    return getProductionDashboardSummaryApi();
  }
}

// ─── Operators Dropdown (limit <= 100) ───────────────────────

export async function listProductionOperatorsApi(): Promise<{ id: string; nik?: string; fullName: string }[]> {
  try {
    const [prodRes, legacyRes] = await Promise.all([
      apiClient.get('/hrd/employees', { params: { page: 1, limit: 100, department: 'PRODUKSI' } }).catch(() => null),
      apiClient.get('/hrd/employees', { params: { page: 1, limit: 100, department: 'PRODUKSI_QC' } }).catch(() => null),
    ]);
    const listA = prodRes?.data?.data || prodRes?.data?.employees || (Array.isArray(prodRes?.data) ? prodRes.data : []);
    const listB = legacyRes?.data?.data || legacyRes?.data?.employees || (Array.isArray(legacyRes?.data) ? legacyRes.data : []);
    const seen = new Set<string>();
    const combined: { id: string; nik?: string; fullName: string }[] = [];
    for (const e of [...(Array.isArray(listA) ? listA : []), ...(Array.isArray(listB) ? listB : [])]) {
      const id = String(e.id);
      if (seen.has(id)) continue;
      seen.add(id);
      combined.push({
        id,
        nik: e.nik || '',
        fullName: String(e.fullName || e.name || e.username || e.id),
      });
    }
    return combined;
  } catch {
    return [];
  }
}

// ─── Tab 1 & 2: 4.1.1 Production Plan (R3) & 4.1.2 SPK (R4) ──

export function createEmptySpkSectionRow(overrides?: Partial<SPKSectionRow>): SPKSectionRow {
  return {
    no: null,
    nama_proses: '',
    operator_mesin: '',
    mulai: '',
    selesai: '',
    customer: '',
    kode_barang: '',
    lot_number: '',
    stock_inventory_id: null,
    rm_ukuran: '',
    rm_jumlah: null,
    fg_ukuran: '',
    fg_per_rm: null,
    fg_total: null,
    sisa_ukuran: '',
    sisa_ok: null,
    sisa_ng: null,
    actual_fg_ok: null,
    actual_fg_ng: null,
    keterangan: '',
    ...overrides,
  };
}

export function createEmptySpkProcessStage(
  enabled: boolean = true,
  processName: string = ''
): SPKProcessStage {
  return {
    enabled,
    process_name: processName,
    operator_id: null,
    operator_name: '',
    machine_line: '',
    work_start_time: '',
    work_end_time: '',
    notes: '',
    signatures: {
      qc_known_by: '',
      production_received_by: '',
      leader_checked_by: '',
      admin_created_by: '',
    },
    sections: {
      bahan_baku: [],
      karton_box: [],
      plastik: [],
      paper_core: [],
    },
  };
}

function normalizeSpkProcessStage(raw: any, defaultEnabled: boolean): SPKProcessStage {
  if (!raw || typeof raw !== 'object') {
    return createEmptySpkProcessStage(defaultEnabled);
  }
  const sec = raw.sections || {};
  const mapRows = (arr: any): SPKSectionRow[] =>
    Array.isArray(arr)
      ? arr.map((r: any, idx: number) => ({
        no: r.no ?? idx + 1,
        nama_proses: r.nama_proses ?? r.namaProses ?? '',
        operator_mesin: r.operator_mesin ?? r.operatorMesin ?? '',
        mulai: r.mulai ?? '',
        selesai: r.selesai ?? '',
        customer: r.customer ?? '',
        kode_barang: r.kode_barang ?? r.kodeBarang ?? '',
        lot_number: r.lot_number ?? r.lotNumber ?? '',
        stock_inventory_id: r.stock_inventory_id ?? r.stockInventoryId ?? null,
        rm_ukuran: r.rm_ukuran ?? r.rmUkuran ?? '',
        rm_jumlah: r.rm_jumlah ?? r.rmJumlah ?? null,
        fg_ukuran: r.fg_ukuran ?? r.fgUkuran ?? '',
        fg_per_rm: r.fg_per_rm ?? r.fgPerRm ?? null,
        fg_total: r.fg_total ?? r.fgTotal ?? null,
        sisa_ukuran: r.sisa_ukuran ?? r.sisaUkuran ?? '',
        sisa_ok: r.sisa_ok ?? r.sisaOk ?? null,
        sisa_ng: r.sisa_ng ?? r.sisaNg ?? null,
        actual_fg_ok: r.actual_fg_ok ?? r.actualFgOk ?? null,
        actual_fg_ng: r.actual_fg_ng ?? r.actualFgNg ?? null,
        keterangan: r.keterangan ?? '',
      }))
      : [];
  const sig = raw.signatures || {};
  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : defaultEnabled,
    process_name: raw.process_name ?? raw.processName ?? '',
    operator_id: raw.operator_id ?? raw.operatorId ?? null,
    operator_name: raw.operator_name ?? raw.operatorName ?? '',
    machine_line: raw.machine_line ?? raw.machineLine ?? '',
    work_start_time: raw.work_start_time ?? raw.workStartTime ?? '',
    work_end_time: raw.work_end_time ?? raw.workEndTime ?? '',
    notes: raw.notes ?? '',
    signatures: {
      qc_known_by: sig.qc_known_by ?? sig.qcKnownBy ?? '',
      production_received_by: sig.production_received_by ?? sig.productionReceivedBy ?? '',
      leader_checked_by: sig.leader_checked_by ?? sig.leaderCheckedBy ?? '',
      admin_created_by: sig.admin_created_by ?? sig.adminCreatedBy ?? '',
    },
    sections: {
      bahan_baku: mapRows(sec.bahan_baku ?? sec.bahanBaku),
      karton_box: mapRows(sec.karton_box ?? sec.kartonBox),
      plastik: mapRows(sec.plastik),
      paper_core: mapRows(sec.paper_core ?? sec.paperCore),
    },
  };
}

function normalizeSpkProcessStages(raw: any): SPKProcessStagesMap {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    process_1: normalizeSpkProcessStage(src.process_1 ?? src.process1, true),
    process_2: normalizeSpkProcessStage(src.process_2 ?? src.process2, false),
    process_3: normalizeSpkProcessStage(src.process_3 ?? src.process3, false),
  };
}

export function createEmptyPlanLineItem(
  no: number = 1,
  sourceType: PlanSourceType = 'IO'
): PlanLineItem {
  return {
    no,
    plan_source_type: sourceType,
    incoming_order_id: null,
    incoming_order_item_id: null,
    sample_request_id: null,
    coa_inspection_id: null,
    source_doc_number: '',
    io_number: '',
    customer_name: '',
    area: '',
    item_id: null,
    item_code: '',
    item_name: '',
    order_size: '',
    target_qty: 0,
    delivery_schedule: '',
    lot_number: '',
    rm_requirement: {
      aktual_produksi: '',
      ukuran_qty: '',
      jumbo: '',
    },
    notes: '',
    spk_number: null,
  };
}

function normalizePlanLineItem(raw: any, idx: number, fallbackSourceType: PlanSourceType): PlanLineItem {
  const rm = raw.rm_requirement ?? raw.rmRequirement;
  return {
    no: Number(raw.no ?? idx + 1),
    plan_source_type: (String(raw.plan_source_type || raw.planSourceType || fallbackSourceType).toUpperCase() as PlanSourceType),
    incoming_order_id: raw.incoming_order_id || raw.incomingOrderId ? String(raw.incoming_order_id || raw.incomingOrderId) : null,
    incoming_order_item_id:
      raw.incoming_order_item_id || raw.incomingOrderItemId ? String(raw.incoming_order_item_id || raw.incomingOrderItemId) : null,
    sample_request_id: raw.sample_request_id || raw.sampleRequestId ? String(raw.sample_request_id || raw.sampleRequestId) : null,
    coa_inspection_id: raw.coa_inspection_id || raw.coaInspectionId ? String(raw.coa_inspection_id || raw.coaInspectionId) : null,
    source_doc_number: raw.source_doc_number || raw.sourceDocNumber || raw.io_number || raw.ioNumber || '',
    io_number: raw.io_number || raw.ioNumber || raw.source_doc_number || raw.sourceDocNumber || '',
    customer_name: raw.customer_name || raw.customerName || '',
    area: raw.area || '',
    item_id: raw.item_id || raw.itemId ? String(raw.item_id || raw.itemId) : null,
    item_code: raw.item_code || raw.itemCode || '',
    item_name: raw.item_name || raw.itemName || '',
    order_size: raw.order_size || raw.orderSize || '',
    target_qty: Number(raw.target_qty ?? raw.targetQty ?? 0),
    delivery_schedule:
      raw.delivery_schedule || raw.deliverySchedule ? String(raw.delivery_schedule || raw.deliverySchedule).split('T')[0] : '',
    lot_number: raw.lot_number || raw.lotNumber || '',
    rm_requirement:
      rm && typeof rm === 'object'
        ? {
          aktual_produksi: rm.aktual_produksi ?? rm.aktualProduksi ?? '',
          ukuran_qty: rm.ukuran_qty ?? rm.ukuranQty ?? '',
          jumbo: rm.jumbo ?? '',
        }
        : { aktual_produksi: '', ukuran_qty: '', jumbo: '' },
    notes: raw.notes || '',
    spk_number: raw.spk_number || raw.spkNumber || null,
  };
}

function normalizePlan(p: any): ProductionPlan {
  const rawAllocs = p.bomAllocations ?? p.bom_allocations;
  const allocs: BOMAllocationItem[] = Array.isArray(rawAllocs)
    ? rawAllocs.map((a: any) => ({
      stockInventoryId: String(a.stockInventoryId || a.stock_inventory_id || ''),
      itemId: a.itemId || a.item_id ? String(a.itemId || a.item_id) : null,
      lotNumber: a.lotNumber || a.lot_number || null,
      requiredQty: Number(a.requiredQty ?? a.required_qty ?? 0),
    }))
    : [];
  const rawSourceType = String(p.planSourceType || p.plan_source_type || 'IO').toUpperCase();
  const planSourceType: PlanSourceType =
    rawSourceType === 'SAMPLE_SALES' || rawSourceType === 'COA' ? rawSourceType : 'IO';
  const rawRmReq = p.rmRequirement ?? p.rm_requirement;
  const rmRequirement =
    rawRmReq && typeof rawRmReq === 'object'
      ? {
        aktual_produksi: rawRmReq.aktual_produksi ?? rawRmReq.aktualProduksi ?? '',
        ukuran_qty: rawRmReq.ukuran_qty ?? rawRmReq.ukuranQty ?? '',
        jumbo: rawRmReq.jumbo ?? '',
      }
      : { aktual_produksi: '', ukuran_qty: '', jumbo: '' };

  const rawItems = Array.isArray(p.items) ? p.items : [];
  const items: PlanLineItem[] =
    rawItems.length > 0
      ? rawItems.map((it: any, idx: number) => normalizePlanLineItem(it, idx, planSourceType))
      : [
        {
          no: 1,
          plan_source_type: planSourceType,
          incoming_order_id: p.incomingOrderId || p.incoming_order_id ? String(p.incomingOrderId || p.incoming_order_id) : null,
          incoming_order_item_id:
            p.incomingOrderItemId || p.incoming_order_item_id ? String(p.incomingOrderItemId || p.incoming_order_item_id) : null,
          sample_request_id: p.sampleRequestId || p.sample_request_id ? String(p.sampleRequestId || p.sample_request_id) : null,
          coa_inspection_id: p.coaInspectionId || p.coa_inspection_id ? String(p.coaInspectionId || p.coa_inspection_id) : null,
          source_doc_number: p.sourceDocNumber || p.source_doc_number || p.ioNumber || p.io_number || '',
          io_number: p.ioNumber || p.io_number || p.sourceDocNumber || p.source_doc_number || '',
          customer_name: p.customerName || p.customer_name || '',
          area: p.area || '',
          item_id: p.itemId || p.item_id ? String(p.itemId || p.item_id) : null,
          item_code: p.itemCode || p.item_code || '',
          item_name: p.itemName || p.item_name || '',
          order_size: p.orderSize || p.order_size || '',
          target_qty: Number(p.targetQty ?? p.target_qty ?? 0),
          delivery_schedule:
            p.deliverySchedule || p.delivery_schedule ? String(p.deliverySchedule || p.delivery_schedule).split('T')[0] : '',
          lot_number: p.lotNumber || p.lot_number || '',
          rm_requirement: rmRequirement,
          notes: p.notes || '',
          spk_number: p.spkNumber || p.spk_number || null,
        },
      ];

  const first = items[0];
  const ioNumbers: string[] = Array.isArray(p.ioNumbers ?? p.io_numbers)
    ? (p.ioNumbers ?? p.io_numbers).map(String).filter(Boolean)
    : items.map((i) => String(i.source_doc_number || i.io_number || '')).filter(Boolean);
  const sumQty = items.reduce((acc, it) => acc + Number(it.target_qty || 0), 0);
  const sumJumbo = items.reduce((acc, it) => acc + Number(it.rm_requirement?.jumbo || 0), 0);

  return {
    id: String(p.id),
    planNumber: p.planNumber || p.plan_number || null,
    planSourceType,
    items,
    totalRows: Number(p.totalRows ?? p.total_rows ?? items.length),
    ioNumbers,
    totalQty: Number(p.totalQty ?? p.total_qty ?? sumQty),
    totalJumbo: Number(p.totalJumbo ?? p.total_jumbo ?? sumJumbo),
    incomingOrderId: p.incomingOrderId || p.incoming_order_id ? String(p.incomingOrderId || p.incoming_order_id) : first?.incoming_order_id || null,
    incomingOrderItemId:
      p.incomingOrderItemId || p.incoming_order_item_id ? String(p.incomingOrderItemId || p.incoming_order_item_id) : first?.incoming_order_item_id || null,
    sampleRequestId: p.sampleRequestId || p.sample_request_id ? String(p.sampleRequestId || p.sample_request_id) : first?.sample_request_id || null,
    coaInspectionId: p.coaInspectionId || p.coa_inspection_id ? String(p.coaInspectionId || p.coa_inspection_id) : first?.coa_inspection_id || null,
    sourceDocNumber: p.sourceDocNumber || p.source_doc_number || p.ioNumber || p.io_number || first?.source_doc_number || null,
    spkNumber: String(p.spkNumber || p.spk_number || ''),
    spkDate: p.spkDate || p.spk_date ? String(p.spkDate || p.spk_date).split('T')[0] : null,
    spkRevision: p.spkRevision || p.spk_revision || 'R4',
    itemId: p.itemId || p.item_id ? String(p.itemId || p.item_id) : first?.item_id || null,
    itemCode: p.itemCode || p.item_code || first?.item_code || null,
    itemName: p.itemName || p.item_name || first?.item_name || '-',
    targetQty: Number(p.targetQty ?? p.target_qty ?? first?.target_qty ?? 0),
    accumulatedGoodQty: Number(p.accumulatedGoodQty ?? p.accumulated_good_qty ?? 0),
    accumulatedNgQty: Number(p.accumulatedNgQty ?? p.accumulated_ng_qty ?? 0),
    planDate: String(p.planDate || p.plan_date || '').split('T')[0],
    scheduledEndDate:
      p.scheduledEndDate || p.scheduled_end_date ? String(p.scheduledEndDate || p.scheduled_end_date).split('T')[0] : null,
    machineLine: p.machineLine || p.machine_line || null,
    operatorId: p.operatorId || p.operator_id ? String(p.operatorId || p.operator_id) : null,
    operatorName: p.operatorName || p.operator_name || null,
    bomAllocations: allocs,
    spkIssued: Boolean(p.spkIssued ?? p.spk_issued),
    spkIssuedBy: p.spkIssuedBy || p.spk_issued_by || null,
    spkIssuedAt: p.spkIssuedAt || p.spk_issued_at || null,
    status: String(p.status || 'PLANNED').toUpperCase(),
    productionStatusLabel: p.productionStatusLabel || p.production_status_label || null,
    ppicPreparedBy: p.ppicPreparedBy || p.ppic_prepared_by || 'Lidiya',
    productionReceivedBy: p.productionReceivedBy || p.production_received_by || 'Siska',
    periodLabel: p.periodLabel || p.period_label || null,
    ioNumber: p.ioNumber || p.io_number || first?.io_number || null,
    customerName: p.customerName || p.customer_name || first?.customer_name || null,
    area: p.area || first?.area || null,
    orderSize: p.orderSize || p.order_size || first?.order_size || null,
    deliverySchedule:
      p.deliverySchedule || p.delivery_schedule ? String(p.deliverySchedule || p.delivery_schedule).split('T')[0] : first?.delivery_schedule || null,
    lotNumber: p.lotNumber || p.lot_number || first?.lot_number || null,
    rmRequirement,
    processName: p.processName || p.process_name || null,
    workStartTime: p.workStartTime || p.work_start_time || null,
    workEndTime: p.workEndTime || p.work_end_time || null,
    spkSections: p.spkSections || p.spk_sections || undefined,
    spkProcessStages: normalizeSpkProcessStages(p.spkProcessStages || p.spk_process_stages),
    notes: p.notes || first?.notes || null,
    createdAt: p.createdAt || p.created_at ? String(p.createdAt || p.created_at).split('T')[0] : null,
  };
}

export interface ProductionPlanPayload {
  planNumber?: string | null;
  planSourceType: PlanSourceType;
  periodLabel?: string | null;
  ppicPreparedBy?: string | null;
  productionReceivedBy?: string | null;
  items: PlanLineItem[];
  notes?: string | null;
}

export async function listPlanSourceOptionsApi(
  sourceType: PlanSourceType,
  search?: string
): Promise<PlanSourceOption[]> {
  try {
    const query: Record<string, unknown> = { source_type: sourceType };
    if (search) query.search = search;
    const res = await apiClient.get('/production/plans/source-options', { params: query });
    const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
    if (!Array.isArray(raw)) return [];
    return raw.map((o: any) => ({
      sourceType: (String(o.sourceType || o.source_type || sourceType).toUpperCase() as PlanSourceType),
      sourceId: String(o.sourceId || o.source_id || o.id || ''),
      incomingOrderId: o.incomingOrderId || o.incoming_order_id ? String(o.incomingOrderId || o.incoming_order_id) : null,
      incomingOrderItemId:
        o.incomingOrderItemId || o.incoming_order_item_id ? String(o.incomingOrderItemId || o.incoming_order_item_id) : null,
      sampleRequestId: o.sampleRequestId || o.sample_request_id ? String(o.sampleRequestId || o.sample_request_id) : null,
      coaInspectionId: o.coaInspectionId || o.coa_inspection_id ? String(o.coaInspectionId || o.coa_inspection_id) : null,
      sourceDocNumber: String(o.sourceDocNumber || o.source_doc_number || '-'),
      customerName: o.customerName || o.customer_name || null,
      area: o.area || null,
      itemId: o.itemId || o.item_id ? String(o.itemId || o.item_id) : null,
      itemCode: o.itemCode || o.item_code || null,
      itemName: o.itemName || o.item_name || null,
      orderSize: o.orderSize || o.order_size || null,
      targetQty: Number(o.targetQty ?? o.target_qty ?? 0),
      deliverySchedule:
        o.deliverySchedule || o.delivery_schedule ? String(o.deliverySchedule || o.delivery_schedule).split('T')[0] : null,
      lotNumber: o.lotNumber || o.lot_number || null,
      status: o.status || null,
      label: String(
        o.label ||
        `${o.sourceDocNumber || o.source_doc_number || '-'} — ${o.customerName || o.customer_name || '-'} (${o.itemName || o.item_name || '-'})`
      ),
    }));
  } catch {
    return [];
  }
}

export async function listProductionPlansApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  planSourceType?: string;
  periodLabel?: string;
  readyForSpk?: boolean;
  spkOnly?: boolean;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(200, params.limit || 20) };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.planSourceType && params.planSourceType !== 'ALL') query.plan_source_type = params.planSourceType;
  if (params.periodLabel) query.period_label = params.periodLabel;
  if (params.readyForSpk) query.ready_for_spk = true;
  if (params.spkOnly) query.spk_only = true;
  const res = await apiClient.get('/production/plans', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizePlan) : [], meta };
}

function serializePlanPayload(payload: Partial<ProductionPlanPayload>) {
  const items = (payload.items || []).map((it, idx) => ({
    no: idx + 1,
    plan_source_type: it.plan_source_type || payload.planSourceType || 'IO',
    incoming_order_id: it.incoming_order_id || undefined,
    incoming_order_item_id: it.incoming_order_item_id || undefined,
    sample_request_id: it.sample_request_id || undefined,
    coa_inspection_id: it.coa_inspection_id || undefined,
    source_doc_number: it.source_doc_number || it.io_number || undefined,
    io_number: it.io_number || it.source_doc_number || undefined,
    customer_name: it.customer_name || undefined,
    area: it.area || undefined,
    item_id: it.item_id || undefined,
    item_code: it.item_code || undefined,
    item_name: it.item_name || undefined,
    order_size: it.order_size || undefined,
    target_qty: Number(it.target_qty || 0),
    delivery_schedule: it.delivery_schedule || undefined,
    lot_number: it.lot_number || undefined,
    rm_requirement: {
      aktual_produksi: it.rm_requirement?.aktual_produksi ?? '',
      ukuran_qty: it.rm_requirement?.ukuran_qty ?? '',
      jumbo:
        it.rm_requirement?.jumbo !== undefined && it.rm_requirement?.jumbo !== ''
          ? Number(it.rm_requirement.jumbo)
          : null,
    },
    notes: it.notes || undefined,
  }));
  const first = items[0];
  return {
    plan_number: payload.planNumber?.trim() || undefined,
    plan_source_type: payload.planSourceType || 'IO',
    period_label: payload.periodLabel || undefined,
    ppic_prepared_by: payload.ppicPreparedBy || 'Lidiya',
    production_received_by: payload.productionReceivedBy || 'Siska',
    notes: payload.notes || first?.notes || undefined,
    items,
    // First-row summary compatibility fields
    incoming_order_id: first?.incoming_order_id,
    incoming_order_item_id: first?.incoming_order_item_id,
    sample_request_id: first?.sample_request_id,
    coa_inspection_id: first?.coa_inspection_id,
    source_doc_number: first?.source_doc_number,
    io_number: first?.io_number,
    customer_name: first?.customer_name,
    area: first?.area,
    item_id: first?.item_id,
    order_size: first?.order_size,
    target_qty: first?.target_qty ?? 0,
    delivery_schedule: first?.delivery_schedule,
    lot_number: first?.lot_number,
    rm_requirement: first?.rm_requirement,
  };
}

export async function getProductionPlanDetailApi(id: string): Promise<ProductionPlan> {
  const res = await apiClient.get(`/production/plans/${id}`);
  return normalizePlan(res.data?.data || res.data);
}

export async function createProductionPlanApi(payload: ProductionPlanPayload): Promise<ProductionPlan> {
  const res = await apiClient.post('/production/plans', serializePlanPayload(payload));
  return normalizePlan(res.data?.data || res.data);
}

export async function updateProductionPlanApi(id: string, payload: Partial<ProductionPlanPayload>): Promise<ProductionPlan> {
  const res = await apiClient.put(`/production/plans/${id}`, serializePlanPayload(payload));
  return normalizePlan(res.data?.data || res.data);
}

export async function deleteProductionPlanApi(id: string): Promise<void> {
  await apiClient.delete(`/production/plans/${id}`);
}

export async function issueSpkApi(
  id: string,
  payload: { operatorId?: string | null; machineLine?: string | null; notes?: string | null }
): Promise<ProductionPlan> {
  const res = await apiClient.patch(`/production/plans/${id}/issue-spk`, payload);
  return normalizePlan(res.data?.data || res.data);
}

// ─── Dedicated SPK APIs (/production/spks*) ──────────────────

export interface SPKCreatePayload {
  productionPlanId: string;
  spkDate?: string | null;
  spkNumber?: string | null;
  spkRevision?: string | null;
  operatorId?: string | null;
  machineLine?: string | null;
  notes?: string | null;
  bomAllocations?: BOMAllocationItem[];
  spkProcessStages?: SPKProcessStagesMap;
}

export async function listSpksApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  planSourceType?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(100, params.limit || 20) };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.planSourceType && params.planSourceType !== 'ALL') query.plan_source_type = params.planSourceType;
  const res = await apiClient.get('/production/spks', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizePlan) : [], meta };
}

export async function getSpkDetailApi(spkId: string): Promise<ProductionPlan> {
  const res = await apiClient.get(`/production/spks/${spkId}`);
  return normalizePlan(res.data?.data || res.data);
}

export async function createSpkApi(payload: SPKCreatePayload): Promise<ProductionPlan> {
  const res = await apiClient.post('/production/spks', {
    production_plan_id: payload.productionPlanId,
    spk_date: payload.spkDate || undefined,
    spk_number: payload.spkNumber || undefined,
    spk_revision: payload.spkRevision || 'R4',
    operator_id: payload.operatorId || undefined,
    machine_line: payload.machineLine || undefined,
    notes: payload.notes || undefined,
    bom_allocations: payload.bomAllocations?.map((a) => ({
      stock_inventory_id: a.stockInventoryId,
      item_id: a.itemId || undefined,
      lot_number: a.lotNumber || undefined,
      required_qty: Number(a.requiredQty || 0),
    })),
    spk_process_stages: payload.spkProcessStages,
  });
  return normalizePlan(res.data?.data || res.data);
}

export async function updateSpkApi(spkId: string, payload: Partial<SPKCreatePayload>): Promise<ProductionPlan> {
  const res = await apiClient.put(`/production/spks/${spkId}`, {
    spk_date: payload.spkDate || undefined,
    spk_number: payload.spkNumber || undefined,
    spk_revision: payload.spkRevision || undefined,
    operator_id: payload.operatorId ?? undefined,
    machine_line: payload.machineLine ?? undefined,
    notes: payload.notes ?? undefined,
    spk_process_stages: payload.spkProcessStages,
  });
  return normalizePlan(res.data?.data || res.data);
}

export async function deleteSpkApi(spkId: string): Promise<void> {
  await apiClient.delete(`/production/spks/${spkId}`);
}

export async function saveSpkProcessStageApi(
  spkId: string,
  step: 1 | 2 | 3,
  stage: SPKProcessStage
): Promise<ProductionPlan> {
  const res = await apiClient.patch(`/production/spks/${spkId}/process/${step}`, stage);
  return normalizePlan(res.data?.data || res.data);
}

// ─── Tab 3: 4.1.3 Penyerahan Hasil Produksi (RM-PPIC-201 R2 — Multi-SPK) ───

export function createEmptyHandoverProcessResult(): HandoverProcessResult {
  return {
    ok: null,
    ng: null,
    sisa_potongan: null,
    diserahkan_by: '',
    diterima_by: '',
  };
}

export function createEmptyHandoverLineItem(no: number = 1): HandoverLineItem {
  return {
    no,
    production_plan_id: '',
    spk_number: '',
    item_id: null,
    item_code: '',
    item_name: '',
    lot_number: '',
    product_size: '',
    process_1_data: createEmptyHandoverProcessResult(),
    process_2_data: createEmptyHandoverProcessResult(),
    customer_name: '',
  };
}

function normalizeHandoverProcessResult(raw: any): HandoverProcessResult {
  if (!raw || typeof raw !== 'object') return createEmptyHandoverProcessResult();
  return {
    ok: raw.ok !== undefined && raw.ok !== null && raw.ok !== '' ? Number(raw.ok) : null,
    ng: raw.ng !== undefined && raw.ng !== null && raw.ng !== '' ? Number(raw.ng) : null,
    sisa_potongan:
      raw.sisa_potongan ?? raw.sisaPotongan ?? null,
    diserahkan_by: raw.diserahkan_by ?? raw.diserahkanBy ?? '',
    diterima_by: raw.diterima_by ?? raw.diterimaBy ?? '',
  };
}

function normalizeHandoverLineItem(it: any, idx: number): HandoverLineItem {
  return {
    no: Number(it.no ?? idx + 1),
    production_plan_id: String(it.production_plan_id || it.productionPlanId || ''),
    spk_number: it.spk_number || it.spkNumber || '',
    item_id: it.item_id || it.itemId ? String(it.item_id || it.itemId) : null,
    item_code: it.item_code || it.itemCode || '',
    item_name: it.item_name || it.itemName || '',
    lot_number: it.lot_number || it.lotNumber || '',
    product_size: it.product_size || it.productSize || '',
    process_1_data: normalizeHandoverProcessResult(it.process_1_data ?? it.process1Data),
    process_2_data: normalizeHandoverProcessResult(it.process_2_data ?? it.process2Data),
    customer_name: it.customer_name || it.customerName || '',
  };
}

function normalizeOutput(o: any): ProductionOutputRecord {
  const rawItems = Array.isArray(o.items) ? o.items : [];
  const p1Fallback = normalizeHandoverProcessResult(o.process_1_data ?? o.process1Data);
  const p2Fallback = normalizeHandoverProcessResult(o.process_2_data ?? o.process2Data);

  const items: HandoverLineItem[] =
    rawItems.length > 0
      ? rawItems.map(normalizeHandoverLineItem)
      : [
        {
          no: 1,
          production_plan_id: String(o.productionPlanId || o.production_plan_id || ''),
          spk_number: o.spkNumber || o.spk_number || '',
          item_id: o.itemId || o.item_id ? String(o.itemId || o.item_id) : null,
          item_code: o.itemCode || o.item_code || '',
          item_name: o.itemName || o.item_name || '',
          lot_number: o.lotNumber || o.lot_number || '',
          product_size: o.productSize || o.product_size || '',
          process_1_data: p1Fallback,
          process_2_data: p2Fallback,
          customer_name: o.customerName || o.customer_name || '',
        },
      ];

  const first = items[0];
  const computedSpkNumbers: string[] = Array.isArray(o.spkNumbers ?? o.spk_numbers)
    ? (o.spkNumbers ?? o.spk_numbers).map(String).filter(Boolean)
    : items.map((i) => String(i.spk_number || '')).filter(Boolean);

  const sumOk = items.reduce(
    (acc, it) => acc + Number(it.process_1_data?.ok || 0) + Number(it.process_2_data?.ok || 0),
    0
  );
  const sumNg = items.reduce(
    (acc, it) => acc + Number(it.process_1_data?.ng || 0) + Number(it.process_2_data?.ng || 0),
    0
  );
  const sumSisa = items.reduce(
    (acc, it) =>
      acc + Number(it.process_1_data?.sisa_potongan || 0) + Number(it.process_2_data?.sisa_potongan || 0),
    0
  );

  return {
    id: String(o.id),
    handoverNumber: o.handoverNumber || o.handover_number || null,
    issueDate:
      o.issueDate || o.issue_date
        ? String(o.issueDate || o.issue_date).split('T')[0]
        : o.completedAt || o.completed_at
          ? String(o.completedAt || o.completed_at).split('T')[0]
          : null,
    process1Name: o.process1Name || o.process_1_name || 'Proses I',
    process2Name: o.process2Name || o.process_2_name || 'Proses II',
    items,
    totalSpk: Number(o.totalSpk ?? o.total_spk ?? items.length),
    spkNumbers: computedSpkNumbers,
    totalOk: Number(o.totalOk ?? o.total_ok ?? (sumOk || o.goodQty || o.good_qty || 0)),
    totalNg: Number(o.totalNg ?? o.total_ng ?? (sumNg || o.ngQty || o.ng_qty || 0)),
    totalSisaPotongan: Number(
      o.totalSisaPotongan ?? o.total_sisa_potongan ?? (sumSisa || o.wasteQty || o.waste_qty || 0)
    ),
    notes: o.notes || null,
    handedOverBy: o.handedOverBy || o.handed_over_by || null,
    receivedBy: o.receivedBy || o.received_by || null,
    acknowledgedBy: o.acknowledgedBy || o.acknowledged_by || null,
    completedAt: o.completedAt || o.completed_at || null,
    productionPlanId: String(o.productionPlanId || o.production_plan_id || first?.production_plan_id || ''),
    spkNumber: o.spkNumber || o.spk_number || first?.spk_number || '-',
    itemId: String(o.itemId || o.item_id || first?.item_id || ''),
    itemCode: o.itemCode || o.item_code || first?.item_code || null,
    itemName: o.itemName || o.item_name || first?.item_name || '-',
    lotNumber: String(o.lotNumber || o.lot_number || first?.lot_number || '-'),
    productSize: o.productSize || o.product_size || first?.product_size || null,
    customerName: o.customerName || o.customer_name || first?.customer_name || null,
    process1Data: first?.process_1_data || p1Fallback,
    process2Data: first?.process_2_data || p2Fallback,
    goodQty: Number(o.goodQty ?? o.good_qty ?? o.totalOk ?? o.total_ok ?? sumOk),
    ngQty: Number(o.ngQty ?? o.ng_qty ?? o.totalNg ?? o.total_ng ?? sumNg),
    wasteQty: Number(o.wasteQty ?? o.waste_qty ?? o.totalSisaPotongan ?? o.total_sisa_potongan ?? sumSisa),
  };
}

export interface ProductionOutputPayload {
  handoverNumber?: string | null;
  issueDate?: string | null;
  process1Name?: string | null;
  process2Name?: string | null;
  items: HandoverLineItem[];
  notes?: string | null;
  handedOverBy?: string | null;
  receivedBy?: string | null;
  acknowledgedBy?: string | null;
}

function serializeOutputPayload(payload: Partial<ProductionOutputPayload>) {
  return {
    handover_number: payload.handoverNumber?.trim() || undefined,
    issue_date: payload.issueDate || undefined,
    process_1_name: payload.process1Name || undefined,
    process_2_name: payload.process2Name || undefined,
    items: (payload.items || []).map((it, idx) => ({
      no: idx + 1,
      production_plan_id: it.production_plan_id,
      spk_number: it.spk_number || undefined,
      item_id: it.item_id || undefined,
      item_code: it.item_code || undefined,
      item_name: it.item_name || undefined,
      lot_number: it.lot_number || undefined,
      product_size: it.product_size || undefined,
      process_1_data: {
        ok: it.process_1_data?.ok ?? 0,
        ng: it.process_1_data?.ng ?? 0,
        sisa_potongan: it.process_1_data?.sisa_potongan ?? 0,
        diserahkan_by: it.process_1_data?.diserahkan_by || undefined,
        diterima_by: it.process_1_data?.diterima_by || undefined,
      },
      process_2_data: {
        ok: it.process_2_data?.ok ?? 0,
        ng: it.process_2_data?.ng ?? 0,
        sisa_potongan: it.process_2_data?.sisa_potongan ?? 0,
        diserahkan_by: it.process_2_data?.diserahkan_by || undefined,
        diterima_by: it.process_2_data?.diterima_by || undefined,
      },
      customer_name: it.customer_name || undefined,
    })),
    notes: payload.notes || undefined,
    handed_over_by: payload.handedOverBy || undefined,
    received_by: payload.receivedBy || undefined,
    acknowledged_by: payload.acknowledgedBy || undefined,
  };
}

export async function listProductionOutputsApi(params: { page?: number; limit?: number; search?: string; productionPlanId?: string }) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(100, params.limit || 20) };
  if (params.search) query.search = params.search;
  if (params.productionPlanId && params.productionPlanId !== 'ALL') query.production_plan_id = params.productionPlanId;
  const res = await apiClient.get('/production/outputs', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizeOutput) : [], meta };
}

export async function getProductionOutputDetailApi(id: string): Promise<ProductionOutputRecord> {
  const res = await apiClient.get(`/production/outputs/${id}`);
  return normalizeOutput(res.data?.data || res.data);
}

export async function createProductionOutputApi(payload: ProductionOutputPayload): Promise<ProductionOutputRecord> {
  const res = await apiClient.post('/production/outputs', serializeOutputPayload(payload));
  return normalizeOutput(res.data?.data || res.data);
}

export async function updateProductionOutputApi(id: string, payload: Partial<ProductionOutputPayload>): Promise<ProductionOutputRecord> {
  const res = await apiClient.put(`/production/outputs/${id}`, serializeOutputPayload(payload));
  return normalizeOutput(res.data?.data || res.data);
}

export async function deleteProductionOutputApi(id: string): Promise<void> {
  await apiClient.delete(`/production/outputs/${id}`);
}

// ─── Tab 3: 4.5.3 Stock Batches & HOLD Lockout ───────────────

function normalizeStock(s: any): StockBatch {
  return {
    id: String(s.id),
    itemId: String(s.itemId || ''),
    itemCode: s.itemCode || null,
    itemName: s.itemName || '-',
    itemCategory: s.itemCategory || null,
    unit: s.unit || 'PCS',
    lotNumber: String(s.lotNumber || '-'),
    rackNumber: s.rackNumber || null,
    qty: Number(s.qty ?? 0),
    expiredDate: s.expiredDate ? String(s.expiredDate).split('T')[0] : null,
    stockStatus: (String(s.stockStatus || 'HOLD').toUpperCase() as StockStatus),
    holdReason: s.holdReason || null,
    releasedBy: s.releasedBy || null,
    releasedAt: s.releasedAt || null,
  };
}

export interface StockBatchPayload {
  itemId: string;
  lotNumber: string;
  rackNumber?: string | null;
  qty: number;
  expiredDate?: string | null;
  stockStatus: StockStatus;
  holdReason?: string | null;
}

export async function listProductionStocksApi(params: { page?: number; limit?: number; search?: string; stockStatus?: string }) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(100, params.limit || 50) };
  if (params.search) query.search = params.search;
  if (params.stockStatus && params.stockStatus !== 'ALL') query.stockStatus = params.stockStatus;
  try {
    const res = await apiClient.get('/qc/stocks', { params: query });
    const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
    const meta = res.data?.meta || { totalPages: 1, page: 1 };
    return { data: Array.isArray(raw) ? raw.map(normalizeStock) : [], meta };
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const res = await apiClient.get('/production/stocks', { params: query });
      const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
      const meta = res.data?.meta || { totalPages: 1, page: 1 };
      return { data: Array.isArray(raw) ? raw.map(normalizeStock) : [], meta };
    }
    throw err;
  }
}

export async function listAvailableStocksForSpkApi(): Promise<StockBatch[]> {
  try {
    const res = await apiClient.get('/production/stocks/available-for-spk', { params: { page: 1, limit: 100 } });
    const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
    return Array.isArray(raw) ? raw.map(normalizeStock) : [];
  } catch {
    return [];
  }
}

export async function createProductionStockApi(payload: StockBatchPayload): Promise<StockBatch> {
  try {
    const res = await apiClient.post('/qc/stocks', payload);
    return normalizeStock(res.data?.data || res.data);
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const res = await apiClient.post('/production/stocks', payload);
      return normalizeStock(res.data?.data || res.data);
    }
    throw err;
  }
}

export async function updateStockStatusApi(
  id: string,
  payload: { stockStatus: StockStatus; holdReason?: string | null }
): Promise<StockBatch> {
  try {
    const res = await apiClient.patch(`/qc/stocks/${id}/status`, payload);
    return normalizeStock(res.data?.data || res.data);
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const res = await apiClient.patch(`/production/stocks/${id}/status`, payload);
      return normalizeStock(res.data?.data || res.data);
    }
    throw err;
  }
}

export async function releaseHoldLockoutApi(payload: { stockInventoryId: string; reason: string }) {
  try {
    const res = await apiClient.post(`/qc/hold-release/${payload.stockInventoryId}`, { reason: payload.reason });
    return res.data?.data || res.data;
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const res = await apiClient.post('/qc/hold-lockout/release', payload);
      return res.data?.data || res.data;
    }
    throw err;
  }
}

// ─── Tabs 4, 5, 7: IQC / PQC / OQC (COA) ─────────────────────

function normalizePqcrSample(s: any, idx: number): PQCRSampleRow {
  return {
    sampleNo: Number(s?.sampleNo ?? s?.sample_no ?? ((idx % 3) + 1)),
    customerName: s?.customerName ?? s?.customer_name ?? '',
    productNoPo: s?.productNoPo ?? s?.product_no_po ?? '',
    sizePo: s?.sizePo ?? s?.size_po ?? '',
    rmProductCode: s?.rmProductCode ?? s?.rm_product_code ?? '',
    lotNumber: s?.lotNumber ?? s?.lot_number ?? '',
    fgYellowLabelBarcode: s?.fgYellowLabelBarcode ?? s?.fg_yellow_label_barcode ?? '',
    widthMm: s?.widthMm ?? s?.width_mm ?? '',
    lengthM: s?.lengthM ?? s?.length_m ?? '',
    diameterMm: s?.diameterMm ?? s?.diameter_mm ?? '',
    color: String(s?.color || 'OK').toUpperCase(),
    noTelescoping: String(s?.noTelescoping ?? s?.no_telescoping ?? 'OK').toUpperCase(),
    noDirty: String(s?.noDirty ?? s?.no_dirty ?? 'OK').toUpperCase(),
    noDent: String(s?.noDent ?? s?.no_dent ?? 'OK').toUpperCase(),
    noHollow: String(s?.noHollow ?? s?.no_hollow ?? 'OK').toUpperCase(),
    noWrinkle: String(s?.noWrinkle ?? s?.no_wrinkle ?? 'OK').toUpperCase(),
    noSplice: String(s?.noSplice ?? s?.no_splice ?? 'OK').toUpperCase(),
    listColor: String(s?.listColor ?? s?.list_color ?? 'OK').toUpperCase(),
    packaging: String(s?.packaging || 'OK').toUpperCase(),
    judgment: String(s?.judgment || 'OK').toUpperCase(),
  };
}

function normalizePqcrEntries(raw: any): PQCREntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((e: any, idx: number) => ({
    no: Number(e?.no ?? idx + 1),
    productionPlanId: e?.productionPlanId || e?.production_plan_id ? String(e?.productionPlanId || e?.production_plan_id) : null,
    spkNumber: e?.spkNumber ?? e?.spk_number ?? '',
    customerName: e?.customerName ?? e?.customer_name ?? '',
    itemId: e?.itemId || e?.item_id ? String(e?.itemId || e?.item_id) : null,
    productNoPo: e?.productNoPo ?? e?.product_no_po ?? '',
    sizePo: e?.sizePo ?? e?.size_po ?? '',
    rmProductCode: e?.rmProductCode ?? e?.rm_product_code ?? '',
    lotNumber: e?.lotNumber ?? e?.lot_number ?? '',
    fgYellowLabelBarcode: e?.fgYellowLabelBarcode ?? e?.fg_yellow_label_barcode ?? '',
    routeToRework: Boolean(e?.routeToRework ?? e?.route_to_rework),
    reworkInstruction: e?.reworkInstruction ?? e?.rework_instruction ?? '',
    samples: Array.isArray(e?.samples) ? e.samples.map(normalizePqcrSample) : [],
  }));
}

function normalizeOqcrEntries(raw: any): OQCREntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((e: any, idx: number) => ({
    no: Number(e?.no ?? idx + 1),
    doNumber: e?.doNumber ?? e?.do_number ?? '',
    customerName: e?.customerName ?? e?.customer_name ?? '',
    salesPersonName: e?.salesPersonName ?? e?.sales_person_name ?? '',
    stockInventoryId: e?.stockInventoryId || e?.stock_inventory_id ? String(e?.stockInventoryId || e?.stock_inventory_id) : null,
    itemId: e?.itemId || e?.item_id ? String(e?.itemId || e?.item_id) : null,
    productCode: e?.productCode ?? e?.product_code ?? '',
    productName: e?.productName ?? e?.product_name ?? '',
    lotNumber: e?.lotNumber ?? e?.lot_number ?? '',
    quantity: Number(e?.quantity ?? 0),
    box: String(e?.box || 'OK').toUpperCase(),
    goods: String(e?.goods || 'OK').toUpperCase(),
    packing: String(e?.packing || 'OK').toUpperCase(),
    label: String(e?.label || 'OK').toUpperCase(),
    qcPass: String(e?.qcPass ?? e?.qc_pass ?? 'OK').toUpperCase(),
    rohs: String(e?.rohs || 'OK').toUpperCase(),
    colour: String(e?.colour || 'OK').toUpperCase(),
    judgement: String(e?.judgement || 'OK').toUpperCase(),
  }));
}

function normalizeQcInspection(q: any): QCInspectionRecord {
  const inspectionData = q.inspectionData && typeof q.inspectionData === 'object' ? q.inspectionData : {};
  const rawEntries = q.pqcrEntries ?? q.pqcr_entries ?? inspectionData.pqcrEntries ?? inspectionData.pqcr_entries;
  const pqcrEntries = normalizePqcrEntries(rawEntries);
  const rawSpkNumbers = q.spkNumbers ?? q.spk_numbers;
  const spkNumbers: string[] = Array.isArray(rawSpkNumbers)
    ? rawSpkNumbers.map(String).filter(Boolean)
    : pqcrEntries.length > 0
      ? pqcrEntries.map((e) => String(e.spkNumber || '')).filter(Boolean)
      : q.spkNumber
        ? [String(q.spkNumber)]
        : [];
  const totalSpk = Number(q.totalSpk ?? q.total_spk ?? (pqcrEntries.length || spkNumbers.length));

  const rawOqcr = q.oqcrEntries ?? q.oqcr_entries ?? inspectionData.oqcrEntries ?? inspectionData.oqcr_entries;
  const oqcrEntries = normalizeOqcrEntries(rawOqcr);
  const rawDoNumbers = q.doNumbers ?? q.do_numbers;
  const doNumbers: string[] = Array.isArray(rawDoNumbers)
    ? rawDoNumbers.map(String).filter(Boolean)
    : oqcrEntries.length > 0
      ? Array.from(new Set(oqcrEntries.map((e) => String(e.doNumber || '')).filter(Boolean)))
      : inspectionData.do_number || inspectionData.doNumber
        ? [String(inspectionData.do_number || inspectionData.doNumber)]
        : [];
  const totalRows = Number(q.totalRows ?? q.total_rows ?? (oqcrEntries.length || 1));
  const totalQuantity = Number(
    q.totalQuantity ??
      q.total_quantity ??
      (oqcrEntries.length > 0
        ? oqcrEntries.reduce((acc, r) => acc + (Number(r.quantity) || 0), 0)
        : Number(inspectionData.quantity || 0))
  );

  return {
    id: String(q.id),
    inspectionNumber: q.inspectionNumber || null,
    qcType: (String(q.qcType || 'IQC').toUpperCase() as QCType),
    referenceType: String(q.referenceType || 'RECEIPT'),
    referenceId: String(q.referenceId || ''),
    itemId: q.itemId ? String(q.itemId) : null,
    itemCode: q.itemCode || null,
    itemName: q.itemName || '-',
    stockInventoryId: q.stockInventoryId ? String(q.stockInventoryId) : null,
    productionPlanId: q.productionPlanId ? String(q.productionPlanId) : null,
    spkNumber: q.spkNumber || spkNumbers[0] || null,
    pqcrEntries,
    totalSpk,
    spkNumbers,
    oqcrEntries,
    totalRows,
    doNumbers,
    totalQuantity,
    lotNumber: q.lotNumber || null,
    checkedBy: String(q.checkedBy || ''),
    inspectorName: q.inspectorName || '-',
    sampleSizeQty: Number(q.sampleSizeQty ?? 0),
    passQty: Number(q.passQty ?? 0),
    failQty: Number(q.failQty ?? 0),
    status: String(q.status || 'HOLD').toUpperCase(),
    coaNumber: q.coaNumber || null,
    tdsStandard: q.tdsStandard || null,
    customerName: q.customerName || null,
    routedToRework: Boolean(q.routedToRework),
    inspectionData,
    notes: q.notes || null,
    createdAt: q.createdAt ? String(q.createdAt).split('T')[0] : null,
  };
}

export interface QCInspectionPayload {
  qcType: QCType;
  referenceType: 'RECEIPT' | 'PRODUCTION' | 'DO';
  inspectionNumber?: string | null;
  inspectionDate?: string | null;
  inspectorName?: string | null;
  supervisorName?: string | null;
  managerName?: string | null;
  stockInventoryId?: string | null;
  productionPlanId?: string | null;
  itemId?: string | null;
  lotNumber?: string | null;
  tdsStandard?: string | null;
  customerName?: string | null;
  coaNumber?: string | null;
  sampleSizeQty?: number;
  passQty?: number;
  failQty?: number;
  status?: string;
  routeToRework?: boolean;
  reworkInstruction?: string | null;
  pqcrEntries?: PQCREntry[];
  oqcrEntries?: OQCREntry[];
  inspectionData?: Record<string, any>;
  notes?: string | null;
}

export async function listQcInspectionsApi(params: { qcType: QCType; page?: number; limit?: number; search?: string; status?: string }) {
  const query: Record<string, unknown> = {
    qcType: params.qcType,
    page: params.page || 1,
    limit: Math.min(100, params.limit || 20),
  };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  const res = await apiClient.get('/qc/inspections', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizeQcInspection) : [], meta };
}

export async function createQcInspectionApi(payload: QCInspectionPayload): Promise<QCInspectionRecord> {
  const res = await apiClient.post('/qc/inspections', payload);
  return normalizeQcInspection(res.data?.data || res.data);
}

export async function updateQcInspectionApi(id: string, payload: Partial<QCInspectionPayload>): Promise<QCInspectionRecord> {
  const res = await apiClient.put(`/qc/inspections/${id}`, payload);
  return normalizeQcInspection(res.data?.data || res.data);
}

export async function deleteQcInspectionApi(id: string): Promise<void> {
  await apiClient.delete(`/qc/inspections/${id}`);
}

// ─── Tab 6: 4.5.2 Rework / Repair ────────────────────────────

function normalizeRework(r: any): ReworkOrder {
  return {
    id: String(r.id),
    reworkNumber: String(r.reworkNumber || '-'),
    qualityControlId: r.qualityControlId ? String(r.qualityControlId) : null,
    productionPlanId: r.productionPlanId ? String(r.productionPlanId) : null,
    spkNumber: r.spkNumber || null,
    itemId: r.itemId ? String(r.itemId) : null,
    itemCode: r.itemCode || null,
    itemName: r.itemName || '-',
    lotNumber: r.lotNumber || null,
    reworkQty: Number(r.reworkQty ?? 0),
    goodAfterReworkQty: Number(r.goodAfterReworkQty ?? 0),
    scrapAfterReworkQty: Number(r.scrapAfterReworkQty ?? 0),
    defectDescription: r.defectDescription || '',
    repairInstruction: r.repairInstruction || null,
    assignedOperatorId: r.assignedOperatorId ? String(r.assignedOperatorId) : null,
    assignedOperatorName: r.assignedOperatorName || null,
    status: String(r.status || 'OPEN').toUpperCase(),
    reinspectedBy: r.reinspectedBy || null,
    reinspectedAt: r.reinspectedAt || null,
    reinspectionNotes: r.reinspectionNotes || null,
    createdAt: r.createdAt ? String(r.createdAt).split('T')[0] : null,
  };
}

export interface ReworkOrderPayload {
  productionPlanId?: string | null;
  itemId: string;
  lotNumber?: string | null;
  reworkQty: number;
  defectDescription: string;
  repairInstruction?: string | null;
  assignedOperatorId?: string | null;
}

export interface ReworkReinspectPayload {
  goodAfterReworkQty: number;
  scrapAfterReworkQty: number;
  verdict: 'PASSED' | 'SCRAPPED';
  autoLogProductWaste: boolean;
  notes?: string | null;
}

export async function listReworkOrdersApi(params: { page?: number; limit?: number; search?: string; status?: string }) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(100, params.limit || 20) };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  const res = await apiClient.get('/production/reworks', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizeRework) : [], meta };
}

export async function createReworkOrderApi(payload: ReworkOrderPayload): Promise<ReworkOrder> {
  const res = await apiClient.post('/production/reworks', payload);
  return normalizeRework(res.data?.data || res.data);
}

export async function updateReworkOrderApi(id: string, payload: Partial<ReworkOrderPayload>): Promise<ReworkOrder> {
  const res = await apiClient.put(`/production/reworks/${id}`, payload);
  return normalizeRework(res.data?.data || res.data);
}

export async function deleteReworkOrderApi(id: string): Promise<void> {
  await apiClient.delete(`/production/reworks/${id}`);
}

export async function reinspectReworkOrderApi(id: string, payload: ReworkReinspectPayload): Promise<ReworkOrder> {
  try {
    const res = await apiClient.patch(`/qc/reworks/${id}/reinspect`, payload);
    return normalizeRework(res.data?.data || res.data);
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const res = await apiClient.patch(`/production/reworks/${id}/reinspect`, payload);
      return normalizeRework(res.data?.data || res.data);
    }
    throw err;
  }
}

// ─── Tab 8: 4.2.1 & 4.2.2 Product Developments ──────────────

function normalizeProductDev(d: any): ProductDevelopment {
  return {
    id: String(d.id),
    projectCode: String(d.projectCode || '-'),
    category: String(d.category || ''),
    productName: String(d.productName || '-'),
    sizeSpec: d.sizeSpec || null,
    targetPrice: Number(d.targetPrice ?? 0),
    monthlyQtyEstimate: Number(d.monthlyQtyEstimate ?? 0),
    customerId: d.customerId ? String(d.customerId) : null,
    customerName: d.customerName || null,
    requestedById: d.requestedById ? String(d.requestedById) : null,
    requestedByName: d.requestedByName || null,
    specDocumentUrl: d.specDocumentUrl || null,
    specVersion: String(d.specVersion || 'v1.0'),
    specNotes: d.specNotes || null,
    trialNotes: d.trialNotes || null,
    status: String(d.status || 'DRAFT').toUpperCase(),
    approvedBy: d.approvedBy || null,
    approvedAt: d.approvedAt || null,
    approvalNotes: d.approvalNotes || null,
    createdAt: d.createdAt ? String(d.createdAt).split('T')[0] : null,
  };
}

export interface ProductDevelopmentPayload {
  category: string;
  productName: string;
  sizeSpec?: string | null;
  targetPrice: number;
  monthlyQtyEstimate: number;
  customerId?: string | null;
  customerName?: string | null;
  specVersion?: string;
  specDocumentUrl?: string | null;
  specNotes?: string | null;
  trialNotes?: string | null;
}

export async function listProductDevelopmentsApi(params: { page?: number; limit?: number; search?: string; status?: string }) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(100, params.limit || 20) };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  const res = await apiClient.get('/production/product-developments', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizeProductDev) : [], meta };
}

export async function createProductDevelopmentApi(payload: ProductDevelopmentPayload): Promise<ProductDevelopment> {
  const res = await apiClient.post('/production/product-developments', payload);
  return normalizeProductDev(res.data?.data || res.data);
}

export async function updateProductDevelopmentApi(id: string, payload: Partial<ProductDevelopmentPayload>): Promise<ProductDevelopment> {
  const res = await apiClient.put(`/production/product-developments/${id}`, payload);
  return normalizeProductDev(res.data?.data || res.data);
}

export async function deleteProductDevelopmentApi(id: string): Promise<void> {
  await apiClient.delete(`/production/product-developments/${id}`);
}

export async function approveProductSampleApi(
  id: string,
  payload: { action: 'APPROVE' | 'REJECT'; specVersion?: string; specDocumentUrl?: string | null; notes?: string | null }
): Promise<ProductDevelopment> {
  const res = await apiClient.patch(`/production/product-developments/${id}/approve-sample`, payload);
  return normalizeProductDev(res.data?.data || res.data);
}

// ─── Tab 9: 3.5.1 RM Wastes & 3.6.1 Product Wastes (CAPA) ───

function normalizeWaste(w: any): WasteRecord {
  return {
    id: String(w.id),
    wasteCode: String(w.wasteCode || '-'),
    type: (String(w.type || 'RM_WASTE').toUpperCase() as WasteType),
    itemId: String(w.itemId || ''),
    itemCode: w.itemCode || null,
    itemName: w.itemName || '-',
    unit: w.unit || 'PCS',
    productionPlanId: w.productionPlanId ? String(w.productionPlanId) : null,
    stockInventoryId: w.stockInventoryId ? String(w.stockInventoryId) : null,
    wasteDate: w.wasteDate ? String(w.wasteDate).split('T')[0] : null,
    lotNumber: w.lotNumber || null,
    qty: Number(w.qty ?? 0),
    severity: (w.severity ? String(w.severity).toUpperCase() : 'MINOR') as WasteSeverity,
    reason: w.reason || null,
    rootCause: w.rootCause || null,
    correctiveAction: w.correctiveAction || null,
    preventiveAction: w.preventiveAction || null,
    reportedBy: String(w.reportedBy || ''),
    reportedByName: w.reportedByName || '-',
    createdAt: w.createdAt ? String(w.createdAt).split('T')[0] : null,
  };
}

export interface WastePayload {
  type: WasteType;
  itemId: string;
  stockInventoryId?: string | null;
  productionPlanId?: string | null;
  wasteDate: string;
  lotNumber?: string | null;
  qty: number;
  severity: WasteSeverity;
  reason?: string | null;
  rootCause?: string | null;
  correctiveAction?: string | null;
  preventiveAction?: string | null;
}

export async function listProductionWastesApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  wasteType?: string;
  severity?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: Math.min(100, params.limit || 20) };
  if (params.search) query.search = params.search;
  if (params.wasteType && params.wasteType !== 'ALL') query.wasteType = params.wasteType;
  if (params.severity && params.severity !== 'ALL') query.severity = params.severity;
  const res = await apiClient.get('/production/wastes', { params: query });
  const raw = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
  const meta = res.data?.meta || { totalPages: 1, page: 1 };
  return { data: Array.isArray(raw) ? raw.map(normalizeWaste) : [], meta };
}

export async function createProductionWasteApi(payload: WastePayload): Promise<WasteRecord> {
  const res = await apiClient.post('/production/wastes', payload);
  return normalizeWaste(res.data?.data || res.data);
}

export async function updateProductionWasteApi(id: string, payload: Partial<WastePayload>): Promise<WasteRecord> {
  const res = await apiClient.put(`/production/wastes/${id}`, payload);
  return normalizeWaste(res.data?.data || res.data);
}

export async function deleteProductionWasteApi(id: string): Promise<void> {
  await apiClient.delete(`/production/wastes/${id}`);
}

// ─── Backward-compatible Legacy Exports ──────────────────────

export async function getProductionOrdersApi(): Promise<WorkOrderSpk[]> {
  try {
    const response = await apiClient.get('/production/orders');
    const rawList = (response.data?.data || response.data) as any[];
    if (!Array.isArray(rawList)) return [];
    return rawList.map((item: any, idx: number) => ({
      ...item,
      id: String(item.id || item.spk_number || `WO-${idx + 1}`),
      spkNumber: String(item.spkNumber || item.spk_number || `SPK-${idx + 1}`),
    })) as WorkOrderSpk[];
  } catch {
    return [];
  }
}

export async function createProductionOrderApi(payload: Partial<WorkOrderSpk>): Promise<WorkOrderSpk> {
  const response = await apiClient.post('/production/orders', payload);
  return (response.data?.data || response.data) as WorkOrderSpk;
}

export async function updateProductionOrderApi(id: string, payload: Partial<WorkOrderSpk>): Promise<WorkOrderSpk> {
  const response = await apiClient.put(`/production/orders/${id}`, payload);
  return (response.data?.data || response.data) as WorkOrderSpk;
}

export async function getQcRecordsApi(page: number = 1, limit: number = 10, search?: string) {
  try {
    const params: any = { page, limit };
    if (search) params.search = search;
    const response = await apiClient.get('/production/qc-records', { params });
    const rawList = (response.data?.data || response.data) as any[];
    if (!Array.isArray(rawList)) return { data: [], meta: { total_pages: 1, page: 1 } };
    const meta = response.data?.meta || { total_pages: 1, page: 1 };
    const data = rawList.map((rec: any, idx: number) => ({
      id: String(rec.id || `QC-${idx + 1}`),
      lotNumber: String(rec.lotNumber || `LOT-${idx + 1}`),
      itemCode: String(rec.itemCode || ''),
      itemName: String(rec.itemName || ''),
      batchSize: Number(rec.batchSize || 0),
      unit: String(rec.unit || 'PCS'),
      status: String(rec.status || 'PASS').toUpperCase() as QcStatus,
      inspectionDate: String(rec.inspectionDate || ''),
      inspectorName: String(rec.inspectorName || ''),
      inspectorRole: String(rec.inspectorRole || ''),
      testedParameters: Array.isArray(rec.testedParameters) ? rec.testedParameters : [],
    })) as LegacyQcRecord[];
    return { data, meta };
  } catch {
    return { data: [], meta: { total_pages: 1, page: 1 } };
  }
}

export async function overrideQcHoldApi(id: string, overrideReason: string): Promise<LegacyQcRecord> {
  const response = await apiClient.post(`/production/qc-records/${id}/override`, { overrideReason });
  return (response.data?.data || response.data) as LegacyQcRecord;
}
