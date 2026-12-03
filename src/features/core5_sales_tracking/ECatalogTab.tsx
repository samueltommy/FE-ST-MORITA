import React, { useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  ExternalLink,
  Pencil,
  Trash2,
  Save,
  BookOpen,
  FileText,
  Megaphone,
  Loader2,
  Eye,
  EyeOff,
  Youtube,
  BadgePercent,
  MessageSquareHeart,
  FileSpreadsheet,
  Building2,
  LayoutGrid,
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
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../core1_hrd/PaperFormSheet';
import { useRBAC } from '../../hooks/useRBAC';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];
const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4];

const CATEGORY_GROUPS = [
  { id: 'ALL', label: 'Semua Materi', icon: LayoutGrid },
  { id: 'PROMOTIONAL_PROFILE', label: 'Promosi & Profil', icon: FileText },
  { id: 'PRODUCT_KNOWLEDGE', label: 'Product Knowledge', icon: BookOpen },
  { id: 'DIGITAL_MEDIA', label: 'Digital Media (YouTube)', icon: Youtube },
  { id: 'COMMERCIAL_NOTICE', label: 'Surat Komersial', icon: Megaphone },
];

const CATEGORIES: Array<{
  value: ECatalogCategory;
  label: string;
  group: string;
  docType: SalesDocType;
  tileBg: string;
  icon: any;
}> = [
  { value: 'QUOTATION_TEMPLATE', label: 'Quotation', group: 'PROMOTIONAL_PROFILE', docType: 'quotation_template', tileBg: 'bg-amber-400 hover:bg-amber-500 text-white', icon: FileSpreadsheet },
  { value: 'PROMOTION', label: 'Promosi', group: 'PROMOTIONAL_PROFILE', docType: 'promotion', tileBg: 'bg-emerald-600 hover:bg-emerald-700 text-white', icon: BadgePercent },
  { value: 'INTRODUCTION_LETTER', label: 'Surat Perkenalan', group: 'PROMOTIONAL_PROFILE', docType: 'introduction_letter', tileBg: 'bg-rose-600 hover:bg-rose-700 text-white', icon: Megaphone },
  { value: 'GREETINGS', label: 'Greetings', group: 'PROMOTIONAL_PROFILE', docType: 'greetings', tileBg: 'bg-blue-600 hover:bg-blue-700 text-white', icon: MessageSquareHeart },
  { value: 'BROCHURE', label: 'Brochure', group: 'PROMOTIONAL_PROFILE', docType: 'brochure', tileBg: 'bg-orange-500 hover:bg-orange-600 text-white', icon: FileText },
  { value: 'PRODUCT_KNOWLEDGE', label: 'Product Knowledge', group: 'PRODUCT_KNOWLEDGE', docType: 'product_knowledge', tileBg: 'bg-slate-600 hover:bg-slate-700 text-white', icon: BookOpen },
  { value: 'YOUTUBE_CHANNEL', label: 'Youtube Channel', group: 'DIGITAL_MEDIA', docType: 'e_catalog', tileBg: 'bg-red-600 hover:bg-red-700 text-white', icon: Youtube },
  { value: 'COMPANY_PROFILE', label: 'Company Profile', group: 'PROMOTIONAL_PROFILE', docType: 'company_profile', tileBg: 'bg-indigo-600 hover:bg-indigo-700 text-white', icon: Building2 },
  { value: 'PRICE_INCREASE_LETTER', label: 'Surat Kenaikan Harga', group: 'COMMERCIAL_NOTICE', docType: 'price_increase_letter', tileBg: 'bg-pink-700 hover:bg-pink-800 text-white', icon: Megaphone },
  { value: 'STOCK_DELAY_INFO', label: 'Info Keterlambatan Stok', group: 'COMMERCIAL_NOTICE', docType: 'stock_delay_info', tileBg: 'bg-amber-700 hover:bg-amber-800 text-white', icon: Megaphone },
];

