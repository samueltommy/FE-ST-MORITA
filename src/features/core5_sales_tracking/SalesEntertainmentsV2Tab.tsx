import React, { useState, useMemo } from 'react';
import {
  Plus,
  Upload,
  ExternalLink,
  Printer,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSalesEntertainmentsV2Api,
  createSalesEntertainmentV2Api,
  updateSalesEntertainmentV2Api,
  deleteSalesEntertainmentV2Api,
  approveSalesEntertainmentManagerApi,
  approveSalesEntertainmentFinanceApi,
  printSalesEntertainmentV2Api,
  uploadSalesDocumentApi,
  resolveSalesFileUrl,
  listSalesDropdownCustomersApi,
  extractSalesErrorMessage,
  SalesEntertainmentPayloadV2,
  SalesEntertainmentRecordV2,
} from '../../services/salesService';
import { formatIDR } from '../../utils/invoiceCalculator';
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

const emptyDraft = (): SalesEntertainmentPayloadV2 => ({
  customerId: '',
  customerName: '',
  entertainmentDate: todayStr(),
  location: '',
  attendees: '',
  purpose: '',
  estimatedAmount: 0,
  actualAmount: undefined,
  attachmentUrl: '',
});

export const SalesEntertainmentsV2Tab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canCreateEdit = isSuperAdmin || isExecutive || userDivision === 'SALES';
  const canApproveManager = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'SALES');
  const canApproveFinance = isSuperAdmin || isExecutive || userDivision === 'FINANCE';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDocNo, setEditingDocNo] = useState<string>('AUTO-ENT');
  const [draft, setDraft] = useState<SalesEntertainmentPayloadV2>(emptyDraft);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SalesEntertainmentRecordV2 | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesEntertainmentsV2', page, statusFilter],
    queryFn: () => listSalesEntertainmentsV2Api({ page, limit: 20, status: statusFilter }),
  });
  const list = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomers'],
    queryFn: listSalesDropdownCustomersApi,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesEntertainmentsV2'] });
    queryClient.invalidateQueries({ queryKey: ['financeEntertainments'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: SalesEntertainmentPayloadV2 = {
        ...draft,
        customerId: draft.customerId || null,
        actualAmount: draft.actualAmount !== undefined && draft.actualAmount !== null ? Number(draft.actualAmount) : null,
        attachmentUrl: draft.attachmentUrl || null,
      };
      if (editingId) return updateSalesEntertainmentV2Api(editingId, payload);
      return createSalesEntertainmentV2Api(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Pengajuan entertain diperbarui' : 'Pengajuan entertain berhasil dikirim');
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setDraft(emptyDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan pengajuan entertain')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSalesEntertainmentV2Api(id),
    onSuccess: () => {
      toast.success('Pengajuan entertain dibatalkan');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus pengajuan entertain')),
  });

  const approveMgrMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      approveSalesEntertainmentManagerApi(id, action),
    onSuccess: () => {
      toast.success('Approval Manager Marketing berhasil');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal approval manager')),
  });

  const approveFinMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      approveSalesEntertainmentFinanceApi(id, action),
    onSuccess: () => {
      toast.success('Approval Finance berhasil');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal approval finance')),
  });

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadSalesDocumentApi('entertainment_receipt', file);
      setDraft((prev) => ({ ...prev, attachmentUrl: uploaded.fileUrl }));
      toast.success(`Nota (${uploaded.fileName}) berhasil diunggah`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, 'Gagal upload nota entertain'));
    } finally {
      setUploading(false);
    }
  };

  const openEdit = (row: SalesEntertainmentRecordV2) => {
    setEditingId(row.id);
    setEditingDocNo(row.documentNumber);
    setDraft({
      customerId: row.customerId || '',
      customerName: row.customerName,
      entertainmentDate: row.entertainmentDate,
      location: row.location,
      attendees: row.attendees || '',
      purpose: row.purpose,
      estimatedAmount: row.estimatedAmount,
      actualAmount: row.actualAmount ?? undefined,
      attachmentUrl: row.attachmentUrl || '',
    });
    setFormOpen(true);
  };

  const badgeTone = (st: string) => {
    const s = st.toUpperCase();
    if (s === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
    if (s === 'REJECTED') return 'bg-rose-100 text-rose-800';
    return 'bg-amber-100 text-amber-800';
  };

  const totalEstSum = useMemo(() => list.reduce((s, r) => s + Number(r.estimatedAmount || 0), 0), [list]);
  const totalActSum = useMemo(() => list.reduce((s, r) => s + Number(r.actualAmount || 0), 0), [list]);

  const excelColumns: ExcelColumn<SalesEntertainmentRecordV2>[] = [
    { key: 'documentNumber', header: 'No. Dokumen', mono: true, getValue: (r) => r.documentNumber },
    { key: 'entertainmentDate', header: 'Tanggal', mono: true, getValue: (r) => r.entertainmentDate },
    { key: 'employeeName', header: 'Pemohon (Sales)', getValue: (r) => r.employeeName || '-' },
    { key: 'customerName', header: 'Customer', minWidth: 'min-w-[180px]', getValue: (r) => r.customerName },
    { key: 'location', header: 'Lokasi', minWidth: 'min-w-[150px]', getValue: (r) => r.location },
    { key: 'attendees', header: 'Peserta / Tamu', minWidth: 'min-w-[150px]', getValue: (r) => r.attendees || '-' },
    { key: 'purpose', header: 'Tujuan', minWidth: 'min-w-[200px]', getValue: (r) => r.purpose },
    {
      key: 'estimatedAmount',
      header: 'Estimasi (IDR)',
      align: 'right',
      mono: true,
      getValue: (r) => r.estimatedAmount,
      render: (r) => formatIDR(r.estimatedAmount),
      footer: formatIDR(totalEstSum),
    },
    {
      key: 'actualAmount',
      header: 'Realisasi (IDR)',
      align: 'right',
      mono: true,
      getValue: (r) => r.actualAmount ?? 0,
      render: (r) => (r.actualAmount != null ? <span className="font-bold text-emerald-700">{formatIDR(r.actualAmount)}</span> : '-'),
      footer: <span className="text-emerald-700">{formatIDR(totalActSum)}</span>,
    },
    {
      key: 'managerStatus',
      header: 'Acc Manager Mkt',
      align: 'center',
      getValue: (r) => r.managerStatus,
      render: (r) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(r.managerStatus)}`}>{r.managerStatus}</span>,
    },
    {
      key: 'financeStatus',
      header: 'Acc Finance',
      align: 'center',
      getValue: (r) => r.financeStatus,
      render: (r) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(r.financeStatus)}`}>{r.financeStatus}</span>,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (row) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => printSalesEntertainmentV2Api(row.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak"><Printer className="w-3.5 h-3.5" /></button>
          {canCreateEdit && row.status === 'PENDING' && <button onClick={() => openEdit(row)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
          {(canCreateEdit || canApproveFinance) && <button onClick={() => setDeleteTarget(row)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
        </div>
      ),
    },
  ];

  // Full-page Excel Worksheet Form
  if (formOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => { setFormOpen(false); setEditingId(null); }}
        docTitle={editingId ? editingDocNo : 'AUTO-ENT'}
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{editingId ? 'EDIT ENTERTAIN' : 'BARU'}</span>}
        formCode="FORM PENGAJUAN ENTERTAIN SALES (6.4)"
        sheetTitle={editingId ? `Edit Entertain Sales — ${editingDocNo}` : 'Form Pengajuan Entertain Sales Baru'}
        modeHint="Worksheet Pengajuan Entertain"
        actions={
          <>
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => {
                if (!draft.customerName.trim() || !draft.location.trim() || !draft.purpose.trim()) {
                  return toast.error('Customer, Lokasi, dan Tujuan wajib diisi');
                }
                saveMut.mutate();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
            >
              {saveMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Pengajuan</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Customer (Master)</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={draft.customerId || ''}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const c = customers.find((x) => x.id === cid);
                      setDraft({ ...draft, customerId: cid, customerName: c?.name || draft.customerName });
                    }}
                    className={EXCEL_CELL.input}
                  >
                    <option value="">-- Input Manual --</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
                <td className={`${EXCEL_CELL.label} w-48`}>Nama Customer *</td>
                <td className={EXCEL_CELL.value}><input type="text" value={draft.customerName} onChange={(e) => setDraft({ ...draft, customerName: e.target.value })} className={`${EXCEL_CELL.input} font-bold`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Tanggal Entertain *</td>
                <td className={EXCEL_CELL.value}><input type="date" value={draft.entertainmentDate} onChange={(e) => setDraft({ ...draft, entertainmentDate: e.target.value })} className={EXCEL_CELL.input} /></td>
                <td className={EXCEL_CELL.label}>Lokasi / Tempat *</td>
                <td className={EXCEL_CELL.value}><input type="text" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} placeholder="Restoran / Hotel / Golf..." className={EXCEL_CELL.input} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Estimasi Biaya (IDR) *</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={draft.estimatedAmount} onChange={(e) => setDraft({ ...draft, estimatedAmount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right font-bold`} /></td>
                <td className={EXCEL_CELL.label}>Realisasi / Actual (IDR)</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={draft.actualAmount ?? ''} onChange={(e) => setDraft({ ...draft, actualAmount: e.target.value === '' ? undefined : Number(e.target.value) })} className={`${EXCEL_CELL.input} font-mono text-right`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Peserta / Tamu</td>
                <td className={EXCEL_CELL.value}><input type="text" value={draft.attendees || ''} onChange={(e) => setDraft({ ...draft, attendees: e.target.value })} placeholder="Bpk. A (Purchasing), Ibu B..." className={EXCEL_CELL.input} /></td>
                <td className={EXCEL_CELL.label}>Lampiran Nota / Struk</td>
                <td className="px-3 py-2 bg-white border border-slate-300">
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                      {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{draft.attachmentUrl ? 'Ganti Nota' : 'Upload Nota'}</span>
                      <input type="file" className="hidden" onChange={handleUploadReceipt} />
                    </label>
                    {draft.attachmentUrl && (
                      <a href={resolveSalesFileUrl(draft.attachmentUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-600 text-xs font-bold underline">Lihat</a>
                    )}
                  </div>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Tujuan &amp; Agenda *</td>
                <td className={EXCEL_CELL.value} colSpan={3}><textarea rows={3} value={draft.purpose} onChange={(e) => setDraft({ ...draft, purpose: e.target.value })} className={EXCEL_CELL.input} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
          <option value="ALL">Semua Status</option>
          <option value="PENDING">PENDING</option>
          <option value="APPROVED">APPROVED</option>
          <option value="REJECTED">REJECTED</option>
        </select>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('sales-entertainments', excelColumns.filter((c) => c.key !== 'actions'), list)}
            exportDisabled={list.length === 0}
          />
          {canCreateEdit && (
            <button
              onClick={() => { setEditingId(null); setEditingDocNo('AUTO-ENT'); setDraft(emptyDraft()); setFormOpen(true); }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Ajukan Entertain
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Pengajuan Entertain Sales — Tabel Excel"
          columns={excelColumns}
          rows={list}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada pengajuan entertain sales."
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'entertain',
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
                  <th className="px-3.5 py-2.5 border-r border-slate-200">No. Dok &amp; Tanggal</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Pemohon &amp; Customer</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Lokasi &amp; Tujuan</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Estimasi / Aktual</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Acc Manager Mkt</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Acc Finance</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Entertain Sales...</td></tr>
                ) : list.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-slate-400">Belum ada pengajuan entertain sales.</td></tr>
                ) : (
                  list.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                        <div className="font-mono font-bold text-blue-700">{row.documentNumber}</div>
                        <div className="text-xs text-slate-500">{row.entertainmentDate}</div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200">
                        <div className="font-semibold text-slate-900">{row.customerName}</div>
                        <div className="text-xs text-slate-500">Sales: {row.employeeName}</div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 max-w-xs">
                        <div className="font-medium text-slate-800">{row.location}</div>
                        <div className="text-xs text-slate-500 truncate">{row.purpose}</div>
                        {row.attachmentUrl && (
                          <a href={resolveSalesFileUrl(row.attachmentUrl) || '#'} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 font-bold hover:underline">
                            <ExternalLink className="w-3 h-3" /> Nota
                          </a>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-slate-900">{formatIDR(row.estimatedAmount)}</div>
                        {row.actualAmount != null && <div className="text-xs text-emerald-700">Akt: {formatIDR(row.actualAmount)}</div>}
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(row.managerStatus)}`}>{row.managerStatus}</span>
                        {canApproveManager && row.managerStatus === 'PENDING' && (
                          <div className="flex justify-center gap-1">
                            <button onClick={() => approveMgrMut.mutate({ id: row.id, action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">Approve</button>
                            <button onClick={() => approveMgrMut.mutate({ id: row.id, action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Reject</button>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(row.financeStatus)}`}>{row.financeStatus}</span>
                        {canApproveFinance && row.financeStatus === 'PENDING' && (
                          <div className="flex justify-center gap-1">
                            <button onClick={() => approveFinMut.mutate({ id: row.id, action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold cursor-pointer">Approve</button>
                            <button onClick={() => approveFinMut.mutate({ id: row.id, action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Reject</button>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => printSalesEntertainmentV2Api(row.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak"><Printer className="w-3.5 h-3.5" /></button>
                          {canCreateEdit && row.status === 'PENDING' && <button onClick={() => openEdit(row)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
                          {(canCreateEdit || canApproveFinance) && <button onClick={() => setDeleteTarget(row)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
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

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Pengajuan Entertain"
        message={`Yakin ingin membatalkan pengajuan ${deleteTarget?.documentNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
