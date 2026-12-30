import React, { useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Eye,
  Pencil,
  Trash2,
  Save,
  Loader2,
  Upload,
  ExternalLink,
  FileText,
  CheckCircle2,
  XCircle,
  ClipboardCheck,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductDevelopmentsApi,
  createProductDevelopmentApi,
  updateProductDevelopmentApi,
  approveProductDevelopmentApi,
  deleteProductDevelopmentApi,
  printProductDevelopmentApi,
  getRndTaxonomyApi,
  uploadRndDocumentApi,
  resolveRndFileUrl,
  extractRndErrorMessage,
  ProductDevelopmentRecord,
  ProductDevelopmentPayload,
  ProductDevStatus,
  PdSheetData,
} from '../../services/rndService';
import { listSalesDropdownCustomersApi } from '../../services/salesService';
import { useRBAC } from '../../hooks/useRBAC';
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

const PURPOSE_OPTIONS = [
  { code: 'NEW_PRODUCT', label: 'New Product (Not available product number)' },
  { code: 'CHANGE_EXISTING_PRODUCT', label: 'Change Existing Product' },
  { code: 'CHANGE_EXISTING_SUPPLIER', label: 'Change Existing Supplier' },
  { code: 'CUSTOMER_NEW_ORDER', label: 'Customer New Order' },
  { code: 'CUSTOMER_REPEAT_ORDER', label: 'Customer Repeat Order' },
] as const;

const MARKET_OPTIONS = [
  { code: 'PROJECT', label: 'Project' },
  { code: 'PART', label: 'Part' },
  { code: 'SUPPORT_CONTINUES', label: 'Support & Continues' },
] as const;

const PPN_MODES = ['Excluded PPN 10%', 'Included PPN 10%', 'Blank'] as const;

const devStatusBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'APPROVED') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (s === 'SAMPLE_SUBMITTED') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (s === 'TRIAL') return 'bg-amber-100 text-amber-800 border-amber-200';
  if (s === 'REJECTED' || s === 'CANCELLED') return 'bg-rose-100 text-rose-800 border-rose-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

const devStatusLabel = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'DRAFT') return 'Draft Pengajuan';
  if (s === 'TRIAL') return 'Trial / Pengembangan';
  if (s === 'SAMPLE_SUBMITTED') return 'Sampel Diajukan';
  if (s === 'APPROVED') return 'Disetujui (Approved)';
  if (s === 'REJECTED') return 'Ditolak (Rejected)';
  if (s === 'CANCELLED') return 'Dibatalkan';
  return s || '-';
};

interface PdFormState {
  // Top-level fields
  requestDate: string;
  customerId: string;
  customerName: string;
  category: string;
  productName: string;
  sizeSpec: string;
  targetPrice: string;
  monthlyQtyEstimate: string;
  specVersion: string;
  specDocumentUrl: string;
  specNotes: string;
  trialNotes: string;
  status: ProductDevStatus;
  // Section 1: Customer / Supplier Data
  address: string;
  phone: string;
  fax: string;
  website: string;
  email: string;
  businessLine: string;
  mobilePhone: string;
  contactPerson: string;
  existingSupplier: string;
  resources: string;
  csCompetitor: string;
  // Section 2: Purpose
  purposeItems: string[];
  purposeRemark: string;
  // Section 3: Market Data
  marketItems: string[];
  marketRemark: string;
  // Section 4: Specification Product (Existing)
  isTape: boolean;
  isDieCut: boolean;
  productNo: string;
  brand: string;
  historyPrice: string;
  lastOrderDate: string;
  ppnMode: string;
  specCompetitor: string;
  partName: string;
  partRawMaterial: string;
  endProduct: string;
  existingRemark: string;
  // Section 5: Product Specification (Customer / Supplier Data)
  color: string;
  backingMaterial: string;
  adhesiveMaterial: string;
  thickness: string;
  width: string;
  length: string;
  adhesion: string;
  tensileStrength: string;
  elongation: string;
  temperature: string;
  flameRetardant: 'YES' | 'NO' | '';
  humidity: string;
  otherProp: string;
  // Section 6: Application & Function
  application: string;
  funcDesc: string;
  appNotes: string;
  // Section 7: Original Samples
  sampleProdAvailable: 'Available' | 'Unavailable' | '';
  sampleProdSize: string;
  sampleProdQty: string;
  sampleProdRemark: string;
  samplePartAvailable: 'Available' | 'Unavailable' | '';
  samplePartSize: string;
  samplePartQty: string;
  samplePartRemark: string;
  // Section 8: Signatures
  madeBy: string;
  proposedBy: string;
  receivedByPd: string;
  receivedByRnd: string;
}

const emptyPdForm = (): PdFormState => ({
  requestDate: todayStr(),
  customerId: '',
  customerName: '',
  category: 'Tape',
  productName: '',
  sizeSpec: '',
  targetPrice: '',
  monthlyQtyEstimate: '',
  specVersion: 'v1.0',
  specDocumentUrl: '',
  specNotes: '',
  trialNotes: '',
  status: 'DRAFT',
  address: '',
  phone: '',
  fax: '',
  website: '',
  email: '',
  businessLine: '',
  mobilePhone: '',
  contactPerson: '',
  existingSupplier: '',
  resources: '',
  csCompetitor: '',
  purposeItems: ['NEW_PRODUCT'],
  purposeRemark: '',
  marketItems: ['PROJECT'],
  marketRemark: '',
  isTape: true,
  isDieCut: false,
  productNo: '',
  brand: '',
  historyPrice: '',
  lastOrderDate: '',
  ppnMode: 'Excluded PPN 10%',
  specCompetitor: '',
  partName: '',
  partRawMaterial: '',
  endProduct: '',
  existingRemark: '',
  color: '',
  backingMaterial: '',
  adhesiveMaterial: '',
  thickness: '',
  width: '',
  length: '',
  adhesion: '',
  tensileStrength: '',
  elongation: '',
  temperature: '',
  flameRetardant: '',
  humidity: '',
  otherProp: '',
  application: 'Permanent (End user)',
  funcDesc: '',
  appNotes: '',
  sampleProdAvailable: 'Unavailable',
  sampleProdSize: '',
  sampleProdQty: '',
  sampleProdRemark: '',
  samplePartAvailable: 'Unavailable',
  samplePartSize: '',
  samplePartQty: '',
  samplePartRemark: '',
  madeBy: '',
  proposedBy: '',
  receivedByPd: '',
  receivedByRnd: '',
});

