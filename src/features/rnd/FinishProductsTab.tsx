import React, { useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Eye,
  Pencil,
  Trash2,
  Save,
  Loader2,
  PackageCheck,
  Link2,
  ExternalLink,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listFinishProductsApi,
  lookupRawMaterialsApi,
  createFinishProductApi,
  updateFinishProductApi,
  deleteFinishProductApi,
  printFinishProductApi,
  getRndTaxonomyApi,
  resolveRndFileUrl,
  extractRndErrorMessage,
  FinishProductRecord,
  FinishProductPayload,
  LengthUnit,
  RnDMaterialStatus,
} from '../../services/rndService';
import { useRBAC } from '../../hooks/useRBAC';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const emptyFgDraft = (): FinishProductPayload => ({
  rndProductCategoryCode: '',
  rndCategoryCode: '01',
  parentRmItemId: '',
  name: '',
  itemCode: '',
  partNo: '',
  widthMm: null,
  lengthM: null,
  lengthUnit: 'm',
  thicknessMic: null,
  dimensionText: '',
  unit: 'ROLL',
  brand: 'St. Morita',
  coreType: 'Morita',
  color: '',
  specificationNotes: '',
  unitPrice: 0,
  currency: 'IDR',
  minStock: 0,
  shelfLifeDays: null,
  defaultRack: '',
  rndStatus: 'APPROVED',
  tdsDocumentUrl: '',
  msdsDocumentUrl: '',
});

const statusBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'REVIEW') return 'bg-amber-100 text-amber-800';
  return 'bg-slate-100 text-slate-700';
};

