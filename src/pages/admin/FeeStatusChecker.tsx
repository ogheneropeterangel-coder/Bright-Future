import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { 
  Users, 
  Search, 
  Filter, 
  Wallet,
  CheckCircle,
  AlertCircle,
  Download,
  AlertTriangle,
  Lock,
  Unlock,
  X,
  History,
  Receipt,
  Calendar,
  CreditCard,
  UserRound
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Class } from '../../types';
import { useAuth } from '../../context/AuthContext';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';

export default function FeeStatusChecker() {
  const { settings } = useAuth();
  const [students, setStudents] = useState<any[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [feeStandards, setFeeStandards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [filterType, setFilterType] = useState<'all' | 'paid' | 'partial' | 'owing'>('all');
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedTerm, setSelectedTerm] = useState<string>('');
  
  // Modal State
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (settings) {
      setSelectedSession(settings.current_session);
      setSelectedTerm(settings.current_term);
    }
  }, [settings]);

  useEffect(() => {
    if (selectedSession && selectedTerm) {
      fetchInitialData();
      fetchStudents();
    }
  }, [selectedClass, selectedSession, selectedTerm]);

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
      setStudents(data || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function openStudentDetails(student: any) {
    setSelectedStudent(student);
    setIsModalOpen(true);
    setTransactions([]);
    
    // Find the relevant fee record
    const record = student.fee_records?.find((f: any) => 
      f.term === selectedTerm && f.session === selectedSession
    );

    if (record) {
      setLoadingTransactions(true);
      try {
        const { data, error } = await supabase
          .from('fee_transactions')
          .select('*, cashier:profiles!fee_transactions_received_by_fkey(name)')
          .eq('fee_record_id', record.id)
          .order('transaction_date', { ascending: false });

        if (error) throw error;
        setTransactions(data || []);
      } catch (error: any) {
        toast.error('Failed to load payment history');
      } finally {
        setLoadingTransactions(false);
      }
    }
  }

  const processedStudents = students.filter(student => {
    const isActive = !student.status || student.status === 'Active';
    if (!isActive) return false;

    const record = student.fee_records?.find((f: any) => 
      f.term === selectedTerm && f.session === selectedSession
    );
    const standard = feeStandards.find(s => s.class_id === student.class_id);
    const matchesSearch = `${student.first_name} ${student.last_name} ${student.admission_number}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    
    if (!matchesSearch) return false;
    
    const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
    const paid = record ? Number(record.amount_paid) : 0;
    const isPaid = expected > 0 && paid >= expected;
    const isPartial = paid > 0 && paid < expected;
    const isOwing = isPartial || paid === 0;

    if (filterType === 'paid') return isPaid;
    if (filterType === 'partial') return isPartial;
    if (filterType === 'owing') return isOwing; 
    return true;
  });

  const exportToExcel = () => {
    const data = processedStudents.map(s => {
      const record = s.fee_records?.find((f: any) => 
        f.term === selectedTerm && f.session === selectedSession
      );
      return {
        'Admission No': s.admission_number,
        'First Name': s.first_name,
        'Last Name': s.last_name,
        'Class': s.class?.class_name,
        'Payment Status': record?.status || 'Owing',
        'Result Visibility': record?.results_locked === false ? 'Visible' : 'Restricted',
        'Last Updated': record ? new Date(record.updated_at).toLocaleDateString() : 'N/A'
      };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Fee Status");
    XLSX.writeFile(wb, `Fee_Status_${settings?.current_term}_${settings?.current_session}.xlsx`);
    toast.success('Fee status report exported');
  };

  const totals = {
    paid: processedStudents.filter(s => {
      const record = s.fee_records?.find((f: any) => 
        f.term === selectedTerm && f.session === selectedSession
      );
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
      const paid = record ? Number(record.amount_paid) : 0;
      return expected > 0 && paid >= expected;
    }).length,
    partial: processedStudents.filter(s => {
      const record = s.fee_records?.find((f: any) => 
        f.term === selectedTerm && f.session === selectedSession
      );
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
      const paid = record ? Number(record.amount_paid) : 0;
      return paid > 0 && paid < expected;
    }).length,
    notPaid: processedStudents.filter(s => {
      const record = s.fee_records?.find((f: any) => 
        f.term === selectedTerm && f.session === selectedSession
      );
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
      const paid = record ? Number(record.amount_paid) : 0;
      return paid === 0;
    }).length
  };

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Fee Status Checker</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor fee compliance · {selectedTerm} Term · {selectedSession}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-white p-1 rounded-lg border border-slate-200">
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
          <button
            onClick={exportToExcel}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-[#1B4FD8] text-white rounded-lg font-semibold hover:bg-[#1846C2] transition-colors text-sm whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-xl border border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Active Students</p>
          <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-1">{processedStudents.length}</p>
        </div>
        <div className="p-5 bg-white rounded-xl border border-slate-200">
          <p className="text-xs font-medium text-[#16A34A]">Fully Paid</p>
          <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-1">{totals.paid}</p>
        </div>
        <div className="p-5 bg-white rounded-xl border border-slate-200">
          <p className="text-xs font-medium text-amber-700">Partially Paid</p>
          <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-1">{totals.partial}</p>
        </div>
        <div className="p-5 bg-white rounded-xl border border-slate-200">
          <p className="text-xs font-medium text-rose-700">Not Paid / Owing</p>
          <p className="text-2xl font-bold text-[#1E293B] tabular-nums mt-1">{totals.notPaid}</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search student by name or admission number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-[#1E293B] focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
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
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            {([
              { key: 'all', label: 'All' },
              { key: 'paid', label: 'Paid' },
              { key: 'partial', label: 'Partial' },
              { key: 'owing', label: 'Owing' },
            ] as const).map(tab => (
              <button
                key={tab.key}
                onClick={() => setFilterType(tab.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  filterType === tab.key
                    ? 'bg-white text-[#1E293B] shadow-sm'
                    : 'text-slate-600 hover:text-[#1E293B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-semibold">
              <tr>
                <th className="px-6 py-3.5">Student</th>
                <th className="px-6 py-3.5 text-center">Payment Status</th>
                <th className="px-6 py-3.5 text-center">Result Visibility</th>
                <th className="px-6 py-3.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [1, 2, 3].map(i => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={4} className="px-6 py-5"><div className="h-4 bg-slate-100 rounded w-full"></div></td>
                  </tr>
                ))
              ) : processedStudents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-sm text-slate-500">
                    No students match the selected fee filters.
                  </td>
                </tr>
              ) : processedStudents.map((student) => {
                const record = student.fee_records?.find((f: any) =>
                  f.term === selectedTerm && f.session === selectedSession
                );
                const standard = feeStandards.find(s => s.class_id === student.class_id);

                const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
                const paid = record ? Number(record.amount_paid) : 0;
                const currentBalance = expected - paid;

                const isPaid = expected > 0 && paid >= expected;
                const isPartial = paid > 0 && paid < expected;

                const totalDebt = (student.fee_records || []).reduce((sum: number, r: any) => {
                  if (r.term === selectedTerm && r.session === selectedSession) {
                    return sum + Math.max(0, currentBalance);
                  }
                  return sum + Math.max(0, Number(r.total_amount) - Number(r.amount_paid));
                }, 0);

                const isLocked = record ? record.results_locked : true;

                return (
                  <tr
                    key={student.id}
                    onClick={() => openStudentDetails(student)}
                    className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0 ${
                          isPaid ? 'bg-emerald-50 text-[#16A34A]' : isPartial ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {student.first_name[0]}{student.last_name[0]}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-[#1E293B] group-hover:text-[#1B4FD8] transition-colors">
                            {student.first_name} {student.last_name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {student.class?.class_name || 'Unassigned'} · <span className="font-mono">{student.admission_number}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-center tabular-nums">
                      <div className="flex flex-col items-center gap-0.5">
                        <span className={`px-2.5 py-0.5 font-semibold text-xs rounded-md ${
                          isPaid
                            ? 'bg-emerald-50 text-[#16A34A]'
                            : isPartial ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {isPaid ? 'Fully Paid' : isPartial ? 'Partial Payment' : 'Not Paid'}
                        </span>
                        {currentBalance > 0 && (
                          <span className="text-xs font-medium text-rose-600">
                            ₦{currentBalance.toLocaleString()} due
                          </span>
                        )}
                        {totalDebt > currentBalance && (
                          <span className="text-[11px] font-medium text-amber-700">
                            Total ₦{totalDebt.toLocaleString()} debt
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-center">
                      {isLocked ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <Lock className="w-3.5 h-3.5" />
                          Restricted
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4FD8]">
                          <Unlock className="w-3.5 h-3.5" />
                          Visible
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <span className="text-xs font-semibold text-[#1B4FD8] group-hover:underline">
                        View History
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment History Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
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
                  <div className="w-9 h-9 bg-[#1E293B] rounded-lg flex items-center justify-center text-white">
                    <History className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#1E293B]">Payment History</h2>
                    <p className="text-xs text-slate-500">{selectedStudent?.first_name} {selectedStudent?.last_name}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-[#1E293B] hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 max-h-[70vh] overflow-y-auto">
                {loadingTransactions ? (
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <div className="w-9 h-9 border-2 border-slate-200 border-t-[#1B4FD8] rounded-full animate-spin" />
                    <p className="text-xs font-medium text-slate-500">Fetching transactions...</p>
                  </div>
                ) : transactions.length > 0 ? (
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
                              <div className="flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="font-mono tabular-nums truncate">REC: {tx.receipt_number}</span>
                              </div>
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

                    {(() => {
                      const record = selectedStudent?.fee_records?.find((f: any) =>
                        f.term === selectedTerm && f.session === selectedSession
                      );
                      const standard = feeStandards.find(s => s.class_id === selectedStudent?.class_id);
                      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
                      const paid = record ? Number(record.amount_paid) : 0;
                      const balance = expected - paid;

                      return (
                        <div className="grid grid-cols-3 gap-3 tabular-nums">
                          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-center">
                            <p className="text-xs text-slate-500 mb-0.5">Expected (Term)</p>
                            <p className="text-sm font-bold text-[#1E293B]">{expected > 0 ? `₦${expected.toLocaleString()}` : 'Not Set'}</p>
                          </div>
                          <div className="p-3.5 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
                            <p className="text-xs text-[#16A34A] mb-0.5">Paid (Term)</p>
                            <p className="text-sm font-bold text-[#16A34A]">₦{paid.toLocaleString()}</p>
                          </div>
                          <div className={`p-3.5 rounded-xl border text-center ${balance > 0 ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
                            <p className={`text-xs mb-0.5 ${balance > 0 ? 'text-rose-700' : 'text-slate-500'}`}>Balance (Term)</p>
                            <p className={`text-sm font-bold ${balance > 0 ? 'text-rose-700' : 'text-[#16A34A]'}`}>
                              {balance > 0 ? `₦${balance.toLocaleString()}` : expected > 0 ? 'Fully Paid' : 'Settled'}
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
                      <div className="p-4 bg-[#1E293B] rounded-xl text-white flex items-center gap-3.5">
                        <div className="p-2 bg-white/10 rounded-lg">
                          <Wallet className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-300">Total Paid (Recorded)</p>
                          <p className="text-lg font-bold">₦{transactions.reduce((sum, tx) => sum + Number(tx.amount), 0).toLocaleString()}</p>
                        </div>
                      </div>

                      {(() => {
                        const currentRecord = selectedStudent?.fee_records?.find((f: any) =>
                          f.term === selectedTerm && f.session === selectedSession
                        );
                        const standard = feeStandards.find(s => s.class_id === selectedStudent?.class_id);
                        const currentExpected = standard?.amount || (currentRecord ? Number(currentRecord.total_amount) : 0);
                        const currentPaid = currentRecord ? Number(currentRecord.amount_paid) : 0;
                        const currentTermBalance = Math.max(0, currentExpected - currentPaid);

                        const totalDebt = (selectedStudent?.fee_records || []).reduce((sum: number, r: any) => {
                          if (r.term === selectedTerm && r.session === selectedSession) {
                            return sum + currentTermBalance;
                          }
                          return sum + Math.max(0, Number(r.total_amount) - Number(r.amount_paid));
                        }, 0) || currentTermBalance;

                        return (
                          <div className={`p-4 rounded-xl flex items-center gap-3.5 text-white ${
                            totalDebt > 0 ? 'bg-rose-600' : 'bg-[#16A34A]'
                          }`}>
                            <div className="p-2 bg-white/15 rounded-lg">
                              <AlertCircle className="w-5 h-5 text-white" />
                            </div>
                            <div>
                              <p className="text-xs text-white/85">
                                {totalDebt > 0 ? 'Total Outstanding' : 'Account Status'}
                              </p>
                              <p className="text-lg font-bold">
                                {totalDebt > 0 ? `₦${totalDebt.toLocaleString()} Due` : 'Fully Settled'}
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
                    <p className="text-sm text-slate-500">No payments have been recorded for this term.</p>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2 bg-[#1E293B] text-white rounded-lg text-sm font-semibold hover:bg-slate-800 transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