function formFromRecord(r: ProductDevelopmentRecord): PdFormState {
  const pd = r.pdSheetData || {};
  const cs = pd.customerSupplierData || {};
  const purp = pd.purpose || {};
  const mkt = pd.marketData || {};
  const ex = pd.existingProductSpec || {};
  const mp = pd.materialProperties || {};
  const af = pd.applicationFunction || {};
  const sp = pd.originalSampleProduct || {};
  const spt = pd.originalSamplePart || {};
  const sig = pd.signatures || {};

  // Recover checkbox items if only `type` string exists
  const purposeItems = Array.isArray(purp.items) && purp.items.length > 0
    ? purp.items
    : PURPOSE_OPTIONS.filter((o) => (purp.type || '').toLowerCase().includes(o.label.split(' ')[0].toLowerCase())).map((o) => o.code);

  const marketItems = Array.isArray(mkt.items) && mkt.items.length > 0
    ? mkt.items
    : MARKET_OPTIONS.filter((o) => (mkt.type || '').toLowerCase().includes(o.label.toLowerCase())).map((o) => o.code);

  return {
    requestDate: r.requestDate || todayStr(),
    customerId: r.customerId || '',
    customerName: r.customerName || '',
    category: r.category || 'Tape',
    productName: r.productName || '',
    sizeSpec: r.sizeSpec || '',
    targetPrice: r.targetPrice ? String(r.targetPrice) : '',
    monthlyQtyEstimate: r.monthlyQtyEstimate ? String(r.monthlyQtyEstimate) : '',
    specVersion: r.specVersion || 'v1.0',
    specDocumentUrl: r.specDocumentUrl || '',
    specNotes: r.specNotes || '',
    trialNotes: r.trialNotes || '',
    status: (r.status as ProductDevStatus) || 'DRAFT',
    address: cs.address || '',
    phone: cs.phone || '',
    fax: cs.fax || '',
    website: cs.website || '',
    email: cs.email || '',
    businessLine: cs.businessLine || '',
    mobilePhone: cs.mobilePhone || '',
    contactPerson: cs.contactPerson || '',
    existingSupplier: cs.existingSupplier || '',
    resources: cs.resources || '',
    csCompetitor: cs.competitor || '',
    purposeItems,
    purposeRemark: purp.remark || '',
    marketItems,
    marketRemark: mkt.remark || '',
    isTape: ex.isTape !== undefined ? Boolean(ex.isTape) : (ex.productForm || '').toLowerCase().includes('tape'),
    isDieCut: ex.isDieCut !== undefined ? Boolean(ex.isDieCut) : (ex.productForm || '').toLowerCase().includes('die cut'),
    productNo: ex.productNo || '',
    brand: ex.brand || '',
    historyPrice: ex.historyPrice || '',
    lastOrderDate: ex.lastOrderDate || '',
    ppnMode: ex.ppnMode || 'Excluded PPN 10%',
    specCompetitor: ex.competitor || '',
    partName: ex.partName || '',
    partRawMaterial: ex.partRawMaterial || '',
    endProduct: ex.endProduct || '',
    existingRemark: ex.remark || '',
    color: mp.color || '',
    backingMaterial: mp.backingMaterial || '',
    adhesiveMaterial: mp.adhesiveMaterial || '',
    thickness: mp.thickness || '',
    width: mp.width || '',
    length: mp.length || '',
    adhesion: mp.adhesion || '',
    tensileStrength: mp.tensileStrength || '',
    elongation: mp.elongation || '',
    temperature: mp.temperature || '',
    flameRetardant: (mp.flameRetardant as 'YES' | 'NO' | '') || '',
    humidity: mp.humidity || '',
    otherProp: mp.other || '',
    application: af.application || 'Permanent (End user)',
    funcDesc: af.function || '',
    appNotes: af.notes || '',
    sampleProdAvailable: (sp.available as 'Available' | 'Unavailable' | '') || 'Unavailable',
    sampleProdSize: sp.size || '',
    sampleProdQty: sp.qty || '',
    sampleProdRemark: sp.remark || '',
    samplePartAvailable: (spt.available as 'Available' | 'Unavailable' | '') || 'Unavailable',
    samplePartSize: spt.size || '',
    samplePartQty: spt.qty || '',
    samplePartRemark: spt.remark || '',
    madeBy: sig.madeBy || r.requestedByName || '',
    proposedBy: sig.proposedBy || '',
    receivedByPd: sig.receivedByPd || '',
    receivedByRnd: sig.receivedByRnd || '',
  };
}

function buildPayload(form: PdFormState, existingApproval?: PdSheetData['approvalDetails']): ProductDevelopmentPayload {
  const purposeLabels = PURPOSE_OPTIONS.filter((o) => form.purposeItems.includes(o.code)).map((o) => o.label);
  const marketLabels = MARKET_OPTIONS.filter((o) => form.marketItems.includes(o.code)).map((o) => o.label);
  const productFormParts: string[] = [];
  if (form.isTape) productFormParts.push('Tape');
  if (form.isDieCut) productFormParts.push('Die Cut');
  const productForm = productFormParts.join(' & ') || form.category || 'Tape';

  const autoSize =
    form.sizeSpec.trim() ||
    [form.width, form.length, form.thickness].filter(Boolean).join(' × ');

  const pdSheetData: PdSheetData = {
    customerSupplierData: {
      address: form.address.trim() || undefined,
      phone: form.phone.trim() || undefined,
      fax: form.fax.trim() || undefined,
      website: form.website.trim() || undefined,
      email: form.email.trim() || undefined,
      businessLine: form.businessLine.trim() || undefined,
      mobilePhone: form.mobilePhone.trim() || undefined,
      contactPerson: form.contactPerson.trim() || undefined,
      existingSupplier: form.existingSupplier.trim() || undefined,
      resources: form.resources.trim() || undefined,
      competitor: form.csCompetitor.trim() || undefined,
    },
    purpose: {
      items: form.purposeItems,
      type: purposeLabels.join(', ') || undefined,
      remark: form.purposeRemark.trim() || undefined,
    },
    marketData: {
      items: form.marketItems,
      type: marketLabels.join(', ') || undefined,
      remark: form.marketRemark.trim() || undefined,
    },
    existingProductSpec: {
      productForm,
      isTape: form.isTape,
      isDieCut: form.isDieCut,
      productNo: form.productNo.trim() || undefined,
      brand: form.brand.trim() || undefined,
      historyPrice: form.historyPrice.trim() || undefined,
      lastOrderDate: form.lastOrderDate || undefined,
      ppnMode: form.ppnMode || undefined,
      competitor: form.specCompetitor.trim() || undefined,
      partName: form.partName.trim() || undefined,
      partRawMaterial: form.partRawMaterial.trim() || undefined,
      endProduct: form.endProduct.trim() || undefined,
      remark: form.existingRemark.trim() || undefined,
    },
    materialProperties: {
      color: form.color.trim() || undefined,
      backingMaterial: form.backingMaterial.trim() || undefined,
      adhesiveMaterial: form.adhesiveMaterial.trim() || undefined,
      thickness: form.thickness.trim() || undefined,
      width: form.width.trim() || undefined,
      length: form.length.trim() || undefined,
      adhesion: form.adhesion.trim() || undefined,
      tensileStrength: form.tensileStrength.trim() || undefined,
      elongation: form.elongation.trim() || undefined,
      temperature: form.temperature.trim() || undefined,
      flameRetardant: form.flameRetardant || undefined,
      humidity: form.humidity.trim() || undefined,
      other: form.otherProp.trim() || undefined,
    },
    applicationFunction: {
      application: form.application.trim() || undefined,
      function: form.funcDesc.trim() || undefined,
      notes: form.appNotes.trim() || undefined,
    },
    originalSampleProduct: {
      available: form.sampleProdAvailable || undefined,
      size: form.sampleProdSize.trim() || undefined,
      qty: form.sampleProdQty.trim() || undefined,
      remark: form.sampleProdRemark.trim() || undefined,
    },
    originalSamplePart: {
      available: form.samplePartAvailable || undefined,
      size: form.samplePartSize.trim() || undefined,
      qty: form.samplePartQty.trim() || undefined,
      remark: form.samplePartRemark.trim() || undefined,
    },
    signatures: {
      madeBy: form.madeBy.trim() || undefined,
      proposedBy: form.proposedBy.trim() || undefined,
      receivedByPd: form.receivedByPd.trim() || undefined,
      receivedByRnd: form.receivedByRnd.trim() || undefined,
    },
    ...(existingApproval ? { approvalDetails: existingApproval } : {}),
  };

  return {
    category: form.category.trim() || productForm || 'Tape',
    productName: form.productName.trim(),
    sizeSpec: autoSize || null,
    targetPrice: form.targetPrice ? Number(form.targetPrice) : 0,
    monthlyQtyEstimate: form.monthlyQtyEstimate ? Number(form.monthlyQtyEstimate) : 0,
    customerId: form.customerId || null,
    customerName: form.customerName.trim() || null,
    specDocumentUrl: form.specDocumentUrl.trim() || null,
    specVersion: form.specVersion.trim() || 'v1.0',
    specNotes: form.specNotes.trim() || null,
    trialNotes: form.trialNotes.trim() || null,
    requestDate: form.requestDate || todayStr(),
    pdSheetData,
  };
}

