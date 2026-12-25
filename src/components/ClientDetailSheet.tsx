import React, {useMemo, useState} from 'react';
import {
  Award,
  CalendarPlus,
  Camera,
  Edit3,
  Instagram,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Plus,
  ReceiptText,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  Appointment,
  BeforeAfterPhoto,
  Client,
  ClientPackage,
  StudioSettings,
} from '../types';
import {
  buildWhatsAppLink,
  compressImageFile,
  formatCurrency,
  formatDateBR,
  formatPhoneDisplay,
  generateId,
  getDaysSinceLastVisit,
  sanitizePhoneForTel,
  toDateKey,
} from '../lib/utils';
import {ModalSheet} from './ModalSheet';
import {Avatar} from './Avatar';

interface ClientDetailSheetProps {
  client: Client | null;
  appointments: Appointment[];
  settings: StudioSettings;
  onClose: () => void;
  onEditClient: (client: Client) => void;
  onDeleteClient: (clientId: string) => void;
  onBookForClient: (clientId: string) => void;
  onOpenWhatsAppModal: (client: Client, latestAppointment?: Appointment) => void;
  onOpenReceipt: (apt: Appointment, client: Client) => void;
  onAddGalleryPhoto: (clientId: string, photo: BeforeAfterPhoto) => void;
  onRemoveGalleryPhoto: (clientId: string, photoId: string) => void;
  onAddPackage: (clientId: string, pkg: ClientPackage) => void;
  onRemovePackage: (clientId: string, packageId: string) => void;
  onRedeemLoyalty: (clientId: string) => void;
  onManageAnamnesisFields: () => void;
}

