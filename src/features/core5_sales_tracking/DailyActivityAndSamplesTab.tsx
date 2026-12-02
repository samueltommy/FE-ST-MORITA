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
  Trophy,
  Loader2,
  Search,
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
  getSampleWinLoseReportApi,
  createSampleRequestApi,
  updateSampleRequestApi,
  approveSampleRequestApi,
  updateSampleOutcomeApi,
  deleteSampleRequestApi,
  listSalesDropdownEmployeesApi,
  listSalesDropdownCustomersApi,
  listSalesDropdownItemsApi,
  extractSalesErrorMessage,
  AttendanceStatus,
  SalesDailyActivityPayload,
  SalesDailyActivityRecord,
  SampleRequestPayload,
  SampleRequestRecord,
  SampleOutcome,
} from '../../services/salesService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import {
  EXCEL_CELL,
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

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

const emptySampleDraft = (): SampleRequestPayload => ({
  salesPersonId: '',
  customerId: '',
  customerName: '',
  contactPerson: '',
  contactPhone: '',
  itemId: '',
  productName: '',
  specificationNotes: '',
  qtyRequested: 1,
  unit: 'Roll',
  requestDate: todayStr(),
  neededDate: '',
  purpose: '',
  estimatedPotentialValue: 0,
  notes: '',
});

