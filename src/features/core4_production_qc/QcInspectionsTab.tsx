import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Printer,
  Save,
  X,
  Upload,
  Loader2,
  RotateCcw,
  Eye,
  Paperclip,
  Check,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listQcInspectionsApi,
  createQcInspectionApi,
  updateQcInspectionApi,
  deleteQcInspectionApi,
  listProductionStocksApi,
  listSpksApi,
  uploadProductionDocument,
  printProductionHtmlReport,
  extractProductionError,
  QCInspectionPayload,
} from '../../services/productionService';
import { listMdmCustomersApi } from '../../services/financeService';
import { listDeliveryOrdersApi } from '../../services/logisticsService';
import type { QCType, QCInspectionRecord, PQCREntry, PQCRSampleRow, OQCREntry } from '../../types/productionQc';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import { useAuthStore } from '../../store/useAuthStore';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  EXCEL_CELL,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

interface Props {
  qcType: QCType;
}

type OkNg = 'OK' | 'NG';
type OqcCheckVal = 'OK' | 'NG' | 'N/A';

interface IqcRow {
  point: string;
  sampleSize: string;
  spec: string;
  samples: string[]; // Sample 1..10
  okQty: string;
  ngQty: string;
  result: OkNg;
}

type PqcVisualKey =
  | 'color'
  | 'noTelescoping'
  | 'noDirty'
  | 'noDent'
  | 'noHollow'
  | 'noWrinkle'
  | 'noSplice'
  | 'listColor'
  | 'packaging';

type PqcJudgmentVal = 'OK' | 'REWORK' | 'NG';

type OqcChecklistKey = 'box' | 'goods' | 'packing' | 'label' | 'qcPass' | 'rohs' | 'colour';
type OqcJudgementVal = 'OK' | 'NG' | 'HOLD';

const PQC_VISUAL_CHECKS: { key: PqcVisualKey; legacyKey: string; label: string; shortLabel: string }[] = [
  { key: 'color', legacyKey: 'warna', label: 'Warna', shortLabel: 'Warna' },
  { key: 'noTelescoping', legacyKey: 'tidak_teleskoping', label: 'Tidak teleskoping', shortLabel: 'Tidak teleskoping' },
  { key: 'noDirty', legacyKey: 'tidak_kotor', label: 'Tidak kotor', shortLabel: 'Tidak kotor' },
  { key: 'noDent', legacyKey: 'tidak_penyok', label: 'Tidak Penyok', shortLabel: 'Tidak Penyok' },
  { key: 'noHollow', legacyKey: 'tidak_berongga', label: 'Tidak berongga', shortLabel: 'Tidak berongga' },
  { key: 'noWrinkle', legacyKey: 'tidak_berkerut', label: 'Tidak berkerut', shortLabel: 'Tidak berkerut' },
  { key: 'noSplice', legacyKey: 'tidak_sambungan', label: 'Tidak sambungan', shortLabel: 'Tidak sambungan' },
  { key: 'listColor', legacyKey: 'warna_list', label: 'Warna List', shortLabel: 'Warna List' },
  { key: 'packaging', legacyKey: 'kemasan', label: 'Kemasan', shortLabel: 'Kemasan' },
];

const OQC_CHECKLISTS: { key: OqcChecklistKey; legacyKey: string; label: string }[] = [
  { key: 'box', legacyKey: 'chk_box', label: 'Box' },
  { key: 'goods', legacyKey: 'chk_goods', label: 'Goods' },
  { key: 'packing', legacyKey: 'chk_packing', label: 'Packing' },
  { key: 'label', legacyKey: 'chk_label', label: 'Label' },
  { key: 'qcPass', legacyKey: 'chk_qc_pass', label: 'QC Pass' },
  { key: 'rohs', legacyKey: 'chk_rohs', label: 'RoHS' },
  { key: 'colour', legacyKey: 'chk_colour', label: 'Colour' },
];

const DOC_META: Record<
  QCType,
  { formCode: string; docTitle: string; shortDoc: string; subtitle: string }
> = {
  IQC: {
    formCode: 'RM-QC-101 - IQCR (Rev.3-010515)',
    docTitle: 'Incoming Quality Control Report (IQCR)',
    shortDoc: 'RM-QC-101 (Rev.3)',
    subtitle: 'Pemeriksaan Kualitas Bahan Baku Masuk (RM)',
  },
  PQC: {
    formCode: 'RM-QC-102 - PQCR (Rev.6-071125)',
    docTitle: 'In-Process Quality Control Report (PQCR)',
    shortDoc: 'RM-QC-102 (Rev.6)',
    subtitle: 'Pemeriksaan Kualitas Proses Produksi (Size & Visual Check)',
  },
  OQC: {
    formCode: 'RM-QC-103 - OQCR (Rev.4-071022)',
    docTitle: 'Form Quality Control Outgoing (OQCR / COA)',
    shortDoc: 'RM-QC-103 (Rev.04)',
    subtitle: 'Pemeriksaan Kualitas Pengiriman & Penerbitan COA',
  },
};

const todayIso = () => new Date().toISOString().split('T')[0];

const createDefaultIqcRows = (): IqcRow[] => [
  {
    point: 'Dimension (Width)',
    sampleSize: '5',
    spec: '',
    samples: Array(10).fill(''),
    okQty: '5',
    ngQty: '0',
    result: 'OK',
  },
  {
    point: 'Dimension (Length)',
    sampleSize: '5',
    spec: '',
    samples: Array(10).fill(''),
    okQty: '5',
    ngQty: '0',
    result: 'OK',
  },
  {
    point: 'Thickness',
    sampleSize: '5',
    spec: '',
    samples: Array(10).fill(''),
    okQty: '5',
    ngQty: '0',
    result: 'OK',
  },
  {
    point: 'Appearance / Visual',
    sampleSize: '5',
    spec: 'Clean, No Defect',
    samples: Array(10).fill(''),
    okQty: '5',
    ngQty: '0',
    result: 'OK',
  },
  {
    point: 'Adhesion',
    sampleSize: '5',
    spec: '',
    samples: Array(10).fill(''),
    okQty: '5',
    ngQty: '0',
    result: 'OK',
  },
];

const createPqcrSampleRow = (
  sampleNo: number,
  defaults?: Partial<PQCRSampleRow>
): PQCRSampleRow => ({
  sampleNo,
  customerName: defaults?.customerName ?? '',
  productNoPo: defaults?.productNoPo ?? '',
  sizePo: defaults?.sizePo ?? '',
  rmProductCode: defaults?.rmProductCode ?? '',
  lotNumber: defaults?.lotNumber ?? '',
  fgYellowLabelBarcode: defaults?.fgYellowLabelBarcode ?? '',
  widthMm: '',
  lengthM: '',
  diameterMm: '',
  color: 'OK',
  noTelescoping: 'OK',
  noDirty: 'OK',
  noDent: 'OK',
  noHollow: 'OK',
  noWrinkle: 'OK',
  noSplice: 'OK',
  listColor: 'OK',
  packaging: 'OK',
  judgment: 'OK',
});

const createPqcrSampleSet = (defaults?: Partial<PQCRSampleRow>): PQCRSampleRow[] => [
  createPqcrSampleRow(1, defaults),
  createPqcrSampleRow(2, defaults),
  createPqcrSampleRow(3, defaults),
];

const createDefaultPqcrEntry = (no = 1): PQCREntry => ({
  no,
  productionPlanId: null,
  spkNumber: '',
  customerName: '',
  itemId: null,
  productNoPo: '',
  sizePo: '',
  rmProductCode: '',
  lotNumber: '',
  fgYellowLabelBarcode: '',
  routeToRework: false,
  reworkInstruction: '',
  samples: createPqcrSampleSet(),
});

const parsePqcrEntriesFromRecord = (row: QCInspectionRecord): PQCREntry[] => {
  if (Array.isArray(row.pqcrEntries) && row.pqcrEntries.length > 0) {
    return row.pqcrEntries.map((entry, eIdx) => ({
      no: entry.no ?? eIdx + 1,
      productionPlanId: entry.productionPlanId || null,
      spkNumber: entry.spkNumber || '',
      customerName: entry.customerName || '',
      itemId: entry.itemId || null,
      productNoPo: entry.productNoPo || '',
      sizePo: entry.sizePo || '',
      rmProductCode: entry.rmProductCode || '',
      lotNumber: entry.lotNumber || '',
      fgYellowLabelBarcode: entry.fgYellowLabelBarcode || '',
      routeToRework: Boolean(entry.routeToRework),
      reworkInstruction: entry.reworkInstruction || '',
      samples:
        Array.isArray(entry.samples) && entry.samples.length > 0
          ? entry.samples.map((s, sIdx) => ({
              sampleNo: Number(s.sampleNo || ((sIdx % 3) + 1)),
              customerName: s.customerName ?? entry.customerName ?? '',
              productNoPo: s.productNoPo ?? entry.productNoPo ?? '',
              sizePo: s.sizePo ?? entry.sizePo ?? '',
              rmProductCode: s.rmProductCode ?? entry.rmProductCode ?? '',
              lotNumber: s.lotNumber ?? entry.lotNumber ?? '',
              fgYellowLabelBarcode: s.fgYellowLabelBarcode ?? entry.fgYellowLabelBarcode ?? '',
              widthMm: s.widthMm ?? '',
              lengthM: s.lengthM ?? '',
              diameterMm: s.diameterMm ?? '',
              color: String(s.color || 'OK').toUpperCase(),
              noTelescoping: String(s.noTelescoping || 'OK').toUpperCase(),
              noDirty: String(s.noDirty || 'OK').toUpperCase(),
              noDent: String(s.noDent || 'OK').toUpperCase(),
              noHollow: String(s.noHollow || 'OK').toUpperCase(),
              noWrinkle: String(s.noWrinkle || 'OK').toUpperCase(),
              noSplice: String(s.noSplice || 'OK').toUpperCase(),
              listColor: String(s.listColor || 'OK').toUpperCase(),
              packaging: String(s.packaging || 'OK').toUpperCase(),
              judgment: String(s.judgment || 'OK').toUpperCase(),
            }))
          : createPqcrSampleSet({
              customerName: entry.customerName || '',
              productNoPo: entry.productNoPo || '',
              sizePo: entry.sizePo || '',
              rmProductCode: entry.rmProductCode || '',
              lotNumber: entry.lotNumber || '',
              fgYellowLabelBarcode: entry.fgYellowLabelBarcode || '',
            }),
    }));
  }

  // Fallback for legacy single-SPK records stored in inspectionData.pqc_samples_json
  const d = row.inspectionData || {};
  const baseDefaults: Partial<PQCRSampleRow> = {
    customerName: strVal(d, 'customer_name', row.customerName || ''),
    productNoPo: strVal(d, 'product_no_po', row.itemCode || ''),
    sizePo: strVal(d, 'size_po'),
    rmProductCode: strVal(d, 'product_no_rm'),
    lotNumber: row.lotNumber || '',
    fgYellowLabelBarcode: strVal(d, 'label_kuning_fg'),
  };
  let samples: PQCRSampleRow[] = createPqcrSampleSet(baseDefaults);
  const raw = d?.pqc_samples_json;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        samples = parsed.map((r: any, idx: number) => ({
          sampleNo: Number(r?.sampleNo || ((idx % 3) + 1)),
          customerName: baseDefaults.customerName || '',
          productNoPo: baseDefaults.productNoPo || '',
          sizePo: baseDefaults.sizePo || '',
          rmProductCode: baseDefaults.rmProductCode || '',
          lotNumber: baseDefaults.lotNumber || '',
          fgYellowLabelBarcode: baseDefaults.fgYellowLabelBarcode || '',
          widthMm: String(r?.lebarMm ?? ''),
          lengthM: String(r?.panjangM ?? ''),
          diameterMm: String(r?.diameterMm ?? ''),
          color: r?.visual?.warna === 'NG' ? 'NG' : 'OK',
          noTelescoping: r?.visual?.tidak_teleskoping === 'NG' ? 'NG' : 'OK',
          noDirty: r?.visual?.tidak_kotor === 'NG' ? 'NG' : 'OK',
          noDent: r?.visual?.tidak_penyok === 'NG' ? 'NG' : 'OK',
          noHollow: r?.visual?.tidak_berongga === 'NG' ? 'NG' : 'OK',
          noWrinkle: r?.visual?.tidak_berkerut === 'NG' ? 'NG' : 'OK',
          noSplice: r?.visual?.tidak_sambungan === 'NG' ? 'NG' : 'OK',
          listColor: r?.visual?.warna_list === 'NG' ? 'NG' : 'OK',
          packaging: r?.visual?.kemasan === 'NG' ? 'NG' : 'OK',
          judgment: r?.result === 'NG' ? (row.routedToRework ? 'REWORK' : 'NG') : 'OK',
        }));
      }
    } catch {
      // keep default
    }
  }

  return [
    {
      no: 1,
      productionPlanId: row.productionPlanId || null,
      spkNumber: strVal(d, 'spk_no', row.spkNumber || ''),
      customerName: baseDefaults.customerName || '',
      itemId: row.itemId || null,
      productNoPo: baseDefaults.productNoPo || '',
      sizePo: baseDefaults.sizePo || '',
      rmProductCode: baseDefaults.rmProductCode || '',
      lotNumber: baseDefaults.lotNumber || '',
      fgYellowLabelBarcode: baseDefaults.fgYellowLabelBarcode || '',
      routeToRework: Boolean(row.routedToRework),
      reworkInstruction: strVal(d, 'rework_instruction'),
      samples,
    },
  ];
};

