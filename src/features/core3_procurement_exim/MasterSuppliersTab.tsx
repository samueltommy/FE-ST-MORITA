import React, { useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Download,
  Eye,
  Pencil,
  Trash2,
  Save,
  Loader2,
  Building2,
  Globe,
  ShieldCheck,
  MapPin,
  UserPlus,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSuppliersPgApi,
  createSupplierPgApi,
  updateSupplierPgApi,
  deleteSupplierPgApi,
  printSuppliersListApi,
  exportSuppliersFileApi,
  extractPurchasingErrorMessage,
  SupplierMasterRecord,
  SupplierMasterPayload,
  SupplierType,
  SupplierPicContact,
} from '../../services/purchasingService';
import { useRBAC } from '../../hooks/useRBAC';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { PaperFormModal, PaperFormHeader, PaperFormFooter } from '../core1_hrd/PaperFormSheet';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const emptySupplierDraft = (): SupplierMasterPayload => ({
  supplierCode: '',
  name: '',
  supplierType: 'LOCAL',
  businessType: '',
  address: '',
  city: '',
  country: 'Indonesia',
  phone: '',
  fax: '',
  website: '',
  email: '',
  contactPerson: '',
  contactMobile: '',
  contactPosition: '',
  picContacts: [],
  npwp: '',
  nik: '',
  taxCode: '',
  pkpStatus: 'PKP',
  namaNpwp: '',
  alamatPajakLengkap: '',
  paymentTerm: '30 Days after Invoice',
  paymentTermsDays: 30,
  currency: 'IDR',
  bankName: '',
  bankAccountNumber: '',
  bankAccountName: '',
  swiftCode: '',
  selectionStatus: 'APPROVED',
  qualityRating: null,
  notes: '',
  isActive: true,
});

const typeBadge = (t: string) => {
  if (t === 'IMPORT') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (t === 'BONDED_ZONE') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-emerald-100 text-emerald-800 border-emerald-200';
};

const typeLabel = (t: string) => {
  if (t === 'IMPORT') return 'Import';
  if (t === 'BONDED_ZONE') return 'Kawasan Berikat';
  return 'Lokal';
};

const selectionBadge = (st: string) => {
  const s = (st || '').toUpperCase();
  if (s === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'EVALUATING' || s === 'CANDIDATE') return 'bg-amber-100 text-amber-800';
  if (s === 'REJECTED' || s === 'BLACKLISTED') return 'bg-rose-100 text-rose-800';
  return 'bg-slate-100 text-slate-700';
};

