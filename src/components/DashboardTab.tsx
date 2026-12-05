import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  DoughnutController,
  ArcElement,
  BarController,
  BarElement,
  Tooltip,
  Legend
} from 'chart.js';
import { Calendar } from 'lucide-react';
import { Transaksi, Anggaran, PeriodeModel } from '../types';
import {
  BULAN_INDONESIA,
  filterTransactionsByPeriod,
  formatDateIndo,
  formatRupiah
} from '../periodUtils';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  DoughnutController,
  ArcElement,
  BarController,
  BarElement,
  Tooltip,
  Legend
);

const CHART_COLORS = [
  '#2d6a4f',
  '#3b82f6',
  '#e69f00',
  '#c0392b',
  '#8b5cf6',
  '#14b8a6',
  '#ec4899',
  '#6b7a40',
  '#b8732a',
  '#5566c2',
  '#9d857b',
  '#10a37f',
  '#0284c7',
  '#f97316',
  '#64748b',
  '#84cc16'
];

interface DashboardTabProps {
  transaksiList: Transaksi[];
  anggaranList: Anggaran[];
  kategoriGroups: { label: string; kategoris: string[] }[];
  allPeriods: PeriodeModel[];
  currentSelectedPeriod: PeriodeModel | undefined;
  onSelectPeriod: (periodId: string) => void;
}

