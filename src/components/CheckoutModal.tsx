import React, {useEffect, useMemo, useState} from 'react';
import {Camera, CheckCircle2, Star, Trash2} from 'lucide-react';
import type {
  AnamnesisAnswer,
  Appointment,
  BeforeAfterPhoto,
  Client,
  StudioSettings,
} from '../types';
import {
  compressImageFile,
  formatCurrency,
  generateId,
  getRemainingAmount,
} from '../lib/utils';
import {ModalSheet} from './ModalSheet';

interface CheckoutModalProps {
  isOpen: boolean;
  appointment: Appointment | null;
  client: Client | undefined;
  settings: StudioSettings;
  onClose: () => void;
  onComplete: (payload: {
    appointmentId: string;
    remainingPaid: number;
    paymentMethod: string;
    tipAmount: number;
    rating: number;
    notes?: string;
    anamnesisUpdates: Record<string, AnamnesisAnswer>;
    beforeAfterPhoto?: BeforeAfterPhoto;
  }) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  appointment,
  client,
  settings,
  onClose,
  onComplete,
}) => {
  const [remainingInput, setRemainingInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState(settings.paymentMethods[0] || 'Pix');
  const [tipInput, setTipInput] = useState('0');
  const [rating, setRating] = useState(5);
  const [notes, setNotes] = useState('');

  // Pending anamnesis answers
  const [answers, setAnswers] = useState<Record<string, {value: string; detail: string}>>({});

  // Optional Before / After photos
  const [beforeUrl, setBeforeUrl] = useState<string>('');
  const [afterUrl, setAfterUrl] = useState<string>('');
  const [uploading, setUploading] = useState(false);

  const unansweredQuestions = useMemo(() => {
    if (!client) return [];
    return settings.anamnesisQuestions.filter((q) => {
      const existing = client.anamnesis[q.id];
      return !existing || !existing.value;
    });
  }, [client, settings.anamnesisQuestions]);

  useEffect(() => {
    if (!isOpen || !appointment) return;
    const rem = getRemainingAmount(appointment);
    setRemainingInput(String(rem));
    setPaymentMethod(settings.paymentMethods[0] || 'Pix');
    setTipInput('');
    setRating(5);
    setNotes(appointment.notes || '');
    setBeforeUrl('');
    setAfterUrl('');

    const initAnswers: Record<string, {value: string; detail: string}> = {};
    for (const q of unansweredQuestions) {
      initAnswers[q.id] = {value: '', detail: ''};
    }
    setAnswers(initAnswers);
  }, [isOpen, appointment, settings.paymentMethods, unansweredQuestions]);

  if (!appointment || !client) return null;

  const parsedRemaining = Math.max(0, Number(remainingInput.replace(',', '.')) || 0);
  const parsedTip = Math.max(0, Number(tipInput.replace(',', '.')) || 0);
  const depositAlreadyPaid = appointment.depositPaid ? appointment.depositAmount : 0;
  const grandTotalReceived = depositAlreadyPaid + parsedRemaining + parsedTip;

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    side: 'before' | 'after'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressImageFile(file, 900, 0.8);
      if (side === 'before') setBeforeUrl(compressed);
      else setAfterUrl(compressed);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const anamnesisUpdates: Record<string, AnamnesisAnswer> = {};

    for (const q of unansweredQuestions) {
      const entry = answers[q.id];
      if (entry && entry.value.trim()) {
        anamnesisUpdates[q.id] = {
          value: entry.value.trim(),
          detail: entry.detail.trim() || undefined,
          answeredAt: now,
        };
      }
    }

    const beforeAfterPhoto: BeforeAfterPhoto | undefined =
      beforeUrl || afterUrl
        ? {
            id: generateId('gal'),
            appointmentId: appointment.id,
            date: appointment.date,
            serviceName: appointment.serviceNames.join(' + '),
            beforeUrl: beforeUrl || undefined,
            afterUrl: afterUrl || undefined,
            notes: notes.trim() || undefined,
          }
        : undefined;

    onComplete({
      appointmentId: appointment.id,
      remainingPaid: parsedRemaining,
      paymentMethod,
      tipAmount: parsedTip,
      rating,
      notes: notes.trim() || undefined,
      anamnesisUpdates,
      beforeAfterPhoto,
    });
    onClose();
  };

  return (
    <ModalSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Concluir Serviço"
      subtitle={`${client.name} · ${appointment.serviceNames.join(' + ')}`}
      footer={
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Total recebido (sinal + restante + caixinha)</span>
            <span className="font-numeric text-base font-bold text-[var(--text-primary)]">
              {formatCurrency(grandTotalReceived)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="checkout-form"
              disabled={uploading}
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Finalizar Atendimento</span>
            </button>
          </div>
        </div>
      }
    >
      <form id="checkout-form" onSubmit={handleSubmit} className="space-y-5">
        {/* 1. Fechamento Financeiro */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
          {appointment.packageName && (
            <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/50 px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
              Sessão vinculada ao pacote <strong>{appointment.packageName}</strong> — 1 sessão será
              descontada automaticamente ao finalizar.
            </div>
          )}
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Valor do serviço</span>
            <span className="font-numeric font-medium text-[var(--text-primary)]">
              {formatCurrency(appointment.totalPrice)}
            </span>
          </div>
          {depositAlreadyPaid > 0 && (
            <div className="flex items-center justify-between text-xs text-[var(--success)]">
              <span>Sinal já recebido ({appointment.depositPaymentMethod || 'Pago'})</span>
              <span className="font-numeric font-semibold">
                - {formatCurrency(depositAlreadyPaid)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-hairline)]">
            <div>
              <label
                htmlFor="checkout-remaining"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Valor restante recebido (R$)
              </label>
              <input
                id="checkout-remaining"
                type="number"
                step="0.01"
                min="0"
                value={remainingInput}
                onChange={(e) => setRemainingInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-numeric font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="checkout-method"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Forma de pagamento
              </label>
              <select
                id="checkout-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2. Caixinha / Gorjeta */}
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="checkout-tip"
                className="text-xs font-semibold text-[var(--text-secondary)]"
              >
                Caixinha / Gorjeta (opcional)
              </label>
              <div className="flex items-center gap-1.5">
                {[5, 10, 20].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTipInput(String(val))}
                    className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-numeric text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    +R${val}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="checkout-tip"
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              value={tipInput}
              onChange={(e) => setTipInput(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-numeric text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* 3. Avaliação do dia */}
        <div className="space-y-2.5">
          <span className="block text-xs font-semibold text-[var(--text-secondary)]">
            Avaliação da cliente no dia
          </span>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                <Star
                  className={`w-5 h-5 ${
                    star <= rating
                      ? 'fill-amber-400 text-amber-500'
                      : 'text-[var(--text-muted)]'
                  }`}
                />
              </button>
            ))}
            <span className="ml-1 text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              {rating} de 5
            </span>
          </div>
          <textarea
            rows={2}
            placeholder="Observações internas do atendimento (tom da henna, formato, retorno...)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* 4. Conclusão da Ficha Técnica (somente perguntas em branco) */}
        {unansweredQuestions.length > 0 && (
          <div className="rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/35 p-4 space-y-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Ficha Técnica Pendente
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Preencha uma única vez agora — não perguntaremos novamente nos próximos
                atendimentos de {client.name.split(' ')[0]}.
              </p>
            </div>

            {unansweredQuestions.map((q) => {
              const current = answers[q.id] || {value: '', detail: ''};
              return (
                <div key={q.id} className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--text-primary)]">
                    {q.label}
                  </label>
                  {q.type === 'boolean_detail' ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: {...current, value: 'no'},
                            }))
                          }
                          className={`min-h-[42px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            current.value === 'no'
                              ? 'border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)]'
                          }`}
                        >
                          Não
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: {...current, value: 'yes'},
                            }))
                          }
                          className={`min-h-[42px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            current.value === 'yes'
                              ? 'border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)]'
                          }`}
                        >
                          Sim
                        </button>
                      </div>
                      {current.value === 'yes' && (
                        <input
                          type="text"
                          placeholder={q.detailPlaceholder || 'Descreva o detalhe...'}
                          value={current.detail}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: {...current, detail: e.target.value},
                            }))
                          }
                          className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      )}
                    </>
                  ) : q.type === 'select' && q.options && q.options.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2">
                      {q.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: {value: opt, detail: ''},
                            }))
                          }
                          className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            current.value === opt
                              ? 'border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder={q.detailPlaceholder || 'Resposta curta...'}
                      value={current.value}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id]: {value: e.target.value, detail: ''},
                        }))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 5. Galeria Antes e Depois (Opcional) */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-[var(--text-secondary)]">
            Fotos Antes e Depois (opcional)
          </span>
          <div className="grid grid-cols-2 gap-3">
            {(['before', 'after'] as const).map((side) => {
              const url = side === 'before' ? beforeUrl : afterUrl;
              const label = side === 'before' ? 'Foto Antes' : 'Foto Depois';
              return (
                <div
                  key={side}
                  className="relative rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden min-h-[110px] flex flex-col items-center justify-center"
                >
                  {url ? (
                    <>
                      <img
                        src={url}
                        alt={label}
                        referrerPolicy="no-referrer"
                        className="w-full h-28 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => (side === 'before' ? setBeforeUrl('') : setAfterUrl(''))}
                        aria-label={`Remover ${label}`}
                        className="absolute top-1.5 right-1.5 min-h-[32px] min-w-[32px] rounded-lg bg-black/65 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <label className="w-full h-28 flex flex-col items-center justify-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors px-2 text-center">
                      <Camera className="w-5 h-5 text-[var(--accent)]" />
                      <span>{label}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handlePhotoUpload(e, side)}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </form>
    </ModalSheet>
  );
};
