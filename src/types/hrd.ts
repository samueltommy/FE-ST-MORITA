export type EmploymentStatus =
  | 'PERMANENT'
  | 'CONTRACT'
  | 'DAILY'
  | 'PROBATION'
  | 'INTERNSHIP'
  | 'RESIGNED';

export type MaritalStatus = 'SINGLE' | 'MARRIED';

export type UserLevel =
  | 'L0_SUPER_ADMIN'
  | 'L1_DIREKSI'
  | 'L2_MANAGER'
  | 'L3_STAFF'
  | 'L4_EXTERNAL';

export type TrainingCategory =
  | 'K3_SAFETY'
  | 'ISO_QUALITY'
  | 'TECHNICAL'
  | 'SOFT_SKILL'
  | 'LEADERSHIP'
  | 'COMPLIANCE'
  | 'ONBOARDING'
  | 'OTHER';

export type TrainingStatus = 'PLANNED' | 'ONGOING' | 'COMPLETED' | 'CANCELLED';

export type ParticipantAttendanceStatus =
  | 'REGISTERED'
  | 'ATTENDED'
  | 'PASSED'
  | 'FAILED'
  | 'ABSENT';

export interface ChildInfo {
  name: string;
  age: number;
}

export interface ContractHistoryItem {
  extensionNo?: number;
  extension_no?: number;
  startDate?: string;
  start_date?: string;
  endDate?: string;
  end_date?: string;
  notes?: string | null;
}

export interface ContractExtendPayload {
  new_start_date: string; // YYYY-MM-DD
  new_end_date: string;   // YYYY-MM-DD
  notes?: string | null;
}

export interface ProvisionAccountPayload {
  username?: string;
  email?: string;
  password?: string;
  user_level?: UserLevel | string;
  department_access?: string[];
}

export interface TrainingParticipantOut {
  id: string;
  trainingId: string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  employeeDepartment: string;
  employmentStatus?: EmploymentStatus | string | null;
  attendanceStatus: ParticipantAttendanceStatus | string;
  score: number | null;
  certificateNumber: string | null;
  certificateUrl: string | null;
  certificateIssuedDate: string | null;
  certificateExpiryDate: string | null;
  certificateIsExpired: boolean;
  certificateDaysUntilExpiry: number | null;
  notes: string | null;
  createdAt?: string;
}

export interface TrainingProgramOut {
  id: string;
  trainingCode: string;
  title: string;
  category: TrainingCategory | string;
  organizer: string | null;
  instructor: string | null;
  location: string | null;
  startDate: string;
  endDate: string | null;
  durationHours: number | null;
  targetDepartments: string[];
  status: TrainingStatus | string;
  description: string | null;
  costTotal: number | null;
  createdBy: string | null;
  participantCount: number;
  attendedCount: number;
  passedCount: number;
  certifiedCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TrainingProgramDetailOut extends TrainingProgramOut {
  participants: TrainingParticipantOut[];
}

export interface TrainingProgramCreatePayload {
  training_code?: string;
  title: string;
  category: TrainingCategory | string;
  organizer?: string | null;
  instructor?: string | null;
  location?: string | null;
  start_date: string;
  end_date?: string | null;
  duration_hours?: number | null;
  target_departments?: string[];
  status?: TrainingStatus | string;
  description?: string | null;
  cost_total?: number | null;
  employee_ids?: string[];
  enroll_departments?: string[];
  enroll_all_active?: boolean;
}

export interface TrainingBulkAddPayload {
  employee_ids?: string[];
  departments?: string[];
  enroll_all_active?: boolean;
  attendance_status?: ParticipantAttendanceStatus | string;
  notes?: string | null;
}

export interface TrainingBulkUpdatePayload {
  participant_ids?: string[];
  attendance_status?: ParticipantAttendanceStatus | string;
  score?: number | null;
  certificate_issued_date?: string | null;
  certificate_expiry_date?: string | null;
  auto_generate_certificate_numbers?: boolean;
  notes?: string | null;
}

export interface EmployeeTrainingRecordOut {
  participantId: string;
  trainingId: string;
  trainingCode: string;
  title: string;
  category: TrainingCategory | string;
  organizer: string | null;
  instructor: string | null;
  location: string | null;
  startDate: string;
  endDate: string | null;
  durationHours: number | null;
  trainingStatus: TrainingStatus | string;
  employeeId: string;
  employeeNik: string;
  employeeName: string;
  employeeDepartment: string;
  attendanceStatus: ParticipantAttendanceStatus | string;
  score: number | null;
  certificateNumber: string | null;
  certificateUrl: string | null;
  certificateIssuedDate: string | null;
  certificateExpiryDate: string | null;
  certificateIsExpired: boolean;
  certificateDaysUntilExpiry: number | null;
  notes: string | null;
}
