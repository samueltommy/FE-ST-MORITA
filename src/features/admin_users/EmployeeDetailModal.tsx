import React, { useState } from 'react';
import {
  Users,
  X,
  Loader2,
  Upload,
  FileText,
  Lock,
  CheckCircle2,
  AlertCircle,
  CalendarPlus,
  UserPlus,
  Award,
  ExternalLink,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getEmployeeByIdApi,
  uploadAndAttachEmployeeDocumentsApi,
  resolveBackendFileUrl,
  extendEmployeeContractApi,
  provisionEmployeeAccountApi,
  getTrainingsByEmployeeApi,
} from '../../services/hrdService';
import { OFFICIAL_DIVISIONS } from '../../types';
import type { ContractHistoryItem, EmployeeTrainingRecordOut } from '../../types/hrd';
import {
  useSystemChoices,
  findOptionLabel,
  DEFAULT_DIVISIONS,
  DEFAULT_USER_LEVELS,
  DEFAULT_EMPLOYMENT_STATUSES,
  DEFAULT_MARITAL_STATUSES,
} from '../../hooks/useSystemChoices';
import { pick, normalizeChildren, todayIso } from './employeeFormUtils';
import { DocumentPreview } from './EmployeeDocumentUpload';

interface EmployeeDetailModalProps {
  employee: any;
  canViewSensitive: boolean;
  canManage: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

const Row: React.FC<{ label: string; value?: React.ReactNode; mono?: boolean }> = ({ label, value, mono }) => (
  <>
    <div className="text-slate-500 dark:text-slate-400">{label}</div>
    <div className={`font-bold text-slate-800 dark:text-slate-200 break-words ${mono ? 'font-mono' : ''}`}>
      {value === undefined || value === null || value === '' ? '-' : value}
    </div>
  </>
);

const Heading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="text-xs font-bold text-blue-600 uppercase tracking-widest mb-2 border-b border-slate-100 dark:border-slate-800 pb-1">
    {children}
  </h3>
);

