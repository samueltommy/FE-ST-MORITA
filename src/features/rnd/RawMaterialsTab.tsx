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
  Upload,
  ExternalLink,
  FileCheck2,
  Layers,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listRawMaterialsApi,
  lookupRawMaterialsApi,
  createRawMaterialApi,
  updateRawMaterialApi,
  deleteRawMaterialApi,
  printRawMaterialApi,
  getRndTaxonomyApi,
  uploadRndDocumentApi,
  resolveRndFileUrl,
  extractRndErrorMessage,
  RawMaterialRecord,
  RawMaterialPayload,
  RnDTaxonomyGroup,
  LengthUnit,
  RnDMaterialStatus,
} from '../../services/rndService';
import { listAllSuppliersDropdownApi } from '../../services/purchasingService';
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
import { QuickAddTaxonomyModal } from './RndTaxonomyModal';

const emptyRmDraft = (): RawMaterialPayload => ({
  rndCategoryCode: '01',
  rndProductCategoryCode: '04',
  name: '',
  itemCode: '',
  partNo: '',
  supplierPartNo: '',
  specificationNotes: '',
  widthMm: null,
  lengthM: null,
  lengthUnit: 'm',
  thicknessMic: null,
  dimensionText: '',
  supportingSizes: {
    release: { widthMm: null, lengthMm: null },
    foam: { widthMm: null, lengthMm: null },
  },
  technicalSpecs: {
    backingCode: '',
    additionalBackingCode: '',
    adhesiveCode: '',
    tapeColorCode: '',
    tapeApplicationCode: '',
    tempApplicationCode: '',
    tempResistanceCode: '',
    thickness: '',
    adhesiveStrength: '',
    tensile: '',
    elongation: '',
    formulationNotes: '',
  },
  itemCategory: 'RAW_MATERIAL',
  unit: 'ROLL',
  brand: '',
  coreType: '',
  color: '',
  minStock: 0,
  purchasePrice: 0,
  currency: 'IDR',
  shelfLifeDays: null,
  defaultRack: '',
  primarySupplierId: '',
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

export const RawMaterialsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || userDivision === 'RND' || userDivision === 'WAREHOUSE_PPIC';
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'RND');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [prodCatFilter, setProdCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRec, setActiveRec] = useState<RawMaterialRecord | null>(null);
  const [draft, setDraft] = useState<RawMaterialPayload>(emptyRmDraft);
  const [uploadingField, setUploadingField] = useState<'tds' | 'msds' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RawMaterialRecord | null>(null);

  // Inline "+ add/new" taxonomy modal state
  const [quickTaxGroup, setQuickTaxGroup] = useState<RnDTaxonomyGroup | null>(null);
  const [quickTaxTargetField, setQuickTaxTargetField] = useState<string>('');

  const { data: res, isLoading } = useQuery({
    queryKey: ['rndRawMaterials', page, search, catFilter, prodCatFilter, statusFilter],
    queryFn: () =>
      listRawMaterialsApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        rndCategoryCode: catFilter,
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

  const { data: existingRmNames = [] } = useQuery({
    queryKey: ['rndRawMaterialsLookupNames'],
    queryFn: () => lookupRawMaterialsApi(),
    enabled: formOpen,
    staleTime: 60_000,
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['purchasingSuppliersDropdown'],
    queryFn: listAllSuppliersDropdownApi,
    enabled: formOpen,
    staleTime: 5 * 60_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['rndRawMaterials'] });
    queryClient.invalidateQueries({ queryKey: ['rndRawMaterialsLookup'] });
    queryClient.invalidateQueries({ queryKey: ['rndRawMaterialsLookupNames'] });
    queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseAllItemsDropdown'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!draft.rndCategoryCode) throw new Error('1A CATEGORY wajib dipilih');
      if (!draft.rndProductCategoryCode) throw new Error('1B PRODUCT CATEGORY wajib dipilih');
      if (!draft.name.trim()) throw new Error('1C PRODUCT NAME wajib diisi');

      const rel = draft.supportingSizes?.release;
      const fm = draft.supportingSizes?.foam;
      const hasSup =
        (rel && (rel.widthMm != null || rel.lengthMm != null)) ||
        (fm && (fm.widthMm != null || fm.lengthMm != null));

      const specs = draft.technicalSpecs || {};
      const cleanedSpecs: Record<string, any> = {};
      Object.entries(specs).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) cleanedSpecs[k] = v;
      });

      const payload: RawMaterialPayload = {
        ...draft,
        name: draft.name.trim(),
        itemCode: draft.itemCode?.trim() || null,
        partNo: draft.partNo?.trim() || draft.itemCode?.trim() || null,
        supplierPartNo: draft.supplierPartNo?.trim() || null,
        specificationNotes: draft.specificationNotes?.trim() || null,
        widthMm: draft.widthMm != null && String(draft.widthMm) !== '' ? Number(draft.widthMm) : null,
        lengthM: draft.lengthM != null && String(draft.lengthM) !== '' ? Number(draft.lengthM) : null,
        thicknessMic: draft.thicknessMic != null && String(draft.thicknessMic) !== '' ? Number(draft.thicknessMic) : null,
        supportingSizes: hasSup
          ? {
              release:
                rel && (rel.widthMm != null || rel.lengthMm != null)
                  ? {
                      widthMm: rel.widthMm != null && String(rel.widthMm) !== '' ? Number(rel.widthMm) : null,
                      lengthMm: rel.lengthMm != null && String(rel.lengthMm) !== '' ? Number(rel.lengthMm) : null,
                    }
                  : null,
              foam:
                fm && (fm.widthMm != null || fm.lengthMm != null)
                  ? {
                      widthMm: fm.widthMm != null && String(fm.widthMm) !== '' ? Number(fm.widthMm) : null,
                      lengthMm: fm.lengthMm != null && String(fm.lengthMm) !== '' ? Number(fm.lengthMm) : null,
                    }
                  : null,
            }
          : null,
        technicalSpecs: Object.keys(cleanedSpecs).length > 0 ? cleanedSpecs : null,
        minStock: Number(draft.minStock) || 0,
        purchasePrice: Number(draft.purchasePrice) || 0,
        shelfLifeDays: draft.shelfLifeDays != null && String(draft.shelfLifeDays) !== '' ? Number(draft.shelfLifeDays) : null,
        primarySupplierId: draft.primarySupplierId || null,
        tdsDocumentUrl: draft.tdsDocumentUrl || null,
        msdsDocumentUrl: draft.msdsDocumentUrl || null,
      };
      if (editingId) return updateRawMaterialApi(editingId, payload);
      return createRawMaterialApi(payload);
    },
    onSuccess: (saved) => {
      toast.success(
        editingId
          ? `Raw Material [${saved.itemCode}] diperbarui`
          : `Raw Material [${saved.itemCode}] berhasil didaftarkan & tersinkron ke Master Item`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRec(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menyimpan Raw Material')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteRawMaterialApi(id),
    onSuccess: () => {
      toast.success('Raw Material berhasil dinonaktifkan');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menghapus Raw Material')),
  });

  const handleUpload = async (field: 'tds' | 'msds', file: File | null) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const up = await uploadRndDocumentApi(field, file);
      if (field === 'tds') setDraft((p) => ({ ...p, tdsDocumentUrl: up.fileUrl }));
      else setDraft((p) => ({ ...p, msdsDocumentUrl: up.fileUrl }));
      toast.success(`Dokumen ${field.toUpperCase()} "${up.fileName}" berhasil diunggah`);
    } catch (err) {
      toast.error(extractRndErrorMessage(err, `Gagal mengunggah ${field.toUpperCase()}`));
    } finally {
      setUploadingField(null);
    }
  };

  const openModal = (r: RawMaterialRecord | null, readOnly: boolean) => {
    setActiveRec(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyRmDraft());
    } else {
      setEditingId(r.id);
      const ts = r.technicalSpecs || {};
      const ss = r.supportingSizes || {};
      setDraft({
        rndCategoryCode: r.rndCategoryCode || '01',
        rndProductCategoryCode: r.rndProductCategoryCode || '04',
        name: r.name,
        itemCode: r.itemCode,
        partNo: r.partNo || '',
        supplierPartNo: r.supplierPartNo || '',
        specificationNotes: r.specificationNotes || '',
        widthMm: r.widthMm ?? null,
        lengthM: r.lengthM ?? null,
        lengthUnit: r.lengthUnit || 'm',
        thicknessMic: r.thicknessMic ?? null,
        dimensionText: r.dimensionText || '',
        supportingSizes: {
          release: { widthMm: ss.release?.widthMm ?? null, lengthMm: ss.release?.lengthMm ?? null },
          foam: { widthMm: ss.foam?.widthMm ?? null, lengthMm: ss.foam?.lengthMm ?? null },
        },
        technicalSpecs: {
          backingCode: ts.backingCode || '',
          additionalBackingCode: ts.additionalBackingCode || '',
          adhesiveCode: ts.adhesiveCode || '',
          tapeColorCode: ts.tapeColorCode || '',
          tapeApplicationCode: ts.tapeApplicationCode || '',
          tempApplicationCode: ts.tempApplicationCode || '',
          tempResistanceCode: ts.tempResistanceCode || '',
          thickness: ts.thickness || '',
          adhesiveStrength: ts.adhesiveStrength || '',
          tensile: ts.tensile || '',
          elongation: ts.elongation || '',
          formulationNotes: ts.formulationNotes || '',
        },
        itemCategory: (['RAW_MATERIAL', 'SUPPORTING_MATERIAL', 'WIP', 'SPARE_PART'].includes(r.category)
          ? r.category
          : 'RAW_MATERIAL') as RawMaterialPayload['itemCategory'],
        unit: r.unit || 'ROLL',
        brand: r.brand || '',
        coreType: r.coreType || '',
        color: r.color || '',
        minStock: r.minStock ?? 0,
        purchasePrice: r.purchasePrice ?? 0,
        currency: r.currency || 'IDR',
        shelfLifeDays: r.shelfLifeDays ?? null,
        defaultRack: r.defaultRack || '',
        primarySupplierId: r.primarySupplierId || '',
        rndStatus: (r.rndStatus as RnDMaterialStatus) || 'APPROVED',
        tdsDocumentUrl: r.tdsDocumentUrl || '',
        msdsDocumentUrl: r.msdsDocumentUrl || '',
      });
    }
    setFormOpen(true);
  };

  const openQuickTax = (group: RnDTaxonomyGroup, targetField: string) => {
    setQuickTaxGroup(group);
    setQuickTaxTargetField(targetField);
  };

  const updateSpec = (key: string, val: string) => {
    setDraft((p) => ({
      ...p,
      technicalSpecs: { ...(p.technicalSpecs || {}), [key]: val },
    }));
  };

  const excelColumns: ExcelColumn<RawMaterialRecord>[] = [
    { key: 'rndCategoryCode', header: '1A Category', getValue: (r) => r.rndCategoryCode ? `[${r.rndCategoryCode}] ${r.rndCategoryName || ''}`.trim() : '-' },
    { key: 'rndProductCategoryCode', header: '1B Product Category', minWidth: 'min-w-[160px]', getValue: (r) => r.rndProductCategoryCode ? `[${r.rndProductCategoryCode}] ${r.rndProductCategoryName || ''}`.trim() : '-' },
    { key: 'name', header: '1C Product Name', minWidth: 'min-w-[190px]', getValue: (r) => r.name },
    { key: 'itemCode', header: '1D Product No', mono: true, getValue: (r) => r.itemCode },
    { key: 'specificationNotes', header: '1E Description', minWidth: 'min-w-[180px]', getValue: (r) => r.specificationNotes || '-' },
    { key: 'dimensionText', header: '1F Size RM', mono: true, getValue: (r) => r.dimensionText || (r.widthMm != null ? `${r.widthMm}mm × ${r.lengthM ?? '-'}${r.lengthUnit}` : '-') },
    { key: 'backing', header: '1G Backing', getValue: (r) => r.technicalSpecs?.backingLabel || r.technicalSpecs?.backingCode || '-' },
    { key: 'adhesive', header: '1G Adhesive', getValue: (r) => r.technicalSpecs?.adhesiveLabel || r.technicalSpecs?.adhesiveCode || '-' },
    { key: 'color', header: '1G Tape Color', getValue: (r) => r.technicalSpecs?.tapeColorLabel || r.color || '-' },
    { key: 'thickness', header: '1G Thickness', mono: true, getValue: (r) => r.technicalSpecs?.thickness || (r.thicknessMic ? `${r.thicknessMic} mic` : '-') },
    { key: 'adhesion', header: '1G Adhesion', mono: true, getValue: (r) => r.technicalSpecs?.adhesiveStrength || '-' },
    { key: 'derivedFgCount', header: 'Turunan FG', align: 'center', mono: true, getValue: (r) => r.derivedFgCount },
    { key: 'rndStatus', header: 'Status', align: 'center', getValue: (r) => r.rndStatus },
  ];

  const categories1A = tax?.groups?.CATEGORY || [];
  const prodCategories1B = tax?.groups?.PRODUCT_CATEGORY || [];

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-950 flex items-center gap-2">
        <Layers className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          <strong>2.4 Modul Raw Material (<code>01 RAW MATERIAL</code> — 1:1 <code>R&amp;D - Catagory Product.xlsx</code>):</strong> Input terstruktur <strong>1A Category → 1B Product Category → 1C Product Name → 1D Product No → 1E Description → 1F Size RM &amp; Supporting (Release/Foam) → 1G 11 Parameter Spesifikasi + TDS/MSDS</strong>. Data otomatis terintegrasi ke Master Item (2.3) &amp; menjadi induk Finish Product (2.5).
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
              placeholder="Cari 1C nama, 1D product no, 1E deskripsi..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua 1A Category</option>
            {categories1A.map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
          </select>
          <select value={prodCatFilter} onChange={(e) => { setProdCatFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white max-w-[200px]">
            <option value="ALL">Semua 1B Product Category</option>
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
            onExport={() => exportExcelCsv('rnd-raw-materials-2.4', excelColumns, rows)}
            exportDisabled={rows.length === 0}
          />
          {canMutate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Raw Material (2.4)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Raw Material R&D (2.4 / 01 RAW MATERIAL) — Tabel Excel"
          columns={excelColumns}
          rows={rows}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada data Raw Material R&D."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'RM',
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
                  <th className="p-3 border-r border-slate-200">1D Product No &amp; 1C Name</th>
                  <th className="p-3 border-r border-slate-200">1A Category &amp; 1B Prod Cat</th>
                  <th className="p-3 border-r border-slate-200">1F Size RM &amp; Supporting</th>
                  <th className="p-3 border-r border-slate-200">1G Spesifikasi Teknis</th>
                  <th className="p-3 border-r border-slate-200 text-center">Status &amp; FG</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Raw Material...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada Raw Material pada filter ini.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-teal-700">{r.itemCode}</div>
                        <div className="font-bold text-slate-900">{r.name}</div>
                        {r.specificationNotes && <div className="text-[11px] text-slate-500 line-clamp-1">{r.specificationNotes}</div>}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-800">
                          {r.rndCategoryCode ? `[${r.rndCategoryCode}] ${r.rndCategoryName || ''}` : '-'}
                        </div>
                        <div className="text-[11px] text-teal-700 font-medium">
                          {r.rndProductCategoryCode ? `[${r.rndProductCategoryCode}] ${r.rndProductCategoryName || ''}` : '-'}
                        </div>
                      </td>
                      <td className="p-3 border-r border-slate-200 font-mono text-[11px]">
                        <div className="font-bold text-slate-900">
                          {r.dimensionText || (r.widthMm != null ? `${r.widthMm}mm × ${r.lengthM ?? '-'}${r.lengthUnit}` : '-')}
                        </div>
                        {r.supportingSizes?.release && (
                          <div className="text-[10px] text-slate-500">
                            Release: {r.supportingSizes.release.widthMm ?? '-'}×{r.supportingSizes.release.lengthMm ?? '-'}mm
                          </div>
                        )}
                        {r.supportingSizes?.foam && (
                          <div className="text-[10px] text-slate-500">
                            Foam: {r.supportingSizes.foam.widthMm ?? '-'}×{r.supportingSizes.foam.lengthMm ?? '-'}mm
                          </div>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200 text-[11px]">
                        <div>
                          <strong>Backing:</strong> {r.technicalSpecs?.backingLabel || r.technicalSpecs?.backingCode || '-'} •{' '}
                          <strong>Adhesive:</strong> {r.technicalSpecs?.adhesiveLabel || r.technicalSpecs?.adhesiveCode || '-'}
                        </div>
                        <div className="text-slate-500">
                          Color: {r.technicalSpecs?.tapeColorLabel || r.color || '-'} | Thk: {r.technicalSpecs?.thickness || '-'} | Adh: {r.technicalSpecs?.adhesiveStrength || '-'}
                        </div>
                        {(r.tdsDocumentUrl || r.msdsDocumentUrl) && (
                          <div className="flex gap-2 mt-1">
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
                      <td className="p-3 border-r border-slate-200 text-center space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${statusBadge(r.rndStatus)}`}>
                          {r.rndStatus}
                        </span>
                        <div className="text-[10px] font-mono text-slate-500">{r.derivedFgCount} FG</div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail Spec Sheet" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => printRawMaterialApi(r.id).catch((e) => toast.error(extractRndErrorMessage(e)))} title="Cetak Spec Sheet Raw Material (2.4)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canMutate && (
                            <button type="button" onClick={() => openModal(r, false)} title="Edit Raw Material" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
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
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} RM)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* HRD PaperFormModal: 1:1 01 RAW MATERIAL (1A..1G) from R&D - Catagory Product.xlsx */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }}
        toolbarTitle={
          viewOnly
            ? `RAW MATERIAL SPEC SHEET — ${activeRec?.itemCode || ''} (2.4)`
            : editingId
            ? `EDIT RAW MATERIAL — ${activeRec?.itemCode || ''} (2.4)`
            : 'PENDAFTARAN RAW MATERIAL BARU — 01 RAW MATERIAL (1A s/d 1G)'
        }
        onPrint={
          activeRec
            ? () => printRawMaterialApi(activeRec.id).catch((e) => toast.error(extractRndErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[1020px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); if (!viewOnly) saveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="01 RAW MATERIAL — FORMULIR SPESIFIKASI BAHAN BAKU (MODUL 2.4)"
            subtitle={`1:1 R&D - Catagory Product.xlsx (1A s/d 1G) • ${activeRec?.itemCode || draft.itemCode || 'AUTO PRODUCT NO'}`}
          />

          {/* 1A s/d 1F — Exact Table Matching R&D - Catagory Product.xlsx Sheet Portal */}
          <div className="border border-black text-xs divide-y divide-black">
            {/* 1A CATEGORY */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-amber-100 text-center">1A</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-amber-50">CATEGORY *</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <select
                  required
                  disabled={viewOnly}
                  value={draft.rndCategoryCode}
                  onChange={(e) => setDraft({ ...draft, rndCategoryCode: e.target.value })}
                  className="flex-1 px-2 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih 1A Category (Sheet Database) --</option>
                  {categories1A.map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
                </select>
                {!viewOnly && (
                  <button type="button" onClick={() => openQuickTax('CATEGORY', 'rndCategoryCode')} className="px-2.5 py-1 rounded border border-black bg-amber-100 hover:bg-amber-200 font-bold text-[11px] cursor-pointer shrink-0">
                    + add/new
                  </button>
                )}
              </div>
            </div>

            {/* 1B PRODUCT CATEGORY */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-amber-100 text-center">1B</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-amber-50">PRODUCT CATEGORY *</div>
              <div className="col-span-8 p-1 flex gap-1.5">
                <select
                  required
                  disabled={viewOnly}
                  value={draft.rndProductCategoryCode}
                  onChange={(e) => setDraft({ ...draft, rndProductCategoryCode: e.target.value })}
                  className="flex-1 px-2 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih 1B Product Category (68 opsi Database) --</option>
                  {prodCategories1B.map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
                </select>
                {!viewOnly && (
                  <button type="button" onClick={() => openQuickTax('PRODUCT_CATEGORY', 'rndProductCategoryCode')} className="px-2.5 py-1 rounded border border-black bg-amber-100 hover:bg-amber-200 font-bold text-[11px] cursor-pointer shrink-0">
                    + add/new
                  </button>
                )}
              </div>
            </div>

            {/* 1C PRODUCT NAME */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-amber-100 text-center">1C</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-amber-50">PRODUCT NAME *</div>
              <div className="col-span-8 p-1">
                <input
                  type="text"
                  required
                  list="rnd-existing-rm-names"
                  disabled={viewOnly}
                  placeholder="Pilih yang sudah ada atau ketik baru (add/new)..."
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full px-2 py-1 font-bold border border-slate-300 disabled:bg-slate-100"
                />
                <datalist id="rnd-existing-rm-names">
                  {Array.from(new Set(existingRmNames.map((x) => x.name))).map((nm) => (
                    <option key={nm} value={nm} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* 1D PRODUCT NO */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-amber-100 text-center">1D</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-amber-50">PRODUCT NO</div>
              <div className="col-span-8 p-1 grid grid-cols-2 gap-1.5">
                <input type="text" disabled={viewOnly} placeholder="Kode Product No (auto-generate jika kosong)" value={draft.itemCode || ''} onChange={(e) => setDraft({ ...draft, itemCode: e.target.value })} className="px-2 py-1 font-mono font-bold border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Part# Supplier (opsional)" value={draft.supplierPartNo || ''} onChange={(e) => setDraft({ ...draft, supplierPartNo: e.target.value })} className="px-2 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            {/* 1E DESCRIPTION */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-amber-100 text-center">1E</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-amber-50">DESCRIPTION</div>
              <div className="col-span-8 p-1">
                <textarea rows={2} disabled={viewOnly} placeholder="Deskripsi material / aplikasi / catatan teknis..." value={draft.specificationNotes || ''} onChange={(e) => setDraft({ ...draft, specificationNotes: e.target.value })} className="w-full px-2 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            {/* 1F SIZE Raw Material + Size Supporting (Release & Foam) */}
            <div className="grid grid-cols-12">
              <div className="col-span-1 border-r border-black px-2 py-1.5 font-black bg-amber-100 text-center">1F</div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-amber-50">SIZE Raw Material</div>
              <div className="col-span-8 p-1.5 space-y-2">
                <div className="grid grid-cols-12 gap-1.5 items-center">
                  <span className="col-span-3 font-bold text-slate-700">Size RM:</span>
                  <div className="col-span-3">
                    <input type="number" step="any" min={0} disabled={viewOnly} placeholder="Width (mm)" value={draft.widthMm ?? ''} onChange={(e) => setDraft({ ...draft, widthMm: e.target.value === '' ? null : Number(e.target.value) })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                  </div>
                  <div className="col-span-3">
                    <input type="number" step="any" min={0} disabled={viewOnly} placeholder="Length" value={draft.lengthM ?? ''} onChange={(e) => setDraft({ ...draft, lengthM: e.target.value === '' ? null : Number(e.target.value) })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                  </div>
                  <div className="col-span-3">
                    <select disabled={viewOnly} value={draft.lengthUnit || 'm'} onChange={(e) => setDraft({ ...draft, lengthUnit: e.target.value as LengthUnit })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-mono font-bold disabled:bg-slate-100">
                      <option value="mm">mm</option>
                      <option value="m">m</option>
                      <option value="yd">yd</option>
                    </select>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-700">Size Supporting :</div>
                  <div className="grid grid-cols-12 gap-1.5 items-center">
                    <span className="col-span-4 font-semibold text-slate-700 pl-2">&gt; Release :</span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={viewOnly}
                      placeholder="Width (mm)"
                      value={draft.supportingSizes?.release?.widthMm ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          supportingSizes: {
                            ...draft.supportingSizes,
                            release: {
                              ...(draft.supportingSizes?.release || {}),
                              widthMm: e.target.value === '' ? null : Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="col-span-4 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100"
                    />
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={viewOnly}
                      placeholder="Length (mm)"
                      value={draft.supportingSizes?.release?.lengthMm ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          supportingSizes: {
                            ...draft.supportingSizes,
                            release: {
                              ...(draft.supportingSizes?.release || {}),
                              lengthMm: e.target.value === '' ? null : Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="col-span-4 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-12 gap-1.5 items-center">
                    <span className="col-span-4 font-semibold text-slate-700 pl-2">&gt; Foam :</span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={viewOnly}
                      placeholder="Width (mm)"
                      value={draft.supportingSizes?.foam?.widthMm ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          supportingSizes: {
                            ...draft.supportingSizes,
                            foam: {
                              ...(draft.supportingSizes?.foam || {}),
                              widthMm: e.target.value === '' ? null : Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="col-span-4 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100"
                    />
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={viewOnly}
                      placeholder="Length (mm)"
                      value={draft.supportingSizes?.foam?.lengthMm ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          supportingSizes: {
                            ...draft.supportingSizes,
                            foam: {
                              ...(draft.supportingSizes?.foam || {}),
                              lengthMm: e.target.value === '' ? null : Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="col-span-4 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 1G SPESIFICATION Product (All 11 parameters 1:1 from Sheet Database) */}
          <div className="border border-black text-xs">
            <div className="bg-amber-100 border-b border-black px-2 py-1.5 font-black uppercase tracking-wider">
              1G. SPESIFICATION Product (11 Parameter — Sheet Database)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-black">
              {/* Left: 7 Taxonomy Dropdowns */}
              <div className="divide-y divide-black/40">
                {(
                  [
                    { label: 'BACKING', field: 'backingCode', group: 'BACKING' as RnDTaxonomyGroup },
                    { label: 'ADDITIONAL BACKING', field: 'additionalBackingCode', group: 'ADDITIONAL_BACKING' as RnDTaxonomyGroup },
                    { label: 'ADHESIVE', field: 'adhesiveCode', group: 'ADHESIVE' as RnDTaxonomyGroup },
                    { label: 'TAPE COLOR', field: 'tapeColorCode', group: 'TAPE_COLOR' as RnDTaxonomyGroup },
                    { label: 'TAPE APPLICATION', field: 'tapeApplicationCode', group: 'TAPE_APPLICATION' as RnDTaxonomyGroup },
                    { label: 'TEMPERATURE APPLICATION', field: 'tempApplicationCode', group: 'TEMPERATURE_APPLICATION' as RnDTaxonomyGroup },
                    { label: 'TEMPERATURE RESISTANCE', field: 'tempResistanceCode', group: 'TEMPERATURE_RESISTANCE' as RnDTaxonomyGroup },
                  ]
                ).map((spec) => (
                  <div key={spec.field} className="grid grid-cols-12 items-center">
                    <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black/40 text-[11px]">{spec.label}</div>
                    <div className="col-span-7 p-1 flex gap-1">
                      <select
                        disabled={viewOnly}
                        value={(draft.technicalSpecs as any)?.[spec.field] || ''}
                        onChange={(e) => updateSpec(spec.field, e.target.value)}
                        className="flex-1 px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100 text-[11px]"
                      >
                        <option value="">-- Pilih --</option>
                        {(tax?.groups?.[spec.group] || []).map((o) => (
                          <option key={o.code} value={o.code}>[{o.code}] {o.name}</option>
                        ))}
                      </select>
                      {!viewOnly && (
                        <button type="button" onClick={() => openQuickTax(spec.group, `spec:${spec.field}`)} title={`Tambah ${spec.label}`} className="px-1.5 py-0.5 rounded border border-slate-400 bg-slate-100 hover:bg-slate-200 font-bold text-[10px] cursor-pointer">+</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Right: 4 Numeric/Text Lab Specs + Formulation + TDS/MSDS */}
              <div className="divide-y divide-black/40">
                <div className="grid grid-cols-12 items-center">
                  <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black/40">Thickness</div>
                  <div className="col-span-7 p-1">
                    <input type="text" disabled={viewOnly} placeholder="Mis. 50 mic / 0.05 mm" value={draft.technicalSpecs?.thickness || ''} onChange={(e) => updateSpec('thickness', e.target.value)} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center">
                  <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black/40">Adhesive strength</div>
                  <div className="col-span-7 p-1">
                    <input type="text" disabled={viewOnly} placeholder="Mis. 12 N/25mm" value={draft.technicalSpecs?.adhesiveStrength || ''} onChange={(e) => updateSpec('adhesiveStrength', e.target.value)} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center">
                  <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black/40">Tensile</div>
                  <div className="col-span-7 p-1">
                    <input type="text" disabled={viewOnly} placeholder="Mis. 85 N/25mm" value={draft.technicalSpecs?.tensile || ''} onChange={(e) => updateSpec('tensile', e.target.value)} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center">
                  <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black/40">Elongation</div>
                  <div className="col-span-7 p-1">
                    <input type="text" disabled={viewOnly} placeholder="Mis. 120 %" value={draft.technicalSpecs?.elongation || ''} onChange={(e) => updateSpec('elongation', e.target.value)} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-start">
                  <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black/40">Formulasi / Catatan</div>
                  <div className="col-span-7 p-1">
                    <textarea rows={2} disabled={viewOnly} placeholder="Catatan formulasi & komposisi..." value={draft.technicalSpecs?.formulationNotes || ''} onChange={(e) => updateSpec('formulationNotes', e.target.value)} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                  </div>
                </div>
                {/* TDS & MSDS Uploads */}
                <div className="p-2 space-y-1.5 bg-slate-50/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold w-12">TDS:</span>
                    {!viewOnly && (
                      <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-indigo-500 bg-indigo-50 text-indigo-800 font-bold cursor-pointer">
                        {uploadingField === 'tds' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        <span>Upload TDS</span>
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={(e) => handleUpload('tds', e.target.files?.[0] || null)} />
                      </label>
                    )}
                    {draft.tdsDocumentUrl ? (
                      <a href={resolveRndFileUrl(draft.tdsDocumentUrl)} target="_blank" rel="noreferrer" className="text-emerald-700 font-bold inline-flex items-center gap-1 hover:underline">
                        <FileCheck2 className="w-3 h-3" /> Lihat TDS <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : <span className="text-slate-400 italic">Belum ada</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold w-12">MSDS:</span>
                    {!viewOnly && (
                      <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500 bg-rose-50 text-rose-800 font-bold cursor-pointer">
                        {uploadingField === 'msds' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        <span>Upload MSDS</span>
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={(e) => handleUpload('msds', e.target.files?.[0] || null)} />
                      </label>
                    )}
                    {draft.msdsDocumentUrl ? (
                      <a href={resolveRndFileUrl(draft.msdsDocumentUrl)} target="_blank" rel="noreferrer" className="text-emerald-700 font-bold inline-flex items-center gap-1 hover:underline">
                        <FileCheck2 className="w-3 h-3" /> Lihat MSDS <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : <span className="text-slate-400 italic">Belum ada</span>}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Warehouse & Purchasing Master Integration Bar */}
          <div className="border border-slate-400 rounded bg-slate-50/70 p-2 text-xs">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
              Atribut Integrasi Master Item (2.3 Warehouse &amp; 3.1 Purchasing)
            </div>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-600">Satuan (Unit)</label>
                <input type="text" disabled={viewOnly} value={draft.unit || 'ROLL'} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600">Brand</label>
                <input type="text" disabled={viewOnly} value={draft.brand || ''} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600">Core</label>
                <input type="text" disabled={viewOnly} value={draft.coreType || ''} onChange={(e) => setDraft({ ...draft, coreType: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600">Default Rak</label>
                <input type="text" disabled={viewOnly} value={draft.defaultRack || ''} onChange={(e) => setDraft({ ...draft, defaultRack: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 bg-white disabled:bg-slate-100" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600">Primary Supplier</label>
                <select disabled={viewOnly} value={draft.primarySupplierId || ''} onChange={(e) => setDraft({ ...draft, primarySupplierId: e.target.value })} className="w-full px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">-- Opsional --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600">Status R&amp;D</label>
                <select disabled={viewOnly} value={draft.rndStatus || 'APPROVED'} onChange={(e) => setDraft({ ...draft, rndStatus: e.target.value as RnDMaterialStatus })} className="w-full px-1 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  <option value="APPROVED">APPROVED</option>
                  <option value="REVIEW">REVIEW</option>
                  <option value="DRAFT">DRAFT</option>
                </select>
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-RND-204 (01 RAW MATERIAL)" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <button type="submit" disabled={saveMut.isPending || Boolean(uploadingField)} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Perubahan RM' : 'Simpan Raw Material'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      {/* Quick "+ add/new" Taxonomy Modal */}
      {quickTaxGroup && (
        <QuickAddTaxonomyModal
          open={Boolean(quickTaxGroup)}
          groupType={quickTaxGroup}
          onClose={() => setQuickTaxGroup(null)}
          onCreated={(created) => {
            if (quickTaxTargetField === 'rndCategoryCode') {
              setDraft((p) => ({ ...p, rndCategoryCode: created.code }));
            } else if (quickTaxTargetField === 'rndProductCategoryCode') {
              setDraft((p) => ({ ...p, rndProductCategoryCode: created.code }));
            } else if (quickTaxTargetField.startsWith('spec:')) {
              const f = quickTaxTargetField.replace('spec:', '');
              updateSpec(f, created.code);
            }
          }}
        />
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Raw Material"
        message={`Yakin ingin menonaktifkan Raw Material [${deleteTarget?.itemCode || ''}] ${deleteTarget?.name || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
