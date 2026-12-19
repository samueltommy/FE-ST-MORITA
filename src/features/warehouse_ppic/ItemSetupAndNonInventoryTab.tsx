import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Save,
  DollarSign,
  AlertTriangle,
  Layers,
  Loader2,
  Package,
  ClipboardList,
  History,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listWarehouseItemsApi,
  getWarehouseItemHierarchyApi,
  createWarehouseItemApi,
  updateWarehouseItemApi,
  deleteWarehouseItemApi,
  listNonInventoryItemsApi,
  createNonInventoryItemApi,
  updateNonInventoryItemApi,
  deleteNonInventoryItemApi,
  updateItemPriceApi,
  listPriceHistoriesApi,
  listWarehouseSuppliersApi,
  extractWarehouseErrorMessage,
  ItemCategory,
  ItemSetupPayload,
  ItemSetupRecord,
  NonInventoryItemPayload,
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

const ITEM_CATEGORIES: Array<{ value: ItemCategory; label: string; tone: string }> = [
  { value: 'RAW_MATERIAL', label: 'Raw Material (Bahan Baku)', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  { value: 'WIP', label: 'WIP (Barang Setengah Jadi)', tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { value: 'FINISH_GOOD', label: 'Finish Good (Barang Jadi)', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'SUPPORTING_MATERIAL', label: 'Material Pendukung', tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'SPARE_PART', label: 'Sparepart', tone: 'bg-purple-100 text-purple-800 border-purple-200' },
  { value: 'NON_INVENTORY', label: 'Non-Inventory', tone: 'bg-slate-100 text-slate-800 border-slate-300' },
];

const NON_INV_SUBCATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'ATK', label: 'ATK (Alat Tulis Kantor)' },
  { value: 'K3_SAFETY', label: 'Perlengkapan K3 / Safety' },
  { value: 'CLEANING_TOOLS', label: 'Alat Kebersihan' },
  { value: 'CONSUMABLE_PABRIK', label: 'Consumable Pabrik' },
  { value: 'OFFICE_SUPPLIES', label: 'Kebutuhan Kantor' },
  { value: 'OTHER_NON_INVENTORY', label: 'Lainnya (Non-Inventory)' },
];

const UNITS = ['Roll', 'Log', 'Jumbo', 'Pcs', 'Box', 'Kg', 'Meter', 'M2', 'Set', 'Pack', 'Unit', 'Liter', 'Sheet'];

const todayStr = () => new Date().toISOString().split('T')[0];

const emptyInvDraft = (): ItemSetupPayload => ({
  itemCode: '',
  name: '',
  category: 'RAW_MATERIAL',
  subCategory: '',
  isInventory: true,
  unit: 'Roll',
  brand: '',
  coreType: '',
  widthMm: null,
  lengthM: null,
  thicknessMic: null,
  dimensionText: '',
  partNo: '',
  supplierPartNo: '',
  color: '',
  minStock: 0,
  unitPrice: 0,
  purchasePrice: 0,
  currency: 'IDR',
  shelfLifeDays: null,
  defaultRack: '',
  primarySupplierId: '',
  specificationNotes: '',
  isActive: true,
});

const emptyNonInvDraft = (): NonInventoryItemPayload => ({
  itemCode: '',
  name: '',
  subCategory: 'CONSUMABLE_PABRIK',
  unit: 'Pcs',
  brand: '',
  dimensionText: '',
  partNo: '',
  supplierPartNo: '',
  unitPrice: 0,
  purchasePrice: 0,
  currency: 'IDR',
  defaultRack: '',
  primarySupplierId: '',
  specificationNotes: '',
  isActive: true,
});

const categoryTone = (cat: string) =>
  ITEM_CATEGORIES.find((c) => c.value === cat)?.tone || 'bg-slate-100 text-slate-700 border-slate-200';

