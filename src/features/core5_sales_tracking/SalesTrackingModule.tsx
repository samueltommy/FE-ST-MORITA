import React from 'react';
import {
  Mail,
  Users,
  FileSpreadsheet,
  FileCheck2,
  BookOpen,
  BarChart3,
  ClipboardList,
  Award,
  Utensils,
  TrendingUp,
  AlertTriangle,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModuleViewFooter } from '../../components/layout/ModuleViewFooter';
import { getSalesDashboardSummaryApi } from '../../services/salesService';
import { SalesInboxTab } from './SalesInboxTab';
import { CustomersTab } from './CustomersTab';
import { QuotationsTab } from './QuotationsTab';
import { SalesPoAndIoTab } from './SalesPoAndIoTab';
import { ECatalogTab } from './ECatalogTab';
import { MarketAnalysisTab } from './MarketAnalysisTab';
import { DailyActivityAndSamplesTab } from './DailyActivityAndSamplesTab';
import { SalesCommissionsAutoSyncTab } from './SalesCommissionsAutoSyncTab';
import { SalesEntertainmentsV2Tab } from './SalesEntertainmentsV2Tab';
import { SalesForecastsTab } from './SalesForecastsTab';
import { SalesComplaintsTab } from './SalesComplaintsTab';

type SalesTabId =
  | 'inbox'
  | 'customers'
  | 'quotations'
  | 'customer_pos'
  | 'e_catalog'
  | 'market_analysis'
  | 'daily_activities'
  | 'commissions'
  | 'entertainments'
  | 'forecasts'
  | 'complaints';

const TAB_META: Record<SalesTabId, { title: string; description: string }> = {
  inbox: {
    title: 'Kotak Surat (Inbox) & Antrean Approval Sales',
    description: 'Antrean konfirmasi Quotation, Incoming Order, Sample/PDS, Entertain, Forecasting, E-Complaint & Pengumuman Komersial terbaru.',
  },
  customers: {
    title: 'Master Customer, Pajak & Multi-Alamat (2.1)',
    description: 'Database customer baru/lama, NPWP/NIK/PKP, Fax, termin pembayaran, zonasi wilayah, dan multi-alamat pengiriman.',
  },
  quotations: {
    title: 'Penawaran Harga (Quotation) & Approval 2-Tahap (5.1)',
    description: 'Input Quotation resmi (termasuk item custom & MOQ), konfirmasi Manager Marketing, Cost Control, ACC by Buyer + Cetak PDF.',
  },
  customer_pos: {
    title: 'Customer PO & Sales Order / Incoming Order (5.2)',
    description: 'Input PO Customer, konversi PO/Quotation ke Sales Order (IO) dengan VAT/Diskon/Terbilang, konfirmasi 2-tahap + Cetak SO.',
  },
  e_catalog: {
    title: 'Marketing Digital & E-Katalog (5.5)',
    description: 'Repositori Quotation Template, Promosi, Surat Perkenalan, Greetings, Brochure, Product Knowledge, Youtube Channel & Surat Komersial.',
  },
  market_analysis: {
    title: 'Analisa Market (Pivot Multi-Periode, Komparasi & Visualisasi — 5.6)',
    description: 'Laporan Incoming Order & Sales Invoice berdasarkan Product, Sales Person, Customer & Zonasi + Export Excel (.xlsx) / CSV.',
  },
  daily_activities: {
    title: 'Sales Daily Activity (SDA), Sales Target, Permintaan Sample & PDS (6.2)',
    description: 'Laporan harian tim Sales, Tabulasi & Grafik Sales Target (Export Excel), formulir Permintaan Sample (Win/Lose) & Permintaan PDS.',
  },
  commissions: {
    title: 'Komisi Sales — Auto-Sync SDA & Penjualan (6.3)',
    description: 'Sinkronisasi otomatis komisi existing sales, new customer & bonus dari Sales Invoice atau Incoming Order + cetak slip.',
  },
  entertainments: {
    title: 'Entertain Sales & Approval 2-Tahap (6.4)',
    description: 'Pengajuan entertain customer, upload nota, approval Manager Marketing & Finance + cetak formulir.',
  },
  forecasts: {
    title: 'Forecasting Sales Customer (6.5)',
    description: 'Input Forecasting bulanan per customer/produk dan approval Manager Marketing / Direksi.',
  },
  complaints: {
    title: 'E-Complaint, Disposisi Internal & Corrective Action (6.6)',
    description: 'Formulir klaim ketidaksesuaian + bukti foto & disposisi divisi, Root Cause & Corrective Action.',
  },
};

