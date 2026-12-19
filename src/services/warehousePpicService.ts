import { apiClient } from '../lib/apiClient';

// ===========================================================================
// SHARED HELPERS & ERROR EXTRACTION
// ===========================================================================

export function extractWarehouseErrorMessage(err: any, fallback = 'Terjadi kesalahan pada modul Warehouse & PPIC'): string {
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

async function openHtmlInNewTab(path: string, method: 'GET' | 'POST' = 'GET', body?: Record<string, unknown>): Promise<void> {
  const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const token = localStorage.getItem('samhance_access_token') || '';
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method === 'POST') headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: method === 'POST' && body ? JSON.stringify(body) : undefined,
  });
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

// ===========================================================================
// ENUMS & LOOKUPS
// ===========================================================================

export type ItemCategory =
  | 'RAW_MATERIAL'
  | 'WIP'
  | 'FINISH_GOOD'
  | 'SUPPORTING_MATERIAL'
  | 'SPARE_PART'
  | 'NON_INVENTORY';

export type NonInventorySubCategory =
  | 'ATK'
  | 'K3_SAFETY'
  | 'CLEANING_TOOLS'
  | 'CONSUMABLE_PABRIK'
  | 'OFFICE_SUPPLIES'
  | 'OTHER_NON_INVENTORY';

export type WarehouseZone = 'RM' | 'BOPP' | 'PENDUKUNG' | 'WIP' | 'FG' | 'FG_TRANSIT' | 'RETURN';

export type StockBatchStatus = 'AVAILABLE' | 'HOLD' | 'QUARANTINE' | 'REJECTED';

export type PRExpectedFor = 'STOCK' | 'CAPITAL_EQUIPMENT' | 'ENGINEERING' | 'PROJECT';

export interface WarehouseSupplierOption {
  id: string;
  supplierCode: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  paymentTerm?: string | null;
}

export interface WarehouseDashboardSummary {
  items: {
    total: number;
    inventoryCount: number;
    nonInventoryCount: number;
    lowStockCount: number;
  };
  productStocks: {
    totalBatches: number;
    holdBatches: number;
    expiredBatches: number;
    nearExpiry30dBatches: number;
    hiddenBatches: number;
    totalStockValue: number;
    byZone: Array<{
      zone: string;
      batchCount: number;
      totalQty: number;
      holdCount: number;
    }>;
  };
  purchaseRequests: {
    draft: number;
    requestedPendingApproval: number;
    approvedPoOpen: number;
    partialReceived: number;
    completed: number;
    rejected: number;
  };
  receiving: {
    totalReceipts: number;
    pendingIqcReceipts: number;
    pendingIqcTasks: number;
  };
}

export async function getWarehouseDashboardSummaryApi(): Promise<WarehouseDashboardSummary> {
  const res = await apiClient.get('/warehouse/dashboard-summary');
  const d = (res.data?.data || res.data || {}) as any;
  return {
    items: {
      total: Number(d.items?.total ?? 0),
      inventoryCount: Number(d.items?.inventoryCount ?? 0),
      nonInventoryCount: Number(d.items?.nonInventoryCount ?? 0),
      lowStockCount: Number(d.items?.lowStockCount ?? 0),
    },
    productStocks: {
      totalBatches: Number(d.productStocks?.totalBatches ?? 0),
      holdBatches: Number(d.productStocks?.holdBatches ?? 0),
      expiredBatches: Number(d.productStocks?.expiredBatches ?? 0),
      nearExpiry30dBatches: Number(d.productStocks?.nearExpiry30dBatches ?? 0),
      hiddenBatches: Number(d.productStocks?.hiddenBatches ?? 0),
      totalStockValue: Number(d.productStocks?.totalStockValue ?? 0),
      byZone: Array.isArray(d.productStocks?.byZone)
        ? d.productStocks.byZone.map((z: any) => ({
            zone: String(z.zone || 'RM'),
            batchCount: Number(z.batchCount ?? 0),
            totalQty: Number(z.totalQty ?? 0),
            holdCount: Number(z.holdCount ?? 0),
          }))
        : [],
    },
    purchaseRequests: {
      draft: Number(d.purchaseRequests?.draft ?? 0),
      requestedPendingApproval: Number(d.purchaseRequests?.requestedPendingApproval ?? 0),
      approvedPoOpen: Number(d.purchaseRequests?.approvedPoOpen ?? 0),
      partialReceived: Number(d.purchaseRequests?.partialReceived ?? 0),
      completed: Number(d.purchaseRequests?.completed ?? 0),
      rejected: Number(d.purchaseRequests?.rejected ?? 0),
    },
    receiving: {
      totalReceipts: Number(d.receiving?.totalReceipts ?? 0),
      pendingIqcReceipts: Number(d.receiving?.pendingIqcReceipts ?? 0),
      pendingIqcTasks: Number(d.receiving?.pendingIqcTasks ?? 0),
    },
  };
}

export async function listWarehouseSuppliersApi(search?: string): Promise<WarehouseSupplierOption[]> {
  try {
    const res = await apiClient.get('/warehouse/suppliers', {
      params: search ? { search } : undefined,
    });
    const raw = res.data?.data || (Array.isArray(res.data) ? res.data : []);
    if (!Array.isArray(raw)) return [];
    return raw.map((s: any) => ({
      id: String(s.id),
      supplierCode: String(s.supplierCode || ''),
      name: String(s.name || s.id),
      phone: s.phone || null,
      email: s.email || null,
      paymentTerm: s.paymentTerm || null,
    }));
  } catch {
    return [];
  }
}

