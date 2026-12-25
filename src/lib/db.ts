import type {Client, StudioState} from '../types';
import {createDefaultSettings, createEmptyState} from './seedData';

const DB_NAME = 'ju_sobrancelhas_db';
const DB_VERSION = 1;
const STORE_NAME = 'studio_store';
const STATE_KEY = 'studio_state_v1';
const LS_FALLBACK_KEY = 'ju_sobrancelhas_state_v1';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB não suportado'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function normalizeClient(raw: Client): Client {
  return {
    ...raw,
    anamnesis: raw.anamnesis || {},
    gallery: Array.isArray(raw.gallery) ? raw.gallery : [],
    packages: Array.isArray(raw.packages) ? raw.packages : [],
    loyaltyRedemptions: typeof raw.loyaltyRedemptions === 'number' ? raw.loyaltyRedemptions : 0,
  };
}

function normalizeState(raw: unknown): StudioState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<StudioState>;
  if (!Array.isArray(candidate.clients) || !Array.isArray(candidate.appointments)) {
    return null;
  }
  const defaults = createDefaultSettings();
  return {
    version: '1.1.0',
    clients: candidate.clients.map(normalizeClient),
    appointments: candidate.appointments,
    expenses: Array.isArray(candidate.expenses) ? candidate.expenses : [],
    settings: {
      ...defaults,
      ...(candidate.settings || {}),
      services:
        candidate.settings?.services && candidate.settings.services.length > 0
          ? candidate.settings.services
          : defaults.services,
      packagesEnabled:
        typeof candidate.settings?.packagesEnabled === 'boolean'
          ? candidate.settings.packagesEnabled
          : defaults.packagesEnabled,
      packageTemplates: Array.isArray(candidate.settings?.packageTemplates)
        ? candidate.settings.packageTemplates
        : defaults.packageTemplates,
      scheduleEnabled:
        typeof candidate.settings?.scheduleEnabled === 'boolean'
          ? candidate.settings.scheduleEnabled
          : defaults.scheduleEnabled,
      workingDays: Array.isArray(candidate.settings?.workingDays)
        ? Array.from(
            new Set(
              candidate.settings.workingDays.filter(
                (d): d is number => typeof d === 'number' && d >= 0 && d <= 6
              )
            )
          ).sort((a, b) => a - b)
        : defaults.workingDays,
      workingHours:
        Array.isArray(candidate.settings?.workingHours) &&
        candidate.settings.workingHours.length > 0
          ? candidate.settings.workingHours
              .filter(
                (r): r is {id: string; start: string; end: string} =>
                  Boolean(r) &&
                  typeof r.start === 'string' &&
                  typeof r.end === 'string' &&
                  /^\d{2}:\d{2}$/.test(r.start) &&
                  /^\d{2}:\d{2}$/.test(r.end) &&
                  r.start < r.end
              )
              .map((r, idx) => ({
                id: r.id || `shift_${idx}`,
                start: r.start,
                end: r.end,
              }))
              .sort((a, b) => a.start.localeCompare(b.start))
          : defaults.workingHours,
      workingHoursByDay: (() => {
        const rawByDay = candidate.settings?.workingHoursByDay;
        if (!rawByDay || typeof rawByDay !== 'object') return {};
        const cleaned: Record<number, {id: string; start: string; end: string}[]> = {};
        for (const [k, list] of Object.entries(rawByDay)) {
          const dayNum = Number(k);
          if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6 || !Array.isArray(list)) {
            continue;
          }
          const valid = list
            .filter(
              (r): r is {id: string; start: string; end: string} =>
                Boolean(r) &&
                typeof r.start === 'string' &&
                typeof r.end === 'string' &&
                /^\d{2}:\d{2}$/.test(r.start) &&
                /^\d{2}:\d{2}$/.test(r.end) &&
                r.start < r.end
            )
            .map((r, idx) => ({
              id: r.id || `shift_d${dayNum}_${idx}`,
              start: r.start,
              end: r.end,
            }))
            .sort((a, b) => a.start.localeCompare(b.start));
          if (valid.length > 0) {
            cleaned[dayNum] = valid;
          }
        }
        return cleaned;
      })(),
      bufferMinutes:
        typeof candidate.settings?.bufferMinutes === 'number' &&
        candidate.settings.bufferMinutes >= 0 &&
        candidate.settings.bufferMinutes <= 60
          ? Math.round(candidate.settings.bufferMinutes)
          : defaults.bufferMinutes,
      paymentMethods:
        candidate.settings?.paymentMethods && candidate.settings.paymentMethods.length > 0
          ? candidate.settings.paymentMethods
          : defaults.paymentMethods,
      expenseCategories:
        candidate.settings?.expenseCategories && candidate.settings.expenseCategories.length > 0
          ? candidate.settings.expenseCategories
          : defaults.expenseCategories,
      loyaltyEnabled:
        typeof candidate.settings?.loyaltyEnabled === 'boolean'
          ? candidate.settings.loyaltyEnabled
          : defaults.loyaltyEnabled,
      loyaltyGoal:
        typeof candidate.settings?.loyaltyGoal === 'number' && candidate.settings.loyaltyGoal >= 1
          ? candidate.settings.loyaltyGoal
          : defaults.loyaltyGoal,
      loyaltyRewardLabel:
        candidate.settings?.loyaltyRewardLabel || defaults.loyaltyRewardLabel,
      anamnesisQuestions:
        candidate.settings?.anamnesisQuestions ?? defaults.anamnesisQuestions,
      whatsappTemplates:
        candidate.settings?.whatsappTemplates ?? defaults.whatsappTemplates,
    },
  };
}

export async function loadStudioState(): Promise<StudioState> {
  try {
    const db = await openDB();
    const stored = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const normalized = normalizeState(stored);
    if (normalized) return normalized;
  } catch {
    // Fallback to localStorage below
  }

  try {
    const lsRaw = localStorage.getItem(LS_FALLBACK_KEY);
    if (lsRaw) {
      const parsed = JSON.parse(lsRaw);
      const normalized = normalizeState(parsed);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore parse error and use seed
  }

  const initial = createEmptyState();
  await saveStudioState(initial);
  return initial;
}

export async function saveStudioState(state: StudioState): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage if IndexedDB fails
  }

  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded in localStorage is expected when many high-res photos exist; IndexedDB holds full data.
  }
}

export function validateBackupJson(jsonString: string): StudioState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Arquivo JSON inválido.');
  }
  const normalized = normalizeState(parsed);
  if (!normalized) {
    throw new Error('Estrutura de backup incompatível com JU SOBRANCELHAS.');
  }
  return normalized;
}
