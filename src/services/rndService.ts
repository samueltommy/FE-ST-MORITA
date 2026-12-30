import { apiClient } from '../lib/apiClient';

// ===========================================================================
// SHARED HELPERS & ERROR EXTRACTION
// ===========================================================================

export function extractRndErrorMessage(
  err: any,
  fallback = 'Terjadi kesalahan pada modul R&D'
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

export function resolveRndFileUrl(fileUrl?: string | null): string {
  if (!fileUrl) return '';
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  const origin = getApiBaseUrl().replace(/\/api\/v1$/i, '');
  return `${origin}${fileUrl.startsWith('/') ? '' : '/'}${fileUrl}`;
}

async function openRndHtmlInNewTab(path: string): Promise<void> {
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

async function downloadRndFile(path: string, fallbackName: string): Promise<void> {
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
// TYPES & CONSTANTS
// ===========================================================================

export type RnDTaxonomyGroup =
  | 'CATEGORY'
  | 'PRODUCT_CATEGORY'
  | 'BACKING'
  | 'ADDITIONAL_BACKING'
  | 'ADHESIVE'
  | 'TAPE_COLOR'
  | 'TAPE_APPLICATION'
  | 'TEMPERATURE_APPLICATION'
  | 'TEMPERATURE_RESISTANCE';

export type LengthUnit = 'mm' | 'm' | 'yd';
export type RnDMaterialStatus = 'DRAFT' | 'REVIEW' | 'APPROVED';
export type SampleOriginType = 'NEW' | 'EXISTING';
export type SampleProcurementStatus =
  | 'DRAFT'
  | 'REQUESTED_TO_PURCHASING'
  | 'RFQ_SENT_TO_VENDOR'
  | 'QUOTED'
  | 'SAMPLE_ORDERED'
  | 'RECEIVED'
  | 'CANCELLED';
export type SampleTestResult = 'PENDING' | 'TESTING' | 'PASS' | 'CONDITIONAL_PASS' | 'FAIL';
export type SampleRecommendation =
  | 'APPROVE_FOR_PRODUCTION'
  | 'RETEST'
  | 'FIND_ALTERNATIVE_VENDOR'
  | 'REJECT';

export const RND_TAXONOMY_GROUP_LABELS: Record<RnDTaxonomyGroup, string> = {
  CATEGORY: '(1A) CATEGORY',
  PRODUCT_CATEGORY: '(1B / 2A) PRODUCT CATEGORY',
  BACKING: '(1G) BACKING',
  ADDITIONAL_BACKING: '(1G) ADDITIONAL BACKING',
  ADHESIVE: '(1G) ADHESIVE',
  TAPE_COLOR: '(1G) TAPE COLOR',
  TAPE_APPLICATION: '(1G) TAPE APPLICATION',
  TEMPERATURE_APPLICATION: '(1G) TEMPERATURE APPLICATION',
  TEMPERATURE_RESISTANCE: '(1G) TEMPERATURE RESISTANCE',
};

export interface SupportingSizesSpec {
  release?: { widthMm?: number | null; lengthMm?: number | null } | null;
  foam?: { widthMm?: number | null; lengthMm?: number | null } | null;
}

export interface TechnicalSpecsSpec {
  backingCode?: string | null;
  backingLabel?: string | null;
  additionalBackingCode?: string | null;
  additionalBackingLabel?: string | null;
  adhesiveCode?: string | null;
  adhesiveLabel?: string | null;
  tapeColorCode?: string | null;
  tapeColorLabel?: string | null;
  tapeApplicationCode?: string | null;
  tapeApplicationLabel?: string | null;
  tempApplicationCode?: string | null;
  tempApplicationLabel?: string | null;
  tempResistanceCode?: string | null;
  tempResistanceLabel?: string | null;
  thickness?: string | null;
  adhesiveStrength?: string | null;
  tensile?: string | null;
  elongation?: string | null;
  formulationNotes?: string | null;
}

// ===========================================================================
// 0. DASHBOARD SUMMARY & UPLOAD
// ===========================================================================

export interface RnDDashboardSummary {
  rawMaterials: {
    total: number;
    approved: number;
    draftOrReview: number;
    withRndSpecs: number;
  };
  finishProducts: {
    total: number;
    linkedToRm: number;
    approved: number;
  };
  sampleProcurements: {
    total: number;
    pendingPurchasing: number;
    quoted: number;
    ordered: number;
    received: number;
  };
  sampleMonitorings: {
    total: number;
    pendingOrTesting: number;
    passed: number;
    failed: number;
  };
  productDevelopments: {
    total: number;
    active: number;
    approved: number;
  };
  taxonomyTotalEntries: number;
}

export async function getRndDashboardSummaryApi(): Promise<RnDDashboardSummary> {
  const res = await apiClient.get('/rnd/dashboard-summary');
  const d = res.data?.data || res.data || {};
  return {
    rawMaterials: {
      total: Number(d.rawMaterials?.total ?? 0),
      approved: Number(d.rawMaterials?.approved ?? 0),
      draftOrReview: Number(d.rawMaterials?.draftOrReview ?? 0),
      withRndSpecs: Number(d.rawMaterials?.withRndSpecs ?? 0),
    },
    finishProducts: {
      total: Number(d.finishProducts?.total ?? 0),
      linkedToRm: Number(d.finishProducts?.linkedToRm ?? 0),
      approved: Number(d.finishProducts?.approved ?? 0),
    },
    sampleProcurements: {
      total: Number(d.sampleProcurements?.total ?? 0),
      pendingPurchasing: Number(d.sampleProcurements?.pendingPurchasing ?? 0),
      quoted: Number(d.sampleProcurements?.quoted ?? 0),
      ordered: Number(d.sampleProcurements?.ordered ?? 0),
      received: Number(d.sampleProcurements?.received ?? 0),
    },
    sampleMonitorings: {
      total: Number(d.sampleMonitorings?.total ?? 0),
      pendingOrTesting: Number(d.sampleMonitorings?.pendingOrTesting ?? 0),
      passed: Number(d.sampleMonitorings?.passed ?? 0),
      failed: Number(d.sampleMonitorings?.failed ?? 0),
    },
    productDevelopments: {
      total: Number(d.productDevelopments?.total ?? 0),
      active: Number(d.productDevelopments?.active ?? 0),
      approved: Number(d.productDevelopments?.approved ?? 0),
    },
    taxonomyTotalEntries: Number(d.taxonomyTotalEntries ?? 0),
  };
}

export async function uploadRndDocumentApi(
  docType: 'tds' | 'msds' | 'vendor_quotation' | 'lab_test_report' | 'spec_drawing' | 'pd_attachment' | 'rnd_other',
  file: File
): Promise<{ docType: string; fileName: string; fileType: string; fileUrl: string }> {
  const fd = new FormData();
  fd.append('doc_type', docType);
  fd.append('file', file);
  const res = await apiClient.post('/rnd/upload-document', fd, {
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
// 1. MASTER TAKSONOMI R&D (`R&D - Catagory Product.xlsx` Sheet `Database`)
// ===========================================================================

export interface RnDTaxonomyItem {
  id: string;
  groupType: RnDTaxonomyGroup;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface RnDTaxonomyResponse {
  groups: Record<RnDTaxonomyGroup, RnDTaxonomyItem[]>;
  items: RnDTaxonomyItem[];
}

function normalizeTaxonomyItem(r: any): RnDTaxonomyItem {
  return {
    id: String(r.id),
    groupType: String(r.groupType || 'CATEGORY').toUpperCase() as RnDTaxonomyGroup,
    code: String(r.code || ''),
    name: String(r.name || ''),
    description: r.description || null,
    sortOrder: Number(r.sortOrder ?? 0),
    isActive: r.isActive !== undefined ? Boolean(r.isActive) : true,
  };
}

export async function getRndTaxonomyApi(params?: {
  groupType?: string;
  search?: string;
}): Promise<RnDTaxonomyResponse> {
  const query: Record<string, unknown> = {};
  if (params?.groupType && params.groupType !== 'ALL') query.groupType = params.groupType;
  if (params?.search) query.search = params.search;
  const res = await apiClient.get('/rnd/taxonomy', { params: query });
  const d = res.data?.data || res.data || {};
  const items: RnDTaxonomyItem[] = Array.isArray(d.items) ? d.items.map(normalizeTaxonomyItem) : [];
  const groups: Record<RnDTaxonomyGroup, RnDTaxonomyItem[]> = {
    CATEGORY: [],
    PRODUCT_CATEGORY: [],
    BACKING: [],
    ADDITIONAL_BACKING: [],
    ADHESIVE: [],
    TAPE_COLOR: [],
    TAPE_APPLICATION: [],
    TEMPERATURE_APPLICATION: [],
    TEMPERATURE_RESISTANCE: [],
  };
  items.forEach((it) => {
    if (groups[it.groupType]) {
      groups[it.groupType].push(it);
    }
  });
  return { groups, items };
}

export async function createRndTaxonomyApi(payload: {
  groupType: RnDTaxonomyGroup;
  code: string;
  name: string;
  description?: string | null;
  sortOrder?: number;
}): Promise<RnDTaxonomyItem> {
  const res = await apiClient.post('/rnd/taxonomy', payload);
  return normalizeTaxonomyItem(res.data?.data || res.data);
}

export async function updateRndTaxonomyApi(
  taxId: string,
  payload: { name?: string; description?: string | null; sortOrder?: number; isActive?: boolean }
): Promise<RnDTaxonomyItem> {
  const res = await apiClient.put(`/rnd/taxonomy/${taxId}`, payload);
  return normalizeTaxonomyItem(res.data?.data || res.data);
}

export async function deleteRndTaxonomyApi(taxId: string): Promise<void> {
  await apiClient.delete(`/rnd/taxonomy/${taxId}`);
}

// ===========================================================================
// 2. 2.4 MODUL RAW MATERIAL (`01 RAW MATERIAL` — 1A..1G)
// ===========================================================================

export interface RawMaterialRecord {
  id: string;
  itemCode: string;
  name: string;
  category: string;
  subCategory?: string | null;
  rndCategoryCode?: string | null;
  rndCategoryName?: string | null;
  rndProductCategoryCode?: string | null;
  rndProductCategoryName?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  unit: string;
  brand?: string | null;
  coreType?: string | null;
  color?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  lengthUnit: LengthUnit;
  thicknessMic?: number | null;
  dimensionText?: string | null;
  supportingSizes: SupportingSizesSpec;
  technicalSpecs: TechnicalSpecsSpec;
  specificationNotes?: string | null;
  minStock: number;
  purchasePrice?: number | null;
  currency: string;
  shelfLifeDays?: number | null;
  defaultRack?: string | null;
  primarySupplierId?: string | null;
  primarySupplierName?: string | null;
  rndStatus: RnDMaterialStatus | string;
  tdsDocumentUrl?: string | null;
  msdsDocumentUrl?: string | null;
  derivedFgCount: number;
  isActive: boolean;
  createdAt?: string | null;
}

export interface RawMaterialPayload {
  rndCategoryCode: string;
  rndProductCategoryCode: string;
  name: string;
  itemCode?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  specificationNotes?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  lengthUnit?: LengthUnit;
  thicknessMic?: number | null;
  dimensionText?: string | null;
  supportingSizes?: SupportingSizesSpec | null;
  technicalSpecs?: TechnicalSpecsSpec | null;
  itemCategory?: 'RAW_MATERIAL' | 'SUPPORTING_MATERIAL' | 'WIP' | 'SPARE_PART';
  unit?: string;
  brand?: string | null;
  coreType?: string | null;
  color?: string | null;
  minStock?: number;
  purchasePrice?: number;
  currency?: string;
  shelfLifeDays?: number | null;
  defaultRack?: string | null;
  primarySupplierId?: string | null;
  rndStatus?: RnDMaterialStatus;
  tdsDocumentUrl?: string | null;
  msdsDocumentUrl?: string | null;
}

function normalizeRawMaterial(r: any): RawMaterialRecord {
  return {
    id: String(r.id),
    itemCode: String(r.itemCode || '-'),
    name: String(r.name || '-'),
    category: String(r.category || 'RAW_MATERIAL'),
    subCategory: r.subCategory || null,
    rndCategoryCode: r.rndCategoryCode || null,
    rndCategoryName: r.rndCategoryName || null,
    rndProductCategoryCode: r.rndProductCategoryCode || null,
    rndProductCategoryName: r.rndProductCategoryName || null,
    partNo: r.partNo || null,
    supplierPartNo: r.supplierPartNo || null,
    unit: String(r.unit || 'ROLL'),
    brand: r.brand || null,
    coreType: r.coreType || null,
    color: r.color || null,
    widthMm: r.widthMm != null ? Number(r.widthMm) : null,
    lengthM: r.lengthM != null ? Number(r.lengthM) : null,
    lengthUnit: (r.lengthUnit || 'm') as LengthUnit,
    thicknessMic: r.thicknessMic != null ? Number(r.thicknessMic) : null,
    dimensionText: r.dimensionText || null,
    supportingSizes: r.supportingSizes || {},
    technicalSpecs: r.technicalSpecs || {},
    specificationNotes: r.specificationNotes || null,
    minStock: Number(r.minStock ?? 0),
    purchasePrice: r.purchasePrice != null ? Number(r.purchasePrice) : null,
    currency: String(r.currency || 'IDR'),
    shelfLifeDays: r.shelfLifeDays != null ? Number(r.shelfLifeDays) : null,
    defaultRack: r.defaultRack || null,
    primarySupplierId: r.primarySupplierId ? String(r.primarySupplierId) : null,
    primarySupplierName: r.primarySupplierName || null,
    rndStatus: String(r.rndStatus || 'APPROVED').toUpperCase(),
    tdsDocumentUrl: r.tdsDocumentUrl || null,
    msdsDocumentUrl: r.msdsDocumentUrl || null,
    derivedFgCount: Number(r.derivedFgCount ?? 0),
    isActive: r.isActive !== undefined ? Boolean(r.isActive) : true,
    createdAt: r.createdAt || null,
  };
}

export async function listRawMaterialsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  rndCategoryCode?: string;
  rndProductCategoryCode?: string;
  rndStatus?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.rndCategoryCode && params.rndCategoryCode !== 'ALL') query.rndCategoryCode = params.rndCategoryCode;
  if (params.rndProductCategoryCode && params.rndProductCategoryCode !== 'ALL') {
    query.rndProductCategoryCode = params.rndProductCategoryCode;
  }
  if (params.rndStatus && params.rndStatus !== 'ALL') query.rndStatus = params.rndStatus;

  const res = await apiClient.get('/rnd/raw-materials', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeRawMaterial) : [], meta };
}

export async function lookupRawMaterialsApi(params?: {
  rndProductCategoryCode?: string;
  search?: string;
}): Promise<RawMaterialRecord[]> {
  const query: Record<string, unknown> = {};
  if (params?.rndProductCategoryCode && params.rndProductCategoryCode !== 'ALL') {
    query.rndProductCategoryCode = params.rndProductCategoryCode;
  }
  if (params?.search) query.search = params.search;
  const res = await apiClient.get('/rnd/raw-materials/lookup', { params: query });
  const raw = res.data?.data || [];
  return Array.isArray(raw) ? raw.map(normalizeRawMaterial) : [];
}

export async function createRawMaterialApi(payload: RawMaterialPayload): Promise<RawMaterialRecord> {
  const res = await apiClient.post('/rnd/raw-materials', payload);
  return normalizeRawMaterial(res.data?.data || res.data);
}

export async function updateRawMaterialApi(
  itemId: string,
  payload: Partial<RawMaterialPayload>
): Promise<RawMaterialRecord> {
  const res = await apiClient.put(`/rnd/raw-materials/${itemId}`, payload);
  return normalizeRawMaterial(res.data?.data || res.data);
}

export async function deleteRawMaterialApi(itemId: string): Promise<void> {
  await apiClient.delete(`/rnd/raw-materials/${itemId}`);
}

export async function printRawMaterialApi(itemId: string): Promise<void> {
  return openRndHtmlInNewTab(`/rnd/raw-materials/${itemId}/print`);
}

// ===========================================================================
// 3. 2.5 MODUL FINISH PRODUCT (`02 FINISH GOOD` — 2A..2D + Unit & Brand)
// ===========================================================================

export interface FinishProductRecord {
  id: string;
  itemCode: string;
  name: string;
  category: string;
  subCategory?: string | null;
  rndCategoryCode?: string | null;
  rndCategoryName?: string | null;
  rndProductCategoryCode?: string | null;
  rndProductCategoryName?: string | null;
  parentRmItemId?: string | null;
  parentRmItemCode?: string | null;
  parentRmItemName?: string | null;
  partNo?: string | null;
  unit: string;
  brand?: string | null;
  coreType?: string | null;
  color?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  lengthUnit: LengthUnit;
  thicknessMic?: number | null;
  dimensionText?: string | null;
  technicalSpecs: TechnicalSpecsSpec;
  specificationNotes?: string | null;
  unitPrice: number;
  currency: string;
  minStock: number;
  shelfLifeDays?: number | null;
  defaultRack?: string | null;
  rndStatus: RnDMaterialStatus | string;
  tdsDocumentUrl?: string | null;
  msdsDocumentUrl?: string | null;
  isActive: boolean;
  createdAt?: string | null;
}

export interface FinishProductPayload {
  rndProductCategoryCode?: string | null;
  rndCategoryCode?: string | null;
  parentRmItemId?: string | null;
  name?: string | null;
  itemCode?: string | null;
  partNo?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  lengthUnit?: LengthUnit;
  thicknessMic?: number | null;
  dimensionText?: string | null;
  unit: string;
  brand?: string | null;
  coreType?: string | null;
  color?: string | null;
  technicalSpecs?: TechnicalSpecsSpec | null;
  specificationNotes?: string | null;
  unitPrice?: number;
  currency?: string;
  minStock?: number;
  shelfLifeDays?: number | null;
  defaultRack?: string | null;
  rndStatus?: RnDMaterialStatus;
  tdsDocumentUrl?: string | null;
  msdsDocumentUrl?: string | null;
}

function normalizeFinishProduct(r: any): FinishProductRecord {
  return {
    id: String(r.id),
    itemCode: String(r.itemCode || '-'),
    name: String(r.name || '-'),
    category: String(r.category || 'FINISH_GOOD'),
    subCategory: r.subCategory || null,
    rndCategoryCode: r.rndCategoryCode || null,
    rndCategoryName: r.rndCategoryName || null,
    rndProductCategoryCode: r.rndProductCategoryCode || null,
    rndProductCategoryName: r.rndProductCategoryName || null,
    parentRmItemId: r.parentRmItemId ? String(r.parentRmItemId) : null,
    parentRmItemCode: r.parentRmItemCode || null,
    parentRmItemName: r.parentRmItemName || null,
    partNo: r.partNo || null,
    unit: String(r.unit || 'ROLL'),
    brand: r.brand || null,
    coreType: r.coreType || null,
    color: r.color || null,
    widthMm: r.widthMm != null ? Number(r.widthMm) : null,
    lengthM: r.lengthM != null ? Number(r.lengthM) : null,
    lengthUnit: (r.lengthUnit || 'm') as LengthUnit,
    thicknessMic: r.thicknessMic != null ? Number(r.thicknessMic) : null,
    dimensionText: r.dimensionText || null,
    technicalSpecs: r.technicalSpecs || {},
    specificationNotes: r.specificationNotes || null,
    unitPrice: Number(r.unitPrice ?? 0),
    currency: String(r.currency || 'IDR'),
    minStock: Number(r.minStock ?? 0),
    shelfLifeDays: r.shelfLifeDays != null ? Number(r.shelfLifeDays) : null,
    defaultRack: r.defaultRack || null,
    rndStatus: String(r.rndStatus || 'APPROVED').toUpperCase(),
    tdsDocumentUrl: r.tdsDocumentUrl || null,
    msdsDocumentUrl: r.msdsDocumentUrl || null,
    isActive: r.isActive !== undefined ? Boolean(r.isActive) : true,
    createdAt: r.createdAt || null,
  };
}

export async function listFinishProductsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  rndProductCategoryCode?: string;
  parentRmItemId?: string;
  brand?: string;
  rndStatus?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.rndProductCategoryCode && params.rndProductCategoryCode !== 'ALL') {
    query.rndProductCategoryCode = params.rndProductCategoryCode;
  }
  if (params.parentRmItemId && params.parentRmItemId !== 'ALL') query.parentRmItemId = params.parentRmItemId;
  if (params.brand) query.brand = params.brand;
  if (params.rndStatus && params.rndStatus !== 'ALL') query.rndStatus = params.rndStatus;

  const res = await apiClient.get('/rnd/finish-products', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeFinishProduct) : [], meta };
}

export async function createFinishProductApi(payload: FinishProductPayload): Promise<FinishProductRecord> {
  const res = await apiClient.post('/rnd/finish-products', payload);
  return normalizeFinishProduct(res.data?.data || res.data);
}

export async function updateFinishProductApi(
  itemId: string,
  payload: Partial<FinishProductPayload>
): Promise<FinishProductRecord> {
  const res = await apiClient.put(`/rnd/finish-products/${itemId}`, payload);
  return normalizeFinishProduct(res.data?.data || res.data);
}

export async function deleteFinishProductApi(itemId: string): Promise<void> {
  await apiClient.delete(`/rnd/finish-products/${itemId}`);
}

export async function printFinishProductApi(itemId: string): Promise<void> {
  return openRndHtmlInNewTab(`/rnd/finish-products/${itemId}/print`);
}

// ===========================================================================
// 4. 3.3 PENGADAAN & PERMINTAAN HARGA SAMPEL (R&D <-> PURCHASING)
// ===========================================================================

export interface SampleProcurementRecord {
  id: string;
  requestNumber: string;
  requestDate: string;
  sampleOriginType: SampleOriginType | string;
  productDevelopmentId?: string | null;
  projectCode?: string | null;
  itemId?: string | null;
  itemCode?: string | null;
  supplierId?: string | null;
  supplierCode?: string | null;
  supplierName?: string | null;
  vendorNameManual?: string | null;
  productCodeRef?: string | null;
  productName: string;
  categoryCode?: string | null;
  productCategoryCode?: string | null;
  sizeSpec?: string | null;
  materialSpec?: string | null;
  qtyRequested: number;
  unit: string;
  targetPrice?: number | null;
  targetCurrency: string;
  requiredDate?: string | null;
  requestedByName?: string | null;
  purchasingPic?: string | null;
  vendorQuotedPrice?: number | null;
  vendorCurrency: string;
  vendorMoq?: string | null;
  vendorLeadTime?: string | null;
  paymentTerm?: string | null;
  quotationRefNo?: string | null;
  quotationFileUrl?: string | null;
  quotedAt?: string | null;
  estimatedArrivalDate?: string | null;
  actualArrivalDate?: string | null;
  qtyReceived: number;
  status: SampleProcurementStatus | string;
  rndNotes?: string | null;
  purchasingNotes?: string | null;
  monitoringCount: number;
  createdMonitoringId?: string | null;
  createdAt?: string | null;
}

export interface SampleProcurementPayload {
  requestDate: string;
  sampleOriginType: SampleOriginType;
  productDevelopmentId?: string | null;
  itemId?: string | null;
  supplierId?: string | null;
  vendorNameManual?: string | null;
  productCodeRef?: string | null;
  productName: string;
  categoryCode?: string | null;
  productCategoryCode?: string | null;
  sizeSpec?: string | null;
  materialSpec?: string | null;
  qtyRequested: number;
  unit: string;
  targetPrice?: number | null;
  targetCurrency?: string;
  requiredDate?: string | null;
  submitToPurchasing?: boolean;
  rndNotes?: string | null;
}

function normalizeProcurement(r: any): SampleProcurementRecord {
  return {
    id: String(r.id),
    requestNumber: String(r.requestNumber || '-'),
    requestDate: String(r.requestDate || '').split('T')[0],
    sampleOriginType: String(r.sampleOriginType || 'NEW').toUpperCase(),
    productDevelopmentId: r.productDevelopmentId ? String(r.productDevelopmentId) : null,
    projectCode: r.projectCode || null,
    itemId: r.itemId ? String(r.itemId) : null,
    itemCode: r.itemCode || null,
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierCode: r.supplierCode || null,
    supplierName: r.supplierName || null,
    vendorNameManual: r.vendorNameManual || null,
    productCodeRef: r.productCodeRef || null,
    productName: String(r.productName || '-'),
    categoryCode: r.categoryCode || null,
    productCategoryCode: r.productCategoryCode || null,
    sizeSpec: r.sizeSpec || null,
    materialSpec: r.materialSpec || null,
    qtyRequested: Number(r.qtyRequested ?? 1),
    unit: String(r.unit || 'ROLL'),
    targetPrice: r.targetPrice != null ? Number(r.targetPrice) : null,
    targetCurrency: String(r.targetCurrency || 'IDR'),
    requiredDate: r.requiredDate ? String(r.requiredDate).split('T')[0] : null,
    requestedByName: r.requestedByName || null,
    purchasingPic: r.purchasingPic || null,
    vendorQuotedPrice: r.vendorQuotedPrice != null ? Number(r.vendorQuotedPrice) : null,
    vendorCurrency: String(r.vendorCurrency || 'USD'),
    vendorMoq: r.vendorMoq || null,
    vendorLeadTime: r.vendorLeadTime || null,
    paymentTerm: r.paymentTerm || null,
    quotationRefNo: r.quotationRefNo || null,
    quotationFileUrl: r.quotationFileUrl || null,
    quotedAt: r.quotedAt || null,
    estimatedArrivalDate: r.estimatedArrivalDate ? String(r.estimatedArrivalDate).split('T')[0] : null,
    actualArrivalDate: r.actualArrivalDate ? String(r.actualArrivalDate).split('T')[0] : null,
    qtyReceived: Number(r.qtyReceived ?? 0),
    status: String(r.status || 'DRAFT').toUpperCase(),
    rndNotes: r.rndNotes || null,
    purchasingNotes: r.purchasingNotes || null,
    monitoringCount: Number(r.monitoringCount ?? 0),
    createdMonitoringId: r.createdMonitoringId ? String(r.createdMonitoringId) : null,
    createdAt: r.createdAt || null,
  };
}

export async function listSampleProcurementsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  sampleOriginType?: string;
  supplierId?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.sampleOriginType && params.sampleOriginType !== 'ALL') query.sampleOriginType = params.sampleOriginType;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;

  const res = await apiClient.get('/rnd/sample-procurements', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeProcurement) : [], meta };
}

