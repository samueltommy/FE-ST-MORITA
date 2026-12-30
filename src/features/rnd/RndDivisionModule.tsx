import React from 'react';
import {
  Layers,
  PackageCheck,
  Send,
  FlaskConical,
  ClipboardList,
  Database,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModuleViewFooter } from '../../components/layout/ModuleViewFooter';
import { getRndDashboardSummaryApi } from '../../services/rndService';
import { RawMaterialsTab } from './RawMaterialsTab';
import { FinishProductsTab } from './FinishProductsTab';
import { SampleProcurementTab } from './SampleProcurementTab';
import { SampleMonitoringTab } from './SampleMonitoringTab';
import { ProductDevelopmentTab } from './ProductDevelopmentTab';
import { RndTaxonomyTab } from './RndTaxonomyModal';

type RndTabId =
  | 'raw_materials'
  | 'finish_products'
  | 'sample_procurements'
  | 'sample_monitorings'
  | 'product_developments'
  | 'taxonomy';

const TAB_META: Record<RndTabId, { title: string; description: string }> = {
  raw_materials: {
    title: '2.4 Modul Raw Material (01 RAW MATERIAL — 1A s/d 1G)',
    description: 'Pendaftaran bahan baku 1:1 R&D - Catagory Product.xlsx (1A Category, 1B Product Category, 1C Name, 1D No, 1E Desc, 1F Size RM & Supporting Release/Foam, 1G 11 Parameter Spesifikasi + TDS/MSDS).',
  },
  finish_products: {
    title: '2.5 Modul Finish Product (02 FINISH GOOD — 2A..2D + Unit & Brand)',
    description: 'Pendefinisian barang jadi siap jual (2A Product Category, 2B Product Name, 2C Product No RM induk yang otomatis mewarisi 11 spek teknis, 2D Size Finish Good, Unit & Brand).',
  },
  sample_procurements: {
    title: '3.3 Pengadaan & Permintaan Harga Sampel (Kolaborasi R&D ↔ Purchasing)',
    description: 'Pengajuan sampel Baru/Eksisting ke vendor luar, input penawaran harga/MOQ/lead time & quotation oleh Purchasing, hingga konfirmasi tiba yang otomatis memicu tiket uji 3.4.',
  },
  sample_monitorings: {
    title: '3.4 Pemantauan Sampel (Histori Pengujian Sampel Supplier)',
    description: 'Pelacakan Kode Supplier, Kode Produk, Qty Datang/Keluar + sisa otomatis, MOQ, Harga, Hasil Uji Lab, Parameter Uji, User Penguji, Export Excel & Cetak Laporan Uji.',
  },
  product_developments: {
    title: '4.2 Pengembangan Produk Baru (Form PD Sheet — RM-PD-101)',
    description: 'Pengajuan Permohonan Produk Baru 1:1 RM-PD-101 (4.2.1 Marketing & R&D), pembaruan dokumen spesifikasi & trial, hingga Approval Sampel Akhir Hal. 2 oleh R&D (4.2.2) + Cetak.',
  },
  taxonomy: {
    title: 'Master Taksonomi Produk R&D (Sheet Database — 1A, 1B/2A & 1G)',
    description: 'Kelola 144+ entri master lookup R&D (Category, 68 Product Category, Backing, Adhesive, Tape Color, Application & Temperature) dengan penambahan dinamis (add/new).',
  },
};

function normalizeRndTab(subFeature: string | null | undefined): RndTabId {
  switch (subFeature) {
    case 'raw_materials':
    case 'raw_material':
    case 'rm':
      return 'raw_materials';
    case 'finish_products':
    case 'finish_good':
    case 'fg':
      return 'finish_products';
    case 'sample_procurements':
    case 'sample_requests':
    case 'procurement':
      return 'sample_procurements';
    case 'sample_monitorings':
    case 'monitoring':
    case 'rnd_trials':
      return 'sample_monitorings';
    case 'product_developments':
    case 'product_dev':
    case 'pd_sheet':
    case 'rm_pd_101':
      return 'product_developments';
    case 'taxonomy':
    case 'database':
      return 'taxonomy';
    default:
      return 'raw_materials';
  }
}

