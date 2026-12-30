import React, { useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Download,
  Eye,
  Pencil,
  Trash2,
  Save,
  Loader2,
  FlaskConical,
  ArrowUpRight,
  Upload,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSampleMonitoringsApi,
  createSampleMonitoringApi,
  updateSampleMonitoringApi,
  recordSampleUsageOutApi,
  recordSampleTestResultApi,
  deleteSampleMonitoringApi,
  exportSampleMonitoringsApi,
  printSampleMonitoringApi,
  uploadRndDocumentApi,
  resolveRndFileUrl,
  extractRndErrorMessage,
  SampleMonitoringRecord,
  SampleMonitoringPayload,
  SampleTestResult,
  SampleRecommendation,
} from '../../services/rndService';
import { listAllSuppliersDropdownApi } from '../../services/purchasingService';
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

const fmtMoney = (val: number, cur = 'IDR') => {
  if ((cur || 'IDR').toUpperCase() === 'IDR') return formatIDR(val);
  return `${cur.toUpperCase()} ${Number(val || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const resultBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'PASS') return 'bg-emerald-100 text-emerald-800';
  if (s === 'CONDITIONAL_PASS') return 'bg-teal-100 text-teal-800';
  if (s === 'FAIL') return 'bg-rose-100 text-rose-800';
  if (s === 'TESTING') return 'bg-blue-100 text-blue-800';
  return 'bg-amber-100 text-amber-800';
};

const emptyMonDraft = (): SampleMonitoringPayload => ({
  supplierId: '',
  supplierCode: '',
  supplierName: '',
  productCode: '',
  productName: '',
  lotNumber: '',
  sizeSpec: '',
  receivedDate: todayStr(),
  qtyIn: 1,
  qtyOut: 0,
  unit: 'ROLL',
  moq: '',
  unitPrice: 0,
  currency: 'IDR',
  testResult: 'PENDING',
  testSummary: '',
  recommendation: null,
  testedBy: '',
  testedDate: '',
  testReportUrl: '',
  notes: '',
});

export const SampleMonitoringTab: React.FC = () => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || ['RND', 'PURCHASING', 'PRODUKSI_QC'].includes(userDivision || '');
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'RND');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeRec, setActiveRec] = useState<SampleMonitoringRecord | null>(null);
  const [draft, setDraft] = useState<SampleMonitoringPayload>(emptyMonDraft);
  const [deleteTarget, setDeleteTarget] = useState<SampleMonitoringRecord | null>(null);

  // Modal: Catat Qty Keluar (usage-out)
  const [usageTarget, setUsageTarget] = useState<SampleMonitoringRecord | null>(null);
  const [usageForm, setUsageForm] = useState({
    qtyOut: 1,
    usageDate: todayStr(),
    purpose: 'Uji Laboratorium (Adhesion / Tensile)',
    takenBy: authUser?.name || '',
    notes: '',
  });

  // Modal: Input Hasil Uji Lab (test-result)
  const [testTarget, setTestTarget] = useState<SampleMonitoringRecord | null>(null);
  const [testForm, setTestForm] = useState({
    testResult: 'PASS' as SampleTestResult,
    recommendation: 'APPROVE_FOR_PRODUCTION' as SampleRecommendation | '',
    testedBy: authUser?.name || '',
    testedDate: todayStr(),
    testSummary: '',
    testReportUrl: '',
    thickness: '',
    adhesiveStrength: '',
    tensile: '',
    elongation: '',
    tempResistance: '',
    visualCheck: 'OK / Bersih',
    notes: '',
  });
  const [uploadingReport, setUploadingReport] = useState(false);

  const { data: res, isLoading } = useQuery({
    queryKey: ['rndSampleMonitorings', page, search, resultFilter],
    queryFn: () =>
      listSampleMonitoringsApi({
        page,
        limit: 20,
        search: search.trim() || undefined,
        testResult: resultFilter,
      }),
  });
  const rows = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total ?? rows.length;

  const { data: suppliers = [] } = useQuery({
    queryKey: ['purchasingSuppliersDropdown'],
    queryFn: listAllSuppliersDropdownApi,
    enabled: formOpen,
    staleTime: 5 * 60_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['rndSampleMonitorings'] });
    queryClient.invalidateQueries({ queryKey: ['rndSampleProcurements'] });
    queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!draft.productCode.trim() || !draft.productName.trim()) {
        throw new Error('Kode Produk dan Nama Produk wajib diisi');
      }
      const payload: SampleMonitoringPayload = {
        ...draft,
        supplierId: draft.supplierId || null,
        supplierCode: draft.supplierCode?.trim() || null,
        supplierName: draft.supplierName?.trim() || null,
        productCode: draft.productCode.trim(),
        productName: draft.productName.trim(),
        qtyIn: Number(draft.qtyIn) || 0,
        qtyOut: Number(draft.qtyOut) || 0,
        unitPrice: Number(draft.unitPrice) || 0,
        testedDate: draft.testedDate || null,
        testReportUrl: draft.testReportUrl || null,
      };
      if (editingId) return updateSampleMonitoringApi(editingId, payload);
      return createSampleMonitoringApi(payload);
    },
    onSuccess: (saved) => {
      toast.success(
        editingId
          ? `Monitoring ${saved.monitoringNumber} diperbarui`
          : `Monitoring sampel ${saved.monitoringNumber} berhasil dicatat`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setActiveRec(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menyimpan pemantauan sampel')),
  });

  const usageMut = useMutation({
    mutationFn: () => {
      if (!usageTarget) throw new Error('Sampel belum dipilih');
      return recordSampleUsageOutApi(usageTarget.id, {
        qtyOut: Number(usageForm.qtyOut),
        usageDate: usageForm.usageDate,
        purpose: usageForm.purpose.trim(),
        takenBy: usageForm.takenBy.trim() || null,
        notes: usageForm.notes.trim() || null,
      });
    },
    onSuccess: (updated) => {
      toast.success(`Qty keluar dicatat! Sisa sampel ${updated.monitoringNumber}: ${updated.qtyRemaining} ${updated.unit}`);
      invalidate();
      setUsageTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal mencatat qty keluar')),
  });

  const testMut = useMutation({
    mutationFn: () => {
      if (!testTarget) throw new Error('Sampel belum dipilih');
      return recordSampleTestResultApi(testTarget.id, {
        testResult: testForm.testResult,
        recommendation: (testForm.recommendation || null) as SampleRecommendation | null,
        testedBy: testForm.testedBy.trim() || null,
        testedDate: testForm.testedDate,
        testSummary: testForm.testSummary.trim() || null,
        testReportUrl: testForm.testReportUrl || null,
        testParameters: {
          thickness: testForm.thickness || undefined,
          adhesive_strength: testForm.adhesiveStrength || undefined,
          tensile: testForm.tensile || undefined,
          elongation: testForm.elongation || undefined,
          temp_resistance: testForm.tempResistance || undefined,
          visual_check: testForm.visualCheck || undefined,
        },
        notes: testForm.notes.trim() || null,
      });
    },
    onSuccess: (updated) => {
      toast.success(`Hasil uji ${updated.monitoringNumber} disimpan → ${updated.testResult}`);
      invalidate();
      setTestTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menyimpan hasil uji')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSampleMonitoringApi(id),
    onSuccess: () => {
      toast.success('Data pemantauan sampel berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err)),
  });

  const handleUploadReport = async (file: File | null) => {
    if (!file) return;
    setUploadingReport(true);
    try {
      const up = await uploadRndDocumentApi('lab_test_report', file);
      setTestForm((p) => ({ ...p, testReportUrl: up.fileUrl }));
      toast.success(`Laporan uji "${up.fileName}" berhasil diunggah`);
    } catch (err) {
      toast.error(extractRndErrorMessage(err, 'Gagal mengunggah laporan uji'));
    } finally {
      setUploadingReport(false);
    }
  };

  const openModal = (r: SampleMonitoringRecord | null, readOnly: boolean) => {
    setActiveRec(r);
    setViewOnly(readOnly);
    if (!r) {
      setEditingId(null);
      setDraft(emptyMonDraft());
    } else {
      setEditingId(r.id);
      setDraft({
        sampleProcurementId: r.sampleProcurementId || null,
        productDevelopmentId: r.productDevelopmentId || null,
        supplierId: r.supplierId || '',
        supplierCode: r.supplierCode || '',
        supplierName: r.supplierName || '',
        itemId: r.itemId || null,
        productCode: r.productCode,
        productName: r.productName,
        lotNumber: r.lotNumber || '',
        sizeSpec: r.sizeSpec || '',
        receivedDate: r.receivedDate || todayStr(),
        qtyIn: r.qtyIn,
        qtyOut: r.qtyOut,
        unit: r.unit || 'ROLL',
        moq: r.moq || '',
        unitPrice: r.unitPrice,
        currency: r.currency || 'IDR',
        testResult: (r.testResult as SampleTestResult) || 'PENDING',
        testSummary: r.testSummary || '',
        recommendation: (r.recommendation as SampleRecommendation) || null,
        testedBy: r.testedBy || '',
        testedDate: r.testedDate || '',
        testReportUrl: r.testReportUrl || '',
        notes: r.notes || '',
      });
    }
    setFormOpen(true);
  };

  const openTestModal = (r: SampleMonitoringRecord) => {
    const tp = r.testParameters || {};
    setTestTarget(r);
    setTestForm({
      testResult: (r.testResult === 'PENDING' ? 'PASS' : r.testResult) as SampleTestResult,
      recommendation: ((r.recommendation as SampleRecommendation) || 'APPROVE_FOR_PRODUCTION'),
      testedBy: r.testedBy || authUser?.name || '',
      testedDate: r.testedDate || todayStr(),
      testSummary: r.testSummary || '',
      testReportUrl: r.testReportUrl || '',
      thickness: tp.thickness || '',
      adhesiveStrength: tp.adhesiveStrength || tp.adhesive_strength || '',
      tensile: tp.tensile || '',
      elongation: tp.elongation || '',
      tempResistance: tp.tempResistance || tp.temp_resistance || '',
      visualCheck: tp.visualCheck || tp.visual_check || 'OK / Bersih',
      notes: r.notes || '',
    });
  };

  // Exact columns mandated by Modul 3.4 in Modul-Modul Portal.pdf
  const excelColumns: ExcelColumn<SampleMonitoringRecord>[] = [
    { key: 'monitoringNumber', header: 'No. Monitoring', mono: true, getValue: (r) => r.monitoringNumber },
    { key: 'supplierCode', header: 'Kode Supplier', mono: true, getValue: (r) => r.supplierCode || '-' },
    { key: 'supplierName', header: 'Nama Supplier', minWidth: 'min-w-[160px]', getValue: (r) => r.supplierName || '-' },
    { key: 'productCode', header: 'Kode Produk', mono: true, getValue: (r) => r.productCode },
    { key: 'productName', header: 'Nama Produk', minWidth: 'min-w-[180px]', getValue: (r) => r.productName },
    { key: 'lotNumber', header: 'No. LOT', mono: true, getValue: (r) => r.lotNumber || '-' },
    { key: 'receivedDate', header: 'Tgl Datang', mono: true, getValue: (r) => r.receivedDate },
    { key: 'qtyIn', header: 'Qty Datang', align: 'right', mono: true, getValue: (r) => `${r.qtyIn} ${r.unit}` },
    { key: 'qtyOut', header: 'Qty Keluar', align: 'right', mono: true, getValue: (r) => `${r.qtyOut} ${r.unit}` },
    { key: 'qtyRemaining', header: 'Sisa', align: 'right', mono: true, getValue: (r) => `${r.qtyRemaining} ${r.unit}` },
    { key: 'moq', header: 'MOQ', getValue: (r) => r.moq || '-' },
    { key: 'unitPrice', header: 'Harga', align: 'right', mono: true, getValue: (r) => fmtMoney(r.unitPrice, r.currency) },
    { key: 'testResult', header: 'Hasil Uji', align: 'center', getValue: (r) => r.testResult },
    { key: 'recommendation', header: 'Rekomendasi', getValue: (r) => r.recommendation || '-' },
    { key: 'testedBy', header: 'User Penguji', getValue: (r) => r.testedBy || '-' },
    { key: 'testedDate', header: 'Tgl Uji', mono: true, getValue: (r) => r.testedDate || '-' },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-950 flex items-center gap-2">
        <FlaskConical className="w-4 h-4 text-purple-700 shrink-0" />
        <span>
          <strong>3.4 Pemantauan Sampel (Histori Pengujian Sampel Supplier):</strong> Mencatat lengkap <strong>Kode Supplier</strong>, <strong>Kode Produk</strong>, <strong>Qty Datang &amp; Qty Keluar</strong> (beserta log pemakaian &amp; sisa otomatis), <strong>MOQ</strong>, <strong>Harga</strong>, <strong>Hasil Uji Lab</strong>, dan <strong>User Penguji</strong>.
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
              placeholder="Cari kode supplier, kode produk, LOT, penguji..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={resultFilter} onChange={(e) => { setResultFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Hasil Uji</option>
            <option value="PENDING">PENDING (Menunggu Uji)</option>
            <option value="TESTING">TESTING (Sedang Diuji)</option>
            <option value="PASS">PASS (Lulus)</option>
            <option value="CONDITIONAL_PASS">CONDITIONAL_PASS</option>
            <option value="FAIL">FAIL (Gagal)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('rnd-pemantauan-sampel-3.4', excelColumns, rows)}
            exportDisabled={rows.length === 0}
          />
          <button
            type="button"
            onClick={() =>
              exportSampleMonitoringsApi('xlsx', {
                search: search.trim() || undefined,
                testResult: resultFilter,
              }).catch((e) => toast.error(extractRndErrorMessage(e)))
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel (.xlsx)</span>
          </button>
          {canMutate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Sampel Supplier (3.4)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Histori Pemantauan & Pengujian Sampel Supplier (3.4) — Tabel Excel"
          columns={excelColumns}
          rows={rows}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada data pemantauan sampel supplier."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'sampel',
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
                  <th className="p-3 border-r border-slate-200">No. Monitoring &amp; Supplier</th>
                  <th className="p-3 border-r border-slate-200">Kode &amp; Nama Produk</th>
                  <th className="p-3 border-r border-slate-200 text-right">Qty (In / Out / Sisa)</th>
                  <th className="p-3 border-r border-slate-200 text-right">MOQ &amp; Harga</th>
                  <th className="p-3 border-r border-slate-200 text-center">Hasil Uji &amp; Penguji</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat histori sampel...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada histori pemantauan sampel supplier.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-purple-700">{r.monitoringNumber}</div>
                        <div className="font-semibold text-slate-900">
                          {r.supplierCode ? `[${r.supplierCode}] ` : ''}{r.supplierName || '-'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Tgl Datang: {r.receivedDate} {r.procurementRequestNumber ? `• Ref: ${r.procurementRequestNumber}` : ''}
                        </div>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-slate-800">{r.productCode}</div>
                        <div className="font-semibold text-slate-900">{r.productName}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          LOT: {r.lotNumber || '-'} {r.sizeSpec ? `• ${r.sizeSpec}` : ''}
                        </div>
                      </td>
                      <td className="p-3 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="text-slate-600">In: <strong>{r.qtyIn}</strong> | Out: <strong className="text-rose-600">{r.qtyOut}</strong></div>
                        <div className="font-black text-emerald-700">Sisa: {r.qtyRemaining} {r.unit}</div>
                      </td>
                      <td className="p-3 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-slate-900">{fmtMoney(r.unitPrice, r.currency)}</div>
                        <div className="text-[10px] text-slate-500">MOQ: {r.moq || '-'}</div>
                      </td>
                      <td className="p-3 border-r border-slate-200 text-center space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${resultBadge(r.testResult)}`}>
                          {r.testResult}
                        </span>
                        <div className="text-[10px] text-slate-600">Penguji: <strong>{r.testedBy || '-'}</strong></div>
                        {r.recommendation && (
                          <div className="text-[10px] font-bold text-indigo-700">{r.recommendation}</div>
                        )}
                        {canMutate && (
                          <div className="flex justify-center gap-1 pt-0.5">
                            {r.qtyRemaining > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUsageTarget(r);
                                  setUsageForm({
                                    qtyOut: Math.min(1, r.qtyRemaining),
                                    usageDate: todayStr(),
                                    purpose: 'Uji Laboratorium (Adhesion / Tensile)',
                                    takenBy: authUser?.name || '',
                                    notes: '',
                                  });
                                }}
                                className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <ArrowUpRight className="w-2.5 h-2.5" /> Qty Keluar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openTestModal(r)}
                              className="px-2 py-0.5 rounded bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Hasil Uji Lab
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openModal(r, true)} title="Lihat Detail & Riwayat" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => printSampleMonitoringApi(r.id).catch((e) => toast.error(extractRndErrorMessage(e)))} title="Cetak Laporan Uji Sampel (3.4)" className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer">
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canMutate && (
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
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} sampel)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 1: Create / Edit / Detail Monitoring Sampel (RM-RND-304) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }}
        toolbarTitle={
          viewOnly
            ? `DETAIL PEMANTAUAN SAMPEL — ${activeRec?.monitoringNumber || ''} (3.4)`
            : editingId
            ? `EDIT PEMANTAUAN SAMPEL — ${activeRec?.monitoringNumber || ''} (3.4)`
            : 'CATAT PEMANTAUAN SAMPEL SUPPLIER BARU (3.4)'
        }
        onPrint={
          activeRec
            ? () => printSampleMonitoringApi(activeRec.id).catch((e) => toast.error(extractRndErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[920px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); if (!viewOnly) saveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="PEMANTAUAN & HISTORI PENGUJIAN SAMPEL SUPPLIER (MODUL 3.4)"
            subtitle={`${activeRec?.monitoringNumber || 'AUTO NO. MONITORING'} • HASIL UJI: ${activeRec?.testResult || draft.testResult}`}
          />

          <div className="border border-black text-xs divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">SUPPLIER</div>
              <div className="col-span-5 border-r border-black p-1">
                <select
                  disabled={viewOnly}
                  value={draft.supplierId || ''}
                  onChange={(e) => {
                    const sid = e.target.value;
                    const sup = suppliers.find((x) => x.id === sid);
                    setDraft((p) => ({
                      ...p,
                      supplierId: sid,
                      supplierCode: sup?.supplierCode || p.supplierCode,
                      supplierName: sup?.name || p.supplierName,
                    }));
                  }}
                  className="w-full px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  <option value="">-- Pilih Master Supplier (Opsional) --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>[{s.supplierCode}] {s.name}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KODE / NAMA SUP</div>
              <div className="col-span-3 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Kode" value={draft.supplierCode || ''} onChange={(e) => setDraft({ ...draft, supplierCode: e.target.value })} className="w-1/3 px-1 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Nama Supplier" value={draft.supplierName || ''} onChange={(e) => setDraft({ ...draft, supplierName: e.target.value })} className="w-2/3 px-1 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KODE PRODUK *</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="text" required disabled={viewOnly} placeholder="Kode Produk / Part#" value={draft.productCode} onChange={(e) => setDraft({ ...draft, productCode: e.target.value })} className="w-full px-1.5 py-1 font-mono font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NAMA PRODUK *</div>
              <div className="col-span-5 p-1">
                <input type="text" required disabled={viewOnly} placeholder="Nama produk sampel" value={draft.productName} onChange={(e) => setDraft({ ...draft, productName: e.target.value })} className="w-full px-1.5 py-1 font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TGL DATANG *</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="date" required disabled={viewOnly} value={draft.receivedDate} onChange={(e) => setDraft({ ...draft, receivedDate: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">LOT &amp; UKURAN</div>
              <div className="col-span-5 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="No. LOT" value={draft.lotNumber || ''} onChange={(e) => setDraft({ ...draft, lotNumber: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Ukuran (Size)" value={draft.sizeSpec || ''} onChange={(e) => setDraft({ ...draft, sizeSpec: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">QTY IN / OUT / UNIT</div>
              <div className="col-span-5 border-r border-black p-1 flex gap-1">
                <input type="number" step="any" min={0} required disabled={viewOnly} title="Qty Datang" value={draft.qtyIn} onChange={(e) => setDraft({ ...draft, qtyIn: Number(e.target.value) || 0 })} className="w-1/3 px-1.5 py-1 font-mono text-right font-bold border border-slate-300 disabled:bg-slate-100" />
                <input type="number" step="any" min={0} disabled={viewOnly} title="Qty Keluar" value={draft.qtyOut ?? 0} onChange={(e) => setDraft({ ...draft, qtyOut: Number(e.target.value) || 0 })} className="w-1/3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} className="w-1/3 px-1.5 py-1 text-center border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">MOQ &amp; HARGA</div>
              <div className="col-span-3 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="MOQ" value={draft.moq || ''} onChange={(e) => setDraft({ ...draft, moq: e.target.value })} className="w-1/2 px-1 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="number" step="any" min={0} disabled={viewOnly} placeholder="Harga" value={draft.unitPrice ?? 0} onChange={(e) => setDraft({ ...draft, unitPrice: Number(e.target.value) || 0 })} className="w-1/2 px-1 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN</div>
              <div className="col-span-10 p-1">
                <input type="text" disabled={viewOnly} value={draft.notes || ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {/* Usage Logs & Lab Test Details when viewing existing record */}
          {activeRec && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-300 rounded p-2.5 bg-slate-50/70 space-y-1.5">
                <div className="font-extrabold text-slate-800 uppercase text-[11px]">
                  Log Mutasi Qty Keluar ({activeRec.usageLogs.length} transaksi)
                </div>
                {activeRec.usageLogs.length === 0 ? (
                  <div className="text-slate-400 italic">Belum ada pengambilan sampel keluar.</div>
                ) : (
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {activeRec.usageLogs.map((u, idx) => (
                      <div key={idx} className="p-1.5 bg-white border border-slate-200 rounded text-[11px]">
                        <div className="flex justify-between font-mono font-bold">
                          <span>{u.usageDate}</span>
                          <span className="text-rose-600">-{u.qtyOut} {activeRec.unit}</span>
                        </div>
                        <div className="text-slate-700">{u.purpose} {u.takenBy ? `(${u.takenBy})` : ''}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-purple-200 rounded p-2.5 bg-purple-50/50 space-y-1.5">
                <div className="font-extrabold text-purple-900 uppercase text-[11px]">
                  Hasil Uji Lab — {activeRec.testResult} ({activeRec.testedBy || 'Belum diuji'})
                </div>
                <div className="text-[11px] text-slate-700 space-y-0.5">
                  <div><strong>Rekomendasi:</strong> {activeRec.recommendation || '-'}</div>
                  <div><strong>Ringkasan:</strong> {activeRec.testSummary || '-'}</div>
                  {Object.keys(activeRec.testParameters || {}).length > 0 && (
                    <div className="pt-1 grid grid-cols-2 gap-1 font-mono text-[10px]">
                      {Object.entries(activeRec.testParameters).map(([k, v]) => (
                        <div key={k}><strong>{k}:</strong> {String(v)}</div>
                      ))}
                    </div>
                  )}
                  {activeRec.testReportUrl && (
                    <a href={resolveRndFileUrl(activeRec.testReportUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-700 font-bold hover:underline pt-1">
                      Buka Laporan Uji Lab <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          <PaperFormFooter formCode="RM-RND-304" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); setActiveRec(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <button type="submit" disabled={saveMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Perubahan' : 'Simpan Pemantauan Sampel'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 2: Catat Qty Keluar (RM-RND-304U) */}
      <PaperFormModal
        open={Boolean(usageTarget)}
        onClose={() => setUsageTarget(null)}
        toolbarTitle={`CATAT QTY KELUAR SAMPEL — ${usageTarget?.monitoringNumber || ''}`}
        maxWidthClass="max-w-[560px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); usageMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="MUTASI QTY KELUAR SAMPEL SUPPLIER"
            subtitle={`${usageTarget?.productCode || ''} — ${usageTarget?.productName || ''} • Sisa: ${usageTarget?.qtyRemaining ?? 0} ${usageTarget?.unit || ''}`}
          />

          <div className="border border-black text-xs divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">QTY KELUAR *</div>
              <div className="col-span-8 p-1">
                <input type="number" required min={0.01} max={usageTarget?.qtyRemaining ?? undefined} step="any" value={usageForm.qtyOut} onChange={(e) => setUsageForm({ ...usageForm, qtyOut: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono text-right font-bold border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TANGGAL KELUAR *</div>
              <div className="col-span-8 p-1">
                <input type="date" required value={usageForm.usageDate} onChange={(e) => setUsageForm({ ...usageForm, usageDate: e.target.value })} className="w-full px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TUJUAN PEMAKAIAN *</div>
              <div className="col-span-8 p-1">
                <input type="text" required value={usageForm.purpose} onChange={(e) => setUsageForm({ ...usageForm, purpose: e.target.value })} placeholder="Uji Adhesion, Trial Slitting, Kirim Customer..." className="w-full px-2 py-1 border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DIAMBIL OLEH</div>
              <div className="col-span-8 p-1">
                <input type="text" value={usageForm.takenBy} onChange={(e) => setUsageForm({ ...usageForm, takenBy: e.target.value })} className="w-full px-2 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-RND-304U" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUsageTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={usageMut.isPending} className="px-5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {usageMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
              <span>Catat Qty Keluar</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Modal 3: Finalisasi Hasil Uji Lab (RM-RND-304T) */}
      <PaperFormModal
        open={Boolean(testTarget)}
        onClose={() => setTestTarget(null)}
        toolbarTitle={`HASIL UJI LAB SAMPEL — ${testTarget?.monitoringNumber || ''}`}
        maxWidthClass="max-w-[780px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); testMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="INPUT & FINALISASI HASIL UJI LAB SAMPEL SUPPLIER"
            subtitle={`${testTarget?.monitoringNumber || ''} • ${testTarget?.productCode || ''} (${testTarget?.productName || ''})`}
          />

          <div className="border border-black text-xs divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">HASIL UJI *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select value={testForm.testResult} onChange={(e) => setTestForm({ ...testForm, testResult: e.target.value as SampleTestResult })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold">
                  <option value="TESTING">TESTING (Sedang Diuji)</option>
                  <option value="PASS">PASS (Lulus Spesifikasi)</option>
                  <option value="CONDITIONAL_PASS">CONDITIONAL_PASS (Lulus Bersyarat)</option>
                  <option value="FAIL">FAIL (Tidak Lulus)</option>
                  <option value="PENDING">PENDING</option>
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">REKOMENDASI</div>
              <div className="col-span-3 p-1">
                <select value={testForm.recommendation} onChange={(e) => setTestForm({ ...testForm, recommendation: e.target.value as any })} className="w-full px-1 py-1 border border-slate-300 bg-white font-semibold">
                  <option value="">-- Pilih --</option>
                  <option value="APPROVE_FOR_PRODUCTION">Approve Produksi</option>
                  <option value="RETEST">Uji Ulang (Retest)</option>
                  <option value="FIND_ALTERNATIVE_VENDOR">Cari Vendor Lain</option>
                  <option value="REJECT">Reject</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">USER PENGUJI &amp; TGL</div>
              <div className="col-span-9 p-1 flex gap-1.5">
                <input type="text" placeholder="Nama User Penguji" value={testForm.testedBy} onChange={(e) => setTestForm({ ...testForm, testedBy: e.target.value })} className="w-2/3 px-2 py-1 border border-slate-300 font-semibold" />
                <input type="date" required value={testForm.testedDate} onChange={(e) => setTestForm({ ...testForm, testedDate: e.target.value })} className="w-1/3 px-2 py-1 font-mono border border-slate-300" />
              </div>
            </div>

            <div className="p-2 bg-slate-50/60">
              <div className="font-bold text-[11px] uppercase mb-1.5 text-slate-700">Parameter Uji Laboratorium</div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                <input type="text" placeholder="Thickness (mis. 50 mic)" value={testForm.thickness} onChange={(e) => setTestForm({ ...testForm, thickness: e.target.value })} className="px-2 py-1 font-mono border border-slate-300 bg-white" />
                <input type="text" placeholder="Adhesive Strength" value={testForm.adhesiveStrength} onChange={(e) => setTestForm({ ...testForm, adhesiveStrength: e.target.value })} className="px-2 py-1 font-mono border border-slate-300 bg-white" />
                <input type="text" placeholder="Tensile Strength" value={testForm.tensile} onChange={(e) => setTestForm({ ...testForm, tensile: e.target.value })} className="px-2 py-1 font-mono border border-slate-300 bg-white" />
                <input type="text" placeholder="Elongation (%)" value={testForm.elongation} onChange={(e) => setTestForm({ ...testForm, elongation: e.target.value })} className="px-2 py-1 font-mono border border-slate-300 bg-white" />
                <input type="text" placeholder="Temp Resistance" value={testForm.tempResistance} onChange={(e) => setTestForm({ ...testForm, tempResistance: e.target.value })} className="px-2 py-1 font-mono border border-slate-300 bg-white" />
                <input type="text" placeholder="Visual Check" value={testForm.visualCheck} onChange={(e) => setTestForm({ ...testForm, visualCheck: e.target.value })} className="px-2 py-1 border border-slate-300 bg-white" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">RINGKASAN HASIL UJI</div>
              <div className="col-span-9 p-1">
                <textarea rows={2} placeholder="Kesimpulan hasil uji sampel di lab..." value={testForm.testSummary} onChange={(e) => setTestForm({ ...testForm, testSummary: e.target.value })} className="w-full px-2 py-1 border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">LAPORAN LAB (PDF/IMG)</div>
              <div className="col-span-9 p-1.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-purple-600 bg-purple-50 text-purple-800 font-bold cursor-pointer">
                  {uploadingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{uploadingReport ? 'Mengunggah...' : 'Upload Laporan Lab'}</span>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={(e) => handleUploadReport(e.target.files?.[0] || null)} />
                </label>
                {testForm.testReportUrl && (
                  <a href={resolveRndFileUrl(testForm.testReportUrl)} target="_blank" rel="noreferrer" className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-1">
                    Buka Laporan <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-RND-304T" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTestTarget(null)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={testMut.isPending || uploadingReport} className="px-5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {testMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Simpan Hasil Uji Lab</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Data Pemantauan Sampel"
        message={`Yakin ingin menghapus monitoring ${deleteTarget?.monitoringNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
