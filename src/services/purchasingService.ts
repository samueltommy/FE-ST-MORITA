import { apiClient } from '../lib/apiClient';

// ===========================================================================
// SHARED HELPERS & ERROR EXTRACTION
// ===========================================================================

export function extractPurchasingErrorMessage(
  err: any,
  fallback = 'Terjadi kesalahan pada modul Pembelian (Purchasing)'
): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (detail && typeof detail === 'object') {
    if (typeof detail.message === 'string' && detail.message.trim()) return detail.message;
    if (Array.isArray(detail) && detail.length > 0) {
      return detail.map((d: any) => `${(d.loc || []).join('.')}: ${d.msg}`).join('; ');
    }
  }
  const msg = err?.response?.data?.message || err?.message;
  return typeof msg === 'string' && msg.trim() ? msg : fallback;
}

function getApiBaseUrl(): string {
  return (apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1').replace(/\/+$/, '');
}

export function resolvePurchasingFileUrl(fileUrl?: string | null): string {
  if (!fileUrl) return '';
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  const origin = getApiBaseUrl().replace(/\/api\/v1$/i, '');
  return `${origin}${fileUrl.startsWith('/') ? '' : '/'}${fileUrl}`;
}

async function openPurchasingHtmlInNewTab(path: string): Promise<void> {
  const token = localStorage.getItem('samhance_access_token') || '';
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${getApiBaseUrl()}${path}`, { method: 'GET', headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Gagal membuka dokumen cetak (${res.status})`);
  }
  const htmlText = await res.text();
  const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function downloadPurchasingFile(path: string, fallbackName: string): Promise<void> {
  const token = localStorage.getItem('samhance_access_token') || '';
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${getApiBaseUrl()}${path}`, { method: 'GET', headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Gagal mengunduh file (${res.status})`);
  }
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/i);
  const filename = m?.[1] || fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ===========================================================================
// ENUMS & CONSTANTS
// ===========================================================================

export type SupplierType = 'LOCAL' | 'IMPORT' | 'BONDED_ZONE';
export type SupplierSelectionStatus = 'DRAFT' | 'SUBMITTED' | 'CHECKED' | 'APPROVED' | 'REJECTED';
export type EximDocumentType =
  | 'BC_23'
  | 'BC_27'
  | 'BC_40'
  | 'BC_41'
  | 'SPPB'
  | 'BL'
  | 'AWB'
  | 'PACKING_LIST'
  | 'COMMERCIAL_INVOICE'
  | 'COO'
  | 'INSURANCE'
  | 'OTHER';
export type EximDocumentStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_TRANSIT'
  | 'CUSTOMS_CLEARANCE'
  | 'SPPB_RELEASED'
  | 'ARRIVED_WAREHOUSE'
  | 'COMPLETED';

export const RM_PRC_206_CHECKLIST_ITEMS: Array<{ key: string; label: string }> = [
  { key: 'business_license', label: 'Business License' },
  { key: 'business_card', label: 'Business Card' },
  { key: 'iso_9001', label: 'ISO Certificate 9001' },
  { key: 'company_profile', label: 'Company profile' },
  { key: 'catalog', label: 'Catalog' },
  { key: 'tds', label: 'TDS' },
  { key: 'msds', label: 'MSDS' },
  { key: 'rohs', label: 'RoHS' },
  { key: 'coating_line_machine', label: 'Coating line machine' },
  { key: 'rewinding_machine', label: 'Rewinding machine' },
  { key: 'slitting_machine', label: 'Slitting machine' },
  { key: 'cutting_machine', label: 'Cutting machine' },
  { key: 'statement_letter', label: 'Statement Letter' },
  { key: 'bank_reference', label: 'Bank Reference' },
];

export const EXIM_DOC_TYPE_OPTIONS: Array<{ value: EximDocumentType; label: string; uploadDocType: string }> = [
  { value: 'BC_23', label: 'BC 2.3 (Impor ke Kawasan Berikat)', uploadDocType: 'exim_bc23' },
  { value: 'BC_27', label: 'BC 2.7 (Antar Kawasan Berikat)', uploadDocType: 'exim_bc27' },
  { value: 'BC_40', label: 'BC 4.0 (Pemasukan Lokal ke KB)', uploadDocType: 'exim_bc40' },
  { value: 'BC_41', label: 'BC 4.1 (Pengeluaran dari KB)', uploadDocType: 'exim_bc41' },
  { value: 'SPPB', label: 'SPPB (Surat Persetujuan Pengeluaran Barang)', uploadDocType: 'exim_sppb' },
  { value: 'BL', label: 'Bill of Lading (B/L)', uploadDocType: 'exim_bl' },
  { value: 'AWB', label: 'Air Waybill (AWB)', uploadDocType: 'exim_awb' },
  { value: 'PACKING_LIST', label: 'Packing List', uploadDocType: 'exim_packing_list' },
  { value: 'COMMERCIAL_INVOICE', label: 'Commercial Invoice', uploadDocType: 'exim_invoice' },
  { value: 'COO', label: 'Certificate of Origin (COO)', uploadDocType: 'exim_coo' },
  { value: 'INSURANCE', label: 'Polis Asuransi / Insurance', uploadDocType: 'exim_other' },
  { value: 'OTHER', label: 'Dokumen Kepabeanan Lainnya', uploadDocType: 'exim_other' },
];

