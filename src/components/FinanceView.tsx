import React, {useMemo, useState} from 'react';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import type {Appointment, Client, Expense, StudioSettings} from '../types';
import {
  addDays,
  formatCurrency,
  formatDateBR,
  formatDateShortBR,
  formatWeekdayFull,
  generateId,
  getRemainingAmount,
  toDateKey,
} from '../lib/utils';
import {exportStudioToExcel} from '../lib/exportExcel';
import {Avatar} from './Avatar';
import {ModalSheet} from './ModalSheet';

type FinancePeriod = 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom' | 'all';

interface FinanceViewProps {
  appointments: Appointment[];
  clients: Client[];
  expenses: Expense[];
  settings: StudioSettings;
  onAddExpense: (expense: Expense) => void;
  onDeleteExpense: (expenseId: string) => void;
  onOpenClient: (client: Client) => void;
  onNotify: (msg: string) => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  appointments,
  clients,
  expenses,
  settings,
  onAddExpense,
  onDeleteExpense,
  onOpenClient,
  onNotify,
}) => {
  const today = toDateKey(new Date());
  const [period, setPeriod] = useState<FinancePeriod>('monthly');
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [customStart, setCustomStart] = useState<string>(() => addDays(today, -14));
  const [customEnd, setCustomEnd] = useState<string>(today);
  const [rankingSort, setRankingSort] = useState<'revenue' | 'visits'>('revenue');

  // Expense modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expDesc, setExpDesc] = useState('');
  const [expCategory, setExpCategory] = useState(
    settings.expenseCategories[0] || 'Insumos (Henna/Pinças)'
  );
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(today);
  const [expMethod, setExpMethod] = useState(settings.paymentMethods[0] || 'Pix');
  const [expNotes, setExpNotes] = useState('');

  const openExpenseModal = () => {
    setExpDate(period === 'daily' ? selectedDay : today);
    setExpenseModalOpen(true);
  };

  const dateRange = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();

    if (period === 'daily') {
      const safeDay = selectedDay || today;
      return {
        start: safeDay,
        end: safeDay,
        label: `${formatWeekdayFull(safeDay)}, ${formatDateBR(safeDay)}`,
        suffix: `diario-${safeDay}`,
      };
    }
    if (period === 'weekly') {
      const start = addDays(today, -6);
      const end = addDays(today, 6);
      return {start, end, label: 'Últimos e próximos 7 dias', suffix: 'semanal'};
    }
    if (period === 'monthly') {
      const start = toDateKey(new Date(y, m, 1));
      const end = toDateKey(new Date(y, m + 1, 0));
      const monthLabel = new Intl.DateTimeFormat('pt-BR', {
        month: 'long',
        year: 'numeric',
      }).format(now);
      return {start, end, label: monthLabel, suffix: 'mensal'};
    }
    if (period === 'annual') {
      return {start: `${y}-01-01`, end: `${y}-12-31`, label: `Ano de ${y}`, suffix: `anual-${y}`};
    }
    if (period === 'custom') {
      const a = customStart || today;
      const b = customEnd || today;
      const start = a <= b ? a : b;
      const end = a <= b ? b : a;
      const label =
        start === end
          ? `Período: ${formatDateBR(start)}`
          : `Período: ${formatDateBR(start)} a ${formatDateBR(end)}`;
      return {start, end, label, suffix: `periodo-${start}-a-${end}`};
    }
    return {start: '0000-01-01', end: '9999-12-31', label: 'Todo o histórico', suffix: 'geral'};
  }, [period, selectedDay, customStart, customEnd, today]);

  const customDayCount = useMemo(() => {
    const [sy, sm, sd] = dateRange.start.split('-').map(Number);
    const [ey, em, ed] = dateRange.end.split('-').map(Number);
    if (!sy || !ey || dateRange.start === '0000-01-01') return 0;
    const startMs = Date.UTC(sy, (sm || 1) - 1, sd || 1);
    const endMs = Date.UTC(ey, (em || 1) - 1, ed || 1);
    return Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  }, [dateRange]);

  const periodAppointments = useMemo(() => {
    return appointments.filter(
      (a) => a.date >= dateRange.start && a.date <= dateRange.end
    );
  }, [appointments, dateRange]);

  const periodExpenses = useMemo(() => {
    return expenses
      .filter((e) => e.date >= dateRange.start && e.date <= dateRange.end)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, dateRange]);

  const metrics = useMemo(() => {
    let servicesBalanceReceived = 0;
    let depositsReceived = 0;
    let tipsReceived = 0;
    let packagesReceived = 0;
    let forecastToReceive = 0;

    let completedCount = 0;
    let scheduledCount = 0;
    let cancelledClient = 0;
    let cancelledPro = 0;
    let rescheduledClient = 0;
    let rescheduledPro = 0;

    const paymentMethodTotals = new Map<string, number>();

    for (const apt of periodAppointments) {
      for (const r of apt.rescheduleHistory) {
        if (r.requestedBy === 'client') rescheduledClient += 1;
        else rescheduledPro += 1;
      }

      if (apt.status === 'cancelled') {
        if (apt.cancellation?.requestedBy === 'client') cancelledClient += 1;
        else cancelledPro += 1;
        continue;
      }

      if (apt.depositPaid && apt.depositAmount > 0) {
        depositsReceived += apt.depositAmount;
        const m = apt.depositPaymentMethod || 'Outros';
        paymentMethodTotals.set(m, (paymentMethodTotals.get(m) || 0) + apt.depositAmount);
      }

      if (apt.status === 'completed') {
        completedCount += 1;
        const rem = apt.completion?.remainingPaid ?? getRemainingAmount(apt);
        const tip = apt.completion?.tipAmount ?? 0;
        servicesBalanceReceived += rem;
        tipsReceived += tip;

        const method = apt.completion?.paymentMethod || 'Outros';
        if (rem + tip > 0) {
          paymentMethodTotals.set(method, (paymentMethodTotals.get(method) || 0) + rem + tip);
        }
      } else if (apt.status === 'scheduled') {
        scheduledCount += 1;
        forecastToReceive += getRemainingAmount(apt);
      }
    }

    // Packages purchased within the period
    for (const c of clients) {
      for (const pkg of c.packages) {
        if (pkg.purchasedAt >= dateRange.start && pkg.purchasedAt <= dateRange.end) {
          packagesReceived += pkg.pricePaid;
          const m = pkg.paymentMethod || 'Outros';
          if (pkg.pricePaid > 0) {
            paymentMethodTotals.set(m, (paymentMethodTotals.get(m) || 0) + pkg.pricePaid);
          }
        }
      }
    }

    const totalReceived =
      servicesBalanceReceived + depositsReceived + tipsReceived + packagesReceived;
    const totalExpenses = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalReceived - totalExpenses;
    const totalRescheduled = rescheduledClient + rescheduledPro;
    const totalCancelled = cancelledClient + cancelledPro;

    const paymentBreakdown = Array.from(paymentMethodTotals.entries())
      .map(([method, amount]) => ({
        method,
        amount,
        share: totalReceived > 0 ? (amount / totalReceived) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalReceived,
      servicesBalanceReceived,
      depositsReceived,
      tipsReceived,
      packagesReceived,
      totalExpenses,
      netProfit,
      forecastToReceive,
      completedCount,
      scheduledCount,
      totalRescheduled,
      rescheduledClient,
      rescheduledPro,
      totalCancelled,
      cancelledClient,
      cancelledPro,
      paymentBreakdown,
    };
  }, [periodAppointments, periodExpenses, clients, dateRange]);

  const chartData = useMemo(() => {
    const buckets: {
      label: string;
      services: number;
      deposits: number;
      tips: number;
      expenses: number;
      total: number;
    }[] = [];

    const periodPackages = clients.flatMap((c) =>
      c.packages.filter((p) => p.purchasedAt >= dateRange.start && p.purchasedAt <= dateRange.end)
    );

    const buildSingleDayShiftBuckets = (targetDate: string) => {
      const shifts = [
        {label: 'Manhã', services: 0, deposits: 0, tips: 0, expenses: 0, total: 0},
        {label: 'Tarde', services: 0, deposits: 0, tips: 0, expenses: 0, total: 0},
        {label: 'Noite', services: 0, deposits: 0, tips: 0, expenses: 0, total: 0},
      ];

      for (const a of periodAppointments) {
        if (a.date !== targetDate || a.status === 'cancelled') continue;
        const hour = Number(a.time.split(':')[0]) || 9;
        const idx = hour < 12 ? 0 : hour < 18 ? 1 : 2;
        if (a.depositPaid) shifts[idx].deposits += a.depositAmount;
        if (a.status === 'completed') {
          shifts[idx].services += a.completion?.remainingPaid ?? getRemainingAmount(a);
          shifts[idx].tips += a.completion?.tipAmount ?? 0;
        }
      }

      for (const s of shifts) {
        s.total = s.services + s.deposits + s.tips;
        buckets.push(s);
      }

      const pkgTotal = periodPackages
        .filter((p) => p.purchasedAt === targetDate)
        .reduce((sum, p) => sum + p.pricePaid, 0);
      const dayExpenses = periodExpenses
        .filter((e) => e.date === targetDate)
        .reduce((sum, e) => sum + e.amount, 0);
      const totalServices = shifts.reduce((s, x) => s + x.services, 0) + pkgTotal;
      const totalDeposits = shifts.reduce((s, x) => s + x.deposits, 0);
      const totalTips = shifts.reduce((s, x) => s + x.tips, 0);

      buckets.push({
        label: 'Total Dia',
        services: totalServices,
        deposits: totalDeposits,
        tips: totalTips,
        expenses: dayExpenses,
        total: totalServices + totalDeposits + totalTips,
      });
    };

    const sumRange = (startKey: string, endKey: string) => {
      let services = 0;
      let deposits = 0;
      let tips = 0;
      for (const a of periodAppointments) {
        if (a.date < startKey || a.date > endKey || a.status === 'cancelled') continue;
        if (a.depositPaid) deposits += a.depositAmount;
        if (a.status === 'completed') {
          services += a.completion?.remainingPaid ?? getRemainingAmount(a);
          tips += a.completion?.tipAmount ?? 0;
        }
      }
      for (const p of periodPackages) {
        if (p.purchasedAt >= startKey && p.purchasedAt <= endKey) {
          services += p.pricePaid;
        }
      }
      const exp = periodExpenses
        .filter((e) => e.date >= startKey && e.date <= endKey)
        .reduce((s, e) => s + e.amount, 0);
      return {services, deposits, tips, expenses: exp, total: services + deposits + tips};
    };

    const monthNames = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ];

    if (period === 'daily') {
      buildSingleDayShiftBuckets(dateRange.start);
    } else if (period === 'weekly') {
      for (let i = -6; i <= 0; i++) {
        const dKey = addDays(today, i);
        buckets.push({
          label: formatDateShortBR(dKey),
          ...sumRange(dKey, dKey),
        });
      }
    } else if (period === 'monthly') {
      const weekTotals = [0, 1, 2, 3, 4].map((idx) => ({
        label: `Sem ${idx + 1}`,
        services: 0,
        deposits: 0,
        tips: 0,
        expenses: 0,
        total: 0,
      }));
      for (const a of periodAppointments) {
        if (a.status === 'cancelled') continue;
        const day = Number(a.date.split('-')[2]) || 1;
        const idx = Math.min(4, Math.floor((day - 1) / 7));
        if (a.depositPaid) weekTotals[idx].deposits += a.depositAmount;
        if (a.status === 'completed') {
          weekTotals[idx].services += a.completion?.remainingPaid ?? getRemainingAmount(a);
          weekTotals[idx].tips += a.completion?.tipAmount ?? 0;
        }
      }
      for (const p of periodPackages) {
        const day = Number(p.purchasedAt.split('-')[2]) || 1;
        const idx = Math.min(4, Math.floor((day - 1) / 7));
        weekTotals[idx].services += p.pricePaid;
      }
      for (const e of periodExpenses) {
        const day = Number(e.date.split('-')[2]) || 1;
        const idx = Math.min(4, Math.floor((day - 1) / 7));
        weekTotals[idx].expenses += e.amount;
      }
      for (const w of weekTotals) {
        w.total = w.services + w.deposits + w.tips;
        buckets.push(w);
      }
    } else if (period === 'custom') {
      if (customDayCount <= 1) {
        buildSingleDayShiftBuckets(dateRange.start);
      } else if (customDayCount <= 14) {
        for (let i = 0; i < customDayCount; i++) {
          const dKey = addDays(dateRange.start, i);
          buckets.push({
            label: formatDateShortBR(dKey),
            ...sumRange(dKey, dKey),
          });
        }
      } else if (customDayCount <= 62) {
        let cursor = dateRange.start;
        while (cursor <= dateRange.end && buckets.length < 10) {
          const nextEnd = addDays(cursor, 6);
          const chunkEnd = nextEnd <= dateRange.end ? nextEnd : dateRange.end;
          buckets.push({
            label: formatDateShortBR(cursor),
            ...sumRange(cursor, chunkEnd),
          });
          cursor = addDays(chunkEnd, 1);
        }
      } else {
        const [sy, sm] = dateRange.start.split('-').map(Number);
        const [ey, em] = dateRange.end.split('-').map(Number);
        const months: {y: number; m: number}[] = [];
        let curY = sy;
        let curM = sm;
        while (curY < ey || (curY === ey && curM <= em)) {
          months.push({y: curY, m: curM});
          curM += 1;
          if (curM > 12) {
            curM = 1;
            curY += 1;
          }
          if (months.length > 36) break;
        }
        const trimmed = months.slice(-12);
        const multiYear = trimmed.length > 1 && trimmed[0].y !== trimmed[trimmed.length - 1].y;
        for (const item of trimmed) {
          const ym = `${item.y}-${String(item.m).padStart(2, '0')}`;
          const mStart = `${ym}-01`;
          const mEnd = `${ym}-31`;
          const effStart = mStart < dateRange.start ? dateRange.start : mStart;
          const effEnd = mEnd > dateRange.end ? dateRange.end : mEnd;
          buckets.push({
            label: multiYear
              ? `${monthNames[item.m - 1]}/${String(item.y).slice(-2)}`
              : monthNames[item.m - 1],
            ...sumRange(effStart, effEnd),
          });
        }
      }
    } else {
      const now = new Date();
      for (let offset = 5; offset >= 0; offset--) {
        const dt = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({
          label: monthNames[dt.getMonth()],
          ...sumRange(`${ym}-01`, `${ym}-31`),
        });
      }
    }

    const maxVal = Math.max(100, ...buckets.map((b) => Math.max(b.total, b.expenses)));
    return {buckets, maxVal};
  }, [period, periodAppointments, periodExpenses, clients, dateRange, customDayCount, today]);

  const clientRanking = useMemo(() => {
    const rows = clients.map((client) => {
      const relevant = periodAppointments.filter(
        (a) => a.clientId === client.id && a.status !== 'cancelled'
      );
      const completed = relevant.filter((a) => a.status === 'completed');
      const totalGenerated =
        relevant.reduce((sum, a) => {
          const dep = a.depositPaid ? a.depositAmount : 0;
          if (a.status === 'completed') {
            const rem = a.completion?.remainingPaid ?? getRemainingAmount(a);
            const tip = a.completion?.tipAmount ?? 0;
            return sum + dep + rem + tip;
          }
          return sum + dep;
        }, 0) +
        client.packages
          .filter((p) => p.purchasedAt >= dateRange.start && p.purchasedAt <= dateRange.end)
          .reduce((s, p) => s + p.pricePaid, 0);
      const ratings = completed
        .map((a) => a.completion?.rating)
        .filter((r): r is number => typeof r === 'number');
      const avgRating =
        ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
      return {
        client,
        visits: completed.length,
        totalGenerated,
        avgRating,
      };
    });

    return rows
      .filter((r) => r.visits > 0 || r.totalGenerated > 0)
      .sort((a, b) =>
        rankingSort === 'revenue'
          ? b.totalGenerated - a.totalGenerated || b.visits - a.visits
          : b.visits - a.visits || b.totalGenerated - a.totalGenerated
      );
  }, [clients, periodAppointments, dateRange, rankingSort]);

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(expAmount.replace(',', '.'));
    if (!expDesc.trim() || !Number.isFinite(amount) || amount <= 0) return;

    onAddExpense({
      id: generateId('exp'),
      description: expDesc.trim(),
      category: expCategory,
      amount,
      date: expDate || today,
      paymentMethod: expMethod,
      notes: expNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    setExpDesc('');
    setExpAmount('');
    setExpNotes('');
    setExpenseModalOpen(false);
  };

  const handleExportPeriodExcel = () => {
    exportStudioToExcel({
      appointments: periodAppointments,
      clients,
      expenses: periodExpenses,
      settings,
      periodLabel: dateRange.label,
      fileSuffix: dateRange.suffix,
    });
    onNotify('Planilha Excel (.xlsx) do período exportada.');
  };

  const handleExportAllExcel = () => {
    exportStudioToExcel({
      appointments,
      clients,
      expenses,
      settings,
      periodLabel: 'Histórico Completo',
      fileSuffix: 'completo',
    });
    onNotify('Planilha Excel (.xlsx) completa exportada.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)] leading-tight">
            Financeiro e Resultados
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5 capitalize">
            {dateRange.label}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openExpenseModal}
            className="min-h-[42px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Lançar Despesa</span>
          </button>

          <button
            type="button"
            onClick={handleExportPeriodExcel}
            className="min-h-[42px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[#1F7A4D] dark:text-[#62C393] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Exportar Excel (.xlsx)</span>
          </button>

          {period !== 'all' && (
            <button
              type="button"
              onClick={handleExportAllExcel}
              className="min-h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Tudo (.xlsx)</span>
            </button>
          )}
        </div>
      </div>

      {/* Period Switcher — Always 100% visible (3x2 on mobile, 6-col on sm+) */}
      <div className="space-y-3">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] max-w-xl">
          {(
            [
              {id: 'daily', label: 'Diário'},
              {id: 'weekly', label: 'Semanal'},
              {id: 'monthly', label: 'Mensal'},
              {id: 'annual', label: 'Anual'},
              {id: 'custom', label: 'Período'},
              {id: 'all', label: 'Geral'},
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                period === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Daily Date Controls */}
        {period === 'daily' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 flex flex-wrap items-center justify-between gap-2.5 max-w-xl">
            <div className="flex items-center gap-1.5 flex-1 min-w-[210px]">
              <button
                type="button"
                aria-label="Dia anterior"
                onClick={() => setSelectedDay(addDays(selectedDay, -1))}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                aria-label="Selecionar dia no financeiro"
                value={selectedDay}
                onChange={(e) => {
                  if (e.target.value) setSelectedDay(e.target.value);
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm font-medium tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                aria-label="Próximo dia"
                onClick={() => setSelectedDay(addDays(selectedDay, 1))}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDay(addDays(today, -1))}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  selectedDay === addDays(today, -1)
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Ontem
              </button>
              <button
                type="button"
                onClick={() => setSelectedDay(today)}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  selectedDay === today
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--accent)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Hoje
              </button>
            </div>
          </div>
        )}

        {/* Custom Date Range Controls */}
        {period === 'custom' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 space-y-3 max-w-xl">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <CalendarRange className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Intervalo personalizado</span>
              </span>
              <span className="text-[var(--text-muted)] tabular-nums">
                {customDayCount} {customDayCount === 1 ? 'dia' : 'dias'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="finance-start-date"
                  className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Data inicial
                </label>
                <input
                  id="finance-start-date"
                  type="date"
                  value={customStart}
                  onChange={(e) => {
                    if (e.target.value) setCustomStart(e.target.value);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="finance-end-date"
                  className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Data final
                </label>
                <input
                  id="finance-end-date"
                  type="date"
                  value={customEnd}
                  onChange={(e) => {
                    if (e.target.value) setCustomEnd(e.target.value);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {(
                [
                  {
                    label: 'Últimos 7 dias',
                    apply: () => {
                      setCustomStart(addDays(today, -6));
                      setCustomEnd(today);
                    },
                  },
                  {
                    label: 'Últimos 15 dias',
                    apply: () => {
                      setCustomStart(addDays(today, -14));
                      setCustomEnd(today);
                    },
                  },
                  {
                    label: 'Últimos 30 dias',
                    apply: () => {
                      setCustomStart(addDays(today, -29));
                      setCustomEnd(today);
                    },
                  },
                  {
                    label: 'Mês passado',
                    apply: () => {
                      const now = new Date();
                      const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                      const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
                      setCustomStart(toDateKey(firstPrev));
                      setCustomEnd(toDateKey(lastPrev));
                    },
                  },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={preset.apply}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Lucro Líquido
          </div>
          <div
            className={`font-numeric text-2xl sm:text-3xl font-bold ${
              metrics.netProfit >= 0 ? 'text-[var(--success)]' : 'text-[var(--danger)]'
            }`}
          >
            {formatCurrency(metrics.netProfit)}
          </div>
          <div className="text-xs text-[var(--text-muted)] tabular-nums">
            Recebido − Despesas no período
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Faturamento Recebido
          </div>
          <div className="font-numeric text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            {formatCurrency(metrics.totalReceived)}
          </div>
          <div className="text-xs text-[var(--text-muted)] tabular-nums">
            Serviços {formatCurrency(metrics.servicesBalanceReceived)} · Sinais{' '}
            {formatCurrency(metrics.depositsReceived)}
            {metrics.packagesReceived > 0 &&
              ` · Pacotes ${formatCurrency(metrics.packagesReceived)}`}
            {metrics.tipsReceived > 0 && ` · Caixinhas ${formatCurrency(metrics.tipsReceived)}`}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Total de Despesas
          </div>
          <div className="font-numeric text-2xl sm:text-3xl font-bold text-[var(--danger)]">
            {formatCurrency(metrics.totalExpenses)}
          </div>
          <div className="text-xs text-[var(--text-muted)] tabular-nums">
            {periodExpenses.length} lançamento{periodExpenses.length === 1 ? '' : 's'} no período
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Previsto / A Receber
          </div>
          <div className="font-numeric text-2xl sm:text-3xl font-bold text-[var(--accent)]">
            {formatCurrency(metrics.forecastToReceive)}
          </div>
          <div className="text-xs text-[var(--text-muted)] tabular-nums">
            {metrics.scheduledCount} agendado{metrics.scheduledCount === 1 ? '' : 's'} ·{' '}
            {metrics.completedCount} concluído{metrics.completedCount === 1 ? '' : 's'}
          </div>
        </div>
      </section>

      {/* Revenue Composition Chart + Payment Methods */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Recebimentos x Despesas
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {period === 'daily' || (period === 'custom' && customDayCount <= 1)
                  ? 'Distribuição por turno e resumo total do dia'
                  : 'Serviços, pacotes, sinais, caixinhas e saídas no período'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[var(--accent)]" />
                Serviços
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[var(--text-primary)] opacity-70" />
                Sinais
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[var(--success)]" />
                Caixinhas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[var(--danger)]" />
                Despesas
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <div className="min-w-[300px] h-52 flex items-end justify-between gap-2 sm:gap-4 pt-6 pb-2">
              {chartData.buckets.map((b, idx) => {
                const srvH = Math.round((b.services / chartData.maxVal) * 136);
                const depH = Math.round((b.deposits / chartData.maxVal) * 136);
                const tipH = Math.round((b.tips / chartData.maxVal) * 136);
                const expH = Math.round((b.expenses / chartData.maxVal) * 136);
                return (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 min-w-[40px]">
                    <span className="font-numeric text-[10px] text-[var(--text-muted)] truncate max-w-full">
                      {b.total > 0 ? `R$${Math.round(b.total)}` : '—'}
                    </span>
                    <div className="flex items-end justify-center gap-1 h-[136px] w-full">
                      <div className="w-6 sm:w-7 h-full flex flex-col justify-end rounded-md bg-[var(--bg-subtle)]/60 overflow-hidden">
                        {tipH > 0 && (
                          <div
                            style={{height: `${Math.max(3, tipH)}px`}}
                            className="w-full bg-[var(--success)]"
                            title={`Caixinhas: ${formatCurrency(b.tips)}`}
                          />
                        )}
                        {depH > 0 && (
                          <div
                            style={{height: `${Math.max(3, depH)}px`}}
                            className="w-full bg-[var(--text-primary)] opacity-70"
                            title={`Sinais: ${formatCurrency(b.deposits)}`}
                          />
                        )}
                        {srvH > 0 && (
                          <div
                            style={{height: `${Math.max(3, srvH)}px`}}
                            className="w-full bg-[var(--accent)]"
                            title={`Serviços: ${formatCurrency(b.services)}`}
                          />
                        )}
                      </div>
                      {expH > 0 && (
                        <div className="w-2.5 sm:w-3 h-full flex flex-col justify-end">
                          <div
                            style={{height: `${Math.max(4, expH)}px`}}
                            className="w-full rounded-t-sm bg-[var(--danger)]"
                            title={`Despesas: ${formatCurrency(b.expenses)}`}
                          />
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      {b.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Payment Methods & Operational Breakdown */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Formas de Pagamento
            </h2>
            {metrics.paymentBreakdown.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Nenhum recebimento registrado neste período.
              </p>
            ) : (
              <div className="space-y-3">
                {metrics.paymentBreakdown.map((item) => (
                  <div key={item.method} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{item.method}</span>
                      <span className="font-numeric text-[var(--text-secondary)]">
                        {formatCurrency(item.amount)} ({Math.round(item.share)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        style={{width: `${Math.max(4, item.share)}%`}}
                        className="h-full rounded-full bg-[var(--accent)]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
              Controle Operacional
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Reagendados</span>
                <span className="font-numeric font-semibold text-[var(--warning)]">
                  {metrics.totalRescheduled}
                </span>
              </div>
              <div className="pl-3 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>Pelo cliente · Pela profissional</span>
                <span>
                  {metrics.rescheduledClient} · {metrics.rescheduledPro}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[var(--text-secondary)]">Cancelados</span>
                <span className="font-numeric font-semibold text-[var(--danger)]">
                  {metrics.totalCancelled}
                </span>
              </div>
              <div className="pl-3 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>Pelo cliente · Pela profissional</span>
                <span>
                  {metrics.cancelledClient} · {metrics.cancelledPro}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Despesas do Estúdio + Ranking de Clientes */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Despesas */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Despesas do Estúdio
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Insumos, espaço, deslocamento e outros custos
              </p>
            </div>
            <button
              type="button"
              onClick={openExpenseModal}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova</span>
            </button>
          </div>

          {periodExpenses.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4">
              Nenhuma despesa lançada neste período.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {periodExpenses.map((exp) => (
                <div key={exp.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {exp.description}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums mt-0.5">
                      {formatDateBR(exp.date)} · {exp.category} · {exp.paymentMethod}
                    </div>
                    {exp.notes && (
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">{exp.notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-numeric text-sm font-semibold text-[var(--danger)]">
                      - {formatCurrency(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(exp.id)}
                      aria-label={`Remover despesa ${exp.description}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Client Ranking */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Ranking de Clientes
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {period === 'daily'
                  ? 'Clientes atendidas e faturamento gerado neste dia'
                  : 'Serviços e faturamento gerado no período'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setRankingSort('revenue')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  rankingSort === 'revenue'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Por valor
              </button>
              <button
                type="button"
                onClick={() => setRankingSort('visits')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  rankingSort === 'visits'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Por visitas
              </button>
            </div>
          </div>

          {clientRanking.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4">
              Ainda não há atendimentos concluídos ou sinais recebidos neste período.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {clientRanking.map((row, index) => (
                <button
                  key={row.client.id}
                  type="button"
                  onClick={() => onOpenClient(row.client)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-subtle)]/50 px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-numeric text-xs font-semibold text-[var(--text-muted)] w-5 text-center shrink-0">
                      {index + 1}
                    </span>
                    <Avatar src={row.client.photoUrl} name={row.client.name} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {row.client.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] flex items-center gap-2 tabular-nums">
                        <span>
                          {row.visits} atendimento{row.visits === 1 ? '' : 's'}
                        </span>
                        {row.avgRating !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 text-amber-500">
                              <Star className="w-3 h-3 fill-amber-400" />
                              {row.avgRating.toFixed(1)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="font-numeric text-sm font-bold text-[var(--text-primary)] shrink-0">
                    {formatCurrency(row.totalGenerated)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Modal: Nova Despesa */}
      <ModalSheet
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Nova Despesa"
        subtitle="Registre custos do estúdio para calcular o lucro líquido"
        maxWidthClass="md:max-w-md"
        footer={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="expense-form"
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold cursor-pointer"
            >
              Salvar Despesa
            </button>
          </div>
        }
      >
        <form id="expense-form" onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label
              htmlFor="exp-desc"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Descrição *
            </label>
            <input
              id="exp-desc"
              type="text"
              required
              placeholder="Ex: Henna castanho escuro, algodão, aluguel..."
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="exp-amount"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Valor (R$) *
              </label>
              <input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0,00"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="exp-date"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Data
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="exp-cat"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Categoria
              </label>
              <select
                id="exp-cat"
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {settings.expenseCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="exp-method"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Forma de pagamento
              </label>
              <select
                id="exp-method"
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="exp-notes"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Observação (opcional)
            </label>
            <input
              id="exp-notes"
              type="text"
              placeholder="Fornecedor ou detalhe..."
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </form>
      </ModalSheet>
    </div>
  );
};
