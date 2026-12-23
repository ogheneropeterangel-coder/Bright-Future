import { createClient } from '@supabase/supabase-js';

const cleanValue = (val: string | undefined, fallback: string) => {
  if (!val) return fallback;
  return val.replace(/['"]/g, '').trim();
};

export const supabaseUrl = cleanValue((import.meta as any).env.VITE_SUPABASE_URL, 'https://placeholder-project.supabase.co');
export const supabaseAnonKey = cleanValue((import.meta as any).env.VITE_SUPABASE_ANON_KEY, 'placeholder-key');

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
