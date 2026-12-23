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
  Megaphone,
  FileDown,
  Receipt
} from 'lucide-react';
import AIHomeworkHelper from '../../components/AIHomeworkHelper';
import { Announcement, FeeStandard } from '../../types';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import { ReportCardDocument } from '../../components/ReportCardDocument';
import {
  getAcademicSessions,
  formatOrdinal,
  computeCompetitionRanks,
  computeFeeSummary,
  getRowScoreTotal
} from '../../lib/utils';
import { downloadSingleReportCardPDF } from '../../lib/reportCardPdf';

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
  const [rpcRanking, setRpcRanking] = useState<{
    overall_position: number | null;
    total_students: number;
    subject_positions: Record<string, number>;
  } | null>(null);
  const [feeRecord, setFeeRecord] = useState<any>(null);
  const [feeStandard, setFeeStandard] = useState<FeeStandard | null>(null);
  const [feeTransactions, setFeeTransactions] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const filteredResults = useMemo(
    () => results.filter(r => r.term === selectedTerm && r.session === selectedSession),
    [results, selectedTerm, selectedSession]
  );

  const getScoreTotal = (r: any) => getRowScoreTotal(r);

  const calculateTotal = () => filteredResults.reduce((acc, curr) => acc + getScoreTotal(curr), 0);
  const calculateAverage = () => {
    if (filteredResults.length === 0) return '0.0';
    return (calculateTotal() / filteredResults.length).toFixed(1);
  };

  const calculatePosition = () => {
    const totalStudents = rpcRanking?.total_students || classStudents.length;
    if (!studentData || filteredResults.length === 0) {
      return { rank: '-', total: totalStudents };
    }

    if (rpcRanking?.overall_position) {
      return { rank: formatOrdinal(rpcRanking.overall_position), total: totalStudents };
    }

    if (classResults.length === 0) return { rank: '-', total: totalStudents };

    const averages = classStudents
      .map(s => {
        const studentResults = classResults.filter(r => r.student_id === s.id && getScoreTotal(r) > 0);
        if (studentResults.length === 0) return null;
        const total = studentResults.reduce((acc, r) => acc + getScoreTotal(r), 0);
        return { id: s.id, score: total / studentResults.length };
      })
      .filter((item): item is { id: number; score: number } => item !== null);

    const rankMap = computeCompetitionRanks(averages);
    const rank = rankMap.get(studentData.id);
    if (!rank) return { rank: '-', total: totalStudents };

    return { rank: formatOrdinal(rank), total: totalStudents };
  };

  const calculateSubjectPosition = (subjectId: number, score: number) => {
    if (score <= 0) return '-';

    const rpcPos = rpcRanking?.subject_positions?.[String(subjectId)];
    if (rpcPos) return formatOrdinal(rpcPos);

    if (classResults.length === 0) return '-';

    const subjectEntries = classResults
      .filter(r => r.subject_id === subjectId && getScoreTotal(r) > 0)
      .map(r => ({ id: r.student_id as number, score: getScoreTotal(r) }));

    if (subjectEntries.length === 0) return '-';

    const rankMap = computeCompetitionRanks(subjectEntries);
    if (studentData?.id && rankMap.has(studentData.id)) {
      return formatOrdinal(rankMap.get(studentData.id)!);
    }

    const higherCount = subjectEntries.filter(e => e.score > score).length;
    return formatOrdinal(higherCount + 1);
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
    () => getAcademicSessions(settings?.current_session),
    [settings?.current_session]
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
      const rawIdentifier =
        profile?.username?.trim() ||
        (profile?.email?.toLowerCase().endsWith('@school.com')
          ? profile.email.replace(/@school\.com$/i, '').trim()
          : '');

      if (!profile || !rawIdentifier) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const escapedUsername = rawIdentifier.replace(/[\\%_]/g, '\\$&');
        const [settingsRes, studentRes] = await Promise.all([
          supabase.from('settings').select('*').single(),
          supabase
            .from('students')
            .select('*, class:classes!class_id(*)')
            .ilike('admission_number', escapedUsername)
            .maybeSingle(),
        ]);

        let termToUse = selectedTerm || settingsRes.data?.current_term || '1st';
        let sessionToUse = selectedSession || settingsRes.data?.current_session || '2025/2026';

        if (settingsRes.data) {
          setSettings(settingsRes.data);
          if (!selectedTerm) {
            termToUse = settingsRes.data.current_term || '1st';
            setSelectedTerm(termToUse);
          }
          if (!selectedSession) {
            sessionToUse = settingsRes.data.current_session || '2025/2026';
            setSelectedSession(sessionToUse);
          }
        }

        let student = studentRes.data;

        if (!student && studentRes.error) {
          console.warn('Embedded student class lookup failed, retrying separately:', studentRes.error.message);
          const { data: plainStudent } = await supabase
            .from('students')
            .select('*')
            .ilike('admission_number', escapedUsername)
            .maybeSingle();

          if (plainStudent) {
            let classRow = null;
            if (plainStudent.class_id) {
              const { data: clsData } = await supabase
                .from('classes')
                .select('*')
                .eq('id', plainStudent.class_id)
                .maybeSingle();
              classRow = clsData;
            }
            student = { ...plainStudent, class: classRow };
          }
        }

        if (student) {
          setStudentData(student);

          const [
            resultsRes,
            psychoRes,
            classResultsRes,
            classStudentsRes,
            rankRpcRes,
            attendanceRes,
            feeRes,
            standardRes,
            annRes
          ] = await Promise.all([
            supabase.from('results').select('*, subject:subjects(*)').eq('student_id', student.id).order('created_at', { ascending: false }),
            supabase.from('psychomotor_skills').select('*').eq('student_id', student.id).eq('term', termToUse).eq('session', sessionToUse).maybeSingle(),
            student.class_id
              ? supabase.from('results').select('*').eq('class_id', student.class_id).eq('term', termToUse).eq('session', sessionToUse)
              : Promise.resolve({ data: [] }),
            student.class_id
              ? supabase.from('students').select('id').eq('class_id', student.class_id)
              : Promise.resolve({ data: [] }),
            student.class_id
              ? supabase.rpc('get_student_class_rankings', {
                  p_student_id: student.id,
                  p_class_id: student.class_id,
                  p_term: termToUse,
                  p_session: sessionToUse,
                })
              : Promise.resolve({ data: null, error: null }),
            supabase.from('attendance').select('status').eq('student_id', student.id).eq('term', termToUse).eq('session', sessionToUse),
            supabase.from('fee_records').select('*').eq('student_id', student.id).eq('term', termToUse).eq('session', sessionToUse).maybeSingle(),
            student.class_id
              ? supabase.from('fee_standards').select('*').eq('class_id', student.class_id).eq('term', termToUse).eq('session', sessionToUse).maybeSingle()
              : Promise.resolve({ data: null }),
            supabase.from('announcements').select('*').or('target_role.eq.all,target_role.eq.student').limit(10)
          ]);

          const nonZeroResults = (resultsRes.data || []).filter((r: any) => getScoreTotal(r) > 0);
          setResults(nonZeroResults);
          setPsychomotor(psychoRes.data);
          setClassResults(classResultsRes.data || []);
          setClassStudents(classStudentsRes.data || []);
          setRpcRanking(!rankRpcRes.error && rankRpcRes.data ? rankRpcRes.data : null);

          if (attendanceRes.data) {
            setAttendanceStats({
              present: attendanceRes.data.filter(a => a.status === 'Present').length,
              total: attendanceRes.data.length
            });
          }

          setFeeRecord(feeRes.data);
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

  const feeSummary = computeFeeSummary(feeRecord, feeStandard);
  const requiredTotal = feeSummary.netPayable;
  const paidAmount = feeSummary.amountPaid;
  const feeBalance = feeSummary.balance;
  const resultsLocked = feeRecord?.results_locked !== false;
  const activeTermLabel = getTermLabel(selectedTerm || settings?.current_term || '1st');
  const activeSessionLabel = selectedSession || settings?.current_session || '';

  const handleDownloadPdf = async () => {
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
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">
            Welcome, {studentData ? `${studentData.first_name} ${studentData.last_name}` : profile?.name}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {activeTermLabel}
            {activeSessionLabel ? ` · ${activeSessionLabel} Session` : ''} · Track your attendance, fees, and academic progress.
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
            <p className="text-xs font-medium text-slate-500">Outstanding Balance</p>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">
                ₦{feeBalance.toLocaleString()}
              </p>
              <span className={`text-xs font-semibold ${
                feeSummary.isPaid ? 'text-[#22C55E]' :
                feeSummary.status === 'Partial' ? 'text-amber-600' : 'text-rose-600'
              }`}>
                {feeSummary.status}
              </span>
            </div>
            {(requiredTotal > 0 || feeSummary.waiverAmount > 0) && (
              <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                Paid ₦{paidAmount.toLocaleString()} of ₦{requiredTotal.toLocaleString()}
                {feeSummary.waiverAmount > 0 ? ` (Waived ₦${feeSummary.waiverAmount.toLocaleString()})` : ''}
              </p>
            )}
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
                  onClick={handleDownloadPdf}
                  disabled={filteredResults.length === 0 || resultsLocked || downloadingPdf}
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-[#1E293B] hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-xs whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-4 h-4" />
                  <span>{downloadingPdf ? 'Downloading...' : 'Download PDF'}</span>
                </button>

                <button
                  onClick={() => setIsPrintModalOpen(true)}
                  disabled={filteredResults.length === 0 || resultsLocked}
                  className="flex items-center gap-2 px-3.5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-xs whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Report</span>
                </button>
              </div>
            </div>

            {resultsLocked ? (
              <div className="py-10 px-4 text-center space-y-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/60">
                <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center mx-auto border border-rose-200">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="max-w-md mx-auto">
                  <h3 className="text-base font-bold text-[#1E293B]">Results Restricted</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Access to your academic results for {activeTermLabel} · {activeSessionLabel} is restricted pending school fee clearance. Visit the bursar's office to unlock.
                  </p>
                </div>
                <div className="max-w-sm mx-auto bg-white border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Total Required</span>
                    <span className="font-semibold font-mono text-[#1E293B]">₦{requiredTotal.toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Amount Paid</span>
                    <span className="font-semibold font-mono text-[#22C55E]">₦{paidAmount.toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                    <span className="font-semibold text-rose-600">Outstanding Balance</span>
                    <span className="font-bold font-mono text-rose-600">₦{feeBalance.toLocaleString()}</span>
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
              <div className={`overflow-x-auto ${isPrintModalOpen ? 'no-print' : ''}`}>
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

            {resultsLocked ? (
              <div className="py-8 text-center space-y-2 border border-dashed border-slate-200 rounded-lg bg-slate-50/50 px-4">
                <Lock className="w-5 h-5 text-rose-500 mx-auto" />
                <p className="text-xs font-semibold text-[#1E293B]">Scores Locked</p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Clear your outstanding balance of{' '}
                  <span className="font-mono font-semibold text-rose-600 tabular-nums">
                    ₦{feeBalance.toLocaleString()}
                  </span>{' '}
                  to view subject scores.
                </p>
              </div>
            ) : (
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
            )}
          </div>

          {/* Itemized Fee & Receipt Summary */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1E293B]">Fee Breakdown & Receipts</h2>
              <Receipt className="w-4 h-4 text-slate-400" />
            </div>

            {feeSummary.items.length > 0 && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs tabular-nums">
                {feeSummary.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="text-slate-600">{it.name}</span>
                    <span className="font-mono font-semibold text-[#1E293B]">₦{it.amount.toLocaleString()}</span>
                  </div>
                ))}
                {feeSummary.waiverAmount > 0 && (
                  <div className="flex justify-between text-[#1B4FD8] pt-1 border-t border-slate-200">
                    <span>Waiver{feeSummary.waiverReason ? ` (${feeSummary.waiverReason})` : ''}</span>
                    <span className="font-mono font-semibold">-₦{feeSummary.waiverAmount.toLocaleString()}</span>
                  </div>
                )}
              </div>
            )}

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
                    <span className="font-mono font-bold text-[#16A34A]">₦{Number(tx.amount).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No payments recorded for {activeTermLabel}.</p>
            )}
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
