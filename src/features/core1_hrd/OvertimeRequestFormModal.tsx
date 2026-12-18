import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar as CalendarIcon, CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  createOvertimeRequestApi,
  getHrdTeamMembersApi,
  getMyEmployeeProfileApi,
  OvertimeCompensation,
  OvertimeRequestRecord,
  printHrdReport,
  updateOvertimeItemReplacementDateApi,
} from '../../services/hrdService';
import { useAuthStore } from '../../store/useAuthStore';
import { useRBAC } from '../../hooks/useRBAC';
import { OFFICIAL_DIVISIONS } from '../../types';
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from './PaperFormSheet';

interface DraftOvertimeItem {
  id?: string;
  employeeId: string;
  employeeName: string;
  jobDescription: string;
  startTime: string;
  endTime: string;
  isConfirmed: boolean;
  replacementDate: string;
}

function calcDurationHours(start: string, end: string): number {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  let diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin < 0) diffMin += 24 * 60; // lintas tengah malam
  return Math.round((diffMin / 60) * 100) / 100;
}

interface Props {
  open: boolean;
  record?: OvertimeRequestRecord | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const OvertimeRequestFormModal: React.FC<Props> = ({
  open,
  record,
  onClose,
  onSuccess,
}) => {
  const user = useAuthStore((s) => s.user);
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canEditReplacementDate =
    isSuperAdmin || isExecutive || isAdminBidang || userDivision === 'HRD';
  const isReadOnly = !!record;

  const { data: myProfile } = useQuery({
    queryKey: ['myEmployeeProfile'],
    queryFn: getMyEmployeeProfileApi,
    enabled: open && !record,
  });

  const { data: teamRes } = useQuery({
    queryKey: ['hrdTeamMembers', 'overtime'],
    queryFn: () => getHrdTeamMembersApi(),
    enabled: open && !record,
    staleTime: 30_000,
  });

  const members = teamRes?.members || [];
  const todayStr = new Date().toISOString().split('T')[0];

  const [overtimeDate, setOvertimeDate] = useState(todayStr);
  const [plannedTimeRange, setPlannedTimeRange] = useState('17:00 - 20:00');
  const [department, setDepartment] = useState('PRODUKSI_QC');
  const [coordinatorName, setCoordinatorName] = useState('');
  const [supervisorName, setSupervisorName] = useState('');
  const [reason, setReason] = useState('');
  const [compensationType, setCompensationType] = useState<OvertimeCompensation>('DIUANGKAN');
  const [defaultReplacementDate, setDefaultReplacementDate] = useState('');
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [items, setItems] = useState<DraftOvertimeItem[]>([
    {
      employeeId: '',
      employeeName: '',
      jobDescription: '',
      startTime: '17:00',
      endTime: '20:00',
      isConfirmed: true,
      replacementDate: '',
    },
  ]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (record) {
      setOvertimeDate(record.overtimeDate?.slice(0, 10) || todayStr);
      setPlannedTimeRange(record.plannedTimeRange || '17:00 - 20:00');
      setDepartment(record.department || 'PRODUKSI_QC');
      setCoordinatorName(record.coordinatorName || '');
      setSupervisorName(record.supervisorName || '');
      setReason(record.reason || '');
      setCompensationType(
        (record.compensationType as OvertimeCompensation) || 'DIUANGKAN'
      );
      setDefaultReplacementDate(record.replacementDate?.slice(0, 10) || '');
      setItems(
        (record.items || []).map((it) => ({
          id: it.id,
          employeeId: it.employeeId || '',
          employeeName: it.employeeName || '',
          jobDescription: it.jobDescription || '',
          startTime: it.startTime || '17:00',
          endTime: it.endTime || '20:00',
          isConfirmed: it.isConfirmed ?? true,
          replacementDate: it.replacementDate?.slice(0, 10) || '',
        }))
      );
    } else {
      setOvertimeDate(todayStr);
      setPlannedTimeRange('17:00 - 20:00');
      setDepartment(myProfile?.department || user?.department || 'PRODUKSI_QC');
      setCoordinatorName(myProfile?.fullName || user?.fullName || user?.username || '');
      setSupervisorName('');
      setReason('');
      setCompensationType('DIUANGKAN');
      setDefaultReplacementDate('');
      setItems([
        {
          employeeId: '',
          employeeName: '',
          jobDescription: '',
          startTime: '17:00',
          endTime: '20:00',
          isConfirmed: true,
          replacementDate: '',
        },
      ]);
    }
  }, [record, open, todayStr, myProfile, user]);

