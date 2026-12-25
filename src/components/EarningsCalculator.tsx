import React, {useEffect, useMemo, useState} from 'react';
import {Minus, Plus, RotateCcw, Target, Trash2} from 'lucide-react';
import type {ServiceItem} from '../types';
import {formatCurrency, generateId} from '../lib/utils';

interface CustomCalcItem {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

interface PersistedCalcState {
  goalAmount: string;
  serviceQuantities: Record<string, number>;
  customItems: CustomCalcItem[];
}

const STORAGE_KEY = 'ju_sobrancelhas_goal_calc_v1';

function loadPersistedCalc(): PersistedCalcState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {goalAmount: '', serviceQuantities: {}, customItems: []};
    const parsed = JSON.parse(raw) as Partial<PersistedCalcState>;
    return {
      goalAmount: typeof parsed.goalAmount === 'string' ? parsed.goalAmount : '',
      serviceQuantities:
        parsed.serviceQuantities && typeof parsed.serviceQuantities === 'object'
          ? parsed.serviceQuantities
          : {},
      customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
    };
  } catch {
    return {goalAmount: '', serviceQuantities: {}, customItems: []};
  }
}

interface EarningsCalculatorProps {
  services: ServiceItem[];
}

export const EarningsCalculator: React.FC<EarningsCalculatorProps> = ({services}) => {
  const initial = useMemo(() => loadPersistedCalc(), []);
  const [goalAmount, setGoalAmount] = useState<string>(initial.goalAmount);
  const [serviceQuantities, setServiceQuantities] = useState<Record<string, number>>(
    initial.serviceQuantities
  );
  const [customItems, setCustomItems] = useState<CustomCalcItem[]>(initial.customItems);

  // New custom service form
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');

  useEffect(() => {
    try {
      const payload: PersistedCalcState = {goalAmount, serviceQuantities, customItems};
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [goalAmount, serviceQuantities, customItems]);

  const setServiceQty = (serviceId: string, nextQty: number) => {
    const clamped = Math.max(0, Math.min(999, Math.floor(nextQty)));
    setServiceQuantities((prev) => ({...prev, [serviceId]: clamped}));
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(customPrice.replace(',', '.'));
    const parsedQty = Math.max(1, Number(customQty) || 1);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) return;

    const item: CustomCalcItem = {
      id: generateId('calc'),
      name: customName.trim() || 'Serviço avulso',
      unitPrice: parsedPrice,
      quantity: Math.min(999, Math.floor(parsedQty)),
    };
    setCustomItems((prev) => [...prev, item]);
    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
  };

  const updateCustomItemQty = (id: string, delta: number) => {
    setCustomItems((prev) =>
      prev
        .map((item) =>
          item.id === id ? {...item, quantity: Math.max(0, item.quantity + delta)} : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeCustomItem = (id: string) => {
    setCustomItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleReset = () => {
    setServiceQuantities({});
    setCustomItems([]);
  };

  const summary = useMemo(() => {
    let totalEarnings = 0;
    let totalServicesCount = 0;
    let totalMinutes = 0;

    for (const srv of services) {
      const qty = serviceQuantities[srv.id] || 0;
      if (qty > 0) {
        totalEarnings += qty * srv.price;
        totalServicesCount += qty;
        totalMinutes += qty * srv.durationMinutes;
      }
    }

    for (const item of customItems) {
      totalEarnings += item.quantity * item.unitPrice;
      totalServicesCount += item.quantity;
    }

    const parsedGoal = Math.max(0, Number(goalAmount.replace(',', '.')) || 0);
    const remainingToGoal = Math.max(0, parsedGoal - totalEarnings);
    const exceededGoal = parsedGoal > 0 ? Math.max(0, totalEarnings - parsedGoal) : 0;
    const progressPct =
      parsedGoal > 0 ? Math.min(100, Math.round((totalEarnings / parsedGoal) * 100)) : 0;

    // Suggest how many additional services of top 2 catalog items would cover remainingToGoal
    const suggestions =
      remainingToGoal > 0
        ? services
            .filter((s) => s.price > 0)
            .slice(0, 2)
            .map((s) => ({
              name: s.name,
              needed: Math.ceil(remainingToGoal / s.price),
            }))
        : [];

    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    const durationLabel =
      totalMinutes === 0 ? '0h' : mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;

    return {
      totalEarnings,
      totalServicesCount,
      durationLabel,
      parsedGoal,
      remainingToGoal,
      exceededGoal,
      progressPct,
      suggestions,
    };
  }, [services, serviceQuantities, customItems, goalAmount]);

  const hasAnyItem = summary.totalServicesCount > 0;

  return (
    <div className="space-y-5">
      {/* Meta + Resumo Simulado */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Target className="w-5 h-5 text-[var(--accent)] shrink-0" />
              <span>Simulador de Meta e Ganhos</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Informe sua meta e simule quantos serviços precisa fazer para alcançá-la.
            </p>
          </div>

          <div className="flex items-end gap-2">
            <div className="w-full sm:w-44">
              <label
                htmlFor="calc-goal"
                className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
              >
                Sua meta (R$)
              </label>
              <input
                id="calc-goal"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="Ex: 3500"
                value={goalAmount}
                onChange={(e) => setGoalAmount(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {hasAnyItem && (
              <button
                type="button"
                onClick={handleReset}
                title="Zerar quantidades da simulação"
                className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Zerar</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Totals Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/45 p-4 space-y-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Ganho final simulado
            </div>
            <div className="font-numeric text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {formatCurrency(summary.totalEarnings)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Total de serviços
            </div>
            <div className="font-numeric text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {summary.totalServicesCount}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Tempo estimado (catálogo)
            </div>
            <div className="font-numeric text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {summary.durationLabel}
            </div>
          </div>
        </div>

        {/* Goal Progress Bar */}
        {summary.parsedGoal > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                {summary.remainingToGoal > 0
                  ? `Faltam ${formatCurrency(summary.remainingToGoal)} para atingir sua meta`
                  : summary.exceededGoal > 0
                    ? `Meta atingida! +${formatCurrency(summary.exceededGoal)} acima da meta`
                    : 'Meta atingida exatamente!'}
              </span>
              <span className="font-numeric font-semibold text-[var(--accent)]">
                {summary.progressPct}% de {formatCurrency(summary.parsedGoal)}
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                style={{width: `${summary.progressPct}%`}}
                className={`h-full rounded-full transition-all duration-300 ${
                  summary.remainingToGoal === 0 ? 'bg-[var(--success)]' : 'bg-[var(--accent)]'
                }`}
              />
            </div>

            {summary.suggestions.length > 0 && (
              <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                Equivale a:{' '}
                {summary.suggestions
                  .map((s) => `+${s.needed} ${s.name}`)
                  .join(' ou ')}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Catalog Services + Custom Avulso Services */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Catalog Services */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div>
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Serviços do Catálogo
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Defina a quantidade de cada serviço para multiplicar e somar automaticamente
            </p>
          </div>

          <div className="divide-y divide-[var(--border-hairline)]">
            {services.map((srv) => {
              const qty = serviceQuantities[srv.id] || 0;
              const subtotal = qty * srv.price;
              return (
                <div
                  key={srv.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {srv.name}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      {formatCurrency(srv.price)} · {srv.durationMinutes} min
                      {qty > 0 && (
                        <span className="text-[var(--accent)] font-semibold">
                          {' '}
                          · Subtotal {formatCurrency(subtotal)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={qty <= 0}
                      aria-label={`Diminuir quantidade de ${srv.name}`}
                      onClick={() => setServiceQty(srv.id, qty - 1)}
                      className="min-h-[42px] min-w-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer disabled:opacity-35"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Quantidade de ${srv.name}`}
                      value={qty === 0 ? '' : String(qty)}
                      placeholder="0"
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                        setServiceQty(srv.id, digits === '' ? 0 : Number(digits));
                      }}
                      className="w-14 min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-center text-sm font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      aria-label={`Aumentar quantidade de ${srv.name}`}
                      onClick={() => setServiceQty(srv.id, qty + 1)}
                      className="min-h-[42px] min-w-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Custom / Avulso Services */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div>
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Serviço Avulso / Valor Livre
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Adicione atendimentos extras, combos promocionais ou qualquer valor avulso
            </p>
          </div>

          <form
            onSubmit={handleAddCustomItem}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-3"
          >
            <input
              type="text"
              placeholder="Descrição (opcional — ex: Combo Natal, Taxa domicílio)"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="calc-avulso-price"
                  className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Valor unitário (R$) *
                </label>
                <input
                  id="calc-avulso-price"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0,00"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="calc-avulso-qty"
                  className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Quantidade
                </label>
                <input
                  id="calc-avulso-qty"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={customQty}
                  onChange={(e) => setCustomQty(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Somar Serviço Avulso</span>
            </button>
          </form>

          {customItems.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-2">
              Nenhum serviço avulso adicionado à simulação ainda.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {customItems.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {item.name}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      {item.quantity}x {formatCurrency(item.unitPrice)} ·{' '}
                      <span className="font-semibold text-[var(--accent)]">
                        {formatCurrency(item.quantity * item.unitPrice)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Diminuir ${item.name}`}
                      onClick={() => updateCustomItemQty(item.id, -1)}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Aumentar ${item.name}`}
                      onClick={() => updateCustomItemQty(item.id, 1)}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${item.name}`}
                      onClick={() => removeCustomItem(item.id)}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--danger)] hover:bg-[var(--danger)]/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
