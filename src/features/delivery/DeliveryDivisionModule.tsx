import React, { useState } from 'react';
import {
  Calendar,
  Truck,
  PackageCheck,
  Clock,
  ClipboardCheck,
  Boxes,
  CheckCircle2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore, appStore } from '../../store/useAppStore';
import { getLogisticsDashboardSummaryApi } from '../../services/logisticsService';
import type { DeliveryPlan } from '../../types/logisticsRmStock';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { DeliveryPlansTab } from './DeliveryPlansTab';
import { DeliveryOrdersTab } from './DeliveryOrdersTab';
import { DeliveryMonitoringTab } from './DeliveryMonitoringTab';

export const DeliveryDivisionModule: React.FC = () => {
  const activeSubFeature = useAppStore((state) => state.activeSubFeature?.delivery);
  const [prefillPlanForDo, setPrefillPlanForDo] = useState<DeliveryPlan | null>(null);

  const { data: summary } = useQuery({
    queryKey: ['logisticsDashboardSummary'],
    queryFn: getLogisticsDashboardSummaryApi,
  });

  if (!activeSubFeature) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'delivery_plans',
        label: 'Pengelolaan Delivery Plan',
        subtitle: `Format Excel 11 kolom (Tgl, Customer, IO, Barang, Qty, Area, Mobil, Driver, Status Produksi, Box & Jumbo) + cetak jadwal (${summary?.deliveryPlansActive ?? 0} Aktif / ${summary?.deliveryPlansTotal ?? 0} Total)`,
        icon: Calendar,
        iconColor: 'text-cyan-600',
        badge: `${summary?.deliveryPlansActive ?? 0} Aktif`,
        badgeColor: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        onClick: () => appStore.setActiveSubFeature('delivery', 'delivery_plans'),
      },
      {
        id: 'delivery_orders',
        label: 'Delivery Order / Surat Jalan (DO)',
        subtitle: `Terbitkan DO anti-HOLD, potong stok FG otomatis, Renc Kirim vs Delivery, Box/Jumbo, Dok. BC, COA & POD (${summary?.doPreparing ?? 0} Muat · ${summary?.doOnTheWay ?? 0} Jalan · ${summary?.doDelivered ?? 0} Terkirim)`,
        icon: Truck,
        iconColor: 'text-blue-600',
        badge: `${summary?.doOnTheWay ?? 0} Di Jalan`,
        badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
        onClick: () => appStore.setActiveSubFeature('delivery', 'delivery_orders'),
      },
      {
        id: 'delivery_monitoring',
        label: 'Monitoring Pengiriman IO (Ontime / Overdue)',
        subtitle: `Laporan resmi 11 kolom PT. St. Morita Industries — pantau ketepatan pengiriman Ontime vs Overdue per Cabang & Sales Person (${(summary?.ontimeRatePct ?? 0).toFixed(1)}% Ontime)`,
        icon: ClipboardCheck,
        iconColor: 'text-emerald-600',
        badge:
          (summary?.doOverdueCount ?? 0) > 0
            ? `${summary?.doOverdueCount} Overdue`
            : `${(summary?.ontimeRatePct ?? 0).toFixed(0)}% Ontime`,
        badgeColor:
          (summary?.doOverdueCount ?? 0) > 0
            ? 'bg-rose-600 text-white font-bold'
            : 'bg-emerald-100 text-emerald-800 border-emerald-200',
        onClick: () => appStore.setActiveSubFeature('delivery', 'delivery_monitoring'),
      },
    ];

    return (
      <ModuleFeatureHub
        moduleCode="DELIVERY"
        moduleName="DEPARTMENT DELIVERY / LOGISTIK"
        moduleDescription="Pengelolaan Delivery Plan (Format Excel 11 Kolom), Penerbitan Delivery Order / Surat Jalan (DO) anti-HOLD, serta Monitoring Pengiriman Incoming Order (Ontime / Overdue)."
        headerBgColor="bg-cyan-700"
        items={hubItems}
        onBackToHome={() => appStore.setActiveModule('home')}
      />
    );
  }

  const currentTab =
    activeSubFeature === 'delivery_plans'
      ? 'delivery_plans'
      : activeSubFeature === 'delivery_monitoring'
        ? 'delivery_monitoring'
        : 'delivery_orders';

  const overdueCount = summary?.doOverdueCount ?? 0;

  return (
    <div className="space-y-4">
      {/* KPI SUMMARY STRIP — 5 Kartu Inti Delivery / Logistik */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_plans')}
          className={`text-left p-3.5 rounded-2xl bg-white border transition-all shadow-xs cursor-pointer ${
            currentTab === 'delivery_plans'
              ? 'border-cyan-400 ring-2 ring-cyan-100'
              : 'border-slate-200 hover:border-cyan-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
            <span>Delivery Plan Aktif</span>
            <Calendar className="w-4 h-4 text-cyan-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">
              {summary?.deliveryPlansActive ?? 0}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              / {summary?.deliveryPlansTotal ?? 0} Total
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_plans')}
          className="text-left p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
            <span>Muatan Plan Aktif</span>
            <Boxes className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-black text-indigo-700">
              {(summary?.totalPlannedBox ?? 0).toFixed(2)}
            </span>
            <span className="text-[11px] font-bold text-slate-500">Box</span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {(summary?.totalPlannedJumbo ?? 0).toFixed(1)} Jumbo
          </div>
        </button>

        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_orders')}
          className="text-left p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-amber-300 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
            <span>DO Dalam Proses</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-amber-700">
              {(summary?.doPreparing ?? 0) + (summary?.doOnTheWay ?? 0)}
            </span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
            {summary?.doPreparing ?? 0} Muat &middot; {summary?.doOnTheWay ?? 0} Di Jalan
          </div>
        </button>

        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_orders')}
          className="text-left p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
            <span>DO Terkirim (POD)</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-emerald-700">
              {summary?.doDelivered ?? 0}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              / {summary?.doTotal ?? 0} Total
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_monitoring')}
          className={`text-left p-3.5 rounded-2xl border transition-all shadow-xs cursor-pointer ${
            overdueCount > 0
              ? 'bg-rose-50/60 border-rose-200 hover:border-rose-400'
              : 'bg-white border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
            <span>Performa Ontime</span>
            <CheckCircle2
              className={`w-4 h-4 ${overdueCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}
            />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900">
            {(summary?.ontimeRatePct ?? 0).toFixed(1)}%
          </div>
          <div className="text-[11px] font-semibold mt-0.5 flex items-center gap-1.5">
            <span className="text-emerald-700">{summary?.doOntimeCount ?? 0} Ontime</span>
            <span>&middot;</span>
            <span className={overdueCount > 0 ? 'text-rose-700 font-bold' : 'text-slate-500'}>
              {overdueCount} Overdue
            </span>
          </div>
        </button>
      </div>

      {/* 3-TAB SWITCHER */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 inline-flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_plans')}
          className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors ${
            currentTab === 'delivery_plans'
              ? 'bg-cyan-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Delivery Plan</span>
        </button>
        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_orders')}
          className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors ${
            currentTab === 'delivery_orders'
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Delivery Order / Surat Jalan</span>
        </button>
        <button
          type="button"
          onClick={() => appStore.setActiveSubFeature('delivery', 'delivery_monitoring')}
          className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors ${
            currentTab === 'delivery_monitoring'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>Monitoring Pengiriman IO</span>
        </button>
      </div>

      {currentTab === 'delivery_plans' && (
        <DeliveryPlansTab
          onConvertToDo={(plan) => {
            setPrefillPlanForDo(plan);
            appStore.setActiveSubFeature('delivery', 'delivery_orders');
          }}
        />
      )}
      {currentTab === 'delivery_orders' && (
        <DeliveryOrdersTab
          prefillPlan={prefillPlanForDo}
          onClearPrefill={() => setPrefillPlanForDo(null)}
        />
      )}
      {currentTab === 'delivery_monitoring' && <DeliveryMonitoringTab />}
    </div>
  );
};
