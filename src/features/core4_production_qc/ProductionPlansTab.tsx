import React, { useState, useMemo } from 'react';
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
  Eye,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductionPlansApi,
  getProductionPlanDetailApi,
  listPlanSourceOptionsApi,
  createProductionPlanApi,
  updateProductionPlanApi,
  deleteProductionPlanApi,
  printProductionHtmlReport,
  extractProductionError,
  createEmptyPlanLineItem,
  ProductionPlanPayload,
} from '../../services/productionService';
import { listMdmItemsApi } from '../../services/financeService';
import type {
  ProductionPlan,
  PlanLineItem,
  PlanSourceType,
  PlanSourceOption,
} from '../../types/productionQc';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import { appStore } from '../../store/useAppStore';
import { ExcelWorksheetShell } from '../../components/shared/ExcelDataKit';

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
    desc: 'Tarik otomatis dari satu atau beberapa pesanan customer (Incoming Order)',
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
  planNumber: '',
  planSourceType: sourceType,
  periodLabel: currentPeriodStr(),
  ppicPreparedBy: 'Lidiya',
  productionReceivedBy: 'Siska',
  items: [createEmptyPlanLineItem(1, sourceType)],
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
  const [editorMode, setEditorMode] = useState<'list' | 'create' | 'edit' | 'view'>('list');
  const [selectedSourceType, setSelectedSourceType] = useState<PlanSourceType | null>(null);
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

  const activeSourceForQuery = selectedSourceType || draft.planSourceType;
  const { data: sourceOptions = [] } = useQuery({
    queryKey: ['planSourceOptions', activeSourceForQuery],
    queryFn: () =>
      activeSourceForQuery ? listPlanSourceOptionsApi(activeSourceForQuery) : Promise.resolve([]),
    enabled: editorMode !== 'list' && Boolean(activeSourceForQuery),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productionPlansR3'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlansReadyForSpk'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: ProductionPlanPayload) => createProductionPlanApi(payload),
    onSuccess: () => {
      toast.success('Production Plan (RM-PPIC-102 R3) berhasil disimpan');
      setEditorMode('list');
      setSelectedSourceType(null);
      setDraft(emptyDraft('IO'));
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal menyimpan Production Plan');
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ProductionPlanPayload }) =>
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
    setDraft((prev) => ({
      ...emptyDraft(st),
      periodLabel: prev.periodLabel || currentPeriodStr(),
      planNumber: prev.planNumber || '',
    }));
  };

  const startCreate = () => {
    setEditingId(null);
    setSelectedSourceType(null);
    setDraft(emptyDraft('IO'));
    setEditorMode('create');
  };

  const openPlanRecord = async (p: ProductionPlan, nextMode: 'edit' | 'view') => {
    let target = p;
    try {
      target = await getProductionPlanDetailApi(p.id);
    } catch {
      // fallback to list item
    }
    setEditingId(target.id);
    setSelectedSourceType(target.planSourceType || 'IO');
    setDraft({
      planNumber: target.planNumber || '',
      planSourceType: target.planSourceType || 'IO',
      periodLabel: target.periodLabel || currentPeriodStr(),
      ppicPreparedBy: target.ppicPreparedBy || 'Lidiya',
      productionReceivedBy: target.productionReceivedBy || 'Siska',
      items:
        target.items && target.items.length > 0
          ? target.items.map((it, i) => ({ ...it, no: i + 1 }))
          : [createEmptyPlanLineItem(1, target.planSourceType || 'IO')],
      notes: target.notes || '',
    });
    setEditorMode(nextMode);
  };

  const updateRow = (idx: number, patch: Partial<PlanLineItem>) => {
    setDraft((prev) => {
      const next = [...prev.items];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, items: next };
    });
  };

  const updateRowRm = (
    idx: number,
    patch: Partial<NonNullable<PlanLineItem['rm_requirement']>>
  ) => {
    setDraft((prev) => {
      const next = [...prev.items];
      next[idx] = {
        ...next[idx],
        rm_requirement: { ...(next[idx].rm_requirement || {}), ...patch },
      };
      return { ...prev, items: next };
    });
  };

  const handleApplySourceToRow = (idx: number, opt: PlanSourceOption) => {
    updateRow(idx, {
      plan_source_type: opt.sourceType,
      incoming_order_id: opt.incomingOrderId || null,
      incoming_order_item_id: opt.incomingOrderItemId || null,
      sample_request_id: opt.sampleRequestId || null,
      coa_inspection_id: opt.coaInspectionId || null,
      source_doc_number: opt.sourceDocNumber,
      io_number: opt.sourceDocNumber,
      customer_name: opt.customerName || '',
      area: opt.area || '',
      item_id: opt.itemId || null,
      item_code: opt.itemCode || '',
      item_name: opt.itemName || '',
      order_size: opt.orderSize || '',
      target_qty: opt.targetQty > 0 ? opt.targetQty : 0,
      delivery_schedule: opt.deliverySchedule || '',
      lot_number: opt.lotNumber || '',
    });
  };

  const addRow = () => {
    const st = selectedSourceType || draft.planSourceType || 'IO';
    setDraft((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyPlanLineItem(prev.items.length + 1, st)],
    }));
  };

  const removeRow = (idx: number) => {
    setDraft((prev) => {
      if (prev.items.length <= 1) {
        toast.info('Minimal harus ada 1 baris pada lembar Production Plan');
        return prev;
      }
      return {
        ...prev,
        items: prev.items.filter((_, i) => i !== idx).map((it, i) => ({ ...it, no: i + 1 })),
      };
    });
  };

  const handleSave = () => {
    const validItems = draft.items.filter(
      (it) => it.item_id || it.item_name?.trim() || it.source_doc_number?.trim()
    );
    if (validItems.length === 0) {
      return toast.error('Isi minimal 1 baris No. IO / Barang pada Production Plan');
    }
    const invalidQty = validItems.some((it) => !it.target_qty || Number(it.target_qty) <= 0);
    if (invalidQty) {
      return toast.error('Pastikan Quantity (roll) di setiap baris lebih dari 0');
    }
    const payload: ProductionPlanPayload = {
      ...draft,
      planSourceType: selectedSourceType || draft.planSourceType || 'IO',
      items: validItems,
    };
    if (editorMode === 'edit' && editingId) {
      updateMutation.mutate({ id: editingId, payload });
    } else {
      createMutation.mutate(payload);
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

  const sheetTotals = useMemo(() => {
    return draft.items.reduce(
      (acc, it) => {
        acc.qty += Number(it.target_qty || 0);
        acc.jumbo += Number(it.rm_requirement?.jumbo || 0);
        return acc;
      },
      { qty: 0, jumbo: 0 }
    );
  }, [draft.items]);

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

  // ── WORKSHEET EDITOR / VIEWER (EXACT RM-PPIC-102 R3 MULTI-IO) ──
  if (editorMode !== 'list') {
    const isNew = editorMode === 'create';
    const isReadOnly = editorMode === 'view' || !canWritePlan;

    return (
      <ExcelWorksheetShell
        onBack={() => setEditorMode('list')}
        docTitle={isNew ? 'PRODUCTION PLAN BARU' : draft.planNumber || 'RM-PPIC-102'}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-bold">
            RM-PPIC-102 • Sheet R3 (Multi-IO)
          </span>
        }
        formCode="RM-PPIC-102 (Sheet R3) — PRODUCTION PLAN"
        sheetTitle={
          isNew
            ? 'Buat Production Plan Baru (Multi-IO)'
            : editorMode === 'edit'
            ? `Edit Production Plan — ${draft.planNumber || ''}`
            : `Detail Production Plan — ${draft.planNumber || ''}`
        }
        modeHint="Murni sesuai Excel RM-PPIC-102 Sheet R3 • Mendukung banyak No. IO dalam 1 lembar"
        actions={
          <>
            <button
              type="button"
              onClick={() => setEditorMode('list')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Kembali
            </button>
            {!isNew && editingId && (
              <button
                type="button"
                onClick={() =>
                  printProductionHtmlReport(`/production/plans/${editingId}/print-plan`).catch((e) =>
                    toast.error(e?.message || 'Gagal mencetak Production Plan')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Cetak Plan (R3)
              </button>
            )}
            {!isReadOnly && (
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
            )}
          </>
        }
      >
        {/* STEP 1: 3 Pilihan Sumber Wajib */}
        <div className="mb-4 space-y-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
            1. Sumber Production Plan {isNew ? '(Wajib pilih salah satu)' : ''}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['IO', 'SAMPLE_SALES', 'COA'] as PlanSourceType[]).map((st) => {
              const meta = SOURCE_META[st];
              const Icon = meta.icon;
              const active = (selectedSourceType || draft.planSourceType) === st && (Boolean(selectedSourceType) || !isNew);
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
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{meta.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 2: Exact Excel RM-PPIC-102 Sheet R3 Multi-IO Sheet */}
        {(selectedSourceType || !isNew) && (
          <div className="space-y-4">
            {/* Exact Excel R3 Header Box */}
            <div className="border-2 border-slate-800 rounded-lg overflow-hidden bg-white">
              <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-800">
                <div className="md:col-span-3 p-3.5 flex flex-col justify-center bg-slate-50">
                  <div className="text-base font-black tracking-tight text-blue-900">ST. MORITA</div>
                  <div className="text-xs font-semibold text-slate-700">PT. St. Morita Industries</div>
                  <div className="text-xs text-slate-500 mt-1 font-mono">Doc: RM-PPIC-102 • Sheet R3</div>
                </div>
                <div className="md:col-span-5 p-3.5 flex flex-col items-center justify-center text-center">
                  <div className="text-lg sm:text-xl font-black tracking-wide text-slate-900 uppercase">
                    PRODUCTION PLAN
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-600">
                    {renderSourceBadge(selectedSourceType || draft.planSourceType)}
                    <span>
                      <strong>{draft.items.length}</strong> Baris • Total{' '}
                      <strong className="text-slate-900">{sheetTotals.qty.toLocaleString('id-ID')} roll</strong> •{' '}
                      <strong className="text-slate-900">{sheetTotals.jumbo.toFixed(2)} Jumbo</strong>
                    </span>
                  </div>
                </div>
                <div className="md:col-span-4 divide-y divide-slate-300 text-sm">
                  <div className="grid grid-cols-3">
                    <div className="px-3 py-2.5 bg-slate-100 font-bold text-slate-800 border-r border-slate-300">
                      Periode
                    </div>
                    <div className="col-span-2 p-1.5">
                      <input
                        type="text"
                        disabled={isReadOnly}
                        placeholder="Mis. Desember 2026"
                        value={draft.periodLabel || ''}
                        onChange={(e) => setDraft({ ...draft, periodLabel: e.target.value })}
                        className="w-full px-2 py-1 text-sm font-semibold text-slate-900 bg-transparent focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3">
                    <div className="px-3 py-2.5 bg-slate-100 font-bold text-slate-800 border-r border-slate-300">
                      Nomor
                    </div>
                    <div className="col-span-2 p-1.5">
                      <input
                        type="text"
                        disabled={isReadOnly}
                        placeholder="Auto PLAN/YYYYMM/..."
                        value={draft.planNumber || ''}
                        onChange={(e) => setDraft({ ...draft, planNumber: e.target.value })}
                        className="w-full px-2 py-1 font-mono font-bold text-slate-900 text-sm bg-transparent focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Multi-IO Toolbar */}
            {!isReadOnly && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm text-slate-600">
                  Tambahkan satu atau lebih <strong>No. IO / Referensi</strong> ke dalam lembar Production Plan ini.
                </div>
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Tambah Baris IO / Referensi
                </button>
              </div>
            )}

            {/* EXACT EXCEL RM-PPIC-102 SHEET R3 MULTI-ROW TABLE */}
            <div className="overflow-x-auto border-2 border-slate-700 rounded-lg bg-white">
              <table className="w-full border-collapse text-sm min-w-[1780px]">
                <thead>
                  <tr className="bg-[#D0CECE] text-slate-900 font-extrabold uppercase text-xs text-center">
                    <th rowSpan={2} className="px-2 py-2.5 border border-slate-500 w-11">No</th>
                    <th rowSpan={2} className="px-2.5 py-2.5 border border-slate-500 min-w-[185px]">No IO / Ref</th>
                    <th rowSpan={2} className="px-2.5 py-2.5 border border-slate-500 min-w-[165px]">Customer</th>
                    <th rowSpan={2} className="px-2.5 py-2.5 border border-slate-500 min-w-[120px]">Area</th>
                    <th colSpan={4} className="px-2.5 py-2 border border-slate-500">Order</th>
                    <th rowSpan={2} className="px-2.5 py-2.5 border border-slate-500 min-w-[135px]">Jadwal Kirim</th>
                    <th rowSpan={2} className="px-2.5 py-2.5 border border-slate-500 bg-[#DBDBDB] min-w-[125px]">No Lot</th>
                    <th colSpan={3} className="px-2.5 py-2 border border-slate-500 bg-[#DBDBDB]">Bahan Baku Dibutuhkan</th>
                    <th rowSpan={2} className="px-2.5 py-2.5 border border-slate-500 bg-[#DBDBDB] min-w-[160px]">Keterangan</th>
                    {!isReadOnly && <th rowSpan={2} className="px-2 py-2.5 border border-slate-500 w-11">×</th>}
                  </tr>
                  <tr className="bg-[#D0CECE] text-slate-900 font-bold text-xs text-center">
                    <th className="px-2 py-2 border border-slate-500 min-w-[125px]">Kode Barang</th>
                    <th className="px-2 py-2 border border-slate-500 min-w-[200px]">Nama Barang</th>
                    <th className="px-2 py-2 border border-slate-500 min-w-[125px]">Ukuran</th>
                    <th className="px-2 py-2 border border-slate-500 min-w-[115px]">Quantity (roll)</th>
                    <th className="px-2 py-2 border border-slate-500 bg-[#DBDBDB] min-w-[120px]">Aktual produksi</th>
                    <th className="px-2 py-2 border border-slate-500 bg-[#DBDBDB] min-w-[165px]">Ukuran &amp; Quantity</th>
                    <th className="px-2 py-2 border border-slate-500 bg-[#DBDBDB] min-w-[100px]">Jumbo</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.items.map((row, idx) => (
                    <tr key={idx} className="hover:bg-blue-50/30">
                      <td className="px-2 py-2 border border-slate-300 text-center font-mono text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="p-0 border border-slate-300">
                        {!isReadOnly ? (
                          <div className="flex flex-col">
                            <select
                              value=""
                              onChange={(e) => {
                                const found = sourceOptions.find((o) => o.sourceId === e.target.value);
                                if (found) handleApplySourceToRow(idx, found);
                              }}
                              className="w-full px-2 py-1.5 text-xs bg-blue-50/70 border-b border-slate-200 font-semibold text-blue-900 focus:outline-none"
                            >
                              <option value="">Tarik {SOURCE_META[activeSourceForQuery || 'IO'].short}...</option>
                              {sourceOptions.map((opt) => (
                                <option key={opt.sourceId} value={opt.sourceId}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              placeholder="No. IO / Ref"
                              value={row.source_doc_number || row.io_number || ''}
                              onChange={(e) =>
                                updateRow(idx, {
                                  source_doc_number: e.target.value,
                                  io_number: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-sm font-mono font-bold text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <div className="px-2.5 py-2 font-mono font-bold text-slate-900">
                            {row.source_doc_number || row.io_number || '-'}
                          </div>
                        )}
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Customer..."
                          value={row.customer_name || ''}
                          onChange={(e) => updateRow(idx, { customer_name: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Area..."
                          value={row.area || ''}
                          onChange={(e) => updateRow(idx, { area: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Kode..."
                          value={row.item_code || ''}
                          onChange={(e) => updateRow(idx, { item_code: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        {!isReadOnly ? (
                          <div className="flex flex-col">
                            <select
                              value={row.item_id || ''}
                              onChange={(e) => {
                                const it = mdmItems.find((m) => m.id === e.target.value);
                                updateRow(idx, {
                                  item_id: e.target.value || null,
                                  item_code: it?.code || row.item_code || '',
                                  item_name: it?.name || row.item_name || '',
                                });
                              }}
                              className="w-full px-2 py-1.5 text-xs bg-slate-50 border-b border-slate-200 text-slate-700 focus:outline-none"
                            >
                              <option value="">Pilih Master Item...</option>
                              {mdmItems.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.code ? `[${it.code}] ` : ''}
                                  {it.name}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              placeholder="Nama Barang..."
                              value={row.item_name || ''}
                              onChange={(e) => updateRow(idx, { item_name: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <div className="px-2.5 py-2 text-slate-900">{row.item_name || '-'}</div>
                        )}
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="48mm x 50m"
                          value={row.order_size || ''}
                          onChange={(e) => updateRow(idx, { order_size: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="number"
                          min={0}
                          disabled={isReadOnly}
                          value={row.target_qty || ''}
                          onChange={(e) => updateRow(idx, { target_qty: Number(e.target.value) })}
                          className="w-full px-2.5 py-2 text-sm font-mono text-right font-bold text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="date"
                          disabled={isReadOnly}
                          value={row.delivery_schedule || ''}
                          onChange={(e) => updateRow(idx, { delivery_schedule: e.target.value })}
                          className="w-full px-2 py-2 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="No. Lot"
                          value={row.lot_number || ''}
                          onChange={(e) => updateRow(idx, { lot_number: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Aktual..."
                          value={String(row.rm_requirement?.aktual_produksi ?? '')}
                          onChange={(e) => updateRowRm(idx, { aktual_produksi: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm font-mono text-right text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Ukuran & Qty RM..."
                          value={row.rm_requirement?.ukuran_qty || ''}
                          onChange={(e) => updateRowRm(idx, { ukuran_qty: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="number"
                          step="0.01"
                          disabled={isReadOnly}
                          placeholder="0.00"
                          value={String(row.rm_requirement?.jumbo ?? '')}
                          onChange={(e) => updateRowRm(idx, { jumbo: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm font-mono text-right font-semibold text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      <td className="p-0 border border-slate-300">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Keterangan..."
                          value={row.notes || ''}
                          onChange={(e) => updateRow(idx, { notes: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                        />
                      </td>
                      {!isReadOnly && (
                        <td className="p-1.5 border border-slate-300 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            className="p-1.5 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-extrabold text-sm border-t-2 border-slate-500">
                    <td colSpan={7} className="px-3 py-2.5 text-right uppercase text-slate-800 border border-slate-300">
                      Total ({draft.items.length} Baris)
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono text-slate-900 border border-slate-300 whitespace-nowrap">
                      {sheetTotals.qty.toLocaleString('id-ID')} roll
                    </td>
                    <td colSpan={4} className="border border-slate-300" />
                    <td className="px-2.5 py-2.5 text-right font-mono text-slate-900 border border-slate-300">
                      {sheetTotals.jumbo.toFixed(2)}
                    </td>
                    <td colSpan={isReadOnly ? 1 : 2} className="border border-slate-300" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Footer Tanda Tangan Persis Excel R3 */}
            <div className="flex justify-end">
              <div className="w-full sm:w-[460px] grid grid-cols-2 border border-slate-400 rounded-lg overflow-hidden divide-x divide-slate-400 bg-white text-center text-sm">
                <div className="flex flex-col justify-between p-3 min-h-[120px]">
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Dibuat Oleh</div>
                    <div className="text-xs font-extrabold text-slate-900">PPIC</div>
                  </div>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draft.ppicPreparedBy || ''}
                    onChange={(e) => setDraft({ ...draft, ppicPreparedBy: e.target.value })}
                    className="mt-8 w-full text-center text-sm font-bold text-slate-900 border-t border-slate-300 pt-1.5 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex flex-col justify-between p-3 min-h-[120px]">
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Diterima Oleh</div>
                    <div className="text-xs font-extrabold text-slate-900">Produksi</div>
                  </div>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draft.productionReceivedBy || ''}
                    onChange={(e) => setDraft({ ...draft, productionReceivedBy: e.target.value })}
                    className="mt-8 w-full text-center text-sm font-bold text-slate-900 border-t border-slate-300 pt-1.5 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </ExcelWorksheetShell>
    );
  }

  // ── LIST VIEW (MULTI-IO SUMMARY + READ-ONLY SPK & STATUS) ───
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
                placeholder="Cari Nomor Plan / No IO / Customer / SPK..."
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
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm w-48"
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
          <span className="text-xs font-bold text-slate-500 mr-1">Sumber Plan:</span>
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

      {/* Main List Table */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            <span className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
              PT. ST. MORITA INDUSTRIES — PRODUCTION PLAN (RM-PPIC-102 Sheet R3 • Multi-IO)
            </span>
          </div>
          <span className="text-xs font-semibold text-slate-600">
            Dibuat Oleh (PPIC): <strong>Lidiya</strong> • Diterima Oleh (Produksi): <strong>Siska</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#D0CECE] text-slate-900 font-extrabold uppercase text-xs">
                <th className="px-3.5 py-2.5 border border-slate-400">Nomor &amp; Periode</th>
                <th className="px-3 py-2.5 border border-slate-400 text-center">Sumber</th>
                <th className="px-3.5 py-2.5 border border-slate-400">Daftar No. IO / Referensi</th>
                <th className="px-3.5 py-2.5 border border-slate-400 text-right">Total Order (roll) &amp; Jumbo</th>
                <th className="px-3.5 py-2.5 border border-slate-400">Nomor SPK</th>
                <th className="px-3 py-2.5 border border-slate-400 text-center">Status Produksi</th>
                <th className="px-3.5 py-2.5 border border-slate-400 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Production Plan...
                  </td>
                </tr>
              ) : plans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Belum ada Production Plan pada filter ini.
                  </td>
                </tr>
              ) : (
                plans.map((p) => (
                  <tr key={p.id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="px-3.5 py-3 border border-slate-200 whitespace-nowrap">
                      <div className="font-mono font-extrabold text-blue-800">
                        {p.planNumber || `PLAN-${p.id.slice(0, 8)}`}
                      </div>
                      <div className="text-xs text-slate-600">{p.periodLabel || '-'}</div>
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-center whitespace-nowrap">
                      {renderSourceBadge(p.planSourceType)}
                    </td>
                    <td className="px-3.5 py-3 border border-slate-200">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-white text-xs font-bold">
                          {p.totalRows} Baris
                        </span>
                        {(p.ioNumbers || []).slice(0, 3).map((num, i) => (
                          <span
                            key={`${num}-${i}`}
                            className="px-2 py-0.5 rounded bg-slate-100 text-slate-900 font-mono text-xs font-semibold"
                          >
                            {num}
                          </span>
                        ))}
                        {(p.ioNumbers || []).length > 3 && (
                          <span className="text-xs text-slate-500 font-semibold">
                            +{p.ioNumbers.length - 3} lainnya
                          </span>
                        )}
                      </div>
                      {p.customerName && (
                        <div className="text-xs text-slate-600 mt-1 truncate max-w-md">
                          {p.customerName}
                          {p.itemName && p.itemName !== '-' ? ` • ${p.itemName}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 border border-slate-200 text-right font-mono whitespace-nowrap">
                      <div className="font-extrabold text-slate-900">
                        {Number(p.totalQty || p.targetQty || 0).toLocaleString('id-ID')} roll
                      </div>
                      <div className="text-xs text-slate-600">
                        Jumbo: <strong>{Number(p.totalJumbo || 0).toFixed(2)}</strong>
                      </div>
                    </td>
                    <td className="px-3.5 py-3 border border-slate-200 font-mono font-bold whitespace-nowrap">
                      {p.spkIssued && p.spkNumber ? (
                        <span className="text-emerald-700">{p.spkNumber}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-3 py-3 border border-slate-200 text-center whitespace-nowrap">
                      {renderStatusBadge(p.status, p.productionStatusLabel)}
                    </td>
                    <td className="px-3.5 py-3 border border-slate-200 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openPlanRecord(p, canWritePlan ? 'edit' : 'view')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                        >
                          {canWritePlan ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{canWritePlan ? 'Buka Sheet R3' : 'Detail'}</span>
                        </button>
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
        message={`Anda yakin ingin membatalkan Production Plan ${voidTarget?.planNumber || voidTarget?.sourceDocNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => voidTarget && deleteMutation.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
