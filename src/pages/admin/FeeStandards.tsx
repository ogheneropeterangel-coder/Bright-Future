import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Class, FeeStandard } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { 
  Save, 
  Loader2, 
  AlertCircle,
  Receipt,
  Plus,
  Trash2,
  Edit2,
  Table as TableIcon
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';

export default function FeeStandards() {
  const { settings, profile } = useAuth();
  const [classes, setClasses] = useState<Class[]>([]);
  const [standards, setStandards] = useState<FeeStandard[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [isEditingId, setIsEditingId] = useState<number | null>(null);

  useEffect(() => {
    if (settings) {
      fetchData();
    }
  }, [settings]);

  async function fetchData() {
    try {
      const [
        { data: classesData },
        { data: standardsData }
      ] = await Promise.all([
        supabase.from('classes').select('*').order('class_name'),
        supabase.from('fee_standards')
          .select('*, class:classes(class_name)')
          .eq('term', settings?.current_term)
          .eq('session', settings?.current_session)
          .order('created_at', { ascending: false })
      ]);

      setClasses(classesData || []);
      setStandards(standardsData || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  function handleEdit(standard: FeeStandard) {
    setIsEditingId(standard.id);
    setSelectedClassId(standard.class_id.toString());
    setAmount(standard.amount.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    setIsEditingId(null);
    setSelectedClassId('');
    setAmount('');
  }

  async function saveStandard(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClassId || !amount || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload: any = {
        class_id: parseInt(selectedClassId),
        term: settings?.current_term,
        session: settings?.current_session,
        amount: parseFloat(amount)
      };

      if (isEditingId) {
        payload.id = isEditingId;
      }

      const { error } = await supabase
        .from('fee_standards')
        .upsert(payload, { onConflict: 'class_id,term,session' });

      if (error) throw error;
      
      toast.success(isEditingId ? 'Fee standard updated' : 'Fee standard added');
      resetForm();
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function deleteStandard(id: number) {
    if (!confirm('Are you sure you want to remove this fee standard?')) return;

    try {
      const { error } = await supabase
        .from('fee_standards')
        .delete()
        .eq('id', id);

      if (error) throw error;
      toast.success('Standard removed');
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-6">
        <div className="h-64 bg-white rounded-xl border border-slate-200"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Fee Standards</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Define required tuition and fees per class · {settings?.current_term} Term · {settings?.current_session}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Configuration Form */}
        <div className="lg:col-span-1">
          <form
            onSubmit={saveStandard}
            className="bg-white p-6 rounded-xl border border-slate-200 space-y-5 sticky top-20"
          >
            <h2 className="text-base font-bold text-[#1E293B] flex items-center gap-2">
              <Plus className={`w-4 h-4 ${isEditingId ? 'text-amber-600' : 'text-[#1B4FD8]'}`} />
              {isEditingId ? 'Edit Fee Standard' : 'Add Fee Standard'}
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Select Class</label>
                <select
                  required
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  disabled={!!isEditingId}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm font-medium text-[#1E293B] cursor-pointer disabled:opacity-50"
                >
                  <option value="">Choose Class...</option>
                  {classes.map(cls => (
                    <option key={cls.id} value={cls.id}>{cls.class_name}</option>
                  ))}
                </select>
                {isEditingId && (
                  <p className="text-xs text-amber-700 font-medium mt-1">Class cannot be changed while editing.</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Required Amount (₦)</label>
                <div className="relative">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-semibold text-sm">₦</div>
                  <input
                    required
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-8 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm font-semibold text-[#1E293B] tabular-nums placeholder:text-slate-400"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              {isEditingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 py-2.5 bg-slate-100 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className={`flex-[2] py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-white ${
                  isEditingId
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-[#1B4FD8] hover:bg-[#1846C2]'
                }`}
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {isEditingId ? 'Update Fee' : 'Save Standard'}
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#1B4FD8] mt-0.5 shrink-0" />
              <p className="text-xs text-slate-600 leading-relaxed">
                Dashboard revenue projections and term fee balances are calculated from these class standards.
              </p>
            </div>
          </form>
        </div>

        {/* Standards Table */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TableIcon className="w-4 h-4 text-slate-500" />
                <h2 className="text-base font-bold text-[#1E293B]">Active Standards</h2>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {standards.length} {standards.length === 1 ? 'class' : 'classes'} defined
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 text-xs font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5">Class</th>
                    <th className="px-6 py-3.5">Amount</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {standards.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-6 py-14 text-center text-sm text-slate-500">
                        No fee standards defined for {settings?.current_term} term.
                      </td>
                    </tr>
                  ) : (
                    standards.map((s) => (
                      <motion.tr
                        key={s.id}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-6 py-4">
                          <p className="text-sm font-semibold text-[#1E293B]">{s.class?.class_name}</p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-base font-bold text-[#1E293B] tabular-nums">₦{Number(s.amount).toLocaleString()}</p>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleEdit(s)}
                            className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors mr-1"
                            title="Edit"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => deleteStandard(s.id)}
                            className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </motion.tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
