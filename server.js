require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const dbAdapter = require('./db');
const whatsappService = require('./whatsapp-service');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// SSE Clients set
const sseClients = new Set();

function broadcastSSE(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(msg);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

// Format Brazilian Real
function formatBRL(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Month arithmetic
function addMonthsToYearMonth(yearMonthStr, monthsToAdd) {
  const [y, m] = yearMonthStr.split('-').map(Number);
  const totalMonths = y * 12 + (m - 1) + monthsToAdd;
  const newY = Math.floor(totalMonths / 12);
  const newM = (totalMonths % 12) + 1;
  return `${newY}-${String(newM).padStart(2, '0')}`;
}

function addMonthsToDateStr(dateStr, monthsToAdd) {
  const base = String(dateStr || '').slice(0, 10);
  const match = base.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const targetYM = addMonthsToYearMonth(`${match[1]}-${match[2]}`, monthsToAdd);
  const [tY, tM] = targetYM.split('-').map(Number);
  const maxDay = new Date(tY, tM, 0).getDate();
  const day = Math.min(parseInt(match[3], 10) || 1, maxDay);
  const ymd = `${targetYM}-${String(day).padStart(2, '0')}`;
  return String(dateStr).includes('T') ? `${ymd}T12:00:00.000Z` : ymd;
}

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

function isFullYearCompetency(val) {
  return /^\d{4}-ALL$/i.test(String(val || '').trim());
}

function matchesCompetencyDate(dateStr, comp) {
  const s = String(dateStr || '');
  if (!s) return false;
  if (isFullYearCompetency(comp)) {
    return s.startsWith(`${comp.slice(0, 4)}-`);
  }
  return s.startsWith(comp);
}

function countInstallmentMonthsInCompetency(inst, comp) {
  if (!inst || !inst.startMonth || !inst.endMonth) return 0;
  if (isFullYearCompetency(comp)) {
    const year = parseInt(comp.slice(0, 4), 10);
    const [sY, sM] = inst.startMonth.split('-').map(Number);
    const [eY, eM] = inst.endMonth.split('-').map(Number);
    const startIdx = Math.max(year * 12 + 1, sY * 12 + sM);
    const endIdx = Math.min(year * 12 + 12, eY * 12 + eM);
    return Math.max(0, endIdx - startIdx + 1);
  }
  return (comp >= inst.startMonth && comp <= inst.endMonth) ? 1 : 0;
}

function formatYearMonthPT(yearMonthStr) {
  if (!yearMonthStr) return 'Indefinido';
  if (isFullYearCompetency(yearMonthStr)) {
    return `Ano Todo (${yearMonthStr.slice(0, 4)})`;
  }
  const [y, m] = yearMonthStr.split('-').map(Number);
  const monthName = MONTH_NAMES_PT[m - 1] || '';
  return `${monthName} de ${y}`;
}

function getCurrentYearMonth(overrideYM) {
  if (overrideYM && /^\d{4}-ALL$/i.test(String(overrideYM).trim())) {
    return `${String(overrideYM).trim().slice(0, 4)}-ALL`;
  }
  if (overrideYM && /^\d{4}-\d{2}$/.test(overrideYM)) return overrideYM;
  if (process.env.ACTIVE_COMPETENCY) return process.env.ACTIVE_COMPETENCY;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function normalizeResponsibleFilter(filter) {
  if (!filter) return [];
  let arr = [];
  if (Array.isArray(filter)) {
    arr = filter;
  } else if (typeof filter === 'string') {
    arr = filter.split(',');
  }
  return arr
    .map(s => String(s || '').trim().toLowerCase())
    .filter(s => s && s !== 'todos' && s !== 'all');
}

function getResponsibleFromQuery(reqUrl) {
  const all = reqUrl.searchParams.getAll('responsible');
  if (!all || all.length === 0) return [];
  const list = [];
  for (const item of all) {
    if (item.includes(',')) {
      list.push(...item.split(','));
    } else {
      list.push(item);
    }
  }
  return list;
}

// Financial calculations using database adapter
async function calculateFinancials(customYM, filterResponsible) {
  const db = await dbAdapter.getData();
  const currentYM = getCurrentYearMonth(customYM);
  const isYearMode = isFullYearCompetency(currentYM);
  const yearStr = currentYM.slice(0, 4);
  const refYM = isYearMode ? `${yearStr}-01` : currentYM;
  const activeRealYM = getCurrentYearMonth();

  const selectedResps = normalizeResponsibleFilter(filterResponsible);
  const isFiltered = selectedResps.length > 0;

  // Extract all unique responsibles across transactions and installments
  const isValidResp = (r) => {
    const s = String(r || '').trim();
    return Boolean(s) && !/^\d+\/\d+$/.test(s);
  };
  const responsiblesSet = new Set();
  (db.transactions || []).forEach(t => { if (isValidResp(t.responsible)) responsiblesSet.add(t.responsible.trim()); });
  (db.installments || []).forEach(i => { if (isValidResp(i.responsible)) responsiblesSet.add(i.responsible.trim()); });
  const allResponsibles = Array.from(responsiblesSet).filter(Boolean).sort();

  // Filter transactions and installments if specific responsible(s) are chosen
  const activeTransactions = (db.transactions || []).filter(tx => {
    if (!isFiltered) return true;
    return selectedResps.includes((tx.responsible || '').toLowerCase());
  });

  const activeInstallments = (db.installments || []).filter(inst => {
    if (!isFiltered) return true;
    return selectedResps.includes((inst.responsible || '').toLowerCase());
  });

  const cardsSummary = (db.cards || []).map(card => {
    const singleCardTxThisMonth = activeTransactions
      .filter(tx => tx.cardId === card.id && tx.type === 'EXPENSE' && !tx.isInstallment && matchesCompetencyDate(tx.date, currentYM))
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    const activeInstForCard = activeInstallments.filter(inst => inst.cardId === card.id && inst.endMonth >= (isYearMode ? activeRealYM : currentYM));
    
    const instThisMonth = activeInstallments
      .filter(inst => inst.cardId === card.id)
      .reduce((sum, inst) => sum + (countInstallmentMonthsInCompetency(inst, currentYM) * (Number(inst.installmentAmount) || 0)), 0);

    const currentInvoice = singleCardTxThisMonth + instThisMonth;

    const debtRefYM = isYearMode ? activeRealYM : currentYM;
    const totalRemainingDebt = activeInstForCard.reduce((sum, inst) => {
      const [curY, curM] = debtRefYM.split('-').map(Number);
      const [endY, endM] = inst.endMonth.split('-').map(Number);
      const diffMonths = (endY * 12 + endM) - (curY * 12 + curM) + 1;
      const remainingCount = Math.max(0, Math.min(inst.totalInstallments, diffMonths));
      return sum + (remainingCount * (Number(inst.installmentAmount) || 0));
    }, 0);

    const singleCardTxForLimit = isYearMode
      ? activeTransactions
          .filter(tx => tx.cardId === card.id && tx.type === 'EXPENSE' && !tx.isInstallment && tx.date.startsWith(activeRealYM))
          .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
      : singleCardTxThisMonth;

    const limitUsed = Math.min(card.limitTotal, singleCardTxForLimit + totalRemainingDebt);
    const limitAvailable = Math.max(0, card.limitTotal - limitUsed);
    const usedPercentage = card.limitTotal > 0 ? Math.round((limitUsed / card.limitTotal) * 100) : 0;

    return {
      ...card,
      currentInvoice,
      singleCardTxThisMonth,
      instThisMonth,
      limitUsed,
      limitAvailable,
      usedPercentage,
      activeInstallmentsCount: activeInstForCard.length
    };
  });

  const projectionMonths = [];
  let latestEndMonth = refYM;

  for (let i = 0; i < 18; i++) {
    const targetYM = addMonthsToYearMonth(refYM, i);
    const itemsInMonth = [];
    let monthTotal = 0;

    if (i === 0 || isYearMode) {
      const singlePurchasesTotal = activeTransactions
        .filter(tx => tx.cardId && tx.type === 'EXPENSE' && !tx.isInstallment && tx.date.startsWith(targetYM))
        .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

      if (singlePurchasesTotal > 0) {
        itemsInMonth.push({
          description: 'Compras Avulsas do Mês',
          amount: singlePurchasesTotal,
          cardName: 'Diversos'
        });
        monthTotal += singlePurchasesTotal;
      }
    }

    activeInstallments.forEach(inst => {
      if (targetYM >= inst.startMonth && targetYM <= inst.endMonth) {
        const card = db.cards.find(c => c.id === inst.cardId);
        if (!card) return;
        const [sY, sM] = inst.startMonth.split('-').map(Number);
        const [tY, tM] = targetYM.split('-').map(Number);
        const installmentNum = (tY * 12 + tM) - (sY * 12 + sM) + 1;

        itemsInMonth.push({
          id: inst.id,
          description: inst.description,
          installmentNum: installmentNum,
          totalInstallments: inst.totalInstallments,
          amount: inst.installmentAmount,
          cardName: card ? card.name : 'Cartão',
          cardId: inst.cardId,
          responsible: inst.responsible
        });
        monthTotal += inst.installmentAmount;

        if (inst.endMonth > latestEndMonth) {
          latestEndMonth = inst.endMonth;
        }
      }
    });

    projectionMonths.push({
      yearMonth: targetYM,
      monthLabel: formatYearMonthPT(targetYM),
      shortLabel: targetYM.split('-')[1] + '/' + targetYM.split('-')[0].slice(2),
      total: monthTotal,
      items: itemsInMonth
    });
  }

  const [curY, curM] = refYM.split('-').map(Number);
  const [endY, endM] = latestEndMonth.split('-').map(Number);
  const monthsUntilFree = Math.max(0, (endY * 12 + endM) - (curY * 12 + curM) + 1);

  const totalInvoicesCurrent = cardsSummary.reduce((sum, c) => sum + c.currentInvoice, 0);
  const totalCardsLimit = cardsSummary.reduce((sum, c) => sum + c.limitTotal, 0);
  const totalLimitUsed = cardsSummary.reduce((sum, c) => sum + c.limitUsed, 0);
  const totalLimitAvailable = Math.max(0, totalCardsLimit - totalLimitUsed);

  const currentMonthTransactions = activeTransactions.filter(tx => matchesCompetencyDate(tx.date, currentYM));
  const currentMonthIncomeTxs = currentMonthTransactions
    .filter(tx => tx.type === 'INCOME')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const currentMonthReceiveBills = (db.bills || [])
    .filter(b => b.type === 'RECEIVE' && (!b.dueDate || matchesCompetencyDate(b.dueDate, currentYM)) && (!isFiltered || selectedResps.includes((b.responsible || '').toLowerCase())))
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const currentMonthIncome = currentMonthIncomeTxs + currentMonthReceiveBills;
  const currentMonthExpenses = currentMonthTransactions
    .filter(tx => tx.type === 'EXPENSE' && !tx.isInstallment && (!tx.cardId || tx.paymentMethod !== 'CREDIT_CARD'))
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  // Dynamic budget spent amounts calculation
  const budgetsWithSpent = (db.budgets || []).map(b => {
    const txSpent = currentMonthTransactions
      .filter(tx => tx.type === 'EXPENSE' && tx.category && tx.category.toLowerCase().includes(b.category.toLowerCase()))
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const spent = txSpent > 0 ? txSpent : (b.spentAmount || 0);
    const percentage = b.monthlyLimit > 0 ? Math.min(100, Math.round((spent / b.monthlyLimit) * 100)) : 0;
    return {
      ...b,
      spentAmount: spent,
      percentage
    };
  });

  // Calculate stats for each individual responsible for current month or full year
  const responsibleStats = {};
  allResponsibles.forEach(r => {
    const rTxs = (db.transactions || []).filter(tx => (tx.responsible || '').toLowerCase() === r.toLowerCase() && matchesCompetencyDate(tx.date, currentYM));
    const rExpenses = rTxs.filter(tx => tx.type === 'EXPENSE' && !tx.isInstallment && (!tx.cardId || tx.paymentMethod !== 'CREDIT_CARD'))
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const rInvoices = (db.installments || [])
      .filter(inst => (inst.responsible || '').toLowerCase() === r.toLowerCase())
      .reduce((sum, inst) => sum + (countInstallmentMonthsInCompetency(inst, currentYM) * (Number(inst.installmentAmount) || 0)), 0);
    const rIncomeTxs = rTxs.filter(tx => tx.type === 'INCOME')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const rReceiveBills = (db.bills || [])
      .filter(b => b.type === 'RECEIVE' && (!b.dueDate || matchesCompetencyDate(b.dueDate, currentYM)) && (b.responsible || '').toLowerCase() === r.toLowerCase())
      .reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
    const rIncome = rIncomeTxs + rReceiveBills;
    responsibleStats[r] = {
      name: r,
      expenses: rExpenses,
      invoices: rInvoices,
      totalCommitted: rExpenses + rInvoices,
      income: rIncome,
      txCount: (db.transactions || []).filter(tx => (tx.responsible || '').toLowerCase() === r.toLowerCase()).length
    };
  });

  return {
    accountBalance: Number(db.accountBalance || 0),
    emergencyReserve: Number(db.emergencyReserve != null ? db.emergencyReserve : 0),
    investmentsBalance: Number(db.investmentsBalance != null ? db.investmentsBalance : 0),
    settings: db.settings || {},
    currentMonthIncome,
    currentMonthExpenses,
    totalInvoicesCurrent,
    totalCardsLimit,
    totalLimitUsed,
    totalLimitAvailable,
    cards: cardsSummary,
    budgets: budgetsWithSpent,
    goals: db.goals || [],
    bills: (db.bills || []).filter(b => !isFiltered || selectedResps.includes((b.responsible || '').toLowerCase())),
    isUsingSupabase: dbAdapter.isSupabaseConfigured(),
    currentCompetency: currentYM,
    currentCompetencyLabel: formatYearMonthPT(currentYM),
    responsibles: allResponsibles,
    responsibleStats,
    selectedResponsible: isFiltered ? selectedResps.join(',') : 'todos',
    projection: {
      months: projectionMonths,
      finishMonth: latestEndMonth,
      finishMonthFormatted: formatYearMonthPT(latestEndMonth),
      monthsUntilFree,
      hasActiveInstallments: activeInstallments.length > 0
    }
  };
}

// Natural Language Parser
async function parseWhatsAppMessage(rawText) {
  const db = await dbAdapter.getData();
  const text = (rawText || '').trim();
  const lower = text.toLowerCase();
  const currentYM = getCurrentYearMonth();

  // 0. GUARD: Ignorar anúncios, links, cupons e mensagens promocionais de grupos/lojas
  if (
    lower.includes('http://') ||
    lower.includes('https://') ||
    lower.includes('meli.la') ||
    lower.includes('cupom') ||
    lower.includes('compre aqui') ||
    lower.includes('anúncio') ||
    lower.includes('anuncio') ||
    lower.includes('oferta') ||
    lower.includes('promodehoje') ||
    lower.includes('promoção') ||
    lower.includes('promocao') ||
    lower.includes('estoque variam')
  ) {
    return {
      reply: '⚠️ Mensagem promocional ou link ignorado para registros financeiros.',
      action: 'IGNORED_PROMO'
    };
  }

  // 1. QUERY: Projeção de quando acaba a fatura
  if (
    lower.includes('quando acabo') ||
    lower.includes('quando acaba') ||
    lower.includes('projeção') ||
    lower.includes('projecao') ||
    lower.includes('termino da fatura') ||
    lower.includes('término') ||
    lower.includes('acabar a fatura') ||
    lower.includes('parcelamento') ||
    lower.includes('parcelas')
  ) {
    const fin = await calculateFinancials();
    if (!fin.projection.hasActiveInstallments) {
      return {
        reply: `🎉 *Você não possui compras parceladas ativas!*\n\nTodas as suas faturas estão livres de parcelamentos futuros.`,
        action: 'QUERY_PROJECTION'
      };
    }

    let itemsList = '';
    (db.installments || []).filter(inst => inst.endMonth >= currentYM).forEach(inst => {
      const card = db.cards.find(c => c.id === inst.cardId);
      const [curY, curM] = currentYM.split('-').map(Number);
      const [endY, endM] = inst.endMonth.split('-').map(Number);
      const remaining = Math.max(1, (endY * 12 + endM) - (curY * 12 + curM) + 1);
      itemsList += `• *${inst.description}* (${card ? card.name : 'Cartão'}): ${formatBRL(inst.installmentAmount)}/mês — faltam *${remaining} parcelas* (termina em *${formatYearMonthPT(inst.endMonth)}*)\n`;
    });

    return {
      reply: `📊 *Projeção de Quitação das suas Faturas:*\n\n${itemsList}\n🏁 *Previsão de Término Final*: **${fin.projection.finishMonthFormatted}** (daqui a ${fin.projection.monthsUntilFree} meses).\n\n💡 *Impacto*: A partir de ${fin.projection.finishMonthFormatted}, suas parcelas zeram e **${formatBRL(fin.totalLimitUsed)}** de limite estará 100% livre!`,
      action: 'QUERY_PROJECTION'
    };
  }

  // 2. QUERY: Fatura e Limite do Cartão
  if (
    lower.includes('fatura') ||
    lower.includes('limite') ||
    lower.includes('cartao') ||
    lower.includes('cartão') ||
    lower.includes('cartões')
  ) {
    const fin = await calculateFinancials();
    let cardsText = '';
    fin.cards.forEach(c => {
      cardsText += `💳 *${c.name}* (final ${c.last4})\n` +
                   `• Fatura Atual: *${formatBRL(c.currentInvoice)}*\n` +
                   `• Limite Usado: ${formatBRL(c.limitUsed)} de ${formatBRL(c.limitTotal)} (${c.usedPercentage}%)\n` +
                   `• Limite Disponível: *${formatBRL(c.limitAvailable)}*\n` +
                   `• Fechamento: dia ${c.closingDay} | Vencimento: dia ${c.dueDay}\n\n`;
    });

    return {
      reply: `📋 *Resumo dos seus Cartões & Faturas:*\n\n${cardsText}🎯 *Total das Faturas Abertas*: **${formatBRL(fin.totalInvoicesCurrent)}**\n🏁 *Término dos parcelamentos*: **${fin.projection.finishMonthFormatted}**`,
      action: 'QUERY_CARDS'
    };
  }

  // 3. QUERY: Saldo e Resumo Geral
  if (
    lower === 'saldo' ||
    lower.includes('qual meu saldo') ||
    lower.includes('extrato') ||
    lower.includes('resumo') ||
    lower.includes('quanto tenho') ||
    lower.includes('quanto gastei')
  ) {
    const fin = await calculateFinancials();
    return {
      reply: `💰 *Resumo Financeiro Geral:*\n\n• Saldo em Conta: *${formatBRL(fin.accountBalance)}*\n• Receitas este mês: *+${formatBRL(fin.currentMonthIncome)}*\n• Despesas este mês: *-${formatBRL(fin.currentMonthExpenses)}*\n• Faturas de Cartão abertas: *${formatBRL(fin.totalInvoicesCurrent)}*\n• Limite livre nos cartões: *${formatBRL(fin.totalLimitAvailable)}*`,
      action: 'QUERY_BALANCE'
    };
  }

  // 4. TRANSACTION: Compra Parcelada (ex: "comprei celular 2400 em 10x no nubank")
  const installmentRegex = /(?:comprei\s+(?:um|uma)?\s*)?([a-zA-ZÀ-ÿ0-9\s'-]+?)\s+(?:de\s+|por\s+)?(?:r\$\s*)?(\d+(?:[.,]\d+)?)\s*(?:em\s+|de\s+|parcelado\s+em\s+)?(\d+)\s*x(?:\s*(?:no|pelo|cart[aã]o)?\s*(.*))?/i;
  const matchInst = text.match(installmentRegex);

  if (matchInst && Number(matchInst[3]) > 1) {
    const desc = matchInst[1].replace(/^(comprei|gastei)\s+/i, '').trim();
    const rawTotal = matchInst[2].replace('.', '').replace(',', '.');
    const totalAmount = parseFloat(rawTotal);
    const numInstallments = parseInt(matchInst[3], 10);
    const cardQuery = (matchInst[4] || '').toLowerCase();

    if (!isNaN(totalAmount) && totalAmount > 0 && numInstallments > 1 && desc.length >= 2) {
      let selectedCard = db.cards[0] || { id: 'card-default', name: 'Cartão de Crédito', limitTotal: 5000 };
      if (cardQuery && db.cards.length > 0) {
        const found = db.cards.find(c => c.name.toLowerCase().includes(cardQuery) || cardQuery.includes(c.name.toLowerCase()));
        if (found) selectedCard = found;
      }

      const installmentAmount = Math.round((totalAmount / numInstallments) * 100) / 100;
      const startMonth = currentYM;
      const endMonth = addMonthsToYearMonth(currentYM, numInstallments - 1);

      let category = 'Compras & Parcelamentos';
      const descLower = desc.toLowerCase();
      if (descLower.includes('notebook') || descLower.includes('celular') || descLower.includes('iphone') || descLower.includes('tv') || descLower.includes('computador')) {
        category = 'Eletrônicos & Trabalho';
      } else if (descLower.includes('geladeira') || descLower.includes('fogao') || descLower.includes('cama') || descLower.includes('sofa')) {
        category = 'Casa & Eletrodomésticos';
      } else if (descLower.includes('passagem') || descLower.includes('viagem') || descLower.includes('hotel')) {
        category = 'Viagem & Lazer';
      }

      const newInstallment = {
        id: 'inst-' + Date.now().toString(36),
        cardId: selectedCard.id,
        description: desc.charAt(0).toUpperCase() + desc.slice(1),
        category: category,
        totalAmount: totalAmount,
        installmentAmount: installmentAmount,
        totalInstallments: numInstallments,
        currentInstallment: 1,
        startMonth: startMonth,
        endMonth: endMonth
      };

      await dbAdapter.addInstallment(newInstallment);

      const newTx = {
        id: 'tx-' + Date.now().toString(36),
        description: `${newInstallment.description} (1/${numInstallments})`,
        type: 'EXPENSE',
        amount: installmentAmount,
        category: category,
        paymentMethod: 'CREDIT_CARD',
        cardId: selectedCard.id,
        isInstallment: true,
        installmentId: newInstallment.id,
        date: new Date().toISOString().startsWith(currentYM) ? new Date().toISOString() : `${currentYM}-05T12:00:00.000Z`,
        source: 'WHATSAPP'
      };
      await dbAdapter.addTransaction(newTx);

      const fin = await calculateFinancials();
      const updatedCard = fin.cards.find(c => c.id === selectedCard.id) || selectedCard;

      return {
        reply: `✅ *Compra Parcelada Registrada!*\n\n` +
               `🛍️ *Item*: ${newInstallment.description}\n` +
               `💳 *Cartão*: ${selectedCard.name}\n` +
               `💰 *Valor Total*: ${formatBRL(totalAmount)} em *${numInstallments}x de ${formatBRL(installmentAmount)}*\n` +
               `🧾 *Parcela 1/${numInstallments}*: adicionada à fatura atual\n` +
               `🏁 *Previsão de Quitação*: **${formatYearMonthPT(endMonth)}**\n\n` +
               `📊 *Status do Cartão*: Fatura em *${formatBRL(updatedCard.currentInvoice)}* e Limite livre: *${formatBRL(updatedCard.limitAvailable)}*.`,
        action: 'ADD_INSTALLMENT',
        data: { installment: newInstallment, transaction: newTx }
      };
    }
  }

  // 5. TRANSACTION: Receita (ex: "recebi 4200 de salário", "ganhei 350 de freela")
  const incomeRegex = /^(?:recebi|ganhei|sal[aá]rio|freela|dep[oó]sito|deposito|renda|entrada)\s*(?:de\s+|no valor de\s+)?(?:r\$\s*)?(\d+(?:[.,]\d+)?)(?:\s*(?:de|com|do)?\s*(.*))?$/i;
  const matchIncome = text.match(incomeRegex);

  if (matchIncome) {
    const rawVal = matchIncome[1].replace('.', '').replace(',', '.');
    const val = parseFloat(rawVal);
    const extraDesc = (matchIncome[2] || '').trim();

    if (!isNaN(val) && val > 0) {
      let desc = 'Receita Recebida';
      if (extraDesc) desc = extraDesc.charAt(0).toUpperCase() + extraDesc.slice(1);
      else if (lower.includes('salario') || lower.includes('salário')) desc = 'Salário';
      else if (lower.includes('freela')) desc = 'Freela / Serviços';

      const newTx = {
        id: 'tx-' + Date.now().toString(36),
        description: desc,
        type: 'INCOME',
        amount: val,
        category: 'Renda & Salário',
        paymentMethod: 'PIX',
        cardId: null,
        date: new Date().toISOString().startsWith(currentYM) ? new Date().toISOString() : `${currentYM}-05T12:00:00.000Z`,
        source: 'WHATSAPP'
      };

      await dbAdapter.updateBalance(db.accountBalance + val);
      await dbAdapter.addTransaction(newTx);

      return {
        reply: `💵 *Receita Registrada!*\n\n• Descrição: ${newTx.description}\n• Valor: *+${formatBRL(val)}*\n• Saldo em Conta Atualizado: *${formatBRL(db.accountBalance + val)}*`,
        action: 'ADD_INCOME',
        data: newTx
      };
    }
  }

  // 6. TRANSACTION: Despesa Avulsa (Reconhecimento Estrito com Validação)
  let parsedDesc = null;
  let parsedAmount = 0;
  let parsedMethod = 'DEBIT';
  let paymentDetail = '';
  let selectedCardId = null;

  // Padrão A: Verbo + Valor + Descrição (ex: "gastei 50 no mercado", "paguei 80 de luz", "comprei tenis de 200")
  const matchVerbExpense = text.match(/^(?:gastei|paguei|comprei|despesa|gasto)\s+(?:r\$\s*)?(\d+(?:[.,]\d+)?)\s*(?:com|em|de|no|na)?\s*(.*)$/i);
  // Padrão B: Item + Valor (ex: "almoço 35", "uber 22 no pix", "mercado 150 no credito", "padaria 18,50")
  const matchItemAmount = text.match(/^([a-zA-ZÀ-ÿ0-9\s'-]{2,25})\s+(?:de\s+|por\s+)?(?:r\$\s*)?(\d+(?:[.,]\d+)?)(?:\s*(.*))?$/i);
  // Padrão C: Valor + Item (ex: "50 no uber", "R$ 35 de almoço", "120 no mercado")
  const matchAmountItem = text.match(/^(?:r\$\s*)?(\d+(?:[.,]\d+)?)\s+(?:no|na|com|em|de|para)\s+([a-zA-ZÀ-ÿ0-9\s'-]{2,25})(?:\s*(.*))?$/i);

  if (matchVerbExpense) {
    parsedAmount = parseFloat(matchVerbExpense[1].replace('.', '').replace(',', '.'));
    parsedDesc = (matchVerbExpense[2] || 'Despesa').trim();
    paymentDetail = parsedDesc.toLowerCase();
  } else if (matchItemAmount) {
    parsedDesc = matchItemAmount[1].trim();
    parsedAmount = parseFloat(matchItemAmount[2].replace('.', '').replace(',', '.'));
    paymentDetail = (matchItemAmount[3] || '').trim().toLowerCase();
  } else if (matchAmountItem) {
    parsedAmount = parseFloat(matchAmountItem[1].replace('.', '').replace(',', '.'));
    parsedDesc = matchAmountItem[2].trim();
    paymentDetail = (matchAmountItem[3] || '').trim().toLowerCase();
  }

  // Validação: só cria despesa se houver descrição válida e valor positivo
  if (parsedDesc && !isNaN(parsedAmount) && parsedAmount > 0) {
    if (
      paymentDetail.includes('credito') || 
      paymentDetail.includes('crédito') || 
      paymentDetail.includes('nubank') || 
      paymentDetail.includes('inter') ||
      paymentDetail.includes('cartao') ||
      paymentDetail.includes('cartão')
    ) {
      parsedMethod = 'CREDIT_CARD';
      const card = db.cards.find(c => paymentDetail.includes(c.name.toLowerCase()));
      selectedCardId = card ? card.id : (db.cards[0] ? db.cards[0].id : null);
    } else if (paymentDetail.includes('pix')) {
      parsedMethod = 'PIX';
    } else if (paymentDetail.includes('dinheiro')) {
      parsedMethod = 'CASH';
    } else {
      parsedMethod = 'DEBIT';
    }

    let category = 'Outros';
    const dLower = parsedDesc.toLowerCase();
    if (dLower.includes('almoço') || dLower.includes('almoco') || dLower.includes('jantar') || dLower.includes('lanche') || dLower.includes('restaurante') || dLower.includes('ifood') || dLower.includes('cafe') || dLower.includes('café')) {
      category = 'Alimentação';
    } else if (dLower.includes('mercado') || dLower.includes('feira') || dLower.includes('supermercado') || dLower.includes('padaria') || dLower.includes('acougue') || dLower.includes('açougue')) {
      category = 'Mercado';
    } else if (dLower.includes('uber') || dLower.includes('gasolina') || dLower.includes('combustivel') || dLower.includes('posto') || dLower.includes('99')) {
      category = 'Transporte';
    } else if (dLower.includes('farmacia') || dLower.includes('farmácia') || dLower.includes('remedio') || dLower.includes('remédio')) {
      category = 'Saúde';
    } else if (dLower.includes('luz') || dLower.includes('agua') || dLower.includes('água') || dLower.includes('internet') || dLower.includes('energia')) {
      category = 'Moradia & Contas';
    }

    const newTx = {
      id: 'tx-' + Date.now().toString(36),
      description: parsedDesc.charAt(0).toUpperCase() + parsedDesc.slice(1),
      type: 'EXPENSE',
      amount: parsedAmount,
      category: category,
      paymentMethod: parsedMethod,
      cardId: selectedCardId,
      isInstallment: false,
      date: new Date().toISOString(),
      source: 'WHATSAPP'
    };

    if (parsedMethod !== 'CREDIT_CARD') {
      await dbAdapter.updateBalance(Math.max(0, db.accountBalance - parsedAmount));
    }
    await dbAdapter.addTransaction(newTx);

    const fin = await calculateFinancials();
    let methodFeedback = '';
    if (parsedMethod === 'CREDIT_CARD') {
      const card = db.cards.find(c => c.id === selectedCardId);
      methodFeedback = `• Cartão: ${card ? card.name : 'Cartão de Crédito'}\n• Fatura: *${formatBRL(card ? card.currentInvoice : 0)}*`;
    } else {
      methodFeedback = `• Saldo em Conta: *${formatBRL(fin.accountBalance)}*`;
    }

    return {
      reply: `✅ *Despesa Registrada!*\n\n• Descrição: ${newTx.description}\n• Valor: *-${formatBRL(parsedAmount)}*\n• Categoria: 🏷️ ${category}\n${methodFeedback}`,
      action: 'ADD_EXPENSE',
      data: newTx
    };
  }

  return {
    reply: `👋 Olá! Sou o seu assessor financeiro. Você pode me mandar:\n\n` +
           `• *\"Almoço 35 no débito\"*\n` +
           `• *\"Uber 25 no pix\"*\n` +
           `• *\"Comprei Celular 2400 em 10x no nubank\"*\n` +
           `• *\"Recebi 4200 de salário\"*\n` +
           `• *\"fatura\"* ou *\"limite\"*\n` +
           `• *\"quando acabo a fatura\"*\n` +
           `• *\"saldo\"*`,
    action: 'HELP'
  };
}

// Request Body Parser helper
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        resolve({ rawBody: body });
      }
    });
    req.on('error', reject);
  });
}

// MIME types
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

// HTTP Server
const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Auth API: Login
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const { username, password } = body;
      const isValid = await dbAdapter.verifyAuth(username, password);
      if (isValid) {
        const profile = await dbAdapter.getUserProfile();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          user: {
            name: profile.name || 'Marques',
            username: username || profile.username || 'admin',
            role: profile.role || 'Administrador',
            email: profile.email || 'admin@lancei.com.br'
          },
          token: 'auth-' + Date.now().toString(36)
        }));
      } else {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Credenciais inválidas. Verifique seu usuário e senha.' }));
      }
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Auth API: Change Password
  if (pathname === '/api/auth/change-password' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const { currentPassword, newPassword } = body;
      await dbAdapter.changePassword(currentPassword, newPassword);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Senha atualizada com sucesso!' }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // User Profile API: GET & POST
  if (pathname === '/api/user/profile' && req.method === 'GET') {
    try {
      const profile = await dbAdapter.getUserProfile();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, profile }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  if (pathname === '/api/user/profile' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const updated = await dbAdapter.updateUserProfile(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, profile: updated, message: 'Perfil atualizado com sucesso!' }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // Health check / Keep-Alive route (UptimeRobot / Cron)
  if (pathname === '/health' || pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }));
    return;
  }

  // 1. SSE Stream: /api/events
  if (pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write('retry: 4000\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  // Database status: /api/database/status
  if (pathname === '/api/database/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: true,
      isSupabase: dbAdapter.isSupabaseConfigured()
    }));
    return;
  }

  // 2. Financial Summary API: /api/financial/summary
  if (pathname === '/api/financial/summary' && req.method === 'GET') {
    const targetMonth = reqUrl.searchParams.get('month') || null;
    const responsible = getResponsibleFromQuery(reqUrl);
    const fin = await calculateFinancials(targetMonth, responsible);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, data: fin }));
    return;
  }

  // 2.1 Update Balance API: /api/financial/balance
  if (pathname === '/api/financial/balance' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const newBal = parseFloat(body.balance) || 0;
      await dbAdapter.updateBalance(newBal);
      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, balance: newBal }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // 3. Invoice Projection API: /api/invoices/projection
  if (pathname === '/api/invoices/projection' && req.method === 'GET') {
    const targetMonth = reqUrl.searchParams.get('month') || null;
    const responsible = getResponsibleFromQuery(reqUrl);
    const fin = await calculateFinancials(targetMonth, responsible);
    const db = await dbAdapter.getData();
    let installments = db.installments || [];
    const resps = normalizeResponsibleFilter(responsible);
    if (resps.length > 0) {
      installments = installments.filter(i => resps.includes((i.responsible || '').toLowerCase()));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: true,
      projection: fin.projection,
      cards: fin.cards,
      installments: installments
    }));
    return;
  }

  // 4. Cards API: /api/cards
  if (pathname === '/api/cards') {
    if (req.method === 'GET') {
      const targetMonth = reqUrl.searchParams.get('month') || null;
      const responsible = getResponsibleFromQuery(reqUrl);
      const fin = await calculateFinancials(targetMonth, responsible);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, cards: fin.cards }));
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await parseBody(req);
        const newCard = {
          id: 'card-' + Date.now().toString(36),
          name: body.name || 'Novo Cartão',
          brand: body.brand || 'Mastercard',
          last4: body.last4 || '0000',
          color: body.color || 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
          limitTotal: parseFloat(body.limitTotal) || 5000.00,
          closingDay: parseInt(body.closingDay, 10) || 20,
          dueDay: parseInt(body.dueDay, 10) || 28
        };
        await dbAdapter.addCard(newCard);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, card: newCard }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  // 4.1 Card Item Operations: /api/cards/:id
  if (pathname.startsWith('/api/cards/') && !pathname.endsWith('/pay-invoice')) {
    const cardId = pathname.replace('/api/cards/', '');
    if (req.method === 'GET') {
      const db = await dbAdapter.getData();
      const card = (db.cards || []).find(c => c.id === cardId);
      if (!card) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Cartão não encontrado' }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: true, card }));
    }
    if (req.method === 'PUT' || req.method === 'PATCH') {
      try {
        const body = await parseBody(req);
        const updates = {};
        if (body.name !== undefined) updates.name = body.name;
        if (body.brand !== undefined) updates.brand = body.brand;
        if (body.last4 !== undefined) updates.last4 = body.last4;
        if (body.color !== undefined) updates.color = body.color;
        if (body.limitTotal !== undefined) updates.limitTotal = parseFloat(body.limitTotal) || 0;
        if (body.closingDay !== undefined) updates.closingDay = parseInt(body.closingDay, 10) || 1;
        if (body.dueDay !== undefined) updates.dueDay = parseInt(body.dueDay, 10) || 1;

        const updatedCard = await dbAdapter.updateCard(cardId, updates);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, card: updatedCard }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    }
    if (req.method === 'DELETE') {
      try {
        await dbAdapter.deleteCard(cardId);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    }
  }

  // 5. Installments API: /api/installments
  if (pathname === '/api/installments' && req.method === 'GET') {
    const db = await dbAdapter.getData();
    const responsible = getResponsibleFromQuery(reqUrl);
    const resps = normalizeResponsibleFilter(responsible);
    let installments = db.installments || [];
    if (resps.length > 0) {
      installments = installments.filter(i => resps.includes((i.responsible || '').toLowerCase()));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, installments: installments }));
    return;
  }

  // 5.1 Installment Item Operations: /api/installments/:id
  if (pathname.startsWith('/api/installments/')) {
    const instId = decodeURIComponent(pathname.replace('/api/installments/', ''));
    if (req.method === 'GET') {
      const db = await dbAdapter.getData();
      const inst = (db.installments || []).find(i => i.id === instId);
      if (!inst) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Parcelamento não encontrado' }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: true, installment: inst }));
    }
    if (req.method === 'PUT' || req.method === 'PATCH') {
      try {
        const db = await dbAdapter.getData();
        const existing = (db.installments || []).find(i => i.id === instId);
        if (!existing) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Parcelamento não encontrado' }));
        }

        const body = await parseBody(req);
        const escapeRegex = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        const nextResponsible = (body.responsible !== undefined ? String(body.responsible).trim() : (existing.responsible || 'Marcos')) || 'Marcos';
        let cleanDesc = body.description !== undefined ? String(body.description).trim() : String(existing.description || '').trim();
        if (!cleanDesc) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Descrição inválida' }));
        }

        // Remove trailing responsible tag matching old or new responsible to avoid duplication
        const tagsToStrip = [existing.responsible, nextResponsible].filter(Boolean);
        for (const tag of tagsToStrip) {
          const rx = new RegExp(`\\s*\\(${escapeRegex(tag)}\\)\\s*$`, 'i');
          cleanDesc = cleanDesc.replace(rx, '').trim();
        }
        const finalDesc = `${cleanDesc} (${nextResponsible})`;

        const installmentAmount = body.installmentAmount !== undefined
          ? parseFloat(body.installmentAmount)
          : Number(existing.installmentAmount || 0);
        if (isNaN(installmentAmount) || installmentAmount <= 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Valor da parcela inválido' }));
        }

        const totalInstallments = body.totalInstallments !== undefined
          ? parseInt(body.totalInstallments, 10)
          : parseInt(existing.totalInstallments, 10);
        if (isNaN(totalInstallments) || totalInstallments < 1) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Quantidade de parcelas inválida' }));
        }

        const startMonth = body.startMonth !== undefined ? String(body.startMonth).trim() : existing.startMonth;
        if (!/^\d{4}-\d{2}$/.test(startMonth || '')) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Mês de início inválido (use AAAA-MM)' }));
        }

        const endMonth = addMonthsToYearMonth(startMonth, totalInstallments - 1);
        const totalAmount = Number((installmentAmount * totalInstallments).toFixed(2));
        const cardId = body.cardId !== undefined ? (body.cardId || null) : existing.cardId;
        const category = body.category !== undefined
          ? (String(body.category).trim() || 'Compras Parceladas')
          : (existing.category || 'Compras Parceladas');

        const updates = {
          description: finalDesc,
          responsible: nextResponsible,
          cardId,
          category,
          installmentAmount,
          totalInstallments,
          totalAmount,
          startMonth,
          endMonth,
          currentInstallment: Math.min(totalInstallments, Math.max(1, parseInt(existing.currentInstallment, 10) || 1))
        };

        const updated = await dbAdapter.updateInstallment(instId, updates);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, installment: updated }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: err.message }));
      }
    }
    if (req.method === 'DELETE') {
      try {
        const db = await dbAdapter.getData();
        const existing = (db.installments || []).find(i => i.id === instId);
        if (!existing) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Parcelamento não encontrado' }));
        }
        await dbAdapter.deleteInstallment(instId);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, message: 'Parcelamento removido com sucesso' }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: err.message }));
      }
    }
  }

  // 6. Transactions API: /api/transactions
  if (pathname === '/api/transactions') {
    if (req.method === 'GET') {
      const db = await dbAdapter.getData();
      const responsible = getResponsibleFromQuery(reqUrl);
      const resps = normalizeResponsibleFilter(responsible);
      let txs = db.transactions || [];
      if (resps.length > 0) {
        txs = txs.filter(t => resps.includes((t.responsible || '').toLowerCase()));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, transactions: txs }));
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await parseBody(req);
        const amount = parseFloat(body.amount) || 0;
        const resp = (body.responsible || 'Marcos').trim();
        let desc = body.description || 'Lançamento Manual';
        if (!desc.includes('(')) {
          desc = `${desc} (${resp})`;
        }
        let txDate = body.date;
        if (!txDate) {
          const activeYM = getCurrentYearMonth();
          txDate = new Date().toISOString().startsWith(activeYM) ? new Date().toISOString() : `${activeYM}-05T12:00:00.000Z`;
        } else if (!txDate.includes('T')) {
          txDate = `${txDate}T12:00:00.000Z`;
        }

        const db = await dbAdapter.getData();

        // 1. Caso especial: Ajuste Manual de Saldo em Conta
        if (body.type === 'BALANCE' || body.isBalanceAdjustment) {
          const newBalance = amount;
          await dbAdapter.updateBalance(newBalance);
          const adjTx = {
            id: 'tx-' + Date.now().toString(36),
            description: desc || `Ajuste Manual de Saldo (${resp})`,
            type: 'INCOME',
            amount: newBalance,
            category: 'Ajuste de Saldo',
            paymentMethod: 'PIX',
            cardId: null,
            isInstallment: false,
            date: txDate,
            responsible: resp,
            account: body.account || resp,
            source: 'WEB'
          };
          await dbAdapter.addTransaction(adjTx);
          const updatedFin = await calculateFinancials();
          broadcastSSE('financial-updated', updatedFin);
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, transaction: adjTx, newBalance }));
          return;
        }

        // 2. Compra Parcelada com Quantidade de Parcelas
        const isInstallment = Boolean(body.isInstallment);
        const installmentsCount = parseInt(body.installmentsCount, 10) || 1;
        let cardId = body.cardId || null;

        // Failsafe: se meio de pagamento for CREDIT_CARD mas cardId não veio explícito, tenta inferir
        if ((body.paymentMethod === 'CREDIT_CARD' || isInstallment) && !cardId) {
          const cards = db.cards || [];
          const accLower = (body.account || '').toLowerCase();
          const descLower = (desc || '').toLowerCase();
          const matchedCard = cards.find(c => 
            (c.id && accLower.includes(c.id.toLowerCase())) ||
            (c.name && accLower.includes(c.name.toLowerCase())) ||
            (c.brand && accLower.includes(c.brand.toLowerCase())) ||
            (c.name && descLower.includes(c.name.toLowerCase().replace('cartão ', '')))
          );
          if (matchedCard) {
            cardId = matchedCard.id;
          }
        }

        let accountName = body.account || resp;
        if (cardId && db.cards) {
          const cObj = db.cards.find(c => c.id === cardId);
          if (cObj && (!body.account || body.account === resp || body.account === 'Conta Principal')) {
            accountName = cObj.name;
          }
        }

        let installmentId = null;
        let finalAmount = amount;
        let finalDesc = desc;

        if (isInstallment && installmentsCount > 1) {
          const totalAmount = body.totalAmount ? parseFloat(body.totalAmount) : (amount * (body.amountIsInstallment ? installmentsCount : 1));
          const instAmount = body.installmentAmount ? parseFloat(body.installmentAmount) : (body.amountIsInstallment ? amount : Number((amount / installmentsCount).toFixed(2)));
          const startMonth = txDate.slice(0, 7) || getCurrentYearMonth();
          const endMonth = addMonthsToYearMonth(startMonth, installmentsCount - 1);

          const newInstallment = {
            id: 'inst-' + Date.now().toString(36),
            cardId: cardId,
            description: desc,
            category: body.category || 'Compras Parceladas',
            totalAmount: totalAmount,
            installmentAmount: instAmount,
            totalInstallments: installmentsCount,
            currentInstallment: 1,
            startMonth: startMonth,
            endMonth: endMonth,
            responsible: resp
          };
          await dbAdapter.addInstallment(newInstallment);

          installmentId = newInstallment.id;
          finalAmount = instAmount;
          finalDesc = `${desc} (1/${installmentsCount})`;
        }

        const isFixed = (Boolean(body.isFixed) || (body.category || '').toLowerCase().trim() === 'conta fixa') && !(isInstallment && installmentsCount > 1);
        const fixedMonths = isFixed ? Math.min(120, Math.max(1, parseInt(body.fixedMonths, 10) || 12)) : 1;

        if (isFixed) {
          const baseUid = Date.now().toString(36);
          const createdTxs = [];
          const shouldUpdateBalance = body.updateBalance !== undefined ? Boolean(body.updateBalance) : true;
          const txType = body.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
          const txCat = body.category || 'Conta Fixa';

          for (let m = 0; m < fixedMonths; m++) {
            const occDate = addMonthsToDateStr(txDate, m);
            const occDue = body.dueDate ? addMonthsToDateStr(body.dueDate, m).slice(0, 10) : occDate.slice(0, 10);
            const occId = m === 0 ? `tx-fixa-${baseUid}` : `tx-fixa-${baseUid}-m${m + 1}`;
            const occPaid = m === 0 ? (body.isPaid !== undefined ? Boolean(body.isPaid) : true) : false;

            const occTx = {
              id: occId,
              description: finalDesc,
              type: txType,
              amount: finalAmount,
              category: txCat,
              paymentMethod: body.paymentMethod || 'PIX',
              cardId: cardId,
              isInstallment: false,
              installmentId: null,
              date: occDate,
              dueDate: occDue,
              isPaid: occPaid,
              responsible: resp,
              account: accountName,
              source: 'WEB'
            };

            await dbAdapter.addTransaction(occTx);
            createdTxs.push(occTx);

            if (txType === 'EXPENSE') {
              await dbAdapter.addBill({
                id: occId.replace(/^tx-/, 'bill-'),
                description: finalDesc,
                amount: finalAmount,
                dueDate: occDue,
                type: 'PAY',
                isPaid: occPaid,
                responsible: resp
              });
            }
          }

          if (shouldUpdateBalance) {
            if (txType === 'INCOME') {
              await dbAdapter.updateBalance(db.accountBalance + finalAmount);
            } else if ((body.paymentMethod || 'PIX') !== 'CREDIT_CARD' && !cardId) {
              await dbAdapter.updateBalance(Math.max(0, db.accountBalance - finalAmount));
            }
          }

          const updatedFin = await calculateFinancials();
          broadcastSSE('financial-updated', updatedFin);
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: true,
            transaction: createdTxs[0],
            transactions: createdTxs,
            fixedMonthsCreated: createdTxs.length
          }));
          return;
        }

        const newTx = {
          id: 'tx-' + Date.now().toString(36),
          description: finalDesc,
          type: body.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
          amount: finalAmount,
          category: body.category || 'Geral',
          paymentMethod: body.paymentMethod || 'PIX',
          cardId: cardId,
          isInstallment: isInstallment && installmentsCount > 1,
          installmentId: installmentId,
          date: txDate,
          dueDate: body.dueDate || null,
          isPaid: body.isPaid !== undefined ? Boolean(body.isPaid) : true,
          responsible: resp,
          account: accountName,
          source: 'WEB'
        };

        const shouldUpdateBalance = body.updateBalance !== undefined ? Boolean(body.updateBalance) : true;
        if (shouldUpdateBalance) {
          if (newTx.type === 'INCOME') {
            await dbAdapter.updateBalance(db.accountBalance + finalAmount);
          } else if (newTx.paymentMethod !== 'CREDIT_CARD' && !cardId && !isInstallment) {
            await dbAdapter.updateBalance(Math.max(0, db.accountBalance - finalAmount));
          }
        }

        await dbAdapter.addTransaction(newTx);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, transaction: newTx }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  // UPDATE TRANSACTION: PUT /api/transactions/:id or PATCH
  if (pathname.startsWith('/api/transactions/') && (req.method === 'PUT' || req.method === 'PATCH')) {
    const id = pathname.replace('/api/transactions/', '');
    try {
      const body = await parseBody(req);
      const updates = {};
      if (body.description !== undefined) updates.description = body.description;
      if (body.type !== undefined) updates.type = body.type;
      if (body.amount !== undefined) updates.amount = parseFloat(body.amount);
      if (body.category !== undefined) updates.category = body.category;
      if (body.paymentMethod !== undefined) updates.paymentMethod = body.paymentMethod;
      if (body.cardId !== undefined) updates.cardId = body.cardId;
      if (body.isInstallment !== undefined) updates.isInstallment = Boolean(body.isInstallment);
      if (body.installmentId !== undefined) updates.installmentId = body.installmentId;
      if (body.date !== undefined) {
        let d = body.date;
        if (d && !d.includes('T')) d = `${d}T12:00:00.000Z`;
        updates.date = d;
      }
      if (body.responsible !== undefined) updates.responsible = body.responsible;
      if (body.account !== undefined) updates.account = body.account;
      if (body.isPaid !== undefined) updates.isPaid = Boolean(body.isPaid);
      if (body.dueDate !== undefined) updates.dueDate = body.dueDate;

      const updated = await dbAdapter.updateTransaction(id, updates);
      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, transaction: updated }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  if (pathname.startsWith('/api/transactions/') && req.method === 'DELETE') {
    const id = pathname.replace('/api/transactions/', '');
    await dbAdapter.deleteTransaction(id);
    if (id.startsWith('tx-fixa-')) {
      await dbAdapter.deleteBill(id.replace(/^tx-/, 'bill-'));
    }
    const updatedFin = await calculateFinancials();
    broadcastSSE('financial-updated', updatedFin);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Transação removida' }));
    return;
  }

  // =========================================================================
  // BUDGETS API: /api/budgets
  // =========================================================================
  if (pathname === '/api/budgets') {
    if (req.method === 'GET') {
      const fin = await calculateFinancials();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, budgets: fin.budgets }));
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await parseBody(req);
        const newBudget = {
          id: 'orc-' + Date.now().toString(36),
          category: body.category || 'Geral',
          monthlyLimit: parseFloat(body.monthlyLimit) || 1000.00,
          spentAmount: parseFloat(body.spentAmount) || 0.00
        };
        await dbAdapter.addBudget(newBudget);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, budget: newBudget }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  if (pathname.startsWith('/api/budgets/') && req.method === 'DELETE') {
    const id = pathname.replace('/api/budgets/', '');
    await dbAdapter.deleteBudget(id);
    const updatedFin = await calculateFinancials();
    broadcastSSE('financial-updated', updatedFin);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Orçamento removido' }));
    return;
  }

  // =========================================================================
  // GOALS API: /api/goals
  // =========================================================================
  if (pathname === '/api/goals') {
    if (req.method === 'GET') {
      const db = await dbAdapter.getData();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, goals: db.goals || [] }));
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await parseBody(req);
        const newGoal = {
          id: 'goal-' + Date.now().toString(36),
          title: body.title || 'Nova Meta',
          targetAmount: parseFloat(body.targetAmount) || 10000.00,
          currentAmount: parseFloat(body.currentAmount) || 0.00,
          deadlineDate: body.deadlineDate || null
        };
        await dbAdapter.addGoal(newGoal);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, goal: newGoal }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  if (pathname.startsWith('/api/goals/') && req.method === 'DELETE') {
    const id = pathname.replace('/api/goals/', '');
    await dbAdapter.deleteGoal(id);
    const updatedFin = await calculateFinancials();
    broadcastSSE('financial-updated', updatedFin);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Meta removida' }));
    return;
  }

  // =========================================================================
  // BILLS API: /api/bills
  // =========================================================================
  if (pathname === '/api/bills') {
    if (req.method === 'GET') {
      const db = await dbAdapter.getData();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, bills: db.bills || [] }));
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await parseBody(req);
        const newBill = {
          id: 'bill-' + Date.now().toString(36),
          description: body.description || 'Novo Título',
          amount: parseFloat(body.amount) || 0,
          dueDate: body.dueDate || new Date().toISOString().slice(0, 10),
          type: body.type === 'RECEIVE' ? 'RECEIVE' : 'PAY',
          isPaid: Boolean(body.isPaid)
        };
        await dbAdapter.addBill(newBill);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, bill: newBill }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  if (pathname.startsWith('/api/bills/') && pathname.endsWith('/toggle') && req.method === 'PATCH') {
    try {
      const id = pathname.replace('/api/bills/', '').replace('/toggle', '');
      const body = await parseBody(req);
      await dbAdapter.toggleBill(id, body.isPaid);
      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Status alterado' }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  if (pathname === '/api/bills/pay-all' && req.method === 'POST') {
    await dbAdapter.payAllBills();
    const updatedFin = await calculateFinancials();
    broadcastSSE('financial-updated', updatedFin);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Todas as contas pagas' }));
    return;
  }

  if (pathname === '/api/bills/receive-all' && req.method === 'POST') {
    await dbAdapter.receiveAllBills();
    const updatedFin = await calculateFinancials();
    broadcastSSE('financial-updated', updatedFin);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Todas as receitas conciliadas' }));
    return;
  }

  if (pathname.startsWith('/api/bills/') && req.method === 'DELETE') {
    const id = pathname.replace('/api/bills/', '');
    await dbAdapter.deleteBill(id);
    const updatedFin = await calculateFinancials();
    broadcastSSE('financial-updated', updatedFin);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Conta removida' }));
    return;
  }

  // =========================================================================
  // CARD INVOICE SETTLEMENT: /api/cards/:id/pay-invoice
  // =========================================================================
  if (pathname.startsWith('/api/cards/') && pathname.endsWith('/pay-invoice') && req.method === 'POST') {
    try {
      const cardId = pathname.replace('/api/cards/', '').replace('/pay-invoice', '');
      const fin = await calculateFinancials();
      const card = fin.cards.find(c => c.id === cardId);
      if (!card) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Cartão não encontrado' }));
      }

      const invoiceAmount = card.currentInvoice || 0;
      const currentYM = getCurrentYearMonth();
      if (invoiceAmount > 0) {
        // Register payment transaction
        const payTx = {
          id: 'tx-pay-inv-' + Date.now().toString(36),
          description: `Pagamento Fatura ${card.name}`,
          type: 'EXPENSE',
          amount: invoiceAmount,
          category: 'Faturas & Cartões',
          paymentMethod: 'DEBIT',
          cardId: null,
          isInstallment: false,
          date: new Date().toISOString().startsWith(currentYM) ? new Date().toISOString() : `${currentYM}-05T12:00:00.000Z`,
          source: 'WEB'
        };

        const db = await dbAdapter.getData();
        await dbAdapter.updateBalance(Math.max(0, db.accountBalance - invoiceAmount));
        await dbAdapter.addTransaction(payTx);
      }

      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: `Fatura de ${formatBRL(invoiceAmount)} liquidada com sucesso!` }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // =========================================================================
  // INVESTMENTS API: /api/investments
  // =========================================================================
  if (pathname === '/api/investments' && req.method === 'GET') {
    try {
      const invData = await dbAdapter.getInvestmentsData();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, ...invData }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  if (pathname === '/api/investments/config' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const updated = await dbAdapter.updateInvestmentConfig(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, config: updated }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  if (pathname === '/api/investments/assets' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const assetClass = body.assetClass === 'VARIABLE' ? 'VARIABLE' : 'FIXED';
      const name = String(body.name || '').trim();
      if (!name) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Informe o nome do ativo' }));
      }

      const quantity = assetClass === 'VARIABLE' ? (parseFloat(body.quantity) || 0) : 0;
      const averagePrice = assetClass === 'VARIABLE' ? (parseFloat(body.averagePrice) || 0) : 0;
      const currentPrice = assetClass === 'VARIABLE'
        ? (parseFloat(body.currentPrice) || averagePrice || 0)
        : 0;

      const investedAmount = assetClass === 'VARIABLE' && quantity > 0 && averagePrice > 0
        ? Number((quantity * averagePrice).toFixed(2))
        : Number((parseFloat(body.investedAmount) || 0).toFixed(2));

      const currentValue = assetClass === 'VARIABLE' && quantity > 0 && currentPrice > 0
        ? Number((quantity * currentPrice).toFixed(2))
        : Number((parseFloat(body.currentValue) || investedAmount || 0).toFixed(2));

      const newAsset = {
        id: 'inv-' + Date.now().toString(36),
        name,
        ticker: String(body.ticker || '').trim().toUpperCase(),
        assetClass,
        subType: String(body.subType || (assetClass === 'FIXED' ? 'CDB / RDB' : 'Ações')).trim(),
        institution: String(body.institution || '').trim(),
        responsible: String(body.responsible || 'Marcos').trim(),
        indexer: String(body.indexer || '').trim(),
        liquidity: String(body.liquidity || '').trim(),
        maturityDate: body.maturityDate || null,
        quantity,
        averagePrice,
        currentPrice,
        investedAmount,
        currentValue,
        dividendYield: parseFloat(body.dividendYield) || 0,
        notes: String(body.notes || '').trim(),
        createdAt: new Date().toISOString()
      };

      await dbAdapter.addInvestmentAsset(newAsset);

      if (body.recordInitialContribution !== false && investedAmount > 0) {
        const contribDate = body.date && /^\d{4}-\d{2}-\d{2}/.test(body.date)
          ? body.date.slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        await dbAdapter.addInvestmentContribution({
          id: 'inv-c-' + Date.now().toString(36),
          assetId: newAsset.id,
          assetName: newAsset.ticker ? `${newAsset.ticker} • ${newAsset.name}` : newAsset.name,
          assetClass: newAsset.assetClass,
          operationType: 'CONTRIBUTION',
          amount: investedAmount,
          quantity,
          unitPrice: averagePrice,
          date: contribDate,
          responsible: newAsset.responsible,
          notes: 'Aporte inicial'
        });
      }

      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, asset: newAsset }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  if (pathname.startsWith('/api/investments/assets/')) {
    const assetId = decodeURIComponent(pathname.replace('/api/investments/assets/', ''));
    if (req.method === 'PUT' || req.method === 'PATCH') {
      try {
        const invData = await dbAdapter.getInvestmentsData();
        const existing = (invData.assets || []).find(a => a.id === assetId);
        if (!existing) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Ativo não encontrado' }));
        }

        const body = await parseBody(req);
        const assetClass = body.assetClass !== undefined
          ? (body.assetClass === 'VARIABLE' ? 'VARIABLE' : 'FIXED')
          : existing.assetClass;

        const updates = { assetClass };
        if (body.name !== undefined) updates.name = String(body.name).trim();
        if (body.ticker !== undefined) updates.ticker = String(body.ticker).trim().toUpperCase();
        if (body.subType !== undefined) updates.subType = String(body.subType).trim();
        if (body.institution !== undefined) updates.institution = String(body.institution).trim();
        if (body.responsible !== undefined) updates.responsible = String(body.responsible).trim();
        if (body.indexer !== undefined) updates.indexer = String(body.indexer).trim();
        if (body.liquidity !== undefined) updates.liquidity = String(body.liquidity).trim();
        if (body.maturityDate !== undefined) updates.maturityDate = body.maturityDate || null;
        if (body.dividendYield !== undefined) updates.dividendYield = parseFloat(body.dividendYield) || 0;
        if (body.notes !== undefined) updates.notes = String(body.notes).trim();

        if (assetClass === 'VARIABLE') {
          const qty = body.quantity !== undefined ? (parseFloat(body.quantity) || 0) : Number(existing.quantity || 0);
          const avg = body.averagePrice !== undefined ? (parseFloat(body.averagePrice) || 0) : Number(existing.averagePrice || 0);
          const cur = body.currentPrice !== undefined ? (parseFloat(body.currentPrice) || 0) : Number(existing.currentPrice || avg || 0);
          updates.quantity = qty;
          updates.averagePrice = avg;
          updates.currentPrice = cur;
          updates.investedAmount = qty > 0 && avg > 0
            ? Number((qty * avg).toFixed(2))
            : (body.investedAmount !== undefined ? Number((parseFloat(body.investedAmount) || 0).toFixed(2)) : Number(existing.investedAmount || 0));
          updates.currentValue = qty > 0 && cur > 0
            ? Number((qty * cur).toFixed(2))
            : (body.currentValue !== undefined ? Number((parseFloat(body.currentValue) || 0).toFixed(2)) : Number(existing.currentValue || 0));
        } else {
          if (body.investedAmount !== undefined) updates.investedAmount = Number((parseFloat(body.investedAmount) || 0).toFixed(2));
          if (body.currentValue !== undefined) updates.currentValue = Number((parseFloat(body.currentValue) || 0).toFixed(2));
        }

        const updated = await dbAdapter.updateInvestmentAsset(assetId, updates);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, asset: updated }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
      return;
    }

    if (req.method === 'DELETE') {
      try {
        await dbAdapter.deleteInvestmentAsset(assetId);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: 'Ativo removido' }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
      return;
    }
  }

  if (pathname === '/api/investments/contributions' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const invData = await dbAdapter.getInvestmentsData();
      const asset = (invData.assets || []).find(a => a.id === body.assetId);
      if (!asset) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Selecione um ativo válido' }));
      }

      const operationType = ['CONTRIBUTION', 'YIELD', 'REDEMPTION'].includes(body.operationType)
        ? body.operationType
        : 'CONTRIBUTION';

      const quantity = asset.assetClass === 'VARIABLE' ? (parseFloat(body.quantity) || 0) : 0;
      const unitPrice = asset.assetClass === 'VARIABLE' ? (parseFloat(body.unitPrice) || 0) : 0;
      let amount = parseFloat(body.amount) || 0;
      if (amount <= 0 && quantity > 0 && unitPrice > 0) {
        amount = Number((quantity * unitPrice).toFixed(2));
      }
      if (amount <= 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Informe um valor maior que zero' }));
      }

      const contribDate = body.date && /^\d{4}-\d{2}-\d{2}/.test(body.date)
        ? body.date.slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const contrib = {
        id: 'inv-c-' + Date.now().toString(36),
        assetId: asset.id,
        assetName: asset.ticker ? `${asset.ticker} • ${asset.name}` : asset.name,
        assetClass: asset.assetClass,
        operationType,
        amount: Number(amount.toFixed(2)),
        quantity,
        unitPrice,
        date: contribDate,
        responsible: String(body.responsible || asset.responsible || 'Marcos').trim(),
        notes: String(body.notes || '').trim()
      };

      await dbAdapter.addInvestmentContribution(contrib);

      // Recalculate asset position
      const nextUpdates = {};
      if (operationType === 'CONTRIBUTION') {
        if (asset.assetClass === 'VARIABLE' && quantity > 0) {
          const prevQty = Number(asset.quantity || 0);
          const prevInv = Number(asset.investedAmount || 0);
          const newQty = Number((prevQty + quantity).toFixed(6));
          const newInv = Number((prevInv + amount).toFixed(2));
          const newAvg = newQty > 0 ? Number((newInv / newQty).toFixed(4)) : 0;
          const newCurPrice = unitPrice > 0 ? unitPrice : Number(asset.currentPrice || newAvg);
          nextUpdates.quantity = newQty;
          nextUpdates.averagePrice = newAvg;
          nextUpdates.currentPrice = newCurPrice;
          nextUpdates.investedAmount = newInv;
          nextUpdates.currentValue = Number((newQty * newCurPrice).toFixed(2));
        } else {
          nextUpdates.investedAmount = Number((Number(asset.investedAmount || 0) + amount).toFixed(2));
          nextUpdates.currentValue = Number((Number(asset.currentValue || 0) + amount).toFixed(2));
        }
      } else if (operationType === 'YIELD') {
        // Yield/Dividend increases currentValue if reinvested (default true for RF, optional for RV)
        if (body.reinvest !== false) {
          nextUpdates.currentValue = Number((Number(asset.currentValue || 0) + amount).toFixed(2));
        }
      } else if (operationType === 'REDEMPTION') {
        if (asset.assetClass === 'VARIABLE' && quantity > 0) {
          const prevQty = Number(asset.quantity || 0);
          const newQty = Math.max(0, Number((prevQty - quantity).toFixed(6)));
          const avg = Number(asset.averagePrice || 0);
          const curPrice = unitPrice > 0 ? unitPrice : Number(asset.currentPrice || avg);
          nextUpdates.quantity = newQty;
          nextUpdates.currentPrice = curPrice;
          nextUpdates.investedAmount = Number((newQty * avg).toFixed(2));
          nextUpdates.currentValue = Number((newQty * curPrice).toFixed(2));
        } else {
          const prevCur = Number(asset.currentValue || 0);
          const prevInv = Number(asset.investedAmount || 0);
          const ratio = prevCur > 0 ? Math.min(1, amount / prevCur) : 1;
          nextUpdates.currentValue = Math.max(0, Number((prevCur - amount).toFixed(2)));
          nextUpdates.investedAmount = Math.max(0, Number((prevInv * (1 - ratio)).toFixed(2)));
        }
      }

      if (Object.keys(nextUpdates).length > 0) {
        await dbAdapter.updateInvestmentAsset(asset.id, nextUpdates);
      }

      if (body.syncAccountBalance) {
        const db = await dbAdapter.getData();
        if (operationType === 'CONTRIBUTION') {
          await dbAdapter.updateBalance(Math.max(0, Number(db.accountBalance || 0) - amount));
        } else if (operationType === 'REDEMPTION' || (operationType === 'YIELD' && body.reinvest === false)) {
          await dbAdapter.updateBalance(Number(db.accountBalance || 0) + amount);
        }
      }

      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, contribution: contrib }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  if (pathname.startsWith('/api/investments/contributions/') && req.method === 'DELETE') {
    try {
      const contribId = decodeURIComponent(pathname.replace('/api/investments/contributions/', ''));
      const removed = await dbAdapter.deleteInvestmentContribution(contribId);
      if (removed && removed.assetId) {
        const invData = await dbAdapter.getInvestmentsData();
        const asset = (invData.assets || []).find(a => a.id === removed.assetId);
        if (asset) {
          const amt = Number(removed.amount || 0);
          const qty = Number(removed.quantity || 0);
          const rev = {};
          if (removed.operationType === 'CONTRIBUTION') {
            if (asset.assetClass === 'VARIABLE' && qty > 0) {
              const newQty = Math.max(0, Number((Number(asset.quantity || 0) - qty).toFixed(6)));
              const newInv = Math.max(0, Number((Number(asset.investedAmount || 0) - amt).toFixed(2)));
              rev.quantity = newQty;
              rev.investedAmount = newInv;
              rev.averagePrice = newQty > 0 ? Number((newInv / newQty).toFixed(4)) : 0;
              rev.currentValue = Number((newQty * Number(asset.currentPrice || rev.averagePrice)).toFixed(2));
            } else {
              rev.investedAmount = Math.max(0, Number((Number(asset.investedAmount || 0) - amt).toFixed(2)));
              rev.currentValue = Math.max(0, Number((Number(asset.currentValue || 0) - amt).toFixed(2)));
            }
          } else if (removed.operationType === 'YIELD') {
            rev.currentValue = Math.max(0, Number((Number(asset.currentValue || 0) - amt).toFixed(2)));
          } else if (removed.operationType === 'REDEMPTION') {
            rev.currentValue = Number((Number(asset.currentValue || 0) + amt).toFixed(2));
          }
          if (Object.keys(rev).length > 0) {
            await dbAdapter.updateInvestmentAsset(asset.id, rev);
          }
        }
      }
      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Movimentação removida' }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // =========================================================================
  // SETTINGS API: /api/settings
  // =========================================================================
  if (pathname === '/api/settings') {
    if (req.method === 'GET') {
      const db = await dbAdapter.getData();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, settings: db.settings }));
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await parseBody(req);
        const updated = await dbAdapter.updateSettings(body);
        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, settings: updated }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  // 7. Chat API: /api/chat/message
  if (pathname === '/api/chat/message' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const text = body.message || '';
      if (!text.trim()) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Mensagem vazia' }));
      }

      const userMsg = {
        id: 'msg-' + Date.now().toString(36) + '-u',
        sender: 'user',
        text: text,
        timestamp: new Date().toISOString()
      };
      await dbAdapter.addChatMessage(userMsg);

      const parseResult = await parseWhatsAppMessage(text);

      const assistantMsg = {
        id: 'msg-' + Date.now().toString(36) + '-a',
        sender: 'assistant',
        text: parseResult.reply,
        timestamp: new Date().toISOString()
      };
      await dbAdapter.addChatMessage(assistantMsg);

      const updatedFinancials = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFinancials);
      broadcastSSE('chat-message', { user: userMsg, assistant: assistantMsg });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        reply: assistantMsg.text,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        financials: updatedFinancials
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // 8. Chat History: /api/chat/messages
  if (pathname === '/api/chat/messages' && req.method === 'GET') {
    const db = await dbAdapter.getData();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, messages: db.chatHistory || [] }));
    return;
  }

  // 9. WhatsApp Status API
  if (pathname === '/api/whatsapp/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, ...whatsappService.getWhatsAppStatus() }));
    return;
  }

  if (pathname === '/api/whatsapp/connect' && req.method === 'POST') {
    startWhatsAppBot();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Iniciando conexão com WhatsApp' }));
    return;
  }

  if (pathname === '/api/whatsapp/logout' && req.method === 'POST') {
    await whatsappService.logoutWhatsApp();
    broadcastSSE('whatsapp-status-changed', whatsappService.getWhatsAppStatus());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Sessão WhatsApp desconectada' }));
    return;
  }

  // 10. Fallback Webhook API
  if (pathname === '/api/webhook/whatsapp' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      let incomingText = body.message || (body.text && body.text.message) || '';
      let senderPhone = body.phone || 'WhatsApp';

      if (incomingText) {
        const userMsg = {
          id: 'msg-' + Date.now().toString(36) + '-u',
          sender: 'user',
          text: incomingText,
          phone: senderPhone,
          timestamp: new Date().toISOString()
        };
        await dbAdapter.addChatMessage(userMsg);

        const parseResult = await parseWhatsAppMessage(incomingText);

        const assistantMsg = {
          id: 'msg-' + Date.now().toString(36) + '-a',
          sender: 'assistant',
          text: parseResult.reply,
          timestamp: new Date().toISOString()
        };
        await dbAdapter.addChatMessage(assistantMsg);

        const updatedFin = await calculateFinancials();
        broadcastSSE('financial-updated', updatedFin);
        broadcastSSE('chat-message', { user: userMsg, assistant: assistantMsg });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, responseMessage: parseResult.reply }));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      }
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // Static files
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Acesso Negado');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      const fallbackIndex = path.join(PUBLIC_DIR, 'index.html');
      if (fs.existsSync(fallbackIndex)) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        fs.createReadStream(fallbackIndex).pipe(res);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Não encontrado');
      }
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