// ===========================================================================
// 2.3 ITEM SETUP & 2.7 NON INVENTORY ITEM LIST
// ===========================================================================

export interface ItemSetupRecord {
  id: string;
  itemCode: string;
  name: string;
  itemName: string;
  category: ItemCategory | string;
  subCategory?: string | null;
  isInventory: boolean;
  unit: string;
  brand?: string | null;
  coreType?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  thicknessMic?: number | null;
  dimensionText?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  color?: string | null;
  minStock: number;
  unitPrice: number;
  purchasePrice?: number | null;
  currency: string;
  shelfLifeDays?: number | null;
  defaultRack?: string | null;
  primarySupplierId?: string | null;
  primarySupplierName?: string | null;
  specificationNotes?: string | null;
  totalStockQty: number;
  availableStockQty: number;
  holdStockQty: number;
  isLowStock: boolean;
  isActive: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ItemSetupPayload {
  itemCode?: string | null;
  name: string;
  category: ItemCategory;
  subCategory?: string | null;
  isInventory?: boolean;
  unit: string;
  brand?: string | null;
  coreType?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  thicknessMic?: number | null;
  dimensionText?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  color?: string | null;
  minStock: number;
  unitPrice: number;
  purchasePrice?: number;
  currency?: string;
  shelfLifeDays?: number | null;
  defaultRack?: string | null;
  primarySupplierId?: string | null;
  specificationNotes?: string | null;
  isActive?: boolean;
}

export interface NonInventoryItemPayload {
  itemCode?: string | null;
  name: string;
  subCategory: string;
  unit: string;
  brand?: string | null;
  dimensionText?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  unitPrice: number;
  purchasePrice?: number;
  currency?: string;
  defaultRack?: string | null;
  primarySupplierId?: string | null;
  specificationNotes?: string | null;
  isActive?: boolean;
}

export interface ItemHierarchyCategory {
  category: string;
  isInventory: boolean;
  skuCount: number;
  totalStockQty: number;
  availableStockQty: number;
  holdStockQty: number;
  subCategories: Array<{
    subCategory: string;
    skuCount: number;
    totalStockQty: number;
  }>;
}

export interface ItemHierarchySummary {
  totalItems: number;
  categories: ItemHierarchyCategory[];
}

function normalizeItemSetup(r: any): ItemSetupRecord {
  return {
    id: String(r.id),
    itemCode: String(r.itemCode || ''),
    name: String(r.name || r.itemName || '-'),
    itemName: String(r.itemName || r.name || '-'),
    category: String(r.category || 'RAW_MATERIAL').toUpperCase(),
    subCategory: r.subCategory || null,
    isInventory: r.isInventory !== undefined ? Boolean(r.isInventory) : String(r.category || '').toUpperCase() !== 'NON_INVENTORY',
    unit: String(r.unit || 'Roll'),
    brand: r.brand || null,
    coreType: r.coreType || null,
    widthMm: r.widthMm != null ? Number(r.widthMm) : null,
    lengthM: r.lengthM != null ? Number(r.lengthM) : null,
    thicknessMic: r.thicknessMic != null ? Number(r.thicknessMic) : null,
    dimensionText: r.dimensionText || null,
    partNo: r.partNo || null,
    supplierPartNo: r.supplierPartNo || null,
    color: r.color || null,
    minStock: Number(r.minStock ?? 0),
    unitPrice: Number(r.unitPrice ?? 0),
    purchasePrice: r.purchasePrice != null ? Number(r.purchasePrice) : null,
    currency: String(r.currency || 'IDR'),
    shelfLifeDays: r.shelfLifeDays != null ? Number(r.shelfLifeDays) : null,
    defaultRack: r.defaultRack || null,
    primarySupplierId: r.primarySupplierId ? String(r.primarySupplierId) : null,
    primarySupplierName: r.primarySupplierName || null,
    specificationNotes: r.specificationNotes || null,
    totalStockQty: Number(r.totalStockQty ?? 0),
    availableStockQty: Number(r.availableStockQty ?? 0),
    holdStockQty: Number(r.holdStockQty ?? 0),
    isLowStock: Boolean(r.isLowStock),
    isActive: r.isActive !== undefined ? Boolean(r.isActive) : true,
    createdAt: r.createdAt || null,
    updatedAt: r.updatedAt || null,
  };
}

export async function getWarehouseItemHierarchyApi(isInventory?: boolean): Promise<ItemHierarchySummary> {
  const params: Record<string, unknown> = {};
  if (isInventory !== undefined) params.isInventory = isInventory;
  const res = await apiClient.get('/warehouse/items/hierarchy', { params });
  const d = (res.data?.data || res.data || {}) as any;
  const rawCats = Array.isArray(d.categories) ? d.categories : [];
  return {
    totalItems: Number(d.totalItems ?? 0),
    categories: rawCats.map((c: any) => ({
      category: String(c.category || ''),
      isInventory: Boolean(c.isInventory),
      skuCount: Number(c.skuCount ?? 0),
      totalStockQty: Number(c.totalStockQty ?? 0),
      availableStockQty: Number(c.availableStockQty ?? 0),
      holdStockQty: Number(c.holdStockQty ?? 0),
      subCategories: Array.isArray(c.subCategories)
        ? c.subCategories.map((s: any) => ({
            subCategory: String(s.subCategory || 'UMUM'),
            skuCount: Number(s.skuCount ?? 0),
            totalStockQty: Number(s.totalStockQty ?? 0),
          }))
        : [],
    })),
  };
}

export async function listWarehouseItemsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  subCategory?: string;
  isInventory?: boolean;
  isActive?: boolean;
  lowStockOnly?: boolean;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.category && params.category !== 'ALL') query.category = params.category;
  if (params.subCategory && params.subCategory !== 'ALL') query.subCategory = params.subCategory;
  if (params.isInventory !== undefined) query.isInventory = params.isInventory;
  if (params.isActive !== undefined) query.isActive = params.isActive;
  if (params.lowStockOnly) query.lowStockOnly = true;

  const res = await apiClient.get('/warehouse/items', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeItemSetup) : [], meta };
}

