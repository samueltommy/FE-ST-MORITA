import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Save,
  X,
  ChevronDown,
  ChevronRight,
  MapPin,
  Loader2,
  Star,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSalesCustomersApi,
  createSalesCustomerApi,
  updateSalesCustomerApi,
  deleteSalesCustomerApi,
  createCustomerAddressApi,
  updateCustomerAddressApi,
  deleteCustomerAddressApi,
  listSalesDropdownEmployeesApi,
  extractSalesErrorMessage,
  SalesCustomerRecord,
  SalesCustomerPayload,
  CustomerAddressPayload,
  CustomerAddressRecord,
  CustomerAddressType,
} from '../../services/salesService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ConfirmActionModal } from '../core1_hrd/ConfirmActionModal';
import { useRBAC } from '../../hooks/useRBAC';
import {
  EXCEL_CELL,
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  ExcelWorksheetShell,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';

const emptyCustomerDraft = (): SalesCustomerPayload => ({
  customerCode: '',
  name: '',
  companyName: '',
  status: 'NEW',
  businessType: '',
  npwp: '',
  nik: '',
  taxTransactionCode: '010',
  pkpStatus: 'PKP',
  namaNpwp: '',
  alamatPajakLengkap: '',
  salesPersonId: '',
  website: '',
  creditLimit: 0,
  paymentTerm: 'NET 30',
  paymentTermsDays: 30,
  contactPersonName: '',
  contactEmail: '',
  contactPhone: '',
  address: '',
  billingAddress: '',
  city: '',
  province: '',
  zoning: '',
  postalCode: '',
  latitude: undefined,
  longitude: undefined,
  isActive: true,
});

const emptyAddressDraft = (): CustomerAddressPayload => ({
  addressLabel: '',
  addressType: 'SHIPPING',
  recipientName: '',
  recipientPhone: '',
  fullAddress: '',
  city: '',
  province: '',
  zoning: '',
  postalCode: '',
  latitude: undefined,
  longitude: undefined,
  isPrimary: false,
});

const TAX_CODES = [
  { code: '010', label: '010 — Penyerahan BKP/JKP Umum' },
  { code: '040', label: '040 — DPP Nilai Lain' },
  { code: '070', label: '070 — Kawasan Berikat / PPN Tidak Dipungut' },
  { code: '080', label: '080 — PPN Dibebaskan' },
];

const PAYMENT_TERMS = ['COD', 'CBD', 'NET 7', 'NET 14', 'NET 30', 'NET 45', 'NET 60', 'NET 90'];
const ADDRESS_TYPES: CustomerAddressType[] = ['SHIPPING', 'BILLING', 'OFFICE', 'WAREHOUSE'];

export const CustomersTab: React.FC = () => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision } = useRBAC();

  const canMutate = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'FINANCE';
  const canDelete = isSuperAdmin || isExecutive || (isAdminBidang && (userDivision === 'SALES' || userDivision === 'FINANCE'));

  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [pkpFilter, setPkpFilter] = useState('ALL');
  const [zoningFilter, setZoningFilter] = useState('');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SalesCustomerPayload>(emptyCustomerDraft);
  const [deleteTarget, setDeleteTarget] = useState<SalesCustomerRecord | null>(null);

  // Multi-address inline state per expanded customer
  const [addrAddingFor, setAddrAddingFor] = useState<string | null>(null);
  const [addrEditingId, setAddrEditingId] = useState<string | null>(null);
  const [addrDraft, setAddrDraft] = useState<CustomerAddressPayload>(emptyAddressDraft);

  const { data: res, isLoading } = useQuery({
    queryKey: ['salesCustomers', page, search, statusFilter, pkpFilter, zoningFilter],
    queryFn: () =>
      listSalesCustomersApi({
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter,
        pkpStatus: pkpFilter,
        zoning: zoningFilter || undefined,
      }),
  });
  const customers = res?.data || [];
  const totalPages = res?.meta?.totalPages || res?.meta?.total_pages || 1;
  const totalItems = res?.meta?.totalItems ?? res?.meta?.total;

  const { data: salesEmployees = [] } = useQuery({
    queryKey: ['salesDropdownEmployees'],
    queryFn: listSalesDropdownEmployeesApi,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesCustomers'] });
    queryClient.invalidateQueries({ queryKey: ['salesDropdownCustomers'] });
  };

  const saveCustomerMut = useMutation({
    mutationFn: async () => {
      const payload: SalesCustomerPayload = {
        ...draft,
        companyName: draft.companyName?.trim() || draft.name.trim(),
        salesPersonId: draft.salesPersonId || null,
        customerCode: draft.customerCode?.trim() || undefined,
        latitude: draft.latitude !== undefined && !Number.isNaN(Number(draft.latitude)) ? Number(draft.latitude) : null,
        longitude: draft.longitude !== undefined && !Number.isNaN(Number(draft.longitude)) ? Number(draft.longitude) : null,
      };
      if (editingId) {
        return updateSalesCustomerApi(editingId, payload);
      }
      return createSalesCustomerApi(payload);
    },
    onSuccess: () => {
      toast.success(editingId ? 'Data customer berhasil diperbarui' : 'Customer baru berhasil ditambahkan');
      invalidate();
      setFormOpen(false);
      setEditingId(null);
      setDraft(emptyCustomerDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan data customer')),
  });

  const deleteCustomerMut = useMutation({
    mutationFn: (id: string) => deleteSalesCustomerApi(id),
    onSuccess: () => {
      toast.success('Customer berhasil dihapus');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus customer')),
  });

  const saveAddressMut = useMutation({
    mutationFn: async ({ customerId }: { customerId: string }) => {
      const payload: CustomerAddressPayload = {
        ...addrDraft,
        latitude:
          addrDraft.latitude !== undefined && addrDraft.latitude !== null && !Number.isNaN(Number(addrDraft.latitude))
            ? Number(addrDraft.latitude)
            : null,
        longitude:
          addrDraft.longitude !== undefined && addrDraft.longitude !== null && !Number.isNaN(Number(addrDraft.longitude))
            ? Number(addrDraft.longitude)
            : null,
      };
      if (addrEditingId) {
        return updateCustomerAddressApi(customerId, addrEditingId, payload);
      }
      return createCustomerAddressApi(customerId, payload);
    },
    onSuccess: () => {
      toast.success(addrEditingId ? 'Alamat berhasil diperbarui' : 'Alamat baru berhasil ditambahkan');
      invalidate();
      setAddrAddingFor(null);
      setAddrEditingId(null);
      setAddrDraft(emptyAddressDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan alamat customer')),
  });

  const deleteAddressMut = useMutation({
    mutationFn: ({ customerId, addressId }: { customerId: string; addressId: string }) =>
      deleteCustomerAddressApi(customerId, addressId),
    onSuccess: () => {
      toast.success('Alamat berhasil dihapus');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus alamat')),
  });

  const openCreate = () => {
    setEditingId(null);
    setDraft(emptyCustomerDraft());
    setFormOpen(true);
  };

  const openEdit = (c: SalesCustomerRecord) => {
    setEditingId(c.id);
    setDraft({
      customerCode: c.customerCode,
      name: c.name,
      companyName: c.companyName,
      status: (c.status === 'NEW' ? 'NEW' : 'OLD') as 'NEW' | 'OLD',
      businessType: c.businessType || '',
      npwp: c.npwp || '',
      nik: c.nik || '',
      taxTransactionCode: c.taxTransactionCode || '010',
      pkpStatus: (c.pkpStatus === 'PKP' ? 'PKP' : 'NON_PKP') as 'PKP' | 'NON_PKP',
      namaNpwp: c.namaNpwp || '',
      alamatPajakLengkap: c.alamatPajakLengkap || '',
      salesPersonId: c.salesPersonId || '',
      website: c.website || '',
      creditLimit: c.creditLimit,
      paymentTerm: c.paymentTerm,
      paymentTermsDays: c.paymentTermsDays,
      contactPersonName: c.contactPersonName || '',
      contactEmail: c.contactEmail || '',
      contactPhone: c.contactPhone || '',
      address: c.address || '',
      billingAddress: c.billingAddress || '',
      city: c.city || '',
      province: c.province || '',
      zoning: c.zoning || '',
      postalCode: c.postalCode || '',
      latitude: c.latitude ?? undefined,
      longitude: c.longitude ?? undefined,
      isActive: c.isActive,
    });
    setFormOpen(true);
  };

  const startEditAddress = (customerId: string, a: CustomerAddressRecord) => {
    setAddrAddingFor(customerId);
    setAddrEditingId(a.id);
    setAddrDraft({
      addressLabel: a.addressLabel,
      addressType: (ADDRESS_TYPES.includes(a.addressType as CustomerAddressType)
        ? a.addressType
        : 'SHIPPING') as CustomerAddressType,
      recipientName: a.recipientName || '',
      recipientPhone: a.recipientPhone || '',
      fullAddress: a.fullAddress,
      city: a.city || '',
      province: a.province || '',
      zoning: a.zoning || '',
      postalCode: a.postalCode || '',
      latitude: a.latitude ?? undefined,
      longitude: a.longitude ?? undefined,
      isPrimary: a.isPrimary,
    });
  };

  const handleSaveCustomer = () => {
    if (!draft.name.trim()) {
      toast.error('Nama Customer wajib diisi');
      return;
    }
    saveCustomerMut.mutate();
  };

  const totalCreditLimit = useMemo(
    () => customers.reduce((sum, c) => sum + Number(c.creditLimit || 0), 0),
    [customers]
  );

  const excelColumns: ExcelColumn<SalesCustomerRecord>[] = [
    { key: 'customerCode', header: 'Kode Customer', mono: true, getValue: (c) => c.customerCode },
    { key: 'name', header: 'Nama Perusahaan', minWidth: 'min-w-[200px]', getValue: (c) => c.name },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (c) => c.status,
      render: (c) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.status === 'NEW' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
          {c.status}
        </span>
      ),
    },
    { key: 'businessType', header: 'Bidang Usaha', getValue: (c) => c.businessType || '-' },
    { key: 'pkpStatus', header: 'PKP', align: 'center', getValue: (c) => c.pkpStatus },
    { key: 'taxTransactionCode', header: 'Kode Pajak', align: 'center', mono: true, getValue: (c) => c.taxTransactionCode || '-' },
    { key: 'npwp', header: 'NPWP', mono: true, getValue: (c) => c.npwp || '-' },
    { key: 'nik', header: 'NIK', mono: true, getValue: (c) => c.nik || '-' },
    { key: 'namaNpwp', header: 'Nama NPWP', minWidth: 'min-w-[160px]', getValue: (c) => c.namaNpwp || '-' },
    { key: 'paymentTerm', header: 'Payment Term', align: 'center', getValue: (c) => c.paymentTerm },
    {
      key: 'creditLimit',
      header: 'Credit Limit (IDR)',
      align: 'right',
      mono: true,
      getValue: (c) => Number(c.creditLimit || 0),
      render: (c) => <span className="font-bold">{formatIDR(c.creditLimit)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalCreditLimit)}</span>,
    },
    { key: 'salesPersonName', header: 'Sales Person', getValue: (c) => c.salesPersonName || '-' },
    { key: 'zoning', header: 'Zonasi', getValue: (c) => c.zoning || '-' },
    { key: 'city', header: 'Kota', getValue: (c) => c.city || '-' },
    { key: 'province', header: 'Provinsi', getValue: (c) => c.province || '-' },
    { key: 'contactPersonName', header: 'PIC Customer', getValue: (c) => c.contactPersonName || '-' },
    { key: 'contactPhone', header: 'Telepon PIC', mono: true, getValue: (c) => c.contactPhone || '-' },
    { key: 'contactEmail', header: 'Email PIC', getValue: (c) => c.contactEmail || '-' },
    { key: 'address', header: 'Alamat Utama', minWidth: 'min-w-[220px]', getValue: (c) => c.address || '-' },
    { key: 'addressesCount', header: 'Jml Alamat', align: 'center', mono: true, getValue: (c) => c.addresses.length },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (c) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {canMutate && (
            <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button onClick={() => setDeleteTarget(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer" title="Hapus">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const handleExportCsv = () => {
    exportExcelCsv(
      'master-customers-sales',
      excelColumns.filter((c) => c.key !== 'actions'),
      customers
    );
  };

  // Full-page Excel Worksheet Form for Create / Edit
  if (formOpen) {
    const editingCustomer = editingId ? customers.find((c) => c.id === editingId) : null;
    return (
      <ExcelWorksheetShell
        onBack={() => {
          setFormOpen(false);
          setEditingId(null);
        }}
        docTitle={draft.customerCode || 'AUTO-CUST'}
        badge={
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${editingId ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700'}`}>
            {editingId ? 'EDIT CUSTOMER' : 'BARU'}
          </span>
        }
        formCode="FORM MASTER CUSTOMER (2.1.1)"
        sheetTitle={editingId ? `Edit Master Customer — ${draft.name}` : 'Input Master Customer Baru, Pajak & Zonasi'}
        modeHint="Worksheet Master Customer"
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
            >
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              onClick={handleSaveCustomer}
              disabled={saveCustomerMut.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {saveCustomerMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{editingId ? 'Simpan Perubahan' : 'Simpan Customer'}</span>
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Section 1: Identitas & Status */}
          <div className="overflow-x-auto">
            <div className="text-xs font-black text-emerald-800 uppercase tracking-wider mb-2">
              A. Identitas Perusahaan &amp; Status Customer
            </div>
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className={`${EXCEL_CELL.label} w-48`}>Kode Customer</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.customerCode || ''}
                      onChange={(e) => setDraft({ ...draft, customerCode: e.target.value })}
                      placeholder="Kosongkan untuk auto-generate"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                  <td className={`${EXCEL_CELL.label} w-48`}>Status Customer *</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.status}
                      onChange={(e) => setDraft({ ...draft, status: e.target.value as 'NEW' | 'OLD' })}
                      className={`${EXCEL_CELL.input} font-bold`}
                    >
                      <option value="NEW">NEW (Customer Baru)</option>
                      <option value="OLD">OLD (Customer Lama)</option>
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Nama Perusahaan *</td>
                  <td className={EXCEL_CELL.value} colSpan={3}>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value, companyName: e.target.value })}
                      placeholder="PT Contoh Industri Indonesia"
                      className={`${EXCEL_CELL.input} font-bold`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Bidang Usaha</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.businessType || ''}
                      onChange={(e) => setDraft({ ...draft, businessType: e.target.value })}
                      placeholder="Automotive / Electronics / Packaging"
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Sales Person (PIC)</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.salesPersonId || ''}
                      onChange={(e) => setDraft({ ...draft, salesPersonId: e.target.value })}
                      className={EXCEL_CELL.input}
                    >
                      <option value="">-- Pilih Sales Person --</option>
                      {salesEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName} {emp.nik ? `(${emp.nik})` : ''}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Section 2: Perpajakan & Termin Pembayaran */}
          <div className="overflow-x-auto">
            <div className="text-xs font-black text-emerald-800 uppercase tracking-wider mb-2">
              B. Perpajakan (NPWP / NIK / PKP) &amp; Termin Pembayaran
            </div>
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className={`${EXCEL_CELL.label} w-48`}>Status PKP</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.pkpStatus}
                      onChange={(e) => setDraft({ ...draft, pkpStatus: e.target.value as 'PKP' | 'NON_PKP' })}
                      className={`${EXCEL_CELL.input} font-bold`}
                    >
                      <option value="PKP">PKP (Pengusaha Kena Pajak)</option>
                      <option value="NON_PKP">NON_PKP</option>
                    </select>
                  </td>
                  <td className={`${EXCEL_CELL.label} w-48`}>Kode Transaksi Pajak</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.taxTransactionCode || '010'}
                      onChange={(e) => setDraft({ ...draft, taxTransactionCode: e.target.value })}
                      className={EXCEL_CELL.input}
                    >
                      {TAX_CODES.map((tc) => (
                        <option key={tc.code} value={tc.code}>{tc.label}</option>
                      ))}
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>NPWP (15/16 Digit)</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.npwp || ''}
                      onChange={(e) => setDraft({ ...draft, npwp: e.target.value })}
                      placeholder="01.234.567.8-901.000"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>NIK</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.nik || ''}
                      onChange={(e) => setDraft({ ...draft, nik: e.target.value })}
                      placeholder="3275xxxxxxxxxxxx"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Nama Sesuai NPWP</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.namaNpwp || ''}
                      onChange={(e) => setDraft({ ...draft, namaNpwp: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Alamat Pajak Lengkap</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.alamatPajakLengkap || ''}
                      onChange={(e) => setDraft({ ...draft, alamatPajakLengkap: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Payment Term</td>
                  <td className={EXCEL_CELL.value}>
                    <select
                      value={draft.paymentTerm || 'NET 30'}
                      onChange={(e) => {
                        const pt = e.target.value;
                        const m = pt.match(/\d+/);
                        setDraft({ ...draft, paymentTerm: pt, paymentTermsDays: m ? Number(m[0]) : 0 });
                      }}
                      className={`${EXCEL_CELL.input} font-bold`}
                    >
                      {PAYMENT_TERMS.map((pt) => (
                        <option key={pt} value={pt}>{pt}</option>
                      ))}
                    </select>
                  </td>
                  <td className={EXCEL_CELL.label}>Credit Limit (IDR)</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      min={0}
                      value={draft.creditLimit || 0}
                      onChange={(e) => setDraft({ ...draft, creditLimit: Number(e.target.value) || 0 })}
                      className={`${EXCEL_CELL.input} font-mono text-right`}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Section 3: Kontak, Zonasi & Alamat */}
          <div className="overflow-x-auto">
            <div className="text-xs font-black text-emerald-800 uppercase tracking-wider mb-2">
              C. Kontak PIC, Zonasi Wilayah &amp; Alamat Kantor Utama
            </div>
            <table className="w-full border-collapse">
              <tbody>
                <tr>
                  <td className={`${EXCEL_CELL.label} w-48`}>Nama PIC Customer</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.contactPersonName || ''}
                      onChange={(e) => setDraft({ ...draft, contactPersonName: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <td className={`${EXCEL_CELL.label} w-48`}>Telepon PIC</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.contactPhone || ''}
                      onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })}
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Email PIC</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="email"
                      value={draft.contactEmail || ''}
                      onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Zonasi Wilayah</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.zoning || ''}
                      onChange={(e) => setDraft({ ...draft, zoning: e.target.value })}
                      placeholder="JABODETABEK / KARAWANG / JAWA TIMUR"
                      className={`${EXCEL_CELL.input} font-bold`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Kota</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.city || ''}
                      onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Provinsi</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="text"
                      value={draft.province || ''}
                      onChange={(e) => setDraft({ ...draft, province: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Latitude</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      step="any"
                      value={draft.latitude ?? ''}
                      onChange={(e) => setDraft({ ...draft, latitude: e.target.value === '' ? undefined : Number(e.target.value) })}
                      placeholder="-6.2088"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                  <td className={EXCEL_CELL.label}>Longitude</td>
                  <td className={EXCEL_CELL.value}>
                    <input
                      type="number"
                      step="any"
                      value={draft.longitude ?? ''}
                      onChange={(e) => setDraft({ ...draft, longitude: e.target.value === '' ? undefined : Number(e.target.value) })}
                      placeholder="106.8456"
                      className={`${EXCEL_CELL.input} font-mono`}
                    />
                  </td>
                </tr>
                <tr>
                  <td className={EXCEL_CELL.label}>Alamat Kantor Utama</td>
                  <td className={EXCEL_CELL.value} colSpan={3}>
                    <textarea
                      rows={2}
                      value={draft.address || ''}
                      onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                      className={EXCEL_CELL.input}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {editingCustomer && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-600">
              <strong>Info Multi-Alamat:</strong> Customer ini memiliki{' '}
              <strong className="text-slate-900">{editingCustomer.addresses.length} alamat terdaftar</strong>. Anda dapat mengelola multi-alamat pengiriman/gudang dari daftar customer.
            </div>
          )}
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama, kode, NPWP..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="NEW">NEW (Baru)</option>
            <option value="OLD">OLD (Lama)</option>
          </select>
          <select
            value={pkpFilter}
            onChange={(e) => {
              setPkpFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">PKP &amp; Non-PKP</option>
            <option value="PKP">PKP</option>
            <option value="NON_PKP">NON-PKP</option>
          </select>
          <input
            type="text"
            value={zoningFilter}
            onChange={(e) => {
              setZoningFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter Zonasi..."
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 w-36 outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExcelViewToggle
            value={tableStyle}
            onChange={setTableStyle}
            onExport={handleExportCsv}
            exportDisabled={customers.length === 0}
          />
          {canMutate && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Customer</span>
            </button>
          )}
        </div>
      </div>

      {/* Excel View vs Ringkas View */}
      {tableStyle === 'excel' ? (
        <ExcelSpreadsheetTable
          title="Master Customer & Pajak — Tabel Excel"
          subtitle="Klik baris untuk edit • Geser horizontal untuk membandingkan seluruh kolom"
          columns={excelColumns}
          rows={customers}
          rowKey={(c) => c.id}
          isLoading={isLoading}
          emptyText="Belum ada data customer sesuai filter."
          onRowClick={canMutate ? openEdit : undefined}
          footerLabel="TOTAL"
          pagination={{
            page,
            totalPages,
            totalItems,
            unitLabel: 'customer',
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
                  <th className="px-2.5 py-2.5 border-r border-slate-200 w-9"></th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Kode &amp; Customer</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Status &amp; Pajak</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Zonasi &amp; Sales</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Termin &amp; Plafon</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">PIC &amp; Multi-Alamat</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Master Customer...
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Belum ada data customer sesuai filter.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => {
                    const isExpanded = expandedId === c.id;
                    return (
                      <React.Fragment key={c.id}>
                        <tr className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-2.5 py-2.5 border-r border-slate-200 text-center">
                            <button
                              onClick={() => setExpandedId(isExpanded ? null : c.id)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                              title="Kelola Multi-Alamat"
                            >
                              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-mono font-bold text-xs text-blue-700">{c.customerCode}</div>
                            <div className="font-semibold text-slate-900">{c.name}</div>
                            {c.businessType && <div className="text-xs text-slate-500">{c.businessType}</div>}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.status === 'NEW' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                                {c.status}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.pkpStatus === 'PKP' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
                                {c.pkpStatus} {c.taxTransactionCode ? `(${c.taxTransactionCode})` : ''}
                              </span>
                            </div>
                            {c.npwp && <div className="font-mono text-xs text-slate-600">NPWP: {c.npwp}</div>}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-800">{c.zoning || c.province || c.city || '-'}</div>
                            <div className="text-xs text-slate-500">Sales: {c.salesPersonName || '-'}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right whitespace-nowrap">
                            <div className="font-bold text-slate-800">{c.paymentTerm}</div>
                            <div className="font-mono text-xs text-slate-600">{formatIDR(c.creditLimit)}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-medium text-slate-800">{c.contactPersonName || '-'}</div>
                            <button
                              onClick={() => setExpandedId(isExpanded ? null : c.id)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>{c.addresses.length} Alamat</span>
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canMutate && (
                                <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button onClick={() => setDeleteTarget(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer" title="Hapus">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Expanded Multi-Alamat Panel */}
                        {isExpanded && (
                          <tr className="bg-emerald-50/30">
                            <td colSpan={7} className="p-4">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                      <MapPin className="w-4 h-4 text-emerald-600" />
                                      Multi-Alamat Customer — {c.name}
                                    </h4>
                                    {c.address && (
                                      <p className="text-xs text-slate-500 mt-0.5">
                                        Alamat Utama: {c.address} {c.city ? `, ${c.city}` : ''}
                                      </p>
                                    )}
                                  </div>
                                  {canMutate && (
                                    <button
                                      onClick={() => {
                                        setAddrAddingFor(c.id);
                                        setAddrEditingId(null);
                                        setAddrDraft(emptyAddressDraft());
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Tambah Alamat</span>
                                    </button>
                                  )}
                                </div>

                                {addrAddingFor === c.id && (
                                  <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                                    <table className="w-full border-collapse">
                                      <tbody>
                                        <tr>
                                          <td className={`${EXCEL_CELL.label} w-40`}>Label Alamat *</td>
                                          <td className={EXCEL_CELL.value}>
                                            <input type="text" value={addrDraft.addressLabel} onChange={(e) => setAddrDraft({ ...addrDraft, addressLabel: e.target.value })} placeholder="Plant 2 Cikarang" className={EXCEL_CELL.input} />
                                          </td>
                                          <td className={`${EXCEL_CELL.label} w-40`}>Tipe Alamat</td>
                                          <td className={EXCEL_CELL.value}>
                                            <select value={addrDraft.addressType} onChange={(e) => setAddrDraft({ ...addrDraft, addressType: e.target.value as CustomerAddressType })} className={EXCEL_CELL.input}>
                                              {ADDRESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                            </select>
                                          </td>
                                        </tr>
                                        <tr>
                                          <td className={EXCEL_CELL.label}>Penerima / PIC</td>
                                          <td className={EXCEL_CELL.value}>
                                            <input type="text" value={addrDraft.recipientName || ''} onChange={(e) => setAddrDraft({ ...addrDraft, recipientName: e.target.value })} className={EXCEL_CELL.input} />
                                          </td>
                                          <td className={EXCEL_CELL.label}>Telepon Penerima</td>
                                          <td className={EXCEL_CELL.value}>
                                            <input type="text" value={addrDraft.recipientPhone || ''} onChange={(e) => setAddrDraft({ ...addrDraft, recipientPhone: e.target.value })} className={EXCEL_CELL.input} />
                                          </td>
                                        </tr>
                                        <tr>
                                          <td className={EXCEL_CELL.label}>Alamat Lengkap *</td>
                                          <td className={EXCEL_CELL.value} colSpan={3}>
                                            <input type="text" value={addrDraft.fullAddress} onChange={(e) => setAddrDraft({ ...addrDraft, fullAddress: e.target.value })} className={EXCEL_CELL.input} />
                                          </td>
                                        </tr>
                                        <tr>
                                          <td className={EXCEL_CELL.label}>Kota / Provinsi</td>
                                          <td className={EXCEL_CELL.value}>
                                            <div className="flex">
                                              <input type="text" placeholder="Kota" value={addrDraft.city || ''} onChange={(e) => setAddrDraft({ ...addrDraft, city: e.target.value })} className={`${EXCEL_CELL.input} border-r border-slate-200`} />
                                              <input type="text" placeholder="Provinsi" value={addrDraft.province || ''} onChange={(e) => setAddrDraft({ ...addrDraft, province: e.target.value })} className={EXCEL_CELL.input} />
                                            </div>
                                          </td>
                                          <td className={EXCEL_CELL.label}>Zonasi</td>
                                          <td className={EXCEL_CELL.value}>
                                            <input type="text" value={addrDraft.zoning || ''} onChange={(e) => setAddrDraft({ ...addrDraft, zoning: e.target.value })} placeholder="CIKARANG / KARAWANG" className={EXCEL_CELL.input} />
                                          </td>
                                        </tr>
                                      </tbody>
                                    </table>
                                    <div className="px-3 py-2 bg-slate-50 border-t border-slate-300 flex items-center justify-between">
                                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                                        <input type="checkbox" checked={Boolean(addrDraft.isPrimary)} onChange={(e) => setAddrDraft({ ...addrDraft, isPrimary: e.target.checked })} />
                                        <span>Jadikan Alamat Utama (Primary)</span>
                                      </label>
                                      <div className="flex gap-2">
                                        <button type="button" onClick={() => { setAddrAddingFor(null); setAddrEditingId(null); }} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-600 cursor-pointer">Batal</button>
                                        <button
                                          type="button"
                                          disabled={saveAddressMut.isPending}
                                          onClick={() => {
                                            if (!addrDraft.addressLabel.trim() || !addrDraft.fullAddress.trim()) {
                                              toast.error('Label & Alamat Lengkap wajib diisi');
                                              return;
                                            }
                                            saveAddressMut.mutate({ customerId: c.id });
                                          }}
                                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                        >
                                          <Save className="w-3.5 h-3.5" /> Simpan Alamat
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {c.addresses.length === 0 ? (
                                  <div className="text-xs text-slate-500 italic bg-white p-3 rounded-xl border border-dashed border-slate-300">
                                    Belum ada multi-alamat terdaftar untuk customer ini.
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {c.addresses.map((a) => (
                                      <div key={a.id} className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col justify-between gap-2">
                                        <div>
                                          <div className="flex items-center justify-between gap-1">
                                            <span className="font-bold text-xs text-slate-900 flex items-center gap-1">
                                              {a.isPrimary && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />}
                                              {a.addressLabel}
                                            </span>
                                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">{a.addressType}</span>
                                          </div>
                                          <p className="text-xs text-slate-600 mt-1">{a.fullAddress}</p>
                                          <div className="text-[11px] text-slate-500 mt-1">
                                            {[a.city, a.province, a.zoning ? `Zona: ${a.zoning}` : null].filter(Boolean).join(' • ')}
                                          </div>
                                        </div>
                                        {canMutate && (
                                          <div className="flex justify-end gap-1.5 pt-2 border-t border-slate-100">
                                            <button onClick={() => startEditAddress(c.id, a)} className="px-2 py-1 rounded text-xs font-bold text-blue-600 hover:bg-blue-50 cursor-pointer">Edit</button>
                                            <button onClick={() => deleteAddressMut.mutate({ customerId: c.id, addressId: a.id })} className="px-2 py-1 rounded text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer">Hapus</button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>
              Halaman <strong className="text-slate-900">{page}</strong> dari <strong className="text-slate-900">{totalPages}</strong>
            </span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Customer"
        message={`Yakin ingin menghapus customer ${deleteTarget?.name || ''} (${deleteTarget?.customerCode || ''})?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deleteCustomerMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteCustomerMut.mutate(deleteTarget.id)}
      />
    </div>
  );
};
