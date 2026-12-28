export type UserRole = 'student' | 'admin';

export type ExamType = string;

export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export type MonthlyCardStatus = 'paid' | 'pending' | 'unpaid';

export type LiveSessionType = 'regular' | 'extra' | 'revision' | 'paper_discussion';

export type LiveClassStatus = 'scheduled' | 'rescheduled' | 'cancelled' | 'completed';

export type TuteDispatchStatus = 'dispatched' | 'not_dispatched';

export interface TutePack {
  id: string;
  title: string;
  month: string;
  batch_name?: string;
  status: TuteDispatchStatus;
  tracking_url: string;
  dispatched_at: string | null;
}

export interface BankAccountDetails {
  bankName: string;
  branchName: string;
  accountName: string;
  accountNumber: string;
  instructions: string;
}

export interface SiteSettings {
  id: number;
  site_name: string;
  logo_url: string;
  favicon_url: string;
  support_whatsapp: string;
  instructor_name: string;
  current_month: string;
  bank_details: BankAccountDetails;
  updated_at?: string;
}

export interface UserProfile {
  id: string;
  student_code: string | null;
  full_name: string;
  email: string;
  phone: string;
  school: string;
  district: string;
  role: UserRole;
  status: 'active' | 'blocked' | 'pending';
  active_session_id?: string | null;
  tute_dispatch_status: TuteDispatchStatus;
  tute_tracking_url: string | null;
  tute_packs?: TutePack[];
  last_paper_score: number | null;
  last_paper_rank: number | null;
  created_at?: string;
  enrolled_batch_ids?: string[];
  monthly_card_status?: Record<string, MonthlyCardStatus>;
}

export interface Batch {
  id: string;
  name: string;
  exam_type: ExamType;
  subject: string;
  instructor: string;
  monthly_fee: number;
  medium: string;
  schedule_summary: string;
  active: boolean;
  enrolled_count?: number;
  created_at?: string;
}

export interface LiveClass {
  id: string;
  batch_id: string;
  batch_name?: string;
  title: string;
  topic: string;
  platform: 'Zoom' | 'YouTube Live';
  meeting_url: string;
  scheduled_at: string;
  duration_minutes: number;
  instructor: string;
  session_type: LiveSessionType;
  status: LiveClassStatus;
  original_scheduled_at: string | null;
  change_note: string | null;
  is_live_now: boolean;
  created_at?: string;
}

export interface BatchNotice {
  id: string;
  batch_id: string;
  batch_name?: string;
  title: string;
  message: string;
  created_at: string;
}

export interface Lesson {
  id: string;
  batch_id: string;
  batch_name?: string;
  month: string;
  lesson_number: string;
  title: string;
  description: string;
  duration_minutes: number;
  youtube_video_id: string;
  tute_title: string;
  drive_tute_url: string;
  tute_pages: number;
  created_at?: string;
}

export interface PaymentRecord {
  id: string;
  user_id: string;
  batch_id: string;
  student_name?: string;
  student_code?: string;
  student_phone?: string;
  batch_name?: string;
  month: string;
  amount: number;
  reference_no: string;
  slip_key: string;
  slip_file_name: string;
  status: PaymentStatus;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'default' | 'success' | 'warning';
}

export interface SystemConfigStatus {
  supabaseConfigured: boolean;
  r2Configured: boolean;
}