export async function listAllWarehouseItemsDropdownApi(): Promise<ItemSetupRecord[]> {
  try {
    const res = await listWarehouseItemsApi({ page: 1, limit: 200 });
    return res.data;
  } catch {
    return [];
  }
}

export async function createWarehouseItemApi(payload: ItemSetupPayload): Promise<ItemSetupRecord> {
  const res = await apiClient.post('/warehouse/items', payload);
  return normalizeItemSetup(res.data?.data || res.data);
}

export async function updateWarehouseItemApi(itemId: string, payload: Partial<ItemSetupPayload>): Promise<ItemSetupRecord> {
  const res = await apiClient.put(`/warehouse/items/${itemId}`, payload);
  return normalizeItemSetup(res.data?.data || res.data);
}

export async function deleteWarehouseItemApi(itemId: string): Promise<void> {
  await apiClient.delete(`/warehouse/items/${itemId}`);
}

// 2.7 Non-Inventory Items
export async function listNonInventoryItemsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  subCategory?: string;
  isActive?: boolean;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.search) query.search = params.search;
  if (params.subCategory && params.subCategory !== 'ALL') query.subCategory = params.subCategory;
  if (params.isActive !== undefined) query.isActive = params.isActive;
  const res = await apiClient.get('/warehouse/non-inventory-items', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeItemSetup) : [], meta };
}

export async function createNonInventoryItemApi(payload: NonInventoryItemPayload): Promise<ItemSetupRecord> {
  const res = await apiClient.post('/warehouse/non-inventory-items', payload);
  return normalizeItemSetup(res.data?.data || res.data);
}

export async function updateNonInventoryItemApi(
  itemId: string,
  payload: Partial<NonInventoryItemPayload>
): Promise<ItemSetupRecord> {
  const res = await apiClient.put(`/warehouse/non-inventory-items/${itemId}`, payload);
  return normalizeItemSetup(res.data?.data || res.data);
}

export async function deleteNonInventoryItemApi(itemId: string): Promise<void> {
  await apiClient.delete(`/warehouse/non-inventory-items/${itemId}`);
}

// ===========================================================================
// 2.6 PRODUCT STOCK, UPDATE PRICE, PRINT LABEL, LOT & EXPIRED DATE
// ===========================================================================

export interface ItemPriceHistoryRecord {
  id: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  oldUnitPrice: number;
  newUnitPrice: number;
  oldPurchasePrice?: number | null;
  newPurchasePrice?: number | null;
  currency: string;
  effectiveDate: string;
  reason?: string | null;
  updatedBy?: string | null;
  createdAt?: string | null;
}

export interface ProductStockRecord {
  id: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  itemCategory?: string | null;
  itemSubCategory?: string | null;
  brand?: string | null;
  unit?: string | null;
  partNo?: string | null;
  warehouseZone: WarehouseZone | string;
  lotNumber: string;
  barcodeValue?: string | null;
  jumboNumber?: string | null;
  coreType?: string | null;
  rackNumber?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  qty: number;
  receivedDate?: string | null;
  stockAgeDays?: number | null;
  stockAgeLabel?: string | null;
  manufacturingDate?: string | null;
  expiredDate?: string | null;
  daysUntilExpiry?: number | null;
  expiryStatus: 'NO_EXPIRY' | 'SAFE' | 'NEAR_EXPIRY' | 'EXPIRED' | string;
  supplierId?: string | null;
  supplierName?: string | null;
  incomingReceiptId?: string | null;
  sourceDocumentNo?: string | null;
  unitPrice: number;
  stockValue: number;
  isVisible: boolean;
  stockStatus: StockBatchStatus | string;
  holdReason?: string | null;
  releasedBy?: string | null;
  releasedAt?: string | null;
  notes?: string | null;
  createdAt?: string | null;
}

export interface ProductStockPayload {
  itemId: string;
  warehouseZone: WarehouseZone;
  lotNumber?: string | null;
  barcodeValue?: string | null;
  jumboNumber?: string | null;
  coreType?: string | null;
  rackNumber?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  qty: number;
  receivedDate?: string;
  manufacturingDate?: string | null;
  expiredDate?: string | null;
  supplierId?: string | null;
  sourceDocumentNo?: string | null;
  unitPrice?: number | null;
  isVisible?: boolean;
  stockStatus?: StockBatchStatus;
  holdReason?: string | null;
  notes?: string | null;
}

export interface StockMovementRecord {
  id: string;
  movementNumber: string;
  movementType: string;
  movementDate: string;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  stockInventoryId?: string | null;
  targetStockInventoryId?: string | null;
  lotNumber?: string | null;
  qtyBefore: number;
  qtyChange: number;
  qtyAfter: number;
  fromRack?: string | null;
  toRack?: string | null;
  fromLocation?: string | null;
  toLocation?: string | null;
  referenceNumber?: string | null;
  reason?: string | null;
  notes?: string | null;
  performedBy?: string | null;
  createdAt?: string | null;
}

