import React from 'react';
import {
  ClipboardList,
  FileText,
  Factory,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { getProductionDashboardSummaryApi } from '../../services/productionService';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { ProductionPlansTab } from './ProductionPlansTab';
import { ProductionSpksTab } from './ProductionSpksTab';
import { ProductionOutputsTab } from './ProductionOutputsTab';
import { ReworkOrdersTab } from './ReworkOrdersTab';
import { ProductionWastesTab } from './ProductionWastesTab';
import { PRODUCTION_FEATURE_FLAGS } from './productionFeatureFlags';

export const ProductionModule: React.FC = () => {
  const activeSubFeature = useAppStore(
    (state) => state.activeSubFeature?.production || state.activeSubFeature?.produksi_qc
  );

  const { data: summary } = useQuery({
    queryKey: ['productionDashboardSummary'],
    queryFn: getProductionDashboardSummaryApi,
  });

  const pageOptions: PageOptionItem[] = [
    {
      id: 'plans',
      label: 'Production Plan',
      subtitle: 'RM-PPIC-102 (IO/Sample/COA)',
      icon: ClipboardList,
    },
    {
      id: 'spks',
      label: 'Surat Perintah Kerja (SPK)',
      subtitle: 'RM-PPIC-101 R4 (Proses 1-3)',
      icon: FileText,
    },
    ...(PRODUCTION_FEATURE_FLAGS.SHOW_PRODUCTION_OUTPUTS
      ? [
          {
            id: 'outputs',
            label: 'Output Produksi',
            subtitle: 'Good, NG & RM-PPIC-201',
            icon: Factory,
          },
        ]
      : []),
    {
      id: 'reworks',
      label: 'Rework / Repair',
      subtitle: 'Pengerjaan Ulang Produksi',
      icon: RotateCcw,
    },
    {
      id: 'wastes',
      label: 'RM & Product Wastes',
      subtitle: 'Limbah & CAPA',
      icon: Trash2,
    },
  ];

  const kpiCards = [
    {
      label: 'Planning & SPK',
      value: `${summary?.spkActive ?? 0} SPK Aktif`,
      sub: `${summary?.plansPlanned ?? 0} Planned • ${summary?.spkCompleted ?? 0} Selesai`,
      tone: 'border-blue-200 bg-blue-50/40',
      icon: ClipboardList,
      iconBg: 'bg-blue-100 text-blue-700',
    },
    ...(PRODUCTION_FEATURE_FLAGS.SHOW_PRODUCTION_OUTPUTS
      ? [
          {
            label: 'Output Produksi',
            value: `${(summary?.outputsGoodQty ?? 0).toLocaleString('id-ID')} Good`,
            sub: `${(summary?.outputsNgQty ?? 0).toLocaleString('id-ID')} NG • ${summary?.outputsTotal ?? 0} Laporan`,
            tone: 'border-emerald-200 bg-emerald-50/40',
            icon: Factory,
            iconBg: 'bg-emerald-100 text-emerald-700',
          },
        ]
      : []),
    {
      label: 'Antrean Rework',
      value: `${summary?.reworkOpen ?? 0} Open`,
      sub: `${summary?.reworkPassed ?? 0} Lolos • ${summary?.reworkScrapped ?? 0} Scrap`,
      tone: (summary?.reworkOpen ?? 0) > 0 ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200 bg-white',
      icon: RotateCcw,
      iconBg: (summary?.reworkOpen ?? 0) > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600',
    },
    {
      label: 'RM & Product Wastes',
      value: `${summary?.productWasteCriticalCount ?? 0} Critical`,
      sub: `RM Waste: ${(summary?.rmWasteQty ?? 0).toLocaleString('id-ID')} • Product: ${(summary?.productWasteQty ?? 0).toLocaleString('id-ID')}`,
      tone: (summary?.productWasteCriticalCount ?? 0) > 0 ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200 bg-white',
      icon: Trash2,
      iconBg: (summary?.productWasteCriticalCount ?? 0) > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600',
    },
  ];

  const renderKpiStrip = () => (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 ${
        kpiCards.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
      } gap-3`}
    >
      {kpiCards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className={`rounded-xl border p-3.5 shadow-2xs flex items-start justify-between gap-3 ${c.tone}`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide truncate">
                {c.label}
              </div>
              <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-1 font-mono truncate">
                {c.value}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5 truncate">{c.sub}</div>
            </div>
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${c.iconBg}`}>
              <Icon className="w-4 h-4" />
            </div>
          </div>
        );
      })}
    </div>
  );

  if (!activeSubFeature) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'plans',
        label: 'Production Plan (RM-PPIC-102 Sheet R3)',
        subtitle: `Rencana produksi dari Incoming Order (IO), Sample Sales, atau COA — ${summary?.plansPlanned ?? 0} Planned`,
        icon: ClipboardList,
        iconColor: 'text-blue-600',
        badge: `${summary?.plansPlanned ?? 0} Planned`,
        badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
        onClick: () => appStore.setActiveSubFeature('production', 'plans'),
      },
      {
        id: 'spks',
        label: 'Surat Perintah Kerja / SPK (RM-PPIC-101 Sheet R4)',
        subtitle: `Penerbitan SPK dari Production Plan, 3 tab proses terpisah (Proses 1/2/3), 4 blok material anti-HOLD & cetak R4 — ${summary?.spkActive ?? 0} SPK Aktif`,
        icon: FileText,
        iconColor: 'text-emerald-700',
        badge: `${summary?.spkActive ?? 0} SPK Aktif`,
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => appStore.setActiveSubFeature('production', 'spks'),
      },
      ...(PRODUCTION_FEATURE_FLAGS.SHOW_PRODUCTION_OUTPUTS
        ? [
            {
              id: 'outputs',
              label: 'Output Produksi (Good & NG) — Penyerahan Hasil',
              subtitle:
                'Pendataan operator, pemotongan stok RM otomatis, hasil Good & NG (RM-PPIC-201) serta auto-FG berstatus HOLD',
              icon: Factory,
              iconColor: 'text-emerald-600',
              badge: `${summary?.outputsTotal ?? 0} Laporan`,
              badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
              onClick: () => appStore.setActiveSubFeature('production', 'outputs'),
            },
          ]
        : []),
      {
        id: 'reworks',
        label: 'Jalur Rework / Repair',
        subtitle: `Eksekusi pengerjaan ulang barang setengah jadi oleh Produksi & PPIC (${summary?.reworkOpen ?? 0} Open · ${summary?.reworkPassed ?? 0} Lolos · ${summary?.reworkScrapped ?? 0} Scrap)`,
        icon: RotateCcw,
        iconColor: 'text-orange-600',
        badge: `${summary?.reworkOpen ?? 0} Open`,
        badgeColor: 'bg-orange-100 text-orange-800 border-orange-200',
        onClick: () => appStore.setActiveSubFeature('production', 'reworks'),
      },
      {
        id: 'wastes',
        label: 'RM Wastes & Product Wastes (CAPA)',
        subtitle: `Pencatatan limbah bahan baku (${summary?.rmWasteQty ?? 0}) & produk gagal (${summary?.productWasteQty ?? 0} · ${summary?.productWasteCriticalCount ?? 0} Critical) lengkap dengan CAPA`,
        icon: Trash2,
        iconColor: 'text-rose-600',
        badge: `${summary?.productWasteCriticalCount ?? 0} Critical`,
        badgeColor: (summary?.productWasteCriticalCount ?? 0) > 0 ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700',
        onClick: () => appStore.setActiveSubFeature('production', 'wastes'),
      },
    ];

    return (
      <div className="space-y-4">
        {renderKpiStrip()}
        <ModuleFeatureHub
          moduleCode="PRODUKSI"
          moduleName="DIVISI PRODUKSI"
          moduleDescription="Penjadwalan Production Planning (RM-PPIC-102), Penerbitan SPK (RM-PPIC-101), Output Produksi Good & NG (RM-PPIC-201), Jalur Rework/Repair, serta RM & Product Wastes (CAPA)."
          headerBgColor="bg-blue-700"
          items={hubItems}
          onBackToHome={() => appStore.setActiveModule('home')}
        />
      </div>
    );
  }

  const currentTab = (() => {
    if (activeSubFeature === 'spks' || activeSubFeature === 'work_orders') return 'spks';
    if (
      PRODUCTION_FEATURE_FLAGS.SHOW_PRODUCTION_OUTPUTS &&
      (activeSubFeature === 'outputs' || activeSubFeature === 'production_outputs')
    ) {
      return 'outputs';
    }
    if (activeSubFeature === 'reworks') return 'reworks';
    if (activeSubFeature === 'wastes') return 'wastes';
    return 'plans';
  })();

  return (
    <div className="space-y-4">
      <ModulePageHeader
        moduleCode="PRODUKSI"
        title="Modul Produksi"
        description="Production Planning, Penerbitan SPK, Output Produksi Good & NG, Rework/Repair & Wastes"
        badgeColor="bg-blue-50 text-blue-800 border-blue-300"
        options={pageOptions}
        activeOption={currentTab}
        onSelectOption={(optId) => appStore.setActiveSubFeature('production', optId)}
        onBackToMenu={() => appStore.setActiveSubFeature('production', null)}
        menuName="Produksi"
      />

      {renderKpiStrip()}

      {currentTab === 'plans' && <ProductionPlansTab />}
      {currentTab === 'spks' && <ProductionSpksTab />}
      {PRODUCTION_FEATURE_FLAGS.SHOW_PRODUCTION_OUTPUTS && currentTab === 'outputs' && <ProductionOutputsTab />}
      {currentTab === 'reworks' && <ReworkOrdersTab />}
      {currentTab === 'wastes' && <ProductionWastesTab />}
    </div>
  );
};

// Backward-compatible export alias
export const ProductionQcModule = ProductionModule;
