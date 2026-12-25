import React from 'react';
import {
  AlertCircle,
  CalendarCheck2,
  Cloud,
  Eye,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {GoogleSignInButton} from './GoogleSignInButton';

interface CloudLoginGateProps {
  studioName: string;
  isLoading: boolean;
  unauthorizedEmail?: string | null;
  demoModeEnabled?: boolean;
  demoInviteMessage?: string | null;
  noticeMessage?: string | null;
  authErrorMessage?: string | null;
  onSignInGoogle: () => Promise<boolean>;
  onSignOut?: () => Promise<void>;
  onEnterDemoMode?: () => void;
}

export const CloudLoginGate: React.FC<CloudLoginGateProps> = ({
  studioName,
  isLoading,
  unauthorizedEmail,
  demoModeEnabled = false,
  demoInviteMessage,
  noticeMessage,
  authErrorMessage,
  onSignInGoogle,
  onSignOut,
  onEnterDemoMode,
}) => {
  if (unauthorizedEmail) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 py-8">
        <div className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm space-y-6">
          <div className="text-center space-y-2.5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--danger)]/10 text-[var(--danger)] flex items-center justify-center">
              <Lock className="w-7 h-7" />
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Acesso Restrito
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              O e-mail <strong className="text-[var(--text-primary)]">{unauthorizedEmail}</strong>{' '}
              não possui permissão para acessar o {studioName || 'SEU STUDIO'}.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--text-secondary)] leading-relaxed">
            Somente contas Google previamente autorizadas pelo administrador podem abrir este
            aplicativo. Entre com uma conta autorizada ou solicite a liberação do seu e-mail.
          </div>

          {authErrorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs text-[var(--danger)] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{authErrorMessage}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <GoogleSignInButton
              loading={isLoading}
              label="Entrar com outra conta Google"
              onClick={() => {
                void onSignInGoogle();
              }}
            />
            {onSignOut && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => {
                  void onSignOut();
                }}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] hover:border-[var(--danger)]/35 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair desta conta</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Cloud className="w-7 h-7" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
            {studioName || 'SEU STUDIO'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Acesso exclusivo com conta Google autorizada para sincronizar agenda, clientes, fichas
            e financeiro em todos os seus aparelhos.
          </p>
        </div>

        {authErrorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs text-[var(--danger)] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{authErrorMessage}</span>
          </div>
        )}

        {demoInviteMessage && !authErrorMessage && (
          <div
            role="status"
            className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger)] text-center"
          >
            {demoInviteMessage}
          </div>
        )}

        {noticeMessage && !authErrorMessage && !demoInviteMessage && (
          <div
            role="status"
            className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)] text-center"
          >
            {noticeMessage}
          </div>
        )}

        <div className="space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--text-secondary)]">
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <span>Use no celular, tablet ou computador com os mesmos dados em tempo real.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <CalendarCheck2 className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <span>Conecta também sua Google Agenda no mesmo acesso.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <span>Acesso protegido: somente e-mails autorizados conseguem entrar.</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {demoModeEnabled && onEnterDemoMode && (
            <button
              type="button"
              disabled={isLoading}
              onClick={onEnterDemoMode}
              className="w-full min-h-[46px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-4 h-4" />
              <span>Entrar no Modo Teste (convite ativo)</span>
            </button>
          )}

          <GoogleSignInButton
            loading={isLoading}
            label="Entrar com Google"
            onClick={() => {
              void onSignInGoogle();
            }}
          />
        </div>
      </div>
    </div>
  );
};
