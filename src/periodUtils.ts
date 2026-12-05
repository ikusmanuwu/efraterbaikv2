import { Transaksi, PengaturanPeriode, PeriodeModel } from './types';

export const BULAN_INDONESIA = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export const DEFAULT_PENGATURAN_PERIODE: PengaturanPeriode = {
  mode: 'auto_salary',
  tanggal_gajian_tetap: 25,
  kata_kunci_gaji: 'gaji,gajian,payroll,salary',
  auto_close_on_next: true,
  batas_tgl_masuk_bulan_depan: 15,
  budget_override: {}
};

export function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateIndo(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function formatRupiah(amount: number): string {
  return 'Rp' + Math.round(amount || 0).toLocaleString('id-ID');
}

/**
 * Menentukan nama bulan & tahun periode dari tanggal mulai gajian.
 * Aturan: Jika tanggal gajian >= batas_tgl_masuk_bulan_depan (default 15),
 * maka masuk periode bulan berikutnya.
 * Contoh: Gajian 25 Desember 2026 -> "Januari 2027"
 * Contoh: Gajian 25 November 2026 -> "Desember 2026"
 */
export function getPeriodeMonthLabel(startDateStr: string, thresholdDay: number = 15): string {
  if (!startDateStr) return '';
  const parts = startDateStr.split('-').map(Number);
  if (parts.length !== 3) return '';
  const [y, m, d] = parts; // m is 1-12

  let targetMonthIndex = m - 1; // 0-11
  let targetYear = y;

  if (d >= thresholdDay) {
    targetMonthIndex += 1;
    if (targetMonthIndex > 11) {
      targetMonthIndex = 0;
      targetYear += 1;
    }
  }

  return `${BULAN_INDONESIA[targetMonthIndex]} ${targetYear}`;
}

/**
 * Check if a transaction is a salary / gaji transaction
 */
export function isSalaryTransaction(tx: Transaksi, keywords: string[]): boolean {
  if (tx.tipe !== 'Pemasukan') return false;
  const itemLower = (tx.item || '').toLowerCase();
  const catLower = (tx.kategori || '').toLowerCase();
  const noteLower = (tx.catatan || '').toLowerCase();

  return keywords.some(k => {
    const kw = k.trim().toLowerCase();
    if (!kw) return false;
    return itemLower.includes(kw) || catLower.includes(kw) || noteLower.includes(kw);
  });
}

/**
 * Generate default periodic range based on fixed cutoff day
 * e.g. cutoff day 25
 */
export function getFixedPaydayRange(cutoffDay: number, referenceDateStr?: string): { start: string; end: string } {
  const today = referenceDateStr ? new Date(referenceDateStr) : new Date();
  const currentDay = today.getDate();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth(); // 0-indexed

  let startYear = currentYear;
  let startMonth = currentMonth;

  if (currentDay >= cutoffDay) {
    startMonth = currentMonth;
    startYear = currentYear;
  } else {
    if (currentMonth === 0) {
      startMonth = 11;
      startYear = currentYear - 1;
    } else {
      startMonth = currentMonth - 1;
    }
  }

  const startDate = new Date(startYear, startMonth, cutoffDay);
  const startStr = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
  const todayStr = getTodayDateString();

  return {
    start: startStr,
    end: todayStr
  };
}

/**
 * Calculate the projected next payday based on last payday or fixed cutoff
 */
export function getNextPayday(lastPaydayStr: string, fixedCutoffDay: number = 25): { dateStr: string; daysLeft: number } {
  const [y, m, d] = lastPaydayStr.split('-').map(Number);
  const lastDate = new Date(y, m - 1, d);

  // Target next month's cutoff day (or if gajian awal bulan, bulan depan tanggal yang sama)
  const targetDay = fixedCutoffDay || d;
  let nextMonthDate = new Date(lastDate.getFullYear(), lastDate.getMonth() + 1, targetDay);

  // Handle cases where lastPayday was e.g. 25 Nov and today is already past 25 Dec without recorded salary yet
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  nextMonthDate.setHours(0, 0, 0, 0);

  if (nextMonthDate.getTime() < today.getTime()) {
    nextMonthDate = new Date(today.getFullYear(), today.getMonth() + (today.getDate() >= targetDay ? 1 : 0), targetDay);
    nextMonthDate.setHours(0, 0, 0, 0);
  }

  const nextStr = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-${String(nextMonthDate.getDate()).padStart(2, '0')}`;
  const diffTime = nextMonthDate.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  return {
    dateStr: nextStr,
    daysLeft: Math.max(0, diffDays)
  };
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function diffDaysBetween(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split('-').map(Number);
  const [yb, mb, db] = dateB.split('-').map(Number);
  const a = new Date(ya, ma - 1, da);
  const b = new Date(yb, mb - 1, db);
  return Math.round(Math.abs(a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
}

interface PaydayCluster {
  startDate: string; // earliest date in this payday cycle
  latestDate: string;
  totalGaji: number;
  items: string[];
  firstTxId: string;
}

/**
 * Group salary transactions that occur on the same payday or within 10 days of each other
 * (e.g. Gaji Mas Icus & Gaji Eva in the same paycheck cycle).
 */
function clusterSalaryPaydays(salaryTxsDesc: Transaksi[]): PaydayCluster[] {
  if (salaryTxsDesc.length === 0) return [];
  const clusters: PaydayCluster[] = [];

  for (const tx of salaryTxsDesc) {
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && diffDaysBetween(lastCluster.startDate, tx.tanggal) <= 10) {
      // Belongs to the same payday cycle; update startDate to the earlier date
      if (tx.tanggal < lastCluster.startDate) {
        lastCluster.startDate = tx.tanggal;
      }
      lastCluster.totalGaji += Number(tx.jumlah) || 0;
      if (!lastCluster.items.includes(tx.item)) {
        lastCluster.items.push(tx.item);
      }
    } else {
      clusters.push({
        startDate: tx.tanggal,
        latestDate: tx.tanggal,
        totalGaji: Number(tx.jumlah) || 0,
        items: [tx.item],
        firstTxId: tx.id
      });
    }
  }
  return clusters;
}

/**
 * Compute periods from all transactions
 */
export function computePeriods(
  transactions: Transaksi[],
  settings: PengaturanPeriode,
  customPeriods: PeriodeModel[] = []
): { activePeriod: PeriodeModel; allPeriods: PeriodeModel[] } {
  const keywords = settings.kata_kunci_gaji.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const todayStr = getTodayDateString();
  const thresholdDay = settings.batas_tgl_masuk_bulan_depan ?? 15;

  // Find all salary transactions sorted by date descending (ignoring future-dated entries > today)
  const salaryTxs = transactions
    .filter(tx => isSalaryTransaction(tx, keywords) && tx.tanggal <= todayStr)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

  const periodsList: PeriodeModel[] = [];

  if (settings.mode === 'auto_salary' && salaryTxs.length > 0) {
    const clusters = clusterSalaryPaydays(salaryTxs);

    // Active period starts from latest payday cluster up to today
    const latestCluster = clusters[0];
    const activeStartDate = latestCluster.startDate;
    const activeMonthLabel = getPeriodeMonthLabel(activeStartDate, thresholdDay);

    const activePeriod: PeriodeModel = {
      id: `period-${latestCluster.firstTxId}`,
      nama: `Periode ${activeMonthLabel}`,
      bulan_label: activeMonthLabel,
      tanggal_mulai: activeStartDate,
      tanggal_selesai: todayStr,
      is_berjalan: true,
      gaji_transaksi_id: latestCluster.firstTxId,
      gaji_jumlah: latestCluster.totalGaji,
      catatan: latestCluster.items.join(' + ')
    };
    periodsList.push(activePeriod);

    // Previous periods from older payday clusters
    for (let i = 1; i < clusters.length; i++) {
      const currentCluster = clusters[i];
      const nextCluster = clusters[i - 1];
      const endDateStr = addDaysToDateStr(nextCluster.startDate, -1);
      const monthLabel = getPeriodeMonthLabel(currentCluster.startDate, thresholdDay);

      periodsList.push({
        id: `period-${currentCluster.firstTxId}`,
        nama: `Periode ${monthLabel}`,
        bulan_label: monthLabel,
        tanggal_mulai: currentCluster.startDate,
        tanggal_selesai: endDateStr >= currentCluster.startDate ? endDateStr : currentCluster.startDate,
        is_berjalan: false,
        gaji_transaksi_id: currentCluster.firstTxId,
        gaji_jumlah: currentCluster.totalGaji,
        catatan: currentCluster.items.join(' + ')
      });
    }
  } else {
    // Mode 2: Fixed day cycle or fallback if no salary found
    const cutoff = settings.tanggal_gajian_tetap || 25;
    const { start } = getFixedPaydayRange(cutoff);
    const activeMonthLabel = getPeriodeMonthLabel(start, thresholdDay);

    const activePeriod: PeriodeModel = {
      id: `period-fixed-active`,
      nama: `Periode ${activeMonthLabel}`,
      bulan_label: activeMonthLabel,
      tanggal_mulai: start,
      tanggal_selesai: todayStr,
      is_berjalan: true,
      catatan: `Siklus tanggal ${cutoff}`
    };
    periodsList.push(activePeriod);

    // Generate 5 previous monthly cycles
    const [startYear, startMonth] = start.split('-').map(Number);
    for (let i = 1; i <= 5; i++) {
      const prevStartDate = new Date(startYear, startMonth - 1 - i, cutoff);
      const prevEndDate = new Date(startYear, startMonth - 1 - i + 1, cutoff - 1);

      const pStart = `${prevStartDate.getFullYear()}-${String(prevStartDate.getMonth() + 1).padStart(2, '0')}-${String(prevStartDate.getDate()).padStart(2, '0')}`;
      const pEnd = `${prevEndDate.getFullYear()}-${String(prevEndDate.getMonth() + 1).padStart(2, '0')}-${String(prevEndDate.getDate()).padStart(2, '0')}`;
      const monthLabel = getPeriodeMonthLabel(pStart, thresholdDay);

      periodsList.push({
        id: `period-fixed-${i}`,
        nama: `Periode ${monthLabel}`,
        bulan_label: monthLabel,
        tanggal_mulai: pStart,
        tanggal_selesai: pEnd,
        is_berjalan: false,
        catatan: `Siklus tanggal ${cutoff}`
      });
    }
  }

  // Merge any custom periods created by user
  customPeriods.forEach(cp => {
    if (!periodsList.some(p => p.id === cp.id)) {
      periodsList.push(cp);
    }
  });

  // Sort periods by start date descending
  periodsList.sort((a, b) => b.tanggal_mulai.localeCompare(a.tanggal_mulai));

  const activePeriod = periodsList.find(p => p.is_berjalan) || periodsList[0];
  return { activePeriod, allPeriods: periodsList };
}

/**
 * Filter transactions within a period
 */
export function filterTransactionsByPeriod(transactions: Transaksi[], period: PeriodeModel): Transaksi[] {
  return transactions.filter(t => {
    return t.tanggal >= period.tanggal_mulai && t.tanggal <= period.tanggal_selesai;
  });
}

/**
 * Calculate stats for a period
 */
export interface PeriodStats {
  totalPengeluaran: number;
  totalPemasukan: number;
  totalSaving: number;
  /** Pengeluaran + Saving/Invest (seluruh uang yang sudah keluar atau dialokasikan ke tabungan) */
  totalTerpakaiDanDialokasi: number;
  /** Sisa Uang Siap Pakai = Pemasukan - Pengeluaran - Saving/Invest */
  sisaUangBisaDigunakan: number;
  /** Sisa Plafon Anggaran = Total Budget - Pengeluaran */
  sisaAnggaran: number;
  daysPassed: number;
  daysRemaining: number;
  dailyAvgSpent: number;
  dailyRecommendedQuota: number;
  savingRatio: number;
  /** Alias ke sisaUangBisaDigunakan (Surplus jika > 0, Minus/Defisit jika < 0) */
  netCashflow: number;
  netCashflowAfterSaving: number;
  isSurplus: boolean;
  statusLabel: 'Surplus' | 'Defisit' | 'Imbang';
}

export function calculatePeriodStats(
  transactionsInPeriod: Transaksi[],
  totalBudget: number,
  period: PeriodeModel,
  fixedCutoffDay: number = 25
): PeriodStats {
  let totalPengeluaran = 0;
  let totalPemasukan = 0;
  let totalSaving = 0;

  transactionsInPeriod.forEach(t => {
    const amt = Number(t.jumlah) || 0;
    if (t.tipe === 'Pengeluaran') {
      totalPengeluaran += amt;
    } else if (t.tipe === 'Pemasukan') {
      totalPemasukan += amt;
    } else if (t.tipe === 'Saving/Invest' || t.kategori === 'Invest') {
      totalSaving += amt;
    }
  });

  // Days calculation
  const start = new Date(period.tanggal_mulai);
  const end = new Date(period.tanggal_selesai);
  const diffTime = Math.abs(end.getTime() - start.getTime());
  const daysPassed = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1);

  // Projected next payday
  const nextPayday = getNextPayday(period.tanggal_mulai, fixedCutoffDay);
  const daysRemaining = period.is_berjalan ? Math.max(1, nextPayday.daysLeft) : 0;

  const totalTerpakaiDanDialokasi = totalPengeluaran + totalSaving;
  const sisaUangBisaDigunakan = totalPemasukan - totalTerpakaiDanDialokasi;
  const sisaAnggaran = totalBudget - totalPengeluaran;
  const dailyAvgSpent = Math.round(totalPengeluaran / daysPassed);
  const dailyRecommendedQuota =
    daysRemaining > 0 && sisaUangBisaDigunakan > 0
      ? Math.round(sisaUangBisaDigunakan / daysRemaining)
      : 0;
  const savingRatio = totalPemasukan > 0 ? Math.round((totalSaving / totalPemasukan) * 100) : 0;

  const netCashflow = sisaUangBisaDigunakan;
  const netCashflowAfterSaving = sisaUangBisaDigunakan;
  const isSurplus = sisaUangBisaDigunakan > 0;
  const statusLabel: 'Surplus' | 'Defisit' | 'Imbang' =
    sisaUangBisaDigunakan > 0 ? 'Surplus' : sisaUangBisaDigunakan < 0 ? 'Defisit' : 'Imbang';

  return {
    totalPengeluaran,
    totalPemasukan,
    totalSaving,
    totalTerpakaiDanDialokasi,
    sisaUangBisaDigunakan,
    sisaAnggaran,
    daysPassed,
    daysRemaining,
    dailyAvgSpent,
    dailyRecommendedQuota,
    savingRatio,
    netCashflow,
    netCashflowAfterSaving,
    isSurplus,
    statusLabel
  };
}
