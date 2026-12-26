import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  BarChart3,
  CalendarDays,
  Eye,
  LogOut,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import type {
  AnamnesisAnswer,
  Appointment,
  AppTab,
  BeforeAfterPhoto,
  Client,
  ClientPackage,
  Expense,
  GoogleCalendarUser,
  RequesterType,
  SettingsSection,
  StudioSettings,
  StudioState,
} from './types';
import {clearLocalStudioStorage, loadStudioState, saveStudioState} from './lib/db';
import {createEmptyState, createSeedState} from './lib/seedData';
import {generateId, sanitizeSafeImageUrl, THEME_OPTIONS, toDateKey} from './lib/utils';
import {
  CalendarAuthError,
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  hasCalendarAccessToken,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
  subscribeGoogleAuthState,
  updateGoogleCalendarEvent,
} from './lib/googleCalendar';
import {
  bootstrapUserCloudStudio,
  checkAccountAuthorization,
  completeServiceInCloud,
  deleteClientFromCloud,
  deleteExpenseFromCloud,
  deleteGalleryPhotoFromCloud,
  normalizeInviteCode,
  patchAppointmentCalendarLinkInCloud,
  replaceAllStudioDataInCloud,
  saveAppointmentToCloud,
  saveClientToCloud,
  saveExpenseToCloud,
  saveGalleryPhotoToCloud,
  saveSettingsToCloud,
  subscribeCloudStudio,
  subscribeSingleDemoInvite,
  type CloudSyncStatus,
  type DemoInviteLiveStatus,
} from './lib/cloudSync';
import {AgendaView} from './components/AgendaView';
import {ClientsView} from './components/ClientsView';
import {FinanceView} from './components/FinanceView';
import {SettingsView} from './components/SettingsView';
import {AppointmentModal} from './components/AppointmentModal';
import {CheckoutModal} from './components/CheckoutModal';
import {RescheduleCancelModal} from './components/RescheduleCancelModal';
import {ClientModal} from './components/ClientModal';
import {ClientDetailSheet} from './components/ClientDetailSheet';
import {WhatsAppModal} from './components/WhatsAppModal';
import {ReceiptModal} from './components/ReceiptModal';
import {OfflineIndicator} from './components/PWAInstallButton';
import {CloudLoginGate} from './components/CloudLoginGate';