function normalizePriceHistory(r: any): ItemPriceHistoryRecord {
  return {
    id: String(r.id),
    itemId: String(r.itemId),
    itemCode: r.itemCode || null,
    itemName: r.itemName || null,
    oldUnitPrice: Number(r.oldUnitPrice ?? 0),
    newUnitPrice: Number(r.newUnitPrice ?? 0),
    oldPurchasePrice: r.oldPurchasePrice != null ? Number(r.oldPurchasePrice) : null,
    newPurchasePrice: r.newPurchasePrice != null ? Number(r.newPurchasePrice) : null,
    currency: String(r.currency || 'IDR'),
    effectiveDate: String(r.effectiveDate || '').split('T')[0],
    reason: r.reason || null,
    updatedBy: r.updatedBy || null,
    createdAt: r.createdAt || null,
  };
}

function normalizeProductStock(r: any): ProductStockRecord {
  return {
    id: String(r.id),
    itemId: String(r.itemId),
    itemCode: r.itemCode || null,
    itemName: r.itemName || null,
    itemCategory: r.itemCategory || null,
    itemSubCategory: r.itemSubCategory || null,
    brand: r.brand || null,
    unit: r.unit || 'Roll',
    partNo: r.partNo || null,
    warehouseZone: String(r.warehouseZone || 'RM').toUpperCase(),
    lotNumber: String(r.lotNumber || '-'),
    barcodeValue: r.barcodeValue || null,
    jumboNumber: r.jumboNumber || null,
    coreType: r.coreType || null,
    rackNumber: r.rackNumber || null,
    widthMm: r.widthMm != null ? Number(r.widthMm) : null,
    lengthM: r.lengthM != null ? Number(r.lengthM) : null,
    qty: Number(r.qty ?? 0),
    receivedDate: r.receivedDate ? String(r.receivedDate).split('T')[0] : null,
    stockAgeDays: r.stockAgeDays != null ? Number(r.stockAgeDays) : null,
    stockAgeLabel: r.stockAgeLabel || null,
    manufacturingDate: r.manufacturingDate ? String(r.manufacturingDate).split('T')[0] : null,
    expiredDate: r.expiredDate ? String(r.expiredDate).split('T')[0] : null,
    daysUntilExpiry: r.daysUntilExpiry != null ? Number(r.daysUntilExpiry) : null,
    expiryStatus: String(r.expiryStatus || 'NO_EXPIRY').toUpperCase(),
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierName: r.supplierName || null,
    incomingReceiptId: r.incomingReceiptId ? String(r.incomingReceiptId) : null,
    sourceDocumentNo: r.sourceDocumentNo || null,
    unitPrice: Number(r.unitPrice ?? 0),
    stockValue: Number(r.stockValue ?? 0),
    isVisible: r.isVisible !== undefined ? Boolean(r.isVisible) : true,
    stockStatus: String(r.stockStatus || 'AVAILABLE').toUpperCase(),
    holdReason: r.holdReason || null,
    releasedBy: r.releasedBy || null,
    releasedAt: r.releasedAt || null,
    notes: r.notes || null,
    createdAt: r.createdAt || null,
  };
}

export async function updateItemPriceApi(
  itemId: string,
  payload: {
    unitPrice?: number;
    purchasePrice?: number;
    currency?: string;
    effectiveDate?: string;
    reason?: string;
  }
): Promise<ItemPriceHistoryRecord> {
  const res = await apiClient.patch(`/warehouse/items/${itemId}/price`, payload);
  return normalizePriceHistory(res.data?.data || res.data);
}

export async function bulkUpdateItemPricesApi(payload: {
  effectiveDate?: string;
  reason?: string;
  items: Array<{
    itemId: string;
    unitPrice?: number;
    purchasePrice?: number;
    currency?: string;
    reason?: string;
  }>;
}): Promise<ItemPriceHistoryRecord[]> {
  const res = await apiClient.put('/warehouse/items/prices/bulk', payload);
  const raw = res.data?.data || [];
  return Array.isArray(raw) ? raw.map(normalizePriceHistory) : [];
}

export async function listPriceHistoriesApi(params: { itemId?: string; page?: number; limit?: number }) {
  const path = params.itemId ? `/warehouse/items/${params.itemId}/price-history` : '/warehouse/price-histories';
  const res = await apiClient.get(path, { params: { page: params.page || 1, limit: params.limit || 25 } });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizePriceHistory) : [], meta };
}

export async function listProductStocksApi(params: {
  page?: number;
  limit?: number;
  warehouseZone?: string;
  category?: string;
  stockStatus?: string;
  isVisible?: boolean;
  rackNumber?: string;
  lotNumber?: string;
  itemId?: string;
  expiringWithinDays?: number;
  expiredOnly?: boolean;
  positiveQtyOnly?: boolean;
  search?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 25 };
  if (params.warehouseZone && params.warehouseZone !== 'ALL') query.warehouseZone = params.warehouseZone;
  if (params.category && params.category !== 'ALL') query.category = params.category;
  if (params.stockStatus && params.stockStatus !== 'ALL') query.stockStatus = params.stockStatus;
  if (params.isVisible !== undefined) query.isVisible = params.isVisible;
  if (params.rackNumber) query.rackNumber = params.rackNumber;
  if (params.lotNumber) query.lotNumber = params.lotNumber;
  if (params.itemId) query.itemId = params.itemId;
  if (params.expiringWithinDays) query.expiringWithinDays = params.expiringWithinDays;
  if (params.expiredOnly) query.expiredOnly = true;
  if (params.positiveQtyOnly) query.positiveQtyOnly = true;
  if (params.search) query.search = params.search;

  const res = await apiClient.get('/warehouse/product-stocks', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeProductStock) : [], meta };
}

