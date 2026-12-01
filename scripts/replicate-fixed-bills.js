require('dotenv').config();
const db = require('../db');

function addMonthsToYearMonth(ym, monthsToAdd) {
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + monthsToAdd;
  const newY = Math.floor(total / 12);
  const newM = (total % 12) + 1;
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

async function run() {
  const totalMonths = Math.max(2, parseInt(process.argv[2], 10) || 12);
  const data = await db.getData();
  const allTxs = data.transactions || [];
  const allBills = data.bills || [];

  // Identify existing fixed transactions (category includes 'fixa' or id includes 'fixa', non-installment)
  const fixedCandidates = allTxs.filter(t => {
    if (t.isInstallment) return false;
    const cat = (t.category || '').toLowerCase();
    const id = (t.id || '').toLowerCase();
    return cat === 'conta fixa' || cat.includes('fixa') || id.includes('fixa');
  });

  // Group by (description, responsible) and pick the earliest occurrence as template
  const templatesMap = new Map();
  for (const tx of fixedCandidates) {
    const key = `${(tx.description || '').trim().toLowerCase()}||${(tx.responsible || '').trim().toLowerCase()}`;
    const existing = templatesMap.get(key);
    if (!existing || (tx.date || '') < (existing.date || '')) {
      templatesMap.set(key, tx);
    }
  }

  const existingTxKeys = new Set(
    allTxs.map(t => `${(t.description || '').trim().toLowerCase()}||${(t.responsible || '').trim().toLowerCase()}||${(t.date || '').slice(0, 7)}`)
  );
  const existingBillKeys = new Set(
    allBills.map(b => `${(b.description || '').trim().toLowerCase()}||${(b.dueDate || '').slice(0, 7)}`)
  );

  let createdTxs = 0;
  let createdBills = 0;

  console.log(`Encontradas ${templatesMap.size} contas fixas base. Replicando para completar ${totalMonths} meses...`);

  for (const [, baseTx] of templatesMap.entries()) {
    const baseYM = (baseTx.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(baseYM)) continue;

    const novMatch = (baseTx.id || '').match(/^tx-fixa-nov-(.+)$/i);
    const suffix = novMatch ? novMatch[1] : (baseTx.id || 'item').replace(/^tx-fixa-?/i, '');

    let addedForThis = 0;
    for (let m = 1; m < totalMonths; m++) {
      const targetYM = addMonthsToYearMonth(baseYM, m);
      const txKey = `${(baseTx.description || '').trim().toLowerCase()}||${(baseTx.responsible || '').trim().toLowerCase()}||${targetYM}`;
      const occDate = addMonthsToDateStr(baseTx.date, m);
      const occDue = occDate.slice(0, 10);
      const occId = `tx-fixa-${targetYM}-${suffix}`;

      if (!existingTxKeys.has(txKey)) {
        await db.addTransaction({
          id: occId,
          description: baseTx.description,
          type: baseTx.type || 'EXPENSE',
          amount: Number(baseTx.amount || 0),
          category: baseTx.category || 'Conta Fixa',
          paymentMethod: baseTx.paymentMethod || 'PIX',
          cardId: baseTx.cardId || null,
          isInstallment: false,
          installmentId: null,
          date: occDate,
          dueDate: occDue,
          isPaid: false,
          responsible: baseTx.responsible || 'Marcos',
          account: baseTx.account || baseTx.responsible || 'Marcos',
          source: baseTx.source || 'WEB'
        });
        existingTxKeys.add(txKey);
        createdTxs++;
        addedForThis++;
      }

      if ((baseTx.type || 'EXPENSE') === 'EXPENSE') {
        const billKey = `${(baseTx.description || '').trim().toLowerCase()}||${targetYM}`;
        if (!existingBillKeys.has(billKey)) {
          await db.addBill({
            id: `bill-fixa-${targetYM}-${suffix}`,
            description: baseTx.description,
            amount: Number(baseTx.amount || 0),
            dueDate: occDue,
            type: 'PAY',
            isPaid: false,
            responsible: baseTx.responsible || 'Marcos'
          });
          existingBillKeys.add(billKey);
          createdBills++;
        }
      }
    }

    const endYM = addMonthsToYearMonth(baseYM, totalMonths - 1);
    console.log(`  ✓ ${baseTx.description} [${baseTx.category}] (R$ ${Number(baseTx.amount).toFixed(2)}): +${addedForThis} meses (${addMonthsToYearMonth(baseYM, 1)} até ${endYM})`);
  }

  console.log(`\nConcluído! Transações criadas: ${createdTxs} | Contas a pagar (bills) criadas: ${createdBills}`);
  process.exit(0);
}

run().catch(err => {
  console.error('Erro ao replicar contas fixas:', err);
  process.exit(1);
});
