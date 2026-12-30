import React from 'react';
import {
  Calculator,
  ShieldCheck,
  Truck,
  Boxes,
  Users,
  FileSpreadsheet,
  ScanLine,
  History,
  UserPlus,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Building2,
  Home,
  ChevronDown,
  FileText,
  Award,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  Navigation,
  Calendar,
  Barcode,
  FlaskConical,
  BookOpen,
  Send,
  Trash2,
  FileCheck2,
  Mail,
  Clock,
  ClipboardCheck,
  Inbox,
  Factory,
} from 'lucide-react';
import { useAppStore, appStore } from '../../store/useAppStore';
import { useRBAC } from '../../hooks/useRBAC';
import { HRD_FEATURE_FLAGS } from '../../features/core1_hrd/hrdFeatureFlags';
import { PRODUCTION_FEATURE_FLAGS } from '../../features/core4_production_qc/productionFeatureFlags';

interface ModuleChildItem {
  id: string;
  label: string;
  icon: any;
  endpoint?: string;
  badge?: string;
  badgeColor?: string;
}

/**
 * 8 Divisi Sub-menu sesuai spesifikasi Backend API:
 * 1. Sales (SALES)
 * 2. Delivery (DELIVERY)
 * 3. Warehouse & PPIC (WAREHOUSE_PPIC)
 * 4. Produksi & QC (PRODUKSI_QC)
 * 5. Pembelian / Purchasing (PURCHASING)
 * 6. Finance (FINANCE)
 * 7. RND (RND)
 * 8. HRD (HRD)
 */
