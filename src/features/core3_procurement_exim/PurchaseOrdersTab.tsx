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
  Send,
  FileText,
  BarChart3,
  ShoppingCart,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listPurchaseOrdersPgApi,
  getPurchaseOrdersRecapApi,
  createPurchaseOrderPgApi,
  updatePurchaseOrderPgApi,
  validatePurchaseOrderPgApi,
  deletePurchaseOrderPgApi,
  printPurchaseOrderPgApi,
  listAllSuppliersDropdownApi,
  extractPurchasingErrorMessage,
  PO_CATEGORY_OPTIONS,
  SupplierPORecord,
  SupplierPOPayload,
  SupplierPOItemPayload,
} from '../../services/purchasingService';
import { listAllWarehouseItemsDropdownApi } from '../../services/warehousePpicService';
import { useRBAC } from '../../hooks/useRBAC';
import { useAuthStore } from '../../store/useAuthStore';
import { formatIDR } from '../../utils/invoiceCalculator';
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

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const fmtMoney = (val: number, cur = 'IDR') => {
  if ((cur || 'IDR').toUpperCase() === 'IDR') return formatIDR(val);
  return `${cur.toUpperCase()} ${Number(val || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

interface DraftPOItem extends SupplierPOItemPayload {
  moritaCode?: string;
}

const emptyPOItem = (): DraftPOItem => ({
  itemId: '',
  moritaCode: '',
  supplierPartNo: '',
  description: '',
  unit: 'Roll',
  qty: 1,
  unitPrice: 0,
  etdDate: '',
  etaDate: '',
  incomingWarehouseNote: '',
  notes: '',
});

const emptyPODraft = (actorName: string): Omit<SupplierPOPayload, 'items'> & { items: DraftPOItem[] } => ({
  poNumber: '',
  prNumber: '',
  supplierId: '',
  date: todayStr(),
  requiredDate: '',
  poCategory: 'PO_BARU',
  taxType: 'PAJAK',
  usagePurpose: 'Produksi / Stock',
  attentionUp: '',
  etdNote: 'ASAP',
  paymentTerm: '30 Days after Invoice',
  deliveryTerm: 'Franco Cikarang',
  deliveryTime: '14 hari kerja',
  shipToAddress: 'PT St. Morita Industries — Jl. Pinang Blok F16 No. 21, Delta Silicon 3, Kaw. Lippo Cikarang, Bekasi',
  eximDocType: 'DOMESTIC',
  customsDocNumber: '',
  currency: 'IDR',
  discountPercent: 0,
  discountAmount: null,
  taxRate: 11,
  preparedBy: actorName,
  checkedBy: '',
  approvedBy: '',
  issueImmediately: true,
  notes: '',
  items: [emptyPOItem()],
});

const poStatusBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'RECEIVED_COMPLETED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'RECEIVED_PARTIAL') return 'bg-sky-100 text-sky-800';
  if (s === 'SENT_TO_SUPPLIER') return 'bg-blue-100 text-blue-800';
  if (s === 'REQUESTED') return 'bg-amber-100 text-amber-800';
  if (s === 'REJECTED' || s === 'CANCELLED') return 'bg-rose-100 text-rose-800';
  return 'bg-slate-100 text-slate-700';
};

export const PurchaseOrdersTab: React.FC = () => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canCreateEdit = isSuperAdmin || isExecutive || userDivision === 'PURCHASING';
  const canValidate = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'PURCHASING');

  const [subTab, setSubTab] = useState<'list' | 'recap'>('list');
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [eximFilter, setEximFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [includePrDrafts, setIncludePrDrafts] = useState(true);

  const [recapYear, setRecapYear] = useState(new Date().getFullYear());
  const [recapSupplier, setRecapSupplier] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<SupplierPORecord | null>(null);
  const [draft, setDraft] = useState(() => emptyPODraft(authUser?.name || 'Purchasing'));
  const [deleteTarget, setDeleteTarget] = useState<SupplierPORecord | null>(null);

  const { data: poRes, isLoading } = useQuery({
    queryKey: ['purchasingOrders', page, search, statusFilter, supplierFilter, eximFilter, catFilter, includePrDrafts],
    queryFn: () =>
      listPurchaseOrdersPgApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: statusFilter,
        supplierId: supplierFilter,
        eximDocType: eximFilter,
        poCategory: catFilter,
        includePrDrafts,
      }),
    enabled: subTab === 'list',
  });
  const pos = poRes?.data || [];
  const totalPages = poRes?.meta?.totalPages || poRes?.meta?.total_pages || 1;
  const totalItems = poRes?.meta?.totalItems ?? poRes?.meta?.total ?? pos.length;

  const { data: recap, isLoading: recapLoading } = useQuery({
    queryKey: ['purchasingOrdersRecap', recapYear, recapSupplier],
    queryFn: () => getPurchaseOrdersRecapApi({ year: recapYear, supplierId: recapSupplier }),
    enabled: subTab === 'recap',
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['purchasingSuppliersDropdown'],
    queryFn: listAllSuppliersDropdownApi,
    staleTime: 60_000,
  });
  const { data: allItems = [] } = useQuery({
    queryKey: ['warehouseAllItemsDropdown'],
    queryFn: listAllWarehouseItemsDropdownApi,
    staleTime: 60_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['purchasingOrders'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingOrdersRecap'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['warehousePurchaseRequests'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseOpenPosForReceiving'] });
  };

  const saveMut = useMutation({
    mutationFn: async (issueImmediately: boolean) => {
      if (!draft.supplierId) throw new Error('Supplier wajib dipilih');
      const validItems = draft.items
        .filter((it) => it.itemId && Number(it.qty) > 0)
        .map(({ moritaCode: _m, ...rest }) => ({
          ...rest,
          qty: Number(rest.qty),
          unitPrice: Number(rest.unitPrice) || 0,
          etdDate: rest.etdDate || null,
          etaDate: rest.etaDate || null,
        }));
      if (validItems.length === 0) throw new Error('Minimal 1 item PO dengan Qty > 0 wajib diisi');

      const effectiveTaxRate = draft.taxType === 'NON_PAJAK' ? 0 : Number(draft.taxRate) || 0;
      const payload: SupplierPOPayload = {
        ...draft,
        poNumber: draft.poNumber?.trim() || null,
        prNumber: draft.prNumber?.trim() || null,
        requiredDate: draft.requiredDate || null,
        discountPercent: Number(draft.discountPercent) || 0,
        taxRate: effectiveTaxRate,
        issueImmediately,
        items: validItems,
      };
      if (editingId) return updatePurchaseOrderPgApi(editingId, payload);
      return createPurchaseOrderPgApi(payload);
    },
    onSuccess: (saved, issueNow) => {
      toast.success(
        editingId
          ? `PO ${saved.poNumber} berhasil diperbarui`
          : issueNow
          ? `PO ${saved.poNumber} resmi diterbitkan (SENT_TO_SUPPLIER — siap Receiving)`
          : `Draft PO ${saved.poNumber} berhasil disimpan`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRecord(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menyimpan Purchase Order')),
  });

  const validateMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'CHECK' | 'RELEASE' | 'CANCEL' }) =>
      validatePurchaseOrderPgApi(id, { action }),
    onSuccess: (updated, vars) => {
      const msg =
        vars.action === 'RELEASE'
          ? `PO ${updated.poNumber} resmi diterbitkan (SENT_TO_SUPPLIER)`
          : vars.action === 'CHECK'
          ? `PO ${updated.poNumber} telah diperiksa (Checked)`
          : `PO ${updated.poNumber} dibatalkan`;
      toast.success(msg);
      invalidate();
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal memvalidasi PO')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deletePurchaseOrderPgApi(id),
    onSuccess: () => {
      toast.success('Purchase Order berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menghapus PO')),
  });

  const openModal = (r: SupplierPORecord | null, readOnly: boolean) => {
    setActiveRecord(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyPODraft(authUser?.name || 'Purchasing'));
    } else {
      setEditingId(r.id);
      setDraft({
        poNumber: r.poNumber,
        prNumber: r.prNumber || '',
        supplierId: r.supplierId || '',
        date: r.date || todayStr(),
        requiredDate: r.requiredDate || '',
        poCategory: r.poCategory || 'PO_BARU',
        taxType: r.taxType || 'PAJAK',
        usagePurpose: r.usagePurpose || '',
        attentionUp: r.attentionUp || '',
        etdNote: r.etdNote || 'ASAP',
        paymentTerm: r.paymentTerm || '30 Days after Invoice',
        deliveryTerm: r.deliveryTerm || '',
        deliveryTime: r.deliveryTime || '',
        shipToAddress: r.shipToAddress || 'PT St. Morita Industries — Delta Silicon 3, Cikarang, Bekasi',
        eximDocType: r.eximDocType || 'DOMESTIC',
        customsDocNumber: r.customsDocNumber || '',
        currency: r.currency || 'IDR',
        discountPercent: r.discountPercent || 0,
        discountAmount: r.discountAmount || null,
        taxRate: r.taxType === 'NON_PAJAK' ? 0 : r.taxRate ?? 11,
        preparedBy: r.preparedBy || authUser?.name || 'Purchasing',
        checkedBy: r.checkedBy || '',
        approvedBy: r.approvedBy || '',
        issueImmediately: r.status !== 'DRAFT',
        notes: r.notes || '',
        items:
          r.items.length > 0
            ? r.items.map((it) => ({
                itemId: it.itemId,
                moritaCode: it.partNo || it.itemCode || '',
                supplierPartNo: it.supplierPartNo || '',
                description: it.description || '',
                unit: it.unit || 'Roll',
                qty: it.qty,
                unitPrice: it.unitPrice,
                etdDate: it.etdDate || '',
                etaDate: it.etaDate || '',
                incomingWarehouseNote: it.incomingWarehouseNote || '',
                notes: it.notes || '',
              }))
            : [emptyPOItem()],
      });
    }
    setFormOpen(true);
  };

  // Live financial calculations inside form
  const poSubtotal = draft.items.reduce((acc, it) => acc + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0);
  const poDiscAmt = poSubtotal * ((Number(draft.discountPercent) || 0) / 100);
  const poAfterDisc = poSubtotal - poDiscAmt;
  const effectiveTax = draft.taxType === 'NON_PAJAK' ? 0 : Number(draft.taxRate) || 0;
  const poTaxAmt = poAfterDisc * (effectiveTax / 100);
  const poGrandTotal = poAfterDisc + poTaxAmt;

  const poExcelColumns: ExcelColumn<SupplierPORecord>[] = [
    { key: 'poNumber', header: 'NO. PO', mono: true, getValue: (r) => r.poNumber },
    { key: 'prNumber', header: 'NO. PR', mono: true, getValue: (r) => r.prNumber || '-' },
    { key: 'date', header: 'TGL PO', mono: true, getValue: (r) => r.date },
    { key: 'supplierCode', header: 'KODE SUP', mono: true, getValue: (r) => r.supplierCode || '-' },
    { key: 'supplierName', header: 'SUPPLIER', minWidth: 'min-w-[180px]', getValue: (r) => r.supplierName || '-' },
    { key: 'poCategory', header: 'CATEGORY', getValue: (r) => r.poCategory || '-' },
    { key: 'taxType', header: 'PAJAK', align: 'center', getValue: (r) => r.taxType || 'PAJAK' },
    { key: 'eximDocType', header: 'EXIM / BC', mono: true, getValue: (r) => `${r.eximDocType || 'DOMESTIC'}${r.customsDocNumber ? ` (${r.customsDocNumber})` : ''}` },
    { key: 'paymentTerm', header: 'PAYMENT TERM', getValue: (r) => r.paymentTerm || '-' },
    { key: 'totalQty', header: 'QTY', align: 'right', mono: true, getValue: (r) => `${r.totalQty} (${r.totalQtyReceived} rcv)` },
    { key: 'receivingProgressPercent', header: 'PROGRESS', align: 'right', mono: true, getValue: (r) => `${r.receivingProgressPercent}%` },
    { key: 'grandTotalAmount', header: 'GRAND TOTAL', align: 'right', mono: true, getValue: (r) => fmtMoney(r.grandTotalAmount, r.currency) },
    { key: 'eximDocsCount', header: 'DOK EXIM', align: 'center', mono: true, getValue: (r) => r.eximDocsCount },
    { key: 'status', header: 'STATUS', align: 'center', getValue: (r) => r.status },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-Tab Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'list' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Daftar Purchase Order (PO Supplier)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('recap')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'recap' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Rekapitulasi PO (Bulanan &amp; Per Supplier)</span>
          </button>
        </div>

        {subTab === 'list' && (
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('purchasing-purchase-orders', poExcelColumns, pos)}
            exportDisabled={pos.length === 0}
          />
        )}
      </div>

      {/* SUB-TAB 1: LIST PO */}
      {subTab === 'list' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Cari No. PO, No. PR, BC, Supplier..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
                />
              </div>
              <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Status</option>
                <option value="DRAFT">DRAFT</option>
                <option value="REQUESTED">REQUESTED (PR Masuk)</option>
                <option value="SENT_TO_SUPPLIER">SENT_TO_SUPPLIER (Terbit)</option>
                <option value="RECEIVED_PARTIAL">RECEIVED_PARTIAL</option>
                <option value="RECEIVED_COMPLETED">RECEIVED_COMPLETED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
              <select value={supplierFilter} onChange={(e) => { setSupplierFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white max-w-[180px]">
                <option value="ALL">Semua Supplier</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
              </select>
              <select value={eximFilter} onChange={(e) => { setEximFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua EXIM</option>
                <option value="DOMESTIC">DOMESTIC</option>
                <option value="BC_23">BC 2.3</option>
                <option value="BC_27">BC 2.7</option>
                <option value="BC_40">BC 4.0</option>
                <option value="BC_41">BC 4.1</option>
              </select>
              <select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Kategori</option>
                {PO_CATEGORY_OPTIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={includePrDrafts} onChange={(e) => { setIncludePrDrafts(e.target.checked); setPage(1); }} />
                <span>Tampilkan Draft/PR</span>
              </label>
            </div>

            {canCreateEdit && (
              <button
                type="button"
                onClick={() => openModal(null, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat PO Supplier Baru (3.1)</span>
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Purchase Order Supplier (3.1.1) — Tabel Excel"
              columns={poExcelColumns}
              rows={pos}
              rowKey={(r) => r.id}
              isLoading={isLoading}
              emptyText="Belum ada data Purchase Order."
              onRowClick={(r) => openModal(r, true)}
              pagination={{
                page,
                totalPages,
                totalItems,
                unitLabel: 'PO',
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
                      <th className="p-3 border-r border-slate-200">No. PO &amp; Referensi PR</th>
                      <th className="p-3 border-r border-slate-200">Supplier &amp; Term</th>
                      <th className="p-3 border-r border-slate-200">Kategori / EXIM</th>
                      <th className="p-3 border-r border-slate-200 text-right">Nilai &amp; Progress</th>
                      <th className="p-3 border-r border-slate-200 text-center">Status &amp; Validasi</th>
                      <th className="p-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {isLoading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Purchase Order...</td></tr>
                    ) : pos.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada Purchase Order Supplier.</td></tr>
                    ) : (
                      pos.map((r) => {
                        const canEditRow = canCreateEdit && !['RECEIVED_PARTIAL', 'RECEIVED_COMPLETED', 'CANCELLED'].includes(r.status);
                        const canDeleteRow = canValidate && !['RECEIVED_PARTIAL', 'RECEIVED_COMPLETED'].includes(r.status);
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/80">
                            <td className="p-3 border-r border-slate-200 whitespace-nowrap">
                              <div className="font-mono font-bold text-indigo-700">{r.poNumber}</div>
                              {r.prNumber && <div className="text-[11px] font-mono text-slate-500">PR: {r.prNumber}</div>}
                              <div className="text-[11px] text-slate-500">Tgl: {r.date} {r.requiredDate ? `• Req: ${r.requiredDate}` : ''}</div>
                            </td>
                            <td className="p-3 border-r border-slate-200">
                              <div className="font-bold text-slate-900">{r.supplierName || <span className="italic text-slate-400">Belum dipilih</span>}</div>
                              <div className="text-[11px] text-slate-500">{r.paymentTerm || '-'} • {r.items.length} item</div>
                              {r.attentionUp && <div className="text-[10px] text-slate-500">Up: {r.attentionUp}</div>}
                            </td>
                            <td className="p-3 border-r border-slate-200">
                              <div className="font-semibold text-slate-800">{r.poCategory || 'PO_BARU'} ({r.taxType || 'PAJAK'})</div>
                              <div className="text-[11px] font-mono text-indigo-700">
                                {r.eximDocType || 'DOMESTIC'}{r.customsDocNumber ? ` • ${r.customsDocNumber}` : ''}
                              </div>
                              <div className="text-[10px] text-slate-500">Dok EXIM: <strong>{r.eximDocsCount}</strong></div>
                            </td>
                            <td className="p-3 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                              <div className="font-bold text-emerald-700">{fmtMoney(r.grandTotalAmount, r.currency)}</div>
                              <div className="text-[11px] text-slate-600">
                                Qty: {r.totalQty} ({r.totalQtyReceived} rcv • <strong>{r.receivingProgressPercent}%</strong>)
                              </div>
                            </td>
                            <td className="p-3 border-r border-slate-200 text-center space-y-1">
                              <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${poStatusBadge(r.status)}`}>
                                {r.status}
                              </span>
                              {r.checkedBy && <div className="text-[10px] text-slate-500">Cek: {r.checkedBy}</div>}
                              {r.approvedBy && <div className="text-[10px] text-emerald-700 font-semibold">Acc: {r.approvedBy}</div>}
                              {canValidate && ['DRAFT', 'REQUESTED'].includes(r.status) && (
                                <div className="flex justify-center gap-1 pt-0.5">
                                  <button type="button" onClick={() => validateMut.mutate({ id: r.id, action: 'CHECK' })} className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer">
                                    Check
                                  </button>
                                  <button type="button" onClick={() => validateMut.mutate({ id: r.id, action: 'RELEASE' })} className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer">
                                    Release PO
                                  </button>
                                </div>
                              )}
                              {canValidate && r.status === 'SENT_TO_SUPPLIER' && (
                                <div className="flex justify-center gap-1 pt-0.5">
                                  {!r.checkedBy && (
                                    <button type="button" onClick={() => validateMut.mutate({ id: r.id, action: 'CHECK' })} className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer">
                                      Check
                                    </button>
                                  )}
                                  <button type="button" onClick={() => validateMut.mutate({ id: r.id, action: 'CANCEL' })} className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer">
                                    Batal
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail PO" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button type="button" onClick={() => printPurchaseOrderPgApi(r.id).catch((e) => toast.error(extractPurchasingErrorMessage(e)))} title="Cetak PO Resmi (PO Supplier.xlsx)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                                {canEditRow && (
                                  <button type="button" onClick={() => openModal(r, false)} title="Edit PO" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDeleteRow && (
                                  <button type="button" onClick={() => setDeleteTarget(r)} title="Hapus PO" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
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
                <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} PO)</span>
                <div className="flex gap-2">
                  <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: REKAPITULASI PO */}
      {subTab === 'recap' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-slate-700">Tahun:</label>
              <input
                type="number"
                min={2020}
                max={2100}
                value={recapYear}
                onChange={(e) => setRecapYear(Number(e.target.value) || new Date().getFullYear())}
                className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300"
              />
              <select value={recapSupplier} onChange={(e) => setRecapSupplier(e.target.value)} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Supplier</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <div>Total PO Terbit: <strong className="font-mono text-indigo-700 text-sm">{recap?.totalPoCount ?? 0}</strong></div>
              <div>Total Nilai PO: <strong className="font-mono text-emerald-700 text-sm">{formatIDR(recap?.totalPoAmount ?? 0)}</strong></div>
            </div>
          </div>

          {recapLoading ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat rekapitulasi PO...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 text-xs font-black uppercase text-slate-800">
                  Rekap PO Bulanan — Tahun {recap?.year || recapYear}
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                      <th className="p-2.5 text-left">Bulan</th>
                      <th className="p-2.5 text-right">Jumlah PO</th>
                      <th className="p-2.5 text-right">Total Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(recap?.byMonth || []).map((m) => (
                      <tr key={m.period} className="hover:bg-slate-50">
                        <td className="p-2 font-semibold">{MONTH_NAMES[(m.month || 1) - 1] || m.period} ({m.period})</td>
                        <td className="p-2 text-right font-mono">{m.poCount}</td>
                        <td className="p-2 text-right font-mono font-bold text-emerald-700">{formatIDR(m.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 text-xs font-black uppercase text-slate-800">
                    Rekap Pembelian per Supplier
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                        <th className="p-2.5 text-left">Supplier</th>
                        <th className="p-2.5 text-right">PO</th>
                        <th className="p-2.5 text-right">Total Nilai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(recap?.bySupplier || []).length === 0 ? (
                        <tr><td colSpan={3} className="p-6 text-center text-slate-400">Belum ada PO terbit di tahun ini.</td></tr>
                      ) : (
                        (recap?.bySupplier || []).map((s, i) => (
                          <tr key={s.supplierId || i} className="hover:bg-slate-50">
                            <td className="p-2 font-semibold">
                              <span className="font-mono text-indigo-700 mr-1.5">[{s.supplierCode}]</span>{s.supplierName}
                            </td>
                            <td className="p-2 text-right font-mono">{s.poCount}</td>
                            <td className="p-2 text-right font-mono font-bold text-emerald-700">{formatIDR(s.totalAmount)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 text-xs font-black uppercase text-slate-800">
                    Rekap per Status PO
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <tbody className="divide-y divide-slate-200">
                      {(recap?.byStatus || []).length === 0 ? (
                        <tr><td className="p-4 text-center text-slate-400">Belum ada data.</td></tr>
                      ) : (
                        (recap?.byStatus || []).map((st) => (
                          <tr key={st.status}>
                            <td className="p-2.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${poStatusBadge(st.status)}`}>{st.status}</span>
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold">{st.poCount} PO</td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{formatIDR(st.totalAmount)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* HRD PaperFormModal: Form PO Supplier — 1:1 matching PO Supplier Portal Eksisting.png & PO Supplier.xlsx */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRecord(null); }}
        toolbarTitle={
          viewOnly
            ? `PURCHASE ORDER — ${activeRecord?.poNumber || ''}`
            : editingId
            ? `EDIT PURCHASE ORDER — ${activeRecord?.poNumber || ''}`
            : 'BUAT PURCHASE ORDER (P/O) KE SUPPLIER (MODUL 3.1)'
        }
        onPrint={
          activeRecord
            ? () => printPurchaseOrderPgApi(activeRecord.id).catch((e) => toast.error(extractPurchasingErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[1080px]"
      >
        <div className="space-y-3">
          <PaperFormHeader
            title="PURCHASE ORDER (P/O) KE SUPPLIER"
            subtitle={`MODUL 3.1.1 • ${activeRecord?.poNumber || draft.poNumber || 'AUTO NO. PO'} • STATUS: ${activeRecord?.status || 'BARU'}`}
          />

          {/* Header Grid matching PO Supplier Portal Eksisting.png & PO Supplier.xlsx */}
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">No. PO</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="text" disabled={viewOnly || Boolean(editingId)} placeholder="Auto PO/..." value={draft.poNumber || ''} onChange={(e) => setDraft({ ...draft, poNumber: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Kode &amp; Nama Supplier *</div>
              <div className="col-span-2 border-r border-black p-1">
                <select
                  required
                  disabled={viewOnly}
                  value={draft.supplierId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    const sup = suppliers.find((x) => x.id === sid);
                    setDraft((p) => ({
                      ...p,
                      supplierId: sid,
                      paymentTerm: sup?.paymentTerm || p.paymentTerm,
                      attentionUp: sup?.contactPerson || p.attentionUp,
                      currency: sup?.currency || p.currency || 'IDR',
                      eximDocType: sup?.supplierType === 'IMPORT' ? 'BC_23' : sup?.supplierType === 'BONDED_ZONE' ? 'BC_27' : p.eximDocType,
                    }));
                  }}
                  className="w-full px-1 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih Supplier --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Payment Term</div>
              <div className="col-span-2 p-1">
                <input type="text" disabled={viewOnly} placeholder="30 Days after Invoice" value={draft.paymentTerm || ''} onChange={(e) => setDraft({ ...draft, paymentTerm: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Tgl. PO *</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="date" required disabled={viewOnly} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">No. PR (Ref)</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Opsional" value={draft.prNumber || ''} onChange={(e) => setDraft({ ...draft, prNumber: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Delivery Term</div>
              <div className="col-span-2 p-1">
                <input type="text" disabled={viewOnly} placeholder="Franco Cikarang / CIF" value={draft.deliveryTerm || ''} onChange={(e) => setDraft({ ...draft, deliveryTerm: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Dibutuhkan</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="date" disabled={viewOnly} value={draft.requiredDate || ''} onChange={(e) => setDraft({ ...draft, requiredDate: e.target.value })} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Up: (PIC Supplier)</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Nama PIC" value={draft.attentionUp || ''} onChange={(e) => setDraft({ ...draft, attentionUp: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Delivery Time / ETD</div>
              <div className="col-span-2 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="14 hari" value={draft.deliveryTime || ''} onChange={(e) => setDraft({ ...draft, deliveryTime: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="ASAP" value={draft.etdNote || ''} onChange={(e) => setDraft({ ...draft, etdNote: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Category / Pajak</div>
              <div className="col-span-2 border-r border-black p-1 flex gap-1">
                <select disabled={viewOnly} value={draft.poCategory || 'PO_BARU'} onChange={(e) => setDraft({ ...draft, poCategory: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  {PO_CATEGORY_OPTIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <select
                  disabled={viewOnly}
                  value={draft.taxType || 'PAJAK'}
                  onChange={(e) => {
                    const tt = e.target.value;
                    setDraft({ ...draft, taxType: tt, taxRate: tt === 'NON_PAJAK' ? 0 : draft.taxRate || 11 });
                  }}
                  className="w-1/2 px-1 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100"
                >
                  <option value="PAJAK">Pajak</option>
                  <option value="NON_PAJAK">Non-Pajak</option>
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Penggunaan</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Produksi / Stock / Office" value={draft.usagePurpose || ''} onChange={(e) => setDraft({ ...draft, usagePurpose: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">EXIM / Mata Uang</div>
              <div className="col-span-2 p-1 flex gap-1">
                <select disabled={viewOnly} value={draft.eximDocType || 'DOMESTIC'} onChange={(e) => setDraft({ ...draft, eximDocType: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="DOMESTIC">DOM</option>
                  <option value="BC_23">BC 2.3</option>
                  <option value="BC_27">BC 2.7</option>
                  <option value="BC_40">BC 4.0</option>
                  <option value="BC_41">BC 4.1</option>
                </select>
                <select disabled={viewOnly} value={draft.currency || 'IDR'} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white font-mono font-bold disabled:bg-slate-100">
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="JPY">JPY</option>
                  <option value="EUR">EUR</option>
                  <option value="CNY">CNY</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Dikirim Ke</div>
              <div className="col-span-10 p-1">
                <input type="text" disabled={viewOnly} value={draft.shipToAddress || ''} onChange={(e) => setDraft({ ...draft, shipToAddress: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {/* Items Table — 1:1 matching PO Supplier.xlsx */}
          <div className="overflow-x-auto border border-black">
            <table className="w-full border-collapse text-[11px] min-w-[940px]">
              <thead>
                <tr className="bg-slate-100 border-b border-black font-extrabold text-center uppercase">
                  <th rowSpan={2} className="p-1.5 border-r border-black w-8">NO.</th>
                  <th colSpan={2} className="p-1 border-r border-black border-b border-black">PRODUCT CODE</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black min-w-[200px]">NAMA BARANG / DESCRIPTION</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-20">QTY *</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-16">UNIT</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-28">UNIT PRICE</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-28">AMOUNT</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-24">ETD</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-24">ETA</th>
                  {!viewOnly && <th rowSpan={2} className="p-1 w-7">×</th>}
                </tr>
                <tr className="bg-slate-50 border-b border-black font-bold text-center text-[10px]">
                  <th className="p-1 border-r border-black w-24">ORIGINAL</th>
                  <th className="p-1 border-r border-black w-24">ST. MORITA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/40">
                {draft.items.map((line, idx) => {
                  const master = allItems.find((x) => x.id === line.itemId);
                  const moritaCode = line.moritaCode || master?.partNo || master?.itemCode || '-';
                  const lineAmount = (Number(line.qty) || 0) * (Number(line.unitPrice) || 0);
                  return (
                    <tr key={idx}>
                      <td className="p-1 border-r border-black text-center font-mono">{idx + 1}</td>
                      <td className="p-1 border-r border-black">
                        <input type="text" disabled={viewOnly} placeholder="Code Sup" value={line.supplierPartNo || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, supplierPartNo: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black font-mono text-center bg-slate-50/70 font-semibold text-slate-800">
                        {moritaCode}
                      </td>
                      <td className="p-1 border-r border-black space-y-1">
                        <select
                          disabled={viewOnly}
                          value={line.itemId}
                          onChange={(e) => {
                            const iid = e.target.value;
                            const it = allItems.find((x) => x.id === iid);
                            setDraft((p) => ({
                              ...p,
                              items: p.items.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      itemId: iid,
                                      moritaCode: it?.partNo || it?.itemCode || '',
                                      supplierPartNo: it?.supplierPartNo || x.supplierPartNo || '',
                                      description: it?.dimensionText || it?.name || x.description || '',
                                      unit: it?.unit || x.unit || 'Roll',
                                      unitPrice: it?.purchasePrice ?? it?.unitPrice ?? x.unitPrice,
                                    }
                                  : x
                              ),
                            }));
                          }}
                          className="w-full px-1 py-1 border border-slate-300 bg-white font-semibold disabled:bg-slate-100"
                        >
                          <option value="">-- Pilih Barang (2.3 / 2.7) --</option>
                          {allItems.map((it) => <option key={it.id} value={it.id}>[{it.itemCode}] {it.name}</option>)}
                        </select>
                        <input type="text" disabled={viewOnly} placeholder="Spesifikasi / ukuran..." value={line.description || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)) }))} className="w-full px-1 py-0.5 text-[10px] border border-slate-200 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="number" min={0.01} step="any" disabled={viewOnly} value={line.qty} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)) }))} className="w-full px-1 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="text" disabled={viewOnly} value={line.unit || 'Roll'} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)) }))} className="w-full px-1 py-1 text-center border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="number" min={0} step="any" disabled={viewOnly} value={line.unitPrice} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, unitPrice: Number(e.target.value) || 0 } : x)) }))} className="w-full px-1 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="px-1.5 py-1 border-r border-black text-right font-mono font-bold bg-slate-50/70">
                        {fmtMoney(lineAmount, draft.currency)}
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="date" disabled={viewOnly} value={line.etdDate || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, etdDate: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="date" disabled={viewOnly} value={line.etaDate || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, etaDate: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      {!viewOnly && (
                        <td className="p-1 text-center">
                          {draft.items.length > 1 && (
                            <button type="button" onClick={() => setDraft((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))} className="text-rose-600 font-bold cursor-pointer">×</button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!viewOnly && (
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, items: [...p.items, emptyPOItem()] }))}
              className="px-3 py-1 rounded border border-black bg-amber-50 hover:bg-amber-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Detail Transaksi
            </button>
          )}

          {/* Footer 3-Column Block matching PO Supplier Portal Eksisting.png */}
          <div className="grid grid-cols-12 gap-3 text-xs">
            <div className="col-span-12 md:col-span-4 border border-black flex flex-col">
              <div className="px-2 py-1 font-bold border-b border-black bg-slate-50">KETERANGAN</div>
              <textarea rows={4} disabled={viewOnly} value={draft.notes || ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Please write PO NO on the Invoice, Packing List and all correspondences..." className="w-full flex-1 p-2 text-xs resize-none focus:outline-none disabled:bg-slate-50" />
            </div>

            <div className="col-span-12 md:col-span-4 border border-black divide-y divide-black">
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-4 px-2 py-1.5 font-bold bg-slate-50 border-r border-black">Dibuat</div>
                <div className="col-span-8 p-1">
                  <input type="text" disabled={viewOnly} value={draft.preparedBy || ''} onChange={(e) => setDraft({ ...draft, preparedBy: e.target.value })} className="w-full px-1.5 py-0.5 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-4 px-2 py-1.5 font-bold bg-slate-50 border-r border-black">Diperiksa</div>
                <div className="col-span-8 p-1">
                  <input type="text" disabled={viewOnly} placeholder="Manager PRC" value={draft.checkedBy || ''} onChange={(e) => setDraft({ ...draft, checkedBy: e.target.value })} className="w-full px-1.5 py-0.5 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-4 px-2 py-1.5 font-bold bg-slate-50 border-r border-black">Disetujui</div>
                <div className="col-span-8 p-1">
                  <input type="text" disabled={viewOnly} placeholder="Finance / Direktur" value={draft.approvedBy || ''} onChange={(e) => setDraft({ ...draft, approvedBy: e.target.value })} className="w-full px-1.5 py-0.5 border border-slate-300 disabled:bg-slate-100" />
                </div>
              </div>
            </div>

            <div className="col-span-12 md:col-span-4 border border-black divide-y divide-black">
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-5 px-2 py-1.5 font-bold bg-slate-50 border-r border-black">Sub Total</div>
                <div className="col-span-7 px-2 py-1.5 text-right font-mono font-bold">{fmtMoney(poSubtotal, draft.currency)}</div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-5 px-2 py-1 font-bold bg-slate-50 border-r border-black flex items-center justify-between gap-1">
                  <span>Discount</span>
                  <span className="inline-flex items-center">
                    <input type="number" min={0} max={100} disabled={viewOnly} value={draft.discountPercent ?? 0} onChange={(e) => setDraft({ ...draft, discountPercent: Number(e.target.value) || 0 })} className="w-10 px-1 py-0.5 font-mono text-right border border-slate-300 bg-white disabled:bg-slate-100" />%
                  </span>
                </div>
                <div className="col-span-7 px-2 py-1 text-right font-mono text-rose-700">- {fmtMoney(poDiscAmt, draft.currency)}</div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-5 px-2 py-1 font-bold bg-slate-50 border-r border-black flex items-center justify-between gap-1">
                  <span>PPN</span>
                  <span className="inline-flex items-center">
                    <input type="number" min={0} max={100} disabled={viewOnly || draft.taxType === 'NON_PAJAK'} value={effectiveTax} onChange={(e) => setDraft({ ...draft, taxRate: Number(e.target.value) || 0 })} className="w-10 px-1 py-0.5 font-mono text-right border border-slate-300 bg-white disabled:bg-slate-100" />%
                  </span>
                </div>
                <div className="col-span-7 px-2 py-1 text-right font-mono">{fmtMoney(poTaxAmt, draft.currency)}</div>
              </div>
              <div className="grid grid-cols-12 items-center bg-slate-100">
                <div className="col-span-5 px-2 py-2 font-black border-r border-black">TOTAL</div>
                <div className="col-span-7 px-2 py-2 text-right font-mono font-black text-emerald-800 text-sm">{fmtMoney(poGrandTotal, draft.currency)}</div>
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="PO SUPPLIER (3.1.1)" />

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
                  {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : editingId ? <Save className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{editingId ? 'Simpan Perubahan PO' : 'Simpan & Terbitkan PO'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Purchase Order"
        message={`Yakin ingin menghapus PO ${deleteTarget?.poNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
