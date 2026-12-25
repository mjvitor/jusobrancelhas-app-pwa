import React, {useEffect, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  CalendarCheck2,
  Camera,
  ClipboardList,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Image as ImageIcon,
  Link2,
  LogOut,
  MessageSquareText,
  Minus,
  Package,
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AnamnesisQuestion,
  AnamnesisQuestionType,
  GoogleCalendarUser,
  PackageTemplate,
  ServiceItem,
  SettingsSection,
  StudioSettings,
  StudioState,
  WhatsAppTemplate,
} from '../types';
import {
  compressImageFile,
  formatCurrency,
  generateId,
  THEME_OPTIONS,
  toDateKey,
} from '../lib/utils';
import {DEFAULT_PRO_AVATAR, DEFAULT_STUDIO_BANNER} from '../lib/seedData';
import {validateBackupJson} from '../lib/db';
import {exportStudioToExcel} from '../lib/exportExcel';
import {Avatar} from './Avatar';
import {PWAInstallButton} from './PWAInstallButton';
import {GoogleSignInButton} from './GoogleSignInButton';
import {
  addAllowedAccount,
  ADMIN_EMAIL,
  createDemoInvite,
  isAdminEmail,
  PRIMARY_STUDIO_EMAIL,
  removeAllowedAccount,
  revokeDemoInvite,
  subscribeAllowedAccounts,
  subscribeDemoInvites,
  type AllowedAccountEntry,
  type CloudSyncStatus,
  type DemoInviteEntry,
} from '../lib/cloudSync';

interface SettingsViewProps {
  state: StudioState;
  activeSection: SettingsSection;
  onChangeSection: (section: SettingsSection) => void;
  onUpdateSettings: (next: StudioSettings) => void;
  onImportState: (next: StudioState) => void;
  onClearData: () => void;
  onRestoreDemoData: () => void;
  onNotify: (msg: string) => void;
  googleUser: GoogleCalendarUser | null;
  hasCalendarToken: boolean;
  cloudStatus: CloudSyncStatus;
  isGoogleAuthLoading: boolean;
  onConnectGoogle: () => Promise<boolean>;
  onSwitchGoogleAccount: () => Promise<boolean>;
  onDisconnectGoogle: () => Promise<void>;
}

