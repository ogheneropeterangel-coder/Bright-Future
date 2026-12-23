import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { AuditLog } from '../../types';
import { ChevronDown, ChevronRight, History, Loader2, RefreshCw, Search } from 'lucide-react';
import { Toaster, toast } from 'sonner';

export default function AuditLogs() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [entityFilter, setEntityFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [limitCount, setLimitCount] = useState(100);

  useEffect(() => {
    fetchLogs();
  }, [entityFilter, actionFilter, limitCount]);

  async function fetchLogs() {
    setLoading(true);
    try {
      let query = supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (entityFilter !== 'all') {
        query = query.eq('entity_table', entityFilter);
      }
      if (actionFilter !== 'all') {
        query = query.eq('action', actionFilter);
      }

      const { data, error } = await query;
      if (error) {
        if (error.message.includes('does not exist')) {
          setLogs([]);
          return;
        }
        throw error;
      }
      setLogs(data || []);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (log) =>
        (log.actor_name || '').toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.entity_table.toLowerCase().includes(q)
    );
  }, [logs, searchQuery]);

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Activity &amp; Audit Trail</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Database-recorded history of fee payments, waivers, score modifications, student updates, and role changes.
          </p>
        </div>

        <button
          onClick={() => fetchLogs()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 text-xs font-semibold w-fit"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by staff name or event summary..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-[#1B4FD8]"
          />
        </div>

        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-[#1E293B] outline-none"
        >
          <option value="all">All Modules</option>
          <option value="fee_transactions">Fee Payments</option>
          <option value="fee_records">Fee Waivers &amp; Result Locks</option>
          <option value="results">Academic Scores</option>
          <option value="students">Student Enrollment</option>
          <option value="profiles">User Roles</option>
        </select>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-[#1E293B] outline-none"
        >
          <option value="all">All Actions</option>
          <option value="INSERT">Created (INSERT)</option>
          <option value="UPDATE">Modified (UPDATE)</option>
          <option value="DELETE">Deleted (DELETE)</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3.5 font-semibold w-8"></th>
                <th className="px-4 py-3.5 font-semibold">Timestamp</th>
                <th className="px-4 py-3.5 font-semibold">Actor</th>
                <th className="px-4 py-3.5 font-semibold">Action</th>
                <th className="px-4 py-3.5 font-semibold">Module</th>
                <th className="px-4 py-3.5 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#1B4FD8] mx-auto" />
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    No audit events match your filter yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : log.id)}
                        className="hover:bg-slate-50/70 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 text-slate-400">
                          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-[#1E293B]">{log.actor_name || 'System'}</span>
                          <span className="text-slate-400 ml-1 capitalize">
                            ({(log.actor_role || 'system').replace('_', ' ')})
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold">
                          <span
                            className={
                              log.action === 'DELETE'
                                ? 'text-rose-600'
                                : log.action === 'UPDATE'
                                ? 'text-amber-600'
                                : 'text-[#16A34A]'
                            }
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{log.entity_table}</td>
                        <td className="px-4 py-3 text-[#1E293B] font-medium">{log.summary}</td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="px-6 py-3">
                            <pre className="text-[11px] font-mono text-slate-700 overflow-x-auto bg-white border border-slate-200 rounded-lg p-3">
                              {JSON.stringify({ entity_id: log.entity_id, ...log.details }, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {logs.length >= limitCount && (
          <div className="p-4 border-t border-slate-200 text-center">
            <button
              onClick={() => setLimitCount((c) => c + 100)}
              className="px-4 py-2 text-xs font-semibold text-[#1B4FD8] border border-blue-200 bg-blue-50 rounded-lg hover:bg-blue-100"
            >
              Load Older Logs
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
