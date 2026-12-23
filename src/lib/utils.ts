import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { FeeItem, FeeRecord, FeeStandard, Result } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateAdmissionNumber() {
  const year = new Date().getFullYear();
  const random = Math.floor(1000 + Math.random() * 9000);
  return `ADM/${year}/${random}`;
}

export function getHomeRoute(role?: string | null): string {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'teacher':
      return '/teacher';
    case 'cashier':
      return '/cashier';
    case 'exam_officer':
      return '/exam_officer';
    case 'student':
      return '/student';
    case 'parent':
      return '/parent';
    default:
      return '/login';
  }
}

export function getAcademicSessions(currentSession?: string | null): string[] {
  const sessions = new Set<string>(['2023/2024', '2024/2025', '2025/2026', '2026/2027', '2027/2028']);
  const currentYear = new Date().getFullYear();
  for (let y = currentYear - 2; y <= currentYear + 2; y++) {
    sessions.add(`${y}/${y + 1}`);
  }
  if (currentSession && /^\d{4}\/\d{4}$/.test(currentSession.trim())) {
    const startYear = parseInt(currentSession.split('/')[0], 10);
    for (let y = startYear - 2; y <= startYear + 2; y++) {
      sessions.add(`${y}/${y + 1}`);
    }
    sessions.add(currentSession.trim());
  }
  return Array.from(sessions).sort();
}

export function formatOrdinal(n: number): string {
  const j = n % 10;
  const k = n % 100;
  if (j === 1 && k !== 11) return `${n}st`;
  if (j === 2 && k !== 12) return `${n}nd`;
  if (j === 3 && k !== 13) return `${n}rd`;
  return `${n}th`;
}

export function computeCompetitionRanks<T>(items: { id: T; score: number }[]): Map<T, number> {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const rankMap = new Map<T, number>();
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && Math.abs(sorted[i].score - sorted[i - 1].score) > 1e-6) {
      currentRank = i + 1;
    }
    rankMap.set(sorted[i].id, currentRank);
  }
  return rankMap;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Neutralize spreadsheet formula prefixes
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export interface ComputedFeeSummary {
  grossTotal: number;
  waiverAmount: number;
  waiverReason: string;
  netPayable: number;
  amountPaid: number;
  balance: number;
  status: 'Paid' | 'Partial' | 'Not Paid';
  isPaid: boolean;
  items: FeeItem[];
}

export function normalizeFeeItems(rawItems: unknown): FeeItem[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((item): item is { name?: unknown; amount?: unknown } => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: String(item.name || '').trim(),
      amount: Math.max(0, Number(item.amount || 0)),
    }))
    .filter((item) => item.name.length > 0 && item.amount >= 0);
}

/**
 * Single authoritative fee calculation helper accounting for Fee Itemization & Waivers.
 * Prevents waived/zero-net balances from being falsely marked unpaid.
 */
export function computeFeeSummary(
  record?: Partial<FeeRecord> | null,
  standard?: Partial<FeeStandard> | null
): ComputedFeeSummary {
  const recordTotal = Number(record?.total_amount || 0);
  const standardTotal = Number(standard?.amount || 0);
  const grossTotal = Math.max(0, recordTotal > 0 ? recordTotal : standardTotal);
  const waiverAmount = Math.min(grossTotal, Math.max(0, Number(record?.waiver_amount || 0)));
  const netPayable = Math.max(0, grossTotal - waiverAmount);
  const amountPaid = Math.max(0, Number(record?.amount_paid || 0));
  const balance = Math.max(0, netPayable - amountPaid);

  const recordItems = normalizeFeeItems(record?.fee_items);
  const standardItems = normalizeFeeItems(standard?.items);
  const items = recordItems.length > 0 ? recordItems : standardItems;

  const isWaivedFull = waiverAmount > 0 && netPayable === 0;
  const isPaid =
    record?.status === 'Paid' ||
    isWaivedFull ||
    (grossTotal > 0 && amountPaid >= netPayable);

  let status: 'Paid' | 'Partial' | 'Not Paid' = 'Not Paid';
  if (isPaid) {
    status = 'Paid';
  } else if (amountPaid > 0) {
    status = 'Partial';
  }

  return {
    grossTotal,
    waiverAmount,
    waiverReason: String(record?.waiver_reason || '').trim(),
    netPayable,
    amountPaid,
    balance,
    status,
    isPaid,
    items,
  };
}

/**
 * Computes consistent subject total from detailed breakdown, falling back safely to legacy total_score.
 */
export function getRowScoreTotal(r?: Partial<Result> | null): number {
  if (!r) return 0;
  const componentSum =
    Number(r.assgnt1_score || 0) +
    Number(r.assgnt2_score || 0) +
    Number(r.ca1_score || 0) +
    Number(r.ca2_score || 0) +
    Number(r.exam_score || 0);
  if (componentSum > 0) return Math.min(100, Math.max(0, componentSum));
  return Math.min(100, Math.max(0, Number(r.total_score || 0)));
}
