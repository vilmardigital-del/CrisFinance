import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { DateListPage } from './components/DateListPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LaunchPage } from './components/LaunchPage';
import { LoginScreen } from './components/LoginScreen';
import { ReportsPage } from './components/ReportsPage';
import { signOutGoogle, subscribeToAuthState } from './firebase';
import {
  createTransactionApi,
  deleteSavedDescriptionApi,
  deleteTransactionApi,
  subscribeToSavedDescriptions,
  subscribeToTransactions,
  syncUserProfile,
} from './services/financeService';
import {
  AppPage,
  PaymentMethod,
  SavedDescriptionRecord,
  TransactionRecord,
  TransactionType,
} from './types';

function CrisFinanceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [activePage, setActivePage] = useState<AppPage>('lancamento');
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [savedDescriptions, setSavedDescriptions] = useState<SavedDescriptionRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((authedUser) => {
      setUser(authedUser);
      setAuthReady(true);
      if (!authedUser) {
        setTransactions([]);
        setSavedDescriptions([]);
        setLoadingData(false);
        setDataError(null);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    setLoadingData(true);
    setDataError(null);

    void syncUserProfile(user).catch((err) => {
      setDataError(
        err instanceof Error ? err.message : 'Erro ao sincronizar perfil na nuvem.'
      );
    });

    let txLoaded = false;
    let descLoaded = false;
    const markReady = () => {
      if (txLoaded && descLoaded) {
        setLoadingData(false);
      }
    };

    const unsubTransactions = subscribeToTransactions(
      uid,
      (items) => {
        setTransactions(items);
        txLoaded = true;
        markReady();
      },
      (err) => {
        setDataError(err.message);
        txLoaded = true;
        markReady();
      }
    );

    const unsubDescriptions = subscribeToSavedDescriptions(
      uid,
      (items) => {
        setSavedDescriptions(items);
        descLoaded = true;
        markReady();
      },
      (err) => {
        setDataError(err.message);
        descLoaded = true;
        markReady();
      }
    );

    return () => {
      unsubTransactions();
      unsubDescriptions();
    };
  }, [authReady, user]);

  const handleSignOut = async () => {
    setDataError(null);
    try {
      await signOutGoogle();
      setActivePage('lancamento');
    } catch {
      setDataError('Erro ao sair da conta.');
    }
  };

  const handleSaveTransaction = async (payload: {
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    type: TransactionType;
  }) => {
    if (!user) {
      throw new Error('Entre com sua conta Google para salvar.');
    }
    await createTransactionApi(user.uid, payload);
  };

  const handleDeleteTransaction = async (id: string) => {
    if (!user) return;
    try {
      await deleteTransactionApi(user.uid, id);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    }
  };

  const handleDeleteSavedDescription = async (id: string) => {
    if (!user) return;
    try {
      await deleteSavedDescriptionApi(user.uid, id);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Erro ao remover descrição.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo size="lg" />
          <span className="text-sm font-medium text-slate-500">Carregando...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const navItems: { id: AppPage; label: string }[] = [
    { id: 'lancamento', label: 'Lançamento' },
    { id: 'lista', label: 'Lista por Data' },
    { id: 'relatorios', label: 'Relatórios e Gráficos' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActivePage('lancamento')}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandLogo size="sm" />
            <span>CrisFinance</span>
          </button>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-6"
          >
            {navItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-slate-900 border-slate-900'
                      : 'text-slate-500 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user.email && (
              <span className="hidden lg:inline text-xs text-slate-500 truncate max-w-[200px]">
                {user.email}
              </span>
            )}
            <button
              type="button"
              title={user.email ?? 'Sair'}
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Navegação móvel"
          className="md:hidden border-t border-slate-200 px-4 flex items-center gap-4 overflow-x-auto"
        >
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-slate-900 border-slate-900'
                    : 'text-slate-500 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {dataError && (
          <div
            role="alert"
            className="mb-6 px-4 py-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-4 text-sm text-rose-800"
          >
            <span className="break-words">{dataError}</span>
            <button
              type="button"
              onClick={() => setDataError(null)}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {activePage === 'lancamento' && (
          <LaunchPage
            transactions={transactions}
            savedDescriptions={savedDescriptions}
            loading={loadingData}
            onSaveTransaction={handleSaveTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onDeleteSavedDescription={handleDeleteSavedDescription}
          />
        )}

        {activePage === 'lista' && (
          <DateListPage
            transactions={transactions}
            loading={loadingData}
            onDeleteTransaction={handleDeleteTransaction}
          />
        )}

        {activePage === 'relatorios' && (
          <ReportsPage transactions={transactions} loading={loadingData} />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CrisFinanceApp />
    </ErrorBoundary>
  );
}