export const ClientDetailSheet: React.FC<ClientDetailSheetProps> = ({
  client,
  appointments,
  settings,
  onClose,
  onEditClient,
  onDeleteClient,
  onBookForClient,
  onOpenWhatsAppModal,
  onOpenReceipt,
  onAddGalleryPhoto,
  onRemoveGalleryPhoto,
  onAddPackage,
  onRemovePackage,
  onRedeemLoyalty,
  onManageAnamnesisFields,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Gallery upload form
  const [showPhotoForm, setShowPhotoForm] = useState(false);
  const [beforeUrl, setBeforeUrl] = useState('');
  const [afterUrl, setAfterUrl] = useState('');
  const [photoService, setPhotoService] = useState('');
  const [photoNotes, setPhotoNotes] = useState('');

  // Package creation form
  const [showPkgForm, setShowPkgForm] = useState(false);
  const [pkgName, setPkgName] = useState('');
  const [pkgSessions, setPkgSessions] = useState('4');
  const [pkgPrice, setPkgPrice] = useState('');
  const [pkgMethod, setPkgMethod] = useState(settings.paymentMethods[0] || 'Pix');
  const [pkgNotes, setPkgNotes] = useState('');

  const clientAppointments = useMemo(() => {
    if (!client) return [];
    return appointments
      .filter((a) => a.clientId === client.id)
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        return cmp !== 0 ? cmp : b.time.localeCompare(a.time);
      });
  }, [client, appointments]);

  const stats = useMemo(() => {
    const completed = clientAppointments.filter((a) => a.status === 'completed');
    const totalSpent =
      completed.reduce((acc, a) => {
        const dep = a.depositPaid ? a.depositAmount : 0;
        const rem = a.completion?.remainingPaid ?? Math.max(0, a.totalPrice - dep);
        const tip = a.completion?.tipAmount ?? 0;
        return acc + dep + rem + tip;
      }, 0) + (client ? client.packages.reduce((s, p) => s + p.pricePaid, 0) : 0);
    const ratings = completed
      .map((a) => a.completion?.rating)
      .filter((r): r is number => typeof r === 'number');
    const avgRating =
      ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
    const daysSince = client ? getDaysSinceLastVisit(client.id, appointments) : null;

    const goal = Math.max(1, settings.loyaltyGoal || 5);
    const redemptions = client?.loyaltyRedemptions || 0;
    const currentCycleVisits = Math.max(0, completed.length - redemptions * goal);
    const canRedeem = currentCycleVisits >= goal;

    return {
      completedCount: completed.length,
      totalSpent,
      avgRating,
      daysSince,
      goal,
      redemptions,
      currentCycleVisits,
      canRedeem,
    };
  }, [client, clientAppointments, appointments, settings.loyaltyGoal]);

  if (!client) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, side: 'before' | 'after') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file, 900, 0.8);
    if (side === 'before') setBeforeUrl(compressed);
    else setAfterUrl(compressed);
  };

  const handleSavePhoto = () => {
    if (!beforeUrl && !afterUrl) return;
    onAddGalleryPhoto(client.id, {
      id: generateId('gal'),
      date: toDateKey(new Date()),
      serviceName: photoService.trim() || 'Evolução do Design',
      beforeUrl: beforeUrl || undefined,
      afterUrl: afterUrl || undefined,
      notes: photoNotes.trim() || undefined,
    });
    setBeforeUrl('');
    setAfterUrl('');
    setPhotoService('');
    setPhotoNotes('');
    setShowPhotoForm(false);
  };

  const handleSavePackage = (e: React.FormEvent) => {
    e.preventDefault();
    const sessions = Math.max(1, Number(pkgSessions) || 4);
    const price = Math.max(0, Number(pkgPrice.replace(',', '.')) || 0);
    if (!pkgName.trim()) return;
    onAddPackage(client.id, {
      id: generateId('pkg'),
      name: pkgName.trim(),
      totalSessions: sessions,
      usedSessions: 0,
      pricePaid: price,
      paymentMethod: pkgMethod,
      purchasedAt: toDateKey(new Date()),
      notes: pkgNotes.trim() || undefined,
    });
    setPkgName('');
    setPkgSessions('4');
    setPkgPrice('');
    setPkgNotes('');
    setShowPkgForm(false);
  };

  const directWaUrl = buildWhatsAppLink(client.phone);
  const telUrl = `tel:${sanitizePhoneForTel(client.phone)}`;

  return (
    <ModalSheet
      isOpen={Boolean(client)}
      onClose={() => {
        setConfirmDelete(false);
        onClose();
      }}
      title={client.name}
      subtitle={formatPhoneDisplay(client.phone)}
      maxWidthClass="md:max-w-2xl"
    >
      <div className="space-y-6">
        {/* Top Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <Avatar src={client.photoUrl} name={client.name} size="xl" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
              <span className="tabular-nums font-medium text-[var(--text-primary)]">
                {stats.completedCount} atendimento{stats.completedCount === 1 ? '' : 's'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-numeric font-semibold text-[var(--text-primary)]">
                {formatCurrency(stats.totalSpent)}
              </span>
              {stats.avgRating !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {stats.avgRating.toFixed(1)}
                  </span>
                </>
              )}
            </div>

            {stats.daysSince !== null && (
              <p
                className={`text-xs font-medium ${
                  stats.daysSince >= 18 ? 'text-[var(--warning)]' : 'text-[var(--text-muted)]'
                }`}
              >
                Última visita há {stats.daysSince} {stats.daysSince === 1 ? 'dia' : 'dias'}
                {stats.daysSince >= 18 ? ' · Retorno indicado' : ''}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
              {client.instagram && (
                <span className="inline-flex items-center gap-1">
                  <Instagram className="w-3.5 h-3.5" />
                  {client.instagram}
                </span>
              )}
              {client.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {client.address}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Ergonomic Quick Actions Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <a
            href={directWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3 rounded-xl bg-[#1F7A4D] hover:bg-[#19653F] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={() => onOpenWhatsAppModal(client, clientAppointments[0])}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span>Mensagens</span>
          </button>

          <a
            href={telUrl}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Phone className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span>Ligar</span>
          </a>

          <button
            type="button"
            onClick={() => {
              onClose();
              onBookForClient(client.id);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4 shrink-0" />
            <span>Agendar</span>
          </button>
        </div>

        {/* Cartão Fidelidade */}
        {settings.loyaltyEnabled !== false && (
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>Cartão Fidelidade</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {stats.canRedeem
                    ? `Meta atingida! Benefício: ${settings.loyaltyRewardLabel}`
                    : `${Math.min(stats.currentCycleVisits, stats.goal)} de ${stats.goal} visitas · ${settings.loyaltyRewardLabel}`}
                </p>
              </div>
              {stats.redemptions > 0 && (
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                  {stats.redemptions} resgate{stats.redemptions === 1 ? '' : 's'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {Array.from({length: stats.goal}).map((_, idx) => {
                const filled = idx < stats.currentCycleVisits;
                return (
                  <div
                    key={idx}
                    className={`w-9 h-9 rounded-full border flex items-center justify-center font-numeric text-xs font-semibold ${
                      filled
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                    }`}
                  >
                    {idx + 1}
                  </div>
                );
              })}
            </div>

            {stats.canRedeem && (
              <button
                type="button"
                onClick={() => onRedeemLoyalty(client.id)}
                className="w-full min-h-[42px] rounded-xl bg-[var(--success)] text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Registrar Resgate do Benefício e Iniciar Novo Ciclo
              </button>
            )}
          </section>
        )}

        {/* Pacotes de Manutenção */}
        {settings.packagesEnabled !== false && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[var(--accent)]" />
                <span>Pacotes de Sessões</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPkgForm((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline min-h-[36px] px-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showPkgForm ? 'Fechar' : 'Novo Pacote'}</span>
              </button>
            </div>

            {showPkgForm && (
              <form
                onSubmit={handleSavePackage}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3"
              >
                {(settings.packageTemplates || []).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Escolher modelo configurado (ou preencher abaixo)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(settings.packageTemplates || []).map((tpl) => {
                        const selected = pkgName === tpl.name;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              setPkgName(tpl.name);
                              setPkgSessions(String(tpl.totalSessions));
                              setPkgPrice(String(tpl.price));
                            }}
                            className={`min-h-[42px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">{tpl.name}</div>
                            <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                              {tpl.totalSessions} sessões · {formatCurrency(tpl.price)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  required
                  placeholder="Nome do pacote (ex: Pacote 4 Designs com Henna)"
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="Sessões"
                    value={pkgSessions}
                    onChange={(e) =>
                      setPkgSessions(e.target.value.replace(/\D/g, '').slice(0, 2))
                    }
                    className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)]"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="Valor (R$)"
                    value={pkgPrice}
                    onChange={(e) => setPkgPrice(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)]"
                  />
                  <select
                    value={pkgMethod}
                    onChange={(e) => setPkgMethod(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                  >
                    {settings.paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="Observação (opcional)"
                  value={pkgNotes}
                  onChange={(e) => setPkgNotes(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
                >
                  Salvar Pacote
                </button>
              </form>
            )}

            {client.packages.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Nenhum pacote registrado. Ao cadastrar um pacote, você poderá dar baixa automática a
                cada atendimento concluído.
              </p>
            ) : (
              <div className="space-y-2.5">
                {client.packages.map((pkg) => {
                  const remaining = Math.max(0, pkg.totalSessions - pkg.usedSessions);
                  const pct = Math.min(100, (pkg.usedSessions / pkg.totalSessions) * 100);
                  return (
                    <div
                      key={pkg.id}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {pkg.name}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] tabular-nums">
                            Pago {formatCurrency(pkg.pricePaid)} ({pkg.paymentMethod}) em{' '}
                            {formatDateBR(pkg.purchasedAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemovePackage(client.id, pkg.id)}
                          aria-label="Excluir pacote"
                          className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span
                          className={
                            remaining > 0
                              ? 'font-semibold text-[var(--accent)]'
                              : 'text-[var(--success)] font-medium'
                          }
                        >
                          {remaining > 0
                            ? `${remaining} sessão${remaining === 1 ? '' : 'es'} restante${remaining === 1 ? '' : 's'}`
                            : 'Pacote concluído'}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          {pkg.usedSessions}/{pkg.totalSessions} utilizadas
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div
                          style={{width: `${pct}%`}}
                          className="h-full rounded-full bg-[var(--accent)]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {client.notes && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1">
              Observações da cliente
            </div>
            <p className="text-sm text-[var(--text-primary)] leading-relaxed">{client.notes}</p>
          </div>
        )}

        {/* Ficha Técnica (Anamnese) com atalho direto para parametrizar */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Ficha Técnica
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onManageAnamnesisFields();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] min-h-[36px] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Personalizar campos</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditClient(client);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline min-h-[36px] cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar respostas</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {settings.anamnesisQuestions.length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-muted)]">
                Nenhuma pergunta configurada. Toque em "Personalizar campos" para criar.
              </div>
            ) : (
              settings.anamnesisQuestions.map((q) => {
                const ans = client.anamnesis[q.id];
                const labelVal = !ans
                  ? 'Em branco'
                  : ans.value === 'yes'
                    ? 'Sim'
                    : ans.value === 'no'
                      ? 'Não'
                      : ans.value;
                return (
                  <div key={q.id} className="p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-secondary)]">
                        {q.label}
                      </div>
                      {ans?.detail && (
                        <p className="text-xs text-[var(--text-primary)] mt-1">{ans.detail}</p>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        !ans
                          ? 'text-[var(--warning)]'
                          : ans.value === 'yes'
                            ? 'text-[var(--danger)]'
                            : ans.value === 'no'
                              ? 'text-[var(--success)]'
                              : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {labelVal}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Galeria Antes e Depois */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Galeria Antes e Depois
            </h3>
            <button
              type="button"
              onClick={() => setShowPhotoForm((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline min-h-[36px] px-2 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showPhotoForm ? 'Fechar' : 'Adicionar Fotos'}</span>
            </button>
          </div>

          {showPhotoForm && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                {(['before', 'after'] as const).map((side) => {
                  const url = side === 'before' ? beforeUrl : afterUrl;
                  return (
                    <label
                      key={side}
                      className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] h-28 flex flex-col items-center justify-center gap-1 text-xs text-[var(--text-secondary)] cursor-pointer overflow-hidden"
                    >
                      {url ? (
                        <img
                          src={url}
                          alt={side === 'before' ? 'Antes' : 'Depois'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <>
                          <Camera className="w-5 h-5 text-[var(--accent)]" />
                          <span>{side === 'before' ? 'Foto Antes' : 'Foto Depois'}</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUpload(e, side)}
                        className="sr-only"
                      />
                    </label>
                  );
                })}
              </div>
              <input
                type="text"
                placeholder="Serviço (ex: Brow Lamination)"
                value={photoService}
                onChange={(e) => setPhotoService(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
              />
              <input
                type="text"
                placeholder="Nota curta (opcional)"
                value={photoNotes}
                onChange={(e) => setPhotoNotes(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                disabled={!beforeUrl && !afterUrl}
                onClick={handleSavePhoto}
                className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Salvar na Galeria
              </button>
            </div>
          )}

          {client.gallery.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Nenhuma foto de antes e depois registrada ainda.
            </p>
          ) : (
            <div className="space-y-3">
              {client.gallery.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      {item.serviceName || 'Evolução'} · {formatDateBR(item.date)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveGalleryPhoto(client.id, item.id)}
                      aria-label="Excluir registro da galeria"
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {item.beforeUrl && (
                      <div className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">Antes</span>
                        <img
                          src={item.beforeUrl}
                          alt="Antes"
                          referrerPolicy="no-referrer"
                          className="w-full h-36 object-cover rounded-xl border border-[var(--border-hairline)]"
                        />
                      </div>
                    )}
                    {item.afterUrl && (
                      <div className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">Depois</span>
                        <img
                          src={item.afterUrl}
                          alt="Depois"
                          referrerPolicy="no-referrer"
                          className="w-full h-36 object-cover rounded-xl border border-[var(--border-hairline)]"
                        />
                      </div>
                    )}
                  </div>
                  {item.notes && (
                    <p className="text-xs text-[var(--text-secondary)]">{item.notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Histórico de Atendimentos */}
        <section className="space-y-2.5">
          <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Histórico de Atendimentos
          </h3>
          {clientAppointments.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Ainda não há atendimentos registrados para esta cliente.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              {clientAppointments.map((apt) => (
                <div key={apt.id} className="p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {apt.serviceNames.join(' + ')}
                    </div>
                    <div className="font-numeric text-xs font-semibold text-[var(--text-primary)] shrink-0">
                      {apt.packageName ? 'Pacote' : formatCurrency(apt.totalPrice)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    <span>
                      {formatDateBR(apt.date)} às {apt.time}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        apt.status === 'completed'
                          ? 'text-[var(--success)] font-medium'
                          : apt.status === 'cancelled'
                            ? 'text-[var(--danger)] font-medium'
                            : 'text-[var(--accent)] font-medium'
                      }
                    >
                      {apt.status === 'completed'
                        ? 'Concluído'
                        : apt.status === 'cancelled'
                          ? `Cancelado (${apt.cancellation?.requestedBy === 'client' ? 'cliente' : 'profissional'})`
                          : 'Agendado'}
                    </span>
                    {apt.completion && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-500">
                          <Star className="w-3 h-3 fill-amber-400" />
                          {apt.completion.rating}
                        </span>
                      </>
                    )}
                    {apt.completion && apt.completion.tipAmount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>+{formatCurrency(apt.completion.tipAmount)} caixinha</span>
                      </>
                    )}
                  </div>
                  {apt.completion?.notes && (
                    <p className="text-xs text-[var(--text-secondary)]">{apt.completion.notes}</p>
                  )}
                  {apt.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(apt, client)}
                      className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      <ReceiptText className="w-3.5 h-3.5" />
                      <span>Ver / enviar comprovante</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Danger Zone */}
        <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEditClient(client);
            }}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-2 cursor-pointer"
          >
            <Edit3 className="w-4 h-4" />
            <span>Editar Cadastro</span>
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--danger)] font-medium">Excluir cliente?</span>
              <button
                type="button"
                onClick={() => {
                  onDeleteClient(client.id);
                  setConfirmDelete(false);
                  onClose();
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--danger)] text-white text-xs font-semibold cursor-pointer"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Excluir cliente</span>
            </button>
          )}
        </div>
      </div>
    </ModalSheet>
  );
};
