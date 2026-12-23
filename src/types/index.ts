export type Role = 'admin' | 'teacher' | 'student' | 'cashier' | 'exam_officer' | 'parent';

export interface Announcement {
  id: string;
  title: string;
  content: string;
  sender_id: string;
  target_role: 'all' | 'teacher' | 'student' | 'parent';
  target_class_id?: number | null;
  created_at: string;
}

export interface Profile {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: Role;
  created_at: string;
}

export interface FeeItem {
  name: string;
  amount: number;
}

export interface FeeStandard {
  id: number;
  class_id: number;
  term: string;
  session: string;
  amount: number;
  items?: FeeItem[];
  class?: Class;
}

export interface FeeRecord {
  id: number;
  student_id: number;
  term: string;
  session: string;
  total_amount: number;
  waiver_amount?: number;
  waiver_reason?: string;
  fee_items?: FeeItem[];
  amount_paid: number;
  balance: number;
  status: 'Paid' | 'Partial' | 'Not Paid';
  results_locked: boolean;
  last_updated_by?: string;
  updated_at: string;
  student?: Student;
  transactions?: FeeTransaction[];
}

export interface FeeTransaction {
  id: number;
  student_id: number;
  fee_record_id: number;
  amount: number;
  payment_method: 'Cash' | 'Bank Transfer' | 'POS' | 'Online';
  received_by: string;
  term: string;
  session: string;
  notes?: string;
  transaction_date: string;
  receipt_number?: string;
  cashier?: Profile;
}

export interface Class {
  id: number;
  class_name: string;
  teacher_id?: string;
  created_at: string;
  teacher?: Profile;
}

export interface Subject {
  id: number;
  subject_name: string;
  created_at: string;
}

export interface Student {
  id: number;
  first_name: string;
  last_name: string;
  middle_name?: string;
  gender: 'Male' | 'Female' | 'Other';
  admission_number: string;
  class_id?: number;
  teacher_id?: string;
  parent_name?: string;
  parent_contact?: string;
  address?: string;
  category?: string;
  status?: 'Active' | 'Graduated' | 'Withdrawn';
  graduation_year?: number;
  graduation_session?: string;
  former_class_id?: number;
  created_at: string;
  class?: Class;
  teacher?: Profile;
}

export interface ParentStudent {
  id: number;
  parent_id: string;
  student_id: number;
  relationship: string;
  created_at: string;
  parent?: Profile;
  student?: Student;
}

export interface StudentEnrollment {
  id: number;
  student_id: number;
  class_id?: number;
  session: string;
  term?: string;
  promoted_at: string;
  class?: Class;
}

export interface Result {
  id: number;
  student_id: number;
  subject_id: number;
  class_id: number;
  term: string;
  session: string;
  assgnt1_score?: number;
  assgnt2_score?: number;
  ca1_score: number;
  ca2_score: number;
  exam_score: number;
  total_score: number;
  teacher_comment?: string;
  teacher_sign?: string;
  created_at: string;
  student?: Student;
  subject?: Subject;
  class?: Class;
}

export interface Settings {
  id: number;
  school_name: string;
  school_address?: string;
  school_logo_url?: string;
  school_motto?: string;
  current_term: string;
  current_session: string;
  end_of_term?: string;
  next_term_begins?: string;
  principal_signature_url?: string;
  id_card_header_color?: string;
  id_card_accent_color?: string;
  id_card_font_style?: 'helvetica' | 'times' | 'courier';
  id_card_primary_text_color?: string;
}

export interface Attendance {
  id: number;
  student_id: number;
  class_id: number;
  date: string;
  status: 'Present' | 'Absent';
  remark?: string;
  term: string;
  session: string;
  created_at: string;
  student?: Student;
}

export interface TimetableEntry {
  id: number;
  class_id: number;
  subject_id?: number | null;
  teacher_id?: string | null;
  day_of_week: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  period_number: number;
  start_time: string;
  end_time: string;
  room?: string;
  custom_label?: string;
  created_at: string;
  class?: Class;
  subject?: Subject;
  teacher?: Profile;
}

export interface AssignmentQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  points: number;
}

export interface Assignment {
  id: number;
  class_id: number;
  subject_id: number;
  teacher_id?: string;
  title: string;
  instructions?: string;
  assignment_type: 'homework' | 'cbt';
  questions?: AssignmentQuestion[];
  max_score: number;
  due_date?: string;
  term: string;
  session: string;
  is_published: boolean;
  created_at: string;
  class?: Class;
  subject?: Subject;
  teacher?: Profile;
}

export interface AssignmentSubmission {
  id: number;
  assignment_id: number;
  student_id: number;
  response_text?: string;
  answers?: Record<string, number>;
  score?: number | null;
  teacher_feedback?: string;
  status: 'Submitted' | 'Graded';
  submitted_at: string;
  graded_at?: string;
  student?: Student;
}

export interface AuditLog {
  id: number;
  actor_id?: string;
  actor_name?: string;
  actor_role?: string;
  action: string;
  entity_table: string;
  entity_id?: string;
  summary: string;
  details?: Record<string, unknown>;
  created_at: string;
}