export const EXIM_STATUS_OPTIONS: Array<{ value: EximDocumentStatus; label: string }> = [
  { value: 'DRAFT', label: 'DRAFT' },
  { value: 'SUBMITTED', label: 'SUBMITTED (Aju BC)' },
  { value: 'IN_TRANSIT', label: 'IN_TRANSIT (Dalam Perjalanan)' },
  { value: 'CUSTOMS_CLEARANCE', label: 'CUSTOMS_CLEARANCE (Proses Bea Cukai)' },
  { value: 'SPPB_RELEASED', label: 'SPPB_RELEASED (SPPB Terbit)' },
  { value: 'ARRIVED_WAREHOUSE', label: 'ARRIVED_WAREHOUSE (Tiba Gudang)' },
  { value: 'COMPLETED', label: 'COMPLETED (Selesai)' },
];

export const PO_CATEGORY_OPTIONS = [
  { value: 'PO_BARU', label: 'PO Baru' },
  { value: 'PO_REPEAT', label: 'PO Repeat' },
  { value: 'PO_URGENT', label: 'PO Urgent' },
  { value: 'PO_SAMPLE', label: 'PO Sample' },
  { value: 'PO_ASSET', label: 'PO Asset / Mesin' },
];

// ===========================================================================
// 0. DASHBOARD SUMMARY & UPLOAD
// ===========================================================================

export interface PurchasingDashboardSummary {
  suppliers: {
    total: number;
    active: number;
    local: number;
    importCount: number;
    bondedZone: number;
    pendingSelections: number;
  };
  purchaseOrders: {
    prPendingApproval: number;
    draft: number;
    openSent: number;
    partialReceived: number;
    completed: number;
    rejectedOrCancelled: number;
    totalIssuedCount: number;
    totalIssuedAmount: number;
  };
  eximDocuments: {
    total: number;
    inTransit: number;
    customsClearance: number;
    sppbReleased: number;
    completed: number;
  };
}

export async function getPurchasingDashboardSummaryApi(): Promise<PurchasingDashboardSummary> {
  const res = await apiClient.get('/purchasing/dashboard-summary');
  const d = res.data?.data || res.data || {};
  return {
    suppliers: {
      total: Number(d.suppliers?.total ?? 0),
      active: Number(d.suppliers?.active ?? 0),
      local: Number(d.suppliers?.local ?? 0),
      importCount: Number(d.suppliers?.importCount ?? 0),
      bondedZone: Number(d.suppliers?.bondedZone ?? 0),
      pendingSelections: Number(d.suppliers?.pendingSelections ?? 0),
    },
    purchaseOrders: {
      prPendingApproval: Number(d.purchaseOrders?.prPendingApproval ?? 0),
      draft: Number(d.purchaseOrders?.draft ?? 0),
      openSent: Number(d.purchaseOrders?.openSent ?? 0),
      partialReceived: Number(d.purchaseOrders?.partialReceived ?? 0),
      completed: Number(d.purchaseOrders?.completed ?? 0),
      rejectedOrCancelled: Number(d.purchaseOrders?.rejectedOrCancelled ?? 0),
      totalIssuedCount: Number(d.purchaseOrders?.totalIssuedCount ?? 0),
      totalIssuedAmount: Number(d.purchaseOrders?.totalIssuedAmount ?? 0),
    },
    eximDocuments: {
      total: Number(d.eximDocuments?.total ?? 0),
      inTransit: Number(d.eximDocuments?.inTransit ?? 0),
      customsClearance: Number(d.eximDocuments?.customsClearance ?? 0),
      sppbReleased: Number(d.eximDocuments?.sppbReleased ?? 0),
      completed: Number(d.eximDocuments?.completed ?? 0),
    },
  };
}

