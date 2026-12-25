import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type {
  Appointment,
  BeforeAfterPhoto,
  Client,
  Expense,
  GoogleCalendarUser,
  StudioSettings,
  StudioState,
} from '../types';
import {db, handleFirestoreError, OperationType} from './firebase';
import {normalizeClient, normalizeStudioSettings} from './db';

const SCHEMA_VERSION = '1.4.0';
const PRE_CLOUD_BACKUP_KEY = 'ju_sobrancelhas_pre_cloud_backup_v1';

// Size guards aligned verbatim with firebase-blueprint.json & firestore.rules
const MAX_SETTINGS_IMAGE_CHARS = 180_000;
const MAX_CLIENT_AVATAR_CHARS = 180_000;
const MAX_GALLERY_IMAGE_CHARS = 320_000;
const MAX_BATCH_OPS = 380;

export type CloudSyncStatus = 'offline' | 'connecting' | 'syncing' | 'synced' | 'error';

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function optionalString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeDateKey(val: unknown): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeTimeKey(val: unknown): string {
  if (typeof val === 'string' && /^\d{2}:\d{2}$/.test(val)) return val;
  return '14:00';
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    // Preserve Firestore FieldValue / Timestamp sentinels untouched
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Re-compresses oversized base64 data URLs via offscreen canvas so cloud documents
 * stay fast, quota-friendly, and strictly below Firestore 1MB / rule limits.
 */
async function shrinkImageUrlForCloud(
  url: string | undefined,
  maxChars: number,
  initialMaxDim = 800
): Promise<string | undefined> {
  if (!url) return undefined;
  if (url.length <= maxChars) return url;
  if (!url.startsWith('data:image/') || typeof document === 'undefined') {
    return url.length <= maxChars ? url : undefined;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(undefined);
    img.onload = () => {
      const attempts: Array<{dim: number; quality: number}> = [
        {dim: initialMaxDim, quality: 0.72},
        {dim: Math.round(initialMaxDim * 0.75), quality: 0.62},
        {dim: Math.round(initialMaxDim * 0.55), quality: 0.52},
        {dim: 360, quality: 0.45},
      ];
      for (const attempt of attempts) {
        let {width, height} = img;
        if (width > attempt.dim || height > attempt.dim) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * attempt.dim) / width));
            width = attempt.dim;
          } else {
            width = Math.max(1, Math.round((width * attempt.dim) / height));
            height = attempt.dim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', attempt.quality);
        if (compressed.length <= maxChars) {
          resolve(compressed);
          return;
        }
      }
      resolve(undefined);
    };
    img.src = url;
  });
}

async function sanitizeSettingsForCloud(settings: StudioSettings): Promise<StudioSettings> {
  const normalized = normalizeStudioSettings(settings);
  const [profilePhotoUrl, bannerPhotoUrl, backgroundPhotoUrl] = await Promise.all([
    shrinkImageUrlForCloud(normalized.profilePhotoUrl, MAX_SETTINGS_IMAGE_CHARS, 480),
    shrinkImageUrlForCloud(normalized.bannerPhotoUrl, MAX_SETTINGS_IMAGE_CHARS, 900),
    shrinkImageUrlForCloud(normalized.backgroundPhotoUrl, MAX_SETTINGS_IMAGE_CHARS, 900),
  ]);

  return stripUndefinedDeep({
    ...normalized,
    profilePhotoUrl: profilePhotoUrl || '',
    bannerPhotoUrl: bannerPhotoUrl || '',
    backgroundPhotoUrl: backgroundPhotoUrl || '',
  });
}

