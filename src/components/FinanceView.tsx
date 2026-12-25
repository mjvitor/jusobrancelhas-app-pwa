import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  BarChart3,
  Calculator,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import type {Appointment, AppointmentStatus, Client, Expense, StudioSettings} from '../types';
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
import {EarningsCalculator} from './EarningsCalculator';

type FinancePeriod = 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom' | 'all';
type FinanceSubTab = 'summary' | 'history' | 'calculator';
type HistoryStatusFilter = 'all' | AppointmentStatus;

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
  const [subTab, setSubTab] = useState<FinanceSubTab>('summary');
  const [period, setPeriod] = useState<FinancePeriod>('monthly');
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [customStart, setCustomStart] = useState<string>(() => addDays(today, -14));
  const [customEnd, setCustomEnd] = useState<string>(today);
  const [rankingSort, setRankingSort] = useState<'revenue' | 'visits'>('revenue');

  // History sub-tab filters
  const [historyStatus, setHistoryStatus] = useState<HistoryStatusFilter>('all');
  const [historySearch, setHistorySearch] = useState('');

  // Dropdown menus
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [excelMenuOpen, setExcelMenuOpen] = useState(false);
  const periodMenuRef = useRef<HTMLDivElement | null>(null);
  const excelMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!periodMenuOpen && !excelMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (periodMenuRef.current && !periodMenuRef.current.contains(e.target as Node)) {
        setPeriodMenuOpen(false);
      }
      if (excelMenuRef.current && !excelMenuRef.current.contains(e.target as Node)) {
        setExcelMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPeriodMenuOpen(false);
        setExcelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [periodMenuOpen, excelMenuOpen]);

  const isSecondaryPeriod = period === 'custom' || period === 'annual' || period === 'all';
  const secondaryPeriodLabel =
    period === 'custom'
      ? 'Período'
      : period === 'annual'
        ? 'Anual'
        : period === 'all'
          ? 'Geral'
          : 'Mais';

  const clientMap = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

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

  const historyCounts = useMemo(() => {
    let completed = 0;
    let scheduled = 0;
    let cancelled = 0;
    for (const a of periodAppointments) {
      if (a.status === 'completed') completed += 1;
      else if (a.status === 'scheduled') scheduled += 1;
      else if (a.status === 'cancelled') cancelled += 1;
    }
    return {all: periodAppointments.length, completed, scheduled, cancelled};
  }, [periodAppointments]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return periodAppointments
      .filter((apt) => {
        if (historyStatus !== 'all' && apt.status !== historyStatus) return false;
        if (!q) return true;
        const clientName = (clientMap.get(apt.clientId)?.name || '').toLowerCase();
        const servicesText = apt.serviceNames.join(' ').toLowerCase();
        return clientName.includes(q) || servicesText.includes(q);
      })
      .sort((a, b) => {
        const d = b.date.localeCompare(a.date);
        return d !== 0 ? d : b.time.localeCompare(a.time);
      });
  }, [periodAppointments, historyStatus, historySearch, clientMap]);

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
    <div className="space-y-5">
      {/* Header & Clean 1-Row Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3.5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)] leading-tight">
            Financeiro e Resultados
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5 capitalize">
            {subTab === 'calculator' ? 'Planeje sua meta de ganhos' : dateRange.label}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openExpenseModal}
            className="flex-1 sm:flex-none min-h-[42px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Lançar Despesa</span>
          </button>

          {/* Consolidated Excel Export Dropdown */}
          <div ref={excelMenuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={excelMenuOpen}
              onClick={() => setExcelMenuOpen((prev) => !prev)}
              className="min-h-[42px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[#1F7A4D] dark:text-[#62C393] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Excel</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  excelMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {excelMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-60 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl py-1.5 z-30 animate-sheet"
              >
                <div className="px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  Exportar planilha (.xlsx)
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExcelMenuOpen(false);
                    handleExportPeriodExcel();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  <div>Período selecionado</div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate capitalize">
                    {dateRange.label}
                  </div>
                </button>
                {period !== 'all' && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExcelMenuOpen(false);
                      handleExportAllExcel();
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    <div>Histórico completo</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Todos os atendimentos e despesas
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs: Resumo | Histórico | Calculadora */}
      <div className="border-b border-[var(--border-hairline)]">
        <div className="grid grid-cols-3 sm:inline-grid sm:grid-cols-3 gap-1">
          {(
            [
              {id: 'summary', label: 'Resumo', icon: <BarChart3 className="w-4 h-4 shrink-0" />},
              {
                id: 'history',
                label: 'Histórico',
                icon: <ClipboardList className="w-4 h-4 shrink-0" />,
                badge: historyCounts.all,
              },
              {
                id: 'calculator',
                label: 'Calculadora',
                icon: <Calculator className="w-4 h-4 shrink-0" />,
              },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`relative min-h-[44px] px-3 sm:px-5 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
                {'badge' in tab && tab.badge > 0 && (
                  <span className="font-numeric text-[11px] text-[var(--text-muted)]">
                    ({tab.badge})
                  </span>
                )}
                {active && (
                  <span className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-[var(--accent)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Modern 1-Row Period Bar (for Resumo & Histórico) */}
      {subTab !== 'calculator' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 max-w-xl">
            <div className="flex-1 grid grid-cols-3 items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
              {(
                [
                  {id: 'daily', label: 'Diário'},
                  {id: 'weekly', label: 'Semanal'},
                  {id: 'monthly', label: 'Mensal'},
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPeriod(item.id);
                    setPeriodMenuOpen(false);
                  }}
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

            {/* Secondary Periods Dropdown (Período / Anual / Geral) */}
            <div ref={periodMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={periodMenuOpen}
                onClick={() => setPeriodMenuOpen((prev) => !prev)}
                className={`min-h-[48px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isSecondaryPeriod
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <SlidersHorizontal
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSecondaryPeriod ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>{secondaryPeriodLabel}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    periodMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {periodMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl py-1.5 z-30 animate-sheet"
                >
                  <div className="px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                    Outros períodos
                  </div>
                  {(
                    [
                      {id: 'custom', label: 'Por Período', hint: 'Escolher datas'},
                      {id: 'annual', label: 'Anual', hint: `Ano de ${new Date().getFullYear()}`},
                      {id: 'all', label: 'Geral', hint: 'Todo o histórico'},
                    ] as const
                  ).map((item) => {
                    const active = period === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPeriod(item.id);
                          setPeriodMenuOpen(false);
                        }}
                        className={`w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-soft)]/70 text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-4 flex items-center justify-center shrink-0">
                            {active && <Check className="w-3.5 h-3.5 text-[var(--accent)]" />}
                          </span>
                          <span>{item.label}</span>
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">{item.hint}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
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
      )}

      {/* SUB-ABA 1: RESUMO */}
      {subTab === 'summary' && (
        <>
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
        </>
      )}

      {/* SUB-ABA 2: HISTÓRICO DE SERVIÇOS POR PERÍODO */}
      {subTab === 'history' && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Histórico de Serviços
              </h2>
              <p className="text-xs text-[var(--text-muted)] capitalize">
                {dateRange.label} · {filteredHistory.length}{' '}
                {filteredHistory.length === 1 ? 'registro' : 'registros'}
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar cliente ou serviço..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {/* Status Filter Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] max-w-xl">
            {(
              [
                {id: 'all', label: `Todos (${historyCounts.all})`},
                {id: 'completed', label: `Concluídos (${historyCounts.completed})`},
                {id: 'scheduled', label: `Agendados (${historyCounts.scheduled})`},
                {id: 'cancelled', label: `Cancelados (${historyCounts.cancelled})`},
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setHistoryStatus(st.id)}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  historyStatus === st.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {filteredHistory.length === 0 ? (
            <div className="py-8 text-center space-y-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Nenhum atendimento encontrado neste período.
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Altere o período acima ou o filtro de status para ver outros registros.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {filteredHistory.map((apt) => {
                const client = clientMap.get(apt.clientId);
                const isCompleted = apt.status === 'completed';
                const isCancelled = apt.status === 'cancelled';
                const statusLabel = isCompleted
                  ? 'Concluído'
                  : isCancelled
                    ? 'Cancelado'
                    : 'Agendado';
                const statusClass = isCompleted
                  ? 'text-[var(--success)]'
                  : isCancelled
                    ? 'text-[var(--danger)]'
                    : 'text-[var(--accent)]';

                const paidValue = isCompleted
                  ? (apt.depositPaid ? apt.depositAmount : 0) +
                    (apt.completion?.remainingPaid ?? getRemainingAmount(apt)) +
                    (apt.completion?.tipAmount ?? 0)
                  : apt.totalPrice;

                return (
                  <div
                    key={apt.id}
                    className={`py-3.5 flex items-start sm:items-center justify-between gap-3 ${
                      isCancelled ? 'opacity-70' : ''
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!client}
                      onClick={() => client && onOpenClient(client)}
                      className="flex items-start sm:items-center gap-3 min-w-0 flex-1 text-left group cursor-pointer disabled:cursor-default"
                    >
                      <Avatar src={client?.photoUrl} name={client?.name || 'Cliente'} size="sm" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                          {client?.name || 'Cliente removida'}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate">
                          {apt.serviceNames.join(' + ')}
                          {apt.packageName && ` · ${apt.packageName}`}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                          <span className="text-[var(--text-muted)]">
                            {formatDateBR(apt.date)} · {apt.time}
                          </span>
                          <span aria-hidden="true" className="text-[var(--text-muted)]">
                            ·
                          </span>
                          <span className={`font-semibold ${statusClass}`}>{statusLabel}</span>
                        </div>
                      </div>
                    </button>

                    <div className="text-right shrink-0 space-y-0.5">
                      <div
                        className={`font-numeric text-sm font-bold ${
                          isCancelled
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {apt.packageName && paidValue === 0
                          ? 'Pacote'
                          : formatCurrency(paidValue)}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {isCompleted
                          ? apt.completion?.paymentMethod || 'Pago'
                          : isCancelled
                            ? apt.cancellation?.requestedBy === 'client'
                              ? 'Pelo cliente'
                              : 'Pela profissional'
                            : apt.depositPaid
                              ? `Sinal ${formatCurrency(apt.depositAmount)}`
                              : 'A receber'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SUB-ABA 3: CALCULADORA DE GANHOS */}
      {subTab === 'calculator' && <EarningsCalculator services={settings.services} />}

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