export async function createProductStockApi(payload: ProductStockPayload): Promise<ProductStockRecord> {
  const res = await apiClient.post('/warehouse/product-stocks', payload);
  return normalizeProductStock(res.data?.data || res.data);
}

export async function updateProductStockApi(
  stockId: string,
  payload: Partial<ProductStockPayload>
): Promise<ProductStockRecord> {
  const res = await apiClient.put(`/warehouse/product-stocks/${stockId}`, payload);
  return normalizeProductStock(res.data?.data || res.data);
}

export async function deleteProductStockApi(stockId: string): Promise<void> {
  await apiClient.delete(`/warehouse/product-stocks/${stockId}`);
}

export async function toggleProductStockVisibilityApi(
  stockId: string,
  isVisible: boolean,
  notes?: string
): Promise<ProductStockRecord> {
  const res = await apiClient.patch(`/warehouse/product-stocks/${stockId}/visibility`, { isVisible, notes });
  return normalizeProductStock(res.data?.data || res.data);
}

export async function updateProductStockLotExpiryApi(
  stockId: string,
  payload: {
    lotNumber?: string;
    barcodeValue?: string;
    jumboNumber?: string;
    rackNumber?: string;
    manufacturingDate?: string | null;
    expiredDate?: string | null;
    notes?: string;
  }
): Promise<ProductStockRecord> {
  const res = await apiClient.patch(`/warehouse/product-stocks/${stockId}/lot-expiry`, payload);
  return normalizeProductStock(res.data?.data || res.data);
}

export async function printStockLabelApi(stockId: string, copies = 1): Promise<void> {
  return openHtmlInNewTab(`/warehouse/product-stocks/${stockId}/print-label?copies=${copies}`, 'GET');
}

export async function printStockLabelsBatchApi(stockIds: string[], copiesPerLabel = 1): Promise<void> {
  return openHtmlInNewTab('/warehouse/product-stocks/print-labels-batch', 'POST', {
    stock_ids: stockIds,
    copies_per_label: copiesPerLabel,
  });
}

export async function adjustProductStockApi(payload: {
  stockInventoryId: string;
  movementType: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' | 'STOCK_OPNAME';
  qtyDelta?: number;
  qtyActual?: number;
  movementDate?: string;
  referenceNumber?: string;
  reason: string;
  notes?: string;
}): Promise<StockMovementRecord> {
  const res = await apiClient.post('/warehouse/product-stocks/adjustment', payload);
  return res.data?.data || res.data;
}

export async function transferProductStockApi(payload: {
  stockInventoryId: string;
  qtyTransfer: number;
  toRack: string;
  toWarehouseZone?: WarehouseZone;
  movementDate?: string;
  referenceNumber?: string;
  reason?: string;
  notes?: string;
}): Promise<StockMovementRecord> {
  const res = await apiClient.post('/warehouse/product-stocks/transfer', payload);
  return res.data?.data || res.data;
}

export async function listStockMovementsApi(params: {
  page?: number;
  limit?: number;
  itemId?: string;
  movementType?: string;
  search?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 25 };
  if (params.itemId) query.itemId = params.itemId;
  if (params.movementType && params.movementType !== 'ALL') query.movementType = params.movementType;
  if (params.search) query.search = params.search;
  const res = await apiClient.get('/warehouse/stock-movements', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? (raw as StockMovementRecord[]) : [], meta };
}

// ===========================================================================
// 3.7 PURCHASE REQUEST (PR — RM-FIN-102 -> PO SUPPLIER)
// ===========================================================================

export interface PRItemPayload {
  itemId: string;
  supplierPartNo?: string | null;
  description?: string | null;
  unit?: string | null;
  qty: number;
  unitPrice?: number;
  forecastMarketing?: number | null;
  averageConsume?: number | null;
  endStock?: number | null;
  otwQty?: number | null;
  etdDate?: string | null;
  etaDate?: string | null;
  incomingWarehouseNote?: string | null;
  suggestedSupplierCode?: string | null;
  notes?: string | null;
}

export interface PRItemRecord {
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
  forecastMarketing?: number | null;
  averageConsume?: number | null;
  endStock?: number | null;
  otwQty?: number | null;
  etdDate?: string | null;
  etaDate?: string | null;
  incomingWarehouseNote?: string | null;
  suggestedSupplierCode?: string | null;
  notes?: string | null;
}

export interface PurchaseRequestRecord {
  id: string;
  prNumber?: string | null;
  poNumber: string;
  supplierId?: string | null;
  supplierCode?: string | null;
  supplierName?: string | null;
  date: string;
  requiredDate?: string | null;
  department: string;
  accountingCode?: string | null;
  expectedFor?: string | null;
  otherInstruction?: string | null;
  poCategory?: string | null;
  paymentTerm?: string | null;
  deliveryTerm?: string | null;
  deliveryTime?: string | null;
  shipToAddress?: string | null;
  eximDocType?: string | null;
  customsDocNumber?: string | null;
  currency: string;
  discountPercent: number;
  taxRate: number;
  subtotalAmount: number;
  taxAmount: number;
  grandTotalAmount: number;
  totalQty: number;
  totalQtyReceived: number;
  receivingProgressPercent: number;
  status: string;
  requestedByName?: string | null;
  requestedAt?: string | null;
  approvedByPurchasing?: string | null;
  approvedPurchasingAt?: string | null;
  purchasingNotes?: string | null;
  notes?: string | null;
  items: PRItemRecord[];
  createdAt?: string | null;
}