export async function createSampleProcurementApi(
  payload: SampleProcurementPayload
): Promise<SampleProcurementRecord> {
  const res = await apiClient.post('/rnd/sample-procurements', payload);
  return normalizeProcurement(res.data?.data || res.data);
}

export async function updateSampleProcurementApi(
  procId: string,
  payload: Partial<SampleProcurementPayload>
): Promise<SampleProcurementRecord> {
  const res = await apiClient.put(`/rnd/sample-procurements/${procId}`, payload);
  return normalizeProcurement(res.data?.data || res.data);
}

export async function actionSampleProcurementApi(
  procId: string,
  payload: {
    action: 'SUBMIT_TO_PURCHASING' | 'SEND_RFQ' | 'RECORD_QUOTE' | 'ORDER_SAMPLE' | 'CANCEL';
    supplierId?: string | null;
    vendorNameManual?: string | null;
    vendorQuotedPrice?: number | null;
    vendorCurrency?: string | null;
    vendorMoq?: string | null;
    vendorLeadTime?: string | null;
    paymentTerm?: string | null;
    quotationRefNo?: string | null;
    quotationFileUrl?: string | null;
    estimatedArrivalDate?: string | null;
    purchasingNotes?: string | null;
  }
): Promise<SampleProcurementRecord> {
  const res = await apiClient.patch(`/rnd/sample-procurements/${procId}/action`, payload);
  return normalizeProcurement(res.data?.data || res.data);
}

