import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {auth} from './firebase';
import type {Appointment, Client, GoogleCalendarUser, StudioSettings} from '../types';
import {formatCurrency, formatPhoneDisplay, getRemainingAmount} from './utils';

const CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.events'];
const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

// Strictly in-memory OAuth access token cache — never persisted in localStorage/sessionStorage
let cachedAccessToken: string | null = null;

export class CalendarAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalendarAuthError';
  }
}

function mapFirebaseUser(user: User | null): GoogleCalendarUser | null {
  if (!user || !user.email) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || user.email.split('@')[0],
    photoURL: user.photoURL || undefined,
  };
}

export function hasCalendarAccessToken(): boolean {
  return Boolean(cachedAccessToken);
}

export function clearCalendarAccessToken(): void {
  cachedAccessToken = null;
}

export function subscribeGoogleAuthState(
  onChange: (user: GoogleCalendarUser | null, hasToken: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (firebaseUser) => {
    if (!firebaseUser) {
      cachedAccessToken = null;
      onChange(null, false);
      return;
    }
    onChange(mapFirebaseUser(firebaseUser), Boolean(cachedAccessToken));
  });
}

/**
 * Connects to Google via Firebase Auth.
 * - Initial studio sign-in requests ONLY basic Google identity (email/profile) so Google does not
 *   intercept unverified/sensitive scopes with a raw 403 block page before our app can show its
 *   modern Access Restricted screen.
 * - Sensitive Google Calendar scope (`calendar.events`) is requested on demand when `requireCalendarToken`
 *   is true (after the account is already authorized inside the studio).
 */
export async function signInWithGoogleCalendar(options?: {
  forceAccountPicker?: boolean;
  loginHint?: string;
  requireCalendarToken?: boolean;
}): Promise<{
  user: GoogleCalendarUser;
  hasToken: boolean;
}> {
  const provider = new GoogleAuthProvider();
  if (options?.requireCalendarToken) {
    for (const scope of CALENDAR_SCOPES) {
      provider.addScope(scope);
    }
  }

  const shouldPickAccount = Boolean(options?.forceAccountPicker) || !options?.loginHint;
  if (shouldPickAccount) {
    provider.setCustomParameters({
      prompt: 'select_account',
    });
  } else if (options?.loginHint) {
    provider.setCustomParameters({
      login_hint: options.loginHint,
    });
  }

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;
  cachedAccessToken = accessToken;

  const mapped = mapFirebaseUser(result.user);
  if (!mapped) {
    throw new Error('Não foi possível identificar o e-mail da conta Google selecionada.');
  }

  if (options?.requireCalendarToken && !accessToken) {
    throw new CalendarAuthError(
      'Permissão da Google Agenda não retornada. Tente conectar novamente.'
    );
  }

  return {user: mapped, hasToken: Boolean(accessToken)};
}

