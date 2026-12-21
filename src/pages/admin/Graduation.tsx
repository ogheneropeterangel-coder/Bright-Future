import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Student, Class } from '../../types';
import { 
  Search, 
  Loader2,
  CheckSquare,
  Square,
  GraduationCap,
  Filter,
  Calendar,
  School,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';

export default function Graduation() {
  const { settings } = useAuth();
  
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [academicSession, setAcademicSession] = useState<string>('');
  const [graduationYear, setGraduationYear] = useState<number>(new Date().getFullYear());
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (settings?.current_session) {
      setAcademicSession(settings.current_session);
      const parts = settings.current_session.split('/');
      if (parts.length === 2) {
        const year = parseInt(parts[1]);
        if (!isNaN(year)) {
          setGraduationYear(year);
        }
      }
    }
  }, [settings]);

  useEffect(() => {
    if (selectedClassId) {
      fetchClassStudents();
    } else {
      setStudents([]);
    }
    setSelectedStudents([]);
    setCurrentPage(1);
  }, [selectedClassId]);

  async function fetchInitialData() {
    setLoading(true);
    try {
      const { data: classesData, error: classesError } = await supabase
        .from('classes')
        .select('*')
        .order('class_name');

      if (classesError) throw classesError;
      setClasses(classesData || []);
    } catch (error: any) {
      toast.error('Failed to load classes: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchClassStudents() {
    setLoading(true);
    try {
      const { data: studentsData, error: studentsError } = await supabase
        .from('students')
        .select('*, class:classes!class_id(*)')
        .eq('class_id', parseInt(selectedClassId))
        .neq('status', 'Graduated')
        .neq('status', 'Withdrawn')
        .order('first_name', { ascending: true });

      if (studentsError) {
        if (studentsError.message?.includes('status') || studentsError.message?.includes('column')) {
          const fallbackRes = await supabase
            .from('students')
            .select('*, class:classes!class_id(*)')
            .eq('class_id', parseInt(selectedClassId))
            .order('first_name', { ascending: true });
            
          if (fallbackRes.error) throw fallbackRes.error;
          setStudents(fallbackRes.data || []);
        } else {
          throw studentsError;
        }
      } else {
        setStudents(studentsData || []);
      }
    } catch (error: any) {
      toast.error('Failed to load students: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  const handleSessionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setAcademicSession(val);
    const parts = val.split('/');
    if (parts.length === 2) {
      const year = parseInt(parts[1]);
      if (!isNaN(year)) {
        setGraduationYear(year);
      }
    }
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

  const handleGraduateClick = () => {
    if (selectedStudents.length === 0) {
      toast.error('Please select at least one student to graduate');
      return;
    }
    if (!academicSession.trim()) {
      toast.error('Please specify the graduation academic session');
      return;
    }
    if (!graduationYear) {
      toast.error('Please specify the graduation calendar year');
      return;
    }
    setIsConfirmModalOpen(true);
  };

  const executeGraduation = async () => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('students')
        .update({
          status: 'Graduated',
          former_class_id: parseInt(selectedClassId),
          class_id: null,
          graduation_year: graduationYear,
          graduation_session: academicSession
        })
        .in('id', selectedStudents);

      if (error) throw error;

      toast.success(`${selectedStudents.length} students graduated successfully!`);
      setSelectedStudents([]);
      setIsConfirmModalOpen(false);
      await fetchClassStudents();
    } catch (error: any) {
      toast.error('Graduation failed: ' + error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredStudents = students.filter(s => {
    const fullName = `${s.first_name} ${s.last_name} ${s.middle_name || ''} ${s.admission_number}`.toLowerCase();
    return fullName.includes(search.toLowerCase());
  });

  const totalPages = Math.ceil(filteredStudents.length / itemsPerPage);
  const paginatedStudents = filteredStudents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const selectedClassName = classes.find(c => c.id.toString() === selectedClassId)?.class_name || '';

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />
      
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Student Graduation Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Graduate terminal class students and transition their academic history to Alumni.</p>
        </div>
      </header>

      {/* Graduation Configuration Panel */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Filter className="w-3.5 h-3.5 text-[#1B4FD8]" />
          Graduation Parameters
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Graduating Class</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
            >
              <option value="">Choose Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id.toString()}>
                  {c.class_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Academic Session</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                <School className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={academicSession}
                onChange={handleSessionChange}
                placeholder="e.g. 2025/2026"
                className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Graduation Year</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                <Calendar className="w-4 h-4" />
              </span>
              <input
                type="number"
                value={graduationYear}
                onChange={(e) => setGraduationYear(parseInt(e.target.value) || new Date().getFullYear())}
                placeholder="e.g. 2026"
                className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all tabular-nums"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Student Selector Table */}
      {selectedClassId ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
            <div className="relative flex-1 max-w-md">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                <Search className="w-4 h-4" />
              </span>
              <input
                type="text"
                placeholder="Search students by name or admission number..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
              />
            </div>
            
            <button
              onClick={handleGraduateClick}
              disabled={selectedStudents.length === 0}
              className="flex items-center justify-center gap-2 px-5 py-2 bg-[#16A34A] hover:bg-emerald-700 text-white rounded-lg transition-colors text-xs font-semibold disabled:opacity-50"
            >
              <GraduationCap className="w-4 h-4" />
              Graduate Selected ({selectedStudents.length})
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left tabular-nums">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 font-semibold w-14">
                    <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded transition-colors">
                      {selectedStudents.length === filteredStudents.length && filteredStudents.length > 0 ? (
                        <CheckSquare className="w-4 h-4 text-[#16A34A]" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                  </th>
                  <th className="px-6 py-3.5 font-semibold">Admission No</th>
                  <th className="px-6 py-3.5 font-semibold">Student Name</th>
                  <th className="px-6 py-3.5 font-semibold">Gender</th>
                  <th className="px-6 py-3.5 font-semibold">Current Class</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  [1, 2, 3].map(i => (
                    <tr key={i}>
                      <td colSpan={5} className="px-6 py-4"><div className="h-5 bg-slate-100 rounded-md w-full"></div></td>
                    </tr>
                  ))
                ) : paginatedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-sm text-slate-500">
                      No active students found in this class.
                    </td>
                  </tr>
                ) : (
                  paginatedStudents.map((student) => (
                    <tr key={student.id} className={`hover:bg-slate-50/70 transition-colors ${selectedStudents.includes(student.id) ? 'bg-emerald-50/40' : ''}`}>
                      <td className="px-6 py-3.5">
                        <button onClick={() => toggleSelectStudent(student.id)} className="p-1 hover:bg-slate-200 rounded transition-colors">
                          {selectedStudents.includes(student.id) ? (
                            <CheckSquare className="w-4 h-4 text-[#16A34A]" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </button>
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs text-[#1B4FD8] font-semibold">{student.admission_number}</td>
                      <td className="px-6 py-3.5">
                        <div className="font-semibold text-sm text-[#1E293B]">{student.first_name} {student.last_name}</div>
                        {student.middle_name && <div className="text-xs text-slate-500">{student.middle_name}</div>}
                      </td>
                      <td className="px-6 py-3.5 text-sm text-slate-600">{student.gender}</td>
                      <td className="px-6 py-3.5 text-sm text-slate-700 font-medium">
                        {student.class?.class_name}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500 tabular-nums">
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  className="px-3.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold"
                >
                  Previous
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  className="px-3.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center flex flex-col items-center justify-center">
          <School className="w-10 h-10 text-slate-300 mb-3" />
          <p className="text-sm text-slate-600 font-medium">Select a graduating class above to load eligible students.</p>
        </div>
      )}

      {/* Confirmation Modal */}
      {isConfirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-center text-amber-600 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E293B]">Confirm Graduation</h3>
                <p className="text-sm text-slate-500 mt-1">
                  You are about to graduate <strong className="text-[#1E293B]">{selectedStudents.length}</strong> student(s) from <strong>{selectedClassName}</strong>.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl text-xs space-y-2 text-slate-600 border border-slate-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                <span>Status updated to <strong className="text-[#1E293B]">Graduated</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                <span>Removed from active class <strong className="text-[#1E293B]">({selectedClassName})</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                <span>Academic results, fees, and attendance remain archived</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                <span>Session <strong className="text-[#1E293B]">{academicSession}</strong> · Year <strong className="text-[#1E293B]">{graduationYear}</strong></span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                disabled={isSubmitting}
                onClick={() => setIsConfirmModalOpen(false)}
                className="px-4 py-2 border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={isSubmitting}
                onClick={executeGraduation}
                className="px-4 py-2 bg-[#16A34A] hover:bg-emerald-700 text-white rounded-lg transition-colors text-xs font-semibold flex items-center gap-1.5"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm & Graduate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
