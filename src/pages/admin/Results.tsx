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
  ChevronRight,
  FileDown,
  Loader2
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import { ReportCardDocument } from '../../components/ReportCardDocument';
import {
  getAcademicSessions,
  formatOrdinal,
  computeCompetitionRanks,
  escapeCsvCell,
  getRowScoreTotal,
} from '../../lib/utils';
import {
  downloadSingleReportCardPDF,
  downloadBulkClassReportCardsPDF,
  ReportCardPdfInput,
} from '../../lib/reportCardPdf';

export default function Results() {
  const { profile } = useAuth();
  const location = useLocation();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;

  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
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
  const [downloadingSingle, setDownloadingSingle] = useState(false);
  const [downloadingBulk, setDownloadingBulk] = useState(false);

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
      const loadedClasses = classesRes.data || [];
      setClasses(loadedClasses);
      setSettings(settingsRes.data);
      const initTerm = settingsRes.data?.current_term || '1st';
      const initSession = settingsRes.data?.current_session || '2025/2026';
      setSelectedTerm(initTerm);
      setSelectedSession(initSession);
      setNextTermBegins(settingsRes.data?.next_term_begins || '');

      const navClassId = (location.state as any)?.classId;
      if (navClassId && loadedClasses.some(c => c.id.toString() === navClassId.toString())) {
        await fetchStudents(navClassId.toString(), initTerm, initSession);
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchStudents(classId: string, termOverride?: string, sessionOverride?: string) {
    const activeTerm = termOverride || selectedTerm || settings?.current_term || '1st';
    const activeSession = sessionOverride || selectedSession || settings?.current_session || '2025/2026';

    setSelectedClass(classId);
    setSelectedStudent(null);
    setStudentSearch('');
    setResults([]);
    setCumulativeResults([]);
    setPsychomotor(null);

    if (!classId) return;

    try {
      const [studentsRes, enrollRes, classSubjectsRes, resultsRes] = await Promise.all([
        supabase
          .from('students')
          .select('*')
          .eq('class_id', classId)
          .order('last_name'),
        supabase
          .from('student_enrollments')
          .select('student_id, students(*)')
          .eq('class_id', classId)
          .eq('session', activeSession),
        supabase
          .from('class_subjects')
          .select('subject_id, subjects(*)')
          .eq('class_id', classId),
        supabase
          .from('results')
          .select('*')
          .eq('class_id', classId)
          .eq('term', activeTerm)
          .eq('session', activeSession)
      ]);

      if (studentsRes.error) throw studentsRes.error;
      if (classSubjectsRes.error) throw classSubjectsRes.error;
      if (resultsRes.error) throw resultsRes.error;

      const resultsData = resultsRes.data || [];
      setClassResults(resultsData);

      const scoredStudentIds = new Set(resultsData.map(r => r.student_id));
      const mergedMap = new Map<number, Student>();

      (studentsRes.data || []).forEach((s: Student) => {
        if ((!s.status || s.status === 'Active') || scoredStudentIds.has(s.id)) {
          mergedMap.set(s.id, s);
        }
      });

      // Include historical students enrolled in this class during activeSession
      (enrollRes.data || []).forEach((row: any) => {
        const stu = Array.isArray(row.students) ? row.students[0] : row.students;
        if (stu && stu.id && !mergedMap.has(stu.id) && stu.status !== 'Withdrawn') {
          mergedMap.set(stu.id, stu);
        }
      });

      // Include any student who has scores in this class/term/session even after promotion
      const missingScoredIds = Array.from(scoredStudentIds).filter((id) => !mergedMap.has(id));
      if (missingScoredIds.length > 0) {
        const { data: extraStudents } = await supabase
          .from('students')
          .select('*')
          .in('id', missingScoredIds);
        (extraStudents || []).forEach((s: Student) => {
          if (s.status !== 'Withdrawn') mergedMap.set(s.id, s);
        });
      }

      const eligibleStudents = Array.from(mergedMap.values()).sort((a, b) =>
        `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`)
      );
      setStudents(eligibleStudents);

      let subjectsForClass: Subject[] = (classSubjectsRes.data || []).map(d => {
        const sub = Array.isArray(d.subjects) ? d.subjects[0] : d.subjects;
        return sub as unknown as Subject;
      }).filter(Boolean) || [];

      if (subjectsForClass.length === 0) {
        const { data: allSubjectsData } = await supabase.from('subjects').select('*').order('subject_name');
        subjectsForClass = allSubjectsData || [];
      }

      setClassSubjects(subjectsForClass);
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  async function fetchStudentResults(student: Student, termOverride?: string, sessionOverride?: string) {
    const activeTerm = termOverride || selectedTerm || settings?.current_term || '1st';
    const activeSession = sessionOverride || selectedSession || settings?.current_session || '2025/2026';

    setSelectedStudent(student);
    setFetchingResults(true);
    try {
      const isThirdTerm = activeTerm.toLowerCase().includes('3rd');

      const [resultsRes, psychoRes, attendanceRes, allTermsRes] = await Promise.all([
        supabase
          .from('results')
          .select('*, subjects(subject_name)')
          .eq('student_id', student.id)
          .eq('term', activeTerm)
          .eq('session', activeSession),
        supabase
          .from('psychomotor_skills')
          .select('*')
          .eq('student_id', student.id)
          .eq('term', activeTerm)
          .eq('session', activeSession)
          .maybeSingle(),
        supabase
          .from('attendance')
          .select('status')
          .eq('student_id', student.id)
          .eq('term', activeTerm)
          .eq('session', activeSession),
        isThirdTerm
          ? supabase
              .from('results')
              .select('*, subjects(subject_name)')
              .eq('student_id', student.id)
              .eq('session', activeSession)
          : Promise.resolve({ data: [] })
      ]);

      if (attendanceRes.data) {
        setAttendanceStats({
          present: attendanceRes.data.filter(a => a.status === 'Present').length,
          total: attendanceRes.data.length
        });
      }

      const getScoreTotal = (r: any) => getRowScoreTotal(r);

      // Merge assigned class subjects with any extra subjects that already have scores
      const subjectMap = new Map<number, { id: number; subject_name: string }>();
      classSubjects.forEach(s => {
        if (s?.id) subjectMap.set(s.id, { id: s.id, subject_name: s.subject_name });
      });
      (resultsRes.data || []).forEach((r: any) => {
        if (r.subject_id && !subjectMap.has(r.subject_id)) {
          const subName = Array.isArray(r.subjects) ? r.subjects[0]?.subject_name : r.subjects?.subject_name;
          subjectMap.set(r.subject_id, { id: r.subject_id, subject_name: subName || `Subject #${r.subject_id}` });
        }
      });
      (allTermsRes.data || []).forEach((r: any) => {
        if (r.subject_id && !subjectMap.has(r.subject_id)) {
          const subName = Array.isArray(r.subjects) ? r.subjects[0]?.subject_name : r.subjects?.subject_name;
          subjectMap.set(r.subject_id, { id: r.subject_id, subject_name: subName || `Subject #${r.subject_id}` });
        }
      });

      const mergedSubjectList = Array.from(subjectMap.values());

      const mergedResults = mergedSubjectList.map(subject => {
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
        const cumulative = mergedSubjectList.map(subject => {
          const firstTerm = allTermsRes.data?.find(r => r.subject_id === subject.id && r.term.toLowerCase().includes('1st'));
          const secondTerm = allTermsRes.data?.find(r => r.subject_id === subject.id && r.term.toLowerCase().includes('2nd'));
          const thirdTerm = allTermsRes.data?.find(r => r.subject_id === subject.id && r.term.toLowerCase().includes('3rd'));

          const firstTermScore = firstTerm ? getScoreTotal(firstTerm) : 0;
          const secondTermScore = secondTerm ? getScoreTotal(secondTerm) : 0;
          const thirdTermScore = thirdTerm ? getScoreTotal(thirdTerm) : 0;

          // Weighted annual score normalized across terms recorded (30% / 30% / 40%)
          let weightedSum = 0;
          let weightDenom = 0;
          if (firstTermScore > 0) { weightedSum += firstTermScore * 0.3; weightDenom += 0.3; }
          if (secondTermScore > 0) { weightedSum += secondTermScore * 0.3; weightDenom += 0.3; }
          if (thirdTermScore > 0) { weightedSum += thirdTermScore * 0.4; weightDenom += 0.4; }
          const cumulativeTotal = weightDenom > 0 ? weightedSum / weightDenom : 0;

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

    const averages = students
      .map(s => {
        const studentResults = classResults.filter(r => r.student_id === s.id && getRowScoreTotal(r) > 0);
        if (studentResults.length === 0) return null;
        const total = studentResults.reduce((acc, r) => acc + getRowScoreTotal(r), 0);
        return { id: s.id, score: total / studentResults.length };
      })
      .filter((item): item is { id: number; score: number } => item !== null);

    const rankMap = computeCompetitionRanks(averages);
    const rank = rankMap.get(selectedStudent.id);

    if (!rank) return { rank: '-', total: students.length };

    return { rank: formatOrdinal(rank), total: students.length };
  };

  const calculateSubjectPosition = (subjectId: number, score: number) => {
    if (classResults.length === 0 || score <= 0) return '-';

    const subjectEntries = classResults
      .filter(r => r.subject_id === subjectId && getRowScoreTotal(r) > 0)
      .map(r => ({ id: r.student_id as number, score: getRowScoreTotal(r) }));

    if (subjectEntries.length === 0) return '-';

    const rankMap = computeCompetitionRanks(subjectEntries);
    if (selectedStudent?.id && rankMap.has(selectedStudent.id)) {
      return formatOrdinal(rankMap.get(selectedStudent.id)!);
    }

    const higherCount = subjectEntries.filter(e => e.score > score).length;
    return formatOrdinal(higherCount + 1);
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
      const term = selectedTerm || settings?.current_term || 'Term';
      const session = (selectedSession || settings?.current_session || 'Session').replace('/', '-');

      const headers = ['S/N', 'Admission No', 'Full Name'];
      classSubjects.forEach(sub => {
        const abbr = getSubjectAbbreviation(sub.subject_name);
        headers.push(`${abbr} ASS1`, `${abbr} ASS2`, `${abbr} TEST1`, `${abbr} TEST2`, `${abbr} EXAM`, `${abbr} TOT`);
      });
      headers.push('TOTAL SCORE', 'AVERAGE', 'POSITION');

      const getRowTotal = (r: any) => getRowScoreTotal(r);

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

      const rankMap = computeCompetitionRanks(
        allStudentStats.filter(s => s.eligible).map(s => ({ id: s.id, score: s.average }))
      );
      const csvRows = [headers.map(h => `"${escapeCsvCell(h).replace(/"/g, '""')}"`).join(',')];

      students.forEach((student, index) => {
        const stats = allStudentStats.find(st => st.id === student.id);
        const numericRank = rankMap.get(student.id);
        const rank = stats?.eligible && numericRank ? formatOrdinal(numericRank) : '-';

        const row: (string | number)[] = [
          index + 1,
          `"${escapeCsvCell(student.admission_number).replace(/"/g, '""')}"`,
          `"${escapeCsvCell(`${student.first_name} ${student.last_name}`).replace(/"/g, '""')}"`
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
          stats?.average.toFixed(1) || '0.0',
          rank
        );

        csvRows.push(row.join(','));
      });

      const csvContent = csvRows.join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `BroadSheet_${className}_${term.replace(/\s+/g, '_')}_${session}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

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

  const handleDownloadSinglePDF = async () => {
    if (!selectedStudent) return;
    setDownloadingSingle(true);
    try {
      const posVal = calculatePosition();
      const clsName = classes.find(c => c.id === parseInt(selectedClass))?.class_name || 'N/A';
      const attPresent = psychomotor?.total_days > 0 ? psychomotor.days_present : attendanceStats.present;
      const attTotal = psychomotor?.total_days > 0 ? psychomotor.total_days : attendanceStats.total;
      const formatted = results.map(r => ({
        ...r,
        subject_position: calculateSubjectPosition(r.subject_id, r.total_score),
      }));

      await downloadSingleReportCardPDF({
        schoolName: settings?.school_name || 'Bright Future College',
        schoolAddress: settings?.school_address,
        schoolMotto: settings?.school_motto,
        schoolLogoUrl: settings?.school_logo_url,
        principalSignatureUrl: settings?.principal_signature_url,
        term: selectedTerm || settings?.current_term || '1st',
        session: selectedSession || settings?.current_session || '2025/2026',
        endOfTerm: settings?.end_of_term,
        nextTermBegins: nextTermBegins,
        studentName: `${selectedStudent.first_name} ${selectedStudent.last_name}`,
        admissionNumber: selectedStudent.admission_number,
        className: clsName,
        positionRank: posVal.rank,
        positionTotal: posVal.total,
        attendancePresent: attPresent,
        attendanceTotal: attTotal,
        totalMarks: calculateTotal(),
        averageScore: calculateAverage(),
        annualAverage: calculateAnnualAverage(),
        activeReport,
        results: formatted,
        cumulativeResults,
        psychomotor,
      });
      toast.success('Report card PDF downloaded');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate PDF');
    } finally {
      setDownloadingSingle(false);
    }
  };

  const handleBulkClassDownloadPDF = async () => {
    if (!selectedClass || students.length === 0) {
      toast.error('Please select a class with students first');
      return;
    }

    const activeTerm = selectedTerm || settings?.current_term || '1st';
    const activeSession = selectedSession || settings?.current_session || '2025/2026';
    const clsName = classes.find(c => c.id === parseInt(selectedClass))?.class_name || 'Class';
    const isAnnualMode = activeReport === 'annual' && activeTerm.toLowerCase().includes('3rd');
    const studentIds = students.map(s => s.id);

    setDownloadingBulk(true);
    try {
      // Single fast parallel batch fetch for entire class
      const [psychoRes, attRes, allSubjectsRes, sessionResultsRes] = await Promise.all([
        supabase
          .from('psychomotor_skills')
          .select('*')
          .in('student_id', studentIds)
          .eq('term', activeTerm)
          .eq('session', activeSession),
        supabase
          .from('attendance')
          .select('student_id, status')
          .eq('class_id', selectedClass)
          .eq('term', activeTerm)
          .eq('session', activeSession),
        supabase.from('subjects').select('*'),
        isAnnualMode
          ? supabase
              .from('results')
              .select('*, subjects(subject_name)')
              .in('student_id', studentIds)
              .eq('session', activeSession)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const psychoByStudent = new Map<number, any>();
      (psychoRes.data || []).forEach((p: any) => psychoByStudent.set(p.student_id, p));

      const attByStudent = new Map<number, { present: number; total: number }>();
      (attRes.data || []).forEach((a: any) => {
        const cur = attByStudent.get(a.student_id) || { present: 0, total: 0 };
        cur.total += 1;
        if (a.status === 'Present') cur.present += 1;
        attByStudent.set(a.student_id, cur);
      });

      const subjectNameMap = new Map<number, string>();
      classSubjects.forEach(s => subjectNameMap.set(s.id, s.subject_name));
      (allSubjectsRes.data || []).forEach((s: any) => {
        if (!subjectNameMap.has(s.id)) subjectNameMap.set(s.id, s.subject_name);
      });

      // Precompute class overall averages and per-subject rank maps once in memory
      const overallAverages = students
        .map(s => {
          const sRes = classResults.filter(r => r.student_id === s.id && getRowScoreTotal(r) > 0);
          if (sRes.length === 0) return null;
          const tot = sRes.reduce((acc, r) => acc + getRowScoreTotal(r), 0);
          return { id: s.id, score: tot / sRes.length };
        })
        .filter((x): x is { id: number; score: number } => x !== null);
      const overallRankMap = computeCompetitionRanks(overallAverages);

      const subjectRankMaps = new Map<number, Map<number, number>>();
      const resultsBySubject = new Map<number, { id: number; score: number }[]>();
      classResults.forEach(r => {
        const sc = getRowScoreTotal(r);
        if (sc > 0 && r.subject_id) {
          const arr = resultsBySubject.get(r.subject_id) || [];
          arr.push({ id: r.student_id, score: sc });
          resultsBySubject.set(r.subject_id, arr);
        }
      });
      resultsBySubject.forEach((entries, subId) => {
        subjectRankMaps.set(subId, computeCompetitionRanks(entries));
      });

      const inputs: ReportCardPdfInput[] = students.map((student) => {
        const studentTermRows = classResults.filter(r => r.student_id === student.id && getRowScoreTotal(r) > 0);
        const formattedRows = studentTermRows.map(r => {
          const tot = getRowScoreTotal(r);
          const sRank = subjectRankMaps.get(r.subject_id)?.get(student.id);
          return {
            subject_id: r.subject_id,
            subject_name: subjectNameMap.get(r.subject_id) || `Subject #${r.subject_id}`,
            assgnt1_score: r.assgnt1_score || 0,
            assgnt2_score: r.assgnt2_score || 0,
            ca1_score: r.ca1_score || 0,
            ca2_score: r.ca2_score || 0,
            exam_score: r.exam_score || 0,
            total_score: tot,
            subject_position: sRank ? formatOrdinal(sRank) : '-',
            teacher_comment: r.teacher_comment || '',
            teacher_sign: r.teacher_sign || '',
          };
        }).sort((a, b) => a.subject_name.localeCompare(b.subject_name));

        let cumulativeRows: any[] = [];
        let annualAvg = '0.0';
        if (isAnnualMode && sessionResultsRes.data) {
          const stuSessionRows = sessionResultsRes.data.filter((r: any) => r.student_id === student.id);
          const subIds = Array.from(new Set(stuSessionRows.map((r: any) => r.subject_id)));
          cumulativeRows = subIds.map(subId => {
            const f1 = stuSessionRows.find((r: any) => r.subject_id === subId && r.term?.toLowerCase().includes('1st'));
            const f2 = stuSessionRows.find((r: any) => r.subject_id === subId && r.term?.toLowerCase().includes('2nd'));
            const f3 = stuSessionRows.find((r: any) => r.subject_id === subId && r.term?.toLowerCase().includes('3rd'));
            const s1 = f1 ? getRowScoreTotal(f1) : 0;
            const s2 = f2 ? getRowScoreTotal(f2) : 0;
            const s3 = f3 ? getRowScoreTotal(f3) : 0;
            let wSum = 0; let wDen = 0;
            if (s1 > 0) { wSum += s1 * 0.3; wDen += 0.3; }
            if (s2 > 0) { wSum += s2 * 0.3; wDen += 0.3; }
            if (s3 > 0) { wSum += s3 * 0.4; wDen += 0.4; }
            return {
              subject_id: subId,
              subject_name: subjectNameMap.get(subId) || `Subject #${subId}`,
              first_term: { ca: f1 ? Number(f1.assgnt1_score || 0) + Number(f1.assgnt2_score || 0) + Number(f1.ca1_score || 0) + Number(f1.ca2_score || 0) : 0, exam: f1?.exam_score || 0, total: s1 },
              second_term: { ca: f2 ? Number(f2.assgnt1_score || 0) + Number(f2.assgnt2_score || 0) + Number(f2.ca1_score || 0) + Number(f2.ca2_score || 0) : 0, exam: f2?.exam_score || 0, total: s2 },
              third_term: { ca: f3 ? Number(f3.assgnt1_score || 0) + Number(f3.assgnt2_score || 0) + Number(f3.ca1_score || 0) + Number(f3.ca2_score || 0) : 0, exam: f3?.exam_score || 0, total: s3 },
              cumulative: wDen > 0 ? wSum / wDen : 0,
            };
          });
          if (cumulativeRows.length > 0) {
            annualAvg = (cumulativeRows.reduce((a, c) => a + c.cumulative, 0) / cumulativeRows.length).toFixed(1);
          }
        }

        const totalMarks = formattedRows.reduce((a, b) => a + b.total_score, 0);
        const avgScore = formattedRows.length > 0 ? (totalMarks / formattedRows.length).toFixed(1) : '0.0';
        const rankVal = overallRankMap.get(student.id);
        const psy = psychoByStudent.get(student.id) || null;
        const att = attByStudent.get(student.id) || { present: 0, total: 0 };

        return {
          schoolName: settings?.school_name || 'Bright Future College',
          schoolAddress: settings?.school_address,
          schoolMotto: settings?.school_motto,
          schoolLogoUrl: settings?.school_logo_url,
          principalSignatureUrl: settings?.principal_signature_url,
          term: activeTerm,
          session: activeSession,
          endOfTerm: settings?.end_of_term,
          nextTermBegins: nextTermBegins,
          studentName: `${student.first_name} ${student.last_name}`,
          admissionNumber: student.admission_number,
          className: clsName,
          positionRank: rankVal ? formatOrdinal(rankVal) : '-',
          positionTotal: students.length,
          attendancePresent: psy?.total_days > 0 ? psy.days_present : att.present,
          attendanceTotal: psy?.total_days > 0 ? psy.total_days : att.total,
          totalMarks,
          averageScore: avgScore,
          annualAverage: annualAvg,
          activeReport: isAnnualMode ? 'annual' : 'terminal',
          results: formattedRows,
          cumulativeResults: cumulativeRows,
          psychomotor: psy,
        };
      });

      const safeCls = clsName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeTerm = activeTerm.replace(/\s+/g, '_');
      const safeSess = activeSession.replace('/', '-');
      await downloadBulkClassReportCardsPDF(
        inputs,
        `ReportCards_${safeCls}_${safeTerm}_${safeSess}.pdf`
      );
      toast.success(`Downloaded ${inputs.length} report cards in one PDF`);
    } catch (err: any) {
      console.error('Bulk PDF error:', err);
      toast.error(err?.message || 'Failed to generate bulk class PDF');
    } finally {
      setDownloadingBulk(false);
    }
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
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Academic Results & Report Cards</h1>
          <p className="text-sm text-slate-500 mt-1">
            Review broadsheets, inspect termly performance, and print official student report cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
            <select
              value={selectedSession}
              onChange={(e) => {
                const newSession = e.target.value;
                setSelectedSession(newSession);
                if (!selectedTerm.toLowerCase().includes('3rd')) setActiveReport('terminal');
                if (selectedClass) fetchStudents(selectedClass, selectedTerm, newSession);
              }}
              className="bg-transparent text-xs font-semibold text-slate-700 px-2.5 py-2 outline-none cursor-pointer border-r border-slate-200"
            >
              {getAcademicSessions(settings?.current_session).map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={selectedTerm}
              onChange={(e) => {
                const newTerm = e.target.value;
                setSelectedTerm(newTerm);
                if (!newTerm.toLowerCase().includes('3rd')) setActiveReport('terminal');
                if (selectedClass) fetchStudents(selectedClass, newTerm, selectedSession);
              }}
              className="bg-transparent text-xs font-semibold text-slate-700 px-2.5 py-2 outline-none cursor-pointer"
            >
              <option value="1st">1st Term</option>
              <option value="2nd">2nd Term</option>
              <option value="3rd">3rd Term</option>
            </select>
          </div>
          {selectedClass && (
            <>
              <button
                onClick={exportBroadSheet}
                className="px-3.5 py-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Broadsheet CSV</span>
              </button>
              <button
                onClick={handleBulkClassDownloadPDF}
                disabled={downloadingBulk || students.length === 0}
                className="px-3.5 py-2 bg-[#16A34A] hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {downloadingBulk ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                <span>Download All Class PDF ({students.length})</span>
              </button>
            </>
          )}
          {selectedStudent && (
            <>
              {selectedTerm.toLowerCase().includes('3rd') && (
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
                onClick={handleDownloadSinglePDF}
                disabled={downloadingSingle}
                className="px-3.5 py-2 bg-white border border-slate-300 text-[#1E293B] hover:bg-slate-50 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {downloadingSingle ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                <span>Download PDF</span>
              </button>
              <button
                onClick={handlePrint}
                className="px-4 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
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
        <aside className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-5 space-y-5 no-print">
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
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 no-print">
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
                  term={selectedTerm || settings?.current_term}
                  session={selectedSession || settings?.current_session}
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
