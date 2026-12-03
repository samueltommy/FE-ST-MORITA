import React, { useEffect, useMemo, useState } from 'react';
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
  listProductionPlansApi,
  uploadProductionDocument,
  printProductionHtmlReport,
  extractProductionError,
  QCInspectionPayload,
} from '../../services/productionService';
import { listMdmCustomersApi } from '../../services/financeService';
import type { QCType, QCInspectionRecord } from '../../types/productionQc';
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
  | 'warna'
  | 'tidak_teleskoping'
  | 'tidak_kotor'
  | 'tidak_penyok'
  | 'tidak_berongga'
  | 'tidak_berkerut'
  | 'tidak_sambungan'
  | 'warna_list'
  | 'kemasan';

interface PqcSampleRow {
  sampleNo: number;
  lebarMm: string;
  panjangM: string;
  diameterMm: string;
  visual: Record<PqcVisualKey, OkNg>;
  result: OkNg;
}

type OqcChecklistKey =
  | 'chk_box'
  | 'chk_goods'
  | 'chk_packing'
  | 'chk_label'
  | 'chk_qc_pass'
  | 'chk_rohs'
  | 'chk_colour';

const PQC_VISUAL_CHECKS: { key: PqcVisualKey; label: string; shortLabel: string }[] = [
  { key: 'warna', label: 'Warna', shortLabel: 'Warna' },
  { key: 'tidak_teleskoping', label: 'Tidak Teleskoping', shortLabel: 'Tdk Telesk.' },
  { key: 'tidak_kotor', label: 'Tidak Kotor', shortLabel: 'Tdk Kotor' },
  { key: 'tidak_penyok', label: 'Tidak Penyok', shortLabel: 'Tdk Penyok' },
  { key: 'tidak_berongga', label: 'Tidak Berongga', shortLabel: 'Tdk Berongga' },
  { key: 'tidak_berkerut', label: 'Tidak Berkerut', shortLabel: 'Tdk Berkerut' },
  { key: 'tidak_sambungan', label: 'Tidak Sambungan', shortLabel: 'Tdk Samb.' },
  { key: 'warna_list', label: 'Warna List', shortLabel: 'Warna List' },
  { key: 'kemasan', label: 'Kemasan', shortLabel: 'Kemasan' },
];

const OQC_CHECKLISTS: { key: OqcChecklistKey; label: string }[] = [
  { key: 'chk_box', label: 'Box' },
  { key: 'chk_goods', label: 'Goods' },
  { key: 'chk_packing', label: 'Packing' },
  { key: 'chk_label', label: 'Label' },
  { key: 'chk_qc_pass', label: 'QC Pass' },
  { key: 'chk_rohs', label: 'RoHS' },
  { key: 'chk_colour', label: 'Colour' },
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

const defaultVisualMap = (): Record<PqcVisualKey, OkNg> => ({
  warna: 'OK',
  tidak_teleskoping: 'OK',
  tidak_kotor: 'OK',
  tidak_penyok: 'OK',
  tidak_berongga: 'OK',
  tidak_berkerut: 'OK',
  tidak_sambungan: 'OK',
  warna_list: 'OK',
  kemasan: 'OK',
});

const createPqcSampleRow = (sampleNo: number): PqcSampleRow => ({
  sampleNo,
  lebarMm: '',
  panjangM: '',
  diameterMm: '',
  visual: defaultVisualMap(),
  result: 'OK',
});

const createDefaultPqcSamples = (): PqcSampleRow[] => [
  createPqcSampleRow(1),
  createPqcSampleRow(2),
  createPqcSampleRow(3),
];

const defaultOqcChecklists = (): Record<OqcChecklistKey, OqcCheckVal> => ({
  chk_box: 'OK',
  chk_goods: 'OK',
  chk_packing: 'OK',
  chk_label: 'OK',
  chk_qc_pass: 'OK',
  chk_rohs: 'OK',
  chk_colour: 'OK',
});

const strVal = (data: Record<string, string | number> | undefined, key: string, fallback = '') => {
  const v = data?.[key];
  return v !== undefined && v !== null && String(v).trim() !== '' ? String(v) : fallback;
};

const parseIqcRows = (data?: Record<string, string | number>): IqcRow[] => {
  const raw = data?.iqc_rows_json;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((r: any) => ({
          point: String(r?.point || ''),
          sampleSize: String(r?.sampleSize ?? ''),
          spec: String(r?.spec || ''),
          samples: Array.from({ length: 10 }, (_, i) => String(r?.samples?.[i] ?? '')),
          okQty: String(r?.okQty ?? ''),
          ngQty: String(r?.ngQty ?? ''),
          result: r?.result === 'NG' ? 'NG' : 'OK',
        }));
      }
    } catch {
      // fallback to default
    }
  }
  return createDefaultIqcRows();
};

const parsePqcSamples = (data?: Record<string, string | number>): PqcSampleRow[] => {
  const raw = data?.pqc_samples_json;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((r: any, idx: number) => {
          const vis = defaultVisualMap();
          PQC_VISUAL_CHECKS.forEach((vc) => {
            if (r?.visual?.[vc.key] === 'NG') vis[vc.key] = 'NG';
          });
          return {
            sampleNo: Number(r?.sampleNo || idx + 1),
            lebarMm: String(r?.lebarMm ?? ''),
            panjangM: String(r?.panjangM ?? ''),
            diameterMm: String(r?.diameterMm ?? ''),
            visual: vis,
            result: r?.result === 'NG' ? 'NG' : 'OK',
          };
        });
      }
    } catch {
      // fallback to default
    }
  }
  return createDefaultPqcSamples();
};

