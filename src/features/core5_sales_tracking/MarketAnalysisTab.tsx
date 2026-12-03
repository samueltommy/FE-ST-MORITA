import React, { useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  Users,
  Package,
  MapPin,
  UserCheck,
  Loader2,
  PieChart,
  Download,
  Table2,
  FileSpreadsheet,
  ChevronDown,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getMarketAnalysisApi,
  getMarketPivotApi,
  exportMarketAnalysisApi,
  getMarketVisualizationsApi,
  listSalesDropdownCustomersApi,
  extractSalesErrorMessage,
  MarketDimension,
  MarketPeriodMode,
  MarketComparisonRow,
  MarketSource,
  MarketPivotDimension,
  MarketPivotGranularity,
  MarketPivotRow,
} from '../../services/salesService';
import { formatIDR } from '../../utils/invoiceCalculator';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DEFAULT_PIVOT_YEARS = Array.from({ length: 6 }, (_, i) => currentYear - 5 + i).join(',');

const DIMENSIONS: Array<{ id: MarketDimension; label: string; icon: any }> = [
  { id: 'by-sales-person', label: 'Per Sales Person', icon: UserCheck },
  { id: 'by-customer', label: 'Per Customer', icon: Users },
  { id: 'by-product', label: 'Per Produk', icon: Package },
  { id: 'by-zoning', label: 'Per Zonasi', icon: MapPin },
];

const PIVOT_PRESETS: Array<{
  source: MarketSource;
  dimension: MarketPivotDimension;
  label: string;
}> = [
  { source: 'INCOMING_ORDER', dimension: 'PRODUCT', label: 'Incoming Order Berdasarkan Product' },
  { source: 'INCOMING_ORDER', dimension: 'SALES_PERSON', label: 'Incoming Order Berdasarkan Sales Person' },
  { source: 'INCOMING_ORDER', dimension: 'CUSTOMER', label: 'Incoming Order Berdasarkan Customer' },
  { source: 'INCOMING_ORDER', dimension: 'ZONING', label: 'Incoming Order Berdasarkan Zonasi' },
  { source: 'SALES_INVOICE', dimension: 'PRODUCT', label: 'Sales Invoice Berdasarkan Product' },
  { source: 'SALES_INVOICE', dimension: 'SALES_PERSON', label: 'Sales Invoice Berdasarkan Sales Person' },
  { source: 'SALES_INVOICE', dimension: 'CUSTOMER', label: 'Sales Invoice Berdasarkan Customer' },
  { source: 'SALES_INVOICE', dimension: 'ZONING', label: 'Sales Invoice Berdasarkan Zonasi' },
];

