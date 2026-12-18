import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Printer,
  RefreshCw,
  Loader2,
  Inbox,
  Filter,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getFinanceApprovalsInboxApi,
  executeFinanceInboxActionApi,
  printFinanceHtmlReport,
  extractFinanceErrorMessage,
  FinanceApprovalCategory,
  FinanceApprovalInboxItem,
} from '../../services/financeService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ActionModal } from '../../components/shared/ActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import { ArSummaryStrip } from './ArSummaryStrip';

const CATEGORY_META: Record<
  FinanceApprovalCategory,
  { label: string; chipClass: string; badgeClass: string }
> = {
  ALL: {
    label: 'Semua Antrean',
    chipClass: 'bg-slate-800 text-white border-slate-800',
    badgeClass: 'bg-slate-100 text-slate-700',
  },
  QUOTATION_COST_CONTROL: {
    label: 'Quotation Cost Control',
    chipClass: 'bg-indigo-600 text-white border-indigo-600',
    badgeClass: 'bg-indigo-100 text-indigo-800',
  },
  INCOMING_ORDER_COST_CONTROL: {
    label: 'Incoming Order Cost Control',
    chipClass: 'bg-blue-600 text-white border-blue-600',
    badgeClass: 'bg-blue-100 text-blue-800',
  },
  ENTERTAIN_SALES: {
    label: 'Entertain Sales',
    chipClass: 'bg-rose-600 text-white border-rose-600',
    badgeClass: 'bg-rose-100 text-rose-800',
  },
  SALES_COMMISSION: {
    label: 'Komisi Sales',
    chipClass: 'bg-purple-600 text-white border-purple-600',
    badgeClass: 'bg-purple-100 text-purple-800',
  },
  OUT_OF_TOWN_VISIT: {
    label: 'Visit Luar Kota (HRD)',
    chipClass: 'bg-sky-600 text-white border-sky-600',
    badgeClass: 'bg-sky-100 text-sky-800',
  },
};

const CATEGORIES: FinanceApprovalCategory[] = [
  'ALL',
  'QUOTATION_COST_CONTROL',
  'INCOMING_ORDER_COST_CONTROL',
  'ENTERTAIN_SALES',
  'SALES_COMMISSION',
  'OUT_OF_TOWN_VISIT',
];

export const FinanceApprovalsInboxTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canApprove = isSuperAdmin || isExecutive || userDivision === 'FINANCE';

  const [category, setCategory] = useState<FinanceApprovalCategory>('ALL');
  const [includeAll, setIncludeAll] = useState(false);

  const [decisionTarget, setDecisionTarget] = useState<{
    item: FinanceApprovalInboxItem;
    action: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['financeApprovalsInbox', category, includeAll],
    queryFn: () => getFinanceApprovalsInboxApi({ category, includeAll }),
  });

  const items = data?.items || [];
  const counts = data?.counts || {};
  const totalPending = data?.totalPending ?? 0;

  const actionMutation = useMutation({
    mutationFn: ({
      item,
      action,
      notes,
    }: {
      item: FinanceApprovalInboxItem;
      action: 'APPROVE' | 'REJECT';
      notes?: string;
    }) => executeFinanceInboxActionApi(item, action, notes),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.action === 'APPROVE'
          ? `Dokumen ${vars.item.documentNumber} berhasil disetujui`
          : `Dokumen ${vars.item.documentNumber} berhasil ditolak`
      );
      setDecisionTarget(null);
      setDecisionNotes('');
      queryClient.invalidateQueries({ queryKey: ['financeApprovalsInbox'] });
      queryClient.invalidateQueries({ queryKey: ['financeEntertainments'] });
      queryClient.invalidateQueries({ queryKey: ['financeCommissions'] });
      queryClient.invalidateQueries({ queryKey: ['financeIncomingOrders'] });
      queryClient.invalidateQueries({ queryKey: ['financeVisitApprovals'] });
      queryClient.invalidateQueries({ queryKey: ['financeArSummary'] });
    },
    onError: (err: any) =>
      toast.error(extractFinanceErrorMessage(err, 'Gagal memproses keputusan approval')),
  });

  const getCategoryBadge = (cat: string, fallbackLabel: string) => {
    const meta = CATEGORY_META[cat as FinanceApprovalCategory];
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
          meta?.badgeClass || 'bg-slate-100 text-slate-700'
        }`}
      >
        {meta?.label || fallbackLabel}
      </span>
    );
  };

  const getStatusBadge = (status: string) => {
    const s = (status || 'PENDING').toUpperCase();
    if (s.includes('APPROV') || s === 'PAID' || s === 'CONFIRMED') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
          {s}
        </span>
      );
    }
    if (s.includes('REJECT') || s === 'CANCELLED' || s === 'VOID') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">
          {s}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
        {s}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <ArSummaryStrip />

      {/* Category Filter Chips & Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-extrabold text-slate-800">
              Pusat Approval Finance Lintas-Divisi
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
              {totalPending} Pending
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100">
              <input
                type="checkbox"
                checked={includeAll}
                onChange={(e) => setIncludeAll(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Tampilkan Riwayat Selesai</span>
            </label>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            const meta = CATEGORY_META[cat];
            const count = cat === 'ALL' ? totalPending : counts[cat] ?? 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? meta.chipClass
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{meta.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Inbox Table */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                <th className="px-3.5 py-2.5 border-r border-slate-200">Kategori</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">No. Dokumen &amp; Tgl</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">Pemohon</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">Customer / Keterangan</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Nominal (IDR)</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat antrean approval Finance...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Tidak ada antrean approval yang perlu diproses pada kategori ini.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={`${item.category}-${item.id}`}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                      {getCategoryBadge(item.category, item.categoryLabel)}
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-800">{item.documentNumber}</div>
                      <div className="text-xs text-slate-500">{item.documentDate || '-'}</div>
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 font-medium text-slate-700">
                      {item.requesterName}
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200">
                      <div className="text-slate-800 max-w-xs truncate" title={item.customerOrSubject}>
                        {item.customerOrSubject}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                      {formatIDR(item.amount)}
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 text-center whitespace-nowrap">
                      {getStatusBadge(item.status)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canApprove && item.isPending && item.approveEndpoint && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionNotes('');
                                setDecisionTarget({ item, action: 'APPROVE' });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionNotes('');
                                setDecisionTarget({ item, action: 'REJECT' });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {item.printEndpoint && (
                          <button
                            type="button"
                            onClick={() =>
                              printFinanceHtmlReport(
                                item.printEndpoint!.replace(/^\/api\/v1/, '')
                              ).catch((e) => toast.error(e?.message || 'Gagal mencetak dokumen'))
                            }
                            title="Cetak Dokumen"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal with Optional Notes */}
      <ActionModal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={
          decisionTarget?.action === 'APPROVE'
            ? 'Konfirmasi Persetujuan Finance'
            : 'Konfirmasi Penolakan Finance'
        }
        subtitle={
          decisionTarget
            ? `${decisionTarget.item.documentNumber} — ${decisionTarget.item.customerOrSubject} (${formatIDR(decisionTarget.item.amount)})`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDecisionTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={actionMutation.isPending}
              onClick={() =>
                decisionTarget &&
                actionMutation.mutate({
                  item: decisionTarget.item,
                  action: decisionTarget.action,
                  notes: decisionNotes.trim() || undefined,
                })
              }
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${
                decisionTarget?.action === 'APPROVE'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {actionMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {decisionTarget?.action === 'APPROVE' ? 'Ya, Setujui Dokumen' : 'Ya, Tolak Dokumen'}
              </span>
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            {decisionTarget?.action === 'APPROVE'
              ? 'Pastikan nominal dan kelengkapan dokumen sudah sesuai sebelum memberikan persetujuan.'
              : 'Berikan alasan penolakan agar pemohon dapat segera menindaklanjuti revisi.'}
          </p>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Catatan {decisionTarget?.action === 'REJECT' ? '(Disarankan)' : '(Opsional)'}
            </label>
            <textarea
              rows={3}
              value={decisionNotes}
              onChange={(e) => setDecisionNotes(e.target.value)}
              placeholder={
                decisionTarget?.action === 'APPROVE'
                  ? 'Catatan persetujuan Finance...'
                  : 'Alasan penolakan dokumen...'
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>
      </ActionModal>
    </div>
  );
};
