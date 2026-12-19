import React from 'react';
import {
  Boxes,
  Barcode,
  ClipboardList,
  FileSpreadsheet,
  Truck,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModuleViewFooter } from '../../components/layout/ModuleViewFooter';
import { getWarehouseDashboardSummaryApi } from '../../services/warehousePpicService';
import { formatIDR } from '../../utils/invoiceCalculator';
import { ItemSetupAndNonInventoryTab } from './ItemSetupAndNonInventoryTab';
import { ProductStockTab } from './ProductStockTab';
import { PurchaseRequestsTab } from './PurchaseRequestsTab';
import { ReceivingTab } from './ReceivingTab';

type WarehouseTabId =
  | 'items'
  | 'product_stocks'
  | 'non_inventory'
  | 'purchase_requests'
  | 'receiving';

const TAB_META: Record<WarehouseTabId, { title: string; description: string }> = {
  items: {
    title: '2.3 Item Setup (Database Produk & Hierarki Katalog)',
    description: 'Pengaturan hierarki katalog pabrik (Raw Material, WIP, Finish Goods, Material Pendukung, Sparepart), dimensi, min stock & harga standar.',
  },
  product_stocks: {
    title: '2.6 Product Stock, Update Price, Label Barcode, LOT & Expired Date',
    description: 'Kontrol visibilitas stok per zona (RM, BOPP, Pendukung, WIP, FG, Return), umur stok, cetak label Code-128, alokasi LOT/Expired, adjustment & transfer.',
  },
  non_inventory: {
    title: '2.7 Non Inventory Item List (ATK, K3, Kebersihan & Consumable)',
    description: 'Pencatatan dan pengelolaan barang pendukung pabrik yang tidak masuk stok bahan baku utama (ATK, K3, kebersihan, consumable pabrik).',
  },
  purchase_requests: {
    title: '3.7 Purchase Request (PR RM-FIN-102 → PO Supplier)',
    description: 'Pengajuan PR oleh PPIC (DRAFT/REQUESTED) lengkap dengan Reference of Stock Data & Purchasing Plan, serta Approval oleh Purchasing menjadi PO Supplier.',
  },
  receiving: {
    title: '3.8 Receiving / Bukti Barang Masuk (RM-PRC-104) & Antrean IQC',
    description: 'Penerimaan barang parsial dari PO Supplier berdasarkan Surat Jalan, otomatis membentuk batch HOLD & memicu tiket inspeksi IQC.',
  },
};

function normalizeWarehouseTab(subFeature: string | null | undefined): WarehouseTabId {
  switch (subFeature) {
    case 'items':
    case 'item_setup':
      return 'items';
    case 'product_stocks':
    case 'stocks':
      return 'product_stocks';
    case 'non_inventory':
    case 'non_inventory_items':
      return 'non_inventory';
    case 'purchase_requests':
    case 'pr':
      return 'purchase_requests';
    case 'receiving':
    case 'goods_receipts':
    case 'bbm':
      return 'receiving';
    default:
      return 'product_stocks';
  }
}