export async function receiveSampleProcurementApi(
  procId: string,
  payload: {
    actualArrivalDate: string;
    qtyReceived: number;
    lotNumber?: string | null;
    autoCreateMonitoring?: boolean;
    notes?: string | null;
  }
): Promise<SampleProcurementRecord> {
  const res = await apiClient.patch(`/rnd/sample-procurements/${procId}/receive`, payload);
  return normalizeProcurement(res.data?.data || res.data);
}

export async function deleteSampleProcurementApi(procId: string): Promise<void> {
  await apiClient.delete(`/rnd/sample-procurements/${procId}`);
}

export async function printSampleProcurementApi(procId: string): Promise<void> {
  return openRndHtmlInNewTab(`/rnd/sample-procurements/${procId}/print`);
}

// ===========================================================================
// 5. 3.4 PEMANTAUAN SAMPEL (HISTORI PENGUJIAN SAMPEL SUPPLIER)
// ===========================================================================

export interface SampleUsageLog {
  qtyOut: number;
  usageDate: string;
  purpose: string;
  takenBy?: string;
  notes?: string;
}

export interface SampleMonitoringRecord {
  id: string;
  monitoringNumber: string;
  sampleProcurementId?: string | null;
  procurementRequestNumber?: string | null;
  productDevelopmentId?: string | null;
  projectCode?: string | null;
  supplierId?: string | null;
  supplierCode?: string | null;
  supplierName?: string | null;
  itemId?: string | null;
  productCode: string;
  productName: string;
  lotNumber?: string | null;
  sizeSpec?: string | null;
  receivedDate: string;
  qtyIn: number;
  qtyOut: number;
  qtyRemaining: number;
  unit: string;
  moq?: string | null;
  unitPrice: number;
  currency: string;
  usageLogs: SampleUsageLog[];
  testParameters: Record<string, any>;
  testResult: SampleTestResult | string;
  testSummary?: string | null;
  recommendation?: SampleRecommendation | string | null;
  testedBy?: string | null;
  testedDate?: string | null;
  testReportUrl?: string | null;
  notes?: string | null;
  createdAt?: string | null;
}