export interface PurchaseRequestPayload {
  prNumber?: string | null;
  date: string;
  requiredDate?: string | null;
  department: string;
  accountingCode?: string | null;
  expectedFor?: string | null;
  otherInstruction?: string | null;
  supplierId?: string | null;
  paymentTerm?: string | null;
  poCategory?: string | null;
  currency?: string;
  taxRate?: number;
  notes?: string | null;
  submitImmediately?: boolean;
  items: PRItemPayload[];
}

export interface PRApprovalActionPayload {
  action: 'APPROVE' | 'REJECT';
  supplierId?: string | null;
  poNumber?: string | null;
  paymentTerm?: string | null;
  deliveryTerm?: string | null;
  deliveryTime?: string | null;
  shipToAddress?: string | null;
  poCategory?: string | null;
  eximDocType?: string | null;
  customsDocNumber?: string | null;
  discountPercent?: number;
  taxRate?: number;
  itemPrices?: Array<{
    itemId: string;
    unitPrice: number;
    etdDate?: string | null;
    etaDate?: string | null;
    incomingWarehouseNote?: string | null;
  }>;
  notes?: string | null;
}

function normalizePR(r: any): PurchaseRequestRecord {
  return {
    id: String(r.id),
    prNumber: r.prNumber || null,
    poNumber: String(r.poNumber || '-'),
    supplierId: r.supplierId ? String(r.supplierId) : null,
    supplierCode: r.supplierCode || null,
    supplierName: r.supplierName || null,
    date: String(r.date || '').split('T')[0],
    requiredDate: r.requiredDate ? String(r.requiredDate).split('T')[0] : null,
    department: String(r.department || 'PPIC'),
    accountingCode: r.accountingCode || null,
    expectedFor: r.expectedFor || 'STOCK',
    otherInstruction: r.otherInstruction || null,
    poCategory: r.poCategory || null,
    paymentTerm: r.paymentTerm || null,
    deliveryTerm: r.deliveryTerm || null,
    deliveryTime: r.deliveryTime || null,
    shipToAddress: r.shipToAddress || null,
    eximDocType: r.eximDocType || null,
    customsDocNumber: r.customsDocNumber || null,
    currency: String(r.currency || 'IDR'),
    discountPercent: Number(r.discountPercent ?? 0),
    taxRate: Number(r.taxRate ?? 11),
    subtotalAmount: Number(r.subtotalAmount ?? 0),
    taxAmount: Number(r.taxAmount ?? 0),
    grandTotalAmount: Number(r.grandTotalAmount ?? 0),
    totalQty: Number(r.totalQty ?? 0),
    totalQtyReceived: Number(r.totalQtyReceived ?? 0),
    receivingProgressPercent: Number(r.receivingProgressPercent ?? 0),
    status: String(r.status || 'DRAFT').toUpperCase(),
    requestedByName: r.requestedByName || null,
    requestedAt: r.requestedAt || null,
    approvedByPurchasing: r.approvedByPurchasing || null,
    approvedPurchasingAt: r.approvedPurchasingAt || null,
    purchasingNotes: r.purchasingNotes || null,
    notes: r.notes || null,
    items: Array.isArray(r.items)
      ? r.items.map((it: any) => ({
          id: String(it.id),
          itemId: String(it.itemId),
          itemCode: it.itemCode || null,
          itemName: it.itemName || null,
          partNo: it.partNo || null,
          supplierPartNo: it.supplierPartNo || null,
          description: it.description || null,
          unit: it.unit || 'Roll',
          qty: Number(it.qty ?? 0),
          qtyReceived: Number(it.qtyReceived ?? 0),
          qtyRemaining: Number(it.qtyRemaining ?? Math.max(Number(it.qty ?? 0) - Number(it.qtyReceived ?? 0), 0)),
          unitPrice: Number(it.unitPrice ?? 0),
          totalPrice: Number(it.totalPrice ?? 0),
          forecastMarketing: it.forecastMarketing != null ? Number(it.forecastMarketing) : null,
          averageConsume: it.averageConsume != null ? Number(it.averageConsume) : null,
          endStock: it.endStock != null ? Number(it.endStock) : null,
          otwQty: it.otwQty != null ? Number(it.otwQty) : null,
          etdDate: it.etdDate ? String(it.etdDate).split('T')[0] : null,
          etaDate: it.etaDate ? String(it.etaDate).split('T')[0] : null,
          incomingWarehouseNote: it.incomingWarehouseNote || null,
          suggestedSupplierCode: it.suggestedSupplierCode || null,
          notes: it.notes || null,
        }))
      : [],
    createdAt: r.createdAt || null,
  };
}

export async function listPurchaseRequestsApi(params: {
  page?: number;
  limit?: number;
  status?: string;
  onlyPrStage?: boolean;
  supplierId?: string;
  department?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.onlyPrStage) query.onlyPrStage = true;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;
  if (params.department && params.department !== 'ALL') query.department = params.department;
  if (params.dateFrom) query.dateFrom = params.dateFrom;
  if (params.dateTo) query.dateTo = params.dateTo;
  if (params.search) query.search = params.search;

  const res = await apiClient.get('/warehouse/purchase-requests', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizePR) : [], meta };
}

