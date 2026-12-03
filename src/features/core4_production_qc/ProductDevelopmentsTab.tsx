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
  Upload,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Loader2,
  Eye,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductDevelopmentsApi,
  createProductDevelopmentApi,
  updateProductDevelopmentApi,
  deleteProductDevelopmentApi,
  approveProductSampleApi,
  uploadProductionDocument,
  resolveProductionFileUrl,
  printProductionHtmlReport,
  extractProductionError,
  ProductDevelopmentPayload,
} from '../../services/productionService';
import { listMdmCustomersApi } from '../../services/financeService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { decodeFormMeta, encodeFormMeta } from '../../utils/formMetaCodec';
import type { ProductDevelopment } from '../../types/productionQc';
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

type PpnMode = 'Excluded PPN' | 'Included PPN' | 'Blank';
type ProductFormType = 'Tape' | 'Die Cut' | '';
type FlameRetardantMode = 'YES' | 'NO' | '';
type ApplicationMode = 'Permanent (End user)' | 'Temporary (Production process)' | '';
type SampleAvailability = 'Available' | 'Unavailable' | '';

interface PdSheetMeta {
  // Header
  requestDate?: string;

  // Section 1 — Customer / Supplier Data
  address?: string;
  phone?: string;
  fax?: string;
  website?: string;
  email?: string;
  businessLine?: string;
  mobilePhone?: string;
  contactPerson?: string;
  existingSupplier?: string;
  resources?: string;
  customerCompetitor?: string;

  // Section 2 — Purpose & Market Data
  purposeNewProduct?: boolean;
  purposeChangeProduct?: boolean;
  purposeChangeSupplier?: boolean;
  purposeCustomerNewOrder?: boolean;
  purposeCustomerRepeatOrder?: boolean;
  purposeRemark?: string;
  marketProject?: string;
  marketPart?: string;
  marketSupportContinues?: string;
  marketRemark?: string;

  // Section 3 — Specification Product (Existing)
  productType?: ProductFormType;
  productNo?: string;
  brand?: string;
  historyPrice?: string;
  lastOrderDate?: string;
  ppnMode?: PpnMode;
  productCompetitor?: string;
  usedPartName?: string;
  usedPartRawMaterial?: string;
  usedPartEndProduct?: string;
  usedPartRemark?: string;

  // Section 4 — Product Specification (Customer / Supplier Data)
  specColor?: string;
  specBackingMaterial?: string;
  specAdhesiveMaterial?: string;
  specThickness?: string;
  specWidth?: string;
  specLength?: string;
  specAdhesion?: string;
  specTensileStrength?: string;
  specElongation?: string;
  specTemperature?: string;
  specFlameRetardant?: FlameRetardantMode;
  specHumidity?: string;
  specOther?: string;
  specApplication?: ApplicationMode;
  specFunction?: string;

  // Section 5 — Original Sample & Attachment
  sampleProductStatus?: SampleAvailability;
  sampleProductSize?: string;
  sampleProductQty?: string;
  sampleProductRemark?: string;
  samplePartStatus?: SampleAvailability;
  samplePartSize?: string;
  samplePartQty?: string;
  samplePartRemark?: string;

  // Section 6 — Sign-off & Status Permohonan Product
  signMadeByMarketing?: string;
  signProposedByMarketingMgr?: string;
  signReceivedByPd?: string;
  signReceivedByRnd?: string;
  approvalMoq?: string;
  signApprovalMarketing?: string;
  signApprovalQc?: string;
  signApprovalCostControl?: string;
  signApprovalPd?: string;
}

interface ApprovalMeta {
  approvalMoq?: string;
  signApprovalMarketing?: string;
  signApprovalQc?: string;
  signApprovalCostControl?: string;
  signApprovalPd?: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const emptyDraft = (): ProductDevelopmentPayload => ({
  category: 'ADHESIVE_TAPE',
  productName: '',
  sizeSpec: '',
  targetPrice: 0,
  monthlyQtyEstimate: 0,
  customerId: '',
  customerName: '',
  specVersion: 'v1.0',
  specDocumentUrl: '',
  specNotes: '',
  trialNotes: '',
});

const emptyPdMeta = (): PdSheetMeta => ({
  requestDate: todayIso(),
  productType: 'Tape',
  ppnMode: 'Excluded PPN',
  specFlameRetardant: '',
  specApplication: '',
  sampleProductStatus: '',
  samplePartStatus: '',
  purposeNewProduct: false,
  purposeChangeProduct: false,
  purposeChangeSupplier: false,
  purposeCustomerNewOrder: false,
  purposeCustomerRepeatOrder: false,
});

const PURPOSE_OPTIONS: { key: keyof PdSheetMeta; label: string }[] = [
  { key: 'purposeNewProduct', label: 'New Product' },
  { key: 'purposeChangeProduct', label: 'Change Existing Product' },
  { key: 'purposeChangeSupplier', label: 'Change Existing Supplier' },
  { key: 'purposeCustomerNewOrder', label: 'Customer New Order' },
  { key: 'purposeCustomerRepeatOrder', label: 'Customer Repeat Order' },
];

function getPurposeSummary(meta: Partial<PdSheetMeta>): string {
  const active = PURPOSE_OPTIONS.filter((opt) => Boolean(meta[opt.key])).map((opt) => opt.label);
  return active.length > 0 ? active.join(', ') : '-';
}

function getApprovalResultLabel(status?: string | null): string {
  const s = (status || '').toUpperCase();
  if (s === 'APPROVED') return 'DISETUJUI';
  if (s === 'REJECTED') return 'DITOLAK';
  return s || 'DRAFT';
}

type WorksheetMode = 'list' | 'create' | 'edit' | 'detail';

export const ProductDevelopmentsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();