export const DailyActivityAndSamplesTab: React.FC<{ initialSection?: 'sda' | 'samples' }> = ({
  initialSection = 'sda',
}) => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canMutateSda = isSuperAdmin || isExecutive || userDivision === 'SALES';
  const canMutateSample = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'RND';
  const canApproveSample =
    isSuperAdmin || isExecutive || (isAdminBidang && (userDivision === 'SALES' || userDivision === 'RND'));

  const [section, setSection] = useState<'sda' | 'samples'>(initialSection);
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

  // Sample Filters & Form
  const [smpPage, setSmpPage] = useState(1);
  const [smpSearch, setSmpSearch] = useState('');
  const [smpApprovalFilter, setSmpApprovalFilter] = useState('ALL');
  const [smpOutcomeFilter, setSmpOutcomeFilter] = useState('ALL');
  const [smpFormOpen, setSmpFormOpen] = useState(false);
  const [editingSmpId, setEditingSmpId] = useState<string | null>(null);
  const [editingSmpNum, setEditingSmpNum] = useState<string>('AUTO-SMP');
  const [smpDraft, setSmpDraft] = useState<SampleRequestPayload>(emptySampleDraft);
  const [deleteSmpTarget, setDeleteSmpTarget] = useState<SampleRequestRecord | null>(null);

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
  });

  const { data: smpRes, isLoading: smpLoading } = useQuery({
    queryKey: ['salesSampleRequests', smpPage, smpSearch, smpApprovalFilter, smpOutcomeFilter],
    queryFn: () =>
      listSampleRequestsApi({
        page: smpPage,
        limit: 20,
        search: smpSearch || undefined,
        approvalStatus: smpApprovalFilter,
        sampleOutcome: smpOutcomeFilter,
      }),
  });
  const samples = smpRes?.data || [];
  const smpTotalPages = smpRes?.meta?.totalPages || smpRes?.meta?.total_pages || 1;
  const smpTotalItems = smpRes?.meta?.totalItems ?? smpRes?.meta?.total;

  const { data: smpReport } = useQuery({
    queryKey: ['salesSampleWinLoseReport'],
    queryFn: () => getSampleWinLoseReportApi({}),
  });

  const { data: salesEmployees = [] } = useQuery({
    queryKey: ['salesDropdownEmployees'],
    queryFn: listSalesDropdownEmployeesApi,
  });
  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomers'],
    queryFn: listSalesDropdownCustomersApi,
  });
  const { data: items = [] } = useQuery({
    queryKey: ['salesDropdownItems'],
    queryFn: listSalesDropdownItemsApi,
  });

  const invalidateSda = () => {
    queryClient.invalidateQueries({ queryKey: ['salesDailyActivities'] });
    queryClient.invalidateQueries({ queryKey: ['salesDailyActivitiesSummary'] });
  };
  const invalidateSamples = () => {
    queryClient.invalidateQueries({ queryKey: ['salesSampleRequests'] });
    queryClient.invalidateQueries({ queryKey: ['salesSampleWinLoseReport'] });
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
      const payload: SampleRequestPayload = {
        ...smpDraft,
        salesPersonId: smpDraft.salesPersonId || undefined,
        customerId: smpDraft.customerId || null,
        itemId: smpDraft.itemId || null,
        neededDate: smpDraft.neededDate || null,
      };
      if (editingSmpId) return updateSampleRequestApi(editingSmpId, payload);
      return createSampleRequestApi(payload);
    },
    onSuccess: () => {
      toast.success(editingSmpId ? 'Pengajuan sampel diperbarui' : 'Pengajuan sampel berhasil dibuat');
      invalidateSamples();
      setSmpFormOpen(false);
      setEditingSmpId(null);
      setSmpDraft(emptySampleDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan pengajuan sampel')),
  });

  const approveSmpMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) => approveSampleRequestApi(id, action),
    onSuccess: () => {
      toast.success('Status approval sampel diperbarui');
      invalidateSamples();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal memproses approval sampel')),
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
      toast.success('Pengajuan sampel dihapus');
      invalidateSamples();
      setDeleteSmpTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus pengajuan sampel')),
  });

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
      salesPersonId: s.salesPersonId,
      customerId: s.customerId || '',
      customerName: s.customerName,
      contactPerson: s.contactPerson || '',
      contactPhone: s.contactPhone || '',
      itemId: s.itemId || '',
      productName: s.productName,
      specificationNotes: s.specificationNotes || '',
      qtyRequested: s.qtyRequested,
      unit: s.unit,
      requestDate: s.requestDate,
      neededDate: s.neededDate || '',
      purpose: s.purpose || '',
      estimatedPotentialValue: s.estimatedPotentialValue,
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
    { key: 'requestNumber', header: 'No. Sampel', mono: true, getValue: (s) => s.requestNumber },
    { key: 'requestDate', header: 'Tgl Pengajuan', mono: true, getValue: (s) => s.requestDate },
    { key: 'neededDate', header: 'Tgl Dibutuhkan', mono: true, getValue: (s) => s.neededDate || '-' },
    { key: 'customerName', header: 'Customer', minWidth: 'min-w-[180px]', getValue: (s) => s.customerName },
    { key: 'salesPersonName', header: 'Sales Person', getValue: (s) => s.salesPersonName || '-' },
    { key: 'productName', header: 'Produk Sampel', minWidth: 'min-w-[180px]', getValue: (s) => s.productName },
    { key: 'qty', header: 'Qty', align: 'right', mono: true, getValue: (s) => `${s.qtyRequested} ${s.unit}` },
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
    { key: 'deliveryStatus', header: 'Pengiriman', align: 'center', getValue: (s) => s.deliveryStatus },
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
    { key: 'purpose', header: 'Tujuan', minWidth: 'min-w-[160px]', getValue: (s) => s.purpose || '-' },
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

  // Full-page Worksheet: SDA Form
  if (sdaFormOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => { setSdaFormOpen(false); setEditingSdaId(null); }}
        docTitle={editingSdaId ? editingSdaNum : 'AUTO-SDA'}
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{editingSdaId ? 'EDIT SDA' : 'BARU'}</span>}
        formCode="FORM SALES DAILY ACTIVITY / SDA (6.2)"
        sheetTitle={editingSdaId ? `Edit Laporan SDA — ${editingSdaNum}` : 'Input Laporan Sales Daily Activity (SDA)'}
        modeHint="Worksheet Kinerja Harian Tim Sales"
        actions={
          <>
            <button type="button" onClick={() => { setSdaFormOpen(false); setEditingSdaId(null); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button type="button" disabled={saveSdaMut.isPending} onClick={() => saveSdaMut.mutate()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer">
              {saveSdaMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan SDA</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Tanggal Aktivitas *</td>
                <td className={EXCEL_CELL.value}><input type="date" value={sdaDraft.activityDate} onChange={(e) => setSdaDraft({ ...sdaDraft, activityDate: e.target.value })} className={EXCEL_CELL.input} /></td>
                <td className={`${EXCEL_CELL.label} w-48`}>Sales Person</td>
                <td className={EXCEL_CELL.value}>
                  <select value={sdaDraft.employeeId || ''} onChange={(e) => setSdaDraft({ ...sdaDraft, employeeId: e.target.value })} className={EXCEL_CELL.input}>
                    <option value="">(Otomatis User Login)</option>
                    {salesEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Status Kehadiran *</td>
                <td className={EXCEL_CELL.value}>
                  <select value={sdaDraft.attendanceStatus} onChange={(e) => setSdaDraft({ ...sdaDraft, attendanceStatus: e.target.value as AttendanceStatus })} className={`${EXCEL_CELL.input} font-bold`}>
                    {ATTENDANCE_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </td>
                <td className={EXCEL_CELL.label}>Customer Utama</td>
                <td className={EXCEL_CELL.value}>
                  <select value={sdaDraft.customerId || ''} onChange={(e) => setSdaDraft({ ...sdaDraft, customerId: e.target.value })} className={EXCEL_CELL.input}>
                    <option value="">-- Umum / Multi Customer --</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Target Sales (IDR)</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={sdaDraft.targetSalesAmount} onChange={(e) => setSdaDraft({ ...sdaDraft, targetSalesAmount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} /></td>
                <td className={EXCEL_CELL.label}>Actual Sales (IDR)</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={sdaDraft.actualSalesAmount} onChange={(e) => setSdaDraft({ ...sdaDraft, actualSalesAmount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right font-bold text-emerald-700`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Jumlah Visiting</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={sdaDraft.visitingCount} onChange={(e) => setSdaDraft({ ...sdaDraft, visitingCount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} /></td>
                <td className={EXCEL_CELL.label}>Jumlah Calling</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={sdaDraft.callingCount} onChange={(e) => setSdaDraft({ ...sdaDraft, callingCount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Quotation Dibuat</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={sdaDraft.quotationCount} onChange={(e) => setSdaDraft({ ...sdaDraft, quotationCount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} /></td>
                <td className={EXCEL_CELL.label}>New Company</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={sdaDraft.newCompanyCount} onChange={(e) => setSdaDraft({ ...sdaDraft, newCompanyCount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Catatan Aktivitas</td>
                <td className={EXCEL_CELL.value} colSpan={3}><textarea rows={3} value={sdaDraft.notes || ''} onChange={(e) => setSdaDraft({ ...sdaDraft, notes: e.target.value })} className={EXCEL_CELL.input} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </ExcelWorksheetShell>
    );
  }

  // Full-page Worksheet: Sample Request Form
  if (smpFormOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => { setSmpFormOpen(false); setEditingSmpId(null); }}
        docTitle={editingSmpId ? editingSmpNum : 'AUTO-SMP'}
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{editingSmpId ? 'EDIT SAMPEL' : 'BARU'}</span>}
        formCode="FORM PENGAJUAN SAMPEL PRODUK (6.2)"
        sheetTitle={editingSmpId ? `Edit Pengajuan Sampel — ${editingSmpNum}` : 'Form Pengajuan Sampel Produk Baru'}
        modeHint="Worksheet Permintaan Sampel"
        actions={
          <>
            <button type="button" onClick={() => { setSmpFormOpen(false); setEditingSmpId(null); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              disabled={saveSmpMut.isPending}
              onClick={() => {
                if (!smpDraft.customerName.trim() || !smpDraft.productName.trim()) return toast.error('Nama Customer dan Produk Sampel wajib diisi');
                saveSmpMut.mutate();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
            >
              {saveSmpMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Pengajuan</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Customer (Master)</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={smpDraft.customerId || ''}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const c = customers.find((x) => x.id === cid);
                      setSmpDraft({ ...smpDraft, customerId: cid, customerName: c?.name || smpDraft.customerName });
                    }}
                    className={EXCEL_CELL.input}
                  >
                    <option value="">-- Prospek Baru / Manual --</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
                <td className={`${EXCEL_CELL.label} w-48`}>Nama Customer / Prospek *</td>
                <td className={EXCEL_CELL.value}><input type="text" value={smpDraft.customerName} onChange={(e) => setSmpDraft({ ...smpDraft, customerName: e.target.value })} className={`${EXCEL_CELL.input} font-bold`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Item Master (Opsional)</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={smpDraft.itemId || ''}
                    onChange={(e) => {
                      const iid = e.target.value;
                      const it = items.find((x) => x.id === iid);
                      setSmpDraft({ ...smpDraft, itemId: iid, productName: it?.name || smpDraft.productName, unit: it?.unit || smpDraft.unit });
                    }}
                    className={EXCEL_CELL.input}
                  >
                    <option value="">-- Sampel Custom --</option>
                    {items.map((it) => <option key={it.id} value={it.id}>[{it.code}] {it.name}</option>)}
                  </select>
                </td>
                <td className={EXCEL_CELL.label}>Nama Produk Sampel *</td>
                <td className={EXCEL_CELL.value}><input type="text" value={smpDraft.productName} onChange={(e) => setSmpDraft({ ...smpDraft, productName: e.target.value })} className={`${EXCEL_CELL.input} font-bold`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Qty &amp; Satuan</td>
                <td className={EXCEL_CELL.value}>
                  <div className="flex divide-x divide-slate-200">
                    <input type="number" min={0.01} step="any" value={smpDraft.qtyRequested} onChange={(e) => setSmpDraft({ ...smpDraft, qtyRequested: Number(e.target.value) || 1 })} className={`${EXCEL_CELL.input} font-mono text-right`} />
                    <input type="text" value={smpDraft.unit} onChange={(e) => setSmpDraft({ ...smpDraft, unit: e.target.value })} className="w-28 px-3 py-2.5 text-sm focus:outline-none" />
                  </div>
                </td>
                <td className={EXCEL_CELL.label}>Estimasi Nilai Potensial</td>
                <td className={EXCEL_CELL.value}><input type="number" min={0} value={smpDraft.estimatedPotentialValue || 0} onChange={(e) => setSmpDraft({ ...smpDraft, estimatedPotentialValue: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right font-bold`} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Tanggal Dibutuhkan</td>
                <td className={EXCEL_CELL.value}><input type="date" value={smpDraft.neededDate || ''} onChange={(e) => setSmpDraft({ ...smpDraft, neededDate: e.target.value })} className={EXCEL_CELL.input} /></td>
                <td className={EXCEL_CELL.label}>PIC Customer</td>
                <td className={EXCEL_CELL.value}><input type="text" value={smpDraft.contactPerson || ''} onChange={(e) => setSmpDraft({ ...smpDraft, contactPerson: e.target.value })} className={EXCEL_CELL.input} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Spesifikasi Teknis</td>
                <td className={EXCEL_CELL.value} colSpan={3}><input type="text" value={smpDraft.specificationNotes || ''} onChange={(e) => setSmpDraft({ ...smpDraft, specificationNotes: e.target.value })} placeholder="Lebar, ketebalan, suhu tahan panas..." className={EXCEL_CELL.input} /></td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Tujuan Pengujian</td>
                <td className={EXCEL_CELL.value} colSpan={3}><textarea rows={2} value={smpDraft.purpose || ''} onChange={(e) => setSmpDraft({ ...smpDraft, purpose: e.target.value })} className={EXCEL_CELL.input} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher + Excel Toggle */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSection('sda')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer ${
              section === 'sda' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Sales Daily Activity (SDA) &amp; Cetak</span>
          </button>
          <button
            onClick={() => setSection('samples')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer ${
              section === 'samples' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FlaskConical className="w-4 h-4" />
            <span>Form Sampel, Approval &amp; Report Win/Lose</span>
          </button>
        </div>

        <ExcelViewToggle
          value={tableStyle}
          onChange={setTableStyle}
          onExport={() =>
            section === 'sda'
              ? exportExcelCsv('sales-daily-activities', sdaExcelColumns.filter((c) => c.key !== 'actions'), sdaRows)
              : exportExcelCsv('sales-sample-requests', smpExcelColumns.filter((c) => c.key !== 'actions'), samples)
          }
          exportDisabled={section === 'sda' ? sdaRows.length === 0 : samples.length === 0}
        />
      </div>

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

      {/* SECTION B: SAMPLES */}
      {section === 'samples' && (
        <div className="space-y-4">
          {smpReport && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">Total Sampel</div>
                <div className="text-base font-black font-mono text-slate-900 mt-1">{smpReport.totalSamples}</div>
              </div>
              <div className="bg-white rounded-xl border border-emerald-200 bg-emerald-50/30 p-3.5">
                <div className="text-[11px] font-bold text-emerald-700">WIN</div>
                <div className="text-base font-black font-mono text-emerald-700 mt-1">{smpReport.winCount}</div>
              </div>
              <div className="bg-white rounded-xl border border-rose-200 bg-rose-50/30 p-3.5">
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
                <input type="text" value={smpSearch} onChange={(e) => { setSmpSearch(e.target.value); setSmpPage(1); }} placeholder="Cari no sampel / customer / produk..." className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300" />
              </div>
              <select value={smpApprovalFilter} onChange={(e) => setSmpApprovalFilter(e.target.value)} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Approval</option>
                <option value="PENDING">PENDING</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
              <select value={smpOutcomeFilter} onChange={(e) => setSmpOutcomeFilter(e.target.value)} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Outcome</option>
                <option value="PENDING">PENDING</option>
                <option value="WIN">WIN</option>
                <option value="LOSE">LOSE</option>
              </select>
            </div>
            {canMutateSample && (
              <button
                onClick={() => { setEditingSmpId(null); setEditingSmpNum('AUTO-SMP'); setSmpDraft(emptySampleDraft()); setSmpFormOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Ajukan Sampel Baru
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Pengajuan Sampel (Win/Lose) — Tabel Excel"
              columns={smpExcelColumns}
              rows={samples}
              rowKey={(s) => s.id}
              isLoading={smpLoading}
              emptyText="Belum ada data pengajuan sampel."
              onRowClick={canMutateSample ? openEditSample : undefined}
              footerLabel="TOTAL"
              pagination={{
                page: smpPage,
                totalPages: smpTotalPages,
                totalItems: smpTotalItems,
                unitLabel: 'sampel',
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
                      <th className="px-3.5 py-2.5 border-r border-slate-200">No. Sampel &amp; Tgl</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Customer &amp; Sales</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Produk &amp; Qty</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Nilai Potensial</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Approval</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Outcome</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {smpLoading ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat pengajuan sampel...</td></tr>
                    ) : samples.length === 0 ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400">Belum ada data pengajuan sampel.</td></tr>
                    ) : (
                      samples.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-blue-700">{s.requestNumber}</div>
                            <div className="text-xs text-slate-500">{s.requestDate}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{s.customerName}</div>
                            <div className="text-xs text-slate-500">Sales: {s.salesPersonName}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-medium text-slate-800">{s.productName}</div>
                            <div className="text-xs text-slate-500 font-mono">{s.qtyRequested} {s.unit}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold whitespace-nowrap">{formatIDR(s.estimatedPotentialValue)}</td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${s.approvalStatus === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : s.approvalStatus === 'REJECTED' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                              {s.approvalStatus}
                            </span>
                            {canApproveSample && s.approvalStatus === 'PENDING' && (
                              <div className="flex justify-center gap-1">
                                <button onClick={() => approveSmpMut.mutate({ id: s.id, action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">Approve</button>
                                <button onClick={() => approveSmpMut.mutate({ id: s.id, action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Reject</button>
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

      {/* Outcome Win/Lose Modal */}
      {outcomeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-600" /> Update Outcome Sampel (Win / Lose)
              </h3>
              <button onClick={() => setOutcomeTarget(null)} className="p-1 text-slate-400"><X className="w-4 h-4" /></button>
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
              <button onClick={() => setOutcomeTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">Batal</button>
              <button disabled={outcomeSmpMut.isPending} onClick={() => outcomeSmpMut.mutate()} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5">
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
        title="Hapus Pengajuan Sampel"
        message={`Yakin ingin menghapus pengajuan sampel ${deleteSmpTarget?.requestNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteSmpMut.isPending}
        onCancel={() => setDeleteSmpTarget(null)}
        onConfirm={() => deleteSmpTarget && deleteSmpMut.mutate(deleteSmpTarget.id)}
      />
    </div>
  );
};
