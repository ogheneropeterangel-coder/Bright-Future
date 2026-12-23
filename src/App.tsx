import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Settings as SettingsIcon } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { DashboardSkeleton } from './components/ui/LoadingStates';
import { getHomeRoute } from './lib/utils';
import { Role } from './types';

// Auth & Verification Pages
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const VerifyReport = lazy(() => import('./pages/VerifyReport'));

// Admin Pages
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const Students = lazy(() => import('./pages/admin/Students'));
const Graduation = lazy(() => import('./pages/admin/Graduation'));
const Alumni = lazy(() => import('./pages/admin/Alumni'));
const Teachers = lazy(() => import('./pages/admin/Teachers'));
const Classes = lazy(() => import('./pages/admin/Classes'));
const Subjects = lazy(() => import('./pages/admin/Subjects'));
const Results = lazy(() => import('./pages/admin/Results'));
const ExamPermits = lazy(() => import('./pages/admin/ExamPermits'));
const Promotion = lazy(() => import('./pages/admin/Promotion'));
const Attendance = lazy(() => import('./pages/admin/Attendance'));
const IDCards = lazy(() => import('./pages/admin/IDCards'));
const Transcript = lazy(() => import('./pages/admin/Transcript'));
const FeeStatusChecker = lazy(() => import('./pages/admin/FeeStatusChecker'));
const FeeStandards = lazy(() => import('./pages/admin/FeeStandards'));
const SettingsPage = lazy(() => import('./pages/admin/Settings'));
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'));

// Shared Academic Modules
const Assignments = lazy(() => import('./pages/shared/Assignments'));

// Cashier Pages
const CashierDashboard = lazy(() => import('./pages/cashier/Dashboard'));
const FeeManagement = lazy(() => import('./pages/cashier/FeeManagement'));
const DebtManagement = lazy(() => import('./pages/cashier/DebtManagement'));

// Teacher Pages
const TeacherDashboard = lazy(() => import('./pages/teacher/Dashboard'));
const Scores = lazy(() => import('./pages/teacher/Scores'));
const TeacherAttendance = lazy(() => import('./pages/teacher/Attendance'));

// Student & Parent Pages
const StudentDashboard = lazy(() => import('./pages/student/Dashboard'));
const ParentDashboard = lazy(() => import('./pages/parent/Dashboard'));

// Exam Officer Pages
const ExamOfficerDashboard = lazy(() => import('./pages/exam_officer/Dashboard'));

function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: Role[];
  children: React.ReactElement;
}) {
  const { user, profile, loading } = useAuth();

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!profile) {
    return <DashboardSkeleton />;
  }

  if (!allowedRoles.includes(profile.role)) {
    return <Navigate to={getHomeRoute(profile.role)} replace />;
  }

  return children;
}

function RoleRedirect() {
  const { user, profile, loading } = useAuth();

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (!user || !profile) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getHomeRoute(profile.role)} replace />;
}

