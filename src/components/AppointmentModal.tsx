import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  Check,
  Clock,
  Home,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Store,
  UserPlus,
  X,
} from 'lucide-react';
import type {Appointment, Client, GoogleCalendarUser, StudioSettings} from '../types';
import {
  buildGoogleCalendarUrl,
  checkWorkingHoursFit,
  formatCurrency,
  formatDateBR,
  formatPhoneDisplay,
  formatWeekdayShort,
  generateId,
  getDayAvailability,
  getDayOfWeek,
  getDetailedConflicts,
  getNormalizedWorkingShifts,
  getSuggestedAlternativeTimes,
  hasAnyWorkingShifts,
  minutesToTime,
  timeToMinutes,
  toDateKey,
} from '../lib/utils';
import {ModalSheet} from './ModalSheet';
import {Avatar} from './Avatar';
import {GoogleSignInButton} from './GoogleSignInButton';

interface AppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: Client[];
  appointments: Appointment[];
  settings: StudioSettings;
  editingAppointment?: Appointment | null;
  preselectedClientId?: string;
  preselectedDate?: string;
  preselectedTime?: string;
  preselectedFlexible?: boolean;
  googleUser: GoogleCalendarUser | null;
  hasCalendarToken: boolean;
  isGoogleAuthLoading: boolean;
  onConnectGoogle: () => Promise<boolean>;
  onSaveAppointment: (
    appointment: Appointment,
    isEdit: boolean,
    options: {syncGoogleCalendar: boolean}
  ) => Promise<boolean>;
  onQuickCreateClient: (client: Client) => void;
}

