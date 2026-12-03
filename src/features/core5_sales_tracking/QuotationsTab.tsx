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
  Eye,
  FileSignature,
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
  recordQuotationBuyerAccApi,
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
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../core1_hrd/PaperFormSheet';
import { useRBAC } from '../../hooks/useRBAC';
import { useAuthStore } from '../../store/useAuthStore';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

const addDaysStr = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

const emptyQuotationLine = (): QuotationItemPayload => ({
  itemId: '',
  description: '',
  moq: '',
  unit: 'Roll',
  qty: 1,
  unitPrice: 0,
  discountPercent: 0,
  hppUnitCost: 0,
});

const emptyQuotationDraft = (): SalesQuotationPayload => ({
  customerId: '',
  salesPersonId: '',
  date: todayStr(),
  validUntilDate: addDaysStr(30),
  validityText: '30 days',
  currency: 'IDR',
  paymentTerm: 'NET 30',
  deliveryTerm: '7-14 hari kerja setelah PO',
  deliveryPoint: 'Franco Pabrik Cikarang',
  taxIncluded: false,
  taxRate: 11,
  freightCost: 0,
  buyerAddress: '',
  buyerEmail: '',
  buyerPhone: '',
  attn: '',
  cc: '',
  fax: '',
  contactPerson: '',
  notes: '',
  items: [emptyQuotationLine()],
});

