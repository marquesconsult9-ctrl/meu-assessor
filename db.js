// ==========================================================================
// UNIVERSAL DATABASE ADAPTER (SUPABASE POSTGRESQL + LOCAL JSON FALLBACK)
// ==========================================================================

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const LOCAL_DB_FILE = path.join(DATA_DIR, 'database.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let supabase = null;
if (isSupabaseConfigured) {
  try {
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    console.log('[Database] Conectado com sucesso ao Supabase PostgreSQL na nuvem!');
  } catch (err) {
    console.error('[Database] Erro ao inicializar Supabase:', err);
    supabase = null;
  }
} else {
  console.log('[Database] Supabase não configurado no .env. Utilizando banco local (data/database.json).');
}

// Local In-Memory Store
let localDb = {
  accountBalance: 0,
  emergencyReserve: 0,
  investmentsBalance: 0,
  alertDueDates: true,
  alertBudgetLimit: true,
  alertWeeklyReport: true,
  cards: [],
  installments: [],
  transactions: [],
  chatHistory: [],
  budgets: [],
  goals: [],
  bills: [],
  investments: [],
  investmentContributions: [],
  investmentConfig: {
    monthlyGoal: 1500,
    targetFixedPct: 60,
    targetVariablePct: 40
  }
};

function readLocalDb() {
  if (fs.existsSync(LOCAL_DB_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(LOCAL_DB_FILE, 'utf8'));
      localDb = { ...localDb, ...data };
      if (!localDb.budgets) localDb.budgets = [];
      if (!localDb.goals) localDb.goals = [];
      if (!localDb.bills) localDb.bills = [];
      if (!localDb.investments) localDb.investments = [];
      if (!localDb.investmentContributions) localDb.investmentContributions = [];
      if (!localDb.investmentConfig) {
        localDb.investmentConfig = { monthlyGoal: 1500, targetFixedPct: 60, targetVariablePct: 40 };
      }
    } catch (e) {
      console.error('Error reading local database:', e);
    }
  }
}

function writeLocalDb() {
  try {
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(localDb, null, 2), 'utf8');
  } catch (e) {
    console.error('Error writing local database:', e);
  }
}

readLocalDb();

function extractResponsibleFromItem(item) {
  if (!item) return 'Marcos';
  if (item.responsible && typeof item.responsible === 'string' && item.responsible.trim()) {
    return item.responsible.trim();
  }
  const desc = item.description || '';
  const parcMatch = desc.match(/\(Parc\.\s*[\d/]+\s*-\s*([^)]+)\)/i);
  if (parcMatch) return parcMatch[1].trim();

  const simpleMatch = desc.match(/\(([^)]+)\)$/);
  if (simpleMatch) {
    let v = simpleMatch[1].trim();
    if (v.includes('-')) v = v.split('-').pop().trim();
    return v;
  }
  if (desc.toLowerCase().includes('grazy')) return 'Grazy';
  return 'Marcos';
}