export default function App() {
  const isConfigured = (import.meta as any).env.VITE_SUPABASE_URL && (import.meta as any).env.VITE_SUPABASE_ANON_KEY;

  if (!isConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center border border-slate-200">
          <div className="w-12 h-12 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-center mx-auto mb-4">
            <SettingsIcon className="w-6 h-6 text-amber-600" />
          </div>
          <h1 className="text-xl font-bold text-[#1E293B] tracking-tight mb-2">Configuration Required</h1>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Please set your Supabase credentials in the <strong>Secrets</strong> panel (Settings menu) to start using the application.
          </p>
          <div className="space-y-3 text-left bg-slate-50 p-4 rounded-xl border border-slate-200 font-mono text-xs overflow-x-auto tabular-nums">
            <p className="font-semibold text-slate-500 uppercase tracking-wider text-[10px] mb-2">Current Config Status:</p>
            <div className="space-y-1">
              <p><span className="text-[#1B4FD8] font-semibold">URL:</span> {(import.meta as any).env.VITE_SUPABASE_URL ? `${(import.meta as any).env.VITE_SUPABASE_URL.trim()}${(import.meta as any).env.VITE_SUPABASE_URL !== (import.meta as any).env.VITE_SUPABASE_URL.trim() ? ' [HAS SPACES]' : ''}${/['"]/.test((import.meta as any).env.VITE_SUPABASE_URL) ? ' [HAS QUOTES]' : ''}` : 'MISSING'}</p>
              <p><span className="text-[#1B4FD8] font-semibold">KEY:</span> {(import.meta as any).env.VITE_SUPABASE_ANON_KEY ? `${(import.meta as any).env.VITE_SUPABASE_ANON_KEY.trim().substring(0, 10)}...${(import.meta as any).env.VITE_SUPABASE_ANON_KEY !== (import.meta as any).env.VITE_SUPABASE_ANON_KEY.trim() ? ' [HAS SPACES]' : ''}${/['"]/.test((import.meta as any).env.VITE_SUPABASE_ANON_KEY) ? ' [HAS QUOTES]' : ''}` : 'MISSING'}</p>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-4">
            Make sure there are no spaces or quotes in your Secrets values. If you've just set them, try refreshing the page.
          </p>
          <button 
            onClick={() => window.location.reload()}
            className="w-full mt-6 py-2.5 bg-[#1B4FD8] text-white rounded-lg text-sm font-semibold hover:bg-[#1846C2] transition-colors"
          >
            Refresh Page
          </button>
        </div>
      </div>
    );
  }

  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<DashboardSkeleton />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-report" element={<VerifyReport />} />
            
            <Route element={<Layout />}>
              {/* Admin Routes */}
              <Route path="/admin" element={<RequireRole allowedRoles={['admin']}><AdminDashboard /></RequireRole>} />
              <Route path="/admin/students" element={<RequireRole allowedRoles={['admin']}><Students /></RequireRole>} />
              <Route path="/admin/graduation" element={<RequireRole allowedRoles={['admin']}><Graduation /></RequireRole>} />
              <Route path="/admin/alumni" element={<RequireRole allowedRoles={['admin']}><Alumni /></RequireRole>} />
              <Route path="/admin/fees" element={<RequireRole allowedRoles={['admin']}><FeeStatusChecker /></RequireRole>} />
              <Route path="/admin/fee-standards" element={<RequireRole allowedRoles={['admin']}><FeeStandards /></RequireRole>} />
              <Route path="/admin/settings" element={<RequireRole allowedRoles={['admin']}><SettingsPage /></RequireRole>} />
              <Route path="/admin/audit-logs" element={<RequireRole allowedRoles={['admin']}><AuditLogs /></RequireRole>} />

              {/* Shared Admin & Exam Officer Routes */}
              <Route path="/admin/teachers" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Teachers /></RequireRole>} />
              <Route path="/admin/classes" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Classes /></RequireRole>} />
              <Route path="/admin/subjects" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Subjects /></RequireRole>} />
              <Route path="/admin/results" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Results /></RequireRole>} />
              <Route path="/admin/attendance" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Attendance /></RequireRole>} />
              <Route path="/admin/assignments" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Assignments /></RequireRole>} />
              <Route path="/admin/idcards" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><IDCards /></RequireRole>} />
              <Route path="/admin/transcript" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Transcript /></RequireRole>} />
              <Route path="/admin/permits" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><ExamPermits /></RequireRole>} />
              <Route path="/admin/promotion" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Promotion /></RequireRole>} />
              <Route path="/admin/scores" element={<RequireRole allowedRoles={['admin', 'exam_officer']}><Scores /></RequireRole>} />

              {/* Cashier Routes */}
              <Route path="/cashier" element={<RequireRole allowedRoles={['cashier', 'admin']}><CashierDashboard /></RequireRole>} />
              <Route path="/cashier/fees" element={<RequireRole allowedRoles={['cashier', 'admin']}><FeeManagement /></RequireRole>} />
              <Route path="/cashier/debt" element={<RequireRole allowedRoles={['cashier', 'admin']}><DebtManagement /></RequireRole>} />
              <Route path="/cashier/fee-standards" element={<RequireRole allowedRoles={['cashier', 'admin']}><FeeStandards /></RequireRole>} />
              <Route path="/cashier/students" element={<RequireRole allowedRoles={['cashier', 'admin']}><Students /></RequireRole>} />

              {/* Teacher Routes */}
              <Route path="/teacher" element={<RequireRole allowedRoles={['teacher', 'admin']}><TeacherDashboard /></RequireRole>} />
              <Route path="/teacher/attendance" element={<RequireRole allowedRoles={['teacher', 'admin']}><TeacherAttendance /></RequireRole>} />
              <Route path="/teacher/assignments" element={<RequireRole allowedRoles={['teacher', 'admin']}><Assignments /></RequireRole>} />
              <Route path="/teacher/scores" element={<RequireRole allowedRoles={['teacher', 'admin']}><Scores /></RequireRole>} />
              <Route path="/teacher/students" element={<RequireRole allowedRoles={['teacher', 'admin']}><Students /></RequireRole>} />
              <Route path="/teacher/results" element={<RequireRole allowedRoles={['teacher', 'admin']}><Results /></RequireRole>} />

              {/* Student & Parent Routes */}
              <Route path="/student" element={<RequireRole allowedRoles={['student', 'admin']}><StudentDashboard /></RequireRole>} />
              <Route path="/student/assignments" element={<RequireRole allowedRoles={['student', 'admin']}><Assignments /></RequireRole>} />
              <Route path="/parent" element={<RequireRole allowedRoles={['parent', 'admin']}><ParentDashboard /></RequireRole>} />

              {/* Exam Officer Routes */}
              <Route path="/exam_officer" element={<RequireRole allowedRoles={['exam_officer', 'admin']}><ExamOfficerDashboard /></RequireRole>} />
            </Route>

            <Route path="/" element={<RoleRedirect />} />
            <Route path="*" element={<RoleRedirect />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