export interface SampleMonitoringPayload {
  sampleProcurementId?: string | null;
  productDevelopmentId?: string | null;
  supplierId?: string | null;
  supplierCode?: string | null;
  supplierName?: string | null;
  itemId?: string | null;
  productCode: string;
  productName: string;
  lotNumber?: string | null;
  sizeSpec?: string | null;
  receivedDate: string;
  qtyIn: number;
  qtyOut?: number;
  unit: string;
  moq?: string | null;
  unitPrice?: number;
  currency?: string;
  testParameters?: Record<string, any> | null;
  testResult?: SampleTestResult;
  testSummary?: string | null;
  recommendation?: SampleRecommendation | null;
  testedBy?: string | null;
  testedDate?: string | null;
  testReportUrl?: string | null;
  notes?: string | null;
}

function normalizeMonitoring(r: any): SampleMonitoringRecord {
  return {
    id: String(r.id),
    monitoringNumber: String(r.monitoringNumber || '-'),
    sampleProcurementId: r.sampleProcurementId ? String(r.sampleProcurementId) : null,
    procurementRequestNumber: r.procurementRequestNumber || null,
    productDevelopmentId: r.productDevelopmentId ? String(r.productDevelopmentId) : null,
    projectCode: r.projectCode || null,
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierCode: r.supplierCode || null,
    supplierName: r.supplierName || null,
    itemId: r.itemId ? String(r.itemId) : null,
    productCode: String(r.productCode || '-'),
    productName: String(r.productName || '-'),
    lotNumber: r.lotNumber || null,
    sizeSpec: r.sizeSpec || null,
    receivedDate: String(r.receivedDate || '').split('T')[0],
    qtyIn: Number(r.qtyIn ?? 0),
    qtyOut: Number(r.qtyOut ?? 0),
    qtyRemaining: Number(r.qtyRemaining ?? Math.max(0, Number(r.qtyIn ?? 0) - Number(r.qtyOut ?? 0))),
    unit: String(r.unit || 'ROLL'),
    moq: r.moq || null,
    unitPrice: Number(r.unitPrice ?? 0),
    currency: String(r.currency || 'IDR'),
    usageLogs: Array.isArray(r.usageLogs) ? r.usageLogs : [],
    testParameters: r.testParameters || {},
    testResult: String(r.testResult || 'PENDING').toUpperCase(),
    testSummary: r.testSummary || null,
    recommendation: r.recommendation || null,
    testedBy: r.testedBy || null,
    testedDate: r.testedDate ? String(r.testedDate).split('T')[0] : null,
    testReportUrl: r.testReportUrl || null,
    notes: r.notes || null,
    createdAt: r.createdAt || null,
  };
}