const emptyDraft = (): ECatalogPayload => ({
  title: '',
  category: 'BROCHURE',
  description: '',
  itemId: '',
  fileUrl: '',
  fileName: '',
  fileType: '',
  externalUrl: '',
  thumbnailUrl: '',
  year: currentYear,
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
  const [yearFilter, setYearFilter] = useState<number>(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string>('AUTO-CAT');
  const [draft, setDraft] = useState<ECatalogPayload>(emptyDraft);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ECatalogRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesECatalog', page, search, groupFilter, categoryFilter, yearFilter],
    queryFn: () =>
      listECatalogApi({
        page,
        limit: 20,
        search: search || undefined,
        categoryGroup: groupFilter,
        category: categoryFilter,
        year: yearFilter > 0 ? yearFilter : undefined,
      }),
  });
  const materials = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: items = [] } = useQuery({
    queryKey: ['salesDropdownItems'],
    queryFn: listSalesDropdownItemsApi,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesECatalog'] });
    queryClient.invalidateQueries({ queryKey: ['salesInbox'] });
    queryClient.invalidateQueries({ queryKey: ['salesDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: ECatalogPayload = {
        ...draft,
        itemId: draft.itemId || null,
        fileUrl: draft.fileUrl || null,
        externalUrl: draft.externalUrl?.trim() || null,
        thumbnailUrl: draft.thumbnailUrl?.trim() || null,
        year: draft.year ? Number(draft.year) : null,
        effectiveDate: draft.effectiveDate || null,
      };
      if (editingId) return updateECatalogApi(editingId, payload);
      return createECatalogApi(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Materi Marketing Digital diperbarui' : 'Materi baru ditambahkan ke Marketing Digital');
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
      toast.success('Materi Marketing Digital dihapus');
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
      externalUrl: m.externalUrl || '',
      thumbnailUrl: m.thumbnailUrl || '',
      year: m.year || currentYear,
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
    { key: 'year', header: 'Tahun', align: 'center', mono: true, getValue: (m) => m.year || '-' },
    { key: 'categoryGroup', header: 'Kelompok', getValue: (m) => m.categoryGroup },
    { key: 'category', header: 'Kategori', getValue: (m) => getCategoryLabel(m.category) },
    { key: 'version', header: 'Versi', align: 'center', mono: true, getValue: (m) => m.version },
    { key: 'effectiveDate', header: 'Tgl Efektif', mono: true, getValue: (m) => m.effectiveDate || '-' },
    { key: 'itemCode', header: 'Kode Produk', mono: true, getValue: (m) => m.itemCode || '-' },
    { key: 'fileName', header: 'Nama File', getValue: (m) => m.fileName || '-' },
    { key: 'externalUrl', header: 'External / YouTube URL', minWidth: 'min-w-[180px]', getValue: (m) => m.externalUrl || '-' },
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
          {(m.fileUrl || m.externalUrl) && (
            <a href={resolveSalesFileUrl(m.fileUrl) || m.externalUrl || '#'} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600" title="Buka File / Link">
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

  return (
    <div className="space-y-4">
      {/* Marketing Digital Category Launcher Tiles (sesuai Marketing Digital.jpg + Tahun Dropdown) */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-4 py-2.5 bg-emerald-100/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-black text-emerald-950 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-700" />
            <span>Marketing Digital &amp; E-Katalog</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-emerald-900">Tahun:</span>
            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs font-mono font-bold rounded-lg border border-emerald-400 bg-white text-slate-900"
            >
              <option value={0}>Semua Tahun</option>
              {YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {CATEGORIES.slice(0, 7).map((cat) => {
            const Icon = cat.icon;
            const active = categoryFilter === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => {
                  setGroupFilter('ALL');
                  setCategoryFilter(active ? 'ALL' : cat.value);
                  setPage(1);
                }}
                className={`relative overflow-hidden rounded-xl p-3.5 text-left transition-all cursor-pointer shadow-xs ${cat.tileBg} ${
                  active ? 'ring-3 ring-slate-900 scale-[1.01]' : 'opacity-95'
                }`}
              >
                <div className="text-xs sm:text-sm font-extrabold tracking-wide relative z-10">{cat.label}</div>
                <div className="text-[10px] opacity-85 mt-0.5 relative z-10">
                  {active ? 'Filter Aktif (klik untuk reset)' : 'Klik untuk filter kategori'}
                </div>
                <Icon className="w-11 h-11 absolute -right-1.5 -bottom-1.5 opacity-20" />
              </button>
            );
          })}
        </div>

        {/* Category Group Tabs */}
        <div className="px-3 pb-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
          {CATEGORY_GROUPS.map((g) => {
            const Icon = g.icon;
            const active = groupFilter === g.id && categoryFilter === 'ALL';
            return (
              <button
                key={g.id}
                onClick={() => { setGroupFilter(g.id); setCategoryFilter('ALL'); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  active ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{g.label}</span>
              </button>
            );
          })}
        </div>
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
              onClick={() => {
                setEditingId(null);
                setEditingCode('AUTO-CAT');
                setDraft({
                  ...emptyDraft(),
                  category: categoryFilter !== 'ALL' ? (categoryFilter as ECatalogCategory) : 'BROCHURE',
                  year: yearFilter > 0 ? yearFilter : currentYear,
                });
                setFormOpen(true);
              }}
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
          title="Repositori Marketing Digital / E-Katalog — Tabel Excel"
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
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Repositori Marketing Digital...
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
                {m.thumbnailUrl && (
                  <img
                    src={resolveSalesFileUrl(m.thumbnailUrl) || m.thumbnailUrl}
                    alt={m.title}
                    className="w-full h-32 object-cover rounded-lg border border-slate-200"
                  />
                )}
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                    {m.materialCode} • v{m.version} {m.year ? `• ${m.year}` : ''}
                  </span>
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
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {m.fileUrl && (
                    <a href={resolveSalesFileUrl(m.fileUrl) || '#'} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center gap-1">
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>File {m.fileType ? `(${m.fileType.toUpperCase()})` : ''}</span>
                    </a>
                  )}
                  {m.externalUrl && (
                    <a href={m.externalUrl} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1">
                      <Youtube className="w-3.5 h-3.5" />
                      <span>Buka Link</span>
                    </a>
                  )}
                  {!m.fileUrl && !m.externalUrl && (
                    <span className="text-xs text-slate-400 italic">Tanpa file / link</span>
                  )}
                </div>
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

      {/* Official HRD PaperFormModal for Marketing Digital / E-Catalog (RM-SLS-505) */}
      <PaperFormModal
        open={formOpen}
        toolbarTitle={
          editingId
            ? `EDIT MATERI MARKETING DIGITAL — ${editingCode} (RM-SLS-505)`
            : 'FORM UNGGAH MATERI MARKETING DIGITAL & E-KATALOG (RM-SLS-505)'
        }
        onClose={() => { setFormOpen(false); setEditingId(null); }}
        maxWidthClass="max-w-[820px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.title.trim()) {
              toast.error('Judul materi wajib diisi');
              return;
            }
            saveMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader title="PUBLIKASI MATERI MARKETING DIGITAL / E-KATALOG" subtitle="MODUL 5.5 — REPOSITORI MATERI PEMASARAN" />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">JUDUL MATERI *</div>
              <div className="col-span-9 p-1">
                <input type="text" required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Brosur Automotive Masking Tape / Video Youtube Product Demo" className="w-full px-1.5 py-1 font-bold border border-slate-300 focus:outline-none focus:border-black" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">KATEGORI *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as ECatalogCategory })} className="w-full px-1.5 py-1 font-semibold border border-slate-300 bg-white">
                  {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">TAHUN</div>
              <div className="col-span-3 p-1">
                <input type="number" min={2020} max={2100} value={draft.year || currentYear} onChange={(e) => setDraft({ ...draft, year: Number(e.target.value) || currentYear })} className="w-full px-1.5 py-1 font-mono font-bold border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">VERSI &amp; TGL EFEKTIF</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="text" value={draft.version || '1.0'} onChange={(e) => setDraft({ ...draft, version: e.target.value })} placeholder="1.0" className="w-20 px-1.5 py-1 font-mono border border-slate-300" />
                <input type="date" value={draft.effectiveDate || ''} onChange={(e) => setDraft({ ...draft, effectiveDate: e.target.value })} className="flex-1 px-1.5 py-1 font-mono border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">PRODUK</div>
              <div className="col-span-3 p-1">
                <select value={draft.itemId || ''} onChange={(e) => setDraft({ ...draft, itemId: e.target.value })} className="w-full px-1 py-1 border border-slate-300 bg-white">
                  <option value="">-- Umum --</option>
                  {items.map((it) => <option key={it.id} value={it.id}>[{it.code}] {it.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">UPLOAD FILE LAMPIRAN</div>
              <div className="col-span-9 p-1.5 flex items-center gap-2 flex-wrap">
                <label className="px-2.5 py-1 border border-black bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{draft.fileName || 'Pilih & Upload File (PDF/Doc/Img)'}</span>
                  <input type="file" className="hidden" onChange={handleUploadFile} />
                </label>
                {draft.fileUrl && (
                  <a href={resolveSalesFileUrl(draft.fileUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-700 font-bold underline">Buka File</a>
                )}
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">URL EKSTERNAL / YOUTUBE</div>
              <div className="col-span-9 p-1">
                <input type="url" value={draft.externalUrl || ''} onChange={(e) => setDraft({ ...draft, externalUrl: e.target.value })} placeholder="https://www.youtube.com/watch?v=... atau tautan eksternal" className="w-full px-1.5 py-1 border border-slate-300 focus:outline-none focus:border-black" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">THUMBNAIL URL (OPSIONAL)</div>
              <div className="col-span-9 p-1">
                <input type="text" value={draft.thumbnailUrl || ''} onChange={(e) => setDraft({ ...draft, thumbnailUrl: e.target.value })} placeholder="https://... (opsional untuk preview kartu)" className="w-full px-1.5 py-1 border border-slate-300 focus:outline-none focus:border-black" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">STATUS PUBLIKASI</div>
              <div className="col-span-9 px-2 py-1.5">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input type="checkbox" checked={draft.isPublished !== false} onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })} className="w-3.5 h-3.5 accent-black" />
                  <span>Publikasikan ke Repositori E-Katalog Aktif</span>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DESKRIPSI / RINGKASAN</div>
              <div className="col-span-9 p-1">
                <textarea rows={3} value={draft.description || ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 focus:outline-none focus:border-black" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-505" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={saveMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Materi</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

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