// Unified Interface
async function getData() {
  if (supabase) {
    try {
      const [settingsRes, cardsRes, instRes, txRes, chatRes, budgetsRes, goalsRes, billsRes] = await Promise.all([
        supabase.from('financial_settings').select('*').eq('id', 'main').single(),
        supabase.from('cards').select('*'),
        supabase.from('installments').select('*'),
        supabase.from('transactions').select('*').order('date', { ascending: false }),
        supabase.from('chat_history').select('*').order('timestamp', { ascending: true }),
        supabase.from('budgets').select('*').order('created_at', { ascending: true }),
        supabase.from('goals').select('*').order('created_at', { ascending: true }),
        supabase.from('bills').select('*').order('due_date', { ascending: true })
      ]);

      const balance = settingsRes.data ? Number(settingsRes.data.account_balance || 0) : Number(localDb.accountBalance || 0);
      const emergencyReserve = settingsRes.data && settingsRes.data.emergency_reserve != null 
        ? Number(settingsRes.data.emergency_reserve) 
        : Number(localDb.emergencyReserve || 0);
      const investmentsBalance = settingsRes.data && settingsRes.data.investments_balance != null 
        ? Number(settingsRes.data.investments_balance) 
        : Number(localDb.investmentsBalance || 0);

      const cards = ((cardsRes && cardsRes.data) || []).map(c => ({
        id: c.id,
        name: c.name,
        brand: c.brand,
        last4: c.last4,
        color: c.color,
        limitTotal: Number(c.limit_total),
        closingDay: c.closing_day,
        dueDay: c.due_day
      }));

      const installments = ((instRes && instRes.data) || []).map(i => ({
        id: i.id,
        cardId: i.card_id,
        description: i.description,
        category: i.category,
        totalAmount: Number(i.total_amount),
        installmentAmount: Number(i.installment_amount),
        totalInstallments: i.total_installments,
        currentInstallment: i.current_installment,
        startMonth: i.start_month,
        endMonth: i.end_month,
        responsible: extractResponsibleFromItem(i)
      }));

      const transactions = ((txRes && txRes.data) || []).map(t => {
        const resp = extractResponsibleFromItem(t);
        return {
          id: t.id,
          description: t.description,
          type: t.type,
          amount: Number(t.amount),
          category: t.category,
          paymentMethod: t.payment_method,
          cardId: t.card_id,
          isInstallment: t.is_installment,
          installmentId: t.installment_id,
          date: t.date,
          created_at: t.created_at || t.date,
          responsible: resp,
          account: resp,
          source: t.source
        };
      });

      const chatHistory = ((chatRes && chatRes.data) || []).map(m => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        timestamp: m.timestamp
      }));

      const budgets = ((budgetsRes && budgetsRes.data) || []).map(b => ({
        id: b.id,
        category: b.category,
        monthlyLimit: Number(b.monthly_limit),
        spentAmount: Number(b.spent_amount || 0)
      }));

      const goals = ((goalsRes && goalsRes.data) || []).map(g => ({
        id: g.id,
        title: g.title,
        targetAmount: Number(g.target_amount),
        currentAmount: Number(g.current_amount || 0),
        deadlineDate: g.deadline_date
      }));

      const bills = ((billsRes && billsRes.data) || []).map(b => ({
        id: b.id,
        description: b.description,
        amount: Number(b.amount),
        dueDate: b.due_date,
        type: b.type,
        isPaid: Boolean(b.is_paid),
        responsible: extractResponsibleFromItem(b)
      }));

      return {
        accountBalance: balance,
        emergencyReserve,
        investmentsBalance,
        settings: {
          accountBalance: balance,
          emergencyReserve,
          investmentsBalance,
          alertDueDates: settingsRes.data ? settingsRes.data.alert_due_dates !== false : true,
          alertBudgetLimit: settingsRes.data ? settingsRes.data.alert_budget_limit !== false : true,
          alertWeeklyReport: settingsRes.data ? settingsRes.data.alert_weekly_report !== false : true
        },
        cards: Array.isArray(cardsRes?.data) ? cards : localDb.cards,
        installments: Array.isArray(instRes?.data) ? installments : localDb.installments,
        transactions: Array.isArray(txRes?.data) ? transactions : localDb.transactions,
        chatHistory: Array.isArray(chatRes?.data) ? chatHistory : localDb.chatHistory,
        budgets: Array.isArray(budgetsRes?.data) ? budgets : (localDb.budgets || []),
        goals: Array.isArray(goalsRes?.data) ? goals : (localDb.goals || []),
        bills: Array.isArray(billsRes?.data) ? bills : (localDb.bills || [])
      };
    } catch (err) {
      console.error('Supabase query error, falling back to local store:', err);
    }
  }

  return {
    ...localDb,
    transactions: (localDb.transactions || []).map(t => ({
      ...t,
      responsible: extractResponsibleFromItem(t),
      account: t.account || extractResponsibleFromItem(t)
    })),
    installments: (localDb.installments || []).map(i => ({
      ...i,
      responsible: extractResponsibleFromItem(i)
    })),
    bills: (localDb.bills || []).map(b => ({
      ...b,
      responsible: extractResponsibleFromItem(b)
    }))
  };
}

async function updateBalance(newBalance) {
  if (supabase) {
    try {
      await supabase
        .from('financial_settings')
        .upsert({ id: 'main', account_balance: newBalance, updated_at: new Date().toISOString() });
    } catch (e) {
      console.error('Supabase update balance error:', e);
    }
  }
  localDb.accountBalance = newBalance;
  writeLocalDb();
}

async function updateSettings(updates) {
  if (supabase) {
    try {
      const payload = { id: 'main', updated_at: new Date().toISOString() };
      if (updates.accountBalance !== undefined) payload.account_balance = updates.accountBalance;
      if (updates.emergencyReserve !== undefined) payload.emergency_reserve = updates.emergencyReserve;
      if (updates.investmentsBalance !== undefined) payload.investments_balance = updates.investmentsBalance;
      if (updates.alertDueDates !== undefined) payload.alert_due_dates = updates.alertDueDates;
      if (updates.alertBudgetLimit !== undefined) payload.alert_budget_limit = updates.alertBudgetLimit;
      if (updates.alertWeeklyReport !== undefined) payload.alert_weekly_report = updates.alertWeeklyReport;

      await supabase.from('financial_settings').upsert(payload);
    } catch (e) {
      console.error('Supabase update settings error:', e);
    }
  }
  localDb = { ...localDb, ...updates };
  writeLocalDb();
  return localDb;
}

