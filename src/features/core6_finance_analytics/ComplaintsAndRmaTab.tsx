import React, { useState, useMemo } from 'react';
import {
  Plus,
  CheckCircle2,
  XCircle,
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
  listFinanceRmaApi,
  createFinanceRmaApi,
  updateFinanceRmaApi,
  deleteFinanceRmaApi,
  approveRmaQcApi,
  approveRmaFinanceApi,
  listMdmItemsApi,
  listFinanceInvoicesApi,
  listSupplierInvoicesApi,
  printFinanceHtmlReport,
  extractFinanceErrorMessage,
  FinanceRmaRecord,
  FinanceRmaPayload,
} from '../../services/financeService';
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

const emptyRma = (): FinanceRmaPayload => ({
  noteType: 'CREDIT_NOTE',
  complaintId: '',
  salesInvoiceId: '',
  supplierInvoiceId: '',
  itemId: '',
  returnQty: 1,
  unitPrice: 0,
  amount: 0,
  returnToStock: true,
  rackNumber: 'RMA-HOLD',
  reason: '',
});

export const ComplaintsAndRmaTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canMutateRma = isSuperAdmin || isExecutive || userDivision === 'FINANCE';
  const canApproveRmaQc = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'PRODUKSI_QC');
  const canApproveRmaFinance = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'FINANCE');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  // Shared lookups
  const { data: mdmItems = [] } = useQuery({ queryKey: ['mdmItemsDropdown'], queryFn: listMdmItemsApi });
  const { data: arInvoicesRes } = useQuery({
    queryKey: ['financeInvoicesDropdown'],
    queryFn: () => listFinanceInvoicesApi({ page: 1, limit: 100 }),
  });
  const arInvoices = arInvoicesRes?.data || [];
  const { data: apInvoicesRes } = useQuery({
    queryKey: ['financeSupplierInvoicesDropdown'],
    queryFn: () => listSupplierInvoicesApi({ page: 1, limit: 100 }),
  });
  const apInvoices = apInvoicesRes?.data || [];

  // RMA / Credit Note / Debit Note state
  const [rPage, setRPage] = useState(1);
  const [rTypeFilter, setRTypeFilter] = useState('ALL');
  const [rStatusFilter, setRStatusFilter] = useState('ALL');
  const [rAdding, setRAdding] = useState(false);
  const [rEditingRecord, setREditingRecord] = useState<FinanceRmaRecord | null>(null);
  const [rDraft, setRDraft] = useState<FinanceRmaPayload>(emptyRma);
  const [rVoidTarget, setRVoidTarget] = useState<FinanceRmaRecord | null>(null);

  const rEditingId = rEditingRecord?.id ?? null;

  const { data: rmaRes, isLoading: isLoadingRma } = useQuery({
    queryKey: ['financeRma', rPage, rTypeFilter, rStatusFilter],
    queryFn: () => listFinanceRmaApi({ page: rPage, limit: 20, noteType: rTypeFilter, status: rStatusFilter }),
  });
  const rmaList = rmaRes?.data || [];
  const rTotalPages = rmaRes?.meta?.totalPages || rmaRes?.meta?.total_pages || 1;
  const rTotalItems = rmaRes?.meta?.total ?? rmaRes?.meta?.totalItems;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['financeRma'] });
    queryClient.invalidateQueries({ queryKey: ['financeInvoices'] });
    queryClient.invalidateQueries({ queryKey: ['financeSupplierInvoices'] });
    queryClient.invalidateQueries({ queryKey: ['financeArSummary'] });
    queryClient.invalidateQueries({ queryKey: ['financeApSummary'] });
  };

  const createRmaMut = useMutation({
    mutationFn: (p: FinanceRmaPayload) => createFinanceRmaApi(p),
    onSuccess: () => {
      toast.success('RMA / Credit-Debit Note berhasil dibuat');
      setRAdding(false);
      setRDraft(emptyRma());
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractFinanceErrorMessage(e, 'Gagal membuat RMA')),
  });

  const updateRmaMut = useMutation({
    mutationFn: ({ id, p }: { id: string; p: Partial<FinanceRmaPayload> }) => updateFinanceRmaApi(id, p),
    onSuccess: () => {
      toast.success('RMA berhasil diperbarui');
      setREditingRecord(null);
      setRDraft(emptyRma());
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractFinanceErrorMessage(e, 'Gagal memperbarui RMA')),
  });

  const deleteRmaMut = useMutation({
    mutationFn: (id: string) => deleteFinanceRmaApi(id),
    onSuccess: () => {
      toast.success('RMA di-void & saldo AR/AP + stok dikembalikan (reversal)');
      setRVoidTarget(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractFinanceErrorMessage(e, 'Gagal membatalkan RMA')),
  });

  const approveRmaQcMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) => approveRmaQcApi(id, action),
    onSuccess: () => {
      toast.success('Approval QC untuk RMA berhasil diproses');
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractFinanceErrorMessage(e, 'Gagal approval QC')),
  });

  const approveRmaFinMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) => approveRmaFinanceApi(id, action),
    onSuccess: () => {
      toast.success('Approval Finance untuk RMA berhasil diproses');
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractFinanceErrorMessage(e, 'Gagal approval Finance')),
  });

  const renderBadge = (status: string) => {
    const s = (status || 'PENDING').toUpperCase();
    if (s === 'APPROVED' || s === 'APPLIED') {
      return <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">{s}</span>;
    }
    if (s === 'REJECTED' || s === 'CANCELLED' || s === 'VOID') {
      return <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">{s}</span>;
    }
    return <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">{s}</span>;
  };

  const saveRma = () => {
    if (rDraft.noteType === 'CREDIT_NOTE' && !rDraft.salesInvoiceId) {
      return toast.error('Sales Invoice wajib dipilih untuk Credit Note (AR)');
    }
    if (rDraft.noteType === 'DEBIT_NOTE' && !rDraft.supplierInvoiceId) {
      return toast.error('Supplier Invoice wajib dipilih untuk Debit Note (AP)');
    }
    const payload: FinanceRmaPayload = {
      ...rDraft,
      complaintId: null,
      salesInvoiceId: rDraft.noteType === 'CREDIT_NOTE' ? rDraft.salesInvoiceId || null : null,
      supplierInvoiceId: rDraft.noteType === 'DEBIT_NOTE' ? rDraft.supplierInvoiceId || null : null,
      itemId: rDraft.itemId || null,
      rackNumber: rDraft.returnToStock ? rDraft.rackNumber || 'RMA-HOLD' : null,
    };
    if (rEditingId) updateRmaMut.mutate({ id: rEditingId, p: payload });
    else createRmaMut.mutate(payload);
  };

  const startEditRma = (r: FinanceRmaRecord) => {
    setRAdding(false);
    setREditingRecord(r);
    setRDraft({
      noteType: r.noteType,
      complaintId: r.complaintId || '',
      salesInvoiceId: r.salesInvoiceId || '',
      supplierInvoiceId: r.supplierInvoiceId || '',
      itemId: r.itemId || '',
      returnQty: r.returnQty,
      unitPrice: r.unitPrice,
      amount: r.amount,
      returnToStock: r.returnToStock,
      rackNumber: r.rackNumber || 'RMA-HOLD',
      reason: r.reason || '',
    });
  };

  const totalRmaAmount = useMemo(
    () => rmaList.reduce((sum, r) => sum + Number(r.amount || 0), 0),
    [rmaList]
  );

  const rmaExcelColumns: ExcelColumn<FinanceRmaRecord>[] = [
    { key: 'rmaNumber', header: 'No. RMA', mono: true, getValue: (r) => r.rmaNumber || '-' },
    {
      key: 'noteType',
      header: 'Tipe Note',
      getValue: (r) => r.noteType,
      render: (r) => (
        <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${r.noteType === 'CREDIT_NOTE' ? 'bg-blue-100 text-blue-700' : 'bg-indigo-100 text-indigo-700'}`}>
          {r.noteType}
        </span>
      ),
    },
    { key: 'invoiceNumber', header: 'No. Invoice', mono: true, getValue: (r) => r.invoiceNumber || '-' },
    { key: 'itemName', header: 'Item Barang', minWidth: 'min-w-[160px]', getValue: (r) => r.itemName || '-' },
    { key: 'returnQty', header: 'Qty Retur', align: 'right', mono: true, getValue: (r) => r.returnQty ?? 0 },
    {
      key: 'unitPrice',
      header: 'Harga Satuan',
      align: 'right',
      mono: true,
      getValue: (r) => Number(r.unitPrice || 0),
      render: (r) => formatIDR(r.unitPrice),
    },
    {
      key: 'amount',
      header: 'Nominal CN/DN',
      align: 'right',
      mono: true,
      getValue: (r) => Number(r.amount || 0),
      render: (r) => <span className="font-bold text-emerald-700">{formatIDR(r.amount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalRmaAmount)}</span>,
    },
    {
      key: 'returnToStock',
      header: 'Stok / Rak',
      getValue: (r) => (r.returnToStock ? `Stok -> ${r.rackNumber || 'RMA-HOLD'}` : 'Non-Stock'),
    },
    { key: 'qcStatus', header: 'Approve QC', align: 'center', getValue: (r) => r.qcStatus, render: (r) => renderBadge(r.qcStatus) },
    { key: 'financeStatus', header: 'Approve Finance', align: 'center', getValue: (r) => r.financeStatus, render: (r) => renderBadge(r.financeStatus) },
    { key: 'status', header: 'Status', align: 'center', getValue: (r) => r.status, render: (r) => renderBadge(r.status) },
    { key: 'reason', header: 'Alasan', minWidth: 'min-w-[180px]', getValue: (r) => r.reason || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => {
        const isVoid = r.status === 'CANCELLED' || r.status === 'VOID';
        return (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                printFinanceHtmlReport(`/finance/rma/${r.id}/print`).catch((e) =>
                  toast.error(e?.message || 'Gagal mencetak Credit/Debit Note')
                )
              }
              title="Cetak Credit/Debit Note"
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            {canMutateRma && r.status === 'PENDING' && (
              <button
                type="button"
                onClick={() => startEditRma(r)}
                title="Edit RMA"
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {canMutateRma && !isVoid && (
              <button
                type="button"
                onClick={() => setRVoidTarget(r)}
                title="Void / Reversal"
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  if (canMutateRma && (rAdding || rEditingRecord)) {
    const isNew = rAdding && !rEditingRecord;
    return (
      <ExcelWorksheetShell
        onBack={() => { setRAdding(false); setREditingRecord(null); setRDraft(emptyRma()); }}
        docTitle={isNew ? 'AUTO-RMA' : rEditingRecord?.rmaNumber || 'EDIT-RMA'}
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{isNew ? 'BARU' : 'EDIT'}</span>}
        formCode="FORM RMA — CREDIT NOTE (AR) / DEBIT NOTE (AP)"
        sheetTitle={isNew ? 'Buat RMA / Credit Note / Debit Note Baru' : `Edit RMA ${rEditingRecord?.rmaNumber}`}
        modeHint="Worksheet Retur & Penyesuaian Saldo AR/AP"
        actions={
          <>
            <button
              type="button"
              onClick={() => { setRAdding(false); setREditingRecord(null); setRDraft(emptyRma()); }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              onClick={saveRma}
              disabled={createRmaMut.isPending || updateRmaMut.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {createRmaMut.isPending || updateRmaMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan RMA / CN / DN</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Tipe Note *</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={rDraft.noteType}
                    onChange={(e) => setRDraft({ ...rDraft, noteType: e.target.value as 'CREDIT_NOTE' | 'DEBIT_NOTE' })}
                    className={`${EXCEL_CELL.input} font-bold`}
                  >
                    <option value="CREDIT_NOTE">CREDIT_NOTE (Potong AR)</option>
                    <option value="DEBIT_NOTE">DEBIT_NOTE (Potong AP)</option>
                  </select>
                </td>
                <td className={`${EXCEL_CELL.label} w-48`}>
                  {rDraft.noteType === 'CREDIT_NOTE' ? 'Sales Invoice (AR) *' : 'Supplier Invoice (AP) *'}
                </td>
                <td className={EXCEL_CELL.value}>
                  {rDraft.noteType === 'CREDIT_NOTE' ? (
                    <select
                      value={rDraft.salesInvoiceId || ''}
                      onChange={(e) => setRDraft({ ...rDraft, salesInvoiceId: e.target.value })}
                      className={EXCEL_CELL.input}
                    >
                      <option value="">-- Pilih Sales Invoice (AR) --</option>
                      {arInvoices.map((inv) => <option key={inv.id} value={inv.id}>{inv.invoiceNumber} — {inv.customerName}</option>)}
                    </select>
                  ) : (
                    <select
                      value={rDraft.supplierInvoiceId || ''}
                      onChange={(e) => setRDraft({ ...rDraft, supplierInvoiceId: e.target.value })}
                      className={EXCEL_CELL.input}
                    >
                      <option value="">-- Pilih Supplier Invoice (AP) --</option>
                      {apInvoices.map((inv) => <option key={inv.id} value={inv.id}>{inv.invoiceNumber} — {inv.supplierName}</option>)}
                    </select>
                  )}
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Item Barang</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <select
                    value={rDraft.itemId || ''}
                    onChange={(e) => {
                      const it = mdmItems.find((m) => m.id === e.target.value);
                      const unitPrice = it ? it.sellingPrice : rDraft.unitPrice;
                      setRDraft({ ...rDraft, itemId: e.target.value, unitPrice, amount: rDraft.returnQty * unitPrice });
                    }}
                    className={EXCEL_CELL.input}
                  >
                    <option value="">-- Pilih Item --</option>
                    {mdmItems.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Qty Retur</td>
                <td className={EXCEL_CELL.value}>
                  <input
                    type="number"
                    value={rDraft.returnQty}
                    onChange={(e) => {
                      const qty = Number(e.target.value);
                      setRDraft({ ...rDraft, returnQty: qty, amount: qty * rDraft.unitPrice });
                    }}
                    className={`${EXCEL_CELL.input} font-mono text-right`}
                  />
                </td>
                <td className={EXCEL_CELL.label}>Harga Satuan (IDR)</td>
                <td className={EXCEL_CELL.value}>
                  <input
                    type="number"
                    value={rDraft.unitPrice}
                    onChange={(e) => {
                      const price = Number(e.target.value);
                      setRDraft({ ...rDraft, unitPrice: price, amount: rDraft.returnQty * price });
                    }}
                    className={`${EXCEL_CELL.input} font-mono text-right`}
                  />
                </td>
              </tr>
              <tr>
                <td className={`${EXCEL_CELL.label} bg-emerald-50 text-emerald-900`}>Nominal Credit/Debit Note</td>
                <td className={EXCEL_CELL.value}>
                  <input
                    type="number"
                    value={rDraft.amount}
                    onChange={(e) => setRDraft({ ...rDraft, amount: Number(e.target.value) })}
                    className={`${EXCEL_CELL.input} font-mono text-right font-black text-emerald-700 bg-emerald-50/40`}
                  />
                </td>
                <td className={EXCEL_CELL.label}>Pengembalian Stok &amp; Rak</td>
                <td className="px-3 py-2 bg-white border border-slate-300">
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rDraft.returnToStock}
                        onChange={(e) => setRDraft({ ...rDraft, returnToStock: e.target.checked })}
                      />
                      <span>Return to Stock</span>
                    </label>
                    {rDraft.returnToStock && (
                      <input
                        type="text"
                        placeholder="RMA-HOLD"
                        value={rDraft.rackNumber || ''}
                        onChange={(e) => setRDraft({ ...rDraft, rackNumber: e.target.value })}
                        className="px-2.5 py-1 rounded border border-slate-300 text-xs font-mono w-36"
                      />
                    )}
                  </div>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Alasan Credit / Debit Note</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <input
                    type="text"
                    placeholder="Alasan penerbitan Credit/Debit Note..."
                    value={rDraft.reason}
                    onChange={(e) => setRDraft({ ...rDraft, reason: e.target.value })}
                    className={EXCEL_CELL.input}
                  />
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
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select value={rTypeFilter} onChange={(e) => { setRTypeFilter(e.target.value); setRPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white">
            <option value="ALL">Semua Tipe Note</option>
            <option value="CREDIT_NOTE">CREDIT_NOTE (Potong AR)</option>
            <option value="DEBIT_NOTE">DEBIT_NOTE (Potong AP)</option>
          </select>
          <select value={rStatusFilter} onChange={(e) => { setRStatusFilter(e.target.value); setRPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white">
            <option value="ALL">Semua Status</option>
            <option value="PENDING">PENDING</option>
            <option value="APPLIED">APPLIED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() =>
              exportExcelCsv(
                'rma-credit-debit-note',
                rmaExcelColumns.filter((c) => c.key !== 'actions'),
                rmaList
              )
            }
            exportDisabled={rmaList.length === 0}
          />
          {canMutateRma && (
            <button
              type="button"
              onClick={() => { setREditingRecord(null); setRDraft(emptyRma()); setRAdding(true); }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> <span>+ Tambah RMA / CN / DN</span>
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="RMA & Credit Note (AR) / Debit Note (AP) — Tabel Excel"
          subtitle="Seluruh kolom retur, nominal CN/DN, stok & status approval terpisah rapi"
          columns={rmaExcelColumns}
          rows={rmaList}
          rowKey={(r) => r.id}
          isLoading={isLoadingRma}
          emptyText="Belum ada data RMA / Credit Note / Debit Note."
          footerLabel="TOTAL"
          pagination={{
            page: rPage,
            totalPages: rTotalPages,
            totalItems: rTotalItems,
            unitLabel: 'RMA',
            onPrev: () => setRPage((p) => Math.max(1, p - 1)),
            onNext: () => setRPage((p) => p + 1),
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                  <th className="px-3.5 py-2.5 border-r border-slate-200">No. RMA &amp; Tipe</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">No. Invoice</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Item &amp; Qty Retur</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Nominal &amp; Stok</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Approve QC</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Approve Finance</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoadingRma ? (
                  <tr><td colSpan={8} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat RMA / Credit-Debit Note...</td></tr>
                ) : rmaList.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-slate-400">Belum ada data RMA / Credit Note / Debit Note.</td></tr>
                ) : (
                  rmaList.map((r) => {
                    const isVoid = r.status === 'CANCELLED' || r.status === 'VOID';
                    return (
                      <tr key={r.id} className={`hover:bg-slate-50/80 transition-colors ${isVoid ? 'opacity-60' : ''}`}>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-800">{r.rmaNumber}</div>
                          <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${r.noteType === 'CREDIT_NOTE' ? 'bg-blue-100 text-blue-700' : 'bg-indigo-100 text-indigo-700'}`}>
                            {r.noteType}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200">
                          <div className="font-mono font-semibold">{r.invoiceNumber || '-'}</div>
                          {r.reason && <div className="text-xs text-slate-500 truncate max-w-[180px]">{r.reason}</div>}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200">
                          <div>{r.itemName || '-'}</div>
                          <div className="text-xs font-mono text-slate-500">Qty: {r.returnQty} × {formatIDR(r.unitPrice)}</div>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-right whitespace-nowrap">
                          <div className="font-mono font-bold text-emerald-700">{formatIDR(r.amount)}</div>
                          <div className="text-xs text-slate-400">{r.returnToStock ? `Stok → ${r.rackNumber}` : 'Non-Stock'}</div>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                          <div>{renderBadge(r.qcStatus)}</div>
                          {canApproveRmaQc && r.qcStatus === 'PENDING' && !isVoid && (
                            <div className="inline-flex gap-1">
                              <button type="button" onClick={() => approveRmaQcMut.mutate({ id: r.id, action: 'APPROVE' })} className="p-1 rounded bg-emerald-600 text-white cursor-pointer" title="Approve QC"><CheckCircle2 className="w-3.5 h-3.5" /></button>
                              <button type="button" onClick={() => approveRmaQcMut.mutate({ id: r.id, action: 'REJECT' })} className="p-1 rounded bg-rose-600 text-white cursor-pointer" title="Reject QC"><XCircle className="w-3.5 h-3.5" /></button>
                            </div>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                          <div>{renderBadge(r.financeStatus)}</div>
                          {canApproveRmaFinance && r.financeStatus === 'PENDING' && !isVoid && (
                            <div className="inline-flex gap-1">
                              <button type="button" onClick={() => approveRmaFinMut.mutate({ id: r.id, action: 'APPROVE' })} className="p-1 rounded bg-emerald-600 text-white cursor-pointer" title="Approve Finance"><CheckCircle2 className="w-3.5 h-3.5" /></button>
                              <button type="button" onClick={() => approveRmaFinMut.mutate({ id: r.id, action: 'REJECT' })} className="p-1 rounded bg-rose-600 text-white cursor-pointer" title="Reject Finance"><XCircle className="w-3.5 h-3.5" /></button>
                            </div>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-center">{renderBadge(r.status)}</td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => printFinanceHtmlReport(`/finance/rma/${r.id}/print`).catch((e) => toast.error(e?.message || 'Gagal mencetak Credit/Debit Note'))}
                              title="Cetak Credit/Debit Note"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {canMutateRma && r.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => startEditRma(r)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canMutateRma && !isVoid && (
                              <button type="button" onClick={() => setRVoidTarget(r)} title="Void / Reversal" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
                                <Trash2 className="w-4 h-4" />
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
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>Halaman <strong>{rPage}</strong> dari <strong>{rTotalPages}</strong></span>
            <div className="flex gap-1.5">
              <button type="button" disabled={rPage <= 1} onClick={() => setRPage((p) => Math.max(1, p - 1))} className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer">Prev</button>
              <button type="button" disabled={rPage >= rTotalPages} onClick={() => setRPage((p) => p + 1)} className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer">Next</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(rVoidTarget)}
        title="Batalkan / Void RMA & Reversal Saldo?"
        message={`Anda yakin ingin membatalkan ${rVoidTarget?.rmaNumber || ''}? Saldo AR/AP dan penyesuaian stok gudang akan otomatis dibalikkan (reversal).`}
        confirmLabel="Ya, Void & Reversal"
        variant="danger"
        loading={deleteRmaMut.isPending}
        onConfirm={() => rVoidTarget && deleteRmaMut.mutate(rVoidTarget.id)}
        onCancel={() => setRVoidTarget(null)}
      />
    </div>
  );
};
