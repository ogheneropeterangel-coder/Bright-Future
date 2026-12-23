import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { ReportResultRow, CumulativeResultRow } from '../components/ReportCardDocument';

export interface ReportCardPdfInput {
  schoolName?: string;
  schoolAddress?: string;
  schoolMotto?: string;
  schoolLogoUrl?: string | null;
  principalSignatureUrl?: string | null;
  term: string;
  session: string;
  endOfTerm?: string | null;
  nextTermBegins?: string | null;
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
  { key: 'handling_tools', label: '4. Handling Tools' },
  { key: 'drawing_painting', label: '5. Drawing & Painting' },
  { key: 'crafts', label: '6. Crafts' },
  { key: 'musical_skills', label: '7. Musical skills' },
  { key: 'handwriting', label: '8. Handwriting' },
  { key: 'fluency', label: '9. Fluency' },
];

function defaultGetRemark(score: number): string {
  if (score >= 75) return 'Excellent';
  if (score >= 70) return 'V. Good';
  if (score >= 65) return 'Good';
  if (score >= 60) return 'Credit';
  if (score >= 55) return 'Merit';
  if (score >= 50) return 'Pass';
  if (score >= 45) return 'Fair';
  if (score >= 40) return 'Poor';
  return 'Fail';
}

function getGradeMeta(score: number): { grade: string; rgb: [number, number, number]; bg: [number, number, number] } {
  if (score >= 75) return { grade: 'A', rgb: [4, 120, 87], bg: [236, 253, 245] };
  if (score >= 65) return { grade: 'B', rgb: [27, 79, 216], bg: [239, 246, 255] };
  if (score >= 55) return { grade: 'C', rgb: [180, 83, 9], bg: [255, 251, 235] };
  if (score >= 50) return { grade: 'D', rgb: [194, 65, 12], bg: [255, 247, 237] };
  if (score >= 45) return { grade: 'E', rgb: [51, 65, 85], bg: [241, 245, 249] };
  return { grade: 'F', rgb: [190, 18, 60], bg: [255, 241, 242] };
}