export const RndDivisionModule: React.FC = () => {
  const activeSubFeature = useAppStore((state) => state.activeSubFeature?.rnd);

  const { data: summary } = useQuery({
    queryKey: ['rndDashboardSummary'],
    queryFn: getRndDashboardSummaryApi,
    staleTime: 60_000,
    retry: false,
  });

  const options: PageOptionItem[] = [
    {
      id: 'raw_materials',
      label: '2.4 Raw Material',
      subtitle: '01 RM (1A s/d 1G)',
      icon: Layers,
      badge: summary ? `${summary.rawMaterials.total} RM` : undefined,
    },
    {
      id: 'finish_products',
      label: '2.5 Finish Product',
      subtitle: '02 FG (2A..2D + Unit/Brand)',
      icon: PackageCheck,
      badge: summary ? `${summary.finishProducts.total} FG` : undefined,
    },
    {
      id: 'sample_procurements',
      label: '3.3 Pengadaan Sampel',
      subtitle: 'RFQ Vendor R&D ↔ PRC',
      icon: Send,
      badge:
        summary && summary.sampleProcurements.pendingPurchasing > 0
          ? `${summary.sampleProcurements.pendingPurchasing} RFQ`
          : undefined,
    },
    {
      id: 'sample_monitorings',
      label: '3.4 Pemantauan Sampel',
      subtitle: 'Uji Lab & Mutasi Sampel',
      icon: FlaskConical,
      badge:
        summary && summary.sampleMonitorings.pendingOrTesting > 0
          ? `${summary.sampleMonitorings.pendingOrTesting} Uji`
          : undefined,
    },
    {
      id: 'product_developments',
      label: '4.2 Pengembangan Produk',
      subtitle: 'PD Sheet RM-PD-101',
      icon: ClipboardList,
      badge:
        summary && summary.productDevelopments.active > 0
          ? `${summary.productDevelopments.active} Aktif`
          : summary
          ? `${summary.productDevelopments.total}`
          : undefined,
    },
    {
      id: 'taxonomy',
      label: 'Master Taksonomi',
      subtitle: 'Sheet Database (add/new)',
      icon: Database,
      badge: summary ? `${summary.taxonomyTotalEntries}` : undefined,
    },
  ];

  if (!activeSubFeature) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'raw_materials',
        label: '2.4 Modul Raw Material (01 RAW MATERIAL — 1A..1G)',
        subtitle: `Pendaftaran bahan baku 1:1 Excel R&D (1A Category s/d 1G 11 Parameter Spesifikasi + TDS/MSDS)${
          summary ? ` (${summary.rawMaterials.total} RM • ${summary.rawMaterials.withRndSpecs} punya spek R&D)` : ''
        }`,
        icon: Layers,
        iconColor: 'text-amber-600',
        badge: summary ? `${summary.rawMaterials.total} RM` : '2.4',
        badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
        onClick: () => appStore.setActiveSubFeature('rnd', 'raw_materials'),
      },
      {
        id: 'finish_products',
        label: '2.5 Modul Finish Product (02 FINISH GOOD — 2A..2D)',
        subtitle: `Pendefinisian barang jadi (2A..2D + Unit & Brand) yang otomatis mewarisi 11 spek teknis dari induk RM${
          summary ? ` (${summary.finishProducts.total} FG • ${summary.finishProducts.linkedToRm} tertaut RM)` : ''
        }`,
        icon: PackageCheck,
        iconColor: 'text-emerald-600',
        badge: summary ? `${summary.finishProducts.total} FG` : '2.5',
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => appStore.setActiveSubFeature('rnd', 'finish_products'),
      },
      {
        id: 'sample_procurements',
        label: '3.3 Pengadaan & Permintaan Harga Sampel (R&D ↔ Purchasing)',
        subtitle: `Pengajuan sampel Baru/Eksisting ke vendor luar, input penawaran harga/MOQ/quotation & auto-trigger uji 3.4${
          summary ? ` (${summary.sampleProcurements.total} pengajuan • ${summary.sampleProcurements.pendingPurchasing} proses PRC)` : ''
        }`,
        icon: Send,
        iconColor: 'text-sky-600',
        badge:
          summary && summary.sampleProcurements.pendingPurchasing > 0
            ? `${summary.sampleProcurements.pendingPurchasing} Pending`
            : '3.3',
        badgeColor: 'bg-sky-100 text-sky-800 border-sky-200',
        onClick: () => appStore.setActiveSubFeature('rnd', 'sample_procurements'),
      },
      {
        id: 'sample_monitorings',
        label: '3.4 Pemantauan Sampel (Histori Uji Sampel Supplier)',
        subtitle: `Pelacakan Kode Supplier, Kode Produk, Qty Datang/Keluar, MOQ, Harga, Hasil Uji Lab & User Penguji${
          summary ? ` (${summary.sampleMonitorings.total} sampel • ${summary.sampleMonitorings.pendingOrTesting} belum selesai • ${summary.sampleMonitorings.passed} PASS)` : ''
        }`,
        icon: FlaskConical,
        iconColor: 'text-purple-600',
        badge:
          summary && summary.sampleMonitorings.pendingOrTesting > 0
            ? `${summary.sampleMonitorings.pendingOrTesting} Uji`
            : '3.4',
        badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
        onClick: () => appStore.setActiveSubFeature('rnd', 'sample_monitorings'),
      },
      {
        id: 'product_developments',
        label: '4.2 Pengembangan Produk Baru (Form PD Sheet — RM-PD-101)',
        subtitle: `Form Permohonan Produk Baru 1:1 RM-PD-101 (4.2.1 Marketing ↔ 4.2.2 R&D), update dokumen spesifikasi, Approval Sampel Akhir Hal. 2 & Cetak${
          summary ? ` (${summary.productDevelopments.total} proyek • ${summary.productDevelopments.active} aktif • ${summary.productDevelopments.approved} approved)` : ''
        }`,
        icon: ClipboardList,
        iconColor: 'text-indigo-600',
        badge:
          summary && summary.productDevelopments.active > 0
            ? `${summary.productDevelopments.active} Aktif`
            : '4.2',
        badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        onClick: () => appStore.setActiveSubFeature('rnd', 'product_developments'),
      },
      {
        id: 'taxonomy',
        label: 'Master Taksonomi Produk R&D (Sheet Database)',
        subtitle: `Kelola 9 grup lookup (1A Category, 1B Product Category, Backing, Adhesive, Color, Application, Temp) — mendukung add/new${
          summary ? ` (${summary.taxonomyTotalEntries} entri aktif)` : ''
        }`,
        icon: Database,
        iconColor: 'text-teal-600',
        badge: summary ? `${summary.taxonomyTotalEntries} Entri` : 'Database',
        badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
        onClick: () => appStore.setActiveSubFeature('rnd', 'taxonomy'),
      },
    ];

    return (
      <ModuleFeatureHub
        moduleCode="RND"
        moduleName="DIVISI RESEARCH & DEVELOPMENT (R&D)"
        moduleDescription="Pusat pengelolaan Raw Material 01 (2.4), Finish Product 02 (2.5), Pengadaan & RFQ Sampel Vendor R&D ↔ Purchasing (3.3), Pemantauan & Pengujian Sampel Supplier (3.4), serta Master Taksonomi Produk R&D."
        headerBgColor="bg-teal-700"
        items={hubItems}
        onBackToHome={() => appStore.setActiveModule('home')}
      />
    );
  }

  const currentTab = normalizeRndTab(activeSubFeature);
  const meta = TAB_META[currentTab];

  return (
    <div className="space-y-5">
      <ModulePageHeader
        moduleCode="RND"
        title={meta.title}
        description={meta.description}
        badgeColor="bg-teal-50 text-teal-800 border-teal-200"
        options={options}
        activeOption={currentTab}
        onSelectOption={(opt) => appStore.setActiveSubFeature('rnd', opt)}
        onBackToMenu={() => appStore.setActiveSubFeature('rnd', null)}
        menuName="R&D"
      />

      {currentTab === 'raw_materials' && <RawMaterialsTab />}
      {currentTab === 'finish_products' && <FinishProductsTab />}
      {currentTab === 'sample_procurements' && <SampleProcurementTab />}
      {currentTab === 'sample_monitorings' && <SampleMonitoringTab />}
      {currentTab === 'product_developments' && <ProductDevelopmentTab />}
      {currentTab === 'taxonomy' && <RndTaxonomyTab />}

      <ModuleViewFooter
        onBack={() => appStore.setActiveSubFeature('rnd', null)}
        backLabel="KEMBALI KE MENU R&D"
      />
    </div>
  );
};
