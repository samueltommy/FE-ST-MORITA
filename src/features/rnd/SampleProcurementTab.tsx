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
  Upload,
  ExternalLink,
  FileText,
  PackageCheck,
  CheckCircle2,
  DollarSign,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSampleProcurementsApi,
  createSampleProcurementApi,
  updateSampleProcurementApi,
  actionSampleProcurementApi,
  receiveSampleProcurementApi,
  deleteSampleProcurementApi,
  printSampleProcurementApi,
  getRndTaxonomyApi,
  lookupRawMaterialsApi,
  uploadRndDocumentApi,
  resolveRndFileUrl,
  extractRndErrorMessage,
  SampleProcurementRecord,
  SampleProcurementPayload,
  SampleOriginType,
} from '../../services/rndService';
import { listAllSuppliersDropdownApi } from '../../services/purchasingService';
import { useRBAC } from '../../hooks/useRBAC';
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

const fmtMoney = (val: number | null | undefined, cur = 'IDR') => {
  if (val == null) return '-';
  if ((cur || 'IDR').toUpperCase() === 'IDR') return formatIDR(val);
  return `${cur.toUpperCase()} ${Number(val).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const procStatusBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'RECEIVED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'SAMPLE_ORDERED') return 'bg-blue-100 text-blue-800';
  if (s === 'QUOTED') return 'bg-indigo-100 text-indigo-800';
  if (s === 'RFQ_SENT_TO_VENDOR') return 'bg-sky-100 text-sky-800';
  if (s === 'REQUESTED_TO_PURCHASING') return 'bg-amber-100 text-amber-800';
  if (s === 'CANCELLED') return 'bg-rose-100 text-rose-800';
  return 'bg-slate-100 text-slate-700';
};

const emptyProcDraft = (): SampleProcurementPayload => ({
  requestDate: todayStr(),
  sampleOriginType: 'NEW',
  productDevelopmentId: null,
  itemId: '',
  supplierId: '',
  vendorNameManual: '',
  productCodeRef: '',
  productName: '',
  categoryCode: '01',
  productCategoryCode: '',
  sizeSpec: '',
  materialSpec: '',
  qtyRequested: 1,
  unit: 'ROLL',
  targetPrice: null,
  targetCurrency: 'IDR',
  requiredDate: '',
  submitToPurchasing: true,
  rndNotes: '',
});

export const SampleProcurementTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canCreate = isSuperAdmin || isExecutive || userDivision === 'RND' || userDivision === 'PURCHASING';
  const canPurchasingAct = isSuperAdmin || isExecutive || userDivision === 'PURCHASING';
  const canReceive = isSuperAdmin || isExecutive || ['RND', 'PURCHASING', 'WAREHOUSE_PPIC'].includes(userDivision || '');
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && ['RND', 'PURCHASING'].includes(userDivision || ''));

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [originFilter, setOriginFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRec, setActiveRec] = useState<SampleProcurementRecord | null>(null);
  const [draft, setDraft] = useState<SampleProcurementPayload>(emptyProcDraft);
  const [deleteTarget, setDeleteTarget] = useState<SampleProcurementRecord | null>(null);

  // Purchasing Quote / Action Modal
  const [quoteTarget, setQuoteTarget] = useState<SampleProcurementRecord | null>(null);
  const [quoteAction, setQuoteAction] = useState<'SEND_RFQ' | 'RECORD_QUOTE' | 'ORDER_SAMPLE' | 'CANCEL'>('RECORD_QUOTE');
  const [quoteForm, setQuoteForm] = useState({
    supplierId: '',
    vendorNameManual: '',
    vendorQuotedPrice: '' as string | number,
    vendorCurrency: 'USD',
    vendorMoq: '',
    vendorLeadTime: '',
    paymentTerm: 'T/T 30 Days',
    quotationRefNo: '',
    quotationFileUrl: '',
    estimatedArrivalDate: '',
    purchasingNotes: '',
  });
  const [uploadingQuote, setUploadingQuote] = useState(false);

  // Receive Sample Modal (Auto-trigger 3.4)
  const [receiveTarget, setReceiveTarget] = useState<SampleProcurementRecord | null>(null);
  const [receiveForm, setReceiveForm] = useState({
    actualArrivalDate: todayStr(),
    qtyReceived: 1,
    lotNumber: '',
    autoCreateMonitoring: true,
    notes: '',
  });

  const { data: res, isLoading } = useQuery({
    queryKey: ['rndSampleProcurements', page, search, statusFilter, originFilter],
    queryFn: () =>
      listSampleProcurementsApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: statusFilter,
        sampleOriginType: originFilter,
      }),
  });
  const rows = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total ?? rows.length;

  const { data: tax } = useQuery({
    queryKey: ['rndTaxonomy'],
    queryFn: () => getRndTaxonomyApi(),
    enabled: formOpen,
    staleTime: 60_000,
  });
  const { data: rmLookup = [] } = useQuery({
    queryKey: ['rndRawMaterialsLookupNames'],
    queryFn: () => lookupRawMaterialsApi(),
    enabled: formOpen,
    staleTime: 60_000,
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ['purchasingSuppliersDropdown'],
    queryFn: listAllSuppliersDropdownApi,
    enabled: formOpen || Boolean(quoteTarget),
    staleTime: 5 * 60_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['rndSampleProcurements'] });
    queryClient.invalidateQueries({ queryKey: ['rndSampleMonitorings'] });
    queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async (submitNow: boolean) => {
      if (!draft.productName.trim()) throw new Error('Nama Produk Sampel wajib diisi');
      const payload: SampleProcurementPayload = {
        ...draft,
        productName: draft.productName.trim(),
        itemId: draft.itemId || null,
        supplierId: draft.supplierId || null,
        vendorNameManual: draft.vendorNameManual?.trim() || null,
        productCodeRef: draft.productCodeRef?.trim() || null,
        categoryCode: draft.categoryCode || null,
        productCategoryCode: draft.productCategoryCode || null,
        qtyRequested: Number(draft.qtyRequested) || 1,
        targetPrice: draft.targetPrice != null && String(draft.targetPrice) !== '' ? Number(draft.targetPrice) : null,
        requiredDate: draft.requiredDate || null,
        submitToPurchasing: submitNow,
      };
      if (editingId) return updateSampleProcurementApi(editingId, payload);
      return createSampleProcurementApi(payload);
    },
    onSuccess: (saved, submitNow) => {
      toast.success(
        editingId
          ? `Pengajuan ${saved.requestNumber} diperbarui`
          : submitNow
          ? `Pengajuan ${saved.requestNumber} dikirim ke Purchasing`
          : `Draft ${saved.requestNumber} disimpan`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRec(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menyimpan pengajuan sampel')),
  });

  const quickSubmitMut = useMutation({
    mutationFn: (id: string) => actionSampleProcurementApi(id, { action: 'SUBMIT_TO_PURCHASING' }),
    onSuccess: (updated) => {
      toast.success(`${updated.requestNumber} dikirim ke Purchasing (REQUESTED_TO_PURCHASING)`);
      invalidate();
    },
    onError: (err) => toast.error(extractRndErrorMessage(err)),
  });

  const quoteMut = useMutation({
    mutationFn: () => {
      if (!quoteTarget) throw new Error('Data belum dipilih');
      return actionSampleProcurementApi(quoteTarget.id, {
        action: quoteAction,
        supplierId: quoteForm.supplierId || null,
        vendorNameManual: quoteForm.vendorNameManual.trim() || null,
        vendorQuotedPrice: quoteForm.vendorQuotedPrice !== '' ? Number(quoteForm.vendorQuotedPrice) : null,
        vendorCurrency: quoteForm.vendorCurrency || 'USD',
        vendorMoq: quoteForm.vendorMoq.trim() || null,
        vendorLeadTime: quoteForm.vendorLeadTime.trim() || null,
        paymentTerm: quoteForm.paymentTerm.trim() || null,
        quotationRefNo: quoteForm.quotationRefNo.trim() || null,
        quotationFileUrl: quoteForm.quotationFileUrl || null,
        estimatedArrivalDate: quoteForm.estimatedArrivalDate || null,
        purchasingNotes: quoteForm.purchasingNotes.trim() || null,
      });
    },
    onSuccess: (updated) => {
      toast.success(`${updated.requestNumber} diperbarui → Status: ${updated.status}`);
      invalidate();
      setQuoteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal memproses aksi Purchasing')),
  });

  const receiveMut = useMutation({
    mutationFn: () => {
      if (!receiveTarget) throw new Error('Data belum dipilih');
      return receiveSampleProcurementApi(receiveTarget.id, {
        actualArrivalDate: receiveForm.actualArrivalDate,
        qtyReceived: Number(receiveForm.qtyReceived) || 1,
        lotNumber: receiveForm.lotNumber.trim() || null,
        autoCreateMonitoring: receiveForm.autoCreateMonitoring,
        notes: receiveForm.notes.trim() || null,
      });
    },
    onSuccess: (updated) => {
      toast.success(
        updated.createdMonitoringId
          ? `Sampel ${updated.requestNumber} diterima & tiket uji otomatis dibuat di Modul 3.4!`
          : `Kedatangan sampel ${updated.requestNumber} berhasil dikonfirmasi`
      );
      invalidate();
      setReceiveTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal konfirmasi kedatangan sampel')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSampleProcurementApi(id),
    onSuccess: () => {
      toast.success('Pengajuan sampel berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err)),
  });

  const handleUploadQuote = async (file: File | null) => {
    if (!file) return;
    setUploadingQuote(true);
    try {
      const up = await uploadRndDocumentApi('vendor_quotation', file);
      setQuoteForm((p) => ({ ...p, quotationFileUrl: up.fileUrl }));
      toast.success(`Quotation "${up.fileName}" berhasil diunggah`);
    } catch (err) {
      toast.error(extractRndErrorMessage(err, 'Gagal mengunggah file quotation'));
    } finally {
      setUploadingQuote(false);
    }
  };

  const openModal = (r: SampleProcurementRecord | null, readOnly: boolean) => {
    setActiveRec(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyProcDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        requestDate: r.requestDate || todayStr(),
        sampleOriginType: (r.sampleOriginType as SampleOriginType) || 'NEW',
        productDevelopmentId: r.productDevelopmentId || null,
        itemId: r.itemId || '',
        supplierId: r.supplierId || '',
        vendorNameManual: r.vendorNameManual || '',
        productCodeRef: r.productCodeRef || '',
        productName: r.productName,
        categoryCode: r.categoryCode || '01',
        productCategoryCode: r.productCategoryCode || '',
        sizeSpec: r.sizeSpec || '',
        materialSpec: r.materialSpec || '',
        qtyRequested: r.qtyRequested,
        unit: r.unit || 'ROLL',
        targetPrice: r.targetPrice ?? null,
        targetCurrency: r.targetCurrency || 'IDR',
        requiredDate: r.requiredDate || '',
        submitToPurchasing: r.status !== 'DRAFT',
        rndNotes: r.rndNotes || '',
      });
    }
    setFormOpen(true);
  };

  const openQuoteModal = (r: SampleProcurementRecord, action: 'SEND_RFQ' | 'RECORD_QUOTE' | 'ORDER_SAMPLE' | 'CANCEL') => {
    setQuoteTarget(r);
    setQuoteAction(action);
    setQuoteForm({
      supplierId: r.supplierId || '',
      vendorNameManual: r.vendorNameManual || '',
      vendorQuotedPrice: r.vendorQuotedPrice ?? '',
      vendorCurrency: r.vendorCurrency || r.targetCurrency || 'USD',
      vendorMoq: r.vendorMoq || '',
      vendorLeadTime: r.vendorLeadTime || '',
      paymentTerm: r.paymentTerm || 'T/T 30 Days',
      quotationRefNo: r.quotationRefNo || '',
      quotationFileUrl: r.quotationFileUrl || '',
      estimatedArrivalDate: r.estimatedArrivalDate || '',
      purchasingNotes: r.purchasingNotes || '',
    });
  };

  const openReceiveModal = (r: SampleProcurementRecord) => {
    setReceiveTarget(r);
    setReceiveForm({
      actualArrivalDate: todayStr(),
      qtyReceived: r.qtyRequested || 1,
      lotNumber: '',
      autoCreateMonitoring: true,
      notes: '',
    });
  };

  const excelColumns: ExcelColumn<SampleProcurementRecord>[] = [
    { key: 'requestNumber', header: 'No. Pengajuan', mono: true, getValue: (r) => r.requestNumber },
    { key: 'requestDate', header: 'Tanggal', mono: true, getValue: (r) => r.requestDate },
    { key: 'sampleOriginType', header: 'Tipe', align: 'center', getValue: (r) => r.sampleOriginType },
    { key: 'productCodeRef', header: 'Kode Produk', mono: true, getValue: (r) => r.productCodeRef || r.itemCode || '-' },
    { key: 'productName', header: 'Nama Sampel', minWidth: 'min-w-[180px]', getValue: (r) => r.productName },
    { key: 'vendor', header: 'Supplier / Vendor', minWidth: 'min-w-[160px]', getValue: (r) => r.supplierName || r.vendorNameManual || '-' },
    { key: 'qtyRequested', header: 'Qty Minta', align: 'right', mono: true, getValue: (r) => `${r.qtyRequested} ${r.unit}` },
    { key: 'targetPrice', header: 'Target Harga', align: 'right', mono: true, getValue: (r) => fmtMoney(r.targetPrice, r.targetCurrency) },
    { key: 'vendorQuotedPrice', header: 'Penawaran Vendor', align: 'right', mono: true, getValue: (r) => fmtMoney(r.vendorQuotedPrice, r.vendorCurrency) },
    { key: 'vendorMoq', header: 'MOQ Vendor', getValue: (r) => r.vendorMoq || '-' },
    { key: 'vendorLeadTime', header: 'Lead Time', getValue: (r) => r.vendorLeadTime || '-' },
    { key: 'status', header: 'Status', align: 'center', getValue: (r) => r.status },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-950 flex items-center gap-2">
        <DollarSign className="w-4 h-4 text-sky-700 shrink-0" />
        <span>
          <strong>3.3 Kolaborasi R&amp;D ↔ Purchasing (Pengadaan &amp; RFQ Sampel Vendor):</strong> R&amp;D mengajukan sampel <strong>Baru / Eksisting</strong> → Purchasing kirim RFQ &amp; input <strong>Harga Penawaran, MOQ, Lead Time &amp; File Quotation Vendor</strong> → Order → <strong>Konfirmasi Sampel Tiba</strong> yang otomatis membuat tiket uji di <strong>Modul 3.4</strong>.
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
              placeholder="Cari no pengajuan, produk, vendor, quotation..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={originFilter} onChange={(e) => { setOriginFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Tipe (Baru/Eksisting)</option>
            <option value="NEW">Sampel Baru (NEW)</option>
            <option value="EXISTING">Sampel Eksisting (EXISTING)</option>
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">DRAFT</option>
            <option value="REQUESTED_TO_PURCHASING">REQUESTED_TO_PURCHASING</option>
            <option value="RFQ_SENT_TO_VENDOR">RFQ_SENT_TO_VENDOR</option>
            <option value="QUOTED">QUOTED (Penawaran Masuk)</option>
            <option value="SAMPLE_ORDERED">SAMPLE_ORDERED</option>
            <option value="RECEIVED">RECEIVED (Tiba &amp; Masuk 3.4)</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('rnd-pengadaan-sampel-3.3', excelColumns, rows)}
            exportDisabled={rows.length === 0}
          />
          {canCreate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Ajukan Sampel / RFQ Vendor (3.3)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Pengadaan & Permintaan Harga Sampel (3.3) — Tabel Excel"
          columns={excelColumns}
          rows={rows}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada pengajuan pengadaan sampel."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'pengajuan',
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
                  <th className="p-3 border-r border-slate-200">No. Pengajuan &amp; Tipe</th>
                  <th className="p-3 border-r border-slate-200">Produk &amp; Spesifikasi</th>
                  <th className="p-3 border-r border-slate-200">Vendor &amp; Penawaran Harga</th>
                  <th className="p-3 border-r border-slate-200 text-center">Status &amp; Alur Aksi</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat pengadaan sampel...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-400">Belum ada pengajuan pengadaan sampel.</td></tr>
                ) : (
                  rows.map((r) => {
                    const editable = canCreate && ['DRAFT', 'REQUESTED_TO_PURCHASING'].includes(r.status);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="p-3 border-r border-slate-200 whitespace-nowrap">
                          <div className="font-mono font-bold text-teal-700">{r.requestNumber}</div>
                          <div className="text-[11px] text-slate-500">Tgl: {r.requestDate}</div>
                          <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${r.sampleOriginType === 'NEW' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-700'}`}>
                            {r.sampleOriginType}
                          </span>
                        </td>
                        <td className="p-3 border-r border-slate-200">
                          <div className="font-bold text-slate-900">{r.productName}</div>
                          <div className="text-[11px] font-mono text-slate-600">
                            {r.productCodeRef || r.itemCode || '-'} • Qty: <strong>{r.qtyRequested} {r.unit}</strong>
                          </div>
                          {r.sizeSpec && <div className="text-[11px] text-slate-500">Size: {r.sizeSpec}</div>}
                        </td>
                        <td className="p-3 border-r border-slate-200">
                          <div className="font-semibold text-slate-800">
                            {r.supplierName || r.vendorNameManual || <span className="italic text-slate-400">Menunggu Purchasing</span>}
                          </div>
                          <div className="text-[11px] font-mono">
                            Target: {fmtMoney(r.targetPrice, r.targetCurrency)} |{' '}
                            <strong className="text-emerald-700">Quote: {fmtMoney(r.vendorQuotedPrice, r.vendorCurrency)}</strong>
                          </div>
                          {(r.vendorMoq || r.vendorLeadTime) && (
                            <div className="text-[10px] text-slate-500">
                              MOQ: {r.vendorMoq || '-'} • Lead Time: {r.vendorLeadTime || '-'}
                            </div>
                          )}
                          {r.quotationFileUrl && (
                            <a href={resolveRndFileUrl(r.quotationFileUrl)} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-indigo-700 hover:underline inline-flex items-center gap-0.5 mt-0.5">
                              File Quotation <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </td>
                        <td className="p-3 border-r border-slate-200 text-center space-y-1">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${procStatusBadge(r.status)}`}>
                            {r.status}
                          </span>
                          {r.monitoringCount > 0 && (
                            <div className="text-[10px] font-bold text-emerald-700">{r.monitoringCount} Tiket Uji 3.4</div>
                          )}
                          <div className="flex flex-wrap justify-center gap-1 pt-0.5">
                            {canCreate && r.status === 'DRAFT' && (
                              <button type="button" onClick={() => quickSubmitMut.mutate(r.id)} className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold cursor-pointer">
                                Kirim ke Purchasing
                              </button>
                            )}
                            {canPurchasingAct && ['REQUESTED_TO_PURCHASING', 'RFQ_SENT_TO_VENDOR'].includes(r.status) && (
                              <button type="button" onClick={() => openQuoteModal(r, 'RECORD_QUOTE')} className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold cursor-pointer">
                                Input Penawaran Vendor
                              </button>
                            )}
                            {canPurchasingAct && r.status === 'QUOTED' && (
                              <button type="button" onClick={() => openQuoteModal(r, 'ORDER_SAMPLE')} className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer">
                                Order Sampel
                              </button>
                            )}
                            {canReceive && ['QUOTED', 'SAMPLE_ORDERED', 'RFQ_SENT_TO_VENDOR'].includes(r.status) && (
                              <button type="button" onClick={() => openReceiveModal(r)} className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer">
                                Terima → Uji 3.4
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => printSampleProcurementApi(r.id).catch((e) => toast.error(extractRndErrorMessage(e)))} title="Cetak Form Pengadaan & RFQ (3.3)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {editable && (
                              <button type="button" onClick={() => openModal(r, false)} title="Edit" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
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
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} pengajuan)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 1: Form Pengajuan Sampel / RFQ (RM-RND-303) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }}
        toolbarTitle={
          viewOnly
            ? `DETAIL PENGADAAN SAMPEL — ${activeRec?.requestNumber || ''} (3.3)`
            : editingId
            ? `EDIT PENGADAAN SAMPEL — ${activeRec?.requestNumber || ''} (3.3)`
            : 'FORM PENGAJUAN PENGADAAN & PERMINTAAN HARGA SAMPEL (3.3)'
        }
        onPrint={
          activeRec
            ? () => printSampleProcurementApi(activeRec.id).catch((e) => toast.error(extractRndErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[920px]"
      >
        <div className="space-y-3">
          <PaperFormHeader
            title="PENGADAAN & PERMINTAAN HARGA SAMPEL VENDOR (MODUL 3.3)"
            subtitle={`Kolaborasi R&D ↔ Purchasing • ${activeRec?.requestNumber || 'AUTO NO.'} • STATUS: ${activeRec?.status || 'BARU'}`}
          />

          <div className="border border-black text-xs divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TIPE SAMPEL *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select disabled={viewOnly} value={draft.sampleOriginType} onChange={(e) => setDraft({ ...draft, sampleOriginType: e.target.value as SampleOriginType })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  <option value="NEW">NEW (Produk / Material Baru)</option>
                  <option value="EXISTING">EXISTING (Item Eksisting / Vendor Pembanding)</option>
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL AJUAN / PERLU</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="date" disabled={viewOnly} value={draft.requestDate} onChange={(e) => setDraft({ ...draft, requestDate: e.target.value })} className="w-1/2 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="date" disabled={viewOnly} title="Tgl Diperlukan" value={draft.requiredDate || ''} onChange={(e) => setDraft({ ...draft, requiredDate: e.target.value })} className="w-1/2 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">REF RM EKSISTING</div>
              <div className="col-span-10 p-1">
                <select
                  disabled={viewOnly}
                  value={draft.itemId || ''}
                  onChange={(e) => {
                    const iid = e.target.value;
                    const rm = rmLookup.find((x) => x.id === iid);
                    setDraft((p) => ({
                      ...p,
                      itemId: iid,
                      productCodeRef: rm?.itemCode || p.productCodeRef,
                      productName: rm?.name || p.productName,
                      categoryCode: rm?.rndCategoryCode || p.categoryCode,
                      productCategoryCode: rm?.rndProductCategoryCode || p.productCategoryCode,
                      sizeSpec: rm?.dimensionText || p.sizeSpec,
                      unit: rm?.unit || p.unit,
                    }));
                  }}
                  className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  <option value="">-- Opsional: Tarik Spesifikasi dari Raw Material (2.4) --</option>
                  {rmLookup.map((rm) => <option key={rm.id} value={rm.id}>[{rm.itemCode}] {rm.name}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NAMA SAMPEL *</div>
              <div className="col-span-6 border-r border-black p-1">
                <input type="text" required disabled={viewOnly} placeholder="Nama material / produk sampel yang diminta" value={draft.productName} onChange={(e) => setDraft({ ...draft, productName: e.target.value })} className="w-full px-1.5 py-1 font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KODE REF / PART#</div>
              <div className="col-span-2 p-1">
                <input type="text" disabled={viewOnly} placeholder="Part#" value={draft.productCodeRef || ''} onChange={(e) => setDraft({ ...draft, productCodeRef: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KATEGORI (1A/1B)</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <select disabled={viewOnly} value={draft.categoryCode || ''} onChange={(e) => setDraft({ ...draft, categoryCode: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">1A Category</option>
                  {(tax?.groups?.CATEGORY || []).map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
                </select>
                <select disabled={viewOnly} value={draft.productCategoryCode || ''} onChange={(e) => setDraft({ ...draft, productCategoryCode: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">1B Prod Cat</option>
                  {(tax?.groups?.PRODUCT_CATEGORY || []).map((c) => <option key={c.code} value={c.code}>[{c.code}] {c.name}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">QTY &amp; UNIT *</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="number" min={0.01} step="any" disabled={viewOnly} value={draft.qtyRequested} onChange={(e) => setDraft({ ...draft, qtyRequested: Number(e.target.value) || 1 })} className="w-1/2 px-1.5 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TARGET VENDOR</div>
              <div className="col-span-4 border-r border-black p-1 space-y-1">
                <select disabled={viewOnly} value={draft.supplierId || ''} onChange={(e) => setDraft({ ...draft, supplierId: e.target.value })} className="w-full px-1 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">-- Pilih Master Supplier (Opsional) --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
                <input type="text" disabled={viewOnly} placeholder="Atau nama vendor luar baru..." value={draft.vendorNameManual || ''} onChange={(e) => setDraft({ ...draft, vendorNameManual: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TARGET HARGA</div>
              <div className="col-span-4 p-1 flex gap-1 items-start">
                <select disabled={viewOnly} value={draft.targetCurrency || 'IDR'} onChange={(e) => setDraft({ ...draft, targetCurrency: e.target.value })} className="w-1/3 px-1 py-1 border border-slate-300 bg-white font-mono font-bold disabled:bg-slate-100">
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="JPY">JPY</option>
                  <option value="CNY">CNY</option>
                </select>
                <input type="number" step="any" min={0} disabled={viewOnly} placeholder="Target harga" value={draft.targetPrice ?? ''} onChange={(e) => setDraft({ ...draft, targetPrice: e.target.value === '' ? null : Number(e.target.value) })} className="w-2/3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">UKURAN &amp; SPEK</div>
              <div className="col-span-10 p-1 grid grid-cols-2 gap-1.5">
                <input type="text" disabled={viewOnly} placeholder="Size spec (mis. 1260mm x 100m, 50 mic)" value={draft.sizeSpec || ''} onChange={(e) => setDraft({ ...draft, sizeSpec: e.target.value })} className="px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Spesifikasi material (backing, adhesive, warna...)" value={draft.materialSpec || ''} onChange={(e) => setDraft({ ...draft, materialSpec: e.target.value })} className="px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN R&amp;D</div>
              <div className="col-span-10 p-1">
                <textarea rows={2} disabled={viewOnly} placeholder="Kebutuhan pengujian, sertifikat COA/MSDS, target aplikasi..." value={draft.rndNotes || ''} onChange={(e) => setDraft({ ...draft, rndNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {activeRec && (activeRec.vendorQuotedPrice != null || activeRec.purchasingNotes) && (
            <div className="border border-indigo-300 bg-indigo-50/60 rounded p-2.5 text-xs space-y-1">
              <div className="font-extrabold text-indigo-900 uppercase text-[11px]">Respon &amp; Penawaran Purchasing</div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
                <div><strong>Harga Vendor:</strong> {fmtMoney(activeRec.vendorQuotedPrice, activeRec.vendorCurrency)}</div>
                <div><strong>MOQ:</strong> {activeRec.vendorMoq || '-'}</div>
                <div><strong>Lead Time:</strong> {activeRec.vendorLeadTime || '-'}</div>
                <div><strong>Term:</strong> {activeRec.paymentTerm || '-'}</div>
              </div>
              {activeRec.purchasingNotes && <div className="text-[11px] text-slate-700">Catatan: {activeRec.purchasingNotes}</div>}
            </div>
          )}

          <PaperFormFooter formCode="RM-RND-303" />

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <>
                {!editingId && (
                  <button type="button" disabled={saveMut.isPending} onClick={() => saveMut.mutate(false)} className="px-4 py-1.5 rounded-lg border border-slate-900 bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <FileText className="w-3.5 h-3.5" /> Simpan Draft
                  </button>
                )}
                <button type="button" disabled={saveMut.isPending} onClick={() => saveMut.mutate(true)} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                  {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : editingId ? <Save className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{editingId ? 'Simpan Perubahan' : 'Ajukan ke Purchasing'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </PaperFormModal>

      {/* Modal 2: Purchasing Quote / Order Action (RM-RND-303Q) */}
      <PaperFormModal
        open={Boolean(quoteTarget)}
        onClose={() => setQuoteTarget(null)}
        toolbarTitle={`RESPON PURCHASING & PENAWARAN VENDOR — ${quoteTarget?.requestNumber || ''}`}
        maxWidthClass="max-w-[780px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); quoteMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="INPUT PENAWARAN HARGA VENDOR / ORDER SAMPEL"
            subtitle={`${quoteTarget?.requestNumber || ''} • ${quoteTarget?.productName || ''}`}
          />

          <div className="border border-black text-xs divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">AKSI PURCHASING *</div>
              <div className="col-span-9 p-1">
                <select value={quoteAction} onChange={(e) => setQuoteAction(e.target.value as any)} className="w-full px-2 py-1 border border-slate-300 bg-white font-bold">
                  <option value="SEND_RFQ">SEND_RFQ (RFQ Dikirim ke Vendor)</option>
                  <option value="RECORD_QUOTE">RECORD_QUOTE (Catat Penawaran Harga Vendor)</option>
                  <option value="ORDER_SAMPLE">ORDER_SAMPLE (Sampel Resmi Dipesan)</option>
                  <option value="CANCEL">CANCEL (Batalkan Pengajuan)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER / VENDOR</div>
              <div className="col-span-9 p-1 flex gap-1.5">
                <select value={quoteForm.supplierId} onChange={(e) => setQuoteForm({ ...quoteForm, supplierId: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 bg-white">
                  <option value="">-- Master Supplier --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
                <input type="text" placeholder="Atau nama vendor luar" value={quoteForm.vendorNameManual} onChange={(e) => setQuoteForm({ ...quoteForm, vendorNameManual: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HARGA PENAWARAN</div>
              <div className="col-span-9 p-1 flex gap-1.5">
                <select value={quoteForm.vendorCurrency} onChange={(e) => setQuoteForm({ ...quoteForm, vendorCurrency: e.target.value })} className="w-24 px-1.5 py-1 border border-slate-300 bg-white font-mono font-bold">
                  <option value="USD">USD</option>
                  <option value="IDR">IDR</option>
                  <option value="JPY">JPY</option>
                  <option value="CNY">CNY</option>
                </select>
                <input type="number" step="any" min={0} placeholder="Harga penawaran vendor" value={quoteForm.vendorQuotedPrice} onChange={(e) => setQuoteForm({ ...quoteForm, vendorQuotedPrice: e.target.value })} className="flex-1 px-2 py-1 font-mono text-right font-bold border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">MOQ / LEAD TIME</div>
              <div className="col-span-9 p-1 flex gap-1.5">
                <input type="text" placeholder="MOQ (mis. 10 Jumbo / 500 Roll)" value={quoteForm.vendorMoq} onChange={(e) => setQuoteForm({ ...quoteForm, vendorMoq: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
                <input type="text" placeholder="Lead Time (mis. 21 hari)" value={quoteForm.vendorLeadTime} onChange={(e) => setQuoteForm({ ...quoteForm, vendorLeadTime: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TERM / NO. QUOTE / ETA</div>
              <div className="col-span-9 p-1 grid grid-cols-3 gap-1.5">
                <input type="text" placeholder="Payment Term" value={quoteForm.paymentTerm} onChange={(e) => setQuoteForm({ ...quoteForm, paymentTerm: e.target.value })} className="px-1.5 py-1 border border-slate-300" />
                <input type="text" placeholder="No. Ref Quotation" value={quoteForm.quotationRefNo} onChange={(e) => setQuoteForm({ ...quoteForm, quotationRefNo: e.target.value })} className="px-1.5 py-1 font-mono border border-slate-300" />
                <input type="date" title="Estimasi Tiba (ETA)" value={quoteForm.estimatedArrivalDate} onChange={(e) => setQuoteForm({ ...quoteForm, estimatedArrivalDate: e.target.value })} className="px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">FILE QUOTATION</div>
              <div className="col-span-9 p-1.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-indigo-600 bg-indigo-50 text-indigo-800 font-bold cursor-pointer">
                  {uploadingQuote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{uploadingQuote ? 'Mengunggah...' : 'Upload Quotation Vendor'}</span>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx" className="hidden" onChange={(e) => handleUploadQuote(e.target.files?.[0] || null)} />
                </label>
                {quoteForm.quotationFileUrl && (
                  <a href={resolveRndFileUrl(quoteForm.quotationFileUrl)} target="_blank" rel="noreferrer" className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-1">
                    Buka File <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN PURCHASING</div>
              <div className="col-span-9 p-1">
                <textarea rows={2} value={quoteForm.purchasingNotes} onChange={(e) => setQuoteForm({ ...quoteForm, purchasingNotes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-RND-303Q" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setQuoteTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={quoteMut.isPending || uploadingQuote} className="px-5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {quoteMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Simpan Respon Purchasing</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 3: Konfirmasi Sampel Tiba + Auto-Create Tiket Uji 3.4 (RM-RND-303R) */}
      <PaperFormModal
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        toolbarTitle={`KONFIRMASI KEDATANGAN SAMPEL — ${receiveTarget?.requestNumber || ''}`}
        maxWidthClass="max-w-[640px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); receiveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="KONFIRMASI KEDATANGAN SAMPEL VENDOR"
            subtitle={`${receiveTarget?.requestNumber || ''} • ${receiveTarget?.productName || ''}`}
          />

          <div className="border border-black text-xs divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL TIBA AKTUAL *</div>
              <div className="col-span-8 p-1">
                <input type="date" required value={receiveForm.actualArrivalDate} onChange={(e) => setReceiveForm({ ...receiveForm, actualArrivalDate: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">QTY DITERIMA *</div>
              <div className="col-span-8 p-1">
                <input type="number" required min={0.01} step="any" value={receiveForm.qtyReceived} onChange={(e) => setReceiveForm({ ...receiveForm, qtyReceived: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right font-bold border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. LOT SAMPEL</div>
              <div className="col-span-8 p-1">
                <input type="text" placeholder="Auto / No. Lot dari vendor" value={receiveForm.lotNumber} onChange={(e) => setReceiveForm({ ...receiveForm, lotNumber: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="p-2.5 bg-emerald-50">
              <label className="flex items-start gap-2 font-bold text-emerald-950 cursor-pointer">
                <input type="checkbox" checked={receiveForm.autoCreateMonitoring} onChange={(e) => setReceiveForm({ ...receiveForm, autoCreateMonitoring: e.target.checked })} className="mt-0.5 w-4 h-4 accent-emerald-700" />
                <span>Otomatis buat tiket pengujian di <strong>Modul 3.4 Pemantauan Sampel</strong> (status <code>PENDING</code> siap diuji lab R&amp;D)</span>
              </label>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN</div>
              <div className="col-span-8 p-1">
                <input type="text" placeholder="Kondisi fisik kemasan sampel saat tiba..." value={receiveForm.notes} onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-RND-303R" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReceiveTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={receiveMut.isPending} className="px-5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {receiveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PackageCheck className="w-3.5 h-3.5" />}
              <span>Konfirmasi Sampel Tiba</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Pengajuan Sampel"
        message={`Yakin ingin menghapus pengajuan ${deleteTarget?.requestNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
