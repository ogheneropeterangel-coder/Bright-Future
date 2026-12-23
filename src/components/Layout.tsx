import React, { useEffect, useRef, useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { ChevronRight, GripVertical, Menu, X } from 'lucide-react';

const ROUTE_TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/students': 'Students',
  '/admin/graduation': 'Student Graduation',
  '/admin/alumni': 'Alumni Directory',
  '/admin/teachers': 'Teachers',
  '/admin/classes': 'Classes',
  '/admin/subjects': 'Subjects',
  '/admin/assignments': 'Homework & CBT',
  '/admin/scores': 'Manage Scores',
  '/admin/results': 'Academic Results & Report Cards',
  '/admin/attendance': 'Attendance Register',
  '/admin/idcards': 'Student ID Cards',
  '/admin/permits': 'Exam Permits',
  '/admin/promotion': 'Student Promotion',
  '/admin/transcript': 'Academic Transcripts',
  '/admin/fees': 'Fee Status Checker',
  '/admin/fee-standards': 'Fee Standards',
  '/admin/audit-logs': 'Activity & Audit Trail',
  '/admin/settings': 'School Settings',
  '/cashier': 'Cashier Dashboard',
  '/cashier/fees': 'Fee Management',
  '/cashier/debt': 'Debt Management',
  '/cashier/fee-standards': 'Fee Standards',
  '/cashier/students': 'Students List',
  '/teacher': 'Teacher Dashboard',
  '/teacher/assignments': 'Homework & CBT',
  '/teacher/attendance': 'Daily Attendance',
  '/teacher/scores': 'Manage Scores',
  '/teacher/students': 'My Students',
  '/teacher/results': 'View Results',
  '/student': 'Student Portal',
  '/student/assignments': 'Homework & CBT',
  '/parent': 'Parent Portal',
  '/exam_officer': 'Exam Officer Dashboard',
};

export function Layout() {
  const { user, loading, settings } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('bfc_sidebar_width'));
    return saved >= 220 && saved <= 360 ? saved : 256;
  });
  const [isResizing, setIsResizing] = useState(false);
  const edgeSwipeStartX = useRef<number | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (!isResizing) return;

    const handlePointerMove = (e: PointerEvent) => {
      const next = Math.min(360, Math.max(220, e.clientX));
      setSidebarWidth(next);
    };

    const handlePointerUp = () => {
      setIsResizing(false);
      localStorage.setItem('bfc_sidebar_width', String(sidebarWidth));
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isResizing, sidebarWidth]);

  useEffect(() => {
    localStorage.setItem('bfc_sidebar_width', String(sidebarWidth));
  }, [sidebarWidth]);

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
    <div className="flex h-screen bg-[#F8FAFC] overflow-hidden relative">
      {/* Mobile Left-Edge Pull & Swipe Handle */}
      {!isSidebarOpen && (
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          onPointerDown={(e) => {
            edgeSwipeStartX.current = e.clientX;
          }}
          onPointerMove={(e) => {
            if (edgeSwipeStartX.current !== null && e.clientX - edgeSwipeStartX.current > 24) {
              edgeSwipeStartX.current = null;
              setIsSidebarOpen(true);
            }
          }}
          onPointerUp={() => {
            edgeSwipeStartX.current = null;
          }}
          aria-label="Open left navigation menu"
          className="no-print lg:hidden fixed left-0 top-1/2 -translate-y-1/2 z-30 w-5 h-16 bg-[#1E293B]/90 hover:bg-[#1B4FD8] text-white rounded-r-lg border border-l-0 border-slate-700 shadow-md flex items-center justify-center touch-none transition-colors"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Mobile Drawer Backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-[#1E293B]/50 backdrop-blur-[2px] z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Rail */}
      <aside
        style={{ ['--sidebar-w' as any]: `${sidebarWidth}px` }}
        className={`
          no-print fixed inset-y-0 left-0 z-50 w-64 lg:w-[var(--sidebar-w)] transform transition-transform duration-200 ease-out lg:relative lg:translate-x-0 shrink-0
          ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        <Sidebar onClose={() => setIsSidebarOpen(false)} />

        {/* Desktop Drag-to-Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to resize navigation width"
          title="Drag to resize navigation width"
          onPointerDown={(e) => {
            e.preventDefault();
            setIsResizing(true);
          }}
          className={`hidden lg:flex items-center justify-center absolute top-0 -right-1.5 bottom-0 w-3 cursor-col-resize z-30 group select-none ${
            isResizing ? 'bg-[#1B4FD8]/20' : ''
          }`}
        >
          <div
            className={`w-1 h-12 rounded-full flex items-center justify-center transition-colors ${
              isResizing
                ? 'bg-[#1B4FD8] text-white'
                : 'bg-slate-300/70 text-slate-600 opacity-0 group-hover:opacity-100'
            }`}
          >
            <GripVertical className="w-3 h-3" />
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Clean Contextual Top Bar */}
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 md:px-8 flex items-center justify-between gap-4 shrink-0">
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
