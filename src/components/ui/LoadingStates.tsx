import React from 'react';

export const LoadingSpinner = () => (
  <div className="flex items-center justify-center p-8">
    <div className="w-8 h-8 border-2 border-slate-200 border-t-[#1B4FD8] rounded-full animate-spin" />
  </div>
);

export const DashboardSkeleton = () => (
  <div className="space-y-6 animate-pulse">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-7 w-56 bg-slate-200 rounded-lg" />
        <div className="h-4 w-72 bg-slate-200/70 rounded-md" />
      </div>
      <div className="h-10 w-36 bg-slate-200 rounded-lg" />
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-24 bg-slate-200 rounded" />
            <div className="w-9 h-9 bg-slate-100 rounded-lg" />
          </div>
          <div className="h-7 w-20 bg-slate-200 rounded-md" />
        </div>
      ))}
    </div>

    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="h-5 w-40 bg-slate-200 rounded" />
        <div className="h-9 w-48 bg-slate-100 rounded-lg" />
      </div>
      <div className="p-6 space-y-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="w-9 h-9 bg-slate-100 rounded-lg shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-2/3 bg-slate-100 rounded" />
              <div className="h-3 w-1/3 bg-slate-100/70 rounded" />
            </div>
            <div className="h-4 w-16 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const LoadingPage = () => (
  <div className="min-h-[360px] flex flex-col items-center justify-center p-8 text-center space-y-3">
    <LoadingSpinner />
    <p className="text-sm text-slate-500 font-medium">Loading records...</p>
  </div>
);
