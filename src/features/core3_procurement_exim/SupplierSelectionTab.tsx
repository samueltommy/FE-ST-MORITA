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
  CheckCircle2,
  XCircle,
  ClipboardCheck,
  FileText,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSupplierSelectionsApi,
  createSupplierSelectionApi,
  updateSupplierSelectionApi,
  actionSupplierSelectionApi,
  deleteSupplierSelectionApi,
  printSupplierSelectionApi,
  extractPurchasingErrorMessage,
  RM_PRC_206_CHECKLIST_ITEMS,
  SupplierSelectionRecord,
  SupplierSelectionPayload,
  SupplierType,
} from '../../services/purchasingService';
import { useRBAC } from '../../hooks/useRBAC';
import { useAuthStore } from '../../store/useAuthStore';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

const emptyChecklist = (): Record<string, any> => {
  const obj: Record<string, any> = { other_docs: '' };
  RM_PRC_206_CHECKLIST_ITEMS.forEach((it) => {
    obj[it.key] = false;
  });
  return obj;
};

const emptySelectionDraft = (): SupplierSelectionPayload => ({
  selectionDate: todayStr(),
  supplierId: null,
  companyName: '',
  businessType: '',
  supplierType: 'LOCAL',
  address: '',
  phoneFax: '',
  website: '',
  contactPerson: '',
  contactMobile: '',
  email: '',
  documentChecklist: emptyChecklist(),
  qualityScore: 85,
  qualityNotes: 'AP, Specification',
  costScore: 85,
  costNotes: 'Harga sesuai target cost',
  paymentTermOffered: 'TOP 30 days',
  deliveryScore: 85,
  deliveryLeadTime: '1 minggu',
  deliveryNotes: '',
  submitImmediately: false,
  notes: '',
});

const statusBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'CHECKED') return 'bg-blue-100 text-blue-800';
  if (s === 'SUBMITTED') return 'bg-amber-100 text-amber-800';
  if (s === 'REJECTED') return 'bg-rose-100 text-rose-800';
  return 'bg-slate-100 text-slate-700';
};