export async function listSampleMonitoringsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  testResult?: string;
  supplierId?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.testResult && params.testResult !== 'ALL') query.testResult = params.testResult;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;

  const res = await apiClient.get('/rnd/sample-monitorings', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeMonitoring) : [], meta };
}

export async function createSampleMonitoringApi(
  payload: SampleMonitoringPayload
): Promise<SampleMonitoringRecord> {
  const res = await apiClient.post('/rnd/sample-monitorings', payload);
  return normalizeMonitoring(res.data?.data || res.data);
}

export async function updateSampleMonitoringApi(
  monId: string,
  payload: Partial<SampleMonitoringPayload>
): Promise<SampleMonitoringRecord> {
  const res = await apiClient.put(`/rnd/sample-monitorings/${monId}`, payload);
  return normalizeMonitoring(res.data?.data || res.data);
}

export async function recordSampleUsageOutApi(
  monId: string,
  payload: {
    qtyOut: number;
    usageDate: string;
    purpose: string;
    takenBy?: string | null;
    notes?: string | null;
  }
): Promise<SampleMonitoringRecord> {
  const res = await apiClient.post(`/rnd/sample-monitorings/${monId}/usage-out`, payload);
  return normalizeMonitoring(res.data?.data || res.data);
}

export async function recordSampleTestResultApi(
  monId: string,
  payload: {
    testResult: SampleTestResult;
    testParameters?: Record<string, any> | null;
    testSummary?: string | null;
    recommendation?: SampleRecommendation | null;
    testedBy?: string | null;
    testedDate: string;
    testReportUrl?: string | null;
    notes?: string | null;
  }
): Promise<SampleMonitoringRecord> {
  const res = await apiClient.patch(`/rnd/sample-monitorings/${monId}/test-result`, payload);
  return normalizeMonitoring(res.data?.data || res.data);
}

