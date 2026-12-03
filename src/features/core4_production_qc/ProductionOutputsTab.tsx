import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  ChevronRight,
  ChevronDown,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
  Info,
  Eye,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductionOutputsApi,
  createProductionOutputApi,
  updateProductionOutputApi,
  deleteProductionOutputApi,
  listProductionPlansApi,
  listAvailableStocksForSpkApi,
  listProductionOperatorsApi,
  extractProductionError,
  ProductionOutputPayload,
} from '../../services/productionService';
import type { ProductionOutputRecord, RMConsumptionItem } from '../../types/productionQc';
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

interface OutputFormMeta {
  docNumber: string;
  issuedDate: string;
  sizeSpec: string;
  customerName: string;
  proses1Name: string;
  proses1Ok: number;
  proses1Ng: number;
  proses1Sisa: number;
  proses1Diserahkan: string;
  proses1Diterima: string;
  proses2Name: string;
  proses2Ok: number;
  proses2Ng: number;
  proses2Sisa: number;
  proses2Diserahkan: string;
  proses2Diterima: string;
  handedOverBy: string;
  receivedBy: string;
  acknowledgedBy: string;
}

interface OutputDraft extends OutputFormMeta {
  productionPlanId: string;
  itemId: string;
  operatorId: string;
  shiftNumber: number;
  machineLine: string;
  goodQty: number;
  ngQty: number;
  reworkQty: number;
  wasteQty: number;
  lotNumber: string;
  downtimeMinutes: number;
  defectReason: string;
  notes: string;
  rmConsumptions: RMConsumptionItem[];
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const emptyDraft = (): OutputDraft => ({
  productionPlanId: '',
  itemId: '',
  operatorId: '',
  shiftNumber: 1,
  machineLine: '',
  goodQty: 0,
  ngQty: 0,
  reworkQty: 0,
  wasteQty: 0,
  lotNumber: '',
  downtimeMinutes: 0,
  defectReason: '',
  notes: '',
  rmConsumptions: [],
  docNumber: 'RM-PPIC-201',
  issuedDate: todayIso(),
  sizeSpec: '',
  customerName: '',
  proses1Name: '',
  proses1Ok: 0,
  proses1Ng: 0,
  proses1Sisa: 0,
  proses1Diserahkan: '',
  proses1Diterima: '',
  proses2Name: '',
  proses2Ok: 0,
  proses2Ng: 0,
  proses2Sisa: 0,
  proses2Diserahkan: '',
  proses2Diterima: '',
  handedOverBy: '',
  receivedBy: '',
  acknowledgedBy: '',
});

const parseOutputRecord = (rec: ProductionOutputRecord) => {
  const { text, meta } = decodeFormMeta<OutputFormMeta>(rec.notes);
  return {
    plainNotes: text,
    docNumber: meta.docNumber || 'RM-PPIC-201',
    issuedDate:
      meta.issuedDate || (rec.completedAt ? String(rec.completedAt).slice(0, 10) : '-'),
    sizeSpec: meta.sizeSpec || '',
    customerName: meta.customerName || '',
    proses1Name: meta.proses1Name || '',
    proses1Ok: meta.proses1Ok !== undefined ? Number(meta.proses1Ok) : rec.goodQty,
    proses1Ng: meta.proses1Ng !== undefined ? Number(meta.proses1Ng) : rec.ngQty,
    proses1Sisa: meta.proses1Sisa !== undefined ? Number(meta.proses1Sisa) : rec.wasteQty,
    proses1Diserahkan: meta.proses1Diserahkan || '',
    proses1Diterima: meta.proses1Diterima || '',
    proses2Name: meta.proses2Name || '',
    proses2Ok: meta.proses2Ok !== undefined ? Number(meta.proses2Ok) : 0,
    proses2Ng: meta.proses2Ng !== undefined ? Number(meta.proses2Ng) : 0,
    proses2Sisa: meta.proses2Sisa !== undefined ? Number(meta.proses2Sisa) : 0,
    proses2Diserahkan: meta.proses2Diserahkan || '',
    proses2Diterima: meta.proses2Diterima || '',
    handedOverBy: meta.handedOverBy || '',
    receivedBy: meta.receivedBy || '',
    acknowledgedBy: meta.acknowledgedBy || '',
  };
};

type WorksheetMode = 'list' | 'create' | 'edit' | 'detail';

export const ProductionOutputsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canWrite = isSuperAdmin || isExecutive || userDivision === 'PRODUKSI_QC';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('ALL');

