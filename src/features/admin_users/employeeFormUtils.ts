import type { EmployeeChildItem, EmployeeTrainingItem } from '../../types';
import type { CreateEmployeePayload } from '../../services/hrdService';

/**
 * Unified form state for Employee Create / Edit (17 field groups).
 */
export interface EmployeeFormState {
  nik: string;
  full_name: string;
  department: string;
  has_account: boolean;
  user_level: string;
  username: string;
  email: string;
  password: string;
  employment_status: string;
  contract_start_date: string;
  contract_end_date: string;
  contract_extension_count: number | '';
  identity_card_number: string;
  ktp_photo_url: string;
  kk_photo_url: string;
  npwp_number: string;
  npwp_photo_url: string;
  join_date: string;
  bpjs_kesehatan: string;
  bpjs_ketenagakerjaan: string;
  place_of_birth: string;
  date_of_birth: string;
  blood_type: string;
  religion: string;
  phone_number: string;
  address: string;
  emergency_contact_phone: string;
  emergency_contact_relationship: string;
  marital_status: 'SINGLE' | 'MARRIED';
  spouse_name: string;
  mother_name: string;
  children: EmployeeChildItem[];
  last_education: string;
  ijazah_photo_url: string;
  trainings: { name: string; organizer: string; year: number | ''; certificate_url: string }[];
  basic_salary: number | '';
  bank_name: string;
  bank_account_number: string;
}

export const todayIso = () => new Date().toISOString().split('T')[0];

export function createEmptyEmployeeForm(defaultDept = 'SALES'): EmployeeFormState {
  return {
    nik: `EMP-${new Date().getFullYear()}-001`,
    full_name: '',
    department: defaultDept,
    has_account: false,
    user_level: 'L3_STAFF',
    username: '',
    email: '',
    password: '',
    employment_status: 'PERMANENT',
    contract_start_date: '',
    contract_end_date: '',
    contract_extension_count: 0,
    identity_card_number: '',
    ktp_photo_url: '',
    kk_photo_url: '',
    npwp_number: '',
    npwp_photo_url: '',
    join_date: todayIso(),
    bpjs_kesehatan: '',
    bpjs_ketenagakerjaan: '',
    place_of_birth: '',
    date_of_birth: '',
    blood_type: '',
    religion: '',
    phone_number: '+62 ',
    address: '',
    emergency_contact_phone: '',
    emergency_contact_relationship: '',
    marital_status: 'SINGLE',
    spouse_name: '',
    mother_name: '',
    children: [],
    last_education: '',
    ijazah_photo_url: '',
    trainings: [],
    basic_salary: '',
    bank_name: '',
    bank_account_number: '',
  };
}

/** Reads a field from a raw API employee supporting both camelCase & snake_case */
export function pick<T = any>(emp: any, snake: string, camel?: string): T | undefined {
  if (!emp) return undefined;
  const c = camel || snake.replace(/_([a-z])/g, (_, g) => g.toUpperCase());
  const v = emp[snake] ?? emp[c];
  return v === null ? undefined : v;
}

export function normalizeTrainings(raw: any): EmployeeTrainingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((t: any) => ({
    name: String(t?.name ?? ''),
    organizer: String(t?.organizer ?? ''),
    year: Number(t?.year ?? 0),
    certificate_url: t?.certificate_url ?? t?.certificateUrl ?? '',
  }));
}

export function normalizeChildren(raw: any): EmployeeChildItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((c: any) => ({ name: String(c?.name ?? ''), age: Number(c?.age ?? 0) }));
}

/** Map raw API employee → form state (for Edit) */
export function employeeToFormState(emp: any): EmployeeFormState {
  const base = createEmptyEmployeeForm();
  const s = (snake: string) => String(pick(emp, snake) ?? '');
  const marital = s('marital_status').toUpperCase();
  return {
    ...base,
    nik: s('nik'),
    full_name: s('full_name') || String(emp?.name ?? ''),
    department: s('department') || base.department,
    has_account: Boolean(
      pick(emp, 'has_account') ??
        (s('username') || pick(emp, 'keycloak_user_id') || pick(emp, 'user_id') || pick(emp, 'create_account'))
    ),
    user_level: s('user_level') || 'L3_STAFF',
    username: s('username'),
    email: s('email'),
    password: '',
    employment_status: s('employment_status') || 'PERMANENT',
    contract_start_date: s('contract_start_date').slice(0, 10),
    contract_end_date: s('contract_end_date').slice(0, 10),
    contract_extension_count:
      pick<number>(emp, 'contract_extension_count') !== undefined
        ? Number(pick<number>(emp, 'contract_extension_count'))
        : 0,
    identity_card_number: s('identity_card_number'),
    ktp_photo_url: s('ktp_photo_url'),
    kk_photo_url: s('kk_photo_url'),
    npwp_number: s('npwp_number'),
    npwp_photo_url: s('npwp_photo_url'),
    join_date: (s('join_date') || todayIso()).slice(0, 10),
    bpjs_kesehatan: s('bpjs_kesehatan'),
    bpjs_ketenagakerjaan: s('bpjs_ketenagakerjaan'),
    place_of_birth: s('place_of_birth'),
    date_of_birth: s('date_of_birth').slice(0, 10),
    blood_type: s('blood_type'),
    religion: s('religion'),
    phone_number: s('phone_number'),
    address: s('address'),
    emergency_contact_phone: s('emergency_contact_phone'),
    emergency_contact_relationship: s('emergency_contact_relationship'),
    marital_status: marital === 'MARRIED' ? 'MARRIED' : 'SINGLE',
    spouse_name: s('spouse_name'),
    mother_name: s('mother_name'),
    children: normalizeChildren(emp?.children),
    last_education: s('last_education'),
    ijazah_photo_url: s('ijazah_photo_url'),
    trainings: normalizeTrainings(emp?.trainings).map((t) => ({
      name: t.name,
      organizer: t.organizer,
      year: t.year || '',
      certificate_url: t.certificate_url || '',
    })),
    basic_salary: (pick<number>(emp, 'basic_salary') as number) ?? '',
    bank_name: s('bank_name'),
    bank_account_number: s('bank_account_number'),
  };
}

