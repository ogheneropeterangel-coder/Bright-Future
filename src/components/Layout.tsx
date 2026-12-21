import React, { useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { Menu, X } from 'lucide-react';

const ROUTE_TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/students': 'Students',
  '/admin/graduation': 'Student Graduation',
  '/admin/alumni': 'Alumni Directory',
  '/admin/teachers': 'Teachers',
  '/admin/classes': 'Classes',
  '/admin/subjects': 'Subjects',
  '/admin/scores': 'Manage Scores',
  '/admin/results': 'Academic Results & Report Cards',
  '/admin/attendance': 'Attendance Register',
  '/admin/idcards': 'Student ID Cards',
  '/admin/permits': 'Exam Permits',
  '/admin/promotion': 'Student Promotion',
  '/admin/transcript': 'Academic Transcripts',
  '/admin/fees': 'Fee Status Checker',
  '/admin/fee-standards': 'Fee Standards',
  '/admin/settings': 'School Settings',
  '/cashier': 'Cashier Dashboard',
  '/cashier/fees': 'Fee Management',
  '/cashier/debt': 'Debt Management',
  '/cashier/fee-standards': 'Fee Standards',
  '/cashier/students': 'Students List',
  '/teacher': 'Teacher Dashboard',
  '/teacher/attendance': 'Daily Attendance',
  '/teacher/scores': 'Manage Scores',
  '/teacher/students': 'My Students',
  '/teacher/results': 'View Results',
  '/student': 'Student Portal',
  '/exam_officer': 'Exam Officer Dashboard',
};

export function Layout() {
  const { user, loading, settings } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#1B4FD8] rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const pageTitle = ROUTE_TITLES[pathname] || settings?.school_name || 'Bright Future College';

  return (
    <div className="flex h-screen bg-[#F8FAFC] overflow-hidden">
      {/* Mobile Drawer Backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-[#1E293B]/50 backdrop-blur-[2px] z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Rail */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-200 ease-out lg:relative lg:translate-x-0 shrink-0
          ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        <Sidebar onClose={() => setIsSidebarOpen(false)} />
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Clean Contextual Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 md:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              {isSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <span className="text-sm font-semibold text-[#1E293B] truncate">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
            <span className="hidden sm:inline font-medium text-slate-700">
              {settings?.school_name || 'Bright Future College'}
            </span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              {settings?.current_session || '2025/2026'}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="font-medium text-[#1B4FD8]">
              {settings?.current_term ? `${settings.current_term} Term` : '1st Term'}
            </span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