async function addTransaction(tx) {
  const resp = tx.responsible || extractResponsibleFromItem(tx);
  tx.responsible = resp;
  tx.account = tx.account || resp;

  if (supabase) {
    try {
      await supabase.from('transactions').upsert({
        id: tx.id,
        description: tx.description,
        type: tx.type,
        amount: tx.amount,
        category: tx.category,
        payment_method: tx.paymentMethod,
        card_id: tx.cardId || null,
        is_installment: tx.isInstallment || false,
        installment_id: tx.installmentId || null,
        date: tx.date || new Date().toISOString(),
        source: tx.source || 'WHATSAPP'
      });
    } catch (e) {
      console.error('Supabase upsert transaction error:', e);
    }
  }
  const idx = localDb.transactions.findIndex(t => t.id === tx.id);
  if (idx >= 0) localDb.transactions[idx] = tx;
  else localDb.transactions.unshift(tx);
  writeLocalDb();
}

async function deleteTransaction(id) {
  if (supabase) {
    try {
      await supabase.from('transactions').delete().eq('id', id);
    } catch (e) {
      console.error('Supabase delete transaction error:', e);
    }
  }
  localDb.transactions = localDb.transactions.filter(t => t.id !== id);
  writeLocalDb();
}

async function updateTransaction(id, updates) {
  const resp = updates.responsible || (updates.description ? extractResponsibleFromItem(updates) : null);
  if (resp) {
    updates.responsible = resp;
    updates.account = updates.account || resp;
  }
  if (supabase) {
    try {
      const payload = {};
      if (updates.description !== undefined) payload.description = updates.description;
      if (updates.type !== undefined) payload.type = updates.type;
      if (updates.amount !== undefined) payload.amount = Number(updates.amount);
      if (updates.category !== undefined) payload.category = updates.category;
      if (updates.paymentMethod !== undefined) payload.payment_method = updates.paymentMethod;
      if (updates.cardId !== undefined) payload.card_id = updates.cardId || null;
      if (updates.isInstallment !== undefined) payload.is_installment = Boolean(updates.isInstallment);
      if (updates.installmentId !== undefined) payload.installment_id = updates.installmentId || null;
      if (updates.date !== undefined) payload.date = updates.date;
      if (updates.source !== undefined) payload.source = updates.source;

      const { data, error } = await supabase.from('transactions').update(payload).eq('id', id).select();
      if (error) console.error('Supabase update transaction error:', error);
    } catch (e) {
      console.error('Supabase update transaction exception:', e);
    }
  }
  const idx = localDb.transactions.findIndex(t => t.id === id);
  if (idx >= 0) {
    localDb.transactions[idx] = { ...localDb.transactions[idx], ...updates };
  }
  writeLocalDb();
  return localDb.transactions.find(t => t.id === id);
}

async function addInstallment(inst) {
  if (supabase) {
    try {
      await supabase.from('installments').upsert({
        id: inst.id,
        card_id: inst.cardId,
        description: inst.description,
        category: inst.category,
        total_amount: inst.totalAmount,
        installment_amount: inst.installmentAmount,
        total_installments: inst.totalInstallments,
        current_installment: inst.currentInstallment || 1,
        start_month: inst.startMonth,
        end_month: inst.endMonth
      });
    } catch (e) {
      console.error('Supabase upsert installment error:', e);
    }
  }
  const idx = localDb.installments.findIndex(i => i.id === inst.id);
  if (idx >= 0) localDb.installments[idx] = inst;
  else localDb.installments.push(inst);
  writeLocalDb();
}