export async function uploadPurchasingDocumentApi(
  docType: string,
  file: File
): Promise<{ docType: string; fileName: string; fileType: string; fileUrl: string }> {
  const fd = new FormData();
  fd.append('doc_type', docType);
  fd.append('file', file);
  const res = await apiClient.post('/purchasing/upload-document', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const d = res.data?.data || res.data || {};
  return {
    docType: String(d.docType || docType),
    fileName: String(d.fileName || file.name),
    fileType: String(d.fileType || ''),
    fileUrl: String(d.fileUrl || ''),
  };
}

// ===========================================================================
// 1. 2.2.1 MASTER SUPPLIER (RM-PRC-202)
// ===========================================================================

export interface SupplierPicContact {
  name: string;
  position?: string;
  mobile?: string;
  email?: string;
}

export interface SupplierMasterRecord {
  id: string;
  supplierCode: string;
  name: string;
  supplierType: SupplierType | string;
  businessType?: string | null;
  address?: string | null;
  city?: string | null;
  country: string;
  phone?: string | null;
  fax?: string | null;
  website?: string | null;
  email?: string | null;
  contactPerson?: string | null;
  contactMobile?: string | null;
  contactPosition?: string | null;
  picContacts: SupplierPicContact[];
  npwp?: string | null;
  nik?: string | null;
  taxCode?: string | null;
  pkpStatus: string;
  namaNpwp?: string | null;
  alamatPajakLengkap?: string | null;
  paymentTerm?: string | null;
  paymentTermsDays: number;
  currency: string;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountName?: string | null;
  swiftCode?: string | null;
  selectionStatus: string;
  qualityRating?: number | null;
  totalPoCount: number;
  totalPoAmount: number;
  notes?: string | null;
  isActive: boolean;
  createdAt?: string | null;
}

export interface SupplierMasterPayload {
  supplierCode?: string | null;
  name: string;
  supplierType: SupplierType;
  businessType?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string;
  phone?: string | null;
  fax?: string | null;
  website?: string | null;
  email?: string | null;
  contactPerson?: string | null;
  contactMobile?: string | null;
  contactPosition?: string | null;
  picContacts?: SupplierPicContact[];
  npwp?: string | null;
  nik?: string | null;
  taxCode?: string | null;
  pkpStatus?: string;
  namaNpwp?: string | null;
  alamatPajakLengkap?: string | null;
  paymentTerm?: string | null;
  paymentTermsDays?: number;
  currency?: string;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountName?: string | null;
  swiftCode?: string | null;
  selectionStatus?: string;
  qualityRating?: number | null;
  notes?: string | null;
  isActive?: boolean;
}

function normalizeSupplier(r: any): SupplierMasterRecord {
  return {
    id: String(r.id),
    supplierCode: String(r.supplierCode || '-'),
    name: String(r.name || r.supplierName || '-'),
    supplierType: String(r.supplierType || 'LOCAL').toUpperCase(),
    businessType: r.businessType || null,
    address: r.address || r.officeAddress || null,
    city: r.city || null,
    country: String(r.country || 'Indonesia'),
    phone: r.phone || r.contactPhone || null,
    fax: r.fax || null,
    website: r.website || null,
    email: r.email || r.contactEmail || null,
    contactPerson: r.contactPerson || r.contactPersonName || null,
    contactMobile: r.contactMobile || null,
    contactPosition: r.contactPosition || null,
    picContacts: Array.isArray(r.picContacts) ? r.picContacts : [],
    npwp: r.npwp || r.npwpNumber || null,
    nik: r.nik || null,
    taxCode: r.taxCode || null,
    pkpStatus: String(r.pkpStatus || 'NON_PKP').toUpperCase(),
    namaNpwp: r.namaNpwp || null,
    alamatPajakLengkap: r.alamatPajakLengkap || null,
    paymentTerm: r.paymentTerm || '30 Days after Invoice',
    paymentTermsDays: Number(r.paymentTermsDays ?? 30),
    currency: String(r.currency || 'IDR').toUpperCase(),
    bankName: r.bankName || null,
    bankAccountNumber: r.bankAccountNumber || null,
    bankAccountName: r.bankAccountName || null,
    swiftCode: r.swiftCode || null,
    selectionStatus: String(r.selectionStatus || 'APPROVED').toUpperCase(),
    qualityRating: r.qualityRating != null ? Number(r.qualityRating) : null,
    totalPoCount: Number(r.totalPoCount ?? 0),
    totalPoAmount: Number(r.totalPoAmount ?? 0),
    notes: r.notes || null,
    isActive: r.isActive !== undefined ? Boolean(r.isActive) : true,
    createdAt: r.createdAt || null,
  };
}

export async function listSuppliersPgApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  supplierType?: string;
  pkpStatus?: string;
  selectionStatus?: string;
  isActive?: boolean;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.supplierType && params.supplierType !== 'ALL') query.supplierType = params.supplierType;
  if (params.pkpStatus && params.pkpStatus !== 'ALL') query.pkpStatus = params.pkpStatus;
  if (params.selectionStatus && params.selectionStatus !== 'ALL') query.selectionStatus = params.selectionStatus;
  if (params.isActive !== undefined) query.isActive = params.isActive;

  const res = await apiClient.get('/purchasing/suppliers', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeSupplier) : [], meta };
}

