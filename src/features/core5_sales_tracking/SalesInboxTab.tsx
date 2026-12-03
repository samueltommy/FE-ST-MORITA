import React, { useState } from 'react';
import {
  Mail,
  BellRing,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  Megaphone,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  getSalesInboxApi,
  resolveSalesFileUrl,
  SalesInboxActionItem,
} from '../../services/salesService';
import { appStore } from '../../store/useAppStore';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

function resolveTargetFeature(item: SalesInboxActionItem): string {
  const t = item.type.toUpperCase();
  if (t.includes('QUOTATION')) return 'quotations';
  if (t.includes('INCOMING_ORDER')) return 'incoming_orders';
  if (t.includes('PDS')) return 'pds_requests';
  if (t.includes('SAMPLE')) return 'sample_requests';
  if (t.includes('ENTERTAIN')) return 'entertainments';
  if (t.includes('FORECAST')) return 'forecasts';
  if (t.includes('COMPLAINT')) return 'complaints';
  return 'quotations';
}

function badgeTone(type: string) {
  const t = type.toUpperCase();
  if (t.includes('QUOTATION')) return 'bg-amber-100 text-amber-800';
  if (t.includes('INCOMING_ORDER')) return 'bg-emerald-100 text-emerald-800';
  if (t.includes('PDS')) return 'bg-cyan-100 text-cyan-800';
  if (t.includes('SAMPLE')) return 'bg-indigo-100 text-indigo-800';
  if (t.includes('ENTERTAIN')) return 'bg-rose-100 text-rose-800';
  if (t.includes('FORECAST')) return 'bg-teal-100 text-teal-800';
  if (t.includes('COMPLAINT')) return 'bg-orange-100 text-orange-800';
  return 'bg-slate-100 text-slate-700';
}