export async function deleteSampleMonitoringApi(monId: string): Promise<void> {
  await apiClient.delete(`/rnd/sample-monitorings/${monId}`);
}

export async function exportSampleMonitoringsApi(
  format: 'xlsx' | 'csv' = 'xlsx',
  params?: { search?: string; testResult?: string }
): Promise<void> {
  const qs = new URLSearchParams({ format });
  if (params?.search) qs.set('search', params.search);
  if (params?.testResult && params.testResult !== 'ALL') qs.set('test_result', params.testResult);
  return downloadRndFile(`/rnd/sample-monitorings/export?${qs.toString()}`, `Pemantauan_Sampel_RnD_3.4.${format}`);
}

export async function printSampleMonitoringApi(monId: string): Promise<void> {
  return openRndHtmlInNewTab(`/rnd/sample-monitorings/${monId}/print`);
}

// ===========================================================================
// 6. 4.2 PEMANTAUAN PENGEMBANGAN PRODUK (RM-PD-101 — PD SHEET & APPROVAL)
// ===========================================================================

export type ProductDevStatus =
  | 'DRAFT'
  | 'TRIAL'
  | 'SAMPLE_SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface PdSheetData {
  customerSupplierData?: {
    address?: string;
    phone?: string;
    fax?: string;
    website?: string;
    email?: string;
    businessLine?: string;
    mobilePhone?: string;
    contactPerson?: string;
    existingSupplier?: string;
    resources?: string;
    competitor?: string;
  };
  purpose?: {
    type?: string;
    items?: string[];
    remark?: string;
  };
  marketData?: {
    type?: string;
    items?: string[];
    remark?: string;
  };
  existingProductSpec?: {
    productForm?: string;
    isTape?: boolean;
    isDieCut?: boolean;
    productNo?: string;
    brand?: string;
    historyPrice?: string;
    lastOrderDate?: string;
    ppnMode?: string;
    competitor?: string;
    partName?: string;
    partRawMaterial?: string;
    endProduct?: string;
    remark?: string;
  };
  materialProperties?: {
    color?: string;
    backingMaterial?: string;
    adhesiveMaterial?: string;
    thickness?: string;
    width?: string;
    length?: string;
    adhesion?: string;
    tensileStrength?: string;
    elongation?: string;
    temperature?: string;
    flameRetardant?: 'YES' | 'NO' | '';
    humidity?: string;
    other?: string;
  };
  applicationFunction?: {
    application?: string;
    function?: string;
    notes?: string;
  };
  originalSampleProduct?: {
    available?: 'Available' | 'Unavailable' | '';
    size?: string;
    qty?: string;
    remark?: string;
  };
  originalSamplePart?: {
    available?: 'Available' | 'Unavailable' | '';
    size?: string;
    qty?: string;
    remark?: string;
  };
  signatures?: {
    madeBy?: string;
    proposedBy?: string;
    receivedByPd?: string;
    receivedByRnd?: string;
  };
  approvalDetails?: {
    moq?: string;
    materialSpecSummary?: string;
    drawingRef?: string;
    sampleStatus?: string;
    rejectionReason?: string;
  };
}

