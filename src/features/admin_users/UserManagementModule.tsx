import React, { useState } from 'react';
import {
  Users,
  UserPlus,
  Shield,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Lock,
  Key,
  Building2,
  Mail,
  Phone,
  Calendar,
  Eye,
  RefreshCw,
  Sparkles,
  Award,
  ChevronRight,
  ShieldAlert,
  UserCheck,
  UserX,
  X,
  LogIn,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useAppStore, appStore } from '../../store/useAppStore';
import { PermissionClaim, RoleTier, UserProfile, UserRole, OFFICIAL_DIVISIONS } from '../../types';
import { ROLE_DEFINITIONS, getTierBadge, canManageUsers } from '../../utils/rbac';
import { useAuthStore } from '../../store/useAuthStore';
import { createEmployeeApi, getEmployeesApi, updateEmployeeApi, deleteEmployeeApi, suspendEmployeeApi, resetPasswordApi, updateEmployeeAccessApi, provisionEmployeeAccountApi } from '../../services/hrdService';
import { getUserManagementRolesApi } from '../../services/userManagementService';
import { toast } from 'sonner';
import type { CreateEmployeePayload } from '../../services/hrdService';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useSystemChoices,
  SelectOption,
  getBadgeClass,
  findOptionLabel,
  findOptionBadge,
  findOptionDescription,
} from '../../hooks/useSystemChoices';
import { ModulePageHeader, PageOptionItem } from '../../components/layout/ModulePageHeader';
import { ModuleFeatureHub, ModuleFeatureHubItem } from '../../components/layout/ModuleFeatureHub';
import { ModuleViewFooter } from '../../components/layout/ModuleViewFooter';
import { CustomAccessMatrix } from '../../components/rbac/CustomAccessMatrix';
import {
  AccessMatrix,
  getDefaultAccessMatrix,
  matrixToPermissions,
  permissionsToMatrix,
} from '../../utils/rbacMatrix';
import { useRBAC } from '../../hooks/useRBAC';
import { EmployeeFormModal, getDerivedRole as getDerivedRole8 } from './EmployeeFormModal';
import { EmployeeDetailModal } from './EmployeeDetailModal';
import {
  ExcelColumn,
  ExcelSpreadsheetTable,
  ExcelViewToggle,
  TableViewStyle,
  exportExcelCsv,
} from '../../components/shared/ExcelDataKit';
import { ActionModal } from '../../components/shared/ActionModal';

const CONTENT = {
  id: {
    title: 'Manajemen Akun Pegawai & Kontrol Akses (RBAC)',
    desc: 'Pusat pembuatan akun karyawan baru PT ST. Morita Industries, penugasan tingkatan peran (Level 0 - Level 3), dan audit keamanan akses',
    btnFormClose: 'Tutup Formulir Pendaftaran',
    btnFormOpen: 'Buat Akun Pegawai Baru',
    msgSuccess: 'Penerbitan Kredensial Berhasil!',
    msgLimitMode: 'Mode Tinjau Terbatas:',
    msgLimitDesc: 'Anda sedang login sebagai',
    msgLimitRole: 'Hak pembuatan akun dan reset sandi hanya tersedia bagi Super Admin (Level 0) atau HRD Manager (Level 2).',
    kpiTotal: 'Total Pegawai',
    kpiActive: 'Akun Aktif',
    kpiL0: 'L0: Super Admin',
    kpiL0Desc: 'Sistem & Keamanan',
    kpiL1: 'L1: Direksi',
    kpiL1Desc: 'Executive C-Level',
    kpiL2: 'L2: Manager',
    kpiL2Desc: 'Admin 7 Departemen',
    kpiL3: 'L3: Staff & Ops',
    kpiL3Desc: 'Data Entry & Barcode',
    kpiStd: 'Standar Mutu',
    kpiStdVal: 'ISO 9001:2015',
    kpiStdDesc: 'Audit Trail Terverifikasi',
    formTitle: 'Formulir Pembuatan Akun Pegawai Baru ST. Morita Industries',
    formDesc: 'Data akan disimpan ke database dan akun akan dibuat otomatis dengan role & group yang sesuai.',
    formCancel: 'Batal',
    formErr: 'Error:',
    row1Title: '① Identitas Pegawai',
    fNik: 'NIK Karyawan *',
    fNikFmt: '(format: EMP-YYYY-NNN)',
    fName: 'Nama Lengkap *',
    fEmail: 'Email Resmi *',
    fKtp: 'No. KTP (16 digit) *',
    fPhone: 'No. Telepon / WA *',
    fDate: 'Tanggal Bergabung *',
    row2Title: '② Status Kepegawaian & Penempatan',
    fStatus: 'Status Kepegawaian *',
    fDept: 'Departemen Penempatan',
    fSalary: 'Gaji Pokok (IDR) *',
    row3Title: '③ Akun Login & Hak Akses (RBAC)',
    fUsername: 'Username Login *',
    fPass: 'Password Sementara *',
    fPassMin: '(min. 8 karakter)',
    fLvl: 'Level Akses (user_level) *',
    fPreview: 'Preview Peran Fungsional Otomatis —',
    fPreviewDesc: 'Peran fungsional ini ditentukan secara otomatis berdasarkan kombinasi Departemen dan Level Akses yang Anda pilih.',
    row4Title: '④ Informasi Rekening Bank',
    row4Opt: '(opsional)',
    fBank: 'Nama Bank',
    fAcc: 'No. Rekening',
    fReq: '* Field wajib diisi. Akun akan dibuat otomatis.',
    btnSubmitting: 'Mendaftarkan...',
    btnSubmit: 'Daftarkan Pegawai & Terbitkan Hak Akses',
    searchPlc: 'Cari nama, NIK, email, departemen...',
    filterLvl: 'Tingkat:',
    filterAll: 'Semua',
    filterL1: 'L1 Direksi',
    filterL0: 'L0 Admin',
    filterL2: 'L2 Manager',
    filterL3: 'L3 Staff',
    colEmp: 'Pegawai & Identitas',
    colDept: 'Departemen & Penempatan',
    colRole: 'Peran & Tingkatan RBAC',
    colPerm: 'Hak Klaim Izin',
    colStatus: 'Status',
    colAction: 'Tindakan Admin',
    emptyTable: 'Tidak ditemukan akun pegawai yang cocok dengan filter pencarian.',
    activeSession: 'Sesi Aktif',
    allPerms: 'Semua Hak (*)',
    nPerms: 'Izin',
    statusActive: 'AKTIF',
    statusSuspended: 'SUSPENDED',
    actionLoginAs: 'Masuk sebagai',
    actionRbacTest: '(Uji Coba RBAC)',
    actionSuspend: 'Tangguhkan Akun',
    actionActivate: 'Aktifkan Akun',
    actionReset: 'Reset Kata Sandi',
    modalTitle: 'Klaim Izin Granular (Permissions Claim):',
    modalDesc: 'Deskripsi Peran:',
    modalDescDef: 'Hak akses standar sistem.',
    modalClose: 'Tutup',
    errKtp: 'Nomor KTP harus tepat 16 digit.',
    errSalary: 'Gaji pokok harus diisi dan lebih dari 0.',
    errPass: 'Password minimal 8 karakter.',
    msgCreateSuccess: 'Akun pegawai untuk',
    msgCreateSuccessMid: 'berhasil dibuat dengan role',
    msgCreateFail: 'Gagal membuat akun. Cek kembali data yang dimasukkan.',
    alertReset: 'Reset kata sandi untuk',
    alertResetMid: '? Token baru akan dikirimkan ke',
    alertResetSuccess: 'Password untuk',
    alertResetSuccessEnd: 'berhasil direset.',
    statusOptions: {
      perm: 'PERMANENT — Karyawan Tetap',
      cont: 'CONTRACT — Karyawan Kontrak (PKWT)',
      prob: 'PROBATION — Masa Percobaan',
      intern: 'INTERNSHIP — Magang / PKL',
      resign: 'RESIGNED — Sudah Mengundurkan Diri'
    },
    deptOptions: {
      exim: 'Procurement & Bea Cukai (EXIM)',
      fin: 'Finance, Tax & Cost Accounting',
      hrd: 'Human Resources & GA',
      ppic: 'PPIC & Production Control',
      qc: 'Quality Assurance & QC Lab',
      rnd: 'R&D / Executive IT',
      sales: 'Commercial Sales & BD',
      wh: 'Logistics & Warehouse'
    },
    lvlOptions: {
      l0: 'L0 — Super Admin',
      l1: 'L1 — Direksi / Executive',
      l2: 'L2 — Manager / Admin Bidang',
      l3: 'L3 — Staff / Operator',
      l4: 'L4 — External / Mitra'
    }
  },
  en: {
    title: 'Employee Account & Access Control (RBAC) Management',
    desc: 'Central hub for new employee accounts creation, role tier assignments (Level 0 - Level 3), and access security audits',
    btnFormClose: 'Close Registration Form',
    btnFormOpen: 'Create New Employee Account',
    msgSuccess: 'Credential Issuance Successful!',
    msgLimitMode: 'Limited View Mode:',
    msgLimitDesc: 'You are logged in as',
    msgLimitRole: 'Account creation and password reset rights are only available to Super Admin (Level 0) or HRD Manager (Level 2).',
    kpiTotal: 'Total Employees',
    kpiActive: 'Active Accounts',
    kpiL0: 'L0: Super Admin',
    kpiL0Desc: 'System & Security',
    kpiL1: 'L1: Directors',
    kpiL1Desc: 'Executive C-Level',
    kpiL2: 'L2: Manager',
    kpiL2Desc: '7 Departments Admin',
    kpiL3: 'L3: Staff & Ops',
    kpiL3Desc: 'Data Entry & Barcode',
    kpiStd: 'Quality Standard',
    kpiStdVal: 'ISO 9001:2015',
    kpiStdDesc: 'Verified Audit Trail',
    formTitle: 'ST. Morita Industries New Employee Account Form',
    formDesc: 'Data will be saved to the database and an account will be automatically created with the appropriate role & group.',
    formCancel: 'Cancel',
    formErr: 'Error:',
    row1Title: '① Employee Identity',
    fNik: 'Employee ID *',
    fNikFmt: '(format: EMP-YYYY-NNN)',
    fName: 'Full Name *',
    fEmail: 'Official Email *',
    fKtp: 'ID Card No. (16 digits) *',
    fPhone: 'Phone / WA No. *',
    fDate: 'Join Date *',
    row2Title: '② Employment Status & Placement',
    fStatus: 'Employment Status *',
    fDept: 'Placement Department',
    fSalary: 'Basic Salary (IDR) *',
    row3Title: '③ Login Account & Access Rights (RBAC)',
    fUsername: 'Login Username *',
    fPass: 'Temporary Password *',
    fPassMin: '(min. 8 characters)',
    fLvl: 'Access Level (user_level) *',
    fPreview: 'Automatic Functional Role Preview —',
    fPreviewDesc: 'This functional role is automatically determined based on the combination of Department and Access Level you selected.',
    row4Title: '④ Bank Account Information',
    row4Opt: '(optional)',
    fBank: 'Bank Name',
    fAcc: 'Account No.',
    fReq: '* Mandatory fields. Account will be created automatically.',
    btnSubmitting: 'Registering...',
    btnSubmit: 'Register Employee & Issue Access Rights',
    searchPlc: 'Search name, ID, email, department...',
    filterLvl: 'Tier:',
    filterAll: 'All',
    filterL1: 'L1 Directors',
    filterL0: 'L0 Admin',
    filterL2: 'L2 Manager',
    filterL3: 'L3 Staff',
    colEmp: 'Employee & Identity',
    colDept: 'Department & Placement',
    colRole: 'RBAC Role & Tier',
    colPerm: 'Permissions Claim',
    colStatus: 'Status',
    colAction: 'Admin Actions',
    emptyTable: 'No employee accounts match the search filter.',
    activeSession: 'Active Session',
    allPerms: 'All Rights (*)',
    nPerms: 'Permissions',
    statusActive: 'ACTIVE',
    statusSuspended: 'SUSPENDED',
    actionLoginAs: 'Log in as',
    actionRbacTest: '(RBAC Trial)',
    actionSuspend: 'Suspend Account',
    actionActivate: 'Activate Account',
    actionReset: 'Reset Password',
    modalTitle: 'Granular Permissions Claim:',
    modalDesc: 'Role Description:',
    modalDescDef: 'Standard system access rights.',
    modalClose: 'Close',
    errKtp: 'ID Card number must be exactly 16 digits.',
    errSalary: 'Basic salary must be filled and greater than 0.',
    errPass: 'Password minimum 8 characters.',
    msgCreateSuccess: 'Employee account for',
    msgCreateSuccessMid: 'successfully created with role',
    msgCreateFail: 'Failed to create account. Please check the inputted data.',
    alertReset: 'Reset password for',
    alertResetMid: '? A new token will be sent to',
    alertResetSuccess: 'Password for',
    alertResetSuccessEnd: 'successfully reset.',
    statusOptions: {
      perm: 'PERMANENT — Permanent Employee',
      cont: 'CONTRACT — Contract Employee (PKWT)',
      prob: 'PROBATION — Probation Period',
      intern: 'INTERNSHIP — Internship',
      resign: 'RESIGNED — Resigned'
    },
    deptOptions: {
      exim: 'Procurement & Customs (EXIM)',
      fin: 'Finance, Tax & Cost Accounting',
      hrd: 'Human Resources & GA',
      ppic: 'PPIC & Production Control',
      qc: 'Quality Assurance & QC Lab',
      rnd: 'R&D / Executive IT',
      sales: 'Commercial Sales & BD',
      wh: 'Logistics & Warehouse'
    },
    lvlOptions: {
      l0: 'L0 — Super Admin',
      l1: 'L1 — Board of Directors / Executive',
      l2: 'L2 — Manager / Field Admin',
      l3: 'L3 — Staff / Operator',
      l4: 'L4 — External / Partner'
    }
  }
};

