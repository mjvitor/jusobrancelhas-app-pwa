import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  CalendarCheck2,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudUpload,
  Copy,
  Edit3,
  ExternalLink,
  Home,
  Loader2,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  ReceiptText,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Store,
  XCircle,
} from 'lucide-react';
import type {Appointment, Client, GoogleCalendarUser, StudioSettings} from '../types';
import type {CloudSyncStatus} from '../lib/cloudSync';
import {
  addDays,
  buildGoogleCalendarUrl,
  formatCurrency,
  formatDateBR,
  formatWeekdayFull,
  formatWeekdayShort,
  getDayAvailability,
  getRemainingAmount,
  hasAnyWorkingShifts,
  sanitizeSafeHttpUrl,
  toDateKey,
} from '../lib/utils';
import {Avatar} from './Avatar';
import {GoogleSignInButton} from './GoogleSignInButton';
import {ModalSheet} from './ModalSheet';

type AgendaFilter = 'day' | 'upcoming' | 'completed' | 'cancelled' | 'all';

interface AgendaViewProps {
  appointments: Appointment[];
  clients: Client[];
  settings: StudioSettings;
  googleUser: GoogleCalendarUser | null;
  hasCalendarToken: boolean;
  cloudStatus: CloudSyncStatus;
  isGoogleAuthLoading: boolean;
  syncingAppointmentIds: string[];
  isBulkSyncing: boolean;
  onConnectGoogle: () => Promise<boolean>;
  onSwitchGoogleAccount: () => Promise<boolean>;
  onDisconnectGoogle: () => Promise<void>;
  onSyncSingleAppointment: (apt: Appointment) => Promise<void>;
  onBulkSyncAppointments: (apts: Appointment[]) => Promise<void>;
  onNewAppointment: (
    preselectedDate?: string,
    preselectedTime?: string,
    preselectedFlexible?: boolean
  ) => void;
  onEditAppointment: (apt: Appointment) => void;
  onCheckoutAppointment: (apt: Appointment) => void;
  onRescheduleAppointment: (apt: Appointment) => void;
  onCancelAppointment: (apt: Appointment) => void;
  onWhatsAppAppointment: (apt: Appointment, client: Client) => void;
  onOpenReceipt: (apt: Appointment, client: Client) => void;
  onOpenClient: (client: Client) => void;
  onNotify: (msg: string) => void;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  appointments,
  clients,
  settings,
  googleUser,
  hasCalendarToken,
  cloudStatus,
  isGoogleAuthLoading,
  syncingAppointmentIds,
  isBulkSyncing,
  onConnectGoogle,
  onSwitchGoogleAccount,
  onDisconnectGoogle,
  onSyncSingleAppointment,
  onBulkSyncAppointments,
  onNewAppointment,
  onEditAppointment,
  onCheckoutAppointment,
  onRescheduleAppointment,
  onCancelAppointment,
  onWhatsAppAppointment,
  onOpenReceipt,
  onOpenClient,
  onNotify,
}) => {
  const today = toDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [filter, setFilter] = useState<AgendaFilter>('day');
  const [bannerError, setBannerError] = useState(false);
  const [confirmBulkSyncOpen, setConfirmBulkSyncOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showFreeSlots, setShowFreeSlots] = useState(false);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  const filterCounts = useMemo(() => {
    let completed = 0;
    let cancelled = 0;
    for (const apt of appointments) {
      if (apt.status === 'completed') completed += 1;
      else if (apt.status === 'cancelled') cancelled += 1;
    }
    return {completed, cancelled, all: appointments.length};
  }, [appointments]);

  const isSecondaryFilter = filter === 'completed' || filter === 'cancelled' || filter === 'all';
  const secondaryFilterLabel =
    filter === 'completed'
      ? 'Concluídos'
      : filter === 'cancelled'
        ? 'Cancelados'
        : filter === 'all'
          ? 'Todos'
          : 'Filtros';

  const isCalendarReady = Boolean(googleUser && hasCalendarToken);

  const pendingSyncAppointments = useMemo(() => {
    return appointments
      .filter((a) => a.status === 'scheduled' && a.date >= today && !a.googleCalendarEventId)
      .sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        return d !== 0 ? d : a.time.localeCompare(b.time);
      });
  }, [appointments, today]);

  const clientMap = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

  const dateStrip = useMemo(() => {
    const items: string[] = [];
    for (let i = -3; i <= 10; i++) {
      items.push(addDays(today, i));
    }
    return items;
  }, [today]);

  const countByDate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const apt of appointments) {
      if (apt.status !== 'cancelled') {
        counts.set(apt.date, (counts.get(apt.date) || 0) + 1);
      }
    }
    return counts;
  }, [appointments]);

  const todaySummary = useMemo(() => {
    const todayApts = appointments.filter((a) => a.date === today && a.status !== 'cancelled');
    const scheduled = todayApts.filter((a) => a.status === 'scheduled').length;
    const completed = todayApts.filter((a) => a.status === 'completed').length;
    const toReceive = todayApts
      .filter((a) => a.status === 'scheduled')
      .reduce((sum, a) => sum + getRemainingAmount(a), 0);
    return {total: todayApts.length, scheduled, completed, toReceive};
  }, [appointments, today]);

  const visibleAppointments = useMemo(() => {
    let list = [...appointments];
    if (filter === 'day') {
      list = list.filter((a) => a.date === selectedDate);
    } else if (filter === 'upcoming') {
      list = list.filter((a) => a.status === 'scheduled' && a.date >= today);
    } else if (filter === 'completed') {
      list = list.filter((a) => a.status === 'completed');
    } else if (filter === 'cancelled') {
      list = list.filter((a) => a.status === 'cancelled');
    }

    list.sort((a, b) => {
      if (filter === 'completed' || filter === 'cancelled' || filter === 'all') {
        const dateCmp = b.date.localeCompare(a.date);
        return dateCmp !== 0 ? dateCmp : b.time.localeCompare(a.time);
      }
      const dateCmp = a.date.localeCompare(b.date);
      return dateCmp !== 0 ? dateCmp : a.time.localeCompare(b.time);
    });
    return list;
  }, [appointments, filter, selectedDate, today]);

  const scrollDateStrip = (dir: -1 | 1) => {
    if (!stripRef.current) return;
    stripRef.current.scrollBy({left: dir * 210, behavior: 'smooth'});
  };

  const hasScheduleGrid = useMemo(
    () => settings.scheduleEnabled !== false && hasAnyWorkingShifts(settings),
    [settings]
  );

  const selectedDayAvailability = useMemo(() => {
    if (!hasScheduleGrid) return null;
    const minDuration = Math.max(
      15,
      settings.services.reduce(
        (min, s) => Math.min(min, s.durationMinutes || 30),
        settings.services[0]?.durationMinutes || 30
      )
    );
    return getDayAvailability({
      date: selectedDate,
      durationMinutes: minDuration,
      appointments,
      settings,
    });
  }, [hasScheduleGrid, selectedDate, appointments, settings]);

  const freeIntervalsForSelectedDay = useMemo(
    () =>
      selectedDayAvailability && selectedDayAvailability.isWorkingDay
        ? selectedDayAvailability.freeIntervals
        : [],
    [selectedDayAvailability]
  );

  const handleCopyFreeSlots = async () => {
    if (freeIntervalsForSelectedDay.length === 0) return;
    const dayLabel = `${formatWeekdayFull(selectedDate)} (${formatDateBR(selectedDate)})`;
    const rangesText = freeIntervalsForSelectedDay
      .map((g) => `das ${g.start} às ${g.end}`)
      .join(', ');
    const text = `Horários livres para ${dayLabel}: ${rangesText}. Qual fica melhor para você?`;
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Intervalos livres copiados para colar no WhatsApp!');
    } catch {
      onNotify(`Livres: ${rangesText}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Identity Banner */}
      <section className="relative rounded-3xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="relative h-44 sm:h-52 w-full bg-[var(--bg-subtle)]">
          {settings.bannerPhotoUrl && !bannerError ? (
            <img
              src={settings.bannerPhotoUrl}
              alt={settings.studioName}
              referrerPolicy="no-referrer"
              onError={() => setBannerError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[var(--accent-soft)] via-[var(--bg-subtle)] to-[var(--bg-canvas)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />

          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Avatar
                src={settings.profilePhotoUrl}
                name={settings.professionalName || settings.studioName}
                size="lg"
                className="ring-2 ring-white/80"
              />
              <div className="min-w-0 text-white">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold leading-tight tracking-tight truncate">
                  {settings.studioName}
                </h1>
                <p className="text-xs sm:text-sm text-white/85 truncate mt-0.5">
                  {settings.professionalName.trim()
                    ? `Olá, ${settings.professionalName.trim()}`
                    : 'Olá'}{' '}
                  · {todaySummary.scheduled} agendado
                  {todaySummary.scheduled === 1 ? '' : 's'} hoje
                  {todaySummary.toReceive > 0 && (
                    <span className="tabular-nums">
                      {' '}
                      · {formatCurrency(todaySummary.toReceive)} a receber
                    </span>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNewAppointment(selectedDate)}
              className="min-h-[44px] px-4 rounded-xl bg-white text-[#18181B] hover:bg-white/90 text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Novo Agendamento</span>
            </button>
          </div>
        </div>
      </section>

      {/* Unified Cloud Sync + Google Agenda Bar */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {googleUser
                ? `Conta Google sincronizada · ${googleUser.email}`
                : 'Sincronizar Aparelhos e Google Agenda'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              {googleUser
                ? pendingSyncAppointments.length > 0
                  ? `${cloudStatus === 'connecting' || cloudStatus === 'syncing' ? 'Sincronizando aparelhos...' : 'Dados sincronizados na nuvem'} · ${pendingSyncAppointments.length} pendente${pendingSyncAppointments.length === 1 ? '' : 's'} na Google Agenda.`
                  : cloudStatus === 'connecting' || cloudStatus === 'syncing'
                    ? 'Sincronizando dados entre seus aparelhos...'
                    : 'Dados sincronizados em tempo real entre aparelhos e vinculados à sua Google Agenda.'
                : 'Entre com sua conta Google para usar em dois ou mais aparelhos com todos os dados sincronizados e enviar horários para a Google Agenda.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!googleUser ? (
            <GoogleSignInButton
              compact
              loading={isGoogleAuthLoading}
              label="Entrar com Google"
              onClick={() => {
                void onConnectGoogle();
              }}
            />
          ) : (
            <>
              {pendingSyncAppointments.length > 0 && (
                <button
                  type="button"
                  disabled={isBulkSyncing || isGoogleAuthLoading}
                  onClick={() => setConfirmBulkSyncOpen(true)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {isBulkSyncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    Reenviar {pendingSyncAppointments.length} pendente
                    {pendingSyncAppointments.length === 1 ? '' : 's'}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={isGoogleAuthLoading}
                onClick={() => {
                  void onSwitchGoogleAccount();
                }}
                className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                Trocar conta
              </button>
              <button
                type="button"
                onClick={() => {
                  void onDisconnectGoogle();
                }}
                title="Desconectar conta Google"
                className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] hover:border-[var(--danger)]/35 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Filter Bar (2 Primary Tabs + Modern Dropdown Menu) & Date Scroller */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:flex-none grid grid-cols-2 items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
              {(
                [
                  {id: 'day', label: 'Por Dia'},
                  {id: 'upcoming', label: 'Próximos'},
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilter(tab.id);
                      setMoreMenuOpen(false);
                    }}
                    className={`min-h-[40px] px-4 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Secondary Filters Dropdown */}
            <div ref={moreMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                className={`min-h-[48px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isSecondaryFilter
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <SlidersHorizontal
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSecondaryFilter ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>{secondaryFilterLabel}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    moreMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl py-1.5 z-30 animate-sheet"
                >
                  <div className="px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                    Histórico e visualização
                  </div>
                  {(
                    [
                      {id: 'completed', label: 'Concluídos', count: filterCounts.completed},
                      {id: 'cancelled', label: 'Cancelados', count: filterCounts.cancelled},
                      {id: 'all', label: 'Todos os registros', count: filterCounts.all},
                    ] as const
                  ).map((item) => {
                    const active = filter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setFilter(item.id);
                          setMoreMenuOpen(false);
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
                        <span className="font-numeric text-[11px] text-[var(--text-muted)]">
                          {item.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {filter === 'day' && (
            <div className="flex items-center gap-2">
              {selectedDate !== today && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(today)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--accent)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Hoje
                </button>
              )}
              <input
                type="date"
                aria-label="Selecionar data na agenda"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="flex-1 sm:flex-none min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}
        </div>

        {/* Horizontal 14-day scroller with clear navigation arrows */}
        {filter === 'day' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollDateStrip(-1)}
              aria-label="Dias anteriores"
              className="min-h-[44px] min-w-[36px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              ref={stripRef}
              className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
            >
              {dateStrip.map((dKey) => {
                const active = dKey === selectedDate;
                const isToday = dKey === today;
                const count = countByDate.get(dKey) || 0;
                const dayNum = dKey.split('-')[2];
                return (
                  <button
                    key={dKey}
                    type="button"
                    onClick={() => setSelectedDate(dKey)}
                    className={`min-w-[58px] min-h-[68px] px-2.5 py-2 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-colors shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        active ? 'opacity-85' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {formatWeekdayShort(dKey)}
                    </span>
                    <span className="font-numeric text-base font-semibold leading-none mt-0.5">
                      {dayNum}
                    </span>
                    <span
                      className={`text-[10px] mt-0.5 tabular-nums ${
                        active
                          ? 'opacity-90'
                          : isToday
                            ? 'text-[var(--accent)] font-semibold'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {count > 0 ? `${count} atend.` : isToday ? 'Hoje' : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => scrollDateStrip(1)}
              aria-label="Próximos dias"
              className="min-h-[44px] min-w-[36px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Free Windows Quick Bar (Por Dia) */}
        {filter === 'day' && selectedDayAvailability && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowFreeSlots((prev) => !prev)}
                className="flex items-center gap-2 text-left min-h-[36px] cursor-pointer min-w-0"
              >
                <Clock className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums truncate">
                  {!selectedDayAvailability.isWorkingDay
                    ? 'Dia fora do expediente (somente encaixes)'
                    : freeIntervalsForSelectedDay.length > 0
                      ? `Livre: ${freeIntervalsForSelectedDay.map((g) => `${g.start}–${g.end}`).join(' · ')}`
                      : 'Expediente totalmente preenchido'}
                </span>
                {selectedDayAvailability.isWorkingDay && freeIntervalsForSelectedDay.length > 0 && (
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 transition-transform ${
                      showFreeSlots ? 'rotate-180' : ''
                    }`}
                  />
                )}
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {selectedDayAvailability.isWorkingDay && freeIntervalsForSelectedDay.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyFreeSlots();
                    }}
                    className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span>Copiar livres</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNewAppointment(selectedDate, undefined, true)}
                  className="min-h-[36px] px-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Horário flexível</span>
                </button>
              </div>
            </div>

            {showFreeSlots &&
              selectedDayAvailability.isWorkingDay &&
              selectedDayAvailability.suggestedSlots.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Toque em um horário disponível para abrir o agendamento nele (ajustado pela
                    duração do serviço):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDayAvailability.suggestedSlots.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => onNewAppointment(selectedDate, slot.time)}
                        className={`min-h-[38px] px-3 rounded-xl border text-xs font-numeric font-semibold transition-colors cursor-pointer ${
                          slot.isBestFit
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70 text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent)]/60'
                        }`}
                      >
                        {slot.time}
                        {slot.isBestFit ? ' ★' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}
      </section>

      {/* Appointments List */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] capitalize">
            {filter === 'day'
              ? `${formatWeekdayFull(selectedDate)} · ${formatDateBR(selectedDate)}`
              : filter === 'upcoming'
                ? 'Próximos Agendamentos'
                : filter === 'completed'
                  ? 'Atendimentos Concluídos'
                  : filter === 'cancelled'
                    ? 'Agendamentos Cancelados'
                    : 'Todos os Agendamentos'}
          </h2>
          <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
            {visibleAppointments.length}{' '}
            {visibleAppointments.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {visibleAppointments.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Nenhum agendamento encontrado neste filtro.
            </p>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
              Toque abaixo para registrar um horário manualmente quando a cliente confirmar pelo
              WhatsApp.
            </p>
            <button
              type="button"
              onClick={() => onNewAppointment(selectedDate)}
              className="mt-2 min-h-[44px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Agendar Horário</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleAppointments.map((apt) => {
              const client = clientMap.get(apt.clientId);
              const remaining = getRemainingAmount(apt);
              const calUrl = buildGoogleCalendarUrl(apt, client, settings);
              const isScheduled = apt.status === 'scheduled';
              const isCompleted = apt.status === 'completed';
              const isCancelled = apt.status === 'cancelled';

              const hasPendingAnamnesis =
                client &&
                settings.anamnesisQuestions.some(
                  (q) => !client.anamnesis[q.id] || !client.anamnesis[q.id].value
                );

              return (
                <article
                  key={apt.id}
                  className={`rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
                    isCancelled ? 'opacity-75' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => client && onOpenClient(client)}
                        className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
                      >
                        <Avatar
                          src={client?.photoUrl}
                          name={client?.name || 'Cliente'}
                          size="md"
                        />
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                            {client?.name || 'Cliente removida'}
                          </h3>
                          <p className="text-xs text-[var(--text-secondary)] truncate">
                            {apt.serviceNames.join(' + ')}
                          </p>
                        </div>
                      </button>

                      <div className="text-right shrink-0">
                        <div className="font-numeric text-base font-bold text-[var(--text-primary)]">
                          {apt.time}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {filter !== 'day' ? `${formatDateBR(apt.date)} · ` : ''}
                          {apt.durationMinutes} min
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
                      <span
                        className={`font-semibold ${
                          isCompleted
                            ? 'text-[var(--success)]'
                            : isCancelled
                              ? 'text-[var(--danger)]'
                              : 'text-[var(--accent)]'
                        }`}
                      >
                        {isCompleted
                          ? 'Concluído'
                          : isCancelled
                            ? `Cancelado (${apt.cancellation?.requestedBy === 'client' ? 'pelo cliente' : 'pela profissional'})`
                            : 'Agendado'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 min-w-0">
                        {apt.locationType === 'home' ? (
                          <Home className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
                        ) : (
                          <Store className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
                        )}
                        <span className="truncate max-w-[210px]">
                          {apt.locationType === 'home' ? 'Domicílio' : 'Estúdio'}
                        </span>
                      </span>
                      {apt.packageName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--accent)] font-medium">Pacote</span>
                        </>
                      )}
                      {apt.rescheduleHistory.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--warning)] font-medium">
                            Reagendado ({apt.rescheduleHistory.length}x)
                          </span>
                        </>
                      )}
                      {isScheduled && hasPendingAnamnesis && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--warning)]">Ficha pendente</span>
                        </>
                      )}
                      {isScheduled && apt.googleCalendarEventId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--success)] font-medium">Google Agenda</span>
                        </>
                      )}
                    </div>

                    {apt.locationType === 'home' && apt.locationAddress && (
                      <p className="text-xs text-[var(--text-muted)] flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>{apt.locationAddress}</span>
                      </p>
                    )}

                    <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5 text-[var(--text-secondary)] tabular-nums">
                        <div>
                          {apt.packageName ? (
                            <span className="font-medium text-[var(--accent)]">
                              Coberto por: {apt.packageName}
                            </span>
                          ) : (
                            <>
                              Total:{' '}
                              <span className="font-numeric font-medium text-[var(--text-primary)]">
                                {formatCurrency(apt.totalPrice)}
                              </span>
                            </>
                          )}
                        </div>
                        {!apt.packageName && (
                          <div>
                            {apt.depositPaid ? (
                              <span className="text-[var(--success)]">
                                Sinal pago: {formatCurrency(apt.depositAmount)} (
                                {apt.depositPaymentMethod || 'Pago'})
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">Sem sinal pago</span>
                            )}
                          </div>
                        )}
                      </div>

                      {isScheduled && (
                        <div className="text-right">
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Restante no dia
                          </div>
                          <div className="font-numeric text-base font-bold text-[var(--accent)]">
                            {formatCurrency(remaining)}
                          </div>
                        </div>
                      )}

                      {isCompleted && apt.completion && (
                        <div className="text-right">
                          <div className="flex items-center justify-end gap-0.5 text-amber-500">
                            {Array.from({length: apt.completion.rating}).map((_, i) => (
                              <Star key={i} className="w-3.5 h-3.5 fill-amber-400" />
                            ))}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                            Pago via {apt.completion.paymentMethod}
                            {apt.completion.tipAmount > 0 &&
                              ` · +${formatCurrency(apt.completion.tipAmount)} caixinha`}
                          </div>
                        </div>
                      )}
                    </div>

                    {apt.notes && (
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                        Obs.: {apt.notes}
                      </p>
                    )}

                    {isCancelled && apt.cancellation?.reason && (
                      <p className="text-xs text-[var(--danger)]">
                        Motivo: {apt.cancellation.reason}
                      </p>
                    )}
                  </div>

                  {/* Action Bar */}
                  <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2">
                    {isScheduled && (
                      <button
                        type="button"
                        onClick={() => onCheckoutAppointment(apt)}
                        className="flex-1 min-w-[140px] min-h-[44px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Concluir Serviço</span>
                      </button>
                    )}

                    {isCompleted && client && (
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(apt, client)}
                        className="flex-1 min-w-[140px] min-h-[44px] px-3.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/60 hover:bg-[var(--accent-soft)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ReceiptText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                        <span>Comprovante</span>
                      </button>
                    )}

                    {client && (
                      <button
                        type="button"
                        onClick={() => onWhatsAppAppointment(apt, client)}
                        className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[#1F7A4D] dark:text-[#62C393] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>WhatsApp</span>
                      </button>
                    )}

                    {isScheduled && (
                      <>
                        {apt.googleCalendarEventId ? (
                          <a
                            href={sanitizeSafeHttpUrl(apt.googleCalendarEventLink) || calUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Ver evento sincronizado na Google Agenda"
                            className="min-h-[44px] px-3 rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/8 hover:bg-[var(--success)]/15 text-xs font-medium text-[var(--success)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <CalendarCheck2 className="w-4 h-4 shrink-0" />
                            <span>Ver Agenda</span>
                            <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
                          </a>
                        ) : googleUser ? (
                          <button
                            type="button"
                            disabled={syncingAppointmentIds.includes(apt.id) || isGoogleAuthLoading}
                            onClick={() => {
                              void onSyncSingleAppointment(apt);
                            }}
                            title="Enviar automaticamente para a Google Agenda"
                            className="min-h-[44px] px-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            {syncingAppointmentIds.includes(apt.id) ? (
                              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)] shrink-0" />
                            ) : (
                              <CalendarPlus className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                            )}
                            <span>Sincronizar</span>
                          </button>
                        ) : (
                          <a
                            href={calUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Adicionar à Google Agenda manualmente"
                            className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <CalendarPlus className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                            <span>Agenda</span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => onRescheduleAppointment(apt)}
                          title="Reagendar"
                          className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditAppointment(apt)}
                          title="Editar agendamento"
                          className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onCancelAppointment(apt)}
                          title="Cancelar agendamento"
                          className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--danger)]/10 text-[var(--danger)] inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bulk Sync Confirmation Modal */}
      <ModalSheet
        isOpen={confirmBulkSyncOpen}
        onClose={() => !isBulkSyncing && setConfirmBulkSyncOpen(false)}
        title="Reenviar pendentes para Google Agenda"
        subtitle={googleUser ? `Conta destino: ${googleUser.email}` : undefined}
        maxWidthClass="md:max-w-md"
        footer={
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isBulkSyncing}
              onClick={() => setConfirmBulkSyncOpen(false)}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isBulkSyncing || pendingSyncAppointments.length === 0}
              onClick={async () => {
                await onBulkSyncAppointments(pendingSyncAppointments);
                setConfirmBulkSyncOpen(false);
              }}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isBulkSyncing && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              <span>
                {isBulkSyncing
                  ? 'Verificando e enviando...'
                  : `Reenviar ${pendingSyncAppointments.length} pendente${pendingSyncAppointments.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        }
      >
        <div className="space-y-3 py-1">
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Os agendamentos abaixo ainda não foram vinculados à sua Google Agenda. Confirme para
            enviar para <strong className="text-[var(--text-primary)]">{googleUser?.email}</strong>:
          </p>
          <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/35 px-3 py-2 text-xs text-[var(--text-secondary)] leading-relaxed">
            <strong className="text-[var(--text-primary)]">Proteção anti-duplicidade ativa:</strong>{' '}
            antes de criar cada evento, verificamos se ele já existe no seu Google Agenda para
            nunca duplicar horários.
          </div>
          {!isCalendarReady && (
            <p className="text-xs text-[var(--text-muted)]">
              O Google poderá pedir uma confirmação rápida da sua conta antes de concluir o envio.
            </p>
          )}
          <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {pendingSyncAppointments.map((apt) => {
              const cli = clientMap.get(apt.clientId);
              return (
                <div key={apt.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {cli?.name || 'Cliente'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {apt.serviceNames.join(' + ')}
                    </div>
                  </div>
                  <div className="text-xs font-numeric text-[var(--text-secondary)] shrink-0">
                    {formatDateBR(apt.date)} · {apt.time}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </ModalSheet>
    </div>
  );
};
