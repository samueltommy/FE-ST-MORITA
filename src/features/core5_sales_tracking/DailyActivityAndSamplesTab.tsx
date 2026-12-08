import React, { useState, useMemo } from 'react';
import {
  Plus,
  Printer,
  Pencil,
  Trash2,
  Save,
  X,
  ClipboardList,
  FlaskConical,
  FileText,
  Trophy,
  Loader2,
  Search,
  Upload,
  ExternalLink,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Target,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listDailyActivitiesApi,
  getDailyActivitiesSummaryApi,
  createDailyActivityApi,
  updateDailyActivityApi,
  deleteDailyActivityApi,
  printDailyActivitiesReportApi,
  printSingleDailyActivityApi,
  listSampleRequestsApi,
  listPdsRequestsApi,
  createPdsRequestApi,
  getSampleWinLoseReportApi,
  createSampleRequestApi,
  updateSampleRequestApi,
  approveSampleRequestApi,
  updateSampleOutcomeApi,
  deleteSampleRequestApi,
  uploadSalesDocumentApi,
  resolveSalesFileUrl,
  listSalesDropdownEmployeesApi,
  listSalesDropdownCustomersApi,
  listSalesDropdownItemsApi,
  listSalesApproversApi,
  listSampleUnitChoicesApi,
  extractSalesErrorMessage,
  AttendanceStatus,
  SalesDailyActivityPayload,
  SalesDailyActivityRecord,
  SampleRequestPayload,
  SampleRequestRecord,
  SampleRequestType,
  SampleOutcome,
} from '../../services/salesService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../core1_hrd/PaperFormSheet';
import { useRBAC } from '../../hooks/useRBAC';
import { useAuthStore } from '../../store/useAuthStore';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';
import { SalesTargetTabulationView } from './SalesTargetTabulationView';

const todayStr = () => new Date().toISOString().split('T')[0];

const ATTENDANCE_OPTIONS: AttendanceStatus[] = ['HADIR', 'DINAS_LUAR', 'IZIN', 'SAKIT', 'CUTI', 'ALPHA'];

const emptySdaDraft = (): SalesDailyActivityPayload => ({
  employeeId: '',
  activityDate: todayStr(),
  attendanceStatus: 'HADIR',
  targetSalesAmount: 0,
  actualSalesAmount: 0,
  visitingCount: 0,
  callingCount: 0,
  quotationCount: 0,
  newCompanyCount: 0,
  customerId: '',
  activityType: 'CLIENT_VISIT',
  notes: '',
});

const emptySampleDraft = (reqType: SampleRequestType = 'SAMPLE', defaultRequester = ''): SampleRequestPayload => ({
  requestType: reqType,
  salesPersonId: '',
  requesterName: defaultRequester,
  approverId: '',
  approverName: '',
  customerId: '',
  customerName: '',
  contactPerson: '',
  contactPhone: '',
  itemId: '',
  itemCode: '',
  partNo: '',
  productName: '',
  specificationNotes: '',
  qtyRequested: 1,
  unit: reqType === 'PDS' ? 'Dokumen' : 'AU',
  widthMm: null,
  lengthM: null,
  requestDate: todayStr(),
  neededDate: todayStr(),
  purpose: '',
  estimatedPotentialValue: 0,
  pdsDocumentUrl: '',
  notes: '',
});

