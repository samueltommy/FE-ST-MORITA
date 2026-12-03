import React, { useState } from 'react';
import {
  Building2,
  Shield,
  Search,
  CheckCircle2,
  ChevronDown,
  UserPlus,
  LogOut,
  PlusCircle,
  Menu,
  User,
  KeyRound,
  UserCog,
  Calendar,
  FlaskConical,
  FileText,
  Building,
} from 'lucide-react';
import { useAppStore, appStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { ROLE_DEFINITIONS, getTierBadge, canManageUsers } from '../../utils/rbac';
import { UserRole } from '../../types';
import { UniversalDataEntryModal } from '../forms/UniversalDataEntryModal';
import { SelfProfileModal } from '../forms/SelfProfileModal';
import { useRBAC } from '../../hooks/useRBAC';

const CONTENT = {
  id: {
    searchPh: 'Cari DO, Batch QC, Faktur, Dokumen EXIM...',
    newDataBtn: 'Input Data Baru',
    newDataBtnMobile: 'Input',
    manageAccounts: 'Kelola Akun',
    manageAccountsFull: 'Manajemen Pegawai',
    userAccount: 'Akun Pengguna',
    genEmployee: 'General Employee',
    language: 'Bahasa / Language',
    logoutBtn: 'Keluar & Kembali ke Login',
  },
  en: {
    searchPh: 'Search DO, QC Batch, Invoice, EXIM Docs...',
    newDataBtn: 'New Data Entry',
    newDataBtnMobile: 'New',
    manageAccounts: 'Manage Accounts',
    manageAccountsFull: 'Employee Management',
    userAccount: 'User Account',
    genEmployee: 'General Employee',
    language: 'Bahasa / Language',
    logoutBtn: 'Sign Out & Return to Login',
  }
};

export const Navbar: React.FC = () => {
  const authUser = useAuthStore((state) => state.user);
  const authLogout = useAuthStore((state) => state.logout);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [dataEntryModalOpen, setDataEntryModalOpen] = useState(false);
  const [selfProfileModal, setSelfProfileModal] = useState<{ open: boolean; tab: 'profile' | 'password' }>({
    open: false,
    tab: 'profile',
  });
  const language = useAppStore((state) => state.language);
  const t = CONTENT[language];
  const { isExternal, canAccessModule } = useRBAC();

  const hasAnyDataEntryAccess =
    canAccessModule('sales') ||
    canAccessModule('delivery') ||
    canAccessModule('warehouse_ppic') ||
    canAccessModule('produksi_qc') ||
    canAccessModule('purchasing') ||
    canAccessModule('finance') ||
    canAccessModule('rnd') ||
    canAccessModule('hrd');

  // Use authUser (real backend)
  const displayName = authUser?.name;
  const displayRole = authUser?.role;
  const displayTier = authUser?.tier;
  const displayAvatar = authUser?.avatar;
  const displayDepartment = authUser?.department;

  const tierMeta = getTierBadge(displayTier ?? 3);
  const isUserAdmin = canManageUsers(authUser as any);

  return (
    <header className="compact-chrome sticky top-0 z-30 w-full border-b bg-white/95 backdrop-blur-md border-slate-200 shadow-xs shrink-0">
      <div className="flex items-center gap-4 px-4 sm:px-6 h-16 w-full">
        {/* Left Section: Mobile Menu Toggle + Clean Company Brand (Clickable to Home) */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={() => appStore.toggleMobileSidebar()}
            className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            title="Buka Menu Navigasi"
            aria-label="Buka Menu Navigasi"
          >
            <Menu className="w-5 h-5" />
          </button>
          
          <button
            onClick={() => appStore.setActiveModule('home')}
            className="flex items-center gap-2.5 text-left group cursor-pointer hover:opacity-90 transition-opacity"
            title="Kembali ke Menu Utama (Beranda)"
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-sm bg-blue-700 shadow-blue-700/20 shrink-0 group-hover:scale-105 transition-transform">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight tracking-tight">
                ST. Morita Industries
              </div>
              <div className="text-xs font-semibold text-blue-600 hidden sm:block">
                Menu Utama &bull; ERP Manufaktur
              </div>
            </div>
          </button>
        </div>


        {/* Middle Section: Clean, Spacious Search Bar */}
        <div className="hidden lg:flex items-center flex-1 max-w-xl mx-auto">
          <button
            id="open-command-palette-btn"
            onClick={() => appStore.setCommandPaletteOpen(true)}
            className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-xl bg-slate-100/90 border border-slate-200 text-slate-600 text-xs sm:text-sm hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer font-medium"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate">{t.searchPh}</span>
            </span>
            <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white border border-slate-200 rounded text-slate-500 shadow-xs shrink-0">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right Section: Input Data Baru, Kelola Akun, Profile */}
        <div className="flex items-center gap-3 ml-auto shrink-0">

          {/* Universal Data Entry Button */}
          {!isExternal && hasAnyDataEntryAccess && (
            <button
              id="navbar-universal-data-entry-btn"
              onClick={() => setDataEntryModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs sm:text-sm font-bold shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
              title="Buka Formulir Input Data Transaksi untuk Semua Modul"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="hidden sm:inline">{t.newDataBtn}</span>
              <span className="sm:hidden">{t.newDataBtnMobile}</span>
            </button>
          )}

          {/* User Profile & Dropdown */}
          <div className="relative">
            <button
              id="role-switcher-dropdown-btn"
              onClick={() => setRoleDropdownOpen(!roleDropdownOpen)}
              className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50 hover:bg-slate-100/80 transition-all cursor-pointer"
            >
              {displayAvatar ? (
                <img
                  src={displayAvatar}
                  alt={displayName}
                  className="w-7 h-7 rounded-lg object-cover ring-1 ring-slate-200"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold ring-1 ring-blue-500">
                  {displayName?.charAt(0)?.toUpperCase() || <User className="w-3.5 h-3.5" />}
                </div>
              )}
              <div className="text-left hidden sm:block">
                <div className="text-xs font-bold text-slate-900 leading-tight flex items-center gap-1.5">
                  <span className="truncate max-w-[120px]">{displayName}</span>
                  {displayTier != null && (
                    <span className={`text-xs font-extrabold px-1.5 py-0.2 rounded-full border ${tierMeta.badgeClass}`}>
                      L{displayTier}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 truncate max-w-[140px]">
                  {displayDepartment || t.genEmployee}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {/* Session Dropdown Menu */}
            {roleDropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-black text-slate-900">
                      {t.userAccount}
                    </div>
                    <div className="text-xs text-slate-500 truncate max-w-[180px]">
                      {authUser?.email || displayDepartment}
                    </div>
                  </div>
                  <Shield className="w-4 h-4 text-blue-600" />
                </div>

                {/* Language Toggle */}
                <div className="py-2.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">{t.language}</span>
                  <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      onClick={() => appStore.setLanguage('id')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                        language === 'id' 
                          ? 'bg-white text-blue-600 shadow-sm ring-1 ring-black/5' 
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      ID
                    </button>
                    <button
                      onClick={() => appStore.setLanguage('en')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                        language === 'en' 
                          ? 'bg-white text-blue-600 shadow-sm ring-1 ring-black/5' 
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      EN
                    </button>
                  </div>
                </div>

                {/* Self-Service & Quick Shortcuts (sesuai Marketing in General.jpg) */}
                {!isExternal && (
                  <div className="py-2 border-b border-slate-100 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRoleDropdownOpen(false);
                        setSelfProfileModal({ open: true, tab: 'profile' });
                      }}
                      className="w-full py-1.5 px-2.5 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <UserCog className="w-3.5 h-3.5 text-blue-600" />
                      <span>Update Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRoleDropdownOpen(false);
                        setSelfProfileModal({ open: true, tab: 'password' });
                      }}
                      className="w-full py-1.5 px-2.5 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      <span>Ganti Password</span>
                    </button>
                    {canAccessModule('hrd') && (
                      <button
                        type="button"
                        onClick={() => {
                          setRoleDropdownOpen(false);
                          appStore.navigateToFeature('hrd', 'cuti');
                        }}
                        className="w-full py-1.5 px-2.5 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5 text-purple-600" />
                        <span>Permohonan Cuti</span>
                      </button>
                    )}
                    {canAccessModule('sales') && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRoleDropdownOpen(false);
                            appStore.navigateToFeature('sales', 'sample_requests');
                          }}
                          className="w-full py-1.5 px-2.5 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                        >
                          <FlaskConical className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Permintaan Sample</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRoleDropdownOpen(false);
                            appStore.navigateToFeature('sales', 'pds_requests');
                          }}
                          className="w-full py-1.5 px-2.5 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-cyan-600" />
                          <span>Permintaan PDS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRoleDropdownOpen(false);
                            appStore.navigateToFeature('sales', 'customers');
                          }}
                          className="w-full py-1.5 px-2.5 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                        >
                          <Building className="w-3.5 h-3.5 text-emerald-600" />
                          <span>New Company (Customer)</span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* Bottom Actions: Admin Management & Logout */}
                <div className="mt-2 pt-1 space-y-1.5">
                  {isUserAdmin && (
                    <button
                      onClick={() => {
                        appStore.navigateToFeature('hrd', 'employees');
                        setRoleDropdownOpen(false);
                      }}
                      className="w-full py-2 px-2.5 rounded-xl bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs font-bold flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{t.manageAccountsFull}</span>
                      </span>
                    </button>
                  )}

                  <button
                    id="navbar-logout-btn"
                    onClick={() => {
                      setRoleDropdownOpen(false);
                      authLogout();
                    }}
                    className="w-full py-2 px-2.5 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t.logoutBtn}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Universal Data Entry Modal */}
      <UniversalDataEntryModal
        isOpen={dataEntryModalOpen}
        onClose={() => setDataEntryModalOpen(false)}
      />

      {/* Self-Service Update Profile & Ganti Password Modal */}
      <SelfProfileModal
        open={selfProfileModal.open}
        initialTab={selfProfileModal.tab}
        onClose={() => setSelfProfileModal((prev) => ({ ...prev, open: false }))}
      />
    </header>
  );
};
