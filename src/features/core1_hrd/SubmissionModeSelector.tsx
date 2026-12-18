import React, { useMemo, useState } from 'react';
import { CheckCircle2, Search, User, Users } from 'lucide-react';
import { SubmissionMode, TeamMemberOption } from '../../services/hrdService';

interface Props {
  canSubmitOnBehalf: boolean;
  submissionMode: SubmissionMode;
  onModeChange: (mode: SubmissionMode) => void;
  members: TeamMemberOption[];
  isLoadingMembers?: boolean;
  onlyWithoutAccount: boolean;
  onOnlyWithoutAccountChange: (val: boolean) => void;
  selectedEmployeeId: string;
  onSelectEmployeeId: (id: string) => void;
  showLeaveQuota?: boolean;
}

export const SubmissionModeSelector: React.FC<Props> = ({
  canSubmitOnBehalf,
  submissionMode,
  onModeChange,
  members,
  isLoadingMembers = false,
  onlyWithoutAccount,
  onOnlyWithoutAccountChange,
  selectedEmployeeId,
  onSelectEmployeeId,
  showLeaveQuota = true,
}) => {
  const [search, setSearch] = useState('');

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (onlyWithoutAccount && m.hasAccount) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.nik.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q)
      );
    });
  }, [members, search, onlyWithoutAccount]);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedEmployeeId) || null,
    [members, selectedEmployeeId]
  );

  if (!canSubmitOnBehalf) return null;

  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-xs space-y-2.5 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-700">Mode Pengajuan:</span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
          <button
            type="button"
            onClick={() => onModeChange('SELF')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-colors cursor-pointer ${
              submissionMode === 'SELF'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Untuk Diri Sendiri</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('ON_BEHALF')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-colors cursor-pointer ${
              submissionMode === 'ON_BEHALF'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Untuk Karyawan / Bawahan</span>
          </button>
        </div>
      </div>

      {submissionMode === 'ON_BEHALF' && (
        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, NIK, atau divisi karyawan..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyWithoutAccount}
                onChange={(e) => onOnlyWithoutAccountChange(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Hanya yang tanpa akun</span>
            </label>
          </div>

          <div>
            <select
              value={selectedEmployeeId}
              onChange={(e) => onSelectEmployeeId(e.target.value)}
              disabled={isLoadingMembers}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none cursor-pointer"
            >
              <option value="">
                {isLoadingMembers
                  ? 'Memuat daftar karyawan...'
                  : `-- Pilih Karyawan (${filteredMembers.length} tersedia) --`}
              </option>
              {filteredMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.nik}) — {m.hasAccount ? 'Punya Akun' : '[Tanpa Akun]'}
                  {showLeaveQuota ? ` • Sisa Cuti: ${m.remainingLeaveQuota} hr` : ''}
                </option>
              ))}
            </select>
          </div>

          {selectedMember && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-indigo-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900">{selectedMember.fullName}</span>
                <span className="font-mono text-[11px] text-slate-500">{selectedMember.nik}</span>
                <span className="text-[11px] text-slate-500">• {selectedMember.department}</span>
                {!selectedMember.hasAccount && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700 text-[10px] font-bold">
                    Tanpa Akun
                  </span>
                )}
              </div>
              {showLeaveQuota && (
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                  Sisa Cuti Aktif: {selectedMember.remainingLeaveQuota} hari
                </span>
              )}
            </div>
          )}

          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px]">
            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" />
            <span>
              Karena diajukan langsung oleh Atasan, persetujuan Tahap 1 (Atasan) otomatis disetujui dan form langsung diteruskan ke HRD (<b>PENDING_HRD</b>).
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