export interface ProductDevelopmentRecord {
  id: string;
  projectCode: string;
  category: string;
  productName: string;
  sizeSpec?: string | null;
  targetPrice: number;
  monthlyQtyEstimate: number;
  customerId?: string | null;
  customerName?: string | null;
  requestedById?: string | null;
  requestedByName?: string | null;
  specDocumentUrl?: string | null;
  specVersion: string;
  specNotes?: string | null;
  trialNotes?: string | null;
  status: ProductDevStatus | string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  approvalNotes?: string | null;
  requestDate?: string | null;
  pdSheetData: PdSheetData;
  createdAt?: string | null;
}

export interface ProductDevelopmentPayload {
  category: string;
  productName: string;
  sizeSpec?: string | null;
  targetPrice?: number;
  monthlyQtyEstimate?: number;
  customerId?: string | null;
  customerName?: string | null;
  specDocumentUrl?: string | null;
  specVersion?: string;
  specNotes?: string | null;
  trialNotes?: string | null;
  status?: ProductDevStatus;
  requestDate?: string | null;
  pdSheetData?: PdSheetData;
}

export interface ProductDevApprovePayload {
  action: 'APPROVE' | 'REJECT';
  specDocumentUrl?: string | null;
  specVersion?: string | null;
  moq?: string | null;
  materialSpecSummary?: string | null;
  drawingRef?: string | null;
  sampleStatus?: string | null;
  notes?: string | null;
}