export const MasterSuppliersTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();
  const canMutate = isSuperAdmin || isExecutive || userDivision === 'PURCHASING' || userDivision === 'FINANCE';
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'PURCHASING');

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [pkpFilter, setPkpFilter] = useState('ALL');
  const [selFilter, setSelFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SupplierMasterPayload>(emptySupplierDraft);
  const [deleteTarget, setDeleteTarget] = useState<SupplierMasterRecord | null>(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['purchasingSuppliers', page, search, typeFilter, pkpFilter, selFilter],
    queryFn: () =>
      listSuppliersPgApi({
        page,
        limit: 25,
        search: search.trim() || undefined,
        supplierType: typeFilter,
        pkpStatus: pkpFilter,
        selectionStatus: selFilter,
      }),
  });
  const suppliers = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total ?? suppliers.length;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['purchasingSuppliers'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingSuppliersDropdown'] });
    queryClient.invalidateQueries({ queryKey: ['purchasingDashboardSummary'] });
    queryClient.invalidateQueries({ queryKey: ['warehouseSuppliersLookup'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!draft.name.trim()) throw new Error('Nama Perusahaan Supplier wajib diisi');
      const cleanedPics = (draft.picContacts || []).filter((p) => p.name.trim());
      const payload: SupplierMasterPayload = {
        ...draft,
        supplierCode: draft.supplierCode?.trim() || null,
        name: draft.name.trim(),
        picContacts: cleanedPics,
        paymentTermsDays: Number(draft.paymentTermsDays) || 0,
        qualityRating:
          draft.qualityRating !== null && draft.qualityRating !== undefined && String(draft.qualityRating) !== ''
            ? Number(draft.qualityRating)
            : null,
      };
      if (editingId) return updateSupplierPgApi(editingId, payload);
      return createSupplierPgApi(payload);
    },
    onSuccess: (saved) => {
      toast.success(
        editingId
          ? `Data supplier ${saved.supplierCode} diperbarui`
          : `Supplier baru ${saved.supplierCode} berhasil diregistrasi`
      );
      invalidate();
      setFormOpen(false);
      setEditingId(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menyimpan data supplier')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteSupplierPgApi(id),
    onSuccess: () => {
      toast.success('Supplier berhasil dinonaktifkan (Soft Delete)');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractPurchasingErrorMessage(err, 'Gagal menghapus supplier')),
  });

  const openModal = (s: SupplierMasterRecord | null, readOnly: boolean) => {
    setViewOnly(readOnly);
    if (!s) {
      setEditingId(null);
      setDraft(emptySupplierDraft());
    } else {
      setEditingId(s.id);
      setDraft({
        supplierCode: s.supplierCode,
        name: s.name,
        supplierType: (s.supplierType as SupplierType) || 'LOCAL',
        businessType: s.businessType || '',
        address: s.address || '',
        city: s.city || '',
        country: s.country || 'Indonesia',
        phone: s.phone || '',
        fax: s.fax || '',
        website: s.website || '',
        email: s.email || '',
        contactPerson: s.contactPerson || '',
        contactMobile: s.contactMobile || '',
        contactPosition: s.contactPosition || '',
        picContacts: s.picContacts || [],
        npwp: s.npwp || '',
        nik: s.nik || '',
        taxCode: s.taxCode || '',
        pkpStatus: s.pkpStatus || 'NON_PKP',
        namaNpwp: s.namaNpwp || '',
        alamatPajakLengkap: s.alamatPajakLengkap || '',
        paymentTerm: s.paymentTerm || '30 Days after Invoice',
        paymentTermsDays: s.paymentTermsDays ?? 30,
        currency: s.currency || 'IDR',
        bankName: s.bankName || '',
        bankAccountNumber: s.bankAccountNumber || '',
        bankAccountName: s.bankAccountName || '',
        swiftCode: s.swiftCode || '',
        selectionStatus: s.selectionStatus || 'APPROVED',
        qualityRating: s.qualityRating ?? null,
        notes: s.notes || '',
        isActive: s.isActive,
      });
    }
    setFormOpen(true);
  };

  const addPicRow = () => {
    setDraft((p) => ({
      ...p,
      picContacts: [...(p.picContacts || []), { name: '', position: '', mobile: '', email: '' }],
    }));
  };

  const updatePicRow = (idx: number, field: keyof SupplierPicContact, val: string) => {
    setDraft((p) => ({
      ...p,
      picContacts: (p.picContacts || []).map((row, i) => (i === idx ? { ...row, [field]: val } : row)),
    }));
  };

  const removePicRow = (idx: number) => {
    setDraft((p) => ({
      ...p,
      picContacts: (p.picContacts || []).filter((_, i) => i !== idx),
    }));
  };

  // Exact RM-PRC-202 columns first + tax/bank/PO metadata
  const excelColumns: ExcelColumn<SupplierMasterRecord>[] = [
    { key: 'supplierCode', header: 'KODE', mono: true, getValue: (r) => r.supplierCode },
    { key: 'name', header: 'NAMA PERUSAHAAN', minWidth: 'min-w-[200px]', getValue: (r) => r.name },
    { key: 'businessType', header: 'JENIS USAHA', minWidth: 'min-w-[160px]', getValue: (r) => r.businessType || '-' },
    { key: 'supplierType', header: 'TIPE', align: 'center', getValue: (r) => typeLabel(r.supplierType) },
    { key: 'address', header: 'ALAMAT', minWidth: 'min-w-[220px]', getValue: (r) => r.address || '-' },
    { key: 'phone', header: 'TELP', mono: true, getValue: (r) => r.phone || '-' },
    { key: 'fax', header: 'FAX', mono: true, getValue: (r) => r.fax || '-' },
    { key: 'website', header: 'WEBSITE', getValue: (r) => r.website || '-' },
    { key: 'contactPerson', header: 'CONTACT PERSON', getValue: (r) => r.contactPerson || '-' },
    { key: 'contactMobile', header: 'NO HP', mono: true, getValue: (r) => r.contactMobile || '-' },
    { key: 'contactPosition', header: 'JABATAN', getValue: (r) => r.contactPosition || '-' },
    { key: 'email', header: 'EMAIL', getValue: (r) => r.email || '-' },
    { key: 'pkpStatus', header: 'PKP / NPWP', mono: true, getValue: (r) => `${r.pkpStatus}${r.npwp ? ` (${r.npwp})` : ''}` },
    { key: 'paymentTerm', header: 'TERMIN', getValue: (r) => r.paymentTerm || `${r.paymentTermsDays} Hari` },
    { key: 'currency', header: 'CUR', align: 'center', mono: true, getValue: (r) => r.currency },
    { key: 'bankName', header: 'BANK / REKENING', getValue: (r) => (r.bankName ? `${r.bankName} ${r.bankAccountNumber || ''}`.trim() : '-') },
    {
      key: 'totalPoAmount',
      header: 'TOTAL PO',
      align: 'right',
      mono: true,
      getValue: (r) => `${r.totalPoCount} PO (${formatIDR(r.totalPoAmount)})`,
    },
    { key: 'selectionStatus', header: 'STATUS SELEKSI', align: 'center', getValue: (r) => r.selectionStatus },
  ];

  const localCnt = suppliers.filter((s) => s.supplierType === 'LOCAL').length;
  const importCnt = suppliers.filter((s) => s.supplierType === 'IMPORT').length;
  const kbCnt = suppliers.filter((s) => s.supplierType === 'BONDED_ZONE').length;
  const pkpCnt = suppliers.filter((s) => s.pkpStatus === 'PKP').length;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700"><Building2 className="w-5 h-5" /></div>
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">Total Supplier</div>
            <div className="text-lg font-black text-slate-900 font-mono">{totalItems}</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sky-50 text-sky-700"><MapPin className="w-5 h-5" /></div>
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">Lokal / KB</div>
            <div className="text-lg font-black text-slate-900 font-mono">{localCnt} / {kbCnt}</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-indigo-50 text-indigo-700"><Globe className="w-5 h-5" /></div>
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">Import</div>
            <div className="text-lg font-black text-indigo-700 font-mono">{importCnt}</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-amber-50 text-amber-700"><ShieldCheck className="w-5 h-5" /></div>
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">Status PKP</div>
            <div className="text-lg font-black text-amber-700 font-mono">{pkpCnt}</div>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Cari kode, perusahaan, jenis usaha, PIC, NPWP..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300"
            />
          </div>
          <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Tipe</option>
            <option value="LOCAL">Lokal (LOCAL)</option>
            <option value="IMPORT">Import (IMPORT)</option>
            <option value="BONDED_ZONE">Kawasan Berikat</option>
          </select>
          <select value={pkpFilter} onChange={(e) => { setPkpFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Pajak</option>
            <option value="PKP">PKP</option>
            <option value="NON_PKP">NON-PKP</option>
          </select>
          <select value={selFilter} onChange={(e) => { setSelFilter(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">
            <option value="ALL">Semua Status</option>
            <option value="APPROVED">APPROVED</option>
            <option value="EVALUATING">EVALUATING</option>
            <option value="CANDIDATE">CANDIDATE</option>
            <option value="REJECTED">REJECTED</option>
            <option value="BLACKLISTED">BLACKLISTED</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={() => exportExcelCsv('RM-PRC-202-daftar-supplier', excelColumns, suppliers)}
            exportDisabled={suppliers.length === 0}
          />
          <button
            type="button"
            onClick={() =>
              exportSuppliersFileApi('xlsx', { search: search.trim() || undefined, supplierType: typeFilter }).catch((e) =>
                toast.error(extractPurchasingErrorMessage(e))
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              printSuppliersListApi({
                search: search.trim() || undefined,
                supplierType: typeFilter,
                selectionStatus: selFilter,
              }).catch((e) => toast.error(extractPurchasingErrorMessage(e)))
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak RM-PRC-202</span>
          </button>
          {canMutate && (
            <button
              type="button"
              onClick={() => openModal(null, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Registrasi Supplier Baru (2.2)</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Daftar Master Supplier (2.2 / ISO RM-PRC-202) — Tabel Excel"
          columns={excelColumns}
          rows={suppliers}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          emptyText="Belum ada data master supplier."
          onRowClick={(r) => openModal(r, true)}
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'supplier',
            onPrev: () => setPage((p) => Math.max(1, p - 1)),
            onNext: () => setPage((p) => p + 1),
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-700 uppercase">
                  <th className="p-3 border-r border-slate-200">Kode &amp; Perusahaan</th>
                  <th className="p-3 border-r border-slate-200">Jenis Usaha &amp; Tipe</th>
                  <th className="p-3 border-r border-slate-200">Kontak / PIC (RM-PRC-202)</th>
                  <th className="p-3 border-r border-slate-200">Pajak, Termin &amp; Bank</th>
                  <th className="p-3 border-r border-slate-200 text-right">Statistik PO</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat daftar supplier...</td></tr>
                ) : suppliers.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada data supplier pada filter ini.</td></tr>
                ) : (
                  suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono font-bold text-indigo-700">{s.supplierCode}</div>
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{s.address || s.city || s.country}</div>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-800">{s.businessType || '-'}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeBadge(s.supplierType)}`}>
                            {typeLabel(s.supplierType)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${selectionBadge(s.selectionStatus)}`}>
                            {s.selectionStatus}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-800">
                          {s.contactPerson || '-'}
                          {s.contactPosition ? <span className="text-slate-500 font-normal"> ({s.contactPosition})</span> : null}
                        </div>
                        <div className="text-[11px] font-mono text-slate-600">{s.contactMobile || s.phone || '-'}</div>
                        <div className="text-[11px] text-slate-500">{s.email || s.website || '-'}</div>
                      </td>
                      <td className="p-3 border-r border-slate-200">
                        <div className="font-mono text-[11px]">
                          <strong>{s.pkpStatus}</strong> {s.npwp ? `• ${s.npwp}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-600">{s.paymentTerm || `${s.paymentTermsDays} Hari`} ({s.currency})</div>
                        {s.bankName && (
                          <div className="text-[10px] font-mono text-slate-500">{s.bankName} — {s.bankAccountNumber || '-'}</div>
                        )}
                      </td>
                      <td className="p-3 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-slate-900">{s.totalPoCount} PO</div>
                        <div className="text-[11px] text-emerald-700">{formatIDR(s.totalPoAmount)}</div>
                        {s.qualityRating != null && (
                          <div className="text-[10px] text-amber-700 font-bold">Rating: {s.qualityRating}</div>
                        )}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openModal(s, true)} title="Lihat Detail Supplier" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canMutate && (
                            <button type="button" onClick={() => openModal(s, false)} title="Edit Supplier" className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(s)} title="Hapus Supplier" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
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
          <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong> ({totalItems} supplier)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      {/* HRD PaperFormModal: Registrasi / Edit / Detail Master Supplier (RM-PRC-202) */}
      <PaperFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null); }}
        toolbarTitle={
          viewOnly
            ? `DETAIL MASTER SUPPLIER — ${draft.supplierCode || ''} (RM-PRC-202)`
            : editingId
            ? `EDIT MASTER SUPPLIER — ${draft.supplierCode || ''} (RM-PRC-202)`
            : 'REGISTRASI MASTER SUPPLIER BARU (MODUL 2.2 / RM-PRC-202)'
        }
        maxWidthClass="max-w-[980px]"
      >
        <form onSubmit={(e) => { e.preventDefault(); if (!viewOnly) saveMut.mutate(); }} className="space-y-3">
          <PaperFormHeader
            title="MASTER DATA SUPPLIER (DAFTAR SUPPLIER)"
            subtitle={`MODUL 2.2.1 / ISO RM-PRC-202 • ${draft.supplierCode || 'AUTO KODE SUPPLIER'}`}
          />

          {/* Section 1: Profil Perusahaan & Kontak (RM-PRC-202) */}
          <div className="border border-black text-xs">
            <div className="bg-slate-100 border-b border-black px-2 py-1 font-extrabold uppercase tracking-wider">
              A. Identitas Perusahaan, Jenis Usaha &amp; Alamat (RM-PRC-202)
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KODE SUPPLIER</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} value={draft.supplierCode || ''} onChange={(e) => setDraft({ ...draft, supplierCode: e.target.value })} placeholder="Auto (mis. S00035 / SUP-...)" className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TIPE SUPPLIER *</div>
              <div className="col-span-4 p-1">
                <select disabled={viewOnly} value={draft.supplierType} onChange={(e) => setDraft({ ...draft, supplierType: e.target.value as SupplierType })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  <option value="LOCAL">LOCAL (Dalam Negeri)</option>
                  <option value="IMPORT">IMPORT (Luar Negeri)</option>
                  <option value="BONDED_ZONE">BONDED_ZONE (Kawasan Berikat)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NAMA PERUSAHAAN *</div>
              <div className="col-span-5 border-r border-black p-1">
                <input type="text" required disabled={viewOnly} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="PT / Co., Ltd. ..." className="w-full px-1.5 py-1 font-bold border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">JENIS USAHA</div>
              <div className="col-span-3 p-1">
                <input type="text" disabled={viewOnly} value={draft.businessType || ''} onChange={(e) => setDraft({ ...draft, businessType: e.target.value })} placeholder="Supplier Tape Adhesive / Plastik / Core" className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">ALAMAT LENGKAP</div>
              <div className="col-span-10 p-1">
                <input type="text" disabled={viewOnly} value={draft.address || ''} onChange={(e) => setDraft({ ...draft, address: e.target.value })} placeholder="Alamat kantor / pabrik supplier..." className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">KOTA / NEGARA</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Kota" value={draft.city || ''} onChange={(e) => setDraft({ ...draft, city: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Negara" value={draft.country || 'Indonesia'} onChange={(e) => setDraft({ ...draft, country: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TELP / FAX</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Telp" value={draft.phone || ''} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Fax" value={draft.fax || ''} onChange={(e) => setDraft({ ...draft, fax: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">WEBSITE</div>
              <div className="col-span-4 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="https://..." value={draft.website || ''} onChange={(e) => setDraft({ ...draft, website: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">EMAIL</div>
              <div className="col-span-4 p-1">
                <input type="email" disabled={viewOnly} placeholder="sales@supplier.com" value={draft.email || ''} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          {/* Section 2: Contact Person Utama & Multi-PIC */}
          <div className="border border-black text-xs">
            <div className="bg-slate-100 border-b border-black px-2 py-1 font-extrabold uppercase tracking-wider flex items-center justify-between">
              <span>B. Contact Person Utama &amp; Multi-PIC</span>
              {!viewOnly && (
                <button type="button" onClick={addPicRow} className="px-2 py-0.5 rounded bg-white border border-black text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer">
                  <UserPlus className="w-3 h-3" /> Tambah PIC Lain
                </button>
              )}
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CONTACT PERSON</div>
              <div className="col-span-3 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="Nama PIC Utama" value={draft.contactPerson || ''} onChange={(e) => setDraft({ ...draft, contactPerson: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-1 border-r border-black px-1.5 py-1.5 font-bold bg-slate-50">NO HP</div>
              <div className="col-span-2 border-r border-black p-1">
                <input type="text" disabled={viewOnly} placeholder="0812-..." value={draft.contactMobile || ''} onChange={(e) => setDraft({ ...draft, contactMobile: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-1 border-r border-black px-1.5 py-1.5 font-bold bg-slate-50">JABATAN</div>
              <div className="col-span-3 p-1">
                <input type="text" disabled={viewOnly} placeholder="Sales Manager / Director" value={draft.contactPosition || ''} onChange={(e) => setDraft({ ...draft, contactPosition: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
            {(draft.picContacts || []).length > 0 && (
              <div className="p-2 space-y-1.5 bg-slate-50/50">
                {(draft.picContacts || []).map((pic, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input type="text" disabled={viewOnly} placeholder="Nama PIC" value={pic.name} onChange={(e) => updatePicRow(idx, 'name', e.target.value)} className="col-span-3 px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
                    <input type="text" disabled={viewOnly} placeholder="Jabatan" value={pic.position || ''} onChange={(e) => updatePicRow(idx, 'position', e.target.value)} className="col-span-3 px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
                    <input type="text" disabled={viewOnly} placeholder="No. HP" value={pic.mobile || ''} onChange={(e) => updatePicRow(idx, 'mobile', e.target.value)} className="col-span-2 px-1.5 py-1 font-mono border border-slate-300 bg-white disabled:bg-slate-100" />
                    <input type="email" disabled={viewOnly} placeholder="Email" value={pic.email || ''} onChange={(e) => updatePicRow(idx, 'email', e.target.value)} className="col-span-3 px-1.5 py-1 border border-slate-300 bg-white disabled:bg-slate-100" />
                    {!viewOnly && (
                      <button type="button" onClick={() => removePicRow(idx)} className="col-span-1 text-rose-600 font-bold text-center cursor-pointer">×</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 3: Pajak, Termin & Bank (Core 2.2.1) */}
          <div className="border border-black text-xs">
            <div className="bg-slate-100 border-b border-black px-2 py-1 font-extrabold uppercase tracking-wider">
              C. Parameter Pajak, Termin Pembayaran &amp; Rekening Bank
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">STATUS PKP / NPWP</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <select disabled={viewOnly} value={draft.pkpStatus || 'NON_PKP'} onChange={(e) => setDraft({ ...draft, pkpStatus: e.target.value })} className="w-1/3 px-1 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  <option value="PKP">PKP</option>
                  <option value="NON_PKP">NON_PKP</option>
                </select>
                <input type="text" disabled={viewOnly} placeholder="No. NPWP" value={draft.npwp || ''} onChange={(e) => setDraft({ ...draft, npwp: e.target.value })} className="w-2/3 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NIK / KODE PAJAK</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="NIK" value={draft.nik || ''} onChange={(e) => setDraft({ ...draft, nik: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Kode Pajak" value={draft.taxCode || ''} onChange={(e) => setDraft({ ...draft, taxCode: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">NAMA &amp; ALAMAT NPWP</div>
              <div className="col-span-10 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Nama sesuai NPWP" value={draft.namaNpwp || ''} onChange={(e) => setDraft({ ...draft, namaNpwp: e.target.value })} className="w-1/3 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="Alamat pajak lengkap" value={draft.alamatPajakLengkap || ''} onChange={(e) => setDraft({ ...draft, alamatPajakLengkap: e.target.value })} className="w-2/3 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">TERMIN &amp; HARI</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="30 Days after Invoice" value={draft.paymentTerm || ''} onChange={(e) => setDraft({ ...draft, paymentTerm: e.target.value })} className="w-2/3 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="number" min={0} max={365} disabled={viewOnly} title="Hari Termin" value={draft.paymentTermsDays ?? 30} onChange={(e) => setDraft({ ...draft, paymentTermsDays: Number(e.target.value) || 0 })} className="w-1/3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">MATA UANG</div>
              <div className="col-span-4 p-1">
                <select disabled={viewOnly} value={draft.currency || 'IDR'} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 bg-white font-mono font-bold disabled:bg-slate-100">
                  <option value="IDR">IDR (Rupiah)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="JPY">JPY (Yen)</option>
                  <option value="EUR">EUR (Euro)</option>
                  <option value="CNY">CNY (Yuan)</option>
                  <option value="SGD">SGD (Singapore Dollar)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">BANK &amp; NO. REK</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Nama Bank" value={draft.bankName || ''} onChange={(e) => setDraft({ ...draft, bankName: e.target.value })} className="w-1/2 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="No. Rekening" value={draft.bankAccountNumber || ''} onChange={(e) => setDraft({ ...draft, bankAccountNumber: e.target.value })} className="w-1/2 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">A/N &amp; SWIFT</div>
              <div className="col-span-4 p-1 flex gap-1">
                <input type="text" disabled={viewOnly} placeholder="Atas Nama" value={draft.bankAccountName || ''} onChange={(e) => setDraft({ ...draft, bankAccountName: e.target.value })} className="w-2/3 px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
                <input type="text" disabled={viewOnly} placeholder="SWIFT" value={draft.swiftCode || ''} onChange={(e) => setDraft({ ...draft, swiftCode: e.target.value })} className="w-1/3 px-1.5 py-1 font-mono border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>

            <div className="grid grid-cols-12">
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">STATUS &amp; RATING</div>
              <div className="col-span-4 border-r border-black p-1 flex gap-1 items-center">
                <select disabled={viewOnly} value={draft.selectionStatus || 'APPROVED'} onChange={(e) => setDraft({ ...draft, selectionStatus: e.target.value })} className="w-2/3 px-1 py-1 border border-slate-300 bg-white font-bold disabled:bg-slate-100">
                  <option value="APPROVED">APPROVED</option>
                  <option value="CANDIDATE">CANDIDATE</option>
                  <option value="EVALUATING">EVALUATING</option>
                  <option value="REJECTED">REJECTED</option>
                  <option value="BLACKLISTED">BLACKLISTED</option>
                </select>
                <input type="number" min={0} max={100} step="0.1" disabled={viewOnly} placeholder="Skor" value={draft.qualityRating ?? ''} onChange={(e) => setDraft({ ...draft, qualityRating: e.target.value === '' ? null : Number(e.target.value) })} className="w-1/3 px-1.5 py-1 font-mono text-right border border-slate-300 disabled:bg-slate-100" />
              </div>
              <div className="col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50">CATATAN</div>
              <div className="col-span-4 p-1">
                <input type="text" disabled={viewOnly} placeholder="Catatan tambahan..." value={draft.notes || ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 disabled:bg-slate-100" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-PRC-202" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setFormOpen(false); setEditingId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">
              {viewOnly ? 'Tutup' : 'Batal'}
            </button>
            {!viewOnly && (
              <button type="submit" disabled={saveMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Simpan Perubahan' : 'Registrasi Supplier'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Nonaktifkan / Hapus Supplier"
        message={`Yakin ingin menonaktifkan supplier [${deleteTarget?.supplierCode || ''}] ${deleteTarget?.name || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