export async function createPurchaseRequestApi(payload: PurchaseRequestPayload): Promise<PurchaseRequestRecord> {
  const res = await apiClient.post('/warehouse/purchase-requests', payload);
  return normalizePR(res.data?.data || res.data);
}

export async function updatePurchaseRequestApi(
  prId: string,
  payload: Partial<PurchaseRequestPayload>
): Promise<PurchaseRequestRecord> {
  const res = await apiClient.put(`/warehouse/purchase-requests/${prId}`, payload);
  return normalizePR(res.data?.data || res.data);
}

export async function submitPurchaseRequestApi(prId: string): Promise<PurchaseRequestRecord> {
  const res = await apiClient.patch(`/warehouse/purchase-requests/${prId}/submit`);
  return normalizePR(res.data?.data || res.data);
}

export async function approvePurchaseRequestApi(
  prId: string,
  payload: PRApprovalActionPayload
): Promise<PurchaseRequestRecord> {
  const res = await apiClient.patch(`/warehouse/purchase-requests/${prId}/approve`, payload);
  return normalizePR(res.data?.data || res.data);
}

export async function deletePurchaseRequestApi(prId: string): Promise<void> {
  await apiClient.delete(`/warehouse/purchase-requests/${prId}`);
}

export async function printPurchaseRequestApi(prId: string): Promise<void> {
  return openHtmlInNewTab(`/warehouse/purchase-requests/${prId}/print`, 'GET');
}

// ===========================================================================
// 3.8 RECEIVING / GOODS RECEIPT / BUKTI BARANG MASUK (RM-PRC-104 FIN-110)
// ===========================================================================

export interface ReceivingItemPayload {
  itemId: string;
  supplierPoItemId?: string | null;
  supplierPartNo?: string | null;
  sizeOverall?: string | null;
  sizeUsable?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  unit?: string | null;
  qtyReceived: number;
  lotNumber?: string | null;
  jumboNumber?: string | null;
  warehouseZone: WarehouseZone;
  rackNumber?: string | null;
  manufacturingDate?: string | null;
  expiredDate?: string | null;
  notes?: string | null;
}

export interface GoodsReceiptPayload {
  receiptNumber?: string | null;
  logNumber?: string | null;
  supplierPoId?: string | null;
  supplierId?: string | null;
  deliveryNoteNumber: string;
  packingListNumber?: string | null;
  containerNo?: string | null;
  sealNo?: string | null;
  eximDocType?: string | null;
  eximSppbNumber?: string | null;
  estimatedArrivalDate?: string | null;
  receivedDate: string;
  approvedByName?: string | null;
  notes?: string | null;
  items: ReceivingItemPayload[];
}

export interface ReceivingItemRecord {
  id: string;
  supplierPoItemId?: string | null;
  itemId: string;
  itemCode?: string | null;
  itemName?: string | null;
  partNo?: string | null;
  supplierPartNo?: string | null;
  sizeOverall?: string | null;
  sizeUsable?: string | null;
  widthMm?: number | null;
  lengthM?: number | null;
  unit?: string | null;
  qtyReceived: number;
  poOrderedQty?: number | null;
  poCumulativeReceivedQty?: number | null;
  poRemainingQty?: number | null;
  lotNumber: string;
  jumboNumber?: string | null;
  warehouseZone: string;
  rackNumber?: string | null;
  manufacturingDate?: string | null;
  expiredDate?: string | null;
  stockInventoryId?: string | null;
  stockStatus?: string | null;
  barcodeValue?: string | null;
  iqcInspectionId?: string | null;
  iqcInspectionNumber?: string | null;
  iqcStatus?: string | null;
  notes?: string | null;
}

export interface GoodsReceiptRecord {
  id: string;
  receiptNumber: string;
  logNumber?: string | null;
  supplierPoId?: string | null;
  poNumber?: string | null;
  poStatus?: string | null;
  supplierId: string;
  supplierCode?: string | null;
  supplierName?: string | null;
  deliveryNoteNumber?: string | null;
  packingListNumber?: string | null;
  containerNo?: string | null;
  sealNo?: string | null;
  eximDocType?: string | null;
  eximSppbNumber?: string | null;
  estimatedArrivalDate?: string | null;
  receivedDate: string;
  receivingType: string;
  receivedBy: string;
  receivedByName?: string | null;
  madeByName?: string | null;
  approvedByName?: string | null;
  qcStatus: string;
  iqcTasksTriggered: number;
  totalQtyReceived: number;
  notes?: string | null;
  items: ReceivingItemRecord[];
  createdAt?: string | null;
}

export interface IqcQueueItemRecord {
  id: string;
  inspectionNumber?: string | null;
  qcType?: string;
  status: string;
  itemId?: string;
  itemCode?: string | null;
  itemName?: string | null;
  lotNumber?: string | null;
  qtyInspected?: number;
  referenceNumber?: string | null;
  inspectorName?: string | null;
  inspectionDate?: string | null;
  notes?: string | null;
  createdAt?: string | null;
}

