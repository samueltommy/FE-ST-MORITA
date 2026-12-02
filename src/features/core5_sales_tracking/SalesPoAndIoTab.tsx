import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Save,
  X,
  Upload,
  ExternalLink,
  ArrowRightCircle,
  Printer,
  Loader2,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSalesCustomerPosApi,
  createSalesCustomerPoApi,
  updateSalesCustomerPoApi,
  deleteSalesCustomerPoApi,
  listSalesIncomingOrdersApi,
  createSalesIncomingOrderApi,
  createSalesIncomingOrderFromQuotationApi,
  deleteSalesIncomingOrderApi,
  confirmSalesIoManagerMarketingApi,
  confirmSalesIoCostControlApi,
  printSalesIncomingOrderApi,
  listSalesQuotationsApi,
  listSalesDropdownCustomersApi,
  listSalesDropdownItemsApi,
  uploadSalesDocumentApi,
  resolveSalesFileUrl,
  extractSalesErrorMessage,
  SalesCustomerPoPayload,
  SalesCustomerPoRecord,
  SalesCustomerPoItemPayload,
  SalesIncomingOrderRecord,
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

const todayStr = () => new Date().toISOString().split('T')[0];

interface Props {
  initialSection?: 'po' | 'io';
}

const emptyPoDraft = (): SalesCustomerPoPayload => ({
  poNumber: '',
  customerId: '',
  quotationId: '',
  date: todayStr(),
  paymentTerm: 'NET 30',
  discount: 0,
  freight: 0,
  taxRate: 11,
  fileUrl: '',
  emailSender: '',
  emailSubject: '',
  notes: '',
  status: 'OPEN',
  items: [{ itemId: '', qty: 1, unitPrice: 0, deliveryDeadline: '' }],
});