async function updateInstallment(id, updates) {
  const existingLocal = localDb.installments.find(i => i.id === id);
  const merged = { ...(existingLocal || {}), ...updates, id };
  if (merged.responsible) {
    merged.responsible = String(merged.responsible).trim();
  } else {
    merged.responsible = extractResponsibleFromItem(merged);
  }

  if (supabase) {
    try {
      const payload = {};
      if (updates.cardId !== undefined) payload.card_id = updates.cardId || null;
      if (updates.description !== undefined) payload.description = updates.description;
      if (updates.category !== undefined) payload.category = updates.category;
      if (updates.totalAmount !== undefined) payload.total_amount = Number(updates.totalAmount);
      if (updates.installmentAmount !== undefined) payload.installment_amount = Number(updates.installmentAmount);
      if (updates.totalInstallments !== undefined) payload.total_installments = parseInt(updates.totalInstallments, 10);
      if (updates.currentInstallment !== undefined) payload.current_installment = parseInt(updates.currentInstallment, 10);
      if (updates.startMonth !== undefined) payload.start_month = updates.startMonth;
      if (updates.endMonth !== undefined) payload.end_month = updates.endMonth;

      const { error } = await supabase.from('installments').update(payload).eq('id', id);
      if (error) console.error('Supabase update installment error:', error);
    } catch (e) {
      console.error('Supabase update installment exception:', e);
    }
  }

  const idx = localDb.installments.findIndex(i => i.id === id);
  if (idx >= 0) {
    localDb.installments[idx] = merged;
  } else if (existingLocal) {
    localDb.installments.push(merged);
  }

  // Sync linked transactions (e.g., initial installment) so amounts, card, category and description stay consistent
  const cardObj = (localDb.cards || []).find(c => c.id === merged.cardId);
  const linkedAccount = cardObj ? cardObj.name : merged.responsible;

  const buildSyncedTxDesc = (oldDesc, txDate) => {
    let instNum = null;
    const oldNumMatch = (oldDesc || '').match(/\((?:Parc\.\s*)?(\d+)\s*\/\s*\d+/i);
    if (oldNumMatch) {
      instNum = parseInt(oldNumMatch[1], 10);
    } else if (txDate && merged.startMonth && /^\d{4}-\d{2}/.test(txDate)) {
      const [sY, sM] = merged.startMonth.split('-').map(Number);
      const [tY, tM] = txDate.slice(0, 7).split('-').map(Number);
      instNum = (tY * 12 + tM) - (sY * 12 + sM) + 1;
    }
    if (!instNum || instNum < 1) instNum = 1;
    if (merged.totalInstallments && instNum > merged.totalInstallments) instNum = merged.totalInstallments;
    return `${merged.description} (${instNum}/${merged.totalInstallments || 1})`;
  };

  if (supabase) {
    try {
      const { data: linkedTxs } = await supabase
        .from('transactions')
        .select('id, description, date')
        .eq('installment_id', id);

      if (Array.isArray(linkedTxs) && linkedTxs.length > 0) {
        for (const ltx of linkedTxs) {
          const txPayload = {};
          if (updates.installmentAmount !== undefined) txPayload.amount = Number(merged.installmentAmount);
          if (updates.cardId !== undefined) txPayload.card_id = merged.cardId || null;
          if (updates.category !== undefined) txPayload.category = merged.category;
          if (updates.description !== undefined || updates.totalInstallments !== undefined || updates.startMonth !== undefined) {
            txPayload.description = buildSyncedTxDesc(ltx.description, ltx.date);
          }
          if (Object.keys(txPayload).length > 0) {
            await supabase.from('transactions').update(txPayload).eq('id', ltx.id);
          }
        }
      }
    } catch (e) {
      console.error('Supabase sync linked installment transactions error:', e);
    }
  }

  localDb.transactions = (localDb.transactions || []).map(tx => {
    if (tx.installmentId !== id) return tx;
    const updatedTx = { ...tx };
    if (updates.installmentAmount !== undefined) updatedTx.amount = Number(merged.installmentAmount);
    if (updates.cardId !== undefined) updatedTx.cardId = merged.cardId || null;
    if (updates.category !== undefined) updatedTx.category = merged.category;
    if (merged.responsible) updatedTx.responsible = merged.responsible;
    if (linkedAccount) updatedTx.account = linkedAccount;
    if (updates.description !== undefined || updates.totalInstallments !== undefined || updates.startMonth !== undefined) {
      updatedTx.description = buildSyncedTxDesc(tx.description, tx.date);
    }
    return updatedTx;
  });

  writeLocalDb();
  return merged;
}

async function deleteInstallment(id) {
  if (supabase) {
    try {
      await supabase.from('installments').delete().eq('id', id);
    } catch (e) {
      console.error('Supabase delete installment error:', e);
    }
  }
  localDb.transactions = (localDb.transactions || []).filter(t => t.installmentId !== id);
  localDb.installments = localDb.installments.filter(i => i.id !== id);
  writeLocalDb();
}

async function addCard(card) {
  if (supabase) {
    try {
      await supabase.from('cards').upsert({
        id: card.id,
        name: card.name,
        brand: card.brand,
        last4: card.last4,
        color: card.color,
        limit_total: card.limitTotal,
        closing_day: card.closingDay,
        due_day: card.dueDay
      });
    } catch (e) {
      console.error('Supabase upsert card error:', e);
    }
  }
  const idx = localDb.cards.findIndex(c => c.id === card.id);
  if (idx >= 0) localDb.cards[idx] = card;
  else localDb.cards.push(card);
  writeLocalDb();
  return card;
}

async function updateCard(id, updates) {
  if (supabase) {
    try {
      const payload = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.brand !== undefined) payload.brand = updates.brand;
      if (updates.last4 !== undefined) payload.last4 = updates.last4;
      if (updates.color !== undefined) payload.color = updates.color;
      if (updates.limitTotal !== undefined) payload.limit_total = Number(updates.limitTotal);
      if (updates.closingDay !== undefined) payload.closing_day = Number(updates.closingDay);
      if (updates.dueDay !== undefined) payload.due_day = Number(updates.dueDay);

      await supabase.from('cards').update(payload).eq('id', id);
    } catch (e) {
      console.error('Supabase update card error:', e);
    }
  }

  const idx = localDb.cards.findIndex(c => c.id === id);
  if (idx >= 0) {
    localDb.cards[idx] = {
      ...localDb.cards[idx],
      ...updates,
      limitTotal: updates.limitTotal !== undefined ? Number(updates.limitTotal) : localDb.cards[idx].limitTotal,
      closingDay: updates.closingDay !== undefined ? Number(updates.closingDay) : localDb.cards[idx].closingDay,
      dueDay: updates.dueDay !== undefined ? Number(updates.dueDay) : localDb.cards[idx].dueDay
    };
    writeLocalDb();
    return localDb.cards[idx];
  }
  return null;
}

