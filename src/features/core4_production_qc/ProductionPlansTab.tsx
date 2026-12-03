import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  ChevronRight,
  ChevronDown,
  Pencil,
  Trash2,
  Printer,
  Save,
  X,
  Send,
  Loader2,
  ShieldAlert,
  Eye,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductionPlansApi,
  createProductionPlanApi,
  updateProductionPlanApi,
  deleteProductionPlanApi,
  issueSpkApi,
  listAvailableStocksForSpkApi,
  listProductionOperatorsApi,
  printProductionHtmlReport,
  extractProductionError,
  ProductionPlanPayload,
} from '../../services/productionService';
import { listMdmItemsApi } from '../../services/financeService';
import type { ProductionPlan, BOMAllocationItem } from '../../types/productionQc';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  EXCEL_CELL,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';
import { decodeFormMeta, encodeFormMeta } from '../../utils/formMetaCodec';

const todayStr = () => new Date().toISOString().split('T')[0];

const currentPeriodeStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

type SpkMaterialCategory = 'BAHAN_BAKU' | 'KARTON_BOX' | 'PLASTIK' | 'PAPER_CORE';

const SPK_MATERIAL_CATEGORIES: { key: SpkMaterialCategory; code: string; label: string }[] = [
  { key: 'BAHAN_BAKU', code: 'A', label: 'A. BAHAN BAKU' },
  { key: 'KARTON_BOX', code: 'B', label: 'B. KARTON BOX' },
  { key: 'PLASTIK', code: 'C', label: 'C. PLASTIK' },
  { key: 'PAPER_CORE', code: 'D', label: 'D. PAPER CORE' },
];

interface SpkMaterialRowMeta {
  category: SpkMaterialCategory;
  specSize?: string;
  unit?: string;
  note?: string;
}

interface SpkExtraMaterialRow {
  category: SpkMaterialCategory;
  materialName: string;
  specSize?: string;
  requiredQty: number;
  unit?: string;
  note?: string;
}

interface PlanFormMeta {
  // RM-PPIC-102 Production Plan (Rev.2-010920)
  periode?: string;
  noIo?: string;
  customer?: string;
  area?: string;
  ukuranOrder?: string;
  noLot?: string;
  aktualProduksi?: string;
  bahanBakuUkuranQty?: string;
  bahanBakuJumbo?: string;
  planDibuatOleh?: string;
  planDiterimaOleh?: string;

  // RM-PPIC-101 Surat Perintah Kerja (SPK)
  namaProses?: string;
  waktuMulai?: string;
  waktuSelesai?: string;
  fgUkuran?: string;
  fgJumlahPerBahan?: string;
  fgTotal?: string;
  sisaUkuran?: string;
  sisaOk?: string;
  sisaNg?: string;
  actualFgOk?: string;
  actualFgNg?: string;
  bomMeta?: SpkMaterialRowMeta[];
  spkExtraMaterials?: SpkExtraMaterialRow[];
  spkDibuatOleh?: string;
  spkDiperiksaOleh?: string;
  spkDiterimaOleh?: string;
  spkDiketahuiOleh?: string;
}

interface BomDraftRow {
  category: SpkMaterialCategory;
  stockInventoryId: string;
  itemId?: string | null;
  lotNumber?: string | null;
  materialName: string;
  specSize: string;
  requiredQty: number;
  unit: string;
  note: string;
}

interface PlanDraft {
  // Core backend fields
  itemId: string;
  targetQty: number;
  planDate: string;
  scheduledEndDate: string;
  machineLine: string;
  operatorId: string;
  notes: string;
  bomRows: BomDraftRow[];

  // RM-PPIC-102 fields
  periode: string;
  noIo: string;
  customer: string;
  area: string;
  ukuranOrder: string;
  noLot: string;
  aktualProduksi: string;
  bahanBakuUkuranQty: string;
  bahanBakuJumbo: string;
  planDibuatOleh: string;
  planDiterimaOleh: string;

  // RM-PPIC-101 SPK fields
  namaProses: string;
  waktuMulai: string;
  waktuSelesai: string;
  fgUkuran: string;
  fgJumlahPerBahan: string;
  fgTotal: string;
  sisaUkuran: string;
  sisaOk: string;
  sisaNg: string;
  actualFgOk: string;
  actualFgNg: string;
  spkDibuatOleh: string;
  spkDiperiksaOleh: string;
  spkDiterimaOleh: string;
  spkDiketahuiOleh: string;
}

interface IssueSpkDraft {
  operatorId: string;
  machineLine: string;
  namaProses: string;
  waktuMulai: string;
  waktuSelesai: string;
  spkDibuatOleh: string;
  spkDiperiksaOleh: string;
  spkDiterimaOleh: string;
  spkDiketahuiOleh: string;
  notes: string;
}

const emptyDraft = (): PlanDraft => ({
  itemId: '',
  targetQty: 100,
  planDate: todayStr(),
  scheduledEndDate: '',
  machineLine: '',
  operatorId: '',
  notes: '',
  bomRows: [],

  periode: currentPeriodeStr(),
  noIo: '',
  customer: '',
  area: '',
  ukuranOrder: '',
  noLot: '',
  aktualProduksi: '',
  bahanBakuUkuranQty: '',
  bahanBakuJumbo: '',
  planDibuatOleh: '',
  planDiterimaOleh: '',

  namaProses: '',
  waktuMulai: '',
  waktuSelesai: '',
  fgUkuran: '',
  fgJumlahPerBahan: '',
  fgTotal: '',
  sisaUkuran: '',
  sisaOk: '',
  sisaNg: '',
  actualFgOk: '',
  actualFgNg: '',
  spkDibuatOleh: '',
  spkDiperiksaOleh: '',
  spkDiterimaOleh: '',
  spkDiketahuiOleh: '',
});

const emptyIssueDraft = (): IssueSpkDraft => ({
  operatorId: '',
  machineLine: '',
  namaProses: '',
  waktuMulai: '',
  waktuSelesai: '',
  spkDibuatOleh: '',
  spkDiperiksaOleh: '',
  spkDiterimaOleh: '',
  spkDiketahuiOleh: '',
  notes: '',
});

const parsePlanNotes = (plan?: ProductionPlan | null) =>
  decodeFormMeta<PlanFormMeta>(plan?.notes);

const buildBomRowsFromPlan = (
  plan: ProductionPlan,
  meta: Partial<PlanFormMeta>
): BomDraftRow[] => {
  const fromAlloc: BomDraftRow[] = (plan.bomAllocations || []).map((b, idx) => {
    const m = meta.bomMeta?.[idx];
    return {
      category: m?.category || 'BAHAN_BAKU',
      stockInventoryId: b.stockInventoryId || '',
      itemId: b.itemId || null,
      lotNumber: b.lotNumber || null,
      materialName: '',
      specSize: m?.specSize || '',
      requiredQty: Number(b.requiredQty) || 0,
      unit: m?.unit || '',
      note: m?.note || '',
    };
  });
  const fromExtra: BomDraftRow[] = (meta.spkExtraMaterials || []).map((ex) => ({
    category: ex.category || 'KARTON_BOX',
    stockInventoryId: '',
    itemId: null,
    lotNumber: null,
    materialName: ex.materialName || '',
    specSize: ex.specSize || '',
    requiredQty: Number(ex.requiredQty) || 0,
    unit: ex.unit || '',
    note: ex.note || '',
  }));
  return [...fromAlloc, ...fromExtra];
};

type WorksheetMode = 'list' | 'create' | 'edit' | 'detail';