export const SalesPoAndIoTab: React.FC<Props> = ({ initialSection = 'po' }) => {
  const queryClient = useQueryClient();
  const { isSuperAdmin, isExecutive, isAdminBidang, userDivision, hasPermission } = useRBAC();

  const canMutatePo = isSuperAdmin || isExecutive || userDivision === 'SALES' || userDivision === 'FINANCE';
  const canConfirmMgrMkt = isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'SALES');
  const canConfirmCostCtrl =
    isSuperAdmin || isExecutive || (isAdminBidang && userDivision === 'FINANCE') || hasPermission('cost_control:margin:approve');

  const [section, setSection] = useState<'po' | 'io'>(initialSection);
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');

  // PO States
  const [poPage, setPoPage] = useState(1);
  const [poSearch, setPoSearch] = useState('');
  const [poStatus, setPoStatus] = useState('ALL');
  const [poFormOpen, setPoFormOpen] = useState(false);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [poDraft, setPoDraft] = useState<SalesCustomerPoPayload>(emptyPoDraft);
  const [uploadingPo, setUploadingPo] = useState(false);
  const [deletePoTarget, setDeletePoTarget] = useState<SalesCustomerPoRecord | null>(null);

  // Convert PO -> IO Worksheet
  const [convertPoTarget, setConvertPoTarget] = useState<SalesCustomerPoRecord | null>(null);
  const [ioEstDate, setIoEstDate] = useState('');
  const [ioDeliverTo, setIoDeliverTo] = useState('');
  const [ioNotes, setIoNotes] = useState('');

  // Create IO Directly from Quotation Worksheet
  const [fromQuoteOpen, setFromQuoteOpen] = useState(false);
  const [fqQuotationId, setFqQuotationId] = useState('');
  const [fqPoNumber, setFqPoNumber] = useState('');
  const [fqPoDate, setFqPoDate] = useState(todayStr());
  const [fqNotes, setFqNotes] = useState('');

  // IO States
  const [ioPage, setIoPage] = useState(1);
  const [ioStatus, setIoStatus] = useState('ALL');
  const [deleteIoTarget, setDeleteIoTarget] = useState<SalesIncomingOrderRecord | null>(null);

  const { data: poRes, isLoading: poLoading } = useQuery({
    queryKey: ['salesCustomerPos', poPage, poSearch, poStatus],
    queryFn: () =>
      listSalesCustomerPosApi({
        page: poPage,
        limit: 20,
        search: poSearch || undefined,
        status: poStatus,
      }),
  });
  const pos = poRes?.data || [];
  const poTotalPages = poRes?.meta?.totalPages || poRes?.meta?.total_pages || 1;
  const poTotalItems = poRes?.meta?.totalItems ?? poRes?.meta?.total;

  const { data: ioRes, isLoading: ioLoading } = useQuery({
    queryKey: ['salesIncomingOrders', ioPage, ioStatus],
    queryFn: () => listSalesIncomingOrdersApi({ page: ioPage, limit: 20, status: ioStatus }),
  });
  const ios = ioRes?.data || [];
  const ioTotalPages = ioRes?.meta?.totalPages || ioRes?.meta?.total_pages || 1;
  const ioTotalItems = ioRes?.meta?.totalItems ?? ioRes?.meta?.total;

  const { data: customers = [] } = useQuery({
    queryKey: ['salesDropdownCustomers'],
    queryFn: listSalesDropdownCustomersApi,
  });
  const { data: items = [] } = useQuery({
    queryKey: ['salesDropdownItems'],
    queryFn: listSalesDropdownItemsApi,
  });
  const { data: approvedQuotesRes } = useQuery({
    queryKey: ['salesApprovedQuotationsDropdown'],
    queryFn: () => listSalesQuotationsApi({ page: 1, limit: 100 }),
  });
  const allQuotes = approvedQuotesRes?.data || [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['salesCustomerPos'] });
    queryClient.invalidateQueries({ queryKey: ['salesIncomingOrders'] });
    queryClient.invalidateQueries({ queryKey: ['financeCustomerPos'] });
    queryClient.invalidateQueries({ queryKey: ['financeIncomingOrders'] });
  };

  const poSubtotal = poDraft.items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0);
  const poDpp = Math.max(0, poSubtotal - (Number(poDraft.discount) || 0) + (Number(poDraft.freight) || 0));
  const poGrandTotal = poDpp + poDpp * ((Number(poDraft.taxRate) || 0) / 100);

  const savePoMut = useMutation({
    mutationFn: async () => {
      const cleanItems = poDraft.items.filter((x) => x.itemId).map((x) => ({
        itemId: x.itemId,
        qty: Number(x.qty) || 1,
        unitPrice: Number(x.unitPrice) || 0,
        deliveryDeadline: x.deliveryDeadline || null,
      }));
      const payload: SalesCustomerPoPayload = {
        ...poDraft,
        quotationId: poDraft.quotationId || null,
        totalAmount: Math.round(poGrandTotal),
        items: cleanItems,
      };
      if (editingPoId) return updateSalesCustomerPoApi(editingPoId, payload);
      return createSalesCustomerPoApi(payload);
    },
    onSuccess: () => {
      toast.success(editingPoId ? 'PO Customer berhasil diperbarui' : 'PO Customer berhasil disimpan');
      invalidate();
      setPoFormOpen(false);
      setEditingPoId(null);
      setPoDraft(emptyPoDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menyimpan PO Customer')),
  });

  const deletePoMut = useMutation({
    mutationFn: (id: string) => deleteSalesCustomerPoApi(id),
    onSuccess: () => {
      toast.success('PO Customer berhasil dihapus');
      invalidate();
      setDeletePoTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal menghapus PO Customer')),
  });

  const convertToIoMut = useMutation({
    mutationFn: () => {
      if (!convertPoTarget) throw new Error('PO belum dipilih');
      return createSalesIncomingOrderApi({
        customerPoId: convertPoTarget.id,
        date: todayStr(),
        estimatedDeliveryDate: ioEstDate || null,
        deliverTo: ioDeliverTo || null,
        notes: ioNotes || null,
      });
    },
    onSuccess: () => {
      toast.success('PO Customer berhasil dikonversi menjadi Incoming Order (IO)');
      invalidate();
      setConvertPoTarget(null);
      setIoEstDate('');
      setIoDeliverTo('');
      setIoNotes('');
      setSection('io');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal mengonversi PO ke IO')),
  });

  const createFromQuoteMut = useMutation({
    mutationFn: async () => {
      const q = allQuotes.find((x) => x.id === fqQuotationId);
      if (!q) throw new Error('Pilih Quotation terlebih dahulu');
      if (!fqPoNumber.trim()) throw new Error('Nomor PO Customer wajib diisi');
      return createSalesIncomingOrderFromQuotationApi({
        quotationId: q.id,
        customerPoNumber: fqPoNumber.trim(),
        customerPoDate: fqPoDate,
        notes: fqNotes || null,
        items: q.items.map((it) => ({
          itemId: it.itemId,
          orderedQty: it.qty,
          unitPrice: it.unitPrice,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Incoming Order berhasil diterbitkan langsung dari Quotation');
      invalidate();
      setFromQuoteOpen(false);
      setFqQuotationId('');
      setFqPoNumber('');
      setFqNotes('');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal membuat IO dari Quotation')),
  });

  const deleteIoMut = useMutation({
    mutationFn: (id: string) => deleteSalesIncomingOrderApi(id),
    onSuccess: () => {
      toast.success('Incoming Order berhasil dibatalkan');
      invalidate();
      setDeleteIoTarget(null);
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal membatalkan IO')),
  });

  const confirmIoMgrMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      confirmSalesIoManagerMarketingApi(id, action),
    onSuccess: () => {
      toast.success('Konfirmasi Manager Marketing pada IO berhasil');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal konfirmasi Manager Marketing')),
  });

  const confirmIoCcMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' }) =>
      confirmSalesIoCostControlApi(id, action),
    onSuccess: () => {
      toast.success('Konfirmasi Cost Control pada IO berhasil');
      invalidate();
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal konfirmasi Cost Control')),
  });

  const handleUploadPoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPo(true);
    try {
      const uploaded = await uploadSalesDocumentApi('customer_po', file);
      setPoDraft((prev) => ({ ...prev, fileUrl: uploaded.fileUrl }));
      toast.success(`Lampiran PO (${uploaded.fileName}) berhasil diunggah`);
    } catch (err) {
      toast.error(extractSalesErrorMessage(err, 'Gagal mengunggah file PO'));
    } finally {
      setUploadingPo(false);
    }
  };

  const updatePoItem = (idx: number, patch: Partial<SalesCustomerPoItemPayload>) => {
    setPoDraft((prev) => ({
      ...prev,
      items: prev.items.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    }));
  };

  const openEditPo = (po: SalesCustomerPoRecord) => {
    setEditingPoId(po.id);
    setPoDraft({
      poNumber: po.poNumber,
      customerId: po.customerId,
      quotationId: po.quotationId || '',
      date: po.date,
      paymentTerm: po.paymentTerm || 'NET 30',
      discount: po.discount,
      freight: po.freight,
      taxRate: po.taxRate,
      fileUrl: po.fileUrl || '',
      emailSender: po.emailSender || '',
      emailSubject: po.emailSubject || '',
      notes: po.notes || '',
      status: po.status,
      items: po.items.length > 0 ? po.items : [{ itemId: '', qty: 1, unitPrice: 0, deliveryDeadline: '' }],
    });
    setPoFormOpen(true);
  };

  const badgeTone = (st: string) => {
    const s = st.toUpperCase();
    if (s.includes('APPROVED') || s.includes('CONFIRMED') || s.includes('CONVERTED')) return 'bg-emerald-100 text-emerald-800';
    if (s.includes('REJECTED') || s.includes('CANCELLED')) return 'bg-rose-100 text-rose-800';
    if (s.includes('PENDING') || s === 'OPEN') return 'bg-amber-100 text-amber-800';
    return 'bg-slate-100 text-slate-700';
  };

  const totalPoSum = useMemo(() => pos.reduce((s, p) => s + Number(p.totalAmount || 0), 0), [pos]);
  const totalIoSum = useMemo(() => ios.reduce((s, io) => s + Number(io.totalAmount || 0), 0), [ios]);

  const poExcelColumns: ExcelColumn<SalesCustomerPoRecord>[] = [
    { key: 'poNumber', header: 'No. PO Customer', mono: true, getValue: (p) => p.poNumber },
    { key: 'date', header: 'Tanggal PO', mono: true, getValue: (p) => p.date },
    { key: 'customerName', header: 'Customer', minWidth: 'min-w-[180px]', getValue: (p) => p.customerName || '-' },
    { key: 'paymentTerm', header: 'Payment Term', getValue: (p) => p.paymentTerm || '-' },
    { key: 'itemsCount', header: 'Jml Item', align: 'center', mono: true, getValue: (p) => p.items.length },
    { key: 'discount', header: 'Diskon', align: 'right', mono: true, getValue: (p) => p.discount, render: (p) => formatIDR(p.discount) },
    { key: 'freight', header: 'Ongkir', align: 'right', mono: true, getValue: (p) => p.freight, render: (p) => formatIDR(p.freight) },
    { key: 'taxRate', header: 'PPN %', align: 'right', mono: true, getValue: (p) => p.taxRate },
    {
      key: 'totalAmount',
      header: 'Total Nilai PO',
      align: 'right',
      mono: true,
      getValue: (p) => p.totalAmount,
      render: (p) => <span className="font-bold">{formatIDR(p.totalAmount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalPoSum)}</span>,
    },
    { key: 'emailSender', header: 'Pengirim Email', getValue: (p) => p.emailSender || '-' },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      getValue: (p) => p.status,
      render: (p) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(p.status)}`}>{p.status}</span>,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (po) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {canMutatePo && po.status !== 'CONVERTED_TO_IO' && (
            <button onClick={() => setConvertPoTarget(po)} className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer">→ IO</button>
          )}
          {canMutatePo && (
            <button onClick={() => openEditPo(po)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
          )}
          {canMutatePo && (
            <button onClick={() => setDeletePoTarget(po)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
          )}
        </div>
      ),
    },
  ];

  const ioExcelColumns: ExcelColumn<SalesIncomingOrderRecord>[] = [
    { key: 'ioNumber', header: 'No. IO', mono: true, getValue: (io) => io.ioNumber },
    { key: 'customerPoNumber', header: 'No. PO Customer', mono: true, getValue: (io) => io.customerPoNumber || '-' },
    { key: 'date', header: 'Tanggal IO', mono: true, getValue: (io) => io.date },
    { key: 'customerName', header: 'Customer', minWidth: 'min-w-[180px]', getValue: (io) => io.customerName || '-' },
    { key: 'estimatedDeliveryDate', header: 'Est. Kirim', mono: true, getValue: (io) => io.estimatedDeliveryDate || '-' },
    { key: 'deliverTo', header: 'Tujuan Kirim', minWidth: 'min-w-[160px]', getValue: (io) => io.deliverTo || '-' },
    {
      key: 'totalAmount',
      header: 'Total Nilai IO',
      align: 'right',
      mono: true,
      getValue: (io) => io.totalAmount,
      render: (io) => <span className="font-bold">{formatIDR(io.totalAmount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalIoSum)}</span>,
    },
    {
      key: 'managerMarketingStatus',
      header: 'Konfirmasi Mgr Mkt',
      align: 'center',
      getValue: (io) => io.managerMarketingStatus,
      render: (io) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(io.managerMarketingStatus)}`}>{io.managerMarketingStatus}</span>,
    },
    {
      key: 'costControlStatus',
      header: 'Konfirmasi Cost Ctrl',
      align: 'center',
      getValue: (io) => io.costControlStatus,
      render: (io) => <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(io.costControlStatus)}`}>{io.costControlStatus}</span>,
    },
    {
      key: 'status',
      header: 'Status IO',
      align: 'center',
      getValue: (io) => io.status,
      render: (io) => <span className={`px-2 py-0.5 rounded-full text-xs font-black ${badgeTone(io.status)}`}>{io.status}</span>,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (io) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => printSalesIncomingOrderApi(io.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak IO">
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canMutatePo && (
            <button onClick={() => setDeleteIoTarget(io)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer" title="Batalkan IO">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  // Full-page Worksheet: Create / Edit PO Customer
  if (poFormOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => { setPoFormOpen(false); setEditingPoId(null); }}
        docTitle={poDraft.poNumber || 'PO-BARU'}
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">{editingPoId ? 'EDIT PO' : 'BARU'}</span>}
        formCode="FORM CUSTOMER PURCHASE ORDER (5.2.1)"
        sheetTitle={editingPoId ? `Edit PO Customer — ${poDraft.poNumber}` : 'Input Customer Purchase Order Baru'}
        modeHint="Worksheet Input PO Customer"
        actions={
          <>
            <button type="button" onClick={() => { setPoFormOpen(false); setEditingPoId(null); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button
              type="button"
              disabled={savePoMut.isPending}
              onClick={() => {
                if (!poDraft.poNumber.trim() || !poDraft.customerId) return toast.error('Nomor PO dan Customer wajib diisi');
                savePoMut.mutate();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {savePoMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan PO Customer</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-48`}>Nomor PO Customer *</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={poDraft.poNumber} onChange={(e) => setPoDraft({ ...poDraft, poNumber: e.target.value })} placeholder="PO/CUST/2026/001" className={`${EXCEL_CELL.input} font-mono font-bold`} />
                </td>
                <td className={`${EXCEL_CELL.label} w-48`}>Tanggal PO *</td>
                <td className={EXCEL_CELL.value}>
                  <input type="date" value={poDraft.date} onChange={(e) => setPoDraft({ ...poDraft, date: e.target.value })} className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Customer *</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={poDraft.customerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const c = customers.find((x) => x.id === cid);
                      setPoDraft({ ...poDraft, customerId: cid, paymentTerm: c?.paymentTerm || poDraft.paymentTerm });
                    }}
                    className={`${EXCEL_CELL.input} font-bold`}
                  >
                    <option value="">-- Pilih Customer --</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
                <td className={EXCEL_CELL.label}>Referensi Quotation</td>
                <td className={EXCEL_CELL.value}>
                  <select
                    value={poDraft.quotationId || ''}
                    onChange={(e) => {
                      const qid = e.target.value;
                      const q = allQuotes.find((x) => x.id === qid);
                      if (q) {
                        setPoDraft((prev) => ({
                          ...prev,
                          quotationId: qid,
                          customerId: q.customerId,
                          paymentTerm: q.paymentTerm || prev.paymentTerm,
                          taxRate: q.taxRate,
                          freight: q.freightCost,
                          items: q.items.map((it) => ({ itemId: it.itemId, qty: it.qty, unitPrice: it.unitPrice, deliveryDeadline: '' })),
                        }));
                      } else {
                        setPoDraft((prev) => ({ ...prev, quotationId: '' }));
                      }
                    }}
                    className={EXCEL_CELL.input}
                  >
                    <option value="">-- Tanpa Quotation --</option>
                    {allQuotes.map((q) => <option key={q.id} value={q.id}>{q.quotationNumber} — {q.customerName}</option>)}
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Payment Term</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={poDraft.paymentTerm || ''} onChange={(e) => setPoDraft({ ...poDraft, paymentTerm: e.target.value })} className={EXCEL_CELL.input} />
                </td>
                <td className={EXCEL_CELL.label}>Lampiran File PO</td>
                <td className="px-3 py-2 bg-white border border-slate-300">
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                      {uploadingPo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{poDraft.fileUrl ? 'Ganti File' : 'Upload PDF/Gambar'}</span>
                      <input type="file" className="hidden" onChange={handleUploadPoFile} />
                    </label>
                    {poDraft.fileUrl && (
                      <a href={resolveSalesFileUrl(poDraft.fileUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-600 text-xs font-bold underline">Lihat File</a>
                    )}
                  </div>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Pengirim Email PO</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={poDraft.emailSender || ''} onChange={(e) => setPoDraft({ ...poDraft, emailSender: e.target.value })} placeholder="purchasing@customer.co.id" className={EXCEL_CELL.input} />
                </td>
                <td className={EXCEL_CELL.label}>Subjek Email PO</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={poDraft.emailSubject || ''} onChange={(e) => setPoDraft({ ...poDraft, emailSubject: e.target.value })} className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Diskon / Ongkir / PPN %</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <div className="grid grid-cols-3 divide-x divide-slate-200">
                    <input type="number" min={0} placeholder="Diskon (IDR)" value={poDraft.discount} onChange={(e) => setPoDraft({ ...poDraft, discount: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} />
                    <input type="number" min={0} placeholder="Ongkir (IDR)" value={poDraft.freight} onChange={(e) => setPoDraft({ ...poDraft, freight: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} />
                    <input type="number" min={0} max={100} placeholder="PPN %" value={poDraft.taxRate} onChange={(e) => setPoDraft({ ...poDraft, taxRate: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} font-mono text-right`} />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Excel Line Items Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-emerald-800 uppercase tracking-wider">Daftar Item PO Customer</span>
            <button
              type="button"
              onClick={() => setPoDraft((prev) => ({ ...prev, items: [...prev.items, { itemId: '', qty: 1, unitPrice: 0, deliveryDeadline: '' }] }))}
              className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Item
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold text-xs uppercase">
                  <th className="border border-slate-300 px-2 py-2 text-center w-10">#</th>
                  <th className="border border-slate-300 px-3 py-2 text-left min-w-[220px]">Produk</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-24">Qty</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-36">Harga Satuan</th>
                  <th className="border border-slate-300 px-3 py-2 text-left w-36">Deadline Kirim</th>
                  <th className="border border-slate-300 px-3 py-2 text-right w-36">Subtotal</th>
                  <th className="border border-slate-300 px-2 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {poDraft.items.map((line, idx) => (
                  <tr key={idx}>
                    <td className="border border-slate-300 px-2 py-2 text-center font-mono text-xs bg-slate-50 text-slate-500">{idx + 1}</td>
                    <td className={EXCEL_CELL.value}>
                      <select
                        value={line.itemId}
                        onChange={(e) => {
                          const it = items.find((x) => x.id === e.target.value);
                          updatePoItem(idx, { itemId: e.target.value, unitPrice: it?.sellingPrice || 0 });
                        }}
                        className={EXCEL_CELL.input}
                      >
                        <option value="">-- Pilih Produk --</option>
                        {items.map((it) => <option key={it.id} value={it.id}>[{it.code}] {it.name}</option>)}
                      </select>
                    </td>
                    <td className={EXCEL_CELL.value}>
                      <input type="number" min={0.01} step="any" value={line.qty} onChange={(e) => updatePoItem(idx, { qty: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} text-right font-mono`} />
                    </td>
                    <td className={EXCEL_CELL.value}>
                      <input type="number" min={0} step="any" value={line.unitPrice} onChange={(e) => updatePoItem(idx, { unitPrice: Number(e.target.value) || 0 })} className={`${EXCEL_CELL.input} text-right font-mono`} />
                    </td>
                    <td className={EXCEL_CELL.value}>
                      <input type="date" value={line.deliveryDeadline || ''} onChange={(e) => updatePoItem(idx, { deliveryDeadline: e.target.value })} className={EXCEL_CELL.input} />
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold bg-slate-50/70">
                      {formatIDR((Number(line.qty) || 0) * (Number(line.unitPrice) || 0))}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-center">
                      {poDraft.items.length > 1 && (
                        <button type="button" onClick={() => setPoDraft((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50 font-black text-sm">
                  <td colSpan={5} className="border border-slate-300 px-3 py-2.5 text-right uppercase text-emerald-900">Grand Total PO (Termasuk PPN {poDraft.taxRate}%)</td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-mono text-emerald-800">{formatIDR(poGrandTotal)}</td>
                  <td className="border border-slate-300"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </ExcelWorksheetShell>
    );
  }

  // Full-page Worksheet: Convert PO -> IO
  if (convertPoTarget) {
    return (
      <ExcelWorksheetShell
        onBack={() => setConvertPoTarget(null)}
        docTitle="AUTO-IO"
        badge={<span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">KONVERSI PO → IO</span>}
        formCode="FORM INCOMING ORDER (5.2.2)"
        sheetTitle={`Terbitkan Incoming Order dari PO ${convertPoTarget.poNumber}`}
        modeHint="Worksheet Konversi PO ke IO"
        actions={
          <>
            <button type="button" onClick={() => setConvertPoTarget(null)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button type="button" disabled={convertToIoMut.isPending} onClick={() => convertToIoMut.mutate()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer">
              {convertToIoMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Terbitkan IO</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-52`}>No. PO Sumber</td>
                <td className={`${EXCEL_CELL.readValue} font-mono font-bold border border-slate-300`}>{convertPoTarget.poNumber}</td>
                <td className={`${EXCEL_CELL.label} w-52`}>Customer</td>
                <td className={`${EXCEL_CELL.readValue} font-bold border border-slate-300`}>{convertPoTarget.customerName}</td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Total Nilai PO</td>
                <td className={`${EXCEL_CELL.readValue} font-mono font-bold text-emerald-700 border border-slate-300`}>{formatIDR(convertPoTarget.totalAmount)}</td>
                <td className={EXCEL_CELL.label}>Estimasi Tanggal Kirim</td>
                <td className={EXCEL_CELL.value}>
                  <input type="date" value={ioEstDate} onChange={(e) => setIoEstDate(e.target.value)} className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Alamat Tujuan Kirim</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <input type="text" value={ioDeliverTo} onChange={(e) => setIoDeliverTo(e.target.value)} placeholder="Plant / Gudang Customer..." className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Catatan IO</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <input type="text" value={ioNotes} onChange={(e) => setIoNotes(e.target.value)} placeholder="Catatan tambahan (opsional)..." className={EXCEL_CELL.input} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ExcelWorksheetShell>
    );
  }

  // Full-page Worksheet: Direct IO from Quotation
  if (fromQuoteOpen) {
    return (
      <ExcelWorksheetShell
        onBack={() => setFromQuoteOpen(false)}
        docTitle="AUTO-IO-QUO"
        badge={<span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">DIRECT FROM QUOTATION</span>}
        formCode="FORM INCOMING ORDER DARI QUOTATION (5.2.2)"
        sheetTitle="Terbitkan Incoming Order Langsung dari Quotation"
        modeHint="Worksheet Direct IO"
        actions={
          <>
            <button type="button" onClick={() => setFromQuoteOpen(false)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer">
              <X className="w-4 h-4" /> Batal
            </button>
            <button type="button" disabled={createFromQuoteMut.isPending} onClick={() => createFromQuoteMut.mutate()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer">
              {createFromQuoteMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Buat IO</span>
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className={`${EXCEL_CELL.label} w-52`}>Pilih Quotation *</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <select value={fqQuotationId} onChange={(e) => setFqQuotationId(e.target.value)} className={`${EXCEL_CELL.input} font-bold`}>
                    <option value="">-- Pilih Quotation --</option>
                    {allQuotes.map((q) => <option key={q.id} value={q.id}>{q.quotationNumber} — {q.customerName} ({q.status})</option>)}
                  </select>
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Nomor PO Customer *</td>
                <td className={EXCEL_CELL.value}>
                  <input type="text" value={fqPoNumber} onChange={(e) => setFqPoNumber(e.target.value)} placeholder="PO/CUST/2026/..." className={`${EXCEL_CELL.input} font-mono`} />
                </td>
                <td className={`${EXCEL_CELL.label} w-52`}>Tanggal PO Customer *</td>
                <td className={EXCEL_CELL.value}>
                  <input type="date" value={fqPoDate} onChange={(e) => setFqPoDate(e.target.value)} className={EXCEL_CELL.input} />
                </td>
              </tr>
              <tr>
                <td className={EXCEL_CELL.label}>Catatan</td>
                <td className={EXCEL_CELL.value} colSpan={3}>
                  <input type="text" value={fqNotes} onChange={(e) => setFqNotes(e.target.value)} className={EXCEL_CELL.input} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ExcelWorksheetShell>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSection('po')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              section === 'po' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Customer Purchase Order ({pos.length})</span>
          </button>
          <button
            onClick={() => setSection('io')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              section === 'io' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Incoming Order (IO) &amp; Konfirmasi ({ios.length})</span>
          </button>
        </div>

        <ExcelViewToggle
          value={tableStyle}
          onChange={setTableStyle}
          onExport={() =>
            section === 'po'
              ? exportExcelCsv('sales-customer-pos', poExcelColumns.filter((c) => c.key !== 'actions'), pos)
              : exportExcelCsv('sales-incoming-orders', ioExcelColumns.filter((c) => c.key !== 'actions'), ios)
          }
          exportDisabled={section === 'po' ? pos.length === 0 : ios.length === 0}
        />
      </div>

      {/* SECTION A: CUSTOMER PO */}
      {section === 'po' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={poSearch}
                  onChange={(e) => { setPoSearch(e.target.value); setPoPage(1); }}
                  placeholder="Cari No. PO / Customer..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <select value={poStatus} onChange={(e) => { setPoStatus(e.target.value); setPoPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
                <option value="ALL">Semua Status PO</option>
                <option value="OPEN">OPEN</option>
                <option value="CONVERTED_TO_IO">CONVERTED_TO_IO</option>
              </select>
            </div>
            {canMutatePo && (
              <button
                onClick={() => { setEditingPoId(null); setPoDraft(emptyPoDraft()); setPoFormOpen(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Input PO Customer</span>
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Customer PO — Tabel Excel"
              columns={poExcelColumns}
              rows={pos}
              rowKey={(p) => p.id}
              isLoading={poLoading}
              emptyText="Belum ada data PO Customer."
              onRowClick={canMutatePo ? openEditPo : undefined}
              footerLabel="TOTAL"
              pagination={{
                page: poPage,
                totalPages: poTotalPages,
                totalItems: poTotalItems,
                unitLabel: 'PO',
                onPrev: () => setPoPage((p) => Math.max(1, p - 1)),
                onNext: () => setPoPage((p) => p + 1),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                      <th className="px-3.5 py-2.5 border-r border-slate-200">No. PO &amp; Tanggal</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Customer</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Termin &amp; Lampiran</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Total Nilai PO</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {poLoading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat PO Customer...</td></tr>
                    ) : pos.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">Belum ada data PO Customer.</td></tr>
                    ) : (
                      pos.map((po) => (
                        <tr key={po.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-blue-700">{po.poNumber}</div>
                            <div className="text-xs text-slate-500">{po.date} • {po.items.length} item</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{po.customerName}</div>
                            {po.emailSender && <div className="text-xs text-slate-500">Email: {po.emailSender}</div>}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-medium">{po.paymentTerm}</div>
                            {po.fileUrl && (
                              <a href={resolveSalesFileUrl(po.fileUrl) || '#'} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 font-bold hover:underline">
                                <ExternalLink className="w-3 h-3" /> Lampiran PO
                              </a>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold whitespace-nowrap">
                            {formatIDR(po.totalAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(po.status)}`}>{po.status}</span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canMutatePo && po.status !== 'CONVERTED_TO_IO' && (
                                <button onClick={() => setConvertPoTarget(po)} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                  <ArrowRightCircle className="w-3.5 h-3.5" /> → IO
                                </button>
                              )}
                              {canMutatePo && (
                                <button onClick={() => openEditPo(po)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                              )}
                              {canMutatePo && (
                                <button onClick={() => setDeletePoTarget(po)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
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
                <span>Halaman <strong className="text-slate-900">{poPage}</strong> dari <strong className="text-slate-900">{poTotalPages}</strong></span>
                <div className="flex gap-2">
                  <button disabled={poPage <= 1} onClick={() => setPoPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={poPage >= poTotalPages} onClick={() => setPoPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION B: INCOMING ORDERS */}
      {section === 'io' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
            <select value={ioStatus} onChange={(e) => { setIoStatus(e.target.value); setIoPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
              <option value="ALL">Semua Status IO</option>
              <option value="OPEN">OPEN / PENDING</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="APPROVED">APPROVED</option>
            </select>
            {canMutatePo && (
              <button
                onClick={() => setFromQuoteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat IO dari Quotation</span>
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Incoming Order (IO) — Tabel Excel"
              columns={ioExcelColumns}
              rows={ios}
              rowKey={(io) => io.id}
              isLoading={ioLoading}
              emptyText="Belum ada Incoming Order (IO)."
              footerLabel="TOTAL"
              pagination={{
                page: ioPage,
                totalPages: ioTotalPages,
                totalItems: ioTotalItems,
                unitLabel: 'IO',
                onPrev: () => setIoPage((p) => Math.max(1, p - 1)),
                onNext: () => setIoPage((p) => p + 1),
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                      <th className="px-3.5 py-2.5 border-r border-slate-200">No. IO &amp; PO Ref</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Customer &amp; Kirim</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Total Nilai IO</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Konfirmasi Mgr Mkt</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Konfirmasi Cost Ctrl</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status IO</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {ioLoading ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Incoming Orders...</td></tr>
                    ) : ios.length === 0 ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400">Belum ada Incoming Order (IO).</td></tr>
                    ) : (
                      ios.map((io) => (
                        <tr key={io.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <div className="font-mono font-bold text-blue-700">{io.ioNumber}</div>
                            <div className="text-xs text-slate-500">PO: {io.customerPoNumber} • {io.date}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{io.customerName}</div>
                            <div className="text-xs text-slate-500">Est. Kirim: {io.estimatedDeliveryDate || '-'}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono font-bold whitespace-nowrap">
                            {formatIDR(io.totalAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(io.managerMarketingStatus)}`}>{io.managerMarketingStatus}</span>
                            {canConfirmMgrMkt && io.managerMarketingStatus === 'PENDING' && (
                              <div className="flex justify-center gap-1">
                                <button onClick={() => confirmIoMgrMut.mutate({ id: io.id, action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">Konfirmasi</button>
                                <button onClick={() => confirmIoMgrMut.mutate({ id: io.id, action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Tolak</button>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${badgeTone(io.costControlStatus)}`}>{io.costControlStatus}</span>
                            {canConfirmCostCtrl && io.costControlStatus === 'PENDING' && (
                              <div className="flex justify-center gap-1">
                                <button onClick={() => confirmIoCcMut.mutate({ id: io.id, action: 'APPROVE' })} className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold cursor-pointer">Konfirmasi</button>
                                <button onClick={() => confirmIoCcMut.mutate({ id: io.id, action: 'REJECT' })} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Tolak</button>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-black ${badgeTone(io.status)}`}>{io.status}</span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button onClick={() => printSalesIncomingOrderApi(io.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak IO">
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {canMutatePo && (
                                <button onClick={() => setDeleteIoTarget(io)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer" title="Batalkan IO">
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
                <span>Halaman <strong className="text-slate-900">{ioPage}</strong> dari <strong className="text-slate-900">{ioTotalPages}</strong></span>
                <div className="flex gap-2">
                  <button disabled={ioPage <= 1} onClick={() => setIoPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Sebelumnya</button>
                  <button disabled={ioPage >= ioTotalPages} onClick={() => setIoPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer">Berikutnya</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(deletePoTarget)}
        title="Hapus PO Customer"
        message={`Yakin ingin menghapus PO ${deletePoTarget?.poNumber || ''}?`}
        confirmLabel="Ya, Hapus"
        confirmTone="danger"
        isLoading={deletePoMut.isPending}
        onCancel={() => setDeletePoTarget(null)}
        onConfirm={() => deletePoTarget && deletePoMut.mutate(deletePoTarget.id)}
      />

      <ConfirmActionModal
        isOpen={Boolean(deleteIoTarget)}
        title="Batalkan Incoming Order"
        message={`Yakin ingin membatalkan IO ${deleteIoTarget?.ioNumber || ''}?`}
        confirmLabel="Ya, Batalkan"
        confirmTone="danger"
        isLoading={deleteIoMut.isPending}
        onCancel={() => setDeleteIoTarget(null)}
        onConfirm={() => deleteIoTarget && deleteIoMut.mutate(deleteIoTarget.id)}
      />
    </div>
  );
};
