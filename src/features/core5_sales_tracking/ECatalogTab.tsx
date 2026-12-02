import React, { useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  ExternalLink,
  Pencil,
  Trash2,
  Save,
  X,
  BookOpen,
  FileText,
  Megaphone,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listECatalogApi,
  createECatalogApi,
  updateECatalogApi,
  deleteECatalogApi,
  uploadSalesDocumentApi,
  resolveSalesFileUrl,
  listSalesDropdownItemsApi,
  extractSalesErrorMessage,
  ECatalogCategory,
  ECatalogPayload,
  ECatalogRecord,
  SalesDocType,
} from '../../services/salesService';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import {
  EXCEL_CELL,
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

const CATEGORY_GROUPS = [
  { id: 'ALL', label: 'Semua Materi', icon: BookOpen },
  { id: 'PROMOTIONAL_PROFILE', label: 'Promosi & Profil Perusahaan', icon: FileText },
  { id: 'PRODUCT_KNOWLEDGE', label: 'Product Knowledge', icon: BookOpen },
  { id: 'COMMERCIAL_NOTICE', label: 'Surat Kenaikan Harga / Info Stok', icon: Megaphone },
];

const CATEGORIES: Array<{ value: ECatalogCategory; label: string; group: string; docType: SalesDocType }> = [
  { value: 'INTRODUCTION_LETTER', label: 'Surat Perkenalan', group: 'PROMOTIONAL_PROFILE', docType: 'introduction_letter' },
  { value: 'BROCHURE', label: 'Brosur Produk', group: 'PROMOTIONAL_PROFILE', docType: 'brochure' },
  { value: 'COMPANY_PROFILE', label: 'Company Profile', group: 'PROMOTIONAL_PROFILE', docType: 'company_profile' },
  { value: 'PRODUCT_KNOWLEDGE', label: 'Product Knowledge / TDS', group: 'PRODUCT_KNOWLEDGE', docType: 'product_knowledge' },
  { value: 'PRICE_INCREASE_LETTER', label: 'Surat Kenaikan Harga', group: 'COMMERCIAL_NOTICE', docType: 'price_increase_letter' },
  { value: 'STOCK_DELAY_INFO', label: 'Info Keterlambatan Stok', group: 'COMMERCIAL_NOTICE', docType: 'stock_delay_info' },
];

const emptyDraft = (): ECatalogPayload => ({
  title: '',
  category: 'BROCHURE',
  description: '',
  itemId: '',
  fileUrl: '',
  fileName: '',
  fileType: '',
  version: '1.0',
  effectiveDate: todayStr(),
  isPublished: true,
});

export const ECatalogTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canCreateEdit = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'RND';
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && (userDivision === 'SALES' || userDivision === 'RND'));

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string>('AUTO-CAT');
  const [draft, setDraft] = useState<ECatalogPayload>(emptyDraft);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ECatalogRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesECatalog', page, search, groupFilter, categoryFilter],
    queryFn: () =>
      listECatalogApi({
        page,
        limit: 20,
        search: search || undefined,
        categoryGroup: groupFilter,
        category: categoryFilter,
      }),
  });
  const materials = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: items = [] } = useQuery({
    queryKey: ['salesDropdownItems'],
    queryFn: listSalesDropdownItemsApi,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['salesECatalog'] });

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: ECatalogPayload = {
        ...draft,
        itemId: draft.itemId || null,
        effectiveDate: draft.effectiveDate || null,
      };
      if (editingId) return updateECatalogApi(editingId, payload);
      return createECatalogApi(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Materi E-Katalog diperbarui' : 'Materi baru ditambahkan ke E-Katalog');
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setDraft(emptyDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan materi E-Katalog')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteECatalogApi(id),
    onSuccess: () => {
      toast.success('Materi E-Katalog dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus materi')),
  });

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const catMeta = CATEGORIES.find((c) => c.value === draft.category);
    const docType: SalesDocType = catMeta?.docType || 'e_catalog';
    setUploading(true);
    try {
      const uploaded = await uploadSalesDocumentApi(docType, file);
      setDraft((prev) => ({
        ...prev,
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        fileType: uploaded.fileType,
      }));
      toast.success(`File ${uploaded.fileName} berhasil diunggah`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, 'Gagal mengunggah file materi'));
    } finally {
      setUploading(false);
    }
  };

  const openEdit = (m: ECatalogRecord) => {
    setEditingId(m.id);
    setEditingCode(m.materialCode);
    setDraft({
      title: m.title,
      category: m.category as ECatalogCategory,
      description: m.description || '',
      itemId: m.itemId || '',
      fileUrl: m.fileUrl || '',
      fileName: m.fileName || '',
      fileType: m.fileType || '',
      version: m.version,
      effectiveDate: m.effectiveDate || '',
      isPublished: m.isPublished,
    });
    setFormOpen(true);
  };

  const getCategoryLabel = (val: string) => CATEGORIES.find((c) => c.value === val)?.label || val;

  const excelColumns: ExcelColumn<ECatalogRecord>[] = [
    { key: 'materialCode', header: 'Kode Materi', mono: true, getValue: (m) => m.materialCode },
    { key: 'title', header: 'Judul Dokumen', minWidth: 'min-w-[220px]', getValue: (m) => m.title },
    { key: 'categoryGroup', header: 'Kelompok', getValue: (m) => m.categoryGroup },
    { key: 'category', header: 'Kategori', getValue: (m) => getCategoryLabel(m.category) },
    { key: 'version', header: 'Versi', align: 'center', mono: true, getValue: (m) => m.version },
    { key: 'effectiveDate', header: 'Tgl Efektif', mono: true, getValue: (m) => m.effectiveDate || '-' },
    { key: 'itemCode', header: 'Kode Produk', mono: true, getValue: (m) => m.itemCode || '-' },
    { key: 'fileName', header: 'Nama File', getValue: (m) => m.fileName || '-' },
    {
      key: 'isPublished',
      header: 'Status',
      align: 'center',
      getValue: (m) => (m.isPublished ? 'PUBLISHED' : 'DRAFT'),
      render: (m) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${m.isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
          {m.isPublished ? 'Published' : 'Draft'}
        </span>
      ),
    },
    { key: 'uploadedBy', header: 'Diunggah Oleh', getValue: (m) => m.uploadedBy || '-' },
    { key: 'description', header: 'Deskripsi', minWidth: 'min-w-[200px]', getValue: (m) => m.description || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (m) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {m.fileUrl && (
            <a href={resolveSalesFileUrl(m.fileUrl) || '#'} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600" title="Buka File">
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {canCreateEdit && (
            <button onClick={() => openEdit(m)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
          )}
          {canDelete && (
            <button onClick={() => setDeleteTarget(m)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
          )}
        </div>
      ),
    },
  ];

  // Full-page Excel Worksheet Form
  if (formOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => { setFormOpen(false); setEditingId(null); }}
        docTitle={editingId ? editingCode : 'AUTO-CAT'}
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{editingId ? 'EDIT MATERI' : 'BARU'}</span>}
        formCode="FORM E-KATALOG & MATERI DIGITAL (5.5)"
        sheetTitle={editingId ? `Edit Materi E-Katalog — ${draft.title}` : 'Tambah Materi Pemasaran Digital Baru'}
        modeHint="Worksheet Upload Materi E-Katalog"
        actions={
          <>
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => {
                if (!draft.title.trim()) return toast.error('Judul materi wajib diisi');
                saveMut.mutate();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {saveMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Materi</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Judul Dokumen / Materi *</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <input type="text" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Brosur Automotive Masking Tape 2026" className={`${EXCEL_CELL.input} font-bold`} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Kategori Materi *</td>
                <td className={EXCEL_CELL.value}>
                  <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as ECatalogCategory })} className={`${EXCEL_CELL.input} font-semibold`}>
                    {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </td>
                <td className={`${EXCEL_CELL.label} w-48`}>Versi &amp; Tgl Efektif</td>
                <td className={EXCEL_CELL.value}>
                  <div className="flex divide-x divide-slate-200">
                    <input type="text" value={draft.version || '1.0'} onChange={(e) => setDraft({ ...draft, version: e.target.value })} placeholder="1.0" className="w-24 px-3 py-2.5 text-sm font-mono focus:outline-none" />
                    <input type="date" value={draft.effectiveDate || ''} onChange={(e) => setDraft({ ...draft, effectiveDate: e.target.value })} className={EXCEL_CELL.input} />
                  </div>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Tautkan Produk</td>
                <td className={EXCEL_CELL.value}>
                  <select value={draft.itemId || ''} onChange={(e) => setDraft({ ...draft, itemId: e.target.value })} className={EXCEL_CELL.input}>
                    <option value="">-- Umum / Semua Produk --</option>
                    {items.map((it) => <option key={it.id} value={it.id}>[{it.code}] {it.name}</option>)}
                  </select>
                </td>
                <td className={EXCEL_CELL.label}>Upload File Lampiran</td>
                <td className="px-3 py-2 bg-white border border-slate-300">
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                      {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{draft.fileName || 'Pilih & Upload File'}</span>
                      <input type="file" className="hidden" onChange={handleUploadFile} />
                    </label>
                    {draft.fileUrl && (
                      <a href={resolveSalesFileUrl(draft.fileUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-600 text-xs font-bold underline">Buka File</a>
                    )}
                  </div>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Status Publikasi</td>
                <td className="px-3 py-2.5 bg-white border border-slate-300" colSpan={3}>
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={draft.isPublished !== false} onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })} />
                    <span>Publikasikan ke E-Katalog Aktif</span>
                  </label>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Deskripsi / Ringkasan</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <textarea rows={3} value={draft.description || ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={EXCEL_CELL.input} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      {/* Category Group Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap gap-2">
        {CATEGORY_GROUPS.map((g) => {
          const Icon = g.icon;
          const active = groupFilter === g.id;
          return (
            <button
              key={g.id}
              onClick={() => { setGroupFilter(g.id); setCategoryFilter('ALL'); setPage(1); }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                active ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{g.label}</span>
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Cari judul, kode materi..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300"
            />
          </div>
          <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Sub-Kategori</option>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('sales-e-catalog', excelColumns.filter((c) => c.key !== 'actions'), materials)}
            exportDisabled={materials.length === 0}
          />
          {canCreateEdit && (
            <button
              onClick={() => { setEditingId(null); setEditingCode('AUTO-CAT'); setDraft(emptyDraft()); setFormOpen(true); }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Unggah Materi Baru</span>
            </button>
          )}
        </div>
      </div>

      {/* Excel View vs Ringkas Cards */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Repositori E-Katalog Digital — Tabel Excel"
          columns={excelColumns}
          rows={materials}
          rowKey={(m) => m.id}
          isLoading={isLoading}
          emptyText="Belum ada materi E-Katalog untuk filter ini."
          onRowClick={canCreateEdit ? openEdit : undefined}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'materi',
            onPrev: () => setPage((p) => Math.max(1, p - 1)),
            onNext: () => setPage((p) => p + 1),
          }}
        />
      ) : isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Repositori E-Katalog...
        </div>
      ) : materials.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-400">
          Belum ada materi E-Katalog untuk filter ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {materials.map((m) => (
            <div key={m.id} className="bg-white rounded-xl border border-slate-300 p-4 shadow-2xs flex flex-col justify-between gap-3 hover:border-emerald-400 transition-colors">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">{m.materialCode} • v{m.version}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 ${m.isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                    {m.isPublished ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {m.isPublished ? 'Published' : 'Draft'}
                  </span>
                </div>
                <h4 className="text-sm font-black text-slate-900 leading-snug">{m.title}</h4>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-bold">{getCategoryLabel(m.category)}</span>
                  {m.itemCode && <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-mono">{m.itemCode}</span>}
                </div>
                {m.description && <p className="text-xs text-slate-600 line-clamp-3">{m.description}</p>}
                <div className="text-xs text-slate-400">Efektif: {m.effectiveDate || '-'} {m.uploadedBy ? `• oleh ${m.uploadedBy}` : ''}</div>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                {m.fileUrl ? (
                  <a href={resolveSalesFileUrl(m.fileUrl) || '#'} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center gap-1.5">
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka Lampiran {m.fileType ? `(${m.fileType.toUpperCase()})` : ''}</span>
                  </a>
                ) : (
                  <span className="text-xs text-slate-400 italic">Tanpa file lampiran</span>
                )}
                <div className="flex items-center gap-1">
                  {canCreateEdit && (
                    <button onClick={() => openEdit(m)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                  )}
                  {canDelete && (
                    <button onClick={() => setDeleteTarget(m)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Materi E-Katalog"
        message={`Yakin ingin menghapus materi "${deleteTarget?.title || ''}"?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