const parseOqcChecklists = (
  data?: Record<string, string | number>
): Record<OqcChecklistKey, OqcCheckVal> => {
  const res = defaultOqcChecklists();
  OQC_CHECKLISTS.forEach(({ key }) => {
    const v = String(data?.[key] || '').toUpperCase();
    if (v === 'OK' || v === 'NG' || v === 'N/A') {
      res[key] = v as OqcCheckVal;
    }
  });
  return res;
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

  // PQC (RM-QC-102 Rev.6) fields
  spkNo: string;
  productNoPo: string;
  sizePo: string;
  productNoRm: string;
  labelKuningFg: string;
  processName: string;
  operatorName: string;
  machineSlitter: string;
  pqcSamples: PqcSampleRow[];

  // OQC (RM-QC-103 Rev.4) fields
  doNumber: string;
  salesPerson: string;
  quantity: string;
  oqcChecks: Record<OqcChecklistKey, OqcCheckVal>;
}

const emptyDraft = (qcType: QCType): QcDraft => ({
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
  signInspector: '',
  signSupervisor: '',
  signManager: '',

  supplierName: '',
  purchaseNumber: '',
  logNumber: '',
  packingListNumber: '',
  lotSize: '',
  incomingDate: todayIso(),
  iqcRows: createDefaultIqcRows(),

  spkNo: '',
  productNoPo: '',
  sizePo: '',
  productNoRm: '',
  labelKuningFg: '',
  processName: 'Slitting',
  operatorName: '',
  machineSlitter: '',
  pqcSamples: createDefaultPqcSamples(),

  doNumber: '',
  salesPerson: '',
  quantity: '',
  oqcChecks: defaultOqcChecklists(),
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
    signSupervisor: strVal(d, 'sign_supervisor'),
    signManager: strVal(d, 'sign_manager'),

    supplierName: strVal(d, 'supplier_name'),
    purchaseNumber: strVal(d, 'purchase_number'),
    logNumber: strVal(d, 'log_number'),
    packingListNumber: strVal(d, 'packing_list_number'),
    lotSize: strVal(d, 'lot_size'),
    incomingDate: strVal(d, 'incoming_date', row.createdAt || ''),
    iqcRows: parseIqcRows(d),

    spkNo: strVal(d, 'spk_no', row.spkNumber || ''),
    productNoPo: strVal(d, 'product_no_po', row.itemCode || ''),
    sizePo: strVal(d, 'size_po'),
    productNoRm: strVal(d, 'product_no_rm'),
    labelKuningFg: strVal(d, 'label_kuning_fg'),
    processName: strVal(d, 'process_name'),
    operatorName: strVal(d, 'operator_name'),
    machineSlitter: strVal(d, 'machine_slitter'),
    pqcSamples: parsePqcSamples(d),

    doNumber: strVal(d, 'do_number'),
    salesPerson: strVal(d, 'sales_person'),
    quantity: strVal(d, 'quantity'),
    oqcChecks: parseOqcChecklists(d),
  };
};

type WorksheetMode = 'list' | 'create' | 'edit' | 'detail';

