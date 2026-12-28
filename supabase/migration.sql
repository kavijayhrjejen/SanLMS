-- ============================================================================
-- Meridian Academy LMS — Supabase PostgreSQL Schema & Upgrade Migration
-- Run in Supabase SQL Editor. Idempotent (safe to re-run).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. White-Label Site Settings (single row id = 1)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name TEXT NOT NULL DEFAULT 'Meridian Academy',
  logo_url TEXT DEFAULT '',
  favicon_url TEXT DEFAULT '',
  support_whatsapp TEXT DEFAULT 'https://wa.me/94770000000',
  instructor_name TEXT DEFAULT 'Chief Instructor',
  current_month TEXT DEFAULT 'May 2026',
  bank_details JSONB NOT NULL DEFAULT '{
    "bankName": "Commercial Bank of Ceylon PLC",
    "branchName": "Colombo Branch",
    "accountName": "Meridian Academy",
    "accountNumber": "8004 5921 7730",
    "instructions": "Include your Student ID and Batch name in the transfer remark."
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.site_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 2. Users (linked 1:1 to auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  student_code TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  school TEXT DEFAULT '',
  district TEXT DEFAULT '',
  role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked', 'pending')),
  active_session_id TEXT,
  tute_dispatch_status VARCHAR(20) NOT NULL DEFAULT 'not_dispatched' CHECK (tute_dispatch_status IN ('dispatched', 'not_dispatched')),
  tute_tracking_url TEXT,
  last_paper_score INTEGER,
  last_paper_rank INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add Single Device Session Lock & simple tute dispatch columns if upgrading existing table
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS active_session_id TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS student_code TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS school TEXT DEFAULT '';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS district TEXT DEFAULT '';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tute_dispatch_status VARCHAR(20) NOT NULL DEFAULT 'not_dispatched';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tute_tracking_url TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS last_paper_score INTEGER;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS last_paper_rank INTEGER;

-- 3. Batches
CREATE TABLE IF NOT EXISTS public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  exam_type TEXT DEFAULT '',
  subject TEXT NOT NULL,
  instructor TEXT NOT NULL DEFAULT '',
  monthly_fee INTEGER NOT NULL DEFAULT 0,
  medium VARCHAR(20) NOT NULL DEFAULT 'English',
  schedule_summary TEXT DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Allow any free-text category/level on existing batches tables
ALTER TABLE public.batches DROP CONSTRAINT IF EXISTS batches_exam_type_check;
ALTER TABLE public.batches ALTER COLUMN exam_type TYPE TEXT;
ALTER TABLE public.batches ALTER COLUMN exam_type SET DEFAULT '';
ALTER TABLE public.batches ALTER COLUMN exam_type DROP NOT NULL;

-- 4. Enrollments (many-to-many Users <-> Batches)
CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, batch_id)
);

-- 5. Lessons (Zero-cost YouTube Unlisted + Google Drive View-only PDF)
CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  lesson_number TEXT NOT NULL DEFAULT 'L-01',
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 90,
  youtube_video_id TEXT NOT NULL,
  tute_title TEXT DEFAULT '',
  drive_tute_url TEXT DEFAULT '',
  tute_pages INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing lessons columns safely
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS lesson_number TEXT NOT NULL DEFAULT 'L-01';
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 90;
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS tute_title TEXT DEFAULT '';
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS drive_tute_url TEXT DEFAULT '';
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS tute_pages INTEGER DEFAULT 0;

-- 6. Live Classes (Flexible Regular, Extra, Revision, Paper Discussion + Reschedule/Cancel)
CREATE TABLE IF NOT EXISTS public.live_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  topic TEXT DEFAULT '',
  platform VARCHAR(30) NOT NULL DEFAULT 'Zoom',
  meeting_url TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  instructor TEXT DEFAULT '',
  session_type VARCHAR(30) NOT NULL DEFAULT 'regular'
    CHECK (session_type IN ('regular', 'extra', 'revision', 'paper_discussion')),
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'rescheduled', 'cancelled', 'completed')),
  original_scheduled_at TIMESTAMPTZ,
  change_note TEXT,
  is_live_now BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing live_classes columns safely
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS topic TEXT DEFAULT '';
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS platform VARCHAR(30) NOT NULL DEFAULT 'Zoom';
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS instructor TEXT DEFAULT '';
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS session_type VARCHAR(30) NOT NULL DEFAULT 'regular';
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'scheduled';
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS original_scheduled_at TIMESTAMPTZ;
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS change_note TEXT;
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 120;
ALTER TABLE public.live_classes ADD COLUMN IF NOT EXISTS is_live_now BOOLEAN NOT NULL DEFAULT FALSE;

-- 7. Batch Notice Board
CREATE TABLE IF NOT EXISTS public.notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Payments (Cloudflare R2 Bank Slips + Manual Verification)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  amount INTEGER NOT NULL,
  reference_no TEXT DEFAULT '',
  slip_key TEXT NOT NULL,
  slip_file_name TEXT DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing payments columns safely
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reference_no TEXT DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS slip_file_name TEXT DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_enrollments_user ON public.enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_batch ON public.enrollments(batch_id);
CREATE INDEX IF NOT EXISTS idx_lessons_batch_month ON public.lessons(batch_id, month);
CREATE INDEX IF NOT EXISTS idx_live_classes_batch_sched ON public.live_classes(batch_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_notices_batch_created ON public.notices(batch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status_created ON public.payments(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments(user_id);

-- Row Level Security (Server API routes use service role; direct client access restricted)
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read site_settings" ON public.site_settings;
CREATE POLICY "Public read site_settings" ON public.site_settings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users read own profile" ON public.users;
CREATE POLICY "Users read own profile" ON public.users
  FOR SELECT USING (auth.uid() = id);

-- 9. Multiple Printed Tute Packs per Student
CREATE TABLE IF NOT EXISTS public.tute_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  month TEXT DEFAULT '',
  batch_name TEXT DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'not_dispatched'
    CHECK (status IN ('dispatched', 'not_dispatched')),
  tracking_url TEXT DEFAULT '',
  dispatched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tute_dispatches_user ON public.tute_dispatches(user_id);
ALTER TABLE public.tute_dispatches ENABLE ROW LEVEL SECURITY;

