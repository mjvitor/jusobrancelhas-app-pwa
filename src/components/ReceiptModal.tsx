import React, {useMemo, useState} from 'react';
import {Check, Copy, Download, MessageCircle, Share2} from 'lucide-react';
import type {Appointment, Client, StudioSettings} from '../types';
import {
  buildWhatsAppLink,
  formatCurrency,
  formatDateBR,
  getRemainingAmount,
  THEME_OPTIONS,
} from '../lib/utils';
import {ModalSheet} from './ModalSheet';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointment: Appointment | null;
  client: Client | undefined;
  completedCountForClient: number;
  settings: StudioSettings;
  onNotify: (msg: string) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  onClose,
  appointment,
  client,
  completedCountForClient,
  settings,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);

  const summary = useMemo(() => {
    if (!appointment || !client) return null;
    const deposit = appointment.depositPaid ? appointment.depositAmount : 0;
    const remainingPaid =
      appointment.completion?.remainingPaid ?? getRemainingAmount(appointment);
    const tip = appointment.completion?.tipAmount ?? 0;
    const totalPaid = deposit + remainingPaid + tip;
    const method = appointment.completion?.paymentMethod || 'Confirmado';

    const loyaltyEnabled = settings.loyaltyEnabled !== false;
    const goal = Math.max(1, settings.loyaltyGoal || 5);
    const cycleVisits = Math.max(
      0,
      completedCountForClient - (client.loyaltyRedemptions || 0) * goal
    );
    const loyaltyProgress = Math.min(goal, cycleVisits);

    const lines = [
      `*${settings.studioName}*`,
      `Comprovante de Atendimento`,
      `────────────────────`,
      `Cliente: ${client.name}`,
      `Data: ${formatDateBR(appointment.date)} às ${appointment.time}`,
      `Serviço: ${appointment.serviceNames.join(' + ')}`,
      appointment.packageName ? `Pacote: ${appointment.packageName}` : '',
      `────────────────────`,
      appointment.packageName
        ? `Valor do serviço: Coberto pelo pacote`
        : `Valor do serviço: ${formatCurrency(appointment.totalPrice)}`,
      deposit > 0
        ? `Sinal pago: ${formatCurrency(deposit)} (${appointment.depositPaymentMethod || 'Pago'})`
        : '',
      remainingPaid > 0 ? `Restante pago: ${formatCurrency(remainingPaid)} (${method})` : '',
      tip > 0 ? `Caixinha: ${formatCurrency(tip)}` : '',
      `*Total pago: ${formatCurrency(totalPaid)}*`,
      `────────────────────`,
      loyaltyEnabled ? `Cartão Fidelidade: ${loyaltyProgress}/${goal} visitas` : '',
      loyaltyEnabled && loyaltyProgress >= goal
        ? `Você completou seu cartão fidelidade (${settings.loyaltyRewardLabel})!`
        : '',
      settings.professionalName.trim() || settings.studioName.trim()
        ? `Obrigada pela preferência! — ${settings.professionalName.trim() || settings.studioName.trim()}`
        : 'Obrigada pela preferência!',
    ].filter(Boolean);

    return {
      deposit,
      remainingPaid,
      tip,
      totalPaid,
      method,
      loyaltyEnabled,
      loyaltyProgress,
      goal,
      whatsappText: lines.join('\n'),
    };
  }, [appointment, client, completedCountForClient, settings]);

  if (!appointment || !client || !summary) return null;

  const generateReceiptCanvasBlob = async (): Promise<Blob | null> => {
    const themeMeta = THEME_OPTIONS.find((t) => t.id === settings.theme) || THEME_OPTIONS[0];
    const [bgHex, accentHex, inkHex] = themeMeta.swatches;
    const isDark = themeMeta.isDark;

    const width = 840;
    const height = summary.loyaltyEnabled ? 1040 : 900;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Background
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, width, height);

    // Outer decorative hairline border
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, width - 72, height - 72);

    // Top Accent Header Bar
    ctx.fillStyle = accentHex;
    ctx.fillRect(36, 36, width - 72, 168);

    // Studio Name
    ctx.fillStyle = isDark ? '#181410' : '#FFFFFF';
    ctx.font = '600 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(settings.studioName.toUpperCase(), width / 2, 118);

    ctx.font = '500 20px sans-serif';
    ctx.globalAlpha = 0.9;
    ctx.fillText('COMPROVANTE DE ATENDIMENTO', width / 2, 162);
    ctx.globalAlpha = 1;

    // Body content
    const leftX = 84;
    const rightX = width - 84;
    let y = 270;

    const textPrimary = isDark ? '#F5F3F0' : inkHex;
    const textMuted = isDark ? '#B7B3AE' : '#685854';

    const drawRow = (label: string, value: string, bold = false) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = textMuted;
      ctx.font = '500 22px sans-serif';
      ctx.fillText(label, leftX, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = bold ? accentHex : textPrimary;
      ctx.font = bold ? '700 26px sans-serif' : '600 22px sans-serif';
      ctx.fillText(value, rightX, y);
      y += 48;
    };

    const drawDivider = () => {
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.09)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leftX, y - 14);
      ctx.lineTo(rightX, y - 14);
      ctx.stroke();
      y += 24;
    };

    drawRow('Cliente', client.name);
    drawRow('Data e hora', `${formatDateBR(appointment.date)} às ${appointment.time}`);
    drawRow('Serviço', appointment.serviceNames.join(' + ').slice(0, 34));
    if (appointment.packageName) {
      drawRow('Pacote', appointment.packageName.slice(0, 34));
    }

    drawDivider();

    if (appointment.packageName) {
      drawRow('Valor do serviço', 'Coberto pelo pacote');
    } else {
      drawRow('Valor do serviço', formatCurrency(appointment.totalPrice));
    }
    if (summary.deposit > 0) {
      drawRow(
        `Sinal (${appointment.depositPaymentMethod || 'Pago'})`,
        formatCurrency(summary.deposit)
      );
    }
    if (summary.remainingPaid > 0) {
      drawRow(`Restante (${summary.method})`, formatCurrency(summary.remainingPaid));
    }
    if (summary.tip > 0) {
      drawRow('Caixinha', formatCurrency(summary.tip));
    }

    drawDivider();
    drawRow('TOTAL PAGO', formatCurrency(summary.totalPaid), true);

    // Loyalty Strip (only when enabled)
    if (summary.loyaltyEnabled) {
      y += 16;
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.035)';
      ctx.fillRect(leftX, y, rightX - leftX, 118);

      ctx.textAlign = 'center';
      ctx.fillStyle = textPrimary;
      ctx.font = '600 22px sans-serif';
      ctx.fillText(
        `Cartão Fidelidade: ${summary.loyaltyProgress} de ${summary.goal} visitas`,
        width / 2,
        y + 48
      );

      ctx.fillStyle = textMuted;
      ctx.font = '500 18px sans-serif';
      ctx.fillText(
        summary.loyaltyProgress >= summary.goal
          ? `Benefício liberado: ${settings.loyaltyRewardLabel}`
          : `Complete ${summary.goal} visitas e ganhe: ${settings.loyaltyRewardLabel}`,
        width / 2,
        y + 88
      );
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = textMuted;
    ctx.font = 'italic 22px Georgia, serif';
    const receiptSignature = settings.professionalName.trim() || settings.studioName.trim();
    ctx.fillText(
      receiptSignature ? `Obrigada pela preferência — ${receiptSignature}` : 'Obrigada pela preferência',
      width / 2,
      height - 92
    );

    ctx.font = '400 16px sans-serif';
    ctx.fillText(settings.defaultAddress.slice(0, 62), width / 2, height - 60);

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  };

  const handleDownloadPng = async () => {
    const blob = await generateReceiptCanvasBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `comprovante-${client.name.toLowerCase().replace(/\s+/g, '-')}-${appointment.date}.png`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Comprovante em imagem PNG baixado.');
  };

  const handleNativeShare = async () => {
    const blob = await generateReceiptCanvasBlob();
    if (!blob) return;
    const file = new File(
      [blob],
      `comprovante-${appointment.date}.png`,
      {type: 'image/png'}
    );
    if (navigator.share && navigator.canShare?.({files: [file]})) {
      try {
        await navigator.share({
          title: `${settings.studioName} — Comprovante`,
          text: summary.whatsappText,
          files: [file],
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to download
      }
    }
    await handleDownloadPng();
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(summary.whatsappText);
      setCopied(true);
      onNotify('Texto do comprovante copiado.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar o texto.');
    }
  };

  const waUrl = buildWhatsAppLink(client.phone, summary.whatsappText);

  return (
    <ModalSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Comprovante do Atendimento"
      subtitle={`${client.name} · ${formatDateBR(appointment.date)}`}
      maxWidthClass="md:max-w-lg"
      footer={
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[46px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>Baixar Imagem PNG</span>
            </button>
            <button
              type="button"
              onClick={handleNativeShare}
              className="min-h-[46px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>Compartilhar Card</span>
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyText}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copiado' : 'Copiar'}</span>
            </button>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#1F7A4D] hover:bg-[#19653F] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Enviar no WhatsApp</span>
            </a>
          </div>
        </div>
      }
    >
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden">
        {/* Visual Preview Header */}
        <div className="bg-[var(--accent)] text-[var(--accent-ink)] px-5 py-4 text-center">
          <div className="font-display text-2xl font-semibold tracking-wide">
            {settings.studioName}
          </div>
          <div className="text-[11px] opacity-90 mt-0.5">Comprovante de Atendimento</div>
        </div>

        {/* Visual Preview Body */}
        <div className="p-5 space-y-3 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Cliente</span>
            <span className="font-semibold text-[var(--text-primary)] text-right">
              {client.name}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Data e hora</span>
            <span className="font-medium tabular-nums text-[var(--text-primary)]">
              {formatDateBR(appointment.date)} às {appointment.time}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Serviço</span>
            <span className="font-medium text-[var(--text-primary)] text-right">
              {appointment.serviceNames.join(' + ')}
            </span>
          </div>
          {appointment.packageName && (
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">Pacote</span>
              <span className="font-medium text-[var(--accent)] text-right">
                {appointment.packageName}
              </span>
            </div>
          )}

          <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Valor do serviço</span>
              <span className="font-numeric text-[var(--text-primary)]">
                {appointment.packageName
                  ? 'Coberto pelo pacote'
                  : formatCurrency(appointment.totalPrice)}
              </span>
            </div>
            {summary.deposit > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">
                  Sinal ({appointment.depositPaymentMethod || 'Pago'})
                </span>
                <span className="font-numeric text-[var(--text-primary)]">
                  {formatCurrency(summary.deposit)}
                </span>
              </div>
            )}
            {summary.remainingPaid > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">
                  Restante ({summary.method})
                </span>
                <span className="font-numeric text-[var(--text-primary)]">
                  {formatCurrency(summary.remainingPaid)}
                </span>
              </div>
            )}
            {summary.tip > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Caixinha</span>
                <span className="font-numeric text-[var(--success)]">
                  {formatCurrency(summary.tip)}
                </span>
              </div>
            )}
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Total Pago</span>
            <span className="font-numeric text-lg font-bold text-[var(--accent)]">
              {formatCurrency(summary.totalPaid)}
            </span>
          </div>

          {summary.loyaltyEnabled && (
            <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-3 text-center space-y-0.5">
              <div className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                Cartão Fidelidade: {summary.loyaltyProgress} de {summary.goal} visitas
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {summary.loyaltyProgress >= summary.goal
                  ? `Benefício liberado: ${settings.loyaltyRewardLabel}`
                  : `Meta: ${settings.loyaltyRewardLabel}`}
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalSheet>
  );
};