export const ItemSetupAndNonInventoryTab: React.FC<{ mode: 'inventory' | 'non_inventory' }> = ({ mode }) => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision, isStaff } = useRBAC();
  const isNonInv = mode === 'non_inventory';

  const canMutate =
    isSuperAdmin ||
    isExecutive ||
    userDivision === 'WAREHOUSE_PPIC' ||
    userDivision === 'PURCHASING' ||
    userDivision === 'RND';
  const canUpdatePrice =
    isSuperAdmin ||
    isExecutive ||
    (isAdminBidang && (userDivision === 'WAREHOUSE_PPIC' || userDivision === 'PURCHASING' || userDivision === 'FINANCE'));
  const showPurchasePrice = !isStaff;

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [subCatFilter, setSubCatFilter] = useState('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState('AUTO');
  const [invDraft, setInvDraft] = useState<ItemSetupPayload>(emptyInvDraft);
  const [nonInvDraft, setNonInvDraft] = useState<NonInventoryItemPayload>(emptyNonInvDraft);
  const [deleteTarget, setDeleteTarget] = useState<ItemSetupRecord | null>(null);

  // Quick Update Price Modal
  const [priceTarget, setPriceTarget] = useState<ItemSetupRecord | null>(null);
  const [priceForm, setPriceForm] = useState({
    unitPrice: 0,
    purchasePrice: 0,
    currency: 'IDR',
    effectiveDate: todayStr(),
    reason: '',
  });

  const { data: hierarchy } = useQuery({
    queryKey: ['warehouseItemHierarchy', !isNonInv],
    queryFn: () => getWarehouseItemHierarchyApi(!isNonInv),
    enabled: !isNonInv,
  });

  const { data: listRes, isLoading } = useQuery({
    queryKey: ['warehouseItems', mode, page, search, categoryFilter, subCatFilter, lowStockOnly],
    queryFn: () =>
      isNonInv
        ? listNonInventoryItemsApi({
            page,
            limit: 20,
            search: search.trim() || undefined,
            subCategory: subCatFilter,
          })
        : listWarehouseItemsApi({
            page,
            limit: 20,
            search: search.trim() || undefined,
            category: categoryFilter,
            subCategory: subCatFilter,
            isInventory: categoryFilter === 'NON_INVENTORY' ? undefined : true,
            lowStockOnly,
          }),
  });
  const items = listRes?.data || [];
  const totalPages = listRes?.meta?.totalPages || listRes?.meta?.total_pages || 1;
  const totalItems = listRes?.meta?.totalItems ?? listRes?.meta?.total;

  const { data: suppliers = [] } = useQuery({
    queryKey: ['warehouseSuppliersLookup'],
    queryFn: () => listWarehouseSuppliersApi(),
    staleTime: 5 * 60_000,
  });

  const { data: itemPriceHistRes } = useQuery({
    queryKey: ['warehouseItemPriceHistory', priceTarget?.id],
    queryFn: () => listPriceHistoriesApi({ itemId: priceTarget!.id, limit: 10 }),
    enabled: Boolean(priceTarget?.id),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['warehouseItems'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseItemHierarchy'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseAllItemsDropdown'] });
    queryClient.invalidateQueries({ queryKey: ['warehousePriceHistories'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (isNonInv) {
        const payload: NonInventoryItemPayload = {
          ...nonInvDraft,
          itemCode: nonInvDraft.itemCode?.trim() || null,
          primarySupplierId: nonInvDraft.primarySupplierId || null,
        };
        if (editingId) return updateNonInventoryItemApi(editingId, payload);
        return createNonInventoryItemApi(payload);
      }
      const payload: ItemSetupPayload = {
        ...invDraft,
        itemCode: invDraft.itemCode?.trim() || null,
        isInventory: invDraft.category !== 'NON_INVENTORY',
        primarySupplierId: invDraft.primarySupplierId || null,
        widthMm: invDraft.widthMm !== null && invDraft.widthMm !== undefined && String(invDraft.widthMm) !== '' ? Number(invDraft.widthMm) : null,
        lengthM: invDraft.lengthM !== null && invDraft.lengthM !== undefined && String(invDraft.lengthM) !== '' ? Number(invDraft.lengthM) : null,
        thicknessMic: invDraft.thicknessMic !== null && invDraft.thicknessMic !== undefined && String(invDraft.thicknessMic) !== '' ? Number(invDraft.thicknessMic) : null,
        shelfLifeDays: invDraft.shelfLifeDays !== null && invDraft.shelfLifeDays !== undefined && String(invDraft.shelfLifeDays) !== '' ? Number(invDraft.shelfLifeDays) : null,
      };
      if (editingId) return updateWarehouseItemApi(editingId, payload);
      return createWarehouseItemApi(payload);
    },
    onSuccess: () => {
      toast.success(
        editingId
          ? 'Data item berhasil diperbarui'
          : isNonInv
          ? 'Barang Non-Inventory (2.7) berhasil ditambahkan'
          : 'Item katalog pabrik (2.3) berhasil ditambahkan'
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menyimpan item')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => (isNonInv ? deleteNonInventoryItemApi(id) : deleteWarehouseItemApi(id)),
    onSuccess: () => {
      toast.success('Item berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menghapus item')),
  });

  const priceMut = useMutation({
    mutationFn: () => {
      if (!priceTarget) throw new Error('Item belum dipilih');
      return updateItemPriceApi(priceTarget.id, {
        unitPrice: Number(priceForm.unitPrice),
        purchasePrice: showPurchasePrice ? Number(priceForm.purchasePrice) : undefined,
        currency: priceForm.currency,
        effectiveDate: priceForm.effectiveDate,
        reason: priceForm.reason || undefined,
      });
    },
    onSuccess: () => {
      toast.success('Harga produk diperbarui & tercatat di riwayat harga');
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['warehouseItemPriceHistory', priceTarget?.id] });
      setPriceTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal memperbarui harga')),
  });

  const openCreate = () => {
    setEditingId(null);
    setEditingCode(isNonInv ? 'AUTO-NINV' : 'AUTO-SKU');
    if (isNonInv) setNonInvDraft(emptyNonInvDraft());
    else setInvDraft(emptyInvDraft());
    setFormOpen(true);
  };

  const openEdit = (it: ItemSetupRecord) => {
    setEditingId(it.id);
    setEditingCode(it.itemCode);
    if (isNonInv) {
      setNonInvDraft({
        itemCode: it.itemCode,
        name: it.name,
        subCategory: it.subCategory || 'CONSUMABLE_PABRIK',
        unit: it.unit,
        brand: it.brand || '',
        dimensionText: it.dimensionText || '',
        partNo: it.partNo || '',
        supplierPartNo: it.supplierPartNo || '',
        unitPrice: it.unitPrice,
        purchasePrice: it.purchasePrice ?? 0,
        currency: it.currency || 'IDR',
        defaultRack: it.defaultRack || '',
        primarySupplierId: it.primarySupplierId || '',
        specificationNotes: it.specificationNotes || '',
        isActive: it.isActive,
      });
    } else {
      setInvDraft({
        itemCode: it.itemCode,
        name: it.name,
        category: (it.category as ItemCategory) || 'RAW_MATERIAL',
        subCategory: it.subCategory || '',
        isInventory: it.isInventory,
        unit: it.unit,
        brand: it.brand || '',
        coreType: it.coreType || '',
        widthMm: it.widthMm ?? null,
        lengthM: it.lengthM ?? null,
        thicknessMic: it.thicknessMic ?? null,
        dimensionText: it.dimensionText || '',
        partNo: it.partNo || '',
        supplierPartNo: it.supplierPartNo || '',
        color: it.color || '',
        minStock: it.minStock,
        unitPrice: it.unitPrice,
        purchasePrice: it.purchasePrice ?? 0,
        currency: it.currency || 'IDR',
        shelfLifeDays: it.shelfLifeDays ?? null,
        defaultRack: it.defaultRack || '',
        primarySupplierId: it.primarySupplierId || '',
        specificationNotes: it.specificationNotes || '',
        isActive: it.isActive,
      });
    }
    setFormOpen(true);
  };

  const openPriceModal = (it: ItemSetupRecord) => {
    setPriceTarget(it);
    setPriceForm({
      unitPrice: it.unitPrice || 0,
      purchasePrice: it.purchasePrice ?? 0,
      currency: it.currency || 'IDR',
      effectiveDate: todayStr(),
      reason: '',
    });
  };

  const totalAvailQty = useMemo(() => items.reduce((s, r) => s + r.availableStockQty, 0), [items]);
  const totalHoldQty = useMemo(() => items.reduce((s, r) => s + r.holdStockQty, 0), [items]);

  const excelColumns: ExcelColumn<ItemSetupRecord>[] = [
    { key: 'itemCode', header: 'Kode Item', mono: true, getValue: (r) => r.itemCode },
    { key: 'name', header: 'Nama Produk / Item', minWidth: 'min-w-[200px]', getValue: (r) => r.name },
    {
      key: 'category',
      header: isNonInv ? 'Sub-Kategori (2.7)' : 'Kategori',
      getValue: (r) => (isNonInv ? r.subCategory || '-' : r.category),
      render: (r) => (
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${categoryTone(r.category)}`}>
          {isNonInv ? r.subCategory || 'NON_INVENTORY' : r.category}
        </span>
      ),
    },
    ...(!isNonInv
      ? [{ key: 'subCategory', header: 'Sub-Kategori', getValue: (r: ItemSetupRecord) => r.subCategory || '-' }]
      : []),
    { key: 'partNo', header: 'Part# Morita', mono: true, getValue: (r) => r.partNo || '-' },
    { key: 'supplierPartNo', header: 'Part# Supplier', mono: true, getValue: (r) => r.supplierPartNo || '-' },
    { key: 'brand', header: 'Brand', getValue: (r) => r.brand || '-' },
    {
      key: 'size',
      header: 'Ukuran / Dimensi',
      mono: true,
      getValue: (r) =>
        r.dimensionText ||
        (r.widthMm != null || r.lengthM != null ? `${r.widthMm ?? '-'}mm × ${r.lengthM ?? '-'}m` : '-'),
    },
    { key: 'unit', header: 'Unit', align: 'center', getValue: (r) => r.unit },
    { key: 'defaultRack', header: 'Rak Default', mono: true, getValue: (r) => r.defaultRack || '-' },
    ...(!isNonInv
      ? [
          {
            key: 'availableStockQty',
            header: 'Stok Available',
            align: 'right' as const,
            mono: true,
            getValue: (r: ItemSetupRecord) => r.availableStockQty,
            render: (r: ItemSetupRecord) => (
              <span className={r.isLowStock ? 'font-black text-rose-600' : 'font-bold text-emerald-700'}>
                {r.availableStockQty.toLocaleString('id-ID')}
              </span>
            ),
            footer: totalAvailQty.toLocaleString('id-ID'),
          },
          {
            key: 'holdStockQty',
            header: 'Stok HOLD',
            align: 'right' as const,
            mono: true,
            getValue: (r: ItemSetupRecord) => r.holdStockQty,
            render: (r: ItemSetupRecord) =>
              r.holdStockQty > 0 ? <span className="font-bold text-amber-700">{r.holdStockQty}</span> : '-',
            footer: totalHoldQty.toLocaleString('id-ID'),
          },
          { key: 'minStock', header: 'Min Stock', align: 'right' as const, mono: true, getValue: (r: ItemSetupRecord) => r.minStock },
        ]
      : []),
    {
      key: 'unitPrice',
      header: 'Harga Standard',
      align: 'right',
      mono: true,
      getValue: (r) => r.unitPrice,
      render: (r) => formatIDR(r.unitPrice),
    },
    ...(showPurchasePrice
      ? [
          {
            key: 'purchasePrice',
            header: 'Harga Beli / HPP',
            align: 'right' as const,
            mono: true,
            getValue: (r: ItemSetupRecord) => r.purchasePrice ?? 0,
            render: (r: ItemSetupRecord) => (r.purchasePrice != null ? formatIDR(r.purchasePrice) : '-'),
          },
        ]
      : []),
    { key: 'primarySupplierName', header: 'Supplier Utama', getValue: (r) => r.primarySupplierName || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {canUpdatePrice && (
            <button onClick={() => openPriceModal(r)} title="Update Harga (2.6)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
              <DollarSign className="w-3.5 h-3.5" />
            </button>
          )}
          {canMutate && (
            <button onClick={() => openEdit(r)} title="Edit Item" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canMutate && (
            <button onClick={() => setDeleteTarget(r)} title="Hapus Item" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Hierarchy Strip for 2.3 Item Setup */}
      {!isNonInv && hierarchy && hierarchy.categories.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {ITEM_CATEGORIES.filter((c) => c.value !== 'NON_INVENTORY').map((cat) => {
            const stat = hierarchy.categories.find((x) => x.category === cat.value);
            const active = categoryFilter === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => {
                  setCategoryFilter(active ? 'ALL' : cat.value);
                  setPage(1);
                }}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-sky-400'
                }`}
              >
                <div className={`text-[10px] font-extrabold uppercase tracking-wider ${active ? 'text-sky-100' : 'text-slate-500'}`}>
                  {cat.value.replace(/_/g, ' ')}
                </div>
                <div className="text-lg font-black font-mono mt-0.5">{stat?.skuCount ?? 0} SKU</div>
                <div className={`text-[11px] font-mono ${active ? 'text-sky-100' : 'text-emerald-700'}`}>
                  Avail: {(stat?.availableStockQty ?? 0).toLocaleString('id-ID')}
                </div>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setLowStockOnly((v) => !v);
              setPage(1);
            }}
            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
              lowStockOnly
                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                : 'bg-rose-50/60 border-rose-200 hover:border-rose-400'
            }`}
          >
            <div className={`text-[10px] font-extrabold uppercase flex items-center gap-1 ${lowStockOnly ? 'text-rose-100' : 'text-rose-700'}`}>
              <AlertTriangle className="w-3 h-3" /> Low Stock Alert
            </div>
            <div className={`text-xs font-bold mt-1.5 ${lowStockOnly ? 'text-white' : 'text-rose-800'}`}>
              {lowStockOnly ? 'Menampilkan Low Stock' : 'Filter Stok < Min'}
            </div>
          </button>
        </div>
      )}

      {/* Non-Inventory Category Pills for 2.7 */}
      {isNonInv && (
        <div className="bg-white rounded-xl border border-slate-200 p-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => { setSubCatFilter('ALL'); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              subCatFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Semua Non-Inventory
          </button>
          {NON_INV_SUBCATEGORIES.map((sc) => (
            <button
              key={sc.value}
              type="button"
              onClick={() => { setSubCatFilter(sc.value); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subCatFilter === sc.value ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={isNonInv ? 'Cari kode / nama ATK, K3, consumable...' : 'Cari kode, nama, Part#, brand...'}
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300"
            />
          </div>
          {!isNonInv && (
            <select
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white"
            >
              <option value="ALL">Semua Kategori Inventory</option>
              {ITEM_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() =>
              exportExcelCsv(
                isNonInv ? 'warehouse-non-inventory-items' : 'warehouse-item-setup',
                excelColumns.filter((c) => c.key !== 'actions'),
                items
              )
            }
            exportDisabled={items.length === 0}
          />
          {canMutate && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isNonInv ? 'Tambah Non-Inventory (2.7)' : 'Tambah Item Katalog (2.3)'}</span>
            </button>
          )}
        </div>
      </div>

      {/* List View: Excel or Ringkas */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title={isNonInv ? 'Daftar Barang Non-Inventory (2.7) — Tabel Excel' : 'Database Katalog Produk / Item Setup (2.3) — Tabel Excel'}
          columns={excelColumns}
          rows={items}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText={isNonInv ? 'Belum ada barang Non-Inventory.' : 'Belum ada data item katalog.'}
          onRowClick={canMutate ? openEdit : undefined}
          footerLabel="TOTAL HALAMAN"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'item',
            onPrev: () => setPage((p) => Math.max(1, p - 1)),
            onNext: () => setPage((p) => p + 1),
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Kode &amp; Part#</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Nama Item &amp; Spesifikasi</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">{isNonInv ? 'Sub-Kategori' : 'Kategori & Rak'}</th>
                  {!isNonInv && <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Stok (Avail / HOLD)</th>}
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Harga Standard</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={isNonInv ? 5 : 6} className="py-10 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat data item...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={isNonInv ? 5 : 6} className="py-10 text-center text-slate-400">
                      Belum ada data item yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  items.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-50/80">
                      <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                        <div className="font-mono font-bold text-sky-700">{it.itemCode}</div>
                        {it.partNo && <div className="text-[11px] font-mono text-slate-500">Part#: {it.partNo}</div>}
                        {it.supplierPartNo && <div className="text-[11px] font-mono text-slate-400">Sup#: {it.supplierPartNo}</div>}
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200">
                        <div className="font-semibold text-slate-900">{it.name}</div>
                        <div className="text-xs text-slate-500 flex flex-wrap gap-x-2">
                          {it.brand && <span>Brand: {it.brand}</span>}
                          {(it.dimensionText || it.widthMm != null) && (
                            <span className="font-mono">
                              {it.dimensionText || `${it.widthMm ?? '-'}mm × ${it.lengthM ?? '-'}m`}
                            </span>
                          )}
                          {it.coreType && <span>Core: {it.coreType}</span>}
                          <span>Unit: {it.unit}</span>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${categoryTone(it.category)}`}>
                          {isNonInv ? it.subCategory || 'NON_INVENTORY' : it.category}
                        </span>
                        {!isNonInv && it.subCategory && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{it.subCategory}</div>
                        )}
                        {it.defaultRack && (
                          <div className="text-[11px] font-mono text-slate-600 mt-0.5">Rak: {it.defaultRack}</div>
                        )}
                      </td>
                      {!isNonInv && (
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                          <div className={`font-bold ${it.isLowStock ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {it.availableStockQty.toLocaleString('id-ID')} {it.unit}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            HOLD: <strong className={it.holdStockQty > 0 ? 'text-amber-700' : ''}>{it.holdStockQty}</strong> • Min: {it.minStock}
                          </div>
                        </td>
                      )}
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-slate-900">{formatIDR(it.unitPrice)}</div>
                        {showPurchasePrice && it.purchasePrice != null && it.purchasePrice > 0 && (
                          <div className="text-[11px] text-slate-500">Beli: {formatIDR(it.purchasePrice)}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canUpdatePrice && (
                            <button onClick={() => openPriceModal(it)} title="Update Harga (2.6)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                              <DollarSign className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canMutate && (
                            <button onClick={() => openEdit(it)} title="Edit Item" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canMutate && (
                            <button onClick={() => setDeleteTarget(it)} title="Hapus Item" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
            <span>
              Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong>
              {totalItems !== undefined && <> • Total <strong className="text-slate-900">{totalItems}</strong> item</>}
            </span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* HRD PaperFormModal: Create / Edit Item (2.3 RM-WH-203 or 2.7 RM-WH-207) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); }}
        toolbarTitle={
          isNonInv
            ? `${editingId ? 'EDIT' : 'TAMBAH'} BARANG NON-INVENTORY — ${editingCode} (RM-WH-207)`
            : `${editingId ? 'EDIT' : 'TAMBAH'} ITEM KATALOG PABRIK — ${editingCode} (RM-WH-203)`
        }
        maxWidthClass="max-w-[900px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nm = isNonInv ? nonInvDraft.name : invDraft.name;
            if (!nm.trim()) {
              toast.error('Nama Produk / Item wajib diisi');
              return;
            }
            saveMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader
            title={isNonInv ? 'FORMULIR NON-INVENTORY ITEM LIST' : 'FORMULIR ITEM SETUP (DATABASE PRODUK)'}
            subtitle={isNonInv ? 'MODUL 2.7 — ATK, K3, ALAT KEBERSIHAN & CONSUMABLE PABRIK' : 'MODUL 2.3 — HIERARKI KATALOG RM, WIP, FINISH GOOD & SPAREPART'}
          />

          {isNonInv ? (
            <div className="border border-black text-xs">
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KODE ITEM</div>
                <div className="col-span-3 border-r border-black p-1">
                  <input type="text" value={nonInvDraft.itemCode || ''} onChange={(e) => setNonInvDraft({ ...nonInvDraft, itemCode: e.target.value })} placeholder="Auto NINV-..." className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUB-KATEGORI *</div>
                <div className="col-span-3 p-1">
                  <select value={nonInvDraft.subCategory} onChange={(e) => setNonInvDraft({ ...nonInvDraft, subCategory: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-semibold">
                    {NON_INV_SUBCATEGORIES.map((sc) => <option key={sc.value} value={sc.value}>{sc.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NAMA BARANG *</div>
                <div className="col-span-5 border-r border-black p-1">
                  <input type="text" required value={nonInvDraft.name} onChange={(e) => setNonInvDraft({ ...nonInvDraft, name: e.target.value })} placeholder="Sarung Tangan Safety / Kertas A4 / Sapu..." className="w-full px-1.5 py-1 font-bold border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SATUAN *</div>
                <div className="col-span-2 p-1">
                  <select value={nonInvDraft.unit} onChange={(e) => setNonInvDraft({ ...nonInvDraft, unit: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white">
                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">BRAND / MERK</div>
                <div className="col-span-3 border-r border-black p-1">
                  <input type="text" value={nonInvDraft.brand || ''} onChange={(e) => setNonInvDraft({ ...nonInvDraft, brand: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
                </div>
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">UKURAN / DIMENSI</div>
                <div className="col-span-3 p-1">
                  <input type="text" value={nonInvDraft.dimensionText || ''} onChange={(e) => setNonInvDraft({ ...nonInvDraft, dimensionText: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HARGA STANDAR</div>
                <div className="col-span-3 border-r border-black p-1">
                  <input type="number" min={0} value={nonInvDraft.unitPrice} onChange={(e) => setNonInvDraft({ ...nonInvDraft, unitPrice: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
                </div>
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">LOKASI / RAK</div>
                <div className="col-span-3 p-1">
                  <input type="text" value={nonInvDraft.defaultRack || ''} onChange={(e) => setNonInvDraft({ ...nonInvDraft, defaultRack: e.target.value })} placeholder="GA-R1-L1" className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER UTAMA</div>
                <div className="col-span-9 p-1">
                  <select value={nonInvDraft.primarySupplierId || ''} onChange={(e) => setNonInvDraft({ ...nonInvDraft, primarySupplierId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white">
                    <option value="">-- Opsional --</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN / SPESIFIKASI</div>
                <div className="col-span-9 p-1">
                  <textarea rows={2} value={nonInvDraft.specificationNotes || ''} onChange={(e) => setNonInvDraft({ ...nonInvDraft, specificationNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-black text-xs">
              <div className="bg-slate-100 border-b border-black px-2.5 py-1 font-extrabold uppercase">
                A. Identitas &amp; Hierarki Produk
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KODE SKU</div>
                <div className="col-span-4 border-r border-black p-1">
                  <input type="text" value={invDraft.itemCode || ''} onChange={(e) => setInvDraft({ ...invDraft, itemCode: e.target.value })} placeholder="Auto-generate jika kosong" className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KATEGORI *</div>
                <div className="col-span-4 p-1">
                  <select value={invDraft.category} onChange={(e) => setInvDraft({ ...invDraft, category: e.target.value as ItemCategory })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold">
                    {ITEM_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NAMA ITEM *</div>
                <div className="col-span-6 border-r border-black p-1">
                  <input type="text" required value={invDraft.name} onChange={(e) => setInvDraft({ ...invDraft, name: e.target.value })} className="w-full px-1.5 py-1 font-bold border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUB-KATEGORI</div>
                <div className="col-span-2 p-1">
                  <input type="text" value={invDraft.subCategory || ''} onChange={(e) => setInvDraft({ ...invDraft, subCategory: e.target.value })} placeholder="BOPP / TAPE" className="w-full px-1.5 py-1 border border-slate-300" />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">PART# MORITA</div>
                <div className="col-span-4 border-r border-black p-1">
                  <input type="text" value={invDraft.partNo || ''} onChange={(e) => setInvDraft({ ...invDraft, partNo: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">PART# SUPPLIER</div>
                <div className="col-span-4 p-1">
                  <input type="text" value={invDraft.supplierPartNo || ''} onChange={(e) => setInvDraft({ ...invDraft, supplierPartNo: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
              </div>

              <div className="bg-slate-100 border-b border-black px-2.5 py-1 font-extrabold uppercase">
                B. Dimensi, Core &amp; Spesifikasi Fisik
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">UNIT / BRAND</div>
                <div className="col-span-4 border-r border-black p-1 flex gap-1">
                  <select value={invDraft.unit} onChange={(e) => setInvDraft({ ...invDraft, unit: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 bg-white">
                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                  <input type="text" placeholder="Brand" value={invDraft.brand || ''} onChange={(e) => setInvDraft({ ...invDraft, brand: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CORE / WARNA</div>
                <div className="col-span-4 p-1 flex gap-1">
                  <input type="text" placeholder="Core (Morita/Plastik)" value={invDraft.coreType || ''} onChange={(e) => setInvDraft({ ...invDraft, coreType: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
                  <input type="text" placeholder="Warna" value={invDraft.color || ''} onChange={(e) => setInvDraft({ ...invDraft, color: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">L(mm) × P(m) × T(μ)</div>
                <div className="col-span-6 border-r border-black p-1 grid grid-cols-3 gap-1">
                  <input type="number" step="any" placeholder="Lebar mm" value={invDraft.widthMm ?? ''} onChange={(e) => setInvDraft({ ...invDraft, widthMm: e.target.value === '' ? null : Number(e.target.value) })} className="px-1.5 py-1 font-mono border border-slate-300" />
                  <input type="number" step="any" placeholder="Panjang m" value={invDraft.lengthM ?? ''} onChange={(e) => setInvDraft({ ...invDraft, lengthM: e.target.value === '' ? null : Number(e.target.value) })} className="px-1.5 py-1 font-mono border border-slate-300" />
                  <input type="number" step="any" placeholder="Tebal mic" value={invDraft.thicknessMic ?? ''} onChange={(e) => setInvDraft({ ...invDraft, thicknessMic: e.target.value === '' ? null : Number(e.target.value) })} className="px-1.5 py-1 font-mono border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DIMENSI TEKS</div>
                <div className="col-span-2 p-1">
                  <input type="text" placeholder="1260mm x 4000m" value={invDraft.dimensionText || ''} onChange={(e) => setInvDraft({ ...invDraft, dimensionText: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
              </div>

              <div className="bg-slate-100 border-b border-black px-2.5 py-1 font-extrabold uppercase">
                C. Parameter Stok, Harga &amp; Supplier
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">MIN STOCK / RAK</div>
                <div className="col-span-4 border-r border-black p-1 flex gap-1">
                  <input type="number" min={0} placeholder="Min Stock" value={invDraft.minStock} onChange={(e) => setInvDraft({ ...invDraft, minStock: Number(e.target.value) || 0 })} className="w-1/2 px-1.5 py-1 font-mono text-right border border-slate-300" />
                  <input type="text" placeholder="Rak Default" value={invDraft.defaultRack || ''} onChange={(e) => setInvDraft({ ...invDraft, defaultRack: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SHELF LIFE (HARI)</div>
                <div className="col-span-4 p-1">
                  <input type="number" min={0} placeholder="Contoh: 365 (auto Expired Date)" value={invDraft.shelfLifeDays ?? ''} onChange={(e) => setInvDraft({ ...invDraft, shelfLifeDays: e.target.value === '' ? null : Number(e.target.value) })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HARGA JUAL / STD</div>
                <div className="col-span-4 border-r border-black p-1">
                  <input type="number" min={0} value={invDraft.unitPrice} onChange={(e) => setInvDraft({ ...invDraft, unitPrice: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right font-bold border border-slate-300" />
                </div>
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HARGA BELI / HPP</div>
                <div className="col-span-4 p-1">
                  {showPurchasePrice ? (
                    <input type="number" min={0} value={invDraft.purchasePrice || 0} onChange={(e) => setInvDraft({ ...invDraft, purchasePrice: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
                  ) : (
                    <div className="px-2 py-1 text-slate-400 italic">Terbatas (L2+)</div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER UTAMA</div>
                <div className="col-span-10 p-1">
                  <select value={invDraft.primarySupplierId || ''} onChange={(e) => setInvDraft({ ...invDraft, primarySupplierId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white">
                    <option value="">-- Opsional --</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN TEKNIS</div>
                <div className="col-span-10 p-1">
                  <textarea rows={2} value={invDraft.specificationNotes || ''} onChange={(e) => setInvDraft({ ...invDraft, specificationNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
                </div>
              </div>
            </div>
          )}

          <PaperFormFooter formCode={isNonInv ? 'RM-WH-207' : 'RM-WH-203'} />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={saveMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Item</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Quick Update Price Modal (2.6) */}
      <PaperFormModal
        open={Boolean(priceTarget)}
        onClose={() => setPriceTarget(null)}
        toolbarTitle={`UPDATE HARGA PRODUK — ${priceTarget?.itemCode || ''} (2.6)`}
        maxWidthClass="max-w-[740px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            priceMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader
            title="PENYESUAIAN HARGA PRODUK (UPDATE PRICE)"
            subtitle={`${priceTarget?.itemCode || ''} — ${priceTarget?.name || ''}`}
          />
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HARGA STANDARD BARU</div>
              <div className="col-span-8 p-1">
                <input type="number" min={0} value={priceForm.unitPrice} onChange={(e) => setPriceForm({ ...priceForm, unitPrice: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono text-right font-bold border border-slate-300" />
              </div>
            </div>
            {showPurchasePrice && (
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HARGA BELI / HPP BARU</div>
                <div className="col-span-8 p-1">
                  <input type="number" min={0} value={priceForm.purchasePrice} onChange={(e) => setPriceForm({ ...priceForm, purchasePrice: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono text-right border border-slate-300" />
                </div>
              </div>
            )}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL BERLAKU &amp; MATA UANG</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <input type="date" value={priceForm.effectiveDate} onChange={(e) => setPriceForm({ ...priceForm, effectiveDate: e.target.value })} className="flex-1 px-2 py-1 font-mono border border-slate-300" />
                <input type="text" value={priceForm.currency} onChange={(e) => setPriceForm({ ...priceForm, currency: e.target.value })} className="w-20 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ALASAN PENYESUAIAN</div>
              <div className="col-span-8 p-1">
                <input type="text" value={priceForm.reason} onChange={(e) => setPriceForm({ ...priceForm, reason: e.target.value })} placeholder="Kenaikan bahan baku / revisi kontrak supplier..." className="w-full px-2 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          {(itemPriceHistRes?.data || []).length > 0 && (
            <div className="border border-slate-300 rounded-lg p-2.5 bg-slate-50 space-y-1.5">
              <div className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" /> Riwayat Perubahan Harga Terakhir
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 text-[11px]">
                {(itemPriceHistRes?.data || []).map((h) => (
                  <div key={h.id} className="py-1 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-slate-500 mr-1.5">{h.effectiveDate}</span>
                      <span className="font-semibold">{formatIDR(h.oldUnitPrice)} → {formatIDR(h.newUnitPrice)}</span>
                      {h.reason && <span className="text-slate-500 ml-1">({h.reason})</span>}
                    </div>
                    <span className="text-slate-400">{h.updatedBy || '-'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <PaperFormFooter formCode="RM-WH-206P" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPriceTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={priceMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {priceMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Harga Baru</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Item"
        message={`Yakin ingin menghapus item ${deleteTarget?.itemCode || ''} (${deleteTarget?.name || ''})?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