export const WarehousePpicDivisionModule: React.FC = () => {
  const activeSubFeature = useAppStore((state) => state.activeSubFeature?.warehouse_ppic);

  const { data: summary } = useQuery({
    queryKey: ['warehouseDashboardSummary'],
    queryFn: getWarehouseDashboardSummaryApi,
    staleTime: 60_000,
    retry: false,
  });

  const options: PageOptionItem[] = [
    {
      id: 'items',
      label: '2.3 Item Setup',
      subtitle: 'Database Produk & Hierarki',
      icon: Boxes,
      badge: summary ? `${summary.items.inventoryCount} SKU` : undefined,
    },
    {
      id: 'product_stocks',
      label: '2.6 Product Stock',
      subtitle: 'Stok, Harga, Barcode & LOT',
      icon: Barcode,
      badge: summary ? `${summary.productStocks.totalBatches} Batch` : undefined,
    },
    {
      id: 'non_inventory',
      label: '2.7 Non-Inventory',
      subtitle: 'ATK, K3 & Consumable',
      icon: ClipboardList,
      badge: summary ? `${summary.items.nonInventoryCount} Item` : undefined,
    },
    {
      id: 'purchase_requests',
      label: '3.7 Purchase Request',
      subtitle: 'PR RM-FIN-102 → PO',
      icon: FileSpreadsheet,
      badge:
        summary && summary.purchaseRequests.requestedPendingApproval > 0
          ? `${summary.purchaseRequests.requestedPendingApproval} Pending`
          : undefined,
    },
    {
      id: 'receiving',
      label: '3.8 Receiving / BBM',
      subtitle: 'Partial Receiving & IQC',
      icon: Truck,
      badge:
        summary && summary.receiving.pendingIqcTasks > 0
          ? `${summary.receiving.pendingIqcTasks} IQC`
          : undefined,
    },
  ];

  if (!activeSubFeature) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'items',
        label: '2.3 Item Setup (Database Produk)',
        subtitle: `Hierarki katalog RM, WIP, Finish Goods, Pendukung & Sparepart${
          summary ? ` (${summary.items.inventoryCount} SKU • ${summary.items.lowStockCount} Low Stock)` : ''
        }`,
        icon: Boxes,
        iconColor: 'text-sky-600',
        badge: summary ? `${summary.items.inventoryCount} SKU` : '2.3',
        badgeColor: 'bg-sky-100 text-sky-800 border-sky-200',
        onClick: () => appStore.setActiveSubFeature('warehouse_ppic', 'items'),
      },
      {
        id: 'product_stocks',
        label: '2.6 Product Stock, Update Price, Label Barcode & LOT',
        subtitle: `Kontrol visibilitas, umur stok, expired date, cetak Code-128 & mutasi${
          summary
            ? ` (${summary.productStocks.totalBatches} batch • ${summary.productStocks.holdBatches} HOLD • Nilai ${formatIDR(summary.productStocks.totalStockValue)})`
            : ''
        }`,
        icon: Barcode,
        iconColor: 'text-emerald-600',
        badge:
          summary && summary.productStocks.expiredBatches > 0
            ? `${summary.productStocks.expiredBatches} Expired`
            : summary
            ? `${summary.productStocks.totalBatches} Batch`
            : '2.6',
        badgeColor:
          summary && summary.productStocks.expiredBatches > 0
            ? 'bg-rose-100 text-rose-800 border-rose-200'
            : 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => appStore.setActiveSubFeature('warehouse_ppic', 'product_stocks'),
      },
      {
        id: 'non_inventory',
        label: '2.7 Non Inventory Item List',
        subtitle: `Katalog barang pendukung non-bahan baku: ATK, K3 Safety, Alat Kebersihan & Consumable Pabrik${
          summary ? ` (${summary.items.nonInventoryCount} item)` : ''
        }`,
        icon: ClipboardList,
        iconColor: 'text-slate-700',
        badge: summary ? `${summary.items.nonInventoryCount} Item` : '2.7',
        badgeColor: 'bg-slate-100 text-slate-800 border-slate-300',
        onClick: () => appStore.setActiveSubFeature('warehouse_ppic', 'non_inventory'),
      },
      {
        id: 'purchase_requests',
        label: '3.7 Purchase Request (PR RM-FIN-102 → PO Supplier)',
        subtitle: `PPIC input PR (DRAFT/REQUESTED) lengkap Reference of Stock Data & Purchasing Plan, Purchasing Approve jadi PO${
          summary
            ? ` (${summary.purchaseRequests.requestedPendingApproval} tunggu approve • ${summary.purchaseRequests.approvedPoOpen} PO terbuka)`
            : ''
        }`,
        icon: FileSpreadsheet,
        iconColor: 'text-indigo-600',
        badge:
          summary && summary.purchaseRequests.requestedPendingApproval > 0
            ? `${summary.purchaseRequests.requestedPendingApproval} Pending`
            : '3.7',
        badgeColor:
          summary && summary.purchaseRequests.requestedPendingApproval > 0
            ? 'bg-amber-100 text-amber-800 border-amber-200'
            : 'bg-indigo-100 text-indigo-800 border-indigo-200',
        onClick: () => appStore.setActiveSubFeature('warehouse_ppic', 'purchase_requests'),
      },
      {
        id: 'receiving',
        label: '3.8 Receiving / Bukti Barang Masuk (RM-PRC-104) & IQC',
        subtitle: `Penerimaan parsial dari PO Supplier (Surat Jalan, Container, LOT), otomatis batch HOLD & antrean IQC${
          summary
            ? ` (${summary.receiving.totalReceipts} BBM • ${summary.receiving.pendingIqcTasks} tiket IQC pending)`
            : ''
        }`,
        icon: Truck,
        iconColor: 'text-amber-600',
        badge:
          summary && summary.receiving.pendingIqcTasks > 0
            ? `${summary.receiving.pendingIqcTasks} IQC`
            : '3.8',
        badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
        onClick: () => appStore.setActiveSubFeature('warehouse_ppic', 'receiving'),
      },
    ];

    return (
      <ModuleFeatureHub
        moduleCode="WAREHOUSE_PPIC"
        moduleName="DIVISI WAREHOUSE & PPIC"
        moduleDescription="Pusat pengelolaan Item Setup (2.3), Product Stock / Update Price / Print Label / LOT & Expired (2.6), Non-Inventory Item List (2.7), Purchase Request RM-FIN-102 (3.7), dan Receiving BBM RM-PRC-104 + Auto IQC (3.8)."
        headerBgColor="bg-sky-700"
        items={hubItems}
        onBackToHome={() => appStore.setActiveModule('home')}
      />
    );
  }

  const currentTab = normalizeWarehouseTab(activeSubFeature);
  const meta = TAB_META[currentTab];

  return (
    <div className="space-y-5">
      <ModulePageHeader
        moduleCode="WAREHOUSE_PPIC"
        title={meta.title}
        description={meta.description}
        badgeColor="bg-sky-50 text-sky-800 border-sky-200"
        options={options}
        activeOption={currentTab}
        onSelectOption={(opt) => appStore.setActiveSubFeature('warehouse_ppic', opt)}
        onBackToMenu={() => appStore.setActiveSubFeature('warehouse_ppic', null)}
        menuName="Warehouse & PPIC"
      />

      {currentTab === 'items' && <ItemSetupAndNonInventoryTab key="inventory" mode="inventory" />}
      {currentTab === 'product_stocks' && <ProductStockTab />}
      {currentTab === 'non_inventory' && <ItemSetupAndNonInventoryTab key="non_inventory" mode="non_inventory" />}
      {currentTab === 'purchase_requests' && <PurchaseRequestsTab />}
      {currentTab === 'receiving' && <ReceivingTab />}

      <ModuleViewFooter
        onBack={() => appStore.setActiveSubFeature('warehouse_ppic', null)}
        backLabel="KEMBALI KE MENU WAREHOUSE & PPIC"
      />
    </div>
  );
};