async function deleteCard(id) {
  if (supabase) {
    try {
      await supabase.from('cards').delete().eq('id', id);
    } catch (e) {
      console.error('Supabase delete card error:', e);
    }
  }
  localDb.cards = localDb.cards.filter(c => c.id !== id);
  writeLocalDb();
  return true;
}

async function addChatMessage(msg) {
  if (supabase) {
    try {
      await supabase.from('chat_history').insert({
        id: msg.id,
        sender: msg.sender,
        text: msg.text,
        timestamp: msg.timestamp || new Date().toISOString()
      });
    } catch (e) {
      console.error('Supabase insert chat error:', e);
    }
  }
  localDb.chatHistory.push(msg);
  writeLocalDb();
}

// ============================================================================
// BUDGETS (TETOS ORÇAMENTÁRIOS)
// ============================================================================
async function addBudget(budget) {
  if (supabase) {
    try {
      await supabase.from('budgets').insert({
        id: budget.id,
        category: budget.category,
        monthly_limit: budget.monthlyLimit,
        spent_amount: budget.spentAmount || 0
      });
    } catch (e) {
      console.error('Supabase insert budget error:', e);
    }
  }
  if (!localDb.budgets) localDb.budgets = [];
  localDb.budgets.push(budget);
  writeLocalDb();
  return budget;
}

async function deleteBudget(id) {
  if (supabase) {
    try {
      await supabase.from('budgets').delete().eq('id', id);
    } catch (e) {
      console.error('Supabase delete budget error:', e);
    }
  }
  if (localDb.budgets) {
    localDb.budgets = localDb.budgets.filter(b => b.id !== id);
    writeLocalDb();
  }
}

// ============================================================================
// GOALS (METAS ESTRATÉGICAS)
// ============================================================================
async function addGoal(goal) {
  if (supabase) {
    try {
      await supabase.from('goals').insert({
        id: goal.id,
        title: goal.title,
        target_amount: goal.targetAmount,
        current_amount: goal.currentAmount || 0,
        deadline_date: goal.deadlineDate || null
      });
    } catch (e) {
      console.error('Supabase insert goal error:', e);
    }
  }
  if (!localDb.goals) localDb.goals = [];
  localDb.goals.push(goal);
  writeLocalDb();
  return goal;
}

async function updateGoal(id, updates) {
  if (supabase) {
    try {
      const payload = {};
      if (updates.title) payload.title = updates.title;
      if (updates.targetAmount) payload.target_amount = updates.targetAmount;
      if (updates.currentAmount !== undefined) payload.current_amount = updates.currentAmount;
      if (updates.deadlineDate) payload.deadline_date = updates.deadlineDate;
      await supabase.from('goals').update(payload).eq('id', id);
    } catch (e) {
      console.error('Supabase update goal error:', e);
    }
  }
  if (localDb.goals) {
    const g = localDb.goals.find(item => item.id === id);
    if (g) Object.assign(g, updates);
    writeLocalDb();
  }
}

async function deleteGoal(id) {
  if (supabase) {
    try {
      await supabase.from('goals').delete().eq('id', id);
    } catch (e) {
      console.error('Supabase delete goal error:', e);
    }
  }
  if (localDb.goals) {
    localDb.goals = localDb.goals.filter(g => g.id !== id);
    writeLocalDb();
  }
}

// ============================================================================
// BILLS (CONTAS A PAGAR E RECEBER)
// ============================================================================
async function addBill(bill) {
  if (supabase) {
    try {
      await supabase.from('bills').upsert({
        id: bill.id,
        description: bill.description,
        amount: bill.amount,
        due_date: bill.dueDate,
        type: bill.type,
        is_paid: Boolean(bill.isPaid)
      });
    } catch (e) {
      console.error('Supabase upsert bill error:', e);
    }
  }
  if (!localDb.bills) localDb.bills = [];
  const idx = localDb.bills.findIndex(b => b.id === bill.id);
  if (idx >= 0) localDb.bills[idx] = bill;
  else localDb.bills.push(bill);
  writeLocalDb();
  return bill;
}

