import React, {useMemo, useState} from 'react';
import {
  ChevronRight,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Star,
  UserPlus,
  X,
} from 'lucide-react';
import type {Appointment, Client, StudioSettings} from '../types';
import {
  formatCurrency,
  formatPhoneDisplay,
  getDaysSinceLastVisit,
  sanitizePhoneForTel,
} from '../lib/utils';
import {Avatar} from './Avatar';

type ClientFilter = 'all' | 'return_due' | 'pending_anamnesis';

interface ClientsViewProps {
  clients: Client[];
  appointments: Appointment[];
  settings: StudioSettings;
  onNewClient: () => void;
  onSelectClient: (client: Client) => void;
  onWhatsAppClient: (client: Client) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  appointments,
  settings,
  onNewClient,
  onSelectClient,
  onWhatsAppClient,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ClientFilter>('all');

  const clientMetrics = useMemo(() => {
    const map = new Map<
      string,
      {
        completedCount: number;
        totalSpent: number;
        avgRating: number | null;
        daysSince: number | null;
        pendingAnamnesis: boolean;
      }
    >();

    for (const c of clients) {
      const completed = appointments.filter(
        (a) => a.clientId === c.id && a.status === 'completed'
      );
      const totalSpent = completed.reduce((acc, a) => {
        const dep = a.depositPaid ? a.depositAmount : 0;
        const rem = a.completion?.remainingPaid ?? Math.max(0, a.totalPrice - dep);
        const tip = a.completion?.tipAmount ?? 0;
        return acc + dep + rem + tip;
      }, 0);
      const ratings = completed
        .map((a) => a.completion?.rating)
        .filter((r): r is number => typeof r === 'number');
      const avgRating =
        ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
      const daysSince = getDaysSinceLastVisit(c.id, appointments);
      const pendingAnamnesis = settings.anamnesisQuestions.some(
        (q) => !c.anamnesis[q.id] || !c.anamnesis[q.id].value
      );
      map.set(c.id, {
        completedCount: completed.length,
        totalSpent,
        avgRating,
        daysSince,
        pendingAnamnesis,
      });
    }
    return map;
  }, [clients, appointments, settings.anamnesisQuestions]);

  const filteredClients = useMemo(() => {
    const normalizeText = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const q = normalizeText(search.trim());
    const qDigits = search.replace(/\D/g, '');
    return clients
      .filter((c) => {
        if (q) {
          const matchesName = normalizeText(c.name).includes(q);
          const matchesPhone =
            qDigits.length > 0 && c.phone.replace(/\D/g, '').includes(qDigits);
          const matchesInstagram = normalizeText(c.instagram || '').includes(q);
          if (!matchesName && !matchesPhone && !matchesInstagram) return false;
        }
        const m = clientMetrics.get(c.id);
        if (filter === 'return_due') {
          return m?.daysSince !== null && m?.daysSince !== undefined && m.daysSince >= 18;
        }
        if (filter === 'pending_anamnesis') {
          return Boolean(m?.pendingAnamnesis);
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [clients, search, filter, clientMetrics]);

  const returnDueCount = useMemo(
    () =>
      clients.filter((c) => {
        const d = clientMetrics.get(c.id)?.daysSince;
        return d !== null && d !== undefined && d >= 18;
      }).length,
    [clients, clientMetrics]
  );

  const pendingAnamnesisCount = useMemo(
    () => clients.filter((c) => Boolean(clientMetrics.get(c.id)?.pendingAnamnesis)).length,
    [clients, clientMetrics]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)] leading-tight">
            Clientes e Ficha Técnica
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5 tabular-nums">
            {clients.length} cadastrada{clients.length === 1 ? '' : 's'}
            {returnDueCount > 0 && ` · ${returnDueCount} com retorno indicado`}
          </p>
        </div>

        <button
          type="button"
          onClick={onNewClient}
          className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          <span>Nova Cliente</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar por nome, telefone ou Instagram..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-10 pr-10 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpar busca"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] shrink-0">
          {(
            [
              {id: 'all', label: `Todas (${clients.length})`},
              {id: 'return_due', label: `Retorno (${returnDueCount})`},
              {id: 'pending_anamnesis', label: `Ficha (${pendingAnamnesisCount})`},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Client Cards Grid */}
      {filteredClients.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {clients.length === 0
              ? 'Nenhuma cliente cadastrada ainda.'
              : 'Nenhuma cliente encontrada com esse filtro.'}
          </p>
          {clients.length > 0 && (search || filter !== 'all') ? (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilter('all');
              }}
              className="min-h-[44px] px-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Limpar filtros</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onNewClient}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Cadastrar Primeira Cliente</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredClients.map((client) => {
            const m = clientMetrics.get(client.id)!;
            const telUrl = `tel:${sanitizePhoneForTel(client.phone)}`;

            return (
              <article
                key={client.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3.5 hover:border-[var(--accent)]/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectClient(client)}
                  className="flex items-start gap-3 text-left group cursor-pointer"
                >
                  <Avatar src={client.photoUrl} name={client.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                        {client.name}
                      </h2>
                      <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums truncate">
                      {formatPhoneDisplay(client.phone)}
                      {client.instagram ? ` · ${client.instagram}` : ''}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                      <span>
                        {m.completedCount} serviço{m.completedCount === 1 ? '' : 's'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-numeric text-[var(--text-primary)] font-medium">
                        {formatCurrency(m.totalSpent)}
                      </span>
                      {m.avgRating !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 text-amber-500">
                            <Star className="w-3 h-3 fill-amber-400" />
                            {m.avgRating.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Maintenance alert / Pending anamnesis quiet text */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      {m.daysSince !== null ? (
                        <span
                          className={
                            m.daysSince >= 18
                              ? 'text-[var(--warning)] font-medium'
                              : 'text-[var(--text-muted)]'
                          }
                        >
                          Última visita há {m.daysSince} {m.daysSince === 1 ? 'dia' : 'dias'}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">Sem atendimento concluído</span>
                      )}
                      {m.pendingAnamnesis && (
                        <>
                          <span className="text-[var(--text-muted)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[var(--warning)]">Ficha pendente</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onWhatsAppClient(client)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[#1F7A4D] dark:text-[#62C393] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>WhatsApp</span>
                  </button>

                  <a
                    href={telUrl}
                    className="min-h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    <span>Ligar</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
