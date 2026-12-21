import React from 'react';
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
  ArrowUpRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';

interface NavGroup {
  title: string;
  items: { to: string; icon: React.ComponentType<{ className?: string }>; label: string }[];
}

export function Sidebar({ onClose }: { onClose?: () => void }) {
  const { profile, signOut, settings } = useAuth();
  const role = profile?.role;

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
      title: 'Configuration',
      items: [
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

      {/* Grouped Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto scroll-hide">
        {groups.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold text-slate-400/90 tracking-wide">
              {group.title}
            </p>
            {group.items.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={onClose}
                end={['/admin', '/teacher', '/student', '/cashier', '/exam_officer'].includes(link.to)}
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

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-700/60 shrink-0 space-y-2">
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
          onClick={() => signOut()}
          className="flex items-center gap-3 w-full px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
