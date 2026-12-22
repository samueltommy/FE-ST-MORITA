import React, { useState } from 'react';
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Save,
  Loader2,
  Upload,
  ExternalLink,
  FileCheck2,
  Ship,
  ShieldCheck,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listEximDocumentsApi,
  createEximDocumentApi,
  updateEximDocumentApi,
  deleteEximDocumentApi,
  uploadPurchasingDocumentApi,
  resolvePurchasingFileUrl,
  listPurchaseOrdersPgApi,
  listAllSuppliersDropdownApi,
  extractPurchasingErrorMessage,
  EXIM_DOC_TYPE_OPTIONS,
  EXIM_STATUS_OPTIONS,
  EximDocumentRecord,
  EximDocumentPayload,
  EximDocumentType,
  EximDocumentStatus,
} from '../../services/purchasingService';
import { useRBAC } from '../../hooks/useRBAC';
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

const emptyEximDraft = (): EximDocumentPayload => ({
  supplierPoId: '',
  supplierId: '',
  incomingReceiptId: null,
  docType: 'BC_23',
  docNumber: '',
  registrationNumber: '',
  docDate: todayStr(),
  etdDate: '',
  etaDate: '',
  portOfLoading: '',
  portOfDischarge: 'Tanjung Priok, Jakarta',
  vesselFlightNo: '',
  containerNo: '',
  sealNo: '',
  grossWeightKg: null,
  netWeightKg: null,
  packageCount: null,
  customsValue: null,
  currency: 'USD',
  status: 'SUBMITTED',
  fileUrl: '',
  fileName: '',
  notes: '',
});

const eximStatusBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'ARRIVED_WAREHOUSE') return 'bg-emerald-100 text-emerald-800';
  if (s === 'SPPB_RELEASED') return 'bg-teal-100 text-teal-800';
  if (s === 'CUSTOMS_CLEARANCE') return 'bg-amber-100 text-amber-800';
  if (s === 'IN_TRANSIT') return 'bg-sky-100 text-sky-800';
  if (s === 'SUBMITTED') return 'bg-indigo-100 text-indigo-800';
  return 'bg-slate-100 text-slate-700';
};

