import React, { useEffect, useState } from 'react';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import { buildVerifyReportUrl } from '../lib/reportCardPdf';

export interface ReportResultRow {
  subject_id?: number;
  subject_name: string;
  assgnt1_score?: number;
  assgnt2_score?: number;
  ca1_score?: number;
  ca2_score?: number;
  exam_score?: number;
  total_score: number;
  subject_position?: string;
  teacher_comment?: string;
  teacher_sign?: string;
}

export interface CumulativeResultRow {
  subject_id?: number;
  subject_name: string;
  first_term: { ca: number; exam: number; total: number };
  second_term: { ca: number; exam: number; total: number };
  third_term: { ca: number; exam: number; total: number };
  cumulative: number;
}

interface ReportCardDocumentProps {
  schoolName?: string;
  schoolAddress?: string;
  schoolMotto?: string;
  schoolLogoUrl?: string | null;
  principalSignatureUrl?: string | null;
  term?: string;
  session?: string;
  endOfTerm?: string;
  nextTermBegins?: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  positionRank: string;
  positionTotal: number;
  attendancePresent: number;
  attendanceTotal: number;
  totalMarks: number;
  averageScore: string;
  annualAverage?: string;
  activeReport?: 'terminal' | 'annual';
  results: ReportResultRow[];
  cumulativeResults?: CumulativeResultRow[];
  psychomotor?: Record<string, any> | null;
  getRemark?: (score: number) => string;
}

const AFFECTIVE_ITEMS = [
  { key: 'punctuality', label: '1. Punctuality' },
  { key: 'attendance_at_lesson', label: '2. Attendance at lesson' },
  { key: 'reliability', label: '3. Reliability' },
  { key: 'politeness', label: '4. Politeness' },
  { key: 'honesty', label: '5. Honesty' },
  { key: 'relationship_with_staff', label: '6. Relationship with Staff' },
  { key: 'relationship_with_students', label: '7. Relationship with Students' },
  { key: 'self_control', label: '8. Self control' },
  { key: 'spirit_of_cooperation', label: '9. Spirit of Cooperation' },
  { key: 'sense_of_responsibility', label: '10. Sense of responsibility' },
  { key: 'attentiveness', label: '11. Attentiveness' },
  { key: 'initiative', label: '12. Initiative' },
  { key: 'organization', label: '13. Organization' },
  { key: 'perseverance', label: '14. Perseverance' },
  { key: 'neatness', label: '15. Neatness' },
  { key: 'leadership', label: '16. Sense of leadership' },
  { key: 'respect', label: '17. Respect' },
  { key: 'industry', label: '18. Industry' },
  { key: 'relationship_with_others', label: '19. Relationship with others' },
  { key: 'emotional_stability', label: '20. Emotional stability' },
  { key: 'health', label: '21. Health' },
];

const PSYCHOMOTOR_ITEMS = [
  { key: 'games', label: '1. Games' },
  { key: 'sports', label: '2. Sports' },
  { key: 'gymnastics', label: '3. Gymnastics' },
  { key: 'handling_tools', label: '4. Handling Workshop Tools' },
  { key: 'drawing_painting', label: '5. Drawing & Painting' },
  { key: 'crafts', label: '6. Crafts' },
  { key: 'musical_skills', label: '7. Musical skills' },
  { key: 'handwriting', label: '8. Handwriting' },
  { key: 'fluency', label: '9. Fluency' },
];

const defaultGetRemark = (score: number) => {
  if (score >= 75) return 'Excellent';
  if (score >= 70) return 'V. Good';
  if (score >= 65) return 'Good';
  if (score >= 60) return 'Credit';
  if (score >= 55) return 'Merit';
  if (score >= 50) return 'Pass';
  if (score >= 45) return 'Fair';
  if (score >= 40) return 'Poor';
  return 'Fail';
};

const getGradeStyle = (score: number) => {
  if (score >= 75) return { grade: 'A', cls: 'text-emerald-700 bg-emerald-50' };
  if (score >= 65) return { grade: 'B', cls: 'text-[#1B4FD8] bg-blue-50' };
  if (score >= 55) return { grade: 'C', cls: 'text-amber-700 bg-amber-50' };
  if (score >= 50) return { grade: 'D', cls: 'text-orange-700 bg-orange-50' };
  if (score >= 45) return { grade: 'E', cls: 'text-slate-700 bg-slate-100' };
  return { grade: 'F', cls: 'text-rose-700 bg-rose-50' };
};

