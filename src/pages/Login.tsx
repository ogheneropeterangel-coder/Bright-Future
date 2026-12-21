import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Loader2, School, Eye, EyeOff, User, Lock, Check } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';

export default function Login() {
  const { settings } = useAuth();
  const [identifier, setIdentifier] = useState(() => localStorage.getItem('bfc_remembered_user') || '');
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem('bfc_remembered_user')));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bgIndex, setBgIndex] = useState(0);
  const navigate = useNavigate();

  const schoolName = settings?.school_name || 'Bright Future College';
  const schoolMotto = settings?.school_motto || 'Excellence & Integrity';
  const logoUrl = settings?.school_logo_url || null;

  const bgImages = [
    'https://i.ibb.co/fYtxDXDb/1781081017459-image-34.jpg',
    'https://i.ibb.co/3mdyTGT7/image-39.jpg',
  ];

  useEffect(() => {
    const interval = setInterval(() => {
      setBgIndex((prev) => (prev + 1) % bgImages.length);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    document.title = `${schoolName} | Sign In`;
  }, [schoolName]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    if (rememberMe) {
      localStorage.setItem('bfc_remembered_user', identifier.trim());
    } else {
      localStorage.removeItem('bfc_remembered_user');
    }

    try {
      let loginEmail = identifier;

      if (!identifier.includes('@')) {
        const { data: studentData, error: studentFetchError } = await supabase
          .from('students')
          .select('id, admission_number, last_name, first_name')
          .eq('admission_number', identifier)
          .maybeSingle();

        if (studentFetchError) throw studentFetchError;

        if (studentData) {
          if (studentData.last_name.toLowerCase() === password.toLowerCase()) {
            loginEmail = `${studentData.admission_number}@school.com`;
            const authPassword = studentData.admission_number;

            const { error: signUpError } = await supabase.auth.signUp({
              email: loginEmail,
              password: authPassword,
              options: {
                data: {
                  name: studentData.first_name + ' ' + studentData.last_name,
                  role: 'student',
                  username: studentData.admission_number,
                },
              },
            });

            if (signUpError && !signUpError.message.includes('already registered')) {
              throw signUpError;
            }

            const { error: signInError } = await supabase.auth.signInWithPassword({
              email: loginEmail,
              password: authPassword,
            });

            if (signInError) throw signInError;

            navigate('/student');
            toast.success('Signed in successfully');
            return;
          } else {
            throw new Error('Invalid credentials. Please check your admission number and surname.');
          }
        } else {
          const { data: profileData, error: profileFetchError } = await supabase
            .from('profiles')
            .select('email')
            .eq('username', identifier)
            .maybeSingle();

          if (profileFetchError) throw profileFetchError;

          if (profileData) {
            loginEmail = profileData.email;
          } else {
            throw new Error('Username not found. Please use your email or a valid admission number.');
          }
        }
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });

      if (error) throw error;

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profile) {
        if (loginEmail === 'peteroghenero24@gmail.com') {
          const { error: insertError } = await supabase.from('profiles').insert([{
            id: data.user.id,
            name: 'Primary Admin',
            username: 'admin',
            email: loginEmail,
            role: 'admin',
          }]);

          if (insertError) throw insertError;

          navigate('/admin');
          toast.success('Admin profile bootstrapped successfully');
          return;
        }

        await supabase.auth.signOut();
        throw new Error('Your account was authenticated, but no profile was found. Please contact the administrator.');
      }

      if (profile.role === 'admin') {
        navigate('/admin');
      } else if (profile.role === 'teacher') {
        navigate('/teacher');
      } else if (profile.role === 'cashier') {
        navigate('/cashier');
      } else if (profile.role === 'exam_officer') {
        navigate('/exam_officer');
      } else {
        navigate('/student');
      }
      toast.success('Signed in successfully');
    } catch (error: any) {
      console.error('Login error details:', error);
      toast.error(error.message || 'Failed to sign in. Please verify your details.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0F172A] p-4 relative overflow-hidden font-sans text-white">
      {/* Background Student Image Carousel */}
      <div className="absolute inset-0 z-0">
        <AnimatePresence mode="popLayout">
          <motion.img
            key={bgIndex}
            src={bgImages[bgIndex]}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.38 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.4, ease: 'easeInOut' }}
            referrerPolicy="no-referrer"
            alt="Bright Future College Students"
            className="absolute inset-0 w-full h-full object-cover"
          />
        </AnimatePresence>
        <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A]/85 via-[#1E293B]/75 to-[#1B4FD8]/40 backdrop-blur-[2px]" />
      </div>

      <Toaster position="top-right" theme="dark" />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[400px] relative z-10"
      >
        <div className="relative bg-[#1E293B]/65 backdrop-blur-xl border border-white/15 rounded-2xl p-8 md:p-9 overflow-hidden shadow-[0_24px_60px_rgba(15,23,42,0.55)]">
          {/* Neo Edge Accents in Official Royal Blue #1B4FD8 */}
          <div className="absolute top-1/4 -left-[1px] w-[2px] h-24 bg-gradient-to-b from-transparent via-[#1B4FD8] to-transparent shadow-[0_0_16px_rgba(27,79,216,0.9)]" />
          <div className="absolute bottom-1/5 -right-[1px] w-[2px] h-20 bg-gradient-to-b from-transparent via-[#60A5FA]/80 to-transparent shadow-[0_0_12px_rgba(96,165,250,0.7)]" />

          {/* School Crest & Identity */}
          <div className="flex flex-col items-center mb-8 relative z-10 text-center">
            <div className="w-20 h-20 rounded-xl border border-white/20 flex items-center justify-center p-2 mb-5 bg-white/10 shadow-[0_0_24px_rgba(27,79,216,0.28)]">
              {logoUrl ? (
                <img src={logoUrl} alt={`${schoolName} Logo`} className="w-full h-full object-contain" />
              ) : (
                <School className="w-9 h-9 text-[#93C5FD]" strokeWidth={1.6} />
              )}
            </div>

            <h1 className="text-xl font-bold tracking-tight text-[#F8FAFC]">
              {schoolName}
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              {schoolMotto}
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4 relative z-10 w-full">
            <div className="space-y-1.5">
              <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-300">
                Email, Username, or Admission No.
              </label>
              <div className="relative group">
                <User className="w-4 h-4 text-slate-400 group-focus-within:text-[#60A5FA] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950/50 border border-white/15 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/40 focus:border-[#1B4FD8] outline-none transition-all text-[#F8FAFC] text-sm placeholder:text-slate-400"
                  placeholder="Enter username or admission number"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                Password or Student Surname
              </label>
              <div className="relative group">
                <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-[#60A5FA] transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-11 py-2.5 bg-slate-950/50 border border-white/15 rounded-lg focus:ring-2 focus:ring-[#1B4FD8]/40 focus:border-[#1B4FD8] outline-none transition-all text-[#F8FAFC] text-sm placeholder:text-slate-400"
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setRememberMe(!rememberMe)}
                className="flex items-center gap-2 cursor-pointer text-left"
              >
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                    rememberMe
                      ? 'bg-[#1B4FD8] border-[#1B4FD8] text-white'
                      : 'bg-slate-950/40 border-white/25 text-transparent'
                  }`}
                >
                  <Check className="w-3 h-3" strokeWidth={3} />
                </span>
                <span className="text-xs text-slate-300">Remember me</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  toast.info('Please contact the school administrator or ICT office to reset your password.')
                }
                className="text-xs text-slate-300 hover:text-white transition-colors"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white font-semibold py-2.5 px-4 rounded-lg shadow-[0_8px_24px_rgba(27,79,216,0.4)] transition-all flex items-center justify-center gap-2 disabled:opacity-70 text-sm active:scale-[0.99]"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          <div className="text-center pt-5 mt-6 border-t border-white/10">
            <p className="text-xs text-slate-300">
              New faculty member?{' '}
              <Link to="/register" className="text-[#93C5FD] font-semibold hover:text-white transition-colors">
                Create Account
              </Link>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
