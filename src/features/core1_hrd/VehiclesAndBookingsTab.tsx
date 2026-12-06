import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Car,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Printer,
  Eye,
  RotateCcw,
  Loader2,
  Pencil,
  Trash2,
  Fuel,
  Gauge,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  approveVehicleHrdApi,
  createVehicleApi,
  deleteHrdVehicleBookingApi,
  FuelLevel,
  getHrdVehicleBookingsApi,
  getVehiclesApi,
  printHrdReport,
  updateVehicleApi,
  VehicleBookingRecord,
  VehicleMasterRecord,
} from '../../services/hrdService';
import { useRBAC } from '../../hooks/useRBAC';
import { VehicleBookingFormModal } from './VehicleBookingFormModal';
import { ConfirmActionModal } from './ConfirmActionModal';
import { ActionModal } from '../../components/shared/ActionModal';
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

const FUEL_OPTIONS: FuelLevel[] = ['E', '1/4', '1/2', '3/4', 'F'];

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  PENDING_HRD: {
    label: 'Menunggu ACC HRD',
    cls: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
  APPROVED: {
    label: 'Sedang Dipakai',
    cls: 'bg-blue-100 text-blue-800 border border-blue-200',
  },
  COMPLETED: {
    label: 'Sudah Kembali',
    cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  RETURNED: {
    label: 'Sudah Kembali',
    cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  REJECTED: {
    label: 'Ditolak HRD',
    cls: 'bg-rose-100 text-rose-800 border border-rose-200',
  },
  CANCELLED: {
    label: 'Dibatalkan',
    cls: 'bg-slate-100 text-slate-600 border border-slate-200',
  },
};

const VEHICLE_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  AVAILABLE: { label: 'Tersedia', cls: 'bg-emerald-100 text-emerald-700' },
  IN_USE: { label: 'Sedang Dipakai', cls: 'bg-blue-100 text-blue-700' },
  MAINTENANCE: { label: 'Perawatan / Servis', cls: 'bg-amber-100 text-amber-700' },
};

export const VehiclesAndBookingsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canApproveHrd = isSuperAdmin || isExecutive || userDivision === 'HRD';
  const canManageVehicles =
    isSuperAdmin ||
    isExecutive ||
    isAdminBidang ||
    userDivision === 'HRD' ||
    userDivision === 'DELIVERY';

  const [subTab, setSubTab] = useState<'bookings' | 'vehicles'>('bookings');
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [showCalendar, setShowCalendar] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<VehicleBookingRecord | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [returnMode, setReturnMode] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    type: 'hrd_approve' | 'hrd_reject' | 'delete';
    row: VehicleBookingRecord;
  } | null>(null);

  // Modal Tambah / Edit Master Kendaraan
  const [vehModalOpen, setVehModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleMasterRecord | null>(null);
  const [vehForm, setVehForm] = useState<{
    name: string;
    plateNumber: string;
    vehicleType: string;
    currentKm: number;
    fuelLevel: FuelLevel;
    status: string;
  }>({
    name: '',
    plateNumber: '',
    vehicleType: 'MPV / Operasional',
    currentKm: 0,
    fuelLevel: '1/2',
    status: 'AVAILABLE',
  });

  const { data: vehicles = [], isLoading: loadingVehicles } = useQuery({
    queryKey: ['hrdVehicles'],
    queryFn: () => getVehiclesApi(),
  });

  const { data: bookings = [], isLoading: loadingBookings } = useQuery({
    queryKey: ['hrdVehicleBookings', statusFilter, search],
    queryFn: () =>
      getHrdVehicleBookingsApi({
        status: statusFilter,
        search: search || undefined,
      }),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['hrdVehicleBookings'] });
    queryClient.invalidateQueries({ queryKey: ['hrdVehicles'] });
  };

  const hrdMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      approveVehicleHrdApi(id, { action }),
    onSuccess: (_data, vars) => {
      toast.success(
        vars.action === 'APPROVE'
          ? 'Peminjaman kendaraan disetujui HRD. Status armada otomatis menjadi Sedang Dipakai.'
          : 'Peminjaman kendaraan ditolak HRD.'
      );
      refreshAll();
      setConfirmState(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteHrdVehicleBookingApi(id),
    onSuccess: () => {
      toast.success('Peminjaman kendaraan dibatalkan (Soft Delete)');
      refreshAll();
      setConfirmState(null);
    },
  });

  const createVehicleMutation = useMutation({
    mutationFn: createVehicleApi,
    onSuccess: () => {
      toast.success('Kendaraan kantor berhasil ditambahkan');
      refreshAll();
      setVehModalOpen(false);
    },
  });

  const updateVehicleMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: {
        name?: string;
        vehicleName?: string;
        plateNumber?: string;
        licensePlate?: string;
        vehicleType?: string;
        currentKm?: number;
        fuelLevel?: FuelLevel;
        status?: string;
      };
    }) => updateVehicleApi(id, payload),
    onSuccess: () => {
      toast.success('Data Master Kendaraan berhasil diperbarui');
      refreshAll();
      setVehModalOpen(false);
      setEditingVehicle(null);
    },
  });

  const openReturnModal = (row: VehicleBookingRecord) => {
    setSelectedBooking(row);
    setEditMode(false);
    setReturnMode(true);
    setBookingModalOpen(true);
  };

  const openCreateVehicle = () => {
    setEditingVehicle(null);
    setVehForm({
      name: '',
      plateNumber: '',
      vehicleType: 'MPV / Operasional',
      currentKm: 0,
      fuelLevel: '1/2',
      status: 'AVAILABLE',
    });
    setVehModalOpen(true);
  };

  const openEditVehicle = (v: VehicleMasterRecord) => {
    setEditingVehicle(v);
    setVehForm({
      name: v.name || v.vehicleName || '',
      plateNumber: v.plateNumber || v.licensePlate || '',
      vehicleType: v.vehicleType || 'MPV / Operasional',
      currentKm: v.currentKm || 0,
      fuelLevel: (v.fuelLevel as FuelLevel) || '1/2',
      status: v.status || 'AVAILABLE',
    });
    setVehModalOpen(true);
  };

  const renderStatusBadge = (status?: string) => {
    const meta = STATUS_BADGE_MAP[status || ''] || {
      label: status || '-',
      cls: 'bg-slate-100 text-slate-700 border border-slate-200',
    };
    return (
      <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${meta.cls}`}>
        {meta.label}
      </span>
    );
  };

  const renderBookingActions = (row: VehicleBookingRecord) => {
    const hrdPending = row.status === 'PENDING_HRD';
    const canReturn = row.status === 'APPROVED';
    const isPendingEditable = row.status === 'PENDING_HRD';
    const hasWorkflow = (canApproveHrd && hrdPending) || canReturn;

    return (
      <div
        className="inline-flex items-center justify-end gap-1 whitespace-nowrap"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => {
            setSelectedBooking(row);
            setEditMode(false);
            setReturnMode(false);
            setBookingModalOpen(true);
          }}
          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
          title="Lihat Formulir"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>

        {isPendingEditable && (
          <button
            onClick={() => {
              setSelectedBooking(row);
              setEditMode(true);
              setReturnMode(false);
              setBookingModalOpen(true);
            }}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
            title="Edit"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          onClick={() =>
            printHrdReport(`/hrd/vehicle-bookings/${row.id}/print`).catch((e) =>
              toast.error(e.message)
            )
          }
          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
          title="Cetak Formulir"
        >
          <Printer className="w-3.5 h-3.5" />
        </button>

        {isPendingEditable && (
          <button
            onClick={() => setConfirmState({ type: 'delete', row })}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
            title="Batalkan / Hapus"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        {hasWorkflow && <span className="w-px h-4 bg-slate-200 mx-0.5" />}

        {canApproveHrd && hrdPending && (
          <>
            <button
              onClick={() => setConfirmState({ type: 'hrd_approve', row })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Acc HRD
            </button>
            <button
              onClick={() => setConfirmState({ type: 'hrd_reject', row })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" /> Tolak
            </button>
          </>
        )}

        {canReturn && (
          <button
            onClick={() => openReturnModal(row)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Mobil Sudah Kembali
          </button>
        )}
      </div>
    );
  };

  const bookingExcelDataColumns: ExcelColumn<VehicleBookingRecord>[] = [
    {
      key: 'plateNumber',
      header: 'No. Polisi',
      mono: true,
      getValue: (r) => r.plateNumber || r.licensePlate || '-',
    },
    {
      key: 'vehicleName',
      header: 'Kendaraan',
      minWidth: 'min-w-[150px]',
      getValue: (r) => r.vehicleName || '-',
    },
    {
      key: 'borrowerName',
      header: 'Pemohon',
      minWidth: 'min-w-[150px]',
      getValue: (r) => r.borrowerName || r.employeeName || 'Karyawan',
    },
    {
      key: 'purposeType',
      header: 'Kategori',
      getValue: (r) => (r.purposeType === 'DINAS_KANTOR' ? 'Dinas Kantor' : 'Pribadi'),
    },
    {
      key: 'destination',
      header: 'Tujuan / Keperluan',
      minWidth: 'min-w-[180px]',
      getValue: (r) => r.destination || '-',
    },
    {
      key: 'departureAt',
      header: 'Waktu Pergi',
      mono: true,
      getValue: (r) => (r.departureAt ? r.departureAt.slice(0, 16).replace('T', ' ') : '-'),
    },
    {
      key: 'returnAt',
      header: 'Waktu Kembali',
      mono: true,
      getValue: (r) => (r.returnAt ? r.returnAt.slice(0, 16).replace('T', ' ') : '-'),
    },
    {
      key: 'initialKm',
      header: 'KM Awal',
      align: 'right',
      mono: true,
      getValue: (r) => r.initialKm ?? '',
      render: (r) =>
        r.initialKm !== undefined && r.initialKm !== null
          ? r.initialKm.toLocaleString('id-ID')
          : '-',
    },
    {
      key: 'initialFuel',
      header: 'Bensin Awal',
      align: 'center',
      getValue: (r) => r.initialFuel || '-',
    },
    {
      key: 'finalKm',
      header: 'KM Akhir',
      align: 'right',
      mono: true,
      getValue: (r) => r.finalKm ?? '',
      render: (r) =>
        r.finalKm !== undefined && r.finalKm !== null
          ? r.finalKm.toLocaleString('id-ID')
          : '-',
    },
    {
      key: 'distanceKm',
      header: 'Jarak (KM)',
      align: 'right',
      mono: true,
      getValue: (r) =>
        r.distanceKm ??
        (r.finalKm !== undefined && r.finalKm !== null
          ? Math.max(0, r.finalKm - (r.initialKm || 0))
          : ''),
      render: (r) => {
        const dist =
          r.distanceKm ??
          (r.finalKm !== undefined && r.finalKm !== null
            ? Math.max(0, r.finalKm - (r.initialKm || 0))
            : null);
        return dist !== null ? (
          <span className="font-bold text-emerald-700">+{dist.toLocaleString('id-ID')}</span>
        ) : (
          '-'
        );
      },
    },
    {
      key: 'finalFuel',
      header: 'Bensin Akhir',
      align: 'center',
      getValue: (r) => r.finalFuel || '-',
    },
    {
      key: 'returnNotes',
      header: 'Catatan Kembali',
      minWidth: 'min-w-[150px]',
      getValue: (r) => r.returnNotes || '-',
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (r) => STATUS_BADGE_MAP[r.status]?.label || r.status || '-',
      render: (r) => renderStatusBadge(r.status),
    },
  ];

  const bookingExcelColumns: ExcelColumn<VehicleBookingRecord>[] = [
    ...bookingExcelDataColumns,
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => renderBookingActions(r),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSubTab('bookings')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer ${
              subTab === 'bookings'
                ? 'bg-violet-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>Peminjaman Kendaraan ({bookings.length})</span>
          </button>
          <button
            onClick={() => setSubTab('vehicles')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer ${
              subTab === 'vehicles'
                ? 'bg-violet-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <span>Master Kendaraan ({vehicles.length})</span>
          </button>
        </div>

        {subTab === 'bookings' ? (
          <button
            onClick={() => {
              setSelectedBooking(null);
              setEditMode(false);
              setReturnMode(false);
              setBookingModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajukan Peminjaman Mobil</span>
          </button>
        ) : (
          canManageVehicles && (
            <button
              onClick={openCreateVehicle}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Kendaraan</span>
            </button>
          )
        )}
      </div>

      {subTab === 'bookings' && (
        <>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari pemohon, nopol, tujuan..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white cursor-pointer"
              >
                <option value="ALL">Semua Status</option>
                <option value="PENDING_HRD">Menunggu ACC HRD</option>
                <option value="APPROVED">Sedang Dipakai</option>
                <option value="COMPLETED">Sudah Kembali</option>
                <option value="REJECTED">Ditolak HRD</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <ExcelViewToggle
                value={tableStyle}
                onChange={(v) => {
                  setShowCalendar(false);
                  setTableStyle(v);
                }}
                onExport={() =>
                  exportExcelCsv('peminjaman-kendaraan-hrd', bookingExcelDataColumns, bookings)
                }
                exportDisabled={bookings.length === 0}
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
            </div>
          </div>

          {showCalendar ? (
            <MonthlyCalendarView
              title="Kalender Pemakaian Kendaraan Kantor"
              subtitle="Klik jadwal pada tanggal untuk melihat formulir peminjaman / pengembalian kendaraan"
              events={bookings.map<CalendarEventItem>((row) => ({
                id: row.id,
                startDate: row.departureAt?.slice(0, 10) || '',
                endDate: row.returnAt ? row.returnAt.slice(0, 10) : row.departureAt?.slice(0, 10),
                title: `${row.vehicleName || 'Mobil'} (${row.plateNumber || row.licensePlate || '-'})`,
                subtitle: `${row.borrowerName || row.employeeName || 'Karyawan'} • ${row.destination}`,
                tone:
                  row.status === 'COMPLETED' || row.status === 'RETURNED'
                    ? 'emerald'
                    : row.status === 'APPROVED'
                      ? 'blue'
                      : row.status === 'REJECTED'
                        ? 'rose'
                        : 'amber',
                onClick: () => {
                  setSelectedBooking(row);
                  setEditMode(false);
                  setReturnMode(false);
                  setBookingModalOpen(true);
                },
              }))}
              legend={[
                { label: 'Menunggu ACC HRD', tone: 'amber' },
                { label: 'Sedang Dipakai', tone: 'blue' },
                { label: 'Sudah Kembali', tone: 'emerald' },
                { label: 'Ditolak HRD', tone: 'rose' },
              ]}
              emptyText="Tidak ada jadwal pemakaian kendaraan pada bulan ini."
            />
          ) : tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Peminjaman Kendaraan Kantor — Tampilan Excel"
              subtitle="Klik baris untuk melihat formulir • Geser horizontal untuk melihat seluruh kolom"
              columns={bookingExcelColumns}
              rows={bookings}
              rowKey={(r) => r.id}
              isLoading={loadingBookings}
              emptyText="Belum ada pengajuan peminjaman kendaraan."
              onRowClick={(row) => {
                setSelectedBooking(row);
                setEditMode(false);
                setReturnMode(false);
                setBookingModalOpen(true);
              }}
            />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                    <th className="py-3 px-4 border-r border-slate-200">Pemohon & Kendaraan</th>
                    <th className="py-3 px-4 border-r border-slate-200">Tujuan & Keperluan</th>
                    <th className="py-3 px-4 border-r border-slate-200">KM & Bensin</th>
                    <th className="py-3 px-4 text-center border-r border-slate-200">Status & ACC HRD</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {loadingBookings ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat data...
                      </td>
                    </tr>
                  ) : bookings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Belum ada pengajuan peminjaman kendaraan.
                      </td>
                    </tr>
                  ) : (
                    bookings.map((row) => {
                      const dist =
                        row.distanceKm ??
                        (row.finalKm !== undefined && row.finalKm !== null
                          ? Math.max(0, row.finalKm - (row.initialKm || 0))
                          : null);
                      const plate = row.plateNumber || row.licensePlate || '-';
                      const borrower = row.borrowerName || row.employeeName || 'Karyawan';
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-4 border-r border-slate-200">
                            <div className="font-bold text-slate-900">{borrower}</div>
                            <div className="text-xs text-slate-600 font-semibold mt-0.5">
                              {row.vehicleName} • {plate}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Pergi: {row.departureAt?.slice(0, 16).replace('T', ' ')}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 max-w-xs border-r border-slate-200">
                            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-bold">
                              {row.purposeType === 'DINAS_KANTOR' ? 'Dinas Kantor' : 'Pribadi'}
                            </span>
                            <p className="text-slate-700 mt-1 line-clamp-2">{row.destination}</p>
                            {row.returnNotes && (
                              <p className="text-xs text-emerald-700 mt-1">
                                Catatan kembali: {row.returnNotes}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs border-r border-slate-200 space-y-0.5">
                            <div>
                              Awal: <b>{(row.initialKm || 0).toLocaleString('id-ID')}</b> KM ({row.initialFuel})
                            </div>
                            {row.finalKm !== undefined && row.finalKm !== null && (
                              <div className="text-emerald-700">
                                Akhir: <b>{row.finalKm.toLocaleString('id-ID')}</b> KM ({row.finalFuel})
                                {dist !== null && (
                                  <span className="ml-1 font-bold">
                                    (+{dist.toLocaleString('id-ID')} KM)
                                  </span>
                                )}
                              </div>
                            )}
                            {row.returnedConfirmedBy && (
                              <div className="text-[11px] text-slate-500">
                                Kembali oleh: {row.returnedConfirmedBy}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center text-xs space-y-1 border-r border-slate-200">
                            <div>{renderStatusBadge(row.status)}</div>
                            {(row.hrdByName || row.hrdApprovedBy) && (
                              <div className="text-[11px] text-slate-500">
                                HRD: <b>{row.hrdByName || row.hrdApprovedBy}</b>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            {renderBookingActions(row)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {subTab === 'vehicles' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {loadingVehicles ? (
            <div className="col-span-full py-8 text-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat kendaraan...
            </div>
          ) : vehicles.length === 0 ? (
            <div className="col-span-full py-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
              Belum ada kendaraan terdaftar.
            </div>
          ) : (
            vehicles.map((v) => {
              const vStatus = VEHICLE_STATUS_BADGE[v.status || 'AVAILABLE'] || {
                label: v.status || 'AVAILABLE',
                cls: 'bg-slate-100 text-slate-700',
              };
              return (
                <div
                  key={v.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900">{v.name || v.vehicleName}</h4>
                      <div className="text-xs font-mono font-bold text-blue-700 mt-0.5">
                        {v.plateNumber || v.licensePlate}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {v.vehicleType || 'Operasional'}
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${vStatus.cls}`}>
                      {vStatus.label}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex items-center justify-between pt-2.5 border-t border-slate-100 gap-2">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                        <Gauge className="w-3.5 h-3.5 text-slate-400" />
                        {(v.currentKm || 0).toLocaleString('id-ID')} KM
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <Fuel className="w-3.5 h-3.5 text-slate-400" />
                        {v.fuelLevel || '1/2'}
                      </span>
                    </div>

                    {canManageVehicles && (
                      <button
                        type="button"
                        onClick={() => openEditVehicle(v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <VehicleBookingFormModal
        open={bookingModalOpen}
        vehicles={vehicles}
        record={selectedBooking}
        editMode={editMode}
        returnMode={returnMode}
        onClose={() => {
          setBookingModalOpen(false);
          setReturnMode(false);
        }}
        onSuccess={refreshAll}
      />

      {/* POP-UP TAMBAH / EDIT MASTER KENDARAAN */}
      <ActionModal
        open={vehModalOpen}
        title={editingVehicle ? 'Edit Master Kendaraan' : 'Tambah Kendaraan Kantor'}
        subtitle={
          editingVehicle
            ? 'Perbarui odometer, bensin, atau status ketersediaan armada secara manual'
            : 'Daftarkan armada operasional baru ke Master Kendaraan'
        }
        onClose={() => {
          setVehModalOpen(false);
          setEditingVehicle(null);
        }}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setVehModalOpen(false);
                setEditingVehicle(null);
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                createVehicleMutation.isPending ||
                updateVehicleMutation.isPending ||
                !vehForm.name.trim() ||
                !vehForm.plateNumber.trim()
              }
              onClick={() => {
                if (editingVehicle) {
                  updateVehicleMutation.mutate({
                    id: editingVehicle.id,
                    payload: {
                      name: vehForm.name.trim(),
                      vehicleName: vehForm.name.trim(),
                      plateNumber: vehForm.plateNumber.trim(),
                      licensePlate: vehForm.plateNumber.trim(),
                      vehicleType: vehForm.vehicleType.trim() || undefined,
                      currentKm: vehForm.currentKm,
                      fuelLevel: vehForm.fuelLevel,
                      status: vehForm.status,
                    },
                  });
                } else {
                  createVehicleMutation.mutate({
                    name: vehForm.name.trim(),
                    plateNumber: vehForm.plateNumber.trim(),
                    vehicleType: vehForm.vehicleType.trim() || undefined,
                    currentKm: vehForm.currentKm,
                    status: vehForm.status,
                  });
                }
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {createVehicleMutation.isPending || updateVehicleMutation.isPending
                ? 'Menyimpan...'
                : editingVehicle
                  ? 'Simpan Perubahan'
                  : 'Tambah Kendaraan'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Nama Kendaraan *</label>
            <input
              type="text"
              value={vehForm.name}
              onChange={(e) => setVehForm({ ...vehForm, name: e.target.value })}
              placeholder="cth: Toyota Avanza Veloz"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">No. Polisi *</label>
              <input
                type="text"
                value={vehForm.plateNumber}
                onChange={(e) => setVehForm({ ...vehForm, plateNumber: e.target.value })}
                placeholder="cth: B 1234 XYZ"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tipe Kendaraan</label>
              <input
                type="text"
                value={vehForm.vehicleType}
                onChange={(e) => setVehForm({ ...vehForm, vehicleType: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">KM Saat Ini</label>
              <input
                type="number"
                min={0}
                value={vehForm.currentKm}
                onChange={(e) =>
                  setVehForm({ ...vehForm, currentKm: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Status Armada</label>
              <select
                value={vehForm.status}
                onChange={(e) => setVehForm({ ...vehForm, status: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="AVAILABLE">AVAILABLE (Tersedia)</option>
                <option value="IN_USE">IN_USE (Sedang Dipakai)</option>
                <option value="MAINTENANCE">MAINTENANCE (Perawatan / Servis)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Level Bensin</label>
            <div className="flex flex-wrap gap-2">
              {FUEL_OPTIONS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setVehForm({ ...vehForm, fuelLevel: lvl })}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    vehForm.fuelLevel === lvl
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ActionModal>

      <ConfirmActionModal
        open={!!confirmState}
        variant={
          confirmState?.type === 'delete' || confirmState?.type === 'hrd_reject'
            ? 'danger'
            : 'success'
        }
        title={
          confirmState?.type === 'delete'
            ? 'Batalkan Peminjaman Kendaraan?'
            : confirmState?.type === 'hrd_reject'
              ? 'Tolak Peminjaman Kendaraan?'
              : 'Setujui Peminjaman Kendaraan (ACC HRD)?'
        }
        message={
          confirmState?.type === 'delete'
            ? `Batalkan / Nonaktifkan peminjaman kendaraan oleh ${confirmState.row.borrowerName || confirmState.row.employeeName || 'karyawan'}?`
            : confirmState?.type === 'hrd_reject'
              ? `Tolak peminjaman kendaraan oleh ${confirmState.row.borrowerName || confirmState.row.employeeName || 'karyawan'}?`
              : `Setujui peminjaman ${confirmState?.row.vehicleName || 'kendaraan'} oleh ${confirmState?.row.borrowerName || confirmState?.row.employeeName || 'karyawan'}? Status armada akan otomatis berubah menjadi Sedang Dipakai.`
        }
        loading={hrdMutation.isPending || deleteMutation.isPending}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (!confirmState) return;
          const id = confirmState.row.id;
          if (confirmState.type === 'delete') deleteMutation.mutate(id);
          else if (confirmState.type === 'hrd_approve')
            hrdMutation.mutate({ id, action: 'APPROVE' });
          else if (confirmState.type === 'hrd_reject')
            hrdMutation.mutate({ id, action: 'REJECT' });
        }}
      />
    </div>
  );
};
