import React from 'react';
import {
  ShoppingCart,
  FileSpreadsheet,
  Ship,
  Building2,
  ClipboardCheck,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModuleViewFooter } from '../../components/layout/ModuleViewFooter';
import { getPurchasingDashboardSummaryApi } from '../../services/purchasingService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { MasterSuppliersTab } from './MasterSuppliersTab';
import { SupplierSelectionTab } from './SupplierSelectionTab';
import { PurchaseOrdersTab } from './PurchaseOrdersTab';
import { EximDocumentsTab } from './EximDocumentsTab';
import { PurchaseRequestsTab } from '../warehouse_ppic/PurchaseRequestsTab';

type PurchasingTabId =
  | 'purchase_orders'
  | 'purchase_requests'
  | 'exim_docs'
  | 'suppliers'
  | 'supplier_selections';

const TAB_META: Record<PurchasingTabId, { title: string; description: string }> = {
  purchase_orders: {
    title: '3.1 Manajemen Pesanan / Purchase Order (PO Supplier) & Rekapitulasi',
    description: 'Pembuatan PO Supplier resmi (PO Supplier Portal & PO Supplier.xlsx), validasi Check/Release, cetak PO resmi, serta rekapitulasi bulanan & per supplier.',
  },
  purchase_requests: {
    title: '3.7 Antrean Approval Purchase Request (PR dari PPIC → PO Supplier)',
    description: 'Tinjau PR (RM-FIN-102) yang diajukan PPIC, tetapkan Supplier, Harga, Term & PPN, lalu Approve untuk menerbitkan PO Supplier resmi.',
  },
  exim_docs: {
    title: '3.1 Pencatatan & Upload Dokumen EXIM / Kepabeanan',
    description: 'Pengelolaan dokumen BC 2.3, BC 2.7, BC 4.0, BC 4.1, SPPB, B/L, AWB, Packing List, Invoice & COO dengan upload file dan sinkronisasi otomatis ke PO.',
  },
  suppliers: {
    title: '2.2 Master Database & Manajemen Supplier (ISO RM-PRC-202)',
    description: 'Database supplier lokal, impor & kawasan berikat lengkap dengan jenis usaha, multi-PIC, NPWP/PKP, termin, rekening bank/SWIFT, cetak RM-PRC-202 & export Excel.',
  },
  supplier_selections: {
    title: '2.2 Seleksi Supplier Baru (ISO RM-PRC-206)',
    description: 'Evaluasi calon supplier baru: 14 checklist persyaratan dokumen, penilaian Quality/Cost/Delivery (QCD), 3 tahap approval & auto-registrasi ke Master Supplier.',
  },
};

function normalizePurchasingTab(subFeature: string | null | undefined): PurchasingTabId {
  switch (subFeature) {
    case 'purchase_orders':
    case 'po':
    case 'orders':
      return 'purchase_orders';
    case 'purchase_requests':
    case 'pr':
      return 'purchase_requests';
    case 'exim_docs':
    case 'exim':
    case 'exim_documents':
      return 'exim_docs';
    case 'suppliers':
    case 'master_suppliers':
      return 'suppliers';
    case 'supplier_selections':
    case 'selection':
    case 'seleksi':
      return 'supplier_selections';
    default:
      return 'purchase_orders';
  }
}