export const EximDocumentsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || ['PURCHASING', 'WAREHOUSE_PPIC', 'FINANCE'].includes(userDivision || '');
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'PURCHASING');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeDoc, setActiveDoc] = useState<EximDocumentRecord | null>(null);
  const [draft, setDraft] = useState<EximDocumentPayload>(emptyEximDraft);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EximDocumentRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['purchasingEximDocs', page, search, docTypeFilter, statusFilter],
    queryFn: () =>
      listEximDocumentsApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        docType: docTypeFilter,
        status: statusFilter,
      }),
  });
  const docs = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total ?? docs.length;

  const { data: poListRes } = useQuery({
    queryKey: ['purchasingOrdersForEximDropdown'],
    queryFn: () => listPurchaseOrdersPgApi({ page: 1, limit: 200, includePrDrafts: false }),
    enabled: formOpen,
    staleTime: 60_000,
  });
  const poOptions = poListRes?.data || [];

  const { data: suppliers = [] } = useQuery({
    queryKey: ['purchasingSuppliersDropdown'],
    queryFn: listAllSuppliersDropdownApi,
    enabled: formOpen,
    staleTime: 60_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['purchasingEximDocs'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingOrders'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!draft.docNumber.trim()) throw new Error('Nomor Dokumen EXIM / BC wajib diisi');
      const payload: EximDocumentPayload = {
        ...draft,
        supplierPoId: draft.supplierPoId || null,
        supplierId: draft.supplierId || null,
        incomingReceiptId: draft.incomingReceiptId || null,
        docNumber: draft.docNumber.trim(),
        etdDate: draft.etdDate || null,
        etaDate: draft.etaDate || null,
        grossWeightKg: draft.grossWeightKg != null && String(draft.grossWeightKg) !== '' ? Number(draft.grossWeightKg) : null,
        netWeightKg: draft.netWeightKg != null && String(draft.netWeightKg) !== '' ? Number(draft.netWeightKg) : null,
        packageCount: draft.packageCount != null && String(draft.packageCount) !== '' ? Number(draft.packageCount) : null,
        customsValue: draft.customsValue != null && String(draft.customsValue) !== '' ? Number(draft.customsValue) : null,
        fileUrl: draft.fileUrl || null,
        fileName: draft.fileName || null,
      };
      if (editingId) return updateEximDocumentApi(editingId, payload);
      return createEximDocumentApi(payload);
    },
    onSuccess: (saved) => {
      toast.success(
        editingId
          ? `Dokumen EXIM ${saved.documentCode} diperbarui`
          : `Dokumen EXIM ${saved.documentCode} (${saved.docType}) berhasil dicatat`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveDoc(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menyimpan dokumen EXIM')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteEximDocumentApi(id),
    onSuccess: () => {
      toast.success('Dokumen EXIM berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menghapus dokumen EXIM')),
  });

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    const match = EXIM_DOC_TYPE_OPTIONS.find((o) => o.value === draft.docType);
    const uploadType = match?.uploadDocType || 'exim_other';
    setUploading(true);
    try {
      const up = await uploadPurchasingDocumentApi(uploadType, file);
      setDraft((p) => ({ ...p, fileUrl: up.fileUrl, fileName: up.fileName }));
      toast.success(`File "${up.fileName}" berhasil diunggah`);
    } catch (err) {
      toast.error(extractPurchasingErrorMessage(err, 'Gagal mengunggah file lampiran'));
    } finally {
      setUploading(false);
    }
  };

  const openModal = (r: EximDocumentRecord | null, readOnly: boolean) => {
    setActiveDoc(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyEximDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        supplierPoId: r.supplierPoId || '',
        supplierId: r.supplierId || '',
        incomingReceiptId: r.incomingReceiptId || null,
        docType: (r.docType as EximDocumentType) || 'BC_23',
        docNumber: r.docNumber,
        registrationNumber: r.registrationNumber || '',
        docDate: r.docDate || todayStr(),
        etdDate: r.etdDate || '',
        etaDate: r.etaDate || '',
        portOfLoading: r.portOfLoading || '',
        portOfDischarge: r.portOfDischarge || '',
        vesselFlightNo: r.vesselFlightNo || '',
        containerNo: r.containerNo || '',
        sealNo: r.sealNo || '',
        grossWeightKg: r.grossWeightKg ?? null,
        netWeightKg: r.netWeightKg ?? null,
        packageCount: r.packageCount ?? null,
        customsValue: r.customsValue ?? null,
        currency: r.currency || 'USD',
        status: (r.status as EximDocumentStatus) || 'SUBMITTED',
        fileUrl: r.fileUrl || '',
        fileName: r.fileName || '',
        notes: r.notes || '',
      });
    }
    setFormOpen(true);
  };

  const excelColumns: ExcelColumn<EximDocumentRecord>[] = [
    { key: 'documentCode', header: 'Kode EXIM', mono: true, getValue: (r) => r.documentCode },
    { key: 'docType', header: 'Jenis Dok', align: 'center', mono: true, getValue: (r) => r.docType },
    { key: 'docNumber', header: 'No. Dokumen', mono: true, getValue: (r) => r.docNumber },
    { key: 'registrationNumber', header: 'No. Aju BC', mono: true, getValue: (r) => r.registrationNumber || '-' },
    { key: 'docDate', header: 'Tanggal', mono: true, getValue: (r) => r.docDate },
    { key: 'poNumber', header: 'No. PO', mono: true, getValue: (r) => r.poNumber || '-' },
    { key: 'supplierName', header: 'Supplier', minWidth: 'min-w-[170px]', getValue: (r) => r.supplierName || '-' },
    { key: 'vesselFlightNo', header: 'Vessel / Flight', getValue: (r) => r.vesselFlightNo || '-' },
    { key: 'containerNo', header: 'Container / Seal', mono: true, getValue: (r) => `${r.containerNo || '-'} / ${r.sealNo || '-'}` },
    { key: 'etdEta', header: 'ETD / ETA', mono: true, getValue: (r) => `${r.etdDate || '-'} → ${r.etaDate || '-'}` },
    { key: 'customsValue', header: 'Nilai Pabean', align: 'right', mono: true, getValue: (r) => (r.customsValue != null ? `${r.currency} ${r.customsValue.toLocaleString('id-ID')}` : '-') },
    { key: 'fileName', header: 'Lampiran', getValue: (r) => r.fileName || '-' },
    { key: 'status', header: 'Status', align: 'center', getValue: (r) => r.status },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-900 flex items-center gap-2">
        <Ship className="w-4 h-4 text-sky-700 shrink-0" />
        <span>
          <strong>Dokumen EXIM &amp; Kepabeanan (3.1.1):</strong> Kelola dokumen <strong>BC 2.3, BC 2.7, BC 4.0, BC 4.1, SPPB, B/L, AWB, Packing List, Invoice &amp; COO</strong> beserta lampiran PDF/foto. Dokumen BC yang tertaut ke PO otomatis menyinkronkan nomor &amp; jenis BC pada <strong>PO Supplier</strong>.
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
              placeholder="Cari kode EXIM, no BC/SPPB/BL, aju, kontainer..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={docTypeFilter} onChange={(e) => { setDocTypeFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Jenis Dokumen</option>
            {EXIM_DOC_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            {EXIM_STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('purchasing-exim-documents', excelColumns, docs)}
            exportDisabled={docs.length === 0}
          />
          {canMutate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Catat / Upload Dokumen EXIM (3.1)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Dokumen EXIM & Kepabeanan (3.1.1) — Tabel Excel"
          columns={excelColumns}
          rows={docs}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada dokumen EXIM tercatat."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'dokumen',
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
                  <th className="p-3 border-r border-slate-200">Kode &amp; Jenis Dok</th>
                  <th className="p-3 border-r border-slate-200">PO &amp; Supplier</th>
                  <th className="p-3 border-r border-slate-200">Pengapalan &amp; Kontainer</th>
                  <th className="p-3 border-r border-slate-200 text-right">Nilai &amp; Lampiran</th>
                  <th className="p-3 border-r border-slate-200 text-center">Status Kepabeanan</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat dokumen EXIM...</td></tr>
                ) : docs.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada dokumen EXIM &amp; kepabeanan.</td></tr>
                ) : (
                  docs.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="p-3 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono text-[10px] font-black">{r.docType}</span>
                          <span className="font-mono font-bold text-slate-900">{r.docNumber}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">{r.documentCode} • Tgl: {r.docDate}</div>
                        {r.registrationNumber && <div className="text-[10px] font-mono text-slate-500">Aju: {r.registrationNumber}</div>}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-sky-700">{r.poNumber || <span className="italic text-slate-400">Tanpa PO</span>}</div>
                        <div className="font-semibold text-slate-800">{r.supplierName || '-'}</div>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-800">{r.vesselFlightNo || '-'}</div>
                        <div className="text-[11px] font-mono text-slate-600">
                          {r.portOfLoading || '-'} → {r.portOfDischarge || '-'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          Cnt: {r.containerNo || '-'} | ETD: {r.etdDate || '-'} | ETA: {r.etaDate || '-'}
                        </div>
                      </td>
                      <td className="p-3 border-r border-slate-200 text-right font-mono">
                        <div className="font-bold text-slate-900">
                          {r.customsValue != null ? `${r.currency} ${r.customsValue.toLocaleString('id-ID')}` : '-'}
                        </div>
                        {r.fileUrl ? (
                          <a
                            href={resolvePurchasingFileUrl(r.fileUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-indigo-700 hover:underline font-sans font-bold mt-1"
                          >
                            <FileCheck2 className="w-3 h-3" /> {r.fileName || 'Buka Lampiran'} <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-sans">Belum ada file</span>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${eximStatusBadge(r.status)}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail EXIM" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canMutate && (
                            <button type="button" onClick={() => openModal(r, false)} title="Edit / Update Progres EXIM" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(r)} title="Hapus Dokumen EXIM" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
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
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} dokumen)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* HRD PaperFormModal: Catat / Edit Dokumen EXIM & Upload Lampiran */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveDoc(null); }}
        toolbarTitle={
          viewOnly
            ? `DETAIL DOKUMEN EXIM — ${activeDoc?.documentCode || ''}`
            : editingId
            ? `UPDATE DOKUMEN EXIM — ${activeDoc?.documentCode || ''}`
            : 'PENCATATAN & UPLOAD DOKUMEN EXIM / KEPABEANAN (MODUL 3.1)'
        }
        maxWidthClass="max-w-[940px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); if (!viewOnly) saveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="DOKUMEN EXIM & KEPABEANAN (BEA CUKAI)"
            subtitle={`MODUL 3.1.1 • ${activeDoc?.documentCode || 'AUTO KODE EXIM'} • BC 2.3 / 2.7 / 4.0 / SPPB / B/L / PACKING LIST`}
          />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TAUTAN PO SUPPLIER</div>
              <div className="col-span-4 border-r border-black p-1">
                <select
                  disabled={viewOnly}
                  value={draft.supplierPoId || ''}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const po = poOptions.find((x) => x.id === pid);
                    setDraft((p) => ({
                      ...p,
                      supplierPoId: pid,
                      supplierId: po?.supplierId || p.supplierId,
                      currency: po?.currency || p.currency,
                    }));
                  }}
                  className="w-full px-1.5 py-1 border border-slate-300 bg-white font-semibold disabled:bg-slate-100"
                >
                  <option value="">-- Pilih PO Supplier (Opsional) --</option>
                  {poOptions.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.poNumber} — {po.supplierName || '-'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER</div>
              <div className="col-span-4 p-1">
                <select disabled={viewOnly} value={draft.supplierId || ''} onChange={(e) => setDraft({ ...draft, supplierId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">-- Auto dari PO / Pilih Supplier --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">JENIS DOKUMEN *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select disabled={viewOnly} value={draft.docType} onChange={(e) => setDraft({ ...draft, docType: e.target.value as EximDocumentType })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  {EXIM_DOC_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">STATUS PROGRES *</div>
              <div className="col-span-4 p-1">
                <select disabled={viewOnly} value={draft.status || 'SUBMITTED'} onChange={(e) => setDraft({ ...draft, status: e.target.value as EximDocumentStatus })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  {EXIM_STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. DOKUMEN *</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" required disabled={viewOnly} placeholder="No. BC / SPPB / B/L / Invoice" value={draft.docNumber} onChange={(e) => setDraft({ ...draft, docNumber: e.target.value })} className="w-full px-1.5 py-1 font-mono font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NO. AJU / TGL DOK</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="No. Aju BC" value={draft.registrationNumber || ''} onChange={(e) => setDraft({ ...draft, registrationNumber: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="date" required disabled={viewOnly} value={draft.docDate} onChange={(e) => setDraft({ ...draft, docDate: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">PORT LOADING / DISCHARGE</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Port of Loading" value={draft.portOfLoading || ''} onChange={(e) => setDraft({ ...draft, portOfLoading: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Port of Discharge" value={draft.portOfDischarge || ''} onChange={(e) => setDraft({ ...draft, portOfDischarge: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ETD / ETA</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="date" disabled={viewOnly} title="ETD" value={draft.etdDate || ''} onChange={(e) => setDraft({ ...draft, etdDate: e.target.value })} className="w-1/2 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="date" disabled={viewOnly} title="ETA" value={draft.etaDate || ''} onChange={(e) => setDraft({ ...draft, etaDate: e.target.value })} className="w-1/2 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">VESSEL / FLIGHT</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Nama Kapal / No. Penerbangan" value={draft.vesselFlightNo || ''} onChange={(e) => setDraft({ ...draft, vesselFlightNo: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CONTAINER / SEAL</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Container No" value={draft.containerNo || ''} onChange={(e) => setDraft({ ...draft, containerNo: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Seal No" value={draft.sealNo || ''} onChange={(e) => setDraft({ ...draft, sealNo: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">BERAT (KG) &amp; KEMASAN</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="number" step="any" disabled={viewOnly} placeholder="Gross kg" value={draft.grossWeightKg ?? ''} onChange={(e) => setDraft({ ...draft, grossWeightKg: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/3 px-1 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                <input type="number" step="any" disabled={viewOnly} placeholder="Net kg" value={draft.netWeightKg ?? ''} onChange={(e) => setDraft({ ...draft, netWeightKg: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/3 px-1 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                <input type="number" disabled={viewOnly} placeholder="Pkg" value={draft.packageCount ?? ''} onChange={(e) => setDraft({ ...draft, packageCount: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/3 px-1 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NILAI PABEAN / CUR</div>
              <div className="col-span-4 p-1 flex gap-1">
                <select disabled={viewOnly} value={draft.currency || 'USD'} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} className="w-1/3 px-1 py-1 border border-slate-300 bg-white font-mono font-bold disabled:bg-slate-100">
                  <option value="USD">USD</option>
                  <option value="IDR">IDR</option>
                  <option value="JPY">JPY</option>
                  <option value="EUR">EUR</option>
                  <option value="CNY">CNY</option>
                </select>
                <input type="number" step="any" disabled={viewOnly} placeholder="Customs Value" value={draft.customsValue ?? ''} onChange={(e) => setDraft({ ...draft, customsValue: e.target.value === '' ? null : Number(e.target.value) })} className="w-2/3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">LAMPIRAN FILE</div>
              <div className="col-span-10 p-1.5 flex flex-wrap items-center gap-2">
                {!viewOnly && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-indigo-600 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold cursor-pointer">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{uploading ? 'Mengunggah...' : 'Upload PDF / Gambar'}</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.doc,.docx"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                )}
                {draft.fileUrl ? (
                  <a
                    href={resolvePurchasingFileUrl(draft.fileUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold hover:underline"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{draft.fileName || draft.fileUrl}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-slate-400 italic">Belum ada lampiran file diunggah</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN</div>
              <div className="col-span-10 p-1">
                <input type="text" disabled={viewOnly} placeholder="Catatan proses kepabeanan / jalur hijau / merah / forwarding..." value={draft.notes || ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-EXM-311" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveDoc(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <button type="submit" disabled={saveMut.isPending || uploading} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Perubahan EXIM' : 'Simpan Dokumen EXIM'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Dokumen EXIM"
        message={`Yakin ingin menghapus dokumen ${deleteTarget?.docType || ''} (${deleteTarget?.docNumber || ''})?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
