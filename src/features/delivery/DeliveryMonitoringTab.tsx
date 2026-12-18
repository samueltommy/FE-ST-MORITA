import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Pencil,
  Printer,
  Search,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  extractLogisticsError,
  listDeliveryMonitoringApi,
  printLogisticsHtmlReport,
  updateDeliveryMonitoringApi,
} from '../../services/logisticsService';
import type { DeliveryMonitoringRow } from '../../types/logisticsRmStock';
import { useRBAC } from '../../hooks/useRBAC';
import { ActionModal } from '../../components/shared/ActionModal';
import { ExcelColumn, exportExcelCsv } from '../../components/shared/ExcelDataKit';

const TIMELINESS_BADGE: Record<string, { label: string; cls: string }> = {
  ontime: {
    label: 'ontime',
    cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  overdue: {
    label: 'overdue',
    cls: 'bg-rose-100 text-rose-800 border border-rose-200',
  },
  pending: {
    label: 'pending',
    cls: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
};

export const DeliveryMonitoringTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canWrite =
    isSuperAdmin ||
    isExecutive ||
    userDivision === 'DELIVERY' ||
    userDivision === 'WAREHOUSE_PPIC';

  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [timelinessFilter, setTimelinessFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Modal Edit cepat
  const [editTarget, setEditTarget] = useState<DeliveryMonitoringRow | null>(null);
  const [editForm, setEditForm] = useState({
    rencKirim: '',
    deliveryDate: '',
    keterangan: '',
    salesPerson: '',
    branch: 'Jakarta',
  });

  const { data: res, isLoading } = useQuery({
    queryKey: [
      'logisticsDeliveryMonitoring',
      page,
      dateFrom,
      dateTo,
      branchFilter,
      timelinessFilter,
      search,
    ],
    queryFn: () =>
      listDeliveryMonitoringApi({
        page,
        limit: 50,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        branch: branchFilter,
        timeliness: timelinessFilter,
        search: search || undefined,
      }),
  });

  const items = res?.items || [];
  const summary = res?.summary || {
    totalIo: 0,
    ontimeCount: 0,
    overdueCount: 0,
    pendingCount: 0,
    ontimeRatePct: 0,
  };
  const totalPages = res?.meta?.totalPages || 1;

  const updateMut = useMutation({
    mutationFn: ({
      ioId,
      payload,
    }: {
      ioId: string;
      payload: {
        rencKirim?: string | null;
        deliveryDate?: string | null;
        keterangan?: string | null;
        salesPerson?: string | null;
        branch?: string | null;
      };
    }) => updateDeliveryMonitoringApi(ioId, payload),
    onSuccess: () => {
      toast.success('Data monitoring pengiriman IO berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['logisticsDeliveryMonitoring'] });
      queryClient.invalidateQueries({ queryKey: ['logisticsDashboardSummary'] });
      queryClient.invalidateQueries({ queryKey: ['logisticsDeliveryOrders'] });
      setEditTarget(null);
    },
    onError: (err: any) => {
      const { message } = extractLogisticsError(err, 'Gagal memperbarui monitoring IO');
      toast.error(message);
    },
  });

  const openEditModal = (row: DeliveryMonitoringRow) => {
    setEditTarget(row);
    setEditForm({
      rencKirim: row.rencKirim || '',
      deliveryDate: row.deliveryDate || '',
      keterangan: row.keterangan || '',
      salesPerson: row.salesPerson || '',
      branch: String(row.branch || 'Jakarta'),
    });
  };

  const handlePrint = () => {
    const qs = new URLSearchParams();
    if (dateFrom) qs.set('date_from', dateFrom);
    if (dateTo) qs.set('date_to', dateTo);
    if (branchFilter !== 'ALL') qs.set('branch', branchFilter);
    if (timelinessFilter !== 'ALL') qs.set('timeliness', timelinessFilter);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    printLogisticsHtmlReport(`/logistics/delivery-monitoring/print${suffix}`).catch((e) =>
      toast.error(e.message)
    );
  };

  const exportCols: ExcelColumn<DeliveryMonitoringRow>[] = [
    { key: 'no', header: 'NO', getValue: (r) => r.no },
    { key: 'ioDate', header: 'TGL', getValue: (r) => r.ioDate || '-' },
    { key: 'ioNumber', header: 'NO IO', getValue: (r) => r.ioNumber || '-' },
    { key: 'customerName', header: 'CUSTOMER', getValue: (r) => r.customerName || '-' },
    { key: 'rencKirim', header: 'RENC KIRIM', getValue: (r) => r.rencKirim || '-' },
    { key: 'deliveryDate', header: 'DELIVERY', getValue: (r) => r.deliveryDate || '-' },
    { key: 'timeliness', header: 'ONTIME/OVERDUE', getValue: (r) => r.timeliness || 'pending' },
    { key: 'doNumber', header: 'NO SURAT JALAN', getValue: (r) => r.doNumber || '-' },
    { key: 'keterangan', header: 'KETERANGAN', getValue: (r) => r.keterangan || '' },
    { key: 'salesPerson', header: 'SALES PERSON', getValue: (r) => r.salesPerson || '-' },
    { key: 'branch', header: 'CABANG', getValue: (r) => r.branch || '-' },
  ];

  return (
    <div className="space-y-4">
      {/* Mini Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase flex items-center justify-between">
            <span>Total IO</span>
            <FileText className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-xl font-black text-slate-900 mt-1">{summary.totalIo}</div>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 shadow-2xs">
          <div className="text-[11px] font-bold text-emerald-700 uppercase flex items-center justify-between">
            <span>Ontime</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-800 mt-1">{summary.ontimeCount}</div>
        </div>
        <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 shadow-2xs">
          <div className="text-[11px] font-bold text-rose-700 uppercase flex items-center justify-between">
            <span>Overdue</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-xl font-black text-rose-800 mt-1">{summary.overdueCount}</div>
        </div>
        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 shadow-2xs">
          <div className="text-[11px] font-bold text-amber-700 uppercase flex items-center justify-between">
            <span>Pending</span>
            <Clock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="text-xl font-black text-amber-800 mt-1">{summary.pendingCount}</div>
        </div>
        <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 shadow-2xs col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-blue-700 uppercase">Ontime Rate</div>
          <div className="text-xl font-black text-blue-900 mt-1">
            {summary.ontimeRatePct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Filter & Actions Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari No IO, Customer, Surat Jalan, Sales..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            title="Dari Tanggal"
            className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          />
          <span className="text-xs text-slate-400 font-bold">s/d</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            title="Sampai Tanggal"
            className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          />

          <select
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white cursor-pointer"
          >
            <option value="ALL">Semua Cabang</option>
            <option value="Jakarta">Jakarta</option>
            <option value="Delta Silikon">Delta Silikon</option>
          </select>

          <select
            value={timelinessFilter}
            onChange={(e) => {
              setTimelinessFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white cursor-pointer"
          >
            <option value="ALL">Semua Status</option>
            <option value="ontime">Ontime</option>
            <option value="overdue">Overdue</option>
            <option value="pending">Pending</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => exportExcelCsv('monitoring-pengiriman-io', exportCols, items)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak Laporan (PDF/HTML)
          </button>
        </div>
      </div>

      {/* 11-Column Official PDF Table */}
      <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto shadow-xs">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-black text-slate-900 uppercase tracking-wide">
              PT. ST Morita Industries — Monitoring Pengiriman Incoming Order
            </div>
            <div className="text-[11px] text-slate-500">
              Format 11 Kolom Resmi • Ontime vs Overdue Pengiriman
            </div>
          </div>
          <span className="text-xs font-bold text-slate-600">
            Menampilkan {items.length} data
          </span>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-200/80 border-b border-slate-300 font-black text-slate-800 uppercase">
              <th className="py-2.5 px-2.5 border-r border-slate-300 text-center w-10">NO</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">TGL</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">NO IO</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 min-w-[180px]">CUSTOMER</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">RENC KIRIM</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">DELIVERY</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 text-center whitespace-nowrap">
                ONTIME / OVERDUE
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">
                NO SURAT JALAN
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 min-w-[150px]">KETERANGAN</th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">
                SALES PERSON
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-300 whitespace-nowrap">CABANG</th>
              {canWrite && (
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">AKSI</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {isLoading ? (
              <tr>
                <td colSpan={canWrite ? 12 : 11} className="py-10 text-center text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat monitoring pengiriman...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={canWrite ? 12 : 11} className="py-10 text-center text-slate-400">
                  Tidak ada data monitoring pengiriman Incoming Order pada filter ini.
                </td>
              </tr>
            ) : (
              items.map((row, idx) => {
                const badge = TIMELINESS_BADGE[row.timeliness] || TIMELINESS_BADGE.pending;
                return (
                  <tr
                    key={`${row.incomingOrderId}-${idx}`}
                    className={`hover:bg-slate-50 transition-colors ${
                      row.timeliness === 'overdue' ? 'bg-rose-50/30' : ''
                    }`}
                  >
                    <td className="py-2 px-2.5 border-r border-slate-200 text-center font-mono text-slate-500">
                      {row.no}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-mono whitespace-nowrap">
                      {row.ioDate || '-'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-mono font-bold text-blue-700 whitespace-nowrap">
                      {row.ioNumber}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-semibold text-slate-900">
                      {row.customerName}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-mono whitespace-nowrap">
                      {row.rencKirim || '-'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-mono whitespace-nowrap">
                      {row.deliveryDate || '-'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-center whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {row.doNumber || '-'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-slate-700">
                      {row.keterangan || '-'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                      {row.salesPerson || '-'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-semibold text-slate-700 whitespace-nowrap">
                      {row.branch || '-'}
                    </td>
                    {canWrite && (
                      <td className="py-2 px-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
            <span className="text-slate-600">
              Halaman <b>{page}</b> dari <b>{totalPages}</b>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40 font-bold cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40 font-bold cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Edit Monitoring Pengiriman IO */}
      <ActionModal
        open={!!editTarget}
        title="Edit Monitoring Pengiriman IO"
        subtitle={
          editTarget
            ? `${editTarget.ioNumber} • ${editTarget.customerName}`
            : undefined
        }
        onClose={() => setEditTarget(null)}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={updateMut.isPending || !editTarget}
              onClick={() => {
                if (!editTarget) return;
                updateMut.mutate({
                  ioId: editTarget.incomingOrderId,
                  payload: {
                    rencKirim: editForm.rencKirim || null,
                    deliveryDate: editForm.deliveryDate || null,
                    keterangan: editForm.keterangan.trim() || null,
                    salesPerson: editForm.salesPerson.trim() || null,
                    branch: editForm.branch || null,
                  },
                });
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {updateMut.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Rencana Kirim</label>
              <input
                type="date"
                value={editForm.rencKirim}
                onChange={(e) => setEditForm({ ...editForm, rencKirim: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tanggal Delivery Aktual</label>
              <input
                type="date"
                value={editForm.deliveryDate}
                onChange={(e) => setEditForm({ ...editForm, deliveryDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Sales Person</label>
              <input
                type="text"
                value={editForm.salesPerson}
                onChange={(e) => setEditForm({ ...editForm, salesPerson: e.target.value })}
                placeholder="Nama sales..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Cabang</label>
              <select
                value={editForm.branch}
                onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="Jakarta">Jakarta</option>
                <option value="Delta Silikon">Delta Silikon</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Keterangan (Alasan Overdue / Catatan)</label>
            <textarea
              rows={2}
              value={editForm.keterangan}
              onChange={(e) => setEditForm({ ...editForm, keterangan: e.target.value })}
              placeholder="cth: Overload pengiriman / Stock kosong tunggu barang masuk"
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
        </div>
      </ActionModal>
    </div>
  );
};
