import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { 
  Users, 
  Search, 
  CheckCircle2, 
  XCircle, 
  Calendar,
  Filter,
  Download,
  Loader2
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Class, Student, Attendance } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { Navigate } from 'react-router-dom';
import { getHomeRoute, escapeCsvCell } from '../../lib/utils';

export default function AdminAttendance() {
  const { profile } = useAuth();
  const canManage = profile?.role === 'admin' || profile?.role === 'exam_officer';

  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [attendanceDate, setAttendanceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (canManage) {
      fetchInitialData();
    }
  }, [canManage]);

  useEffect(() => {
    if (canManage) {
      fetchAttendance();
    }
  }, [selectedClass, attendanceDate, canManage]);

  if (!canManage && profile) {
    return <Navigate to={getHomeRoute(profile.role)} replace />;
  }

  async function fetchInitialData() {
    try {
      const { data: classesData } = await supabase.from('classes').select('*').order('class_name');
      setClasses(classesData || []);
    } catch (error: any) {
      toast.error('Error fetching classes: ' + error.message);
    }
  }

  async function fetchAttendance() {
    setLoading(true);
    try {
      let query = supabase.from('attendance').select('*, student:students(first_name, last_name, admission_number)').eq('date', attendanceDate);
      
      if (selectedClass !== 'all') {
        query = query.eq('class_id', selectedClass);
      }

      const { data, error } = await query;
      if (error) throw error;
      setAttendanceRecords(data || []);
    } catch (error: any) {
      toast.error('Error fetching attendance: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  const filteredRecords = attendanceRecords.filter(r => {
    const student = (r as any).student;
    const name = `${student?.first_name} ${student?.last_name} ${student?.admission_number}`.toLowerCase();
    return name.includes(searchTerm.toLowerCase());
  });

  const stats = {
    total: attendanceRecords.length,
    present: attendanceRecords.filter(r => r.status === 'Present').length,
    absent: attendanceRecords.filter(r => r.status === 'Absent').length
  };

  const exportToCSV = () => {
    if (filteredRecords.length === 0) {
      toast.info('No attendance records to export');
      return;
    }
    const headers = ['Admission Number', 'Student Name', 'Status', 'Remarks', 'Date', 'Logged At'];
    const sanitize = (v: unknown) => `"${escapeCsvCell(v).replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((record) => {
      const student = (record as any).student;
      return [
        sanitize(student?.admission_number || ''),
        sanitize(`${student?.first_name || ''} ${student?.last_name || ''}`.trim()),
        sanitize(record.status),
        sanitize(record.remark || ''),
        sanitize(attendanceDate),
        sanitize(new Date(record.created_at).toLocaleString())
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${attendanceDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Attendance exported to CSV');
  };

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Attendance Records</h1>
          <p className="text-sm text-slate-500 mt-0.5">Review daily student attendance logs across classes.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-lg border border-slate-200 focus-within:border-[#1B4FD8] focus-within:ring-2 focus-within:ring-[#1B4FD8]/15">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="date"
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
              className="text-sm font-medium text-[#1E293B] outline-none bg-transparent tabular-nums"
            />
          </div>
          <button
            onClick={exportToCSV}
            className="flex items-center gap-2 px-4 py-2 bg-[#1E293B] text-white text-sm font-semibold rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="bg-[#1B4FD8]/10 p-3 rounded-lg text-[#1B4FD8] shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Logged</p>
            <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-0.5">{stats.total}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="bg-emerald-50 p-3 rounded-lg text-[#16A34A] shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Present</p>
            <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-0.5">{stats.present}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="bg-rose-50 p-3 rounded-lg text-rose-600 shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Absent</p>
            <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-0.5">{stats.absent}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="w-full md:w-64 relative">
          <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-medium text-[#1E293B] outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
          >
            <option value="all">All Classes</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>{c.class_name}</option>
            ))}
          </select>
        </div>
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search students by name or admission number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-[#1E293B] outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 flex items-center justify-center p-14">
          <Loader2 className="w-7 h-7 animate-spin text-[#1B4FD8]" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="px-6 py-3.5">Student</th>
                  <th className="text-center px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Remarks / Reason</th>
                  <th className="px-6 py-3.5">Logged At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map(record => {
                  const student = (record as any).student;
                  const date = new Date(record.created_at).toLocaleString();

                  return (
                    <tr key={record.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-slate-100 rounded-lg flex items-center justify-center text-slate-600 text-xs font-semibold shrink-0">
                            {student?.first_name?.[0]}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-[#1E293B]">{student?.first_name} {student?.last_name}</p>
                            <p className="text-xs text-slate-500 font-mono tabular-nums">{student?.admission_number}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                          record.status === 'Present'
                            ? 'bg-emerald-50 text-[#16A34A]'
                            : 'bg-rose-50 text-rose-700'
                        }`}>
                          {record.status === 'Present' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          {record.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5">
                        <p className="text-sm text-slate-600">
                          {record.remark || <span className="text-slate-400">No remarks</span>}
                        </p>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {date}
                      </td>
                    </tr>
                  );
                })}
                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-sm text-slate-500">
                      No attendance records found for this date or class.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
