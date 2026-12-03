import React, { useState } from 'react';
import {
  Plus,
  Upload,
  ExternalLink,
  Pencil,
  Trash2,
  Save,
  X,
  Send,
  Wrench,
  Loader2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSalesComplaintsApi,
  createSalesComplaintApi,
  updateSalesComplaintApi,
  disposeSalesComplaintApi,
  submitSalesComplaintCorrectiveApi,
  deleteSalesComplaintApi,
  uploadSalesDocumentApi,
  resolveSalesFileUrl,
  listSalesDropdownCustomersApi,
  listSalesDropdownItemsApi,
  extractSalesErrorMessage,
  SalesComplaintPayload,
  SalesComplaintRecord,
} from '../../services/salesService';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import { useRBAC } from '../../hooks/useRBAC';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

const COMPLAINT_TYPES = [
  'QUALITY_DEFECT',
  'QTY_SHORTAGE',
  'WRONG_SPEC',
  'PACKAGING_DAMAGE',
  'LATE_DELIVERY',
  'OTHER',
];

const PROPOSED_SOLUTIONS = ['REPLACEMENT', 'CREDIT_NOTE', 'REWORK', 'DISCOUNT', 'INVESTIGATION_ONLY'];
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'];
const DEPARTMENTS = ['PRODUKSI_QC', 'WAREHOUSE_PPIC', 'DELIVERY', 'SALES', 'FINANCE', 'RND', 'PURCHASING'];

const emptyDraft = (): SalesComplaintPayload => ({
  customerId: '',
  itemId: '',
  complaintDate: todayStr(),
  complaintType: 'QUALITY_DEFECT',
  proposedSolution: 'REPLACEMENT',
  description: '',
  symptom: '',
  discoveredWhere: '',
  rejectQty: 0,
  percentReject: undefined,
  evidencePhotoUrl: '',
  priority: 'NORMAL',
  assignedDepartment: '',
  dispositionNotes: '',
});