function buildUserStudioCreateDoc(
  uid: string,
  user: GoogleCalendarUser,
  settings: StudioSettings,
  migratedAt?: string
): DocumentData {
  const docData: Record<string, unknown> = {
    ownerId: uid,
    email: clampString(user.email, 200),
    displayName: clampString(user.displayName || user.email, 120),
    schemaVersion: SCHEMA_VERSION,
    settings,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (migratedAt) {
    docData.migratedAt = clampString(migratedAt, 40);
  }
  return docData;
}

function buildUserStudioUpdateDoc(
  user: GoogleCalendarUser,
  settings: StudioSettings,
  migratedAt?: string
): DocumentData {
  const docData: Record<string, unknown> = {
    email: clampString(user.email, 200),
    displayName: clampString(user.displayName || user.email, 120),
    schemaVersion: SCHEMA_VERSION,
    settings,
    updatedAt: serverTimestamp(),
  };
  if (migratedAt) {
    docData.migratedAt = clampString(migratedAt, 40);
  }
  return docData;
}

async function buildClientCreateDoc(uid: string, client: Client): Promise<DocumentData> {
  const safeId = sanitizeId(client.id, 'cli');
  const photoUrl = await shrinkImageUrlForCloud(client.photoUrl, MAX_CLIENT_AVATAR_CHARS, 420);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    id: safeId,
    name: clampString(client.name || 'Cliente', 120) || 'Cliente',
    phone: clampString(client.phone || '', 30),
    firstBookingAnswer:
      client.firstBookingAnswer === 'yes' || client.firstBookingAnswer === 'no'
        ? client.firstBookingAnswer
        : null,
    anamnesis: stripUndefinedDeep(client.anamnesis || {}),
    packages: stripUndefinedDeep((client.packages || []).slice(0, 50)),
    loyaltyRedemptions: clampNumber(client.loyaltyRedemptions, 0, 10000, 0),
    localCreatedAt: clampString(client.createdAt || new Date().toISOString(), 40),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const instagram = optionalString(client.instagram, 80);
  if (instagram) payload.instagram = instagram;
  const address = optionalString(client.address, 300);
  if (address) payload.address = address;
  if (photoUrl) payload.photoUrl = photoUrl;
  const notes = optionalString(client.notes, 2000);
  if (notes) payload.notes = notes;

  return payload;
}

async function buildClientUpdateDoc(client: Client): Promise<DocumentData> {
  const photoUrl = await shrinkImageUrlForCloud(client.photoUrl, MAX_CLIENT_AVATAR_CHARS, 420);
  const instagram = optionalString(client.instagram, 80);
  const address = optionalString(client.address, 300);
  const notes = optionalString(client.notes, 2000);

  return {
    name: clampString(client.name || 'Cliente', 120) || 'Cliente',
    phone: clampString(client.phone || '', 30),
    instagram: instagram ?? deleteField(),
    address: address ?? deleteField(),
    photoUrl: photoUrl ?? deleteField(),
    firstBookingAnswer:
      client.firstBookingAnswer === 'yes' || client.firstBookingAnswer === 'no'
        ? client.firstBookingAnswer
        : null,
    anamnesis: stripUndefinedDeep(client.anamnesis || {}),
    packages: stripUndefinedDeep((client.packages || []).slice(0, 50)),
    loyaltyRedemptions: clampNumber(client.loyaltyRedemptions, 0, 10000, 0),
    notes: notes ?? deleteField(),
    localCreatedAt: clampString(client.createdAt || new Date().toISOString(), 40),
    updatedAt: serverTimestamp(),
  };
}

async function buildGalleryPhotoCreateDoc(
  uid: string,
  clientId: string,
  photo: BeforeAfterPhoto
): Promise<DocumentData> {
  const safeId = sanitizeId(photo.id, 'pho');
  const safeClientId = sanitizeId(clientId, 'cli');
  const [beforeUrl, afterUrl] = await Promise.all([
    shrinkImageUrlForCloud(photo.beforeUrl, MAX_GALLERY_IMAGE_CHARS, 800),
    shrinkImageUrlForCloud(photo.afterUrl, MAX_GALLERY_IMAGE_CHARS, 800),
  ]);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    id: safeId,
    clientId: safeClientId,
    date: clampString(photo.date || sanitizeDateKey(undefined), 20),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const appointmentId = optionalString(photo.appointmentId, 128);
  if (appointmentId) payload.appointmentId = appointmentId;
  const serviceName = optionalString(photo.serviceName, 160);
  if (serviceName) payload.serviceName = serviceName;
  if (beforeUrl) payload.beforeUrl = beforeUrl;
  if (afterUrl) payload.afterUrl = afterUrl;
  const notes = optionalString(photo.notes, 1000);
  if (notes) payload.notes = notes;

  return payload;
}

function buildAppointmentCreateDoc(uid: string, apt: Appointment): DocumentData {
  const safeId = sanitizeId(apt.id, 'apt');
  const safeClientId = sanitizeId(apt.clientId, 'cli');
  const status =
    apt.status === 'completed' || apt.status === 'cancelled' ? apt.status : 'scheduled';

  const payload: Record<string, unknown> = {
    ownerId: uid,
    id: safeId,
    clientId: safeClientId,
    serviceIds: (apt.serviceIds || []).slice(0, 20).map((s) => clampString(s, 128)),
    serviceNames: (apt.serviceNames || []).slice(0, 20).map((s) => clampString(s, 120)),
    durationMinutes: clampNumber(apt.durationMinutes, 5, 720, 45),
    date: sanitizeDateKey(apt.date),
    time: sanitizeTimeKey(apt.time),
    locationType: apt.locationType === 'home' ? 'home' : 'salon',
    locationAddress: clampString(apt.locationAddress || '', 300),
    totalPrice: clampNumber(apt.totalPrice, 0, 1_000_000, 0),
    depositPaid: Boolean(apt.depositPaid),
    depositAmount: clampNumber(apt.depositAmount, 0, 1_000_000, 0),
    status,
    rescheduleHistory: stripUndefinedDeep((apt.rescheduleHistory || []).slice(0, 50)),
    localCreatedAt: clampString(apt.createdAt || new Date().toISOString(), 40),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const depositPaymentMethod = optionalString(apt.depositPaymentMethod, 60);
  if (depositPaymentMethod) payload.depositPaymentMethod = depositPaymentMethod;
  const depositPaidAt = optionalString(apt.depositPaidAt, 40);
  if (depositPaidAt) payload.depositPaidAt = depositPaidAt;
  const packageId = optionalString(apt.packageId, 128);
  if (packageId) payload.packageId = packageId;
  const packageName = optionalString(apt.packageName, 120);
  if (packageName) payload.packageName = packageName;
  if (apt.cancellation) payload.cancellation = stripUndefinedDeep(apt.cancellation);
  if (apt.completion) payload.completion = stripUndefinedDeep(apt.completion);
  const notes = optionalString(apt.notes, 2000);
  if (notes) payload.notes = notes;
  const gcalId = optionalString(apt.googleCalendarEventId, 256);
  if (gcalId) payload.googleCalendarEventId = gcalId;
  const gcalLink = optionalString(apt.googleCalendarEventLink, 500);
  if (gcalLink) payload.googleCalendarEventLink = gcalLink;

  return payload;
}

function buildAppointmentUpdateDoc(apt: Appointment): DocumentData {
  const status =
    apt.status === 'completed' || apt.status === 'cancelled' ? apt.status : 'scheduled';
  return {
    clientId: sanitizeId(apt.clientId, 'cli'),
    serviceIds: (apt.serviceIds || []).slice(0, 20).map((s) => clampString(s, 128)),
    serviceNames: (apt.serviceNames || []).slice(0, 20).map((s) => clampString(s, 120)),
    durationMinutes: clampNumber(apt.durationMinutes, 5, 720, 45),
    date: sanitizeDateKey(apt.date),
    time: sanitizeTimeKey(apt.time),
    locationType: apt.locationType === 'home' ? 'home' : 'salon',
    locationAddress: clampString(apt.locationAddress || '', 300),
    totalPrice: clampNumber(apt.totalPrice, 0, 1_000_000, 0),
    depositPaid: Boolean(apt.depositPaid),
    depositAmount: clampNumber(apt.depositAmount, 0, 1_000_000, 0),
    depositPaymentMethod: optionalString(apt.depositPaymentMethod, 60) ?? deleteField(),
    depositPaidAt: optionalString(apt.depositPaidAt, 40) ?? deleteField(),
    packageId: optionalString(apt.packageId, 128) ?? deleteField(),
    packageName: optionalString(apt.packageName, 120) ?? deleteField(),
    status,
    rescheduleHistory: stripUndefinedDeep((apt.rescheduleHistory || []).slice(0, 50)),
    cancellation: apt.cancellation ? stripUndefinedDeep(apt.cancellation) : deleteField(),
    completion: apt.completion ? stripUndefinedDeep(apt.completion) : deleteField(),
    notes: optionalString(apt.notes, 2000) ?? deleteField(),
    googleCalendarEventId: optionalString(apt.googleCalendarEventId, 256) ?? deleteField(),
    googleCalendarEventLink: optionalString(apt.googleCalendarEventLink, 500) ?? deleteField(),
    localCreatedAt: clampString(apt.createdAt || new Date().toISOString(), 40),
    updatedAt: serverTimestamp(),
  };
}

function buildExpenseCreateDoc(uid: string, expense: Expense): DocumentData {
  const safeId = sanitizeId(expense.id, 'exp');
  const payload: Record<string, unknown> = {
    ownerId: uid,
    id: safeId,
    description: clampString(expense.description || 'Despesa', 200) || 'Despesa',
    category: clampString(expense.category || 'Outros', 80) || 'Outros',
    amount: clampNumber(expense.amount, 0, 1_000_000, 0),
    date: sanitizeDateKey(expense.date),
    paymentMethod: clampString(expense.paymentMethod || 'Pix', 60) || 'Pix',
    localCreatedAt: clampString(expense.createdAt || new Date().toISOString(), 40),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const notes = optionalString(expense.notes, 1000);
  if (notes) payload.notes = notes;
  return payload;
}

function mapDocToClient(data: DocumentData, galleryPhotos: BeforeAfterPhoto[]): Client {
  return normalizeClient({
    id: String(data.id || ''),
    name: String(data.name || 'Cliente'),
    phone: String(data.phone || ''),
    instagram: typeof data.instagram === 'string' ? data.instagram : undefined,
    address: typeof data.address === 'string' ? data.address : undefined,
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
    firstBookingAnswer:
      data.firstBookingAnswer === 'yes' || data.firstBookingAnswer === 'no'
        ? data.firstBookingAnswer
        : null,
    anamnesis: (data.anamnesis as Client['anamnesis']) || {},
    gallery: galleryPhotos,
    packages: Array.isArray(data.packages) ? (data.packages as Client['packages']) : [],
    loyaltyRedemptions:
      typeof data.loyaltyRedemptions === 'number' ? data.loyaltyRedemptions : 0,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt:
      typeof data.localCreatedAt === 'string' ? data.localCreatedAt : new Date().toISOString(),
  });
}

function mapDocToGalleryPhoto(data: DocumentData): {clientId: string; photo: BeforeAfterPhoto} {
  return {
    clientId: String(data.clientId || ''),
    photo: {
      id: String(data.id || ''),
      appointmentId: typeof data.appointmentId === 'string' ? data.appointmentId : undefined,
      date: String(data.date || ''),
      serviceName: typeof data.serviceName === 'string' ? data.serviceName : undefined,
      beforeUrl: typeof data.beforeUrl === 'string' ? data.beforeUrl : undefined,
      afterUrl: typeof data.afterUrl === 'string' ? data.afterUrl : undefined,
      notes: typeof data.notes === 'string' ? data.notes : undefined,
    },
  };
}

function mapDocToAppointment(data: DocumentData): Appointment {
  return {
    id: String(data.id || ''),
    clientId: String(data.clientId || ''),
    serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds : [],
    serviceNames: Array.isArray(data.serviceNames) ? data.serviceNames : [],
    durationMinutes: typeof data.durationMinutes === 'number' ? data.durationMinutes : 45,
    date: String(data.date || ''),
    time: String(data.time || '14:00'),
    locationType: data.locationType === 'home' ? 'home' : 'salon',
    locationAddress: String(data.locationAddress || ''),
    totalPrice: typeof data.totalPrice === 'number' ? data.totalPrice : 0,
    depositPaid: Boolean(data.depositPaid),
    depositAmount: typeof data.depositAmount === 'number' ? data.depositAmount : 0,
    depositPaymentMethod:
      typeof data.depositPaymentMethod === 'string' ? data.depositPaymentMethod : undefined,
    depositPaidAt: typeof data.depositPaidAt === 'string' ? data.depositPaidAt : undefined,
    packageId: typeof data.packageId === 'string' ? data.packageId : undefined,
    packageName: typeof data.packageName === 'string' ? data.packageName : undefined,
    status:
      data.status === 'completed' || data.status === 'cancelled' ? data.status : 'scheduled',
    rescheduleHistory: Array.isArray(data.rescheduleHistory) ? data.rescheduleHistory : [],
    cancellation: data.cancellation as Appointment['cancellation'],
    completion: data.completion as Appointment['completion'],
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    googleCalendarEventId:
      typeof data.googleCalendarEventId === 'string' ? data.googleCalendarEventId : undefined,
    googleCalendarEventLink:
      typeof data.googleCalendarEventLink === 'string' ? data.googleCalendarEventLink : undefined,
    createdAt:
      typeof data.localCreatedAt === 'string' ? data.localCreatedAt : new Date().toISOString(),
  };
}

function mapDocToExpense(data: DocumentData): Expense {
  return {
    id: String(data.id || ''),
    description: String(data.description || ''),
    category: String(data.category || ''),
    amount: typeof data.amount === 'number' ? data.amount : 0,
    date: String(data.date || ''),
    paymentMethod: String(data.paymentMethod || ''),
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt:
      typeof data.localCreatedAt === 'string' ? data.localCreatedAt : new Date().toISOString(),
  };
}

async function commitBatchedWrites(
  ops: Array<{ref: ReturnType<typeof doc>; data: DocumentData}>
): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}

async function commitBatchedDeletes(refs: Array<ReturnType<typeof doc>>): Promise<void> {
  for (let i = 0; i < refs.length; i += MAX_BATCH_OPS) {
    const chunk = refs.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

function savePreCloudSafetyBackup(localState: StudioState): void {
  try {
    const hasRecords =
      localState.clients.length > 0 ||
      localState.appointments.length > 0 ||
      localState.expenses.length > 0;
    if (!hasRecords) return;
    localStorage.setItem(PRE_CLOUD_BACKUP_KEY, JSON.stringify(localState));
  } catch {
    // Ignore storage quota errors for optional local safety backup
  }
}

async function uploadSubcollectionsFromState(uid: string, state: StudioState): Promise<void> {
  const clientOps: Array<{ref: ReturnType<typeof doc>; data: DocumentData}> = [];
  const photoOps: Array<{ref: ReturnType<typeof doc>; data: DocumentData}> = [];

  for (const client of state.clients) {
    const safeClientId = sanitizeId(client.id, 'cli');
    const clientPayload = await buildClientCreateDoc(uid, {...client, id: safeClientId});
    clientOps.push({
      ref: doc(db, 'users', uid, 'clients', safeClientId),
      data: clientPayload,
    });

    for (const photo of client.gallery || []) {
      const safePhotoId = sanitizeId(photo.id, 'pho');
      const photoPayload = await buildGalleryPhotoCreateDoc(uid, safeClientId, {
        ...photo,
        id: safePhotoId,
      });
      photoOps.push({
        ref: doc(db, 'users', uid, 'galleryPhotos', safePhotoId),
        data: photoPayload,
      });
    }
  }

  const appointmentOps: Array<{ref: ReturnType<typeof doc>; data: DocumentData}> =
    state.appointments.map((apt) => {
      const safeId = sanitizeId(apt.id, 'apt');
      return {
        ref: doc(db, 'users', uid, 'appointments', safeId),
        data: buildAppointmentCreateDoc(uid, {...apt, id: safeId}),
      };
    });

  const expenseOps: Array<{ref: ReturnType<typeof doc>; data: DocumentData}> = state.expenses.map(
    (exp) => {
      const safeId = sanitizeId(exp.id, 'exp');
      return {
        ref: doc(db, 'users', uid, 'expenses', safeId),
        data: buildExpenseCreateDoc(uid, {...exp, id: safeId}),
      };
    }
  );

  // Clients first, then photos/appointments/expenses
  if (clientOps.length > 0) await commitBatchedWrites(clientOps);
  const restOps = [...photoOps, ...appointmentOps, ...expenseOps];
  if (restOps.length > 0) await commitBatchedWrites(restOps);
}

/**
 * Ensures the root `/users/{uid}` document exists and safely migrates local device data
 * on first sign-in when the cloud studio has no records yet.
 */
export async function bootstrapUserCloudStudio(
  user: GoogleCalendarUser,
  localState: StudioState
): Promise<{migratedFromLocal: boolean; migratedItems: number}> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const localRecordCount =
    localState.clients.length + localState.appointments.length + localState.expenses.length;

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!userSnap.exists()) {
    const cleanSettings = await sanitizeSettingsForCloud(localState.settings);
    const nowIso = localRecordCount > 0 ? new Date().toISOString() : undefined;
    try {
      await setDoc(userRef, buildUserStudioCreateDoc(uid, user, cleanSettings, nowIso));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    if (localRecordCount > 0) {
      try {
        await uploadSubcollectionsFromState(uid, localState);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${userPath}/migration`);
      }
      return {migratedFromLocal: true, migratedItems: localRecordCount};
    }
    return {migratedFromLocal: false, migratedItems: 0};
  }

  // Cloud root exists — check if cloud collections are still completely empty while local device has records
  if (localRecordCount > 0) {
    try {
      const [cSnap, aSnap, eSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'clients'), where('ownerId', '==', uid), limit(1))),
        getDocs(
          query(collection(db, 'users', uid, 'appointments'), where('ownerId', '==', uid), limit(1))
        ),
        getDocs(query(collection(db, 'users', uid, 'expenses'), where('ownerId', '==', uid), limit(1))),
      ]);

      const cloudIsEmpty = cSnap.empty && aSnap.empty && eSnap.empty;
      if (cloudIsEmpty) {
        const cleanSettings = await sanitizeSettingsForCloud(localState.settings);
        await updateDoc(
          userRef,
          buildUserStudioUpdateDoc(user, cleanSettings, new Date().toISOString())
        );
        await uploadSubcollectionsFromState(uid, localState);
        return {migratedFromLocal: true, migratedItems: localRecordCount};
      }
      // Cloud already has data — keep a local safety snapshot before syncing cloud down
      savePreCloudSafetyBackup(localState);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `${userPath}/bootstrapCheck`);
    }
  }

  return {migratedFromLocal: false, migratedItems: 0};
}

/**
 * Attaches real-time scoped `onSnapshot` listeners across all 5 studio paths and emits
 * the assembled `StudioState` whenever any device saves a change.
 */
export function subscribeCloudStudio(
  uid: string,
  fallbackSettings: StudioSettings,
  onState: (nextState: StudioState) => void,
  onError: (err: Error) => void
): () => void {
  let settingsData: StudioSettings = normalizeStudioSettings(fallbackSettings);
  let rawClients: DocumentData[] = [];
  let rawPhotos: Array<{clientId: string; photo: BeforeAfterPhoto}> = [];
  let appointmentsData: Appointment[] = [];
  let expensesData: Expense[] = [];

  const ready = {
    user: false,
    clients: false,
    photos: false,
    appointments: false,
    expenses: false,
  };

  const emitIfReady = () => {
    if (
      !ready.user ||
      !ready.clients ||
      !ready.photos ||
      !ready.appointments ||
      !ready.expenses
    ) {
      return;
    }

    const photosByClient = new Map<string, BeforeAfterPhoto[]>();
    for (const item of rawPhotos) {
      const list = photosByClient.get(item.clientId) || [];
      list.push(item.photo);
      photosByClient.set(item.clientId, list);
    }
    for (const list of photosByClient.values()) {
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }

    const clients: Client[] = rawClients
      .map((data) => mapDocToClient(data, photosByClient.get(String(data.id || '')) || []))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const appointments = [...appointmentsData].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    const expenses = [...expensesData].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    onState({
      version: '1.1.0',
      clients,
      appointments,
      expenses,
      settings: settingsData,
    });
  };

  const handleListenerError = (op: OperationType, path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubUser = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data?.settings && typeof data.settings === 'object') {
          settingsData = normalizeStudioSettings(data.settings as Partial<StudioSettings>);
        }
      }
      ready.user = true;
      emitIfReady();
    },
    handleListenerError(OperationType.GET, `users/${uid}`)
  );

  const unsubClients = onSnapshot(
    query(collection(db, 'users', uid, 'clients'), where('ownerId', '==', uid), limit(1000)),
    (snap) => {
      rawClients = snap.docs.map((d) => d.data());
      ready.clients = true;
      emitIfReady();
    },
    handleListenerError(OperationType.LIST, `users/${uid}/clients`)
  );

  const unsubPhotos = onSnapshot(
    query(collection(db, 'users', uid, 'galleryPhotos'), where('ownerId', '==', uid), limit(1000)),
    (snap) => {
      rawPhotos = snap.docs.map((d) => mapDocToGalleryPhoto(d.data()));
      ready.photos = true;
      emitIfReady();
    },
    handleListenerError(OperationType.LIST, `users/${uid}/galleryPhotos`)
  );

  const unsubAppointments = onSnapshot(
    query(collection(db, 'users', uid, 'appointments'), where('ownerId', '==', uid), limit(2000)),
    (snap) => {
      appointmentsData = snap.docs.map((d) => mapDocToAppointment(d.data()));
      ready.appointments = true;
      emitIfReady();
    },
    handleListenerError(OperationType.LIST, `users/${uid}/appointments`)
  );

  const unsubExpenses = onSnapshot(
    query(collection(db, 'users', uid, 'expenses'), where('ownerId', '==', uid), limit(1000)),
    (snap) => {
      expensesData = snap.docs.map((d) => mapDocToExpense(d.data()));
      ready.expenses = true;
      emitIfReady();
    },
    handleListenerError(OperationType.LIST, `users/${uid}/expenses`)
  );

  return () => {
    unsubUser();
    unsubClients();
    unsubPhotos();
    unsubAppointments();
    unsubExpenses();
  };
}

// ---------------------------------------------------------------------------
// Targeted Single-Document Cloud Writers (Quota-Efficient)
// ---------------------------------------------------------------------------

export async function saveSettingsToCloud(
  user: GoogleCalendarUser,
  settings: StudioSettings
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const cleanSettings = await sanitizeSettingsForCloud(settings);
  try {
    await updateDoc(ref, buildUserStudioUpdateDoc(user, cleanSettings));
  } catch (err) {
    const code = (err as {code?: string})?.code;
    if (code === 'not-found') {
      try {
        await setDoc(ref, buildUserStudioCreateDoc(user.uid, user, cleanSettings));
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveClientToCloud(
  uid: string,
  client: Client,
  isEdit: boolean
): Promise<void> {
  const safeId = sanitizeId(client.id, 'cli');
  const path = `users/${uid}/clients/${safeId}`;
  const ref = doc(db, 'users', uid, 'clients', safeId);

  if (isEdit) {
    try {
      const updatePayload = await buildClientUpdateDoc(client);
      await updateDoc(ref, updatePayload);
      return;
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code !== 'not-found') {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const createPayload = await buildClientCreateDoc(uid, {...client, id: safeId});
    await setDoc(ref, createPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteClientFromCloud(
  uid: string,
  clientId: string,
  galleryPhotoIds: string[]
): Promise<void> {
  const safeId = sanitizeId(clientId, 'cli');
  const path = `users/${uid}/clients/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'clients', safeId));
    for (const photoId of galleryPhotoIds) {
      const safePhotoId = sanitizeId(photoId, 'pho');
      batch.delete(doc(db, 'users', uid, 'galleryPhotos', safePhotoId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveGalleryPhotoToCloud(
  uid: string,
  clientId: string,
  photo: BeforeAfterPhoto
): Promise<void> {
  const safeId = sanitizeId(photo.id, 'pho');
  const path = `users/${uid}/galleryPhotos/${safeId}`;
  try {
    const payload = await buildGalleryPhotoCreateDoc(uid, clientId, {...photo, id: safeId});
    await setDoc(doc(db, 'users', uid, 'galleryPhotos', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteGalleryPhotoFromCloud(uid: string, photoId: string): Promise<void> {
  const safeId = sanitizeId(photoId, 'pho');
  const path = `users/${uid}/galleryPhotos/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'galleryPhotos', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveAppointmentToCloud(
  uid: string,
  apt: Appointment,
  isEdit: boolean
): Promise<void> {
  const safeId = sanitizeId(apt.id, 'apt');
  const path = `users/${uid}/appointments/${safeId}`;
  const ref = doc(db, 'users', uid, 'appointments', safeId);

  if (isEdit) {
    try {
      await updateDoc(ref, buildAppointmentUpdateDoc(apt));
      return;
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code !== 'not-found') {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await setDoc(ref, buildAppointmentCreateDoc(uid, {...apt, id: safeId}));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function patchAppointmentCalendarLinkInCloud(
  uid: string,
  appointmentId: string,
  eventId?: string,
  htmlLink?: string
): Promise<void> {
  const safeId = sanitizeId(appointmentId, 'apt');
  const path = `users/${uid}/appointments/${safeId}`;
  const ref = doc(db, 'users', uid, 'appointments', safeId);
  try {
    await updateDoc(ref, {
      googleCalendarEventId: optionalString(eventId, 256) ?? deleteField(),
      googleCalendarEventLink: optionalString(htmlLink, 500) ?? deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeServiceInCloud(
  uid: string,
  updatedApt: Appointment,
  updatedClient?: Client,
  beforeAfterPhoto?: BeforeAfterPhoto
): Promise<void> {
  const safeAptId = sanitizeId(updatedApt.id, 'apt');
  const path = `users/${uid}/appointments/${safeAptId}`;
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'users', uid, 'appointments', safeAptId),
      buildAppointmentUpdateDoc(updatedApt)
    );
    if (updatedClient) {
      const safeClientId = sanitizeId(updatedClient.id, 'cli');
      const clientUpdate = await buildClientUpdateDoc(updatedClient);
      batch.update(doc(db, 'users', uid, 'clients', safeClientId), clientUpdate);

      if (beforeAfterPhoto) {
        const safePhotoId = sanitizeId(beforeAfterPhoto.id, 'pho');
        const photoCreate = await buildGalleryPhotoCreateDoc(uid, safeClientId, {
          ...beforeAfterPhoto,
          id: safePhotoId,
        });
        batch.set(doc(db, 'users', uid, 'galleryPhotos', safePhotoId), photoCreate);
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveExpenseToCloud(uid: string, expense: Expense): Promise<void> {
  const safeId = sanitizeId(expense.id, 'exp');
  const path = `users/${uid}/expenses/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'expenses', safeId), buildExpenseCreateDoc(uid, {...expense, id: safeId}));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteExpenseFromCloud(uid: string, expenseId: string): Promise<void> {
  const safeId = sanitizeId(expenseId, 'exp');
  const path = `users/${uid}/expenses/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'expenses', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Replaces all cloud subcollections and settings (used for JSON backup import,
 * Clear All Data, or Restore Demo Data).
 */
export async function replaceAllStudioDataInCloud(
  user: GoogleCalendarUser,
  nextState: StudioState
): Promise<void> {
  const uid = user.uid;
  const basePath = `users/${uid}`;
  try {
    const cleanSettings = await sanitizeSettingsForCloud(nextState.settings);
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, buildUserStudioUpdateDoc(user, cleanSettings));
    } else {
      await setDoc(userRef, buildUserStudioCreateDoc(uid, user, cleanSettings));
    }

    const [cSnap, pSnap, aSnap, eSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'clients'), where('ownerId', '==', uid), limit(1000))),
      getDocs(
        query(collection(db, 'users', uid, 'galleryPhotos'), where('ownerId', '==', uid), limit(1000))
      ),
      getDocs(
        query(collection(db, 'users', uid, 'appointments'), where('ownerId', '==', uid), limit(2000))
      ),
      getDocs(query(collection(db, 'users', uid, 'expenses'), where('ownerId', '==', uid), limit(1000))),
    ]);

    const deleteRefs = [
      ...cSnap.docs.map((d) => d.ref),
      ...pSnap.docs.map((d) => d.ref),
      ...aSnap.docs.map((d) => d.ref),
      ...eSnap.docs.map((d) => d.ref),
    ];
    if (deleteRefs.length > 0) {
      await commitBatchedDeletes(deleteRefs);
    }

    await uploadSubcollectionsFromState(uid, nextState);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${basePath}/replaceAll`);
  }
}

// ---------------------------------------------------------------------------
// Access Control (Server-Enforced Email Allowlist)
// ---------------------------------------------------------------------------

export const ADMIN_EMAIL = 'mj.vitorrodrigues@gmail.com';
export const PRIMARY_STUDIO_EMAIL = 'jusobrancelhasrj@gmail.com';
export const ALLOWED_EMAIL_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export interface AllowedAccountEntry {
  email: string;
  label?: string;
  active: boolean;
  addedBy: string;
}

export function normalizeAccountEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && normalizeAccountEmail(email) === ADMIN_EMAIL);
}

/**
 * Verifies whether the signed-in Google email is authorized by the server allowlist.
 * Admin passes immediately; primary studio email is authorized by default unless revoked (`active: false`);
 * all other emails require an active document in `/allowedAccounts/{email}`.
 */
export async function checkAccountAuthorization(email: string): Promise<boolean> {
  const norm = normalizeAccountEmail(email);
  if (isAdminEmail(norm)) return true;
  if (!ALLOWED_EMAIL_REGEX.test(norm) || norm.length > 200) return false;

  const path = `allowedAccounts/${norm}`;
  try {
    const snap = await getDoc(doc(db, 'allowedAccounts', norm));
    if (!snap.exists()) {
      return norm === PRIMARY_STUDIO_EMAIL;
    }
    return snap.data()?.active !== false;
  } catch (err) {
    const code = (err as {code?: string})?.code;
    if (code === 'permission-denied') {
      return false;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeAllowedAccounts(
  onChange: (entries: AllowedAccountEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'allowedAccounts';
  return onSnapshot(
    query(collection(db, path), limit(200)),
    (snap) => {
      const list: AllowedAccountEntry[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            email: String(data.email || d.id),
            label: typeof data.label === 'string' ? data.label : undefined,
            active: data.active !== false,
            addedBy: String(data.addedBy || ADMIN_EMAIL),
          };
        })
        .sort((a, b) => a.email.localeCompare(b.email));
      onChange(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function addAllowedAccount(
  adminEmail: string,
  targetEmail: string,
  label?: string
): Promise<void> {
  const norm = normalizeAccountEmail(targetEmail);
  if (!ALLOWED_EMAIL_REGEX.test(norm) || norm.length < 5 || norm.length > 200) {
    throw new Error('Digite um endereço de e-mail Google válido.');
  }
  if (isAdminEmail(norm)) {
    throw new Error('Este e-mail já é o administrador principal permanente.');
  }

  const path = `allowedAccounts/${norm}`;
  const ref = doc(db, 'allowedAccounts', norm);
  const cleanLabel = optionalString(label?.trim(), 80);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        active: true,
        label: cleanLabel ?? deleteField(),
        addedBy: normalizeAccountEmail(adminEmail),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const payload: Record<string, unknown> = {
      email: norm,
      active: true,
      addedBy: normalizeAccountEmail(adminEmail),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanLabel) {
      payload.label = cleanLabel;
    }
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeAllowedAccount(
  adminEmail: string,
  targetEmail: string
): Promise<void> {
  const norm = normalizeAccountEmail(targetEmail);
  if (!ALLOWED_EMAIL_REGEX.test(norm) || isAdminEmail(norm)) return;
  const path = `allowedAccounts/${norm}`;
  const ref = doc(db, 'allowedAccounts', norm);

  // For the primary built-in email, mark active: false so server rules revoke default access too
  if (norm === PRIMARY_STUDIO_EMAIL) {
    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          active: false,
          addedBy: normalizeAccountEmail(adminEmail),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          email: norm,
          active: false,
          addedBy: normalizeAccountEmail(adminEmail),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Public App Config (Admin-Managed Real-Time Demo Mode Switch)
// ---------------------------------------------------------------------------

export interface PublicAppConfigState {
  demoModeEnabled: boolean;
  fromServer: boolean;
}

/**
 * Subscribes in real time to `/appConfig/public` including cache metadata.
 * `fromServer` is strictly true ONLY when confirmed live from the Firestore server
 * (prevents offline / airplane-mode / installed-PWA cache bypasses).
 */
export function subscribePublicAppConfig(
  onUpdate: (config: PublicAppConfigState) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'appConfig/public';
  return onSnapshot(
    doc(db, 'appConfig', 'public'),
    {includeMetadataChanges: true},
    (snap) => {
      const fromServer = !snap.metadata.fromCache;
      const demoModeEnabled = snap.exists() && snap.data()?.demoModeEnabled === true;
      onUpdate({demoModeEnabled, fromServer});
    },
    (err) => {
      onUpdate({demoModeEnabled: false, fromServer: false});
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Admin-only toggle for unauthenticated Demo Mode (`/appConfig/public`).
 */
export async function setDemoModeEnabled(enabled: boolean): Promise<void> {
  const path = 'appConfig/public';
  const ref = doc(db, 'appConfig', 'public');
  try {
    await setDoc(ref, {
      demoModeEnabled: Boolean(enabled),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Individual Demo Mode Invites (/demoInvites/{inviteCode})
// ---------------------------------------------------------------------------

export const DEMO_INVITE_CODE_REGEX = /^[A-Z0-9]{10,24}$/;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface DemoInviteEntry {
  code: string;
  label: string;
  active: boolean;
  expiresAtMs: number | null;
  createdAtMs: number | null;
}

export interface DemoInviteLiveStatus {
  valid: boolean;
  fromServer: boolean;
  reason?: 'checking' | 'offline' | 'not_found' | 'inactive' | 'expired';
  label?: string;
  expiresAtMs?: number | null;
}

export function normalizeInviteCode(raw: string | null | undefined): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function generateDemoInviteCode(length = 12): string {
  const bytes = new Uint8Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

function readTimestampMs(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof (value as {toMillis?: () => number}).toMillis === 'function') {
    return (value as {toMillis: () => number}).toMillis();
  }
  return null;
}

export async function createDemoInvite(
  label: string,
  durationHours: number | null
): Promise<DemoInviteEntry> {
  const cleanLabel = clampString((label || '').trim(), 80);
  if (!cleanLabel) {
    throw new Error('Informe um nome ou identificação para este convite de teste.');
  }
  const code = generateDemoInviteCode(12);
  const expiresAtMs =
    durationHours && durationHours > 0 ? Date.now() + durationHours * 3600_000 : null;
  const path = `demoInvites/${code}`;
  const ref = doc(db, 'demoInvites', code);

  try {
    await setDoc(ref, {
      code,
      label: cleanLabel,
      active: true,
      expiresAt: expiresAtMs ? Timestamp.fromMillis(expiresAtMs) : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      code,
      label: cleanLabel,
      active: true,
      expiresAtMs,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeDemoInvites(
  onChange: (entries: DemoInviteEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'demoInvites';
  return onSnapshot(
    query(collection(db, path), limit(200)),
    (snap) => {
      const list: DemoInviteEntry[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            code: String(data.code || d.id),
            label: String(data.label || 'Teste'),
            active: data.active !== false,
            expiresAtMs: readTimestampMs(data.expiresAt),
            createdAtMs: readTimestampMs(data.createdAt),
          };
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onChange(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function revokeDemoInvite(code: string): Promise<void> {
  const norm = normalizeInviteCode(code);
  if (!DEMO_INVITE_CODE_REGEX.test(norm)) return;
  const path = `demoInvites/${norm}`;
  try {
    await deleteDoc(doc(db, 'demoInvites', norm));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Real-time subscription for a single visitor invite code (`?teste=CODE`).
 * Strictly requires `fromServer === true` (prevents offline / installed-PWA cache bypasses).
 */
export function subscribeSingleDemoInvite(
  rawCode: string,
  onStatus: (status: DemoInviteLiveStatus) => void
): () => void {
  const code = normalizeInviteCode(rawCode);
  if (!DEMO_INVITE_CODE_REGEX.test(code)) {
    onStatus({valid: false, fromServer: true, reason: 'not_found'});
    return () => {};
  }

  return onSnapshot(
    doc(db, 'demoInvites', code),
    {includeMetadataChanges: true},
    (snap) => {
      const fromServer = !snap.metadata.fromCache;
      if (!fromServer) {
        onStatus({valid: false, fromServer: false, reason: 'offline'});
        return;
      }
      if (!snap.exists()) {
        onStatus({valid: false, fromServer: true, reason: 'not_found'});
        return;
      }
      const data = snap.data();
      const active = data?.active === true;
      const expiresAtMs = readTimestampMs(data?.expiresAt);
      const label = typeof data?.label === 'string' ? data.label : undefined;

      if (!active) {
        onStatus({valid: false, fromServer: true, reason: 'inactive', label, expiresAtMs});
        return;
      }
      if (expiresAtMs !== null && expiresAtMs <= Date.now()) {
        onStatus({valid: false, fromServer: true, reason: 'expired', label, expiresAtMs});
        return;
      }
      onStatus({valid: true, fromServer: true, label, expiresAtMs});
    },
    () => {
      onStatus({valid: false, fromServer: false, reason: 'offline'});
    }
  );
}
