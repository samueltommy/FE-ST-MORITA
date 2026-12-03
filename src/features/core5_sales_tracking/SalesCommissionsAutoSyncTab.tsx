import React, { useState, useMemo } from 'react';
import {
  RefreshCw,
  Plus,
  Printer,
  Pencil,
  Trash2,
  Save,
  CheckCircle2,
  Wallet,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  previewSalesCommissionSyncApi,
  syncSalesCommissionApi,
  listSalesCommissionsV2Api,
  createSalesCommissionV2Api,
  updateSalesCommissionV2Api,
  deleteSalesCommissionV2Api,
  printSalesCommissionV2Api,
  listSalesDropdownEmployeesApi,
  extractSalesErrorMessage,
  MarketSource,
  SalesCommissionSyncParams,
  SalesCommissionSyncPreview,
  SalesCommissionManualPayload,
  SalesCommissionRecordV2,
} from '../../services/salesService';
import { approveSalesCommissionApi, markPaidSalesCommissionApi } from '../../services/financeService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../core1_hrd/PaperFormSheet';
import { useRBAC } from '../../hooks/useRBAC';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const now = new Date();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const emptySyncForm = (): SalesCommissionSyncParams => ({
  employeeId: '',
  periodMonth: now.getMonth() + 1,
  periodYear: now.getFullYear(),
  source: 'SALES_INVOICE',
  existingSalesRate: 1.0,
  newCustomerRate: 2.0,
  bonusPerNewCustomer: 0,
  targetAchievementBonus: 0,
  deductionAmount: 0,
  notes: '',
});

const emptyManualDraft = (): SalesCommissionManualPayload => ({
  employeeId: '',
  periodMonth: now.getMonth() + 1,
  periodYear: now.getFullYear(),
  existingSalesAmount: 0,
  existingSalesRate: 1.0,
  newCustomerSalesAmount: 0,
  newCustomerRate: 2.0,
  newCustomerCount: 0,
  bonusAmount: 0,
  deductionAmount: 0,
  notes: '',
});

export const SalesCommissionsAutoSyncTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();

  const canMutate = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'FINANCE';
  const canApprovePay = isSuperAdmin || isExecutive || userDivision === 'FINANCE';

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [empFilter, setEmpFilter] = useState('ALL');

  const [syncOpen, setSyncOpen] = useState(false);
  const [syncForm, setSyncForm] = useState<SalesCommissionSyncParams>(emptySyncForm);
  const [previewData, setPreviewData] = useState<SalesCommissionSyncPreview | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNum, setEditingNum] = useState<string>('AUTO-KOM');
  const [manualDraft, setManualDraft] = useState<SalesCommissionManualPayload>(emptyManualDraft);
  const [deleteTarget, setDeleteTarget] = useState<SalesCommissionRecordV2 | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesCommissionsV2', page, statusFilter, empFilter],
    queryFn: () =>
      listSalesCommissionsV2Api({
        page,
        limit: 20,
        status: statusFilter,
        employeeId: empFilter,
      }),
  });
  const list = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: salesEmployees = [] } = useQuery({
    queryKey: ['salesDropdownEmployees'],
    queryFn: listSalesDropdownEmployeesApi,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesCommissionsV2'] });
    queryClient.invalidateQueries({ queryKey: ['financeCommissions'] });
  };

  const previewMut = useMutation({
    mutationFn: () => {
      if (!syncForm.employeeId) throw new Error('Pilih Sales Person terlebih dahulu');
      return previewSalesCommissionSyncApi(syncForm);
    },
    onSuccess: (data) => {
      setPreviewData(data);
      toast.success('Preview sinkronisasi komisi dari SDA & Penjualan berhasil dihitung');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghitung preview komisi')),
  });

  const syncMut = useMutation({
    mutationFn: () => {
      if (!syncForm.employeeId) throw new Error('Pilih Sales Person terlebih dahulu');
      return syncSalesCommissionApi(syncForm);
    },
    onSuccess: () => {
      toast.success('Komisi Sales berhasil disinkronisasi & disimpan otomatis dari SDA!');
      invalidate();
      setPreviewData(null);
      setSyncOpen(false);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyinkronkan komisi')),
  });

  const saveManualMut = useMutation({
    mutationFn: async () => {
      if (editingId) return updateSalesCommissionV2Api(editingId, manualDraft);
      return createSalesCommissionV2Api(manualDraft);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Data komisi diperbarui' : 'Data komisi manual disimpan');
      invalidate();
      setManualOpen(false);
      setEditingId(null);
      setManualDraft(emptyManualDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan komisi')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSalesCommissionV2Api(id),
    onSuccess: () => {
      toast.success('Data komisi dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus komisi')),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => approveSalesCommissionApi(id),
    onSuccess: () => {
      toast.success('Komisi disetujui (APPROVED)');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal approve komisi')),
  });

  const paidMut = useMutation({
    mutationFn: (id: string) => markPaidSalesCommissionApi(id),
    onSuccess: () => {
      toast.success('Komisi ditandai PAID');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menandai komisi PAID')),
  });

  const openEdit = (c: SalesCommissionRecordV2) => {
    setEditingId(c.id);
    setEditingNum(c.commissionNumber);
    setManualDraft({
      employeeId: c.employeeId,
      periodMonth: c.periodMonth,
      periodYear: c.periodYear,
      existingSalesAmount: c.existingSalesAmount,
      existingSalesRate: c.existingSalesRate,
      newCustomerSalesAmount: c.newCustomerSalesAmount,
      newCustomerRate: c.newCustomerRate,
      newCustomerCount: c.newCustomerCount,
      bonusAmount: c.bonusAmount,
      deductionAmount: c.deductionAmount,
      notes: c.notes || '',
    });
    setManualOpen(true);
  };

  const totalCommSum = useMemo(() => list.reduce((s, c) => s + Number(c.totalCommission || 0), 0), [list]);

  const excelColumns: ExcelColumn<SalesCommissionRecordV2>[] = [
    { key: 'commissionNumber', header: 'No. Komisi', mono: true, getValue: (c) => c.commissionNumber },
    { key: 'period', header: 'Periode', align: 'center', mono: true, getValue: (c) => `${MONTHS[(c.periodMonth || 1) - 1]} ${c.periodYear}` },
    { key: 'employeeName', header: 'Sales Person', minWidth: 'min-w-[160px]', getValue: (c) => c.employeeName || '-' },
    { key: 'existingSalesAmount', header: 'Existing Sales', align: 'right', mono: true, getValue: (c) => c.existingSalesAmount, render: (c) => formatIDR(c.existingSalesAmount) },
    { key: 'existingSalesRate', header: 'Rate Ext %', align: 'right', mono: true, getValue: (c) => c.existingSalesRate },
    { key: 'existingSalesCommission', header: 'Komisi Ext', align: 'right', mono: true, getValue: (c) => c.existingSalesCommission, render: (c) => formatIDR(c.existingSalesCommission) },
    { key: 'newCustomerSalesAmount', header: 'New Cust Sales', align: 'right', mono: true, getValue: (c) => c.newCustomerSalesAmount, render: (c) => formatIDR(c.newCustomerSalesAmount) },
    { key: 'newCustomerCount', header: 'Jml New', align: 'center', mono: true, getValue: (c) => c.newCustomerCount },
    { key: 'newCustomerRate', header: 'Rate New %', align: 'right', mono: true, getValue: (c) => c.newCustomerRate },
    { key: 'newCustomerCommission', header: 'Komisi New', align: 'right', mono: true, getValue: (c) => c.newCustomerCommission, render: (c) => formatIDR(c.newCustomerCommission) },
    { key: 'bonusAmount', header: 'Bonus', align: 'right', mono: true, getValue: (c) => c.bonusAmount, render: (c) => formatIDR(c.bonusAmount) },
    { key: 'deductionAmount', header: 'Potongan', align: 'right', mono: true, getValue: (c) => c.deductionAmount, render: (c) => formatIDR(c.deductionAmount) },
    {
      key: 'totalCommission',
      header: 'Total Komisi',
      align: 'right',
      mono: true,
      getValue: (c) => c.totalCommission,
      render: (c) => <span className="font-bold text-emerald-700">{formatIDR(c.totalCommission)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalCommSum)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (c) => c.status,
      render: (c) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : c.status === 'APPROVED' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
          {c.status}
        </span>
      ),
    },
    { key: 'notes', header: 'Catatan', minWidth: 'min-w-[180px]', getValue: (c) => c.notes || '-' },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (c) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => printSalesCommissionV2Api(c.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak Slip"><Printer className="w-3.5 h-3.5" /></button>
          {canMutate && c.status !== 'PAID' && <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
          {canMutate && c.status !== 'PAID' && <button onClick={() => setDeleteTarget(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
        </div>
      ),
    },
  ];

  const estManualTotal =
    (manualDraft.existingSalesAmount * manualDraft.existingSalesRate) / 100 +
    (manualDraft.newCustomerSalesAmount * manualDraft.newCustomerRate) / 100 +
    manualDraft.bonusAmount -
    manualDraft.deductionAmount;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select value={empFilter} onChange={(e) => { setEmpFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Sales Person</option>
            {salesEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">DRAFT</option>
            <option value="APPROVED">APPROVED</option>
            <option value="PAID">PAID</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('sales-commissions', excelColumns.filter((c) => c.key !== 'actions'), list)}
            exportDisabled={list.length === 0}
          />
          {canMutate && (
            <>
              <button
                onClick={() => { setSyncForm(emptySyncForm()); setPreviewData(null); setSyncOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" /> Auto-Sync SDA
              </button>
              <button
                onClick={() => { setEditingId(null); setEditingNum('AUTO-KOM'); setManualDraft(emptyManualDraft()); setManualOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Input Manual
              </button>
            </>
          )}
        </div>
      </div>

      {/* Excel View vs Ringkas View */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Komisi Sales — Tabel Excel"
          columns={excelColumns}
          rows={list}
          rowKey={(c) => c.id}
          isLoading={isLoading}
          emptyText="Belum ada data komisi sales."
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'komisi',
            onPrev: () => setPage((p) => Math.max(1, p - 1)),
            onNext: () => setPage((p) => p + 1),
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                  <th className="px-3.5 py-2.5 border-r border-slate-200">No. Komisi &amp; Periode</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Sales Person</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Existing Sales</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">New Customer</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Bonus / Potongan</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Total Komisi</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr><td colSpan={8} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Komisi Sales...</td></tr>
                ) : list.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-slate-400">Belum ada data komisi sales.</td></tr>
                ) : (
                  list.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                        <div className="font-mono font-bold text-blue-700">{c.commissionNumber}</div>
                        <div className="text-xs text-slate-500">{MONTHS[(c.periodMonth || 1) - 1]} {c.periodYear}</div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200">
                        <div className="font-semibold text-slate-900">{c.employeeName}</div>
                        {c.notes && <div className="text-xs text-slate-500 max-w-xs truncate">{c.notes}</div>}
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div>{formatIDR(c.existingSalesAmount)}</div>
                        <div className="text-xs text-emerald-700">({c.existingSalesRate}%) = {formatIDR(c.existingSalesCommission)}</div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div>{formatIDR(c.newCustomerSalesAmount)} ({c.newCustomerCount})</div>
                        <div className="text-xs text-emerald-700">({c.newCustomerRate}%) = {formatIDR(c.newCustomerCommission)}</div>
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="text-emerald-700">+{formatIDR(c.bonusAmount)}</div>
                        {c.deductionAmount > 0 && <div className="text-xs text-rose-600">-{formatIDR(c.deductionAmount)}</div>}
                      </td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-black text-emerald-800 whitespace-nowrap">{formatIDR(c.totalCommission)}</td>
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : c.status === 'APPROVED' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => printSalesCommissionV2Api(c.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak Slip"><Printer className="w-3.5 h-3.5" /></button>
                          {canApprovePay && c.status === 'DRAFT' && <button onClick={() => approveMut.mutate(c.id)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-700 cursor-pointer" title="Approve Finance"><CheckCircle2 className="w-3.5 h-3.5" /></button>}
                          {canApprovePay && c.status === 'APPROVED' && <button onClick={() => paidMut.mutate(c.id)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Tandai PAID"><Wallet className="w-3.5 h-3.5" /></button>}
                          {canMutate && c.status !== 'PAID' && <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>}
                          {canMutate && c.status !== 'PAID' && <button onClick={() => setDeleteTarget(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong></span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* 1. HRD PaperFormModal: Auto-Sync Komisi dari SDA & Penjualan (RM-SLS-603A) */}
      <PaperFormModal
        open={syncOpen}
        toolbarTitle="SINKRONISASI OTOMATIS KOMISI SALES DARI SDA & PENJUALAN (RM-SLS-603A)"
        onClose={() => setSyncOpen(false)}
        maxWidthClass="max-w-[840px]"
      >
        <div className="space-y-3">
          <PaperFormHeader title="KALKULASI AUTO-SYNC KOMISI SALES" subtitle="MODUL 6.3 — SINKRONISASI SDA & REALISASI PENJUALAN" />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">SALES PERSON *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select value={syncForm.employeeId} onChange={(e) => setSyncForm({ ...syncForm, employeeId: e.target.value })} className="w-full px-1.5 py-1 font-bold border border-slate-300 bg-white">
                  <option value="">-- Pilih Sales Person --</option>
                  {salesEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName} {emp.nik ? `(${emp.nik})` : ''}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">PERIODE</div>
              <div className="col-span-3 p-1 flex gap-1">
                <select value={syncForm.periodMonth} onChange={(e) => setSyncForm({ ...syncForm, periodMonth: Number(e.target.value) })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white">
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
                <input type="number" value={syncForm.periodYear} onChange={(e) => setSyncForm({ ...syncForm, periodYear: Number(e.target.value) || now.getFullYear() })} className="w-1/2 px-1 py-1 font-mono border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">SUMBER REALISASI *</div>
              <div className="col-span-9 px-2 py-1.5 flex items-center gap-5">
                {(['SALES_INVOICE', 'INCOMING_ORDER'] as MarketSource[]).map((src) => (
                  <label key={src} className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(syncForm.source || 'SALES_INVOICE') === src}
                      onChange={() => setSyncForm({ ...syncForm, source: src })}
                      className="w-3.5 h-3.5 accent-black"
                    />
                    <span>{src === 'SALES_INVOICE' ? 'Sales Invoice (Penagihan)' : 'Incoming Order (Sales Order)'}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">RATE EXISTING (%)</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="number" step="0.1" min={0} value={syncForm.existingSalesRate} onChange={(e) => setSyncForm({ ...syncForm, existingSalesRate: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">RATE NEW CUST (%)</div>
              <div className="col-span-3 p-1">
                <input type="number" step="0.1" min={0} value={syncForm.newCustomerRate} onChange={(e) => setSyncForm({ ...syncForm, newCustomerRate: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">BONUS / NEW CUST</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="number" min={0} value={syncForm.bonusPerNewCustomer} onChange={(e) => setSyncForm({ ...syncForm, bonusPerNewCustomer: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">BONUS TARGET ≥100%</div>
              <div className="col-span-3 p-1">
                <input type="number" min={0} value={syncForm.targetAchievementBonus} onChange={(e) => setSyncForm({ ...syncForm, targetAchievementBonus: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">POTONGAN (IDR)</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="number" min={0} value={syncForm.deductionAmount} onChange={(e) => setSyncForm({ ...syncForm, deductionAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">CATATAN</div>
              <div className="col-span-4 p-1">
                <input type="text" value={syncForm.notes || ''} onChange={(e) => setSyncForm({ ...syncForm, notes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          {previewData && (
            <div className="border border-black bg-emerald-50/40 p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="space-y-1">
                <div className="font-black uppercase">Ringkasan SDA ({previewData.sourceMode})</div>
                <div>Hari Lapor: <strong>{previewData.sdaSummary.totalDaysReported}</strong></div>
                <div>Target SDA: <strong className="font-mono">{formatIDR(previewData.sdaSummary.targetSalesAmount)}</strong></div>
                <div>Actual SDA: <strong className="font-mono">{formatIDR(previewData.sdaSummary.actualSalesAmount)}</strong> ({previewData.sdaSummary.achievementPercent}%)</div>
                <div>Visit / Call / NewCo: <strong>{previewData.sdaSummary.visitingCount} / {previewData.sdaSummary.callingCount} / {previewData.sdaSummary.newCompanyCount}</strong></div>
              </div>
              <div className="space-y-1">
                <div className="font-black uppercase">Rincian Kalkulasi</div>
                <div>Komisi Existing ({previewData.existingSalesRate}%): <strong className="font-mono">{formatIDR(previewData.existingSalesCommission)}</strong></div>
                <div>Komisi New Cust ({previewData.newCustomerRate}% × {previewData.newCustomerCount}): <strong className="font-mono">{formatIDR(previewData.newCustomerCommission)}</strong></div>
                <div>Bonus: <strong className="font-mono text-emerald-700">{formatIDR(previewData.bonusAmount)}</strong></div>
                <div>Potongan: <strong className="font-mono text-rose-600">-{formatIDR(previewData.deductionAmount)}</strong></div>
              </div>
              <div className="flex flex-col justify-center items-end bg-white p-3 border border-black">
                <div className="text-[11px] font-bold text-slate-600 uppercase">Total Estimasi Komisi</div>
                <div className="text-lg font-black font-mono text-emerald-800">{formatIDR(previewData.totalCommission)}</div>
              </div>
            </div>
          )}

          <PaperFormFooter formCode="RM-SLS-603A" />

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setSyncOpen(false)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="button" disabled={previewMut.isPending} onClick={() => previewMut.mutate()} className="px-4 py-1.5 rounded-lg border border-purple-700 bg-purple-50 hover:bg-purple-100 text-purple-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              {previewMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Preview Hitung</span>
            </button>
            <button type="button" disabled={syncMut.isPending} onClick={() => syncMut.mutate()} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {syncMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Sinkronisasi &amp; Simpan</span>
            </button>
          </div>
        </div>
      </PaperFormModal>

      {/* 2. HRD PaperFormModal: Manual Commission Create / Edit (RM-SLS-603B) */}
      <PaperFormModal
        open={manualOpen}
        toolbarTitle={editingId ? `EDIT KOMISI SALES — ${editingNum} (RM-SLS-603B)` : 'FORM KALKULASI KOMISI SALES MANUAL (RM-SLS-603B)'}
        onClose={() => { setManualOpen(false); setEditingId(null); }}
        onPrint={editingId ? () => printSalesCommissionV2Api(editingId).catch((e) => toast.error(extractSalesErrorMessage(e))) : undefined}
        maxWidthClass="max-w-[820px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualDraft.employeeId) {
              toast.error('Pilih Sales Person terlebih dahulu');
              return;
            }
            saveManualMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader title="SLIP PERHITUNGAN KOMISI SALES" subtitle="MODUL 6.3 — INSENTIF EXISTING, NEW CUSTOMER & BONUS" />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">SALES PERSON *</div>
              <div className="col-span-4 border-r border-black p-1">
                <select required disabled={Boolean(editingId)} value={manualDraft.employeeId} onChange={(e) => setManualDraft({ ...manualDraft, employeeId: e.target.value })} className="w-full px-1.5 py-1 font-bold border border-slate-300 bg-white disabled:bg-slate-100">
                  <option value="">-- Pilih Sales Person --</option>
                  {salesEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                </select>
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">PERIODE</div>
              <div className="col-span-3 p-1 flex gap-1">
                <select value={manualDraft.periodMonth} onChange={(e) => setManualDraft({ ...manualDraft, periodMonth: Number(e.target.value) })} className="w-1/2 px-1 py-1 border border-slate-300 bg-white">
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
                <input type="number" value={manualDraft.periodYear} onChange={(e) => setManualDraft({ ...manualDraft, periodYear: Number(e.target.value) || now.getFullYear() })} className="w-1/2 px-1 py-1 font-mono border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">EXISTING SALES (IDR)</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="number" min={0} value={manualDraft.existingSalesAmount} onChange={(e) => setManualDraft({ ...manualDraft, existingSalesAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">RATE EXT (%)</div>
              <div className="col-span-3 p-1">
                <input type="number" step="0.1" min={0} value={manualDraft.existingSalesRate} onChange={(e) => setManualDraft({ ...manualDraft, existingSalesRate: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">NEW CUST SALES (IDR)</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="number" min={0} value={manualDraft.newCustomerSalesAmount} onChange={(e) => setManualDraft({ ...manualDraft, newCustomerSalesAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">RATE% / JML</div>
              <div className="col-span-3 p-1 flex gap-1">
                <input type="number" step="0.1" min={0} value={manualDraft.newCustomerRate} onChange={(e) => setManualDraft({ ...manualDraft, newCustomerRate: Number(e.target.value) || 0 })} className="w-1/2 px-1 py-1 font-mono text-right border border-slate-300" title="Rate %" />
                <input type="number" min={0} value={manualDraft.newCustomerCount} onChange={(e) => setManualDraft({ ...manualDraft, newCustomerCount: Number(e.target.value) || 0 })} className="w-1/2 px-1 py-1 font-mono text-right border border-slate-300" title="Jumlah Klien Baru" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">BONUS (IDR)</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="number" min={0} value={manualDraft.bonusAmount} onChange={(e) => setManualDraft({ ...manualDraft, bonusAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">POTONGAN</div>
              <div className="col-span-3 p-1">
                <input type="number" min={0} value={manualDraft.deductionAmount} onChange={(e) => setManualDraft({ ...manualDraft, deductionAmount: Number(e.target.value) || 0 })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black bg-emerald-50/50">
              <div className="col-span-3 border-r border-black px-2 py-2 font-extrabold flex items-center">ESTIMASI TOTAL KOMISI</div>
              <div className="col-span-9 px-2.5 py-2 font-mono font-black text-sm text-emerald-800">
                {formatIDR(Math.max(0, estManualTotal))}
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">CATATAN</div>
              <div className="col-span-9 p-1">
                <input type="text" value={manualDraft.notes || ''} onChange={(e) => setManualDraft({ ...manualDraft, notes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 border border-black divide-x divide-black text-center text-xs">
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">SALES PERSON</div>
              <div className="h-12 flex items-center justify-center text-[11px] text-slate-600">Penerima</div>
            </div>
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">MANAGER MARKETING</div>
              <div className="h-12 flex items-center justify-center text-[11px] text-slate-600">Mengetahui</div>
            </div>
            <div>
              <div className="py-1 border-b border-black font-bold bg-slate-50">FINANCE</div>
              <div className="h-12 flex items-center justify-center text-[11px] text-slate-600">Approve &amp; Bayar</div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-603B" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => { setManualOpen(false); setEditingId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={saveManualMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saveManualMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Komisi</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Komisi Sales"
        message={`Yakin ingin menghapus data komisi ${deleteTarget?.commissionNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
