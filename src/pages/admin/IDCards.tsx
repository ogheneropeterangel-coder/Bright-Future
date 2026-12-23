import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { 
  Users, 
  Search, 
  Download, 
  Loader2,
  Filter,
  CreditCard,
  QrCode,
  Printer,
  X,
  CheckCircle,
  AlertCircle,
  Maximize
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Class, Student } from '../../types';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { Navigate } from 'react-router-dom';
import { getHomeRoute } from '../../lib/utils';

export default function IDCards() {
  const { profile, settings } = useAuth();
  const canManage = profile?.role === 'admin' || profile?.role === 'exam_officer';

  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<number | null>(null);
  const [bulkGenerating, setBulkGenerating] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Validation States
  const [showScanner, setShowScanner] = useState(false);
  const [scannedResult, setScannedResult] = useState<any>(null);
  const [isValidating, setIsValidating] = useState(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);

  useEffect(() => {
    if (canManage) {
      fetchInitialData();
    }
    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear();
      }
    };
  }, [canManage]);

  useEffect(() => {
    if (showScanner) {
      const scanner = new Html5QrcodeScanner(
        "reader", 
        { fps: 10, qrbox: { width: 250, height: 250 } },
        /* verbose= */ false
      );
      
      scanner.render(onScanSuccess, onScanFailure);
      scannerRef.current = scanner;
    } else {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(err => console.error("Failed to clear scanner", err));
        scannerRef.current = null;
      }
    }
  }, [showScanner]);

  async function onScanSuccess(decodedText: string) {
    if (isValidating) return;
    
    try {
      let regNumber = '';
      
      if (decodedText.includes('verify-report') && decodedText.includes('adm=')) {
        try {
          const parsedUrl = new URL(decodedText);
          regNumber = parsedUrl.searchParams.get('adm') || '';
        } catch {
          const match = decodedText.match(/adm=([^&]+)/i);
          if (match) regNumber = decodeURIComponent(match[1]);
        }
      }

      if (!regNumber) {
        // Try to parse as JSON first (handles both old and new formats)
        try {
          const data = JSON.parse(decodedText);
          regNumber = data.reg || data.id?.toString() || '';
          if (!regNumber && data.admission_number) {
            regNumber = data.admission_number;
          }
        } catch {
          // Not JSON, treat as raw admission number
          regNumber = decodedText.trim();
        }
      }

      if (regNumber) {
        // Pause scanner if possible
        if (scannerRef.current) {
          try {
            await scannerRef.current.pause(true);
          } catch (pauseErr) {
            console.warn("Scanner pause failure", pauseErr);
          }
        }
        await validateStudent(regNumber);
      } else {
        toast.error('Invalid ID format. Could not find admission number.');
      }
    } catch (e) {
      console.error('QR Scan error:', e);
      toast.error('Scanner error occurred');
    }
  }

  function onScanFailure(error: any) {
    // console.warn(`Code scan error = ${error}`);
  }

  async function validateStudent(regNumber: string) {
    setIsValidating(true);
    setScannedResult(null);
    try {
      // First try exact match
      let { data, error } = await supabase
        .from('students')
        .select('*, class:classes!class_id(class_name)')
        .eq('admission_number', regNumber)
        .maybeSingle();

      // If not found, try case-insensitive match
      if (!data && !error) {
        const { data: retryData, error: retryError } = await supabase
          .from('students')
          .select('*, class:classes!class_id(class_name)')
          .ilike('admission_number', regNumber)
          .maybeSingle();
        data = retryData;
        error = retryError;
      }

      if (error) throw error;
      if (!data) throw new Error(`Student with ID "${regNumber}" not found in database.`);
      
      setScannedResult(data);
      toast.success('Identity Verified');
    } catch (error: any) {
      console.error('Validation error:', error);
      toast.error(error.message || 'Verification failed');
      setScannedResult({ error: true, message: error.message || 'Student not found.' });
    } finally {
      setIsValidating(false);
    }
  }

  async function fetchInitialData() {
    try {
      const { data: classesData } = await supabase.from('classes').select('*').order('class_name');
      setClasses(classesData || []);
    } catch (error: any) {
      toast.error('Error fetching classes: ' + error.message);
    }
  }

  useEffect(() => {
    if (canManage) {
      fetchStudents();
    }
  }, [selectedClass, canManage]);

  if (!canManage && profile) {
    return <Navigate to={getHomeRoute(profile.role)} replace />;
  }

  async function fetchStudents() {
    setLoading(true);
    try {
      let query = supabase
        .from('students')
        .select('*, class:classes!class_id(class_name)')
        .neq('status', 'Graduated')
        .neq('status', 'Withdrawn')
        .order('first_name');
      
      if (selectedClass !== 'all') {
        query = query.eq('class_id', selectedClass);
      }

      const { data, error } = await query;
      if (error) throw error;
      const activeOnly = (data || []).filter((s: Student) => !s.status || s.status === 'Active');
      setStudents(activeOnly);
    } catch (error: any) {
      toast.error('Error fetching students: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  function getPdfImageFormat(url: string): 'JPEG' | 'PNG' {
    const lower = url.toLowerCase();
    if (lower.includes('image/jpeg') || lower.includes('image/jpg') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
      return 'JPEG';
    }
    return 'PNG';
  }

  async function renderIDCardPage(doc: jsPDF, student: any) {
    const headerColor = settings?.id_card_header_color || '#1B4FD8';
    const accentColor = settings?.id_card_accent_color || '#22C55E';
    const textColor = settings?.id_card_primary_text_color || '#1E293B';
    const fontStyle = settings?.id_card_font_style || 'helvetica';

    // Background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, 54, 86, 'F');

    // Top Decorative Shape
    doc.setFillColor(headerColor);
    doc.rect(0, 0, 54, 25, 'F');
    
    // Bottom Decorative Shape
    doc.setFillColor(accentColor);
    doc.rect(0, 82, 54, 4, 'F');

    // School Logo (if exists)
    if (settings?.school_logo_url) {
      try {
        doc.addImage(settings.school_logo_url, getPdfImageFormat(settings.school_logo_url), 4, 3, 10, 10);
      } catch (e) {
        console.warn('Could not load logo for PDF', e);
      }
    }

    // School Name
    doc.setTextColor(255, 255, 255);
    doc.setFont(fontStyle, 'bold');
    const schoolName = (settings?.school_name || 'BRIGHT FUTURE COLLEGE').toUpperCase();
    doc.setFontSize(schoolName.length > 20 ? 7 : 9);
    doc.text(schoolName, 30, 8, { align: 'center', maxWidth: 40 });

    doc.setFontSize(6);
    doc.setFont(fontStyle, 'normal');
    doc.text((settings?.school_motto || '').toUpperCase(), 30, 13, { align: 'center', maxWidth: 40 });

    // Profile Picture Box
    doc.setDrawColor(accentColor);
    doc.setLineWidth(0.5);
    doc.roundedRect(14, 20, 26, 26, 2, 2, 'D');
    
    // Placeholder text in box
    doc.setTextColor(200, 200, 200);
    doc.setFontSize(5);
    doc.text('HOLDER PHOTO', 27, 34, { align: 'center' });

    // Identity Label
    doc.setFillColor(accentColor);
    doc.roundedRect(15, 48, 24, 5, 1, 1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7);
    doc.setFont(fontStyle, 'bold');
    doc.text('STUDENT', 27, 51.5, { align: 'center' });

    // Student Name
    doc.setTextColor(textColor);
    doc.setFontSize(11);
    doc.setFont(fontStyle, 'bold');
    const fullName = `${student.first_name} ${student.last_name}`.toUpperCase();
    doc.text(fullName, 27, 58, { align: 'center', maxWidth: 50 });

    // Student Details
    doc.setFontSize(7);
    doc.setFont(fontStyle, 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('ADMISSION NO:', 10, 64);
    doc.setTextColor(textColor);
    doc.text(student.admission_number, 32, 64);

    doc.setTextColor(100, 116, 139);
    doc.text('CLASS / LEVEL:', 10, 68);
    doc.setTextColor(textColor);
    doc.text(student.class?.class_name || 'N/A', 32, 68);

    // QR Code
    const qrData = JSON.stringify({
      id: student.id,
      reg: student.admission_number,
      type: 'student_id'
    });
    const qrDataUrl = await QRCode.toDataURL(qrData);
    doc.addImage(qrDataUrl, 'PNG', 36, 70, 12, 12);

    // Signatures
    doc.setDrawColor(200, 200, 200);
    doc.line(5, 78, 20, 78);
    doc.setFontSize(4);
    doc.text('PRINCIPAL', 12.5, 80, { align: 'center' });
  }

  async function generateIDCard(student: any) {
    setGenerating(student.id);
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [54, 86] // CR80 Standard ID Card Size
      });
      await renderIDCardPage(doc, student);
      doc.save(`ID_${student.admission_number}.pdf`);
      toast.success('ID Card generated successfully');
    } catch (error: any) {
      toast.error('Error generating ID Card: ' + error.message);
    } finally {
      setGenerating(null);
    }
  }

  const filteredStudents = students.filter(s =>
    `${s.first_name} ${s.last_name} ${s.admission_number}`.toLowerCase().includes(searchTerm.toLowerCase())
  );

  async function generateBulkIDCards() {
    if (filteredStudents.length === 0) return;
    setBulkGenerating(true);
    toast.info('Generating multi-page ID card PDF, please wait...');
    try {
      const limit = 50;
      const toGen = filteredStudents.slice(0, limit);
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [54, 86]
      });

      for (let i = 0; i < toGen.length; i++) {
        if (i > 0) doc.addPage([54, 86], 'portrait');
        await renderIDCardPage(doc, toGen[i]);
      }

      doc.save(`ID_Cards_Batch_${toGen.length}.pdf`);
      if (filteredStudents.length > limit) {
        toast.warning(`Generated first ${limit} ID cards in a combined PDF. Filter by class to print remaining students.`);
      } else {
        toast.success(`Generated ${toGen.length} ID cards in one PDF`);
      }
    } catch (error: any) {
      toast.error('Error generating bulk ID cards: ' + error.message);
    } finally {
      setBulkGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <Toaster position="top-right" />

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Student ID Cards</h1>
          <p className="text-sm text-slate-500 mt-0.5">Generate printable CR80 student ID cards and verify QR codes.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => setShowScanner(true)}
            className="flex items-center gap-2 px-4 py-2 bg-[#16A34A] text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Maximize className="w-4 h-4" />
            Validate ID Card
          </button>
          <button
            onClick={generateBulkIDCards}
            disabled={filteredStudents.length === 0 || bulkGenerating}
            className="flex items-center gap-2 px-4 py-2 bg-[#1B4FD8] text-white text-sm font-semibold rounded-lg hover:bg-[#1846C2] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {bulkGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
            Bulk Generate PDF ({Math.min(filteredStudents.length, 50)})
          </button>
        </div>
      </header>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="w-full md:w-64 relative">
          <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-medium text-[#1E293B] outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
          >
            <option value="all">All Classes</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>{c.class_name}</option>
            ))}
          </select>
        </div>
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search students by name or admission number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-[#1E293B] outline-none focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 flex items-center justify-center p-14">
          <Loader2 className="w-7 h-7 animate-spin text-[#1B4FD8]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredStudents.map(student => (
            <div key={student.id} className="bg-white p-5 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="w-12 h-12 bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-center text-slate-500 text-sm font-bold shrink-0">
                    {student.first_name[0]}{student.last_name[0]}
                  </div>
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-500">
                    <QrCode className="w-4 h-4" />
                  </div>
                </div>

                <h3 className="text-base font-bold text-[#1E293B] truncate">
                  {student.first_name} {student.last_name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {student.class?.class_name || 'Unassigned'} · <span className="font-mono">{student.admission_number}</span>
                </p>
              </div>

              <button
                onClick={() => generateIDCard(student)}
                disabled={generating === student.id}
                className="w-full mt-5 py-2 bg-[#1E293B] text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {generating === student.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                Download PDF Card
              </button>
            </div>
          ))}
          {filteredStudents.length === 0 && (
            <div className="col-span-full py-12 text-center bg-white rounded-xl border border-slate-200">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-500">No students found matching your criteria.</p>
            </div>
          )}
        </div>
      )}

      {/* Scanner Modal */}
      {showScanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <QrCode className="w-5 h-5 text-[#16A34A]" />
                <h2 className="text-base font-bold text-[#1E293B]">Validate ID Card</h2>
              </div>
              <button
                onClick={() => {
                  setShowScanner(false);
                  setScannedResult(null);
                }}
                className="p-1.5 text-slate-400 hover:text-[#1E293B] hover:bg-slate-200 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <p className="text-sm text-slate-500 mb-4">Point your camera at the student ID card QR code.</p>

              {scannedResult ? (
                <div className="space-y-4">
                  {scannedResult.error ? (
                    <div className="p-5 bg-rose-50 rounded-xl flex flex-col items-center text-center border border-rose-200">
                      <AlertCircle className="w-10 h-10 text-rose-600 mb-3" />
                      <h3 className="text-base font-bold text-rose-900">Verification Failed</h3>
                      <p className="text-sm text-rose-700 mt-1">{scannedResult.message}</p>
                    </div>
                  ) : (
                    <div className={`p-5 rounded-xl border ${
                      scannedResult.status === 'Withdrawn'
                        ? 'bg-rose-50 border-rose-200'
                        : scannedResult.status === 'Graduated'
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-emerald-50 border-emerald-200'
                    }`}>
                      <div className="flex flex-col items-center text-center mb-4">
                        {scannedResult.status === 'Withdrawn' ? (
                          <AlertCircle className="w-10 h-10 text-rose-600 mb-2" />
                        ) : (
                          <CheckCircle className={`w-10 h-10 mb-2 ${
                            scannedResult.status === 'Graduated' ? 'text-amber-600' : 'text-[#16A34A]'
                          }`} />
                        )}
                        <h3 className={`text-base font-bold ${
                          scannedResult.status === 'Withdrawn' ? 'text-rose-950' :
                          scannedResult.status === 'Graduated' ? 'text-amber-950' : 'text-emerald-950'
                        }`}>
                          {scannedResult.status === 'Withdrawn' ? 'Withdrawn Student ID' : 'Identity Verified'}
                        </h3>
                        <span className={`mt-1.5 px-2.5 py-0.5 text-white text-xs font-semibold rounded-md ${
                          scannedResult.status === 'Withdrawn' ? 'bg-rose-600' :
                          scannedResult.status === 'Graduated' ? 'bg-amber-600' : 'bg-[#16A34A]'
                        }`}>
                          {scannedResult.status || 'Active'} Student
                        </span>
                      </div>

                      <div className="space-y-2.5 text-sm">
                        <div className="flex justify-between items-center py-2 border-b border-slate-200/70">
                          <span className="text-slate-600 text-xs font-medium">Full Name</span>
                          <span className="font-semibold text-[#1E293B]">{scannedResult.first_name} {scannedResult.last_name}</span>
                        </div>
                        <div className="flex justify-between items-center py-2 border-b border-slate-200/70">
                          <span className="text-slate-600 text-xs font-medium">Admission No.</span>
                          <span className="font-mono font-semibold text-[#1E293B] tabular-nums">{scannedResult.admission_number}</span>
                        </div>
                        <div className="flex justify-between items-center py-2">
                          <span className="text-slate-600 text-xs font-medium">Class Level</span>
                          <span className="font-semibold text-[#1E293B]">{scannedResult.class?.class_name || 'N/A'}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={() => {
                      setScannedResult(null);
                      if (scannerRef.current) scannerRef.current.resume();
                    }}
                    className="w-full py-2.5 bg-[#1E293B] text-white rounded-lg text-sm font-semibold hover:bg-slate-800 transition-colors"
                  >
                    Scan Another Card
                  </button>
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl bg-slate-100 relative aspect-square border border-slate-200">
                  <div id="reader" className="w-full h-full"></div>
                  {isValidating && (
                    <div className="absolute inset-0 bg-white/85 backdrop-blur-sm flex items-center justify-center z-10">
                      <div className="flex flex-col items-center gap-2">
                        <Loader2 className="w-7 h-7 text-[#1B4FD8] animate-spin" />
                        <p className="text-sm font-semibold text-[#1E293B]">Verifying with Database...</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