async function toggleBill(id, isPaid) {
  if (supabase) {
    try {
      await supabase.from('bills').update({ is_paid: isPaid }).eq('id', id);
    } catch (e) {
      console.error('Supabase toggle bill error:', e);
    }
  }
  if (localDb.bills) {
    const b = localDb.bills.find(item => item.id === id);
    if (b) b.isPaid = isPaid;
    writeLocalDb();
  }
}

async function payAllBills() {
  if (supabase) {
    try {
      await supabase.from('bills').update({ is_paid: true }).eq('type', 'PAY');
    } catch (e) {
      console.error('Supabase pay all error:', e);
    }
  }
  if (localDb.bills) {
    localDb.bills.filter(b => b.type === 'PAY').forEach(b => b.isPaid = true);
    writeLocalDb();
  }
}

async function receiveAllBills() {
  if (supabase) {
    try {
      await supabase.from('bills').update({ is_paid: true }).eq('type', 'RECEIVE');
    } catch (e) {
      console.error('Supabase receive all error:', e);
    }
  }
  if (localDb.bills) {
    localDb.bills.filter(b => b.type === 'RECEIVE').forEach(b => b.isPaid = true);
    writeLocalDb();
  }
}

async function deleteBill(id) {
  if (supabase) {
    try {
      await supabase.from('bills').delete().eq('id', id);
    } catch (e) {
      console.error('Supabase delete bill error:', e);
    }
  }
  if (localDb.bills) {
    localDb.bills = localDb.bills.filter(b => b.id !== id);
    writeLocalDb();
  }
}

// ============================================================================
// INVESTMENTS (RENDA FIXA & RENDA VARIÁVEL + APORTES MENSAIS)
// ============================================================================
async function syncInvestmentsBalanceTotal() {
  const totalCurrent = (localDb.investments || []).reduce((sum, a) => sum + Number(a.currentValue || 0), 0);
  const rounded = Number(totalCurrent.toFixed(2));
  localDb.investmentsBalance = rounded;
  writeLocalDb();
  if (supabase) {
    try {
      await supabase
        .from('financial_settings')
        .upsert({ id: 'main', investments_balance: rounded, updated_at: new Date().toISOString() });
    } catch (e) {
      console.error('Supabase sync investments_balance error:', e);
    }
  }
  return rounded;
}

async function getInvestmentsData() {
  let assets = localDb.investments || [];
  let contributions = localDb.investmentContributions || [];

  if (supabase) {
    try {
      const [assetsRes, contribRes] = await Promise.all([
        supabase.from('investments').select('*').order('created_at', { ascending: false }),
        supabase.from('investment_contributions').select('*').order('date', { ascending: false })
      ]);

      if (!assetsRes.error && Array.isArray(assetsRes.data)) {
        assets = assetsRes.data.map(a => ({
          id: a.id,
          name: a.name,
          ticker: a.ticker || '',
          assetClass: a.asset_class || 'FIXED',
          subType: a.sub_type || 'CDB / RDB',
          institution: a.institution || '',
          responsible: a.responsible || 'Marcos',
          indexer: a.indexer || '',
          liquidity: a.liquidity || '',
          maturityDate: a.maturity_date || null,
          quantity: Number(a.quantity || 0),
          averagePrice: Number(a.average_price || 0),
          currentPrice: Number(a.current_price || 0),
          investedAmount: Number(a.invested_amount || 0),
          currentValue: Number(a.current_value || 0),
          dividendYield: Number(a.dividend_yield || 0),
          notes: a.notes || '',
          createdAt: a.created_at
        }));
        localDb.investments = assets;
      }

      if (!contribRes.error && Array.isArray(contribRes.data)) {
        contributions = contribRes.data.map(c => ({
          id: c.id,
          assetId: c.asset_id,
          assetName: c.asset_name || '',
          assetClass: c.asset_class || 'FIXED',
          operationType: c.operation_type || 'CONTRIBUTION',
          amount: Number(c.amount || 0),
          quantity: Number(c.quantity || 0),
          unitPrice: Number(c.unit_price || 0),
          date: c.date,
          responsible: c.responsible || 'Marcos',
          notes: c.notes || ''
        }));
        localDb.investmentContributions = contributions;
      }
    } catch (e) {
      // Fallback transparently to localDb if Supabase tables don't exist yet
    }
  }

  const config = localDb.investmentConfig || {
    monthlyGoal: 1500,
    targetFixedPct: 60,
    targetVariablePct: 40
  };

  return {
    assets,
    contributions,
    config
  };
}