export const ProcurementEximModule: React.FC = () => {
  const activeModule = useAppStore((state) => state.activeModule);
  const subPurchasing = useAppStore((state) => state.activeSubFeature?.purchasing);
  const subProcurement = useAppStore((state) => state.activeSubFeature?.procurement);
  const activeSubFeature = subPurchasing || subProcurement || null;
  const targetModuleKey = activeModule === 'procurement' ? 'procurement' : 'purchasing';

  const { data: summary } = useQuery({
    queryKey: ['purchasingDashboardSummary'],
    queryFn: getPurchasingDashboardSummaryApi,
    staleTime: 60_000,
    retry: false,
  });

  const navigateTab = (tab: PurchasingTabId | null) => {
    appStore.setActiveSubFeature(targetModuleKey, tab);
    if (targetModuleKey === 'procurement') {
      appStore.setActiveSubFeature('purchasing', tab);
    }
  };

  const options: PageOptionItem[] = [
    {
      id: 'purchase_orders',
      label: '3.1 PO Supplier',
      subtitle: 'Order & Rekapitulasi PO',
      icon: ShoppingCart,
      badge: summary ? `${summary.purchaseOrders.openSent + summary.purchaseOrders.partialReceived} Aktif` : undefined,
    },
    {
      id: 'purchase_requests',
      label: '3.7 Approval PR',
      subtitle: 'PR Masuk dari PPIC',
      icon: FileSpreadsheet,
      badge:
        summary && summary.purchaseOrders.prPendingApproval > 0
          ? `${summary.purchaseOrders.prPendingApproval} Pending`
          : undefined,
    },
    {
      id: 'exim_docs',
      label: '3.1 Dokumen EXIM',
      subtitle: 'BC 2.3/2.7/4.0 & SPPB',
      icon: Ship,
      badge: summary ? `${summary.eximDocuments.total} Dok` : undefined,
    },
    {
      id: 'suppliers',
      label: '2.2 Master Supplier',
      subtitle: 'Daftar RM-PRC-202',
      icon: Building2,
      badge: summary ? `${summary.suppliers.total} Sup` : undefined,
    },
    {
      id: 'supplier_selections',
      label: '2.2 Seleksi Supplier',
      subtitle: 'Form ISO RM-PRC-206',
      icon: ClipboardCheck,
      badge:
        summary && summary.suppliers.pendingSelections > 0
          ? `${summary.suppliers.pendingSelections} Proses`
          : undefined,
    },
  ];

  if (!activeSubFeature) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'purchase_orders',
        label: '3.1 Purchase Order (PO Supplier) & Rekapitulasi',
        subtitle: `Buat PO langsung / kelola PO terbit (format PO Supplier.xlsx), validasi Check/Release & rekap bulanan${
          summary
            ? ` (${summary.purchaseOrders.totalIssuedCount} PO terbit • Nilai ${formatIDR(summary.purchaseOrders.totalIssuedAmount)})`
            : ''
        }`,
        icon: ShoppingCart,
        iconColor: 'text-indigo-600',
        badge: summary ? `${summary.purchaseOrders.openSent} Terbuka` : '3.1',
        badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        onClick: () => navigateTab('purchase_orders'),
      },
      {
        id: 'purchase_requests',
        label: '3.7 Approval Purchase Request (PR PPIC → PO)',
        subtitle: `Review pengajuan PR (RM-FIN-102) dari Warehouse & PPIC lalu Approve menjadi PO Supplier resmi${
          summary
            ? ` (${summary.purchaseOrders.prPendingApproval} menunggu approval Purchasing)`
            : ''
        }`,
        icon: FileSpreadsheet,
        iconColor: 'text-amber-600',
        badge:
          summary && summary.purchaseOrders.prPendingApproval > 0
            ? `${summary.purchaseOrders.prPendingApproval} Pending`
            : '3.7',
        badgeColor:
          summary && summary.purchaseOrders.prPendingApproval > 0
            ? 'bg-amber-100 text-amber-800 border-amber-200'
            : 'bg-slate-100 text-slate-700 border-slate-200',
        onClick: () => navigateTab('purchase_requests'),
      },
      {
        id: 'exim_docs',
        label: '3.1 Dokumen EXIM & Kepabeanan (Bea Cukai)',
        subtitle: `Pencatatan & upload PDF BC 2.3, BC 2.7, BC 4.0, SPPB, B/L, Packing List & tracking clearance${
          summary
            ? ` (${summary.eximDocuments.total} dok • ${summary.eximDocuments.customsClearance} clearance • ${summary.eximDocuments.sppbReleased} SPPB)`
            : ''
        }`,
        icon: Ship,
        iconColor: 'text-sky-600',
        badge: summary ? `${summary.eximDocuments.total} Dok` : '3.1',
        badgeColor: 'bg-sky-100 text-sky-800 border-sky-200',
        onClick: () => navigateTab('exim_docs'),
      },
      {
        id: 'suppliers',
        label: '2.2 Master Database Supplier (RM-PRC-202)',
        subtitle: `Daftar Supplier Lokal, Import & Kawasan Berikat lengkap pajak/NPWP, termin, bank, cetak RM-PRC-202 & export Excel${
          summary
            ? ` (${summary.suppliers.total} total • ${summary.suppliers.local} Lokal • ${summary.suppliers.importCount} Import • ${summary.suppliers.bondedZone} KB)`
            : ''
        }`,
        icon: Building2,
        iconColor: 'text-emerald-600',
        badge: summary ? `${summary.suppliers.total} Supplier` : '2.2',
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => navigateTab('suppliers'),
      },
      {
        id: 'supplier_selections',
        label: '2.2 Seleksi Supplier Baru (ISO RM-PRC-206)',
        subtitle: `14 checklist persyaratan dokumen + penilaian Quality/Cost/Delivery (QCD) + approval 3 tahap & auto-daftar ke Master Supplier${
          summary ? ` (${summary.suppliers.pendingSelections} seleksi berjalan)` : ''
        }`,
        icon: ClipboardCheck,
        iconColor: 'text-purple-600',
        badge:
          summary && summary.suppliers.pendingSelections > 0
            ? `${summary.suppliers.pendingSelections} Proses`
            : 'RM-PRC-206',
        badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
        onClick: () => navigateTab('supplier_selections'),
      },
    ];

    return (
      <ModuleFeatureHub
        moduleCode="PURCHASING"
        moduleName="DIVISI PEMBELIAN (PURCHASING & EXIM)"
        moduleDescription="Pusat pengelolaan Master Database Supplier RM-PRC-202 (2.2), Seleksi Supplier Baru ISO RM-PRC-206 (2.2), Approval PR → PO Supplier (3.1 & 3.7), serta Pencatatan & Upload Dokumen EXIM / Kepabeanan (3.1)."
        headerBgColor="bg-indigo-700"
        items={hubItems}
        onBackToHome={() => appStore.setActiveModule('home')}
      />
    );
  }

  const currentTab = normalizePurchasingTab(activeSubFeature);
  const meta = TAB_META[currentTab];

  return (
    <div className="space-y-5">
      <ModulePageHeader
        moduleCode="PURCHASING"
        title={meta.title}
        description={meta.description}
        badgeColor="bg-indigo-50 text-indigo-800 border-indigo-200"
        options={options}
        activeOption={currentTab}
        onSelectOption={(opt) => navigateTab(opt as PurchasingTabId)}
        onBackToMenu={() => navigateTab(null)}
        menuName="Pembelian (Purchasing)"
      />

      {currentTab === 'purchase_orders' && <PurchaseOrdersTab />}
      {currentTab === 'purchase_requests' && <PurchaseRequestsTab />}
      {currentTab === 'exim_docs' && <EximDocumentsTab />}
      {currentTab === 'suppliers' && <MasterSuppliersTab />}
      {currentTab === 'supplier_selections' && <SupplierSelectionTab />}

      <ModuleViewFooter
        onBack={() => navigateTab(null)}
        backLabel="KEMBALI KE MENU PEMBELIAN (PURCHASING)"
      />
    </div>
  );
};
