import React, { useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Pencil,
  Trash2,
  Send,
  CheckCircle2,
  XCircle,
  Eye,
  Save,
  Loader2,
  FileText,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listPurchaseRequestsApi,
  createPurchaseRequestApi,
  updatePurchaseRequestApi,
  submitPurchaseRequestApi,
  approvePurchaseRequestApi,
  deletePurchaseRequestApi,
  printPurchaseRequestApi,
  listAllWarehouseItemsDropdownApi,
  listWarehouseSuppliersApi,
  extractWarehouseErrorMessage,
  PRExpectedFor,
  PRItemPayload,
  PurchaseRequestPayload,
  PurchaseRequestRecord,
} from '../../services/warehousePpicService';
import { formatIDR } from '../../utils/invoiceCalculator';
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

const EXPECTED_FOR_OPTIONS: Array<{ value: PRExpectedFor; label: string }> = [
  { value: 'STOCK', label: 'Stock' },
  { value: 'CAPITAL_EQUIPMENT', label: 'Capital Equipment' },
  { value: 'ENGINEERING', label: 'Engineering' },
  { value: 'PROJECT', label: 'Project' },
];

const emptyPrItem = (): PRItemPayload => ({
  itemId: '',
  supplierPartNo: '',
  description: '',
  unit: 'Roll',
  qty: 1,
  unitPrice: 0,
  forecastMarketing: null,
  averageConsume: null,
  endStock: null,
  otwQty: null,
  etdDate: '',
  etaDate: '',
  incomingWarehouseNote: '',
  suggestedSupplierCode: '',
  notes: '',
});

const emptyPrDraft = (): PurchaseRequestPayload => ({
  prNumber: '',
  date: todayStr(),
  requiredDate: '',
  department: 'PPIC',
  accountingCode: '',
  expectedFor: 'STOCK',
  otherInstruction: '',
  supplierId: '',
  paymentTerm: 'NET 30',
  poCategory: 'RAW_MATERIAL',
  currency: 'IDR',
  taxRate: 11,
  notes: '',
  submitImmediately: true,
  items: [emptyPrItem()],
});

const statusBadge = (st: string) => {
  switch (st) {
    case 'DRAFT':
      return 'bg-slate-200 text-slate-700';
    case 'REQUESTED':
      return 'bg-amber-100 text-amber-800';
    case 'SENT_TO_SUPPLIER':
      return 'bg-blue-100 text-blue-800';
    case 'RECEIVED_PARTIAL':
      return 'bg-indigo-100 text-indigo-800';
    case 'RECEIVED_COMPLETED':
      return 'bg-emerald-100 text-emerald-800';
    case 'REJECTED':
    case 'CANCELLED':
      return 'bg-rose-100 text-rose-800';
    default:
      return 'bg-slate-100 text-slate-700';
  }
};