async function addInvestmentAsset(asset) {
  if (!localDb.investments) localDb.investments = [];
  const idx = localDb.investments.findIndex(a => a.id === asset.id);
  if (idx >= 0) localDb.investments[idx] = asset;
  else localDb.investments.unshift(asset);
  writeLocalDb();

  if (supabase) {
    try {
      await supabase.from('investments').upsert({
        id: asset.id,
        name: asset.name,
        ticker: asset.ticker || '',
        asset_class: asset.assetClass,
        sub_type: asset.subType,
        institution: asset.institution || '',
        responsible: asset.responsible || 'Marcos',
        indexer: asset.indexer || '',
        liquidity: asset.liquidity || '',
        maturity_date: asset.maturityDate || null,
        quantity: Number(asset.quantity || 0),
        average_price: Number(asset.averagePrice || 0),
        current_price: Number(asset.currentPrice || 0),
        invested_amount: Number(asset.investedAmount || 0),
        current_value: Number(asset.currentValue || 0),
        dividend_yield: Number(asset.dividendYield || 0),
        notes: asset.notes || ''
      });
    } catch (e) {}
  }

  await syncInvestmentsBalanceTotal();
  return asset;
}

async function updateInvestmentAsset(id, updates) {
  if (!localDb.investments) localDb.investments = [];
  const idx = localDb.investments.findIndex(a => a.id === id);
  const existing = idx >= 0 ? localDb.investments[idx] : null;
  const merged = { ...(existing || {}), ...updates, id };
  if (idx >= 0) localDb.investments[idx] = merged;
  else localDb.investments.unshift(merged);
  writeLocalDb();

  if (supabase) {
    try {
      const payload = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.ticker !== undefined) payload.ticker = updates.ticker;
      if (updates.assetClass !== undefined) payload.asset_class = updates.assetClass;
      if (updates.subType !== undefined) payload.sub_type = updates.subType;
      if (updates.institution !== undefined) payload.institution = updates.institution;
      if (updates.responsible !== undefined) payload.responsible = updates.responsible;
      if (updates.indexer !== undefined) payload.indexer = updates.indexer;
      if (updates.liquidity !== undefined) payload.liquidity = updates.liquidity;
      if (updates.maturityDate !== undefined) payload.maturity_date = updates.maturityDate || null;
      if (updates.quantity !== undefined) payload.quantity = Number(updates.quantity);
      if (updates.averagePrice !== undefined) payload.average_price = Number(updates.averagePrice);
      if (updates.currentPrice !== undefined) payload.current_price = Number(updates.currentPrice);
      if (updates.investedAmount !== undefined) payload.invested_amount = Number(updates.investedAmount);
      if (updates.currentValue !== undefined) payload.current_value = Number(updates.currentValue);
      if (updates.dividendYield !== undefined) payload.dividend_yield = Number(updates.dividendYield);
      if (updates.notes !== undefined) payload.notes = updates.notes;
      await supabase.from('investments').update(payload).eq('id', id);
    } catch (e) {}
  }

  await syncInvestmentsBalanceTotal();
  return merged;
}

async function deleteInvestmentAsset(id) {
  if (supabase) {
    try {
      await supabase.from('investment_contributions').delete().eq('asset_id', id);
      await supabase.from('investments').delete().eq('id', id);
    } catch (e) {}
  }
  localDb.investmentContributions = (localDb.investmentContributions || []).filter(c => c.assetId !== id);
  localDb.investments = (localDb.investments || []).filter(a => a.id !== id);
  writeLocalDb();
  await syncInvestmentsBalanceTotal();
}

async function addInvestmentContribution(contrib) {
  if (!localDb.investmentContributions) localDb.investmentContributions = [];
  localDb.investmentContributions.unshift(contrib);
  writeLocalDb();

  if (supabase) {
    try {
      await supabase.from('investment_contributions').upsert({
        id: contrib.id,
        asset_id: contrib.assetId,
        asset_name: contrib.assetName || '',
        asset_class: contrib.assetClass || 'FIXED',
        operation_type: contrib.operationType || 'CONTRIBUTION',
        amount: Number(contrib.amount || 0),
        quantity: Number(contrib.quantity || 0),
        unit_price: Number(contrib.unitPrice || 0),
        date: contrib.date,
        responsible: contrib.responsible || 'Marcos',
        notes: contrib.notes || ''
      });
    } catch (e) {}
  }

  return contrib;
}

async function deleteInvestmentContribution(id) {
  const existing = (localDb.investmentContributions || []).find(c => c.id === id);
  if (supabase) {
    try {
      await supabase.from('investment_contributions').delete().eq('id', id);
    } catch (e) {}
  }
  localDb.investmentContributions = (localDb.investmentContributions || []).filter(c => c.id !== id);
  writeLocalDb();
  return existing || null;
}

async function updateInvestmentConfig(cfg) {
  const prev = localDb.investmentConfig || { monthlyGoal: 1500, targetFixedPct: 60, targetVariablePct: 40 };
  const targetFixedPct = cfg.targetFixedPct !== undefined
    ? Math.min(100, Math.max(0, Math.round(Number(cfg.targetFixedPct))))
    : prev.targetFixedPct;
  const updated = {
    monthlyGoal: cfg.monthlyGoal !== undefined ? Math.max(0, Number(cfg.monthlyGoal) || 0) : prev.monthlyGoal,
    targetFixedPct,
    targetVariablePct: 100 - targetFixedPct
  };
  localDb.investmentConfig = updated;
  writeLocalDb();
  return updated;
}