const TEMPLATE_VARS = ['{nome}', '{servico}', '{data}', '{hora}', '{local}', '{valor_restante}'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  activeSection,
  onChangeSection,
  onUpdateSettings,
  onImportState,
  onClearData,
  onRestoreDemoData,
  onNotify,
  googleUser,
  hasCalendarToken,
  cloudStatus,
  isGoogleAuthLoading,
  onConnectGoogle,
  onSwitchGoogleAccount,
  onDisconnectGoogle,
}) => {
  const {settings} = state;

  // Service state
  const [srvName, setSrvName] = useState('');
  const [srvDuration, setSrvDuration] = useState('45');
  const [srvPrice, setSrvPrice] = useState('');
  const [editingSrvId, setEditingSrvId] = useState<string | null>(null);

  // Payment method & Expense category inputs
  const [newMethod, setNewMethod] = useState('');
  const [newExpCat, setNewExpCat] = useState('');

  // Anamnesis question input
  const [qLabel, setQLabel] = useState('');
  const [qType, setQType] = useState<AnamnesisQuestionType>('boolean_detail');
  const [qPlaceholder, setQPlaceholder] = useState('');
  const [qOptionsText, setQOptionsText] = useState('');
  const [editingQId, setEditingQId] = useState<string | null>(null);

  // WhatsApp template input
  const [tplName, setTplName] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [editingTplId, setEditingTplId] = useState<string | null>(null);

  // Package template state
  const [pkgTplName, setPkgTplName] = useState('');
  const [pkgTplSessions, setPkgTplSessions] = useState('4');
  const [pkgTplPrice, setPkgTplPrice] = useState('');
  const [editingPkgTplId, setEditingPkgTplId] = useState<string | null>(null);

  // New working hours shift inputs
  const [newShiftStart, setNewShiftStart] = useState('14:00');
  const [newShiftEnd, setNewShiftEnd] = useState('17:00');
  const [expandedCustomDay, setExpandedCustomDay] = useState<number | null>(null);
  const [dayShiftStart, setDayShiftStart] = useState('09:00');
  const [dayShiftEnd, setDayShiftEnd] = useState('13:00');

  // Confirmations
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSeed, setConfirmSeed] = useState(false);

  // Admin-only Authorized Emails & Individual Demo Invites management
  const userIsAdmin = isAdminEmail(googleUser?.email);
  const [allowedAccounts, setAllowedAccounts] = useState<AllowedAccountEntry[]>([]);
  const [newAllowedEmail, setNewAllowedEmail] = useState('');
  const [newAllowedLabel, setNewAllowedLabel] = useState('');
  const [isSavingAllowedEmail, setIsSavingAllowedEmail] = useState(false);
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);

  const [demoInvites, setDemoInvites] = useState<DemoInviteEntry[]>([]);
  const [newInviteLabel, setNewInviteLabel] = useState('');
  const [newInviteHours, setNewInviteHours] = useState<number | null>(24);
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [confirmRevokeInvite, setConfirmRevokeInvite] = useState<string | null>(null);

  useEffect(() => {
    if (!userIsAdmin) {
      setAllowedAccounts([]);
      setDemoInvites([]);
      return;
    }
    const unsubAllowed = subscribeAllowedAccounts(
      (entries) => setAllowedAccounts(entries),
      () => onNotify('Não foi possível carregar a lista de e-mails autorizados.')
    );
    const unsubInvites = subscribeDemoInvites(
      (entries) => setDemoInvites(entries),
      () => onNotify('Não foi possível carregar os links de teste.')
    );
    return () => {
      unsubAllowed();
      unsubInvites();
    };
  }, [userIsAdmin, onNotify]);

  const buildDemoInviteUrl = (code: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?teste=${code}`;
  };

  const handleCopyInviteLink = async (code: string, label?: string) => {
    const url = buildDemoInviteUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      onNotify(label ? `Link de teste para "${label}" copiado!` : 'Link de teste copiado!');
    } catch {
      onNotify(`Link: ${url}`);
    }
  };

  const handleCreateDemoInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInviteLabel.trim()) return;
    setIsCreatingInvite(true);
    try {
      const created = await createDemoInvite(newInviteLabel, newInviteHours);
      setNewInviteLabel('');
      await handleCopyInviteLink(created.code, created.label);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Não foi possível criar o link de teste agora.'
      );
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleRevokeDemoInvite = async (code: string, label: string) => {
    try {
      await revokeDemoInvite(code);
      setConfirmRevokeInvite(null);
      onNotify(`Link de teste de "${label}" revogado imediatamente.`);
    } catch {
      onNotify('Não foi possível revogar este link agora.');
    }
  };

  const formatInviteExpiry = (expiresAtMs: number | null): {text: string; expired: boolean} => {
    if (expiresAtMs === null) {
      return {text: 'Ativo · sem prazo', expired: false};
    }
    if (expiresAtMs <= Date.now()) {
      return {text: 'Expirado', expired: true};
    }
    const d = new Date(expiresAtMs);
    const dateStr = d.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'});
    const timeStr = d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
    return {text: `Ativo até ${dateStr} às ${timeStr}`, expired: false};
  };

  const handleAddAllowedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleUser?.email || !newAllowedEmail.trim()) return;
    setIsSavingAllowedEmail(true);
    try {
      await addAllowedAccount(googleUser.email, newAllowedEmail, newAllowedLabel);
      setNewAllowedEmail('');
      setNewAllowedLabel('');
      setConfirmRemoveEmail(null);
      onNotify('E-mail autorizado com sucesso! Já pode fazer login.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Não foi possível autorizar este e-mail.'
      );
    } finally {
      setIsSavingAllowedEmail(false);
    }
  };

  const handleRemoveAllowedEmail = async (email: string) => {
    if (!googleUser?.email) return;
    try {
      await removeAllowedAccount(googleUser.email, email);
      setConfirmRemoveEmail(null);
      onNotify(`Acesso de ${email} removido.`);
    } catch {
      onNotify('Não foi possível remover este e-mail agora.');
    }
  };

  const primaryAccountDoc = allowedAccounts.find((e) => e.email === PRIMARY_STUDIO_EMAIL);
  const isPrimaryAuthorized = primaryAccountDoc ? primaryAccountDoc.active : true;
  const activeExtraAccounts = allowedAccounts.filter(
    (e) => e.email !== PRIMARY_STUDIO_EMAIL && e.active
  );

  // Loyalty goal local string state (prevents mobile keyboard snapping back to 5 when clearing)
  const [loyaltyGoalInput, setLoyaltyGoalInput] = useState(String(settings.loyaltyGoal));

  useEffect(() => {
    setLoyaltyGoalInput(String(settings.loyaltyGoal));
  }, [settings.loyaltyGoal]);

  const loyaltyEnabled = settings.loyaltyEnabled !== false;
  const packagesEnabled = settings.packagesEnabled !== false;
  const scheduleEnabled = settings.scheduleEnabled !== false;
  const workingDays = settings.workingDays ?? [2, 3, 4, 5, 6];
  const workingHours = [...(settings.workingHours ?? [])].sort((a, b) =>
    a.start.localeCompare(b.start)
  );
  const workingHoursByDay = settings.workingHoursByDay ?? {};
  const bufferMinutes = settings.bufferMinutes ?? 0;

  const patchSettings = (partial: Partial<StudioSettings>) => {
    onUpdateSettings({...settings, ...partial});
  };

  const handleImageChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'profilePhotoUrl' | 'bannerPhotoUrl' | 'backgroundPhotoUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const maxDim = field === 'profilePhotoUrl' ? 600 : 1200;
      const compressed = await compressImageFile(file, maxDim, 0.82);
      patchSettings({[field]: compressed});
      onNotify('Imagem atualizada com sucesso.');
    } catch {
      onNotify('Não foi possível processar a imagem.');
    }
  };

  // Services CRUD
  const handleSaveService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvName.trim()) return;
    const item: ServiceItem = {
      id: editingSrvId || generateId('srv'),
      name: srvName.trim(),
      durationMinutes: Math.max(5, Number(srvDuration) || 30),
      price: Math.max(0, Number(srvPrice.replace(',', '.')) || 0),
    };
    const next = editingSrvId
      ? settings.services.map((s) => (s.id === editingSrvId ? item : s))
      : [...settings.services, item];
    patchSettings({services: next});
    setSrvName('');
    setSrvDuration('45');
    setSrvPrice('');
    setEditingSrvId(null);
    onNotify(editingSrvId ? 'Serviço atualizado.' : 'Serviço adicionado ao catálogo.');
  };

  const startEditService = (srv: ServiceItem) => {
    setEditingSrvId(srv.id);
    setSrvName(srv.name);
    setSrvDuration(String(srv.durationMinutes));
    setSrvPrice(String(srv.price));
  };

  const removeService = (id: string) => {
    if (settings.services.length <= 1) {
      onNotify('Mantenha pelo menos um serviço no catálogo.');
      return;
    }
    patchSettings({services: settings.services.filter((s) => s.id !== id)});
  };

  // Package Templates CRUD
  const handleSavePackageTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgTplName.trim()) return;
    const item: PackageTemplate = {
      id: editingPkgTplId || generateId('pkgtpl'),
      name: pkgTplName.trim(),
      totalSessions: Math.max(1, Number(pkgTplSessions) || 4),
      price: Math.max(0, Number(pkgTplPrice.replace(',', '.')) || 0),
    };
    const currentList = settings.packageTemplates || [];
    const next = editingPkgTplId
      ? currentList.map((p) => (p.id === editingPkgTplId ? item : p))
      : [...currentList, item];
    patchSettings({packageTemplates: next});
    setPkgTplName('');
    setPkgTplSessions('4');
    setPkgTplPrice('');
    setEditingPkgTplId(null);
    onNotify(editingPkgTplId ? 'Modelo de pacote atualizado.' : 'Modelo de pacote adicionado.');
  };

  const startEditPackageTemplate = (tpl: PackageTemplate) => {
    setEditingPkgTplId(tpl.id);
    setPkgTplName(tpl.name);
    setPkgTplSessions(String(tpl.totalSessions));
    setPkgTplPrice(String(tpl.price));
  };

  const removePackageTemplate = (id: string) => {
    patchSettings({
      packageTemplates: (settings.packageTemplates || []).filter((p) => p.id !== id),
    });
    onNotify('Modelo de pacote removido.');
  };

  // Working Hours CRUD
  const toggleWorkingDay = (dayIdx: number) => {
    const next = workingDays.includes(dayIdx)
      ? workingDays.filter((d) => d !== dayIdx)
      : [...workingDays, dayIdx].sort((a, b) => a - b);
    patchSettings({workingDays: next});
  };

  const handleUpdateShift = (id: string, field: 'start' | 'end', value: string) => {
    if (!/^\d{2}:\d{2}$/.test(value)) return;
    const target = workingHours.find((r) => r.id === id);
    if (!target) return;
    const nextStart = field === 'start' ? value : target.start;
    const nextEnd = field === 'end' ? value : target.end;
    if (nextStart >= nextEnd) {
      onNotify('O horário final do turno deve ser maior que o horário inicial.');
      return;
    }
    const next = workingHours
      .map((r) => (r.id === id ? {...r, start: nextStart, end: nextEnd} : r))
      .sort((a, b) => a.start.localeCompare(b.start));
    patchSettings({workingHours: next});
  };

  const handleAddShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{2}:\d{2}$/.test(newShiftStart) || !/^\d{2}:\d{2}$/.test(newShiftEnd)) return;
    if (newShiftStart >= newShiftEnd) {
      onNotify('O horário final precisa ser maior que o horário inicial.');
      return;
    }
    const next = [
      ...workingHours,
      {id: generateId('shift'), start: newShiftStart, end: newShiftEnd},
    ].sort((a, b) => a.start.localeCompare(b.start));
    patchSettings({workingHours: next});
    onNotify(`Turno ${newShiftStart} às ${newShiftEnd} adicionado.`);
  };

  const removeShift = (id: string) => {
    if (workingHours.length <= 1) {
      onNotify('Mantenha pelo menos um turno de funcionamento (ou desative a escala acima).');
      return;
    }
    patchSettings({workingHours: workingHours.filter((r) => r.id !== id)});
  };

  const applyWorkingHoursPreset = (preset: 'afternoon' | 'full' | 'split') => {
    const presets = {
      afternoon: [{id: 'shift_tarde', start: '14:00', end: '17:00'}],
      full: [{id: 'shift_integral', start: '09:00', end: '18:00'}],
      split: [
        {id: 'shift_manha', start: '09:00', end: '12:00'},
        {id: 'shift_tarde', start: '13:30', end: '18:00'},
      ],
    };
    const labels = {
      afternoon: 'Turno 14:00 às 17:00 aplicado (você pode ajustar os horários abaixo).',
      full: 'Turno contínuo 09:00 às 18:00 aplicado.',
      split: 'Turnos Manhã (09:00–12:00) e Tarde (13:30–18:00) aplicados.',
    };
    patchSettings({workingHours: presets[preset]});
    onNotify(labels[preset]);
  };

  // Per-weekday custom working hours handlers
  const enableCustomDayHours = (dayIdx: number) => {
    const initial =
      dayIdx === 6
        ? [{id: generateId(`shift_d${dayIdx}`), start: '09:00', end: '13:00'}]
        : workingHours.length > 0
          ? workingHours.map((r) => ({...r, id: generateId(`shift_d${dayIdx}`)}))
          : [{id: generateId(`shift_d${dayIdx}`), start: '14:00', end: '17:00'}];
    patchSettings({
      workingHoursByDay: {
        ...workingHoursByDay,
        [dayIdx]: initial,
      },
    });
    setExpandedCustomDay(dayIdx);
  };

  const resetCustomDayHours = (dayIdx: number) => {
    const next = {...workingHoursByDay};
    delete next[dayIdx];
    patchSettings({workingHoursByDay: next});
    onNotify('Dia voltou a usar o turno padrão.');
  };

  const handleUpdateDayShift = (
    dayIdx: number,
    id: string,
    field: 'start' | 'end',
    value: string
  ) => {
    if (!/^\d{2}:\d{2}$/.test(value)) return;
    const list = workingHoursByDay[dayIdx] ?? [];
    const target = list.find((r) => r.id === id);
    if (!target) return;
    const nextStart = field === 'start' ? value : target.start;
    const nextEnd = field === 'end' ? value : target.end;
    if (nextStart >= nextEnd) {
      onNotify('O horário final do turno deve ser maior que o horário inicial.');
      return;
    }
    const nextList = list
      .map((r) => (r.id === id ? {...r, start: nextStart, end: nextEnd} : r))
      .sort((a, b) => a.start.localeCompare(b.start));
    patchSettings({
      workingHoursByDay: {
        ...workingHoursByDay,
        [dayIdx]: nextList,
      },
    });
  };

  const handleAddDayShift = (e: React.FormEvent, dayIdx: number) => {
    e.preventDefault();
    if (!/^\d{2}:\d{2}$/.test(dayShiftStart) || !/^\d{2}:\d{2}$/.test(dayShiftEnd)) return;
    if (dayShiftStart >= dayShiftEnd) {
      onNotify('O horário final precisa ser maior que o horário inicial.');
      return;
    }
    const list = workingHoursByDay[dayIdx] ?? [];
    const nextList = [
      ...list,
      {id: generateId(`shift_d${dayIdx}`), start: dayShiftStart, end: dayShiftEnd},
    ].sort((a, b) => a.start.localeCompare(b.start));
    patchSettings({
      workingHoursByDay: {
        ...workingHoursByDay,
        [dayIdx]: nextList,
      },
    });
    onNotify(`Turno ${dayShiftStart}–${dayShiftEnd} adicionado.`);
  };

  const removeDayShift = (dayIdx: number, id: string) => {
    const list = workingHoursByDay[dayIdx] ?? [];
    if (list.length <= 1) {
      resetCustomDayHours(dayIdx);
      return;
    }
    patchSettings({
      workingHoursByDay: {
        ...workingHoursByDay,
        [dayIdx]: list.filter((r) => r.id !== id),
      },
    });
  };

  // Payment Methods CRUD
  const handleAddMethod = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newMethod.trim();
    if (!cleaned) return;
    if (settings.paymentMethods.some((m) => m.toLowerCase() === cleaned.toLowerCase())) {
      onNotify('Essa forma de pagamento já existe.');
      return;
    }
    patchSettings({paymentMethods: [...settings.paymentMethods, cleaned]});
    setNewMethod('');
    onNotify('Forma de pagamento adicionada.');
  };

  const removeMethod = (method: string) => {
    if (settings.paymentMethods.length <= 1) {
      onNotify('Mantenha pelo menos uma forma de pagamento.');
      return;
    }
    patchSettings({paymentMethods: settings.paymentMethods.filter((m) => m !== method)});
  };

  // Expense Categories CRUD
  const handleAddExpCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newExpCat.trim();
    if (!cleaned) return;
    if (settings.expenseCategories.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      onNotify('Essa categoria já existe.');
      return;
    }
    patchSettings({expenseCategories: [...settings.expenseCategories, cleaned]});
    setNewExpCat('');
    onNotify('Categoria de despesa adicionada.');
  };

  const removeExpCategory = (cat: string) => {
    if (settings.expenseCategories.length <= 1) {
      onNotify('Mantenha pelo menos uma categoria.');
      return;
    }
    patchSettings({expenseCategories: settings.expenseCategories.filter((c) => c !== cat)});
  };

  // Anamnesis Questions CRUD + Reorder
  const handleSaveQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qLabel.trim()) return;
    const parsedOptions =
      qType === 'select'
        ? qOptionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    if (qType === 'select' && (!parsedOptions || parsedOptions.length < 2)) {
      onNotify('Informe pelo menos 2 opções separadas por vírgula.');
      return;
    }

    const item: AnamnesisQuestion = {
      id: editingQId || generateId('q'),
      label: qLabel.trim(),
      type: qType,
      detailPlaceholder: qPlaceholder.trim() || undefined,
      options: parsedOptions,
    };
    const next = editingQId
      ? settings.anamnesisQuestions.map((q) => (q.id === editingQId ? item : q))
      : [...settings.anamnesisQuestions, item];
    patchSettings({anamnesisQuestions: next});
    setQLabel('');
    setQType('boolean_detail');
    setQPlaceholder('');
    setQOptionsText('');
    setEditingQId(null);
    onNotify(editingQId ? 'Campo atualizado.' : 'Campo adicionado à ficha da cliente.');
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= settings.anamnesisQuestions.length) return;
    const copy = [...settings.anamnesisQuestions];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    patchSettings({anamnesisQuestions: copy});
  };

  // WhatsApp Templates CRUD
  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplBody.trim()) return;
    const item: WhatsAppTemplate = {
      id: editingTplId || generateId('tpl'),
      name: tplName.trim(),
      body: tplBody.trim(),
    };
    const next = editingTplId
      ? settings.whatsappTemplates.map((t) => (t.id === editingTplId ? item : t))
      : [...settings.whatsappTemplates, item];
    patchSettings({whatsappTemplates: next});
    setTplName('');
    setTplBody('');
    setEditingTplId(null);
    onNotify(editingTplId ? 'Modelo atualizado.' : 'Modelo salvo.');
  };

  // Export / Import JSON & Excel
  const handleExportBackup = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ju-sobrancelhas-backup-${toDateKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Backup JSON exportado com sucesso.');
  };

  const handleExportExcel = () => {
    exportStudioToExcel({
      appointments: state.appointments,
      clients: state.clients,
      expenses: state.expenses,
      settings: state.settings,
      periodLabel: 'Histórico Completo',
      fileSuffix: 'completo',
    });
    onNotify('Planilha Excel (.xlsx) completa exportada.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateBackupJson(text);
      onImportState(validated);
      onNotify('Backup importado e restaurado com sucesso.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao importar backup.');
    } finally {
      e.target.value = '';
    }
  };

  const sections: {
    id: SettingsSection;
    label: string;
    hint: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'visual',
      label: 'Identidade e Tema',
      hint: 'Cores, fotos e endereço',
      icon: <Palette className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'anamnesis',
      label: 'Ficha Técnica',
      hint: 'Campos de alergia e anamnese',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'services',
      label: 'Serviços e Regras',
      hint: 'Preços, pacotes e fidelidade',
      icon: <Scissors className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'whatsapp',
      label: 'Mensagens WhatsApp',
      hint: 'Textos prontos e variáveis',
      icon: <MessageSquareText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'data',
      label: 'Backup, Excel e App',
      hint: 'Exportar .xlsx, JSON e PWA',
      icon: <Database className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)] leading-tight">
          Configurações do Estúdio
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
          Todas as áreas de personalização visíveis em um toque
        </p>
      </div>

      {/* 100% Visible Grid Section Navigation — Zero horizontal swiping required! */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {sections.map((sec) => {
          const active = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => onChangeSection(sec.id)}
              className={`min-h-[68px] p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>
                  {sec.icon}
                </span>
                <span className="text-xs font-semibold text-[var(--text-primary)] leading-tight">
                  {sec.label}
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)] leading-snug">
                {sec.hint}
              </span>
            </button>
          );
        })}
      </div>

      {/* 1. IDENTIDADE E TEMA */}
      {activeSection === 'visual' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Dados do Estúdio
            </h2>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="set-studio-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Nome do estúdio
                </label>
                <input
                  id="set-studio-name"
                  type="text"
                  value={settings.studioName}
                  onChange={(e) => patchSettings({studioName: e.target.value})}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="set-pro-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Nome da profissional
                </label>
                <input
                  id="set-pro-name"
                  type="text"
                  value={settings.professionalName}
                  onChange={(e) => patchSettings({professionalName: e.target.value})}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="set-address"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Endereço padrão do salão / estúdio
                </label>
                <input
                  id="set-address"
                  type="text"
                  value={settings.defaultAddress}
                  onChange={(e) => patchSettings({defaultAddress: e.target.value})}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar
                    src={settings.profilePhotoUrl}
                    name={settings.professionalName || settings.studioName || 'SEU STUDIO'}
                    size="lg"
                  />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Foto de perfil
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Exibida no topo da agenda
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Alterar</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageChange(e, 'profilePhotoUrl')}
                      className="sr-only"
                    />
                  </label>
                  {settings.profilePhotoUrl !== DEFAULT_PRO_AVATAR && (
                    <button
                      type="button"
                      onClick={() => patchSettings({profilePhotoUrl: DEFAULT_PRO_AVATAR})}
                      title="Restaurar padrão"
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Banner do estúdio
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer">
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Trocar banner</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageChange(e, 'bannerPhotoUrl')}
                        className="sr-only"
                      />
                    </label>
                    {settings.bannerPhotoUrl !== DEFAULT_STUDIO_BANNER && (
                      <button
                        type="button"
                        onClick={() => patchSettings({bannerPhotoUrl: DEFAULT_STUDIO_BANNER})}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Padrão
                      </button>
                    )}
                  </div>
                </div>
                <img
                  src={settings.bannerPhotoUrl || DEFAULT_STUDIO_BANNER}
                  alt="Preview do banner"
                  referrerPolicy="no-referrer"
                  className="w-full h-28 object-cover rounded-xl border border-[var(--border-hairline)]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Paleta de Cores e Fundo
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Escolha o tema que mais combina com a identidade do seu estúdio
              </p>
            </div>

            <div className="space-y-2.5">
              {THEME_OPTIONS.map((t) => {
                const active = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      patchSettings({theme: t.id});
                      onNotify(`Tema "${t.name}" aplicado.`);
                    }}
                    className={`w-full min-h-[58px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {t.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">{t.description}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          style={{backgroundColor: hex}}
                          className="w-5 h-5 rounded-full border border-black/15"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Imagem de plano de fundo (opcional)
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Aplicada suavemente atrás dos cards mantendo alta leitura
                  </div>
                </div>
                <label className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Escolher</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageChange(e, 'backgroundPhotoUrl')}
                    className="sr-only"
                  />
                </label>
              </div>
              {settings.backgroundPhotoUrl && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={settings.backgroundPhotoUrl}
                      alt="Fundo personalizado"
                      referrerPolicy="no-referrer"
                      className="w-12 h-9 object-cover rounded-lg"
                    />
                    <span className="text-xs text-[var(--text-secondary)]">
                      Imagem de fundo ativa
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => patchSettings({backgroundPhotoUrl: ''})}
                    className="min-h-[36px] px-2.5 rounded-lg text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10 cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. FICHA TÉCNICA PARAMETRIZÁVEL */}
      {activeSection === 'anamnesis' && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5 max-w-3xl">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Campos da Ficha Técnica (Anamnese)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Adicione, edite, reordene ou remova os campos ligados a cada cliente (como alergia,
              sensibilidade, tipo de pele ou qualquer pergunta personalizada).
            </p>
          </div>

          <form
            onSubmit={handleSaveQuestion}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {editingQId ? 'Editando campo da ficha' : 'Adicionar novo campo à ficha'}
            </div>
            <input
              type="text"
              required
              placeholder="Ex: Usa ácidos no rosto? / É gestante? / Cor de henna favorita"
              value={qLabel}
              onChange={(e) => setQLabel(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value as AnamnesisQuestionType)}
                className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="boolean_detail">Sim / Não + campo de detalhe</option>
                <option value="select">Lista de opções (botões de escolha)</option>
                <option value="text">Texto curto livre</option>
              </select>

              {qType === 'select' ? (
                <input
                  type="text"
                  required
                  placeholder="Opções separadas por vírgula (ex: Normal, Oleosa, Seca)"
                  value={qOptionsText}
                  onChange={(e) => setQOptionsText(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              ) : (
                <input
                  type="text"
                  placeholder="Dica do campo (opcional)"
                  value={qPlaceholder}
                  onChange={(e) => setQPlaceholder(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingQId ? 'Salvar Alteração' : 'Adicionar Campo'}</span>
              </button>
              {editingQId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingQId(null);
                    setQLabel('');
                    setQPlaceholder('');
                    setQOptionsText('');
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="divide-y divide-[var(--border-hairline)]">
            {settings.anamnesisQuestions.map((q, index) => (
              <div key={q.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">{q.label}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {q.type === 'boolean_detail'
                      ? 'Sim/Não + detalhe'
                      : q.type === 'select'
                        ? `Opções: ${(q.options || []).join(', ')}`
                        : 'Texto curto'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveQuestion(index, -1)}
                    aria-label="Mover para cima"
                    className="min-h-[36px] min-w-[34px] rounded-lg border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === settings.anamnesisQuestions.length - 1}
                    onClick={() => moveQuestion(index, 1)}
                    aria-label="Mover para baixo"
                    className="min-h-[36px] min-w-[34px] rounded-lg border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQId(q.id);
                      setQLabel(q.label);
                      setQType(q.type);
                      setQPlaceholder(q.detailPlaceholder || '');
                      setQOptionsText((q.options || []).join(', '));
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      patchSettings({
                        anamnesisQuestions: settings.anamnesisQuestions.filter(
                          (item) => item.id !== q.id
                        ),
                      })
                    }
                    aria-label={`Remover ${q.label}`}
                    className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. SERVIÇOS, PACOTES, PAGAMENTOS, FIDELIDADE E DESPESAS */}
      {activeSection === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left Column: Services Catalog + Packages Catalog */}
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Catálogo de Serviços
              </h2>

              <form
                onSubmit={handleSaveService}
                className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
              >
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  {editingSrvId ? 'Editando serviço' : 'Adicionar novo serviço'}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Nome do serviço (ex: Design com Henna)"
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min="5"
                    placeholder="Duração (min)"
                    value={srvDuration}
                    onChange={(e) => setSrvDuration(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="Valor (R$)"
                    value={srvPrice}
                    onChange={(e) => setSrvPrice(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 min-h-[42px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{editingSrvId ? 'Salvar Alteração' : 'Adicionar Serviço'}</span>
                  </button>
                  {editingSrvId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSrvId(null);
                        setSrvName('');
                        setSrvDuration('45');
                        setSrvPrice('');
                      }}
                      className="min-h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>

              <div className="divide-y divide-[var(--border-hairline)]">
                {settings.services.map((srv) => (
                  <div key={srv.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {srv.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] tabular-nums">
                        {srv.durationMinutes} min · {formatCurrency(srv.price)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditService(srv)}
                        className="min-h-[38px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => removeService(srv.id)}
                        aria-label={`Remover ${srv.name}`}
                        className="min-h-[38px] min-w-[38px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pacotes de Sessões */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Package className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <span>Pacotes de Sessões</span>
                </h2>
                <button
                  type="button"
                  role="switch"
                  aria-checked={packagesEnabled}
                  onClick={() => {
                    const nextEnabled = !packagesEnabled;
                    patchSettings({packagesEnabled: nextEnabled});
                    onNotify(
                      nextEnabled
                        ? 'Pacotes de Sessões ativados.'
                        : 'Pacotes de Sessões desativados.'
                    );
                  }}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0 cursor-pointer ${
                    packagesEnabled
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                  }`}
                >
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                      packagesEnabled
                        ? 'bg-[var(--accent)] justify-end'
                        : 'bg-[var(--border-hairline)] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                  </span>
                  <span>{packagesEnabled ? 'Ativo' : 'Desativado'}</span>
                </button>
              </div>

              {packagesEnabled ? (
                <>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Cadastre seus pacotes padrão abaixo. Para vender um pacote a uma cliente, abra a
                    ficha dela em <strong>Clientes</strong> e toque em <strong>Novo Pacote</strong>.
                  </p>

                  <form
                    onSubmit={handleSavePackageTemplate}
                    className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
                  >
                    <div className="text-xs font-semibold text-[var(--text-secondary)]">
                      {editingPkgTplId ? 'Editando modelo de pacote' : 'Adicionar modelo de pacote'}
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Pacote 4 Designs com Henna"
                      value={pkgTplName}
                      onChange={(e) => setPkgTplName(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        placeholder="Qtd. sessões"
                        value={pkgTplSessions}
                        onChange={(e) =>
                          setPkgTplSessions(e.target.value.replace(/\D/g, '').slice(0, 2))
                        }
                        className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        placeholder="Valor total (R$)"
                        value={pkgTplPrice}
                        onChange={(e) => setPkgTplPrice(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="flex-1 min-h-[42px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{editingPkgTplId ? 'Salvar Alteração' : 'Adicionar Pacote'}</span>
                      </button>
                      {editingPkgTplId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPkgTplId(null);
                            setPkgTplName('');
                            setPkgTplSessions('4');
                            setPkgTplPrice('');
                          }}
                          className="min-h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </form>

                  <div className="divide-y divide-[var(--border-hairline)]">
                    {(settings.packageTemplates || []).length === 0 ? (
                      <p className="py-2 text-xs text-[var(--text-muted)]">
                        Nenhum modelo cadastrado ainda. Você também pode criar pacotes livres direto
                        na ficha de cada cliente.
                      </p>
                    ) : (
                      (settings.packageTemplates || []).map((tpl) => (
                        <div key={tpl.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {tpl.name}
                            </div>
                            <div className="text-xs text-[var(--text-muted)] tabular-nums">
                              {tpl.totalSessions}{' '}
                              {tpl.totalSessions === 1 ? 'sessão' : 'sessões'} ·{' '}
                              {formatCurrency(tpl.price)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditPackageTemplate(tpl)}
                              className="min-h-[38px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => removePackageTemplate(tpl.id)}
                              aria-label={`Remover ${tpl.name}`}
                              className="min-h-[38px] min-w-[38px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Os Pacotes de Sessões estão ocultos na ficha das clientes e na tela de
                  agendamento. Pacotes já registrados continuam salvos caso reative depois.
                </p>
              )}
            </div>
          </div>

          {/* Right Column: Schedule Grid + Loyalty + Payment Methods + Expense Categories */}
          <div className="space-y-5">
            {/* Horário de Funcionamento Inteligente */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <span>Horário de Funcionamento</span>
                </h2>
                <button
                  type="button"
                  role="switch"
                  aria-checked={scheduleEnabled}
                  onClick={() => {
                    const nextEnabled = !scheduleEnabled;
                    patchSettings({scheduleEnabled: nextEnabled});
                    onNotify(
                      nextEnabled
                        ? 'Horário de funcionamento ativado.'
                        : 'Horário de funcionamento desativado.'
                    );
                  }}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0 cursor-pointer ${
                    scheduleEnabled
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                  }`}
                >
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                      scheduleEnabled
                        ? 'bg-[var(--accent)] justify-end'
                        : 'bg-[var(--border-hairline)] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                  </span>
                  <span>{scheduleEnabled ? 'Ativo' : 'Desativado'}</span>
                </button>
              </div>

              {scheduleEnabled ? (
                <div className="space-y-4">
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Cadastre apenas seus dias e turnos de atendimento. O app calcula os intervalos
                    livres e sugere o <strong>melhor encaixe</strong> conforme a duração de cada
                    serviço — sem sobrepor horários.
                  </p>

                  {/* Dias da semana */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                      Dias de atendimento
                    </span>
                    <div className="grid grid-cols-7 gap-1.5">
                      {[
                        {idx: 0, label: 'Dom'},
                        {idx: 1, label: 'Seg'},
                        {idx: 2, label: 'Ter'},
                        {idx: 3, label: 'Qua'},
                        {idx: 4, label: 'Qui'},
                        {idx: 5, label: 'Sex'},
                        {idx: 6, label: 'Sáb'},
                      ].map((day) => {
                        const active = workingDays.includes(day.idx);
                        return (
                          <button
                            key={day.idx}
                            type="button"
                            onClick={() => toggleWorkingDay(day.idx)}
                            className={`min-h-[42px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            {day.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Turnos padrão de funcionamento */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        Turnos padrão ({workingHours.length})
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => applyWorkingHoursPreset('afternoon')}
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          14h–17h
                        </button>
                        <span className="text-[var(--text-muted)]">·</span>
                        <button
                          type="button"
                          onClick={() => applyWorkingHoursPreset('split')}
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          Manhã e Tarde
                        </button>
                        <span className="text-[var(--text-muted)]">·</span>
                        <button
                          type="button"
                          onClick={() => applyWorkingHoursPreset('full')}
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          09h–18h
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {workingHours.map((shift, idx) => (
                        <div
                          key={shift.id}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 flex items-center gap-2"
                        >
                          <span className="text-[11px] font-semibold text-[var(--text-muted)] shrink-0 px-1">
                            Turno {idx + 1}
                          </span>
                          <input
                            type="time"
                            aria-label={`Início do turno ${idx + 1}`}
                            value={shift.start}
                            onChange={(e) => handleUpdateShift(shift.id, 'start', e.target.value)}
                            className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                          />
                          <span className="text-xs text-[var(--text-muted)] shrink-0">às</span>
                          <input
                            type="time"
                            aria-label={`Fim do turno ${idx + 1}`}
                            value={shift.end}
                            onChange={(e) => handleUpdateShift(shift.id, 'end', e.target.value)}
                            className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                          />
                          {workingHours.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeShift(shift.id)}
                              aria-label={`Remover turno ${idx + 1}`}
                              className="min-h-[38px] min-w-[38px] rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Adicionar novo turno (ex: dividir manhã e tarde) */}
                    <form
                      onSubmit={handleAddShift}
                      className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2"
                    >
                      <input
                        type="time"
                        required
                        aria-label="Início do novo turno"
                        value={newShiftStart}
                        onChange={(e) => setNewShiftStart(e.target.value)}
                        className="flex-1 min-w-[100px] min-h-[40px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <span className="text-xs text-[var(--text-muted)] shrink-0">às</span>
                      <input
                        type="time"
                        required
                        aria-label="Fim do novo turno"
                        value={newShiftEnd}
                        onChange={(e) => setNewShiftEnd(e.target.value)}
                        className="flex-1 min-w-[100px] min-h-[40px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="submit"
                        className="w-full sm:w-auto min-h-[40px] px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar turno</span>
                      </button>
                    </form>
                  </div>

                  {/* Horário personalizado por dia (ex: Sábado) */}
                  {workingDays.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                      <div>
                        <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                          Horário personalizado por dia (opcional)
                        </span>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Use quando algum dia tiver turno diferente do padrão (ex.: Sábado só de
                          manhã).
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        {[
                          {idx: 0, label: 'Domingo'},
                          {idx: 1, label: 'Segunda'},
                          {idx: 2, label: 'Terça'},
                          {idx: 3, label: 'Quarta'},
                          {idx: 4, label: 'Quinta'},
                          {idx: 5, label: 'Sexta'},
                          {idx: 6, label: 'Sábado'},
                        ]
                          .filter((d) => workingDays.includes(d.idx))
                          .map((day) => {
                            const customList = workingHoursByDay[day.idx];
                            const hasCustom = Boolean(customList && customList.length > 0);
                            const isExpanded = expandedCustomDay === day.idx;
                            const summaryText = hasCustom
                              ? customList!.map((s) => `${s.start}–${s.end}`).join(' · ')
                              : `Padrão (${workingHours.map((s) => `${s.start}–${s.end}`).join(' · ')})`;

                            return (
                              <div
                                key={day.idx}
                                className={`rounded-xl border transition-colors ${
                                  hasCustom
                                    ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/25'
                                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                                }`}
                              >
                                <div className="px-3 py-2 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                                      {day.label}
                                    </div>
                                    <div
                                      className={`text-[11px] tabular-nums truncate ${
                                        hasCustom
                                          ? 'text-[var(--accent)] font-medium'
                                          : 'text-[var(--text-muted)]'
                                      }`}
                                    >
                                      {summaryText}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {hasCustom ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedCustomDay(isExpanded ? null : day.idx)
                                          }
                                          className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
                                        >
                                          {isExpanded ? 'Fechar' : 'Editar'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => resetCustomDayHours(day.idx)}
                                          className="min-h-[34px] px-2 rounded-lg text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                        >
                                          Padrão
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => enableCustomDayHours(day.idx)}
                                        className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 text-[11px] font-semibold text-[var(--accent)] cursor-pointer"
                                      >
                                        Personalizar
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {hasCustom && isExpanded && (
                                  <div className="px-3 pb-3 pt-2 border-t border-[var(--border-hairline)]/70 space-y-2">
                                    {customList!.map((shift, sIdx) => (
                                      <div
                                        key={shift.id}
                                        className="flex items-center gap-2"
                                      >
                                        <input
                                          type="time"
                                          aria-label={`Início ${day.label} turno ${sIdx + 1}`}
                                          value={shift.start}
                                          onChange={(e) =>
                                            handleUpdateDayShift(
                                              day.idx,
                                              shift.id,
                                              'start',
                                              e.target.value
                                            )
                                          }
                                          className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                                        />
                                        <span className="text-xs text-[var(--text-muted)] shrink-0">
                                          às
                                        </span>
                                        <input
                                          type="time"
                                          aria-label={`Fim ${day.label} turno ${sIdx + 1}`}
                                          value={shift.end}
                                          onChange={(e) =>
                                            handleUpdateDayShift(
                                              day.idx,
                                              shift.id,
                                              'end',
                                              e.target.value
                                            )
                                          }
                                          className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => removeDayShift(day.idx, shift.id)}
                                          aria-label={`Remover turno de ${day.label}`}
                                          className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center shrink-0 cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ))}

                                    <form
                                      onSubmit={(e) => handleAddDayShift(e, day.idx)}
                                      className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pt-1"
                                    >
                                      <input
                                        type="time"
                                        required
                                        aria-label={`Novo início ${day.label}`}
                                        value={dayShiftStart}
                                        onChange={(e) => setDayShiftStart(e.target.value)}
                                        className="flex-1 min-w-[90px] min-h-[36px] rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-numeric text-[var(--text-primary)]"
                                      />
                                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                                        às
                                      </span>
                                      <input
                                        type="time"
                                        required
                                        aria-label={`Novo fim ${day.label}`}
                                        value={dayShiftEnd}
                                        onChange={(e) => setDayShiftEnd(e.target.value)}
                                        className="flex-1 min-w-[90px] min-h-[36px] rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-numeric text-[var(--text-primary)]"
                                      />
                                      <button
                                        type="submit"
                                        className="w-full sm:w-auto min-h-[36px] px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                                      >
                                        <Plus className="w-3 h-3" />
                                        <span>+ Turno</span>
                                      </button>
                                    </form>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Intervalo entre clientes (buffer) */}
                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        Intervalo entre clientes (higienização)
                      </span>
                      <span className="text-[11px] font-numeric text-[var(--text-muted)]">
                        {bufferMinutes === 0 ? 'Sem intervalo' : `${bufferMinutes} min`}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[0, 5, 10, 15, 20].map((mins) => {
                        const active = bufferMinutes === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => patchSettings({bufferMinutes: mins})}
                            className={`min-h-[40px] rounded-xl border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            {mins === 0 ? '0 min' : `${mins} min`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  O controle de expediente está desativado. Você poderá digitar qualquer horário
                  livremente no agendamento (ainda com aviso caso haja conflito no mesmo horário).
                </p>
              )}
            </div>

            {/* Cartão Fidelidade */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Award className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <span>Cartão Fidelidade</span>
                </h2>
                <button
                  type="button"
                  role="switch"
                  aria-checked={loyaltyEnabled}
                  onClick={() => {
                    const nextEnabled = !loyaltyEnabled;
                    patchSettings({loyaltyEnabled: nextEnabled});
                    onNotify(
                      nextEnabled
                        ? 'Cartão Fidelidade ativado.'
                        : 'Cartão Fidelidade desativado.'
                    );
                  }}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0 cursor-pointer ${
                    loyaltyEnabled
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                  }`}
                >
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                      loyaltyEnabled ? 'bg-[var(--accent)] justify-end' : 'bg-[var(--border-hairline)] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                  </span>
                  <span>{loyaltyEnabled ? 'Ativo' : 'Desativado'}</span>
                </button>
              </div>

              {loyaltyEnabled ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="loyalty-goal"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      Meta de visitas
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Diminuir meta de visitas"
                        disabled={settings.loyaltyGoal <= 1}
                        onClick={() => {
                          const next = Math.max(1, settings.loyaltyGoal - 1);
                          setLoyaltyGoalInput(String(next));
                          patchSettings({loyaltyGoal: next});
                        }}
                        className="min-h-[44px] min-w-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        id="loyalty-goal"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={loyaltyGoalInput}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                          setLoyaltyGoalInput(digits);
                          const parsed = Number(digits);
                          if (digits !== '' && parsed >= 1 && parsed <= 50) {
                            patchSettings({loyaltyGoal: parsed});
                          }
                        }}
                        onBlur={() => {
                          const parsed = Number(loyaltyGoalInput);
                          const valid =
                            loyaltyGoalInput !== '' && parsed >= 1
                              ? Math.min(50, parsed)
                              : settings.loyaltyGoal || 5;
                          setLoyaltyGoalInput(String(valid));
                          if (valid !== settings.loyaltyGoal) {
                            patchSettings({loyaltyGoal: valid});
                          }
                        }}
                        className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-center text-sm font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        aria-label="Aumentar meta de visitas"
                        disabled={settings.loyaltyGoal >= 50}
                        onClick={() => {
                          const next = Math.min(50, settings.loyaltyGoal + 1);
                          setLoyaltyGoalInput(String(next));
                          patchSettings({loyaltyGoal: next});
                        }}
                        className="min-h-[44px] min-w-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="loyalty-reward"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      Benefício ao completar
                    </label>
                    <input
                      id="loyalty-reward"
                      type="text"
                      value={settings.loyaltyRewardLabel}
                      onChange={(e) => patchSettings({loyaltyRewardLabel: e.target.value})}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  O Cartão Fidelidade está oculto na ficha das clientes e nos comprovantes. O
                  histórico continua preservado caso queira reativar depois.
                </p>
              )}
            </div>

            {/* Formas de Pagamento */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Formas de Pagamento
              </h2>
              <form onSubmit={handleAddMethod} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Ex: Link de Pagamento..."
                  value={newMethod}
                  onChange={(e) => setNewMethod(e.target.value)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Adicionar
                </button>
              </form>
              <div className="divide-y divide-[var(--border-hairline)]">
                {settings.paymentMethods.map((method) => (
                  <div key={method} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">{method}</span>
                    <button
                      type="button"
                      onClick={() => removeMethod(method)}
                      aria-label={`Remover ${method}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Categorias de Despesas */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Categorias de Despesas
              </h2>
              <form onSubmit={handleAddExpCategory} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Ex: Cursos, Energia, Embalagens..."
                  value={newExpCat}
                  onChange={(e) => setNewExpCat(e.target.value)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Adicionar
                </button>
              </form>
              <div className="divide-y divide-[var(--border-hairline)]">
                {settings.expenseCategories.map((cat) => (
                  <div key={cat} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">{cat}</span>
                    <button
                      type="button"
                      onClick={() => removeExpCategory(cat)}
                      aria-label={`Remover ${cat}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. MODELOS WHATSAPP */}
      {activeSection === 'whatsapp' && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5 max-w-3xl">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Modelos de Mensagens WhatsApp
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Use variáveis dinâmicas para preencher automaticamente o nome, serviço, data, hora e
              valor restante.
            </p>
          </div>

          <form
            onSubmit={handleSaveTemplate}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {editingTplId ? 'Editando modelo' : 'Criar novo modelo'}
            </div>
            <input
              type="text"
              required
              placeholder="Título do modelo (ex: Aviso de Endereço)"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-muted)] mr-1">Inserir variável:</span>
              {TEMPLATE_VARS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setTplBody((prev) => `${prev}${prev ? ' ' : ''}${v}`)}
                  className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-numeric text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
                >
                  {v}
                </button>
              ))}
            </div>
            <textarea
              required
              rows={3}
              placeholder="Digite o texto da mensagem..."
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingTplId ? 'Salvar Modelo' : 'Adicionar Modelo'}</span>
              </button>
              {editingTplId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTplId(null);
                    setTplName('');
                    setTplBody('');
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="divide-y divide-[var(--border-hairline)]">
            {settings.whatsappTemplates.map((tpl) => (
              <div key={tpl.id} className="py-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">{tpl.name}</div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTplId(tpl.id);
                        setTplName(tpl.name);
                        setTplBody(tpl.body);
                      }}
                      className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patchSettings({
                          whatsappTemplates: settings.whatsappTemplates.filter(
                            (item) => item.id !== tpl.id
                          ),
                        })
                      }
                      aria-label={`Remover ${tpl.name}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{tpl.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. BACKUP, PLANILHA EXCEL E APP */}
      {activeSection === 'data' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Exportar Planilha e Backup
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Exporte todos os serviços, financeiro, despesas e clientes em Excel (.xlsx) ou
                faça backup completo em JSON.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#1F7A4D] hover:bg-[#19653F] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Exportar Planilha Completa (.xlsx)</span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Exportar Backup (JSON)</span>
              </button>

              <label className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer">
                <Upload className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Importar Backup</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportBackup}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                Dados de Exemplo e Limpeza
              </h3>

              <div className="flex flex-wrap items-center gap-2.5">
                {confirmSeed ? (
                  <div className="flex items-center gap-2 w-full">
                    <span className="text-xs text-[var(--text-secondary)] flex-1">
                      Substituir pelos dados de exemplo?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreDemoData();
                        setConfirmSeed(false);
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSeed(false)}
                      className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmSeed(true);
                      setConfirmClear(false);
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-[var(--accent)]" />
                    <span>Carregar Dados de Exemplo</span>
                  </button>
                )}

                {confirmClear ? (
                  <div className="flex items-center gap-2 w-full">
                    <span className="text-xs text-[var(--danger)] font-medium flex-1">
                      Apagar todas as clientes, agendamentos e despesas?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClearData();
                        setConfirmClear(false);
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[var(--danger)] text-white text-xs font-semibold cursor-pointer"
                    >
                      Apagar Tudo
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClear(true);
                      setConfirmSeed(false);
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-[var(--danger)]/35 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Limpar Todos os Dados</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <CalendarCheck2 className="w-5 h-5 text-[var(--accent)]" />
                  <span>Conta Google e Sincronização entre Aparelhos</span>
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                  Entre com a mesma conta Google em outro celular, tablet ou computador para acessar
                  e editar seus clientes, agenda, financeiro e turnos em tempo real — além de
                  sincronizar automaticamente com sua Google Agenda.
                </p>
              </div>

              {googleUser ? (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {googleUser.displayName}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {googleUser.email} ·{' '}
                      <span className="text-[var(--success)] font-medium">
                        {cloudStatus === 'connecting' || cloudStatus === 'syncing'
                          ? 'Sincronizando na nuvem...'
                          : cloudStatus === 'error'
                            ? 'Modo local (verifique a conexão)'
                            : 'Sincronização na nuvem ativa'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                      Para usar em outro aparelho, basta abrir o app e tocar em{' '}
                      <strong>Entrar com Google</strong> usando{' '}
                      <strong>{googleUser.email}</strong>. Google Agenda:{' '}
                      {hasCalendarToken ? 'ativa' : 'vinculada'}.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <GoogleSignInButton
                      compact
                      loading={isGoogleAuthLoading}
                      label="Trocar conta Google"
                      onClick={() => {
                        void onSwitchGoogleAccount();
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void onDisconnectGoogle();
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] hover:border-[var(--danger)]/35 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sair da conta</span>
                    </button>
                  </div>
                </div>
              ) : (
                <GoogleSignInButton
                  loading={isGoogleAuthLoading}
                  label="Entrar com Google para Sincronizar"
                  onClick={() => {
                    void onConnectGoogle();
                  }}
                />
              )}
            </div>

            {userIsAdmin && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
                    <span>Controle de Acesso (E-mails Autorizados)</span>
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    Painel exclusivo do administrador. Somente os e-mails abaixo podem entrar no
                    aplicativo; qualquer outro Google é bloqueado automaticamente no servidor.
                  </p>
                </div>

                {/* Individual Demo Invite Links Manager */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span>Links Individuais de Modo Teste</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      Gere um link exclusivo por pessoa com validade. O endereço normal continua
                      fechado só para login; ao revogar um link, só aquela pessoa é desconectada na
                      hora.
                    </p>
                  </div>

                  <form onSubmit={handleCreateDemoInvite} className="space-y-2.5">
                    <input
                      type="text"
                      required
                      maxLength={80}
                      placeholder="Para quem é o teste? (ex: Maria, Ana)"
                      value={newInviteLabel}
                      onChange={(e) => setNewInviteLabel(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            {label: '2h', hours: 2},
                            {label: '24h', hours: 24},
                            {label: '3 dias', hours: 72},
                            {label: 'Sem prazo', hours: null},
                          ] as const
                        ).map((opt) => {
                          const selected = newInviteHours === opt.hours;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => setNewInviteHours(opt.hours)}
                              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="submit"
                        disabled={isCreatingInvite}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isCreatingInvite ? 'Gerando...' : 'Gerar e Copiar Link'}</span>
                      </button>
                    </div>
                  </form>

                  {demoInvites.length > 0 && (
                    <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] pt-1">
                      {demoInvites.map((inv) => {
                        const status = formatInviteExpiry(inv.expiresAtMs);
                        return (
                          <div
                            key={inv.code}
                            className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {inv.label}
                              </div>
                              <div
                                className={`text-[11px] ${
                                  status.expired ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                                }`}
                              >
                                {status.text}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!status.expired && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleCopyInviteLink(inv.code, inv.label);
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  <span>Copiar link</span>
                                </button>
                              )}

                              {confirmRevokeInvite === inv.code ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void handleRevokeDemoInvite(inv.code, inv.label);
                                    }}
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--danger)] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRevokeInvite(null)}
                                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRevokeInvite(inv.code)}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-[var(--danger)]/30 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Revogar</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleAddAllowedEmail}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    Liberar novo e-mail Google
                  </div>
                  <input
                    type="email"
                    required
                    placeholder="exemplo@gmail.com"
                    value={newAllowedEmail}
                    onChange={(e) => setNewAllowedEmail(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="Identificação opcional (ex: Tablet, Assistente)"
                      value={newAllowedLabel}
                      onChange={(e) => setNewAllowedLabel(e.target.value)}
                      className="flex-1 min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="submit"
                      disabled={isSavingAllowedEmail}
                      className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isSavingAllowedEmail ? 'Salvando...' : 'Autorizar'}</span>
                    </button>
                  </div>
                </form>

                <div className="divide-y divide-[var(--border-hairline)]">
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {ADMIN_EMAIL}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Administrador principal (permanente)
                      </div>
                    </div>
                  </div>

                  {isPrimaryAuthorized && (
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {PRIMARY_STUDIO_EMAIL}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {primaryAccountDoc?.label || 'Profissional principal (liberado)'}
                        </div>
                      </div>
                      {confirmRemoveEmail === PRIMARY_STUDIO_EMAIL ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void handleRemoveAllowedEmail(PRIMARY_STUDIO_EMAIL);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[var(--danger)] text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveEmail(null)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveEmail(PRIMARY_STUDIO_EMAIL)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[var(--danger)]/30 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remover</span>
                        </button>
                      )}
                    </div>
                  )}

                  {activeExtraAccounts.map((entry) => (
                    <div
                      key={entry.email}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {entry.email}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {entry.label || 'E-mail autorizado'}
                        </div>
                      </div>
                      {confirmRemoveEmail === entry.email ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void handleRemoveAllowedEmail(entry.email);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[var(--danger)] text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveEmail(null)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveEmail(entry.email)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[var(--danger)]/30 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remover</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                  Aplicativo no Celular (PWA)
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                  Instale o {settings.studioName} na tela inicial do seu smartphone para abrir em
                  tela cheia como um aplicativo nativo e acessar seus dados mesmo offline.
                </p>
              </div>
              <PWAInstallButton variant="full" />
              <div className="pt-3 border-t border-[var(--border-hairline)] text-xs text-[var(--text-muted)] tabular-nums">
                Versão 1.4 · {state.clients.length} clientes · {state.appointments.length}{' '}
                agendamentos · {state.expenses.length} despesas
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
