import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { 
  Users, 
  Search, 
  Filter, 
  Wallet,
  AlertCircle,
  Download,
  AlertTriangle,
  History,
  Receipt,
  Calendar,
  CreditCard,
  UserRound,
  TrendingDown,
  ArrowRight,
  TrendingUp,
  X,
  Loader2,
  CheckCircle2
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Class } from '../../types';
import { useAuth } from '../../context/AuthContext';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';

export default function DebtManagement() {
  const { settings } = useAuth();
  const [students, setStudents] = useState<any[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [feeStandards, setFeeStandards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [selectedTerm, setSelectedTerm] = useState<string>('');
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  
  // Modal State
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [feeTransactions, setFeeTransactions] = useState<any[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  async function fetchTransactions(student: any) {
    setLoadingTransactions(true);
    try {
      // Get all fee records for this student first to get their IDs
      const { data: records } = await supabase
        .from('fee_records')
        .select('id')
        .eq('student_id', student.id);
      
      if (records && records.length > 0) {
        const recordIds = records.map(r => r.id);
        const { data: txData, error } = await supabase
          .from('fee_transactions')
          .select('*, cashier:profiles!fee_transactions_received_by_fkey(name)')
          .in('fee_record_id', recordIds)
          .order('transaction_date', { ascending: false });
        
        if (error) throw error;
        setFeeTransactions(txData || []);
      } else {
        setFeeTransactions([]);
      }
    } catch (error: any) {
      toast.error('Error fetching history: ' + error.message);
    } finally {
      setLoadingTransactions(false);
    }
  }

  useEffect(() => {
    if (selectedStudent && isModalOpen) {
      fetchTransactions(selectedStudent);
    }
  }, [selectedStudent, isModalOpen]);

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
  }, [selectedClass, selectedSession, selectedTerm, filterStatus]);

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

  const processedStudents = students.filter(student => {
    const matchesSearch = `${student.first_name} ${student.last_name} ${student.admission_number}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    
    if (!matchesSearch) return false;

    const currentRecord = student.fee_records?.find((f: any) => 
      f.term === selectedTerm && f.session === selectedSession
    );

    const standard = feeStandards.find(s => s.class_id === student.class_id);
    const expected = standard?.amount || (currentRecord ? Number(currentRecord.total_amount) : 0);
    const paid = currentRecord ? Number(currentRecord.amount_paid) : 0;
    const currentBalance = expected - paid;

    // If filter status is set, check against current term record
    if (filterStatus !== 'all') {
      const isPaid = expected > 0 && paid >= expected;
      const isPartial = paid > 0 && paid < expected;
      const isNotPaid = paid === 0;

      if (filterStatus === 'Not Paid' && !isNotPaid) return false;
      if (filterStatus === 'Partial' && !isPartial) return false;
      if (filterStatus === 'Paid' && !isPaid) return false;
    }

    // A debtor is someone who has a balance in ANY term or specifically the selected term
    const hasCurrentDebt = currentBalance > 0;
    const hasPreviousDebt = student.fee_records?.some((f: any) => 
      (f.term !== selectedTerm || f.session !== selectedSession) && Number(f.balance) > 0
    );

    return hasCurrentDebt || hasPreviousDebt;
  });

  const exportToExcel = () => {
    const data = processedStudents.map(s => {
      const currentRecord = s.fee_records?.find((f: any) => 
        f.term === selectedTerm && f.session === selectedSession
      );
      const totalPaid = s.fee_records?.reduce((sum: number, f: any) => sum + Number(f.amount_paid), 0) || 0;
      const totalBalance = s.fee_records?.reduce((sum: number, f: any) => sum + Number(f.balance), 0) || 0;
      const carriedOver = s.fee_records?.filter((f: any) => f.term !== selectedTerm || f.session !== selectedSession)
                                     .reduce((sum: number, f: any) => sum + Number(f.balance), 0) || 0;

      return {
        'Admission No': s.admission_number,
        'Full Name': `${s.first_name} ${s.last_name}`,
        'Class': s.class?.class_name,
        'Term Paid': currentRecord?.amount_paid || 0,
        'Term Balance': currentRecord?.balance || 0,
        'Carried Over Debt': carriedOver,
        'Total Outstanding': totalBalance,
        'Total Ever Paid': totalPaid
      };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Debtors List");
    XLSX.writeFile(wb, `Debtors_Report_${selectedTerm}_${selectedSession}.xlsx`);
    toast.success('Debtor report exported');
  };

  const totals = React.useMemo(() => {
    const currentDebtCount = students.filter(s => {
      const record = s.fee_records?.find((f: any) => f.term === selectedTerm && f.session === selectedSession);
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
      const paid = record ? Number(record.amount_paid) : 0;
      return expected > 0 && (expected - paid) > 0;
    }).length;

    const partialDebtorsCount = students.filter(s => {
      const record = s.fee_records?.find((f: any) => f.term === selectedTerm && f.session === selectedSession);
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
      const paid = record ? Number(record.amount_paid) : 0;
      return expected > 0 && paid > 0 && paid < expected;
    }).length;

    const stats = processedStudents.reduce((acc, s) => {
      const current = s.fee_records?.find((f: any) => f.term === selectedTerm && f.session === selectedSession);
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (current ? Number(current.total_amount) : 0);
      const paid = current ? Number(current.amount_paid) : 0;
      const currentBalance = Math.max(0, expected - Number(paid));

      const carried = s.fee_records?.filter((f: any) => f.term !== selectedTerm || f.session !== selectedSession)
                                 .reduce((sum: number, f: any) => sum + Number(f.balance), 0) || 0;
      
      return {
        currentDebt: acc.currentDebt + currentBalance,
        carriedOver: acc.carriedOver + carried,
        total: acc.total + currentBalance + carried
      };
    }, { currentDebt: 0, carriedOver: 0, total: 0 });

    const totalStudents = students.length || 1;
    const fullyPaidCount = students.filter(s => {
      const record = s.fee_records?.find((f: any) => f.term === selectedTerm && f.session === selectedSession);
      const standard = feeStandards.find(st => st.class_id === s.class_id);
      const expected = standard?.amount || (record ? Number(record.total_amount) : 0);
      const paid = record ? Number(record.amount_paid) : 0;
      return expected > 0 && paid >= expected;
    }).length;
    
    const complianceRating = Math.round((fullyPaidCount / totalStudents) * 100);

    return {
      ...stats,
      debtorsCount: currentDebtCount,
      partialDebtorsCount,
      complianceRating
    };
  }, [processedStudents, students, selectedTerm, selectedSession, feeStandards]);

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Debt Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Monitor and track outstanding student balances across terms.</p>
        </div>
        <button
          onClick={exportToExcel}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-[#1B4FD8] text-white rounded-lg text-sm font-semibold hover:bg-[#1846C2] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Export Debtors (Excel)
        </button>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="p-5 bg-white rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-slate-100 rounded-lg flex items-center justify-center text-[#1E293B] shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Debtors</p>
            <p className="text-2xl font-bold text-[#1E293B] mt-0.5">{totals.debtorsCount}</p>
          </div>
        </div>
        <div className="p-5 bg-white rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center text-amber-700 shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Partial Payers</p>
            <p className="text-2xl font-bold text-[#1E293B] mt-0.5">{totals.partialDebtorsCount}</p>
          </div>
        </div>
        <div className="p-5 bg-white rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-rose-50 rounded-lg flex items-center justify-center text-rose-700 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Debt</p>
            <p className="text-2xl font-bold text-rose-700 mt-0.5">₦{totals.total.toLocaleString()}</p>
          </div>
        </div>
        <div className="p-5 bg-white rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-[#1B4FD8]/10 rounded-lg flex items-center justify-center text-[#1B4FD8] shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Compliance Rate</p>
            <p className="text-2xl font-bold text-[#1E293B] mt-0.5">{totals.complianceRating}%</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
        <div className="p-5 bg-white border border-slate-200 rounded-xl flex items-center gap-4">
          <div className="w-11 h-11 bg-[#1B4FD8]/10 rounded-lg flex items-center justify-center text-[#1B4FD8] shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Current Term Debt</p>
            <p className="text-xl font-bold text-[#1E293B] mt-0.5">₦{totals.currentDebt.toLocaleString()}</p>
          </div>
        </div>
        <div className="p-5 bg-white border border-slate-200 rounded-xl flex items-center gap-4">
          <div className="w-11 h-11 bg-amber-50 rounded-lg flex items-center justify-center text-amber-700 shrink-0">
            <History className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Carried Over Balance</p>
            <p className="text-xl font-bold text-[#1E293B] mt-0.5">₦{totals.carriedOver.toLocaleString()}</p>
          </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search debtor by name or admission number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none text-sm text-[#1E293B]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-medium text-sm text-[#1E293B]"
          >
            <option value="all">All Classes</option>
            {classes.map(cls => (
              <option key={cls.id} value={cls.id}>{cls.class_name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-medium text-sm text-[#1E293B]"
          >
            <option value="all">All Debtors</option>
            <option value="Not Paid">No Payment</option>
            <option value="Partial">Partial Payment</option>
          </select>
          <select
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-medium text-sm text-[#1E293B]"
          >
            <option value="1st">1st Term</option>
            <option value="2nd">2nd Term</option>
            <option value="3rd">3rd Term</option>
          </select>
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none font-medium text-sm text-[#1E293B] tabular-nums"
          >
            {['2023/2024', '2024/2025', '2025/2026', '2026/2027'].map(s => (
              <option key={s} value={s}>{s} Session</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-semibold">
              <tr>
                <th className="px-6 py-3.5">Student</th>
                <th className="px-6 py-3.5 text-center">Payment Status</th>
                <th className="px-6 py-3.5 text-center">Term Summary</th>
                <th className="px-6 py-3.5 text-center">Carried Over</th>
                <th className="px-6 py-3.5 text-right">Total Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [1, 2, 3].map(i => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={5} className="px-6 py-5"><div className="h-4 bg-slate-100 rounded w-full"></div></td>
                  </tr>
                ))
              ) : processedStudents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400">
                        <TrendingDown className="w-6 h-6" />
                      </div>
                      <p className="text-slate-500 font-medium text-sm">No debtors found matching your criteria</p>
                    </div>
                  </td>
                </tr>
              ) : processedStudents.map((student) => {
                const currentRecord = student.fee_records?.find((f: any) =>
                  f.term === selectedTerm && f.session === selectedSession
                );
                const standard = feeStandards.find(s => s.class_id === student.class_id);
                const expected = standard?.amount || (currentRecord ? Number(currentRecord.total_amount) : 0);
                const paid = currentRecord ? Number(currentRecord.amount_paid) : 0;
                const currentBalance = expected - paid;

                const carriedOver = student.fee_records?.filter((f: any) => f.term !== selectedTerm || f.session !== selectedSession)
                  .reduce((sum: number, f: any) => sum + Number(f.balance), 0) || 0;

                const totalBalance = currentBalance + carriedOver;

                const isPaid = expected > 0 && paid >= expected;
                const isPartial = paid > 0 && paid < expected;

                return (
                  <tr
                    key={student.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0 ${
                          isPaid ? 'bg-emerald-50 text-[#16A34A]' : isPartial ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {student.first_name[0]}{student.last_name[0]}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-[#1E293B]">{student.first_name} {student.last_name}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {student.class?.class_name || 'Unassigned'} · <span className="font-mono">{student.admission_number}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-center tabular-nums">
                      <div className="flex flex-col items-center gap-0.5">
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                          isPaid ? 'bg-emerald-50 text-[#16A34A]' :
                          isPartial ? 'bg-amber-50 text-amber-700' :
                          'bg-rose-50 text-rose-700'
                        }`}>
                          {isPaid ? 'Fully Paid' : isPartial ? 'Partial' : 'Not Paid'}
                        </span>
                        <p className="text-xs font-medium text-[#16A34A]">₦{paid.toLocaleString()} paid</p>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-center tabular-nums">
                      <p className="text-xs text-slate-500">Expected: ₦{expected.toLocaleString()}</p>
                      <p className="text-xs font-semibold text-rose-600">₦{(expected - paid).toLocaleString()} due</p>
                    </td>
                    <td className="px-6 py-3.5 text-center tabular-nums">
                      <span className={`text-xs font-semibold py-1 px-2.5 rounded-md ${
                        carriedOver > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'
                      }`}>
                        ₦{carriedOver.toLocaleString()}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right tabular-nums">
                      <div className="flex flex-col items-end">
                        <p className="text-base font-bold text-rose-700">₦{totalBalance.toLocaleString()}</p>
                        <button
                          onClick={() => {
                            setSelectedStudent(student);
                            setIsModalOpen(true);
                          }}
                          className="text-xs font-semibold text-[#1B4FD8] hover:underline mt-0.5"
                        >
                          View Breakdown
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* History Modal */}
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
              className="relative bg-white w-full max-w-3xl rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-rose-600 rounded-lg flex items-center justify-center text-white">
                    <AlertCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#1E293B]">Debt Breakdown</h2>
                    <p className="text-xs text-slate-500">{selectedStudent?.first_name} {selectedStudent?.last_name}</p>
                  </div>
                </div>
                <button onClick={() => setIsModalOpen(false)} className="p-1.5 text-slate-400 hover:text-[#1E293B] hover:bg-slate-200 rounded-lg transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 max-h-[68vh] overflow-y-auto">
                <div className="space-y-6">
                  {/* Term Summaries */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 mb-3">Term Summaries</h3>
                    <div className="space-y-2.5 tabular-nums">
                      {selectedStudent?.fee_records?.sort((a: any, b: any) => b.session.localeCompare(a.session)).map((record: any) => (
                        <div
                          key={record.id}
                          className={`p-4 rounded-xl border flex items-center justify-between ${
                            Number(record.balance) > 0 ? 'bg-rose-50/50 border-rose-200' : 'bg-emerald-50/40 border-emerald-200'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#1E293B] mb-1">{record.session} · {record.term} Term</p>
                            <div className="flex items-center gap-4 text-xs">
                              <span className="text-slate-600">Target: <span className="font-semibold text-[#1E293B]">₦{Number(record.total_amount).toLocaleString()}</span></span>
                              <span className="text-slate-600">Paid: <span className="font-semibold text-[#16A34A]">₦{Number(record.amount_paid).toLocaleString()}</span></span>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-slate-500">Balance</p>
                            <p className={`text-lg font-bold ${Number(record.balance) > 0 ? 'text-rose-700' : 'text-[#16A34A]'}`}>
                              ₦{Number(record.balance).toLocaleString()}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Transaction History */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 mb-3">Payment Timeline</h3>
                    {loadingTransactions ? (
                      <div className="flex justify-center py-8">
                        <Loader2 className="w-7 h-7 text-[#1B4FD8] animate-spin" />
                      </div>
                    ) : feeTransactions.length > 0 ? (
                      <div className="space-y-2 tabular-nums">
                        {feeTransactions.map((tx) => (
                          <div key={tx.id} className="p-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between hover:bg-slate-50 transition-colors">
                            <div className="flex items-center gap-3">
                              <div className="p-2 bg-[#1B4FD8]/10 rounded-lg text-[#1B4FD8]">
                                <Receipt className="w-4 h-4" />
                              </div>
                              <div>
                                <p className="font-semibold text-[#1E293B] text-sm">₦{Number(tx.amount).toLocaleString()}</p>
                                <p className="text-xs text-slate-500">
                                  {new Date(tx.transaction_date).toLocaleDateString()} · {tx.payment_method}
                                </p>
                              </div>
                            </div>
                            <div className="text-right text-xs text-slate-500">
                              <p className="font-mono">REC: {tx.receipt_number}</p>
                              {tx.cashier && (
                                <p>by {tx.cashier.name}</p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 bg-slate-50 rounded-xl border border-slate-200">
                        <p className="text-xs text-slate-500 font-medium">No individual payments found</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between tabular-nums">
                <div>
                  <p className="text-xs font-medium text-slate-500">Total Cumulative Debt</p>
                  <p className="text-xl font-bold text-rose-700">
                    ₦{(selectedStudent?.fee_records?.reduce((sum: number, f: any) => sum + Number(f.balance), 0) || 0).toLocaleString()}
                  </p>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg text-sm font-semibold hover:bg-[#1846C2] transition-colors"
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