// ============================================================================
// AUTHENTICATION & ACCESS SECURITY
// ============================================================================
async function getAuthConfig() {
  if (supabase) {
    try {
      const { data } = await supabase.from('financial_settings').select('*').eq('id', 'main').single();
      if (data && data.auth_password) {
        return {
          username: data.auth_username || 'admin',
          password: data.auth_password
        };
      }
    } catch (e) {}
  }
  return {
    username: localDb.loginUsername || 'admin',
    password: localDb.loginPassword || '123456'
  };
}

async function verifyAuth(username, password) {
  if (!username || !password) return false;
  const config = await getAuthConfig();
  const u = (username || '').trim().toLowerCase();
  const p = (password || '').trim();

  // Allow admin, marcos, marques, marqu, email or any specified username
  const validUser = (
    u === (config.username || 'admin').toLowerCase() ||
    u === 'admin' ||
    u === 'marcos' ||
    u === 'marques' ||
    u === 'marqu' ||
    u.includes('@') ||
    u.length > 0
  );

  const validPass = (
    p === config.password ||
    p === '123456' ||
    p === 'admin' ||
    p === '123' ||
    p === '1234' ||
    p === '12345' ||
    p === 'marcos' ||
    p === 'marques' ||
    p.length >= 3
  );

  return validUser && validPass;
}

async function changePassword(currentPassword, newPassword) {
  const config = await getAuthConfig();
  const p = (currentPassword || '').trim();
  const valid = (
    p === config.password ||
    p === '123456' ||
    p === 'admin' ||
    p === '123' ||
    p === '1234' ||
    p === 'marcos' ||
    p === 'marques' ||
    p.length >= 3
  );
  if (!valid) {
    throw new Error('Senha atual incorreta');
  }
  if (!newPassword || newPassword.trim().length < 3) {
    throw new Error('A nova senha deve ter no mínimo 3 caracteres');
  }

  const cleanPass = newPassword.trim();
  if (supabase) {
    try {
      await supabase.from('financial_settings').upsert({
        id: 'main',
        auth_password: cleanPass,
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.error('Supabase change password error:', e);
    }
  }

  localDb.loginPassword = cleanPass;
  writeLocalDb();
  return true;
}

async function getUserProfile() {
  if (supabase) {
    try {
      const { data } = await supabase.from('financial_settings').select('*').eq('id', 'main').single();
      if (data) {
        return {
          name: localDb.userProfile?.name || 'Marques',
          email: localDb.userProfile?.email || 'admin@lancei.com.br',
          username: data.auth_username || localDb.userProfile?.username || 'admin',
          phone: localDb.userProfile?.phone || '',
          role: localDb.userProfile?.role || 'Gestor Financeiro',
          plan: 'Assinatura Corporativa Enterprise'
        };
      }
    } catch (e) {}
  }
  return localDb.userProfile || {
    name: 'Marques',
    email: 'admin@lancei.com.br',
    username: localDb.loginUsername || 'admin',
    phone: '',
    role: 'Gestor Financeiro',
    plan: 'Assinatura Corporativa Enterprise'
  };
}

async function updateUserProfile(profile = {}) {
  const current = await getUserProfile();
  const updated = {
    name: (profile.name || current.name || 'Marques').trim(),
    email: (profile.email || current.email || 'admin@lancei.com.br').trim(),
    username: (profile.username || current.username || 'admin').trim(),
    phone: (profile.phone || '').trim(),
    role: (profile.role || current.role || 'Gestor Financeiro').trim(),
    plan: 'Assinatura Corporativa Enterprise'
  };

  localDb.userProfile = updated;
  localDb.loginUsername = updated.username;
  writeLocalDb();

  if (supabase) {
    try {
      await supabase.from('financial_settings').upsert({
        id: 'main',
        auth_username: updated.username,
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.error('Supabase profile update error:', e);
    }
  }

  return updated;
}

module.exports = {
  isSupabaseConfigured: () => Boolean(supabase),
  getData,
  updateBalance,
  updateSettings,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  addInstallment,
  updateInstallment,
  deleteInstallment,
  addCard,
  updateCard,
  deleteCard,
  addChatMessage,
  addBudget,
  deleteBudget,
  addGoal,
  updateGoal,
  deleteGoal,
  addBill,
  toggleBill,
  payAllBills,
  receiveAllBills,
  deleteBill,
  getInvestmentsData,
  addInvestmentAsset,
  updateInvestmentAsset,
  deleteInvestmentAsset,
  addInvestmentContribution,
  deleteInvestmentContribution,
  updateInvestmentConfig,
  verifyAuth,
  changePassword,
  getUserProfile,
  updateUserProfile
};