function startWhatsAppBot() {
  whatsappService.connectToWhatsApp(
    async (text, senderJid, isFromMe) => {
      const parseResult = await parseWhatsAppMessage(text);
      if (parseResult.action === 'IGNORED_PROMO') {
        return null;
      }

      const userMsg = {
        id: 'msg-' + Date.now().toString(36) + '-u',
        sender: 'user',
        text: text,
        phone: senderJid,
        timestamp: new Date().toISOString()
      };
      await dbAdapter.addChatMessage(userMsg);

      const assistantMsg = {
        id: 'msg-' + Date.now().toString(36) + '-a',
        sender: 'assistant',
        text: parseResult.reply,
        timestamp: new Date().toISOString()
      };
      await dbAdapter.addChatMessage(assistantMsg);

      const updatedFin = await calculateFinancials();
      broadcastSSE('financial-updated', updatedFin);
      broadcastSSE('chat-message', { user: userMsg, assistant: assistantMsg });

      return parseResult.reply;
    },
    (statusObj) => {
      broadcastSSE('whatsapp-status-changed', statusObj);
    }
  );
}

server.listen(PORT, () => {
  console.log(`[Meu Assessor Financeiro] Rodando em: http://localhost:${PORT}`);
  console.log(`[Database] Modo: ${dbAdapter.isSupabaseConfigured() ? 'Supabase Nuvem' : 'Local (JSON)'}`);

  if (whatsappService.hasSavedSession()) {
    console.log('[WhatsApp Service] Sessão salva detectada. Conectando automaticamente...');
    startWhatsAppBot();
  }
});