export const EmployeeDetailModal: React.FC<EmployeeDetailModalProps> = ({
  employee,
  canViewSensitive,
  canManage,
  onClose,
  onUpdated,
}) => {
  const employeeId = employee?.id ? String(employee.id) : '';
  const { data: allChoices } = useSystemChoices();

  // Fetch fresh detail from GET /hrd/employees/{id}
  const { data: detail, isLoading, refetch } = useQuery({
    queryKey: ['hrd', 'employee', employeeId],
    queryFn: () => getEmployeeByIdApi(employeeId),
    enabled: !!employeeId,
  });
  const emp: any = { ...(employee || {}), ...((detail as any) || {}) };

  // Fetch read-only training & certificate records from GET /hrd/trainings/by-employee/{id}
  const { data: employeeTrainings = [], isLoading: isLoadingTrainings } = useQuery<EmployeeTrainingRecordOut[]>({
    queryKey: ['hrd', 'trainings', 'by-employee', employeeId],
    queryFn: () => getTrainingsByEmployeeApi(employeeId),
    enabled: !!employeeId,
  });

  // ── Inline "+ Perpanjang Kontrak" panel state ──
  const [showExtendContract, setShowExtendContract] = useState(false);
  const [extendStartDate, setExtendStartDate] = useState('');
  const [extendEndDate, setExtendEndDate] = useState('');
  const [extendNotes, setExtendNotes] = useState('');
  const [extendingContract, setExtendingContract] = useState(false);

  // ── Inline "+ Buat Akun Login" panel state ──
  const [showProvisionAccount, setShowProvisionAccount] = useState(false);
  const [provUsername, setProvUsername] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provPassword, setProvPassword] = useState('');
  const [provUserLevel, setProvUserLevel] = useState('L3_STAFF');
  const [provDeptAccess, setProvDeptAccess] = useState<string[]>([]);
  const [provisioningAccount, setProvisioningAccount] = useState(false);

  // ── Cara B: upload & attach directly ──
  const [ktp, setKtp] = useState<File | null>(null);
  const [kk, setKk] = useState<File | null>(null);
  const [npwp, setNpwp] = useState<File | null>(null);
  const [ijazah, setIjazah] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleDirectUpload = async () => {
    if (!ktp && !kk && !npwp && !ijazah) {
      setUploadMsg({ ok: false, text: 'Pilih minimal satu file dokumen.' });
      return;
    }
    setUploading(true);
    setUploadMsg(null);
    try {
      await uploadAndAttachEmployeeDocumentsApi(employeeId, {
        ktpPhoto: ktp,
        kkPhoto: kk,
        npwpPhoto: npwp,
        ijazahPhoto: ijazah,
      });
      setKtp(null); setKk(null); setNpwp(null); setIjazah(null);
      setUploadMsg({ ok: true, text: 'Dokumen berhasil diunggah & dilampirkan ke data karyawan.' });
      await refetch();
      onUpdated?.();
    } catch (err: any) {
      const d = err?.response?.data?.detail || err?.response?.data?.message || err?.message;
      setUploadMsg({ ok: false, text: typeof d === 'string' ? d : 'Gagal mengunggah dokumen.' });
    } finally {
      setUploading(false);
    }
  };

  const departments = allChoices?.departments?.length ? allChoices.departments : DEFAULT_DIVISIONS;
  const levels = allChoices?.userLevels?.length ? allChoices.userLevels : DEFAULT_USER_LEVELS;
  const rawStatuses = allChoices?.employmentStatuses?.length ? allChoices.employmentStatuses : DEFAULT_EMPLOYMENT_STATUSES;
  const statuses = rawStatuses.some((s) => s.value === 'DAILY')
    ? rawStatuses
    : [
        ...rawStatuses.slice(0, 2),
        { value: 'DAILY', label: 'Harian (Pekerja Harian Lepas)', badgeVariant: 'secondary', badge_variant: 'secondary' },
        ...rawStatuses.slice(2),
      ];
  const maritals = allChoices?.maritalStatuses?.length ? allChoices.maritalStatuses : DEFAULT_MARITAL_STATUSES;

  const children = normalizeChildren(emp.children);
  const salary = pick<number>(emp, 'basic_salary');
  const marital = pick<string>(emp, 'marital_status');
  const empStatus = pick<string>(emp, 'employment_status');
  const contractStart = pick<string>(emp, 'contract_start_date')?.slice(0, 10);
  const contractEnd = pick<string>(emp, 'contract_end_date')?.slice(0, 10);
  const contractExt = pick<number>(emp, 'contract_extension_count');
  const contractDaysRemaining = pick<number>(emp, 'contract_days_remaining');
  const contractHistory: ContractHistoryItem[] = Array.isArray(emp.contractHistory)
    ? emp.contractHistory
    : Array.isArray(emp.contract_history)
      ? emp.contract_history
      : [];
  const bloodType = pick<string>(emp, 'blood_type');
  const motherName = pick<string>(emp, 'mother_name');
  const hasAccountRaw = pick<boolean>(emp, 'has_account');
  const hasAccount =
    typeof hasAccountRaw === 'boolean'
      ? hasAccountRaw
      : Boolean(pick(emp, 'username') || pick(emp, 'keycloak_user_id') || pick(emp, 'user_id'));

  const openExtendPanel = () => {
    if (!showExtendContract) {
      setExtendStartDate(contractEnd || todayIso());
      setExtendEndDate('');
      setExtendNotes('');
    }
    setShowExtendContract((v) => !v);
  };

  const handleExtendContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendStartDate || !extendEndDate) {
      toast.error('Tanggal mulai dan tanggal berakhir kontrak baru wajib diisi.');
      return;
    }
    if (extendEndDate < extendStartDate) {
      toast.error('Tanggal berakhir kontrak tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    setExtendingContract(true);
    try {
      await extendEmployeeContractApi(employeeId, {
        new_start_date: extendStartDate,
        new_end_date: extendEndDate,
        notes: extendNotes.trim() || null,
      });
      toast.success('Kontrak karyawan berhasil diperpanjang.');
      setShowExtendContract(false);
      await refetch();
      onUpdated?.();
    } catch (err: any) {
      const d = err?.response?.data?.detail || err?.response?.data?.message || err?.message;
      toast.error(typeof d === 'string' ? d : 'Gagal memperpanjang kontrak.');
    } finally {
      setExtendingContract(false);
    }
  };

  const openProvisionPanel = () => {
    if (!showProvisionAccount) {
      const fullName = String(pick(emp, 'full_name') || emp.name || '');
      const parts = fullName.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
      const slug = parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1]}` : parts[0] || '';
      const dept = String(pick(emp, 'department') || 'HRD');
      setProvUsername(slug ? slug.replace(/\./g, '_') : '');
      setProvEmail(emp.email || (slug ? `${slug}@stmorita.co.id` : ''));
      setProvPassword('');
      setProvUserLevel(String(pick(emp, 'user_level') || 'L3_STAFF'));
      setProvDeptAccess([dept]);
    }
    setShowProvisionAccount((v) => !v);
  };

  const handleProvisionAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (provUsername.trim().length < 3) {
      toast.error('Username minimal 3 karakter.');
      return;
    }
    if (!provEmail.trim()) {
      toast.error('Email wajib diisi.');
      return;
    }
    if (provPassword.length < 8) {
      toast.error('Password sementara minimal 8 karakter.');
      return;
    }
    setProvisioningAccount(true);
    try {
      const res = await provisionEmployeeAccountApi(employeeId, {
        username: provUsername.trim(),
        email: provEmail.trim(),
        password: provPassword,
        user_level: provUserLevel,
        department_access: provDeptAccess.length > 0 ? provDeptAccess : undefined,
      });
      if (res.keycloakSynced === false) {
        toast.warning('Akun login berhasil dibuat di DB, namun sinkronisasi Keycloak sedang offline.');
      } else {
        toast.success('Akun login ERP berhasil dibuat & tersinkron ke Keycloak.');
      }
      setShowProvisionAccount(false);
      await refetch();
      onUpdated?.();
    } catch (err: any) {
      const d = err?.response?.data?.detail || err?.response?.data?.message || err?.message;
      toast.error(typeof d === 'string' ? d : 'Gagal membuat akun login.');
    } finally {
      setProvisioningAccount(false);
    }
  };

  const renderContractDaysBadge = (days: number) => {
    const cls =
      days <= 14
        ? 'bg-rose-100 text-rose-700 border-rose-200'
        : days <= 30
          ? 'bg-amber-100 text-amber-700 border-amber-200'
          : 'bg-emerald-100 text-emerald-700 border-emerald-200';
    const text = days < 0 ? `Habis (${Math.abs(days)} hari lalu)` : days === 0 ? 'Berakhir Hari Ini' : `Sisa ${days} hari`;
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold ${cls}`}>
        {text}
      </span>
    );
  };

  const fileInput = (label: string, file: File | null, setFile: (f: File | null) => void) => (
    <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-blue-50 cursor-pointer">
      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
      <span className="truncate">{file ? file.name : label}</span>
      <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-5xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h2 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <span>Detail Lengkap Karyawan</span>
            {isLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
          </h2>
          <button onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" title="Tutup">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-5">
              <div>
                <Heading>Identitas, Divisi & Akun</Heading>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Row label="No Karyawan (NIK)" value={emp.nik} mono />
                  <Row label="Nama Lengkap" value={pick(emp, 'full_name') || emp.name} />
                  <Row label="Divisi" value={pick(emp, 'department') && `${findOptionLabel(departments, pick(emp, 'department'))} (${pick(emp, 'department')})`} />
                  <Row label="Level Akses" value={findOptionLabel(levels, pick(emp, 'user_level'))} />
                  <Row
                    label="Akun Login ERP"
                    value={
                      <div className="flex flex-wrap items-center gap-2">
                        {hasAccount ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                            Aktif ({pick(emp, 'username') ? `@${pick(emp, 'username')}` : 'Aktif'})
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                              Tanpa Akun Login
                            </span>
                            {canManage && employeeId && (
                              <button
                                type="button"
                                onClick={openProvisionPanel}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <UserPlus className="w-3 h-3" />
                                + Buat Akun Login
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    }
                  />
                  <Row label="Email" value={emp.email} mono />
                  <Row label="Status Kepegawaian" value={findOptionLabel(statuses, empStatus)} />
                  <Row label="Tanggal Masuk Kerja" value={pick(emp, 'join_date')?.slice(0, 10)} />
                  {(empStatus === 'CONTRACT' || contractStart || contractEnd || contractHistory.length > 0) && (
                    <>
                      <Row
                        label="Periode Kontrak"
                        value={
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>
                              {contractStart || contractEnd
                                ? `${contractStart || '-'} s/d ${contractEnd || '-'}`
                                : '-'}
                            </span>
                            {typeof contractDaysRemaining === 'number' &&
                              renderContractDaysBadge(contractDaysRemaining)}
                          </div>
                        }
                        mono
                      />
                      <Row
                        label="Perpanjangan Kontrak"
                        value={
                          <div className="flex flex-wrap items-center gap-2">
                            <span>
                              {contractExt !== undefined && contractExt !== null
                                ? Number(contractExt) === 0
                                  ? 'Kontrak Awal (0x perpanjangan)'
                                  : `Diperpanjang ${contractExt}x`
                                : '-'}
                            </span>
                            {canManage && empStatus === 'CONTRACT' && employeeId && (
                              <button
                                type="button"
                                onClick={openExtendPanel}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                + Perpanjang Kontrak
                              </button>
                            )}
                          </div>
                        }
                      />
                    </>
                  )}
                </div>

                {/* Inline Panel: + Buat Akun Login */}
                {!hasAccount && canManage && showProvisionAccount && (
                  <form
                    onSubmit={handleProvisionAccount}
                    className="mt-3 p-3.5 rounded-xl border border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-800 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5" /> Buat Akun Login ERP (Keycloak)
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowProvisionAccount(false)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Username *</label>
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={provUsername}
                          onChange={(e) => setProvUsername(e.target.value)}
                          placeholder="nama_karyawan"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Email *</label>
                        <input
                          type="email"
                          required
                          value={provEmail}
                          onChange={(e) => setProvEmail(e.target.value)}
                          placeholder="nama@stmorita.co.id"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Password Sementara *</label>
                        <input
                          type="text"
                          required
                          minLength={8}
                          value={provPassword}
                          onChange={(e) => setProvPassword(e.target.value)}
                          placeholder="Min. 8 karakter"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Level Akses *</label>
                        <select
                          value={provUserLevel}
                          onChange={(e) => setProvUserLevel(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                        >
                          {levels.map((l) => (
                            <option key={l.value} value={l.value}>{l.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <span className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Akses Divisi:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {OFFICIAL_DIVISIONS.map((divCode) => {
                          const checked = provDeptAccess.includes(divCode);
                          return (
                            <label
                              key={divCode}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer ${
                                checked
                                  ? 'bg-blue-100 border-blue-300 text-blue-800'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setProvDeptAccess((prev) =>
                                    checked ? prev.filter((d) => d !== divCode) : [...prev, divCode]
                                  )
                                }
                                className="accent-blue-600"
                              />
                              <span>{divCode}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowProvisionAccount(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={provisioningAccount}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {provisioningAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Buat Akun
                      </button>
                    </div>
                  </form>
                )}

                {/* Inline Panel: + Perpanjang Kontrak */}
                {canManage && empStatus === 'CONTRACT' && showExtendContract && (
                  <form
                    onSubmit={handleExtendContract}
                    className="mt-3 p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/70 dark:bg-indigo-950/30 dark:border-indigo-800 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                        <CalendarPlus className="w-3.5 h-3.5" /> Perpanjang Kontrak Kerja (PKWT)
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowExtendContract(false)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Tanggal Mulai Baru *</label>
                        <input
                          type="date"
                          required
                          value={extendStartDate}
                          onChange={(e) => setExtendStartDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Tanggal Berakhir Baru *</label>
                        <input
                          type="date"
                          required
                          min={extendStartDate || undefined}
                          value={extendEndDate}
                          onChange={(e) => setExtendEndDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Catatan (Opsional)</label>
                        <input
                          type="text"
                          value={extendNotes}
                          onChange={(e) => setExtendNotes(e.target.value)}
                          placeholder="Contoh: Perpanjangan kontrak 1 tahun - performa baik"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowExtendContract(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={extendingContract}
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {extendingContract && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Simpan Perpanjangan
                      </button>
                    </div>
                  </form>
                )}

                {/* Riwayat Kontrak */}
                {(empStatus === 'CONTRACT' || contractHistory.length > 0) && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                      Riwayat Kontrak ({contractHistory.length})
                    </div>
                    {contractHistory.length > 0 ? (
                      <div className="space-y-1.5">
                        {contractHistory.map((h, idx) => {
                          const extNo = h.extensionNo ?? h.extension_no ?? idx;
                          const sDate = (h.startDate || h.start_date || '-').slice(0, 10);
                          const eDate = (h.endDate || h.end_date || '-').slice(0, 10);
                          return (
                            <div
                              key={idx}
                              className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-xs flex flex-col gap-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                                  {Number(extNo) === 0 ? 'Kontrak Awal (#0)' : `Perpanjangan #${extNo}`}
                                </span>
                                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                  {sDate} s/d {eDate}
                                </span>
                              </div>
                              {h.notes && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">{h.notes}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400 italic">Belum ada riwayat perpanjangan kontrak.</div>
                    )}
                  </div>
                )}
              </div>
              <div>
                <Heading>Dokumen Legal & BPJS</Heading>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Row label="No KTP" value={pick(emp, 'identity_card_number')} mono />
                  <Row label="No NPWP" value={pick(emp, 'npwp_number')} mono />
                  <Row label="BPJS Kesehatan" value={pick(emp, 'bpjs_kesehatan')} mono />
                  <Row label="BPJS Ketenagakerjaan" value={pick(emp, 'bpjs_ketenagakerjaan')} mono />
                </div>
              </div>
              <div>
                <Heading>Payroll & Rekening</Heading>
                {canViewSensitive ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <Row label="Gaji Pokok" value={salary != null ? `Rp ${Number(salary).toLocaleString('id-ID')}` : undefined} />
                    <Row label="Bank" value={pick(emp, 'bank_name')} />
                    <Row label="No. Rekening" value={pick(emp, 'bank_account_number')} mono />
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 italic flex items-center gap-1.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800">
                    <Lock className="w-3.5 h-3.5" /> Gaji pokok & nomor rekening disembunyikan untuk level Staff (L3).
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-5">
              <div>
                <Heading>Data Pribadi</Heading>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Row label="Tempat / Tgl Lahir" value={[pick(emp, 'place_of_birth'), pick(emp, 'date_of_birth')].filter(Boolean).join(', ')} />
                  <Row label="Agama" value={emp.religion} />
                  <Row label="Golongan Darah" value={bloodType} />
                  <Row label="No. HP (Pribadi)" value={pick(emp, 'phone_number')} mono />
                  <Row label="Pendidikan Terakhir" value={pick(emp, 'last_education')} />
                  <div className="col-span-2 text-slate-500 dark:text-slate-400">Alamat</div>
                  <div className="col-span-2 font-medium text-slate-800 dark:text-slate-200 p-2 bg-slate-50 dark:bg-slate-800 rounded-lg whitespace-pre-line">
                    {emp.address || '-'}
                  </div>
                </div>
              </div>
              <div>
                <Heading>Keluarga & Kontak Darurat</Heading>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Row label="Kontak Darurat" value={pick(emp, 'emergency_contact_phone')} mono />
                  <Row label="Status Hubungan" value={pick(emp, 'emergency_contact_relationship')} />
                  <Row label="Status Pernikahan" value={marital ? findOptionLabel(maritals, marital) : undefined} />
                  {marital === 'MARRIED' && <Row label="Nama Pasangan" value={pick(emp, 'spouse_name')} />}
                  {(marital === 'SINGLE' || motherName) && <Row label="Nama Ibu Kandung" value={motherName} />}
                </div>
                <div className="mt-3">
                  <div className="text-xs text-slate-500 mb-1">Data Anak ({children.length}):</div>
                  {children.length > 0 ? (
                    <div className="space-y-1">
                      {children.map((c, i) => (
                        <div key={i} className="flex justify-between p-1.5 bg-slate-50 dark:bg-slate-800 rounded text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{c.name}</span>
                          <span className="text-slate-500">{c.age} tahun</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 italic">Tidak ada data anak.</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Riwayat Training & Sertifikat (read-only dari GET /hrd/trainings/by-employee/{id}) */}
          <div>
            <Heading>
              <span className="inline-flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" />
                Riwayat Training &amp; Sertifikat ({employeeTrainings.length})
              </span>
            </Heading>
            {isLoadingTrainings ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Memuat riwayat training &amp; sertifikat...
              </div>
            ) : employeeTrainings.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="text-left px-3 py-2">Program Training</th>
                      <th className="text-left px-3 py-2">Kategori</th>
                      <th className="text-left px-3 py-2">Penyelenggara</th>
                      <th className="text-left px-3 py-2">Tanggal</th>
                      <th className="text-left px-3 py-2">Kehadiran &amp; Nilai</th>
                      <th className="text-left px-3 py-2">Sertifikat &amp; Masa Berlaku</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {employeeTrainings.map((t) => {
                      const url = resolveBackendFileUrl(t.certificateUrl);
                      const expiryBadge = t.certificateIsExpired ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                          Kedaluwarsa
                        </span>
                      ) : typeof t.certificateDaysUntilExpiry === 'number' && t.certificateDaysUntilExpiry <= 60 ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold">
                          Sisa {t.certificateDaysUntilExpiry} hari
                        </span>
                      ) : null;
                      return (
                        <tr key={t.participantId || `${t.trainingId}-${t.startDate}`}>
                          <td className="px-3 py-2 font-bold text-slate-800 dark:text-slate-200">{t.title}</td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                              {t.category}
                            </span>
                          </td>
                          <td className="px-3 py-2">{t.organizer || '-'}</td>
                          <td className="px-3 py-2 font-mono">{t.startDate ? t.startDate.slice(0, 10) : '-'}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold text-[10px]">
                                {t.attendanceStatus}
                              </span>
                              {t.score !== null && t.score !== undefined && (
                                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                                  Skor: {t.score}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {t.certificateNumber ? (
                                  <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                    {t.certificateNumber}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 italic">-</span>
                                )}
                                {expiryBadge}
                              </div>
                              {url && (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-blue-600 font-bold hover:underline"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Unduh Sertifikat
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-xs text-slate-400 italic">Belum ada riwayat training &amp; sertifikat.</div>
            )}
          </div>

          {/* Dokumen Karyawan */}
          <div>
            <Heading>Dokumen Karyawan</Heading>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <DocumentPreview label="Foto KTP" url={pick(emp, 'ktp_photo_url')} />
              <DocumentPreview label="Kartu Keluarga (KK)" url={pick(emp, 'kk_photo_url')} />
              <DocumentPreview label="Kartu NPWP" url={pick(emp, 'npwp_photo_url')} />
              <DocumentPreview label="Ijazah Terakhir" url={pick(emp, 'ijazah_photo_url')} />
            </div>
          </div>

          {/* Cara B — Upload & lampirkan langsung */}
          {canManage && employeeId && (
            <div className="p-4 rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 space-y-3">
              <div className="text-xs font-black text-blue-700 uppercase tracking-widest flex items-center gap-2">
                <Upload className="w-4 h-4" /> Unggah & Lampirkan Dokumen Langsung
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {fileInput('Foto KTP', ktp, setKtp)}
                {fileInput('Kartu Keluarga', kk, setKk)}
                {fileInput('Kartu NPWP', npwp, setNpwp)}
                {fileInput('Ijazah Terakhir', ijazah, setIjazah)}
              </div>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                {uploadMsg ? (
                  <span className={`text-xs font-bold flex items-center gap-1 ${uploadMsg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {uploadMsg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    {uploadMsg.text}
                  </span>
                ) : <span />}
                <button type="button" onClick={handleDirectUpload} disabled={uploading}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  Unggah ke Data Karyawan
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 shrink-0 flex justify-end">
          <button onClick={onClose} className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white cursor-pointer">
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};