function normalizeGoodsReceipt(r: any): GoodsReceiptRecord {
  return {
    id: String(r.id),
    receiptNumber: String(r.receiptNumber || '-'),
    logNumber: r.logNumber || null,
    supplierPoId: r.supplierPoId ? String(r.supplierPoId) : null,
    poNumber: r.poNumber || null,
    poStatus: r.poStatus || null,
    supplierId: String(r.supplierId || ''),
    supplierCode: r.supplierCode || null,
    supplierName: r.supplierName || null,
    deliveryNoteNumber: r.deliveryNoteNumber || null,
    packingListNumber: r.packingListNumber || null,
    containerNo: r.containerNo || null,
    sealNo: r.sealNo || null,
    eximDocType: r.eximDocType || null,
    eximSppbNumber: r.eximSppbNumber || null,
    estimatedArrivalDate: r.estimatedArrivalDate ? String(r.estimatedArrivalDate).split('T')[0] : null,
    receivedDate: String(r.receivedDate || '').split('T')[0],
    receivingType: String(r.receivingType || 'PARTIAL').toUpperCase(),
    receivedBy: String(r.receivedBy || ''),
    receivedByName: r.receivedByName || null,
    madeByName: r.madeByName || null,
    approvedByName: r.approvedByName || null,
    qcStatus: String(r.qcStatus || 'PENDING_INSPECTION').toUpperCase(),
    iqcTasksTriggered: Number(r.iqcTasksTriggered ?? 0),
    totalQtyReceived: Number(r.totalQtyReceived ?? 0),
    notes: r.notes || null,
    items: Array.isArray(r.items)
      ? r.items.map((it: any) => ({
          id: String(it.id),
          supplierPoItemId: it.supplierPoItemId ? String(it.supplierPoItemId) : null,
          itemId: String(it.itemId),
          itemCode: it.itemCode || null,
          itemName: it.itemName || null,
          partNo: it.partNo || null,
          supplierPartNo: it.supplierPartNo || null,
          sizeOverall: it.sizeOverall || null,
          sizeUsable: it.sizeUsable || null,
          widthMm: it.widthMm != null ? Number(it.widthMm) : null,
          lengthM: it.lengthM != null ? Number(it.lengthM) : null,
          unit: it.unit || 'Roll',
          qtyReceived: Number(it.qtyReceived ?? 0),
          poOrderedQty: it.poOrderedQty != null ? Number(it.poOrderedQty) : null,
          poCumulativeReceivedQty: it.poCumulativeReceivedQty != null ? Number(it.poCumulativeReceivedQty) : null,
          poRemainingQty: it.poRemainingQty != null ? Number(it.poRemainingQty) : null,
          lotNumber: String(it.lotNumber || '-'),
          jumboNumber: it.jumboNumber || null,
          warehouseZone: String(it.warehouseZone || 'RM').toUpperCase(),
          rackNumber: it.rackNumber || null,
          manufacturingDate: it.manufacturingDate ? String(it.manufacturingDate).split('T')[0] : null,
          expiredDate: it.expiredDate ? String(it.expiredDate).split('T')[0] : null,
          stockInventoryId: it.stockInventoryId ? String(it.stockInventoryId) : null,
          stockStatus: it.stockStatus || null,
          barcodeValue: it.barcodeValue || null,
          iqcInspectionId: it.iqcInspectionId ? String(it.iqcInspectionId) : null,
          iqcInspectionNumber: it.iqcInspectionNumber || null,
          iqcStatus: it.iqcStatus || null,
          notes: it.notes || null,
        }))
      : [],
    createdAt: r.createdAt || null,
  };
}

export async function listOpenPosForReceivingApi(search?: string): Promise<PurchaseRequestRecord[]> {
  const res = await apiClient.get('/warehouse/receiving/open-pos', {
    params: search ? { search } : undefined,
  });
  const raw = res.data?.data || [];
  return Array.isArray(raw) ? raw.map(normalizePR) : [];
}

export async function listGoodsReceiptsApi(params: {
  page?: number;
  limit?: number;
  qcStatus?: string;
  supplierId?: string;
  search?: string;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.qcStatus && params.qcStatus !== 'ALL') query.qcStatus = params.qcStatus;
  if (params.supplierId && params.supplierId !== 'ALL') query.supplierId = params.supplierId;
  if (params.search) query.search = params.search;
  const res = await apiClient.get('/warehouse/receiving', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? raw.map(normalizeGoodsReceipt) : [], meta };
}

export async function createGoodsReceiptApi(payload: GoodsReceiptPayload): Promise<GoodsReceiptRecord> {
  const res = await apiClient.post('/warehouse/receiving', payload);
  return normalizeGoodsReceipt(res.data?.data || res.data);
}

export async function updateGoodsReceiptApi(
  receiptId: string,
  payload: Partial<Omit<GoodsReceiptPayload, 'items' | 'supplierPoId' | 'supplierId'>>
): Promise<GoodsReceiptRecord> {
  const res = await apiClient.put(`/warehouse/receiving/${receiptId}`, payload);
  return normalizeGoodsReceipt(res.data?.data || res.data);
}

export async function deleteGoodsReceiptApi(receiptId: string): Promise<void> {
  await apiClient.delete(`/warehouse/receiving/${receiptId}`);
}

export async function printGoodsReceiptApi(receiptId: string): Promise<void> {
  return openHtmlInNewTab(`/warehouse/receiving/${receiptId}/print`, 'GET');
}

export async function listReceivingIqcQueueApi(params: {
  status?: string;
  page?: number;
  limit?: number;
}) {
  const query: Record<string, unknown> = { page: params.page || 1, limit: params.limit || 20 };
  if (params.status && params.status !== 'ALL') query.status = params.status;
  const res = await apiClient.get('/warehouse/receiving/iqc-queue', { params: query });
  const raw = res.data?.data || [];
  const meta = res.data?.meta || { page: 1, totalPages: 1, totalItems: raw.length };
  return { data: Array.isArray(raw) ? (raw as IqcQueueItemRecord[]) : [], meta };
}
