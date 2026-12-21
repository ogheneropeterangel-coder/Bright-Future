import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { Student, Class, Subject, Settings } from '../../types';
import {
  Search,
  Printer,
  Download,
  GraduationCap,
  Trophy,
  BookOpen,
  Calendar,
  TrendingUp,
  ChevronRight
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import { ReportCardDocument } from '../../components/ReportCardDocument';

export default function Results() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;

  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [results, setResults] = useState<any[]>([]);
  const [psychomotor, setPsychomotor] = useState<any>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [classSubjects, setClassSubjects] = useState<Subject[]>([]);
  const [nextTermBegins, setNextTermBegins] = useState('');
  const [classResults, setClassResults] = useState<any[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<{ present: number; total: number }>({ present: 0, total: 0 });
  const [cumulativeResults, setCumulativeResults] = useState<any[]>([]);
  const [activeReport, setActiveReport] = useState<'terminal' | 'annual'>('terminal');
  const [loading, setLoading] = useState(true);
  const [fetchingResults, setFetchingResults] = useState(false);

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
      let classesQuery = supabase.from('classes').select('*').order('class_name');

      if (!canManage && profile?.id) {
        const { data: teacherClassesPivot } = await supabase
          .from('teacher_classes')
          .select('class_id')
          .eq('teacher_id', profile.id);

        const { data: teacherClassesDirect } = await supabase
          .from('classes')
          .select('id')
          .eq('teacher_id', profile.id);

        const { data: studentClasses } = await supabase
          .from('students')
          .select('class_id, classes!class_id(id, class_name)')
          .eq('teacher_id', profile.id);

        const { data: teacherSubjects } = await supabase
          .from('teacher_subjects')
          .select('subject_id')
          .eq('teacher_id', profile.id);

        const teacherSubjectIds = teacherSubjects?.map(ts => ts.subject_id) || [];

        let subjectClasses: any[] = [];
        if (teacherSubjectIds.length > 0) {
          const { data: scData } = await supabase
            .from('class_subjects')
            .select('class_id, classes!class_id(id, class_name)')
            .in('subject_id', teacherSubjectIds);
          subjectClasses = scData?.map(cs => cs.class_id).filter(Boolean) || [];
        }

        const pivotIds = teacherClassesPivot?.map(c => c.class_id) || [];
        const directIds = teacherClassesDirect?.map(c => c.id) || [];
        const studentClassIds = studentClasses?.filter(s => s.class_id).map(s => s.class_id) || [];

        const classIds = Array.from(new Set([...pivotIds, ...directIds, ...studentClassIds, ...subjectClasses]));

        if (classIds.length > 0) {
          classesQuery = classesQuery.in('id', classIds);
        } else {
          setClasses([]);
          setLoading(false);
          return;
        }
      }

      const [classesRes, settingsRes] = await Promise.all([
        classesQuery,
        supabase.from('settings').select('*').single()
      ]);
      setClasses(classesRes.data || []);
      setSettings(settingsRes.data);
      setNextTermBegins(settingsRes.data?.next_term_begins || '');
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchStudents(classId: string) {
    setSelectedClass(classId);
    setSelectedStudent(null);
    setStudentSearch('');
    setResults([]);
    setCumulativeResults([]);
    setPsychomotor(null);

    if (!classId) return;

    try {
      const { data: studentsData, error: studentsError } = await supabase
        .from('students')
        .select('*')
        .eq('class_id', classId)
        .order('last_name');
      if (studentsError) throw studentsError;
      setStudents(studentsData || []);

      let subjectsForClass: Subject[] = [];
      const { data: classSubjectsData, error: classSubjectsError } = await supabase
        .from('class_subjects')
        .select('subject_id, subjects(*)')
        .eq('class_id', classId);

      if (classSubjectsError) throw classSubjectsError;

      subjectsForClass = (classSubjectsData || []).map(d => {
        const sub = Array.isArray(d.subjects) ? d.subjects[0] : d.subjects;
        return sub as unknown as Subject;
      }).filter(Boolean) || [];

      if (subjectsForClass.length === 0) {
        const { data: allSubjectsData } = await supabase.from('subjects').select('*').order('subject_name');
        subjectsForClass = allSubjectsData || [];
      }

      setClassSubjects(subjectsForClass);

      const { data: resultsData, error: resultsError } = await supabase
        .from('results')
        .select('*')
        .eq('class_id', classId)
        .eq('term', settings?.current_term)
        .eq('session', settings?.current_session);

      if (resultsError) throw resultsError;
      setClassResults(resultsData || []);
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  async function fetchStudentResults(student: Student) {
    setSelectedStudent(student);
    setFetchingResults(true);
    try {
      const isThirdTerm = settings?.current_term?.toLowerCase().includes('3rd');

      const [resultsRes, psychoRes, attendanceRes, allTermsRes] = await Promise.all([
        supabase
          .from('results')
          .select('*, subjects(subject_name)')
          .eq('student_id', student.id)
          .eq('term', settings?.current_term)
          .eq('session', settings?.current_session),
        supabase
          .from('psychomotor_skills')
          .select('*')
          .eq('student_id', student.id)
          .eq('term', settings?.current_term)
          .eq('session', settings?.current_session)
          .maybeSingle(),
        supabase
          .from('attendance')
          .select('status')
          .eq('student_id', student.id)
          .eq('term', settings?.current_term || '1st')
          .eq('session', settings?.current_session || '2025/2026'),
        isThirdTerm
          ? supabase
              .from('results')
              .select('*, subjects(subject_name)')
              .eq('student_id', student.id)
              .eq('session', settings?.current_session)
          : Promise.resolve({ data: [] })
      ]);

      if (attendanceRes.data) {
        setAttendanceStats({
          present: attendanceRes.data.filter(a => a.status === 'Present').length,
          total: attendanceRes.data.length
        });
      }

      const getScoreTotal = (r: any) =>
        Number(r?.assgnt1_score || 0) +
        Number(r?.assgnt2_score || 0) +
        Number(r?.ca1_score || 0) +
        Number(r?.ca2_score || 0) +
        Number(r?.exam_score || 0);

      const mergedResults = classSubjects.map(subject => {
        const result = resultsRes.data?.find(r => r.subject_id === subject.id);
        const total_score = result ? getScoreTotal(result) : 0;
        return {
          subject_id: subject.id,
          subject_name: subject.subject_name,
          assgnt1_score: result?.assgnt1_score || 0,
          assgnt2_score: result?.assgnt2_score || 0,
          ca1_score: result?.ca1_score || 0,
          ca2_score: result?.ca2_score || 0,
          exam_score: result?.exam_score || 0,
          total_score,
          teacher_comment: result?.teacher_comment || '',
          teacher_sign: result?.teacher_sign || '',
          has_result: !!result && total_score > 0
        };
      }).filter(r => r.has_result);

      if (isThirdTerm && allTermsRes.data) {
        const cumulative = classSubjects.map(subject => {
          const firstTerm = allTermsRes.data?.find(r => r.subject_id === subject.id && r.term.toLowerCase().includes('1st'));
          const secondTerm = allTermsRes.data?.find(r => r.subject_id === subject.id && r.term.toLowerCase().includes('2nd'));
          const thirdTerm = allTermsRes.data?.find(r => r.subject_id === subject.id && r.term.toLowerCase().includes('3rd'));

          const firstTermScore = firstTerm ? getScoreTotal(firstTerm) : 0;
          const secondTermScore = secondTerm ? getScoreTotal(secondTerm) : 0;
          const thirdTermScore = thirdTerm ? getScoreTotal(thirdTerm) : 0;
          const cumulativeTotal = (firstTermScore + secondTermScore + thirdTermScore) / 3;

          return {
            subject_id: subject.id,
            subject_name: subject.subject_name,
            first_term: {
              ca: firstTerm ? (Number(firstTerm.assgnt1_score || 0) + Number(firstTerm.assgnt2_score || 0) + Number(firstTerm.ca1_score || 0) + Number(firstTerm.ca2_score || 0)) : 0,
              exam: firstTerm?.exam_score || 0,
              total: firstTermScore
            },
            second_term: {
              ca: secondTerm ? (Number(secondTerm.assgnt1_score || 0) + Number(secondTerm.assgnt2_score || 0) + Number(secondTerm.ca1_score || 0) + Number(secondTerm.ca2_score || 0)) : 0,
              exam: secondTerm?.exam_score || 0,
              total: secondTermScore
            },
            third_term: {
              ca: thirdTerm ? (Number(thirdTerm.assgnt1_score || 0) + Number(thirdTerm.assgnt2_score || 0) + Number(thirdTerm.ca1_score || 0) + Number(thirdTerm.ca2_score || 0)) : 0,
              exam: thirdTerm?.exam_score || 0,
              total: thirdTermScore
            },
            cumulative: cumulativeTotal,
            has_result: firstTermScore > 0 || secondTermScore > 0 || thirdTermScore > 0
          };
        }).filter(r => r.has_result);
        setCumulativeResults(cumulative);
      } else {
        setCumulativeResults([]);
      }

      setResults(mergedResults);
      setPsychomotor(psychoRes.data);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setFetchingResults(false);
    }
  }

  const calculateTotal = () => results.reduce((acc, curr) => acc + (curr.total_score || 0), 0);
  const calculateAverage = () => {
    const subjectsWithResults = results.filter(r => r.has_result);
    if (subjectsWithResults.length === 0) return '0.0';
    return (calculateTotal() / subjectsWithResults.length).toFixed(1);
  };

  const calculateAnnualAverage = () => {
    if (cumulativeResults.length === 0) return '0.0';
    const total = cumulativeResults.reduce((acc, curr) => acc + curr.cumulative, 0);
    return (total / cumulativeResults.length).toFixed(1);
  };

  const calculatePosition = () => {
    if (!selectedStudent || classResults.length === 0) return { rank: '-', total: students.length };

    const rowTotal = (r: any) =>
      Number(r.assgnt1_score || 0) + Number(r.assgnt2_score || 0) + Number(r.ca1_score || 0) + Number(r.ca2_score || 0) + Number(r.exam_score || 0);

    const averages = students.map(s => {
      const studentResults = classResults.filter(r => r.student_id === s.id && rowTotal(r) > 0);
      if (studentResults.length === 0) return { id: s.id, avg: 0 };
      const total = studentResults.reduce((acc, r) => acc + rowTotal(r), 0);
      return { id: s.id, avg: total / studentResults.length };
    });

    const sorted = [...averages].sort((a, b) => b.avg - a.avg);
    const rank = sorted.findIndex(s => s.id === selectedStudent.id) + 1;

    if (rank === 0) return { rank: '-', total: students.length };

    const j = rank % 10, k = rank % 100;
    let rankStr = rank.toString();
    if (j === 1 && k !== 11) rankStr = rank + 'st';
    else if (j === 2 && k !== 12) rankStr = rank + 'nd';
    else if (j === 3 && k !== 13) rankStr = rank + 'rd';
    else rankStr = rank + 'th';

    return { rank: rankStr, total: students.length };
  };

  const calculateSubjectPosition = (subjectId: number, score: number) => {
    if (classResults.length === 0) return '-';

    const rowTotal = (r: any) =>
      Number(r.assgnt1_score || 0) + Number(r.assgnt2_score || 0) + Number(r.ca1_score || 0) + Number(r.ca2_score || 0) + Number(r.exam_score || 0);

    const subjectScores = classResults
      .filter(r => r.subject_id === subjectId && rowTotal(r) > 0)
      .map(r => rowTotal(r));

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

  const getSubjectAbbreviation = (name: string) => {
    const common: { [key: string]: string } = {
      'Mathematics': 'MATH',
      'English Language': 'ENG',
      'Basic Science': 'B.SCI',
      'Basic Technology': 'B.TECH',
      'Social Studies': 'SOC',
      'Civic Education': 'CIVIC',
      'Christian Religious Studies': 'CRS',
      'Islamic Religious Studies': 'IRS',
      'Physical and Health Education': 'PHE',
      'Agricultural Science': 'AGRI',
      'Home Economics': 'H.ECON',
      'Fine Arts': 'ARTS',
      'Cultural and Creative Arts': 'CCA',
      'Computer Studies': 'COMP',
      'Data Processing': 'DATA',
      'Biology': 'BIO',
      'Physics': 'PHY',
      'Chemistry': 'CHM',
      'Economics': 'ECON',
      'Government': 'GOVT',
      'Geography': 'GEO',
      'Literature in English': 'LIT',
      'Commerce': 'COMM',
      'Financial Accounting': 'ACC',
      'Visual Arts': 'VIS',
      'Music': 'MUS',
    };

    if (common[name]) return common[name];

    const firstWord = name.split(' ')[0];
    if (firstWord.length >= 3 && firstWord.length <= 5) return firstWord.toUpperCase();

    return name.substring(0, 4).toUpperCase();
  };

  const exportBroadSheet = () => {
    if (!selectedClass || students.length === 0) {
      toast.error('Please select a class with students first');
      return;
    }

    try {
      const className = classes.find(c => c.id === parseInt(selectedClass))?.class_name || 'Class';
      const term = settings?.current_term || 'Term';
      const session = settings?.current_session.replace('/', '-') || 'Session';

      const headers = ['S/N', 'Admission No', 'Full Name'];
      classSubjects.forEach(sub => {
        const abbr = getSubjectAbbreviation(sub.subject_name);
        headers.push(`${abbr} ASS1`, `${abbr} ASS2`, `${abbr} TEST1`, `${abbr} TEST2`, `${abbr} EXAM`, `${abbr} TOT`);
      });
      headers.push('TOTAL SCORE', 'AVERAGE', 'POSITION');

      const getRowTotal = (r: any) =>
        Number(r.assgnt1_score || 0) + Number(r.assgnt2_score || 0) + Number(r.ca1_score || 0) + Number(r.ca2_score || 0) + Number(r.exam_score || 0);

      const allStudentStats = students.map(s => {
        const studentResults = classResults.filter(r => r.student_id === s.id);
        const subjectsWithScores = studentResults.filter(r => getRowTotal(r) > 0);

        let total = 0;
        subjectsWithScores.forEach(r => {
          total += getRowTotal(r);
        });

        const average = subjectsWithScores.length > 0 ? (total / subjectsWithScores.length) : 0;

        return {
          id: s.id,
          total,
          average,
          eligible: subjectsWithScores.length > 0
        };
      });

      const sortedStats = [...allStudentStats].sort((a, b) => b.average - a.average);
      const csvRows = [headers.join(',')];

      students.forEach((student, index) => {
        const stats = allStudentStats.find(st => st.id === student.id);
        const rankIndex = sortedStats.findIndex(st => st.id === student.id);
        const rank = stats?.eligible ? rankIndex + 1 : '-';

        const row = [
          index + 1,
          `"${student.admission_number}"`,
          `"${student.first_name} ${student.last_name}"`
        ];

        classSubjects.forEach(sub => {
          const res = classResults.find(r => r.student_id === student.id && r.subject_id === sub.id);
          const ass1 = res?.assgnt1_score || 0;
          const ass2 = res?.assgnt2_score || 0;
          const ca1 = res?.ca1_score || 0;
          const ca2 = res?.ca2_score || 0;
          const exam = res?.exam_score || 0;
          const tot = Number(ass1) + Number(ass2) + Number(ca1) + Number(ca2) + Number(exam);

          row.push(ass1, ass2, ca1, ca2, exam, tot);
        });

        row.push(
          stats?.total || 0,
          stats?.average.toFixed(1) || 0,
          rank
        );

        csvRows.push(row.join(','));
      });

      const csvContent = csvRows.join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `BroadSheet_${className}_${term.replace(' ', '_')}_${session}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success('Broad sheet exported successfully');
    } catch (error: any) {
      console.error('Export error:', error);
      toast.error('Failed to export broad sheet');
    }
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

  const filteredStudents = students.filter((s) =>
    `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(studentSearch.toLowerCase())
  );

  if (loading) return <DashboardSkeleton />;

  const pos = calculatePosition();
  const formattedResults = results.map(r => ({
    ...r,
    subject_position: calculateSubjectPosition(r.subject_id, r.total_score),
  }));

  const selectedClassName = classes.find(c => c.id === parseInt(selectedClass))?.class_name || 'N/A';
  const attendancePresent = psychomotor?.total_days > 0 ? psychomotor.days_present : attendanceStats.present;
  const attendanceTotal = psychomotor?.total_days > 0 ? psychomotor.total_days : attendanceStats.total;
  const attendancePct = attendanceTotal > 0 ? Math.round((attendancePresent / attendanceTotal) * 100) : 0;

  return (
    <div className="space-y-6 pb-12">
      <Toaster position="top-right" />

      {/* Page Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Academic Results & Report Cards</h1>
          <p className="text-sm text-slate-500 mt-1">
            Review broadsheets, inspect termly performance, and print official student report cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedClass && (
            <button
              onClick={exportBroadSheet}
              className="px-4 py-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Export Broadsheet</span>
            </button>
          )}
          {selectedStudent && (
            <>
              {settings?.current_term?.toLowerCase().includes('3rd') && (
                <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <button
                    onClick={() => setActiveReport('terminal')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      activeReport === 'terminal' ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Terminal
                  </button>
                  <button
                    onClick={() => setActiveReport('annual')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      activeReport === 'annual' ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Annual
                  </button>
                </div>
              )}
              <button
                onClick={handlePrint}
                className="px-4 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print Report Card</span>
              </button>
            </>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Selection Sidebar */}
        <aside className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-5 space-y-5">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">1. Select Class</label>
            <select
              value={selectedClass}
              onChange={(e) => fetchStudents(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none text-sm font-medium text-[#1E293B]"
            >
              <option value="">Choose class...</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}
            </select>
          </div>

          {selectedClass ? (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">2. Select Student</label>
                <span className="text-xs text-slate-400 font-mono tabular-nums">{students.length}</span>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Filter by name or adm no..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] focus:bg-white outline-none"
                />
              </div>

              <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
                {filteredStudents.length > 0 ? filteredStudents.map(student => {
                  const isSelected = selectedStudent?.id === student.id;
                  return (
                    <button
                      key={student.id}
                      onClick={() => fetchStudentResults(student)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-[#1B4FD8] text-white'
                          : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate text-xs">
                          {student.first_name} {student.last_name}
                        </p>
                        <p className={`text-[11px] font-mono truncate ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                          {student.admission_number}
                        </p>
                      </div>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${isSelected ? 'text-white' : 'text-slate-300'}`} />
                    </button>
                  );
                }) : (
                  <p className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                    No matching students
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="py-10 px-4 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
              <GraduationCap className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-500">Select a class above to browse students.</p>
            </div>
          )}
        </aside>

        {/* Right Report Workspace */}
        <section className="lg:col-span-9 space-y-5">
          {fetchingResults ? (
            <div className="bg-white rounded-xl border border-slate-200 h-[560px] flex flex-col items-center justify-center space-y-3">
              <div className="w-9 h-9 border-2 border-slate-200 border-t-[#1B4FD8] rounded-full animate-spin" />
              <p className="text-sm font-medium text-slate-500">Loading student report card...</p>
            </div>
          ) : selectedStudent ? (
            <>
              {/* Quick Summary KPI Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
                  <div className="w-10 h-10 bg-blue-50 text-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Class Rank</p>
                    <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">{pos.rank}</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-50 text-[#22C55E] rounded-lg flex items-center justify-center shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Term Average</p>
                    <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">{calculateAverage()}%</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
                  <div className="w-10 h-10 bg-slate-100 text-slate-700 rounded-lg flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Subjects Graded</p>
                    <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">{results.length}</p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
                  <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Attendance</p>
                    <p className="text-lg font-bold text-[#1E293B] font-mono tabular-nums">{attendancePct}%</p>
                  </div>
                </div>
              </div>

              {/* Unified Modern Institutional Report Card */}
              <div ref={reportRef} className="overflow-x-auto">
                <ReportCardDocument
                  schoolName={settings?.school_name || 'Bright Future College'}
                  schoolAddress={settings?.school_address}
                  schoolMotto={settings?.school_motto}
                  schoolLogoUrl={settings?.school_logo_url}
                  principalSignatureUrl={settings?.principal_signature_url}
                  term={settings?.current_term}
                  session={settings?.current_session}
                  endOfTerm={settings?.end_of_term}
                  nextTermBegins={nextTermBegins}
                  studentName={`${selectedStudent.first_name} ${selectedStudent.last_name}`}
                  admissionNumber={selectedStudent.admission_number}
                  className={selectedClassName}
                  positionRank={pos.rank}
                  positionTotal={pos.total}
                  attendancePresent={attendancePresent}
                  attendanceTotal={attendanceTotal}
                  totalMarks={calculateTotal()}
                  averageScore={calculateAverage()}
                  annualAverage={calculateAnnualAverage()}
                  activeReport={activeReport}
                  results={formattedResults}
                  cumulativeResults={cumulativeResults}
                  psychomotor={psychomotor}
                  getRemark={getRemark}
                />
              </div>
            </>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 h-[560px] flex flex-col items-center justify-center text-center p-8">
              <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center mb-4">
                <BookOpen className="w-6 h-6 text-slate-400" />
              </div>
              <h2 className="text-base font-bold text-[#1E293B]">No Student Selected</h2>
              <p className="text-sm text-slate-500 max-w-sm mt-1">
                Choose a class and student from the directory panel to inspect and print their report card.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
