import React, { useEffect, useState, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import {
  Users,
  BookOpen,
  School,
  TrendingUp,
  ClipboardList,
  Megaphone,
  Send,
  X,
  Loader2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AIHomeworkHelper from '../../components/AIHomeworkHelper';
import { Toaster, toast } from 'sonner';
import { Announcement } from '../../types';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';

export default function TeacherDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    myClasses: 0,
    mySubjects: 0,
    totalStudents: 0,
  });
  const [classDetails, setClassDetails] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [recentScores, setRecentScores] = useState<any[]>([]);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: '',
    content: '',
    target_class_id: 'all' as string
  });
  const [isPosting, setIsPosting] = useState(false);

  useEffect(() => {
    async function fetchStats() {
      if (!profile) return;

      try {
        setLoading(true);
        const [
          { data: directClasses },
          { data: pivotClasses },
          { data: studentClasses },
          { data: teacherSubjectsData },
          { data: teacherSubjectsStats },
          { data: annData },
          { data: settingsData }
        ] = await Promise.all([
          supabase.from('classes').select('id, class_name').eq('teacher_id', profile.id),
          supabase.from('teacher_classes').select('class_id, classes!class_id(id, class_name)').eq('teacher_id', profile.id),
          supabase.from('students').select('class_id, classes!class_id(id, class_name)').eq('teacher_id', profile.id),
          supabase.from('teacher_subjects').select('subject_id').eq('teacher_id', profile.id),
          supabase.from('teacher_subjects').select('*, subjects(id, subject_name)').eq('teacher_id', profile.id),
          supabase.from('announcements').select('*').or(`target_role.eq.all,target_role.eq.teacher,sender_id.eq.${profile.id}`).order('created_at', { ascending: false }).limit(5),
          supabase.from('settings').select('*').single()
        ]);

        const teacherSubjectIds = teacherSubjectsData?.map(ts => ts.subject_id) || [];

        const directData = directClasses || [];
        const pivotData = pivotClasses?.map(p => p.classes).filter(Boolean) as any[] || [];
        const studentClassData = studentClasses?.map(s => s.classes).filter(Boolean) as any[] || [];

        const combinedInitialClasses = [...directData, ...pivotData, ...studentClassData];

        const [subjectClassesData, classSubjectsDataResponse, studentsInClassesResponse] = await Promise.all([
          teacherSubjectIds.length > 0
            ? supabase.from('class_subjects').select('class_id, classes!class_id(id, class_name)').in('subject_id', teacherSubjectIds)
            : Promise.resolve({ data: [] }),
          supabase.from('class_subjects').select('*, subjects(id, subject_name)'),
          supabase
            .from('students')
            .select('*')
            .neq('status', 'Graduated')
            .neq('status', 'Withdrawn')
            .order('last_name')
        ]);

        const subjectClasses = (subjectClassesData as any).data?.map((cs: any) => cs.classes).filter(Boolean) || [];
        const allClassData = Array.from(
          new Map([...combinedInitialClasses, ...subjectClasses].map(c => [c.id, c])).values()
        );
        const classIds = allClassData.map(c => c.id);

        let recentScoresFiltered: any[] = [];
        if (classIds.length > 0) {
          let scoresQuery = supabase
            .from('results')
            .select('*, students(first_name, last_name), subjects(subject_name)')
            .in('class_id', classIds)
            .order('created_at', { ascending: false })
            .limit(5);

          if (settingsData?.current_term) {
            scoresQuery = scoresQuery.eq('term', settingsData.current_term);
          }
          if (settingsData?.current_session) {
            scoresQuery = scoresQuery.eq('session', settingsData.current_session);
          }

          const { data: scopedScores } = await scoresQuery;
          recentScoresFiltered = scopedScores || [];
        }

        const allStudents = ((studentsInClassesResponse as any).data || []).filter(
          (s: any) => !s.status || s.status === 'Active'
        );
        const myStudents = allStudents.filter((s: any) => classIds.includes(s.class_id) || s.teacher_id === profile.id);

        setRecentScores(recentScoresFiltered);
        setAnnouncements(annData || []);

        const classSubjectsData = (classSubjectsDataResponse as any).data || [];

        const details = allClassData.map(cls => {
          const studentsInThisClass = myStudents.filter((s: any) => s.class_id === cls.id);
          const isClassTeacher = directData.some(d => d.id === cls.id);

          let subjectsInThisClass: string[] = [];
          const teacherAssignedSubjects = (teacherSubjectsStats || []).map(ts => {
            const sub = Array.isArray(ts.subjects) ? ts.subjects[0] : ts.subjects;
            return sub?.subject_name;
          }).filter(Boolean) || [];

          if (isClassTeacher) {
            subjectsInThisClass = classSubjectsData
              .filter((cs: any) => cs.class_id === cls.id)
              .map((cs: any) => {
                const sub = Array.isArray(cs.subjects) ? cs.subjects[0] : cs.subjects;
                return sub?.subject_name;
              })
              .filter(Boolean) || [];

            if (subjectsInThisClass.length === 0 && teacherAssignedSubjects.length > 0) {
              subjectsInThisClass = teacherAssignedSubjects;
            }
          } else {
            subjectsInThisClass = classSubjectsData
              .filter((cs: any) => cs.class_id === cls.id && teacherSubjectIds.includes(cs.subject_id))
              .map((cs: any) => {
                const sub = Array.isArray(cs.subjects) ? cs.subjects[0] : cs.subjects;
                return sub?.subject_name;
              })
              .filter(Boolean) || [];

            if (subjectsInThisClass.length === 0 && teacherAssignedSubjects.length > 0) {
              subjectsInThisClass = teacherAssignedSubjects;
            }
          }

          return {
            ...cls,
            students: studentsInThisClass,
            subjects: subjectsInThisClass,
            isClassTeacher
          };
        });

        const allUniqueSubjects = new Set<string>();
        details.forEach(d => {
          d.subjects.forEach((s: string) => allUniqueSubjects.add(s));
        });

        setClassDetails(details);
        setStats({
          myClasses: classIds.length,
          mySubjects: allUniqueSubjects.size,
          totalStudents: myStudents.length,
        });
      } catch (error) {
        console.error('Error fetching stats:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchStats();
  }, [profile]);

  async function postAnnouncement() {
    if (!newAnnouncement.title || !newAnnouncement.content) {
      toast.error('Please fill in all fields');
      return;
    }

    setIsPosting(true);
    try {
      const { error } = await supabase
        .from('announcements')
        .insert({
          title: newAnnouncement.title,
          content: newAnnouncement.content,
          target_role: 'student',
          target_class_id: newAnnouncement.target_class_id === 'all' ? null : Number(newAnnouncement.target_class_id),
          sender_id: profile?.id
        });

      if (error) throw error;

      toast.success('Announcement posted to students');
      setNewAnnouncement({ title: '', content: '', target_class_id: 'all' });
      setIsAnnouncementModalOpen(false);

      const { data } = await supabase
        .from('announcements')
        .select('*')
        .or(`target_role.eq.all,target_role.eq.teacher,sender_id.eq.${profile?.id}`)
        .order('created_at', { ascending: false })
        .limit(5);
      setAnnouncements(data || []);
    } catch (error: any) {
      toast.error('Error: ' + error.message);
    } finally {
      setIsPosting(false);
    }
  }

  const cards = useMemo(() => [
    { label: 'Assigned Classes', value: stats.myClasses, icon: School, iconCls: 'bg-emerald-50 text-[#22C55E]' },
    { label: 'Subjects Taught', value: stats.mySubjects, icon: BookOpen, iconCls: 'bg-blue-50 text-[#1B4FD8]' },
    { label: 'Total Students', value: stats.totalStudents, icon: Users, iconCls: 'bg-slate-100 text-[#1E293B]' },
  ], [stats.myClasses, stats.mySubjects, stats.totalStudents]);

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="space-y-6 pb-12">
      <Toaster position="top-right" />

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Welcome, {profile?.name}</h1>
          <p className="text-sm text-slate-500 mt-1">Manage your classes, daily attendance, and student scores.</p>
        </div>
        <button
          onClick={() => setIsAnnouncementModalOpen(true)}
          className="px-4 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg font-semibold text-sm flex items-center gap-2 transition-colors self-start sm:self-auto"
        >
          <Megaphone className="w-4 h-4" />
          <span>Notify Students</span>
        </button>
      </header>

      {/* Announcements */}
      {announcements.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-[#1E293B]">Recent Announcements</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {announcements.map((ann) => (
              <div key={ann.id} className="bg-white p-4 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="capitalize font-medium text-[#1B4FD8]">
                    {ann.target_role === 'student' ? 'Students' : ann.target_role === 'teacher' ? 'Staff' : 'All'}
                  </span>
                  <span className="font-mono tabular-nums">{new Date(ann.created_at).toLocaleDateString()}</span>
                </div>
                <h3 className="font-semibold text-sm text-[#1E293B] line-clamp-1">{ann.title}</h3>
                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{ann.content}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {cards.map((card) => (
          <div key={card.label} className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
            <div className={`${card.iconCls} w-10 h-10 rounded-lg flex items-center justify-center shrink-0`}>
              <card.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">{card.label}</p>
              <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">{card.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <h2 className="text-base font-bold text-[#1E293B]">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            onClick={() => navigate('/teacher/scores')}
            className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200 flex items-start gap-3"
          >
            <div className="w-9 h-9 bg-blue-50 text-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-sm text-[#1E293B]">Enter Scores</p>
              <p className="text-xs text-slate-500 mt-0.5">Record assignments, tests, and exam marks</p>
            </div>
          </button>

          <button
            onClick={() => navigate('/teacher/students')}
            className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200 flex items-start gap-3"
          >
            <div className="w-9 h-9 bg-emerald-50 text-[#22C55E] rounded-lg flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-sm text-[#1E293B]">My Students</p>
              <p className="text-xs text-slate-500 mt-0.5">View rosters in assigned classes</p>
            </div>
          </button>

          <button
            onClick={() => navigate('/teacher/results')}
            className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200 flex items-start gap-3"
          >
            <div className="w-9 h-9 bg-slate-200/70 text-[#1E293B] rounded-lg flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-sm text-[#1E293B]">View Report Cards</p>
              <p className="text-xs text-slate-500 mt-0.5">Inspect class performance reports</p>
            </div>
          </button>
        </div>
      </div>

      {/* Recent Scores Table */}
      {recentScores.length > 0 && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <h2 className="text-base font-bold text-[#1E293B]">Recent Scores Entered</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs font-semibold text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 pr-4">Student</th>
                  <th className="py-2.5 pr-4">Subject</th>
                  <th className="py-2.5 px-2 text-center">Ass 1</th>
                  <th className="py-2.5 px-2 text-center">Ass 2</th>
                  <th className="py-2.5 px-2 text-center">1st Test</th>
                  <th className="py-2.5 px-2 text-center">2nd Test</th>
                  <th className="py-2.5 px-2 text-center">Exam</th>
                  <th className="py-2.5 pl-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentScores.map((score) => {
                  const scoreTotal =
                    Number(score.assgnt1_score || 0) +
                    Number(score.assgnt2_score || 0) +
                    Number(score.ca1_score || 0) +
                    Number(score.ca2_score || 0) +
                    Number(score.exam_score || 0);
                  return (
                    <tr key={score.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 font-semibold text-[#1E293B]">
                        {score.students?.first_name} {score.students?.last_name}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{score.subjects?.subject_name}</td>
                      <td className="py-3 px-2 text-center font-mono text-slate-600">{score.assgnt1_score || 0}</td>
                      <td className="py-3 px-2 text-center font-mono text-slate-600">{score.assgnt2_score || 0}</td>
                      <td className="py-3 px-2 text-center font-mono text-slate-600">{score.ca1_score}</td>
                      <td className="py-3 px-2 text-center font-mono text-slate-600">{score.ca2_score}</td>
                      <td className="py-3 px-2 text-center font-mono text-slate-600">{score.exam_score}</td>
                      <td className="py-3 pl-2 text-right font-mono font-bold text-[#1B4FD8]">{scoreTotal}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Assigned Classes Overview */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#1E293B]">My Classes</h2>
          <span className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            {classDetails.length} Classes
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {classDetails.map((cls) => (
            <div key={cls.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
              <div className="px-6 py-4 bg-[#1E293B] text-white flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold">{cls.class_name}</h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {cls.isClassTeacher ? 'Class Teacher' : 'Subject Teacher'} · {cls.subjects.slice(0, 3).join(', ')}
                    {cls.subjects.length > 3 ? ` +${cls.subjects.length - 3}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold font-mono tabular-nums">{cls.students.length}</p>
                  <p className="text-[11px] text-slate-300">Students</p>
                </div>
              </div>

              <div className="p-5 flex-1 max-h-[260px] overflow-y-auto">
                {cls.students.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {cls.students.map((student: any) => (
                      <div key={student.id} className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50">
                        <p className="text-xs font-semibold text-[#1E293B] truncate">
                          {student.first_name} {student.last_name}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">{student.admission_number}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-8 text-center text-xs text-slate-400">No students enrolled in this class yet.</p>
                )}
              </div>

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
                <button
                  onClick={() => navigate('/teacher/scores', { state: { classId: cls.id } })}
                  className="text-xs font-semibold text-[#1B4FD8] hover:underline flex items-center gap-1.5"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Manage Scores</span>
                </button>
                <button
                  onClick={() => navigate('/teacher/results', { state: { classId: cls.id } })}
                  className="text-xs font-semibold text-slate-600 hover:text-[#1E293B] flex items-center gap-1.5"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>View Reports</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <AIHomeworkHelper />

      {/* Announcement Modal */}
      {isAnnouncementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-base font-bold text-[#1E293B]">Notify Students</h2>
              <button
                onClick={() => setIsAnnouncementModalOpen(false)}
                className="p-1.5 hover:bg-slate-200 rounded-lg transition-colors text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Target Class</label>
                <select
                  value={newAnnouncement.target_class_id}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, target_class_id: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none text-sm text-[#1E293B]"
                >
                  <option value="all">All My Students</option>
                  {classDetails.map(cls => (
                    <option key={cls.id} value={cls.id}>{cls.class_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Heading</label>
                <input
                  type="text"
                  value={newAnnouncement.title}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, title: e.target.value })}
                  placeholder="e.g., Homework Reminder"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none text-sm text-[#1E293B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Message</label>
                <textarea
                  rows={4}
                  value={newAnnouncement.content}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, content: e.target.value })}
                  placeholder="Write your notice..."
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none text-sm text-[#1E293B] resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button
                onClick={() => setIsAnnouncementModalOpen(false)}
                className="px-4 py-2 bg-white text-slate-600 rounded-lg font-semibold text-xs border border-slate-300 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={postAnnouncement}
                disabled={isPosting}
                className="px-5 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg font-semibold text-xs flex items-center gap-2 transition-colors disabled:opacity-70"
              >
                {isPosting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send Notice</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
