import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Save,
  Upload,
  ExternalLink,
  ArrowRightCircle,
  Printer,
  Loader2,
  FileSpreadsheet,
  FileText,
  Eye,
  CheckCircle2,
  XCircle,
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
  updateSalesIncomingOrderApi,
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
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../core1_hrd/PaperFormSheet';
import { StMoritaFormLogo } from '../core1_hrd/StMoritaFormLogo';
import { useRBAC } from '../../hooks/useRBAC';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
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

interface IoFormDraft {
  date: string;
  estimatedDeliveryDate: string;
  deliverTo: string;
  attentionUp: string;
  customerPhone: string;
  discountAmount: number;
  taxRate: number;
  notes: string;
}

const emptyIoDraft = (): IoFormDraft => ({
  date: todayStr(),
  estimatedDeliveryDate: '',
  deliverTo: '',
  attentionUp: '',
  customerPhone: '',
  discountAmount: 0,
  taxRate: 11,
  notes: '',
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

  // Sales Order / IO PaperForm Modal (used for BOTH Convert PO -> IO AND View/Edit Existing IO!)
  const [convertPoTarget, setConvertPoTarget] = useState<SalesCustomerPoRecord | null>(null);
  const [activeIoRecord, setActiveIoRecord] = useState<SalesIncomingOrderRecord | null>(null);
  const [ioModalReadOnly, setIoModalReadOnly] = useState(false);
  const [ioDraft, setIoDraft] = useState<IoFormDraft>(emptyIoDraft);

  // Create IO Directly from Quotation Modal
  const [fromQuoteOpen, setFromQuoteOpen] = useState(false);
  const [fqQuotationId, setFqQuotationId] = useState('');
  const [fqPoNumber, setFqPoNumber] = useState('');
  const [fqPoDate, setFqPoDate] = useState(todayStr());
  const [fqNotes, setFqNotes] = useState('');

  // IO List States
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
    queryClient.invalidateQueries({ queryKey: ['salesInbox'] });
    queryClient.invalidateQueries({ queryKey: ['salesDashboardSummary'] });
  };

  const poSubtotal = poDraft.items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0);
  const poDpp = Math.max(0, poSubtotal - (Number(poDraft.discount) || 0) + (Number(poDraft.freight) || 0));
  const poGrandTotal = poDpp + poDpp * ((Number(poDraft.taxRate) || 0) / 100);

  const savePoMut = useMutation({
    mutationFn: async () => {
      const cleanItems = poDraft.items
        .filter((x) => x.itemId)
        .map((x) => ({
          itemId: x.itemId,
          qty: Number(x.qty) || 1,
          unitPrice: Number(x.unitPrice) || 0,
          deliveryDeadline: x.deliveryDeadline || null,
        }));
      if (cleanItems.length === 0) throw new Error('Minimal 1 item produk harus dipilih');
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
        date: ioDraft.date || todayStr(),
        estimatedDeliveryDate: ioDraft.estimatedDeliveryDate || null,
        deliverTo: ioDraft.deliverTo || null,
        attentionUp: ioDraft.attentionUp || null,
        customerPhone: ioDraft.customerPhone || null,
        discountAmount: Number(ioDraft.discountAmount) || 0,
        taxRate: Number(ioDraft.taxRate) ?? 11,
        notes: ioDraft.notes || null,
      });
    },
    onSuccess: () => {
      toast.success('PO Customer berhasil dikonversi menjadi Sales Order / Incoming Order (IO)');
      invalidate();
      setConvertPoTarget(null);
      setIoDraft(emptyIoDraft());
      setSection('io');
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal mengonversi PO ke IO')),
  });

  const updateIoMut = useMutation({
    mutationFn: () => {
      if (!activeIoRecord) throw new Error('Sales Order belum dipilih');
      return updateSalesIncomingOrderApi(activeIoRecord.id, {
        date: ioDraft.date || undefined,
        estimatedDeliveryDate: ioDraft.estimatedDeliveryDate || null,
        deliverTo: ioDraft.deliverTo || null,
        attentionUp: ioDraft.attentionUp || null,
        customerPhone: ioDraft.customerPhone || null,
        discountAmount: Number(ioDraft.discountAmount) || 0,
        taxRate: Number(ioDraft.taxRate) || 0,
        notes: ioDraft.notes || null,
      });
    },
    onSuccess: () => {
      toast.success('Sales Order / Incoming Order berhasil diperbarui (VAT, Total & Terbilang dihitung ulang)');
      invalidate();
      setActiveIoRecord(null);
      setIoDraft(emptyIoDraft());
    },
    onError: (err) => toast.error(extractSalesErrorMessage(err, 'Gagal memperbarui Sales Order')),
  });

  const createFromQuoteMut = useMutation({
    mutationFn: async () => {
      const q = allQuotes.find((x) => x.id === fqQuotationId);
      if (!q) throw new Error('Pilih Quotation terlebih dahulu');
      if (!fqPoNumber.trim()) throw new Error('Nomor PO Customer wajib diisi');
      const mappedItems = q.items
        .filter((it) => Boolean(it.itemId))
        .map((it) => ({
          itemId: String(it.itemId),
          orderedQty: it.qty,
          unitPrice: it.unitPrice,
        }));
      if (mappedItems.length === 0) {
        throw new Error('Quotation hanya berisi item custom tanpa Master Item. Silakan buat PO Customer terlebih dahulu.');
      }
      return createSalesIncomingOrderFromQuotationApi({
        quotationId: q.id,
        customerPoNumber: fqPoNumber.trim(),
        customerPoDate: fqPoDate,
        notes: fqNotes || null,
        items: mappedItems,
      });
    },
    onSuccess: () => {
      toast.success('Sales Order / Incoming Order berhasil diterbitkan langsung dari Quotation');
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

  const openConvertPoModal = (po: SalesCustomerPoRecord) => {
    const cust = customers.find((c) => c.id === po.customerId);
    setActiveIoRecord(null);
    setIoModalReadOnly(false);
    setConvertPoTarget(po);
    setIoDraft({
      date: todayStr(),
      estimatedDeliveryDate: '',
      deliverTo: cust?.address || '',
      attentionUp: cust?.contactPersonName || '',
      customerPhone: cust?.contactPhone || '',
      discountAmount: po.discount || 0,
      taxRate: po.taxRate ?? 11,
      notes: po.notes || '',
    });
  };

  const openIoModal = (io: SalesIncomingOrderRecord, readOnly: boolean) => {
    setConvertPoTarget(null);
    setActiveIoRecord(io);
    setIoModalReadOnly(readOnly);
    setIoDraft({
      date: io.date || todayStr(),
      estimatedDeliveryDate: io.estimatedDeliveryDate || '',
      deliverTo: io.deliverTo || '',
      attentionUp: io.attentionUp || '',
      customerPhone: io.customerPhone || '',
      discountAmount: io.discountAmount || 0,
      taxRate: io.taxRate ?? 11,
      notes: io.notes || '',
    });
  };

  const badgeTone = (st: string) => {
    const s = st.toUpperCase();
    if (s.includes('APPROVED') || s.includes('CONFIRMED') || s.includes('CONVERTED')) return 'bg-emerald-100 text-emerald-800';
    if (s.includes('REJECTED') || s.includes('CANCELLED')) return 'bg-rose-100 text-rose-800';
    if (s.includes('PENDING') || s === 'OPEN') return 'bg-amber-100 text-amber-800';
    return 'bg-slate-100 text-slate-700';
  };

  const totalPoSum = useMemo(() => pos.reduce((s, p) => s + Number(p.totalAmount || 0), 0), [pos]);
  const totalIoSum = useMemo(() => ios.reduce((s, io) => s + Number(io.grandTotalAmount || io.totalAmount || 0), 0), [ios]);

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
            <button onClick={() => openConvertPoModal(po)} className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer">→ SO / IO</button>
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
    { key: 'ioNumber', header: 'No. SO / IO', mono: true, getValue: (io) => io.ioNumber },
    { key: 'customerPoNumber', header: 'No. Pesanan (PO)', mono: true, getValue: (io) => io.customerPoNumber || '-' },
    { key: 'date', header: 'Tanggal SO', mono: true, getValue: (io) => io.date },
    { key: 'customerName', header: 'Kepada Yth', minWidth: 'min-w-[180px]', getValue: (io) => io.customerName || '-' },
    { key: 'attentionUp', header: 'U.p.', getValue: (io) => io.attentionUp || '-' },
    { key: 'customerPhone', header: 'Telp', mono: true, getValue: (io) => io.customerPhone || '-' },
    { key: 'deliverTo', header: 'Alamat Kirim', minWidth: 'min-w-[160px]', getValue: (io) => io.deliverTo || '-' },
    { key: 'subtotalAmount', header: 'Sub Total', align: 'right', mono: true, getValue: (io) => io.subtotalAmount, render: (io) => formatIDR(io.subtotalAmount) },
    { key: 'discountAmount', header: 'Discount', align: 'right', mono: true, getValue: (io) => io.discountAmount, render: (io) => formatIDR(io.discountAmount) },
    { key: 'vatAmount', header: 'VAT', align: 'right', mono: true, getValue: (io) => io.vatAmount, render: (io) => formatIDR(io.vatAmount) },
    {
      key: 'grandTotalAmount',
      header: 'Grand Total',
      align: 'right',
      mono: true,
      getValue: (io) => io.grandTotalAmount || io.totalAmount,
      render: (io) => <span className="font-bold">{formatIDR(io.grandTotalAmount || io.totalAmount)}</span>,
      footer: <span className="text-emerald-700">{formatIDR(totalIoSum)}</span>,
    },
    { key: 'terbilang', header: 'Terbilang', minWidth: 'min-w-[220px]', getValue: (io) => io.terbilang || '-' },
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
          <button onClick={() => openIoModal(io, true)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer" title="Lihat Form Sales Order">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canMutatePo && (
            <button onClick={() => openIoModal(io, false)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit Header / Diskon / VAT SO">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={() => printSalesIncomingOrderApi(io.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak Sales Order (SO)">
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

  // Live Sales Order calculations for the SO PaperForm Modal
  const soItemsForModal = activeIoRecord
    ? activeIoRecord.items.map((it) => ({
        name: it.itemName || it.itemCode || it.itemId,
        qty: it.qty,
        unitPrice: it.unitPrice,
        subtotal: it.subtotal,
      }))
    : convertPoTarget
    ? convertPoTarget.items.map((it) => ({
        name: it.itemName || it.itemCode || items.find((m) => m.id === it.itemId)?.name || it.itemId,
        qty: it.qty,
        unitPrice: it.unitPrice,
        subtotal: it.subtotal ?? it.qty * it.unitPrice,
      }))
    : [];
  const soLiveSubtotal = soItemsForModal.reduce((s, it) => s + Number(it.subtotal || 0), 0);
  const soLiveDpp = Math.max(0, soLiveSubtotal - (Number(ioDraft.discountAmount) || 0));
  const soLiveVat = Math.round(soLiveDpp * ((Number(ioDraft.taxRate) || 0) / 100));
  const soLiveGrandTotal = soLiveDpp + soLiveVat;

  const renderSigMini = (status?: string, byName?: string | null) => {
    if (status === 'APPROVED') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700">
          <CheckCircle2 className="w-3 h-3" /> {byName || 'Approved'}
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700">
          <XCircle className="w-3 h-3" /> {byName || 'Rejected'}
        </span>
      );
    }
    return <span className="text-[10px] text-amber-700 font-semibold">Pending</span>;
  };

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
            <span>5.2.1 Customer Purchase Order ({pos.length})</span>
          </button>
          <button
            onClick={() => setSection('io')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              section === 'io' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>5.2.2–5.2.3 Sales Order / Incoming Order ({ios.length})</span>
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
                <span>Input PO Customer (5.2.1)</span>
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
                                <button onClick={() => openConvertPoModal(po)} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                  <ArrowRightCircle className="w-3.5 h-3.5" /> → SO / IO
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

      {/* SECTION B: SALES ORDER / INCOMING ORDERS */}
      {section === 'io' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
            <select value={ioStatus} onChange={(e) => { setIoStatus(e.target.value); setIoPage(1); }} className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">
              <option value="ALL">Semua Status SO / IO</option>
              <option value="PENDING_CONFIRMATION">PENDING_CONFIRMATION</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="APPROVED">APPROVED</option>
            </select>
            {canMutatePo && (
              <button
                onClick={() => setFromQuoteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Sales Order (IO) dari Quotation</span>
              </button>
            )}
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Daftar Sales Order / Incoming Order (IO) — Tabel Excel"
              subtitle="Klik baris untuk melihat lembar Sales Order resmi"
              columns={ioExcelColumns}
              rows={ios}
              rowKey={(io) => io.id}
              isLoading={ioLoading}
              emptyText="Belum ada Incoming Order (IO)."
              onRowClick={(io) => openIoModal(io, true)}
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
                      <th className="px-3.5 py-2.5 border-r border-slate-200">No. SO/IO &amp; No. Pesanan</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200">Kepada Yth &amp; U.p.</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-right">Sub Total / VAT / Grand Total</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Konfirmasi Mgr Mkt</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Konfirmasi Cost Ctrl</th>
                      <th className="px-3.5 py-2.5 border-r border-slate-200 text-center">Status IO</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {ioLoading ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat Sales Orders...</td></tr>
                    ) : ios.length === 0 ? (
                      <tr><td colSpan={7} className="py-10 text-center text-slate-400">Belum ada Incoming Order (IO).</td></tr>
                    ) : (
                      ios.map((io) => (
                        <tr key={io.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-3.5 py-2.5 border-r border-slate-200 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openIoModal(io, true)}
                              className="font-mono font-bold text-blue-700 hover:underline cursor-pointer"
                            >
                              {io.ioNumber}
                            </button>
                            <div className="text-xs text-slate-500">PO: {io.customerPoNumber} • {io.date}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200">
                            <div className="font-semibold text-slate-900">{io.customerName}</div>
                            <div className="text-xs text-slate-500">
                              {io.attentionUp ? `U.p. ${io.attentionUp} • ` : ''}Est. Kirim: {io.estimatedDeliveryDate || '-'}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 border-r border-slate-200 text-right font-mono whitespace-nowrap">
                            <div className="font-bold text-slate-900">{formatIDR(io.grandTotalAmount || io.totalAmount)}</div>
                            <div className="text-[11px] text-slate-500">
                              Sub: {formatIDR(io.subtotalAmount)} • VAT {io.taxRate}%: {formatIDR(io.vatAmount)}
                            </div>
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
                              <button onClick={() => openIoModal(io, true)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer" title="Lihat Form Sales Order">
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {canMutatePo && (
                                <button onClick={() => openIoModal(io, false)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer" title="Edit Header / Diskon / VAT SO">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button onClick={() => printSalesIncomingOrderApi(io.id).catch((e) => toast.error(extractSalesErrorMessage(e)))} className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer" title="Cetak Sales Order (SO)">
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

      {/* 1. HRD PaperFormModal: Create / Edit Customer PO (5.2.1 — RM-SLS-502A) */}
      <PaperFormModal
        open={poFormOpen}
        toolbarTitle={editingPoId ? `EDIT PO CUSTOMER — ${poDraft.poNumber} (RM-SLS-502A)` : 'FORM INPUT PURCHASE ORDER CUSTOMER (RM-SLS-502A)'}
        onClose={() => { setPoFormOpen(false); setEditingPoId(null); }}
        maxWidthClass="max-w-[920px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!poDraft.poNumber.trim() || !poDraft.customerId) {
              toast.error('Nomor PO dan Customer wajib diisi');
              return;
            }
            savePoMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader title="PURCHASE ORDER DARI CUSTOMER" subtitle="MODUL 5.2.1 — PENCATATAN PESANAN PELANGGAN" />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">NO. PO CUSTOMER *</div>
              <div className="col-span-9 sm:col-span-4 border-r border-black p-1">
                <input type="text" required value={poDraft.poNumber} onChange={(e) => setPoDraft({ ...poDraft, poNumber: e.target.value })} placeholder="PO/CUST/2026/001" className="w-full px-1.5 py-1 font-mono font-bold border border-slate-300 focus:outline-none focus:border-black" />
              </div>
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">TANGGAL PO *</div>
              <div className="col-span-9 sm:col-span-4 p-1">
                <input type="date" required value={poDraft.date} onChange={(e) => setPoDraft({ ...poDraft, date: e.target.value })} className="w-full px-1.5 py-1 font-mono border border-slate-300 focus:outline-none focus:border-black" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">CUSTOMER *</div>
              <div className="col-span-9 sm:col-span-4 border-r border-black p-1">
                <select
                  required
                  value={poDraft.customerId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    const c = customers.find((x) => x.id === cid);
                    setPoDraft({ ...poDraft, customerId: cid, paymentTerm: c?.paymentTerm || poDraft.paymentTerm });
                  }}
                  className="w-full px-1.5 py-1 font-bold border border-slate-300 bg-white"
                >
                  <option value="">-- Pilih Customer --</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">REF. QUOTATION</div>
              <div className="col-span-9 sm:col-span-4 p-1">
                <select
                  value={poDraft.quotationId || ''}
                  onChange={(e) => {
                    const qid = e.target.value;
                    const q = allQuotes.find((x) => x.id === qid);
                    if (q) {
                      const validItems = q.items.filter((it) => it.itemId).map((it) => ({
                        itemId: String(it.itemId),
                        qty: it.qty,
                        unitPrice: it.unitPrice,
                        deliveryDeadline: '',
                      }));
                      setPoDraft((prev) => ({
                        ...prev,
                        quotationId: qid,
                        customerId: q.customerId,
                        paymentTerm: q.paymentTerm || prev.paymentTerm,
                        taxRate: q.taxRate,
                        freight: q.freightCost,
                        items: validItems.length > 0 ? validItems : prev.items,
                      }));
                    } else {
                      setPoDraft((prev) => ({ ...prev, quotationId: '' }));
                    }
                  }}
                  className="w-full px-1.5 py-1 border border-slate-300 bg-white"
                >
                  <option value="">-- Tanpa Quotation --</option>
                  {allQuotes.map((q) => <option key={q.id} value={q.id}>{q.quotationNumber} — {q.customerName}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">PAYMENT TERM</div>
              <div className="col-span-9 sm:col-span-4 border-r border-black p-1">
                <input type="text" value={poDraft.paymentTerm || ''} onChange={(e) => setPoDraft({ ...poDraft, paymentTerm: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">LAMPIRAN PO</div>
              <div className="col-span-9 sm:col-span-4 p-1 flex items-center gap-2">
                <label className="px-2 py-1 border border-black bg-slate-50 hover:bg-slate-100 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                  {uploadingPo ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                  <span>{poDraft.fileUrl ? 'Ganti File' : 'Upload PDF/Img'}</span>
                  <input type="file" className="hidden" onChange={handleUploadPoFile} />
                </label>
                {poDraft.fileUrl && (
                  <a href={resolveSalesFileUrl(poDraft.fileUrl) || '#'} target="_blank" rel="noreferrer" className="text-blue-700 font-bold underline text-[11px]">Lihat</a>
                )}
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">EMAIL PENGIRIM</div>
              <div className="col-span-9 sm:col-span-4 border-r border-black p-1">
                <input type="text" value={poDraft.emailSender || ''} onChange={(e) => setPoDraft({ ...poDraft, emailSender: e.target.value })} placeholder="purchasing@customer.co.id" className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">SUBJEK EMAIL</div>
              <div className="col-span-9 sm:col-span-4 p-1">
                <input type="text" value={poDraft.emailSubject || ''} onChange={(e) => setPoDraft({ ...poDraft, emailSubject: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-3 sm:col-span-2 border-r border-black px-2 py-1.5 font-bold bg-slate-50 flex items-center">DISKON / ONGKIR / PPN%</div>
              <div className="col-span-9 sm:col-span-10 p-1 grid grid-cols-3 gap-1.5">
                <input type="number" min={0} placeholder="Diskon (IDR)" value={poDraft.discount} onChange={(e) => setPoDraft({ ...poDraft, discount: Number(e.target.value) || 0 })} className="px-1.5 py-1 border border-slate-300 font-mono text-right" />
                <input type="number" min={0} placeholder="Ongkir (IDR)" value={poDraft.freight} onChange={(e) => setPoDraft({ ...poDraft, freight: Number(e.target.value) || 0 })} className="px-1.5 py-1 border border-slate-300 font-mono text-right" />
                <input type="number" min={0} max={100} placeholder="PPN %" value={poDraft.taxRate} onChange={(e) => setPoDraft({ ...poDraft, taxRate: Number(e.target.value) || 0 })} className="px-1.5 py-1 border border-slate-300 font-mono text-right" />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold uppercase">Rincian Item PO Customer</span>
              <button
                type="button"
                onClick={() => setPoDraft((prev) => ({ ...prev, items: [...prev.items, { itemId: '', qty: 1, unitPrice: 0, deliveryDeadline: '' }] }))}
                className="px-2.5 py-1 border border-black bg-slate-100 hover:bg-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Item
              </button>
            </div>
            <table className="w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black px-1.5 py-1 text-center w-8">No</th>
                  <th className="border border-black px-2 py-1 text-left">Produk</th>
                  <th className="border border-black px-2 py-1 text-right w-20">Qty</th>
                  <th className="border border-black px-2 py-1 text-right w-28">Harga Satuan</th>
                  <th className="border border-black px-2 py-1 text-left w-32">Deadline Kirim</th>
                  <th className="border border-black px-2 py-1 text-right w-28">Subtotal</th>
                  <th className="border border-black w-8"></th>
                </tr>
              </thead>
              <tbody>
                {poDraft.items.map((line, idx) => (
                  <tr key={idx}>
                    <td className="border border-black px-1.5 py-1 text-center font-mono">{idx + 1}</td>
                    <td className="border border-black p-1">
                      <select
                        value={line.itemId}
                        onChange={(e) => {
                          const it = items.find((x) => x.id === e.target.value);
                          updatePoItem(idx, { itemId: e.target.value, unitPrice: it?.sellingPrice || 0 });
                        }}
                        className="w-full px-1 py-1 text-xs border border-slate-300 bg-white"
                      >
                        <option value="">-- Pilih Produk --</option>
                        {items.map((it) => <option key={it.id} value={it.id}>[{it.code}] {it.name}</option>)}
                      </select>
                    </td>
                    <td className="border border-black p-1">
                      <input type="number" min={0.01} step="any" value={line.qty} onChange={(e) => updatePoItem(idx, { qty: Number(e.target.value) || 0 })} className="w-full px-1 py-1 font-mono text-right border border-slate-300" />
                    </td>
                    <td className="border border-black p-1">
                      <input type="number" min={0} step="any" value={line.unitPrice} onChange={(e) => updatePoItem(idx, { unitPrice: Number(e.target.value) || 0 })} className="w-full px-1 py-1 font-mono text-right border border-slate-300" />
                    </td>
                    <td className="border border-black p-1">
                      <input type="date" value={line.deliveryDeadline || ''} onChange={(e) => updatePoItem(idx, { deliveryDeadline: e.target.value })} className="w-full px-1 py-1 font-mono border border-slate-300" />
                    </td>
                    <td className="border border-black px-2 py-1 text-right font-mono font-bold">
                      {formatIDR((Number(line.qty) || 0) * (Number(line.unitPrice) || 0))}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {poDraft.items.length > 1 && (
                        <button type="button" onClick={() => setPoDraft((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="text-rose-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-extrabold">
                  <td colSpan={5} className="border border-black px-2 py-1.5 text-right">GRAND TOTAL PO (Termasuk PPN {poDraft.taxRate}%)</td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono">{formatIDR(poGrandTotal)}</td>
                  <td className="border border-black"></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <PaperFormFooter formCode="RM-SLS-502A" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => { setPoFormOpen(false); setEditingPoId(null); }} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={savePoMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {savePoMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan PO Customer</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

      {/* 2. Official Sales Order (SO) PaperFormModal — persis Sales Order (SO).jpg (Convert PO -> IO & View/Edit IO) */}
      <PaperFormModal
        open={Boolean(convertPoTarget) || Boolean(activeIoRecord)}
        toolbarTitle={
          convertPoTarget
            ? `KONVERSI PO → SALES ORDER (SO / IO) — ${convertPoTarget.poNumber} (RM-SLS-502B)`
            : ioModalReadOnly
            ? `SALES ORDER (INCOMING ORDER) — ${activeIoRecord?.ioNumber || ''} (RM-SLS-502B)`
            : `EDIT SALES ORDER (SO / IO) — ${activeIoRecord?.ioNumber || ''} (RM-SLS-502B)`
        }
        onClose={() => {
          setConvertPoTarget(null);
          setActiveIoRecord(null);
        }}
        onPrint={
          activeIoRecord
            ? () => printSalesIncomingOrderApi(activeIoRecord.id).catch((e) => toast.error(extractSalesErrorMessage(e)))
            : undefined
        }
        maxWidthClass="max-w-[920px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ioModalReadOnly) return;
            if (convertPoTarget) {
              convertToIoMut.mutate();
            } else if (activeIoRecord) {
              updateIoMut.mutate();
            }
          }}
          className="space-y-2.5"
        >
          {/* Dual Factory & Office Header matching Sales Order (SO).jpg */}
          <div className="grid grid-cols-12 border-2 border-black">
            <div className="col-span-4 sm:col-span-3 border-r-2 border-black flex items-center justify-center p-2">
              <StMoritaFormLogo />
            </div>
            <div className="col-span-8 sm:col-span-9 p-2.5 text-[11px] leading-snug">
              <div>Jl. Pinang F16 No.21 Delta Silicon 3, Cicau, Kec. Cikarang Pusat, Bekasi, Jawa Barat 17530</div>
              <div>Telepon: (021) 29628590</div>
              <div className="mt-1">Jl. Mesjid Bendungan No.10, RT.1/RW.7, Cawang, Kec. Kramat jati, Kota Jakarta Timur, DKI Jakarta 13630</div>
              <div>Telepon: (021) 8091787</div>
            </div>
          </div>

          {/* SALES ORDER Banner */}
          <div className="border-2 border-black py-1 text-center font-extrabold text-sm sm:text-base tracking-wider uppercase">
            SALES ORDER
          </div>

          {/* Customer & SO Reference Header */}
          <div className="grid grid-cols-12 border border-black text-xs p-2 gap-y-1">
            <div className="col-span-12 md:col-span-7 space-y-1 md:pr-3">
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-3 font-bold">Kepada Yth</span>
                <span className="col-span-9 font-bold">: {activeIoRecord?.customerName || convertPoTarget?.customerName || '-'}</span>
              </div>
              <div className="grid grid-cols-12 items-start">
                <span className="col-span-3 font-bold pt-0.5">Alamat</span>
                <div className="col-span-9 flex items-start gap-1">
                  <span>:</span>
                  <input
                    type="text"
                    disabled={ioModalReadOnly}
                    value={ioDraft.deliverTo}
                    onChange={(e) => setIoDraft({ ...ioDraft, deliverTo: e.target.value })}
                    placeholder="Alamat kirim / pabrik customer"
                    className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-3 font-bold">Telp</span>
                <div className="col-span-9 flex items-center gap-1">
                  <span>:</span>
                  <input
                    type="text"
                    disabled={ioModalReadOnly}
                    value={ioDraft.customerPhone}
                    onChange={(e) => setIoDraft({ ...ioDraft, customerPhone: e.target.value })}
                    placeholder="(021) / 08xxx"
                    className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs font-mono disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-3 font-bold">Up</span>
                <div className="col-span-9 flex items-center gap-1">
                  <span>:</span>
                  <input
                    type="text"
                    disabled={ioModalReadOnly}
                    value={ioDraft.attentionUp}
                    onChange={(e) => setIoDraft({ ...ioDraft, attentionUp: e.target.value })}
                    placeholder="Nama PIC Penerima"
                    className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs disabled:border-transparent bg-transparent focus:outline-none focus:border-black"
                  />
                </div>
              </div>
            </div>

            <div className="col-span-12 md:col-span-5 space-y-1">
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-4 font-bold">No</span>
                <span className="col-span-8 font-mono font-bold">: {activeIoRecord?.ioNumber || '(Auto-Generate)'}</span>
              </div>
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-4 font-bold">Tgl</span>
                <div className="col-span-8 flex items-center gap-1">
                  <span>:</span>
                  <input
                    type="date"
                    disabled={ioModalReadOnly}
                    value={ioDraft.date}
                    onChange={(e) => setIoDraft({ ...ioDraft, date: e.target.value })}
                    className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs font-mono disabled:border-transparent bg-transparent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-4 font-bold">No. Pesanan</span>
                <span className="col-span-8 font-mono">: {activeIoRecord?.customerPoNumber || convertPoTarget?.poNumber || '-'}</span>
              </div>
              <div className="grid grid-cols-12 items-center">
                <span className="col-span-4 font-bold">Est. Kirim</span>
                <div className="col-span-8 flex items-center gap-1">
                  <span>:</span>
                  <input
                    type="date"
                    disabled={ioModalReadOnly}
                    value={ioDraft.estimatedDeliveryDate}
                    onChange={(e) => setIoDraft({ ...ioDraft, estimatedDeliveryDate: e.target.value })}
                    className="flex-1 border-b border-slate-400 px-1 py-0.5 text-xs font-mono disabled:border-transparent bg-transparent"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Items Table matching Sales Order (SO).jpg */}
          <table className="w-full border-collapse border border-black text-xs">
            <thead>
              <tr className="bg-slate-100 font-bold text-center">
                <th className="border border-black px-2 py-1.5 w-10">No</th>
                <th className="border border-black px-2 py-1.5 text-left">Nama Barang</th>
                <th className="border border-black px-2 py-1.5 text-right w-24">Jumlah</th>
                <th className="border border-black px-2 py-1.5 text-right w-32">Harga</th>
                <th className="border border-black px-2 py-1.5 text-right w-36">Total Harga</th>
              </tr>
            </thead>
            <tbody>
              {soItemsForModal.map((it, idx) => (
                <tr key={idx}>
                  <td className="border border-black px-2 py-1.5 text-center font-mono">{idx + 1}</td>
                  <td className="border border-black px-2 py-1.5">{it.name}</td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono">{it.qty}</td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono">{formatIDR(it.unitPrice)}</td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono font-bold">{formatIDR(it.subtotal)}</td>
                </tr>
              ))}
              {/* Summary rows matching SO layout: Sub Total, VAT, Discount, Total */}
              <tr>
                <td colSpan={3} rowSpan={4} className="border border-black p-2 align-top">
                  <div className="font-bold text-[11px] mb-1">Catatan Sales Order:</div>
                  <textarea
                    rows={3}
                    disabled={ioModalReadOnly}
                    value={ioDraft.notes}
                    onChange={(e) => setIoDraft({ ...ioDraft, notes: e.target.value })}
                    placeholder="Instruksi pengiriman / catatan produksi..."
                    className="w-full border border-slate-300 p-1 text-xs disabled:bg-transparent disabled:border-transparent focus:outline-none focus:border-black"
                  />
                </td>
                <td className="border border-black px-2 py-1 font-bold text-center bg-slate-50">Sub Total</td>
                <td className="border border-black px-2 py-1 text-right font-mono font-bold">{formatIDR(soLiveSubtotal)}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-bold text-center bg-slate-50">
                  <div className="inline-flex items-center gap-1">
                    <span>VAT</span>
                    {!ioModalReadOnly ? (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        value={ioDraft.taxRate}
                        onChange={(e) => setIoDraft({ ...ioDraft, taxRate: Number(e.target.value) || 0 })}
                        className="w-12 border border-slate-400 px-1 py-0 text-right font-mono text-[11px] bg-white"
                      />
                    ) : (
                      <span>{ioDraft.taxRate}</span>
                    )}
                    <span>%</span>
                  </div>
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono">{formatIDR(soLiveVat)}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-bold text-center bg-slate-50">Discount</td>
                <td className="border border-black p-1 text-right font-mono">
                  {!ioModalReadOnly ? (
                    <input
                      type="number"
                      min={0}
                      value={ioDraft.discountAmount}
                      onChange={(e) => setIoDraft({ ...ioDraft, discountAmount: Number(e.target.value) || 0 })}
                      className="w-full px-1 py-0.5 text-right font-mono text-xs border border-slate-300"
                    />
                  ) : (
                    formatIDR(ioDraft.discountAmount)
                  )}
                </td>
              </tr>
              <tr className="bg-slate-100 font-extrabold">
                <td className="border border-black px-2 py-1.5 text-center">Total</td>
                <td className="border border-black px-2 py-1.5 text-right font-mono">{formatIDR(soLiveGrandTotal)}</td>
              </tr>
              {/* Terbilang */}
              <tr>
                <td colSpan={5} className="border border-black px-2.5 py-1.5 italic font-semibold">
                  Terbilang :{' '}
                  <span className="not-italic font-bold">
                    {activeIoRecord?.terbilang || '(Dihitung otomatis dalam Bahasa Indonesia saat disimpan)'}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Pemberi / Penerima Signature & Approval Block matching SO.jpg */}
          <div className="grid grid-cols-12 items-start pt-1 text-xs">
            <div className="col-span-12 sm:col-span-6 pr-2 space-y-1 text-[11px]">
              {activeIoRecord && (
                <div className="border border-black p-2 bg-slate-50 space-y-1">
                  <div className="font-bold uppercase text-[10px]">Status Konfirmasi Internal (5.2.3)</div>
                  <div className="flex justify-between">
                    <span>Manager Marketing:</span>
                    {renderSigMini(activeIoRecord.managerMarketingStatus, activeIoRecord.managerMarketingApprovedBy)}
                  </div>
                  <div className="flex justify-between">
                    <span>Cost Control / Finance:</span>
                    {renderSigMini(activeIoRecord.costControlStatus, activeIoRecord.costControlApprovedBy)}
                  </div>
                </div>
              )}
            </div>
            <div className="col-span-12 sm:col-span-6">
              <div className="grid grid-cols-2 border border-black divide-x divide-black text-center">
                <div>
                  <div className="py-1 border-b border-black font-bold bg-slate-50">Pemberi</div>
                  <div className="h-14 flex items-end justify-center pb-1 text-[10px] text-slate-600">
                    PT. St. Morita Industries
                  </div>
                </div>
                <div>
                  <div className="py-1 border-b border-black font-bold bg-slate-50">Penerima</div>
                  <div className="h-14 flex items-end justify-center pb-1 text-[10px] text-slate-600">
                    {ioDraft.attentionUp || activeIoRecord?.customerName || convertPoTarget?.customerName || '-'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-502B" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setConvertPoTarget(null);
                setActiveIoRecord(null);
              }}
              className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
            >
              {ioModalReadOnly ? 'Tutup' : 'Batal'}
            </button>
            {!ioModalReadOnly && (
              <button
                type="submit"
                disabled={convertToIoMut.isPending || updateIoMut.isPending}
                className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {(convertToIoMut.isPending || updateIoMut.isPending) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{convertPoTarget ? 'Terbitkan Sales Order (IO)' : 'Simpan Perubahan SO'}</span>
              </button>
            )}
          </div>
        </form>
      </PaperFormModal>

      {/* 3. HRD PaperFormModal: Direct IO from Quotation (5.2.2 — RM-SLS-502C) */}
      <PaperFormModal
        open={fromQuoteOpen}
        toolbarTitle="TERBITKAN SALES ORDER (IO) LANGSUNG DARI QUOTATION (RM-SLS-502C)"
        onClose={() => setFromQuoteOpen(false)}
        maxWidthClass="max-w-[740px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createFromQuoteMut.mutate();
          }}
          className="space-y-3"
        >
          <PaperFormHeader title="KONVERSI QUOTATION → SALES ORDER (IO)" subtitle="MODUL 5.2.2 — PENERBITAN LANGSUNG" />

          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-2 font-bold bg-slate-50 flex items-center">QUOTATION DISETUJUI *</div>
              <div className="col-span-8 p-1">
                <select required value={fqQuotationId} onChange={(e) => setFqQuotationId(e.target.value)} className="w-full px-1.5 py-1 font-bold border border-slate-300 bg-white">
                  <option value="">-- Pilih Quotation --</option>
                  {allQuotes.map((q) => <option key={q.id} value={q.id}>{q.quotationNumber} — {q.customerName} ({q.status})</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-2 font-bold bg-slate-50 flex items-center">NOMOR PO CUSTOMER *</div>
              <div className="col-span-8 p-1">
                <input type="text" required value={fqPoNumber} onChange={(e) => setFqPoNumber(e.target.value)} placeholder="PO/CUST/2026/..." className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2 py-2 font-bold bg-slate-50 flex items-center">TANGGAL PO CUSTOMER *</div>
              <div className="col-span-8 p-1">
                <input type="date" required value={fqPoDate} onChange={(e) => setFqPoDate(e.target.value)} className="w-full px-1.5 py-1 font-mono border border-slate-300" />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2 py-2 font-bold bg-slate-50">CATATAN</div>
              <div className="col-span-8 p-1">
                <textarea rows={2} value={fqNotes} onChange={(e) => setFqNotes(e.target.value)} className="w-full px-1.5 py-1 border border-slate-300" />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-SLS-502C" />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFromQuoteOpen(false)} className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer">Batal</button>
            <button type="submit" disabled={createFromQuoteMut.isPending} className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {createFromQuoteMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Terbitkan Sales Order (IO)</span>
            </button>
          </div>
        </form>
      </PaperFormModal>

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
