import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Loader2, School, Eye, EyeOff, User, Lock, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { motion } from 'motion/react';
import { getHomeRoute } from '../lib/utils';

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
    'https://raw.githubusercontent.com/ogheneropeterangel-coder/websites-images/787ce30e3751a753c2c48c6618adf3dd82cad939/WhatsApp%20Image%202026-11-16%20at%207.30.09%20AM%20(1).jpeg',
    'https://raw.githubusercontent.com/ogheneropeterangel-coder/websites-images/787ce30e3751a753c2c48c6618adf3dd82cad939/IMG-20261106-WA0040.jpg',
    'https://raw.githubusercontent.com/ogheneropeterangel-coder/websites-images/787ce30e3751a753c2c48c6618adf3dd82cad939/IMG-20261106-WA0089.jpg',
    'https://raw.githubusercontent.com/ogheneropeterangel-coder/websites-images/787ce30e3751a753c2c48c6618adf3dd82cad939/IMG-20261106-WA0110.jpg',
    'https://raw.githubusercontent.com/ogheneropeterangel-coder/websites-images/787ce30e3751a753c2c48c6618adf3dd82cad939/IMG-20261106-WA0155.jpg',
    'https://raw.githubusercontent.com/ogheneropeterangel-coder/websites-images/787ce30e3751a753c2c48c6618adf3dd82cad939/WhatsApp%20Image%202026-11-16%20at%207.30.09%20AM%20(2).jpeg',
  ];

  useEffect(() => {
    bgImages.forEach((src) => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = src;
    });
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setBgIndex((prev) => (prev + 1) % bgImages.length);
    }, 5500);
    return () => clearInterval(interval);
  }, [bgIndex]);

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
      const cleanIdentifier = identifier.trim();
      let loginEmail = cleanIdentifier;

      const signInAsStudent = async (admissionNumber: string, firstName: string, lastName: string) => {
        const cleanAdm = admissionNumber.trim();
        const studentEmail = `${cleanAdm.toLowerCase()}@school.com`;
        const passwordCandidates = Array.from(
          new Set([cleanAdm, cleanAdm.toLowerCase(), cleanAdm.toUpperCase()])
        );

        // Try signing in first so returning students never trigger repeated signUp rate limits
        let signedIn = false;
        let lastSignInError: any = null;

        for (const candidate of passwordCandidates) {
          const { error: signInError } = await supabase.auth.signInWithPassword({
            email: studentEmail,
            password: candidate,
          });
          if (!signInError) {
            signedIn = true;
            break;
          }
          lastSignInError = signInError;
        }

        if (!signedIn) {
          const { error: signUpError } = await supabase.auth.signUp({
            email: studentEmail,
            password: cleanAdm,
            options: {
              data: {
                name: `${firstName} ${lastName}`.trim(),
                role: 'student',
                username: cleanAdm,
              },
            },
          });

          if (signUpError && !signUpError.message.toLowerCase().includes('already registered')) {
            throw signUpError;
          }

          const { error: retryError } = await supabase.auth.signInWithPassword({
            email: studentEmail,
            password: cleanAdm,
          });

          if (retryError) {
            throw lastSignInError || retryError;
          }
        }

        navigate('/student');
        toast.success('Signed in successfully');
      };

      if (!cleanIdentifier.includes('@')) {
        const { data: rpcData, error: rpcError } = await supabase.rpc('resolve_login_identifier', {
          identifier_input: cleanIdentifier,
          secret_input: password,
        });

        if (!rpcError && rpcData) {
          if (rpcData.kind === 'student') {
            await signInAsStudent(rpcData.admission_number, rpcData.first_name, rpcData.last_name);
            return;
          }
          if (rpcData.kind === 'student_withdrawn') {
            throw new Error('This student account has been marked as Withdrawn. Please contact the school administration.');
          }
          if (rpcData.kind === 'student_invalid_password') {
            throw new Error('Invalid credentials. Please check your admission number and surname.');
          }
          if (rpcData.kind === 'staff' && rpcData.email) {
            loginEmail = rpcData.email;
          } else {
            throw new Error('Account not found. Please check your username, admission number, or sign in with your email address.');
          }
        } else {
          const escapeLike = (val: string) => val.replace(/[\\%_]/g, '\\$&');
          const pattern = escapeLike(cleanIdentifier);

          const { data: studentData, error: studentFetchError } = await supabase
            .from('students')
            .select('id, admission_number, last_name, first_name, status')
            .ilike('admission_number', pattern)
            .maybeSingle();

          if (studentFetchError) throw studentFetchError;

          if (studentData) {
            if (studentData.status === 'Withdrawn') {
              throw new Error('This student account has been marked as Withdrawn. Please contact the school administration.');
            }
            if ((studentData.last_name || '').trim().toLowerCase() === password.trim().toLowerCase()) {
              await signInAsStudent(studentData.admission_number, studentData.first_name, studentData.last_name);
              return;
            } else {
              throw new Error('Invalid credentials. Please check your admission number and surname.');
            }
          } else {
            const { data: profileData, error: profileFetchError } = await supabase
              .from('profiles')
              .select('email')
              .ilike('username', pattern)
              .maybeSingle();

            if (profileFetchError) throw profileFetchError;

            if (profileData) {
              loginEmail = profileData.email;
            } else if (rpcError) {
              throw new Error('Student & username lookup requires updating your Supabase SQL schema (run the latest supabase_schema.sql in Supabase SQL Editor).');
            } else {
              throw new Error('Account not found. Please sign in with your email address, or verify your username or admission number.');
            }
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
        await supabase.auth.signOut();
        throw new Error('Your account was authenticated, but no profile was found. Please contact the administrator.');
      }

      navigate(getHomeRoute(profile.role));
      toast.success('Signed in successfully');
    } catch (error: any) {
      console.error('Login error details:', error);
      toast.error(error.message || 'Failed to sign in. Please verify your details.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Toaster position="top-right" theme="dark" />

      {/* Mobile View (< md): Top Carousel Hero + Overlapping White Sheet */}
      <div className="md:hidden min-h-[100dvh] flex flex-col bg-white font-sans text-[#1E293B]">
        {/* Top Campus Photo Carousel */}
        <div className="relative w-full h-[38vh] min-h-[240px] max-h-[340px] shrink-0 overflow-hidden bg-[#0F172A]">
          {bgImages.map((src, idx) => {
            const isActive = idx === bgIndex;
            return (
              <img
                key={`mobile-${src}`}
                src={src}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                alt={`Bright Future College Campus ${idx + 1}`}
                className={`absolute inset-0 w-full h-full object-cover object-[center_20%] transition-all duration-1000 ease-out will-change-[opacity,transform] ${
                  isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-105'
                }`}
              />
            );
          })}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/45 via-transparent to-[#0F172A]/15 pointer-events-none" />

          {/* Mobile Carousel Indicators */}
          <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0F172A]/50 backdrop-blur-sm">
            {bgImages.map((_, idx) => (
              <button
                key={`mobile-dot-${idx}`}
                type="button"
                onClick={() => setBgIndex(idx)}
                aria-label={`Show image ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === bgIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/50'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Overlapping White Form Sheet */}
        <div className="relative z-10 -mt-7 flex-1 bg-white rounded-t-[28px] px-6 pt-7 pb-8 flex flex-col justify-between shadow-[0_-10px_30px_rgba(15,23,42,0.12)]">
          <div>
            {/* School Identity */}
            <div className="flex items-center gap-3 mb-5">
              <div className="w-11 h-11 rounded-xl border border-slate-200 bg-[#F8FAFC] flex items-center justify-center p-1.5 shrink-0">
                {logoUrl ? (
                  <img src={logoUrl} alt={`${schoolName} Logo`} className="w-full h-full object-contain" />
                ) : (
                  <School className="w-6 h-6 text-[#1B4FD8]" strokeWidth={1.75} />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1B4FD8] truncate">{schoolName}</p>
                <p className="text-[11px] text-slate-500 truncate">{schoolMotto}</p>
              </div>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#1E293B]">Welcome</h1>
            <p className="text-sm text-slate-500 mt-0.5 mb-6">Sign in to continue</p>

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="relative flex items-center border-b border-slate-300 focus-within:border-[#1B4FD8] transition-colors">
                <User className="w-4 h-4 text-slate-400 shrink-0 mr-3" />
                <input
                  id="mobile-login-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  aria-label="Email, Username, or Admission No."
                  className="w-full py-3 bg-transparent outline-none text-sm text-[#1E293B] placeholder:text-slate-400"
                  placeholder="Email, username, or admission no."
                />
              </div>

              <div className="relative flex items-center border-b border-slate-300 focus-within:border-[#1B4FD8] transition-colors">
                <Lock className="w-4 h-4 text-slate-400 shrink-0 mr-3" />
                <input
                  id="mobile-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-label="Password or Student Surname"
                  className="w-full py-3 bg-transparent outline-none text-sm text-[#1E293B] placeholder:text-slate-400"
                  placeholder="Password or student surname"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-slate-400 hover:text-[#1E293B] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setRememberMe(!rememberMe)}
                  className="flex items-center gap-2 min-h-[44px] cursor-pointer text-left"
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      rememberMe
                        ? 'bg-[#1B4FD8] border-[#1B4FD8] text-white'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" strokeWidth={3} />
                  </span>
                  <span className="text-xs text-slate-600">Remember me</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    toast.info('Staff & Parents use Email or Username + Password. Students use Admission No. + Surname. Contact ICT/Admin for resets.')
                  }
                  className="min-h-[44px] flex items-center text-xs text-slate-500 hover:text-[#1B4FD8] transition-colors"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 mt-2 bg-[#1B4FD8] hover:bg-[#1846C2] text-white font-semibold rounded-xl shadow-[0_8px_20px_rgba(27,79,216,0.28)] transition-all flex items-center justify-center gap-2 disabled:opacity-70 text-sm active:scale-[0.99]"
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
          </div>

          <p className="text-center text-[11px] text-slate-400 pt-6">
            {schoolName} Portal
          </p>
        </div>
      </div>

      {/* Desktop View (>= md): Preserved Full-Bleed Background Carousel + Glass Card */}
      <div className="hidden md:flex min-h-screen flex-col items-center justify-center bg-[#0F172A] px-4 py-12 relative overflow-hidden font-sans text-white">
        {/* Background Student Image Carousel */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          {bgImages.map((src, idx) => {
            const isActive = idx === bgIndex;
            return (
              <img
                key={src}
                src={src}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                alt={`Bright Future College Campus ${idx + 1}`}
                className={`absolute inset-0 w-full h-full object-cover object-[center_22%] transition-all duration-1000 ease-out will-change-[opacity,transform] ${
                  isActive ? 'opacity-55 scale-100' : 'opacity-0 scale-105'
                }`}
              />
            );
          })}
          <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A]/65 via-[#1E293B]/50 to-[#1B4FD8]/30 backdrop-blur-[1px] pointer-events-none" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[390px] relative z-10 my-auto"
        >
          <div className="relative bg-[#0F172A]/82 backdrop-blur-xl border border-white/20 rounded-2xl p-6 sm:p-8 overflow-hidden shadow-[0_24px_60px_rgba(15,23,42,0.55)]">
            {/* Neo Edge Accents in Official Royal Blue #1B4FD8 */}
            <div className="absolute top-1/4 -left-[1px] w-[2px] h-24 bg-gradient-to-b from-transparent via-[#1B4FD8] to-transparent shadow-[0_0_16px_rgba(27,79,216,0.9)]" />
            <div className="absolute bottom-1/5 -right-[1px] w-[2px] h-20 bg-gradient-to-b from-transparent via-[#60A5FA]/80 to-transparent shadow-[0_0_12px_rgba(96,165,250,0.7)]" />

            {/* School Crest & Identity */}
            <div className="flex flex-col items-center mb-6 relative z-10 text-center">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-white/20 flex items-center justify-center p-2 mb-4 bg-white/10 shadow-[0_0_24px_rgba(27,79,216,0.28)]">
                {logoUrl ? (
                  <img src={logoUrl} alt={`${schoolName} Logo`} className="w-full h-full object-contain" />
                ) : (
                  <School className="w-8 h-8 sm:w-9 sm:h-9 text-[#93C5FD]" strokeWidth={1.6} />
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
                    placeholder="Email, username, or admission no."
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
                    placeholder="Password or student surname"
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
                    toast.info('Staff & Parents use Email or Username + Password. Students use Admission No. + Surname. Contact ICT/Admin for resets.')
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
          </div>
        </motion.div>

        {/* Carousel Indicators */}
        <div className="relative z-10 mt-6 flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#0F172A]/65 backdrop-blur-md border border-white/15">
          <button
            type="button"
            onClick={() => setBgIndex((prev) => (prev - 1 + bgImages.length) % bgImages.length)}
            aria-label="Previous background image"
            className="p-1 text-slate-300 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center gap-1.5">
            {bgImages.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setBgIndex(idx)}
                aria-label={`Show image ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === bgIndex ? 'w-6 bg-[#1B4FD8]' : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setBgIndex((prev) => (prev + 1) % bgImages.length)}
            aria-label="Next background image"
            className="p-1 text-slate-300 hover:text-white transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </>
  );
}
