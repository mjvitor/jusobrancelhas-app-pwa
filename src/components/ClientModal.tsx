import React, {useEffect, useState} from 'react';
import {Camera, Trash2} from 'lucide-react';
import type {AnamnesisAnswer, Client, StudioSettings} from '../types';
import {compressImageFile, generateId} from '../lib/utils';
import {ModalSheet} from './ModalSheet';
import {Avatar} from './Avatar';

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingClient: Client | null;
  settings: StudioSettings;
  onSaveClient: (client: Client, isEdit: boolean) => void;
}

export const ClientModal: React.FC<ClientModalProps> = ({
  isOpen,
  onClose,
  editingClient,
  settings,
  onSaveClient,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [address, setAddress] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [firstBookingAnswer, setFirstBookingAnswer] = useState<'yes' | 'no' | null>('yes');
  const [anamnesisDraft, setAnamnesisDraft] = useState<
    Record<string, {value: string; detail: string}>
  >({});
  const [error, setError] = useState('');

  // Rule: If already answered 'no' (or previously resolved), NEVER ask "É o primeiro agendamento?" again.
  const shouldAskFirstBooking = !editingClient || editingClient.firstBookingAnswer === null;

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingClient) {
      setName(editingClient.name);
      setPhone(editingClient.phone);
      setInstagram(editingClient.instagram || '');
      setAddress(editingClient.address || '');
      setPhotoUrl(editingClient.photoUrl || '');
      setNotes(editingClient.notes || '');
      setFirstBookingAnswer(editingClient.firstBookingAnswer);

      const draft: Record<string, {value: string; detail: string}> = {};
      for (const q of settings.anamnesisQuestions) {
        const ans = editingClient.anamnesis[q.id];
        draft[q.id] = {
          value: ans?.value || '',
          detail: ans?.detail || '',
        };
      }
      setAnamnesisDraft(draft);
    } else {
      setName('');
      setPhone('');
      setInstagram('');
      setAddress('');
      setPhotoUrl('');
      setNotes('');
      setFirstBookingAnswer('yes');
      const draft: Record<string, {value: string; detail: string}> = {};
      for (const q of settings.anamnesisQuestions) {
        draft[q.id] = {value: '', detail: ''};
      }
      setAnamnesisDraft(draft);
    }
  }, [isOpen, editingClient, settings.anamnesisQuestions]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 700, 0.82);
      setPhotoUrl(compressed);
    } catch {
      setError('Não foi possível processar a foto selecionada.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome completo da cliente.');
      return;
    }
    if (!phone.trim()) {
      setError('Informe o telefone (WhatsApp) da cliente.');
      return;
    }

    const now = new Date().toISOString();
    let finalAnamnesis: Record<string, AnamnesisAnswer> = editingClient
      ? {...editingClient.anamnesis}
      : {};

    // If firstBookingAnswer is 'yes' on new client, keep anamnesis blank so it's filled on service checkout!
    const leaveBlankForCheckout = !editingClient && firstBookingAnswer === 'yes';

    if (!leaveBlankForCheckout) {
      for (const q of settings.anamnesisQuestions) {
        const entry = anamnesisDraft[q.id];
        if (entry && entry.value.trim()) {
          finalAnamnesis[q.id] = {
            value: entry.value.trim(),
            detail: entry.detail.trim() || undefined,
            answeredAt: editingClient?.anamnesis[q.id]?.answeredAt || now,
          };
        } else if (editingClient && finalAnamnesis[q.id]) {
          delete finalAnamnesis[q.id];
        }
      }
    } else {
      finalAnamnesis = {};
    }

    const clientData: Client = {
      id: editingClient ? editingClient.id : generateId('cli'),
      name: name.trim(),
      phone: phone.trim(),
      instagram: instagram.trim() || undefined,
      address: address.trim() || undefined,
      photoUrl: photoUrl || undefined,
      firstBookingAnswer: editingClient
        ? editingClient.firstBookingAnswer ?? firstBookingAnswer
        : firstBookingAnswer,
      anamnesis: finalAnamnesis,
      gallery: editingClient ? editingClient.gallery : [],
      packages: editingClient ? editingClient.packages : [],
      loyaltyRedemptions: editingClient ? editingClient.loyaltyRedemptions : 0,
      notes: notes.trim() || undefined,
      createdAt: editingClient ? editingClient.createdAt : now,
    };

    onSaveClient(clientData, Boolean(editingClient));
    onClose();
  };

  const showAnamnesisFields = editingClient || firstBookingAnswer === 'no';

  return (
    <ModalSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingClient ? 'Editar Cliente' : 'Nova Cliente'}
      subtitle="Cadastro completo e ficha técnica"
      footer={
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
            form="client-form"
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold transition-colors cursor-pointer"
          >
            {editingClient ? 'Salvar Alterações' : 'Cadastrar Cliente'}
          </button>
        </div>
      }
    >
      <form id="client-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
            {error}
          </div>
        )}

        {/* Photo upload */}
        <div className="flex items-center gap-4">
          <Avatar src={photoUrl} name={name || 'Nova Cliente'} size="xl" />
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors cursor-pointer">
              <Camera className="w-4 h-4 text-[var(--accent)]" />
              <span>{photoUrl ? 'Trocar Foto' : 'Adicionar Foto'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="sr-only"
              />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={() => setPhotoUrl('')}
                className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remover</span>
              </button>
            )}
          </div>
        </div>

        {/* Basic Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="cli-name"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Nome completo *
            </label>
            <input
              id="cli-name"
              type="text"
              required
              placeholder="Ex: Ana Paula Souza"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="cli-phone"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              WhatsApp / Telefone *
            </label>
            <input
              id="cli-phone"
              type="tel"
              required
              placeholder="Ex: (11) 99999-8888"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="cli-instagram"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Rede social (Instagram)
            </label>
            <input
              id="cli-instagram"
              type="text"
              placeholder="Ex: @anapaula"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="cli-address"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Endereço (atendimento a domicílio)
            </label>
            <input
              id="cli-address"
              type="text"
              placeholder="Rua, número, complemento"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* Pergunta de Primeiro Agendamento (somente quando ainda não respondida) */}
        {shouldAskFirstBooking && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              É o primeiro agendamento?
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFirstBookingAnswer('yes')}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  firstBookingAnswer === 'yes'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                Sim — 1º atendimento
              </button>
              <button
                type="button"
                onClick={() => setFirstBookingAnswer('no')}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  firstBookingAnswer === 'no'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                Não — já é cliente
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {firstBookingAnswer === 'yes'
                ? 'Os campos da ficha técnica ficarão em branco para você preencher facilmente ao concluir o primeiro atendimento.'
                : 'O sistema nunca mais fará esta pergunta para esta cliente. Você pode preencher a ficha técnica agora ou depois.'}
            </p>
          </div>
        )}

        {/* Ficha Técnica editável quando cliente já existe ou não é 1º agendamento */}
        {showAnamnesisFields && settings.anamnesisQuestions.length > 0 && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3.5">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Ficha Técnica (Anamnese)
            </h3>
            {settings.anamnesisQuestions.map((q) => {
              const current = anamnesisDraft[q.id] || {value: '', detail: ''};
              return (
                <div key={q.id} className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    {q.label}
                  </label>
                  {q.type === 'boolean_detail' ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setAnamnesisDraft((prev) => ({
                              ...prev,
                              [q.id]: {...current, value: current.value === 'no' ? '' : 'no'},
                            }))
                          }
                          className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            current.value === 'no'
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          Não
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAnamnesisDraft((prev) => ({
                              ...prev,
                              [q.id]: {...current, value: current.value === 'yes' ? '' : 'yes'},
                            }))
                          }
                          className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            current.value === 'yes'
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          Sim
                        </button>
                      </div>
                      {current.value === 'yes' && (
                        <input
                          type="text"
                          placeholder={q.detailPlaceholder || 'Detalhes...'}
                          value={current.detail}
                          onChange={(e) =>
                            setAnamnesisDraft((prev) => ({
                              ...prev,
                              [q.id]: {...current, detail: e.target.value},
                            }))
                          }
                          className="w-full min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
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
                            setAnamnesisDraft((prev) => ({
                              ...prev,
                              [q.id]: {value: current.value === opt ? '' : opt, detail: ''},
                            }))
                          }
                          className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            current.value === opt
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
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
                        setAnamnesisDraft((prev) => ({
                          ...prev,
                          [q.id]: {value: e.target.value, detail: ''},
                        }))
                      }
                      className="w-full min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div>
          <label
            htmlFor="cli-notes"
            className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
          >
            Observações e preferências
          </label>
          <textarea
            id="cli-notes"
            rows={2}
            placeholder="Ex: prefere henna castanho claro, gosta de formato mais arqueado..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </form>
    </ModalSheet>
  );
};