  const totalHoursPreview = useMemo(() => {
    if (record && typeof record.totalHours === 'number') return record.totalHours;
    return Math.round(
      items.reduce((sum, it) => sum + calcDurationHours(it.startTime, it.endTime), 0) * 100
    ) / 100;
  }, [items, record]);

  const addRow = () => {
    setItems((prev) => [
      ...prev,
      {
        employeeId: '',
        employeeName: '',
        jobDescription: prev[prev.length - 1]?.jobDescription || '',
        startTime: prev[prev.length - 1]?.startTime || '17:00',
        endTime: prev[prev.length - 1]?.endTime || '20:00',
        isConfirmed: true,
        replacementDate: defaultReplacementDate || '',
      },
    ]);
  };

  const handleSaveItemReplacementDate = async (itemId: string, newDate: string) => {
    if (!record) return;
    setSavingItemId(itemId);
    try {
      await updateOvertimeItemReplacementDateApi(record.id, itemId, {
        replacementDate: newDate || null,
      });
      toast.success(
        newDate
          ? `Tanggal tukar hari (${newDate}) disimpan & otomatis disinkronkan ke Rekap Absensi.`
          : 'Tanggal tukar hari dikosongkan.'
      );
      onSuccess();
    } catch {
      // handled by apiClient
    } finally {
      setSavingItemId(null);
    }
  };