const createDefaultOqcrEntry = (no = 1): OQCREntry => ({
  no,
  doNumber: '',
  customerName: '',
  salesPersonName: '',
  stockInventoryId: null,
  itemId: null,
  productCode: '',
  productName: '',
  lotNumber: '',
  quantity: 0,
  box: 'OK',
  goods: 'OK',
  packing: 'OK',
  label: 'OK',
  qcPass: 'OK',
  rohs: 'OK',
  colour: 'OK',
  judgement: 'OK',
});

const parseOqcrEntriesFromRecord = (row: QCInspectionRecord): OQCREntry[] => {
  if (Array.isArray(row.oqcrEntries) && row.oqcrEntries.length > 0) {
    return row.oqcrEntries.map((e, idx) => ({
      no: e.no ?? idx + 1,
      doNumber: e.doNumber || '',
      customerName: e.customerName || '',
      salesPersonName: e.salesPersonName || '',
      stockInventoryId: e.stockInventoryId || null,
      itemId: e.itemId || null,
      productCode: e.productCode || '',
      productName: e.productName || '',
      lotNumber: e.lotNumber || '',
      quantity: Number(e.quantity ?? 0),
      box: String(e.box || 'OK').toUpperCase(),
      goods: String(e.goods || 'OK').toUpperCase(),
      packing: String(e.packing || 'OK').toUpperCase(),
      label: String(e.label || 'OK').toUpperCase(),
      qcPass: String(e.qcPass || 'OK').toUpperCase(),
      rohs: String(e.rohs || 'OK').toUpperCase(),
      colour: String(e.colour || 'OK').toUpperCase(),
      judgement: String(e.judgement || 'OK').toUpperCase(),
    }));
  }

  // Fallback for legacy single-row OQC records
  const d = row.inspectionData || {};
  const getChk = (key: OqcChecklistKey, legacyKey: string): OkNg => {
    const v = String(d?.oqcr_checklist?.[key] ?? d?.[key] ?? d?.[legacyKey] ?? 'OK').toUpperCase();
    return v === 'NG' ? 'NG' : 'OK';
  };
  const qtyNum = Number(String(d?.quantity ?? '').replace(/[^\d.]/g, '')) || Number(row.sampleSizeQty || 0);
  return [
    {
      no: 1,
      doNumber: strVal(d, 'do_number'),
      customerName: row.customerName || strVal(d, 'customer_name'),
      salesPersonName: strVal(d, 'sales_person'),
      stockInventoryId: row.stockInventoryId || null,
      itemId: row.itemId || null,
      productCode: strVal(d, 'product_number', row.itemCode || ''),
      productName: strVal(d, 'product_name', row.itemName || ''),
      lotNumber: row.lotNumber || '',
      quantity: qtyNum,
      box: getChk('box', 'chk_box'),
      goods: getChk('goods', 'chk_goods'),
      packing: getChk('packing', 'chk_packing'),
      label: getChk('label', 'chk_label'),
      qcPass: getChk('qcPass', 'chk_qc_pass'),
      rohs: getChk('rohs', 'chk_rohs'),
      colour: getChk('colour', 'chk_colour'),
      judgement: row.status === 'FAILED' ? 'NG' : row.status === 'HOLD' ? 'HOLD' : 'OK',
    },
  ];
};

const strVal = (data: Record<string, any> | undefined, key: string, fallback = '') => {
  const v = data?.[key];
  return v !== undefined && v !== null && String(v).trim() !== '' ? String(v) : fallback;
};

const parseIqcRows = (data?: Record<string, any>): IqcRow[] => {
  const mapRow = (r: any): IqcRow => ({
    point: String(r?.point || ''),
    sampleSize: String(r?.sampleSize ?? r?.sample_size ?? ''),
    spec: String(r?.spec || ''),
    samples: Array.from({ length: 10 }, (_, i) => String(r?.samples?.[i] ?? '')),
    okQty: String(r?.okQty ?? r?.ok_qty ?? ''),
    ngQty: String(r?.ngQty ?? r?.ng_qty ?? ''),
    result: r?.result === 'NG' ? 'NG' : 'OK',
  });

  const direct = data?.inspection_points ?? data?.inspectionPoints;
  if (Array.isArray(direct) && direct.length > 0) {
    return direct.map(mapRow);
  }

  const raw = data?.iqc_rows_json;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(mapRow);
      }
    } catch {
      // fallback to default
    }
  }
  return createDefaultIqcRows();
};

interface QcDraft {
  // Core backend fields
  stockInventoryId: string;
  productionPlanId: string;
  itemId: string;
  lotNumber: string;
  tdsStandard: string;
  customerName: string;
  coaNumber: string;
  sampleSizeQty: number;
  passQty: number;
  failQty: number;
  status: string;
  routeToRework: boolean;
  reworkInstruction: string;
  notes: string;

  // Shared official document fields (persisted in inspectionData)
  controlNumber: string;
  issuedDate: string;
  inspectionDate: string;
  productName: string;
  productNumber: string;
  attachmentUrl: string;
  signInspector: string;
  signSupervisor: string;
  signManager: string;

  // IQC (RM-QC-101) fields
  supplierName: string;
  purchaseNumber: string;
  logNumber: string;
  packingListNumber: string;
  lotSize: string;
  incomingDate: string;
  iqcRows: IqcRow[];

  // PQC (RM-QC-102 Rev.6 Sheet inproses — Multi-SPK)
  pqcrEntries: PQCREntry[];

  // OQC (RM-QC-103 Rev.4 Sheet R4 — Multi-Baris DO/Produk/Lot)
  oqcrEntries: OQCREntry[];
}

const emptyDraft = (qcType: QCType, defaultInspector = ''): QcDraft => ({
  stockInventoryId: '',
  productionPlanId: '',
  itemId: '',
  lotNumber: '',
  tdsStandard: '',
  customerName: '',
  coaNumber: '',
  sampleSizeQty: qcType === 'PQC' ? 3 : 10,
  passQty: qcType === 'PQC' ? 3 : 10,
  failQty: 0,
  status: 'PASSED',
  routeToRework: false,
  reworkInstruction: '',
  notes: '',

  controlNumber: '',
  issuedDate: todayIso(),
  inspectionDate: todayIso(),
  productName: '',
  productNumber: '',
  attachmentUrl: '',
  signInspector: defaultInspector,
  signSupervisor: qcType === 'OQC' ? 'Londas' : '',
  signManager: qcType === 'OQC' ? 'Samuel' : '',

  supplierName: '',
  purchaseNumber: '',
  logNumber: '',
  packingListNumber: '',
  lotSize: '',
  incomingDate: todayIso(),
  iqcRows: createDefaultIqcRows(),

  pqcrEntries: [createDefaultPqcrEntry(1)],

  oqcrEntries: [createDefaultOqcrEntry(1)],
});

const draftFromRecord = (row: QCInspectionRecord): QcDraft => {
  const d = row.inspectionData || {};
  return {
    stockInventoryId: row.stockInventoryId || '',
    productionPlanId: row.productionPlanId || '',
    itemId: row.itemId || '',
    lotNumber: row.lotNumber || '',
    tdsStandard: row.tdsStandard || strVal(d, 'tds_standard'),
    customerName: row.customerName || strVal(d, 'customer_name'),
    coaNumber: row.coaNumber || strVal(d, 'coa_number'),
    sampleSizeQty: row.sampleSizeQty,
    passQty: row.passQty,
    failQty: row.failQty,
    status: row.status,
    routeToRework: row.routedToRework,
    reworkInstruction: strVal(d, 'rework_instruction'),
    notes: row.notes || '',

    controlNumber: strVal(d, 'control_number', row.inspectionNumber || ''),
    issuedDate: strVal(d, 'issued_date', row.createdAt || todayIso()),
    inspectionDate: strVal(d, 'inspection_date', row.createdAt || todayIso()),
    productName: strVal(d, 'product_name', row.itemName || ''),
    productNumber: strVal(d, 'product_number', row.itemCode || ''),
    attachmentUrl: strVal(d, 'attachment_url'),
    signInspector: strVal(d, 'sign_inspector', row.inspectorName && row.inspectorName !== '-' ? row.inspectorName : ''),
    signSupervisor: strVal(d, 'sign_supervisor', row.qcType === 'OQC' ? 'Londas' : ''),
    signManager: strVal(d, 'sign_manager', row.qcType === 'OQC' ? 'Samuel' : ''),

    supplierName: strVal(d, 'supplier_name'),
    purchaseNumber: strVal(d, 'purchase_number'),
    logNumber: strVal(d, 'log_number'),
    packingListNumber: strVal(d, 'packing_list_number'),
    lotSize: strVal(d, 'lot_size'),
    incomingDate: strVal(d, 'incoming_date', row.createdAt || ''),
    iqcRows: parseIqcRows(d),

    pqcrEntries: parsePqcrEntriesFromRecord(row),

    oqcrEntries: parseOqcrEntriesFromRecord(row),
  };
};

type WorksheetMode = 'list' | 'create' | 'edit' | 'detail';

