import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  Printer,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
  FileText,
  Layers,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSpksApi,
  getSpkDetailApi,
  createSpkApi,
  deleteSpkApi,
  saveSpkProcessStageApi,
  listProductionPlansApi,
  listAvailableStocksForSpkApi,
  listProductionOperatorsApi,
  printProductionHtmlReport,
  extractProductionError,
  createEmptySpkProcessStage,
  createEmptySpkSectionRow,
} from '../../services/productionService';
import type {
  ProductionPlan,
  PlanSourceType,
  SPKProcessStage,
  SPKProcessStagesMap,
  SPKSectionRow,
} from '../../types/productionQc';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import { ExcelWorksheetShell } from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

type ProcessStep = 1 | 2 | 3;
type SectionKey = 'bahan_baku' | 'karton_box' | 'plastik' | 'paper_core';

const PROCESS_TABS: { step: ProcessStep; key: keyof SPKProcessStagesMap; label: string; hint: string }[] = [
  { step: 1, key: 'process_1', label: 'Proses 1', hint: 'Slitting / Rewinding' },
  { step: 2, key: 'process_2', label: 'Proses 2', hint: 'Cutting / Die Cut' },
  { step: 3, key: 'process_3', label: 'Proses 3', hint: 'Packing / Finishing' },
];

const SPK_SECTIONS: { key: SectionKey; code: string; label: string }[] = [
  { key: 'bahan_baku', code: 'A', label: 'BAHAN BAKU' },
  { key: 'karton_box', code: 'B', label: 'KARTON BOX' },
  { key: 'plastik', code: 'C', label: 'PLASTIK' },
  { key: 'paper_core', code: 'D', label: 'PAPER CORE' },
];

function createDefaultStages(plan?: ProductionPlan | null): SPKProcessStagesMap {
  const p1 = createEmptySpkProcessStage(true, plan?.processName || 'Proses 1');
  if (plan) {
    p1.sections.bahan_baku = [
      createEmptySpkSectionRow({
        no: 1,
        nama_proses: plan.processName || 'Proses 1',
        customer: plan.customerName || '',
        kode_barang: plan.itemCode || plan.itemName || '',
        lot_number: plan.lotNumber || '',
        fg_ukuran: plan.orderSize || '',
        fg_total: plan.targetQty || null,
      }),
    ];
  }
  return {
    process_1: p1,
    process_2: createEmptySpkProcessStage(false, 'Proses 2'),
    process_3: createEmptySpkProcessStage(false, 'Proses 3'),
  };
}