export async function listAllSuppliersDropdownApi(): Promise<SupplierMasterRecord[]> {
  const res = await listSuppliersPgApi({ page: 1, limit: 500, isActive: true });
  return res.data;
}

export async function createSupplierPgApi(payload: SupplierMasterPayload): Promise<SupplierMasterRecord> {
  const res = await apiClient.post('/purchasing/suppliers', payload);
  return normalizeSupplier(res.data?.data || res.data);
}

export async function updateSupplierPgApi(
  supplierId: string,
  payload: Partial<SupplierMasterPayload>
): Promise<SupplierMasterRecord> {
  const res = await apiClient.put(`/purchasing/suppliers/${supplierId}`, payload);
  return normalizeSupplier(res.data?.data || res.data);
}

export async function deleteSupplierPgApi(supplierId: string): Promise<void> {
  await apiClient.delete(`/purchasing/suppliers/${supplierId}`);
}

export async function printSuppliersListApi(params?: {
  search?: string;
  supplierType?: string;
  selectionStatus?: string;
  periodLabel?: string;
}): Promise<void> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.supplierType && params.supplierType !== 'ALL') qs.set('supplier_type', params.supplierType);
  if (params?.selectionStatus && params.selectionStatus !== 'ALL') qs.set('selection_status', params.selectionStatus);
  if (params?.periodLabel) qs.set('period_label', params.periodLabel);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return openPurchasingHtmlInNewTab(`/purchasing/suppliers/print${suffix}`);
}

export async function exportSuppliersFileApi(
  format: 'xlsx' | 'csv' = 'xlsx',
  params?: { search?: string; supplierType?: string }
): Promise<void> {
  const qs = new URLSearchParams({ format });
  if (params?.search) qs.set('search', params.search);
  if (params?.supplierType && params.supplierType !== 'ALL') qs.set('supplier_type', params.supplierType);
  return downloadPurchasingFile(`/purchasing/suppliers/export?${qs.toString()}`, `RM-PRC-202_Daftar_Supplier.${format}`);
}

// ===========================================================================
// 2. 2.2.1 SELEKSI SUPPLIER BARU (ISO RM-PRC-206)
// ===========================================================================

export interface SupplierSelectionRecord {
  id: string;
  selectionNumber: string;
  supplierId?: string | null;
  supplierCode?: string | null;
  selectionDate: string;
  companyName: string;
  businessType?: string | null;
  supplierType: SupplierType | string;
  address?: string | null;
  phoneFax?: string | null;
  website?: string | null;
  contactPerson?: string | null;
  contactMobile?: string | null;
  email?: string | null;
  documentChecklist: Record<string, any>;
  checklistCompletedCount: number;
  checklistTotalCount: number;
  qualityScore?: number | null;
  qualityNotes?: string | null;
  costScore?: number | null;
  costNotes?: string | null;
  paymentTermOffered?: string | null;
  deliveryScore?: number | null;
  deliveryLeadTime?: string | null;
  deliveryNotes?: string | null;
  overallScore?: number | null;
  status: SupplierSelectionStatus | string;
  preparedBy?: string | null;
  preparedDate?: string | null;
  checkedBy?: string | null;
  checkedDate?: string | null;
  approvedBy?: string | null;
  approvedDate?: string | null;
  approvalNotes?: string | null;
  notes?: string | null;
  createdAt?: string | null;
}

export interface SupplierSelectionPayload {
  selectionDate: string;
  supplierId?: string | null;
  companyName: string;
  businessType?: string | null;
  supplierType: SupplierType;
  address?: string | null;
  phoneFax?: string | null;
  website?: string | null;
  contactPerson?: string | null;
  contactMobile?: string | null;
  email?: string | null;
  documentChecklist: Record<string, any>;
  qualityScore?: number | null;
  qualityNotes?: string | null;
  costScore?: number | null;
  costNotes?: string | null;
  paymentTermOffered?: string | null;
  deliveryScore?: number | null;
  deliveryLeadTime?: string | null;
  deliveryNotes?: string | null;
  submitImmediately?: boolean;
  notes?: string | null;
}

