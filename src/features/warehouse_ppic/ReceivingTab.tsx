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
  Truck,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listGoodsReceiptsApi,
  listOpenPosForReceivingApi,
  createGoodsReceiptApi,
  updateGoodsReceiptApi,
  deleteGoodsReceiptApi,
  printGoodsReceiptApi,
  listReceivingIqcQueueApi,
  listAllWarehouseItemsDropdownApi,
  listWarehouseSuppliersApi,
  extractWarehouseErrorMessage,
  WarehouseZone,
  GoodsReceiptPayload,
  GoodsReceiptRecord,
  ReceivingItemPayload,
  IqcQueueItemRecord,
} from '../../services/warehousePpicService';
import { useRBAC } from '../../hooks/useRBAC';
import { useAuthStore } from '../../store/useAuthStore';
import { appStore } from '../../store/useAppStore';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const WAREHOUSE_ZONES: WarehouseZone[] = ['RM', 'BOPP', 'PENDUKUNG', 'WIP', 'FG', 'FG_TRANSIT', 'RETURN'];
const todayStr = () => new Date().toISOString().split('T')[0];

interface DraftReceivingLine extends ReceivingItemPayload {
  poOrderedQty?: number;
  poRemainingQty?: number;
  itemLabel?: string;
  moritaPartNo?: string;
}

const emptyLine = (): DraftReceivingLine => ({
  itemId: '',
  supplierPoItemId: null,
  moritaPartNo: '',
  supplierPartNo: '',
  sizeOverall: '',
  sizeUsable: '',
  widthMm: null,
  lengthM: null,
  unit: 'Roll',
  qtyReceived: 1,
  lotNumber: '',
  jumboNumber: '',
  warehouseZone: 'RM',
  rackNumber: '',
  manufacturingDate: '',
  expiredDate: '',
  notes: '',
});

const emptyDraft = (): Omit<GoodsReceiptPayload, 'items'> & { items: DraftReceivingLine[] } => ({
  receiptNumber: '',
  logNumber: '',
  supplierPoId: '',
  supplierId: '',
  deliveryNoteNumber: '',
  packingListNumber: '',
  containerNo: '',
  sealNo: '',
  eximDocType: 'DOMESTIC',
  eximSppbNumber: '',
  estimatedArrivalDate: '',
  receivedDate: todayStr(),
  approvedByName: '',
  notes: '',
  items: [emptyLine()],
});

