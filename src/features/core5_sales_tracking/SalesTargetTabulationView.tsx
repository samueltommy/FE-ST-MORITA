import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Pencil,
  Save,
  Search,
  SlidersHorizontal,
  Table2,
  Target,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getSalesTargetTabulationApi,
  getSalesTargetChartApi,
  exportSalesTargetTabulationApi,
  bulkUpsertSalesTargetsApi,
  upsertSalesTargetApi,
  listECatalogApi,
  resolveSalesFileUrl,
  extractSalesErrorMessage,
  SalesTargetSource,
  SalesTargetTabulationRow,
  SalesTargetBulkItemPayload,
} from '../../services/salesService';
import { useRBAC } from '../../hooks/useRBAC';
import { appStore } from '../../store/useAppStore';
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../core1_hrd/PaperFormSheet';

type TargetViewMode = 'tabulation' | 'chart' | 'product_knowledge';
type KpiMetricKey = 'sales' | 'quotation' | 'visit' | 'calling' | 'newCompany';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const KPI_LABELS: Record<KpiMetricKey, string> = {
  sales: 'SALES (IDR)',
  quotation: 'QUOTATION',
  visit: 'VISIT',
  calling: 'CALLING',
  newCompany: 'NEW COMPANY',
};

const fmtNum = (n: number, hideZero = true): string => {
  if (!n && hideZero) return '';
  return Math.round(n).toLocaleString('en-US');
};

const fmtPct = (pct: number, target: number, hideZero = true): string => {
  if (!target && !pct && hideZero) return '';
  return `${Number(pct || 0).toFixed(pct % 1 === 0 ? 0 : 1)}%`;
};

const pctTone = (pct: number, target: number): string => {
  if (!target) return 'text-slate-400';
  if (pct >= 100) return 'text-emerald-700 font-bold';
  if (pct >= 70) return 'text-blue-700 font-semibold';
  return 'text-amber-700 font-semibold';
};

