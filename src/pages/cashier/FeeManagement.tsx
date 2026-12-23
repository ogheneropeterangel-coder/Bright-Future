import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { 
  Users, 
  Search, 
  Filter, 
  Wallet,
  Lock,
  Unlock,
  CheckCircle,
  XCircle,
  Loader2,
  ChevronDown,
  ExternalLink,
  Plus,
  CreditCard,
  Banknote,
  Navigation,
  FileText,
  X,
  AlertTriangle,
  AlertCircle,
  History,
  Receipt,
  Calendar,
  UserRound,
  Printer
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Student, Class, FeeItem, FeeRecord, FeeTransaction } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getAcademicSessions, computeFeeSummary, normalizeFeeItems } from '../../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

export default function FeeManagement() {
  const { settings, profile } = useAuth();
  const [students, setStudents] = useState<any[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [feeStandards, setFeeStandards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedTerm, setSelectedTerm] = useState<string>('');
  
  // Modals
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [transactions, setTransactions] = useState<FeeTransaction[]>([]);
  const [receiptPreview, setReceiptPreview] = useState<any | null>(null);
  
  const [paymentData, setPaymentData] = useState({
    amount: '',
    total_amount: '',
    waiver_amount: '0',
    waiver_reason: '',
    fee_items: [] as FeeItem[],
    term: settings?.current_term || '',
    session: settings?.current_session || '',
    method: 'Cash' as 'Cash' | 'Bank Transfer' | 'POS' | 'Online',
    notes: ''
  });
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previousDebt, setPreviousDebt] = useState(0);

  useEffect(() => {
    if (settings) {
      setSelectedSession(settings.current_session);
      setSelectedTerm(settings.current_term);
    }
  }, [settings]);

  useEffect(() => {
    if (selectedSession && selectedTerm) {
      loadFeeDirectory();
    }
  }, [selectedClass, filterStatus, selectedSession, selectedTerm]);

  function getExpectedFee(currentRecord: any, standard: any): number {
    return computeFeeSummary(currentRecord, standard).netPayable;
  }

  async function loadFeeDirectory() {
    setLoading(true);
    try {
      const [
        { data: classesData, error: classesError },
        { data: standardsData, error: standardsError }
      ] = await Promise.all([
        supabase.from('classes').select('*').order('class_name'),
        supabase.from('fee_standards').select('*').eq('term', selectedTerm).eq('session', selectedSession)
      ]);
      if (classesError) throw classesError;
      if (standardsError) throw standardsError;

      const resolvedStandards = standardsData || [];
      setClasses(classesData || []);
      setFeeStandards(resolvedStandards);
      await fetchStudents(resolvedStandards);
    } catch (error: any) {
      toast.error(error.message);
      setLoading(false);
    }
  }

  async function fetchStudents(overrideStandards?: any[]) {
    setLoading(true);
    try {
      const activeStandards = overrideStandards ?? feeStandards;
      let query = supabase
        .from('students')
        .select(`
          *,
          class:classes!class_id(class_name),
          fee_records!left(*)
        `)
        .neq('status', 'Graduated')
        .neq('status', 'Withdrawn');

      if (selectedClass !== 'all') {
        query = query.eq('class_id', selectedClass);
      }

      const { data, error } = await query.order('last_name');
      if (error) throw error;

      const studentsWithDebt = (data || []).map(student => {
        const records = student.fee_records || [];
        const currentRecord = records.find((f: any) => 
          f.term === selectedTerm && f.session === selectedSession
        );
        
        const standard = activeStandards.find((s: any) => s.class_id === student.class_id);
        const fee = computeFeeSummary(currentRecord, standard);

        const prevDebt = records
          .filter((r: any) => !(r.term === selectedTerm && r.session === selectedSession))
          .reduce((sum: number, r: any) => sum + computeFeeSummary(r).balance, 0);

        return {
          ...student,
          current_record: currentRecord,
          fee_summary: fee,
          expected_amount: fee.netPayable,
          amount_paid: fee.amountPaid,
          previous_debt: prevDebt,
          total_owing: fee.balance + prevDebt
        };
      });

      let filteredData = studentsWithDebt;
      if (filterStatus !== 'all') {
        filteredData = filteredData.filter(student => {
          const fee = student.fee_summary;
          if (filterStatus === 'Paid') return fee.isPaid;
          if (filterStatus === 'Partial') return fee.status === 'Partial';
          if (filterStatus === 'Not Paid') return fee.status === 'Not Paid';
          return true;
        });
      }

      setStudents(filteredData);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function calculateDebt(studentId: number, activeTerm = selectedTerm, activeSession = selectedSession) {
    try {
      const { data, error } = await supabase
        .from('fee_records')
        .select('*')
        .eq('student_id', studentId);
      
      if (error) throw error;
      
      const debt = (data || []).reduce((acc, rec) => {
        if (rec.term === activeTerm && rec.session === activeSession) return acc;
        return acc + computeFeeSummary(rec).balance;
      }, 0);
      
      setPreviousDebt(debt);
    } catch (error: any) {
      console.error('Error calculating debt:', error);
    }
  }

  async function openPaymentModal(student: any) {
    const record = student.fee_records?.find((f: any) => 
      f.term === selectedTerm && f.session === selectedSession
    );
    
    const standard = feeStandards.find(s => s.class_id === student.class_id);
    const fee = computeFeeSummary(record, standard);

    setSelectedStudent(student);
    setPaymentData({
      amount: fee.balance > 0 ? fee.balance.toString() : '',
      total_amount: fee.grossTotal.toString(),
      waiver_amount: fee.waiverAmount.toString(),
      waiver_reason: fee.waiverReason,
      fee_items: fee.items,
      term: selectedTerm,
      session: selectedSession,
      method: 'Cash',
      notes: ''
    });
    
    calculateDebt(student.id, selectedTerm, selectedSession);
    setIsPaymentModalOpen(true);
  }

  // Update total amount when term/session changes in modal
  useEffect(() => {
    if (isPaymentModalOpen && selectedStudent) {
      updateModalTotals();
    }
  }, [paymentData.term, paymentData.session]);

  async function updateModalTotals() {
    try {
      const { data: standard } = await supabase
        .from('fee_standards')
        .select('*')
        .eq('class_id', selectedStudent.class_id)
        .eq('term', paymentData.term)
        .eq('session', paymentData.session)
        .maybeSingle();

      const { data: record } = await supabase
        .from('fee_records')
        .select('*')
        .eq('student_id', selectedStudent.id)
        .eq('term', paymentData.term)
        .eq('session', paymentData.session)
        .maybeSingle();

      const fee = computeFeeSummary(record, standard);

      setPaymentData(prev => ({
        ...prev,
        total_amount: fee.grossTotal.toString(),
        waiver_amount: fee.waiverAmount.toString(),
        waiver_reason: fee.waiverReason,
        fee_items: fee.items,
        amount: fee.balance > 0 ? fee.balance.toString() : ''
      }));

      const { data: allRecords } = await supabase
        .from('fee_records')
        .select('*')
        .eq('student_id', selectedStudent.id);

      const debt = (allRecords || []).reduce((acc, rec) => {
        if (rec.term === paymentData.term && rec.session === paymentData.session) return acc;
        return acc + computeFeeSummary(rec).balance;
      }, 0);
      setPreviousDebt(debt);

    } catch {
      toast.error('Failed to update term totals');
    }
  }

  function sumFeeItems(list: FeeItem[]): number {
    return list.reduce((sum, item) => {
      const n = Number(item.amount || 0);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
  }

  function addModalFeeItem() {
    setPaymentData((prev) => {
      let nextItems = [...prev.fee_items];
      if (nextItems.length === 0 && Number(prev.total_amount || 0) > 0) {
        nextItems = [{ name: 'Tuition Fee', amount: Math.max(0, Number(prev.total_amount)) }];
      }
      nextItems.push({ name: '', amount: 0 });
      return {
        ...prev,
        fee_items: nextItems,
        total_amount: String(sumFeeItems(nextItems)),
      };
    });
  }

  function updateModalFeeItem(idx: number, field: 'name' | 'amount', val: string) {
    setPaymentData((prev) => {
      const parsed = val === '' ? 0 : Math.max(0, Number(val));
      const safeAmount = Number.isFinite(parsed) ? parsed : 0;
      const nextItems = prev.fee_items.map((it, i) =>
        i === idx ? { ...it, [field]: field === 'amount' ? safeAmount : val } : it
      );
      return {
        ...prev,
        fee_items: nextItems,
        total_amount: String(sumFeeItems(nextItems)),
      };
    });
  }

  function removeModalFeeItem(idx: number) {
    setPaymentData((prev) => {
      const nextItems = prev.fee_items.filter((_, i) => i !== idx);
      return {
        ...prev,
        fee_items: nextItems,
        total_amount: nextItems.length > 0 ? String(sumFeeItems(nextItems)) : prev.total_amount,
      };
    });
  }

  function loadClassStandardIntoModal() {
    if (!selectedStudent) return;
    const standard = feeStandards.find(
      (s) => s.class_id === selectedStudent.class_id && s.term === paymentData.term && s.session === paymentData.session
    );
    if (!standard) {
      toast.info('No class fee standard defined for this term.');
      return;
    }
    const items = normalizeFeeItems(standard.items);
    const total = items.length > 0 ? sumFeeItems(items) : Number(standard.amount || 0);
    setPaymentData((prev) => ({
      ...prev,
      fee_items: items,
      total_amount: String(total),
    }));
    toast.success('Loaded class fee list');
  }

  async function fetchHistory(feeRecordId: number) {
    try {
      const { data, error } = await supabase
        .from('fee_transactions')
        .select('*, cashier:profiles!fee_transactions_received_by_fkey(name)')
        .eq('fee_record_id', feeRecordId)
        .order('transaction_date', { ascending: false });
      
      if (error) throw error;
      setTransactions(data || []);
      setIsHistoryModalOpen(true);
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  function buildFallbackReceiptNumber(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const suffix = String(Math.floor(10000 + Math.random() * 90000));
    return `BFC-${y}${m}${d}-${suffix}`;
  }

  function openReceiptFromTransaction(tx: FeeTransaction, student: any) {
    const record = student?.fee_records?.find((f: any) =>
      f.term === tx.term && f.session === tx.session
    );
    const standard = feeStandards.find(s => s.class_id === student?.class_id && s.term === tx.term && s.session === tx.session);
    const fee = computeFeeSummary(record, standard);

    setReceiptPreview({
      receiptNumber: tx.receipt_number || `REC-${String(tx.id).padStart(5, '0')}`,
      studentName: `${student?.first_name || ''} ${student?.last_name || ''}`.trim(),
      admissionNumber: student?.admission_number || '',
      className: student?.class?.class_name || 'Unassigned',
      term: tx.term,
      session: tx.session,
      paymentMethod: tx.payment_method,
      amount: Number(tx.amount),
      grossTotal: fee.grossTotal,
      waiverAmount: fee.waiverAmount,
      waiverReason: fee.waiverReason,
      feeItems: fee.items,
      totalAmount: fee.netPayable,
      amountPaid: record ? Number(record.amount_paid) : Number(tx.amount),
      balance: fee.balance,
      date: tx.transaction_date,
      cashierName: tx.cashier?.name || profile?.name || 'Bursary',
      notes: tx.notes || ''
    });
  }

  async function processPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent || isSubmitting) return;

    for (let i = 0; i < paymentData.fee_items.length; i++) {
      const name = paymentData.fee_items[i].name.trim();
      const itemAmt = Number(paymentData.fee_items[i].amount || 0);
      if (!name && itemAmt > 0) {
        toast.error(`Please enter a label for fee item #${i + 1} (₦${itemAmt.toLocaleString()})`);
        return;
      }
    }

    const cleanedFeeItems = paymentData.fee_items
      .map((it) => ({ name: it.name.trim(), amount: Math.max(0, Number(it.amount || 0)) }))
      .filter((it) => it.name.length > 0);

    const amount = Number(paymentData.amount || 0);
    const grossTotal = cleanedFeeItems.length > 0
      ? sumFeeItems(cleanedFeeItems)
      : Number(paymentData.total_amount || 0);
    const rawWaiver = Number(paymentData.waiver_amount || 0);
    const waiverAmount = Math.min(grossTotal, Math.max(0, rawWaiver));
    const netPayable = Math.max(0, grossTotal - waiverAmount);
    const existingRecord = selectedStudent.fee_records?.find(
      (f: any) => f.term === paymentData.term && f.session === paymentData.session
    );
    const existingPaid = Number(existingRecord?.amount_paid || 0);
    const remainingDue = Math.max(0, netPayable - existingPaid);

    const isWaiver =
      waiverAmount > 0 ||
      (netPayable === 0 && /(waiv|scholarship|exempt)/i.test(paymentData.notes || ''));

    if (!Number.isFinite(amount) || !Number.isFinite(grossTotal) || !Number.isFinite(waiverAmount) || amount < 0 || grossTotal < 0 || waiverAmount < 0) {
      toast.error('Amounts and waivers cannot be negative or invalid');
      return;
    }

    if (waiverAmount > 0 && !paymentData.waiver_reason.trim()) {
      toast.error('Please enter a reason when applying a fee waiver or scholarship');
      return;
    }

    if (amount > remainingDue && remainingDue > 0) {
      toast.error(`Amount paying (₦${amount.toLocaleString()}) exceeds net balance due (₦${remainingDue.toLocaleString()}). Adjust Term Total Fee first if charging extras.`);
      return;
    }

    if (amount === 0 && !recordExistsForTotalChange && !isWaiver) {
      toast.error('Enter a payment amount greater than ₦0 or apply a fee waiver');
      return;
    }

    setIsSubmitting(true);
    try {
      let updatedRecord: any = null;
      let createdTx: any = null;

      // Prefer atomic server-side RPC for sequence-backed receipt numbers, waivers & audit log
      const { data: rpcResult, error: rpcError } = await supabase.rpc('record_fee_payment', {
        p_student_id: selectedStudent.id,
        p_term: paymentData.term,
        p_session: paymentData.session,
        p_total_amount: grossTotal,
        p_amount: amount,
        p_payment_method: paymentData.method,
        p_notes: paymentData.notes || '',
        p_waiver_amount: waiverAmount,
        p_waiver_reason: paymentData.waiver_reason.trim() || null,
        p_fee_items: cleanedFeeItems
      });

      if (!rpcError && rpcResult) {
        updatedRecord = rpcResult.fee_record;
        createdTx = rpcResult.transaction;
      } else {
        const rpcMissing =
          rpcError?.message?.toLowerCase().includes('function') ||
          rpcError?.code === 'PGRST202' ||
          rpcError?.message?.toLowerCase().includes('could not find');
        if (!rpcMissing && rpcError) throw rpcError;

        const { data: record, error: fetchError } = await supabase
          .from('fee_records')
          .select('*')
          .eq('student_id', selectedStudent.id)
          .eq('term', paymentData.term)
          .eq('session', paymentData.session)
          .maybeSingle();

        if (fetchError) throw fetchError;

        const currentPaid = Number(record?.amount_paid || 0);
        const newPaid = Math.max(0, currentPaid + amount);
        const newBalance = Math.max(0, netPayable - newPaid);

        let status: 'Paid' | 'Partial' | 'Not Paid' = 'Not Paid';
        let locked = true;
        if (grossTotal > 0 && newPaid >= netPayable) {
          status = 'Paid';
          locked = false;
        } else if (newPaid > 0) {
          status = 'Partial';
          locked = record?.results_locked ?? true;
        } else if (isWaiver && netPayable === 0) {
          status = 'Paid';
          locked = false;
        }

        const upsertData: any = {
          student_id: selectedStudent.id,
          term: paymentData.term,
          session: paymentData.session,
          total_amount: grossTotal,
          waiver_amount: waiverAmount,
          waiver_reason: paymentData.waiver_reason.trim() || null,
          fee_items: cleanedFeeItems,
          amount_paid: newPaid,
          balance: newBalance,
          status,
          results_locked: locked,
          last_updated_by: profile?.id,
          updated_at: new Date().toISOString()
        };

        let { data: savedRecord, error: recordError } = await supabase
          .from('fee_records')
          .upsert(upsertData, { onConflict: 'student_id,term,session' })
          .select()
          .single();

        if (recordError && (recordError.message?.includes('waiver_') || recordError.message?.includes('fee_items'))) {
          delete upsertData.waiver_amount;
          delete upsertData.waiver_reason;
          delete upsertData.fee_items;
          upsertData.total_amount = netPayable;
          const retry = await supabase
            .from('fee_records')
            .upsert(upsertData, { onConflict: 'student_id,term,session' })
            .select()
            .single();
          savedRecord = retry.data;
          recordError = retry.error;
        }

        if (recordError) throw recordError;
        updatedRecord = savedRecord;

        if (amount > 0) {
          const receiptNum = buildFallbackReceiptNumber();
          const { data: savedTx, error: txError } = await supabase
            .from('fee_transactions')
            .insert({
              student_id: selectedStudent.id,
              fee_record_id: updatedRecord.id,
              amount,
              payment_method: paymentData.method,
              received_by: profile?.id,
              term: paymentData.term,
              session: paymentData.session,
              notes: paymentData.notes,
              receipt_number: receiptNum
            })
            .select()
            .single();
          if (txError) throw txError;
          createdTx = savedTx;
        }
      }

      toast.success(amount > 0 ? 'Payment processed successfully' : 'Fee adjustment & waiver saved');
      setIsPaymentModalOpen(false);
      await fetchStudents();

      if (amount > 0 || waiverAmount > 0) {
        const finalSummary = computeFeeSummary(updatedRecord);
        setReceiptPreview({
          receiptNumber: createdTx?.receipt_number || buildFallbackReceiptNumber(),
          studentName: `${selectedStudent.first_name} ${selectedStudent.last_name}`,
          admissionNumber: selectedStudent.admission_number,
          className: selectedStudent.class?.class_name || 'Unassigned',
          term: paymentData.term,
          session: paymentData.session,
          paymentMethod: amount > 0 ? paymentData.method : 'Fee Waiver / Exemption',
          amount,
          grossTotal: finalSummary.grossTotal || grossTotal,
          waiverAmount: finalSummary.waiverAmount || waiverAmount,
          waiverReason: finalSummary.waiverReason || paymentData.waiver_reason.trim(),
          feeItems: normalizeFeeItems(updatedRecord?.fee_items || paymentData.fee_items),
          totalAmount: finalSummary.netPayable,
          amountPaid: Number(updatedRecord?.amount_paid ?? amount),
          balance: finalSummary.balance,
          date: createdTx?.transaction_date || new Date().toISOString(),
          cashierName: profile?.name || 'Bursary',
          notes: paymentData.notes || ''
        });
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function toggleLock(studentId: number, record: any) {
    try {
      const { error } = await supabase
        .from('fee_records')
        .update({ results_locked: !record.results_locked })
        .eq('id', record.id);
      
      if (error) throw error;
      toast.success(`Results ${record.results_locked ? 'unlocked' : 'locked'}`);
      fetchStudents();
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  const recordExistsForTotalChange = selectedStudent?.fee_records?.find((f: any) => 
    f.term === paymentData.term && f.session === paymentData.session
  );

  const filteredStudents = students.filter(student => {
    const isActive = !student.status || student.status === 'Active';
    return (
      isActive &&
      `${student.first_name} ${student.last_name} ${student.admission_number}`
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );
  });

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Fee Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Process tuition payments and portal clearance · {selectedTerm} Term · {selectedSession}
          </p>
        </div>
        <div className="flex items-center bg-white p-1 rounded-lg border border-slate-200 w-fit">
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="px-3 py-1.5 bg-transparent border-none outline-none text-xs font-semibold text-[#1E293B] tabular-nums"
          >
            {getAcademicSessions(settings?.current_session).map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <div className="w-px h-4 bg-slate-200 mx-1" />
          <select
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            className="px-3 py-1.5 bg-transparent border-none outline-none text-xs font-semibold text-[#1E293B]"
          >
            {['1st', '2nd', '3rd'].map(t => (
              <option key={t} value={t}>{t} Term</option>
            ))}
          </select>
        </div>
      </header>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search student by name or admission number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm text-[#1E293B]"
          />
        </div>
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-medium text-sm text-[#1E293B]"
        >
          <option value="all">All Classes</option>
          {classes.map(cls => (
            <option key={cls.id} value={cls.id}>{cls.class_name}</option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-medium text-sm text-[#1E293B]"
        >
          <option value="all">Any Status</option>
          <option value="Paid">Fully Paid</option>
          <option value="Partial">Partially Paid</option>
          <option value="Not Paid">Not Paid</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-semibold">
              <tr>
                <th className="px-6 py-3.5">Student</th>
                <th className="px-6 py-3.5">Financial Balance</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5">Portal Access</th>
                <th className="px-6 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [1, 2, 3, 4, 5].map(i => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={5} className="px-6 py-5">
                      <div className="h-10 bg-slate-100 rounded-lg"></div>
                    </td>
                  </tr>
                ))
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-16 text-center">
                    <div className="max-w-xs mx-auto">
                      <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center mx-auto mb-3 text-slate-400">
                        <Users className="w-6 h-6" />
                      </div>
                      <p className="text-[#1E293B] font-semibold text-sm mb-1">No students found</p>
                      <p className="text-xs text-slate-500">Try adjusting your filters or search term.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const fee = student.fee_summary || computeFeeSummary(student.current_record);
                  const expected = fee.netPayable;
                  const paid = fee.amountPaid;
                  const isPaid = fee.isPaid;
                  const isPartial = fee.status === 'Partial';

                  const totalBalance = student.total_owing || 0;
                  const isLocked = student.current_record ? student.current_record.results_locked : true;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 ${
                            isPaid ? 'bg-emerald-50 text-[#16A34A]' :
                            isPartial ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                          }`}>
                            {student.first_name[0]}{student.last_name[0]}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-[#1E293B]">
                              {student.first_name} {student.last_name}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              <span className="font-mono">{student.admission_number}</span> · {student.class?.class_name || 'Unassigned'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 tabular-nums">
                        <div className="space-y-1.5 min-w-[200px]">
                          <div className="flex items-center justify-between gap-4 text-xs">
                            <div>
                              <span className="text-slate-500">Payable: </span>
                              <span className="font-semibold text-[#1E293B]">₦{expected.toLocaleString()}</span>
                              <span className="text-slate-300 mx-1.5">·</span>
                              <span className="text-slate-500">Paid: </span>
                              <span className="font-semibold text-[#16A34A]">₦{paid.toLocaleString()}</span>
                            </div>
                          </div>
                          {fee.waiverAmount > 0 && (
                            <p className="text-[11px] font-medium text-[#1B4FD8]">
                              Waiver: -₦{fee.waiverAmount.toLocaleString()}{fee.waiverReason ? ` (${fee.waiverReason})` : ''}
                            </p>
                          )}
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-500 ${
                                totalBalance <= 0 ? 'bg-[#16A34A]' :
                                expected > 0 && (paid / expected) > 0.5 ? 'bg-amber-500' : 'bg-rose-500'
                              }`}
                              style={{ width: `${isPaid ? 100 : expected > 0 ? Math.min((paid / expected) * 100, 100) : 0}%` }}
                            />
                          </div>
                          {student.previous_debt > 0 && (
                            <p className="text-[11px] font-medium text-amber-700">
                              Prior balance: ₦{student.previous_debt.toLocaleString()}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 tabular-nums">
                        <div className="flex flex-col gap-0.5">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold w-fit ${
                            isPaid ? 'bg-emerald-50 text-[#16A34A]' :
                            isPartial ? 'bg-amber-50 text-amber-700' :
                            'bg-rose-50 text-rose-700'
                          }`}>
                            {isPaid ? 'Fully Paid' : isPartial ? 'Partial Payment' : 'Not Paid'}
                          </span>
                          {totalBalance > 0 && (
                            <span className="text-xs font-medium text-rose-600">
                              ₦{totalBalance.toLocaleString()} due
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => student.current_record && toggleLock(student.id, student.current_record)}
                          disabled={!student.current_record}
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                            isLocked ? 'text-slate-500 hover:text-[#1E293B]' : 'text-[#1B4FD8] hover:text-[#1846C2]'
                          }`}
                        >
                          {isLocked ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              Restricted
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              Full Access
                            </>
                          )}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => openPaymentModal(student)}
                            className="px-3.5 py-1.5 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Record Payment
                          </button>
                          <button
                            onClick={() => {
                              setSelectedStudent(student);
                              if (student.current_record) fetchHistory(student.current_record.id);
                            }}
                            disabled={!student.current_record}
                            className="p-2 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-100 hover:text-[#1E293B] transition-colors disabled:opacity-40"
                            title="View History"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Modal */}
      <AnimatePresence>
        {isPaymentModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm no-print">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-slate-200"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-[#1E293B] rounded-lg flex items-center justify-center text-white">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#1E293B]">Process Payment</h2>
                    <p className="text-xs text-slate-500">{selectedStudent?.first_name} {selectedStudent?.last_name}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:bg-slate-200 hover:text-[#1E293B] rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={processPayment} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                {previousDebt > 0 && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between tabular-nums">
                    <div className="flex items-center gap-2.5">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-rose-900">Historical Debt</p>
                        <p className="text-base font-bold text-rose-700">₦{previousDebt.toLocaleString()}</p>
                      </div>
                    </div>
                    <p className="text-xs text-rose-600 font-medium">From prior terms</p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Academic Session</label>
                    <select
                      value={paymentData.session}
                      onChange={(e) => setPaymentData({ ...paymentData, session: e.target.value })}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm font-medium text-[#1E293B] tabular-nums"
                    >
                      {getAcademicSessions(settings?.current_session).map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Term</label>
                    <select
                      value={paymentData.term}
                      onChange={(e) => setPaymentData({ ...paymentData, term: e.target.value })}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm font-medium text-[#1E293B]"
                    >
                      <option value="1st">1st Term</option>
                      <option value="2nd">2nd Term</option>
                      <option value="3rd">3rd Term</option>
                    </select>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Itemized Fee List ({paymentData.fee_items.length})
                    </p>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={loadClassStandardIntoModal}
                        className="text-[11px] font-semibold text-slate-600 hover:text-[#1B4FD8]"
                      >
                        Load Class List
                      </button>
                      <button
                        type="button"
                        onClick={addModalFeeItem}
                        className="text-[11px] font-semibold text-[#1B4FD8] hover:underline inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" />
                        Add Item
                      </button>
                    </div>
                  </div>
                  {paymentData.fee_items.length > 0 ? (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {paymentData.fee_items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-4 text-[11px] font-mono text-slate-400 text-right shrink-0">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => updateModalFeeItem(idx, 'name', e.target.value)}
                            placeholder="Item label (e.g. Books)"
                            className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-slate-200 rounded text-xs text-[#1E293B] focus:border-[#1B4FD8] outline-none"
                          />
                          <div className="relative w-24 shrink-0">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">₦</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={item.amount === 0 ? '' : item.amount}
                              onChange={(e) => updateModalFeeItem(idx, 'amount', e.target.value)}
                              placeholder="0"
                              className="w-full pl-5 pr-1.5 py-1.5 bg-white border border-slate-200 rounded text-xs font-mono font-semibold text-[#1E293B] focus:border-[#1B4FD8] outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeModalFeeItem(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                            title="Remove item"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Click <strong>+ Add Item</strong> to break down or add extra items — everything sums automatically.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {paymentData.fee_items.length > 0 ? 'Auto-Summed Term Fee (₦)' : 'Gross Term Fee (₦)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      readOnly={paymentData.fee_items.length > 0}
                      value={paymentData.fee_items.length > 0 ? sumFeeItems(paymentData.fee_items) : paymentData.total_amount}
                      onChange={(e) => setPaymentData({ ...paymentData, total_amount: e.target.value })}
                      className={`w-full px-3.5 py-2 border border-slate-200 rounded-lg outline-none font-semibold text-sm ${
                        paymentData.fee_items.length > 0
                          ? 'bg-blue-50/50 text-[#1B4FD8] font-mono'
                          : 'bg-slate-50 text-[#1E293B] focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Waiver / Scholarship (₦)</label>
                    <input
                      type="number"
                      min="0"
                      max={Number(paymentData.total_amount || 0)}
                      value={paymentData.waiver_amount}
                      onChange={(e) => setPaymentData({ ...paymentData, waiver_amount: e.target.value })}
                      className="w-full px-3.5 py-2 bg-blue-50/50 border border-blue-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-[#1B4FD8]"
                    />
                  </div>
                </div>

                {Number(paymentData.waiver_amount || 0) > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-[#1B4FD8] mb-1">Waiver / Scholarship Reason *</label>
                    <input
                      type="text"
                      required
                      value={paymentData.waiver_reason}
                      onChange={(e) => setPaymentData({ ...paymentData, waiver_reason: e.target.value })}
                      placeholder="e.g., Merit Scholarship, Staff Child Discount, Orphan Grant"
                      className="w-full px-3.5 py-2 bg-blue-50/30 border border-blue-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] outline-none text-xs text-[#1E293B]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="px-3.5 py-2 bg-[#F8FAFC] border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Net Payable</span>
                    <span className="font-bold text-[#1E293B]">
                      ₦{Math.max(0, Number(paymentData.total_amount || 0) - Math.min(Number(paymentData.total_amount || 0), Math.max(0, Number(paymentData.waiver_amount || 0)))).toLocaleString()}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between text-xs">
                    <span className="text-rose-700 font-medium">Balance Due</span>
                    <span className="font-bold text-rose-700">
                      ₦{(() => {
                        const currentPaid = selectedStudent?.fee_records?.find((f: any) =>
                          f.term === paymentData.term && f.session === paymentData.session
                        )?.amount_paid || 0;
                        const gross = Number(paymentData.total_amount || 0);
                        const waiver = Math.min(gross, Math.max(0, Number(paymentData.waiver_amount || 0)));
                        const net = Math.max(0, gross - waiver);
                        return Math.max(0, net - Number(currentPaid)).toLocaleString();
                      })()}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#16A34A] mb-1">Amount Paying Now (₦)</label>
                  <input
                    type="number"
                    min="0"
                    value={paymentData.amount}
                    onChange={(e) => setPaymentData({ ...paymentData, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg focus:bg-white focus:border-[#16A34A] focus:ring-2 focus:ring-[#16A34A]/15 outline-none font-bold text-[#1E293B] text-lg tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Payment Method</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {['Cash', 'Bank Transfer', 'POS', 'Online'].map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentData({ ...paymentData, method: method as any })}
                        className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                          paymentData.method === method
                            ? 'bg-[#1B4FD8] border-[#1B4FD8] text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Notes / Remarks</label>
                  <textarea
                    value={paymentData.notes}
                    onChange={(e) => setPaymentData({ ...paymentData, notes: e.target.value })}
                    placeholder="Optional transaction reference, bank teller, or waiver note..."
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm text-[#1E293B] h-16 resize-none"
                  />
                </div>

                <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Payment will be applied to <span className="font-semibold">{paymentData.term} Term, {paymentData.session}</span>.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 bg-[#1B4FD8] text-white rounded-lg text-sm font-semibold hover:bg-[#1846C2] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Payment
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Invoice History Modal */}
      <AnimatePresence>
        {isHistoryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsHistoryModalOpen(false)}
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative bg-white w-full max-w-2xl rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-[#1B4FD8] rounded-lg flex items-center justify-center text-white">
                    <History className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#1E293B]">Invoice History</h2>
                    <p className="text-xs text-slate-500">{selectedStudent?.first_name} {selectedStudent?.last_name}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsHistoryModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:bg-slate-200 hover:text-[#1E293B] rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 max-h-[65vh] overflow-y-auto">
                {transactions.length > 0 ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {transactions.map((tx) => (
                        <div key={tx.id} className="p-4 bg-[#F8FAFC] rounded-xl border border-slate-200 flex items-start gap-3">
                          <div className="p-2 bg-white rounded-lg border border-slate-200 shrink-0">
                            <Receipt className="w-4 h-4 text-[#1B4FD8]" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <p className="text-base font-bold text-[#1E293B] tabular-nums">₦{Number(tx.amount).toLocaleString()}</p>
                              <span className="px-2 py-0.5 bg-[#1B4FD8]/10 text-[#1B4FD8] rounded text-[11px] font-semibold">
                                {tx.payment_method}
                              </span>
                            </div>
                            <div className="space-y-1 text-xs text-slate-500">
                              <p className="font-mono text-[11px] text-slate-600 truncate">
                                {tx.receipt_number || `REC-${String(tx.id).padStart(5, '0')}`}
                              </p>
                              <div className="flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="tabular-nums truncate">
                                  {new Date(tx.transaction_date).toLocaleDateString(undefined, {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })}
                                </span>
                              </div>
                              <p className="font-medium text-[#1B4FD8]">{tx.term} Term · {tx.session}</p>
                              {tx.cashier && (
                                <div className="flex items-center gap-1.5">
                                  <UserRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="truncate">Cashier: {tx.cashier.name}</span>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => openReceiptFromTransaction(tx, selectedStudent)}
                                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4FD8] hover:underline"
                              >
                                <Printer className="w-3 h-3" />
                                Print Receipt
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
                      <div className="p-4 bg-[#1E293B] rounded-xl text-white flex items-center gap-3.5">
                        <div className="p-2 bg-white/10 rounded-lg">
                          <Wallet className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-300">Total Paid</p>
                          <p className="text-lg font-bold">₦{transactions.reduce((sum, tx) => sum + Number(tx.amount), 0).toLocaleString()}</p>
                        </div>
                      </div>

                      {(() => {
                        const record = selectedStudent?.fee_records?.find((f: any) =>
                          f.term === selectedTerm && f.session === selectedSession
                        );
                        const balance = record ? computeFeeSummary(record).balance : 0;

                        return (
                          <div className={`p-4 rounded-xl flex items-center gap-3.5 text-white ${
                            balance > 0 ? 'bg-rose-600' : 'bg-[#16A34A]'
                          }`}>
                            <div className="p-2 bg-white/15 rounded-lg">
                              <AlertCircle className="w-5 h-5 text-white" />
                            </div>
                            <div>
                              <p className="text-xs text-white/85">
                                {balance > 0 ? 'Balance Owing' : 'Account Status'}
                              </p>
                              <p className="text-lg font-bold">
                                {balance > 0 ? `₦${balance.toLocaleString()} Due` : 'Fully Paid'}
                              </p>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-14 text-center space-y-2">
                    <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400">
                      <Receipt className="w-6 h-6" />
                    </div>
                    <p className="text-base font-bold text-[#1E293B]">No Transactions Found</p>
                    <p className="text-sm text-slate-500">No payments recorded for this period.</p>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
                <button
                  onClick={() => setIsHistoryModalOpen(false)}
                  className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg text-sm font-semibold hover:bg-[#1846C2] transition-colors"
                >
                  Close History
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Official Printable Receipt Modal */}
      <AnimatePresence>
        {receiptPreview && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            >
              <div id="printable-receipt" className="p-6 space-y-4 text-[#1E293B] bg-white">
                <div className="text-center border-b border-dashed border-slate-300 pb-4">
                  {settings?.school_logo_url && (
                    <img src={settings.school_logo_url} alt="School Logo" className="w-12 h-12 mx-auto mb-2 object-contain" />
                  )}
                  <h2 className="text-lg font-extrabold tracking-tight uppercase">{settings?.school_name || 'Bright Future College'}</h2>
                  <p className="text-xs text-slate-500">{settings?.school_address || 'Wukari, Taraba State'}</p>
                  <p className="mt-2 inline-block px-3 py-1 bg-slate-100 rounded-md text-xs font-bold tracking-wider uppercase">
                    Official Tuition Receipt
                  </p>
                </div>

                <div className="space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Receipt No:</span>
                    <span className="font-mono font-bold">{receiptPreview.receiptNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Date:</span>
                    <span className="font-medium">
                      {new Date(receiptPreview.date).toLocaleString(undefined, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Student Name:</span>
                    <span className="font-bold">{receiptPreview.studentName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Admission No:</span>
                    <span className="font-mono font-semibold">{receiptPreview.admissionNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Class:</span>
                    <span className="font-semibold">{receiptPreview.className}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Academic Period:</span>
                    <span className="font-semibold">{receiptPreview.term} Term · {receiptPreview.session}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Method:</span>
                    <span className="font-semibold">{receiptPreview.paymentMethod}</span>
                  </div>
                </div>

                {Array.isArray(receiptPreview.feeItems) && receiptPreview.feeItems.length > 0 && (
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl space-y-1 text-[11px] tabular-nums">
                    <p className="font-bold uppercase tracking-wider text-slate-500 text-[10px] mb-1">Itemized Fee Schedule</p>
                    {receiptPreview.feeItems.map((it: any, idx: number) => (
                      <div key={idx} className="flex justify-between">
                        <span className="text-slate-600">{it.name}</span>
                        <span className="font-mono font-semibold text-slate-800">₦{Number(it.amount).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-600 font-medium">Amount Paid Now</span>
                    <span className="text-lg font-extrabold text-[#16A34A]">₦{Number(receiptPreview.amount).toLocaleString()}</span>
                  </div>
                  <div className="border-t border-slate-200 pt-2 flex justify-between">
                    <span className="text-slate-500">Gross Term Fee</span>
                    <span className="font-semibold">₦{Number(receiptPreview.grossTotal ?? receiptPreview.totalAmount).toLocaleString()}</span>
                  </div>
                  {Number(receiptPreview.waiverAmount || 0) > 0 && (
                    <div className="flex justify-between text-[#1B4FD8]">
                      <span>Waiver{receiptPreview.waiverReason ? ` (${receiptPreview.waiverReason})` : ''}</span>
                      <span className="font-semibold">-₦{Number(receiptPreview.waiverAmount).toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Net Payable</span>
                    <span className="font-semibold">₦{Number(receiptPreview.totalAmount).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Cumulative Paid (Term)</span>
                    <span className="font-semibold">₦{Number(receiptPreview.amountPaid).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Remaining Balance</span>
                    <span className={`font-bold ${receiptPreview.balance > 0 ? 'text-rose-600' : 'text-[#16A34A]'}`}>
                      {receiptPreview.balance > 0 ? `₦${Number(receiptPreview.balance).toLocaleString()}` : 'CLEARED'}
                    </span>
                  </div>
                </div>

                {receiptPreview.notes && (
                  <p className="text-[11px] text-slate-500 italic">Note: {receiptPreview.notes}</p>
                )}

                <div className="pt-3 border-t border-dashed border-slate-300 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Received by: <strong className="text-slate-700">{receiptPreview.cashierName}</strong></span>
                  <span>Thank you</span>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 no-print">
                <button
                  type="button"
                  onClick={() => setReceiptPreview(null)}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100 transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#1B4FD8] text-white rounded-lg text-xs font-semibold hover:bg-[#1846C2] transition-colors inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Receipt
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
