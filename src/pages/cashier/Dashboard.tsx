import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  Users,
  Wallet,
  CheckCircle,
  AlertCircle,
  TrendingUp,
  ArrowRight
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DashboardSkeleton } from '../../components/ui/LoadingStates';
import { computeFeeSummary } from '../../lib/utils';

export default function CashierDashboard() {
  const { profile, settings } = useAuth();
  const [stats, setStats] = useState({
    totalStudents: 0,
    paidStudents: 0,
    partialStudents: 0,
    notPaidStudents: 0,
    totalExpected: 0,
    totalCollected: 0,
    outstandingDebt: 0
  });
  const [outstandingStudents, setOutstandingStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (settings) {
      fetchStats();
    }
  }, [settings]);

  async function fetchStats() {
    if (!settings) return;
    try {
      setLoading(true);
      const [
        { data: students },
        { data: fees },
        { data: classes },
        { data: standards }
      ] = await Promise.all([
        supabase
          .from('students')
          .select('id, first_name, last_name, class_id, status')
          .neq('status', 'Graduated')
          .neq('status', 'Withdrawn'),
        supabase.from('fee_records').select('*').eq('term', settings.current_term).eq('session', settings.current_session),
        supabase.from('classes').select('id, class_name, students!class_id(count)'),
        supabase.from('fee_standards').select('*').eq('term', settings.current_term).eq('session', settings.current_session)
      ]);

      const activeStudents = (students || []).filter(s => !s.status || s.status === 'Active');
      const totalStudentsCount = activeStudents.length;
      let paidCount = 0;
      let partialCount = 0;
      let notPaidCount = 0;
      let collected = 0;
      let expected = 0;
      let debt = 0;
      const outstandingList: any[] = [];

      activeStudents.forEach(s => {
        const record = fees?.find(f => f.student_id === s.id);
        const standard = standards?.find(st => st.class_id === s.class_id);
        const fee = computeFeeSummary(record, standard);

        collected += fee.amountPaid;
        expected += fee.netPayable;
        debt += fee.balance;

        if (fee.isPaid) {
          paidCount++;
        } else if (fee.status === 'Partial') {
          partialCount++;
        } else {
          notPaidCount++;
        }

        if (fee.balance > 0) {
          const clr = classes?.find(c => c.id === s.class_id);
          outstandingList.push({
            id: s.id,
            name: `${s.first_name} ${s.last_name}`,
            class: clr?.class_name || 'Unknown',
            balance: fee.balance,
            status: fee.status
          });
        }
      });

      setOutstandingStudents(outstandingList.sort((a, b) => b.balance - a.balance).slice(0, 6));

      setStats({
        totalStudents: totalStudentsCount,
        paidStudents: paidCount,
        partialStudents: partialCount,
        notPaidStudents: notPaidCount,
        totalExpected: expected,
        totalCollected: collected,
        outstandingDebt: debt
      });
    } catch (error) {
      console.error('Error fetching stats:', error);
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <DashboardSkeleton />;

  const compliancePct = stats.totalStudents ? Math.round((stats.paidStudents / stats.totalStudents) * 100) : 0;

  return (
    <div className="space-y-6 pb-12">
      <header>
        <h1 className="text-2xl font-bold text-[#1E293B]">Cashier Dashboard</h1>
        <p className="text-sm text-slate-500 mt-1">
          Welcome, {profile?.name} · Fee collections and balances for {settings?.current_term || '1st'} Term.
        </p>
      </header>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-emerald-50 text-[#22C55E] rounded-lg flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Collected</p>
            <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">
              ₦{stats.totalCollected.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-rose-50 text-rose-600 rounded-lg flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Outstanding Debt</p>
            <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">
              ₦{Math.max(0, stats.outstandingDebt).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-blue-50 text-[#1B4FD8] rounded-lg flex items-center justify-center shrink-0">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Fully Paid</p>
            <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">
              {stats.paidStudents} Students
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center gap-4">
          <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Partially Paid</p>
            <p className="text-xl font-bold text-[#1E293B] font-mono tabular-nums mt-0.5">
              {stats.partialStudents} Students
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col justify-between gap-5">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">Fee Payments & Receipts</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Record student payments, issue official receipts, and unlock report card access.
                </p>
              </div>
              <Link
                to="/cashier/fees"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1B4FD8] hover:bg-[#1846C2] text-white rounded-lg font-semibold text-xs transition-colors"
              >
                <span>Process Fees</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col justify-between gap-5">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">Debt Recovery Ledger</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Track unpaid balances, review carried-over arrears, and follow up with debtors.
                </p>
              </div>
              <Link
                to="/cashier/debt"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1E293B] hover:bg-slate-800 text-white rounded-lg font-semibold text-xs transition-colors"
              >
                <span>Manage Debts</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 bg-white rounded-xl border border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-500">Compliance Rate</p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#1E293B] font-mono tabular-nums">{compliancePct}%</span>
                <span className="text-xs text-slate-500">fully cleared</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#22C55E] transition-all duration-500"
                  style={{ width: `${compliancePct}%` }}
                />
              </div>
            </div>

            <div className="p-5 bg-white rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Total Students
                </span>
                <span className="font-mono font-bold text-[#1E293B] tabular-nums">{stats.totalStudents}</span>
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                <span className="text-slate-500 font-medium">Pending Clearance</span>
                <span className="font-mono font-bold text-rose-600 tabular-nums">
                  {stats.notPaidStudents + stats.partialStudents}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Priority Debtors */}
        <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1E293B]">Priority Debtors</h2>
            <Link to="/cashier/debt" className="text-xs font-semibold text-[#1B4FD8] hover:underline">
              View All
            </Link>
          </div>

          {outstandingStudents.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {outstandingStudents.map((student) => (
                <div key={student.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[#1E293B] truncate">{student.name}</p>
                    <p className="text-xs text-slate-500">
                      {student.class} ·{' '}
                      <span className={student.status === 'Partial' ? 'text-amber-600 font-medium' : 'text-rose-600 font-medium'}>
                        {student.status}
                      </span>
                    </p>
                  </div>
                  <span className="font-mono font-bold text-sm text-[#1E293B] tabular-nums shrink-0">
                    ₦{student.balance.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 text-slate-500 text-xs">
              No outstanding debts recorded for this term.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