function normalizeSalesTab(subFeature: string | null | undefined): SalesTabId {
  switch (subFeature) {
    case 'inbox':
    case 'kotak_surat':
      return 'inbox';
    case 'customers':
    case 'customer':
      return 'customers';
    case 'quotations':
    case 'quotation_gating':
      return 'quotations';
    case 'customer_pos':
    case 'incoming_orders':
    case 'e_tracking':
      return 'customer_pos';
    case 'e_catalog':
      return 'e_catalog';
    case 'market_analysis':
    case 'sales_report':
      return 'market_analysis';
    case 'daily_activities':
    case 'sales_activities':
    case 'sales_target':
    case 'sample_requests':
    case 'pds_requests':
      return 'daily_activities';
    case 'commissions':
      return 'commissions';
    case 'entertainments':
      return 'entertainments';
    case 'forecasts':
      return 'forecasts';
    case 'complaints':
    case 'complaints_rma':
      return 'complaints';
    default:
      return 'quotations';
  }
}

export const SalesTrackingModule: React.FC = () => {
  // All hooks strictly at top of component (Rules of Hooks)
  const activeSubFeature = useAppStore((state) => state.activeSubFeature?.sales);
  const { data: dashSummary } = useQuery({
    queryKey: ['salesDashboardSummary'],
    queryFn: getSalesDashboardSummaryApi,
    staleTime: 60_000,
    retry: false,
  });

  const unreadCount = dashSummary?.inboxUnreadCount ?? 0;

  const pageOptions: PageOptionItem[] = [
    {
      id: 'inbox',
      label: unreadCount > 0 ? `Kotak Surat (${unreadCount})` : 'Kotak Surat',
      subtitle: 'Antrean Approval & Notice',
      icon: Mail,
    },
    { id: 'customers', label: 'Customer Master', subtitle: '2.1 Pajak, Fax & Multi-Alamat', icon: Users },
    { id: 'quotations', label: 'Quotation', subtitle: '5.1 Mgr, CC & Buyer ACC', icon: FileSpreadsheet },
    { id: 'customer_pos', label: 'PO & Sales Order', subtitle: '5.2 PO → IO & Cetak SO', icon: FileCheck2 },
    { id: 'e_catalog', label: 'Marketing Digital', subtitle: '5.5 E-Katalog & YouTube', icon: BookOpen },
    { id: 'market_analysis', label: 'Analisa Market', subtitle: '5.6 Pivot, XLSX & Grafik', icon: BarChart3 },
    { id: 'daily_activities', label: 'SDA, Sample & PDS', subtitle: '6.2 Kinerja, Sample & PDS', icon: ClipboardList },
    { id: 'commissions', label: 'Komisi Sales', subtitle: '6.3 Auto-Sync & Slip', icon: Award },
    { id: 'entertainments', label: 'Entertain Sales', subtitle: '6.4 Approval Mkt & Finance', icon: Utensils },
    { id: 'forecasts', label: 'Forecasting', subtitle: '6.5 Input & Approval', icon: TrendingUp },
    { id: 'complaints', label: 'E-Complaint', subtitle: '6.6 Disposisi & CA', icon: AlertTriangle },
  ];

  // Hub Menu when no sub-feature selected
  if (!activeSubFeature) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'inbox',
        label: 'Kotak Surat ★ (Inbox & Antrean Approval)',
        subtitle: 'Pantau seluruh antrean konfirmasi Quotation, IO, Sample/PDS, Entertain, Forecast, Complaint & surat komersial terbaru',
        icon: Mail,
        iconColor: 'text-emerald-600',
        badge: unreadCount > 0 ? `${unreadCount} Pending` : 'Inbox',
        badgeColor: unreadCount > 0 ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'inbox'),
      },
      {
        id: 'customers',
        label: '2.1 Master Customer, Pajak & Multi-Alamat',
        subtitle: `Kelola Customer Baru/Lama${dashSummary ? ` (${dashSummary.customers.total} total, ${dashSummary.customers.new} baru)` : ''}, NPWP/NIK/PKP, Fax, Payment Term, Zonasi & Multi-Alamat`,
        icon: Users,
        iconColor: 'text-purple-600',
        badge: '2.1',
        badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'customers'),
      },
      {
        id: 'quotations',
        label: '5.1 Quotation, Approval 2-Tahap & ACC Buyer',
        subtitle: `Input penawaran resmi${dashSummary ? ` (${dashSummary.quotationsTotal} dokumen)` : ''}, item custom & MOQ, approval Manager & Cost Control, ACC Buyer + Cetak PDF`,
        icon: FileSpreadsheet,
        iconColor: 'text-amber-600',
        badge: '5.1',
        badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'quotations'),
      },
      {
        id: 'customer_pos',
        label: '5.2 Customer PO & Sales Order / Incoming Order',
        subtitle: `Catat PO Customer, konversi ke Sales Order (IO)${dashSummary ? ` (${dashSummary.incomingOrdersTotal} IO)` : ''}, edit VAT/Diskon/Terbilang, konfirmasi 2-tahap + Cetak SO`,
        icon: FileCheck2,
        iconColor: 'text-emerald-600',
        badge: '5.2',
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'customer_pos'),
      },
      {
        id: 'e_catalog',
        label: '5.5 Marketing Digital & E-Katalog',
        subtitle: `Quotation Template, Promosi, Surat Perkenalan, Greetings, Brochure, Product Knowledge, Youtube Channel & Surat Komersial${dashSummary ? ` (${dashSummary.eCatalogPublishedTotal} materi)` : ''}`,
        icon: BookOpen,
        iconColor: 'text-sky-600',
        badge: '5.5',
        badgeColor: 'bg-sky-100 text-sky-800 border-sky-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'e_catalog'),
      },
      {
        id: 'market_analysis',
        label: '5.6 Analisa Market (Pivot, Komparasi & Visualisasi)',
        subtitle: 'Laporan Incoming Order & Sales Invoice berdasarkan Product, Sales Person, Customer & Zonasi + Export Excel (.xlsx) / CSV',
        icon: BarChart3,
        iconColor: 'text-blue-600',
        badge: '5.6',
        badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'market_analysis'),
      },
      {
        id: 'daily_activities',
        label: '6.2 Sales Daily Activity (SDA), Sales Target, Sample & PDS',
        subtitle: 'Laporan harian SDA, Tabulasi & Grafik Sales Target (Export .xlsx), Form Permintaan Sample (Kode Barang/Part#/Width/Length) & PDS',
        icon: ClipboardList,
        iconColor: 'text-indigo-600',
        badge: '6.2',
        badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'daily_activities'),
      },
      {
        id: 'commissions',
        label: '6.3 Komisi Sales (Auto-Sync SDA & Penjualan)',
        subtitle: 'Preview & sinkronisasi otomatis komisi existing sales, new customer & bonus dari Sales Invoice / Incoming Order + cetak slip',
        icon: Award,
        iconColor: 'text-violet-600',
        badge: '6.3',
        badgeColor: 'bg-violet-100 text-violet-800 border-violet-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'commissions'),
      },
      {
        id: 'entertainments',
        label: '6.4 Entertain Sales (Pengajuan & Approval 2-Tahap)',
        subtitle: 'Pengajuan entertain customer, upload nota, approval Manager Marketing & Finance + cetak form resmi',
        icon: Utensils,
        iconColor: 'text-rose-600',
        badge: '6.4',
        badgeColor: 'bg-rose-100 text-rose-800 border-rose-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'entertainments'),
      },
      {
        id: 'forecasts',
        label: '6.5 Forecasting Sales Customer (Input & Approval)',
        subtitle: 'Input proyeksi penjualan bulanan per customer & produk + approval Manager Marketing / Direksi',
        icon: TrendingUp,
        iconColor: 'text-teal-600',
        badge: '6.5',
        badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'forecasts'),
      },
      {
        id: 'complaints',
        label: '6.6 E-Complaint, Disposisi Internal & Corrective Action',
        subtitle: 'Klaim ketidaksesuaian + bukti foto, disposisi tiket antar divisi & pencatatan Root Cause / Corrective Action',
        icon: AlertTriangle,
        iconColor: 'text-orange-600',
        badge: '6.6',
        badgeColor: 'bg-orange-100 text-orange-800 border-orange-200',
        onClick: () => appStore.setActiveSubFeature('sales', 'complaints'),
      },
    ];

    return (
      <ModuleFeatureHub
        moduleCode="SALES"
        moduleName="DIVISI SALES & MARKETING"
        moduleDescription="Pusat operasional lengkap tim Sales: Kotak Surat, Master Customer (2.1), Quotation (5.1), Customer PO & Sales Order (5.2), Marketing Digital (5.5), Analisa Market Pivot & XLSX (5.6), SDA / Sample / PDS (6.2), Komisi Auto-Sync (6.3), Entertain (6.4), Forecasting (6.5), dan E-Complaint (6.6)."
        headerBgColor="bg-amber-600"
        items={hubItems}
        onBackToHome={() => appStore.setActiveModule('home')}
      />
    );
  }

  const currentTab = normalizeSalesTab(activeSubFeature);
  const meta = TAB_META[currentTab];
  const dailyInitialSection =
    activeSubFeature === 'pds_requests'
      ? 'pds'
      : activeSubFeature === 'sample_requests'
      ? 'samples'
      : activeSubFeature === 'sales_target'
      ? 'sales_target'
      : 'sda';

  return (
    <div className="space-y-5">
      <ModulePageHeader
        moduleCode="SALES"
        title={meta.title}
        description={meta.description}
        badgeColor="bg-amber-50 text-amber-800 border-amber-300"
        options={pageOptions}
        activeOption={currentTab}
        onSelectOption={(optId) => appStore.setActiveSubFeature('sales', optId)}
        onBackToMenu={() => appStore.setActiveSubFeature('sales', null)}
        menuName="Penjualan (Sales)"
      />

      {currentTab === 'inbox' && <SalesInboxTab />}
      {currentTab === 'customers' && <CustomersTab />}
      {currentTab === 'quotations' && <QuotationsTab />}
      {currentTab === 'customer_pos' && (
        <SalesPoAndIoTab
          key={activeSubFeature === 'incoming_orders' ? 'io' : 'po'}
          initialSection={activeSubFeature === 'incoming_orders' ? 'io' : 'po'}
        />
      )}
      {currentTab === 'e_catalog' && <ECatalogTab />}
      {currentTab === 'market_analysis' && <MarketAnalysisTab />}
      {currentTab === 'daily_activities' && (
        <DailyActivityAndSamplesTab
          key={dailyInitialSection}
          initialSection={dailyInitialSection}
        />
      )}
      {currentTab === 'commissions' && <SalesCommissionsAutoSyncTab />}
      {currentTab === 'entertainments' && <SalesEntertainmentsV2Tab />}
      {currentTab === 'forecasts' && <SalesForecastsTab />}
      {currentTab === 'complaints' && <SalesComplaintsTab />}

      <ModuleViewFooter
        onBack={() => appStore.setActiveSubFeature('sales', null)}
        backLabel="BACK (KEMBALI KE MENU PENJUALAN)"
      />
    </div>
  );
};