export const QcInspectionsTab: React.FC<Props> = ({ qcType }) => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canWrite =
    isSuperAdmin || isExecutive || userDivision === 'PRODUKSI_QC' || userDivision === 'RND';

  const docMeta = DOC_META[qcType];

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [worksheetMode, setWorksheetMode] = useState<WorksheetMode>('list');
  const [selectedQc, setSelectedQc] = useState<QCInspectionRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<QcDraft>(() => emptyDraft(qcType));
  const [uploading, setUploading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<QCInspectionRecord | null>(null);

  useEffect(() => {
    setWorksheetMode('list');
    setSelectedQc(null);
    setEditingId(null);
    setDraft(emptyDraft(qcType));
    setPage(1);
    setExpandedId(null);
  }, [qcType]);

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

  const { data: plansRes } = useQuery({
    queryKey: ['productionPlansDropdown'],
    queryFn: () => listProductionPlansApi({ page: 1, limit: 100 }),
    enabled: qcType === 'PQC',
  });
  const plans = plansRes?.data || [];

  const { data: customers = [] } = useQuery({
    queryKey: ['mdmCustomersDropdown'],
    queryFn: listMdmCustomersApi,
    enabled: qcType === 'OQC' || qcType === 'PQC',
  });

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
    setDraft(emptyDraft(qcType));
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
    const inspectionData: Record<string, string | number> = {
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
      put('iqc_rows_json', JSON.stringify(draft.iqcRows));
    } else if (qcType === 'PQC') {
      put('spk_no', draft.spkNo);
      put('customer_name', draft.customerName);
      put('product_no_po', draft.productNoPo);
      put('size_po', draft.sizePo);
      put('product_no_rm', draft.productNoRm);
      put('label_kuning_fg', draft.labelKuningFg);
      put('process_name', draft.processName);
      put('operator_name', draft.operatorName);
      put('machine_slitter', draft.machineSlitter);
      put('rework_instruction', draft.reworkInstruction);
      put('pqc_samples_json', JSON.stringify(draft.pqcSamples));
    } else {
      put('doc_no', 'RM-QC-103 (Rev.04)');
      put('do_number', draft.doNumber);
      put('sales_person', draft.salesPerson);
      put('product_number', draft.productNumber);
      put('product_name', draft.productName);
      put('quantity', draft.quantity);
      OQC_CHECKLISTS.forEach(({ key }) => {
        inspectionData[key] = draft.oqcChecks[key];
      });
    }

    const payload: QCInspectionPayload = {
      qcType,
      referenceType: qcType === 'IQC' ? 'RECEIPT' : qcType === 'PQC' ? 'PRODUCTION' : 'DO',
      stockInventoryId: qcType !== 'PQC' ? draft.stockInventoryId || null : null,
      productionPlanId: qcType === 'PQC' ? draft.productionPlanId || null : null,
      itemId: draft.itemId || null,
      lotNumber: draft.lotNumber || null,
      tdsStandard: qcType === 'IQC' ? draft.tdsStandard || null : null,
      customerName: qcType === 'OQC' ? draft.customerName || null : null,
      coaNumber: qcType === 'OQC' ? draft.coaNumber || null : null,
      sampleSizeQty: Number(draft.sampleSizeQty) || 0,
      passQty: Number(draft.passQty) || 0,
      failQty: Number(draft.failQty) || 0,
      status: draft.status,
      routeToRework: qcType === 'PQC' ? draft.routeToRework || draft.status === 'REWORK' : false,
      reworkInstruction: qcType === 'PQC' ? draft.reworkInstruction || null : null,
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
    qcType === 'OQC' ? `/qc/inspections/${id}/print-coa` : `/qc/inspections/${id}/print-lkp`;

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
          key: 'tdsStandard',
          header: 'TDS Standard',
          minWidth: 'min-w-[140px]',
          getValue: (r) => r.tdsStandard || '-',
        },
        {
          key: 'iqcPointsSummary',
          header: 'Inspection Points',
          minWidth: 'min-w-[130px]',
          align: 'center',
          getValue: (r) => {
            if (!r.inspectionData?.iqc_rows_json) return '-';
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
          key: 'spkNumber',
          header: 'No. SPK',
          mono: true,
          minWidth: 'min-w-[130px]',
          getValue: (r) => strVal(r.inspectionData, 'spk_no', r.spkNumber || '-'),
        },
        {
          key: 'customerName',
          header: 'Customer Name',
          minWidth: 'min-w-[150px]',
          getValue: (r) => strVal(r.inspectionData, 'customer_name', r.customerName || '-'),
        },
        {
          key: 'productNoPo',
          header: 'Product No (PO)',
          mono: true,
          minWidth: 'min-w-[140px]',
          getValue: (r) => strVal(r.inspectionData, 'product_no_po', r.itemCode || r.itemName || '-'),
        },
        {
          key: 'sizePo',
          header: 'Size (PO)',
          mono: true,
          minWidth: 'min-w-[120px]',
          getValue: (r) => strVal(r.inspectionData, 'size_po', '-'),
        },
        {
          key: 'productNoRm',
          header: 'Product No RM',
          mono: true,
          minWidth: 'min-w-[130px]',
          getValue: (r) => strVal(r.inspectionData, 'product_no_rm', '-'),
        },
        {
          key: 'lotNumber',
          header: 'Lot',
          mono: true,
          minWidth: 'min-w-[120px]',
          getValue: (r) => r.lotNumber || '-',
        },
        {
          key: 'labelKuningFg',
          header: 'Label Kuning FG',
          mono: true,
          minWidth: 'min-w-[130px]',
          getValue: (r) => strVal(r.inspectionData, 'label_kuning_fg', '-'),
        },
        {
          key: 'processName',
          header: 'Process Name',
          minWidth: 'min-w-[120px]',
          getValue: (r) => strVal(r.inspectionData, 'process_name', '-'),
        },
        {
          key: 'operatorName',
          header: 'Operator',
          minWidth: 'min-w-[120px]',
          getValue: (r) => strVal(r.inspectionData, 'operator_name', '-'),
        },
        {
          key: 'machineSlitter',
          header: 'Machine / Slitter',
          minWidth: 'min-w-[130px]',
          getValue: (r) => strVal(r.inspectionData, 'machine_slitter', '-'),
        },
        {
          key: 'pqcSizeSummary',
          header: 'Size S1 (L×P×Ø)',
          mono: true,
          minWidth: 'min-w-[140px]',
          getValue: (r) => {
            if (!r.inspectionData?.pqc_samples_json) return '-';
            const s1 = parsePqcSamples(r.inspectionData)[0];
            if (!s1) return '-';
            return `${s1.lebarMm || '-'}×${s1.panjangM || '-'}×${s1.diameterMm || '-'}`;
          },
        },
        {
          key: 'pqcVisualSummary',
          header: 'Visual Check (9)',
          align: 'center',
          minWidth: 'min-w-[140px]',
          getValue: (r) => {
            if (!r.inspectionData?.pqc_samples_json) return '-';
            const samples = parsePqcSamples(r.inspectionData);
            const ngCount = samples.reduce(
              (acc, s) =>
                acc + PQC_VISUAL_CHECKS.filter((vc) => s.visual[vc.key] === 'NG').length,
              0
            );
            return ngCount === 0 ? `ALL OK (${samples.length} Smp)` : `${ngCount} NG`;
          },
          render: (r) => {
            if (!r.inspectionData?.pqc_samples_json) return <span className="text-slate-400">-</span>;
            const samples = parsePqcSamples(r.inspectionData);
            const ngCount = samples.reduce(
              (acc, s) =>
                acc + PQC_VISUAL_CHECKS.filter((vc) => s.visual[vc.key] === 'NG').length,
              0
            );
            return ngCount === 0 ? (
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                ✓ ALL OK ({samples.length})
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[11px] font-bold">
                ✗ {ngCount} NG
              </span>
            );
          },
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

    // OQC (RM-QC-103 Rev.4)
    return [
      {
        key: 'controlNumber',
        header: 'Control No (OQCR)',
        mono: true,
        minWidth: 'min-w-[140px]',
        getValue: (r) =>
          strVal(r.inspectionData, 'control_number', r.inspectionNumber || r.id.slice(0, 8)),
      },
      {
        key: 'coaNumber',
        header: 'No. COA',
        mono: true,
        minWidth: 'min-w-[140px]',
        getValue: (r) => r.coaNumber || '-',
      },
      {
        key: 'inspectionDate',
        header: 'Date',
        mono: true,
        getValue: (r) => strVal(r.inspectionData, 'inspection_date', r.createdAt || '-'),
      },
      {
        key: 'doNumber',
        header: 'NO. DO',
        mono: true,
        minWidth: 'min-w-[130px]',
        getValue: (r) => strVal(r.inspectionData, 'do_number', '-'),
      },
      {
        key: 'customerName',
        header: 'Customer',
        minWidth: 'min-w-[160px]',
        getValue: (r) => r.customerName || '-',
      },
      {
        key: 'salesPerson',
        header: 'Sales Person',
        minWidth: 'min-w-[130px]',
        getValue: (r) => strVal(r.inspectionData, 'sales_person', '-'),
      },
      {
        key: 'productCode',
        header: 'Product Code',
        mono: true,
        minWidth: 'min-w-[120px]',
        getValue: (r) => strVal(r.inspectionData, 'product_number', r.itemCode || '-'),
      },
      {
        key: 'productName',
        header: 'Product',
        minWidth: 'min-w-[180px]',
        getValue: (r) => strVal(r.inspectionData, 'product_name', r.itemName || '-'),
      },
      {
        key: 'lotNumber',
        header: 'Lot',
        mono: true,
        minWidth: 'min-w-[120px]',
        getValue: (r) => r.lotNumber || '-',
      },
      {
        key: 'quantity',
        header: 'Quantity',
        align: 'right',
        mono: true,
        getValue: (r) => strVal(r.inspectionData, 'quantity', '-'),
      },
      ...OQC_CHECKLISTS.map(
        (chk): ExcelColumn<QCInspectionRecord> => ({
          key: chk.key,
          header: chk.label,
          align: 'center',
          minWidth: 'min-w-[82px]',
          getValue: (r) => strVal(r.inspectionData, chk.key, '-'),
          render: (r) => {
            const val = strVal(r.inspectionData, chk.key, '');
            return val ? renderCheckPill(val) : <span className="text-slate-400">-</span>;
          },
        })
      ),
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

    const updatePqcSample = (idx: number, patch: Partial<PqcSampleRow>) => {
      setDraft((prev) => ({
        ...prev,
        pqcSamples: prev.pqcSamples.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
      }));
    };

    const togglePqcVisual = (rowIdx: number, key: PqcVisualKey) => {
      setDraft((prev) => ({
        ...prev,
        pqcSamples: prev.pqcSamples.map((row, i) => {
          if (i !== rowIdx) return row;
          const nextVisual = {
            ...row.visual,
            [key]: row.visual[key] === 'OK' ? ('NG' as OkNg) : ('OK' as OkNg),
          };
          const anyNg = PQC_VISUAL_CHECKS.some((vc) => nextVisual[vc.key] === 'NG');
          return {
            ...row,
            visual: nextVisual,
            result: anyNg ? 'NG' : 'OK',
          };
        }),
      }));
    };

    const cycleOqcCheck = (key: OqcChecklistKey) => {
      setDraft((prev) => {
        const curr = prev.oqcChecks[key];
        const next: OqcCheckVal = curr === 'OK' ? 'NG' : curr === 'NG' ? 'N/A' : 'OK';
        return { ...prev, oqcChecks: { ...prev.oqcChecks, [key]: next } };
      });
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
                <button
                  type="button"
                  onClick={() =>
                    printProductionHtmlReport(printPathFor(selectedQc.id)).catch((e) =>
                      toast.error(e?.message || 'Gagal mencetak dokumen QC')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Cetak {qcType === 'OQC' ? 'COA' : 'LKP'}
                </button>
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
          {/* Customer datalist for OQC & PQC */}
          {(qcType === 'OQC' || qcType === 'PQC') && (
            <datalist id="qc-mdm-customers-list">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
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
                      <tr>
                        <td className={EXCEL_CELL.label}>TDS Standard</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {viewDraft.tdsStandard || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Referensi Standar TDS..."
                              value={viewDraft.tdsStandard}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, tdsStandard: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Judgement</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {renderBadge(selectedQc?.status || 'HOLD')}
                            </div>
                          ) : (
                            <select
                              value={viewDraft.status}
                              onChange={(e) => setDraft({ ...viewDraft, status: e.target.value })}
                              className={`${EXCEL_CELL.input} font-bold`}
                            >
                              <option value="PASSED">PASSED</option>
                              <option value="FAILED">FAILED</option>
                              <option value="HOLD">HOLD</option>
                            </select>
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Sample / Pass / Fail</td>
                        <td className={EXCEL_CELL.value} colSpan={3}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              Sample: <strong>{selectedQc?.sampleSizeQty}</strong> • Pass:{' '}
                              <strong className="text-emerald-700">{selectedQc?.passQty}</strong> •
                              Fail: <strong className="text-rose-600">{selectedQc?.failQty}</strong>
                            </div>
                          ) : (
                            <div className="grid grid-cols-3 divide-x divide-slate-300">
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-slate-500">Sample:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.sampleSizeQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, sampleSizeQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right focus:outline-none"
                                />
                              </label>
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-emerald-700">Pass:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.passQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, passQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right font-bold text-emerald-700 focus:outline-none"
                                />
                              </label>
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-rose-600">Fail:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.failQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, failQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right font-bold text-rose-600 focus:outline-none"
                                />
                              </label>
                            </div>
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

          {/* ═══════════════ 2. PQC: RM-QC-102 - PQCR (Rev.6-071125) ═══════════════ */}
          {qcType === 'PQC' && (
            <>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  A. Header Dokumen — {docMeta.formCode}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <tbody>
                      <tr>
                        <td className={`${EXCEL_CELL.label} w-44`}>PQCR No / Control No</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                              {viewDraft.controlNumber || selectedQc?.inspectionNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="PQCR-XXXX (auto jika kosong)"
                              value={viewDraft.controlNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, controlNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={`${EXCEL_CELL.label} w-44`}>Inspection Date</td>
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
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>No. SPK</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono font-semibold`}>
                              {viewDraft.spkNo || selectedQc?.spkNumber || '-'}
                            </div>
                          ) : (
                            <select
                              value={viewDraft.productionPlanId}
                              onChange={(e) => {
                                const pl = plans.find((x) => x.id === e.target.value);
                                setDraft((prev) => ({
                                  ...prev,
                                  productionPlanId: e.target.value,
                                  itemId: pl?.itemId || prev.itemId,
                                  spkNo: pl?.spkNumber || prev.spkNo,
                                  productNoPo: pl?.itemCode || pl?.itemName || prev.productNoPo,
                                  machineSlitter: pl?.machineLine || prev.machineSlitter,
                                  operatorName: pl?.operatorName || prev.operatorName,
                                }));
                              }}
                              className={EXCEL_CELL.input}
                            >
                              <option value="">-- Pilih SPK Produksi --</option>
                              {plans.map((pl) => (
                                <option key={pl.id} value={pl.id}>
                                  {pl.spkNumber} — {pl.itemName}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Customer Name</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {viewDraft.customerName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              list="qc-mdm-customers-list"
                              placeholder="Nama Customer..."
                              value={viewDraft.customerName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, customerName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Product No (PO)</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.productNoPo || selectedQc?.itemCode || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Product No sesuai PO..."
                              value={viewDraft.productNoPo}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, productNoPo: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Size (PO)</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.sizePo || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="cth: 12mm x 50m"
                              value={viewDraft.sizePo}
                              onChange={(e) => setDraft({ ...viewDraft, sizePo: e.target.value })}
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Product No Bahan Baku</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.productNoRm || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Kode Bahan Baku (Jumbo Roll)..."
                              value={viewDraft.productNoRm}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, productNoRm: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Lot</td>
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
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Label Kuning FG (Barcode)</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.labelKuningFg || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Scan / isi kode Label Kuning FG..."
                              value={viewDraft.labelKuningFg}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, labelKuningFg: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Process Name</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {viewDraft.processName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Slitting / Rewinding / Die Cut..."
                              value={viewDraft.processName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, processName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Operator</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {viewDraft.operatorName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Nama Operator..."
                              value={viewDraft.operatorName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, operatorName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Machine / Slitter</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.machineSlitter || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Mesin / Slitter No..."
                              value={viewDraft.machineSlitter}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, machineSlitter: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Judgment</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {renderBadge(selectedQc?.status || 'HOLD')}
                            </div>
                          ) : (
                            <select
                              value={viewDraft.status}
                              onChange={(e) => {
                                const st = e.target.value;
                                setDraft({
                                  ...viewDraft,
                                  status: st,
                                  routeToRework: st === 'REWORK' ? true : viewDraft.routeToRework,
                                });
                              }}
                              className={`${EXCEL_CELL.input} font-bold`}
                            >
                              <option value="PASSED">PASSED</option>
                              <option value="REWORK">REWORK</option>
                              <option value="FAILED">FAILED</option>
                              <option value="HOLD">HOLD</option>
                            </select>
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Routing Rework (4.5.2)</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {selectedQc?.routedToRework ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-xs font-bold">
                                  <RotateCcw className="w-3.5 h-3.5" /> Dikirim ke Rework
                                </span>
                              ) : (
                                'Tidak'
                              )}
                            </div>
                          ) : (
                            <label className="flex items-center gap-2 px-3 py-2.5 text-sm font-bold text-indigo-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={viewDraft.routeToRework}
                                onChange={(e) =>
                                  setDraft({ ...viewDraft, routeToRework: e.target.checked })
                                }
                              />
                              <span>Auto-route ke Rework/Repair (4.5.2)</span>
                            </label>
                          )}
                        </td>
                      </tr>
                      {!isReadOnly && (
                        <tr>
                          <td className={EXCEL_CELL.label}>Instruksi Rework</td>
                          <td className={EXCEL_CELL.value} colSpan={3}>
                            <input
                              type="text"
                              placeholder="Instruksi Rework/Repair (jika Judgment REWORK / NG)..."
                              value={viewDraft.reworkInstruction}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, reworkInstruction: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td className={EXCEL_CELL.label}>Sample / Pass / Fail</td>
                        <td className={EXCEL_CELL.value} colSpan={3}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              Sample: <strong>{selectedQc?.sampleSizeQty}</strong> • Pass:{' '}
                              <strong className="text-emerald-700">{selectedQc?.passQty}</strong> •
                              Fail: <strong className="text-rose-600">{selectedQc?.failQty}</strong>
                            </div>
                          ) : (
                            <div className="grid grid-cols-3 divide-x divide-slate-300">
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-slate-500">Sample:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.sampleSizeQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, sampleSizeQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right focus:outline-none"
                                />
                              </label>
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-emerald-700">Pass:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.passQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, passQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right font-bold text-emerald-700 focus:outline-none"
                                />
                              </label>
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-rose-600">Fail:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.failQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, failQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right font-bold text-rose-600 focus:outline-none"
                                />
                              </label>
                            </div>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* PQC Rev.6 Inspection Grid */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    B. Rev.6 Inspection Grid — Size &amp; 9 Visual Checks (Klik sel untuk toggle ✓ OK / ✗ NG)
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          pqcSamples: [
                            ...prev.pqcSamples,
                            createPqcSampleRow(prev.pqcSamples.length + 1),
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Sample
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-200/80 text-[11px] font-bold text-slate-700 uppercase">
                        <th
                          rowSpan={2}
                          className="border border-slate-300 px-2 py-2 text-center w-16"
                        >
                          Sample No.
                        </th>
                        <th
                          colSpan={3}
                          className="border border-slate-300 px-2 py-1.5 text-center bg-blue-50 text-blue-800"
                        >
                          Size Measurement
                        </th>
                        <th
                          colSpan={9}
                          className="border border-slate-300 px-2 py-1.5 text-center bg-emerald-50 text-emerald-800"
                        >
                          Visual Check (✓ OK / ✗ NG)
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-300 px-2 py-2 text-center w-20"
                        >
                          Result
                        </th>
                        {!isReadOnly && (
                          <th
                            rowSpan={2}
                            className="border border-slate-300 px-2 py-2 text-center w-12"
                          >
                            Del
                          </th>
                        )}
                      </tr>
                      <tr className="bg-slate-100 text-[11px] font-bold text-slate-700">
                        <th className="border border-slate-300 px-2 py-1.5 text-center min-w-[82px]">
                          Lebar (mm)
                        </th>
                        <th className="border border-slate-300 px-2 py-1.5 text-center min-w-[82px]">
                          Panjang (m)
                        </th>
                        <th className="border border-slate-300 px-2 py-1.5 text-center min-w-[90px]">
                          Diameter (mm)
                        </th>
                        {PQC_VISUAL_CHECKS.map((vc) => (
                          <th
                            key={vc.key}
                            title={vc.label}
                            className="border border-slate-300 px-1.5 py-1.5 text-center min-w-[76px]"
                          >
                            {vc.shortLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {viewDraft.pqcSamples.map((row, idx) => (
                        <tr key={idx} className="hover:bg-blue-50/20">
                          <td className="border border-slate-300 px-2 py-1.5 text-center font-mono font-bold text-slate-700 bg-slate-50">
                            {row.sampleNo}
                          </td>
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2 py-1.5 text-center font-mono">
                                {row.lebarMm || '-'}
                              </div>
                            ) : (
                              <input
                                type="text"
                                placeholder="mm"
                                value={row.lebarMm}
                                onChange={(e) => updatePqcSample(idx, { lebarMm: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs font-mono text-center focus:outline-none focus:bg-blue-50/60"
                              />
                            )}
                          </td>
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2 py-1.5 text-center font-mono">
                                {row.panjangM || '-'}
                              </div>
                            ) : (
                              <input
                                type="text"
                                placeholder="m"
                                value={row.panjangM}
                                onChange={(e) => updatePqcSample(idx, { panjangM: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs font-mono text-center focus:outline-none focus:bg-blue-50/60"
                              />
                            )}
                          </td>
                          <td className="border border-slate-300 p-0 bg-white">
                            {isReadOnly ? (
                              <div className="px-2 py-1.5 text-center font-mono">
                                {row.diameterMm || '-'}
                              </div>
                            ) : (
                              <input
                                type="text"
                                placeholder="mm"
                                value={row.diameterMm}
                                onChange={(e) =>
                                  updatePqcSample(idx, { diameterMm: e.target.value })
                                }
                                className="w-full px-2 py-1.5 text-xs font-mono text-center focus:outline-none focus:bg-blue-50/60"
                              />
                            )}
                          </td>
                          {PQC_VISUAL_CHECKS.map((vc) => {
                            const val = row.visual[vc.key];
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
                                    onClick={() => togglePqcVisual(idx, vc.key)}
                                    className={`w-full py-1 rounded text-[11px] font-bold cursor-pointer transition-colors ${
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
                          <td className="border border-slate-300 p-1 text-center bg-white">
                            {isReadOnly ? (
                              renderCheckPill(row.result)
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  updatePqcSample(idx, {
                                    result: row.result === 'OK' ? 'NG' : 'OK',
                                  })
                                }
                                className={`w-full py-1 rounded text-xs font-bold cursor-pointer ${
                                  row.result === 'OK'
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    : 'bg-rose-600 text-white hover:bg-rose-700'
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
                                disabled={viewDraft.pqcSamples.length <= 1}
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    pqcSamples: prev.pqcSamples
                                      .filter((_, i) => i !== idx)
                                      .map((s, ni) => ({ ...s, sampleNo: ni + 1 })),
                                  }))
                                }
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer disabled:opacity-30"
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

          {/* ═══════════════ 3. OQC: RM-QC-103 - OQCR (Rev.4-071022) ═══════════════ */}
          {qcType === 'OQC' && (
            <>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  A. Header Dokumen — {docMeta.formCode}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <tbody>
                      <tr>
                        <td className={`${EXCEL_CELL.label} w-44`}>Batch HOLD (FG)</td>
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
                                  quantity: st ? `${st.qty} ${st.unit || ''}`.trim() : prev.quantity,
                                }));
                              }}
                              className={EXCEL_CELL.input}
                            >
                              <option value="">-- Pilih Batch HOLD Finished Goods (FG) --</option>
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
                        <td className={`${EXCEL_CELL.label} w-44`}>Control Number (OQCR)</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                              {viewDraft.controlNumber || selectedQc?.inspectionNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="OQCR-XXXX (auto jika kosong)"
                              value={viewDraft.controlNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, controlNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                        <td className={`${EXCEL_CELL.label} w-44`}>No. COA</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div
                              className={`${EXCEL_CELL.readValue} font-mono font-bold text-emerald-700`}
                            >
                              {viewDraft.coaNumber || selectedQc?.coaNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="No. COA (auto jika kosong)"
                              value={viewDraft.coaNumber}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, coaNumber: e.target.value })
                              }
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Date</td>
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
                        <td className={EXCEL_CELL.label}>NO. DO</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.doNumber || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="No. Delivery Order..."
                              value={viewDraft.doNumber}
                              onChange={(e) => setDraft({ ...viewDraft, doNumber: e.target.value })}
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Customer</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                              {viewDraft.customerName || selectedQc?.customerName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              list="qc-mdm-customers-list"
                              placeholder="Pilih / ketik Customer..."
                              value={viewDraft.customerName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, customerName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                        <td className={EXCEL_CELL.label}>Sales Person</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {viewDraft.salesPerson || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Nama Sales..."
                              value={viewDraft.salesPerson}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, salesPerson: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Product Code</td>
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
                        <td className={EXCEL_CELL.label}>Product</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                              {viewDraft.productName || selectedQc?.itemName || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Nama Produk..."
                              value={viewDraft.productName}
                              onChange={(e) =>
                                setDraft({ ...viewDraft, productName: e.target.value })
                              }
                              className={EXCEL_CELL.input}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Lot</td>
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
                        <td className={EXCEL_CELL.label}>Quantity</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              {viewDraft.quantity || '-'}
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="cth: 100 Roll / 10 Box"
                              value={viewDraft.quantity}
                              onChange={(e) => setDraft({ ...viewDraft, quantity: e.target.value })}
                              className={`${EXCEL_CELL.input} font-mono`}
                            />
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>No. Dokumen</td>
                        <td className={EXCEL_CELL.value}>
                          <div className={`${EXCEL_CELL.readValue} font-mono font-bold text-slate-600`}>
                            RM-QC-103 (Rev.04)
                          </div>
                        </td>
                        <td className={EXCEL_CELL.label}>Judgement</td>
                        <td className={EXCEL_CELL.value}>
                          {isReadOnly ? (
                            <div className={EXCEL_CELL.readValue}>
                              {renderBadge(selectedQc?.status || 'HOLD')}
                            </div>
                          ) : (
                            <select
                              value={viewDraft.status}
                              onChange={(e) => setDraft({ ...viewDraft, status: e.target.value })}
                              className={`${EXCEL_CELL.input} font-bold`}
                            >
                              <option value="PASSED">PASSED</option>
                              <option value="FAILED">FAILED</option>
                              <option value="HOLD">HOLD</option>
                            </select>
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className={EXCEL_CELL.label}>Sample / Pass / Fail</td>
                        <td className={EXCEL_CELL.value} colSpan={3}>
                          {isReadOnly ? (
                            <div className={`${EXCEL_CELL.readValue} font-mono`}>
                              Sample: <strong>{selectedQc?.sampleSizeQty}</strong> • Pass:{' '}
                              <strong className="text-emerald-700">{selectedQc?.passQty}</strong> •
                              Fail: <strong className="text-rose-600">{selectedQc?.failQty}</strong>
                            </div>
                          ) : (
                            <div className="grid grid-cols-3 divide-x divide-slate-300">
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-slate-500">Sample:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.sampleSizeQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, sampleSizeQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right focus:outline-none"
                                />
                              </label>
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-emerald-700">Pass:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.passQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, passQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right font-bold text-emerald-700 focus:outline-none"
                                />
                              </label>
                              <label className="flex items-center px-3 gap-2">
                                <span className="text-xs font-bold text-rose-600">Fail:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={viewDraft.failQty}
                                  onChange={(e) =>
                                    setDraft({ ...viewDraft, failQty: Number(e.target.value) })
                                  }
                                  className="w-full py-2 text-sm font-mono text-right font-bold text-rose-600 focus:outline-none"
                                />
                              </label>
                            </div>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 7 Official OQCR Checklists */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    B. 7 Official OQCR Checklists (Klik sel untuk ubah OK / NG / N/A)
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, oqcChecks: defaultOqcChecklists() }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Set Semua OK
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-xs font-bold text-slate-700 uppercase">
                        {OQC_CHECKLISTS.map((chk) => (
                          <th
                            key={chk.key}
                            className="border border-slate-300 px-3 py-2.5 text-center"
                          >
                            {chk.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {OQC_CHECKLISTS.map((chk) => {
                          const val = viewDraft.oqcChecks[chk.key];
                          return (
                            <td
                              key={chk.key}
                              className="border border-slate-300 p-2 text-center bg-white"
                            >
                              {isReadOnly ? (
                                renderCheckPill(val)
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => cycleOqcCheck(chk.key)}
                                  className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                                    val === 'OK'
                                      ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300'
                                      : val === 'NG'
                                      ? 'bg-rose-100 text-rose-800 hover:bg-rose-200 border border-rose-300'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-300'
                                  }`}
                                >
                                  {val === 'OK' ? '✓ OK' : val === 'NG' ? '✗ NG' : 'N/A'}
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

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
                  <th className="px-4 py-3 border-r border-slate-200">Control No &amp; Tgl</th>
                  <th className="px-4 py-3 border-r border-slate-200">
                    Produk, {qcType === 'PQC' ? 'SPK' : 'Batch'} &amp; LOT
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200">
                    {qcType === 'IQC'
                      ? 'Supplier & Standar TDS'
                      : qcType === 'OQC'
                      ? 'Customer, DO & No. COA'
                      : 'Mesin, Proses & Rework'}
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200 text-center">
                    Sample / Pass / Fail
                  </th>
                  <th className="px-4 py-3 border-r border-slate-200 text-center">Judgement</th>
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
                    const isExp = expandedId === row.id;
                    const d = row.inspectionData || {};
                    const controlNo = strVal(
                      d,
                      'control_number',
                      row.inspectionNumber || row.id.slice(0, 8)
                    );
                    const inspDate = strVal(d, 'inspection_date', row.createdAt || '-');
                    const inspectorLabel = strVal(d, 'sign_inspector', row.inspectorName || '-');

                    return (
                      <React.Fragment key={row.id}>
                        <tr className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 border-r border-slate-100 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExp ? null : row.id)}
                              className="inline-flex items-center gap-1 font-mono font-bold text-slate-800 hover:text-blue-700 cursor-pointer"
                            >
                              {isExp ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                              <span>{controlNo}</span>
                            </button>
                            <div className="text-xs text-slate-400 pl-5">
                              {inspDate} • {inspectorLabel}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-semibold text-slate-800">
                              {strVal(d, 'product_name', row.itemName || '-')}
                            </div>
                            <div className="text-xs font-mono text-blue-700">
                              {qcType === 'PQC' && (strVal(d, 'spk_no', row.spkNumber || ''))
                                ? `${strVal(d, 'spk_no', row.spkNumber || '')} • `
                                : ''}
                              LOT: {row.lotNumber || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            {qcType === 'IQC' && (
                              <div>
                                <div className="font-medium text-slate-800">
                                  {strVal(d, 'supplier_name', '-')}
                                </div>
                                <div className="text-xs text-slate-500">
                                  TDS: {row.tdsStandard || '-'}
                                </div>
                              </div>
                            )}
                            {qcType === 'OQC' && (
                              <div>
                                <div className="font-medium text-slate-800">
                                  {row.customerName || '-'}
                                </div>
                                <div className="text-xs font-mono text-emerald-700 font-bold">
                                  {row.coaNumber || '-'}
                                  {strVal(d, 'do_number') ? ` • DO: ${strVal(d, 'do_number')}` : ''}
                                </div>
                              </div>
                            )}
                            {qcType === 'PQC' && (
                              <div className="space-y-0.5">
                                <div className="text-xs font-medium text-slate-700">
                                  {strVal(d, 'process_name', '-')} •{' '}
                                  <span className="font-mono">
                                    {strVal(d, 'machine_slitter', '-')}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {row.routedToRework && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-xs font-bold">
                                      <RotateCcw className="w-3 h-3" /> → Rework
                                    </span>
                                  )}
                                  {strVal(d, 'operator_name') && (
                                    <span className="text-xs text-slate-500">
                                      Op: {strVal(d, 'operator_name')}
                                    </span>
                                  )}
                                </div>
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
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openDetail(row)}
                                title="Buka Lembar Kerja"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  printProductionHtmlReport(printPathFor(row.id)).catch((e) =>
                                    toast.error(e?.message || 'Gagal mencetak dokumen QC')
                                  )
                                }
                                title={qcType === 'OQC' ? 'Cetak COA' : 'Cetak LKP'}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>{qcType === 'OQC' ? 'COA' : 'LKP'}</span>
                              </button>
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
                        {isExp && (
                          <tr className="bg-slate-50/90 border-b border-slate-200">
                            <td colSpan={6} className="p-4 text-xs space-y-2.5">
                              {qcType === 'IQC' && (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap gap-3 text-slate-600">
                                    <span>
                                      PO: <strong className="font-mono">{strVal(d, 'purchase_number', '-')}</strong>
                                    </span>
                                    <span>
                                      LOG: <strong className="font-mono">{strVal(d, 'log_number', '-')}</strong>
                                    </span>
                                    <span>
                                      Packing List: <strong className="font-mono">{strVal(d, 'packing_list_number', '-')}</strong>
                                    </span>
                                    <span>
                                      Lot Size: <strong className="font-mono">{strVal(d, 'lot_size', '-')}</strong>
                                    </span>
                                  </div>
                                  {d.iqc_rows_json && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {parseIqcRows(d).map((pt, i) => (
                                        <span
                                          key={i}
                                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-200"
                                        >
                                          <span className="font-semibold text-slate-700">
                                            {pt.point || `Point ${i + 1}`}
                                          </span>
                                          {renderCheckPill(pt.result)}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {qcType === 'PQC' && (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap gap-3 text-slate-600">
                                    <span>
                                      Customer: <strong>{strVal(d, 'customer_name', '-')}</strong>
                                    </span>
                                    <span>
                                      Size (PO): <strong className="font-mono">{strVal(d, 'size_po', '-')}</strong>
                                    </span>
                                    <span>
                                      Label FG: <strong className="font-mono">{strVal(d, 'label_kuning_fg', '-')}</strong>
                                    </span>
                                  </div>
                                  {d.pqc_samples_json && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {parsePqcSamples(d).map((sm) => (
                                        <span
                                          key={sm.sampleNo}
                                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-200 font-mono"
                                        >
                                          <span>
                                            S{sm.sampleNo}: {sm.lebarMm || '-'}×{sm.panjangM || '-'}×
                                            {sm.diameterMm || '-'}
                                          </span>
                                          {renderCheckPill(sm.result)}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {qcType === 'OQC' && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-600">7 Checklists:</span>
                                  {OQC_CHECKLISTS.map((chk) => (
                                    <span
                                      key={chk.key}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200"
                                    >
                                      <span className="text-slate-600">{chk.label}:</span>
                                      {renderCheckPill(strVal(d, chk.key, 'N/A'))}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-4 text-slate-500 pt-1">
                                <span>
                                  Inspector: <strong className="text-slate-700">{inspectorLabel}</strong>
                                </span>
                                <span>
                                  Supervisor:{' '}
                                  <strong className="text-slate-700">
                                    {strVal(d, 'sign_supervisor', '-')}
                                  </strong>
                                </span>
                                <span>
                                  Manager:{' '}
                                  <strong className="text-slate-700">
                                    {strVal(d, 'sign_manager', '-')}
                                  </strong>
                                </span>
                                {strVal(d, 'attachment_url') && (
                                  <a
                                    href={strVal(d, 'attachment_url')}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-blue-700 hover:underline font-semibold"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" /> Lampiran
                                  </a>
                                )}
                              </div>

                              {row.notes && (
                                <div className="text-slate-600">
                                  Remark: <strong className="text-slate-800">{row.notes}</strong>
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
