import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Trash2, X } from 'lucide-react';
import {
  formatAutoDateNow,
  formatCurrency,
  formatDateKeyPtBr,
  formatTimeFromTimestamp,
  LayoutMode,
  MAX_AMOUNT_VALUE,
  MAX_DESCRIPTION_LENGTH,
  parseAmountInput,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  SavedDescriptionRecord,
  TransactionRecord,
  TransactionType,
} from '../types';
import { LaunchPopups } from './LaunchPopups';

interface LaunchPageProps {
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
  loading: boolean;
  layoutMode?: LayoutMode;
  onSaveTransaction: (payload: {
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    type: TransactionType;
  }) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
  onDeleteSavedDescription: (id: string) => Promise<void>;
}

function generateSecurityPin(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return String(1000 + (array[0] % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export const LaunchPage: React.FC<LaunchPageProps> = ({
  transactions,
  savedDescriptions,
  loading,
  layoutMode = 'pc',
  onSaveTransaction,
  onDeleteTransaction,
  onDeleteSavedDescription,
}) => {
  const isMobile = layoutMode === 'mobile';
  const [now, setNow] = useState<Date>(() => new Date());
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<TransactionType>('entrada');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const [popupStep, setPopupStep] = useState<'payment' | 'type' | null>(null);
  const [pendingAmount, setPendingAmount] = useState<number>(0);
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletePinModal, setDeletePinModal] = useState<{
    tx: TransactionRecord;
    pin: string;
  } | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const descriptionInputRef = useRef<HTMLInputElement>(null);
  const descriptionFieldRef = useRef<HTMLDivElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        descriptionFieldRef.current &&
        !descriptionFieldRef.current.contains(event.target as Node)
      ) {
        setIsHistoryOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!deletePinModal) return;
    const focusTimer = window.setTimeout(() => {
      pinInputRef.current?.focus();
    }, 30);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setDeletePinModal(null);
        setEnteredPin('');
        setPinError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [deletePinModal, isDeleting]);

  const filteredSavedDescriptions = useMemo(() => {
    const query = description.trim().toLowerCase();
    if (!query) return [];
    return savedDescriptions.filter((item) =>
      item.text.toLowerCase().includes(query)
    );
  }, [savedDescriptions, description]);

  const entradas = useMemo(
    () => transactions.filter((tx) => tx.type === 'entrada'),
    [transactions]
  );

  const saidas = useMemo(
    () => transactions.filter((tx) => tx.type === 'saida'),
    [transactions]
  );

  const totalEntradas = useMemo(
    () => entradas.reduce((sum, tx) => sum + tx.amount, 0),
    [entradas]
  );

  const totalSaidas = useMemo(
    () => saidas.reduce((sum, tx) => sum + tx.amount, 0),
    [saidas]
  );

  const visibleTransactions = activeView === 'entrada' ? entradas : saidas;

  const handleOpenPopups = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanDescription = description.trim();
    if (!cleanDescription) {
      setFormError('Informe a descrição do serviço.');
      descriptionInputRef.current?.focus();
      return;
    }

    const parsedAmount = parseAmountInput(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > MAX_AMOUNT_VALUE) {
      setFormError('Informe um valor válido maior que zero.');
      return;
    }

    setPendingAmount(parsedAmount);
    setSelectedPayment(null);
    setPopupStep('payment');
  };

  const handleSelectPayment = (method: PaymentMethod) => {
    setSelectedPayment(method);
    setPopupStep('type');
  };

  const handleSelectTypeAndSave = async (type: TransactionType) => {
    if (!selectedPayment || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveTransaction({
        description: description.trim(),
        amount: pendingAmount,
        paymentMethod: selectedPayment,
        type,
      });
      setDescription('');
      setAmountInput('');
      setPendingAmount(0);
      setSelectedPayment(null);
      setPopupStep(null);
      setIsHistoryOpen(false);
      setHighlightedIndex(-1);
      setActiveView(type);
      setNow(new Date());
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
      setPopupStep(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleClosePopups = () => {
    if (isSaving) return;
    setPopupStep(null);
    setSelectedPayment(null);
  };

  const handleChooseConfirmYes = (tx: TransactionRecord) => {
    setConfirmDeleteId(null);
    setEnteredPin('');
    setPinError(null);
    setDeletePinModal({
      tx,
      pin: generateSecurityPin(),
    });
  };

  const handleCloseDeletePinModal = () => {
    if (isDeleting) return;
    setDeletePinModal(null);
    setEnteredPin('');
    setPinError(null);
  };

  const handleConfirmDeleteWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePinModal || isDeleting) return;

    if (enteredPin.trim() !== deletePinModal.pin) {
      setPinError('Senha incorreta. Digite os 4 dígitos exibidos.');
      pinInputRef.current?.focus();
      return;
    }

    setIsDeleting(true);
    setPinError(null);
    try {
      await onDeleteTransaction(deletePinModal.tx.id);
      setDeletePinModal(null);
      setEnteredPin('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className={
        isMobile
          ? 'grid grid-cols-1 gap-4 items-start'
          : 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-start'
      }
    >
      {/* Formulário de Lançamento */}
      <section
        className={
          isMobile
            ? 'bg-white border border-slate-200 rounded-xl p-4'
            : 'lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6'
        }
      >
        <div
          className={`flex items-baseline justify-between gap-3 border-b border-slate-200 ${
            isMobile ? 'pb-3.5' : 'pb-5'
          }`}
        >
          <h1 className={isMobile ? 'text-base font-semibold text-slate-900' : 'text-lg font-semibold text-slate-900'}>
            Novo Lançamento
          </h1>
          <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
            {formatAutoDateNow(now)}
          </span>
        </div>

        <form onSubmit={handleOpenPopups} className={isMobile ? 'mt-4 space-y-4' : 'mt-5 space-y-5'}>
          <div ref={descriptionFieldRef} className="space-y-2 relative">
            <label
              htmlFor="service-description"
              className="block text-sm font-medium text-slate-700"
            >
              Descrição do serviço
            </label>
            <input
              ref={descriptionInputRef}
              id="service-description"
              type="text"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isHistoryOpen && filteredSavedDescriptions.length > 0}
              aria-controls="description-history-list"
              maxLength={MAX_DESCRIPTION_LENGTH}
              value={description}
              onFocus={() => {
                if (description.trim().length > 0) {
                  setIsHistoryOpen(true);
                }
              }}
              onChange={(e) => {
                const nextValue = e.target.value;
                setDescription(nextValue);
                setIsHistoryOpen(nextValue.trim().length > 0);
                setHighlightedIndex(-1);
                if (formError) setFormError(null);
              }}
              onKeyDown={(e) => {
                if (!isHistoryOpen || filteredSavedDescriptions.length === 0) return;

                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlightedIndex((prev) =>
                    prev < filteredSavedDescriptions.length - 1 ? prev + 1 : 0
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlightedIndex((prev) =>
                    prev > 0 ? prev - 1 : filteredSavedDescriptions.length - 1
                  );
                } else if (e.key === 'Enter' && highlightedIndex >= 0) {
                  e.preventDefault();
                  const chosen = filteredSavedDescriptions[highlightedIndex];
                  if (chosen) {
                    setDescription(chosen.text);
                    setIsHistoryOpen(false);
                    setHighlightedIndex(-1);
                    if (formError) setFormError(null);
                  }
                } else if (e.key === 'Escape') {
                  setIsHistoryOpen(false);
                  setHighlightedIndex(-1);
                }
              }}
              placeholder="Ex.: Mercado, Venda, Energia"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 transition-colors"
            />

            {isHistoryOpen && filteredSavedDescriptions.length > 0 && (
              <div
                id="description-history-list"
                role="listbox"
                aria-label="Sugestões de descrição"
                className="absolute left-0 right-0 top-full mt-1 z-20 bg-white border border-slate-200 rounded-lg shadow-md max-h-56 overflow-y-auto divide-y divide-slate-100"
              >
                {filteredSavedDescriptions.map((item, idx) => (
                  <div
                    key={item.id}
                    role="option"
                    aria-selected={idx === highlightedIndex}
                    className={`flex items-center justify-between gap-2 transition-colors ${
                      idx === highlightedIndex ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setDescription(item.text);
                        setIsHistoryOpen(false);
                        setHighlightedIndex(-1);
                        if (formError) setFormError(null);
                        descriptionInputRef.current?.focus();
                      }}
                      className="flex-1 min-h-[40px] px-3.5 py-2 text-left text-sm text-slate-800 truncate cursor-pointer"
                    >
                      {item.text}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${item.text}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteSavedDescription(item.id);
                      }}
                      className="min-h-[40px] px-3 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="transaction-amount"
              className="block text-sm font-medium text-slate-700"
            >
              Valor (R$)
            </label>
            <div className={isMobile ? 'flex flex-col gap-2.5' : 'flex gap-2'}>
              <input
                id="transaction-amount"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="0,00"
                className="flex-1 min-h-[48px] px-3.5 py-2.5 text-lg font-mono tabular-nums font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 transition-colors"
              />
              <button
                type="submit"
                className={`min-h-[48px] px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isMobile ? 'w-full' : ''
                }`}
              >
                Lançar
              </button>
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-sm font-medium text-rose-700">
              {formError}
            </p>
          )}
        </form>
      </section>

      {/* Duas opções de visualização: Entrada e Saída */}
      <section
        className={
          isMobile
            ? 'bg-white border border-slate-200 rounded-xl overflow-hidden'
            : 'lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden'
        }
      >
        <div className="grid grid-cols-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveView('entrada')}
            className={`${isMobile ? 'px-4 py-3.5' : 'px-6 py-4'} text-left transition-colors cursor-pointer border-r border-slate-200 ${
              activeView === 'entrada'
                ? 'bg-emerald-50/60'
                : 'bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
                <ArrowDownLeft className="w-4 h-4" />
                Entradas
              </span>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {entradas.length}
              </span>
            </div>
            <div
              className={`mt-1.5 font-semibold font-mono tabular-nums text-emerald-700 ${
                isMobile ? 'text-lg' : 'text-xl'
              }`}
            >
              {formatCurrency(totalEntradas)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('saida')}
            className={`${isMobile ? 'px-4 py-3.5' : 'px-6 py-4'} text-left transition-colors cursor-pointer ${
              activeView === 'saida'
                ? 'bg-rose-50/60'
                : 'bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-800">
                <ArrowUpRight className="w-4 h-4" />
                Saídas
              </span>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {saidas.length}
              </span>
            </div>
            <div
              className={`mt-1.5 font-semibold font-mono tabular-nums text-rose-700 ${
                isMobile ? 'text-lg' : 'text-xl'
              }`}
            >
              {formatCurrency(totalSaidas)}
            </div>
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
            </div>
          ) : visibleTransactions.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              {activeView === 'entrada'
                ? 'Nenhuma entrada registrada.'
                : 'Nenhuma saída registrada.'}
            </div>
          ) : (
            visibleTransactions.map((tx) => (
              <div
                key={tx.id}
                className={`${
                  isMobile ? 'px-4 py-3' : 'px-6 py-3.5'
                } flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {tx.description}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <span className="font-mono tabular-nums">
                      {formatDateKeyPtBr(tx.dateKey)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimeFromTimestamp(tx.createdAt)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{PAYMENT_METHOD_LABELS[tx.paymentMethod]}</span>
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-sm font-semibold font-mono tabular-nums ${
                      tx.type === 'entrada' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {tx.type === 'entrada' ? '+' : '-'} {formatCurrency(tx.amount)}
                  </span>
                  {confirmDeleteId === tx.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-xs text-slate-600 mr-0.5">Excluir?</span>
                      <button
                        type="button"
                        onClick={() => handleChooseConfirmYes(tx)}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer"
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Excluir ${tx.description}`}
                      onClick={() => setConfirmDeleteId(tx.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <LaunchPopups
        step={popupStep}
        description={description.trim()}
        amount={pendingAmount}
        selectedPayment={selectedPayment}
        isSaving={isSaving}
        onSelectPayment={handleSelectPayment}
        onBackToPayment={() => setPopupStep('payment')}
        onSelectTypeAndSave={(type) => void handleSelectTypeAndSave(type)}
        onClose={handleClosePopups}
      />

      {deletePinModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Senha de Segurança"
        >
          <div className="w-full max-w-[270px] bg-white border border-slate-200 rounded-xl shadow-xl p-4">
            <form onSubmit={(e) => void handleConfirmDeleteWithPin(e)} className="space-y-3">
              <div className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-lg text-center">
                <span className="text-xl font-mono tabular-nums font-bold tracking-[0.35em] text-slate-900 select-all">
                  {deletePinModal.pin}
                </span>
              </div>

              <input
                ref={pinInputRef}
                id="delete-security-pin"
                aria-label="Digite a senha de 4 dígitos"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={enteredPin}
                onChange={(e) => {
                  setEnteredPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  if (pinError) setPinError(null);
                }}
                placeholder="0000"
                className="w-full min-h-[42px] px-3 py-1.5 text-center text-lg font-mono tabular-nums font-semibold tracking-[0.35em] text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
              />

              {pinError && (
                <p role="alert" className="text-xs font-medium text-rose-700 text-center">
                  {pinError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleCloseDeletePinModal}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isDeleting || enteredPin.length < 4}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