const qcBadge = (st: string) => {
  const s = st.toUpperCase();
  if (s === 'PASSED' || s === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
  if (s.includes('PARTIAL')) return 'bg-blue-100 text-blue-800';
  if (s.includes('REJECT') || s === 'FAILED') return 'bg-rose-100 text-rose-800';
  return 'bg-amber-100 text-amber-800';
};

export const ReceivingTab: React.FC = () => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || userDivision === 'WAREHOUSE_PPIC' || userDivision === 'PURCHASING';

  const [subTab, setSubTab] = useState<'receipts' | 'iqc_queue'>('receipts');
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  const [page, setPage] = useState(1);
  const [qcFilter, setQcFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [iqcPage, setIqcPage] = useState(1);
  const [iqcStatusFilter, setIqcStatusFilter] = useState('PENDING_INSPECTION');

  // Create / View / Edit Modal (RM-PRC-104 / FIN-110)
  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<GoodsReceiptRecord | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [deleteTarget, setDeleteTarget] = useState<GoodsReceiptRecord | null>(null);

  const { data: receiptsRes, isLoading: receiptsLoading } = useQuery({
    queryKey: ['warehouseGoodsReceipts', page, qcFilter, search],
    queryFn: () =>
      listGoodsReceiptsApi({
        page,
        limit: 20,
        qcStatus: qcFilter,
        search: search.trim() || undefined,
      }),
    enabled: subTab === 'receipts',
  });
  const receipts = receiptsRes?.data || [];
  const totalPages = receiptsRes?.meta?.totalPages || receiptsRes?.meta?.total_pages || 1;
  const totalItems = receiptsRes?.meta?.totalItems ?? receiptsRes?.meta?.total;

  const { data: openPos = [] } = useQuery({
    queryKey: ['warehouseOpenPosForReceiving'],
    queryFn: () => listOpenPosForReceivingApi(),
    enabled: formOpen && !editingId,
  });

  const { data: iqcRes, isLoading: iqcLoading } = useQuery({
    queryKey: ['warehouseReceivingIqcQueue', iqcPage, iqcStatusFilter],
    queryFn: () => listReceivingIqcQueueApi({ page: iqcPage, limit: 20, status: iqcStatusFilter }),
    enabled: subTab === 'iqc_queue',
  });
  const iqcRows = iqcRes?.data || [];
  const iqcTotalPages = iqcRes?.meta?.totalPages || 1;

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
    queryClient.invalidateQueries({ queryKey: ['warehouseGoodsReceipts'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseReceivingIqcQueue'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseOpenPosForReceiving'] });
    queryClient.invalidateQueries({ queryKey: ['warehousePurchaseRequests'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseProductStocks'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!draft.deliveryNoteNumber.trim()) {
        throw new Error('No. Surat Jalan / DO Vendor wajib diisi');
      }
      if (editingId) {
        return updateGoodsReceiptApi(editingId, {
          deliveryNoteNumber: draft.deliveryNoteNumber.trim(),
          packingListNumber: draft.packingListNumber || null,
          logNumber: draft.logNumber || null,
          containerNo: draft.containerNo || null,
          sealNo: draft.sealNo || null,
          eximDocType: draft.eximDocType || null,
          eximSppbNumber: draft.eximSppbNumber || null,
          estimatedArrivalDate: draft.estimatedArrivalDate || null,
          receivedDate: draft.receivedDate,
          approvedByName: draft.approvedByName || null,
          notes: draft.notes || null,
        });
      }
      const validItems = draft.items
        .filter((it) => it.itemId && Number(it.qtyReceived) > 0)
        .map(({ poOrderedQty: _o, poRemainingQty: _r, itemLabel: _l, moritaPartNo: _m, ...rest }) => ({
          ...rest,
          qtyReceived: Number(rest.qtyReceived),
          lotNumber: rest.lotNumber?.trim() || null,
          jumboNumber: rest.jumboNumber?.trim() || null,
          rackNumber: rest.rackNumber?.trim() || null,
          manufacturingDate: rest.manufacturingDate || null,
          expiredDate: rest.expiredDate || null,
          widthMm: rest.widthMm !== null && rest.widthMm !== undefined && String(rest.widthMm) !== '' ? Number(rest.widthMm) : null,
          lengthM: rest.lengthM !== null && rest.lengthM !== undefined && String(rest.lengthM) !== '' ? Number(rest.lengthM) : null,
        }));
      if (validItems.length === 0) throw new Error('Minimal 1 barang diterima dengan Qty > 0 wajib diisi');
      return createGoodsReceiptApi({
        receiptNumber: draft.receiptNumber?.trim() || null,
        logNumber: draft.logNumber?.trim() || null,
        supplierPoId: draft.supplierPoId || null,
        supplierId: draft.supplierId || null,
        deliveryNoteNumber: draft.deliveryNoteNumber.trim(),
        packingListNumber: draft.packingListNumber || null,
        containerNo: draft.containerNo || null,
        sealNo: draft.sealNo || null,
        eximDocType: draft.eximDocType || null,
        eximSppbNumber: draft.eximSppbNumber || null,
        estimatedArrivalDate: draft.estimatedArrivalDate || null,
        receivedDate: draft.receivedDate,
        approvedByName: draft.approvedByName || null,
        notes: draft.notes || null,
        items: validItems,
      });
    },
    onSuccess: (saved) => {
      toast.success(
        editingId
          ? 'Header Bukti Barang Masuk diperbarui'
          : `BBM ${saved.receiptNumber} disimpan — ${saved.iqcTasksTriggered} tiket IQC & batch stok HOLD otomatis terbentuk`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveReceipt(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menyimpan Bukti Barang Masuk')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteGoodsReceiptApi(id),
    onSuccess: () => {
      toast.success('Dokumen BBM berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractWarehouseErrorMessage(err, 'Gagal menghapus BBM')),
  });

  const handleSelectOpenPo = (poId: string) => {
    const po = openPos.find((x) => x.id === poId);
    if (!po) {
      setDraft((prev) => ({ ...prev, supplierPoId: '', items: [emptyLine()] }));
      return;
    }
    const remItems = po.items.filter((it) => it.qtyRemaining > 0);
    setDraft((prev) => ({
      ...prev,
      supplierPoId: po.id,
      supplierId: po.supplierId || prev.supplierId,
      eximDocType: po.eximDocType || prev.eximDocType || 'DOMESTIC',
      items:
        remItems.length > 0
          ? remItems.map((it) => {
              const master = allItems.find((m) => m.id === it.itemId);
              return {
                itemId: it.itemId,
                supplierPoItemId: it.id,
                moritaPartNo: it.partNo || it.itemCode || master?.partNo || master?.itemCode || '',
                supplierPartNo: it.supplierPartNo || master?.supplierPartNo || '',
                sizeOverall: it.description || master?.dimensionText || '',
                sizeUsable: '',
                widthMm: master?.widthMm ?? null,
                lengthM: master?.lengthM ?? null,
                unit: it.unit || master?.unit || 'Roll',
                qtyReceived: it.qtyRemaining,
                poOrderedQty: it.qty,
                poRemainingQty: it.qtyRemaining,
                itemLabel: `[${it.itemCode || ''}] ${it.itemName || ''}`,
                lotNumber: '',
                jumboNumber: '',
                warehouseZone: 'RM',
                rackNumber: master?.defaultRack || '',
                manufacturingDate: '',
                expiredDate: '',
                notes: '',
              };
            })
          : [emptyLine()],
    }));
  };

  const openModal = (r: GoodsReceiptRecord | null, readOnly: boolean) => {
    setActiveReceipt(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        receiptNumber: r.receiptNumber,
        logNumber: r.logNumber || '',
        supplierPoId: r.supplierPoId || '',
        supplierId: r.supplierId,
        deliveryNoteNumber: r.deliveryNoteNumber || '',
        packingListNumber: r.packingListNumber || '',
        containerNo: r.containerNo || '',
        sealNo: r.sealNo || '',
        eximDocType: r.eximDocType || 'DOMESTIC',
        eximSppbNumber: r.eximSppbNumber || '',
        estimatedArrivalDate: r.estimatedArrivalDate || '',
        receivedDate: r.receivedDate,
        approvedByName: r.approvedByName || '',
        notes: r.notes || '',
        items: r.items.map((it) => ({
          itemId: it.itemId,
          supplierPoItemId: it.supplierPoItemId,
          moritaPartNo: it.partNo || it.itemCode || '',
          supplierPartNo: it.supplierPartNo || '',
          sizeOverall: it.sizeOverall || '',
          sizeUsable: it.sizeUsable || '',
          widthMm: it.widthMm ?? null,
          lengthM: it.lengthM ?? null,
          unit: it.unit || 'Roll',
          qtyReceived: it.qtyReceived,
          poOrderedQty: it.poOrderedQty ?? undefined,
          poRemainingQty: it.poRemainingQty ?? undefined,
          itemLabel: `[${it.itemCode || ''}] ${it.itemName || ''}`,
          lotNumber: it.lotNumber,
          jumboNumber: it.jumboNumber || '',
          warehouseZone: (it.warehouseZone as WarehouseZone) || 'RM',
          rackNumber: it.rackNumber || '',
          manufacturingDate: it.manufacturingDate || '',
          expiredDate: it.expiredDate || '',
          notes: it.notes || '',
        })),
      });
    }
    setFormOpen(true);
  };

  const receiptColumns: ExcelColumn<GoodsReceiptRecord>[] = [
    { key: 'receiptNumber', header: 'NO BBM', mono: true, getValue: (r) => r.receiptNumber },
    { key: 'logNumber', header: 'LOG No.', mono: true, getValue: (r) => r.logNumber || '-' },
    { key: 'receivedDate', header: 'Tgl Masuk', mono: true, getValue: (r) => r.receivedDate },
    { key: 'poNumber', header: 'No. PO', mono: true, getValue: (r) => r.poNumber || '-' },
    { key: 'supplierName', header: 'Supplier', minWidth: 'min-w-[180px]', getValue: (r) => r.supplierName || '-' },
    { key: 'deliveryNoteNumber', header: 'No. Surat Jalan / DO', mono: true, getValue: (r) => r.deliveryNoteNumber || '-' },
    { key: 'packingListNumber', header: 'Packing List', mono: true, getValue: (r) => r.packingListNumber || '-' },
    { key: 'containerNo', header: 'Container / Seal', mono: true, getValue: (r) => `${r.containerNo || '-'} / ${r.sealNo || '-'}` },
    { key: 'receivingType', header: 'Tipe', align: 'center', getValue: (r) => r.receivingType },
    { key: 'totalQtyReceived', header: 'Total Qty', align: 'right', mono: true, getValue: (r) => r.totalQtyReceived },
    { key: 'iqcTasksTriggered', header: 'Tiket IQC', align: 'center', mono: true, getValue: (r) => r.iqcTasksTriggered },
    { key: 'qcStatus', header: 'Status IQC', align: 'center', getValue: (r) => r.qcStatus },
  ];

  const iqcColumns: ExcelColumn<IqcQueueItemRecord>[] = [
    { key: 'inspectionNumber', header: 'No. IQC', mono: true, getValue: (r) => r.inspectionNumber || r.id.slice(0, 8) },
    { key: 'referenceNumber', header: 'No. BBM / Ref', mono: true, getValue: (r) => r.referenceNumber || '-' },
    { key: 'itemCode', header: 'Kode Item', mono: true, getValue: (r) => r.itemCode || '-' },
    { key: 'itemName', header: 'Nama Material', minWidth: 'min-w-[180px]', getValue: (r) => r.itemName || '-' },
    { key: 'lotNumber', header: 'No. LOT', mono: true, getValue: (r) => r.lotNumber || '-' },
    { key: 'qtyInspected', header: 'Qty', align: 'right', mono: true, getValue: (r) => r.qtyInspected ?? 0 },
    {
      key: 'status',
      header: 'Status IQC',
      align: 'center',
      getValue: (r) => r.status,
      render: (r) => <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${qcBadge(r.status)}`}>{r.status}</span>,
    },
    { key: 'inspectorName', header: 'Inspector', getValue: (r) => r.inspectorName || '-' },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-Tab Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('receipts')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'receipts' ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Bukti Barang Masuk / BBM (RM-PRC-104)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('iqc_queue')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'iqc_queue' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Antrean Inspeksi IQC (Auto-Trigger)</span>
          </button>
        </div>

        <ExcelViewToggle
          value={tableStyle}
          onChange={setTableStyle}
          onExport={() =>
            subTab === 'receipts'
              ? exportExcelCsv('warehouse-receiving-bbm', receiptColumns, receipts)
              : exportExcelCsv('warehouse-receiving-iqc-queue', iqcColumns, iqcRows)
          }
          exportDisabled={subTab === 'receipts' ? receipts.length === 0 : iqcRows.length === 0}
        />
      </div>

      {/* SUB-TAB 1: GOODS RECEIPTS (BBM) */}
      {subTab === 'receipts' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Cari No BBM, LOG, PO, Surat Jalan, supplier..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
                />
              </div>
              <select value={qcFilter} onChange={(e) => { setQcFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Status IQC</option>
                <option value="PENDING_INSPECTION">PENDING_INSPECTION</option>
                <option value="PASSED">PASSED</option>
                <option value="PARTIAL_PASSED">PARTIAL_PASSED</option>
                <option value="REJECTED_TO_VENDOR">REJECTED_TO_VENDOR</option>
              </select>
            </div>

            {canMutate && (
              <button
                type="button"
                onClick={() => openModal(null, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Input Receiving / BBM Baru (FIN-110)</span>
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Bukti Barang Masuk / Receiving (3.8) — Tabel Excel"
              columns={receiptColumns}
              rows={receipts}
              rowKey={(r) => r.id}
              isLoading={receiptsLoading}
              emptyText="Belum ada transaksi Bukti Barang Masuk."
              onRowClick={(r) => openModal(r, true)}
              pagination={{
                page,
                totalPages,
                totalItems,
                unitLabel: 'BBM',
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
                      <th className="p-3 border-r border-slate-200">NO BBM &amp; LOG No</th>
                      <th className="p-3 border-r border-slate-200">PO &amp; Supplier</th>
                      <th className="p-3 border-r border-slate-200">Surat Jalan / Container</th>
                      <th className="p-3 border-r border-slate-200 text-right">Qty &amp; Tipe</th>
                      <th className="p-3 border-r border-slate-200 text-center">Status IQC</th>
                      <th className="p-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {receiptsLoading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Bukti Barang Masuk...</td></tr>
                    ) : receipts.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada dokumen Receiving / BBM.</td></tr>
                    ) : (
                      receipts.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/80">
                          <td className="p-3 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-sky-700">{r.receiptNumber}</div>
                            {r.logNumber && <div className="text-[11px] font-mono text-slate-600">LOG: {r.logNumber}</div>}
                            <div className="text-[11px] text-slate-500">Tgl: {r.receivedDate}</div>
                          </td>
                          <td className="p-3 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{r.supplierName || '-'}</div>
                            {r.poNumber && (
                              <div className="text-[11px] font-mono text-blue-700">
                                PO: {r.poNumber} {r.poStatus ? `(${r.poStatus})` : ''}
                              </div>
                            )}
                          </td>
                          <td className="p-3 border-r border-slate-200">
                            <div className="font-mono font-semibold text-slate-800">SJ/DO: {r.deliveryNoteNumber || '-'}</div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                              {r.packingListNumber && <span>PL: {r.packingListNumber}</span>}
                              {r.containerNo && <span>Cont: {r.containerNo}</span>}
                              {r.eximDocType && <span>{r.eximDocType}</span>}
                            </div>
                          </td>
                          <td className="p-3 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                            <div className="font-bold text-slate-900">{r.totalQtyReceived.toLocaleString('id-ID')} ({r.items.length} item)</div>
                            <div className="text-[10px] font-bold text-indigo-700">{r.receivingType}</div>
                          </td>
                          <td className="p-3 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${qcBadge(r.qcStatus)}`}>
                              {r.qcStatus}
                            </span>
                            <div className="text-[10px] text-slate-500">{r.iqcTasksTriggered} tiket IQC</div>
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail BBM" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" onClick={() => printGoodsReceiptApi(r.id).catch((e) => toast.error(extractWarehouseErrorMessage(e)))} title="Cetak RM-PRC-104 / FIN-110" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {canMutate && (
                                <button type="button" onClick={() => openModal(r, false)} title="Edit Header BBM" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canMutate && (
                                <button type="button" onClick={() => setDeleteTarget(r)} title="Hapus BBM" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
                                  <Trash2 className="w-3.5 h-3.5" />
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
                <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong></span>
                <div className="flex gap-2">
                  <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: IQC QUEUE FROM RECEIVING */}
      {subTab === 'iqc_queue' && (
        <div className="space-y-3">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div>
              <strong>Sinkronisasi Otomatis Receiving → IQC → Stok:</strong> Saat tim QC menyelesaikan inspeksi IQC dengan status <strong>PASSED</strong>, batch stok otomatis berubah dari <code className="font-mono">HOLD → AVAILABLE</code>.
            </div>
            <button
              type="button"
              onClick={() => appStore.navigateToFeature('qc', 'iqc')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka Modul QC → IQC</span>
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-2">
            <select
              value={iqcStatusFilter}
              onChange={(e) => { setIqcStatusFilter(e.target.value); setIqcPage(1); }}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white"
            >
              <option value="PENDING_INSPECTION">Menunggu Inspeksi (PENDING_INSPECTION)</option>
              <option value="PASSED">Lulus (PASSED)</option>
              <option value="FAILED">Gagal (FAILED)</option>
              <option value="ALL">Semua Status IQC</option>
            </select>
          </div>

          <ExcelSpreadsheetTable
            title="Antrean Tugas Inspeksi Incoming QC (IQC) dari Receiving (3.8)"
            columns={iqcColumns}
            rows={iqcRows}
            rowKey={(r) => r.id}
            isLoading={iqcLoading}
            emptyText="Tidak ada tiket IQC pada filter ini."
            pagination={{
              page: iqcPage,
              totalPages: iqcTotalPages,
              unitLabel: 'tiket IQC',
              onPrev: () => setIqcPage((p) => Math.max(1, p - 1)),
              onNext: () => setIqcPage((p) => p + 1),
            }}
          />
        </div>
      )}

      {/* Modal: Form Bukti Barang Masuk (RM-PRC-104 / FIN-110 Rev3) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveReceipt(null); }}
        toolbarTitle={
          viewOnly
            ? `BUKTI BARANG MASUK — ${activeReceipt?.receiptNumber || ''} (RM-PRC-104 / FIN-110)`
            : editingId
            ? `EDIT HEADER BBM — ${draft.receiptNumber || ''} (RM-PRC-104)`
            : 'INPUT BUKTI BARANG MASUK / RECEIVING BARU (RM-PRC-104 / FIN-110)'
        }
        onPrint={
          activeReceipt
            ? () => printGoodsReceiptApi(activeReceipt.id).catch((e) => toast.error(extractWarehouseErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[1060px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); if (!viewOnly) saveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="BUKTI BARANG MASUK / LIST OF ESTIMATE ARRIVAL DATE OF GOODS"
            subtitle={`RM-PRC-104 / FIN-110 Rev3 • ${activeReceipt?.receiptNumber || draft.receiptNumber || 'AUTO BBM'} ${activeReceipt ? `• IQC: ${activeReceipt.qcStatus}` : ''}`}
          />

          {!editingId && !viewOnly && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                Pilih <strong>PO No. (PO Supplier Terbuka)</strong> untuk <em>Partial Receiving</em> otomatis — setiap barang yang disimpan otomatis berstatus stok <strong>HOLD</strong> &amp; memicu antrean <strong>IQC</strong>.
              </span>
            </div>
          )}

          {/* Header Grid matching RM-PRC-104 / FIN-110 Rev3 (Left: LOG/BBM, Supplier Code, Container No, Seal No | Right: PO No, Packing List/DO, Est. Arrival, Tgl Masuk) */}
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">LOG No / NO BBM</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="text" disabled={viewOnly} value={draft.logNumber || ''} onChange={(e) => setDraft({ ...draft, logNumber: e.target.value })} placeholder="LOG No (Auto)" className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly || Boolean(editingId)} value={draft.receiptNumber || ''} onChange={(e) => setDraft({ ...draft, receiptNumber: e.target.value })} placeholder="NO BBM (Auto)" className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">PO No.</div>
              <div className="col-span-4 p-1">
                {!editingId && !viewOnly ? (
                  <select
                    value={draft.supplierPoId || ''}
                    onChange={(e) => handleSelectOpenPo(e.target.value)}
                    className="w-full px-1.5 py-1 border border-sky-400 bg-sky-50/40 font-semibold"
                  >
                    <option value="">-- Manual / Pilih PO Terbuka ({openPos.length} PO) --</option>
                    {openPos.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.poNumber} — {po.supplierName} ({po.receivingProgressPercent}%)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-1.5 py-1 font-mono font-bold text-slate-800 bg-slate-100 border border-slate-300">
                    {activeReceipt?.poNumber || '-'}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Supplier Code *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select disabled={viewOnly || Boolean(editingId)} value={draft.supplierId || ''} onChange={(e) => setDraft({ ...draft, supplierId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-semibold disabled:bg-slate-100">
                  <option value="">-- Pilih Supplier --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Packing List / DO *</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} value={draft.packingListNumber || ''} onChange={(e) => setDraft({ ...draft, packingListNumber: e.target.value })} placeholder="Packing List No." className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" required disabled={viewOnly} value={draft.deliveryNoteNumber} onChange={(e) => setDraft({ ...draft, deliveryNoteNumber: e.target.value })} placeholder="No. SJ / DO *" className="w-1/2 px-1.5 py-1 font-mono font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Container No</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Container No" value={draft.containerNo || ''} onChange={(e) => setDraft({ ...draft, containerNo: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Est. Date of Arrival</div>
              <div className="col-span-4 p-1">
                <input type="date" disabled={viewOnly} value={draft.estimatedArrivalDate || ''} onChange={(e) => setDraft({ ...draft, estimatedArrivalDate: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Seal No</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Seal No" value={draft.sealNo || ''} onChange={(e) => setDraft({ ...draft, sealNo: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">Tgl Masuk * / Exim</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="date" required disabled={viewOnly} value={draft.receivedDate} onChange={(e) => setDraft({ ...draft, receivedDate: e.target.value })} className="w-1/2 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <select disabled={viewOnly} value={draft.eximDocType || 'DOMESTIC'} onChange={(e) => setDraft({ ...draft, eximDocType: e.target.value })} className="w-1/4 px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="DOMESTIC">DOM</option>
                  <option value="BC_23">BC2.3</option>
                  <option value="BC_27">BC2.7</option>
                  <option value="BC_40">BC4.0</option>
                </select>
                <input type="text" disabled={viewOnly} placeholder="SPPB" value={draft.eximSppbNumber || ''} onChange={(e) => setDraft({ ...draft, eximSppbNumber: e.target.value })} className="w-1/4 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {/* Main Receiving Items Grid — 1:1 matching RM-PRC-104 / FIN-110 Rev3 Excel */}
          <div className="overflow-x-auto border border-black">
            <table className="w-full border-collapse text-[11px] min-w-[860px]">
              <thead>
                <tr className="bg-slate-100 border-b border-black font-extrabold text-center">
                  <th rowSpan={2} className="p-1.5 border-r border-black w-9">No</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black min-w-[200px]">Product Name</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-36">Product Number<br />(St. Morita)</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-36">Product Number<br />(Supplier)</th>
                  <th colSpan={2} className="p-1 border-r border-black border-b border-black">Size</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-24">Quantity</th>
                  <th rowSpan={2} className="p-1.5 border-r border-black w-32">Lot No.</th>
                  {!viewOnly && !editingId && <th rowSpan={2} className="p-1 w-8">×</th>}
                </tr>
                <tr className="bg-slate-100 border-b border-black font-bold text-center">
                  <th className="p-1 border-r border-black w-28">Overall</th>
                  <th className="p-1 border-r border-black w-28">Usable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/40">
                {draft.items.map((line, idx) => {
                  const selectedMaster = allItems.find((x) => x.id === line.itemId);
                  const displayMoritaNo = line.moritaPartNo || selectedMaster?.partNo || selectedMaster?.itemCode || '-';
                  return (
                    <tr key={idx}>
                      <td className="p-1 border-r border-black text-center font-mono">{idx + 1}</td>
                      <td className="p-1 border-r border-black">
                        <select
                          disabled={viewOnly || Boolean(editingId)}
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
                                      moritaPartNo: it?.partNo || it?.itemCode || '',
                                      supplierPartNo: it?.supplierPartNo || x.supplierPartNo || '',
                                      sizeOverall: it?.dimensionText || x.sizeOverall || '',
                                      widthMm: it?.widthMm ?? x.widthMm,
                                      lengthM: it?.lengthM ?? x.lengthM,
                                      unit: it?.unit || x.unit || 'Roll',
                                      rackNumber: it?.defaultRack || x.rackNumber || '',
                                    }
                                  : x
                              ),
                            }));
                          }}
                          className="w-full px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100 font-semibold"
                        >
                          <option value="">-- Pilih Product Name --</option>
                          {allItems.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.itemCode})</option>)}
                        </select>
                        {line.poRemainingQty !== undefined && (
                          <div className="text-[10px] font-mono text-sky-700 mt-0.5">
                            Sisa PO: {line.poRemainingQty} / {line.poOrderedQty} {line.unit}
                          </div>
                        )}
                      </td>
                      <td className="p-1 border-r border-black font-mono text-center bg-slate-50/70 font-semibold text-slate-800">
                        {displayMoritaNo}
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="text" disabled={viewOnly || Boolean(editingId)} value={line.supplierPartNo || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, supplierPartNo: e.target.value } : x)) }))} placeholder="Prod# Supplier" className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="text" disabled={viewOnly || Boolean(editingId)} value={line.sizeOverall || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, sizeOverall: e.target.value } : x)) }))} placeholder="Overall" className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="text" disabled={viewOnly || Boolean(editingId)} value={line.sizeUsable || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, sizeUsable: e.target.value } : x)) }))} placeholder="Usable" className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="number" min={0.01} step="any" disabled={viewOnly || Boolean(editingId)} value={line.qtyReceived} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, qtyReceived: Number(e.target.value) || 0 } : x)) }))} className="w-full px-1 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      <td className="p-1 border-r border-black">
                        <input type="text" disabled={viewOnly || Boolean(editingId)} placeholder="Auto" value={line.lotNumber || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, lotNumber: e.target.value } : x)) }))} className="w-full px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                      </td>
                      {!viewOnly && !editingId && (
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
              <tfoot>
                <tr className="bg-slate-100 border-t border-black font-extrabold">
                  <td colSpan={4} className="p-1.5 border-r border-black" />
                  <td colSpan={2} className="p-1.5 border-r border-black text-center tracking-wider">TOTAL</td>
                  <td className="p-1.5 border-r border-black text-right font-mono">
                    {draft.items.reduce((acc, it) => acc + (Number(it.qtyReceived) || 0), 0).toLocaleString('id-ID')}
                  </td>
                  <td colSpan={!viewOnly && !editingId ? 2 : 1} className="p-1.5" />
                </tr>
              </tfoot>
            </table>
          </div>

          {!viewOnly && !editingId && (
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, items: [...p.items, emptyLine()] }))}
              className="px-3 py-1 rounded border border-black bg-slate-50 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Baris Barang Masuk
            </button>
          )}

          {/* Supplementary Warehouse Put-away Info (Zona, No. Rak, Expired Date) — separated so main FIN-110 Rev3 table stays 1:1 with Excel */}
          <div className="border border-slate-300 rounded bg-slate-50/70 p-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
              Penempatan Gudang &amp; Expired Date (Integrasi Stok 2.6 — Status Awal: HOLD menunggu IQC)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px] bg-white border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-bold text-center">
                    <th className="p-1 border-r border-slate-300 w-10">No</th>
                    <th className="p-1 border-r border-slate-300 text-left">Item</th>
                    <th className="p-1 border-r border-slate-300 w-28">Zona Gudang</th>
                    <th className="p-1 border-r border-slate-300 w-28">No. Rak</th>
                    <th className="p-1 w-36">Expired Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {draft.items.map((line, idx) => {
                    const selectedMaster = allItems.find((x) => x.id === line.itemId);
                    return (
                      <tr key={idx}>
                        <td className="p-1 border-r border-slate-200 text-center font-mono">{idx + 1}</td>
                        <td className="p-1 border-r border-slate-200 font-medium text-slate-700 truncate max-w-[260px]">
                          {selectedMaster ? `[${selectedMaster.itemCode}] ${selectedMaster.name}` : line.itemLabel || <span className="italic text-slate-400">Belum dipilih</span>}
                        </td>
                        <td className="p-1 border-r border-slate-200">
                          <select disabled={viewOnly || Boolean(editingId)} value={line.warehouseZone} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, warehouseZone: e.target.value as WarehouseZone } : x)) }))} className="w-full px-1 py-0.5 border border-slate-300 bg-white disabled:bg-slate-100 font-bold">
                            {WAREHOUSE_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                          </select>
                        </td>
                        <td className="p-1 border-r border-slate-200">
                          <input type="text" disabled={viewOnly || Boolean(editingId)} placeholder="RM-Q1" value={line.rackNumber || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, rackNumber: e.target.value } : x)) }))} className="w-full px-1 py-0.5 font-mono border border-slate-300 disabled:bg-slate-100" />
                        </td>
                        <td className="p-1">
                          <input type="date" disabled={viewOnly || Boolean(editingId)} value={line.expiredDate || ''} onChange={(e) => setDraft((p) => ({ ...p, items: p.items.map((x, i) => (i === idx ? { ...x, expiredDate: e.target.value } : x)) }))} className="w-full px-1 py-0.5 font-mono border border-slate-300 disabled:bg-slate-100" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer Block matching FIN-110 Rev3: Left = Remark, Right = Date + Made by / Approved by */}
          <div className="grid grid-cols-12 gap-3 text-xs">
            <div className="col-span-12 md:col-span-6 border border-black flex flex-col">
              <div className="px-2 py-1 font-bold border-b border-black bg-slate-50">Remark :</div>
              <textarea
                rows={4}
                disabled={viewOnly}
                placeholder="Catatan kedatangan fisik barang, kondisi kontainer/segel, selisih, dll..."
                value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                className="w-full flex-1 p-2 text-xs resize-none focus:outline-none disabled:bg-slate-50"
              />
            </div>

            <div className="col-span-12 md:col-span-6 border border-black flex flex-col">
              <div className="px-2 py-1 border-b border-black bg-slate-50 font-bold flex items-center justify-between">
                <span>Date : <span className="font-mono font-normal">{draft.receivedDate || '-'}</span></span>
                <span className="text-[10px] font-bold text-amber-700">IQC: {activeReceipt?.qcStatus || 'PENDING_INSPECTION'}</span>
              </div>
              <div className="grid grid-cols-2 divide-x divide-black flex-1 text-center">
                <div className="p-2 flex flex-col justify-between">
                  <div className="font-bold text-[11px] border-b border-black/30 pb-1">Made by,</div>
                  <div className="py-3 font-semibold text-slate-900">
                    {activeReceipt?.madeByName || activeReceipt?.receivedByName || authUser?.name || 'Warehouse'}
                  </div>
                </div>
                <div className="p-2 flex flex-col justify-between">
                  <div className="font-bold text-[11px] border-b border-black/30 pb-1">Approved by,</div>
                  <div className="py-2">
                    {viewOnly ? (
                      <span className="font-semibold text-slate-900">{activeReceipt?.approvedByName || '-'}</span>
                    ) : (
                      <input
                        type="text"
                        placeholder="Nama penyetuju..."
                        value={draft.approvedByName || ''}
                        onChange={(e) => setDraft({ ...draft, approvedByName: e.target.value })}
                        className="w-full px-1.5 py-1 text-center border border-slate-300 text-xs"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-PRC-104 / FIN-110 Rev3" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveReceipt(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <button type="submit" disabled={saveMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Header BBM' : 'Simpan BBM & Trigger IQC'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Bukti Barang Masuk"
        message={`Yakin ingin menghapus BBM ${deleteTarget?.receiptNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