function normalizeSelection(r: any): SupplierSelectionRecord {
  // Backend document_checklist keys are snake_case inside JSONB; apiClient recursively converts keys to camelCase.
  // Normalize back to canonical snake_case checklist keys so RM_PRC_206_CHECKLIST_ITEMS always binds cleanly.
  const rawCl = r.documentChecklist || {};
  const snakeMap: Record<string, string> = {
    businessLicense: 'business_license',
    businessCard: 'business_card',
    iso9001: 'iso_9001',
    companyProfile: 'company_profile',
    catalog: 'catalog',
    tds: 'tds',
    msds: 'msds',
    rohs: 'rohs',
    coatingLineMachine: 'coating_line_machine',
    rewindingMachine: 'rewinding_machine',
    slittingMachine: 'slitting_machine',
    cuttingMachine: 'cutting_machine',
    statementLetter: 'statement_letter',
    bankReference: 'bank_reference',
    otherDocs: 'other_docs',
  };
  const checklist: Record<string, any> = {};
  Object.entries(rawCl).forEach(([k, v]) => {
    const targetKey = snakeMap[k] || k;
    checklist[targetKey] = v;
  });

  return {
    id: String(r.id),
    selectionNumber: String(r.selectionNumber || '-'),
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierCode: r.supplierCode || null,
    selectionDate: String(r.selectionDate || '').split('T')[0],
    companyName: String(r.companyName || '-'),
    businessType: r.businessType || null,
    supplierType: String(r.supplierType || 'LOCAL').toUpperCase(),
    address: r.address || null,
    phoneFax: r.phoneFax || null,
    website: r.website || null,
    contactPerson: r.contactPerson || null,
    contactMobile: r.contactMobile || null,
    email: r.email || null,
    documentChecklist: checklist,
    checklistCompletedCount: Number(r.checklistCompletedCount ?? 0),
    checklistTotalCount: Number(r.checklistTotalCount ?? 14),
    qualityScore: r.qualityScore != null ? Number(r.qualityScore) : null,
    qualityNotes: r.qualityNotes || null,
    costScore: r.costScore != null ? Number(r.costScore) : null,
    costNotes: r.costNotes || null,
    paymentTermOffered: r.paymentTermOffered || null,
    deliveryScore: r.deliveryScore != null ? Number(r.deliveryScore) : null,
    deliveryLeadTime: r.deliveryLeadTime || null,
    deliveryNotes: r.deliveryNotes || null,
    overallScore: r.overallScore != null ? Number(r.overallScore) : null,
    status: String(r.status || 'DRAFT').toUpperCase(),
    preparedBy: r.preparedBy || null,
    preparedDate: r.preparedDate ? String(r.preparedDate).split('T')[0] : null,
    checkedBy: r.checkedBy || null,
    checkedDate: r.checkedDate ? String(r.checkedDate).split('T')[0] : null,
    approvedBy: r.approvedBy || null,
    approvedDate: r.approvedDate ? String(r.approvedDate).split('T')[0] : null,
    approvalNotes: r.approvalNotes || null,
    notes: r.notes || null,
    createdAt: r.createdAt || null,
  };
}

export async function listSupplierSelectionsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  const res = await apiClient.get('/purchasing/supplier-selections', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeSelection) : [], meta };
}

export async function createSupplierSelectionApi(
  payload: SupplierSelectionPayload
): Promise<SupplierSelectionRecord> {
  const res = await apiClient.post('/purchasing/supplier-selections', payload);
  return normalizeSelection(res.data?.data || res.data);
}

export async function updateSupplierSelectionApi(
  selId: string,
  payload: Partial<SupplierSelectionPayload>
): Promise<SupplierSelectionRecord> {
  const res = await apiClient.put(`/purchasing/supplier-selections/${selId}`, payload);
  return normalizeSelection(res.data?.data || res.data);
}

export async function actionSupplierSelectionApi(
  selId: string,
  payload: {
    action: 'CHECK' | 'APPROVE' | 'REJECT';
    autoCreateSupplier?: boolean;
    supplierCode?: string | null;
    notes?: string | null;
  }
): Promise<SupplierSelectionRecord> {
  const res = await apiClient.patch(`/purchasing/supplier-selections/${selId}/action`, payload);
  return normalizeSelection(res.data?.data || res.data);
}

export async function deleteSupplierSelectionApi(selId: string): Promise<void> {
  await apiClient.delete(`/purchasing/supplier-selections/${selId}`);
}

export async function printSupplierSelectionApi(selId: string): Promise<void> {
  return openPurchasingHtmlInNewTab(`/purchasing/supplier-selections/${selId}/print`);
}

// ===========================================================================
// 3. 3.1.1 PURCHASE ORDER SUPPLIER (PO Supplier Portal & PO Supplier.xlsx)
// ===========================================================================

export interface SupplierPOItemPayload {
  itemId: string;
  supplierPartNo?: string | null;
  description?: string | null;
  unit?: string | null;
  qty: number;
  unitPrice: number;
  etdDate?: string | null;
  etaDate?: string | null;
  incomingWarehouseNote?: string | null;
  notes?: string | null;
}

