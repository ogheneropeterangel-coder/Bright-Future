import React, { useEffect, useState, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import {
  BookOpen,
  School,
  ClipboardList,
  GraduationCap,
  Printer,
  X,
  CheckCircle2,
  Lock,
  Wallet,
  Megaphone
} from 'lucide-react';
import AIHomeworkHelper from '../../components/AIHomeworkHelper';
import { Announcement } from '../../types';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import { ReportCardDocument } from '../../components/ReportCardDocument';

export default function StudentDashboard() {
  const { profile } = useAuth();
  const [studentData, setStudentData] = useState<any>(null);
  const [results, setResults] = useState<any[]>([]);
  const [psychomotor, setPsychomotor] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState<{ present: number; total: number }>({ present: 0, total: 0 });
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'table' | 'report'>('table');
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [classResults, setClassResults] = useState<any[]>([]);
  const [classStudents, setClassStudents] = useState<any[]>([]);
  const [feeRecord, setFeeRecord] = useState<any>(null);
  const [feeStandard, setFeeStandard] = useState<number>(0);
  const [isRestricted, setIsRestricted] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  useEffect(() => {
    const totalRequired = feeRecord?.total_amount ? Number(feeRecord.total_amount) : feeStandard;
    if (feeRecord) {
      setIsRestricted(feeRecord.status === 'Not Paid');
    } else if (totalRequired > 0) {
      setIsRestricted(true);
    } else {
      setIsRestricted(false);
    }
  }, [feeRecord, feeStandard]);

  const filteredResults = useMemo(
    () => results.filter(r => r.term === selectedTerm && r.session === selectedSession),
    [results, selectedTerm, selectedSession]
  );

  const getScoreTotal = (r: any) =>
    Number(r?.assgnt1_score || 0) +
    Number(r?.assgnt2_score || 0) +
    Number(r?.ca1_score || 0) +
    Number(r?.ca2_score || 0) +
    Number(r?.exam_score || 0);

  const calculateTotal = () => filteredResults.reduce((acc, curr) => acc + getScoreTotal(curr), 0);
  const calculateAverage = () => {
    if (filteredResults.length === 0) return '0.0';
    return (calculateTotal() / filteredResults.length).toFixed(1);
  };

  const calculatePosition = () => {
    if (!studentData || classResults.length === 0) return { rank: '-', total: classStudents.length };

    const averages = classStudents.map(s => {
      const studentResults = classResults.filter(r => r.student_id === s.id && getScoreTotal(r) > 0);
      if (studentResults.length === 0) return { id: s.id, avg: 0 };
      const total = studentResults.reduce((acc, r) => acc + getScoreTotal(r), 0);
      return { id: s.id, avg: total / studentResults.length };
    });

    const sorted = [...averages].sort((a, b) => b.avg - a.avg);
    const rank = sorted.findIndex(s => s.id === studentData.id) + 1;

    if (rank === 0) return { rank: '-', total: classStudents.length };

    const j = rank % 10, k = rank % 100;
    let rankStr = rank.toString();
    if (j === 1 && k !== 11) rankStr = rank + 'st';
    else if (j === 2 && k !== 12) rankStr = rank + 'nd';
    else if (j === 3 && k !== 13) rankStr = rank + 'rd';
    else rankStr = rank + 'th';

    return { rank: rankStr, total: classStudents.length };
  };

  const calculateSubjectPosition = (subjectId: number, score: number) => {
    if (classResults.length === 0) return '-';

    const subjectScores = classResults
      .filter(r => r.subject_id === subjectId && getScoreTotal(r) > 0)
      .map(r => getScoreTotal(r));

    if (subjectScores.length === 0) return '-';

    const sortedScores = [...subjectScores].sort((a, b) => b - a);
    const rank = sortedScores.indexOf(score) + 1;

    if (rank === 0) return '-';

    const j = rank % 10, k = rank % 100;
    if (j === 1 && k !== 11) return rank + 'st';
    if (j === 2 && k !== 12) return rank + 'nd';
    if (j === 3 && k !== 13) return rank + 'rd';
    return rank + 'th';
  };

  const getRemark = (score: number) => {
    if (score >= 75) return 'Excellent';
    if (score >= 70) return 'V. Good';
    if (score >= 65) return 'Good';
    if (score >= 60) return 'Credit';
    if (score >= 55) return 'Merit';
    if (score >= 50) return 'Pass';
    if (score >= 45) return 'Fair';
    if (score >= 40) return 'Poor';
    return 'Fail';
  };

  const sessions = useMemo(
    () =>
      Array.from({ length: 5 }, (_, i) => {
        const year = new Date().getFullYear() - i;
        return `${year}/${year + 1}`;
      }),
    []
  );

  const terms = ['1st', '2nd', '3rd'];
  const getTermLabel = (term: string) => {
    if (term === '1st') return '1st Term';
    if (term === '2nd') return '2nd Term';
    if (term === '3rd') return '3rd Term';
    return term;
  };

  useEffect(() => {
    async function fetchStudentData() {
      if (!profile || !profile.username) return;

      try {
        setLoading(true);
        const [settingsRes, studentRes] = await Promise.all([
          supabase.from('settings').select('*').single(),
          supabase.from('students').select('*, class:classes(*)').eq('admission_number', profile.username).maybeSingle()
        ]);

        let termToUse = selectedTerm;
        let sessionToUse = selectedSession;

        if (settingsRes.data) {
          setSettings(settingsRes.data);
          if (!selectedTerm) {
            termToUse = settingsRes.data.current_term;
            setSelectedTerm(termToUse);
          }
          if (!selectedSession) {
            sessionToUse = settingsRes.data.current_session;
            setSelectedSession(sessionToUse);
          }
        }

        const student = studentRes.data;
        if (student) {
          setStudentData(student);

          const [
            resultsRes,
            psychoRes,
            classResultsRes,
            classStudentsRes,
            attendanceRes,
            feeRes,
            standardRes,
            annRes
          ] = await Promise.all([
            supabase.from('results').select('*, subject:subjects(*)').eq('student_id', student.id).order('created_at', { ascending: false }),
            supabase.from('psychomotor_skills').select('*').eq('student_id', student.id).eq('term', termToUse).eq('session', sessionToUse).maybeSingle(),
            supabase.from('results').select('*').eq('class_id', student.class_id).eq('term', termToUse).eq('session', sessionToUse),
            supabase.from('students').select('id').eq('class_id', student.class_id),
            supabase.from('attendance').select('status').eq('student_id', student.id).eq('term', termToUse).eq('session', sessionToUse),
            supabase.from('fee_records').select('*').eq('student_id', student.id).eq('term', termToUse).eq('session', sessionToUse).maybeSingle(),
            supabase.from('fee_standards').select('amount').eq('class_id', student.class_id).eq('term', termToUse).eq('session', sessionToUse).maybeSingle(),
            supabase.from('announcements').select('*').or('target_role.eq.all,target_role.eq.student').limit(10)
          ]);

          const nonZeroResults = (resultsRes.data || []).filter((r: any) => getScoreTotal(r) > 0);
          setResults(nonZeroResults);
          setPsychomotor(psychoRes.data);
          setClassResults(classResultsRes.data || []);
          setClassStudents(classStudentsRes.data || []);

          if (attendanceRes.data) {
            setAttendanceStats({
              present: attendanceRes.data.filter(a => a.status === 'Present').length,
              total: attendanceRes.data.length
            });
          }

          setFeeRecord(feeRes.data);
          setFeeStandard(Number(standardRes.data?.amount || 0));

          const finalAnnouncements = (annRes.data || [])
            .filter(a => !a.target_class_id || a.target_class_id === student.class_id)
            .slice(0, 5);
          setAnnouncements(finalAnnouncements);
        }
      } catch (error) {
        console.error('Error fetching student data:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchStudentData();
  }, [profile, selectedTerm, selectedSession]);

  if (loading) return <DashboardSkeleton />;

  if (isRestricted && studentData) {
    const requiredTotal = feeRecord?.total_amount ? Number(feeRecord.total_amount) : feeStandard;
    const paidAmount = Number(feeRecord?.amount_paid || 0);
    const outstanding = Math.max(0, requiredTotal - paidAmount);

    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-xl p-8 border border-slate-200 shadow-sm text-center space-y-6">
          <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center mx-auto border border-rose-200">
            <Lock className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[#1E293B]">Portal Access Restricted</h1>
            <p className="text-sm text-slate-600">
              Access to your portal for <span className="font-semibold text-slate-900">{settings?.current_term} Term · {settings?.current_session}</span> is paused until school fees are cleared.
            </p>
          </div>

          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Total Required</span>
              <span className="font-bold font-mono tabular-nums text-slate-900">₦{requiredTotal.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-rose-600 font-medium">Outstanding Balance</span>
              <span className="font-bold font-mono tabular-nums text-rose-600">₦{outstanding.toLocaleString()}</span>
            </div>
          </div>

          <div className="text-left space-y-2.5 text-xs text-slate-600">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
              <span>Make payment at the Bursar's office or approved school bank account.</span>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#1B4FD8] shrink-0" />
              <span>Once verified by the Cashier, your dashboard and report cards unlock automatically.</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pos = calculatePosition();
  const formattedReportRows = filteredResults.map(r => {
    const total = getScoreTotal(r);
    return {
      subject_id: r.subject_id,
      subject_name: r.subject?.subject_name || 'Subject',
      assgnt1_score: r.assgnt1_score || 0,
      assgnt2_score: r.assgnt2_score || 0,
      ca1_score: r.ca1_score || 0,
      ca2_score: r.ca2_score || 0,
      exam_score: r.exam_score || 0,
      total_score: total,
      subject_position: calculateSubjectPosition(r.subject_id, total),
      teacher_comment: r.teacher_comment,
      teacher_sign: r.teacher_sign,
    };
  });

  const feeBalance = ((feeRecord?.total_amount ? Number(feeRecord.total_amount) : feeStandard) - Number(feeRecord?.amount_paid || 0));

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">
            Welcome, {studentData ? `${studentData.first_name} ${studentData.last_name}` : profile?.name}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track your academic performance, attendance, and termly report cards.
          </p>
        </div>

        {studentData && (
          <div className="flex items-center gap-3 px-4 py-2.5 bg-slate-50 rounded-lg border border-slate-200 shrink-0">
            <div className="w-9 h-9 bg-[#1B4FD8] rounded-lg flex items-center justify-center text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Admission Number</p>
              <p className="text-sm font-bold text-[#1E293B] font-mono tabular-nums">{studentData.admission_number}</p>
            </div>
          </div>
        )}
      </header>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-blue-50 text-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0">
            <School className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Current Class</p>
            <p className="text-lg font-bold text-[#1E293B]">{studentData?.class?.class_name || 'Not Assigned'}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-emerald-50 text-[#22C55E] rounded-lg flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Attendance</p>
            <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
              {attendanceStats.present} / {attendanceStats.total} Days
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-slate-100 text-slate-700 rounded-lg flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Subjects</p>
            <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
              {results.length > 0 ? new Set(results.map(r => r.subject_id)).size : 0}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500">Fees Balance</p>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
                ₦{Math.max(0, feeBalance).toLocaleString()}
              </p>
              <span className={`text-xs font-semibold ${
                feeRecord?.status === 'Paid' ? 'text-[#22C55E]' :
                feeRecord?.status === 'Partial' ? 'text-amber-600' : 'text-rose-600'
              }`}>
                {feeRecord?.status || 'Not Paid'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Announcements Feed */}
      {announcements.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-[#1E293B] flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#1B4FD8]" />
            <span>School Announcements</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {announcements.map((ann) => (
              <div key={ann.id} className="bg-white p-4 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Notice</span>
                  <span className="font-mono tabular-nums">{new Date(ann.created_at).toLocaleDateString()}</span>
                </div>
                <h3 className="font-semibold text-sm text-[#1E293B] line-clamp-1">{ann.title}</h3>
                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{ann.content}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Academic Results Card */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#1E293B]">Academic Results</h2>
                <p className="text-xs text-slate-500">Filter your scores by session and term.</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <button
                    onClick={() => setViewMode('table')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      viewMode === 'table' ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Table View
                  </button>
                  <button
                    onClick={() => setViewMode('report')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      viewMode === 'report' ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Report Card
                  </button>
                </div>

                <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                  <select
                    value={selectedSession}
                    onChange={(e) => setSelectedSession(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-700 px-2.5 py-2 outline-none cursor-pointer border-r border-slate-200"
                  >
                    {sessions.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select
                    value={selectedTerm}
                    onChange={(e) => setSelectedTerm(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-700 px-2.5 py-2 outline-none cursor-pointer"
                  >
                    {terms.map(t => <option key={t} value={t}>{getTermLabel(t)}</option>)}
                  </select>
                </div>

                <button
                  onClick={() => setIsPrintModalOpen(true)}
                  disabled={filteredResults.length === 0 || feeRecord?.results_locked !== false}
                  className="flex items-center gap-2 px-3.5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-xs"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Report</span>
                </button>
              </div>
            </div>

            {feeRecord?.results_locked !== false ? (
              <div className="py-12 text-center space-y-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
                <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center mx-auto border border-rose-200">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="max-w-md mx-auto px-4">
                  <h3 className="text-base font-bold text-[#1E293B]">Results Restricted</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Access to your academic results for {selectedTerm} Term · {selectedSession} is restricted pending school fee clearance. Visit the bursar's office to unlock.
                  </p>
                </div>
              </div>
            ) : viewMode === 'table' ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-3 px-3 text-left">Subject</th>
                      <th className="py-3 px-2 text-center">1st Assgnt</th>
                      <th className="py-3 px-2 text-center">2nd Assgnt</th>
                      <th className="py-3 px-2 text-center">1st Test</th>
                      <th className="py-3 px-2 text-center">2nd Test</th>
                      <th className="py-3 px-2 text-center">Exams</th>
                      <th className="py-3 px-2 text-center">Total</th>
                      <th className="py-3 px-2 text-center">Pos</th>
                      <th className="py-3 px-2 text-center">Grade</th>
                      <th className="py-3 px-3 text-left">Comment</th>
                      <th className="py-3 px-2 text-center">Sign.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredResults.length > 0 ? (
                      filteredResults.map((result) => {
                        const total = getScoreTotal(result);
                        const getGrade = (score: number) => {
                          if (score >= 75) return { label: 'A', color: 'text-emerald-700 bg-emerald-50' };
                          if (score >= 65) return { label: 'B', color: 'text-[#1B4FD8] bg-blue-50' };
                          if (score >= 55) return { label: 'C', color: 'text-amber-700 bg-amber-50' };
                          if (score >= 50) return { label: 'D', color: 'text-orange-700 bg-orange-50' };
                          if (score >= 45) return { label: 'E', color: 'text-slate-700 bg-slate-100' };
                          return { label: 'F', color: 'text-rose-700 bg-rose-50' };
                        };
                        const grade = getGrade(total);
                        const subjPos = calculateSubjectPosition(result.subject_id, total);
                        const remark = result.teacher_comment || getRemark(total);

                        return (
                          <tr key={result.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-3 font-semibold text-[#1E293B]">
                              {result.subject?.subject_name}
                            </td>
                            <td className="py-3 px-2 text-center font-mono text-slate-600">{result.assgnt1_score || 0}</td>
                            <td className="py-3 px-2 text-center font-mono text-slate-600">{result.assgnt2_score || 0}</td>
                            <td className="py-3 px-2 text-center font-mono text-slate-600">{result.ca1_score}</td>
                            <td className="py-3 px-2 text-center font-mono text-slate-600">{result.ca2_score}</td>
                            <td className="py-3 px-2 text-center font-mono text-slate-600">{result.exam_score}</td>
                            <td className="py-3 px-2 text-center font-mono font-bold text-[#1B4FD8]">{total}</td>
                            <td className="py-3 px-2 text-center font-semibold text-slate-700">{subjPos}</td>
                            <td className="py-3 px-2 text-center">
                              <span className={`inline-block px-2 py-0.5 rounded font-bold text-[11px] ${grade.color}`}>
                                {grade.label}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-left text-slate-600">{remark}</td>
                            <td className="py-3 px-2 text-center italic text-slate-500">{result.teacher_sign || '—'}</td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={11} className="py-10 text-center text-slate-400">
                          No results recorded for {selectedTerm} Term, {selectedSession}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <ReportCardDocument
                  schoolName={settings?.school_name || 'Bright Future College'}
                  schoolAddress={settings?.school_address}
                  schoolMotto={settings?.school_motto}
                  schoolLogoUrl={settings?.school_logo_url}
                  principalSignatureUrl={settings?.principal_signature_url}
                  term={selectedTerm}
                  session={selectedSession}
                  endOfTerm={settings?.end_of_term}
                  nextTermBegins={settings?.next_term_begins}
                  studentName={`${studentData?.first_name || ''} ${studentData?.last_name || ''}`}
                  admissionNumber={studentData?.admission_number || ''}
                  className={studentData?.class?.class_name || 'N/A'}
                  positionRank={pos.rank}
                  positionTotal={pos.total}
                  attendancePresent={psychomotor?.total_days > 0 ? psychomotor.days_present : attendanceStats.present}
                  attendanceTotal={psychomotor?.total_days > 0 ? psychomotor.total_days : attendanceStats.total}
                  totalMarks={calculateTotal()}
                  averageScore={calculateAverage()}
                  results={formattedReportRows}
                  psychomotor={psychomotor}
                  getRemark={getRemark}
                />
              </div>
            )}
          </div>

          <AIHomeworkHelper />
        </div>

        {/* Right Column: Recent Scores */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1E293B]">Recent Scores</h2>
              <ClipboardList className="w-4 h-4 text-slate-400" />
            </div>

            <div className="divide-y divide-slate-100">
              {results.length > 0 ? (
                results.slice(0, 6).map((result) => {
                  const score = getScoreTotal(result);
                  return (
                    <div key={result.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1E293B] truncate">{result.subject?.subject_name}</p>
                        <p className="text-xs text-slate-500">
                          {result.term} Term · {result.session}
                        </p>
                      </div>
                      <span className={`font-mono text-sm font-bold tabular-nums ${
                        score >= 70 ? 'text-[#22C55E]' :
                        score >= 50 ? 'text-[#1B4FD8]' : 'text-amber-600'
                      }`}>
                        {score}%
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-center py-8 text-slate-400 text-xs">No results recorded yet.</p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Print Report Modal */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">Report Card Print Preview</h2>
                <p className="text-xs text-slate-500">{selectedTerm} Term · {selectedSession}</p>
              </div>
              <button
                onClick={() => setIsPrintModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
              <ReportCardDocument
                schoolName={settings?.school_name || 'Bright Future College'}
                schoolAddress={settings?.school_address}
                schoolMotto={settings?.school_motto}
                schoolLogoUrl={settings?.school_logo_url}
                principalSignatureUrl={settings?.principal_signature_url}
                term={selectedTerm}
                session={selectedSession}
                endOfTerm={settings?.end_of_term}
                nextTermBegins={settings?.next_term_begins}
                studentName={`${studentData?.first_name || ''} ${studentData?.last_name || ''}`}
                admissionNumber={studentData?.admission_number || ''}
                className={studentData?.class?.class_name || 'N/A'}
                positionRank={pos.rank}
                positionTotal={pos.total}
                attendancePresent={psychomotor?.total_days > 0 ? psychomotor.days_present : attendanceStats.present}
                attendanceTotal={psychomotor?.total_days > 0 ? psychomotor.total_days : attendanceStats.total}
                totalMarks={calculateTotal()}
                averageScore={calculateAverage()}
                results={formattedReportRows}
                psychomotor={psychomotor}
                getRemark={getRemark}
              />
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end gap-3">
              <button
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 text-sm text-slate-600 font-semibold hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => window.print()}
                className="px-5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg font-semibold text-sm flex items-center gap-2 transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print Report Card</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