  const removeRow = (idx: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const updateRow = (idx: number, patch: Partial<DraftOvertimeItem>) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      toast.error('Alasan lembur wajib diisi');
      return;
    }
    const validItems = items.filter((it) => it.employeeName.trim());
    if (validItems.length === 0) {
      toast.error('Tambahkan minimal 1 karyawan yang lembur');
      return;
    }
    setSubmitting(true);
    try {
      await createOvertimeRequestApi({
        overtimeDate,
        plannedTimeRange: plannedTimeRange.trim() || undefined,
        department,
        coordinatorName: coordinatorName.trim() || undefined,
        supervisorName: supervisorName.trim() || undefined,
        reason: reason.trim(),
        compensationType,
        replacementDate:
          compensationType === 'GANTI_WAKTU_KERJA' && defaultReplacementDate
            ? defaultReplacementDate
            : undefined,
        items: validItems.map((it) => ({
          employeeId: it.employeeId || null,
          employeeName: it.employeeName.trim(),
          jobDescription: it.jobDescription.trim() || reason.trim(),
          startTime: it.startTime,
          endTime: it.endTime,
          isConfirmed: it.isConfirmed,
          replacementDate:
            compensationType === 'GANTI_WAKTU_KERJA'
              ? it.replacementDate || defaultReplacementDate || undefined
              : undefined,
        })),
      });
      toast.success('Pengajuan Kerja Lembur (RM-HRD-304) berhasil dikirim');
      onSuccess();
      onClose();
    } catch (err: any) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code || err?.response?.data?.detail?.code || '';
      const msg = err?.response?.data?.detail?.message || err?.response?.data?.message || '';
      if (status === 409 || String(code).includes('DUPLICATE_OVERTIME')) {
        toast.warning(
          msg || 'Karyawan tersebut sudah terdaftar lembur pada tanggal & jam yang bertumpuk.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderSig = (status?: string, byName?: string, at?: string) => {
    if (!status || status === 'PENDING') {
      return <span className="text-[11px] text-amber-700 font-semibold">Menunggu</span>;
    }
    if (status === 'APPROVED') {
      return (
        <div className="text-center leading-tight">
          <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-bold">
            <CheckCircle2 className="w-3 h-3" /> Disetujui
          </span>
          {byName && <div className="text-[10px] font-semibold text-slate-800">{byName}</div>}
          {at && <div className="text-[9px] text-slate-500">{at.slice(0, 10)}</div>}
        </div>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] text-rose-700 font-bold">
        <XCircle className="w-3 h-3" /> Ditolak
      </span>
    );
  };

  return (
    <PaperFormModal
      open={open}
      toolbarTitle="SURAT PERINTAH / PENGAJUAN KERJA LEMBUR (RM-HRD-304)"
      onClose={onClose}
      onPrint={
        record
          ? () =>
              printHrdReport(`/hrd/overtime-requests/${record.id}/print`).catch((err) =>
                toast.error(err.message)
              )
          : undefined
      }
    >
      <form onSubmit={handleSubmit}>
        <PaperFormHeader
          title="KERJA LEMBUR KARYAWAN"
          subtitle={record?.documentNumber ? `No. Dokumen: ${record.documentNumber}` : undefined}
        />

        <div className="border border-black text-xs">
          {/* Header Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 border-b border-black divide-y md:divide-y-0 md:divide-x divide-black">
            <div className="p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-28 shrink-0 font-bold">Tanggal Lembur :</span>
                {isReadOnly ? (
                  <span className="font-semibold">{overtimeDate}</span>
                ) : (
                  <input
                    type="date"
                    value={overtimeDate}
                    onChange={(e) => setOvertimeDate(e.target.value)}
                    required
                    className="flex-1 border-b border-black bg-transparent py-0.5 text-xs focus:outline-none"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="w-28 shrink-0 font-bold">Jam Rencana :</span>
                {isReadOnly ? (
                  <span className="font-semibold">{plannedTimeRange}</span>
                ) : (
                  <input
                    type="text"
                    value={plannedTimeRange}
                    onChange={(e) => setPlannedTimeRange(e.target.value)}
                    placeholder="cth: 17:00 - 20:00"
                    className="flex-1 border-b border-black bg-transparent py-0.5 text-xs focus:outline-none"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="w-28 shrink-0 font-bold">Divisi / Bagian :</span>
                {isReadOnly ? (
                  <span className="font-semibold">{department}</span>
                ) : (
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="flex-1 border-b border-black bg-transparent py-0.5 text-xs focus:outline-none"
                  >
                    {OFFICIAL_DIVISIONS.map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-28 shrink-0 font-bold">Koordinator :</span>
                {isReadOnly ? (
                  <span className="font-semibold">{coordinatorName || '-'}</span>
                ) : (
                  <input
                    type="text"
                    value={coordinatorName}
                    onChange={(e) => setCoordinatorName(e.target.value)}
                    placeholder="Nama koordinator lembur"
                    className="flex-1 border-b border-black bg-transparent py-0.5 text-xs focus:outline-none"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="w-28 shrink-0 font-bold">Atasan :</span>
                {isReadOnly ? (
                  <span className="font-semibold">{supervisorName || '-'}</span>
                ) : (
                  <input
                    type="text"
                    value={supervisorName}
                    onChange={(e) => setSupervisorName(e.target.value)}
                    placeholder="Nama atasan langsung"
                    className="flex-1 border-b border-black bg-transparent py-0.5 text-xs focus:outline-none"
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-28 shrink-0 font-bold">Kompensasi :</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="overtime_comp"
                    checked={compensationType === 'DIUANGKAN'}
                    disabled={isReadOnly}
                    onChange={() => setCompensationType('DIUANGKAN')}
                    className="accent-black"
                  />
                  <span className="font-semibold">Diuangkan</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="overtime_comp"
                    checked={compensationType === 'GANTI_WAKTU_KERJA'}
                    disabled={isReadOnly}
                    onChange={() => setCompensationType('GANTI_WAKTU_KERJA')}
                    className="accent-black"
                  />
                  <span className="font-semibold">Ganti Waktu Kerja / Tukar Hari</span>
                </label>
              </div>
              {compensationType === 'GANTI_WAKTU_KERJA' && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="w-28 shrink-0 font-bold text-teal-800">Tgl Tukar Hari :</span>
                  {isReadOnly ? (
                    <span className="font-semibold text-teal-800">
                      {defaultReplacementDate || 'Diatur per karyawan'}
                    </span>
                  ) : (
                    <input
                      type="date"
                      value={defaultReplacementDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDefaultReplacementDate(val);
                        setItems((prev) =>
                          prev.map((row) =>
                            row.replacementDate ? row : { ...row, replacementDate: val }
                          )
                        );
                      }}
                      className="flex-1 border-b border-teal-600 bg-teal-50/40 py-0.5 text-xs focus:outline-none"
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Alasan Lembur */}
          <div className="p-2.5 border-b border-black">
            <div className="font-bold mb-1">Alasan Kerja Lembur :</div>
            <textarea
              rows={2}
              value={reason}
              disabled={isReadOnly}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Tuliskan alasan / target pekerjaan lembur..."
              className="w-full border border-slate-300 p-1.5 text-xs focus:outline-none focus:border-black disabled:bg-transparent disabled:border-transparent"
            />
          </div>

          {/* Sub-Table Karyawan yang Lembur */}
          <div className="border-b border-black">
            <div className="px-2.5 py-1.5 bg-slate-50 border-b border-black flex items-center justify-between">
              <span className="font-bold">
                DAFTAR KARYAWAN YANG LEMBUR ({items.length} Orang • Total {totalHoursPreview} Jam)
              </span>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-black text-white text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Tambah Baris
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-black text-[11px]">
                    <th className="py-1.5 px-2 border-r border-black w-8 text-center">No</th>
                    <th className="py-1.5 px-2 border-r border-black min-w-[180px]">
                      Nama Karyawan
                    </th>
                    <th className="py-1.5 px-2 border-r border-black min-w-[160px]">
                      Jenis Pekerjaan
                    </th>
                    <th className="py-1.5 px-2 border-r border-black w-24 text-center">Mulai</th>
                    <th className="py-1.5 px-2 border-r border-black w-24 text-center">Selesai</th>
                    <th className="py-1.5 px-2 border-r border-black w-16 text-center">Jam</th>
                    {compensationType === 'GANTI_WAKTU_KERJA' && (
                      <th className="py-1.5 px-2 border-r border-black min-w-[155px] text-center bg-teal-50 text-teal-900">
                        Tgl Tukar Hari
                      </th>
                    )}
                    <th className="py-1.5 px-2 border-r border-black w-14 text-center">Paraf</th>
                    {!isReadOnly && <th className="py-1.5 px-1 w-8 text-center"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black">
                  {items.map((row, idx) => {
                    const hrs = calcDurationHours(row.startTime, row.endTime);
                    return (
                      <tr key={idx}>
                        <td className="py-1.5 px-2 border-r border-black text-center font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2 border-r border-black">
                          {isReadOnly ? (
                            <span className="font-semibold">{row.employeeName}</span>
                          ) : (
                            <div className="space-y-1">
                              {members.length > 0 && (
                                <select
                                  value={row.employeeId}
                                  onChange={(e) => {
                                    const empId = e.target.value;
                                    const found = members.find((m) => m.id === empId);
                                    updateRow(idx, {
                                      employeeId: empId,
                                      employeeName: found ? found.fullName : row.employeeName,
                                    });
                                  }}
                                  className="w-full border border-slate-300 rounded px-1.5 py-0.5 text-[11px] bg-white"
                                >
                                  <option value="">-- Pilih dari Database (opsional) --</option>
                                  {members.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.fullName} ({m.nik}){!m.hasAccount ? ' [Tanpa Akun]' : ''}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <input
                                type="text"
                                value={row.employeeName}
                                onChange={(e) =>
                                  updateRow(idx, {
                                    employeeName: e.target.value,
                                    employeeId: '',
                                  })
                                }
                                placeholder="Atau ketik nama karyawan..."
                                className="w-full border-b border-slate-400 bg-transparent px-1 py-0.5 text-xs focus:outline-none focus:border-black"
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-2 border-r border-black">
                          {isReadOnly ? (
                            <span>{row.jobDescription || '-'}</span>
                          ) : (
                            <input
                              type="text"
                              value={row.jobDescription}
                              onChange={(e) =>
                                updateRow(idx, { jobDescription: e.target.value })
                              }
                              placeholder="Uraian pekerjaan..."
                              className="w-full border-b border-slate-400 bg-transparent px-1 py-0.5 text-xs focus:outline-none focus:border-black"
                            />
                          )}
                        </td>
                        <td className="py-1.5 px-1.5 border-r border-black text-center">
                          {isReadOnly ? (
                            <span className="font-mono">{row.startTime}</span>
                          ) : (
                            <input
                              type="time"
                              value={row.startTime}
                              onChange={(e) => updateRow(idx, { startTime: e.target.value })}
                              className="w-full border border-slate-300 rounded px-1 py-0.5 text-[11px]"
                            />
                          )}
                        </td>
                        <td className="py-1.5 px-1.5 border-r border-black text-center">
                          {isReadOnly ? (
                            <span className="font-mono">{row.endTime}</span>
                          ) : (
                            <input
                              type="time"
                              value={row.endTime}
                              onChange={(e) => updateRow(idx, { endTime: e.target.value })}
                              className="w-full border border-slate-300 rounded px-1 py-0.5 text-[11px]"
                            />
                          )}
                        </td>
                        <td className="py-1.5 px-2 border-r border-black text-center font-bold">
                          {hrs}
                        </td>
                        {compensationType === 'GANTI_WAKTU_KERJA' && (
                          <td className="py-1.5 px-1.5 border-r border-black">
                            {isReadOnly ? (
                              canEditReplacementDate && row.id ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="date"
                                    value={row.replacementDate}
                                    onChange={(e) =>
                                      updateRow(idx, { replacementDate: e.target.value })
                                    }
                                    className="w-full border border-teal-300 rounded px-1 py-0.5 text-[11px] bg-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingItemId === row.id}
                                    onClick={() =>
                                      handleSaveItemReplacementDate(row.id!, row.replacementDate)
                                    }
                                    className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                                    title="Simpan & sinkronkan tanggal tukar hari ke absensi"
                                  >
                                    {savingItemId === row.id ? '...' : 'Simpan'}
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-teal-800">
                                  <CalendarIcon className="w-3 h-3" />
                                  {row.replacementDate || 'Belum diatur'}
                                </span>
                              )
                            ) : (
                              <input
                                type="date"
                                value={row.replacementDate}
                                onChange={(e) =>
                                  updateRow(idx, { replacementDate: e.target.value })
                                }
                                className="w-full border border-teal-300 rounded px-1 py-0.5 text-[11px] bg-white"
                              />
                            )}
                          </td>
                        )}
                        <td className="py-1.5 px-2 border-r border-black text-center">
                          <input
                            type="checkbox"
                            checked={row.isConfirmed}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateRow(idx, { isConfirmed: e.target.checked })
                            }
                            className="accent-black"
                          />
                        </td>
                        {!isReadOnly && (
                          <td className="py-1.5 px-1 text-center">
                            <button
                              type="button"
                              onClick={() => removeRow(idx)}
                              disabled={items.length <= 1}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded disabled:opacity-30 cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

          {/* 3-Column Approval Signatures */}
          <div className="grid grid-cols-3 divide-x divide-black text-center">
            <div className="py-1 border-b border-black font-bold bg-slate-50">ATASAN</div>
            <div className="py-1 border-b border-black font-bold bg-slate-50">MANAGER</div>
            <div className="py-1 border-b border-black font-bold bg-slate-50">HRD</div>

            <div className="h-16 flex items-center justify-center p-1">
              {record
                ? renderSig(record.supervisorStatus, record.supervisorByName, record.supervisorAt)
                : <span className="text-[11px] text-slate-400">Menunggu</span>}
            </div>
            <div className="h-16 flex items-center justify-center p-1">
              {record
                ? renderSig(record.managerStatus, record.managerByName, record.managerAt)
                : <span className="text-[11px] text-slate-400">Menunggu</span>}
            </div>
            <div className="h-16 flex items-center justify-center p-1">
              {record
                ? renderSig(record.hrdStatus, record.hrdByName, record.hrdAt)
                : <span className="text-[11px] text-slate-400">Menunggu</span>}
            </div>
          </div>
        </div>

        <PaperFormFooter formCode="RM-HRD-304" />

        <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
          >
            {isReadOnly ? 'Tutup' : 'Batal'}
          </button>
          {!isReadOnly && (
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Kirim Pengajuan Lembur'}
            </button>
          )}
        </div>
      </form>
    </PaperFormModal>
  );
};
