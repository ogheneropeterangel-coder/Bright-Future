import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Student, Class } from '../../types';
import { 
  Search, 
  Loader2,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Square,
  ArrowRight,
  TrendingUp,
  Filter
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { motion, AnimatePresence } from 'motion/react';

export default function Promotion() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;
  
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionResults, setSessionResults] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [sourceClass, setSourceClass] = useState<string>('all');
  const [targetClass, setTargetClass] = useState<string>('');
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  useEffect(() => {
    if (!profile) return;
    if (canManage) {
      fetchData();
    } else {
      setLoading(false);
    }
  }, [profile, canManage]);

  async function fetchData() {
    setLoading(true);
    try {
      const { data: settingsRes } = await supabase.from('settings').select('*').single();
      setSettings(settingsRes);

      const [studentsRes, classesRes, resultsRes] = await Promise.all([
        supabase.from('students').select('*, class:classes!class_id(*)').order('first_name', { ascending: true }),
        supabase.from('classes').select('*').order('class_name'),
        settingsRes ? supabase.from('results').select('*').eq('session', settingsRes.current_session) : Promise.resolve({ data: [] })
      ]);

      if (studentsRes.error) throw studentsRes.error;
      if (classesRes.error) throw classesRes.error;

      setStudents(studentsRes.data || []);
      setClasses(classesRes.data || []);
      setSessionResults(resultsRes.data || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  const handleBulkPromotion = async () => {
    if (selectedStudents.length === 0) {
      toast.error('Please select at least one student to promote');
      return;
    }
    if (!targetClass) {
      toast.error('Please select a target class for promotion');
      return;
    }

    setIsConfirmModalOpen(true);
  };

  const executePromotion = async () => {
    const targetClassName = classes.find(c => c.id.toString() === targetClass)?.class_name;
    setIsSubmitting(true);
    try {
      const enrollmentRows = students
        .filter(s => selectedStudents.includes(s.id) && s.class_id)
        .map(s => ({
          student_id: s.id,
          class_id: s.class_id,
          session: settings?.current_session || '2025/2026',
          term: settings?.current_term || '3rd',
        }));

      if (enrollmentRows.length > 0) {
        const { error: enrollError } = await supabase
          .from('student_enrollments')
          .upsert(enrollmentRows, { onConflict: 'student_id,session' });
        if (enrollError && enrollError.code !== 'PGRST205' && !enrollError.message?.includes('does not exist')) {
          console.warn('Enrollment history log skipped:', enrollError.message);
        }
      }

      const { error } = await supabase
        .from('students')
        .update({ class_id: parseInt(targetClass) })
        .in('id', selectedStudents);

      if (error) throw error;

      toast.success(`${selectedStudents.length} students promoted successfully to ${targetClassName}`);
      setSelectedStudents([]);
      setTargetClass('');
      setIsConfirmModalOpen(false);
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getCumulativeAverage = (studentId: number) => {
    const sumTerm = (r: any) =>
      r
        ? Number(r.assgnt1_score || 0) +
          Number(r.assgnt2_score || 0) +
          Number(r.ca1_score || 0) +
          Number(r.ca2_score || 0) +
          Number(r.exam_score || 0)
        : 0;

    const studentResults = sessionResults.filter(r => r.student_id === studentId && sumTerm(r) > 0);
    if (studentResults.length === 0) return '0.00';

    const subjects = Array.from(new Set(studentResults.map(r => r.subject_id)));
    let weightedTotal = 0;

    subjects.forEach(subId => {
      const term1 = studentResults.find(r => r.subject_id === subId && r.term.toLowerCase().includes('1st'));
      const term2 = studentResults.find(r => r.subject_id === subId && r.term.toLowerCase().includes('2nd'));
      const term3 = studentResults.find(r => r.subject_id === subId && r.term.toLowerCase().includes('3rd'));

      const t1 = sumTerm(term1);
      const t2 = sumTerm(term2);
      const t3 = sumTerm(term3);

      let wSum = 0;
      let wDenom = 0;
      if (t1 > 0) { wSum += t1 * 0.3; wDenom += 0.3; }
      if (t2 > 0) { wSum += t2 * 0.3; wDenom += 0.3; }
      if (t3 > 0) { wSum += t3 * 0.4; wDenom += 0.4; }

      if (wDenom > 0) {
        weightedTotal += wSum / wDenom;
      }
    });

    return (weightedTotal / subjects.length).toFixed(2);
  };

  const toggleSelectAll = () => {
    if (selectedStudents.length === filteredStudents.length) {
      setSelectedStudents([]);
    } else {
      setSelectedStudents(filteredStudents.map(s => s.id));
    }
  };

  const toggleSelectStudent = (id: number) => {
    if (selectedStudents.includes(id)) {
      setSelectedStudents(selectedStudents.filter(sid => sid !== id));
    } else {
      setSelectedStudents([...selectedStudents, id]);
    }
  };

  const filteredStudents = students.filter(s => {
    const isActive = !s.status || s.status === 'Active';
    const matchesSearch = `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(search.toLowerCase());
    const matchesClass = sourceClass === 'all' || s.class_id?.toString() === sourceClass;
    return isActive && matchesSearch && matchesClass;
  });

  const totalPages = Math.ceil(filteredStudents.length / itemsPerPage);
  const paginatedStudents = filteredStudents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  if (!canManage) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-[#1E293B]">Access Denied</h2>
          <p className="text-sm text-slate-500 mt-1">Only administrators and exam officers can access the Promotion section.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Student Promotion</h1>
          <p className="text-sm text-slate-500 mt-0.5">Review cumulative session averages and promote active students in bulk.</p>
        </div>
      </header>

      {/* Promotion Controls */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-4">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Source Class
          </label>
          <select
            value={sourceClass}
            onChange={(e) => {
              setSourceClass(e.target.value);
              setCurrentPage(1);
              setSelectedStudents([]);
            }}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
          >
            <option value="all">All Active Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id.toString()}>
                {c.class_name}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden md:flex md:col-span-1 items-center justify-center pb-2.5">
          <ArrowRight className="w-5 h-5 text-slate-400" />
        </div>

        <div className="md:col-span-7">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Target Class
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={targetClass}
              onChange={(e) => setTargetClass(e.target.value)}
              className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 text-[#1E293B] rounded-lg text-sm font-medium focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
            >
              <option value="">Select Target Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id.toString()}>
                  {c.class_name}
                </option>
              ))}
            </select>
            <button
              onClick={handleBulkPromotion}
              disabled={isSubmitting || selectedStudents.length === 0 || !targetClass}
              className="px-5 py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-50 transition-colors text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 tabular-nums"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
              Promote ({selectedStudents.length})
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search students by name or admission number..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
            />
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            {filteredStudents.length} active students · {selectedStudents.length} selected
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-semibold">
              <tr>
                <th className="px-6 py-3.5 w-12">
                  <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded transition-colors">
                    {selectedStudents.length === filteredStudents.length && filteredStudents.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-[#1B4FD8]" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </th>
                <th className="px-6 py-3.5">Admission No</th>
                <th className="px-6 py-3.5">Student Name</th>
                <th className="px-6 py-3.5 text-center">Cumulative Avg</th>
                <th className="px-6 py-3.5">Current Class</th>
                <th className="px-6 py-3.5">Gender</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [1, 2, 3, 4, 5].map(i => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={6} className="px-6 py-4"><div className="h-5 bg-slate-100 rounded w-full"></div></td>
                  </tr>
                ))
              ) : paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-500">No students found matching your criteria.</td>
                </tr>
              ) : (
                paginatedStudents.map((student) => {
                  const avg = getCumulativeAverage(student.id);
                  const passing = parseFloat(avg.toString()) >= 45;
                  return (
                    <tr
                      key={student.id}
                      className={`hover:bg-slate-50/70 transition-colors cursor-pointer ${selectedStudents.includes(student.id) ? 'bg-[#1B4FD8]/[0.04]' : ''}`}
                      onClick={() => toggleSelectStudent(student.id)}
                    >
                      <td className="px-6 py-3.5" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => toggleSelectStudent(student.id)} className="p-1 hover:bg-slate-200 rounded transition-colors">
                          {selectedStudents.includes(student.id) ? (
                            <CheckSquare className="w-4 h-4 text-[#1B4FD8]" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </button>
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs text-[#1B4FD8] font-semibold tabular-nums">{student.admission_number}</td>
                      <td className="px-6 py-3.5">
                        <div className="text-sm font-semibold text-[#1E293B]">{student.first_name} {student.last_name}</div>
                        {student.middle_name && <div className="text-xs text-slate-500">{student.middle_name}</div>}
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-semibold tabular-nums ${
                          passing
                            ? 'bg-emerald-50 text-[#16A34A]'
                            : 'bg-rose-50 text-rose-700'
                        }`}>
                          {avg}%
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-sm font-medium text-[#1E293B]">
                        {student.class?.class_name || 'Unassigned'}
                      </td>
                      <td className="px-6 py-3.5 text-sm text-slate-600">{student.gender}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-between bg-slate-50/70">
          <p className="text-xs text-slate-500 tabular-nums">
            Showing <span className="font-semibold text-[#1E293B]">{filteredStudents.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0}</span> to <span className="font-semibold text-[#1E293B]">{Math.min(currentPage * itemsPerPage, filteredStudents.length)}</span> of <span className="font-semibold text-[#1E293B]">{filteredStudents.length}</span> students
          </p>
          <div className="flex items-center gap-1.5">
            <button
              disabled={currentPage === 1}
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPage(prev => prev - 1);
              }}
              className="p-2 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-slate-600" />
            </button>
            <div className="flex items-center gap-1">
              {[...Array(totalPages)].map((_, i) => (
                <button
                  key={i}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentPage(i + 1);
                  }}
                  className={`w-8 h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                    currentPage === i + 1 ? 'bg-[#1B4FD8] text-white' : 'hover:bg-white text-slate-600'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button
              disabled={currentPage === totalPages || totalPages === 0}
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPage(prev => prev + 1);
              }}
              className="p-2 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-slate-600" />
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {isConfirmModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center gap-3">
              <div className="w-9 h-9 bg-[#1B4FD8]/10 text-[#1B4FD8] rounded-lg flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#1E293B]">Confirm Student Promotion</h3>
            </div>
            <div className="p-6">
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                Promote <span className="font-semibold text-[#1E293B] tabular-nums">{selectedStudents.length}</span> selected student{selectedStudents.length === 1 ? '' : 's'} to{' '}
                <span className="font-semibold text-[#1B4FD8]">{classes.find(c => c.id.toString() === targetClass)?.class_name}</span>?
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setIsConfirmModalOpen(false)}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={executePromotion}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2.5 bg-[#1B4FD8] text-white text-sm font-semibold rounded-lg hover:bg-[#1846C2] disabled:opacity-60 flex items-center justify-center gap-2 transition-colors"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Promotion
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