export const AppointmentModal: React.FC<AppointmentModalProps> = ({
  isOpen,
  onClose,
  clients,
  appointments,
  settings,
  editingAppointment,
  preselectedClientId,
  preselectedDate,
  preselectedTime,
  preselectedFlexible,
  googleUser,
  hasCalendarToken,
  isGoogleAuthLoading,
  onConnectGoogle,
  onSaveAppointment,
  onQuickCreateClient,
}) => {
  const [clientId, setClientId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [showQuickClient, setShowQuickClient] = useState(false);

  // Quick client fields
  const [qcName, setQcName] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [qcInstagram, setQcInstagram] = useState('');
  const [qcAddress, setQcAddress] = useState('');
  const [qcFirstBooking, setQcFirstBooking] = useState<'yes' | 'no'>('yes');

  // Appointment fields
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');
  const [priceManual, setPriceManual] = useState(false);
  const [totalPrice, setTotalPrice] = useState<string>('0');
  const [date, setDate] = useState(toDateKey(new Date()));
  const [time, setTime] = useState('10:00');
  const [useFlexibleTime, setUseFlexibleTime] = useState(false);
  const [confirmConflictOverride, setConfirmConflictOverride] = useState(false);
  const [locationType, setLocationType] = useState<'salon' | 'home'>('salon');
  const [locationAddress, setLocationAddress] = useState(settings.defaultAddress);
  const [depositPaid, setDepositPaid] = useState(false);
  const [depositAmount, setDepositAmount] = useState<string>('');
  const [depositPaymentMethod, setDepositPaymentMethod] = useState(
    settings.paymentMethods[0] || 'Pix'
  );
  const [notes, setNotes] = useState('');
  const [openCalendarAfterSave, setOpenCalendarAfterSave] = useState(true);
  const [syncGoogleCalendar, setSyncGoogleCalendar] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const isCalendarReady = Boolean(googleUser && hasCalendarToken);
  const hasScheduleGrid = useMemo(
    () => settings.scheduleEnabled !== false && hasAnyWorkingShifts(settings),
    [settings]
  );

  // Saved confirmation state (manual Google Calendar link fallback when not auto-synced)
  const [savedSuccess, setSavedSuccess] = useState<{
    appointment: Appointment;
    client: Client | undefined;
    calendarUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSavedSuccess(null);
    setShowQuickClient(false);
    setClientSearch('');
    setIsSaving(false);
    setConfirmConflictOverride(false);

    const gridActive = settings.scheduleEnabled !== false && hasAnyWorkingShifts(settings);

    if (editingAppointment) {
      setClientId(editingAppointment.clientId);
      setSelectedServiceIds(editingAppointment.serviceIds);
      setSelectedPackageId(editingAppointment.packageId || '');
      setTotalPrice(String(editingAppointment.totalPrice));
      setPriceManual(true);
      setDate(editingAppointment.date);
      setTime(editingAppointment.time);
      const fit = checkWorkingHoursFit({
        date: editingAppointment.date,
        time: editingAppointment.time,
        durationMinutes: editingAppointment.durationMinutes,
        settings,
      });
      setUseFlexibleTime(!gridActive || !fit.fitsWithinWorkingHours);
      setLocationType(editingAppointment.locationType);
      setLocationAddress(editingAppointment.locationAddress);
      setDepositPaid(editingAppointment.depositPaid);
      setDepositAmount(
        editingAppointment.depositAmount ? String(editingAppointment.depositAmount) : ''
      );
      setDepositPaymentMethod(
        editingAppointment.depositPaymentMethod || settings.paymentMethods[0] || 'Pix'
      );
      setNotes(editingAppointment.notes || '');
      setSyncGoogleCalendar(Boolean(editingAppointment.googleCalendarEventId));
    } else {
      const initialClient = preselectedClientId || '';
      const initialDate = preselectedDate || toDateKey(new Date());
      const dayShifts = getNormalizedWorkingShifts(settings, getDayOfWeek(initialDate));
      const firstSrv = settings.services[0];
      const initialDuration = firstSrv?.durationMinutes || 45;
      setClientId(initialClient);
      setSelectedServiceIds(firstSrv ? [firstSrv.id] : []);
      setSelectedPackageId('');
      setTotalPrice(firstSrv ? String(firstSrv.price) : '0');
      setPriceManual(false);
      setDate(initialDate);

      if (preselectedFlexible) {
        setTime(preselectedTime || dayShifts[0]?.start || '14:00');
        setUseFlexibleTime(true);
      } else if (preselectedTime) {
        setTime(preselectedTime);
        const fit = checkWorkingHoursFit({
          date: initialDate,
          time: preselectedTime,
          durationMinutes: initialDuration,
          settings,
        });
        setUseFlexibleTime(!gridActive || !fit.fitsWithinWorkingHours);
      } else if (gridActive) {
        const availability = getDayAvailability({
          date: initialDate,
          durationMinutes: initialDuration,
          appointments,
          settings,
        });
        const bestPick =
          availability.suggestedSlots.find((s) => s.isBestFit) || availability.suggestedSlots[0];
        setTime(bestPick?.time || dayShifts[0]?.start || '14:00');
        setUseFlexibleTime(!availability.isWorkingDay);
      } else {
        setTime(dayShifts[0]?.start || '14:00');
        setUseFlexibleTime(true);
      }

      setLocationType('salon');
      setLocationAddress(settings.defaultAddress);
      setDepositPaid(false);
      setDepositAmount('');
      setDepositPaymentMethod(settings.paymentMethods[0] || 'Pix');
      setNotes('');
      setSyncGoogleCalendar(true);
    }
  }, [
    isOpen,
    editingAppointment,
    preselectedClientId,
    preselectedDate,
    preselectedTime,
    preselectedFlexible,
    settings,
  ]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId]
  );

  const activeClientPackages = useMemo(() => {
    if (!selectedClient) return [];
    return selectedClient.packages.filter((p) => p.usedSessions < p.totalSessions);
  }, [selectedClient]);

  // Sync address when switching location type
  useEffect(() => {
    if (!isOpen || editingAppointment) return;
    if (locationType === 'salon') {
      setLocationAddress(settings.defaultAddress);
    } else if (selectedClient?.address) {
      setLocationAddress(selectedClient.address);
    } else {
      setLocationAddress('');
    }
  }, [locationType, selectedClient, settings.defaultAddress, isOpen, editingAppointment]);

  const filteredClients = useMemo(() => {
    const normalizeText = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const q = normalizeText(clientSearch.trim());
    const qDigits = clientSearch.replace(/\D/g, '');
    if (!q) return clients;
    return clients.filter(
      (c) =>
        normalizeText(c.name).includes(q) ||
        (qDigits.length > 0 && c.phone.replace(/\D/g, '').includes(qDigits)) ||
        normalizeText(c.instagram || '').includes(q)
    );
  }, [clients, clientSearch]);

  const toggleService = (serviceId: string) => {
    setSelectedServiceIds((prev) => {
      const next = prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : [...prev, serviceId];
      if (!priceManual) {
        const sum = settings.services
          .filter((s) => next.includes(s.id))
          .reduce((acc, s) => acc + s.price, 0);
        setTotalPrice(String(sum));
      }
      return next;
    });
  };

  const selectedServices = useMemo(
    () => settings.services.filter((s) => selectedServiceIds.includes(s.id)),
    [settings.services, selectedServiceIds]
  );

  const totalDuration = useMemo(
    () => selectedServices.reduce((acc, s) => acc + s.durationMinutes, 0) || 45,
    [selectedServices]
  );

  const dayAvailability = useMemo(
    () =>
      getDayAvailability({
        date,
        durationMinutes: totalDuration,
        appointments,
        settings,
        excludeAppointmentId: editingAppointment?.id,
      }),
    [date, totalDuration, appointments, settings, editingAppointment?.id]
  );

  const currentConflicts = useMemo(
    () =>
      getDetailedConflicts({
        date,
        time,
        durationMinutes: totalDuration,
        appointments,
        clients,
        excludeAppointmentId: editingAppointment?.id,
        bufferMinutes: settings.scheduleEnabled !== false ? settings.bufferMinutes || 0 : 0,
      }),
    [
      date,
      time,
      totalDuration,
      appointments,
      clients,
      editingAppointment?.id,
      settings.scheduleEnabled,
      settings.bufferMinutes,
    ]
  );

  const workingHoursFit = useMemo(
    () =>
      checkWorkingHoursFit({
        date,
        time,
        durationMinutes: totalDuration,
        settings,
      }),
    [date, time, totalDuration, settings]
  );

  const alternativeSuggestions = useMemo(() => {
    const needsSuggestion =
      currentConflicts.length > 0 || (hasScheduleGrid && !workingHoursFit.fitsWithinWorkingHours);
    if (!needsSuggestion || !hasScheduleGrid) return [];
    return getSuggestedAlternativeTimes({
      date,
      preferredTime: time,
      durationMinutes: totalDuration,
      appointments,
      settings,
      excludeAppointmentId: editingAppointment?.id,
      limit: 3,
    });
  }, [
    currentConflicts.length,
    hasScheduleGrid,
    workingHoursFit.fitsWithinWorkingHours,
    date,
    time,
    totalDuration,
    appointments,
    settings,
    editingAppointment?.id,
  ]);

  const estimatedEndTime = useMemo(
    () => (time ? minutesToTime(timeToMinutes(time) + totalDuration) : ''),
    [time, totalDuration]
  );

  // Reset conflict confirmation whenever date, time, or duration changes
  useEffect(() => {
    setConfirmConflictOverride(false);
  }, [date, time, totalDuration]);

  const parsedTotal = Math.max(0, Number(totalPrice.replace(',', '.')) || 0);
  const parsedDeposit = depositPaid ? Math.max(0, Number(depositAmount.replace(',', '.')) || 0) : 0;
  const remainingAmount = Math.max(0, parsedTotal - parsedDeposit);

  const handleQuickClientSubmit = () => {
    if (!qcName.trim() || !qcPhone.trim()) {
      setError('Informe o nome e o WhatsApp do novo cliente.');
      return;
    }
    const newClient: Client = {
      id: generateId('cli'),
      name: qcName.trim(),
      phone: qcPhone.trim(),
      instagram: qcInstagram.trim() || undefined,
      address: qcAddress.trim() || undefined,
      firstBookingAnswer: qcFirstBooking,
      anamnesis: {},
      gallery: [],
      packages: [],
      loyaltyRedemptions: 0,
      createdAt: new Date().toISOString(),
    };
    onQuickCreateClient(newClient);
    setClientId(newClient.id);
    if (locationType === 'home' && newClient.address) {
      setLocationAddress(newClient.address);
    }
    setQcName('');
    setQcPhone('');
    setQcInstagram('');
    setQcAddress('');
    setShowQuickClient(false);
    setError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!clientId) {
      setError('Selecione um cliente ou cadastre um novo.');
      return;
    }
    if (selectedServices.length === 0) {
      setError('Selecione pelo menos um serviço.');
      return;
    }
    if (!date || !time) {
      setError('Informe a data e o horário do atendimento.');
      return;
    }
    if (currentConflicts.length > 0 && !confirmConflictOverride) {
      setError(
        'Há conflito de horário com outro atendimento neste dia. Marque a confirmação de encaixe para salvar.'
      );
      return;
    }
    if (depositPaid && parsedDeposit <= 0) {
      setError('Informe o valor do sinal pago.');
      return;
    }

    const apt: Appointment = {
      id: editingAppointment ? editingAppointment.id : generateId('apt'),
      clientId,
      serviceIds: selectedServices.map((s) => s.id),
      serviceNames: selectedServices.map((s) => s.name),
      durationMinutes: totalDuration,
      date,
      time,
      locationType,
      locationAddress: locationAddress.trim() || settings.defaultAddress,
      totalPrice: parsedTotal,
      depositPaid,
      depositAmount: parsedDeposit,
      depositPaymentMethod: depositPaid ? depositPaymentMethod : undefined,
      depositPaidAt: depositPaid
        ? editingAppointment?.depositPaidAt || new Date().toISOString()
        : undefined,
      packageId: selectedPackageId || undefined,
      packageName: selectedPackageId
        ? activeClientPackages.find((p) => p.id === selectedPackageId)?.name ||
          editingAppointment?.packageName
        : undefined,
      status: editingAppointment ? editingAppointment.status : 'scheduled',
      rescheduleHistory: editingAppointment ? editingAppointment.rescheduleHistory : [],
      cancellation: editingAppointment?.cancellation,
      completion: editingAppointment?.completion,
      notes: notes.trim() || undefined,
      googleCalendarEventId: editingAppointment?.googleCalendarEventId,
      googleCalendarEventLink: editingAppointment?.googleCalendarEventLink,
      createdAt: editingAppointment ? editingAppointment.createdAt : new Date().toISOString(),
    };

    const shouldAutoSync = Boolean(googleUser) && syncGoogleCalendar && apt.status === 'scheduled';
    setIsSaving(true);
    try {
      const synced = await onSaveAppointment(apt, Boolean(editingAppointment), {
        syncGoogleCalendar: shouldAutoSync,
      });

      if (!editingAppointment && !synced && openCalendarAfterSave) {
        const clientObj = clients.find((c) => c.id === clientId);
        const calendarUrl = buildGoogleCalendarUrl(apt, clientObj, settings);
        setSavedSuccess({appointment: apt, client: clientObj, calendarUrl});
      } else {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (savedSuccess) {
    return (
      <ModalSheet
        isOpen={isOpen}
        onClose={onClose}
        title="Agendamento Salvo"
        subtitle="Pronto para adicionar na sua Google Agenda"
        footer={
          <div className="flex flex-col sm:flex-row gap-2.5">
            <a
              href={savedSuccess.calendarUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <span>Abrir na Google Agenda</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              Voltar à Agenda
            </button>
          </div>
        }
      >
        <div className="py-4 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Check className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {savedSuccess.client?.name} · {savedSuccess.appointment.serviceNames.join(' + ')}
            </h3>
            <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
              {savedSuccess.appointment.date.split('-').reverse().join('/')} às{' '}
              {savedSuccess.appointment.time} · Restante a receber:{' '}
              <strong className="text-[var(--text-primary)]">
                {formatCurrency(
                  Math.max(
                    0,
                    savedSuccess.appointment.totalPrice -
                      (savedSuccess.appointment.depositPaid
                        ? savedSuccess.appointment.depositAmount
                        : 0)
                  )
                )}
              </strong>
            </p>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              O evento já vai preenchido com título, duração, endereço e o valor restante a receber
              no dia.
            </p>
          </div>
        </div>
      </ModalSheet>
    );
  }

  return (
    <ModalSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingAppointment ? 'Editar Agendamento' : 'Novo Agendamento'}
      subtitle="Controle ágil de horário, local e sinal"
      footer={
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="appointment-form"
            disabled={isSaving}
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span>
              {isSaving
                ? 'Salvando...'
                : editingAppointment
                  ? 'Salvar Alterações'
                  : 'Confirmar Agendamento'}
            </span>
          </button>
        </div>
      }
    >
      <form id="appointment-form" onSubmit={handleSave} className="space-y-5">
        {error && (
          <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
            {error}
          </div>
        )}

        {/* 1. Cliente */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Cliente</label>
            {!showQuickClient && (
              <button
                type="button"
                onClick={() => setShowQuickClient(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer min-h-[36px] px-1"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Novo Cliente</span>
              </button>
            )}
          </div>

          {showQuickClient ? (
            <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Cadastro rápido de cliente
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickClient(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Nome completo *"
                  value={qcName}
                  onChange={(e) => setQcName(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="tel"
                  placeholder="WhatsApp (ex: 11999998888) *"
                  value={qcPhone}
                  onChange={(e) => setQcPhone(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  placeholder="Instagram (opcional)"
                  value={qcInstagram}
                  onChange={(e) => setQcInstagram(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  placeholder="Endereço (para domicílio)"
                  value={qcAddress}
                  onChange={(e) => setQcAddress(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <p className="text-xs text-[var(--text-secondary)] mb-1.5">
                  É o primeiro agendamento desta cliente?
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setQcFirstBooking('yes')}
                    className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      qcFirstBooking === 'yes'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    Sim (ficha na conclusão)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQcFirstBooking('no')}
                    className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      qcFirstBooking === 'no'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    Não (já é cliente)
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleQuickClientSubmit}
                className="w-full min-h-[44px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
              >
                Salvar cliente e continuar agendamento
              </button>
            </div>
          ) : selectedClient ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 px-3.5 py-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={selectedClient.photoUrl} name={selectedClient.name} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {selectedClient.name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                    {formatPhoneDisplay(selectedClient.phone)}
                    {selectedClient.firstBookingAnswer === 'yes' &&
                      Object.keys(selectedClient.anamnesis).length === 0 && (
                        <span> · 1º atendimento</span>
                      )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClientId('')}
                className="text-xs font-medium text-[var(--accent)] hover:underline px-2 min-h-[36px] cursor-pointer shrink-0"
              >
                Trocar
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar cliente por nome ou telefone..."
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                {filteredClients.length === 0 ? (
                  <div className="p-3.5 text-center text-xs text-[var(--text-muted)]">
                    Nenhuma cliente encontrada. Use "+ Novo Cliente" acima.
                  </div>
                ) : (
                  filteredClients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setClientId(c.id);
                        setClientSearch('');
                      }}
                      className="w-full min-h-[48px] px-3.5 py-2 flex items-center gap-3 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                    >
                      <Avatar src={c.photoUrl} name={c.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {c.name}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] tabular-nums">
                          {formatPhoneDisplay(c.phone)}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Pacote ativo da cliente (se houver e se Pacotes estiver ativado) */}
          {settings.packagesEnabled !== false && activeClientPackages.length > 0 && (
            <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/40 p-3 space-y-2">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Esta cliente tem pacote ativo — deseja usar 1 sessão?
              </div>
              <div className="space-y-1.5">
                {activeClientPackages.map((pkg) => {
                  const active = selectedPackageId === pkg.id;
                  const rem = pkg.totalSessions - pkg.usedSessions;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => {
                        if (active) {
                          setSelectedPackageId('');
                          const sum = settings.services
                            .filter((s) => selectedServiceIds.includes(s.id))
                            .reduce((acc, s) => acc + s.price, 0);
                          setTotalPrice(String(sum));
                          setPriceManual(false);
                        } else {
                          setSelectedPackageId(pkg.id);
                          setTotalPrice('0');
                          setPriceManual(true);
                          setDepositPaid(false);
                          setDepositAmount('');
                        }
                      }}
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="truncate">{pkg.name}</span>
                      <span className="tabular-nums shrink-0 text-[var(--accent)]">
                        {active ? 'Selecionado' : `${rem} restante${rem === 1 ? '' : 's'}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 2. Serviços */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              Serviço(s)
            </label>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              Duração estimada: {totalDuration} min
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {settings.services.map((srv) => {
              const active = selectedServiceIds.includes(srv.id);
              return (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => toggleService(srv.id)}
                  className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{srv.name}</div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      {srv.durationMinutes} min
                    </div>
                  </div>
                  <div className="font-numeric text-xs font-semibold shrink-0">
                    {formatCurrency(srv.price)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Data e Horário Inteligente (Turnos + Sugestões + Horário Flexível) */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="apt-date"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Data
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="apt-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setDate(nextDate);
                    if (hasScheduleGrid && nextDate) {
                      const nextAvail = getDayAvailability({
                        date: nextDate,
                        durationMinutes: totalDuration,
                        appointments,
                        settings,
                        excludeAppointmentId: editingAppointment?.id,
                      });
                      if (!nextAvail.isWorkingDay) {
                        setUseFlexibleTime(true);
                      } else if (!useFlexibleTime) {
                        const stillValid = nextAvail.suggestedSlots.find((s) => s.time === time);
                        if (!stillValid) {
                          const best =
                            nextAvail.suggestedSlots.find((s) => s.isBestFit) ||
                            nextAvail.suggestedSlots[0];
                          if (best) setTime(best.time);
                        }
                      }
                    }
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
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
                      if (dayAvailability.isWorkingDay && dayAvailability.suggestedSlots.length > 0) {
                        const stillValid = dayAvailability.suggestedSlots.find(
                          (s) => s.time === time
                        );
                        if (!stillValid) {
                          const best =
                            dayAvailability.suggestedSlots.find((s) => s.isBestFit) ||
                            dayAvailability.suggestedSlots[0];
                          if (best) setTime(best.time);
                        }
                      }
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
                  htmlFor="apt-time"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Horário
                </label>
                <input
                  id="apt-time"
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}
          </div>

          {hasScheduleGrid && useFlexibleTime && (
            <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/30 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="apt-time"
                  className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <span>Horário flexível (encaixe livre)</span>
                </label>
                {time && (
                  <span className="text-[11px] font-numeric text-[var(--text-secondary)]">
                    {time} → {estimatedEndTime} ({totalDuration} min)
                  </span>
                )}
              </div>
              <input
                id="apt-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-numeric font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--accent)]"
              />
              {dayAvailability.isWorkingDay && dayAvailability.freeIntervals.length > 0 && (
                <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  Janelas livres hoje:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {dayAvailability.freeIntervals.map((g) => `${g.start}–${g.end}`).join(' · ')}
                  </strong>
                </p>
              )}
            </div>
          )}

          {hasScheduleGrid && !useFlexibleTime && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <span>
                    Horários disponíveis para {totalDuration} min
                  </span>
                </span>
                {dayAvailability.bufferMinutes > 0 && (
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    +{dayAvailability.bufferMinutes} min intervalo
                  </span>
                )}
              </div>

              {!dayAvailability.isWorkingDay ? (
                <div className="text-xs text-[var(--text-muted)] space-y-2">
                  <p>
                    Esta data está fora dos seus dias de atendimento. Para atender como exceção
                    (feriado, natal ou encaixe), use o modo Horário flexível.
                  </p>
                  <button
                    type="button"
                    onClick={() => setUseFlexibleTime(true)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
                  >
                    Usar Horário flexível
                  </button>
                </div>
              ) : dayAvailability.suggestedSlots.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] space-y-2">
                  <p>
                    Não há espaço livre de <strong>{totalDuration} min</strong> dentro do expediente
                    ({dayAvailability.shifts.map((s) => `${s.start}–${s.end}`).join(' e ')}) neste
                    dia.
                  </p>
                  <button
                    type="button"
                    onClick={() => setUseFlexibleTime(true)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    Fazer encaixe em Horário flexível
                  </button>
                </div>
              ) : (
                <>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Janelas livres:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {dayAvailability.freeIntervals.map((g) => `${g.start}–${g.end}`).join(' · ')}
                    </strong>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {dayAvailability.suggestedSlots.map((slot) => {
                      const selected = time === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          onClick={() => setTime(slot.time)}
                          className={`min-h-[52px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center transition-colors cursor-pointer ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                              : slot.isBestFit
                                ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 text-[var(--text-primary)] hover:border-[var(--accent)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]/60'
                          }`}
                        >
                          <span className="font-numeric text-xs font-semibold">{slot.time}</span>
                          <span
                            className={`text-[10px] truncate max-w-full tabular-nums ${
                              selected
                                ? 'opacity-90'
                                : slot.isBestFit
                                  ? 'text-[var(--accent)] font-semibold'
                                  : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {slot.isBestFit ? slot.fitLabel || 'Melhor' : `até ${slot.endTime}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Working Hours Overflow Notice (when no direct conflict, but extends past shift end) */}
          {hasScheduleGrid &&
            currentConflicts.length === 0 &&
            !workingHoursFit.fitsWithinWorkingHours &&
            workingHoursFit.overflowMessage && (
              <div className="rounded-2xl border border-[var(--warning)]/35 bg-[var(--warning)]/8 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                  <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">Fora do turno configurado</div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {workingHoursFit.overflowMessage} Você pode salvar assim mesmo como encaixe
                      ou escolher um horário dentro do expediente:
                    </p>
                  </div>
                </div>
                {alternativeSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {alternativeSuggestions.map((alt) => (
                      <button
                        key={`${alt.date}_${alt.time}`}
                        type="button"
                        onClick={() => {
                          setDate(alt.date);
                          setTime(alt.time);
                          setUseFlexibleTime(false);
                        }}
                        className="min-h-[36px] px-3 rounded-xl border border-[var(--accent)]/45 bg-[var(--bg-surface)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] text-xs font-semibold text-[var(--text-primary)] tabular-nums transition-colors cursor-pointer"
                      >
                        {alt.isSameDay
                          ? `Usar ${alt.time} (${alt.time}–${alt.endTime})`
                          : `Usar ${formatWeekdayShort(alt.date)} ${formatDateBR(alt.date).slice(0, 5)} às ${alt.time}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

          {/* Conflict Warning + 1-Tap Alternative Suggestions + Mandatory Explicit Confirmation */}
          {currentConflicts.length > 0 && (
            <div className="rounded-2xl border border-[var(--warning)]/50 bg-[var(--warning)]/10 p-3.5 space-y-3">
              <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    Atenção: este horário compromete outro atendimento
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    Seu atendimento ({time}–{estimatedEndTime}) conflita com:{' '}
                    {currentConflicts
                      .map((c) => {
                        const cEnd = minutesToTime(
                          timeToMinutes(c.appointment.time) +
                            Math.max(15, c.appointment.durationMinutes || 45)
                        );
                        return `${c.clientName} (${c.appointment.time}–${cEnd}${c.type === 'buffer' ? ' · invade intervalo' : ''})`;
                      })
                      .join(', ')}
                    .
                  </p>
                </div>
              </div>

              {alternativeSuggestions.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[var(--warning)]/25">
                  <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                    Melhores horários livres sugeridos:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {alternativeSuggestions.map((alt) => (
                      <button
                        key={`${alt.date}_${alt.time}`}
                        type="button"
                        onClick={() => {
                          setDate(alt.date);
                          setTime(alt.time);
                          setUseFlexibleTime(false);
                          setError('');
                        }}
                        className="min-h-[38px] px-3 rounded-xl border border-[var(--accent)]/50 bg-[var(--bg-surface)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] text-xs font-semibold text-[var(--text-primary)] tabular-nums transition-colors cursor-pointer"
                      >
                        {alt.isSameDay
                          ? `Usar ${alt.time} (${alt.time}–${alt.endTime})`
                          : `${formatWeekdayShort(alt.date)} ${formatDateBR(alt.date).slice(0, 5)} · ${alt.time}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2.5 pt-2 border-t border-[var(--warning)]/25 cursor-pointer select-none">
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

        {/* 4. Local do atendimento */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[var(--text-secondary)]">
            Local do atendimento
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setLocationType('salon');
                setLocationAddress(settings.defaultAddress);
              }}
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                locationType === 'salon'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>Estúdio / Salão</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLocationType('home');
                setLocationAddress(selectedClient?.address || '');
              }}
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                locationType === 'home'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Domicílio / Outro</span>
            </button>
          </div>
          <div className="relative">
            <MapPin className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Endereço do atendimento"
              value={locationAddress}
              onChange={(e) => setLocationAddress(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* 5. Valor e Sistema de Sinal */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="apt-price"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Valor total do serviço (R$)
              </label>
              <input
                id="apt-price"
                type="number"
                step="0.01"
                min="0"
                value={totalPrice}
                onChange={(e) => {
                  setPriceManual(true);
                  setTotalPrice(e.target.value);
                }}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Cliente já pagou sinal?
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDepositPaid(false)}
                  className={`min-h-[44px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    !depositPaid
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  Não
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDepositPaid(true);
                    if (!depositAmount && parsedTotal > 0) {
                      setDepositAmount(String(Math.round(parsedTotal * 0.3)));
                    }
                  }}
                  className={`min-h-[44px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    depositPaid
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  Sim, pago
                </button>
              </div>
            </div>
          </div>

          {depositPaid && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label
                  htmlFor="apt-deposit"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Valor do sinal (R$)
                </label>
                <input
                  id="apt-deposit"
                  type="number"
                  step="0.01"
                  min="0"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="apt-deposit-method"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Forma de pagamento do sinal
                </label>
                <select
                  id="apt-deposit-method"
                  value={depositPaymentMethod}
                  onChange={(e) => setDepositPaymentMethod(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  {settings.paymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Restante a receber no dia
            </span>
            <span className="font-numeric text-lg font-bold text-[var(--accent)]">
              {formatCurrency(remainingAmount)}
            </span>
          </div>
        </div>

        {/* 6. Observações e Google Agenda */}
        <div>
          <label
            htmlFor="apt-notes"
            className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
          >
            Observações (opcional)
          </label>
          <textarea
            id="apt-notes"
            rows={2}
            placeholder="Ex: tom da henna, preferência da cliente, ponto de referência..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Google Calendar Sync Section */}
        {!editingAppointment ? (
          googleUser ? (
            <div className="rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/35 p-3.5 space-y-1.5">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncGoogleCalendar}
                  onChange={(e) => setSyncGoogleCalendar(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="text-xs text-[var(--text-primary)] leading-relaxed">
                  <span className="font-semibold inline-flex items-center gap-1.5">
                    <CalendarCheck2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    Criar automaticamente na Google Agenda
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {isCalendarReady ? (
                      <>
                        O evento será criado em <strong>{googleUser.email}</strong> com horário,
                        endereço e valor restante.
                      </>
                    ) : (
                      <>
                        Ao confirmar, sua conta <strong>{googleUser.email}</strong> será reconectada
                        rapidamente para criar o evento na Google Agenda.
                      </>
                    )}
                  </span>
                </span>
              </label>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Quer enviar automaticamente para a Google Agenda? Conecte sua conta Google.
                </div>
                <GoogleSignInButton
                  compact
                  loading={isGoogleAuthLoading}
                  label="Conectar Google"
                  onClick={async () => {
                    const ok = await onConnectGoogle();
                    if (ok) setSyncGoogleCalendar(true);
                  }}
                />
              </div>

              <label className="flex items-center gap-3 pt-2 border-t border-[var(--border-hairline)] min-h-[38px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openCalendarAfterSave}
                  onChange={(e) => setOpenCalendarAfterSave(e.target.checked)}
                  className="w-5 h-5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  Oferecer link manual da Google Agenda ao salvar
                </span>
              </label>
            </div>
          )
        ) : editingAppointment.status === 'scheduled' ? (
          editingAppointment.googleCalendarEventId ? (
            googleUser ? (
              <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 p-3.5">
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncGoogleCalendar}
                    onChange={(e) => setSyncGoogleCalendar(e.target.checked)}
                    className="mt-0.5 w-5 h-5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-[var(--text-primary)] leading-relaxed">
                    <span className="font-semibold block">
                      Confirmar atualização na Google Agenda ({googleUser.email})
                    </span>
                    <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
                      O evento vinculado será atualizado para {formatDateBR(date)} às {time}, com os
                      serviços, local e valor atualizados.
                      {!isCalendarReady && ' (A sessão Google será reconectada ao salvar.)'}
                    </span>
                  </span>
                </label>
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Este agendamento está na Google Agenda. Conecte sua conta para atualizar lá também.
                </p>
                <GoogleSignInButton
                  compact
                  loading={isGoogleAuthLoading}
                  label="Conectar Google"
                  onClick={async () => {
                    const ok = await onConnectGoogle();
                    if (ok) setSyncGoogleCalendar(true);
                  }}
                />
              </div>
            )
          ) : googleUser ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncGoogleCalendar}
                  onChange={(e) => setSyncGoogleCalendar(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Criar também na Google Agenda ({googleUser.email}) ao salvar alterações
                </span>
              </label>
            </div>
          ) : null
        ) : null}
      </form>
    </ModalSheet>
  );
};