export const DailyActivityAndSamplesTab: React.FC<{
  initialSection?: 'sda' | 'sales_target' | 'samples' | 'pds';
}> = ({ initialSection = 'sda' }) => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canMutateSda = isSuperAdmin || isExecutive || userDivision === 'SALES';
  const canMutateSample = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'RND';
  const canApproveSample =
    isSuperAdmin || isExecutive || (isAdminBidang && (userDivision === 'SALES' || userDivision === 'RND'));

  const [section, setSection] = useState<'sda' | 'sales_target' | 'samples' | 'pds'>(initialSection);
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  // SDA Filters & Form
  const [sdaPage, setSdaPage] = useState(1);
  const [sdaEmpFilter, setSdaEmpFilter] = useState('ALL');
  const [sdaDateFrom, setSdaDateFrom] = useState('');
  const [sdaDateTo, setSdaDateTo] = useState('');
  const [sdaAttendanceFilter, setSdaAttendanceFilter] = useState('ALL');
  const [sdaFormOpen, setSdaFormOpen] = useState(false);
  const [editingSdaId, setEditingSdaId] = useState<string | null>(null);
  const [editingSdaNum, setEditingSdaNum] = useState<string>('AUTO-SDA');
  const [sdaDraft, setSdaDraft] = useState<SalesDailyActivityPayload>(emptySdaDraft);
  const [deleteSdaTarget, setDeleteSdaTarget] = useState<SalesDailyActivityRecord | null>(null);

  // Sample / PDS Filters & Form
  const [smpPage, setSmpPage] = useState(1);
  const [smpSearch, setSmpSearch] = useState('');
  const [smpApprovalFilter, setSmpApprovalFilter] = useState('ALL');
  const [smpOutcomeFilter, setSmpOutcomeFilter] = useState('ALL');
  const [smpFormOpen, setSmpFormOpen] = useState(false);
  const [editingSmpId, setEditingSmpId] = useState<string | null>(null);
  const [editingSmpNum, setEditingSmpNum] = useState<string>('AUTO-SMP');
  const [smpDraft, setSmpDraft] = useState<SampleRequestPayload>(() =>
    emptySampleDraft('SAMPLE', authUser?.name || '')
  );
  const [uploadingPds, setUploadingPds] = useState(false);
  const [deleteSmpTarget, setDeleteSmpTarget] = useState<SampleRequestRecord | null>(null);

  // Searchable Lookup Modal for '?' buttons in Permintaan Sample (Customer / Kode Barang / Disetujui Oleh)
  const [lookupKind, setLookupKind] = useState<'customer' | 'item' | 'approver' | null>(null);
  const [lookupQuery, setLookupQuery] = useState('');

  // Approval Modal (supports attaching pdsDocumentUrl when approving PDS!)
  const [approvalTarget, setApprovalTarget] = useState<{
    record: SampleRequestRecord;
    action: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [approvalPdsUrl, setApprovalPdsUrl] = useState('');
  const [uploadingApprovalPds, setUploadingApprovalPds] = useState(false);

  // Outcome Modal
  const [outcomeTarget, setOutcomeTarget] = useState<SampleRequestRecord | null>(null);
  const [outcomeValue, setOutcomeValue] = useState<SampleOutcome>('WIN');
  const [outcomeDeliveryStatus, setOutcomeDeliveryStatus] = useState('DELIVERED');
  const [outcomeNotes, setOutcomeNotes] = useState('');

  const { data: sdaRes, isLoading: sdaLoading } = useQuery({
    queryKey: ['salesDailyActivities', sdaPage, sdaEmpFilter, sdaDateFrom, sdaDateTo, sdaAttendanceFilter],
    queryFn: () =>
      listDailyActivitiesApi({
        page: sdaPage,
        limit: 20,
        employeeId: sdaEmpFilter,
        dateFrom: sdaDateFrom || undefined,
        dateTo: sdaDateTo || undefined,
        attendanceStatus: sdaAttendanceFilter,
      }),
    enabled: section === 'sda',
  });
  const sdaRows = sdaRes?.data || [];
  const sdaTotalPages = sdaRes?.meta?.totalPages || sdaRes?.meta?.total_pages || 1;
  const sdaTotalItems = sdaRes?.meta?.totalItems ?? sdaRes?.meta?.total;

  const { data: sdaSummary } = useQuery({
    queryKey: ['salesDailyActivitiesSummary', sdaEmpFilter, sdaDateFrom, sdaDateTo],
    queryFn: () =>
      getDailyActivitiesSummaryApi({
        employeeId: sdaEmpFilter,
        dateFrom: sdaDateFrom || undefined,
        dateTo: sdaDateTo || undefined,
      }),
    enabled: section === 'sda',
  });

  const { data: smpRes, isLoading: smpLoading } = useQuery({
    queryKey: ['salesSampleRequests', section, smpPage, smpSearch, smpApprovalFilter, smpOutcomeFilter],
    queryFn: () =>
      section === 'pds'
        ? listPdsRequestsApi({
            page: smpPage,
            limit: 20,
            search: smpSearch || undefined,
            approvalStatus: smpApprovalFilter,
          })
        : listSampleRequestsApi({
            page: smpPage,
            limit: 20,
            search: smpSearch || undefined,
            requestType: 'SAMPLE',
            approvalStatus: smpApprovalFilter,
            sampleOutcome: smpOutcomeFilter,
          }),
    enabled: section === 'samples' || section === 'pds',
  });
  const samples = smpRes?.data || [];
  const smpTotalPages = smpRes?.meta?.totalPages || smpRes?.meta?.total_pages || 1;
  const smpTotalItems = smpRes?.meta?.totalItems ?? smpRes?.meta?.total;

  const { data: smpReport } = useQuery({
    queryKey: ['salesSampleWinLoseReport'],
    queryFn: () => getSampleWinLoseReportApi({}),
    enabled: section === 'samples',
  });

  const { data: salesEmployees = [] } = useQuery({
    queryKey: ['salesDropdownEmployees'],
    queryFn: listSalesDropdownEmployeesApi,
  });
  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomers'],
    queryFn: () => listSalesDropdownCustomersApi(),
  });
  const { data: items = [] } = useQuery({
    queryKey: ['salesDropdownItems'],
    queryFn: () => listSalesDropdownItemsApi(),
  });
  const { data: approvers = [] } = useQuery({
    queryKey: ['salesApproversLookup'],
    queryFn: () => listSalesApproversApi(),
  });
  const { data: sampleUnits = [] } = useQuery({
    queryKey: ['sampleUnitChoices'],
    queryFn: listSampleUnitChoicesApi,
    staleTime: 5 * 60_000,
  });

  const invalidateSda = () => {
    queryClient.invalidateQueries({ queryKey: ['salesDailyActivities'] });
    queryClient.invalidateQueries({ queryKey: ['salesDailyActivitiesSummary'] });
  };
  const invalidateSamples = () => {
    queryClient.invalidateQueries({ queryKey: ['salesSampleRequests'] });
    queryClient.invalidateQueries({ queryKey: ['salesSampleWinLoseReport'] });
    queryClient.invalidateQueries({ queryKey: ['salesInbox'] });
    queryClient.invalidateQueries({ queryKey: ['salesDashboardSummary'] });
  };

  const saveSdaMut = useMutation({
    mutationFn: async () => {
      const payload: SalesDailyActivityPayload = {
        ...sdaDraft,
        employeeId: sdaDraft.employeeId || undefined,
        customerId: sdaDraft.customerId || null,
      };
      if (editingSdaId) return updateDailyActivityApi(editingSdaId, payload);
      return createDailyActivityApi(payload);
    },
    onSuccess: () => {
      toast.success(editingSdaId ? 'Laporan SDA diperbarui' : 'Laporan SDA berhasil disimpan');
      invalidateSda();
      setSdaFormOpen(false);
      setEditingSdaId(null);
      setSdaDraft(emptySdaDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan laporan SDA')),
  });

  const deleteSdaMut = useMutation({
    mutationFn: (id: string) => deleteDailyActivityApi(id),
    onSuccess: () => {
      toast.success('Laporan SDA dihapus');
      invalidateSda();
      setDeleteSdaTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus SDA')),
  });

  const saveSmpMut = useMutation({
    mutationFn: async () => {
      const reqType: SampleRequestType = smpDraft.requestType || (section === 'pds' ? 'PDS' : 'SAMPLE');
      const payload: SampleRequestPayload = {
        ...smpDraft,
        requestType: reqType,
        salesPersonId: smpDraft.salesPersonId || undefined,
        requesterName: smpDraft.requesterName?.trim() || authUser?.name || undefined,
        approverId: smpDraft.approverId || null,
        approverName: smpDraft.approverName?.trim() || null,
        customerId: smpDraft.customerId || null,
        itemId: smpDraft.itemId || null,
        itemCode: smpDraft.itemCode?.trim() || null,
        partNo: smpDraft.partNo?.trim() || null,
        widthMm:
          smpDraft.widthMm !== undefined && smpDraft.widthMm !== null && String(smpDraft.widthMm) !== ''
            ? Number(smpDraft.widthMm)
            : null,
        lengthM:
          smpDraft.lengthM !== undefined && smpDraft.lengthM !== null && String(smpDraft.lengthM) !== ''
            ? Number(smpDraft.lengthM)
            : null,
        neededDate: smpDraft.neededDate || null,
        pdsDocumentUrl: smpDraft.pdsDocumentUrl || null,
      };
      if (editingSmpId) return updateSampleRequestApi(editingSmpId, payload);
      if (reqType === 'PDS') return createPdsRequestApi(payload);
      return createSampleRequestApi(payload);
    },
    onSuccess: () => {
      toast.success(
        editingSmpId
          ? 'Permintaan berhasil diperbarui'
          : smpDraft.requestType === 'PDS'
          ? 'Permintaan PDS berhasil dikirim'
          : 'Pengajuan sampel berhasil dibuat'
      );
      invalidateSamples();
      setSmpFormOpen(false);
      setEditingSmpId(null);
      setSmpDraft(emptySampleDraft(section === 'pds' ? 'PDS' : 'SAMPLE', authUser?.name || ''));
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan permintaan')),
  });

  const approveSmpMut = useMutation({
    mutationFn: () => {
      if (!approvalTarget) throw new Error('Data permintaan belum dipilih');
      return approveSampleRequestApi(
        approvalTarget.record.id,
        approvalTarget.action,
        approvalNotes || undefined,
        approvalPdsUrl || undefined
      );
    },
    onSuccess: () => {
      toast.success(`Permintaan berhasil di-${approvalTarget?.action}`);
      invalidateSamples();
      setApprovalTarget(null);
      setApprovalNotes('');
      setApprovalPdsUrl('');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal memproses approval')),
  });

  const outcomeSmpMut = useMutation({
    mutationFn: () => {
      if (!outcomeTarget) throw new Error('Sampel belum dipilih');
      return updateSampleOutcomeApi(outcomeTarget.id, {
        sampleOutcome: outcomeValue,
        deliveryStatus: outcomeDeliveryStatus,
        outcomeNotes: outcomeNotes || undefined,
      });
    },
    onSuccess: () => {
      toast.success(`Hasil sampel diperbarui menjadi ${outcomeValue}`);
      invalidateSamples();
      setOutcomeTarget(null);
      setOutcomeNotes('');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal update hasil sampel')),
  });

  const deleteSmpMut = useMutation({
    mutationFn: (id: string) => deleteSampleRequestApi(id),
    onSuccess: () => {
      toast.success('Permintaan berhasil dihapus');
      invalidateSamples();
      setDeleteSmpTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus permintaan')),
  });

  const handleUploadPds = async (e: React.ChangeEvent<HTMLInputElement>, target: 'form' | 'approval') => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (target === 'form') setUploadingPds(true);
    else setUploadingApprovalPds(true);
    try {
      const uploaded = await uploadSalesDocumentApi('pds_document', file);
      if (target === 'form') {
        setSmpDraft((prev) => ({ ...prev, pdsDocumentUrl: uploaded.fileUrl }));
      } else {
        setApprovalPdsUrl(uploaded.fileUrl);
      }
      toast.success(`Dokumen PDS/TDS (${uploaded.fileName}) berhasil diunggah`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, 'Gagal mengunggah dokumen PDS'));
    } finally {
      if (target === 'form') setUploadingPds(false);
      else setUploadingApprovalPds(false);
    }
  };

  const openEditSda = (r: SalesDailyActivityRecord) => {
    setEditingSdaId(r.id);
    setEditingSdaNum(r.activityNumber);
    setSdaDraft({
      employeeId: r.employeeId,
      activityDate: r.activityDate,
      attendanceStatus: r.attendanceStatus as AttendanceStatus,
      targetSalesAmount: r.targetSalesAmount,
      actualSalesAmount: r.actualSalesAmount,
      visitingCount: r.visitingCount,
      callingCount: r.callingCount,
      quotationCount: r.quotationCount,
      newCompanyCount: r.newCompanyCount,
      customerId: r.customerId || '',
      activityType: r.activityType || 'CLIENT_VISIT',
      notes: r.notes || '',
    });
    setSdaFormOpen(true);
  };

  const openEditSample = (s: SampleRequestRecord) => {
    setEditingSmpId(s.id);
    setEditingSmpNum(s.requestNumber);
    setSmpDraft({
      requestType: (s.requestType === 'PDS' ? 'PDS' : 'SAMPLE') as SampleRequestType,
      salesPersonId: s.salesPersonId,
      requesterName: s.requesterName || s.salesPersonName || authUser?.name || '',
      approverId: s.approverId || '',
      approverName: s.approverName || '',
      customerId: s.customerId || '',
      customerName: s.customerName,
      contactPerson: s.contactPerson || '',
      contactPhone: s.contactPhone || '',
      itemId: s.itemId || '',
      itemCode: s.itemCode || '',
      partNo: s.partNo || '',
      productName: s.productName,
      specificationNotes: s.specificationNotes || '',
      qtyRequested: s.qtyRequested,
      unit: s.unit || 'AU',
      widthMm: s.widthMm ?? null,
      lengthM: s.lengthM ?? null,
      requestDate: s.requestDate,
      neededDate: s.neededDate || '',
      purpose: s.purpose || '',
      estimatedPotentialValue: s.estimatedPotentialValue,
      pdsDocumentUrl: s.pdsDocumentUrl || '',
      notes: s.notes || '',
    });
    setSmpFormOpen(true);
  };

  const sdaTargetSum = useMemo(() => sdaRows.reduce((s, r) => s + r.targetSalesAmount, 0), [sdaRows]);
  const sdaActualSum = useMemo(() => sdaRows.reduce((s, r) => s + r.actualSalesAmount, 0), [sdaRows]);
  const smpPotSum = useMemo(() => samples.reduce((s, x) => s + x.estimatedPotentialValue, 0), [samples]);

  const sdaExcelColumns: ExcelColumn<SalesDailyActivityRecord>[] = [
    { key: 'activityNumber', header: 'No. SDA', mono: true, getValue: (r) => r.activityNumber },
    { key: 'activityDate', header: 'Tanggal', mono: true, getValue: (r) => r.activityDate },
    { key: 'employeeName', header: 'Sales Person', minWidth: 'min-w-[160px]', getValue: (r) => r.employeeName || '-' },
    { key: 'attendanceStatus', header: 'Kehadiran', align: 'center', getValue: (r) => r.attendanceStatus },
    {
      key: 'targetSalesAmount',
      header: 'Target Sales',
      align: 'right',
      mono: true,
      getValue: (r) => r.targetSalesAmount,
      render: (r) => formatIDR(r.targetSalesAmount),
      footer: formatIDR(sdaTargetSum),
    },
    {
      key: 'actualSalesAmount',
      header: 'Actual Sales',
      align: 'right',
      mono: true,
      getValue: (r) => r.actualSalesAmount,
      render: (r) => <span className="font-bold text-emerald-700">{formatIDR(r.actualSalesAmount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(sdaActualSum)}</span>,
    },
    { key: 'achievementPercent', header: 'Achv (%)', align: 'right', mono: true, getValue: (r) => `${r.achievementPercent}%` },
    { key: 'visitingCount', header: 'Visit', align: 'center', mono: true, getValue: (r) => r.visitingCount },
    { key: 'callingCount', header: 'Call', align: 'center', mono: true, getValue: (r) => r.callingCount },
    { key: 'quotationCount', header: 'Quote', align: 'center', mono: true, getValue: (r) => r.quotationCount },
    { key: 'newCompanyCount', header: 'New Co', align: 'center', mono: true, getValue: (r) => r.newCompanyCount },
    { key: 'customerName', header: 'Customer', getValue: (r) => r.customerName || '-' },
    { key: 'notes', header: 'Catatan', minWidth: 'min-w-[200px]', getValue: (r) => r.notes || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => printSingleDailyActivityApi(r.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"><Printer className="w-3.5 h-3.5" /></button>
          {canMutateSda && <button onClick={() => openEditSda(r)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
          {canMutateSda && <button onClick={() => setDeleteSdaTarget(r)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
        </div>
      ),
    },
  ];

  const smpExcelColumns: ExcelColumn<SampleRequestRecord>[] = [
    { key: 'requestNumber', header: section === 'pds' ? 'No. PDS' : 'No. Sampel', mono: true, getValue: (s) => s.requestNumber },
    { key: 'requestType', header: 'Tipe', align: 'center', getValue: (s) => s.requestType },
    { key: 'requestDate', header: 'Tgl. Permintaan', mono: true, getValue: (s) => s.requestDate },
    { key: 'neededDate', header: 'Tgl. Diperlukan', mono: true, getValue: (s) => s.neededDate || '-' },
    { key: 'customerName', header: 'Customer', minWidth: 'min-w-[180px]', getValue: (s) => s.customerName },
    { key: 'itemCode', header: 'Kode Barang', mono: true, getValue: (s) => s.itemCode || '-' },
    { key: 'partNo', header: 'Part#', mono: true, getValue: (s) => s.partNo || '-' },
    { key: 'productName', header: 'Nama Barang', minWidth: 'min-w-[180px]', getValue: (s) => s.productName },
    { key: 'qty', header: 'Qty & Unit', align: 'right', mono: true, getValue: (s) => `${s.qtyRequested} ${s.unit}` },
    {
      key: 'dimensions',
      header: 'Width × Length',
      align: 'center',
      mono: true,
      getValue: (s) =>
        s.widthMm != null || s.lengthM != null
          ? `${s.widthMm ?? '-'} mm × ${s.lengthM ?? '-'} m`
          : '-',
    },
    { key: 'requesterName', header: 'Nama Pemohon', getValue: (s) => s.requesterName || s.salesPersonName || '-' },
    { key: 'approverName', header: 'Disetujui Oleh', getValue: (s) => s.approverName || s.approvedBy || '-' },
    {
      key: 'estimatedPotentialValue',
      header: 'Nilai Potensial',
      align: 'right',
      mono: true,
      getValue: (s) => s.estimatedPotentialValue,
      render: (s) => <span className="font-bold">{formatIDR(s.estimatedPotentialValue)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(smpPotSum)}</span>,
    },
    { key: 'approvalStatus', header: 'Approval', align: 'center', getValue: (s) => s.approvalStatus },
    {
      key: 'pdsDocumentUrl',
      header: 'Dokumen PDS/TDS',
      align: 'center',
      getValue: (s) => (s.pdsDocumentUrl ? resolveSalesFileUrl(s.pdsDocumentUrl) || s.pdsDocumentUrl : '-'),
      render: (s) =>
        s.pdsDocumentUrl ? (
          <a href={resolveSalesFileUrl(s.pdsDocumentUrl) || '#'} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-blue-600 font-bold underline inline-flex items-center gap-1">
            <ExternalLink className="w-3 h-3" /> File PDS
          </a>
        ) : (
          <span className="text-slate-400">-</span>
        ),
    },
    {
      key: 'sampleOutcome',
      header: 'Outcome (Win/Lose)',
      align: 'center',
      getValue: (s) => s.sampleOutcome,
      render: (s) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-black ${s.sampleOutcome === 'WIN' ? 'bg-emerald-600 text-white' : s.sampleOutcome === 'LOSE' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
          {s.sampleOutcome}
        </span>
      ),
    },
    { key: 'notes', header: 'Keterangan', minWidth: 'min-w-[160px]', getValue: (s) => s.notes || s.purpose || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (s) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {canMutateSample && (
            <button onClick={() => openEditSample(s)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
          )}
          {canMutateSample && (
            <button onClick={() => setDeleteSmpTarget(s)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
          )}
        </div>
      ),
    },
  ];

  const isPdsSection = section === 'pds';

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher (Sales Target | SDA | Sample | Permintaan PDS) + Excel Toggle */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSection('sda')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              section === 'sda' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Sales Daily Activity (SDA)</span>
          </button>
          <button
            onClick={() => setSection('sales_target')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              section === 'sales_target' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Target className="w-4 h-4" />
            <span>Sales Target (Tabulasi &amp; Grafik)</span>
          </button>
          <button
            onClick={() => { setSection('samples'); setSmpPage(1); }}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              section === 'samples' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FlaskConical className="w-4 h-4" />
            <span>Permintaan Sample (Win/Lose)</span>
          </button>
          <button
            onClick={() => { setSection('pds'); setSmpPage(1); }}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              section === 'pds' ? 'bg-cyan-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Permintaan PDS (Product Data Sheet)</span>
          </button>
        </div>

        {section !== 'sales_target' && (
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() =>
              section === 'sda'
                ? exportExcelCsv('sales-daily-activities', sdaExcelColumns.filter((c) => c.key !== 'actions'), sdaRows)
                : exportExcelCsv(
                    isPdsSection ? 'sales-pds-requests' : 'sales-sample-requests',
                    smpExcelColumns.filter((c) => c.key !== 'actions'),
                    samples
                  )
            }
            exportDisabled={section === 'sda' ? sdaRows.length === 0 : samples.length === 0}
          />
        )}
      </div>

      {/* SECTION 0: SALES TARGET TABULATION & CHART (Sales Activities.jpg) */}
      {section === 'sales_target' && <SalesTargetTabulationView />}

      {/* SECTION A: SDA */}
      {section === 'sda' && (
        <div className="space-y-4">
          {sdaSummary && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Total Target</div>
                <div className="text-sm font-black font-mono text-slate-900 mt-1">{formatIDR(sdaSummary.totalTargetSales)}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Total Actual</div>
                <div className="text-sm font-black font-mono text-emerald-700 mt-1">{formatIDR(sdaSummary.totalActualSales)}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Achievement</div>
                <div className="text-sm font-black font-mono text-blue-700 mt-1">{sdaSummary.achievementPercent}%</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Visiting / Calling</div>
                <div className="text-sm font-black font-mono text-slate-900 mt-1">{sdaSummary.totalVisiting} / {sdaSummary.totalCalling}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Quotation</div>
                <div className="text-sm font-black font-mono text-amber-700 mt-1">{sdaSummary.totalQuotation}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">New Company</div>
                <div className="text-sm font-black font-mono text-purple-700 mt-1">{sdaSummary.totalNewCompany}</div>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select value={sdaEmpFilter} onChange={(e) => { setSdaEmpFilter(e.target.value); setSdaPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Sales Person</option>
                {salesEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
              </select>
              <select value={sdaAttendanceFilter} onChange={(e) => { setSdaAttendanceFilter(e.target.value); setSdaPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Kehadiran</option>
                {ATTENDANCE_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <input type="date" value={sdaDateFrom} onChange={(e) => setSdaDateFrom(e.target.value)} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300" />
              <span className="text-xs text-slate-400">s/d</span>
              <input type="date" value={sdaDateTo} onChange={(e) => setSdaDateTo(e.target.value)} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300" />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => printDailyActivitiesReportApi({ employeeId: sdaEmpFilter, dateFrom: sdaDateFrom || undefined, dateTo: sdaDateTo || undefined }).catch((e) => toast.error(extractSalesErrorMessage(e)))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Cetak Rekap SDA
              </button>
              {canMutateSda && (
                <button
                  onClick={() => { setEditingSdaId(null); setEditingSdaNum('AUTO-SDA'); setSdaDraft(emptySdaDraft()); setSdaFormOpen(true); }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Input SDA Harian
                </button>
              )}
            </div>
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Sales Daily Activity (SDA) — Tabel Excel"
              columns={sdaExcelColumns}
              rows={sdaRows}
              rowKey={(r) => r.id}
              isLoading={sdaLoading}
              emptyText="Belum ada laporan SDA."
              onRowClick={canMutateSda ? openEditSda : undefined}
              footerLabel="TOTAL"
              pagination={{
                page: sdaPage,
                totalPages: sdaTotalPages,
                totalItems: sdaTotalItems,
                unitLabel: 'SDA',
                onPrev: () => setSdaPage((p) => Math.max(1, p - 1)),
                onNext: () => setSdaPage((p) => p + 1),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                      <th className="px-3.5 py-2.5 border-r border-slate-200">No. SDA &amp; Tanggal</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Sales Person &amp; Kehadiran</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Target vs Actual</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Visit / Call / Quote / New</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Catatan</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {sdaLoading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat SDA...</td></tr>
                    ) : sdaRows.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada laporan SDA.</td></tr>
                    ) : (
                      sdaRows.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-blue-700">{r.activityNumber}</div>
                            <div className="text-xs text-slate-500">{r.activityDate}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{r.employeeName}</div>
                            <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-800">{r.attendanceStatus}</span>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                            <div className="text-xs text-slate-500">T: {formatIDR(r.targetSalesAmount)}</div>
                            <div className="font-bold text-emerald-700">A: {formatIDR(r.actualSalesAmount)} ({r.achievementPercent}%)</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center font-mono font-bold text-slate-700 whitespace-nowrap">
                            {r.visitingCount} / {r.callingCount} / {r.quotationCount} / {r.newCompanyCount}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-slate-600 max-w-xs truncate">{r.notes || r.customerName || '-'}</td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button onClick={() => printSingleDailyActivityApi(r.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"><Printer className="w-3.5 h-3.5" /></button>
                              {canMutateSda && <button onClick={() => openEditSda(r)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
                              {canMutateSda && <button onClick={() => setDeleteSdaTarget(r)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
                <span>Halaman <strong className="text-slate-900">{sdaPage}</strong> dari <strong className="text-slate-900">{sdaTotalPages}</strong></span>
                <div className="flex gap-2">
                  <button disabled={sdaPage <= 1} onClick={() => setSdaPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={sdaPage >= sdaTotalPages} onClick={() => setSdaPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION B & C: SAMPLES / PERMINTAAN PDS */}
      {(section === 'samples' || section === 'pds') && (
        <div className="space-y-4">
          {!isPdsSection && smpReport && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Total Sampel</div>
                <div className="text-base font-black font-mono text-slate-900 mt-1">{smpReport.totalSamples}</div>
              </div>
              <div className="bg-emerald-50/40 rounded-xl border border-emerald-200 p-3.5">
                <div className="text-[11px] font-bold text-emerald-700">WIN</div>
                <div className="text-base font-black font-mono text-emerald-700 mt-1">{smpReport.winCount}</div>
              </div>
              <div className="bg-rose-50/40 rounded-xl border border-rose-200 p-3.5">
                <div className="text-[11px] font-bold text-rose-700">LOSE</div>
                <div className="text-base font-black font-mono text-rose-700 mt-1">{smpReport.loseCount}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Win Rate</div>
                <div className="text-base font-black font-mono text-blue-700 mt-1">{smpReport.winRatePercent}%</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Potensi WIN</div>
                <div className="text-sm font-black font-mono text-emerald-700 mt-1">{formatIDR(smpReport.totalPotentialValueWon)}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Potensi LOSE</div>
                <div className="text-sm font-black font-mono text-rose-700 mt-1">{formatIDR(smpReport.totalPotentialValueLost)}</div>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={smpSearch}
                  onChange={(e) => { setSmpSearch(e.target.value); setSmpPage(1); }}
                  placeholder={isPdsSection ? 'Cari no PDS / customer / produk...' : 'Cari no sampel / customer / produk...'}
                  className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <select value={smpApprovalFilter} onChange={(e) => setSmpApprovalFilter(e.target.value)} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Approval</option>
                <option value="PENDING">PENDING</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
              {!isPdsSection && (
                <select value={smpOutcomeFilter} onChange={(e) => setSmpOutcomeFilter(e.target.value)} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                  <option value="ALL">Semua Outcome</option>
                  <option value="PENDING">PENDING</option>
                  <option value="WIN">WIN</option>
                  <option value="LOSE">LOSE</option>
                </select>
              )}
            </div>
            {canMutateSample && (
              <button
                onClick={() => {
                  setEditingSmpId(null);
                  setEditingSmpNum(isPdsSection ? 'AUTO-PDS' : 'AUTO-SMP');
                  setSmpDraft(emptySampleDraft(isPdsSection ? 'PDS' : 'SAMPLE', authUser?.name || ''));
                  setSmpFormOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
                  isPdsSection ? 'bg-cyan-600 hover:bg-cyan-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>{isPdsSection ? 'Ajukan Permintaan PDS Baru' : 'Ajukan Sampel Baru'}</span>
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title={isPdsSection ? 'Daftar Permintaan PDS (Product Data Sheet) — Tabel Excel' : 'Daftar Pengajuan Sampel (Win/Lose) — Tabel Excel'}
              columns={smpExcelColumns}
              rows={samples}
              rowKey={(s) => s.id}
              isLoading={smpLoading}
              emptyText={isPdsSection ? 'Belum ada data permintaan PDS.' : 'Belum ada data pengajuan sampel.'}
              onRowClick={canMutateSample ? openEditSample : undefined}
              footerLabel="TOTAL"
              pagination={{
                page: smpPage,
                totalPages: smpTotalPages,
                totalItems: smpTotalItems,
                unitLabel: isPdsSection ? 'PDS' : 'sampel',
                onPrev: () => setSmpPage((p) => Math.max(1, p - 1)),
                onNext: () => setSmpPage((p) => p + 1),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                      <th className="px-3.5 py-2.5 border-r border-slate-200">{isPdsSection ? 'No. PDS & Tgl' : 'No. Sampel & Tgl'}</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Customer &amp; Sales</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Produk &amp; Dokumen PDS</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Nilai Potensial</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Approval</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Outcome</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {smpLoading ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat data...</td></tr>
                    ) : samples.length === 0 ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400">{isPdsSection ? 'Belum ada permintaan PDS.' : 'Belum ada data pengajuan sampel.'}</td></tr>
                    ) : (
                      samples.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-blue-700">{s.requestNumber}</div>
                            <div className="text-xs text-slate-500">
                              <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold mr-1 ${s.requestType === 'PDS' ? 'bg-cyan-100 text-cyan-800' : 'bg-indigo-100 text-indigo-800'}`}>
                                {s.requestType}
                              </span>
                              {s.requestDate}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{s.customerName}</div>
                            <div className="text-xs text-slate-500">Pemohon: {s.requesterName || s.salesPersonName || '-'}</div>
                            {s.approverName && (
                              <div className="text-[11px] text-slate-500">Acc: {s.approverName}</div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-medium text-slate-800">{s.productName}</div>
                            <div className="text-xs text-slate-500 font-mono flex flex-wrap items-center gap-x-2">
                              {s.itemCode && <span>Kode: {s.itemCode}</span>}
                              {s.partNo && <span>Part#: {s.partNo}</span>}
                              <span>{s.qtyRequested} {s.unit}</span>
                              {(s.widthMm != null || s.lengthM != null) && (
                                <span>({s.widthMm ?? '-'}mm × {s.lengthM ?? '-'}m)</span>
                              )}
                            </div>
                            {s.pdsDocumentUrl && (
                              <a
                                href={resolveSalesFileUrl(s.pdsDocumentUrl) || '#'}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-cyan-700 font-bold hover:underline mt-0.5"
                              >
                                <ExternalLink className="w-3 h-3" /> Unduh Dokumen PDS/TDS
                              </a>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold whitespace-nowrap">{formatIDR(s.estimatedPotentialValue)}</td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${s.approvalStatus === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : s.approvalStatus === 'REJECTED' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                              {s.approvalStatus}
                            </span>
                            {canApproveSample && s.approvalStatus === 'PENDING' && (
                              <div className="flex justify-center gap-1">
                                <button
                                  onClick={() => {
                                    setApprovalTarget({ record: s, action: 'APPROVE' });
                                    setApprovalNotes('');
                                    setApprovalPdsUrl(s.pdsDocumentUrl || '');
                                  }}
                                  className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => {
                                    setApprovalTarget({ record: s, action: 'REJECT' });
                                    setApprovalNotes('');
                                    setApprovalPdsUrl('');
                                  }}
                                  className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-black ${s.sampleOutcome === 'WIN' ? 'bg-emerald-600 text-white' : s.sampleOutcome === 'LOSE' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
                              {s.sampleOutcome}
                            </span>
                            {canMutateSample && (
                              <div>
                                <button
                                  onClick={() => {
                                    setOutcomeTarget(s);
                                    setOutcomeValue((s.sampleOutcome === 'WIN' || s.sampleOutcome === 'LOSE' ? s.sampleOutcome : 'WIN') as SampleOutcome);
                                    setOutcomeDeliveryStatus(s.deliveryStatus || 'DELIVERED');
                                    setOutcomeNotes(s.outcomeNotes || '');
                                  }}
                                  className="text-xs font-bold text-blue-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                >
                                  <Trophy className="w-3 h-3" /> Update Win/Lose
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canMutateSample && <button onClick={() => openEditSample(s)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
                              {canMutateSample && <button onClick={() => setDeleteSmpTarget(s)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
                <span>Halaman <strong className="text-slate-900">{smpPage}</strong> dari <strong className="text-slate-900">{smpTotalPages}</strong></span>
                <div className="flex gap-2">
                  <button disabled={smpPage <= 1} onClick={() => setSmpPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={smpPage >= smpTotalPages} onClick={() => setSmpPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1. HRD PaperFormModal: SDA Form (RM-SLS-602A) */}
      <PaperFormModal
        open={sdaFormOpen}
        toolbarTitle={editingSdaId ? `EDIT LAPORAN SDA — ${editingSdaNum} (RM-SLS-602A)` : 'FORM LAPORAN HARIAN SALES / SDA (RM-SLS-602A)'}
        onClose={() => { setSdaFormOpen(false); setEditingSdaId(null); }}
        onPrint={editingSdaId ? () => printSingleDailyActivityApi(editingSdaId).catch((e) => toast.error(extractSalesErrorMessage(e))) : undefined}
        maxWidthClass="max-w-[820px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSdaMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader title="LAPORAN KINERJA HARIAN SALES (SDA)" subtitle="MODUL 6.2 — KEHADIRAN, TARGET VS ACTUAL & AKTIVITAS" />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">TANGGAL AKTIVITAS *</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="date" required value={sdaDraft.activityDate} onChange={(e) => setSdaDraft({ ...sdaDraft, activityDate: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">SALES PERSON</div>
              <div className="col-span-4 p-1">
                <select value={sdaDraft.employeeId || ''} onChange={(e) => setSdaDraft({ ...sdaDraft, employeeId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white">
                  <option value="">(Otomatis User Login)</option>
                  {salesEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">KEHADIRAN *</div>
              <div className="col-span-3 border-r border-black p-1">
                <select value={sdaDraft.attendanceStatus} onChange={(e) => setSdaDraft({ ...sdaDraft, attendanceStatus: e.target.value as AttendanceStatus })} className="w-full px-1.5 py-1 font-bold border border-slate-300 bg-white">
                  {ATTENDANCE_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">CUSTOMER</div>
              <div className="col-span-4 p-1">
                <select value={sdaDraft.customerId || ''} onChange={(e) => setSdaDraft({ ...sdaDraft, customerId: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white">
                  <option value="">-- Umum / Multi Customer --</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">TARGET SALES (IDR)</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="number" min={0} value={sdaDraft.targetSalesAmount} onChange={(e) => setSdaDraft({ ...sdaDraft, targetSalesAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">ACTUAL SALES</div>
              <div className="col-span-4 p-1">
                <input type="number" min={0} value={sdaDraft.actualSalesAmount} onChange={(e) => setSdaDraft({ ...sdaDraft, actualSalesAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right font-bold text-emerald-700 border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">VISITING / CALLING</div>
              <div className="col-span-3 border-r border-black p-1 flex gap-1">
                <input type="number" min={0} placeholder="Visit" value={sdaDraft.visitingCount} onChange={(e) => setSdaDraft({ ...sdaDraft, visitingCount: Number(e.target.value) || 0 })} className="w-1/2 px-1.5 py-1 font-mono text-right border border-slate-300" title="Visiting" />
                <input type="number" min={0} placeholder="Call" value={sdaDraft.callingCount} onChange={(e) => setSdaDraft({ ...sdaDraft, callingCount: Number(e.target.value) || 0 })} className="w-1/2 px-1.5 py-1 font-mono text-right border border-slate-300" title="Calling" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">QUOTE / NEW CO</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="number" min={0} placeholder="Quote" value={sdaDraft.quotationCount} onChange={(e) => setSdaDraft({ ...sdaDraft, quotationCount: Number(e.target.value) || 0 })} className="w-1/2 px-1.5 py-1 font-mono text-right border border-slate-300" title="Quotation" />
                <input type="number" min={0} placeholder="NewCo" value={sdaDraft.newCompanyCount} onChange={(e) => setSdaDraft({ ...sdaDraft, newCompanyCount: Number(e.target.value) || 0 })} className="w-1/2 px-1.5 py-1 font-mono text-right border border-slate-300" title="New Company" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN AKTIVITAS</div>
              <div className="col-span-9 p-1">
                <textarea rows={3} value={sdaDraft.notes || ''} onChange={(e) => setSdaDraft({ ...sdaDraft, notes: e.target.value })} placeholder="Ringkasan kunjungan, tindak lanjut penawaran, dsb..." className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 border border-black divide-x divide-black text-center text-xs">
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">PELAPOR (SALES)</div>
              <div className="h-12 flex items-center justify-center font-bold text-[11px]">{authUser?.name || 'Sales'}</div>
            </div>
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">MANAGER MARKETING</div>
              <div className="h-12 flex items-center justify-center text-[11px] text-slate-500">Mengetahui</div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-602A" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => { setSdaFormOpen(false); setEditingSdaId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={saveSdaMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saveSdaMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan SDA</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* 2. HRD PaperFormModal: Permintaan Sample / Permintaan PDS (RM-SLS-602B — sesuai Permintaan Sampel.jpg) */}
      <PaperFormModal
        open={smpFormOpen}
        toolbarTitle={
          smpDraft.requestType === 'PDS'
            ? `FORMULIR PERMINTAAN PDS / PRODUCT DATA SHEET — ${editingSmpNum} (RM-SLS-602B)`
            : `FORMULIR PERMINTAAN SAMPLE — ${editingSmpNum} (RM-SLS-602B)`
        }
        onClose={() => {
          setSmpFormOpen(false);
          setEditingSmpId(null);
          setLookupKind(null);
        }}
        maxWidthClass="max-w-[840px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!smpDraft.customerName.trim() || !smpDraft.productName.trim()) {
              toast.error('Customer dan Nama Barang wajib diisi');
              return;
            }
            saveSmpMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader
            title={
              smpDraft.requestType === 'PDS'
                ? 'PERMINTAAN PRODUCT DATA SHEET (PDS)'
                : 'PERMINTAAN SAMPLE'
            }
            subtitle="MODUL 6.2 — SALES & R&D COLLABORATION"
          />

          <div className="border border-black text-xs">
            {/* Jenis Permintaan */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Jenis Permintaan *
              </div>
              <div className="col-span-8 sm:col-span-9 px-2 py-1.5 flex flex-wrap items-center gap-5">
                {(['SAMPLE', 'PDS'] as SampleRequestType[]).map((rt) => (
                  <label key={rt} className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(smpDraft.requestType || 'SAMPLE') === rt}
                      onChange={() =>
                        setSmpDraft({
                          ...smpDraft,
                          requestType: rt,
                          unit: rt === 'PDS' ? 'Dokumen' : smpDraft.unit === 'Dokumen' ? 'AU' : smpDraft.unit || 'AU',
                        })
                      }
                      className="w-3.5 h-3.5 accent-black"
                    />
                    <span>{rt === 'SAMPLE' ? 'Permintaan Sample Fisik' : 'Permintaan PDS / Technical Data Sheet'}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Row 1: Tgl. Permintaan | Tgl. Diperlukan */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Tgl. Permintaan
              </div>
              <div className="col-span-8 sm:col-span-3 border-b sm:border-b-0 sm:border-r border-black p-1">
                <input
                  type="date"
                  value={smpDraft.requestDate || todayStr()}
                  onChange={(e) => setSmpDraft({ ...smpDraft, requestDate: e.target.value })}
                  className="w-full px-1.5 py-1 font-mono bg-slate-50 border border-slate-300 focus:border-black outline-none"
                />
              </div>
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Tgl. Diperlukan
              </div>
              <div className="col-span-8 sm:col-span-3 p-1">
                <input
                  type="date"
                  value={smpDraft.neededDate || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, neededDate: e.target.value })}
                  className="w-full px-1.5 py-1 font-mono border border-slate-300 focus:border-black outline-none"
                />
              </div>
            </div>

            {/* Row 2: Customer + (?) Lookup */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setLookupQuery('');
                    setLookupKind('customer');
                  }}
                  className="text-blue-700 underline hover:text-blue-900 cursor-pointer text-left"
                >
                  Customer *
                </button>
              </div>
              <div className="col-span-8 sm:col-span-9 p-1 flex items-center gap-1">
                <input
                  type="text"
                  required
                  value={smpDraft.customerName}
                  onChange={(e) => setSmpDraft({ ...smpDraft, customerName: e.target.value, customerId: '' })}
                  placeholder="Pilih dari Master Customer (?) atau ketik nama customer..."
                  className="flex-1 px-2 py-1 font-bold border border-slate-300 focus:border-black outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setLookupQuery('');
                    setLookupKind('customer');
                  }}
                  title="Cari Master Customer"
                  className="px-2.5 py-1 border border-slate-300 bg-slate-100 hover:bg-emerald-50 text-emerald-700 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[11px]">Cari</span>
                </button>
              </div>
            </div>

            {/* Row 3: Kode Barang + (?) Lookup */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setLookupQuery('');
                    setLookupKind('item');
                  }}
                  className="text-blue-700 underline hover:text-blue-900 cursor-pointer text-left"
                >
                  Kode Barang
                </button>
              </div>
              <div className="col-span-8 sm:col-span-9 p-1 flex items-center gap-1">
                <input
                  type="text"
                  value={smpDraft.itemCode || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, itemCode: e.target.value, itemId: '' })}
                  placeholder="Pilih Kode Barang (?) dari Master Item untuk auto-fill Part#, Nama, Width & Length..."
                  className="w-full sm:w-64 px-2 py-1 font-mono border border-slate-300 focus:border-black outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setLookupQuery('');
                    setLookupKind('item');
                  }}
                  title="Cari Master Item (Kode Barang / Part#)"
                  className="px-2.5 py-1 border border-slate-300 bg-slate-100 hover:bg-emerald-50 text-emerald-700 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[11px]">Cari</span>
                </button>
              </div>
            </div>

            {/* Row 4: Part# */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Part#
              </div>
              <div className="col-span-8 sm:col-span-9 p-1">
                <input
                  type="text"
                  value={smpDraft.partNo || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, partNo: e.target.value })}
                  placeholder="Otomatis terisi dari Master Item atau isi manual..."
                  className="w-full px-2 py-1 font-mono bg-slate-50 border border-slate-300 focus:bg-white focus:border-black outline-none"
                />
              </div>
            </div>

            {/* Row 5: Nama Barang */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Nama Barang *
              </div>
              <div className="col-span-8 sm:col-span-9 p-1">
                <input
                  type="text"
                  required
                  value={smpDraft.productName}
                  onChange={(e) => setSmpDraft({ ...smpDraft, productName: e.target.value })}
                  placeholder="Otomatis terisi dari Master Item atau ketik nama barang..."
                  className="w-full px-2 py-1 font-bold bg-slate-50 border border-slate-300 focus:bg-white focus:border-black outline-none"
                />
              </div>
            </div>

            {/* Row 6: Qty + Unit (AU) + Width (mm) + Length (m) */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Qty
              </div>
              <div className="col-span-8 sm:col-span-9 p-1 flex flex-wrap items-center gap-1.5">
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  value={smpDraft.qtyRequested}
                  onChange={(e) => setSmpDraft({ ...smpDraft, qtyRequested: Number(e.target.value) || 1 })}
                  className="w-20 px-2 py-1 font-mono text-right font-bold border border-slate-300 focus:border-black outline-none"
                />
                <select
                  value={smpDraft.unit || 'AU'}
                  onChange={(e) => setSmpDraft({ ...smpDraft, unit: e.target.value })}
                  className="px-2 py-1 border border-slate-300 bg-white font-semibold focus:border-black outline-none"
                >
                  {sampleUnits.length > 0 ? (
                    sampleUnits.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="AU">AU</option>
                      <option value="ROLL">Roll</option>
                      <option value="PCS">Pcs</option>
                    </>
                  )}
                  {smpDraft.unit && !sampleUnits.some((u) => u.value === smpDraft.unit) && (
                    <option value={smpDraft.unit}>{smpDraft.unit}</option>
                  )}
                </select>

                <div className="inline-flex items-center border border-slate-300">
                  <span className="px-2 py-1 bg-slate-100 text-slate-700 font-semibold border-r border-slate-300">
                    Width
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={smpDraft.widthMm ?? ''}
                    onChange={(e) =>
                      setSmpDraft({
                        ...smpDraft,
                        widthMm: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="0"
                    className="w-20 px-2 py-1 font-mono text-right outline-none"
                  />
                  <span className="px-2 py-1 bg-slate-100 text-slate-700 font-semibold border-l border-slate-300">
                    mm
                  </span>
                </div>

                <div className="inline-flex items-center border border-slate-300">
                  <span className="px-2 py-1 bg-slate-100 text-slate-700 font-semibold border-r border-slate-300">
                    Length
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={smpDraft.lengthM ?? ''}
                    onChange={(e) =>
                      setSmpDraft({
                        ...smpDraft,
                        lengthM: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="0"
                    className="w-20 px-2 py-1 font-mono text-right outline-none"
                  />
                  <span className="px-2 py-1 bg-slate-100 text-slate-700 font-semibold border-l border-slate-300">
                    m
                  </span>
                </div>
              </div>
            </div>

            {/* Row 7: Keterangan */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50">
                Keterangan
              </div>
              <div className="col-span-8 sm:col-span-9 p-1">
                <textarea
                  rows={3}
                  value={smpDraft.notes || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, notes: e.target.value })}
                  placeholder="Spesifikasi tambahan, tujuan trial customer, alamat/catatan pengiriman..."
                  className="w-full px-2 py-1 border border-slate-300 focus:border-black outline-none"
                />
              </div>
            </div>

            {/* Row 8: Nama Pemohon */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Nama Pemohon
              </div>
              <div className="col-span-8 sm:col-span-9 p-1">
                <input
                  type="text"
                  value={smpDraft.requesterName || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, requesterName: e.target.value })}
                  placeholder={authUser?.name || 'Otomatis dari user login'}
                  className="w-full px-2 py-1 font-semibold bg-slate-50 border border-slate-300 focus:bg-white focus:border-black outline-none"
                />
              </div>
            </div>

            {/* Row 9: Disetujui Oleh + (?) Lookup */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Disetujui Oleh
              </div>
              <div className="col-span-8 sm:col-span-9 p-1 flex items-center gap-1">
                <input
                  type="text"
                  value={smpDraft.approverName || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, approverName: e.target.value, approverId: '' })}
                  placeholder="Klik (?) untuk memilih Manager / Approver..."
                  className="flex-1 px-2 py-1 font-semibold border border-slate-300 focus:border-black outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setLookupQuery('');
                    setLookupKind('approver');
                  }}
                  title="Cari Approver (Disetujui Oleh)"
                  className="px-2.5 py-1 border border-slate-300 bg-slate-100 hover:bg-emerald-50 text-emerald-700 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[11px]">Cari</span>
                </button>
              </div>
            </div>

            {/* Optional Extra Row: Potensi Nilai & PIC/Telp */}
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Potensi Nilai (IDR)
              </div>
              <div className="col-span-8 sm:col-span-3 border-b sm:border-b-0 sm:border-r border-black p-1">
                <input
                  type="number"
                  min={0}
                  value={smpDraft.estimatedPotentialValue || 0}
                  onChange={(e) => setSmpDraft({ ...smpDraft, estimatedPotentialValue: Number(e.target.value) || 0 })}
                  className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                />
              </div>
              <div className="col-span-4 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                PIC / Telp
              </div>
              <div className="col-span-8 sm:col-span-4 p-1 flex gap-1">
                <input
                  type="text"
                  placeholder="PIC"
                  value={smpDraft.contactPerson || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, contactPerson: e.target.value })}
                  className="w-1/2 px-1.5 py-1 border border-slate-300"
                />
                <input
                  type="text"
                  placeholder="Telp"
                  value={smpDraft.contactPhone || ''}
                  onChange={(e) => setSmpDraft({ ...smpDraft, contactPhone: e.target.value })}
                  className="w-1/2 px-1.5 py-1 font-mono border border-slate-300"
                />
              </div>
            </div>

            {/* Optional PDS / TDS Attachment */}
            <div className="grid grid-cols-12">
              <div className="col-span-4 sm:col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">
                Lampiran PDS / TDS
              </div>
              <div className="col-span-8 sm:col-span-9 p-1.5 flex items-center gap-2 flex-wrap">
                <label className="px-2.5 py-1 border border-black bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  {uploadingPds ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{smpDraft.pdsDocumentUrl ? 'Ganti Dokumen PDS' : 'Upload Dokumen PDS/TDS (Opsional)'}</span>
                  <input type="file" accept=".pdf,image/*,.doc,.docx" className="hidden" onChange={(e) => handleUploadPds(e, 'form')} />
                </label>
                {smpDraft.pdsDocumentUrl && (
                  <a href={resolveSalesFileUrl(smpDraft.pdsDocumentUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-700 font-bold underline">
                    Lihat File PDS
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Signature Block */}
          <div className="grid grid-cols-3 border border-black divide-x divide-black text-center text-xs">
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">NAMA PEMOHON</div>
              <div className="h-12 flex items-center justify-center font-bold text-[11px]">
                {smpDraft.requesterName || authUser?.name || 'Sales'}
              </div>
            </div>
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">DISETUJUI OLEH</div>
              <div className="h-12 flex items-center justify-center font-semibold text-[11px] text-slate-700">
                {smpDraft.approverName || 'Manager Marketing'}
              </div>
            </div>
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">R&amp;D / QC</div>
              <div className="h-12 flex items-center justify-center text-[11px] text-slate-500">
                Penyiapan Sample / PDS
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-602B" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setSmpFormOpen(false);
                setEditingSmpId(null);
                setLookupKind(null);
              }}
              className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Back / Batal
            </button>
            <button
              type="submit"
              disabled={saveSmpMut.isPending}
              className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saveSmpMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{smpDraft.requestType === 'PDS' ? 'Simpan Permintaan PDS' : 'Save / Simpan'}</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* Searchable Lookup Modal for (?) buttons: Customer, Kode Barang, Disetujui Oleh */}
      {lookupKind && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-4 py-3 bg-slate-800 text-white flex items-center justify-between">
              <div className="text-sm font-bold flex items-center gap-2">
                <Search className="w-4 h-4 text-emerald-400" />
                <span>
                  {lookupKind === 'customer'
                    ? 'Pilih Customer (Master Customer)'
                    : lookupKind === 'item'
                    ? 'Pilih Kode Barang / Part# (Master Item)'
                    : 'Pilih Disetujui Oleh (Daftar Approver)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLookupKind(null)}
                className="p-1 rounded-lg hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder={
                    lookupKind === 'customer'
                      ? 'Ketik nama atau kode customer...'
                      : lookupKind === 'item'
                      ? 'Ketik kode barang, Part#, atau nama barang...'
                      : 'Ketik nama, NIK, atau divisi approver...'
                  }
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:border-emerald-600 outline-none"
                />
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 text-xs">
              {lookupKind === 'customer' &&
                (() => {
                  const q = lookupQuery.trim().toLowerCase();
                  const filtered = customers.filter(
                    (c) =>
                      !q ||
                      c.name.toLowerCase().includes(q) ||
                      c.code.toLowerCase().includes(q) ||
                      (c.zoning || '').toLowerCase().includes(q)
                  );
                  if (filtered.length === 0) {
                    return <div className="p-6 text-center text-slate-400">Customer tidak ditemukan.</div>;
                  }
                  return filtered.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSmpDraft((prev) => ({
                          ...prev,
                          customerId: c.id,
                          customerName: c.name,
                          contactPerson: c.contactPersonName || prev.contactPerson,
                          contactPhone: c.contactPhone || prev.contactPhone,
                        }));
                        setLookupKind(null);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-emerald-50 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.code} {c.zoning ? `• ${c.zoning}` : ''} {c.contactPersonName ? `• PIC: ${c.contactPersonName}` : ''}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">Pilih</span>
                    </button>
                  ));
                })()}

              {lookupKind === 'item' &&
                (() => {
                  const q = lookupQuery.trim().toLowerCase();
                  const filtered = items.filter(
                    (it) =>
                      !q ||
                      it.code.toLowerCase().includes(q) ||
                      it.name.toLowerCase().includes(q) ||
                      (it.partNo || '').toLowerCase().includes(q) ||
                      (it.brand || '').toLowerCase().includes(q)
                  );
                  if (filtered.length === 0) {
                    return <div className="p-6 text-center text-slate-400">Item barang tidak ditemukan.</div>;
                  }
                  return filtered.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        setSmpDraft((prev) => ({
                          ...prev,
                          itemId: it.id,
                          itemCode: it.code,
                          partNo: it.partNo || prev.partNo || '',
                          productName: it.name,
                          widthMm: it.widthMm ?? prev.widthMm ?? null,
                          lengthM: it.lengthM ?? prev.lengthM ?? null,
                          unit: prev.unit || it.unit || 'AU',
                        }));
                        setLookupKind(null);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-emerald-50 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          <span className="font-mono text-blue-700 mr-1.5">[{it.code}]</span>
                          {it.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono flex flex-wrap gap-x-3">
                          {it.partNo && <span>Part#: {it.partNo}</span>}
                          {it.widthMm != null && <span>Width: {it.widthMm} mm</span>}
                          {it.lengthM != null && <span>Length: {it.lengthM} m</span>}
                          <span>Unit: {it.unit}</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] shrink-0">Pilih</span>
                    </button>
                  ));
                })()}

              {lookupKind === 'approver' &&
                (() => {
                  const q = lookupQuery.trim().toLowerCase();
                  const filtered = approvers.filter(
                    (a) =>
                      !q ||
                      a.fullName.toLowerCase().includes(q) ||
                      a.employeeCode.toLowerCase().includes(q) ||
                      a.department.toLowerCase().includes(q)
                  );
                  if (filtered.length === 0) {
                    return <div className="p-6 text-center text-slate-400">Approver tidak ditemukan.</div>;
                  }
                  return filtered.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setSmpDraft((prev) => ({
                          ...prev,
                          approverId: a.id,
                          approverName: a.fullName,
                        }));
                        setLookupKind(null);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-emerald-50 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{a.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {a.employeeCode} • {a.department} {a.userLevel ? `(${a.userLevel})` : ''}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">Pilih</span>
                    </button>
                  ));
                })()}
            </div>
          </div>
        </div>
      )}

      {/* Approval Modal with optional PDS Document Upload */}
      {approvalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                {approvalTarget.action === 'APPROVE' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <XCircle className="w-5 h-5 text-rose-600" />}
                <span>{approvalTarget.action} Permintaan {approvalTarget.record.requestType}</span>
              </h3>
              <button onClick={() => setApprovalTarget(null)} className="p-1 text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-xl space-y-1">
              <div><strong>No:</strong> {approvalTarget.record.requestNumber}</div>
              <div><strong>Customer:</strong> {approvalTarget.record.customerName}</div>
              <div><strong>Produk:</strong> {approvalTarget.record.productName}</div>
            </div>
            {approvalTarget.action === 'APPROVE' && (
              <div className="space-y-1.5 text-xs">
                <label className="block font-bold text-slate-700">Upload File Dokumen PDS / TDS (Opsional / Khusus PDS)</label>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer inline-flex items-center gap-1.5">
                    {uploadingApprovalPds ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{approvalPdsUrl ? 'Ganti File PDS' : 'Upload PDF PDS/TDS'}</span>
                    <input type="file" accept=".pdf,image/*,.doc,.docx" className="hidden" onChange={(e) => handleUploadPds(e, 'approval')} />
                  </label>
                  {approvalPdsUrl && (
                    <a href={resolveSalesFileUrl(approvalPdsUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-600 font-bold underline">Lihat File</a>
                  )}
                </div>
              </div>
            )}
            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">Catatan Approval</label>
              <textarea rows={2} value={approvalNotes} onChange={(e) => setApprovalNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setApprovalTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer">Batal</button>
              <button
                disabled={approveSmpMut.isPending}
                onClick={() => approveSmpMut.mutate()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  approvalTarget.action === 'APPROVE' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {approveSmpMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Konfirmasi {approvalTarget.action}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Outcome Win/Lose Modal */}
      {outcomeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-600" /> Update Outcome Sampel (Win / Lose)
              </h3>
              <button onClick={() => setOutcomeTarget(null)} className="p-1 text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-xl">
              <div><strong>No:</strong> {outcomeTarget.requestNumber}</div>
              <div><strong>Customer:</strong> {outcomeTarget.customerName}</div>
              <div><strong>Produk:</strong> {outcomeTarget.productName}</div>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(['WIN', 'LOSE', 'PENDING'] as SampleOutcome[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setOutcomeValue(opt)}
                    className={`py-2 rounded-xl text-xs font-black border cursor-pointer ${
                      outcomeValue === opt
                        ? opt === 'WIN' ? 'bg-emerald-600 text-white border-emerald-600' : opt === 'LOSE' ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-700 text-white border-slate-700'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Status Pengiriman</label>
                <select value={outcomeDeliveryStatus} onChange={(e) => setOutcomeDeliveryStatus(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white">
                  <option value="PENDING">PENDING</option>
                  <option value="SHIPPED">SHIPPED</option>
                  <option value="DELIVERED">DELIVERED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Hasil</label>
                <textarea rows={2} value={outcomeNotes} onChange={(e) => setOutcomeNotes(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setOutcomeTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer">Batal</button>
              <button disabled={outcomeSmpMut.isPending} onClick={() => outcomeSmpMut.mutate()} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                {outcomeSmpMut.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Hasil</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteSdaTarget)}
        title="Hapus Laporan SDA"
        message={`Yakin ingin menghapus SDA ${deleteSdaTarget?.activityNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteSdaMut.isPending}
        onCancel={() => setDeleteSdaTarget(null)}
        onConfirm={() => deleteSdaTarget && deleteSdaMut.mutate(deleteSdaTarget.id)}
      />

      <ConfirmActionModal
        isOpen={Boolean(deleteSmpTarget)}
        title="Hapus Permintaan"
        message={`Yakin ingin menghapus ${deleteSmpTarget?.requestNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteSmpMut.isPending}
        onCancel={() => setDeleteSmpTarget(null)}
        onConfirm={() => deleteSmpTarget && deleteSmpMut.mutate(deleteSmpTarget.id)}
      />
    </div>
  );
};
