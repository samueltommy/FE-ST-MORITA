import React, { useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
  ClipboardList,
  FlaskConical,
  Award,
  ArrowRight,
  FileSpreadsheet,
  CheckCircle2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductionPlansApi,
  listPlanSourceOptionsApi,
  createProductionPlanApi,
  updateProductionPlanApi,
  deleteProductionPlanApi,
  printProductionHtmlReport,
  extractProductionError,
  ProductionPlanPayload,
} from '../../services/productionService';
import { listMdmItemsApi } from '../../services/financeService';
import type { ProductionPlan, PlanSourceType, PlanSourceOption } from '../../types/productionQc';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import { appStore } from '../../store/useAppStore';
import { EXCEL_CELL, ExcelWorksheetShell } from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

const currentPeriodStr = () => {
  const now = new Date();
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${months[now.getMonth()]} ${now.getFullYear()}`;
};

const SOURCE_META: Record<
  PlanSourceType,
  {
    label: string;
    short: string;
    desc: string;
    icon: any;
    badgeClass: string;
    cardActive: string;
  }
> = {
  IO: {
    label: 'Dari Incoming Order (IO)',
    short: 'IO',
    desc: 'Tarik otomatis dari pesanan customer (Incoming Order) yang sudah dikonfirmasi',
    icon: ClipboardList,
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    cardActive: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/30',
  },
  SAMPLE_SALES: {
    label: 'Dari Sample Sales',
    short: 'SAMPLE',
    desc: 'Tarik otomatis dari permintaan sampel produk oleh tim Sales / Marketing',
    icon: FlaskConical,
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    cardActive: 'border-purple-600 bg-purple-50/70 ring-2 ring-purple-500/30',
  },
  COA: {
    label: 'Dari COA / OQC',
    short: 'COA',
    desc: 'Tarik otomatis dari referensi inspeksi Outgoing QC / Certificate of Analysis',
    icon: Award,
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    cardActive: 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/30',
  },
};

const emptyDraft = (sourceType: PlanSourceType = 'IO'): ProductionPlanPayload => ({
  planSourceType: sourceType,
  incomingOrderId: null,
  incomingOrderItemId: null,
  sampleRequestId: null,
  coaInspectionId: null,
  sourceDocNumber: '',
  itemId: '',
  targetQty: 0,
  planDate: todayStr(),
  scheduledEndDate: todayStr(),
  periodLabel: currentPeriodStr(),
  ioNumber: '',
  customerName: '',
  area: '',
  orderSize: '',
  deliverySchedule: '',
  lotNumber: '',
  rmRequirement: {
    aktual_produksi: '',
    ukuran_qty: '',
    jumbo: '',
  },
  ppicPreparedBy: 'Lidiya',
  productionReceivedBy: 'Siska',
  productionStatusLabel: 'Planned',
  notes: '',
});

export const ProductionPlansTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();

  const canWritePlan =
    isSuperAdmin ||
    isExecutive ||
    userDivision === 'WAREHOUSE_PPIC' ||
    userDivision === 'PRODUKSI' ||
    userDivision === 'PRODUKSI_QC';
  const canCreateSpk =
    isSuperAdmin ||
    isExecutive ||
    userDivision === 'PRODUKSI' ||
    userDivision === 'PRODUKSI_QC';

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | PlanSourceType>('ALL');
  const [periodFilter, setPeriodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Editor worksheet state
  const [editorMode, setEditorMode] = useState<'list' | 'create' | 'edit'>('list');
  const [selectedSourceType, setSelectedSourceType] = useState<PlanSourceType | null>(null);
  const [sourceSearch, setSourceSearch] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductionPlanPayload>(() => emptyDraft('IO'));
  const [voidTarget, setVoidTarget] = useState<ProductionPlan | null>(null);

  const { data: plansRes, isLoading } = useQuery({
    queryKey: ['productionPlansR3', page, search, sourceFilter, periodFilter, statusFilter],
    queryFn: () =>
      listProductionPlansApi({
        page,
        limit: 20,
        search: search || undefined,
        planSourceType: sourceFilter,
        periodLabel: periodFilter.trim() || undefined,
        status: statusFilter,
      }),
  });
  const plans = plansRes?.data || [];
  const totalPages = plansRes?.meta?.totalPages || plansRes?.meta?.total_pages || 1;

  const { data: mdmItems = [] } = useQuery({
    queryKey: ['mdmItemsDropdown'],
    queryFn: listMdmItemsApi,
  });

  const { data: sourceOptions = [], isLoading: isLoadingSources } = useQuery({
    queryKey: ['planSourceOptions', selectedSourceType, sourceSearch],
    queryFn: () =>
      selectedSourceType
        ? listPlanSourceOptionsApi(selectedSourceType, sourceSearch.trim() || undefined)
        : Promise.resolve([]),
    enabled: editorMode === 'create' && Boolean(selectedSourceType),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productionPlansR3'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlansReadyForSpk'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: ProductionPlanPayload) => createProductionPlanApi(payload),
    onSuccess: () => {
      toast.success('Production Plan (RM-PPIC-102 R3) berhasil dibuat');
      setEditorMode('list');
      setSelectedSourceType(null);
      setSelectedSourceId('');
      setDraft(emptyDraft('IO'));
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal membuat Production Plan');
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<ProductionPlanPayload> }) =>
      updateProductionPlanApi(id, payload),
    onSuccess: () => {
      toast.success('Production Plan berhasil diperbarui');
      setEditorMode('list');
      setEditingId(null);
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal memperbarui Production Plan');
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProductionPlanApi(id),
    onSuccess: () => {
      toast.success('Production Plan berhasil dibatalkan');
      setVoidTarget(null);
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal membatalkan Production Plan');
      toast.error(message);
    },
  });

  const handleSelectSourceType = (st: PlanSourceType) => {
    setSelectedSourceType(st);
    setSelectedSourceId('');
    setSourceSearch('');
    setDraft((prev) => ({
      ...emptyDraft(st),
      periodLabel: prev.periodLabel || currentPeriodStr(),
      planDate: prev.planDate || todayStr(),
    }));
  };

  const handleApplySourceOption = (opt: PlanSourceOption) => {
    setSelectedSourceId(opt.sourceId);
    setDraft((prev) => ({
      ...prev,
      planSourceType: opt.sourceType,
      incomingOrderId: opt.incomingOrderId || null,
      incomingOrderItemId: opt.incomingOrderItemId || null,
      sampleRequestId: opt.sampleRequestId || null,
      coaInspectionId: opt.coaInspectionId || null,
      sourceDocNumber: opt.sourceDocNumber,
      ioNumber: opt.sourceDocNumber,
      customerName: opt.customerName || prev.customerName || '',
      area: opt.area || prev.area || '',
      itemId: opt.itemId || prev.itemId || '',
      orderSize: opt.orderSize || prev.orderSize || '',
      targetQty: opt.targetQty > 0 ? opt.targetQty : prev.targetQty,
      deliverySchedule: opt.deliverySchedule || prev.deliverySchedule || '',
      lotNumber: opt.lotNumber || prev.lotNumber || '',
    }));
    toast.success(`Data dari ${opt.sourceDocNumber} berhasil ditarik`);
  };

  const startCreate = () => {
    setEditingId(null);
    setSelectedSourceType(null);
    setSelectedSourceId('');
    setSourceSearch('');
    setDraft(emptyDraft('IO'));
    setEditorMode('create');
  };

  const startEdit = (p: ProductionPlan) => {
    setEditingId(p.id);
    setSelectedSourceType(p.planSourceType || 'IO');
    setDraft({
      planSourceType: p.planSourceType || 'IO',
      incomingOrderId: p.incomingOrderId || null,
      incomingOrderItemId: p.incomingOrderItemId || null,
      sampleRequestId: p.sampleRequestId || null,
      coaInspectionId: p.coaInspectionId || null,
      sourceDocNumber: p.sourceDocNumber || p.ioNumber || '',
      itemId: p.itemId || '',
      targetQty: p.targetQty || 0,
      planDate: p.planDate || todayStr(),
      scheduledEndDate: p.scheduledEndDate || p.planDate || todayStr(),
      periodLabel: p.periodLabel || currentPeriodStr(),
      ioNumber: p.ioNumber || p.sourceDocNumber || '',
      customerName: p.customerName || '',
      area: p.area || '',
      orderSize: p.orderSize || '',
      deliverySchedule: p.deliverySchedule || '',
      lotNumber: p.lotNumber || '',
      rmRequirement: {
        aktual_produksi: p.rmRequirement?.aktual_produksi ?? '',
        ukuran_qty: p.rmRequirement?.ukuran_qty ?? '',
        jumbo: p.rmRequirement?.jumbo ?? '',
      },
      ppicPreparedBy: p.ppicPreparedBy || 'Lidiya',
      productionReceivedBy: p.productionReceivedBy || 'Siska',
      productionStatusLabel: p.productionStatusLabel || p.status || 'Planned',
      notes: p.notes || '',
    });
    setEditorMode('edit');
  };

  const handleSave = () => {
    if (!draft.itemId) return toast.error('Produk / Item Barang wajib dipilih');
    if (!draft.targetQty || Number(draft.targetQty) <= 0) {
      return toast.error('Quantity (roll) wajib lebih dari 0');
    }
    if (editorMode === 'edit' && editingId) {
      updateMutation.mutate({ id: editingId, payload: draft });
    } else {
      createMutation.mutate(draft);
    }
  };

  const handlePrintSheet = () => {
    const qs = new URLSearchParams();
    if (periodFilter.trim()) qs.set('period_label', periodFilter.trim());
    if (sourceFilter !== 'ALL') qs.set('plan_source_type', sourceFilter);
    if (statusFilter !== 'ALL') qs.set('status', statusFilter);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    printProductionHtmlReport(`/production/plans/print-sheet${suffix}`).catch((e) =>
      toast.error(e?.message || 'Gagal mencetak rekap sheet RM-PPIC-102')
    );
  };

  const handleGoToCreateSpk = (plan: ProductionPlan) => {
    try {
      sessionStorage.setItem('st_morita_spk_prefill_plan_id', plan.id);
    } catch {
      // ignore
    }
    appStore.setActiveSubFeature('production', 'spks');
  };

  const renderSourceBadge = (st: PlanSourceType) => {
    const meta = SOURCE_META[st] || SOURCE_META.IO;
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${meta.badgeClass}`}
      >
        {meta.short}
      </span>
    );
  };

  const renderStatusBadge = (status: string, label?: string | null) => {
    const s = (status || 'PLANNED').toUpperCase();
    const display = label || s;
    if (s === 'COMPLETED') {
      return <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">{display}</span>;
    }
    if (s === 'SPK_ISSUED' || s === 'IN_PROGRESS') {
      return <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold">{display}</span>;
    }
    return <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">{display}</span>;
  };

  // ── WORKSHEET EDITOR (CREATE / EDIT) ────────────────────────
  if (canWritePlan && editorMode !== 'list') {
    const isNew = editorMode === 'create';
    return (
      <ExcelWorksheetShell
        onBack={() => setEditorMode('list')}
        docTitle={isNew ? 'PRODUCTION PLAN BARU' : `EDIT PLAN — ${draft.sourceDocNumber || ''}`}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
            RM-PPIC-102 • Sheet R3
          </span>
        }
        formCode="RM-PPIC-102 (Rev.3 / R3) — PRODUCTION PLAN"
        sheetTitle={isNew ? 'Buat Production Plan Baru' : 'Edit Production Plan'}
        modeHint="Format Resmi Excel RM-PPIC-102 Sheet R3"
        actions={
          <>
            <button
              type="button"
              onClick={() => setEditorMode('list')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={
                (isNew && !selectedSourceType) ||
                createMutation.isPending ||
                updateMutation.isPending
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {createMutation.isPending || updateMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Simpan Production Plan</span>
            </button>
          </>
        }
      >
        {/* STEP 1: 3 Pilihan Sumber Wajib */}
        <div className="mb-4 space-y-3">
          <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
            1. Pilih Sumber Production Plan {isNew ? '(Wajib pilih salah satu)' : ''}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['IO', 'SAMPLE_SALES', 'COA'] as PlanSourceType[]).map((st) => {
              const meta = SOURCE_META[st];
              const Icon = meta.icon;
              const active = selectedSourceType === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => isNew && handleSelectSourceType(st)}
                  disabled={!isNew}
                  className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:cursor-default ${
                    active ? meta.cardActive : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-slate-700" />
                      <span className="text-sm font-extrabold text-slate-900">{meta.label}</span>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">{meta.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 2: Pilih Dokumen Referensi Auto-Fill (Saat Create & sumber sudah dipilih) */}
        {isNew && selectedSourceType && (
          <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-blue-900">
                2. Tarik Data Otomatis dari {SOURCE_META[selectedSourceType].label}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari nomor dokumen / customer..."
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedSourceId}
                onChange={(e) => {
                  const found = sourceOptions.find((o) => o.sourceId === e.target.value);
                  if (found) handleApplySourceOption(found);
                  else setSelectedSourceId('');
                }}
                className="flex-1 min-w-[260px] px-3 py-2 rounded-lg border border-blue-300 bg-white text-xs font-semibold text-slate-800"
              >
                <option value="">
                  {isLoadingSources
                    ? 'Memuat daftar dokumen referensi...'
                    : sourceOptions.length === 0
                    ? '-- Tidak ada dokumen referensi tersedia (bisa isi manual di bawah) --'
                    : `-- Pilih Dokumen Referensi (${sourceOptions.length} tersedia) --`}
                </option>
                {sourceOptions.map((opt) => (
                  <option key={opt.sourceId} value={opt.sourceId}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* STEP 3: Form Worksheet Exact RM-PPIC-102 Sheet R3 */}
        {(selectedSourceType || !isNew) && (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Periode Plan</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Mis. Desember 2026"
                        value={draft.periodLabel || ''}
                        onChange={(e) => setDraft({ ...draft, periodLabel: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>No IO / Ref Dokumen</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="No. IO / Sample / COA..."
                        value={draft.sourceDocNumber || draft.ioNumber || ''}
                        onChange={(e) =>
                          setDraft({ ...draft, sourceDocNumber: e.target.value, ioNumber: e.target.value })
                        }
                        className={`${EXCEL_CELL.input} font-mono`}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Customer</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Nama Customer..."
                        value={draft.customerName || ''}
                        onChange={(e) => setDraft({ ...draft, customerName: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                    <td className={EXCEL_CELL.label}>Area</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Jakarta / Cikarang / Ekspedisi..."
                        value={draft.area || ''}
                        onChange={(e) => setDraft({ ...draft, area: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Order — Barang (MDM) *</td>
                    <td className={EXCEL_CELL.value}>
                      <select
                        value={draft.itemId}
                        onChange={(e) => setDraft({ ...draft, itemId: e.target.value })}
                        className={EXCEL_CELL.input}
                      >
                        <option value="">-- Pilih Produk / Barang --</option>
                        {mdmItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.code ? `[${it.code}] ` : ''}
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={EXCEL_CELL.label}>Order — Ukuran</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Mis. 48mm x 50m"
                        value={draft.orderSize || ''}
                        onChange={(e) => setDraft({ ...draft, orderSize: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Order — Quantity (roll) *</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="number"
                        min={0}
                        value={draft.targetQty}
                        onChange={(e) => setDraft({ ...draft, targetQty: Number(e.target.value) })}
                        className={`${EXCEL_CELL.input} font-mono text-right font-bold`}
                      />
                    </td>
                    <td className={EXCEL_CELL.label}>Jadwal Kirim &amp; No. Lot</td>
                    <td className={EXCEL_CELL.value}>
                      <div className="flex">
                        <input
                          type="date"
                          value={draft.deliverySchedule || ''}
                          onChange={(e) => setDraft({ ...draft, deliverySchedule: e.target.value })}
                          className={`${EXCEL_CELL.input} border-r border-slate-300`}
                        />
                        <input
                          type="text"
                          placeholder="No. Lot..."
                          value={draft.lotNumber || ''}
                          onChange={(e) => setDraft({ ...draft, lotNumber: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Tgl Plan Mulai – Selesai</td>
                    <td className={EXCEL_CELL.value}>
                      <div className="flex">
                        <input
                          type="date"
                          value={draft.planDate}
                          onChange={(e) => setDraft({ ...draft, planDate: e.target.value })}
                          className={`${EXCEL_CELL.input} border-r border-slate-300`}
                        />
                        <input
                          type="date"
                          value={draft.scheduledEndDate || ''}
                          onChange={(e) => setDraft({ ...draft, scheduledEndDate: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      </div>
                    </td>
                    <td className={EXCEL_CELL.label}>Status Produksi</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Planned / Proses / Ready..."
                        value={draft.productionStatusLabel || ''}
                        onChange={(e) => setDraft({ ...draft, productionStatusLabel: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                  </tr>
                  <tr className="bg-slate-100">
                    <td colSpan={4} className="px-3.5 py-2 border border-slate-300 text-xs font-extrabold uppercase text-slate-700">
                      Bahan Baku Dibutuhkan (Kolom L–N Excel RM-PPIC-102 R3)
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Aktual Produksi</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Aktual produksi..."
                        value={String(draft.rmRequirement?.aktual_produksi ?? '')}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            rmRequirement: { ...draft.rmRequirement, aktual_produksi: e.target.value },
                          })
                        }
                        className={EXCEL_CELL.input}
                      />
                    </td>
                    <td className={EXCEL_CELL.label}>Ukuran &amp; Quantity RM</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Mis. 1020mm x 1000m (2 roll)"
                        value={draft.rmRequirement?.ukuran_qty || ''}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            rmRequirement: { ...draft.rmRequirement, ukuran_qty: e.target.value },
                          })
                        }
                        className={EXCEL_CELL.input}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Jumbo (0.00)</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={String(draft.rmRequirement?.jumbo ?? '')}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            rmRequirement: { ...draft.rmRequirement, jumbo: e.target.value },
                          })
                        }
                        className={`${EXCEL_CELL.input} font-mono text-right`}
                      />
                    </td>
                    <td className={EXCEL_CELL.label}>Keterangan</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        placeholder="Keterangan tambahan..."
                        value={draft.notes || ''}
                        onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Dibuat Oleh (PPIC)</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        value={draft.ppicPreparedBy || ''}
                        onChange={(e) => setDraft({ ...draft, ppicPreparedBy: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                    <td className={EXCEL_CELL.label}>Diterima Oleh (Produksi)</td>
                    <td className={EXCEL_CELL.value}>
                      <input
                        type="text"
                        value={draft.productionReceivedBy || ''}
                        onChange={(e) => setDraft({ ...draft, productionReceivedBy: e.target.value })}
                        className={EXCEL_CELL.input}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </ExcelWorksheetShell>
    );
  }

  // ── LIST VIEW (EXACT RM-PPIC-102 SHEET R3 MERGED HEADER) ────
  return (
    <div className="space-y-4">
      {/* Toolbar & Quick Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari No IO / Customer / Barang / SPK..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Filter Periode (mis. Des 2026)"
              value={periodFilter}
              onChange={(e) => {
                setPeriodFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm w-44"
            />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="ALL">Semua Status</option>
              <option value="PLANNED">PLANNED</option>
              <option value="SPK_ISSUED">SPK_ISSUED</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="COMPLETED">COMPLETED</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintSheet}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Rekap Sheet (RM-PPIC-102)</span>
            </button>
            {canWritePlan && (
              <button
                type="button"
                onClick={startCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Buat Production Plan</span>
              </button>
            )}
          </div>
        </div>

        {/* Source Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 mr-1">Sumber Plan:</span>
          {(['ALL', 'IO', 'SAMPLE_SALES', 'COA'] as const).map((src) => {
            const active = sourceFilter === src;
            const label =
              src === 'ALL'
                ? 'Semua Sumber'
                : src === 'IO'
                ? 'Incoming Order (IO)'
                : src === 'SAMPLE_SALES'
                ? 'Sample Sales'
                : 'COA / OQC';
            return (
              <button
                key={src}
                type="button"
                onClick={() => {
                  setSourceFilter(src);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Exact RM-PPIC-102 Sheet R3 Table */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            <span className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
              PT. ST. MORITA INDUSTRIES — PRODUCTION PLAN (RM-PPIC-102 Sheet R3)
            </span>
          </div>
          <span className="text-xs font-semibold text-slate-600">
            Dibuat Oleh (PPIC): <strong>Lidiya</strong> • Diterima Oleh (Produksi): <strong>Siska</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#D0CECE] text-slate-900 font-extrabold uppercase text-xs text-center">
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 w-11">No</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400">Sumber</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 min-w-[130px]">No IO / Ref</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 min-w-[165px]">Customer</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 min-w-[110px]">Area</th>
                <th colSpan={4} className="px-3 py-2 border border-slate-400">Order</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 whitespace-nowrap">Jadwal Kirim</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 bg-[#DBDBDB] whitespace-nowrap">No Lot</th>
                <th colSpan={3} className="px-3 py-2 border border-slate-400 bg-[#DBDBDB]">Bahan Baku Dibutuhkan</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 bg-[#DBDBDB] min-w-[140px]">Keterangan</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 min-w-[130px]">Nomor SPK</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400">Status Produksi</th>
                <th rowSpan={2} className="px-3 py-2.5 border border-slate-400 text-right">Aksi</th>
              </tr>
              <tr className="bg-[#D0CECE] text-slate-900 font-bold text-xs text-center">
                <th className="px-2.5 py-2 border border-slate-400 whitespace-nowrap">Kode Barang</th>
                <th className="px-2.5 py-2 border border-slate-400 min-w-[180px]">Nama Barang</th>
                <th className="px-2.5 py-2 border border-slate-400 whitespace-nowrap">Ukuran</th>
                <th className="px-2.5 py-2 border border-slate-400 whitespace-nowrap">Quantity (roll)</th>
                <th className="px-2.5 py-2 border border-slate-400 bg-[#DBDBDB] whitespace-nowrap">Aktual produksi</th>
                <th className="px-2.5 py-2 border border-slate-400 bg-[#DBDBDB] min-w-[150px]">Ukuran &amp; Quantity</th>
                <th className="px-2.5 py-2 border border-slate-400 bg-[#DBDBDB] whitespace-nowrap">Jumbo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                <tr>
                  <td colSpan={18} className="py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Production Plan...
                  </td>
                </tr>
              ) : plans.length === 0 ? (
                <tr>
                  <td colSpan={18} className="py-10 text-center text-slate-500">
                    Belum ada Production Plan pada filter ini.
                  </td>
                </tr>
              ) : (
                plans.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="px-3 py-3 border border-slate-200 text-center font-mono text-slate-600">
                      {(page - 1) * 20 + idx + 1}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-center whitespace-nowrap">
                      {renderSourceBadge(p.planSourceType)}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 font-mono font-bold text-slate-900 whitespace-nowrap">
                      <div>{p.sourceDocNumber || p.ioNumber || p.planNumber || '-'}</div>
                      {p.periodLabel && <div className="text-xs font-normal text-slate-500">{p.periodLabel}</div>}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 font-semibold text-slate-900">
                      {p.customerName || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-slate-700">
                      {p.area || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 font-mono text-slate-800 whitespace-nowrap">
                      {p.itemCode || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-slate-900 font-medium">
                      {p.itemName || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 whitespace-nowrap text-slate-800">
                      {p.orderSize || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {Number(p.targetQty || 0).toLocaleString('id-ID')} roll
                    </td>
                    <td className="px-3 py-3 border border-slate-200 whitespace-nowrap text-center font-mono text-slate-800">
                      {p.deliverySchedule || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 font-mono text-slate-800 whitespace-nowrap">
                      {p.lotNumber || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-right font-mono text-slate-800">
                      {p.rmRequirement?.aktual_produksi || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-slate-800">
                      {p.rmRequirement?.ukuran_qty || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-right font-mono font-semibold text-slate-900">
                      {p.rmRequirement?.jumbo !== undefined && p.rmRequirement?.jumbo !== ''
                        ? Number(p.rmRequirement.jumbo).toFixed(2)
                        : '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-slate-700 max-w-[180px] truncate" title={p.notes || ''}>
                      {p.notes || '-'}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 font-mono font-bold whitespace-nowrap">
                      {p.spkIssued && p.spkNumber ? (
                        <span className="text-emerald-700">{p.spkNumber}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-center whitespace-nowrap">
                      {renderStatusBadge(p.status, p.productionStatusLabel)}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canCreateSpk && !p.spkIssued && (
                          <button
                            type="button"
                            onClick={() => handleGoToCreateSpk(p)}
                            title="Terbitkan SPK di Modul SPK"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <span>Buat SPK</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            printProductionHtmlReport(`/production/plans/${p.id}/print-plan`).catch((e) =>
                              toast.error(e?.message || 'Gagal mencetak Production Plan')
                            )
                          }
                          title="Cetak Plan (RM-PPIC-102)"
                          className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {canWritePlan && (
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            title="Edit Plan"
                            className="p-2 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canWritePlan && !p.spkIssued && (
                          <button
                            type="button"
                            onClick={() => setVoidTarget(p)}
                            title="Batalkan Plan"
                            className="p-2 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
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
              className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(voidTarget)}
        title="Batalkan Production Plan?"
        message={`Anda yakin ingin membatalkan Production Plan ${voidTarget?.sourceDocNumber || voidTarget?.planNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => voidTarget && deleteMutation.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