export interface SupplierPOItemRecord {
  id: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  description?: string | null;
  unit?: string | null;
  qty: number;
  qtyReceived: number;
  qtyRemaining: number;
  unitPrice: number;
  totalPrice: number;
  etdDate?: string | null;
  etaDate?: string | null;
  incomingWarehouseNote?: string | null;
  notes?: string | null;
}

export interface SupplierPORecord {
  id: string;
  poNumber: string;
  prNumber?: string | null;
  supplierId?: string | null;
  supplierCode?: string | null;
  supplierName?: string | null;
  supplierAddress?: string | null;
  supplierPhone?: string | null;
  supplierFax?: string | null;
  date: string;
  requiredDate?: string | null;
  department: string;
  poCategory?: string | null;
  taxType?: string | null;
  usagePurpose?: string | null;
  attentionUp?: string | null;
  etdNote?: string | null;
  paymentTerm?: string | null;
  deliveryTerm?: string | null;
  deliveryTime?: string | null;
  shipToAddress?: string | null;
  eximDocType?: string | null;
  customsDocNumber?: string | null;
  currency: string;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
  subtotalAmount: number;
  taxAmount: number;
  grandTotalAmount: number;
  totalQty: number;
  totalQtyReceived: number;
  receivingProgressPercent: number;
  eximDocsCount: number;
  status: string;
  preparedBy?: string | null;
  checkedBy?: string | null;
  checkedAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  requestedByName?: string | null;
  approvedByPurchasing?: string | null;
  purchasingNotes?: string | null;
  notes?: string | null;
  items: SupplierPOItemRecord[];
  createdAt?: string | null;
}

export interface SupplierPOPayload {
  poNumber?: string | null;
  prNumber?: string | null;
  supplierId: string;
  date: string;
  requiredDate?: string | null;
  poCategory?: string | null;
  taxType?: string | null;
  usagePurpose?: string | null;
  attentionUp?: string | null;
  etdNote?: string | null;
  paymentTerm?: string | null;
  deliveryTerm?: string | null;
  deliveryTime?: string | null;
  shipToAddress?: string | null;
  eximDocType?: string | null;
  customsDocNumber?: string | null;
  currency?: string;
  discountPercent?: number;
  discountAmount?: number | null;
  taxRate?: number;
  preparedBy?: string | null;
  checkedBy?: string | null;
  approvedBy?: string | null;
  issueImmediately?: boolean;
  notes?: string | null;
  items: SupplierPOItemPayload[];
}

export interface PurchaseOrderRecapData {
  year: number;
  totalPoCount: number;
  totalPoAmount: number;
  byMonth: Array<{ month: number; period: string; poCount: number; totalAmount: number }>;
  bySupplier: Array<{
    supplierId: string | null;
    supplierCode: string;
    supplierName: string;
    poCount: number;
    totalAmount: number;
  }>;
  byStatus: Array<{ status: string; poCount: number; totalAmount: number }>;
}

function normalizePO(r: any): SupplierPORecord {
  return {
    id: String(r.id),
    poNumber: String(r.poNumber || '-'),
    prNumber: r.prNumber || null,
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierCode: r.supplierCode || null,
    supplierName: r.supplierName || null,
    supplierAddress: r.supplierAddress || null,
    supplierPhone: r.supplierPhone || null,
    supplierFax: r.supplierFax || null,
    date: String(r.date || '').split('T')[0],
    requiredDate: r.requiredDate ? String(r.requiredDate).split('T')[0] : null,
    department: String(r.department || 'PURCHASING'),
    poCategory: r.poCategory || 'PO_BARU',
    taxType: r.taxType || 'PAJAK',
    usagePurpose: r.usagePurpose || null,
    attentionUp: r.attentionUp || null,
    etdNote: r.etdNote || 'ASAP',
    paymentTerm: r.paymentTerm || null,
    deliveryTerm: r.deliveryTerm || null,
    deliveryTime: r.deliveryTime || null,
    shipToAddress: r.shipToAddress || null,
    eximDocType: r.eximDocType || 'DOMESTIC',
    customsDocNumber: r.customsDocNumber || null,
    currency: String(r.currency || 'IDR').toUpperCase(),
    discountPercent: Number(r.discountPercent ?? 0),
    discountAmount: Number(r.discountAmount ?? 0),
    taxRate: Number(r.taxRate ?? 11),
    subtotalAmount: Number(r.subtotalAmount ?? 0),
    taxAmount: Number(r.taxAmount ?? 0),
    grandTotalAmount: Number(r.grandTotalAmount ?? 0),
    totalQty: Number(r.totalQty ?? 0),
    totalQtyReceived: Number(r.totalQtyReceived ?? 0),
    receivingProgressPercent: Number(r.receivingProgressPercent ?? 0),
    eximDocsCount: Number(r.eximDocsCount ?? 0),
    status: String(r.status || 'DRAFT').toUpperCase(),
    preparedBy: r.preparedBy || null,
    checkedBy: r.checkedBy || null,
    checkedAt: r.checkedAt || null,
    approvedBy: r.approvedBy || null,
    approvedAt: r.approvedAt || null,
    requestedByName: r.requestedByName || null,
    approvedByPurchasing: r.approvedByPurchasing || null,
    purchasingNotes: r.purchasingNotes || null,
    notes: r.notes || null,
    items: Array.isArray(r.items)
      ? r.items.map((it: any) => ({
          id: String(it.id || ''),
          itemId: String(it.itemId || ''),
          itemCode: it.itemCode || null,
          itemName: it.itemName || null,
          partNo: it.partNo || null,
          supplierPartNo: it.supplierPartNo || null,
          description: it.description || null,
          unit: it.unit || 'Roll',
          qty: Number(it.qty ?? 0),
          qtyReceived: Number(it.qtyReceived ?? 0),
          qtyRemaining: Number(it.qtyRemaining ?? Math.max(0, Number(it.qty ?? 0) - Number(it.qtyReceived ?? 0))),
          unitPrice: Number(it.unitPrice ?? 0),
          totalPrice: Number(it.totalPrice ?? 0),
          etdDate: it.etdDate ? String(it.etdDate).split('T')[0] : null,
          etaDate: it.etaDate ? String(it.etaDate).split('T')[0] : null,
          incomingWarehouseNote: it.incomingWarehouseNote || null,
          notes: it.notes || null,
        }))
      : [],
    createdAt: r.createdAt || null,
  };
}

export async function listPurchaseOrdersPgApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  supplierId?: string;
  eximDocType?: string;
  poCategory?: string;
  dateFrom?: string;
  dateTo?: string;
  includePrDrafts?: boolean;
}) {
  const query: Record<string, unknown> = {
    page: params.page || 1,
    limit: params.limit || 20,
    includePrDrafts: params.includePrDrafts !== undefined ? params.includePrDrafts : true,
  };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;
  if (params.eximDocType && params.eximDocType !== 'ALL') query.eximDocType = params.eximDocType;
  if (params.poCategory && params.poCategory !== 'ALL') query.poCategory = params.poCategory;
  if (params.dateFrom) query.dateFrom = params.dateFrom;
  if (params.dateTo) query.dateTo = params.dateTo;

  const res = await apiClient.get('/purchasing/purchase-orders', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizePO) : [], meta };
}

export async function getPurchaseOrdersRecapApi(params: {
  year?: number;
  supplierId?: string;
}): Promise<PurchaseOrderRecapData> {
  const query: Record<string, unknown> = {};
  if (params.year) query.year = params.year;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;
  const res = await apiClient.get('/purchasing/purchase-orders/recap', { params: query });
  const d = res.data?.data || res.data || {};
  return {
    year: Number(d.year || params.year || new Date().getFullYear()),
    totalPoCount: Number(d.totalPoCount ?? 0),
    totalPoAmount: Number(d.totalPoAmount ?? 0),
    byMonth: Array.isArray(d.byMonth) ? d.byMonth : [],
    bySupplier: Array.isArray(d.bySupplier) ? d.bySupplier : [],
    byStatus: Array.isArray(d.byStatus) ? d.byStatus : [],
  };
}

export async function createPurchaseOrderPgApi(payload: SupplierPOPayload): Promise<SupplierPORecord> {
  const res = await apiClient.post('/purchasing/purchase-orders', payload);
  return normalizePO(res.data?.data || res.data);
}

export async function updatePurchaseOrderPgApi(
  poId: string,
  payload: Partial<SupplierPOPayload>
): Promise<SupplierPORecord> {
  const res = await apiClient.put(`/purchasing/purchase-orders/${poId}`, payload);
  return normalizePO(res.data?.data || res.data);
}

export async function validatePurchaseOrderPgApi(
  poId: string,
  payload: { action: 'CHECK' | 'RELEASE' | 'CANCEL'; notes?: string | null }
): Promise<SupplierPORecord> {
  const res = await apiClient.patch(`/purchasing/purchase-orders/${poId}/validate`, payload);
  return normalizePO(res.data?.data || res.data);
}

export async function deletePurchaseOrderPgApi(poId: string): Promise<void> {
  await apiClient.delete(`/purchasing/purchase-orders/${poId}`);
}

export async function printPurchaseOrderPgApi(poId: string): Promise<void> {
  return openPurchasingHtmlInNewTab(`/purchasing/purchase-orders/${poId}/print`);
}

// ===========================================================================
// 4. 3.1.1 DOKUMEN EXIM & KEPABEANAN
// ===========================================================================

