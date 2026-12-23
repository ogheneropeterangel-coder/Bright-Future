import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Class, FeeItem, FeeStandard } from '../../types';
import { useAuth } from '../../context/AuthContext';
import {
  Save,
  Loader2,
  AlertCircle,
  Plus,
  Trash2,
  Edit2,
  Table as TableIcon,
  X,
  Calculator,
  RefreshCw
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { getAcademicSessions, normalizeFeeItems } from '../../lib/utils';

const QUICK_FEE_PRESETS = [
  'Tuition Fee',
  'Exam Fee',
  'PTA Levy',
  'ICT / Computer',
  'Books & Stationery',
  'Uniform',
  'Sports & Games',
  'Lab / Practical',
  'ID Card',
  'Development Levy',
];

export default function FeeStandards() {
  const { settings } = useAuth();
  const [classes, setClasses] = useState<Class[]>([]);
  const [standards, setStandards] = useState<FeeStandard[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [items, setItems] = useState<FeeItem[]>([]);
  const [isEditingId, setIsEditingId] = useState<number | null>(null);
  const [selectedTerm, setSelectedTerm] = useState<string>('1st');
  const [selectedSession, setSelectedSession] = useState<string>('2025/2026');
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [syncToStudents, setSyncToStudents] = useState(true);

  useEffect(() => {
    if (settings) {
      setSelectedTerm(settings.current_term || '1st');
      setSelectedSession(settings.current_session || '2025/2026');
    }
  }, [settings]);

  useEffect(() => {
    if (selectedTerm && selectedSession) {
      fetchData();
    }
  }, [selectedTerm, selectedSession]);

  async function fetchData() {
    setLoading(true);
    try {
      const [{ data: classesData }, { data: standardsData }] = await Promise.all([
        supabase.from('classes').select('*').order('class_name'),
        supabase
          .from('fee_standards')
          .select('*, class:classes(class_name)')
          .eq('term', selectedTerm)
          .eq('session', selectedSession)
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

  function computeItemsTotal(list: FeeItem[]): number {
    return list.reduce((sum, it) => {
      const n = Number(it.amount || 0);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
  }

  function handleEdit(standard: FeeStandard) {
    setIsEditingId(standard.id);
    setSelectedClassId(standard.class_id.toString());
    const normalized = normalizeFeeItems(standard.items);
    setItems(normalized);
    const total = normalized.length > 0 ? computeItemsTotal(normalized) : Number(standard.amount || 0);
    setAmount(total.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    setIsEditingId(null);
    setSelectedClassId('');
    setAmount('');
    setItems([]);
  }

  function addItemRow(presetName = '') {
    let baseItems = [...items];
    // Preserve an already-typed flat fee as the first line item before adding more items
    if (baseItems.length === 0 && Number(amount || 0) > 0) {
      baseItems = [{ name: 'Tuition Fee', amount: Math.max(0, Number(amount)) }];
    }

    if (presetName) {
      const emptyIdx = baseItems.findIndex(
        (it) => it.name.trim() === '' && Number(it.amount || 0) === 0
      );
      if (emptyIdx >= 0) {
        baseItems[emptyIdx] = { ...baseItems[emptyIdx], name: presetName };
      } else {
        baseItems.push({ name: presetName, amount: 0 });
      }
    } else {
      baseItems.push({ name: '', amount: 0 });
    }

    setItems(baseItems);
    setAmount(String(computeItemsTotal(baseItems)));
  }

  function updateItemRow(idx: number, field: 'name' | 'amount', val: string) {
    const parsedNum = val === '' ? 0 : Math.max(0, Number(val));
    const safeAmount = Number.isFinite(parsedNum) ? parsedNum : 0;

    const next = items.map((it, i) =>
      i === idx
        ? { ...it, [field]: field === 'amount' ? safeAmount : val }
        : it
    );
    setItems(next);
    setAmount(String(computeItemsTotal(next)));
  }

  function removeItemRow(idx: number) {
    const next = items.filter((_, i) => i !== idx);
    setItems(next);
    setAmount(next.length > 0 ? String(computeItemsTotal(next)) : '');
  }

  async function syncClassStudentRecords(classId: number, grossTotal: number, cleanItems: FeeItem[]) {
    const { data: classStudents, error: stuErr } = await supabase
      .from('students')
      .select('id')
      .eq('class_id', classId)
      .neq('status', 'Graduated')
      .neq('status', 'Withdrawn');

    if (stuErr || !classStudents || classStudents.length === 0) return 0;

    const studentIds = classStudents.map((s) => s.id);
    const { data: existingRecords, error: recErr } = await supabase
      .from('fee_records')
      .select('*')
      .in('student_id', studentIds)
      .eq('term', selectedTerm)
      .eq('session', selectedSession);

    if (recErr || !existingRecords || existingRecords.length === 0) return 0;

    let updatedCount = 0;
    for (const rec of existingRecords) {
      const waiver = Math.min(grossTotal, Math.max(0, Number(rec.waiver_amount || 0)));
      const netPayable = Math.max(0, grossTotal - waiver);
      const paid = Math.max(0, Number(rec.amount_paid || 0));
      const balance = Math.max(0, netPayable - paid);
      const isPaid = (waiver > 0 && netPayable === 0) || (grossTotal > 0 && paid >= netPayable);
      const status = isPaid ? 'Paid' : paid > 0 ? 'Partial' : 'Not Paid';

      const updatePayload: any = {
        total_amount: grossTotal,
        fee_items: cleanItems,
        balance,
        status,
        results_locked: isPaid ? false : rec.results_locked,
        updated_at: new Date().toISOString(),
      };

      const { error: upErr } = await supabase
        .from('fee_records')
        .update(updatePayload)
        .eq('id', rec.id);

      if (upErr && upErr.message?.includes('fee_items')) {
        delete updatePayload.fee_items;
        await supabase.from('fee_records').update(updatePayload).eq('id', rec.id);
      }
      if (!upErr) updatedCount++;
    }

    return updatedCount;
  }

  async function saveStandard(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClassId || isSubmitting) return;

    // Validate that priced items have names so nothing gets silently dropped from total
    for (let i = 0; i < items.length; i++) {
      const name = items[i].name.trim();
      const itemAmt = Number(items[i].amount || 0);
      if (!name && itemAmt > 0) {
        toast.error(`Please enter a label for item #${i + 1} (₦${itemAmt.toLocaleString()})`);
        return;
      }
    }

    const cleanItems = items
      .map(it => ({ name: it.name.trim(), amount: Math.max(0, Number(it.amount || 0)) }))
      .filter(it => it.name.length > 0);

    const numericAmount =
      cleanItems.length > 0
        ? computeItemsTotal(cleanItems)
        : parseFloat(amount || '0');

    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      toast.error('Please enter a valid fee amount');
      return;
    }

    setIsSubmitting(true);
    try {
      const classIdNum = parseInt(selectedClassId, 10);
      const payload: any = {
        class_id: classIdNum,
        term: selectedTerm,
        session: selectedSession,
        amount: numericAmount,
        items: cleanItems
      };

      if (isEditingId) {
        payload.id = isEditingId;
      }

      const { error } = await supabase
        .from('fee_standards')
        .upsert(payload, { onConflict: 'class_id,term,session' });

      if (error) {
        if (error.message?.toLowerCase().includes('items')) {
          delete payload.items;
          const retry = await supabase
            .from('fee_standards')
            .upsert(payload, { onConflict: 'class_id,term,session' });
          if (retry.error) throw retry.error;
        } else {
          throw error;
        }
      }

      let synced = 0;
      if (syncToStudents) {
        synced = await syncClassStudentRecords(classIdNum, numericAmount, cleanItems);
      }

      toast.success(
        synced > 0
          ? `${isEditingId ? 'Fee standard updated' : 'Fee standard saved'} and synced to ${synced} student record${synced === 1 ? '' : 's'}`
          : isEditingId
          ? 'Fee standard updated'
          : 'Fee standard added'
      );
      resetForm();
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function confirmDeleteStandard() {
    if (deleteConfirmId === null || isDeleting) return;
    setIsDeleting(true);
    try {
      const { error } = await supabase.from('fee_standards').delete().eq('id', deleteConfirmId);
      if (error) throw error;
      toast.success('Standard removed');
      setDeleteConfirmId(null);
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-6">
        <div className="h-64 bg-white rounded-xl border border-slate-200"></div>
      </div>
    );
  }

  const itemizedSum = computeItemsTotal(items);
  const pricedCount = items.filter(it => it.name.trim().length > 0 || Number(it.amount || 0) > 0).length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Fee Standards &amp; Itemization</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Build each class fee list — all items are summed automatically · {selectedTerm} Term · {selectedSession}
          </p>
        </div>
        <div className="flex items-center bg-white p-1 rounded-lg border border-slate-200 w-fit">
          <select
            value={selectedSession}
            onChange={(e) => {
              resetForm();
              setSelectedSession(e.target.value);
            }}
            className="px-3 py-1.5 bg-transparent border-none outline-none text-xs font-semibold text-[#1E293B] tabular-nums"
          >
            {getAcademicSessions(settings?.current_session).map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <div className="w-px h-4 bg-slate-200 mx-1" />
          <select
            value={selectedTerm}
            onChange={(e) => {
              resetForm();
              setSelectedTerm(e.target.value);
            }}
            className="px-3 py-1.5 bg-transparent border-none outline-none text-xs font-semibold text-[#1E293B]"
          >
            {['1st', '2nd', '3rd'].map(t => (
              <option key={t} value={t}>{t} Term</option>
            ))}
          </select>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={saveStandard}
            className="bg-white p-6 rounded-xl border border-slate-200 space-y-5 sticky top-20"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1E293B] flex items-center gap-2">
                <Plus className={`w-4 h-4 ${isEditingId ? 'text-amber-600' : 'text-[#1B4FD8]'}`} />
                {isEditingId ? 'Edit Class Fee List' : 'Set Class Fee List'}
              </h2>
              {items.length > 0 && (
                <span className="text-xs font-semibold text-[#1B4FD8] font-mono tabular-nums">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>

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

              {/* Itemized Fee Lines */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-600">Class List Items (Auto-Summed)</label>
                  <button
                    type="button"
                    onClick={() => addItemRow()}
                    className="text-xs font-semibold text-[#1B4FD8] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Line Item
                  </button>
                </div>

                {/* Quick-Add Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_FEE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => addItemRow(preset)}
                      className="px-2 py-1 text-[11px] font-medium bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-[#1B4FD8] border border-slate-200 hover:border-blue-200 rounded-md transition-colors"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>

                {items.length > 0 ? (
                  <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1 pt-1">
                    {items.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="w-5 text-[11px] font-mono text-slate-400 text-right shrink-0 tabular-nums">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItemRow(idx, 'name', e.target.value)}
                          placeholder="e.g. Tuition, Books, Exam"
                          className="flex-1 min-w-0 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] outline-none"
                        />
                        <div className="relative w-28 shrink-0">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">₦</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.amount === 0 ? '' : item.amount}
                            onChange={(e) => updateItemRow(idx, 'amount', e.target.value)}
                            placeholder="0"
                            className="w-full pl-6 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-semibold text-[#1E293B] tabular-nums focus:bg-white focus:border-[#1B4FD8] outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors shrink-0"
                          title="Remove item"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Click any preset above or <strong>Add Line Item</strong> to add multiple fee items (e.g., 10 items) and automatically sum them up.
                  </p>
                )}

                {items.length > 0 && (
                  <div className="px-3 py-2 bg-blue-50/70 border border-blue-200 rounded-lg flex items-center justify-between text-xs tabular-nums">
                    <span className="font-medium text-slate-700 inline-flex items-center gap-1.5">
                      <Calculator className="w-3.5 h-3.5 text-[#1B4FD8]" />
                      Sum of {pricedCount} {pricedCount === 1 ? 'item' : 'items'}
                    </span>
                    <span className="font-mono font-bold text-[#1B4FD8]">
                      ₦{itemizedSum.toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {items.length > 0 ? 'Auto-Calculated Grand Total (₦)' : 'Required Amount (₦)'}
                </label>
                <div className="relative">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-semibold text-sm">₦</div>
                  <input
                    required
                    type="number"
                    min="0"
                    step="any"
                    readOnly={items.length > 0}
                    value={items.length > 0 ? itemizedSum : amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className={`w-full pl-8 pr-4 py-2.5 border border-slate-200 rounded-lg outline-none text-sm font-bold text-[#1E293B] font-mono tabular-nums ${
                      items.length > 0
                        ? 'bg-blue-50/50 text-[#1B4FD8]'
                        : 'bg-slate-50 focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15'
                    }`}
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToStudents}
                  onChange={(e) => setSyncToStudents(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#1B4FD8] focus:ring-[#1B4FD8]"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  <strong className="text-[#1E293B] inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 text-[#1B4FD8]" />
                    Sync to existing student fee records
                  </strong>{' '}
                  in this class for {selectedTerm} Term so new items reflect immediately on balances.
                </span>
              </label>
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
                  isEditingId ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#1B4FD8] hover:bg-[#1846C2]'
                }`}
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {isEditingId ? 'Update Class Fee' : 'Save Standard'}
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#1B4FD8] mt-0.5 shrink-0" />
              <p className="text-xs text-slate-600 leading-relaxed">
                Every line item added here is automatically summed into the class total and itemized on student fee schedules and receipts.
              </p>
            </div>
          </form>
        </div>

        {/* Standards Table */}
        <div className="lg:col-span-7">
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TableIcon className="w-4 h-4 text-slate-500" />
                <h2 className="text-base font-bold text-[#1E293B]">Active Class Fee Lists</h2>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {standards.length} {standards.length === 1 ? 'class' : 'classes'} defined
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 text-xs font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5">Class &amp; Itemized List</th>
                    <th className="px-6 py-3.5">Total Fee</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {standards.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-6 py-14 text-center text-sm text-slate-500">
                        No fee standards defined for {selectedTerm} term ({selectedSession}).
                      </td>
                    </tr>
                  ) : (
                    standards.map((s) => {
                      const lineItems = normalizeFeeItems(s.items);
                      const computedDisplayTotal =
                        lineItems.length > 0 ? computeItemsTotal(lineItems) : Number(s.amount || 0);
                      return (
                        <motion.tr
                          key={s.id}
                          layout
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="hover:bg-slate-50/70 transition-colors align-top"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-[#1E293B]">{s.class?.class_name}</p>
                              {lineItems.length > 0 && (
                                <span className="text-[11px] font-mono text-[#1B4FD8] font-medium tabular-nums">
                                  ({lineItems.length} {lineItems.length === 1 ? 'item' : 'items'})
                                </span>
                              )}
                            </div>
                            {lineItems.length > 0 ? (
                              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                                {lineItems.map((li, i) => (
                                  <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5">
                                    <span className="truncate">{i + 1}. {li.name}</span>
                                    <span className="font-mono font-semibold text-[#1E293B] shrink-0">
                                      ₦{li.amount.toLocaleString()}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-400 mt-0.5">Standard Flat Fee</p>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <p className="text-base font-bold text-[#1E293B] font-mono tabular-nums">
                              ₦{computedDisplayTotal.toLocaleString()}
                            </p>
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
                              onClick={() => setDeleteConfirmId(s.id)}
                              className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </motion.tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmId !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B]">Remove Fee Standard?</h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Are you sure you want to delete this fee standard for {selectedTerm} Term ({selectedSession})?
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  disabled={isDeleting}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteStandard}
                  disabled={isDeleting}
                  className="px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Delete Standard
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
