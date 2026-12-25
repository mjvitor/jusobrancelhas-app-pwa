import type {Appointment, Client, StudioSettings, ThemeId} from '../types';

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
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

export function getConflictingAppointments(params: {
  date: string;
  time: string;
  durationMinutes: number;
  appointments: Appointment[];
  excludeAppointmentId?: string;
}): Appointment[] {
  const {date, time, durationMinutes, appointments, excludeAppointmentId} = params;
  if (!date || !time) return [];
  const startA = timeToMinutes(time);
  const endA = startA + Math.max(15, durationMinutes || 45);

  return appointments
    .filter((apt) => {
      if (apt.status === 'cancelled') return false;
      if (excludeAppointmentId && apt.id === excludeAppointmentId) return false;
      if (apt.date !== date) return false;
      const startB = timeToMinutes(apt.time);
      const endB = startB + Math.max(15, apt.durationMinutes || 45);
      return startA < endB && startB < endA;
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

export interface DaySlotStatus {
  time: string;
  available: boolean;
  conflicts: {appointment: Appointment; clientName: string}[];
}

export function getDaySlotStatuses(params: {
  date: string;
  durationMinutes: number;
  appointments: Appointment[];
  clients: Client[];
  settings: StudioSettings;
  excludeAppointmentId?: string;
}): {isWorkingDay: boolean; slots: DaySlotStatus[]} {
  const {date, durationMinutes, appointments, clients, settings, excludeAppointmentId} = params;
  const workingDays = settings.workingDays ?? [2, 3, 4, 5, 6];
  const fixedSlots = [...(settings.fixedSlots ?? [])].sort();
  const isWorkingDay = workingDays.includes(getDayOfWeek(date));

  const clientMap = new Map<string, string>();
  for (const c of clients) clientMap.set(c.id, c.name);

  const slots: DaySlotStatus[] = fixedSlots.map((slotTime) => {
    const conflicts = getConflictingAppointments({
      date,
      time: slotTime,
      durationMinutes,
      appointments,
      excludeAppointmentId,
    }).map((apt) => ({
      appointment: apt,
      clientName: clientMap.get(apt.clientId) || 'Cliente',
    }));
    return {
      time: slotTime,
      available: conflicts.length === 0,
      conflicts,
    };
  });

  return {isWorkingDay, slots};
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