export const SalesComplaintsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();

  const canCreateEdit = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'FINANCE';
  const canDispose =
    isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'FINANCE' || userDivision === 'PRODUKSI_QC';
  const canCorrective =
    isSuperAdmin || isExecutive || userDivision === 'PRODUKSI_QC' || userDivision === 'SALES' || userDivision === 'FINANCE';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [custFilter, setCustFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNumber, setEditingNumber] = useState<string>('');
  const [editingRecord, setEditingRecord] = useState<SalesComplaintRecord | null>(null);
  const [draft, setDraft] = useState<SalesComplaintPayload>(emptyDraft);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SalesComplaintRecord | null>(null);

  // Disposition Modal (6.6.1)
  const [dispTarget, setDispTarget] = useState<SalesComplaintRecord | null>(null);
  const [dispDept, setDispDept] = useState('PRODUKSI_QC');
  const [dispPriority, setDispPriority] = useState('HIGH');
  const [dispStatus, setDispStatus] = useState('IN_INVESTIGATION');
  const [dispNotes, setDispNotes] = useState('');

  // Corrective Action Modal (6.6.2)
  const [corrTarget, setCorrTarget] = useState<SalesComplaintRecord | null>(null);
  const [rootCause, setRootCause] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [preventiveAction, setPreventiveAction] = useState('');
  const [corrStatus, setCorrStatus] = useState('APPROVED_RMA');

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesComplaints', page, statusFilter, custFilter],
    queryFn: () =>
      listSalesComplaintsApi({
        page,
        limit: 20,
        status: statusFilter,
        customerId: custFilter,
      }),
  });
  const complaints = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomers'],
    queryFn: listSalesDropdownCustomersApi,
  });
  const { data: items = [] } = useQuery({
    queryKey: ['salesDropdownItems'],
    queryFn: listSalesDropdownItemsApi,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesComplaints'] });
    queryClient.invalidateQueries({ queryKey: ['financeComplaints'] });
    queryClient.invalidateQueries({ queryKey: ['salesInbox'] });
    queryClient.invalidateQueries({ queryKey: ['salesDashboardSummary'] });
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setEditingNumber('');
    setEditingRecord(null);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: SalesComplaintPayload = {
        ...draft,
        itemId: draft.itemId || null,
        evidencePhotoUrl: draft.evidencePhotoUrl || null,
        assignedDepartment: draft.assignedDepartment || null,
        dispositionNotes: draft.dispositionNotes || null,
        percentReject: draft.percentReject !== undefined && draft.percentReject !== null ? Number(draft.percentReject) : null,
      };
      if (editingId) return updateSalesComplaintApi(editingId, payload);
      return createSalesComplaintApi(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Tiket E-Complaint diperbarui' : 'Tiket E-Complaint berhasil dibuat (6.6.1)');
      invalidate();
      closeForm();
      setDraft(emptyDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan tiket E-Complaint')),
  });

  const disposeMut = useMutation({
    mutationFn: () => {
      if (!dispTarget) throw new Error('Tiket belum dipilih');
      if (!dispNotes.trim()) throw new Error('Catatan disposisi wajib diisi');
      return disposeSalesComplaintApi(dispTarget.id, {
        assignedDepartment: dispDept,
        priority: dispPriority,
        dispositionNotes: dispNotes.trim(),
        status: dispStatus,
      });
    },
    onSuccess: () => {
      toast.success('Disposisi tiket internal berhasil dicatat (6.6.1)');
      invalidate();
      setDispTarget(null);
      setDispNotes('');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan disposisi')),
  });

  const correctiveMut = useMutation({
    mutationFn: () => {
      if (!corrTarget) throw new Error('Tiket belum dipilih');
      if (!rootCause.trim() || !correctiveAction.trim()) {
        throw new Error('Root Cause dan Corrective Action wajib diisi');
      }
      return submitSalesComplaintCorrectiveApi(corrTarget.id, {
        rootCause: rootCause.trim(),
        correctiveAction: correctiveAction.trim(),
        preventiveAction: preventiveAction.trim() || undefined,
        status: corrStatus,
      });
    },
    onSuccess: () => {
      toast.success('Corrective Action & Root Cause berhasil dicatat (6.6.2)');
      invalidate();
      setCorrTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal mencatat corrective action')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSalesComplaintApi(id),
    onSuccess: () => {
      toast.success('Tiket E-Complaint dibatalkan');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal membatalkan tiket')),
  });

  const handleUploadEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadSalesDocumentApi('complaint_evidence', file);
      setDraft((prev) => ({ ...prev, evidencePhotoUrl: uploaded.fileUrl }));
      toast.success(`Bukti foto (${uploaded.fileName}) berhasil diunggah`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, 'Gagal upload bukti foto'));
    } finally {
      setUploading(false);
    }
  };

  const openEditForm = (c: SalesComplaintRecord) => {
    setEditingId(c.id);
    setEditingNumber(c.complaintNumber);
    setEditingRecord(c);
    setDraft({
      customerId: c.customerId,
      itemId: c.itemId || '',
      complaintDate: c.complaintDate,
      complaintType: c.complaintType,
      proposedSolution: c.proposedSolution,
      description: c.description,
      symptom: c.symptom || '',
      discoveredWhere: c.discoveredWhere || '',
      rejectQty: c.rejectQty,
      percentReject: c.percentReject ?? undefined,
      evidencePhotoUrl: c.evidencePhotoUrl || '',
      priority: c.priority,
      assignedDepartment: c.assignedDepartment || '',
      dispositionNotes: c.dispositionNotes || '',
    });
    setFormOpen(true);
  };

  const openDispositionModal = (c: SalesComplaintRecord) => {
    setDispTarget(c);
    setDispDept(c.assignedDepartment || 'PRODUKSI_QC');
    setDispPriority(c.priority || 'HIGH');
    setDispStatus(c.status === 'OPEN' ? 'IN_INVESTIGATION' : c.status);
    setDispNotes(c.dispositionNotes || '');
  };

  const openCorrectiveModal = (c: SalesComplaintRecord) => {
    setCorrTarget(c);
    setRootCause(c.rootCause || '');
    setCorrectiveAction(c.correctiveAction || '');
    setPreventiveAction(c.preventiveAction || '');
    setCorrStatus('APPROVED_RMA');
  };

  const priorityTone = (p: string) => {
    if (p === 'CRITICAL') return 'bg-rose-600 text-white';
    if (p === 'HIGH') return 'bg-orange-100 text-orange-800';
    if (p === 'LOW') return 'bg-slate-100 text-slate-600';
    return 'bg-blue-100 text-blue-800';
  };

  const statusTone = (st: string) => {
    const s = st.toUpperCase();
    if (s.includes('RESOLVED') || s.includes('CLOSED') || s.includes('APPROVED')) return 'bg-emerald-100 text-emerald-800';
    if (s.includes('REJECTED')) return 'bg-rose-100 text-rose-800';
    return 'bg-amber-100 text-amber-800';
  };

  const totalRejectQty = complaints.reduce((sum, c) => sum + (Number(c.rejectQty) || 0), 0);

  const excelColumns: ExcelColumn<SalesComplaintRecord>[] = [
    {
      key: 'complaintNumber',
      header: 'No. Tiket',
      mono: true,
      minWidth: 'min-w-[150px]',
      getValue: (c) => c.complaintNumber,
    },
    {
      key: 'complaintDate',
      header: 'Tanggal',
      mono: true,
      minWidth: 'min-w-[110px]',
      getValue: (c) => c.complaintDate,
    },
    {
      key: 'priority',
      header: 'Prioritas',
      align: 'center',
      getValue: (c) => c.priority,
      render: (c) => (
        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${priorityTone(c.priority)}`}>
          {c.priority}
        </span>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      minWidth: 'min-w-[190px]',
      getValue: (c) => c.customerName,
    },
    {
      key: 'itemName',
      header: 'Produk',
      minWidth: 'min-w-[180px]',
      getValue: (c) => c.itemName || '-',
    },
    {
      key: 'complaintType',
      header: 'Tipe Keluhan',
      minWidth: 'min-w-[140px]',
      getValue: (c) => c.complaintType,
    },
    {
      key: 'proposedSolution',
      header: 'Usulan Solusi',
      minWidth: 'min-w-[140px]',
      getValue: (c) => c.proposedSolution,
    },
    {
      key: 'rejectQty',
      header: 'Qty Reject',
      align: 'right',
      mono: true,
      getValue: (c) => c.rejectQty,
      footer: totalRejectQty,
    },
    {
      key: 'percentReject',
      header: '% Reject',
      align: 'right',
      mono: true,
      getValue: (c) => (c.percentReject != null ? `${c.percentReject}%` : '-'),
    },
    {
      key: 'symptom',
      header: 'Gejala / Symptom',
      minWidth: 'min-w-[170px]',
      getValue: (c) => c.symptom || '-',
    },
    {
      key: 'discoveredWhere',
      header: 'Lokasi Temuan',
      minWidth: 'min-w-[150px]',
      getValue: (c) => c.discoveredWhere || '-',
    },
    {
      key: 'description',
      header: 'Deskripsi Keluhan',
      minWidth: 'min-w-[240px]',
      getValue: (c) => c.description,
      render: (c) => <span className="block max-w-[280px] truncate" title={c.description}>{c.description}</span>,
    },
    {
      key: 'evidencePhotoUrl',
      header: 'Bukti Foto',
      align: 'center',
      getValue: (c) => (c.evidencePhotoUrl ? resolveSalesFileUrl(c.evidencePhotoUrl) || c.evidencePhotoUrl : '-'),
      render: (c) =>
        c.evidencePhotoUrl ? (
          <a
            href={resolveSalesFileUrl(c.evidencePhotoUrl) || '#'}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-blue-600 font-bold hover:underline"
          >
            <ExternalLink className="w-3 h-3" /> Lihat
          </a>
        ) : (
          <span className="text-slate-400">-</span>
        ),
    },
    {
      key: 'assignedDepartment',
      header: 'Disposisi Divisi (6.6.1)',
      minWidth: 'min-w-[165px]',
      getValue: (c) => c.assignedDepartment || '-',
      render: (c) => (
        <div className="inline-flex items-center gap-2">
          {c.assignedDepartment ? (
            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
              → {c.assignedDepartment}
            </span>
          ) : (
            <span className="text-slate-400 italic text-xs">Belum</span>
          )}
          {canDispose && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDispositionModal(c);
              }}
              className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
            >
              Disposisi
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'dispositionNotes',
      header: 'Catatan Disposisi',
      minWidth: 'min-w-[180px]',
      getValue: (c) => c.dispositionNotes || '-',
    },
    {
      key: 'rootCause',
      header: 'Root Cause (6.6.2)',
      minWidth: 'min-w-[180px]',
      getValue: (c) => c.rootCause || '-',
    },
    {
      key: 'correctiveAction',
      header: 'Corrective Action',
      minWidth: 'min-w-[200px]',
      getValue: (c) => c.correctiveAction || '-',
      render: (c) => (
        <div className="inline-flex items-center gap-2">
          <span className="max-w-[180px] truncate" title={c.correctiveAction || ''}>
            {c.correctiveAction || '-'}
          </span>
          {canCorrective && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openCorrectiveModal(c);
              }}
              className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
            >
              Input CA
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'preventiveAction',
      header: 'Preventive Action',
      minWidth: 'min-w-[180px]',
      getValue: (c) => c.preventiveAction || '-',
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      minWidth: 'min-w-[130px]',
      getValue: (c) => c.status,
      render: (c) => (
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${statusTone(c.status)}`}>
          {c.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (c) => (
        <div className="inline-flex items-center gap-1">
          {canCreateEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openEditForm(c);
              }}
              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
              title="Edit Tiket"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {canCreateEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteTarget(c);
              }}
              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="Batalkan Tiket"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const handleExportCsv = () => {
    exportExcelCsv(
      'sales-e-complaints',
      excelColumns.filter((c) => c.key !== 'actions'),
      complaints
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={custFilter}
            onChange={(e) => {
              setCustFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold max-w-[220px]"
          >
            <option value="ALL">Semua Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold"
          >
            <option value="ALL">Semua Status</option>
            <option value="OPEN">OPEN</option>
            <option value="IN_INVESTIGATION">IN_INVESTIGATION</option>
            <option value="APPROVED_RMA">APPROVED_RMA</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={handleExportCsv}
            exportDisabled={complaints.length === 0}
          />
          {canCreateEdit && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setEditingNumber('');
                setEditingRecord(null);
                setDraft(emptyDraft());
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Tiket E-Complaint (6.6.1)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table: Excel or Ringkas */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Tabel Excel E-Complaint & Corrective Action (6.6)"
          subtitle="Geser horizontal untuk melihat detail Disposisi & Root Cause/CA • Export ke Excel (.csv)"
          columns={excelColumns}
          rows={complaints}
          rowKey={(c) => c.id}
          isLoading={isLoading}
          emptyText="Belum ada tiket E-Complaint."
          footerLabel="TOTAL REJECT"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'tiket',
            onPrev: () => setPage((p) => Math.max(1, p - 1)),
            onNext: () => setPage((p) => p + 1),
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-300">
                <tr>
                  <th className="p-3 border-r border-slate-200">No. Tiket &amp; Prioritas</th>
                  <th className="p-3 border-r border-slate-200">Customer &amp; Produk</th>
                  <th className="p-3 border-r border-slate-200">Keluhan &amp; Bukti</th>
                  <th className="p-3 border-r border-slate-200">6.6.1 Disposisi Internal</th>
                  <th className="p-3 border-r border-slate-200">6.6.2 Corrective Action</th>
                  <th className="p-3 border-r border-slate-200">Status</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Memuat E-Complaint...
                    </td>
                  </tr>
                ) : complaints.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      Belum ada tiket E-Complaint.
                    </td>
                  </tr>
                ) : (
                  complaints.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 align-top">
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-rose-700">{c.complaintNumber}</div>
                        <div className="text-[11px] text-slate-500">{c.complaintDate}</div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-black ${priorityTone(
                            c.priority
                          )}`}
                        >
                          {c.priority}
                        </span>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-bold text-slate-900">{c.customerName}</div>
                        <div className="text-[11px] text-slate-600">{c.itemName || '-'}</div>
                        <div className="text-[11px] font-mono text-rose-600">
                          Reject: {c.rejectQty} {c.percentReject != null ? `(${c.percentReject}%)` : ''}
                        </div>
                      </td>
                      <td className="p-3 border-r border-slate-200 max-w-xs">
                        <div className="font-bold text-slate-800">
                          {c.complaintType} → {c.proposedSolution}
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2">{c.description}</p>
                        {c.evidencePhotoUrl && (
                          <a
                            href={resolveSalesFileUrl(c.evidencePhotoUrl) || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-blue-600 font-bold hover:underline mt-0.5"
                          >
                            <ExternalLink className="w-3 h-3" /> Bukti Foto
                          </a>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        {c.assignedDepartment ? (
                          <div className="space-y-0.5">
                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                              → {c.assignedDepartment}
                            </span>
                            {c.dispositionNotes && <div className="text-[11px] text-slate-600">{c.dispositionNotes}</div>}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Belum didisposisi</span>
                        )}
                        {canDispose && (
                          <button
                            type="button"
                            onClick={() => openDispositionModal(c)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                          >
                            <Send className="w-3 h-3" /> Disposisi
                          </button>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200 max-w-xs">
                        {c.rootCause || c.correctiveAction ? (
                          <div className="space-y-0.5 text-[11px]">
                            <div>
                              <strong>RC:</strong> {c.rootCause}
                            </div>
                            <div>
                              <strong>CA:</strong> {c.correctiveAction}
                            </div>
                            {c.preventiveAction && (
                              <div>
                                <strong>PA:</strong> {c.preventiveAction}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Belum ada CA</span>
                        )}
                        {canCorrective && (
                          <button
                            type="button"
                            onClick={() => openCorrectiveModal(c)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            <Wrench className="w-3 h-3" /> Input Corrective Action
                          </button>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${statusTone(c.status)}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canCreateEdit && (
                            <button
                              type="button"
                              onClick={() => openEditForm(c)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
                              title="Edit Tiket"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canCreateEdit && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Batalkan Tiket"
                            >
                              <Trash2 className="w-4 h-4" />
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
              Halaman <strong className="text-slate-900">{page}</strong> dari{' '}
              <strong className="text-slate-900">{totalPages}</strong>
              {totalItems !== undefined && (
                <>
                  {' '}
                  • Total <strong className="text-slate-900">{totalItems}</strong> tiket
                </>
              )}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-bold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-bold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HRD PaperFormModal: Form E-Complaint & Klaim Ketidaksesuaian (6.6.1) */}
      <PaperFormModal
        open={formOpen}
        onClose={closeForm}
        toolbarTitle={
          editingId
            ? `Edit Tiket E-Complaint — ${editingNumber || 'EDIT'}`
            : 'Formulir E-Complaint & Klaim Ketidaksesuaian (6.6.1)'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.customerId || !draft.description.trim()) {
              toast.error('Customer dan Deskripsi Klaim wajib diisi');
              return;
            }
            saveMut.mutate();
          }}
          className="space-y-4"
        >
          <PaperFormHeader
            title="FORMULIR E-COMPLAINT & KLAIM KETIDAKSESUAIAN"
            subtitle={`MODUL 6.6 — ${editingId ? editingNumber || 'EDIT TIKET' : 'LAPORAN KELUHAN PELANGGAN'}`}
          />

          {/* Bagian A */}
          <div className="border border-black text-xs">
            <div className="bg-slate-100 border-b border-black px-3 py-1.5 font-extrabold uppercase tracking-wider text-slate-900">
              A. Identitas Customer, Produk &amp; Klasifikasi Klaim
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Customer *
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5 border-b sm:border-b-0 sm:border-r border-black">
                <select
                  required
                  disabled={Boolean(editingId)}
                  value={draft.customerId}
                  onChange={(e) => setDraft({ ...draft, customerId: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none bg-white font-semibold disabled:bg-slate-100 disabled:text-slate-600"
                >
                  <option value="">-- Pilih Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Produk Terkait
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5">
                <select
                  value={draft.itemId || ''}
                  onChange={(e) => setDraft({ ...draft, itemId: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none bg-white"
                >
                  <option value="">-- Pilih Produk --</option>
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      [{it.code}] {it.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Tanggal Komplain
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5 border-b sm:border-b-0 sm:border-r border-black">
                <input
                  type="date"
                  value={draft.complaintDate || todayStr()}
                  onChange={(e) => setDraft({ ...draft, complaintDate: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none font-mono"
                />
              </div>
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Prioritas
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5">
                <select
                  value={draft.priority || 'NORMAL'}
                  onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none bg-white font-bold"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Tipe Keluhan *
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5 border-b sm:border-b-0 sm:border-r border-black">
                <select
                  value={draft.complaintType}
                  onChange={(e) => setDraft({ ...draft, complaintType: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none bg-white font-semibold"
                >
                  {COMPLAINT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Usulan Solusi *
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5">
                <select
                  value={draft.proposedSolution}
                  onChange={(e) => setDraft({ ...draft, proposedSolution: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none bg-white font-semibold"
                >
                  {PROPOSED_SOLUTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Bagian B */}
          <div className="border border-black text-xs">
            <div className="bg-slate-100 border-b border-black px-3 py-1.5 font-extrabold uppercase tracking-wider text-slate-900">
              B. Detail Ketidaksesuaian, Bukti Foto &amp; Kronologi
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Qty Reject
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5 border-b sm:border-b-0 sm:border-r border-black">
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Qty Reject"
                  value={draft.rejectQty}
                  onChange={(e) => setDraft({ ...draft, rejectQty: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none font-mono text-right"
                />
              </div>
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Persentase Reject (%)
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  placeholder="%"
                  value={draft.percentReject ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      percentReject: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none font-mono text-right"
                />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Gejala / Symptom
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5 border-b sm:border-b-0 sm:border-r border-black">
                <input
                  type="text"
                  value={draft.symptom || ''}
                  onChange={(e) => setDraft({ ...draft, symptom: e.target.value })}
                  placeholder="Lem mengelupas / lebar tidak presisi..."
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none"
                />
              </div>
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Ditemukan Di
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5">
                <input
                  type="text"
                  value={draft.discoveredWhere || ''}
                  onChange={(e) => setDraft({ ...draft, discoveredWhere: e.target.value })}
                  placeholder="Incoming QC / Line Produksi Customer"
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Upload Bukti Foto
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5 border-b sm:border-b-0 sm:border-r border-black flex items-center gap-2 flex-wrap">
                <label className="px-2.5 py-1 border border-black bg-slate-50 hover:bg-slate-100 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5">
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{draft.evidencePhotoUrl ? 'Ganti Foto' : 'Upload Foto / PDF'}</span>
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleUploadEvidence} />
                </label>
                {draft.evidencePhotoUrl && (
                  <a
                    href={resolveSalesFileUrl(draft.evidencePhotoUrl) || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-blue-700 font-bold underline"
                  >
                    <ExternalLink className="w-3 h-3" /> Lihat Bukti
                  </a>
                )}
              </div>
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Disposisi Awal (Opsional)
              </div>
              <div className="col-span-12 sm:col-span-3 p-1.5">
                <select
                  value={draft.assignedDepartment || ''}
                  onChange={(e) => setDraft({ ...draft, assignedDepartment: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none bg-white"
                >
                  <option value="">-- Belum Didisposisi --</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-12 sm:col-span-3 bg-slate-50 p-2 font-bold uppercase border-b sm:border-b-0 sm:border-r border-black">
                Deskripsi Lengkap Keluhan *
              </div>
              <div className="col-span-12 sm:col-span-9 p-1.5">
                <textarea
                  rows={3}
                  required
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Jelaskan detail batch/lot, kronologi temuan, dan dampak di sisi customer..."
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none"
                />
              </div>
            </div>
          </div>

          {/* Signature & Tracking Block */}
          <div className="grid grid-cols-3 border border-black divide-x divide-black text-center text-xs">
            <div className="p-2.5 flex flex-col justify-between min-h-[92px]">
              <div className="font-bold uppercase text-[11px]">Dilaporkan Oleh (Sales)</div>
              <div className="pt-4 border-t border-dotted border-slate-400 mt-6 font-semibold text-slate-800">
                Sales / Customer Support
              </div>
            </div>
            <div className="p-2.5 flex flex-col justify-between min-h-[92px]">
              <div className="font-bold uppercase text-[11px]">Disposisi Internal (6.6.1)</div>
              <div className="my-1.5">
                {draft.assignedDepartment ? (
                  <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                    → {draft.assignedDepartment}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 italic">Menunggu Disposisi</span>
                )}
              </div>
              <div className="pt-2 border-t border-dotted border-slate-400 font-semibold text-slate-700">
                Divisi Terkait
              </div>
            </div>
            <div className="p-2.5 flex flex-col justify-between min-h-[92px]">
              <div className="font-bold uppercase text-[11px]">Corrective Action (6.6.2)</div>
              <div className="my-1.5">
                {editingRecord ? (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${statusTone(editingRecord.status)}`}>
                    {editingRecord.status}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 italic">OPEN</span>
                )}
              </div>
              <div className="pt-2 border-t border-dotted border-slate-400 font-semibold text-slate-700">
                QC / QA Verification
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-606" />

          <div className="flex justify-end gap-2 pt-2 print:hidden">
            <button
              type="button"
              onClick={closeForm}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Kirim E-Complaint</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Disposition Modal (6.6.1) */}
      {dispTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600" />
                6.6.1 Disposisi Tiket Internal
              </h3>
              <button type="button" onClick={() => setDispTarget(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-xl">
              <div>
                <strong>Tiket:</strong> {dispTarget.complaintNumber} — {dispTarget.customerName}
              </div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Disposisi ke Divisi *</label>
                <select
                  value={dispDept}
                  onChange={(e) => setDispDept(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Prioritas</label>
                  <select
                    value={dispPriority}
                    onChange={(e) => setDispPriority(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status Tiket</label>
                  <select
                    value={dispStatus}
                    onChange={(e) => setDispStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="IN_INVESTIGATION">IN_INVESTIGATION</option>
                    <option value="RESOLVED">RESOLVED</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Instruksi / Catatan Disposisi *</label>
                <textarea
                  rows={3}
                  value={dispNotes}
                  onChange={(e) => setDispNotes(e.target.value)}
                  placeholder="Mohon tim QC periksa batch lot terkait..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDispTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={disposeMut.isPending}
                onClick={() => disposeMut.mutate()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {disposeMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Disposisi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Corrective Action Modal (6.6.2) */}
      {corrTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-emerald-600" />
                6.6.2 Root Cause &amp; Corrective Action
              </h3>
              <button type="button" onClick={() => setCorrTarget(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-xl">
              <div>
                <strong>Tiket:</strong> {corrTarget.complaintNumber} — {corrTarget.customerName}
              </div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Akar Masalah (Root Cause) *</label>
                <textarea
                  rows={2}
                  value={rootCause}
                  onChange={(e) => setRootCause(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tindakan Perbaikan (Corrective Action) *</label>
                <textarea
                  rows={2}
                  value={correctiveAction}
                  onChange={(e) => setCorrectiveAction(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tindakan Pencegahan (Preventive Action)</label>
                <textarea
                  rows={2}
                  value={preventiveAction}
                  onChange={(e) => setPreventiveAction(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Keputusan Status</label>
                <select
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                >
                  <option value="APPROVED_RMA">APPROVED_RMA</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={correctiveMut.isPending}
                onClick={() => correctiveMut.mutate()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {correctiveMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Corrective Action</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Batalkan Tiket E-Complaint"
        message={`Yakin ingin membatalkan tiket ${deleteTarget?.complaintNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