export default function DashboardTab({
  transaksiList,
  anggaranList,
  kategoriGroups,
  allPeriods,
  currentSelectedPeriod,
  onSelectPeriod
}: DashboardTabProps) {
  const [trendMode, setTrendMode] = useState<'monthly' | 'period'>('monthly');

  const trendCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pieCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const trendChartRef = useRef<Chart | null>(null);
  const pieChartRef = useRef<Chart | null>(null);
  const barChartRef = useRef<Chart | null>(null);

  // 1. Compute 6-month / 6-period trend data
  const trendData = useMemo(() => {
    if (trendMode === 'period' && allPeriods.length > 0) {
      const latest6 = [...allPeriods]
        .slice(0, 6)
        .reverse();

      const labels = latest6.map(p => {
        if (p.bulan_label) {
          const parts = p.bulan_label.split(' ');
          return parts.length === 2 ? `${parts[0].slice(0, 3)} ${parts[1]}` : p.bulan_label;
        }
        return p.nama.replace(/^Periode\s+/i, '');
      });

      const pengeluaran = latest6.map(p => {
        const txs = filterTransactionsByPeriod(transaksiList, p);
        return txs
          .filter(t => t.tipe === 'Pengeluaran')
          .reduce((sum, t) => sum + Number(t.jumlah || 0), 0);
      });

      const saving = latest6.map(p => {
        const txs = filterTransactionsByPeriod(transaksiList, p);
        return txs
          .filter(t => t.tipe === 'Saving/Invest' || (t.kategori === 'Invest' && t.tipe !== 'Pemasukan'))
          .reduce((sum, t) => sum + Number(t.jumlah || 0), 0);
      });

      return { labels, pengeluaran, saving };
    }

    // Default: 6 calendar months ending on current month
    const now = new Date();
    const months: { ym: string; label: string }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      months.push({
        ym: `${y}-${String(m + 1).padStart(2, '0')}`,
        label: `${BULAN_INDONESIA[m].slice(0, 3)} ${y}`
      });
    }

    const pengeluaran = new Array(6).fill(0);
    const saving = new Array(6).fill(0);

    transaksiList.forEach(t => {
      if (!t.tanggal) return;
      const ym = t.tanggal.slice(0, 7);
      const idx = months.findIndex(m => m.ym === ym);
      if (idx < 0) return;
      const amt = Number(t.jumlah || 0);
      if (t.tipe === 'Pengeluaran') {
        pengeluaran[idx] += amt;
      }
      if (t.tipe === 'Saving/Invest' || (t.kategori === 'Invest' && t.tipe !== 'Pemasukan')) {
        saving[idx] += amt;
      }
    });

    return {
      labels: months.map(m => m.label),
      pengeluaran,
      saving
    };
  }, [transaksiList, allPeriods, trendMode]);

  // 2. Compute category breakdown & budget vs realization for selected period
  const categoryRows = useMemo(() => {
    const budgetMap: Record<string, number> = {};
    anggaranList.forEach(a => {
      budgetMap[a.kategori] = Number(a.budget || 0);
    });

    const realisasiPerKategori: Record<string, number> = {};
    if (currentSelectedPeriod) {
      const txInPeriod = filterTransactionsByPeriod(transaksiList, currentSelectedPeriod);
      txInPeriod.forEach(t => {
        if (t.tipe === 'Pengeluaran') {
          realisasiPerKategori[t.kategori] =
            (realisasiPerKategori[t.kategori] || 0) + Number(t.jumlah || 0);
        }
      });
    }

    return kategoriGroups
      .map(group => {
        const budget = budgetMap[group.label] || 0;
        const realisasi = group.kategoris.reduce(
          (sum, k) => sum + (realisasiPerKategori[k] || 0),
          0
        );
        return {
          label: group.label,
          budget,
          realisasi
        };
      })
      .filter(r => r.budget > 0 || r.realisasi > 0);
  }, [anggaranList, kategoriGroups, transaksiList, currentSelectedPeriod]);

  const pieRows = useMemo(() => categoryRows.filter(r => r.realisasi > 0), [categoryRows]);

  // Render Chart 1: Tren 6 Bulan Terakhir
  useEffect(() => {
    const canvas = trendCanvasRef.current;
    if (!canvas) return;
    if (trendChartRef.current) {
      trendChartRef.current.destroy();
    }

    trendChartRef.current = new Chart(canvas, {
      type: 'line',
      data: {
        labels: trendData.labels,
        datasets: [
          {
            label: 'Pengeluaran',
            data: trendData.pengeluaran,
            borderColor: '#c0392b',
            backgroundColor: 'rgba(192, 57, 43, 0.11)',
            borderWidth: 2.2,
            pointRadius: 3.5,
            pointHoverRadius: 5,
            pointBackgroundColor: '#ffffff',
            pointBorderColor: '#c0392b',
            pointBorderWidth: 2,
            tension: 0.35,
            fill: true
          },
          {
            label: 'Ditabung/Invest',
            data: trendData.saving,
            borderColor: '#2f6f4f',
            backgroundColor: 'rgba(47, 111, 79, 0.12)',
            borderWidth: 2.2,
            pointRadius: 3.5,
            pointHoverRadius: 5,
            pointBackgroundColor: '#ffffff',
            pointBorderColor: '#2f6f4f',
            pointBorderWidth: 2,
            tension: 0.35,
            fill: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 28,
              boxHeight: 10,
              padding: 14,
              font: { size: 11 }
            }
          },
          tooltip: {
            callbacks: {
              label: ctx => `${ctx.dataset.label}: ${formatRupiah(Number(ctx.parsed.y || 0))}`
            }
          }
        },
        scales: {
          x: {
            grid: {
              color: 'rgba(0,0,0,0.05)'
            },
            ticks: {
              font: { size: 11 }
            }
          },
          y: {
            beginAtZero: true,
            grid: {
              color: 'rgba(0,0,0,0.06)'
            },
            ticks: {
              font: { size: 11 },
              callback: value => formatRupiah(Number(value || 0))
            }
          }
        }
      }
    });

    return () => {
      if (trendChartRef.current) {
        trendChartRef.current.destroy();
        trendChartRef.current = null;
      }
    };
  }, [trendData]);

  // Render Chart 2: Proporsi Pengeluaran per Kategori (Doughnut)
  useEffect(() => {
    const canvas = pieCanvasRef.current;
    if (!canvas) return;
    if (pieChartRef.current) {
      pieChartRef.current.destroy();
    }

    const total = pieRows.reduce((s, r) => s + r.realisasi, 0);

    pieChartRef.current = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: pieRows.map(r => r.label),
        datasets: [
          {
            data: pieRows.map(r => r.realisasi),
            backgroundColor: pieRows.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
            borderColor: '#ffffff',
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '52%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              boxHeight: 12,
              padding: 10,
              font: { size: 11 }
            }
          },
          tooltip: {
            callbacks: {
              label: ctx => {
                const val = Number(ctx.parsed || 0);
                const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                return `${ctx.label}: ${formatRupiah(val)} (${pct}%)`;
              }
            }
          }
        }
      }
    });

    return () => {
      if (pieChartRef.current) {
        pieChartRef.current.destroy();
        pieChartRef.current = null;
      }
    };
  }, [pieRows]);

  // Render Chart 3: Anggaran vs Realisasi (Horizontal Bar)
  useEffect(() => {
    const canvas = barCanvasRef.current;
    if (!canvas) return;
    if (barChartRef.current) {
      barChartRef.current.destroy();
    }

    barChartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: categoryRows.map(r => r.label),
        datasets: [
          {
            label: 'Anggaran',
            data: categoryRows.map(r => r.budget),
            backgroundColor: '#cbd5e1',
            borderRadius: 2
          },
          {
            label: 'Realisasi',
            data: categoryRows.map(r => r.realisasi),
            backgroundColor: categoryRows.map(r =>
              r.realisasi > r.budget && r.budget > 0 ? '#c0392b' : '#2f6f4f'
            ),
            borderRadius: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 26,
              boxHeight: 10,
              padding: 14,
              font: { size: 11 }
            }
          },
          tooltip: {
            callbacks: {
              label: ctx => `${ctx.dataset.label}: ${formatRupiah(Number(ctx.parsed.x || 0))}`
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: {
              color: 'rgba(0,0,0,0.06)'
            },
            ticks: {
              font: { size: 11 },
              callback: value => formatRupiah(Number(value || 0))
            }
          },
          y: {
            grid: {
              color: 'rgba(0,0,0,0.04)'
            },
            ticks: {
              autoSkip: false,
              font: { size: 11 }
            }
          }
        }
      }
    });

    return () => {
      if (barChartRef.current) {
        barChartRef.current.destroy();
        barChartRef.current = null;
      }
    };
  }, [categoryRows]);

  const barHeight = Math.max(320, categoryRows.length * 30);

  return (
    <div className="space-y-4">
      {/* Konteks Periode Selector */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <Calendar className="w-4 h-4 text-[#2f6f4f] shrink-0" />
          <div>
            <span className="font-semibold text-gray-800">Konteks Grafik Periode:</span>{' '}
            {currentSelectedPeriod
              ? `${formatDateIndo(currentSelectedPeriod.tanggal_mulai)} s/d ${formatDateIndo(
                  currentSelectedPeriod.tanggal_selesai
                )}`
              : '-'}
          </div>
        </div>
        <select
          value={currentSelectedPeriod?.id || ''}
          onChange={e => onSelectPeriod(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 rounded-xl text-xs font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#2f6f4f]"
        >
          {allPeriods.map(p => (
            <option key={p.id} value={p.id}>
              {p.nama} {p.is_berjalan ? '(Berjalan)' : ''}
            </option>
          ))}
        </select>
      </div>

      {/* Card 1: Tren 6 Bulan Terakhir */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-base font-bold text-gray-900">
            {trendMode === 'monthly' ? 'Tren 6 Bulan Terakhir' : 'Tren 6 Periode Gajian Terakhir'}
          </h3>
          <div className="inline-flex bg-gray-100 p-0.5 rounded-lg text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setTrendMode('monthly')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                trendMode === 'monthly'
                  ? 'bg-white text-[#2f6f4f] shadow-2xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Bulan
            </button>
            <button
              type="button"
              onClick={() => setTrendMode('period')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                trendMode === 'period'
                  ? 'bg-white text-[#2f6f4f] shadow-2xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Periode Gajian
            </button>
          </div>
        </div>
        <div className="relative h-64">
          <canvas ref={trendCanvasRef} />
        </div>
      </div>

      {/* Card 2: Proporsi Pengeluaran per Kategori */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-base font-bold text-gray-900">Proporsi Pengeluaran per Kategori</h3>
          <span className="text-xs font-medium text-gray-500">
            {currentSelectedPeriod?.nama || ''}
          </span>
        </div>
        {pieRows.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-400">
            Belum ada pengeluaran pada periode ini.
          </div>
        ) : (
          <div className="relative h-80">
            <canvas ref={pieCanvasRef} />
          </div>
        )}
      </div>

      {/* Card 3: Anggaran vs Realisasi */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-base font-bold text-gray-900">Anggaran vs Realisasi</h3>
          <span className="text-xs font-medium text-gray-500">
            {currentSelectedPeriod?.nama || ''}
          </span>
        </div>
        {categoryRows.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-400">
            Belum ada data anggaran maupun realisasi pada periode ini.
          </div>
        ) : (
          <div className="relative" style={{ height: `${barHeight}px` }}>
            <canvas ref={barCanvasRef} />
          </div>
        )}
      </div>
    </div>
  );
}
