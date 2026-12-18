import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Printer,
  Trash2,
  Save,
  X,
  Calculator,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listFinanceInvoicesApi,
  getFinanceFormulasApi,
  getFinancePaymentTermsApi,
  DEFAULT_PAYMENT_TERMS,
  calculateFinanceInvoiceApi,
  createFinanceInvoiceApi,
  updateFinanceInvoiceApi,
  deleteFinanceInvoiceApi,
  listFinancePaymentsApi,
  createInvoicePaymentApi,
  listMdmCustomersApi,
  listCustomerPosApi,
  printFinanceInvoice,
  extractFinanceErrorMessage,
  SalesInvoiceRecord,
  SalesInvoicePayload,
  FinanceCalculateResult,
  ArPaymentPayload,
} from '../../services/financeService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { ActionModal } from '../../components/shared/ActionModal';
import {
  EXCEL_CELL,
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

interface Props {
  canMutate: boolean;
}

type InvoiceType = SalesInvoicePayload['invoiceType'];

interface InvoiceDraft {
  customerId: string;
  customerPoId: string;
  invoiceDate: string;
  dueDate: string;
  invoiceType: InvoiceType;
  paymentTerm: string;
  billingStage: string;
  terminNumber: string;
  terminPercentage: string;
  taxFactureNumber: string;
  taxPeriod: string;
  formulaId: number;
  totalOrderAmount: number;
  freightCost: number;
  discountAmount: number;
  downPaymentDeduction: number;
  retentionDeduction: number;
  ppnRate: number;
  pphRate: number;
  notes: string;
}

const todayStr = () => new Date().toISOString().split('T')[0];

const emptyDraft = (): InvoiceDraft => ({
  customerId: '',
  customerPoId: '',
  invoiceDate: todayStr(),
  dueDate: '',
  invoiceType: 'FINAL_PAYMENT_100',
  paymentTerm: 'NET 30',
  billingStage: 'FINAL_PAYMENT',
  terminNumber: '',
  terminPercentage: '',
  taxFactureNumber: '',
  taxPeriod: todayStr().slice(0, 7),
  formulaId: 1,
  totalOrderAmount: 0,
  freightCost: 0,
  discountAmount: 0,
  downPaymentDeduction: 0,
  retentionDeduction: 0,
  ppnRate: 11,
  pphRate: 0,
  notes: '',
});

const INVOICE_TYPE_LABELS: Record<string, string> = {
  DOWN_PAYMENT: 'Down Payment (DP)',
  FINAL_PAYMENT_UNDER_100: 'Pelunasan < 100%',
  FINAL_PAYMENT_100: 'Pelunasan 100%',
  RETENTION: 'Retensi',
};

export const SalesInvoicesTab: React.FC<Props> = ({ canMutate }) => {
  const queryClient = useQueryClient();

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [isAdding, setIsAdding] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SalesInvoiceRecord | null>(null);
  const [draft, setDraft] = useState<InvoiceDraft>(emptyDraft);
  const [calcPreview, setCalcPreview] = useState<FinanceCalculateResult | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  const [detailInvoice, setDetailInvoice] = useState<SalesInvoiceRecord | null>(null);
  const [inlinePayInvoiceId, setInlinePayInvoiceId] = useState<string | null>(null);
  const [inlinePayDraft, setInlinePayDraft] = useState<ArPaymentPayload>({
    paymentDate: todayStr(),
    paymentAmount: 0,
    paymentMethod: 'BANK_TRANSFER',
    bankAccount: '',
    referenceNumber: '',
    notes: '',
  });

  const [voidTarget, setVoidTarget] = useState<SalesInvoiceRecord | null>(null);

  const editingId = editingRecord?.id ?? null;

  const { data: invoicesRes, isLoading } = useQuery({
    queryKey: ['financeInvoices', page, search, statusFilter, customerFilter, overdueOnly],
    queryFn: () =>
      listFinanceInvoicesApi({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
        customerId: customerFilter,
        overdueOnly,
      }),
  });

  const invoices = invoicesRes?.data || [];
  const totalPages = invoicesRes?.meta?.totalPages || invoicesRes?.meta?.total_pages || 1;
  const totalItems = invoicesRes?.meta?.total ?? invoicesRes?.meta?.totalItems;

  const { data: formulas = [] } = useQuery({
    queryKey: ['financeFormulas'],
    queryFn: getFinanceFormulasApi,
  });

  const { data: termsDict = DEFAULT_PAYMENT_TERMS } = useQuery({
    queryKey: ['financePaymentTerms'],
    queryFn: getFinancePaymentTermsApi,
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['mdmCustomersDropdown'],
    queryFn: listMdmCustomersApi,
  });

  const { data: customerPosRes } = useQuery({
    queryKey: ['financeCustomerPosDropdown'],
    queryFn: () => listCustomerPosApi({ page: 1, limit: 100 }),
  });
  const customerPos = customerPosRes?.data || [];

  const activeDetailInvoice = detailInvoice
    ? invoices.find((inv) => inv.id === detailInvoice.id) || detailInvoice
    : null;

  const { data: detailPaymentsRes, isLoading: isLoadingPayments } = useQuery({
    queryKey: ['financeInvoicePayments', activeDetailInvoice?.id],
    queryFn: () => listFinancePaymentsApi({ salesInvoiceId: activeDetailInvoice?.id || undefined, limit: 50 }),
    enabled: Boolean(activeDetailInvoice?.id),
  });
  const detailPayments = detailPaymentsRes?.data || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['financeInvoices'] });
    queryClient.invalidateQueries({ queryKey: ['financePayments'] });
    queryClient.invalidateQueries({ queryKey: ['financeInvoicePayments'] });
    queryClient.invalidateQueries({ queryKey: ['financeArSummary'] });
  };

  // Real-time debounced 300ms calculation preview whenever editor is active
  const isEditorOpen = isAdding || editingId !== null;
  const runCalculation = async (d: InvoiceDraft) => {
    setIsCalculating(true);
    try {
      const res = await calculateFinanceInvoiceApi({
        customer_id: d.customerId || undefined,
        formula_id: Number(d.formulaId) || 1,
        total_order_amount: Number(d.totalOrderAmount) || 0,
        freight_cost: Number(d.freightCost) || 0,
        discount_amount: Number(d.discountAmount) || 0,
        down_payment_deduction: Number(d.downPaymentDeduction) || 0,
        retention_deduction: Number(d.retentionDeduction) || 0,
        ppn_rate: Number(d.ppnRate) || 0,
        pph_rate: Number(d.pphRate) || 0,
      });
      setCalcPreview(res);
    } catch {
      // ignore transient preview error
    } finally {
      setIsCalculating(false);
    }
  };

  useEffect(() => {
    if (!isEditorOpen) return;
    const timer = setTimeout(() => {
      runCalculation(draft);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isEditorOpen,
    draft.formulaId,
    draft.totalOrderAmount,
    draft.freightCost,
    draft.discountAmount,
    draft.downPaymentDeduction,
    draft.retentionDeduction,
    draft.ppnRate,
    draft.pphRate,
  ]);

  const createMutation = useMutation({
    mutationFn: (payload: SalesInvoicePayload) => createFinanceInvoiceApi(payload),
    onSuccess: () => {
      toast.success('Sales Invoice berhasil diterbitkan');
      setIsAdding(false);
      setDraft(emptyDraft());
      setCalcPreview(null);
      invalidateAll();
    },
    onError: (err: any) => toast.error(extractFinanceErrorMessage(err, 'Gagal menyimpan Sales Invoice')),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<SalesInvoicePayload> }) =>
      updateFinanceInvoiceApi(id, payload),
    onSuccess: () => {
      toast.success('Sales Invoice berhasil diperbarui');
      setEditingRecord(null);
      setDraft(emptyDraft());
      setCalcPreview(null);
      invalidateAll();
    },
    onError: (err: any) => toast.error(extractFinanceErrorMessage(err, 'Gagal memperbarui Sales Invoice')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFinanceInvoiceApi(id),
    onSuccess: () => {
      toast.success('Sales Invoice berhasil di-void / dibatalkan');
      setVoidTarget(null);
      invalidateAll();
    },
    onError: (err: any) => toast.error(extractFinanceErrorMessage(err, 'Gagal membatalkan Sales Invoice')),
  });

  const inlinePayMutation = useMutation({
    mutationFn: ({ invoiceId, payload }: { invoiceId: string; payload: ArPaymentPayload }) =>
      createInvoicePaymentApi(invoiceId, payload),
    onSuccess: () => {
      toast.success('Pembayaran AR berhasil dicatat');
      setInlinePayInvoiceId(null);
      invalidateAll();
    },
    onError: (err: any) => toast.error(extractFinanceErrorMessage(err, 'Gagal mencatat pembayaran')),
  });

  const startAdd = () => {
    setEditingRecord(null);
    setDraft(emptyDraft());
    setCalcPreview(null);
    setIsAdding(true);
  };

  const startEdit = (inv: SalesInvoiceRecord) => {
    setIsAdding(false);
    setEditingRecord(inv);
    setDraft({
      customerId: inv.customerId,
      customerPoId: inv.customerPoId || '',
      invoiceDate: inv.invoiceDate || todayStr(),
      dueDate: inv.dueDate || '',
      invoiceType: (inv.invoiceType as InvoiceType) || 'FINAL_PAYMENT_100',
      paymentTerm: inv.paymentTerm || 'NET 30',
      billingStage: inv.billingStage || 'FINAL_PAYMENT',
      terminNumber: inv.terminNumber != null ? String(inv.terminNumber) : '',
      terminPercentage: inv.terminPercentage != null ? String(inv.terminPercentage) : '',
      taxFactureNumber: inv.taxFactureNumber || '',
      taxPeriod: inv.taxPeriod || '',
      formulaId: inv.formulaId || 1,
      totalOrderAmount: inv.totalOrderAmount || 0,
      freightCost: inv.freightCost || 0,
      discountAmount: inv.discountAmount || 0,
      downPaymentDeduction: inv.downPaymentDeduction || 0,
      retentionDeduction: inv.retentionDeduction || 0,
      ppnRate: inv.ppnRate ?? 11,
      pphRate: inv.pphRate ?? 0,
      notes: inv.notes || '',
    });
  };

  const cancelEditor = () => {
    setIsAdding(false);
    setEditingRecord(null);
    setDraft(emptyDraft());
    setCalcPreview(null);
  };

  const handleSave = () => {
    if (!draft.customerId) {
      toast.error('Silakan pilih Customer terlebih dahulu');
      return;
    }
    const payload: SalesInvoicePayload = {
      customerId: draft.customerId,
      customerPoId: draft.customerPoId || null,
      invoiceDate: draft.invoiceDate,
      dueDate: draft.dueDate || null,
      invoiceType: draft.invoiceType,
      paymentTerm: draft.paymentTerm,
      billingStage: draft.billingStage || null,
      terminNumber: draft.terminNumber ? Number(draft.terminNumber) : null,
      terminPercentage: draft.terminPercentage ? Number(draft.terminPercentage) : null,
      taxFactureNumber: draft.taxFactureNumber || null,
      taxPeriod: draft.taxPeriod || null,
      formulaId: Number(draft.formulaId),
      totalOrderAmount: Number(draft.totalOrderAmount),
      freightCost: Number(draft.freightCost),
      discountAmount: Number(draft.discountAmount),
      downPaymentDeduction: Number(draft.downPaymentDeduction),
      retentionDeduction: Number(draft.retentionDeduction),
      ppnRate: Number(draft.ppnRate),
      pphRate: Number(draft.pphRate),
      notes: draft.notes || null,
    };

    if (editingId) {
      updateMutation.mutate({ id: editingId, payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const getStatusBadge = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'PAID') {
      return <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">PAID</span>;
    }
    if (s === 'PARTIALLY_PAID') {
      return <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">PARTIAL</span>;
    }
    if (s === 'CANCELLED' || s === 'VOID') {
      return <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-xs font-bold">VOID</span>;
    }
    return <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">UNPAID</span>;
  };

  const totals = useMemo(
    () =>
      invoices.reduce(
        (acc, inv) => {
          acc.tot += Number(inv.totalOrderAmount || 0);
          acc.freight += Number(inv.freightCost || 0);
          acc.discount += Number(inv.discountAmount || 0);
          acc.dp += Number(inv.downPaymentDeduction || 0);
          acc.ret += Number(inv.retentionDeduction || 0);
          acc.dpp += Number(inv.dpp || 0);
          acc.ppn += Number(inv.ppnAmount || 0);
          acc.pph += Number(inv.pphAmount || 0);
          acc.grand += Number(inv.grandTotal || 0);
          acc.paid += Number(inv.paidAmount || 0);
          acc.out += Number(inv.outstandingAmount || 0);
          return acc;
        },
        { tot: 0, freight: 0, discount: 0, dp: 0, ret: 0, dpp: 0, ppn: 0, pph: 0, grand: 0, paid: 0, out: 0 }
      ),
    [invoices]
  );

  const excelColumns: ExcelColumn<SalesInvoiceRecord>[] = [
    {
      key: 'invoiceNumber',
      header: 'No. Invoice',
      mono: true,
      getValue: (inv) => inv.invoiceNumber,
    },
    {
      key: 'invoiceDate',
      header: 'Tgl Invoice',
      getValue: (inv) => inv.invoiceDate || '-',
    },
    {
      key: 'dueDate',
      header: 'Jatuh Tempo',
      getValue: (inv) => inv.dueDate || '-',
    },
    {
      key: 'customerName',
      header: 'Customer',
      minWidth: 'min-w-[180px]',
      getValue: (inv) => inv.customerName || '-',
    },
    {
      key: 'customerPoNumber',
      header: 'No. PO',
      mono: true,
      getValue: (inv) => inv.customerPoNumber || '-',
    },
    {
      key: 'invoiceType',
      header: 'Tipe Invoice',
      getValue: (inv) => INVOICE_TYPE_LABELS[inv.invoiceType] || inv.invoiceType || '-',
    },
    {
      key: 'formulaId',
      header: 'Rumus',
      align: 'center',
      mono: true,
      getValue: (inv) => `#${inv.formulaId}`,
    },
    {
      key: 'paymentTerm',
      header: 'Term',
      getValue: (inv) => inv.paymentTerm || '-',
    },
    {
      key: 'taxFactureNumber',
      header: 'No. Faktur Pajak',
      mono: true,
      getValue: (inv) => inv.taxFactureNumber || '-',
    },
    {
      key: 'taxPeriod',
      header: 'Masa Pajak',
      mono: true,
      getValue: (inv) => inv.taxPeriod || '-',
    },
    {
      key: 'totalOrderAmount',
      header: 'TOT Barang',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.totalOrderAmount || 0),
      render: (inv) => formatIDR(inv.totalOrderAmount),
      footer: formatIDR(totals.tot),
    },
    {
      key: 'freightCost',
      header: 'Freight',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.freightCost || 0),
      render: (inv) => formatIDR(inv.freightCost),
      footer: formatIDR(totals.freight),
    },
    {
      key: 'discountAmount',
      header: 'Diskon',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.discountAmount || 0),
      render: (inv) => formatIDR(inv.discountAmount),
      footer: formatIDR(totals.discount),
    },
    {
      key: 'downPaymentDeduction',
      header: 'Pot. UM / DP',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.downPaymentDeduction || 0),
      render: (inv) => formatIDR(inv.downPaymentDeduction),
      footer: formatIDR(totals.dp),
    },
    {
      key: 'retentionDeduction',
      header: 'Retensi',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.retentionDeduction || 0),
      render: (inv) => formatIDR(inv.retentionDeduction),
      footer: formatIDR(totals.ret),
    },
    {
      key: 'dpp',
      header: 'DPP',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.dpp || 0),
      render: (inv) => formatIDR(inv.dpp),
      footer: formatIDR(totals.dpp),
    },
    {
      key: 'ppnAmount',
      header: 'PPN',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.ppnAmount || 0),
      render: (inv) => <span className="text-blue-700">{formatIDR(inv.ppnAmount)}</span>,
      footer: formatIDR(totals.ppn),
    },
    {
      key: 'pphAmount',
      header: 'PPh',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.pphAmount || 0),
      render: (inv) => <span className="text-rose-700">{formatIDR(inv.pphAmount)}</span>,
      footer: formatIDR(totals.pph),
    },
    {
      key: 'grandTotal',
      header: 'Grand Total',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.grandTotal || 0),
      render: (inv) => <span className="font-bold text-slate-900">{formatIDR(inv.grandTotal)}</span>,
      footer: <span className="text-slate-900">{formatIDR(totals.grand)}</span>,
    },
    {
      key: 'paidAmount',
      header: 'Terbayar',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.paidAmount || 0),
      render: (inv) => <span className="text-emerald-700">{formatIDR(inv.paidAmount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totals.paid)}</span>,
    },
    {
      key: 'outstandingAmount',
      header: 'Sisa (Outstanding)',
      align: 'right',
      mono: true,
      getValue: (inv) => Number(inv.outstandingAmount || 0),
      render: (inv) => <span className="font-bold text-amber-700">{formatIDR(inv.outstandingAmount)}</span>,
      footer: <span className="text-amber-700">{formatIDR(totals.out)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (inv) => inv.status,
      render: (inv) => getStatusBadge(inv.status),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (inv) => {
        const isPaid = inv.status === 'PAID';
        const isVoid = inv.status === 'CANCELLED' || inv.status === 'VOID';
        const hasPayment = inv.paidAmount > 0;
        return (
          <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setDetailInvoice(inv);
                setInlinePayInvoiceId(null);
              }}
              title="Detail Rumus & Riwayat AR"
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            {canMutate && !isPaid && !isVoid && (
              <button
                type="button"
                onClick={() => startEdit(inv)}
                title="Edit Invoice"
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                printFinanceInvoice(inv.id).catch((e) =>
                  toast.error(e?.message || 'Gagal mencetak invoice')
                )
              }
              title="Cetak Invoice"
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            {canMutate && !hasPayment && !isVoid && (
              <button
                type="button"
                onClick={() => setVoidTarget(inv)}
                title="Void / Batal"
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

  const handleExportCsv = () => {
    exportExcelCsv(
      'sales-invoices-ar',
      excelColumns.filter((c) => c.key !== 'actions'),
      invoices
    );
  };

  if (canMutate && isEditorOpen) {
    const isNew = isAdding && !editingRecord;
    return (
      <ExcelWorksheetShell
        onBack={cancelEditor}
        docTitle={isNew ? 'AUTO-INV' : editingRecord?.invoiceNumber || 'EDIT-INV'}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
            {isNew ? 'INVOICE BARU' : 'EDIT INVOICE'}
          </span>
        }
        formCode="FORM SALES INVOICE (ACCOUNT RECEIVABLE — 13 RUMUS)"
        sheetTitle={isNew ? 'Terbitkan Sales Invoice Baru' : `Edit Sales Invoice ${editingRecord?.invoiceNumber}`}
        modeHint="Auto-Preview Real-Time 13 Rumus & Pajak"
        actions={
          <>
            <button
              type="button"
              onClick={() => runCalculation(draft)}
              disabled={isCalculating}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm font-bold cursor-pointer"
            >
              {isCalculating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calculator className="w-4 h-4" />}
              <span>Hitung Ulang</span>
            </button>
            <button
              type="button"
              onClick={cancelEditor}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={createMutation.isPending || updateMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {createMutation.isPending || updateMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Simpan Invoice</span>
            </button>
          </>
        }
      >
        {/* Section 1: Header Dokumen & Customer */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            1. Informasi Dokumen, Customer &amp; Perpajakan
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className={`${EXCEL_CELL.label} w-48`}>Customer *</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.customerId}
                      onChange={(e) => {
                        const cust = customers.find((c) => c.id === e.target.value);
                        setDraft({
                          ...draft,
                          customerId: e.target.value,
                          paymentTerm: cust?.paymentTerm || draft.paymentTerm,
                        });
                      }}
                      className={EXCEL_CELL.input}
                    >
                      <option value="">-- Pilih Customer --</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`${EXCEL_CELL.label} w-48`}>Link PO Customer</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.customerPoId}
                      onChange={(e) => setDraft({ ...draft, customerPoId: e.target.value })}
                      className={EXCEL_CELL.input}
                    >
                      <option value="">-- Tanpa Link PO --</option>
                      {customerPos
                        .filter((po) => !draft.customerId || po.customerId === draft.customerId)
                        .map((po) => (
                          <option key={po.id} value={po.id}>
                            {po.poNumber}
                          </option>
                        ))}
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Tanggal Invoice *</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="date"
                      value={draft.invoiceDate}
                      onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Jatuh Tempo</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="date"
                      value={draft.dueDate}
                      onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Tipe Invoice</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.invoiceType}
                      onChange={(e) => setDraft({ ...draft, invoiceType: e.target.value as InvoiceType })}
                      className={EXCEL_CELL.input}
                    >
                      <option value="FINAL_PAYMENT_100">Pelunasan 100%</option>
                      <option value="DOWN_PAYMENT">Down Payment</option>
                      <option value="FINAL_PAYMENT_UNDER_100">Pelunasan &lt; 100%</option>
                      <option value="RETENTION">Retensi</option>
                    </select>
                  </td>
                  <td className={EXCEL_CELL.label}>Rumus Invoice (#1–13)</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.formulaId}
                      onChange={(e) => setDraft({ ...draft, formulaId: Number(e.target.value) })}
                      className={EXCEL_CELL.input}
                    >
                      {formulas.map((f) => (
                        <option key={f.id} value={f.id}>
                          #{f.id} {f.name?.replace(/^Rumus #\d+\s*[—-]\s*/i, '') || ''}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Payment Term</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.paymentTerm}
                      onChange={(e) => setDraft({ ...draft, paymentTerm: e.target.value })}
                      className={EXCEL_CELL.input}
                    >
                      {termsDict.paymentTerms.map((pt) => (
                        <option key={pt.code} value={pt.code}>
                          {pt.code}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={EXCEL_CELL.label}>Tahap / Termin</td>
                  <td className={EXCEL_CELL.value}>
                    <div className="flex">
                      <select
                        value={draft.billingStage}
                        onChange={(e) => setDraft({ ...draft, billingStage: e.target.value })}
                        className={`${EXCEL_CELL.input} border-r border-slate-300`}
                      >
                        {termsDict.billingStages.map((bs) => (
                          <option key={bs.code} value={bs.code}>
                            {bs.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        placeholder="Termin #"
                        value={draft.terminNumber}
                        onChange={(e) => setDraft({ ...draft, terminNumber: e.target.value })}
                        className={`${EXCEL_CELL.input} w-24 font-mono text-right border-r border-slate-300`}
                      />
                      <input
                        type="number"
                        placeholder="%"
                        value={draft.terminPercentage}
                        onChange={(e) => setDraft({ ...draft, terminPercentage: e.target.value })}
                        className={`${EXCEL_CELL.input} w-20 font-mono text-right`}
                      />
                    </div>
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>No. Faktur Pajak</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      placeholder="010.xxx-xx.xxxxxxxx"
                      value={draft.taxFactureNumber}
                      onChange={(e) => setDraft({ ...draft, taxFactureNumber: e.target.value })}
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Masa Pajak</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="month"
                      value={draft.taxPeriod}
                      onChange={(e) => setDraft({ ...draft, taxPeriod: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 2: Komponen Kalkulasi 13 Rumus & Pajak */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            2. Komponen Kalkulasi 13 Rumus &amp; Pajak (Auto-Preview Real-Time)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className={`${EXCEL_CELL.label} w-48`}>Total Order (TOT)</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      value={draft.totalOrderAmount}
                      onChange={(e) => setDraft({ ...draft, totalOrderAmount: Number(e.target.value) })}
                      className={`${EXCEL_CELL.input} font-mono text-right`}
                    />
                  </td>
                  <td className={`${EXCEL_CELL.label} w-48`}>Freight / Ongkir</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      value={draft.freightCost}
                      onChange={(e) => setDraft({ ...draft, freightCost: Number(e.target.value) })}
                      className={`${EXCEL_CELL.input} font-mono text-right`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Diskon</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      value={draft.discountAmount}
                      onChange={(e) => setDraft({ ...draft, discountAmount: Number(e.target.value) })}
                      className={`${EXCEL_CELL.input} font-mono text-right`}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Potongan UM / DP</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      value={draft.downPaymentDeduction}
                      onChange={(e) => setDraft({ ...draft, downPaymentDeduction: Number(e.target.value) })}
                      className={`${EXCEL_CELL.input} font-mono text-right`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Potongan Retensi</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      value={draft.retentionDeduction}
                      onChange={(e) => setDraft({ ...draft, retentionDeduction: Number(e.target.value) })}
                      className={`${EXCEL_CELL.input} font-mono text-right`}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>PPN (%) &amp; PPh (%)</td>
                  <td className={EXCEL_CELL.value}>
                    <div className="flex">
                      <input
                        type="number"
                        step="0.5"
                        placeholder="PPN %"
                        value={draft.ppnRate}
                        onChange={(e) => setDraft({ ...draft, ppnRate: Number(e.target.value) })}
                        className={`${EXCEL_CELL.input} font-mono text-right border-r border-slate-300`}
                      />
                      <input
                        type="number"
                        step="0.5"
                        placeholder="PPh %"
                        value={draft.pphRate}
                        onChange={(e) => setDraft({ ...draft, pphRate: Number(e.target.value) })}
                        className={`${EXCEL_CELL.input} font-mono text-right`}
                      />
                    </div>
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Catatan Invoice</td>
                  <td className={EXCEL_CELL.value} colSpan={3}>
                    <input
                      type="text"
                      placeholder="Catatan invoice (opsional)..."
                      value={draft.notes}
                      onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Live Formula Output Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3">
              <div className="text-xs font-bold uppercase text-slate-500">DPP</div>
              <div className="font-mono text-base font-black text-slate-900 mt-0.5">
                {formatIDR(calcPreview?.dpp ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3">
              <div className="text-xs font-bold uppercase text-blue-600">PPN ({draft.ppnRate}%)</div>
              <div className="font-mono text-base font-black text-blue-800 mt-0.5">
                {formatIDR(calcPreview?.ppnAmount ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3">
              <div className="text-xs font-bold uppercase text-rose-600">PPh ({draft.pphRate}%)</div>
              <div className="font-mono text-base font-black text-rose-800 mt-0.5">
                {formatIDR(calcPreview?.pphAmount ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3">
              <div className="text-xs font-bold uppercase text-emerald-700">Grand Total</div>
              <div className="font-mono text-lg font-black text-emerald-700 mt-0.5">
                {formatIDR(calcPreview?.grandTotal ?? 0)}
              </div>
            </div>
          </div>
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar: Search, Filters & View Toggle */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari No. Invoice / Faktur Pajak..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="UNPAID">UNPAID</option>
            <option value="PARTIALLY_PAID">PARTIALLY PAID</option>
            <option value="PAID">PAID</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
          <select
            value={customerFilter}
            onChange={(e) => {
              setCustomerFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white max-w-[200px]"
          >
            <option value="ALL">Semua Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => {
                setOverdueOnly(e.target.checked);
                setPage(1);
              }}
              className="rounded"
            />
            <span>Overdue Saja</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={handleExportCsv}
            exportDisabled={invoices.length === 0}
          />
          {canMutate && (
            <button
              type="button"
              onClick={startAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Tambah Invoice</span>
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Sales Invoice (Account Receivable) — Tabel Excel"
          subtitle="Seluruh 22 kolom finansial & pajak terpisah rapi • Total IDR pada footer"
          columns={excelColumns}
          rows={invoices}
          rowKey={(inv) => inv.id}
          isLoading={isLoading}
          emptyText="Belum ada data Sales Invoice."
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'invoice',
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
                  <th className="px-3.5 py-2.5 border-r border-slate-200">No. Invoice</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Tgl / Jatuh Tempo</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Customer &amp; No. PO</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Tipe &amp; Rumus (#1–13)</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Faktur Pajak</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Grand Total</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Terbayar</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Sisa (Outstanding)</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat daftar Sales Invoice...
                    </td>
                  </tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      Belum ada data Sales Invoice.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => {
                    const isPaid = inv.status === 'PAID';
                    const isVoid = inv.status === 'CANCELLED' || inv.status === 'VOID';
                    const hasPayment = inv.paidAmount > 0;

                    return (
                      <tr
                        key={inv.id}
                        onClick={() => {
                          setDetailInvoice(inv);
                          setInlinePayInvoiceId(null);
                        }}
                        className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${isVoid ? 'opacity-60' : ''}`}
                      >
                        <td className="px-3.5 py-2.5 border-r border-slate-200 font-mono font-bold text-slate-800 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-blue-700 hover:underline">
                            {inv.invoiceNumber}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-medium text-slate-800">{inv.invoiceDate}</div>
                          <div className="text-xs text-slate-400">JT: {inv.dueDate || '-'}</div>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200">
                          <div className="font-semibold text-slate-800">{inv.customerName}</div>
                          <div className="text-xs text-slate-500">
                            PO: {inv.customerPoNumber || '-'}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200">
                          <div className="text-slate-700 font-medium">
                            {INVOICE_TYPE_LABELS[inv.invoiceType] || inv.invoiceType}
                          </div>
                          <div className="text-xs text-blue-600 font-semibold">
                            Rumus #{inv.formulaId}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-mono text-slate-700">{inv.taxFactureNumber || '-'}</div>
                          <div className="text-xs text-slate-400">{inv.taxPeriod || inv.paymentTerm || '-'}</div>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {formatIDR(inv.grandTotal)}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono text-emerald-700 whitespace-nowrap">
                          {formatIDR(inv.paidAmount)}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold text-amber-700 whitespace-nowrap">
                          {formatIDR(inv.outstandingAmount)}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 text-center">{getStatusBadge(inv.status)}</td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDetailInvoice(inv);
                                setInlinePayInvoiceId(null);
                              }}
                              title="Detail Rumus & Riwayat AR"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canMutate && !isPaid && !isVoid && (
                              <button
                                type="button"
                                onClick={() => startEdit(inv)}
                                title="Edit Invoice"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                printFinanceInvoice(inv.id).catch((e) =>
                                  toast.error(e?.message || 'Gagal mencetak invoice')
                                )
                              }
                              title="Cetak Invoice"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {canMutate && !hasPayment && !isVoid && (
                              <button
                                type="button"
                                onClick={() => setVoidTarget(inv)}
                                title="Void / Batal"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                              >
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

          {/* Pagination */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>
              Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong>
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100 font-semibold cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100 font-semibold cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal: Breakdown 13 Rumus Kalkulasi & Riwayat Pembayaran AR */}
      <ActionModal
        open={Boolean(activeDetailInvoice)}
        onClose={() => {
          setDetailInvoice(null);
          setInlinePayInvoiceId(null);
        }}
        title={activeDetailInvoice ? `Detail Invoice ${activeDetailInvoice.invoiceNumber}` : 'Detail Sales Invoice'}
        subtitle={
          activeDetailInvoice
            ? `${activeDetailInvoice.customerName} • ${INVOICE_TYPE_LABELS[activeDetailInvoice.invoiceType] || activeDetailInvoice.invoiceType} • Rumus #${activeDetailInvoice.formulaId} • JT: ${activeDetailInvoice.dueDate || '-'}`
            : undefined
        }
        icon={<Calculator className="w-5 h-5 text-blue-600" />}
        maxWidthClass="max-w-4xl"
        footer={
          activeDetailInvoice ? (
            <>
              <button
                type="button"
                onClick={() =>
                  printFinanceInvoice(activeDetailInvoice.id).catch((e) =>
                    toast.error(e?.message || 'Gagal mencetak invoice')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDetailInvoice(null);
                  setInlinePayInvoiceId(null);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </>
          ) : undefined
        }
      >
        {activeDetailInvoice && (() => {
          const inv = activeDetailInvoice;
          const isPaid = inv.status === 'PAID';
          const isVoid = inv.status === 'CANCELLED' || inv.status === 'VOID';
          return (
            <div className="space-y-4">
              {/* Meta & Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                  <span>
                    <strong>Tgl Invoice:</strong> {inv.invoiceDate || '-'}
                  </span>
                  <span>
                    <strong>No. PO:</strong> <span className="font-mono">{inv.customerPoNumber || '-'}</span>
                  </span>
                  <span>
                    <strong>Faktur Pajak:</strong> <span className="font-mono">{inv.taxFactureNumber || '-'}</span>
                  </span>
                  <span>
                    <strong>Term:</strong> {inv.paymentTerm || '-'}
                  </span>
                </div>
                <div>{getStatusBadge(inv.status)}</div>
              </div>

              {/* Breakdown 13 Rumus Kalkulasi */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Breakdown 13 Rumus Kalkulasi (Rumus #{inv.formulaId})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-slate-400">TOT Barang</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">{formatIDR(inv.totalOrderAmount)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-slate-400">Freight</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">{formatIDR(inv.freightCost)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-slate-400">Diskon</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">{formatIDR(inv.discountAmount)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-slate-400">Pot. UM / DP</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">{formatIDR(inv.downPaymentDeduction)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-slate-400">Pot. Retensi</div>
                    <div className="font-mono font-bold text-slate-800 mt-0.5">{formatIDR(inv.retentionDeduction)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <div className="text-slate-500 font-semibold">DPP</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5">{formatIDR(inv.dpp)}</div>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
                    <div className="text-blue-600 font-semibold">PPN ({inv.ppnRate}%)</div>
                    <div className="font-mono font-bold text-blue-700 mt-0.5">{formatIDR(inv.ppnAmount)}</div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                    <div className="text-rose-600 font-semibold">PPh ({inv.pphRate}%)</div>
                    <div className="font-mono font-bold text-rose-700 mt-0.5">{formatIDR(inv.pphAmount)}</div>
                  </div>
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                    <div className="text-emerald-700 font-semibold">Grand Total</div>
                    <div className="font-mono font-extrabold text-emerald-700 mt-0.5">{formatIDR(inv.grandTotal)}</div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    <div className="text-amber-700 font-semibold">Sisa (Outstanding)</div>
                    <div className="font-mono font-extrabold text-amber-700 mt-0.5">{formatIDR(inv.outstandingAmount)}</div>
                  </div>
                </div>
                {inv.notes && (
                  <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <strong>Catatan:</strong> {inv.notes}
                  </div>
                )}
              </div>

              {/* Riwayat Pembayaran AR */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Riwayat Pembayaran AR ({detailPayments.length}) — Terbayar: {formatIDR(inv.paidAmount)}
                  </span>
                  {canMutate && !isPaid && !isVoid && (
                    <button
                      type="button"
                      onClick={() => {
                        setInlinePayInvoiceId(inv.id);
                        setInlinePayDraft({
                          paymentDate: todayStr(),
                          paymentAmount: inv.outstandingAmount,
                          paymentMethod: 'BANK_TRANSFER',
                          bankAccount: '',
                          referenceNumber: '',
                          notes: '',
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Catat Pembayaran</span>
                    </button>
                  )}
                </div>

                {inlinePayInvoiceId === inv.id && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end text-xs">
                    <label className="space-y-0.5">
                      <span className="text-[11px] font-semibold text-slate-600">Tgl Bayar</span>
                      <input
                        type="date"
                        value={inlinePayDraft.paymentDate}
                        onChange={(e) => setInlinePayDraft({ ...inlinePayDraft, paymentDate: e.target.value })}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] font-semibold text-slate-600">Nominal</span>
                      <input
                        type="number"
                        value={inlinePayDraft.paymentAmount}
                        onChange={(e) =>
                          setInlinePayDraft({ ...inlinePayDraft, paymentAmount: Number(e.target.value) })
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] font-semibold text-slate-600">Metode</span>
                      <select
                        value={inlinePayDraft.paymentMethod}
                        onChange={(e) =>
                          setInlinePayDraft({
                            ...inlinePayDraft,
                            paymentMethod: e.target.value as ArPaymentPayload['paymentMethod'],
                          })
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                      >
                        <option value="BANK_TRANSFER">BANK TRANSFER</option>
                        <option value="CASH">CASH</option>
                        <option value="GIRO">GIRO</option>
                        <option value="CHEQUE">CHEQUE</option>
                        <option value="VIRTUAL_ACCOUNT">VIRTUAL ACCOUNT</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] font-semibold text-slate-600">Rekening</span>
                      <input
                        type="text"
                        placeholder="BCA / Mandiri..."
                        value={inlinePayDraft.bankAccount || ''}
                        onChange={(e) => setInlinePayDraft({ ...inlinePayDraft, bankAccount: e.target.value })}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] font-semibold text-slate-600">No. Referensi</span>
                      <input
                        type="text"
                        placeholder="TRF-001"
                        value={inlinePayDraft.referenceNumber || ''}
                        onChange={(e) => setInlinePayDraft({ ...inlinePayDraft, referenceNumber: e.target.value })}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                      />
                    </label>
                    <div className="flex gap-1 justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          inlinePayMutation.mutate({ invoiceId: inv.id, payload: inlinePayDraft })
                        }
                        disabled={inlinePayMutation.isPending}
                        className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setInlinePayInvoiceId(null)}
                        className="px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}

                {isLoadingPayments ? (
                  <div className="text-xs text-slate-400 py-3 text-center">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-1.5" /> Memuat riwayat pembayaran...
                  </div>
                ) : detailPayments.length === 0 ? (
                  <div className="text-xs text-slate-400 py-3 text-center">
                    Belum ada mutasi pelunasan untuk invoice ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-[11px] text-slate-500 uppercase border-b border-slate-200">
                          <th className="py-2 text-left">No. Pembayaran</th>
                          <th className="py-2 text-left">Tanggal</th>
                          <th className="py-2 text-left">Metode &amp; Rekening</th>
                          <th className="py-2 text-left">Referensi</th>
                          <th className="py-2 text-right">Nominal</th>
                          <th className="py-2 text-center">Rekonsiliasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detailPayments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2 font-mono font-semibold">{p.paymentNumber}</td>
                            <td className="py-2">{p.paymentDate}</td>
                            <td className="py-2">
                              {p.paymentMethod} {p.bankAccount ? `(${p.bankAccount})` : ''}
                            </td>
                            <td className="py-2 font-mono">{p.referenceNumber || '-'}</td>
                            <td className="py-2 text-right font-mono font-bold text-emerald-700">
                              {formatIDR(p.paymentAmount)}
                            </td>
                            <td className="py-2 text-center">
                              {p.reconciliationStatus === 'RECONCILED' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" /> RECONCILED
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[11px] font-bold">
                                  UNRECONCILED
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </ActionModal>

      {/* Soft Delete / Void Confirmation */}
      <ConfirmActionModal
        open={Boolean(voidTarget)}
        title="Batalkan / Void Sales Invoice?"
        message={`Anda yakin ingin membatalkan Sales Invoice ${voidTarget?.invoiceNumber || ''}? Data akan ditandai Void (Soft Delete).`}
        confirmLabel="Ya, Void Invoice"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => voidTarget && deleteMutation.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
