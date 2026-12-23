import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Settings as SettingsType } from '../../types';
import { 
  Save, 
  Upload, 
  Loader2,
  School,
  Image as ImageIcon,
  Copy,
  Check,
  Database,
  AlertCircle
} from 'lucide-react';
import { Toaster, toast } from 'sonner';

import { useAuth } from '../../context/AuthContext';

function compressImage(file: File, maxDim = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const hasAlpha = file.type === 'image/png' || file.type === 'image/webp';
        const dataUrl = canvas.toDataURL(hasAlpha ? 'image/png' : 'image/jpeg', 0.88);
        resolve(dataUrl);
      };
      img.onerror = () => resolve(e.target?.result as string);
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const SETTINGS_SQL_FIX = `ALTER TABLE settings ADD COLUMN IF NOT EXISTS school_logo_url TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS principal_signature_url TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS school_address TEXT DEFAULT 'Wukari, Taraba State';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS end_of_term TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS next_term_begins TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS id_card_header_color TEXT DEFAULT '#2563eb';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS id_card_accent_color TEXT DEFAULT '#3b82f6';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS id_card_primary_text_color TEXT DEFAULT '#0f172a';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS id_card_font_style TEXT DEFAULT 'helvetica';`;

export default function Settings() {
  const { refreshSettings } = useAuth();
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [schemaMissingNotice, setSchemaMissingNotice] = useState<string[]>([]);

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    try {
      const { data, error } = await supabase.from('settings').select('*').single();
      if (error) throw error;
      const localLogo = typeof window !== 'undefined' ? localStorage.getItem('bfc_school_logo_url') : null;
      const localSig = typeof window !== 'undefined' ? localStorage.getItem('bfc_principal_signature_url') : null;
      setSettings({
        ...data,
        school_logo_url: data?.school_logo_url || localLogo || undefined,
        principal_signature_url: data?.principal_signature_url || localSig || undefined,
      });
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  function handleCopySql() {
    navigator.clipboard.writeText(SETTINGS_SQL_FIX);
    setCopiedSql(true);
    toast.success('SQL copied to clipboard! Paste and run it in Supabase SQL Editor.');
    setTimeout(() => setCopiedSql(false), 3000);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setIsSubmitting(true);

    try {
      let logoUrl = settings.school_logo_url;
      let signatureUrl = settings.principal_signature_url;

      if (logoFile) {
        logoUrl = await compressImage(logoFile, 512);
        localStorage.setItem('bfc_school_logo_url', logoUrl);
      }

      if (signatureFile) {
        signatureUrl = await compressImage(signatureFile, 400);
        localStorage.setItem('bfc_principal_signature_url', signatureUrl);
      }

      const updateData: any = {
        school_name: settings.school_name,
        school_address: settings.school_address,
        school_motto: settings.school_motto,
        current_term: settings.current_term,
        current_session: settings.current_session,
        school_logo_url: logoUrl,
        principal_signature_url: signatureUrl,
        id_card_header_color: settings.id_card_header_color,
        id_card_accent_color: settings.id_card_accent_color,
        id_card_font_style: settings.id_card_font_style,
        id_card_primary_text_color: settings.id_card_primary_text_color
      };

      // Only include optional date fields if they are not undefined
      if (settings.end_of_term !== undefined) {
        updateData.end_of_term = settings.end_of_term;
      }
      if (settings.next_term_begins !== undefined) {
        updateData.next_term_begins = settings.next_term_begins;
      }

      let currentUpdateData = { ...updateData };
      let success = false;
      let lastError = null;
      let missingColumns: string[] = [];

      // Try updating, pruning any missing columns dynamically if Supabase returns column cache/not found errors
      for (let attempt = 0; attempt < 10; attempt++) {
        const { error } = await supabase.from('settings').update(currentUpdateData).eq('id', 1);
        if (!error) {
          success = true;
          break;
        }

        const isColumnError = error.code === '42703' || 
                              error.message?.includes('column') || 
                              error.message?.includes('schema cache');

        if (isColumnError) {
          let extractedColumn: string | null = null;
          
          // Match single quotes
          const singleQuoteMatch = error.message.match(/[']([^']+)[']\s+column/i) || 
                                  error.message.match(/column\s+[']([^']+)[']/i) || 
                                  error.message.match(/[']([^']+)[']\s+in\s+the\s+schema\s+cache/i);
          // Match double quotes
          const doubleQuoteMatch = error.message.match(/column\s+"([^"]+)"/i);

          if (singleQuoteMatch) {
            extractedColumn = singleQuoteMatch[1];
          } else if (doubleQuoteMatch) {
            extractedColumn = doubleQuoteMatch[1];
          } else {
            // Check for known columns in message
            const knownColumns = [
              'school_address',
              'school_logo_url', 
              'principal_signature_url', 
              'end_of_term',
              'next_term_begins', 
              'id_card_header_color', 
              'id_card_accent_color', 
              'id_card_primary_text_color', 
              'id_card_font_style'
            ];
            for (const col of knownColumns) {
              if (error.message.includes(col)) {
                extractedColumn = col;
                break;
              }
            }
          }

          if (extractedColumn && currentUpdateData.hasOwnProperty(extractedColumn)) {
            delete currentUpdateData[extractedColumn];
            missingColumns.push(extractedColumn);
            continue;
          } else {
            lastError = error;
            break;
          }
        } else {
          lastError = error;
          break;
        }
      }

      if (!success) {
        throw lastError || new Error('Failed to update settings');
      }

      setSchemaMissingNotice(missingColumns);

      if (missingColumns.length > 0) {
        toast.success('Logo & settings saved locally in your browser! Copy the SQL below to save to your cloud database as well.');
      } else {
        toast.success('Settings and branding updated successfully!');
      }

      await refreshSettings();
      fetchSettings();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (loading) return <div className="space-y-6"><div className="h-64 bg-white rounded-xl border border-slate-200"></div></div>;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-8">
      <Toaster position="top-right" />
      
      <header>
        <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">School Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">Configure school identity, term calendar dates, and document branding.</p>
      </header>

      {schemaMissingNotice.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5 text-amber-900 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Database className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold">Cloud Database Sync</p>
                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                  Your logo has been saved and is active in your portal. To permanently enable cloud storage for <code>{schemaMissingNotice.join(', ')}</code>, run this SQL in your <strong>Supabase SQL Editor</strong>:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="px-3 py-1.5 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors self-start sm:self-auto"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSql ? 'Copied!' : 'Copy SQL Fix'}</span>
            </button>
          </div>
          <pre className="bg-amber-100/70 border border-amber-300/60 rounded-lg p-3 text-[11px] font-mono text-amber-950 overflow-x-auto select-all">
            {SETTINGS_SQL_FIX}
          </pre>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <form onSubmit={handleSubmit} className="p-6 md:p-8 space-y-7">
          <div className="flex flex-col md:flex-row gap-7 items-start">
            <div className="flex-shrink-0">
              <label className="block text-xs font-semibold text-slate-700 mb-2">School Logo</label>
              <div className="relative group">
                <div className="w-28 h-28 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center overflow-hidden group-hover:border-[#1B4FD8] transition-colors">
                  {logoFile ? (
                    <img src={URL.createObjectURL(logoFile)} alt="Preview" className="w-full h-full object-contain" />
                  ) : settings?.school_logo_url ? (
                    <img src={settings.school_logo_url} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <ImageIcon className="w-7 h-7 text-slate-300" />
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <div className="absolute -bottom-2 -right-2 bg-white p-1.5 rounded-lg border border-slate-200 group-hover:bg-blue-50 transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#1B4FD8]" />
                </div>
              </div>
              <p className="text-[11px] text-slate-400 mt-2.5 text-center font-medium">Click to change</p>
            </div>

            <div className="flex-1 space-y-4 w-full">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">School Name</label>
                <input
                  required
                  type="text"
                  value={settings?.school_name || ''}
                  onChange={(e) => setSettings({...settings!, school_name: e.target.value})}
                  placeholder="Bright Future College"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">School Address</label>
                <input
                  type="text"
                  value={settings?.school_address || ''}
                  onChange={(e) => setSettings({...settings!, school_address: e.target.value})}
                  placeholder="e.g. Wukari, Taraba State"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">School Motto</label>
                <input
                  type="text"
                  value={settings?.school_motto || ''}
                  onChange={(e) => setSettings({...settings!, school_motto: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-7 items-start pt-6 border-t border-slate-100">
            <div className="flex-shrink-0">
              <label className="block text-xs font-semibold text-slate-700 mb-2">Principal's Signature</label>
              <div className="relative group">
                <div className="w-44 h-20 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center overflow-hidden group-hover:border-[#1B4FD8] transition-colors">
                  {signatureFile ? (
                    <img src={URL.createObjectURL(signatureFile)} alt="Preview" className="w-full h-full object-contain" />
                  ) : settings?.principal_signature_url ? (
                    <img src={settings.principal_signature_url} alt="Signature" className="w-full h-full object-contain" />
                  ) : (
                    <div className="text-center">
                      <ImageIcon className="w-5 h-5 text-slate-300 mx-auto" />
                      <p className="text-[10px] text-slate-400 font-medium mt-0.5">None</p>
                    </div>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setSignatureFile(e.target.files?.[0] || null)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <div className="absolute -bottom-2 -right-2 bg-white p-1.5 rounded-lg border border-slate-200 group-hover:bg-blue-50 transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#1B4FD8]" />
                </div>
              </div>
              <p className="text-[11px] text-slate-400 mt-2.5 text-center font-medium">Upload PNG signature</p>
            </div>
            
            <div className="flex-1 space-y-2.5 w-full py-2 text-slate-500 text-sm">
              <p>Upload a clear signature scan on a white or transparent background. It is automatically rendered on official report cards and transcripts.</p>
              <p className="text-xs font-medium text-[#1B4FD8]">Recommended: PNG with transparent background</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-6 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Current Term</label>
              <select
                value={settings?.current_term || ''}
                onChange={(e) => setSettings({...settings!, current_term: e.target.value})}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
              >
                <option value="1st">1st Term</option>
                <option value="2nd">2nd Term</option>
                <option value="3rd">3rd Term</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Current Session</label>
              <select
                required
                value={settings?.current_session || ''}
                onChange={(e) => setSettings({...settings!, current_session: e.target.value})}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none tabular-nums"
              >
                {Array.from({ length: 21 }, (_, i) => {
                  const startYear = 2024 + i;
                  const session = `${startYear}/${startYear + 1}`;
                  return <option key={session} value={session}>{session}</option>;
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">End of Term</label>
              <input
                type="text"
                value={settings?.end_of_term || ''}
                onChange={(e) => setSettings({...settings!, end_of_term: e.target.value})}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                placeholder="e.g. 27th July, 2026"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Next Term Begins</label>
              <input
                type="text"
                value={settings?.next_term_begins || ''}
                onChange={(e) => setSettings({...settings!, next_term_begins: e.target.value})}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                placeholder="e.g. 12th September, 2026"
              />
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100">
            <h3 className="text-base font-bold text-[#1E293B] mb-5 flex items-center gap-2">
              <div className="w-7 h-7 bg-[#1B4FD8]/10 rounded-lg flex items-center justify-center">
                <School className="w-4 h-4 text-[#1B4FD8]" />
              </div>
              ID Card Customization
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Header Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={settings?.id_card_header_color || '#1B4FD8'}
                    onChange={(e) => setSettings({...settings!, id_card_header_color: e.target.value})}
                    className="w-9 h-9 border border-slate-200 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings?.id_card_header_color || '#1B4FD8'}
                    onChange={(e) => setSettings({...settings!, id_card_header_color: e.target.value})}
                    className="flex-1 min-w-0 px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Accent Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={settings?.id_card_accent_color || '#22C55E'}
                    onChange={(e) => setSettings({...settings!, id_card_accent_color: e.target.value})}
                    className="w-9 h-9 border border-slate-200 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings?.id_card_accent_color || '#22C55E'}
                    onChange={(e) => setSettings({...settings!, id_card_accent_color: e.target.value})}
                    className="flex-1 min-w-0 px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Text Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={settings?.id_card_primary_text_color || '#1E293B'}
                    onChange={(e) => setSettings({...settings!, id_card_primary_text_color: e.target.value})}
                    className="w-9 h-9 border border-slate-200 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings?.id_card_primary_text_color || '#1E293B'}
                    onChange={(e) => setSettings({...settings!, id_card_primary_text_color: e.target.value})}
                    className="flex-1 min-w-0 px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Font Style</label>
                <select
                  value={settings?.id_card_font_style || 'helvetica'}
                  onChange={(e) => setSettings({...settings!, id_card_font_style: e.target.value as any})}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] outline-none"
                >
                  <option value="helvetica">Helvetica</option>
                  <option value="times">Times New Roman</option>
                  <option value="courier">Courier</option>
                </select>
              </div>
            </div>
            <div className="mt-5 p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-4">
              <div className="w-16 h-24 bg-white rounded-lg border border-slate-200 flex flex-col overflow-hidden shrink-0">
                <div style={{ backgroundColor: settings?.id_card_header_color || '#1B4FD8' }} className="h-4 w-full"></div>
                <div className="p-1.5 flex flex-col items-center gap-1">
                  <div className="w-9 h-9 bg-slate-100 rounded-sm"></div>
                  <div style={{ backgroundColor: settings?.id_card_accent_color || '#22C55E' }} className="h-1 w-8 rounded-sm"></div>
                  <div className="space-y-1 w-full pt-0.5">
                    <div className="h-1 w-full bg-slate-100 rounded-sm"></div>
                    <div className="h-1 w-2/3 bg-slate-100 rounded-sm"></div>
                  </div>
                </div>
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1E293B]">ID Card Theme Preview</p>
                <p className="text-xs text-slate-500 mt-0.5">Generated student ID cards follow these color and font selections.</p>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors disabled:opacity-70 flex items-center gap-2 text-sm font-semibold"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
