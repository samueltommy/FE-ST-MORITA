import React from 'react';
import {
  Microscope,
  Activity,
  Award,
  ShieldAlert,
  RotateCcw,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { getQcDashboardSummaryApi } from '../../services/productionService';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { QcInspectionsTab } from './QcInspectionsTab';
import { StockHoldControlTab } from './StockHoldControlTab';
import { ReworkOrdersTab } from './ReworkOrdersTab';
import { ProductionWastesTab } from './ProductionWastesTab';

export const QcModule: React.FC = () => {
  const activeSubFeature = useAppStore((state) => state.activeSubFeature?.qc);

  const { data: summary } = useQuery({
    queryKey: ['qcDashboardSummary'],
    queryFn: getQcDashboardSummaryApi,
  });

  const pageOptions: PageOptionItem[] = [
    {
      id: 'iqc',
      label: 'Incoming QC',
      subtitle: 'RM-QC-101 IQCR',
      icon: Microscope,
    },
    {
      id: 'pqc',
      label: 'In-Process QC',
      subtitle: 'RM-QC-102 PQCR',
      icon: Activity,
    },
    {
      id: 'oqc',
      label: 'Outgoing QC & COA',
      subtitle: 'RM-QC-103 OQCR',
      icon: Award,
    },
    {
      id: 'stocks',
      label: 'Stok & Status HOLD',
      subtitle: 'Kontrol & Release HOLD',
      icon: ShieldAlert,
    },
    {
      id: 'reworks',
      label: 'Re-Inspeksi Rework',
      subtitle: 'Verifikasi Hasil Repair',
      icon: RotateCcw,
    },
    {
      id: 'wastes',
      label: 'RM & Product Wastes',
      subtitle: 'Limbah & CAPA',
      icon: Trash2,
    },
  ];

  const hasHoldBatches = (summary?.stockHoldBatches ?? 0) > 0;
  const kpiCards = [
    {
      label: 'Pass Rate QC',
      value: `${(summary?.qcPassRatePct ?? 0).toFixed(1)}%`,
      sub: `${summary?.qcIqcCount ?? 0} IQC • ${summary?.qcPqcCount ?? 0} PQC • ${summary?.qcOqcCount ?? 0} OQC`,
      tone: 'border-teal-200 bg-teal-50/40',
      icon: CheckCircle2,
      iconBg: 'bg-teal-100 text-teal-700',
    },
    {
      label: 'Status Stok HOLD',
      value: `${summary?.stockHoldBatches ?? 0} Batch HOLD`,
      sub: `${summary?.stockAvailableBatches ?? 0} Batch AVAILABLE`,
      tone: hasHoldBatches ? 'border-rose-300 bg-rose-50/60' : 'border-emerald-200 bg-emerald-50/40',
      icon: ShieldAlert,
      iconBg: hasHoldBatches ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-700',
    },
    {
      label: 'Antrean Rework QC',
      value: `${summary?.reworkOpen ?? 0} Menunggu`,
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
        id: 'iqc',
        label: 'Incoming QC (IQCR — Material Masuk)',
        subtitle: 'Pengujian bahan baku masuk terhadap standar TDS (RM-QC-101), auto-release HOLD → AVAILABLE & Cetak Laporan',
        icon: Microscope,
        iconColor: 'text-cyan-600',
        badge: `${summary?.qcIqcCount ?? 0} IQC`,
        badgeColor: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        onClick: () => appStore.setActiveSubFeature('qc', 'iqc'),
      },
      {
        id: 'pqc',
        label: 'In-Process QC (PQCR — Lini Produksi)',
        subtitle: 'Inspeksi mutu berjalan per SPK, ukuran, lot & mesin (RM-QC-102), auto-routing ke Rework/Repair & Cetak Laporan',
        icon: Activity,
        iconColor: 'text-indigo-600',
        badge: `${summary?.qcPqcCount ?? 0} PQC`,
        badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        onClick: () => appStore.setActiveSubFeature('qc', 'pqc'),
      },
      {
        id: 'oqc',
        label: 'Outgoing QC (OQCR) & Certificate of Analysis (COA)',
        subtitle: `Inspeksi produk akhir sebelum DO (RM-QC-103), auto-generate nomor COA, release FG AVAILABLE & Cetak COA`,
        icon: Award,
        iconColor: 'text-teal-600',
        badge: `${summary?.qcOqcCount ?? 0} OQC`,
        badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
        onClick: () => appStore.setActiveSubFeature('qc', 'oqc'),
      },
      {
        id: 'stocks',
        label: 'Pengendalian Stok & Status HOLD QC',
        subtitle: `Kontrol status batch gudang (${summary?.stockAvailableBatches ?? 0} AVAILABLE · ${summary?.stockHoldBatches ?? 0} HOLD) & otorisasi Release HOLD`,
        icon: ShieldAlert,
        iconColor: 'text-amber-600',
        badge: `${summary?.stockHoldBatches ?? 0} HOLD`,
        badgeColor: hasHoldBatches ? 'bg-rose-500 text-white font-bold' : 'bg-emerald-100 text-emerald-800',
        onClick: () => appStore.setActiveSubFeature('qc', 'stocks'),
      },
      {
        id: 'reworks',
        label: 'Re-Inspeksi Hasil Rework QC',
        subtitle: `Verifikasi hasil pengerjaan ulang (${summary?.reworkOpen ?? 0} Menunggu · ${summary?.reworkPassed ?? 0} Lolos · ${summary?.reworkScrapped ?? 0} Scrap)`,
        icon: RotateCcw,
        iconColor: 'text-orange-600',
        badge: `${summary?.reworkOpen ?? 0} Menunggu`,
        badgeColor: 'bg-orange-100 text-orange-800 border-orange-200',
        onClick: () => appStore.setActiveSubFeature('qc', 'reworks'),
      },
      {
        id: 'wastes',
        label: 'RM Wastes & Product Wastes (CAPA)',
        subtitle: `Pencatatan limbah RM (${summary?.rmWasteQty ?? 0}) & produk jadi (${summary?.productWasteQty ?? 0} · ${summary?.productWasteCriticalCount ?? 0} Critical) + CAPA`,
        icon: Trash2,
        iconColor: 'text-rose-600',
        badge: `${summary?.productWasteCriticalCount ?? 0} Critical`,
        badgeColor: (summary?.productWasteCriticalCount ?? 0) > 0 ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700',
        onClick: () => appStore.setActiveSubFeature('qc', 'wastes'),
      },
    ];

    return (
      <div className="space-y-4">
        {renderKpiStrip()}
        <ModuleFeatureHub
          moduleCode="QUALITY CONTROL"
          moduleName="DIVISI QUALITY CONTROL (QC)"
          moduleDescription="Incoming QC (RM-QC-101), In-Process QC (RM-QC-102), Outgoing QC & COA (RM-QC-103), Kontrol Stok & Release HOLD, Re-Inspeksi Rework, serta RM & Product Wastes (CAPA)."
          headerBgColor="bg-teal-700"
          items={hubItems}
          onBackToHome={() => appStore.setActiveModule('home')}
        />
      </div>
    );
  }

  const currentTab = (() => {
    if (activeSubFeature === 'pqc' || activeSubFeature === 'qc_records') return 'pqc';
    if (activeSubFeature === 'oqc') return 'oqc';
    if (activeSubFeature === 'stocks' || activeSubFeature === 'hold_release') return 'stocks';
    if (activeSubFeature === 'reworks') return 'reworks';
    if (activeSubFeature === 'wastes') return 'wastes';
    return 'iqc';
  })();

  return (
    <div className="space-y-4">
      <ModulePageHeader
        moduleCode="QC"
        title="Modul Quality Control (QC)"
        description="IQC, PQC, OQC / COA, Pengendalian Status HOLD, Re-Inspeksi Rework & Wastes (CAPA)"
        badgeColor="bg-teal-50 text-teal-800 border-teal-300"
        options={pageOptions}
        activeOption={currentTab}
        onSelectOption={(optId) => appStore.setActiveSubFeature('qc', optId)}
        onBackToMenu={() => appStore.setActiveSubFeature('qc', null)}
        menuName="Quality Control"
      />

      {renderKpiStrip()}

      {currentTab === 'iqc' && <QcInspectionsTab qcType="IQC" />}
      {currentTab === 'pqc' && <QcInspectionsTab qcType="PQC" />}
      {currentTab === 'oqc' && <QcInspectionsTab qcType="OQC" />}
      {currentTab === 'stocks' && <StockHoldControlTab />}
      {currentTab === 'reworks' && <ReworkOrdersTab />}
      {currentTab === 'wastes' && <ProductionWastesTab />}
    </div>
  );
};
