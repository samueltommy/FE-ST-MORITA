import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Printer,
  Eye,
  EyeOff,
  CalendarClock,
  SlidersHorizontal,
  ArrowRightLeft,
  Pencil,
  Trash2,
  Save,
  Loader2,
  Boxes,
  DollarSign,
  History,
  Barcode,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductStocksApi,
  createProductStockApi,
  updateProductStockApi,
  deleteProductStockApi,
  toggleProductStockVisibilityApi,
  updateProductStockLotExpiryApi,
  printStockLabelApi,
  printStockLabelsBatchApi,
  adjustProductStockApi,
  transferProductStockApi,
  listStockMovementsApi,
  listPriceHistoriesApi,
  bulkUpdateItemPricesApi,
  listAllWarehouseItemsDropdownApi,
  listWarehouseSuppliersApi,
  extractWarehouseErrorMessage,
  WarehouseZone,
  StockBatchStatus,
  ProductStockPayload,
  ProductStockRecord,
  ItemPriceHistoryRecord,
  StockMovementRecord,
} from '../../services/warehousePpicService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { useRBAC } from '../../hooks/useRBAC';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const WAREHOUSE_ZONES: WarehouseZone[] = ['RM', 'BOPP', 'PENDUKUNG', 'WIP', 'FG', 'FG_TRANSIT', 'RETURN'];
const STOCK_STATUSES: StockBatchStatus[] = ['AVAILABLE', 'HOLD', 'QUARANTINE', 'REJECTED'];
const todayStr = () => new Date().toISOString().split('T')[0];

const emptyStockDraft = (): ProductStockPayload => ({
  itemId: '',
  warehouseZone: 'RM',
  lotNumber: '',
  barcodeValue: '',
  jumboNumber: '',
  coreType: '',
  rackNumber: '',
  widthMm: null,
  lengthM: null,
  qty: 0,
  receivedDate: todayStr(),
  manufacturingDate: '',
  expiredDate: '',
  supplierId: '',
  sourceDocumentNo: '',
  unitPrice: null,
  isVisible: true,
  stockStatus: 'AVAILABLE',
  holdReason: '',
  notes: '',
});

const statusBadge = (st: string) => {
  if (st === 'AVAILABLE') return 'bg-emerald-100 text-emerald-800';
  if (st === 'HOLD' || st === 'QUARANTINE') return 'bg-amber-100 text-amber-800';
  return 'bg-rose-100 text-rose-800';
};

const expiryBadge = (st: string) => {
  if (st === 'EXPIRED') return 'bg-rose-600 text-white';
  if (st === 'NEAR_EXPIRY') return 'bg-amber-100 text-amber-800';
  if (st === 'SAFE') return 'bg-emerald-100 text-emerald-800';
  return 'bg-slate-100 text-slate-500';
};