export interface EximDocumentRecord {
  id: string;
  documentCode: string;
  supplierPoId?: string | null;
  poNumber?: string | null;
  supplierId?: string | null;
  supplierCode?: string | null;
  supplierName?: string | null;
  incomingReceiptId?: string | null;
  receiptNumber?: string | null;
  docType: EximDocumentType | string;
  docNumber: string;
  registrationNumber?: string | null;
  docDate: string;
  etdDate?: string | null;
  etaDate?: string | null;
  portOfLoading?: string | null;
  portOfDischarge?: string | null;
  vesselFlightNo?: string | null;
  containerNo?: string | null;
  sealNo?: string | null;
  grossWeightKg?: number | null;
  netWeightKg?: number | null;
  packageCount?: number | null;
  customsValue?: number | null;
  currency: string;
  status: EximDocumentStatus | string;
  fileUrl?: string | null;
  fileName?: string | null;
  uploadedBy?: string | null;
  notes?: string | null;
  createdAt?: string | null;
}

export interface EximDocumentPayload {
  supplierPoId?: string | null;
  supplierId?: string | null;
  incomingReceiptId?: string | null;
  docType: EximDocumentType;
  docNumber: string;
  registrationNumber?: string | null;
  docDate: string;
  etdDate?: string | null;
  etaDate?: string | null;
  portOfLoading?: string | null;
  portOfDischarge?: string | null;
  vesselFlightNo?: string | null;
  containerNo?: string | null;
  sealNo?: string | null;
  grossWeightKg?: number | null;
  netWeightKg?: number | null;
  packageCount?: number | null;
  customsValue?: number | null;
  currency?: string;
  status?: EximDocumentStatus;
  fileUrl?: string | null;
  fileName?: string | null;
  notes?: string | null;
}

function normalizeExim(r: any): EximDocumentRecord {
  return {
    id: String(r.id),
    documentCode: String(r.documentCode || '-'),
    supplierPoId: r.supplierPoId ? String(r.supplierPoId) : null,
    poNumber: r.poNumber || null,
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierCode: r.supplierCode || null,
    supplierName: r.supplierName || null,
    incomingReceiptId: r.incomingReceiptId ? String(r.incomingReceiptId) : null,
    receiptNumber: r.receiptNumber || null,
    docType: String(r.docType || 'OTHER').toUpperCase(),
    docNumber: String(r.docNumber || '-'),
    registrationNumber: r.registrationNumber || null,
    docDate: String(r.docDate || '').split('T')[0],
    etdDate: r.etdDate ? String(r.etdDate).split('T')[0] : null,
    etaDate: r.etaDate ? String(r.etaDate).split('T')[0] : null,
    portOfLoading: r.portOfLoading || null,
    portOfDischarge: r.portOfDischarge || null,
    vesselFlightNo: r.vesselFlightNo || null,
    containerNo: r.containerNo || null,
    sealNo: r.sealNo || null,
    grossWeightKg: r.grossWeightKg != null ? Number(r.grossWeightKg) : null,
    netWeightKg: r.netWeightKg != null ? Number(r.netWeightKg) : null,
    packageCount: r.packageCount != null ? Number(r.packageCount) : null,
    customsValue: r.customsValue != null ? Number(r.customsValue) : null,
    currency: String(r.currency || 'USD').toUpperCase(),
    status: String(r.status || 'SUBMITTED').toUpperCase(),
    fileUrl: r.fileUrl || null,
    fileName: r.fileName || null,
    uploadedBy: r.uploadedBy || null,
    notes: r.notes || null,
    createdAt: r.createdAt || null,
  };
}

export async function listEximDocumentsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  supplierPoId?: string;
  supplierId?: string;
  docType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.supplierPoId && params.supplierPoId !== 'ALL') query.supplierPoId = params.supplierPoId;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;
  if (params.docType && params.docType !== 'ALL') query.docType = params.docType;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.dateFrom) query.dateFrom = params.dateFrom;
  if (params.dateTo) query.dateTo = params.dateTo;

  const res = await apiClient.get('/purchasing/exim-documents', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeExim) : [], meta };
}

export async function createEximDocumentApi(payload: EximDocumentPayload): Promise<EximDocumentRecord> {
  const res = await apiClient.post('/purchasing/exim-documents', payload);
  return normalizeExim(res.data?.data || res.data);
}

export async function updateEximDocumentApi(
  eximId: string,
  payload: Partial<EximDocumentPayload>
): Promise<EximDocumentRecord> {
  const res = await apiClient.put(`/purchasing/exim-documents/${eximId}`, payload);
  return normalizeExim(res.data?.data || res.data);
}

export async function deleteEximDocumentApi(eximId: string): Promise<void> {
  await apiClient.delete(`/purchasing/exim-documents/${eximId}`);
}
