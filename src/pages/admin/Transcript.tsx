import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { Student, Class, Subject, Settings } from '../../types';
import { 
  Search, 
  Printer, 
  Loader2,
  GraduationCap,
  Trophy,
  User,
  Calendar,
  BookOpen,
  TrendingUp,
  FileText,
  BadgeCheck,
  CheckCircle2
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { getAcademicSessions, getRowScoreTotal } from '../../lib/utils';

export default function Transcript() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;

  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedSession, setSelectedSession] = useState('2025/2026');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [classSubjects, setClassSubjects] = useState<Subject[]>([]);
  const [cumulativeResults, setCumulativeResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchingResults, setFetchingResults] = useState(false);
  
  // Transfer-specific states
  const [reasonForLeaving, setReasonForLeaving] = useState('Transfer to another institution');
  const [conductRecord, setConductRecord] = useState('Satisfactory');
  const [principalComment, setPrincipalComment] = useState('He/She was a disciplined and hardworking student. Recommended for admission.');
  
  const reportRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    window.print();
  };

  useEffect(() => {
    if (profile) {
      fetchInitialData();
    }
  }, [profile]);

  async function fetchInitialData() {
    try {
      const [classesRes, settingsRes] = await Promise.all([
        supabase.from('classes').select('*').order('class_name'),
        supabase.from('settings').select('*').single()
      ]);
      setClasses(classesRes.data || []);
      setSettings(settingsRes.data);
      if (settingsRes.data?.current_session) {
        setSelectedSession(settingsRes.data.current_session);
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchStudents(classId: string, sessionOverride?: string) {
    const activeSession = sessionOverride ?? selectedSession;
    setSelectedClass(classId);
    setSelectedStudent(null);
    setCumulativeResults([]);
    
    if (!classId) return;

    try {
      const currentStudentsPromise = supabase
        .from('students')
        .select('*')
        .eq('class_id', classId)
        .order('last_name');

      const enrollmentPromise = activeSession && activeSession !== 'all'
        ? supabase
            .from('student_enrollments')
            .select('student_id')
            .eq('class_id', classId)
            .eq('session', activeSession)
        : Promise.resolve({ data: [] as any[], error: null });

      const scoredResultsPromise = activeSession && activeSession !== 'all'
        ? supabase
            .from('results')
            .select('student_id')
            .eq('class_id', classId)
            .eq('session', activeSession)
        : Promise.resolve({ data: [] as any[], error: null });

      const [studentsRes, enrollRes, scoredRes, classSubjectsRes] = await Promise.all([
        currentStudentsPromise,
        enrollmentPromise,
        scoredResultsPromise,
        supabase
          .from('class_subjects')
          .select('subject_id, subjects(*)')
          .eq('class_id', classId)
      ]);

      if (studentsRes.error) throw studentsRes.error;
      if (classSubjectsRes.error) throw classSubjectsRes.error;

      const rosterMap = new Map<number, Student>();
      (studentsRes.data || []).forEach((st: Student) => rosterMap.set(st.id, st));

      const missingIds = Array.from(
        new Set([
          ...((enrollRes.data || []).map((e: any) => Number(e.student_id))),
          ...((scoredRes.data || []).map((r: any) => Number(r.student_id))),
        ])
      ).filter((id) => id && !rosterMap.has(id));

      if (missingIds.length > 0) {
        const { data: historicalStudents } = await supabase
          .from('students')
          .select('*')
          .in('id', missingIds);
        (historicalStudents || []).forEach((st: Student) => rosterMap.set(st.id, st));
      }

      const mergedRoster = Array.from(rosterMap.values()).sort((a, b) =>
        `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`)
      );
      setStudents(mergedRoster);

      const subjectsForClass = (classSubjectsRes.data || []).map(d => {
        const sub = Array.isArray(d.subjects) ? d.subjects[0] : d.subjects;
        return sub as unknown as Subject;
      }).filter(Boolean) || [];

      setClassSubjects(subjectsForClass);
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  async function fetchTranscriptData(student: Student, sessionOverride?: string) {
    const activeSession = sessionOverride ?? selectedSession;
    setSelectedStudent(student);
    setFetchingResults(true);
    try {
      let query = supabase
        .from('results')
        .select('*, subjects(subject_name)')
        .eq('student_id', student.id);

      if (activeSession && activeSession !== 'all') {
        query = query.eq('session', activeSession);
      }

      const { data: allResults, error } = await query;

      if (error) throw error;

      const subjectMap = new Map<number, string>();
      classSubjects.forEach((s) => subjectMap.set(s.id, s.subject_name));
      (allResults || []).forEach((r: any) => {
        if (r.subject_id && !subjectMap.has(r.subject_id)) {
          const subName = Array.isArray(r.subjects) ? r.subjects[0]?.subject_name : r.subjects?.subject_name;
          subjectMap.set(r.subject_id, subName || `Subject #${r.subject_id}`);
        }
      });

      const getTermTotal = (r: any) => getRowScoreTotal(r);

      const averageTermList = (items: any[]) => {
        const totals = items.map(getTermTotal).filter((v) => v > 0);
        if (totals.length === 0) return 0;
        return totals.reduce((a, b) => a + b, 0) / totals.length;
      };

      const cumulative = Array.from(subjectMap.entries()).map(([subjectId, subjectName]) => {
        const subRows = (allResults || []).filter((r: any) => r.subject_id === subjectId);
        const firstTermScore = averageTermList(subRows.filter((r: any) => r.term?.toLowerCase().includes('1st')));
        const secondTermScore = averageTermList(subRows.filter((r: any) => r.term?.toLowerCase().includes('2nd')));
        const thirdTermScore = averageTermList(subRows.filter((r: any) => r.term?.toLowerCase().includes('3rd')));

        // Weighted 30/30/40 normalized by recorded terms so mid-session transfers aren't penalized
        const activeWeight =
          (firstTermScore > 0 ? 0.3 : 0) +
          (secondTermScore > 0 ? 0.3 : 0) +
          (thirdTermScore > 0 ? 0.4 : 0);

        const weightedSum = (firstTermScore * 0.3) + (secondTermScore * 0.3) + (thirdTermScore * 0.4);
        const cumulativeTotal = activeWeight > 0 ? weightedSum / activeWeight : 0;

        return {
          subject_id: subjectId,
          subject_name: subjectName,
          first_term: firstTermScore,
          second_term: secondTermScore,
          third_term: thirdTermScore,
          cumulative: cumulativeTotal,
          has_result: firstTermScore > 0 || secondTermScore > 0 || thirdTermScore > 0
        };
      }).filter(r => r.has_result);

      setCumulativeResults(cumulative);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setFetchingResults(false);
    }
  }

  const calculateCumulativeTotal = () => cumulativeResults.reduce((acc, curr) => acc + curr.cumulative, 0);
  const calculateCumulativeAverage = () => {
    if (cumulativeResults.length === 0) return '0.00';
    return (calculateCumulativeTotal() / cumulativeResults.length).toFixed(2);
  };

  const getRemark = (score: number) => {
    if (score >= 75) return 'Excellent';
    if (score >= 70) return 'Very Good';
    if (score >= 65) return 'Good';
    if (score >= 60) return 'Credit';
    if (score >= 55) return 'Merit';
    if (score >= 50) return 'Pass';
    if (score >= 45) return 'Fair';
    if (score >= 40) return 'Poor';
    return 'Fail';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-7 h-7 animate-spin text-[#1B4FD8]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Student Transfer &amp; Transcript</h1>
          <p className="text-sm text-slate-500 mt-0.5">Official academic record and transfer release certificate.</p>
        </div>
        {selectedStudent && (
          <button
            onClick={() => handlePrint()}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Print Transcript
          </button>
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1 space-y-4 no-print">
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Academic Session</label>
              <select
                value={selectedSession}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedSession(val);
                  if (selectedClass) {
                    fetchStudents(selectedClass, val);
                  }
                  if (selectedStudent) {
                    fetchTranscriptData(selectedStudent, val);
                  }
                }}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
              >
                <option value="all">All Recorded Sessions</option>
                {getAcademicSessions(settings?.current_session).map(sess => (
                  <option key={sess} value={sess}>{sess}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Select Class</label>
              <select
                value={selectedClass}
                onChange={(e) => fetchStudents(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
              >
                <option value="">Choose Class</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}
              </select>
            </div>

            {selectedClass && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Select Student</label>
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {students.map(student => (
                    <button
                      key={student.id}
                      onClick={() => fetchTranscriptData(student)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                        selectedStudent?.id === student.id
                          ? 'bg-[#1B4FD8] text-white'
                          : 'bg-slate-50 text-[#1E293B] hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-semibold">{student.first_name} {student.last_name}</div>
                      <div className={`text-xs font-mono tabular-nums ${selectedStudent?.id === student.id ? 'text-blue-100' : 'text-slate-500'}`}>
                        {student.admission_number}
                      </div>
                    </button>
                  ))}
                  {students.length === 0 && (
                    <p className="text-xs text-slate-500 py-2">No students in this class.</p>
                  )}
                </div>
              </div>
            )}

            {selectedStudent && (
              <div className="space-y-3.5 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-2 text-[#1B4FD8] font-semibold text-xs">
                  <FileText className="w-4 h-4" /> Transfer Details
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Reason for Leaving</label>
                  <input
                    type="text"
                    value={reasonForLeaving}
                    onChange={(e) => setReasonForLeaving(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                    placeholder="e.g. Family Relocation"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Conduct / Character</label>
                  <select
                    value={conductRecord}
                    onChange={(e) => setConductRecord(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                  >
                    <option value="Exemplary">Exemplary</option>
                    <option value="Very Good">Very Good</option>
                    <option value="Satisfactory">Satisfactory</option>
                    <option value="Fair">Fair</option>
                    <option value="Needs Improvement">Needs Improvement</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Principal&apos;s Recommendation</label>
                  <textarea
                    rows={3}
                    value={principalComment}
                    onChange={(e) => setPrincipalComment(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none resize-none"
                    placeholder="Brief evaluation for the receiving school..."
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-3">
          {fetchingResults ? (
            <div className="bg-white rounded-xl border border-slate-200 h-[560px] flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-[#1B4FD8]" />
            </div>
          ) : selectedStudent ? (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print:border-none">
              <div className="p-6 overflow-x-auto print:p-0">
                <div
                  ref={reportRef}
                  id="printable-transcript"
                  className="min-w-[760px] bg-white border border-slate-300 relative print:border-slate-400"
                >
                  {/* Top Institutional Accent Bar */}
                  <div className="h-1.5 w-full bg-[#1B4FD8]" />

                  <div className="p-8 print:p-6">
                    {/* Institutional Letterhead */}
                    <div className="flex items-center justify-between gap-6 pb-5 border-b border-slate-200">
                      <div className="w-20 h-20 border border-slate-200 rounded-lg p-1.5 flex items-center justify-center bg-white shrink-0">
                        {settings?.school_logo_url ? (
                          <img src={settings.school_logo_url} alt="School Crest" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                        ) : (
                          <GraduationCap className="w-10 h-10 text-[#1B4FD8]" />
                        )}
                      </div>

                      <div className="flex-1 text-center">
                        <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight uppercase">
                          {settings?.school_name || 'Bright Future College'}
                        </h1>
                        {settings?.school_address && (
                          <p className="text-xs text-slate-600 mt-0.5">{settings.school_address}</p>
                        )}
                        {settings?.school_motto && (
                          <p className="text-xs font-medium text-[#1B4FD8] mt-1">{settings.school_motto}</p>
                        )}
                        <div className="mt-3 inline-block px-4 py-1 bg-[#1E293B] text-white text-xs font-semibold tracking-wider uppercase rounded">
                          Official Academic Transcript &amp; Transfer Record
                        </div>
                      </div>

                      <div className="w-32 text-right text-xs text-slate-500 shrink-0 tabular-nums">
                        <p className="font-semibold text-[#1E293B]">Date Issued</p>
                        <p>{new Date().toLocaleDateString()}</p>
                        <p className="font-semibold text-[#1E293B] mt-2">Session</p>
                        <p>{selectedSession === 'all' ? 'All Sessions' : selectedSession}</p>
                      </div>
                    </div>

                    {/* Student Bio Grid */}
                    <div className="grid grid-cols-4 gap-4 py-4 px-4 my-5 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs">
                      <div>
                        <span className="text-slate-500 block">Student Name</span>
                        <span className="font-semibold text-[#1E293B] text-sm">
                          {selectedStudent.first_name} {selectedStudent.last_name} {selectedStudent.middle_name || ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Admission Number</span>
                        <span className="font-mono font-semibold text-[#1E293B] text-sm tabular-nums">
                          {selectedStudent.admission_number}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Current / Last Class</span>
                        <span className="font-semibold text-[#1E293B] text-sm">
                          {classes.find(c => c.id === parseInt(selectedClass))?.class_name || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Gender</span>
                        <span className="font-semibold text-[#1E293B] text-sm capitalize">
                          {selectedStudent.gender}
                        </span>
                      </div>
                    </div>

                    {/* Academic Cumulative Table */}
                    <table className="w-full border-collapse border border-slate-300 mb-6 tabular-nums text-xs">
                      <thead>
                        <tr className="bg-[#1E293B] text-white font-semibold">
                          <th className="px-3 py-2.5 text-left border border-slate-700 w-10">S/N</th>
                          <th className="px-3 py-2.5 text-left border border-slate-700">Subject</th>
                          <th className="px-3 py-2.5 text-center border border-slate-700">1st Term (30%)</th>
                          <th className="px-3 py-2.5 text-center border border-slate-700">2nd Term (30%)</th>
                          <th className="px-3 py-2.5 text-center border border-slate-700">3rd Term (40%)</th>
                          <th className="px-3 py-2.5 text-center border border-slate-700">Session Weighted</th>
                          <th className="px-3 py-2.5 text-center border border-slate-700">Remark</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cumulativeResults.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-500 border border-slate-200">
                              No term scores recorded for {selectedSession === 'all' ? 'this student' : selectedSession}.
                            </td>
                          </tr>
                        ) : (
                          cumulativeResults.map((r, idx) => (
                            <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                              <td className="px-3 py-2.5 border border-slate-200 text-slate-500 font-medium">{idx + 1}</td>
                              <td className="px-3 py-2.5 border border-slate-200 font-semibold text-[#1E293B]">{r.subject_name}</td>
                              <td className="px-3 py-2.5 border border-slate-200 text-center text-slate-700">{r.first_term ? r.first_term.toFixed(1) : '-'}</td>
                              <td className="px-3 py-2.5 border border-slate-200 text-center text-slate-700">{r.second_term ? r.second_term.toFixed(1) : '-'}</td>
                              <td className="px-3 py-2.5 border border-slate-200 text-center text-slate-700">{r.third_term ? r.third_term.toFixed(1) : '-'}</td>
                              <td className="px-3 py-2.5 border border-slate-200 text-center font-bold text-[#1B4FD8] text-sm">{r.cumulative.toFixed(1)}</td>
                              <td className="px-3 py-2.5 border border-slate-200 text-center">
                                <span className={`font-semibold ${r.cumulative >= 45 ? 'text-[#16A34A]' : 'text-rose-700'}`}>
                                  {getRemark(r.cumulative)}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 font-bold text-[#1E293B]">
                          <td colSpan={5} className="px-3 py-2.5 border border-slate-300 text-right">
                            Cumulative Session Average ({cumulativeResults.length} Subjects)
                          </td>
                          <td className="px-3 py-2.5 border border-slate-300 text-center text-sm text-[#1B4FD8]">
                            {calculateCumulativeAverage()}%
                          </td>
                          <td className="px-3 py-2.5 border border-slate-300 text-center">
                            {parseFloat(calculateCumulativeAverage()) >= 45 ? 'Promoted' : 'Under Review'}
                          </td>
                        </tr>
                      </tfoot>
                    </table>

                    {/* Transfer & Character Summary */}
                    <div className="grid grid-cols-2 gap-4 mb-6 text-xs">
                      <div className="p-4 border border-slate-200 rounded-lg bg-[#F8FAFC] space-y-2.5">
                        <h3 className="font-semibold text-[#1E293B] pb-1.5 border-b border-slate-200">
                          Conduct &amp; Transfer Details
                        </h3>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">General Conduct:</span>
                          <span className="font-semibold text-[#1E293B]">{conductRecord}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Reason for Leaving:</span>
                          <span className="font-semibold text-[#1E293B] text-right">{reasonForLeaving}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Promotion Standing:</span>
                          <span className={`font-semibold ${parseFloat(calculateCumulativeAverage()) >= 45 ? 'text-[#16A34A]' : 'text-amber-700'}`}>
                            {parseFloat(calculateCumulativeAverage()) >= 45 ? 'Promoted to Next Class' : 'Pending Review'}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 border border-slate-200 rounded-lg bg-[#F8FAFC] space-y-2">
                        <h3 className="font-semibold text-[#1E293B] pb-1.5 border-b border-slate-200">
                          Principal&apos;s Recommendation
                        </h3>
                        <p className="text-slate-700 leading-relaxed">{principalComment}</p>
                      </div>
                    </div>

                    {/* Certification & Signatures */}
                    <div className="p-4 border border-slate-200 rounded-lg bg-white mb-8 text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-[#1E293B] block mb-1">Transfer Release Certification</span>
                      This certifies that <span className="font-semibold text-[#1E293B]">{selectedStudent.first_name} {selectedStudent.last_name}</span>{' '}
                      ({selectedStudent.admission_number}) has been a bonafide student of{' '}
                      <span className="font-semibold text-[#1E293B]">{settings?.school_name || 'Bright Future College'}</span>. This official academic transcript is valid only with the principal&apos;s signature and institutional stamp.
                    </div>

                    <div className="grid grid-cols-3 gap-8 pt-6 text-center text-xs">
                      <div>
                        <div className="h-12 border-b border-slate-400 mb-1.5" />
                        <p className="font-semibold text-[#1E293B]">Exam Officer</p>
                        <p className="text-slate-500">Signature &amp; Date</p>
                      </div>
                      <div>
                        <div className="h-12 border border-dashed border-slate-300 rounded flex items-center justify-center text-slate-400 mb-1.5">
                          Official School Stamp
                        </div>
                      </div>
                      <div>
                        <div className="h-12 border-b border-slate-400 mb-1.5 flex items-end justify-center pb-1">
                          {settings?.principal_signature_url && (
                            <img
                              src={settings.principal_signature_url}
                              alt="Principal Signature"
                              className="max-h-10 object-contain"
                              referrerPolicy="no-referrer"
                            />
                          )}
                        </div>
                        <p className="font-semibold text-[#1E293B]">Principal / Head of School</p>
                        <p className="text-slate-500">Signature &amp; Date</p>
                      </div>
                    </div>

                    <div className="mt-6 pt-3 border-t border-slate-200 flex justify-between items-center text-[11px] text-slate-500">
                      <span>{settings?.school_name || 'Bright Future College'} · Academic Records Office</span>
                      <span>Page 1 of 1</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 h-[520px] flex flex-col items-center justify-center text-slate-500 p-8 text-center">
              <FileText className="w-12 h-12 mb-3 text-slate-300" />
              <h3 className="text-base font-bold text-[#1E293B] mb-1">Select a Student</h3>
              <p className="text-sm max-w-xs text-slate-500">Choose a class and student from the left panel to generate their official academic transcript.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