const MODULE_CHILDREN: Record<string, ModuleChildItem[]> = {
  sales: [
    { id: 'inbox', label: 'Kotak Surat (Inbox)', icon: Mail, endpoint: '/sales/inbox' },
    { id: 'customers', label: 'Master Customer', icon: Users, endpoint: '/sales/customers' },
    { id: 'quotations', label: 'Quotation & Approval', icon: FileSpreadsheet, endpoint: '/sales/quotations' },
    { id: 'customer_pos', label: 'PO Customer & IO', icon: FileCheck2, endpoint: '/sales/customer-pos' },
    { id: 'e_catalog', label: 'E-Katalog Digital', icon: BookOpen, endpoint: '/sales/e-catalog' },
    { id: 'market_analysis', label: 'Analisa Market', icon: Calculator, endpoint: '/sales/market-analysis' },
    { id: 'daily_activities', label: 'SDA, Sample & PDS', icon: Navigation, endpoint: '/sales/daily-activities' },
    { id: 'commissions', label: 'Komisi Sales (Auto-Sync)', icon: Award, endpoint: '/sales/commissions' },
    { id: 'entertainments', label: 'Entertain Sales', icon: FileText, endpoint: '/sales/entertainments' },
    { id: 'forecasts', label: 'Forecasting Customer', icon: Calendar, endpoint: '/sales/forecasts' },
    { id: 'complaints', label: 'E-Complaint & CA', icon: AlertCircle, endpoint: '/sales/complaints' },
  ],
  delivery: [
    { id: 'delivery_plans', label: 'Delivery Plan', icon: Calendar, endpoint: '/logistics/delivery-plans' },
    { id: 'delivery_orders', label: 'Delivery Order / Surat Jalan', icon: Truck, endpoint: '/logistics/delivery-orders' },
    { id: 'delivery_monitoring', label: 'Tracker / Rekap Pengiriman IO', icon: ClipboardCheck, endpoint: '/logistics/delivery-monitoring' },
  ],
  warehouse_ppic: [
    { id: 'items', label: '2.3 Item Setup (Database Produk)', icon: Boxes, endpoint: '/warehouse/items' },
    { id: 'product_stocks', label: '2.6 Product Stock, Harga & Barcode', icon: Barcode, endpoint: '/warehouse/product-stocks' },
    { id: 'non_inventory', label: '2.7 Non-Inventory Item List', icon: ClipboardCheck, endpoint: '/warehouse/non-inventory-items' },
    { id: 'purchase_requests', label: '3.7 Purchase Request (PR → PO)', icon: FileSpreadsheet, endpoint: '/warehouse/purchase-requests' },
    { id: 'receiving', label: '3.8 Receiving / BBM & IQC', icon: Truck, endpoint: '/warehouse/receiving' },
  ],
  production: [
    { id: 'plans', label: 'Production Plan (RM-PPIC-102)', icon: FileSpreadsheet, endpoint: '/production/plans' },
    { id: 'spks', label: 'Surat Perintah Kerja (SPK)', icon: FileCheck2, endpoint: '/production/spks' },
    ...(PRODUCTION_FEATURE_FLAGS.SHOW_PRODUCTION_OUTPUTS
      ? [{ id: 'outputs', label: 'Output Produksi (Good & NG)', icon: FileText, endpoint: '/production/outputs' }]
      : []),
    { id: 'reworks', label: 'Rework / Repair', icon: History, endpoint: '/production/reworks' },
    { id: 'wastes', label: 'RM & Product Wastes', icon: Trash2, endpoint: '/production/wastes' },
  ],
  qc: [
    { id: 'iqc', label: 'Incoming QC (IQCR)', icon: ShieldCheck, endpoint: '/qc/inspections?qc_type=IQC' },
    { id: 'pqc', label: 'In-Process QC (PQCR)', icon: CheckCircle2, endpoint: '/qc/inspections?qc_type=PQC' },
    { id: 'oqc', label: 'Outgoing QC & COA (OQCR)', icon: Award, endpoint: '/qc/inspections?qc_type=OQC' },
    { id: 'stocks', label: 'Stok & Status HOLD', icon: ShieldAlert, endpoint: '/qc/stocks', badge: 'HOLD', badgeColor: 'bg-rose-500 text-white' },
    { id: 'reworks', label: 'Re-Inspeksi Rework QC', icon: History, endpoint: '/qc/reworks' },
    { id: 'wastes', label: 'RM & Product Wastes', icon: Trash2, endpoint: '/production/wastes' },
  ],
  purchasing: [
    { id: 'purchase_orders', label: '3.1 Purchase Order (PO Supplier)', icon: Truck, endpoint: '/purchasing/purchase-orders' },
    { id: 'purchase_requests', label: '3.7 Approval PR (PPIC → PO)', icon: FileText, endpoint: '/warehouse/purchase-requests' },
    { id: 'exim_docs', label: '3.1 Dokumen EXIM & Bea Cukai', icon: ShieldCheck, endpoint: '/purchasing/exim-documents' },
    { id: 'suppliers', label: '2.2 Master Supplier (RM-PRC-202)', icon: Building2, endpoint: '/purchasing/suppliers' },
    { id: 'supplier_selections', label: '2.2 Seleksi Supplier (RM-PRC-206)', icon: ClipboardCheck, endpoint: '/purchasing/supplier-selections' },
  ],
  finance: [
    { id: 'approvals_inbox', label: 'Pusat Approval Finance', icon: Inbox, endpoint: '/finance/approvals-inbox' },
    { id: 'invoices', label: 'Sales Invoice (13 Rumus)', icon: Calculator, endpoint: '/finance/invoices' },
    { id: 'payments', label: 'Pelunasan & Rekonsiliasi AR', icon: FileSpreadsheet, endpoint: '/finance/payments' },
    { id: 'ap', label: 'Account Payable (AP / Hutang)', icon: Building2, endpoint: '/finance/supplier-invoices' },
    { id: 'customer_pos', label: 'PO Customer & Incoming Order', icon: FileCheck2, endpoint: '/finance/customer-pos' },
    { id: 'commissions', label: 'Komisi Sales', icon: Award, endpoint: '/finance/commissions' },
    { id: 'entertainments', label: 'Entertain Sales (RM-ACC-101)', icon: FileText, endpoint: '/finance/entertainments' },
    { id: 'visit_approvals', label: 'Approval Visit Luar Kota', icon: Navigation, endpoint: '/hrd/out-of-town-visits' },
    { id: 'complaints_rma', label: 'RMA & Credit/Debit Note', icon: AlertCircle, endpoint: '/finance/rma' },
  ],
  rnd: [
    { id: 'raw_materials', label: '2.4 Raw Material (1A–1G)', icon: Boxes, endpoint: '/rnd/raw-materials' },
    { id: 'finish_products', label: '2.5 Finish Product (2A–2D)', icon: FileCheck2, endpoint: '/rnd/finish-products' },
    { id: 'sample_procurements', label: '3.3 Pengadaan & RFQ Sampel', icon: Send, endpoint: '/rnd/sample-procurements' },
    { id: 'sample_monitorings', label: '3.4 Pemantauan & Uji Sampel', icon: FlaskConical, endpoint: '/rnd/sample-monitorings' },
    { id: 'product_developments', label: '4.2 Pengembangan Produk (RM-PD-101)', icon: ClipboardCheck, endpoint: '/rnd/product-developments' },
    { id: 'taxonomy', label: 'Master Taksonomi Produk', icon: BookOpen, endpoint: '/rnd/taxonomy' },
  ],
  hrd: [
    { id: 'user_management', label: 'User Management', icon: ShieldCheck, endpoint: '/user-management' },
    { id: 'employees', label: 'Database Karyawan', icon: Users, endpoint: '/hrd/employees' },
    { id: 'trainings', label: 'Training & Sertifikat', icon: Award, endpoint: '/hrd/trainings' },
    { id: 'cuti', label: 'Pengajuan Cuti', icon: Calendar, endpoint: '/hrd/leave-requests' },
    { id: 'overtime', label: 'Kerja Lembur Karyawan', icon: Clock, endpoint: '/hrd/overtime-requests' },
    { id: 'attendance', label: 'Rekap Absensi Bulanan', icon: ClipboardCheck, endpoint: '/hrd/attendance/monthly-recap' },
    ...(HRD_FEATURE_FLAGS.SHOW_SAKIT_IZIN
      ? [{ id: 'sakit_izin', label: 'Sakit / Izin Lainnya', icon: FileText, endpoint: '/hrd/leave-requests' }]
      : []),
    ...(HRD_FEATURE_FLAGS.SHOW_EXIT_PERMITS
      ? [{ id: 'exit_permits', label: 'Izin Meninggalkan Tempat Kerja', icon: Navigation, endpoint: '/hrd/exit-permits' }]
      : []),
    { id: 'vehicles', label: 'Kendaraan Kantor', icon: Truck, endpoint: '/hrd/vehicle-bookings' },
    { id: 'out_of_town_visits', label: 'Visit Luar Kota', icon: Send, endpoint: '/hrd/out-of-town-visits' },
  ],
  users: [
    { id: 'list', label: 'Daftar Akun Pegawai & RBAC', icon: Users },
    { id: 'new_user', label: 'Buat Akun Pegawai Baru', icon: UserPlus },
  ],
};

