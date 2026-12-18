import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FileText,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  Save,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  bulkAddTrainingParticipantsApi,
  bulkUpdateTrainingParticipantsApi,
  createTrainingProgramApi,
  deleteTrainingProgramApi,
  getEmployeesApi,
  getMyTrainingsApi,
  getTrainingProgramDetailApi,
  listTrainingCertificatesApi,
  listTrainingProgramsApi,
  removeTrainingParticipantApi,
  resolveBackendFileUrl,
  updateTrainingParticipantApi,
  updateTrainingProgramApi,
  uploadTrainingCertificateApi,
} from '../../services/hrdService';
import type {
  EmployeeTrainingRecordOut,
  ParticipantAttendanceStatus,
  TrainingCategory,
  TrainingParticipantOut,
  TrainingProgramCreatePayload,
  TrainingProgramOut,
  TrainingStatus,
} from '../../types/hrd';
import {
  DEFAULT_DIVISIONS,
  findOptionLabel,
  useSystemChoices,
} from '../../hooks/useSystemChoices';
import { useRBAC } from '../../hooks/useRBAC';
import { ConfirmActionModal } from './ConfirmActionModal';
import { ActionModal } from '../../components/shared/ActionModal';
import {
  EXCEL_CELL,
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

// ── Constants & Metadata ────────────────────────────────────────────────────

type SubTabKey = 'programs' | 'certificates' | 'my_trainings';

const TRAINING_CATEGORIES: { value: TrainingCategory; label: string }[] = [
  { value: 'K3_SAFETY', label: 'K3 & Safety' },
  { value: 'ISO_QUALITY', label: 'ISO & Quality' },
  { value: 'TECHNICAL', label: 'Teknis / Operasional' },
  { value: 'SOFT_SKILL', label: 'Soft Skill' },
  { value: 'LEADERSHIP', label: 'Leadership' },
  { value: 'COMPLIANCE', label: 'Compliance & Regulasi' },
  { value: 'ONBOARDING', label: 'Onboarding' },
  { value: 'OTHER', label: 'Lainnya' },
];

const TRAINING_STATUSES: { value: TrainingStatus; label: string; badge: string }[] = [
  { value: 'PLANNED', label: 'Terjadwal', badge: 'bg-blue-100 text-blue-700' },
  { value: 'ONGOING', label: 'Berlangsung', badge: 'bg-amber-100 text-amber-800' },
  { value: 'COMPLETED', label: 'Selesai', badge: 'bg-emerald-100 text-emerald-700' },
  { value: 'CANCELLED', label: 'Dibatalkan', badge: 'bg-rose-100 text-rose-700' },
];

const ATTENDANCE_STATUSES: {
  value: ParticipantAttendanceStatus;
  label: string;
  badge: string;
}[] = [
  { value: 'REGISTERED', label: 'Terdaftar', badge: 'bg-slate-100 text-slate-700' },
  { value: 'ATTENDED', label: 'Hadir', badge: 'bg-blue-100 text-blue-700' },
  { value: 'PASSED', label: 'Lulus', badge: 'bg-emerald-100 text-emerald-700' },
  { value: 'FAILED', label: 'Tidak Lulus', badge: 'bg-rose-100 text-rose-700' },
  { value: 'ABSENT', label: 'Tidak Hadir', badge: 'bg-amber-100 text-amber-800' },
];

interface SimpleEmployee {
  id: string;
  nik: string;
  fullName: string;
  department: string;
  employmentStatus: string;
}

function getCategoryLabel(cat: string): string {
  return TRAINING_CATEGORIES.find((c) => c.value === cat)?.label || cat || '-';
}

function getTrainingStatusMeta(status: string) {
  return (
    TRAINING_STATUSES.find((s) => s.value === status) || {
      value: status,
      label: status || '-',
      badge: 'bg-slate-100 text-slate-700',
    }
  );
}

function getAttendanceMeta(status: string) {
  return (
    ATTENDANCE_STATUSES.find((s) => s.value === status) || {
      value: status,
      label: status || '-',
      badge: 'bg-slate-100 text-slate-700',
    }
  );
}

function formatDateId(val: string | null | undefined): string {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatCurrencyId(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '-';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(val));
}

function renderExpiryBadge(
  expiryDate: string | null | undefined,
  isExpired: boolean,
  daysUntilExpiry: number | null
) {
  if (!expiryDate) {
    return <span className="text-xs text-slate-400">-</span>;
  }
  if (isExpired) {
    return (
      <div className="inline-flex flex-col items-start gap-0.5">
        <span className="text-xs font-mono text-rose-700 font-semibold">
          {formatDateId(expiryDate)}
        </span>
        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
          Expired
        </span>
      </div>
    );
  }
  if (daysUntilExpiry !== null && daysUntilExpiry <= 60) {
    return (
      <div className="inline-flex flex-col items-start gap-0.5">
        <span className="text-xs font-mono text-amber-800 font-semibold">
          {formatDateId(expiryDate)}
        </span>
        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
          Sisa {daysUntilExpiry} hari
        </span>
      </div>
    );
  }
  return (
    <div className="inline-flex flex-col items-start gap-0.5">
      <span className="text-xs font-mono text-slate-700">{formatDateId(expiryDate)}</span>
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
        Aktif
      </span>
    </div>
  );
}

// ── Reusable Bulk Enrollment Picker (3 Combinable Modes) ────────────────────

interface BulkEnrollmentPickerProps {
  employees: SimpleEmployee[];
  divisions: { value: string; label: string }[];
  selectedEmpIds: string[];
  onChangeEmpIds: (ids: string[]) => void;
  selectedDepts: string[];
  onChangeDepts: (depts: string[]) => void;
  enrollAllActive: boolean;
  onChangeEnrollAllActive: (val: boolean) => void;
  compact?: boolean;
}

const BulkEnrollmentPicker: React.FC<BulkEnrollmentPickerProps> = ({
  employees,
  divisions,
  selectedEmpIds,
  onChangeEmpIds,
  selectedDepts,
  onChangeDepts,
  enrollAllActive,
  onChangeEnrollAllActive,
  compact = false,
}) => {
  const [empSearch, setEmpSearch] = useState('');
  const [empDeptFilter, setEmpDeptFilter] = useState('ALL');

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      const matchQ =
        !q || e.fullName.toLowerCase().includes(q) || e.nik.toLowerCase().includes(q);
      const matchD = empDeptFilter === 'ALL' || e.department === empDeptFilter;
      return matchQ && matchD;
    });
  }, [employees, empSearch, empDeptFilter]);

  const toggleEmp = (id: string) => {
    onChangeEmpIds(
      selectedEmpIds.includes(id)
        ? selectedEmpIds.filter((x) => x !== id)
        : [...selectedEmpIds, id]
    );
  };

  const toggleDept = (deptVal: string) => {
    onChangeDepts(
      selectedDepts.includes(deptVal)
        ? selectedDepts.filter((x) => x !== deptVal)
        : [...selectedDepts, deptVal]
    );
  };

  const selectAllFiltered = () => {
    const ids = filteredEmployees.map((e) => e.id);
    onChangeEmpIds(Array.from(new Set([...selectedEmpIds, ...ids])));
  };

  return (
    <div className="space-y-3">
      {/* Mode C: Semua Karyawan Aktif */}
      <label
        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
          enrollAllActive
            ? 'border-emerald-400 bg-emerald-50/70'
            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
        }`}
      >
        <input
          type="checkbox"
          checked={enrollAllActive}
          onChange={(e) => onChangeEnrollAllActive(e.target.checked)}
          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
        />
        <div className="text-xs">
          <div className="font-bold text-slate-900">
            Mode C — Daftarkan Semua Karyawan Aktif (Seluruh Divisi)
          </div>
          <div className="text-slate-500 mt-0.5">
            Otomatis mendaftarkan seluruh karyawan berstatus aktif di sistem (dapat digabung dengan Mode A &amp; B).
          </div>
        </div>
      </label>

      {/* Mode B: Pilih Divisi */}
      <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800">
            Mode B — Pilih Per Divisi ({selectedDepts.length} divisi dipilih)
          </div>
          {selectedDepts.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeDepts([])}
              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Reset Divisi
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {divisions.map((d) => {
            const checked = selectedDepts.includes(d.value);
            return (
              <label
                key={d.value}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                  checked
                    ? 'border-violet-400 bg-violet-50 text-violet-800'
                    : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleDept(d.value)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                />
                <span className="truncate">{d.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Mode A: Pilih Karyawan Spesifik */}
      <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800">
            Mode A — Pilih Karyawan Spesifik ({selectedEmpIds.length} karyawan dipilih)
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
            >
              Pilih Hasil Filter ({filteredEmployees.length})
            </button>
            <button
              type="button"
              disabled={selectedEmpIds.length === 0}
              onClick={() => onChangeEmpIds([])}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Bersihkan
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              placeholder="Cari nama atau NIK karyawan..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select
            value={empDeptFilter}
            onChange={(e) => setEmpDeptFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
          >
            <option value="ALL">Semua Divisi</option>
            {divisions.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div
          className={`${
            compact ? 'max-h-[200px]' : 'max-h-[260px]'
          } overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white`}
        >
          {filteredEmployees.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Tidak ada karyawan yang sesuai filter.
            </div>
          ) : (
            filteredEmployees.map((emp) => {
              const checked = selectedEmpIds.includes(emp.id);
              return (
                <div
                  key={emp.id}
                  onClick={() => toggleEmp(emp.id)}
                  className={`flex items-center justify-between gap-3 px-3 py-2 cursor-pointer transition-colors ${
                    checked ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {emp.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">{emp.nik}</div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold shrink-0">
                    {findOptionLabel(divisions, emp.department) || emp.department || '-'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

// ── Full-Page Program Detail & Participant Manager Worksheet ────────────────

interface ProgramDetailWorksheetProps {
  trainingId: string;
  canManage: boolean;
  employees: SimpleEmployee[];
  divisions: { value: string; label: string }[];
  onBack: () => void;
  onEditProgram?: (prog: TrainingProgramOut) => void;
  onDataChanged: () => void;
}

const ProgramDetailWorksheet: React.FC<ProgramDetailWorksheetProps> = ({
  trainingId,
  canManage,
  employees,
  divisions,
  onBack,
  onEditProgram,
  onDataChanged,
}) => {
  const queryClient = useQueryClient();

  const { data: detail, isLoading, isError } = useQuery({
    queryKey: ['hrd', 'trainings', 'detail', trainingId],
    queryFn: () => getTrainingProgramDetailApi(trainingId),
  });

  const participants = detail?.participants || [];

  // Row selection
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([]);

  // Inline Panel: Bulk Add
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  const [addEmpIds, setAddEmpIds] = useState<string[]>([]);
  const [addDepts, setAddDepts] = useState<string[]>([]);
  const [addAllActive, setAddAllActive] = useState(false);
  const [addingBulk, setAddingBulk] = useState(false);

  // Inline Panel: Bulk Update
  const [showBulkUpdate, setShowBulkUpdate] = useState(false);
  const [bulkAttendance, setBulkAttendance] = useState<string>('');
  const [bulkScore, setBulkScore] = useState<string>('');
  const [bulkIssuedDate, setBulkIssuedDate] = useState<string>('');
  const [bulkExpiryDate, setBulkExpiryDate] = useState<string>('');
  const [bulkAutoCertNo, setBulkAutoCertNo] = useState<boolean>(true);
  const [updatingBulk, setUpdatingBulk] = useState(false);

  // Inline per-row state
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [uploadingParticipantId, setUploadingParticipantId] = useState<string | null>(null);
  const certFileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetIdRef = useRef<string | null>(null);

  // Remove confirmation
  const [removeTarget, setRemoveTarget] = useState<TrainingParticipantOut | null>(null);
  const [removing, setRemoving] = useState(false);

  const refreshDetail = () => {
    queryClient.invalidateQueries({ queryKey: ['hrd', 'trainings', 'detail', trainingId] });
    onDataChanged();
  };

  const allSelected =
    participants.length > 0 &&
    participants.every((p) => selectedParticipantIds.includes(p.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedParticipantIds([]);
    } else {
      setSelectedParticipantIds(participants.map((p) => p.id));
    }
  };

  const toggleRowSelect = (id: string) => {
    setSelectedParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkAddSubmit = async () => {
    if (addEmpIds.length === 0 && addDepts.length === 0 && !addAllActive) {
      toast.error('Pilih minimal 1 karyawan, 1 divisi, atau centang Semua Karyawan Aktif.');
      return;
    }
    setAddingBulk(true);
    try {
      const res = await bulkAddTrainingParticipantsApi(trainingId, {
        employee_ids: addEmpIds.length > 0 ? addEmpIds : undefined,
        departments: addDepts.length > 0 ? addDepts : undefined,
        enroll_all_active: addAllActive || undefined,
      });
      toast.success(
        `Peserta ditambahkan: ${res.addedCount} baru, ${res.reactivatedCount} diaktifkan kembali, ${res.skippedCount} sudah terdaftar.`
      );
      setAddEmpIds([]);
      setAddDepts([]);
      setAddAllActive(false);
      setShowBulkAdd(false);
      refreshDetail();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menambah peserta massal');
    } finally {
      setAddingBulk(false);
    }
  };

  const handleBulkUpdateSubmit = async () => {
    if (selectedParticipantIds.length === 0) {
      toast.error('Centang minimal 1 peserta di tabel terlebih dahulu.');
      return;
    }
    if (bulkIssuedDate && bulkExpiryDate && bulkExpiryDate < bulkIssuedDate) {
      toast.error('Tanggal expired sertifikat harus >= tanggal terbit.');
      return;
    }
    setUpdatingBulk(true);
    try {
      const res = await bulkUpdateTrainingParticipantsApi(trainingId, {
        participant_ids: selectedParticipantIds,
        attendance_status: bulkAttendance || undefined,
        score: bulkScore.trim() !== '' ? Number(bulkScore) : undefined,
        certificate_issued_date: bulkIssuedDate.trim() || undefined,
        certificate_expiry_date: bulkExpiryDate.trim() || undefined,
        auto_generate_certificate_numbers: bulkAutoCertNo,
      });
      toast.success(`${res.updatedCount} peserta berhasil diperbarui secara massal.`);
      setShowBulkUpdate(false);
      setSelectedParticipantIds([]);
      setBulkAttendance('');
      setBulkScore('');
      setBulkIssuedDate('');
      setBulkExpiryDate('');
      refreshDetail();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal update massal peserta');
    } finally {
      setUpdatingBulk(false);
    }
  };

  const handleInlineAttendanceChange = async (
    participant: TrainingParticipantOut,
    nextStatus: string
  ) => {
    setBusyRowId(participant.id);
    try {
      await updateTrainingParticipantApi(trainingId, participant.id, {
        attendance_status: nextStatus,
      });
      toast.success(`Status kehadiran ${participant.employeeName} diperbarui.`);
      refreshDetail();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memperbarui status');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleInlineScoreSave = async (participant: TrainingParticipantOut) => {
    const raw = scoreDrafts[participant.id];
    if (raw === undefined) return;
    const trimmed = raw.trim();
    const parsed = trimmed === '' ? null : Number(trimmed);
    if (parsed !== null && (Number.isNaN(parsed) || parsed < 0 || parsed > 100)) {
      toast.error('Nilai harus antara 0 sampai 100.');
      return;
    }
    if (parsed === participant.score) {
      setScoreDrafts((prev) => {
        const next = { ...prev };
        delete next[participant.id];
        return next;
      });
      return;
    }
    setBusyRowId(participant.id);
    try {
      await updateTrainingParticipantApi(trainingId, participant.id, { score: parsed });
      toast.success(`Nilai ${participant.employeeName} diperbarui.`);
      setScoreDrafts((prev) => {
        const next = { ...prev };
        delete next[participant.id];
        return next;
      });
      refreshDetail();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memperbarui nilai');
    } finally {
      setBusyRowId(null);
    }
  };

  const triggerCertUpload = (participantId: string) => {
    uploadTargetIdRef.current = participantId;
    if (certFileInputRef.current) {
      certFileInputRef.current.value = '';
      certFileInputRef.current.click();
    }
  };

  const handleCertFileSelected = async (file: File | null) => {
    const targetId = uploadTargetIdRef.current;
    if (!file || !targetId) return;
    setUploadingParticipantId(targetId);
    try {
      await uploadTrainingCertificateApi(trainingId, targetId, file);
      toast.success(`Sertifikat "${file.name}" berhasil diunggah.`);
      refreshDetail();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengunggah sertifikat');
    } finally {
      setUploadingParticipantId(null);
      uploadTargetIdRef.current = null;
    }
  };

  const handleRemoveConfirm = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await removeTrainingParticipantApi(trainingId, removeTarget.id);
      toast.success(`${removeTarget.employeeName} dikeluarkan dari program training.`);
      setSelectedParticipantIds((prev) => prev.filter((id) => id !== removeTarget.id));
      setRemoveTarget(null);
      refreshDetail();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengeluarkan peserta');
    } finally {
      setRemoving(false);
    }
  };

  const statusMeta = detail ? getTrainingStatusMeta(detail.status) : null;

  return (
    <ExcelWorksheetShell
      onBack={onBack}
      backLabel="Kembali ke Daftar Program"
      docTitle={detail ? detail.trainingCode : 'DETAIL PROGRAM TRAINING'}
      badge={
        statusMeta && (
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${statusMeta.badge}`}>
            {statusMeta.label}
          </span>
        )
      }
      formCode="HRD • DETAIL PROGRAM & PESERTA TRAINING"
      sheetTitle={detail ? detail.title : 'Memuat Detail Program Training...'}
      modeHint={
        detail
          ? `${getCategoryLabel(detail.category)} • ${formatDateId(detail.startDate)}${
              detail.endDate && detail.endDate !== detail.startDate
                ? ` – ${formatDateId(detail.endDate)}`
                : ''
            }`
          : undefined
      }
      actions={
        canManage && detail ? (
          <>
            {onEditProgram && (
              <button
                type="button"
                onClick={() => onEditProgram(detail)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Program</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowBulkAdd(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ Tambah Peserta Massal</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBulkUpdate(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Update Massal ({selectedParticipantIds.length})</span>
            </button>
          </>
        ) : undefined
      }
    >
      {/* Hidden shared file input for certificate upload */}
      <input
        ref={certFileInputRef}
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        onChange={(e) => handleCertFileSelected(e.target.files?.[0] || null)}
      />

      {isLoading ? (
        <div className="py-12 text-center text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat detail program &amp; daftar peserta...
        </div>
      ) : isError || !detail ? (
        <div className="py-12 text-center text-sm text-rose-600">
          Gagal memuat detail program training. Silakan coba lagi.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Section 1: Ringkasan Program Training */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-emerald-600 text-white inline-flex items-center justify-center text-[11px] font-bold">
                  1
                </span>
                <span>Ringkasan Program &amp; Statistik Peserta</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                  Total: {detail.participantCount}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-bold">
                  Hadir: {detail.attendedCount}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                  Lulus: {detail.passedCount}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold">
                  Bersertifikat: {detail.certifiedCount}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse table-fixed min-w-[700px]">
                <tbody>
                  <tr>
                    <th className={`${EXCEL_CELL.label} w-[18%]`}>Penyelenggara</th>
                    <td className={`${EXCEL_CELL.value} w-[32%]`}>
                      <div className={EXCEL_CELL.readValue}>{detail.organizer || '-'}</div>
                    </td>
                    <th className={`${EXCEL_CELL.label} w-[18%]`}>Instruktur</th>
                    <td className={`${EXCEL_CELL.value} w-[32%]`}>
                      <div className={EXCEL_CELL.readValue}>{detail.instructor || '-'}</div>
                    </td>
                  </tr>
                  <tr>
                    <th className={EXCEL_CELL.label}>Lokasi</th>
                    <td className={EXCEL_CELL.value}>
                      <div className={EXCEL_CELL.readValue}>{detail.location || '-'}</div>
                    </td>
                    <th className={EXCEL_CELL.label}>Kategori</th>
                    <td className={EXCEL_CELL.value}>
                      <div className={EXCEL_CELL.readValue}>{getCategoryLabel(detail.category)}</div>
                    </td>
                  </tr>
                  <tr>
                    <th className={EXCEL_CELL.label}>Durasi</th>
                    <td className={EXCEL_CELL.value}>
                      <div className={`${EXCEL_CELL.readValue} font-mono`}>
                        {detail.durationHours != null ? `${detail.durationHours} jam` : '-'}
                      </div>
                    </td>
                    <th className={EXCEL_CELL.label}>Biaya Total</th>
                    <td className={EXCEL_CELL.value}>
                      <div className={`${EXCEL_CELL.readValue} font-mono`}>
                        {formatCurrencyId(detail.costTotal)}
                      </div>
                    </td>
                  </tr>
                  {detail.description && (
                    <tr>
                      <th className={EXCEL_CELL.label}>Deskripsi</th>
                      <td colSpan={3} className={EXCEL_CELL.value}>
                        <div className={EXCEL_CELL.readValue}>{detail.description}</div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 2: Daftar Peserta Full-Width */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-emerald-600 text-white inline-flex items-center justify-center text-[11px] font-bold">
                  2
                </span>
                <span>Daftar Peserta Training ({participants.length} orang)</span>
              </div>

              {canManage && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedParticipantIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedParticipantIds([])}
                      className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer mr-1"
                    >
                      Batal pilih ({selectedParticipantIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowBulkAdd(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-700 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Tambah Peserta Massal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkUpdate(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-violet-300 bg-white hover:bg-violet-50 text-violet-700 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>
                      Update Massal Peserta Tercentang ({selectedParticipantIds.length})
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Participant Table */}
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-600 uppercase">
                      {canManage && (
                        <th className="px-3 py-2.5 w-9 text-center">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={toggleSelectAll}
                            title="Pilih semua peserta"
                            className="w-3.5 h-3.5 rounded border-slate-300 text-violet-600 cursor-pointer"
                          />
                        </th>
                      )}
                      <th className="px-3 py-2.5">NIK</th>
                      <th className="px-3 py-2.5">Nama</th>
                      <th className="px-3 py-2.5">Divisi</th>
                      <th className="px-3 py-2.5">Status Kehadiran</th>
                      <th className="px-3 py-2.5 text-center">Nilai</th>
                      <th className="px-3 py-2.5">No. Sertifikat</th>
                      <th className="px-3 py-2.5">Masa Berlaku</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {participants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={canManage ? 9 : 8}
                          className="py-10 text-center text-slate-400"
                        >
                          Belum ada peserta terdaftar pada program ini.
                        </td>
                      </tr>
                    ) : (
                      participants.map((p) => {
                        const certUrl = resolveBackendFileUrl(p.certificateUrl);
                        const attMeta = getAttendanceMeta(p.attendanceStatus);
                        const isSelected = selectedParticipantIds.includes(p.id);
                        const isRowBusy = busyRowId === p.id;
                        const isUploading = uploadingParticipantId === p.id;
                        const scoreInputVal =
                          scoreDrafts[p.id] !== undefined
                            ? scoreDrafts[p.id]
                            : p.score !== null && p.score !== undefined
                            ? String(p.score)
                            : '';

                        return (
                          <tr
                            key={p.id}
                            className={`${
                              isSelected ? 'bg-violet-50/50' : 'hover:bg-slate-50/70'
                            } transition-colors`}
                          >
                            {canManage && (
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleRowSelect(p.id)}
                                  className="w-3.5 h-3.5 rounded border-slate-300 text-violet-600 cursor-pointer"
                                />
                              </td>
                            )}
                            <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                              {p.employeeNik}
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-900 whitespace-nowrap">
                              {p.employeeName}
                            </td>
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              {findOptionLabel(divisions, p.employeeDepartment) ||
                                p.employeeDepartment ||
                                '-'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {canManage ? (
                                <select
                                  disabled={isRowBusy}
                                  value={p.attendanceStatus}
                                  onChange={(e) => handleInlineAttendanceChange(p, e.target.value)}
                                  className="px-2 py-1 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-violet-500 disabled:opacity-50"
                                >
                                  {ATTENDANCE_STATUSES.map((st) => (
                                    <option key={st.value} value={st.value}>
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${attMeta.badge}`}
                                >
                                  {attMeta.label}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center whitespace-nowrap">
                              {canManage ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.1"
                                  disabled={isRowBusy}
                                  value={scoreInputVal}
                                  onChange={(e) =>
                                    setScoreDrafts((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() => handleInlineScoreSave(p)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      (e.target as HTMLInputElement).blur();
                                    }
                                  }}
                                  placeholder="-"
                                  className="w-16 px-2 py-1 rounded-md border border-slate-300 text-center font-mono text-xs bg-white focus:ring-2 focus:ring-violet-500 disabled:opacity-50"
                                />
                              ) : (
                                <span className="font-mono font-bold text-slate-800">
                                  {p.score !== null && p.score !== undefined ? p.score : '-'}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                              {p.certificateNumber || <span className="text-slate-400">-</span>}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {renderExpiryBadge(
                                p.certificateExpiryDate,
                                p.certificateIsExpired,
                                p.certificateDaysUntilExpiry
                              )}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                                {canManage && (
                                  <button
                                    type="button"
                                    disabled={isUploading}
                                    onClick={() => triggerCertUpload(p.id)}
                                    title="Upload Sertifikat"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    {isUploading ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Upload className="w-3 h-3" />
                                    )}
                                    <span>Upload</span>
                                  </button>
                                )}
                                {certUrl && (
                                  <a
                                    href={certUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Unduh / Lihat Sertifikat"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Unduh</span>
                                  </a>
                                )}
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() => setRemoveTarget(p)}
                                    title="Keluarkan Peserta"
                                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  >
                                    <UserMinus className="w-3.5 h-3.5" />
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
            </div>
          </div>
        </div>
      )}

      {/* ActionModal: + Tambah Peserta Massal */}
      <ActionModal
        open={Boolean(canManage && detail && showBulkAdd)}
        onClose={() => setShowBulkAdd(false)}
        title={`Tambah Peserta Massal — ${detail?.title || ''}`}
        subtitle={
          detail ? `${detail.trainingCode} • 3 mode pendaftaran dapat digabung` : undefined
        }
        icon={
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <UserPlus className="w-4 h-4" />
          </div>
        }
        maxWidthClass="max-w-3xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowBulkAdd(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={addingBulk}
              onClick={handleBulkAddSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {addingBulk ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              <span>Tambahkan Peserta</span>
            </button>
          </>
        }
      >
        <BulkEnrollmentPicker
          employees={employees}
          divisions={divisions}
          selectedEmpIds={addEmpIds}
          onChangeEmpIds={setAddEmpIds}
          selectedDepts={addDepts}
          onChangeDepts={setAddDepts}
          enrollAllActive={addAllActive}
          onChangeEnrollAllActive={setAddAllActive}
          compact
        />
      </ActionModal>

      {/* ActionModal: Update Massal Peserta Tercentang */}
      <ActionModal
        open={Boolean(canManage && detail && showBulkUpdate)}
        onClose={() => setShowBulkUpdate(false)}
        title={`Update Massal ${selectedParticipantIds.length} Peserta Tercentang`}
        subtitle={detail?.title}
        icon={
          <div className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center">
            <Edit3 className="w-4 h-4" />
          </div>
        }
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowBulkUpdate(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={updatingBulk || selectedParticipantIds.length === 0}
              onClick={handleBulkUpdateSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {updatingBulk ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>Terapkan ke {selectedParticipantIds.length} Peserta</span>
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          {selectedParticipantIds.length === 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
              Belum ada peserta yang dicentang di tabel. Centang minimal 1 peserta terlebih dahulu.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Status Kehadiran</label>
              <select
                value={bulkAttendance}
                onChange={(e) => setBulkAttendance(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="">-- Jangan Ubah --</option>
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Nilai (0 - 100)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={bulkScore}
                onChange={(e) => setBulkScore(e.target.value)}
                placeholder="Kosongkan jika tidak diubah"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Tgl Terbit Sertifikat</label>
              <input
                type="date"
                value={bulkIssuedDate}
                onChange={(e) => setBulkIssuedDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Tgl Expired Sertifikat</label>
              <input
                type="date"
                value={bulkExpiryDate}
                onChange={(e) => setBulkExpiryDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={bulkAutoCertNo}
              onChange={(e) => setBulkAutoCertNo(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
            />
            <span>Otomatis generate Nomor Sertifikat untuk peserta yang belum memiliki nomor</span>
          </label>
        </div>
      </ActionModal>

      <ConfirmActionModal
        open={Boolean(removeTarget)}
        variant="danger"
        title="Keluarkan Peserta?"
        message={`Keluarkan "${removeTarget?.employeeName || ''}" (${removeTarget?.employeeNik || ''}) dari program "${detail?.title || ''}"?`}
        confirmLabel="Ya, Keluarkan"
        loading={removing}
        onConfirm={handleRemoveConfirm}
        onCancel={() => setRemoveTarget(null)}
      />
    </ExcelWorksheetShell>
  );
};

// ── Main TrainingsTab Component ─────────────────────────────────────────────

export const TrainingsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canManage = isSuperAdmin || isExecutive || userDivision === 'HRD';

  const { data: deptChoices } = useSystemChoices('departments');
  const divisions =
    Array.isArray(deptChoices) && deptChoices.length > 0 ? deptChoices : DEFAULT_DIVISIONS;

  // Active sub-tab (default 'programs' for HRD/L0/L1, 'my_trainings' for others)
  const [activeTab, setActiveTab] = useState<SubTabKey>(
    canManage ? 'programs' : 'my_trainings'
  );

  // Employee list for bulk enrollment picker (only fetched when canManage)
  const { data: empRes } = useQuery({
    queryKey: ['hrd', 'trainings', 'employees-picker'],
    queryFn: () => getEmployeesApi(1, 100),
    enabled: canManage,
  });

  const employees: SimpleEmployee[] = useMemo(() => {
    const raw = Array.isArray(empRes?.data) ? empRes.data : [];
    return raw.map((e: any) => ({
      id: String(e?.id ?? ''),
      nik: String(e?.nik ?? '-'),
      fullName: String(e?.fullName || e?.full_name || e?.username || '-'),
      department: String(e?.department || ''),
      employmentStatus: String(e?.employmentStatus || e?.employment_status || ''),
    }));
  }, [empRes]);

  const yearOptions = useMemo(() => {
    const cur = new Date().getFullYear();
    const list: number[] = [];
    for (let y = cur + 1; y >= cur - 5; y--) list.push(y);
    return list;
  }, []);

  const invalidateAllTrainingQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['hrd', 'trainings'] });
  };

  // ═══════════════════════════════════════════════════════════════════════
  // TAB 1 STATE: PROGRAM & SESI TRAINING
  // ═══════════════════════════════════════════════════════════════════════
  const [progTableStyle, setProgTableStyle] = useState<TableViewStyle>('preview');
  const [progSearch, setProgSearch] = useState('');
  const [progCategory, setProgCategory] = useState('ALL');
  const [progStatus, setProgStatus] = useState('ALL');
  const [progDept, setProgDept] = useState('ALL');
  const [progYear, setProgYear] = useState('ALL');
  const [progPage, setProgPage] = useState(1);

  const { data: progRes, isLoading: progLoading } = useQuery({
    queryKey: [
      'hrd',
      'trainings',
      'programs',
      progPage,
      progSearch,
      progCategory,
      progStatus,
      progDept,
      progYear,
    ],
    queryFn: () =>
      listTrainingProgramsApi({
        page: progPage,
        limit: 20,
        search: progSearch.trim() || undefined,
        category: progCategory,
        status: progStatus,
        department: progDept,
        year: progYear,
      }),
    enabled: activeTab === 'programs',
  });

  const programs: TrainingProgramOut[] = progRes?.data || [];
  const progTotalPages = progRes?.meta?.totalPages || 1;
  const progTotal = progRes?.meta?.total ?? programs.length;

  const [detailProgramId, setDetailProgramId] = useState<string | null>(null);
  const [deleteProgramTarget, setDeleteProgramTarget] = useState<TrainingProgramOut | null>(null);
  const [deletingProgram, setDeletingProgram] = useState(false);

  // Full-Page Worksheet View Mode ('list' | 'detail' | 'create' | 'edit')
  const [viewMode, setViewMode] = useState<'list' | 'detail' | 'create' | 'edit'>('list');
  const [editingProgram, setEditingProgram] = useState<TrainingProgramOut | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<TrainingCategory>('K3_SAFETY');
  const [formOrganizer, setFormOrganizer] = useState('');
  const [formInstructor, setFormInstructor] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formDurationHours, setFormDurationHours] = useState('');
  const [formStatus, setFormStatus] = useState<TrainingStatus>('PLANNED');
  const [formCostTotal, setFormCostTotal] = useState('');
  const [formDescription, setFormDescription] = useState('');
  // Bulk enrollment state for Create mode
  const [createEmpIds, setCreateEmpIds] = useState<string[]>([]);
  const [createDepts, setCreateDepts] = useState<string[]>([]);
  const [createAllActive, setCreateAllActive] = useState(false);
  const [savingProgram, setSavingProgram] = useState(false);

  const openProgramDetail = (programId: string) => {
    setDetailProgramId(programId);
    setViewMode('detail');
  };

  const openCreateProgram = () => {
    setEditingProgram(null);
    setFormTitle('');
    setFormCategory('K3_SAFETY');
    setFormOrganizer('');
    setFormInstructor('');
    setFormLocation('');
    setFormStartDate(new Date().toISOString().split('T')[0]);
    setFormEndDate('');
    setFormDurationHours('');
    setFormStatus('PLANNED');
    setFormCostTotal('');
    setFormDescription('');
    setCreateEmpIds([]);
    setCreateDepts([]);
    setCreateAllActive(false);
    setViewMode('create');
  };

  const openEditProgram = (prog: TrainingProgramOut) => {
    setEditingProgram(prog);
    setFormTitle(prog.title || '');
    setFormCategory((prog.category as TrainingCategory) || 'OTHER');
    setFormOrganizer(prog.organizer || '');
    setFormInstructor(prog.instructor || '');
    setFormLocation(prog.location || '');
    setFormStartDate(prog.startDate ? prog.startDate.slice(0, 10) : '');
    setFormEndDate(prog.endDate ? prog.endDate.slice(0, 10) : '');
    setFormDurationHours(
      prog.durationHours !== null && prog.durationHours !== undefined
        ? String(prog.durationHours)
        : ''
    );
    setFormStatus((prog.status as TrainingStatus) || 'PLANNED');
    setFormCostTotal(
      prog.costTotal !== null && prog.costTotal !== undefined ? String(prog.costTotal) : ''
    );
    setFormDescription(prog.description || '');
    setViewMode('edit');
  };

  const handleSaveProgram = async () => {
    if (!formTitle.trim()) {
      toast.error('Judul program training wajib diisi.');
      return;
    }
    if (!formStartDate.trim()) {
      toast.error('Tanggal mulai training wajib diisi.');
      return;
    }
    if (formEndDate.trim() && formEndDate.trim() < formStartDate.trim()) {
      toast.error('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    const durationVal =
      formDurationHours.trim() !== '' ? Number(formDurationHours) : undefined;
    if (durationVal !== undefined && (Number.isNaN(durationVal) || durationVal < 0)) {
      toast.error('Durasi jam harus berupa angka valid >= 0.');
      return;
    }

    const costVal = formCostTotal.trim() !== '' ? Number(formCostTotal) : undefined;
    if (costVal !== undefined && (Number.isNaN(costVal) || costVal < 0)) {
      toast.error('Total biaya harus berupa angka valid >= 0.');
      return;
    }

    setSavingProgram(true);
    try {
      const basePayload: TrainingProgramCreatePayload = {
        title: formTitle.trim(),
        category: formCategory,
        organizer: formOrganizer.trim() || null,
        instructor: formInstructor.trim() || null,
        location: formLocation.trim() || null,
        start_date: formStartDate.trim(),
        end_date: formEndDate.trim() || null,
        duration_hours: durationVal !== undefined ? durationVal : null,
        status: formStatus,
        cost_total: costVal !== undefined ? costVal : null,
        description: formDescription.trim() || null,
      };

      if (viewMode === 'edit' && editingProgram) {
        await updateTrainingProgramApi(editingProgram.id, basePayload);
        toast.success(`Program "${basePayload.title}" berhasil diperbarui.`);
        invalidateAllTrainingQueries();
        setViewMode(detailProgramId === editingProgram.id ? 'detail' : 'list');
        setEditingProgram(null);
      } else {
        const createPayload: TrainingProgramCreatePayload = {
          ...basePayload,
          employee_ids: createEmpIds.length > 0 ? createEmpIds : undefined,
          enroll_departments: createDepts.length > 0 ? createDepts : undefined,
          enroll_all_active: createAllActive || undefined,
        };
        const created = await createTrainingProgramApi(createPayload);
        toast.success(
          `Program "${created.title}" berhasil dibuat (${created.participantCount} peserta terdaftar).`
        );
        invalidateAllTrainingQueries();
        setDetailProgramId(created.id);
        setViewMode('detail');
        setEditingProgram(null);
      }
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err?.message || 'Gagal menyimpan program training'
      );
    } finally {
      setSavingProgram(false);
    }
  };

  const handleDeleteProgramConfirm = async () => {
    if (!deleteProgramTarget) return;
    setDeletingProgram(true);
    try {
      await deleteTrainingProgramApi(deleteProgramTarget.id);
      toast.success(`Program "${deleteProgramTarget.title}" berhasil dihapus.`);
      if (detailProgramId === deleteProgramTarget.id) {
        setDetailProgramId(null);
        setViewMode('list');
      }
      setDeleteProgramTarget(null);
      invalidateAllTrainingQueries();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err?.message || 'Gagal menghapus program training'
      );
    } finally {
      setDeletingProgram(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════════════
  // TAB 2 STATE: DIREKTORI & MONITORING SERTIFIKAT
  // ═══════════════════════════════════════════════════════════════════════
  const [certTableStyle, setCertTableStyle] = useState<TableViewStyle>('preview');
  const [certSearch, setCertSearch] = useState('');
  const [certDept, setCertDept] = useState('ALL');
  const [onlyCertified, setOnlyCertified] = useState(false);
  const [expiringFilter60, setExpiringFilter60] = useState(false);
  const [certPage, setCertPage] = useState(1);

  const { data: certRes, isLoading: certLoading } = useQuery({
    queryKey: [
      'hrd',
      'trainings',
      'certificates',
      certPage,
      certSearch,
      certDept,
      onlyCertified,
      expiringFilter60,
    ],
    queryFn: () =>
      listTrainingCertificatesApi({
        page: certPage,
        limit: 20,
        search: certSearch.trim() || undefined,
        department: certDept,
        onlyCertified: onlyCertified || undefined,
        expiringWithinDays: expiringFilter60 ? 60 : undefined,
      }),
    enabled: activeTab === 'certificates',
  });

  const certificates: EmployeeTrainingRecordOut[] = certRes?.data || [];
  const certTotalPages = certRes?.meta?.totalPages || 1;
  const certTotal = certRes?.meta?.total ?? certificates.length;

  // ═══════════════════════════════════════════════════════════════════════
  // TAB 3 STATE: TRAINING SAYA (SELF-SERVICE)
  // ═══════════════════════════════════════════════════════════════════════
  const [myTableStyle, setMyTableStyle] = useState<TableViewStyle>('preview');

  const { data: myTrainings = [], isLoading: myLoading } = useQuery({
    queryKey: ['hrd', 'trainings', 'me'],
    queryFn: getMyTrainingsApi,
    enabled: activeTab === 'my_trainings',
  });

  // ═══════════════════════════════════════════════════════════════════════
  // EXCEL COLUMNS DEFINITIONS
  // ═══════════════════════════════════════════════════════════════════════

  const renderProgramActions = (p: TrainingProgramOut) => (
    <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openProgramDetail(p.id);
        }}
        title="Buka Detail Program & Daftar Peserta"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/60 hover:bg-blue-100 text-blue-700 text-xs font-bold cursor-pointer transition-colors"
      >
        <span>Peserta ({p.participantCount})</span>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
      {canManage && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEditProgram(p);
            }}
            title="Edit Program Training"
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 text-amber-600 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteProgramTarget(p);
            }}
            title="Hapus Program Training"
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );

  const programExcelDataColumns: ExcelColumn<TrainingProgramOut>[] = [
    { key: 'trainingCode', header: 'Kode Program', mono: true, getValue: (p) => p.trainingCode },
    { key: 'title', header: 'Judul Program', minWidth: 'min-w-[220px]', getValue: (p) => p.title },
    {
      key: 'category',
      header: 'Kategori',
      getValue: (p) => getCategoryLabel(p.category),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (p) => getTrainingStatusMeta(p.status).label,
      render: (p) => {
        const meta = getTrainingStatusMeta(p.status);
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold ${meta.badge}`}>
            {meta.label}
          </span>
        );
      },
    },
    { key: 'startDate', header: 'Tgl Mulai', mono: true, getValue: (p) => formatDateId(p.startDate) },
    { key: 'endDate', header: 'Tgl Selesai', mono: true, getValue: (p) => formatDateId(p.endDate) },
    {
      key: 'durationHours',
      header: 'Durasi (Jam)',
      align: 'center',
      mono: true,
      getValue: (p) => p.durationHours ?? '-',
    },
    { key: 'organizer', header: 'Penyelenggara', getValue: (p) => p.organizer || '-' },
    { key: 'instructor', header: 'Instruktur', getValue: (p) => p.instructor || '-' },
    { key: 'location', header: 'Lokasi', getValue: (p) => p.location || '-' },
    {
      key: 'participantCount',
      header: 'Peserta',
      align: 'center',
      mono: true,
      getValue: (p) => p.participantCount,
    },
    {
      key: 'passedCount',
      header: 'Lulus',
      align: 'center',
      mono: true,
      getValue: (p) => p.passedCount,
    },
    {
      key: 'certifiedCount',
      header: 'Sertifikat',
      align: 'center',
      mono: true,
      getValue: (p) => p.certifiedCount,
    },
    {
      key: 'costTotal',
      header: 'Biaya Total',
      align: 'right',
      mono: true,
      getValue: (p) => formatCurrencyId(p.costTotal),
    },
  ];

  const programExcelColumns: ExcelColumn<TrainingProgramOut>[] = [
    ...programExcelDataColumns,
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (p) => renderProgramActions(p),
    },
  ];

  const certExcelDataColumns: ExcelColumn<EmployeeTrainingRecordOut>[] = [
    { key: 'employeeNik', header: 'NIK', mono: true, getValue: (r) => r.employeeNik },
    {
      key: 'employeeName',
      header: 'Nama Karyawan',
      minWidth: 'min-w-[180px]',
      getValue: (r) => r.employeeName,
    },
    {
      key: 'employeeDepartment',
      header: 'Divisi',
      getValue: (r) =>
        findOptionLabel(divisions, r.employeeDepartment) || r.employeeDepartment || '-',
    },
    { key: 'trainingCode', header: 'Kode Program', mono: true, getValue: (r) => r.trainingCode },
    { key: 'title', header: 'Program Training', minWidth: 'min-w-[200px]', getValue: (r) => r.title },
    { key: 'category', header: 'Kategori', getValue: (r) => getCategoryLabel(r.category) },
    {
      key: 'attendanceStatus',
      header: 'Kehadiran',
      align: 'center',
      getValue: (r) => getAttendanceMeta(r.attendanceStatus).label,
      render: (r) => {
        const meta = getAttendanceMeta(r.attendanceStatus);
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold ${meta.badge}`}>
            {meta.label}
          </span>
        );
      },
    },
    {
      key: 'score',
      header: 'Nilai',
      align: 'center',
      mono: true,
      getValue: (r) => (r.score !== null && r.score !== undefined ? r.score : '-'),
    },
    {
      key: 'certificateNumber',
      header: 'No. Sertifikat',
      mono: true,
      getValue: (r) => r.certificateNumber || '-',
    },
    {
      key: 'certificateIssuedDate',
      header: 'Tgl Terbit',
      mono: true,
      getValue: (r) => formatDateId(r.certificateIssuedDate),
    },
    {
      key: 'certificateExpiryDate',
      header: 'Masa Berlaku',
      getValue: (r) =>
        r.certificateExpiryDate
          ? `${formatDateId(r.certificateExpiryDate)}${
              r.certificateIsExpired
                ? ' (Expired)'
                : r.certificateDaysUntilExpiry !== null && r.certificateDaysUntilExpiry <= 60
                ? ` (Sisa ${r.certificateDaysUntilExpiry} hr)`
                : ''
            }`
          : '-',
      render: (r) =>
        renderExpiryBadge(
          r.certificateExpiryDate,
          r.certificateIsExpired,
          r.certificateDaysUntilExpiry
        ),
    },
  ];

  const certExcelColumns: ExcelColumn<EmployeeTrainingRecordOut>[] = [
    ...certExcelDataColumns,
    {
      key: 'download',
      header: 'File Sertifikat',
      align: 'center',
      getValue: (r) => (r.certificateUrl ? 'Tersedia' : 'Belum Ada'),
      render: (r) => {
        const url = resolveBackendFileUrl(r.certificateUrl);
        return url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
          >
            <Download className="w-3 h-3" />
            <span>Unduh</span>
          </a>
        ) : (
          <span className="text-xs text-slate-400 italic">Belum ada</span>
        );
      },
    },
  ];

  const myExcelDataColumns: ExcelColumn<EmployeeTrainingRecordOut>[] = [
    { key: 'trainingCode', header: 'Kode Program', mono: true, getValue: (r) => r.trainingCode },
    { key: 'title', header: 'Judul Training', minWidth: 'min-w-[220px]', getValue: (r) => r.title },
    { key: 'category', header: 'Kategori', getValue: (r) => getCategoryLabel(r.category) },
    { key: 'organizer', header: 'Penyelenggara', getValue: (r) => r.organizer || '-' },
    { key: 'startDate', header: 'Tanggal', mono: true, getValue: (r) => formatDateId(r.startDate) },
    {
      key: 'attendanceStatus',
      header: 'Kehadiran',
      align: 'center',
      getValue: (r) => getAttendanceMeta(r.attendanceStatus).label,
      render: (r) => {
        const meta = getAttendanceMeta(r.attendanceStatus);
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold ${meta.badge}`}>
            {meta.label}
          </span>
        );
      },
    },
    {
      key: 'score',
      header: 'Nilai',
      align: 'center',
      mono: true,
      getValue: (r) => (r.score !== null && r.score !== undefined ? r.score : '-'),
    },
    {
      key: 'certificateNumber',
      header: 'No. Sertifikat',
      mono: true,
      getValue: (r) => r.certificateNumber || '-',
    },
    {
      key: 'certificateExpiryDate',
      header: 'Masa Berlaku',
      getValue: (r) => formatDateId(r.certificateExpiryDate),
      render: (r) =>
        renderExpiryBadge(
          r.certificateExpiryDate,
          r.certificateIsExpired,
          r.certificateDaysUntilExpiry
        ),
    },
  ];

  const myExcelColumns: ExcelColumn<EmployeeTrainingRecordOut>[] = [
    ...myExcelDataColumns,
    {
      key: 'download',
      header: 'Sertifikat',
      align: 'center',
      getValue: (r) => (r.certificateUrl ? 'Tersedia' : 'Belum Ada'),
      render: (r) => {
        const url = resolveBackendFileUrl(r.certificateUrl);
        return url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
          >
            <Download className="w-3 h-3" />
            <span>Unduh</span>
          </a>
        ) : (
          <span className="text-xs text-slate-400 italic">Belum ada</span>
        );
      },
    },
  ];

  // ═══════════════════════════════════════════════════════════════════════
  // WORKSHEET MODE: FULL-PAGE PROGRAM DETAIL & PESERTA
  // ═══════════════════════════════════════════════════════════════════════
  if (viewMode === 'detail' && detailProgramId) {
    return (
      <ProgramDetailWorksheet
        trainingId={detailProgramId}
        canManage={canManage}
        employees={employees}
        divisions={divisions}
        onBack={() => {
          setViewMode('list');
          setDetailProgramId(null);
        }}
        onEditProgram={canManage ? openEditProgram : undefined}
        onDataChanged={invalidateAllTrainingQueries}
      />
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // WORKSHEET MODE: CREATE / EDIT PROGRAM TRAINING
  // ═══════════════════════════════════════════════════════════════════════
  if (viewMode === 'create' || viewMode === 'edit') {
    const enrollSummaryCount =
      createAllActive
        ? 'SEMUA KARYAWAN AKTIF'
        : `${createEmpIds.length} KARYAWAN • ${createDepts.length} DIVISI`;

    return (
      <ExcelWorksheetShell
        onBack={() =>
          setViewMode(
            viewMode === 'edit' && editingProgram && detailProgramId === editingProgram.id
              ? 'detail'
              : 'list'
          )
        }
        backLabel="Kembali ke Daftar Program"
        docTitle={
          viewMode === 'edit' && editingProgram
            ? `EDIT PROGRAM — ${editingProgram.trainingCode}`
            : 'PROGRAM TRAINING & SERTIFIKASI BARU'
        }
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            {viewMode === 'edit' ? 'MODE EDIT' : enrollSummaryCount}
          </span>
        }
        formCode="HRD • PROGRAM TRAINING & SERTIFIKASI"
        sheetTitle={
          viewMode === 'edit'
            ? 'Edit Detail Program & Jadwal Training'
            : 'Formulir Pembuatan Program Training & Pendaftaran Peserta Massal'
        }
        modeHint="Lengkapi detail program; pada mode buat baru Anda bisa langsung mendaftarkan peserta massal"
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                setViewMode(
                  viewMode === 'edit' && editingProgram && detailProgramId === editingProgram.id
                    ? 'detail'
                    : 'list'
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Batal</span>
            </button>
            <button
              type="button"
              onClick={handleSaveProgram}
              disabled={savingProgram}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {savingProgram ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {viewMode === 'edit' ? 'Simpan Perubahan' : 'Simpan Program Training'}
              </span>
            </button>
          </>
        }
      >
        {/* Section 1: Header Grid Program */}
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2 flex items-center gap-2">
            <span className="w-5 h-5 rounded bg-emerald-600 text-white inline-flex items-center justify-center text-[11px] font-bold">
              1
            </span>
            <span>Detail Program &amp; Jadwal Pelatihan</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse table-fixed min-w-[740px]">
              <tbody>
                <tr>
                  <th className={`${EXCEL_CELL.label} w-[18%]`}>Judul Program *</th>
                  <td className={`${EXCEL_CELL.value} w-[32%]`}>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Contoh: Sertifikasi Ahli K3 Umum / ISO 9001"
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <th className={`${EXCEL_CELL.label} w-[18%]`}>Kategori *</th>
                  <td className={`${EXCEL_CELL.value} w-[32%]`}>
                    <select
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value as TrainingCategory)}
                      className={EXCEL_CELL.input}
                    >
                      {TRAINING_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>

                <tr>
                  <th className={EXCEL_CELL.label}>Penyelenggara</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={formOrganizer}
                      onChange={(e) => setFormOrganizer(e.target.value)}
                      placeholder="Contoh: Kemnaker RI / Internal HRD"
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <th className={EXCEL_CELL.label}>Instruktur / Trainer</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={formInstructor}
                      onChange={(e) => setFormInstructor(e.target.value)}
                      placeholder="Nama instruktur atau lembaga"
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>

                <tr>
                  <th className={EXCEL_CELL.label}>Lokasi</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="Contoh: Ruang Training Lt.2 / Online Zoom"
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <th className={EXCEL_CELL.label}>Status Program</th>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as TrainingStatus)}
                      className={EXCEL_CELL.input}
                    >
                      {TRAINING_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>

                <tr>
                  <th className={EXCEL_CELL.label}>Tanggal Mulai *</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="date"
                      value={formStartDate}
                      onChange={(e) => setFormStartDate(e.target.value)}
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                  <th className={EXCEL_CELL.label}>Tanggal Selesai</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="date"
                      value={formEndDate}
                      min={formStartDate || undefined}
                      onChange={(e) => setFormEndDate(e.target.value)}
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                </tr>

                <tr>
                  <th className={EXCEL_CELL.label}>Durasi (Jam)</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={formDurationHours}
                      onChange={(e) => setFormDurationHours(e.target.value)}
                      placeholder="Contoh: 8"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                  <th className={EXCEL_CELL.label}>Total Biaya (IDR)</th>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      min={0}
                      step="1000"
                      value={formCostTotal}
                      onChange={(e) => setFormCostTotal(e.target.value)}
                      placeholder="Contoh: 5000000"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                </tr>

                <tr>
                  <th className={EXCEL_CELL.label}>Deskripsi / Catatan</th>
                  <td colSpan={3} className={EXCEL_CELL.value}>
                    <textarea
                      rows={3}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="Materi pelatihan, syarat kelulusan, atau catatan tambahan..."
                      className={`${EXCEL_CELL.input} resize-y`}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 2: Panel Daftar Peserta Massal Langsung (Create mode only) */}
        {viewMode === 'create' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                <span className="w-5 h-5 rounded bg-emerald-600 text-white inline-flex items-center justify-center text-[11px] font-bold">
                  2
                </span>
                <span>Daftar Peserta Massal Langsung (Opsional — 3 Mode Dapat Digabung)</span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {enrollSummaryCount}
              </span>
            </div>

            <BulkEnrollmentPicker
              employees={employees}
              divisions={divisions}
              selectedEmpIds={createEmpIds}
              onChangeEmpIds={setCreateEmpIds}
              selectedDepts={createDepts}
              onChangeDepts={setCreateDepts}
              enrollAllActive={createAllActive}
              onChangeEnrollAllActive={setCreateAllActive}
            />
          </div>
        )}
      </ExcelWorksheetShell>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // MAIN VIEW: 3 SUB-TABS
  // ═══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-4">
      {/* Sub-Tab Navigation */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('programs')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'programs'
              ? 'bg-violet-600 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Program &amp; Sesi Training</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('certificates')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'certificates'
              ? 'bg-violet-600 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Direktori &amp; Monitoring Sertifikat</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('my_trainings')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'my_trainings'
              ? 'bg-violet-600 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Training Saya</span>
        </button>
      </div>

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: PROGRAM & SESI TRAINING                                    */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {activeTab === 'programs' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={progSearch}
                  onChange={(e) => {
                    setProgSearch(e.target.value);
                    setProgPage(1);
                  }}
                  placeholder="Cari judul, kode, penyelenggara..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <select
                value={progCategory}
                onChange={(e) => {
                  setProgCategory(e.target.value);
                  setProgPage(1);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Semua Kategori</option>
                {TRAINING_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <select
                value={progStatus}
                onChange={(e) => {
                  setProgStatus(e.target.value);
                  setProgPage(1);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Semua Status</option>
                {TRAINING_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={progDept}
                onChange={(e) => {
                  setProgDept(e.target.value);
                  setProgPage(1);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Semua Divisi</option>
                {divisions.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>

              <select
                value={progYear}
                onChange={(e) => {
                  setProgYear(e.target.value);
                  setProgPage(1);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Semua Tahun</option>
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ExcelViewToggle
                value={progTableStyle}
                onChange={setProgTableStyle}
                onExport={() =>
                  exportExcelCsv('program-training-hrd', programExcelDataColumns, programs)
                }
                exportDisabled={programs.length === 0}
              />
              {canManage && (
                <button
                  type="button"
                  onClick={openCreateProgram}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Program Training</span>
                </button>
              )}
            </div>
          </div>

          {progTableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Program & Sesi Training — Tampilan Excel"
              subtitle="Klik baris atau tombol Peserta untuk membuka worksheet detail & kelola peserta program"
              columns={programExcelColumns}
              rows={programs}
              rowKey={(p) => p.id}
              isLoading={progLoading}
              emptyText="Belum ada program training yang sesuai filter."
              onRowClick={(p) => openProgramDetail(p.id)}
              pagination={{
                page: progPage,
                totalPages: progTotalPages,
                totalItems: progTotal,
                unitLabel: 'program',
                onPrev: () => setProgPage((p) => Math.max(1, p - 1)),
                onNext: () => setProgPage((p) => Math.min(progTotalPages, p + 1)),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100/90 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wide">
                      <th className="px-3 py-3 text-center w-12 border-r border-slate-200/70">No</th>
                      <th className="px-4 py-3 border-r border-slate-200/70">Program Training</th>
                      <th className="px-3 py-3 border-r border-slate-200/70">Kategori</th>
                      <th className="px-3 py-3 border-r border-slate-200/70">Jadwal</th>
                      <th className="px-3 py-3 text-center border-r border-slate-200/70">Status</th>
                      <th className="px-3 py-3 text-center border-r border-slate-200/70">
                        Ringkasan Peserta
                      </th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-sm">
                    {progLoading ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat program
                          training...
                        </td>
                      </tr>
                    ) : programs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <BookOpen className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                          Belum ada program training.
                          {canManage && ' Klik "+ Buat Program Training" untuk membuat sesi baru.'}
                        </td>
                      </tr>
                    ) : (
                      programs.map((p, idx) => {
                        const rowNum = (progPage - 1) * 20 + idx + 1;
                        const statusMeta = getTrainingStatusMeta(p.status);
                        return (
                          <tr
                            key={p.id}
                            onClick={() => openProgramDetail(p.id)}
                            className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                          >
                              <td className="px-3 py-3 text-center font-mono text-xs text-slate-400 bg-slate-50/50 border-r border-slate-100">
                                {rowNum}
                              </td>
                              <td className="px-4 py-3 border-r border-slate-100">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">
                                    {p.trainingCode}
                                  </span>
                                  <span className="font-bold text-slate-900">{p.title}</span>
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {p.organizer || 'Internal'}
                                  {p.location ? ` • ${p.location}` : ''}
                                </div>
                              </td>
                              <td className="px-3 py-3 text-xs font-semibold text-slate-700 border-r border-slate-100 whitespace-nowrap">
                                {getCategoryLabel(p.category)}
                              </td>
                              <td className="px-3 py-3 text-xs text-slate-700 border-r border-slate-100 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1 font-mono">
                                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                  <span>{formatDateId(p.startDate)}</span>
                                  {p.endDate && p.endDate !== p.startDate && (
                                    <span>– {formatDateId(p.endDate)}</span>
                                  )}
                                </div>
                                {p.durationHours != null && (
                                  <div className="text-[11px] text-slate-400 mt-0.5 inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" /> {p.durationHours} jam
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${statusMeta.badge}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5 text-xs">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                    {p.participantCount} org
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">
                                    {p.passedCount} lulus
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-700 font-bold">
                                    {p.certifiedCount} cert
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                {renderProgramActions(p)}
                              </td>
                            </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Halaman <strong className="text-slate-900">{progPage}</strong> dari{' '}
                  <strong className="text-slate-900">{progTotalPages}</strong> • Total{' '}
                  <strong className="text-slate-900">{progTotal}</strong> program training
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={progPage <= 1}
                    onClick={() => setProgPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={progPage >= progTotalPages}
                    onClick={() => setProgPage((p) => Math.min(progTotalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: DIREKTORI & MONITORING SERTIFIKAT                          */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {activeTab === 'certificates' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={certSearch}
                  onChange={(e) => {
                    setCertSearch(e.target.value);
                    setCertPage(1);
                  }}
                  placeholder="Cari karyawan, NIK, no. sertifikat, program..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <select
                value={certDept}
                onChange={(e) => {
                  setCertDept(e.target.value);
                  setCertPage(1);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Semua Divisi</option>
                {divisions.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyCertified}
                  onChange={(e) => {
                    setOnlyCertified(e.target.checked);
                    setCertPage(1);
                  }}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-violet-600 cursor-pointer"
                />
                <span>Hanya Bersertifikat</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setExpiringFilter60((v) => !v);
                  setCertPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                  expiringFilter60
                    ? 'bg-amber-500 text-white border-amber-600 shadow-2xs'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Akan Expired ≤ 60 Hari</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ExcelViewToggle
                value={certTableStyle}
                onChange={setCertTableStyle}
                onExport={() =>
                  exportExcelCsv('direktori-sertifikat-hrd', certExcelDataColumns, certificates)
                }
                exportDisabled={certificates.length === 0}
              />
            </div>
          </div>

          {certTableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Direktori & Monitoring Sertifikat Karyawan — Tampilan Excel"
              subtitle="Pantau masa berlaku sertifikat lintas divisi • Ekspor ke CSV untuk audit ISO / K3"
              columns={certExcelColumns}
              rows={certificates}
              rowKey={(r) => r.participantId}
              isLoading={certLoading}
              emptyText="Belum ada data sertifikat yang sesuai filter."
              pagination={{
                page: certPage,
                totalPages: certTotalPages,
                totalItems: certTotal,
                unitLabel: 'rekaman sertifikat',
                onPrev: () => setCertPage((p) => Math.max(1, p - 1)),
                onNext: () => setCertPage((p) => Math.min(certTotalPages, p + 1)),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100/90 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wide">
                      <th className="px-3 py-3 text-center w-12 border-r border-slate-200/70">No</th>
                      <th className="px-4 py-3 border-r border-slate-200/70">Karyawan</th>
                      <th className="px-4 py-3 border-r border-slate-200/70">Program Training</th>
                      <th className="px-3 py-3 text-center border-r border-slate-200/70">
                        Status &amp; Nilai
                      </th>
                      <th className="px-3 py-3 border-r border-slate-200/70">Sertifikat</th>
                      <th className="px-3 py-3 border-r border-slate-200/70">Masa Berlaku</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-sm">
                    {certLoading ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat direktori
                          sertifikat...
                        </td>
                      </tr>
                    ) : certificates.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <Award className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                          Tidak ada data sertifikat yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      certificates.map((r, idx) => {
                        const rowNum = (certPage - 1) * 20 + idx + 1;
                        const attMeta = getAttendanceMeta(r.attendanceStatus);
                        const certUrl = resolveBackendFileUrl(r.certificateUrl);
                        return (
                          <tr key={r.participantId} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-3 py-3 text-center font-mono text-xs text-slate-400 bg-slate-50/50 border-r border-slate-100">
                              {rowNum}
                            </td>
                            <td className="px-4 py-3 border-r border-slate-100">
                              <div className="font-bold text-slate-900">{r.employeeName}</div>
                              <div className="text-xs text-slate-500">
                                {r.employeeNik} •{' '}
                                {findOptionLabel(divisions, r.employeeDepartment) ||
                                  r.employeeDepartment ||
                                  '-'}
                              </div>
                            </td>
                            <td className="px-4 py-3 border-r border-slate-100">
                              <div className="font-semibold text-slate-900">{r.title}</div>
                              <div className="text-xs text-slate-500">
                                <span className="font-mono">{r.trainingCode}</span> •{' '}
                                {getCategoryLabel(r.category)}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold ${attMeta.badge}`}
                              >
                                {attMeta.label}
                              </span>
                              <div className="text-xs font-mono text-slate-600 mt-0.5">
                                Nilai: <strong>{r.score !== null ? r.score : '-'}</strong>
                              </div>
                            </td>
                            <td className="px-3 py-3 border-r border-slate-100 whitespace-nowrap">
                              <div className="text-xs font-mono font-bold text-slate-800">
                                {r.certificateNumber || '-'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Terbit: {formatDateId(r.certificateIssuedDate)}
                              </div>
                            </td>
                            <td className="px-3 py-3 border-r border-slate-100 whitespace-nowrap">
                              {renderExpiryBadge(
                                r.certificateExpiryDate,
                                r.certificateIsExpired,
                                r.certificateDaysUntilExpiry
                              )}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {certUrl ? (
                                <a
                                  href={certUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Lihat / Unduh</span>
                                </a>
                              ) : (
                                <span className="text-xs text-slate-400 italic">Belum ada file</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Halaman <strong className="text-slate-900">{certPage}</strong> dari{' '}
                  <strong className="text-slate-900">{certTotalPages}</strong> • Total{' '}
                  <strong className="text-slate-900">{certTotal}</strong> rekaman
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={certPage <= 1}
                    onClick={() => setCertPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={certPage >= certTotalPages}
                    onClick={() => setCertPage((p) => Math.min(certTotalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: TRAINING SAYA — SELF-SERVICE                               */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {activeTab === 'my_trainings' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Riwayat Training &amp; Sertifikat Saya
              </h3>
              <p className="text-xs text-slate-500">
                Daftar seluruh pelatihan yang Anda ikuti beserta nilai dan dokumen sertifikat.
              </p>
            </div>
            <ExcelViewToggle
              value={myTableStyle}
              onChange={setMyTableStyle}
              onExport={() =>
                exportExcelCsv('training-saya', myExcelDataColumns, myTrainings)
              }
              exportDisabled={myTrainings.length === 0}
            />
          </div>

          {myTableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Riwayat Training Saya — Tampilan Excel"
              subtitle="Ekspor riwayat pelatihan dan sertifikat pribadi ke CSV"
              columns={myExcelColumns}
              rows={myTrainings}
              rowKey={(r) => r.participantId}
              isLoading={myLoading}
              emptyText="Anda belum terdaftar di program training mana pun."
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100/90 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wide">
                      <th className="px-3 py-3 text-center w-12 border-r border-slate-200/70">No</th>
                      <th className="px-4 py-3 border-r border-slate-200/70">Program Training</th>
                      <th className="px-3 py-3 border-r border-slate-200/70">Tanggal</th>
                      <th className="px-3 py-3 text-center border-r border-slate-200/70">
                        Status &amp; Nilai
                      </th>
                      <th className="px-3 py-3 border-r border-slate-200/70">No. Sertifikat</th>
                      <th className="px-3 py-3 border-r border-slate-200/70">Masa Berlaku</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Sertifikat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-sm">
                    {myLoading ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat riwayat
                          training Anda...
                        </td>
                      </tr>
                    ) : myTrainings.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <GraduationCap className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                          Anda belum terdaftar pada program training apa pun.
                        </td>
                      </tr>
                    ) : (
                      myTrainings.map((r, idx) => {
                        const attMeta = getAttendanceMeta(r.attendanceStatus);
                        const certUrl = resolveBackendFileUrl(r.certificateUrl);
                        return (
                          <tr key={r.participantId} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-3 py-3 text-center font-mono text-xs text-slate-400 bg-slate-50/50 border-r border-slate-100">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3 border-r border-slate-100">
                              <div className="font-bold text-slate-900">{r.title}</div>
                              <div className="text-xs text-slate-500">
                                <span className="font-mono">{r.trainingCode}</span> •{' '}
                                {getCategoryLabel(r.category)} • {r.organizer || 'Internal'}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-xs font-mono text-slate-700 border-r border-slate-100 whitespace-nowrap">
                              {formatDateId(r.startDate)}
                              {r.endDate && r.endDate !== r.startDate
                                ? ` – ${formatDateId(r.endDate)}`
                                : ''}
                            </td>
                            <td className="px-3 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold ${attMeta.badge}`}
                              >
                                {attMeta.label}
                              </span>
                              <div className="text-xs font-mono text-slate-600 mt-0.5">
                                Nilai: <strong>{r.score !== null ? r.score : '-'}</strong>
                              </div>
                            </td>
                            <td className="px-3 py-3 font-mono text-xs font-bold text-slate-800 border-r border-slate-100 whitespace-nowrap">
                              {r.certificateNumber || <span className="text-slate-400 font-normal">-</span>}
                            </td>
                            <td className="px-3 py-3 border-r border-slate-100 whitespace-nowrap">
                              {renderExpiryBadge(
                                r.certificateExpiryDate,
                                r.certificateIsExpired,
                                r.certificateDaysUntilExpiry
                              )}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {certUrl ? (
                                <a
                                  href={certUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Unduh Sertifikat</span>
                                </a>
                              ) : (
                                <span className="text-xs text-slate-400 italic">Belum tersedia</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Soft-Delete Program Confirmation Modal */}
      <ConfirmActionModal
        open={Boolean(deleteProgramTarget)}
        variant="danger"
        title="Hapus Program Training?"
        message={`Hapus program "${deleteProgramTarget?.title || ''}" (${deleteProgramTarget?.trainingCode || ''})? Program akan diarsipkan (soft-delete).`}
        confirmLabel="Ya, Hapus Program"
        loading={deletingProgram}
        onConfirm={handleDeleteProgramConfirm}
        onCancel={() => setDeleteProgramTarget(null)}
      />
    </div>
  );
};
