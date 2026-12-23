import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { 
  Users, 
  Search, 
  CheckCircle2, 
  XCircle, 
  Save, 
  Loader2,
  Calendar,
  Filter,
  Check
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Class, Student, Attendance } from '../../types';

export default function TeacherAttendance() {
  const { profile, settings } = useAuth();
  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [attendanceDate, setAttendanceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [attendanceData, setAttendanceData] = useState<Record<number, { status: 'Present' | 'Absent', remark: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchInitialData();
  }, [profile]);

  useEffect(() => {
    if (selectedClass && settings) {
      fetchStudentsAndAttendance();
    }
  }, [selectedClass, attendanceDate, settings]);

  async function fetchInitialData() {
    if (!profile) return;
    try {
      const [{ data: directClasses }, { data: pivotClasses }, { data: teacherSubjects }] = await Promise.all([
        supabase.from('classes').select('*').eq('teacher_id', profile.id),
        supabase.from('teacher_classes').select('class_id, classes(*)').eq('teacher_id', profile.id),
        supabase.from('teacher_subjects').select('subject_id').eq('teacher_id', profile.id),
      ]);

      const teacherSubjectIds = teacherSubjects?.map(ts => ts.subject_id) || [];
      let subjectClasses: Class[] = [];
      if (teacherSubjectIds.length > 0) {
        const { data: scData } = await supabase
          .from('class_subjects')
          .select('class_id, classes(*)')
          .in('subject_id', teacherSubjectIds);
        subjectClasses = (scData || [])
          .map((sc: any) => (Array.isArray(sc.classes) ? sc.classes[0] : sc.classes))
          .filter(Boolean) as Class[];
      }

      const pivotClassRows = (pivotClasses || [])
        .map((p: any) => (Array.isArray(p.classes) ? p.classes[0] : p.classes))
        .filter(Boolean) as Class[];

      const allClasses = [
        ...(directClasses || []),
        ...pivotClassRows,
        ...subjectClasses
      ] as Class[];

      // Unique by ID
      const uniqueClasses = Array.from(new Map(allClasses.map(c => [c.id, c])).values());
      setClasses(uniqueClasses);
      
      if (uniqueClasses.length > 0) {
        setSelectedClass(uniqueClasses[0].id.toString());
      }
    } catch (error: any) {
      toast.error('Error fetching classes: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchStudentsAndAttendance() {
    if (!selectedClass || !attendanceDate || !settings) return;
    setLoading(true);
    try {
      // Fetch students in class
      const { data: studentsData, error: studentError } = await supabase
        .from('students')
        .select('*')
        .eq('class_id', selectedClass)
        .order('last_name');

      if (studentError) throw studentError;
      const activeStudents = (studentsData || []).filter(
        (s: Student) => !s.status || s.status === 'Active'
      );
      setStudents(activeStudents);

      // Fetch existing attendance for this date
      const { data: attendanceRecords, error: attendError } = await supabase
        .from('attendance')
        .select('*')
        .eq('class_id', selectedClass)
        .eq('date', attendanceDate);

      if (attendError) throw attendError;

      const dataMap: Record<number, { status: 'Present' | 'Absent', remark: string }> = {};
      
      // Initialize with default Present
      activeStudents.forEach(s => {
        dataMap[s.id] = { status: 'Present', remark: '' };
      });

      // Override with actual records
      (attendanceRecords || []).forEach((rec: any) => {
        dataMap[rec.student_id] = { status: rec.status, remark: rec.remark || '' };
      });

      setAttendanceData(dataMap);
    } catch (error: any) {
      toast.error('Error fetching data: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  const handleStatusChange = (studentId: number, status: 'Present' | 'Absent') => {
    setAttendanceData(prev => ({
      ...prev,
      [studentId]: { ...prev[studentId], status }
    }));
  };

  const handleRemarkChange = (studentId: number, remark: string) => {
    setAttendanceData(prev => ({
      ...prev,
      [studentId]: { ...prev[studentId], remark }
    }));
  };

  const markAll = (status: 'Present' | 'Absent') => {
    const newData = { ...attendanceData };
    filteredStudents.forEach(s => {
      newData[s.id] = { ...newData[s.id], status };
    });
    setAttendanceData(newData);
    toast.success(`All filtered students marked as ${status}`);
  };

  async function handleSave() {
    if (!selectedClass || !attendanceDate || !settings) return;
    const entries = Object.entries(attendanceData);
    if (entries.length === 0) {
      toast.error('No students available to save attendance.');
      return;
    }
    setSaving(true);
    try {
      const records = entries.map(([studentId, data]) => ({
        student_id: parseInt(studentId),
        class_id: parseInt(selectedClass),
        date: attendanceDate,
        status: data.status,
        remark: data.remark,
        term: settings.current_term,
        session: settings.current_session
      }));

      const { error } = await supabase
        .from('attendance')
        .upsert(records, { onConflict: 'student_id,date' });

      if (error) throw error;
      toast.success('Attendance saved successfully');
    } catch (error: any) {
      toast.error('Error saving attendance: ' + error.message);
    } finally {
      setSaving(false);
    }
  }

  const filteredStudents = students.filter(s => 
    `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading && classes.length === 0) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-7 h-7 animate-spin text-[#1B4FD8]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Daily Attendance</h1>
          <p className="text-sm text-slate-500 mt-0.5">Record and save daily student attendance for your assigned classes.</p>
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
            onClick={handleSave}
            disabled={saving || students.length === 0}
            className="flex items-center gap-2 px-5 py-2 bg-[#1B4FD8] text-white text-sm font-semibold rounded-lg hover:bg-[#1846C2] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Attendance
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <aside className="lg:col-span-1 space-y-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <h3 className="text-sm font-semibold text-[#1E293B] mb-3 flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#1B4FD8]" /> Select Class
            </h3>
            <div className="space-y-1.5">
              {classes.map(cls => (
                <button
                  key={cls.id}
                  onClick={() => setSelectedClass(cls.id.toString())}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    selectedClass === cls.id.toString()
                      ? 'bg-[#1B4FD8] text-white'
                      : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cls.class_name}
                </button>
              ))}
              {classes.length === 0 && <p className="text-xs text-slate-500">No classes assigned</p>}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200">
            <h3 className="text-sm font-semibold text-[#1E293B] mb-3">Quick Actions</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => markAll('Present')}
                className="flex flex-col items-center gap-1.5 p-3 bg-emerald-50 text-[#16A34A] rounded-lg hover:bg-emerald-100 transition-colors border border-emerald-200/60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-xs font-semibold whitespace-nowrap">All Present</span>
              </button>
              <button
                onClick={() => markAll('Absent')}
                className="flex flex-col items-center gap-1.5 p-3 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100 transition-colors border border-rose-200/60"
              >
                <XCircle className="w-4 h-4" />
                <span className="text-xs font-semibold whitespace-nowrap">All Absent</span>
              </button>
            </div>
          </div>
        </aside>

        <div className="lg:col-span-3 space-y-4">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search students by name or admission number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-[#1E293B] outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
            />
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
                      <th className="px-6 py-3.5">Reason for Absence / Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map(student => (
                      <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center text-slate-600 text-xs font-semibold shrink-0">
                              {student.first_name[0]}{student.last_name[0]}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#1E293B]">{student.first_name} {student.last_name}</p>
                              <p className="text-xs text-slate-500 font-mono tabular-nums">{student.admission_number}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-3.5">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleStatusChange(student.id, 'Present')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                attendanceData[student.id]?.status === 'Present'
                                  ? 'bg-[#16A34A] text-white'
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                              title="Mark Present"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Present
                            </button>
                            <button
                              onClick={() => handleStatusChange(student.id, 'Absent')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                attendanceData[student.id]?.status === 'Absent'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                              title="Mark Absent"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Absent
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-3.5">
                          <input
                            type="text"
                            placeholder={attendanceData[student.id]?.status === 'Absent' ? 'Reason for absence...' : 'Enter remarks...'}
                            value={attendanceData[student.id]?.remark || ''}
                            onChange={(e) => handleRemarkChange(student.id, e.target.value)}
                            className={`w-full px-3 py-2 text-sm border rounded-lg outline-none transition-colors ${
                              attendanceData[student.id]?.status === 'Absent'
                                ? 'border-rose-200 bg-rose-50/60 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
                                : 'border-slate-200 bg-slate-50 focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15'
                            }`}
                          />
                        </td>
                      </tr>
                    ))}
                    {filteredStudents.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-6 py-12 text-center text-sm text-slate-500">
                          No students found in this class.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