export const MarketAnalysisTab: React.FC = () => {
  const [viewMode, setViewMode] = useState<'pivot' | 'comparison' | 'visualizations'>('pivot');
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  // Shared Data Source (INCOMING_ORDER | SALES_INVOICE)
  const [source, setSource] = useState<MarketSource>('INCOMING_ORDER');

  // Pivot state (sesuai Analisa Market.jpg)
  const [pivotDim, setPivotDim] = useState<MarketPivotDimension>('CUSTOMER');
  const [pivotGranularity, setPivotGranularity] = useState<MarketPivotGranularity>('YEAR');
  const [pivotYears, setPivotYears] = useState<string>(DEFAULT_PIVOT_YEARS);
  const [pivotYear, setPivotYear] = useState<number>(currentYear);
  const [pivotDateFrom, setPivotDateFrom] = useState<string>(`${currentYear}-${String(currentMonth).padStart(2, '0')}-01`);
  const [pivotDateTo, setPivotDateTo] = useState<string>(new Date().toISOString().split('T')[0]);
  const [reportMenuOpen, setReportMenuOpen] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<'xlsx' | 'csv' | null>(null);

  // Comparison state
  const [dimension, setDimension] = useState<MarketDimension>('by-sales-person');
  const [periodMode, setPeriodMode] = useState<MarketPeriodMode>('YEAR_YEAR');
  const [yearA, setYearA] = useState(currentYear - 1);
  const [yearB, setYearB] = useState(currentYear);
  const [monthA, setMonthA] = useState(Math.max(1, currentMonth - 1));
  const [monthB, setMonthB] = useState(currentMonth);
  const [startDateA, setStartDateA] = useState(`${currentYear}-01-01`);
  const [endDateA, setEndDateA] = useState(`${currentYear}-06-30`);
  const [startDateB, setStartDateB] = useState(`${currentYear}-07-01`);
  const [endDateB, setEndDateB] = useState(`${currentYear}-12-31`);

  // Visualizations filter state
  const [vizYear, setVizYear] = useState(currentYear);
  const [vizZoning, setVizZoning] = useState('');
  const [vizCategory, setVizCategory] = useState('');
  const [vizItemCode, setVizItemCode] = useState('');
  const [vizCustomerId, setVizCustomerId] = useState('ALL');

  const { data: pivotData, isLoading: pivotLoading } = useQuery({
    queryKey: [
      'salesMarketPivot',
      source,
      pivotDim,
      pivotGranularity,
      pivotYears,
      pivotYear,
      pivotDateFrom,
      pivotDateTo,
    ],
    queryFn: () =>
      getMarketPivotApi({
        source,
        dimension: pivotDim,
        granularity: pivotGranularity,
        years: pivotGranularity === 'YEAR' ? pivotYears : undefined,
        year: pivotGranularity === 'MONTH' ? pivotYear : undefined,
        dateFrom: pivotGranularity === 'DATE' ? pivotDateFrom : undefined,
        dateTo: pivotGranularity === 'DATE' ? pivotDateTo : undefined,
      }),
    enabled: viewMode === 'pivot',
  });

  const { data: compData, isLoading: compLoading } = useQuery({
    queryKey: [
      'salesMarketAnalysis',
      source,
      dimension,
      periodMode,
      yearA,
      yearB,
      monthA,
      monthB,
      startDateA,
      endDateA,
      startDateB,
      endDateB,
    ],
    queryFn: () =>
      getMarketAnalysisApi(dimension, {
        source,
        periodMode,
        yearA: periodMode !== 'DATE_DATE' ? yearA : undefined,
        yearB: periodMode !== 'DATE_DATE' ? yearB : undefined,
        monthA: periodMode === 'MONTH_MONTH' ? monthA : undefined,
        monthB: periodMode === 'MONTH_MONTH' ? monthB : undefined,
        startDateA: periodMode === 'DATE_DATE' ? startDateA : undefined,
        endDateA: periodMode === 'DATE_DATE' ? endDateA : undefined,
        startDateB: periodMode === 'DATE_DATE' ? startDateB : undefined,
        endDateB: periodMode === 'DATE_DATE' ? endDateB : undefined,
      }),
    enabled: viewMode === 'comparison',
  });

  const { data: vizData, isLoading: vizLoading } = useQuery({
    queryKey: ['salesMarketVisualizations', source, vizYear, vizZoning, vizCategory, vizItemCode, vizCustomerId],
    queryFn: () =>
      getMarketVisualizationsApi({
        source,
        year: vizYear,
        zoning: vizZoning || undefined,
        productCategory: vizCategory || undefined,
        itemCode: vizItemCode || undefined,
        customerId: vizCustomerId !== 'ALL' ? vizCustomerId : undefined,
      }),
    enabled: viewMode === 'visualizations',
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomers'],
    queryFn: listSalesDropdownCustomersApi,
  });

  const handleBackendExport = async (fmt: 'xlsx' | 'csv') => {
    setExportingFmt(fmt);
    try {
      await exportMarketAnalysisApi({
        source,
        dimension: pivotDim,
        granularity: pivotGranularity,
        years: pivotGranularity === 'YEAR' ? pivotYears : undefined,
        year: pivotGranularity === 'MONTH' ? pivotYear : undefined,
        dateFrom: pivotGranularity === 'DATE' ? pivotDateFrom : undefined,
        dateTo: pivotGranularity === 'DATE' ? pivotDateTo : undefined,
        format: fmt,
      });
      toast.success(`Berhasil mengunduh laporan Analisa Market (.${fmt})`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, `Gagal export .${fmt}`));
    } finally {
      setExportingFmt(null);
    }
  };

  const rows = compData?.rows || [];
  const maxRowVal = Math.max(1, ...rows.map((r) => Math.max(r.periodAAmount, r.periodBAmount)));
  const maxTrendVal = Math.max(1, ...(vizData?.salesTrend || []).map((t) => t.totalSales));

  const pivotCols = pivotData?.columns || [];
  const pivotRows = pivotData?.rows || [];

  const pivotExcelColumns: ExcelColumn<MarketPivotRow>[] = [
    {
      key: 'entityName',
      header: pivotDim,
      minWidth: 'min-w-[220px]',
      getValue: (r) => r.entityName,
    },
    ...pivotCols.map<ExcelColumn<MarketPivotRow>>((col) => ({
      key: `col_${col}`,
      header: col,
      align: 'right',
      mono: true,
      minWidth: 'min-w-[125px]',
      getValue: (r) => r.values[col] ?? 0,
      render: (r) => {
        const v = r.values[col] ?? 0;
        return v > 0 ? Math.round(v).toLocaleString('id-ID') : '';
      },
      footer: pivotData ? Math.round(pivotData.columnTotals[col] ?? 0).toLocaleString('id-ID') : '0',
    })),
    {
      key: 'rowTotal',
      header: 'TOTAL',
      align: 'right',
      mono: true,
      minWidth: 'min-w-[140px]',
      getValue: (r) => r.rowTotal,
      render: (r) => <span className="font-bold text-emerald-700">{Math.round(r.rowTotal).toLocaleString('id-ID')}</span>,
      footer: pivotData ? (
        <span className="text-emerald-800">{Math.round(pivotData.grandTotal).toLocaleString('id-ID')}</span>
      ) : (
        '0'
      ),
    },
  ];

  const compExcelColumns: ExcelColumn<MarketComparisonRow>[] = [
    { key: 'entityCode', header: 'Kode', mono: true, getValue: (r) => r.entityCode || '-' },
    { key: 'entityName', header: `Nama (${dimension.replace('by-', '').toUpperCase()})`, minWidth: 'min-w-[200px]', getValue: (r) => r.entityName },
    {
      key: 'periodAAmount',
      header: `${compData?.periodALabel || 'Periode A'} (IDR)`,
      align: 'right',
      mono: true,
      getValue: (r) => r.periodAAmount,
      render: (r) => formatIDR(r.periodAAmount),
      footer: compData ? formatIDR(compData.totalPeriodAAmount) : undefined,
    },
    { key: 'periodACount', header: 'Trx A', align: 'center', mono: true, getValue: (r) => r.periodACount },
    { key: 'periodAQty', header: 'Qty A', align: 'right', mono: true, getValue: (r) => r.periodAQty },
    {
      key: 'periodBAmount',
      header: `${compData?.periodBLabel || 'Periode B'} (IDR)`,
      align: 'right',
      mono: true,
      getValue: (r) => r.periodBAmount,
      render: (r) => <span className="font-bold text-blue-700">{formatIDR(r.periodBAmount)}</span>,
      footer: compData ? <span className="text-blue-700">{formatIDR(compData.totalPeriodBAmount)}</span> : undefined,
    },
    { key: 'periodBCount', header: 'Trx B', align: 'center', mono: true, getValue: (r) => r.periodBCount },
    { key: 'periodBQty', header: 'Qty B', align: 'right', mono: true, getValue: (r) => r.periodBQty },
    {
      key: 'deltaAmount',
      header: 'Delta (IDR)',
      align: 'right',
      mono: true,
      getValue: (r) => r.deltaAmount,
      render: (r) => (
        <span className={`font-bold ${r.deltaAmount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
          {r.deltaAmount >= 0 ? '+' : ''}{formatIDR(r.deltaAmount)}
        </span>
      ),
      footer: compData ? (
        <span className={compData.totalDeltaAmount >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
          {compData.totalDeltaAmount >= 0 ? '+' : ''}{formatIDR(compData.totalDeltaAmount)}
        </span>
      ) : undefined,
    },
    {
      key: 'growthPercent',
      header: 'Growth (%)',
      align: 'right',
      mono: true,
      getValue: (r) => r.growthPercent ?? 0,
      render: (r) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${(r.growthPercent ?? 0) >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
          {(r.growthPercent ?? 0) >= 0 ? '+' : ''}{r.growthPercent ?? 0}%
        </span>
      ),
      footer: compData ? `${compData.totalGrowthPercent ?? 0}%` : undefined,
    },
  ];

  const activePresetLabel =
    PIVOT_PRESETS.find((p) => p.source === source && p.dimension === pivotDim)?.label ||
    `${source === 'INCOMING_ORDER' ? 'Incoming Order' : 'Sales Invoice'} Berdasarkan ${pivotDim}`;

  return (
    <div className="space-y-4">
      {/* Main Sub-view Switcher & Data Source Selector */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setViewMode('pivot')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'pivot' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Table2 className="w-4 h-4" />
            <span>Tabel Pivot Multi-Periode</span>
          </button>
          <button
            onClick={() => setViewMode('comparison')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'comparison' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Perbandingan (Y/M/D)</span>
          </button>
          <button
            onClick={() => setViewMode('visualizations')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'visualizations' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <PieChart className="w-4 h-4" />
            <span>Visualisasi &amp; Sebaran</span>
          </button>
        </div>

        {/* Shared Data Source Pill (INCOMING_ORDER vs SALES_INVOICE) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setSource('INCOMING_ORDER')}
              className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                source === 'INCOMING_ORDER' ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Incoming Order
            </button>
            <button
              type="button"
              onClick={() => setSource('SALES_INVOICE')}
              className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                source === 'SALES_INVOICE' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sales Invoice
            </button>
          </div>

          {viewMode === 'comparison' && (
            <ExcelViewToggle
              value={tableStyle}
              onChange={setTableStyle}
              onExport={() => exportExcelCsv(`market-analysis-${source.toLowerCase()}-${dimension}`, compExcelColumns, rows)}
              exportDisabled={rows.length === 0}
            />
          )}
        </div>
      </div>

      {/* VIEW 1: PIVOT MULTI-PERIODE (sesuai Analisa Market.jpg) */}
      {viewMode === 'pivot' && (
        <div className="space-y-3">
          {/* Header Banner & Report Switcher Dropdown matching Analisa Market.jpg */}
          <div className="bg-white rounded-xl border border-slate-300 overflow-visible shadow-2xs">
            <div className="px-4 py-2.5 bg-emerald-100/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 rounded-t-xl">
              <div className="text-sm font-black text-emerald-950">
                Sales Report : {activePresetLabel}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setReportMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-400 text-emerald-900 text-xs font-bold hover:bg-emerald-50 cursor-pointer"
                >
                  <span>Ganti Sumber / Dimensi Laporan</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {reportMenuOpen && (
                  <div className="absolute right-0 mt-1 w-80 bg-emerald-50 border border-emerald-300 rounded-xl shadow-xl py-1.5 z-30">
                    <div className="px-3 py-1 text-[10px] font-black uppercase text-emerald-800">Incoming Order</div>
                    {PIVOT_PRESETS.filter((p) => p.source === 'INCOMING_ORDER').map((p) => (
                      <button
                        key={`${p.source}-${p.dimension}`}
                        type="button"
                        onClick={() => {
                          setSource(p.source);
                          setPivotDim(p.dimension);
                          setReportMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-100 cursor-pointer ${
                          source === p.source && pivotDim === p.dimension ? 'font-black text-emerald-950 bg-emerald-100/80' : 'text-slate-800'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <div className="my-1 border-t border-emerald-300" />
                    <div className="px-3 py-1 text-[10px] font-black uppercase text-emerald-800">Sales Invoice</div>
                    {PIVOT_PRESETS.filter((p) => p.source === 'SALES_INVOICE').map((p) => (
                      <button
                        key={`${p.source}-${p.dimension}`}
                        type="button"
                        onClick={() => {
                          setSource(p.source);
                          setPivotDim(p.dimension);
                          setReportMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-100 cursor-pointer ${
                          source === p.source && pivotDim === p.dimension ? 'font-black text-emerald-950 bg-emerald-100/80' : 'text-slate-800'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Granularity & Export Controls */}
            <div className="p-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {(['YEAR', 'MONTH', 'DATE'] as MarketPivotGranularity[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setPivotGranularity(g)}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                      pivotGranularity === g
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {g === 'YEAR' ? 'Tahunan (Year)' : g === 'MONTH' ? 'Bulanan (Jan–Des)' : 'Harian (Date)'}
                  </button>
                ))}

                {pivotGranularity === 'YEAR' && (
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Tahun:</span>
                    <input
                      type="text"
                      value={pivotYears}
                      onChange={(e) => setPivotYears(e.target.value)}
                      placeholder="2021,2022,2023,2024,2025,2026"
                      className="w-56 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                )}
                {pivotGranularity === 'MONTH' && (
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Tahun:</span>
                    <input
                      type="number"
                      min={2020}
                      max={2100}
                      value={pivotYear}
                      onChange={(e) => setPivotYear(Number(e.target.value) || currentYear)}
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono font-bold"
                    />
                  </div>
                )}
                {pivotGranularity === 'DATE' && (
                  <div className="flex items-center gap-1.5">
                    <input type="date" value={pivotDateFrom} onChange={(e) => setPivotDateFrom(e.target.value)} className="px-2 py-1 rounded-lg border border-slate-300 font-mono" />
                    <span>s/d</span>
                    <input type="date" value={pivotDateTo} onChange={(e) => setPivotDateTo(e.target.value)} className="px-2 py-1 rounded-lg border border-slate-300 font-mono" />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ExcelViewToggle value={tableStyle} onChange={setTableStyle} />
                <button
                  type="button"
                  disabled={exportingFmt !== null || pivotRows.length === 0}
                  onClick={() => handleBackendExport('xlsx')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  {exportingFmt === 'xlsx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
                  <span>EXCEL (.xlsx)</span>
                </button>
                <button
                  type="button"
                  disabled={exportingFmt !== null || pivotRows.length === 0}
                  onClick={() => handleBackendExport('csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold cursor-pointer disabled:opacity-40"
                >
                  {exportingFmt === 'csv' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {/* Pivot Table: Excel Spreadsheet Mode vs Classic Ringkas Pivot Mode */}
            {tableStyle === 'excel' ? (
              <div className="p-3">
                <ExcelSpreadsheetTable
                  title={`Pivot Excel — ${activePresetLabel}`}
                  subtitle="Angka dalam Rupiah (IDR) • Gunakan tombol EXCEL (.xlsx) di atas untuk file Excel asli"
                  columns={pivotExcelColumns}
                  rows={pivotRows}
                  rowKey={(r, idx) => r.entityId || `${r.entityName}-${idx}`}
                  isLoading={pivotLoading}
                  emptyText="Belum ada data transaksi pada periode & sumber yang dipilih."
                  footerLabel="GRAND TOTAL"
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse whitespace-nowrap">
                  <thead>
                    <tr className="bg-emerald-50 border-b border-slate-400 font-extrabold text-slate-800">
                      <th className="px-2.5 py-2 border-r border-slate-200 text-center w-10">No</th>
                      <th className="px-3 py-2 border-r border-slate-200 text-left min-w-[220px] uppercase">
                        {pivotDim.replace('_', ' ')}
                      </th>
                      {pivotCols.map((col) => (
                        <th key={col} className="px-3 py-2 border-r border-slate-200 text-right min-w-[115px]">
                          {pivotGranularity === 'YEAR' && /^\d{4}$/.test(col) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPivotYear(Number(col));
                                setPivotGranularity('MONTH');
                              }}
                              className="text-blue-700 underline hover:text-blue-900 font-extrabold cursor-pointer"
                              title={`Klik untuk drill-down bulanan tahun ${col}`}
                            >
                              {col}
                            </button>
                          ) : (
                            <span>{col}</span>
                          )}
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right min-w-[130px] bg-emerald-100/70">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pivotLoading ? (
                      <tr>
                        <td colSpan={pivotCols.length + 3} className="py-10 text-center text-slate-400">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat tabel pivot...
                        </td>
                      </tr>
                    ) : pivotRows.length === 0 ? (
                      <tr>
                        <td colSpan={pivotCols.length + 3} className="py-10 text-center text-slate-400">
                          Belum ada data transaksi pada sumber &amp; periode yang dipilih.
                        </td>
                      </tr>
                    ) : (
                      pivotRows.map((row, idx) => (
                        <tr key={row.entityId || idx} className={idx % 2 === 1 ? 'bg-slate-50/60 hover:bg-emerald-50/40' : 'bg-white hover:bg-emerald-50/40'}>
                          <td className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-slate-500">
                            {row.no}
                          </td>
                          <td className="px-3 py-1.5 border-r border-slate-200 font-medium text-slate-900">
                            {row.entityName}
                            {row.entityCode && (
                              <span className="ml-1.5 text-[10px] font-mono text-slate-400">({row.entityCode})</span>
                            )}
                          </td>
                          {pivotCols.map((col) => {
                            const v = row.values[col] ?? 0;
                            return (
                              <td key={col} className="px-3 py-1.5 border-r border-slate-200 text-right font-mono text-slate-800">
                                {v > 0 ? Math.round(v).toLocaleString('id-ID') : ''}
                              </td>
                            );
                          })}
                          <td className="px-3 py-1.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/40">
                            {Math.round(row.rowTotal).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {pivotData && pivotRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-500 font-black text-slate-900">
                        <td colSpan={2} className="px-3 py-2 border-r border-slate-300 text-right uppercase">
                          Grand Total ({pivotRows.length} baris)
                        </td>
                        {pivotCols.map((col) => (
                          <td key={col} className="px-3 py-2 border-r border-slate-300 text-right font-mono">
                            {Math.round(pivotData.columnTotals[col] ?? 0).toLocaleString('id-ID')}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right font-mono text-emerald-800 bg-emerald-100/70">
                          {Math.round(pivotData.grandTotal).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: COMPARISON ANALYSIS */}
      {viewMode === 'comparison' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {DIMENSIONS.map((d) => {
                  const Icon = d.icon;
                  return (
                    <button
                      key={d.id}
                      onClick={() => setDimension(d.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                        dimension === d.id ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{d.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                {(['YEAR_YEAR', 'MONTH_MONTH', 'DATE_DATE'] as MarketPeriodMode[]).map((pm) => (
                  <button
                    key={pm}
                    onClick={() => setPeriodMode(pm)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      periodMode === pm ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-slate-50 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {pm === 'YEAR_YEAR' ? 'Year vs Year' : pm === 'MONTH_MONTH' ? 'Month vs Month' : 'Date vs Date'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
              {periodMode === 'YEAR_YEAR' && (
                <>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-600">Tahun A:</span>
                    <input type="number" min={2020} max={2100} value={yearA} onChange={(e) => setYearA(Number(e.target.value) || currentYear - 1)} className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono font-bold" />
                  </div>
                  <span className="text-slate-400 font-bold">vs</span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-600">Tahun B:</span>
                    <input type="number" min={2020} max={2100} value={yearB} onChange={(e) => setYearB(Number(e.target.value) || currentYear)} className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono font-bold" />
                  </div>
                </>
              )}
              {periodMode === 'MONTH_MONTH' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Periode A:</span>
                    <select value={monthA} onChange={(e) => setMonthA(Number(e.target.value))} className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
                      {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                    </select>
                    <input type="number" value={yearA} onChange={(e) => setYearA(Number(e.target.value) || currentYear)} className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 font-mono" />
                  </div>
                  <span className="text-slate-400 font-bold">vs</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Periode B:</span>
                    <select value={monthB} onChange={(e) => setMonthB(Number(e.target.value))} className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white">
                      {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                    </select>
                    <input type="number" value={yearB} onChange={(e) => setYearB(Number(e.target.value) || currentYear)} className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 font-mono" />
                  </div>
                </>
              )}
              {periodMode === 'DATE_DATE' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Rentang A:</span>
                    <input type="date" value={startDateA} onChange={(e) => setStartDateA(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-300" />
                    <span>s/d</span>
                    <input type="date" value={endDateA} onChange={(e) => setEndDateA(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-300" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Rentang B:</span>
                    <input type="date" value={startDateB} onChange={(e) => setStartDateB(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-300" />
                    <span>s/d</span>
                    <input type="date" value={endDateB} onChange={(e) => setEndDateB(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-300" />
                  </div>
                </>
              )}
            </div>
          </div>

          {compData && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="text-xs font-bold text-slate-500 uppercase">Total {compData.periodALabel}</div>
                <div className="text-base font-black font-mono text-slate-900 mt-1">{formatIDR(compData.totalPeriodAAmount)}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="text-xs font-bold text-slate-500 uppercase">Total {compData.periodBLabel}</div>
                <div className="text-base font-black font-mono text-blue-700 mt-1">{formatIDR(compData.totalPeriodBAmount)}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="text-xs font-bold text-slate-500 uppercase">Selisih (Delta)</div>
                <div className={`text-base font-black font-mono mt-1 ${compData.totalDeltaAmount >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {compData.totalDeltaAmount >= 0 ? '+' : ''}{formatIDR(compData.totalDeltaAmount)}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="text-xs font-bold text-slate-500 uppercase">Pertumbuhan (Growth)</div>
                <div className={`text-base font-black font-mono mt-1 flex items-center gap-1 ${(compData.totalGrowthPercent ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {(compData.totalGrowthPercent ?? 0) >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                  <span>{compData.totalGrowthPercent ?? 0}%</span>
                </div>
              </div>
            </div>
          )}

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title={`Analisa Market (${source} • ${dimension.replace('by-', '').toUpperCase()}) — Tabel Excel`}
              columns={compExcelColumns}
              rows={rows}
              rowKey={(r, idx) => r.entityId || String(idx)}
              isLoading={compLoading}
              emptyText="Belum ada data transaksi penjualan pada periode yang dipilih."
              footerLabel="TOTAL"
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Entitas ({dimension.replace('by-', '').toUpperCase()})</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">{compData?.periodALabel || 'Periode A'}</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">{compData?.periodBLabel || 'Periode B'}</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 w-48">Visual Perbandingan</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Delta</th>
                      <th className="px-3.5 py-2.5 text-right">Growth %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {compLoading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Menghitung analisa market...</td></tr>
                    ) : rows.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada data transaksi penjualan pada periode yang dipilih.</td></tr>
                    ) : (
                      rows.map((r, idx) => (
                        <tr key={r.entityId || idx} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{r.entityName}</div>
                            <div className="text-xs text-slate-500 font-mono">
                              {r.entityCode || ''} {r.extra?.zoning ? `• ${r.extra.zoning}` : ''} {r.extra?.category ? `• ${r.extra.category}` : ''}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                            <div>{formatIDR(r.periodAAmount)}</div>
                            <div className="text-xs text-slate-400">{r.periodACount} trx</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                            <div className="font-bold text-blue-700">{formatIDR(r.periodBAmount)}</div>
                            <div className="text-xs text-slate-400">{r.periodBCount} trx</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="space-y-1">
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full bg-slate-400 rounded-full" style={{ width: `${Math.min(100, (r.periodAAmount / maxRowVal) * 100)}%` }} />
                              </div>
                              <div className="h-2 bg-blue-50 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.min(100, (r.periodBAmount / maxRowVal) * 100)}%` }} />
                              </div>
                            </div>
                          </td>
                          <td className={`px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold whitespace-nowrap ${r.deltaAmount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {r.deltaAmount >= 0 ? '+' : ''}{formatIDR(r.deltaAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold ${(r.growthPercent ?? 0) >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                              {(r.growthPercent ?? 0) >= 0 ? '+' : ''}{r.growthPercent ?? 0}%
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: VISUALIZATIONS */}
      {viewMode === 'visualizations' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Tahun</label>
              <input type="number" value={vizYear} onChange={(e) => setVizYear(Number(e.target.value) || currentYear)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono font-bold" />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Filter Zonasi</label>
              <input type="text" value={vizZoning} onChange={(e) => setVizZoning(e.target.value)} placeholder="cth: JABODETABEK" className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Kategori Produk</label>
              <input type="text" value={vizCategory} onChange={(e) => setVizCategory(e.target.value)} placeholder="cth: Slit Tape" className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Nomor Produk (Item Code)</label>
              <input type="text" value={vizItemCode} onChange={(e) => setVizItemCode(e.target.value)} placeholder="cth: SM-MSK" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Customer</label>
              <select value={vizCustomerId} onChange={(e) => setVizCustomerId(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Customer</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {vizLoading ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat visualisasi data market...
            </div>
          ) : vizData ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">
                    Total {source === 'INCOMING_ORDER' ? 'Incoming Order' : 'Sales Invoice'} ({vizYear})
                  </div>
                  <div className="text-base font-black font-mono text-emerald-700 mt-1">{formatIDR(vizData.kpis.totalSales)}</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">Total Dokumen</div>
                  <div className="text-base font-black font-mono text-slate-900 mt-1">{vizData.kpis.totalInvoices}</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">Total Customer Tercover</div>
                  <div className="text-base font-black font-mono text-blue-700 mt-1">{vizData.kpis.totalCustomers}</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">Zonasi Aktif</div>
                  <div className="text-base font-black font-mono text-amber-700 mt-1">{vizData.kpis.activeZones} Zona</div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-300 p-5 space-y-3">
                <h3 className="text-xs font-black text-slate-800 uppercase">
                  Tren Penjualan Bulanan ({source === 'INCOMING_ORDER' ? 'Incoming Order' : 'Sales Invoice'} • {vizYear})
                </h3>
                <div className="grid grid-cols-12 gap-2 items-end h-44 pt-4">
                  {vizData.salesTrend.map((m) => {
                    const pct = Math.max(4, Math.round((m.totalSales / maxTrendVal) * 100));
                    return (
                      <div key={m.period} className="flex flex-col items-center gap-1 h-full justify-end group">
                        <div className="text-[10px] font-mono font-bold text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity truncate max-w-full">
                          {m.totalSales > 0 ? `${Math.round(m.totalSales / 1_000_000)}Jt` : '0'}
                        </div>
                        <div
                          title={`${m.period}: ${formatIDR(m.totalSales)} (${m.invoiceCount} dok)`}
                          className="w-full max-w-[36px] rounded-t-lg bg-gradient-to-t from-emerald-600 to-emerald-400"
                          style={{ height: `${m.totalSales > 0 ? pct : 3}%` }}
                        />
                        <div className="text-[10px] font-bold text-slate-500">{MONTHS[(m.month || 1) - 1] || m.period}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 text-xs font-black text-slate-800 uppercase flex items-center justify-between">
                    <span>Sebaran Pelanggan &amp; Penjualan per Zonasi</span>
                    <button
                      type="button"
                      onClick={() =>
                        exportExcelCsv(
                          `market-sebaran-zonasi-${vizYear}`,
                          [
                            { key: 'zoning', header: 'Zonasi', getValue: (z) => z.zoning },
                            { key: 'customerCount', header: 'Total Customer', getValue: (z) => z.customerCount },
                            { key: 'newCustomers', header: 'Customer Baru', getValue: (z) => z.newCustomers },
                            { key: 'oldCustomers', header: 'Customer Lama', getValue: (z) => z.oldCustomers },
                            { key: 'totalSales', header: 'Total Penjualan (IDR)', getValue: (z) => z.totalSales },
                          ],
                          vizData.byZoning
                        )
                      }
                      className="text-emerald-700 hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" /> CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 text-left border-r border-slate-200">Zonasi</th>
                          <th className="p-2.5 text-right border-r border-slate-200">Customer (New/Old)</th>
                          <th className="p-2.5 text-right">Total Penjualan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {vizData.byZoning.length === 0 ? (
                          <tr><td colSpan={3} className="p-6 text-center text-slate-400">Belum ada data zonasi.</td></tr>
                        ) : (
                          vizData.byZoning.map((z) => (
                            <tr key={z.zoning}>
                              <td className="p-2.5 font-bold text-slate-800 border-r border-slate-200">{z.zoning}</td>
                              <td className="p-2.5 text-right font-mono border-r border-slate-200">{z.customerCount} ({z.newCustomers}N / {z.oldCustomers}O)</td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{formatIDR(z.totalSales)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 text-xs font-black text-slate-800 uppercase">
                    Breakdown Kategori &amp; Nomor Produk
                  </div>
                  <div className="overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 text-left border-r border-slate-200">Kode &amp; Produk</th>
                          <th className="p-2.5 text-right border-r border-slate-200">Qty</th>
                          <th className="p-2.5 text-right">Total Penjualan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {vizData.byProductNumber.length === 0 ? (
                          <tr><td colSpan={3} className="p-6 text-center text-slate-400">Belum ada data produk di periode ini.</td></tr>
                        ) : (
                          vizData.byProductNumber.slice(0, 15).map((p) => (
                            <tr key={p.itemCode}>
                              <td className="p-2.5 border-r border-slate-200">
                                <div className="font-mono font-bold text-blue-700">{p.itemCode}</div>
                                <div className="text-[11px] text-slate-600">{p.itemName} ({p.category})</div>
                              </td>
                              <td className="p-2.5 text-right font-mono border-r border-slate-200">{p.totalQty} {p.unit}</td>
                              <td className="p-2.5 text-right font-mono font-bold">{formatIDR(p.totalSales)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
};