const CONTENT = {
  id: {
    navMenu: 'Menu Navigasi (8 Divisi)',
    modules: '8 Divisi Operasional',
    admin: 'Administrasi',
    adminSub: 'RBAC',
    manageUsers: 'Akun Pegawai & RBAC',
    manageUsersSub: 'Hak Akses Level 0-3',
    tools: 'Alat Lapangan',
    scanner: 'Scanner Barcode PWA',
    scannerSub: 'Pabrik & Gudang Manufaktur',
    audit: 'Audit Trail Kepatuhan',
    auditSub: 'Enkripsi Log SHA-256',
    signOut: 'Sign Out',
    moduleNames: {
      home: 'Menu Utama (Beranda)',
      homeSub: 'Launcher 8 Divisi',
      sales: 'Sales',
      salesSub: 'Quotation, IO, SDA, Customer',
      delivery: 'Delivery',
      deliverySub: 'Surat Jalan, E-Tracking, Armada',
      warehouse_ppic: 'Warehouse & PPIC',
      warehouse_ppicSub: 'Item, Stock/LOT, PR & Receiving',
      production: 'Produksi',
      productionSub: 'Planning, SPK, Output, Rework & Wastes',
      qc: 'Quality Control (QC)',
      qcSub: 'IQC, PQC, OQC/COA, HOLD & Re-Inspeksi',
      purchasing: 'Pembelian (Purchasing)',
      purchasingSub: 'PR, PO, Exim Docs, Supplier',
      finance: 'Finance',
      financeSub: 'Cost Control, Invoice 13 Rumus, AR',
      rnd: 'R&D',
      rndSub: 'Raw Material, Finish Product, Sampel',
      hrd: 'HRD',
      hrdSub: 'Data Karyawan, Cuti/Izin, Presensi',
    },
  },
  en: {
    navMenu: 'Navigation Menu (8 Divisions)',
    modules: '8 Operational Divisions',
    admin: 'Administration',
    adminSub: 'RBAC',
    manageUsers: 'Employee Accounts & RBAC',
    manageUsersSub: 'Access Rights Level 0-3',
    tools: 'Field Tools',
    scanner: 'PWA Barcode Scanner',
    scannerSub: 'Manufacturing Factory & Warehouse',
    audit: 'Compliance Audit Trail',
    auditSub: 'SHA-256 Log Encryption',
    signOut: 'Sign Out',
    moduleNames: {
      home: 'Main Menu (Home)',
      homeSub: '8 Divisions Launcher',
      sales: 'Sales',
      salesSub: 'Quotation, IO, SDA, Customer',
      delivery: 'Delivery',
      deliverySub: 'Delivery Order, Tracking, Fleet',
      warehouse_ppic: 'Warehouse & PPIC',
      warehouse_ppicSub: 'LOG, Waste, SPK, Master Items',
      production: 'Production',
      productionSub: 'Planning, SPK, Output, Rework & Wastes',
      qc: 'Quality Control (QC)',
      qcSub: 'IQC, PQC, OQC/COA, HOLD & Re-Inspect',
      purchasing: 'Purchasing',
      purchasingSub: 'PR, PO, Exim Docs, Suppliers',
      finance: 'Finance',
      financeSub: 'Cost Control, 13 Invoicing, AR',
      rnd: 'RND',
      rndSub: 'Trial Formula, BOM, Catalog, Samples',
      hrd: 'HRD',
      hrdSub: 'Employees, Leaves, Attendance',
    },
  },
};

