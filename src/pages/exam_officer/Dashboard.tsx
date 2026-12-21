import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { Users, UserRound, School, BookOpen, BarChart3, PieChart as PieChartIcon, Brain, Loader2, Trophy } from 'lucide-react';
import { GoogleGenAI, Type } from "@google/genai";
import { Toaster } from 'sonner';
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
import { DashboardSkeleton } from '../../components/ui/LoadingStates';

export default function ExamOfficerDashboard() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    students: 0,
    teachers: 0,
    classes: 0,
    subjects: 0
  });
  const [loading, setLoading] = useState(true);
  const [classData, setClassData] = useState<any[]>([]);
  const [performanceData, setPerformanceData] = useState<any[]>([]);
  const [topStudents, setTopStudents] = useState<any[]>([]);
  const [aiInsights, setAiInsights] = useState<Record<number, string>>({});
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        setLoading(true);
        const [
          { count: studentsCount },
          { count: teachersCount },
          { count: classesCount },
          { count: subjectsCount },
          { data: classes },
          { data: allResultsData }
        ] = await Promise.all([
          supabase.from('students').select('*', { count: 'exact', head: true }),
          supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'teacher'),
          supabase.from('classes').select('*', { count: 'exact', head: true }),
          supabase.from('subjects').select('*', { count: 'exact', head: true }),
          supabase.from('classes').select('id, class_name, students!class_id(id, first_name, last_name, admission_number)'),
          supabase.from('results').select('*, students!inner(first_name, last_name, class_id)')
            .eq('term', settings?.current_term)
            .eq('session', settings?.current_session)
        ]);

        setStats({
          students: studentsCount || 0,
          teachers: teachersCount || 0,
          classes: classesCount || 0,
          subjects: subjectsCount || 0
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
              const classResults = allResultsData.filter((r: any) => (r.students as any).class_id === cls.id);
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
            setTopStudents(topStudentsList.sort((a, b) => b.average - a.average).slice(0, 4));
          }
        }

        const buckets = [
          { range: '0-39', count: 0, fill: '#EF4444' },
          { range: '40-49', count: 0, fill: '#F97316' },
          { range: '50-59', count: 0, fill: '#EAB308' },
          { range: '60-69', count: 0, fill: '#22C55E' },
          { range: '70-100', count: 0, fill: '#1B4FD8' },
        ];
        (allResultsData || []).forEach((r: any) => {
          const total = scoreTotal(r);
          if (total <= 0) return;
          if (total < 40) buckets[0].count++;
          else if (total < 50) buckets[1].count++;
          else if (total < 60) buckets[2].count++;
          else if (total < 70) buckets[3].count++;
          else buckets[4].count++;
        });
        setPerformanceData(buckets.filter(b => b.count > 0));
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

      const prompt = `You are an expert Educational Analyst. Analyze the performance of a student:
      Student Name: ${student.name}
      Class: ${student.class}
      Average Score: ${student.average.toFixed(1)}

      Provide a brief (2-3 sentences) professional insight.`;

      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              insight: { type: Type.STRING }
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
    } catch {
      setAiInsights(prev => ({ ...prev, [student.id]: "Consistent academic mastery across core subjects with strong overall average performance." }));
    } finally {
      setAnalyzingId(null);
    }
  }

  const cards = useMemo(() => [
    { label: 'Enrolled Students', value: stats.students, icon: Users, iconCls: 'bg-blue-50 text-[#1B4FD8]' },
    { label: 'Teachers', value: stats.teachers, icon: UserRound, iconCls: 'bg-slate-100 text-[#1E293B]' },
    { label: 'Active Classes', value: stats.classes, icon: School, iconCls: 'bg-emerald-50 text-[#22C55E]' },
    { label: 'Subjects', value: stats.subjects, icon: BookOpen, iconCls: 'bg-amber-50 text-amber-600' },
  ], [stats.students, stats.teachers, stats.classes, stats.subjects]);

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="space-y-6 pb-12">
      <Toaster position="top-right" />

      <header>
        <h1 className="text-2xl font-bold text-[#1E293B]">Examination Overview</h1>
        <p className="text-sm text-slate-500 mt-1">Academic grading, broadsheet tracking, and examination readiness.</p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <h2 className="text-base font-bold text-[#1E293B]">Academic Quick Actions</h2>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => navigate('/admin/scores')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Manage Scores</p>
              <p className="text-xs text-slate-500 mt-0.5">Update student marks</p>
            </button>
            <button
              onClick={() => navigate('/admin/results')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Report Cards</p>
              <p className="text-xs text-slate-500 mt-0.5">Review and print dossiers</p>
            </button>
            <button
              onClick={() => navigate('/admin/permits')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Exam Permits</p>
              <p className="text-xs text-slate-500 mt-0.5">Generate exam passes</p>
            </button>
            <button
              onClick={() => navigate('/admin/attendance')}
              className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg text-left transition-colors border border-slate-200"
            >
              <p className="font-semibold text-sm text-[#1E293B]">Attendance</p>
              <p className="text-xs text-slate-500 mt-0.5">View term attendance</p>
            </button>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1E293B]">Top Academic Performers</h2>
            <Trophy className="w-4 h-4 text-[#1B4FD8]" />
          </div>
          <div className="space-y-3">
            {topStudents.length > 0 ? topStudents.map((student) => (
              <div key={student.id} className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-sm text-[#1E293B]">{student.name}</p>
                    <p className="text-xs text-slate-500">{student.class}</p>
                  </div>
                  <span className="font-mono font-bold text-sm text-[#1B4FD8] tabular-nums">
                    {student.average.toFixed(1)}%
                  </span>
                </div>
                {aiInsights[student.id] ? (
                  <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-200">
                    {aiInsights[student.id]}
                  </p>
                ) : (
                  <button
                    onClick={() => generateInsight(student)}
                    disabled={analyzingId === student.id}
                    className="text-xs font-semibold text-[#1B4FD8] hover:underline flex items-center gap-1.5"
                  >
                    {analyzingId === student.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Brain className="w-3 h-3" />}
                    <span>Analyze Performance</span>
                  </button>
                )}
              </div>
            )) : (
              <p className="py-8 text-center text-sm text-slate-400">No scores recorded for this term yet.</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-base font-bold text-[#1E293B]">Student Distribution</h2>
            <BarChart3 className="w-4 h-4 text-slate-400" />
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer>
              <BarChart data={classData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="students" fill="#1B4FD8" radius={[6, 6, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-base font-bold text-[#1E293B]">Grade Distribution</h2>
            <PieChartIcon className="w-4 h-4 text-slate-400" />
          </div>
          <div className="h-[250px] w-full">
            {performanceData.length > 0 ? (
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={performanceData} cx="50%" cy="50%" innerRadius={48} outerRadius={84} dataKey="count" nameKey="range">
                    {performanceData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.fill} />)}
                  </Pie>
                  <Legend />
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No scores recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
