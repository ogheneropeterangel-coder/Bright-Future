import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import {
  Assignment,
  AssignmentQuestion,
  AssignmentSubmission,
  Class,
  Student,
  Subject,
} from '../../types';
import { getAcademicSessions } from '../../lib/utils';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Loader2,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';

export default function Assignments() {
  const { profile } = useAuth();
  const isStaff = ['admin', 'exam_officer', 'teacher'].includes(profile?.role || '');
  const isStudent = profile?.role === 'student';

  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [studentSelf, setStudentSelf] = useState<Student | null>(null);
  const [mySubmissions, setMySubmissions] = useState<Record<number, AssignmentSubmission>>({});

  const [termFilter, setTermFilter] = useState('1st');
  const [sessionFilter, setSessionFilter] = useState('2025/2026');
  const [classFilter, setClassFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'homework' | 'cbt'>('all');
  const [sessionsList, setSessionsList] = useState<string[]>(getAcademicSessions('2025/2026'));
  const [loading, setLoading] = useState(true);

  // Create Assignment Modal (Staff)
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    class_id: '',
    subject_id: '',
    title: '',
    instructions: '',
    assignment_type: 'homework' as 'homework' | 'cbt',
    max_score: 10,
    due_date: '',
  });
  const [questions, setQuestions] = useState<AssignmentQuestion[]>([
    {
      id: 'q1',
      prompt: '',
      options: ['', '', '', ''],
      correctIndex: 0,
      points: 2,
    },
  ]);

  // Staff Submissions Review Modal
  const [reviewAssignment, setReviewAssignment] = useState<Assignment | null>(null);
  const [classRoster, setClassRoster] = useState<Student[]>([]);
  const [reviewSubs, setReviewSubs] = useState<AssignmentSubmission[]>([]);
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, { score: string; feedback: string }>>({});
  const [loadingSubs, setLoadingSubs] = useState(false);

  // Student Take CBT / Submit Homework Modal
  const [activeStudentTask, setActiveStudentTask] = useState<Assignment | null>(null);
  const [homeworkText, setHomeworkText] = useState('');
  const [cbtAnswers, setCbtAnswers] = useState<Record<string, number>>({});
  const [submittingTask, setSubmittingTask] = useState(false);

  useEffect(() => {
    if (!profile) return;
    initData();
  }, [profile]);

  async function initData() {
    setLoading(true);
    try {
      const [settingsRes, clsRes, subRes] = await Promise.all([
        supabase.from('settings').select('current_term, current_session').eq('id', 1).maybeSingle(),
        supabase.from('classes').select('*').order('class_name'),
        supabase.from('subjects').select('*').order('subject_name'),
      ]);

      const activeTerm = settingsRes.data?.current_term || '1st';
      const activeSession = settingsRes.data?.current_session || '2025/2026';
      setTermFilter(activeTerm);
      setSessionFilter(activeSession);
      setSessionsList(getAcademicSessions(activeSession));
      setClasses(clsRes.data || []);
      setSubjects(subRes.data || []);

      if (clsRes.data?.[0]) {
        setForm((prev) => ({
          ...prev,
          class_id: String(clsRes.data![0].id),
          subject_id: subRes.data?.[0] ? String(subRes.data![0].id) : '',
        }));
      }

      if (isStudent && profile) {
        const cleanAdm = (profile.username || profile.email?.split('@')[0] || '').trim();
        const { data: stu } = await supabase
          .from('students')
          .select('*, class:classes(*)')
          .ilike('admission_number', cleanAdm)
          .maybeSingle();
        if (stu) {
          setStudentSelf(stu);
          if (stu.class_id) setClassFilter(String(stu.class_id));
        }
      }

      await fetchAssignments(activeTerm, activeSession);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load assignments');
    } finally {
      setLoading(false);
    }
  }

  async function fetchAssignments(termVal = termFilter, sessionVal = sessionFilter) {
    try {
      const { data, error } = await supabase
        .from('assignments')
        .select('*, class:classes(class_name), subject:subjects(subject_name), teacher:profiles(name)')
        .eq('term', termVal)
        .eq('session', sessionVal)
        .order('created_at', { ascending: false });

      if (error) {
        if (error.message.includes('does not exist')) {
          setAssignments([]);
          return;
        }
        throw error;
      }

      const normalized = (data || []).map((row: any) => ({
        ...row,
        class: Array.isArray(row.class) ? row.class[0] : row.class,
        subject: Array.isArray(row.subject) ? row.subject[0] : row.subject,
        teacher: Array.isArray(row.teacher) ? row.teacher[0] : row.teacher,
        questions: Array.isArray(row.questions) ? row.questions : [],
      }));
      setAssignments(normalized);

      if (isStudent && studentSelf) {
        const { data: subData } = await supabase
          .from('assignment_submissions')
          .select('*')
          .eq('student_id', studentSelf.id);
        const subMap: Record<number, AssignmentSubmission> = {};
        (subData || []).forEach((s) => {
          subMap[s.assignment_id] = s;
        });
        setMySubmissions(subMap);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to fetch assignments');
    }
  }

  useEffect(() => {
    if (!loading) {
      fetchAssignments(termFilter, sessionFilter);
    }
  }, [termFilter, sessionFilter, studentSelf?.id]);

  function addQuestionRow() {
    setQuestions((prev) => [
      ...prev,
      {
        id: `q${Date.now()}_${prev.length + 1}`,
        prompt: '',
        options: ['', '', '', ''],
        correctIndex: 0,
        points: 2,
      },
    ]);
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!form.class_id || !form.subject_id || !form.title.trim()) {
      toast.error('Please fill in class, subject, and assignment title.');
      return;
    }

    let preparedQuestions: AssignmentQuestion[] = [];
    let calculatedMax = Number(form.max_score || 10);

    if (form.assignment_type === 'cbt') {
      preparedQuestions = questions
        .map((q, idx) => ({
          ...q,
          id: q.id || `q${idx + 1}`,
          prompt: q.prompt.trim(),
          options: q.options.map((o) => o.trim()),
          points: Math.max(1, Number(q.points || 1)),
        }))
        .filter((q) => q.prompt.length > 0 && q.options.every((o) => o.length > 0));

      if (preparedQuestions.length === 0) {
        toast.error('Please add at least one complete multiple-choice question with all 4 options.');
        return;
      }
      calculatedMax = preparedQuestions.reduce((sum, q) => sum + q.points, 0);
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('assignments').insert([
        {
          class_id: Number(form.class_id),
          subject_id: Number(form.subject_id),
          teacher_id: profile?.id || null,
          title: form.title.trim(),
          instructions: form.instructions.trim() || null,
          assignment_type: form.assignment_type,
          questions: preparedQuestions,
          max_score: calculatedMax,
          due_date: form.due_date || null,
          term: termFilter,
          session: sessionFilter,
          is_published: true,
        },
      ]);

      if (error) throw error;
      toast.success(
        form.assignment_type === 'cbt'
          ? `Objective CBT Quiz created (${preparedQuestions.length} questions, ${calculatedMax} pts)`
          : 'Homework assignment published'
      );
      setIsCreateOpen(false);
      setForm((prev) => ({ ...prev, title: '', instructions: '', due_date: '' }));
      setQuestions([{ id: 'q1', prompt: '', options: ['', '', '', ''], correctIndex: 0, points: 2 }]);
      await fetchAssignments();
    } catch (error: any) {
      toast.error(error.message || 'Failed to publish assignment');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAssignment(id: number) {
    try {
      const { error } = await supabase.from('assignments').delete().eq('id', id);
      if (error) throw error;
      toast.success('Assignment deleted');
      setAssignments((prev) => prev.filter((a) => a.id !== id));
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete assignment');
    }
  }

  async function openReviewModal(assignment: Assignment) {
    setReviewAssignment(assignment);
    setLoadingSubs(true);
    try {
      const [rosterRes, subsRes] = await Promise.all([
        supabase
          .from('students')
          .select('*')
          .eq('class_id', assignment.class_id)
          .neq('status', 'Withdrawn')
          .order('last_name'),
        supabase
          .from('assignment_submissions')
          .select('*, student:students(*)')
          .eq('assignment_id', assignment.id),
      ]);

      if (rosterRes.error) throw rosterRes.error;
      if (subsRes.error) throw subsRes.error;

      setClassRoster(rosterRes.data || []);
      const subs = subsRes.data || [];
      setReviewSubs(subs);

      const drafts: Record<number, { score: string; feedback: string }> = {};
      subs.forEach((s) => {
        drafts[s.student_id] = {
          score: s.score !== null && s.score !== undefined ? String(s.score) : '',
          feedback: s.teacher_feedback || '',
        };
      });
      setGradeDrafts(drafts);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load submissions');
    } finally {
      setLoadingSubs(false);
    }
  }

  async function handleSaveGrade(studentId: number) {
    if (!reviewAssignment) return;
    const draft = gradeDrafts[studentId];
    if (!draft) return;

    const numScore = Math.max(0, Math.min(reviewAssignment.max_score, Number(draft.score || 0)));
    try {
      const { error } = await supabase.from('assignment_submissions').upsert(
        [
          {
            assignment_id: reviewAssignment.id,
            student_id: studentId,
            score: numScore,
            teacher_feedback: draft.feedback.trim() || null,
            status: 'Graded',
            graded_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'assignment_id,student_id' }
      );
      if (error) throw error;
      toast.success('Grade saved');
      await openReviewModal(reviewAssignment);
    } catch (error: any) {
      toast.error(error.message || 'Failed to save grade');
    }
  }

  function openStudentAttempt(task: Assignment) {
    setActiveStudentTask(task);
    const existing = mySubmissions[task.id];
    setHomeworkText(existing?.response_text || '');
    setCbtAnswers(existing?.answers || {});
  }

  async function handleStudentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStudentTask || !studentSelf) return;

    setSubmittingTask(true);
    try {
      let score: number | null = null;
      let status: 'Submitted' | 'Graded' = 'Submitted';

      if (activeStudentTask.assignment_type === 'cbt') {
        const qList = activeStudentTask.questions || [];
        if (qList.some((q) => cbtAnswers[q.id] === undefined)) {
          toast.error('Please answer every question before submitting your CBT quiz.');
          setSubmittingTask(false);
          return;
        }
        score = qList.reduce(
          (sum, q) => sum + (cbtAnswers[q.id] === q.correctIndex ? Number(q.points || 1) : 0),
          0
        );
        status = 'Graded';
      } else if (!homeworkText.trim()) {
        toast.error('Please enter your homework response before submitting.');
        setSubmittingTask(false);
        return;
      }

      const { error } = await supabase.from('assignment_submissions').upsert(
        [
          {
            assignment_id: activeStudentTask.id,
            student_id: studentSelf.id,
            response_text: activeStudentTask.assignment_type === 'homework' ? homeworkText.trim() : null,
            answers: activeStudentTask.assignment_type === 'cbt' ? cbtAnswers : {},
            score,
            status,
            submitted_at: new Date().toISOString(),
            graded_at: status === 'Graded' ? new Date().toISOString() : null,
          },
        ],
        { onConflict: 'assignment_id,student_id' }
      );

      if (error) throw error;
      toast.success(
        activeStudentTask.assignment_type === 'cbt'
          ? `Quiz submitted & auto-graded: ${score} / ${activeStudentTask.max_score}`
          : 'Homework submitted successfully!'
      );
      setActiveStudentTask(null);
      await fetchAssignments();
    } catch (error: any) {
      toast.error(error.message || 'Submission failed');
    } finally {
      setSubmittingTask(false);
    }
  }

  const visibleAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (isStudent && studentSelf?.class_id && a.class_id !== studentSelf.class_id) return false;
      if (!isStudent && classFilter !== 'all' && String(a.class_id) !== classFilter) return false;
      if (typeFilter !== 'all' && a.assignment_type !== typeFilter) return false;
      return true;
    });
  }, [assignments, isStudent, studentSelf, classFilter, typeFilter]);

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Homework &amp; CBT Assignments</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isStaff
              ? 'Publish homework tasks or auto-graded objective quizzes and review student submissions.'
              : 'View class homework tasks, complete CBT quizzes, and track your grades.'}
          </p>
        </div>

        {isStaff && (
          <button
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] text-xs font-semibold whitespace-nowrap shrink-0 w-fit"
          >
            <Plus className="w-4 h-4" />
            Create Assignment
          </button>
        )}
      </header>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-[#1E293B] outline-none"
          >
            {sessionsList.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-[#1E293B] outline-none"
          >
            {['1st', '2nd', '3rd'].map((t) => (
              <option key={t} value={t}>
                {t} Term
              </option>
            ))}
          </select>

          {isStaff && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-[#1E293B] outline-none"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.class_name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          {(['all', 'homework', 'cbt'] as const).map((tp) => (
            <button
              key={tp}
              onClick={() => setTypeFilter(tp)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                typeFilter === tp ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-600'
              }`}
            >
              {tp === 'all' ? 'All Tasks' : tp === 'cbt' ? 'CBT Quizzes' : 'Homework'}
            </button>
          ))}
        </div>
      </div>

      {/* Assignments List */}
      {loading ? (
        <div className="h-48 flex items-center justify-center bg-white rounded-xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-[#1B4FD8]" />
        </div>
      ) : visibleAssignments.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-2">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-[#1E293B]">No Assignments Found</h2>
          <p className="text-xs text-slate-500">
            {isStaff
              ? 'Click "Create Assignment" to publish homework or an objective CBT quiz for your students.'
              : 'Your teachers have not posted any assignments for this term yet.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleAssignments.map((task) => {
            const sub = mySubmissions[task.id];
            return (
              <div key={task.id} className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-[#1B4FD8]">
                      {task.class?.class_name} · {task.subject?.subject_name}
                    </span>
                    <span className="font-mono tabular-nums">
                      {task.assignment_type === 'cbt' ? 'CBT Quiz' : 'Homework'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#1E293B]">{task.title}</h3>
                  {task.instructions && (
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{task.instructions}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums pt-1">
                    <span>Max: {task.max_score} pts</span>
                    {task.assignment_type === 'cbt' && (
                      <>
                        <span>·</span>
                        <span>{(task.questions || []).length} Questions</span>
                      </>
                    )}
                    {task.due_date && (
                      <>
                        <span>·</span>
                        <span>Due {new Date(task.due_date).toLocaleDateString()}</span>
                      </>
                    )}
                  </div>
                </div>

                {isStaff ? (
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
                    <button
                      onClick={() => openReviewModal(task)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-[#1E293B]"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Submissions &amp; Grading
                    </button>
                    <button
                      onClick={() => handleDeleteAssignment(task.id)}
                      title="Delete Assignment"
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    {sub ? (
                      <div className="text-xs tabular-nums">
                        <span className="font-semibold text-[#16A34A] flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {sub.status === 'Graded' && sub.score !== null && sub.score !== undefined
                            ? `Scored ${sub.score} / ${task.max_score}`
                            : 'Submitted'}
                        </span>
                        {sub.teacher_feedback && (
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                            Feedback: {sub.teacher_feedback}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-amber-600">Not submitted</span>
                    )}
                    <button
                      onClick={() => openStudentAttempt(task)}
                      className="px-3.5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {sub ? 'Review / Update' : task.assignment_type === 'cbt' ? 'Start CBT Quiz' : 'Submit Homework'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Assignment Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-base font-bold text-[#1E293B]">Create Homework or Objective CBT Quiz</h2>
              <button onClick={() => setIsCreateOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAssignment} className="p-6 space-y-4 overflow-y-auto">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, assignment_type: 'homework' })}
                  className={`flex-1 py-2 rounded-md text-xs font-semibold ${
                    form.assignment_type === 'homework' ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Written Homework
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, assignment_type: 'cbt' })}
                  className={`flex-1 py-2 rounded-md text-xs font-semibold ${
                    form.assignment_type === 'cbt' ? 'bg-white text-[#1E293B] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Auto-Graded Objective CBT Quiz
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Class</label>
                  <select
                    required
                    value={form.class_id}
                    onChange={(e) => setForm({ ...form, class_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.class_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                  <select
                    required
                    value={form.subject_id}
                    onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subject_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
                <input
                  required
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={form.assignment_type === 'cbt' ? 'e.g. Week 4 Quadratic Equations Test' : 'e.g. Essay on Renewable Energy'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date (Optional)</label>
                  <input
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                {form.assignment_type === 'homework' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Maximum Score</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={form.max_score}
                      onChange={(e) => setForm({ ...form, max_score: Number(e.target.value || 10) })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Instructions</label>
                <textarea
                  rows={2}
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  placeholder="Instructions for students..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>

              {form.assignment_type === 'cbt' && (
                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[#1E293B] uppercase tracking-wider">
                      Multiple-Choice Questions ({questions.length})
                    </h3>
                    <button
                      type="button"
                      onClick={addQuestionRow}
                      className="px-2.5 py-1 text-xs font-semibold text-[#1B4FD8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                    >
                      + Add Question
                    </button>
                  </div>

                  {questions.map((q, qIdx) => (
                    <div key={q.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1E293B]">Question {qIdx + 1}</span>
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] text-slate-500">Points:</label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={q.points}
                            onChange={(e) => {
                              const next = [...questions];
                              next[qIdx].points = Number(e.target.value || 1);
                              setQuestions(next);
                            }}
                            className="w-14 px-2 py-1 text-xs font-mono border border-slate-200 rounded bg-white"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={q.prompt}
                        onChange={(e) => {
                          const next = [...questions];
                          next[qIdx].prompt = e.target.value;
                          setQuestions(next);
                        }}
                        placeholder="Enter question prompt..."
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`correct-${q.id}`}
                              checked={q.correctIndex === oIdx}
                              onChange={() => {
                                const next = [...questions];
                                next[qIdx].correctIndex = oIdx;
                                setQuestions(next);
                              }}
                              title="Mark as correct option"
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const next = [...questions];
                                next[qIdx].options[oIdx] = e.target.value;
                                setQuestions(next);
                              }}
                              placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-60 flex items-center gap-1.5"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Publish Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff Submissions Review Modal */}
      {reviewAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">Submissions · {reviewAssignment.title}</h2>
                <p className="text-xs text-slate-500">
                  {reviewAssignment.class?.class_name} · Max Score: {reviewAssignment.max_score}
                </p>
              </div>
              <button onClick={() => setReviewAssignment(null)} className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-3">
              {loadingSubs ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[#1B4FD8]" />
                </div>
              ) : classRoster.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">No active students enrolled in this class.</p>
              ) : (
                classRoster.map((stu) => {
                  const sub = reviewSubs.find((s) => s.student_id === stu.id);
                  const draft = gradeDrafts[stu.id] || { score: '', feedback: '' };
                  return (
                    <div key={stu.id} className="p-4 border border-slate-200 rounded-xl space-y-2.5 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#1E293B]">
                            {stu.first_name} {stu.last_name}
                          </p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">{stu.admission_number}</p>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            sub?.status === 'Graded'
                              ? 'text-[#16A34A]'
                              : sub
                              ? 'text-[#1B4FD8]'
                              : 'text-slate-400'
                          }`}
                        >
                          {sub
                            ? sub.status === 'Graded'
                              ? `Graded (${sub.score}/${reviewAssignment.max_score})`
                              : 'Submitted (Awaiting Grade)'
                            : 'Not Submitted'}
                        </span>
                      </div>

                      {sub?.response_text && (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 whitespace-pre-wrap">
                          {sub.response_text}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="number"
                          min={0}
                          max={reviewAssignment.max_score}
                          placeholder={`Score / ${reviewAssignment.max_score}`}
                          value={draft.score}
                          onChange={(e) =>
                            setGradeDrafts({
                              ...gradeDrafts,
                              [stu.id]: { ...draft, score: e.target.value },
                            })
                          }
                          className="w-28 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                        />
                        <input
                          type="text"
                          placeholder="Teacher feedback..."
                          value={draft.feedback}
                          onChange={(e) =>
                            setGradeDrafts({
                              ...gradeDrafts,
                              [stu.id]: { ...draft, feedback: e.target.value },
                            })
                          }
                          className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveGrade(stu.id)}
                          className="px-3 py-1.5 bg-[#1B4FD8] text-white text-xs font-semibold rounded-lg hover:bg-[#1846C2] flex items-center gap-1"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          Save Grade
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Student Take CBT / Submit Homework Modal */}
      {activeStudentTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">{activeStudentTask.title}</h2>
                <p className="text-xs text-slate-500">
                  {activeStudentTask.subject?.subject_name} · Max Score: {activeStudentTask.max_score}
                </p>
              </div>
              <button onClick={() => setActiveStudentTask(null)} className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleStudentSubmit} className="p-6 space-y-4 overflow-y-auto">
              {activeStudentTask.instructions && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                  {activeStudentTask.instructions}
                </div>
              )}

              {activeStudentTask.assignment_type === 'cbt' ? (
                <div className="space-y-4">
                  {(activeStudentTask.questions || []).map((q, idx) => (
                    <div key={q.id} className="p-4 border border-slate-200 rounded-xl space-y-2.5">
                      <p className="text-sm font-semibold text-[#1E293B]">
                        {idx + 1}. {q.prompt} <span className="text-xs font-mono text-slate-400">({q.points} pts)</span>
                      </p>
                      <div className="space-y-1.5">
                        {q.options.map((opt, oIdx) => (
                          <label
                            key={oIdx}
                            className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                              cbtAnswers[q.id] === oIdx
                                ? 'bg-blue-50 border-[#1B4FD8] text-[#1E293B] font-semibold'
                                : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`ans-${q.id}`}
                              checked={cbtAnswers[q.id] === oIdx}
                              onChange={() => setCbtAnswers({ ...cbtAnswers, [q.id]: oIdx })}
                            />
                            <span>
                              {String.fromCharCode(65 + oIdx)}. {opt}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your Homework Response</label>
                  <textarea
                    required
                    rows={7}
                    value={homeworkText}
                    onChange={(e) => setHomeworkText(e.target.value)}
                    placeholder="Type your detailed homework answer here..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setActiveStudentTask(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTask}
                  className="px-5 py-2 text-xs font-semibold bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-60 flex items-center gap-1.5"
                >
                  {submittingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {activeStudentTask.assignment_type === 'cbt' ? 'Submit & Auto-Grade' : 'Submit Homework'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