export const ReportCardDocument: React.FC<ReportCardDocumentProps> = ({
  schoolName = 'Bright Future College',
  schoolAddress = '',
  schoolMotto = '',
  schoolLogoUrl,
  principalSignatureUrl,
  term = '1st',
  session = '2025/2026',
  endOfTerm,
  nextTermBegins,
  studentName,
  admissionNumber,
  className,
  positionRank,
  positionTotal,
  attendancePresent,
  attendanceTotal,
  totalMarks,
  averageScore,
  annualAverage = '0.0',
  activeReport = 'terminal',
  results,
  cumulativeResults = [],
  psychomotor,
  getRemark = defaultGetRemark,
}) => {
  const leftAffective = AFFECTIVE_ITEMS.slice(0, 11);
  const rightAffective = AFFECTIVE_ITEMS.slice(11, 21);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!admissionNumber) return;
    const verifyUrl = buildVerifyReportUrl(
      admissionNumber,
      activeReport === 'annual' ? 'Annual' : term,
      session
    );
    QRCode.toDataURL(verifyUrl, { width: 140, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [admissionNumber, term, session, activeReport]);

  return (
    <div
      id="printable-report"
      className="bg-white text-[#1E293B] border border-slate-300 rounded-xl print:border-0 print:rounded-none overflow-hidden max-w-[1040px] mx-auto"
    >
      {/* Institutional Top Rule */}
      <div className="h-1.5 bg-[#1B4FD8] w-full" />

      <div className="p-6 md:p-8 print:p-5 space-y-6 relative">
        {/* Subtle Institutional Seal Watermark */}
        {schoolLogoUrl && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden">
            <img
              src={schoolLogoUrl}
              alt=""
              className="w-[380px] h-[380px] object-contain opacity-[0.035] grayscale"
            />
          </div>
        )}

        {/* 1. Institutional Header */}
        <header className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-6 pb-5 border-b border-slate-200">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-20 h-20 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center p-1.5 shrink-0">
              {schoolLogoUrl ? (
                <img src={schoolLogoUrl} alt={`${schoolName} crest`} className="w-full h-full object-contain" />
              ) : (
                <GraduationCap className="w-10 h-10 text-[#1B4FD8]" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl md:text-[26px] font-extrabold text-[#1E293B] tracking-tight leading-tight uppercase">
                {schoolName}
              </h1>
              {schoolAddress && (
                <p className="text-xs font-medium text-slate-600 mt-0.5">{schoolAddress}</p>
              )}
              {schoolMotto && (
                <p className="text-xs font-medium text-[#1B4FD8] italic mt-0.5">{schoolMotto}</p>
              )}
              <p className="text-[11px] font-bold tracking-wider uppercase text-slate-500 mt-2">
                {activeReport === 'annual'
                  ? 'Annual Continuous Assessment Dossier'
                  : 'Termly Continuous Assessment Report'}
              </p>
            </div>
          </div>

          {/* Term / Calendar Dates Box */}
          <div className="w-full sm:w-auto shrink-0 border border-slate-200 rounded-lg overflow-hidden text-xs">
            <div className="bg-[#1E293B] text-white px-3 py-1.5 font-semibold flex items-center justify-between gap-4">
              <span>{term} Term</span>
              <span className="font-mono tabular-nums">{session}</span>
            </div>
            <div className="divide-y divide-slate-200 bg-slate-50/60">
              <div className="px-3 py-1.5 flex items-center justify-between gap-5">
                <span className="text-slate-500 font-medium">End of Term</span>
                <span className="font-semibold text-slate-900 tabular-nums">{endOfTerm || '—'}</span>
              </div>
              <div className="px-3 py-1.5 flex items-center justify-between gap-5">
                <span className="text-slate-500 font-medium">Next Term Begins</span>
                <span className="font-semibold text-slate-900 tabular-nums">{nextTermBegins || '—'}</span>
              </div>
            </div>
          </div>
        </header>

        {/* 2. Student Summary Dossier Grid */}
        <section className="relative z-10 grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-lg overflow-hidden bg-slate-50/40 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-3 space-y-2 border-b sm:border-b-0 border-slate-200">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Student Name</p>
              <p className="text-sm font-bold text-slate-900 truncate">{studentName}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Admission No.</p>
              <p className="text-xs font-mono font-semibold text-slate-700 tabular-nums">{admissionNumber}</p>
            </div>
          </div>

          <div className="p-3 space-y-2 border-b sm:border-b-0 border-slate-200">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Class</p>
              <p className="text-sm font-bold text-slate-900">{className}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Class Position</p>
              <p className="text-xs font-bold text-[#1B4FD8] tabular-nums">
                {positionRank} <span className="text-slate-500 font-normal">out of {positionTotal}</span>
              </p>
            </div>
          </div>

          <div className="p-3 space-y-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Attendance Score</p>
              <p className="text-sm font-bold text-slate-900 tabular-nums">
                {attendancePresent} <span className="text-slate-500 font-normal text-xs">out of {attendanceTotal}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Subjects Graded</p>
              <p className="text-xs font-semibold text-slate-700 tabular-nums">
                {activeReport === 'annual' ? cumulativeResults.length : results.length}
              </p>
            </div>
          </div>

          <div className="p-3 bg-[#1B4FD8]/[0.04] flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {activeReport === 'annual' ? 'Annual Average' : 'Term Average'}
              </p>
              <p className="text-2xl font-extrabold text-[#1B4FD8] font-mono tabular-nums leading-tight mt-0.5">
                {activeReport === 'annual' ? annualAverage : averageScore}%
              </p>
            </div>
            {activeReport === 'terminal' && (
              <p className="text-xs text-slate-600 font-medium tabular-nums mt-1">
                Total Marks: <span className="font-bold text-slate-900 font-mono">{totalMarks}</span>
              </p>
            )}
          </div>
        </section>

        {/* 3. Cognitive Domain (Full Width for Zero Column Compression) */}
        <section className="relative z-10 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">
              Cognitive Domain Report
            </h2>
            <span className="text-[11px] text-slate-500">
              Max Scores: 1st & 2nd Assgnt (5 ea) · 1st & 2nd Test (15 ea) · Exams (60) · Total (100)
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-300 rounded-lg">
            {activeReport === 'terminal' ? (
              <table className="w-full text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="bg-[#1E293B] text-white text-[10px] font-semibold uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-left border-r border-slate-700 min-w-[160px]">Subjects</th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">1st Assgnt<br /><span className="text-slate-300 font-normal">(5)</span></th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">2nd Assgnt<br /><span className="text-slate-300 font-normal">(5)</span></th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">1st Test<br /><span className="text-slate-300 font-normal">(15)</span></th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">2nd Test<br /><span className="text-slate-300 font-normal">(15)</span></th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">Exams<br /><span className="text-slate-300 font-normal">(60)</span></th>
                    <th className="py-2.5 px-2.5 text-center border-r border-slate-700 bg-[#1B4FD8]">Overall Total<br /><span className="text-blue-100 font-normal">(100)</span></th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">Subject<br />Position</th>
                    <th className="py-2.5 px-2 text-center border-r border-slate-700">Grade</th>
                    <th className="py-2.5 px-3 text-left border-r border-slate-700 min-w-[110px]">Teacher's Comment</th>
                    <th className="py-2.5 px-2 text-center">Sign.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {results.length > 0 ? (
                    results.map((r, idx) => {
                      const g = getGradeStyle(r.total_score);
                      const remark = r.teacher_comment || getRemark(r.total_score);
                      return (
                        <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          <td className="py-2 px-3 font-semibold text-slate-900 border-r border-slate-200">
                            {r.subject_name}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                            {r.assgnt1_score ?? 0}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                            {r.assgnt2_score ?? 0}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                            {r.ca1_score ?? 0}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                            {r.ca2_score ?? 0}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                            {r.exam_score ?? 0}
                          </td>
                          <td className="py-2 px-2.5 text-center font-mono font-bold text-[#1B4FD8] bg-blue-50/40 border-r border-slate-200">
                            {r.total_score}
                          </td>
                          <td className="py-2 px-2 text-center font-semibold text-slate-700 border-r border-slate-200">
                            {r.subject_position || '—'}
                          </td>
                          <td className="py-2 px-2 text-center border-r border-slate-200">
                            <span className={`inline-block px-2 py-0.5 rounded font-bold text-[11px] ${g.cls}`}>
                              {g.grade}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-left font-medium text-slate-700 border-r border-slate-200">
                            {remark}
                          </td>
                          <td className="py-2 px-2 text-center italic font-medium text-slate-600">
                            {r.teacher_sign || '—'}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-400 text-sm">
                        No cognitive scores recorded for this term.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                    <td colSpan={6} className="py-2.5 px-3 text-right text-[11px] uppercase tracking-wider text-slate-600 border-r border-slate-200">
                      Aggregate Summary
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono font-extrabold text-[#1B4FD8] border-r border-slate-200">
                      {totalMarks}
                    </td>
                    <td colSpan={4} className="py-2.5 px-3 text-left text-xs text-slate-700">
                      Overall Average: <span className="font-mono font-bold text-[#1B4FD8]">{averageScore}%</span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <table className="w-full text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="bg-[#1E293B] text-white text-[10px] font-semibold uppercase tracking-wider">
                    <th rowSpan={2} className="py-2.5 px-3 text-left border-r border-slate-700">Subjects</th>
                    <th colSpan={3} className="py-1.5 text-center border-r border-slate-700 bg-slate-800">1st Term</th>
                    <th colSpan={3} className="py-1.5 text-center border-r border-slate-700 bg-slate-700">2nd Term</th>
                    <th colSpan={3} className="py-1.5 text-center border-r border-slate-700 bg-[#1B4FD8]">3rd Term</th>
                    <th rowSpan={2} className="py-2.5 px-3 text-center">Annual Avg</th>
                  </tr>
                  <tr className="bg-slate-100 text-[10px] font-bold text-slate-600 uppercase">
                    <th className="py-1.5 px-2 border-r border-t border-slate-300">CA</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300">Exam</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300 bg-slate-200/70">Tot</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300">CA</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300">Exam</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300 bg-slate-200/70">Tot</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300">CA</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300">Exam</th>
                    <th className="py-1.5 px-2 border-r border-t border-slate-300 bg-blue-50 text-[#1B4FD8]">Tot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {cumulativeResults.map((r, idx) => (
                    <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                      <td className="py-2 px-3 text-left font-sans font-semibold text-slate-900 border-r border-slate-200">{r.subject_name}</td>
                      <td className="py-2 px-2 text-center border-r border-slate-200">{r.first_term.ca || '—'}</td>
                      <td className="py-2 px-2 text-center border-r border-slate-200">{r.first_term.exam || '—'}</td>
                      <td className="py-2 px-2 text-center font-bold bg-slate-50 border-r border-slate-200">{r.first_term.total || '—'}</td>
                      <td className="py-2 px-2 text-center border-r border-slate-200">{r.second_term.ca || '—'}</td>
                      <td className="py-2 px-2 text-center border-r border-slate-200">{r.second_term.exam || '—'}</td>
                      <td className="py-2 px-2 text-center font-bold bg-slate-50 border-r border-slate-200">{r.second_term.total || '—'}</td>
                      <td className="py-2 px-2 text-center border-r border-slate-200">{r.third_term.ca || '—'}</td>
                      <td className="py-2 px-2 text-center border-r border-slate-200">{r.third_term.exam || '—'}</td>
                      <td className="py-2 px-2 text-center font-bold bg-blue-50/40 text-[#1B4FD8] border-r border-slate-200">{r.third_term.total || '—'}</td>
                      <td className="py-2 px-3 text-center font-extrabold text-[#1B4FD8]">{r.cumulative.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-xs">
                    <td colSpan={10} className="py-2.5 px-4 text-right uppercase tracking-wider text-slate-600 border-r border-slate-200">
                      Sessional Performance Index
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-extrabold text-[#1B4FD8]">{annualAverage}%</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        </section>

        {/* 4. Affective & Psychomotor Domains + Rating & Grading Keys */}
        <section className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Affective Domain (18 traits split cleanly into 2 side-by-side columns) */}
          <div className="lg:col-span-7 border border-slate-300 rounded-lg overflow-hidden">
            <div className="bg-[#1E293B] text-white px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider">Affective Domain Report</span>
              <span className="text-[10px] text-slate-300 font-medium">Scale: 1 – 5</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-[11px]">
              {[leftAffective, rightAffective].map((col, colIdx) => (
                <table key={colIdx} className="w-full border-collapse tabular-nums">
                  <tbody className="divide-y divide-slate-200">
                    {col.map((item) => (
                      <tr key={item.key} className="hover:bg-slate-50/60">
                        <td className="py-1.5 px-2.5 text-slate-700 font-medium">{item.label}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono font-bold text-[#1B4FD8] w-10 border-l border-slate-200">
                          {psychomotor?.[item.key] || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
          </div>

          {/* Psychomotor Domain + Reference Keys */}
          <div className="lg:col-span-5 space-y-4">
            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-[#1E293B] text-white px-3 py-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider">Psychomotor Domain</span>
                <span className="text-[10px] text-slate-300 font-medium">Scale: 1 – 5</span>
              </div>
              <table className="w-full text-[11px] border-collapse tabular-nums">
                <tbody className="divide-y divide-slate-200">
                  {PSYCHOMOTOR_ITEMS.map((item) => (
                    <tr key={item.key}>
                      <td className="py-1.5 px-2.5 text-slate-700 font-medium">{item.label}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono font-bold text-[#1B4FD8] w-10 border-l border-slate-200">
                        {psychomotor?.[item.key] || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border border-slate-200 rounded-lg bg-slate-50 p-3 space-y-1.5 text-[11px]">
              <p className="font-semibold text-slate-800">
                KEY: <span className="font-medium text-slate-600">5 Excellent · 4 V-Good · 3 Good · 2 Fair · 1 Poor</span>
              </p>
              <p className="font-semibold text-slate-800 border-t border-slate-200 pt-1.5">
                Grading:{' '}
                <span className="font-medium text-slate-600">
                  A (75–100) · B (65–74) · C (55–64) · D (50–54) · E (45–49) · F (0–44)
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* 5. Official Remarks & Signatures */}
        <footer className="relative z-10 space-y-6 pt-2">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Class Teacher's Remark
              </p>
              <p className="text-xs text-slate-800 italic leading-relaxed min-h-[36px]">
                {psychomotor?.teacher_remark || 'No remark recorded.'}
              </p>
            </div>
            <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Principal's Remark
              </p>
              <p className="text-xs text-slate-800 italic leading-relaxed min-h-[36px]">
                {psychomotor?.principal_remark || 'No remark recorded.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-6 border-t border-slate-200 items-end text-center">
            <div className="space-y-1.5">
              <div className="h-10" />
              <div className="border-b border-slate-800 w-36 mx-auto" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Class Teacher</p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-mono font-semibold text-slate-700 tabular-nums">
                Date: {new Date().toLocaleDateString()}
              </p>
              <div className="border-b border-slate-800 w-36 mx-auto" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">School Stamp & Seal</p>
            </div>

            <div className="space-y-1.5">
              <div className="h-10 flex items-center justify-center">
                {principalSignatureUrl && (
                  <img src={principalSignatureUrl} alt="Principal Signature" className="h-10 object-contain" />
                )}
              </div>
              <div className="border-b border-slate-800 w-36 mx-auto" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Principal / Headmaster</p>
            </div>

            <div className="flex flex-col items-center justify-end space-y-1">
              {qrDataUrl ? (
                <div className="p-1.5 bg-white border border-slate-200 rounded-lg inline-flex flex-col items-center">
                  <img src={qrDataUrl} alt="Verify Report Card QR" className="w-16 h-16 object-contain" />
                  <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#1B4FD8]">
                    <ShieldCheck className="w-2.5 h-2.5" />
                    Scan to Verify
                  </span>
                </div>
              ) : (
                <div className="h-16" />
              )}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
