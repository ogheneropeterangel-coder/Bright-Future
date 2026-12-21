import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { 
  Printer, 
  Search, 
  Loader2, 
  School, 
  GraduationCap, 
  Calendar,
  User,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { Navigate } from 'react-router-dom';

export default function ExamPermits() {
  const { profile, settings } = useAuth();
  const canManage = profile?.role === 'admin' || profile?.role === 'exam_officer';

  if (!canManage && profile) {
    return <Navigate to="/teacher" replace />;
  }

  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchingStudents, setFetchingStudents] = useState(false);
  const [printingStudentId, setPrintingStudentId] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchClasses();
  }, []);

  async function fetchClasses() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .order('class_name');
      if (error) throw error;
      setClasses(data || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchStudents() {
    if (!selectedClass) {
      toast.error('Please select a class first');
      return;
    }
    setFetchingStudents(true);
    try {
      const { data, error } = await supabase
        .from('students')
        .select('*, class:classes(*)')
        .eq('class_id', selectedClass)
        .order('first_name');
      if (error) throw error;
      setStudents(data || []);
      if (data?.length === 0) {
        toast.info('No students found in this class');
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setFetchingStudents(false);
    }
  }

  const handlePrint = () => {
    setPrintingStudentId(null);
    setTimeout(() => window.print(), 100);
  };

  const handlePrintIndividual = (studentId: string) => {
    setPrintingStudentId(studentId);
    setTimeout(() => window.print(), 100);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Exam Permits</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Generate and print examination clearance permits · {settings?.current_term} Term · {settings?.current_session}
          </p>
        </div>
      </header>

      <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-wrap items-end gap-4 no-print">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Select Class</label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
          >
            <option value="">Select Class</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}
          </select>
        </div>
        <button
          onClick={fetchStudents}
          disabled={fetchingStudents || !selectedClass}
          className="px-5 py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors text-sm font-semibold flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {fetchingStudents ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          Load Students
        </button>
        {students.length > 0 && (
          <button
            onClick={handlePrint}
            className="px-5 py-2.5 bg-[#16A34A] text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Print All Permits
          </button>
        )}
      </div>

      {/* Permits Container */}
      <div className={`grid grid-cols-1 md:grid-cols-2 gap-6 print:block ${printingStudentId ? 'printing-single' : ''}`} ref={printRef}>
        {students.map((student) => (
          <div
            key={student.id}
            className={`bg-white border border-slate-300 rounded-xl overflow-hidden print:rounded-none print:border-slate-400 print:mb-6 print:break-inside-avoid relative group transition-colors hover:border-[#1B4FD8]/50 ${printingStudentId && printingStudentId !== student.id ? 'print:hidden' : ''}`}
          >
            {/* Top rule */}
            <div className="h-1 w-full bg-[#1B4FD8]" />

            {/* Print Individual Button - Only visible in UI */}
            <div className="absolute top-3 right-3 z-20 no-print opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={() => handlePrintIndividual(student.id)}
                className="bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-[#1B4FD8] hover:bg-[#1B4FD8] hover:text-white transition-colors flex items-center gap-1.5 font-semibold text-xs shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Permit
              </button>
            </div>

            {/* Header */}
            <div className="bg-[#1E293B] text-white px-5 py-4 flex items-center gap-3.5">
              <div className="w-12 h-12 bg-white rounded-lg flex items-center justify-center p-1.5 shrink-0">
                {settings?.school_logo_url ? (
                  <img src={settings.school_logo_url} alt="Logo" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                ) : (
                  <School className="w-7 h-7 text-[#1B4FD8]" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold tracking-tight truncate">{settings?.school_name || 'Bright Future College'}</h2>
                {settings?.school_motto && (
                  <p className="text-xs text-slate-300 truncate">{settings.school_motto}</p>
                )}
              </div>
              <div className="shrink-0">
                <span className="bg-[#1B4FD8] text-white px-2.5 py-1 rounded text-xs font-semibold">
                  Exam Permit
                </span>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-20 h-20 bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                  <User className="w-9 h-9" />
                </div>
                <div className="flex-1 space-y-3 min-w-0">
                  <div>
                    <p className="text-xs text-slate-500">Student Name</p>
                    <p className="text-lg font-bold text-[#1E293B] truncate">{student.first_name} {student.last_name}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500">Admission No</p>
                      <p className="font-semibold text-[#1E293B] font-mono tabular-nums">{student.admission_number}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Class</p>
                      <p className="font-semibold text-[#1E293B]">{student.class?.class_name}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 bg-[#1B4FD8]/10 rounded-lg flex items-center justify-center text-[#1B4FD8] shrink-0">
                    <Calendar className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="text-slate-500">Session</p>
                    <p className="font-semibold text-[#1E293B] tabular-nums">{settings?.current_session}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 bg-emerald-50 rounded-lg flex items-center justify-center text-[#16A34A] shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="text-slate-500">Term</p>
                    <p className="font-semibold text-[#1E293B]">{settings?.current_term} Term</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-between items-end text-xs">
              <div>
                <div className="w-28 h-6 border-b border-slate-400" />
                <span className="text-[11px] font-medium text-slate-500 block mt-1">Principal&apos;s Signature</span>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-500">Generated On</p>
                <p className="font-mono text-slate-700 tabular-nums">{new Date().toLocaleDateString()}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {students.length === 0 && !fetchingStudents && (
        <div className="bg-white p-12 rounded-xl border border-slate-200 flex flex-col items-center justify-center text-center space-y-3 no-print">
          <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1E293B]">No Students Loaded</h3>
            <p className="text-sm text-slate-500 max-w-xs mx-auto mt-1">Select a class and click &ldquo;Load Students&rdquo; to generate printable examination permits.</p>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body { background: white !important; }
          .no-print { display: none !important; }
          main { padding: 0 !important; margin: 0 !important; }
          .max-w-7xl { max-width: none !important; }
          .print\\:block { display: block !important; }
          .print\\:mb-6 { margin-bottom: 1.5rem !important; }
          .print\\:break-inside-avoid { break-inside: avoid !important; }
          .print\\:rounded-none { border-radius: 0 !important; }
          .print\\:border-slate-400 { border-color: #94a3b8 !important; }
          .printing-single .print\\:hidden { display: none !important; }
        }
      `}} />
    </div>
  );
}
