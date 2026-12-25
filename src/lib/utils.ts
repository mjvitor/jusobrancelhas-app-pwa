import type {Appointment, Client, StudioSettings, ThemeId} from '../types';

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeSafeHttpUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function sanitizeSafeImageUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Block CSS/HTML injection characters
  if (/[\r\n"'()<>]/.test(trimmed)) return undefined;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return sanitizeSafeHttpUrl(trimmed);
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateKey(dt);
}

export function formatDateBR(dateKey: string): string {
  if (!dateKey || !dateKey.includes('-')) return dateKey;
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export function formatDateShortBR(dateKey: string): string {
  if (!dateKey || !dateKey.includes('-')) return dateKey;
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

export function formatWeekdayShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return names[dt.getDay()];
}

export function formatWeekdayFull(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const today = toDateKey(new Date());
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);

  if (dateKey === today) return 'Hoje';
  if (dateKey === tomorrow) return 'Amanhã';
  if (dateKey === yesterday) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDayOfWeek(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getDay();
}

export interface AppointmentConflict {
  appointment: Appointment;
  clientName: string;
  type: 'overlap' | 'buffer';
}

export function getConflictingAppointments(params: {
  date: string;
  time: string;
  durationMinutes: number;
  appointments: Appointment[];
  excludeAppointmentId?: string;
  bufferMinutes?: number;
}): Appointment[] {
  const {
    date,
    time,
    durationMinutes,
    appointments,
    excludeAppointmentId,
    bufferMinutes = 0,
  } = params;
  if (!date || !time) return [];
  const startA = timeToMinutes(time);
  const endA = startA + Math.max(15, durationMinutes || 45);
  const buf = Math.max(0, bufferMinutes || 0);

  return appointments
    .filter((apt) => {
      if (apt.status === 'cancelled') return false;
      if (excludeAppointmentId && apt.id === excludeAppointmentId) return false;
      if (apt.date !== date) return false;
      const startB = timeToMinutes(apt.time);
      const endB = startB + Math.max(15, apt.durationMinutes || 45);
      return startA < endB + buf && startB < endA + buf;
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

export function getDetailedConflicts(params: {
  date: string;
  time: string;
  durationMinutes: number;
  appointments: Appointment[];
  clients: Client[];
  excludeAppointmentId?: string;
  bufferMinutes?: number;
}): AppointmentConflict[] {
  const {
    date,
    time,
    durationMinutes,
    appointments,
    clients,
    excludeAppointmentId,
    bufferMinutes = 0,
  } = params;
  if (!date || !time) return [];
  const startA = timeToMinutes(time);
  const endA = startA + Math.max(15, durationMinutes || 45);
  const buf = Math.max(0, bufferMinutes || 0);

  const clientMap = new Map<string, string>();
  for (const c of clients) clientMap.set(c.id, c.name);

  return appointments
    .filter((apt) => {
      if (apt.status === 'cancelled') return false;
      if (excludeAppointmentId && apt.id === excludeAppointmentId) return false;
      if (apt.date !== date) return false;
      const startB = timeToMinutes(apt.time);
      const endB = startB + Math.max(15, apt.durationMinutes || 45);
      return startA < endB + buf && startB < endA + buf;
    })
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((apt) => {
      const startB = timeToMinutes(apt.time);
      const endB = startB + Math.max(15, apt.durationMinutes || 45);
      const isDirectOverlap = startA < endB && startB < endA;
      return {
        appointment: apt,
        clientName: clientMap.get(apt.clientId) || 'Cliente',
        type: isDirectOverlap ? 'overlap' : 'buffer',
      };
    });
}

export interface FreeInterval {
  start: string;
  end: string;
  startMin: number;
  endMin: number;
  durationMinutes: number;
}

export interface SuggestedSlot {
  time: string;
  endTime: string;
  startMin: number;
  endMin: number;
  isBestFit: boolean;
  fitLabel?: string;
}

export interface WorkingHoursFitResult {
  isWorkingDay: boolean;
  fitsWithinWorkingHours: boolean;
  overflowMessage?: string;
}

function normalizeShiftList(
  ranges: {start: string; end: string}[] | undefined
): {startMin: number; endMin: number; start: string; end: string}[] {
  const raw = (ranges ?? [])
    .filter((r) => /^\d{2}:\d{2}$/.test(r.start) && /^\d{2}:\d{2}$/.test(r.end))
    .map((r) => ({startMin: timeToMinutes(r.start), endMin: timeToMinutes(r.end)}))
    .filter((r) => r.endMin > r.startMin)
    .sort((a, b) => a.startMin - b.startMin);

  if (raw.length === 0) return [];
  const merged: {startMin: number; endMin: number}[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1];
    if (raw[i].startMin <= prev.endMin) {
      prev.endMin = Math.max(prev.endMin, raw[i].endMin);
    } else {
      merged.push(raw[i]);
    }
  }
  return merged.map((m) => ({
    ...m,
    start: minutesToTime(m.startMin),
    end: minutesToTime(m.endMin),
  }));
}

export function getNormalizedWorkingShifts(
  settings: StudioSettings,
  dayOfWeek?: number
): {startMin: number; endMin: number; start: string; end: string}[] {
  if (typeof dayOfWeek === 'number' && settings.workingHoursByDay?.[dayOfWeek]?.length) {
    const custom = normalizeShiftList(settings.workingHoursByDay[dayOfWeek]);
    if (custom.length > 0) return custom;
  }
  return normalizeShiftList(settings.workingHours);
}

export function hasAnyWorkingShifts(settings: StudioSettings): boolean {
  if (normalizeShiftList(settings.workingHours).length > 0) return true;
  if (settings.workingHoursByDay) {
    for (const ranges of Object.values(settings.workingHoursByDay)) {
      if (normalizeShiftList(ranges).length > 0) return true;
    }
  }
  return false;
}

export function checkWorkingHoursFit(params: {
  date: string;
  time: string;
  durationMinutes: number;
  settings: StudioSettings;
}): WorkingHoursFitResult {
  const {date, time, durationMinutes, settings} = params;
  const workingDays = settings.workingDays ?? [2, 3, 4, 5, 6];
  const dayOfWeek = getDayOfWeek(date);
  const isWorkingDay = workingDays.includes(dayOfWeek);
  const shifts = getNormalizedWorkingShifts(settings, dayOfWeek);

  if (!isWorkingDay) {
    return {
      isWorkingDay: false,
      fitsWithinWorkingHours: false,
      overflowMessage: 'Esta data está fora dos dias padrão de atendimento.',
    };
  }
  if (!time || shifts.length === 0) {
    return {isWorkingDay: true, fitsWithinWorkingHours: true};
  }

  const startMin = timeToMinutes(time);
  const endMin = startMin + Math.max(15, durationMinutes || 45);

  const containingShift = shifts.find((s) => startMin >= s.startMin && endMin <= s.endMin);
  if (containingShift) {
    return {isWorkingDay: true, fitsWithinWorkingHours: true};
  }

  const startedInsideShift = shifts.find((s) => startMin >= s.startMin && startMin < s.endMin);
  if (startedInsideShift) {
    return {
      isWorkingDay: true,
      fitsWithinWorkingHours: false,
      overflowMessage: `Termina às ${minutesToTime(endMin)}, ultrapassando o fim do turno (${startedInsideShift.end}).`,
    };
  }

  const shiftsLabel = shifts.map((s) => `${s.start}–${s.end}`).join(' e ');
  return {
    isWorkingDay: true,
    fitsWithinWorkingHours: false,
    overflowMessage: `Horário fora do expediente configurado (${shiftsLabel}).`,
  };
}

export interface DayAvailability {
  isWorkingDay: boolean;
  shifts: {startMin: number; endMin: number; start: string; end: string}[];
  freeIntervals: FreeInterval[];
  suggestedSlots: SuggestedSlot[];
  bufferMinutes: number;
}

export function getDayAvailability(params: {
  date: string;
  durationMinutes: number;
  appointments: Appointment[];
  settings: StudioSettings;
  excludeAppointmentId?: string;
}): DayAvailability {
  const {date, durationMinutes, appointments, settings, excludeAppointmentId} = params;
  const workingDays = settings.workingDays ?? [2, 3, 4, 5, 6];
  const dayOfWeek = getDayOfWeek(date);
  const isWorkingDay = workingDays.includes(dayOfWeek);
  const shifts = getNormalizedWorkingShifts(settings, dayOfWeek);
  const buffer = Math.max(0, settings.bufferMinutes || 0);
  const serviceDur = Math.max(15, durationMinutes || 45);
  const minCatalogDur = Math.max(
    15,
    settings.services.reduce(
      (min, s) => Math.min(min, s.durationMinutes || 30),
      settings.services[0]?.durationMinutes || 30
    )
  );

  if (!isWorkingDay || shifts.length === 0) {
    return {
      isWorkingDay,
      shifts,
      freeIntervals: [],
      suggestedSlots: [],
      bufferMinutes: buffer,
    };
  }

  // Busy appointments on this date (excluding cancelled and the edited appointment)
  const busyBlocks = appointments
    .filter((apt) => {
      if (apt.status === 'cancelled') return false;
      if (excludeAppointmentId && apt.id === excludeAppointmentId) return false;
      return apt.date === date;
    })
    .map((apt) => {
      const s = timeToMinutes(apt.time);
      const e = s + Math.max(15, apt.durationMinutes || 45);
      return {startMin: s - buffer, endMin: e + buffer};
    })
    .sort((a, b) => a.startMin - b.startMin);

  // Subtract busy blocks from each working shift to get exact free intervals
  const freeIntervals: FreeInterval[] = [];
  for (const shift of shifts) {
    let cursor = shift.startMin;
    for (const busy of busyBlocks) {
      if (busy.endMin <= cursor) continue;
      if (busy.startMin >= shift.endMin) break;
      if (busy.startMin > cursor) {
        const segEnd = Math.min(busy.startMin, shift.endMin);
        if (segEnd - cursor >= 15) {
          freeIntervals.push({
            start: minutesToTime(cursor),
            end: minutesToTime(segEnd),
            startMin: cursor,
            endMin: segEnd,
            durationMinutes: segEnd - cursor,
          });
        }
      }
      cursor = Math.max(cursor, busy.endMin);
    }
    if (cursor < shift.endMin && shift.endMin - cursor >= 15) {
      freeIntervals.push({
        start: minutesToTime(cursor),
        end: minutesToTime(shift.endMin),
        startMin: cursor,
        endMin: shift.endMin,
        durationMinutes: shift.endMin - cursor,
      });
    }
  }

  // Generate smart candidate start times inside each free interval where serviceDur fits
  interface ScoredSlot extends SuggestedSlot {
    score: number;
  }
  const scoredCandidates: ScoredSlot[] = [];

  for (const gap of freeIntervals) {
    if (gap.durationMinutes < serviceDur) continue;
    const latestStart = gap.endMin - serviceDur;
    const startSet = new Set<number>();

    // Always offer exact flush-start (zero dead time before)
    startSet.add(gap.startMin);

    // Step through intermediate clean times (15-min steps for tight gaps, 30-min steps for wide gaps)
    const step = gap.durationMinutes <= 90 ? 15 : 30;
    const firstRounded = Math.ceil((gap.startMin + 1) / step) * step;
    for (let t = firstRounded; t <= latestStart; t += step) {
      if (t - gap.startMin >= 15) {
        startSet.add(t);
      }
    }

    // Also include flush-end if it creates a zero-waste finish against the next booking/shift end
    if (latestStart > gap.startMin && !startSet.has(latestStart)) {
      const remFromStart = latestStart - gap.startMin;
      if (remFromStart >= minCatalogDur || latestStart % 15 === 0) {
        startSet.add(latestStart);
      }
    }

    const sortedStarts = Array.from(startSet).sort((a, b) => a - b);
    for (const sMin of sortedStarts) {
      const eMin = sMin + serviceDur;
      const beforeGap = sMin - gap.startMin;
      const afterGap = gap.endMin - eMin;

      let score = 0;
      let fitLabel: string | undefined;

      if (beforeGap === 0 && afterGap === 0) {
        score = 100;
        fitLabel = 'Encaixe exato';
      } else if (beforeGap === 0) {
        // Starts immediately at shift start or right after previous client
        score = afterGap >= minCatalogDur ? 90 : 75;
        fitLabel = 'Melhor encaixe';
      } else if (afterGap === 0) {
        score = beforeGap >= minCatalogDur ? 85 : 70;
        fitLabel = 'Fecha o intervalo';
      } else {
        // Penalize leaving awkward unusable slivers on either side
        const badBefore = beforeGap > 0 && beforeGap < minCatalogDur;
        const badAfter = afterGap > 0 && afterGap < minCatalogDur;
        score = 50 - (badBefore ? 20 : 0) - (badAfter ? 20 : 0);
      }

      scoredCandidates.push({
        time: minutesToTime(sMin),
        endTime: minutesToTime(eMin),
        startMin: sMin,
        endMin: eMin,
        isBestFit: false,
        fitLabel,
        score,
      });
    }
  }

  // Highlight up to 2 top best-fit slots (score >= 85)
  const topBest = [...scoredCandidates]
    .filter((c) => c.score >= 85)
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.startMin - b.startMin))
    .slice(0, 2);
  const bestSet = new Set(topBest.map((c) => c.time));

  const suggestedSlots: SuggestedSlot[] = scoredCandidates
    .sort((a, b) => a.startMin - b.startMin)
    .map(({score: _score, ...slot}) => ({
      ...slot,
      isBestFit: bestSet.has(slot.time),
      fitLabel: bestSet.has(slot.time) ? slot.fitLabel : undefined,
    }));

  return {
    isWorkingDay,
    shifts,
    freeIntervals,
    suggestedSlots,
    bufferMinutes: buffer,
  };
}

export interface AlternativeTimeSuggestion {
  date: string;
  time: string;
  endTime: string;
  isSameDay: boolean;
  isBestFit: boolean;
}

export function getSuggestedAlternativeTimes(params: {
  date: string;
  preferredTime: string;
  durationMinutes: number;
  appointments: Appointment[];
  settings: StudioSettings;
  excludeAppointmentId?: string;
  limit?: number;
}): AlternativeTimeSuggestion[] {
  const {
    date,
    preferredTime,
    durationMinutes,
    appointments,
    settings,
    excludeAppointmentId,
    limit = 3,
  } = params;
  const targetMin = timeToMinutes(preferredTime || '13:00');
  const sameDay = getDayAvailability({
    date,
    durationMinutes,
    appointments,
    settings,
    excludeAppointmentId,
  });

  if (sameDay.suggestedSlots.length > 0) {
    return [...sameDay.suggestedSlots]
      .sort((a, b) => {
        const distA = Math.abs(a.startMin - targetMin);
        const distB = Math.abs(b.startMin - targetMin);
        if (distA !== distB) return distA - distB;
        if (a.isBestFit !== b.isBestFit) return a.isBestFit ? -1 : 1;
        return a.startMin - b.startMin;
      })
      .slice(0, limit)
      .map((s) => ({
        date,
        time: s.time,
        endTime: s.endTime,
        isSameDay: true,
        isBestFit: s.isBestFit,
      }));
  }

  // If no free slots remain on this date, find the earliest openings in the next 7 days
  const nextSuggestions: AlternativeTimeSuggestion[] = [];
  for (let offset = 1; offset <= 7 && nextSuggestions.length < limit; offset++) {
    const nextDate = addDays(date, offset);
    const avail = getDayAvailability({
      date: nextDate,
      durationMinutes,
      appointments,
      settings,
      excludeAppointmentId,
    });
    if (avail.suggestedSlots.length > 0) {
      const pick = avail.suggestedSlots.find((s) => s.isBestFit) || avail.suggestedSlots[0];
      nextSuggestions.push({
        date: nextDate,
        time: pick.time,
        endTime: pick.endTime,
        isSameDay: false,
        isBestFit: pick.isBestFit,
      });
    }
  }
  return nextSuggestions;
}

export function sanitizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function sanitizePhoneForTel(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

export function getRemainingAmount(appointment: Appointment): number {
  const deposit = appointment.depositPaid ? appointment.depositAmount : 0;
  return Math.max(0, appointment.totalPrice - deposit);
}

export function buildWhatsAppLink(phone: string, message?: string): string {
  const clean = sanitizePhoneForWhatsApp(phone);
  const base = `https://wa.me/${clean}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function renderWhatsAppTemplate(
  templateBody: string,
  params: {
    clientName: string;
    serviceName?: string;
    date?: string;
    time?: string;
    location?: string;
    remainingAmount?: number;
    totalAmount?: number;
    depositAmount?: number;
  }
): string {
  const firstName = params.clientName.trim().split(/\s+/)[0] || params.clientName;
  return templateBody
    .replace(/\{nome\}/gi, firstName)
    .replace(/\{nome_completo\}/gi, params.clientName)
    .replace(/\{servico\}/gi, params.serviceName || 'Design de Sobrancelhas')
    .replace(/\{data\}/gi, params.date ? formatDateBR(params.date) : '')
    .replace(/\{hora\}/gi, params.time || '')
    .replace(/\{local\}/gi, params.location || '')
    .replace(
      /\{valor_restante\}/gi,
      params.remainingAmount !== undefined ? formatCurrency(params.remainingAmount) : ''
    )
    .replace(
      /\{valor_total\}/gi,
      params.totalAmount !== undefined ? formatCurrency(params.totalAmount) : ''
    )
    .replace(
      /\{sinal\}/gi,
      params.depositAmount !== undefined ? formatCurrency(params.depositAmount) : ''
    );
}

export function buildGoogleCalendarUrl(
  appointment: Appointment,
  client: Client | undefined,
  settings: StudioSettings
): string {
  const clientName = client?.name || 'Cliente';
  const servicesLabel = appointment.serviceNames.join(' + ') || 'Atendimento';
  const title = `${clientName} - ${servicesLabel}`;

  const [y, m, d] = appointment.date.split('-').map(Number);
  const [hh, mm] = appointment.time.split(':').map(Number);
  const start = new Date(y, m - 1, d, hh, mm, 0);
  const end = new Date(start.getTime() + (appointment.durationMinutes || 45) * 60_000);

  const formatCalDate = (dt: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
  };

  const remaining = getRemainingAmount(appointment);
  const detailLines = [
    `Cliente: ${clientName}`,
    client?.phone ? `WhatsApp: ${formatPhoneDisplay(client.phone)}` : '',
    `Serviço: ${servicesLabel}`,
    `Valor total: ${formatCurrency(appointment.totalPrice)}`,
    appointment.depositPaid
      ? `Sinal pago: ${formatCurrency(appointment.depositAmount)} (${appointment.depositPaymentMethod || 'Confirmado'})`
      : 'Sinal: Não pago',
    `Valor restante a receber: ${formatCurrency(remaining)}`,
    appointment.notes ? `Obs.: ${appointment.notes}` : '',
  ].filter(Boolean);

  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', title);
  url.searchParams.set('dates', `${formatCalDate(start)}/${formatCalDate(end)}`);
  url.searchParams.set('location', appointment.locationAddress || settings.defaultAddress);
  url.searchParams.set('details', detailLines.join('\n'));
  return url.toString();
}

export function getDaysSinceLastVisit(clientId: string, appointments: Appointment[]): number | null {
  const completed = appointments
    .filter((a) => a.clientId === clientId && a.status === 'completed')
    .sort((a, b) => b.date.localeCompare(a.date));

  if (completed.length === 0) return null;
  const [y, m, d] = completed[0].date.split('-').map(Number);
  const lastDate = new Date(y, m - 1, d);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = todayStart.getTime() - lastDate.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getClientInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export async function compressImageFile(file: File, maxDimension = 900, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.onload = () => {
        let {width, height} = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  swatches: [string, string, string];
  themeColor: string;
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'rose-gold',
    name: 'Rosé Gold',
    description: 'Pérola quente e rosé sofisticado',
    isDark: false,
    swatches: ['#FCF9F8', '#9E5A5E', '#241B19'],
    themeColor: '#9E5A5E',
  },
  {
    id: 'nude-elegante',
    name: 'Nude Elegante',
    description: 'Linho travertino e bronze suave',
    isDark: false,
    swatches: ['#FAF8F5', '#7D6249', '#231E1A'],
    themeColor: '#7D6249',
  },
  {
    id: 'terracota',
    name: 'Terracota',
    description: 'Pedra natural e sienna terroso',
    isDark: false,
    swatches: ['#FAF7F4', '#9C4A33', '#271C17'],
    themeColor: '#9C4A33',
  },
  {
    id: 'minimal-claro',
    name: 'Minimalista Claro',
    description: 'Galeria branca e grafite puro',
    isDark: false,
    swatches: ['#F8F8F8', '#18181B', '#52525B'],
    themeColor: '#18181B',
  },
  {
    id: 'minimal-escuro',
    name: 'Minimalista Escuro',
    description: 'Obsidiana noturna e champagne',
    isDark: true,
    swatches: ['#111113', '#D4A574', '#F5F3F0'],
    themeColor: '#111113',
  },
];