export const ProductionPlansTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();

  const canWritePlan =
    isSuperAdmin ||
    isExecutive ||
    userDivision === 'WAREHOUSE_PPIC' ||
    userDivision === 'PRODUKSI_QC';
  const canIssueSpk = isSuperAdmin || isExecutive || userDivision === 'PRODUKSI_QC';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [spkOnly, setSpkOnly] = useState(false);

  const [worksheetMode, setWorksheetMode] = useState<WorksheetMode>('list');
  const [selectedPlan, setSelectedPlan] = useState<ProductionPlan | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlanDraft>(emptyDraft);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Inline & Detail Issue SPK bar state
  const [issuingPlanId, setIssuingPlanId] = useState<string | null>(null);
  const [issueDraft, setIssueDraft] = useState<IssueSpkDraft>(emptyIssueDraft);

  const [voidTarget, setVoidTarget] = useState<ProductionPlan | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['productionPlans', page, search, statusFilter, spkOnly],
    queryFn: () =>
      listProductionPlansApi({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
        spkOnly,
      }),
  });
  const plans = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.total;

  const { data: mdmItems = [] } = useQuery({
    queryKey: ['mdmItemsDropdown'],
    queryFn: listMdmItemsApi,
  });
  const { data: operators = [] } = useQuery({
    queryKey: ['productionOperatorsDropdown'],
    queryFn: listProductionOperatorsApi,
  });
  const { data: availableStocks = [] } = useQuery({
    queryKey: ['availableStocksForSpk'],
    queryFn: listAvailableStocksForSpkApi,
  });

  const stockById = useMemo(() => {
    const map = new Map<string, (typeof availableStocks)[number]>();
    availableStocks.forEach((s) => map.set(s.id, s));
    return map;
  }, [availableStocks]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productionPlans'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlansDropdown'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const handleErr = (err: any, fallback: string) => {
    const { message, isHoldLockout } = extractProductionError(err, fallback);
    if (isHoldLockout) {
      toast.error(`HOLD LOCKOUT (4.5.3): ${message}`, { duration: 6000 });
    } else {
      toast.error(message);
    }
  };

  const createMut = useMutation({
    mutationFn: (p: ProductionPlanPayload) => createProductionPlanApi(p),
    onSuccess: () => {
      toast.success('Production Plan (RM-PPIC-102) berhasil disimpan');
      setWorksheetMode('list');
      setSelectedPlan(null);
      setEditingId(null);
      setDraft(emptyDraft());
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal menyimpan Production Plan'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, p }: { id: string; p: Partial<ProductionPlanPayload> }) =>
      updateProductionPlanApi(id, p),
    onSuccess: () => {
      toast.success('Production Plan & SPK berhasil diperbarui');
      setWorksheetMode('list');
      setSelectedPlan(null);
      setEditingId(null);
      setDraft(emptyDraft());
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal memperbarui Production Plan'),
  });

  const issueSpkMut = useMutation({
    mutationFn: ({
      id,
      p,
    }: {
      id: string;
      p: { operatorId?: string | null; machineLine?: string | null; notes?: string | null };
    }) => issueSpkApi(id, p),
    onSuccess: () => {
      toast.success('SPK (RM-PPIC-101) berhasil diterbitkan');
      setIssuingPlanId(null);
      if (worksheetMode === 'detail') {
        setWorksheetMode('list');
        setSelectedPlan(null);
      }
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal menerbitkan SPK'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteProductionPlanApi(id),
    onSuccess: () => {
      toast.success('Production Plan / SPK berhasil dibatalkan');
      setVoidTarget(null);
      if (worksheetMode !== 'list') {
        setWorksheetMode('list');
        setSelectedPlan(null);
      }
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal membatalkan Production Plan'),
  });

  const initIssueDraftFromPlan = (p: ProductionPlan): IssueSpkDraft => {
    const { text, meta } = parsePlanNotes(p);
    return {
      operatorId: p.operatorId || '',
      machineLine: p.machineLine || '',
      namaProses: meta.namaProses || '',
      waktuMulai: meta.waktuMulai || '',
      waktuSelesai: meta.waktuSelesai || '',
      spkDibuatOleh: meta.spkDibuatOleh || '',
      spkDiperiksaOleh: meta.spkDiperiksaOleh || '',
      spkDiterimaOleh: meta.spkDiterimaOleh || '',
      spkDiketahuiOleh: meta.spkDiketahuiOleh || '',
      notes: text,
    };
  };

  const submitIssueSpk = (plan: ProductionPlan, currentIssue: IssueSpkDraft) => {
    const { meta: existingMeta } = parsePlanNotes(plan);
    const mergedMeta: Partial<PlanFormMeta> = {
      ...existingMeta,
      namaProses: currentIssue.namaProses || existingMeta.namaProses || undefined,
      waktuMulai: currentIssue.waktuMulai || existingMeta.waktuMulai || undefined,
      waktuSelesai: currentIssue.waktuSelesai || existingMeta.waktuSelesai || undefined,
      spkDibuatOleh: currentIssue.spkDibuatOleh || existingMeta.spkDibuatOleh || undefined,
      spkDiperiksaOleh: currentIssue.spkDiperiksaOleh || existingMeta.spkDiperiksaOleh || undefined,
      spkDiterimaOleh: currentIssue.spkDiterimaOleh || existingMeta.spkDiterimaOleh || undefined,
      spkDiketahuiOleh: currentIssue.spkDiketahuiOleh || existingMeta.spkDiketahuiOleh || undefined,
    };
    const encodedNotes = encodeFormMeta<PlanFormMeta>(currentIssue.notes, mergedMeta);
    issueSpkMut.mutate({
      id: plan.id,
      p: {
        operatorId: currentIssue.operatorId || null,
        machineLine: currentIssue.machineLine || null,
        notes: encodedNotes,
      },
    });
  };

  const openCreate = () => {
    setSelectedPlan(null);
    setEditingId(null);
    setDraft(emptyDraft());
    setWorksheetMode('create');
  };

  const openEdit = (p: ProductionPlan) => {
    const { text, meta } = parsePlanNotes(p);
    setSelectedPlan(p);
    setEditingId(p.id);
    setDraft({
      itemId: p.itemId || '',
      targetQty: p.targetQty,
      planDate: p.planDate || todayStr(),
      scheduledEndDate: p.scheduledEndDate || '',
      machineLine: p.machineLine || '',
      operatorId: p.operatorId || '',
      notes: text,
      bomRows: buildBomRowsFromPlan(p, meta),

      periode: meta.periode || (p.planDate ? p.planDate.slice(0, 7) : currentPeriodeStr()),
      noIo: meta.noIo || '',
      customer: meta.customer || '',
      area: meta.area || '',
      ukuranOrder: meta.ukuranOrder || '',
      noLot: meta.noLot || '',
      aktualProduksi: meta.aktualProduksi || '',
      bahanBakuUkuranQty: meta.bahanBakuUkuranQty || '',
      bahanBakuJumbo: meta.bahanBakuJumbo || '',
      planDibuatOleh: meta.planDibuatOleh || '',
      planDiterimaOleh: meta.planDiterimaOleh || '',

      namaProses: meta.namaProses || '',
      waktuMulai: meta.waktuMulai || '',
      waktuSelesai: meta.waktuSelesai || '',
      fgUkuran: meta.fgUkuran || '',
      fgJumlahPerBahan: meta.fgJumlahPerBahan || '',
      fgTotal: meta.fgTotal || '',
      sisaUkuran: meta.sisaUkuran || '',
      sisaOk: meta.sisaOk || '',
      sisaNg: meta.sisaNg || '',
      actualFgOk: meta.actualFgOk || '',
      actualFgNg: meta.actualFgNg || '',
      spkDibuatOleh: meta.spkDibuatOleh || '',
      spkDiperiksaOleh: meta.spkDiperiksaOleh || '',
      spkDiterimaOleh: meta.spkDiterimaOleh || '',
      spkDiketahuiOleh: meta.spkDiketahuiOleh || '',
    });
    setWorksheetMode('edit');
  };

  const openDetail = (p: ProductionPlan) => {
    setSelectedPlan(p);
    setEditingId(null);
    setIssueDraft(initIssueDraftFromPlan(p));
    setWorksheetMode('detail');
  };

  const handleSave = () => {
    if (!draft.itemId) return toast.error('Produk/Item Finish Good wajib dipilih');
    if (!draft.targetQty || draft.targetQty <= 0) return toast.error('Quantity Order (Target Qty) harus > 0');

    const validAllocRows = draft.bomRows.filter(
      (r) => r.stockInventoryId && Number(r.requiredQty) > 0
    );
    const extraMaterialRows = draft.bomRows.filter(
      (r) =>
        !r.stockInventoryId &&
        (r.materialName.trim() || r.specSize.trim() || r.note.trim() || Number(r.requiredQty) > 0)
    );

    const bomAllocations: BOMAllocationItem[] = validAllocRows.map((r) => ({
      stockInventoryId: r.stockInventoryId,
      itemId: r.itemId || null,
      lotNumber: r.lotNumber || null,
      requiredQty: Number(r.requiredQty),
    }));

    const bomMeta: SpkMaterialRowMeta[] = validAllocRows.map((r) => ({
      category: r.category,
      ...(r.specSize.trim() ? { specSize: r.specSize.trim() } : {}),
      ...(r.unit.trim() ? { unit: r.unit.trim() } : {}),
      ...(r.note.trim() ? { note: r.note.trim() } : {}),
    }));

    const spkExtraMaterials: SpkExtraMaterialRow[] = extraMaterialRows.map((r) => ({
      category: r.category,
      materialName: r.materialName.trim(),
      ...(r.specSize.trim() ? { specSize: r.specSize.trim() } : {}),
      requiredQty: Number(r.requiredQty) || 0,
      ...(r.unit.trim() ? { unit: r.unit.trim() } : {}),
      ...(r.note.trim() ? { note: r.note.trim() } : {}),
    }));

    const meta: Partial<PlanFormMeta> = {
      periode: draft.periode.trim(),
      noIo: draft.noIo.trim(),
      customer: draft.customer.trim(),
      area: draft.area.trim(),
      ukuranOrder: draft.ukuranOrder.trim(),
      noLot: draft.noLot.trim(),
      aktualProduksi: draft.aktualProduksi.trim(),
      bahanBakuUkuranQty: draft.bahanBakuUkuranQty.trim(),
      bahanBakuJumbo: draft.bahanBakuJumbo.trim(),
      planDibuatOleh: draft.planDibuatOleh.trim(),
      planDiterimaOleh: draft.planDiterimaOleh.trim(),

      namaProses: draft.namaProses.trim(),
      waktuMulai: draft.waktuMulai.trim(),
      waktuSelesai: draft.waktuSelesai.trim(),
      fgUkuran: draft.fgUkuran.trim(),
      fgJumlahPerBahan: draft.fgJumlahPerBahan.trim(),
      fgTotal: draft.fgTotal.trim(),
      sisaUkuran: draft.sisaUkuran.trim(),
      sisaOk: draft.sisaOk.trim(),
      sisaNg: draft.sisaNg.trim(),
      actualFgOk: draft.actualFgOk.trim(),
      actualFgNg: draft.actualFgNg.trim(),
      bomMeta,
      spkExtraMaterials,
      spkDibuatOleh: draft.spkDibuatOleh.trim(),
      spkDiperiksaOleh: draft.spkDiperiksaOleh.trim(),
      spkDiterimaOleh: draft.spkDiterimaOleh.trim(),
      spkDiketahuiOleh: draft.spkDiketahuiOleh.trim(),
    };

    const payload: ProductionPlanPayload = {
      itemId: draft.itemId,
      targetQty: Number(draft.targetQty),
      planDate: draft.planDate,
      scheduledEndDate: draft.scheduledEndDate || null,
      machineLine: draft.machineLine || null,
      operatorId: draft.operatorId || null,
      notes: encodeFormMeta<PlanFormMeta>(draft.notes, meta),
      bomAllocations,
    };

    if (editingId) updateMut.mutate({ id: editingId, p: payload });
    else createMut.mutate(payload);
  };

  const addBomRowForCategory = (category: SpkMaterialCategory) => {
    setDraft((prev) => ({
      ...prev,
      bomRows: [
        ...prev.bomRows,
        {
          category,
          stockInventoryId: '',
          itemId: null,
          lotNumber: null,
          materialName: '',
          specSize: '',
          requiredQty: 1,
          unit: '',
          note: '',
        },
      ],
    }));
  };

  const updateBomRow = (globalIdx: number, patch: Partial<BomDraftRow>) => {
    setDraft((prev) => ({
      ...prev,
      bomRows: prev.bomRows.map((row, i) => (i === globalIdx ? { ...row, ...patch } : row)),
    }));
  };

  const removeBomRow = (globalIdx: number) => {
    setDraft((prev) => ({
      ...prev,
      bomRows: prev.bomRows.filter((_, i) => i !== globalIdx),
    }));
  };

  const getStatusBadge = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'COMPLETED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
          COMPLETED
        </span>
      );
    if (s === 'IN_PROGRESS')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
          IN_PROGRESS
        </span>
      );
    if (s === 'SPK_ISSUED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold">
          SPK_ISSUED
        </span>
      );
    if (s === 'CANCELLED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600 text-xs font-bold">
          CANCELLED
        </span>
      );
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
        PLANNED
      </span>
    );
  };

  const totalTargetQty = useMemo(
    () => plans.reduce((acc, p) => acc + (Number(p.targetQty) || 0), 0),
    [plans]
  );
  const totalGoodQty = useMemo(
    () => plans.reduce((acc, p) => acc + (Number(p.accumulatedGoodQty) || 0), 0),
    [plans]
  );
  const totalNgQty = useMemo(
    () => plans.reduce((acc, p) => acc + (Number(p.accumulatedNgQty) || 0), 0),
    [plans]
  );

  // Official RM-PPIC-102 (Rev.2-010920) & RM-PPIC-101 (SPK) Excel columns & CSV export
  const excelColumns: ExcelColumn<ProductionPlan>[] = useMemo(
    () => [
      {
        key: 'periode',
        header: 'Periode',
        mono: true,
        minWidth: 'min-w-[95px]',
        getValue: (r) => parsePlanNotes(r).meta.periode || (r.planDate ? r.planDate.slice(0, 7) : '-'),
      },
      {
        key: 'planNumber',
        header: 'Nomor Plan',
        mono: true,
        minWidth: 'min-w-[135px]',
        getValue: (r) => r.planNumber || '-',
      },
      {
        key: 'spkNumber',
        header: 'Nomor SPK',
        mono: true,
        minWidth: 'min-w-[145px]',
        getValue: (r) => r.spkNumber,
      },
      {
        key: 'planDate',
        header: 'Tgl Mulai',
        mono: true,
        minWidth: 'min-w-[105px]',
        getValue: (r) => r.planDate || '-',
      },
      {
        key: 'scheduledEndDate',
        header: 'Jadwal Kirim',
        mono: true,
        minWidth: 'min-w-[105px]',
        getValue: (r) => r.scheduledEndDate || '-',
      },
      {
        key: 'noIo',
        header: 'No. IO',
        mono: true,
        minWidth: 'min-w-[115px]',
        getValue: (r) => parsePlanNotes(r).meta.noIo || '-',
      },
      {
        key: 'customer',
        header: 'Customer',
        minWidth: 'min-w-[150px]',
        getValue: (r) => parsePlanNotes(r).meta.customer || '-',
      },
      {
        key: 'area',
        header: 'Area',
        minWidth: 'min-w-[100px]',
        getValue: (r) => parsePlanNotes(r).meta.area || '-',
      },
      {
        key: 'itemCode',
        header: 'Kode Barang',
        mono: true,
        minWidth: 'min-w-[115px]',
        getValue: (r) => r.itemCode || '-',
      },
      {
        key: 'itemName',
        header: 'Nama Barang',
        minWidth: 'min-w-[190px]',
        getValue: (r) => r.itemName || '-',
      },
      {
        key: 'ukuranOrder',
        header: 'Ukuran Order',
        minWidth: 'min-w-[125px]',
        getValue: (r) => parsePlanNotes(r).meta.ukuranOrder || '-',
      },
      {
        key: 'targetQty',
        header: 'Qty Order (Target)',
        align: 'right',
        mono: true,
        minWidth: 'min-w-[115px]',
        getValue: (r) => r.targetQty,
        footer: totalTargetQty.toLocaleString('id-ID'),
      },
      {
        key: 'noLot',
        header: 'No. Lot',
        mono: true,
        minWidth: 'min-w-[115px]',
        getValue: (r) => parsePlanNotes(r).meta.noLot || '-',
      },
      {
        key: 'aktualProduksi',
        header: 'Aktual Produksi',
        minWidth: 'min-w-[120px]',
        getValue: (r) => parsePlanNotes(r).meta.aktualProduksi || '-',
      },
      {
        key: 'bahanBakuUkuranQty',
        header: 'BB: Ukuran & Qty',
        minWidth: 'min-w-[140px]',
        getValue: (r) => parsePlanNotes(r).meta.bahanBakuUkuranQty || '-',
      },
      {
        key: 'bahanBakuJumbo',
        header: 'BB: Jumbo',
        minWidth: 'min-w-[110px]',
        getValue: (r) => parsePlanNotes(r).meta.bahanBakuJumbo || '-',
      },
      {
        key: 'namaProses',
        header: 'Nama Proses (SPK)',
        minWidth: 'min-w-[135px]',
        getValue: (r) => parsePlanNotes(r).meta.namaProses || '-',
      },
      {
        key: 'machineLine',
        header: 'Mesin / Line',
        minWidth: 'min-w-[125px]',
        getValue: (r) => r.machineLine || '-',
      },
      {
        key: 'operatorName',
        header: 'Operator',
        minWidth: 'min-w-[130px]',
        getValue: (r) => r.operatorName || '-',
      },
      {
        key: 'waktuPengerjaan',
        header: 'Waktu Pengerjaan',
        mono: true,
        minWidth: 'min-w-[130px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          if (!meta.waktuMulai && !meta.waktuSelesai) return '-';
          return `${meta.waktuMulai || '?'} - ${meta.waktuSelesai || '?'}`;
        },
      },
      {
        key: 'fgSpec',
        header: 'Barang Jadi (Uk / Jml / Tot)',
        minWidth: 'min-w-[165px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          const parts = [meta.fgUkuran, meta.fgJumlahPerBahan, meta.fgTotal].filter(Boolean);
          return parts.length > 0 ? parts.join(' / ') : '-';
        },
      },
      {
        key: 'sisaBahan',
        header: 'Sisa BB (Uk / OK / NG)',
        minWidth: 'min-w-[155px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          const parts = [
            meta.sisaUkuran ? `Uk:${meta.sisaUkuran}` : '',
            meta.sisaOk ? `OK:${meta.sisaOk}` : '',
            meta.sisaNg ? `NG:${meta.sisaNg}` : '',
          ].filter(Boolean);
          return parts.length > 0 ? parts.join(' · ') : '-';
        },
      },
      {
        key: 'accumulatedGoodQty',
        header: 'Actual FG OK',
        align: 'right',
        mono: true,
        minWidth: 'min-w-[105px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          return meta.actualFgOk ? `${r.accumulatedGoodQty} (SPK: ${meta.actualFgOk})` : r.accumulatedGoodQty;
        },
        render: (r) => {
          const { meta } = parsePlanNotes(r);
          return (
            <span className="font-bold text-emerald-700">
              {r.accumulatedGoodQty}
              {meta.actualFgOk ? (
                <span className="text-[11px] font-normal text-slate-500 ml-1">
                  ({meta.actualFgOk})
                </span>
              ) : null}
            </span>
          );
        },
        footer: <span className="text-emerald-700">{totalGoodQty.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'accumulatedNgQty',
        header: 'Actual FG NG',
        align: 'right',
        mono: true,
        minWidth: 'min-w-[105px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          return meta.actualFgNg ? `${r.accumulatedNgQty} (SPK: ${meta.actualFgNg})` : r.accumulatedNgQty;
        },
        render: (r) => {
          const { meta } = parsePlanNotes(r);
          return (
            <span className="font-bold text-rose-600">
              {r.accumulatedNgQty}
              {meta.actualFgNg ? (
                <span className="text-[11px] font-normal text-slate-500 ml-1">
                  ({meta.actualFgNg})
                </span>
              ) : null}
            </span>
          );
        },
        footer: <span className="text-rose-600">{totalNgQty.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'bomCount',
        header: 'Alokasi Material',
        align: 'center',
        mono: true,
        minWidth: 'min-w-[105px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          return (r.bomAllocations?.length || 0) + (meta.spkExtraMaterials?.length || 0);
        },
      },
      {
        key: 'status',
        header: 'Status Produksi',
        align: 'center',
        minWidth: 'min-w-[115px]',
        getValue: (r) => r.status,
        render: (r) => getStatusBadge(r.status),
      },
      {
        key: 'planSignOff',
        header: 'PPIC / Produksi (102)',
        minWidth: 'min-w-[155px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          if (!meta.planDibuatOleh && !meta.planDiterimaOleh) return '-';
          return `${meta.planDibuatOleh || '-'} / ${meta.planDiterimaOleh || '-'}`;
        },
      },
      {
        key: 'spkSignOff',
        header: 'Sign-Off SPK (101)',
        minWidth: 'min-w-[185px]',
        getValue: (r) => {
          const { meta } = parsePlanNotes(r);
          const vals = [
            meta.spkDibuatOleh,
            meta.spkDiperiksaOleh,
            meta.spkDiterimaOleh,
            meta.spkDiketahuiOleh,
          ];
          if (!vals.some(Boolean)) return '-';
          return vals.map((v) => v || '-').join(' / ');
        },
      },
      {
        key: 'notes',
        header: 'Keterangan',
        minWidth: 'min-w-[180px]',
        getValue: (r) => parsePlanNotes(r).text || '-',
      },
    ],
    [totalTargetQty, totalGoodQty, totalNgQty]
  );

  // ─── EXCEL WORKSHEET VIEW (CREATE / EDIT / DETAIL) ─────────────────────────
  if (worksheetMode !== 'list') {
    const isReadOnly = worksheetMode === 'detail';
    const isVoid = selectedPlan?.status === 'CANCELLED';
    const detailParsed = parsePlanNotes(selectedPlan);
    const detailMeta = detailParsed.meta;
    const detailPlainNotes = detailParsed.text;
    const detailBomRows = selectedPlan ? buildBomRowsFromPlan(selectedPlan, detailMeta) : [];
    const activeBomRows = isReadOnly ? detailBomRows : draft.bomRows;

    return (
      <>
        <ExcelWorksheetShell
          onBack={() => {
            setWorksheetMode('list');
            setSelectedPlan(null);
            setEditingId(null);
          }}
          docTitle={
            worksheetMode === 'create'
              ? 'AUTO-PLAN / SPK BARU'
              : selectedPlan?.spkNumber || selectedPlan?.planNumber || 'PRODUCTION PLAN'
          }
          badge={
            worksheetMode === 'create' ? (
              <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                BARU
              </span>
            ) : (
              getStatusBadge(selectedPlan?.status || 'PLANNED')
            )
          }
          formCode="RM-PPIC-102 (Rev.2-010920) & RM-PPIC-101 (SPK)"
          sheetTitle={
            worksheetMode === 'create'
              ? 'Lembar Kerja Production Plan (RM-PPIC-102) & SPK (RM-PPIC-101)'
              : worksheetMode === 'edit'
              ? 'Edit Production Plan (RM-PPIC-102) & SPK (RM-PPIC-101)'
              : 'Detail Production Plan (RM-PPIC-102) & Surat Perintah Kerja (RM-PPIC-101)'
          }
          modeHint={isReadOnly ? 'MODE: READ-ONLY' : 'MODE: EXCEL ENTRY'}
          actions={
            isReadOnly && selectedPlan ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    printProductionHtmlReport(`/production/plans/${selectedPlan.id}/print`).catch(
                      (e) => toast.error(e?.message || 'Gagal mencetak SPK')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" /> Cetak SPK
                </button>
                {canWritePlan && selectedPlan.status !== 'COMPLETED' && !isVoid && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedPlan)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Pencil className="w-4 h-4" /> Edit Plan
                  </button>
                )}
                {canWritePlan && !isVoid && (
                  <button
                    type="button"
                    onClick={() => setVoidTarget(selectedPlan)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" /> Batalkan
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={createMut.isPending || updateMut.isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="w-4 h-4" /> Simpan Plan &amp; SPK
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorksheetMode('list');
                    setSelectedPlan(null);
                    setEditingId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <X className="w-4 h-4" /> Batal
                </button>
              </>
            )
          }
        >
          {/* ══════════════════════════════════════════════════════════════════
              SECTION 1: RM-PPIC-102 PRODUCTION PLAN (Rev.2-010920)
             ══════════════════════════════════════════════════════════════════ */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                1. PRODUCTION PLAN — PT ST. MORITA (RM-PPIC-102 Rev.2-010920)
              </div>
              <span className="text-[11px] font-mono text-slate-400">FORM RM-PPIC-102</span>
            </div>

            {/* 1A. Header & Schedule */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-40`}>Periode</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailMeta.periode ||
                            (selectedPlan?.planDate ? selectedPlan.planDate.slice(0, 7) : '-')}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 2026-12 / Des 2026"
                          value={draft.periode}
                          onChange={(e) => setDraft({ ...draft, periode: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-40`}>Nomor Plan</td>
                    <td className={EXCEL_CELL.value}>
                      <div className={`${EXCEL_CELL.readValue} font-mono text-slate-600`}>
                        {selectedPlan?.planNumber || '(Auto-Generate)'}
                      </div>
                    </td>
                    <td className={`${EXCEL_CELL.label} w-40`}>Nomor SPK</td>
                    <td className={EXCEL_CELL.value}>
                      <div className={`${EXCEL_CELL.readValue} font-mono font-bold text-slate-800`}>
                        {selectedPlan?.spkNumber || '(Auto-Generate)'}
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Tanggal Mulai *</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {selectedPlan?.planDate || '-'}
                        </div>
                      ) : (
                        <input
                          type="date"
                          value={draft.planDate}
                          onChange={(e) => setDraft({ ...draft, planDate: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Jadwal Kirim (Est. Selesai)</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {selectedPlan?.scheduledEndDate || '-'}
                        </div>
                      ) : (
                        <input
                          type="date"
                          value={draft.scheduledEndDate}
                          onChange={(e) =>
                            setDraft({ ...draft, scheduledEndDate: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Status Produksi</td>
                    <td className={EXCEL_CELL.value}>
                      <div className={EXCEL_CELL.readValue}>
                        {getStatusBadge(selectedPlan?.status || 'PLANNED')}
                      </div>
                    </td>
                  </tr>

                  {/* 1B. Order & Customer */}
                  <tr>
                    <td className={EXCEL_CELL.label}>No. IO</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailMeta.noIo || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nomor Incoming Order (IO)"
                          value={draft.noIo}
                          onChange={(e) => setDraft({ ...draft, noIo: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Customer</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {detailMeta.customer || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Customer"
                          value={draft.customer}
                          onChange={(e) => setDraft({ ...draft, customer: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Area</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{detailMeta.area || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Area / Wilayah Kirim"
                          value={draft.area}
                          onChange={(e) => setDraft({ ...draft, area: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>

                  <tr>
                    <td className={EXCEL_CELL.label}>Kode &amp; Nama Barang (FG) *</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {selectedPlan?.itemCode ? (
                            <span className="font-mono text-slate-500 mr-1.5">
                              [{selectedPlan.itemCode}]
                            </span>
                          ) : null}
                          {selectedPlan?.itemName || '-'}
                        </div>
                      ) : (
                        <select
                          value={draft.itemId}
                          onChange={(e) => setDraft({ ...draft, itemId: e.target.value })}
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih Kode &amp; Nama Barang (Finish Good) --</option>
                          {mdmItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.code ? `[${it.code}] ` : ''}
                              {it.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Ukuran Order</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{detailMeta.ukuranOrder || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 48mm x 50m"
                          value={draft.ukuranOrder}
                          onChange={(e) => setDraft({ ...draft, ukuranOrder: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>

                  <tr>
                    <td className={EXCEL_CELL.label}>Quantity Order (Target Qty) *</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                          {selectedPlan?.targetQty}{' '}
                          <span className="text-xs font-normal text-slate-500 ml-1">
                            (Good:{' '}
                            <strong className="text-emerald-700">
                              {selectedPlan?.accumulatedGoodQty}
                            </strong>{' '}
                            · NG:{' '}
                            <strong className="text-rose-600">
                              {selectedPlan?.accumulatedNgQty}
                            </strong>
                            )
                          </span>
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={1}
                          value={draft.targetQty}
                          onChange={(e) =>
                            setDraft({ ...draft, targetQty: Number(e.target.value) })
                          }
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>No. Lot</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailMeta.noLot || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nomor Lot Produksi"
                          value={draft.noLot}
                          onChange={(e) => setDraft({ ...draft, noLot: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Aktual Produksi</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailMeta.aktualProduksi || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Aktual Produksi"
                          value={draft.aktualProduksi}
                          onChange={(e) =>
                            setDraft({ ...draft, aktualProduksi: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>

                  {/* Bahan Baku Dibutuhkan */}
                  <tr>
                    <td className={EXCEL_CELL.label}>BB Dibutuhkan: Ukuran &amp; Qty</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailMeta.bahanBakuUkuranQty || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 1280mm x 4000m — 2 Roll"
                          value={draft.bahanBakuUkuranQty}
                          onChange={(e) =>
                            setDraft({ ...draft, bahanBakuUkuranQty: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>BB Dibutuhkan: Jumbo</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailMeta.bahanBakuJumbo || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Qty / Kode Jumbo Roll"
                          value={draft.bahanBakuJumbo}
                          onChange={(e) =>
                            setDraft({ ...draft, bahanBakuJumbo: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>

                  <tr>
                    <td className={EXCEL_CELL.label}>Keterangan</td>
                    <td className={EXCEL_CELL.value} colSpan={5}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{detailPlainNotes || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Keterangan Production Plan / Instruksi Khusus..."
                          value={draft.notes}
                          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 1C. RM-PPIC-102 Sign-off Footer */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[11px] font-bold uppercase text-slate-600">
                    <th className="border border-slate-300 px-3 py-1.5 text-center w-1/2">
                      Dibuat Oleh (PPIC)
                    </th>
                    <th className="border border-slate-300 px-3 py-1.5 text-center w-1/2">
                      Diterima Oleh (Produksi)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-semibold`}>
                          {detailMeta.planDibuatOleh || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Staff PPIC"
                          value={draft.planDibuatOleh}
                          onChange={(e) =>
                            setDraft({ ...draft, planDibuatOleh: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-semibold`}>
                          {detailMeta.planDiterimaOleh || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Penerima (Produksi)"
                          value={draft.planDiterimaOleh}
                          onChange={(e) =>
                            setDraft({ ...draft, planDiterimaOleh: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 2: RM-PPIC-101 SURAT PERINTAH KERJA (SPK)
             ══════════════════════════════════════════════════════════════════ */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                2. SURAT PERINTAH KERJA / SPK — PT ST. MORITA (RM-PPIC-101)
              </div>
              <span className="text-[11px] font-mono text-indigo-500">FORM RM-PPIC-101</span>
            </div>

            {/* 2A. Proses, Operator, Mesin, Waktu, Barang Jadi, Sisa BB, Actual FG */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-40`}>Nama Proses</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {detailMeta.namaProses || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: Slitting / Rewinding / Die-Cut"
                          value={draft.namaProses}
                          onChange={(e) => setDraft({ ...draft, namaProses: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-40`}>Mesin / Line</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {selectedPlan?.machineLine || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: Slitter 01"
                          value={draft.machineLine}
                          onChange={(e) => setDraft({ ...draft, machineLine: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-40`}>Operator</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {selectedPlan?.operatorName || '-'}
                        </div>
                      ) : (
                        <select
                          value={draft.operatorId}
                          onChange={(e) => setDraft({ ...draft, operatorId: e.target.value })}
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih Operator --</option>
                          {operators.map((op) => (
                            <option key={op.id} value={op.id}>
                              {op.fullName}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>

                  <tr>
                    <td className={EXCEL_CELL.label}>Waktu Pengerjaan (Mulai)</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailMeta.waktuMulai || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 08:00"
                          value={draft.waktuMulai}
                          onChange={(e) => setDraft({ ...draft, waktuMulai: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Waktu Pengerjaan (Selesai)</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailMeta.waktuSelesai || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 16:30"
                          value={draft.waktuSelesai}
                          onChange={(e) => setDraft({ ...draft, waktuSelesai: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Status SPK</td>
                    <td className={EXCEL_CELL.value}>
                      <div className={EXCEL_CELL.readValue}>
                        {selectedPlan?.spkIssued ? (
                          <span className="text-xs font-bold text-indigo-700">
                            TERBIT
                            {selectedPlan.spkIssuedAt
                              ? ` (${selectedPlan.spkIssuedAt.slice(0, 10)})`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Belum Diterbitkan</span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Barang Jadi */}
                  <tr>
                    <td className={EXCEL_CELL.label}>Barang Jadi: Ukuran</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{detailMeta.fgUkuran || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Ukuran FG"
                          value={draft.fgUkuran}
                          onChange={(e) => setDraft({ ...draft, fgUkuran: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Barang Jadi: Jml / Bahan Baku</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailMeta.fgJumlahPerBahan || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Jml per Bahan Baku"
                          value={draft.fgJumlahPerBahan}
                          onChange={(e) =>
                            setDraft({ ...draft, fgJumlahPerBahan: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Barang Jadi: Total</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                          {detailMeta.fgTotal || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Total FG"
                          value={draft.fgTotal}
                          onChange={(e) => setDraft({ ...draft, fgTotal: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                  </tr>

                  {/* Sisa Bahan Baku */}
                  <tr>
                    <td className={EXCEL_CELL.label}>Sisa Bahan Baku: Ukuran</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{detailMeta.sisaUkuran || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Ukuran Sisa BB"
                          value={draft.sisaUkuran}
                          onChange={(e) => setDraft({ ...draft, sisaUkuran: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Sisa Bahan Baku: OK</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono text-emerald-700`}>
                          {detailMeta.sisaOk || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Sisa BB OK"
                          value={draft.sisaOk}
                          onChange={(e) => setDraft({ ...draft, sisaOk: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Sisa Bahan Baku: NG</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono text-rose-600`}>
                          {detailMeta.sisaNg || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Sisa BB NG"
                          value={draft.sisaNg}
                          onChange={(e) => setDraft({ ...draft, sisaNg: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                  </tr>

                  {/* Jumlah Actual FG */}
                  <tr>
                    <td className={EXCEL_CELL.label}>Jumlah Actual FG: OK</td>
                    <td className={EXCEL_CELL.value} colSpan={2}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold text-emerald-700`}>
                          {detailMeta.actualFgOk || selectedPlan?.accumulatedGoodQty || 0}
                          {detailMeta.actualFgOk && selectedPlan ? (
                            <span className="text-xs font-normal text-slate-400 ml-2">
                              (Sistem Output Good: {selectedPlan.accumulatedGoodQty})
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Jumlah Actual FG OK"
                          value={draft.actualFgOk}
                          onChange={(e) => setDraft({ ...draft, actualFgOk: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Jumlah Actual FG: NG</td>
                    <td className={EXCEL_CELL.value} colSpan={2}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold text-rose-600`}>
                          {detailMeta.actualFgNg || selectedPlan?.accumulatedNgQty || 0}
                          {detailMeta.actualFgNg && selectedPlan ? (
                            <span className="text-xs font-normal text-slate-400 ml-2">
                              (Sistem Output NG: {selectedPlan.accumulatedNgQty})
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Jumlah Actual FG NG"
                          value={draft.actualFgNg}
                          onChange={(e) => setDraft({ ...draft, actualFgNg: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 2B. Categorized Material Allocations (A. BAHAN BAKU, B. KARTON BOX, C. PLASTIK, D. PAPER CORE) */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <ShieldAlert className="w-4 h-4 text-emerald-600" />
                  <span>
                    Alokasi Material SPK (Hanya Batch AVAILABLE — Anti-HOLD 4.5.3)
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-xs font-bold text-slate-700 uppercase">
                      <th className="border border-slate-300 px-3 py-2 text-center w-12">No</th>
                      <th className="border border-slate-300 px-3 py-2 text-left min-w-[260px]">
                        Batch Stok AVAILABLE / Nama Material
                      </th>
                      <th className="border border-slate-300 px-3 py-2 text-left min-w-[140px]">
                        Ukuran / Spec
                      </th>
                      <th className="border border-slate-300 px-3 py-2 text-right w-28">Qty</th>
                      <th className="border border-slate-300 px-3 py-2 text-left w-24">Satuan</th>
                      <th className="border border-slate-300 px-3 py-2 text-left min-w-[140px]">
                        Keterangan
                      </th>
                      {!isReadOnly && (
                        <th className="border border-slate-300 px-3 py-2 text-center w-14">
                          Hapus
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {SPK_MATERIAL_CATEGORIES.map((cat) => {
                      const indexedRows = activeBomRows
                        .map((row, globalIdx) => ({ row, globalIdx }))
                        .filter(({ row }) => row.category === cat.key);

                      return (
                        <React.Fragment key={cat.key}>
                          <tr className="bg-indigo-50/70">
                            <td
                              colSpan={isReadOnly ? 6 : 7}
                              className="border border-slate-300 px-3 py-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-indigo-900 tracking-wide">
                                  {cat.label}{' '}
                                  <span className="font-normal text-indigo-600">
                                    ({indexedRows.length} baris)
                                  </span>
                                </span>
                                {!isReadOnly && (
                                  <button
                                    type="button"
                                    onClick={() => addBomRowForCategory(cat.key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                  >
                                    <Plus className="w-3 h-3" /> Tambah {cat.code}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {indexedRows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={isReadOnly ? 6 : 7}
                                className="border border-slate-300 px-3 py-2.5 text-center text-xs text-slate-400 italic"
                              >
                                {isReadOnly
                                  ? `Tidak ada alokasi pada ${cat.label}.`
                                  : `Klik "+ Tambah ${cat.code}" untuk menambah item ${cat.label}.`}
                              </td>
                            </tr>
                          ) : (
                            indexedRows.map(({ row, globalIdx }, localIdx) => {
                              const matchedStock = row.stockInventoryId
                                ? stockById.get(row.stockInventoryId)
                                : undefined;

                              if (isReadOnly) {
                                return (
                                  <tr key={`${cat.key}-${globalIdx}`}>
                                    <td className="border border-slate-300 px-3 py-2 text-center font-mono text-xs text-slate-500 bg-slate-50">
                                      {localIdx + 1}
                                    </td>
                                    <td className="border border-slate-300 px-3 py-2 text-sm">
                                      {row.stockInventoryId ? (
                                        <div>
                                          <span className="font-mono font-semibold text-slate-800">
                                            {row.lotNumber ||
                                              matchedStock?.lotNumber ||
                                              row.stockInventoryId}
                                          </span>
                                          {matchedStock?.itemName ? (
                                            <span className="text-slate-600 ml-1.5">
                                              — {matchedStock.itemName}
                                            </span>
                                          ) : null}
                                        </div>
                                      ) : (
                                        <span className="text-slate-700">
                                          {row.materialName || '-'}
                                        </span>
                                      )}
                                    </td>
                                    <td className="border border-slate-300 px-3 py-2 text-sm">
                                      {row.specSize || '-'}
                                    </td>
                                    <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold text-sm">
                                      {row.requiredQty}
                                    </td>
                                    <td className="border border-slate-300 px-3 py-2 text-sm">
                                      {row.unit || matchedStock?.unit || '-'}
                                    </td>
                                    <td className="border border-slate-300 px-3 py-2 text-sm text-slate-600">
                                      {row.note || '-'}
                                    </td>
                                  </tr>
                                );
                              }

                              return (
                                <tr key={`${cat.key}-${globalIdx}`}>
                                  <td className="border border-slate-300 px-3 py-2 text-center font-mono text-xs text-slate-500 bg-slate-50">
                                    {localIdx + 1}
                                  </td>
                                  <td className={EXCEL_CELL.value}>
                                    <div className="space-y-1 p-1">
                                      <select
                                        value={row.stockInventoryId}
                                        onChange={(e) => {
                                          const st = availableStocks.find(
                                            (s) => s.id === e.target.value
                                          );
                                          updateBomRow(globalIdx, {
                                            stockInventoryId: e.target.value,
                                            itemId: st?.itemId || null,
                                            lotNumber: st?.lotNumber || null,
                                            unit: row.unit || st?.unit || '',
                                          });
                                        }}
                                        className={EXCEL_CELL.input}
                                      >
                                        <option value="">
                                          -- Pilih Batch Stok AVAILABLE (Anti-HOLD 4.5.3) --
                                        </option>
                                        {availableStocks.map((st) => (
                                          <option key={st.id} value={st.id}>
                                            [{st.lotNumber}] {st.itemName} — Stok: {st.qty}{' '}
                                            {st.unit || ''}
                                          </option>
                                        ))}
                                      </select>
                                      {!row.stockInventoryId && (
                                        <input
                                          type="text"
                                          placeholder="Atau ketik nama material manual (non-batch)"
                                          value={row.materialName}
                                          onChange={(e) =>
                                            updateBomRow(globalIdx, {
                                              materialName: e.target.value,
                                            })
                                          }
                                          className="w-full px-2 py-1 text-xs border border-dashed border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none"
                                        />
                                      )}
                                    </div>
                                  </td>
                                  <td className={EXCEL_CELL.value}>
                                    <input
                                      type="text"
                                      placeholder="Ukuran / Spec"
                                      value={row.specSize}
                                      onChange={(e) =>
                                        updateBomRow(globalIdx, { specSize: e.target.value })
                                      }
                                      className={EXCEL_CELL.input}
                                    />
                                  </td>
                                  <td className={EXCEL_CELL.value}>
                                    <input
                                      type="number"
                                      min={0}
                                      value={row.requiredQty}
                                      onChange={(e) =>
                                        updateBomRow(globalIdx, {
                                          requiredQty: Number(e.target.value),
                                        })
                                      }
                                      className={`${EXCEL_CELL.input} font-mono text-right`}
                                    />
                                  </td>
                                  <td className={EXCEL_CELL.value}>
                                    <input
                                      type="text"
                                      placeholder="Roll/Pcs"
                                      value={row.unit}
                                      onChange={(e) =>
                                        updateBomRow(globalIdx, { unit: e.target.value })
                                      }
                                      className={EXCEL_CELL.input}
                                    />
                                  </td>
                                  <td className={EXCEL_CELL.value}>
                                    <input
                                      type="text"
                                      placeholder="Catatan..."
                                      value={row.note}
                                      onChange={(e) =>
                                        updateBomRow(globalIdx, { note: e.target.value })
                                      }
                                      className={EXCEL_CELL.input}
                                    />
                                  </td>
                                  <td className="border border-slate-300 px-2 py-1 text-center">
                                    <button
                                      type="button"
                                      onClick={() => removeBomRow(globalIdx)}
                                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2C. RM-PPIC-101 SPK Sign-off Footer */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[11px] font-bold uppercase text-slate-600">
                    <th className="border border-slate-300 px-3 py-1.5 text-center w-1/4">
                      Dibuat Oleh (Admin Produksi)
                    </th>
                    <th className="border border-slate-300 px-3 py-1.5 text-center w-1/4">
                      Diperiksa Oleh (Leader Produksi)
                    </th>
                    <th className="border border-slate-300 px-3 py-1.5 text-center w-1/4">
                      Diterima Oleh (Produksi)
                    </th>
                    <th className="border border-slate-300 px-3 py-1.5 text-center w-1/4">
                      Diketahui Oleh (QC)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-semibold`}>
                          {detailMeta.spkDibuatOleh || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Admin Produksi"
                          value={draft.spkDibuatOleh}
                          onChange={(e) =>
                            setDraft({ ...draft, spkDibuatOleh: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-semibold`}>
                          {detailMeta.spkDiperiksaOleh || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Leader Produksi"
                          value={draft.spkDiperiksaOleh}
                          onChange={(e) =>
                            setDraft({ ...draft, spkDiperiksaOleh: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-semibold`}>
                          {detailMeta.spkDiterimaOleh || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Produksi"
                          value={draft.spkDiterimaOleh}
                          onChange={(e) =>
                            setDraft({ ...draft, spkDiterimaOleh: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-semibold`}>
                          {detailMeta.spkDiketahuiOleh || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="QC"
                          value={draft.spkDiketahuiOleh}
                          onChange={(e) =>
                            setDraft({ ...draft, spkDiketahuiOleh: e.target.value })
                          }
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 3: ISSUE SPK PANEL IN DETAIL MODE (RM-PPIC-101 / 4.1.2)
             ══════════════════════════════════════════════════════════════════ */}
          {isReadOnly && selectedPlan && canIssueSpk && !selectedPlan.spkIssued && !isVoid && (
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                3. Penerbitan Surat Perintah Kerja — RM-PPIC-101 (4.1.2 Terbitkan SPK)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  placeholder="Nama Proses (Slitting / Rewind...)"
                  value={issueDraft.namaProses}
                  onChange={(e) => setIssueDraft({ ...issueDraft, namaProses: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <select
                  value={issueDraft.operatorId}
                  onChange={(e) => setIssueDraft({ ...issueDraft, operatorId: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="">-- Pilih Operator --</option>
                  {operators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.fullName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Mesin / Line"
                  value={issueDraft.machineLine}
                  onChange={(e) => setIssueDraft({ ...issueDraft, machineLine: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Mulai (08:00)"
                    value={issueDraft.waktuMulai}
                    onChange={(e) => setIssueDraft({ ...issueDraft, waktuMulai: e.target.value })}
                    className="w-1/2 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Selesai (16:00)"
                    value={issueDraft.waktuSelesai}
                    onChange={(e) => setIssueDraft({ ...issueDraft, waktuSelesai: e.target.value })}
                    className="w-1/2 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Dibuat (Admin Produksi)"
                  value={issueDraft.spkDibuatOleh}
                  onChange={(e) => setIssueDraft({ ...issueDraft, spkDibuatOleh: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  placeholder="Diperiksa (Leader Produksi)"
                  value={issueDraft.spkDiperiksaOleh}
                  onChange={(e) =>
                    setIssueDraft({ ...issueDraft, spkDiperiksaOleh: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  placeholder="Diterima (Produksi)"
                  value={issueDraft.spkDiterimaOleh}
                  onChange={(e) =>
                    setIssueDraft({ ...issueDraft, spkDiterimaOleh: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  placeholder="Diketahui (QC)"
                  value={issueDraft.spkDiketahuiOleh}
                  onChange={(e) =>
                    setIssueDraft({ ...issueDraft, spkDiketahuiOleh: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  placeholder="Catatan / Instruksi SPK..."
                  value={issueDraft.notes}
                  onChange={(e) => setIssueDraft({ ...issueDraft, notes: e.target.value })}
                  className="sm:col-span-2 lg:col-span-4 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => submitIssueSpk(selectedPlan, issueDraft)}
                  disabled={issueSpkMut.isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" /> Konfirmasi Terbitkan SPK
                </button>
              </div>
            </div>
          )}
        </ExcelWorksheetShell>

        <ConfirmActionModal
          open={Boolean(voidTarget)}
          title="Batalkan Production Plan / SPK?"
          message={`Anda yakin ingin membatalkan ${voidTarget?.spkNumber || ''}?`}
          confirmLabel="Ya, Batalkan"
          variant="danger"
          loading={deleteMut.isPending}
          onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
          onCancel={() => setVoidTarget(null)}
        />
      </>
    );
  }

  // ─── LIST VIEW (RINGKAS + TABEL EXCEL) ─────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari No. Plan / SPK / Produk..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="PLANNED">PLANNED</option>
            <option value="SPK_ISSUED">SPK_ISSUED</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="COMPLETED">COMPLETED</option>
          </select>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={spkOnly}
              onChange={(e) => {
                setSpkOnly(e.target.checked);
                setPage(1);
              }}
            />
            <span>SPK Terbit Saja</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('RM-PPIC-102-101-production-plan-spk', excelColumns, plans)}
            exportDisabled={plans.length === 0}
          />
          {canWritePlan && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> <span>+ Tambah Plan (RM-PPIC-102)</span>
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Production Plan (RM-PPIC-102 Rev.2-010920) & SPK (RM-PPIC-101)"
          columns={excelColumns}
          rows={plans}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada data Production Planning / SPK."
          onRowClick={openDetail}
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'plan',
            onPrev: () => setPage((p) => Math.max(1, p - 1)),
            onNext: () => setPage((p) => p + 1),
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                  <th className="px-4 py-3 border-r border-slate-200">No. Plan / SPK / IO</th>
                  <th className="px-4 py-3 border-r border-slate-200">Barang &amp; Customer</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">
                    Qty Order / Actual FG
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200">Mulai – Jadwal Kirim</th>
                  <th className="px-4 py-3 border-r border-slate-200">Proses / Mesin / Operator</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Production
                      Planning &amp; SPK...
                    </td>
                  </tr>
                ) : plans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Belum ada data Production Planning / SPK.
                    </td>
                  </tr>
                ) : (
                  plans.map((p) => {
                    const isExp = expandedId === p.id;
                    const isVoid = p.status === 'CANCELLED';
                    const { text: plainNotes, meta } = parsePlanNotes(p);
                    const rowBom = buildBomRowsFromPlan(p, meta);

                    return (
                      <React.Fragment key={p.id}>
                        <tr className={`hover:bg-slate-50/80 ${isVoid ? 'opacity-60' : ''}`}>
                          <td className="px-4 py-3 border-r border-slate-100 font-mono font-bold text-slate-800 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExp ? null : p.id)}
                              className="inline-flex items-center gap-1 hover:text-blue-700 cursor-pointer"
                            >
                              {isExp ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                              <span>{p.spkNumber}</span>
                            </button>
                            <div className="text-xs font-normal text-slate-400 pl-5 space-x-1.5">
                              {p.planNumber && p.planNumber !== p.spkNumber && (
                                <span>{p.planNumber}</span>
                              )}
                              {meta.noIo && (
                                <span className="text-slate-500">· IO: {meta.noIo}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-semibold text-slate-800">{p.itemName}</div>
                            <div className="text-xs text-slate-400">
                              <span className="font-mono">{p.itemCode || '-'}</span>
                              {meta.ukuranOrder ? ` · ${meta.ukuranOrder}` : ''}
                              {meta.customer ? (
                                <span className="text-slate-600 font-medium">
                                  {' '}
                                  · {meta.customer}
                                  {meta.area ? ` (${meta.area})` : ''}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono whitespace-nowrap">
                            <div className="font-bold text-slate-900">Target: {p.targetQty}</div>
                            <div className="text-xs">
                              <span className="text-emerald-700 font-semibold">
                                OK: {p.accumulatedGoodQty}
                              </span>{' '}
                              ·{' '}
                              <span className="text-rose-600 font-semibold">
                                NG: {p.accumulatedNgQty}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 whitespace-nowrap">
                            <div className="font-mono">{p.planDate}</div>
                            <div className="text-xs text-slate-400 font-mono">
                              Kirim: {p.scheduledEndDate || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-medium text-slate-800">
                              {meta.namaProses ? `${meta.namaProses} · ` : ''}
                              {p.machineLine || '-'}
                            </div>
                            <div className="text-xs text-slate-400">
                              {p.operatorName || '-'}
                              {meta.waktuMulai || meta.waktuSelesai
                                ? ` · ${meta.waktuMulai || '?'}-${meta.waktuSelesai || '?'}`
                                : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-center">
                            {getStatusBadge(p.status)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 whitespace-nowrap">
                              {canIssueSpk && !p.spkIssued && !isVoid && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIssuingPlanId(p.id);
                                    setIssueDraft(initIssueDraftFromPlan(p));
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                                >
                                  <Send className="w-3.5 h-3.5" /> Terbitkan SPK
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openDetail(p)}
                                title="Buka Lembar Kerja"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  printProductionHtmlReport(
                                    `/production/plans/${p.id}/print`
                                  ).catch((e) =>
                                    toast.error(e?.message || 'Gagal mencetak SPK')
                                  )
                                }
                                title="Cetak SPK"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              {canWritePlan && p.status !== 'COMPLETED' && !isVoid && (
                                <button
                                  type="button"
                                  onClick={() => openEdit(p)}
                                  title="Edit Plan"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canWritePlan && !isVoid && (
                                <button
                                  type="button"
                                  onClick={() => setVoidTarget(p)}
                                  title="Batalkan"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Inline Issue SPK Bar (RM-PPIC-101) */}
                        {issuingPlanId === p.id && (
                          <tr className="bg-indigo-50 border-b border-indigo-200">
                            <td colSpan={7} className="p-3.5">
                              <div className="space-y-2 text-xs">
                                <div className="font-bold text-indigo-800">
                                  4.1.2 Terbitkan SPK (RM-PPIC-101):
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Nama Proses"
                                    value={issueDraft.namaProses}
                                    onChange={(e) =>
                                      setIssueDraft({ ...issueDraft, namaProses: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-sm w-40"
                                  />
                                  <select
                                    value={issueDraft.operatorId}
                                    onChange={(e) =>
                                      setIssueDraft({ ...issueDraft, operatorId: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-sm"
                                  >
                                    <option value="">-- Pilih Operator --</option>
                                    {operators.map((op) => (
                                      <option key={op.id} value={op.id}>
                                        {op.fullName}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    placeholder="Mesin / Line"
                                    value={issueDraft.machineLine}
                                    onChange={(e) =>
                                      setIssueDraft({ ...issueDraft, machineLine: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-sm w-36"
                                  />
                                  <input
                                    type="text"
                                    placeholder="Mulai"
                                    value={issueDraft.waktuMulai}
                                    onChange={(e) =>
                                      setIssueDraft({ ...issueDraft, waktuMulai: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-sm font-mono w-24"
                                  />
                                  <input
                                    type="text"
                                    placeholder="Selesai"
                                    value={issueDraft.waktuSelesai}
                                    onChange={(e) =>
                                      setIssueDraft({ ...issueDraft, waktuSelesai: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-sm font-mono w-24"
                                  />
                                  <input
                                    type="text"
                                    placeholder="Catatan SPK..."
                                    value={issueDraft.notes}
                                    onChange={(e) =>
                                      setIssueDraft({ ...issueDraft, notes: e.target.value })
                                    }
                                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded border border-slate-300 bg-white text-sm"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => submitIssueSpk(p, issueDraft)}
                                    disabled={issueSpkMut.isPending}
                                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer whitespace-nowrap"
                                  >
                                    Konfirmasi Terbitkan SPK
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setIssuingPlanId(null)}
                                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer whitespace-nowrap"
                                  >
                                    Batal
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}

                        {isExp && (
                          <tr className="bg-slate-50/90 border-b border-slate-200">
                            <td colSpan={7} className="p-4 space-y-2.5 text-sm">
                              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
                                {meta.periode && (
                                  <span>
                                    <strong>Periode:</strong> {meta.periode}
                                  </span>
                                )}
                                {meta.noIo && (
                                  <span>
                                    <strong>No. IO:</strong> {meta.noIo}
                                  </span>
                                )}
                                {meta.noLot && (
                                  <span>
                                    <strong>No. Lot:</strong> {meta.noLot}
                                  </span>
                                )}
                                {meta.bahanBakuUkuranQty && (
                                  <span>
                                    <strong>BB Dibutuhkan:</strong> {meta.bahanBakuUkuranQty}
                                  </span>
                                )}
                                {meta.bahanBakuJumbo && (
                                  <span>
                                    <strong>Jumbo:</strong> {meta.bahanBakuJumbo}
                                  </span>
                                )}
                              </div>

                              <div className="font-bold text-slate-700 text-xs uppercase tracking-wider">
                                Alokasi Material SPK ({rowBom.length})
                              </div>
                              {rowBom.length === 0 ? (
                                <div className="text-slate-400 text-xs">
                                  Belum ada alokasi material SPK.
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {rowBom.map((b, idx) => {
                                    const catLabel =
                                      SPK_MATERIAL_CATEGORIES.find((c) => c.key === b.category)
                                        ?.label || 'A. BAHAN BAKU';
                                    return (
                                      <span
                                        key={idx}
                                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-xs"
                                      >
                                        <strong className="text-indigo-700">{catLabel}</strong> ·{' '}
                                        {b.lotNumber || b.materialName || b.stockInventoryId}
                                        {b.specSize ? ` (${b.specSize})` : ''} • Qty:{' '}
                                        <strong>
                                          {b.requiredQty} {b.unit}
                                        </strong>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                              {plainNotes && (
                                <div className="text-slate-600 text-xs">
                                  <strong>Keterangan:</strong> {plainNotes}
                                </div>
                              )}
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

          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
            <span>
              Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong>
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(voidTarget)}
        title="Batalkan Production Plan / SPK?"
        message={`Anda yakin ingin membatalkan ${voidTarget?.spkNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