export const QuotationsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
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
  const [formReadOnly, setFormReadOnly] = useState(false);
  const [activeRecord, setActiveRecord] = useState<SalesQuotationRecord | null>(null);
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

  // ACC by Buyer Modal
  const [buyerAccTarget, setBuyerAccTarget] = useState<SalesQuotationRecord | null>(null);
  const [buyerAccName, setBuyerAccName] = useState('');
  const [buyerAccNotes, setBuyerAccNotes] = useState('');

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
    queryClient.invalidateQueries({ queryKey: ['salesInbox'] });
    queryClient.invalidateQueries({ queryKey: ['salesDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const cleanItems = draft.items
        .filter((i) => Boolean(i.itemId) || Boolean(i.description?.trim()))
        .map((i) => ({
          ...i,
          itemId: i.itemId || null,
          description: i.description?.trim() || undefined,
          moq: i.moq?.trim() || undefined,
          unit: i.unit?.trim() || undefined,
        }));
      if (cleanItems.length === 0) {
        throw new Error('Minimal 1 baris produk (pilih Master Item atau isi Description item custom)');
      }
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
      setActiveRecord(null);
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

  const buyerAccMut = useMutation({
    mutationFn: () => {
      if (!buyerAccTarget) throw new Error('Quotation belum dipilih');
      if (buyerAccName.trim().length < 2) throw new Error('Nama PIC Buyer wajib diisi (min. 2 karakter)');
      return recordQuotationBuyerAccApi(buyerAccTarget.id, {
        buyerAccName: buyerAccName.trim(),
        buyerAccNotes: buyerAccNotes.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success('ACC by Buyer berhasil dicatat (ACCEPTED_BY_BUYER)');
      invalidate();
      setBuyerAccTarget(null);
      setBuyerAccName('');
      setBuyerAccNotes('');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal mencatat ACC by Buyer')),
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
      description: found ? `[${found.code}] ${found.name}` : draft.items[idx]?.description || '',
      unit: found?.unit || draft.items[idx]?.unit || 'Roll',
      unitPrice: found?.sellingPrice || draft.items[idx]?.unitPrice || 0,
      hppUnitCost: found?.hppCost || draft.items[idx]?.hppUnitCost || 0,
    });
  };

  const hydrateFromRecord = (q: SalesQuotationRecord, readOnly: boolean) => {
    setActiveRecord(q);
    setEditingId(q.id);
    setEditingNumber(q.quotationNumber);
    setFormReadOnly(readOnly);
    setDraft({
      customerId: q.customerId,
      salesPersonId: q.salesPersonId || '',
      date: q.date,
      validUntilDate: q.validUntilDate || addDaysStr(30),
      validityText: q.validityText || '30 days',
      currency: q.currency || 'IDR',
      paymentTerm: q.paymentTerm || 'NET 30',
      deliveryTerm: q.deliveryTerm || '',
      deliveryPoint: q.deliveryPoint || '',
      taxIncluded: q.taxIncluded,
      taxRate: q.taxRate,
      freightCost: q.freightCost,
      buyerAddress: q.buyerAddress || '',
      buyerEmail: q.buyerEmail || '',
      buyerPhone: q.buyerPhone || '',
      attn: q.attn || '',
      cc: q.cc || '',
      fax: q.fax || '',
      contactPerson: q.contactPerson || '',
      notes: q.notes || '',
      items:
        q.items.length > 0
          ? q.items.map((it) => ({
              itemId: it.itemId || '',
              description: it.description || it.itemName || '',
              moq: it.moq || '',
              unit: it.unit || 'Roll',
              qty: it.qty,
              unitPrice: it.unitPrice,
              discountPercent: it.discountPercent,
              hppUnitCost: it.hppUnitCost,
            }))
          : [emptyQuotationLine()],
    });
    setFormOpen(true);
  };

  const openCreate = () => {
    setActiveRecord(null);
    setEditingId(null);
    setEditingNumber('AUTO-QUO');
    setFormReadOnly(false);
    setDraft({
      ...emptyQuotationDraft(),
      contactPerson: authUser?.name || '',
    });
    setFormOpen(true);
  };

  const badgeTone = (st: string) => {
    const s = st.toUpperCase();
    if (s.includes('ACCEPTED_BY_BUYER')) return 'bg-indigo-100 text-indigo-800';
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
    { key: 'validityText', header: 'Validity', getValue: (q) => q.validityText || q.validUntilDate || '-' },
    { key: 'customerName', header: 'Buyer / Customer', minWidth: 'min-w-[180px]', getValue: (q) => q.customerName || '-' },
    { key: 'attn', header: 'Attn', getValue: (q) => q.attn || '-' },
    { key: 'fax', header: 'Fax', mono: true, getValue: (q) => q.fax || '-' },
    { key: 'salesPersonName', header: 'Sales Person', getValue: (q) => q.salesPersonName || '-' },
    { key: 'paymentTerm', header: 'Payment Term', getValue: (q) => q.paymentTerm || '-' },
    { key: 'deliveryPoint', header: 'Delivery Point', getValue: (q) => q.deliveryPoint || '-' },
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
      key: 'buyerAccName',
      header: 'ACC by Buyer',
      minWidth: 'min-w-[140px]',
      getValue: (q) => q.buyerAccName || '-',
      render: (q) =>
        q.buyerAccName ? (
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
            {q.buyerAccName}
          </span>
        ) : (
          <span className="text-slate-400">-</span>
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
            onClick={() => hydrateFromRecord(q, true)}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            title="Lihat Formulir Quotation"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => printSalesQuotationApi(q.id).catch((e) => toast.error(extractSalesErrorMessage(e)))}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
            title="Cetak Quotation"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canCreateEdit && !q.buyerAccName && q.costControlStatus === 'APPROVED' && (
            <button
              onClick={() => {
                setBuyerAccTarget(q);
                setBuyerAccName(q.attn || '');
                setBuyerAccNotes('');
              }}
              className="p-1.5 rounded-lg border border-indigo-200 hover:bg-indigo-50 text-indigo-700 cursor-pointer"
              title="Catat ACC by Buyer"
            >
              <FileSignature className="w-3.5 h-3.5" />
            </button>
          )}
          {canCreateEdit && q.costControlStatus !== 'APPROVED' && (
            <button onClick={() => hydrateFromRecord(q, false)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit">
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

  const renderApprovalSig = (status?: string, byName?: string | null, at?: string | null) => {
    if (!status || status === 'PENDING') {
      return <span className="text-[11px] text-amber-700 font-semibold">Menunggu</span>;
    }
    if (status === 'APPROVED') {
      return (
        <div className="text-center leading-tight">
          <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-bold">
            <CheckCircle2 className="w-3 h-3" /> Disetujui
          </span>
          {byName && <div className="text-[10px] text-slate-800 font-semibold mt-0.5">{byName}</div>}
          {at && <div className="text-[9px] text-slate-500">{String(at).slice(0, 10)}</div>}
        </div>
      );
    }
    return (
      <div className="text-center leading-tight">
        <span className="inline-flex items-center gap-0.5 text-[11px] text-rose-700 font-bold">
          <XCircle className="w-3 h-3" /> Ditolak
        </span>
        {byName && <div className="text-[10px] text-slate-800 font-semibold mt-0.5">{byName}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong>Alur Penawaran Resmi (5.1):</strong> Input Quotation (Master / Custom Item &amp; MOQ) → Konfirmasi Manager Marketing (5.1.2) → Konfirmasi Cost Control (5.1.3) → Catat <strong>ACC by Buyer</strong> → Cetak Quotation PDF.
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
            <option value="PENDING_MANAGER_APPROVAL">Pending Manager</option>
            <option value="PENDING_COST_CONTROL">Pending Cost Control</option>
            <option value="COST_CONTROL_APPROVED">Approved Cost Control</option>
            <option value="ACCEPTED_BY_BUYER">Accepted by Buyer</option>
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
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Quotation Baru (5.1.1)</span>
            </button>
          )}
        </div>
      </div>

      {/* Excel View vs Ringkas View */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Penawaran Harga (Quotation) — Tabel Excel"
          subtitle="Klik baris untuk pratinjau surat Quotation • Geser horizontal untuk kolom lengkap"
          columns={excelColumns}
          rows={quotations}
          rowKey={(q) => q.id}
          isLoading={isLoading}
          emptyText="Belum ada data quotation."
          onRowClick={(q) => hydrateFromRecord(q, true)}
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
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Buyer &amp; Sales</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Grand Total &amp; Margin</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">5.1.2 Mgr</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">5.1.3 Cost Ctrl</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status &amp; ACC Buyer</th>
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
                            <button
                              type="button"
                              onClick={() => hydrateFromRecord(q, true)}
                              className="font-mono font-bold text-blue-700 hover:underline cursor-pointer"
                            >
                              {q.quotationNumber}
                            </button>
                            <div className="text-xs text-slate-500">
                              {q.date} {q.validityText ? `• ${q.validityText}` : q.validUntilDate ? `• s/d ${q.validUntilDate}` : ''}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{q.customerName}</div>
                            <div className="text-xs text-slate-500">
                              {q.attn ? `Attn: ${q.attn} • ` : ''}Sales: {q.salesPersonName} • {q.paymentTerm}
                            </div>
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
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-black ${badgeTone(q.status)}`}>
                              {q.status}
                            </span>
                            {q.buyerAccName ? (
                              <div className="text-[11px] font-bold text-indigo-700">
                                ACC: {q.buyerAccName}
                              </div>
                            ) : (
                              canCreateEdit &&
                              q.costControlStatus === 'APPROVED' && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBuyerAccTarget(q);
                                      setBuyerAccName(q.attn || '');
                                      setBuyerAccNotes('');
                                    }}
                                    className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    Catat ACC Buyer
                                  </button>
                                </div>
                              )
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => hydrateFromRecord(q, true)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                                title="Lihat Form Kertas Quotation"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => printSalesQuotationApi(q.id).catch((e) => toast.error(extractSalesErrorMessage(e)))}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                                title="Cetak Quotation"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {canCreateEdit && q.costControlStatus !== 'APPROVED' && (
                                <button
                                  onClick={() => hydrateFromRecord(q, false)}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                                  title="Edit"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canCreateEdit && (
                                <button
                                  onClick={() => setDeleteTarget(q)}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  title="Hapus"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExp && (
                          <tr className="bg-amber-50/30">
                            <td colSpan={8} className="p-4">
                              <div className="text-xs font-bold text-slate-700 mb-2">
                                Rincian Item ({q.items.length}) • Delivery Point: {q.deliveryPoint || '-'} • Contact Person: {q.contactPerson || '-'}
                              </div>
                              <table className="w-full text-xs border border-slate-300 bg-white border-collapse">
                                <thead>
                                  <tr className="bg-slate-100 text-slate-700 font-bold">
                                    <th className="p-2 border border-slate-300 text-center w-10">No</th>
                                    <th className="p-2 border border-slate-300 text-left">Description / Item</th>
                                    <th className="p-2 border border-slate-300 text-center">MOQ</th>
                                    <th className="p-2 border border-slate-300 text-right">Qty</th>
                                    <th className="p-2 border border-slate-300 text-right">Unit Price</th>
                                    <th className="p-2 border border-slate-300 text-right">Disc%</th>
                                    <th className="p-2 border border-slate-300 text-right">Total Price</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {q.items.map((it, idx) => (
                                    <tr key={it.id || idx}>
                                      <td className="p-2 border border-slate-300 text-center font-mono">{idx + 1}</td>
                                      <td className="p-2 border border-slate-300">
                                        {it.description || it.itemName || '-'}
                                        {it.itemCode && <span className="ml-1.5 text-[10px] font-mono text-slate-500">[{it.itemCode}]</span>}
                                      </td>
                                      <td className="p-2 border border-slate-300 text-center font-mono">{it.moq || '-'}</td>
                                      <td className="p-2 border border-slate-300 text-right font-mono">{it.qty} {it.unit || ''}</td>
                                      <td className="p-2 border border-slate-300 text-right font-mono">{formatIDR(it.unitPrice)}</td>
                                      <td className="p-2 border border-slate-300 text-right font-mono">{it.discountPercent}%</td>
                                      <td className="p-2 border border-slate-300 text-right font-mono font-bold">{formatIDR(it.subtotal)}</td>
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
            <span>
              Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong>
            </span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* Official HRD-Style A4 Paper Form Modal matching Format Quotation.docx.pdf */}
      <PaperFormModal
        open={formOpen}
        toolbarTitle={
          formReadOnly
            ? `SURAT PENAWARAN HARGA — ${editingNumber} (RM-SLS-501)`
            : editingId
            ? `EDIT QUOTATION — ${editingNumber} (RM-SLS-501)`
            : 'INPUT NEW QUOTATION — FORMAT RESMI (RM-SLS-501)'
        }
        onClose={() => {
          setFormOpen(false);
          setEditingId(null);
          setActiveRecord(null);
        }}
        onPrint={
          editingId
            ? () => printSalesQuotationApi(editingId).catch((e) => toast.error(extractSalesErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[960px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (formReadOnly) return;
            if (!draft.customerId) {
              toast.error('Buyer / Customer wajib dipilih');
              return;
            }
            saveMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader title="QUOTATION" subtitle="SURAT PENAWARAN HARGA RESMI (5.1)" />

          {/* Two-column Buyer & Letter Info Box (persis Format Quotation.docx.pdf) */}
          <div className="grid grid-cols-12 border border-black text-xs">
            {/* Left Side: Buyer, Address, Email, Phone */}
            <div className="col-span-12 md:col-span-7 md:border-r border-black">
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                  Buyer *
                </div>
                <div className="col-span-9 p-1">
                  <select
                    required
                    disabled={formReadOnly}
                    value={draft.customerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const cust = customers.find((c) => c.id === cid);
                      setDraft({
                        ...draft,
                        customerId: cid,
                        paymentTerm: cust?.paymentTerm || draft.paymentTerm,
                        buyerAddress: cust?.address || draft.buyerAddress || '',
                        buyerEmail: cust?.contactEmail || draft.buyerEmail || '',
                        buyerPhone: cust?.contactPhone || draft.buyerPhone || '',
                        attn: cust?.contactPersonName || draft.attn || '',
                        fax: cust?.fax || draft.fax || '',
                      });
                    }}
                    className="w-full px-1.5 py-1 text-xs font-bold border border-slate-300 bg-white disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  >
                    <option value="">-- Pilih Buyer / Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code ? `[${c.code}] ` : ''}{c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">
                  Address
                </div>
                <div className="col-span-9 p-1">
                  <textarea
                    rows={2}
                    disabled={formReadOnly}
                    value={draft.buyerAddress || ''}
                    onChange={(e) => setDraft({ ...draft, buyerAddress: e.target.value })}
                    placeholder="Otomatis dari Master Customer atau isi manual..."
                    className="w-full px-1.5 py-1 text-xs border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                  Email
                </div>
                <div className="col-span-9 p-1">
                  <input
                    type="email"
                    disabled={formReadOnly}
                    value={draft.buyerEmail || ''}
                    onChange={(e) => setDraft({ ...draft, buyerEmail: e.target.value })}
                    className="w-full px-1.5 py-1 text-xs border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b md:border-b-0 border-black">
                <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                  Phone
                </div>
                <div className="col-span-9 p-1">
                  <input
                    type="text"
                    disabled={formReadOnly}
                    value={draft.buyerPhone || ''}
                    onChange={(e) => setDraft({ ...draft, buyerPhone: e.target.value })}
                    className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
            </div>

            {/* Right Side: No, Date, Attn, CC, Fax */}
            <div className="col-span-12 md:col-span-5">
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">No</div>
                <div className="col-span-8 px-2 py-1.5 font-mono font-bold">{editingNumber}</div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">Date</div>
                <div className="col-span-8 p-1">
                  <input
                    type="date"
                    disabled={formReadOnly}
                    value={draft.date || todayStr()}
                    onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                    className="w-full px-1.5 py-0.5 text-xs font-mono border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">Attn</div>
                <div className="col-span-8 p-1">
                  <input
                    type="text"
                    disabled={formReadOnly}
                    value={draft.attn || ''}
                    onChange={(e) => setDraft({ ...draft, attn: e.target.value })}
                    placeholder="Bpk / Ibu PIC"
                    className="w-full px-1.5 py-0.5 text-xs border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">CC</div>
                <div className="col-span-8 p-1">
                  <input
                    type="text"
                    disabled={formReadOnly}
                    value={draft.cc || ''}
                    onChange={(e) => setDraft({ ...draft, cc: e.target.value })}
                    placeholder="Purchasing / Manager"
                    className="w-full px-1.5 py-0.5 text-xs border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">Fax</div>
                <div className="col-span-8 p-1">
                  <input
                    type="text"
                    disabled={formReadOnly}
                    value={draft.fax || ''}
                    onChange={(e) => setDraft({ ...draft, fax: e.target.value })}
                    className="w-full px-1.5 py-0.5 text-xs font-mono border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Salutation */}
          <div className="text-xs px-0.5 leading-snug">
            <div>Dear Sir/Madam,</div>
            <div>We are pleased to submit the quotation for your kind consideration and approval</div>
          </div>

          {/* Items Table (Format Quotation.docx.pdf + Custom Item support) */}
          <div className="space-y-1.5">
            {!formReadOnly && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold">Mata Uang:</span>
                  <select
                    value={draft.currency || 'IDR'}
                    onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
                    className="border border-black px-2 py-0.5 font-bold bg-white"
                  >
                    <option value="IDR">IDR</option>
                    <option value="USD">USD</option>
                    <option value="JPY">JPY</option>
                  </select>
                  <span className="font-bold ml-2">Sales Person:</span>
                  <select
                    value={draft.salesPersonId || ''}
                    onChange={(e) => setDraft({ ...draft, salesPersonId: e.target.value })}
                    className="border border-black px-2 py-0.5 bg-white"
                  >
                    <option value="">(User Login)</option>
                    {salesEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.fullName}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, items: [...prev.items, emptyQuotationLine()] }))}
                  className="px-2.5 py-1 border border-black bg-slate-100 hover:bg-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Baris Item
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-slate-100 font-bold text-center">
                    <th className="border border-black px-1.5 py-1.5 w-8">No</th>
                    <th className="border border-black px-2 py-1.5 text-left min-w-[230px]">Description (Master / Custom Item)</th>
                    <th className="border border-black px-1.5 py-1.5 w-24">MOQ</th>
                    <th className="border border-black px-1.5 py-1.5 w-24">Qty &amp; Unit</th>
                    <th className="border border-black px-1.5 py-1.5 w-28 text-right">Unit Price</th>
                    <th className="border border-black px-1.5 py-1.5 w-16 text-right">Disc%</th>
                    {!formReadOnly && <th className="border border-black px-1.5 py-1.5 w-24 text-right">HPP</th>}
                    <th className="border border-black px-1.5 py-1.5 w-28 text-right">Total Price</th>
                    {!formReadOnly && <th className="border border-black px-1 py-1.5 w-8"></th>}
                  </tr>
                </thead>
                <tbody>
                  {draft.items.map((line, idx) => {
                    const sub =
                      (Number(line.qty) || 0) *
                      (Number(line.unitPrice) || 0) *
                      (1 - (Number(line.discountPercent) || 0) / 100);
                    return (
                      <tr key={idx} className="align-top">
                        <td className="border border-black px-1.5 py-1.5 text-center font-mono">{idx + 1}</td>
                        <td className="border border-black p-1 space-y-1">
                          {!formReadOnly && (
                            <select
                              value={line.itemId || ''}
                              onChange={(e) => handleSelectItem(idx, e.target.value)}
                              className="w-full px-1.5 py-0.5 text-[11px] border border-slate-300 bg-slate-50 focus:outline-none focus:border-black"
                            >
                              <option value="">-- Item Custom / Non-Katalog --</option>
                              {items.map((it) => (
                                <option key={it.id} value={it.id}>
                                  [{it.code}] {it.name} ({it.unit})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            disabled={formReadOnly}
                            value={line.description || ''}
                            onChange={(e) => updateLine(idx, { description: e.target.value })}
                            placeholder="Deskripsi / spesifikasi barang (wajib diisi jika item custom)"
                            className="w-full px-1.5 py-0.5 text-xs border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                          />
                        </td>
                        <td className="border border-black p-1">
                          <input
                            type="text"
                            disabled={formReadOnly}
                            value={line.moq || ''}
                            onChange={(e) => updateLine(idx, { moq: e.target.value })}
                            placeholder="500 Roll"
                            className="w-full px-1 py-1 text-xs font-mono text-center border border-slate-300 disabled:bg-transparent disabled:border-transparent"
                          />
                        </td>
                        <td className="border border-black p-1">
                          <div className="flex gap-1">
                            <input
                              type="number"
                              min={0.01}
                              step="any"
                              disabled={formReadOnly}
                              value={line.qty}
                              onChange={(e) => updateLine(idx, { qty: Number(e.target.value) || 0 })}
                              className="w-1/2 px-1 py-1 text-xs font-mono text-right border border-slate-300 disabled:bg-transparent disabled:border-transparent"
                            />
                            <input
                              type="text"
                              disabled={formReadOnly}
                              value={line.unit || ''}
                              onChange={(e) => updateLine(idx, { unit: e.target.value })}
                              placeholder="Roll"
                              className="w-1/2 px-1 py-1 text-xs text-center border border-slate-300 disabled:bg-transparent disabled:border-transparent"
                            />
                          </div>
                        </td>
                        <td className="border border-black p-1">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            disabled={formReadOnly}
                            value={line.unitPrice}
                            onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) || 0 })}
                            className="w-full px-1 py-1 text-xs font-mono text-right border border-slate-300 disabled:bg-transparent disabled:border-transparent"
                          />
                        </td>
                        <td className="border border-black p-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="any"
                            disabled={formReadOnly}
                            value={line.discountPercent || 0}
                            onChange={(e) => updateLine(idx, { discountPercent: Number(e.target.value) || 0 })}
                            className="w-full px-1 py-1 text-xs font-mono text-right border border-slate-300 disabled:bg-transparent disabled:border-transparent"
                          />
                        </td>
                        {!formReadOnly && (
                          <td className="border border-black p-1">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={line.hppUnitCost || 0}
                              onChange={(e) => updateLine(idx, { hppUnitCost: Number(e.target.value) || 0 })}
                              className="w-full px-1 py-1 text-xs font-mono text-right border border-slate-300"
                            />
                          </td>
                        )}
                        <td className="border border-black px-2 py-1.5 text-right font-mono font-bold">
                          {formatIDR(sub)}
                        </td>
                        {!formReadOnly && (
                          <td className="border border-black p-1 text-center">
                            {draft.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setDraft((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))}
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-semibold">
                    <td colSpan={formReadOnly ? 6 : 7} className="border border-black px-2 py-1 text-right">
                      Sub Total / VAT ({draft.taxIncluded ? 'Included' : `${draft.taxRate ?? 11}%`}) / Freight
                    </td>
                    <td className="border border-black px-2 py-1 text-right font-mono">
                      {formatIDR(calcLines.subtotal)} + {formatIDR(taxAmt + (Number(draft.freightCost) || 0))}
                    </td>
                    {!formReadOnly && <td className="border border-black"></td>}
                  </tr>
                  <tr className="bg-slate-100 font-extrabold">
                    <td colSpan={formReadOnly ? 6 : 7} className="border border-black px-2 py-1.5 text-right">
                      GRAND TOTAL (Est. Gross Margin:{' '}
                      <span className={marginPct < 18 ? 'text-rose-700' : 'text-emerald-700'}>{marginPct}%</span>)
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-mono">{formatIDR(grandTotal)}</td>
                    {!formReadOnly && <td className="border border-black"></td>}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* VAT note & Term and Condition (persis Format Quotation.docx.pdf) */}
          <div className="border border-black p-2.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-300">
              <span className="font-bold">
                {draft.taxIncluded ? 'All Prices are included VAT' : 'All Prices are excluded VAT'}
              </span>
              {!formReadOnly && (
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.taxIncluded)}
                      onChange={(e) => setDraft({ ...draft, taxIncluded: e.target.checked })}
                      className="accent-black"
                    />
                    <span>Include VAT</span>
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>VAT %:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={draft.taxRate ?? 11}
                      onChange={(e) => setDraft({ ...draft, taxRate: Number(e.target.value) || 0 })}
                      className="w-14 border border-slate-300 px-1 py-0.5 font-mono text-right"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>Freight:</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.freightCost || 0}
                      onChange={(e) => setDraft({ ...draft, freightCost: Number(e.target.value) || 0 })}
                      className="w-24 border border-slate-300 px-1 py-0.5 font-mono text-right"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="font-bold underline">Term and condition</div>
            <div className="grid grid-cols-12 gap-y-1.5 items-center">
              <div className="col-span-4 sm:col-span-2 font-semibold">Delivery</div>
              <div className="col-span-8 sm:col-span-10 flex items-center gap-2">
                <span>:</span>
                <input
                  type="text"
                  disabled={formReadOnly}
                  value={draft.deliveryTerm || ''}
                  onChange={(e) => setDraft({ ...draft, deliveryTerm: e.target.value })}
                  className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                />
              </div>

              <div className="col-span-4 sm:col-span-2 font-semibold">Payment</div>
              <div className="col-span-8 sm:col-span-10 flex items-center gap-2">
                <span>:</span>
                <input
                  type="text"
                  disabled={formReadOnly}
                  value={draft.paymentTerm || ''}
                  onChange={(e) => setDraft({ ...draft, paymentTerm: e.target.value })}
                  className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                />
              </div>

              <div className="col-span-4 sm:col-span-2 font-semibold">Validity</div>
              <div className="col-span-8 sm:col-span-10 flex flex-wrap items-center gap-2">
                <span>:</span>
                <input
                  type="text"
                  disabled={formReadOnly}
                  value={draft.validityText || ''}
                  onChange={(e) => setDraft({ ...draft, validityText: e.target.value })}
                  placeholder="30 days"
                  className="w-40 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                />
                <span className="text-[11px] text-slate-500">(Berlaku s/d:</span>
                <input
                  type="date"
                  disabled={formReadOnly}
                  value={draft.validUntilDate || ''}
                  onChange={(e) => setDraft({ ...draft, validUntilDate: e.target.value })}
                  className="border-b border-slate-400 px-1 py-0.5 text-xs font-mono disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                />
                <span className="text-[11px] text-slate-500">)</span>
              </div>

              <div className="col-span-4 sm:col-span-2 font-semibold">Delivery Point</div>
              <div className="col-span-8 sm:col-span-10 flex items-center gap-2">
                <span>:</span>
                <input
                  type="text"
                  disabled={formReadOnly}
                  value={draft.deliveryPoint || ''}
                  onChange={(e) => setDraft({ ...draft, deliveryPoint: e.target.value })}
                  placeholder="Franco Pabrik Cikarang"
                  className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                />
              </div>

              <div className="col-span-4 sm:col-span-2 font-semibold">Notes</div>
              <div className="col-span-8 sm:col-span-10 flex items-center gap-2">
                <span>:</span>
                <input
                  type="text"
                  disabled={formReadOnly}
                  value={draft.notes || ''}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Catatan tambahan..."
                  className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                />
              </div>
            </div>
          </div>

          <div className="text-xs px-0.5 leading-snug">
            <div>We hope that an above quotation will meet your requirement.</div>
            <div>For further information please do not hesitate to contact us.</div>
          </div>

          {/* 3-Column Signature Block + Contact Person (persis Format Quotation.docx.pdf) */}
          <div className="border border-black text-xs">
            <div className="grid grid-cols-3 divide-x divide-black text-center">
              <div>
                <div className="py-1 border-b border-black font-bold bg-slate-50">Prepared by,</div>
                <div className="h-16 flex flex-col items-center justify-center p-1">
                  <span className="font-bold text-[11px]">
                    {activeRecord?.salesPersonName || authUser?.name || 'Sales'}
                  </span>
                  <span className="text-[10px] text-slate-500">Sales / Marketing</span>
                </div>
              </div>
              <div>
                <div className="py-1 border-b border-black font-bold bg-slate-50">Approved by,</div>
                <div className="h-16 flex flex-col items-center justify-center p-1 gap-0.5">
                  {activeRecord ? (
                    <>
                      <div className="text-[10px]">
                        Mgr: {renderApprovalSig(activeRecord.managerStatus, activeRecord.managerApprovedBy, activeRecord.managerApprovedAt)}
                      </div>
                      <div className="text-[10px]">
                        CC: {renderApprovalSig(activeRecord.costControlStatus, activeRecord.costControlApprovedBy, activeRecord.costControlApprovedAt)}
                      </div>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400">Manager &amp; Cost Control</span>
                  )}
                </div>
              </div>
              <div>
                <div className="py-1 border-b border-black font-bold bg-slate-50">ACC by buyer</div>
                <div className="h-16 flex flex-col items-center justify-center p-1">
                  {activeRecord?.buyerAccName ? (
                    <>
                      <span className="font-bold text-indigo-800 text-[11px]">{activeRecord.buyerAccName}</span>
                      {activeRecord.buyerAccAt && (
                        <span className="text-[9px] text-slate-500">{String(activeRecord.buyerAccAt).slice(0, 10)}</span>
                      )}
                      {activeRecord.buyerAccNotes && (
                        <span className="text-[9px] text-slate-600 truncate max-w-full">{activeRecord.buyerAccNotes}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400">Menunggu ACC Buyer</span>
                  )}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-12 border-t border-black">
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Contact Person :
              </div>
              <div className="col-span-9 sm:col-span-10 p-1">
                <input
                  type="text"
                  disabled={formReadOnly}
                  value={draft.contactPerson || ''}
                  onChange={(e) => setDraft({ ...draft, contactPerson: e.target.value })}
                  placeholder="Nama & No. HP Sales Contact Person"
                  className="w-full px-1.5 py-1 text-xs border border-slate-300 disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-501" />

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
            {formReadOnly && activeRecord && canCreateEdit && !activeRecord.buyerAccName && activeRecord.costControlStatus === 'APPROVED' && (
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setBuyerAccTarget(activeRecord);
                  setBuyerAccName(activeRecord.attn || '');
                  setBuyerAccNotes('');
                }}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileSignature className="w-3.5 h-3.5" />
                <span>Catat ACC by Buyer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
                setActiveRecord(null);
              }}
              className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
            >
              {formReadOnly ? 'Tutup' : 'Batal'}
            </button>
            {!formReadOnly && (
              <button
                type="submit"
                disabled={saveMut.isPending}
                className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Perubahan' : 'Ajukan Quotation'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      {/* Approval Modal (Manager / Cost Control) */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                {approvalModal.action === 'APPROVE' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-600" />
                )}
                <span>
                  {approvalModal.stage === 'MANAGER' ? '5.1.2 Konfirmasi Manager' : '5.1.3 Validasi Cost Control'} ({approvalModal.action})
                </span>
              </h3>
              <button onClick={() => setApprovalModal(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-xl space-y-1">
              <div><strong>No. Quotation:</strong> {approvalModal.quotation.quotationNumber}</div>
              <div><strong>Customer:</strong> {approvalModal.quotation.customerName}</div>
              <div><strong>Grand Total:</strong> {formatIDR(approvalModal.quotation.grandTotalAmount)}</div>
              <div><strong>Margin:</strong> {approvalModal.quotation.estimatedMarginPercent}%</div>
            </div>
            {approvalModal.stage === 'COST_CONTROL' && approvalModal.action === 'APPROVE' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Override Credit Limit (Opsional)</label>
                <input
                  type="number"
                  min={0}
                  value={creditOverride}
                  onChange={(e) => setCreditOverride(e.target.value)}
                  placeholder="Kosongkan jika pakai plafon default"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Konfirmasi</label>
              <textarea
                rows={3}
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                placeholder="Catatan approval / penolakan..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setApprovalModal(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer">Batal</button>
              <button
                disabled={approvalMut.isPending}
                onClick={() => approvalMut.mutate()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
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

      {/* Buyer ACC Modal */}
      {buyerAccTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <FileSignature className="w-5 h-5 text-indigo-600" />
                <span>Catat ACC by Buyer</span>
              </h3>
              <button onClick={() => setBuyerAccTarget(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs bg-indigo-50 p-3 rounded-xl space-y-1">
              <div><strong>No. Quotation:</strong> {buyerAccTarget.quotationNumber}</div>
              <div><strong>Buyer:</strong> {buyerAccTarget.customerName}</div>
              <div><strong>Total:</strong> {formatIDR(buyerAccTarget.grandTotalAmount)}</div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama PIC Buyer yang ACC *</label>
                <input
                  type="text"
                  value={buyerAccName}
                  onChange={(e) => setBuyerAccName(e.target.value)}
                  placeholder="Contoh: Bpk. Budi Santoso (Purchasing)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Catatan ACC Buyer</label>
                <textarea
                  rows={2}
                  value={buyerAccNotes}
                  onChange={(e) => setBuyerAccNotes(e.target.value)}
                  placeholder="Misal: Disetujui via email / tanda tangan basah, PO menyusul..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setBuyerAccTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer">Batal</button>
              <button
                disabled={buyerAccMut.isPending}
                onClick={() => buyerAccMut.mutate()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {buyerAccMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan ACC Buyer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Batalkan Quotation"
        message={`Yakin ingin membatalkan quotation ${deleteTarget?.quotationNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
