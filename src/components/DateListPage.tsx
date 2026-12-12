import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Calendar, Download, FileText, Printer, Search, Trash2, X } from 'lucide-react';
import {
  formatAutoDateNow,
  formatCurrency,
  formatDateKeyPtBr,
  formatDateKeyWithWeekday,
  formatTimeFromTimestamp,
  LayoutMode,
  PAYMENT_METHOD_LABELS,
  TransactionRecord,
} from '../types';

interface DateListPageProps {
  transactions: TransactionRecord[];
  loading: boolean;
  layoutMode?: LayoutMode;
  onDeleteTransaction: (id: string) => Promise<void>;
}

interface DateGroup {
  dateKey: string;
  items: TransactionRecord[];
  totalEntradas: number;
  totalSaidas: number;
}

export const DateListPage: React.FC<DateListPageProps> = ({
  transactions,
  loading,
  layoutMode = 'pc',
  onDeleteTransaction,
}) => {
  const isMobile = layoutMode === 'mobile';
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isReportOpen, setIsReportOpen] = useState(false);

  useEffect(() => {
    if (!isReportOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsReportOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isReportOpen]);

  const filteredTransactions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (startDate && tx.dateKey < startDate) return false;
        if (endDate && tx.dateKey > endDate) return false;
        if (query && !tx.description.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => {
        const dateCmp = b.dateKey.localeCompare(a.dateKey);
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      });
  }, [transactions, searchQuery, startDate, endDate]);

  const groupedByDate = useMemo<DateGroup[]>(() => {
    const groupsMap = new Map<string, DateGroup>();
    for (const tx of filteredTransactions) {
      const existing = groupsMap.get(tx.dateKey);
      if (existing) {
        existing.items.push(tx);
        if (tx.type === 'entrada') existing.totalEntradas += tx.amount;
        else existing.totalSaidas += tx.amount;
      } else {
        groupsMap.set(tx.dateKey, {
          dateKey: tx.dateKey,
          items: [tx],
          totalEntradas: tx.type === 'entrada' ? tx.amount : 0,
          totalSaidas: tx.type === 'saida' ? tx.amount : 0,
        });
      }
    }

    return Array.from(groupsMap.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey)
    );
  }, [filteredTransactions]);

  const reportSummary = useMemo(() => {
    let totalEntradas = 0;
    let totalSaidas = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'entrada') totalEntradas += tx.amount;
      else totalSaidas += tx.amount;
    }
    return {
      totalEntradas,
      totalSaidas,
      balance: totalEntradas - totalSaidas,
      count: filteredTransactions.length,
    };
  }, [filteredTransactions]);

  const periodLabel = useMemo(() => {
    if (startDate && endDate) {
      return `${formatDateKeyPtBr(startDate)} até ${formatDateKeyPtBr(endDate)}`;
    }
    if (startDate) {
      return `A partir de ${formatDateKeyPtBr(startDate)}`;
    }
    if (endDate) {
      return `Até ${formatDateKeyPtBr(endDate)}`;
    }
    return 'Todas as datas';
  }, [startDate, endDate]);

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const marginLeft = 14;
    const pageWidth = 210;
    const contentWidth = pageWidth - marginLeft * 2;
    let y = 16;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text('CrisFinance - Relatório de Lançamentos', marginLeft, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`Gerado em: ${formatAutoDateNow(new Date())}`, marginLeft, y);
    y += 5;

    const cleanSearch = searchQuery.trim();
    const filterText = `Período: ${periodLabel}${cleanSearch ? `  |  Descrição: "${cleanSearch}"` : ''}`;
    const filterLines = doc.splitTextToSize(filterText, contentWidth) as string[];
    doc.text(filterLines, marginLeft, y);
    y += filterLines.length * 4.5 + 3;

    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(marginLeft, y, contentWidth, 16, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`Lançamentos: ${reportSummary.count}`, marginLeft + 4, y + 6.5);
    doc.setTextColor(4, 120, 87);
    doc.text(`Entradas: ${formatCurrency(reportSummary.totalEntradas)}`, marginLeft + 45, y + 6.5);
    doc.setTextColor(190, 18, 60);
    doc.text(`Saídas: ${formatCurrency(reportSummary.totalSaidas)}`, marginLeft + 100, y + 6.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Saldo: ${formatCurrency(reportSummary.balance)}`, marginLeft + 4, y + 12.5);
    y += 22;

    const drawTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.rect(marginLeft, y, contentWidth, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text('Data', marginLeft + 2, y + 4.8);
      doc.text('Hora', marginLeft + 24, y + 4.8);
      doc.text('Descrição', marginLeft + 38, y + 4.8);
      doc.text('Pagamento', marginLeft + 106, y + 4.8);
      doc.text('Tipo', marginLeft + 136, y + 4.8);
      doc.text('Valor', marginLeft + contentWidth - 2, y + 4.8, { align: 'right' });
      y += 8.5;
    };

    drawTableHeader();

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);

    for (const tx of filteredTransactions) {
      const descLines = doc.splitTextToSize(tx.description, 64) as string[];
      const rowHeight = Math.max(6, descLines.length * 4.2 + 2);

      if (y + rowHeight > 282) {
        doc.addPage();
        y = 16;
        drawTableHeader();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
      }

      doc.setTextColor(51, 65, 85);
      doc.text(formatDateKeyPtBr(tx.dateKey), marginLeft + 2, y + 4);
      doc.text(formatTimeFromTimestamp(tx.createdAt), marginLeft + 24, y + 4);

      doc.setTextColor(15, 23, 42);
      doc.text(descLines, marginLeft + 38, y + 4);

      doc.setTextColor(71, 85, 105);
      doc.text(PAYMENT_METHOD_LABELS[tx.paymentMethod], marginLeft + 106, y + 4);

      if (tx.type === 'entrada') {
        doc.setTextColor(4, 120, 87);
      } else {
        doc.setTextColor(190, 18, 60);
      }
      doc.text(tx.type === 'entrada' ? 'Entrada' : 'Saída', marginLeft + 136, y + 4);
      doc.text(
        `${tx.type === 'entrada' ? '+' : '-'} ${formatCurrency(tx.amount)}`,
        marginLeft + contentWidth - 2,
        y + 4,
        { align: 'right' }
      );

      y += rowHeight;
      doc.setDrawColor(241, 245, 249);
      doc.line(marginLeft, y - 0.5, marginLeft + contentWidth, y - 0.5);
    }

    const fileSuffix = startDate
      ? endDate
        ? `${startDate}_ate_${endDate}`
        : startDate
      : 'geral';
    doc.save(`relatorio-crisfinance-${fileSuffix}.pdf`);
  };

  return (
    <div className={isMobile ? 'space-y-4' : 'space-y-6'}>
      <div
        className={`flex ${
          isMobile ? 'flex-col gap-3' : 'flex-col lg:flex-row lg:items-center justify-between gap-4'
        } ${isReportOpen ? 'print:hidden' : ''}`}
      >
        <h1 className={isMobile ? 'text-base font-semibold text-slate-900' : 'text-lg font-semibold text-slate-900'}>
          Filtro
        </h1>

        <div className={isMobile ? 'flex flex-col gap-2.5' : 'flex flex-wrap items-center gap-3'}>
          <div className={isMobile ? 'relative w-full' : 'relative'}>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar descrição"
              className={`${
                isMobile ? 'w-full' : ''
              } min-h-[40px] pl-9 pr-3 py-1.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900`}
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              title={startDate ? `De: ${formatDateKeyPtBr(startDate)}` : 'Escolher data inicial'}
              className={`relative min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer overflow-hidden select-none ${
                startDate
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>De</span>
              <input
                type="date"
                aria-label="Data inicial"
                max={endDate || undefined}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="date-input-trigger absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>

            <label
              title={endDate ? `Até: ${formatDateKeyPtBr(endDate)}` : 'Escolher data final'}
              className={`relative min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer overflow-hidden select-none ${
                endDate
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Até</span>
              <input
                type="date"
                aria-label="Data final"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="date-input-trigger absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>

            <button
              type="button"
              disabled={loading || filteredTransactions.length === 0}
              onClick={() => setIsReportOpen(true)}
              className={`${
                isMobile ? 'flex-1 justify-center' : ''
              } min-h-[40px] px-4 py-1.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <FileText className="w-4 h-4" />
              <span>Gerar Relatório</span>
            </button>
          </div>
        </div>
      </div>

      <div className={isReportOpen ? 'print:hidden' : ''}>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="h-10 bg-slate-100 rounded animate-pulse" />
          <div className="h-10 bg-slate-100 rounded animate-pulse" />
          <div className="h-10 bg-slate-100 rounded animate-pulse" />
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center text-sm text-slate-500">
          Nenhum lançamento encontrado.
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByDate.map((group) => {
            const dailyBalance = group.totalEntradas - group.totalSaidas;
            return (
              <section
                key={group.dateKey}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div
                  className={`${
                    isMobile ? 'px-4 py-3' : 'px-6 py-3.5'
                  } bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5`}
                >
                  <h2 className="text-sm font-semibold text-slate-900">
                    {formatDateKeyWithWeekday(group.dateKey)}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums">
                    <span className="text-emerald-700">
                      Entradas: {formatCurrency(group.totalEntradas)}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-rose-700">
                      Saídas: {formatCurrency(group.totalSaidas)}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900">
                      Saldo: {formatCurrency(dailyBalance)}
                    </span>
                  </div>
                </div>

                {isMobile ? (
                  <div className="divide-y divide-slate-100">
                    {group.items.map((tx) => (
                      <div
                        key={tx.id}
                        className="px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {tx.description}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <span className="font-mono tabular-nums">
                              {formatTimeFromTimestamp(tx.createdAt)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{PAYMENT_METHOD_LABELS[tx.paymentMethod]}</span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={`text-sm font-semibold font-mono tabular-nums ${
                              tx.type === 'entrada' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {tx.type === 'entrada' ? '+' : '-'}{' '}
                            {formatCurrency(tx.amount)}
                          </span>
                          {confirmDeleteId === tx.id ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteTransaction(tx.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="text-xs font-semibold text-rose-700 cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-xs text-slate-500 cursor-pointer"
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
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-6 w-24">Hora</th>
                          <th className="py-2.5 px-4">Descrição</th>
                          <th className="py-2.5 px-4">Pagamento</th>
                          <th className="py-2.5 px-4">Tipo</th>
                          <th className="py-2.5 px-4 text-right">Valor</th>
                          <th className="py-2.5 px-6 text-right w-28">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {group.items.map((tx) => (
                          <tr
                            key={tx.id}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="py-3 px-6 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                              {formatTimeFromTimestamp(tx.createdAt)}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900">
                              {tx.description}
                            </td>
                            <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                              {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`text-xs font-semibold ${
                                  tx.type === 'entrada'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {tx.type === 'entrada' ? 'Entrada' : 'Saída'}
                              </span>
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                tx.type === 'entrada'
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {tx.type === 'entrada' ? '+' : '-'}{' '}
                              {formatCurrency(tx.amount)}
                            </td>
                            <td className="py-3 px-6 text-right whitespace-nowrap">
                              {confirmDeleteId === tx.id ? (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onDeleteTransaction(tx.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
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
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      </div>

      {isReportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4 print:static print:inset-auto print:bg-transparent print:p-0 print:block"
          role="dialog"
          aria-modal="true"
          aria-labelledby="filter-report-title"
        >
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh] print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none">
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
              <div className="min-w-0">
                <h2 id="filter-report-title" className="text-base font-semibold text-slate-900">
                  Relatório de Lançamentos
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Período: <span className="font-medium text-slate-700">{periodLabel}</span>
                  {searchQuery.trim() ? (
                    <>
                      {' · '}Descrição:{' '}
                      <span className="font-medium text-slate-700">
                        &ldquo;{searchQuery.trim()}&rdquo;
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                aria-label="Fechar"
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto print:overflow-visible print:p-0 print:pt-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <span className="block text-xs text-slate-500">Lançamentos</span>
                  <span className="mt-0.5 block text-sm font-semibold font-mono tabular-nums text-slate-900">
                    {reportSummary.count}
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <span className="block text-xs text-slate-500">Entradas</span>
                  <span className="mt-0.5 block text-sm font-semibold font-mono tabular-nums text-emerald-700">
                    {formatCurrency(reportSummary.totalEntradas)}
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <span className="block text-xs text-slate-500">Saídas</span>
                  <span className="mt-0.5 block text-sm font-semibold font-mono tabular-nums text-rose-700">
                    {formatCurrency(reportSummary.totalSaidas)}
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <span className="block text-xs text-slate-500">Saldo</span>
                  <span className="mt-0.5 block text-sm font-semibold font-mono tabular-nums text-slate-900">
                    {formatCurrency(reportSummary.balance)}
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-x-auto print:overflow-visible">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-3.5">Data</th>
                      <th className="py-2.5 px-3">Hora</th>
                      <th className="py-2.5 px-3">Descrição</th>
                      <th className="py-2.5 px-3">Pagamento</th>
                      <th className="py-2.5 px-3">Tipo</th>
                      <th className="py-2.5 px-3.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateKeyPtBr(tx.dateKey)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatTimeFromTimestamp(tx.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {tx.description}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              tx.type === 'entrada' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {tx.type === 'entrada' ? 'Entrada' : 'Saída'}
                          </span>
                        </td>
                        <td
                          className={`py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            tx.type === 'entrada' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {tx.type === 'entrada' ? '+' : '-'} {formatCurrency(tx.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-4 py-2 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Baixar PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