export const ProductStockTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision, isStaff } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || userDivision === 'WAREHOUSE_PPIC';
  const canBulkPrice =
    isSuperAdmin ||
    isExecutive ||
    (isAdminBidang && (userDivision === 'WAREHOUSE_PPIC' || userDivision === 'PURCHASING' || userDivision === 'FINANCE'));

  const [subTab, setSubTab] = useState<'stocks' | 'prices' | 'movements'>('stocks');
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  // Stock filters
  const [page, setPage] = useState(1);
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [visFilter, setVisFilter] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL');
  const [expiryFilter, setExpiryFilter] = useState<'ALL' | 'NEAR_30D' | 'EXPIRED'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Movements & Price History pagination
  const [pricePage, setPricePage] = useState(1);
  const [movPage, setMovPage] = useState(1);
  const [movTypeFilter, setMovTypeFilter] = useState('ALL');

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [stockDraft, setStockDraft] = useState<ProductStockPayload>(emptyStockDraft);
  const [deleteTarget, setDeleteTarget] = useState<ProductStockRecord | null>(null);

  const [lotTarget, setLotTarget] = useState<ProductStockRecord | null>(null);
  const [lotForm, setLotForm] = useState({
    lotNumber: '',
    barcodeValue: '',
    jumboNumber: '',
    rackNumber: '',
    manufacturingDate: '',
    expiredDate: '',
    notes: '',
  });

  const [adjTarget, setAdjTarget] = useState<ProductStockRecord | null>(null);
  const [adjForm, setAdjForm] = useState({
    movementType: 'STOCK_OPNAME' as 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' | 'STOCK_OPNAME',
    qtyDelta: 0,
    qtyActual: 0,
    movementDate: todayStr(),
    referenceNumber: '',
    reason: '',
    notes: '',
  });

  const [trfTarget, setTrfTarget] = useState<ProductStockRecord | null>(null);
  const [trfForm, setTrfForm] = useState({
    qtyTransfer: 0,
    toRack: '',
    toWarehouseZone: 'RM' as WarehouseZone,
    movementDate: todayStr(),
    referenceNumber: '',
    reason: '',
    notes: '',
  });

  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [bulkPriceDate, setBulkPriceDate] = useState(todayStr());
  const [bulkPriceReason, setBulkPriceReason] = useState('');
  const [bulkPriceRows, setBulkPriceRows] = useState<
    Array<{ itemId: string; itemCode: string; name: string; unitPrice: number; purchasePrice: number; changed: boolean }>
  >([]);

  // Queries
  const { data: stocksRes, isLoading: stocksLoading } = useQuery({
    queryKey: ['warehouseProductStocks', page, zoneFilter, statusFilter, visFilter, expiryFilter, search],
    queryFn: () =>
      listProductStocksApi({
        page,
        limit: 25,
        warehouseZone: zoneFilter,
        stockStatus: statusFilter,
        isVisible: visFilter === 'ALL' ? undefined : visFilter === 'VISIBLE',
        expiringWithinDays: expiryFilter === 'NEAR_30D' ? 30 : undefined,
        expiredOnly: expiryFilter === 'EXPIRED' ? true : undefined,
        search: search.trim() || undefined,
      }),
    enabled: subTab === 'stocks',
  });
  const stocks = stocksRes?.data || [];
  const totalPages = stocksRes?.meta?.totalPages || stocksRes?.meta?.total_pages || 1;
  const totalItems = stocksRes?.meta?.totalItems ?? stocksRes?.meta?.total;

  const { data: allItems = [] } = useQuery({
    queryKey: ['warehouseAllItemsDropdown'],
    queryFn: listAllWarehouseItemsDropdownApi,
    staleTime: 60_000,
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['warehouseSuppliersLookup'],
    queryFn: () => listWarehouseSuppliersApi(),
    staleTime: 5 * 60_000,
  });

  const { data: priceHistRes, isLoading: priceHistLoading } = useQuery({
    queryKey: ['warehousePriceHistories', pricePage],
    queryFn: () => listPriceHistoriesApi({ page: pricePage, limit: 25 }),
    enabled: subTab === 'prices',
  });
  const priceHistories = priceHistRes?.data || [];
  const priceTotalPages = priceHistRes?.meta?.totalPages || 1;

  const { data: movRes, isLoading: movLoading } = useQuery({
    queryKey: ['warehouseStockMovements', movPage, movTypeFilter],
    queryFn: () => listStockMovementsApi({ page: movPage, limit: 25, movementType: movTypeFilter }),
    enabled: subTab === 'movements',
  });
  const movements = movRes?.data || [];
  const movTotalPages = movRes?.meta?.totalPages || 1;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['warehouseProductStocks'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseStockMovements'] });
    queryClient.invalidateQueries({ queryKey: ['warehousePriceHistories'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseItems'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseAllItemsDropdown'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseDashboardSummary'] });
  };

  // Mutations
  const saveStockMut = useMutation({
    mutationFn: async () => {
      const payload: ProductStockPayload = {
        ...stockDraft,
        lotNumber: stockDraft.lotNumber?.trim() || null,
        barcodeValue: stockDraft.barcodeValue?.trim() || null,
        jumboNumber: stockDraft.jumboNumber?.trim() || null,
        manufacturingDate: stockDraft.manufacturingDate || null,
        expiredDate: stockDraft.expiredDate || null,
        supplierId: stockDraft.supplierId || null,
        widthMm: stockDraft.widthMm !== null && stockDraft.widthMm !== undefined && String(stockDraft.widthMm) !== '' ? Number(stockDraft.widthMm) : null,
        lengthM: stockDraft.lengthM !== null && stockDraft.lengthM !== undefined && String(stockDraft.lengthM) !== '' ? Number(stockDraft.lengthM) : null,
        unitPrice: stockDraft.unitPrice !== null && stockDraft.unitPrice !== undefined && String(stockDraft.unitPrice) !== '' ? Number(stockDraft.unitPrice) : null,
      };
      if (editingId) return updateProductStockApi(editingId, payload);
      return createProductStockApi(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Batch stok diperbarui' : 'Batch stok baru berhasil disimpan');
      invalidate();
      setFormOpen(false);
      setEditingId(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menyimpan batch stok')),
  });

  const deleteStockMut = useMutation({
    mutationFn: (id: string) => deleteProductStockApi(id),
    onSuccess: () => {
      toast.success('Batch stok dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menghapus batch stok')),
  });

  const toggleVisMut = useMutation({
    mutationFn: ({ id, nextVis }: { id: string; nextVis: boolean }) =>
      toggleProductStockVisibilityApi(id, nextVis),
    onSuccess: (_, vars) => {
      toast.success(vars.nextVis ? 'Stok ditampilkan (Visible)' : 'Stok disembunyikan (Hidden)');
      invalidate();
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal mengubah visibilitas stok')),
  });

  const lotMut = useMutation({
    mutationFn: () => {
      if (!lotTarget) throw new Error('Batch belum dipilih');
      return updateProductStockLotExpiryApi(lotTarget.id, {
        lotNumber: lotForm.lotNumber.trim() || undefined,
        barcodeValue: lotForm.barcodeValue.trim() || undefined,
        jumboNumber: lotForm.jumboNumber.trim() || undefined,
        rackNumber: lotForm.rackNumber.trim() || undefined,
        manufacturingDate: lotForm.manufacturingDate || null,
        expiredDate: lotForm.expiredDate || null,
        notes: lotForm.notes || undefined,
      });
    },
    onSuccess: () => {
      toast.success('LOT, Barcode, Rak & Expired Date diperbarui');
      invalidate();
      setLotTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal memperbarui LOT/Expired')),
  });

  const adjMut = useMutation({
    mutationFn: () => {
      if (!adjTarget) throw new Error('Batch belum dipilih');
      if (!adjForm.reason.trim()) throw new Error('Alasan adjustment wajib diisi');
      return adjustProductStockApi({
        stockInventoryId: adjTarget.id,
        movementType: adjForm.movementType,
        qtyDelta: adjForm.movementType === 'STOCK_OPNAME' ? undefined : Number(adjForm.qtyDelta),
        qtyActual: adjForm.movementType === 'STOCK_OPNAME' ? Number(adjForm.qtyActual) : undefined,
        movementDate: adjForm.movementDate,
        referenceNumber: adjForm.referenceNumber || undefined,
        reason: adjForm.reason.trim(),
        notes: adjForm.notes || undefined,
      });
    },
    onSuccess: () => {
      toast.success('Adjustment / Stock Opname berhasil dicatat');
      invalidate();
      setAdjTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal mencatat adjustment')),
  });

  const trfMut = useMutation({
    mutationFn: () => {
      if (!trfTarget) throw new Error('Batch belum dipilih');
      if (!trfForm.toRack.trim() || trfForm.qtyTransfer <= 0) {
        throw new Error('Rak tujuan dan Qty transfer wajib diisi');
      }
      return transferProductStockApi({
        stockInventoryId: trfTarget.id,
        qtyTransfer: Number(trfForm.qtyTransfer),
        toRack: trfForm.toRack.trim(),
        toWarehouseZone: trfForm.toWarehouseZone,
        movementDate: trfForm.movementDate,
        referenceNumber: trfForm.referenceNumber || undefined,
        reason: trfForm.reason || undefined,
        notes: trfForm.notes || undefined,
      });
    },
    onSuccess: () => {
      toast.success('Transfer antar rak / zona berhasil dicatat');
      invalidate();
      setTrfTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal mencatat transfer stok')),
  });

  const bulkPriceMut = useMutation({
    mutationFn: () => {
      const changed = bulkPriceRows.filter((r) => r.changed);
      if (changed.length === 0) throw new Error('Ubah minimal 1 harga item sebelum menyimpan');
      return bulkUpdateItemPricesApi({
        effectiveDate: bulkPriceDate,
        reason: bulkPriceReason || 'Bulk Update Price (2.6)',
        items: changed.map((r) => ({
          itemId: r.itemId,
          unitPrice: Number(r.unitPrice) || 0,
          purchasePrice: !isStaff ? Number(r.purchasePrice) || 0 : undefined,
        })),
      });
    },
    onSuccess: (res) => {
      toast.success(`${res.length} harga item berhasil diperbarui secara massal`);
      invalidate();
      setBulkPriceOpen(false);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal update harga massal')),
  });

  const openEditStock = (s: ProductStockRecord) => {
    setEditingId(s.id);
    setStockDraft({
      itemId: s.itemId,
      warehouseZone: (s.warehouseZone as WarehouseZone) || 'RM',
      lotNumber: s.lotNumber,
      barcodeValue: s.barcodeValue || '',
      jumboNumber: s.jumboNumber || '',
      coreType: s.coreType || '',
      rackNumber: s.rackNumber || '',
      widthMm: s.widthMm ?? null,
      lengthM: s.lengthM ?? null,
      qty: s.qty,
      receivedDate: s.receivedDate || todayStr(),
      manufacturingDate: s.manufacturingDate || '',
      expiredDate: s.expiredDate || '',
      supplierId: s.supplierId || '',
      sourceDocumentNo: s.sourceDocumentNo || '',
      unitPrice: s.unitPrice,
      isVisible: s.isVisible,
      stockStatus: (s.stockStatus as StockBatchStatus) || 'AVAILABLE',
      holdReason: s.holdReason || '',
      notes: s.notes || '',
    });
    setFormOpen(true);
  };

  const openBulkPriceModal = () => {
    setBulkPriceDate(todayStr());
    setBulkPriceReason('');
    setBulkPriceRows(
      allItems.slice(0, 80).map((it) => ({
        itemId: it.id,
        itemCode: it.itemCode,
        name: it.name,
        unitPrice: it.unitPrice,
        purchasePrice: it.purchasePrice ?? 0,
        changed: false,
      }))
    );
    setBulkPriceOpen(true);
  };

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const totalQtySum = useMemo(() => stocks.reduce((s, r) => s + r.qty, 0), [stocks]);
  const totalValSum = useMemo(() => stocks.reduce((s, r) => s + r.stockValue, 0), [stocks]);

  const stockExcelColumns: ExcelColumn<ProductStockRecord>[] = [
    { key: 'warehouseZone', header: 'Zona', align: 'center', getValue: (r) => r.warehouseZone },
    { key: 'rackNumber', header: 'No. Rak', mono: true, getValue: (r) => r.rackNumber || '-' },
    { key: 'brand', header: 'Brand', getValue: (r) => r.brand || '-' },
    { key: 'coreType', header: 'Core', getValue: (r) => r.coreType || '-' },
    { key: 'itemCode', header: 'Kode Produk', mono: true, getValue: (r) => r.itemCode || '-' },
    { key: 'itemName', header: 'Nama Produk', minWidth: 'min-w-[190px]', getValue: (r) => r.itemName || '-' },
    { key: 'sourceDocumentNo', header: 'No. Dokumen (SJ/SPBB/PHP)', mono: true, getValue: (r) => r.sourceDocumentNo || '-' },
    { key: 'supplierName', header: 'Supplier', getValue: (r) => r.supplierName || '-' },
    { key: 'lotNumber', header: 'No. Lot', mono: true, getValue: (r) => r.lotNumber },
    { key: 'jumboNumber', header: 'No. Jumbo', mono: true, getValue: (r) => r.jumboNumber || '-' },
    { key: 'widthMm', header: 'Lebar (mm)', align: 'right', mono: true, getValue: (r) => (r.widthMm != null ? r.widthMm : '-') },
    { key: 'lengthM', header: 'Panjang (m)', align: 'right', mono: true, getValue: (r) => (r.lengthM != null ? r.lengthM : '-') },
    { key: 'unit', header: 'Satuan', align: 'center', getValue: (r) => r.unit || '-' },
    {
      key: 'qty',
      header: 'Stok / Qty',
      align: 'right',
      mono: true,
      getValue: (r) => r.qty,
      render: (r) => <span className="font-bold">{r.qty.toLocaleString('id-ID')}</span>,
      footer: totalQtySum.toLocaleString('id-ID'),
    },
    { key: 'receivedDate', header: 'Tgl Barang Masuk', mono: true, getValue: (r) => r.receivedDate || '-' },
    { key: 'stockAgeLabel', header: 'Umur Stok', getValue: (r) => r.stockAgeLabel || '-' },
    { key: 'expiredDate', header: 'Expired Date', mono: true, getValue: (r) => r.expiredDate || '-' },
    { key: 'expiryStatus', header: 'Status Expired', align: 'center', getValue: (r) => r.expiryStatus },
    { key: 'barcodeValue', header: 'Barcode (Code-128)', mono: true, getValue: (r) => r.barcodeValue || '-' },
    {
      key: 'stockValue',
      header: 'Nilai Stok',
      align: 'right',
      mono: true,
      getValue: (r) => r.stockValue,
      render: (r) => formatIDR(r.stockValue),
      footer: formatIDR(totalValSum),
    },
    { key: 'stockStatus', header: 'Status Stok', align: 'center', getValue: (r) => r.stockStatus },
    { key: 'isVisible', header: 'Visibilitas', align: 'center', getValue: (r) => (r.isVisible ? 'VISIBLE' : 'HIDDEN') },
  ];

  const priceHistoryColumns: ExcelColumn<ItemPriceHistoryRecord>[] = [
    { key: 'effectiveDate', header: 'Tgl Berlaku', mono: true, getValue: (r) => r.effectiveDate },
    { key: 'itemCode', header: 'Kode Item', mono: true, getValue: (r) => r.itemCode || '-' },
    { key: 'itemName', header: 'Nama Item', minWidth: 'min-w-[200px]', getValue: (r) => r.itemName || '-' },
    { key: 'oldUnitPrice', header: 'Harga Lama', align: 'right', mono: true, getValue: (r) => r.oldUnitPrice, render: (r) => formatIDR(r.oldUnitPrice) },
    { key: 'newUnitPrice', header: 'Harga Baru', align: 'right', mono: true, getValue: (r) => r.newUnitPrice, render: (r) => <span className="font-bold text-emerald-700">{formatIDR(r.newUnitPrice)}</span> },
    { key: 'reason', header: 'Alasan', minWidth: 'min-w-[200px]', getValue: (r) => r.reason || '-' },
    { key: 'updatedBy', header: 'Diubah Oleh', getValue: (r) => r.updatedBy || '-' },
  ];

  const movementColumns: ExcelColumn<StockMovementRecord>[] = [
    { key: 'movementNumber', header: 'No. Mutasi', mono: true, getValue: (r) => r.movementNumber },
    { key: 'movementDate', header: 'Tanggal', mono: true, getValue: (r) => r.movementDate },
    { key: 'movementType', header: 'Tipe', align: 'center', getValue: (r) => r.movementType },
    { key: 'itemCode', header: 'Kode Item', mono: true, getValue: (r) => r.itemCode || '-' },
    { key: 'itemName', header: 'Nama Item', minWidth: 'min-w-[180px]', getValue: (r) => r.itemName || '-' },
    { key: 'lotNumber', header: 'No. LOT', mono: true, getValue: (r) => r.lotNumber || '-' },
    { key: 'qtyBefore', header: 'Qty Awal', align: 'right', mono: true, getValue: (r) => r.qtyBefore },
    {
      key: 'qtyChange',
      header: 'Perubahan',
      align: 'right',
      mono: true,
      getValue: (r) => r.qtyChange,
      render: (r) => (
        <span className={`font-bold ${r.qtyChange >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
          {r.qtyChange > 0 ? `+${r.qtyChange}` : r.qtyChange}
        </span>
      ),
    },
    { key: 'qtyAfter', header: 'Qty Akhir', align: 'right', mono: true, getValue: (r) => r.qtyAfter },
    { key: 'racks', header: 'Rak Asal → Tujuan', mono: true, getValue: (r) => `${r.fromRack || '-'} → ${r.toRack || '-'}` },
    { key: 'referenceNumber', header: 'No. Referensi', mono: true, getValue: (r) => r.referenceNumber || '-' },
    { key: 'reason', header: 'Alasan', minWidth: 'min-w-[180px]', getValue: (r) => r.reason || '-' },
    { key: 'performedBy', header: 'Petugas', getValue: (r) => r.performedBy || '-' },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-Tab Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('stocks')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'stocks' ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Stok, LOT, Expired &amp; Label Barcode</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('prices')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'prices' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>Update Price &amp; Riwayat Harga</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('movements')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'movements' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Riwayat Mutasi (Adjustment / Transfer)</span>
          </button>
        </div>

        <ExcelViewToggle
          value={tableStyle}
          onChange={setTableStyle}
          onExport={() => {
            if (subTab === 'stocks') exportExcelCsv('warehouse-product-stocks', stockExcelColumns, stocks);
            else if (subTab === 'prices') exportExcelCsv('warehouse-price-histories', priceHistoryColumns, priceHistories);
            else exportExcelCsv('warehouse-stock-movements', movementColumns, movements);
          }}
          exportDisabled={
            subTab === 'stocks' ? stocks.length === 0 : subTab === 'prices' ? priceHistories.length === 0 : movements.length === 0
          }
        />
      </div>

      {/* SUB-TAB 1: PRODUCT STOCKS */}
      {subTab === 'stocks' && (
        <div className="space-y-3">
          {/* Warehouse Zone Tabs matching Data Stock.xlsx sheets */}
          <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => { setZoneFilter('ALL'); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                zoneFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Semua Zona
            </button>
            {WAREHOUSE_ZONES.map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => { setZoneFilter(z); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  zoneFilter === z ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {z}
              </button>
            ))}
          </div>

          {/* Filter & Batch Print Toolbar */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Cari item, LOT, barcode, rak, dokumen..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
                />
              </div>
              <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Status</option>
                {STOCK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={visFilter} onChange={(e) => { setVisFilter(e.target.value as any); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Visibilitas: Semua</option>
                <option value="VISIBLE">Visible</option>
                <option value="HIDDEN">Hidden</option>
              </select>
              <select value={expiryFilter} onChange={(e) => { setExpiryFilter(e.target.value as any); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Expired: Semua</option>
                <option value="NEAR_30D">Hampir Expired (≤30 Hari)</option>
                <option value="EXPIRED">Sudah Expired</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    printStockLabelsBatchApi(selectedIds, 1).catch((e) =>
                      toast.error(extractWarehouseErrorMessage(e))
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Barcode className="w-4 h-4" />
                  <span>Cetak {selectedIds.length} Label Barcode</span>
                </button>
              )}
              {canMutate && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setStockDraft({ ...emptyStockDraft(), warehouseZone: (zoneFilter !== 'ALL' ? zoneFilter : 'RM') as WarehouseZone });
                    setFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Batch Stok</span>
                </button>
              )}
            </div>
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Data Product Stock Gudang (2.6) — Tabel Excel"
              columns={stockExcelColumns}
              rows={stocks}
              rowKey={(r) => r.id}
              isLoading={stocksLoading}
              emptyText="Belum ada data batch stok pada filter ini."
              onRowClick={canMutate ? openEditStock : undefined}
              footerLabel="TOTAL"
              pagination={{
                page,
                totalPages,
                totalItems,
                unitLabel: 'batch',
                onPrev: () => setPage((p) => Math.max(1, p - 1)),
                onNext: () => setPage((p) => p + 1),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-700 uppercase">
                      <th className="p-2.5 border-r border-slate-200 text-center w-9">
                        <input
                          type="checkbox"
                          checked={stocks.length > 0 && selectedIds.length === stocks.length}
                          onChange={(e) => setSelectedIds(e.target.checked ? stocks.map((s) => s.id) : [])}
                        />
                      </th>
                      <th className="p-2.5 border-r border-slate-200">Zona / Rak &amp; Item</th>
                      <th className="p-2.5 border-r border-slate-200">LOT / Barcode / Dimensi</th>
                      <th className="p-2.5 border-r border-slate-200 text-right">Qty &amp; Nilai</th>
                      <th className="p-2.5 border-r border-slate-200">Umur &amp; Expired Date</th>
                      <th className="p-2.5 border-r border-slate-200 text-center">Status &amp; Visibilitas</th>
                      <th className="p-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {stocksLoading ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Product Stock...</td></tr>
                    ) : stocks.length === 0 ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400">Belum ada batch stok yang sesuai filter.</td></tr>
                    ) : (
                      stocks.map((s) => (
                        <tr key={s.id} className={`hover:bg-slate-50/80 ${!s.isVisible ? 'bg-slate-50/90 opacity-75' : ''}`}>
                          <td className="p-2.5 border-r border-slate-200 text-center">
                            <input type="checkbox" checked={selectedIds.includes(s.id)} onChange={() => toggleSelect(s.id)} />
                          </td>
                          <td className="p-2.5 border-r border-slate-200">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-black text-[10px]">{s.warehouseZone}</span>
                              <span className="font-mono font-bold text-slate-700">{s.rackNumber || 'No Rack'}</span>
                            </div>
                            <div className="font-bold text-slate-900 mt-0.5">{s.itemName}</div>
                            <div className="text-[11px] font-mono text-slate-500">{s.itemCode} {s.sourceDocumentNo ? `• Dok: ${s.sourceDocumentNo}` : ''}</div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-mono">
                            <div className="font-bold text-blue-700">LOT: {s.lotNumber}</div>
                            {s.barcodeValue && <div className="text-[11px] text-slate-600">BC: {s.barcodeValue}</div>}
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                              {s.jumboNumber && <span>Jumbo: {s.jumboNumber}</span>}
                              {s.coreType && <span>Core: {s.coreType}</span>}
                              {(s.widthMm != null || s.lengthM != null) && <span>{s.widthMm ?? '-'}mm × {s.lengthM ?? '-'}m</span>}
                            </div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                            <div className="font-black text-slate-900 text-sm">{s.qty.toLocaleString('id-ID')} {s.unit}</div>
                            <div className="text-[11px] text-emerald-700">{formatIDR(s.stockValue)}</div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="text-slate-700">Masuk: <span className="font-mono">{s.receivedDate || '-'}</span></div>
                            {s.stockAgeLabel && <div className="text-[11px] text-slate-500">Umur: {s.stockAgeLabel}</div>}
                            <div className="mt-1 flex items-center gap-1">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${expiryBadge(s.expiryStatus)}`}>
                                {s.expiredDate ? `Exp: ${s.expiredDate}` : 'No Expiry'}
                              </span>
                            </div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center space-y-1">
                            <div>
                              <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${statusBadge(s.stockStatus)}`}>
                                {s.stockStatus}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!canMutate || toggleVisMut.isPending}
                              onClick={() => toggleVisMut.mutate({ id: s.id, nextVis: !s.isVisible })}
                              title="Toggle Visibilitas Stok"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                                s.isVisible ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-slate-800 text-white'
                              }`}
                            >
                              {s.isVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                              <span>{s.isVisible ? 'Visible' : 'Hidden'}</span>
                            </button>
                          </td>
                          <td className="p-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => printStockLabelApi(s.id, 1).catch((e) => toast.error(extractWarehouseErrorMessage(e)))}
                                title="Cetak Label Barcode (Code-128)"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {canMutate && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLotTarget(s);
                                      setLotForm({
                                        lotNumber: s.lotNumber,
                                        barcodeValue: s.barcodeValue || '',
                                        jumboNumber: s.jumboNumber || '',
                                        rackNumber: s.rackNumber || '',
                                        manufacturingDate: s.manufacturingDate || '',
                                        expiredDate: s.expiredDate || '',
                                        notes: s.notes || '',
                                      });
                                    }}
                                    title="Alokasi LOT & Expired Date"
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-700 cursor-pointer"
                                  >
                                    <CalendarClock className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAdjTarget(s);
                                      setAdjForm({
                                        movementType: 'STOCK_OPNAME',
                                        qtyDelta: 0,
                                        qtyActual: s.qty,
                                        movementDate: todayStr(),
                                        referenceNumber: '',
                                        reason: '',
                                        notes: '',
                                      });
                                    }}
                                    title="Adjustment / Stock Opname"
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-purple-50 text-purple-700 cursor-pointer"
                                  >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTrfTarget(s);
                                      setTrfForm({
                                        qtyTransfer: s.qty,
                                        toRack: '',
                                        toWarehouseZone: (s.warehouseZone as WarehouseZone) || 'RM',
                                        movementDate: todayStr(),
                                        referenceNumber: '',
                                        reason: '',
                                        notes: '',
                                      });
                                    }}
                                    title="Transfer Rak / Zona"
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 text-indigo-700 cursor-pointer"
                                  >
                                    <ArrowRightLeft className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditStock(s)}
                                    title="Edit Batch"
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(s)}
                                    title="Hapus Batch"
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
                <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong></span>
                <div className="flex gap-2">
                  <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: UPDATE PRICE & HISTORY */}
      {subTab === 'prices' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-slate-900">Audit Log Perubahan Harga Produk (2.6)</h4>
              <p className="text-xs text-slate-500">Seluruh penyesuaian harga satuan maupun massal tercatat lengkap dengan tanggal berlaku &amp; alasan.</p>
            </div>
            {canBulkPrice && (
              <button
                type="button"
                onClick={openBulkPriceModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <DollarSign className="w-4 h-4" />
                <span>Update Harga Massal (Bulk)</span>
              </button>
            )}
          </div>

          <ExcelSpreadsheetTable
            title="Riwayat Penyesuaian Harga Produk (item_price_histories)"
            columns={priceHistoryColumns}
            rows={priceHistories}
            rowKey={(r) => r.id}
            isLoading={priceHistLoading}
            emptyText="Belum ada riwayat perubahan harga."
            pagination={{
              page: pricePage,
              totalPages: priceTotalPages,
              unitLabel: 'riwayat',
              onPrev: () => setPricePage((p) => Math.max(1, p - 1)),
              onNext: () => setPricePage((p) => p + 1),
            }}
          />
        </div>
      )}

      {/* SUB-TAB 3: STOCK MOVEMENTS */}
      {subTab === 'movements' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-2">
            <select
              value={movTypeFilter}
              onChange={(e) => { setMovTypeFilter(e.target.value); setMovPage(1); }}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white"
            >
              <option value="ALL">Semua Tipe Mutasi</option>
              <option value="ADJUSTMENT_IN">ADJUSTMENT_IN</option>
              <option value="ADJUSTMENT_OUT">ADJUSTMENT_OUT</option>
              <option value="STOCK_OPNAME">STOCK_OPNAME</option>
              <option value="TRANSFER">TRANSFER</option>
            </select>
          </div>

          <ExcelSpreadsheetTable
            title="Log Mutasi Stok Gudang (Adjustment, Opname & Transfer)"
            columns={movementColumns}
            rows={movements}
            rowKey={(r) => r.id}
            isLoading={movLoading}
            emptyText="Belum ada mutasi stok tercatat."
            pagination={{
              page: movPage,
              totalPages: movTotalPages,
              unitLabel: 'mutasi',
              onPrev: () => setMovPage((p) => Math.max(1, p - 1)),
              onNext: () => setMovPage((p) => p + 1),
            }}
          />
        </div>
      )}

      {/* Modal 1: Create / Edit Product Stock Batch (RM-WH-206) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); }}
        toolbarTitle={editingId ? 'EDIT BATCH PRODUCT STOCK (RM-WH-206)' : 'TAMBAH BATCH PRODUCT STOCK BARU (RM-WH-206)'}
        maxWidthClass="max-w-[880px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!stockDraft.itemId) {
              toast.error('Item produk wajib dipilih');
              return;
            }
            saveStockMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader
            title="FORMULIR PENCATATAN BATCH STOK GUDANG"
            subtitle="MODUL 2.6 — DATA STOCK (RM / BOPP / PENDUKUNG / WIP / FG / RETURN)"
          />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ITEM PRODUK *</div>
              <div className="col-span-5 border-r border-black p-1">
                <select
                  required
                  disabled={Boolean(editingId)}
                  value={stockDraft.itemId}
                  onChange={(e) => {
                    const iid = e.target.value;
                    const it = allItems.find((x) => x.id === iid);
                    setStockDraft({
                      ...stockDraft,
                      itemId: iid,
                      rackNumber: stockDraft.rackNumber || it?.defaultRack || '',
                      coreType: stockDraft.coreType || it?.coreType || '',
                      widthMm: stockDraft.widthMm ?? it?.widthMm ?? null,
                      lengthM: stockDraft.lengthM ?? it?.lengthM ?? null,
                      unitPrice: stockDraft.unitPrice ?? it?.unitPrice ?? null,
                    });
                  }}
                  className="w-full px-1.5 py-1 border border-slate-300 bg-white font-semibold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih Item --</option>
                  {allItems.map((it) => <option key={it.id} value={it.id}>[{it.itemCode}] {it.name}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ZONA *</div>
              <div className="col-span-2 p-1">
                <select value={stockDraft.warehouseZone} onChange={(e) => setStockDraft({ ...stockDraft, warehouseZone: e.target.value as WarehouseZone })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold">
                  {WAREHOUSE_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. LOT &amp; BARCODE</div>
              <div className="col-span-5 border-r border-black p-1 flex gap-1">
                <input type="text" placeholder="No. LOT (Auto)" value={stockDraft.lotNumber || ''} onChange={(e) => setStockDraft({ ...stockDraft, lotNumber: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300" />
                <input type="text" placeholder="Barcode (Auto)" value={stockDraft.barcodeValue || ''} onChange={(e) => setStockDraft({ ...stockDraft, barcodeValue: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. RAK</div>
              <div className="col-span-2 p-1">
                <input type="text" placeholder="RM-F-R5-L2" value={stockDraft.rackNumber || ''} onChange={(e) => setStockDraft({ ...stockDraft, rackNumber: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">QTY &amp; HARGA SATUAN</div>
              <div className="col-span-5 border-r border-black p-1 flex gap-1">
                <input type="number" min={0} step="any" required value={stockDraft.qty} onChange={(e) => setStockDraft({ ...stockDraft, qty: Number(e.target.value) || 0 })} className="w-1/2 px-1.5 py-1 font-mono text-right font-bold border border-slate-300" />
                <input type="number" min={0} placeholder="Harga Satuan" value={stockDraft.unitPrice ?? ''} onChange={(e) => setStockDraft({ ...stockDraft, unitPrice: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/2 px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">STATUS STOK</div>
              <div className="col-span-2 p-1">
                <select value={stockDraft.stockStatus || 'AVAILABLE'} onChange={(e) => setStockDraft({ ...stockDraft, stockStatus: e.target.value as StockBatchStatus })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold">
                  {STOCK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. JUMBO / CORE</div>
              <div className="col-span-5 border-r border-black p-1 flex gap-1">
                <input type="text" placeholder="No. Jumbo" value={stockDraft.jumboNumber || ''} onChange={(e) => setStockDraft({ ...stockDraft, jumboNumber: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300" />
                <input type="text" placeholder="Core" value={stockDraft.coreType || ''} onChange={(e) => setStockDraft({ ...stockDraft, coreType: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">L(mm) × P(m)</div>
              <div className="col-span-2 p-1 flex gap-1">
                <input type="number" step="any" placeholder="mm" value={stockDraft.widthMm ?? ''} onChange={(e) => setStockDraft({ ...stockDraft, widthMm: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/2 px-1 py-1 font-mono border border-slate-300" />
                <input type="number" step="any" placeholder="m" value={stockDraft.lengthM ?? ''} onChange={(e) => setStockDraft({ ...stockDraft, lengthM: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/2 px-1 py-1 font-mono border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL MASUK / EXPIRED</div>
              <div className="col-span-5 border-r border-black p-1 flex gap-1">
                <input type="date" title="Tgl Masuk" value={stockDraft.receivedDate || todayStr()} onChange={(e) => setStockDraft({ ...stockDraft, receivedDate: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300" />
                <input type="date" title="Expired Date" value={stockDraft.expiredDate || ''} onChange={(e) => setStockDraft({ ...stockDraft, expiredDate: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. DOKUMEN</div>
              <div className="col-span-2 p-1">
                <input type="text" placeholder="SJ/SPBB/PHP" value={stockDraft.sourceDocumentNo || ''} onChange={(e) => setStockDraft({ ...stockDraft, sourceDocumentNo: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER &amp; CATATAN</div>
              <div className="col-span-9 p-1 flex gap-1.5">
                <select value={stockDraft.supplierId || ''} onChange={(e) => setStockDraft({ ...stockDraft, supplierId: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 bg-white">
                  <option value="">-- Supplier (Opsional) --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input type="text" placeholder="Catatan..." value={stockDraft.notes || ''} onChange={(e) => setStockDraft({ ...stockDraft, notes: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-WH-206" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={saveStockMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saveStockMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Batch Stok</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 2: Alokasi LOT & Expired Date */}
      <PaperFormModal
        open={Boolean(lotTarget)}
        onClose={() => setLotTarget(null)}
        toolbarTitle={`ALOKASI LOT, BARCODE & EXPIRED DATE — ${lotTarget?.itemCode || ''}`}
        maxWidthClass="max-w-[700px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); lotMut.mutate(); }} className="space-y-3">
          <PaperFormHeader title="ALOKASI NOMOR LOT & EXPIRED DATE" subtitle={`${lotTarget?.itemCode || ''} — ${lotTarget?.itemName || ''}`} />
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NOMOR LOT</div>
              <div className="col-span-8 p-1"><input type="text" value={lotForm.lotNumber} onChange={(e) => setLotForm({ ...lotForm, lotNumber: e.target.value })} className="w-full px-2 py-1 font-mono font-bold border border-slate-300" /></div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">BARCODE VALUE</div>
              <div className="col-span-8 p-1"><input type="text" value={lotForm.barcodeValue} onChange={(e) => setLotForm({ ...lotForm, barcodeValue: e.target.value })} className="w-full px-2 py-1 font-mono border border-slate-300" /></div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. JUMBO / NO. RAK</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <input type="text" placeholder="No. Jumbo" value={lotForm.jumboNumber} onChange={(e) => setLotForm({ ...lotForm, jumboNumber: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
                <input type="text" placeholder="No. Rak" value={lotForm.rackNumber} onChange={(e) => setLotForm({ ...lotForm, rackNumber: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">MFG DATE / EXPIRED DATE</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <input type="date" value={lotForm.manufacturingDate} onChange={(e) => setLotForm({ ...lotForm, manufacturingDate: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
                <input type="date" value={lotForm.expiredDate} onChange={(e) => setLotForm({ ...lotForm, expiredDate: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN</div>
              <div className="col-span-8 p-1"><input type="text" value={lotForm.notes} onChange={(e) => setLotForm({ ...lotForm, notes: e.target.value })} className="w-full px-2 py-1 border border-slate-300" /></div>
            </div>
          </div>
          <PaperFormFooter formCode="RM-WH-206L" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLotTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={lotMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              {lotMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan LOT &amp; Expired</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 3: Adjustment / Stock Opname */}
      <PaperFormModal
        open={Boolean(adjTarget)}
        onClose={() => setAdjTarget(null)}
        toolbarTitle={`ADJUSTMENT / STOCK OPNAME — ${adjTarget?.lotNumber || ''}`}
        maxWidthClass="max-w-[700px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); adjMut.mutate(); }} className="space-y-3">
          <PaperFormHeader title="PENYESUAIAN STOK / STOCK OPNAME" subtitle={`${adjTarget?.itemName || ''} • LOT: ${adjTarget?.lotNumber || ''} (Qty Saat Ini: ${adjTarget?.qty ?? 0})`} />
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TIPE ADJUSTMENT</div>
              <div className="col-span-8 p-1">
                <select value={adjForm.movementType} onChange={(e) => setAdjForm({ ...adjForm, movementType: e.target.value as any })} className="w-full px-2 py-1 border border-slate-300 bg-white font-bold">
                  <option value="STOCK_OPNAME">STOCK_OPNAME (Input Qty Fisik Aktual)</option>
                  <option value="ADJUSTMENT_IN">ADJUSTMENT_IN (Tambah Stok +)</option>
                  <option value="ADJUSTMENT_OUT">ADJUSTMENT_OUT (Kurangi Stok -)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">
                {adjForm.movementType === 'STOCK_OPNAME' ? 'QTY FISIK AKTUAL *' : 'QTY PERUBAHAN *'}
              </div>
              <div className="col-span-8 p-1">
                {adjForm.movementType === 'STOCK_OPNAME' ? (
                  <input type="number" min={0} step="any" value={adjForm.qtyActual} onChange={(e) => setAdjForm({ ...adjForm, qtyActual: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono text-right font-bold border border-slate-300" />
                ) : (
                  <input type="number" step="any" value={adjForm.qtyDelta} onChange={(e) => setAdjForm({ ...adjForm, qtyDelta: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono text-right font-bold border border-slate-300" />
                )}
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TANGGAL &amp; NO. REF</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <input type="date" value={adjForm.movementDate} onChange={(e) => setAdjForm({ ...adjForm, movementDate: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
                <input type="text" placeholder="No. BA Opname" value={adjForm.referenceNumber} onChange={(e) => setAdjForm({ ...adjForm, referenceNumber: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ALASAN *</div>
              <div className="col-span-8 p-1">
                <textarea rows={2} required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Hasil stock opname bulanan / selisih timbang..." className="w-full px-2 py-1 border border-slate-300" />
              </div>
            </div>
          </div>
          <PaperFormFooter formCode="RM-WH-206A" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={adjMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              {adjMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Adjustment</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 4: Transfer Antar Rak / Zona */}
      <PaperFormModal
        open={Boolean(trfTarget)}
        onClose={() => setTrfTarget(null)}
        toolbarTitle={`TRANSFER ANTAR RAK / ZONA — ${trfTarget?.lotNumber || ''}`}
        maxWidthClass="max-w-[700px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); trfMut.mutate(); }} className="space-y-3">
          <PaperFormHeader title="MUTASI TRANSFER STOK ANTAR RAK / ZONA" subtitle={`${trfTarget?.itemName || ''} • Dari ${trfTarget?.warehouseZone} / ${trfTarget?.rackNumber || '-'} (Tersedia: ${trfTarget?.qty ?? 0})`} />
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">QTY TRANSFER *</div>
              <div className="col-span-8 p-1"><input type="number" min={0.01} max={trfTarget?.qty} step="any" required value={trfForm.qtyTransfer} onChange={(e) => setTrfForm({ ...trfForm, qtyTransfer: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono text-right font-bold border border-slate-300" /></div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ZONA &amp; RAK TUJUAN *</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <select value={trfForm.toWarehouseZone} onChange={(e) => setTrfForm({ ...trfForm, toWarehouseZone: e.target.value as WarehouseZone })} className="w-1/2 px-2 py-1 border border-slate-300 bg-white font-bold">
                  {WAREHOUSE_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
                <input type="text" required placeholder="Rak Tujuan (mis. FG-R2-L1)" value={trfForm.toRack} onChange={(e) => setTrfForm({ ...trfForm, toRack: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL &amp; NO. SPBB / REF</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <input type="date" value={trfForm.movementDate} onChange={(e) => setTrfForm({ ...trfForm, movementDate: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
                <input type="text" placeholder="No. SPBB" value={trfForm.referenceNumber} onChange={(e) => setTrfForm({ ...trfForm, referenceNumber: e.target.value })} className="w-1/2 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KETERANGAN</div>
              <div className="col-span-8 p-1"><input type="text" value={trfForm.reason} onChange={(e) => setTrfForm({ ...trfForm, reason: e.target.value })} placeholder="Pemindahan ke zona produksi / gudang FG..." className="w-full px-2 py-1 border border-slate-300" /></div>
            </div>
          </div>
          <PaperFormFooter formCode="RM-WH-206T" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTrfTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={trfMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              {trfMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Proses Transfer</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 5: Bulk Update Price */}
      <PaperFormModal
        open={bulkPriceOpen}
        onClose={() => setBulkPriceOpen(false)}
        toolbarTitle="UPDATE HARGA PRODUK MASSAL (2.6 — BULK)"
        maxWidthClass="max-w-[920px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); bulkPriceMut.mutate(); }} className="space-y-3">
          <PaperFormHeader title="PENYESUAIAN HARGA PRODUK MASSAL" subtitle="MODUL 2.6 — HANYA BARIS YANG DIUBAH YANG AKAN DISIMPAN KE RIWAYAT HARGA" />
          <div className="grid grid-cols-12 border border-black text-xs">
            <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL BERLAKU</div>
            <div className="col-span-3 border-r border-black p-1">
              <input type="date" value={bulkPriceDate} onChange={(e) => setBulkPriceDate(e.target.value)} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
            </div>
            <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ALASAN</div>
            <div className="col-span-4 p-1">
              <input type="text" value={bulkPriceReason} onChange={(e) => setBulkPriceReason(e.target.value)} placeholder="Penyesuaian harga Q1 / kurs..." className="w-full px-1.5 py-1 border border-slate-300" />
            </div>
          </div>

          <div className="max-h-[360px] overflow-y-auto border border-black">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 border-b border-black font-bold">
                <tr>
                  <th className="p-2 border-r border-black text-left">Item</th>
                  <th className="p-2 border-r border-black text-right w-40">Harga Standard (IDR)</th>
                  {!isStaff && <th className="p-2 text-right w-40">Harga Beli / HPP (IDR)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bulkPriceRows.map((row, idx) => (
                  <tr key={row.itemId} className={row.changed ? 'bg-emerald-50/70' : ''}>
                    <td className="px-2 py-1.5 border-r border-black">
                      <span className="font-mono font-bold text-sky-700 mr-1.5">{row.itemCode}</span>
                      <span className="font-semibold text-slate-900">{row.name}</span>
                    </td>
                    <td className="p-1 border-r border-black">
                      <input
                        type="number"
                        min={0}
                        value={row.unitPrice}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setBulkPriceRows((prev) => prev.map((x, i) => (i === idx ? { ...x, unitPrice: v, changed: true } : x)));
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                      />
                    </td>
                    {!isStaff && (
                      <td className="p-1">
                        <input
                          type="number"
                          min={0}
                          value={row.purchasePrice}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            setBulkPriceRows((prev) => prev.map((x, i) => (i === idx ? { ...x, purchasePrice: v, changed: true } : x)));
                          }}
                          className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaperFormFooter formCode="RM-WH-206B" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBulkPriceOpen(false)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={bulkPriceMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              {bulkPriceMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan {bulkPriceRows.filter((r) => r.changed).length} Perubahan Harga</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Batch Stok"
        message={`Yakin ingin menghapus batch stok ${deleteTarget?.itemName || ''} (LOT: ${deleteTarget?.lotNumber || ''})?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteStockMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteStockMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