export function buildVerifyReportUrl(admissionNumber: string, term: string, session: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/verify-report?adm=${encodeURIComponent(admissionNumber)}&term=${encodeURIComponent(term)}&session=${encodeURIComponent(session)}`;
}

interface LoadedImg {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
}

async function preloadImage(url?: string | null): Promise<LoadedImg | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    return {
      dataUrl: url,
      format: url.includes('image/jpeg') || url.includes('image/jpg') ? 'JPEG' : 'PNG',
    };
  }
  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    const format: 'PNG' | 'JPEG' = blob.type.includes('jpeg') || blob.type.includes('jpg') ? 'JPEG' : 'PNG';
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return dataUrl ? { dataUrl, format } : null;
  } catch {
    return null;
  }
}

function drawCellText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  align: 'left' | 'center' | 'right' = 'center',
  pad = 1.5
) {
  const midY = y + h / 2 + 1.1;
  if (align === 'left') {
    doc.text(text, x + pad, midY, { maxWidth: w - pad * 2 });
  } else if (align === 'right') {
    doc.text(text, x + w - pad, midY, { align: 'right', maxWidth: w - pad * 2 });
  } else {
    doc.text(text, x + w / 2, midY, { align: 'center', maxWidth: w - pad });
  }
}

function renderReportCardPage(
  doc: jsPDF,
  input: ReportCardPdfInput,
  qrDataUrl: string,
  logoImg: LoadedImg | null,
  sigImg: LoadedImg | null
) {
  const M = 10; // Left/right margin (mm)
  const W = 210 - M * 2; // 190mm printable width
  const activeMode = input.activeReport === 'annual' ? 'annual' : 'terminal';

  // Top blue institutional rule
  doc.setFillColor(27, 79, 216);
  doc.rect(0, 0, 210, 2.2, 'F');

  let y = 7;

  // 1. Header section
  // Logo crest box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(M, y, 18, 18, 1.5, 1.5, 'FD');
  if (logoImg) {
    try {
      doc.addImage(logoImg.dataUrl, logoImg.format, M + 1.2, y + 1.2, 15.6, 15.6);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(27, 79, 216);
      doc.text('BFC', M + 9, y + 10.5, { align: 'center' });
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(27, 79, 216);
    doc.text((input.schoolName || 'BFC').slice(0, 3).toUpperCase(), M + 9, y + 10.5, { align: 'center' });
  }

  // School Name, Address, Motto & Subtitle
  const titleX = M + 21;
  const maxTitleW = 112;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(30, 41, 59);
  doc.text((input.schoolName || 'BRIGHT FUTURE COLLEGE').toUpperCase(), titleX, y + 4.8, { maxWidth: maxTitleW });

  let metaY = y + 9.2;
  if (input.schoolAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(input.schoolAddress, titleX, metaY, { maxWidth: maxTitleW });
    metaY += 3.5;
  }
  if (input.schoolMotto) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(27, 79, 216);
    doc.text(input.schoolMotto, titleX, metaY, { maxWidth: maxTitleW });
    metaY += 3.8;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    activeMode === 'annual'
      ? 'ANNUAL CONTINUOUS ASSESSMENT DOSSIER'
      : 'TERMLY CONTINUOUS ASSESSMENT REPORT',
    titleX,
    Math.max(metaY + 0.5, y + 16.8)
  );

  // Right Term / Calendar Box
  const boxW = 52;
  const boxX = M + W - boxW;
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(boxX, y, boxW, 6, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`${input.term} Term`, boxX + 2.5, y + 4.2);
  doc.text(input.session, boxX + boxW - 2.5, y + 4.2, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(boxX, y + 6, boxW, 12, 'FD');
  doc.line(boxX, y + 12, boxX + boxW, y + 12);

  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('End of Term', boxX + 2.5, y + 10);
  doc.text('Next Term Begins', boxX + 2.5, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(input.endOfTerm || '—', boxX + boxW - 2.5, y + 10, { align: 'right' });
  doc.text(input.nextTermBegins || '—', boxX + boxW - 2.5, y + 16, { align: 'right' });

  y += 21.5;
  doc.setDrawColor(226, 232, 240);
  doc.line(M, y, M + W, y);
  y += 3;

  // 2. Student Dossier 4-column box
  const dossierH = 19;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(M, y, W, dossierH, 1.2, 1.2, 'FD');

  const colWidths = [56, 44, 46, 44];
  let cx = M;
  for (let i = 0; i < 3; i++) {
    cx += colWidths[i];
    doc.line(cx, y, cx, y + dossierH);
  }
  // Tint col 4
  doc.setFillColor(239, 246, 255);
  doc.rect(M + colWidths[0] + colWidths[1] + colWidths[2], y, colWidths[3], dossierH, 'F');
  doc.rect(M, y, W, dossierH, 'D');

  const col1X = M + 2.5;
  const col2X = M + colWidths[0] + 2.5;
  const col3X = M + colWidths[0] + colWidths[1] + 2.5;
  const col4X = M + colWidths[0] + colWidths[1] + colWidths[2] + 2.5;

  const drawField = (x: number, fy: number, label: string, val: string, valSize = 8, color: [number, number, number] = [15, 23, 42]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x, fy);
    doc.setFontSize(valSize);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(val, x, fy + 3.8);
  };

  drawField(col1X, y + 3.8, 'Student Name', input.studentName.slice(0, 28), 8.2);
  drawField(col1X, y + 12.6, 'Admission No.', input.admissionNumber, 7.5);

  drawField(col2X, y + 3.8, 'Class', input.className, 8.2);
  drawField(col2X, y + 12.6, 'Class Position', `${input.positionRank} out of ${input.positionTotal}`, 7.5, [27, 79, 216]);

  drawField(col3X, y + 3.8, 'Attendance Score', `${input.attendancePresent} out of ${input.attendanceTotal}`, 8.2);
  drawField(
    col3X,
    y + 12.6,
    'Subjects Graded',
    String(activeMode === 'annual' ? (input.cumulativeResults?.length || 0) : input.results.length),
    7.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  doc.setTextColor(100, 116, 139);
  doc.text(activeMode === 'annual' ? 'ANNUAL AVERAGE' : 'TERM AVERAGE', col4X, y + 4);
  doc.setFontSize(13.5);
  doc.setTextColor(27, 79, 216);
  doc.text(`${activeMode === 'annual' ? (input.annualAverage || '0.0') : input.averageScore}%`, col4X, y + 10.8);
  if (activeMode === 'terminal') {
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(`Total Marks: ${input.totalMarks}`, col4X, y + 16.2);
  }

  y += dossierH + 4;

  // 3. Cognitive Domain Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text('COGNITIVE DOMAIN REPORT', M, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Max Scores: Assgnt 1&2 (5 ea) · Test 1&2 (15 ea) · Exam (60) · Total (100)',
    M + W,
    y,
    { align: 'right' }
  );
  y += 2;

  if (activeMode === 'terminal') {
    const cols = [42, 11, 11, 11, 11, 11, 15, 13, 10, 38, 17]; // Sum = 190mm
    const headers = [
      'Subjects',
      'Ass1\n(5)',
      'Ass2\n(5)',
      'Test1\n(15)',
      'Test2\n(15)',
      'Exam\n(60)',
      'Total\n(100)',
      'Subj\nPos',
      'Grd',
      "Teacher's Comment",
      'Sign.',
    ];

    const headerH = 8.5;
    let hx = M;
    doc.setDrawColor(71, 85, 105);
    cols.forEach((cw, idx) => {
      doc.setFillColor(idx === 6 ? 27 : 30, idx === 6 ? 79 : 41, idx === 6 ? 216 : 59);
      doc.rect(hx, y, cw, headerH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(255, 255, 255);
      const lines = headers[idx].split('\n');
      if (lines.length === 2) {
        doc.text(lines[0], hx + cw / 2, y + 3.4, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.2);
        doc.text(lines[1], hx + cw / 2, y + 6.7, { align: 'center' });
      } else {
        doc.text(lines[0], idx === 0 || idx === 9 ? hx + 1.8 : hx + cw / 2, y + 5.2, {
          align: idx === 0 || idx === 9 ? 'left' : 'center',
        });
      }
      hx += cw;
    });
    y += headerH;

    const rows = input.results;
    const maxTableH = 98;
    const rowH = rows.length > 0 ? Math.min(5.8, Math.max(4.4, maxTableH / Math.max(rows.length, 1))) : 8;

    if (rows.length === 0) {
      doc.setDrawColor(203, 213, 225);
      doc.rect(M, y, W, 10, 'D');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text('No cognitive scores recorded for this term.', M + W / 2, y + 6.2, { align: 'center' });
      y += 10;
    } else {
      rows.forEach((r, rIdx) => {
        const isEven = rIdx % 2 === 0;
        const g = getGradeMeta(r.total_score);
        const remark = r.teacher_comment || defaultGetRemark(r.total_score);
        const values = [
          r.subject_name,
          String(r.assgnt1_score ?? 0),
          String(r.assgnt2_score ?? 0),
          String(r.ca1_score ?? 0),
          String(r.ca2_score ?? 0),
          String(r.exam_score ?? 0),
          String(r.total_score),
          r.subject_position || '—',
          g.grade,
          remark,
          r.teacher_sign || '—',
        ];

        let rx = M;
        doc.setDrawColor(203, 213, 225);
        cols.forEach((cw, cIdx) => {
          if (cIdx === 6) {
            doc.setFillColor(239, 246, 255);
          } else if (cIdx === 8) {
            doc.setFillColor(g.bg[0], g.bg[1], g.bg[2]);
          } else if (isEven) {
            doc.setFillColor(255, 255, 255);
          } else {
            doc.setFillColor(248, 250, 252);
          }
          doc.rect(rx, y, cw, rowH, 'FD');

          doc.setFontSize(rowH < 5 ? 6.2 : 6.7);
          if (cIdx === 0) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(15, 23, 42);
            drawCellText(doc, values[cIdx], rx, y, cw, rowH, 'left', 1.5);
          } else if (cIdx === 6) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(27, 79, 216);
            drawCellText(doc, values[cIdx], rx, y, cw, rowH, 'center');
          } else if (cIdx === 8) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(g.rgb[0], g.rgb[1], g.rgb[2]);
            drawCellText(doc, values[cIdx], rx, y, cw, rowH, 'center');
          } else if (cIdx === 9) {
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(51, 65, 85);
            drawCellText(doc, values[cIdx], rx, y, cw, rowH, 'left', 1.5);
          } else {
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(51, 65, 85);
            drawCellText(doc, values[cIdx], rx, y, cw, rowH, 'center');
          }
          rx += cw;
        });
        y += rowH;
      });
    }

    // Aggregate footer row
    const sumPreW = cols[0] + cols[1] + cols[2] + cols[3] + cols[4] + cols[5];
    const sumPostW = W - sumPreW - cols[6];
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(M, y, sumPreW, 6.2, 'FD');
    doc.rect(M + sumPreW, y, cols[6], 6.2, 'FD');
    doc.rect(M + sumPreW + cols[6], y, sumPostW, 6.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text('AGGREGATE SUMMARY', M + sumPreW - 2, y + 4.1, { align: 'right' });
    doc.setTextColor(27, 79, 216);
    doc.setFontSize(7.5);
    doc.text(String(input.totalMarks), M + sumPreW + cols[6] / 2, y + 4.2, { align: 'center' });
    doc.setFontSize(6.8);
    doc.setTextColor(30, 41, 59);
    doc.text(`Overall Average: ${input.averageScore}%`, M + sumPreW + cols[6] + 3, y + 4.2);
    y += 9;
  } else {
    // Annual Cumulative table
    const cols = [44, 13, 13, 14, 13, 13, 14, 13, 13, 14, 26]; // Sum = 190mm
    const subColW = cols[1] + cols[2] + cols[3];

    doc.setFillColor(30, 41, 59);
    doc.setDrawColor(71, 85, 105);
    doc.rect(M, y, cols[0], 9.5, 'FD');
    doc.rect(M + cols[0], y, subColW, 5, 'FD');
    doc.setFillColor(51, 65, 85);
    doc.rect(M + cols[0] + subColW, y, subColW, 5, 'FD');
    doc.setFillColor(27, 79, 216);
    doc.rect(M + cols[0] + subColW * 2, y, subColW, 5, 'FD');
    doc.setFillColor(30, 41, 59);
    doc.rect(M + cols[0] + subColW * 3, y, cols[10], 9.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text('SUBJECTS', M + 2, y + 6);
    doc.text('1ST TERM', M + cols[0] + subColW / 2, y + 3.5, { align: 'center' });
    doc.text('2ND TERM', M + cols[0] + subColW * 1.5, y + 3.5, { align: 'center' });
    doc.text('3RD TERM', M + cols[0] + subColW * 2.5, y + 3.5, { align: 'center' });
    doc.text('ANNUAL AVG', M + W - cols[10] / 2, y + 6, { align: 'center' });

    const subHeaders = ['CA', 'Exm', 'Tot', 'CA', 'Exm', 'Tot', 'CA', 'Exm', 'Tot'];
    let shx = M + cols[0];
    subHeaders.forEach((lbl, idx) => {
      doc.setFillColor(idx === 8 ? 239 : 241, idx === 8 ? 246 : 245, idx === 8 ? 255 : 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(shx, y + 5, cols[idx + 1], 4.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(idx === 8 ? 27 : 71, idx === 8 ? 79 : 85, idx === 8 ? 216 : 105);
      doc.text(lbl, shx + cols[idx + 1] / 2, y + 8, { align: 'center' });
      shx += cols[idx + 1];
    });
    y += 9.5;

    const cumRows = input.cumulativeResults || [];
    const rowH = cumRows.length > 0 ? Math.min(5.8, Math.max(4.4, 92 / Math.max(cumRows.length, 1))) : 8;
    cumRows.forEach((r, idx) => {
      let rx = M;
      const vals = [
        r.subject_name,
        r.first_term.ca || '—',
        r.first_term.exam || '—',
        r.first_term.total || '—',
        r.second_term.ca || '—',
        r.second_term.exam || '—',
        r.second_term.total || '—',
        r.third_term.ca || '—',
        r.third_term.exam || '—',
        r.third_term.total || '—',
        r.cumulative.toFixed(1),
      ];
      cols.forEach((cw, cIdx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
        if (cIdx === 9) doc.setFillColor(239, 246, 255);
        doc.setDrawColor(203, 213, 225);
        doc.rect(rx, y, cw, rowH, 'FD');
        doc.setFont('helvetica', cIdx === 0 || cIdx === 3 || cIdx === 6 || cIdx >= 9 ? 'bold' : 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(cIdx >= 9 ? 27 : 30, cIdx >= 9 ? 79 : 41, cIdx >= 9 ? 216 : 59);
        drawCellText(doc, String(vals[cIdx]), rx, y, cw, rowH, cIdx === 0 ? 'left' : 'center', 1.5);
        rx += cw;
      });
      y += rowH;
    });

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(M, y, W - cols[10], 6.2, 'FD');
    doc.rect(M + W - cols[10], y, cols[10], 6.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text('SESSIONAL PERFORMANCE INDEX', M + W - cols[10] - 3, y + 4.1, { align: 'right' });
    doc.setTextColor(27, 79, 216);
    doc.text(`${input.annualAverage || '0.0'}%`, M + W - cols[10] / 2, y + 4.2, { align: 'center' });
    y += 9;
  }

  // 4. Affective & Psychomotor Domains (compact balanced two-column block)
  const domainY = Math.max(y, 178);
  const leftW = 112;
  const gap = 4;
  const rightW = W - leftW - gap;
  const rightX = M + leftW + gap;

  // Affective header
  doc.setFillColor(30, 41, 59);
  doc.rect(M, domainY, leftW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text('AFFECTIVE DOMAIN REPORT', M + 2, domainY + 3.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  doc.text('Scale: 1 - 5', M + leftW - 2, domainY + 3.8, { align: 'right' });

  const leftAff = AFFECTIVE_ITEMS.slice(0, 11);
  const rightAff = AFFECTIVE_ITEMS.slice(11, 21);
  const affRowH = 4.35;
  const affColW = leftW / 2;

  for (let i = 0; i < 11; i++) {
    const ry = domainY + 5.5 + i * affRowH;
    doc.setDrawColor(203, 213, 225);

    const itemL = leftAff[i];
    doc.setFillColor(255, 255, 255);
    doc.rect(M, ry, affColW, affRowH, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);
    doc.text(itemL.label, M + 1.5, ry + 3);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(27, 79, 216);
    doc.text(String(input.psychomotor?.[itemL.key] || '—'), M + affColW - 2, ry + 3, { align: 'right' });

    const itemR = rightAff[i];
    doc.setFillColor(255, 255, 255);
    doc.rect(M + affColW, ry, affColW, affRowH, 'FD');
    if (itemR) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(itemR.label, M + affColW + 1.5, ry + 3);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(27, 79, 216);
      doc.text(String(input.psychomotor?.[itemR.key] || '—'), M + leftW - 2, ry + 3, { align: 'right' });
    }
  }

  // Psychomotor table
  doc.setFillColor(30, 41, 59);
  doc.rect(rightX, domainY, rightW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text('PSYCHOMOTOR DOMAIN', rightX + 2, domainY + 3.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  doc.text('Scale: 1 - 5', rightX + rightW - 2, domainY + 3.8, { align: 'right' });

  const psyRowH = 4.1;
  PSYCHOMOTOR_ITEMS.forEach((item, idx) => {
    const ry = domainY + 5.5 + idx * psyRowH;
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.rect(rightX, ry, rightW, psyRowH, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);
    doc.text(item.label, rightX + 1.5, ry + 2.85);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(27, 79, 216);
    doc.text(String(input.psychomotor?.[item.key] || '—'), rightX + rightW - 2, ry + 2.85, { align: 'right' });
  });

  // KEY & Grading Box right below Psychomotor
  const keyY = domainY + 5.5 + PSYCHOMOTOR_ITEMS.length * psyRowH + 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightX, keyY, rightW, 9.5, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.6);
  doc.setTextColor(30, 41, 59);
  doc.text('KEY: 5 Excellent · 4 V-Good · 3 Good · 2 Fair · 1 Poor', rightX + 2, keyY + 3.5);
  doc.setDrawColor(226, 232, 240);
  doc.line(rightX + 2, keyY + 4.8, rightX + rightW - 2, keyY + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Grading: A (75-100) B (65-74) C (55-64) D (50-54) E (45-49) F (0-44)', rightX + 2, keyY + 8, {
    maxWidth: rightW - 4,
  });

  // 5. Remarks & Signatures + Verification QR Code
  const remY = Math.max(domainY + 5.5 + 11 * affRowH + 3.5, 235);
  const remW = (W - 4) / 2;
  const remH = 14;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(M, remY, remW, remH, 1, 1, 'FD');
  doc.roundedRect(M + remW + 4, remY, remW, remH, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  doc.setTextColor(100, 116, 139);
  doc.text("CLASS TEACHER'S REMARK", M + 2.5, remY + 4);
  doc.text("PRINCIPAL'S REMARK", M + remW + 6.5, remY + 4);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  doc.setTextColor(30, 41, 59);
  doc.text(input.psychomotor?.teacher_remark || 'No remark recorded.', M + 2.5, remY + 8.5, { maxWidth: remW - 5 });
  doc.text(input.psychomotor?.principal_remark || 'No remark recorded.', M + remW + 6.5, remY + 8.5, { maxWidth: remW - 5 });

  // Signatures + Verification QR
  const sigY = remY + remH + 5;
  const lineY = sigY + 12;

  doc.setDrawColor(30, 41, 59);
  doc.line(M + 4, lineY, M + 42, lineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(71, 85, 105);
  doc.text('CLASS TEACHER', M + 23, lineY + 3.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Date: ${new Date().toLocaleDateString()}`, M + 74, lineY - 2, { align: 'center' });
  doc.line(M + 55, lineY, M + 93, lineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text('SCHOOL STAMP & SEAL', M + 74, lineY + 3.5, { align: 'center' });

  if (sigImg) {
    try {
      doc.addImage(sigImg.dataUrl, sigImg.format, M + 114, sigY + 1, 22, 9.5);
    } catch {
      // Ignore image error cleanly
    }
  }
  doc.line(M + 106, lineY, M + 144, lineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text('PRINCIPAL / HEADMASTER', M + 125, lineY + 3.5, { align: 'center' });

  // QR Verification Box on Far Right
  const qrSize = 18;
  const qrX = M + W - qrSize - 1;
  const qrY = sigY - 2;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(qrX - 1.5, qrY - 1, qrSize + 3, qrSize + 5.5, 1, 1, 'FD');
  doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.setTextColor(27, 79, 216);
  doc.text('SCAN TO VERIFY', qrX + qrSize / 2, qrY + qrSize + 2.8, { align: 'center' });
}

export async function downloadSingleReportCardPDF(input: ReportCardPdfInput): Promise<void> {
  const verifyUrl = buildVerifyReportUrl(
    input.admissionNumber,
    input.activeReport === 'annual' ? 'Annual' : input.term,
    input.session
  );
  const [qrDataUrl, logoImg, sigImg] = await Promise.all([
    QRCode.toDataURL(verifyUrl, { width: 140, margin: 1 }),
    preloadImage(input.schoolLogoUrl),
    preloadImage(input.principalSignatureUrl),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderReportCardPage(doc, input, qrDataUrl, logoImg, sigImg);
  const safeAdm = input.admissionNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeTerm = (input.activeReport === 'annual' ? 'Annual' : input.term).replace(/\s+/g, '_');
  doc.save(`ReportCard_${safeAdm}_${safeTerm}.pdf`);
}

export async function downloadBulkClassReportCardsPDF(
  inputs: ReportCardPdfInput[],
  filename: string
): Promise<void> {
  if (inputs.length === 0) return;

  const first = inputs[0];
  const [logoImg, sigImg, qrUrls] = await Promise.all([
    preloadImage(first.schoolLogoUrl),
    preloadImage(first.principalSignatureUrl),
    Promise.all(
      inputs.map((inp) =>
        QRCode.toDataURL(
          buildVerifyReportUrl(
            inp.admissionNumber,
            inp.activeReport === 'annual' ? 'Annual' : inp.term,
            inp.session
          ),
          { width: 120, margin: 1 }
        )
      )
    ),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  for (let i = 0; i < inputs.length; i++) {
    if (i > 0) doc.addPage('a4', 'portrait');
    renderReportCardPage(doc, inputs[i], qrUrls[i], logoImg, sigImg);
  }
  doc.save(filename);
}
