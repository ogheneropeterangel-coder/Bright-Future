import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { ShieldCheck, ShieldAlert, Search, Loader2, GraduationCap, ArrowLeft } from 'lucide-react';

interface VerifiedReportPayload {
  valid: boolean;
  reason?: string;
  school_name?: string;
  school_motto?: string;
  school_logo_url?: string | null;
  student_name?: string;
  admission_number?: string;
  class_name?: string;
  term?: string;
  session?: string;
  subject_count?: number;
  average_score?: number;
  status?: string;
  verified_at?: string;
}

export default function VerifyReport() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [adm, setAdm] = useState(searchParams.get('adm') || '');
  const [term, setTerm] = useState(searchParams.get('term') || '1st');
  const [session, setSession] = useState(searchParams.get('session') || '2025/2026');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifiedReportPayload | null>(null);

  useEffect(() => {
    const qAdm = searchParams.get('adm');
    const qTerm = searchParams.get('term');
    const qSession = searchParams.get('session');
    if (qAdm && qTerm && qSession) {
      setAdm(qAdm);
      setTerm(qTerm);
      setSession(qSession);
      runVerification(qAdm, qTerm, qSession);
    }
  }, [searchParams]);

  async function runVerification(admVal: string, termVal: string, sessionVal: string) {
    if (!admVal.trim()) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('verify_report_card', {
        p_admission_number: admVal.trim(),
        p_term: termVal.trim(),
        p_session: sessionVal.trim(),
      });
      if (error) throw error;
      setResult((data || { valid: false, reason: 'Unable to verify record.' }) as VerifiedReportPayload);
    } catch (err: any) {
      setResult({
        valid: false,
        reason: err?.message || 'Verification service unavailable. Please run the latest database schema.',
      });
    } finally {
      setLoading(false);
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adm.trim()) return;
    setSearchParams({ adm: adm.trim(), term, session });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1B4FD8] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Portal Login
          </Link>
          <span className="text-xs font-mono text-slate-400">OFFICIAL VERIFICATION</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#1B4FD8] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#1E293B] tracking-tight">Report Card Authenticity Check</h1>
              <p className="text-xs text-slate-500">Verify printed or PDF academic dossiers against school records.</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Admission Number</label>
              <input
                type="text"
                required
                value={adm}
                onChange={(e) => setAdm(e.target.value)}
                placeholder="e.g. ADM/2025/1234"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Term</label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm outline-none focus:border-[#1B4FD8]"
              >
                <option value="1st">1st Term</option>
                <option value="2nd">2nd Term</option>
                <option value="3rd">3rd Term</option>
                <option value="Annual">Annual</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Session</label>
              <input
                type="text"
                required
                value={session}
                onChange={(e) => setSession(e.target.value)}
                placeholder="2025/2026"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono outline-none focus:border-[#1B4FD8]"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 px-4 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Verify</span>
              </button>
            </div>
          </form>

          {loading && (
            <div className="py-8 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#1B4FD8]" />
              <p className="text-xs font-medium">Checking official academic archive...</p>
            </div>
          )}

          {!loading && result && (
            result.valid ? (
              <div className="p-5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-emerald-950">Authentic Academic Record</h2>
                    <p className="text-xs text-emerald-700">{result.school_name}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-white p-4 rounded-lg border border-emerald-200/80">
                  <div>
                    <p className="text-slate-400 font-medium">Student Name</p>
                    <p className="font-bold text-slate-900 mt-0.5">{result.student_name}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-medium">Admission No.</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">{result.admission_number}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-medium">Class</p>
                    <p className="font-semibold text-slate-800 mt-0.5">{result.class_name}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-medium">Period</p>
                    <p className="font-semibold text-slate-800 mt-0.5 tabular-nums">{result.term} · {result.session}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-medium">Subjects Graded</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">{result.subject_count}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-medium">Verified Average</p>
                    <p className="font-mono font-bold text-[#1B4FD8] mt-0.5 tabular-nums">{result.average_score}%</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-rose-950">Verification Unsuccessful</h2>
                  <p className="text-xs text-rose-700 mt-1 leading-relaxed">{result.reason || 'Record not found.'}</p>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
