import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Save,
  X,
  Printer,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Loader2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSalesQuotationsApi,
  createSalesQuotationApi,
  updateSalesQuotationApi,
  deleteSalesQuotationApi,
  confirmQuotationManagerApi,
  confirmQuotationCostControlApi,
  printSalesQuotationApi,
  listSalesDropdownCustomersApi,
  listSalesDropdownItemsApi,
  listSalesDropdownEmployeesApi,
  extractSalesErrorMessage,
  SalesQuotationRecord,
  SalesQuotationPayload,
  QuotationItemPayload,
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

const addDaysStr = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

const emptyQuotationDraft = (): SalesQuotationPayload => ({
  customerId: '',
  salesPersonId: '',
  date: todayStr(),
  validUntilDate: addDaysStr(14),
  currency: 'IDR',
  paymentTerm: 'NET 30',
  deliveryTerm: 'FRANCO PABRIK',
  taxIncluded: false,
  taxRate: 11,
  freightCost: 0,
  notes: '',
  items: [{ itemId: '', qty: 1, unitPrice: 0, discountPercent: 0, hppUnitCost: 0 }],
});

export const QuotationsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision, hasPermission } = useRBAC();

  const canCreateEdit = isSuperAdmin || isExecutive || userDivision === 'SALES';
  const canConfirmManager = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'SALES');
  const canConfirmCostControl =
    isSuperAdmin || isExecutive || userDivision === 'FINANCE' || hasPermission('cost_control:margin:approve');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNumber, setEditingNumber] = useState<string>('AUTO-QUO');
  const [draft, setDraft] = useState<SalesQuotationPayload>(emptyQuotationDraft);
  const [deleteTarget, setDeleteTarget] = useState<SalesQuotationRecord | null>(null);

  const [approvalModal, setApprovalModal] = useState<{
    quotation: SalesQuotationRecord;
    stage: 'MANAGER' | 'COST_CONTROL';
    action: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [creditOverride, setCreditOverride] = useState('');

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesQuotations', page, search, statusFilter],
    queryFn: () =>
      listSalesQuotationsApi({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
      }),
  });
  const quotations = res?.data || [];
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
  const { data: salesEmployees = [] } = useQuery({
    queryKey: ['salesDropdownEmployees'],
    queryFn: listSalesDropdownEmployeesApi,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesQuotations'] });
    queryClient.invalidateQueries({ queryKey: ['quotations'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const cleanItems = draft.items.filter((i) => i.itemId);
      if (cleanItems.length === 0) throw new Error('Minimal 1 item produk harus dipilih');
      const payload: SalesQuotationPayload = {
        ...draft,
        salesPersonId: draft.salesPersonId || undefined,
        items: cleanItems,
      };
      if (editingId) return updateSalesQuotationApi(editingId, payload);
      return createSalesQuotationApi(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Quotation berhasil diperbarui' : 'Quotation baru berhasil dibuat');
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setDraft(emptyQuotationDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan quotation')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSalesQuotationApi(id),
    onSuccess: () => {
      toast.success('Quotation berhasil dibatalkan/dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus quotation')),
  });

  const approvalMut = useMutation({
    mutationFn: async () => {
      if (!approvalModal) return;
      const { quotation, stage, action } = approvalModal;
      if (stage === 'MANAGER') {
        return confirmQuotationManagerApi(quotation.id, { action, notes: approvalNotes || undefined });
      }
      return confirmQuotationCostControlApi(quotation.id, {
        action,
        notes: approvalNotes || undefined,
        costControlNotes: approvalNotes || undefined,
        adjustedCreditLimitOverride: creditOverride ? Number(creditOverride) : null,
      });
    },
    onSuccess: () => {
      toast.success(
        approvalModal?.stage === 'MANAGER'
          ? `Konfirmasi Manager Marketing (${approvalModal.action}) berhasil`
          : `Konfirmasi Cost Control (${approvalModal?.action}) berhasil`
      );
      invalidate();
      setApprovalModal(null);
      setApprovalNotes('');
      setCreditOverride('');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal memproses konfirmasi quotation')),
  });

  // Live calculation for form
  const calcLines = draft.items.reduce(
    (acc, it) => {
      const gross = (Number(it.qty) || 0) * (Number(it.unitPrice) || 0);
      const disc = gross * ((Number(it.discountPercent) || 0) / 100);
      const net = gross - disc;
      const hpp = (Number(it.qty) || 0) * (Number(it.hppUnitCost) || 0);
      return { subtotal: acc.subtotal + net, totalHpp: acc.totalHpp + hpp };
    },
    { subtotal: 0, totalHpp: 0 }
  );
  const taxAmt = draft.taxIncluded ? 0 : calcLines.subtotal * ((Number(draft.taxRate) || 0) / 100);
  const grandTotal = calcLines.subtotal + taxAmt + (Number(draft.freightCost) || 0);
  const marginPct =
    calcLines.subtotal > 0 ? Number((((calcLines.subtotal - calcLines.totalHpp) / calcLines.subtotal) * 100).toFixed(2)) : 0;

  const updateLine = (idx: number, patch: Partial<QuotationItemPayload>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    }));
  };

  const handleSelectItem = (idx: number, itemId: string) => {
    const found = items.find((x) => x.id === itemId);
    updateLine(idx, {
      itemId,
      unitPrice: found?.sellingPrice || 0,
      hppUnitCost: found?.hppCost || 0,
    });
  };

  const openEdit = (q: SalesQuotationRecord) => {
    setEditingId(q.id);
    setEditingNumber(q.quotationNumber);
    setDraft({
      customerId: q.customerId,
      salesPersonId: q.salesPersonId || '',
      date: q.date,
      validUntilDate: q.validUntilDate || addDaysStr(14),
      currency: q.currency || 'IDR',
      paymentTerm: q.paymentTerm || 'NET 30',
      deliveryTerm: q.deliveryTerm || '',
      taxIncluded: q.taxIncluded,
      taxRate: q.taxRate,
      freightCost: q.freightCost,
      notes: q.notes || '',
      items:
        q.items.length > 0
          ? q.items.map((it) => ({
              itemId: it.itemId,
              qty: it.qty,
              unitPrice: it.unitPrice,
              discountPercent: it.discountPercent,
              hppUnitCost: it.hppUnitCost,
            }))
          : [{ itemId: '', qty: 1, unitPrice: 0, discountPercent: 0, hppUnitCost: 0 }],
    });
    setFormOpen(true);
  };

  const badgeTone = (st: string) => {
    const s = st.toUpperCase();
    if (s.includes('APPROVED')) return 'bg-emerald-100 text-emerald-800';
    if (s.includes('REJECTED')) return 'bg-rose-100 text-rose-800';
    if (s.includes('PENDING')) return 'bg-amber-100 text-amber-800';
    return 'bg-slate-100 text-slate-700';
  };

  const totalGrandSum = useMemo(
    () => quotations.reduce((sum, q) => sum + Number(q.grandTotalAmount || 0), 0),
    [quotations]
  );

  const excelColumns: ExcelColumn<SalesQuotationRecord>[] = [
    { key: 'quotationNumber', header: 'No. Quotation', mono: true, getValue: (q) => q.quotationNumber },
    { key: 'date', header: 'Tanggal', mono: true, getValue: (q) => q.date },
    { key: 'validUntilDate', header: 'Berlaku s/d', mono: true, getValue: (q) => q.validUntilDate || '-' },
    { key: 'customerName', header: 'Customer', minWidth: 'min-w-[180px]', getValue: (q) => q.customerName || '-' },
    { key: 'salesPersonName', header: 'Sales Person', getValue: (q) => q.salesPersonName || '-' },
    { key: 'currency', header: 'Curr', align: 'center', getValue: (q) => q.currency },
    { key: 'paymentTerm', header: 'Payment Term', getValue: (q) => q.paymentTerm || '-' },
    { key: 'deliveryTerm', header: 'Delivery Term', getValue: (q) => q.deliveryTerm || '-' },
    { key: 'itemsCount', header: 'Jml Item', align: 'center', mono: true, getValue: (q) => q.items.length },
    {
      key: 'subtotalAmount',
      header: 'Subtotal',
      align: 'right',
      mono: true,
      getValue: (q) => q.subtotalAmount,
      render: (q) => formatIDR(q.subtotalAmount),
    },
    {
      key: 'taxAmount',
      header: 'PPN',
      align: 'right',
      mono: true,
      getValue: (q) => q.taxAmount,
      render: (q) => formatIDR(q.taxAmount),
    },
    {
      key: 'grandTotalAmount',
      header: 'Grand Total',
      align: 'right',
      mono: true,
      getValue: (q) => q.grandTotalAmount,
      render: (q) => <span className="font-bold">{formatIDR(q.grandTotalAmount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalGrandSum)}</span>,
    },
    {
      key: 'estimatedMarginPercent',
      header: 'Margin (%)',
      align: 'right',
      mono: true,
      getValue: (q) => q.estimatedMarginPercent,
      render: (q) => (
        <span className={`font-bold ${q.estimatedMarginPercent < 18 ? 'text-rose-600' : 'text-emerald-700'}`}>
          {q.estimatedMarginPercent}%
        </span>
      ),
    },
    {
      key: 'managerStatus',
      header: 'Acc Manager',
      align: 'center',
      getValue: (q) => q.managerStatus,
      render: (q) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(q.managerStatus)}`}>
          {q.managerStatus}
        </span>
      ),
    },
    {
      key: 'costControlStatus',
      header: 'Acc Cost Ctrl',
      align: 'center',
      getValue: (q) => q.costControlStatus,
      render: (q) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(q.costControlStatus)}`}>
          {q.costControlStatus}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status Akhir',
      align: 'center',
      getValue: (q) => q.status,
      render: (q) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-black ${badgeTone(q.status)}`}>
          {q.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (q) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => printSalesQuotationApi(q.id).catch((e) => toast.error(extractSalesErrorMessage(e)))}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
            title="Cetak Quotation"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canCreateEdit && q.status !== 'APPROVED' && (
            <button onClick={() => openEdit(q)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canCreateEdit && (
            <button onClick={() => setDeleteTarget(q)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer" title="Hapus">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const handleExportCsv = () => {
    exportExcelCsv(
      'sales-quotations',
      excelColumns.filter((c) => c.key !== 'actions'),
      quotations
    );
  };

  // Full-page Excel Worksheet Shell for Create / Edit Quotation
  if (formOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => {
          setFormOpen(false);
          setEditingId(null);
        }}
        docTitle={editingId ? editingNumber : 'AUTO-QUO'}
        badge={
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${editingId ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700'}`}>
            {editingId ? 'EDIT QUOTATION' : 'BARU'}
          </span>
        }
        formCode="FORM PENAWARAN HARGA / QUOTATION (5.1.1)"
        sheetTitle={editingId ? `Edit Quotation — ${editingNumber}` : 'Input Penawaran Harga (Quotation) Baru'}
        modeHint="Worksheet Input Quotation & Kalkulasi Margin"
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => {
                if (!draft.customerId) return toast.error('Customer wajib dipilih');
                saveMut.mutate();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {saveMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{editingId ? 'Simpan Perubahan' : 'Ajukan Quotation'}</span>
            </button>
          </>
        }
      >
        {/* Header Key-Value Excel Grid */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Customer *</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <select
                    value={draft.customerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const cust = customers.find((c) => c.id === cid);
                      setDraft({ ...draft, customerId: cid, paymentTerm: cust?.paymentTerm || draft.paymentTerm });
                    }}
                    className={`${EXCEL_CELL.input} font-bold`}
                  >
                    <option value="">-- Pilih Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code ? `[${c.code}] ` : ''}{c.name}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Sales Person</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={draft.salesPersonId || ''}
                    onChange={(e) => setDraft({ ...draft, salesPersonId: e.target.value })}
                    className={EXCEL_CELL.input}
                  >
                    <option value="">(Otomatis User Login)</option>
                    {salesEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.fullName}</option>
                    ))}
                  </select>
                </td>
                <td className={`${EXCEL_CELL.label} w-48`}>Mata Uang</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={draft.currency || 'IDR'}
                    onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
                    className={`${EXCEL_CELL.input} font-bold`}
                  >
                    <option value="IDR">IDR</option>
                    <option value="USD">USD</option>
                    <option value="JPY">JPY</option>
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Tanggal Quotation</td>
                <td className={EXCEL_CELL.value}>
                  <input type="date" value={draft.date || todayStr()} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={EXCEL_CELL.input} />
                </td>
                <td className={EXCEL_CELL.label}>Berlaku Sampai</td>
                <td className={EXCEL_CELL.value}>
                  <input type="date" value={draft.validUntilDate || ''} onChange={(e) => setDraft({ ...draft, validUntilDate: e.target.value })} className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Payment Term</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={draft.paymentTerm || ''} onChange={(e) => setDraft({ ...draft, paymentTerm: e.target.value })} className={EXCEL_CELL.input} />
                </td>
                <td className={EXCEL_CELL.label}>Delivery Term</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={draft.deliveryTerm || ''} onChange={(e) => setDraft({ ...draft, deliveryTerm: e.target.value })} className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>PPN (%) &amp; Status Pajak</td>
                <td className={EXCEL_CELL.value}>
                  <div className="flex items-center">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={draft.taxRate ?? 11}
                      onChange={(e) => setDraft({ ...draft, taxRate: Number(e.target.value) || 0 })}
                      className="w-24 px-3 py-2.5 text-sm font-mono border-r border-slate-200 focus:outline-none"
                    />
                    <label className="px-3 inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={Boolean(draft.taxIncluded)} onChange={(e) => setDraft({ ...draft, taxIncluded: e.target.checked })} />
                      <span>Termasuk PPN</span>
                    </label>
                  </div>
                </td>
                <td className={EXCEL_CELL.label}>Ongkos Kirim (Freight)</td>
                <td className={EXCEL_CELL.value}>
                  <input
                    type="number"
                    min={0}
                    value={draft.freightCost || 0}
                    onChange={(e) => setDraft({ ...draft, freightCost: Number(e.target.value) || 0 })}
                    className={`${EXCEL_CELL.input} font-mono text-right`}
                  />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Catatan Quotation</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <input type="text" value={draft.notes || ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Catatan tambahan penawaran..." className={EXCEL_CELL.input} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Excel Line Items Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-emerald-800 uppercase tracking-wider">Rincian Item Penawaran</span>
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  items: [...prev.items, { itemId: '', qty: 1, unitPrice: 0, discountPercent: 0, hppUnitCost: 0 }],
                }))
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Baris Item
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold text-xs uppercase">
                  <th className="border border-slate-300 px-2 py-2 text-center w-10">#</th>
                  <th className="border border-slate-300 px-3 py-2 text-left min-w-[220px]">Produk / Item</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-24">Qty</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-36">Harga Satuan</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-24">Disc (%)</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-36">HPP Unit</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-36">Subtotal</th>
                  <th className="border border-slate-300 px-2 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {draft.items.map((line, idx) => {
                  const sub = (Number(line.qty) || 0) * (Number(line.unitPrice) || 0) * (1 - (Number(line.discountPercent) || 0) / 100);
                  return (
                    <tr key={idx}>
                      <td className="border border-slate-300 px-2 py-2 text-center font-mono text-xs text-slate-500 bg-slate-50">{idx + 1}</td>
                      <td className={EXCEL_CELL.value}>
                        <select value={line.itemId} onChange={(e) => handleSelectItem(idx, e.target.value)} className={EXCEL_CELL.input}>
                          <option value="">-- Pilih Produk --</option>
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>[{it.code}] {it.name} ({it.unit})</option>
                          ))}
                        </select>
                      </td>
                      <td className={EXCEL_CELL.value}>
                        <input type="number" min={0.01} step="any" value={line.qty} onChange={(e) => updateLine(idx, { qty: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} text-right font-mono`} />
                      </td>
                      <td className={EXCEL_CELL.value}>
                        <input type="number" min={0} step="any" value={line.unitPrice} onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} text-right font-mono`} />
                      </td>
                      <td className={EXCEL_CELL.value}>
                        <input type="number" min={0} max={100} step="any" value={line.discountPercent || 0} onChange={(e) => updateLine(idx, { discountPercent: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} text-right font-mono`} />
                      </td>
                      <td className={EXCEL_CELL.value}>
                        <input type="number" min={0} step="any" value={line.hppUnitCost || 0} onChange={(e) => updateLine(idx, { hppUnitCost: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} text-right font-mono`} />
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold text-slate-900 bg-slate-50/70">{formatIDR(sub)}</td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {draft.items.length > 1 && (
                          <button type="button" onClick={() => setDraft((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-bold text-xs">
                  <td colSpan={6} className="border border-slate-300 px-3 py-2 text-right uppercase text-slate-600">Subtotal / PPN / Freight</td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono">{formatIDR(calcLines.subtotal)} + {formatIDR(taxAmt + (Number(draft.freightCost) || 0))}</td>
                  <td className="border border-slate-300"></td>
                </tr>
                <tr className="bg-emerald-50 font-black text-sm">
                  <td colSpan={6} className="border border-slate-300 px-3 py-2.5 text-right uppercase text-emerald-900">
                    Grand Total (Estimasi Gross Margin:{' '}
                    <span className={marginPct < 18 ? 'text-rose-600' : 'text-emerald-700'}>{marginPct}%</span>)
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-mono text-emerald-800">{formatIDR(grandTotal)}</td>
                  <td className="border border-slate-300"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong>Alur Penawaran 3-Tahap:</strong> Input Quotation oleh Sales → Konfirmasi Manager Marketing → Konfirmasi Cost Control (Validasi Margin HPP &amp; Plafon Kredit) → Cetak Quotation Resmi.
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nomor quotation / customer..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="PENDING_MANAGER">Pending Manager</option>
            <option value="PENDING_COST_CONTROL">Pending Cost Control</option>
            <option value="APPROVED">Approved Resmi</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={handleExportCsv}
            exportDisabled={quotations.length === 0}
          />
          {canCreateEdit && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setEditingNumber('AUTO-QUO');
                setDraft(emptyQuotationDraft());
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Quotation Baru</span>
            </button>
          )}
        </div>
      </div>

      {/* Excel View vs Ringkas View */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Penawaran Harga (Quotation) — Tabel Excel"
          subtitle="Seluruh kolom terpisah rapi • Geser horizontal untuk membandingkan margin & approval"
          columns={excelColumns}
          rows={quotations}
          rowKey={(q) => q.id}
          isLoading={isLoading}
          emptyText="Belum ada data quotation."
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'quotation',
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
                  <th className="px-2.5 py-2.5 border-r border-slate-200 w-9"></th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">No. Quotation &amp; Tgl</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Customer &amp; Sales</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Grand Total &amp; Margin</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Approval Mgr</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Approval Cost Ctrl</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat daftar quotation...
                    </td>
                  </tr>
                ) : quotations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">Belum ada data quotation.</td>
                  </tr>
                ) : (
                  quotations.map((q) => {
                    const isExp = expandedId === q.id;
                    return (
                      <React.Fragment key={q.id}>
                        <tr className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-2.5 py-2.5 border-r border-slate-200 text-center">
                            <button onClick={() => setExpandedId(isExp ? null : q.id)} className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer">
                              {isExp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-blue-700">{q.quotationNumber}</div>
                            <div className="text-xs text-slate-500">{q.date} {q.validUntilDate ? `• s/d ${q.validUntilDate}` : ''}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{q.customerName}</div>
                            <div className="text-xs text-slate-500">Sales: {q.salesPersonName} • {q.paymentTerm}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-900">{formatIDR(q.grandTotalAmount)}</div>
                            <div className={`text-xs font-mono font-bold ${q.estimatedMarginPercent < 18 ? 'text-rose-600' : 'text-emerald-700'}`}>
                              Margin: {q.estimatedMarginPercent}%
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(q.managerStatus)}`}>
                              {q.managerStatus}
                            </span>
                            {canConfirmManager && q.managerStatus === 'PENDING' && (
                              <div className="flex justify-center gap-1">
                                <button onClick={() => setApprovalModal({ quotation: q, stage: 'MANAGER', action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">Approve</button>
                                <button onClick={() => setApprovalModal({ quotation: q, stage: 'MANAGER', action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Reject</button>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(q.costControlStatus)}`}>
                              {q.costControlStatus}
                            </span>
                            {canConfirmCostControl && q.costControlStatus === 'PENDING' && (
                              <div className="flex justify-center gap-1">
                                <button onClick={() => setApprovalModal({ quotation: q, stage: 'COST_CONTROL', action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold cursor-pointer">Validasi</button>
                                <button onClick={() => setApprovalModal({ quotation: q, stage: 'COST_CONTROL', action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Reject</button>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-black ${badgeTone(q.status)}`}>{q.status}</span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => printSalesQuotationApi(q.id).catch((e) => toast.error(extractSalesErrorMessage(e)))}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                                title="Cetak Quotation"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {canCreateEdit && q.status !== 'APPROVED' && (
                                <button onClick={() => openEdit(q)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canCreateEdit && (
                                <button onClick={() => setDeleteTarget(q)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer" title="Hapus">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {isExp && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={8} className="p-4">
                              <table className="w-full text-xs bg-white border-collapse border border-slate-300">
                                <thead className="bg-slate-100 text-slate-700 font-bold">
                                  <tr>
                                    <th className="border border-slate-300 p-2 text-left">Kode</th>
                                    <th className="border border-slate-300 p-2 text-left">Nama Produk</th>
                                    <th className="border border-slate-300 p-2 text-right">Qty</th>
                                    <th className="border border-slate-300 p-2 text-right">Harga Satuan</th>
                                    <th className="border border-slate-300 p-2 text-right">Disc</th>
                                    <th className="border border-slate-300 p-2 text-right">HPP</th>
                                    <th className="border border-slate-300 p-2 text-right">Subtotal</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {q.items.map((it) => (
                                    <tr key={it.id}>
                                      <td className="border border-slate-200 p-2 font-mono">{it.itemCode || '-'}</td>
                                      <td className="border border-slate-200 p-2 font-semibold">{it.itemName || it.itemId}</td>
                                      <td className="border border-slate-200 p-2 text-right font-mono">{it.qty} {it.unit || ''}</td>
                                      <td className="border border-slate-200 p-2 text-right font-mono">{formatIDR(it.unitPrice)}</td>
                                      <td className="border border-slate-200 p-2 text-right font-mono">{it.discountPercent}%</td>
                                      <td className="border border-slate-200 p-2 text-right font-mono">{formatIDR(it.hppUnitCost)}</td>
                                      <td className="border border-slate-200 p-2 text-right font-mono font-bold">{formatIDR(it.subtotal)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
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

      {/* Approval Modal */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                {approvalModal.action === 'APPROVE' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <XCircle className="w-5 h-5 text-rose-600" />}
                <span>
                  {approvalModal.stage === 'MANAGER' ? 'Konfirmasi Manager Marketing' : 'Konfirmasi Cost Control'} ({approvalModal.action})
                </span>
              </h3>
              <button onClick={() => setApprovalModal(null)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
              <div><strong>No. Quotation:</strong> {approvalModal.quotation.quotationNumber}</div>
              <div><strong>Customer:</strong> {approvalModal.quotation.customerName}</div>
              <div><strong>Nilai:</strong> {formatIDR(approvalModal.quotation.grandTotalAmount)} (Margin {approvalModal.quotation.estimatedMarginPercent}%)</div>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Persetujuan / Penolakan</label>
                <textarea rows={3} value={approvalNotes} onChange={(e) => setApprovalNotes(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300" />
              </div>
              {approvalModal.stage === 'COST_CONTROL' && approvalModal.action === 'APPROVE' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Override Plafon Kredit (Opsional, IDR)</label>
                  <input type="number" min={0} value={creditOverride} onChange={(e) => setCreditOverride(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono" />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setApprovalModal(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700">Batal</button>
              <button
                disabled={approvalMut.isPending}
                onClick={() => approvalMut.mutate()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 ${
                  approvalModal.action === 'APPROVE' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {approvalMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Konfirmasi {approvalModal.action}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Quotation"
        message={`Yakin ingin membatalkan/menghapus quotation ${deleteTarget?.quotationNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
