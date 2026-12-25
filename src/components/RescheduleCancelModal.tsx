import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, CalendarCheck2, Clock, Loader2} from 'lucide-react';
import type {
  Appointment,
  Client,
  GoogleCalendarUser,
  RequesterType,
  StudioSettings,
} from '../types';
import {
  checkWorkingHoursFit,
  formatDateBR,
  formatWeekdayShort,
  getDayAvailability,
  getDetailedConflicts,
  getNormalizedWorkingShifts,
  getSuggestedAlternativeTimes,
  minutesToTime,
  timeToMinutes,
} from '../lib/utils';
import {ModalSheet} from './ModalSheet';
import {GoogleSignInButton} from './GoogleSignInButton';

interface RescheduleCancelModalProps {
  mode: 'reschedule' | 'cancel' | null;
  appointment: Appointment | null;
  client: Client | undefined;
  appointments: Appointment[];
  clients: Client[];
  settings: StudioSettings;
  googleUser: GoogleCalendarUser | null;
  hasCalendarToken: boolean;
  isGoogleAuthLoading: boolean;
  onConnectGoogle: () => Promise<boolean>;
  onClose: () => void;
  onConfirmReschedule: (
    appointmentId: string,
    newDate: string,
    newTime: string,
    requestedBy: RequesterType,
    reason?: string,
    syncGoogleCalendar?: boolean
  ) => Promise<void>;
  onConfirmCancel: (
    appointmentId: string,
    requestedBy: RequesterType,
    reason?: string,
    syncGoogleCalendar?: boolean
  ) => Promise<void>;
}

