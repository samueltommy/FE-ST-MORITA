import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Printer,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
  FileSpreadsheet,
  Eye,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listProductionOutputsApi,
  getProductionOutputDetailApi,
  createProductionOutputApi,
  updateProductionOutputApi,
  deleteProductionOutputApi,
  listSpksApi,
  printProductionHtmlReport,
  extractProductionError,
  createEmptyHandoverLineItem,
  ProductionOutputPayload,
} from '../../services/productionService';
import type {
  ProductionOutputRecord,
  HandoverLineItem,
  HandoverProcessResult,
} from '../../types/productionQc';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import { ExcelWorksheetShell } from '../../components/shared/ExcelDataKit';

const todayStr = () => new Date().toISOString().split('T')[0];

const emptyDraft = (): ProductionOutputPayload => ({
  handoverNumber: '',
  issueDate: todayStr(),
  process1Name: 'Slitting / Rewinding',
  process2Name: 'Cutting / Packing',
  items: [createEmptyHandoverLineItem(1)],
  notes: '',
  handedOverBy: '',
  receivedBy: '',
  acknowledgedBy: '',
});

export const ProductionOutputsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, userDivision } = useRBAC();
  const canWrite =
    isSuperAdmin || isExecutive || userDivision === 'PRODUKSI' || userDivision === 'PRODUKSI_QC';

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [spkFilter, setSpkFilter] = useState('ALL');

  const [mode, setMode] = useState<'list' | 'create' | 'edit' | 'view'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductionOutputPayload>(emptyDraft);
  const [voidTarget, setVoidTarget] = useState<ProductionOutputRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['productionOutputsR2', page, search, spkFilter],
    queryFn: () =>
      listProductionOutputsApi({
        page,
        limit: 20,
        search: search || undefined,
        productionPlanId: spkFilter !== 'ALL' ? spkFilter : undefined,
      }),
  });
  const list = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;

  const { data: spksRes } = useQuery({
    queryKey: ['productionSpksDropdownForOutput'],
    queryFn: () => listSpksApi({ page: 1, limit: 100 }),
  });
  const spks = spksRes?.data || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['productionOutputsR2'] });
    queryClient.invalidateQueries({ queryKey: ['productionSpksR4'] });
    queryClient.invalidateQueries({ queryKey: ['productionPlansR3'] });
    queryClient.invalidateQueries({ queryKey: ['productionDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['productionStocks'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: ProductionOutputPayload) => createProductionOutputApi(payload),
    onSuccess: () => {
      toast.success(
        'Penyerahan Hasil Produksi (RM-PPIC-201) berhasil disimpan. Stok FG berstatus HOLD disinkronkan otomatis.'
      );
      setMode('list');
      setEditingId(null);
      setDraft(emptyDraft());
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal menyimpan Penyerahan Hasil Produksi');
      toast.error(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ProductionOutputPayload }) =>
      updateProductionOutputApi(id, payload),
    onSuccess: () => {
      toast.success('Penyerahan Hasil Produksi berhasil diperbarui');
      setMode('list');
      setEditingId(null);
      setDraft(emptyDraft());
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal memperbarui Penyerahan Hasil Produksi');
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProductionOutputApi(id),
    onSuccess: () => {
      toast.success('Penyerahan Hasil Produksi berhasil dibatalkan');
      setVoidTarget(null);
      invalidateAll();
    },
    onError: (err: any) => {
      const { message } = extractProductionError(err, 'Gagal membatalkan Penyerahan Hasil Produksi');
      toast.error(message);
    },
  });

  const openCreate = () => {
    setEditingId(null);
    setDraft(emptyDraft());
    setMode('create');
  };

  const openRecord = async (rec: ProductionOutputRecord, nextMode: 'edit' | 'view') => {
    let target = rec;
    try {
      target = await getProductionOutputDetailApi(rec.id);
    } catch {
      // fallback to list item
    }
    setEditingId(target.id);
    setDraft({
      handoverNumber: target.handoverNumber || '',
      issueDate: target.issueDate || todayStr(),
      process1Name: target.process1Name || 'Slitting / Rewinding',
      process2Name: target.process2Name || 'Cutting / Packing',
      items:
        target.items && target.items.length > 0
          ? target.items.map((it, i) => ({ ...it, no: i + 1 }))
          : [createEmptyHandoverLineItem(1)],
      notes: target.notes || '',
      handedOverBy: target.handedOverBy || '',
      receivedBy: target.receivedBy || '',
      acknowledgedBy: target.acknowledgedBy || '',
    });
    setMode(nextMode);
  };

  const updateLineItem = (idx: number, patch: Partial<HandoverLineItem>) => {
    setDraft((prev) => {
      const next = [...prev.items];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, items: next };
    });
  };

  const updateProcessField = (
    idx: number,
    procKey: 'process_1_data' | 'process_2_data',
    patch: Partial<HandoverProcessResult>
  ) => {
    setDraft((prev) => {
      const next = [...prev.items];
      next[idx] = {
        ...next[idx],
        [procKey]: { ...next[idx][procKey], ...patch },
      };
      return { ...prev, items: next };
    });
  };

  const handleSelectSpkForRow = (idx: number, spkId: string) => {
    const spk = spks.find((s) => s.id === spkId);
    if (!spk) {
      updateLineItem(idx, { production_plan_id: spkId });
      return;
    }
    updateLineItem(idx, {
      production_plan_id: spk.id,
      spk_number: spk.spkNumber || '',
      item_id: spk.itemId || null,
      item_code: spk.itemCode || '',
      item_name: spk.itemName || '',
      lot_number: spk.lotNumber || '',
      product_size: spk.orderSize || '',
      customer_name: spk.customerName || '',
    });
  };

  const addLineItem = () => {
    setDraft((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyHandoverLineItem(prev.items.length + 1)],
    }));
  };

  const removeLineItem = (idx: number) => {
    setDraft((prev) => {
      if (prev.items.length <= 1) {
        toast.info('Minimal harus ada 1 baris SPK pada lembar penyerahan');
        return prev;
      }
      return {
        ...prev,
        items: prev.items.filter((_, i) => i !== idx).map((it, i) => ({ ...it, no: i + 1 })),
      };
    });
  };

  const handleSave = () => {
    const validItems = draft.items.filter((it) => it.production_plan_id);
    if (validItems.length === 0) {
      return toast.error('Pilih minimal 1 No. SPK pada tabel Penyerahan Hasil Produksi');
    }
    const payload: ProductionOutputPayload = {
      ...draft,
      items: validItems,
    };
    if (mode === 'edit' && editingId) {
      updateMutation.mutate({ id: editingId, payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const sheetTotals = useMemo(() => {
    return draft.items.reduce(
      (acc, it) => {
        acc.p1Ok += Number(it.process_1_data?.ok || 0);
        acc.p1Ng += Number(it.process_1_data?.ng || 0);
        acc.p1Sisa += Number(it.process_1_data?.sisa_potongan || 0);
        acc.p2Ok += Number(it.process_2_data?.ok || 0);
        acc.p2Ng += Number(it.process_2_data?.ng || 0);
        acc.p2Sisa += Number(it.process_2_data?.sisa_potongan || 0);
        return acc;
      },
      { p1Ok: 0, p1Ng: 0, p1Sisa: 0, p2Ok: 0, p2Ng: 0, p2Sisa: 0 }
    );
  }, [draft.items]);

  // ── WORKSHEET EDITOR / VIEWER (EXACT RM-PPIC-201 SHEET R2) ──
  if (mode !== 'list') {
    const isReadOnly = mode === 'view' || !canWrite;
    const isNew = mode === 'create';

    return (
      <ExcelWorksheetShell
        onBack={() => setMode('list')}
        docTitle={isNew ? 'PENYERAHAN HASIL BARU' : draft.handoverNumber || 'RM-PPIC-201'}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            RM-PPIC-201 • Sheet R2 (Multi-SPK)
          </span>
        }
        formCode="RM-PPIC-201 (Sheet R2) — PENYERAHAN HASIL PRODUKSI"
        sheetTitle={
          isNew
            ? 'Buat Penyerahan Hasil Produksi (Multi-SPK)'
            : mode === 'edit'
            ? `Edit Penyerahan Hasil Produksi — ${draft.handoverNumber || ''}`
            : `Detail Penyerahan Hasil Produksi — ${draft.handoverNumber || ''}`
        }
        modeHint="Murni sesuai Form Asli RM-PPIC-201 R2 • Mendukung Multi-SPK dalam 1 Lembar"
        actions={
          <>
            <button
              type="button"
              onClick={() => setMode('list')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Kembali
            </button>
            {!isNew && editingId && (
              <button
                type="button"
                onClick={() =>
                  printProductionHtmlReport(`/production/outputs/${editingId}/print-handover`).catch((e) =>
                    toast.error(e?.message || 'Gagal mencetak RM-PPIC-201')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Cetak RM-PPIC-201
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                disabled={createMutation.isPending || updateMutation.isPending}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {createMutation.isPending || updateMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Simpan Penyerahan Hasil</span>
              </button>
            )}
          </>
        }
      >
        {/* Exact RM-PPIC-201 Sheet R2 Header Box */}
        <div className="border-2 border-slate-800 rounded-lg overflow-hidden mb-4 bg-white">
          <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-800">
            <div className="md:col-span-3 p-3.5 flex flex-col justify-center bg-slate-50">
              <div className="text-base font-black tracking-tight text-blue-900">ST. MORITA</div>
              <div className="text-xs font-semibold text-slate-700">PT. St. Morita Industries</div>
              <div className="text-xs text-slate-500 mt-1 font-mono">Doc: RM-PPIC-201 • Rev: R2</div>
            </div>
            <div className="md:col-span-5 p-3.5 flex flex-col items-center justify-center text-center">
              <div className="text-lg sm:text-xl font-black tracking-wide text-slate-900 uppercase">
                PENYERAHAN HASIL PRODUKSI
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {draft.items.length} Baris SPK • Total OK:{' '}
                <strong className="text-emerald-700">{sheetTotals.p1Ok + sheetTotals.p2Ok}</strong> · NG:{' '}
                <strong className="text-rose-700">{sheetTotals.p1Ng + sheetTotals.p2Ng}</strong> · Sisa:{' '}
                <strong className="text-amber-700">{sheetTotals.p1Sisa + sheetTotals.p2Sisa}</strong>
              </div>
            </div>
            <div className="md:col-span-4 divide-y divide-slate-300 text-sm">
              <div className="grid grid-cols-3">
                <div className="px-3 py-2.5 bg-slate-100 font-bold text-slate-800 border-r border-slate-300">
                  Nomor
                </div>
                <div className="col-span-2 p-1.5">
                  <input
                    type="text"
                    disabled={isReadOnly}
                    placeholder="Auto PHP/YYYYMM/..."
                    value={draft.handoverNumber || ''}
                    onChange={(e) => setDraft({ ...draft, handoverNumber: e.target.value })}
                    className="w-full px-2 py-1 font-mono font-bold text-slate-900 text-sm bg-transparent focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3">
                <div className="px-3 py-2.5 bg-slate-100 font-bold text-slate-800 border-r border-slate-300">
                  Tanggal Terbit
                </div>
                <div className="col-span-2 p-1.5">
                  <input
                    type="date"
                    disabled={isReadOnly}
                    value={draft.issueDate || ''}
                    onChange={(e) => setDraft({ ...draft, issueDate: e.target.value })}
                    className="w-full px-2 py-1 font-mono text-sm bg-transparent focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Multi-SPK Bar */}
        {!isReadOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="text-sm text-slate-600">
              Tambahkan satu atau beberapa SPK ke dalam lembar penyerahan ini. Stok FG berstatus{' '}
              <strong className="text-amber-700">HOLD</strong> akan disinkronkan otomatis dari angka OK/NG/Sisa.
            </div>
            <button
              type="button"
              onClick={addLineItem}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Baris SPK
            </button>
          </div>
        )}

        {/* EXACT RM-PPIC-201 SHEET R2 TABLE (3-ROW MERGED HEADER) */}
        <div className="overflow-x-auto border-2 border-slate-700 rounded-lg bg-white mb-4">
          <table className="w-full border-collapse text-sm min-w-[1780px]">
            <thead>
              <tr className="bg-slate-200 text-slate-900 font-extrabold text-xs text-center">
                <th rowSpan={3} className="px-2 py-2 border border-slate-500 w-11">No</th>
                <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[190px]">No SPK *</th>
                <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[205px]">
                  Nama Barang / Kode Barang
                </th>
                <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[120px]">No. Lot</th>
                <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[115px]">Ukuran</th>
                <th colSpan={5} className="px-2.5 py-1.5 border border-slate-500 bg-blue-100/80 text-blue-950">
                  <div className="flex items-center justify-center gap-2">
                    <span>Proses I =</span>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draft.process1Name || ''}
                      onChange={(e) => setDraft({ ...draft, process1Name: e.target.value })}
                      placeholder="Nama Proses I..."
                      className="px-2.5 py-1 rounded border border-blue-300 bg-white text-xs font-bold text-slate-900 w-44 text-center"
                    />
                  </div>
                </th>
                <th colSpan={5} className="px-2.5 py-1.5 border border-slate-500 bg-indigo-100/80 text-indigo-950">
                  <div className="flex items-center justify-center gap-2">
                    <span>Proses II =</span>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draft.process2Name || ''}
                      onChange={(e) => setDraft({ ...draft, process2Name: e.target.value })}
                      placeholder="Nama Proses II..."
                      className="px-2.5 py-1 rounded border border-indigo-300 bg-white text-xs font-bold text-slate-900 w-44 text-center"
                    />
                  </div>
                </th>
                <th rowSpan={3} className="px-2.5 py-2 border border-slate-500 min-w-[155px]">Costumers</th>
                {!isReadOnly && <th rowSpan={3} className="px-2 py-2 border border-slate-500 w-11">×</th>}
              </tr>
              <tr className="bg-slate-100 text-slate-800 font-bold text-xs text-center">
                <th colSpan={5} className="px-2 py-1.5 border border-slate-500 bg-blue-50">
                  Hasil Produksi
                </th>
                <th colSpan={5} className="px-2 py-1.5 border border-slate-500 bg-indigo-50">
                  Hasil Produksi
                </th>
              </tr>
              <tr className="bg-slate-100 text-slate-800 font-bold text-xs text-center">
                <th className="px-2 py-1.5 border border-slate-500 w-20 bg-emerald-50/70">OK</th>
                <th className="px-2 py-1.5 border border-slate-500 w-20 bg-rose-50/70">NG</th>
                <th className="px-2 py-1.5 border border-slate-500 w-24 bg-amber-50/70">Sisa Potongan</th>
                <th className="px-2 py-1.5 border border-slate-500 min-w-[105px]">Diserahkan</th>
                <th className="px-2 py-1.5 border border-slate-500 min-w-[105px]">Diterima</th>
                <th className="px-2 py-1.5 border border-slate-500 w-20 bg-emerald-50/70">OK</th>
                <th className="px-2 py-1.5 border border-slate-500 w-20 bg-rose-50/70">NG</th>
                <th className="px-2 py-1.5 border border-slate-500 w-24 bg-amber-50/70">Sisa Potongan</th>
                <th className="px-2 py-1.5 border border-slate-500 min-w-[105px]">Diserahkan</th>
                <th className="px-2 py-1.5 border border-slate-500 min-w-[105px]">Diterima</th>
              </tr>
            </thead>
            <tbody>
              {draft.items.map((item, idx) => (
                <tr key={idx} className="hover:bg-blue-50/30">
                  <td className="px-2 py-2 border border-slate-300 text-center font-mono text-slate-600">
                    {idx + 1}
                  </td>
                  <td className="p-0 border border-slate-300">
                    {!isReadOnly ? (
                      <select
                        value={item.production_plan_id}
                        onChange={(e) => handleSelectSpkForRow(idx, e.target.value)}
                        className="w-full px-2.5 py-2 text-sm font-mono font-bold text-slate-900 bg-white focus:bg-blue-50/40 focus:outline-none"
                      >
                        <option value="">-- Pilih SPK --</option>
                        {spks.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.spkNumber} — {s.customerName || s.itemName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="px-2.5 py-2 font-mono font-bold text-slate-900">
                        {item.spk_number || '-'}
                      </div>
                    )}
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Nama / Kode Barang"
                      value={
                        item.item_name
                          ? `${item.item_name}${item.item_code ? ` (${item.item_code})` : ''}`
                          : item.item_code || ''
                      }
                      onChange={(e) => updateLineItem(idx, { item_name: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="No. Lot"
                      value={item.lot_number || ''}
                      onChange={(e) => updateLineItem(idx, { lot_number: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm font-mono text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Ukuran"
                      value={item.product_size || ''}
                      onChange={(e) => updateLineItem(idx, { product_size: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  {/* PROSES I */}
                  <td className="p-0 border border-slate-300">
                    <input
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      value={item.process_1_data?.ok ?? ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_1_data', {
                          ok: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-emerald-700 focus:bg-emerald-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      value={item.process_1_data?.ng ?? ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_1_data', {
                          ng: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-rose-700 focus:bg-rose-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      value={item.process_1_data?.sisa_potongan ?? ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_1_data', {
                          sisa_potongan: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-2 text-sm font-mono text-right text-amber-800 focus:bg-amber-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Nama..."
                      value={item.process_1_data?.diserahkan_by || ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_1_data', { diserahkan_by: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Nama..."
                      value={item.process_1_data?.diterima_by || ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_1_data', { diterima_by: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  {/* PROSES II */}
                  <td className="p-0 border border-slate-300">
                    <input
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      value={item.process_2_data?.ok ?? ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_2_data', {
                          ok: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-emerald-700 focus:bg-emerald-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      value={item.process_2_data?.ng ?? ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_2_data', {
                          ng: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-2 text-sm font-mono text-right font-bold text-rose-700 focus:bg-rose-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      value={item.process_2_data?.sisa_potongan ?? ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_2_data', {
                          sisa_potongan: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-2 text-sm font-mono text-right text-amber-800 focus:bg-amber-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Nama..."
                      value={item.process_2_data?.diserahkan_by || ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_2_data', { diserahkan_by: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Nama..."
                      value={item.process_2_data?.diterima_by || ''}
                      onChange={(e) =>
                        updateProcessField(idx, 'process_2_data', { diterima_by: e.target.value })
                      }
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  {/* CUSTOMER */}
                  <td className="p-0 border border-slate-300">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      placeholder="Customer..."
                      value={item.customer_name || ''}
                      onChange={(e) => updateLineItem(idx, { customer_name: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                    />
                  </td>
                  {!isReadOnly && (
                    <td className="p-1.5 border border-slate-300 text-center">
                      <button
                        type="button"
                        onClick={() => removeLineItem(idx)}
                        className="p-1.5 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                        title="Hapus baris SPK"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-extrabold text-sm border-t-2 border-slate-500">
                <td colSpan={5} className="px-3 py-2.5 text-right uppercase text-slate-800 border border-slate-300">
                  Total ({draft.items.length} SPK)
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-emerald-700 border border-slate-300">
                  {sheetTotals.p1Ok}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-rose-700 border border-slate-300">
                  {sheetTotals.p1Ng}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-amber-800 border border-slate-300">
                  {sheetTotals.p1Sisa}
                </td>
                <td colSpan={2} className="border border-slate-300" />
                <td className="px-2 py-2.5 text-right font-mono text-emerald-700 border border-slate-300">
                  {sheetTotals.p2Ok}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-rose-700 border border-slate-300">
                  {sheetTotals.p2Ng}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-amber-800 border border-slate-300">
                  {sheetTotals.p2Sisa}
                </td>
                <td colSpan={isReadOnly ? 3 : 4} className="border border-slate-300" />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Footer Exact Sheet R2: Catatan + 3 Kotak Tanda Tangan */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 border border-slate-400 rounded-lg p-3.5 bg-white">
            <label className="block text-sm font-extrabold text-slate-800 mb-1.5">Catatan:</label>
            <textarea
              rows={4}
              disabled={isReadOnly}
              placeholder="Catatan penyerahan hasil produksi (opsional)..."
              value={draft.notes || ''}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              className="w-full text-sm border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="lg:col-span-6 grid grid-cols-3 border border-slate-400 rounded-lg overflow-hidden divide-x divide-slate-400 bg-white text-center text-sm">
            {[
              { key: 'handedOverBy' as const, label: 'Diserahkan oleh,' },
              { key: 'receivedBy' as const, label: 'Diterima Oleh' },
              { key: 'acknowledgedBy' as const, label: 'Diketahui Oleh' },
            ].map((sig) => (
              <div key={sig.key} className="flex flex-col justify-between p-3 min-h-[125px]">
                <div className="text-xs font-bold text-slate-800">{sig.label}</div>
                <input
                  type="text"
                  disabled={isReadOnly}
                  placeholder="Nama..."
                  value={draft[sig.key] || ''}
                  onChange={(e) => setDraft({ ...draft, [sig.key]: e.target.value })}
                  className="mt-8 w-full text-center text-sm font-semibold border-t border-slate-300 pt-1.5 focus:outline-none focus:border-emerald-500"
                />
              </div>
            ))}
          </div>
        </div>
      </ExcelWorksheetShell>
    );
  }

  // ── MAIN LIST VIEW ──────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari Nomor PHP / No. SPK / Customer..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <select
            value={spkFilter}
            onChange={(e) => {
              setSpkFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white max-w-xs"
          >
            <option value="ALL">Semua No. SPK</option>
            {spks.map((s) => (
              <option key={s.id} value={s.id}>
                {s.spkNumber} — {s.customerName || s.itemName}
              </option>
            ))}
          </select>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Penyerahan Hasil Produksi (RM-PPIC-201)</span>
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
              PENYERAHAN HASIL PRODUKSI — RM-PPIC-201 (Sheet R2 • Multi-SPK)
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            1 Lembar Penyerahan dapat memuat banyak SPK sekaligus (Proses I &amp; Proses II)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                <th className="px-3.5 py-2.5 border-r border-slate-200">Nomor &amp; Tgl Terbit</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">Daftar No. SPK</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">Proses I &amp; II</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Total OK / NG / Sisa</th>
                <th className="px-3.5 py-2.5 border-r border-slate-200">TTD (Diserahkan / Diterima / Diketahui)</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Penyerahan Hasil Produksi...
                  </td>
                </tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Belum ada data Penyerahan Hasil Produksi (RM-PPIC-201).
                  </td>
                </tr>
              ) : (
                list.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                      <div className="font-mono font-extrabold text-emerald-700">
                        {rec.handoverNumber || `PHP-${rec.id.slice(0, 8)}`}
                      </div>
                      <div className="text-xs text-slate-500">{rec.issueDate || '-'}</div>
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-extrabold">
                          {rec.totalSpk} SPK
                        </span>
                        {(rec.spkNumbers || []).slice(0, 3).map((num, i) => (
                          <span
                            key={`${num}-${i}`}
                            className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-xs font-semibold"
                          >
                            {num}
                          </span>
                        ))}
                        {(rec.spkNumbers || []).length > 3 && (
                          <span className="text-xs text-slate-500 font-semibold">
                            +{rec.spkNumbers.length - 3} lainnya
                          </span>
                        )}
                      </div>
                      {rec.customerName && (
                        <div className="text-xs text-slate-500 mt-0.5 truncate max-w-xs">
                          {rec.customerName}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 text-xs">
                      <div>
                        <span className="font-bold text-blue-700">I:</span> {rec.process1Name || '-'}
                      </div>
                      <div>
                        <span className="font-bold text-indigo-700">II:</span> {rec.process2Name || '-'}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                      <div className="text-xs font-extrabold text-emerald-700">OK: {rec.totalOk}</div>
                      <div className="text-xs">
                        <span className="text-rose-600 font-bold">NG: {rec.totalNg}</span>
                        {' • '}
                        <span className="text-amber-700 font-bold">Sisa: {rec.totalSisaPotongan}</span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 border-r border-slate-200 text-xs text-slate-600">
                      <div>Diserahkan: <strong>{rec.handedOverBy || '-'}</strong></div>
                      <div>Diterima: <strong>{rec.receivedBy || '-'}</strong> • Diketahui: <strong>{rec.acknowledgedBy || '-'}</strong></div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openRecord(rec, canWrite ? 'edit' : 'view')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                        >
                          {canWrite ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{canWrite ? 'Buka / Edit' : 'Detail'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            printProductionHtmlReport(`/production/outputs/${rec.id}/print-handover`).catch((e) =>
                              toast.error(e?.message || 'Gagal mencetak RM-PPIC-201')
                            )
                          }
                          title="Cetak RM-PPIC-201"
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => setVoidTarget(rec)}
                            title="Batalkan Penyerahan"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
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

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong>
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(voidTarget)}
        title="Batalkan Penyerahan Hasil Produksi?"
        message={`Anda yakin ingin membatalkan lembar penyerahan ${voidTarget?.handoverNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => voidTarget && deleteMutation.mutate(voidTarget.id)}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