export const PurchaseRequestsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();

  // Strict RBAC matching backend 3.7.1:
  // Only PPIC (or L0/L1) creates/edits/submits PR; only Purchasing (or L0/L1) approves into PO!
  const canCreateEditPr = isSuperAdmin || isExecutive || userDivision === 'WAREHOUSE_PPIC';
  const canApprovePr = isSuperAdmin || isExecutive || userDivision === 'PURCHASING';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [onlyPrStage, setOnlyPrStage] = useState(false);
  const [search, setSearch] = useState('');

  // Create / Edit / View PR Modal (RM-FIN-102)
  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<PurchaseRequestRecord | null>(null);
  const [draft, setDraft] = useState<PurchaseRequestPayload>(emptyPrDraft);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseRequestRecord | null>(null);

  // Purchasing Approval Modal (APPROVE -> PO / REJECT)
  const [approveTarget, setApproveTarget] = useState<PurchaseRequestRecord | null>(null);
  const [approveAction, setApproveAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [approveForm, setApproveForm] = useState({
    supplierId: '',
    poNumber: '',
    paymentTerm: 'NET 30',
    deliveryTerm: 'Franco Cikarang',
    deliveryTime: '14 hari kerja',
    shipToAddress: 'PT St. Morita Industries — Delta Silicon 3, Cikarang Pusat, Bekasi',
    poCategory: 'RAW_MATERIAL',
    eximDocType: 'DOMESTIC',
    customsDocNumber: '',
    discountPercent: 0,
    taxRate: 11,
    notes: '',
    itemPrices: [] as Array<{
      itemId: string;
      itemName: string;
      qty: number;
      unitPrice: number;
      etdDate: string;
      etaDate: string;
      incomingWarehouseNote: string;
    }>,
  });

  const { data: res, isLoading } = useQuery({
    queryKey: ['warehousePurchaseRequests', page, statusFilter, onlyPrStage, search],
    queryFn: () =>
      listPurchaseRequestsApi({
        page,
        limit: 20,
        status: statusFilter,
        onlyPrStage,
        search: search.trim() || undefined,
      }),
  });
  const prs = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: allItems = [] } = useQuery({
    queryKey: ['warehouseAllItemsDropdown'],
    queryFn: listAllWarehouseItemsDropdownApi,
    staleTime: 60_000,
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ['warehouseSuppliersLookup'],
    queryFn: () => listWarehouseSuppliersApi(),
    staleTime: 5 * 60_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['warehousePurchaseRequests'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseOpenPosForReceiving'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async (submitImmediately: boolean) => {
      const validItems = draft.items
        .filter((it) => it.itemId && Number(it.qty) > 0)
        .map((it) => ({
          ...it,
          qty: Number(it.qty),
          unitPrice: Number(it.unitPrice) || 0,
          forecastMarketing: it.forecastMarketing !== null && it.forecastMarketing !== undefined && String(it.forecastMarketing) !== '' ? Number(it.forecastMarketing) : null,
          averageConsume: it.averageConsume !== null && it.averageConsume !== undefined && String(it.averageConsume) !== '' ? Number(it.averageConsume) : null,
          endStock: it.endStock !== null && it.endStock !== undefined && String(it.endStock) !== '' ? Number(it.endStock) : null,
          otwQty: it.otwQty !== null && it.otwQty !== undefined && String(it.otwQty) !== '' ? Number(it.otwQty) : null,
          etdDate: it.etdDate || null,
          etaDate: it.etaDate || null,
        }));
      if (validItems.length === 0) throw new Error('Minimal 1 item PR wajib dipilih dengan Qty > 0');
      const payload: PurchaseRequestPayload = {
        ...draft,
        prNumber: draft.prNumber?.trim() || null,
        requiredDate: draft.requiredDate || null,
        supplierId: draft.supplierId || null,
        submitImmediately,
        items: validItems,
      };
      if (editingId) return updatePurchaseRequestApi(editingId, payload);
      return createPurchaseRequestApi(payload);
    },
    onSuccess: (_, submitNow) => {
      toast.success(
        editingId
          ? 'Purchase Request berhasil diperbarui'
          : submitNow
          ? 'Purchase Request dikirim ke Purchasing (REQUESTED)'
          : 'Draft Purchase Request berhasil disimpan'
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRecord(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menyimpan Purchase Request')),
  });

  const submitMut = useMutation({
    mutationFn: (id: string) => submitPurchaseRequestApi(id),
    onSuccess: () => {
      toast.success('PR berhasil disubmit ke Purchasing (Status: REQUESTED)');
      invalidate();
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal submit PR')),
  });

  const approveMut = useMutation({
    mutationFn: () => {
      if (!approveTarget) throw new Error('PR belum dipilih');
      if (approveAction === 'APPROVE' && !approveForm.supplierId) {
        throw new Error('Supplier wajib dipilih saat Approve PR menjadi PO');
      }
      return approvePurchaseRequestApi(approveTarget.id, {
        action: approveAction,
        supplierId: approveForm.supplierId || null,
        poNumber: approveForm.poNumber.trim() || null,
        paymentTerm: approveForm.paymentTerm || null,
        deliveryTerm: approveForm.deliveryTerm || null,
        deliveryTime: approveForm.deliveryTime || null,
        shipToAddress: approveForm.shipToAddress || null,
        poCategory: approveForm.poCategory || null,
        eximDocType: approveForm.eximDocType || null,
        customsDocNumber: approveForm.customsDocNumber || null,
        discountPercent: Number(approveForm.discountPercent) || 0,
        taxRate: Number(approveForm.taxRate) || 11,
        itemPrices:
          approveAction === 'APPROVE'
            ? approveForm.itemPrices.map((ip) => ({
                itemId: ip.itemId,
                unitPrice: Number(ip.unitPrice) || 0,
                etdDate: ip.etdDate || null,
                etaDate: ip.etaDate || null,
                incomingWarehouseNote: ip.incomingWarehouseNote || null,
              }))
            : undefined,
        notes: approveForm.notes || null,
      });
    },
    onSuccess: () => {
      toast.success(
        approveAction === 'APPROVE'
          ? 'PR berhasil di-Approve menjadi PO Supplier (SENT_TO_SUPPLIER)'
          : 'PR ditolak (REJECTED)'
      );
      invalidate();
      setApproveTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal memproses approval PR')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deletePurchaseRequestApi(id),
    onSuccess: () => {
      toast.success('PR / PO berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menghapus PR')),
  });

  const openPrModal = (r: PurchaseRequestRecord | null, readOnly: boolean) => {
    setActiveRecord(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyPrDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        prNumber: r.prNumber || '',
        date: r.date,
        requiredDate: r.requiredDate || '',
        department: r.department || 'PPIC',
        accountingCode: r.accountingCode || '',
        expectedFor: r.expectedFor || 'STOCK',
        otherInstruction: r.otherInstruction || '',
        supplierId: r.supplierId || '',
        paymentTerm: r.paymentTerm || 'NET 30',
        poCategory: r.poCategory || 'RAW_MATERIAL',
        currency: r.currency || 'IDR',
        taxRate: r.taxRate ?? 11,
        notes: r.notes || '',
        submitImmediately: r.status !== 'DRAFT',
        items:
          r.items.length > 0
            ? r.items.map((it) => ({
                itemId: it.itemId,
                supplierPartNo: it.supplierPartNo || '',
                description: it.description || '',
                unit: it.unit || 'Roll',
                qty: it.qty,
                unitPrice: it.unitPrice,
                forecastMarketing: it.forecastMarketing ?? null,
                averageConsume: it.averageConsume ?? null,
                endStock: it.endStock ?? null,
                otwQty: it.otwQty ?? null,
                etdDate: it.etdDate || '',
                etaDate: it.etaDate || '',
                incomingWarehouseNote: it.incomingWarehouseNote || '',
                suggestedSupplierCode: it.suggestedSupplierCode || '',
                notes: it.notes || '',
              }))
            : [emptyPrItem()],
      });
    }
    setFormOpen(true);
  };

  const openApproveModal = (r: PurchaseRequestRecord, action: 'APPROVE' | 'REJECT') => {
    setApproveTarget(r);
    setApproveAction(action);
    setApproveForm({
      supplierId: r.supplierId || '',
      poNumber: r.poNumber && r.poNumber.startsWith('PO/') ? r.poNumber : '',
      paymentTerm: r.paymentTerm || 'NET 30',
      deliveryTerm: r.deliveryTerm || 'Franco Cikarang',
      deliveryTime: r.deliveryTime || '14 hari kerja',
      shipToAddress: r.shipToAddress || 'PT St. Morita Industries — Delta Silicon 3, Cikarang Pusat, Bekasi',
      poCategory: r.poCategory || 'RAW_MATERIAL',
      eximDocType: r.eximDocType || 'DOMESTIC',
      customsDocNumber: r.customsDocNumber || '',
      discountPercent: r.discountPercent || 0,
      taxRate: r.taxRate ?? 11,
      notes: '',
      itemPrices: r.items.map((it) => ({
        itemId: it.itemId,
        itemName: `${it.itemCode || ''} ${it.itemName || ''}`.trim(),
        qty: it.qty,
        unitPrice: it.unitPrice || 0,
        etdDate: it.etdDate || '',
        etaDate: it.etaDate || '',
        incomingWarehouseNote: it.incomingWarehouseNote || '',
      })),
    });
  };

  const excelColumns: ExcelColumn<PurchaseRequestRecord>[] = [
    { key: 'prNumber', header: 'REQ No. (PR)', mono: true, getValue: (r) => r.prNumber || '-' },
    { key: 'poNumber', header: 'No. PO Supplier', mono: true, getValue: (r) => r.poNumber },
    { key: 'date', header: 'Tgl PR', mono: true, getValue: (r) => r.date },
    { key: 'requiredDate', header: 'Date Required', mono: true, getValue: (r) => r.requiredDate || '-' },
    { key: 'department', header: 'Dept', getValue: (r) => r.department },
    { key: 'expectedFor', header: 'Expected For', getValue: (r) => r.expectedFor || '-' },
    { key: 'supplierName', header: 'Supplier', minWidth: 'min-w-[170px]', getValue: (r) => r.supplierName || '(Belum Ditentukan)' },
    { key: 'totalQty', header: 'Total Qty', align: 'right', mono: true, getValue: (r) => r.totalQty },
    { key: 'totalQtyReceived', header: 'Qty Diterima', align: 'right', mono: true, getValue: (r) => r.totalQtyReceived },
    { key: 'receivingProgressPercent', header: 'Progress (%)', align: 'right', mono: true, getValue: (r) => `${r.receivingProgressPercent}%` },
    { key: 'grandTotalAmount', header: 'Grand Total', align: 'right', mono: true, getValue: (r) => r.grandTotalAmount, render: (r) => formatIDR(r.grandTotalAmount) },
    { key: 'requestedByName', header: 'Pemohon (PPIC)', getValue: (r) => r.requestedByName || '-' },
    { key: 'approvedByPurchasing', header: 'Approved Purchasing', getValue: (r) => r.approvedByPurchasing || '-' },
    { key: 'status', header: 'Status', align: 'center', getValue: (r) => r.status },
  ];

  return (
    <div className="space-y-4">
      {/* RBAC Flow Hint */}
      <div className="bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2.5 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong>Alur 3.7 Purchase Request (RM-FIN-102):</strong> Hanya <strong>PPIC (Warehouse &amp; PPIC)</strong> yang membuat/submit PR (<code className="font-mono">DRAFT → REQUESTED</code>), dan hanya <strong>Purchasing</strong> yang meng-Approve menjadi PO Supplier resmi (<code className="font-mono">SENT_TO_SUPPLIER</code>).
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Cari REQ No, PO No, supplier..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">DRAFT</option>
            <option value="REQUESTED">REQUESTED (Menunggu Purchasing)</option>
            <option value="SENT_TO_SUPPLIER">SENT_TO_SUPPLIER (PO Terbit)</option>
            <option value="RECEIVED_PARTIAL">RECEIVED_PARTIAL</option>
            <option value="RECEIVED_COMPLETED">RECEIVED_COMPLETED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input type="checkbox" checked={onlyPrStage} onChange={(e) => { setOnlyPrStage(e.target.checked); setPage(1); }} />
            <span>Hanya Tahap PR</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('warehouse-purchase-requests', excelColumns, prs)}
            exportDisabled={prs.length === 0}
          />
          {canCreateEditPr && (
            <button
              type="button"
              onClick={() => openPrModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Purchase Request (RM-FIN-102)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Purchase Request & PO Supplier (3.7) — Tabel Excel"
          columns={excelColumns}
          rows={prs}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada Purchase Request."
          onRowClick={(r) => openPrModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'PR',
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
                  <th className="p-3 border-r border-slate-200">REQ No. &amp; PO No.</th>
                  <th className="p-3 border-r border-slate-200">Dept / Expected For</th>
                  <th className="p-3 border-r border-slate-200">Supplier &amp; Item</th>
                  <th className="p-3 border-r border-slate-200 text-right">Qty &amp; Nilai</th>
                  <th className="p-3 border-r border-slate-200 text-center">Status &amp; Approval</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Purchase Request...</td></tr>
                ) : prs.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada data Purchase Request.</td></tr>
                ) : (
                  prs.map((r) => {
                    const editable = canCreateEditPr && ['DRAFT', 'REQUESTED', 'REJECTED'].includes(r.status);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="p-3 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-mono font-bold text-sky-700">{r.prNumber || r.poNumber}</div>
                          {r.prNumber && r.poNumber !== r.prNumber && (
                            <div className="text-[11px] font-mono text-emerald-700 font-bold">PO: {r.poNumber}</div>
                          )}
                          <div className="text-[11px] text-slate-500">Tgl: {r.date} {r.requiredDate ? `• Req: ${r.requiredDate}` : ''}</div>
                        </td>
                        <td className="p-3 border-r border-slate-200">
                          <div className="font-bold text-slate-800">{r.department}</div>
                          <div className="text-[11px] text-slate-500">For: {r.expectedFor || 'STOCK'}</div>
                          {r.requestedByName && <div className="text-[11px] text-slate-500">Oleh: {r.requestedByName}</div>}
                        </td>
                        <td className="p-3 border-r border-slate-200">
                          <div className="font-semibold text-slate-900">{r.supplierName || <span className="italic text-slate-400">Menunggu Purchasing</span>}</div>
                          <div className="text-[11px] text-slate-500">{r.items.length} baris item • Progress Terima: <strong>{r.receivingProgressPercent}%</strong></div>
                        </td>
                        <td className="p-3 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                          <div className="font-bold text-slate-900">{r.totalQty.toLocaleString('id-ID')} ({r.totalQtyReceived} rcv)</div>
                          <div className="text-[11px] text-emerald-700">{formatIDR(r.grandTotalAmount)}</div>
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center space-y-1">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${statusBadge(r.status)}`}>
                            {r.status}
                          </span>
                          {r.approvedByPurchasing && (
                            <div className="text-[10px] text-slate-500">Acc: {r.approvedByPurchasing}</div>
                          )}
                          {canCreateEditPr && r.status === 'DRAFT' && (
                            <div>
                              <button
                                type="button"
                                onClick={() => submitMut.mutate(r.id)}
                                className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Send className="w-2.5 h-2.5" /> Submit ke Purchasing
                              </button>
                            </div>
                          )}
                          {canApprovePr && r.status === 'REQUESTED' && (
                            <div className="flex justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => openApproveModal(r, 'APPROVE')}
                                className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Approve → PO
                              </button>
                              <button
                                type="button"
                                onClick={() => openApproveModal(r, 'REJECT')}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openPrModal(r, true)} title="Lihat Form RM-FIN-102" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => printPurchaseRequestApi(r.id).catch((e) => toast.error(extractWarehouseErrorMessage(e)))} title="Cetak RM-FIN-102" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {editable && (
                              <button type="button" onClick={() => openPrModal(r, false)} title="Edit PR" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {editable && (
                              <button type="button" onClick={() => setDeleteTarget(r)} title="Hapus PR" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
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

      {/* Modal 1: Form RM-FIN-102 Purchase Requisition (PaperFormModal) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRecord(null); }}
        toolbarTitle={
          viewOnly
            ? `PREVIEW PURCHASE REQUISITION — ${activeRecord?.prNumber || activeRecord?.poNumber || ''} (RM-FIN-102)`
            : editingId
            ? `EDIT PURCHASE REQUISITION — ${draft.prNumber || ''} (RM-FIN-102)`
            : 'FORM PURCHASE REQUISITION BARU (RM-FIN-102)'
        }
        onPrint={
          activeRecord
            ? () => printPurchaseRequestApi(activeRecord.id).catch((e) => toast.error(extractWarehouseErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[1080px]"
      >
        <div className="space-y-3">
          <PaperFormHeader
            title="PURCHASE REQUISITION"
            subtitle={`MODUL 3.7 — ${activeRecord?.prNumber || draft.prNumber || 'AUTO REQ NO.'} • STATUS: ${activeRecord?.status || 'BARU'}`}
          />

          {/* Header Grid matching PR-0830926-04 rev2.pdf */}
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">REQ NO.</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} value={draft.prNumber || ''} onChange={(e) => setDraft({ ...draft, prNumber: e.target.value })} placeholder="Auto PR/YYYYMM/..." className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DATE *</div>
              <div className="col-span-4 p-1">
                <input type="date" disabled={viewOnly} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DEPARTMENT</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} className="w-full px-1.5 py-1 font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DATE REQUIRED</div>
              <div className="col-span-4 p-1">
                <input type="date" disabled={viewOnly} value={draft.requiredDate || ''} onChange={(e) => setDraft({ ...draft, requiredDate: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ACCOUNTING CODE</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} value={draft.accountingCode || ''} onChange={(e) => setDraft({ ...draft, accountingCode: e.target.value })} placeholder="Opsional" className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER (OPS)</div>
              <div className="col-span-4 p-1">
                <select disabled={viewOnly} value={draft.supplierId || ''} onChange={(e) => setDraft({ ...draft, supplierId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">-- Ditentukan Purchasing --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">EXPECTED FOR</div>
              <div className="col-span-10 px-2.5 py-1.5 flex flex-wrap items-center gap-5">
                {EXPECTED_FOR_OPTIONS.map((opt) => (
                  <label key={opt.value} className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={viewOnly}
                      checked={(draft.expectedFor || 'STOCK') === opt.value}
                      onChange={() => setDraft({ ...draft, expectedFor: opt.value })}
                      className="w-3.5 h-3.5 accent-black"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">OTHER INSTRUCTION</div>
              <div className="col-span-10 p-1">
                <input type="text" disabled={viewOnly} value={draft.otherInstruction || ''} onChange={(e) => setDraft({ ...draft, otherInstruction: e.target.value })} placeholder="Instruksi khusus pengiriman / sertifikat COA / urgent..." className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {/* Items Table with Grouped Header matching RM-FIN-102 */}
          <div className="overflow-x-auto border border-black">
            <table className="w-full border-collapse text-[11px] min-w-[960px]">
              <thead>
                <tr className="bg-slate-100 border-b border-black font-extrabold text-center uppercase">
                  <th rowSpan={2} className="p-1.5 border-r border-black w-8">No</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black min-w-[180px]">Item / Part# Morita</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-28">Part# Supplier</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-32">Size / Desc</th>
                  <th colSpan={4} className="p-1 border-r border-black bg-sky-50">Reference of Stock Data</th>
                  <th colSpan={5} className="p-1 border-r border-black bg-emerald-50">Purchasing Plan</th>
                  {!viewOnly && <th rowSpan={2} className="p-1 w-8">×</th>}
                </tr>
                <tr className="bg-slate-50 border-b border-black font-bold text-center">
                  <th className="p-1 border-r border-black w-16">Fcst Mkt</th>
                  <th className="p-1 border-r border-black w-16">Avg Cons</th>
                  <th className="p-1 border-r border-black w-16">End Stk</th>
                  <th className="p-1 border-r border-black w-16">OTW</th>
                  <th className="p-1 border-r border-black w-20">QTY *</th>
                  <th className="p-1 border-r border-black w-28">ETD</th>
                  <th className="p-1 border-r border-black w-28">ETA</th>
                  <th className="p-1 border-r border-black w-24">Inc. WH</th>
                  <th className="p-1 border-r border-black w-20">Sup Code</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {draft.items.map((line, idx) => (
                  <tr key={idx}>
                    <td className="p-1 border-r border-black text-center font-mono">{idx + 1}</td>
                    <td className="p-1 border-r border-black">
                      <select
                        disabled={viewOnly}
                        value={line.itemId}
                        onChange={(e) => {
                          const iid = e.target.value;
                          const it = allItems.find((x) => x.id === iid);
                          setDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    itemId: iid,
                                    supplierPartNo: it?.supplierPartNo || x.supplierPartNo || '',
                                    description: it?.dimensionText || (it?.widthMm ? `${it.widthMm}mm x ${it.lengthM ?? '-'}m` : x.description || ''),
                                    unit: it?.unit || x.unit || 'Roll',
                                    endStock: it ? it.availableStockQty : x.endStock,
                                    unitPrice: it?.purchasePrice ?? it?.unitPrice ?? x.unitPrice,
                                  }
                                : x
                            ),
                          }));
                        }}
                        className="w-full px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100 font-semibold"
                      >
                        <option value="">-- Pilih Item --</option>
                        {allItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            [{it.itemCode}] {it.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="text" disabled={viewOnly} value={line.supplierPartNo || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, supplierPartNo: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="text" disabled={viewOnly} value={line.description || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)) }))} className="w-full px-1 py-1 border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="number" disabled={viewOnly} value={line.forecastMarketing ?? ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, forecastMarketing: e.target.value === '' ? null : Number(e.target.value) } : x)) }))} className="w-full px-1 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="number" disabled={viewOnly} value={line.averageConsume ?? ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, averageConsume: e.target.value === '' ? null : Number(e.target.value) } : x)) }))} className="w-full px-1 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="number" disabled={viewOnly} placeholder="Auto" value={line.endStock ?? ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, endStock: e.target.value === '' ? null : Number(e.target.value) } : x)) }))} className="w-full px-1 py-1 font-mono text-right border border-slate-300 bg-slate-50" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="number" disabled={viewOnly} placeholder="Auto" value={line.otwQty ?? ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, otwQty: e.target.value === '' ? null : Number(e.target.value) } : x)) }))} className="w-full px-1 py-1 font-mono text-right border border-slate-300 bg-slate-50" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="number" min={0.01} step="any" disabled={viewOnly} value={line.qty} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)) }))} className="w-full px-1 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="date" disabled={viewOnly} value={line.etdDate || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, etdDate: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="date" disabled={viewOnly} value={line.etaDate || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, etaDate: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="text" disabled={viewOnly} placeholder="Nov w1" value={line.incomingWarehouseNote || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, incomingWarehouseNote: e.target.value } : x)) }))} className="w-full px-1 py-1 border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input type="text" disabled={viewOnly} placeholder="S00035" value={line.suggestedSupplierCode || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, suggestedSupplierCode: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                    </td>
                    {!viewOnly && (
                      <td className="p-1 text-center">
                        {draft.items.length > 1 && (
                          <button type="button" onClick={() => setDraft((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))} className="text-rose-600 font-bold cursor-pointer">×</button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!viewOnly && (
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, items: [...p.items, emptyPrItem()] }))}
              className="px-3 py-1 rounded border border-black bg-slate-50 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Baris Item PR
            </button>
          )}

          {/* Signature Block */}
          <div className="grid grid-cols-3 border border-black divide-x divide-black text-center text-xs">
            <div className="p-2">
              <div className="font-bold uppercase text-[11px]">Requested By (PPIC)</div>
              <div className="h-10 flex items-center justify-center font-semibold">{activeRecord?.requestedByName || authUser?.name || 'PPIC'}</div>
            </div>
            <div className="p-2">
              <div className="font-bold uppercase text-[11px]">Approved By (Purchasing)</div>
              <div className="h-10 flex items-center justify-center font-semibold text-emerald-700">{activeRecord?.approvedByPurchasing || 'Menunggu Approval'}</div>
            </div>
            <div className="p-2">
              <div className="font-bold uppercase text-[11px]">PO Number / Status</div>
              <div className="h-10 flex items-center justify-center font-mono font-bold text-blue-700">
                {activeRecord ? `${activeRecord.poNumber} (${activeRecord.status})` : 'AUTO'}
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-FIN-102" />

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
                  <span>{editingId ? 'Simpan Perubahan' : 'Simpan & Kirim ke Purchasing'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </PaperFormModal>

      {/* Modal 2: Purchasing Approve PR -> Terbitkan PO Supplier (RM-PRC-307) */}
      <PaperFormModal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        toolbarTitle={`${approveAction === 'APPROVE' ? 'APPROVE PR → TERBITKAN PO SUPPLIER' : 'TOLAK PURCHASE REQUEST'} — ${approveTarget?.prNumber || ''}`}
        maxWidthClass="max-w-[880px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); approveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title={approveAction === 'APPROVE' ? 'APPROVAL PR & PENERBITAN PO SUPPLIER' : 'PENOLAKAN PURCHASE REQUEST'}
            subtitle={`REQ NO: ${approveTarget?.prNumber || '-'} • PEMOHON: ${approveTarget?.requestedByName || '-'}`}
          />

          {approveAction === 'APPROVE' ? (
            <>
              <div className="border border-black text-xs">
                <div className="grid grid-cols-12 border-b border-black">
                  <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER RESMI *</div>
                  <div className="col-span-5 border-r border-black p-1">
                    <select required value={approveForm.supplierId} onChange={(e) => setApproveForm({ ...approveForm, supplierId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold">
                      <option value="">-- Pilih Supplier --</option>
                      {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                    </select>
                  </div>
                  <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. PO RESMI</div>
                  <div className="col-span-2 p-1">
                    <input type="text" placeholder="Auto PO/..." value={approveForm.poNumber} onChange={(e) => setApproveForm({ ...approveForm, poNumber: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
                  </div>
                </div>
                <div className="grid grid-cols-12 border-b border-black">
                  <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">PAYMENT / DELIVERY TERM</div>
                  <div className="col-span-5 border-r border-black p-1 flex gap-1">
                    <input type="text" placeholder="Payment Term" value={approveForm.paymentTerm} onChange={(e) => setApproveForm({ ...approveForm, paymentTerm: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
                    <input type="text" placeholder="Delivery Term" value={approveForm.deliveryTerm} onChange={(e) => setApproveForm({ ...approveForm, deliveryTerm: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
                  </div>
                  <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DISC % / TAX %</div>
                  <div className="col-span-2 p-1 flex gap-1">
                    <input type="number" min={0} max={100} value={approveForm.discountPercent} onChange={(e) => setApproveForm({ ...approveForm, discountPercent: Number(e.target.value) || 0 })} className="w-1/2 px-1 py-1 font-mono text-right border border-slate-300" />
                    <input type="number" min={0} max={100} value={approveForm.taxRate} onChange={(e) => setApproveForm({ ...approveForm, taxRate: Number(e.target.value) || 0 })} className="w-1/2 px-1 py-1 font-mono text-right border border-slate-300" />
                  </div>
                </div>
                <div className="grid grid-cols-12">
                  <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">EXIM &amp; ALAMAT KIRIM</div>
                  <div className="col-span-9 p-1 flex gap-1.5">
                    <select value={approveForm.eximDocType} onChange={(e) => setApproveForm({ ...approveForm, eximDocType: e.target.value })} className="w-32 px-1.5 py-1 border border-slate-300 bg-white">
                      <option value="DOMESTIC">DOMESTIC</option>
                      <option value="BC_23">BC 2.3</option>
                      <option value="BC_27">BC 2.7</option>
                      <option value="BC_40">BC 4.0</option>
                    </select>
                    <input type="text" value={approveForm.shipToAddress} onChange={(e) => setApproveForm({ ...approveForm, shipToAddress: e.target.value })} className="flex-1 px-1.5 py-1 border border-slate-300" />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-black">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-black font-bold">
                      <th className="p-2 border-r border-black text-left">Item</th>
                      <th className="p-2 border-r border-black text-right w-20">Qty</th>
                      <th className="p-2 border-r border-black text-right w-36">Harga Satuan (PO)</th>
                      <th className="p-2 border-r border-black w-32">ETD</th>
                      <th className="p-2 w-32">ETA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {approveForm.itemPrices.map((ip, idx) => (
                      <tr key={ip.itemId}>
                        <td className="px-2 py-1.5 border-r border-black font-semibold">{ip.itemName}</td>
                        <td className="px-2 py-1.5 border-r border-black text-right font-mono">{ip.qty}</td>
                        <td className="p-1 border-r border-black">
                          <input type="number" min={0} value={ip.unitPrice} onChange={(e) => setApproveForm((p) => ({ ...p, itemPrices: p.itemPrices.map((x, i) => (i === idx ? { ...x, unitPrice: Number(e.target.value) || 0 } : x)) }))} className="w-full px-1.5 py-1 font-mono text-right font-bold border border-slate-300" />
                        </td>
                        <td className="p-1 border-r border-black">
                          <input type="date" value={ip.etdDate} onChange={(e) => setApproveForm((p) => ({ ...p, itemPrices: p.itemPrices.map((x, i) => (i === idx ? { ...x, etdDate: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300" />
                        </td>
                        <td className="p-1">
                          <input type="date" value={ip.etaDate} onChange={(e) => setApproveForm((p) => ({ ...p, itemPrices: p.itemPrices.map((x, i) => (i === idx ? { ...x, etaDate: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          <div className="border border-black text-xs grid grid-cols-12">
            <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN PURCHASING</div>
            <div className="col-span-9 p-1">
              <textarea rows={2} value={approveForm.notes} onChange={(e) => setApproveForm({ ...approveForm, notes: e.target.value })} placeholder={approveAction === 'APPROVE' ? 'Catatan untuk PO / supplier...' : 'Alasan penolakan PR...'} className="w-full px-1.5 py-1 border border-slate-300" />
            </div>
          </div>

          <PaperFormFooter formCode="RM-PRC-307" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApproveTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button
              type="submit"
              disabled={approveMut.isPending}
              className={`px-5 py-1.5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                approveAction === 'APPROVE' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {approveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : approveAction === 'APPROVE' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
              <span>{approveAction === 'APPROVE' ? 'Approve & Terbitkan PO' : 'Konfirmasi Reject PR'}</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Purchase Request"
        message={`Yakin ingin menghapus ${deleteTarget?.prNumber || deleteTarget?.poNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
