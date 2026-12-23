import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  School,
  UserRound,
  ClipboardList,
  Settings,
  LogOut,
  GraduationCap,
  TrendingUp,
  Wallet,
  Receipt,
  CalendarCheck,
  IdCard,
  FileCheck,
  Award,
  FileSpreadsheet,
  ArrowUpRight,
  KeyRound,
  X,
  Loader2,
  FileText,
  History,
  GripHorizontal
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { toast } from 'sonner';

interface NavGroup {
  title: string;
  items: { to: string; icon: React.ComponentType<{ className?: string }>; label: string }[];
}

export function Sidebar({ onClose }: { onClose?: () => void }) {
  const { profile, signOut, settings } = useAuth();
  const role = profile?.role;
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const navRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [scrollState, setScrollState] = useState({ top: 0, height: 1, client: 1 });
  const [isDraggingThumb, setIsDraggingThumb] = useState(false);
  const [isDraggingNav, setIsDraggingNav] = useState(false);
  const dragInfoRef = useRef<{
    mode: 'thumb' | 'nav' | null;
    startY: number;
    startScrollTop: number;
    moved: boolean;
  }>({ mode: null, startY: 0, startScrollTop: 0, moved: false });

  const updateScrollMetrics = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    setScrollState({
      top: el.scrollTop,
      height: Math.max(1, el.scrollHeight),
      client: Math.max(1, el.clientHeight),
    });
  }, []);

  useEffect(() => {
    updateScrollMetrics();
    const el = navRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateScrollMetrics());
    ro.observe(el);
    window.addEventListener('resize', updateScrollMetrics);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollMetrics);
    };
  }, [updateScrollMetrics, role]);

  const hasOverflow = scrollState.height > scrollState.client + 4;
  const thumbRatio = Math.min(1, scrollState.client / scrollState.height);
  const thumbHeightPct = Math.max(16, thumbRatio * 100);
  const maxScroll = Math.max(1, scrollState.height - scrollState.client);
  const thumbTopPct = (scrollState.top / maxScroll) * (100 - thumbHeightPct);

  const scrollFromTrackY = (clientY: number) => {
    const navEl = navRef.current;
    const trackEl = trackRef.current;
    if (!navEl || !trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const thumbPx = (thumbHeightPct / 100) * rect.height;
    const usable = Math.max(1, rect.height - thumbPx);
    const ratio = Math.min(1, Math.max(0, (clientY - rect.top - thumbPx / 2) / usable));
    navEl.scrollTop = ratio * (navEl.scrollHeight - navEl.clientHeight);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingThumb(true);
    dragInfoRef.current = {
      mode: 'thumb',
      startY: e.clientY,
      startScrollTop: navRef.current?.scrollTop || 0,
      moved: true,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollFromTrackY(e.clientY);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragInfoRef.current.mode !== 'thumb') return;
    e.preventDefault();
    scrollFromTrackY(e.clientY);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragInfoRef.current.mode === 'thumb') {
      dragInfoRef.current.mode = null;
      setIsDraggingThumb(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  const handleNavPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !hasOverflow) return;
    dragInfoRef.current = {
      mode: 'nav',
      startY: e.clientY,
      startScrollTop: navRef.current?.scrollTop || 0,
      moved: false,
    };
  };

  const handleNavPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (dragInfoRef.current.mode !== 'nav' || !navRef.current) return;
    const dy = e.clientY - dragInfoRef.current.startY;
    if (Math.abs(dy) > 6) {
      dragInfoRef.current.moved = true;
      setIsDraggingNav(true);
      navRef.current.scrollTop = dragInfoRef.current.startScrollTop - dy;
    }
  };

  const handleNavPointerUp = () => {
    if (dragInfoRef.current.mode === 'nav') {
      const wasDragged = dragInfoRef.current.moved;
      dragInfoRef.current.mode = null;
      setIsDraggingNav(false);
      if (wasDragged) {
        setTimeout(() => {
          dragInfoRef.current.moved = false;
        }, 50);
      }
    }
  };

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success('Password updated successfully');
      setShowPasswordModal(false);
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update password');
    } finally {
      setUpdatingPassword(false);
    }
  }

  const adminGroups: NavGroup[] = [
    {
      title: 'Overview',
      items: [
        { to: '/admin', icon: LayoutDashboard, label: 'Dashboard' },
      ],
    },
    {
      title: 'People & Records',
      items: [
        { to: '/admin/students', icon: Users, label: 'Students' },
        { to: '/admin/teachers', icon: UserRound, label: 'Teachers' },
        { to: '/admin/graduation', icon: GraduationCap, label: 'Graduation' },
        { to: '/admin/alumni', icon: Award, label: 'Alumni' },
        { to: '/admin/idcards', icon: IdCard, label: 'Student ID Cards' },
      ],
    },
    {
      title: 'Academics & Exams',
      items: [
        { to: '/admin/classes', icon: School, label: 'Classes' },
        { to: '/admin/subjects', icon: BookOpen, label: 'Subjects' },
        { to: '/admin/assignments', icon: FileText, label: 'Homework & CBT' },
        { to: '/admin/attendance', icon: CalendarCheck, label: 'Attendance' },
        { to: '/admin/scores', icon: ClipboardList, label: 'Manage Scores' },
        { to: '/admin/results', icon: FileSpreadsheet, label: 'Results' },
        { to: '/admin/permits', icon: FileCheck, label: 'Exam Permits' },
        { to: '/admin/promotion', icon: TrendingUp, label: 'Promotion' },
        { to: '/admin/transcript', icon: ArrowUpRight, label: 'Transcript' },
      ],
    },
    {
      title: 'Finance',
      items: [
        { to: '/admin/fees', icon: Wallet, label: 'Fee Status Checker' },
        { to: '/admin/fee-standards', icon: Receipt, label: 'Fee Standards' },
      ],
    },
    {
      title: 'Governance',
      items: [
        { to: '/admin/audit-logs', icon: History, label: 'Audit Logs' },
        { to: '/admin/settings', icon: Settings, label: 'Settings' },
      ],
    },
  ];

  const cashierGroups: NavGroup[] = [
    {
      title: 'Finance Portal',
      items: [
        { to: '/cashier', icon: LayoutDashboard, label: 'Dashboard' },
        { to: '/cashier/fees', icon: Wallet, label: 'Fee Management' },
        { to: '/cashier/debt', icon: TrendingUp, label: 'Debt Management' },
        { to: '/cashier/fee-standards', icon: Receipt, label: 'Fee Standards' },
        { to: '/cashier/students', icon: Users, label: 'Students List' },
      ],
    },
  ];

  const teacherGroups: NavGroup[] = [
    {
      title: 'Classroom',
      items: [
        { to: '/teacher', icon: LayoutDashboard, label: 'Dashboard' },
        { to: '/teacher/assignments', icon: FileText, label: 'Homework & CBT' },
        { to: '/teacher/attendance', icon: CalendarCheck, label: 'Daily Attendance' },
        { to: '/teacher/scores', icon: ClipboardList, label: 'Manage Scores' },
        { to: '/teacher/students', icon: Users, label: 'My Students' },
        { to: '/teacher/results', icon: FileSpreadsheet, label: 'View Results' },
      ],
    },
  ];

  const studentGroups: NavGroup[] = [
    {
      title: 'Student Portal',
      items: [
        { to: '/student', icon: LayoutDashboard, label: 'Dashboard' },
        { to: '/student/assignments', icon: FileText, label: 'Homework & CBT' },
      ],
    },
  ];

  const parentGroups: NavGroup[] = [
    {
      title: 'Parent Portal',
      items: [
        { to: '/parent', icon: LayoutDashboard, label: 'My Children' },
      ],
    },
  ];

  const examOfficerGroups: NavGroup[] = [
    {
      title: 'Overview',
      items: [
        { to: '/exam_officer', icon: LayoutDashboard, label: 'Dashboard' },
      ],
    },
    {
      title: 'Academics & Exams',
      items: [
        { to: '/admin/teachers', icon: UserRound, label: 'Teachers' },
        { to: '/admin/classes', icon: School, label: 'Classes' },
        { to: '/admin/subjects', icon: BookOpen, label: 'Subjects' },
        { to: '/admin/assignments', icon: FileText, label: 'Homework & CBT' },
        { to: '/admin/attendance', icon: CalendarCheck, label: 'Attendance' },
        { to: '/admin/scores', icon: ClipboardList, label: 'Manage Scores' },
        { to: '/admin/results', icon: FileSpreadsheet, label: 'Results' },
        { to: '/admin/idcards', icon: IdCard, label: 'Student ID Cards' },
        { to: '/admin/permits', icon: FileCheck, label: 'Exam Permits' },
        { to: '/admin/promotion', icon: TrendingUp, label: 'Promotion' },
        { to: '/admin/transcript', icon: ArrowUpRight, label: 'Transcript' },
      ],
    },
  ];

  const groups =
    role === 'admin' ? adminGroups :
    role === 'teacher' ? teacherGroups :
    role === 'cashier' ? cashierGroups :
    role === 'exam_officer' ? examOfficerGroups :
    role === 'parent' ? parentGroups :
    studentGroups;

  return (
    <div className="flex flex-col h-full w-full bg-[#1E293B] text-[#F8FAFC] border-r border-slate-800">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-700/60 shrink-0">
        <div className="w-9 h-9 bg-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0 overflow-hidden">
          {settings?.school_logo_url ? (
            <img src={settings.school_logo_url} alt={settings.school_name || 'School Logo'} className="w-full h-full object-contain bg-white p-0.5" />
          ) : (
            <GraduationCap className="w-5 h-5 text-white" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight truncate text-white leading-tight">
            {settings?.school_name || 'Bright Future College'}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            School Portal
          </p>
        </div>
      </div>

      {/* Grouped Navigation with Left-Hand Draggable Scroll Rail */}
      <div className="relative flex-1 min-h-0 flex">
        {hasOverflow && (
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerUp}
            role="scrollbar"
            aria-label="Drag to scroll navigation menu"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={maxScroll}
            aria-valuenow={Math.round(scrollState.top)}
            title="Drag to scroll menu"
            className="absolute left-1 top-3 bottom-3 w-3 z-20 cursor-grab active:cursor-grabbing select-none touch-none flex justify-center"
          >
            <div className="w-1 h-full rounded-full bg-slate-700/60" />
            <div
              style={{
                top: `${thumbTopPct}%`,
                height: `${thumbHeightPct}%`,
              }}
              className={cn(
                'absolute left-0 right-0 rounded-full transition-colors flex items-center justify-center shadow-sm border border-white/15',
                isDraggingThumb
                  ? 'bg-[#1B4FD8] text-white'
                  : 'bg-slate-400/80 hover:bg-[#1B4FD8] text-slate-900 hover:text-white'
              )}
            >
              <GripHorizontal className="w-2.5 h-2.5 rotate-90 shrink-0" />
            </div>
          </div>
        )}

        <nav
          ref={navRef}
          onScroll={updateScrollMetrics}
          onPointerDown={handleNavPointerDown}
          onPointerMove={handleNavPointerMove}
          onPointerUp={handleNavPointerUp}
          onPointerCancel={handleNavPointerUp}
          className={cn(
            'flex-1 py-4 space-y-5 overflow-y-auto scroll-hide select-none',
            hasOverflow ? 'pl-5 pr-3' : 'px-3',
            hasOverflow && (isDraggingNav ? 'cursor-grabbing' : 'cursor-grab')
          )}
        >
          {groups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-semibold text-slate-400/90 tracking-wide">
                {group.title}
              </p>
              {group.items.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  draggable={false}
                  onClick={(e) => {
                    if (dragInfoRef.current.moved) {
                      e.preventDefault();
                      return;
                    }
                    onClose?.();
                  }}
                  end={['/admin', '/teacher', '/student', '/cashier', '/exam_officer', '/parent'].includes(link.to)}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors duration-150 whitespace-nowrap",
                      isActive
                        ? "bg-[#1B4FD8] text-white font-semibold"
                        : "text-slate-300 font-medium hover:bg-slate-800/80 hover:text-white"
                    )
                  }
                >
                  <link.icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{link.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </div>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-700/60 shrink-0 space-y-1.5">
        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-slate-800/50">
          <div className="w-8 h-8 rounded-lg bg-[#1B4FD8] flex items-center justify-center text-xs font-bold text-white shrink-0">
            {profile?.name?.[0]?.toUpperCase() || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate text-white">{profile?.name}</p>
            <p className="text-[11px] text-slate-400 truncate capitalize">{profile?.role?.replace('_', ' ')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowPasswordModal(true)}
          className="flex items-center gap-3 w-full px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white rounded-lg transition-colors"
        >
          <KeyRound className="w-4 h-4 shrink-0" />
          <span>Change Password</span>
        </button>
        <button
          type="button"
          onClick={() => signOut()}
          className="flex items-center gap-3 w-full px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1B4FD8]" />
                <h3 className="text-sm font-bold text-slate-900">Change Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdatePassword} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8]"
                  placeholder="Minimum 6 characters"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8]"
                  placeholder="Re-enter new password"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingPassword}
                  className="px-4 py-2 text-xs font-semibold bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg flex items-center gap-1.5 disabled:opacity-60"
                >
                  {updatingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
