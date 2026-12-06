import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Plus,
  Printer,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  approveOvertimeHrdApi,
  approveOvertimeManagerApi,
  approveOvertimeSupervisorApi,
  deleteOvertimeRequestApi,
  getOvertimeRequestsApi,
  OvertimeRequestRecord,
  printHrdReport,
} from '../../services/hrdService';
import { useRBAC } from '../../hooks/useRBAC';
import { OFFICIAL_DIVISIONS } from '../../types';
import { ConfirmActionModal } from './ConfirmActionModal';
import { OvertimeRequestFormModal } from './OvertimeRequestFormModal';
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

const OVERTIME_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING_SUPERVISOR: {
    label: 'Menunggu Atasan',
    cls: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
  PENDING_MANAGER: {
    label: 'Menunggu Manager',
    cls: 'bg-sky-100 text-sky-800 border border-sky-200',
  },
  PENDING_HRD: {
    label: 'Menunggu HRD',
    cls: 'bg-indigo-100 text-indigo-800 border border-indigo-200',
  },
  APPROVED: {
    label: 'Disetujui (Masuk Rekap)',
    cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  REJECTED: {
    label: 'Ditolak',
    cls: 'bg-rose-100 text-rose-800 border border-rose-200',
  },
};

export const OvertimeRequestsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canApproveSupOrMgr = isSuperAdmin || isExecutive || isAdminBidang;
  const canApproveHrd = isSuperAdmin || isExecutive || userDivision === 'HRD';

  const now = new Date();
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [showCalendar, setShowCalendar] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState<number>(now.getFullYear());
  const [monthFilter, setMonthFilter] = useState<number | 'ALL'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<OvertimeRequestRecord | null>(null);
  const [confirmState, setConfirmState] = useState<{
    type:
      | 'sup_approve'
      | 'sup_reject'
      | 'mgr_approve'
      | 'mgr_reject'
      | 'hrd_approve'
      | 'hrd_reject'
      | 'delete';
    row: OvertimeRequestRecord;
  } | null>(null);

  const { data: list = [], isLoading } = useQuery({
    queryKey: ['hrdOvertimeRequests', yearFilter, monthFilter, statusFilter, deptFilter, search],
    queryFn: () =>
      getOvertimeRequestsApi({
        year: yearFilter,
        month: monthFilter === 'ALL' ? undefined : monthFilter,
        status: statusFilter,
        department: deptFilter,
        search: search || undefined,
      }),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['hrdOvertimeRequests'] });
    queryClient.invalidateQueries({ queryKey: ['hrdAttendanceMonthlyRecap'] });
  };

  const supMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      approveOvertimeSupervisorApi(id, { action }),
    onSuccess: () => {
      toast.success('Paraf Atasan berhasil diproses');
      refreshAll();
      setConfirmState(null);
    },
  });

  const mgrMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      approveOvertimeManagerApi(id, { action }),
    onSuccess: () => {
      toast.success('Paraf Manager berhasil diproses');
      refreshAll();
      setConfirmState(null);
    },
  });

  const hrdMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      approveOvertimeHrdApi(id, { action }),
    onSuccess: (_data, vars) => {
      toast.success(
        vars.action === 'APPROVE'
          ? 'Verifikasi HRD disetujui. Jam lembur otomatis masuk ke Rekap Absensi Bulanan.'
          : 'Pengajuan lembur ditolak HRD.'
      );
      refreshAll();
      setConfirmState(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteOvertimeRequestApi(id),
    onSuccess: () => {
      toast.success('Pengajuan lembur berhasil dibatalkan');
      refreshAll();
      setConfirmState(null);
    },
  });

  const renderStatusBadge = (status?: string) => {
    const meta = OVERTIME_STATUS_META[status || ''] || {
      label: status || '-',
      cls: 'bg-slate-100 text-slate-700 border border-slate-200',
    };
    return (
      <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${meta.cls}`}>
        {meta.label}
      </span>
    );
  };

  const renderRowActions = (row: OvertimeRequestRecord) => {
    const supPending = row.status === 'PENDING_SUPERVISOR';
    const mgrPending = row.status === 'PENDING_MANAGER';
    const hrdPending = row.status === 'PENDING_HRD';
    const isPending = (row.status || '').startsWith('PENDING');
    const hasWorkflow =
      (canApproveSupOrMgr && (supPending || mgrPending)) || (canApproveHrd && hrdPending);

    return (
      <div
        className="inline-flex items-center justify-end gap-1 whitespace-nowrap"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => {
            setSelectedRecord(row);
            setModalOpen(true);
          }}
          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
          title="Lihat Formulir"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() =>
            printHrdReport(`/hrd/overtime-requests/${row.id}/print`).catch((e) =>
              toast.error(e.message)
            )
          }
          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
          title="Cetak Formulir Lembur"
        >
          <Printer className="w-3.5 h-3.5" />
        </button>

        {isPending && (
          <button
            onClick={() => setConfirmState({ type: 'delete', row })}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
            title="Batalkan / Hapus"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        {hasWorkflow && <span className="w-px h-4 bg-slate-200 mx-0.5" />}

        {canApproveSupOrMgr && supPending && (
          <>
            <button
              onClick={() => setConfirmState({ type: 'sup_approve', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Paraf Atasan
            </button>
            <button
              onClick={() => setConfirmState({ type: 'sup_reject', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" /> Tolak
            </button>
          </>
        )}

        {canApproveSupOrMgr && mgrPending && (
          <>
            <button
              onClick={() => setConfirmState({ type: 'mgr_approve', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Paraf Manager
            </button>
            <button
              onClick={() => setConfirmState({ type: 'mgr_reject', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" /> Tolak
            </button>
          </>
        )}

        {canApproveHrd && hrdPending && (
          <>
            <button
              onClick={() => setConfirmState({ type: 'hrd_approve', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Verifikasi HRD
            </button>
            <button
              onClick={() => setConfirmState({ type: 'hrd_reject', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" /> Tolak
            </button>
          </>
        )}
      </div>
    );
  };

  const totalHoursAll = Math.round(
    list.reduce((sum, r) => sum + (Number(r.totalHours) || 0), 0) * 100
  ) / 100;

  const excelDataColumns: ExcelColumn<OvertimeRequestRecord>[] = [
    {
      key: 'documentNumber',
      header: 'No. Dokumen',
      mono: true,
      getValue: (r) => r.documentNumber || '-',
    },
    {
      key: 'overtimeDate',
      header: 'Tanggal Lembur',
      mono: true,
      getValue: (r) => r.overtimeDate?.slice(0, 10) || '-',
    },
    {
      key: 'department',
      header: 'Divisi',
      getValue: (r) => r.department || '-',
    },
    {
      key: 'coordinatorName',
      header: 'Koordinator',
      getValue: (r) => r.coordinatorName || '-',
    },
    {
      key: 'compensationType',
      header: 'Kompensasi',
      getValue: (r) =>
        r.compensationType === 'GANTI_WAKTU_KERJA' ? 'Ganti Waktu Kerja' : 'Diuangkan',
    },
    {
      key: 'totalEmployees',
      header: 'Jml Karyawan',
      align: 'right',
      mono: true,
      getValue: (r) => r.totalEmployees ?? r.items?.length ?? 0,
    },
    {
      key: 'totalHours',
      header: 'Total Jam',
      align: 'right',
      mono: true,
      getValue: (r) => r.totalHours ?? 0,
      footer: `${totalHoursAll} jam`,
    },
    {
      key: 'reason',
      header: 'Alasan Lembur',
      minWidth: 'min-w-[180px]',
      getValue: (r) => r.reason || '-',
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (r) => OVERTIME_STATUS_META[r.status]?.label || r.status || '-',
      render: (r) => renderStatusBadge(r.status),
    },
  ];

  const excelColumns: ExcelColumn<OvertimeRequestRecord>[] = [
    ...excelDataColumns,
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => renderRowActions(r),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari no. dokumen, koordinator, alasan..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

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

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white cursor-pointer"
          >
            <option value="ALL">Semua Status</option>
            <option value="PENDING_SUPERVISOR">Menunggu Atasan</option>
            <option value="PENDING_MANAGER">Menunggu Manager</option>
            <option value="PENDING_HRD">Menunggu HRD</option>
            <option value="APPROVED">Disetujui</option>
            <option value="REJECTED">Ditolak</option>
          </select>

          <select
            value={monthFilter}
            onChange={(e) =>
              setMonthFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
            }
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white cursor-pointer"
          >
            <option value="ALL">Semua Bulan</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                Bulan {String(m).padStart(2, '0')}
              </option>
            ))}
          </select>

          <input
            type="number"
            value={yearFilter}
            onChange={(e) => setYearFilter(Number(e.target.value) || now.getFullYear())}
            className="w-24 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={(v) => {
              setShowCalendar(false);
              setTableStyle(v);
            }}
            onExport={() => exportExcelCsv('kerja-lembur-hrd', excelDataColumns, list)}
            exportDisabled={list.length === 0}
          />
          <button
            type="button"
            onClick={() => setShowCalendar((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              showCalendar
                ? 'bg-violet-600 border-violet-600 text-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            <span>Kalender</span>
          </button>
          <button
            onClick={() => {
              setSelectedRecord(null);
              setModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajukan Kerja Lembur</span>
          </button>
        </div>
      </div>

      {showCalendar ? (
        <MonthlyCalendarView
          title="Kalender Kerja Lembur Karyawan"
          subtitle="Klik item pada tanggal untuk melihat detail formulir lembur & daftar peserta"
          initialYear={yearFilter}
          initialMonth={monthFilter === 'ALL' ? now.getMonth() + 1 : monthFilter}
          events={list.map<CalendarEventItem>((row) => ({
            id: row.id,
            startDate: row.overtimeDate,
            title: `${row.department} (${row.totalEmployees ?? row.items?.length ?? 0} org)`,
            subtitle: `${row.totalHours ?? 0} jam • ${row.plannedTimeRange || row.coordinatorName || ''}`,
            tone:
              row.status === 'APPROVED'
                ? 'emerald'
                : row.status === 'REJECTED'
                  ? 'rose'
                  : row.status === 'PENDING_HRD'
                    ? 'indigo'
                    : row.status === 'PENDING_MANAGER'
                      ? 'blue'
                      : 'amber',
            onClick: () => {
              setSelectedRecord(row);
              setModalOpen(true);
            },
          }))}
          legend={[
            { label: 'Disetujui HRD', tone: 'emerald' },
            { label: 'Menunggu Atasan', tone: 'amber' },
            { label: 'Menunggu Manager', tone: 'blue' },
            { label: 'Menunggu HRD', tone: 'indigo' },
            { label: 'Ditolak', tone: 'rose' },
          ]}
          emptyText="Tidak ada jadwal kerja lembur pada bulan ini."
        />
      ) : tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Pengajuan Kerja Lembur Karyawan — Tampilan Excel"
          subtitle="Klik baris untuk melihat formulir lengkap • Geser horizontal untuk melihat seluruh kolom"
          columns={excelColumns}
          rows={list}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada pengajuan kerja lembur pada periode ini."
          onRowClick={(row) => {
            setSelectedRecord(row);
            setModalOpen(true);
          }}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                <th className="py-3 px-4 border-r border-slate-200">Dokumen & Tanggal</th>
                <th className="py-3 px-4 border-r border-slate-200">Divisi & Koordinator</th>
                <th className="py-3 px-4 border-r border-slate-200">Peserta & Durasi</th>
                <th className="py-3 px-4 border-r border-slate-200">Alasan & Kompensasi</th>
                <th className="py-3 px-4 text-center border-r border-slate-200">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat data...
                  </td>
                </tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Belum ada pengajuan kerja lembur pada periode ini.
                  </td>
                </tr>
              ) : (
                list.map((row) => {
                  const empCount = row.totalEmployees ?? row.items?.length ?? 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 border-r border-slate-200">
                        <div className="font-mono font-bold text-slate-900">
                          {row.documentNumber || 'SPL'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{row.overtimeDate?.slice(0, 10)}</span>
                          {row.plannedTimeRange && <span>• {row.plannedTimeRange}</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 border-r border-slate-200">
                        <div className="font-bold text-slate-900">{row.department}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Koordinator: {row.coordinatorName || '-'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 border-r border-slate-200 text-xs">
                        <div className="font-bold text-slate-900">
                          {empCount} Karyawan • {row.totalHours ?? 0} Jam
                        </div>
                        {row.items && row.items.length > 0 && (
                          <div className="text-slate-500 mt-0.5 line-clamp-1">
                            {row.items.map((it) => it.employeeName).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 max-w-xs border-r border-slate-200">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                            row.compensationType === 'GANTI_WAKTU_KERJA'
                              ? 'bg-sky-50 text-sky-700 border border-sky-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {row.compensationType === 'GANTI_WAKTU_KERJA'
                            ? 'Ganti Waktu Kerja'
                            : 'Diuangkan'}
                        </span>
                        <p className="text-slate-700 mt-1 line-clamp-2 text-xs">{row.reason}</p>
                      </td>
                      <td className="py-3.5 px-4 text-center border-r border-slate-200">
                        {renderStatusBadge(row.status)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {renderRowActions(row)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <OvertimeRequestFormModal
        open={modalOpen}
        record={selectedRecord}
        onClose={() => setModalOpen(false)}
        onSuccess={refreshAll}
      />

      <ConfirmActionModal
        open={!!confirmState}
        variant={
          confirmState?.type === 'delete' || confirmState?.type?.includes('reject')
            ? 'danger'
            : 'success'
        }
        title={
          confirmState?.type === 'delete'
            ? 'Batalkan Pengajuan Lembur?'
            : confirmState?.type?.includes('reject')
              ? 'Tolak Pengajuan Lembur?'
              : 'Konfirmasi Persetujuan Lembur'
        }
        message={
          confirmState?.type === 'delete'
            ? `Batalkan pengajuan lembur ${confirmState.row.documentNumber || ''} tanggal ${confirmState.row.overtimeDate}?`
            : `Lanjutkan proses persetujuan pengajuan lembur ${confirmState?.row.documentNumber || ''} (${confirmState?.row.department})?`
        }
        loading={
          supMutation.isPending ||
          mgrMutation.isPending ||
          hrdMutation.isPending ||
          deleteMutation.isPending
        }
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (!confirmState) return;
          const id = confirmState.row.id;
          if (confirmState.type === 'delete') deleteMutation.mutate(id);
          else if (confirmState.type === 'sup_approve')
            supMutation.mutate({ id, action: 'APPROVE' });
          else if (confirmState.type === 'sup_reject')
            supMutation.mutate({ id, action: 'REJECT' });
          else if (confirmState.type === 'mgr_approve')
            mgrMutation.mutate({ id, action: 'APPROVE' });
          else if (confirmState.type === 'mgr_reject')
            mgrMutation.mutate({ id, action: 'REJECT' });
          else if (confirmState.type === 'hrd_approve')
            hrdMutation.mutate({ id, action: 'APPROVE' });
          else if (confirmState.type === 'hrd_reject')
            hrdMutation.mutate({ id, action: 'REJECT' });
        }}
      />
    </div>
  );
};