export const SalesTargetTabulationView: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canManageTargets =
    isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'SALES');

  const currentYear = new Date().getFullYear();
  const [viewMode, setViewMode] = useState<TargetViewMode>('tabulation');
  const [menuOpen, setMenuOpen] = useState(false);

  const [year, setYear] = useState<number>(currentYear);
  const [month, setMonth] = useState<number>(0); // 0 = full year
  const [salesSource, setSalesSource] = useState<SalesTargetSource>('AUTO');
  const [search, setSearch] = useState('');
  const [exportingFmt, setExportingFmt] = useState<'xlsx' | 'csv' | null>(null);

  // Chart options
  const [chartMetric, setChartMetric] = useState<KpiMetricKey>('sales');
  const [chartEmployeeId, setChartEmployeeId] = useState<string>('ALL');

  // Bulk Target Modal (RM-SLS-602C)
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPeriodMonth, setBulkPeriodMonth] = useState<number>(0);
  const [bulkDrafts, setBulkDrafts] = useState<
    Array<SalesTargetBulkItemPayload & { salesPersonName: string; employeeCode?: string | null }>
  >([]);

  // Single Row Edit Modal
  const [singleTargetRow, setSingleTargetRow] = useState<SalesTargetTabulationRow | null>(null);
  const [singleDraft, setSingleDraft] = useState({
    salesTarget: 0,
    quotationTarget: 0,
    visitTarget: 0,
    callingTarget: 0,
    newCompanyTarget: 0,
    notes: '',
  });

  const yearOptions = useMemo(() => {
    const arr: number[] = [];
    for (let y = currentYear + 1; y >= currentYear - 4; y--) arr.push(y);
    return arr;
  }, [currentYear]);

  // 1. Tabulation query
  const { data: tabData, isLoading: tabLoading } = useQuery({
    queryKey: ['salesTargetTabulation', year, month, salesSource, search],
    queryFn: () =>
      getSalesTargetTabulationApi({
        year,
        month: month > 0 ? month : null,
        salesSource,
        search: search.trim() || undefined,
      }),
    enabled: viewMode === 'tabulation' || bulkOpen,
  });
  const rows = tabData?.rows || [];
  const totals = tabData?.totals;

  // 2. Chart query
  const { data: chartData, isLoading: chartLoading } = useQuery({
    queryKey: ['salesTargetChart', year, month, salesSource, chartEmployeeId],
    queryFn: () =>
      getSalesTargetChartApi({
        year,
        month: month > 0 ? month : null,
        salesSource,
        employeeId: chartEmployeeId !== 'ALL' ? chartEmployeeId : undefined,
      }),
    enabled: viewMode === 'chart',
  });

  // 3. Product Knowledge query
  const { data: pkRes, isLoading: pkLoading } = useQuery({
    queryKey: ['salesProductKnowledgeQuick'],
    queryFn: () => listECatalogApi({ category: 'PRODUCT_KNOWLEDGE', limit: 50 }),
    enabled: viewMode === 'product_knowledge',
  });
  const pkItems = pkRes?.data || [];

  const invalidateTargets = () => {
    queryClient.invalidateQueries({ queryKey: ['salesTargetTabulation'] });
    queryClient.invalidateQueries({ queryKey: ['salesTargetChart'] });
  };

  const bulkMut = useMutation({
    mutationFn: () =>
      bulkUpsertSalesTargetsApi({
        periodYear: year,
        periodMonth: bulkPeriodMonth,
        items: bulkDrafts.map(({ employeeId, salesTarget, quotationTarget, visitTarget, callingTarget, newCompanyTarget, notes }) => ({
          employeeId,
          salesTarget: Number(salesTarget) || 0,
          quotationTarget: Number(quotationTarget) || 0,
          visitTarget: Number(visitTarget) || 0,
          callingTarget: Number(callingTarget) || 0,
          newCompanyTarget: Number(newCompanyTarget) || 0,
          notes: notes || null,
        })),
      }),
    onSuccess: (saved) => {
      toast.success(`${saved.length || bulkDrafts.length} target sales berhasil disimpan`);
      invalidateTargets();
      setBulkOpen(false);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan target massal')),
  });

  const singleMut = useMutation({
    mutationFn: () => {
      if (!singleTargetRow) throw new Error('Sales Person belum dipilih');
      return upsertSalesTargetApi({
        employeeId: singleTargetRow.employeeId,
        periodYear: year,
        periodMonth: month,
        salesTarget: Number(singleDraft.salesTarget) || 0,
        quotationTarget: Number(singleDraft.quotationTarget) || 0,
        visitTarget: Number(singleDraft.visitTarget) || 0,
        callingTarget: Number(singleDraft.callingTarget) || 0,
        newCompanyTarget: Number(singleDraft.newCompanyTarget) || 0,
        notes: singleDraft.notes || null,
      });
    },
    onSuccess: () => {
      toast.success(`Target ${singleTargetRow?.salesPersonName || ''} berhasil diperbarui`);
      invalidateTargets();
      setSingleTargetRow(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan target sales')),
  });

  const openBulkModal = () => {
    setBulkPeriodMonth(month);
    setBulkDrafts(
      rows.map((r) => ({
        employeeId: r.employeeId,
        employeeCode: r.employeeCode,
        salesPersonName: r.salesPersonName,
        salesTarget: r.sales.target || 0,
        quotationTarget: r.quotation.target || 0,
        visitTarget: r.visit.target || 0,
        callingTarget: r.calling.target || 0,
        newCompanyTarget: r.newCompany.target || 0,
        notes: '',
      }))
    );
    setBulkOpen(true);
  };

  const openSingleModal = (r: SalesTargetTabulationRow) => {
    setSingleTargetRow(r);
    setSingleDraft({
      salesTarget: r.sales.target || 0,
      quotationTarget: r.quotation.target || 0,
      visitTarget: r.visit.target || 0,
      callingTarget: r.calling.target || 0,
      newCompanyTarget: r.newCompany.target || 0,
      notes: '',
    });
  };

  const handleExport = async (fmt: 'xlsx' | 'csv') => {
    setExportingFmt(fmt);
    try {
      await exportSalesTargetTabulationApi({
        year,
        month: month > 0 ? month : null,
        salesSource,
        search: search.trim() || undefined,
        format: fmt,
      });
      toast.success(`Tabulasi Sales Target (${fmt.toUpperCase()}) berhasil diunduh`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, `Gagal export ${fmt.toUpperCase()}`));
    } finally {
      setExportingFmt(null);
    }
  };

  const salesPersonChartData = useMemo(() => {
    const src = chartData?.bySalesPerson || [];
    return src.map((r) => ({
      name: r.salesPersonName.split(' ').slice(0, 2).join(' '),
      fullName: r.salesPersonName,
      Target: r[chartMetric].target,
      Actual: r[chartMetric].actual,
      percent: r[chartMetric].percent,
    }));
  }, [chartData, chartMetric]);

  const monthlyTrendChartData = useMemo(() => {
    const src = chartData?.monthlyTrend || [];
    return src.map((m) => ({
      monthLabel: m.monthLabel || MONTHS[(m.month || 1) - 1] || m.period,
      Target: m[chartMetric].target,
      Actual: m[chartMetric].actual,
    }));
  }, [chartData, chartMetric]);

  return (
    <div className="space-y-4">
      {/* Header Bar matching Sales Activities.jpg */}
      <div className="bg-emerald-50/90 rounded-xl border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
            <Target className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Sales Target —{' '}
              <span className="text-emerald-700">
                {viewMode === 'tabulation'
                  ? 'Tabulasi Sales Target'
                  : viewMode === 'chart'
                  ? 'Grafik Sales Target'
                  : 'Product Knowledge'}
              </span>
            </h3>
            <p className="text-[11px] text-slate-600">
              Rekap Target vs Actual (Sales, Quotation, Visit, Calling, New Company) per Sales Person
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode !== 'product_knowledge' && (
            <>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-400 bg-white text-slate-900"
                title="Tahun"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800"
                title="Bulan (Opsional)"
              >
                <option value={0}>Setahun Penuh</option>
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m} {year}
                  </option>
                ))}
              </select>

              <select
                value={salesSource}
                onChange={(e) => setSalesSource(e.target.value as SalesTargetSource)}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800"
                title="Sumber Realisasi Sales"
              >
                <option value="AUTO">Sumber Sales: AUTO</option>
                <option value="SALES_INVOICE">Sales Invoice</option>
                <option value="INCOMING_ORDER">Incoming Order (SO)</option>
                <option value="SDA">Actual SDA</option>
              </select>
            </>
          )}

          {canManageTargets && viewMode === 'tabulation' && (
            <button
              type="button"
              onClick={openBulkModal}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Atur Target Massal</span>
            </button>
          )}

          {/* Blue Dropdown Menu matching top-right button in Sales Activities.jpg */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Menu</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-emerald-50 border border-emerald-200 shadow-xl py-1.5 z-30 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('tabulation');
                      setMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left font-bold flex items-center gap-2 cursor-pointer ${
                      viewMode === 'tabulation'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-800 hover:bg-emerald-100'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Tabulasi Sales Target</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('chart');
                      setMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left font-bold flex items-center gap-2 cursor-pointer ${
                      viewMode === 'chart'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-800 hover:bg-emerald-100'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Grafik Sales Target</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('product_knowledge');
                      setMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left font-bold flex items-center gap-2 cursor-pointer ${
                      viewMode === 'product_knowledge'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-800 hover:bg-emerald-100'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Product Knowledge</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* VIEW 1: TABULASI SALES TARGET (2-level header matching Sales Activities.jpg) */}
      {viewMode === 'tabulation' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / NIK Sales Person..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={exportingFmt !== null || rows.length === 0}
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                {exportingFmt === 'xlsx' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                <span>EXCEL (.xlsx)</span>
              </button>
              <button
                type="button"
                disabled={exportingFmt !== null || rows.length === 0}
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                {exportingFmt === 'csv' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>CSV</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs min-w-[1180px]">
                <thead>
                  {/* Level 1 Grouped Headers */}
                  <tr className="bg-emerald-100/80 text-slate-900 font-extrabold uppercase border-b border-slate-400">
                    <th rowSpan={2} className="px-2.5 py-2 border-r border-slate-300 text-center w-10">
                      No
                    </th>
                    <th rowSpan={2} className="px-3 py-2 border-r border-slate-400 text-left min-w-[190px]">
                      SALES PERSON
                    </th>
                    <th colSpan={3} className="px-2 py-1.5 border-r border-slate-400 text-center">
                      SALES
                    </th>
                    <th colSpan={3} className="px-2 py-1.5 border-r border-slate-400 text-center">
                      QUOTATION
                    </th>
                    <th colSpan={3} className="px-2 py-1.5 border-r border-slate-400 text-center">
                      VISIT
                    </th>
                    <th colSpan={3} className="px-2 py-1.5 border-r border-slate-400 text-center">
                      CALLING
                    </th>
                    <th colSpan={3} className="px-2 py-1.5 border-r border-slate-400 text-center">
                      NEW COMPANY
                    </th>
                    {canManageTargets && (
                      <th rowSpan={2} className="px-2 py-2 text-center w-14">
                        Edit
                      </th>
                    )}
                  </tr>
                  {/* Level 2 Sub-Headers */}
                  <tr className="bg-emerald-50 text-slate-800 font-bold border-b-2 border-slate-500">
                    {(['SALES', 'QUOTATION', 'VISIT', 'CALLING', 'NEW COMPANY'] as const).map((grp) => (
                      <React.Fragment key={grp}>
                        <th className="px-2 py-1.5 border-r border-slate-200 text-right">Target</th>
                        <th className="px-2 py-1.5 border-r border-slate-200 text-right">Actual</th>
                        <th className="px-2 py-1.5 border-r border-slate-400 text-right">%</th>
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {tabLoading ? (
                    <tr>
                      <td colSpan={canManageTargets ? 18 : 17} className="py-12 text-center text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Tabulasi Sales Target...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={canManageTargets ? 18 : 17} className="py-12 text-center text-slate-400">
                        Belum ada data Sales Person / Target untuk periode {month > 0 ? `${MONTHS[month - 1]} ` : ''}
                        {year}.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, idx) => (
                      <tr key={r.employeeId} className={idx % 2 === 1 ? 'bg-slate-50/70 hover:bg-emerald-50/40' : 'hover:bg-emerald-50/40'}>
                        <td className="px-2.5 py-2 border-r border-slate-200 text-center font-mono text-slate-600">
                          {r.no}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-300 font-semibold text-slate-900 whitespace-nowrap">
                          {r.salesPersonName}
                        </td>

                        {/* SALES */}
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono text-slate-600">
                          {fmtNum(r.sales.target)}
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono font-semibold text-slate-900">
                          {fmtNum(r.sales.actual)}
                        </td>
                        <td className={`px-2 py-2 border-r border-slate-300 text-right font-mono ${pctTone(r.sales.percent, r.sales.target)}`}>
                          {fmtPct(r.sales.percent, r.sales.target)}
                        </td>

                        {/* QUOTATION */}
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono text-slate-600">
                          {fmtNum(r.quotation.target)}
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono font-semibold text-slate-900">
                          {fmtNum(r.quotation.actual)}
                        </td>
                        <td className={`px-2 py-2 border-r border-slate-300 text-right font-mono ${pctTone(r.quotation.percent, r.quotation.target)}`}>
                          {fmtPct(r.quotation.percent, r.quotation.target)}
                        </td>

                        {/* VISIT */}
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono text-slate-600">
                          {fmtNum(r.visit.target)}
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono font-semibold text-slate-900">
                          {fmtNum(r.visit.actual)}
                        </td>
                        <td className={`px-2 py-2 border-r border-slate-300 text-right font-mono ${pctTone(r.visit.percent, r.visit.target)}`}>
                          {fmtPct(r.visit.percent, r.visit.target)}
                        </td>

                        {/* CALLING */}
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono text-slate-600">
                          {fmtNum(r.calling.target)}
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono font-semibold text-slate-900">
                          {fmtNum(r.calling.actual)}
                        </td>
                        <td className={`px-2 py-2 border-r border-slate-300 text-right font-mono ${pctTone(r.calling.percent, r.calling.target)}`}>
                          {fmtPct(r.calling.percent, r.calling.target)}
                        </td>

                        {/* NEW COMPANY */}
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono text-slate-600">
                          {fmtNum(r.newCompany.target)}
                        </td>
                        <td className="px-2 py-2 border-r border-slate-200 text-right font-mono font-semibold text-slate-900">
                          {fmtNum(r.newCompany.actual)}
                        </td>
                        <td className={`px-2 py-2 border-r border-slate-300 text-right font-mono ${pctTone(r.newCompany.percent, r.newCompany.target)}`}>
                          {fmtPct(r.newCompany.percent, r.newCompany.target)}
                        </td>

                        {canManageTargets && (
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => openSingleModal(r)}
                              title={`Edit Target ${r.salesPersonName}`}
                              className="p-1 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
                {totals && (
                  <tfoot>
                    <tr className="bg-slate-200/80 border-t-2 border-slate-500 font-black text-slate-900">
                      <td colSpan={2} className="px-3 py-2.5 border-r border-slate-400 text-center uppercase tracking-wider">
                        Jumlah
                      </td>
                      {/* SALES TOTAL */}
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.sales.target, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono text-emerald-800">
                        {fmtNum(totals.sales.actual, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-400 text-right font-mono">
                        {fmtPct(totals.sales.percent, totals.sales.target, false)}
                      </td>
                      {/* QUOTATION TOTAL */}
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.quotation.target, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.quotation.actual, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-400 text-right font-mono">
                        {fmtPct(totals.quotation.percent, totals.quotation.target, false)}
                      </td>
                      {/* VISIT TOTAL */}
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.visit.target, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.visit.actual, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-400 text-right font-mono">
                        {fmtPct(totals.visit.percent, totals.visit.target, false)}
                      </td>
                      {/* CALLING TOTAL */}
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.calling.target, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.calling.actual, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-400 text-right font-mono">
                        {fmtPct(totals.calling.percent, totals.calling.target, false)}
                      </td>
                      {/* NEW COMPANY TOTAL */}
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.newCompany.target, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-300 text-right font-mono">
                        {fmtNum(totals.newCompany.actual, false)}
                      </td>
                      <td className="px-2 py-2.5 border-r border-slate-400 text-right font-mono">
                        {fmtPct(totals.newCompany.percent, totals.newCompany.target, false)}
                      </td>
                      {canManageTargets && <td className="px-2 py-2.5" />}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: GRAFIK SALES TARGET */}
      {viewMode === 'chart' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(KPI_LABELS) as KpiMetricKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMetric(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    chartMetric === key
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {KPI_LABELS[key]}
                </button>
              ))}
            </div>

            <select
              value={chartEmployeeId}
              onChange={(e) => setChartEmployeeId(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-semibold"
            >
              <option value="ALL">Semua Sales Person</option>
              {(chartData?.bySalesPerson || []).map((sp) => (
                <option key={sp.employeeId} value={sp.employeeId}>
                  {sp.salesPersonName}
                </option>
              ))}
            </select>
          </div>

          {chartLoading ? (
            <div className="bg-white rounded-xl border border-slate-200 py-14 text-center text-slate-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Grafik Sales Target...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Target vs Actual per Sales Person */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Target vs Actual per Sales Person — {KPI_LABELS[chartMetric]} ({year})
                  </h4>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" /> Target
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Actual
                    </span>
                  </div>
                </div>
                {salesPersonChartData.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">Belum ada data untuk ditampilkan.</div>
                ) : (
                  (() => {
                    const maxVal = Math.max(
                      1,
                      ...salesPersonChartData.map((d) => Math.max(d.Target, d.Actual))
                    );
                    return (
                      <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                        {salesPersonChartData.map((d) => {
                          const targetW = Math.min(100, Math.round((d.Target / maxVal) * 100));
                          const actualW = Math.min(100, Math.round((d.Actual / maxVal) * 100));
                          return (
                            <div key={d.fullName} className="space-y-1">
                              <div className="flex items-center justify-between text-xs gap-2">
                                <span className="font-bold text-slate-800 truncate">{d.fullName}</span>
                                <span className="font-mono text-[11px] text-slate-600 shrink-0">
                                  Act: <strong className="text-emerald-700">{d.Actual.toLocaleString('id-ID')}</strong>
                                  {d.Target > 0 && (
                                    <>
                                      {' '}
                                      / Tgt: {d.Target.toLocaleString('id-ID')} ({d.percent}%)
                                    </>
                                  )}
                                </span>
                              </div>
                              <div className="space-y-1">
                                {d.Target > 0 && (
                                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-slate-400 rounded-full transition-all"
                                      style={{ width: `${targetW}%` }}
                                    />
                                  </div>
                                )}
                                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-600 rounded-full transition-all"
                                    style={{ width: `${actualW}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                )}
              </div>

              {/* Monthly Trend Jan - Des */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Tren Bulanan Jan – Des {year} — {KPI_LABELS[chartMetric]}
                  </h4>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" /> Target
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> Actual
                    </span>
                  </div>
                </div>
                {monthlyTrendChartData.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">Belum ada data tren bulanan.</div>
                ) : (
                  (() => {
                    const maxM = Math.max(
                      1,
                      ...monthlyTrendChartData.map((m) => Math.max(m.Target, m.Actual))
                    );
                    return (
                      <div className="h-[320px] flex items-end gap-1.5 pt-6 pb-2 px-1 border-b border-slate-200">
                        {monthlyTrendChartData.map((m) => {
                          const targetH = Math.max(m.Target > 0 ? 4 : 0, Math.round((m.Target / maxM) * 230));
                          const actualH = Math.max(m.Actual > 0 ? 4 : 0, Math.round((m.Actual / maxM) * 230));
                          return (
                            <div
                              key={m.monthLabel}
                              className="flex-1 flex flex-col items-center justify-end gap-1 group"
                              title={`${m.monthLabel}: Actual ${m.Actual.toLocaleString('id-ID')} / Target ${m.Target.toLocaleString('id-ID')}`}
                            >
                              <div className="w-full flex items-end justify-center gap-0.5 h-[235px]">
                                <div
                                  className="w-2.5 sm:w-3 bg-slate-300 rounded-t-xs transition-all"
                                  style={{ height: `${targetH}px` }}
                                />
                                <div
                                  className="w-2.5 sm:w-3 bg-blue-600 group-hover:bg-blue-700 rounded-t-xs transition-all"
                                  style={{ height: `${actualH}px` }}
                                />
                              </div>
                              <span className="text-[10px] font-bold text-slate-600">{m.monthLabel}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: PRODUCT KNOWLEDGE */}
      {viewMode === 'product_knowledge' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-slate-900">Materi Product Knowledge (E-Katalog 5.5)</h4>
              <p className="text-xs text-slate-500">
                Pintasan cepat dari menu Sales Activities ke seluruh dokumen Product Knowledge perusahaan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => appStore.setActiveSubFeature('sales', 'e_catalog')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Buka Marketing Digital Lengkap</span>
            </button>
          </div>

          {pkLoading ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Product Knowledge...
            </div>
          ) : pkItems.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              Belum ada dokumen berkategori Product Knowledge. Unggah melalui menu 5.5 Marketing Digital.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {pkItems.map((doc) => {
                const href = doc.externalUrl || resolveSalesFileUrl(doc.fileUrl) || '#';
                return (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-slate-200 p-3.5 flex flex-col justify-between gap-2 hover:border-sky-400 transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                          PRODUCT KNOWLEDGE
                        </span>
                        {doc.year && <span className="text-[11px] font-mono text-slate-500">{doc.year}</span>}
                      </div>
                      <div className="font-bold text-slate-900 text-sm mt-1.5">{doc.title}</div>
                      {doc.description && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">{doc.description}</p>
                      )}
                    </div>
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline pt-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Buka / Unduh Materi
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* HRD PaperFormModal: Bulk Set Sales Target (RM-SLS-602C) */}
      <PaperFormModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        toolbarTitle={`ATUR TARGET SALES MASSAL — TAHUN ${year} (RM-SLS-602C)`}
        maxWidthClass="max-w-[980px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            bulkMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader
            title="PENETAPAN TARGET SALES PERSON"
            subtitle={`MODUL 6.2 — TAHUN ${year} (${bulkPeriodMonth === 0 ? 'TARGET TAHUNAN' : `BULAN ${MONTHS[bulkPeriodMonth - 1].toUpperCase()}`})`}
          />

          <div className="border border-black text-xs p-2 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold">Periode Target yang Disimpan:</div>
            <div className="flex items-center gap-2">
              <select
                value={bulkPeriodMonth}
                onChange={(e) => setBulkPeriodMonth(Number(e.target.value))}
                className="px-2.5 py-1 border border-slate-400 bg-white font-bold"
              >
                <option value={0}>0 — Target Tahunan ({year})</option>
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {idx + 1} — Bulanan ({m} {year})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border border-black">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-black font-bold uppercase text-center">
                  <th className="p-2 border-r border-black text-left">Sales Person</th>
                  <th className="p-2 border-r border-black w-36">Sales Target (IDR)</th>
                  <th className="p-2 border-r border-black w-24">Quotation</th>
                  <th className="p-2 border-r border-black w-24">Visit</th>
                  <th className="p-2 border-r border-black w-24">Calling</th>
                  <th className="p-2 w-24">New Co</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {bulkDrafts.map((row, idx) => (
                  <tr key={row.employeeId}>
                    <td className="px-2 py-1.5 border-r border-black font-semibold text-slate-900">
                      {row.salesPersonName}
                      {row.employeeCode && (
                        <span className="ml-1.5 text-[10px] font-mono text-slate-500">({row.employeeCode})</span>
                      )}
                    </td>
                    <td className="p-1 border-r border-black">
                      <input
                        type="number"
                        min={0}
                        value={row.salesTarget}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setBulkDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, salesTarget: v } : x)));
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                      />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input
                        type="number"
                        min={0}
                        value={row.quotationTarget}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setBulkDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, quotationTarget: v } : x)));
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                      />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input
                        type="number"
                        min={0}
                        value={row.visitTarget}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setBulkDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, visitTarget: v } : x)));
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                      />
                    </td>
                    <td className="p-1 border-r border-black">
                      <input
                        type="number"
                        min={0}
                        value={row.callingTarget}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setBulkDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, callingTarget: v } : x)));
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        min={0}
                        value={row.newCompanyTarget}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setBulkDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, newCompanyTarget: v } : x)));
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-slate-300"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaperFormFooter formCode="RM-SLS-602C" />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={bulkMut.isPending}
              className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {bulkMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Semua Target</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* HRD PaperFormModal: Single Sales Person Target Edit */}
      <PaperFormModal
        open={Boolean(singleTargetRow)}
        onClose={() => setSingleTargetRow(null)}
        toolbarTitle={`EDIT TARGET SALES — ${singleTargetRow?.salesPersonName || ''} (RM-SLS-602C)`}
        maxWidthClass="max-w-[700px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            singleMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader
            title="TARGET KINERJA SALES PERSON"
            subtitle={`${singleTargetRow?.salesPersonName || ''} • ${month > 0 ? `${MONTHS[month - 1].toUpperCase()} ` : 'TAHUN '}${year}`}
          />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-5 border-r border-black px-2.5 py-2 font-bold bg-slate-50">Sales Target (IDR)</div>
              <div className="col-span-7 p-1">
                <input
                  type="number"
                  min={0}
                  value={singleDraft.salesTarget}
                  onChange={(e) => setSingleDraft({ ...singleDraft, salesTarget: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 font-mono text-right font-bold border border-slate-300"
                />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-5 border-r border-black px-2.5 py-2 font-bold bg-slate-50">Quotation Target</div>
              <div className="col-span-7 p-1">
                <input
                  type="number"
                  min={0}
                  value={singleDraft.quotationTarget}
                  onChange={(e) => setSingleDraft({ ...singleDraft, quotationTarget: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 font-mono text-right border border-slate-300"
                />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-5 border-r border-black px-2.5 py-2 font-bold bg-slate-50">Visit Target</div>
              <div className="col-span-7 p-1">
                <input
                  type="number"
                  min={0}
                  value={singleDraft.visitTarget}
                  onChange={(e) => setSingleDraft({ ...singleDraft, visitTarget: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 font-mono text-right border border-slate-300"
                />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-5 border-r border-black px-2.5 py-2 font-bold bg-slate-50">Calling Target</div>
              <div className="col-span-7 p-1">
                <input
                  type="number"
                  min={0}
                  value={singleDraft.callingTarget}
                  onChange={(e) => setSingleDraft({ ...singleDraft, callingTarget: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 font-mono text-right border border-slate-300"
                />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-5 border-r border-black px-2.5 py-2 font-bold bg-slate-50">New Company Target</div>
              <div className="col-span-7 p-1">
                <input
                  type="number"
                  min={0}
                  value={singleDraft.newCompanyTarget}
                  onChange={(e) => setSingleDraft({ ...singleDraft, newCompanyTarget: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 font-mono text-right border border-slate-300"
                />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-5 border-r border-black px-2.5 py-2 font-bold bg-slate-50">Catatan</div>
              <div className="col-span-7 p-1">
                <input
                  type="text"
                  value={singleDraft.notes}
                  onChange={(e) => setSingleDraft({ ...singleDraft, notes: e.target.value })}
                  className="w-full px-2 py-1 border border-slate-300"
                />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-602C" />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSingleTargetRow(null)}
              className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={singleMut.isPending}
              className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {singleMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Target</span>
            </button>
          </div>
        </form>
      </PaperFormModal>
    </div>
  );
};