export const SupplierSelectionTab: React.FC = () => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canCreate = isSuperAdmin || isExecutive || userDivision === 'PURCHASING';
  const canApprove = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'PURCHASING');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<SupplierSelectionRecord | null>(null);
  const [draft, setDraft] = useState<SupplierSelectionPayload>(emptySelectionDraft);
  const [deleteTarget, setDeleteTarget] = useState<SupplierSelectionRecord | null>(null);

  // Action modal: CHECK / APPROVE (+ auto_create_supplier) / REJECT
  const [actionTarget, setActionTarget] = useState<SupplierSelectionRecord | null>(null);
  const [actionType, setActionType] = useState<'CHECK' | 'APPROVE' | 'REJECT'>('CHECK');
  const [autoCreateSupplier, setAutoCreateSupplier] = useState(true);
  const [customSupplierCode, setCustomSupplierCode] = useState('');
  const [actionNotes, setActionNotes] = useState('');

  const { data: res, isLoading } = useQuery({
    queryKey: ['purchasingSupplierSelections', page, search, statusFilter],
    queryFn: () =>
      listSupplierSelectionsApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: statusFilter,
      }),
  });
  const rows = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total ?? rows.length;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['purchasingSupplierSelections'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingSuppliers'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingSuppliersDropdown'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseSuppliersLookup'] });
  };

  const saveMut = useMutation({
    mutationFn: async (submitImmediately: boolean) => {
      if (!draft.companyName.trim()) throw new Error('Nama Perusahaan calon supplier wajib diisi');
      const payload: SupplierSelectionPayload = {
        ...draft,
        companyName: draft.companyName.trim(),
        qualityScore: draft.qualityScore != null && String(draft.qualityScore) !== '' ? Number(draft.qualityScore) : null,
        costScore: draft.costScore != null && String(draft.costScore) !== '' ? Number(draft.costScore) : null,
        deliveryScore: draft.deliveryScore != null && String(draft.deliveryScore) !== '' ? Number(draft.deliveryScore) : null,
        submitImmediately,
      };
      if (editingId) return updateSupplierSelectionApi(editingId, payload);
      return createSupplierSelectionApi(payload);
    },
    onSuccess: (saved, submitNow) => {
      toast.success(
        editingId
          ? `Form Seleksi ${saved.selectionNumber} diperbarui`
          : submitNow
          ? `Form Seleksi ${saved.selectionNumber} diajukan (SUBMITTED)`
          : `Draft Form Seleksi ${saved.selectionNumber} disimpan`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRecord(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menyimpan Form Seleksi Supplier')),
  });

  const actionMut = useMutation({
    mutationFn: () => {
      if (!actionTarget) throw new Error('Form seleksi belum dipilih');
      return actionSupplierSelectionApi(actionTarget.id, {
        action: actionType,
        autoCreateSupplier: actionType === 'APPROVE' ? autoCreateSupplier : false,
        supplierCode: actionType === 'APPROVE' && customSupplierCode.trim() ? customSupplierCode.trim() : null,
        notes: actionNotes.trim() || null,
      });
    },
    onSuccess: (updated) => {
      const msg =
        actionType === 'APPROVE'
          ? updated.supplierCode
            ? `Disetujui & otomatis terdaftar di Master Supplier (${updated.supplierCode})`
            : 'Form Seleksi Supplier disetujui (APPROVED)'
          : actionType === 'CHECK'
          ? 'Form Seleksi Supplier telah diperiksa (CHECKED)'
          : 'Form Seleksi Supplier ditolak (REJECTED)';
      toast.success(msg);
      invalidate();
      setActionTarget(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal memproses persetujuan seleksi')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSupplierSelectionApi(id),
    onSuccess: () => {
      toast.success('Form Seleksi Supplier berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menghapus form seleksi')),
  });

  const openModal = (r: SupplierSelectionRecord | null, readOnly: boolean) => {
    setActiveRecord(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptySelectionDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        selectionDate: r.selectionDate || todayStr(),
        supplierId: r.supplierId || null,
        companyName: r.companyName,
        businessType: r.businessType || '',
        supplierType: (r.supplierType as SupplierType) || 'LOCAL',
        address: r.address || '',
        phoneFax: r.phoneFax || '',
        website: r.website || '',
        contactPerson: r.contactPerson || '',
        contactMobile: r.contactMobile || '',
        email: r.email || '',
        documentChecklist: { ...emptyChecklist(), ...(r.documentChecklist || {}) },
        qualityScore: r.qualityScore ?? null,
        qualityNotes: r.qualityNotes || '',
        costScore: r.costScore ?? null,
        costNotes: r.costNotes || '',
        paymentTermOffered: r.paymentTermOffered || '',
        deliveryScore: r.deliveryScore ?? null,
        deliveryLeadTime: r.deliveryLeadTime || '',
        deliveryNotes: r.deliveryNotes || '',
        submitImmediately: r.status !== 'DRAFT',
        notes: r.notes || '',
      });
    }
    setFormOpen(true);
  };

  const openActionModal = (r: SupplierSelectionRecord, act: 'CHECK' | 'APPROVE' | 'REJECT') => {
    setActionTarget(r);
    setActionType(act);
    setAutoCreateSupplier(!r.supplierId);
    setCustomSupplierCode('');
    setActionNotes('');
  };

  const checkedCount = RM_PRC_206_CHECKLIST_ITEMS.filter((it) => Boolean(draft.documentChecklist?.[it.key])).length;
  const liveOverallScore = (() => {
    const scores = [draft.qualityScore, draft.costScore, draft.deliveryScore].filter(
      (v): v is number => v !== null && v !== undefined && !Number.isNaN(Number(v))
    );
    if (scores.length === 0) return null;
    return Math.round((scores.reduce((a, b) => a + Number(b), 0) / scores.length) * 10) / 10;
  })();

  const excelColumns: ExcelColumn<SupplierSelectionRecord>[] = [
    { key: 'selectionNumber', header: 'No. Seleksi', mono: true, getValue: (r) => r.selectionNumber },
    { key: 'selectionDate', header: 'Tanggal', mono: true, getValue: (r) => r.selectionDate },
    { key: 'companyName', header: 'Nama Perusahaan', minWidth: 'min-w-[190px]', getValue: (r) => r.companyName },
    { key: 'businessType', header: 'Jenis Usaha', getValue: (r) => r.businessType || '-' },
    { key: 'supplierType', header: 'Tipe', align: 'center', getValue: (r) => r.supplierType },
    { key: 'checklist', header: 'Dokumen (14)', align: 'center', mono: true, getValue: (r) => `${r.checklistCompletedCount}/${r.checklistTotalCount}` },
    { key: 'qualityScore', header: 'Quality', align: 'right', mono: true, getValue: (r) => r.qualityScore ?? '-' },
    { key: 'costScore', header: 'Cost', align: 'right', mono: true, getValue: (r) => r.costScore ?? '-' },
    { key: 'deliveryScore', header: 'Delivery', align: 'right', mono: true, getValue: (r) => r.deliveryScore ?? '-' },
    { key: 'overallScore', header: 'Skor Akhir', align: 'right', mono: true, getValue: (r) => r.overallScore ?? '-' },
    { key: 'paymentTermOffered', header: 'Payment Term', getValue: (r) => r.paymentTermOffered || '-' },
    { key: 'deliveryLeadTime', header: 'Lead Time', getValue: (r) => r.deliveryLeadTime || '-' },
    { key: 'supplierCode', header: 'Kode Master', mono: true, getValue: (r) => r.supplierCode || '-' },
    { key: 'status', header: 'Status', align: 'center', getValue: (r) => r.status },
  ];

  return (
    <div className="space-y-4">
      {/* Info banner */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-900 flex items-center gap-2">
        <ClipboardCheck className="w-4 h-4 text-indigo-700 shrink-0" />
        <span>
          <strong>ISO RM-PRC-206 — Seleksi Supplier Baru:</strong> 14 Checklist persyaratan dokumen + evaluasi <strong>Quality, Cost &amp; Delivery (QCD)</strong> + 3 tahap tanda tangan (Dibuat PRC → Diperiksa Manager PRC → Disetujui Direktur). Saat <strong>APPROVE</strong>, calon supplier dapat langsung didaftarkan otomatis ke <strong>Master Supplier (2.2)</strong>.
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
              placeholder="Cari no seleksi, perusahaan, PIC..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">DRAFT</option>
            <option value="SUBMITTED">SUBMITTED</option>
            <option value="CHECKED">CHECKED (Diperiksa PRC)</option>
            <option value="APPROVED">APPROVED (Disetujui Direktur)</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('RM-PRC-206-seleksi-supplier', excelColumns, rows)}
            exportDisabled={rows.length === 0}
          />
          {canCreate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Form Seleksi (RM-PRC-206)</span>
            </button>
          )}
        </div>
      </div>

      {/* List */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Form Seleksi Supplier Baru (ISO RM-PRC-206) — Tabel Excel"
          columns={excelColumns}
          rows={rows}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada form seleksi supplier."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'form',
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
                  <th className="p-3 border-r border-slate-200">No. Seleksi &amp; Tanggal</th>
                  <th className="p-3 border-r border-slate-200">Calon Supplier</th>
                  <th className="p-3 border-r border-slate-200 text-center">Checklist (14 Dok)</th>
                  <th className="p-3 border-r border-slate-200 text-center">Skor QCD</th>
                  <th className="p-3 border-r border-slate-200 text-center">Status &amp; Approval</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat form seleksi...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada Form Seleksi Supplier Baru.</td></tr>
                ) : (
                  rows.map((r) => {
                    const editable = canCreate && r.status !== 'APPROVED';
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="p-3 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-mono font-bold text-indigo-700">{r.selectionNumber}</div>
                          <div className="text-[11px] text-slate-500">Tgl: {r.selectionDate}</div>
                          {r.supplierCode && (
                            <div className="text-[10px] font-mono font-bold text-emerald-700 mt-0.5">Master: {r.supplierCode}</div>
                          )}
                        </td>
                        <td className="p-3 border-r border-slate-200">
                          <div className="font-bold text-slate-900">{r.companyName}</div>
                          <div className="text-[11px] text-slate-500">{r.businessType || '-'} • {r.supplierType}</div>
                          <div className="text-[11px] text-slate-500">PIC: {r.contactPerson || '-'} ({r.contactMobile || '-'})</div>
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center font-mono">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            r.checklistCompletedCount >= 12 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {r.checklistCompletedCount} / {r.checklistTotalCount}
                          </span>
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center font-mono">
                          <div className="font-black text-slate-900 text-sm">{r.overallScore ?? '-'}</div>
                          <div className="text-[10px] text-slate-500">
                            Q:{r.qualityScore ?? '-'} | C:{r.costScore ?? '-'} | D:{r.deliveryScore ?? '-'}
                          </div>
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center space-y-1">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${statusBadge(r.status)}`}>
                            {r.status}
                          </span>
                          {r.checkedBy && <div className="text-[10px] text-slate-500">Cek: {r.checkedBy}</div>}
                          {r.approvedBy && <div className="text-[10px] text-emerald-700 font-semibold">Acc: {r.approvedBy}</div>}
                          {canApprove && ['DRAFT', 'SUBMITTED'].includes(r.status) && (
                            <div className="flex justify-center gap-1 pt-0.5">
                              <button type="button" onClick={() => openActionModal(r, 'CHECK')} className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer">
                                Periksa
                              </button>
                              <button type="button" onClick={() => openActionModal(r, 'APPROVE')} className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer">
                                Approve
                              </button>
                              <button type="button" onClick={() => openActionModal(r, 'REJECT')} className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer">
                                Reject
                              </button>
                            </div>
                          )}
                          {canApprove && r.status === 'CHECKED' && (
                            <div className="flex justify-center gap-1 pt-0.5">
                              <button type="button" onClick={() => openActionModal(r, 'APPROVE')} className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer">
                                Approve → Master
                              </button>
                              <button type="button" onClick={() => openActionModal(r, 'REJECT')} className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer">
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openModal(r, true)} title="Lihat Form RM-PRC-206" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => printSupplierSelectionApi(r.id).catch((e) => toast.error(extractPurchasingErrorMessage(e)))} title="Cetak RM-PRC-206" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {editable && (
                              <button type="button" onClick={() => openModal(r, false)} title="Edit Seleksi" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canApprove && (
                              <button type="button" onClick={() => setDeleteTarget(r)} title="Hapus" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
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

      {/* HRD PaperFormModal: Form Seleksi Supplier Baru — 1:1 matching RM-PRC-206 - Seleksi Supplier Baru.xlsx */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRecord(null); }}
        toolbarTitle={
          viewOnly
            ? `SELEKSI SUPPLIER BARU — ${activeRecord?.selectionNumber || ''} (RM-PRC-206)`
            : editingId
            ? `EDIT SELEKSI SUPPLIER — ${activeRecord?.selectionNumber || ''} (RM-PRC-206)`
            : 'BUAT FORM SELEKSI SUPPLIER BARU (ISO RM-PRC-206)'
        }
        onPrint={
          activeRecord
            ? () => printSupplierSelectionApi(activeRecord.id).catch((e) => toast.error(extractPurchasingErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[960px]"
      >
        <div className="space-y-4">
          <PaperFormHeader
            title="SELEKSI SUPPLIER BARU"
            subtitle={`ISO RM-PRC-206 • ${activeRecord?.selectionNumber || 'AUTO NO. SELEKSI'} • STATUS: ${activeRecord?.status || 'BARU'}`}
          />

          {/* Meta Bar */}
          <div className="grid grid-cols-12 border border-black text-xs">
            <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL. SELEKSI *</div>
            <div className="col-span-2 border-r border-black p-1">
              <input type="date" disabled={viewOnly} value={draft.selectionDate} onChange={(e) => setDraft({ ...draft, selectionDate: e.target.value })} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
            </div>
            <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">JENIS USAHA</div>
            <div className="col-span-3 border-r border-black p-1">
              <input type="text" disabled={viewOnly} placeholder="Supplier Tape / Plastik / Core..." value={draft.businessType || ''} onChange={(e) => setDraft({ ...draft, businessType: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
            </div>
            <div className="col-span-1 border-r border-black px-1.5 py-1.5 font-bold bg-slate-50">TIPE</div>
            <div className="col-span-2 p-1">
              <select disabled={viewOnly} value={draft.supplierType} onChange={(e) => setDraft({ ...draft, supplierType: e.target.value as SupplierType })} className="w-full px-1 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                <option value="LOCAL">LOCAL</option>
                <option value="IMPORT">IMPORT</option>
                <option value="BONDED_ZONE">KB</option>
              </select>
            </div>
          </div>

          {/* Table 1: Persyaratan dokumen yang harus dimiliki (1:1 14 rows + dll) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="text-xs font-bold text-slate-900">Persyaratan dokumen yang harus dimiliki:</div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                  Terpenuhi: {checkedCount} / 14
                </span>
                {!viewOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextAll = checkedCount < 14;
                      const updated = { ...draft.documentChecklist };
                      RM_PRC_206_CHECKLIST_ITEMS.forEach((it) => { updated[it.key] = nextAll; });
                      setDraft({ ...draft, documentChecklist: updated });
                    }}
                    className="text-[11px] font-bold px-2 py-0.5 rounded border border-slate-400 bg-white hover:bg-slate-100 cursor-pointer"
                  >
                    {checkedCount < 14 ? 'Centang Semua' : 'Kosongkan Semua'}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {[RM_PRC_206_CHECKLIST_ITEMS.slice(0, 7), RM_PRC_206_CHECKLIST_ITEMS.slice(7, 14)].map((chunk, colIdx) => (
                <table key={colIdx} className="w-full border-collapse border border-black text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-black font-extrabold text-center">
                      <th className="p-1 border-r border-black w-10">No</th>
                      <th className="p-1 border-r border-black text-left">Persyaratan</th>
                      <th className="p-1 w-14">Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/40">
                    {chunk.map((item, idx) => {
                      const no = colIdx * 7 + idx + 1;
                      const checked = Boolean(draft.documentChecklist?.[item.key]);
                      return (
                        <tr key={item.key} className={checked ? 'bg-emerald-50/40' : ''}>
                          <td className="p-1 border-r border-black text-center font-mono">{no}</td>
                          <td className="px-2 py-1 border-r border-black font-medium">{item.label}</td>
                          <td className="p-1 text-center">
                            <input
                              type="checkbox"
                              disabled={viewOnly}
                              checked={checked}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  documentChecklist: { ...draft.documentChecklist, [item.key]: e.target.checked },
                                })
                              }
                              className="w-4 h-4 accent-black cursor-pointer"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ))}
            </div>

            {/* Row dll */}
            <div className="mt-1.5 border border-black text-xs flex items-center">
              <div className="w-24 px-2 py-1.5 font-bold bg-slate-50 border-r border-black">dll (Lainnya)</div>
              <input
                type="text"
                disabled={viewOnly}
                placeholder="Dokumen tambahan lainnya (opsional)..."
                value={draft.documentChecklist?.other_docs || ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    documentChecklist: { ...draft.documentChecklist, other_docs: e.target.value },
                  })
                }
                className="flex-1 px-2 py-1 focus:outline-none disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* Table 2: Penilaian (1:1 Quality, Cost [Kesesuaian harga & Payment term], Delivery) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="text-xs font-bold text-slate-900">Penilaian:</div>
              <div className="text-xs font-mono font-black text-emerald-800">
                Overall Score (QCD): {liveOverallScore ?? '-'} / 100
              </div>
            </div>
            <table className="w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-black font-extrabold text-center">
                  <th className="p-1.5 border-r border-black w-24">Kriteria</th>
                  <th className="p-1.5 border-r border-black">Parameter Penilaian</th>
                  <th className="p-1.5 border-r border-black w-24">Skor (0-100)</th>
                  <th className="p-1.5 w-64">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black">
                <tr>
                  <td className="px-2 py-1.5 border-r border-black font-bold bg-slate-50">Quality</td>
                  <td className="px-2 py-1.5 border-r border-black">
                    Sample approval, spesifikasi, COA/MSDS, sertifikasi, capability kualitas
                  </td>
                  <td className="p-1 border-r border-black">
                    <input type="number" min={0} max={100} step="0.5" disabled={viewOnly} value={draft.qualityScore ?? ''} onChange={(e) => setDraft({ ...draft, qualityScore: e.target.value === '' ? null : Number(e.target.value) })} className="w-full px-1.5 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                  </td>
                  <td className="p-1">
                    <input type="text" disabled={viewOnly} placeholder="AP, Specification" value={draft.qualityNotes || ''} onChange={(e) => setDraft({ ...draft, qualityNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                  </td>
                </tr>
                <tr>
                  <td rowSpan={2} className="px-2 py-1.5 border-r border-black font-bold bg-slate-50 align-middle">Cost</td>
                  <td className="px-2 py-1.5 border-r border-black">Kesesuaian harga</td>
                  <td rowSpan={2} className="p-1 border-r border-black align-middle">
                    <input type="number" min={0} max={100} step="0.5" disabled={viewOnly} value={draft.costScore ?? ''} onChange={(e) => setDraft({ ...draft, costScore: e.target.value === '' ? null : Number(e.target.value) })} className="w-full px-1.5 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                  </td>
                  <td className="p-1">
                    <input type="text" disabled={viewOnly} placeholder="Harga sesuai target cost" value={draft.costNotes || ''} onChange={(e) => setDraft({ ...draft, costNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-1.5 border-r border-black">Payment term</td>
                  <td className="p-1">
                    <input type="text" disabled={viewOnly} placeholder="T/T 100% / LC UPAS / TOP 30 days / 14 days / 7 days" value={draft.paymentTermOffered || ''} onChange={(e) => setDraft({ ...draft, paymentTermOffered: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-1.5 border-r border-black font-bold bg-slate-50">Delivery</td>
                  <td className="px-2 py-1.5 border-r border-black">Lama pengiriman</td>
                  <td className="p-1 border-r border-black">
                    <input type="number" min={0} max={100} step="0.5" disabled={viewOnly} value={draft.deliveryScore ?? ''} onChange={(e) => setDraft({ ...draft, deliveryScore: e.target.value === '' ? null : Number(e.target.value) })} className="w-full px-1.5 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                  </td>
                  <td className="p-1 space-y-1">
                    <input type="text" disabled={viewOnly} placeholder="1 minggu / 1 bulan / 2 bulan" value={draft.deliveryLeadTime || ''} onChange={(e) => setDraft({ ...draft, deliveryLeadTime: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                    <input type="text" disabled={viewOnly} placeholder="Catatan pengiriman (opsional)" value={draft.deliveryNotes || ''} onChange={(e) => setDraft({ ...draft, deliveryNotes: e.target.value })} className="w-full px-1.5 py-0.5 text-[11px] border border-slate-200 disabled:bg-slate-100" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Section 3: Identitas Supplier Terpilih (1:1 exact 7 fields from RM-PRC-206) */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-800">
              Berdasarkan hasil evaluasi pada poin-poin di atas, supplier terpilih ditetapkan dengan informasi lengkap sebagaimana tercantum di bawah ini:
            </div>
            <div className="border border-black text-xs divide-y divide-black">
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Nama Perusahaan *</div>
                <div className="col-span-9 p-1">
                  <input type="text" required disabled={viewOnly} value={draft.companyName} onChange={(e) => setDraft({ ...draft, companyName: e.target.value })} placeholder="Nama resmi perusahaan calon supplier" className="w-full px-1.5 py-1 font-bold border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Alamat</div>
                <div className="col-span-9 p-1">
                  <input type="text" disabled={viewOnly} value={draft.address || ''} onChange={(e) => setDraft({ ...draft, address: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">No Telpon/Fax</div>
                <div className="col-span-9 p-1">
                  <input type="text" disabled={viewOnly} value={draft.phoneFax || ''} onChange={(e) => setDraft({ ...draft, phoneFax: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Website</div>
                <div className="col-span-9 p-1">
                  <input type="text" disabled={viewOnly} value={draft.website || ''} onChange={(e) => setDraft({ ...draft, website: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Contact Person</div>
                <div className="col-span-9 p-1">
                  <input type="text" disabled={viewOnly} value={draft.contactPerson || ''} onChange={(e) => setDraft({ ...draft, contactPerson: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">No HP</div>
                <div className="col-span-9 p-1">
                  <input type="text" disabled={viewOnly} value={draft.contactMobile || ''} onChange={(e) => setDraft({ ...draft, contactMobile: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Email</div>
                <div className="col-span-9 p-1">
                  <input type="email" disabled={viewOnly} value={draft.email || ''} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: 3-Column Signature Block (1:1 matching RM-PRC-206: Dibuat oleh PRC | Diperiksa oleh PRC | Disetujui oleh Direktur) */}
          <div className="grid grid-cols-1 md:grid-cols-3 border border-black divide-y md:divide-y-0 md:divide-x divide-black text-center text-xs">
            <div className="flex flex-col">
              <div className="px-2 py-1 border-b border-black bg-slate-50 text-left font-mono text-[11px]">
                Tanggal : {activeRecord?.preparedDate || draft.selectionDate || '-'}
              </div>
              <div className="py-1 font-bold border-b border-black">Dibuat oleh,</div>
              <div className="h-14 flex items-center justify-center font-semibold text-slate-900">
                {activeRecord?.preparedBy || authUser?.name || 'Staff PRC'}
              </div>
              <div className="py-1 border-t border-black font-bold bg-slate-50">PRC</div>
            </div>
            <div className="flex flex-col">
              <div className="px-2 py-1 border-b border-black bg-slate-50 text-left font-mono text-[11px]">
                Tanggal : {activeRecord?.checkedDate || '-'}
              </div>
              <div className="py-1 font-bold border-b border-black">Diperiksa oleh,</div>
              <div className="h-14 flex items-center justify-center font-semibold text-blue-700">
                {activeRecord?.checkedBy || 'Menunggu Pemeriksaan'}
              </div>
              <div className="py-1 border-t border-black font-bold bg-slate-50">PRC</div>
            </div>
            <div className="flex flex-col">
              <div className="px-2 py-1 border-b border-black bg-slate-50 text-left font-mono text-[11px]">
                Tanggal : {activeRecord?.approvedDate || '-'}
              </div>
              <div className="py-1 font-bold border-b border-black">Disetujui oleh,</div>
              <div className="h-14 flex items-center justify-center font-semibold text-emerald-700">
                {activeRecord?.approvedBy || 'Menunggu Persetujuan'}
              </div>
              <div className="py-1 border-t border-black font-bold bg-slate-50">Direktur</div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-PRC-206" />

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveRecord(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <>
                {!editingId && (
                  <button
                    type="button"
                    disabled={saveMut.isPending}
                    onClick={() => saveMut.mutate(false)}
                    className="px-4 py-1.5 rounded-lg border border-slate-900 bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> Simpan Draft
                  </button>
                )}
                <button
                  type="button"
                  disabled={saveMut.isPending}
                  onClick={() => saveMut.mutate(true)}
                  className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{editingId ? 'Simpan Perubahan' : 'Simpan & Ajukan Seleksi'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </PaperFormModal>

      {/* Action Modal: CHECK / APPROVE (+ Auto Promote to Master Supplier) / REJECT */}
      <PaperFormModal
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        toolbarTitle={`${actionType === 'APPROVE' ? 'APPROVE SELEKSI & DAFTARKAN SUPPLIER' : actionType === 'CHECK' ? 'PERIKSA FORM SELEKSI (PRC)' : 'TOLAK FORM SELEKSI'} — ${actionTarget?.selectionNumber || ''}`}
        maxWidthClass="max-w-[640px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); actionMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title={
              actionType === 'APPROVE'
                ? 'PERSETUJUAN SELEKSI SUPPLIER BARU'
                : actionType === 'CHECK'
                ? 'VERIFIKASI / PEMERIKSAAN SELEKSI SUPPLIER'
                : 'PENOLAKAN SELEKSI SUPPLIER'
            }
            subtitle={`${actionTarget?.selectionNumber || ''} • ${actionTarget?.companyName || ''} • Skor QCD: ${actionTarget?.overallScore ?? '-'}`}
          />

          {actionType === 'APPROVE' && (
            <div className="border border-black p-3 bg-emerald-50/60 space-y-2 text-xs">
              <label className="flex items-start gap-2 font-bold text-emerald-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreateSupplier}
                  onChange={(e) => setAutoCreateSupplier(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-700"
                />
                <span>
                  Otomatis daftarkan <strong>{actionTarget?.companyName}</strong> ke <strong>Master Supplier (Modul 2.2)</strong> saat disetujui
                </span>
              </label>
              {autoCreateSupplier && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Kode Supplier Custom (opsional — kosongkan untuk auto-generate)</label>
                  <input
                    type="text"
                    placeholder="Contoh: S00099"
                    value={customSupplierCode}
                    onChange={(e) => setCustomSupplierCode(e.target.value)}
                    className="w-full px-2 py-1 font-mono border border-slate-300 bg-white"
                  />
                </div>
              )}
            </div>
          )}

          <div className="border border-black text-xs">
            <div className="px-2 py-1 font-bold border-b border-black bg-slate-50">CATATAN VERIFIKASI / APPROVAL</div>
            <textarea
              rows={3}
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder="Catatan hasil pemeriksaan / persetujuan / alasan penolakan..."
              className="w-full p-2 text-xs focus:outline-none"
            />
          </div>

          <PaperFormFooter formCode="RM-PRC-206" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setActionTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button
              type="submit"
              disabled={actionMut.isPending}
              className={`px-5 py-1.5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                actionType === 'APPROVE'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : actionType === 'CHECK'
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {actionMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : actionType === 'REJECT' ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>
                {actionType === 'APPROVE' ? 'Approve & Daftarkan' : actionType === 'CHECK' ? 'Konfirmasi Diperiksa' : 'Tolak Seleksi'}
              </span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Form Seleksi Supplier"
        message={`Yakin ingin menghapus Form Seleksi ${deleteTarget?.selectionNumber || ''} (${deleteTarget?.companyName || ''})?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