// Mapping dari UserRole (FE) → user_level enum (BE)
const ROLE_TO_USER_LEVEL: Record<UserRole, CreateEmployeePayload['user_level']> = {
  SUPER_ADMIN: 'L0_SUPER_ADMIN',
  DIREKSI: 'L1_DIREKSI',
  HRD_MANAGER: 'L2_MANAGER',
  PPIC_MANAGER: 'L2_MANAGER',
  PURCHASING_MANAGER: 'L2_MANAGER',
  QC_MANAGER: 'L2_MANAGER',
  SALES_MANAGER: 'L2_MANAGER',
  COST_CONTROL: 'L2_MANAGER',
  WAREHOUSE_MANAGER: 'L2_MANAGER',
  FINANCE_MANAGER: 'L2_MANAGER',
  OPERATOR_PROD: 'L3_STAFF',
  QC_INSPECTOR: 'L3_STAFF',
  SALES_EXEC: 'L3_STAFF',
  WAREHOUSE: 'L3_STAFF',
  PURCHASING: 'L3_STAFF',
  FINANCE_ACCT: 'L3_STAFF',
  HRD_STAFF: 'L3_STAFF',
  PPIC_PLANNER: 'L3_STAFF',
};

// Peran fungsional diturunkan dari user_level + 8 kode divisi
const getDerivedRole = (level: string, department: string): UserRole => getDerivedRole8(level, department);