export const ProductDevelopmentTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const divUpper = (userDivision || '').toUpperCase();
  const canCreateEdit = isSuperAdmin || isExecutive || divUpper === 'RND' || divUpper === 'SALES';
  const canApproveRnd = isSuperAdmin || isExecutive || divUpper === 'RND';

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewStyle, setViewStyle] = useState<TableViewStyle>('preview');

  // Create / Edit / View Modal (Sheet R2 — RM-PD-101)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [selectedDev, setSelectedDev] = useState<ProductDevelopmentRecord | null>(null);
  const [form, setForm] = useState<PdFormState>(emptyPdForm());
  const [uploadingAttach, setUploadingAttach] = useState(false);

  // Approval Modal (Sheet 2 — Status Permohonan Product Hal. 2)
  const [approveTarget, setApproveTarget] = useState<ProductDevelopmentRecord | null>(null);
  const [approveAction, setApproveAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [apprMoq, setApprMoq] = useState('');
  const [apprMatSpec, setApprMatSpec] = useState('');
  const [apprDrawingRef, setApprDrawingRef] = useState('');
  const [apprSampleStatus, setApprSampleStatus] = useState('');
  const [apprSpecVersion, setApprSpecVersion] = useState('v1.0');
  const [apprSpecDocUrl, setApprSpecDocUrl] = useState('');
  const [apprNotes, setApprNotes] = useState('');
  const [uploadingDrawing, setUploadingDrawing] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<ProductDevelopmentRecord | null>(null);

  const { data: listResp, isLoading } = useQuery({
    queryKey: ['rndProductDevelopments', page, search, statusFilter],
    queryFn: () =>
      listProductDevelopmentsApi({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
      }),
    placeholderData: (prev) => prev,
  });

  const { data: taxonomy } = useQuery({
    queryKey: ['rndTaxonomyAll'],
    queryFn: () => getRndTaxonomyApi(),
    staleTime: 300_000,
    retry: false,
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomersForPd'],
    queryFn: listSalesDropdownCustomersApi,
    staleTime: 300_000,
    retry: false,
  });

  const rows = listResp?.data || [];
  const meta = listResp?.meta || { page: 1, totalPages: 1, totalItems: 0 };

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['rndProductDevelopments'] });
    queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: ProductDevelopmentPayload) => createProductDevelopmentApi(payload),
    onSuccess: (created) => {
      toast.success(`PD Sheet ${created.projectCode} berhasil dibuat.`);
      invalidateAll();
      setModalOpen(false);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal membuat PD Sheet')),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<ProductDevelopmentPayload> }) =>
      updateProductDevelopmentApi(id, payload),
    onSuccess: (updated) => {
      toast.success(`PD Sheet ${updated.projectCode} berhasil diperbarui.`);
      invalidateAll();
      setModalOpen(false);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal memperbarui PD Sheet')),
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof approveProductDevelopmentApi>[1] }) =>
      approveProductDevelopmentApi(id, payload),
    onSuccess: (updated) => {
      toast.success(
        updated.status === 'APPROVED'
          ? `Permohonan ${updated.projectCode} DISETUJUI (Approved R&D).`
          : `Permohonan ${updated.projectCode} DITOLAK.`
      );
      invalidateAll();
      setApproveTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal memproses approval R&D')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProductDevelopmentApi(id),
    onSuccess: () => {
      toast.success('Proyek pengembangan produk berhasil dibatalkan (Soft Delete).');
      invalidateAll();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menghapus proyek')),
  });

  const openCreate = () => {
    setSelectedDev(null);
    setForm(emptyPdForm());
    setModalMode('create');
    setModalOpen(true);
  };

  const openEdit = (r: ProductDevelopmentRecord) => {
    setSelectedDev(r);
    setForm(formFromRecord(r));
    setModalMode('edit');
    setModalOpen(true);
  };

  const openView = (r: ProductDevelopmentRecord) => {
    setSelectedDev(r);
    setForm(formFromRecord(r));
    setModalMode('view');
    setModalOpen(true);
  };

  const openApproveModal = (r: ProductDevelopmentRecord) => {
    const appr = r.pdSheetData?.approvalDetails || {};
    setApproveTarget(r);
    setApproveAction('APPROVE');
    setApprMoq(appr.moq || '');
    setApprMatSpec(appr.materialSpecSummary || r.specNotes || '');
    setApprDrawingRef(appr.drawingRef || '');
    setApprSampleStatus(appr.sampleStatus || 'OK / Sesuai Spesifikasi');
    setApprSpecVersion(r.specVersion || 'v1.0');
    setApprSpecDocUrl(r.specDocumentUrl || '');
    setApprNotes(r.approvalNotes || '');
  };

  const handleSelectCustomer = (custId: string) => {
    if (!custId) {
      setForm((prev) => ({ ...prev, customerId: '' }));
      return;
    }
    const found = customers.find((c) => c.id === custId);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      customerId: found.id,
      customerName: found.name,
      address: found.address || prev.address,
      phone: found.contactPhone || prev.phone,
      fax: found.fax || prev.fax,
      email: found.contactEmail || prev.email,
      contactPerson: found.contactPersonName || prev.contactPerson,
    }));
  };

  const togglePurpose = (code: string) => {
    setForm((prev) => ({
      ...prev,
      purposeItems: prev.purposeItems.includes(code)
        ? prev.purposeItems.filter((x) => x !== code)
        : [...prev.purposeItems, code],
    }));
  };

  const toggleMarket = (code: string) => {
    setForm((prev) => ({
      ...prev,
      marketItems: prev.marketItems.includes(code)
        ? prev.marketItems.filter((x) => x !== code)
        : [...prev.marketItems, code],
    }));
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAttach(true);
    try {
      const res = await uploadRndDocumentApi('pd_attachment', file);
      setForm((prev) => ({ ...prev, specDocumentUrl: res.fileUrl }));
      toast.success(`Lampiran "${res.fileName}" berhasil diunggah.`);
    } catch (err) {
      toast.error(extractRndErrorMessage(err, 'Gagal mengunggah lampiran'));
    } finally {
      setUploadingAttach(false);
      e.target.value = '';
    }
  };

  const handleUploadDrawing = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDrawing(true);
    try {
      const res = await uploadRndDocumentApi('spec_drawing', file);
      setApprSpecDocUrl(res.fileUrl);
      if (!apprDrawingRef.trim()) setApprDrawingRef(res.fileName);
      toast.success(`Dokumen Drawing/Spec "${res.fileName}" berhasil diunggah.`);
    } catch (err) {
      toast.error(extractRndErrorMessage(err, 'Gagal mengunggah drawing'));
    } finally {
      setUploadingDrawing(false);
      e.target.value = '';
    }
  };

  const handleSubmitForm = () => {
    if (!form.productName.trim() || form.productName.trim().length < 2) {
      toast.error('Product Name wajib diisi (minimal 2 karakter).');
      return;
    }
    if (!form.category.trim() || form.category.trim().length < 2) {
      toast.error('Category Produk wajib diisi (minimal 2 karakter).');
      return;
    }
    const payload = buildPayload(form, selectedDev?.pdSheetData?.approvalDetails);
    if (modalMode === 'create') {
      createMutation.mutate(payload);
    } else if (modalMode === 'edit' && selectedDev) {
      updateMutation.mutate({
        id: selectedDev.id,
        payload: { ...payload, status: form.status },
      });
    }
  };

  const handleSubmitApproval = () => {
    if (!approveTarget) return;
    if (approveAction === 'REJECT' && !apprNotes.trim()) {
      toast.error('Harap isi alasan penolakan pada kolom Alasan.');
      return;
    }
    approveMutation.mutate({
      id: approveTarget.id,
      payload: {
        action: approveAction,
        specVersion: apprSpecVersion.trim() || 'v1.0',
        specDocumentUrl: apprSpecDocUrl.trim() || undefined,
        moq: approveAction === 'APPROVE' ? apprMoq.trim() || undefined : undefined,
        materialSpecSummary: approveAction === 'APPROVE' ? apprMatSpec.trim() || undefined : undefined,
        drawingRef: approveAction === 'APPROVE' ? apprDrawingRef.trim() || undefined : undefined,
        sampleStatus: approveAction === 'APPROVE' ? apprSampleStatus.trim() || undefined : undefined,
        notes: apprNotes.trim() || undefined,
      },
    });
  };

  const handlePrint = async (r: ProductDevelopmentRecord) => {
    try {
      await printProductDevelopmentApi(r.id);
    } catch (err) {
      toast.error(extractRndErrorMessage(err, 'Gagal mencetak RM-PD-101'));
    }
  };

  const excelColumns: ExcelColumn<ProductDevelopmentRecord>[] = [
    { key: 'projectCode', header: 'Control No.', mono: true, getValue: (r) => r.projectCode },
    { key: 'requestDate', header: 'Request Date', getValue: (r) => r.requestDate || '-' },
    { key: 'customerName', header: 'Customer', getValue: (r) => r.customerName || '-' },
    { key: 'productName', header: 'Product Name', getValue: (r) => r.productName },
    { key: 'productNo', header: 'Product No.', getValue: (r) => r.pdSheetData?.existingProductSpec?.productNo || '-' },
    { key: 'category', header: 'Category', getValue: (r) => r.category },
    { key: 'form', header: 'Tape / Die Cut', getValue: (r) => r.pdSheetData?.existingProductSpec?.productForm || '-' },
    { key: 'sizeSpec', header: 'Size Spec', getValue: (r) => r.sizeSpec || '-' },
    { key: 'targetPrice', header: 'Target Price', align: 'right', getValue: (r) => r.targetPrice, render: (r) => formatIDR(r.targetPrice) },
    { key: 'monthlyQty', header: 'Qty / Bulan', align: 'right', getValue: (r) => r.monthlyQtyEstimate, render: (r) => r.monthlyQtyEstimate.toLocaleString('id-ID') },
    { key: 'purpose', header: 'Purpose', getValue: (r) => r.pdSheetData?.purpose?.type || '-' },
    { key: 'partName', header: 'Used Part', getValue: (r) => r.pdSheetData?.existingProductSpec?.partName || '-' },
    { key: 'specVersion', header: 'Spec Ver.', mono: true, getValue: (r) => r.specVersion },
    { key: 'moq', header: 'MOQ (Appr.)', getValue: (r) => r.pdSheetData?.approvalDetails?.moq || '-' },
    { key: 'status', header: 'Status', getValue: (r) => devStatusLabel(r.status) },
    { key: 'approvedBy', header: 'Approved By', getValue: (r) => r.approvedBy || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'center',
      getValue: () => '',
      render: (r) => (
        <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openView(r)}
            title="Lihat Detail RM-PD-101"
            className="p-1 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canCreateEdit && (
            <button
              type="button"
              onClick={() => openEdit(r)}
              title="Edit PD Sheet"
              className="p-1 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canApproveRnd && (
            <button
              type="button"
              onClick={() => openApproveModal(r)}
              title="Approval Sampel R&D (Hal. 2)"
              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handlePrint(r)}
            title="Cetak RM-PD-101"
            className="p-1 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canCreateEdit && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              title="Hapus"
              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const handleExportCsv = () => {
    exportExcelCsv(
      'Pengembangan_Produk_RM-PD-101',
      excelColumns.filter((c) => c.key !== 'actions'),
      rows
    );
  };

  const isReadOnly = modalMode === 'view';
  const productCategories = taxonomy?.groups?.PRODUCT_CATEGORY || [];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari Control No., Product Name, Category..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draft Pengajuan</option>
            <option value="TRIAL">Trial / Pengembangan</option>
            <option value="SAMPLE_SUBMITTED">Sampel Diajukan</option>
            <option value="APPROVED">Disetujui (Approved)</option>
            <option value="REJECTED">Ditolak (Rejected)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={viewStyle}
            onChange={setViewStyle}
            onExport={handleExportCsv}
            exportDisabled={rows.length === 0}
          />
          {canCreateEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-teal-600 text-white hover:bg-teal-700 shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              Buat PD Sheet (RM-PD-101)
            </button>
          )}
        </div>
      </div>

      {/* Info Banner */}
      <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-xs text-teal-900 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>RM-PD-101 (Form Permohonan Produk Baru):</strong> Kolaborasi <strong>4.2.1 Marketing</strong> (pengajuan PD Sheet) &amp;{' '}
          <strong>4.2.2 R&amp;D</strong> (trial, update dokumen spec, dan Approval Sampel Akhir Hal. 2).
        </span>
        <span className="text-[11px] font-semibold text-teal-700">
          Total Proyek: {meta.totalItems}
        </span>
      </div>

      {/* Table Content */}
      {isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat proyek pengembangan produk...
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-xs">
          Belum ada permohonan pengembangan produk (`RM-PD-101`). Klik <strong>Buat PD Sheet (RM-PD-101)</strong> untuk memulai.
        </div>
      ) : viewStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Proyek Pengembangan Produk (RM-PD-101)"
          columns={excelColumns}
          rows={rows}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          onRowClick={(r) => openView(r)}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 text-left font-bold">Control No. &amp; Tanggal</th>
                  <th className="px-3 py-2.5 text-left font-bold">Customer &amp; Purpose</th>
                  <th className="px-3 py-2.5 text-left font-bold">Produk &amp; Kategori</th>
                  <th className="px-3 py-2.5 text-left font-bold">Target Harga &amp; Qty/Bln</th>
                  <th className="px-3 py-2.5 text-left font-bold">Spec &amp; Approval</th>
                  <th className="px-3 py-2.5 text-center font-bold">Status</th>
                  <th className="px-3 py-2.5 text-center font-bold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const ex = r.pdSheetData?.existingProductSpec;
                  const appr = r.pdSheetData?.approvalDetails;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-mono font-bold text-teal-800">{r.projectCode}</div>
                        <div className="text-[11px] text-slate-500">{r.requestDate || '-'}</div>
                        {r.requestedByName && (
                          <div className="text-[10px] text-slate-400 mt-0.5">Oleh: {r.requestedByName}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-semibold text-slate-800">{r.customerName || '-'}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">
                          {r.pdSheetData?.purpose?.type || '-'}
                        </div>
                        {r.pdSheetData?.marketData?.type && (
                          <div className="text-[10px] text-slate-400">Market: {r.pdSheetData.marketData.type}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-bold text-slate-900">{r.productName}</div>
                        <div className="text-[11px] text-slate-600">
                          {r.category}
                          {ex?.productForm ? ` • ${ex.productForm}` : ''}
                          {ex?.productNo ? ` • No: ${ex.productNo}` : ''}
                        </div>
                        {r.sizeSpec && <div className="text-[10px] text-slate-500">Size: {r.sizeSpec}</div>}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-semibold text-slate-800">{formatIDR(r.targetPrice)}</div>
                        <div className="text-[11px] text-slate-500">
                          Est. {r.monthlyQtyEstimate.toLocaleString('id-ID')} / bln
                        </div>
                        {ex?.ppnMode && <div className="text-[10px] text-slate-400">{ex.ppnMode}</div>}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {r.specVersion}
                          </span>
                          {r.specDocumentUrl && (
                            <a
                              href={resolveRndFileUrl(r.specDocumentUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-teal-700 hover:underline"
                            >
                              <FileText className="w-3 h-3" /> File
                            </a>
                          )}
                        </div>
                        {appr?.moq && (
                          <div className="text-[10px] text-emerald-700 mt-0.5">MOQ: {appr.moq}</div>
                        )}
                        {r.approvedBy && (
                          <div className="text-[10px] text-slate-500 mt-0.5">R&amp;D: {r.approvedBy}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center align-top">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[10px] font-bold rounded-full border ${devStatusBadge(
                            r.status
                          )}`}
                        >
                          {devStatusLabel(r.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openView(r)}
                            title="Lihat Detail RM-PD-101"
                            className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-lg"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canCreateEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              title="Edit PD Sheet / Update Trial"
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canApproveRnd && (
                            <button
                              type="button"
                              onClick={() => openApproveModal(r)}
                              title="Approval Sampel Akhir R&D (RM-PD-101 Hal. 2)"
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePrint(r)}
                            title="Cetak RM-PD-101"
                            className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canCreateEdit && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Hapus"
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
          <span>
            Halaman {meta.page} dari {meta.totalPages} ({meta.totalItems} proyek)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 1: RM-PD-101 SHEET R2 (PRODUCT DEVELOPMENT SHEET)             */}
      {/* =================================================================== */}
      <PaperFormModal
        open={modalOpen}
        toolbarTitle={
          modalMode === 'create'
            ? 'Form Permohonan Produk Baru — RM-PD-101 (Rev. 2)'
            : modalMode === 'edit'
            ? `Edit PD Sheet — ${selectedDev?.projectCode || ''}`
            : `Detail PD Sheet — ${selectedDev?.projectCode || ''}`
        }
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-5xl"
        onPrint={selectedDev ? () => handlePrint(selectedDev) : undefined}
      >
        <PaperFormHeader
          title="PRODUCT DEVELOPMENT SHEET"
          subtitle="PERMOHONAN PENGEMBANGAN PRODUK — FORM RM-PD-101 (REV. 2)"
        />

        {/* Control Number & Request Date Bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4 p-3 bg-slate-50 border border-slate-300 rounded">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Control Number</label>
            <input
              type="text"
              readOnly
              value={selectedDev?.projectCode || '(Auto-Generate: PD-YYYYMMDD-...)'}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-100 border border-slate-300 rounded text-slate-700"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Request Date *</label>
            <input
              type="date"
              disabled={isReadOnly}
              value={form.requestDate}
              onChange={(e) => setForm({ ...form, requestDate: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Versi Dokumen Spec</label>
            <input
              type="text"
              disabled={isReadOnly}
              value={form.specVersion}
              onChange={(e) => setForm({ ...form, specVersion: e.target.value })}
              placeholder="v1.0"
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Status Progres</label>
            {modalMode === 'edit' ? (
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ProductDevStatus })}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
              >
                <option value="DRAFT">DRAFT (Pengajuan Baru)</option>
                <option value="TRIAL">TRIAL (Uji &amp; Pengembangan R&amp;D)</option>
                <option value="SAMPLE_SUBMITTED">SAMPLE_SUBMITTED (Sampel Diajukan)</option>
                <option value="APPROVED">APPROVED (Disetujui)</option>
                <option value="REJECTED">REJECTED (Ditolak)</option>
              </select>
            ) : (
              <input
                type="text"
                readOnly
                value={devStatusLabel(selectedDev?.status || 'DRAFT')}
                className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-100 border border-slate-300 rounded text-slate-700"
              />
            )}
          </div>
        </div>

        {/* SECTION 1: CUSTOMER / SUPPLIER DATA */}
        <div className="border border-slate-800 mb-4">
          <div className="bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold tracking-wide uppercase">
            1. CUSTOMER / SUPPLIER DATA
          </div>
          <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-2">
              {!isReadOnly && customers.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    Pilih dari Master Customer (Opsional — Auto-Fill)
                  </label>
                  <select
                    value={form.customerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-teal-300 bg-teal-50/40 rounded"
                  >
                    <option value="">-- Ketik Manual atau Pilih Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code ? `[${c.code}] ` : ''}{c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Customer</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  placeholder="Nama PT / Customer"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Address</label>
                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Alamat lengkap customer"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Phone</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Fax.</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.fax}
                    onChange={(e) => setForm({ ...form, fax: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Website</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.website}
                    onChange={(e) => setForm({ ...form, website: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Email</label>
                  <input
                    type="email"
                    disabled={isReadOnly}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Business Line</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.businessLine}
                  onChange={(e) => setForm({ ...form, businessLine: e.target.value })}
                  placeholder="Bidang usaha (mis. Automotive, Electronics, Packaging)"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Contact Person</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.contactPerson}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Mobile Phone</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.mobilePhone}
                    onChange={(e) => setForm({ ...form, mobilePhone: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Existing Supplier</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.existingSupplier}
                  onChange={(e) => setForm({ ...form, existingSupplier: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Resources</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.resources}
                    onChange={(e) => setForm({ ...form, resources: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Competitor</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.csCompetitor}
                    onChange={(e) => setForm({ ...form, csCompetitor: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 2 & 3: PURPOSE + MARKET DATA */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="border border-slate-800">
            <div className="bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold uppercase">
              2. PURPOSE
            </div>
            <div className="p-3 space-y-2 text-xs">
              <div className="space-y-1.5">
                {PURPOSE_OPTIONS.map((opt) => (
                  <label key={opt.code} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={form.purposeItems.includes(opt.code)}
                      onChange={() => togglePurpose(opt.code)}
                      className="rounded border-slate-400 text-teal-600 focus:ring-teal-500"
                    />
                    <span className="text-slate-800">{opt.label}</span>
                  </label>
                ))}
              </div>
              <div className="pt-1">
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Remark (Required)</label>
                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={form.purposeRemark}
                  onChange={(e) => setForm({ ...form, purposeRemark: e.target.value })}
                  placeholder="Alasan / keterangan tujuan pengembangan..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="border border-slate-800">
            <div className="bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold uppercase">
              3. MARKET DATA
            </div>
            <div className="p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                {MARKET_OPTIONS.map((opt) => (
                  <label key={opt.code} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={form.marketItems.includes(opt.code)}
                      onChange={() => toggleMarket(opt.code)}
                      className="rounded border-slate-400 text-teal-600 focus:ring-teal-500"
                    />
                    <span className="font-semibold text-slate-800">{opt.label}</span>
                  </label>
                ))}
              </div>
              <div className="pt-2">
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">
                  Remark (life time, MOQ, etc)
                </label>
                <textarea
                  rows={4}
                  disabled={isReadOnly}
                  value={form.marketRemark}
                  onChange={(e) => setForm({ ...form, marketRemark: e.target.value })}
                  placeholder="Estimasi masa pakai (life time), MOQ pasar, potensi proyek..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 4: SPECIFICATION PRODUCT (EXISTING) */}
        <div className="border border-slate-800 mb-4">
          <div className="bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold uppercase flex flex-wrap items-center justify-between gap-2">
            <span>4. SPECIFICATION PRODUCT (EXISTING)</span>
            <div className="flex items-center gap-4 text-[11px] font-semibold">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={form.isTape}
                  onChange={(e) => setForm({ ...form, isTape: e.target.checked })}
                  className="rounded text-teal-400"
                />
                Tape
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={form.isDieCut}
                  onChange={(e) => setForm({ ...form, isDieCut: e.target.checked })}
                  className="rounded text-teal-400"
                />
                Die Cut
              </label>
            </div>
          </div>
          <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {/* Left: Product Description */}
            <div className="space-y-2 border-r border-slate-200 pr-0 md:pr-3">
              <div className="text-[10px] font-extrabold uppercase text-teal-800 bg-teal-50 px-2 py-1 rounded">
                PRODUCT DESCRIPTION
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Category Produk *</label>
                <input
                  type="text"
                  list="pd-product-categories"
                  disabled={isReadOnly}
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Pilih / ketik kategori produk"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
                <datalist id="pd-product-categories">
                  <option value="Tape" />
                  <option value="Die Cut" />
                  {productCategories.map((c) => (
                    <option key={c.id} value={`${c.code} ${c.name}`} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Product Name *</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.productName}
                  onChange={(e) => setForm({ ...form, productName: e.target.value })}
                  placeholder="Nama produk yang diajukan"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Product No.</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.productNo}
                    onChange={(e) => setForm({ ...form, productNo: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Brand</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">History Price</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.historyPrice}
                    onChange={(e) => setForm({ ...form, historyPrice: e.target.value })}
                    placeholder="Harga lama / ref"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Last Order Date</label>
                  <input
                    type="date"
                    disabled={isReadOnly}
                    value={form.lastOrderDate}
                    onChange={(e) => setForm({ ...form, lastOrderDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Target Price (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    disabled={isReadOnly}
                    value={form.targetPrice}
                    onChange={(e) => setForm({ ...form, targetPrice: e.target.value })}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Qty / Month</label>
                  <input
                    type="number"
                    min="0"
                    disabled={isReadOnly}
                    value={form.monthlyQtyEstimate}
                    onChange={(e) => setForm({ ...form, monthlyQtyEstimate: e.target.value })}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">PPN Mode (Target Price)</label>
                <div className="flex flex-wrap gap-2">
                  {PPN_MODES.map((m) => (
                    <label key={m} className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                      <input
                        type="radio"
                        name="ppnMode"
                        disabled={isReadOnly}
                        checked={form.ppnMode === m}
                        onChange={() => setForm({ ...form, ppnMode: m })}
                      />
                      <span>{m}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Competitor</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.specCompetitor}
                  onChange={(e) => setForm({ ...form, specCompetitor: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Middle: Used Part */}
            <div className="space-y-2 border-r border-slate-200 pr-0 md:pr-3">
              <div className="text-[10px] font-extrabold uppercase text-teal-800 bg-teal-50 px-2 py-1 rounded">
                USED PART
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Part Name</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.partName}
                  onChange={(e) => setForm({ ...form, partName: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Part Raw Material</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.partRawMaterial}
                  onChange={(e) => setForm({ ...form, partRawMaterial: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">End Product</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.endProduct}
                  onChange={(e) => setForm({ ...form, endProduct: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Size Spec Ringkas</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.sizeSpec}
                  onChange={(e) => setForm({ ...form, sizeSpec: e.target.value })}
                  placeholder="cth: 12mm x 50m x 100mic (otomatis jika kosong)"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Right: Remark */}
            <div className="space-y-2">
              <div className="text-[10px] font-extrabold uppercase text-teal-800 bg-teal-50 px-2 py-1 rounded">
                REMARK
              </div>
              <textarea
                rows={7}
                disabled={isReadOnly}
                value={form.existingRemark}
                onChange={(e) => setForm({ ...form, existingRemark: e.target.value })}
                placeholder="Catatan tambahan terkait produk eksisting / part..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
              />
            </div>
          </div>
        </div>

        {/* SECTION 5: PRODUCT SPECIFICATION (CUSTOMER / SUPPLIER DATA) */}
        <div className="border border-slate-800 mb-4">
          <div className="bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold uppercase">
            5. PRODUCT SPECIFICATION (CUSTOMER / SUPPLIER DATA)
          </div>
          <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-2">
              {[
                { key: 'color', label: 'Color', ph: 'cth: Transparent / Black / White' },
                { key: 'backingMaterial', label: 'Backing Material', ph: 'cth: PET / Tissue / Foam' },
                { key: 'adhesiveMaterial', label: 'Adhesive Material', ph: 'cth: Acrylic / Silicone / Rubber' },
                { key: 'thickness', label: 'Thickness', ph: 'cth: 0.12 mm / 120 mic' },
                { key: 'width', label: 'Width', ph: 'cth: 12 mm / 1000 mm' },
                { key: 'length', label: 'Length', ph: 'cth: 50 m / 33 m' },
                { key: 'adhesion', label: 'Adhesion', ph: 'cth: ≥ 12 N/25mm' },
              ].map((f) => (
                <div key={f.key} className="grid grid-cols-3 items-center gap-2">
                  <label className="text-[11px] font-bold text-slate-700">{f.label}</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={(form as any)[f.key]}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    placeholder={f.ph}
                    className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {[
                { key: 'tensileStrength', label: 'Tensile Strength', ph: 'cth: ≥ 40 N/cm' },
                { key: 'elongation', label: 'Elongation', ph: 'cth: 60 %' },
                { key: 'temperature', label: 'Temperature', ph: 'cth: -20°C ~ 120°C' },
              ].map((f) => (
                <div key={f.key} className="grid grid-cols-3 items-center gap-2">
                  <label className="text-[11px] font-bold text-slate-700">{f.label}</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={(form as any)[f.key]}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    placeholder={f.ph}
                    className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              ))}
              <div className="grid grid-cols-3 items-center gap-2">
                <label className="text-[11px] font-bold text-slate-700">Flame Retardant</label>
                <div className="col-span-2 flex items-center gap-4">
                  {(['YES', 'NO'] as const).map((val) => (
                    <label key={val} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="flameRetardant"
                        disabled={isReadOnly}
                        checked={form.flameRetardant === val}
                        onChange={() => setForm({ ...form, flameRetardant: val })}
                      />
                      <span className="font-semibold">{val}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 items-center gap-2">
                <label className="text-[11px] font-bold text-slate-700">Humidity (%)</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.humidity}
                  onChange={(e) => setForm({ ...form, humidity: e.target.value })}
                  placeholder="cth: 50% ± 10%"
                  className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-3 items-center gap-2">
                <label className="text-[11px] font-bold text-slate-700">Other</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.otherProp}
                  onChange={(e) => setForm({ ...form, otherProp: e.target.value })}
                  placeholder="RoHS / REACH / UL / dll."
                  className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 6: APPLICATION, FUNCTION & ATTACHMENT */}
        <div className="border border-slate-800 mb-4">
          <div className="bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold uppercase">
            6. APPLICATION, FUNCTION &amp; ATTACHMENT (DRAWING / TDS / SPEC)
          </div>
          <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">Application :</label>
                <div className="flex flex-wrap gap-3">
                  {['Permanent (End user)', 'Temporary (Production process)'].map((opt) => (
                    <label key={opt} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="applicationType"
                        disabled={isReadOnly}
                        checked={form.application === opt}
                        onChange={() => setForm({ ...form, application: opt })}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Function :</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.funcDesc}
                  onChange={(e) => setForm({ ...form, funcDesc: e.target.value })}
                  placeholder="Fungsi penempelan / proteksi / insulasi..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Catatan Spesifikasi / Aplikasi</label>
                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={form.specNotes}
                  onChange={(e) => setForm({ ...form, specNotes: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Catatan Trial R&amp;D</label>
                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={form.trialNotes}
                  onChange={(e) => setForm({ ...form, trialNotes: e.target.value })}
                  placeholder="Log progres trial, uji lab, atau revisi spesifikasi..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">Attachment (Drawing / Spec / Foto)</label>
                <div className="flex items-center gap-2">
                  {!isReadOnly && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 cursor-pointer">
                      {uploadingAttach ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      Upload Lampiran
                      <input type="file" className="hidden" onChange={handleUploadAttachment} disabled={uploadingAttach} />
                    </label>
                  )}
                  {form.specDocumentUrl ? (
                    <a
                      href={resolveRndFileUrl(form.specDocumentUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline truncate max-w-[260px]"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      Lihat Dokumen Lampiran
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-400">Belum ada file terlampir</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 7: ORIGINAL SAMPLE PRODUCT & ORIGINAL SAMPLE PART */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 text-xs">
          <div className="border border-slate-800">
            <div className="bg-slate-100 border-b border-slate-800 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
              Original Sample Product
            </div>
            <div className="p-3 space-y-2">
              <div className="flex items-center gap-4">
                {(['Available', 'Unavailable'] as const).map((v) => (
                  <label key={v} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="sampleProdAvail"
                      disabled={isReadOnly}
                      checked={form.sampleProdAvailable === v}
                      onChange={() => setForm({ ...form, sampleProdAvailable: v })}
                    />
                    <span className="font-semibold">{v}</span>
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Size</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.sampleProdSize}
                    onChange={(e) => setForm({ ...form, sampleProdSize: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Qty</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.sampleProdQty}
                    onChange={(e) => setForm({ ...form, sampleProdQty: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Remark</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.sampleProdRemark}
                  onChange={(e) => setForm({ ...form, sampleProdRemark: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="border border-slate-800">
            <div className="bg-slate-100 border-b border-slate-800 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
              Original Sample Part
            </div>
            <div className="p-3 space-y-2">
              <div className="flex items-center gap-4">
                {(['Available', 'Unavailable'] as const).map((v) => (
                  <label key={v} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="samplePartAvail"
                      disabled={isReadOnly}
                      checked={form.samplePartAvailable === v}
                      onChange={() => setForm({ ...form, samplePartAvailable: v })}
                    />
                    <span className="font-semibold">{v}</span>
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Size</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.samplePartSize}
                    onChange={(e) => setForm({ ...form, samplePartSize: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Qty</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={form.samplePartQty}
                    onChange={(e) => setForm({ ...form, samplePartQty: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Remark</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={form.samplePartRemark}
                  onChange={(e) => setForm({ ...form, samplePartRemark: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 8: 4-COLUMN SIGNATURE BLOCK (1:1 SHEET R2) */}
        <div className="grid grid-cols-2 md:grid-cols-4 border border-slate-800 divide-x divide-slate-800 text-center text-xs mb-4">
          {[
            { key: 'madeBy', top: 'Made by,', role: 'Marketing' },
            { key: 'proposedBy', top: 'Proposed by,', role: 'Marketing Manager' },
            { key: 'receivedByPd', top: 'Received by,', role: 'Product Development' },
            { key: 'receivedByRnd', top: 'Received by,', role: 'R&D Department' },
          ].map((sig) => (
            <div key={sig.key} className="p-2.5 flex flex-col justify-between min-h-[96px]">
              <div className="text-[10px] font-semibold text-slate-600">{sig.top}</div>
              <input
                type="text"
                disabled={isReadOnly}
                value={(form as any)[sig.key]}
                onChange={(e) => setForm({ ...form, [sig.key]: e.target.value })}
                placeholder="Nama PIC..."
                className="w-full text-center text-xs font-semibold border-b border-dashed border-slate-400 bg-transparent py-1 focus:outline-none disabled:text-slate-700"
              />
              <div className="text-[10px] font-bold text-slate-800 mt-1">{sig.role}</div>
            </div>
          ))}
        </div>

        {/* Read-Only Approval Summary if already decided */}
        {selectedDev && (selectedDev.status === 'APPROVED' || selectedDev.status === 'REJECTED') && (
          <div
            className={`border rounded-lg p-3 text-xs mb-3 ${
              selectedDev.status === 'APPROVED'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div className="font-bold uppercase mb-1.5">
              STATUS PERMOHONAN PRODUCT (HAL. 2) — {selectedDev.status === 'APPROVED' ? 'DISETUJUI' : 'DITOLAK'}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div><strong>Diputuskan Oleh:</strong> {selectedDev.approvedBy || '-'}</div>
              <div><strong>Versi Spec Final:</strong> {selectedDev.specVersion}</div>
              {selectedDev.pdSheetData?.approvalDetails?.moq && (
                <div><strong>MOQ:</strong> {selectedDev.pdSheetData.approvalDetails.moq}</div>
              )}
              {selectedDev.pdSheetData?.approvalDetails?.drawingRef && (
                <div><strong>Drawing:</strong> {selectedDev.pdSheetData.approvalDetails.drawingRef}</div>
              )}
              {selectedDev.pdSheetData?.approvalDetails?.sampleStatus && (
                <div><strong>Sample:</strong> {selectedDev.pdSheetData.approvalDetails.sampleStatus}</div>
              )}
              {selectedDev.pdSheetData?.approvalDetails?.materialSpecSummary && (
                <div className="md:col-span-2">
                  <strong>Spek Material:</strong> {selectedDev.pdSheetData.approvalDetails.materialSpecSummary}
                </div>
              )}
              {selectedDev.approvalNotes && (
                <div className="md:col-span-2">
                  <strong>{selectedDev.status === 'APPROVED' ? 'Keterangan:' : 'Alasan Penolakan:'}</strong>{' '}
                  {selectedDev.approvalNotes}
                </div>
              )}
            </div>
          </div>
        )}

        <PaperFormFooter formCode="RM-PD-101 Rev.2" />

        {/* Action Bar Inside Sheet */}
        <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            {selectedDev
              ? `Control No: ${selectedDev.projectCode} • Status: ${devStatusLabel(selectedDev.status)}`
              : 'Control Number diterbitkan otomatis saat simpan'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              {isReadOnly ? 'Tutup' : 'Batal'}
            </button>
            {isReadOnly && canApproveRnd && selectedDev && (
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  openApproveModal(selectedDev);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <ClipboardCheck className="w-4 h-4" />
                Approval Sampel R&amp;D (Hal. 2)
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                disabled={createMutation.isPending || updateMutation.isPending}
                onClick={handleSubmitForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {createMutation.isPending || updateMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {modalMode === 'create' ? 'Simpan PD Sheet (RM-PD-101)' : 'Simpan Perubahan'}
              </button>
            )}
          </div>
        </div>
      </PaperFormModal>

      {/* =================================================================== */}
      {/* MODAL 2: RM-PD-101 HAL. 2 (STATUS PERMOHONAN PRODUCT — APPROVAL R&D)*/}
      {/* =================================================================== */}
      <PaperFormModal
        open={Boolean(approveTarget)}
        toolbarTitle={`Status Permohonan Product (Hal. 2) — ${approveTarget?.projectCode || ''}`}
        onClose={() => setApproveTarget(null)}
        maxWidthClass="max-w-3xl"
      >
        <PaperFormHeader
          title="STATUS PERMOHONAN PRODUCT"
          subtitle="RENCANA PRODUK BARU (HAL. 2) — APPROVAL SAMPEL AKHIR R&D (4.2.2)"
        />

        {approveTarget && (
          <div className="space-y-4 text-xs">
            {/* Header Info Matching Sheet 2 */}
            <div className="grid grid-cols-2 gap-2 p-3 border border-slate-800 bg-slate-50">
              <div><span className="font-bold">Customer:</span> {approveTarget.customerName || '-'}</div>
              <div><span className="font-bold">Control No.:</span> {approveTarget.projectCode}</div>
              <div><span className="font-bold">Part Name / Product:</span> {approveTarget.pdSheetData?.existingProductSpec?.partName || approveTarget.productName}</div>
              <div><span className="font-bold">Part Number:</span> {approveTarget.pdSheetData?.existingProductSpec?.productNo || '-'}</div>
              <div className="col-span-2"><span className="font-bold">Size:</span> {approveTarget.sizeSpec || '-'}</div>
            </div>

            {/* Decision Selector */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setApproveAction('APPROVE')}
                className={`p-3 rounded-lg border-2 text-left transition-all ${
                  approveAction === 'APPROVE'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  DISETUJUI (APPROVE)
                </div>
                <div className="text-[11px] mt-0.5 opacity-80">
                  Isi MOQ, Spek Material, Drawing, Sample &amp; Keterangan.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setApproveAction('REJECT')}
                className={`p-3 rounded-lg border-2 text-left transition-all ${
                  approveAction === 'REJECT'
                    ? 'border-rose-600 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <XCircle className="w-4 h-4 text-rose-600" />
                  DITOLAK (REJECT)
                </div>
                <div className="text-[11px] mt-0.5 opacity-80">
                  Catat alasan penolakan produk baru.
                </div>
              </button>
            </div>

            {approveAction === 'APPROVE' ? (
              <div className="border border-slate-800 p-3 space-y-2.5">
                <div className="text-[11px] font-bold uppercase text-emerald-800 border-b border-slate-200 pb-1">
                  DETAIL PERSETUJUAN (DISETUJUI)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-0.5">MOQ</label>
                    <input
                      type="text"
                      value={apprMoq}
                      onChange={(e) => setApprMoq(e.target.value)}
                      placeholder="cth: 500 Roll / 1.000 Pcs"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Versi Dokumen Spec Final</label>
                    <input
                      type="text"
                      value={apprSpecVersion}
                      onChange={(e) => setApprSpecVersion(e.target.value)}
                      placeholder="v1.0"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Spek Material</label>
                  <textarea
                    rows={2}
                    value={apprMatSpec}
                    onChange={(e) => setApprMatSpec(e.target.value)}
                    placeholder="Ringkasan spesifikasi material yang disetujui R&D..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Drawing (No. / Ref)</label>
                    <input
                      type="text"
                      value={apprDrawingRef}
                      onChange={(e) => setApprDrawingRef(e.target.value)}
                      placeholder="cth: DWG-STM-2026-001"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Sample</label>
                    <input
                      type="text"
                      value={apprSampleStatus}
                      onChange={(e) => setApprSampleStatus(e.target.value)}
                      placeholder="cth: OK / Lolos Uji Lab"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">Upload File Drawing / Spec Final</label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 cursor-pointer">
                      {uploadingDrawing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      Upload Drawing / Spec
                      <input type="file" className="hidden" onChange={handleUploadDrawing} disabled={uploadingDrawing} />
                    </label>
                    {apprSpecDocUrl && (
                      <a
                        href={resolveRndFileUrl(apprSpecDocUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> File Terlampir
                      </a>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Keterangan</label>
                  <textarea
                    rows={2}
                    value={apprNotes}
                    onChange={(e) => setApprNotes(e.target.value)}
                    placeholder="Keterangan tambahan persetujuan..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>
            ) : (
              <div className="border border-rose-400 bg-rose-50/40 p-3 space-y-2">
                <div className="text-[11px] font-bold uppercase text-rose-800">
                  ALASAN PENOLAKAN (DITOLAK) *
                </div>
                <textarea
                  rows={4}
                  value={apprNotes}
                  onChange={(e) => setApprNotes(e.target.value)}
                  placeholder="Jelaskan alasan teknis/komersial mengapa permohonan produk baru ditolak..."
                  className="w-full px-2.5 py-1.5 border border-rose-300 rounded bg-white"
                />
              </div>
            )}

            {/* 4-Column Approval Signature Block Matching Sheet 2 */}
            <div className="grid grid-cols-4 border border-slate-800 divide-x divide-slate-800 text-center text-[11px]">
              {['Marketing', 'QC', 'Cost Control', 'Product Development'].map((dept) => (
                <div key={dept} className="p-2 min-h-[68px] flex flex-col justify-between">
                  <div className="text-[10px] text-slate-500">Mengetahui / Persetujuan</div>
                  <div className="font-bold text-slate-800">{dept}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <PaperFormFooter formCode="RM-PD-101 Hal. 2" />

        {/* Action Bar Inside Approval Sheet */}
        <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setApproveTarget(null)}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={approveMutation.isPending}
            onClick={handleSubmitApproval}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg text-white disabled:opacity-50 ${
              approveAction === 'APPROVE'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {approveMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : approveAction === 'APPROVE' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <XCircle className="w-4 h-4" />
            )}
            {approveAction === 'APPROVE' ? 'Simpan — DISETUJUI (4.2.2)' : 'Simpan — DITOLAK (4.2.2)'}
          </button>
        </div>
      </PaperFormModal>

      {/* Delete Confirmation */}
      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        title="Batalkan Proyek Pengembangan Produk?"
        message={`Proyek ${deleteTarget?.projectCode} (${deleteTarget?.productName}) akan ditandai dibatalkan (Soft Delete).`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
};