export const QcInspectionsTab: React.FC<Props> = ({ qcType }) => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const authUser = useAuthStore((s) => s.user);
  const defaultInspectorName = authUser?.fullName || authUser?.name || authUser?.username || '';
  const canWrite =
    isSuperAdmin ||
    isExecutive ||
    userDivision === 'QC' ||
    userDivision === 'PRODUKSI_QC' ||
    userDivision === 'RND';

  const docMeta = DOC_META[qcType];

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [worksheetMode, setWorksheetMode] = useState<WorksheetMode>('list');
  const [selectedQc, setSelectedQc] = useState<QCInspectionRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<QcDraft>(() => emptyDraft(qcType, defaultInspectorName));
  const [uploading, setUploading] = useState(false);
  const [voidTarget, setVoidTarget] = useState<QCInspectionRecord | null>(null);

  useEffect(() => {
    setWorksheetMode('list');
    setSelectedQc(null);
    setEditingId(null);
    setDraft(emptyDraft(qcType, defaultInspectorName));
    setPage(1);
  }, [qcType, defaultInspectorName]);

  const { data: res, isLoading } = useQuery({
    queryKey: ['qcInspections', qcType, page, search, statusFilter],
    queryFn: () =>
      listQcInspectionsApi({
        qcType,
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
      }),
  });
  const list = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.total;

  const { data: holdStocksRes } = useQuery({
    queryKey: ['productionHoldStocksDropdown'],
    queryFn: () => listProductionStocksApi({ page: 1, limit: 100, stockStatus: 'HOLD' }),
    enabled: qcType === 'IQC' || qcType === 'OQC',
  });
  const holdStocks = holdStocksRes?.data || [];

  const { data: spksRes } = useQuery({
    queryKey: ['productionSpksForPqcr'],
    queryFn: () => listSpksApi({ page: 1, limit: 200 }),
    enabled: qcType === 'PQC',
  });
  const spks = spksRes?.data || [];

  const { data: customers = [] } = useQuery({
    queryKey: ['mdmCustomersDropdown'],
    queryFn: listMdmCustomersApi,
    enabled: qcType === 'OQC' || qcType === 'PQC',
  });

  const { data: deliveryOrdersRes } = useQuery({
    queryKey: ['logisticsDeliveryOrdersForOqcr'],
    queryFn: () => listDeliveryOrdersApi({ page: 1, limit: 100 }),
    enabled: qcType === 'OQC',
  });
  const deliveryOrders = deliveryOrdersRes?.data || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['qcInspections'] });
    queryClient.invalidateQueries({ queryKey: ['productionStocks'] });
    queryClient.invalidateQueries({ queryKey: ['productionHoldStocksDropdown'] });
    queryClient.invalidateQueries({ queryKey: ['availableStocksForSpk'] });
    queryClient.invalidateQueries({ queryKey: ['productionReworks'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const createMut = useMutation({
    mutationFn: (p: QCInspectionPayload) => createQcInspectionApi(p),
    onSuccess: (created) => {
      if (qcType === 'IQC' && created.status === 'PASSED') {
        toast.success('IQC PASSED — Stok batch terkait otomatis dirilis dari HOLD → AVAILABLE!');
      } else if (qcType === 'PQC' && (created.status === 'REWORK' || created.routedToRework)) {
        toast.success('PQC tercatat — Tiket 4.5.2 Rework/Repair telah diterbitkan otomatis!');
      } else if (qcType === 'OQC' && created.status === 'PASSED') {
        toast.success(
          `OQC PASSED — COA ${created.coaNumber || ''} terbit & stok FG dirilis AVAILABLE!`
        );
      } else {
        toast.success(`Inspeksi ${qcType} berhasil disimpan`);
      }
      setWorksheetMode('list');
      setSelectedQc(null);
      setEditingId(null);
      setDraft(emptyDraft(qcType));
      invalidateAll();
    },
    onError: (e: any) =>
      toast.error(extractProductionError(e, `Gagal menyimpan inspeksi ${qcType}`).message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, p }: { id: string; p: Partial<QCInspectionPayload> }) =>
      updateQcInspectionApi(id, p),
    onSuccess: () => {
      toast.success(`Inspeksi ${qcType} berhasil diperbarui`);
      setWorksheetMode('list');
      setSelectedQc(null);
      setEditingId(null);
      invalidateAll();
    },
    onError: (e: any) =>
      toast.error(extractProductionError(e, `Gagal memperbarui inspeksi ${qcType}`).message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteQcInspectionApi(id),
    onSuccess: () => {
      toast.success(`Inspeksi ${qcType} berhasil dibatalkan`);
      setVoidTarget(null);
      if (worksheetMode !== 'list') {
        setWorksheetMode('list');
        setSelectedQc(null);
      }
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractProductionError(e, 'Gagal membatalkan inspeksi').message),
  });

  const handleUploadAttachment = async (file: File) => {
    setUploading(true);
    try {
      const docType =
        qcType === 'IQC' ? 'tds_report' : qcType === 'OQC' ? 'coa_attachment' : 'qc_photo';
      const url = await uploadProductionDocument(docType, file);
      setDraft((prev) => ({ ...prev, attachmentUrl: url }));
      toast.success('Dokumen lampiran QC berhasil diunggah');
    } catch (e: any) {
      toast.error(e?.message || 'Gagal mengunggah dokumen QC');
    } finally {
      setUploading(false);
    }
  };

  const openCreate = () => {
    setSelectedQc(null);
    setEditingId(null);
    setDraft(emptyDraft(qcType, defaultInspectorName));
    setWorksheetMode('create');
  };

  const openEdit = (row: QCInspectionRecord) => {
    setSelectedQc(row);
    setEditingId(row.id);
    setDraft(draftFromRecord(row));
    setWorksheetMode('edit');
  };

  const openDetail = (row: QCInspectionRecord) => {
    setSelectedQc(row);
    setEditingId(null);
    setDraft(draftFromRecord(row));
    setWorksheetMode('detail');
  };

  const handleSave = () => {
    const inspectionData: Record<string, any> = {
      form_code: docMeta.formCode,
    };

    const put = (key: string, val: string | number | undefined | null) => {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        inspectionData[key] = typeof val === 'number' ? val : String(val).trim();
      }
    };

    put('control_number', draft.controlNumber);
    put('inspection_date', draft.inspectionDate);
    put('sign_inspector', draft.signInspector);
    put('sign_supervisor', draft.signSupervisor);
    put('sign_manager', draft.signManager);
    put('attachment_url', draft.attachmentUrl);

    if (qcType === 'IQC') {
      put('issued_date', draft.issuedDate);
      put('supplier_name', draft.supplierName);
      put('product_name', draft.productName);
      put('product_number', draft.productNumber);
      put('purchase_number', draft.purchaseNumber);
      put('log_number', draft.logNumber);
      put('packing_list_number', draft.packingListNumber);
      put('lot_size', draft.lotSize);
      put('incoming_date', draft.incomingDate);
      inspectionData.inspection_points = draft.iqcRows.map((r, idx) => ({
        no: idx + 1,
        point: r.point,
        sample_size: r.sampleSize,
        spec: r.spec,
        samples: r.samples,
        ok_qty: r.okQty === '' ? 0 : Number(r.okQty) || 0,
        ng_qty: r.ngQty === '' ? 0 : Number(r.ngQty) || 0,
        result: r.result,
      }));
      put('iqc_rows_json', JSON.stringify(draft.iqcRows));
    } else if (qcType === 'PQC') {
      const entries = draft.pqcrEntries.filter(
        (e) =>
          (e.productionPlanId && e.productionPlanId.trim() !== '') ||
          (e.spkNumber && e.spkNumber.trim() !== '') ||
          e.samples.some(
            (s) =>
              (s.customerName && s.customerName.trim() !== '') ||
              (s.productNoPo && s.productNoPo.trim() !== '') ||
              (s.lotNumber && s.lotNumber.trim() !== '') ||
              String(s.widthMm ?? '').trim() !== '' ||
              String(s.lengthM ?? '').trim() !== '' ||
              String(s.diameterMm ?? '').trim() !== ''
          )
      );
      if (entries.length === 0) {
        toast.error('Tambahkan minimal 1 blok SPK pada lembar PQCR');
        return;
      }
      const normalizedEntries: PQCREntry[] = entries.map((entry, idx) => {
        const hasRework = entry.samples.some((s) => String(s.judgment).toUpperCase() === 'REWORK');
        return {
          no: idx + 1,
          productionPlanId: entry.productionPlanId || null,
          spkNumber: entry.spkNumber || null,
          customerName: entry.customerName || entry.samples[0]?.customerName || null,
          itemId: entry.itemId || null,
          productNoPo: entry.productNoPo || entry.samples[0]?.productNoPo || null,
          sizePo: entry.sizePo || entry.samples[0]?.sizePo || null,
          rmProductCode: entry.rmProductCode || entry.samples[0]?.rmProductCode || null,
          lotNumber: entry.lotNumber || entry.samples[0]?.lotNumber || null,
          fgYellowLabelBarcode:
            entry.fgYellowLabelBarcode || entry.samples[0]?.fgYellowLabelBarcode || null,
          routeToRework: hasRework,
          reworkInstruction: hasRework ? entry.reworkInstruction || null : null,
          samples: entry.samples.map((s, sIdx) => ({
            sampleNo: Number(s.sampleNo || ((sIdx % 3) + 1)),
            customerName: s.customerName || entry.customerName || null,
            productNoPo: s.productNoPo || entry.productNoPo || null,
            sizePo: s.sizePo || entry.sizePo || null,
            rmProductCode: s.rmProductCode || entry.rmProductCode || null,
            lotNumber: s.lotNumber || entry.lotNumber || null,
            fgYellowLabelBarcode: s.fgYellowLabelBarcode || entry.fgYellowLabelBarcode || null,
            widthMm: s.widthMm === '' ? null : s.widthMm,
            lengthM: s.lengthM === '' ? null : s.lengthM,
            diameterMm: s.diameterMm === '' ? null : s.diameterMm,
            color: s.color || 'OK',
            noTelescoping: s.noTelescoping || 'OK',
            noDirty: s.noDirty || 'OK',
            noDent: s.noDent || 'OK',
            noHollow: s.noHollow || 'OK',
            noWrinkle: s.noWrinkle || 'OK',
            noSplice: s.noSplice || 'OK',
            listColor: s.listColor || 'OK',
            packaging: s.packaging || 'OK',
            judgment: s.judgment || 'OK',
          })),
        };
      });

      const firstEntry = normalizedEntries[0];
      const payload: QCInspectionPayload = {
        qcType: 'PQC',
        referenceType: 'PRODUCTION',
        inspectionNumber: draft.controlNumber.trim() || null,
        inspectorName: draft.signInspector.trim() || null,
        productionPlanId: firstEntry?.productionPlanId || null,
        itemId: firstEntry?.itemId || null,
        lotNumber: firstEntry?.lotNumber || null,
        pqcrEntries: normalizedEntries,
        inspectionData,
        notes: draft.notes || null,
      };
      if (editingId) updateMut.mutate({ id: editingId, p: payload });
      else createMut.mutate(payload);
      return;
    } else {
      const validRows = draft.oqcrEntries.filter(
        (r) =>
          (r.doNumber && r.doNumber.trim() !== '') ||
          (r.customerName && r.customerName.trim() !== '') ||
          (r.productCode && r.productCode.trim() !== '') ||
          (r.productName && r.productName.trim() !== '') ||
          (r.lotNumber && r.lotNumber.trim() !== '') ||
          Boolean(r.stockInventoryId) ||
          Number(r.quantity) > 0
      );
      if (validRows.length === 0) {
        toast.error('Tambahkan minimal 1 baris DO / Produk pada lembar OQCR');
        return;
      }

      const normalizedEntries: OQCREntry[] = validRows.map((r, idx) => ({
        no: idx + 1,
        doNumber: r.doNumber?.trim() || null,
        customerName: r.customerName?.trim() || null,
        salesPersonName: r.salesPersonName?.trim() || null,
        stockInventoryId: r.stockInventoryId || null,
        itemId: r.itemId || null,
        productCode: r.productCode?.trim() || null,
        productName: r.productName?.trim() || null,
        lotNumber: r.lotNumber?.trim() || null,
        quantity: Number(r.quantity) || 0,
        box: r.box || 'OK',
        goods: r.goods || 'OK',
        packing: r.packing || 'OK',
        label: r.label || 'OK',
        qcPass: r.qcPass || 'OK',
        rohs: r.rohs || 'OK',
        colour: r.colour || 'OK',
        judgement: r.judgement || 'OK',
      }));

      put('doc_no', 'RM-QC-103 (Rev.04)');
      const firstRow = normalizedEntries[0];
      const payload: QCInspectionPayload = {
        qcType: 'OQC',
        referenceType: 'DO',
        inspectionNumber: draft.controlNumber.trim() || null,
        inspectionDate: draft.inspectionDate || null,
        inspectorName: draft.signInspector.trim() || null,
        supervisorName: draft.signSupervisor.trim() || null,
        managerName: draft.signManager.trim() || null,
        stockInventoryId: firstRow?.stockInventoryId || null,
        itemId: firstRow?.itemId || null,
        lotNumber: firstRow?.lotNumber || null,
        customerName: firstRow?.customerName || null,
        coaNumber: draft.coaNumber.trim() || null,
        oqcrEntries: normalizedEntries,
        inspectionData,
        notes: draft.notes || null,
      };
      if (editingId) updateMut.mutate({ id: editingId, p: payload });
      else createMut.mutate(payload);
      return;
    }

    const payload: QCInspectionPayload = {
      qcType,
      referenceType: 'RECEIPT',
      stockInventoryId: draft.stockInventoryId || null,
      itemId: draft.itemId || null,
      lotNumber: draft.lotNumber || null,
      inspectionData,
      notes: draft.notes || null,
    };

    if (editingId) updateMut.mutate({ id: editingId, p: payload });
    else createMut.mutate(payload);
  };

  const renderBadge = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'PASSED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
          PASSED
        </span>
      );
    if (s === 'REWORK')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold">
          REWORK
        </span>
      );
    if (s === 'FAILED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">
          FAILED
        </span>
      );
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
        {s || 'HOLD'}
      </span>
    );
  };

  const renderCheckPill = (val: string) => {
    const v = (val || '').toUpperCase();
    if (v === 'OK')
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[11px] font-bold">
          ✓ OK
        </span>
      );
    if (v === 'NG')
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[11px] font-bold">
          ✗ NG
        </span>
      );
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-bold">
        {v || 'N/A'}
      </span>
    );
  };

  const printPathFor = (id: string) =>
    qcType === 'OQC' ? `/qc/inspections/${id}/print-coa` : `/qc/inspections/${id}/print-report`;

  const totals = useMemo(
    () =>
      list.reduce(
        (acc, r) => ({
          sample: acc.sample + (Number(r.sampleSizeQty) || 0),
          pass: acc.pass + (Number(r.passQty) || 0),
          fail: acc.fail + (Number(r.failQty) || 0),
        }),
        { sample: 0, pass: 0, fail: 0 }
      ),
    [list]
  );

  // Tailored Excel columns + CSV export per official PT St. Morita QC document
  const excelColumns: ExcelColumn<QCInspectionRecord>[] = useMemo(() => {
    const commonQtyAndStatus: ExcelColumn<QCInspectionRecord>[] = [
      {
        key: 'sampleSizeQty',
        header: 'Sample',
        align: 'right',
        mono: true,
        getValue: (r) => r.sampleSizeQty,
        footer: totals.sample.toLocaleString('id-ID'),
      },
      {
        key: 'passQty',
        header: 'Pass',
        align: 'right',
        mono: true,
        getValue: (r) => r.passQty,
        render: (r) => <span className="font-bold text-emerald-700">{r.passQty}</span>,
        footer: <span className="text-emerald-700">{totals.pass.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'failQty',
        header: 'Fail',
        align: 'right',
        mono: true,
        getValue: (r) => r.failQty,
        render: (r) => <span className="font-bold text-rose-600">{r.failQty}</span>,
        footer: <span className="text-rose-600">{totals.fail.toLocaleString('id-ID')}</span>,
      },
      {
        key: 'status',
        header: 'Judgement',
        align: 'center',
        getValue: (r) => r.status,
        render: (r) => renderBadge(r.status),
      },
      {
        key: 'sign_inspector',
        header: 'Inspector',
        minWidth: 'min-w-[120px]',
        getValue: (r) => strVal(r.inspectionData, 'sign_inspector', r.inspectorName || '-'),
      },
      {
        key: 'sign_supervisor',
        header: 'Supervisor',
        minWidth: 'min-w-[120px]',
        getValue: (r) => strVal(r.inspectionData, 'sign_supervisor', '-'),
      },
      {
        key: 'sign_manager',
        header: 'Manager',
        minWidth: 'min-w-[120px]',
        getValue: (r) => strVal(r.inspectionData, 'sign_manager', '-'),
      },
      {
        key: 'notes',
        header: 'Remark',
        minWidth: 'min-w-[180px]',
        getValue: (r) => r.notes || '-',
      },
    ];

    if (qcType === 'IQC') {
      return [
        {
          key: 'controlNumber',
          header: 'Control Number',
          mono: true,
          minWidth: 'min-w-[140px]',
          getValue: (r) =>
            strVal(r.inspectionData, 'control_number', r.inspectionNumber || r.id.slice(0, 8)),
        },
        {
          key: 'inspectionDate',
          header: 'Inspection Date',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'inspection_date', r.createdAt || '-'),
        },
        {
          key: 'issuedDate',
          header: 'Issued Date',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'issued_date', '-'),
        },
        {
          key: 'supplierName',
          header: 'Supplier Name',
          minWidth: 'min-w-[160px]',
          getValue: (r) => strVal(r.inspectionData, 'supplier_name', '-'),
        },
        {
          key: 'productNumber',
          header: 'Product Number',
          mono: true,
          minWidth: 'min-w-[130px]',
          getValue: (r) => strVal(r.inspectionData, 'product_number', r.itemCode || '-'),
        },
        {
          key: 'productName',
          header: 'Product Name',
          minWidth: 'min-w-[180px]',
          getValue: (r) => strVal(r.inspectionData, 'product_name', r.itemName || '-'),
        },
        {
          key: 'lotNumber',
          header: 'Lot Number',
          mono: true,
          minWidth: 'min-w-[130px]',
          getValue: (r) => r.lotNumber || '-',
        },
        {
          key: 'purchaseNumber',
          header: 'Purchase No',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'purchase_number', '-'),
        },
        {
          key: 'logNumber',
          header: 'LOG Number',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'log_number', '-'),
        },
        {
          key: 'packingListNumber',
          header: 'Packing List No',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'packing_list_number', '-'),
        },
        {
          key: 'lotSize',
          header: 'Lot Size',
          align: 'right',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'lot_size', '-'),
        },
        {
          key: 'incomingDate',
          header: 'Incoming Date',
          mono: true,
          getValue: (r) => strVal(r.inspectionData, 'incoming_date', '-'),
        },
        {
          key: 'iqcPointsSummary',
          header: 'Inspection Points',
          minWidth: 'min-w-[130px]',
          align: 'center',
          getValue: (r) => {
            if (!r.inspectionData?.inspection_points && !r.inspectionData?.iqc_rows_json) return '-';
            const rows = parseIqcRows(r.inspectionData);
            const ok = rows.filter((x) => x.result === 'OK').length;
            const ng = rows.filter((x) => x.result === 'NG').length;
            return `${ok} OK / ${ng} NG`;
          },
        },
        ...commonQtyAndStatus,
      ];
    }

    if (qcType === 'PQC') {
      return [
        {
          key: 'controlNumber',
          header: 'PQCR No',
          mono: true,
          minWidth: 'min-w-[150px]',
          getValue: (r) =>
            r.inspectionNumber || strVal(r.inspectionData, 'control_number', r.id.slice(0, 8)),
        },
        {
          key: 'inspector',
          header: 'Inspector',
          minWidth: 'min-w-[140px]',
          getValue: (r) =>
            strVal(r.inspectionData, 'sign_inspector', r.inspectorName || '-'),
        },
        {
          key: 'spkNumbers',
          header: 'Daftar No. SPK',
          mono: true,
          minWidth: 'min-w-[200px]',
          getValue: (r) =>
            (r.spkNumbers && r.spkNumbers.length > 0
              ? r.spkNumbers.join(', ')
              : strVal(r.inspectionData, 'spk_no', r.spkNumber || '-')),
        },
        {
          key: 'totalSpk',
          header: 'Jumlah SPK',
          align: 'center',
          mono: true,
          getValue: (r) => r.totalSpk ?? (r.spkNumbers?.length || 1),
          render: (r) => (
            <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-xs font-bold">
              {r.totalSpk ?? (r.spkNumbers?.length || 1)} SPK
            </span>
          ),
        },
        {
          key: 'routedToRework',
          header: 'Route Rework',
          align: 'center',
          getValue: (r) => (r.routedToRework ? 'YA' : 'TIDAK'),
        },
        ...commonQtyAndStatus,
      ];
    }

    // OQC (RM-QC-103 Rev.4 Sheet R4 — Multi-Baris DO/Produk/Lot)
    return [
      {
        key: 'controlNumber',
        header: 'Control No (OQCR)',
        mono: true,
        minWidth: 'min-w-[150px]',
        getValue: (r) =>
          r.inspectionNumber || strVal(r.inspectionData, 'control_number', r.id.slice(0, 8)),
      },
      {
        key: 'inspectionDate',
        header: 'Date',
        mono: true,
        getValue: (r) => strVal(r.inspectionData, 'inspection_date', r.createdAt || '-'),
      },
      {
        key: 'doNumbers',
        header: 'Daftar NO. DO',
        mono: true,
        minWidth: 'min-w-[180px]',
        getValue: (r) =>
          r.doNumbers && r.doNumbers.length > 0
            ? r.doNumbers.join(', ')
            : strVal(r.inspectionData, 'do_number', '-'),
      },
      {
        key: 'totalRows',
        header: 'Baris',
        align: 'center',
        mono: true,
        getValue: (r) => r.totalRows ?? (r.oqcrEntries?.length || 1),
        render: (r) => (
          <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-xs font-bold">
            {r.totalRows ?? (r.oqcrEntries?.length || 1)} baris
          </span>
        ),
      },
      {
        key: 'customerName',
        header: 'Customer',
        minWidth: 'min-w-[160px]',
        getValue: (r) =>
          r.oqcrEntries && r.oqcrEntries.length > 0
            ? Array.from(new Set(r.oqcrEntries.map((e) => e.customerName).filter(Boolean))).join(', ') || '-'
            : r.customerName || '-',
      },
      {
        key: 'totalQuantity',
        header: 'Total Qty',
        align: 'right',
        mono: true,
        getValue: (r) => r.totalQuantity ?? Number(strVal(r.inspectionData, 'quantity', '0') || 0),
      },
      {
        key: 'coaNumber',
        header: 'No. COA',
        mono: true,
        minWidth: 'min-w-[150px]',
        getValue: (r) => r.coaNumber || '-',
      },
      ...commonQtyAndStatus,
    ];
  }, [qcType, totals]);

  // ─── WORKSHEET MODE (CREATE / EDIT / DETAIL) ─────────────────────────────────
  if (worksheetMode !== 'list') {
    const isReadOnly = worksheetMode === 'detail';
    const viewDraft = draft;

    const updateIqcRow = (idx: number, patch: Partial<IqcRow>) => {
      setDraft((prev) => ({
        ...prev,
        iqcRows: prev.iqcRows.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
      }));
    };

    const updateIqcSampleCell = (rowIdx: number, sampleIdx: number, val: string) => {
      setDraft((prev) => ({
        ...prev,
        iqcRows: prev.iqcRows.map((row, i) =>
          i === rowIdx
            ? { ...row, samples: row.samples.map((s, si) => (si === sampleIdx ? val : s)) }
            : row
        ),
      }));
    };

    const addPqcrEntry = () => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: [...prev.pqcrEntries, createDefaultPqcrEntry(prev.pqcrEntries.length + 1)],
      }));
    };

    const removePqcrEntry = (entryIdx: number) => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries
          .filter((_, i) => i !== entryIdx)
          .map((e, ni) => ({ ...e, no: ni + 1 })),
      }));
    };

    const selectSpkForPqcrEntry = (entryIdx: number, spkId: string) => {
      const spk = spks.find((x) => x.id === spkId);
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries.map((entry, idx) => {
          if (idx !== entryIdx) return entry;
          if (!spk) {
            return { ...entry, productionPlanId: null, spkNumber: '' };
          }
          const rmCode =
            spk.spkProcessStages?.process_1?.sections?.bahan_baku?.[0]?.kode_barang ||
            spk.itemCode ||
            '';
          const nextCustomer = spk.customerName || '';
          const nextProductNo = spk.itemCode || spk.itemName || '';
          const nextSize = spk.orderSize || '';
          const nextLot = spk.lotNumber || '';
          return {
            ...entry,
            productionPlanId: spk.id,
            spkNumber: spk.spkNumber || '',
            customerName: nextCustomer,
            itemId: spk.itemId || null,
            productNoPo: nextProductNo,
            sizePo: nextSize,
            rmProductCode: rmCode,
            lotNumber: nextLot,
            samples: entry.samples.map((s) => ({
              ...s,
              customerName: !s.customerName || s.customerName === entry.customerName ? nextCustomer : s.customerName,
              productNoPo: !s.productNoPo || s.productNoPo === entry.productNoPo ? nextProductNo : s.productNoPo,
              sizePo: !s.sizePo || s.sizePo === entry.sizePo ? nextSize : s.sizePo,
              rmProductCode: !s.rmProductCode || s.rmProductCode === entry.rmProductCode ? rmCode : s.rmProductCode,
              lotNumber: !s.lotNumber || s.lotNumber === entry.lotNumber ? nextLot : s.lotNumber,
            })),
          };
        }),
      }));
    };

    const updatePqcrEntryField = (entryIdx: number, patch: Partial<PQCREntry>) => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries.map((e, i) => (i === entryIdx ? { ...e, ...patch } : e)),
      }));
    };

    const addPqcrSampleSet = (entryIdx: number) => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries.map((entry, idx) => {
          if (idx !== entryIdx) return entry;
          const defaults: Partial<PQCRSampleRow> = {
            customerName: entry.customerName || '',
            productNoPo: entry.productNoPo || '',
            sizePo: entry.sizePo || '',
            rmProductCode: entry.rmProductCode || '',
            lotNumber: entry.lotNumber || '',
            fgYellowLabelBarcode: entry.fgYellowLabelBarcode || '',
          };
          return {
            ...entry,
            samples: [...entry.samples, ...createPqcrSampleSet(defaults)],
          };
        }),
      }));
    };

    const removeLastPqcrSampleSet = (entryIdx: number) => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries.map((entry, idx) => {
          if (idx !== entryIdx || entry.samples.length <= 3) return entry;
          return {
            ...entry,
            samples: entry.samples.slice(0, Math.max(3, entry.samples.length - 3)),
          };
        }),
      }));
    };

    const updatePqcrSample = (
      entryIdx: number,
      sampleIdx: number,
      patch: Partial<PQCRSampleRow>
    ) => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries.map((entry, eIdx) =>
          eIdx !== entryIdx
            ? entry
            : {
                ...entry,
                samples: entry.samples.map((s, sIdx) =>
                  sIdx === sampleIdx ? { ...s, ...patch } : s
                ),
              }
        ),
      }));
    };

    const togglePqcrVisual = (entryIdx: number, sampleIdx: number, key: PqcVisualKey) => {
      setDraft((prev) => ({
        ...prev,
        pqcrEntries: prev.pqcrEntries.map((entry, eIdx) => {
          if (eIdx !== entryIdx) return entry;
          return {
            ...entry,
            samples: entry.samples.map((s, sIdx) => {
              if (sIdx !== sampleIdx) return s;
              const nextVal: OkNg = s[key] === 'OK' ? 'NG' : 'OK';
              const updated: PQCRSampleRow = { ...s, [key]: nextVal };
              const anyNg = PQC_VISUAL_CHECKS.some((vc) => updated[vc.key] === 'NG');
              if (anyNg && updated.judgment === 'OK') {
                updated.judgment = 'NG';
              } else if (!anyNg && updated.judgment === 'NG') {
                updated.judgment = 'OK';
              }
              return updated;
            }),
          };
        }),
      }));
    };

    const addOqcrRow = () => {
      setDraft((prev) => ({
        ...prev,
        oqcrEntries: [...prev.oqcrEntries, createDefaultOqcrEntry(prev.oqcrEntries.length + 1)],
      }));
    };

    const removeOqcrRow = (rowIdx: number) => {
      setDraft((prev) => ({
        ...prev,
        oqcrEntries: prev.oqcrEntries
          .filter((_, i) => i !== rowIdx)
          .map((r, ni) => ({ ...r, no: ni + 1 })),
      }));
    };

    const updateOqcrRow = (rowIdx: number, patch: Partial<OQCREntry>) => {
      setDraft((prev) => ({
        ...prev,
        oqcrEntries: prev.oqcrEntries.map((r, i) => (i === rowIdx ? { ...r, ...patch } : r)),
      }));
    };

    const selectDoForOqcrRow = (rowIdx: number, doNumberVal: string) => {
      const matched = deliveryOrders.find((d) => d.doNumber === doNumberVal);
      updateOqcrRow(rowIdx, {
        doNumber: doNumberVal,
        ...(matched
          ? {
              customerName: matched.customerName || undefined,
              salesPersonName: matched.salesPerson || undefined,
            }
          : {}),
      });
    };

    const selectBatchForOqcrRow = (rowIdx: number, stockId: string) => {
      const st = holdStocks.find((x) => x.id === stockId);
      if (!st) {
        updateOqcrRow(rowIdx, { stockInventoryId: null });
        return;
      }
      updateOqcrRow(rowIdx, {
        stockInventoryId: st.id,
        itemId: st.itemId || null,
        productCode: st.itemCode || '',
        productName: st.itemName || '',
        lotNumber: st.lotNumber || '',
        quantity: Number(st.qty) || 0,
      });
    };

    const toggleOqcrChecklist = (rowIdx: number, key: OqcChecklistKey) => {
      setDraft((prev) => ({
        ...prev,
        oqcrEntries: prev.oqcrEntries.map((row, idx) => {
          if (idx !== rowIdx) return row;
          const nextVal: OkNg = String(row[key] || 'OK').toUpperCase() === 'OK' ? 'NG' : 'OK';
          const updated: OQCREntry = { ...row, [key]: nextVal };
          const anyNg = OQC_CHECKLISTS.some((chk) => String(updated[chk.key] || 'OK').toUpperCase() === 'NG');
          if (anyNg) {
            updated.judgement = 'NG';
          } else if (String(updated.judgement).toUpperCase() === 'NG') {
            updated.judgement = 'OK';
          }
          return updated;
        }),
      }));
    };

    const setAllOqcrChecklistsOk = () => {
      setDraft((prev) => ({
        ...prev,
        oqcrEntries: prev.oqcrEntries.map((row) => ({
          ...row,
          box: 'OK',
          goods: 'OK',
          packing: 'OK',
          label: 'OK',
          qcPass: 'OK',
          rohs: 'OK',
          colour: 'OK',
          judgement: 'OK',
        })),
      }));
    };

    return (
      <>
        <ExcelWorksheetShell
          onBack={() => {
            setWorksheetMode('list');
            setSelectedQc(null);
            setEditingId(null);
          }}
          docTitle={
            worksheetMode === 'create'
              ? `AUTO-${qcType} BARU`
              : viewDraft.controlNumber ||
                selectedQc?.inspectionNumber ||
                selectedQc?.id.slice(0, 8) ||
                qcType
          }
          badge={renderBadge(isReadOnly ? selectedQc?.status || 'HOLD' : viewDraft.status)}
          formCode={docMeta.formCode}
          sheetTitle={
            worksheetMode === 'create'
              ? `Baru — ${docMeta.docTitle}`
              : worksheetMode === 'edit'
              ? `Edit — ${docMeta.docTitle}`
              : `Detail — ${docMeta.docTitle}`
          }
          modeHint={isReadOnly ? 'MODE: READ-ONLY' : 'MODE: EXCEL ENTRY'}
          actions={
            isReadOnly && selectedQc ? (
              <>
                {qcType === 'OQC' ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        printProductionHtmlReport(`/qc/inspections/${selectedQc.id}/print-report`).catch(
                          (e) => toast.error(e?.message || 'Gagal mencetak dokumen OQCR')
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <Printer className="w-4 h-4" /> Cetak OQCR
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printProductionHtmlReport(`/qc/inspections/${selectedQc.id}/print-coa`).catch(
                          (e) => toast.error(e?.message || 'Gagal mencetak dokumen COA')
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
                    >
                      <Printer className="w-4 h-4" /> Cetak COA
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      printProductionHtmlReport(printPathFor(selectedQc.id)).catch((e) =>
                        toast.error(e?.message || 'Gagal mencetak dokumen QC')
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-4 h-4" /> Cetak {qcType === 'IQC' ? 'IQCR' : 'PQCR'}
                  </button>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedQc)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" /> Edit
                  </button>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setVoidTarget(selectedQc)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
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
                  disabled={createMut.isPending || updateMut.isPending || uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" /> Simpan Inspeksi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorksheetMode('list');
                    setSelectedQc(null);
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
          {/* Customer & DO datalists for OQC & PQC */}
          {(qcType === 'OQC' || qcType === 'PQC') && (
            <datalist id="qc-mdm-customers-list">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          )}
          {qcType === 'OQC' && (
            <datalist id="qc-delivery-orders-list">
              {deliveryOrders.map((doRec) => (
                <option key={doRec.id} value={doRec.doNumber}>
                  {doRec.doNumber} — {doRec.customerName || '-'}
                </option>
              ))}
            </datalist>
          )}

          {/* ═══════════════ 1. IQC: RM-QC-101 - IQCR (Rev.3-010515) ═══════════════ */}
          {qcType === 'IQC' && (
            <>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  A. Header Dokumen — {docMeta.formCode}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <tbody>
                      <tr>
                        <td className={`${EXCEL_CELL.label} w-44`}>Batch HOLD (RM)</td>
                        <td className={EXCEL_CELL.value} colSpan={3}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                              {selectedQc?.itemName || viewDraft.productName || '-'}{' '}
                              {selectedQc?.lotNumber ? `(LOT: ${selectedQc.lotNumber})` : ''}
                            </div>
                          ) : (
                            <select
                              value={viewDraft.stockInventoryId}
                              onChange={(e) => {
                                const st = holdStocks.find((x) => x.id === e.target.value);
                                setDraft((prev) => ({
                                  ...prev,
                                  stockInventoryId: e.target.value,
                                  itemId: st?.itemId || prev.itemId,
                                  lotNumber: st?.lotNumber || prev.lotNumber,
                                  productName: st?.itemName || prev.productName,
                                  productNumber: st?.itemCode || prev.productNumber,
                                  lotSize: st ? `${st.qty} ${st.unit || ''}`.trim() : prev.lotSize,
                                }));
                              }}
                              className={EXCEL_CELL.input}
                            >
                              <option value="">-- Pilih Batch HOLD Bahan Baku (RM) --</option>
                              {holdStocks.map((st) => (
                                <option key={st.id} value={st.id}>
                                  [{st.lotNumber}] {st.itemCode ? `${st.itemCode} - ` : ''}
                                  {st.itemName} (Qty: {st.qty} {st.unit || ''})
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={`${EXCEL_CELL.label} w-44`}>Control Number</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                              {viewDraft.controlNumber || selectedQc?.inspectionNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="IQCR-XXXX (auto jika kosong)"
                              value={viewDraft.controlNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, controlNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={`${EXCEL_CELL.label} w-44`}>Issued Date</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.issuedDate || '-'}
                            </div>
                          ) : (
                            <input
                              type="date"
                              value={viewDraft.issuedDate}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, issuedDate: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Inspection Date</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.inspectionDate || '-'}
                            </div>
                          ) : (
                            <input
                              type="date"
                              value={viewDraft.inspectionDate}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, inspectionDate: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Incoming Date</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.incomingDate || '-'}
                            </div>
                          ) : (
                            <input
                              type="date"
                              value={viewDraft.incomingDate}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, incomingDate: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Supplier Name</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {viewDraft.supplierName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Nama Supplier..."
                              value={viewDraft.supplierName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, supplierName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Lot Size</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.lotSize || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="cth: 50 Roll / 1000 m"
                              value={viewDraft.lotSize}
                              onChange={(e) => setDraft({ ...viewDraft, lotSize: e.target.value })}
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Product Name</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                              {viewDraft.productName || selectedQc?.itemName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Nama Produk RM..."
                              value={viewDraft.productName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, productName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Product Number</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.productNumber || selectedQc?.itemCode || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Kode Produk..."
                              value={viewDraft.productNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, productNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Lot Number</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div
                              className={`${EXCEL_CELL.readValue} font-mono font-bold text-blue-700`}
                            >
                              {viewDraft.lotNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="No. LOT"
                              value={viewDraft.lotNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, lotNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Purchase Number</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.purchaseNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="No. PO"
                              value={viewDraft.purchaseNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, purchaseNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>LOG Number</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.logNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="No. LOG"
                              value={viewDraft.logNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, logNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Packing List Number</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.packingListNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="No. Packing List"
                              value={viewDraft.packingListNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, packingListNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* IQC Inspection Points Table */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    B. Inspection Points Table (Sample 1 – Sample 10)
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          iqcRows: [
                            ...prev.iqcRows,
                            {
                              point: '',
                              sampleSize: '5',
                              spec: '',
                              samples: Array(10).fill(''),
                              okQty: '',
                              ngQty: '',
                              result: 'OK',
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Inspection Point
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-[11px] font-bold text-slate-700 uppercase">
                        <th className="border border-slate-300 px-2 py-2 text-center w-10">No</th>
                        <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[160px]">
                          Inspection Point
                        </th>
                        <th className="border border-slate-300 px-2 py-2 text-center w-20">
                          Sample Size
                        </th>
                        <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[120px]">
                          Spec
                        </th>
                        {Array.from({ length: 10 }, (_, i) => (
                          <th
                            key={i}
                            className="border border-slate-300 px-1.5 py-2 text-center min-w-[60px]"
                          >
                            S{i + 1}
                          </th>
                        ))}
                        <th className="border border-slate-300 px-2 py-2 text-center min-w-[90px]">
                          OK / NG Qty
                        </th>
                        <th className="border border-slate-300 px-2 py-2 text-center w-20">
                          Result
                        </th>
                        {!isReadOnly && (
                          <th className="border border-slate-300 px-2 py-2 text-center w-12">
                            Del
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {viewDraft.iqcRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-blue-50/20">
                          <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500 bg-slate-50">
                            {rIdx + 1}
                          </td>
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2.5 py-1.5 font-semibold text-slate-800">
                                {row.point || '-'}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={row.point}
                                placeholder="Inspection point..."
                                onChange={(e) => updateIqcRow(rIdx, { point: e.target.value })}
                                className="w-full px-2.5 py-1.5 text-xs focus:outline-none focus:bg-blue-50/60"
                              />
                            )}
                          </td>
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2 py-1.5 text-center font-mono">
                                {row.sampleSize || '-'}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={row.sampleSize}
                                onChange={(e) => updateIqcRow(rIdx, { sampleSize: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs font-mono text-center focus:outline-none focus:bg-blue-50/60"
                              />
                            )}
                          </td>
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2.5 py-1.5 font-mono text-slate-700">
                                {row.spec || '-'}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={row.spec}
                                placeholder="Spec / Tol."
                                onChange={(e) => updateIqcRow(rIdx, { spec: e.target.value })}
                                className="w-full px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:bg-blue-50/60"
                              />
                            )}
                          </td>
                          {row.samples.map((sv, sIdx) => (
                            <td key={sIdx} className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-1.5 py-1.5 text-center font-mono text-slate-700">
                                  {sv || '-'}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  value={sv}
                                  onChange={(e) =>
                                    updateIqcSampleCell(rIdx, sIdx, e.target.value)
                                  }
                                  className="w-full px-1.5 py-1.5 text-xs font-mono text-center focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                          ))}
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2 py-1.5 text-center font-mono">
                                <span className="text-emerald-700 font-bold">
                                  {row.okQty || '0'}
                                </span>{' '}
                                /{' '}
                                <span className="text-rose-600 font-bold">{row.ngQty || '0'}</span>
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 divide-x divide-slate-200">
                                <input
                                  type="text"
                                  placeholder="OK"
                                  value={row.okQty}
                                  onChange={(e) => updateIqcRow(rIdx, { okQty: e.target.value })}
                                  className="w-full px-1 py-1.5 text-xs font-mono text-center text-emerald-700 font-bold focus:outline-none focus:bg-emerald-50/40"
                                />
                                <input
                                  type="text"
                                  placeholder="NG"
                                  value={row.ngQty}
                                  onChange={(e) => updateIqcRow(rIdx, { ngQty: e.target.value })}
                                  className="w-full px-1 py-1.5 text-xs font-mono text-center text-rose-600 font-bold focus:outline-none focus:bg-rose-50/40"
                                />
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 px-1.5 py-1 text-center bg-white">
                            {isReadOnly ? (
                              renderCheckPill(row.result)
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  updateIqcRow(rIdx, {
                                    result: row.result === 'OK' ? 'NG' : 'OK',
                                  })
                                }
                                className={`w-full py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                                  row.result === 'OK'
                                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                    : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                }`}
                              >
                                {row.result}
                              </button>
                            )}
                          </td>
                          {!isReadOnly && (
                            <td className="border border-slate-300 px-1 py-1 text-center bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    iqcRows: prev.iqcRows.filter((_, i) => i !== rIdx),
                                  }))
                                }
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ═══════════════ 2. PQC: RM-QC-102 - PQCR (Rev.6-071125) Sheet inproses (Multi-SPK) ═══════════════ */}
          {qcType === 'PQC' && (() => {
            const allSamples = viewDraft.pqcrEntries.flatMap((e) => e.samples);
            const okSamples = allSamples.filter((s) => String(s.judgment).toUpperCase() === 'OK').length;
            const reworkSamples = allSamples.filter((s) => String(s.judgment).toUpperCase() === 'REWORK').length;
            const ngSamples = allSamples.filter((s) => String(s.judgment).toUpperCase() === 'NG').length;

            return (
              <div className="space-y-4">
                {/* Exact Excel Sheet `inproses` Header (Rows 1-2: Logo + Title + PQCR No & Inspector ONLY) */}
                <div className="border-2 border-slate-400 rounded-lg overflow-hidden bg-white">
                  <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-400">
                    <div className="lg:col-span-2 px-4 py-3 flex flex-col items-center justify-center bg-slate-50 text-center">
                      <div className="text-xs font-extrabold tracking-wider text-blue-900">
                        PT. ST. MORITA
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        RM-QC-102 Rev.6
                      </div>
                    </div>
                    <div className="lg:col-span-6 px-4 py-3 flex flex-col items-center justify-center text-center">
                      <div className="text-lg font-extrabold tracking-wide text-slate-900 uppercase">
                        INPROCESS QUALITY CONTROL REPORT
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Sheet <span className="font-mono font-bold">inproses</span> • Multi-SPK Inspection Matrix
                      </div>
                    </div>
                    <div className="lg:col-span-4 divide-y divide-slate-400">
                      <div className="grid grid-cols-12 items-center">
                        <div className="col-span-4 px-3 py-2 bg-slate-100 text-xs font-bold text-slate-700 border-r border-slate-300">
                          PQCR No
                        </div>
                        <div className="col-span-8">
                          {isReadOnly ? (
                            <div className="px-3 py-2 text-sm font-mono font-bold text-slate-900">
                              {viewDraft.controlNumber || selectedQc?.inspectionNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Kosongkan untuk auto (PQCR/YYYYMM/...)"
                              value={viewDraft.controlNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, controlNumber: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/50"
                            />
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-12 items-center">
                        <div className="col-span-4 px-3 py-2 bg-slate-100 text-xs font-bold text-slate-700 border-r border-slate-300">
                          Inspector
                        </div>
                        <div className="col-span-8">
                          {isReadOnly ? (
                            <div className="px-3 py-2 text-sm font-semibold text-slate-900">
                              {viewDraft.signInspector || selectedQc?.inspectorName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Nama Inspector..."
                              value={viewDraft.signInspector}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, signInspector: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm font-medium focus:outline-none focus:bg-blue-50/50"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Toolbar Multi-SPK + Live Auto-Summary */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 font-bold">
                      {viewDraft.pqcrEntries.length} SPK
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                      Total {allSamples.length} Sample:
                      <strong className="text-emerald-700 ml-1">{okSamples} OK</strong>
                      {reworkSamples > 0 && (
                        <strong className="text-indigo-700 ml-1.5">• {reworkSamples} REWORK</strong>
                      )}
                      {ngSamples > 0 && (
                        <strong className="text-rose-600 ml-1.5">• {ngSamples} NG</strong>
                      )}
                    </span>
                    <span className="text-slate-500">
                      Status akhir &amp; tiket Rework (4.5.2) dihitung otomatis oleh sistem dari Judgment tiap sample.
                    </span>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={addPqcrEntry}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-xs cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Tambah SPK
                    </button>
                  )}
                </div>

                {/* 21-Column Exact Excel Matrix (A..U, Header #6D9EEB) */}
                <div className="overflow-x-auto border border-slate-400 rounded-lg shadow-2xs">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#6D9EEB] text-slate-900 text-xs font-bold">
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[220px]"
                        >
                          No SPK
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[160px]"
                        >
                          Customer Name
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[140px]"
                        >
                          Product No (PO)
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[125px]"
                        >
                          Size (PO)
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[155px]"
                        >
                          Product No Bahan Baku
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[120px]"
                        >
                          Lot
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[165px]"
                        >
                          Label Kuning FG (Barcode)
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2 py-2 text-center w-16"
                        >
                          Sample No.
                        </th>
                        <th
                          colSpan={3}
                          className="border border-slate-500 px-2 py-1.5 text-center"
                        >
                          Size
                        </th>
                        <th
                          colSpan={9}
                          className="border border-slate-500 px-2 py-1.5 text-center"
                        >
                          Visual check
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[115px]"
                        >
                          Judgment
                        </th>
                      </tr>
                      <tr className="bg-[#6D9EEB]/90 text-slate-900 text-xs font-bold">
                        <th className="border border-slate-500 px-2 py-1.5 text-center min-w-[88px]">
                          Lebar (mm)
                        </th>
                        <th className="border border-slate-500 px-2 py-1.5 text-center min-w-[88px]">
                          Panjang (m)
                        </th>
                        <th className="border border-slate-500 px-2 py-1.5 text-center min-w-[96px]">
                          Diameter (mm)
                        </th>
                        {PQC_VISUAL_CHECKS.map((vc) => (
                          <th
                            key={vc.key}
                            title={vc.label}
                            className="border border-slate-500 px-2 py-1.5 text-center min-w-[86px]"
                          >
                            {vc.shortLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {viewDraft.pqcrEntries.map((entry, eIdx) => {
                        const entryHasRework = entry.samples.some(
                          (s) => String(s.judgment).toUpperCase() === 'REWORK'
                        );
                        return (
                          <React.Fragment key={eIdx}>
                            {entry.samples.map((smp, sIdx) => {
                              const isFirstRowOfSpk = sIdx === 0;
                              const isNewSetBoundary = sIdx > 0 && sIdx % 3 === 0;
                              const judgmentVal = String(smp.judgment || 'OK').toUpperCase() as PqcJudgmentVal;

                              return (
                                <tr
                                  key={`${eIdx}-${sIdx}`}
                                  className={`hover:bg-blue-50/30 ${
                                    isFirstRowOfSpk && eIdx > 0
                                      ? 'border-t-2 border-t-slate-600'
                                      : isNewSetBoundary
                                      ? 'border-t-2 border-t-slate-300'
                                      : ''
                                  }`}
                                >
                                  {/* Column A: No SPK (vertically merged across all sample rows of this SPK block) */}
                                  {isFirstRowOfSpk && (
                                    <td
                                      rowSpan={entry.samples.length}
                                      className="border border-slate-400 p-2 align-top bg-slate-50/80"
                                    >
                                      <div className="space-y-2">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                                            SPK #{eIdx + 1}
                                          </span>
                                          {!isReadOnly && viewDraft.pqcrEntries.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => removePqcrEntry(eIdx)}
                                              title="Hapus blok SPK ini"
                                              className="p-1 rounded text-rose-600 hover:bg-rose-100 cursor-pointer"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>

                                        {isReadOnly ? (
                                          <div className="font-mono font-bold text-slate-900 text-sm">
                                            {entry.spkNumber || '-'}
                                          </div>
                                        ) : (
                                          <select
                                            value={entry.productionPlanId || ''}
                                            onChange={(e) =>
                                              selectSpkForPqcrEntry(eIdx, e.target.value)
                                            }
                                            className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-sm font-mono font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                          >
                                            <option value="">-- Pilih No SPK --</option>
                                            {spks.map((spk) => (
                                              <option key={spk.id} value={spk.id}>
                                                {spk.spkNumber} — {spk.customerName || spk.itemName || '-'}
                                              </option>
                                            ))}
                                          </select>
                                        )}

                                        {!isReadOnly && (
                                          <div className="flex flex-wrap gap-1 pt-1">
                                            <button
                                              type="button"
                                              onClick={() => addPqcrSampleSet(eIdx)}
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs font-bold cursor-pointer"
                                            >
                                              <Plus className="w-3 h-3" /> Set Sample (1–3)
                                            </button>
                                            {entry.samples.length > 3 && (
                                              <button
                                                type="button"
                                                onClick={() => removeLastPqcrSampleSet(eIdx)}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                                              >
                                                -3 Baris
                                              </button>
                                            )}
                                          </div>
                                        )}

                                        {entryHasRework && (
                                          <div className="mt-2 p-2 rounded bg-indigo-50 border border-indigo-200 space-y-1">
                                            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-800">
                                              <RotateCcw className="w-3 h-3" /> Auto-tiket Rework (4.5.2)
                                            </div>
                                            {isReadOnly ? (
                                              entry.reworkInstruction && (
                                                <div className="text-xs text-indigo-900">
                                                  {entry.reworkInstruction}
                                                </div>
                                              )
                                            ) : (
                                              <input
                                                type="text"
                                                placeholder="Instruksi Rework (opsional)..."
                                                value={entry.reworkInstruction || ''}
                                                onChange={(e) =>
                                                  updatePqcrEntryField(eIdx, {
                                                    reworkInstruction: e.target.value,
                                                  })
                                                }
                                                className="w-full px-2 py-1 rounded border border-indigo-300 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                              />
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  )}

                                  {/* Column B: Customer Name */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2.5 py-2 text-sm">
                                        {smp.customerName || '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        list="qc-mdm-customers-list"
                                        placeholder="Customer..."
                                        value={smp.customerName || ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            customerName: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-2 text-sm focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Column C: Product No (PO) */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2.5 py-2 text-sm font-mono">
                                        {smp.productNoPo || '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="Product No PO"
                                        value={smp.productNoPo || ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            productNoPo: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Column D: Size (PO) */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2.5 py-2 text-sm font-mono">
                                        {smp.sizePo || '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="cth: 12mm x 50m"
                                        value={smp.sizePo || ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            sizePo: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Column E: Product No Bahan Baku */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2.5 py-2 text-sm font-mono">
                                        {smp.rmProductCode || '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="Kode Bahan Baku"
                                        value={smp.rmProductCode || ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            rmProductCode: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Column F: Lot */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2.5 py-2 text-sm font-mono font-semibold text-blue-700">
                                        {smp.lotNumber || '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="No. Lot"
                                        value={smp.lotNumber || ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            lotNumber: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Column G: Label Kuning FG (Barcode) */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2.5 py-2 text-sm font-mono">
                                        {smp.fgYellowLabelBarcode || '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="Barcode Label Kuning"
                                        value={smp.fgYellowLabelBarcode || ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            fgYellowLabelBarcode: e.target.value,
                                          })
                                        }
                                        className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Column H: Sample No. (1, 2, 3) */}
                                  <td className="border border-slate-300 px-2 py-2 text-center font-mono font-bold text-slate-800 bg-slate-50">
                                    {smp.sampleNo}
                                  </td>

                                  {/* Columns I, J, K: Size (Lebar mm, Panjang m, Diameter mm) */}
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2 py-2 text-center font-mono text-sm">
                                        {smp.widthMm ?? '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="mm"
                                        value={smp.widthMm ?? ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            widthMm: e.target.value,
                                          })
                                        }
                                        className="w-full px-2 py-2 text-sm font-mono text-center focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2 py-2 text-center font-mono text-sm">
                                        {smp.lengthM ?? '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="m"
                                        value={smp.lengthM ?? ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            lengthM: e.target.value,
                                          })
                                        }
                                        className="w-full px-2 py-2 text-sm font-mono text-center focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>
                                  <td className="border border-slate-300 p-0 bg-white">
                                    {isReadOnly ? (
                                      <div className="px-2 py-2 text-center font-mono text-sm">
                                        {smp.diameterMm ?? '-'}
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        placeholder="mm"
                                        value={smp.diameterMm ?? ''}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            diameterMm: e.target.value,
                                          })
                                        }
                                        className="w-full px-2 py-2 text-sm font-mono text-center focus:outline-none focus:bg-blue-50/60"
                                      />
                                    )}
                                  </td>

                                  {/* Columns L..T: 9 Visual Checks */}
                                  {PQC_VISUAL_CHECKS.map((vc) => {
                                    const val = String(smp[vc.key] || 'OK').toUpperCase();
                                    return (
                                      <td
                                        key={vc.key}
                                        className="border border-slate-300 p-1 text-center bg-white"
                                      >
                                        {isReadOnly ? (
                                          renderCheckPill(val)
                                        ) : (
                                          <button
                                            type="button"
                                            title={`${vc.label}: klik untuk ubah OK/NG`}
                                            onClick={() => togglePqcrVisual(eIdx, sIdx, vc.key)}
                                            className={`w-full py-1.5 rounded text-xs font-bold cursor-pointer transition-colors ${
                                              val === 'OK'
                                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                                : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                            }`}
                                          >
                                            {val === 'OK' ? '✓ OK' : '✗ NG'}
                                          </button>
                                        )}
                                      </td>
                                    );
                                  })}

                                  {/* Column U: Judgment (OK | REWORK | NG) */}
                                  <td className="border border-slate-300 p-1 text-center bg-white">
                                    {isReadOnly ? (
                                      <span
                                        className={`inline-block px-2.5 py-1 rounded text-xs font-bold ${
                                          judgmentVal === 'OK'
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : judgmentVal === 'REWORK'
                                            ? 'bg-indigo-100 text-indigo-800'
                                            : 'bg-rose-100 text-rose-800'
                                        }`}
                                      >
                                        {judgmentVal}
                                      </span>
                                    ) : (
                                      <select
                                        value={judgmentVal}
                                        onChange={(e) =>
                                          updatePqcrSample(eIdx, sIdx, {
                                            judgment: e.target.value as PqcJudgmentVal,
                                          })
                                        }
                                        className={`w-full px-2 py-1.5 rounded text-xs font-bold cursor-pointer border focus:outline-none ${
                                          judgmentVal === 'OK'
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                            : judgmentVal === 'REWORK'
                                            ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                            : 'bg-rose-50 border-rose-300 text-rose-800'
                                        }`}
                                      >
                                        <option value="OK">OK</option>
                                        <option value="REWORK">REWORK</option>
                                        <option value="NG">NG</option>
                                      </select>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* ═══════════════ 3. OQC: RM-QC-103 - OQCR (Rev.4-071022) Sheet R4 Multi-Baris ═══════════════ */}
          {qcType === 'OQC' && (() => {
            const totalQty = viewDraft.oqcrEntries.reduce(
              (acc, r) => acc + (Number(r.quantity) || 0),
              0
            );
            const okRows = viewDraft.oqcrEntries.filter(
              (r) => String(r.judgement).toUpperCase() === 'OK'
            ).length;
            const holdRows = viewDraft.oqcrEntries.filter(
              (r) => String(r.judgement).toUpperCase() === 'HOLD'
            ).length;
            const ngRows = viewDraft.oqcrEntries.filter(
              (r) => String(r.judgement).toUpperCase() === 'NG'
            ).length;

            return (
              <div className="space-y-4">
                {/* Exact Excel Sheet `R4` Header Banner (Rows 1-4: Logo + Title + ISO Metadata) */}
                <div className="border-2 border-slate-400 rounded-lg overflow-hidden bg-white">
                  <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-400">
                    <div className="lg:col-span-2 px-4 py-3 flex flex-col items-center justify-center bg-slate-50 text-center">
                      <div className="text-xs font-extrabold tracking-wider text-blue-900">
                        PT. ST. MORITA
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        Industries
                      </div>
                    </div>
                    <div className="lg:col-span-6 px-4 py-3 flex flex-col items-center justify-center text-center">
                      <div className="text-lg font-extrabold tracking-wide text-slate-900 uppercase">
                        FORM QUALITY CONTROL OUTGOING
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Sheet <span className="font-mono font-bold">R4</span> • Multi-DO / Produk / Lot &amp; Penerbitan COA
                      </div>
                    </div>
                    <div className="lg:col-span-4 divide-y divide-slate-300 text-xs">
                      <div className="grid grid-cols-12">
                        <div className="col-span-6 px-3 py-1.5 bg-slate-100 font-semibold text-slate-700 border-r border-slate-300">
                          No. Dokumen :
                        </div>
                        <div className="col-span-6 px-3 py-1.5 font-mono font-bold text-slate-900">
                          RM-QC-103
                        </div>
                      </div>
                      <div className="grid grid-cols-12">
                        <div className="col-span-6 px-3 py-1.5 bg-slate-100 font-semibold text-slate-700 border-r border-slate-300">
                          Tanggal Terbit :
                        </div>
                        <div className="col-span-6 px-3 py-1.5 font-medium text-slate-800">
                          2 Januari 2012
                        </div>
                      </div>
                      <div className="grid grid-cols-12">
                        <div className="col-span-6 px-3 py-1.5 bg-slate-100 font-semibold text-slate-700 border-r border-slate-300">
                          Tanggal Revisi :
                        </div>
                        <div className="col-span-6 px-3 py-1.5 font-medium text-slate-800">
                          7 Oktober 2022
                        </div>
                      </div>
                      <div className="grid grid-cols-12">
                        <div className="col-span-6 px-3 py-1.5 bg-slate-100 font-semibold text-slate-700 border-r border-slate-300">
                          Edisi/No. Revisi :
                        </div>
                        <div className="col-span-6 px-3 py-1.5 font-mono font-bold text-slate-900">
                          04
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Row 5: Control Number, Date, No. COA */}
                  <div className="border-t-2 border-slate-400 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-300 bg-slate-50/60">
                    <div className="flex items-center">
                      <span className="px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 border-r border-slate-300 whitespace-nowrap">
                        Control Number :
                      </span>
                      {isReadOnly ? (
                        <div className="px-3 py-2 text-sm font-mono font-bold text-slate-900">
                          {viewDraft.controlNumber || selectedQc?.inspectionNumber || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Auto (OQCR/...) jika kosong"
                          value={viewDraft.controlNumber}
                          onChange={(e) =>
                            setDraft({ ...viewDraft, controlNumber: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white focus:outline-none focus:bg-blue-50/50"
                        />
                      )}
                    </div>
                    <div className="flex items-center">
                      <span className="px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 border-r border-slate-300 whitespace-nowrap">
                        Date :
                      </span>
                      {isReadOnly ? (
                        <div className="px-3 py-2 text-sm font-mono text-slate-900">
                          {viewDraft.inspectionDate || '-'}
                        </div>
                      ) : (
                        <input
                          type="date"
                          value={viewDraft.inspectionDate}
                          onChange={(e) =>
                            setDraft({ ...viewDraft, inspectionDate: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white focus:outline-none focus:bg-blue-50/50"
                        />
                      )}
                    </div>
                    <div className="flex items-center">
                      <span className="px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 border-r border-slate-300 whitespace-nowrap">
                        No. COA :
                      </span>
                      {isReadOnly ? (
                        <div className="px-3 py-2 text-sm font-mono font-bold text-emerald-700">
                          {viewDraft.coaNumber || selectedQc?.coaNumber || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Auto COA/YYYYMM/... saat semua OK"
                          value={viewDraft.coaNumber}
                          onChange={(e) => setDraft({ ...viewDraft, coaNumber: e.target.value })}
                          className="w-full px-3 py-2 text-sm font-mono bg-white focus:outline-none focus:bg-emerald-50/40"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Toolbar Multi-Baris + Live Auto-Summary */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 font-bold">
                      {viewDraft.oqcrEntries.length} Baris
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                      Total Qty: <strong className="font-mono">{totalQty.toLocaleString('id-ID')}</strong>
                      <strong className="text-emerald-700 ml-2">{okRows} OK</strong>
                      {holdRows > 0 && (
                        <strong className="text-amber-700 ml-1.5">• {holdRows} HOLD</strong>
                      )}
                      {ngRows > 0 && (
                        <strong className="text-rose-600 ml-1.5">• {ngRows} NG</strong>
                      )}
                    </span>
                    <span className="text-slate-500">
                      Batch FG pada baris berstatus <strong>OK</strong> otomatis dirilis dari HOLD → AVAILABLE.
                    </span>
                  </div>
                  {!isReadOnly && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={setAllOqcrChecklistsOk}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Set Semua Checklist OK
                      </button>
                      <button
                        type="button"
                        onClick={addOqcrRow}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-xs cursor-pointer"
                      >
                        <Plus className="w-4 h-4" /> Tambah Baris DO / Produk
                      </button>
                    </div>
                  )}
                </div>

                {/* 16-Column Exact Sheet R4 Matrix (Header #D0CECE) */}
                <div className="overflow-x-auto border border-slate-400 rounded-lg shadow-2xs">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#D0CECE] text-slate-900 text-xs font-bold">
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2 py-2 text-center w-11"
                        >
                          No
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[145px]"
                        >
                          NO. DO
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[160px]"
                        >
                          Costumer
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[130px]"
                        >
                          Sales Person
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[130px]"
                        >
                          Product Code
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[170px]"
                        >
                          Product
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[200px]"
                        >
                          Lot (Batch FG)
                        </th>
                        <th
                          colSpan={8}
                          className="border border-slate-500 px-2 py-1.5 text-center"
                        >
                          Checklist
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-500 px-2.5 py-2 text-center min-w-[105px]"
                        >
                          Judgement
                        </th>
                        {!isReadOnly && (
                          <th
                            rowSpan={2}
                            className="border border-slate-500 px-2 py-2 text-center w-12"
                          >
                            Del
                          </th>
                        )}
                      </tr>
                      <tr className="bg-[#D0CECE]/85 text-slate-900 text-xs font-bold">
                        <th className="border border-slate-500 px-2 py-1.5 text-center min-w-[90px]">
                          Quantity
                        </th>
                        {OQC_CHECKLISTS.map((chk) => (
                          <th
                            key={chk.key}
                            className="border border-slate-500 px-2 py-1.5 text-center min-w-[76px]"
                          >
                            {chk.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {viewDraft.oqcrEntries.map((row, idx) => {
                        const judg = String(row.judgement || 'OK').toUpperCase() as OqcJudgementVal;
                        return (
                          <tr key={idx} className="hover:bg-blue-50/30">
                            <td className="border border-slate-300 px-2 py-2 text-center font-mono font-bold text-slate-700 bg-slate-50">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-2.5 py-2 text-sm font-mono font-semibold">
                                  {row.doNumber || '-'}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  list="qc-delivery-orders-list"
                                  placeholder="No. DO..."
                                  value={row.doNumber || ''}
                                  onChange={(e) => selectDoForOqcrRow(idx, e.target.value)}
                                  className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                            <td className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-2.5 py-2 text-sm font-medium">
                                  {row.customerName || '-'}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  list="qc-mdm-customers-list"
                                  placeholder="Customer..."
                                  value={row.customerName || ''}
                                  onChange={(e) =>
                                    updateOqcrRow(idx, { customerName: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 text-sm focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                            <td className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-2.5 py-2 text-sm">
                                  {row.salesPersonName || '-'}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Sales..."
                                  value={row.salesPersonName || ''}
                                  onChange={(e) =>
                                    updateOqcrRow(idx, { salesPersonName: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 text-sm focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                            <td className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-2.5 py-2 text-sm font-mono">
                                  {row.productCode || '-'}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Kode Produk"
                                  value={row.productCode || ''}
                                  onChange={(e) =>
                                    updateOqcrRow(idx, { productCode: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                            <td className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-2.5 py-2 text-sm font-semibold">
                                  {row.productName || '-'}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Nama Produk..."
                                  value={row.productName || ''}
                                  onChange={(e) =>
                                    updateOqcrRow(idx, { productName: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 text-sm focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                            <td className="border border-slate-300 p-1.5 bg-white">
                              {isReadOnly ? (
                                <div className="px-1.5 py-1 text-sm font-mono font-bold text-blue-700">
                                  {row.lotNumber || '-'}
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <select
                                    value={row.stockInventoryId || ''}
                                    onChange={(e) => selectBatchForOqcrRow(idx, e.target.value)}
                                    className="w-full px-2 py-1 rounded border border-slate-300 bg-slate-50 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  >
                                    <option value="">-- Pilih Batch FG HOLD (opsional) --</option>
                                    {holdStocks.map((st) => (
                                      <option key={st.id} value={st.id}>
                                        [{st.lotNumber}] {st.itemCode || st.itemName} ({st.qty})
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    placeholder="No. Lot..."
                                    value={row.lotNumber || ''}
                                    onChange={(e) =>
                                      updateOqcrRow(idx, { lotNumber: e.target.value })
                                    }
                                    className="w-full px-2 py-1 rounded border border-slate-200 text-sm font-mono focus:outline-none focus:bg-blue-50/60"
                                  />
                                </div>
                              )}
                            </td>
                            <td className="border border-slate-300 p-0 bg-white">
                              {isReadOnly ? (
                                <div className="px-2 py-2 text-right font-mono font-semibold text-sm">
                                  {Number(row.quantity || 0).toLocaleString('id-ID')}
                                </div>
                              ) : (
                                <input
                                  type="number"
                                  min={0}
                                  value={row.quantity}
                                  onChange={(e) =>
                                    updateOqcrRow(idx, { quantity: Number(e.target.value) || 0 })
                                  }
                                  className="w-full px-2 py-2 text-sm font-mono text-right focus:outline-none focus:bg-blue-50/60"
                                />
                              )}
                            </td>
                            {OQC_CHECKLISTS.map((chk) => {
                              const val = String(row[chk.key] || 'OK').toUpperCase();
                              return (
                                <td
                                  key={chk.key}
                                  className="border border-slate-300 p-1 text-center bg-white"
                                >
                                  {isReadOnly ? (
                                    renderCheckPill(val)
                                  ) : (
                                    <button
                                      type="button"
                                      title={`${chk.label}: klik untuk ubah OK/NG`}
                                      onClick={() => toggleOqcrChecklist(idx, chk.key)}
                                      className={`w-full py-1.5 rounded text-xs font-bold cursor-pointer transition-colors ${
                                        val === 'OK'
                                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                          : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                      }`}
                                    >
                                      {val === 'OK' ? '✓ OK' : '✕ NG'}
                                    </button>
                                  )}
                                </td>
                              );
                            })}
                            <td className="border border-slate-300 p-1 text-center bg-white">
                              {isReadOnly ? (
                                <span
                                  className={`inline-block px-2.5 py-1 rounded text-xs font-bold ${
                                    judg === 'OK'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : judg === 'HOLD'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {judg}
                                </span>
                              ) : (
                                <select
                                  value={judg}
                                  onChange={(e) =>
                                    updateOqcrRow(idx, {
                                      judgement: e.target.value as OqcJudgementVal,
                                    })
                                  }
                                  className={`w-full px-2 py-1.5 rounded text-xs font-bold cursor-pointer border focus:outline-none ${
                                    judg === 'OK'
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                      : judg === 'HOLD'
                                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                                      : 'bg-rose-50 border-rose-300 text-rose-800'
                                  }`}
                                >
                                  <option value="OK">OK</option>
                                  <option value="HOLD">HOLD</option>
                                  <option value="NG">NG</option>
                                </select>
                              )}
                            </td>
                            {!isReadOnly && (
                              <td className="border border-slate-300 px-1 py-1 text-center bg-white">
                                <button
                                  type="button"
                                  disabled={viewDraft.oqcrEntries.length <= 1}
                                  onClick={() => removeOqcrRow(idx)}
                                  title="Hapus baris ini"
                                  className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer disabled:opacity-30"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* ═══════════════ SHARED FOOTER: REMARK, ATTACHMENT & SIGN-OFF ═══════════════ */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                C. Remark, Lampiran Dokumen &amp; Sign-Off ({docMeta.shortDoc})
              </div>
              {!isReadOnly && (
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer">
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Upload{' '}
                    {qcType === 'IQC' ? 'TDS / Foto' : qcType === 'OQC' ? 'Lampiran COA' : 'Foto QC'}
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*,.pdf"
                    onChange={(e) =>
                      e.target.files?.[0] && handleUploadAttachment(e.target.files[0])
                    }
                  />
                </label>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Remark / Catatan</td>
                    <td className={EXCEL_CELL.value} colSpan={5}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{viewDraft.notes || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Catatan / Remark hasil inspeksi QC..."
                          value={viewDraft.notes}
                          onChange={(e) => setDraft({ ...viewDraft, notes: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  {viewDraft.attachmentUrl && (
                    <tr>
                      <td className={EXCEL_CELL.label}>Lampiran Dokumen</td>
                      <td className={EXCEL_CELL.value} colSpan={5}>
                        <div className={`${EXCEL_CELL.readValue} flex items-center gap-2`}>
                          <Paperclip className="w-4 h-4 text-blue-600" />
                          <a
                            href={viewDraft.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-700 hover:underline font-mono text-xs break-all"
                          >
                            {viewDraft.attachmentUrl}
                          </a>
                        </div>
                      </td>
                    </tr>
                  )}
                  {qcType !== 'PQC' && (
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-36`}>Inspector</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {viewDraft.signInspector || selectedQc?.inspectorName || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Inspector..."
                          value={viewDraft.signInspector}
                          onChange={(e) =>
                            setDraft({ ...viewDraft, signInspector: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-36`}>Supervisor</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {viewDraft.signSupervisor || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Supervisor..."
                          value={viewDraft.signSupervisor}
                          onChange={(e) =>
                            setDraft({ ...viewDraft, signSupervisor: e.target.value })
                          }
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-36`}>Manager</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{viewDraft.signManager || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama Manager..."
                          value={viewDraft.signManager}
                          onChange={(e) => setDraft({ ...viewDraft, signManager: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </ExcelWorksheetShell>

        <ConfirmActionModal
          open={Boolean(voidTarget)}
          title={`Batalkan Inspeksi ${qcType}?`}
          message={`Anda yakin ingin membatalkan catatan inspeksi ${voidTarget?.inspectionNumber || voidTarget?.lotNumber || ''}?`}
          confirmLabel="Ya, Batalkan"
          variant="danger"
          loading={deleteMut.isPending}
          onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
          onCancel={() => setVoidTarget(null)}
        />
      </>
    );
  }

  // ─── LIST MODE (RINGKAS + TABEL EXCEL) ───────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Cari No. ${qcType} / LOT / Item${qcType === 'OQC' ? ' / COA / DO' : ''}...`}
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
            <option value="PASSED">PASSED</option>
            {qcType === 'PQC' && <option value="REWORK">REWORK</option>}
            <option value="HOLD">HOLD</option>
            <option value="FAILED">FAILED</option>
          </select>
          <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-mono font-bold text-slate-600">
            {docMeta.formCode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() =>
              exportExcelCsv(`qc-${qcType.toLowerCase()}-${docMeta.shortDoc.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, excelColumns, list)
            }
            exportDisabled={list.length === 0}
          />
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Catat {qcType === 'OQC' ? 'OQCR / COA' : qcType === 'IQC' ? 'IQCR' : 'PQCR'}</span>
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title={`${docMeta.docTitle} — ${docMeta.formCode}`}
          columns={excelColumns}
          rows={list}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText={`Belum ada data inspeksi ${qcType}.`}
          onRowClick={openDetail}
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'inspeksi',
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
                  <th className="px-4 py-3 border-r border-slate-200">
                    {qcType === 'PQC' ? 'PQCR No & Inspector' : 'Control No & Date'}
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200">
                    {qcType === 'PQC'
                      ? 'Daftar No. SPK'
                      : qcType === 'OQC'
                      ? 'Daftar NO. DO'
                      : 'Produk, Batch & LOT'}
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200">
                    {qcType === 'IQC'
                      ? 'Supplier & Dokumen'
                      : qcType === 'OQC'
                      ? 'Customer, Total Qty & No. COA'
                      : 'Ringkasan SPK & Rework'}
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200 text-center">
                    {qcType === 'PQC'
                      ? 'Total Sample (OK / Fail)'
                      : qcType === 'OQC'
                      ? 'Baris (OK / Fail)'
                      : 'Sample / Pass / Fail'}
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200 text-center">
                    {qcType === 'IQC' ? 'Judgement' : 'Status'}
                  </th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat inspeksi{' '}
                      {qcType}...
                    </td>
                  </tr>
                ) : list.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Belum ada data inspeksi {qcType}.
                    </td>
                  </tr>
                ) : (
                  list.map((row) => {
                    const d = row.inspectionData || {};
                    const controlNo = strVal(
                      d,
                      'control_number',
                      row.inspectionNumber || row.id.slice(0, 8)
                    );
                    const inspDate = strVal(d, 'inspection_date', row.createdAt || '-');
                    const inspectorLabel = strVal(d, 'sign_inspector', row.inspectorName || '-');

                    return (
                      <tr
                        key={row.id}
                        onClick={() => openDetail(row)}
                        className="hover:bg-slate-50/80 cursor-pointer"
                      >
                        <td className="px-4 py-3 border-r border-slate-100 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-800">{controlNo}</div>
                          <div className="text-xs text-slate-400">
                            {inspDate} • {inspectorLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3 border-r border-slate-100">
                          {qcType === 'PQC' ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-xs font-bold">
                                {row.totalSpk ?? (row.spkNumbers?.length || 1)} SPK
                              </span>
                              {(row.spkNumbers && row.spkNumbers.length > 0
                                ? row.spkNumbers
                                : [strVal(d, 'spk_no', row.spkNumber || '-')]
                              ).map((spkNo, sIdx) => (
                                <span
                                  key={`${row.id}-spk-${sIdx}`}
                                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-xs font-semibold"
                                >
                                  {spkNo}
                                </span>
                              ))}
                            </div>
                          ) : qcType === 'OQC' ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-xs font-bold">
                                {row.totalRows ?? (row.oqcrEntries?.length || 1)} baris
                              </span>
                              {(row.doNumbers && row.doNumbers.length > 0
                                ? row.doNumbers
                                : [strVal(d, 'do_number', '-')]
                              ).map((doNo, dIdx) => (
                                <span
                                  key={`${row.id}-do-${dIdx}`}
                                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-xs font-semibold"
                                >
                                  {doNo}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <>
                              <div className="font-semibold text-slate-800">
                                {strVal(d, 'product_name', row.itemName || '-')}
                              </div>
                              <div className="text-xs font-mono text-blue-700">
                                LOT: {row.lotNumber || '-'}
                              </div>
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-100">
                          {qcType === 'IQC' && (
                            <div>
                              <div className="font-medium text-slate-800">
                                {strVal(d, 'supplier_name', '-')}
                              </div>
                              <div className="text-xs text-slate-500 font-mono">
                                {[
                                  strVal(d, 'purchase_number') ? `PO: ${strVal(d, 'purchase_number')}` : '',
                                  strVal(d, 'log_number') ? `LOG: ${strVal(d, 'log_number')}` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' • ') || '-'}
                              </div>
                            </div>
                          )}
                          {qcType === 'OQC' && (
                            <div className="space-y-0.5">
                              <div className="font-medium text-slate-800">
                                {row.oqcrEntries && row.oqcrEntries.length > 0
                                  ? Array.from(
                                      new Set(row.oqcrEntries.map((e) => e.customerName).filter(Boolean))
                                    )
                                      .slice(0, 3)
                                      .join(', ') || '-'
                                  : row.customerName || '-'}
                              </div>
                              <div className="text-xs font-mono flex flex-wrap items-center gap-2">
                                <span className="text-slate-600">
                                  Qty: <strong>{(row.totalQuantity ?? 0).toLocaleString('id-ID')}</strong>
                                </span>
                                {row.coaNumber && (
                                  <span className="text-emerald-700 font-bold">
                                    • {row.coaNumber}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                          {qcType === 'PQC' && (
                            <div className="space-y-1">
                              <div className="text-xs text-slate-600">
                                {row.pqcrEntries && row.pqcrEntries.length > 0
                                  ? row.pqcrEntries
                                      .map((e) => e.customerName)
                                      .filter(Boolean)
                                      .slice(0, 3)
                                      .join(', ') || '-'
                                  : row.customerName || '-'}
                              </div>
                              {row.routedToRework && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-xs font-bold">
                                  <RotateCcw className="w-3 h-3" /> → Rework
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-100 text-center font-mono whitespace-nowrap">
                          <span>{row.sampleSizeQty}</span> /{' '}
                          <span className="text-emerald-700 font-bold">{row.passQty}</span> /{' '}
                          <span className="text-rose-600 font-bold">{row.failQty}</span>
                        </td>
                        <td className="px-4 py-3 border-r border-slate-100 text-center">
                          {renderBadge(row.status)}
                        </td>
                        <td
                          className="px-4 py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openDetail(row)}
                              title="Buka Lembar Kerja"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {qcType === 'OQC' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    printProductionHtmlReport(`/qc/inspections/${row.id}/print-report`).catch(
                                      (e) => toast.error(e?.message || 'Gagal mencetak OQCR')
                                    )
                                  }
                                  title="Cetak OQCR (RM-QC-103 R4)"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>OQCR</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    printProductionHtmlReport(`/qc/inspections/${row.id}/print-coa`).catch(
                                      (e) => toast.error(e?.message || 'Gagal mencetak COA')
                                    )
                                  }
                                  title="Cetak COA"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>COA</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  printProductionHtmlReport(printPathFor(row.id)).catch((e) =>
                                    toast.error(e?.message || 'Gagal mencetak dokumen QC')
                                  )
                                }
                                title={qcType === 'IQC' ? 'Cetak IQCR' : 'Cetak PQCR'}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>{qcType === 'IQC' ? 'IQCR' : 'PQCR'}</span>
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => openEdit(row)}
                                title="Edit Inspeksi"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => setVoidTarget(row)}
                                title="Batalkan"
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
        title={`Batalkan Inspeksi ${qcType}?`}
        message={`Anda yakin ingin membatalkan catatan inspeksi ${voidTarget?.inspectionNumber || voidTarget?.lotNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