export const SalesInboxTab: React.FC = () => {
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const { data: inbox, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['salesInbox'],
    queryFn: getSalesInboxApi,
  });

  const actionItems = inbox?.actionItems || [];
  const filteredItems =
    typeFilter === 'ALL'
      ? actionItems
      : actionItems.filter((it) => it.type.toUpperCase().includes(typeFilter));
  const notices = inbox?.commercialNotices || [];
  const counts = inbox?.counts;

  const excelColumns: ExcelColumn<SalesInboxActionItem>[] = [
    {
      key: 'referenceNumber',
      header: 'No. Dokumen',
      mono: true,
      minWidth: 'min-w-[155px]',
      getValue: (r) => r.referenceNumber,
    },
    {
      key: 'module',
      header: 'Modul',
      align: 'center',
      mono: true,
      getValue: (r) => r.module,
    },
    {
      key: 'type',
      header: 'Jenis Antrean',
      minWidth: 'min-w-[190px]',
      getValue: (r) => r.type,
      render: (r) => (
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeTone(r.type)}`}>
          {r.type}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Judul / Tindakan',
      minWidth: 'min-w-[260px]',
      getValue: (r) => r.title,
    },
    {
      key: 'subtitle',
      header: 'Customer / Nominal',
      minWidth: 'min-w-[180px]',
      getValue: (r) => r.subtitle,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (r) => r.status,
      render: (r) => (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
          {r.status}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Tanggal Masuk',
      mono: true,
      minWidth: 'min-w-[120px]',
      getValue: (r) => (r.createdAt ? String(r.createdAt).slice(0, 10) : '-'),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            appStore.setActiveSubFeature('sales', resolveTargetFeature(r));
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
        >
          <span>Tindak Lanjut</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* KPI Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: 'Quo. Mgr (5.1.2)', val: counts?.quotationPendingManager ?? 0, filter: 'QUOTATION_MANAGER', tone: 'text-amber-700 bg-amber-50 border-amber-200' },
          { label: 'Quo. CC (5.1.3)', val: counts?.quotationPendingCostControl ?? 0, filter: 'QUOTATION_COST', tone: 'text-orange-700 bg-orange-50 border-orange-200' },
          { label: 'IO Pending (5.2.3)', val: counts?.incomingOrderPending ?? 0, filter: 'INCOMING_ORDER', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
          { label: 'Sample / PDS (6.2)', val: counts?.samplePdsPending ?? 0, filter: 'APPROVAL', tone: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
          { label: 'Entertain (6.4)', val: counts?.entertainPending ?? 0, filter: 'ENTERTAIN', tone: 'text-rose-700 bg-rose-50 border-rose-200' },
          { label: 'Forecast (6.5.2)', val: counts?.forecastPending ?? 0, filter: 'FORECAST', tone: 'text-teal-700 bg-teal-50 border-teal-200' },
          { label: 'E-Complaint (6.6)', val: counts?.complaintsOpen ?? 0, filter: 'COMPLAINT', tone: 'text-red-700 bg-red-50 border-red-200' },
          { label: 'Notice Komersial', val: counts?.commercialNotices ?? 0, filter: 'ALL', tone: 'text-sky-700 bg-sky-50 border-sky-200' },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setTypeFilter((prev) => (prev === card.filter ? 'ALL' : card.filter))}
            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${card.tone} ${
              typeFilter === card.filter && card.filter !== 'ALL' ? 'ring-2 ring-blue-500' : 'hover:opacity-90'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wide opacity-80 truncate">{card.label}</div>
            <div className="text-xl font-black font-mono mt-0.5">{card.val}</div>
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-slate-800 mr-1">
            <Mail className="w-4 h-4 text-emerald-600" />
            <span>Kotak Surat &amp; Antrean Approval ({filteredItems.length})</span>
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white font-semibold"
          >
            <option value="ALL">Semua Antrean</option>
            <option value="QUOTATION">Quotation (5.1)</option>
            <option value="INCOMING_ORDER">Incoming Order (5.2)</option>
            <option value="SAMPLE">Permintaan Sample (6.2)</option>
            <option value="PDS">Permintaan PDS (6.2)</option>
            <option value="ENTERTAIN">Entertain Sales (6.4)</option>
            <option value="FORECAST">Forecasting (6.5)</option>
            <option value="COMPLAINT">E-Complaint (6.6)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() =>
              exportExcelCsv(
                'sales-inbox-antrean',
                excelColumns.filter((c) => c.key !== 'actions'),
                filteredItems
              )
            }
            exportDisabled={filteredItems.length === 0}
          />
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Action Queue */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Tabel Excel Kotak Surat & Antrean Approval Sales"
          columns={excelColumns}
          rows={filteredItems}
          rowKey={(r) => `${r.type}-${r.id}`}
          isLoading={isLoading}
          emptyText="Tidak ada antrean tindakan atau approval yang tertunda."
          onRowClick={(r) => appStore.setActiveSubFeature('sales', resolveTargetFeature(r))}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-300">
                <tr>
                  <th className="p-3 border-r border-slate-200">Modul &amp; No. Dokumen</th>
                  <th className="p-3 border-r border-slate-200">Judul / Tindakan</th>
                  <th className="p-3 border-r border-slate-200">Customer / Keterangan</th>
                  <th className="p-3 border-r border-slate-200">Status</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Memuat Kotak Surat Sales...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-6 h-6 mx-auto mb-1 text-emerald-500" />
                      Semua antrean approval &amp; tindakan sudah selesai.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <tr key={`${item.type}-${item.id}`} className="hover:bg-slate-50/70">
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-blue-700">{item.referenceNumber}</div>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeTone(item.type)}`}>
                          Modul {item.module}
                        </span>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <BellRing className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{item.title}</span>
                        </div>
                        {item.createdAt && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Masuk: {String(item.createdAt).slice(0, 10)}
                          </div>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200 font-semibold text-slate-700">
                        {item.subtitle}
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          {item.status}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => appStore.setActiveSubFeature('sales', resolveTargetFeature(item))}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <span>Buka Modul</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Commercial Notices */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Megaphone className="w-4 h-4 text-rose-600" />
            <span>Pengumuman Komersial Terbaru (Surat Kenaikan Harga / Info Keterlambatan Stok)</span>
          </h3>
          <button
            type="button"
            onClick={() => appStore.setActiveSubFeature('sales', 'e_catalog')}
            className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
          >
            Lihat Semua di Marketing Digital →
          </button>
        </div>
        {notices.length === 0 ? (
          <div className="text-xs text-slate-400 italic py-2">Belum ada surat pengumuman komersial terbaru.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {notices.map((n) => {
              const url = resolveSalesFileUrl(n.fileUrl) || n.externalUrl;
              return (
                <div
                  key={n.id}
                  className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-rose-700">
                      {n.category} • {n.effectiveDate || n.year || '-'}
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate">{n.title}</div>
                    {n.description && (
                      <div className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{n.description}</div>
                    )}
                  </div>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-700 text-[11px] font-bold hover:bg-rose-100"
                    >
                      <ExternalLink className="w-3 h-3" /> Buka
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