function normalizeProductDev(r: any): ProductDevelopmentRecord {
  return {
    id: String(r.id),
    projectCode: String(r.projectCode || '-'),
    category: String(r.category || '-'),
    productName: String(r.productName || '-'),
    sizeSpec: r.sizeSpec || null,
    targetPrice: Number(r.targetPrice ?? 0),
    monthlyQtyEstimate: Number(r.monthlyQtyEstimate ?? 0),
    customerId: r.customerId ? String(r.customerId) : null,
    customerName: r.customerName || null,
    requestedById: r.requestedById ? String(r.requestedById) : null,
    requestedByName: r.requestedByName || null,
    specDocumentUrl: r.specDocumentUrl || null,
    specVersion: String(r.specVersion || 'v1.0'),
    specNotes: r.specNotes || null,
    trialNotes: r.trialNotes || null,
    status: String(r.status || 'DRAFT').toUpperCase(),
    approvedBy: r.approvedBy || null,
    approvedAt: r.approvedAt || null,
    approvalNotes: r.approvalNotes || null,
    requestDate: r.requestDate ? String(r.requestDate).split('T')[0] : null,
    pdSheetData: (r.pdSheetData && typeof r.pdSheetData === 'object' ? r.pdSheetData : {}) as PdSheetData,
    createdAt: r.createdAt || null,
  };
}

export async function listProductDevelopmentsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'ALL') query.status = params.status;

  const res = await apiClient.get('/rnd/product-developments', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeProductDev) : [], meta };
}

export async function createProductDevelopmentApi(
  payload: ProductDevelopmentPayload
): Promise<ProductDevelopmentRecord> {
  const res = await apiClient.post('/rnd/product-developments', payload);
  return normalizeProductDev(res.data?.data || res.data);
}

export async function updateProductDevelopmentApi(
  devId: string,
  payload: Partial<ProductDevelopmentPayload>
): Promise<ProductDevelopmentRecord> {
  const res = await apiClient.put(`/rnd/product-developments/${devId}`, payload);
  return normalizeProductDev(res.data?.data || res.data);
}

export async function approveProductDevelopmentApi(
  devId: string,
  payload: ProductDevApprovePayload
): Promise<ProductDevelopmentRecord> {
  const res = await apiClient.patch(`/rnd/product-developments/${devId}/approve-sample`, payload);
  return normalizeProductDev(res.data?.data || res.data);
}

export async function deleteProductDevelopmentApi(devId: string): Promise<void> {
  await apiClient.delete(`/rnd/product-developments/${devId}`);
}

export async function printProductDevelopmentApi(devId: string): Promise<void> {
  return openRndHtmlInNewTab(`/rnd/product-developments/${devId}/print-approval`);
}