const nullIfEmpty = (v: string) => (v && v.trim() ? v.trim() : null);

/** Map form state → backend payload (snake_case) */
export function formStateToPayload(
  f: EmployeeFormState,
  opts: { includeCredentials: boolean; includeSensitive: boolean; roleId?: string; permissions?: string[] }
): CreateEmployeePayload {
  const payload: CreateEmployeePayload = {
    nik: f.nik.trim(),
    full_name: f.full_name.trim(),
    department: f.department,
    has_account: f.has_account,
    user_level: f.has_account ? f.user_level : 'L3_STAFF',
    username: f.has_account ? nullIfEmpty(f.username) : null,
    email: nullIfEmpty(f.email),
    password: f.has_account && f.password ? f.password : undefined,
    employment_status: f.employment_status,
    contract_start_date: f.employment_status === 'CONTRACT' ? nullIfEmpty(f.contract_start_date) : null,
    contract_end_date: f.employment_status === 'CONTRACT' ? nullIfEmpty(f.contract_end_date) : null,
    contract_extension_count:
      f.employment_status === 'CONTRACT'
        ? Number(f.contract_extension_count === '' ? 0 : f.contract_extension_count)
        : null,
    identity_card_number: f.identity_card_number.trim(),
    ktp_photo_url: nullIfEmpty(f.ktp_photo_url),
    kk_photo_url: nullIfEmpty(f.kk_photo_url),
    npwp_number: nullIfEmpty(f.npwp_number),
    npwp_photo_url: nullIfEmpty(f.npwp_photo_url),
    join_date: (nullIfEmpty(f.join_date) ?? null) as any,
    bpjs_kesehatan: nullIfEmpty(f.bpjs_kesehatan),
    bpjs_ketenagakerjaan: nullIfEmpty(f.bpjs_ketenagakerjaan),
    place_of_birth: nullIfEmpty(f.place_of_birth),
    date_of_birth: nullIfEmpty(f.date_of_birth),
    blood_type: nullIfEmpty(f.blood_type),
    religion: nullIfEmpty(f.religion),
    phone_number: f.phone_number.trim(),
    address: nullIfEmpty(f.address),
    emergency_contact_phone: nullIfEmpty(f.emergency_contact_phone),
    emergency_contact_relationship: nullIfEmpty(f.emergency_contact_relationship),
    marital_status: f.marital_status,
    spouse_name: f.marital_status === 'MARRIED' ? nullIfEmpty(f.spouse_name) : null,
    mother_name: f.marital_status === 'SINGLE' ? nullIfEmpty(f.mother_name) : null,
    children: f.children
      .filter((c) => c.name.trim())
      .map((c) => ({ name: c.name.trim(), age: Number(c.age) || 0 })),
    last_education: nullIfEmpty(f.last_education),
    ijazah_photo_url: nullIfEmpty(f.ijazah_photo_url),
  };

  if (f.has_account && opts.roleId) payload.role_id = opts.roleId;
  if (f.has_account && opts.permissions) payload.permissions = opts.permissions;

  if (opts.includeSensitive) {
    if (f.basic_salary !== '') payload.basic_salary = Number(f.basic_salary);
    payload.bank_name = nullIfEmpty(f.bank_name);
    payload.bank_account_number = nullIfEmpty(f.bank_account_number);
  }

  if (!opts.includeCredentials || !f.has_account) {
    delete (payload as any).password;
  }
  return payload;
}

export const RELATIONSHIP_SUGGESTIONS = ['Istri', 'Suami', 'Orang Tua', 'Ayah', 'Ibu', 'Saudara', 'Anak', 'Kerabat'];