  const [worksheetMode, setWorksheetMode] = useState<WorksheetMode>('list');
  const [selectedOutput, setSelectedOutput] = useState<ProductionOutputRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<OutputDraft>(emptyDraft);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<ProductionOutputRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['productionOutputs', page, search, planFilter],
    queryFn: () =>
      listProductionOutputsApi({
        page,
        limit: 20,
        search: search || undefined,
        productionPlanId: planFilter,
      }),
  });
  const outputs = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.total;

  const { data: plansRes } = useQuery({
    queryKey: ['productionPlansDropdown'],
    queryFn: () => listProductionPlansApi({ page: 1, limit: 100 }),
  });
  const plans = plansRes?.data || [];

  const { data: operators = [] } = useQuery({
    queryKey: ['productionOperatorsDropdown'],
    queryFn: listProductionOperatorsApi,
  });
  const { data: availableStocks = [] } = useQuery({
    queryKey: ['availableStocksForSpk'],
    queryFn: listAvailableStocksForSpkApi,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productionOutputs'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlans'] });
    queryClient.invalidateQueries({ queryKey: ['productionStocks'] });
    queryClient.invalidateQueries({ queryKey: ['availableStocksForSpk'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const handleErr = (e: any, fallback: string) => {
    const { message, isHoldLockout } = extractProductionError(e, fallback);
    toast.error(isHoldLockout ? `HOLD LOCKOUT (4.5.3): ${message}` : message);
  };

  const createMut = useMutation({
    mutationFn: (p: ProductionOutputPayload) => createProductionOutputApi(p),
    onSuccess: () => {
      toast.success(
        'Output tercatat! Stok RM dipotong otomatis & hasil Good masuk gudang FG berstatus HOLD menunggu PQC/OQC.'
      );
      setWorksheetMode('list');
      setSelectedOutput(null);
      setEditingId(null);
      setDraft(emptyDraft());
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal mencatat output produksi'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, p }: { id: string; p: Partial<ProductionOutputPayload> }) =>
      updateProductionOutputApi(id, p),
    onSuccess: () => {
      toast.success('Output produksi berhasil diperbarui');
      setWorksheetMode('list');
      setSelectedOutput(null);
      setEditingId(null);
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal memperbarui output produksi'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteProductionOutputApi(id),
    onSuccess: () => {
      toast.success('Output dibatalkan — stok RM yang terpotong telah dikembalikan otomatis.');
      setVoidTarget(null);
      if (worksheetMode !== 'list') {
        setWorksheetMode('list');
        setSelectedOutput(null);
      }
      invalidateAll();
    },
    onError: (e: any) => handleErr(e, 'Gagal membatalkan output'),
  });

  const openCreate = () => {
    setSelectedOutput(null);
    setEditingId(null);
    setDraft(emptyDraft());
    setWorksheetMode('create');
  };

  const openEdit = (o: ProductionOutputRecord) => {
    const parsed = parseOutputRecord(o);
    setSelectedOutput(o);
    setEditingId(o.id);
    setDraft({
      productionPlanId: o.productionPlanId,
      itemId: o.itemId,
      operatorId: o.operatorId || '',
      shiftNumber: o.shiftNumber,
      machineLine: o.machineLine || '',
      goodQty: o.goodQty,
      ngQty: o.ngQty,
      reworkQty: o.reworkQty,
      wasteQty: o.wasteQty,
      lotNumber: o.lotNumber,
      downtimeMinutes: o.downtimeMinutes,
      defectReason: o.defectReason || '',
      notes: parsed.plainNotes,
      rmConsumptions: o.rmConsumptions || [],
      docNumber: parsed.docNumber,
      issuedDate: parsed.issuedDate === '-' ? todayIso() : parsed.issuedDate,
      sizeSpec: parsed.sizeSpec,
      customerName: parsed.customerName,
      proses1Name: parsed.proses1Name,
      proses1Ok: parsed.proses1Ok,
      proses1Ng: parsed.proses1Ng,
      proses1Sisa: parsed.proses1Sisa,
      proses1Diserahkan: parsed.proses1Diserahkan,
      proses1Diterima: parsed.proses1Diterima,
      proses2Name: parsed.proses2Name,
      proses2Ok: parsed.proses2Ok,
      proses2Ng: parsed.proses2Ng,
      proses2Sisa: parsed.proses2Sisa,
      proses2Diserahkan: parsed.proses2Diserahkan,
      proses2Diterima: parsed.proses2Diterima,
      handedOverBy: parsed.handedOverBy,
      receivedBy: parsed.receivedBy,
      acknowledgedBy: parsed.acknowledgedBy,
    });
    setWorksheetMode('edit');
  };

  const openDetail = (o: ProductionOutputRecord) => {
    setSelectedOutput(o);
    setEditingId(null);
    setWorksheetMode('detail');
  };

  const updateProsesField = (
    field: 'proses1Ok' | 'proses2Ok' | 'proses1Ng' | 'proses2Ng' | 'proses1Sisa' | 'proses2Sisa',
    value: number
  ) => {
    setDraft((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'proses1Ok' || field === 'proses2Ok') {
        next.goodQty = (Number(next.proses1Ok) || 0) + (Number(next.proses2Ok) || 0);
      } else if (field === 'proses1Ng' || field === 'proses2Ng') {
        next.ngQty = (Number(next.proses1Ng) || 0) + (Number(next.proses2Ng) || 0);
      } else if (field === 'proses1Sisa' || field === 'proses2Sisa') {
        next.wasteQty = (Number(next.proses1Sisa) || 0) + (Number(next.proses2Sisa) || 0);
      }
      return next;
    });
  };

  const handleSave = () => {
    if (!draft.productionPlanId) return toast.error('Pilih SPK terlebih dahulu');
    const encodedNotes = encodeFormMeta<OutputFormMeta>(draft.notes, {
      docNumber: draft.docNumber,
      issuedDate: draft.issuedDate,
      sizeSpec: draft.sizeSpec,
      customerName: draft.customerName,
      proses1Name: draft.proses1Name,
      proses1Ok: Number(draft.proses1Ok) || 0,
      proses1Ng: Number(draft.proses1Ng) || 0,
      proses1Sisa: Number(draft.proses1Sisa) || 0,
      proses1Diserahkan: draft.proses1Diserahkan,
      proses1Diterima: draft.proses1Diterima,
      proses2Name: draft.proses2Name,
      proses2Ok: Number(draft.proses2Ok) || 0,
      proses2Ng: Number(draft.proses2Ng) || 0,
      proses2Sisa: Number(draft.proses2Sisa) || 0,
      proses2Diserahkan: draft.proses2Diserahkan,
      proses2Diterima: draft.proses2Diterima,
      handedOverBy: draft.handedOverBy,
      receivedBy: draft.receivedBy,
      acknowledgedBy: draft.acknowledgedBy,
    });

    const payload: ProductionOutputPayload = {
      productionPlanId: draft.productionPlanId,
      itemId: draft.itemId,
      operatorId: draft.operatorId || null,
      shiftNumber: Number(draft.shiftNumber) || 1,
      machineLine: draft.machineLine || null,
      goodQty: Number(draft.goodQty) || 0,
      ngQty: Number(draft.ngQty) || 0,
      reworkQty: Number(draft.reworkQty) || 0,
      wasteQty: Number(draft.wasteQty) || 0,
      lotNumber: draft.lotNumber || null,
      downtimeMinutes: Number(draft.downtimeMinutes) || 0,
      defectReason: draft.defectReason || null,
      notes: encodedNotes,
      rmConsumptions: draft.rmConsumptions.filter((c) => c.stockInventoryId && c.qtyUsed > 0),
    };
    if (editingId) updateMut.mutate({ id: editingId, p: payload });
    else createMut.mutate(payload);
  };

  const totals = useMemo(
    () =>
      outputs.reduce(
        (acc, o) => {
          const p = parseOutputRecord(o);
          return {
            good: acc.good + (Number(o.goodQty) || 0),
            ng: acc.ng + (Number(o.ngQty) || 0),
            rework: acc.rework + (Number(o.reworkQty) || 0),
            waste: acc.waste + (Number(o.wasteQty) || 0),
            downtime: acc.downtime + (Number(o.downtimeMinutes) || 0),
            p1Ok: acc.p1Ok + (Number(p.proses1Ok) || 0),
            p1Ng: acc.p1Ng + (Number(p.proses1Ng) || 0),
            p1Sisa: acc.p1Sisa + (Number(p.proses1Sisa) || 0),
            p2Ok: acc.p2Ok + (Number(p.proses2Ok) || 0),
            p2Ng: acc.p2Ng + (Number(p.proses2Ng) || 0),
            p2Sisa: acc.p2Sisa + (Number(p.proses2Sisa) || 0),
          };
        },
        {
          good: 0,
          ng: 0,
          rework: 0,
          waste: 0,
          downtime: 0,
          p1Ok: 0,
          p1Ng: 0,
          p1Sisa: 0,
          p2Ok: 0,
          p2Ng: 0,
          p2Sisa: 0,
        }
      ),
    [outputs]
  );

  const excelColumns: ExcelColumn<ProductionOutputRecord>[] = useMemo(
    () => [
      {
        key: 'docNumber',
        header: 'Nomor Dokumen',
        mono: true,
        minWidth: 'min-w-[130px]',
        getValue: (r) => parseOutputRecord(r).docNumber,
      },
      {
        key: 'issuedDate',
        header: 'Tanggal Terbit',
        mono: true,
        minWidth: 'min-w-[115px]',
        getValue: (r) => parseOutputRecord(r).issuedDate,
      },
      {
        key: 'spkNumber',
        header: 'No. SPK',
        mono: true,
        minWidth: 'min-w-[140px]',
        getValue: (r) => r.spkNumber || '-',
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
        minWidth: 'min-w-[180px]',
        getValue: (r) => r.itemName || '-',
      },
      {
        key: 'lotNumber',
        header: 'No. Lot',
        mono: true,
        minWidth: 'min-w-[140px]',
        getValue: (r) => r.lotNumber || '-',
      },
      {
        key: 'sizeSpec',
        header: 'Ukuran',
        minWidth: 'min-w-[120px]',
        getValue: (r) => parseOutputRecord(r).sizeSpec || '-',
      },
      {
        key: 'customerName',
        header: 'Customer',
        minWidth: 'min-w-[150px]',
        getValue: (r) => parseOutputRecord(r).customerName || '-',
      },
      {
        key: 'operatorName',
        header: 'Operator',
        minWidth: 'min-w-[130px]',
        getValue: (r) => r.operatorName || '-',
      },
      {
        key: 'shiftNumber',
        header: 'Shift',
        align: 'center',
        mono: true,
        getValue: (r) => `Shift ${r.shiftNumber}`,
      },
      {
        key: 'machineLine',
        header: 'Mesin / Line',
        minWidth: 'min-w-[120px]',
        getValue: (r) => r.machineLine || '-',
      },
      {
        key: 'proses1Name',
        header: 'Nama Proses I',
        minWidth: 'min-w-[130px]',
        getValue: (r) => parseOutputRecord(r).proses1Name || '-',
      },
      {
        key: 'proses1Ok',
        header: 'Proses I - OK',
        align: 'right',
        mono: true,
        getValue: (r) => parseOutputRecord(r).proses1Ok,
        render: (r) => (
          <span className="font-semibold text-emerald-700">{parseOutputRecord(r).proses1Ok}</span>
        ),
        footer: <span className="text-emerald-700">{totals.p1Ok.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'proses1Ng',
        header: 'Proses I - NG',
        align: 'right',
        mono: true,
        getValue: (r) => parseOutputRecord(r).proses1Ng,
        render: (r) => (
          <span className="font-semibold text-rose-600">{parseOutputRecord(r).proses1Ng}</span>
        ),
        footer: <span className="text-rose-600">{totals.p1Ng.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'proses1Sisa',
        header: 'Proses I - Sisa Potongan',
        align: 'right',
        mono: true,
        getValue: (r) => parseOutputRecord(r).proses1Sisa,
        footer: totals.p1Sisa.toLocaleString('id-ID'),
      },
      {
        key: 'proses1Diserahkan',
        header: 'Proses I - Diserahkan',
        minWidth: 'min-w-[125px]',
        getValue: (r) => parseOutputRecord(r).proses1Diserahkan || '-',
      },
      {
        key: 'proses1Diterima',
        header: 'Proses I - Diterima',
        minWidth: 'min-w-[125px]',
        getValue: (r) => parseOutputRecord(r).proses1Diterima || '-',
      },
      {
        key: 'proses2Name',
        header: 'Nama Proses II',
        minWidth: 'min-w-[130px]',
        getValue: (r) => parseOutputRecord(r).proses2Name || '-',
      },
      {
        key: 'proses2Ok',
        header: 'Proses II - OK',
        align: 'right',
        mono: true,
        getValue: (r) => parseOutputRecord(r).proses2Ok,
        footer: <span className="text-emerald-700">{totals.p2Ok.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'proses2Ng',
        header: 'Proses II - NG',
        align: 'right',
        mono: true,
        getValue: (r) => parseOutputRecord(r).proses2Ng,
        footer: <span className="text-rose-600">{totals.p2Ng.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'proses2Sisa',
        header: 'Proses II - Sisa Potongan',
        align: 'right',
        mono: true,
        getValue: (r) => parseOutputRecord(r).proses2Sisa,
        footer: totals.p2Sisa.toLocaleString('id-ID'),
      },
      {
        key: 'proses2Diserahkan',
        header: 'Proses II - Diserahkan',
        minWidth: 'min-w-[125px]',
        getValue: (r) => parseOutputRecord(r).proses2Diserahkan || '-',
      },
      {
        key: 'proses2Diterima',
        header: 'Proses II - Diterima',
        minWidth: 'min-w-[125px]',
        getValue: (r) => parseOutputRecord(r).proses2Diterima || '-',
      },
      {
        key: 'goodQty',
        header: 'Total Good (OK)',
        align: 'right',
        mono: true,
        getValue: (r) => r.goodQty,
        render: (r) => <span className="font-bold text-emerald-700">{r.goodQty}</span>,
        footer: <span className="text-emerald-700">{totals.good.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'ngQty',
        header: 'Total NG',
        align: 'right',
        mono: true,
        getValue: (r) => r.ngQty,
        render: (r) => <span className="font-bold text-rose-600">{r.ngQty}</span>,
        footer: <span className="text-rose-600">{totals.ng.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'reworkQty',
        header: 'Rework',
        align: 'right',
        mono: true,
        getValue: (r) => r.reworkQty,
        render: (r) => <span className="text-amber-700 font-semibold">{r.reworkQty}</span>,
        footer: <span className="text-amber-700">{totals.rework.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'wasteQty',
        header: 'Total Sisa / Waste',
        align: 'right',
        mono: true,
        getValue: (r) => r.wasteQty,
        footer: totals.waste.toLocaleString('id-ID'),
      },
      {
        key: 'downtimeMinutes',
        header: 'Downtime (mnt)',
        align: 'right',
        mono: true,
        getValue: (r) => r.downtimeMinutes,
        footer: totals.downtime.toLocaleString('id-ID'),
      },
      {
        key: 'rmCount',
        header: 'Batch RM',
        align: 'center',
        mono: true,
        getValue: (r) => r.rmConsumptions?.length || 0,
      },
      {
        key: 'defectReason',
        header: 'Alasan NG / Defect',
        minWidth: 'min-w-[160px]',
        getValue: (r) => r.defectReason || '-',
      },
      {
        key: 'notes',
        header: 'Catatan',
        minWidth: 'min-w-[160px]',
        getValue: (r) => parseOutputRecord(r).plainNotes || '-',
      },
      {
        key: 'handedOverBy',
        header: 'Diserahkan oleh',
        minWidth: 'min-w-[135px]',
        getValue: (r) => parseOutputRecord(r).handedOverBy || '-',
      },
      {
        key: 'receivedBy',
        header: 'Diterima Oleh',
        minWidth: 'min-w-[135px]',
        getValue: (r) => parseOutputRecord(r).receivedBy || '-',
      },
      {
        key: 'acknowledgedBy',
        header: 'Diketahui Oleh',
        minWidth: 'min-w-[135px]',
        getValue: (r) => parseOutputRecord(r).acknowledgedBy || '-',
      },
    ],
    [totals]
  );

  if (worksheetMode !== 'list') {
    const isReadOnly = worksheetMode === 'detail';
    const detailParsed = selectedOutput ? parseOutputRecord(selectedOutput) : null;
    const selectedPlan = plans.find((x) => x.id === draft.productionPlanId);
    const displayItemLabel = isReadOnly
      ? `${selectedOutput?.itemCode ? `[${selectedOutput.itemCode}] ` : ''}${selectedOutput?.itemName || '-'}`
      : selectedPlan
      ? `${selectedPlan.itemCode ? `[${selectedPlan.itemCode}] ` : ''}${selectedPlan.itemName || '-'}`
      : selectedOutput
      ? `${selectedOutput.itemCode ? `[${selectedOutput.itemCode}] ` : ''}${selectedOutput.itemName || '-'}`
      : 'Otomatis mengikuti SPK terpilih';

    return (
      <>
        <ExcelWorksheetShell
          onBack={() => {
            setWorksheetMode('list');
            setSelectedOutput(null);
            setEditingId(null);
          }}
          docTitle={
            worksheetMode === 'create'
              ? 'PENYERAHAN HASIL PRODUKSI BARU'
              : selectedOutput?.lotNumber || selectedOutput?.spkNumber || 'PENYERAHAN HASIL PRODUKSI'
          }
          badge={
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
              {worksheetMode === 'create'
                ? 'BARU'
                : `SHIFT ${selectedOutput?.shiftNumber || draft.shiftNumber}`}
            </span>
          }
          formCode="RM-PPIC-201 (PENYERAHAN HASIL PRODUKSI)"
          sheetTitle={
            worksheetMode === 'create'
              ? 'Formulir Penyerahan Hasil Produksi & Pemotongan RM'
              : worksheetMode === 'edit'
              ? 'Edit Formulir Penyerahan Hasil Produksi (RM-PPIC-201)'
              : 'Detail Penyerahan Hasil Produksi (RM-PPIC-201)'
          }
          modeHint={isReadOnly ? 'MODE: READ-ONLY' : 'MODE: EXCEL ENTRY'}
          actions={
            isReadOnly && selectedOutput ? (
              <>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedOutput)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" /> Edit Output
                  </button>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setVoidTarget(selectedOutput)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" /> Batalkan &amp; Kembalikan RM
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={createMut.isPending || updateMut.isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" /> Simpan Output
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorksheetMode('list');
                    setSelectedOutput(null);
                    setEditingId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <X className="w-4 h-4" /> Batal
                </button>
              </>
            )
          }
        >
          {/* Section A: Header RM-PPIC-201 */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              A. Identitas Dokumen, SPK &amp; Produk (RM-PPIC-201)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Nomor Dokumen</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                          {detailParsed?.docNumber || 'RM-PPIC-201'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="RM-PPIC-201"
                          value={draft.docNumber}
                          onChange={(e) => setDraft({ ...draft, docNumber: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Tanggal Terbit</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {detailParsed?.issuedDate || '-'}
                        </div>
                      ) : (
                        <input
                          type="date"
                          value={draft.issuedDate}
                          onChange={(e) => setDraft({ ...draft, issuedDate: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>No. SPK *</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                          {selectedOutput?.spkNumber || '-'}
                        </div>
                      ) : (
                        <select
                          value={draft.productionPlanId}
                          onChange={(e) => {
                            const pl = plans.find((x) => x.id === e.target.value);
                            const plMeta = decodeFormMeta<{
                              customerName?: string;
                              sizeSpec?: string;
                            }>(pl?.notes).meta;
                            setDraft({
                              ...draft,
                              productionPlanId: e.target.value,
                              itemId: pl?.itemId || draft.itemId,
                              machineLine: pl?.machineLine || draft.machineLine,
                              operatorId: draft.operatorId || pl?.operatorId || '',
                              customerName: draft.customerName || plMeta.customerName || '',
                              sizeSpec: draft.sizeSpec || plMeta.sizeSpec || '',
                            });
                          }}
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih SPK Aktif --</option>
                          {plans.map((pl) => (
                            <option key={pl.id} value={pl.id}>
                              {pl.spkNumber} — {pl.itemName}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>No. Lot</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold text-blue-700`}>
                          {selectedOutput?.lotNumber || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Auto-generate jika dikosongkan"
                          value={draft.lotNumber}
                          onChange={(e) => setDraft({ ...draft, lotNumber: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Nama Barang / Kode Barang</td>
                    <td className={EXCEL_CELL.value}>
                      <div
                        className={`${EXCEL_CELL.readValue} font-semibold ${
                          !selectedPlan && !selectedOutput ? 'text-slate-400 italic' : 'text-slate-900'
                        }`}
                      >
                        {displayItemLabel}
                      </div>
                    </td>
                    <td className={EXCEL_CELL.label}>Ukuran</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{detailParsed?.sizeSpec || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 50mm x 50m / 100 x 150 mm"
                          value={draft.sizeSpec}
                          onChange={(e) => setDraft({ ...draft, sizeSpec: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Customer</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailParsed?.customerName || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Customer..."
                          value={draft.customerName}
                          onChange={(e) => setDraft({ ...draft, customerName: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Operator</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {selectedOutput?.operatorName || '-'}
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
                    <td className={EXCEL_CELL.label}>Shift</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          Shift {selectedOutput?.shiftNumber}
                        </div>
                      ) : (
                        <select
                          value={draft.shiftNumber}
                          onChange={(e) =>
                            setDraft({ ...draft, shiftNumber: Number(e.target.value) })
                          }
                          className={EXCEL_CELL.input}
                        >
                          <option value={1}>Shift 1</option>
                          <option value={2}>Shift 2</option>
                          <option value={3}>Shift 3</option>
                        </select>
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Mesin / Line</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {selectedOutput?.machineLine || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Mesin / Line..."
                          value={draft.machineLine}
                          onChange={(e) => setDraft({ ...draft, machineLine: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section B: Proses I & Proses II (Hasil Produksi RM-PPIC-201) */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              B. Hasil Produksi — Proses I &amp; Proses II (RM-PPIC-201)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-xs font-bold text-slate-700 uppercase">
                    <th className="border border-slate-300 px-3 py-2 text-left w-36">Tahap</th>
                    <th className="border border-slate-300 px-3 py-2 text-left min-w-[170px]">
                      Nama Proses
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-right w-28">OK</th>
                    <th className="border border-slate-300 px-3 py-2 text-right w-28">NG</th>
                    <th className="border border-slate-300 px-3 py-2 text-right w-32">
                      Sisa Potongan
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-left min-w-[130px]">
                      Diserahkan
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-left min-w-[130px]">
                      Diterima
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* Proses I */}
                  <tr>
                    <td className={`${EXCEL_CELL.label} whitespace-nowrap`}>Proses I</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {detailParsed?.proses1Name || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Slitting / Rewinding / Die Cut"
                          value={draft.proses1Name}
                          onChange={(e) => setDraft({ ...draft, proses1Name: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-emerald-700`}
                        >
                          {detailParsed?.proses1Ok ?? 0}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.proses1Ok}
                          onChange={(e) => updateProsesField('proses1Ok', Number(e.target.value))}
                          className={`${EXCEL_CELL.input} font-mono text-right font-bold text-emerald-700`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-rose-600`}
                        >
                          {detailParsed?.proses1Ng ?? 0}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.proses1Ng}
                          onChange={(e) => updateProsesField('proses1Ng', Number(e.target.value))}
                          className={`${EXCEL_CELL.input} font-mono text-right font-bold text-rose-600`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-right font-mono`}>
                          {detailParsed?.proses1Sisa ?? 0}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.proses1Sisa}
                          onChange={(e) => updateProsesField('proses1Sisa', Number(e.target.value))}
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailParsed?.proses1Diserahkan || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Paraf / Qty"
                          value={draft.proses1Diserahkan}
                          onChange={(e) =>
                            setDraft({ ...draft, proses1Diserahkan: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailParsed?.proses1Diterima || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Paraf / Qty"
                          value={draft.proses1Diterima}
                          onChange={(e) => setDraft({ ...draft, proses1Diterima: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>

                  {/* Proses II */}
                  <tr>
                    <td className={`${EXCEL_CELL.label} whitespace-nowrap`}>
                      Proses II <span className="text-[10px] font-normal text-slate-500">(Ops.)</span>
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailParsed?.proses2Name || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Opsional (mis. Rewinding / Die Cut)"
                          value={draft.proses2Name}
                          onChange={(e) => setDraft({ ...draft, proses2Name: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-emerald-700`}
                        >
                          {detailParsed?.proses2Ok ?? 0}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.proses2Ok}
                          onChange={(e) => updateProsesField('proses2Ok', Number(e.target.value))}
                          className={`${EXCEL_CELL.input} font-mono text-right font-bold text-emerald-700`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-rose-600`}
                        >
                          {detailParsed?.proses2Ng ?? 0}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.proses2Ng}
                          onChange={(e) => updateProsesField('proses2Ng', Number(e.target.value))}
                          className={`${EXCEL_CELL.input} font-mono text-right font-bold text-rose-600`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-right font-mono`}>
                          {detailParsed?.proses2Sisa ?? 0}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.proses2Sisa}
                          onChange={(e) => updateProsesField('proses2Sisa', Number(e.target.value))}
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailParsed?.proses2Diserahkan || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Paraf / Qty"
                          value={draft.proses2Diserahkan}
                          onChange={(e) =>
                            setDraft({ ...draft, proses2Diserahkan: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailParsed?.proses2Diterima || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Paraf / Qty"
                          value={draft.proses2Diterima}
                          onChange={(e) => setDraft({ ...draft, proses2Diterima: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section C: Rekapitulasi Output Sistem, Rework & Downtime */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              C. Rekapitulasi Output Stok FG, Rework &amp; Downtime (Sinkron Sistem)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-xs font-bold text-slate-700 uppercase">
                    <th className="border border-slate-300 px-3 py-2 text-right">
                      Qty Good (Hasil OK)
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Qty NG</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Qty Rework</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">
                      Sisa Potongan / Waste
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-right">
                      Downtime (menit)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-emerald-700`}
                        >
                          {selectedOutput?.goodQty}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.goodQty}
                          onChange={(e) => setDraft({ ...draft, goodQty: Number(e.target.value) })}
                          className={`${EXCEL_CELL.input} font-mono text-right font-bold text-emerald-700`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-rose-600`}
                        >
                          {selectedOutput?.ngQty}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.ngQty}
                          onChange={(e) => setDraft({ ...draft, ngQty: Number(e.target.value) })}
                          className={`${EXCEL_CELL.input} font-mono text-right font-bold text-rose-600`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div
                          className={`${EXCEL_CELL.readValue} text-right font-mono font-bold text-amber-700`}
                        >
                          {selectedOutput?.reworkQty}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.reworkQty}
                          onChange={(e) =>
                            setDraft({ ...draft, reworkQty: Number(e.target.value) })
                          }
                          className={`${EXCEL_CELL.input} font-mono text-right text-amber-700`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-right font-mono`}>
                          {selectedOutput?.wasteQty}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.wasteQty}
                          onChange={(e) => setDraft({ ...draft, wasteQty: Number(e.target.value) })}
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-right font-mono`}>
                          {selectedOutput?.downtimeMinutes}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.downtimeMinutes}
                          onChange={(e) =>
                            setDraft({ ...draft, downtimeMinutes: Number(e.target.value) })
                          }
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Alasan NG / Defect</td>
                    <td className={EXCEL_CELL.value} colSpan={4}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-rose-700`}>
                          {selectedOutput?.defectReason || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Alasan NG / Defect (jika ada)..."
                          value={draft.defectReason}
                          onChange={(e) => setDraft({ ...draft, defectReason: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section D: RM Consumptions */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                D. Pemotongan Stok Bahan Baku RM (Hanya Batch AVAILABLE — Anti-HOLD 4.5.3)
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      rmConsumptions: [
                        ...draft.rmConsumptions,
                        { stockInventoryId: '', qtyUsed: 1 },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> + Potong Batch RM
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-xs font-bold text-slate-700 uppercase">
                    <th className="border border-slate-300 px-3 py-2 text-center w-12">No</th>
                    <th className="border border-slate-300 px-3 py-2 text-left">
                      Batch Bahan Baku RM (AVAILABLE)
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-right w-40">
                      Qty Dipakai
                    </th>
                    {!isReadOnly && (
                      <th className="border border-slate-300 px-3 py-2 text-center w-16">Hapus</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {isReadOnly ? (
                    (selectedOutput?.rmConsumptions || []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={3}
                          className="border border-slate-300 px-3 py-6 text-center text-sm text-slate-400"
                        >
                          Tidak ada pemotongan RM tercatat.
                        </td>
                      </tr>
                    ) : (
                      (selectedOutput?.rmConsumptions || []).map((c, idx) => (
                        <tr key={idx}>
                          <td className="border border-slate-300 px-3 py-2 text-center font-mono text-xs text-slate-500 bg-slate-50">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 font-mono text-sm">
                            {c.lotNumber || c.stockInventoryId}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold text-sm">
                            {c.qtyUsed}
                          </td>
                        </tr>
                      ))
                    )
                  ) : draft.rmConsumptions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="border border-slate-300 px-3 py-6 text-center text-sm text-slate-400"
                      >
                        Klik &quot;+ Potong Batch RM&quot; untuk menambahkan pemotongan stok RM
                        otomatis.
                      </td>
                    </tr>
                  ) : (
                    draft.rmConsumptions.map((rm, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 px-3 py-2 text-center font-mono text-xs text-slate-500 bg-slate-50">
                          {idx + 1}
                        </td>
                        <td className={EXCEL_CELL.value}>
                          <select
                            value={rm.stockInventoryId}
                            onChange={(e) => {
                              const st = availableStocks.find((s) => s.id === e.target.value);
                              const next = draft.rmConsumptions.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      stockInventoryId: e.target.value,
                                      lotNumber: st?.lotNumber,
                                    }
                                  : x
                              );
                              setDraft({ ...draft, rmConsumptions: next });
                            }}
                            className={EXCEL_CELL.input}
                          >
                            <option value="">-- Pilih Batch RM (AVAILABLE) --</option>
                            {availableStocks.map((st) => (
                              <option key={st.id} value={st.id}>
                                [{st.lotNumber}] {st.itemName} — Stok: {st.qty} {st.unit || ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className={EXCEL_CELL.value}>
                          <input
                            type="number"
                            min={1}
                            value={rm.qtyUsed}
                            onChange={(e) => {
                              const next = draft.rmConsumptions.map((x, i) =>
                                i === idx ? { ...x, qtyUsed: Number(e.target.value) } : x
                              );
                              setDraft({ ...draft, rmConsumptions: next });
                            }}
                            className={`${EXCEL_CELL.input} font-mono text-right`}
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                rmConsumptions: draft.rmConsumptions.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {worksheetMode === 'create' && (
              <div className="mt-3 flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  Stok RM akan dipotong otomatis dan hasil Good masuk gudang FG berstatus{' '}
                  <strong>HOLD</strong> menunggu inspeksi PQC/OQC.
                </span>
              </div>
            )}
          </div>

          {/* Section E: Footer & Sign-off RM-PPIC-201 */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              E. Catatan &amp; Pengesahan Penyerahan Hasil Produksi (RM-PPIC-201)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Catatan</td>
                    <td className={EXCEL_CELL.value} colSpan={2}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} whitespace-pre-wrap`}>
                          {detailParsed?.plainNotes || '-'}
                        </div>
                      ) : (
                        <textarea
                          rows={2}
                          placeholder="Catatan penyerahan hasil produksi..."
                          value={draft.notes}
                          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  <tr className="bg-slate-100 text-xs font-bold text-slate-700 uppercase">
                    <th className="border border-slate-300 px-3 py-2 text-center w-1/3">
                      Diserahkan oleh
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-center w-1/3">
                      Diterima Oleh
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-center w-1/3">
                      Diketahui Oleh
                    </th>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-medium`}>
                          {detailParsed?.handedOverBy || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Jabatan (Produksi)"
                          value={draft.handedOverBy}
                          onChange={(e) => setDraft({ ...draft, handedOverBy: e.target.value })}
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-medium`}>
                          {detailParsed?.receivedBy || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Jabatan (QC / Gudang)"
                          value={draft.receivedBy}
                          onChange={(e) => setDraft({ ...draft, receivedBy: e.target.value })}
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} text-center font-medium`}>
                          {detailParsed?.acknowledgedBy || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama / Jabatan (SPV / PPIC)"
                          value={draft.acknowledgedBy}
                          onChange={(e) => setDraft({ ...draft, acknowledgedBy: e.target.value })}
                          className={`${EXCEL_CELL.input} text-center`}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </ExcelWorksheetShell>

        <ConfirmActionModal
          open={Boolean(voidTarget)}
          title="Batalkan Output Produksi?"
          message={`Anda yakin ingin membatalkan output LOT ${voidTarget?.lotNumber || ''}? Stok RM yang terpotong akan dikembalikan otomatis.`}
          confirmLabel="Ya, Batalkan & Kembalikan RM"
          variant="danger"
          loading={deleteMut.isPending}
          onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
          onCancel={() => setVoidTarget(null)}
        />
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari LOT FG / SPK / Operator..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <select
            value={planFilter}
            onChange={(e) => {
              setPlanFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white max-w-[240px]"
          >
            <option value="ALL">Semua SPK</option>
            {plans.map((pl) => (
              <option key={pl.id} value={pl.id}>
                {pl.spkNumber} — {pl.itemName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() =>
              exportExcelCsv('rm-ppic-201-penyerahan-hasil-produksi', excelColumns, outputs)
            }
            exportDisabled={outputs.length === 0}
          />
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> <span>+ Catat Output (RM-PPIC-201)</span>
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Penyerahan Hasil Produksi — RM-PPIC-201 (4.1.3)"
          columns={excelColumns}
          rows={outputs}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada catatan Penyerahan Hasil Produksi."
          onRowClick={openDetail}
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'output',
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
                  <th className="px-4 py-3 border-r border-slate-200">Dokumen &amp; SPK</th>
                  <th className="px-4 py-3 border-r border-slate-200">Barang &amp; LOT FG</th>
                  <th className="px-4 py-3 border-r border-slate-200">
                    Operator / Shift / Mesin
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">Good (OK)</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">NG</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">Rework</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">Sisa / Waste</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">
                    Downtime (mnt)
                  </th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Output
                      Produksi...
                    </td>
                  </tr>
                ) : outputs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Belum ada catatan Output Produksi.
                    </td>
                  </tr>
                ) : (
                  outputs.map((o) => {
                    const isExp = expandedId === o.id;
                    const parsed = parseOutputRecord(o);
                    return (
                      <React.Fragment key={o.id}>
                        <tr className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 border-r border-slate-100 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExp ? null : o.id)}
                              className="inline-flex items-center gap-1 font-mono font-bold text-slate-800 hover:text-blue-700 cursor-pointer"
                            >
                              {isExp ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                              <span>{o.spkNumber}</span>
                            </button>
                            <div className="text-xs text-slate-400 pl-5 font-mono">
                              {parsed.docNumber} • {parsed.issuedDate}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-semibold text-slate-800">{o.itemName}</div>
                            <div className="text-xs font-mono text-blue-700">
                              {o.lotNumber}
                              {parsed.sizeSpec ? ` • ${parsed.sizeSpec}` : ''}
                            </div>
                            {parsed.customerName && (
                              <div className="text-xs text-slate-500">{parsed.customerName}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-medium">{o.operatorName || '-'}</div>
                            <div className="text-xs text-slate-400">
                              Shift {o.shiftNumber} • {o.machineLine || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono font-bold text-emerald-700">
                            {o.goodQty}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono font-bold text-rose-600">
                            {o.ngQty}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono text-amber-700">
                            {o.reworkQty}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono text-slate-600">
                            {o.wasteQty}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono">
                            {o.downtimeMinutes}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openDetail(o)}
                                title="Buka Lembar Kerja RM-PPIC-201"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => openEdit(o)}
                                  title="Edit Output"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => setVoidTarget(o)}
                                  title="Batalkan Output"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExp && (
                          <tr className="bg-slate-50/90 border-b border-slate-200">
                            <td colSpan={9} className="p-4 text-sm space-y-2.5">
                              <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                                {parsed.proses1Name && (
                                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                                    <strong>Proses I ({parsed.proses1Name}):</strong> OK{' '}
                                    {parsed.proses1Ok} • NG {parsed.proses1Ng} • Sisa{' '}
                                    {parsed.proses1Sisa}
                                  </span>
                                )}
                                {parsed.proses2Name && (
                                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                                    <strong>Proses II ({parsed.proses2Name}):</strong> OK{' '}
                                    {parsed.proses2Ok} • NG {parsed.proses2Ng} • Sisa{' '}
                                    {parsed.proses2Sisa}
                                  </span>
                                )}
                                {(parsed.handedOverBy ||
                                  parsed.receivedBy ||
                                  parsed.acknowledgedBy) && (
                                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                                    Diserahkan: <strong>{parsed.handedOverBy || '-'}</strong> •
                                    Diterima: <strong>{parsed.receivedBy || '-'}</strong> •
                                    Diketahui: <strong>{parsed.acknowledgedBy || '-'}</strong>
                                  </span>
                                )}
                              </div>

                              <div className="font-bold text-slate-700">
                                Pemotongan Batch RM ({o.rmConsumptions.length})
                              </div>
                              {o.rmConsumptions.length === 0 ? (
                                <div className="text-slate-400">
                                  Tidak ada pemotongan RM tercatat.
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {o.rmConsumptions.map((c, idx) => (
                                    <span
                                      key={idx}
                                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-xs"
                                    >
                                      LOT: {c.lotNumber || c.stockInventoryId} • Dipakai:{' '}
                                      <strong>{c.qtyUsed}</strong>
                                    </span>
                                  ))}
                                </div>
                              )}
                              {o.defectReason && (
                                <div className="text-rose-700">Alasan NG: {o.defectReason}</div>
                              )}
                              {parsed.plainNotes && (
                                <div className="text-slate-600">Catatan: {parsed.plainNotes}</div>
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
        title="Batalkan Output Produksi?"
        message={`Anda yakin ingin membatalkan output LOT ${voidTarget?.lotNumber || ''}? Stok RM yang terpotong akan dikembalikan otomatis.`}
        confirmLabel="Ya, Batalkan & Kembalikan RM"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
