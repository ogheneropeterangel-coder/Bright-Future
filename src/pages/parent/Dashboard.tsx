import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import {
  Announcement,
  Assignment,
  AssignmentSubmission,
  FeeStandard,
  FeeTransaction,
  ParentStudent,
} from '../../types';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import { ReportCardDocument } from '../../components/ReportCardDocument';
import {
  computeCompetitionRanks,
  computeFeeSummary,
  formatOrdinal,
  getAcademicSessions,
  getRowScoreTotal,
} from '../../lib/utils';
import { downloadSingleReportCardPDF } from '../../lib/reportCardPdf';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileDown,
  GraduationCap,
  Lock,
  Megaphone,
  Printer,
  Receipt,
  School,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';

export default function ParentDashboard() {
  const { profile } = useAuth();
  const [linkedChildren, setLinkedChildren] = useState<ParentStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [settings, setSettings] = useState<any>(null);
  const [selectedTerm, setSelectedTerm] = useState('1st');
  const [selectedSession, setSelectedSession] = useState('2025/2026');
  const [loading, setLoading] = useState(true);
  const [childLoading, setChildLoading] = useState(false);

  // Per-child states
  const [results, setResults] = useState<any[]>([]);
  const [psychomotor, setPsychomotor] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState({ present: 0, total: 0 });
  const [classResults, setClassResults] = useState<any[]>([]);
  const [classStudents, setClassStudents] = useState<any[]>([]);
  const [rpcRanking, setRpcRanking] = useState<{
    overall_position: number | null;
    total_students: number;
    subject_positions: Record<string, number>;
  } | null>(null);

  const [feeRecord, setFeeRecord] = useState<any>(null);
  const [feeStandard, setFeeStandard] = useState<FeeStandard | null>(null);
  const [feeTransactions, setFeeTransactions] = useState<FeeTransaction[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [viewMode, setViewMode] = useState<'table' | 'report'>('table');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [activeReceiptTx, setActiveReceiptTx] = useState<FeeTransaction | null>(null);

  const selectedLink = useMemo(
    () => linkedChildren.find((c) => c.student_id === selectedStudentId) || linkedChildren[0] || null,
    [linkedChildren, selectedStudentId]
  );
  const studentData = selectedLink?.student || null;

  useEffect(() => {
    if (!profile) return;
    initParentPortal();
  }, [profile]);

  async function initParentPortal() {
    setLoading(true);
    try {
      const [settingsRes, linksRes, annRes] = await Promise.all([
        supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
        supabase
          .from('parent_students')
          .select('*, student:students(*, class:classes(*))')
          .eq('parent_id', profile!.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('announcements')
          .select('*')
          .or('target_role.eq.all,target_role.eq.parent')
          .order('created_at', { ascending: false })
          .limit(6),
      ]);

      if (settingsRes.data) {
        setSettings(settingsRes.data);
        setSelectedTerm(settingsRes.data.current_term || '1st');
        setSelectedSession(settingsRes.data.current_session || '2025/2026');
      }

      const normalizedLinks: ParentStudent[] = (linksRes.data || []).map((row: any) => {
        const stu = Array.isArray(row.student) ? row.student[0] : row.student;
        return {
          ...row,
          student: stu
            ? { ...stu, class: Array.isArray(stu.class) ? stu.class[0] : stu.class }
            : undefined,
        };
      });

      setLinkedChildren(normalizedLinks);
      if (normalizedLinks.length > 0) {
        setSelectedStudentId(normalizedLinks[0].student_id);
      }
      setAnnouncements(annRes.data || []);
    } catch (error: any) {
      toast.error(error.message || 'Unable to load parent portal');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (studentData && selectedTerm && selectedSession) {
      fetchChildDetails(studentData, selectedTerm, selectedSession);
    }
  }, [studentData?.id, selectedTerm, selectedSession]);

  async function fetchChildDetails(student: any, term: string, session: string) {
    setChildLoading(true);
    try {
      const [
        resultsRes,
        psychoRes,
        classResultsRes,
        classStudentsRes,
        rankRpcRes,
        attendanceRes,
        feeRes,
        standardRes,
        assignmentsRes,
        submissionsRes,
      ] = await Promise.all([
        supabase
          .from('results')
          .select('*, subject:subjects(*)')
          .eq('student_id', student.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('psychomotor_skills')
          .select('*')
          .eq('student_id', student.id)
          .eq('term', term)
          .eq('session', session)
          .maybeSingle(),
        student.class_id
          ? supabase.from('results').select('*').eq('class_id', student.class_id).eq('term', term).eq('session', session)
          : Promise.resolve({ data: [] }),
        student.class_id
          ? supabase.from('students').select('id').eq('class_id', student.class_id)
          : Promise.resolve({ data: [] }),
        student.class_id
          ? supabase.rpc('get_student_class_rankings', {
              p_student_id: student.id,
              p_class_id: student.class_id,
              p_term: term,
              p_session: session,
            })
          : Promise.resolve({ data: null, error: null }),
        supabase.from('attendance').select('status').eq('student_id', student.id).eq('term', term).eq('session', session),
        supabase.from('fee_records').select('*').eq('student_id', student.id).eq('term', term).eq('session', session).maybeSingle(),
        student.class_id
          ? supabase.from('fee_standards').select('*').eq('class_id', student.class_id).eq('term', term).eq('session', session).maybeSingle()
          : Promise.resolve({ data: null }),
        student.class_id
          ? supabase
              .from('assignments')
              .select('*, subject:subjects(subject_name)')
              .eq('class_id', student.class_id)
              .eq('term', term)
              .eq('session', session)
              .eq('is_published', true)
              .order('due_date', { ascending: true })
          : Promise.resolve({ data: [] }),
        supabase.from('assignment_submissions').select('*').eq('student_id', student.id),
      ]);

      setResults((resultsRes.data || []).filter((r: any) => getRowScoreTotal(r) > 0));
      setPsychomotor(psychoRes.data || null);
      setClassResults(classResultsRes.data || []);
      setClassStudents(classStudentsRes.data || []);
      setRpcRanking(!rankRpcRes.error && rankRpcRes.data ? rankRpcRes.data : null);

      if (attendanceRes.data) {
        setAttendanceStats({
          present: attendanceRes.data.filter((a: any) => a.status === 'Present').length,
          total: attendanceRes.data.length,
        });
      }

      setFeeRecord(feeRes.data || null);
      setFeeStandard(standardRes.data || null);

      if (feeRes.data?.id) {
        const { data: txData } = await supabase
          .from('fee_transactions')
          .select('*')
          .eq('fee_record_id', feeRes.data.id)
          .order('transaction_date', { ascending: false });
        setFeeTransactions(txData || []);
      } else {
        setFeeTransactions([]);
      }

      const cleanAssignments = (assignmentsRes.data || []).map((a: any) => ({
        ...a,
        subject: Array.isArray(a.subject) ? a.subject[0] : a.subject,
      }));
      setAssignments(cleanAssignments);
      setSubmissions(submissionsRes.data || []);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load student details');
    } finally {
      setChildLoading(false);
    }
  }

  const filteredResults = useMemo(
    () => results.filter((r) => r.term === selectedTerm && r.session === selectedSession),
    [results, selectedTerm, selectedSession]
  );

  const calculateTotal = () => filteredResults.reduce((acc, curr) => acc + getRowScoreTotal(curr), 0);
  const calculateAverage = () =>
    filteredResults.length === 0 ? '0.0' : (calculateTotal() / filteredResults.length).toFixed(1);

  const calculatePosition = () => {
    const totalStudents = rpcRanking?.total_students || classStudents.length;
    if (!studentData || filteredResults.length === 0) return { rank: '-', total: totalStudents };
    if (rpcRanking?.overall_position) {
      return { rank: formatOrdinal(rpcRanking.overall_position), total: totalStudents };
    }
    const averages = classStudents
      .map((s) => {
        const sRes = classResults.filter((r) => r.student_id === s.id && getRowScoreTotal(r) > 0);
        if (sRes.length === 0) return null;
        return { id: s.id, score: sRes.reduce((a, r) => a + getRowScoreTotal(r), 0) / sRes.length };
      })
      .filter((x): x is { id: number; score: number } => x !== null);
    const rank = computeCompetitionRanks(averages).get(studentData.id);
    return { rank: rank ? formatOrdinal(rank) : '-', total: totalStudents };
  };

  const calculateSubjectPosition = (subjectId: number, score: number) => {
    if (score <= 0) return '-';
    const rpcPos = rpcRanking?.subject_positions?.[String(subjectId)];
    if (rpcPos) return formatOrdinal(rpcPos);
    const sameSubject = classResults
      .filter((r) => r.subject_id === subjectId && getRowScoreTotal(r) > 0)
      .map((r) => ({ id: r.student_id, score: getRowScoreTotal(r) }));
    const rank = studentData ? computeCompetitionRanks(sameSubject).get(studentData.id) : undefined;
    return rank ? formatOrdinal(rank) : '-';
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

  const getTermLabel = (term?: string) => {
    const t = String(term || '').toLowerCase();
    if (t === '1st') return '1st Term';
    if (t === '2nd') return '2nd Term';
    if (t === '3rd') return '3rd Term';
    return term ? `${term} Term` : 'Current Term';
  };

  if (loading) return <DashboardSkeleton />;

  const sessions = getAcademicSessions(settings?.current_session);
  const pos = calculatePosition();
  const feeSummary = computeFeeSummary(feeRecord, feeStandard);
  const resultsLocked = feeRecord?.results_locked !== false;

  const formattedReportRows = filteredResults.map((r) => {
    const total = getRowScoreTotal(r);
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

  async function handleDownloadPdf() {
    if (!studentData || resultsLocked || formattedReportRows.length === 0) return;
    setDownloadingPdf(true);
    try {
      await downloadSingleReportCardPDF({
        schoolName: settings?.school_name || 'Bright Future College',
        schoolAddress: settings?.school_address,
        schoolMotto: settings?.school_motto,
        schoolLogoUrl: settings?.school_logo_url,
        principalSignatureUrl: settings?.principal_signature_url,
        term: selectedTerm,
        session: selectedSession,
        endOfTerm: settings?.end_of_term,
        nextTermBegins: settings?.next_term_begins,
        studentName: `${studentData.first_name} ${studentData.last_name}`,
        admissionNumber: studentData.admission_number,
        className: studentData.class?.class_name || 'N/A',
        positionRank: pos.rank,
        positionTotal: pos.total,
        attendancePresent: psychomotor?.total_days > 0 ? psychomotor.days_present : attendanceStats.present,
        attendanceTotal: psychomotor?.total_days > 0 ? psychomotor.total_days : attendanceStats.total,
        totalMarks: calculateTotal(),
        averageScore: calculateAverage(),
        activeReport: 'terminal',
        results: formattedReportRows,
        psychomotor,
      });
    } finally {
      setDownloadingPdf(false);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <Toaster position="top-right" />

      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">
            Parent Portal · {profile?.name}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor attendance, fee balances, payment receipts, assignments, and report cards.
          </p>
        </div>

        {linkedChildren.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {linkedChildren.map((link) => {
              const active = link.student_id === selectedStudentId;
              return (
                <button
                  key={link.id}
                  onClick={() => setSelectedStudentId(link.student_id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1B4FD8] text-white border-[#1B4FD8]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {link.student ? `${link.student.first_name} ${link.student.last_name}` : `Child #${link.student_id}`}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {linkedChildren.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-[#1B4FD8] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#1E293B]">No Students Linked Yet</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            Your parent account is active, but no student record has been linked yet. Please contact the school administrator with your child&apos;s Admission Number to link them to your portal.
          </p>
        </div>
      ) : studentData && (
        <>
          {/* Child KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
              <div className="w-10 h-10 bg-blue-50 text-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0">
                <School className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Current Class</p>
                <p className="text-lg font-bold text-[#1E293B] truncate">
                  {studentData.class?.class_name || 'Not Assigned'}
                </p>
                <p className="text-xs font-mono text-slate-400 tabular-nums">{studentData.admission_number}</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
              <div className="w-10 h-10 bg-emerald-50 text-[#16A34A] rounded-lg flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Attendance ({getTermLabel(selectedTerm)})</p>
                <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
                  {attendanceStats.present} / {attendanceStats.total} Days
                </p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
              <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-500">Outstanding Fee Balance</p>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
                    ₦{feeSummary.balance.toLocaleString()}
                  </p>
                  <span
                    className={`text-xs font-semibold ${
                      feeSummary.isPaid
                        ? 'text-[#16A34A]'
                        : feeSummary.status === 'Partial'
                        ? 'text-amber-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {feeSummary.status}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
              <div className="w-10 h-10 bg-slate-100 text-slate-700 rounded-lg flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Term Average</p>
                <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
                  {resultsLocked ? 'Locked' : `${calculateAverage()}%`}
                </p>
                <p className="text-xs text-slate-400">
                  {resultsLocked ? 'Fee clearance required' : `Position: ${pos.rank} of ${pos.total}`}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              {/* Academic Results Card */}
              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#1E293B]">Academic Results</h2>
                    <p className="text-xs text-slate-500">
                      {studentData.first_name} {studentData.last_name} · {getTermLabel(selectedTerm)} · {selectedSession}
                    </p>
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
                        className="bg-transparent text-xs font-semibold text-slate-700 px-2.5 py-2 outline-none border-r border-slate-200"
                      >
                        {sessions.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <select
                        value={selectedTerm}
                        onChange={(e) => setSelectedTerm(e.target.value)}
                        className="bg-transparent text-xs font-semibold text-slate-700 px-2.5 py-2 outline-none"
                      >
                        {['1st', '2nd', '3rd'].map((t) => (
                          <option key={t} value={t}>
                            {getTermLabel(t)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      onClick={handleDownloadPdf}
                      disabled={filteredResults.length === 0 || resultsLocked || downloadingPdf}
                      className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-[#1E293B] hover:bg-slate-50 rounded-lg disabled:opacity-50 font-semibold text-xs whitespace-nowrap shrink-0"
                    >
                      <FileDown className="w-4 h-4" />
                      {downloadingPdf ? 'Downloading...' : 'Download PDF'}
                    </button>

                    <button
                      onClick={() => setIsPrintModalOpen(true)}
                      disabled={filteredResults.length === 0 || resultsLocked}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg disabled:opacity-50 font-semibold text-xs whitespace-nowrap shrink-0"
                    >
                      <Printer className="w-4 h-4" />
                      Print Report
                    </button>
                  </div>
                </div>

                {childLoading ? (
                  <div className="h-44 flex items-center justify-center text-sm text-slate-400">Loading child academic records...</div>
                ) : resultsLocked ? (
                  <div className="py-10 px-4 text-center space-y-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/60">
                    <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center mx-auto border border-rose-200">
                      <Lock className="w-6 h-6" />
                    </div>
                    <div className="max-w-md mx-auto">
                      <h3 className="text-base font-bold text-[#1E293B]">Results Restricted</h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        Term report access is locked until school fee clearance for {getTermLabel(selectedTerm)} · {selectedSession}.
                      </p>
                    </div>
                    <div className="max-w-sm mx-auto bg-white border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Net Fee Payable</span>
                        <span className="font-mono font-semibold text-[#1E293B]">₦{feeSummary.netPayable.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Amount Paid</span>
                        <span className="font-mono font-semibold text-[#16A34A]">₦{feeSummary.amountPaid.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-slate-100">
                        <span className="font-semibold text-rose-600">Outstanding Balance</span>
                        <span className="font-mono font-bold text-rose-600">₦{feeSummary.balance.toLocaleString()}</span>
                      </div>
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
                          <th className="py-3 px-2 text-center">Exam</th>
                          <th className="py-3 px-2 text-center">Total</th>
                          <th className="py-3 px-2 text-center">Pos</th>
                          <th className="py-3 px-3 text-left">Remark</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredResults.length > 0 ? (
                          filteredResults.map((result) => {
                            const total = getRowScoreTotal(result);
                            return (
                              <tr key={result.id} className="hover:bg-slate-50/70">
                                <td className="py-3 px-3 font-semibold text-[#1E293B]">{result.subject?.subject_name}</td>
                                <td className="py-3 px-2 text-center font-mono text-slate-600">{result.assgnt1_score || 0}</td>
                                <td className="py-3 px-2 text-center font-mono text-slate-600">{result.assgnt2_score || 0}</td>
                                <td className="py-3 px-2 text-center font-mono text-slate-600">{result.ca1_score}</td>
                                <td className="py-3 px-2 text-center font-mono text-slate-600">{result.ca2_score}</td>
                                <td className="py-3 px-2 text-center font-mono text-slate-600">{result.exam_score}</td>
                                <td className="py-3 px-2 text-center font-mono font-bold text-[#1B4FD8]">{total}</td>
                                <td className="py-3 px-2 text-center font-semibold text-slate-700">
                                  {calculateSubjectPosition(result.subject_id, total)}
                                </td>
                                <td className="py-3 px-3 text-left text-slate-600">{result.teacher_comment || getRemark(total)}</td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={9} className="py-10 text-center text-slate-400">
                              No results published for {getTermLabel(selectedTerm)}, {selectedSession}.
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
                      studentName={`${studentData.first_name} ${studentData.last_name}`}
                      admissionNumber={studentData.admission_number}
                      className={studentData.class?.class_name || 'N/A'}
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

              {/* Homework & CBT Activity */}
              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#1E293B]">Homework &amp; Objective Quizzes</h2>
                    <p className="text-xs text-slate-500">Recent class assignments and submission status.</p>
                  </div>
                  <ClipboardList className="w-4 h-4 text-slate-400" />
                </div>

                {assignments.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No published assignments for this class and term yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {assignments.slice(0, 8).map((a) => {
                      const sub = submissions.find((s) => s.assignment_id === a.id);
                      return (
                        <div key={a.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1E293B] truncate">{a.title}</p>
                            <p className="text-xs text-slate-500">
                              {a.subject?.subject_name} · {a.assignment_type === 'cbt' ? 'CBT Quiz' : 'Homework'}
                              {a.due_date ? ` · Due ${new Date(a.due_date).toLocaleDateString()}` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                            {sub ? (
                              <span className="font-semibold text-[#16A34A]">
                                {sub.status === 'Graded' && sub.score !== null && sub.score !== undefined
                                  ? `${sub.score}/${a.max_score}`
                                  : 'Submitted'}
                              </span>
                            ) : (
                              <span className="text-amber-600 font-semibold">Pending</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Sidebar: Fee Itemization, Receipts & Announcements */}
            <aside className="lg:col-span-4 space-y-6">
              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#1E293B]">Fee Breakdown &amp; Receipts</h2>
                  <Receipt className="w-4 h-4 text-slate-400" />
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs tabular-nums">
                  {feeSummary.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className="text-slate-600">{item.name}</span>
                      <span className="font-mono font-semibold text-[#1E293B]">₦{item.amount.toLocaleString()}</span>
                    </div>
                  ))}
                  {feeSummary.items.length > 0 && <div className="border-t border-slate-200 pt-1.5" />}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Gross Fee</span>
                    <span className="font-mono font-semibold text-[#1E293B]">₦{feeSummary.grossTotal.toLocaleString()}</span>
                  </div>
                  {feeSummary.waiverAmount > 0 && (
                    <div className="flex justify-between text-[#1B4FD8]">
                      <span>Waiver{feeSummary.waiverReason ? ` (${feeSummary.waiverReason})` : ''}</span>
                      <span className="font-mono font-semibold">-₦{feeSummary.waiverAmount.toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-[#1E293B]">
                    <span>Net Payable</span>
                    <span className="font-mono">₦{feeSummary.netPayable.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[#16A34A] font-semibold">
                    <span>Total Paid</span>
                    <span className="font-mono">₦{feeSummary.amountPaid.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold">
                    <span className={feeSummary.balance > 0 ? 'text-rose-600' : 'text-[#16A34A]'}>Balance</span>
                    <span className={`font-mono ${feeSummary.balance > 0 ? 'text-rose-600' : 'text-[#16A34A]'}`}>
                      ₦{feeSummary.balance.toLocaleString()}
                    </span>
                  </div>
                </div>

                {feeTransactions.length > 0 ? (
                  <div className="divide-y divide-slate-100 text-xs tabular-nums">
                    {feeTransactions.map((tx) => (
                      <div key={tx.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-mono font-semibold text-[#1E293B]">
                            {tx.receipt_number || `REC-${String(tx.id).padStart(5, '0')}`}
                          </p>
                          <p className="text-slate-500">
                            {new Date(tx.transaction_date).toLocaleDateString()} · {tx.payment_method}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-[#16A34A]">₦{Number(tx.amount).toLocaleString()}</span>
                          <button
                            onClick={() => setActiveReceiptTx(tx)}
                            className="px-2 py-1 text-[11px] font-semibold text-[#1B4FD8] bg-blue-50 hover:bg-blue-100 rounded border border-blue-200"
                          >
                            Receipt
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No payments recorded for {getTermLabel(selectedTerm)}.</p>
                )}
              </div>

              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#1E293B]">School Announcements</h2>
                  <Megaphone className="w-4 h-4 text-slate-400" />
                </div>
                {announcements.length === 0 ? (
                  <p className="text-xs text-slate-400">No announcements at this time.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {announcements.map((ann) => (
                      <div key={ann.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Notice</span>
                          <span className="font-mono tabular-nums">{new Date(ann.created_at).toLocaleDateString()}</span>
                        </div>
                        <p className="text-sm font-semibold text-[#1E293B]">{ann.title}</p>
                        <p className="text-xs text-slate-600 leading-relaxed">{ann.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </>
      )}

      {/* Report Card Print Modal */}
      {isPrintModalOpen && studentData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 no-print">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">Report Card Print Preview</h2>
                <p className="text-xs text-slate-500">
                  {getTermLabel(selectedTerm)} · {selectedSession}
                </p>
              </div>
              <button
                onClick={() => setIsPrintModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg"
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
                studentName={`${studentData.first_name} ${studentData.last_name}`}
                admissionNumber={studentData.admission_number}
                className={studentData.class?.class_name || 'N/A'}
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
            <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end gap-3 no-print">
              <button
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 text-sm text-slate-600 font-semibold hover:bg-slate-100 rounded-lg border border-slate-200"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="px-5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg font-semibold text-sm flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Print Report Card
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Fee Receipt Modal */}
      {activeReceiptTx && studentData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 no-print">
              <h2 className="text-base font-bold text-[#1E293B]">Official Payment Receipt</h2>
              <button onClick={() => setActiveReceiptTx(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div id="printable-receipt" className="p-6 space-y-4 text-xs tabular-nums">
              <div className="text-center border-b border-slate-200 pb-4">
                <h3 className="text-lg font-bold text-[#1E293B] uppercase">
                  {settings?.school_name || 'Bright Future College'}
                </h3>
                {settings?.school_address && <p className="text-slate-500 mt-0.5">{settings.school_address}</p>}
                <p className="font-semibold text-[#1B4FD8] mt-1">Official Fee Payment Receipt</p>
              </div>
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Receipt Number</span>
                  <span className="font-mono font-bold text-[#1E293B]">
                    {activeReceiptTx.receipt_number || `REC-${String(activeReceiptTx.id).padStart(5, '0')}`}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Payment Date</span>
                  <span className="font-mono font-semibold text-[#1E293B]">
                    {new Date(activeReceiptTx.transaction_date).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Student</span>
                  <span className="font-semibold text-[#1E293B]">
                    {studentData.first_name} {studentData.last_name}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Admission No.</span>
                  <span className="font-mono font-semibold text-[#1E293B]">{studentData.admission_number}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Session / Term</span>
                  <span className="font-semibold text-[#1E293B]">
                    {activeReceiptTx.session} · {activeReceiptTx.term} Term
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Method</span>
                  <span className="font-semibold text-[#1E293B]">{activeReceiptTx.payment_method}</span>
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                {feeSummary.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="text-slate-600">{it.name}</span>
                    <span className="font-mono">₦{it.amount.toLocaleString()}</span>
                  </div>
                ))}
                {feeSummary.items.length > 0 && <div className="border-t border-slate-200 pt-1.5" />}
                <div className="flex justify-between">
                  <span className="text-slate-500">Gross Fee Total</span>
                  <span className="font-mono">₦{feeSummary.grossTotal.toLocaleString()}</span>
                </div>
                {feeSummary.waiverAmount > 0 && (
                  <div className="flex justify-between text-[#1B4FD8]">
                    <span>Waiver{feeSummary.waiverReason ? ` (${feeSummary.waiverReason})` : ''}</span>
                    <span className="font-mono">-₦{feeSummary.waiverAmount.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-[#1E293B]">
                  <span>Net Payable</span>
                  <span className="font-mono">₦{feeSummary.netPayable.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold text-[#16A34A] text-sm pt-1 border-t border-slate-200">
                  <span>Amount Paid This Receipt</span>
                  <span className="font-mono">₦{Number(activeReceiptTx.amount).toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span className="text-slate-600">Remaining Balance</span>
                  <span className={`font-mono ${feeSummary.balance > 0 ? 'text-rose-600' : 'text-[#16A34A]'}`}>
                    ₦{feeSummary.balance.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 no-print">
              <button
                onClick={() => setActiveReceiptTx(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 bg-white rounded-lg"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-semibold bg-[#1B4FD8] text-white rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