  const canWriteDev =
    isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'RND';
  const canApproveRnd = isSuperAdmin || isExecutive || userDivision === 'RND';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [worksheetMode, setWorksheetMode] = useState<WorksheetMode>('list');
  const [selectedDev, setSelectedDev] = useState<ProductDevelopment | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductDevelopmentPayload>(emptyDraft);
  const [pdMeta, setPdMeta] = useState<PdSheetMeta>(emptyPdMeta);
  const [uploading, setUploading] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [approvalDraft, setApprovalDraft] = useState({
    specVersion: 'v2.0-FINAL',
    specDocumentUrl: '',
    notes: '',
    approvalMoq: '',
    signApprovalMarketing: '',
    signApprovalQc: '',
    signApprovalCostControl: '',
    signApprovalPd: '',
  });
  const [voidTarget, setVoidTarget] = useState<ProductDevelopment | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['productDevelopments', page, search, statusFilter],
    queryFn: () =>
      listProductDevelopmentsApi({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
      }),
  });
  const list = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.total;

  const { data: customers = [] } = useQuery({
    queryKey: ['mdmCustomersDropdown'],
    queryFn: listMdmCustomersApi,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productDevelopments'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
  };

  const createMut = useMutation({
    mutationFn: (p: ProductDevelopmentPayload) => createProductDevelopmentApi(p),
    onSuccess: () => {
      toast.success('PD Sheet / Proyek Pengembangan Produk berhasil disimpan');
      setWorksheetMode('list');
      setSelectedDev(null);
      setEditingId(null);
      setDraft(emptyDraft());
      setPdMeta(emptyPdMeta());
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractProductionError(e, 'Gagal menyimpan proyek').message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, p }: { id: string; p: Partial<ProductDevelopmentPayload> }) =>
      updateProductDevelopmentApi(id, p),
    onSuccess: () => {
      toast.success('PD Sheet / Proyek Pengembangan Produk berhasil diperbarui');
      setWorksheetMode('list');
      setSelectedDev(null);
      setEditingId(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractProductionError(e, 'Gagal memperbarui proyek').message),
  });

  const approveMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) => {
      const encodedApprovalNotes = encodeFormMeta<ApprovalMeta>(approvalDraft.notes, {
        approvalMoq: approvalDraft.approvalMoq,
        signApprovalMarketing: approvalDraft.signApprovalMarketing,
        signApprovalQc: approvalDraft.signApprovalQc,
        signApprovalCostControl: approvalDraft.signApprovalCostControl,
        signApprovalPd: approvalDraft.signApprovalPd,
      });
      return approveProductSampleApi(id, {
        action,
        specVersion: approvalDraft.specVersion || undefined,
        specDocumentUrl: approvalDraft.specDocumentUrl || null,
        notes: encodedApprovalNotes,
      });
    },
    onSuccess: (_, vars) => {
      toast.success(
        vars.action === 'APPROVE'
          ? 'Permohonan Pengembangan Produk DISETUJUI (APPROVED)'
          : 'Permohonan Pengembangan Produk DITOLAK (REJECTED)'
      );
      setExpandedId(null);
      if (worksheetMode === 'detail') {
        setWorksheetMode('list');
        setSelectedDev(null);
      }
      invalidateAll();
    },
    onError: (e: any) =>
      toast.error(extractProductionError(e, 'Gagal memproses approval sampel').message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteProductDevelopmentApi(id),
    onSuccess: () => {
      toast.success('Proyek berhasil dibatalkan');
      setVoidTarget(null);
      if (worksheetMode !== 'list') {
        setWorksheetMode('list');
        setSelectedDev(null);
      }
      invalidateAll();
    },
    onError: (e: any) => toast.error(extractProductionError(e, 'Gagal membatalkan proyek').message),
  });

  const handleUploadSpec = async (file: File, target: 'draft' | 'approval') => {
    setUploading(true);
    try {
      const url = await uploadProductionDocument('spec_document', file);
      if (target === 'draft') setDraft((prev) => ({ ...prev, specDocumentUrl: url }));
      else setApprovalDraft((prev) => ({ ...prev, specDocumentUrl: url }));
      toast.success('Dokumen spesifikasi berhasil diunggah');
    } catch (e: any) {
      toast.error(e?.message || 'Gagal mengunggah dokumen spesifikasi');
    } finally {
      setUploading(false);
    }
  };

  const initApprovalDraftFrom = (d: ProductDevelopment) => {
    const specDecoded = decodeFormMeta<PdSheetMeta>(d.specNotes);
    const appDecoded = decodeFormMeta<ApprovalMeta>(d.approvalNotes);
    setApprovalDraft({
      specVersion: d.specVersion || 'v2.0-FINAL',
      specDocumentUrl: d.specDocumentUrl || '',
      notes: appDecoded.text || '',
      approvalMoq: appDecoded.meta.approvalMoq || specDecoded.meta.approvalMoq || '',
      signApprovalMarketing:
        appDecoded.meta.signApprovalMarketing || specDecoded.meta.signApprovalMarketing || '',
      signApprovalQc: appDecoded.meta.signApprovalQc || specDecoded.meta.signApprovalQc || '',
      signApprovalCostControl:
        appDecoded.meta.signApprovalCostControl || specDecoded.meta.signApprovalCostControl || '',
      signApprovalPd: appDecoded.meta.signApprovalPd || specDecoded.meta.signApprovalPd || '',
    });
  };

  const openCreate = () => {
    setSelectedDev(null);
    setEditingId(null);
    setDraft(emptyDraft());
    setPdMeta(emptyPdMeta());
    setWorksheetMode('create');
  };

  const openEdit = (d: ProductDevelopment) => {
    const specDecoded = decodeFormMeta<PdSheetMeta>(d.specNotes);
    const appDecoded = decodeFormMeta<ApprovalMeta>(d.approvalNotes);
    setSelectedDev(d);
    setEditingId(d.id);
    setDraft({
      category: d.category,
      productName: d.productName,
      sizeSpec: d.sizeSpec || '',
      targetPrice: d.targetPrice,
      monthlyQtyEstimate: d.monthlyQtyEstimate,
      customerId: d.customerId || '',
      customerName: d.customerName || '',
      specVersion: d.specVersion,
      specDocumentUrl: d.specDocumentUrl || '',
      specNotes: specDecoded.text,
      trialNotes: d.trialNotes || '',
    });
    setPdMeta({
      ...emptyPdMeta(),
      requestDate: d.createdAt || todayIso(),
      productType:
        specDecoded.meta.productType ||
        (d.category?.toUpperCase().includes('DIE') ? 'Die Cut' : 'Tape'),
      ...specDecoded.meta,
      approvalMoq: specDecoded.meta.approvalMoq || appDecoded.meta.approvalMoq || '',
      signApprovalMarketing:
        specDecoded.meta.signApprovalMarketing || appDecoded.meta.signApprovalMarketing || '',
      signApprovalQc: specDecoded.meta.signApprovalQc || appDecoded.meta.signApprovalQc || '',
      signApprovalCostControl:
        specDecoded.meta.signApprovalCostControl || appDecoded.meta.signApprovalCostControl || '',
      signApprovalPd: specDecoded.meta.signApprovalPd || appDecoded.meta.signApprovalPd || '',
    });
    setWorksheetMode('edit');
  };

  const openDetail = (d: ProductDevelopment) => {
    setSelectedDev(d);
    setEditingId(null);
    initApprovalDraftFrom(d);
    setWorksheetMode('detail');
  };

  const handleSave = () => {
    if (!draft.productName.trim()) return toast.error('Nama produk wajib diisi');

    const compactMeta: Partial<PdSheetMeta> = {};
    (Object.keys(pdMeta) as (keyof PdSheetMeta)[]).forEach((k) => {
      const val = pdMeta[k];
      if (typeof val === 'boolean') {
        if (val) (compactMeta as Record<string, unknown>)[k] = true;
      } else if (val !== undefined && val !== null && val !== '') {
        (compactMeta as Record<string, unknown>)[k] = val;
      }
    });

    const autoSizeSpec = [pdMeta.specThickness, pdMeta.specWidth, pdMeta.specLength]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .join(' x ');

    const payload: ProductDevelopmentPayload = {
      category:
        draft.category.trim() || (pdMeta.productType === 'Die Cut' ? 'DIE_CUT' : 'ADHESIVE_TAPE'),
      productName: draft.productName.trim(),
      sizeSpec: (draft.sizeSpec || '').trim() || autoSizeSpec || null,
      targetPrice: Number(draft.targetPrice) || 0,
      monthlyQtyEstimate: Number(draft.monthlyQtyEstimate) || 0,
      customerId: draft.customerId || null,
      customerName: draft.customerName || null,
      specVersion: draft.specVersion || 'v1.0',
      specDocumentUrl: draft.specDocumentUrl || null,
      specNotes: encodeFormMeta(draft.specNotes, compactMeta),
      trialNotes: draft.trialNotes || null,
    };

    if (editingId) updateMut.mutate({ id: editingId, p: payload });
    else createMut.mutate(payload);
  };

  const renderBadge = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'APPROVED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
          APPROVED
        </span>
      );
    if (s === 'REJECTED')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">
          REJECTED
        </span>
      );
    if (s === 'TRIAL' || s === 'SPEC_REVIEW')
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
          {s}
        </span>
      );
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
        {s || 'DRAFT'}
      </span>
    );
  };

  const totalEstQty = useMemo(
    () => list.reduce((acc, d) => acc + (Number(d.monthlyQtyEstimate) || 0), 0),
    [list]
  );

  const excelColumns: ExcelColumn<ProductDevelopment>[] = useMemo(
    () => [
      {
        key: 'projectCode',
        header: 'Control Number',
        mono: true,
        minWidth: 'min-w-[140px]',
        getValue: (r) => r.projectCode,
      },
      {
        key: 'requestDate',
        header: 'Request Date',
        mono: true,
        minWidth: 'min-w-[115px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.requestDate || r.createdAt || '-',
      },
      {
        key: 'customerName',
        header: 'Customer',
        minWidth: 'min-w-[170px]',
        getValue: (r) => r.customerName || '-',
      },
      {
        key: 'contactPerson',
        header: 'Contact Person',
        minWidth: 'min-w-[140px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.contactPerson || '-',
      },
      {
        key: 'phone',
        header: 'Phone / Mobile',
        minWidth: 'min-w-[140px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return [m.phone, m.mobilePhone].filter(Boolean).join(' / ') || '-';
        },
      },
      {
        key: 'businessLine',
        header: 'Business Line',
        minWidth: 'min-w-[130px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.businessLine || '-',
      },
      {
        key: 'existingSupplier',
        header: 'Existing Supplier',
        minWidth: 'min-w-[140px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.existingSupplier || '-',
      },
      {
        key: 'purpose',
        header: 'Purpose',
        minWidth: 'min-w-[190px]',
        getValue: (r) => getPurposeSummary(decodeFormMeta<PdSheetMeta>(r.specNotes).meta),
      },
      {
        key: 'marketProject',
        header: 'Project / Part',
        minWidth: 'min-w-[160px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return [m.marketProject, m.marketPart].filter(Boolean).join(' / ') || '-';
        },
      },
      {
        key: 'productType',
        header: 'Type / Kategori',
        minWidth: 'min-w-[130px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return m.productType ? `${m.productType} (${r.category || '-'})` : r.category || '-';
        },
      },
      {
        key: 'productName',
        header: 'Product Name',
        minWidth: 'min-w-[200px]',
        getValue: (r) => r.productName,
      },
      {
        key: 'productNoBrand',
        header: 'Product No. / Brand',
        minWidth: 'min-w-[150px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return [m.productNo, m.brand].filter(Boolean).join(' / ') || '-';
        },
      },
      {
        key: 'sizeSpec',
        header: 'Ukuran / Spec',
        minWidth: 'min-w-[150px]',
        getValue: (r) => r.sizeSpec || '-',
      },
      {
        key: 'targetPrice',
        header: 'Target Price',
        align: 'right',
        mono: true,
        getValue: (r) => r.targetPrice,
        render: (r) => formatIDR(r.targetPrice),
      },
      {
        key: 'ppnMode',
        header: 'PPN Mode',
        minWidth: 'min-w-[120px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.ppnMode || '-',
      },
      {
        key: 'monthlyQtyEstimate',
        header: 'Qty/Month',
        align: 'right',
        mono: true,
        getValue: (r) => r.monthlyQtyEstimate,
        footer: totalEstQty.toLocaleString('id-ID'),
      },
      {
        key: 'usedPart',
        header: 'Used Part / End Product',
        minWidth: 'min-w-[170px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return [m.usedPartName, m.usedPartEndProduct].filter(Boolean).join(' -> ') || '-';
        },
      },
      {
        key: 'materialSpec',
        header: 'Color / Backing / Adhesive',
        minWidth: 'min-w-[200px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return (
            [m.specColor, m.specBackingMaterial, m.specAdhesiveMaterial]
              .filter(Boolean)
              .join(' / ') || '-'
          );
        },
      },
      {
        key: 'dimensionSpec',
        header: 'T x W x L',
        minWidth: 'min-w-[140px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return [m.specThickness, m.specWidth, m.specLength].filter(Boolean).join(' x ') || '-';
        },
      },
      {
        key: 'techSpec',
        header: 'Adhesion / Tensile / Temp',
        minWidth: 'min-w-[190px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          return (
            [m.specAdhesion, m.specTensileStrength, m.specTemperature]
              .filter(Boolean)
              .join(' | ') || '-'
          );
        },
      },
      {
        key: 'flameRetardant',
        header: 'Flame Retardant',
        align: 'center',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.specFlameRetardant || '-',
      },
      {
        key: 'application',
        header: 'Application',
        minWidth: 'min-w-[180px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).meta.specApplication || '-',
      },
      {
        key: 'sampleProduct',
        header: 'Sample Product',
        minWidth: 'min-w-[140px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          if (!m.sampleProductStatus) return '-';
          return m.sampleProductQty
            ? `${m.sampleProductStatus} (${m.sampleProductQty})`
            : m.sampleProductStatus;
        },
      },
      {
        key: 'samplePart',
        header: 'Sample Part',
        minWidth: 'min-w-[140px]',
        getValue: (r) => {
          const m = decodeFormMeta<PdSheetMeta>(r.specNotes).meta;
          if (!m.samplePartStatus) return '-';
          return m.samplePartQty ? `${m.samplePartStatus} (${m.samplePartQty})` : m.samplePartStatus;
        },
      },
      {
        key: 'specVersion',
        header: 'Versi Spec',
        mono: true,
        align: 'center',
        getValue: (r) => r.specVersion || '-',
      },
      {
        key: 'specDocumentUrl',
        header: 'Dok. Spec',
        align: 'center',
        getValue: (r) => (r.specDocumentUrl ? 'ADA' : '-'),
        render: (r) => {
          const href = resolveProductionFileUrl(r.specDocumentUrl);
          return href ? (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Spec
            </a>
          ) : (
            '-'
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        align: 'center',
        getValue: (r) => getApprovalResultLabel(r.status),
        render: (r) => renderBadge(r.status),
      },
      {
        key: 'approvalMoq',
        header: 'MOQ',
        minWidth: 'min-w-[110px]',
        getValue: (r) =>
          decodeFormMeta<ApprovalMeta>(r.approvalNotes).meta.approvalMoq ||
          decodeFormMeta<PdSheetMeta>(r.specNotes).meta.approvalMoq ||
          '-',
      },
      {
        key: 'madeBy',
        header: 'Made by (Mkt)',
        minWidth: 'min-w-[140px]',
        getValue: (r) =>
          decodeFormMeta<PdSheetMeta>(r.specNotes).meta.signMadeByMarketing ||
          r.requestedByName ||
          '-',
      },
      {
        key: 'approvedBy',
        header: 'Disetujui Oleh',
        minWidth: 'min-w-[130px]',
        getValue: (r) => r.approvedBy || '-',
      },
      {
        key: 'specNotes',
        header: 'Catatan Spec',
        minWidth: 'min-w-[180px]',
        getValue: (r) => decodeFormMeta<PdSheetMeta>(r.specNotes).text || '-',
      },
      {
        key: 'trialNotes',
        header: 'Catatan Trial',
        minWidth: 'min-w-[180px]',
        getValue: (r) => r.trialNotes || '-',
      },
      {
        key: 'approvalNotes',
        header: 'Alasan / Catatan Approval',
        minWidth: 'min-w-[180px]',
        getValue: (r) => decodeFormMeta<ApprovalMeta>(r.approvalNotes).text || '-',
      },
    ],
    [totalEstQty]
  );

  if (worksheetMode !== 'list') {
    const isReadOnly = worksheetMode === 'detail';
    const detailSpecHref = resolveProductionFileUrl(selectedDev?.specDocumentUrl);
    const decodedSpec = isReadOnly
      ? decodeFormMeta<PdSheetMeta>(selectedDev?.specNotes)
      : { text: draft.specNotes || '', meta: pdMeta };
    const decodedApproval = isReadOnly
      ? decodeFormMeta<ApprovalMeta>(selectedDev?.approvalNotes)
      : { text: '', meta: {} as Partial<ApprovalMeta> };
    const viewMeta: Partial<PdSheetMeta> = isReadOnly ? decodedSpec.meta : pdMeta;

    const mergedApprovalMoq =
      decodedApproval.meta.approvalMoq || viewMeta.approvalMoq || '';
    const mergedSignApprovalMarketing =
      decodedApproval.meta.signApprovalMarketing || viewMeta.signApprovalMarketing || '';
    const mergedSignApprovalQc =
      decodedApproval.meta.signApprovalQc || viewMeta.signApprovalQc || '';
    const mergedSignApprovalCostControl =
      decodedApproval.meta.signApprovalCostControl || viewMeta.signApprovalCostControl || '';
    const mergedSignApprovalPd =
      decodedApproval.meta.signApprovalPd || viewMeta.signApprovalPd || '';

    const setMetaField = <K extends keyof PdSheetMeta>(key: K, value: PdSheetMeta[K]) =>
      setPdMeta((prev) => ({ ...prev, [key]: value }));

    const renderTextCell = (
      key: keyof PdSheetMeta,
      placeholder: string,
      inputType: 'text' | 'date' | 'email' = 'text',
      extraClass = ''
    ) =>
      isReadOnly ? (
        <div className={`${EXCEL_CELL.readValue} ${extraClass}`}>
          {(viewMeta[key] as string) || '-'}
        </div>
      ) : (
        <input
          type={inputType}
          placeholder={placeholder}
          value={(pdMeta[key] as string) || ''}
          onChange={(e) => setMetaField(key, e.target.value as PdSheetMeta[typeof key])}
          className={`${EXCEL_CELL.input} ${extraClass}`}
        />
      );

    return (
      <>
        <ExcelWorksheetShell
          onBack={() => {
            setWorksheetMode('list');
            setSelectedDev(null);
            setEditingId(null);
          }}
          docTitle={
            worksheetMode === 'create'
              ? 'AUTO-PD BARU'
              : selectedDev?.projectCode || 'PD SHEET'
          }
          badge={renderBadge(isReadOnly ? selectedDev?.status || 'DRAFT' : 'DRAFT')}
          formCode="FORM-RND-PD-SHEET / 4.2.1 - 4.2.2 (PRODUCT DEVELOPMENT SHEET)"
          sheetTitle={
            worksheetMode === 'create'
              ? 'PD Sheet — Permohonan Pengembangan Produk Baru'
              : worksheetMode === 'edit'
              ? 'Edit PD Sheet — Permohonan Pengembangan Produk'
              : 'PD Sheet — Detail Permohonan Pengembangan Produk & Approval R&D'
          }
          modeHint={isReadOnly ? 'MODE: READ-ONLY / APPROVAL R&D' : 'MODE: EXCEL ENTRY'}
          actions={
            isReadOnly && selectedDev ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    printProductionHtmlReport(
                      `/production/product-developments/${selectedDev.id}/print-approval`
                    ).catch((e) => toast.error(e?.message || 'Gagal mencetak Approval Sheet'))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Cetak Approval Sheet
                </button>
                {canWriteDev && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedDev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" /> Edit PD Sheet
                  </button>
                )}
                {canWriteDev && (
                  <button
                    type="button"
                    onClick={() => setVoidTarget(selectedDev)}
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
                  <Save className="w-4 h-4" /> Simpan PD Sheet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorksheetMode('list');
                    setSelectedDev(null);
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
          {/* HEADER: CONTROL NUMBER & REQUEST DATE */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Header Dokumen — PD Sheet (Permohonan Pengembangan Produk)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Control Number</td>
                    <td className={EXCEL_CELL.value}>
                      <div className={`${EXCEL_CELL.readValue} font-mono font-bold text-slate-800`}>
                        {selectedDev?.projectCode || 'AUTO-GENERATED'}
                      </div>
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Request Date</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {viewMeta.requestDate || selectedDev?.createdAt || '-'}
                        </div>
                      ) : (
                        <input
                          type="date"
                          value={pdMeta.requestDate || todayIso()}
                          onChange={(e) => setMetaField('requestDate', e.target.value)}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 1 — CUSTOMER / SUPPLIER DATA */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              1. Customer / Supplier Data
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Customer</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {selectedDev?.customerName || '-'}
                        </div>
                      ) : (
                        <select
                          value={draft.customerId || ''}
                          onChange={(e) => {
                            const c = customers.find((x) => x.id === e.target.value) as any;
                            setDraft({
                              ...draft,
                              customerId: e.target.value,
                              customerName: c?.name || draft.customerName,
                            });
                            if (c) {
                              setPdMeta((prev) => ({
                                ...prev,
                                address: prev.address || c.address || '',
                                phone: prev.phone || c.phone || '',
                                email: prev.email || c.email || '',
                                contactPerson: prev.contactPerson || c.contactPerson || c.picName || '',
                              }));
                            }
                          }}
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih Customer --</option>
                          {customers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Business Line</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('businessLine', 'Automotive / Electronics / Packaging...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Address</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {renderTextCell('address', 'Alamat lengkap customer / supplier...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Phone</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('phone', '021-xxxxxxx')}
                    </td>
                    <td className={EXCEL_CELL.label}>Fax</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('fax', '021-xxxxxxx')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Mobile Phone</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('mobilePhone', '08xx-xxxx-xxxx')}
                    </td>
                    <td className={EXCEL_CELL.label}>Contact Person</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('contactPerson', 'Nama PIC customer...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Email</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('email', 'pic@company.co.id', 'email')}
                    </td>
                    <td className={EXCEL_CELL.label}>Website</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('website', 'https://www.company.co.id')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Existing Supplier</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('existingSupplier', 'Nama supplier eksisting...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Resources</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('resources', 'Sumber informasi / referral / pameran...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Competitor</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {renderTextCell('customerCompetitor', 'Kompetitor di customer ini...')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 2 — PURPOSE & MARKET DATA */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              2. Purpose &amp; Market Data
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Purpose</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      <div className="px-3 py-2.5 flex flex-wrap gap-3">
                        {PURPOSE_OPTIONS.map((opt) => {
                          const checked = Boolean(viewMeta[opt.key]);
                          return isReadOnly ? (
                            <span
                              key={opt.key}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                                checked
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                  : 'bg-slate-50 border-slate-200 text-slate-400'
                              }`}
                            >
                              <span>{checked ? '☑' : '☐'}</span>
                              <span>{opt.label}</span>
                            </span>
                          ) : (
                            <label
                              key={opt.key}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-blue-50 border-blue-400 text-blue-800'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => setMetaField(opt.key, e.target.checked as never)}
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Purpose Remark</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {renderTextCell('purposeRemark', 'Catatan tujuan permohonan...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Project</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('marketProject', 'Nama project / model kendaraan / produk...')}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Part</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('marketPart', 'Part terkait pada project...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Support &amp; Continues</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('marketSupportContinues', 'Kontinuitas order / jadwal masspro...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Market Remark (Life time, MOQ, etc)</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('marketRemark', 'Life time, estimasi MOQ, catatan pasar...')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 3 — SPECIFICATION PRODUCT (EXISTING) */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              3. Specification Product (Existing) — Tape / Die Cut
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Product Type</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {viewMeta.productType || '-'}
                        </div>
                      ) : (
                        <div className="px-3 py-2 flex items-center gap-4">
                          {(['Tape', 'Die Cut'] as ProductFormType[]).map((t) => (
                            <label
                              key={t}
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 cursor-pointer"
                            >
                              <input
                                type="radio"
                                name="pd-product-type"
                                checked={pdMeta.productType === t}
                                onChange={() => {
                                  setMetaField('productType', t);
                                  setDraft((prev) => ({
                                    ...prev,
                                    category:
                                      prev.category === 'ADHESIVE_TAPE' ||
                                      prev.category === 'DIE_CUT' ||
                                      !prev.category
                                        ? t === 'Die Cut'
                                          ? 'DIE_CUT'
                                          : 'ADHESIVE_TAPE'
                                        : prev.category,
                                  }));
                                }}
                              />
                              <span>{t}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Kategori (Sistem)</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{selectedDev?.category || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="ADHESIVE_TAPE / DIE_CUT / OPP Tape..."
                          value={draft.category}
                          onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  <tr className="bg-slate-200/70">
                    <td
                      colSpan={4}
                      className="px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-700 border border-slate-300"
                    >
                      Product Description
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Product Name *</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {selectedDev?.productName || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Nama produk..."
                          value={draft.productName}
                          onChange={(e) => setDraft({ ...draft, productName: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Product No.</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('productNo', 'Kode / nomor produk eksisting...', 'text', 'font-mono')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Brand</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('brand', 'Nitto / 3M / Tesa / Morita...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Competitor</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('productCompetitor', 'Kompetitor produk ini...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>History Price</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('historyPrice', 'Harga sebelumnya (IDR / USD)...', 'text', 'font-mono')}
                    </td>
                    <td className={EXCEL_CELL.label}>Last Order Date</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('lastOrderDate', '', 'date', 'font-mono')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Target Price (IDR)</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                          {formatIDR(selectedDev?.targetPrice || 0)}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.targetPrice}
                          onChange={(e) =>
                            setDraft({ ...draft, targetPrice: Number(e.target.value) })
                          }
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>PPN Mode</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{viewMeta.ppnMode || '-'}</div>
                      ) : (
                        <select
                          value={pdMeta.ppnMode || 'Excluded PPN'}
                          onChange={(e) => setMetaField('ppnMode', e.target.value as PpnMode)}
                          className={EXCEL_CELL.input}
                        >
                          <option value="Excluded PPN">Excluded PPN</option>
                          <option value="Included PPN">Included PPN</option>
                          <option value="Blank">Blank</option>
                        </select>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Qty / Month</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono`}>
                          {(selectedDev?.monthlyQtyEstimate || 0).toLocaleString('id-ID')}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={draft.monthlyQtyEstimate}
                          onChange={(e) =>
                            setDraft({ ...draft, monthlyQtyEstimate: Number(e.target.value) })
                          }
                          className={`${EXCEL_CELL.input} font-mono text-right`}
                        />
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Ukuran / Spec Ringkas</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{selectedDev?.sizeSpec || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Contoh: 48mm x 100m (otomatis jika kosong)"
                          value={draft.sizeSpec || ''}
                          onChange={(e) => setDraft({ ...draft, sizeSpec: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  <tr className="bg-slate-200/70">
                    <td
                      colSpan={4}
                      className="px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-700 border border-slate-300"
                    >
                      Used Part
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Part Name</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('usedPartName', 'Nama part yang ditempel/digunakan...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Part Raw Material</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('usedPartRawMaterial', 'ABS / PP / Steel / Glass / PCB...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>End Product</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('usedPartEndProduct', 'Produk akhir (Mobil, TV, AC, dll)...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Part Remark</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('usedPartRemark', 'Catatan kondisi permukaan / part...')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 4 — PRODUCT SPECIFICATION (CUSTOMER / SUPPLIER DATA) */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              4. Product Specification (Customer / Supplier Data)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Color</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specColor', 'Clear / Black / White / Amber...')}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Tensile Strength</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specTensileStrength', 'Contoh: 45 N/10mm')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Backing Material</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specBackingMaterial', 'PET / BOPP / Tissue / Foam / Polyimide...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Elongation</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specElongation', 'Contoh: 120%')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Adhesive Material</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specAdhesiveMaterial', 'Acrylic / Silicone / Rubber...')}
                    </td>
                    <td className={EXCEL_CELL.label}>Temperature</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specTemperature', 'Contoh: -20°C s/d 120°C')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Thickness</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specThickness', 'Contoh: 0.12 mm / 50 µm')}
                    </td>
                    <td className={EXCEL_CELL.label}>Flame Retardant</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {viewMeta.specFlameRetardant || '-'}
                        </div>
                      ) : (
                        <select
                          value={pdMeta.specFlameRetardant || ''}
                          onChange={(e) =>
                            setMetaField('specFlameRetardant', e.target.value as FlameRetardantMode)
                          }
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih --</option>
                          <option value="YES">YES</option>
                          <option value="NO">NO</option>
                        </select>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Width</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specWidth', 'Contoh: 48 mm')}
                    </td>
                    <td className={EXCEL_CELL.label}>Humidity (%)</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specHumidity', 'Contoh: 65% RH')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Length</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specLength', 'Contoh: 50 m / 100 m')}
                    </td>
                    <td className={EXCEL_CELL.label}>Other</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specOther', 'RoHS, UL94, liner spec, dll...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Adhesion</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {renderTextCell('specAdhesion', 'Contoh: 12 N/25mm (SUS 180° peel)')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Application</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-semibold`}>
                          {viewMeta.specApplication || '-'}
                        </div>
                      ) : (
                        <select
                          value={pdMeta.specApplication || ''}
                          onChange={(e) =>
                            setMetaField('specApplication', e.target.value as ApplicationMode)
                          }
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih Application --</option>
                          <option value="Permanent (End user)">Permanent (End user)</option>
                          <option value="Temporary (Production process)">
                            Temporary (Production process)
                          </option>
                        </select>
                      )}
                    </td>
                    <td className={EXCEL_CELL.label}>Function</td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('specFunction', 'Mounting / Masking / Insulation / Sealing...')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 5 — ORIGINAL SAMPLE & ATTACHMENT */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              5. Original Sample &amp; Attachment
            </div>
            <div className="overflow-x-auto space-y-3">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${EXCEL_CELL.label} text-left w-52`}>Original Sample</th>
                    <th className={`${EXCEL_CELL.label} text-left w-44`}>Status</th>
                    <th className={`${EXCEL_CELL.label} text-left w-44`}>Size</th>
                    <th className={`${EXCEL_CELL.label} text-left w-32`}>Qty</th>
                    <th className={`${EXCEL_CELL.label} text-left`}>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={EXCEL_CELL.label}>Original Sample Product</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {viewMeta.sampleProductStatus || '-'}
                        </div>
                      ) : (
                        <select
                          value={pdMeta.sampleProductStatus || ''}
                          onChange={(e) =>
                            setMetaField(
                              'sampleProductStatus',
                              e.target.value as SampleAvailability
                            )
                          }
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih --</option>
                          <option value="Available">Available</option>
                          <option value="Unavailable">Unavailable</option>
                        </select>
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('sampleProductSize', 'Ukuran sampel...')}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('sampleProductQty', '1 roll / 5 pcs')}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('sampleProductRemark', 'Catatan sampel produk...')}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Original Sample Part</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {viewMeta.samplePartStatus || '-'}
                        </div>
                      ) : (
                        <select
                          value={pdMeta.samplePartStatus || ''}
                          onChange={(e) =>
                            setMetaField('samplePartStatus', e.target.value as SampleAvailability)
                          }
                          className={EXCEL_CELL.input}
                        >
                          <option value="">-- Pilih --</option>
                          <option value="Available">Available</option>
                          <option value="Unavailable">Unavailable</option>
                        </select>
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('samplePartSize', 'Ukuran part...')}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('samplePartQty', '2 pcs')}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('samplePartRemark', 'Catatan sampel part...')}
                    </td>
                  </tr>
                </tbody>
              </table>

              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className={`${EXCEL_CELL.label} w-44`}>Versi Spec</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={`${EXCEL_CELL.readValue} font-mono font-bold`}>
                          {selectedDev?.specVersion || '-'}
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="v1.0"
                          value={draft.specVersion || ''}
                          onChange={(e) => setDraft({ ...draft, specVersion: e.target.value })}
                          className={`${EXCEL_CELL.input} font-mono`}
                        />
                      )}
                    </td>
                    <td className={`${EXCEL_CELL.label} w-44`}>Dokumen Spesifikasi</td>
                    <td className={EXCEL_CELL.value}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>
                          {detailSpecHref ? (
                            <a
                              href={detailSpecHref}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                            >
                              <ExternalLink className="w-4 h-4" /> Buka Dokumen Spec
                            </a>
                          ) : (
                            '-'
                          )}
                        </div>
                      ) : (
                        <div className="px-3 py-2 flex items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer">
                            {uploading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>{draft.specDocumentUrl ? 'Ganti Dok. Spec' : 'Upload Spec'}</span>
                            <input
                              type="file"
                              className="hidden"
                              accept=".pdf,image/*,.doc,.docx"
                              onChange={(e) =>
                                e.target.files?.[0] && handleUploadSpec(e.target.files[0], 'draft')
                              }
                            />
                          </label>
                          {draft.specDocumentUrl && (
                            <span className="text-xs text-emerald-700 font-semibold">
                              Terunggah
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Catatan Spec</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{decodedSpec.text || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Catatan teknis spesifikasi tambahan..."
                          value={draft.specNotes || ''}
                          onChange={(e) => setDraft({ ...draft, specNotes: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className={EXCEL_CELL.label}>Catatan Trial</td>
                    <td className={EXCEL_CELL.value} colSpan={3}>
                      {isReadOnly ? (
                        <div className={EXCEL_CELL.readValue}>{selectedDev?.trialNotes || '-'}</div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Catatan hasil trial produksi..."
                          value={draft.trialNotes || ''}
                          onChange={(e) => setDraft({ ...draft, trialNotes: e.target.value })}
                          className={EXCEL_CELL.input}
                        />
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 6 — SIGN-OFF & STATUS PERMOHONAN PRODUCT (APPROVAL R&D) */}
          <div className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
              6. Sign-off &amp; Status Permohonan Product (Approval R&amp;D — 4.2.2)
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${EXCEL_CELL.label} text-center`}>Made by (Marketing)</th>
                    <th className={`${EXCEL_CELL.label} text-center`}>
                      Proposed by (Marketing Manager)
                    </th>
                    <th className={`${EXCEL_CELL.label} text-center`}>
                      Received by (Product Development)
                    </th>
                    <th className={`${EXCEL_CELL.label} text-center`}>
                      Received by (R&amp;D Department)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('signMadeByMarketing', 'Nama Marketing...', 'text', 'text-center')}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell(
                        'signProposedByMarketingMgr',
                        'Nama Marketing Mgr...',
                        'text',
                        'text-center'
                      )}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('signReceivedByPd', 'Nama PD...', 'text', 'text-center')}
                    </td>
                    <td className={EXCEL_CELL.value}>
                      {renderTextCell('signReceivedByRnd', 'Nama R&D...', 'text', 'text-center')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Approval Result / Status Permohonan Product */}
            {isReadOnly && selectedDev ? (
              <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-purple-800">
                    Status Permohonan Product (4.2.2 Approval Sampel Akhir R&amp;D)
                  </div>
                  <div className="inline-flex items-center gap-2 text-xs font-bold">
                    <span className="text-slate-600">Status:</span>
                    {renderBadge(selectedDev.status)}
                    <span className="text-purple-900">
                      ({getApprovalResultLabel(selectedDev.status)})
                    </span>
                  </div>
                </div>

                {canApproveRnd && selectedDev.status !== 'APPROVED' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <label className="space-y-1 block">
                        <span className="text-xs font-semibold text-slate-700">
                          Versi Spec Final
                        </span>
                        <input
                          type="text"
                          value={approvalDraft.specVersion}
                          onChange={(e) =>
                            setApprovalDraft({ ...approvalDraft, specVersion: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-sm"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-xs font-semibold text-slate-700">MOQ</span>
                        <input
                          type="text"
                          placeholder="Contoh: 500 roll / 1000 pcs"
                          value={approvalDraft.approvalMoq}
                          onChange={(e) =>
                            setApprovalDraft({ ...approvalDraft, approvalMoq: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </label>
                      <div className="space-y-1">
                        <span className="text-xs font-semibold text-slate-700 block">
                          Dokumen Spec Final
                        </span>
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold cursor-pointer">
                          {uploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {approvalDraft.specDocumentUrl
                              ? 'Ganti Dok. Spec'
                              : 'Upload Dok. Spec'}
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            accept=".pdf,image/*,.doc,.docx"
                            onChange={(e) =>
                              e.target.files?.[0] && handleUploadSpec(e.target.files[0], 'approval')
                            }
                          />
                        </label>
                      </div>
                    </div>

                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-slate-700">
                        Alasan / Catatan Approval R&amp;D
                      </span>
                      <input
                        type="text"
                        placeholder="Alasan disetujui / ditolak & catatan R&D..."
                        value={approvalDraft.notes}
                        onChange={(e) =>
                          setApprovalDraft({ ...approvalDraft, notes: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </label>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Sign-off Marketing
                        </span>
                        <input
                          type="text"
                          placeholder="Nama..."
                          value={approvalDraft.signApprovalMarketing}
                          onChange={(e) =>
                            setApprovalDraft({
                              ...approvalDraft,
                              signApprovalMarketing: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Sign-off QC
                        </span>
                        <input
                          type="text"
                          placeholder="Nama..."
                          value={approvalDraft.signApprovalQc}
                          onChange={(e) =>
                            setApprovalDraft({ ...approvalDraft, signApprovalQc: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Sign-off Cost Control
                        </span>
                        <input
                          type="text"
                          placeholder="Nama..."
                          value={approvalDraft.signApprovalCostControl}
                          onChange={(e) =>
                            setApprovalDraft({
                              ...approvalDraft,
                              signApprovalCostControl: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Sign-off Product Development
                        </span>
                        <input
                          type="text"
                          placeholder="Nama..."
                          value={approvalDraft.signApprovalPd}
                          onChange={(e) =>
                            setApprovalDraft({ ...approvalDraft, signApprovalPd: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => approveMut.mutate({ id: selectedDev.id, action: 'APPROVE' })}
                        disabled={approveMut.isPending}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Approve Sampel (DISETUJUI)
                      </button>
                      <button
                        type="button"
                        onClick={() => approveMut.mutate({ id: selectedDev.id, action: 'REJECT' })}
                        disabled={approveMut.isPending}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" /> Reject (DITOLAK)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto bg-white rounded-lg">
                    <table className="w-full border-collapse">
                      <tbody>
                        <tr>
                          <td className={`${EXCEL_CELL.label} w-44`}>Status Permohonan</td>
                          <td className={EXCEL_CELL.value}>
                            <div className={`${EXCEL_CELL.readValue} font-bold`}>
                              {getApprovalResultLabel(selectedDev.status)}
                            </div>
                          </td>
                          <td className={`${EXCEL_CELL.label} w-44`}>MOQ</td>
                          <td className={EXCEL_CELL.value}>
                            <div className={EXCEL_CELL.readValue}>{mergedApprovalMoq || '-'}</div>
                          </td>
                        </tr>
                        <tr>
                          <td className={EXCEL_CELL.label}>Disetujui Oleh</td>
                          <td className={EXCEL_CELL.value}>
                            <div className={EXCEL_CELL.readValue}>
                              {selectedDev.approvedBy || '-'}
                            </div>
                          </td>
                          <td className={EXCEL_CELL.label}>Alasan / Catatan</td>
                          <td className={EXCEL_CELL.value}>
                            <div className={EXCEL_CELL.readValue}>
                              {decodedApproval.text || '-'}
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <table className="w-full border-collapse mt-2">
                      <thead>
                        <tr>
                          <th className={`${EXCEL_CELL.label} text-center`}>Approval Marketing</th>
                          <th className={`${EXCEL_CELL.label} text-center`}>Approval QC</th>
                          <th className={`${EXCEL_CELL.label} text-center`}>
                            Approval Cost Control
                          </th>
                          <th className={`${EXCEL_CELL.label} text-center`}>
                            Approval Product Development
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className={EXCEL_CELL.value}>
                            <div className={`${EXCEL_CELL.readValue} text-center`}>
                              {mergedSignApprovalMarketing || '-'}
                            </div>
                          </td>
                          <td className={EXCEL_CELL.value}>
                            <div className={`${EXCEL_CELL.readValue} text-center`}>
                              {mergedSignApprovalQc || '-'}
                            </div>
                          </td>
                          <td className={EXCEL_CELL.value}>
                            <div className={`${EXCEL_CELL.readValue} text-center`}>
                              {mergedSignApprovalCostControl || '-'}
                            </div>
                          </td>
                          <td className={EXCEL_CELL.value}>
                            <div className={`${EXCEL_CELL.readValue} text-center`}>
                              {mergedSignApprovalPd || '-'}
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <tbody>
                    <tr>
                      <td className={`${EXCEL_CELL.label} w-44`}>MOQ (Opsional / R&amp;D)</td>
                      <td className={EXCEL_CELL.value} colSpan={3}>
                        {renderTextCell('approvalMoq', 'Contoh: 500 roll / 1000 pcs')}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <table className="w-full border-collapse mt-2">
                  <thead>
                    <tr>
                      <th className={`${EXCEL_CELL.label} text-center`}>Approval Marketing</th>
                      <th className={`${EXCEL_CELL.label} text-center`}>Approval QC</th>
                      <th className={`${EXCEL_CELL.label} text-center`}>Approval Cost Control</th>
                      <th className={`${EXCEL_CELL.label} text-center`}>
                        Approval Product Development
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={EXCEL_CELL.value}>
                        {renderTextCell('signApprovalMarketing', 'Nama...', 'text', 'text-center')}
                      </td>
                      <td className={EXCEL_CELL.value}>
                        {renderTextCell('signApprovalQc', 'Nama...', 'text', 'text-center')}
                      </td>
                      <td className={EXCEL_CELL.value}>
                        {renderTextCell(
                          'signApprovalCostControl',
                          'Nama...',
                          'text',
                          'text-center'
                        )}
                      </td>
                      <td className={EXCEL_CELL.value}>
                        {renderTextCell('signApprovalPd', 'Nama...', 'text', 'text-center')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ExcelWorksheetShell>

        <ConfirmActionModal
          open={Boolean(voidTarget)}
          title="Batalkan Proyek Pengembangan Produk?"
          message={`Anda yakin ingin membatalkan proyek ${voidTarget?.projectCode || ''}?`}
          confirmLabel="Ya, Batalkan"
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
              placeholder="Cari Control No. / Produk / Customer..."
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
            <option value="DRAFT">DRAFT</option>
            <option value="TRIAL">TRIAL</option>
            <option value="SPEC_REVIEW">SPEC_REVIEW</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('pd-sheet-product-developments', excelColumns, list)}
            exportDisabled={list.length === 0}
          />
          {canWriteDev && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> <span>+ Tambah PD Sheet (4.2.1)</span>
            </button>
          )}
        </div>
      </div>

      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar PD Sheet — Permohonan Pengembangan Produk & R&D (4.2.1 / 4.2.2)"
          columns={excelColumns}
          rows={list}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada PD Sheet / proyek pengembangan produk."
          onRowClick={openDetail}
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'PD Sheet',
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
                  <th className="px-4 py-3 border-r border-slate-200">Control No.</th>
                  <th className="px-4 py-3 border-r border-slate-200">Kategori &amp; Nama Produk</th>
                  <th className="px-4 py-3 border-r border-slate-200">Ukuran / Spec</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">Target Harga</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-right">Est. Qty/Bln</th>
                  <th className="px-4 py-3 border-r border-slate-200">Customer &amp; Pemohon</th>
                  <th className="px-4 py-3 border-r border-slate-200">Versi &amp; Dok. Spec</th>
                  <th className="px-4 py-3 border-r border-slate-200 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat PD Sheet /
                      Proyek Pengembangan Produk...
                    </td>
                  </tr>
                ) : list.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Belum ada proyek pengembangan produk.
                    </td>
                  </tr>
                ) : (
                  list.map((d) => {
                    const isExp = expandedId === d.id;
                    const specHref = resolveProductionFileUrl(d.specDocumentUrl);
                    const specDecoded = decodeFormMeta<PdSheetMeta>(d.specNotes);
                    const appDecoded = decodeFormMeta<ApprovalMeta>(d.approvalNotes);
                    const rowMoq = appDecoded.meta.approvalMoq || specDecoded.meta.approvalMoq;
                    return (
                      <React.Fragment key={d.id}>
                        <tr className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 border-r border-slate-100 font-mono font-bold whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                const next = isExp ? null : d.id;
                                setExpandedId(next);
                                if (next) initApprovalDraftFrom(d);
                              }}
                              className="inline-flex items-center gap-1 hover:text-blue-700 cursor-pointer"
                            >
                              {isExp ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                              <span>{d.projectCode}</span>
                            </button>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-semibold text-slate-800">{d.productName}</div>
                            <div className="text-xs text-slate-400">
                              {specDecoded.meta.productType
                                ? `${specDecoded.meta.productType} • ${d.category}`
                                : d.category}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            {d.sizeSpec || '-'}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono">
                            <div>{formatIDR(d.targetPrice)}</div>
                            {specDecoded.meta.ppnMode && specDecoded.meta.ppnMode !== 'Blank' && (
                              <div className="text-[11px] text-slate-400">
                                {specDecoded.meta.ppnMode}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-right font-mono">
                            {d.monthlyQtyEstimate.toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100">
                            <div className="font-medium">{d.customerName || '-'}</div>
                            <div className="text-xs text-slate-400">
                              {specDecoded.meta.signMadeByMarketing || d.requestedByName || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 whitespace-nowrap">
                            <span className="font-mono font-bold text-slate-700">
                              {d.specVersion}
                            </span>
                            {specHref && (
                              <a
                                href={specHref}
                                target="_blank"
                                rel="noreferrer"
                                className="ml-2 inline-flex items-center gap-0.5 text-blue-600 hover:underline text-xs"
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> Spec
                              </a>
                            )}
                          </td>
                          <td className="px-4 py-3 border-r border-slate-100 text-center">
                            {renderBadge(d.status)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 whitespace-nowrap">
                              {canApproveRnd && d.status !== 'APPROVED' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedId(d.id);
                                    initApprovalDraftFrom(d);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                                >
                                  Approval R&amp;D
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openDetail(d)}
                                title="Buka Lembar Kerja PD Sheet"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  printProductionHtmlReport(
                                    `/production/product-developments/${d.id}/print-approval`
                                  ).catch((e) =>
                                    toast.error(e?.message || 'Gagal mencetak Approval Sheet')
                                  )
                                }
                                title="Cetak Approval Sheet"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              {canWriteDev && (
                                <button
                                  type="button"
                                  onClick={() => openEdit(d)}
                                  title="Edit PD Sheet"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canWriteDev && (
                                <button
                                  type="button"
                                  onClick={() => setVoidTarget(d)}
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
                          <tr className="bg-purple-50/70 border-b border-purple-200">
                            <td colSpan={9} className="p-4 space-y-2.5 text-sm">
                              <div className="text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                                <span>
                                  <strong>Purpose:</strong> {getPurposeSummary(specDecoded.meta)}
                                </span>
                                <span>
                                  <strong>MOQ:</strong> {rowMoq || '-'}
                                </span>
                                <span>
                                  <strong>Catatan Spec:</strong> {specDecoded.text || '-'}
                                </span>
                                <span>
                                  <strong>Catatan Trial:</strong> {d.trialNotes || '-'}
                                </span>
                              </div>
                              {canApproveRnd && d.status !== 'APPROVED' ? (
                                <div className="bg-white rounded-xl border border-purple-200 p-3.5 flex flex-wrap items-end gap-2.5">
                                  <span className="font-bold text-purple-800 w-full text-xs">
                                    4.2.2 Approval Sampel Akhir (Khusus R&amp;D)
                                  </span>
                                  <label className="space-y-0.5">
                                    <span className="text-xs font-semibold">Versi Spec Final</span>
                                    <input
                                      type="text"
                                      value={approvalDraft.specVersion}
                                      onChange={(e) =>
                                        setApprovalDraft({
                                          ...approvalDraft,
                                          specVersion: e.target.value,
                                        })
                                      }
                                      className="w-28 px-2.5 py-1.5 rounded border border-slate-300 font-mono text-sm"
                                    />
                                  </label>
                                  <label className="space-y-0.5">
                                    <span className="text-xs font-semibold">MOQ</span>
                                    <input
                                      type="text"
                                      placeholder="MOQ..."
                                      value={approvalDraft.approvalMoq}
                                      onChange={(e) =>
                                        setApprovalDraft({
                                          ...approvalDraft,
                                          approvalMoq: e.target.value,
                                        })
                                      }
                                      className="w-28 px-2.5 py-1.5 rounded border border-slate-300 text-sm"
                                    />
                                  </label>
                                  <label className="inline-flex items-center gap-1 px-3 py-2 rounded border border-slate-300 bg-slate-50 text-xs font-semibold cursor-pointer">
                                    {uploading ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Upload className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {approvalDraft.specDocumentUrl
                                        ? 'Ganti Dok. Spec'
                                        : 'Upload Dok. Spec'}
                                    </span>
                                    <input
                                      type="file"
                                      className="hidden"
                                      accept=".pdf,image/*,.doc,.docx"
                                      onChange={(e) =>
                                        e.target.files?.[0] &&
                                        handleUploadSpec(e.target.files[0], 'approval')
                                      }
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Alasan / catatan approval R&D..."
                                    value={approvalDraft.notes}
                                    onChange={(e) =>
                                      setApprovalDraft({ ...approvalDraft, notes: e.target.value })
                                    }
                                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded border border-slate-300 text-sm"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      approveMut.mutate({ id: d.id, action: 'APPROVE' })
                                    }
                                    disabled={approveMut.isPending}
                                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve Sampel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      approveMut.mutate({ id: d.id, action: 'REJECT' })
                                    }
                                    disabled={approveMut.isPending}
                                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" /> Reject
                                  </button>
                                </div>
                              ) : (
                                <div className="text-slate-600">
                                  <strong>Status:</strong> {getApprovalResultLabel(d.status)} •{' '}
                                  <strong>Disetujui Oleh:</strong> {d.approvedBy || '-'} •{' '}
                                  <strong>Alasan / Catatan Approval:</strong>{' '}
                                  {appDecoded.text || '-'}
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
        title="Batalkan Proyek Pengembangan Produk?"
        message={`Anda yakin ingin membatalkan proyek ${voidTarget?.projectCode || ''}?`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => voidTarget && deleteMut.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