export const Sidebar: React.FC = () => {
  const activeModule = useAppStore((state) => state.activeModule);
  const activeSubFeature = useAppStore((state) => state.activeSubFeature);
  const qcRecords = useAppStore((state) => state.qcRecords);
  const quotations = useAppStore((state) => state.quotations);
  const isSidebarCollapsed = useAppStore((state) => state.isSidebarCollapsed);
  const isMobileSidebarOpen = useAppStore((state) => state.isMobileSidebarOpen);
  const language = useAppStore((state) => state.language);
  const t = CONTENT[language] || CONTENT.id;
  const { canAccessModule, canAccessAdminUsers, canAccessTool, isSuperAdmin, isExecutive, userDivision } = useRBAC();

  // Semua dropdown divisi tertutup secara default saat aplikasi pertama dibuka
  const [expandedModules, setExpandedModules] = React.useState<Record<string, boolean>>({});

  const toggleExpand = (modId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedModules((prev) => ({
      ...prev,
      [modId]: !prev[modId],
    }));
  };

  const handleSelectChild = (moduleId: any, childId: string) => {
    appStore.navigateToFeature(moduleId, childId);
    if (isMobileSidebarOpen) {
      appStore.setMobileSidebarOpen(false);
    }
  };

  const activeQcHoldCount = qcRecords.filter((r) => r.status === 'HOLD').length;
  const pendingCostControlCount = quotations.filter((q) => q.status === 'PENDING_COST_CONTROL').length;

  // 8 Divisi Utama
  const modules = [
    {
      id: 'home',
      code: 'HOME',
      label: t.moduleNames.home,
      sublabel: t.moduleNames.homeSub,
      icon: Home,
      shortcut: 'Alt+0',
      color: 'text-blue-600',
    },
    {
      id: 'sales',
      code: 'SALES',
      label: t.moduleNames.sales,
      sublabel: t.moduleNames.salesSub,
      icon: FileSpreadsheet,
      shortcut: 'Alt+1',
      badge: pendingCostControlCount > 0 ? `${pendingCostControlCount} Gated` : undefined,
      badgeColor: 'bg-amber-500 text-white',
      color: 'text-amber-600',
    },
    {
      id: 'delivery',
      code: 'DELIVERY',
      label: t.moduleNames.delivery,
      sublabel: t.moduleNames.deliverySub,
      icon: Truck,
      shortcut: 'Alt+2',
      color: 'text-cyan-600',
    },
    {
      id: 'warehouse_ppic',
      code: 'WAREHOUSE_PPIC',
      label: t.moduleNames.warehouse_ppic,
      sublabel: t.moduleNames.warehouse_ppicSub,
      icon: Boxes,
      shortcut: 'Alt+3',
      color: 'text-sky-600',
    },
    {
      id: 'production',
      code: 'PRODUKSI',
      label: t.moduleNames.production,
      sublabel: t.moduleNames.productionSub,
      icon: Factory,
      shortcut: 'Alt+4',
      color: 'text-blue-600',
    },
    {
      id: 'qc',
      code: 'QC',
      label: t.moduleNames.qc,
      sublabel: t.moduleNames.qcSub,
      icon: ShieldCheck,
      shortcut: 'Alt+5',
      badge: activeQcHoldCount > 0 ? `${activeQcHoldCount} HOLD` : undefined,
      badgeColor: 'bg-rose-500 text-white animate-pulse',
      color: 'text-teal-600',
    },
    {
      id: 'purchasing',
      code: 'PURCHASING',
      label: t.moduleNames.purchasing,
      sublabel: t.moduleNames.purchasingSub,
      icon: Truck,
      shortcut: 'Alt+5',
      color: 'text-indigo-600',
    },
    {
      id: 'finance',
      code: 'FINANCE',
      label: t.moduleNames.finance,
      sublabel: t.moduleNames.financeSub,
      icon: Calculator,
      shortcut: 'Alt+6',
      color: 'text-emerald-600',
    },
    {
      id: 'rnd',
      code: 'RND',
      label: t.moduleNames.rnd,
      sublabel: t.moduleNames.rndSub,
      icon: FlaskConical,
      shortcut: 'Alt+7',
      color: 'text-teal-600',
    },
    {
      id: 'hrd',
      code: 'HRD',
      label: t.moduleNames.hrd,
      sublabel: t.moduleNames.hrdSub,
      icon: Users,
      shortcut: 'Alt+8',
      color: 'text-purple-600',
    },
  ].filter((m) => canAccessModule(m.id));

  const hasAnySidebarItems = modules.length > 0 || canAccessAdminUsers() || canAccessTool('barcode') || canAccessTool('audit');

  const handleSelectModule = (id: any) => {
    appStore.setActiveModule(id);
    if (isMobileSidebarOpen) {
      appStore.setMobileSidebarOpen(false);
    }
  };

  return (
    <>
      {/* Mobile Drawer Backdrop Overlay */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40 lg:hidden animate-in fade-in duration-150"
          onClick={() => appStore.setMobileSidebarOpen(false)}
        />
      )}

      {/* 1. DESKTOP SIDEBAR */}
      <aside
        className={`compact-chrome hidden lg:flex flex-col justify-between shrink-0 h-full border-r border-slate-200 bg-white transition-all duration-200 ease-in-out select-none z-20 shadow-xs ${isSidebarCollapsed ? 'w-[68px]' : 'w-64'
          }`}
      >
        {/* Top Header & Collapse/Expand Toggle */}
        <div className="shrink-0 px-3 py-2.5 border-b border-slate-100 flex items-center justify-between">
          {!isSidebarCollapsed ? (
            <>
              {hasAnySidebarItems && (
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider pl-2">
                  {t.navMenu}
                </span>
              )}
              <button
                id="sidebar-collapse-btn"
                onClick={() => appStore.toggleSidebar()}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Kecilkan Menu / Lebarkan Tampilan"
                aria-label="Kecilkan Menu"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </>
          ) : (
            <div className="w-full flex justify-center">
              <button
                id="sidebar-expand-btn"
                onClick={() => appStore.toggleSidebar()}
                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                title="Lebarkan Menu Navigasi"
                aria-label="Lebarkan Menu"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Navigation Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden py-2 px-2 space-y-3">
          {modules.length > 0 && (
            <div>
              {!isSidebarCollapsed && (
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 mb-1.5 flex items-center justify-between">
                  <span>{t.modules}</span>
                  <span className="text-[11px] px-1.5 py-0.2 rounded-md bg-blue-50 text-blue-700 font-extrabold border border-blue-200">
                    8 DIVISI
                  </span>
                </div>
              )}
              <nav className="space-y-1">
                {modules.map((m) => {
                  const Icon = m.icon;
                  const isActive = activeModule === m.id;
                  const children = MODULE_CHILDREN[m.id];
                  const isExpanded = !isSidebarCollapsed && Boolean(expandedModules[m.id]);

                  return (
                    <div key={m.id} className="space-y-1">
                      <button
                        id={`nav-module-${m.id}`}
                        onClick={() => handleSelectModule(m.id)}
                        title={`${m.label} (${m.shortcut})`}
                        className={`text-left rounded-xl flex items-center transition-all cursor-pointer relative group ${isSidebarCollapsed
                          ? 'w-10 h-10 mx-auto justify-center p-0'
                          : 'w-full px-2.5 py-2 justify-between'
                          } ${isActive
                            ? isSidebarCollapsed
                              ? ''
                              : 'bg-blue-600 text-white font-bold shadow-md shadow-blue-600/20'
                            : 'text-slate-700 hover:bg-slate-100 font-medium'
                          }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${isActive
                              ? isSidebarCollapsed
                                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                                : 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600 group-hover:text-blue-600'
                              }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          {!isSidebarCollapsed && (
                            <div className="min-w-0">
                              <div className="text-xs flex items-center gap-1.5 leading-tight min-w-0">
                                <span className="truncate">{m.label}</span>
                                {m.badge && (
                                  <span
                                    className={`text-xs px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0 ${m.badgeColor}`}
                                  >
                                    {m.badge}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-xs truncate leading-tight mt-0.5 ${isActive ? 'text-white/80' : 'text-slate-400'
                                  }`}
                              >
                                {m.sublabel}
                              </div>
                            </div>
                          )}
                        </div>

                        {!isSidebarCollapsed && children && children.length > 0 && (
                          <div
                            onClick={(e) => toggleExpand(m.id, e)}
                            className="p-1 hover:bg-black/10 rounded-md transition-colors"
                            title="Tampilkan / Sembunyikan Sub-Fitur"
                          >
                            {isExpanded ? (
                              <ChevronDown className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                            ) : (
                              <ChevronRight className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                            )}
                          </div>
                        )}

                        {isSidebarCollapsed && m.badge && (
                          <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white animate-pulse" />
                        )}
                      </button>

                      {/* Sub-features under division */}
                      {!isSidebarCollapsed && isExpanded && children && children.length > 0 && (
                        <div className="ml-5 pl-2.5 border-l-2 border-slate-200 space-y-0.5 my-1">
                          {children
                            .filter((child) => {
                              if (m.id === 'hrd' && child.id === 'user_management') {
                                return isSuperAdmin || isExecutive || userDivision === 'HRD';
                              }
                              return true;
                            })
                            .map((child) => {
                              const isChildActive = activeModule === m.id && activeSubFeature?.[m.id] === child.id;
                              const ChildIcon = child.icon;
                              const childLabel =
                                m.id === 'hrd' &&
                                  child.id === 'employees' &&
                                  !(isSuperAdmin || isExecutive || userDivision === 'HRD')
                                  ? 'Profil & Sisa Cuti Saya'
                                  : child.label;
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => handleSelectChild(m.id, child.id)}
                                  className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between text-xs transition-all cursor-pointer ${isChildActive
                                    ? 'bg-blue-100 text-blue-900 font-extrabold shadow-2xs'
                                    : 'text-slate-600 hover:text-blue-700 hover:bg-slate-100 font-medium'
                                    }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <ChildIcon
                                      className={`w-3.5 h-3.5 shrink-0 ${isChildActive ? 'text-blue-700' : 'text-slate-400'
                                        }`}
                                    />
                                    <span className="truncate">{childLabel}</span>
                                  </div>
                                  {child.badge && (
                                    <span
                                      className={`text-xs px-1 py-0.2 rounded-full font-bold uppercase shrink-0 ${child.badgeColor || 'bg-slate-200 text-slate-700'
                                        }`}
                                    >
                                      {child.badge}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>
            </div>
          )}
        </div>
      </aside>

      {/* 2. MOBILE DRAWER SIDEBAR */}
      {isMobileSidebarOpen && (
        <aside className="compact-chrome fixed inset-y-0 left-0 z-50 w-72 bg-white shadow-2xl flex flex-col justify-between py-4 border-r border-slate-200 lg:hidden animate-in slide-in-from-left duration-200">
          <div className="px-4 pb-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center font-bold shadow-xs">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900 leading-tight">ST. Morita Industries</div>
                <div className="text-xs text-slate-500">8 Divisi ERP Portal</div>
              </div>
            </div>
            <button
              onClick={() => appStore.setMobileSidebarOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
            {modules.length > 0 && (
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 mb-2 flex items-center justify-between">
                  <span>8 Divisi Operasional</span>
                </div>
                <nav className="space-y-1.5">
                  {modules.map((m) => {
                    const Icon = m.icon;
                    const isActive = activeModule === m.id;
                    const children = MODULE_CHILDREN[m.id];
                    const isExpanded = Boolean(expandedModules[m.id]);

                    return (
                      <div key={m.id} className="space-y-1">
                        <button
                          onClick={() => handleSelectModule(m.id)}
                          className={`w-full text-left p-2.5 rounded-xl flex items-center justify-between transition-colors text-xs ${isActive ? 'bg-blue-600 text-white font-bold shadow-sm' : 'text-slate-700 hover:bg-slate-100 font-medium'
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                                }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-bold">{m.label}</div>
                              <div className={`text-xs truncate ${isActive ? 'text-white/80' : 'text-slate-400'}`}>
                                {m.sublabel}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {m.badge && (
                              <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold uppercase ${m.badgeColor}`}>
                                {m.badge}
                              </span>
                            )}
                            {children && children.length > 0 && (
                              <div onClick={(e) => toggleExpand(m.id, e)} className="p-1">
                                {isExpanded ? (
                                  <ChevronDown className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                                ) : (
                                  <ChevronRight className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                                )}
                              </div>
                            )}
                          </div>
                        </button>

                        {/* Mobile Children */}
                        {isExpanded && children && children.length > 0 && (
                          <div className="ml-5 pl-2.5 border-l-2 border-slate-200 space-y-0.5 my-1">
                            {children.map((child) => {
                              const isChildActive = activeModule === m.id && activeSubFeature?.[m.id] === child.id;
                              const ChildIcon = child.icon;
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => handleSelectChild(m.id, child.id)}
                                  className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between text-xs transition-colors ${isChildActive ? 'bg-blue-100 text-blue-900 font-extrabold' : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <ChildIcon className={`w-3.5 h-3.5 shrink-0 ${isChildActive ? 'text-blue-700' : 'text-slate-400'}`} />
                                    <span className="truncate">{child.label}</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </nav>
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
};
