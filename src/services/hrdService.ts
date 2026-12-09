import { apiClient } from '../lib/apiClient';
import type { VehicleBooking, SalesOutdoorVisit } from '../types';
import type {
  Employee,
  LeaveRequestApi,
  SalesVisitApi,
  GenericResponse,
} from '../lib/schemas';

export type EmployeeDocType =
  | 'ktp'
  | 'kk'
  | 'npwp'
  | 'ijazah'
  | 'training_certificate'
  | 'medical_note'
  | 'leave_attachment'
  | 'visit_attachment';

export type HrdDocType = EmployeeDocType;

export interface UploadedDocumentData {
  docType: string;
  fileName: string;
  fileUrl: string;
  // snake_case aliases
  doc_type?: string;
  file_name?: string;
  file_url?: string;
}

/**
 * Resolves a relative backend file URL (e.g. "/uploads/employees/...")
 * into a full accessible URL (e.g. "http://127.0.0.1:8000/uploads/employees/...").
 */
export function resolveBackendFileUrl(fileUrl?: string | null): string | null {
  if (!fileUrl || !fileUrl.trim()) return null;
  const trimmed = fileUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  const baseApi = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const backendOrigin = baseApi.replace(/\/api\/v1\/?$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${backendOrigin}${normalizedPath}`;
}

// HRD Service Functions

/**
 * Get paginated list of employees.
 * Note: Backend auto-censors `basic_salary` for L3_STAFF level users.
 */
export async function getEmployeesApi(
  page: number = 1,
  limit: number = 10,
  search?: string,
  department?: string,
  extra?: {
    employmentStatus?: string;
    hasAccount?: boolean | 'ALL';
  }
) {
  const params: Record<string, unknown> = { page, limit };
  if (search) params.search = search;
  if (department && department !== 'ALL') params.department = department;
  if (extra?.employmentStatus && extra.employmentStatus !== 'ALL') {
    params.employment_status = extra.employmentStatus;
  }
  if (typeof extra?.hasAccount === 'boolean') {
    params.has_account = extra.hasAccount;
  }
  const response = await apiClient.get('/hrd/employees', { params });
  return {
    data: response.data?.data || response.data?.employees || (Array.isArray(response.data) ? response.data : []),
    meta: response.data?.meta || { total_pages: 1, page: 1, total: response.data?.total || 0 },
    summary: response.data?.summary || {},
  };
}

/**
 * Get single employee detail by ID (`GET /api/v1/hrd/employees/{id}`).
 */
export async function getEmployeeByIdApi(employeeId: string): Promise<Employee> {
  const response = await apiClient.get(`/hrd/employees/${employeeId}`);
  return (response.data?.data || response.data) as Employee;
}

export interface EmployeeTrainingPayload {
  name: string;
  organizer: string;
  year: number;
  certificate_url?: string;
}

export interface CreateEmployeePayload {
  // Core fields (snake_case matching FastAPI EmployeeCreate schema)
  nik: string;                  // Example: "EMP-2026-001"
  full_name: string;
  department: string;           // 8 divisions: SALES | DELIVERY | WAREHOUSE_PPIC | PRODUKSI_QC | PURCHASING | FINANCE | RND | HRD
  has_account?: boolean;        // true = buat akun login Keycloak/ERP; false = hanya simpan di Database Karyawan
  department_access?: string[];
  user_level?: 'L0_SUPER_ADMIN' | 'L1_DIREKSI' | 'L2_MANAGER' | 'L3_STAFF' | 'L4_EXTERNAL' | string | null;
  username?: string | null;
  email?: string | null;
  password?: string | null;
  employment_status: 'PERMANENT' | 'CONTRACT' | 'DAILY' | 'PROBATION' | 'INTERNSHIP' | 'RESIGNED' | string;
  role_id?: string;

  // Contract Details (khusus CONTRACT / PKWT)
  contract_start_date?: string | null;
  contract_end_date?: string | null;
  contract_extension_count?: number | null;

  // Identity & Legal Docs
  identity_card_number: string; // 16 digits KTP
  ktp_photo_url?: string | null;
  kk_photo_url?: string | null;
  npwp_number?: string | null;
  npwp_photo_url?: string | null;

  // Employment & BPJS
  join_date: string;            // YYYY-MM-DD
  bpjs_kesehatan?: string | null;
  bpjs_ketenagakerjaan?: string | null;

  // Personal Data
  place_of_birth?: string | null;
  date_of_birth?: string | null; // YYYY-MM-DD
  blood_type?: string | null;
  religion?: string | null;
  phone_number: string;
  address?: string | null;

  // Emergency Contact
  emergency_contact_phone?: string | null;
  emergency_contact_relationship?: string | null;

  // Marital Status & Family
  marital_status?: 'SINGLE' | 'MARRIED' | null;
  spouse_name?: string | null;
  mother_name?: string | null;
  children?: { name: string; age: number }[] | null;

  // Education & Trainings
  last_education?: string | null;
  ijazah_photo_url?: string | null;
  trainings?: EmployeeTrainingPayload[] | null;

  // Financial / Payroll
  basic_salary?: number;
  bank_name?: string | null;
  bank_account_number?: string | null;
  permissions?: string[];
}

export type UpdateEmployeePayload = Partial<Omit<CreateEmployeePayload, 'password'>> & {
  password?: string;
};

export async function createEmployeeApi(
  data: CreateEmployeePayload
): Promise<Employee> {
  const response = await apiClient.post('/hrd/employees', data, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (response.data?.data || response.data) as Employee;
}

export async function updateEmployeeApi(
  employeeId: string,
  data: UpdateEmployeePayload
): Promise<Employee> {
  const response = await apiClient.put(`/hrd/employees/${employeeId}`, data, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (response.data?.data || response.data) as Employee;
}

export interface EmployeeAccessPayload {
  userLevel?: string;
  department?: string;
  departmentAccess?: string[];
  roleName?: string | null;
  isActive?: boolean;
}

export interface KeycloakSyncResult {
  keycloakSynced: boolean;
  data?: any;
}

export async function updateEmployeeAccessApi(
  employeeId: string,
  payload: EmployeeAccessPayload
): Promise<KeycloakSyncResult> {
  const res = await apiClient.patch(`/hrd/employees/${employeeId}/access`, payload);
  const body = res.data || {};
  const data = body.data || body;
  const synced =
    typeof body.keycloakSynced === 'boolean'
      ? body.keycloakSynced
      : typeof data?.keycloakSynced === 'boolean'
      ? data.keycloakSynced
      : true;
  return { keycloakSynced: synced, data };
}

export async function deleteEmployeeApi(
  employeeId: string
): Promise<KeycloakSyncResult> {
  const res = await apiClient.delete(`/hrd/employees/${employeeId}`);
  const body = res.data || {};
  const synced =
    typeof body.keycloakSynced === 'boolean'
      ? body.keycloakSynced
      : typeof body?.data?.keycloakSynced === 'boolean'
      ? body.data.keycloakSynced
      : true;
  return { keycloakSynced: synced, data: body.data || body };
}

export async function suspendEmployeeApi(
  employeeId: string,
  isActive: boolean
): Promise<KeycloakSyncResult> {
  const res = await apiClient.patch(`/hrd/employees/${employeeId}/status`, { is_active: isActive });
  const body = res.data || {};
  const synced =
    typeof body.keycloakSynced === 'boolean'
      ? body.keycloakSynced
      : typeof body?.data?.keycloakSynced === 'boolean'
      ? body.data.keycloakSynced
      : true;
  return { keycloakSynced: synced, data: body.data || body };
}

export async function resetPasswordApi(
  employeeId: string,
  newPassword: string
): Promise<void> {
  await apiClient.post(`/hrd/employees/${employeeId}/reset-password`, { new_password: newPassword });
}

export async function extendEmployeeContractApi(
  employeeId: string,
  payload: { new_start_date: string; new_end_date: string; notes?: string | null }
): Promise<Employee> {
  const res = await apiClient.post(`/hrd/employees/${employeeId}/extend-contract`, payload, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (res.data?.data || res.data) as Employee;
}

export async function provisionEmployeeAccountApi(
  employeeId: string,
  payload: {
    username?: string;
    email?: string;
    password?: string;
    user_level?: string;
    department_access?: string[];
  }
): Promise<KeycloakSyncResult> {
  const res = await apiClient.post(`/hrd/employees/${employeeId}/provision-account`, payload, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  const body = res.data || {};
  const data = body.data || body;
  const synced =
    typeof body.keycloakSynced === 'boolean'
      ? body.keycloakSynced
      : typeof data?.keycloakSynced === 'boolean'
      ? data.keycloakSynced
      : true;
  return { keycloakSynced: synced, data };
}

// ===========================================================================
// MODUL TERPISAH: TRAINING & SERTIFIKASI (/api/v1/hrd/trainings)
// ===========================================================================

import type {
  EmployeeTrainingRecordOut,
  TrainingBulkAddPayload,
  TrainingBulkUpdatePayload,
  TrainingParticipantOut,
  TrainingProgramCreatePayload,
  TrainingProgramDetailOut,
  TrainingProgramOut,
} from '../types/hrd';

export async function listTrainingProgramsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  status?: string;
  department?: string;
  year?: number | string;
} = {}): Promise<{ data: TrainingProgramOut[]; meta: any }> {
  const query: Record<string, unknown> = {
    page: params.page || 1,
    limit: Math.min(100, params.limit || 20),
  };
  if (params.search) query.search = params.search;
  if (params.category && params.category !== 'ALL') query.category = params.category;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.department && params.department !== 'ALL') query.department = params.department;
  if (params.year && params.year !== 'ALL') query.year = Number(params.year);
  const res = await apiClient.get('/hrd/trainings', { params: query });
  const raw = res.data?.data || (Array.isArray(res.data) ? res.data : []);
  return {
    data: Array.isArray(raw) ? (raw as TrainingProgramOut[]) : [],
    meta: res.data?.meta || { page: 1, totalPages: 1, total: Array.isArray(raw) ? raw.length : 0 },
  };
}

export async function createTrainingProgramApi(
  payload: TrainingProgramCreatePayload
): Promise<TrainingProgramDetailOut> {
  const res = await apiClient.post('/hrd/trainings', payload, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (res.data?.data || res.data) as TrainingProgramDetailOut;
}

export async function getTrainingProgramDetailApi(
  trainingId: string
): Promise<TrainingProgramDetailOut> {
  const res = await apiClient.get(`/hrd/trainings/${trainingId}`);
  return (res.data?.data || res.data) as TrainingProgramDetailOut;
}

export async function updateTrainingProgramApi(
  trainingId: string,
  payload: Partial<TrainingProgramCreatePayload>
): Promise<TrainingProgramDetailOut> {
  const res = await apiClient.put(`/hrd/trainings/${trainingId}`, payload, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (res.data?.data || res.data) as TrainingProgramDetailOut;
}

export async function deleteTrainingProgramApi(trainingId: string): Promise<void> {
  await apiClient.delete(`/hrd/trainings/${trainingId}`);
}

export async function bulkAddTrainingParticipantsApi(
  trainingId: string,
  payload: TrainingBulkAddPayload
): Promise<{
  trainingId: string;
  addedCount: number;
  reactivatedCount: number;
  skippedCount: number;
  totalParticipants: number;
  participants: TrainingParticipantOut[];
}> {
  const res = await apiClient.post(`/hrd/trainings/${trainingId}/participants/bulk`, payload, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (res.data?.data || res.data) as any;
}

export async function bulkUpdateTrainingParticipantsApi(
  trainingId: string,
  payload: TrainingBulkUpdatePayload
): Promise<{
  trainingId: string;
  updatedCount: number;
  participants: TrainingParticipantOut[];
}> {
  const res = await apiClient.patch(`/hrd/trainings/${trainingId}/participants/bulk-update`, payload, {
    headers: { 'X-Skip-Snake-Case': 'true' },
  });
  return (res.data?.data || res.data) as any;
}

export async function updateTrainingParticipantApi(
  trainingId: string,
  participantId: string,
  payload: {
    attendance_status?: string;
    score?: number | null;
    certificate_number?: string | null;
    certificate_url?: string | null;
    certificate_issued_date?: string | null;
    certificate_expiry_date?: string | null;
    notes?: string | null;
  }
): Promise<TrainingParticipantOut> {
  const res = await apiClient.patch(
    `/hrd/trainings/${trainingId}/participants/${participantId}`,
    payload,
    { headers: { 'X-Skip-Snake-Case': 'true' } }
  );
  return (res.data?.data || res.data) as TrainingParticipantOut;
}

export async function uploadTrainingCertificateApi(
  trainingId: string,
  participantId: string,
  file: File,
  meta?: {
    certificate_number?: string;
    certificate_issued_date?: string;
    certificate_expiry_date?: string;
  }
): Promise<TrainingParticipantOut> {
  const fd = new FormData();
  fd.append('file', file);
  if (meta?.certificate_number) fd.append('certificate_number', meta.certificate_number);
  if (meta?.certificate_issued_date) fd.append('certificate_issued_date', meta.certificate_issued_date);
  if (meta?.certificate_expiry_date) fd.append('certificate_expiry_date', meta.certificate_expiry_date);
  const res = await apiClient.post(
    `/hrd/trainings/${trainingId}/participants/${participantId}/certificate`,
    fd,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
  return (res.data?.data || res.data) as TrainingParticipantOut;
}

export async function removeTrainingParticipantApi(
  trainingId: string,
  participantId: string
): Promise<void> {
  await apiClient.delete(`/hrd/trainings/${trainingId}/participants/${participantId}`);
}

export async function getMyTrainingsApi(): Promise<EmployeeTrainingRecordOut[]> {
  const res = await apiClient.get('/hrd/trainings/me');
  const raw = res.data?.data || (Array.isArray(res.data) ? res.data : []);
  return Array.isArray(raw) ? (raw as EmployeeTrainingRecordOut[]) : [];
}

export async function getTrainingsByEmployeeApi(
  employeeId: string
): Promise<EmployeeTrainingRecordOut[]> {
  const res = await apiClient.get(`/hrd/trainings/by-employee/${employeeId}`);
  const raw = res.data?.data || (Array.isArray(res.data) ? res.data : []);
  return Array.isArray(raw) ? (raw as EmployeeTrainingRecordOut[]) : [];
}

export async function listTrainingCertificatesApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  department?: string;
  onlyCertified?: boolean;
  expiringWithinDays?: number;
} = {}): Promise<{ data: EmployeeTrainingRecordOut[]; meta: any }> {
  const query: Record<string, unknown> = {
    page: params.page || 1,
    limit: Math.min(100, params.limit || 20),
  };
  if (params.search) query.search = params.search;
  if (params.department && params.department !== 'ALL') query.department = params.department;
  if (params.onlyCertified !== undefined) query.only_certified = params.onlyCertified;
  if (params.expiringWithinDays !== undefined) query.expiring_within_days = params.expiringWithinDays;
  const res = await apiClient.get('/hrd/trainings/certificates', { params: query });
  const raw = res.data?.data || (Array.isArray(res.data) ? res.data : []);
  return {
    data: Array.isArray(raw) ? (raw as EmployeeTrainingRecordOut[]) : [],
    meta: res.data?.meta || { page: 1, totalPages: 1, total: Array.isArray(raw) ? raw.length : 0 },
  };
}

/**
 * Cara A Ã¢â‚¬â€ Upload per file saat memilih file di form (`POST /api/v1/hrd/upload-document`)
 * Mengirim FormData dengan field `doc_type` dan `file`.
 * Mengembalikan `{ docType, fileName, fileUrl }`.
 */
export async function uploadEmployeeDocumentApi(
  docType: EmployeeDocType,
  file: File
): Promise<UploadedDocumentData> {
  const formData = new FormData();
  formData.append('doc_type', docType);
  formData.append('file', file);

  const response = await apiClient.post('/hrd/upload-document', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  const rawData = response.data?.data || response.data || {};
  const fileUrl = rawData.fileUrl || rawData.file_url || '';
  const fileName = rawData.fileName || rawData.file_name || file.name;
  const resolvedDocType = rawData.docType || rawData.doc_type || docType;

  return {
    docType: resolvedDocType,
    fileName,
    fileUrl,
    doc_type: resolvedDocType,
    file_name: fileName,
    file_url: fileUrl,
  };
}

/**
 * Cara B Ã¢â‚¬â€ Upload & langsung lampirkan ke karyawan (`POST /api/v1/hrd/employees/{employee_id}/documents`)
 * Mengirim FormData berisi `ktp_photo`, `kk_photo`, `npwp_photo`, `ijazah_photo`,
 * dan/atau `training_certificate` (beserta `training_name`, `training_organizer`, `training_year`).
 */
export interface DirectEmployeeDocumentsUploadInput {
  ktpPhoto?: File | null;
  kkPhoto?: File | null;
  npwpPhoto?: File | null;
  ijazahPhoto?: File | null;
  trainingCertificate?: File | null;
  trainingName?: string;
  trainingOrganizer?: string;
  trainingYear?: number | string;
}

export async function uploadAndAttachEmployeeDocumentsApi(
  employeeId: string,
  input: DirectEmployeeDocumentsUploadInput
): Promise<Employee> {
  const formData = new FormData();
  if (input.ktpPhoto) formData.append('ktp_photo', input.ktpPhoto);
  if (input.kkPhoto) formData.append('kk_photo', input.kkPhoto);
  if (input.npwpPhoto) formData.append('npwp_photo', input.npwpPhoto);
  if (input.ijazahPhoto) formData.append('ijazah_photo', input.ijazahPhoto);
  if (input.trainingCertificate) {
    formData.append('training_certificate', input.trainingCertificate);
    if (input.trainingName) formData.append('training_name', input.trainingName);
    if (input.trainingOrganizer) formData.append('training_organizer', input.trainingOrganizer);
    if (input.trainingYear) formData.append('training_year', String(input.trainingYear));
  }

  const response = await apiClient.post(`/hrd/employees/${employeeId}/documents`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return (response.data?.data || response.data) as Employee;
}

/**
 * Get list of leave requests (`/hrd/requests`).
 */
export async function getLeaveRequestsApi(page: number = 1, limit: number = 10, search?: string) {
  const params: Record<string, unknown> = { page, limit };
  if (search) params.search = search;
  const response = await apiClient.get('/hrd/requests', { params });
  const rawData = response.data?.data || response.data || [];
  const meta = response.data?.meta || { total_pages: 1, page: 1 };
  const data = (Array.isArray(rawData) ? rawData : []).map((lr: any) => ({
    id: lr.id,
    employeeName: lr.employeeName || lr.employee_name || '-',
    employeeNik: lr.employeeNik || lr.employee_nik || lr.nik || 'EMP-000',
    department: lr.department || 'HRD',
    leaveType: lr.requestType || lr.request_type || lr.leaveType || 'CUTI_TAHUNAN',
    startDate: lr.startDate || lr.start_date,
    endDate: lr.endDate || lr.end_date,
    durationDays: lr.durationDays || lr.duration_days || 1,
    reason: lr.reason || '',
    status: lr.status || 'PENDING_APPROVAL',
    approvedBy: lr.approvedBy || lr.approved_by,
    createdAt: lr.createdAt || lr.created_at || lr.startDate || lr.start_date,
  })) as any[];
  return { data, meta };
}

/**
 * Submit a leave/time-off request (`POST /hrd/requests`).
 */
export interface SubmitLeavePayload {
  requestType: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export async function submitLeaveRequestApi(
  data: SubmitLeavePayload
): Promise<LeaveRequestApi> {
  const response = await apiClient.post('/hrd/requests', data);
  return response.data as LeaveRequestApi;
}

/**
 * Approve or reject a leave request (`PATCH /hrd/requests/{id}/approval`).
 */
export async function approveLeaveRequestApi(
  requestId: string,
  action: 'APPROVE' | 'REJECT',
  approvalNotes?: string
): Promise<GenericResponse> {
  const response = await apiClient.patch(`/hrd/requests/${requestId}/approval`, {
    action,
    approvalNotes: approvalNotes || '',
  });
  return response.data as GenericResponse;
}

/**
 * Submit a sales outdoor visit with GPS coordinates (`POST /hrd/sales-visits`).
 */
export interface SubmitSalesVisitPayload {
  customerId: string;
  latitude: number;
  longitude: number;
  locationAddress: string;
  visitNotes: string;
}

export async function submitSalesVisitApi(
  data: SubmitSalesVisitPayload
): Promise<SalesVisitApi> {
  const response = await apiClient.post('/hrd/sales-visits', data);
  return response.data as SalesVisitApi;
}

export async function getVehicleBookingsApi(): Promise<VehicleBooking[]> {
  try {
    const response = await apiClient.get('/hrd/vehicle-bookings');
    return (response.data?.data || response.data) as VehicleBooking[];
  } catch (err: any) {
    if (err.response?.status === 404 || err.response?.status === 405) {
      console.warn('Endpoint GET /hrd/vehicle-bookings belum siap (404/405). Mengembalikan array kosong.');
      return [];
    }
    throw err;
  }
}

export async function getSalesVisitsApi(page: number = 1, limit: number = 10, search?: string) {
  try {
    const params: Record<string, unknown> = { page, limit };
    if (search) params.search = search;
    const response = await apiClient.get('/hrd/sales-visits', { params });
    const rawData = response.data?.data || response.data || [];
    const meta = response.data?.meta || { total_pages: 1, page: 1 };
    const data = (Array.isArray(rawData) ? rawData : []).map((visit: any) => ({
      id: visit.id,
      salesName: visit.employeeName || visit.employee_name || 'Sales Executive',
      salesRep: visit.employeeName || visit.employee_name || 'Sales Executive',
      clientName: visit.customerName || visit.customer_name || 'Prospect Client',
      clientCompany: visit.customerName || visit.customer_name,
      clientAddress: visit.locationAddress || visit.location_address || 'Tidak ada alamat',
      checkInTime: visit.visitedAt || visit.visited_at || visit.createdAt || '',
      coordinates: {
        lat: visit.latitude || 0,
        lng: visit.longitude || 0,
      },
      purpose: visit.visitPurpose || visit.visit_purpose || visit.visitNotes || '',
      resultNotes: visit.visitResult || visit.visit_result || visit.visitNotes || '',
      status: 'VERIFIED_CHECKIN',
    })) as SalesOutdoorVisit[];
    return { data, meta };
  } catch (err: any) {
    if (err.response?.status === 404 || err.response?.status === 405) {
      console.warn('Endpoint GET /hrd/sales-visits belum siap (404/405). Mengembalikan array kosong.');
      return { data: [], meta: { total_pages: 1, page: 1 } };
    }
    throw err;
  }
}

export async function approveVehicleBookingApi(id: string): Promise<VehicleBooking> {
  const response = await apiClient.post(`/hrd/vehicle-bookings/${id}/approve`);
  return (response.data?.data || response.data) as VehicleBooking;
}

export async function getAttendanceApi(page: number = 1, limit: number = 10, startDate?: string, endDate?: string) {
  const params: Record<string, unknown> = { page, limit };
  if (startDate) params.start_date = startDate;
  if (endDate) params.end_date = endDate;

  const response = await apiClient.get('/hrd/attendance', { params });
  const rawData = response.data?.data || response.data || [];
  const meta = response.data?.meta || { total_pages: 1, page: 1 };

  const data = (Array.isArray(rawData) ? rawData : []).map((att: any) => ({
    id: att.id,
    employeeId: att.employee_id || att.employeeId,
    employeeName: att.employee_name || att.employeeName,
    department: att.department,
    date: att.date,
    shift: att.shift,
    checkIn: att.check_in || att.checkIn || '-',
    checkOut: att.check_out || att.checkOut || '-',
    status: att.status,
    notes: att.notes || '',
  }));
  return { data, meta };
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// CETAK LAPORAN HTML (/print) DENGAN AUTHORIZATION BEARER TOKEN
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

export interface MyEmployeeProfile {
  id: string;
  nik?: string;
  fullName?: string;
  username?: string;
  email?: string;
  phone?: string;
  department?: string;
  userLevel?: string;
  roleId?: string;
  employmentStatus?: string;
  joinDate?: string;
  annualLeaveQuota?: number;
  annualLeaveUsed?: number;
  annualLeaveBalance?: number;
  hakCutiTahunan?: number;
  cutiTerpakai?: number;
  sisaCutiAktif?: number;
}

export async function getMyEmployeeProfileApi(): Promise<MyEmployeeProfile | null> {
  try {
    const res = await apiClient.get('/hrd/employees/me');
    return (res.data?.data || res.data || null) as MyEmployeeProfile | null;
  } catch {
    return null;
  }
}

export async function printHrdReport(path: string): Promise<void> {
  const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:8000/api/v1';
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;
  const token = localStorage.getItem('samhance_access_token');

  const response = await fetch(url, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(errText || `Gagal mencetak laporan (${response.status})`);
  }

  const html = await response.text();
  const printWindow = window.open('', '_blank', 'width=960,height=720');
  if (!printWindow) {
    throw new Error('Popup diblokir browser. Izinkan popup untuk mencetak dokumen.');
  }

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    try {
      printWindow.print();
    } catch {
      // ignore if window was closed
    }
  }, 450);
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 1. PENGAJUAN CUTI (RM-HRD-303) & SAKIT / IZIN LAINNYA (/hrd/leave-requests)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

export type LeaveRequestGroup = 'CUTI' | 'SAKIT_IZIN';
export type SubmissionMode = 'SELF' | 'ON_BEHALF';

export interface TeamMemberOption {
  id: string;
  nik: string;
  fullName: string;
  department: string;
  employmentStatus: string;
  hasAccount: boolean;
  remainingLeaveQuota: number;
}

export interface HrdTeamMembersResponse {
  canSubmitOnBehalf: boolean;
  members: TeamMemberOption[];
}

export async function getHrdTeamMembersApi(params?: {
  search?: string;
  department?: string;
  onlyWithoutAccount?: boolean;
}): Promise<HrdTeamMembersResponse> {
  const query: Record<string, any> = {};
  if (params?.search) query.search = params.search;
  if (params?.department && params.department !== 'ALL') query.department = params.department;
  if (params?.onlyWithoutAccount) query.only_without_account = true;

  const res = await apiClient.get('/hrd/team-members', { params: query });
  const raw = res.data?.data ?? res.data ?? {};
  const rawMembers: any[] = Array.isArray(raw?.members) ? raw.members : [];
  return {
    canSubmitOnBehalf: Boolean(raw?.canSubmitOnBehalf ?? raw?.can_submit_on_behalf ?? false),
    members: rawMembers.map((m: any) => ({
      id: String(m?.id ?? ''),
      nik: String(m?.nik ?? m?.employeeCode ?? m?.employee_code ?? '-'),
      fullName: String(m?.fullName ?? m?.full_name ?? m?.name ?? 'Tanpa Nama'),
      department: String(m?.department ?? '-'),
      employmentStatus: String(m?.employmentStatus ?? m?.employment_status ?? 'PERMANENT'),
      hasAccount: Boolean(m?.hasAccount ?? m?.has_account ?? false),
      remainingLeaveQuota: Number(
        m?.remainingLeaveQuota ?? m?.remaining_leave_quota ?? m?.sisaCutiAktif ?? m?.sisa_cuti_aktif ?? 12
      ),
    })),
  };
}

export type LeaveCategory =
  | 'CUTI_TAHUNAN_PRIBADI'
  | 'PERNIKAHAN_KARYAWAN'
  | 'MENIKAHKAN_ANAK'
  | 'OPNAM_KELUARGA'
  | 'ISTRI_MELAHIRKAN_KEGUGURAN'
  | 'KELUARGA_INTI_MENINGGAL'
  | 'SAUDARA_MENINGGAL'
  | 'URUS_KTP_SIM'
  | 'KHITANAN_PEMBAPTISAN_ANAK'
  | 'SAKIT'
  | 'IZIN_LAINNYA';

export interface HrdLeaveRequestRecord {
  id: string;
  employeeId?: string;
  employeeName?: string;
  employeeNik?: string;
  department?: string;
  requestDate?: string;
  requestGroup: LeaveRequestGroup;
  leaveCategory: LeaveCategory | string;
  startDate: string;
  endDate: string;
  totalDays: number;
  customDays?: number;
  annualLeaveBalanceBefore?: number;
  annualLeaveBalanceAfter?: number;
  reason: string;
  attachmentUrl?: string;
  status: string;
  supervisorStatus?: string;
  supervisorByName?: string;
  supervisorAt?: string;
  supervisorNotes?: string;
  hrdStatus?: string;
  hrdByName?: string;
  hrdAt?: string;
  hrdNotes?: string;
  returnConfirmed?: boolean;
  returnConfirmedAt?: string;
  returnConfirmedByName?: string;
  isOnBehalf?: boolean;
  submittedByName?: string;
  employeeHasAccount?: boolean;
  createdAt?: string;
}

export interface CreateHrdLeaveRequestPayload {
  submissionMode?: SubmissionMode;
  employeeId?: string | null;
  autoApproveSupervisor?: boolean;
  requestGroup: LeaveRequestGroup;
  leaveCategory: LeaveCategory | string;
  startDate: string;
  endDate: string;
  totalDays?: number;
  customDays?: number;
  reason: string;
  attachmentUrl?: string;
}

export interface ApprovalActionPayload {
  action: 'APPROVE' | 'REJECT';
  notes?: string;
}

export async function getHrdLeaveRequestsApi(params?: {
  requestGroup?: LeaveRequestGroup;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<HrdLeaveRequestRecord[]> {
  const query: Record<string, any> = {};
  if (params?.requestGroup) query.request_group = params.requestGroup;
  if (params?.status && params.status !== 'ALL') query.status = params.status;
  if (params?.search) query.search = params.search;
  if (params?.page) query.page = params.page;
  if (params?.pageSize) query.page_size = params.pageSize;

  const res = await apiClient.get('/hrd/leave-requests', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((r: any) => {
    const st = String(r?.status || '').toUpperCase();
    const supBy = r?.supervisorByName ?? r?.supervisorApprovedBy ?? r?.supervisor_approved_by ?? r?.supervisor_by_name;
    const supAt = r?.supervisorAt ?? r?.supervisorApprovedAt ?? r?.supervisor_approved_at ?? r?.supervisor_at;
    const hrdBy = r?.hrdByName ?? r?.hrdApprovedBy ?? r?.hrd_approved_by ?? r?.hrd_by_name;
    const hrdAt = r?.hrdAt ?? r?.hrdApprovedAt ?? r?.hrd_approved_at ?? r?.hrd_at;

    const rawSupStatus = r?.supervisorStatus ?? r?.supervisor_status;
    const rawHrdStatus = r?.hrdStatus ?? r?.hrd_status;

    const supervisorStatus =
      rawSupStatus && rawSupStatus !== 'PENDING'
        ? rawSupStatus
        : st === 'PENDING_HRD' || st === 'APPROVED' || st === 'RETURN_CONFIRMED' || Boolean(supBy)
          ? 'APPROVED'
          : st === 'REJECTED' && !hrdBy
            ? 'REJECTED'
            : rawSupStatus || 'PENDING';

    const hrdStatus =
      rawHrdStatus && rawHrdStatus !== 'PENDING'
        ? rawHrdStatus
        : st === 'APPROVED' || st === 'RETURN_CONFIRMED'
          ? 'APPROVED'
          : st === 'REJECTED' && (supervisorStatus === 'APPROVED' || Boolean(hrdBy))
            ? 'REJECTED'
            : rawHrdStatus || 'PENDING';

    return {
      ...r,
      supervisorStatus,
      supervisorByName: supBy || undefined,
      supervisorAt: supAt || undefined,
      hrdStatus,
      hrdByName: hrdBy || undefined,
      hrdAt: hrdAt || undefined,
    };
  });
}

export async function createHrdLeaveRequestApi(
  payload: CreateHrdLeaveRequestPayload
): Promise<HrdLeaveRequestRecord> {
  const res = await apiClient.post('/hrd/leave-requests', payload);
  return res.data?.data || res.data;
}

export async function updateHrdLeaveRequestApi(
  id: string,
  payload: Partial<CreateHrdLeaveRequestPayload>
): Promise<HrdLeaveRequestRecord> {
  const res = await apiClient.put(`/hrd/leave-requests/${id}`, payload);
  return res.data?.data || res.data;
}

export async function deleteHrdLeaveRequestApi(id: string): Promise<void> {
  await apiClient.delete(`/hrd/leave-requests/${id}`);
}

export async function approveHrdLeaveSupervisorApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<HrdLeaveRequestRecord> {
  const res = await apiClient.patch(`/hrd/leave-requests/${id}/approve-supervisor`, payload);
  return res.data?.data || res.data;
}

export async function approveHrdLeaveHrdApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<HrdLeaveRequestRecord> {
  const res = await apiClient.patch(`/hrd/leave-requests/${id}/approve-hrd`, payload);
  return res.data?.data || res.data;
}

export async function confirmHrdLeaveReturnApi(
  id: string,
  notes?: string
): Promise<HrdLeaveRequestRecord> {
  const res = await apiClient.patch(`/hrd/leave-requests/${id}/confirm-return`, { notes });
  return res.data?.data || res.data;
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 2. SURAT IJIN MENINGGALKAN TEMPAT KERJA (RM-HRD-013) (/hrd/exit-permits)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

export type ExitPermitType = 'TERLAMBAT' | 'SAAT_JAM_KERJA';

export interface ExitPermitRecord {
  id: string;
  employeeId?: string;
  employeeName?: string;
  employeeNik?: string;
  department?: string;
  permitDate: string;
  permitType: ExitPermitType | string;
  plannedOutTime?: string;
  plannedReturnTime?: string;
  actualOutTime?: string;
  actualReturnTime?: string;
  reason: string;
  status: string;
  supervisorStatus?: string;
  supervisorByName?: string;
  supervisorAt?: string;
  supervisorNotes?: string;
  hrdStatus?: string;
  hrdByName?: string;
  hrdAt?: string;
  hrdNotes?: string;
  returnConfirmed?: boolean;
  returnConfirmedAt?: string;
  isOnBehalf?: boolean;
  submittedByName?: string;
  employeeHasAccount?: boolean;
  createdAt?: string;
}

export interface CreateExitPermitPayload {
  submissionMode?: SubmissionMode;
  employeeId?: string | null;
  autoApproveSupervisor?: boolean;
  permitDate: string;
  permitType: ExitPermitType;
  plannedOutTime?: string;
  plannedReturnTime?: string;
  reason: string;
}

export async function getExitPermitsApi(params?: {
  permitType?: string;
  status?: string;
  search?: string;
}): Promise<ExitPermitRecord[]> {
  const query: Record<string, any> = {};
  if (params?.permitType && params.permitType !== 'ALL') query.permit_type = params.permitType;
  if (params?.status && params.status !== 'ALL') query.status = params.status;
  if (params?.search) query.search = params.search;

  const res = await apiClient.get('/hrd/exit-permits', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((r: any) => {
    const st = String(r?.status || '').toUpperCase();
    const supBy = r?.supervisorByName ?? r?.supervisorApprovedBy ?? r?.supervisor_approved_by;
    const supAt = r?.supervisorAt ?? r?.supervisorApprovedAt ?? r?.supervisor_approved_at;
    const hrdBy = r?.hrdByName ?? r?.hrdApprovedBy ?? r?.hrd_approved_by;
    const hrdAt = r?.hrdAt ?? r?.hrdApprovedAt ?? r?.hrd_approved_at;

    const rawSupStatus = r?.supervisorStatus ?? r?.supervisor_status;
    const rawHrdStatus = r?.hrdStatus ?? r?.hrd_status;

    const supervisorStatus =
      rawSupStatus && rawSupStatus !== 'PENDING'
        ? rawSupStatus
        : st === 'PENDING_HRD' || st === 'APPROVED' || st === 'RETURN_CONFIRMED' || st === 'COMPLETED' || Boolean(supBy)
          ? 'APPROVED'
          : st === 'REJECTED' && !hrdBy
            ? 'REJECTED'
            : rawSupStatus || 'PENDING';

    const hrdStatus =
      rawHrdStatus && rawHrdStatus !== 'PENDING'
        ? rawHrdStatus
        : st === 'APPROVED' || st === 'RETURN_CONFIRMED' || st === 'COMPLETED'
          ? 'APPROVED'
          : st === 'REJECTED' && (supervisorStatus === 'APPROVED' || Boolean(hrdBy))
            ? 'REJECTED'
            : rawHrdStatus || 'PENDING';

    return {
      ...r,
      supervisorStatus,
      supervisorByName: supBy || undefined,
      supervisorAt: supAt || undefined,
      hrdStatus,
      hrdByName: hrdBy || undefined,
      hrdAt: hrdAt || undefined,
    };
  });
}

export async function createExitPermitApi(
  payload: CreateExitPermitPayload
): Promise<ExitPermitRecord> {
  const res = await apiClient.post('/hrd/exit-permits', payload);
  return res.data?.data || res.data;
}

export async function updateExitPermitApi(
  id: string,
  payload: Partial<CreateExitPermitPayload>
): Promise<ExitPermitRecord> {
  const res = await apiClient.put(`/hrd/exit-permits/${id}`, payload);
  return res.data?.data || res.data;
}

export async function deleteExitPermitApi(id: string): Promise<void> {
  await apiClient.delete(`/hrd/exit-permits/${id}`);
}

export async function approveExitPermitSupervisorApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<ExitPermitRecord> {
  const res = await apiClient.patch(`/hrd/exit-permits/${id}/approve-supervisor`, payload);
  return res.data?.data || res.data;
}

export async function approveExitPermitHrdApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<ExitPermitRecord> {
  const res = await apiClient.patch(`/hrd/exit-permits/${id}/approve-hrd`, payload);
  return res.data?.data || res.data;
}

export async function confirmExitPermitReturnApi(
  id: string,
  payload: { actualOutTime?: string; actualReturnTime?: string; notes?: string }
): Promise<ExitPermitRecord> {
  const res = await apiClient.patch(`/hrd/exit-permits/${id}/confirm-return`, payload);
  return res.data?.data || res.data;
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 3. MASTER KENDARAAN & PEMINJAMAN KENDARAAN KANTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

export type FuelLevel = 'E' | '1/4' | '1/2' | '3/4' | 'F';
export type VehiclePurposeType = 'DINAS_KANTOR' | 'PRIBADI';

export interface VehicleMasterRecord {
  id: string;
  name: string;
  vehicleName?: string;
  plateNumber: string;
  licensePlate?: string;
  vehicleType?: string;
  currentKm?: number;
  fuelLevel?: FuelLevel | string;
  status?: string;
}

export interface VehicleBookingRecord {
  id: string;
  documentNumber?: string;
  vehicleId: string;
  vehicleName?: string;
  plateNumber?: string;
  licensePlate?: string;
  vehicleCurrentStatus?: string;
  employeeId?: string;
  employeeName?: string;
  borrowerName?: string;
  borrowerDepartment?: string;
  borrowerPosition?: string;
  department?: string;
  nik?: string;
  purposeType: VehiclePurposeType | string;
  destination: string;
  departureAt: string;
  returnAt?: string | null;
  initialKm: number;
  finalKm?: number | null;
  distanceKm?: number | null;
  initialFuel: FuelLevel | string;
  finalFuel?: FuelLevel | string | null;
  returnNotes?: string | null;
  returnedConfirmedBy?: string | null;
  status: string;
  hrdStatus?: string;
  hrdByName?: string;
  hrdApprovedBy?: string | null;
  hrdAt?: string;
  hrdApprovedAt?: string | null;
  hrdNotes?: string | null;
  notes?: string;
  createdAt?: string;
}

export async function getVehiclesApi(params?: {
  status?: string;
  search?: string;
}): Promise<VehicleMasterRecord[]> {
  const query: Record<string, any> = {};
  if (params?.status && params.status !== 'ALL') query.status = params.status;
  if (params?.search) query.search = params.search;

  const res = await apiClient.get('/hrd/vehicles', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((v: any) => {
    const resolvedName = String(v?.name ?? v?.vehicleName ?? v?.vehicle_name ?? '').trim();
    const resolvedPlate = String(
      v?.plateNumber ?? v?.plate_number ?? v?.licensePlate ?? v?.license_plate ?? ''
    ).trim();
    return {
      ...v,
      id: String(v?.id ?? ''),
      name: resolvedName,
      vehicleName: resolvedName,
      plateNumber: resolvedPlate,
      licensePlate: resolvedPlate,
      vehicleType: v?.vehicleType ?? v?.vehicle_type ?? v?.type ?? '',
      currentKm: Number(v?.currentKm ?? v?.current_km ?? 0),
      fuelLevel: v?.fuelLevel ?? v?.fuel_level ?? '1/2',
      status: v?.status ?? 'AVAILABLE',
    };
  });
}

export async function createVehicleApi(payload: {
  name: string;
  plateNumber: string;
  vehicleType?: string;
  currentKm?: number;
  status?: string;
}): Promise<VehicleMasterRecord> {
  const res = await apiClient.post('/hrd/vehicles', payload);
  return res.data?.data || res.data;
}

export async function updateVehicleApi(
  id: string,
  payload: Partial<{
    name: string;
    vehicleName: string;
    plateNumber: string;
    licensePlate: string;
    vehicleType: string;
    currentKm: number;
    fuelLevel: FuelLevel | string;
    status: string;
  }>
): Promise<VehicleMasterRecord> {
  const res = await apiClient.patch(`/hrd/vehicles/${id}`, payload);
  return res.data?.data || res.data;
}

export async function getHrdVehicleBookingsApi(params?: {
  status?: string;
  search?: string;
}): Promise<VehicleBookingRecord[]> {
  const query: Record<string, any> = {};
  if (params?.status && params.status !== 'ALL') query.status = params.status;
  if (params?.search) query.search = params.search;

  const res = await apiClient.get('/hrd/vehicle-bookings', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((r: any) => {
    const st = String(r?.status || '').toUpperCase();
    const hrdBy = r?.hrdByName ?? r?.hrdApprovedBy ?? r?.hrd_approved_by;
    const hrdAt = r?.hrdAt ?? r?.hrdApprovedAt ?? r?.hrd_approved_at;
    const rawHrdStatus = r?.hrdStatus ?? r?.hrd_status;
    const hrdStatus =
      rawHrdStatus && rawHrdStatus !== 'PENDING'
        ? rawHrdStatus
        : st === 'APPROVED' || st === 'COMPLETED' || st === 'RETURNED'
          ? 'APPROVED'
          : st === 'REJECTED'
            ? 'REJECTED'
            : rawHrdStatus || 'PENDING';

    return {
      ...r,
      hrdStatus,
      hrdByName: hrdBy || undefined,
      hrdAt: hrdAt || undefined,
    };
  });
}

export async function createHrdVehicleBookingApi(payload: {
  vehicleId: string;
  employeeId?: string;
  purposeType: VehiclePurposeType;
  destination: string;
  departureAt: string;
  initialKm: number;
  initialFuel: FuelLevel;
  notes?: string;
}): Promise<VehicleBookingRecord> {
  const res = await apiClient.post('/hrd/vehicle-bookings', payload);
  return res.data?.data || res.data;
}

export async function updateHrdVehicleBookingApi(
  id: string,
  payload: Partial<{
    vehicleId: string;
    purposeType: VehiclePurposeType;
    destination: string;
    departureAt: string;
    initialKm: number;
    initialFuel: FuelLevel;
    notes?: string;
  }>
): Promise<VehicleBookingRecord> {
  const res = await apiClient.put(`/hrd/vehicle-bookings/${id}`, payload);
  return res.data?.data || res.data;
}

export async function deleteHrdVehicleBookingApi(id: string): Promise<void> {
  await apiClient.delete(`/hrd/vehicle-bookings/${id}`);
}

export async function approveVehicleHrdApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<VehicleBookingRecord> {
  const res = await apiClient.patch(`/hrd/vehicle-bookings/${id}/approve-hrd`, payload);
  return res.data?.data || res.data;
}

export async function returnVehicleBookingApi(
  id: string,
  payload: {
    finalKm: number;
    finalFuel: FuelLevel | string;
    returnAt?: string;
    returnNotes?: string;
    notes?: string;
  }
): Promise<VehicleBookingRecord> {
  const res = await apiClient.patch(`/hrd/vehicle-bookings/${id}/return`, payload);
  return res.data?.data || res.data;
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 4. PENGAJUAN VISIT LUAR KOTA (/hrd/out-of-town-visits)
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

export interface OutOfTownVisitRecord {
  id: string;
  employeeId?: string;
  employeeName?: string;
  employeeNik?: string;
  department?: string;
  destinationCity: string;
  customerName?: string;
  purpose: string;
  departureDate: string;
  returnDate: string;
  transportMode?: string;
  vehicleBookingId?: string;
  transportCost: number;
  lodgingCost: number;
  mealCost: number;
  otherCost: number;
  totalEstimatedCost?: number;
  attachmentUrl?: string;
  notes?: string;
  status: string;
  hrdStatus?: string;
  hrdByName?: string;
  hrdAt?: string;
  hrdNotes?: string;
  financeStatus?: string;
  financeByName?: string;
  financeAt?: string;
  financeNotes?: string;
  createdAt?: string;
}

export async function getOutOfTownVisitsApi(params?: {
  status?: string;
  search?: string;
}): Promise<OutOfTownVisitRecord[]> {
  const query: Record<string, any> = {};
  if (params?.status && params.status !== 'ALL') query.status = params.status;
  if (params?.search) query.search = params.search;

  const res = await apiClient.get('/hrd/out-of-town-visits', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((r: any) => {
    const st = String(r?.status || '').toUpperCase();
    const hrdBy = r?.hrdByName ?? r?.hrdApprovedBy ?? r?.hrd_approved_by;
    const hrdAt = r?.hrdAt ?? r?.hrdApprovedAt ?? r?.hrd_approved_at;
    const finBy = r?.financeByName ?? r?.financeApprovedBy ?? r?.finance_approved_by;
    const finAt = r?.financeAt ?? r?.financeApprovedAt ?? r?.finance_approved_at;

    const rawHrdStatus = r?.hrdStatus ?? r?.hrd_status;
    const rawFinStatus = r?.financeStatus ?? r?.finance_status;

    const hrdStatus =
      rawHrdStatus && rawHrdStatus !== 'PENDING'
        ? rawHrdStatus
        : st === 'PENDING_FINANCE' || st === 'APPROVED' || Boolean(hrdBy)
          ? 'APPROVED'
          : st === 'REJECTED' && !finBy
            ? 'REJECTED'
            : rawHrdStatus || 'PENDING';

    const financeStatus =
      rawFinStatus && rawFinStatus !== 'PENDING'
        ? rawFinStatus
        : st === 'APPROVED'
          ? 'APPROVED'
          : st === 'REJECTED' && (hrdStatus === 'APPROVED' || Boolean(finBy))
            ? 'REJECTED'
            : rawFinStatus || 'PENDING';

    return {
      ...r,
      hrdStatus,
      hrdByName: hrdBy || undefined,
      hrdAt: hrdAt || undefined,
      financeStatus,
      financeByName: finBy || undefined,
      financeAt: finAt || undefined,
    };
  });
}

export interface CreateOutOfTownVisitPayload {
  employeeId?: string;
  destinationCity: string;
  customerName?: string;
  purpose: string;
  departureDate: string;
  returnDate: string;
  transportMode?: string;
  vehicleBookingId?: string;
  transportCost: number;
  lodgingCost: number;
  mealCost: number;
  otherCost: number;
  attachmentUrl?: string;
  notes?: string;
}

export async function createOutOfTownVisitApi(
  payload: CreateOutOfTownVisitPayload
): Promise<OutOfTownVisitRecord> {
  const res = await apiClient.post('/hrd/out-of-town-visits', payload);
  return res.data?.data || res.data;
}

export async function updateOutOfTownVisitApi(
  id: string,
  payload: Partial<CreateOutOfTownVisitPayload>
): Promise<OutOfTownVisitRecord> {
  const res = await apiClient.put(`/hrd/out-of-town-visits/${id}`, payload);
  return res.data?.data || res.data;
}

export async function deleteOutOfTownVisitApi(id: string): Promise<void> {
  await apiClient.delete(`/hrd/out-of-town-visits/${id}`);
}

export async function approveVisitHrdApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<OutOfTownVisitRecord> {
  const res = await apiClient.patch(`/hrd/out-of-town-visits/${id}/approve-hrd`, payload);
  return res.data?.data || res.data;
}

export async function approveVisitFinanceApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<OutOfTownVisitRecord> {
  const res = await apiClient.patch(`/hrd/out-of-town-visits/${id}/approve-finance`, payload);
  return res.data?.data || res.data;
}

// ===========================================================================
// 5. PENGAJUAN KERJA LEMBUR KARYAWAN (RM-HRD-304) (/hrd/overtime-requests)
// ===========================================================================

export type OvertimeCompensation = 'DIUANGKAN' | 'GANTI_WAKTU_KERJA';

export interface OvertimeItemRecord {
  id?: string;
  employeeId?: string | null;
  employeeNik?: string;
  employeeName: string;
  department?: string;
  jobDescription: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  durationHours?: number;
  isConfirmed?: boolean;
  replacementDate?: string | null;
}

export interface OvertimeRequestRecord {
  id: string;
  documentNumber?: string;
  overtimeDate: string;
  plannedTimeRange?: string;
  department: string;
  coordinatorName?: string;
  supervisorName?: string;
  reason: string;
  compensationType: OvertimeCompensation | string;
  replacementDate?: string | null;
  status: string;
  totalEmployees?: number;
  totalHours?: number;
  items: OvertimeItemRecord[];
  supervisorStatus?: string;
  supervisorByName?: string;
  supervisorAt?: string;
  managerStatus?: string;
  managerByName?: string;
  managerAt?: string;
  hrdStatus?: string;
  hrdByName?: string;
  hrdAt?: string;
  createdAt?: string;
}

export interface CreateOvertimeRequestPayload {
  overtimeDate: string;
  plannedTimeRange?: string;
  department: string;
  coordinatorName?: string;
  supervisorName?: string;
  reason: string;
  compensationType: OvertimeCompensation;
  replacementDate?: string | null;
  items: Array<{
    employeeId?: string | null;
    employeeName: string;
    jobDescription: string;
    startTime: string;
    endTime: string;
    isConfirmed?: boolean;
    replacementDate?: string | null;
  }>;
}

export async function getOvertimeRequestsApi(params?: {
  page?: number;
  limit?: number;
  year?: number;
  month?: number;
  status?: string;
  department?: string;
  search?: string;
}): Promise<OvertimeRequestRecord[]> {
  const query: Record<string, any> = {};
  if (params?.page) query.page = params.page;
  if (params?.limit) query.limit = params.limit;
  if (params?.year) query.year = params.year;
  if (params?.month) query.month = params.month;
  if (params?.status && params.status !== 'ALL') query.status = params.status;
  if (params?.department && params.department !== 'ALL') query.department = params.department;
  if (params?.search) query.search = params.search;

  const res = await apiClient.get('/hrd/overtime-requests', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((r: any) => {
    const st = String(r?.status || '').toUpperCase();
    const supBy = r?.supervisorByName ?? r?.supervisorApprovedBy ?? r?.supervisor_approved_by;
    const supAt = r?.supervisorAt ?? r?.supervisorApprovedAt ?? r?.supervisor_approved_at;
    const mgrBy = r?.managerByName ?? r?.managerApprovedBy ?? r?.manager_approved_by;
    const mgrAt = r?.managerAt ?? r?.managerApprovedAt ?? r?.manager_approved_at;
    const hrdBy = r?.hrdByName ?? r?.hrdApprovedBy ?? r?.hrd_approved_by;
    const hrdAt = r?.hrdAt ?? r?.hrdApprovedAt ?? r?.hrd_approved_at;

    const rawSupStatus = r?.supervisorStatus ?? r?.supervisor_status;
    const rawMgrStatus = r?.managerStatus ?? r?.manager_status;
    const rawHrdStatus = r?.hrdStatus ?? r?.hrd_status;

    const supervisorStatus =
      rawSupStatus && rawSupStatus !== 'PENDING'
        ? rawSupStatus
        : st === 'PENDING_MANAGER' || st === 'PENDING_HRD' || st === 'APPROVED' || Boolean(supBy)
          ? 'APPROVED'
          : st === 'REJECTED' && !mgrBy && !hrdBy
            ? 'REJECTED'
            : rawSupStatus || 'PENDING';

    const managerStatus =
      rawMgrStatus && rawMgrStatus !== 'PENDING'
        ? rawMgrStatus
        : st === 'PENDING_HRD' || st === 'APPROVED' || Boolean(mgrBy)
          ? 'APPROVED'
          : st === 'REJECTED' && supervisorStatus === 'APPROVED' && !hrdBy
            ? 'REJECTED'
            : rawMgrStatus || 'PENDING';

    const hrdStatus =
      rawHrdStatus && rawHrdStatus !== 'PENDING'
        ? rawHrdStatus
        : st === 'APPROVED'
          ? 'APPROVED'
          : st === 'REJECTED' && managerStatus === 'APPROVED'
            ? 'REJECTED'
            : rawHrdStatus || 'PENDING';

    return {
      ...r,
      items: Array.isArray(r?.items) ? r.items : [],
      supervisorStatus,
      supervisorByName: supBy || undefined,
      supervisorAt: supAt || undefined,
      managerStatus,
      managerByName: mgrBy || undefined,
      managerAt: mgrAt || undefined,
      hrdStatus,
      hrdByName: hrdBy || undefined,
      hrdAt: hrdAt || undefined,
    };
  });
}

export async function createOvertimeRequestApi(
  payload: CreateOvertimeRequestPayload
): Promise<OvertimeRequestRecord> {
  const res = await apiClient.post('/hrd/overtime-requests', payload);
  return res.data?.data || res.data;
}

export async function approveOvertimeSupervisorApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<OvertimeRequestRecord> {
  const res = await apiClient.patch(`/hrd/overtime-requests/${id}/approve-supervisor`, payload);
  return res.data?.data || res.data;
}

export async function approveOvertimeManagerApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<OvertimeRequestRecord> {
  const res = await apiClient.patch(`/hrd/overtime-requests/${id}/approve-manager`, payload);
  return res.data?.data || res.data;
}

export async function approveOvertimeHrdApi(
  id: string,
  payload: ApprovalActionPayload
): Promise<OvertimeRequestRecord> {
  const res = await apiClient.patch(`/hrd/overtime-requests/${id}/approve-hrd`, payload);
  return res.data?.data || res.data;
}

export async function deleteOvertimeRequestApi(id: string): Promise<void> {
  await apiClient.delete(`/hrd/overtime-requests/${id}`);
}

export async function updateOvertimeItemReplacementDateApi(
  requestId: string,
  itemId: string,
  payload: { replacementDate: string | null; notes?: string }
): Promise<OvertimeItemRecord> {
  const res = await apiClient.patch(
    `/hrd/overtime-requests/${requestId}/items/${itemId}/replacement-date`,
    payload
  );
  return res.data?.data || res.data;
}

// ===========================================================================
// 6. REKAP ABSENSI BULANAN (UPLOAD EXCEL / TXT) (/hrd/attendance)
// ===========================================================================

export type AttendanceLocation = 'AUTO' | 'CIKARANG' | 'DELIVERY' | 'JAKARTA' | 'OTHER';

export interface AttendanceMonthlyRecapRow {
  employeeId?: string | null;
  employeeNik?: string | null;
  employeeName: string;
  rawName?: string;
  isMatched: boolean;
  department?: string | null;
  sourceLocation?: string | null;
  presentDays: number;
  businessTripDays: number;
  dayOffSwapDays: number;
  onTimeDays: number;
  lateDays: number;
  lateMinutesTotal: number;
  singleTapDays: number;
  totalWorkHours: number;
  leaveDays: number;
  sickDays: number;
  permitDays: number;
  overtimeHoursApproved: number;
  overtimeHoursPaid: number;
  overtimeHoursTimeOff: number;
}

export interface AttendanceMonthlyRecapResponse {
  periodYear: number;
  periodMonth: number;
  availablePeriods: string[]; // e.g. ["2026-11", "2026-07"]
  summary: {
    totalEmployees: number;
    avgPresentDays: number;
    totalLateDays: number;
    totalSingleTapDays: number;
    totalOvertimeHours: number;
  };
  rows: AttendanceMonthlyRecapRow[];
}

export interface AttendanceDailyLogRecord {
  id: string;
  attendanceDate: string;
  sourceLocation?: string;
  sourceType?: string | null;
  sourceDocumentNumber?: string | null;
  employeeId?: string | null;
  rawName?: string;
  employeeName?: string;
  checkIn?: string | null;
  checkOut?: string | null;
  rawPunches?: string[] | number;
  workHours?: number | null;
  lateMinutes?: number;
  attendanceStatus: string;
  notes?: string | null;
}

export interface AttendanceBatchRecord {
  id: string;
  fileName: string;
  sourceLocation?: string;
  uploadedByName?: string;
  totalRawLogs?: number;
  totalDailyRecords?: number;
  periodsDetected?: string[];
  unmatchedNames?: string[];
  createdAt?: string;
}

export interface AttendanceUploadResult {
  totalRawLogs: number;
  totalDailyRecords: number;
  insertedCount?: number;
  updatedCount?: number;
  skippedDuplicatesCount?: number;
  periodsDetected: string[];
  unmatchedNames: string[];
  message?: string;
}

export async function uploadAttendanceFilesApi(
  files: File[],
  opts: {
    sourceLocation?: AttendanceLocation;
    periodYear?: number;
    periodMonth?: number;
    workStartTime?: string;
    workEndTime?: string;
  } = {}
): Promise<AttendanceUploadResult> {
  const fd = new FormData();
  files.forEach((f) => fd.append('files', f));
  fd.append('source_location', opts.sourceLocation || 'AUTO');
  if (opts.periodYear) fd.append('period_year', String(opts.periodYear));
  if (opts.periodMonth) fd.append('period_month', String(opts.periodMonth));
  if (opts.workStartTime) fd.append('work_start_time', opts.workStartTime);
  if (opts.workEndTime) fd.append('work_end_time', opts.workEndTime);

  const res = await apiClient.post('/hrd/attendance/upload', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const d = res.data?.data ?? res.data ?? {};
  return {
    totalRawLogs: Number(d.totalRawLogs ?? d.total_raw_logs ?? 0),
    totalDailyRecords: Number(d.totalDailyRecords ?? d.total_daily_records ?? 0),
    insertedCount:
      d.insertedCount !== undefined || d.inserted_count !== undefined
        ? Number(d.insertedCount ?? d.inserted_count ?? 0)
        : undefined,
    updatedCount:
      d.updatedCount !== undefined || d.updated_count !== undefined
        ? Number(d.updatedCount ?? d.updated_count ?? 0)
        : undefined,
    skippedDuplicatesCount:
      d.skippedDuplicatesCount !== undefined || d.skipped_duplicates_count !== undefined
        ? Number(d.skippedDuplicatesCount ?? d.skipped_duplicates_count ?? 0)
        : undefined,
    periodsDetected: Array.isArray(d.periodsDetected ?? d.periods_detected)
      ? (d.periodsDetected ?? d.periods_detected)
      : [],
    unmatchedNames: Array.isArray(d.unmatchedNames ?? d.unmatched_names)
      ? (d.unmatchedNames ?? d.unmatched_names)
      : [],
    message: res.data?.message || d.message,
  };
}

export async function getAttendanceMonthlyRecapApi(params?: {
  year?: number;
  month?: number;
  sourceLocation?: string;
  department?: string;
  search?: string;
}): Promise<AttendanceMonthlyRecapResponse> {
  const query: Record<string, any> = {};
  if (params?.year) query.year = params.year;
  if (params?.month) query.month = params.month;
  if (params?.sourceLocation && params.sourceLocation !== 'ALL') {
    query.source_location = params.sourceLocation;
  }
  if (params?.department && params.department !== 'ALL') query.department = params.department;
  if (params?.search) query.search = params.search;

  const res = await apiClient.get('/hrd/attendance/monthly-recap', { params: query });
  const raw = res.data?.data ?? res.data ?? {};
  const rawRows: any[] = Array.isArray(raw.rows ?? raw.items ?? raw.employees)
    ? (raw.rows ?? raw.items ?? raw.employees)
    : [];
  const rawSummary = raw.summary ?? {};

  return {
    periodYear: Number(raw.periodYear ?? raw.period_year ?? params?.year ?? new Date().getFullYear()),
    periodMonth: Number(raw.periodMonth ?? raw.period_month ?? params?.month ?? new Date().getMonth() + 1),
    availablePeriods: Array.isArray(raw.availablePeriods ?? raw.available_periods)
      ? (raw.availablePeriods ?? raw.available_periods)
      : [],
    summary: {
      totalEmployees: Number(rawSummary.totalEmployees ?? rawSummary.total_employees ?? rawRows.length),
      avgPresentDays: Number(rawSummary.avgPresentDays ?? rawSummary.avg_present_days ?? 0),
      totalLateDays: Number(rawSummary.totalLateDays ?? rawSummary.total_late_days ?? 0),
      totalSingleTapDays: Number(rawSummary.totalSingleTapDays ?? rawSummary.total_single_tap_days ?? 0),
      totalOvertimeHours: Number(rawSummary.totalOvertimeHours ?? rawSummary.total_overtime_hours ?? 0),
    },
    rows: rawRows.map((r: any) => ({
      employeeId: r.employeeId ?? r.employee_id ?? null,
      employeeNik: r.employeeNik ?? r.employee_nik ?? r.nik ?? null,
      employeeName: String(r.employeeName ?? r.employee_name ?? r.rawName ?? r.raw_name ?? '-'),
      rawName: r.rawName ?? r.raw_name ?? r.employeeName ?? r.employee_name ?? '',
      isMatched: Boolean(r.isMatched ?? r.is_matched ?? Boolean(r.employeeId ?? r.employee_id)),
      department: r.department ?? null,
      sourceLocation: r.sourceLocation ?? r.source_location ?? null,
      presentDays: Number(r.totalPresentDays ?? r.total_present_days ?? r.presentDays ?? r.present_days ?? 0),
      businessTripDays: Number(r.businessTripDays ?? r.business_trip_days ?? 0),
      dayOffSwapDays: Number(r.dayOffSwapDays ?? r.day_off_swap_days ?? 0),
      onTimeDays: Number(r.onTimeDays ?? r.on_time_days ?? 0),
      lateDays: Number(r.lateDays ?? r.late_days ?? 0),
      lateMinutesTotal: Number(r.lateMinutesTotal ?? r.late_minutes_total ?? 0),
      singleTapDays: Number(r.singleTapDays ?? r.single_tap_days ?? 0),
      totalWorkHours: Number(r.totalWorkHours ?? r.total_work_hours ?? 0),
      leaveDays: Number(r.approvedLeaveDays ?? r.approved_leave_days ?? r.leaveDays ?? r.leave_days ?? 0),
      sickDays: Number(r.approvedSickDays ?? r.approved_sick_days ?? r.sickDays ?? r.sick_days ?? 0),
      permitDays: Number(r.approvedPermitDays ?? r.approved_permit_days ?? r.permitDays ?? r.permit_days ?? 0),
      overtimeHoursApproved: Number(r.overtimeHoursApproved ?? r.overtime_hours_approved ?? 0),
      overtimeHoursPaid: Number(r.overtimeHoursPaid ?? r.overtime_hours_paid ?? 0),
      overtimeHoursTimeOff: Number(r.overtimeHoursTimeOff ?? r.overtime_hours_time_off ?? 0),
    })),
  };
}

export async function getAttendanceDailyLogsApi(params?: {
  year?: number;
  month?: number;
  employeeId?: string;
  rawName?: string;
  attendanceStatus?: string;
}): Promise<AttendanceDailyLogRecord[]> {
  const query: Record<string, any> = {};
  if (params?.year) query.year = params.year;
  if (params?.month) query.month = params.month;
  if (params?.employeeId) query.employee_id = params.employeeId;
  if (params?.rawName) query.raw_name = params.rawName;
  if (params?.attendanceStatus && params.attendanceStatus !== 'ALL') {
    query.attendance_status = params.attendanceStatus;
  }

  const res = await apiClient.get('/hrd/attendance/daily-logs', { params: query });
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((r: any) => ({
    id: String(r.id ?? ''),
    attendanceDate: String(r.attendanceDate ?? r.attendance_date ?? ''),
    sourceLocation: r.sourceLocation ?? r.source_location ?? '-',
    sourceType: r.sourceType ?? r.source_type ?? null,
    sourceDocumentNumber: r.sourceDocumentNumber ?? r.source_document_number ?? null,
    employeeId: r.employeeId ?? r.employee_id ?? null,
    rawName: r.rawName ?? r.raw_name ?? '',
    employeeName: r.employeeName ?? r.employee_name ?? '',
    checkIn: r.checkIn ?? r.check_in ?? null,
    checkOut: r.checkOut ?? r.check_out ?? null,
    rawPunches: r.rawPunches ?? r.raw_punches,
    workHours: r.workHours ?? r.work_hours ?? null,
    lateMinutes: Number(r.lateMinutes ?? r.late_minutes ?? 0),
    attendanceStatus: String(r.attendanceStatus ?? r.attendance_status ?? 'PRESENT'),
    notes: r.notes ?? null,
  }));
}

export async function updateAttendanceDailyLogApi(
  logId: string,
  payload: {
    checkIn?: string;
    checkOut?: string;
    attendanceStatus?: string;
    lateMinutes?: number;
    notes?: string;
  }
): Promise<AttendanceDailyLogRecord> {
  const res = await apiClient.patch(`/hrd/attendance/daily-logs/${logId}`, payload);
  return res.data?.data || res.data;
}

export async function linkAttendanceEmployeeApi(
  rawName: string,
  employeeId: string
): Promise<any> {
  const res = await apiClient.post('/hrd/attendance/link-employee', {
    rawName,
    employeeId,
  });
  return res.data?.data || res.data;
}

export async function getAttendanceBatchesApi(): Promise<AttendanceBatchRecord[]> {
  const res = await apiClient.get('/hrd/attendance/batches');
  const payload = res.data;
  const list: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  return list.map((b: any) => ({
    id: String(b.id ?? ''),
    fileName: String(b.fileName ?? b.file_name ?? b.filename ?? '-'),
    sourceLocation: b.sourceLocation ?? b.source_location ?? '-',
    uploadedByName: b.uploadedByName ?? b.uploaded_by_name ?? b.uploadedBy ?? '-',
    totalRawLogs: Number(b.totalRawLogs ?? b.total_raw_logs ?? 0),
    totalDailyRecords: Number(b.totalDailyRecords ?? b.total_daily_records ?? 0),
    periodsDetected: Array.isArray(b.periodsDetected ?? b.periods_detected)
      ? (b.periodsDetected ?? b.periods_detected)
      : [],
    unmatchedNames: Array.isArray(b.unmatchedNames ?? b.unmatched_names)
      ? (b.unmatchedNames ?? b.unmatched_names)
      : [],
    createdAt: b.createdAt ?? b.created_at ?? '',
  }));
}

export async function deleteAttendanceBatchApi(batchId: string): Promise<void> {
  await apiClient.delete(`/hrd/attendance/batches/${batchId}`);
}

export async function syncAttendanceFormsApi(params?: {
  year?: number;
  month?: number;
}): Promise<{ message?: string; syncedCount?: number; data?: any }> {
  const query: Record<string, any> = {};
  if (params?.year) query.year = params.year;
  if (params?.month) query.month = params.month;
  const res = await apiClient.post('/hrd/attendance/sync-forms', null, { params: query });
  const d = res.data?.data ?? res.data ?? {};
  return {
    message: res.data?.message || d?.message,
    syncedCount: Number(d?.syncedCount ?? d?.synced_count ?? d?.totalSynced ?? d?.total_synced ?? 0),
    data: d,
  };
}