export const UserManagementModule: React.FC<{ hideHeader?: boolean }> = ({ hideHeader = false }) => {
  const language = useAppStore((state) => state.language);
  const t = CONTENT[language] || CONTENT.id;

  const currentUser = useAppStore((state) => state.currentUser);
  const { data: deptOptions, loading: loadingDepts } = useSystemChoices('departments');
  const { data: userLevelOptions, loading: loadingLevels } = useSystemChoices('user-levels');
  const { data: statusOptions, loading: loadingStatuses } = useSystemChoices('employment-statuses');

  const departments: SelectOption[] = Array.isArray(deptOptions) ? deptOptions : [];
  const userLevels: SelectOption[] = Array.isArray(userLevelOptions) ? userLevelOptions : [];
  const employmentStatuses: SelectOption[] = Array.isArray(statusOptions) ? statusOptions : [];

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Filters & Search
  const [tableStyle, setTableStyle] = useState<TableViewStyle>('preview');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTierFilter, setSelectedTierFilter] = useState<string>('ALL');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('ALL');
  const [employmentStatusFilter, setEmploymentStatusFilter] = useState<
    'ALL' | 'PERMANENT' | 'CONTRACT' | 'DAILY' | 'PROBATION' | 'INTERNSHIP' | 'RESIGNED'
  >('ALL');
  const [hasAccountFilter, setHasAccountFilter] = useState<'ALL' | 'true' | 'false'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [sortOption, setSortOption] = useState<string>('name_asc');
  const [showAllExpiringContracts, setShowAllExpiringContracts] = useState(false);

  const queryClient = useQueryClient();

  // Fetch employees from backend (paginated for table)
  const { data: employeeData, isLoading: isLoadingEmployees, refetch } = useQuery({
    queryKey: [
      'hrd',
      'employees',
      currentPage,
      pageSize,
      searchQuery,
      selectedDeptFilter,
      employmentStatusFilter,
      hasAccountFilter,
    ],
    queryFn: () =>
      getEmployeesApi(currentPage, pageSize, searchQuery, selectedDeptFilter, {
        employmentStatus: employmentStatusFilter,
        hasAccount: hasAccountFilter === 'ALL' ? 'ALL' : hasAccountFilter === 'true',
      }),
  });

  // Fetch global stats (unfiltered) so KPI cards always show accurate totals across all pages/filters
  const { data: globalStatsData } = useQuery({
    queryKey: ['hrd', 'employees', 'stats'],
    queryFn: () => getEmployeesApi(1, 200),
    staleTime: 30_000,
  });

  const refreshAll = () => {
    refetch();
    queryClient.invalidateQueries({ queryKey: ['hrd', 'employees'] });
    queryClient.invalidateQueries({ queryKey: ['userManagementUsers'] });
  };

  // Modal "Atur Akses & Role" state (PATCH /hrd/employees/{id}/access)
  const [inlineAccessUserId, setInlineAccessUserId] = useState<string | null>(null);
  const [inlineAccessSaving, setInlineAccessSaving] = useState(false);
  const [inlineAccessForm, setInlineAccessForm] = useState<{
    userLevel: string;
    department: string;
    departmentAccess: string[];
    roleName: string;
    isActive: boolean;
  }>({
    userLevel: 'L3_STAFF',
    department: 'HRD',
    departmentAccess: ['HRD'],
    roleName: '',
    isActive: true,
  });

  const { data: availableRoles = [] } = useQuery({
    queryKey: ['userManagementRoles'],
    queryFn: getUserManagementRolesApi,
  });

  // Modal "+ Buat Akun Login" state (POST /hrd/employees/{id}/provision-account)
  const [inlineProvisionUserId, setInlineProvisionUserId] = useState<string | null>(null);
  const [inlineProvisionSaving, setInlineProvisionSaving] = useState(false);
  const [inlineProvisionForm, setInlineProvisionForm] = useState<{
    username: string;
    email: string;
    password: string;
    userLevel: string;
    departmentAccess: string[];
  }>({
    username: '',
    email: '',
    password: '',
    userLevel: 'L3_STAFF',
    departmentAccess: ['HRD'],
  });

  const isNoLoginAccountError = (err: any) => {
    const status = err?.response?.status;
    const data = err?.response?.data;
    const code = data?.code || data?.detail?.code || '';
    const msg = typeof data?.detail === 'string' ? data.detail : data?.message || '';
    return status === 400 && (code === 'NO_LOGIN_ACCOUNT' || String(msg).includes('NO_LOGIN_ACCOUNT'));
  };

  const openInlineAccess = (u: any) => {
    setInlineProvisionUserId(null);
    if (inlineAccessUserId === String(u.id)) {
      setInlineAccessUserId(null);
      return;
    }
    const raw = apiUsers.find((x) => String(x.id) === String(u.id)) || u;
    const dept = raw.department || u.department || 'HRD';
    const existingAccess =
      Array.isArray(raw.departmentAccess) && raw.departmentAccess.length > 0
        ? raw.departmentAccess
        : Array.isArray(raw.allowedDivisions) && raw.allowedDivisions.length > 0
        ? raw.allowedDivisions
        : [dept];
    setInlineAccessUserId(String(u.id));
    setInlineAccessForm({
      userLevel: raw.userLevel || u.userLevel || 'L3_STAFF',
      department: dept,
      departmentAccess: existingAccess,
      roleName: raw.roleName || raw.roleId || '',
      isActive: u.status === 'ACTIVE',
    });
  };

  const openInlineProvision = (u: any) => {
    setInlineAccessUserId(null);
    if (inlineProvisionUserId === String(u.id)) {
      setInlineProvisionUserId(null);
      return;
    }
    const raw = apiUsers.find((x) => String(x.id) === String(u.id)) || u;
    const fullName = String(raw.fullName || raw.full_name || u.name || '');
    const parts = fullName.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
    const slug = parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1]}` : parts[0] || '';
    const dept = raw.department || u.department || 'HRD';
    const existingEmail = raw.email && raw.email !== '-' ? raw.email : u.email && u.email !== '-' ? u.email : '';
    setInlineProvisionUserId(String(u.id));
    setInlineProvisionForm({
      username: slug ? slug.replace(/\./g, '_') : '',
      email: existingEmail || (slug ? `${slug}@stmorita.co.id` : ''),
      password: '',
      userLevel: raw.userLevel || u.userLevel || 'L3_STAFF',
      departmentAccess: [dept],
    });
  };

  const handleSaveInlineProvision = async (employeeId: string, userName: string) => {
    if (inlineProvisionForm.username.trim().length < 3) {
      toast.error('Username minimal 3 karakter.');
      return;
    }
    if (!inlineProvisionForm.email.trim()) {
      toast.error('Email wajib diisi.');
      return;
    }
    if (inlineProvisionForm.password.length < 8) {
      toast.error('Password sementara minimal 8 karakter.');
      return;
    }
    setInlineProvisionSaving(true);
    try {
      const res = await provisionEmployeeAccountApi(employeeId, {
        username: inlineProvisionForm.username.trim(),
        email: inlineProvisionForm.email.trim(),
        password: inlineProvisionForm.password,
        user_level: inlineProvisionForm.userLevel,
        department_access:
          inlineProvisionForm.departmentAccess.length > 0
            ? inlineProvisionForm.departmentAccess
            : undefined,
      });
      if (res.keycloakSynced === false) {
        toast.warning(`Akun login ${userName} dibuat di DB, namun sinkronisasi Keycloak sedang offline.`);
      } else {
        toast.success(`Akun login ${userName} berhasil dibuat & tersinkron ke Keycloak.`);
      }
      setInlineProvisionUserId(null);
      refreshAll();
    } catch (err: any) {
      const d = err?.response?.data?.detail || err?.response?.data?.message || err?.message;
      toast.error(typeof d === 'string' ? d : 'Gagal membuat akun login karyawan');
    } finally {
      setInlineProvisionSaving(false);
    }
  };

  const handleSaveInlineAccess = async (employeeId: string, userName: string) => {
    setInlineAccessSaving(true);
    try {
      const res = await updateEmployeeAccessApi(employeeId, {
        userLevel: inlineAccessForm.userLevel,
        department: inlineAccessForm.department,
        departmentAccess: inlineAccessForm.departmentAccess,
        roleName: inlineAccessForm.roleName || null,
        isActive: inlineAccessForm.isActive,
      });
      if (res.keycloakSynced === false) {
        toast.warning(`Akses ${userName} tersimpan di DB, namun sinkronisasi Keycloak sedang offline.`);
      } else {
        toast.success(`Akses & Role ${userName} berhasil disimpan & tersinkron ke Keycloak.`);
      }
      setInlineAccessUserId(null);
      refreshAll();
    } catch (err: any) {
      if (isNoLoginAccountError(err)) {
        toast.error("Karyawan belum punya akun, klik '+ Buat Akun Login' terlebih dahulu.");
      } else {
        toast.error(err?.response?.data?.message || err?.message || 'Gagal memperbarui akses karyawan');
      }
    } finally {
      setInlineAccessSaving(false);
    }
  };

  // The global KPI calculations now use the 'summary' object returned by the API
  // No need for a separate 'all-metrics' fetch with limit=1000

  // Safely extract array from various possible backend response formats
  const rawData = employeeData as any;
  const apiUsers: any[] = Array.isArray(rawData) 
    ? rawData 
    : Array.isArray(rawData?.data) 
      ? rawData.data 
      : Array.isArray(rawData?.employees) 
        ? rawData.employees 
        : [];
        
  const totalPages = rawData?.meta?.totalPages || rawData?.meta?.total_pages || 1;

  // Map API Employees to UI UserProfile defensively
  const users: UserProfile[] = apiUsers.map((emp: any) => {
    let tierVal = 3;
    if (emp?.userLevel && typeof emp.userLevel === 'string') {
      const match = emp.userLevel.match(/L(\d)/);
      if (match) tierVal = parseInt(match[1], 10);
    }
    
    return {
      id: String(emp?.id || Math.random()),
      name: String(emp?.fullName || emp?.username || '-'),
      nik: String(emp?.nik || '-'),
      email: String(emp?.email || '-'),
      department: String(emp?.department || '-'),
      role: (emp?.roleId as UserRole) || 'OPERATOR_PROD',
      tier: (isNaN(tierVal) ? 3 : tierVal) as RoleTier,
      status: emp?.isActive === false || emp?.employmentStatus === 'RESIGNED' ? 'SUSPENDED' : 'ACTIVE',
      permissions: [],
      avatar: '',
      plantLocation: 'HO / Main Plant',
      userLevel: emp?.userLevel,
      rawUserLevel: emp?.userLevel,
      employmentStatus: emp?.employmentStatus,
    };
  });

  // ─── Form State — matches exact BE EmployeeCreate schema ─────
  const [activeOption, setActiveOption] = useState<string>('list');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [formSuccessMessage, setFormSuccessMessage] = useState('');

  // Required fields
  const [fNik, setFNik] = useState(`EMP-${new Date().getFullYear()}-001`);
  const [fFullName, setFFullName] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fPhone, setFPhone] = useState('+62 ');
  const [fEmploymentStatus, setFEmploymentStatus] = useState<CreateEmployeePayload['employment_status']>('PERMANENT');
  const [fJoinDate, setFJoinDate] = useState(new Date().toISOString().split('T')[0]);
  const [fUsername, setFUsername] = useState('');
  const [fPassword, setFPassword] = useState('');
  const [fUserLevel, setFUserLevel] = useState<CreateEmployeePayload['user_level']>('L3_STAFF');
  const [fKtp, setFKtp] = useState(''); // 16-digit KTP number
  const [fSalary, setFSalary] = useState<number | ''>('');

  // Optional fields
  const [fDepartment, setFDepartment] = useState('');

  // ─── Granular RBAC Matrix State ─────────────────────────────
  const [accessMatrix, setAccessMatrix] = useState<AccessMatrix>(() =>
    getDefaultAccessMatrix('L3_STAFF', '')
  );
  const [editAccessMatrix, setEditAccessMatrix] = useState<AccessMatrix>(() =>
    getDefaultAccessMatrix('L3_STAFF', '')
  );

  React.useEffect(() => {
    if (departments.length > 0 && !fDepartment) {
      setFDepartment(departments[0].value);
      setAccessMatrix(getDefaultAccessMatrix(fUserLevel || 'L3_STAFF', departments[0].value));
    }
    if (employmentStatuses.length > 0 && !fEmploymentStatus) {
      setFEmploymentStatus(employmentStatuses[0].value as any);
    }
    if (userLevels.length > 0 && !fUserLevel) {
      setFUserLevel(userLevels[0].value as any);
      setAccessMatrix(getDefaultAccessMatrix(userLevels[0].value, fDepartment || ''));
    }
  }, [departments, employmentStatuses, userLevels, fDepartment, fEmploymentStatus, fUserLevel]);

  // Derived Role
  const derivedRole = getDerivedRole(fUserLevel, fDepartment);

  const handleSuspend = async (userId: string, currentStatus: string, userName: string) => {
    const isCurrentlyActive = currentStatus === 'ACTIVE';
    const actionText = isCurrentlyActive ? 'Tangguhkan' : 'Aktifkan';
    
    if (!window.confirm(`Yakin ingin ${actionText} akun ${userName}?`)) return;
    
    try {
      const res = await suspendEmployeeApi(userId, !isCurrentlyActive);
      if (res.keycloakSynced === false) {
        toast.warning(`Akun ${userName} di${actionText} di DB, namun Keycloak sedang offline.`);
      } else {
        toast.success(`Akun ${userName} berhasil di${actionText}.`);
      }
      refreshAll();
    } catch (err: any) {
      toast.error(`Gagal ${actionText} akun: ` + err.message);
    }
  };

  const handleResetPassword = async (userId: string, userName: string) => {
    const newPassword = window.prompt(`Masukkan password sementara untuk ${userName} (minimal 8 karakter):`);
    if (!newPassword) return;
    if (newPassword.length < 8) {
      alert("Password minimal 8 karakter!");
      return;
    }
    
    try {
      await resetPasswordApi(userId, newPassword);
      alert(`Password sementara untuk ${userName} berhasil direset.`);
    } catch (err: any) {
      alert('Gagal reset password: ' + err.message);
    }
  };


  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<any>(null);

  const handleEdit = (userProfile: any) => {
    // Find original backend employee data to populate form completely
    const origUser = apiUsers.find(u => String(u.id) === String(userProfile.id)) || {};
    setEditingEmployee(origUser);
    
    setEditingUserId(userProfile.id);
    setFNik(origUser.nik || userProfile.nik || '');
    setFFullName(origUser.fullName || userProfile.name || '');
    setFEmail(origUser.email || userProfile.email || '');
    setFDepartment(origUser.department || userProfile.department || departments[0]?.value || '');
    setFUserLevel(origUser.userLevel || 'L3_STAFF'); 
    setFKtp(origUser.identityCardNumber || '0000000000000000'); 
    setFSalary(origUser.basicSalary || '');
    setFPhone(origUser.phoneNumber || '+62 ');
    setFEmploymentStatus(origUser.employmentStatus || 'PERMANENT');
    setFJoinDate(origUser.joinDate || new Date().toISOString().split('T')[0]);
    
    setIsEditModalOpen(true);
    setFormError('');
    setFormSuccessMessage('');

    // Reconstruct Access Matrix for editing
    const userPerms = origUser.permissions || userProfile.permissions || [];
    setEditAccessMatrix(
      permissionsToMatrix(
        userPerms,
        origUser.roleId || userProfile.role,
        origUser.department || userProfile.department
      )
    );
  };

  const handleDelete = async (userId: string, userName: string) => {
    if (!window.confirm(`Yakin ingin menghapus ${userName} secara permanen (Soft Delete di DB, Hard Delete di Keycloak)?`)) return;
    try {
      const res = await deleteEmployeeApi(userId);
      if (res.keycloakSynced === false) {
        toast.warning(`${userName} dinonaktifkan di DB, namun sinkronisasi Keycloak sedang offline.`);
      } else {
        toast.success(`${userName} berhasil dinonaktifkan (Soft Delete).`);
      }
      refreshAll();
    } catch (err: any) {
      toast.error('Gagal menghapus: ' + err.message);
    }
  };

  const [fBankName, setFBankName] = useState('');
  const [fBankAccount, setFBankAccount] = useState('');

  // Inspect Permissions Modal State
  const [inspectUser, setInspectUser] = useState<UserProfile | null>(null);

  // View Details Modal State
  const [viewUserDetail, setViewUserDetail] = useState<any>(null);

  const authToken = useAuthStore((state) => state.token);
  const { canViewSensitiveHrdData, canAccessAdminUsers } = useRBAC();
  const canViewSensitive = canViewSensitiveHrdData();
  const isAuthorized = canManageUsers(currentUser) || canAccessAdminUsers();

  // Auto-fill email & username when full_name changes
  const handleNameChange = (val: string) => {
    setFFullName(val);
    if (val.trim()) {
      const parts = val.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(' ');
      const slug = parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1]}` : parts[0];
      setFEmail(`${slug}@stmorita.co.id`);
      setFUsername(slug.replace(/\./g, '_'));
    }
  };



  const resetForm = () => {
    setFNik(`EMP-${new Date().getFullYear()}-001`);
    setFFullName(''); setFEmail(''); setFPhone('+62'); setFUsername(''); setFPassword('');
    setFKtp(''); setFSalary(''); setFBankName(''); setFBankAccount('');
    setFUserLevel((userLevels[0]?.value as any) || 'L3_STAFF');
    setFEmploymentStatus((employmentStatuses[0]?.value as any) || 'PERMANENT');
    setFJoinDate(new Date().toISOString().split('T')[0]);
    setFDepartment(departments[0]?.value || '');
    setAccessMatrix(getDefaultAccessMatrix((userLevels[0]?.value as any) || 'L3_STAFF', departments[0]?.value || ''));
    setFormError('');
  };

  // Submit — calls real BE API
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fFullName.trim() || !fEmail.trim()) return;
    if (!editingUserId && (!fUsername.trim() || !fPassword.trim())) return;
    if (fKtp.length !== 16) { setFormError(t.errKtp); return; }
    if (!fSalary || Number(fSalary) <= 0) { setFormError(t.errSalary); return; }
    if (!editingUserId && fPassword.length < 8) { setFormError(t.errPass); return; }

    const payload: any = {
      nik: fNik.trim(),
      full_name: fFullName.trim(),
      email: fEmail.trim(),
      phone_number: fPhone.trim(),
      employment_status: fEmploymentStatus,
      join_date: fJoinDate,
      role_id: derivedRole,     // Derived automatically
      user_level: fUserLevel,
      identity_card_number: fKtp.trim(),
      basic_salary: Number(fSalary),
      department: fDepartment || null,
      bank_name: fBankName || null,
      bank_account_number: fBankAccount || null,
      permissions: matrixToPermissions(editingUserId ? editAccessMatrix : accessMatrix),
    };

    setIsSubmitting(true);
    setFormError('');
    try {
      if (editingUserId) {
        await updateEmployeeApi(editingUserId, payload);
        setFormSuccessMessage(`Data ${fFullName} berhasil diperbarui.`);
      } else {
        payload.username = fUsername.trim();
        payload.password = fPassword;
        await createEmployeeApi(payload);
        setFormSuccessMessage(`${t.msgCreateSuccess} "${fFullName}" ${t.msgCreateSuccessMid} ${derivedRole} (${fUserLevel}).`);
      }
      resetForm();
      setIsFormOpen(false); 
      setEditingUserId(null);
      refetch();
      setTimeout(() => setFormSuccessMessage(''), 8000);
    } catch (err: any) {
      const detail = err?.response?.data?.detail
        || err?.response?.data?.message
        || (Array.isArray(err?.response?.data?.detail) ? JSON.stringify(err.response.data.detail) : null)
        || err?.message
        || t.msgCreateFail;
      setFormError(typeof detail === 'string' ? detail : JSON.stringify(detail));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filtered Users
  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.nik.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.department.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesTier =
      selectedTierFilter === 'ALL' || u.tier.toString() === selectedTierFilter;

    const matchesDept =
      selectedDeptFilter === 'ALL' || u.department.toLowerCase().includes(selectedDeptFilter.toLowerCase());

    let matchesStatus = true;
    if (employmentStatusFilter !== 'ALL') {
      matchesStatus = u.employmentStatus === employmentStatusFilter;
    } else if (statusFilter === 'ACTIVE') {
      matchesStatus = u.status === 'ACTIVE' && u.employmentStatus !== 'RESIGNED';
    } else if (statusFilter === 'INACTIVE') {
      matchesStatus = u.status === 'SUSPENDED' || u.employmentStatus === 'RESIGNED';
    }

    let matchesHasAccount = true;
    if (hasAccountFilter !== 'ALL') {
      const raw = apiUsers.find((x) => String(x.id) === String(u.id)) || {};
      const empHasAcc =
        typeof raw.hasAccount === 'boolean'
          ? raw.hasAccount
          : typeof raw.has_account === 'boolean'
            ? raw.has_account
            : Boolean(raw.username || raw.keycloakUserId || raw.keycloak_user_id || raw.userId || raw.user_id);
      matchesHasAccount = hasAccountFilter === 'true' ? empHasAcc : !empHasAcc;
    }

    return matchesSearch && matchesTier && matchesDept && matchesStatus && matchesHasAccount;
  }).sort((a, b) => {
    if (sortOption === 'name_asc') return a.name.localeCompare(b.name);
    if (sortOption === 'name_desc') return b.name.localeCompare(a.name);
    
    // Sort by join_date if available in original API data, fallback to ID
    const aApi = apiUsers.find(u => String(u.id) === a.id);
    const bApi = apiUsers.find(u => String(u.id) === b.id);
    const aDate = aApi?.join_date || aApi?.joinDate || a.id;
    const bDate = bApi?.join_date || bApi?.joinDate || b.id;
    
    if (sortOption === 'date_desc') return String(bDate).localeCompare(String(aDate));
    if (sortOption === 'date_asc') return String(aDate).localeCompare(String(bDate));
    
    return 0;
  });

  // Calculate Global Metrics using unfiltered stats query + backend 'summary' field
  const statsRaw: any = globalStatsData || rawData || {};
  const summary = statsRaw?.summary || rawData?.summary || {};
  const statsList: any[] = Array.isArray(statsRaw?.data) ? statsRaw.data : apiUsers;
  const byEmploymentStatusMap: Record<string, number> | null =
    summary.by_employment_status || summary.byEmploymentStatus || null;

  const getEmploymentStatusCount = (code: string): number => {
    if (byEmploymentStatusMap && typeof byEmploymentStatusMap[code] === 'number') {
      return byEmploymentStatusMap[code];
    }
    return statsList.filter(
      (e: any) => String(e?.employmentStatus || e?.employment_status || 'PERMANENT').toUpperCase() === code
    ).length;
  };

  const totalCount =
    summary.total ??
    statsRaw?.meta?.total ??
    statsRaw?.meta?.totalItems ??
    statsRaw?.meta?.total_items ??
    rawData?.meta?.total ??
    rawData?.meta?.totalItems ??
    rawData?.meta?.total_items ??
    statsList.length;

  const permanentCount = getEmploymentStatusCount('PERMANENT');
  const contractCount = getEmploymentStatusCount('CONTRACT');
  const dailyCount = getEmploymentStatusCount('DAILY');
  const probationCount = getEmploymentStatusCount('PROBATION');
  const internshipCount = getEmploymentStatusCount('INTERNSHIP');
  const resignedCount = getEmploymentStatusCount('RESIGNED');
  const activeCount = Math.max(0, totalCount - resignedCount);

  const withAccountCount: number =
    typeof (summary.with_account ?? summary.withAccount ?? summary.has_account ?? summary.hasAccount) === 'number'
      ? (summary.with_account ?? summary.withAccount ?? summary.has_account ?? summary.hasAccount)
      : statsList.filter((e: any) =>
          typeof e?.hasAccount === 'boolean'
            ? e.hasAccount
            : typeof e?.has_account === 'boolean'
              ? e.has_account
              : Boolean(e?.username || e?.keycloakUserId || e?.keycloak_user_id || e?.userId || e?.user_id)
        ).length;
  const withoutAccountCount = Math.max(0, totalCount - withAccountCount);

  // Deteksi karyawan kontrak (PKWT) yang kontraknya sudah habis atau akan habis dalam <= 30 hari
  const CONTRACT_ALERT_WINDOW_DAYS = 30;
  const expiringContracts = React.useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return statsList
      .filter((e: any) => {
        const st = String(e?.employmentStatus || e?.employment_status || '').toUpperCase();
        return st === 'CONTRACT';
      })
      .map((e: any) => {
        const endDateStr = e?.contractEndDate || e?.contract_end_date || '';
        const backendDays =
          typeof e?.contractDaysRemaining === 'number'
            ? e.contractDaysRemaining
            : typeof e?.contract_days_remaining === 'number'
              ? e.contract_days_remaining
              : null;

        let daysLeft: number | null = backendDays;
        if (daysLeft === null && endDateStr) {
          const parsed = new Date(endDateStr);
          if (!Number.isNaN(parsed.getTime())) {
            parsed.setHours(0, 0, 0, 0);
            daysLeft = Math.ceil((parsed.getTime() - today.getTime()) / 86_400_000);
          }
        }

        const extCount =
          typeof e?.contractExtensionCount === 'number'
            ? e.contractExtensionCount
            : typeof e?.contract_extension_count === 'number'
              ? e.contract_extension_count
              : 0;

        return {
          id: String(e?.id || ''),
          nik: String(e?.employeeCode || e?.employee_code || e?.nik || '-'),
          name: String(e?.fullName || e?.full_name || e?.name || 'Tanpa Nama'),
          department: String(e?.department || '-'),
          endDate: endDateStr ? String(endDateStr).slice(0, 10) : '',
          daysLeft,
          extensionCount: extCount,
          raw: e,
        };
      })
      .filter((item) => item.daysLeft !== null && item.daysLeft <= CONTRACT_ALERT_WINDOW_DAYS)
      .sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
  }, [statsList]);

  const urgentContractCount = expiringContracts.filter((c) => (c.daysLeft ?? 999) <= 7).length;

  // L-Counts based on user_level
  const byLevel = summary.by_user_level || summary.byUserLevel || {};
  const l0Count = byLevel['L0_SUPER_ADMIN'] || 0;
  const l1Count = byLevel['L1_DIREKSI'] || 0;
  const l2Count = byLevel['L2_MANAGER'] || 0;
  const l3Count = byLevel['L3_STAFF'] || 0;

  const options: PageOptionItem[] = [
    {
      id: 'list',
      label: '1. Daftar Akun Pegawai',
      subtitle: 'Katalog pegawai, pencarian NIK & peran',
      icon: Users,
      badge: totalCount > 0 ? `${totalCount} Pegawai` : undefined,
    },
    {
      id: 'create',
      label: '2. Pendaftaran Akun Baru',
      subtitle: 'Buat akun pegawai baru & level akses',
      icon: UserPlus,
    },
    {
      id: 'rbac',
      label: '3. Struktur Level Akses (L0 - L3)',
      subtitle: 'Direksi (L1), Admin (L0), Manager (L2), Staff (L3)',
      icon: Shield,
    },
    {
      id: 'all',
      label: 'Semua Tampilan',
      subtitle: 'Tampilkan seluruh panel administrasi',
      icon: Filter,
    },
  ];

  const activeSubFeature = useAppStore((state) => state.activeSubFeature?.users);

  // When no feature is selected yet, render simple selection menu hub (matches client reference screenshot 1)
  if (!activeSubFeature && !hideHeader) {
    const hubItems: ModuleFeatureHubItem[] = [
      {
        id: 'list',
        label: 'Daftar Akun Pegawai & Audit Akses RBAC',
        subtitle: `Tabel seluruh akun staf & manager, level hak akses (L0 - L3) dan status sesi (${users.length} Pegawai)`,
        icon: Users,
        iconColor: 'text-purple-600',
        badge: `${users.length} Akun`,
        badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
        onClick: () => appStore.setActiveSubFeature('users', 'list'),
      },
      {
        id: 'new_user',
        label: 'Pendaftaran Akun Pegawai Baru (Registrasi)',
        subtitle: 'Penerbitan NIK, username login, password sementara & penetapan peran departemen',
        icon: UserPlus,
        iconColor: 'text-blue-600',
        badge: 'Input Baru',
        badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
        onClick: () => {
          setIsFormOpen(true);
          appStore.setActiveSubFeature('users', 'new_user');
        },
      },
    ];

    return (
      <ModuleFeatureHub
        moduleCode="Admin & RBAC"
        moduleName="MANAJEMEN PENGGUNA & RBAC"
        moduleDescription="Pusat administrasi akun pegawai PT ST. Morita Industries, penugasan tingkatan peran (Level 0 - Level 3), dan audit keamanan akses."
        headerBgColor="bg-purple-700"
        items={hubItems}
        onBackToHome={() => appStore.setActiveModule('home')}
      />
    );
  }

  const currentTab = activeSubFeature === 'new_user' ? 'create' : 'list';

  const getRawEmp = (u: UserProfile) =>
    apiUsers.find((x) => String(x.id) === String(u.id)) || {};

  const getHasAccount = (u: UserProfile): boolean => {
    const raw = getRawEmp(u);
    if (typeof raw.hasAccount === 'boolean') return raw.hasAccount;
    if (typeof raw.has_account === 'boolean') return raw.has_account;
    return Boolean(raw.username || raw.keycloakUserId || raw.keycloak_user_id || raw.userId || raw.user_id);
  };

  const getUsername = (u: UserProfile): string => {
    const raw = getRawEmp(u);
    return raw.username || '';
  };

  const getContractDaysRemaining = (u: UserProfile): number | null => {
    const raw = getRawEmp(u);
    const val = raw.contractDaysRemaining ?? raw.contract_days_remaining;
    return typeof val === 'number' ? val : null;
  };

  const renderContractDaysPill = (days: number | null) => {
    if (days === null) return null;
    const cls =
      days <= 14
        ? 'bg-rose-100 text-rose-700 border-rose-200'
        : days <= 30
          ? 'bg-amber-100 text-amber-700 border-amber-200'
          : 'bg-emerald-100 text-emerald-700 border-emerald-200';
    const label = days < 0 ? `Habis ${Math.abs(days)}h` : days === 0 ? 'Habis Hari Ini' : `Sisa ${days}h`;
    return (
      <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${cls}`}>
        {label}
      </span>
    );
  };

  const renderAccountStatusBadge = (u: UserProfile) => {
    const hasAcc = getHasAccount(u);
    const uname = getUsername(u);
    if (hasAcc) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
          {uname ? `Aktif (@${uname})` : 'Aktif'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
        Tanpa Akun
      </span>
    );
  };

  const renderEmployeeActions = (user: UserProfile) => {
    const hasAcc = getHasAccount(user);
    return (
      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={() => {
            const fullData = apiUsers.find((u) => String(u.id) === String(user.id)) || user;
            setViewUserDetail(fullData);
          }}
          className="p-1.5 rounded-lg border border-sky-200 text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
          title="Lihat Detail Lengkap & Dokumen"
        >
          <Eye className="w-4 h-4" />
        </button>

        {isAuthorized && (
          <button
            onClick={() => handleSuspend(user.id, user.status, user.name)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              user.status === 'ACTIVE'
                ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
            }`}
            title={user.status === 'ACTIVE' ? t.actionSuspend : t.actionActivate}
          >
            {user.status === 'ACTIVE' ? (
              <UserX className="w-4 h-4" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
          </button>
        )}

        {isAuthorized && (
          <button
            onClick={() => handleEdit(user)}
            className="p-1.5 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
            title="Edit Data Pegawai"
          >
            <Pencil className="w-4 h-4" />
          </button>
        )}

        {isAuthorized && (
          <button
            onClick={() => handleDelete(user.id, user.name)}
            className="p-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
            title="Hapus Pegawai"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}

        {isAuthorized && !hasAcc && (
          <button
            type="button"
            onClick={() => openInlineProvision(user)}
            className={`px-2 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              inlineProvisionUserId === String(user.id)
                ? 'bg-blue-600 text-white border-blue-600'
                : 'border-blue-200 text-blue-700 hover:bg-blue-50'
            }`}
            title="Buat Akun Login ERP"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ Buat Akun</span>
          </button>
        )}

        {isAuthorized && hasAcc && (
          <button
            type="button"
            onClick={() => openInlineAccess(user)}
            className={`px-2 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              inlineAccessUserId === String(user.id)
                ? 'bg-violet-600 text-white border-violet-600'
                : 'border-violet-200 text-violet-700 hover:bg-violet-50'
            }`}
            title="Atur Akses & Role"
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Akses</span>
          </button>
        )}

        {isAuthorized && hasAcc && (
          <button
            onClick={() => {
              const tempPass = prompt(`Masukkan password sementara untuk ${user.name}:`);
              if (tempPass) {
                resetPasswordApi(user.id, tempPass)
                  .then(() =>
                    toast.success(`Password sementara untuk ${user.name} berhasil diatur.`)
                  )
                  .catch((err) => {
                    if (isNoLoginAccountError(err)) {
                      toast.error("Karyawan belum punya akun, klik '+ Buat Akun Login' terlebih dahulu.");
                    } else {
                      toast.error(`Gagal mengatur password: ${err?.response?.data?.message || err?.message}`);
                    }
                  });
              }
            }}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title={t.actionReset}
          >
            <Key className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  };

  const employeeExcelDataColumns: ExcelColumn<UserProfile>[] = [
    {
      key: 'nik',
      header: 'NIK',
      mono: true,
      getValue: (u) => u.nik || '-',
    },
    {
      key: 'name',
      header: 'Nama Lengkap',
      minWidth: 'min-w-[180px]',
      getValue: (u) => u.name || '-',
    },
    {
      key: 'email',
      header: 'Email',
      getValue: (u) => u.email || '-',
    },
    {
      key: 'phone',
      header: 'No. Telepon',
      mono: true,
      getValue: (u) => getRawEmp(u).phoneNumber || '-',
    },
    {
      key: 'department',
      header: 'Departemen',
      getValue: (u) => findOptionLabel(departments, u.department) || u.department || '-',
    },
    {
      key: 'plantLocation',
      header: 'Lokasi',
      getValue: (u) => u.plantLocation || '-',
    },
    {
      key: 'employmentStatus',
      header: 'Status Kerja',
      align: 'center',
      getValue: (u) => {
        if (u.employmentStatus === 'DAILY') return 'Harian';
        return findOptionLabel(employmentStatuses, u.employmentStatus) || u.employmentStatus || '-';
      },
      render: (u) => {
        const label =
          u.employmentStatus === 'DAILY'
            ? 'Harian'
            : findOptionLabel(employmentStatuses, u.employmentStatus) || u.employmentStatus || '-';
        const days = u.employmentStatus === 'CONTRACT' ? getContractDaysRemaining(u) : null;
        return (
          <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
            <span className="font-semibold">{label}</span>
            {renderContractDaysPill(days)}
          </div>
        );
      },
    },
    {
      key: 'contractPeriod',
      header: 'Periode Kontrak',
      mono: true,
      getValue: (u) => {
        const raw = getRawEmp(u);
        const start = String(raw.contractStartDate || raw.contract_start_date || '').slice(0, 10);
        const end = String(raw.contractEndDate || raw.contract_end_date || '').slice(0, 10);
        if (!start && !end) return '-';
        return `${start || '?'} s/d ${end || '?'}`;
      },
    },
    {
      key: 'contractExtensionCount',
      header: 'Perpanjangan Kontrak',
      align: 'center',
      getValue: (u) => {
        if (u.employmentStatus !== 'CONTRACT') return '-';
        const raw = getRawEmp(u);
        const ext = raw.contractExtensionCount ?? raw.contract_extension_count;
        if (ext === undefined || ext === null) return '-';
        return Number(ext) === 0 ? 'Kontrak Awal (0x)' : `${ext}x`;
      },
    },
    {
      key: 'bloodType',
      header: 'Gol. Darah',
      align: 'center',
      getValue: (u) => {
        const raw = getRawEmp(u);
        return raw.bloodType || raw.blood_type || '-';
      },
    },
    {
      key: 'maritalAndFamily',
      header: 'Status Nikah / Ibu Kandung',
      getValue: (u) => {
        const raw = getRawEmp(u);
        const marital = String(raw.maritalStatus || raw.marital_status || '').toUpperCase();
        const spouse = raw.spouseName || raw.spouse_name || '';
        const mother = raw.motherName || raw.mother_name || '';
        if (marital === 'MARRIED') return spouse ? `Nikah (${spouse})` : 'Nikah';
        if (marital === 'SINGLE') return mother ? `Single • Ibu: ${mother}` : 'Single';
        return mother ? `Ibu: ${mother}` : '-';
      },
    },
    {
      key: 'joinDate',
      header: 'Tgl Bergabung',
      mono: true,
      getValue: (u) => {
        const raw = getRawEmp(u);
        return raw.joinDate || raw.join_date || '-';
      },
    },
    {
      key: 'userLevel',
      header: 'Level RBAC',
      getValue: (u) =>
        u.userLevel ? findOptionLabel(userLevels, u.userLevel) : `Level ${u.tier}`,
      render: (u) => {
        const tierMeta = getTierBadge(u.tier);
        return u.userLevel ? (
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${getBadgeClass(
              findOptionBadge(userLevels, u.userLevel)
            )}`}
          >
            {findOptionLabel(userLevels, u.userLevel)}
          </span>
        ) : (
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${tierMeta.badgeClass}`}>
            {tierMeta.pillText} • Level {u.tier}
          </span>
        );
      },
    },
    {
      key: 'role',
      header: 'Peran Fungsional',
      getValue: (u) => ROLE_DEFINITIONS[u.role]?.label || u.role || '-',
    },
    {
      key: 'departmentAccess',
      header: 'Akses Divisi',
      getValue: (u) => {
        const raw = getRawEmp(u);
        const arr = raw.departmentAccess || raw.allowedDivisions || [];
        return Array.isArray(arr) && arr.length > 0 ? arr.join(', ') : u.department || '-';
      },
    },
    {
      key: 'status',
      header: 'Status Akun',
      align: 'center',
      getValue: (u) => {
        const hasAcc = getHasAccount(u);
        const uname = getUsername(u);
        return hasAcc ? (uname ? `Aktif (@${uname})` : 'Aktif') : 'Tanpa Akun';
      },
      render: (u) => renderAccountStatusBadge(u),
    },
  ];

  const employeeExcelColumns: ExcelColumn<UserProfile>[] = [
    ...employeeExcelDataColumns,
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      getValue: () => '',
      render: (u) => renderEmployeeActions(u),
    },
  ];

  const inlineAccessTargetUser = inlineAccessUserId
    ? filteredUsers.find((u) => String(u.id) === inlineAccessUserId) ||
      users.find((u) => String(u.id) === inlineAccessUserId) ||
      null
    : null;
  const inlineProvisionTargetUser = inlineProvisionUserId
    ? filteredUsers.find((u) => String(u.id) === inlineProvisionUserId) ||
      users.find((u) => String(u.id) === inlineProvisionUserId) ||
      null
    : null;

  return (
    <div className="space-y-6">
      {/* Senior-Friendly Header with Option Buttons */}
      {!hideHeader && (
        <ModulePageHeader
          moduleCode="Admin & RBAC"
          title={t.title}
          description={t.desc}
          badgeColor="bg-blue-50 text-blue-800 border-blue-200"
          options={options}
          activeOption={currentTab}
          onSelectOption={(opt) => {
            if (opt === 'create') {
              setIsFormOpen(true);
              appStore.setActiveSubFeature('users', 'new_user');
            } else {
              appStore.setActiveSubFeature('users', 'list');
            }
          }}
          onBackToMenu={() => appStore.setActiveSubFeature('users', null)}
          menuName="Pengguna"
          actionButtons={
            isAuthorized && (
              <button
                id="open-create-user-btn"
                onClick={() => {
                  const nextState = !isFormOpen;
                  setIsFormOpen(nextState);
                  if (nextState) setActiveOption('create');
                }}
                className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-base font-extrabold shadow-sm flex items-center gap-2.5 transition-all cursor-pointer"
              >
                {isFormOpen ? <X className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                <span>{isFormOpen ? t.btnFormClose : t.btnFormOpen}</span>
              </button>
            )
          }
        />
      )}

      {/* Success Notification Alert */}
      {formSuccessMessage && (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-300 text-emerald-950 flex items-start gap-3.5 shadow-xs">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
          <div className="text-sm sm:text-base">
            <div className="font-black">{t.msgSuccess}</div>
            <div className="font-semibold text-emerald-800 mt-0.5">{formSuccessMessage}</div>
          </div>
        </div>
      )}

      {/* Access Restriction Notice if user cannot manage accounts */}
      {!isAuthorized && (
        <div className="p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-sm sm:text-base flex items-center gap-3.5">
          <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0" />
          <div>
            <span className="font-black">{t.msgLimitMode}</span> {t.msgLimitDesc}{' '}
            <span className="font-black underline">{currentUser.name}</span> ({ROLE_DEFINITIONS[currentUser.role]?.label || currentUser.role}). {t.msgLimitRole}
          </div>
        </div>
      )}

      {/* ─── OPTION 3: STRUKTUR TINGKATAN RBAC (L0 - L3) ─── */}
      {(activeOption === 'rbac' || activeOption === 'all') && (
        <div className="p-6 sm:p-8 rounded-3xl border-2 border-indigo-200 bg-white shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-slate-100 pb-4">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-indigo-700">
                Arsitektur Keamanan ERP ST-Morita
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-1 flex items-center gap-2.5">
                <Shield className="w-7 h-7 text-indigo-600" />
                <span>Struktur Tingkatan Peran & Hak Akses (Level 0 - Level 3)</span>
              </h2>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-slate-500">
              Standar ISO 9001:2015 & Audit Trail Terproteksi
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border-2 border-purple-200 bg-purple-50/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-purple-600 text-white text-xs font-black">
                  LEVEL 0
                </span>
                <span className="text-sm font-black text-purple-900">
                  {l0Count} Akun
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-slate-900">
                Super Admin IT
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Akses penuh semua database, pembuatan akun karyawan, audit log, konfigurasi sistem ERP & bypass darurat.
              </p>
            </div>

            <div className="p-5 rounded-2xl border-2 border-amber-200 bg-amber-50/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-amber-600 text-white text-xs font-black">
                  LEVEL 1
                </span>
                <span className="text-sm font-black text-amber-900">
                  {l1Count} Akun
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-slate-900">
                Direksi & C-Level
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Melihat seluruh laporan keuangan laba/rugi, HPP unit, analitik performa eksekutif dan persetujuan pengadaan strategis.
              </p>
            </div>

            <div className="p-5 rounded-2xl border-2 border-blue-200 bg-blue-50/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-blue-600 text-white text-xs font-black">
                  LEVEL 2
                </span>
                <span className="text-sm font-black text-blue-900">
                  {l2Count} Akun
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-slate-900">
                Manager Departemen
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Persetujuan DO Finance, release QC batch hold, approval pengadaan EXIM, otorisasi armada & cuti staf HRD.
              </p>
            </div>

            <div className="p-5 rounded-2xl border-2 border-slate-300 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-slate-700 text-white text-xs font-black">
                  LEVEL 3
                </span>
                <span className="text-sm font-black text-slate-900">
                  {l3Count} Akun
                </span>
              </div>
              <div className="text-base sm:text-lg font-black text-slate-900">
                Staff & Operator Lapangan
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Input data pesanan, cetak label barcode Zebra, scan QR barcode gudang, check-in GPS sales outdoor & presensi shift.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Tambah Karyawan Baru (17 field + upload dokumen Cara A) */}
      {(isFormOpen || activeOption === 'create') && isAuthorized && (
        <EmployeeFormModal
          mode="create"
          canViewSensitive={canViewSensitive}
          onClose={() => { setIsFormOpen(false); setActiveOption('list'); }}
          onSaved={(msg) => {
            setIsFormOpen(false); setActiveOption('list');
            setFormSuccessMessage(msg); refreshAll();
            setTimeout(() => setFormSuccessMessage(''), 8000);
          }}
        />
      )}

      {/* ─── OPTION 1 / LIST: DAFTAR AKUN PEGAWAI ─── */}
      {(activeOption === 'list' || activeOption === 'all') && (
        <div className="space-y-4">
          {/* STATISTIK DATABASE KARYAWAN */}
          <div className="space-y-3">
            {/* Ringkasan Utama */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => {
                  setEmploymentStatusFilter('ALL');
                  setStatusFilter('ACTIVE');
                  setHasAccountFilter('ALL');
                  setCurrentPage(1);
                }}
                className={`text-left p-4 rounded-2xl bg-white border transition-all shadow-xs hover:border-emerald-300 ${
                  employmentStatusFilter === 'ALL' && hasAccountFilter === 'ALL' && statusFilter === 'ACTIVE'
                    ? 'border-emerald-400 ring-2 ring-emerald-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Karyawan Aktif
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-black text-slate-900">{activeCount}</span>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    {totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0}% aktif
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Dari total {totalCount} karyawan terdaftar
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEmploymentStatusFilter('ALL');
                  setStatusFilter('ALL');
                  setHasAccountFilter('ALL');
                  setCurrentPage(1);
                }}
                className={`text-left p-4 rounded-2xl bg-white border transition-all shadow-xs hover:border-blue-300 ${
                  employmentStatusFilter === 'ALL' && hasAccountFilter === 'ALL' && statusFilter === 'ALL'
                    ? 'border-blue-400 ring-2 ring-blue-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Total Database Karyawan
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-black text-slate-900">{totalCount}</span>
                  <span className="text-xs font-semibold text-slate-500">Orang</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {activeCount} aktif &middot; {resignedCount} resign / non-aktif
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHasAccountFilter((prev) => (prev === 'true' ? 'ALL' : 'true'));
                  setCurrentPage(1);
                }}
                className={`text-left p-4 rounded-2xl bg-white border transition-all shadow-xs hover:border-violet-300 ${
                  hasAccountFilter === 'true'
                    ? 'border-violet-400 ring-2 ring-violet-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Akun Login ERP
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                    <Key className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-black text-slate-900">{withAccountCount}</span>
                  <span className="text-xs font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-full">
                    Punya Akun
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {withoutAccountCount} karyawan tanpa akun login
                </p>
              </button>
            </div>

            {/* Rincian Berdasarkan Status Kepegawaian (Klik untuk filter cepat) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {(
                [
                  {
                    key: 'PERMANENT' as const,
                    label: 'Tetap (PKWTT)',
                    count: permanentCount,
                    dot: 'bg-emerald-500',
                    bar: 'bg-emerald-500',
                    activeBorder: 'border-emerald-400 ring-2 ring-emerald-100 bg-emerald-50/40',
                    badgeText: 'text-emerald-700',
                  },
                  {
                    key: 'CONTRACT' as const,
                    label: 'Kontrak (PKWT)',
                    count: contractCount,
                    dot: 'bg-amber-500',
                    bar: 'bg-amber-500',
                    activeBorder: 'border-amber-400 ring-2 ring-amber-100 bg-amber-50/40',
                    badgeText: 'text-amber-700',
                  },
                  {
                    key: 'DAILY' as const,
                    label: 'Harian',
                    count: dailyCount,
                    dot: 'bg-sky-500',
                    bar: 'bg-sky-500',
                    activeBorder: 'border-sky-400 ring-2 ring-sky-100 bg-sky-50/40',
                    badgeText: 'text-sky-700',
                  },
                  {
                    key: 'PROBATION' as const,
                    label: 'Probation',
                    count: probationCount,
                    dot: 'bg-indigo-500',
                    bar: 'bg-indigo-500',
                    activeBorder: 'border-indigo-400 ring-2 ring-indigo-100 bg-indigo-50/40',
                    badgeText: 'text-indigo-700',
                  },
                  {
                    key: 'INTERNSHIP' as const,
                    label: 'Magang',
                    count: internshipCount,
                    dot: 'bg-violet-500',
                    bar: 'bg-violet-500',
                    activeBorder: 'border-violet-400 ring-2 ring-violet-100 bg-violet-50/40',
                    badgeText: 'text-violet-700',
                  },
                  {
                    key: 'RESIGNED' as const,
                    label: 'Resign',
                    count: resignedCount,
                    dot: 'bg-rose-500',
                    bar: 'bg-rose-500',
                    activeBorder: 'border-rose-400 ring-2 ring-rose-100 bg-rose-50/40',
                    badgeText: 'text-rose-700',
                  },
                ]
              ).map((item) => {
                const isSelected = employmentStatusFilter === item.key;
                const pct = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setEmploymentStatusFilter((prev) => (prev === item.key ? 'ALL' : item.key));
                      setCurrentPage(1);
                    }}
                    title={`Filter status ${item.label}`}
                    className={`text-left p-3 rounded-xl border transition-all bg-white hover:border-slate-300 ${
                      isSelected ? item.activeBorder : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 truncate">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${item.dot}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className={`text-[10px] font-bold shrink-0 ${item.badgeText}`}>
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between">
                      <span className="text-xl font-black text-slate-900">{item.count}</span>
                      {item.key === 'CONTRACT' && expiringContracts.length > 0 ? (
                        <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-full">
                          {expiringContracts.length} segera habis
                        </span>
                      ) : isSelected ? (
                        <span className={`text-[10px] font-bold ${item.badgeText}`}>Aktif</span>
                      ) : null}
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${item.bar}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ALERT KONTRAK PKWT SEGERA BERAKHIR / HABIS (<= 30 HARI) */}
          {expiringContracts.length > 0 && (
            <div
              className={`rounded-2xl border p-4 shadow-xs space-y-3 ${
                urgentContractCount > 0
                  ? 'bg-rose-50/80 border-rose-200'
                  : 'bg-amber-50/80 border-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      urgentContractCount > 0
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4
                        className={`text-sm font-black ${
                          urgentContractCount > 0 ? 'text-rose-900' : 'text-amber-900'
                        }`}
                      >
                        Peringatan Masa Kontrak PKWT
                      </h4>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          urgentContractCount > 0
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {expiringContracts.length} Karyawan (&le; 30 Hari)
                      </span>
                      {urgentContractCount > 0 && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                          {urgentContractCount} Kritis / Lewat
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs mt-0.5 ${
                        urgentContractCount > 0 ? 'text-rose-800/90' : 'text-amber-800/90'
                      }`}
                    >
                      Segera lakukan evaluasi, perpanjangan kontrak PKWT, atau pengangkatan karyawan tetap sebelum masa kontrak berakhir.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEmploymentStatusFilter('CONTRACT');
                      setCurrentPage(1);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Filter Semua Kontrak
                  </button>
                  {expiringContracts.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllExpiringContracts((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                        urgentContractCount > 0
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-amber-600 text-white hover:bg-amber-700'
                      }`}
                    >
                      {showAllExpiringContracts
                        ? 'Tampilkan Ringkas'
                        : `Lihat Semua (${expiringContracts.length})`}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(showAllExpiringContracts
                  ? expiringContracts
                  : expiringContracts.slice(0, 3)
                ).map((item) => {
                  const days = item.daysLeft ?? 0;
                  const isExpired = days < 0;
                  const isCritical = days >= 0 && days <= 7;
                  const badgeClass = isExpired
                    ? 'bg-rose-600 text-white'
                    : isCritical
                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                      : 'bg-amber-100 text-amber-800 border border-amber-300';
                  const badgeText = isExpired
                    ? `Lewat ${Math.abs(days)} hari`
                    : days === 0
                      ? 'Berakhir hari ini'
                      : `Sisa ${days} hari`;

                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-white border border-slate-200/90 flex items-center justify-between gap-2.5 shadow-2xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-black text-slate-900 truncate">
                            {item.name}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${badgeClass}`}>
                            {badgeText}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono font-semibold text-slate-600">{item.nik}</span>
                          <span>&middot;</span>
                          <span className="truncate">{item.department}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>
                            Berakhir: <strong className="text-slate-700">{item.endDate || '-'}</strong>
                          </span>
                          {item.extensionCount > 0 && (
                            <span className="text-[10px] font-semibold text-slate-500">
                              (Perpanjang ke-{item.extensionCount})
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setViewUserDetail(item.raw)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shrink-0 transition-colors"
                      >
                        Detail / Perpanjang
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SEARCH & FILTERS BAR - Responsif & Anti-Terpotong */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder={t.searchPlc}
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 outline-none transition-all"
                />
              </div>

              <select
                value={selectedDeptFilter}
                onChange={(e) => {
                  setSelectedDeptFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold rounded-xl px-3 py-2 focus:border-blue-600 focus:bg-white outline-none w-full sm:w-auto min-w-[155px] transition-all cursor-pointer"
              >
                <option value="ALL">Semua Divisi</option>
                {departments.map((d: any) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>

              <select
                value={employmentStatusFilter}
                onChange={(e) => {
                  setEmploymentStatusFilter(e.target.value as any);
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold rounded-xl px-3 py-2 focus:border-blue-600 focus:bg-white outline-none w-full sm:w-auto min-w-[150px] transition-all cursor-pointer"
              >
                <option value="ALL">Semua Status Kerja</option>
                <option value="PERMANENT">Tetap (PKWTT)</option>
                <option value="CONTRACT">Kontrak (PKWT)</option>
                <option value="DAILY">Harian</option>
                <option value="PROBATION">Probation</option>
                <option value="INTERNSHIP">Magang</option>
                <option value="RESIGNED">Resign</option>
              </select>

              <select
                value={hasAccountFilter}
                onChange={(e) => {
                  setHasAccountFilter(e.target.value as 'ALL' | 'true' | 'false');
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold rounded-xl px-3 py-2 focus:border-blue-600 focus:bg-white outline-none w-full sm:w-auto min-w-[140px] transition-all cursor-pointer"
              >
                <option value="ALL">Semua Akun</option>
                <option value="true">Punya Akun ERP</option>
                <option value="false">Tanpa Akun</option>
              </select>

              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold rounded-xl px-3 py-2 focus:border-blue-600 focus:bg-white outline-none w-full sm:w-auto transition-all cursor-pointer"
              >
                <option value="name_asc">Urutkan: Nama (A-Z)</option>
                <option value="name_desc">Urutkan: Nama (Z-A)</option>
                <option value="date_desc">Bergabung Terbaru</option>
                <option value="date_asc">Bergabung Terlama</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ExcelViewToggle
                value={tableStyle}
                onChange={setTableStyle}
                onExport={() =>
                  exportExcelCsv(
                    'database-karyawan-st-morita',
                    employeeExcelDataColumns,
                    filteredUsers
                  )
                }
                exportDisabled={filteredUsers.length === 0}
              />

              {isAuthorized && (
                <button
                  onClick={() => {
                    setEditingUserId(null);
                    setIsFormOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm flex items-center gap-2 shadow-xs transition-all cursor-pointer shrink-0 justify-center"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Tambah Karyawan</span>
                </button>
              )}
            </div>
          </div>

          {tableStyle === 'excel' ? (
            <ExcelSpreadsheetTable
              title="Database Karyawan & Akun Pegawai — Tampilan Excel"
              subtitle="Klik baris untuk melihat detail lengkap & dokumen • Geser horizontal untuk melihat seluruh kolom"
              columns={employeeExcelColumns}
              rows={filteredUsers}
              rowKey={(u) => u.id}
              isLoading={isLoadingEmployees}
              emptyText={t.emptyTable}
              onRowClick={(user) => {
                const fullData = apiUsers.find((u) => String(u.id) === String(user.id)) || user;
                setViewUserDetail(fullData);
              }}
              pagination={{
                page: currentPage,
                totalPages,
                totalItems: totalCount,
                unitLabel: 'pegawai',
                onPrev: () => setCurrentPage((p) => Math.max(1, p - 1)),
                onNext: () => setCurrentPage((p) => Math.min(totalPages, p + 1)),
              }}
            />
          ) : (
          /* REGISTERED EMPLOYEES TABLE */
          <div className="rounded-xl bg-white border border-slate-300 shadow-xs overflow-hidden flex flex-col">
            <div className="overflow-auto max-h-[65vh]">
              <table className="w-full text-left text-sm relative border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs shadow-xs border-b border-slate-300">
                  <tr className="text-slate-700 font-bold text-xs uppercase tracking-wider">
                    <th className="py-3 px-4 border-r border-slate-200">{t.colEmp}</th>
                    <th className="py-3 px-4 border-r border-slate-200">{t.colDept}</th>
                    <th className="py-3 px-4 border-r border-slate-200">{t.colRole}</th>
                    <th className="py-3 px-4 text-right">{t.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        {t.emptyTable}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const tierMeta = getTierBadge(user.tier);
                      const isCurrent = currentUser.id === user.id;

                      return (
                        <tr
                          key={user.id}
                          className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${
                            isCurrent ? 'bg-blue-50/40' : ''
                          }`}
                          onClick={() => {
                            const fullData = apiUsers.find(u => String(u.id) === String(user.id)) || user;
                            setViewUserDetail(fullData);
                          }}
                          title="Klik baris untuk melihat detail lengkap & dokumen karyawan"
                        >
                          {/* Name, NIK, Photo */}
                          <td className="py-3.5 px-4 border-r border-slate-200">
                            <div className="flex items-center gap-3">
                              <img
                                src={user.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=random`}
                                alt={user.name}
                                className="w-8 h-8 rounded-lg object-cover ring-1 ring-slate-200 shrink-0"
                              />
                              <div>
                                <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                                  <span>{user.name}</span>
                                  {isCurrent && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-blue-100 text-blue-900 font-bold uppercase">
                                      {t.activeSession}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-mono text-slate-500 flex items-center gap-1.5 mt-0.5">
                                  <span className="font-medium text-slate-600">{user.nik}</span>
                                  <span>&bull;</span>
                                  <span>{user.email}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Department & Location */}
                          <td className="py-3.5 px-4 border-r border-slate-200">
                            <div className="font-semibold text-slate-800 text-sm">
                              {findOptionLabel(departments, user.department) || user.department}
                            </div>
                            <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{user.plantLocation}</span>
                              {user.employmentStatus && (
                                <>
                                  <span>&bull;</span>
                                  <span className="font-semibold text-slate-600">
                                    {user.employmentStatus === 'DAILY'
                                      ? 'Harian'
                                      : findOptionLabel(employmentStatuses, user.employmentStatus) || user.employmentStatus}
                                  </span>
                                </>
                              )}
                              {user.employmentStatus === 'CONTRACT' &&
                                renderContractDaysPill(getContractDaysRemaining(user))}
                            </div>
                          </td>

                          {/* Role, Tier & Account Status Badge */}
                          <td className="py-3.5 px-4 border-r border-slate-200">
                            <div className="flex flex-col gap-1 items-start">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {renderAccountStatusBadge(user)}
                                {getHasAccount(user) &&
                                  (user.userLevel ? (
                                    <span
                                      className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${getBadgeClass(findOptionBadge(userLevels, user.userLevel))}`}
                                      title={findOptionDescription(userLevels, user.userLevel)}
                                    >
                                      {findOptionLabel(userLevels, user.userLevel)}
                                    </span>
                                  ) : (
                                    <span
                                      className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${tierMeta.badgeClass}`}
                                    >
                                      {tierMeta.pillText} &bull; Level {user.tier}
                                    </span>
                                  ))}
                              </div>
                              {getHasAccount(user) && (
                                <span className="text-xs text-slate-500 font-medium">
                                  {ROLE_DEFINITIONS[user.role]?.label || user.role}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                            {renderEmployeeActions(user)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
          </table>
        </div>
        {/* KONTROL PAGINATION USER MANAGEMENT */}
        <div className="flex flex-wrap justify-between items-center px-4 py-2.5 bg-slate-50 border-t border-slate-200 gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-600 font-semibold">
              Halaman {currentPage} dari {totalPages}
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="text-xs font-semibold border border-slate-200 rounded-lg bg-white px-2.5 py-1 text-slate-800 outline-none focus:border-blue-600 transition-colors cursor-pointer"
            >
              <option value={10}>10 Baris per Halaman</option>
              <option value={20}>20 Baris per Halaman</option>
              <option value={50}>50 Baris per Halaman</option>
              <option value={100}>100 Baris per Halaman</option>
            </select>
          </div>
          <div className="flex gap-1.5">
            <button 
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              className="px-3 py-1 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
            >
              &larr; Sebelumnya
            </button>
            <button 
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(p => p + 1)}
              className="px-3 py-1 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
            >
              Selanjutnya &rarr;
            </button>
          </div>
        </div>
      </div>
          )}
    </div>
  )}

      {/* MODAL: Atur Akses & Role */}
      <ActionModal
        open={Boolean(isAuthorized && inlineAccessTargetUser)}
        onClose={() => setInlineAccessUserId(null)}
        title={`Atur Akses & Role — ${inlineAccessTargetUser?.name || ''}`}
        subtitle={
          inlineAccessTargetUser
            ? `${inlineAccessTargetUser.nik} • ${inlineAccessTargetUser.email}`
            : undefined
        }
        icon={
          <div className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
        }
        maxWidthClass="max-w-2xl"
        footer={
          inlineAccessTargetUser && (
            <>
              <button
                type="button"
                onClick={() => setInlineAccessUserId(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={inlineAccessSaving}
                onClick={() =>
                  handleSaveInlineAccess(inlineAccessTargetUser.id, inlineAccessTargetUser.name)
                }
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {inlineAccessSaving ? 'Menyimpan...' : 'Simpan Akses & Role'}
              </button>
            </>
          )
        }
      >
        {inlineAccessTargetUser && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="font-semibold text-slate-700">Status Aktivasi Akun Login</span>
              <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inlineAccessForm.isActive}
                  onChange={(e) =>
                    setInlineAccessForm({ ...inlineAccessForm, isActive: e.target.checked })
                  }
                  className="accent-emerald-600 w-4 h-4"
                />
                <span>Akun Login Aktif</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Level RBAC</span>
                <select
                  value={inlineAccessForm.userLevel}
                  onChange={(e) =>
                    setInlineAccessForm({ ...inlineAccessForm, userLevel: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {userLevels.map((lvl) => (
                    <option key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Departemen Utama</span>
                <select
                  value={inlineAccessForm.department}
                  onChange={(e) => {
                    const nextDept = e.target.value;
                    const oldDept = inlineAccessForm.department;
                    const nextAccess = Array.from(
                      new Set([
                        ...inlineAccessForm.departmentAccess.filter((d) => d !== oldDept),
                        nextDept,
                      ])
                    );
                    setInlineAccessForm({
                      ...inlineAccessForm,
                      department: nextDept,
                      departmentAccess: nextAccess,
                    });
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {departments.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Role</span>
                <select
                  value={inlineAccessForm.roleName}
                  onChange={(e) =>
                    setInlineAccessForm({ ...inlineAccessForm, roleName: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="">-- Default Role --</option>
                  {availableRoles.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="font-semibold text-slate-600 block">
                Akses Lintas Departemen (department_access):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {OFFICIAL_DIVISIONS.map((divCode) => {
                  const checked = inlineAccessForm.departmentAccess.includes(divCode);
                  return (
                    <label
                      key={divCode}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        checked
                          ? 'bg-violet-50 border-violet-300 text-violet-800'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? inlineAccessForm.departmentAccess.filter((d) => d !== divCode)
                            : [...inlineAccessForm.departmentAccess, divCode];
                          setInlineAccessForm({ ...inlineAccessForm, departmentAccess: next });
                        }}
                        className="accent-violet-600"
                      />
                      <span>{divCode}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </ActionModal>

      {/* MODAL: + Buat Akun Login ERP */}
      <ActionModal
        open={Boolean(isAuthorized && inlineProvisionTargetUser)}
        onClose={() => setInlineProvisionUserId(null)}
        title={`Buat Akun Login ERP — ${inlineProvisionTargetUser?.name || ''}`}
        subtitle={
          inlineProvisionTargetUser
            ? `${inlineProvisionTargetUser.nik} • ${
                findOptionLabel(departments, inlineProvisionTargetUser.department) ||
                inlineProvisionTargetUser.department
              }`
            : undefined
        }
        icon={
          <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
            <UserPlus className="w-4 h-4" />
          </div>
        }
        maxWidthClass="max-w-2xl"
        footer={
          inlineProvisionTargetUser && (
            <>
              <button
                type="button"
                onClick={() => setInlineProvisionUserId(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={inlineProvisionSaving}
                onClick={() =>
                  handleSaveInlineProvision(
                    inlineProvisionTargetUser.id,
                    inlineProvisionTargetUser.name
                  )
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {inlineProvisionSaving ? 'Membuat Akun...' : 'Buat Akun Login'}
              </button>
            </>
          )
        }
      >
        {inlineProvisionTargetUser && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Username *</span>
                <input
                  type="text"
                  value={inlineProvisionForm.username}
                  onChange={(e) =>
                    setInlineProvisionForm({ ...inlineProvisionForm, username: e.target.value })
                  }
                  placeholder="nama_karyawan"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Email *</span>
                <input
                  type="email"
                  value={inlineProvisionForm.email}
                  onChange={(e) =>
                    setInlineProvisionForm({ ...inlineProvisionForm, email: e.target.value })
                  }
                  placeholder="nama@stmorita.co.id"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Password Sementara *</span>
                <input
                  type="text"
                  value={inlineProvisionForm.password}
                  onChange={(e) =>
                    setInlineProvisionForm({ ...inlineProvisionForm, password: e.target.value })
                  }
                  placeholder="Min. 8 karakter"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Level RBAC *</span>
                <select
                  value={inlineProvisionForm.userLevel}
                  onChange={(e) =>
                    setInlineProvisionForm({ ...inlineProvisionForm, userLevel: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {userLevels.map((lvl) => (
                    <option key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="font-semibold text-slate-600 block">
                Akses Lintas Departemen (department_access):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {OFFICIAL_DIVISIONS.map((divCode) => {
                  const checked = inlineProvisionForm.departmentAccess.includes(divCode);
                  return (
                    <label
                      key={divCode}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        checked
                          ? 'bg-blue-50 border-blue-300 text-blue-800'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? inlineProvisionForm.departmentAccess.filter((d) => d !== divCode)
                            : [...inlineProvisionForm.departmentAccess, divCode];
                          setInlineProvisionForm({ ...inlineProvisionForm, departmentAccess: next });
                        }}
                        className="accent-blue-600"
                      />
                      <span>{divCode}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </ActionModal>

      {/* MODAL: Detail Karyawan (17 field + dokumen + upload Cara B) */}
      {viewUserDetail && (
        <EmployeeDetailModal
          employee={viewUserDetail}
          canViewSensitive={canViewSensitive}
          canManage={isAuthorized}
          onClose={() => setViewUserDetail(null)}
          onUpdated={() => refreshAll()}
        />
      )}

      {/* MODAL: Edit Karyawan */}
      {isEditModalOpen && editingUserId && (
        <EmployeeFormModal
          mode="edit"
          employeeId={editingUserId}
          employee={editingEmployee}
          canViewSensitive={canViewSensitive}
          onClose={() => { setIsEditModalOpen(false); setEditingUserId(null); setEditingEmployee(null); }}
          onSaved={(msg) => {
            setIsEditModalOpen(false); setEditingUserId(null); setEditingEmployee(null);
            setFormSuccessMessage(msg); refreshAll();
            setTimeout(() => setFormSuccessMessage(''), 8000);
          }}
        />
      )}

      {/* MODAL: Inspect Permissions Claims */}
      {inspectUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150">
            {/* Fixed Header */}
            <div className="px-6 py-4.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 shrink-0">
              <div className="flex items-center gap-3">
                <img
                  src={inspectUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(inspectUser.name)}&background=random`}
                  alt={inspectUser.name}
                  className="w-10 h-10 rounded-xl object-cover ring-1 ring-slate-200"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                    {inspectUser.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {inspectUser.nik} &bull; {inspectUser.department}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs font-bold px-3 py-1 rounded-full border ${getTierBadge(inspectUser.tier).badgeClass}`}
                >
                  Level {inspectUser.tier}
                </span>
                <button
                  onClick={() => setInspectUser(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Tutup Modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div>
                <CustomAccessMatrix
                  value={permissionsToMatrix(inspectUser.permissions, inspectUser.role, inspectUser.department)}
                  readOnly={true}
                  userLevel={inspectUser.userLevel}
                  department={inspectUser.department}
                />
              </div>

              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                  {t.modalTitle}
                </div>
                <div className="max-h-36 overflow-y-auto p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                  {inspectUser.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="text-xs font-mono px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
                <span className="font-bold text-slate-700 dark:text-slate-300">{t.modalDesc} </span>
                {ROLE_DEFINITIONS[inspectUser.role]?.description || t.modalDescDef}
              </div>
            </div>

            {/* Fixed Footer */}
            <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 shrink-0 flex items-center justify-end">
              <button
                onClick={() => setInspectUser(null)}
                className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-white transition-colors cursor-pointer"
              >
                {t.modalClose}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Client Standard Bottom Action Toolbar with prominent BACK Button ─── */}
      <ModuleViewFooter
        onBack={() => appStore.setActiveSubFeature('users', null)}
        backLabel="BACK (KEMBALI KE MENU PENGGUNA)"
        actions={
          isAuthorized && (
            <button
              onClick={() => {
                const nextState = !isFormOpen;
                setIsFormOpen(nextState);
              }}
              className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer shadow-xs"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isFormOpen ? 'Tutup Formulir' : 'Buat Akun Pegawai Baru'}</span>
            </button>
          )
        }
      />
    </div>
  );
};