export const RescheduleCancelModal: React.FC<RescheduleCancelModalProps> = ({
  mode,
  appointment,
  client,
  appointments,
  clients,
  settings,
  googleUser,
  hasCalendarToken,
  isGoogleAuthLoading,
  onConnectGoogle,
  onClose,
  onConfirmReschedule,
  onConfirmCancel,
}) => {
  const [requestedBy, setRequestedBy] = useState<RequesterType | null>(null);
  const [reason, setReason] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [useFlexibleTime, setUseFlexibleTime] = useState(false);
  const [confirmConflictOverride, setConfirmConflictOverride] = useState(false);
  const [syncGoogleCalendar, setSyncGoogleCalendar] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const normalizedShifts = useMemo(() => getNormalizedWorkingShifts(settings), [settings]);
  const hasScheduleGrid = settings.scheduleEnabled !== false && normalizedShifts.length > 0;

  useEffect(() => {
    if (!mode || !appointment) return;
    setRequestedBy(null);
    setReason('');
    setNewDate(appointment.date);
    setNewTime(appointment.time);
    const fit = checkWorkingHoursFit({
      date: appointment.date,
      time: appointment.time,
      durationMinutes: appointment.durationMinutes,
      settings,
    });
    setUseFlexibleTime(!hasScheduleGrid || !fit.fitsWithinWorkingHours);
    setConfirmConflictOverride(false);
    setSyncGoogleCalendar(Boolean(appointment.googleCalendarEventId));
    setIsSubmitting(false);
    setError('');
  }, [mode, appointment, hasScheduleGrid, settings]);

  useEffect(() => {
    setConfirmConflictOverride(false);
  }, [newDate, newTime]);

  const dayAvailability = useMemo(() => {
    if (!appointment || !newDate) {
      return {
        isWorkingDay: true,
        shifts: [],
        freeIntervals: [],
        suggestedSlots: [],
        bufferMinutes: 0,
      };
    }
    return getDayAvailability({
      date: newDate,
      durationMinutes: appointment.durationMinutes,
      appointments,
      settings,
      excludeAppointmentId: appointment.id,
    });
  }, [appointment, newDate, appointments, settings]);

  const currentConflicts = useMemo(() => {
    if (mode !== 'reschedule' || !appointment || !newDate || !newTime) return [];
    return getDetailedConflicts({
      date: newDate,
      time: newTime,
      durationMinutes: appointment.durationMinutes,
      appointments,
      clients,
      excludeAppointmentId: appointment.id,
      bufferMinutes: settings.scheduleEnabled !== false ? settings.bufferMinutes || 0 : 0,
    });
  }, [
    mode,
    appointment,
    newDate,
    newTime,
    appointments,
    clients,
    settings.scheduleEnabled,
    settings.bufferMinutes,
  ]);

  const workingHoursFit = useMemo(() => {
    if (mode !== 'reschedule' || !appointment || !newDate || !newTime) {
      return {isWorkingDay: true, fitsWithinWorkingHours: true};
    }
    return checkWorkingHoursFit({
      date: newDate,
      time: newTime,
      durationMinutes: appointment.durationMinutes,
      settings,
    });
  }, [mode, appointment, newDate, newTime, settings]);

  const alternativeSuggestions = useMemo(() => {
    if (mode !== 'reschedule' || !appointment || !newDate || !hasScheduleGrid) return [];
    const needs = currentConflicts.length > 0 || !workingHoursFit.fitsWithinWorkingHours;
    if (!needs) return [];
    return getSuggestedAlternativeTimes({
      date: newDate,
      preferredTime: newTime,
      durationMinutes: appointment.durationMinutes,
      appointments,
      settings,
      excludeAppointmentId: appointment.id,
      limit: 3,
    });
  }, [
    mode,
    appointment,
    newDate,
    newTime,
    hasScheduleGrid,
    currentConflicts.length,
    workingHoursFit.fitsWithinWorkingHours,
    appointments,
    settings,
  ]);

  if (!mode || !appointment) return null;

  const isReschedule = mode === 'reschedule';
  const hasLinkedEvent = Boolean(appointment.googleCalendarEventId);
  const isCalendarReady = Boolean(googleUser && hasCalendarToken);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!requestedBy) {
      setError('Selecione obrigatoriamente quem solicitou.');
      return;
    }
    if (isReschedule && (!newDate || !newTime)) {
      setError('Informe a nova data e horário.');
      return;
    }
    if (isReschedule && currentConflicts.length > 0 && !confirmConflictOverride) {
      setError('Este novo horário possui conflito. Marque a confirmação de encaixe para salvar.');
      return;
    }

    const shouldSync = hasLinkedEvent && Boolean(googleUser) && syncGoogleCalendar;
    setIsSubmitting(true);
    try {
      if (isReschedule) {
        await onConfirmReschedule(
          appointment.id,
          newDate,
          newTime,
          requestedBy,
          reason.trim() || undefined,
          shouldSync
        );
      } else {
        await onConfirmCancel(
          appointment.id,
          requestedBy,
          reason.trim() || undefined,
          shouldSync
        );
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalSheet
      isOpen={Boolean(mode)}
      onClose={onClose}
      title={isReschedule ? 'Reagendar Atendimento' : 'Cancelar Atendimento'}
      subtitle={`${client?.name || 'Cliente'} · ${formatDateBR(appointment.date)} às ${appointment.time}`}
      maxWidthClass="md:max-w-md"
      footer={
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
          >
            Voltar
          </button>
          <button
            type="submit"
            form="reschedule-cancel-form"
            disabled={isSubmitting}
            className={`flex-1 min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
              isReschedule
                ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)]'
                : 'bg-[var(--danger)] hover:opacity-90 text-white'
            }`}
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span>
              {isSubmitting
                ? 'Processando...'
                : isReschedule
                  ? 'Confirmar Reagendamento'
                  : 'Confirmar Cancelamento'}
            </span>
          </button>
        </div>
      }
    >
      <form id="reschedule-cancel-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
            {error}
          </div>
        )}

        <div>
          <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-2">
            Quem solicitou {isReschedule ? 'o reagendamento' : 'o cancelamento'}? *
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setRequestedBy('client');
                setError('');
              }}
              className={`min-h-[48px] px-3 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                requestedBy === 'client'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Pelo Cliente
            </button>
            <button
              type="button"
              onClick={() => {
                setRequestedBy('professional');
                setError('');
              }}
              className={`min-h-[48px] px-3 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                requestedBy === 'professional'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Pelo Profissional
            </button>
          </div>
        </div>

        {isReschedule && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label
                  htmlFor="resched-date"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Nova data
                </label>
                <input
                  id="resched-date"
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setNewDate(nextDate);
                    if (hasScheduleGrid && nextDate) {
                      const nextAvail = getDayAvailability({
                        date: nextDate,
                        durationMinutes: appointment.durationMinutes,
                        appointments,
                        settings,
                        excludeAppointmentId: appointment.id,
                      });
                      if (!nextAvail.isWorkingDay) {
                        setUseFlexibleTime(true);
                      } else if (!useFlexibleTime) {
                        const best =
                          nextAvail.suggestedSlots.find((s) => s.isBestFit) ||
                          nextAvail.suggestedSlots[0];
                        if (best) setNewTime(best.time);
                      }
                    }
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {hasScheduleGrid ? (
                <div>
                  <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                    Escolha do horário
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <button
                      type="button"
                      onClick={() => {
                        setUseFlexibleTime(false);
                        if (
                          dayAvailability.isWorkingDay &&
                          dayAvailability.suggestedSlots.length > 0
                        ) {
                          const stillValid = dayAvailability.suggestedSlots.find(
                            (s) => s.time === newTime
                          );
                          if (!stillValid) {
                            const best =
                              dayAvailability.suggestedSlots.find((s) => s.isBestFit) ||
                              dayAvailability.suggestedSlots[0];
                            if (best) setNewTime(best.time);
                          }
                        }
                      }}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        !useFlexibleTime
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Sugeridos
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseFlexibleTime(true)}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        useFlexibleTime
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Horário flexível
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="resched-time"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Novo horário
                  </label>
                  <input
                    id="resched-time"
                    type="time"
                    required
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}
            </div>

            {hasScheduleGrid && useFlexibleTime && (
              <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/30 p-3 space-y-2">
                <label
                  htmlFor="resched-time"
                  className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <span>Horário flexível (encaixe livre)</span>
                </label>
                <input
                  id="resched-time"
                  type="time"
                  required
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric font-semibold tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}

            {hasScheduleGrid && !useFlexibleTime && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span>Sugeridos ({appointment.durationMinutes} min)</span>
                  </span>
                </div>

                {!dayAvailability.isWorkingDay ? (
                  <button
                    type="button"
                    onClick={() => setUseFlexibleTime(true)}
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
                  >
                    Dia fora da escala · Usar Horário flexível
                  </button>
                ) : dayAvailability.suggestedSlots.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)] space-y-2">
                    <p>Sem espaço livre no turno para {appointment.durationMinutes} min neste dia.</p>
                    <button
                      type="button"
                      onClick={() => setUseFlexibleTime(true)}
                      className="min-h-[38px] px-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      Usar Horário flexível
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {dayAvailability.suggestedSlots.map((slot) => {
                      const selected = newTime === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          onClick={() => setNewTime(slot.time)}
                          className={`min-h-[46px] px-2 py-1 rounded-xl border flex flex-col items-center justify-center transition-colors cursor-pointer ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                              : slot.isBestFit
                                ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 text-[var(--text-primary)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]/60'
                          }`}
                        >
                          <span className="font-numeric text-xs font-semibold">{slot.time}</span>
                          <span
                            className={`text-[10px] truncate max-w-full ${
                              selected
                                ? 'opacity-90'
                                : slot.isBestFit
                                  ? 'text-[var(--accent)] font-semibold'
                                  : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {slot.isBestFit ? 'Melhor' : `até ${slot.endTime}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {hasScheduleGrid &&
              currentConflicts.length === 0 &&
              !workingHoursFit.fitsWithinWorkingHours &&
              workingHoursFit.overflowMessage && (
                <div className="rounded-2xl border border-[var(--warning)]/35 bg-[var(--warning)]/8 p-3 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                    <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Fora do turno configurado</div>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {workingHoursFit.overflowMessage}
                      </p>
                    </div>
                  </div>
                  {alternativeSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {alternativeSuggestions.map((alt) => (
                        <button
                          key={`${alt.date}_${alt.time}`}
                          type="button"
                          onClick={() => {
                            setNewDate(alt.date);
                            setNewTime(alt.time);
                            setUseFlexibleTime(false);
                          }}
                          className="min-h-[34px] px-2.5 rounded-xl border border-[var(--accent)]/45 bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] tabular-nums cursor-pointer"
                        >
                          {alt.isSameDay
                            ? `Usar ${alt.time}`
                            : `${formatWeekdayShort(alt.date)} ${formatDateBR(alt.date).slice(0, 5)} · ${alt.time}`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

            {currentConflicts.length > 0 && (
              <div className="rounded-2xl border border-[var(--warning)]/45 bg-[var(--warning)]/10 p-3 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                  <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Conflito de horário detectado</div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      Compromete:{' '}
                      {currentConflicts
                        .map((c) => {
                          const cEnd = minutesToTime(
                            timeToMinutes(c.appointment.time) +
                              Math.max(15, c.appointment.durationMinutes || 45)
                          );
                          return `${c.clientName} (${c.appointment.time}–${cEnd})`;
                        })
                        .join(', ')}
                      .
                    </p>
                  </div>
                </div>
                {alternativeSuggestions.length > 0 && (
                  <div className="space-y-1 pt-1.5 border-t border-[var(--warning)]/25">
                    <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                      Sugestões livres:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {alternativeSuggestions.map((alt) => (
                        <button
                          key={`${alt.date}_${alt.time}`}
                          type="button"
                          onClick={() => {
                            setNewDate(alt.date);
                            setNewTime(alt.time);
                            setUseFlexibleTime(false);
                            setError('');
                          }}
                          className="min-h-[36px] px-2.5 rounded-xl border border-[var(--accent)]/50 bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] tabular-nums cursor-pointer"
                        >
                          {alt.isSameDay
                            ? `Usar ${alt.time} (${alt.time}–${alt.endTime})`
                            : `${formatWeekdayShort(alt.date)} ${formatDateBR(alt.date).slice(0, 5)} · ${alt.time}`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <label className="flex items-start gap-2.5 pt-1.5 border-t border-[var(--warning)]/25 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmConflictOverride}
                    onChange={(e) => {
                      setConfirmConflictOverride(e.target.checked);
                      if (e.target.checked) setError('');
                    }}
                    className="mt-0.5 w-4.5 h-4.5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    Confirmo o encaixe mesmo com conflito de horário
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="resched-reason"
            className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
          >
            Motivo (opcional — salvo no histórico)
          </label>
          <textarea
            id="resched-reason"
            rows={3}
            placeholder="Ex: imprevisto no trabalho, chuva forte, ajuste de agenda..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Explicit confirmation for Google Calendar modification / deletion */}
        {hasLinkedEvent && (
          googleUser ? (
            <div
              className={`rounded-2xl border p-3.5 ${
                isReschedule
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/40'
                  : 'border-[var(--danger)]/35 bg-[var(--danger)]/8'
              }`}
            >
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncGoogleCalendar}
                  onChange={(e) => setSyncGoogleCalendar(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="text-xs leading-relaxed">
                  <span
                    className={`font-semibold flex items-center gap-1.5 ${
                      isReschedule ? 'text-[var(--text-primary)]' : 'text-[var(--danger)]'
                    }`}
                  >
                    {isReschedule ? (
                      <CalendarCheck2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {isReschedule
                      ? 'Atualizar evento na Google Agenda'
                      : 'Excluir evento permanentemente da Google Agenda'}
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)] mt-1">
                    {isReschedule ? (
                      <>
                        Na conta <strong>{googleUser.email}</strong>, o evento será alterado de{' '}
                        <span className="tabular-nums">
                          {formatDateBR(appointment.date)} às {appointment.time}
                        </span>{' '}
                        para{' '}
                        <strong className="tabular-nums">
                          {formatDateBR(newDate)} às {newTime}
                        </strong>
                        .
                      </>
                    ) : (
                      <>
                        O compromisso de <strong>{client?.name || 'Cliente'}</strong> (
                        <span className="tabular-nums">
                          {formatDateBR(appointment.date)} às {appointment.time}
                        </span>
                        ) será removido da conta <strong>{googleUser.email}</strong>.
                      </>
                    )}
                    {!isCalendarReady && ' (A sessão Google será reconectada ao confirmar.)'}
                  </span>
                </span>
              </label>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Este agendamento está sincronizado na Google Agenda. Conecte sua conta Google para{' '}
                {isReschedule ? 'atualizar o novo horário' : 'excluir o evento'} lá também.
              </p>
              <GoogleSignInButton
                compact
                loading={isGoogleAuthLoading}
                label="Conectar Google Agenda"
                onClick={async () => {
                  const ok = await onConnectGoogle();
                  if (ok) setSyncGoogleCalendar(true);
                }}
              />
            </div>
          )
        )}
      </form>
    </ModalSheet>
  );
};

