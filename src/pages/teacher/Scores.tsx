import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { Student, Class, Subject, Settings, Result } from '../../types';
import { 
  Save, 
  Search, 
  Loader2,
  CheckCircle2,
  AlertCircle,
  Activity,
  Heart,
  MessageSquare,
  RefreshCw,
  FileCheck2
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useLocation } from 'react-router-dom';

type Tab = 'academic' | 'psychomotor';

export default function Scores() {
  const { profile } = useAuth();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<Tab>('academic');
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [filters, setFilters] = useState({
    class_id: '',
    subject_id: '',
  });

  const [scores, setScores] = useState<{[key: number]: { assgnt1: number, assgnt2: number, ca1: number, ca2: number, exam: number, teacher_comment: string, teacher_sign: string, exists?: boolean }}>({});
  const [psychomotor, setPsychomotor] = useState<{[key: number]: any}>({});

  useEffect(() => {
    fetchInitialData();
  }, [profile]);

  useEffect(() => {
    if (filters.class_id) {
      fetchSubjectsForClass(filters.class_id);
    } else {
      setSubjects([]);
    }
  }, [filters.class_id]);

  async function fetchInitialData() {
    if (!profile) return;
    console.log('Scores: Fetching initial data for profile:', profile.id, profile.role);
    try {
      let classesQuery = supabase.from('classes').select('*').order('class_name');

      if (profile.role === 'teacher') {
        // Fetch only classes assigned to this teacher
        // 1. Direct Form Teacher assignment
        const { data: directClasses } = await supabase
          .from('classes')
          .select('id')
          .eq('teacher_id', profile.id);

        // 2. Assignment via teacher_classes pivot table
        const { data: assignedClasses } = await supabase
          .from('teacher_classes')
          .select('class_id')
          .eq('teacher_id', profile.id);

        // 3. Assignment via subjects taught in classes
        const { data: teacherSubjects } = await supabase
          .from('teacher_subjects')
          .select('subject_id')
          .eq('teacher_id', profile.id);
        
        const teacherSubjectIds = teacherSubjects?.map(ts => ts.subject_id) || [];
        
        let subjectClassIds: number[] = [];
        if (teacherSubjectIds.length > 0) {
          const { data: scData } = await supabase
            .from('class_subjects')
            .select('class_id')
            .in('subject_id', teacherSubjectIds);
          subjectClassIds = scData?.map(cs => cs.class_id) || [];
        }

        const classIds = Array.from(new Set([
          ...(directClasses?.map(c => c.id) || []),
          ...(assignedClasses?.map(c => c.class_id) || []),
          ...subjectClassIds
        ]));

        console.log('Scores: Teacher assigned class IDs:', classIds);
        
        if (classIds.length > 0) {
          classesQuery = classesQuery.in('id', classIds);
        } else {
          // If no classes assigned, return empty list
          setClasses([]);
          setLoading(false);
          return;
        }
      }

      const [classesRes, settingsRes] = await Promise.all([
        classesQuery,
        supabase.from('settings').select('*').single(),
      ]);

      if (classesRes.error) throw classesRes.error;
      if (settingsRes.error && settingsRes.error.code !== 'PGRST116') throw settingsRes.error;

      const loadedClasses = classesRes.data || [];
      setClasses(loadedClasses);
      setSettings(settingsRes.data);

      const navClassId = (location.state as any)?.classId;
      if (navClassId && loadedClasses.some(c => c.id.toString() === navClassId.toString())) {
        setFilters(prev => ({ ...prev, class_id: navClassId.toString(), subject_id: '' }));
      }
    } catch (error: any) {
      console.error('Scores: Error in fetchInitialData:', error);
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchSubjectsForClass(classId: string) {
    if (!profile) return;
    console.log('Scores: Fetching subjects for class:', classId);
    try {
      // 1. Fetch all subjects assigned to this class
      const { data: classSubjectsData, error: classSubjectsError } = await supabase
        .from('class_subjects')
        .select('subject_id, subjects(*)')
        .eq('class_id', classId);

      if (classSubjectsError) throw classSubjectsError;

      const subjectsForClass = classSubjectsData?.map(d => {
        if (Array.isArray(d.subjects)) return d.subjects[0] as unknown as Subject;
        return d.subjects as unknown as Subject;
      }).filter(Boolean) || [];

      console.log('Scores: Total subjects for class:', subjectsForClass.length);

      let finalSubjects: Subject[] = [];

      if (profile.role === 'teacher') {
        // 2. Fetch subjects assigned to this teacher
        const { data: teacherSubjectsData } = await supabase
          .from('teacher_subjects')
          .select('subject_id, subjects(*)')
          .eq('teacher_id', profile.id);
        
        const teacherSubjects = teacherSubjectsData?.map(d => {
          if (Array.isArray(d.subjects)) return d.subjects[0] as unknown as Subject;
          return d.subjects as unknown as Subject;
        }).filter(Boolean) || [];
        
        const teacherSubjectIds = teacherSubjects.map(s => s.id);
        
        // 3. Check if teacher is the Form Teacher for this class
        const { data: isFormTeacher } = await supabase
          .from('classes')
          .select('id')
          .eq('id', classId)
          .eq('teacher_id', profile.id)
          .maybeSingle();

        if (isFormTeacher) {
          // Form teachers see all subjects in their class
          finalSubjects = subjectsForClass;
        } else {
          // Subject teachers only see their assigned subjects that are also in this class
          finalSubjects = subjectsForClass.filter(s => teacherSubjectIds.includes(s.id));
          
          // Fallback 1: If no intersection but teacher has assigned subjects, show teacher's subjects
          if (finalSubjects.length === 0 && teacherSubjects.length > 0) {
             console.log('Scores: No class-subject intersection, showing teacher assigned subjects');
             finalSubjects = teacherSubjects;
          }
        }

        if (finalSubjects.length === 0) {
          toast.info('No subjects assigned to your profile for this class.');
        }
      } else {
        // Admin sees all subjects in the class
        finalSubjects = subjectsForClass;
        // If class has no subjects, show all subjects
        if (finalSubjects.length === 0) {
          const { data: allSubjectsData } = await supabase.from('subjects').select('*').order('subject_name');
          finalSubjects = allSubjectsData || [];
        }
      }

      setSubjects(finalSubjects);

      // Reset selected subject if it's no longer in the list
      if (filters.subject_id) {
        const currentSubjectId = parseInt(filters.subject_id);
        if (!finalSubjects.find(s => s.id === currentSubjectId)) {
          setFilters(f => ({ ...f, subject_id: '' }));
        }
      }
    } catch (error: any) {
      console.error('Scores: Error in fetchSubjectsForClass:', error);
      toast.error(error.message);
    }
  }

  async function fetchStudents() {
    if (!filters.class_id || (activeTab === 'academic' && !filters.subject_id)) {
      toast.error('Please select required filters');
      return;
    }

    console.log('Scores: Fetching students for class:', filters.class_id);
    setLoading(true);
    try {
      let query = supabase
        .from('students')
        .select('*')
        .eq('class_id', filters.class_id)
        .order('last_name');

      // Removed restrictive teacher_id filtering to allow teachers to see all students in the selected class
      // matching the admin behavior as requested.

      const { data: rawStudentsData, error: studentsError } = await query;

      if (studentsError) throw studentsError;

      const studentsData = (rawStudentsData || []).filter(
        (s: Student) => !s.status || s.status === 'Active'
      );
      
      if (activeTab === 'academic') {
        console.log('Scores: Fetching academic results for term:', settings?.current_term);
        const { data: resultsData, error: resultsError } = await supabase
          .from('results')
          .select('*')
          .eq('class_id', filters.class_id)
          .eq('subject_id', filters.subject_id)
          .eq('term', settings?.current_term)
          .eq('session', settings?.current_session);

        if (resultsError) throw resultsError;
        console.log('Scores: Results fetched:', resultsData?.length);

        const initialScores: any = {};
        studentsData?.forEach(s => {
          const existing = resultsData?.find(r => r.student_id === s.id);
          initialScores[s.id] = {
            assgnt1: existing?.assgnt1_score || 0,
            assgnt2: existing?.assgnt2_score || 0,
            ca1: existing?.ca1_score || 0,
            ca2: existing?.ca2_score || 0,
            exam: existing?.exam_score || 0,
            teacher_comment: existing?.teacher_comment || '',
            teacher_sign: existing?.teacher_sign || '',
            exists: !!existing,
          };
        });
        setScores(initialScores);
      } else {
        console.log('Scores: Fetching psychomotor skills for term:', settings?.current_term);
        const studentIds = studentsData?.map(s => s.id) || [];
        let psychoData: any[] = [];
        if (studentIds.length > 0) {
          const { data, error: psychoError } = await supabase
            .from('psychomotor_skills')
            .select('*')
            .in('student_id', studentIds)
            .eq('term', settings?.current_term)
            .eq('session', settings?.current_session);

          if (psychoError) throw psychoError;
          psychoData = data || [];
        }
        console.log('Scores: Psychomotor data fetched:', psychoData?.length);

        const initialPsycho: any = {};
        studentsData?.forEach(s => {
          const existing = psychoData?.find(p => p.student_id === s.id);
          initialPsycho[s.id] = existing || {
            student_id: s.id,
            class_id: parseInt(filters.class_id),
            term: settings?.current_term,
            session: settings?.current_session,
            handwriting: 0, fluency: 0, games: 0, sports: 0, gymnastics: 0,
            handling_tools: 0, drawing_painting: 0, crafts: 0, musical_skills: 0,
            punctuality: 0, attendance_at_lesson: 0, reliability: 0,
            neatness: 0, politeness: 0, honesty: 0,
            relationship_with_others: 0, relationship_with_staff: 0, relationship_with_students: 0,
            leadership: 0, emotional_stability: 0, health: 0, self_control: 0,
            spirit_of_cooperation: 0, sense_of_responsibility: 0,
            attentiveness: 0, initiative: 0, organization: 0, perseverance: 0,
            respect: 0, industry: 0,
            days_present: 0, days_absent: 0, total_days: 0,
            teacher_remark: '', principal_remark: ''
          };
        });
        setPsychomotor(initialPsycho);
      }

      setStudents(studentsData || []);
    } catch (error: any) {
      console.error('Scores: Error in fetchStudents:', error);
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  const getAutoSubjectComment = (total: number) => {
    if (total >= 75) return 'Excellent';
    if (total >= 65) return 'V. Good';
    if (total >= 55) return 'Good';
    if (total >= 45) return 'Fair';
    return 'Poor';
  };

  function applyQuickCommentsAndSign() {
    const defaultInitials = profile?.name
      ? profile.name.split(' ').filter(Boolean).map(n => n[0].toUpperCase()).join('.')
      : '';
    const updated = { ...scores };
    students.forEach(s => {
      const row = updated[s.id];
      if (row) {
        const total = (row.assgnt1 || 0) + (row.assgnt2 || 0) + (row.ca1 || 0) + (row.ca2 || 0) + (row.exam || 0);
        updated[s.id] = {
          ...row,
          teacher_comment: row.teacher_comment || (total > 0 ? getAutoSubjectComment(total) : ''),
          teacher_sign: row.teacher_sign || defaultInitials,
        };
      }
    });
    setScores(updated);
    toast.success('Applied default comments & signature initials');
  }

  async function handleSaveAcademic() {
    if (!settings) return;
    setIsSubmitting(true);
    try {
      let rowsToUpsert: any[] = students.map(student => {
        const row = scores[student.id] || { assgnt1: 0, assgnt2: 0, ca1: 0, ca2: 0, exam: 0, teacher_comment: '', teacher_sign: '' };
        const total = (row.assgnt1 || 0) + (row.assgnt2 || 0) + (row.ca1 || 0) + (row.ca2 || 0) + (row.exam || 0);
        return {
          student_id: student.id,
          subject_id: parseInt(filters.subject_id),
          class_id: parseInt(filters.class_id),
          term: settings.current_term,
          session: settings.current_session,
          assgnt1_score: row.assgnt1 || 0,
          assgnt2_score: row.assgnt2 || 0,
          ca1_score: row.ca1 || 0,
          ca2_score: row.ca2 || 0,
          exam_score: row.exam || 0,
          total_score: total,
          teacher_comment: row.teacher_comment || '',
          teacher_sign: row.teacher_sign || '',
        };
      });

      let success = false;
      let lastError: any = null;
      const missingColumns: string[] = [];
      const optionalColumns = ['assgnt1_score', 'assgnt2_score', 'teacher_comment', 'teacher_sign'];

      for (let attempt = 0; attempt < 6; attempt++) {
        const { error } = await supabase
          .from('results')
          .upsert(rowsToUpsert, { onConflict: 'student_id,subject_id,term,session' });

        if (!error) {
          success = true;
          break;
        }

        const isColumnError = error.code === '42703' || error.message?.includes('column') || error.message?.includes('schema cache');
        if (isColumnError) {
          let extractedColumn: string | null = null;
          for (const col of optionalColumns) {
            if (error.message.includes(col)) {
              extractedColumn = col;
              break;
            }
          }
          if (extractedColumn) {
            rowsToUpsert = rowsToUpsert.map(r => {
              const copy = { ...r };
              delete copy[extractedColumn!];
              return copy;
            });
            missingColumns.push(extractedColumn);
            continue;
          }
        }
        lastError = error;
        break;
      }

      if (!success) throw lastError || new Error('Failed to save academic scores');
      
      // Update local state to show as "exists"
      const updatedScores = { ...scores };
      students.forEach(s => {
        if (updatedScores[s.id]) {
          updatedScores[s.id].exists = true;
        }
      });
      setScores(updatedScores);
      
      if (missingColumns.length > 0) {
        toast.warning(`Scores saved, but new columns (${missingColumns.join(', ')}) are missing in Supabase. Please run the updated supabase_schema.sql.`);
      } else {
        toast.success('Academic scores saved');
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSavePsychomotor() {
    if (!settings) return;
    setIsSubmitting(true);
    try {
      console.log('Scores: Saving psychomotor skills. User role:', profile?.role);
      let dataToUpsert: any[] = Object.values(psychomotor).map((p: any) => ({
        ...p,
        student_id: parseInt(String(p.student_id)),
        class_id: parseInt(String(filters.class_id)),
        term: settings.current_term,
        session: settings.current_session,
        days_present: parseInt(String(p.days_present)) || 0,
        days_absent: parseInt(String(p.days_absent)) || 0,
        total_days: parseInt(String(p.total_days)) || 0,
        handwriting: parseInt(String(p.handwriting)) || 0,
        fluency: parseInt(String(p.fluency)) || 0,
        games: parseInt(String(p.games)) || 0,
        sports: parseInt(String(p.sports)) || 0,
        gymnastics: parseInt(String(p.gymnastics)) || 0,
        handling_tools: parseInt(String(p.handling_tools)) || 0,
        drawing_painting: parseInt(String(p.drawing_painting)) || 0,
        crafts: parseInt(String(p.crafts)) || 0,
        musical_skills: parseInt(String(p.musical_skills)) || 0,
        punctuality: parseInt(String(p.punctuality)) || 0,
        attendance_at_lesson: parseInt(String(p.attendance_at_lesson)) || 0,
        reliability: parseInt(String(p.reliability)) || 0,
        neatness: parseInt(String(p.neatness)) || 0,
        politeness: parseInt(String(p.politeness)) || 0,
        honesty: parseInt(String(p.honesty)) || 0,
        relationship_with_others: parseInt(String(p.relationship_with_others)) || 0,
        relationship_with_staff: parseInt(String(p.relationship_with_staff)) || 0,
        relationship_with_students: parseInt(String(p.relationship_with_students)) || 0,
        leadership: parseInt(String(p.leadership)) || 0,
        emotional_stability: parseInt(String(p.emotional_stability)) || 0,
        health: parseInt(String(p.health)) || 0,
        self_control: parseInt(String(p.self_control)) || 0,
        spirit_of_cooperation: parseInt(String(p.spirit_of_cooperation)) || 0,
        sense_of_responsibility: parseInt(String(p.sense_of_responsibility)) || 0,
        attentiveness: parseInt(String(p.attentiveness)) || 0,
        initiative: parseInt(String(p.initiative)) || 0,
        organization: parseInt(String(p.organization)) || 0,
        perseverance: parseInt(String(p.perseverance)) || 0,
        respect: parseInt(String(p.respect)) || 0,
        industry: parseInt(String(p.industry)) || 0,
      }));

      let success = false;
      let lastError: any = null;
      const missingColumns: string[] = [];
      const optionalColumns = [
        'class_id', 'attendance_at_lesson', 'reliability', 'relationship_with_staff',
        'relationship_with_students', 'spirit_of_cooperation', 'sense_of_responsibility',
        'initiative', 'organization', 'respect', 'industry'
      ];

      for (let attempt = 0; attempt < 15; attempt++) {
        const { error } = await supabase
          .from('psychomotor_skills')
          .upsert(dataToUpsert, { onConflict: 'student_id,term,session' });

        if (!error) {
          success = true;
          break;
        }

        const isColumnError = error.code === '42703' || error.message?.includes('column') || error.message?.includes('schema cache');
        if (isColumnError) {
          let extractedColumn: string | null = null;
          for (const col of optionalColumns) {
            if (error.message.includes(col)) {
              extractedColumn = col;
              break;
            }
          }
          if (extractedColumn) {
            dataToUpsert = dataToUpsert.map(r => {
              const copy = { ...r };
              delete copy[extractedColumn!];
              return copy;
            });
            missingColumns.push(extractedColumn);
            continue;
          }
        }
        lastError = error;
        break;
      }

      if (!success) {
        console.error('Scores: Upsert error detail:', lastError);
        throw lastError;
      }

      if (missingColumns.length > 0) {
        toast.warning(`Skills saved, but some new fields (${missingColumns.join(', ')}) are missing in Supabase. Please run the updated supabase_schema.sql.`);
      } else {
        toast.success('Psychomotor & Affective skills saved successfully');
      }
    } catch (error: any) {
      console.error('Scores: Final error:', error);
      toast.error(error.message || 'Failed to save psychomotor skills');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function generateAutomaticRemarks() {
    if (!filters.class_id || !settings) return;
    setLoading(true);
    try {
      // Fetch all results for this class, term, and session
      const { data: resultsData, error: resultsError } = await supabase
        .from('results')
        .select('*')
        .eq('class_id', filters.class_id)
        .eq('term', settings.current_term)
        .eq('session', settings.current_session);

      if (resultsError) throw resultsError;

      // Group by student and calculate average
      const studentAverages: {[key: number]: number} = {};
      const studentCounts: {[key: number]: number} = {};

      resultsData?.forEach(r => {
        const total = (Number(r.assgnt1_score) || 0) + (Number(r.assgnt2_score) || 0) + (Number(r.ca1_score) || 0) + (Number(r.ca2_score) || 0) + (Number(r.exam_score) || 0);
        studentAverages[r.student_id] = (studentAverages[r.student_id] || 0) + total;
        studentCounts[r.student_id] = (studentCounts[r.student_id] || 0) + 1;
      });

      const newPsychomotor = { ...psychomotor };
      Object.keys(studentAverages).forEach(sid => {
        const studentId = parseInt(sid);
        if (newPsychomotor[studentId]) {
          const avg = studentAverages[studentId] / studentCounts[studentId];
          let remark = "";
          if (avg >= 80) remark = "Excellent work! Your dedication is truly showing in these results. Keep up the fantastic momentum!";
          else if (avg >= 70) remark = "Very good performance! You have a strong grasp of the subjects. Continue to aim for even greater heights.";
          else if (avg >= 60) remark = "Good effort! You're making steady progress. Focus on refining your understanding to reach the next level.";
          else if (avg >= 50) remark = "A fair attempt. You have potential to do much better. Let's identify the areas where you can improve and work on them together.";
          else if (avg >= 40) remark = "You've made a start, but there's significant room for growth. Don't be discouraged—with more focused study and practice, you can improve.";
          else remark = "This result shows you're facing some challenges. Let's work together to find better study strategies and get you back on track. You can do it!";

          newPsychomotor[studentId] = {
            ...newPsychomotor[studentId],
            teacher_remark: remark
          };
        }
      });

      setPsychomotor(newPsychomotor);
      toast.success('Automatic remarks generated based on current scores');
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  const filteredStudents = students.filter(s => 
    `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(studentSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />
      
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Manage Scores & Skills</h1>
          <p className="text-sm text-slate-500 mt-0.5">Record academic assessments, behavioral domains, and subject remarks.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs font-medium text-slate-500 tabular-nums">
            <span className="font-semibold text-[#1E293B]">{settings?.current_term} Term</span> · {settings?.current_session}
          </div>
          <button 
            onClick={() => {
              setLoading(true);
              fetchInitialData();
              if (filters.class_id) fetchSubjectsForClass(filters.class_id);
              if (students.length > 0) fetchStudents();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors text-xs font-semibold"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg">
        <button
          onClick={() => { setActiveTab('academic'); setStudents([]); }}
          className={`px-4 py-2 rounded-md text-xs font-semibold transition-all ${
            activeTab === 'academic' ? 'bg-white text-[#1B4FD8] shadow-xs' : 'text-slate-600 hover:text-[#1E293B]'
          }`}
        >
          Academic Scores
        </button>
        <button
          onClick={() => { setActiveTab('psychomotor'); setStudents([]); }}
          className={`px-4 py-2 rounded-md text-xs font-semibold transition-all ${
            activeTab === 'psychomotor' ? 'bg-white text-[#1B4FD8] shadow-xs' : 'text-slate-600 hover:text-[#1E293B]'
          }`}
        >
          Psychomotor & Affective
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Class</label>
          <select
            value={filters.class_id}
            onChange={(e) => setFilters({...filters, class_id: e.target.value})}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
          >
            <option value="">Select Class</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}
          </select>
        </div>
        {activeTab === 'academic' && (
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Subject</label>
            <select
              value={filters.subject_id}
              onChange={(e) => setFilters({...filters, subject_id: e.target.value})}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
            >
              <option value="">Select Subject</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.subject_name}</option>)}
            </select>
          </div>
        )}
        <button 
          onClick={fetchStudents}
          disabled={loading}
          className="px-5 py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors flex items-center gap-2 text-sm font-semibold disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          Load Students
        </button>
      </div>

      {students.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between bg-slate-50/70 gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search students..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none transition-all"
              />
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-medium tabular-nums">
                {activeTab === 'academic' 
                  ? '1st Assgnt (5) · 2nd Assgnt (5) · 1st Test (15) · 2nd Test (15) · Exam (60) = 100' 
                  : 'Rating Scale: 5 Excellent · 4 V-Good · 3 Good · 2 Fair · 1 Poor'}
              </span>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              {activeTab === 'academic' && (
                <button 
                  onClick={applyQuickCommentsAndSign}
                  className="px-3.5 py-2 bg-white border border-slate-200 text-[#1E293B] rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 text-xs font-semibold"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-[#1B4FD8]" />
                  Auto-fill Comments & Sign
                </button>
              )}
              {activeTab === 'psychomotor' && (
                <button 
                  onClick={generateAutomaticRemarks}
                  className="px-3.5 py-2 bg-white border border-slate-200 text-[#1E293B] rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 text-xs font-semibold"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-[#1B4FD8]" />
                  Auto-generate Remarks
                </button>
              )}
              <button 
                onClick={activeTab === 'academic' ? handleSaveAcademic : handleSavePsychomotor}
                disabled={isSubmitting}
                className="px-4 py-2 bg-[#16A34A] text-white rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-1.5 text-xs font-semibold disabled:opacity-60"
              >
                {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save All Changes
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {activeTab === 'academic' ? (
              <table className="w-full text-left tabular-nums">
                <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student Name</th>
                    <th className="px-4 py-3 font-semibold">Admission No</th>
                    <th className="px-2 py-3 font-semibold text-center">1st Assgnt (5)</th>
                    <th className="px-2 py-3 font-semibold text-center">2nd Assgnt (5)</th>
                    <th className="px-2 py-3 font-semibold text-center">1st Test (15)</th>
                    <th className="px-2 py-3 font-semibold text-center">2nd Test (15)</th>
                    <th className="px-2 py-3 font-semibold text-center">Exams (60)</th>
                    <th className="px-2 py-3 font-semibold text-center">Total (100)</th>
                    <th className="px-3 py-3 font-semibold">Teacher's Comment</th>
                    <th className="px-3 py-3 font-semibold text-center">Sign.</th>
                    <th className="px-4 py-3 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((student) => {
                    const s = scores[student.id] || { assgnt1: 0, assgnt2: 0, ca1: 0, ca2: 0, exam: 0, teacher_comment: '', teacher_sign: '' };
                    const rowTotal = (s.assgnt1 || 0) + (s.assgnt2 || 0) + (s.ca1 || 0) + (s.ca2 || 0) + (s.exam || 0);
                    return (
                      <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-semibold text-sm text-[#1E293B] whitespace-nowrap">{student.first_name} {student.last_name}</td>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs whitespace-nowrap">{student.admission_number}</td>
                        <td className="px-2 py-3">
                          <input
                            type="number"
                            max={5}
                            min={0}
                            value={s.assgnt1 || 0}
                            onChange={(e) => {
                              const val = Math.min(5, Math.max(0, parseInt(e.target.value, 10) || 0));
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), assgnt1: val } }));
                            }}
                            className="w-14 px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-center tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-3">
                          <input
                            type="number"
                            max={5}
                            min={0}
                            value={s.assgnt2 || 0}
                            onChange={(e) => {
                              const val = Math.min(5, Math.max(0, parseInt(e.target.value, 10) || 0));
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), assgnt2: val } }));
                            }}
                            className="w-14 px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-center tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-3">
                          <input
                            type="number"
                            max={15}
                            min={0}
                            value={s.ca1 || 0}
                            onChange={(e) => {
                              const val = Math.min(15, Math.max(0, parseInt(e.target.value, 10) || 0));
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), ca1: val } }));
                            }}
                            className="w-14 px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-center tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-3">
                          <input
                            type="number"
                            max={15}
                            min={0}
                            value={s.ca2 || 0}
                            onChange={(e) => {
                              const val = Math.min(15, Math.max(0, parseInt(e.target.value, 10) || 0));
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), ca2: val } }));
                            }}
                            className="w-14 px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-center tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-3">
                          <input
                            type="number"
                            max={60}
                            min={0}
                            value={s.exam || 0}
                            onChange={(e) => {
                              const val = Math.min(60, Math.max(0, parseInt(e.target.value, 10) || 0));
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), exam: val } }));
                            }}
                            className="w-16 px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-center tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-3">
                          <div className={`w-16 py-1.5 border rounded-lg text-center font-bold text-sm tabular-nums ${
                            rowTotal >= 70 ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                            rowTotal >= 50 ? 'bg-slate-50 border-slate-200 text-[#1E293B]' :
                            rowTotal > 0 ? 'bg-rose-50 border-rose-200 text-rose-700' :
                            'bg-slate-50 border-slate-200 text-slate-400'
                          }`}>
                            {rowTotal}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="text"
                            value={s.teacher_comment || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), teacher_comment: val } }));
                            }}
                            placeholder={rowTotal > 0 ? getAutoSubjectComment(rowTotal) : 'e.g. V. Good'}
                            className="w-32 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-xs"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="text"
                            value={s.teacher_sign || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setScores(prev => ({ ...prev, [student.id]: { ...(prev[student.id] || s), teacher_sign: val } }));
                            }}
                            placeholder="Initials"
                            className="w-20 px-2 py-1.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-xs text-center font-medium"
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          {s.exists ? (
                            <CheckCircle2 className="w-4 h-4 text-[#22C55E] ml-auto" />
                          ) : (
                            <span className="text-[11px] font-medium text-slate-400">Draft</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="p-5 space-y-5 bg-slate-50/40">
                {filteredStudents.map((student) => (
                  <div key={student.id} className="bg-white rounded-xl p-5 border border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-slate-100">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-[#1B4FD8]/10 text-[#1B4FD8] rounded-lg flex items-center justify-center font-bold text-xs">
                          {student.first_name[0]}{student.last_name[0]}
                        </div>
                        <div>
                          <h3 className="font-semibold text-sm text-[#1E293B]">{student.first_name} {student.last_name}</h3>
                          <p className="text-xs text-slate-500 font-mono">{student.admission_number}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-500">Attendance:</label>
                        <input 
                          type="number" 
                          min={0}
                          placeholder="Present"
                          value={psychomotor[student.id]?.days_present || ''}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            setPsychomotor(prev => ({ ...prev, [student.id]: { ...prev[student.id], days_present: val } }));
                          }}
                          className="w-16 px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white text-center tabular-nums focus:border-[#1B4FD8] outline-none"
                        />
                        <span className="text-slate-400 text-xs">/</span>
                        <input 
                          type="number" 
                          min={0}
                          placeholder="Total"
                          value={psychomotor[student.id]?.total_days || ''}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            setPsychomotor(prev => ({ ...prev, [student.id]: { ...prev[student.id], total_days: val } }));
                          }}
                          className="w-16 px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white text-center tabular-nums focus:border-[#1B4FD8] outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {/* Psychomotor */}
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-[#1B4FD8] font-semibold text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                          <Activity className="w-3.5 h-3.5" />
                          Psychomotor Domain
                        </div>
                        {[
                          { key: 'handwriting', label: 'Handwriting' },
                          { key: 'fluency', label: 'Fluency' },
                          { key: 'games', label: 'Games' },
                          { key: 'sports', label: 'Sports' },
                          { key: 'gymnastics', label: 'Gymnastics' },
                          { key: 'handling_tools', label: 'Handling Workshop Tools' },
                          { key: 'drawing_painting', label: 'Drawing & Painting' },
                          { key: 'crafts', label: 'Crafts' },
                          { key: 'musical_skills', label: 'Musical Skills' },
                        ].map(skill => (
                          <div key={skill.key} className="flex items-center justify-between">
                            <label className="text-xs text-slate-600">{skill.label}</label>
                            <select 
                              value={psychomotor[student.id]?.[skill.key] || 0}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 0;
                                setPsychomotor(prev => ({ ...prev, [student.id]: { ...prev[student.id], [skill.key]: val } }));
                              }}
                              className="text-xs border border-slate-200 rounded px-1 py-0.5 bg-white"
                            >
                              {[0,1,2,3,4,5].map(v => <option key={v} value={v}>{v}</option>)}
                            </select>
                          </div>
                        ))}
                      </div>

                      {/* Affective */}
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-rose-600 font-semibold text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                          <Heart className="w-3.5 h-3.5" />
                          Affective Domain
                        </div>
                        {[
                          { key: 'punctuality', label: 'Punctuality' },
                          { key: 'attendance_at_lesson', label: 'Attendance at Lesson' },
                          { key: 'reliability', label: 'Reliability' },
                          { key: 'politeness', label: 'Politeness' },
                          { key: 'honesty', label: 'Honesty' },
                          { key: 'relationship_with_staff', label: 'Relationship with Staff' },
                          { key: 'relationship_with_students', label: 'Relationship with Students' },
                          { key: 'self_control', label: 'Self Control' },
                          { key: 'spirit_of_cooperation', label: 'Spirit of Cooperation' },
                          { key: 'sense_of_responsibility', label: 'Sense of Responsibility' },
                          { key: 'attentiveness', label: 'Attentiveness' },
                          { key: 'initiative', label: 'Initiative' },
                          { key: 'organization', label: 'Organization' },
                          { key: 'perseverance', label: 'Perseverance' },
                          { key: 'neatness', label: 'Neatness' },
                          { key: 'leadership', label: 'Sense of Leadership' },
                          { key: 'respect', label: 'Respect' },
                          { key: 'industry', label: 'Industry' },
                          { key: 'relationship_with_others', label: 'Relationship with Others' },
                          { key: 'emotional_stability', label: 'Emotional Stability' },
                          { key: 'health', label: 'Health' },
                        ].map(skill => (
                          <div key={skill.key} className="flex items-center justify-between">
                            <label className="text-xs text-slate-600">{skill.label}</label>
                            <select 
                              value={psychomotor[student.id]?.[skill.key] || 0}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 0;
                                setPsychomotor(prev => ({ ...prev, [student.id]: { ...prev[student.id], [skill.key]: val } }));
                              }}
                              className="text-xs border border-slate-200 rounded-md px-1.5 py-0.5 bg-white tabular-nums focus:border-[#1B4FD8] outline-none"
                            >
                              {[0,1,2,3,4,5].map(v => <option key={v} value={v}>{v}</option>)}
                            </select>
                          </div>
                        ))}
                      </div>

                      {/* Remarks */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-amber-600 font-semibold text-xs uppercase tracking-wider border-b border-slate-100 pb-2">
                          <MessageSquare className="w-3.5 h-3.5" />
                          Remarks
                        </div>
                        <div className="space-y-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Teacher's Remark</label>
                            <textarea 
                              value={psychomotor[student.id]?.teacher_remark || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPsychomotor(prev => ({ ...prev, [student.id]: { ...prev[student.id], teacher_remark: val } }));
                              }}
                              className="w-full h-24 p-2.5 text-xs border border-slate-200 rounded-lg bg-white outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
                              placeholder="Enter behavioral remark..."
                            />
                          </div>
                          {(profile?.role === 'admin' || profile?.role === 'exam_officer') && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Principal's Remark</label>
                              <textarea 
                                value={psychomotor[student.id]?.principal_remark || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setPsychomotor(prev => ({ ...prev, [student.id]: { ...prev[student.id], principal_remark: val } }));
                                }}
                                className="w-full h-24 p-2.5 text-xs border border-slate-200 rounded-lg bg-white outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
                                placeholder="Enter principal's remark..."
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
