import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Student, Class } from '../../types';
import { 
  Search, 
  Loader2,
  GraduationCap,
  Filter,
  Eye,
  User,
  CreditCard,
  Award,
  Download
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';

export default function Alumni() {
  const [alumni, setAlumni] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSchemaOutdated, setIsSchemaOutdated] = useState(false);
  
  // Search and Filters
  const [search, setSearch] = useState('');
  const [selectedFormerClass, setSelectedFormerClass] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedSession, setSelectedSession] = useState<string>('all');

  // Modal State
  const [selectedAlumni, setSelectedAlumni] = useState<Student | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'profile' | 'results' | 'fees'>('profile');
  const [studentResults, setStudentResults] = useState<any[]>([]);
  const [feeRecords, setFeeRecords] = useState<any[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  useEffect(() => {
    fetchAlumniData();
  }, []);

  async function fetchAlumniData() {
    setLoading(true);
    try {
      const classesRes = await supabase
        .from('classes')
        .select('*')
        .order('class_name');

      if (classesRes.error) throw classesRes.error;
      const fetchedClasses = classesRes.data || [];
      setClasses(fetchedClasses);

      const alumniRes = await supabase
        .from('students')
        .select('*')
        .eq('status', 'Graduated')
        .order('graduation_year', { ascending: false })
        .order('first_name', { ascending: true });

      if (alumniRes.error) {
        if (alumniRes.error.message?.includes('status') || alumniRes.error.message?.includes('column')) {
          console.warn('Status column missing in students table. User has not run migration script yet.');
          setIsSchemaOutdated(true);
          setAlumni([]);
        } else {
          throw alumniRes.error;
        }
      } else {
        const mappedAlumni = (alumniRes.data || []).map((student: any) => ({
          ...student,
          class: fetchedClasses.find(c => c.id === student.former_class_id) || null
        }));
        setAlumni(mappedAlumni);
        setIsSchemaOutdated(false);
      }
    } catch (error: any) {
      toast.error('Failed to load alumni records: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  const handleViewDetails = async (student: Student) => {
    setSelectedAlumni(student);
    setIsDetailModalOpen(true);
    setActiveTab('profile');
    setLoadingDetails(true);
    try {
      const [resultsRes, feesRes] = await Promise.all([
        supabase
          .from('results')
          .select('*, subject:subjects(*)')
          .eq('student_id', student.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('fee_records')
          .select('*')
          .eq('student_id', student.id)
          .order('created_at', { ascending: false })
      ]);

      setStudentResults(resultsRes.data || []);
      setFeeRecords(feesRes.data || []);
    } catch (error: any) {
      toast.error('Failed to load detail records');
    } finally {
      setLoadingDetails(false);
    }
  };

  const uniqueYears = Array.from(new Set(alumni.map(s => s.graduation_year).filter(Boolean))).sort((a, b) => Number(b) - Number(a));
  const uniqueSessions = Array.from(new Set(alumni.map(s => s.graduation_session).filter(Boolean))).sort();

  const filteredAlumni = alumni.filter(s => {
    const matchesSearch = `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(search.toLowerCase());
    const matchesClass = selectedFormerClass === 'all' || s.former_class_id?.toString() === selectedFormerClass;
    const matchesYear = selectedYear === 'all' || s.graduation_year?.toString() === selectedYear;
    const matchesSession = selectedSession === 'all' || s.graduation_session === selectedSession;

    return matchesSearch && matchesClass && matchesYear && matchesSession;
  });

  const totalPages = Math.ceil(filteredAlumni.length / itemsPerPage);
  const paginatedAlumni = filteredAlumni.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Alumni Management Directory</h1>
          <p className="text-sm text-slate-500 mt-0.5">Search and review academic and financial archives of graduated students.</p>
        </div>
        <div className="text-xs font-medium text-slate-500 tabular-nums">
          Total Alumni: <span className="font-semibold text-[#1E293B]">{alumni.length}</span>
        </div>
      </header>

      {/* Filter Options */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Filter className="w-3.5 h-3.5 text-[#1B4FD8]" />
          Filter Directory
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              type="text"
              placeholder="Search name or adm no..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all text-sm"
            />
          </div>

          <div>
            <select
              value={selectedFormerClass}
              onChange={(e) => {
                setSelectedFormerClass(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all text-sm"
            >
              <option value="all">All Former Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id.toString()}>
                  {c.class_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all text-sm"
            >
              <option value="all">All Graduation Years</option>
              {uniqueYears.map((yr) => (
                <option key={yr} value={yr!.toString()}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={selectedSession}
              onChange={(e) => {
                setSelectedSession(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all text-sm"
            >
              <option value="all">All Graduation Sessions</option>
              {uniqueSessions.map((sess) => (
                <option key={sess} value={sess!.toString()}>
                  {sess}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-6 py-3.5 font-semibold">Admission No</th>
                <th className="px-6 py-3.5 font-semibold">Name</th>
                <th className="px-6 py-3.5 font-semibold">Former Class</th>
                <th className="px-6 py-3.5 font-semibold">Graduation Session</th>
                <th className="px-6 py-3.5 font-semibold">Graduation Year</th>
                <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [1, 2, 3, 4, 5].map(i => (
                  <tr key={i}>
                    <td colSpan={6} className="px-6 py-4"><div className="h-5 bg-slate-100 rounded-md w-full"></div></td>
                  </tr>
                ))
              ) : paginatedAlumni.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-500">
                    {isSchemaOutdated
                      ? 'No alumni status records available yet.'
                      : 'No alumni records found matching the filters.'}
                  </td>
                </tr>
              ) : (
                paginatedAlumni.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-6 py-3.5 font-mono text-xs text-[#1B4FD8] font-semibold">{student.admission_number}</td>
                    <td className="px-6 py-3.5 font-semibold text-sm text-[#1E293B]">
                      {student.first_name} {student.last_name}
                      {student.middle_name && <span className="text-slate-400 font-normal text-xs ml-1">({student.middle_name})</span>}
                    </td>
                    <td className="px-6 py-3.5 text-sm text-slate-700">
                      {student.class?.class_name || 'Terminal Class'}
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 text-sm">{student.graduation_session || 'N/A'}</td>
                    <td className="px-6 py-3.5 text-sm">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5 text-xs font-semibold">
                        <GraduationCap className="w-3.5 h-3.5" />
                        {student.graduation_year || 'N/A'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button 
                        onClick={() => handleViewDetails(student)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#1B4FD8] hover:bg-[#1B4FD8]/5 border border-slate-200 rounded-lg transition-colors text-xs font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View History
                      </button>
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

      {/* Alumni Detail Modal */}
      {isDetailModalOpen && selectedAlumni && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
          <div id="printable-alumni" className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden my-8 border border-slate-200">
            <div className="px-6 py-5 bg-[#1E293B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-[#1B4FD8] rounded-xl flex items-center justify-center text-white shrink-0">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold">{selectedAlumni.first_name} {selectedAlumni.last_name}</h2>
                  <p className="text-slate-300 font-mono text-xs">{selectedAlumni.admission_number} · Alumni Record</p>
                </div>
              </div>
              <button 
                onClick={() => setIsDetailModalOpen(false)}
                className="no-print px-3.5 py-1.5 border border-slate-600 hover:border-slate-400 text-slate-200 hover:text-white rounded-lg transition-colors text-xs font-semibold"
              >
                Close
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-6 gap-5">
              <button
                onClick={() => setActiveTab('profile')}
                className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'profile' 
                    ? 'border-[#1B4FD8] text-[#1B4FD8]' 
                    : 'border-transparent text-slate-500 hover:text-[#1E293B]'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                Academic History
              </button>
              <button
                onClick={() => setActiveTab('results')}
                className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'results' 
                    ? 'border-[#1B4FD8] text-[#1B4FD8]' 
                    : 'border-transparent text-slate-500 hover:text-[#1E293B]'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                Exam Results ({loadingDetails ? '...' : studentResults.length})
              </button>
              <button
                onClick={() => setActiveTab('fees')}
                className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'fees' 
                    ? 'border-[#1B4FD8] text-[#1B4FD8]' 
                    : 'border-transparent text-slate-500 hover:text-[#1E293B]'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                Fee Log ({loadingDetails ? '...' : feeRecords.length})
              </button>
            </div>

            {/* Tab Contents */}
            <div className="p-6 max-h-[55vh] overflow-y-auto tabular-nums">
              {loadingDetails ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <Loader2 className="w-7 h-7 animate-spin text-[#1B4FD8]" />
                  <p className="text-slate-500 text-xs mt-2">Retrieving records...</p>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  {activeTab === 'profile' && (
                    <motion.div 
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="grid grid-cols-1 md:grid-cols-2 gap-5"
                    >
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Graduation Details</h4>
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5 text-sm">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Graduation Year</span>
                            <span className="font-semibold text-[#1E293B]">{selectedAlumni.graduation_year || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Graduation Session</span>
                            <span className="font-semibold text-[#1E293B]">{selectedAlumni.graduation_session || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Former Class</span>
                            <span className="font-semibold text-[#1E293B]">{selectedAlumni.class?.class_name || 'Terminal Class'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Personal Information</h4>
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5 text-sm">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Gender</span>
                            <span className="font-medium text-[#1E293B]">{selectedAlumni.gender}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Parent Name</span>
                            <span className="font-medium text-[#1E293B]">{selectedAlumni.parent_name || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Parent Contact</span>
                            <span className="font-mono text-xs text-[#1E293B]">{selectedAlumni.parent_contact || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-500 shrink-0">Address</span>
                            <span className="text-right text-slate-700 truncate">{selectedAlumni.address || 'N/A'}</span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'results' && (
                    <motion.div 
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="space-y-3"
                    >
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Complete Results Ledger</h4>
                      {studentResults.length === 0 ? (
                        <div className="text-center py-8 text-slate-500 text-sm">No exam results recorded for this student.</div>
                      ) : (
                        <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                          {studentResults.map((record) => {
                            const computedTotal =
                              (Number(record.assgnt1_score) || 0) +
                              (Number(record.assgnt2_score) || 0) +
                              (Number(record.ca1_score) || 0) +
                              (Number(record.ca2_score) || 0) +
                              (Number(record.exam_score) || 0) ||
                              Number(record.total_score) ||
                              0;
                            const computedGrade =
                              computedTotal >= 70 ? 'A' :
                              computedTotal >= 60 ? 'B' :
                              computedTotal >= 50 ? 'C' :
                              computedTotal >= 45 ? 'D' :
                              computedTotal >= 40 ? 'E' : 'F';
                            return (
                              <div key={record.id} className="p-3.5 hover:bg-slate-50 flex justify-between items-center text-sm gap-4">
                                <div>
                                  <p className="font-semibold text-[#1E293B]">{record.subject?.subject_name || 'Unknown Subject'}</p>
                                  <p className="text-slate-500 text-xs">{record.session} · {record.term} Term</p>
                                </div>
                                <div className="text-right">
                                  <span className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                    computedTotal >= 70 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                    computedTotal >= 50 ? 'bg-blue-50 text-[#1B4FD8] border-blue-200' :
                                    'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}>
                                    {computedTotal}%
                                  </span>
                                  <p className="text-[11px] text-slate-500 mt-1">Grade: {computedGrade}</p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === 'fees' && (
                    <motion.div 
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="space-y-3"
                    >
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Historical Payments & Invoices</h4>
                      {feeRecords.length === 0 ? (
                        <div className="text-center py-8 text-slate-500 text-sm">No historical fee records found.</div>
                      ) : (
                        <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                          {feeRecords.map((record) => (
                            <div key={record.id} className="p-3.5 hover:bg-slate-50 flex justify-between items-center text-sm gap-4">
                              <div>
                                <p className="font-semibold text-[#1E293B]">{record.session} · {record.term} Term Tuition</p>
                                <p className="text-slate-500 text-xs">
                                  Total: ₦{(Number(record.total_amount) || 0).toLocaleString()} · Status: {record.status || 'N/A'}
                                </p>
                              </div>
                              <div className="text-right">
                                <span className="font-bold text-[#16A34A]">
                                  ₦{(Number(record.amount_paid) || 0).toLocaleString()}
                                </span>
                                <p className="text-[11px] text-slate-400 mt-0.5">{new Date(record.created_at).toLocaleDateString()}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>

            {/* Footer */}
            <div className="no-print px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button 
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1E293B] text-white rounded-lg hover:bg-slate-800 transition-colors text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Print Dossier
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
