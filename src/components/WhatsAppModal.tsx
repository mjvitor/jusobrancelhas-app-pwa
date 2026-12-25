import React, {useEffect, useMemo, useState} from 'react';
import {Check, Copy, ExternalLink, MessageCircle} from 'lucide-react';
import type {Appointment, Client, StudioSettings} from '../types';
import {
  buildWhatsAppLink,
  formatPhoneDisplay,
  getRemainingAmount,
  renderWhatsAppTemplate,
} from '../lib/utils';
import {ModalSheet} from './ModalSheet';

interface WhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: Client | null;
  appointment?: Appointment | null;
  settings: StudioSettings;
  onNotify: (msg: string) => void;
}

export const WhatsAppModal: React.FC<WhatsAppModalProps> = ({
  isOpen,
  onClose,
  client,
  appointment,
  settings,
  onNotify,
}) => {
  const templates = settings.whatsappTemplates;
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [customMessage, setCustomMessage] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const templateParams = useMemo(() => {
    if (!client) return null;
    const remaining = appointment ? getRemainingAmount(appointment) : 0;
    return {
      clientName: client.name,
      serviceName: appointment?.serviceNames.join(' + ') || 'Design de Sobrancelhas',
      date: appointment?.date,
      time: appointment?.time,
      location: appointment?.locationAddress || settings.defaultAddress,
      remainingAmount: remaining,
      totalAmount: appointment?.totalPrice,
      depositAmount: appointment?.depositPaid ? appointment.depositAmount : 0,
    };
  }, [client, appointment, settings.defaultAddress]);

  useEffect(() => {
    if (!isOpen || !client || !templateParams) return;
    const initial = templates[0];
    if (initial) {
      setSelectedTemplateId(initial.id);
      setCustomMessage(renderWhatsAppTemplate(initial.body, templateParams));
    } else {
      setSelectedTemplateId('');
      setCustomMessage(`Oi ${client.name.split(' ')[0]}, tudo bem?`);
    }
    setCopied(false);
  }, [isOpen, client, templateParams, templates]);

  if (!client) return null;

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (tpl && templateParams) {
      setCustomMessage(renderWhatsAppTemplate(tpl.body, templateParams));
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(customMessage);
      setCopied(true);
      onNotify('Mensagem copiada para a área de transferência.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente.');
    }
  };

  const waUrl = buildWhatsAppLink(client.phone, customMessage);

  return (
    <ModalSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Enviar WhatsApp"
      subtitle={`${client.name} · ${formatPhoneDisplay(client.phone)}`}
      footer={
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#1F7A4D] hover:bg-[#19653F] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Abrir no WhatsApp</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
          </a>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
            Escolha um modelo de mensagem
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {templates.map((tpl) => {
              const active = selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl.id)}
                  className={`min-h-[44px] text-left px-3.5 py-2.5 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="truncate">{tpl.name}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="whatsapp-message-preview"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
          >
            Mensagem pronta (você pode ajustar antes de enviar)
          </label>
          <textarea
            id="whatsapp-message-preview"
            rows={5}
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-sm text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>
    </ModalSheet>
  );
};
