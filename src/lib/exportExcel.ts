import * as XLSX from 'xlsx';
import type {Appointment, Client, Expense, StudioSettings} from '../types';
import {formatDateBR, formatPhoneDisplay, getRemainingAmount, toDateKey} from './utils';

interface ExportExcelParams {
  appointments: Appointment[];
  clients: Client[];
  expenses: Expense[];
  settings: StudioSettings;
  periodLabel: string;
  fileSuffix: string;
}

export function exportStudioToExcel({
  appointments,
  clients,
  expenses,
  settings,
  periodLabel,
  fileSuffix,
}: ExportExcelParams): void {
  const clientMap = new Map<string, Client>();
  for (const c of clients) clientMap.set(c.id, c);

  const wb = XLSX.utils.book_new();

  // 1. Aba: Atendimentos (todos os detalhes)
  const sortedAppointments = [...appointments].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : b.time.localeCompare(a.time);
  });

  const appointmentRows = sortedAppointments.map((apt) => {
    const client = clientMap.get(apt.clientId);
    const deposit = apt.depositPaid ? apt.depositAmount : 0;
    const remainingPaid =
      apt.status === 'completed'
        ? apt.completion?.remainingPaid ?? getRemainingAmount(apt)
        : 0;
    const tip = apt.status === 'completed' ? apt.completion?.tipAmount ?? 0 : 0;
    const totalReceived = apt.status === 'cancelled' ? 0 : deposit + remainingPaid + tip;
    const forecast = apt.status === 'scheduled' ? getRemainingAmount(apt) : 0;

    const statusLabel =
      apt.status === 'completed'
        ? 'Concluído'
        : apt.status === 'cancelled'
          ? 'Cancelado'
          : 'Agendado';

    const cancelOrigin = apt.cancellation
      ? apt.cancellation.requestedBy === 'client'
        ? 'Pelo Cliente'
        : 'Pela Profissional'
      : '';

    return {
      Data: formatDateBR(apt.date),
      Hora: apt.time,
      Cliente: client?.name || 'Cliente removida',
      WhatsApp: client ? formatPhoneDisplay(client.phone) : '',
      'Serviço(s)': apt.serviceNames.join(' + '),
      'Duração (min)': apt.durationMinutes,
      Local: apt.locationType === 'home' ? 'Domicílio' : 'Estúdio',
      Endereço: apt.locationAddress,
      Status: statusLabel,
      'Pacote Utilizado': apt.packageName || '',
      'Valor Total (R$)': Number(apt.totalPrice.toFixed(2)),
      'Sinal Pago (R$)': Number(deposit.toFixed(2)),
      'Forma Pgto Sinal': apt.depositPaid ? apt.depositPaymentMethod || '' : '',
      'Restante Recebido (R$)': Number(remainingPaid.toFixed(2)),
      'Forma Pgto Restante': apt.completion?.paymentMethod || '',
      'Caixinha (R$)': Number(tip.toFixed(2)),
      'Total Recebido (R$)': Number(totalReceived.toFixed(2)),
      'A Receber / Previsto (R$)': Number(forecast.toFixed(2)),
      'Avaliação (1-5)': apt.completion?.rating ?? '',
      Reagendamentos: apt.rescheduleHistory.length,
      'Cancelado Por': cancelOrigin,
      'Motivo Cancelamento': apt.cancellation?.reason || '',
      Observações: [apt.notes, apt.completion?.notes].filter(Boolean).join(' | '),
    };
  });

  const wsAppointments = XLSX.utils.json_to_sheet(
    appointmentRows.length > 0
      ? appointmentRows
      : [{Informação: 'Nenhum atendimento registrado neste período.'}]
  );
  wsAppointments['!cols'] = [
    {wch: 12},
    {wch: 8},
    {wch: 24},
    {wch: 18},
    {wch: 28},
    {wch: 13},
    {wch: 12},
    {wch: 30},
    {wch: 12},
    {wch: 24},
    {wch: 16},
    {wch: 15},
    {wch: 18},
    {wch: 20},
    {wch: 20},
    {wch: 14},
    {wch: 18},
    {wch: 22},
    {wch: 15},
    {wch: 15},
    {wch: 18},
    {wch: 24},
    {wch: 32},
  ];
  XLSX.utils.book_append_sheet(wb, wsAppointments, 'Atendimentos');

  // 2. Aba: Despesas
  const sortedExpenses = [...expenses].sort((a, b) => b.date.localeCompare(a.date));
  const expenseRows = sortedExpenses.map((exp) => ({
    Data: formatDateBR(exp.date),
    Descrição: exp.description,
    Categoria: exp.category,
    'Valor (R$)': Number(exp.amount.toFixed(2)),
    'Forma de Pagamento': exp.paymentMethod,
    Observações: exp.notes || '',
  }));

  const wsExpenses = XLSX.utils.json_to_sheet(
    expenseRows.length > 0
      ? expenseRows
      : [{Informação: 'Nenhuma despesa registrada neste período.'}]
  );
  wsExpenses['!cols'] = [
    {wch: 12},
    {wch: 32},
    {wch: 24},
    {wch: 14},
    {wch: 20},
    {wch: 30},
  ];
  XLSX.utils.book_append_sheet(wb, wsExpenses, 'Despesas');

  // 3. Aba: Resumo Financeiro
  let servicesReceived = 0;
  let depositsReceived = 0;
  let tipsReceived = 0;
  let forecastToReceive = 0;
  let completedCount = 0;
  let scheduledCount = 0;
  let cancelledClient = 0;
  let cancelledPro = 0;
  let rescheduledClient = 0;
  let rescheduledPro = 0;

  for (const apt of appointments) {
    for (const r of apt.rescheduleHistory) {
      if (r.requestedBy === 'client') rescheduledClient += 1;
      else rescheduledPro += 1;
    }
    if (apt.status === 'cancelled') {
      if (apt.cancellation?.requestedBy === 'client') cancelledClient += 1;
      else cancelledPro += 1;
      continue;
    }
    if (apt.depositPaid) depositsReceived += apt.depositAmount;
    if (apt.status === 'completed') {
      completedCount += 1;
      servicesReceived += apt.completion?.remainingPaid ?? getRemainingAmount(apt);
      tipsReceived += apt.completion?.tipAmount ?? 0;
    } else if (apt.status === 'scheduled') {
      scheduledCount += 1;
      forecastToReceive += getRemainingAmount(apt);
    }
  }

  let packagesRevenue = 0;
  for (const c of clients) {
    for (const pkg of c.packages) {
      packagesRevenue += pkg.pricePaid;
    }
  }

  const totalReceived = servicesReceived + depositsReceived + tipsReceived + packagesRevenue;
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalReceived - totalExpenses;

  const summaryRows = [
    {Indicador: 'Estúdio', Valor: settings.studioName},
    {Indicador: 'Período do Relatório', Valor: periodLabel},
    {Indicador: 'Exportado em', Valor: formatDateBR(toDateKey(new Date()))},
    {Indicador: '', Valor: ''},
    {Indicador: 'Receita de Serviços (Restante) (R$)', Valor: Number(servicesReceived.toFixed(2))},
    {Indicador: 'Sinais Recebidos (R$)', Valor: Number(depositsReceived.toFixed(2))},
    {Indicador: 'Caixinhas / Gorjetas (R$)', Valor: Number(tipsReceived.toFixed(2))},
    {Indicador: 'Pacotes Vendidos (R$)', Valor: Number(packagesRevenue.toFixed(2))},
    {Indicador: 'TOTAL RECEBIDO (R$)', Valor: Number(totalReceived.toFixed(2))},
    {Indicador: 'TOTAL DE DESPESAS (R$)', Valor: Number(totalExpenses.toFixed(2))},
    {Indicador: 'LUCRO LÍQUIDO (R$)', Valor: Number(netProfit.toFixed(2))},
    {Indicador: 'Previsto / A Receber (R$)', Valor: Number(forecastToReceive.toFixed(2))},
    {Indicador: '', Valor: ''},
    {Indicador: 'Atendimentos Concluídos', Valor: completedCount},
    {Indicador: 'Atendimentos Agendados', Valor: scheduledCount},
    {Indicador: 'Reagendados pelo Cliente', Valor: rescheduledClient},
    {Indicador: 'Reagendados pela Profissional', Valor: rescheduledPro},
    {Indicador: 'Cancelados pelo Cliente', Valor: cancelledClient},
    {Indicador: 'Cancelados pela Profissional', Valor: cancelledPro},
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{wch: 36}, {wch: 24}];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Financeiro');

  // 4. Aba: Clientes e Ficha Técnica
  const clientRows = clients.map((c) => {
    const completed = appointments.filter(
      (a) => a.clientId === c.id && a.status === 'completed'
    );
    const totalSpent = completed.reduce((acc, a) => {
      const dep = a.depositPaid ? a.depositAmount : 0;
      const rem = a.completion?.remainingPaid ?? getRemainingAmount(a);
      const tip = a.completion?.tipAmount ?? 0;
      return acc + dep + rem + tip;
    }, 0);
    const activePkgs = c.packages
      .filter((p) => p.usedSessions < p.totalSessions)
      .map((p) => `${p.name} (${p.usedSessions}/${p.totalSessions})`)
      .join('; ');

    const base: Record<string, string | number> = {
      Nome: c.name,
      WhatsApp: formatPhoneDisplay(c.phone),
      Instagram: c.instagram || '',
      Endereço: c.address || '',
      'Atendimentos Concluídos': completed.length,
      'Total Gasto (R$)': Number(totalSpent.toFixed(2)),
      'Pacotes Ativos': activePkgs,
      'Resgates Fidelidade': c.loyaltyRedemptions || 0,
      Observações: c.notes || '',
    };

    for (const q of settings.anamnesisQuestions) {
      const ans = c.anamnesis[q.id];
      if (!ans) {
        base[q.label] = 'Em branco';
      } else {
        const val = ans.value === 'yes' ? 'Sim' : ans.value === 'no' ? 'Não' : ans.value;
        base[q.label] = ans.detail ? `${val} — ${ans.detail}` : val;
      }
    }
    return base;
  });

  const wsClients = XLSX.utils.json_to_sheet(
    clientRows.length > 0 ? clientRows : [{Informação: 'Nenhuma cliente cadastrada.'}]
  );
  wsClients['!cols'] = [
    {wch: 24},
    {wch: 18},
    {wch: 18},
    {wch: 28},
    {wch: 22},
    {wch: 16},
    {wch: 28},
    {wch: 18},
    {wch: 28},
    ...settings.anamnesisQuestions.map(() => ({wch: 24})),
  ];
  XLSX.utils.book_append_sheet(wb, wsClients, 'Clientes');

  const safeStudio = (settings.studioName || 'ju-sobrancelhas')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `${safeStudio}-${fileSuffix}-${toDateKey(new Date())}.xlsx`;
  XLSX.writeFile(wb, filename);
}