export const FinishProductsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || userDivision === 'RND' || userDivision === 'WAREHOUSE_PPIC';
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'RND');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRec, setActiveRec] = useState<FinishProductRecord | null>(null);
  const [draft, setDraft] = useState<FinishProductPayload>(emptyFgDraft);
  const [deleteTarget, setDeleteTarget] = useState<FinishProductRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['rndFinishProducts', page, search, prodCatFilter, statusFilter],
    queryFn: () =>
      listFinishProductsApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        rndProductCategoryCode: prodCatFilter,
        rndStatus: statusFilter,
      }),
  });
  const rows = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total ?? rows.length;

  const { data: tax } = useQuery({
    queryKey: ['rndTaxonomy'],
    queryFn: () => getRndTaxonomyApi(),
    staleTime: 60_000,
  });

  const { data: rmLookup = [] } = useQuery({
    queryKey: ['rndRawMaterialsLookup', draft.rndProductCategoryCode || 'ALL'],
    queryFn: () =>
      lookupRawMaterialsApi({
        rndProductCategoryCode: draft.rndProductCategoryCode || undefined,
      }),
    enabled: formOpen,
    staleTime: 30_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['rndFinishProducts'] });
    queryClient.invalidateQueries({ queryKey: ['rndRawMaterials'] });
    queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseAllItemsDropdown'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!draft.parentRmItemId && !draft.name?.trim()) {
        throw new Error('Pilih 2C Product No (RM Induk) atau isi 2B Product Name');
      }
      const payload: FinishProductPayload = {
        ...draft,
        rndProductCategoryCode: draft.rndProductCategoryCode || null,
        rndCategoryCode: draft.rndCategoryCode || null,
        parentRmItemId: draft.parentRmItemId || null,
        name: draft.name?.trim() || null,
        itemCode: draft.itemCode?.trim() || null,
        partNo: draft.partNo?.trim() || null,
        widthMm: draft.widthMm != null && String(draft.widthMm) !== '' ? Number(draft.widthMm) : null,
        lengthM: draft.lengthM != null && String(draft.lengthM) !== '' ? Number(draft.lengthM) : null,
        thicknessMic: draft.thicknessMic != null && String(draft.thicknessMic) !== '' ? Number(draft.thicknessMic) : null,
        dimensionText: draft.dimensionText?.trim() || null,
        unit: draft.unit?.trim() || 'ROLL',
        brand: draft.brand?.trim() || null,
        unitPrice: Number(draft.unitPrice) || 0,
        minStock: Number(draft.minStock) || 0,
        shelfLifeDays: draft.shelfLifeDays != null && String(draft.shelfLifeDays) !== '' ? Number(draft.shelfLifeDays) : null,
        tdsDocumentUrl: draft.tdsDocumentUrl || null,
        msdsDocumentUrl: draft.msdsDocumentUrl || null,
      };
      if (editingId) return updateFinishProductApi(editingId, payload);
      return createFinishProductApi(payload);
    },
    onSuccess: (saved) => {
      toast.success(
        editingId
          ? `Finish Product [${saved.itemCode}] diperbarui`
          : `Finish Product [${saved.itemCode}] berhasil dibuat (mewarisi spek RM induk)`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRec(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menyimpan Finish Product')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteFinishProductApi(id),
    onSuccess: () => {
      toast.success('Finish Product berhasil dinonaktifkan');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menghapus Finish Product')),
  });

  const openModal = (r: FinishProductRecord | null, readOnly: boolean) => {
    setActiveRec(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyFgDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        rndProductCategoryCode: r.rndProductCategoryCode || '',
        rndCategoryCode: r.rndCategoryCode || '01',
        parentRmItemId: r.parentRmItemId || '',
        name: r.name,
        itemCode: r.itemCode,
        partNo: r.partNo || '',
        widthMm: r.widthMm ?? null,
        lengthM: r.lengthM ?? null,
        lengthUnit: r.lengthUnit || 'm',
        thicknessMic: r.thicknessMic ?? null,
        dimensionText: r.dimensionText || '',
        unit: r.unit || 'ROLL',
        brand: r.brand || '',
        coreType: r.coreType || '',
        color: r.color || '',
        specificationNotes: r.specificationNotes || '',
        unitPrice: r.unitPrice ?? 0,
        currency: r.currency || 'IDR',
        minStock: r.minStock ?? 0,
        shelfLifeDays: r.shelfLifeDays ?? null,
        defaultRack: r.defaultRack || '',
        rndStatus: (r.rndStatus as RnDMaterialStatus) || 'APPROVED',
        tdsDocumentUrl: r.tdsDocumentUrl || '',
        msdsDocumentUrl: r.msdsDocumentUrl || '',
      });
    }
    setFormOpen(true);
  };

  const selectedParentRm = rmLookup.find((x) => x.id === draft.parentRmItemId);
  const prodCategories1B = tax?.groups?.PRODUCT_CATEGORY || [];

  const excelColumns: ExcelColumn<FinishProductRecord>[] = [
    { key: 'itemCode', header: 'Kode FG', mono: true, getValue: (r) => r.itemCode },
    { key: 'rndProductCategoryCode', header: '2A Product Category', minWidth: 'min-w-[160px]', getValue: (r) => r.rndProductCategoryCode ? `[${r.rndProductCategoryCode}] ${r.rndProductCategoryName || ''}`.trim() : '-' },
    { key: 'name', header: '2B Product Name', minWidth: 'min-w-[190px]', getValue: (r) => r.name },
    { key: 'parentRmItemCode', header: '2C Product No (Induk RM)', mono: true, getValue: (r) => r.parentRmItemCode || '-' },
    { key: 'dimensionText', header: '2D Size Finish Good', mono: true, getValue: (r) => r.dimensionText || (r.widthMm != null ? `${r.widthMm}mm × ${r.lengthM ?? '-'}${r.lengthUnit}` : '-') },
    { key: 'unit', header: 'Unit (Satuan)', align: 'center', getValue: (r) => r.unit },
    { key: 'brand', header: 'Brand (Merek)', getValue: (r) => r.brand || '-' },
    { key: 'coreType', header: 'Core', getValue: (r) => r.coreType || '-' },
    { key: 'unitPrice', header: 'Harga Jual Ref', align: 'right', mono: true, getValue: (r) => formatIDR(r.unitPrice) },
    { key: 'rndStatus', header: 'Status', align: 'center', getValue: (r) => r.rndStatus },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 flex items-center gap-2">
        <PackageCheck className="w-4 h-4 text-emerald-700 shrink-0" />
        <span>
          <strong>2.5 Modul Finish Product (<code>02 FINISH GOOD</code> — 1:1 <code>R&amp;D - Catagory Product.xlsx</code>):</strong> Pendefinisian barang jadi siap jual: <strong>2A Product Category</strong> (dari 1B) → <strong>2B Product Name</strong> (dari 1C) → <strong>2C Product No</strong> (pilih induk RM 1D agar otomatis mewarisi 11 spek teknis, TDS &amp; MSDS) → <strong>2D Size Finish Good</strong> + <strong>Unit (Satuan)</strong> &amp; <strong>Brand (Merek)</strong>.
        </span>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Cari kode FG, nama, induk RM, brand..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={prodCatFilter} onChange={(e) => { setProdCatFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white max-w-[220px]">
            <option value="ALL">Semua 2A Product Category</option>
            {prodCategories1B.map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REVIEW">REVIEW</option>
            <option value="DRAFT">DRAFT</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('rnd-finish-products-2.5', excelColumns, rows)}
            exportDisabled={rows.length === 0}
          />
          {canMutate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Finish Product (2.5)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Finish Product R&D (2.5 / 02 FINISH GOOD) — Tabel Excel"
          columns={excelColumns}
          rows={rows}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada data Finish Product R&D."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'FG',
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
                  <th className="p-3 border-r border-slate-200">Kode FG &amp; 2B Product Name</th>
                  <th className="p-3 border-r border-slate-200">2A Category &amp; 2C Induk RM</th>
                  <th className="p-3 border-r border-slate-200">2D Size, Unit &amp; Brand</th>
                  <th className="p-3 border-r border-slate-200">Warisan Spek Teknis</th>
                  <th className="p-3 border-r border-slate-200 text-center">Status</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Finish Product...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada Finish Product pada filter ini.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-emerald-700">{r.itemCode}</div>
                        <div className="font-bold text-slate-900">{r.name}</div>
                        {r.unitPrice > 0 && <div className="text-[11px] font-mono text-slate-500">Ref: {formatIDR(r.unitPrice)}</div>}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-800">
                          {r.rndProductCategoryCode ? `[${r.rndProductCategoryCode}] ${r.rndProductCategoryName || ''}` : '-'}
                        </div>
                        {r.parentRmItemCode ? (
                          <div className="text-[11px] font-mono text-teal-700 flex items-center gap-1 mt-0.5">
                            <Link2 className="w-3 h-3" /> RM: {r.parentRmItemCode}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400 italic">Standalone FG</div>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-slate-900">
                          {r.dimensionText || (r.widthMm != null ? `${r.widthMm}mm × ${r.lengthM ?? '-'}${r.lengthUnit}` : '-')}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Unit: <strong>{r.unit}</strong> • Brand: <strong>{r.brand || '-'}</strong>
                        </div>
                        {r.coreType && <div className="text-[10px] text-slate-500">Core: {r.coreType}</div>}
                      </td>
                      <td className="p-3 border-r border-slate-200 text-[11px]">
                        <div>
                          {r.technicalSpecs?.backingLabel || r.technicalSpecs?.backingCode || '-'} / {r.technicalSpecs?.adhesiveLabel || r.technicalSpecs?.adhesiveCode || '-'}
                        </div>
                        <div className="text-slate-500">
                          Color: {r.technicalSpecs?.tapeColorLabel || r.color || '-'} | Thk: {r.technicalSpecs?.thickness || '-'}
                        </div>
                        {(r.tdsDocumentUrl || r.msdsDocumentUrl) && (
                          <div className="flex gap-2 mt-0.5">
                            {r.tdsDocumentUrl && (
                              <a href={resolveRndFileUrl(r.tdsDocumentUrl)} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-indigo-700 hover:underline inline-flex items-center gap-0.5">
                                TDS <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                            {r.msdsDocumentUrl && (
                              <a href={resolveRndFileUrl(r.msdsDocumentUrl)} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-rose-700 hover:underline inline-flex items-center gap-0.5">
                                MSDS <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${statusBadge(r.rndStatus)}`}>
                          {r.rndStatus}
                        </span>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail FG" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => printFinishProductApi(r.id).catch((e) => toast.error(extractRndErrorMessage(e)))} title="Cetak Spec Sheet Finish Product (2.5)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canMutate && (
                            <button type="button" onClick={() => openModal(r, false)} title="Edit Finish Product" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(r)} title="Hapus" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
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
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} FG)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* HRD PaperFormModal: 1:1 02 FINISH GOOD (2A..2D + Unit & Brand) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }}
        toolbarTitle={
          viewOnly
            ? `FINISH PRODUCT SPEC SHEET — ${activeRec?.itemCode || ''} (2.5)`
            : editingId
            ? `EDIT FINISH PRODUCT — ${activeRec?.itemCode || ''} (2.5)`
            : 'PENDAFTARAN FINISH PRODUCT BARU — 02 FINISH GOOD (2A s/d 2D)'
        }
        onPrint={
          activeRec
            ? () => printFinishProductApi(activeRec.id).catch((e) => toast.error(extractRndErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[960px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); if (!viewOnly) saveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="02 FINISH GOOD — FORMULIR SPESIFIKASI PRODUK JADI (MODUL 2.5)"
            subtitle={`1:1 R&D - Catagory Product.xlsx (2A..2D + Unit & Brand) • ${activeRec?.itemCode || draft.itemCode || 'AUTO KODE FG'}`}
          />

          {/* 2A s/d 2D — Exact Table Matching R&D - Catagory Product.xlsx Sheet Portal */}
          <div className="border border-black text-xs divide-y divide-black">
            {/* 2A PRODUCT CATEGORY (Pilih dari 1B) */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-emerald-100 text-center">2A</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-emerald-50">PRODUCT CATEGORY (dari 1B)</div>
              <div className="col-span-8 p-1">
                <select
                  disabled={viewOnly}
                  value={draft.rndProductCategoryCode || ''}
                  onChange={(e) => setDraft({ ...draft, rndProductCategoryCode: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih dari 1B Product Category --</option>
                  {prodCategories1B.map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
                </select>
              </div>
            </div>

            {/* 2C PRODUCT NO (Pilih dari 1D — Parent Raw Material) */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-emerald-100 text-center">2C</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-emerald-50">PRODUCT NO (Pilih dari 1D RM)</div>
              <div className="col-span-8 p-1">
                <select
                  disabled={viewOnly}
                  value={draft.parentRmItemId || ''}
                  onChange={(e) => {
                    const rmId = e.target.value;
                    const rm = rmLookup.find((x) => x.id === rmId);
                    setDraft((p) => ({
                      ...p,
                      parentRmItemId: rmId,
                      rndCategoryCode: rm?.rndCategoryCode || p.rndCategoryCode,
                      rndProductCategoryCode: rm?.rndProductCategoryCode || p.rndProductCategoryCode,
                      name: rm ? rm.name : p.name,
                      color: rm?.color || p.color,
                      thicknessMic: rm?.thicknessMic ?? p.thicknessMic,
                      tdsDocumentUrl: rm?.tdsDocumentUrl || p.tdsDocumentUrl,
                      msdsDocumentUrl: rm?.msdsDocumentUrl || p.msdsDocumentUrl,
                    }));
                  }}
                  className="w-full px-2 py-1 border border-emerald-400 bg-emerald-50/40 font-bold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih Induk Raw Material (1D) agar mewarisi 11 spek teknis --</option>
                  {rmLookup.map((rm) => (
                    <option key={rm.id} value={rm.id}>
                      [{rm.itemCode}] {rm.name} {rm.dimensionText ? `(${rm.dimensionText})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2B PRODUCT NAME (Pilih dari 1C) */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-emerald-100 text-center">2B</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-emerald-50">PRODUCT NAME (dari 1C) *</div>
              <div className="col-span-8 p-1 grid grid-cols-12 gap-1.5">
                <input
                  type="text"
                  required
                  disabled={viewOnly}
                  placeholder="Nama Finish Good (otomatis terisi dari 2C RM, bisa disesuaikan)..."
                  value={draft.name || ''}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="col-span-8 px-2 py-1 font-bold border border-slate-300 disabled:bg-slate-100"
                />
                <input
                  type="text"
                  disabled={viewOnly}
                  placeholder="Kode FG (Auto)"
                  value={draft.itemCode || ''}
                  onChange={(e) => setDraft({ ...draft, itemCode: e.target.value })}
                  className="col-span-4 px-2 py-1 font-mono border border-slate-300 disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* 2D SIZE Finish Good */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-emerald-100 text-center">2D</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-emerald-50">SIZE Finish Good</div>
              <div className="col-span-8 p-1.5 space-y-1.5">
                <div className="grid grid-cols-12 gap-1.5">
                  <input type="number" step="any" min={0} disabled={viewOnly} placeholder="Width (mm)" value={draft.widthMm ?? ''} onChange={(e) => setDraft({ ...draft, widthMm: e.target.value === '' ? null : Number(e.target.value) })} className="col-span-3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                  <input type="number" step="any" min={0} disabled={viewOnly} placeholder="Length" value={draft.lengthM ?? ''} onChange={(e) => setDraft({ ...draft, lengthM: e.target.value === '' ? null : Number(e.target.value) })} className="col-span-3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                  <select disabled={viewOnly} value={draft.lengthUnit || 'm'} onChange={(e) => setDraft({ ...draft, lengthUnit: e.target.value as LengthUnit })} className="col-span-2 px-1 py-1 border border-slate-300 bg-white font-mono font-bold disabled:bg-slate-100">
                    <option value="mm">mm</option>
                    <option value="m">m</option>
                    <option value="yd">yd</option>
                  </select>
                  <input type="text" disabled={viewOnly} placeholder="Atau teks: 48mm x 90m / Die Cut" value={draft.dimensionText || ''} onChange={(e) => setDraft({ ...draft, dimensionText: e.target.value })} className="col-span-4 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
            </div>

            {/* Unit & Brand (Core 2.5 Modul-Modul Portal.pdf) */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-slate-100 text-center">2.5</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">UNIT (Satuan) &amp; BRAND *</div>
              <div className="col-span-8 p-1 grid grid-cols-12 gap-1.5">
                <select disabled={viewOnly} value={draft.unit || 'ROLL'} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} className="col-span-3 px-1.5 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  <option value="ROLL">ROLL</option>
                  <option value="PCS">PCS</option>
                  <option value="BOX">BOX</option>
                  <option value="SHEET">SHEET</option>
                  <option value="SET">SET</option>
                  <option value="PACK">PACK</option>
                  <option value="LOG">LOG</option>
                  <option value="CARTON">CARTON</option>
                </select>
                <input type="text" disabled={viewOnly} placeholder="Brand / Merek (mis. St. Morita / Polos)" value={draft.brand || ''} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} className="col-span-5 px-2 py-1 font-semibold border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Core (mis. Morita)" value={draft.coreType || ''} onChange={(e) => setDraft({ ...draft, coreType: e.target.value })} className="col-span-4 px-2 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {/* Live Inherited 1G Specs Preview from Parent RM */}
          {(selectedParentRm || activeRec?.parentRmItemCode) && (
            <div className="border border-teal-300 bg-teal-50/60 rounded p-2.5 text-xs space-y-1">
              <div className="font-extrabold text-teal-900 uppercase text-[11px]">
                Warisan Spesifikasi Teknis (1G) dari Induk Raw Material: {selectedParentRm?.itemCode || activeRec?.parentRmItemCode}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] text-teal-950">
                <div><strong>Backing:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.backingLabel || '-'}</div>
                <div><strong>Adhesive:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.adhesiveLabel || '-'}</div>
                <div><strong>Color:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.tapeColorLabel || '-'}</div>
                <div><strong>Thickness:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.thickness || '-'}</div>
                <div><strong>Adhesion:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.adhesiveStrength || '-'}</div>
                <div><strong>Tensile:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.tensile || '-'}</div>
                <div><strong>Elongation:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.elongation || '-'}</div>
                <div><strong>Temp Res:</strong> {(selectedParentRm?.technicalSpecs || activeRec?.technicalSpecs)?.tempResistanceLabel || '-'}</div>
              </div>
            </div>
          )}

          {/* Extra Finish Good Metadata */}
          <div className="border border-slate-400 rounded bg-slate-50/70 p-2 text-xs grid grid-cols-2 md:grid-cols-5 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-600">Harga Jual Ref (IDR)</label>
              <input type="number" min={0} disabled={viewOnly} value={draft.unitPrice ?? 0} onChange={(e) => setDraft({ ...draft, unitPrice: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 bg-white disabled:bg-slate-100" />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600">Min Stock</label>
              <input type="number" min={0} disabled={viewOnly} value={draft.minStock ?? 0} onChange={(e) => setDraft({ ...draft, minStock: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 bg-white disabled:bg-slate-100" />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600">Default Rak FG</label>
              <input type="text" disabled={viewOnly} placeholder="FG-C-R1-L2" value={draft.defaultRack || ''} onChange={(e) => setDraft({ ...draft, defaultRack: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 bg-white disabled:bg-slate-100" />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600">Status R&amp;D</label>
              <select disabled={viewOnly} value={draft.rndStatus || 'APPROVED'} onChange={(e) => setDraft({ ...draft, rndStatus: e.target.value as RnDMaterialStatus })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                <option value="APPROVED">APPROVED</option>
                <option value="REVIEW">REVIEW</option>
                <option value="DRAFT">DRAFT</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600">Catatan</label>
              <input type="text" disabled={viewOnly} value={draft.specificationNotes || ''} onChange={(e) => setDraft({ ...draft, specificationNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
            </div>
          </div>

          <PaperFormFooter formCode="RM-RND-205 (02 FINISH GOOD)" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <button type="submit" disabled={saveMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Perubahan FG' : 'Simpan Finish Product'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Finish Product"
        message={`Yakin ingin menonaktifkan Finish Product [${deleteTarget?.itemCode || ''}] ${deleteTarget?.name || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
