import {
  formatWitaDateKey,
  formatWitaJamMenit,
  formatWitaTanggalLengkap,
  type AbsenDatangRecord,
} from './absensiHelpers';
import { toMillis, type UserProfile } from './accountStatusHelpers';

export const ABSENSI_RECAP_QUERY_LIMIT = 500;

export type AbsenPulangRecapStatus =
  | 'clocked_out'
  | 'pending_today'
  | 'missed_past';

export interface SudahAbsenRecapItem {
  record: AbsenDatangRecord;
  jamDatangLabel: string;
  jamPulangLabel: string;
  pulangStatus: AbsenPulangRecapStatus;
  isDeletedAccount: boolean;
  isInactiveAccount: boolean;
}

export interface DailyAbsensiRecapSummary {
  totalActiveTeachers: number;
  activeAttendedCount: number;
  belumAbsenCount: number;
  totalRecordedCount: number;
  sudahPulangCount: number;
  extraNonActiveCount: number;
}

export interface DailyAbsensiRecapResult {
  summary: DailyAbsensiRecapSummary;
  sudahAbsen: SudahAbsenRecapItem[];
  belumAbsen: UserProfile[];
  filteredSudahAbsen: SudahAbsenRecapItem[];
  filteredBelumAbsen: UserProfile[];
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_PATTERN.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function getTodayWitaDateKey(now: Date = new Date()): string {
  return formatWitaDateKey(now);
}

export function getYesterdayWitaDateKey(
  todayKey: string = getTodayWitaDateKey(),
): string {
  if (!isValidDateKey(todayKey)) {
    return formatWitaDateKey(Date.now() - 24 * 60 * 60 * 1000);
  }
  const [yearStr, monthStr, dayStr] = todayKey.split('-');
  const utcMs = Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
  const prev = new Date(utcMs - 24 * 60 * 60 * 1000);
  const year = prev.getUTCFullYear();
  const month = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const day = String(prev.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function clampWitaDateKey(
  candidate: string,
  maxDateKey: string = getTodayWitaDateKey(),
): string {
  if (!isValidDateKey(candidate)) {
    return maxDateKey;
  }
  if (candidate > maxDateKey) {
    return maxDateKey;
  }
  return candidate;
}

export function formatWitaDateKeyToLongLabel(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const date = new Date(`${dateKey}T12:00:00+08:00`);
  return formatWitaTanggalLengkap(date);
}

export function buildDailyAbsensiRecap(params: {
  records: AbsenDatangRecord[];
  teachers: UserProfile[];
  excludeUids?: string[];
  searchQuery?: string;
  isToday?: boolean;
}): DailyAbsensiRecapResult {
  const excludeSet = new Set(params.excludeUids ?? []);
  const isToday = params.isToday ?? true;

  const teachersByUid = new Map<string, UserProfile>();
  const activeTeachers: UserProfile[] = [];

  for (const teacher of params.teachers) {
    if (!teacher.uid || excludeSet.has(teacher.uid) || teacher.role !== 'guru') {
      continue;
    }
    teachersByUid.set(teacher.uid, teacher);
    if (teacher.status === 'active') {
      activeTeachers.push(teacher);
    }
  }

  activeTeachers.sort((a, b) =>
    (a.namaLengkap || a.email).localeCompare(
      b.namaLengkap || b.email,
      'id-ID',
      { sensitivity: 'base' },
    ),
  );

  // Deduplikasi per UID dan kecualikan UID non-guru (mis. admin)
  const recordByUid = new Map<string, AbsenDatangRecord>();
  for (const record of params.records) {
    if (!record.uid || excludeSet.has(record.uid)) continue;
    const existing = recordByUid.get(record.uid);
    if (!existing || toMillis(record.waktuDatang) < toMillis(existing.waktuDatang)) {
      recordByUid.set(record.uid, record);
    }
  }

  const sortedRecords = Array.from(recordByUid.values()).sort((a, b) => {
    const aMs = toMillis(a.waktuDatang);
    const bMs = toMillis(b.waktuDatang);
    if (aMs !== bMs) {
      if (aMs === 0) return 1;
      if (bMs === 0) return -1;
      return aMs - bMs;
    }
    return (a.namaLengkap || a.email).localeCompare(
      b.namaLengkap || b.email,
      'id-ID',
      { sensitivity: 'base' },
    );
  });

  const activeUidSet = new Set(activeTeachers.map((t) => t.uid));
  const attendedUidSet = new Set(sortedRecords.map((r) => r.uid));

  let sudahPulangCount = 0;

  const sudahAbsen: SudahAbsenRecapItem[] = sortedRecords.map((record) => {
    const teacherProfile = teachersByUid.get(record.uid);
    const jamPulangLabel = formatWitaJamMenit(record.waktuPulang);
    const pulangStatus: AbsenPulangRecapStatus = jamPulangLabel
      ? 'clocked_out'
      : isToday
        ? 'pending_today'
        : 'missed_past';

    if (pulangStatus === 'clocked_out') {
      sudahPulangCount += 1;
    }

    return {
      record,
      jamDatangLabel: formatWitaJamMenit(record.waktuDatang) || '—',
      jamPulangLabel,
      pulangStatus,
      isDeletedAccount: !teacherProfile,
      isInactiveAccount:
        Boolean(teacherProfile) && teacherProfile?.status !== 'active',
    };
  });

  const belumAbsen = activeTeachers.filter(
    (teacher) => !attendedUidSet.has(teacher.uid),
  );

  const activeAttendedCount = activeTeachers.length - belumAbsen.length;
  const extraNonActiveCount = sortedRecords.filter(
    (record) => !activeUidSet.has(record.uid),
  ).length;

  const normalizedQuery = (params.searchQuery ?? '').trim().toLowerCase();

  const filteredSudahAbsen = !normalizedQuery
    ? sudahAbsen
    : sudahAbsen.filter(
        ({ record }) =>
          record.namaLengkap.toLowerCase().includes(normalizedQuery) ||
          record.email.toLowerCase().includes(normalizedQuery),
      );

  const filteredBelumAbsen = !normalizedQuery
    ? belumAbsen
    : belumAbsen.filter(
        (teacher) =>
          teacher.namaLengkap.toLowerCase().includes(normalizedQuery) ||
          teacher.email.toLowerCase().includes(normalizedQuery),
      );

  return {
    summary: {
      totalActiveTeachers: activeTeachers.length,
      activeAttendedCount,
      belumAbsenCount: belumAbsen.length,
      totalRecordedCount: sudahAbsen.length,
      sudahPulangCount,
      extraNonActiveCount,
    },
    sudahAbsen,
    belumAbsen,
    filteredSudahAbsen,
    filteredBelumAbsen,
  };
}
