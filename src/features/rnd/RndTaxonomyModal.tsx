import React, { useState } from 'react';
import { Plus, Save, Loader2, Trash2, Search, Database } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getRndTaxonomyApi,
  createRndTaxonomyApi,
  deleteRndTaxonomyApi,
  extractRndErrorMessage,
  RND_TAXONOMY_GROUP_LABELS,
  RnDTaxonomyGroup,
  RnDTaxonomyItem,
} from '../../services/rndService';
import { useRBAC } from '../../hooks/useRBAC';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';

/** Quick "+ add/new" inline modal triggered directly from 1A, 1B, or 1G dropdowns */
export const QuickAddTaxonomyModal: React.FC<{
  open: boolean;
  groupType: RnDTaxonomyGroup;
  onClose: () => void;
  onCreated?: (item: RnDTaxonomyItem) => void;
}> = ({ open, groupType, onClose, onCreated }) => {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const createMut = useMutation({
    mutationFn: () => {
      if (!code.trim() || !name.trim()) throw new Error('Code dan Details wajib diisi');
      return createRndTaxonomyApi({
        groupType,
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || null,
      });
    },
    onSuccess: (created) => {
      toast.success(`Opsi baru [${created.code}] ${created.name} ditambahkan ke ${RND_TAXONOMY_GROUP_LABELS[groupType]}`);
      queryClient.invalidateQueries({ queryKey: ['rndTaxonomy'] });
      queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
      setCode('');
      setName('');
      setDescription('');
      onCreated?.(created);
      onClose();
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menambah opsi taksonomi')),
  });

  return (
    <PaperFormModal
      open={open}
      onClose={onClose}
      toolbarTitle={`TAMBAH OPSI BARU (add/new) — ${RND_TAXONOMY_GROUP_LABELS[groupType]}`}
      maxWidthClass="max-w-[540px]"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="space-y-3"
      >
        <PaperFormHeader
          title="TAMBAH MASTER TAKSONOMI R&D (add/new)"
          subtitle={`Sheet Database: ${RND_TAXONOMY_GROUP_LABELS[groupType]}`}
        />

        <div className="border border-black text-xs divide-y divide-black">
          <div className="grid grid-cols-12">
            <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">GROUP</div>
            <div className="col-span-8 px-2 py-1.5 font-mono font-bold text-teal-800">{RND_TAXONOMY_GROUP_LABELS[groupType]}</div>
          </div>
          <div className="grid grid-cols-12">
            <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CODE *</div>
            <div className="col-span-8 p-1">
              <input type="text" required placeholder="Mis. 05 / 83 / TR" value={code} onChange={(e) => setCode(e.target.value)} className="w-full px-2 py-1 font-mono font-bold border border-slate-300" />
            </div>
          </div>
          <div className="grid grid-cols-12">
            <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DETAILS / NAMA *</div>
            <div className="col-span-8 p-1">
              <input type="text" required placeholder="Nama kategori / spesifikasi..." value={name} onChange={(e) => setName(e.target.value)} className="w-full px-2 py-1 border border-slate-300" />
            </div>
          </div>
          <div className="grid grid-cols-12">
            <div className="col-span-4 border-r border-black px-2 py-1.5 font-bold bg-slate-50">DESKRIPSI</div>
            <div className="col-span-8 p-1">
              <input type="text" placeholder="Catatan opsional" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-2 py-1 border border-slate-300" />
            </div>
          </div>
        </div>

        <PaperFormFooter formCode="RND-TAXONOMY" />

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
          <button type="submit" disabled={createMut.isPending} className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {createMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Simpan Opsi Baru</span>
          </button>
        </div>
      </form>
    </PaperFormModal>
  );
};

/** Full Master Taxonomy Tab (1:1 R&D - Catagory Product.xlsx Sheet Database) */
export const RndTaxonomyTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canEdit = isSuperAdmin || isExecutive || userDivision === 'RND' || userDivision === 'WAREHOUSE_PPIC';
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'RND');

  const [selectedGroup, setSelectedGroup] = useState<RnDTaxonomyGroup>('PRODUCT_CATEGORY');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RnDTaxonomyItem | null>(null);

  const { data: tax, isLoading } = useQuery({
    queryKey: ['rndTaxonomy'],
    queryFn: () => getRndTaxonomyApi(),
    staleTime: 60_000,
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteRndTaxonomyApi(id),
    onSuccess: () => {
      toast.success('Entri taksonomi berhasil dinonaktifkan');
      queryClient.invalidateQueries({ queryKey: ['rndTaxonomy'] });
      queryClient.invalidateQueries({ queryKey: ['rndDashboardSummary'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractRndErrorMessage(err, 'Gagal menghapus taksonomi')),
  });

  const groupRows = (tax?.groups?.[selectedGroup] || []).filter((r) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q);
  });

  const allGroups = Object.keys(RND_TAXONOMY_GROUP_LABELS) as RnDTaxonomyGroup[];

  return (
    <div className="space-y-4">
      <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-900 flex items-center gap-2">
        <Database className="w-4 h-4 text-teal-700 shrink-0" />
        <span>
          <strong>Master Taksonomi Produk R&amp;D (Sheet <code>Database</code> — <code>R&amp;D - Catagory Product.xlsx</code>):</strong> Total <strong>{tax?.items.length ?? 0}</strong> entri aktif across 9 grup lookup (<strong>1A</strong> Category, <strong>1B/2A</strong> Product Category, dan 7 parameter dropdown <strong>1G</strong>). Mendukung penambahan dinamis (<em>add/new</em>).
        </span>
      </div>

      {/* Group Pills */}
      <div className="bg-white rounded-xl border border-slate-200 p-2.5 flex flex-wrap gap-1.5">
        {allGroups.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setSelectedGroup(g)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              selectedGroup === g ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {RND_TAXONOMY_GROUP_LABELS[g]} ({tax?.groups?.[g]?.length ?? 0})
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari code atau details..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
          />
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Opsi {RND_TAXONOMY_GROUP_LABELS[selectedGroup]}</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-700 uppercase">
              <th className="p-2.5 border-r border-slate-200 w-12 text-center">No</th>
              <th className="p-2.5 border-r border-slate-200 w-28">Code</th>
              <th className="p-2.5 border-r border-slate-200">Details / Nama</th>
              <th className="p-2.5 border-r border-slate-200">Keterangan</th>
              {canDelete && <th className="p-2.5 text-right w-20">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {isLoading ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat taksonomi...</td></tr>
            ) : groupRows.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">Tidak ada entri pada grup ini.</td></tr>
            ) : (
              groupRows.map((row, idx) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="p-2 border-r border-slate-200 text-center font-mono text-slate-500">{idx + 1}</td>
                  <td className="p-2 border-r border-slate-200 font-mono font-bold text-teal-700">{row.code}</td>
                  <td className="p-2 border-r border-slate-200 font-semibold text-slate-900">{row.name}</td>
                  <td className="p-2 border-r border-slate-200 text-slate-500">{row.description || '-'}</td>
                  {canDelete && (
                    <td className="p-2 text-right">
                      <button type="button" onClick={() => setDeleteTarget(row)} title="Hapus" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <QuickAddTaxonomyModal open={addOpen} groupType={selectedGroup} onClose={() => setAddOpen(false)} />

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Opsi Taksonomi"
        message={`Yakin ingin menonaktifkan [${deleteTarget?.code || ''}] ${deleteTarget?.name || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
