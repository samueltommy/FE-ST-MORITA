import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  History,
  Link2,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AttendanceBatchRecord,
  AttendanceDailyLogRecord,
  AttendanceLocation,
  AttendanceMonthlyRecapRow,
  AttendanceUploadResult,
  deleteAttendanceBatchApi,
  getAttendanceBatchesApi,
  getAttendanceDailyLogsApi,
  getAttendanceMonthlyRecapApi,
  getHrdTeamMembersApi,
  linkAttendanceEmployeeApi,
  printHrdReport,
  syncAttendanceFormsApi,
  updateAttendanceDailyLogApi,
  uploadAttendanceFilesApi,
} from '../../services/hrdService';
import { useRBAC } from '../../hooks/useRBAC';
import { OFFICIAL_DIVISIONS } from '../../types';
import { ActionModal } from '../../components/shared/ActionModal';
import { ConfirmActionModal } from './ConfirmActionModal';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';
import {
  CalendarEventItem,
  MonthlyCalendarView,
} from '../../components/shared/MonthlyCalendarView';

const DAILY_STATUS_META: Record<string, { label: string; cls: string }> = {
  PRESENT: {
    label: 'Hadir',
    cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  BUSINESS_TRIP: {
    label: 'Hadir (Visit Luar Kota)',
    cls: 'bg-blue-100 text-blue-800 border border-blue-200',
  },
  DAY_OFF_SWAP: {
    label: 'Tukar Hari Lembur',
    cls: 'bg-teal-100 text-teal-800 border border-teal-200',
  },
  LATE: {
    label: 'Terlambat',
    cls: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
  SINGLE_TAP: {
    label: '1x Tap',
    cls: 'bg-orange-100 text-orange-800 border border-orange-200',
  },
  LEAVE: {
    label: 'Cuti',
    cls: 'bg-purple-100 text-purple-800 border border-purple-200',
  },
  SICK: {
    label: 'Sakit',
    cls: 'bg-rose-100 text-rose-800 border border-rose-200',
  },
  PERMIT: {
    label: 'Izin',
    cls: 'bg-slate-200 text-slate-700 border border-slate-300',
  },
  ABSENT: {
    label: 'Alpa',
    cls: 'bg-slate-200 text-slate-700 border border-slate-300',
  },
};

export const AttendanceRecapTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canManageAttendance = isSuperAdmin || isExecutive || userDivision === 'HRD';

  const now = new Date();
  const [subTab, setSubTab] = useState<'recap' | 'batches'>('recap');
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  // Filter Rekap Bulanan
  const [selectedPeriod, setSelectedPeriod] = useState<string>(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  );
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Upload Panel State
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadLocation, setUploadLocation] = useState<AttendanceLocation>('AUTO');
  const [uploadPeriodYear, setUploadPeriodYear] = useState<string>('');
  const [uploadPeriodMonth, setUploadPeriodMonth] = useState<string>('');
  const [workStartTime, setWorkStartTime] = useState('08:00');
  const [workEndTime, setWorkEndTime] = useState('17:00');
  const [isDragging, setIsDragging] = useState(false);
  const [lastUploadResult, setLastUploadResult] = useState<AttendanceUploadResult | null>(null);

  // Detail Log Harian Modal
  const [detailRow, setDetailRow] = useState<AttendanceMonthlyRecapRow | null>(null);
  const [dailyViewMode, setDailyViewMode] = useState<'calendar' | 'table'>('calendar');

  // Koreksi Log Harian Modal
  const [editingLog, setEditingLog] = useState<AttendanceDailyLogRecord | null>(null);
  const [logForm, setLogForm] = useState({
    checkIn: '',
    checkOut: '',
    attendanceStatus: 'PRESENT',
    lateMinutes: 0,
    notes: '',
  });

  // Tautkan Karyawan Modal
  const [linkingRawName, setLinkingRawName] = useState<string | null>(null);
  const [selectedLinkEmpId, setSelectedLinkEmpId] = useState('');
  const [linkEmpSearch, setLinkEmpSearch] = useState('');

  // Hapus Batch Confirm
  const [deleteBatchTarget, setDeleteBatchTarget] = useState<AttendanceBatchRecord | null>(null);

  const [periodYear, periodMonth] = React.useMemo(() => {
    const [y, m] = selectedPeriod.split('-').map(Number);
    return [y || now.getFullYear(), m || now.getMonth() + 1];
  }, [selectedPeriod, now]);

  const { data: recap, isLoading: loadingRecap } = useQuery({
    queryKey: [
      'hrdAttendanceMonthlyRecap',
      periodYear,
      periodMonth,
      locationFilter,
      deptFilter,
      search,
    ],
    queryFn: () =>
      getAttendanceMonthlyRecapApi({
        year: periodYear,
        month: periodMonth,
        sourceLocation: locationFilter,
        department: deptFilter,
        search: search || undefined,
      }),
  });

  // Jika periode saat ini kosong namun availablePeriods punya data, otomatis arahkan ke periode terbaru yang tersedia saat pertama kali muat
  const [autoSyncedPeriod, setAutoSyncedPeriod] = useState(false);
  useEffect(() => {
    if (
      !autoSyncedPeriod &&
      recap &&
      recap.rows.length === 0 &&
      recap.availablePeriods.length > 0 &&
      !recap.availablePeriods.includes(selectedPeriod)
    ) {
      setSelectedPeriod(recap.availablePeriods[0]);
      setAutoSyncedPeriod(true);
    }
  }, [recap, selectedPeriod, autoSyncedPeriod]);

  const { data: batches = [], isLoading: loadingBatches } = useQuery({
    queryKey: ['hrdAttendanceBatches'],
    queryFn: getAttendanceBatchesApi,
    enabled: subTab === 'batches' || canManageAttendance,
  });

  const { data: dailyLogs = [], isLoading: loadingDailyLogs } = useQuery({
    queryKey: [
      'hrdAttendanceDailyLogs',
      periodYear,
      periodMonth,
      detailRow?.employeeId,
      detailRow?.rawName,
    ],
    queryFn: () =>
      getAttendanceDailyLogsApi({
        year: periodYear,
        month: periodMonth,
        employeeId: detailRow?.employeeId || undefined,
        rawName: !detailRow?.employeeId ? detailRow?.rawName || detailRow?.employeeName : undefined,
      }),
    enabled: !!detailRow,
  });

  const { data: teamRes } = useQuery({
    queryKey: ['hrdTeamMembers', 'attendanceLink'],
    queryFn: () => getHrdTeamMembersApi(),
    enabled: !!linkingRawName,
    staleTime: 30_000,
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['hrdAttendanceMonthlyRecap'] });
    queryClient.invalidateQueries({ queryKey: ['hrdAttendanceBatches'] });
    queryClient.invalidateQueries({ queryKey: ['hrdAttendanceDailyLogs'] });
  };

  const uploadMutation = useMutation({
    mutationFn: () =>
      uploadAttendanceFilesApi(uploadFiles, {
        sourceLocation: uploadLocation,
        periodYear: uploadPeriodYear ? Number(uploadPeriodYear) : undefined,
        periodMonth: uploadPeriodMonth ? Number(uploadPeriodMonth) : undefined,
        workStartTime: workStartTime || undefined,
        workEndTime: workEndTime || undefined,
      }),
    onSuccess: (res) => {
      setLastUploadResult(res);
      setUploadFiles([]);
      toast.success(
        res.message ||
          `Berhasil membaca ${res.totalRawLogs} log absensi (${res.totalDailyRecords} rekap harian tersimpan).`
      );
      if (res.periodsDetected.length > 0) {
        setSelectedPeriod(res.periodsDetected[0]);
      }
      refreshAll();
    },
  });

  const updateLogMutation = useMutation({
    mutationFn: ({
      logId,
      payload,
    }: {
      logId: string;
      payload: {
        checkIn?: string;
        checkOut?: string;
        attendanceStatus?: string;
        lateMinutes?: number;
        notes?: string;
      };
    }) => updateAttendanceDailyLogApi(logId, payload),
    onSuccess: () => {
      toast.success('Log absensi harian berhasil dikoreksi');
      refreshAll();
      setEditingLog(null);
    },
  });

  const linkMutation = useMutation({
    mutationFn: ({ rawName, employeeId }: { rawName: string; employeeId: string }) =>
      linkAttendanceEmployeeApi(rawName, employeeId),
    onSuccess: () => {
      toast.success('Nama mesin absensi berhasil ditautkan ke Database Karyawan');
      refreshAll();
      setLinkingRawName(null);
      setSelectedLinkEmpId('');
    },
  });

  const deleteBatchMutation = useMutation({
    mutationFn: (batchId: string) => deleteAttendanceBatchApi(batchId),
    onSuccess: () => {
      toast.success('Batch upload absensi berhasil dihapus');
      refreshAll();
      setDeleteBatchTarget(null);
    },
  });

  const syncFormsMutation = useMutation({
    mutationFn: () =>
      syncAttendanceFormsApi({
        year: periodYear,
        month: periodMonth,
      }),
    onSuccess: (res) => {
      toast.success(
        res.message ||
          `Sinkronisasi Cuti, Sakit/Izin & Visit Luar Kota periode ${selectedPeriod} berhasil.`
      );
      refreshAll();
    },
  });

  const handleFilesSelected = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    if (arr.length === 0) return;
    setUploadFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const next = [...prev];
      arr.forEach((f) => {
        if (!existingNames.has(`${f.name}-${f.size}`)) next.push(f);
      });
      return next;
    });
  };

  const rows = recap?.rows || [];
  const summary = recap?.summary || {
    totalEmployees: 0,
    avgPresentDays: 0,
    totalLateDays: 0,
    totalSingleTapDays: 0,
    totalOvertimeHours: 0,
  };

  const availablePeriods = React.useMemo(() => {
    const set = new Set<string>(recap?.availablePeriods || []);
    set.add(selectedPeriod);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [recap?.availablePeriods, selectedPeriod]);

  const recapExcelDataColumns: ExcelColumn<AttendanceMonthlyRecapRow>[] = [
    {
      key: 'employeeNik',
      header: 'NIK',
      mono: true,
      getValue: (r) => r.employeeNik || '-',
    },
    {
      key: 'employeeName',
      header: 'Nama Karyawan',
      minWidth: 'min-w-[180px]',
      getValue: (r) => r.employeeName,
      render: (r) => (
        <div>
          <div className="font-bold text-slate-900">{r.employeeName}</div>
          {!r.isMatched && (
            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-bold">
              Belum Tertaut
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Divisi',
      getValue: (r) => r.department || '-',
    },
    {
      key: 'sourceLocation',
      header: 'Lokasi Mesin',
      getValue: (r) => r.sourceLocation || '-',
    },
    {
      key: 'presentDays',
      header: 'Hadir',
      align: 'right',
      mono: true,
      getValue: (r) => r.presentDays,
      render: (r) => (
        <div className="text-right">
          <div className="font-bold text-slate-900">{r.presentDays}</div>
          {r.businessTripDays > 0 && (
            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
              termasuk {r.businessTripDays} Visit
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'onTimeDays',
      header: 'Tepat Waktu',
      align: 'right',
      mono: true,
      getValue: (r) => r.onTimeDays,
    },
    {
      key: 'lateDays',
      header: 'Telat (Hr)',
      align: 'right',
      mono: true,
      getValue: (r) => r.lateDays,
    },
    {
      key: 'lateMinutesTotal',
      header: 'Telat (Mnt)',
      align: 'right',
      mono: true,
      getValue: (r) => r.lateMinutesTotal,
    },
    {
      key: 'singleTapDays',
      header: '1x Tap',
      align: 'right',
      mono: true,
      getValue: (r) => r.singleTapDays,
    },
    {
      key: 'totalWorkHours',
      header: 'Jam Kerja',
      align: 'right',
      mono: true,
      getValue: (r) => r.totalWorkHours,
    },
    {
      key: 'leaveDays',
      header: 'Cuti / Sakit / Izin',
      align: 'center',
      mono: true,
      getValue: (r) => `${r.leaveDays} / ${r.sickDays} / ${r.permitDays}`,
    },
    {
      key: 'dayOffSwapDays',
      header: 'Tukar Hari',
      align: 'right',
      mono: true,
      getValue: (r) => r.dayOffSwapDays,
      render: (r) =>
        r.dayOffSwapDays > 0 ? (
          <span className="inline-block px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-bold">
            {r.dayOffSwapDays} hr
          </span>
        ) : (
          <span className="text-slate-400">0</span>
        ),
    },
    {
      key: 'overtimeHoursApproved',
      header: 'Lembur (Jam)',
      align: 'right',
      mono: true,
      getValue: (r) => r.overtimeHoursApproved,
      render: (r) => (
        <div className="text-right">
          <div className="font-bold text-indigo-700">{r.overtimeHoursApproved} jam</div>
          {r.overtimeHoursApproved > 0 && (
            <div className="text-[10px] text-slate-500">
              Uang: {r.overtimeHoursPaid} • Ganti: {r.overtimeHoursTimeOff}
            </div>
          )}
        </div>
      ),
    },
  ];

  const recapExcelColumns: ExcelColumn<AttendanceMonthlyRecapRow>[] = [
    ...recapExcelDataColumns,
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => (
        <div
          className="inline-flex items-center gap-1 whitespace-nowrap"
          onClick={(e) => e.stopPropagation()}
        >
          {!r.isMatched && canManageAttendance && (
            <button
              type="button"
              onClick={() => {
                setLinkingRawName(r.rawName || r.employeeName);
                setSelectedLinkEmpId('');
                setLinkEmpSearch('');
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
            >
              <Link2 className="w-3 h-3" /> Tautkan
            </button>
          )}
          <button
            type="button"
            onClick={() => setDetailRow(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" /> Log Harian
          </button>
        </div>
      ),
    },
  ];

  const filteredLinkMembers = (teamRes?.members || []).filter((m) => {
    const q = linkEmpSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.fullName.toLowerCase().includes(q) ||
      m.nik.toLowerCase().includes(q) ||
      m.department.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSubTab('recap')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer ${
              subTab === 'recap'
                ? 'bg-violet-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Rekap Absensi Per Bulan</span>
          </button>
          <button
            onClick={() => setSubTab('batches')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer ${
              subTab === 'batches'
                ? 'bg-violet-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Riwayat Upload File ({batches.length})</span>
          </button>
        </div>

        {subTab === 'recap' && (
          <div className="flex flex-wrap items-center gap-2">
            {canManageAttendance && (
              <button
                type="button"
                disabled={syncFormsMutation.isPending}
                onClick={() => syncFormsMutation.mutate()}
                className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                title="Sinkronkan ulang seluruh pengajuan Cuti, Sakit/Izin, dan Visit Luar Kota yang sudah disetujui ke rekap absensi periode ini"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncFormsMutation.isPending ? 'animate-spin' : ''}`}
                />
                <span>
                  {syncFormsMutation.isPending
                    ? 'Menyinkronkan...'
                    : 'Sinkronkan Cuti, Visit & Tukar Hari'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                printHrdReport(
                  `/hrd/attendance/monthly-recap/print?year=${periodYear}&month=${periodMonth}`
                ).catch((e) => toast.error(e.message))
              }
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Rekap Bulanan</span>
            </button>
          </div>
        )}
      </div>

      {/* PANEL UPLOAD FILE MESIN ABSENSI (Khusus HRD / L0 / L1) */}
      {canManageAttendance && subTab === 'recap' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Upload className="w-4 h-4 text-violet-600" />
                <span>Upload File Mesin Absensi Akhir Bulan (.xls, .xlsx, .txt, .csv)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mendukung unggah multi-file sekaligus (Absensi Cikarang, Delivery, dan Jakarta). Sistem otomatis membaca format mesin dan menyusun rekap per bulan.
              </p>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            className={`rounded-xl border-2 border-dashed p-4 transition-colors text-center ${
              isDragging
                ? 'border-violet-500 bg-violet-50/70'
                : 'border-slate-300 bg-slate-50/60 hover:border-violet-400'
            }`}
          >
            <label className="cursor-pointer inline-flex flex-col items-center gap-1">
              <span className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Pilih File Absensi (Bisa Banyak Sekaligus)
              </span>
              <span className="text-[11px] text-slate-500">
                atau seret & jatuhkan file .xls / .xlsx / .txt / .csv ke area ini
              </span>
              <input
                type="file"
                multiple
                accept=".xls,.xlsx,.txt,.csv"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            {uploadFiles.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {uploadFiles.map((f, idx) => (
                  <span
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-violet-200 text-xs font-semibold text-slate-800"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="max-w-[200px] truncate">{f.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setUploadFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-2.5">
            <div className="flex flex-wrap items-end gap-2.5 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Lokasi Mesin</label>
                <select
                  value={uploadLocation}
                  onChange={(e) => setUploadLocation(e.target.value as AttendanceLocation)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  <option value="AUTO">AUTO (Deteksi Otomatis)</option>
                  <option value="CIKARANG">CIKARANG</option>
                  <option value="DELIVERY">DELIVERY</option>
                  <option value="JAKARTA">JAKARTA</option>
                  <option value="OTHER">LAINNYA</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  Filter Tahun <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  type="number"
                  placeholder="Semua"
                  value={uploadPeriodYear}
                  onChange={(e) => setUploadPeriodYear(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  Filter Bulan <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <select
                  value={uploadPeriodMonth}
                  onChange={(e) => setUploadPeriodMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">Semua Bulan</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      Bulan {String(m).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jam Masuk</label>
                <input
                  type="time"
                  value={workStartTime}
                  onChange={(e) => setWorkStartTime(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jam Pulang</label>
                <input
                  type="time"
                  value={workEndTime}
                  onChange={(e) => setWorkEndTime(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={uploadFiles.length === 0 || uploadMutation.isPending}
              onClick={() => uploadMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {uploadMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {uploadMutation.isPending
                  ? 'Memproses File...'
                  : `Proses & Simpan Rekap (${uploadFiles.length} File)`}
              </span>
            </button>
          </div>

          {lastUploadResult && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>
                    Upload Selesai: {lastUploadResult.totalRawLogs} baris log terbaca •{' '}
                    {lastUploadResult.totalDailyRecords} rekap harian tersimpan
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLastUploadResult(null)}
                  className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {lastUploadResult.periodsDetected.length > 0 && (
                <div className="text-emerald-800">
                  Periode terdeteksi: <b>{lastUploadResult.periodsDetected.join(', ')}</b>
                </div>
              )}
              {(lastUploadResult.insertedCount !== undefined ||
                lastUploadResult.updatedCount !== undefined ||
                lastUploadResult.skippedDuplicatesCount !== undefined) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    Baru: {lastUploadResult.insertedCount ?? 0}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                    Diperbarui: {lastUploadResult.updatedCount ?? 0}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    Duplikat Dilewati: {lastUploadResult.skippedDuplicatesCount ?? 0}
                  </span>
                </div>
              )}
              {lastUploadResult.unmatchedNames.length > 0 && (
                <div className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  <b>{lastUploadResult.unmatchedNames.length} nama belum tertaut ke Database Karyawan:</b>{' '}
                  {lastUploadResult.unmatchedNames.join(', ')} — klik tombol <b>Tautkan</b> pada tabel di bawah.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'recap' && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Total Karyawan</span>
                <Users className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {summary.totalEmployees}
              </div>
              <div className="text-[11px] text-slate-500">Periode {selectedPeriod}</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Rata-rata Hadir</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                {summary.avgPresentDays} <span className="text-xs font-bold">hr</span>
              </div>
              <div className="text-[11px] text-slate-500">Per karyawan / bulan</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Total Terlambat</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-amber-700 mt-1">
                {summary.totalLateDays} <span className="text-xs font-bold">kejadian</span>
              </div>
              <div className="text-[11px] text-slate-500">Akumulasi keterlambatan</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>1x Tap (Perlu Cek)</span>
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-black text-rose-700 mt-1">
                {summary.totalSingleTapDays}
              </div>
              <div className="text-[11px] text-slate-500">Lupa absen masuk/pulang</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Lembur Disetujui</span>
                <Clock className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-black text-indigo-700 mt-1">
                {summary.totalOvertimeHours} <span className="text-xs font-bold">jam</span>
              </div>
              <div className="text-[11px] text-slate-500">Terverifikasi HRD</div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="px-3 py-2 rounded-xl border border-violet-300 bg-violet-50/50 text-sm font-bold text-violet-900 cursor-pointer"
              >
                {availablePeriods.map((p) => (
                  <option key={p} value={p}>
                    Periode: {p}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari NIK atau nama karyawan..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white cursor-pointer"
              >
                <option value="ALL">Semua Lokasi Mesin</option>
                <option value="CIKARANG">CIKARANG</option>
                <option value="DELIVERY">DELIVERY</option>
                <option value="JAKARTA">JAKARTA</option>
                <option value="OTHER">LAINNYA</option>
              </select>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white cursor-pointer"
              >
                <option value="ALL">Semua Divisi</option>
                {OFFICIAL_DIVISIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <ExcelViewToggle
              value={tableStyle}
              onChange={setTableStyle}
              onExport={() =>
                exportExcelCsv(
                  `rekap-absensi-${selectedPeriod}`,
                  recapExcelDataColumns,
                  rows
                )
              }
              exportDisabled={rows.length === 0}
            />
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title={`Rekap Absensi Bulanan (${selectedPeriod}) — Tampilan Excel`}
              subtitle="Klik baris untuk membuka detail log harian • Geser horizontal untuk melihat seluruh kolom"
              columns={recapExcelColumns}
              rows={rows}
              rowKey={(r, i) => r.employeeId || `${r.rawName || r.employeeName}-${i}`}
              isLoading={loadingRecap}
              emptyText="Belum ada data absensi untuk periode ini. Silakan upload file mesin absensi di atas."
              onRowClick={(r) => setDetailRow(r)}
            />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                    <th className="py-3 px-4 border-r border-slate-200">Karyawan & Divisi</th>
                    <th className="py-3 px-4 border-r border-slate-200">Lokasi</th>
                    <th className="py-3 px-4 text-center border-r border-slate-200">Hadir / Tepat</th>
                    <th className="py-3 px-4 text-center border-r border-slate-200">Telat & 1x Tap</th>
                    <th className="py-3 px-4 text-center border-r border-slate-200">Jam Kerja & Cuti</th>
                    <th className="py-3 px-4 text-center border-r border-slate-200">Lembur Disetujui</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {loadingRecap ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat rekap absensi...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        Belum ada data absensi untuk periode {selectedPeriod}.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, idx) => (
                      <tr
                        key={r.employeeId || `${r.rawName}-${idx}`}
                        onClick={() => setDetailRow(r)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 border-r border-slate-200">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900">{r.employeeName}</span>
                            {!r.isMatched && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-bold">
                                Belum Tertaut
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono">{r.employeeNik || '-'}</span> •{' '}
                            {r.department || '-'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 border-r border-slate-200 text-xs font-bold text-slate-700">
                          {r.sourceLocation || '-'}
                        </td>
                        <td className="py-3.5 px-4 text-center border-r border-slate-200 text-xs">
                          <div className="font-black text-slate-900">{r.presentDays} hari</div>
                          <div className="text-emerald-700">Tepat: {r.onTimeDays} hr</div>
                          {r.businessTripDays > 0 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
                              termasuk {r.businessTripDays} Visit
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center border-r border-slate-200 text-xs">
                          <div
                            className={
                              r.lateDays > 0 ? 'font-bold text-amber-700' : 'text-slate-500'
                            }
                          >
                            Telat: {r.lateDays} hr ({r.lateMinutesTotal} mnt)
                          </div>
                          {r.singleTapDays > 0 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                              1x Tap: {r.singleTapDays} hr
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center border-r border-slate-200 text-xs">
                          <div className="font-bold text-slate-800">{r.totalWorkHours} jam</div>
                          <div className="text-slate-500">
                            Cuti: {r.leaveDays} • Sakit: {r.sickDays}
                            {r.permitDays > 0 ? ` • Izin: ${r.permitDays}` : ''}
                          </div>
                          {r.dayOffSwapDays > 0 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-bold">
                              Tukar Hari: {r.dayOffSwapDays} hr
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center border-r border-slate-200 text-xs">
                          <div className="font-bold text-indigo-700">
                            {r.overtimeHoursApproved} jam
                          </div>
                          {r.overtimeHoursApproved > 0 && (
                            <div className="text-[10px] text-slate-500">
                              Uang: {r.overtimeHoursPaid} • Ganti: {r.overtimeHoursTimeOff}
                            </div>
                          )}
                        </td>
                        <td
                          className="py-3.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {!r.isMatched && canManageAttendance && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLinkingRawName(r.rawName || r.employeeName);
                                  setSelectedLinkEmpId('');
                                  setLinkEmpSearch('');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                              >
                                <Link2 className="w-3 h-3" /> Tautkan
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailRow(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              <Calendar className="w-3.5 h-3.5" /> Log Harian
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* TAB 2: RIWAYAT UPLOAD FILE */}
      {subTab === 'batches' && (
        <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                <th className="py-3 px-4 border-r border-slate-200">Nama File</th>
                <th className="py-3 px-4 border-r border-slate-200">Lokasi</th>
                <th className="py-3 px-4 border-r border-slate-200">Periode Terdeteksi</th>
                <th className="py-3 px-4 text-center border-r border-slate-200">Log & Rekap</th>
                <th className="py-3 px-4 border-r border-slate-200">Diunggah</th>
                {canManageAttendance && (
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loadingBatches ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat riwayat upload...
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Belum ada file absensi yang diunggah.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 border-r border-slate-200 font-bold text-slate-900">
                      {b.fileName}
                    </td>
                    <td className="py-3 px-4 border-r border-slate-200 text-xs font-bold text-slate-700">
                      {b.sourceLocation || '-'}
                    </td>
                    <td className="py-3 px-4 border-r border-slate-200 text-xs">
                      {(b.periodsDetected || []).join(', ') || '-'}
                    </td>
                    <td className="py-3 px-4 text-center border-r border-slate-200 text-xs">
                      <b>{b.totalRawLogs ?? 0}</b> log • <b>{b.totalDailyRecords ?? 0}</b> rekap harian
                    </td>
                    <td className="py-3 px-4 border-r border-slate-200 text-xs text-slate-500">
                      <div>{b.uploadedByName || '-'}</div>
                      <div>{b.createdAt ? b.createdAt.slice(0, 16).replace('T', ' ') : '-'}</div>
                    </td>
                    {canManageAttendance && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDeleteBatchTarget(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus Batch
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* POP-UP DETAIL LOG HARIAN PER KARYAWAN */}
      <ActionModal
        open={!!detailRow}
        title={`Log Absensi Harian — ${detailRow?.employeeName || ''}`}
        subtitle={`Periode ${selectedPeriod} • NIK: ${detailRow?.employeeNik || '-'} • Divisi: ${detailRow?.department || '-'}`}
        onClose={() => setDetailRow(null)}
        size="xl"
        footer={
          <button
            type="button"
            onClick={() => setDetailRow(null)}
            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Tutup
          </button>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setDailyViewMode('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  dailyViewMode === 'calendar'
                    ? 'bg-white text-violet-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" /> Tampilan Kalender
              </button>
              <button
                type="button"
                onClick={() => setDailyViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  dailyViewMode === 'table'
                    ? 'bg-white text-violet-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Tampilan Tabel
              </button>
            </div>
            {canManageAttendance && dailyViewMode === 'calendar' && (
              <span className="text-[11px] text-slate-500">
                Klik status pada tanggal untuk mengoreksi jam / status absensi
              </span>
            )}
          </div>

          {dailyViewMode === 'calendar' ? (
            loadingDailyLogs ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <Loader2 className="w-4 h-4 animate-spin inline mr-1.5" /> Memuat kalender kehadiran...
              </div>
            ) : (
              <MonthlyCalendarView
                compact
                title={`Kalender Kehadiran — ${detailRow?.employeeName || ''}`}
                controlledYear={periodYear}
                controlledMonth={periodMonth}
                events={dailyLogs.map<CalendarEventItem>((log) => {
                  const stMeta = DAILY_STATUS_META[log.attendanceStatus] || {
                    label: log.attendanceStatus,
                    cls: '',
                  };
                  const tone =
                    log.attendanceStatus === 'PRESENT'
                      ? 'emerald'
                      : log.attendanceStatus === 'BUSINESS_TRIP'
                        ? 'blue'
                        : log.attendanceStatus === 'DAY_OFF_SWAP'
                          ? 'teal'
                          : log.attendanceStatus === 'LATE'
                            ? 'amber'
                            : log.attendanceStatus === 'SINGLE_TAP'
                              ? 'rose'
                              : log.attendanceStatus === 'LEAVE'
                                ? 'purple'
                                : log.attendanceStatus === 'SICK'
                                  ? 'rose'
                                  : 'slate';
                  const timeStr =
                    log.attendanceStatus === 'BUSINESS_TRIP'
                      ? 'Visit Luar Kota'
                      : log.attendanceStatus === 'DAY_OFF_SWAP'
                        ? 'Tukar Hari Lembur'
                        : log.checkIn || log.checkOut
                          ? `${log.checkIn || '--:--'} - ${log.checkOut || '--:--'}`
                          : stMeta.label;
                  const subStr =
                    log.attendanceStatus === 'BUSINESS_TRIP' ||
                    log.attendanceStatus === 'DAY_OFF_SWAP' ||
                    log.attendanceStatus === 'LEAVE' ||
                    log.attendanceStatus === 'SICK' ||
                    log.attendanceStatus === 'PERMIT'
                      ? [log.sourceDocumentNumber, log.notes].filter(Boolean).join(' • ') || stMeta.label
                      : log.lateMinutes && log.lateMinutes > 0
                        ? `${stMeta.label} (${log.lateMinutes} mnt)`
                        : log.workHours !== null && log.workHours !== undefined
                          ? `${stMeta.label} • ${log.workHours} jam`
                          : stMeta.label;

                  return {
                    id: log.id,
                    startDate: log.attendanceDate,
                    title: timeStr,
                    subtitle: subStr,
                    tone,
                    onClick: canManageAttendance
                      ? () => {
                          setEditingLog(log);
                          setLogForm({
                            checkIn: log.checkIn || '',
                            checkOut: log.checkOut || '',
                            attendanceStatus: log.attendanceStatus || 'PRESENT',
                            lateMinutes: log.lateMinutes || 0,
                            notes: log.notes || '',
                          });
                        }
                      : undefined,
                  };
                })}
                legend={[
                  { label: 'Hadir', tone: 'emerald' },
                  { label: 'Visit Luar Kota (Hadir)', tone: 'blue' },
                  { label: 'Tukar Hari Lembur', tone: 'teal' },
                  { label: 'Terlambat', tone: 'amber' },
                  { label: '1x Tap / Sakit', tone: 'rose' },
                  { label: 'Cuti', tone: 'purple' },
                  { label: 'Izin / Alpa', tone: 'slate' },
                ]}
                emptyText="Tidak ada log kehadiran pada bulan ini."
              />
            )
          ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700 uppercase">
                <th className="py-2.5 px-3">Tanggal</th>
                <th className="py-2.5 px-3">Lokasi</th>
                <th className="py-2.5 px-3 text-center">Check-In</th>
                <th className="py-2.5 px-3 text-center">Check-Out</th>
                <th className="py-2.5 px-3 text-center">Tap</th>
                <th className="py-2.5 px-3 text-right">Durasi</th>
                <th className="py-2.5 px-3 text-right">Telat</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3">Keterangan / Dokumen</th>
                {canManageAttendance && <th className="py-2.5 px-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingDailyLogs ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-1.5" /> Memuat log harian...
                  </td>
                </tr>
              ) : dailyLogs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    Tidak ada log absensi harian pada periode ini.
                  </td>
                </tr>
              ) : (
                dailyLogs.map((log) => {
                  const stMeta = DAILY_STATUS_META[log.attendanceStatus] || {
                    label: log.attendanceStatus,
                    cls: 'bg-slate-100 text-slate-700 border border-slate-200',
                  };
                  const punchCount = Array.isArray(log.rawPunches)
                    ? log.rawPunches.length
                    : typeof log.rawPunches === 'number'
                      ? log.rawPunches
                      : '-';
                  return (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                        {log.attendanceDate}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{log.sourceLocation || '-'}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold">
                        {log.checkIn || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold">
                        {log.checkOut || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-500">{punchCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {log.workHours !== null && log.workHours !== undefined
                          ? `${log.workHours} jam`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {log.lateMinutes ? `${log.lateMinutes} mnt` : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${stMeta.cls}`}>
                          {stMeta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[220px]">
                        {log.sourceDocumentNumber && (
                          <div className="font-mono text-[10px] font-bold text-blue-700">
                            {log.sourceDocumentNumber}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-600 line-clamp-2">
                          {log.notes || '-'}
                        </div>
                      </td>
                      {canManageAttendance && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLog(log);
                              setLogForm({
                                checkIn: log.checkIn || '',
                                checkOut: log.checkOut || '',
                                attendanceStatus: log.attendanceStatus || 'PRESENT',
                                lateMinutes: log.lateMinutes || 0,
                                notes: log.notes || '',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" /> Koreksi
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
          )}
        </div>
      </ActionModal>

      {/* POP-UP KOREKSI LOG HARIAN */}
      <ActionModal
        open={!!editingLog}
        title="Koreksi Log Absensi Harian"
        subtitle={editingLog ? `Tanggal: ${editingLog.attendanceDate}` : undefined}
        onClose={() => setEditingLog(null)}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingLog(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={updateLogMutation.isPending || !editingLog}
              onClick={() => {
                if (!editingLog) return;
                updateLogMutation.mutate({
                  logId: editingLog.id,
                  payload: {
                    checkIn: logForm.checkIn || undefined,
                    checkOut: logForm.checkOut || undefined,
                    attendanceStatus: logForm.attendanceStatus,
                    lateMinutes: logForm.lateMinutes,
                    notes: logForm.notes.trim() || undefined,
                  },
                });
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {updateLogMutation.isPending ? 'Menyimpan...' : 'Simpan Koreksi'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Check-In</label>
              <input
                type="time"
                value={logForm.checkIn}
                onChange={(e) => setLogForm({ ...logForm, checkIn: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Check-Out</label>
              <input
                type="time"
                value={logForm.checkOut}
                onChange={(e) => setLogForm({ ...logForm, checkOut: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Status</label>
              <select
                value={logForm.attendanceStatus}
                onChange={(e) => setLogForm({ ...logForm, attendanceStatus: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="PRESENT">PRESENT (Hadir)</option>
                <option value="BUSINESS_TRIP">BUSINESS_TRIP (Hadir - Visit Luar Kota)</option>
                <option value="DAY_OFF_SWAP">DAY_OFF_SWAP (Tukar Hari Lembur)</option>
                <option value="LATE">LATE (Terlambat)</option>
                <option value="SINGLE_TAP">SINGLE_TAP (1x Tap)</option>
                <option value="LEAVE">LEAVE (Cuti)</option>
                <option value="SICK">SICK (Sakit)</option>
                <option value="PERMIT">PERMIT (Izin)</option>
                <option value="ABSENT">ABSENT (Alpa)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Telat (Menit)</label>
              <input
                type="number"
                min={0}
                value={logForm.lateMinutes}
                onChange={(e) =>
                  setLogForm({ ...logForm, lateMinutes: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Catatan Koreksi</label>
            <input
              type="text"
              value={logForm.notes}
              onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
              placeholder="cth: Lupa tap pulang, dikonfirmasi atasan"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
            />
          </div>
        </div>
      </ActionModal>

      {/* POP-UP TAUTKAN NAMA MESIN KE DATABASE KARYAWAN */}
      <ActionModal
        open={!!linkingRawName}
        title="Tautkan Nama Mesin Absensi"
        subtitle={`Nama dari mesin absensi: "${linkingRawName || ''}"`}
        onClose={() => setLinkingRawName(null)}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLinkingRawName(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!selectedLinkEmpId || linkMutation.isPending}
              onClick={() => {
                if (!linkingRawName || !selectedLinkEmpId) return;
                linkMutation.mutate({ rawName: linkingRawName, employeeId: selectedLinkEmpId });
              }}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {linkMutation.isPending ? 'Menautkan...' : 'Simpan Tautan'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <input
            type="text"
            value={linkEmpSearch}
            onChange={(e) => setLinkEmpSearch(e.target.value)}
            placeholder="Cari nama atau NIK karyawan di database..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300"
          />
          <select
            value={selectedLinkEmpId}
            onChange={(e) => setSelectedLinkEmpId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
          >
            <option value="">-- Pilih Karyawan dari Database --</option>
            {filteredLinkMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName} ({m.nik}) • {m.department}
              </option>
            ))}
          </select>
        </div>
      </ActionModal>

      <ConfirmActionModal
        open={!!deleteBatchTarget}
        variant="danger"
        title="Hapus Batch Upload Absensi?"
        message={`Hapus batch "${deleteBatchTarget?.fileName || ''}" beserta seluruh log yang berasal dari file ini?`}
        loading={deleteBatchMutation.isPending}
        onCancel={() => setDeleteBatchTarget(null)}
        onConfirm={() => {
          if (deleteBatchTarget) deleteBatchMutation.mutate(deleteBatchTarget.id);
        }}
      />
    </div>
  );
};
