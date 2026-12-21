import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import {
  Users,
  UserRound,
  School,
  TrendingUp,
  BarChart3,
  PieChart as PieChartIcon,
  Trophy,
  Loader2,
  Brain,
  Wallet,
  Receipt,
  Megaphone,
  Send,
  Trash2,
  Plus,
  X,
  GraduationCap
} from 'lucide-react';
import { GoogleGenAI, Type } from "@google/genai";
import { Toaster, toast } from 'sonner';
import { Announcement } from '../../types';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend
} from 'recharts';

export default function AdminDashboard() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    students: 0,
    activeStudents: 0,
    graduatedStudents: 0,
    teachers: 0,
    classes: 0,
    subjects: 0,
    expectedRevenue: 0,
    collectedRevenue: 0
  });
  const [outstandingStudents, setOutstandingStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [classData, setClassData] = useState<any[]>([]);
  const [performanceData, setPerformanceData] = useState<any[]>([]);
  const [topStudents, setTopStudents] = useState<any[]>([]);
  const [aiInsights, setAiInsights] = useState<Record<number, string>>({});
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: '',
    content: '',
    target_role: 'all' as 'all' | 'teacher' | 'student'
  });
  const [isPosting, setIsPosting] = useState(false);

  useEffect(() => {
    async function fetchStats() {
      try {
        const [
          studentsRes,
          teachersRes,
          classesRes,
          subjectsRes,
          classesDetailRes,
          standardsRes,
          feeRecordsRes,
          resultsRes,
          announcementsRes
        ] = await Promise.all([
          supabase.from('students').select('*', { count: 'exact', head: true }),
          supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'teacher'),
          supabase.from('classes').select('*', { count: 'exact', head: true }),
          supabase.from('subjects').select('*', { count: 'exact', head: true }),
          supabase.from('classes').select('id, class_name, students!class_id(id, first_name, last_name, admission_number)'),
          supabase.from('fee_standards').select('*').eq('term', settings?.current_term || '1st').eq('session', settings?.current_session || '2025/2026'),
          supabase.from('fee_records').select('*').eq('term', settings?.current_term || '1st').eq('session', settings?.current_session || '2025/2026'),
          supabase.from('results').select('*, students(first_name, last_name, class_id)'),
          supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(5)
        ]);

        const studentsCount = studentsRes.error ? 0 : (studentsRes.count || 0);
        const teachersCount = teachersRes.error ? 0 : (teachersRes.count || 0);
        const classesCount = classesRes.error ? 0 : (classesRes.count || 0);
        const subjectsCount = subjectsRes.error ? 0 : (subjectsRes.count || 0);
        const classes = classesDetailRes.error ? [] : (classesDetailRes.data || []);
        const standards = standardsRes.error ? [] : (standardsRes.data || []);
        const feeRecords = feeRecordsRes.error ? [] : (feeRecordsRes.data || []);
        const allResultsData = resultsRes.error ? [] : (resultsRes.data || []);
        const annData = announcementsRes.error ? [] : (announcementsRes.data || []);

        let expectedRevenue = 0;
        const outstandingList: any[] = [];

        if (classes && standards) {
          classes.forEach((clr: any) => {
            const standard = standards.find(s => s.class_id === clr.id);
            if (standard) {
              const studentsInClass = clr.students || [];
              const classFee = Number(standard.amount);
              expectedRevenue += studentsInClass.length * classFee;

              studentsInClass.forEach((student: any) => {
                const record = feeRecords?.find(r => r.student_id === student.id);
                const paid = record ? Number(record.amount_paid) : 0;
                const balance = classFee - paid;

                if (balance > 0) {
                  outstandingList.push({
                    id: student.id,
                    name: `${student.first_name} ${student.last_name}`,
                    class: clr.class_name,
                    total: classFee,
                    paid,
                    balance,
                    status: record?.status || 'Not Paid'
                  });
                }
              });
            }
          });
        }

        setOutstandingStudents(outstandingList.sort((a, b) => b.balance - a.balance).slice(0, 10));

        const collectedRevenue = feeRecords?.reduce((sum, r) => sum + Number(r.amount_paid), 0) || 0;

        let activeCount = 0;
        let graduatedCount = 0;

        const activeRes = await supabase.from('students').select('*', { count: 'exact', head: true }).neq('status', 'Graduated').neq('status', 'Withdrawn');
        const graduatedRes = await supabase.from('students').select('*', { count: 'exact', head: true }).eq('status', 'Graduated');

        if (activeRes.error) {
          activeCount = studentsCount;
          graduatedCount = 0;
        } else {
          activeCount = activeRes.count || 0;
          graduatedCount = graduatedRes.error ? 0 : (graduatedRes.count || 0);
        }

        setStats({
          students: studentsCount,
          activeStudents: activeCount,
          graduatedStudents: graduatedCount,
          teachers: teachersCount,
          classes: classesCount,
          subjects: subjectsCount,
          expectedRevenue,
          collectedRevenue
        });

        const scoreTotal = (r: any) =>
          (Number(r.assgnt1_score) || 0) +
          (Number(r.assgnt2_score) || 0) +
          (Number(r.ca1_score) || 0) +
          (Number(r.ca2_score) || 0) +
          (Number(r.exam_score) || 0);

        if (classes) {
          setClassData(classes.map((c: any) => ({
            name: c.class_name,
            students: c.students?.length || 0
          })));

          if (allResultsData) {
            const topStudentsList: any[] = [];
            classes.forEach((cls: any) => {
              const classResults = allResultsData.filter((r: any) => r.students && (r.students as any).class_id === cls.id);
              if (classResults.length > 0) {
                const studentScores: Record<number, any> = {};
                classResults.forEach((r: any) => {
                  const total = scoreTotal(r);
                  if (total > 0) {
                    if (!studentScores[r.student_id]) {
                      const studentData = r.students as any;
                      studentScores[r.student_id] = {
                        id: r.student_id,
                        name: `${studentData.first_name} ${studentData.last_name}`,
                        class: cls.class_name,
                        total: 0,
                        count: 0
                      };
                    }
                    studentScores[r.student_id].total += total;
                    studentScores[r.student_id].count += 1;
                  }
                });

                const top = Object.values(studentScores).sort((a: any, b: any) => b.total - a.total)[0];
                if (top) {
                  topStudentsList.push({
                    ...top,
                    average: (top as any).total / ((top as any).count || 1)
                  });
                }
              }
            });
            setTopStudents(topStudentsList);
          }
        }

        // Compute real grade distribution from database scores
        const buckets = [
          { range: '0-39', count: 0, fill: '#EF4444' },
          { range: '40-49', count: 0, fill: '#F97316' },
          { range: '50-59', count: 0, fill: '#EAB308' },
          { range: '60-69', count: 0, fill: '#22C55E' },
          { range: '70-100', count: 0, fill: '#1B4FD8' },
        ];
        allResultsData.forEach((r: any) => {
          const total = scoreTotal(r);
          if (total <= 0) return;
          if (total < 40) buckets[0].count++;
          else if (total < 50) buckets[1].count++;
          else if (total < 60) buckets[2].count++;
          else if (total < 70) buckets[3].count++;
          else buckets[4].count++;
        });
        setPerformanceData(buckets.filter(b => b.count > 0));

        setAnnouncements(annData || []);
      } catch (error) {
        console.error('Error fetching stats:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchStats();
  }, [settings]);

  async function generateInsight(student: any) {
    setAnalyzingId(student.id);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = "gemini-3.1-pro-preview";

      const prompt = `You are an expert Educational Analyst. Analyze the performance of a top-performing student:
      Student Name: ${student.name}
      Class: ${student.class}
      Total Aggregate Score: ${student.total.toFixed(1)}
      Average Score: ${student.average.toFixed(1)}

      Provide a brief (2-3 sentences) professional insight into their academic excellence and potential areas for further enrichment.`;

      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              insight: {
                type: Type.STRING,
                description: "A brief professional insight into the student's performance."
              }
            },
            required: ["insight"]
          }
        }
      });

      const text = result.text;
      if (text) {
        const parsed = JSON.parse(text);
        setAiInsights(prev => ({ ...prev, [student.id]: parsed.insight }));
      }
    } catch (error) {
      console.error('AI Insight Error:', error);
      setAiInsights(prev => ({ ...prev, [student.id]: "Consistent academic mastery across recorded subjects with strong overall average performance." }));
    } finally {
      setAnalyzingId(null);
    }
  }

  async function postAnnouncement() {
    if (!newAnnouncement.title || !newAnnouncement.content) {
      toast.error('Please fill in all fields');
      return;
    }

    setIsPosting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const { error } = await supabase
        .from('announcements')
        .insert({
          title: newAnnouncement.title,
          content: newAnnouncement.content,
          target_role: newAnnouncement.target_role,
          sender_id: user.id
        });

      if (error) throw error;

      toast.success('Announcement posted successfully');
      setNewAnnouncement({ title: '', content: '', target_role: 'all' });
      setIsAnnouncementModalOpen(false);

      const { data } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5);
      setAnnouncements(data || []);
    } catch (error: any) {
      toast.error('Error posting announcement: ' + error.message);
    } finally {
      setIsPosting(false);
    }
  }

  async function deleteAnnouncement(id: string) {
    try {
      const { error } = await supabase.from('announcements').delete().eq('id', id);
      if (error) throw error;
      setAnnouncements(announcements.filter(a => a.id !== id));
      toast.success('Announcement deleted');
    } catch {
      toast.error('Error deleting announcement');
    }
  }

  const academicCards = useMemo(() => [
    { label: 'Total Students', value: stats.students, icon: Users, iconCls: 'bg-blue-50 text-[#1B4FD8]' },
    { label: 'Active Students', value: stats.activeStudents, icon: Users, iconCls: 'bg-emerald-50 text-[#22C55E]' },
    { label: 'Graduated Alumni', value: stats.graduatedStudents, icon: GraduationCap, iconCls: 'bg-slate-100 text-[#1E293B]' },
    { label: 'Teachers', value: stats.teachers, icon: UserRound, iconCls: 'bg-blue-50 text-[#1B4FD8]' },
    { label: 'Classes', value: stats.classes, icon: School, iconCls: 'bg-slate-100 text-[#1E293B]' },
  ], [stats.students, stats.activeStudents, stats.graduatedStudents, stats.teachers, stats.classes]);

  const financialCards = useMemo(() => [
    { label: 'Expected Revenue', value: `₦${(stats.expectedRevenue || 0).toLocaleString()}`, icon: Receipt, iconCls: 'bg-slate-100 text-[#1E293B]' },
    { label: 'Collected Revenue', value: `₦${(stats.collectedRevenue || 0).toLocaleString()}`, icon: Wallet, iconCls: 'bg-emerald-50 text-[#22C55E]' },
    { label: 'Outstanding Fees', value: `₦${Math.max(0, (stats.expectedRevenue || 0) - (stats.collectedRevenue || 0)).toLocaleString()}`, icon: TrendingUp, iconCls: 'bg-rose-50 text-rose-600' },
    { label: 'Collection Rate', value: `${stats.expectedRevenue > 0 ? Math.round((stats.collectedRevenue / stats.expectedRevenue) * 100) : 0}%`, icon: BarChart3, iconCls: 'bg-blue-50 text-[#1B4FD8]' },
  ], [stats.expectedRevenue, stats.collectedRevenue]);

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="space-y-6 pb-12">
      <Toaster position="top-right" />

      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Administrative Overview</h1>
          <p className="text-sm text-slate-500 mt-1">
            Enrollment metrics, revenue collection, and class performance for {settings?.current_term || '1st'} Term.
          </p>
        </div>
        <button
          onClick={() => setIsAnnouncementModalOpen(true)}
          className="px-4 py-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Announcement</span>
        </button>
      </header>

      {/* Academic KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {academicCards.map((card) => (
          <div key={card.label} className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-3.5">
            <div className={`${card.iconCls} w-10 h-10 rounded-lg flex items-center justify-center shrink-0`}>
              <card.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">{card.label}</p>
              <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">{card.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {financialCards.map((card) => (
          <div key={card.label} className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-3.5">
            <div className={`${card.iconCls} w-10 h-10 rounded-lg flex items-center justify-center shrink-0`}>
              <card.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">{card.label}</p>
              <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">{card.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">Student Distribution</h2>
              <p className="text-xs text-slate-500">Enrolled students per class</p>
            </div>
            <BarChart3 className="w-4 h-4 text-slate-400" />
          </div>
          <div className="h-[260px] w-full">
            {classData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} />
                  <Tooltip
                    cursor={{ fill: '#F8FAFC' }}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', boxShadow: '0 4px 12px rgba(15,23,42,0.06)' }}
                  />
                  <Bar dataKey="students" fill="#1B4FD8" radius={[6, 6, 0, 0]} barSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No classes created yet.
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">Grade Distribution</h2>
              <p className="text-xs text-slate-500">Recorded score brackets across all subjects</p>
            </div>
            <PieChartIcon className="w-4 h-4 text-slate-400" />
          </div>
          <div className="h-[260px] w-full">
            {performanceData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={performanceData}
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={92}
                    paddingAngle={4}
                    dataKey="count"
                    nameKey="range"
                  >
                    {performanceData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', boxShadow: '0 4px 12px rgba(15,23,42,0.06)' }}
                  />
                  <Legend verticalAlign="bottom" height={32} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No student scores recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Performers */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#1E293B]">Class Top Performers</h2>
            <p className="text-xs text-slate-500">Highest average students per class with optional performance summaries.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {topStudents.map((student, index) => (
            <div
              key={student.id}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 bg-blue-50 text-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0 font-bold">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>Rank #{index + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#1B4FD8]">{student.class}</span>
                    </div>
                    <h3 className="text-base font-bold text-[#1E293B] truncate">{student.name}</h3>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums">{student.average.toFixed(1)}%</p>
                  <p className="text-[11px] text-slate-500">Average</p>
                </div>
              </div>

              {aiInsights[student.id] ? (
                <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed flex items-start gap-2.5">
                  <Brain className="w-4 h-4 text-[#1B4FD8] shrink-0 mt-0.5" />
                  <p>{aiInsights[student.id]}</p>
                </div>
              ) : (
                <button
                  onClick={() => generateInsight(student)}
                  disabled={analyzingId === student.id}
                  className="w-full py-2 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#1E293B] rounded-lg font-semibold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {analyzingId === student.id ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B4FD8]" />
                      <span>Generating Summary...</span>
                    </>
                  ) : (
                    <>
                      <Brain className="w-3.5 h-3.5 text-[#1B4FD8]" />
                      <span>Generate Performance Insight</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
          {topStudents.length === 0 && (
            <div className="col-span-full bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-sm text-slate-500">
              No student scores recorded yet to display class leaders.
            </div>
          )}
        </div>
      </section>

      {/* Financial Balances & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">Outstanding Fee Balances</h2>
              <p className="text-xs text-slate-500">Top unpaid student balances for the current term</p>
            </div>
            <button
              onClick={() => navigate('/admin/fees')}
              className="text-xs font-semibold text-[#1B4FD8] hover:underline"
            >
              View All
            </button>
          </div>

          {outstandingStudents.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-xs">
                    <th className="py-2.5 font-semibold">Student</th>
                    <th className="py-2.5 font-semibold">Class</th>
                    <th className="py-2.5 font-semibold">Status</th>
                    <th className="py-2.5 font-semibold text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outstandingStudents.map((student) => (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="py-3 font-semibold text-[#1E293B]">{student.name}</td>
                      <td className="py-3 text-slate-600 text-xs">{student.class}</td>
                      <td className="py-3">
                        <span className={`text-xs font-semibold ${student.status === 'Partial' ? 'text-amber-600' : 'text-rose-600'}`}>
                          {student.status}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono font-bold text-[#1E293B]">
                        ₦{student.balance.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-slate-500 text-sm text-center py-10">All students have cleared their fees for this term.</p>
          )}
        </div>

        <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <h2 className="text-base font-bold text-[#1E293B]">Quick Actions</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => navigate('/admin/students')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Manage Students</p>
              <p className="text-xs text-slate-500 mt-1">Enroll and update records</p>
            </button>
            <button
              onClick={() => navigate('/admin/teachers')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Manage Teachers</p>
              <p className="text-xs text-slate-500 mt-1">Assign classes and subjects</p>
            </button>
            <button
              onClick={() => navigate('/admin/results')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Report Cards</p>
              <p className="text-xs text-slate-500 mt-1">View and print results</p>
            </button>
            <button
              onClick={() => navigate('/admin/permits')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Exam Permits</p>
              <p className="text-xs text-slate-500 mt-1">Generate clearance passes</p>
            </button>
          </div>
        </div>
      </div>

      {/* Announcements Section */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden" id="announcements">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div>
            <h2 className="text-base font-bold text-[#1E293B]">School Announcements</h2>
            <p className="text-xs text-slate-500">Broadcast notices to teachers and students</p>
          </div>
          <button
            onClick={() => setIsAnnouncementModalOpen(true)}
            className="px-3.5 py-2 bg-[#1E293B] hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Post Notice</span>
          </button>
        </div>

        <div className="p-6">
          {announcements.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-4 rounded-lg border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-slate-500 flex items-center gap-2">
                      <span className="font-semibold text-[#1B4FD8] capitalize">Audience: {ann.target_role}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{new Date(ann.created_at).toLocaleDateString()}</span>
                    </div>
                    <button
                      onClick={() => deleteAnnouncement(ann.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                      title="Delete Announcement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <h3 className="font-semibold text-sm text-[#1E293B]">{ann.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">{ann.content}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 border border-dashed border-slate-200 rounded-lg">
              <Megaphone className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">No announcements posted yet.</p>
            </div>
          )}
        </div>
      </section>

      {/* Announcements Modal */}
      {isAnnouncementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-base font-bold text-[#1E293B]">Post Announcement</h2>
              <button
                onClick={() => setIsAnnouncementModalOpen(false)}
                className="p-1.5 hover:bg-slate-200 rounded-lg transition-colors text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Title</label>
                <input
                  type="text"
                  value={newAnnouncement.title}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, title: e.target.value })}
                  placeholder="e.g., Mid-Term Break Schedule"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none text-sm text-[#1E293B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Target Audience</label>
                <select
                  value={newAnnouncement.target_role}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, target_role: e.target.value as any })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none text-sm text-[#1E293B]"
                >
                  <option value="all">Everyone (Teachers & Students)</option>
                  <option value="teacher">Teachers Only</option>
                  <option value="student">Students Only</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Message</label>
                <textarea
                  rows={4}
                  value={newAnnouncement.content}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, content: e.target.value })}
                  placeholder="Write your announcement..."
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
                <span>Publish Notice</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
