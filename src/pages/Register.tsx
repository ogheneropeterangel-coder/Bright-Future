import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { GraduationCap, Mail, Lock, User, Loader2, Eye, EyeOff, ShieldAlert } from 'lucide-react';
import { Toaster, toast } from 'sonner';

export default function Register() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [bootstrapAllowed, setBootstrapAllowed] = useState(false);
  const [schoolName, setSchoolName] = useState('Bright Future College');
  const navigate = useNavigate();

  React.useEffect(() => {
    initializePage();
  }, []);

  async function initializePage() {
    setCheckingSetup(true);
    try {
      const [{ data: settingsData }, { count, error: countError }] = await Promise.all([
        supabase.from('settings').select('school_name').single(),
        supabase.from('profiles').select('id', { count: 'exact', head: true })
      ]);
      if (settingsData?.school_name) {
        setSchoolName(settingsData.school_name);
      }
      // Allow self-registration ONLY for initial system bootstrap (0 existing profiles)
      setBootstrapAllowed(!countError && count === 0);
    } catch {
      setBootstrapAllowed(false);
    } finally {
      setCheckingSetup(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!bootstrapAllowed) {
      toast.error('Self-registration is closed. Contact your administrator.');
      return;
    }
    setLoading(true);

    try {
      const { count } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true });

      if (count !== 0) {
        setBootstrapAllowed(false);
        toast.error('An administrator already exists. Please sign in.');
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { name, role: 'admin' },
        },
      });

      if (error) throw error;

      if (data.user) {
        toast.success('Initial Administrator account created. Please sign in.');
        navigate('/login');
      }
    } catch (error: any) {
      console.error('Registration error:', error);
      if (error.message?.includes('already registered')) {
        toast.error('This email is already registered. Please try signing in.');
      } else {
        toast.error(error.message || 'Failed to register');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
      <Toaster position="top-right" />
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <div className="flex flex-col items-center mb-6 text-center">
          <div className="w-12 h-12 bg-[#1B4FD8] rounded-xl flex items-center justify-center mb-4 text-white">
            <GraduationCap className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1E293B]">
            {bootstrapAllowed ? 'Initial Administrator Setup' : 'Account Registration Restricted'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{schoolName}</p>
        </div>

        {checkingSetup ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-[#1B4FD8]" />
          </div>
        ) : !bootstrapAllowed ? (
          <div className="space-y-5 text-center">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm flex flex-col items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-amber-600" />
              <p className="font-semibold">Public Sign-Up Is Disabled</p>
              <p className="text-xs text-amber-700 leading-relaxed">
                For school security, staff and student accounts can only be created by an authorized School Administrator from inside the portal.
              </p>
            </div>
            <Link
              to="/login"
              className="w-full inline-flex items-center justify-center bg-[#1B4FD8] hover:bg-[#1846C2] text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm"
            >
              Return to Sign In
            </Link>
          </div>
        ) : (
          <>
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none transition-all text-sm text-[#1E293B]"
                    placeholder="Principal / Administrator Name"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none transition-all text-sm text-[#1E293B]"
                    placeholder="admin@brightfuturecollege.com"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/20 focus:border-[#1B4FD8] outline-none transition-all text-sm text-[#1E293B]"
                    placeholder="Create a secure password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#1B4FD8] hover:bg-[#1846C2] text-white font-semibold py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-70 text-sm"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Create Administrator Account'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 text-center">
              <p className="text-xs text-slate-500">
                Already have an account?{' '}
                <Link to="/login" className="text-[#1B4FD8] font-semibold hover:underline">
                  Sign In
                </Link>
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