export async function signOutGoogleCalendar(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatLocalRfc3339(d: Date): string {
  const year = d.getFullYear();
  const month = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const hours = pad2(d.getHours());
  const minutes = pad2(d.getMinutes());
  const seconds = pad2(d.getSeconds());

  // getTimezoneOffset returns minutes behind UTC (e.g., +180 for UTC-03:00)
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = pad2(Math.floor(absMin / 60));
  const offM = pad2(absMin % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offH}:${offM}`;
}

function buildCalendarEventBody(
  appointment: Appointment,
  client: Client | undefined,
  settings: StudioSettings
) {
  const [y, m, d] = appointment.date.split('-').map(Number);
  const [hh, mm] = appointment.time.split(':').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0);
  const endDate = new Date(startDate.getTime() + (appointment.durationMinutes || 45) * 60000);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  const clientName = client?.name || 'Cliente';
  const servicesLabel = appointment.serviceNames.join(' + ') || 'Design de Sobrancelhas';
  const remaining = getRemainingAmount(appointment);

  const summary = `${clientName} - ${servicesLabel}`;
  const location = appointment.locationAddress || settings.defaultAddress || '';

  const descLines = [
    `Cliente: ${clientName}`,
    client?.phone ? `WhatsApp: ${formatPhoneDisplay(client.phone)}` : '',
    `Serviço(s): ${servicesLabel}`,
    `Local: ${appointment.locationType === 'home' ? 'Atendimento a domicílio' : 'Estúdio / Salão'}`,
    appointment.packageName
      ? `Pacote utilizado: ${appointment.packageName}`
      : `Valor total: ${formatCurrency(appointment.totalPrice)}`,
    !appointment.packageName
      ? appointment.depositPaid
        ? `Sinal pago: ${formatCurrency(appointment.depositAmount)} (${appointment.depositPaymentMethod || 'Pago'})`
        : 'Sinal: Não pago'
      : '',
    `Valor restante a receber no dia: ${formatCurrency(remaining)}`,
    appointment.notes ? `Observações: ${appointment.notes}` : '',
  ].filter(Boolean);

  return {
    summary,
    location,
    description: descLines.join('\n'),
    start: {
      dateTime: formatLocalRfc3339(startDate),
      timeZone,
    },
    end: {
      dateTime: formatLocalRfc3339(endDate),
      timeZone,
    },
    extendedProperties: {
      private: {
        juStudioAppointmentId: appointment.id,
      },
    },
  };
}

function getAppointmentTimeBounds(appointment: Appointment): {
  startDate: Date;
  endDate: Date;
} {
  const [y, m, d] = appointment.date.split('-').map(Number);
  const [hh, mm] = appointment.time.split(':').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0);
  const endDate = new Date(startDate.getTime() + (appointment.durationMinutes || 45) * 60000);
  return {startDate, endDate};
}

async function calendarFetch(url: string, init: RequestInit): Promise<Response> {
  if (!cachedAccessToken) {
    throw new CalendarAuthError(
      'Sessão da Google Agenda expirada ou desconectada. Reconecte sua conta Google.'
    );
  }

  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${cachedAccessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new CalendarAuthError(
      'Sua sessão da Google Agenda expirou. Toque em Reconectar para continuar sincronizando.'
    );
  }

  return res;
}

export interface CalendarEventSyncResult {
  eventId: string;
  htmlLink?: string;
  alreadyExisted?: boolean;
}

interface RawGoogleCalendarEvent {
  id?: string;
  status?: string;
  summary?: string;
  htmlLink?: string;
  start?: {dateTime?: string};
}

/**
 * Checks Google Calendar before creating an event so resending pending items never creates duplicates:
 * 1) Exact match by private extended property `juStudioAppointmentId`.
 * 2) Fallback match by exact start minute + matching client/service title (for legacy events).
 */
async function findExistingCalendarEvent(
  appointment: Appointment,
  client: Client | undefined,
  settings: StudioSettings
): Promise<CalendarEventSyncResult | null> {
  // 1. Exact lookup by our private appointment ID tag
  const byIdUrl = `${CALENDAR_API_BASE}?privateExtendedProperty=${encodeURIComponent(
    `juStudioAppointmentId=${appointment.id}`
  )}&showDeleted=false&maxResults=5`;

  const byIdRes = await calendarFetch(byIdUrl, {method: 'GET'});
  if (byIdRes.ok) {
    const data = (await byIdRes.json()) as {items?: RawGoogleCalendarEvent[]};
    const match = (data.items || []).find((item) => item.id && item.status !== 'cancelled');
    if (match?.id) {
      return {eventId: match.id, htmlLink: match.htmlLink, alreadyExisted: true};
    }
  }

  // 2. Fallback lookup in the exact time window for legacy events without extendedProperties
  const {startDate, endDate} = getAppointmentTimeBounds(appointment);
  const windowStart = new Date(startDate.getTime() - 60_000);
  const windowEnd = new Date(endDate.getTime() + 60_000);
  const byWindowUrl = `${CALENDAR_API_BASE}?timeMin=${encodeURIComponent(
    windowStart.toISOString()
  )}&timeMax=${encodeURIComponent(
    windowEnd.toISOString()
  )}&singleEvents=true&showDeleted=false&maxResults=25`;

  const byWindowRes = await calendarFetch(byWindowUrl, {method: 'GET'});
  if (!byWindowRes.ok) return null;

  const windowData = (await byWindowRes.json()) as {items?: RawGoogleCalendarEvent[]};
  const clientName = (client?.name || 'Cliente').trim().toLowerCase();
  const servicesLabel = (appointment.serviceNames.join(' + ') || 'Design de Sobrancelhas')
    .trim()
    .toLowerCase();
  const expectedTitle = `${clientName} - ${servicesLabel}`;
  const legacyPrefix = `${(settings.studioName || 'JU SOBRANCELHAS').trim().toLowerCase()} · `;
  const targetStartMs = startDate.getTime();

  const windowMatch = (windowData.items || []).find((item) => {
    if (!item.id || item.status === 'cancelled' || !item.start?.dateTime) return false;
    const itemStartMs = new Date(item.start.dateTime).getTime();
    if (Math.abs(itemStartMs - targetStartMs) > 60_000) return false;
    const normSummary = (item.summary || '').trim().toLowerCase();
    return (
      normSummary === expectedTitle ||
      normSummary === `${legacyPrefix}${expectedTitle}` ||
      (normSummary.includes(clientName) && normSummary.includes(servicesLabel))
    );
  });

  if (!windowMatch?.id) return null;

  // Stamp extendedProperties on the matched legacy event so future lookups are instant
  try {
    const payload = buildCalendarEventBody(appointment, client, settings);
    await calendarFetch(`${CALENDAR_API_BASE}/${encodeURIComponent(windowMatch.id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  } catch {
    // Linking the existing event ID is still safe even if the tag patch fails
  }

  return {
    eventId: windowMatch.id,
    htmlLink: windowMatch.htmlLink,
    alreadyExisted: true,
  };
}

export async function createGoogleCalendarEvent(
  appointment: Appointment,
  client: Client | undefined,
  settings: StudioSettings
): Promise<CalendarEventSyncResult> {
  // Always verify on Google Calendar first to guarantee zero duplicates
  const existing = await findExistingCalendarEvent(appointment, client, settings);
  if (existing) {
    return existing;
  }

  const payload = buildCalendarEventBody(appointment, client, settings);
  const res = await calendarFetch(CALENDAR_API_BASE, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro ao criar evento na Google Agenda (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {id?: string; htmlLink?: string};
  if (!data.id) {
    throw new Error('Google Agenda não retornou o identificador do evento criado.');
  }
  return {
    eventId: data.id,
    htmlLink: data.htmlLink,
    alreadyExisted: false,
  };
}

export async function updateGoogleCalendarEvent(
  eventId: string,
  appointment: Appointment,
  client: Client | undefined,
  settings: StudioSettings
): Promise<CalendarEventSyncResult> {
  const payload = buildCalendarEventBody(appointment, client, settings);
  const res = await calendarFetch(`${CALENDAR_API_BASE}/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

  // If the event was manually deleted in Google Calendar, recreate it cleanly
  if (res.status === 404 || res.status === 410) {
    return createGoogleCalendarEvent(appointment, client, settings);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro ao atualizar evento na Google Agenda (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {id?: string; htmlLink?: string};
  return {
    eventId: data.id || eventId,
    htmlLink: data.htmlLink,
  };
}

export async function deleteGoogleCalendarEvent(eventId: string): Promise<void> {
  const res = await calendarFetch(`${CALENDAR_API_BASE}/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });

  // 204 No Content = deleted; 404 / 410 = already deleted on Google Calendar
  if (res.status === 204 || res.status === 404 || res.status === 410 || res.ok) {
    return;
  }

  const errText = await res.text().catch(() => '');
  throw new Error(`Erro ao excluir evento na Google Agenda (${res.status}): ${errText}`);
}
