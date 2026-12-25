import React from 'react';
import {CalendarCheck2, Cloud, ShieldCheck, Smartphone} from 'lucide-react';
import {GoogleSignInButton} from './GoogleSignInButton';

interface CloudLoginGateProps {
  studioName: string;
  isLoading: boolean;
  onSignInGoogle: () => Promise<boolean>;
  onContinueLocal: () => void;
}

export const CloudLoginGate: React.FC<CloudLoginGateProps> = ({
  studioName,
  isLoading,
  onSignInGoogle,
  onContinueLocal,
}) => {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Cloud className="w-7 h-7" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
            {studioName || 'JU SOBRANCELHAS'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Entre com sua conta Google para manter agenda, clientes, fichas e financeiro
            sincronizados em todos os seus aparelhos.
          </p>
        </div>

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
            <span>Acesso privado: somente a sua conta Google visualiza os dados do estúdio.</span>
          </div>
        </div>

        <div className="space-y-3">
          <GoogleSignInButton
            loading={isLoading}
            label="Entrar com Google"
            onClick={() => {
              void onSignInGoogle();
            }}
          />

          <button
            type="button"
            disabled={isLoading}
            onClick={onContinueLocal}
            className="w-full min-h-[42px] rounded-xl text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-50"
          >
            Continuar apenas neste aparelho (sem sincronizar)
          </button>
        </div>
      </div>
    </div>
  );
};