export const ProductionSpksTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canWriteSpk =
    isSuperAdmin || isExecutive || userDivision === 'PRODUKSI' || userDivision === 'PRODUKSI_QC';

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | PlanSourceType>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Workspace mode
  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list');
  const [activeSpk, setActiveSpk] = useState<ProductionPlan | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [spkDate, setSpkDate] = useState(todayStr());
  const [spkNumber, setSpkNumber] = useState('');
  const [activeStep, setActiveStep] = useState<ProcessStep>(1);
  const [stages, setStages] = useState<SPKProcessStagesMap>(() => createDefaultStages());
  const [voidTarget, setVoidTarget] = useState<ProductionPlan | null>(null);

  const { data: spksRes, isLoading } = useQuery({
    queryKey: ['productionSpksR4', page, search, sourceFilter, statusFilter],
    queryFn: () =>
      listSpksApi({
        page,
        limit: 20,
        search: search || undefined,
        planSourceType: sourceFilter,
        status: statusFilter,
      }),
  });
  const spks = spksRes?.data || [];
  const totalPages = spksRes?.meta?.totalPages || spksRes?.meta?.total_pages || 1;

  const { data: readyPlansRes } = useQuery({
    queryKey: ['productionPlansReadyForSpk'],
    queryFn: () => listProductionPlansApi({ page: 1, limit: 200, readyForSpk: true }),
    enabled: mode === 'create',
  });
  const readyPlans = readyPlansRes?.data || [];

  const { data: availableStocks = [] } = useQuery({
    queryKey: ['availableStocksForSpk'],
    queryFn: listAvailableStocksForSpkApi,
    enabled: mode !== 'list',
  });

  const { data: operators = [] } = useQuery({
    queryKey: ['productionOperatorsDropdown'],
    queryFn: listProductionOperatorsApi,
    enabled: mode !== 'list',
  });

  // Check prefill from ProductionPlansTab "Buat SPK ->" button
  useEffect(() => {
    try {
      const prefillId = sessionStorage.getItem('st_morita_spk_prefill_plan_id');
      if (prefillId && canWriteSpk) {
        sessionStorage.removeItem('st_morita_spk_prefill_plan_id');
        setActiveSpk(null);
        setSelectedPlanId(prefillId);
        setSpkDate(todayStr());
        setSpkNumber('');
        setActiveStep(1);
        setStages(createDefaultStages());
        setMode('create');
      }
    } catch {
      // ignore
    }
  }, [canWriteSpk]);

  // Auto-populate Proses 1 when a ready plan is chosen in create mode
  useEffect(() => {
    if (mode !== 'create' || !selectedPlanId) return;
    const plan = readyPlans.find((p) => p.id === selectedPlanId);
    if (plan) {
      setStages(createDefaultStages(plan));
    }
  }, [mode, selectedPlanId, readyPlans]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productionSpksR4'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlansR3'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlansReadyForSpk'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createSpkApi({
        productionPlanId: selectedPlanId,
        spkDate,
        spkNumber: spkNumber.trim() || undefined,
        spkRevision: 'R4',
        operatorId: stages.process_1.operator_id || undefined,
        machineLine: stages.process_1.machine_line || undefined,
        notes: stages.process_1.notes || undefined,
        spkProcessStages: stages,
      }),
    onSuccess: (created) => {
      toast.success(`SPK ${created.spkNumber || ''} berhasil diterbitkan`);
      setActiveSpk(created);
      setSpkNumber(created.spkNumber || '');
      if (created.spkProcessStages) setStages(created.spkProcessStages);
      setMode('edit');
      invalidateAll();
    },
    onError: (err: any) => {
      const { message, isHoldLockout } = extractProductionError(err, 'Gagal menerbitkan SPK');
      toast.error(isHoldLockout ? `HOLD LOCKOUT: ${message}` : message);
    },
  });

  const saveProcessMutation = useMutation({
    mutationFn: ({ spkId, step, stage }: { spkId: string; step: ProcessStep; stage: SPKProcessStage }) =>
      saveSpkProcessStageApi(spkId, step, stage),
    onSuccess: (updated, vars) => {
      toast.success(`Tab Proses ${vars.step} berhasil disimpan`);
      setActiveSpk(updated);
      if (updated.spkProcessStages) setStages(updated.spkProcessStages);
      invalidateAll();
    },
    onError: (err: any) => {
      const { message, isHoldLockout } = extractProductionError(err, 'Gagal menyimpan proses SPK');
      toast.error(isHoldLockout ? `HOLD LOCKOUT: ${message}` : message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSpkApi(id),
    onSuccess: () => {
      toast.success('SPK berhasil dibatalkan');
      setVoidTarget(null);
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal membatalkan SPK');
      toast.error(message);
    },
  });

  const openCreate = () => {
    setActiveSpk(null);
    setSelectedPlanId('');
    setSpkDate(todayStr());
    setSpkNumber('');
    setActiveStep(1);
    setStages(createDefaultStages());
    setMode('create');
  };

  const openEditSpk = async (spk: ProductionPlan) => {
    try {
      const detail = await getSpkDetailApi(spk.id);
      setActiveSpk(detail);
      setSpkDate(detail.spkDate || detail.planDate || todayStr());
      setSpkNumber(detail.spkNumber || '');
      setActiveStep(1);
      setStages(detail.spkProcessStages || createDefaultStages(detail));
      setMode('edit');
    } catch {
      setActiveSpk(spk);
      setSpkDate(spk.spkDate || spk.planDate || todayStr());
      setSpkNumber(spk.spkNumber || '');
      setActiveStep(1);
      setStages(spk.spkProcessStages || createDefaultStages(spk));
      setMode('edit');
    }
  };

  const currentStageKey: keyof SPKProcessStagesMap =
    activeStep === 1 ? 'process_1' : activeStep === 2 ? 'process_2' : 'process_3';
  const currentStage = stages[currentStageKey];

  const updateCurrentStage = (updater: (prev: SPKProcessStage) => SPKProcessStage) => {
    setStages((prev) => ({
      ...prev,
      [currentStageKey]: updater(prev[currentStageKey]),
    }));
  };

  const addSectionRow = (secKey: SectionKey) => {
    const planRef = activeSpk || readyPlans.find((p) => p.id === selectedPlanId);
    updateCurrentStage((st) => {
      const rows = st.sections[secKey] || [];
      return {
        ...st,
        sections: {
          ...st.sections,
          [secKey]: [
            ...rows,
            createEmptySpkSectionRow({
              no: rows.length + 1,
              nama_proses: st.process_name || `Proses ${activeStep}`,
              operator_mesin: [st.operator_name, st.machine_line].filter(Boolean).join(' / '),
              mulai: st.work_start_time || '',
              selesai: st.work_end_time || '',
              customer: planRef?.customerName || '',
              kode_barang: planRef?.itemCode || '',
              lot_number: planRef?.lotNumber || '',
            }),
          ],
        },
      };
    });
  };

  const updateSectionRow = (secKey: SectionKey, idx: number, patch: Partial<SPKSectionRow>) => {
    updateCurrentStage((st) => {
      const rows = [...(st.sections[secKey] || [])];
      rows[idx] = { ...rows[idx], ...patch };
      return {
        ...st,
        sections: { ...st.sections, [secKey]: rows },
      };
    });
  };

  const removeSectionRow = (secKey: SectionKey, idx: number) => {
    updateCurrentStage((st) => {
      const rows = (st.sections[secKey] || []).filter((_, i) => i !== idx);
      return {
        ...st,
        sections: { ...st.sections, [secKey]: rows },
      };
    });
  };

  const handlePrintSpk = (spkId: string, step: 'all' | ProcessStep) => {
    printProductionHtmlReport(`/production/spks/${spkId}/print?process_step=${step}`).catch((e) =>
      toast.error(e?.message || 'Gagal mencetak SPK (RM-PPIC-101 R4)')
    );
  };

  // ── SPK SHEET R4 WORKSPACE (CREATE / EDIT) ──────────────────
  if (mode !== 'list') {
    const isNew = mode === 'create';
    const refPlan = activeSpk || readyPlans.find((p) => p.id === selectedPlanId) || null;
    const isReadOnly = !canWriteSpk;

    return (
      <ExcelWorksheetShell
        onBack={() => setMode('list')}
        docTitle={isNew ? 'TERBITKAN SPK BARU' : activeSpk?.spkNumber || 'SPK'}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            RM-PPIC-101 • Revisi R4
          </span>
        }
        formCode="RM-PPIC-101 (Sheet R4) — SURAT PERINTAH KERJA (SPK)"
        sheetTitle={isNew ? 'Terbitkan Surat Perintah Kerja (SPK)' : `Lembar SPK — ${activeSpk?.spkNumber || ''}`}
        modeHint="3 Tab Proses Independen (Proses 1 | Proses 2 | Proses 3) • 19 Kolom Merged Header"
        actions={
          <>
            <button
              type="button"
              onClick={() => setMode('list')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Kembali
            </button>
            {!isNew && activeSpk && (
              <>
                <button
                  type="button"
                  onClick={() => handlePrintSpk(activeSpk.id, activeStep)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Cetak Proses {activeStep}
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintSpk(activeSpk.id, 'all')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Cetak Semua Proses (R4)
                </button>
              </>
            )}
            {canWriteSpk && isNew && (
              <button
                type="button"
                disabled={!selectedPlanId || createMutation.isPending}
                onClick={() => createMutation.mutate()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Terbitkan SPK</span>
              </button>
            )}
            {canWriteSpk && !isNew && activeSpk && (
              <button
                type="button"
                disabled={saveProcessMutation.isPending}
                onClick={() =>
                  saveProcessMutation.mutate({
                    spkId: activeSpk.id,
                    step: activeStep,
                    stage: currentStage,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {saveProcessMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Simpan Proses {activeStep}</span>
              </button>
            )}
          </>
        }
      >
        {/* Wajib Pilih Production Plan saat Create */}
        {isNew && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>Wajib Pilih Production Plan (Siap SPK) sebelum menerbitkan SPK</span>
            </div>
            <select
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm font-semibold text-slate-800"
            >
              <option value="">
                -- Pilih Production Plan ({readyPlans.length} plan siap SPK) --
              </option>
              {readyPlans.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.planSourceType}] {p.sourceDocNumber || p.planNumber || p.id} — {p.customerName || '-'} •{' '}
                  {p.itemCode ? `[${p.itemCode}] ` : ''}
                  {p.itemName} ({p.targetQty} roll)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Exact Excel R4 Document Header Box */}
        <div className="border-2 border-slate-800 rounded-lg overflow-hidden mb-4 bg-white">
          <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-800">
            <div className="md:col-span-3 p-3.5 flex flex-col justify-center bg-slate-50">
              <div className="text-base font-black tracking-tight text-blue-900">ST. MORITA</div>
              <div className="text-xs font-semibold text-slate-700">PT. St. Morita Industries</div>
              <div className="text-xs text-slate-500 mt-1 font-mono">Doc: RM-PPIC-101 • Rev: R4</div>
            </div>
            <div className="md:col-span-5 p-3.5 flex flex-col items-center justify-center text-center">
              <div className="text-lg sm:text-xl font-black tracking-wide text-slate-900 uppercase">
                SURAT PERINTAH KERJA (SPK)
              </div>
              {refPlan && (
                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-extrabold">
                    {refPlan.planSourceType}
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    Ref: {refPlan.sourceDocNumber || refPlan.ioNumber || refPlan.planNumber || '-'}
                  </span>
                  <span className="text-slate-600 font-medium">• {refPlan.customerName || '-'}</span>
                </div>
              )}
            </div>
            <div className="md:col-span-4 divide-y divide-slate-300 text-sm">
              <div className="grid grid-cols-3">
                <div className="px-3 py-2.5 bg-slate-100 font-bold text-slate-800 border-r border-slate-300">Nomor</div>
                <div className="col-span-2 p-1.5">
                  <input
                    type="text"
                    disabled={isReadOnly || !isNew}
                    placeholder="Auto-generate SPK..."
                    value={spkNumber}
                    onChange={(e) => setSpkNumber(e.target.value)}
                    className="w-full px-2 py-1 font-mono font-bold text-slate-900 text-sm bg-transparent focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3">
                <div className="px-3 py-2.5 bg-slate-100 font-bold text-slate-800 border-r border-slate-300">Tanggal</div>
                <div className="col-span-2 p-1.5">
                  <input
                    type="date"
                    disabled={isReadOnly}
                    value={spkDate}
                    onChange={(e) => setSpkDate(e.target.value)}
                    className="w-full px-2 py-1 font-mono text-sm bg-transparent focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3 Separate Process Tabs (Proses 1 | Proses 2 | Proses 3) */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1 border border-slate-300">
            {PROCESS_TABS.map((tab) => {
              const st = stages[tab.key];
              const active = activeStep === tab.step;
              return (
                <button
                  key={tab.step}
                  type="button"
                  onClick={() => setActiveStep(tab.step)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : st.enabled
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {st.enabled ? 'Aktif' : 'Nonaktif'}
                  </span>
                </button>
              );
            })}
          </div>

          {activeStep !== 1 && canWriteSpk && (
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={currentStage.enabled}
                onChange={(e) =>
                  updateCurrentStage((st) => ({ ...st, enabled: e.target.checked }))
                }
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Aktifkan Proses {activeStep}</span>
            </label>
          )}
        </div>

        {/* Process Stage Content */}
        {!currentStage.enabled ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center space-y-2">
            <div className="text-sm font-bold text-slate-700">
              Tab Proses {activeStep} belum diaktifkan untuk SPK ini.
            </div>
            <p className="text-xs text-slate-500">
              Centang <strong>"Aktifkan Proses {activeStep}"</strong> di kanan atas jika pesanan ini membutuhkan tahap pengerjaan ke-{activeStep}.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Bar Info Proses */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 border border-slate-300 rounded-xl p-3.5 text-sm">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Nama Proses (Proses {activeStep})
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  placeholder={PROCESS_TABS[activeStep - 1].hint}
                  value={currentStage.process_name || ''}
                  onChange={(e) => updateCurrentStage((st) => ({ ...st, process_name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Operator</label>
                <select
                  disabled={isReadOnly}
                  value={currentStage.operator_id || ''}
                  onChange={(e) => {
                    const op = operators.find((o) => o.id === e.target.value);
                    updateCurrentStage((st) => ({
                      ...st,
                      operator_id: e.target.value || null,
                      operator_name: op?.fullName || '',
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                >
                  <option value="">-- Pilih Operator --</option>
                  {operators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.fullName} {op.nik ? `(${op.nik})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Mesin / Line</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  placeholder="Mis. Slitting-01 / DieCut-02"
                  value={currentStage.machine_line || ''}
                  onChange={(e) => updateCurrentStage((st) => ({ ...st, machine_line: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Waktu Mulai</label>
                <input
                  type="time"
                  disabled={isReadOnly}
                  value={currentStage.work_start_time || ''}
                  onChange={(e) => updateCurrentStage((st) => ({ ...st, work_start_time: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Waktu Selesai</label>
                <input
                  type="time"
                  disabled={isReadOnly}
                  value={currentStage.work_end_time || ''}
                  onChange={(e) => updateCurrentStage((st) => ({ ...st, work_end_time: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                />
              </div>
            </div>

            {/* EXACT 19-COLUMN 3-ROW MERGED HEADER TABLE (RM-PPIC-101 R4) */}
            <div className="overflow-x-auto border-2 border-slate-700 rounded-lg bg-white">
              <table className="w-full border-collapse text-sm min-w-[1820px]">
                <thead>
                  <tr className="bg-slate-200 text-slate-900 font-extrabold text-xs text-center">
                    <th rowSpan={3} className="px-2 py-2 border border-slate-500 w-11">No</th>
                    <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[125px]">Nama Proses</th>
                    <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[140px]">Operator &amp; Mesin</th>
                    <th colSpan={2} rowSpan={2} className="px-2.5 py-2 border border-slate-500">Waktu Pengerjaan</th>
                    <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[135px]">Costumer</th>
                    <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[125px]">Kode Barang</th>
                    <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[165px]">No. Lot / Batch</th>
                    <th colSpan={2} className="px-2.5 py-1.5 border border-slate-500">Bahan Baku</th>
                    <th colSpan={3} className="px-2.5 py-1.5 border border-slate-500">Barang Jadi</th>
                    <th colSpan={3} className="px-2.5 py-1.5 border border-slate-500">Sisa Bahan Baku</th>
                    <th colSpan={2} rowSpan={2} className="px-2.5 py-1.5 border border-slate-500">Jumlah Actual FG</th>
                    <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[145px]">Keterangan</th>
                    {canWriteSpk && <th rowSpan={3} className="px-2 py-2 border border-slate-500 w-11">×</th>}
                  </tr>
                  <tr className="bg-slate-200 text-slate-900 font-bold text-xs text-center">
                    <th rowSpan={2} className="px-2 py-1.5 border border-slate-500 min-w-[100px]">Ukuran</th>
                    <th rowSpan={2} className="px-2 py-1.5 border border-slate-500 w-20">Jumlah</th>
                    <th rowSpan={2} className="px-2 py-1.5 border border-slate-500 min-w-[100px]">Ukuran</th>
                    <th colSpan={2} className="px-2 py-1.5 border border-slate-500">Jumlah</th>
                    <th rowSpan={2} className="px-2 py-1.5 border border-slate-500 min-w-[95px]">Ukuran</th>
                    <th colSpan={2} className="px-2 py-1.5 border border-slate-500">Jumlah</th>
                  </tr>
                  <tr className="bg-slate-100 text-slate-800 font-bold text-xs text-center">
                    <th className="px-1.5 py-1.5 border border-slate-500 w-20">Mulai</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-20">Selesai</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-24">/ bahan baku</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-20">Total</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-18">OK</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-18">NG</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-18">OK</th>
                    <th className="px-1.5 py-1.5 border border-slate-500 w-18">NG</th>
                  </tr>
                </thead>
                <tbody>
                  {SPK_SECTIONS.map((sec) => {
                    const rows = currentStage.sections[sec.key] || [];
                    return (
                      <React.Fragment key={sec.key}>
                        {/* Grey Section Divider Row (#A5A5A5 — Exact Excel R4) */}
                        <tr className="bg-[#A5A5A5] text-slate-950 font-black text-sm">
                          <td className="px-2.5 py-2 border border-slate-600 text-center">{sec.code}</td>
                          <td colSpan={canWriteSpk ? 19 : 18} className="px-3 py-2 border border-slate-600">
                            <div className="flex items-center justify-between">
                              <span className="tracking-wide uppercase">{sec.label}</span>
                              {canWriteSpk && (
                                <button
                                  type="button"
                                  onClick={() => addSectionRow(sec.key)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" /> Tambah Baris {sec.code}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {rows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={canWriteSpk ? 20 : 19}
                              className="px-3 py-3 text-center text-slate-500 italic text-sm border border-slate-300"
                            >
                              Belum ada baris untuk {sec.code}. {sec.label}.
                            </td>
                          </tr>
                        ) : (
                          rows.map((row, idx) => (
                            <tr key={`${sec.key}-${idx}`} className="hover:bg-blue-50/30">
                              <td className="px-2 py-2 border border-slate-300 text-center font-mono text-slate-600">
                                {idx + 1}
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.nama_proses || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { nama_proses: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.operator_mesin || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { operator_mesin: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  placeholder="08:00"
                                  value={row.mulai || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { mulai: e.target.value })}
                                  className="w-full px-2 py-2 text-sm font-mono text-center text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  placeholder="17:00"
                                  value={row.selesai || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { selesai: e.target.value })}
                                  className="w-full px-2 py-2 text-sm font-mono text-center text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.customer || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { customer: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.kode_barang || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { kode_barang: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                {sec.key === 'bahan_baku' && !isReadOnly ? (
                                  <div className="flex flex-col">
                                    <select
                                      value={row.stock_inventory_id || ''}
                                      onChange={(e) => {
                                        const st = availableStocks.find((s) => s.id === e.target.value);
                                        updateSectionRow(sec.key, idx, {
                                          stock_inventory_id: e.target.value || null,
                                          lot_number: st?.lotNumber || row.lot_number || '',
                                          kode_barang: st?.itemCode || row.kode_barang || '',
                                        });
                                      }}
                                      className="w-full px-2 py-1.5 text-xs bg-emerald-50/70 border-b border-slate-200 font-semibold text-emerald-900 focus:outline-none"
                                    >
                                      <option value="">Batch Anti-HOLD...</option>
                                      {availableStocks.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.lotNumber} ({s.itemCode || s.itemName} • {s.qty})
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      placeholder="No. Lot"
                                      value={row.lot_number || ''}
                                      onChange={(e) => updateSectionRow(sec.key, idx, { lot_number: e.target.value })}
                                      className="w-full px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                    />
                                  </div>
                                ) : (
                                  <input
                                    type="text"
                                    disabled={isReadOnly}
                                    value={row.lot_number || ''}
                                    onChange={(e) => updateSectionRow(sec.key, idx, { lot_number: e.target.value })}
                                    className="w-full px-2.5 py-2 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                  />
                                )}
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.rm_ukuran || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { rm_ukuran: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.rm_jumlah ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      rm_jumlah: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.fg_ukuran || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { fg_ukuran: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.fg_per_rm ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      fg_per_rm: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.fg_total ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      fg_total: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.sisa_ukuran || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { sisa_ukuran: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.sisa_ok ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      sisa_ok: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.sisa_ng ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      sisa_ng: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right text-rose-700 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.actual_fg_ok ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      actual_fg_ok: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-emerald-700 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="number"
                                  disabled={isReadOnly}
                                  value={row.actual_fg_ng ?? ''}
                                  onChange={(e) =>
                                    updateSectionRow(sec.key, idx, {
                                      actual_fg_ng: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-rose-700 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              <td className="p-0 border border-slate-300">
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={row.keterangan || ''}
                                  onChange={(e) => updateSectionRow(sec.key, idx, { keterangan: e.target.value })}
                                  className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                                />
                              </td>
                              {canWriteSpk && (
                                <td className="p-1.5 border border-slate-300 text-center">
                                  <button
                                    type="button"
                                    onClick={() => removeSectionRow(sec.key, idx)}
                                    className="p-1.5 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                                    title="Hapus baris"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bottom Notes + 4 Signature Boxes (Exact Excel R4) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
              <div className="lg:col-span-5 border border-slate-400 rounded-lg p-3.5 bg-white">
                <label className="block text-sm font-extrabold text-slate-800 mb-1.5">
                  Notes (Proses {activeStep}) :
                </label>
                <textarea
                  rows={4}
                  disabled={isReadOnly}
                  placeholder="Instruksi khusus operator / QC untuk proses ini..."
                  value={currentStage.notes || ''}
                  onChange={(e) => updateCurrentStage((st) => ({ ...st, notes: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 border border-slate-400 rounded-lg overflow-hidden divide-x divide-y sm:divide-y-0 divide-slate-400 bg-white text-center text-sm">
                {[
                  { key: 'qc_known_by' as const, top: 'Diketahui Oleh,', role: 'QC' },
                  { key: 'production_received_by' as const, top: 'Diterima Oleh,', role: 'Produksi' },
                  { key: 'leader_checked_by' as const, top: 'Diperiksa Oleh,', role: 'Leader Produksi' },
                  { key: 'admin_created_by' as const, top: 'Dibuat Oleh,', role: 'Admin Produksi' },
                ].map((sig) => (
                  <div key={sig.key} className="flex flex-col justify-between p-3 min-h-[125px]">
                    <div>
                      <div className="text-xs font-semibold text-slate-600">{sig.top}</div>
                      <div className="text-xs font-extrabold text-slate-900 mt-0.5">{sig.role}</div>
                    </div>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Nama..."
                      value={currentStage.signatures?.[sig.key] || ''}
                      onChange={(e) =>
                        updateCurrentStage((st) => ({
                          ...st,
                          signatures: { ...(st.signatures || {}), [sig.key]: e.target.value },
                        }))
                      }
                      className="mt-6 w-full text-center text-sm font-semibold border-t border-slate-300 pt-1.5 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ExcelWorksheetShell>
    );
  }

  // ── SPK LIST VIEW ───────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari No. SPK / Customer / Barang..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value as 'ALL' | PlanSourceType);
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="ALL">Semua Sumber</option>
            <option value="IO">Incoming Order (IO)</option>
            <option value="SAMPLE_SALES">Sample Sales</option>
            <option value="COA">COA / OQC</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="SPK_ISSUED">SPK_ISSUED</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="COMPLETED">COMPLETED</option>
          </select>
        </div>

        {canWriteSpk && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Terbitkan SPK (RM-PPIC-101)</span>
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-700" />
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
              DAFTAR SURAT PERINTAH KERJA — SPK (RM-PPIC-101 Sheet R4)
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Klik <strong>Buka Sheet R4</strong> untuk mengisi Proses 1, Proses 2 &amp; Proses 3 secara terpisah
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                <th className="px-3.5 py-2.5 border-r border-slate-200">No. SPK &amp; Tgl</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">Sumber &amp; Ref Plan</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">Customer &amp; Produk</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Target / Hasil</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Tab Proses Aktif</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat daftar SPK...
                  </td>
                </tr>
              ) : spks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Belum ada Surat Perintah Kerja (SPK). Terbitkan SPK baru dari Production Plan.
                  </td>
                </tr>
              ) : (
                spks.map((spk) => {
                  const st = spk.spkProcessStages;
                  return (
                    <tr key={spk.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                        <div className="font-mono font-extrabold text-emerald-700">{spk.spkNumber || '-'}</div>
                        <div className="text-xs text-slate-500">{spk.spkDate || spk.planDate || '-'}</div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-extrabold mr-1.5">
                          {spk.planSourceType}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          {spk.sourceDocNumber || spk.ioNumber || spk.planNumber || '-'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200">
                        <div className="font-semibold text-slate-800">{spk.customerName || '-'}</div>
                        <div className="text-xs text-slate-500">
                          {spk.itemCode ? `[${spk.itemCode}] ` : ''}
                          {spk.itemName} {spk.orderSize ? `• ${spk.orderSize}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-slate-800">{spk.targetQty} roll</div>
                        <div className="text-xs">
                          <span className="text-emerald-700 font-semibold">{spk.accumulatedGoodQty} Good</span>
                          {' / '}
                          <span className="text-rose-600 font-semibold">{spk.accumulatedNgQty} NG</span>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {([1, 2, 3] as ProcessStep[]).map((num) => {
                            const enabled =
                              num === 1
                                ? st?.process_1?.enabled !== false
                                : num === 2
                                ? Boolean(st?.process_2?.enabled)
                                : Boolean(st?.process_3?.enabled);
                            return (
                              <span
                                key={num}
                                className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  enabled
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-400'
                                }`}
                              >
                                {enabled && <CheckCircle2 className="w-2.5 h-2.5" />}
                                P{num}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-center whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            spk.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {spk.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditSpk(spk)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Buka Sheet R4</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintSpk(spk.id, 'all')}
                            title="Cetak Semua Proses (RM-PPIC-101 R4)"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canWriteSpk && (
                            <button
                              type="button"
                              onClick={() => setVoidTarget(spk)}
                              title="Batalkan SPK"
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
        title="Batalkan Surat Perintah Kerja (SPK)?"
        message={`Anda yakin ingin membatalkan SPK ${voidTarget?.spkNumber || ''}?`}
        confirmLabel="Ya, Batalkan SPK"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => voidTarget && deleteMutation.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