export default function App() {
  const [state, setState] = useState<StudioState | null>(null);
  const stateRef = useRef<StudioState | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('agenda');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('visual');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Google Account (Cloud Sync + Google Calendar OAuth)
  const [authReady, setAuthReady] = useState(false);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [googleUser, setGoogleUser] = useState<GoogleCalendarUser | null>(null);
  const googleUserRef = useRef<GoogleCalendarUser | null>(null);
  const [hasCalendarToken, setHasCalendarToken] = useState(false);
  const [isGoogleAuthLoading, setIsGoogleAuthLoading] = useState(false);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('offline');
  const [accessState, setAccessState] = useState<'idle' | 'checking' | 'authorized' | 'denied'>(
    'idle'
  );
  const [inviteCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return normalizeInviteCode(params.get('teste'));
  });
  const [inviteStatus, setInviteStatus] = useState<DemoInviteLiveStatus>({
    valid: false,
    fromServer: false,
    reason: 'checking',
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [isInDemoMode, setIsInDemoMode] = useState(false);
  const [showDemoSeedPrompt, setShowDemoSeedPrompt] = useState(false);
  const wasInDemoModeRef = useRef(false);
  const activeCloudUidRef = useRef<string | null>(null);
  const previousCloudUidRef = useRef<string | null>(null);
  const settingsDebounceRef = useRef<number | null>(null);
  const [syncingAppointmentIds, setSyncingAppointmentIds] = useState<string[]>([]);
  const [isBulkSyncing, setIsBulkSyncing] = useState(false);
  const inFlightSyncIdsRef = useRef<Set<string>>(new Set());

  const isInviteExpiredNow =
    inviteStatus.expiresAtMs !== null &&
    inviteStatus.expiresAtMs !== undefined &&
    inviteStatus.expiresAtMs <= nowMs;

  const effectiveDemoModeAllowed =
    Boolean(inviteCode) &&
    inviteStatus.valid &&
    inviteStatus.fromServer &&
    isOnline &&
    !isInviteExpiredNow;

  const demoInviteErrorMessage = useMemo(() => {
    if (!inviteCode) return null;
    if (!isOnline) {
      return 'O link de teste precisa de conexão com a internet para ser validado.';
    }
    if (inviteStatus.reason === 'checking') return null;
    if (isInviteExpiredNow || inviteStatus.reason === 'expired') {
      return 'Este link de teste expirou. Solicite um novo convite ao administrador.';
    }
    if (inviteStatus.reason === 'not_found' || inviteStatus.reason === 'inactive') {
      return 'Este link de teste foi encerrado ou não é mais válido.';
    }
    return null;
  }, [inviteCode, isOnline, inviteStatus.reason, isInviteExpiredNow]);

  // Modals state
  const [appointmentModalOpen, setAppointmentModalOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);
  const [preselectedClientId, setPreselectedClientId] = useState<string | undefined>(undefined);
  const [preselectedDate, setPreselectedDate] = useState<string | undefined>(undefined);
  const [preselectedTime, setPreselectedTime] = useState<string | undefined>(undefined);
  const [preselectedFlexible, setPreselectedFlexible] = useState<boolean>(false);

  const [checkoutAppointment, setCheckoutAppointment] = useState<Appointment | null>(null);
  const [rescheduleCancelState, setRescheduleCancelState] = useState<{
    mode: 'reschedule' | 'cancel' | null;
    appointment: Appointment | null;
  }>({mode: null, appointment: null});

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  const [whatsappTarget, setWhatsappTarget] = useState<{
    client: Client;
    appointment?: Appointment | null;
  } | null>(null);

  const [receiptTarget, setReceiptTarget] = useState<{
    appointment: Appointment;
    clientId: string;
  } | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => {
    let mounted = true;
    loadStudioState().then((loaded) => {
      if (mounted) {
        setState(loaded);
        stateRef.current = loaded;
        setLocalLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    stateRef.current = state;
    if (!state || isInDemoMode || !googleUser || accessState !== 'authorized') return;
    saveStudioState(state);
  }, [state, isInDemoMode, googleUser, accessState]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!inviteCode) return;
    const unsubscribe = subscribeSingleDemoInvite(inviteCode, (status) => {
      setInviteStatus(status);
      setNowMs(Date.now());
    });
    return unsubscribe;
  }, [inviteCode]);

  // Periodic clock tick while an expiring invite is loaded so expired demos lock automatically
  useEffect(() => {
    if (!inviteCode || !inviteStatus.expiresAtMs) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [inviteCode, inviteStatus.expiresAtMs]);

  const exitDemoMode = useCallback(
    (reasonMessage?: string) => {
      wasInDemoModeRef.current = false;
      setIsInDemoMode(false);
      setShowDemoSeedPrompt(false);
      setSelectedClientId(null);
      setAppointmentModalOpen(false);
      setEditingAppointment(null);
      setCheckoutAppointment(null);
      setRescheduleCancelState({mode: null, appointment: null});
      setClientModalOpen(false);
      setEditingClient(null);
      setWhatsappTarget(null);
      setReceiptTarget(null);
      const empty = createEmptyState();
      stateRef.current = empty;
      setState(empty);
      void clearLocalStudioStorage();
      if (reasonMessage) {
        notify(reasonMessage);
      }
    },
    [notify]
  );

  // Real-time enforcement: immediately kick out Demo Mode if invite is revoked, expires, or device goes offline
  useEffect(() => {
    if (!isInDemoMode) return;
    if (!isOnline) {
      exitDemoMode('Modo teste bloqueado sem internet. Conecte-se para continuar.');
      return;
    }
    if (isInviteExpiredNow || inviteStatus.reason === 'expired') {
      exitDemoMode('O tempo deste link de teste expirou.');
      return;
    }
    if (!inviteStatus.valid || !inviteStatus.fromServer) {
      exitDemoMode('Este link de teste foi encerrado pelo administrador.');
    }
  }, [
    isInDemoMode,
    isOnline,
    isInviteExpiredNow,
    inviteStatus.valid,
    inviteStatus.fromServer,
    inviteStatus.reason,
    exitDemoMode,
  ]);

  const handleEnterDemoMode = useCallback(() => {
    if (!effectiveDemoModeAllowed) {
      notify('Este link de teste não está ativo no momento.');
      return;
    }
    wasInDemoModeRef.current = true;
    setIsInDemoMode(true);
    setState(createEmptyState());
    setActiveTab('agenda');
    setShowDemoSeedPrompt(true);
  }, [effectiveDemoModeAllowed, notify]);

  useEffect(() => {
    const unsubscribe = subscribeGoogleAuthState((user, hasToken) => {
      googleUserRef.current = user;
      setGoogleUser(user);
      setHasCalendarToken(hasToken);
      setAuthReady(true);
      if (user) {
        if (wasInDemoModeRef.current) {
          const empty = createEmptyState();
          stateRef.current = empty;
          setState(empty);
        }
        setIsInDemoMode(false);
      } else {
        setAccessState('idle');
      }
    });
    return unsubscribe;
  }, []);

  // Real-time Firestore Cloud Sync lifecycle (verifies server allowlist first)
  useEffect(() => {
    if (!authReady || !localLoaded) return;

    if (!googleUser) {
      activeCloudUidRef.current = null;
      setCloudStatus('offline');
      setAccessState('idle');
      return;
    }

    let cancelled = false;
    let unsubCloud: (() => void) | null = null;
    const currentUser = googleUser;

    setAccessState('checking');
    setCloudStatus('connecting');

    const startSync = async () => {
      try {
        const isAllowed = await checkAccountAuthorization(currentUser.email);
        if (cancelled) return;

        if (!isAllowed) {
          activeCloudUidRef.current = null;
          setAccessState('denied');
          setCloudStatus('offline');
          await clearLocalStudioStorage();
          setState(createEmptyState());
          return;
        }

        setAccessState('authorized');

        const comingFromDemo = wasInDemoModeRef.current;
        wasInDemoModeRef.current = false;
        const switchedFromAnotherCloudAccount =
          Boolean(previousCloudUidRef.current) &&
          previousCloudUidRef.current !== currentUser.uid;
        previousCloudUidRef.current = currentUser.uid;
        if (switchedFromAnotherCloudAccount || comingFromDemo) {
          await clearLocalStudioStorage();
        }
        const localSnapshot =
          switchedFromAnotherCloudAccount || comingFromDemo
            ? createEmptyState()
            : stateRef.current || createEmptyState();
        const result = await bootstrapUserCloudStudio(currentUser, localSnapshot);
        if (cancelled) return;

        activeCloudUidRef.current = currentUser.uid;
        if (result.migratedFromLocal) {
          notify(
            'Seus dados deste aparelho foram enviados para a nuvem! Agora você pode entrar com este Google em outros aparelhos.'
          );
        }

        unsubCloud = subscribeCloudStudio(
          currentUser.uid,
          localSnapshot.settings,
          (cloudState) => {
            if (cancelled) return;
            setState(cloudState);
            setCloudStatus('synced');
          },
          (err) => {
            if (cancelled) return;
            setCloudStatus('error');
            const msg = err.message || '';
            if (msg.toLowerCase().includes('quota exceeded')) {
              notify('Limite diário gratuito da nuvem atingido. Renovação automática amanhã.');
            } else {
              notify('Não foi possível sincronizar com a nuvem agora. Seus dados locais continuam salvos.');
            }
          }
        );
      } catch (err) {
        if (cancelled) return;
        setCloudStatus('error');
        const msg = err instanceof Error ? err.message : '';
        if (activeCloudUidRef.current !== currentUser.uid) {
          setAccessState('idle');
          setAuthErrorMessage(
            msg.toLowerCase().includes('quota exceeded')
              ? 'Limite diário gratuito da nuvem atingido. Tente novamente mais tarde.'
              : 'Não foi possível verificar a permissão desta conta agora. Tente novamente.'
          );
          await signOutGoogleCalendar().catch(() => undefined);
          return;
        }
        if (msg.toLowerCase().includes('quota exceeded')) {
          notify('Limite diário gratuito da nuvem atingido. Renovação automática amanhã.');
        } else {
          notify('Falha ao conectar sincronização na nuvem. Tente novamente em instantes.');
        }
      }
    };

    void startSync();

    return () => {
      cancelled = true;
      if (settingsDebounceRef.current) {
        window.clearTimeout(settingsDebounceRef.current);
        settingsDebounceRef.current = null;
      }
      if (unsubCloud) unsubCloud();
      if (activeCloudUidRef.current === currentUser.uid) {
        activeCloudUidRef.current = null;
      }
    };
  }, [authReady, localLoaded, googleUser?.uid, notify]);

  useEffect(() => {
    const activeStudioName =
      (googleUser && accessState === 'authorized') || isInDemoMode
        ? state?.settings.studioName?.trim()
        : '';
    document.title = `${activeStudioName || 'SEU STUDIO'} — Gestão de Estúdio`;
  }, [googleUser, accessState, isInDemoMode, state?.settings.studioName]);

  useEffect(() => {
    if (!state) return;
    const themeId = state.settings.theme;
    const themeMeta = THEME_OPTIONS.find((t) => t.id === themeId) || THEME_OPTIONS[0];
    const root = document.documentElement;
    root.setAttribute('data-theme', themeId);
    if (themeMeta.isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeMeta.themeColor);
    }
  }, [state?.settings.theme]);

  const selectedClient = useMemo(() => {
    if (!state || !selectedClientId) return null;
    return state.clients.find((c) => c.id === selectedClientId) || null;
  }, [state, selectedClientId]);

  const updateState = useCallback((updater: (prev: StudioState) => StudioState) => {
    setState((prev) => (prev ? updater(prev) : prev));
  }, []);

  const runCloudWrite = useCallback(
    (task: (uid: string) => Promise<void>) => {
      const uid = activeCloudUidRef.current;
      if (!uid) return;
      setCloudStatus('syncing');
      task(uid)
        .then(() => {
          if (activeCloudUidRef.current === uid) {
            setCloudStatus('synced');
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : '';
          setCloudStatus('error');
          if (msg.toLowerCase().includes('quota exceeded')) {
            notify('Limite diário gratuito da nuvem atingido. Renovação automática amanhã.');
          } else {
            notify('Alteração salva neste aparelho, mas falhou ao enviar para a nuvem.');
          }
        });
    },
    [notify]
  );

  // Handlers: Clients
  const handleSaveClient = (client: Client, isEdit: boolean) => {
    updateState((prev) => ({
      ...prev,
      clients: isEdit
        ? prev.clients.map((c) => (c.id === client.id ? client : c))
        : [client, ...prev.clients],
    }));
    runCloudWrite((uid) => saveClientToCloud(uid, client, isEdit));
    notify(isEdit ? 'Cadastro da cliente atualizado.' : 'Nova cliente cadastrada.');
  };

  const handleQuickCreateClient = (client: Client) => {
    updateState((prev) => ({
      ...prev,
      clients: [client, ...prev.clients],
    }));
    runCloudWrite((uid) => saveClientToCloud(uid, client, false));
    notify(`Cliente ${client.name} cadastrada.`);
  };

  const handleDeleteClient = (clientId: string) => {
    const existingClient = stateRef.current?.clients.find((c) => c.id === clientId);
    const galleryIds = (existingClient?.gallery || []).map((p) => p.id);
    updateState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
    }));
    runCloudWrite((uid) => deleteClientFromCloud(uid, clientId, galleryIds));
    notify('Cliente removida.');
  };

  const handleAddGalleryPhoto = (clientId: string, photo: BeforeAfterPhoto) => {
    updateState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? {...c, gallery: [photo, ...c.gallery]} : c
      ),
    }));
    runCloudWrite((uid) => saveGalleryPhotoToCloud(uid, clientId, photo));
    notify('Fotos adicionadas à galeria da cliente.');
  };

  const handleRemoveGalleryPhoto = (clientId: string, photoId: string) => {
    updateState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? {...c, gallery: c.gallery.filter((p) => p.id !== photoId)} : c
      ),
    }));
    runCloudWrite((uid) => deleteGalleryPhotoFromCloud(uid, photoId));
    notify('Registro removido da galeria.');
  };

  const handleAddPackage = (clientId: string, pkg: ClientPackage) => {
    const existingClient = stateRef.current?.clients.find((c) => c.id === clientId);
    const updatedClient = existingClient
      ? {...existingClient, packages: [pkg, ...existingClient.packages]}
      : null;
    updateState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? {...c, packages: [pkg, ...c.packages]} : c
      ),
    }));
    if (updatedClient) {
      runCloudWrite((uid) => saveClientToCloud(uid, updatedClient, true));
    }
    notify('Pacote registrado e contabilizado no financeiro.');
  };

  const handleRemovePackage = (clientId: string, packageId: string) => {
    const existingClient = stateRef.current?.clients.find((c) => c.id === clientId);
    const updatedClient = existingClient
      ? {...existingClient, packages: existingClient.packages.filter((p) => p.id !== packageId)}
      : null;
    updateState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId
          ? {...c, packages: c.packages.filter((p) => p.id !== packageId)}
          : c
      ),
    }));
    if (updatedClient) {
      runCloudWrite((uid) => saveClientToCloud(uid, updatedClient, true));
    }
    notify('Pacote removido.');
  };

  const handleRedeemLoyalty = (clientId: string) => {
    const existingClient = stateRef.current?.clients.find((c) => c.id === clientId);
    const updatedClient = existingClient
      ? {...existingClient, loyaltyRedemptions: (existingClient.loyaltyRedemptions || 0) + 1}
      : null;
    updateState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId
          ? {...c, loyaltyRedemptions: (c.loyaltyRedemptions || 0) + 1}
          : c
      ),
    }));
    if (updatedClient) {
      runCloudWrite((uid) => saveClientToCloud(uid, updatedClient, true));
    }
    notify('Benefício fidelidade resgatado! Novo ciclo iniciado.');
  };

  // Handlers: Expenses
  const handleAddExpense = (expense: Expense) => {
    updateState((prev) => ({
      ...prev,
      expenses: [expense, ...prev.expenses],
    }));
    runCloudWrite((uid) => saveExpenseToCloud(uid, expense));
    notify('Despesa lançada no financeiro.');
  };

  const handleDeleteExpense = (expenseId: string) => {
    updateState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== expenseId),
    }));
    runCloudWrite((uid) => deleteExpenseFromCloud(uid, expenseId));
    notify('Despesa removida.');
  };

  // Handlers: Unified Google Account (Cloud Sync + Google Calendar OAuth)
  const mapGoogleAuthError = useCallback((err: unknown): string | null => {
    const code = String((err as {code?: string})?.code || '').toLowerCase();
    const rawMsg = err instanceof Error ? err.message.toLowerCase() : '';

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return null;
    }
    if (code === 'auth/popup-blocked') {
      return 'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Sem conexão com a internet no momento. Verifique sua rede e tente novamente.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'Este endereço ainda não está autorizado para login Google. Avise o administrador.';
    }
    if (
      code === 'auth/user-disabled' ||
      code === 'auth/operation-not-allowed' ||
      rawMsg.includes('access_denied') ||
      rawMsg.includes('403')
    ) {
      return 'Esta conta Google não tem permissão de acesso no momento. Entre com uma conta autorizada ou solicite liberação ao administrador.';
    }
    if (err instanceof CalendarAuthError) {
      return err.message;
    }
    return 'Não foi possível concluir o login com o Google. Tente novamente ou use outra conta autorizada.';
  }, []);

  const handleConnectGoogle = useCallback(
    async (options?: {
      switchAccount?: boolean;
      silentToast?: boolean;
      requireCalendarToken?: boolean;
    }): Promise<boolean> => {
      setIsGoogleAuthLoading(true);
      setAuthErrorMessage(null);
      try {
        const knownEmail = googleUserRef.current?.email;
        const forceAccountPicker = Boolean(options?.switchAccount) || !knownEmail;
        const {user, hasToken} = await signInWithGoogleCalendar({
          forceAccountPicker,
          loginHint: forceAccountPicker ? undefined : knownEmail,
          requireCalendarToken: options?.requireCalendarToken,
        });
        const prevUid = googleUserRef.current?.uid;
        googleUserRef.current = user;
        if (prevUid !== user.uid) {
          setAccessState('checking');
        }
        setGoogleUser(user);
        setHasCalendarToken(hasToken);
        if (!options?.silentToast && options?.requireCalendarToken && hasToken) {
          notify(`Google Agenda conectada (${user.email}).`);
        }
        return true;
      } catch (err) {
        const friendly = mapGoogleAuthError(err);
        if (!friendly) {
          return false;
        }
        setAuthErrorMessage(friendly);
        notify(friendly);
        return false;
      } finally {
        setIsGoogleAuthLoading(false);
      }
    },
    [mapGoogleAuthError, notify]
  );

  const handleSwitchGoogleAccount = useCallback((): Promise<boolean> => {
    return handleConnectGoogle({switchAccount: true});
  }, [handleConnectGoogle]);

  const ensureCalendarToken = useCallback(async (): Promise<boolean> => {
    if (hasCalendarAccessToken()) return true;
    return handleConnectGoogle({
      switchAccount: false,
      silentToast: true,
      requireCalendarToken: true,
    });
  }, [handleConnectGoogle]);

  const handleDisconnectGoogle = useCallback(async () => {
    try {
      if (settingsDebounceRef.current) {
        window.clearTimeout(settingsDebounceRef.current);
        settingsDebounceRef.current = null;
      }
      const wasCloud = Boolean(activeCloudUidRef.current);
      activeCloudUidRef.current = null;
      await signOutGoogleCalendar();
      googleUserRef.current = null;
      setGoogleUser(null);
      setHasCalendarToken(false);
      setCloudStatus('offline');
      setAccessState('idle');
      if (wasCloud) {
        await clearLocalStudioStorage();
        setState(createEmptyState());
      }
      notify('Conta Google desconectada. Os dados locais deste navegador foram limpos e continuam seguros na nuvem.');
    } catch {
      notify('Não foi possível desconectar agora.');
    }
  }, [notify]);

  const handleCalendarError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof CalendarAuthError) {
        setHasCalendarToken(false);
        notify(err.message);
      } else {
        notify(fallbackMessage);
      }
    },
    [notify]
  );

  const patchAppointmentCalendarLink = useCallback(
    (appointmentId: string, eventId?: string, htmlLink?: string) => {
      updateState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                googleCalendarEventId: eventId,
                googleCalendarEventLink: htmlLink,
              }
            : a
        ),
      }));
      runCloudWrite((uid) =>
        patchAppointmentCalendarLinkInCloud(uid, appointmentId, eventId, htmlLink)
      );
    },
    [updateState, runCloudWrite]
  );

  // Handlers: Appointments
  const openNewAppointment = (
    date?: string,
    clientId?: string,
    time?: string,
    flexible?: boolean
  ) => {
    setEditingAppointment(null);
    setPreselectedDate(date);
    setPreselectedClientId(clientId);
    setPreselectedTime(time);
    setPreselectedFlexible(Boolean(flexible));
    setAppointmentModalOpen(true);
  };

  const handleSaveAppointment = async (
    apt: Appointment,
    isEdit: boolean,
    options: {syncGoogleCalendar: boolean}
  ): Promise<boolean> => {
    updateState((prev) => ({
      ...prev,
      appointments: isEdit
        ? prev.appointments.map((a) => (a.id === apt.id ? apt : a))
        : [apt, ...prev.appointments],
    }));
    runCloudWrite((uid) => saveAppointmentToCloud(uid, apt, isEdit));

    if (!options.syncGoogleCalendar) {
      notify(isEdit ? 'Agendamento atualizado.' : 'Agendamento salvo com sucesso.');
      return false;
    }

    const current = stateRef.current;
    const client = current?.clients.find((c) => c.id === apt.clientId);
    const settings = current?.settings;
    if (!settings) return false;

    const ready = await ensureCalendarToken();
    if (!ready) {
      notify(
        isEdit
          ? 'Agendamento atualizado no app. Reconexão Google cancelada.'
          : 'Agendamento salvo no app. Reconexão Google cancelada.'
      );
      return false;
    }

    try {
      if (isEdit && apt.googleCalendarEventId) {
        const res = await updateGoogleCalendarEvent(
          apt.googleCalendarEventId,
          apt,
          client,
          settings
        );
        patchAppointmentCalendarLink(apt.id, res.eventId, res.htmlLink);
        notify('Agendamento atualizado no app e na Google Agenda.');
      } else {
        const res = await createGoogleCalendarEvent(apt, client, settings);
        patchAppointmentCalendarLink(apt.id, res.eventId, res.htmlLink);
        const todayKey = toDateKey(new Date());
        const otherPending = (stateRef.current?.appointments || []).filter(
          (a) =>
            a.id !== apt.id &&
            a.status === 'scheduled' &&
            a.date >= todayKey &&
            !a.googleCalendarEventId
        ).length;
        if (otherPending > 0) {
          notify(
            `Salvo na Google Agenda! Você tem ${otherPending} pendente${otherPending === 1 ? '' : 's'} para reenviar.`
          );
        } else {
          notify('Agendamento salvo e criado na Google Agenda!');
        }
      }
      return true;
    } catch (err) {
      handleCalendarError(
        err,
        'Salvo no app, mas houve erro ao sincronizar com a Google Agenda.'
      );
      return false;
    }
  };

  const handleConfirmReschedule = async (
    appointmentId: string,
    newDate: string,
    newTime: string,
    requestedBy: RequesterType,
    reason?: string,
    syncGoogleCalendar?: boolean
  ) => {
    const current = stateRef.current;
    const existing = current?.appointments.find((a) => a.id === appointmentId);
    const updatedSnapshot: Appointment | null = existing
      ? {
          ...existing,
          date: newDate,
          time: newTime,
          rescheduleHistory: [
            ...existing.rescheduleHistory,
            {
              id: generateId('res'),
              fromDate: existing.date,
              fromTime: existing.time,
              toDate: newDate,
              toTime: newTime,
              requestedBy,
              reason,
              timestamp: new Date().toISOString(),
            },
          ],
        }
      : null;

    updateState((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) => {
        if (a.id !== appointmentId) return a;
        return (
          updatedSnapshot || {
            ...a,
            date: newDate,
            time: newTime,
          }
        );
      }),
    }));
    if (updatedSnapshot) {
      runCloudWrite((uid) => saveAppointmentToCloud(uid, updatedSnapshot, true));
    }

    if (syncGoogleCalendar && updatedSnapshot?.googleCalendarEventId && current) {
      const ready = await ensureCalendarToken();
      if (!ready) {
        notify('Reagendado no app. Reconexão Google cancelada.');
        return;
      }
      try {
        const client = current.clients.find((c) => c.id === updatedSnapshot.clientId);
        const res = await updateGoogleCalendarEvent(
          updatedSnapshot.googleCalendarEventId,
          updatedSnapshot,
          client,
          current.settings
        );
        patchAppointmentCalendarLink(appointmentId, res.eventId, res.htmlLink);
        notify('Atendimento reagendado no app e na Google Agenda.');
        return;
      } catch (err) {
        handleCalendarError(
          err,
          'Reagendado no app, mas não foi possível atualizar na Google Agenda.'
        );
        return;
      }
    }

    notify('Atendimento reagendado.');
  };

  const handleConfirmCancel = async (
    appointmentId: string,
    requestedBy: RequesterType,
    reason?: string,
    syncGoogleCalendar?: boolean
  ) => {
    const current = stateRef.current;
    const existing = current?.appointments.find((a) => a.id === appointmentId);
    const linkedEventId = existing?.googleCalendarEventId;

    const cancelledSnapshot: Appointment | null = existing
      ? {
          ...existing,
          status: 'cancelled',
          cancellation: {
            requestedBy,
            reason,
            timestamp: new Date().toISOString(),
          },
        }
      : null;

    updateState((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) =>
        a.id === appointmentId && cancelledSnapshot ? cancelledSnapshot : a
      ),
    }));
    if (cancelledSnapshot) {
      runCloudWrite((uid) => saveAppointmentToCloud(uid, cancelledSnapshot, true));
    }

    if (syncGoogleCalendar && linkedEventId) {
      const ready = await ensureCalendarToken();
      if (!ready) {
        notify('Cancelado no app. Reconexão Google cancelada.');
        return;
      }
      try {
        await deleteGoogleCalendarEvent(linkedEventId);
        patchAppointmentCalendarLink(appointmentId, undefined, undefined);
        notify('Agendamento cancelado e removido da Google Agenda.');
        return;
      } catch (err) {
        handleCalendarError(
          err,
          'Cancelado no app, mas não foi possível remover da Google Agenda.'
        );
        return;
      }
    }

    notify('Agendamento cancelado e registrado no histórico.');
  };

  const handleSyncSingleAppointment = async (apt: Appointment) => {
    const current = stateRef.current;
    if (!current || inFlightSyncIdsRef.current.has(apt.id)) return;
    const latestApt = current.appointments.find((a) => a.id === apt.id) || apt;
    if (latestApt.googleCalendarEventId) {
      notify('Este agendamento já está sincronizado na Google Agenda.');
      return;
    }

    inFlightSyncIdsRef.current.add(apt.id);
    setSyncingAppointmentIds((prev) => (prev.includes(apt.id) ? prev : [...prev, apt.id]));
    try {
      const ready = await ensureCalendarToken();
      if (!ready) return;
      const client = current.clients.find((c) => c.id === latestApt.clientId);
      const res = await createGoogleCalendarEvent(latestApt, client, current.settings);
      patchAppointmentCalendarLink(latestApt.id, res.eventId, res.htmlLink);
      notify(
        res.alreadyExisted
          ? 'Já estava na Google Agenda — vínculo restaurado sem duplicar.'
          : 'Agendamento enviado para a Google Agenda!'
      );
    } catch (err) {
      handleCalendarError(err, 'Não foi possível enviar para a Google Agenda.');
    } finally {
      inFlightSyncIdsRef.current.delete(apt.id);
      setSyncingAppointmentIds((prev) => prev.filter((id) => id !== apt.id));
    }
  };

  const handleBulkSyncAppointments = async (apts: Appointment[]) => {
    const current = stateRef.current;
    if (!current || apts.length === 0 || isBulkSyncing) return;
    setIsBulkSyncing(true);
    let createdCount = 0;
    let linkedExistingCount = 0;
    try {
      const ready = await ensureCalendarToken();
      if (!ready) return;

      for (const apt of apts) {
        const liveState = stateRef.current;
        const liveApt = liveState?.appointments.find((a) => a.id === apt.id);
        if (
          !liveState ||
          !liveApt ||
          liveApt.status !== 'scheduled' ||
          liveApt.googleCalendarEventId ||
          inFlightSyncIdsRef.current.has(liveApt.id)
        ) {
          continue;
        }

        inFlightSyncIdsRef.current.add(liveApt.id);
        try {
          const client = liveState.clients.find((c) => c.id === liveApt.clientId);
          const res = await createGoogleCalendarEvent(liveApt, client, liveState.settings);
          patchAppointmentCalendarLink(liveApt.id, res.eventId, res.htmlLink);
          if (res.alreadyExisted) {
            linkedExistingCount += 1;
          } else {
            createdCount += 1;
          }
        } finally {
          inFlightSyncIdsRef.current.delete(liveApt.id);
        }
      }

      if (createdCount > 0 && linkedExistingCount > 0) {
        notify(
          `${createdCount} enviado${createdCount === 1 ? '' : 's'} e ${linkedExistingCount} já existia${linkedExistingCount === 1 ? '' : 'm'} (vinculado${linkedExistingCount === 1 ? '' : 's'} sem duplicar).`
        );
      } else if (createdCount > 0) {
        notify(
          `${createdCount} agendamento${createdCount === 1 ? '' : 's'} enviado${createdCount === 1 ? '' : 's'} para a Google Agenda!`
        );
      } else if (linkedExistingCount > 0) {
        notify(
          `${linkedExistingCount} agendamento${linkedExistingCount === 1 ? '' : 's'} já estava${linkedExistingCount === 1 ? '' : 'm'} na Google Agenda — vínculo atualizado sem duplicar.`
        );
      } else {
        notify('Todos os agendamentos já estão sincronizados na Google Agenda.');
      }
    } catch (err) {
      const totalDone = createdCount + linkedExistingCount;
      handleCalendarError(
        err,
        totalDone > 0
          ? `${totalDone} processado${totalDone === 1 ? '' : 's'} antes de ocorrer um erro na Google Agenda.`
          : 'Erro ao sincronizar agendamentos com a Google Agenda.'
      );
    } finally {
      setIsBulkSyncing(false);
    }
  };

  const handleCompleteService = (payload: {
    appointmentId: string;
    remainingPaid: number;
    paymentMethod: string;
    tipAmount: number;
    rating: number;
    notes?: string;
    anamnesisUpdates: Record<string, AnamnesisAnswer>;
    beforeAfterPhoto?: BeforeAfterPhoto;
  }) => {
    const now = new Date().toISOString();
    const currentSnapshot = stateRef.current;
    const targetApt = currentSnapshot?.appointments.find((a) => a.id === payload.appointmentId);
    const completedAptSnapshot: Appointment | null = targetApt
      ? {
          ...targetApt,
          status: 'completed',
          completion: {
            remainingPaid: payload.remainingPaid,
            paymentMethod: payload.paymentMethod,
            tipAmount: payload.tipAmount,
            rating: payload.rating,
            notes: payload.notes,
            completedAt: now,
          },
        }
      : null;

    const targetClient = targetApt
      ? currentSnapshot?.clients.find((c) => c.id === targetApt.clientId)
      : undefined;
    const updatedClientSnapshot: Client | undefined =
      targetApt && targetClient
        ? {
            ...targetClient,
            firstBookingAnswer: 'no' as const,
            anamnesis: {
              ...targetClient.anamnesis,
              ...payload.anamnesisUpdates,
            },
            packages: targetApt.packageId
              ? targetClient.packages.map((p) =>
                  p.id === targetApt.packageId
                    ? {...p, usedSessions: Math.min(p.totalSessions, p.usedSessions + 1)}
                    : p
                )
              : targetClient.packages,
            gallery: payload.beforeAfterPhoto
              ? [payload.beforeAfterPhoto, ...targetClient.gallery]
              : targetClient.gallery,
          }
        : undefined;

    updateState((prev) => {
      const nextAppointments = prev.appointments.map((a) =>
        a.id === payload.appointmentId && completedAptSnapshot ? completedAptSnapshot : a
      );
      const nextClients = updatedClientSnapshot
        ? prev.clients.map((c) => (c.id === updatedClientSnapshot.id ? updatedClientSnapshot : c))
        : prev.clients;

      return {
        ...prev,
        appointments: nextAppointments,
        clients: nextClients,
      };
    });

    if (completedAptSnapshot) {
      runCloudWrite((uid) =>
        completeServiceInCloud(
          uid,
          completedAptSnapshot,
          updatedClientSnapshot,
          payload.beforeAfterPhoto
        )
      );
    }

    notify('Serviço concluído! Comprovante pronto para envio.');

    // Open shareable Receipt right after checkout
    setTimeout(() => {
      if (completedAptSnapshot) {
        setReceiptTarget({
          appointment: completedAptSnapshot,
          clientId: completedAptSnapshot.clientId,
        });
      }
    }, 60);
  };

  // Handlers: Settings & Data
  const handleUpdateSettings = (nextSettings: StudioSettings) => {
    updateState((prev) => ({...prev, settings: nextSettings}));
    if (activeCloudUidRef.current && googleUserRef.current) {
      if (settingsDebounceRef.current) {
        window.clearTimeout(settingsDebounceRef.current);
      }
      const userSnap = googleUserRef.current;
      settingsDebounceRef.current = window.setTimeout(() => {
        settingsDebounceRef.current = null;
        runCloudWrite(() => saveSettingsToCloud(userSnap, nextSettings));
      }, 900);
    }
  };

  const handleImportState = (imported: StudioState) => {
    setState(imported);
    if (activeCloudUidRef.current && googleUserRef.current) {
      const userSnap = googleUserRef.current;
      runCloudWrite(() => replaceAllStudioDataInCloud(userSnap, imported));
    }
  };

  const handleClearData = () => {
    if (!state) return;
    const cleared = createEmptyState(state.settings);
    setState(cleared);
    if (activeCloudUidRef.current && googleUserRef.current) {
      const userSnap = googleUserRef.current;
      runCloudWrite(() => replaceAllStudioDataInCloud(userSnap, cleared));
    }
    notify('Todos os clientes, agendamentos e despesas foram limpos.');
  };

  const handleRestoreDemoData = () => {
    const seeded = createSeedState(state?.settings);
    setState(seeded);
    if (activeCloudUidRef.current && googleUserRef.current) {
      const userSnap = googleUserRef.current;
      runCloudWrite(() => replaceAllStudioDataInCloud(userSnap, seeded));
    }
    notify('Dados de exemplo restaurados.');
  };

  const handleJumpToAnamnesisSettings = () => {
    setSettingsSection('anamnesis');
    setActiveTab('config');
  };

  if (!state || !authReady || (googleUser && (accessState === 'idle' || accessState === 'checking'))) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <div className="text-center space-y-2">
          <div className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            SEU STUDIO
          </div>
          <p className="text-xs">
            {googleUser
              ? 'Verificando permissão de acesso...'
              : 'Carregando estúdio...'}
          </p>
        </div>
      </div>
    );
  }

  if (googleUser && accessState === 'denied') {
    return (
      <CloudLoginGate
        studioName="SEU STUDIO"
        isLoading={isGoogleAuthLoading}
        unauthorizedEmail={googleUser.email}
        authErrorMessage={authErrorMessage}
        onSignInGoogle={() => handleSwitchGoogleAccount()}
        onSignOut={handleDisconnectGoogle}
      />
    );
  }

  if (!googleUser && !isInDemoMode) {
    return (
      <CloudLoginGate
        studioName="SEU STUDIO"
        isLoading={isGoogleAuthLoading}
        demoModeEnabled={effectiveDemoModeAllowed}
        demoInviteMessage={demoInviteErrorMessage}
        noticeMessage={toast}
        authErrorMessage={authErrorMessage}
        onSignInGoogle={() => handleConnectGoogle({switchAccount: true})}
        onEnterDemoMode={handleEnterDemoMode}
      />
    );
  }

  const navItems: {id: AppTab; label: string; mobileLabel: string; icon: React.ReactNode}[] = [
    {
      id: 'agenda',
      label: 'Agenda',
      mobileLabel: 'Agenda',
      icon: <CalendarDays className="w-[21px] h-[21px]" />,
    },
    {
      id: 'clientes',
      label: 'Clientes',
      mobileLabel: 'Clientes',
      icon: <Users className="w-[21px] h-[21px]" />,
    },
    {
      id: 'financeiro',
      label: 'Financeiro',
      mobileLabel: 'Financeiro',
      icon: <BarChart3 className="w-[21px] h-[21px]" />,
    },
    {
      id: 'config',
      label: 'Configurações',
      mobileLabel: 'Config',
      icon: <Settings className="w-[21px] h-[21px]" />,
    },
  ];

  const safeBgPhotoUrl = sanitizeSafeImageUrl(state.settings.backgroundPhotoUrl);
  const receiptClient = receiptTarget
    ? state.clients.find((c) => c.id === receiptTarget.clientId)
    : undefined;
  const receiptCompletedCount = receiptClient
    ? state.appointments.filter(
        (a) => a.clientId === receiptClient.id && a.status === 'completed'
      ).length
    : 0;

  return (
    <div className="relative min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {safeBgPhotoUrl && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 pointer-events-none bg-cover bg-center"
          style={{backgroundImage: `url("${safeBgPhotoUrl}")`}}
        >
          <div className="w-full h-full bg-[var(--bg-canvas)]/88 backdrop-blur-[2px]" />
        </div>
      )}

      {isInDemoMode && (
        <div className="relative z-40 bg-[var(--accent)] text-[var(--accent-ink)] px-4 py-2 text-xs font-medium">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Modo Teste — ambiente isolado (não conectado à conta real)
              </span>
            </div>
            <button
              type="button"
              onClick={() => exitDemoMode('Você saiu do modo teste.')}
              className="px-2.5 py-1 rounded-lg bg-black/15 hover:bg-black/25 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              <LogOut className="w-3 h-3" />
              <span>Sair do teste</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('agenda')}
            className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {state.settings.studioName || 'SEU STUDIO'}
          </button>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => openNewAppointment()}
              className="min-h-[40px] px-3.5 sm:px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Agendar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {activeTab === 'agenda' && (
          <AgendaView
            appointments={state.appointments}
            clients={state.clients}
            settings={state.settings}
            googleUser={googleUser}
            hasCalendarToken={hasCalendarToken}
            cloudStatus={cloudStatus}
            isGoogleAuthLoading={isGoogleAuthLoading}
            syncingAppointmentIds={syncingAppointmentIds}
            isBulkSyncing={isBulkSyncing}
            onConnectGoogle={handleConnectGoogle}
            onSwitchGoogleAccount={handleSwitchGoogleAccount}
            onDisconnectGoogle={handleDisconnectGoogle}
            onSyncSingleAppointment={handleSyncSingleAppointment}
            onBulkSyncAppointments={handleBulkSyncAppointments}
            onNewAppointment={(date, time, flexible) =>
              openNewAppointment(date, undefined, time, flexible)
            }
            onEditAppointment={(apt) => {
              setEditingAppointment(apt);
              setPreselectedTime(undefined);
              setPreselectedFlexible(false);
              setAppointmentModalOpen(true);
            }}
            onCheckoutAppointment={(apt) => setCheckoutAppointment(apt)}
            onRescheduleAppointment={(apt) =>
              setRescheduleCancelState({mode: 'reschedule', appointment: apt})
            }
            onCancelAppointment={(apt) =>
              setRescheduleCancelState({mode: 'cancel', appointment: apt})
            }
            onWhatsAppAppointment={(apt, client) =>
              setWhatsappTarget({client, appointment: apt})
            }
            onOpenReceipt={(apt, client) =>
              setReceiptTarget({appointment: apt, clientId: client.id})
            }
            onOpenClient={(client) => setSelectedClientId(client.id)}
            onNotify={notify}
          />
        )}

        {activeTab === 'clientes' && (
          <ClientsView
            clients={state.clients}
            appointments={state.appointments}
            settings={state.settings}
            onNewClient={() => {
              setEditingClient(null);
              setClientModalOpen(true);
            }}
            onSelectClient={(client) => setSelectedClientId(client.id)}
            onWhatsAppClient={(client) => setWhatsappTarget({client, appointment: null})}
          />
        )}

        {activeTab === 'financeiro' && (
          <FinanceView
            appointments={state.appointments}
            clients={state.clients}
            expenses={state.expenses}
            settings={state.settings}
            onAddExpense={handleAddExpense}
            onDeleteExpense={handleDeleteExpense}
            onOpenClient={(client) => setSelectedClientId(client.id)}
            onNotify={notify}
          />
        )}

        {activeTab === 'config' && (
          <SettingsView
            state={state}
            activeSection={settingsSection}
            onChangeSection={setSettingsSection}
            onUpdateSettings={handleUpdateSettings}
            onImportState={handleImportState}
            onClearData={handleClearData}
            onRestoreDemoData={handleRestoreDemoData}
            onNotify={notify}
            googleUser={googleUser}
            hasCalendarToken={hasCalendarToken}
            cloudStatus={cloudStatus}
            isGoogleAuthLoading={isGoogleAuthLoading}
            onConnectGoogle={handleConnectGoogle}
            onSwitchGoogleAccount={handleSwitchGoogleAccount}
            onDisconnectGoogle={handleDisconnectGoogle}
          />
        )}
      </main>

      {/* Fixed Bottom Tab Bar (Mobile Only) */}
      <nav
        aria-label="Navegação inferior"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-[60px]">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-16 md:top-20 right-4 z-50 max-w-xs rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] px-4 py-2.5 text-xs font-medium shadow-lg animate-sheet"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />

      {/* Modals */}
      <AppointmentModal
        isOpen={appointmentModalOpen}
        onClose={() => {
          setAppointmentModalOpen(false);
          setEditingAppointment(null);
          setPreselectedClientId(undefined);
          setPreselectedTime(undefined);
          setPreselectedFlexible(false);
        }}
        clients={state.clients}
        appointments={state.appointments}
        settings={state.settings}
        editingAppointment={editingAppointment}
        preselectedClientId={preselectedClientId}
        preselectedDate={preselectedDate}
        preselectedTime={preselectedTime}
        preselectedFlexible={preselectedFlexible}
        googleUser={googleUser}
        hasCalendarToken={hasCalendarToken}
        isGoogleAuthLoading={isGoogleAuthLoading}
        onConnectGoogle={handleConnectGoogle}
        onSaveAppointment={handleSaveAppointment}
        onQuickCreateClient={handleQuickCreateClient}
      />

      <CheckoutModal
        isOpen={Boolean(checkoutAppointment)}
        appointment={checkoutAppointment}
        client={
          checkoutAppointment
            ? state.clients.find((c) => c.id === checkoutAppointment.clientId)
            : undefined
        }
        settings={state.settings}
        onClose={() => setCheckoutAppointment(null)}
        onComplete={handleCompleteService}
      />

      <RescheduleCancelModal
        mode={rescheduleCancelState.mode}
        appointment={rescheduleCancelState.appointment}
        client={
          rescheduleCancelState.appointment
            ? state.clients.find((c) => c.id === rescheduleCancelState.appointment?.clientId)
            : undefined
        }
        appointments={state.appointments}
        clients={state.clients}
        settings={state.settings}
        googleUser={googleUser}
        hasCalendarToken={hasCalendarToken}
        isGoogleAuthLoading={isGoogleAuthLoading}
        onConnectGoogle={handleConnectGoogle}
        onClose={() => setRescheduleCancelState({mode: null, appointment: null})}
        onConfirmReschedule={handleConfirmReschedule}
        onConfirmCancel={handleConfirmCancel}
      />

      <ClientModal
        isOpen={clientModalOpen}
        onClose={() => {
          setClientModalOpen(false);
          setEditingClient(null);
        }}
        editingClient={editingClient}
        settings={state.settings}
        onSaveClient={handleSaveClient}
      />

      <ClientDetailSheet
        client={selectedClient}
        appointments={state.appointments}
        settings={state.settings}
        onClose={() => setSelectedClientId(null)}
        onEditClient={(client) => {
          setEditingClient(client);
          setClientModalOpen(true);
        }}
        onDeleteClient={handleDeleteClient}
        onBookForClient={(cid) => openNewAppointment(undefined, cid)}
        onOpenWhatsAppModal={(client, latestApt) =>
          setWhatsappTarget({client, appointment: latestApt})
        }
        onOpenReceipt={(apt, client) =>
          setReceiptTarget({appointment: apt, clientId: client.id})
        }
        onAddGalleryPhoto={handleAddGalleryPhoto}
        onRemoveGalleryPhoto={handleRemoveGalleryPhoto}
        onAddPackage={handleAddPackage}
        onRemovePackage={handleRemovePackage}
        onRedeemLoyalty={handleRedeemLoyalty}
        onManageAnamnesisFields={handleJumpToAnamnesisSettings}
      />

      <WhatsAppModal
        isOpen={Boolean(whatsappTarget)}
        onClose={() => setWhatsappTarget(null)}
        client={whatsappTarget?.client || null}
        appointment={whatsappTarget?.appointment || null}
        settings={state.settings}
        onNotify={notify}
      />

      <ReceiptModal
        isOpen={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        appointment={receiptTarget?.appointment || null}
        client={receiptClient}
        completedCountForClient={receiptCompletedCount}
        settings={state.settings}
        onNotify={notify}
      />

      {isInDemoMode && showDemoSeedPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-seed-prompt-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs px-4 py-6"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-5 animate-sheet">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                <Eye className="w-6 h-6" />
              </div>
              <h2
                id="demo-seed-prompt-title"
                className="font-display text-2xl font-semibold text-[var(--text-primary)]"
              >
                Deseja carregar os dados fictícios para o teste?
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                Você pode preencher o aplicativo com clientes, agendamentos e despesas de exemplo
                para explorar, ou começar com tudo vazio para testar cadastrando do zero.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setState(createSeedState(state.settings));
                  setShowDemoSeedPrompt(false);
                  notify('Dados fictícios carregados para o teste.');
                }}
                className="w-full min-h-[46px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold transition-colors cursor-pointer"
              >
                Sim, carregar dados fictícios
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDemoSeedPrompt(false);
                  notify('Modo teste iniciado vazio.');
                }}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs sm:text-sm font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                Não, começar vazio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
