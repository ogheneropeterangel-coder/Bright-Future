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
  UserRound
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Student, Class, FeeRecord, FeeTransaction } from '../../types';
import { useAuth } from '../../context/AuthContext';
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
  
  const [paymentData, setPaymentData] = useState({
    amount: '',
    total_amount: '',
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
      fetchInitialData();
    }
  }, [settings]);

  useEffect(() => {
    if (selectedSession && selectedTerm) {
      fetchStudents();
    }
  }, [selectedClass, filterStatus, selectedSession, selectedTerm]);

  async function fetchInitialData() {
    try {
      const [
        { data: classesData },
        { data: standardsData }
      ] = await Promise.all([
        supabase.from('classes').select('*').order('class_name'),
        supabase.from('fee_standards').select('*').eq('term', selectedTerm).eq('session', selectedSession)
      ]);
      setClasses(classesData || []);
      setFeeStandards(standardsData || []);
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  async function fetchStudents() {
    setLoading(true);
    try {
      let query = supabase
        .from('students')
        .select(`
          *,
          class:classes(class_name),
          fee_records!left(*)
        `);

      if (selectedClass !== 'all') {
        query = query.eq('class_id', selectedClass);
      }

      const { data, error } = await query.order('last_name');
      if (error) throw error;

      // Enhance students with previous debt information
      const studentsWithDebt = (data || []).map(student => {
        const records = student.fee_records || [];
        const currentRecord = records.find((f: any) => 
          f.term === selectedTerm && f.session === selectedSession
        );
        
        // Prioritize expected amount from standards
        const standard = feeStandards.find((s: any) => s.class_id === student.class_id);
        const expected = standard?.amount || (currentRecord ? Number(currentRecord.total_amount) : 0);
        const paid = currentRecord ? Number(currentRecord.amount_paid) : 0;
        const currentBalance = expected - Number(paid);

        // Calculate debt from OTHER terms/sessions
        const previousDebt = records
          .filter((r: any) => !(r.term === selectedTerm && r.session === selectedSession))
          .reduce((sum: number, r: any) => sum + (Number(r.total_amount) - Number(r.amount_paid)), 0);

        return {
          ...student,
          current_record: currentRecord,
          expected_amount: expected,
          amount_paid: paid,
          previous_debt: previousDebt,
          total_owing: currentBalance + previousDebt
        };
      });

      let filteredData = studentsWithDebt;
      if (filterStatus !== 'all') {
        filteredData = filteredData.filter(student => {
          const expected = student.expected_amount;
          const paid = student.amount_paid;
          
          if (filterStatus === 'Paid') return expected > 0 && paid >= expected;
          if (filterStatus === 'Partial') return paid > 0 && paid < expected;
          if (filterStatus === 'Not Paid') return paid === 0;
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

  async function calculateDebt(studentId: number) {
    try {
      const { data, error } = await supabase
        .from('fee_records')
        .select('*')
        .eq('student_id', studentId);
      
      if (error) throw error;
      
      // Calculate debt from all terms EXCEPT the one being selected in the modal (initially current)
      const debt = (data || []).reduce((acc, rec) => {
        // Only count as debt if it's NOT the current term/session we are looking at
        if (rec.term === settings?.current_term && rec.session === settings?.current_session) return acc;
        return acc + Number(rec.balance || 0);
      }, 0);
      
      setPreviousDebt(debt);
    } catch (error: any) {
      console.error('Error calculating debt:', error);
    }
  }

  async function openPaymentModal(student: any) {
    const record = student.fee_records?.find((f: any) => 
      f.term === settings?.current_term && f.session === settings?.current_session
    );
    
    // Prioritize expected amount from standards
    const standard = feeStandards.find(s => s.class_id === student.class_id);
    const expectedFromStandard = standard?.amount || 0;
    const currentPaid = record?.amount_paid || 0;
    const totalAmount = expectedFromStandard || record?.total_amount || 0;
    const balance = Number(totalAmount) - Number(currentPaid);

    setSelectedStudent(student);
    setPaymentData({
      amount: balance > 0 ? balance.toString() : '',
      total_amount: totalAmount.toString(),
      term: selectedTerm,
      session: selectedSession,
      method: 'Cash',
      notes: ''
    });
    
    calculateDebt(student.id);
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
      // Try getting from standard first (admin source of truth)
      const { data: standard } = await supabase
        .from('fee_standards')
        .select('amount')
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

      const totalAmount = standard?.amount || record?.total_amount || 0;
      const amountPaid = record?.amount_paid || 0;

      setPaymentData(prev => ({
        ...prev,
        total_amount: totalAmount.toString(),
        amount: (Number(totalAmount) - Number(amountPaid)).toString()
      }));

      // Re-calculate previous debt excluding the newly selected term/session
      const { data: allRecords } = await supabase
        .from('fee_records')
        .select('balance, term, session')
        .eq('student_id', selectedStudent.id);

      const debt = (allRecords || []).reduce((acc, rec) => {
        if (rec.term === paymentData.term && rec.session === paymentData.session) return acc;
        return acc + Number(rec.balance || 0);
      }, 0);
      setPreviousDebt(debt);

    } catch (error: any) {
      toast.error('Failed to update term totals');
    }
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

  async function processPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent || isSubmitting) return;

    const amount = Number(paymentData.amount);
    const totalAmount = Number(paymentData.total_amount);

    if (amount <= 0 && !recordExistsForTotalChange) {
      toast.error('Please enter a valid amount');
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Get current record for the selected term/session
      const { data: record, error: fetchError } = await supabase
        .from('fee_records')
        .select('*')
        .eq('student_id', selectedStudent.id)
        .eq('term', paymentData.term)
        .eq('session', paymentData.session)
        .maybeSingle();

      if (fetchError) throw fetchError;

      let currentPaid = Number(record?.amount_paid || 0);
      let newPaid = currentPaid + amount;
      
      let status: 'Paid' | 'Partial' | 'Not Paid' = 'Not Paid';
      if (newPaid >= totalAmount) status = 'Paid';
      else if (newPaid > 0) status = 'Partial';

      const upsertData: any = {
        student_id: selectedStudent.id,
        term: paymentData.term,
        session: paymentData.session,
        total_amount: totalAmount,
        amount_paid: newPaid,
        status: status,
        results_locked: status !== 'Paid',
        last_updated_by: profile?.id,
        updated_at: new Date().toISOString()
      };

      const { data: updatedRecord, error: recordError } = await supabase
        .from('fee_records')
        .upsert(upsertData, { onConflict: 'student_id,term,session' })
        .select()
        .single();

      if (recordError) throw recordError;
      
      // 2. Log Transaction if amount > 0
      if (amount > 0) {
        const { error: txError } = await supabase
          .from('fee_transactions')
          .insert({
            student_id: selectedStudent.id,
            fee_record_id: updatedRecord.id,
            amount: amount,
            payment_method: paymentData.method,
            received_by: profile?.id,
            term: paymentData.term,
            session: paymentData.session,
            notes: paymentData.notes
          });
        if (txError) throw txError;
      }

      toast.success('Payment processed successfully');
      setIsPaymentModalOpen(false);
      fetchStudents();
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
    f.term === settings?.current_term && f.session === settings?.current_session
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

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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
            {['2024/2025', '2025/2026', '2026/2027'].map(s => (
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
                  const expected = student.expected_amount;
                  const paid = student.amount_paid;

                  const isPaid = expected > 0 && paid >= expected;
                  const isPartial = paid > 0 && paid < expected;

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
                              <span className="text-slate-500">Expected: </span>
                              <span className="font-semibold text-[#1E293B]">₦{expected.toLocaleString()}</span>
                              <span className="text-slate-300 mx-1.5">·</span>
                              <span className="text-slate-500">Paid: </span>
                              <span className="font-semibold text-[#16A34A]">₦{paid.toLocaleString()}</span>
                            </div>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-500 ${
                                totalBalance <= 0 ? 'bg-[#16A34A]' :
                                expected > 0 && (paid / expected) > 0.5 ? 'bg-amber-500' : 'bg-rose-500'
                              }`}
                              style={{ width: `${expected > 0 ? Math.min((paid / expected) * 100, 100) : 0}%` }}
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
                            onClick={() => student.current_record && fetchHistory(student.current_record.id)}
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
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
                      {['2023/2024', '2024/2025', '2025/2026', '2026/2027'].map(s => (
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Term Total Fee (₦)</label>
                    <input
                      type="number"
                      required
                      value={paymentData.total_amount}
                      onChange={(e) => setPaymentData({ ...paymentData, total_amount: e.target.value })}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-semibold text-sm text-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Term Balance Due</label>
                    <div className="w-full px-3.5 py-2 bg-rose-50 border border-rose-200 rounded-lg font-semibold text-sm text-rose-700">
                      ₦{(() => {
                        const currentPaid = selectedStudent?.fee_records?.find((f: any) =>
                          f.term === paymentData.term && f.session === paymentData.session
                        )?.amount_paid || 0;
                        return (Number(paymentData.total_amount) - Number(currentPaid)).toLocaleString();
                      })()}
                    </div>
                  </div>
                </div>

                <div className="px-3.5 py-2.5 bg-[#F8FAFC] border border-slate-200 rounded-lg flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-500 font-medium">Class Standard Fee</span>
                  <span className="font-bold text-[#1E293B]">
                    {(() => {
                      const standard = feeStandards.find(s => s.class_id === selectedStudent?.class_id && s.term === paymentData.term && s.session === paymentData.session);
                      return standard ? `₦${Number(standard.amount).toLocaleString()}` : 'Not Set';
                    })()}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#16A34A] mb-1">Amount Paying Now (₦)</label>
                  <input
                    type="number"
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
                    placeholder="Optional transaction reference or note..."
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

      <AnimatePresence>
        {isHistoryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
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
                          f.term === settings?.current_term && f.session === settings?.current_session
                        );
                        const balance = record ? Number(record.total_amount) - Number(record.amount_paid) : 0;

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
    </div>
  );
}
