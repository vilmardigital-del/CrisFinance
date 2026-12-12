import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { googleSignIn } from '../firebase';
import { BrandLogo } from './BrandLogo';

interface LoginScreenProps {
  onAuthenticated: (user: User, accessToken: string) => void;
  notice?: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onAuthenticated,
  notice = null,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(notice);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      const { user, accessToken } = await googleSignIn();
      onAuthenticated(user, accessToken);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Login cancelado. Tente novamente.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.');
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg(
          `Domínio não autorizado no acesso Google (${window.location.hostname}).`
        );
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('Login com Google não está ativado neste projeto.');
      } else {
        setErrorMsg(
          err instanceof Error && !code
            ? err.message
            : `Não foi possível entrar com sua conta Google${code ? ` (${code})` : ''}.`
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-8 border-b border-slate-200 flex flex-col items-center gap-3 text-center">
          <BrandLogo size="lg" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            CrisFinance
          </h1>
          <p className="text-sm text-slate-600 max-w-xs">
            Entre com sua conta Google para salvar e acessar seus lançamentos na sua nuvem do Google Drive pelo celular, PC ou tablet.
          </p>
        </div>

        <div className="p-6 space-y-4">
          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            disabled={signingIn}
            className="gsi-material-button w-full min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg flex items-center justify-center gap-3 text-sm font-semibold text-slate-800 transition-colors cursor-pointer disabled:opacity-60"
          >
            <div className="gsi-material-button-icon w-5 h-5 shrink-0">
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 block"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
            </div>
            <span className="gsi-material-button-contents whitespace-nowrap">
              {signingIn ? 'Conectando...' : 'Entrar com Google'}
            </span>
          </button>

          {(errorMsg || notice) && (
            <p role="alert" className="text-xs font-medium text-rose-700 text-center">
              {errorMsg || notice}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
