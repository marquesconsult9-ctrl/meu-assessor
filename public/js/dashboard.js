// ==========================================================================
// LANÇEI • DASHBOARD, CALCULATOR, CHARTS & WHATSAPP ENGINE
// ==========================================================================

let currentFinancialData = null;
let currentProjectionData = null;
let currentTransactions = [];
let currentChatMessages = [];
let currentWhatsAppStatus = { status: 'DISCONNECTED' };
let currentInvestmentsData = {
  assets: [],
  contributions: [],
  config: { monthlyGoal: 1500, targetFixedPct: 60, targetVariablePct: 40 }
};

let isPrivacyMode = false;
let currentFilter = 'todos'; // 'todos', 'entradas', 'saidas', 'pagos', 'agendados', 'atrasados', 'faturas', 'contas_fixas', 'mes'
let currentCardFilter = 'all'; // 'all', 'no_card', or cardId
let currentCategoryFilter = 'all'; // 'all' or category name
const _nowComp = new Date();
const DEFAULT_COMPETENCY = `${_nowComp.getFullYear()}-${String(_nowComp.getMonth() + 1).padStart(2, '0')}`;
let currentCompetency = DEFAULT_COMPETENCY;
let currentPeriodPreset = 'all'; // 'all', 'current_month', 'last7', 'last30', 'last90', 'year', 'custom'
let currentStartDate = '';
let currentEndDate = '';
let currentResponsibleFilters = []; // Array of lowercase responsible names. Empty array [] = Todos
let currentFlowPeriod = 'anual'; // 'anual', 'mes', 'periodo'
let currentDistributionType = 'saidas'; // 'saidas', 'entradas'
let calcExpression = '10+4';

const COMP_MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const COMP_MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function isFullYearCompetency(ym) {
  return /^\d{4}-ALL$/i.test(String(ym || '').trim());
}

function getCompetencyDatePrefix(ym) {
  if (isFullYearCompetency(ym)) return `${String(ym).slice(0, 4)}-`;
  return String(ym || DEFAULT_COMPETENCY);
}

function getConcreteMonthForCompetency(ym) {
  if (isFullYearCompetency(ym)) {
    const yStr = String(ym).slice(0, 4);
    if (yStr === DEFAULT_COMPETENCY.slice(0, 4)) return DEFAULT_COMPETENCY;
    return `${yStr}-01`;
  }
  return /^\d{4}-\d{2}$/.test(String(ym || '')) ? String(ym) : DEFAULT_COMPETENCY;
}

function getCompetencyParts(ym) {
  const raw = String(ym || DEFAULT_COMPETENCY).trim();
  if (isFullYearCompetency(raw)) {
    const yearStr = raw.slice(0, 4);
    const year = parseInt(yearStr, 10) || 2026;
    return {
      year,
      month: 1,
      yearStr,
      monthStr: 'ALL',
      isFullYear: true,
      monthName: 'Ano Todo',
      monthShort: yearStr
    };
  }
  const [yStr, mStr] = raw.split('-');
  const year = parseInt(yStr, 10) || 2026;
  const month = parseInt(mStr, 10) || 11;
  return {
    year,
    month,
    yearStr: String(year),
    monthStr: String(month).padStart(2, '0'),
    isFullYear: false,
    monthName: COMP_MONTH_NAMES[month - 1] || '',
    monthShort: COMP_MONTH_SHORT[month - 1] || ''
  };
}

function getCompetencyLabel(ym) {
  const p = getCompetencyParts(ym);
  if (p.isFullYear) return `Ano Todo (${p.yearStr})`;
  return `${p.monthName}/${p.yearStr}`;
}

function addMonthsYM(ym, delta) {
  const p = getCompetencyParts(getConcreteMonthForCompetency(ym));
  const total = p.year * 12 + (p.month - 1) + delta;
  const newY = Math.floor(total / 12);
  const newM = ((total % 12) + 12) % 12 + 1;
  return `${newY}-${String(newM).padStart(2, '0')}`;
}

function syncCompetencyUI() {
  const p = getCompetencyParts(currentCompetency);
  const monthSel = document.getElementById('comp-select-month');
  const yearSel = document.getElementById('comp-select-year');
  const todayBtn = document.getElementById('btn-comp-today');
  const prevBtn = document.getElementById('btn-comp-prev');
  const nextBtn = document.getElementById('btn-comp-next');

  if (yearSel) {
    // Ensure year option exists
    if (!Array.from(yearSel.options).some(o => o.value === p.yearStr)) {
      const opt = document.createElement('option');
      opt.value = p.yearStr;
      opt.textContent = p.yearStr;
      yearSel.appendChild(opt);
      const sorted = Array.from(yearSel.options).sort((a, b) => Number(a.value) - Number(b.value));
      yearSel.innerHTML = '';
      sorted.forEach(o => yearSel.appendChild(o));
    }
    yearSel.value = p.yearStr;
  }
  if (monthSel) monthSel.value = p.isFullYear ? 'ALL' : p.monthStr;
  if (prevBtn) prevBtn.title = p.isFullYear ? 'Ano anterior' : 'Mês anterior';
  if (nextBtn) nextBtn.title = p.isFullYear ? 'Próximo ano' : 'Próximo mês';
  if (todayBtn) {
    todayBtn.style.display = currentCompetency !== DEFAULT_COMPETENCY ? 'inline-block' : 'none';
  }
}

window.setCompetency = async function (ym) {
  if (!ym || !/^\d{4}-(\d{2}|ALL)$/i.test(ym)) return;
  const normalized = isFullYearCompetency(ym) ? `${ym.slice(0, 4)}-ALL` : ym;
  if (normalized === currentCompetency) return;
  currentCompetency = normalized;
  syncCompetencyUI();
  await refreshAllData();
  window.showToast();
};

window.stepCompetency = function (delta) {
  if (isFullYearCompetency(currentCompetency)) {
    const year = parseInt(currentCompetency.slice(0, 4), 10) || 2026;
    window.setCompetency(`${year + delta}-ALL`);
    return;
  }
  const nextYM = addMonthsYM(currentCompetency, delta);
  window.setCompetency(nextYM);
};

window.onCompetencySelectChange = function () {
  const m = document.getElementById('comp-select-month')?.value || '11';
  const y = document.getElementById('comp-select-year')?.value || '2026';
  window.setCompetency(`${y}-${m}`);
};

window.resetCompetencyToDefault = function () {
  window.setCompetency(DEFAULT_COMPETENCY);
};

// ==========================================================================
// FLOATING CHART TOOLTIP CONTROLLER
// ==========================================================================
window.showChartTooltip = function (e, title, rows = []) {
  const tip = document.getElementById('chart-floating-tooltip');
  if (!tip) return;
  let html = `<div class="tooltip-header"><span>${title}</span></div>`;
  rows.forEach(r => {
    html += `
      <div class="tooltip-row ${r.cls || 'neutral'}">
        <span><span class="tooltip-dot" style="background: ${r.color || '#94a3b8'};"></span>${r.label}</span>
        <strong style="margin-left: 10px;">${r.val}</strong>
      </div>
    `;
  });
  tip.innerHTML = html;
  tip.classList.add('active');
  window.positionChartTooltip(e);
};

window.positionChartTooltip = function (e) {
  const tip = document.getElementById('chart-floating-tooltip');
  if (!tip || !e) return;
  const x = e.clientX;
  const y = e.clientY;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
};

window.hideChartTooltip = function () {
  const tip = document.getElementById('chart-floating-tooltip');
  if (tip) tip.classList.remove('active');
};

window.showFlowTooltip = function (e, periodLabel, incomeVal, expenseVal) {
  const diff = incomeVal - expenseVal;
  const isPos = diff >= 0;
  window.showChartTooltip(e, `Fluxo: ${periodLabel}`, [
    { label: 'Entradas', val: formatCurrency(incomeVal), color: '#38bdf8', cls: 'positive' },
    { label: 'Saídas', val: formatCurrency(expenseVal), color: '#f87171', cls: 'negative' },
    { label: 'Saldo', val: `${isPos ? '+' : ''} ${formatCurrency(diff)}`, color: isPos ? '#34d399' : '#f87171', cls: isPos ? 'positive' : 'negative' }
  ]);
};

window.showDonutTooltip = function (e, name, amount, pct) {
  window.showChartTooltip(e, name, [
    { label: 'Valor', val: formatCurrency(amount), color: '#38bdf8', cls: 'positive' },
    { label: 'Participação', val: `${pct.toFixed(1)}% do total`, color: '#94a3b8', cls: 'neutral' }
  ]);
};

window.showProjectionTooltip = function (e, monthLabel, total, itemsCount) {
  const isZero = total <= 0;
  window.showChartTooltip(e, `Fatura Prevista: ${monthLabel}`, [
    { label: 'Valor da Fatura', val: formatCurrency(total), color: '#38bdf8', cls: 'positive' },
    { label: 'Parcelas Ativas', val: `${itemsCount} item(s)`, color: '#94a3b8', cls: 'neutral' },
    { label: 'Situação', val: isZero ? 'Totalmente quitada' : 'Aguardando fechamento', color: isZero ? '#34d399' : '#fbbf24', cls: isZero ? 'positive' : 'neutral' }
  ]);
};

window.showSummaryCardTooltip = function (e, type) {
  if (!currentFinancialData) return;
  if (type === 'income') {
    const inc = currentFinancialData.currentMonthIncome || 0;
    const prefix = getCompetencyDatePrefix(currentCompetency);
    const txCount = (currentTransactions || []).filter(t => t.type === 'INCOME' && (t.date || '').startsWith(prefix)).length;
    const periodWord = isFullYearCompetency(currentCompetency) ? 'no Ano' : 'no Mês';
    window.showChartTooltip(e, `Entradas ${periodWord} (${getCompetencyLabel(currentCompetency)})`, [
      { label: 'Receitas Registradas', val: formatCurrency(inc), color: '#38bdf8', cls: 'positive' },
      { label: 'Lançamentos', val: `${txCount} registros`, color: '#94a3b8', cls: 'neutral' },
      { label: 'Dica', val: 'Envie "Recebi 5000" no WhatsApp', color: '#10b981', cls: 'neutral' }
    ]);
  } else if (type === 'expense') {
    const fixas = currentFinancialData.currentMonthExpenses || 0;
    const faturas = currentFinancialData.totalInvoicesCurrent || 0;
    const total = fixas + faturas;
    window.showChartTooltip(e, `Despesas Consolidadas (${getCompetencyLabel(currentCompetency)})`, [
      { label: 'Contas Fixas & Boletos', val: formatCurrency(fixas), color: '#f87171', cls: 'negative' },
      { label: 'Faturas de Cartões', val: formatCurrency(faturas), color: '#f87171', cls: 'negative' },
      { label: 'Total Consolidado', val: formatCurrency(total), color: '#fbbf24', cls: 'negative' }
    ]);
  } else if (type === 'balance') {
    const bal = currentFinancialData.accountBalance || 0;
    const res = currentFinancialData.emergencyReserve || 0;
    const inv = currentFinancialData.investmentsBalance || 0;
    window.showChartTooltip(e, 'Resumo Patrimonial & Liquidez', [
      { label: 'Saldo em Conta', val: formatCurrency(bal), color: '#38bdf8', cls: 'neutral' },
      { label: 'Reserva de Emergência', val: formatCurrency(res), color: '#34d399', cls: 'positive' },
      { label: 'Investimentos em Carteira', val: formatCurrency(inv), color: '#a78bfa', cls: 'positive' }
    ]);
  }
};

function isResponsibleSelected(resp) {
  if (!currentResponsibleFilters || currentResponsibleFilters.length === 0) return true;
  if (!resp) return false;
  return currentResponsibleFilters.includes(resp.trim().toLowerCase());
}

function getResponsibleInitials(resp) {
  if (!resp) return '?';
  const clean = resp.trim();
  if (clean.includes('/')) {
    const parts = clean.split('/');
    return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

let billsToPay = [];
let billsToReceive = [];

// Helper: Responsible extraction & badge styling
function getResponsibleClass(resp) {
  if (!resp) return 'badge-resp-default';
  const clean = resp.toLowerCase().trim();
  if (clean === 'marcos') return 'badge-resp-marcos';
  if (clean === 'grazy') return 'badge-resp-grazy';
  if (clean.includes('grazy') && clean.includes('marcos')) return 'badge-resp-grazy-marcos';
  if (clean.includes('mãe') || clean.includes('mae')) return 'badge-resp-mae';
  if (clean === 'wagner') return 'badge-resp-wagner';
  if (clean.includes('bambu')) return 'badge-resp-bambuboys';
  if (clean === 'guilherme') return 'badge-resp-guilherme';
  if (clean === 'nininha') return 'badge-resp-nininha';
  if (clean === 'sogra') return 'badge-resp-sogra';
  if (clean === 'junior') return 'badge-resp-junior';
  if (clean === 'nelson') return 'badge-resp-nelson';
  return 'badge-resp-default';
}

function getTxResponsible(tx) {
  if (!tx) return 'Marcos';
  if (tx.responsible && typeof tx.responsible === 'string' && tx.responsible.trim()) {
    return tx.responsible.trim();
  }
  const desc = tx.description || '';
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

function getTxCardName(tx) {
  if (!tx || !currentFinancialData) return null;
  const cards = currentFinancialData.cards || [];
  const cardId = tx.cardId || tx.card_id;
  if (cardId) {
    const c = cards.find(card => card.id === cardId);
    if (c) return c.name;
  }
  if (tx.installmentId && currentFinancialData.installments) {
    const inst = currentFinancialData.installments.find(i => i.id === tx.installmentId);
    if (inst && inst.cardId) {
      const c = cards.find(card => card.id === inst.cardId);
      if (c) return c.name;
    }
  }
  if (tx.account && tx.account !== 'Conta Principal') {
    const c = cards.find(card => card.name.toLowerCase() === tx.account.toLowerCase());
    if (c) return c.name;
  }
  const desc = (tx.description || '').toLowerCase();
  for (const c of cards) {
    const cleanName = c.name.toLowerCase().replace('cartão ', '').trim();
    if (cleanName.length >= 3 && desc.includes(cleanName)) {
      return c.name;
    }
  }
  return null;
}

// Helper: Currency Formatter with Privacy toggle
function formatCurrency(val) {
  if (isPrivacyMode) return '••••••';
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

// Toast helper (Enterprise clean)
window.showToast = function (msg) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const t = document.createElement('div');
  t.style.cssText = 'background: #0f1118; border: 1px solid rgba(255,255,255,0.12); border-radius: 6px; padding: 8px 14px; color: #f1f5f9; font-size: 11px; font-weight: 500; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 16px rgba(0,0,0,0.6); animation: fadeIn 0.15s ease;';
  t.innerHTML = `<span style="width: 6px; height: 6px; border-radius: 50%; background: #3b82f6; flex-shrink: 0;"></span> <span>${msg}</span>`;
  container.appendChild(t);
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transition = 'opacity 0.3s ease';
    setTimeout(() => t.remove(), 300);
  }, 3500);
};

// Document Init
document.addEventListener('DOMContentLoaded', async () => {
  try {
    initAuthSystem();
  } catch (e) {
    console.error('Error initializing auth system:', e);
  }

  try {
    initTabsNavigation();
    initMobileNavigation();
    initHeaderTools();
    initChartFilterControls();
    initCalculator();
    initCalendar();
    initModals();
    initInvestmentsModule();
    initChatInput();
    initWhatsAppQRControls();
    initRealtimeSSE();
  } catch (e) {
    console.error('Error initializing navigation/tools:', e);
  }

  // Load initial theme from localStorage
  const savedTheme = localStorage.getItem('mi-theme');
  if (savedTheme === 'light') {
    document.body.classList.add('light-theme');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = '◑';
  }

  // Load financial data & user profile from API
  try {
    await refreshAllData();
  } catch (e) {
    console.error('Error refreshing financial data:', e);
  }
  try {
    await loadUserProfile();
  } catch (e) {
    console.error('Error loading user profile:', e);
  }
  try {
    await checkWhatsAppStatus();
  } catch (e) {
    console.error('Error checking whatsapp status:', e);
  }

  try {
    renderBillsLists();
    renderBarsChart();
    renderDonutChart();
    renderMetaTimelineChart();
  } catch (e) {
    console.error('Error rendering initial charts/lists:', e);
  }
});

// ==========================================================================
// TABS NAVIGATION & HEADER
// ==========================================================================
function initTabsNavigation() {
  const navLinks = document.querySelectorAll('.app-sidebar .nav-link[data-tab]');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const tabId = link.getAttribute('data-tab');
      navigateToTab(tabId);
    });
  });
}

function openMobileSidebar() {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar) sidebar.classList.add('mobile-open');
  if (backdrop) backdrop.classList.add('active');
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar) sidebar.classList.remove('mobile-open');
  if (backdrop) backdrop.classList.remove('active');
}

function initMobileNavigation() {
  const btnToggle = document.getElementById('btn-mobile-menu-toggle');
  const btnClose = document.getElementById('btn-close-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const btnMobileAdd = document.getElementById('btn-mobile-open-tx');

  if (btnToggle) {
    btnToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      openMobileSidebar();
    });
  }

  if (btnClose) {
    btnClose.addEventListener('click', () => {
      closeMobileSidebar();
    });
  }

  if (backdrop) {
    backdrop.addEventListener('click', () => {
      closeMobileSidebar();
    });
  }

  if (btnMobileAdd) {
    btnMobileAdd.addEventListener('click', (e) => {
      e.preventDefault();
      openModal('modal-novo-lancamento');
    });
  }

  // Mobile bottom nav buttons
  document.querySelectorAll('.mobile-bottom-nav .mobile-nav-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const tabId = btn.getAttribute('data-tab');
      navigateToTab(tabId);
    });
  });
}

window.navigateToTab = function (tabId) {
  if (tabId === 'tab-whatsapp') {
    tabId = 'tab-settings';
  }

  // Update sidebar active state
  document.querySelectorAll('.app-sidebar .nav-link').forEach(l => {
    l.classList.toggle('active', l.getAttribute('data-tab') === tabId);
  });

  // Update mobile bottom nav active state
  document.querySelectorAll('.mobile-bottom-nav .mobile-nav-btn[data-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
  });

  // Switch content panes
  document.querySelectorAll('.tab-content-pane').forEach(pane => {
    pane.classList.remove('active');
  });

  const activePane = document.getElementById(tabId);
  if (activePane) activePane.classList.add('active');

  // Close mobile sidebar drawer if open
  closeMobileSidebar();

  // Scroll to top of content on mobile
  const scrollContainer = document.querySelector('.app-content-scroll');
  if (scrollContainer) scrollContainer.scrollTop = 0;

  // Update topbar title
  const titles = {
    'tab-dashboard': 'Dashboard',
    'tab-lancamentos': 'Lançamentos',
    'tab-planejamento': 'Planejamento',
    'tab-open-finance': 'Cartões & Faturas',
    'tab-investimentos': 'Investimentos',
    'tab-settings': 'Preferências'
  };
  const titleEl = document.getElementById('topbar-title');
  if (titleEl && titles[tabId]) titleEl.textContent = titles[tabId];
};

function initHeaderTools() {
  // Privacy Toggle
  const btnPrivacy = document.getElementById('btn-toggle-privacy');
  if (btnPrivacy) {
    btnPrivacy.addEventListener('click', () => {
      isPrivacyMode = !isPrivacyMode;
      btnPrivacy.classList.toggle('active', isPrivacyMode);
      renderAllViews();
      renderBillsLists();
      window.showToast();
    });
  }

  // Theme Switcher (Light / Dark)
  const btnTheme = document.getElementById('btn-toggle-theme');
  const themeIcon = document.getElementById('theme-icon');
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      document.body.classList.toggle('light-theme');
      const isLight = document.body.classList.contains('light-theme');
      if (themeIcon) themeIcon.textContent = isLight ? '◑' : '◐';
      localStorage.setItem('mi-theme', isLight ? 'light' : 'dark');
      renderBarsChart();
      renderDonutChart();
      renderMetaTimelineChart();
    });
  }

  // Notification button
  const btnNotifs = document.getElementById('btn-toggle-notifs');
  if (btnNotifs) {
    btnNotifs.addEventListener('click', () => {
      const unpaid = (currentFinancialData?.bills || []).filter(b => b.type === 'PAY' && !b.isPaid).length;
      const invCount = (currentFinancialData?.cards || []).filter(c => (c.currentInvoice || 0) > 0).length;
      if (unpaid > 0 || invCount > 0) {
        window.showToast();
      } else {
        window.showToast();
      }
    });
  }

  // Saldo tabs in hero card
  const balanceTabs = document.querySelectorAll('.balance-tab-btn');
  balanceTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      balanceTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const btype = tab.getAttribute('data-btype');
      updateHeroBalanceView(btype);
    });
  });
}

function initChartFilterControls() {
  // Fluxo Mensal filters: Anual, Mês, Período
  document.querySelectorAll('button[data-proj]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('button[data-proj]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFlowPeriod = btn.getAttribute('data-proj');
      renderBarsChart();
      const p = getCompetencyParts(currentCompetency);
      const labels = { anual: `Anual (${p.yearStr})`, mes: `Mês (Semanas de ${p.monthName})`, periodo: 'Período (Semestral)' };
      window.showToast();
    });
  });

  // Distribuição filters: Entradas, Saídas
  document.querySelectorAll('button[data-cat]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('button[data-cat]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentDistributionType = btn.getAttribute('data-cat');
      renderDonutChart();
      const labels = { entradas: 'Distribuição de Entradas', saidas: 'Distribuição de Despesas' };
      window.showToast();
    });
  });
}

function updateHeroBalanceView(btype) {
  const valEl = document.getElementById('dash-metric-balance');
  const subEl = document.querySelector('.balance-hero-sub');
  if (!valEl) return;
  const balance = currentFinancialData ? currentFinancialData.accountBalance : 0;

  if (btype === 'emergencia') {
    valEl.textContent = formatCurrency(currentFinancialData?.emergencyReserve || 0);
    if (subEl) subEl.textContent = 'Reserva de liquidez imediata (CDI / Tesouro Selic)';
  } else if (btype === 'investimento') {
    valEl.textContent = formatCurrency(currentFinancialData?.investmentsBalance || 0);
    if (subEl) subEl.textContent = 'Total alocado em carteira de investimentos';
  } else {
    valEl.textContent = formatCurrency(balance);
    if (subEl) subEl.textContent = 'Saldo disponível para liquidação imediata';
  }
}

// ==========================================================================
// DATA REFRESH & REALTIME
// ==========================================================================
async function refreshAllData() {
  try {
    syncCompetencyUI();
    const compParam = encodeURIComponent(currentCompetency);
    const [finRes, projRes, txRes, chatRes, invRes] = await Promise.all([
      fetch(`/api/financial/summary?month=${compParam}`).then(r => r.json()),
      fetch(`/api/invoices/projection?month=${compParam}`).then(r => r.json()),
      fetch('/api/transactions').then(r => r.json()),
      fetch('/api/chat/messages').then(r => r.json()),
      fetch('/api/investments').then(r => r.json()).catch(() => ({ success: false }))
    ]);

    if (finRes.success) currentFinancialData = finRes.data;
    if (projRes.success) currentProjectionData = projRes;
    if (txRes.success) currentTransactions = txRes.transactions;
    if (invRes && invRes.success) {
      currentInvestmentsData = {
        assets: invRes.assets || [],
        contributions: invRes.contributions || [],
        config: invRes.config || { monthlyGoal: 1500, targetFixedPct: 60, targetVariablePct: 40 }
      };
    }
    if (chatRes.success) {
      currentChatMessages = chatRes.messages;
      renderChatMessages();
    }

    renderAllViews();
  } catch (err) {
    console.error('Error fetching data:', err);
  }
}

function initRealtimeSSE() {
  if (window.EventSource) {
    const sse = new EventSource('/api/events');
    sse.addEventListener('financial-updated', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.currentCompetency && data.currentCompetency !== currentCompetency) {
          refreshAllData();
        } else {
          currentFinancialData = data;
          renderAllViews();
        }
        window.showToast();
      } catch (err) { console.error(err); }
    });

    sse.addEventListener('chat-message', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.user) appendChatMessage(data.user);
        if (data.assistant) appendChatMessage(data.assistant);
      } catch (err) { console.error(err); }
    });

    sse.addEventListener('whatsapp-status-changed', (e) => {
      try {
        const statusObj = JSON.parse(e.data);
        currentWhatsAppStatus = statusObj;
        renderWhatsAppStatusUI();
      } catch (err) { console.error(err); }
    });
  }
}

// ==========================================================================
// RENDER ALL VIEWS & MULTISELECT RESPONSIBLE CONTROLLER
// ==========================================================================
function populateResponsibleDropdowns() {
  const modalSel = document.getElementById('tx-modal-responsible');

  let resps = (currentFinancialData && currentFinancialData.responsibles) || [];
  if (resps.length === 0 && currentTransactions.length > 0) {
    const s = new Set();
    currentTransactions.forEach(t => s.add(getTxResponsible(t)));
    resps = Array.from(s).filter(Boolean).sort();
  }

  const stats = (currentFinancialData && currentFinancialData.responsibleStats) || {};

  // Build items HTML for multiselect dropdowns
  const buildOptionsListHtml = () => {
    if (resps.length === 0) {
      return '<div class="resp-option-empty">Nenhum responsável encontrado</div>';
    }
    return resps.map(r => {
      const cleanR = r.trim().toLowerCase();
      const isChecked = currentResponsibleFilters.includes(cleanR);
      const count = stats[r]?.txCount || currentTransactions.filter(t => getTxResponsible(t).toLowerCase() === cleanR).length;
      const countLabel = count > 0 ? `${count} lanç.` : '';
      const badgeCls = getResponsibleClass(r);
      const initials = getResponsibleInitials(r);

      return `
        <div class="resp-option-item ${isChecked ? 'selected' : ''}" data-name="${r}" onclick="window.toggleResponsibleItem('${r}')">
          <div class="resp-option-left">
            <input type="checkbox" class="resp-option-checkbox" ${isChecked ? 'checked' : ''} onclick="event.stopPropagation(); window.toggleResponsibleItem('${r}')" />
            <div class="resp-avatar-mini badge-resp ${badgeCls}">${initials}</div>
            <span class="resp-option-name">${r}</span>
          </div>
          <div class="resp-option-right">
            ${countLabel ? `<span class="resp-option-txcount">${countLabel}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
  };

  const listHtml = buildOptionsListHtml();
  const gList = document.getElementById('global-resp-options-list');
  const tList = document.getElementById('tx-resp-options-list');
  if (gList) gList.innerHTML = listHtml;
  if (tList) tList.innerHTML = listHtml;

  if (modalSel && modalSel.options.length <= 1 && resps.length > 0) {
    modalSel.innerHTML = resps.map(r => `<option value="${r}">${r}</option>`).join('');
  }

  updateResponsibleUI();
}

function updateResponsibleUI() {
  const count = currentResponsibleFilters.length;
  const allResps = (currentFinancialData && currentFinancialData.responsibles) || [];

  let labelText = 'Todos os Responsáveis';
  if (count === 1) {
    const found = allResps.find(r => r.toLowerCase() === currentResponsibleFilters[0]);
    labelText = found || currentResponsibleFilters[0];
  } else if (count === 2) {
    const f1 = allResps.find(r => r.toLowerCase() === currentResponsibleFilters[0]) || currentResponsibleFilters[0];
    const f2 = allResps.find(r => r.toLowerCase() === currentResponsibleFilters[1]) || currentResponsibleFilters[1];
    labelText = `${f1}, ${f2}`;
  } else if (count > 2) {
    const f1 = allResps.find(r => r.toLowerCase() === currentResponsibleFilters[0]) || currentResponsibleFilters[0];
    labelText = `${f1} +${count - 1}`;
  }

  const updateWrapper = (prefix) => {
    const trigger = document.getElementById(`${prefix}-resp-trigger`);
    const label = document.getElementById(`${prefix}-resp-label`);
    const badge = document.getElementById(`${prefix}-resp-badge`);
    const clearBtn = document.getElementById(`${prefix}-resp-clear-btn`);

    if (label) label.textContent = labelText;
    if (badge) {
      if (count > 1) {
        badge.style.display = 'inline-block';
        badge.textContent = count;
      } else {
        badge.style.display = 'none';
      }
    }
    if (clearBtn) {
      clearBtn.style.display = count > 0 ? 'inline-flex' : 'none';
    }
    if (trigger) {
      if (count > 0) {
        trigger.classList.add('active-filter');
      } else {
        trigger.classList.remove('active-filter');
      }
    }

    const optionsContainer = document.getElementById(`${prefix}-resp-options-list`);
    if (optionsContainer) {
      const items = optionsContainer.querySelectorAll('.resp-option-item');
      items.forEach(item => {
        const name = (item.dataset.name || '').trim().toLowerCase();
        const chk = item.querySelector('.resp-option-checkbox');
        const isSel = currentResponsibleFilters.includes(name);
        if (chk) chk.checked = isSel;
        if (isSel) {
          item.classList.add('selected');
        } else {
          item.classList.remove('selected');
        }
      });
    }
  };

  updateWrapper('global');
  updateWrapper('tx');
}

function populateCardFilterDropdown() {
  const cardSelect = document.getElementById('tx-filter-card');
  if (!cardSelect || !currentFinancialData) return;
  const cards = currentFinancialData.cards || [];
  const prevVal = cardSelect.value || currentCardFilter || 'all';

  let html = `
    <option value="all">Todos os Cartões (${cards.length})</option>
    <option value="no_card">Sem Cartão (Conta / Pix / Débito)</option>
  `;
  if (cards.length > 0) {
    html += `<optgroup label="Cartões de Crédito Cadastrados">`;
    cards.forEach(c => {
      html += `<option value="${c.id}">${escapeHtml(c.name)} (•••• ${escapeHtml(c.last4)})</option>`;
    });
    html += `</optgroup>`;
  }
  cardSelect.innerHTML = html;
  if (Array.from(cardSelect.options).some(o => o.value === prevVal)) {
    cardSelect.value = prevVal;
  }
}

function isFixedBill(tx) {
  if (!tx) return false;
  const cat = (tx.category || '').toLowerCase().trim();
  if (cat === 'conta fixa' || cat.includes('fixa')) return true;
  if (tx.isProjectedInstallment || tx.isInstallment) return false;
  const id = (tx.id || '').toLowerCase();
  if (id.includes('fixa') || id.includes('bill')) return true;
  if (currentFinancialData?.bills && tx.paymentMethod !== 'CREDIT_CARD' && !tx.cardId) {
    const desc = (tx.description || '').toLowerCase().trim();
    const match = currentFinancialData.bills.some(b => {
      const bDesc = (b.description || '').toLowerCase().trim();
      return bDesc && desc === bDesc;
    });
    if (match) return true;
  }
  return false;
}

function populateCategoryFilterDropdown() {
  const catSelect = document.getElementById('tx-filter-category');
  if (!catSelect) return;
  const prevVal = catSelect.value || currentCategoryFilter || 'all';

  const counts = {};
  (currentTransactions || []).forEach(t => {
    const cat = t.category || 'Geral';
    counts[cat] = (counts[cat] || 0) + 1;
  });

  const standardCats = ['Conta Fixa', 'Mercado', 'Operacional', 'Moradia/Investimento', 'Cartão de Crédito', 'Receitas', 'Logística', 'Infraestrutura', 'Geral'];
  const allCatsSet = new Set([...standardCats, ...Object.keys(counts)]);
  const sortedCats = Array.from(allCatsSet).sort((a, b) => {
    const countA = counts[a] || 0;
    const countB = counts[b] || 0;
    if (countB !== countA) return countB - countA;
    return a.localeCompare(b);
  });

  let html = `<option value="all">Todas as Categorias</option>`;
  sortedCats.forEach(cat => {
    const count = counts[cat] || 0;
    html += `<option value="${escapeHtml(cat)}">${escapeHtml(cat)} (${count})</option>`;
  });

  catSelect.innerHTML = html;
  if (Array.from(catSelect.options).some(o => o.value === prevVal)) {
    catSelect.value = prevVal;
  }
}

function applyPeriodPreset(preset) {
  currentPeriodPreset = preset;
  const customBox = document.getElementById('tx-filter-custom-dates');
  const startIn = document.getElementById('tx-filter-date-start');
  const endIn = document.getElementById('tx-filter-date-end');

  if (preset === 'custom') {
    if (customBox) customBox.style.display = 'inline-flex';
    currentStartDate = startIn ? startIn.value : '';
    currentEndDate = endIn ? endIn.value : '';
  } else {
    if (customBox) customBox.style.display = 'none';

    const compParts = getCompetencyParts(currentCompetency);
    const concreteYM = getConcreteMonthForCompetency(currentCompetency);
    const lastDayOfComp = new Date(compParts.year, compParts.month, 0).getDate();
    if (preset === 'all') {
      currentStartDate = '';
      currentEndDate = '';
    } else if (preset === 'current_month') {
      if (compParts.isFullYear) {
        currentStartDate = `${compParts.yearStr}-01-01`;
        currentEndDate = `${compParts.yearStr}-12-31`;
      } else {
        currentStartDate = `${currentCompetency}-01`;
        currentEndDate = `${currentCompetency}-${String(lastDayOfComp).padStart(2, '0')}`;
      }
    } else if (preset === 'last7') {
      const refDate = new Date(`${concreteYM}-16T12:00:00`);
      const past7 = new Date(refDate);
      past7.setDate(refDate.getDate() - 7);
      currentStartDate = past7.toISOString().slice(0, 10);
      currentEndDate = refDate.toISOString().slice(0, 10);
    } else if (preset === 'last30') {
      const refDate = new Date(`${concreteYM}-16T12:00:00`);
      const past30 = new Date(refDate);
      past30.setDate(refDate.getDate() - 30);
      currentStartDate = past30.toISOString().slice(0, 10);
      currentEndDate = refDate.toISOString().slice(0, 10);
    } else if (preset === 'last90') {
      const refDate = new Date(`${concreteYM}-16T12:00:00`);
      const past90 = new Date(refDate);
      past90.setDate(refDate.getDate() - 90);
      currentStartDate = past90.toISOString().slice(0, 10);
      currentEndDate = refDate.toISOString().slice(0, 10);
    } else if (preset === 'year') {
      currentStartDate = `${compParts.yearStr}-01-01`;
      currentEndDate = `${compParts.yearStr}-12-31`;
    }

    if (startIn) startIn.value = currentStartDate;
    if (endIn) endIn.value = currentEndDate;
  }
}

window.toggleRespDropdown = function (target) {
  const gDrop = document.getElementById('global-resp-dropdown');
  const tDrop = document.getElementById('tx-resp-dropdown');
  const gWrap = document.getElementById('global-resp-wrapper');
  const tWrap = document.getElementById('tx-resp-wrapper');

  if (target === 'global') {
    const isShowing = gDrop?.classList.contains('show');
    if (tDrop) tDrop.classList.remove('show');
    if (tWrap) tWrap.classList.remove('open');
    if (isShowing) {
      gDrop?.classList.remove('show');
      gWrap?.classList.remove('open');
    } else {
      gDrop?.classList.add('show');
      gWrap?.classList.add('open');
      setTimeout(() => gDrop?.querySelector('.resp-search-input')?.focus(), 50);
    }
  } else {
    const isShowing = tDrop?.classList.contains('show');
    if (gDrop) gDrop.classList.remove('show');
    if (gWrap) gWrap.classList.remove('open');
    if (isShowing) {
      tDrop?.classList.remove('show');
      tWrap?.classList.remove('open');
    } else {
      tDrop?.classList.add('show');
      tWrap?.classList.add('open');
      setTimeout(() => tDrop?.querySelector('.resp-search-input')?.focus(), 50);
    }
  }
};

// Close multiselect dropdowns when clicking outside
document.addEventListener('click', (e) => {
  const gWrap = document.getElementById('global-resp-wrapper');
  const tWrap = document.getElementById('tx-resp-wrapper');
  if (gWrap && !gWrap.contains(e.target)) {
    document.getElementById('global-resp-dropdown')?.classList.remove('show');
    gWrap.classList.remove('open');
  }
  if (tWrap && !tWrap.contains(e.target)) {
    document.getElementById('tx-resp-dropdown')?.classList.remove('show');
    tWrap.classList.remove('open');
  }
});

window.filterRespList = function (query, target) {
  const container = document.getElementById(`${target}-resp-options-list`);
  if (!container) return;
  const q = (query || '').toLowerCase().trim();
  const items = container.querySelectorAll('.resp-option-item');
  items.forEach(item => {
    const name = (item.dataset.name || '').toLowerCase();
    item.style.display = (!q || name.includes(q)) ? 'flex' : 'none';
  });
};

function triggerAllFiltersUpdate() {
  updateResponsibleUI();
  renderFullTransactionsTable();
  renderRecentTxTable();
  renderBillsLists();
  updateResponsibleFilterBanners();
  updateResponsibleDashboardMetrics();
  renderBarsChart();
  renderDonutChart();
  renderDashboardMetasAndBudgets();
}

window.selectAllResponsibles = function () {
  currentResponsibleFilters = [];
  triggerAllFiltersUpdate();
  window.showToast();
};

window.clearResponsibleFilter = function () {
  window.selectAllResponsibles();
};

window.toggleResponsibleItem = function (resp) {
  if (!resp) return;
  const clean = resp.trim().toLowerCase();
  const idx = currentResponsibleFilters.indexOf(clean);
  if (idx >= 0) {
    currentResponsibleFilters.splice(idx, 1);
  } else {
    currentResponsibleFilters.push(clean);
  }

  triggerAllFiltersUpdate();

  const count = currentResponsibleFilters.length;
  if (count === 0) {
    window.showToast();
  } else if (count === 1) {
    window.showToast();
  } else {
    window.showToast();
  }
};

window.setResponsibleFilter = function (resp, mode = 'toggle') {
  if (!resp || resp === 'todos') {
    currentResponsibleFilters = [];
  } else if (mode === 'only') {
    currentResponsibleFilters = [resp.trim().toLowerCase()];
  } else if (mode === 'toggle') {
    window.toggleResponsibleItem(resp);
    return;
  } else if (Array.isArray(resp)) {
    currentResponsibleFilters = resp.map(r => r.trim().toLowerCase()).filter(Boolean);
  } else if (typeof resp === 'string') {
    currentResponsibleFilters = resp.split(',').map(r => r.trim().toLowerCase()).filter(s => s && s !== 'todos');
  }

  triggerAllFiltersUpdate();
};

window.handleBadgeClick = function (event, resp) {
  if (event) event.stopPropagation();
  const clean = (resp || '').trim().toLowerCase();
  if (event && (event.ctrlKey || event.shiftKey || event.metaKey)) {
    window.toggleResponsibleItem(resp);
  } else {
    if (currentResponsibleFilters.length === 1 && currentResponsibleFilters[0] === clean) {
      window.selectAllResponsibles();
    } else {
      currentResponsibleFilters = [clean];
      triggerAllFiltersUpdate();
      window.showToast();
    }
  }
};

function updateResponsibleFilterBanners() {
  const isFiltered = currentResponsibleFilters && currentResponsibleFilters.length > 0;

  const txBanner = document.getElementById('tx-active-filter-banner');
  const txRespName = document.getElementById('active-filter-resp-name');
  const txStats = document.getElementById('active-filter-stats');

  const dashBanner = document.getElementById('dash-active-filter-banner');
  const dashRespName = document.getElementById('dash-filter-resp-name');
  const dashStats = document.getElementById('dash-filter-stats');

  if (isFiltered) {
    const matchingTxs = currentTransactions.filter(t => isResponsibleSelected(getTxResponsible(t)));
    const totalExp = matchingTxs.filter(t => t.type === 'EXPENSE').reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const count = matchingTxs.length;

    let names = [];
    const allResps = (currentFinancialData && currentFinancialData.responsibles) || [];
    currentResponsibleFilters.forEach(sel => {
      const match = allResps.find(r => r.toLowerCase() === sel.toLowerCase());
      names.push(match || sel);
    });
    const labelStr = names.join(', ');

    if (txBanner) txBanner.style.display = 'flex';
    if (txRespName) txRespName.textContent = labelStr;
    if (txStats) txStats.textContent = `• ${count} lançamentos (R$ ${totalExp.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;

    if (dashBanner) dashBanner.style.display = 'flex';
    if (dashRespName) dashRespName.textContent = labelStr;
    if (dashStats) dashStats.textContent = `• Total de despesas: R$ ${totalExp.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  } else {
    if (txBanner) txBanner.style.display = 'none';
    if (dashBanner) dashBanner.style.display = 'none';
  }
}

function updateResponsibleDashboardMetrics() {
  if (!currentFinancialData) return;

  const expenseEl = document.getElementById('dash-metric-expense');
  const incomeEl = document.getElementById('dash-metric-income');
  const balanceEl = document.getElementById('dash-metric-balance');
  const expenseSub = document.querySelector('.summary-card-metric:nth-child(2) .metric-trend-pill span');
  const incomeSub = document.querySelector('.summary-card-metric:nth-child(1) .metric-trend-pill span');

  const stats = currentFinancialData.responsibleStats || {};
  const compPrefix = getCompetencyDatePrefix(currentCompetency);

  if (!currentResponsibleFilters || currentResponsibleFilters.length === 0) {
    const totalExp = (currentFinancialData.currentMonthExpenses || 0) + (currentFinancialData.totalInvoicesCurrent || 0);
    if (expenseEl) expenseEl.textContent = formatCurrency(totalExp);
    if (incomeEl) incomeEl.textContent = formatCurrency(currentFinancialData.currentMonthIncome || 0);
    if (balanceEl) balanceEl.textContent = formatCurrency(currentFinancialData.accountBalance || 0);
    if (expenseSub) {
      expenseSub.textContent = `${formatCurrency(currentFinancialData.currentMonthExpenses)} fixas + ${formatCurrency(currentFinancialData.totalInvoicesCurrent)} faturas`;
    }
    const txCount = (currentTransactions || []).filter(t => t.type === 'INCOME' && (t.date || '').startsWith(compPrefix)).length;
    if (incomeSub) incomeSub.textContent = `${txCount} lançamentos`;
  } else {
    let totalFixedExp = 0;
    let totalInvoices = 0;
    let totalInc = 0;
    let totalTxs = 0;

    const allResps = Object.keys(stats);
    let matchedKeys = [];

    currentResponsibleFilters.forEach(sel => {
      const foundKey = allResps.find(k => k.toLowerCase() === sel.toLowerCase());
      if (foundKey && stats[foundKey]) {
        matchedKeys.push(foundKey);
        totalFixedExp += (stats[foundKey].expenses || 0);
        totalInvoices += (stats[foundKey].invoices || 0);
        totalInc += (stats[foundKey].income || 0);
        totalTxs += (stats[foundKey].txCount || 0);
      } else {
        const matchingTxs = currentTransactions.filter(t => getTxResponsible(t).toLowerCase() === sel && (t.date || '').startsWith(compPrefix));
        totalFixedExp += matchingTxs.filter(t => t.type === 'EXPENSE').reduce((s, t) => s + Number(t.amount || 0), 0);
        totalInc += matchingTxs.filter(t => t.type === 'INCOME').reduce((s, t) => s + Number(t.amount || 0), 0);
        totalTxs += matchingTxs.length;
      }
    });

    const totalCommitted = totalFixedExp + totalInvoices;
    if (expenseEl) expenseEl.textContent = formatCurrency(totalCommitted);
    if (incomeEl) incomeEl.textContent = formatCurrency(totalInc);
    if (balanceEl) balanceEl.textContent = formatCurrency(totalInc - totalCommitted);

    const namesLabel = matchedKeys.length > 0
      ? (matchedKeys.length <= 2 ? matchedKeys.join(', ') : `${matchedKeys.length} selecionados`)
      : `${currentResponsibleFilters.length} selecionados`;

    if (expenseSub) {
      expenseSub.textContent = `${formatCurrency(totalFixedExp)} fixas + ${formatCurrency(totalInvoices)} faturas (${namesLabel})`;
    }
    if (incomeSub) {
      incomeSub.textContent = `Entradas de ${namesLabel}`;
    }
  }
}

// ==========================================================================
// RENDER ALL VIEWS
// ==========================================================================
function renderAllViews() {
  if (!currentFinancialData) return;

  populateResponsibleDropdowns();
  populateCardFilterDropdown();
  populateCategoryFilterDropdown();
  updateResponsibleDashboardMetrics();
  updateResponsibleFilterBanners();

  if (!currentResponsibleFilters || currentResponsibleFilters.length === 0) {
    const incomeEl = document.getElementById('dash-metric-income');
    const expenseEl = document.getElementById('dash-metric-expense');
    const balanceEl = document.getElementById('dash-metric-balance');

    if (incomeEl) incomeEl.textContent = formatCurrency(currentFinancialData.currentMonthIncome || 0);
    const totalExp = (currentFinancialData.currentMonthExpenses || 0) + (currentFinancialData.totalInvoicesCurrent || 0);
    if (expenseEl) expenseEl.textContent = formatCurrency(totalExp);
    if (balanceEl) balanceEl.textContent = formatCurrency(currentFinancialData.accountBalance || 0);

    const expenseSub = document.querySelector('.summary-card-metric:nth-child(2) .metric-trend-pill span');
    if (expenseSub && currentFinancialData) {
      expenseSub.textContent = `${formatCurrency(currentFinancialData.currentMonthExpenses)} fixas + ${formatCurrency(currentFinancialData.totalInvoicesCurrent)} faturas`;
    }
    const incomeSub = document.querySelector('.summary-card-metric:nth-child(1) .metric-trend-pill span');
    if (incomeSub) {
      const compPrefix = getCompetencyDatePrefix(currentCompetency);
      const txCount = (currentTransactions || []).filter(t => t.type === 'INCOME' && (t.date || '').startsWith(compPrefix)).length;
      incomeSub.textContent = `${txCount} lançamentos`;
    }
  }

  // Render recent mini table
  renderRecentTxTable();
  // Render full table in Lançamentos
  renderFullTransactionsTable();
  // Render sidebar mini cards in Lançamentos
  renderSidebarMiniCards();
  // Render open finance cards
  renderOpenFinanceCards();
  // Render bills lists (Pagar & Receber)
  renderBillsLists();
  // Render budgets (Tetos Orçamentários)
  renderBudgets();
  // Render goals (Metas Estratégicas)
  renderGoals();
  // Render dashboard charts & widgets
  renderBarsChart();
  renderDonutChart();
  renderDashboardMetasAndBudgets();
  initCalendar();
  // Render Investments module
  renderInvestmentsView();
  // Sync settings inputs
  syncSettingsUI();
}

function getProjectedInstallmentsForMonth(ym) {
  if (!ym) return [];
  if (isFullYearCompetency(ym)) {
    const yearStr = ym.slice(0, 4);
    const allYear = [];
    for (let m = 1; m <= 12; m++) {
      allYear.push(...getProjectedInstallmentsForMonth(`${yearStr}-${String(m).padStart(2, '0')}`));
    }
    return allYear;
  }
  if (!/^\d{4}-\d{2}$/.test(ym)) return [];
  const installments = currentProjectionData?.installments || [];
  const cards = currentFinancialData?.cards || [];
  const existingInstIds = new Set(
    (currentTransactions || [])
      .filter(tx => (tx.date || '').startsWith(ym) && tx.installmentId)
      .map(tx => tx.installmentId)
  );

  const [tY, tM] = ym.split('-').map(Number);
  const projected = [];

  installments.forEach(inst => {
    if (!inst.startMonth || !inst.endMonth) return;
    if (ym < inst.startMonth || ym > inst.endMonth) return;
    if (existingInstIds.has(inst.id)) return;

    const [sY, sM] = inst.startMonth.split('-').map(Number);
    const installmentNum = (tY * 12 + tM) - (sY * 12 + sM) + 1;
    const card = cards.find(c => c.id === inst.cardId);
    if (!card) return;
    const dueDay = card.dueDay ? String(Math.min(28, Math.max(1, card.dueDay))).padStart(2, '0') : '10';
    const resp = inst.responsible || 'Marcos';

    projected.push({
      id: `proj-${inst.id}-${ym}`,
      isProjectedInstallment: true,
      installmentId: inst.id,
      description: `${inst.description} (Parc. ${installmentNum}/${inst.totalInstallments} - ${resp})`,
      type: 'EXPENSE',
      amount: Number(inst.installmentAmount || 0),
      category: inst.category || 'Cartão de Crédito',
      paymentMethod: 'CREDIT_CARD',
      isInstallment: true,
      cardId: inst.cardId,
      account: card ? card.name : 'Cartão de Crédito',
      responsible: resp,
      date: `${ym}-${dueDay}T12:00:00.000Z`,
      isPaid: false
    });
  });

  return projected;
}

function renderRecentTxTable() {
  const tbody = document.getElementById('dash-recent-tx-body');
  if (!tbody) return;

  const compPrefix = getCompetencyDatePrefix(currentCompetency);
  const realTxs = (currentTransactions || []).filter(tx => (tx.date || '').startsWith(compPrefix));
  const projTxs = getProjectedInstallmentsForMonth(currentCompetency);
  let list = [...realTxs, ...projTxs];
  if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
    list = list.filter(tx => isResponsibleSelected(getTxResponsible(tx)));
  }
  list = list.slice(0, 5);

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 16px;">Nenhuma transação em ${getCompetencyLabel(currentCompetency)}.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(tx => {
    const resp = getTxResponsible(tx);
    const badgeCls = getResponsibleClass(resp);
    return `
    <tr>
      <td style="color: var(--text-muted);">${formatDate(tx.date || tx.created_at)}</td>
      <td style="font-weight: 500;">
        ${tx.description || 'Sem descrição'}
        <span class="badge-resp ${badgeCls}" style="font-size: 9px; padding: 1px 6px; margin-left: 5px; cursor: pointer;" onclick="window.handleBadgeClick(event, '${resp}')" title="Clique para filtrar por ${resp} (Ctrl+Clique para multi-seleção)">${resp}</span>
      </td>
      <td class="tx-amount ${tx.type === 'INCOME' ? 'positive' : 'negative'}">
        ${tx.type === 'INCOME' ? '+' : '-'} ${formatCurrency(tx.amount)}
      </td>
    </tr>
  `;
  }).join('');
}

function updateTxFilterMetricsAndBanner(filtered) {
  const metricsPill = document.getElementById('tx-filtered-metrics-pill');
  const banner = document.getElementById('tx-active-filter-banner');
  const bannerStats = document.getElementById('active-filter-stats');
  const bannerRespName = document.getElementById('active-filter-resp-name');
  const clearBtn = document.getElementById('btn-clear-tx-filters');

  const totalCount = filtered.length;
  const incTotal = filtered.filter(t => t.type === 'INCOME').reduce((s, t) => s + Number(t.amount || 0), 0);
  const expTotal = filtered.filter(t => t.type === 'EXPENSE').reduce((s, t) => s + Number(t.amount || 0), 0);
  const net = incTotal - expTotal;

  if (metricsPill) {
    metricsPill.style.display = 'flex';
    metricsPill.innerHTML = `
      <span><strong>${totalCount}</strong> ${totalCount === 1 ? 'registro' : 'registros'}</span>
      <span style="color: var(--border-medium);">|</span>
      <span style="color: #38bdf8;" title="Total de Entradas">+ ${formatCurrency(incTotal)}</span>
      <span style="color: var(--border-medium);">|</span>
      <span style="color: #f87171;" title="Total de Saídas">- ${formatCurrency(expTotal)}</span>
      <span style="color: var(--border-medium);">|</span>
      <span style="color: ${net >= 0 ? '#34d399' : '#f87171'}; font-weight: 700;" title="Saldo Líquido">${net >= 0 ? '+' : ''}${formatCurrency(net)}</span>
    `;
  }

  const cardSelVal = document.getElementById('tx-filter-card')?.value || currentCardFilter || 'all';
  const catSelVal = document.getElementById('tx-filter-category')?.value || currentCategoryFilter || 'all';
  const searchVal = document.getElementById('tx-search-input')?.value?.trim() || '';
  const hasRespFilter = currentResponsibleFilters && currentResponsibleFilters.length > 0;
  const hasPillFilter = currentFilter !== 'todos';
  const hasCardFilter = cardSelVal !== 'all';
  const hasCategoryFilter = catSelVal !== 'all';
  const hasPeriodFilter = currentPeriodPreset !== 'all' || Boolean(currentStartDate || currentEndDate);
  const hasSearch = searchVal.length > 0;

  const isAnyFilterActive = hasPillFilter || hasCardFilter || hasCategoryFilter || hasPeriodFilter || hasRespFilter || hasSearch;

  if (clearBtn) {
    clearBtn.style.display = isAnyFilterActive ? 'inline-flex' : 'none';
  }

  if (isAnyFilterActive && banner) {
    banner.style.display = 'flex';
    const activeTags = [];

    if (hasPillFilter) {
      const pillLabels = {
        'entradas': 'Entradas (+)',
        'saidas': 'Saídas (-)',
        'pagos': 'Liquidados',
        'agendados': 'Agendados',
        'atrasados': 'Atrasados',
        'faturas': 'Faturas Cartão',
        'contas_fixas': 'Contas Fixas',
        'mes': 'Mês Vigente'
      };
      activeTags.push(pillLabels[currentFilter] || currentFilter);
    }

    if (hasCardFilter) {
      if (cardSelVal === 'no_card') {
        activeTags.push('Sem Cartão (Conta/Pix)');
      } else {
        const c = (currentFinancialData?.cards || []).find(card => card.id === cardSelVal);
        activeTags.push(`Cartão: ${c ? c.name : cardSelVal}`);
      }
    }

    if (hasCategoryFilter) {
      activeTags.push(`Categoria: ${catSelVal}`);
    }

    if (hasPeriodFilter) {
      if (currentStartDate && currentEndDate) {
        activeTags.push(`Período: ${currentStartDate} a ${currentEndDate}`);
      } else if (currentPeriodPreset !== 'all') {
        const presetLabels = {
          'current_month': 'Mês Vigente',
          'last7': 'Últimos 7 dias',
          'last30': 'Últimos 30 dias',
          'last90': 'Últimos 90 dias',
          'year': 'Ano Atual (2026)'
        };
        activeTags.push(`Período: ${presetLabels[currentPeriodPreset] || currentPeriodPreset}`);
      }
    }

    if (hasRespFilter) {
      const allResps = (currentFinancialData && currentFinancialData.responsibles) || [];
      const names = currentResponsibleFilters.map(sel => {
        const m = allResps.find(r => r.toLowerCase() === sel.toLowerCase());
        return m || sel;
      });
      activeTags.push(`Resp: ${names.join(', ')}`);
    }

    if (hasSearch) {
      activeTags.push(`Busca: "${searchVal}"`);
    }

    if (bannerRespName) {
      bannerRespName.textContent = activeTags.join(' • ');
    }
    if (bannerStats) {
      bannerStats.textContent = `• ${totalCount} lançamentos (Entradas: ${formatCurrency(incTotal)} | Saídas: ${formatCurrency(expTotal)})`;
    }
  } else if (banner) {
    banner.style.display = 'none';
  }
}

function renderFullTransactionsTable() {
  const tbody = document.getElementById('full-transactions-table-body');
  if (!tbody) return;

  const searchVal = (document.getElementById('tx-search-input')?.value || '').toLowerCase().trim();
  const cardSelVal = document.getElementById('tx-filter-card')?.value || currentCardFilter || 'all';
  const catSelVal = document.getElementById('tx-filter-category')?.value || currentCategoryFilter || 'all';
  const useHeaderCompetency = (currentPeriodPreset === 'all' && !currentStartDate && !currentEndDate) || currentPeriodPreset === 'current_month';

  let baseTransactions = currentTransactions || [];
  if (useHeaderCompetency || currentFilter === 'mes') {
    baseTransactions = [...baseTransactions, ...getProjectedInstallmentsForMonth(currentCompetency)];
  }

  const compPrefix = getCompetencyDatePrefix(currentCompetency);
  const compCutoffDate = isFullYearCompetency(currentCompetency)
    ? `${currentCompetency.slice(0, 4)}-01-01`
    : `${currentCompetency}-01`;

  // Update Contas Fixas pill count badge for current competency/period
  const fixedBadge = document.getElementById('tx-fixed-count-badge');
  if (fixedBadge) {
    const fixedInScope = baseTransactions.filter(tx => {
      if (!isFixedBill(tx)) return false;
      if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
        if (!isResponsibleSelected(getTxResponsible(tx))) return false;
      }
      const txDateStr = (tx.date || tx.created_at || '').slice(0, 10);
      if (useHeaderCompetency && !txDateStr.startsWith(compPrefix)) return false;
      if (currentStartDate && txDateStr && txDateStr < currentStartDate) return false;
      if (currentEndDate && txDateStr && txDateStr > currentEndDate) return false;
      return true;
    }).length;
    fixedBadge.textContent = String(fixedInScope);
    fixedBadge.style.display = fixedInScope > 0 ? 'inline-flex' : 'none';
  }

  let filtered = baseTransactions.filter(tx => {
    // 1. Search text filter
    if (searchVal) {
      const desc = (tx.description || '').toLowerCase();
      const cat = (tx.category || '').toLowerCase();
      const resp = getTxResponsible(tx).toLowerCase();
      const card = (getTxCardName(tx) || '').toLowerCase();
      if (!desc.includes(searchVal) && !cat.includes(searchVal) && !resp.includes(searchVal) && !card.includes(searchVal)) {
        return false;
      }
    }

    // 2. Responsible filter
    if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
      const resp = getTxResponsible(tx);
      if (!isResponsibleSelected(resp)) return false;
    }

    // 3. Status & Type filter (pills)
    if (currentFilter === 'entradas') {
      if (tx.type !== 'INCOME') return false;
    } else if (currentFilter === 'saidas') {
      if (tx.type !== 'EXPENSE') return false;
    } else if (currentFilter === 'pagos') {
      if (tx.isPaid === false || tx.is_paid === false) return false;
    } else if (currentFilter === 'agendados') {
      if (tx.isPaid !== false && tx.is_paid !== false) return false;
    } else if (currentFilter === 'atrasados') {
      const isUnpaid = (tx.isPaid === false || tx.is_paid === false);
      const isPast = tx.date && new Date(tx.date) < new Date(compCutoffDate);
      if (!isUnpaid || !isPast) return false;
    } else if (currentFilter === 'faturas') {
      const isCard = tx.isInstallment || tx.paymentMethod === 'CREDIT_CARD' || !!tx.cardId;
      if (!isCard) return false;
    } else if (currentFilter === 'contas_fixas') {
      if (!isFixedBill(tx)) return false;
    } else if (currentFilter === 'mes') {
      if (!tx.date || !tx.date.startsWith(compPrefix)) return false;
    }

    // 4. Card filter
    if (cardSelVal && cardSelVal !== 'all') {
      if (cardSelVal === 'no_card') {
        const isCard = tx.cardId || tx.card_id || tx.paymentMethod === 'CREDIT_CARD' || tx.isInstallment;
        if (isCard) return false;
      } else {
        const targetCard = (currentFinancialData?.cards || []).find(c => c.id === cardSelVal);
        let match = (tx.cardId === cardSelVal || tx.card_id === cardSelVal);
        if (!match && targetCard) {
          const cardName = targetCard.name.toLowerCase();
          const account = (tx.account || '').toLowerCase();
          const desc = (tx.description || '').toLowerCase();
          if (account && account.includes(cardName)) match = true;
          if (!match && targetCard.brand && account.includes(targetCard.brand.toLowerCase())) match = true;
          if (!match && desc.includes(cardName)) match = true;
          if (!match && tx.installmentId && currentFinancialData?.installments) {
            const inst = currentFinancialData.installments.find(i => i.id === tx.installmentId);
            if (inst && inst.cardId === cardSelVal) match = true;
          }
        }
        if (!match) return false;
      }
    }

    // 4.1 Category filter
    if (catSelVal && catSelVal !== 'all') {
      const txCat = (tx.category || 'Geral').toLowerCase().trim();
      const filterCat = catSelVal.toLowerCase().trim();
      if (filterCat === 'conta fixa') {
        if (!isFixedBill(tx)) return false;
      } else if (txCat !== filterCat) {
        return false;
      }
    }

    // 5. Header Competency filter (when no custom period range overrides it)
    const txDateStr = (tx.date || tx.created_at || '').slice(0, 10);
    if (useHeaderCompetency) {
      if (!txDateStr.startsWith(compPrefix)) return false;
    }

    // 6. Period filter (Date range)
    if (currentStartDate && txDateStr && txDateStr < currentStartDate) return false;
    if (currentEndDate && txDateStr && txDateStr > currentEndDate) return false;

    return true;
  });

  filtered.sort((a, b) => (b.date || b.created_at || '').localeCompare(a.date || a.created_at || ''));

  updateTxFilterMetricsAndBanner(filtered);

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 28px;">Nenhum lançamento encontrado para os filtros selecionados.<br><button class="btn-action-text" style="margin-top: 8px; color: var(--color-primary-light); cursor: pointer;" onclick="window.clearAllTxFilters()">Limpar todos os filtros</button></td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(tx => {
    const resp = getTxResponsible(tx);
    const badgeCls = getResponsibleClass(resp);
    const cardName = getTxCardName(tx);
    const methodLabel = cardName ? `${escapeHtml(cardName)}` : (tx.paymentMethod === 'CREDIT_CARD' ? 'Cartão de Crédito' : (tx.paymentMethod ? `${tx.paymentMethod}` : 'Pix / Débito'));

    const isFixed = !tx.isProjectedInstallment && isFixedBill(tx);
    const fixedTag = isFixed
      ? `<span style="font-size: 9px; color: #fbbf24; background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.32); padding: 1px 6px; border-radius: 10px; margin-left: 6px; vertical-align: middle; font-weight: 600;">Fixa</span>`
      : '';

    return `
    <tr class="tx-table-row">
      <td style="color: var(--text-muted); font-size: 11px;">${formatDate(tx.date || tx.created_at)}</td>
      <td>
        <div class="tx-desc-title">${escapeHtml(tx.description)}${fixedTag}</div>
        <div class="tx-desc-sub"><span style="color: ${cardName ? 'var(--color-primary-light)' : 'var(--text-muted)'};">${methodLabel}</span> • ${escapeHtml(tx.category || 'Geral')}</div>
      </td>
      <td>
        <span class="badge-resp ${badgeCls}" onclick="window.handleBadgeClick(event, '${escapeHtml(resp)}')" title="Clique para filtrar por ${escapeHtml(resp)} (Ctrl+Clique para multi-seleção)">
          ${escapeHtml(resp)}
        </span>
      </td>
      <td class="tx-amount ${tx.type === 'INCOME' ? 'positive' : 'negative'}">
        ${tx.type === 'INCOME' ? '+' : '-'} ${formatCurrency(tx.amount)}
      </td>
      <td style="text-align: right;">
        ${tx.isProjectedInstallment
        ? `<div class="tx-actions-group" style="justify-content: flex-end; align-items: center; gap: 6px;">
               <span style="font-size: 9px; color: #60a5fa; background: rgba(37, 99, 235, 0.12); border: 1px solid rgba(37, 99, 235, 0.28); padding: 1px 6px; border-radius: 10px; white-space: nowrap;" title="Parcela projetada automaticamente pelo parcelamento">Prevista</span>
               <button class="btn-action-text" style="font-size: 11px; padding: 2px 6px; width: auto;" onclick="window.openEditInstallmentModal('${escapeHtml(tx.installmentId)}')">Editar</button>
               <button class="btn-action-text" style="font-size: 11px; color: var(--color-danger); padding: 2px 6px; width: auto;" onclick="window.deleteInstallment('${escapeHtml(tx.installmentId)}')">Excluir</button>
             </div>`
        : `<div class="tx-actions-group" style="justify-content: flex-end;">
               <button class="btn-action-text" style="font-size: 11px; padding: 2px 6px; width: auto;" onclick="window.openEditTxModal('${tx.id}')">Editar</button>
               <button class="btn-action-text" style="font-size: 11px; color: var(--color-danger); padding: 2px 6px; width: auto;" onclick="deleteTx('${tx.id}')">Excluir</button>
             </div>`
      }
      </td>
    </tr>
  `;
  }).join('');
}

async function deleteTx(id) {
  if (!confirm('Deseja realmente remover esta movimentação?')) return;
  try {
    const res = await fetch(`/api/transactions/${id}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast();
      await refreshAllData();
    }
  } catch (err) {
    console.error(err);
  }
}

// Mini Cards in Lançamentos sidebar (Image 6)
function renderSidebarMiniCards() {
  const container = document.getElementById('sidebar-mini-cards-list');
  if (!container || !currentFinancialData) return;

  const cards = currentFinancialData.cards || [];
  container.innerHTML = cards.map(c => `
    <div class="mini-card-item">
      <div class="mini-card-header">
        <span class="mini-card-name">${c.name}</span>
        <button class="btn-pay-invoice-pill" onclick="payCardInvoice('${c.id}')">Pagar fatura</button>
      </div>
      <div class="mini-card-meta">
        <span>Fechamento: Dia ${c.closingDay}</span>
        <span>Vence: Dia ${c.dueDay}</span>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px;">
        <span style="font-size: 11px; color: var(--text-muted);">Fatura Atual</span>
        <span class="mini-card-invoice-val">${formatCurrency(c.currentInvoice)}</span>
      </div>
      <div class="progress-bar-track">
        <div class="progress-bar-fill" style="width: ${c.usedPercentage}%;"></div>
      </div>
      <div style="display: flex; justify-content: space-between; font-size: 10px; color: var(--text-subtle); margin-top: 4px;">
        <span>Usado: ${formatCurrency(c.limitUsed)}</span>
        <span>Disp: ${formatCurrency(c.limitAvailable)}</span>
      </div>
    </div>
  `).join('');
}

window.payCardInvoice = async function (cardId) {
  if (!confirm('Deseja liquidar integralmente a fatura atual com débito na conta principal?')) return;
  try {
    const res = await fetch(`/api/cards/${cardId}/pay-invoice`, { method: 'POST' }).then(r => r.json());
    if (res.success) {
      window.showToast();
      await refreshAllData();
    } else {
      window.showToast();
    }
  } catch (err) {
    console.error(err);
  }
};

function getCardVisualProfile(card) {
  const nameRaw = String(card?.name || '');
  const idRaw = String(card?.id || '');
  const key = `${nameRaw} ${idRaw}`.toLowerCase();

  // Extract holder if name has parentheses like "(Grazy)"
  const holderMatch = nameRaw.match(/\(([^)]+)\)/);
  const holderTag = holderMatch ? holderMatch[1].trim() : '';

  if (key.includes('nubank') || key.includes('nu bank')) {
    const isGrazy = key.includes('grazy');
    return {
      themeClass: isGrazy ? 'theme-nubank-grazy' : 'theme-nubank',
      bgStyle: '',
      markHtml: `<span style="font-size: 22px; font-weight: 900; letter-spacing: -0.06em; font-family: 'Inter', sans-serif;">nu</span>`,
      subtitle: nameRaw,
      holderTag: holderTag || (isGrazy ? 'Grazy' : ''),
      chipVariant: 'silver',
      isCarne: false,
      accentGradient: isGrazy
        ? 'linear-gradient(90deg, #c084fc, #9333ea)'
        : 'linear-gradient(90deg, #a855f7, #820ad1)'
    };
  }
  if (key.includes('inter')) {
    return {
      themeClass: 'theme-inter',
      bgStyle: '',
      markHtml: `<span style="font-size: 20px; font-weight: 800; letter-spacing: -0.04em;">inter</span>`,
      subtitle: nameRaw,
      holderTag,
      chipVariant: 'silver',
      isCarne: false,
      accentGradient: 'linear-gradient(90deg, #fb923c, #ff7a00)'
    };
  }
  if (key.includes('picpay')) {
    return {
      themeClass: 'theme-picpay',
      bgStyle: '',
      markHtml: `<span style="font-size: 18px; font-weight: 800; letter-spacing: -0.03em;">Pic<span style="opacity: 0.9;">Pay</span></span>`,
      subtitle: nameRaw,
      holderTag,
      chipVariant: 'silver',
      isCarne: false,
      accentGradient: 'linear-gradient(90deg, #4ade80, #16a34a)'
    };
  }
  if (key.includes('mercado')) {
    return {
      themeClass: 'theme-mercadopago',
      bgStyle: '',
      markHtml: `<span style="display:inline-flex;align-items:center;gap:6px;font-size:15px;font-weight:800;letter-spacing:-0.02em;"><span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:16px;border-radius:999px;background:rgba(255,255,255,0.22);font-size:10px;font-weight:900;">MP</span>mercado pago</span>`,
      subtitle: nameRaw,
      holderTag,
      chipVariant: 'gold',
      isCarne: false,
      accentGradient: 'linear-gradient(90deg, #38bdf8, #009ee3)'
    };
  }
  if (key.includes('neon')) {
    return {
      themeClass: 'theme-neon',
      bgStyle: '',
      markHtml: `<span style="font-size: 20px; font-weight: 800; letter-spacing: 0.04em; text-transform: lowercase;">neon</span>`,
      subtitle: nameRaw,
      holderTag,
      chipVariant: 'silver',
      isCarne: false,
      accentGradient: 'linear-gradient(90deg, #22d3ee, #00a8e8)'
    };
  }
  if (key.includes('outras') || key.includes('carn') || (card?.brand || '').toLowerCase() === 'diversos') {
    return {
      themeClass: 'theme-carnes',
      bgStyle: '',
      markHtml: `<span style="font-size: 14px; font-weight: 700; letter-spacing: 0.02em;">${escapeHtml(nameRaw || 'Outras Contas')}</span>`,
      subtitle: 'Carnês & Parcelamentos Avulsos',
      holderTag,
      chipVariant: 'carne',
      isCarne: true,
      accentGradient: 'linear-gradient(90deg, #94a3b8, #64748b)'
    };
  }

  return {
    themeClass: '',
    bgStyle: `background: ${card?.color || 'linear-gradient(135deg, #2563eb 0%, #1e3a8a 100%)'};`,
    markHtml: `<span>${escapeHtml(nameRaw || 'Cartão')}</span>`,
    subtitle: escapeHtml(card?.brand || 'Cartão de Crédito'),
    holderTag,
    chipVariant: 'gold',
    isCarne: false,
    accentGradient: card?.color || 'var(--color-primary-gradient)'
  };
}

function getCardChipSvg(variant) {
  if (variant === 'carne') {
    return `
      <div style="width: 38px; height: 28px; border-radius: 6px; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.22); display: inline-flex; align-items: center; justify-content: center;">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="1.8">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="8" y1="13" x2="16" y2="13"></line>
          <line x1="8" y1="17" x2="13" y2="17"></line>
        </svg>
      </div>
    `;
  }
  const c1 = variant === 'gold' ? '#fde68a' : '#f1f5f9';
  const c2 = variant === 'gold' ? '#d97706' : '#94a3b8';
  const line = variant === 'gold' ? 'rgba(120, 53, 15, 0.45)' : 'rgba(30, 41, 59, 0.38)';
  const gradId = `chipGrad-${variant}-${Math.random().toString(36).slice(2, 7)}`;
  return `
    <svg width="38" height="28" viewBox="0 0 38 28" fill="none" xmlns="http://www.w3.org/2000/svg" style="border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.28);">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="38" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="${c1}" />
          <stop offset="100%" stop-color="${c2}" />
        </linearGradient>
      </defs>
      <rect width="38" height="28" rx="5" fill="url(#${gradId})" />
      <rect x="0.75" y="0.75" width="36.5" height="26.5" rx="4.25" stroke="rgba(255,255,255,0.45)" stroke-width="1" />
      <line x1="12" y1="1" x2="12" y2="27" stroke="${line}" stroke-width="1" />
      <line x1="26" y1="1" x2="26" y2="27" stroke="${line}" stroke-width="1" />
      <line x1="1" y1="10" x2="12" y2="10" stroke="${line}" stroke-width="1" />
      <line x1="1" y1="18" x2="12" y2="18" stroke="${line}" stroke-width="1" />
      <line x1="26" y1="10" x2="37" y2="10" stroke="${line}" stroke-width="1" />
      <line x1="26" y1="18" x2="37" y2="18" stroke="${line}" stroke-width="1" />
      <rect x="12" y="9" width="14" height="10" rx="2" stroke="${line}" stroke-width="1" fill="none" />
    </svg>
  `;
}

function getCardContactlessSvg() {
  return `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.78)" stroke-width="2" stroke-linecap="round">
      <path d="M8.5 16.5a5 5 0 0 0 0-9" />
      <path d="M12 19a9 9 0 0 0 0-14" />
      <path d="M15.5 21.5a13 13 0 0 0 0-19" />
    </svg>
  `;
}

function getCardBrandSvg(brand) {
  const b = String(brand || '').toLowerCase();
  if (b.includes('master')) {
    return `
      <svg width="42" height="26" viewBox="0 0 42 26" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Mastercard">
        <circle cx="15" cy="13" r="10.5" fill="#EB001B" fill-opacity="0.95" />
        <circle cx="27" cy="13" r="10.5" fill="#F79E1B" fill-opacity="0.92" />
        <path d="M21 4.65A10.48 10.48 0 0 0 17.5 13c0 3.35 1.56 6.33 3.5 8.35A10.48 10.48 0 0 0 24.5 13c0-3.35-1.56-6.33-3.5-8.35Z" fill="#FF5F00" />
      </svg>
    `;
  }
  if (b.includes('visa')) {
    return `
      <span style="font-family: 'Inter', sans-serif; font-size: 19px; font-weight: 900; font-style: italic; letter-spacing: -0.04em; color: #ffffff; text-shadow: 0 1px 4px rgba(0,0,0,0.3);">VISA</span>
    `;
  }
  if (b.includes('elo')) {
    return `
      <span style="display:inline-flex;align-items:center;gap:4px;font-size:15px;font-weight:900;letter-spacing:-0.03em;color:#fff;">
        <span style="width:7px;height:7px;border-radius:50%;background:#ef4444;display:inline-block;"></span>
        <span style="width:7px;height:7px;border-radius:50%;background:#facc15;display:inline-block;"></span>
        <span style="width:7px;height:7px;border-radius:50%;background:#38bdf8;display:inline-block;"></span>
        elo
      </span>
    `;
  }
  if (b.includes('amex') || b.includes('american')) {
    return `
      <span style="font-size: 11px; font-weight: 900; letter-spacing: 0.08em; padding: 3px 7px; border-radius: 4px; border: 1.5px solid rgba(255,255,255,0.75); color: #ffffff;">AMEX</span>
    `;
  }
  if (b.includes('hiper')) {
    return `
      <span style="font-size: 12px; font-weight: 800; font-style: italic; padding: 2px 7px; border-radius: 4px; background: rgba(220, 38, 38, 0.75); color: #ffffff;">Hipercard</span>
    `;
  }
  return `
    <span style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; padding: 3px 8px; border-radius: 6px; background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.22); color: rgba(255,255,255,0.88);">${escapeHtml(brand || 'CONTA')}</span>
  `;
}

window.openCardTransactions = function (cardId) {
  currentCardFilter = cardId || 'all';
  const cardSel = document.getElementById('tx-filter-card');
  if (cardSel) cardSel.value = currentCardFilter;
  if (typeof navigateToTab === 'function') {
    navigateToTab('tab-lancamentos');
  }
  renderFullTransactionsTable();
};

function renderOpenFinanceCards() {
  const container = document.getElementById('open-finance-cards-grid');
  if (!container || !currentFinancialData) return;

  const cards = currentFinancialData.cards || [];
  const invoiceTitle = isFullYearCompetency(currentCompetency) ? `Fatura ${currentCompetency.slice(0, 4)}` : 'Fatura Aberta';

  if (cards.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: var(--text-muted); background: var(--bg-card); border-radius: 12px; border: 1px dashed var(--border-medium);">
        Nenhum cartão cadastrado. Clique no botão <strong>"+ Adicionar Cartão"</strong> acima para começar.
      </div>
    `;
  } else {
    container.innerHTML = cards.map(c => {
      const profile = getCardVisualProfile(c);
      const last4 = escapeHtml(String(c.last4 || '0000').padStart(4, '0'));
      const pct = Math.min(100, Math.max(0, Number(c.usedPercentage || 0)));
      const holderHtml = profile.holderTag
        ? `<span class="credit-card-holder-tag">${escapeHtml(profile.holderTag)}</span>`
        : '';

      return `
        <div class="wallet-card-shell">
          <div class="credit-card-face ${profile.themeClass}" style="${profile.bgStyle}">
            <div class="credit-card-top-row">
              <div class="credit-card-issuer-wrap">
                <div class="credit-card-issuer-mark">
                  ${profile.markHtml}
                  ${holderHtml}
                </div>
                <div class="credit-card-subtitle">${escapeHtml(profile.subtitle)}</div>
              </div>
              <div class="credit-card-actions">
                <button type="button" class="card-glass-btn" onclick="window.openEditCardModal('${escapeHtml(c.id)}')" title="Editar dados do cartão">Editar</button>
                <button type="button" class="card-glass-btn pay-btn" onclick="window.payCardInvoice('${escapeHtml(c.id)}')" title="Pagar fatura atual">Pagar</button>
              </div>
            </div>

            <div class="credit-card-mid-row">
              <div class="credit-card-chip-group">
                ${getCardChipSvg(profile.chipVariant)}
                ${profile.isCarne ? '' : getCardContactlessSvg()}
              </div>
              <div class="credit-card-invoice-block">
                <div class="credit-card-invoice-label">${invoiceTitle}</div>
                <div class="credit-card-invoice-amount">${formatCurrency(c.currentInvoice)}</div>
              </div>
            </div>

            <div class="credit-card-bottom-row">
              <div class="credit-card-number-wrap">
                <div class="credit-card-number">•••• •••• •••• ${last4}</div>
                <div class="credit-card-dates-mini">Fecha dia ${c.closingDay} • Vence dia ${c.dueDay}</div>
              </div>
              <div class="credit-card-brand-logo">
                ${getCardBrandSvg(c.brand)}
              </div>
            </div>
          </div>

          <div class="credit-card-footer">
            <div class="credit-card-footer-top">
              <span class="credit-card-usage-pill">Limite usado: <strong style="color: ${pct >= 85 ? '#f87171' : 'var(--text-main)'};">${pct}%</strong></span>
              <button type="button" class="credit-card-link-btn" onclick="window.openCardTransactions('${escapeHtml(c.id)}')">Ver fatura →</button>
            </div>
            <div class="credit-card-progress-track">
              <div class="credit-card-progress-fill" style="width: ${pct}%; background: ${profile.accentGradient};"></div>
            </div>
            <div class="credit-card-limits-row">
              <span>Limite: <strong>${formatCurrency(c.limitTotal)}</strong></span>
              <span class="limit-avail">Disp.: <strong>${formatCurrency(c.limitAvailable)}</strong></span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // Update Projection Finish Badge
  const finishBadge = document.getElementById('open-finance-finish-badge');
  if (finishBadge && currentProjectionData) {
    finishBadge.textContent = `Faturas quitadas em: ${currentProjectionData.finishMonthFormatted || 'Julho de 2027'}`;
  }

  // Render projection bars in Open Finance
  const barsContainer = document.getElementById('open-finance-bars-container');
  if (barsContainer && currentProjectionData && currentProjectionData.projection) {
    const months = currentProjectionData.projection.months || [];
    const maxVal = Math.max(...months.map(m => m.total), 1);
    barsContainer.innerHTML = months.map(m => {
      const hPct = Math.round((m.total / maxVal) * 100);
      const safeLabel = escapeHtml(m.monthLabel || m.shortLabel || '');
      const itemsCount = (m.items && m.items.length) || 0;
      return `
        <div class="projection-bar-col"
             onmouseenter="window.showProjectionTooltip(event, '${safeLabel}', ${m.total}, ${itemsCount})"
             onmousemove="window.positionChartTooltip(event)"
             onmouseleave="window.hideChartTooltip()"
             style="flex: 1; min-width: 44px; display: flex; flex-direction: column; align-items: center; gap: 6px; cursor: pointer; padding: 4px; border-radius: 6px; transition: background 0.2s;">
          <span style="font-size: 10px; font-weight: 700; color: var(--color-primary-light);">${formatCurrency(m.total)}</span>
          <div style="width: 100%; height: 120px; display: flex; align-items: flex-end; justify-content: center;">
            <div class="projection-bar-elem" style="width: 24px; height: ${Math.max(hPct, 8)}%; background: var(--color-primary-gradient); border-radius: 4px 4px 0 0; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 2px 8px rgba(59, 130, 246, 0.25);"></div>
          </div>
          <span style="font-size: 10px; color: var(--text-subtle);">${m.shortLabel}</span>
        </div>
      `;
    }).join('');
  }
}

// ==========================================================================
// BILLS WIDGETS (PAGAR & A RECEBER - PERSISTED NO SUPABASE)
// ==========================================================================
function renderBillsLists() {
  const pagarBox = document.getElementById('dash-pagar-container');
  const receberBox = document.getElementById('dash-receber-container');
  const allBills = (currentFinancialData && currentFinancialData.bills) || [];
  const compPrefix = getCompetencyDatePrefix(currentCompetency);

  let payItems = allBills.filter(b => b.type === 'PAY' && (!b.dueDate || b.dueDate.startsWith(compPrefix)));
  let receiveItems = allBills.filter(b => b.type === 'RECEIVE' && (!b.dueDate || b.dueDate.startsWith(compPrefix)));

  if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
    payItems = payItems.filter(b => isResponsibleSelected(b.responsible || 'Marcos'));
    receiveItems = receiveItems.filter(b => isResponsibleSelected(b.responsible || 'Marcos'));
  }

  if (pagarBox) {
    if (payItems.length === 0) {
      pagarBox.innerHTML = '<div style="font-size: 11px; color: var(--text-muted); text-align: center; padding: 12px;">Sem contas a pagar pendentes.</div>';
    } else {
      pagarBox.innerHTML = payItems.map(b => {
        const dStr = b.dueDate ? b.dueDate.slice(8, 10) + '/' + b.dueDate.slice(5, 7) : '--/--';
        return `
          <div class="action-bill-row">
            <span class="bill-date">${dStr}</span>
            <span class="bill-desc" title="${escapeHtml(b.description)}">${escapeHtml(b.description)}</span>
            <span class="bill-val pay">${formatCurrency(b.amount)}</span>
            <div class="check-action-circle ${b.isPaid ? 'checked' : ''}" onclick="toggleBillStatus('${b.id}', ${b.isPaid})">✓</div>
          </div>
        `;
      }).join('');
    }
  }

  if (receberBox) {
    if (receiveItems.length === 0) {
      receberBox.innerHTML = '<div style="font-size: 11px; color: var(--text-muted); text-align: center; padding: 12px;">Sem recebíveis previstos.</div>';
    } else {
      receberBox.innerHTML = receiveItems.map(b => {
        const dStr = b.dueDate ? b.dueDate.slice(8, 10) + '/' + b.dueDate.slice(5, 7) : '--/--';
        return `
          <div class="action-bill-row">
            <span class="bill-date">${dStr}</span>
            <span class="bill-desc" title="${escapeHtml(b.description)}">${escapeHtml(b.description)}</span>
            <span class="bill-val receive">${formatCurrency(b.amount)}</span>
            <div class="check-action-circle ${b.isPaid ? 'checked' : ''}" onclick="toggleBillStatus('${b.id}', ${b.isPaid})">✓</div>
          </div>
        `;
      }).join('');
    }
  }

  // Pagar tudo button
  const btnPayAll = document.getElementById('btn-pay-all');
  if (btnPayAll) {
    btnPayAll.onclick = async () => {
      try {
        const res = await fetch('/api/bills/pay-all', { method: 'POST' }).then(r => r.json());
        if (res.success) {
          window.showToast();
          await refreshAllData();
        }
      } catch (err) { console.error(err); }
    };
  }

  // Receber tudo button
  const btnReceiveAll = document.getElementById('btn-receive-all');
  if (btnReceiveAll) {
    btnReceiveAll.onclick = async () => {
      try {
        const res = await fetch('/api/bills/receive-all', { method: 'POST' }).then(r => r.json());
        if (res.success) {
          window.showToast();
          await refreshAllData();
        }
      } catch (err) { console.error(err); }
    };
  }
}

window.toggleBillStatus = async function (id, currentStatus) {
  try {
    const res = await fetch(`/api/bills/${id}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPaid: !currentStatus })
    }).then(r => r.json());

    if (res.success) {
      window.showToast(!currentStatus ? 'Status liquidado!' : 'Status reaberto', '✓');
      await refreshAllData();
    }
  } catch (err) {
    console.error(err);
  }
};

// ==========================================================================
// ORÇAMENTOS (BUDGETS) & METAS (GOALS) PERSISTIDOS NO SUPABASE
// ==========================================================================
function renderBudgets() {
  const box = document.getElementById('active-budgets-container');
  if (!box) return;

  const budgets = (currentFinancialData && currentFinancialData.budgets) || [];
  if (budgets.length === 0) {
    box.innerHTML = '<div style="color: var(--text-muted); font-size: 11px; padding: 14px; text-align: center; border: 1px dashed var(--border-subtle); border-radius: 4px;">Nenhum teto orçamentário configurado.</div>';
    return;
  }

  box.innerHTML = budgets.map(b => {
    const pct = b.percentage != null ? b.percentage : Math.min(100, Math.round(((b.spentAmount || 0) / (b.monthlyLimit || 1)) * 100));
    const isWarning = pct >= 80;
    return `
      <div class="budget-card-box">
        <div class="budget-card-header">
          <span style="font-weight: 600;">${escapeHtml(b.category)}</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="color: ${isWarning ? '#f59e0b' : 'var(--color-primary-light)'}; font-weight: 600;">${pct}% executado</span>
            <button class="btn-action-text" style="width: auto; padding: 0 4px; color: var(--color-danger); font-size: 10px;" onclick="deleteBudget('${b.id}')" title="Excluir Orçamento">✕</button>
          </div>
        </div>
        <div class="progress-bar-track">
          <div class="progress-bar-fill" style="width: ${pct}%; background: ${isWarning ? '#f59e0b' : 'var(--color-primary-gradient)'};"></div>
        </div>
        <div class="budget-card-values">
          <span>Gasto: ${formatCurrency(b.spentAmount)}</span>
          <span>Teto: ${formatCurrency(b.monthlyLimit)}</span>
        </div>
      </div>
    `;
  }).join('');
}

window.deleteBudget = async function (id) {
  if (!confirm('Deseja excluir este teto orçamentário?')) return;
  try {
    const res = await fetch(`/api/budgets/${id}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast();
      await refreshAllData();
    }
  } catch (err) {
    console.error(err);
  }
};

function renderGoals() {
  const box = document.getElementById('active-goals-container');
  if (!box) return;

  const goals = (currentFinancialData && currentFinancialData.goals) || [];
  if (goals.length === 0) {
    box.innerHTML = '<div style="color: var(--text-muted); font-size: 11px; padding: 14px; text-align: center; border: 1px dashed var(--border-subtle); border-radius: 4px;">Nenhuma meta estratégica cadastrada.</div>';
    return;
  }

  box.innerHTML = goals.map(g => {
    const pct = g.targetAmount > 0 ? Math.min(100, Math.round(((g.currentAmount || 0) / g.targetAmount) * 100)) : 0;
    return `
      <div class="progress-row-item" style="background: var(--bg-card); padding: 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
        <div class="progress-label-row">
          <span style="font-weight: 600;">${escapeHtml(g.title)}</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="progress-pct-badge">${pct}% concluído</span>
            <button class="btn-action-text" style="width: auto; padding: 0 4px; color: var(--color-danger); font-size: 10px;" onclick="deleteGoal('${g.id}')" title="Excluir Meta">✕</button>
          </div>
        </div>
        <div class="progress-bar-track">
          <div class="progress-bar-fill" style="width: ${pct}%;"></div>
        </div>
        <div class="budget-card-values" style="margin-top: 4px;">
          <span>Posição Atual: ${formatCurrency(g.currentAmount)}</span>
          <span>Objetivo: ${formatCurrency(g.targetAmount)}</span>
        </div>
        <div class="meta-timeline-phrase" style="margin-top: 4px; font-size: 10px; color: var(--text-subtle);">
          Prazo: ${g.deadlineDate ? formatDate(g.deadlineDate) : 'Meta contínua'}
        </div>
      </div>
    `;
  }).join('');
}

window.deleteGoal = async function (id) {
  if (!confirm('Deseja excluir esta meta?')) return;
  try {
    const res = await fetch(`/api/goals/${id}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast();
      await refreshAllData();
    }
  } catch (err) {
    console.error(err);
  }
};

function syncSettingsUI() {
  if (!currentFinancialData) return;
  const balIn = document.getElementById('settings-balance');
  const resIn = document.getElementById('settings-reserve');
  const invIn = document.getElementById('settings-investments');
  if (balIn && document.activeElement !== balIn) balIn.value = currentFinancialData.accountBalance != null ? currentFinancialData.accountBalance : 0;
  if (resIn && document.activeElement !== resIn) resIn.value = currentFinancialData.emergencyReserve != null ? currentFinancialData.emergencyReserve : 0;
  if (invIn && document.activeElement !== invIn) invIn.value = currentFinancialData.investmentsBalance != null ? currentFinancialData.investmentsBalance : 0;

  const settings = currentFinancialData.settings || {};
  const tDue = document.getElementById('toggle-alert-due');
  const tBud = document.getElementById('toggle-alert-budget');
  const tWk = document.getElementById('toggle-alert-weekly');
  const tDb = document.getElementById('toggle-supabase-status');

  if (tDue && settings.alertDueDates !== undefined) tDue.checked = settings.alertDueDates;
  if (tBud && settings.alertBudgetLimit !== undefined) tBud.checked = settings.alertBudgetLimit;
  if (tWk && settings.alertWeeklyReport !== undefined) tWk.checked = settings.alertWeeklyReport;
  if (tDb) tDb.checked = currentFinancialData.isUsingSupabase !== false;
}

// ==========================================================================
// CALENDÁRIO DE VENCIMENTO (Images 3 & 4)
// ==========================================================================
function initCalendar() {
  const grid = document.getElementById('dash-calendar-grid');
  if (!grid) return;

  const isYearMode = isFullYearCompetency(currentCompetency);
  const calendarYM = getConcreteMonthForCompetency(currentCompetency);
  const p = getCompetencyParts(calendarYM);
  const labelEl = document.getElementById('dash-calendar-month-label');
  if (labelEl) {
    labelEl.textContent = isYearMode ? `${p.monthName} ${p.yearStr} (Ano Todo)` : `${p.monthName} ${p.yearStr}`;
  }

  const daysOfWeek = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const now = new Date();
  const realTodayYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const today = calendarYM === realTodayYM ? now.getDate() : -1;
  const daysInMonth = new Date(p.year, p.month, 0).getDate();
  const firstWeekday = new Date(p.year, p.month - 1, 1).getDay();

  const allBills = (currentFinancialData && currentFinancialData.bills) || [];
  const cards = (currentFinancialData && currentFinancialData.cards) || [];

  const dayEvents = {};
  allBills.forEach(b => {
    if (b.dueDate && b.dueDate.startsWith(calendarYM)) {
      const d = parseInt(b.dueDate.slice(8, 10), 10);
      if (d >= 1 && d <= daysInMonth) {
        if (!dayEvents[d]) dayEvents[d] = [];
        dayEvents[d].push(`${b.description}: ${formatCurrency(b.amount)}`);
      }
    }
  });
  cards.forEach(c => {
    if (c.dueDay && c.dueDay >= 1 && c.dueDay <= daysInMonth) {
      if (!dayEvents[c.dueDay]) dayEvents[c.dueDay] = [];
      dayEvents[c.dueDay].push(`Fatura ${c.name}: ${formatCurrency(c.currentInvoice || 0)}`);
    }
  });

  let html = daysOfWeek.map(d => `<div class="cal-day-name">${d}</div>`).join('');

  for (let blank = 0; blank < firstWeekday; blank++) {
    html += `<div class="cal-day-num empty" style="opacity: 0; pointer-events: none;"></div>`;
  }

  for (let i = 1; i <= daysInMonth; i++) {
    const events = dayEvents[i] || [];
    const isDue = events.length > 0;
    const isToday = i === today;
    const safeMsg = isDue
      ? `Dia ${i} • ${events.join(' | ')}`
      : `Dia ${i} • Sem vencimentos programados`;

    html += `
      <div class="cal-day-num ${isToday ? 'today' : ''} ${isDue ? 'has-due' : ''}" 
           title="${isDue ? events.join(' - ') : 'Sem vencimentos'}"
           onclick="window.showToast('${safeMsg.replace(/'/g, "\\'")}')">
        ${i}
      </div>
    `;
  }

  grid.innerHTML = html;
}

// ==========================================================================
// CALCULADORA INTEGRADA (Image 6)
// ==========================================================================
function initCalculator() {
  const screen = document.getElementById('calc-screen');
  const buttons = document.querySelectorAll('.calc-btn');

  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-calc');
      handleCalcInput(action);
    });
  });

  function handleCalcInput(act) {
    if (!screen) return;

    if (act === 'C') {
      calcExpression = '0';
    } else if (act === 'DEL') {
      calcExpression = calcExpression.length > 1 ? calcExpression.slice(0, -1) : '0';
    } else if (act === '=') {
      try {
        // Clean expression for safe evaluation
        const sanitized = calcExpression.replace(/,/g, '.').replace(/÷/g, '/').replace(/×/g, '*');
        const res = Function(`'use strict'; return (${sanitized})`)();
        calcExpression = String(Math.round(res * 100) / 100).replace(/\./g, ',');
      } catch (e) {
        calcExpression = 'Erro';
      }
    } else {
      if (calcExpression === '0' || calcExpression === 'Erro') calcExpression = '';
      calcExpression += act;
    }

    screen.textContent = calcExpression || '0';
  }
}

// ==========================================================================
// SVG CHARTS RENDERING (Projeção de Saldo, Donut, Timeline & Tooltips)
// ==========================================================================
function renderBarsChart() {
  const box = document.getElementById('dashboard-bars-svg-box');
  if (!box) return;

  const currentYM = currentCompetency;
  const compParts = getCompetencyParts(currentYM);
  let chartData = []; // Array of { ym?, label, fullLabel, income, expense }

  const getMonthMetrics = (ym) => {
    if (ym === currentYM && currentFinancialData) {
      if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
        const stats = currentFinancialData.responsibleStats || {};
        let exp = 0; let inc = 0;
        currentResponsibleFilters.forEach(sel => {
          const k = Object.keys(stats).find(key => key.toLowerCase() === sel.toLowerCase());
          if (k && stats[k]) {
            exp += (stats[k].expenses || 0) + (stats[k].invoices || 0);
            inc += (stats[k].income || 0);
          }
        });
        return { income: inc, expense: exp };
      }
      return {
        income: currentFinancialData.currentMonthIncome || 0,
        expense: (currentFinancialData.currentMonthExpenses || 0) + (currentFinancialData.totalInvoicesCurrent || 0)
      };
    }

    const isFiltered = currentResponsibleFilters && currentResponsibleFilters.length > 0;
    const txs = (currentTransactions || []).filter(t => (t.date || '').startsWith(ym) && (!isFiltered || isResponsibleSelected(getTxResponsible(t))));
    const incTxs = txs.filter(t => t.type === 'INCOME').reduce((s, t) => s + Number(t.amount || 0), 0);
    const allBills = (currentFinancialData && currentFinancialData.bills) || [];
    const recBills = allBills.filter(b => b.type === 'RECEIVE' && b.dueDate && b.dueDate.startsWith(ym) && (!isFiltered || isResponsibleSelected(b.responsible || 'Marcos'))).reduce((s, b) => s + Number(b.amount || 0), 0);
    const inc = incTxs + recBills;

    const nonCardExp = txs.filter(t => t.type === 'EXPENSE' && !t.isInstallment && (!t.cardId || t.paymentMethod !== 'CREDIT_CARD')).reduce((s, t) => s + Number(t.amount || 0), 0);
    const singleCardExp = txs.filter(t => t.type === 'EXPENSE' && !t.isInstallment && t.cardId).reduce((s, t) => s + Number(t.amount || 0), 0);
    const projMonths = currentProjectionData?.projection?.months || [];
    const projEntry = projMonths.find(m => m.yearMonth === ym);
    const instExp = projEntry ? Number(projEntry.total || 0) : 0;

    return { income: inc, expense: nonCardExp + singleCardExp + instExp };
  };

  if (currentFlowPeriod === 'mes') {
    const compPrefix = getCompetencyDatePrefix(currentYM);
    const allBills = (currentFinancialData && currentFinancialData.bills) || [];
    const filteredBills = allBills.filter(b => isResponsibleSelected(b.responsible || 'Marcos') && (!b.dueDate || b.dueDate.startsWith(compPrefix)));
    const daysInMonth = compParts.isFullYear ? 31 : new Date(compParts.year, compParts.month, 0).getDate();
    const ms = compParts.monthShort;

    const weeks = [
      { label: 'Sem 1', fullLabel: `Semana 1 • 01 a 07/${ms}`, startDay: 1, endDay: 7, income: 0, expense: 0 },
      { label: 'Sem 2', fullLabel: `Semana 2 • 08 a 14/${ms}`, startDay: 8, endDay: 14, income: 0, expense: 0 },
      { label: 'Sem 3', fullLabel: `Semana 3 • 15 a 21/${ms}`, startDay: 15, endDay: 21, income: 0, expense: 0 },
      { label: 'Sem 4 (Faturas)', fullLabel: `Semana 4 • 22 a 28/${ms} (Vencimento Faturas)`, startDay: 22, endDay: 28, income: 0, expense: 0 },
      { label: 'Sem 5', fullLabel: `Semana 5 • 29 a ${daysInMonth}/${ms}`, startDay: 29, endDay: 31, income: 0, expense: 0 }
    ];

    filteredBills.forEach(b => {
      const day = b.dueDate ? parseInt(b.dueDate.slice(8, 10), 10) : 1;
      const amt = Number(b.amount || 0);
      const w = weeks.find(wk => day >= wk.startDay && day <= wk.endDay) || weeks[0];
      if (b.type === 'RECEIVE') w.income += amt;
      else w.expense += amt;
    });

    const stats = currentFinancialData?.responsibleStats || {};
    let totalInv = 0;
    if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
      currentResponsibleFilters.forEach(sel => {
        const k = Object.keys(stats).find(key => key.toLowerCase() === sel.toLowerCase());
        if (k && stats[k]) totalInv += (stats[k].invoices || 0);
      });
    } else {
      totalInv = currentFinancialData ? Number(currentFinancialData.totalInvoicesCurrent || 0) : 0;
    }
    weeks[3].expense += totalInv;

    (currentTransactions || []).filter(t => isResponsibleSelected(getTxResponsible(t)) && (t.date || '').startsWith(compPrefix)).forEach(t => {
      const d = t.date ? parseInt(t.date.slice(8, 10), 10) : 1;
      const amt = Number(t.amount || 0);
      const w = weeks.find(wk => d >= wk.startDay && d <= wk.endDay) || weeks[0];
      if (t.type === 'INCOME') w.income += amt;
    });

    chartData = weeks;
  } else if (currentFlowPeriod === 'periodo') {
    const baseYM = getConcreteMonthForCompetency(currentYM);
    const offsets = [-2, -1, 0, 1, 2, 3];
    chartData = offsets.map(off => {
      const ym = addMonthsYM(baseYM, off);
      const p = getCompetencyParts(ym);
      const m = getMonthMetrics(ym);
      const suffix = off === 0 ? ' (Selecionado)' : (off > 0 ? ' (Projetado)' : '');
      return {
        ym,
        label: `${p.monthShort}/${p.yearStr.slice(2)}`,
        fullLabel: `${p.monthName}/${p.yearStr}${suffix}`,
        income: m.income,
        expense: m.expense
      };
    });
  } else {
    chartData = COMP_MONTH_SHORT.map((mName, idx) => {
      const ym = `${compParts.yearStr}-${String(idx + 1).padStart(2, '0')}`;
      const m = getMonthMetrics(ym);
      return {
        ym,
        label: mName,
        fullLabel: `${COMP_MONTH_NAMES[idx]} • ${compParts.yearStr}`,
        income: m.income,
        expense: m.expense
      };
    });
  }

  // Calculate SVG layout
  const count = chartData.length;
  const svgW = 500;
  const svgH = 180;
  const padX = 20;
  const usableW = svgW - padX * 2;
  const colW = usableW / count;
  const barW = Math.min(14, Math.max(8, colW * 0.28));

  let maxVal = 1000;
  chartData.forEach(d => {
    if (d.income > maxVal) maxVal = d.income * 1.15;
    if (d.expense > maxVal) maxVal = d.expense * 1.15;
  });

  let colsHtml = '';
  chartData.forEach((d, idx) => {
    const colX = padX + idx * colW;
    const centerX = colX + colW / 2;

    const incH = Math.max(2, (d.income / maxVal) * (svgH - 45));
    const expH = Math.max(2, (d.expense / maxVal) * (svgH - 45));

    const incY = svgH - 26 - incH;
    const expY = svgH - 26 - expH;

    const bar1X = centerX - barW - 1;
    const bar2X = centerX + 1;
    const isSelected = d.ym && d.ym === currentYM;
    const clickAttr = d.ym ? `style="cursor: pointer;" onclick="window.setCompetency('${d.ym}')"` : '';

    colsHtml += `
      <g class="chart-col-group" ${clickAttr}
         onmouseenter="window.showFlowTooltip(event, '${d.fullLabel}', ${d.income}, ${d.expense})"
         onmousemove="window.positionChartTooltip(event)"
         onmouseleave="window.hideChartTooltip()">
        <!-- Hover highlight backdrop -->
        <rect class="chart-col-bg" x="${colX + 1}" y="12" width="${colW - 2}" height="${svgH - 36}" rx="4" fill="#fff" opacity="${isSelected ? '0.05' : '0'}" />
        
        <!-- Income Bar (Blue) -->
        <rect class="chart-bar-rect income" x="${bar1X}" y="${incY}" width="${barW}" height="${incH}" rx="2" fill="${isSelected ? '#3b82f6' : '#2563eb'}" />
        
        <!-- Expense Bar (Slate/Coral) -->
        <rect class="chart-bar-rect expense" x="${bar2X}" y="${expY}" width="${barW}" height="${expH}" rx="2" fill="${isSelected ? '#64748b' : '#475569'}" />
        
        <!-- Column Label -->
        <text x="${centerX}" y="${svgH - 8}" text-anchor="middle" font-size="10" font-weight="${isSelected ? '700' : '500'}" fill="${isSelected ? '#60a5fa' : 'var(--text-subtle)'}">${d.label}</text>
      </g>
    `;
  });

  box.innerHTML = `
    <svg viewBox="0 0 ${svgW} ${svgH}" width="100%" height="100%" style="overflow: visible; display: block;">
      <!-- Grid lines -->
      <line x1="16" y1="30" x2="${svgW - 16}" y2="30" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.6" />
      <line x1="16" y1="75" x2="${svgW - 16}" y2="75" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.6" />
      <line x1="16" y1="120" x2="${svgW - 16}" y2="120" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.6" />
      <line x1="16" y1="${svgH - 25}" x2="${svgW - 16}" y2="${svgH - 25}" stroke="var(--border-subtle)" />
      ${colsHtml}
    </svg>
  `;
}

function renderDonutChart() {
  const box = document.getElementById('dashboard-donut-svg-box');
  const legendBox = document.getElementById('dashboard-donut-legend');
  if (!box) return;

  const c = 2 * Math.PI * 50; // ≈ 314.16

  let items = [];

  if (currentDistributionType === 'entradas') {
    const inc = currentFinancialData ? Number(currentFinancialData.currentMonthIncome || 0) : 0;
    if (inc <= 0) {
      box.innerHTML = `
        <svg viewBox="0 0 140 140" width="100%" height="100%">
          <circle cx="70" cy="70" r="50" fill="transparent" stroke="var(--border-subtle)" stroke-width="14" stroke-dasharray="4 4" />
          <text x="70" y="66" text-anchor="middle" font-size="9" fill="var(--text-muted)">Entradas</text>
          <text x="70" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#38bdf8">R$ 0,00</text>
        </svg>
      `;
      if (legendBox) {
        legendBox.innerHTML = `
          <div class="donut-legend-item" style="color: var(--text-muted); font-size: 11px;">
            Nenhuma receita em ${getCompetencyParts(currentCompetency).monthName}.
          </div>
        `;
      }
      return;
    }

    const compPrefix = getCompetencyDatePrefix(currentCompetency);
    const isFiltered = currentResponsibleFilters && currentResponsibleFilters.length > 0;
    const monthIncomes = (currentTransactions || []).filter(t => t.type === 'INCOME' && (t.date || '').startsWith(compPrefix) && (!isFiltered || isResponsibleSelected(getTxResponsible(t))));
    const colorPalette = ['#38bdf8', '#34d399', '#818cf8', '#f472b6', '#fbbf24', '#a78bfa', '#2dd4bf'];
    items = monthIncomes.map((t, idx) => ({
      name: t.description,
      amount: Number(t.amount || 0),
      color: colorPalette[idx % colorPalette.length]
    }));
  } else {
    // Despesas Consolidadas:
    const isFiltered = currentResponsibleFilters && currentResponsibleFilters.length > 0;
    if (isFiltered) {
      const stats = currentFinancialData?.responsibleStats || {};
      let fixas = 0; let faturas = 0;
      currentResponsibleFilters.forEach(sel => {
        const k = Object.keys(stats).find(key => key.toLowerCase() === sel.toLowerCase());
        if (k && stats[k]) {
          fixas += (stats[k].expenses || 0);
          faturas += (stats[k].invoices || 0);
        }
      });
      items = [
        { name: 'Faturas de Cartão', amount: faturas, color: '#2563eb' },
        { name: 'Contas Fixas & Boletos', amount: fixas, color: '#3b82f6' }
      ].filter(i => i.amount > 0);
    } else {
      const compPrefix = getCompetencyDatePrefix(currentCompetency);
      const allBills = (currentFinancialData && currentFinancialData.bills) || [];
      const monthBills = allBills.filter(b => b.type === 'PAY' && (!b.dueDate || b.dueDate.startsWith(compPrefix)));

      let habitacao = 0, mercado = 0, utilidades = 0, outras = 0;
      monthBills.forEach(b => {
        const d = (b.description || '').toLowerCase();
        const amt = Number(b.amount || 0);
        if (d.includes('casa') || d.includes('terreno') || d.includes('aluguel') || d.includes('financiamento')) habitacao += amt;
        else if (d.includes('mercado') || d.includes('aliment')) mercado += amt;
        else if (d.includes('energia') || d.includes('luz') || d.includes('água') || d.includes('agua') || d.includes('net') || d.includes('internet') || d.includes('tim')) utilidades += amt;
        else outras += amt;
      });

      const nonCardTxs = (currentTransactions || []).filter(t => t.type === 'EXPENSE' && !t.isInstallment && (!t.cardId || t.paymentMethod !== 'CREDIT_CARD') && (t.date || '').startsWith(compPrefix));
      if (monthBills.length === 0 && nonCardTxs.length > 0) {
        nonCardTxs.forEach(t => {
          const d = `${t.description || ''} ${t.category || ''}`.toLowerCase();
          const amt = Number(t.amount || 0);
          if (d.includes('casa') || d.includes('terreno') || d.includes('aluguel') || d.includes('financiamento')) habitacao += amt;
          else if (d.includes('mercado') || d.includes('aliment')) mercado += amt;
          else if (d.includes('energia') || d.includes('luz') || d.includes('água') || d.includes('agua') || d.includes('net') || d.includes('internet') || d.includes('tim')) utilidades += amt;
          else outras += amt;
        });
      }

      const faturasAmt = Number(currentFinancialData?.totalInvoicesCurrent || 0);

      items = [
        { name: 'Faturas de Cartão', amount: faturasAmt, color: '#2563eb' },
        { name: 'Habitação (Casa/Terreno)', amount: habitacao, color: '#3b82f6' },
        { name: 'Mercado & Alimentação', amount: mercado, color: '#06b6d4' },
        { name: 'Utilidades (Luz/Água/Net)', amount: utilidades, color: '#10b981' },
        { name: 'Outras Despesas Fixas', amount: outras, color: '#8b5cf6' }
      ].filter(i => i.amount > 0);
    }
  }

  if (items.length === 0) {
    box.innerHTML = `
      <svg viewBox="0 0 140 140" width="100%" height="100%">
        <circle cx="70" cy="70" r="50" fill="transparent" stroke="var(--border-subtle)" stroke-width="14" stroke-dasharray="4 4" />
        <text x="70" y="66" text-anchor="middle" font-size="9" fill="var(--text-muted)">Saídas</text>
        <text x="70" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#94a3b8">R$ 0,00</text>
      </svg>
    `;
    if (legendBox) {
      legendBox.innerHTML = `
        <div class="donut-legend-item" style="color: var(--text-muted); font-size: 11px;">
          Nenhuma despesa em ${getCompetencyParts(currentCompetency).monthName}.
        </div>
      `;
    }
    return;
  }

  const total = items.reduce((s, i) => s + i.amount, 0) || 1;
  let accumulated = 0;

  let circlesHtml = '';
  items.forEach(item => {
    const pct = (item.amount / total) * 100;
    const dash = (item.amount / total) * c;
    const offset = -accumulated;
    accumulated += dash;

    circlesHtml += `
      <circle class="donut-slice" cx="70" cy="70" r="50"
              fill="transparent"
              stroke="${item.color}"
              stroke-width="16"
              stroke-dasharray="${dash} ${c - dash}"
              stroke-dashoffset="${offset}"
              onmouseenter="window.onDonutHover(event, '${item.name}', ${item.amount}, ${pct})"
              onmousemove="window.positionChartTooltip(event)"
              onmouseleave="window.onDonutLeave(${total})" />
    `;
  });

  box.innerHTML = `
    <svg viewBox="0 0 140 140" width="100%" height="100%" style="transform: rotate(-90deg); overflow: visible;">
      ${circlesHtml}
      <g style="transform: rotate(90deg); transform-origin: 70px 70px;">
        <text id="donut-center-lbl" x="70" y="65" text-anchor="middle" font-size="9" fill="var(--text-muted)">${currentDistributionType === 'entradas' ? 'Total Entradas' : 'Total Saídas'}</text>
        <text id="donut-center-val" x="70" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${formatCurrency(total)}</text>
      </g>
    </svg>
  `;

  if (legendBox) {
    legendBox.innerHTML = items.map(item => {
      const pct = ((item.amount / total) * 100).toFixed(0);
      return `
        <div class="donut-legend-item"
             onmouseenter="window.onDonutHover(event, '${item.name}', ${item.amount}, ${(item.amount / total) * 100})"
             onmousemove="window.positionChartTooltip(event)"
             onmouseleave="window.onDonutLeave(${total})">
          <span class="legend-color-dot" style="background: ${item.color};"></span>
          <span>${item.name} <strong style="color: #fff;">(${pct}%)</strong></span>
        </div>
      `;
    }).join('');
  }
}

window.onDonutHover = function (e, name, amount, pct) {
  const lbl = document.getElementById('donut-center-lbl');
  const val = document.getElementById('donut-center-val');
  if (lbl) lbl.textContent = name.length > 13 ? name.slice(0, 11) + '...' : name;
  if (val) val.textContent = formatCurrency(amount);
  window.showDonutTooltip(e, name, amount, pct);
};

window.onDonutLeave = function (total) {
  const lbl = document.getElementById('donut-center-lbl');
  const val = document.getElementById('donut-center-val');
  if (lbl) lbl.textContent = 'Total Saídas';
  if (val) val.textContent = formatCurrency(total);
  window.hideChartTooltip();
};

function renderDashboardMetasAndBudgets() {
  const metasBox = document.getElementById('dash-metas-list');
  const orcBox = document.getElementById('dash-orcamento-list');

  if (metasBox) {
    const goals = currentFinancialData?.goals || [];
    if (goals.length === 0) {
      metasBox.innerHTML = `
        <div style="font-size: 11px; color: var(--text-muted); padding: 14px 8px; text-align: center; border: 1px dashed var(--border-subtle); border-radius: 4px;">
          Nenhuma meta definida. <a href="#" onclick="window.openMetaModal(); return false;" style="color: var(--color-primary-light); text-decoration: underline;">+ Criar meta</a>
        </div>
      `;
    } else {
      metasBox.innerHTML = goals.slice(0, 3).map(g => {
        const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100)) : 0;
        const faltam = Math.max(0, g.targetAmount - g.currentAmount);
        return `
          <div class="progress-row-item"
               onmouseenter="window.showChartTooltip(event, '${escapeHtml(g.title)}', [
                 { label: 'Posição Atual', val: '${formatCurrency(g.currentAmount)}', color: '#38bdf8', cls: 'positive' },
                 { label: 'Meta Alvo', val: '${formatCurrency(g.targetAmount)}', color: '#94a3b8', cls: 'neutral' },
                 { label: 'Faltam para Meta', val: '${formatCurrency(faltam)}', color: '#fbbf24', cls: 'neutral' }
               ])"
               onmousemove="window.positionChartTooltip(event)"
               onmouseleave="window.hideChartTooltip()">
            <div class="progress-label-row">
              <span>${escapeHtml(g.title)}</span>
              <span class="progress-pct-badge">${pct}%</span>
            </div>
            <div class="progress-bar-track">
              <div class="progress-bar-fill" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  if (orcBox) {
    const budgets = currentFinancialData?.budgets || [];
    if (budgets.length === 0) {
      orcBox.innerHTML = `
        <div style="font-size: 11px; color: var(--text-muted); padding: 14px 8px; text-align: center; border: 1px dashed var(--border-subtle); border-radius: 4px;">
          Nenhum teto configurado. <a href="#" onclick="window.openBudgetModal(); return false;" style="color: var(--color-primary-light); text-decoration: underline;">+ Definir teto</a>
        </div>
      `;
    } else {
      orcBox.innerHTML = budgets.slice(0, 3).map(b => {
        const pct = b.monthlyLimit > 0 ? Math.min(100, Math.round((b.spentAmount / b.monthlyLimit) * 100)) : 0;
        const isWarn = pct >= 80;
        const disp = Math.max(0, b.monthlyLimit - b.spentAmount);
        return `
          <div class="progress-row-item"
               onmouseenter="window.showChartTooltip(event, 'Teto: ${escapeHtml(b.category)}', [
                 { label: 'Gasto Consumido', val: '${formatCurrency(b.spentAmount)}', color: '${isWarn ? '#f87171' : '#38bdf8'}', cls: '${isWarn ? 'negative' : 'positive'}' },
                 { label: 'Teto Mensal', val: '${formatCurrency(b.monthlyLimit)}', color: '#94a3b8', cls: 'neutral' },
                 { label: 'Saldo Disponível', val: '${formatCurrency(disp)}', color: '#34d399', cls: 'positive' }
               ])"
               onmousemove="window.positionChartTooltip(event)"
               onmouseleave="window.hideChartTooltip()">
            <div class="progress-label-row">
              <span>${escapeHtml(b.category)}</span>
              <span class="progress-pct-badge" style="${isWarn ? 'background: rgba(239, 68, 68, 0.2); color: #f87171;' : ''}">${pct}%</span>
            </div>
            <div class="progress-bar-track">
              <div class="progress-bar-fill" style="width: ${pct}%; background: ${isWarn ? 'linear-gradient(90deg, #f59e0b, #ef4444)' : 'var(--color-primary-gradient)'};"></div>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

function renderMetaTimelineChart() {
  const box = document.getElementById('meta-evolution-svg-box');
  if (!box) return;

  const goals = (currentFinancialData && currentFinancialData.goals) || [];
  if (goals.length === 0) {
    box.innerHTML = `
      <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--text-muted); font-size: 11px; gap: 6px; text-align: center; padding: 10px;">
        <span style="font-weight: 500;">Nenhuma meta estratégica cadastrada</span>
        <span style="font-size: 10px; color: var(--text-subtle);">Cadastre suas metas acima para acompanhar o gráfico de evolução patrimonial.</span>
      </div>
    `;
    return;
  }

  box.innerHTML = `
    <svg viewBox="0 0 450 160" width="100%" height="100%">
      <!-- Gridlines -->
      <line x1="30" y1="20" x2="430" y2="20" stroke="var(--border-subtle)" stroke-dasharray="2 2" />
      <line x1="30" y1="60" x2="430" y2="60" stroke="var(--border-subtle)" stroke-dasharray="2 2" />
      <line x1="30" y1="100" x2="430" y2="100" stroke="var(--border-subtle)" stroke-dasharray="2 2" />
      <line x1="30" y1="140" x2="430" y2="140" stroke="var(--border-subtle)" />

      <!-- Curve 1: Imobiliário (Cobalt) -->
      <path d="M 50 140 Q 150 70, 230 85 T 330 35 T 410 35" fill="none" stroke="#2563eb" stroke-width="2" />
      <circle cx="50" cy="140" r="3" fill="#2563eb" />
      <circle cx="150" cy="90" r="3" fill="#2563eb" />
      <circle cx="230" cy="85" r="3" fill="#2563eb" />
      <circle cx="330" cy="35" r="3" fill="#2563eb" />
      <circle cx="410" cy="35" r="3" fill="#2563eb" />

      <!-- Curve 2: Veículo (Slate) -->
      <path d="M 50 140 Q 140 50, 230 65 T 330 70 T 410 50" fill="none" stroke="#64748b" stroke-width="2" />
      <circle cx="140" cy="55" r="3" fill="#64748b" />
      <circle cx="230" cy="65" r="3" fill="#64748b" />
      <circle cx="330" cy="70" r="3" fill="#64748b" />
      <circle cx="410" cy="50" r="3" fill="#64748b" />

      <!-- Year Labels -->
      <text x="50" y="155" font-size="10" fill="var(--text-subtle)" text-anchor="middle">2021</text>
      <text x="140" y="155" font-size="10" fill="var(--text-subtle)" text-anchor="middle">2022</text>
      <text x="230" y="155" font-size="10" fill="var(--text-subtle)" text-anchor="middle">2023</text>
      <text x="330" y="155" font-size="10" fill="var(--text-subtle)" text-anchor="middle">2024</text>
      <text x="410" y="155" font-size="10" fill="var(--text-subtle)" text-anchor="middle">2025</text>
    </svg>
  `;
}

// ==========================================================================
// MODALS MANAGEMENT
// ==========================================================================
function initModals() {
  // New transaction modal trigger
  const btnOpenTx = document.getElementById('btn-open-tx-modal');
  if (btnOpenTx) btnOpenTx.addEventListener('click', openNewTxModal);

  // Type tabs in new tx modal
  let selectedTxType = 'EXPENSE';
  const typePills = document.querySelectorAll('.modal-tab-pill');
  const instCheck = document.getElementById('tx-modal-is-installment');
  const instBox = document.getElementById('tx-installment-details');
  const fixedCheck = document.getElementById('tx-modal-is-fixed');
  const fixedBox = document.getElementById('tx-fixed-details');
  const fixedMonthsIn = document.getElementById('tx-modal-fixed-months');
  const fixedCalcPreview = document.getElementById('tx-fixed-calc-preview');
  const catSelModal = document.getElementById('tx-modal-category');
  const dateInModal = document.getElementById('tx-modal-date');
  const txValIn = document.getElementById('tx-modal-val');
  const instCountIn = document.getElementById('tx-modal-installments-count');
  const instCalcPreview = document.getElementById('tx-installment-calc-preview');

  function updateInstallmentPreview() {
    if (!instCalcPreview || !txValIn || !instCountIn) return;
    const total = parseFloat(txValIn.value) || 0;
    const count = parseInt(instCountIn.value, 10) || 2;
    const perMonth = count > 0 ? (total / count) : 0;
    instCalcPreview.textContent = `Simulação: ${count}x de ${formatCurrency(perMonth)} (Total: ${formatCurrency(total)})`;
  }

  function updateFixedPreview() {
    if (!fixedCalcPreview || !fixedMonthsIn) return;
    const months = Math.min(120, Math.max(1, parseInt(fixedMonthsIn.value, 10) || 12));
    const fallbackYM = getConcreteMonthForCompetency(currentCompetency);
    const dateVal = dateInModal?.value || `${fallbackYM}-01`;
    const startYM = /^\d{4}-\d{2}/.test(dateVal) ? dateVal.slice(0, 7) : fallbackYM;
    const endYM = addMonthsYM(startYM, months - 1);
    const val = parseFloat(txValIn?.value) || 0;
    const valLabel = val > 0 ? ` (${formatCurrency(val)}/mês)` : '';
    fixedCalcPreview.textContent = months === 1
      ? `Será lançado apenas em ${getCompetencyLabel(startYM)}${valLabel}`
      : `Serão lançados ${months} meses: ${getCompetencyLabel(startYM)} até ${getCompetencyLabel(endYM)}${valLabel}`;
  }

  window.setFixedMonthsPreset = function (n) {
    if (fixedMonthsIn) {
      fixedMonthsIn.value = String(n);
      updateFixedPreview();
    }
  };

  function syncFixedBoxVisibility() {
    const active = Boolean(fixedCheck && fixedCheck.checked) && selectedTxType !== 'BALANCE';
    if (fixedBox) fixedBox.style.display = active ? 'block' : 'none';
    if (active) updateFixedPreview();
  }

  const methodSel = document.getElementById('tx-modal-method');
  const cardWrap = document.getElementById('tx-modal-card-wrap');
  const accountWrap = document.getElementById('tx-modal-account-wrap');
  const updateBalCheck = document.getElementById('tx-modal-update-balance');
  const isPaidCheck = document.getElementById('tx-modal-is-paid');

  function updateTxModalMethodState() {
    const isCc = (methodSel && methodSel.value === 'CREDIT_CARD') || (instCheck && instCheck.checked);
    if (cardWrap) cardWrap.style.display = isCc ? 'block' : 'none';
    if (accountWrap) accountWrap.style.display = isCc ? 'none' : 'block';
    if (isCc) {
      if (updateBalCheck) updateBalCheck.checked = false;
      if (isPaidCheck) isPaidCheck.checked = false;
    } else {
      if (updateBalCheck) updateBalCheck.checked = true;
      if (isPaidCheck) isPaidCheck.checked = true;
    }
  }

  if (methodSel) {
    methodSel.addEventListener('change', updateTxModalMethodState);
  }

  if (catSelModal) {
    catSelModal.addEventListener('change', () => {
      if (catSelModal.value === 'Conta Fixa') {
        if (fixedCheck) fixedCheck.checked = true;
        if (instCheck && instCheck.checked) {
          instCheck.checked = false;
          if (instBox) instBox.style.display = 'none';
        }
        if (fixedMonthsIn && (!fixedMonthsIn.value || parseInt(fixedMonthsIn.value, 10) < 1)) {
          fixedMonthsIn.value = '12';
        }
        syncFixedBoxVisibility();
      }
    });
  }

  if (fixedCheck) {
    fixedCheck.addEventListener('change', () => {
      if (fixedCheck.checked) {
        if (instCheck && instCheck.checked) {
          instCheck.checked = false;
          if (instBox) instBox.style.display = 'none';
          updateTxModalMethodState();
        }
        if (catSelModal && (catSelModal.value === 'Operacional' || catSelModal.value === 'Geral')) {
          catSelModal.value = 'Conta Fixa';
        }
        if (fixedMonthsIn && (!fixedMonthsIn.value || parseInt(fixedMonthsIn.value, 10) < 1)) {
          fixedMonthsIn.value = '12';
        }
      } else if (catSelModal && catSelModal.value === 'Conta Fixa') {
        catSelModal.value = 'Operacional';
      }
      syncFixedBoxVisibility();
    });
  }

  if (instCheck && instBox) {
    instCheck.addEventListener('change', () => {
      instBox.style.display = instCheck.checked ? 'block' : 'none';
      if (instCheck.checked) {
        if (methodSel) methodSel.value = 'CREDIT_CARD';
        if (fixedCheck) {
          fixedCheck.checked = false;
          syncFixedBoxVisibility();
        }
      }
      updateTxModalMethodState();
      if (instCheck.checked) {
        updateInstallmentPreview();
      }
    });
  }

  if (txValIn) {
    txValIn.addEventListener('input', updateInstallmentPreview);
    txValIn.addEventListener('input', updateFixedPreview);
  }
  if (instCountIn) instCountIn.addEventListener('input', updateInstallmentPreview);
  if (fixedMonthsIn) fixedMonthsIn.addEventListener('input', updateFixedPreview);
  if (dateInModal) dateInModal.addEventListener('change', updateFixedPreview);

  typePills.forEach(pill => {
    pill.addEventListener('click', (e) => {
      e.preventDefault();
      typePills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      selectedTxType = pill.getAttribute('data-txtype');

      const descInput = document.getElementById('tx-modal-desc');
      const valLabel = document.querySelector('#form-novo-lancamento div:first-child label');
      const instRow = document.getElementById('tx-modal-is-installment')?.closest('.form-checkbox-item');
      const fixedRow = document.getElementById('tx-modal-fixed-toggle-wrap');

      if (selectedTxType === 'BALANCE') {
        if (descInput) descInput.value = 'Ajuste Manual de Saldo';
        if (valLabel) valLabel.textContent = 'Novo Saldo em Conta (R$)';
        if (instRow) instRow.style.display = 'none';
        if (instBox) instBox.style.display = 'none';
        if (fixedRow) fixedRow.style.display = 'none';
        if (fixedBox) fixedBox.style.display = 'none';
      } else {
        if (descInput && descInput.value === 'Ajuste Manual de Saldo') descInput.value = '';
        if (valLabel) valLabel.textContent = 'Valor (R$)';
        if (instRow) instRow.style.display = 'inline-flex';
        if (fixedRow) fixedRow.style.display = 'inline-flex';
        if (instCheck && instCheck.checked && instBox) instBox.style.display = 'block';
        syncFixedBoxVisibility();
      }
    });
  });

  // Submit new transaction
  const formTx = document.getElementById('form-novo-lancamento');
  if (formTx) {
    formTx.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = parseFloat(document.getElementById('tx-modal-val').value) || 0;
      if (val <= 0) {
        window.showToast();
        document.getElementById('tx-modal-val')?.focus();
        return;
      }

      const desc = document.getElementById('tx-modal-desc').value.trim() || 'Lançamento';
      const category = document.getElementById('tx-modal-category').value;
      const method = document.getElementById('tx-modal-method').value;
      const resp = document.getElementById('tx-modal-responsible')?.value || 'Marcos';
      const dateVal = document.getElementById('tx-modal-date')?.value || new Date().toISOString().slice(0, 10);
      const dueVal = document.getElementById('tx-modal-due')?.value || null;
      let accountVal = document.getElementById('tx-modal-account')?.value || resp;
      const isPaid = document.getElementById('tx-modal-is-paid') ? document.getElementById('tx-modal-is-paid').checked : true;
      const isInstallment = document.getElementById('tx-modal-is-installment') ? document.getElementById('tx-modal-is-installment').checked : false;
      const installmentsCount = parseInt(document.getElementById('tx-modal-installments-count')?.value, 10) || 1;
      const isFixed = !isInstallment && ((fixedCheck && fixedCheck.checked) || category === 'Conta Fixa');
      const fixedMonths = isFixed ? Math.min(120, Math.max(1, parseInt(fixedMonthsIn?.value, 10) || 12)) : 1;
      const cardId = (method === 'CREDIT_CARD' || isInstallment) ? (document.getElementById('tx-modal-card-select')?.value || null) : null;
      const updateBal = document.getElementById('tx-modal-update-balance') ? document.getElementById('tx-modal-update-balance').checked : (method !== 'CREDIT_CARD');

      if ((method === 'CREDIT_CARD' || isInstallment) && !cardId) {
        window.showToast();
        return;
      }

      if (cardId && currentFinancialData?.cards) {
        const cObj = currentFinancialData.cards.find(c => c.id === cardId);
        if (cObj) accountVal = cObj.name;
      }

      try {
        const payload = {
          description: desc,
          amount: val,
          type: selectedTxType,
          category: category,
          paymentMethod: method,
          responsible: resp,
          date: dateVal,
          dueDate: dueVal,
          account: accountVal,
          isPaid: isPaid,
          isFixed: isFixed,
          fixedMonths: fixedMonths,
          isInstallment: isInstallment,
          installmentsCount: installmentsCount,
          cardId: cardId,
          updateBalance: updateBal
        };

        const res = await fetch('/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(r => r.json());

        if (res.success) {
          if (res.fixedMonthsCreated && res.fixedMonthsCreated > 1) {
            window.showToast();
          } else {
            window.showToast();
          }
          closeModal('modal-novo-lancamento');
          formTx.reset();
          if (instBox) instBox.style.display = 'none';
          if (fixedBox) fixedBox.style.display = 'none';
          if (fixedMonthsIn) fixedMonthsIn.value = '12';
          await refreshAllData();
        } else {
          window.showToast();
        }
      } catch (err) {
        console.error(err);
        window.showToast();
      }
    });
  }

  // Form: Novo Orçamento
  const formBudget = document.getElementById('form-novo-orcamento');
  if (formBudget) {
    formBudget.addEventListener('submit', async (e) => {
      e.preventDefault();
      const category = document.getElementById('orc-target').value;
      const limit = parseFloat(document.getElementById('orc-limit').value);
      try {
        const res = await fetch('/api/budgets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category, monthlyLimit: limit })
        }).then(r => r.json());
        if (res.success) {
          window.showToast();
          closeModal('modal-novo-orcamento');
          formBudget.reset();
          await refreshAllData();
        }
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Form: Nova Meta
  const formMeta = document.getElementById('form-nova-meta');
  if (formMeta) {
    formMeta.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('meta-name').value;
      const targetAmount = parseFloat(document.getElementById('meta-target').value);
      const currentAmount = parseFloat(document.getElementById('meta-current').value);
      const deadlineDate = document.getElementById('meta-deadline').value;
      try {
        const res = await fetch('/api/goals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, targetAmount, currentAmount, deadlineDate })
        }).then(r => r.json());
        if (res.success) {
          window.showToast();
          closeModal('modal-nova-meta');
          formMeta.reset();
          await refreshAllData();
        }
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Form: Configurações de Saldos
  const formBalances = document.getElementById('form-settings-balances');
  if (formBalances) {
    formBalances.addEventListener('submit', async (e) => {
      e.preventDefault();
      const balance = parseFloat(document.getElementById('settings-balance').value);
      const reserve = parseFloat(document.getElementById('settings-reserve').value);
      const invest = parseFloat(document.getElementById('settings-investments').value);
      try {
        const res = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accountBalance: balance,
            emergencyReserve: reserve,
            investmentsBalance: invest
          })
        }).then(r => r.json());
        if (res.success) {
          window.showToast();
          await refreshAllData();
        }
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Toggles de Alertas
  ['toggle-alert-due', 'toggle-alert-budget', 'toggle-alert-weekly'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', async () => {
        const payload = {};
        if (id === 'toggle-alert-due') payload.alertDueDates = el.checked;
        if (id === 'toggle-alert-budget') payload.alertBudgetLimit = el.checked;
        if (id === 'toggle-alert-weekly') payload.alertWeeklyReport = el.checked;
        try {
          await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          window.showToast('Preferência gravada', '✓');
        } catch (e) { console.error(e); }
      });
    }
  });

  // Filter pills in Lançamentos
  const filterPills = document.querySelectorAll('#tx-filter-pills-group .filter-pill');
  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.getAttribute('data-filter');
      renderFullTransactionsTable();
    });
  });

  const searchIn = document.getElementById('tx-search-input');
  if (searchIn) {
    searchIn.addEventListener('input', renderFullTransactionsTable);
  }

  // Card filter select
  const cardSel = document.getElementById('tx-filter-card');
  if (cardSel) {
    cardSel.addEventListener('change', () => {
      currentCardFilter = cardSel.value;
      renderFullTransactionsTable();
    });
  }

  // Category filter select
  const catSel = document.getElementById('tx-filter-category');
  if (catSel) {
    catSel.addEventListener('change', () => {
      currentCategoryFilter = catSel.value;
      renderFullTransactionsTable();
    });
  }

  // Period preset select
  const periodSel = document.getElementById('tx-filter-period-preset');
  if (periodSel) {
    periodSel.addEventListener('change', () => {
      applyPeriodPreset(periodSel.value);
      renderFullTransactionsTable();
    });
  }

  // Date range inputs (start / end)
  const dateStart = document.getElementById('tx-filter-date-start');
  if (dateStart) {
    dateStart.addEventListener('input', () => {
      currentStartDate = dateStart.value;
      renderFullTransactionsTable();
    });
  }
  const dateEnd = document.getElementById('tx-filter-date-end');
  if (dateEnd) {
    dateEnd.addEventListener('input', () => {
      currentEndDate = dateEnd.value;
      renderFullTransactionsTable();
    });
  }
}

window.clearAllTxFilters = function () {
  currentFilter = 'todos';
  currentCardFilter = 'all';
  currentCategoryFilter = 'all';
  currentPeriodPreset = 'all';
  currentStartDate = '';
  currentEndDate = '';
  currentResponsibleFilters = [];

  const filterPills = document.querySelectorAll('#tx-filter-pills-group .filter-pill');
  filterPills.forEach(p => {
    if (p.getAttribute('data-filter') === 'todos') p.classList.add('active');
    else p.classList.remove('active');
  });

  const cardSel = document.getElementById('tx-filter-card');
  if (cardSel) cardSel.value = 'all';

  const catSel = document.getElementById('tx-filter-category');
  if (catSel) catSel.value = 'all';

  const periodSel = document.getElementById('tx-filter-period-preset');
  if (periodSel) periodSel.value = 'all';

  const customDates = document.getElementById('tx-filter-custom-dates');
  if (customDates) customDates.style.display = 'none';

  const dateStart = document.getElementById('tx-filter-date-start');
  if (dateStart) dateStart.value = '';

  const dateEnd = document.getElementById('tx-filter-date-end');
  if (dateEnd) dateEnd.value = '';

  const searchIn = document.getElementById('tx-search-input');
  if (searchIn) searchIn.value = '';

  populateResponsibleDropdowns();
  updateResponsibleDashboardMetrics();
  updateResponsibleFilterBanners();
  renderFullTransactionsTable();
  window.showToast();
};

window.openNewTxModal = function () {
  const m = document.getElementById('modal-novo-lancamento');
  if (!m) return;

  m.classList.add('open');

  // Populate credit cards dropdown
  const cardSel = document.getElementById('tx-modal-card-select');
  if (cardSel && currentFinancialData?.cards) {
    cardSel.innerHTML = '<option value="">Selecione o cartão...</option>' +
      currentFinancialData.cards.map(c => `<option value="${c.id}">${c.name} (Final ${c.last4 || '****'})</option>`).join('');
  }

  // Set default date
  const dateIn = document.getElementById('tx-modal-date');
  if (dateIn && !dateIn.value) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const concreteYM = getConcreteMonthForCompetency(currentCompetency);
    dateIn.value = todayStr.startsWith(concreteYM) ? todayStr : `${concreteYM}-01`;
  }

  // Reset inputs
  const valIn = document.getElementById('tx-modal-val');
  if (valIn) {
    valIn.value = '';
    setTimeout(() => {
      valIn.focus();
    }, 80);
  }

  const descIn = document.getElementById('tx-modal-desc');
  if (descIn) descIn.value = '';

  const catIn = document.getElementById('tx-modal-category');
  if (catIn) catIn.value = 'Operacional';

  const methodSel = document.getElementById('tx-modal-method');
  if (methodSel) methodSel.value = 'DEBIT';

  const cardWrap = document.getElementById('tx-modal-card-wrap');
  if (cardWrap) cardWrap.style.display = 'none';

  const accountWrap = document.getElementById('tx-modal-account-wrap');
  if (accountWrap) accountWrap.style.display = 'block';

  const instCheck = document.getElementById('tx-modal-is-installment');
  if (instCheck) instCheck.checked = false;

  const instBox = document.getElementById('tx-installment-details');
  if (instBox) instBox.style.display = 'none';

  const fixedCheck = document.getElementById('tx-modal-is-fixed');
  if (fixedCheck) fixedCheck.checked = false;

  const fixedBox = document.getElementById('tx-fixed-details');
  if (fixedBox) fixedBox.style.display = 'none';

  const fixedMonthsIn = document.getElementById('tx-modal-fixed-months');
  if (fixedMonthsIn) fixedMonthsIn.value = '12';

  const paidCheck = document.getElementById('tx-modal-is-paid');
  if (paidCheck) paidCheck.checked = true;

  const updateBal = document.getElementById('tx-modal-update-balance');
  if (updateBal) updateBal.checked = true;

  // Reset tabs to EXPENSE
  const expTab = document.querySelector('.modal-tab-pill[data-txtype="EXPENSE"]');
  if (expTab) expTab.click();
};

// Modal: Ajustar Saldo em Conta
window.openBalanceModal = function () {
  const m = document.getElementById('modal-ajustar-saldo');
  if (m) {
    m.classList.add('open');
    const input = document.getElementById('manual-balance-val');
    if (input) {
      input.value = (currentFinancialData?.accountBalance != null ? currentFinancialData.accountBalance : 0);
      input.focus();
      input.select();
    }
  }
};

const formAdjustBalance = document.getElementById('form-ajustar-saldo');
if (formAdjustBalance) {
  formAdjustBalance.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newBal = parseFloat(document.getElementById('manual-balance-val').value) || 0;
    try {
      const res = await fetch('/api/financial/balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balance: newBal })
      }).then(r => r.json());

      if (res.success) {
        window.showToast();
        closeModal('modal-ajustar-saldo');
        await refreshAllData();
      }
    } catch (err) {
      console.error(err);
      window.showToast();
    }
  });
}

// Modal: Editar Lançamento
window.openEditTxModal = function (id) {
  const tx = (currentTransactions || []).find(t => t.id === id);
  if (!tx) return;

  const m = document.getElementById('modal-editar-lancamento');
  if (!m) return;

  document.getElementById('edit-tx-id').value = tx.id;
  document.getElementById('edit-tx-val').value = tx.amount;
  document.getElementById('edit-tx-desc').value = tx.description || '';
  document.getElementById('edit-tx-type').value = tx.type || 'EXPENSE';
  document.getElementById('edit-tx-category').value = tx.category || 'Geral';
  document.getElementById('edit-tx-responsible').value = getTxResponsible(tx);
  document.getElementById('edit-tx-method').value = tx.paymentMethod || 'PIX';
  document.getElementById('edit-tx-is-paid').value = (tx.isPaid !== false).toString();

  const d = tx.date ? tx.date.slice(0, 10) : '';
  document.getElementById('edit-tx-date').value = d;

  const editCardSel = document.getElementById('edit-tx-card-select');
  const editCardWrap = document.getElementById('edit-tx-card-wrap');
  if (editCardSel && currentFinancialData && currentFinancialData.cards) {
    editCardSel.innerHTML = '<option value="">Sem cartão vinculado...</option>' +
      currentFinancialData.cards.map(c => `<option value="${c.id}">${c.name} (Final ${c.last4 || '****'})</option>`).join('');
    editCardSel.value = tx.cardId || tx.card_id || '';
  }

  const isCard = (tx.paymentMethod === 'CREDIT_CARD' || !!tx.cardId || !!tx.card_id);
  if (editCardWrap) {
    editCardWrap.style.display = isCard ? 'block' : 'none';
  }

  m.classList.add('open');
};

const editMethodSel = document.getElementById('edit-tx-method');
if (editMethodSel) {
  editMethodSel.addEventListener('change', () => {
    const editCardWrap = document.getElementById('edit-tx-card-wrap');
    if (editCardWrap) {
      editCardWrap.style.display = editMethodSel.value === 'CREDIT_CARD' ? 'block' : 'none';
    }
  });
}

const formEditTx = document.getElementById('form-editar-lancamento');
if (formEditTx) {
  formEditTx.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-tx-id').value;
    const amount = parseFloat(document.getElementById('edit-tx-val').value);
    const description = document.getElementById('edit-tx-desc').value;
    const type = document.getElementById('edit-tx-type').value;
    const category = document.getElementById('edit-tx-category').value;
    const responsible = document.getElementById('edit-tx-responsible').value;
    const paymentMethod = document.getElementById('edit-tx-method').value;
    const isPaid = document.getElementById('edit-tx-is-paid').value === 'true';
    const date = document.getElementById('edit-tx-date').value;
    const cardId = paymentMethod === 'CREDIT_CARD' ? (document.getElementById('edit-tx-card-select')?.value || null) : null;

    try {
      const payload = {
        amount,
        description,
        type,
        category,
        responsible,
        paymentMethod,
        cardId,
        isPaid,
        date
      };
      if (cardId && currentFinancialData?.cards) {
        const cObj = currentFinancialData.cards.find(c => c.id === cardId);
        if (cObj) payload.account = cObj.name;
      }

      const res = await fetch(`/api/transactions/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(r => r.json());

      if (res.success) {
        window.showToast();
        closeModal('modal-editar-lancamento');
        await refreshAllData();
      }
    } catch (err) {
      console.error(err);
      window.showToast();
    }
  });
}

// ==========================================================================
// MODAL: EDITAR / EXCLUIR PARCELAMENTO (PARCELA PREVISTA)
// ==========================================================================
function updateEditInstallmentPreview() {
  const previewEl = document.getElementById('edit-inst-preview');
  if (!previewEl) return;
  const amount = parseFloat(document.getElementById('edit-inst-amount')?.value) || 0;
  const count = parseInt(document.getElementById('edit-inst-total-count')?.value, 10) || 1;
  const startMonth = document.getElementById('edit-inst-start-month')?.value || getConcreteMonthForCompetency(currentCompetency);
  const total = amount * count;
  const endMonth = /^\d{4}-\d{2}$/.test(startMonth) ? addMonthsYM(startMonth, Math.max(0, count - 1)) : '';
  const endLabel = endMonth ? ` • Quitação em ${getCompetencyLabel(endMonth)}` : '';
  previewEl.textContent = `${count}x de ${formatCurrency(amount)} • Total: ${formatCurrency(total)}${endLabel}`;
}

['edit-inst-amount', 'edit-inst-total-count', 'edit-inst-start-month'].forEach(elId => {
  const el = document.getElementById(elId);
  if (el) el.addEventListener('input', updateEditInstallmentPreview);
});

window.openEditInstallmentModal = function (installmentId) {
  const installments = currentProjectionData?.installments || [];
  const inst = installments.find(i => i.id === installmentId);
  if (!inst) {
    window.showToast();
    return;
  }

  const m = document.getElementById('modal-editar-parcelamento');
  if (!m) return;

  const resp = (inst.responsible || 'Marcos').trim();
  const escapeRegExp = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let cleanDesc = (inst.description || '').trim();
  if (resp) {
    cleanDesc = cleanDesc.replace(new RegExp(`\\s*\\(${escapeRegExp(resp)}\\)\\s*$`, 'i'), '').trim();
  }

  document.getElementById('edit-inst-id').value = inst.id;
  document.getElementById('edit-inst-desc').value = cleanDesc || inst.description || '';
  document.getElementById('edit-inst-amount').value = Number(inst.installmentAmount || 0);
  document.getElementById('edit-inst-total-count').value = parseInt(inst.totalInstallments, 10) || 1;
  document.getElementById('edit-inst-start-month').value = inst.startMonth || getConcreteMonthForCompetency(currentCompetency);

  // Populate cards dropdown
  const cardSel = document.getElementById('edit-inst-card');
  if (cardSel) {
    const cards = currentFinancialData?.cards || [];
    cardSel.innerHTML = '<option value="">Selecione o cartão...</option>' +
      cards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (Final ${escapeHtml(c.last4 || '****')})</option>`).join('');
    cardSel.value = inst.cardId || '';
  }

  // Ensure responsible option exists and select it
  const respSel = document.getElementById('edit-inst-responsible');
  if (respSel) {
    const knownResps = new Set(Array.from(respSel.options).map(o => o.value));
    (currentFinancialData?.responsibles || []).forEach(r => {
      if (r && !knownResps.has(r)) {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = r;
        respSel.appendChild(opt);
        knownResps.add(r);
      }
    });
    if (resp && !knownResps.has(resp)) {
      const opt = document.createElement('option');
      opt.value = resp;
      opt.textContent = resp;
      respSel.appendChild(opt);
    }
    respSel.value = resp;
  }

  // Ensure category option exists and select it
  const catSel = document.getElementById('edit-inst-category');
  if (catSel) {
    const catVal = (inst.category || 'Compras Parceladas').trim();
    const hasCat = Array.from(catSel.options).some(o => o.value === catVal);
    if (catVal && !hasCat) {
      const opt = document.createElement('option');
      opt.value = catVal;
      opt.textContent = catVal;
      catSel.appendChild(opt);
    }
    catSel.value = catVal;
  }

  updateEditInstallmentPreview();
  m.classList.add('open');
};

const formEditInst = document.getElementById('form-editar-parcelamento');
if (formEditInst) {
  formEditInst.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-inst-id').value;
    const description = document.getElementById('edit-inst-desc').value.trim();
    const installmentAmount = parseFloat(document.getElementById('edit-inst-amount').value);
    const totalInstallments = parseInt(document.getElementById('edit-inst-total-count').value, 10);
    const startMonth = document.getElementById('edit-inst-start-month').value;
    const responsible = document.getElementById('edit-inst-responsible').value;
    const cardId = document.getElementById('edit-inst-card').value;
    const category = document.getElementById('edit-inst-category').value;

    if (!description || isNaN(installmentAmount) || installmentAmount <= 0 || isNaN(totalInstallments) || totalInstallments < 1) {
      window.showToast();
      return;
    }

    try {
      const res = await fetch(`/api/installments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description,
          installmentAmount,
          totalInstallments,
          startMonth,
          responsible,
          cardId,
          category
        })
      }).then(r => r.json());

      if (res.success) {
        window.showToast();
        closeModal('modal-editar-parcelamento');
        await refreshAllData();
      } else {
        window.showToast();
      }
    } catch (err) {
      console.error(err);
      window.showToast();
    }
  });
}

window.deleteInstallment = async function (id) {
  if (!id) return;
  if (!confirm('Deseja realmente excluir este parcelamento inteiro? Todas as parcelas vinculadas (atuais e futuras) serão removidas.')) return;
  try {
    const res = await fetch(`/api/installments/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast();
      closeModal('modal-editar-parcelamento');
      await refreshAllData();
    } else {
      window.showToast();
    }
  } catch (err) {
    console.error(err);
    window.showToast();
  }
};

window.deleteInstallmentFromModal = async function () {
  const id = document.getElementById('edit-inst-id')?.value;
  if (id) await window.deleteInstallment(id);
};

window.openBudgetModal = function () {
  const m = document.getElementById('modal-novo-orcamento');
  if (m) m.classList.add('open');
};

window.openMetaModal = function () {
  const m = document.getElementById('modal-nova-meta');
  if (m) m.classList.add('open');
};

window.closeModal = function (id) {
  const m = document.getElementById(id);
  if (m) m.classList.remove('open');
};

// ==========================================================================
// CARDS MODALS CONTROLS (NOVO & EDITAR)
// ==========================================================================
window.openNewCardModal = function () {
  const m = document.getElementById('modal-novo-cartao');
  if (m) {
    document.getElementById('form-novo-cartao')?.reset();
    m.classList.add('open');
  }
};

window.openEditCardModal = function (cardId) {
  const cards = (currentFinancialData && currentFinancialData.cards) || [];
  const card = cards.find(c => c.id === cardId);
  if (!card) return;

  const m = document.getElementById('modal-editar-cartao');
  if (!m) return;

  document.getElementById('edit-card-id').value = card.id;
  document.getElementById('edit-card-name').value = card.name || '';
  document.getElementById('edit-card-brand').value = card.brand || 'Mastercard';
  document.getElementById('edit-card-last4').value = card.last4 || '';
  document.getElementById('edit-card-limit').value = card.limitTotal || 0;
  document.getElementById('edit-card-closing').value = card.closingDay || 20;
  document.getElementById('edit-card-due').value = card.dueDay || 28;
  document.getElementById('edit-card-color').value = card.color || 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)';

  m.classList.add('open');
};

window.deleteCardFromModal = async function () {
  const id = document.getElementById('edit-card-id').value;
  if (!id) return;
  if (!confirm('Deseja realmente remover este cartão? Os lançamentos vinculados permanecerão no histórico.')) return;

  try {
    const res = await fetch(`/api/cards/${id}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast();
      closeModal('modal-editar-cartao');
      await refreshAllData();
    } else {
      window.showToast();
    }
  } catch (err) {
    console.error(err);
    window.showToast();
  }
};

const formNovoCartao = document.getElementById('form-novo-cartao');
if (formNovoCartao) {
  formNovoCartao.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('new-card-name').value.trim();
    const brand = document.getElementById('new-card-brand').value;
    const last4 = document.getElementById('new-card-last4').value.trim();
    const limitTotal = parseFloat(document.getElementById('new-card-limit').value) || 0;
    const closingDay = parseInt(document.getElementById('new-card-closing').value, 10) || 1;
    const dueDay = parseInt(document.getElementById('new-card-due').value, 10) || 1;
    const color = document.getElementById('new-card-color').value;

    try {
      const res = await fetch('/api/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, brand, last4, limitTotal, closingDay, dueDay, color })
      }).then(r => r.json());

      if (res.success) {
        window.showToast();
        closeModal('modal-novo-cartao');
        await refreshAllData();
      } else {
        window.showToast();
      }
    } catch (err) {
      console.error(err);
      window.showToast();
    }
  });
}

const formEditarCartao = document.getElementById('form-editar-cartao');
if (formEditarCartao) {
  formEditarCartao.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-card-id').value;
    const name = document.getElementById('edit-card-name').value.trim();
    const brand = document.getElementById('edit-card-brand').value;
    const last4 = document.getElementById('edit-card-last4').value.trim();
    const limitTotal = parseFloat(document.getElementById('edit-card-limit').value) || 0;
    const closingDay = parseInt(document.getElementById('edit-card-closing').value, 10) || 1;
    const dueDay = parseInt(document.getElementById('edit-card-due').value, 10) || 1;
    const color = document.getElementById('edit-card-color').value;

    try {
      const res = await fetch(`/api/cards/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, brand, last4, limitTotal, closingDay, dueDay, color })
      }).then(r => r.json());

      if (res.success) {
        window.showToast();
        closeModal('modal-editar-cartao');
        await refreshAllData();
      } else {
        window.showToast();
      }
    } catch (err) {
      console.error(err);
      window.showToast();
    }
  });
}

// ==========================================================================
// WHATSAPP CONTROLS & CHAT SIMULATOR
// ==========================================================================
function initWhatsAppQRControls() {
  const btnConnect = document.getElementById('btn-whatsapp-connect');
  const btnLogout = document.getElementById('btn-whatsapp-logout');

  if (btnConnect) {
    btnConnect.addEventListener('click', async () => {
      btnConnect.disabled = true;
      btnConnect.textContent = 'Gerando QR Code...';
      try {
        const res = await fetch('/api/whatsapp/connect', { method: 'POST' }).then(r => r.json());
        if (res.success) {
          window.showToast();
          startQRPolling();
        }
      } catch (err) {
        console.error(err);
      } finally {
        btnConnect.disabled = false;
        btnConnect.textContent = 'Gerar QR Code';
      }
    });
  }

  if (btnLogout) {
    btnLogout.addEventListener('click', async () => {
      await fetch('/api/whatsapp/logout', { method: 'POST' });
      window.showToast();
      await checkWhatsAppStatus();
    });
  }
}

let qrPollInterval = null;
function startQRPolling() {
  if (qrPollInterval) clearInterval(qrPollInterval);
  qrPollInterval = setInterval(async () => {
    await checkWhatsAppStatus();
    if (currentWhatsAppStatus.status === 'CONNECTED') {
      clearInterval(qrPollInterval);
    }
  }, 2000);
}

async function checkWhatsAppStatus() {
  try {
    const res = await fetch('/api/whatsapp/status').then(r => r.json());
    if (res.success) {
      currentWhatsAppStatus = res;
      renderWhatsAppStatusUI();
    }
  } catch (err) {
    console.error(err);
  }
}

function renderWhatsAppStatusUI() {
  const badge = document.getElementById('wa-connection-badge');
  const qrBox = document.getElementById('wa-qrcode-box');
  const connBox = document.getElementById('wa-connected-box');
  const phoneDisplay = document.getElementById('wa-connected-phone-display');
  const btnConnect = document.getElementById('btn-whatsapp-connect');
  const btnLogout = document.getElementById('btn-whatsapp-logout');

  if (currentWhatsAppStatus.status === 'CONNECTED') {
    if (badge) {
      badge.textContent = '● Conectado 24/7';
      badge.style.background = 'var(--color-success-bg)';
      badge.style.color = 'var(--color-success-text)';
    }
    if (qrBox) qrBox.style.display = 'none';
    if (connBox) connBox.style.display = 'flex';
    if (phoneDisplay) phoneDisplay.textContent = currentWhatsAppStatus.connectedPhone || 'WhatsApp Ativo';
    if (btnConnect) btnConnect.style.display = 'none';
    if (btnLogout) btnLogout.style.display = 'block';
  } else if (currentWhatsAppStatus.qrCodeDataUrl) {
    if (badge) {
      badge.textContent = 'Aguardando Leitura...';
      badge.style.background = 'var(--color-warning-bg)';
      badge.style.color = 'var(--color-warning-text)';
    }
    if (qrBox) {
      qrBox.style.display = 'block';
      qrBox.innerHTML = `
        <img src="${currentWhatsAppStatus.qrCodeDataUrl}" alt="QR Code WhatsApp" style="width: 220px; height: 220px; border-radius: 12px; background: #fff; padding: 10px; box-shadow: 0 4px 20px rgba(0,0,0,0.4);" />
        <p style="font-size: 11px; color: var(--text-muted); margin-top: 8px;">Aponte o WhatsApp > Aparelhos Conectados</p>
      `;
    }
    if (connBox) connBox.style.display = 'none';
    if (btnLogout) btnLogout.style.display = 'none';
  } else {
    if (badge) {
      badge.textContent = '○ Desconectado';
      badge.style.background = 'transparent';
      badge.style.color = 'var(--text-muted)';
    }
    if (connBox) connBox.style.display = 'none';
    if (btnConnect) btnConnect.style.display = 'block';
    if (btnLogout) btnLogout.style.display = 'none';
  }
}

// Chat Simulator Input
function initChatInput() {
  const input = document.getElementById('chat-input');
  const btnSend = document.getElementById('chat-send-btn');

  async function sendMsg() {
    if (!input || !input.value.trim()) return;
    const text = input.value.trim();
    input.value = '';

    appendChatMessage({ sender: 'user', text, timestamp: new Date().toISOString() });

    try {
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text })
      }).then(r => r.json());

      if (res.success && res.reply) {
        appendChatMessage({ sender: 'assistant', text: res.reply, timestamp: new Date().toISOString() });
        await refreshAllData();
      }
    } catch (err) {
      console.error(err);
    }
  }

  if (btnSend) btnSend.addEventListener('click', sendMsg);
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendMsg();
    });
  }
}

const renderedMessageIds = new Set();

function appendChatMessage(msg) {
  const box = document.getElementById('chat-messages-area');
  if (!box || !msg || !msg.text) return;

  const msgKey = msg.id || (msg.sender + ':' + (msg.text || '').trim());
  if (renderedMessageIds.has(msgKey)) return;
  renderedMessageIds.add(msgKey);
  if (renderedMessageIds.size > 300) {
    const first = renderedMessageIds.values().next().value;
    renderedMessageIds.delete(first);
  }

  const isUser = msg.sender === 'user';
  const el = document.createElement('div');
  el.style.cssText = `
    display: flex;
    justify-content: ${isUser ? 'flex-end' : 'flex-start'};
    margin-bottom: 8px;
  `;
  el.innerHTML = `
    <div style="
      max-width: 80%;
      background: ${isUser ? 'var(--color-primary-gradient)' : 'var(--bg-card-secondary)'};
      border: 1px solid ${isUser ? 'transparent' : 'var(--border-subtle)'};
      color: #fff;
      padding: 10px 14px;
      border-radius: 14px;
      font-size: 13px;
      line-height: 1.4;
      white-space: pre-wrap;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    ">${escapeHtml(msg.text)}</div>
  `;
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
}

function renderChatMessages() {
  const box = document.getElementById('chat-messages-area');
  if (!box) return;
  box.innerHTML = '';
  (currentChatMessages || []).forEach(appendChatMessage);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ==========================================================================
// AUTHENTICATION SYSTEM (LOGIN, LOGOUT, CHANGE PASSWORD)
// ==========================================================================

function getStoredAuthSession() {
  try {
    const rawLocal = localStorage.getItem('lancei_auth_session');
    if (rawLocal) return JSON.parse(rawLocal);
    const rawSession = sessionStorage.getItem('lancei_auth_session');
    if (rawSession) return JSON.parse(rawSession);
  } catch (e) {
    console.error('Error reading auth session:', e);
  }
  return null;
}

function updateAuthUserProfile(user) {
  if (!user) return;
  const displayName = user.name || 'Marques';
  const initial = displayName.charAt(0).toUpperCase();

  // Topbar
  const nameEl = document.getElementById('user-display-name');
  const avatarEl = document.getElementById('user-avatar-circle');
  if (nameEl) nameEl.textContent = displayName;
  if (avatarEl) avatarEl.textContent = initial;

  // Preferences Card Header
  const profName = document.getElementById('profile-display-name');
  const profAvatar = document.getElementById('profile-avatar-large');
  if (profName) profName.textContent = displayName;
  if (profAvatar) profAvatar.textContent = initial;

  // Preferences Form Fields
  const inputName = document.getElementById('user-info-name');
  const inputEmail = document.getElementById('user-info-email');
  const inputUser = document.getElementById('user-info-username');
  const inputPhone = document.getElementById('user-info-phone');
  const inputRole = document.getElementById('user-info-role');

  if (inputName && user.name && document.activeElement !== inputName) inputName.value = user.name;
  if (inputEmail && user.email && document.activeElement !== inputEmail) inputEmail.value = user.email;
  if (inputUser && user.username && document.activeElement !== inputUser) inputUser.value = user.username;
  if (inputPhone && user.phone !== undefined && document.activeElement !== inputPhone) inputPhone.value = user.phone;
  if (inputRole && user.role && document.activeElement !== inputRole) inputRole.value = user.role;
}

async function loadUserProfile() {
  try {
    const res = await fetch('/api/user/profile');
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.profile) {
        updateAuthUserProfile(data.profile);
      }
    }
  } catch (err) {
    console.error('Failed to load user profile:', err);
  }
}

function initAuthSystem() {
  const overlay = document.getElementById('login-screen-overlay');
  const formLogin = document.getElementById('form-login');
  const errorAlert = document.getElementById('login-error-alert');
  const btnTogglePass = document.getElementById('btn-toggle-login-pass');
  const passInput = document.getElementById('login-password');
  const usernameInput = document.getElementById('login-username');
  const rememberCheckbox = document.getElementById('login-remember');
  const btnSubmit = document.getElementById('btn-submit-login');
  const btnLogout = document.getElementById('btn-sidebar-logout');
  const formChangePass = document.getElementById('form-settings-password');

  // Check existing session
  const currentSession = getStoredAuthSession();
  if (currentSession && overlay) {
    overlay.classList.add('hidden');
    overlay.style.display = 'none';
    updateAuthUserProfile(currentSession);
  } else if (overlay) {
    overlay.classList.remove('hidden');
    overlay.style.display = 'flex';
    if (usernameInput && !usernameInput.value) {
      usernameInput.value = 'admin';
    }
    if (passInput && !passInput.value) {
      passInput.value = '123456';
    }
  }

  // Clickable badge for instant auto-fill and submit
  const btnAutofill = document.getElementById('btn-autofill-login');
  if (btnAutofill) {
    btnAutofill.addEventListener('click', () => {
      if (usernameInput) usernameInput.value = 'admin';
      if (passInput) passInput.value = '123456';
      if (formLogin) {
        if (typeof formLogin.requestSubmit === 'function') {
          formLogin.requestSubmit();
        } else {
          formLogin.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        }
      }
    });
  }

  // Toggle Password Visibility
  if (btnTogglePass && passInput) {
    btnTogglePass.addEventListener('click', (e) => {
      e.preventDefault();
      const isPassword = passInput.type === 'password';
      passInput.type = isPassword ? 'text' : 'password';
      btnTogglePass.innerHTML = isPassword
        ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
        : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
    });
  }

  // Handle Login Form Submit
  if (formLogin) {
    formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = usernameInput ? usernameInput.value.trim() : '';
      const password = passInput ? passInput.value : '';

      if (!username || !password) {
        if (errorAlert) {
          errorAlert.textContent = 'Por favor, informe o usuário e a senha.';
          errorAlert.style.display = 'block';
        }
        return;
      }

      // Loading state
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = `<span>Autenticando...</span>`;
      }
      if (errorAlert) {
        errorAlert.style.display = 'none';
      }

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json();

        if (res.ok && data.success) {
          const userSession = data.user || { username, name: 'Marcos' };

          if (rememberCheckbox && rememberCheckbox.checked) {
            localStorage.setItem('lancei_auth_session', JSON.stringify(userSession));
          } else {
            sessionStorage.setItem('lancei_auth_session', JSON.stringify(userSession));
          }

          updateAuthUserProfile(userSession);

          if (overlay) {
            overlay.classList.add('hidden');
            setTimeout(() => {
              overlay.style.display = 'none';
            }, 300);
          }

          if (passInput) passInput.value = '';

          // Refresh data on fresh login
          refreshAllData();
          checkWhatsAppStatus();

          window.showToast(`Bem-vindo, ${userSession.name || 'Marcos'}!`, '✓');
        } else {
          if (errorAlert) {
            errorAlert.textContent = data.message || data.error || 'Credenciais inválidas. Verifique seu login e senha.';
            errorAlert.style.display = 'block';
            errorAlert.style.animation = 'none';
            errorAlert.offsetHeight; // force reflow
            errorAlert.style.animation = 'shake 0.4s ease';
          }
        }
      } catch (err) {
        console.error('Login error:', err);
        if (errorAlert) {
          errorAlert.textContent = 'Erro ao conectar ao servidor. Verifique a conexão.';
          errorAlert.style.display = 'block';
        }
      } finally {
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.innerHTML = `<span>Entrar no Sistema</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`;
        }
      }
    });
  }

  // Handle Logout
  if (btnLogout) {
    btnLogout.addEventListener('click', (e) => {
      e.preventDefault();
      localStorage.removeItem('lancei_auth_session');
      sessionStorage.removeItem('lancei_auth_session');
      if (passInput) passInput.value = '';
      if (errorAlert) errorAlert.style.display = 'none';
      if (overlay) {
        overlay.classList.remove('hidden');
        if (usernameInput) {
          setTimeout(() => usernameInput.focus(), 150);
        }
      }
      window.showToast();
    });
  }

  // Handle Preferences Change Password
  if (formChangePass) {
    formChangePass.addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldPass = document.getElementById('settings-old-pass')?.value;
      const newPass = document.getElementById('settings-new-pass')?.value;
      const confirmPass = document.getElementById('settings-confirm-pass')?.value;
      const btnSave = document.getElementById('btn-save-new-password');

      if (!oldPass || !newPass || !confirmPass) {
        window.showToast();
        return;
      }

      if (newPass !== confirmPass) {
        window.showToast();
        return;
      }

      if (newPass.length < 4) {
        window.showToast();
        return;
      }

      if (btnSave) {
        btnSave.disabled = true;
        btnSave.textContent = 'Atualizando...';
      }

      try {
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentPassword: oldPass, newPassword: newPass })
        });
        const data = await res.json();

        if (res.ok && data.success) {
          window.showToast('Senha atualizada com sucesso!', '✓');
          formChangePass.reset();
        } else {
          window.showToast(data.message || data.error || 'Erro ao atualizar senha.', '✕');
        }
      } catch (err) {
        console.error('Change password error:', err);
        window.showToast('Erro de comunicação com o servidor.', '✕');
      } finally {
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = 'Redefinir Senha';
        }
      }
    });
  }

  // Handle Preferences Save User Profile
  const formUserProfile = document.getElementById('form-user-profile');
  if (formUserProfile) {
    formUserProfile.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('user-info-name')?.value;
      const email = document.getElementById('user-info-email')?.value;
      const username = document.getElementById('user-info-username')?.value;
      const phone = document.getElementById('user-info-phone')?.value;
      const role = document.getElementById('user-info-role')?.value;
      const btnSave = document.getElementById('btn-save-user-profile');

      if (!name || !email || !username) {
        window.showToast('Preencha os campos obrigatórios (Nome, E-mail e Usuário).');
        return;
      }

      if (btnSave) {
        btnSave.disabled = true;
        btnSave.textContent = 'Salvando...';
      }

      try {
        const res = await fetch('/api/user/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, username, phone, role })
        });
        const data = await res.json();

        if (res.ok && data.success) {
          updateAuthUserProfile(data.profile);

          // Sync session storage
          const session = getStoredAuthSession() || {};
          const newSession = { ...session, ...data.profile };
          if (localStorage.getItem('lancei_auth_session')) {
            localStorage.setItem('lancei_auth_session', JSON.stringify(newSession));
          } else {
            sessionStorage.setItem('lancei_auth_session', JSON.stringify(newSession));
          }

          window.showToast('Informações do usuário salvas com sucesso!');
        } else {
          window.showToast(data.error || 'Erro ao salvar informações.');
        }
      } catch (err) {
        console.error('Error saving profile:', err);
        window.showToast('Erro de comunicação com o servidor.');
      } finally {
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = 'Salvar Informações do Usuário';
        }
      }
    });
  }
}

// ==========================================================================
// INVESTMENTS MODULE (RENDA FIXA, RENDA VARIÁVEL, APORTES MENSAIS & SIMULADOR)
// ==========================================================================
let invClassFilter = 'ALL';
let invOpFilter = 'ALL';
let invDonutMode = 'class';
let invModalClass = 'FIXED';

const INV_SUBTYPES = {
  FIXED: [
    'Tesouro Direto',
    'CDB / RDB',
    'LCI / LCA',
    'Fundo DI / Renda Fixa',
    'CRI / CRA / Debênture',
    'Caixinha / Liquidez Diária'
  ],
  VARIABLE: [
    'Ações',
    'FIIs (Fundos Imobiliários)',
    'ETFs',
    'BDRs',
    'Stocks / REITs (Exterior)',
    'Criptoativos',
    'Fundos Multimercado / Ações'
  ]
};

function initInvestmentsModule() {
  // Strategy form
  const cfgFixedIn = document.getElementById('inv-cfg-fixed-pct');
  const cfgVarIn = document.getElementById('inv-cfg-var-pct');
  if (cfgFixedIn && cfgVarIn) {
    cfgFixedIn.addEventListener('input', () => {
      const v = Math.min(100, Math.max(0, parseInt(cfgFixedIn.value, 10) || 0));
      cfgVarIn.value = String(100 - v);
    });
  }

  const formStrategy = document.getElementById('form-inv-strategy');
  if (formStrategy) {
    formStrategy.addEventListener('submit', async (e) => {
      e.preventDefault();
      const monthlyGoal = parseFloat(document.getElementById('inv-cfg-monthly-goal')?.value) || 0;
      const targetFixedPct = Math.min(100, Math.max(0, parseInt(document.getElementById('inv-cfg-fixed-pct')?.value, 10) || 60));
      try {
        const res = await fetch('/api/investments/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monthlyGoal, targetFixedPct })
        }).then(r => r.json());
        if (res.success) {
          currentInvestmentsData.config = res.config;
          renderInvestmentsView();
          window.showToast('Estratégia de aporte mensal atualizada.');
        }
      } catch (err) {
        console.error(err);
        window.showToast('Erro ao salvar estratégia.');
      }
    });
  }

  // Class filter pills
  document.querySelectorAll('#inv-class-filter-group .filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#inv-class-filter-group .filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      invClassFilter = btn.getAttribute('data-inv-class') || 'ALL';
      renderInvestmentsAssetsTable();
    });
  });

  // Search box
  const searchIn = document.getElementById('inv-search-input');
  if (searchIn) searchIn.addEventListener('input', renderInvestmentsAssetsTable);

  // Operation filter pills
  document.querySelectorAll('#inv-op-filter-group .filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#inv-op-filter-group .filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      invOpFilter = btn.getAttribute('data-inv-op') || 'ALL';
      renderInvestmentsContributionsTable();
    });
  });

  // Donut mode toggle
  document.querySelectorAll('#inv-donut-mode-group .filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#inv-donut-mode-group .filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      invDonutMode = btn.getAttribute('data-inv-donut') || 'class';
      renderInvestmentsDonut();
    });
  });

  // Variable income preview in Asset Modal
  ['inv-asset-qty', 'inv-asset-avg-price', 'inv-asset-cur-price'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateInvVarAssetPreview);
  });

  // Asset modal form submit
  const formAsset = document.getElementById('form-inv-asset');
  if (formAsset) {
    formAsset.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('inv-asset-id')?.value || '';
      const name = document.getElementById('inv-asset-name')?.value.trim() || '';
      if (!name) return;

      const payload = {
        name,
        ticker: document.getElementById('inv-asset-ticker')?.value.trim().toUpperCase() || '',
        assetClass: invModalClass,
        subType: document.getElementById('inv-asset-subtype')?.value || '',
        institution: document.getElementById('inv-asset-institution')?.value.trim() || '',
        responsible: document.getElementById('inv-asset-responsible')?.value || 'Marcos',
        notes: document.getElementById('inv-asset-notes')?.value.trim() || '',
        date: document.getElementById('inv-asset-date')?.value || '',
        recordInitialContribution: Boolean(document.getElementById('inv-asset-record-initial')?.checked)
      };

      if (invModalClass === 'FIXED') {
        payload.indexer = document.getElementById('inv-asset-indexer')?.value.trim() || '';
        payload.liquidity = document.getElementById('inv-asset-liquidity')?.value || 'Diária';
        payload.maturityDate = document.getElementById('inv-asset-maturity')?.value || null;
        payload.investedAmount = parseFloat(document.getElementById('inv-asset-invested')?.value) || 0;
        const curRaw = document.getElementById('inv-asset-current')?.value;
        payload.currentValue = curRaw !== '' ? (parseFloat(curRaw) || 0) : payload.investedAmount;
      } else {
        payload.quantity = parseFloat(document.getElementById('inv-asset-qty')?.value) || 0;
        payload.averagePrice = parseFloat(document.getElementById('inv-asset-avg-price')?.value) || 0;
        const curPriceRaw = document.getElementById('inv-asset-cur-price')?.value;
        payload.currentPrice = curPriceRaw !== '' ? (parseFloat(curPriceRaw) || 0) : payload.averagePrice;
        payload.dividendYield = parseFloat(document.getElementById('inv-asset-dy')?.value) || 0;
      }

      try {
        const url = id ? `/api/investments/assets/${encodeURIComponent(id)}` : '/api/investments/assets';
        const method = id ? 'PUT' : 'POST';
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(r => r.json());

        if (res.success) {
          closeModal('modal-investimento-ativo');
          window.showToast(id ? 'Ativo atualizado com sucesso.' : 'Ativo adicionado à carteira.');
          await refreshAllData();
        } else {
          window.showToast(res.error || 'Erro ao salvar ativo.');
        }
      } catch (err) {
        console.error(err);
        window.showToast('Erro de comunicação ao salvar ativo.');
      }
    });
  }

  // Contribution modal dynamic fields
  const contribAssetSel = document.getElementById('inv-contrib-asset');
  const contribTypeSel = document.getElementById('inv-contrib-type');
  const contribQtyIn = document.getElementById('inv-contrib-qty');
  const contribPriceIn = document.getElementById('inv-contrib-unit-price');
  const contribAmountIn = document.getElementById('inv-contrib-amount');

  const syncContribFields = () => {
    const asset = (currentInvestmentsData.assets || []).find(a => a.id === contribAssetSel?.value);
    const varRow = document.getElementById('inv-contrib-var-row');
    const isVarOp = asset && asset.assetClass === 'VARIABLE' && contribTypeSel?.value !== 'YIELD';
    if (varRow) varRow.style.display = isVarOp ? 'grid' : 'none';
    if (isVarOp && contribPriceIn && !contribPriceIn.value && asset.currentPrice > 0) {
      contribPriceIn.value = Number(asset.currentPrice).toFixed(2);
    }
  };

  if (contribAssetSel) contribAssetSel.addEventListener('change', syncContribFields);
  if (contribTypeSel) contribTypeSel.addEventListener('change', syncContribFields);

  const recalcContribAmount = () => {
    const q = parseFloat(contribQtyIn?.value) || 0;
    const p = parseFloat(contribPriceIn?.value) || 0;
    if (q > 0 && p > 0 && contribAmountIn) {
      contribAmountIn.value = (q * p).toFixed(2);
    }
  };
  if (contribQtyIn) contribQtyIn.addEventListener('input', recalcContribAmount);
  if (contribPriceIn) contribPriceIn.addEventListener('input', recalcContribAmount);

  const formContrib = document.getElementById('form-inv-contribution');
  if (formContrib) {
    formContrib.addEventListener('submit', async (e) => {
      e.preventDefault();
      const assetId = document.getElementById('inv-contrib-asset')?.value || '';
      const operationType = document.getElementById('inv-contrib-type')?.value || 'CONTRIBUTION';
      const date = document.getElementById('inv-contrib-date')?.value || '';
      const quantity = parseFloat(document.getElementById('inv-contrib-qty')?.value) || 0;
      const unitPrice = parseFloat(document.getElementById('inv-contrib-unit-price')?.value) || 0;
      const amount = parseFloat(document.getElementById('inv-contrib-amount')?.value) || 0;
      const notes = document.getElementById('inv-contrib-notes')?.value.trim() || '';
      const syncAccountBalance = Boolean(document.getElementById('inv-contrib-sync-balance')?.checked);

      if (!assetId || amount <= 0) {
        window.showToast('Selecione o ativo e informe um valor válido.');
        return;
      }

      try {
        const res = await fetch('/api/investments/contributions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assetId, operationType, date, quantity, unitPrice, amount, notes, syncAccountBalance })
        }).then(r => r.json());

        if (res.success) {
          closeModal('modal-investimento-aporte');
          formContrib.reset();
          window.showToast('Movimentação registrada na carteira.');
          await refreshAllData();
        } else {
          window.showToast(res.error || 'Erro ao registrar movimentação.');
        }
      } catch (err) {
        console.error(err);
        window.showToast('Erro de comunicação ao registrar movimentação.');
      }
    });
  }

  // Compound Simulator live inputs
  ['inv-sim-initial', 'inv-sim-rf-monthly', 'inv-sim-rf-rate', 'inv-sim-rv-monthly', 'inv-sim-rv-rate', 'inv-sim-years'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', runInvestmentSimulator);
  });
}

function updateInvVarAssetPreview() {
  const prevEl = document.getElementById('inv-var-calc-preview');
  if (!prevEl) return;
  const q = parseFloat(document.getElementById('inv-asset-qty')?.value) || 0;
  const avg = parseFloat(document.getElementById('inv-asset-avg-price')?.value) || 0;
  const cur = parseFloat(document.getElementById('inv-asset-cur-price')?.value) || avg;
  const inv = q * avg;
  const val = q * cur;
  const diff = val - inv;
  const pct = inv > 0 ? ((diff / inv) * 100).toFixed(2) : '0.00';
  prevEl.textContent = `Aportado: ${formatCurrency(inv)} • Atual: ${formatCurrency(val)} (${diff >= 0 ? '+' : ''}${pct}%)`;
}

window.setInvestmentModalClass = function(cls) {
  invModalClass = cls === 'VARIABLE' ? 'VARIABLE' : 'FIXED';
  document.querySelectorAll('[data-inv-modal-class]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-inv-modal-class') === invModalClass);
  });

  const fixedBox = document.getElementById('inv-fixed-fields');
  const varBox = document.getElementById('inv-variable-fields');
  if (fixedBox) fixedBox.style.display = invModalClass === 'FIXED' ? 'flex' : 'none';
  if (varBox) varBox.style.display = invModalClass === 'VARIABLE' ? 'flex' : 'none';

  const subSel = document.getElementById('inv-asset-subtype');
  if (subSel) {
    const list = INV_SUBTYPES[invModalClass] || [];
    subSel.innerHTML = list.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  }
  if (invModalClass === 'VARIABLE') updateInvVarAssetPreview();
};

window.openInvestmentAssetModal = function(assetId = null) {
  const m = document.getElementById('modal-investimento-ativo');
  if (!m) return;

  const form = document.getElementById('form-inv-asset');
  if (form) form.reset();

  const existing = assetId ? (currentInvestmentsData.assets || []).find(a => a.id === assetId) : null;
  document.getElementById('inv-asset-id').value = existing ? existing.id : '';
  document.getElementById('inv-asset-modal-title').textContent = existing ? 'Editar Ativo de Investimento' : 'Novo Ativo de Investimento';

  const recWrap = document.getElementById('inv-record-initial-wrap');
  const dateWrap = document.getElementById('inv-asset-date-wrap');
  if (recWrap) recWrap.style.display = existing ? 'none' : 'inline-flex';
  if (dateWrap) dateWrap.style.display = existing ? 'none' : 'block';

  window.setInvestmentModalClass(existing ? existing.assetClass : 'FIXED');

  // Populate responsible options dynamically
  const respSel = document.getElementById('inv-asset-responsible');
  if (respSel) {
    const known = new Set(Array.from(respSel.options).map(o => o.value));
    (currentFinancialData?.responsibles || []).forEach(r => {
      if (r && !known.has(r)) {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = r;
        respSel.appendChild(opt);
        known.add(r);
      }
    });
  }

  const concreteYM = getConcreteMonthForCompetency(currentCompetency);
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultDate = todayStr.startsWith(concreteYM) ? todayStr : `${concreteYM}-01`;
  document.getElementById('inv-asset-date').value = defaultDate;

  if (existing) {
    document.getElementById('inv-asset-name').value = existing.name || '';
    document.getElementById('inv-asset-ticker').value = existing.ticker || '';
    const subSel = document.getElementById('inv-asset-subtype');
    if (subSel) {
      if (existing.subType && !Array.from(subSel.options).some(o => o.value === existing.subType)) {
        const opt = document.createElement('option');
        opt.value = existing.subType;
        opt.textContent = existing.subType;
        subSel.appendChild(opt);
      }
      subSel.value = existing.subType || subSel.options[0]?.value || '';
    }
    document.getElementById('inv-asset-institution').value = existing.institution || '';
    if (respSel) respSel.value = existing.responsible || 'Marcos';
    document.getElementById('inv-asset-notes').value = existing.notes || '';

    if (existing.assetClass === 'FIXED') {
      document.getElementById('inv-asset-indexer').value = existing.indexer || '';
      document.getElementById('inv-asset-liquidity').value = existing.liquidity || 'Diária';
      document.getElementById('inv-asset-maturity').value = existing.maturityDate ? existing.maturityDate.slice(0, 10) : '';
      document.getElementById('inv-asset-invested').value = Number(existing.investedAmount || 0);
      document.getElementById('inv-asset-current').value = Number(existing.currentValue || 0);
    } else {
      document.getElementById('inv-asset-qty').value = Number(existing.quantity || 0);
      document.getElementById('inv-asset-avg-price').value = Number(existing.averagePrice || 0);
      document.getElementById('inv-asset-cur-price').value = Number(existing.currentPrice || 0);
      document.getElementById('inv-asset-dy').value = Number(existing.dividendYield || 0);
      updateInvVarAssetPreview();
    }
  } else {
    document.getElementById('inv-asset-record-initial').checked = true;
  }

  m.classList.add('open');
};

window.openInvestmentContributionModal = function(preselectedAssetId = '') {
  const assets = currentInvestmentsData.assets || [];
  if (assets.length === 0) {
    window.showToast('Cadastre primeiro um ativo de Renda Fixa ou Variável.');
    window.openInvestmentAssetModal();
    return;
  }

  const m = document.getElementById('modal-investimento-aporte');
  if (!m) return;
  document.getElementById('form-inv-contribution')?.reset();

  const sel = document.getElementById('inv-contrib-asset');
  if (sel) {
    sel.innerHTML = '<option value="">Selecione o ativo...</option>' +
      assets.map(a => {
        const clsLabel = a.assetClass === 'FIXED' ? 'RF' : 'RV';
        const title = a.ticker ? `${a.ticker} - ${a.name}` : a.name;
        return `<option value="${escapeHtml(a.id)}">[${clsLabel}] ${escapeHtml(title)}${a.institution ? ` (${escapeHtml(a.institution)})` : ''}</option>`;
      }).join('');
    if (preselectedAssetId) sel.value = preselectedAssetId;
    else if (assets.length === 1) sel.value = assets[0].id;
  }

  const concreteYM = getConcreteMonthForCompetency(currentCompetency);
  const todayStr = new Date().toISOString().slice(0, 10);
  document.getElementById('inv-contrib-date').value = todayStr.startsWith(concreteYM) ? todayStr : `${concreteYM}-01`;

  if (sel) sel.dispatchEvent(new Event('change'));
  m.classList.add('open');
};

window.deleteInvestmentAsset = async function(id) {
  if (!confirm('Deseja remover este ativo e todo o histórico de aportes vinculado a ele?')) return;
  try {
    const res = await fetch(`/api/investments/assets/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast('Ativo removido da carteira.');
      await refreshAllData();
    } else {
      window.showToast(res.error || 'Erro ao remover ativo.');
    }
  } catch (err) {
    console.error(err);
  }
};

window.deleteInvestmentContribution = async function(id) {
  if (!confirm('Deseja excluir esta movimentação? O saldo do ativo será recalculado.')) return;
  try {
    const res = await fetch(`/api/investments/contributions/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(r => r.json());
    if (res.success) {
      window.showToast('Movimentação removida.');
      await refreshAllData();
    } else {
      window.showToast(res.error || 'Erro ao remover movimentação.');
    }
  } catch (err) {
    console.error(err);
  }
};

function getFilteredInvestmentAssets() {
  let assets = currentInvestmentsData.assets || [];
  if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
    assets = assets.filter(a => isResponsibleSelected(a.responsible || 'Marcos'));
  }
  return assets;
}

function getFilteredInvestmentContributions() {
  let list = currentInvestmentsData.contributions || [];
  if (currentResponsibleFilters && currentResponsibleFilters.length > 0) {
    list = list.filter(c => isResponsibleSelected(c.responsible || 'Marcos'));
  }
  return list;
}

function renderInvestmentsView() {
  const pane = document.getElementById('tab-investimentos');
  if (!pane) return;

  const assets = getFilteredInvestmentAssets();
  const contributions = getFilteredInvestmentContributions();
  const cfg = currentInvestmentsData.config || { monthlyGoal: 1500, targetFixedPct: 60, targetVariablePct: 40 };

  // Sync strategy inputs (unless focused)
  const gIn = document.getElementById('inv-cfg-monthly-goal');
  const fIn = document.getElementById('inv-cfg-fixed-pct');
  const vIn = document.getElementById('inv-cfg-var-pct');
  if (gIn && document.activeElement !== gIn) gIn.value = cfg.monthlyGoal;
  if (fIn && document.activeElement !== fIn) fIn.value = cfg.targetFixedPct;
  if (vIn) vIn.value = cfg.targetVariablePct;

  const rfVal = assets.filter(a => a.assetClass === 'FIXED').reduce((s, a) => s + Number(a.currentValue || 0), 0);
  const rvVal = assets.filter(a => a.assetClass === 'VARIABLE').reduce((s, a) => s + Number(a.currentValue || 0), 0);
  const totalCurrent = rfVal + rvVal;
  const totalInvested = assets.reduce((s, a) => s + Number(a.investedAmount || 0), 0);
  const profit = totalCurrent - totalInvested;
  const profitPct = totalInvested > 0 ? (profit / totalInvested) * 100 : 0;

  const rfPct = totalCurrent > 0 ? Math.round((rfVal / totalCurrent) * 100) : 0;
  const rvPct = totalCurrent > 0 ? (100 - rfPct) : 0;

  // Contributions in active competency
  const compPrefix = getCompetencyDatePrefix(currentCompetency);
  const periodContribs = contributions.filter(c => c.operationType === 'CONTRIBUTION' && (c.date || '').startsWith(compPrefix));
  const periodTotal = periodContribs.reduce((s, c) => s + Number(c.amount || 0), 0);
  const periodGoal = isFullYearCompetency(currentCompetency) ? (Number(cfg.monthlyGoal || 0) * 12) : Number(cfg.monthlyGoal || 0);
  const goalPct = periodGoal > 0 ? Math.min(100, Math.round((periodTotal / periodGoal) * 100)) : 0;

  const elTotal = document.getElementById('inv-kpi-total');
  const elTotalSub = document.getElementById('inv-kpi-total-sub');
  const elProfit = document.getElementById('inv-kpi-profit');
  const elProfitSub = document.getElementById('inv-kpi-profit-sub');
  const elPeriodLbl = document.getElementById('inv-kpi-period-label');
  const elPeriodTot = document.getElementById('inv-kpi-period-total');
  const elGoalBar = document.getElementById('inv-kpi-goal-bar');
  const elGoalSub = document.getElementById('inv-kpi-goal-sub');
  const elAlloc = document.getElementById('inv-kpi-alloc');
  const elRebal = document.getElementById('inv-kpi-rebalance-hint');
  const elRec = document.getElementById('inv-strategy-recommendation');

  if (elTotal) elTotal.textContent = formatCurrency(totalCurrent);
  if (elTotalSub) elTotalSub.textContent = `Renda Fixa: ${formatCurrency(rfVal)} • Renda Variável: ${formatCurrency(rvVal)}`;
  if (elProfit) {
    elProfit.textContent = `${profit >= 0 ? '+' : '-'} ${formatCurrency(Math.abs(profit))}`;
    elProfit.className = `inv-kpi-value ${profit >= 0 ? 'positive' : 'negative'}`;
  }
  if (elProfitSub) elProfitSub.textContent = `Aportado: ${formatCurrency(totalInvested)} (${profit >= 0 ? '+' : ''}${profitPct.toFixed(2)}%)`;

  if (elPeriodLbl) elPeriodLbl.textContent = `Aportes • ${getCompetencyLabel(currentCompetency)}`;
  if (elPeriodTot) elPeriodTot.textContent = formatCurrency(periodTotal);
  if (elGoalBar) elGoalBar.style.width = `${goalPct}%`;
  if (elGoalSub) {
    const goalLabel = isFullYearCompetency(currentCompetency) ? 'Meta anual' : 'Meta mensal';
    elGoalSub.textContent = `${goalPct}% da ${goalLabel.toLowerCase()} (${formatCurrency(periodGoal)})`;
  }

  if (elAlloc) elAlloc.textContent = `${rfPct}% RF / ${rvPct}% RV`;
  if (elRebal) {
    if (totalCurrent <= 0) {
      elRebal.textContent = `Alvo definido: ${cfg.targetFixedPct}% RF / ${cfg.targetVariablePct}% RV`;
    } else if (rfPct < cfg.targetFixedPct - 3) {
      elRebal.textContent = `Rebalancear: priorize Renda Fixa (alvo ${cfg.targetFixedPct}%)`;
    } else if (rvPct < cfg.targetVariablePct - 3) {
      elRebal.textContent = `Rebalancear: priorize Renda Variável (alvo ${cfg.targetVariablePct}%)`;
    } else {
      elRebal.textContent = `Carteira alinhada ao alvo (${cfg.targetFixedPct}% / ${cfg.targetVariablePct}%)`;
    }
  }

  if (elRec) {
    const recRF = (Number(cfg.monthlyGoal || 0) * cfg.targetFixedPct) / 100;
    const recRV = (Number(cfg.monthlyGoal || 0) * cfg.targetVariablePct) / 100;
    elRec.textContent = `Plano para ${formatCurrency(cfg.monthlyGoal)}/mês: destinar ${formatCurrency(recRF)} (${cfg.targetFixedPct}%) em Renda Fixa e ${formatCurrency(recRV)} (${cfg.targetVariablePct}%) em Renda Variável.`;
  }

  renderInvestmentsMonthlyBars();
  renderInvestmentsDonut();
  renderInvestmentsAssetsTable();
  renderInvestmentsContributionsTable();
  runInvestmentSimulator();
}

function renderInvestmentsMonthlyBars() {
  const box = document.getElementById('inv-monthly-bars-svg');
  if (!box) return;

  const yearStr = getCompetencyParts(currentCompetency).yearStr;
  const subEl = document.getElementById('inv-bars-subtitle');
  if (subEl) subEl.textContent = `Aportes mensais registrados em ${yearStr}`;

  const contribs = getFilteredInvestmentContributions().filter(c => c.operationType === 'CONTRIBUTION');
  const months = COMP_MONTH_SHORT.map((label, idx) => {
    const ym = `${yearStr}-${String(idx + 1).padStart(2, '0')}`;
    const inM = contribs.filter(c => (c.date || '').startsWith(ym));
    const rf = inM.filter(c => c.assetClass === 'FIXED').reduce((s, c) => s + Number(c.amount || 0), 0);
    const rv = inM.filter(c => c.assetClass === 'VARIABLE').reduce((s, c) => s + Number(c.amount || 0), 0);
    return { ym, label, fullLabel: `${COMP_MONTH_NAMES[idx]}/${yearStr}`, rf, rv, total: rf + rv };
  });

  const goal = Number(currentInvestmentsData.config?.monthlyGoal || 0);
  const maxVal = Math.max(goal * 1.15, ...months.map(m => m.total * 1.15), 500);

  const svgW = 540;
  const svgH = 185;
  const padX = 22;
  const usableW = svgW - padX * 2;
  const colW = usableW / 12;
  const barW = 16;
  const chartBottom = svgH - 26;
  const chartHeight = svgH - 46;

  const goalY = goal > 0 ? (chartBottom - (goal / maxVal) * chartHeight) : -1;

  let colsHtml = '';
  months.forEach((m, idx) => {
    const cx = padX + idx * colW + colW / 2;
    const x = cx - barW / 2;
    const rfH = (m.rf / maxVal) * chartHeight;
    const rvH = (m.rv / maxVal) * chartHeight;
    const rfY = chartBottom - rfH;
    const rvY = rfY - rvH;
    const isSelected = m.ym === currentCompetency;

    colsHtml += `
      <g style="cursor: pointer;" onclick="window.setCompetency('${m.ym}')"
         onmouseenter="window.showChartTooltip(event, 'Aportes • ${m.fullLabel}', [
           { label: 'Renda Fixa', val: '${formatCurrency(m.rf)}', color: '#3b82f6', cls: 'positive' },
           { label: 'Renda Variável', val: '${formatCurrency(m.rv)}', color: '#10b981', cls: 'positive' },
           { label: 'Total no Mês', val: '${formatCurrency(m.total)}', color: '#f8fafc', cls: 'neutral' }
         ])"
         onmousemove="window.positionChartTooltip(event)"
         onmouseleave="window.hideChartTooltip()">
        <rect x="${padX + idx * colW + 2}" y="12" width="${colW - 4}" height="${chartHeight + 8}" rx="4" fill="#fff" opacity="${isSelected ? '0.05' : '0'}" />
        ${rfH > 0 ? `<rect x="${x}" y="${rfY}" width="${barW}" height="${Math.max(2, rfH)}" rx="2" fill="#3b82f6" />` : ''}
        ${rvH > 0 ? `<rect x="${x}" y="${rvY}" width="${barW}" height="${Math.max(2, rvH)}" rx="2" fill="#10b981" />` : ''}
        ${m.total === 0 ? `<rect x="${x}" y="${chartBottom - 2}" width="${barW}" height="2" rx="1" fill="var(--border-medium)" opacity="0.6" />` : ''}
        <text x="${cx}" y="${svgH - 8}" text-anchor="middle" font-size="10" font-weight="${isSelected ? '700' : '500'}" fill="${isSelected ? '#60a5fa' : 'var(--text-subtle)'}">${m.label}</text>
      </g>
    `;
  });

  box.innerHTML = `
    <svg viewBox="0 0 ${svgW} ${svgH}" width="100%" height="100%" style="overflow: visible; display: block;">
      <line x1="16" y1="30" x2="${svgW - 16}" y2="30" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.5" />
      <line x1="16" y1="95" x2="${svgW - 16}" y2="95" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.5" />
      <line x1="16" y1="${chartBottom}" x2="${svgW - 16}" y2="${chartBottom}" stroke="var(--border-subtle)" />
      ${goalY > 15 && goalY < chartBottom ? `<line x1="16" y1="${goalY}" x2="${svgW - 16}" y2="${goalY}" stroke="#f59e0b" stroke-dasharray="4 4" stroke-width="1.2" opacity="0.7" />` : ''}
      ${colsHtml}
    </svg>
  `;
}

function renderInvestmentsDonut() {
  const box = document.getElementById('inv-donut-svg-box');
  const legendBox = document.getElementById('inv-donut-legend');
  if (!box) return;

  const assets = getFilteredInvestmentAssets();
  const palette = ['#3b82f6', '#10b981', '#8b5cf6', '#06b6d4', '#f59e0b', '#ec4899', '#64748b'];
  let slices = [];

  if (invDonutMode === 'class') {
    const rf = assets.filter(a => a.assetClass === 'FIXED').reduce((s, a) => s + Number(a.currentValue || 0), 0);
    const rv = assets.filter(a => a.assetClass === 'VARIABLE').reduce((s, a) => s + Number(a.currentValue || 0), 0);
    slices = [
      { name: 'Renda Fixa', amount: rf, color: '#3b82f6' },
      { name: 'Renda Variável', amount: rv, color: '#10b981' }
    ].filter(s => s.amount > 0);
  } else {
    const map = {};
    assets.forEach(a => {
      const k = a.subType || (a.assetClass === 'FIXED' ? 'Renda Fixa' : 'Renda Variável');
      map[k] = (map[k] || 0) + Number(a.currentValue || 0);
    });
    slices = Object.entries(map)
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name, amount], i) => ({ name, amount, color: palette[i % palette.length] }));
  }

  if (slices.length === 0) {
    box.innerHTML = `
      <svg viewBox="0 0 140 140" width="100%" height="100%">
        <circle cx="70" cy="70" r="50" fill="transparent" stroke="var(--border-subtle)" stroke-width="14" stroke-dasharray="4 4" />
        <text x="70" y="66" text-anchor="middle" font-size="9" fill="var(--text-muted)">Carteira</text>
        <text x="70" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#94a3b8">R$ 0,00</text>
      </svg>
    `;
    if (legendBox) {
      legendBox.innerHTML = '<div style="font-size: 11px; color: var(--text-muted);">Adicione seu primeiro ativo para visualizar a distribuição patrimonial.</div>';
    }
    return;
  }

  const total = slices.reduce((s, i) => s + i.amount, 0) || 1;
  const c = 2 * Math.PI * 50;
  let acc = 0;

  const circles = slices.map(item => {
    const dash = (item.amount / total) * c;
    const offset = -acc;
    acc += dash;
    const pct = (item.amount / total) * 100;
    return `
      <circle cx="70" cy="70" r="50" fill="transparent" stroke="${item.color}" stroke-width="16"
              stroke-dasharray="${dash} ${c - dash}" stroke-dashoffset="${offset}"
              onmouseenter="window.showDonutTooltip(event, '${escapeHtml(item.name)}', ${item.amount}, ${pct})"
              onmousemove="window.positionChartTooltip(event)"
              onmouseleave="window.hideChartTooltip()" />
    `;
  }).join('');

  box.innerHTML = `
    <svg viewBox="0 0 140 140" width="100%" height="100%" style="transform: rotate(-90deg); overflow: visible;">
      ${circles}
      <g style="transform: rotate(90deg); transform-origin: 70px 70px;">
        <text x="70" y="65" text-anchor="middle" font-size="9" fill="var(--text-muted)">Total</text>
        <text x="70" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${formatCurrency(total)}</text>
      </g>
    </svg>
  `;

  if (legendBox) {
    legendBox.innerHTML = slices.map(item => {
      const pct = ((item.amount / total) * 100).toFixed(1);
      return `
        <div class="inv-legend-row">
          <span class="inv-legend-left">
            <span class="inv-legend-dot" style="background: ${item.color};"></span>
            <span title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
          </span>
          <span style="font-family: var(--font-mono); color: var(--text-main); font-weight: 600; white-space: nowrap;">${pct}% • ${formatCurrency(item.amount)}</span>
        </div>
      `;
    }).join('');
  }
}

function renderInvestmentsAssetsTable() {
  const tbody = document.getElementById('inv-assets-table-body');
  if (!tbody) return;

  const query = (document.getElementById('inv-search-input')?.value || '').trim().toLowerCase();
  let assets = getFilteredInvestmentAssets();

  if (invClassFilter !== 'ALL') {
    assets = assets.filter(a => a.assetClass === invClassFilter);
  }
  if (query) {
    assets = assets.filter(a => {
      const hay = `${a.name || ''} ${a.ticker || ''} ${a.institution || ''} ${a.subType || ''} ${a.indexer || ''}`.toLowerCase();
      return hay.includes(query);
    });
  }

  if (assets.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 28px;">
          Nenhum ativo cadastrado nesta visão. Clique em <strong>+ Novo Ativo</strong> para iniciar sua carteira de Renda Fixa ou Variável.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = assets.map(a => {
    const isFixed = a.assetClass === 'FIXED';
    const inv = Number(a.investedAmount || 0);
    const cur = Number(a.currentValue || 0);
    const diff = cur - inv;
    const pct = inv > 0 ? (diff / inv) * 100 : 0;

    const tickerHtml = a.ticker ? `<span class="inv-ticker-pill">${escapeHtml(a.ticker)}</span>` : '';
    const detailsSub = isFixed
      ? [a.indexer, a.liquidity, a.maturityDate ? `Venc. ${formatDate(a.maturityDate)}` : ''].filter(Boolean).join(' • ')
      : [a.dividendYield > 0 ? `DY ${Number(a.dividendYield).toFixed(1)}% a.a.` : '', a.notes].filter(Boolean).join(' • ');

    const positionHtml = isFixed
      ? `<span style="color: var(--text-muted); font-size: 11px;">${escapeHtml(a.liquidity || 'Renda Fixa')}</span>`
      : `<div style="font-family: var(--font-mono); font-size: 11px; color: var(--text-main);">${Number(a.quantity || 0).toLocaleString('pt-BR', { maximumFractionDigits: 4 })} un.</div>
         <div style="font-size: 10px; color: var(--text-muted);">PM ${formatCurrency(a.averagePrice)} • Atual ${formatCurrency(a.currentPrice)}</div>`;

    return `
      <tr class="tx-table-row">
        <td>
          <div class="tx-desc-title">${tickerHtml}${escapeHtml(a.name)}</div>
          <div class="tx-desc-sub">${escapeHtml(a.institution || 'Corretora não informada')} • ${escapeHtml(a.responsible || 'Marcos')}</div>
        </td>
        <td>
          <span class="inv-class-badge ${isFixed ? 'fixed' : 'variable'}">${isFixed ? 'Renda Fixa' : 'Renda Variável'}</span>
          <div class="tx-desc-sub" style="margin-top: 3px;">${escapeHtml(a.subType || '')}${detailsSub ? ` • ${escapeHtml(detailsSub)}` : ''}</div>
        </td>
        <td>${positionHtml}</td>
        <td style="text-align: right; font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">${formatCurrency(inv)}</td>
        <td style="text-align: right; font-family: var(--font-mono); font-size: 12px; font-weight: 700; color: var(--text-main);">${formatCurrency(cur)}</td>
        <td style="text-align: right;">
          <div class="tx-amount ${diff >= 0 ? 'positive' : 'negative'}" style="font-size: 12px;">${diff >= 0 ? '+' : '-'} ${formatCurrency(Math.abs(diff))}</div>
          <div style="font-size: 10px; color: ${diff >= 0 ? '#34d399' : '#f87171'};">${diff >= 0 ? '+' : ''}${pct.toFixed(2)}%</div>
        </td>
        <td style="text-align: right;">
          <div class="tx-actions-group" style="justify-content: flex-end; gap: 6px;">
            <button class="btn-action-text" style="font-size: 11px; color: #34d399; padding: 2px 6px; width: auto;" onclick="window.openInvestmentContributionModal('${escapeHtml(a.id)}')">Aportar</button>
            <button class="btn-action-text" style="font-size: 11px; padding: 2px 6px; width: auto;" onclick="window.openInvestmentAssetModal('${escapeHtml(a.id)}')">Editar</button>
            <button class="btn-action-text" style="font-size: 11px; color: var(--color-danger); padding: 2px 6px; width: auto;" onclick="window.deleteInvestmentAsset('${escapeHtml(a.id)}')">Excluir</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function renderInvestmentsContributionsTable() {
  const tbody = document.getElementById('inv-contributions-table-body');
  if (!tbody) return;

  const subEl = document.getElementById('inv-history-subtitle');
  if (subEl) subEl.textContent = `Movimentações registradas em ${getCompetencyLabel(currentCompetency)}`;

  const compPrefix = getCompetencyDatePrefix(currentCompetency);
  let list = getFilteredInvestmentContributions().filter(c => (c.date || '').startsWith(compPrefix));

  if (invOpFilter !== 'ALL') {
    list = list.filter(c => c.operationType === invOpFilter);
  }

  list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 24px;">
          Nenhuma movimentação registrada em ${escapeHtml(getCompetencyLabel(currentCompetency))}.
        </td>
      </tr>
    `;
    return;
  }

  const opMeta = {
    CONTRIBUTION: { label: 'Aporte', cls: 'contribution', sign: '+' },
    YIELD: { label: 'Rendimento', cls: 'yield', sign: '+' },
    REDEMPTION: { label: 'Resgate', cls: 'redemption', sign: '-' }
  };

  tbody.innerHTML = list.map(c => {
    const isFixed = c.assetClass === 'FIXED';
    const meta = opMeta[c.operationType] || opMeta.CONTRIBUTION;
    const detail = c.quantity > 0 && c.unitPrice > 0
      ? `${Number(c.quantity).toLocaleString('pt-BR', { maximumFractionDigits: 4 })} un. × ${formatCurrency(c.unitPrice)}${c.notes ? ` • ${escapeHtml(c.notes)}` : ''}`
      : (escapeHtml(c.notes) || '—');

    return `
      <tr class="tx-table-row">
        <td style="color: var(--text-muted); font-size: 11px;">${formatDate(c.date)}</td>
        <td style="font-weight: 600;">${escapeHtml(c.assetName || 'Ativo')}</td>
        <td><span class="inv-class-badge ${isFixed ? 'fixed' : 'variable'}">${isFixed ? 'Renda Fixa' : 'Renda Variável'}</span></td>
        <td><span class="inv-op-badge ${meta.cls}">${meta.label}</span></td>
        <td style="font-size: 11px; color: var(--text-muted);">${detail}</td>
        <td class="tx-amount ${c.operationType === 'REDEMPTION' ? 'negative' : 'positive'}" style="text-align: right;">
          ${meta.sign} ${formatCurrency(c.amount)}
        </td>
        <td style="text-align: right;">
          <button class="btn-action-text" style="font-size: 11px; color: var(--color-danger); padding: 2px 6px; width: auto;" onclick="window.deleteInvestmentContribution('${escapeHtml(c.id)}')">Excluir</button>
        </td>
      </tr>
    `;
  }).join('');
}

window.syncSimulatorFromPortfolio = function() {
  const assets = getFilteredInvestmentAssets();
  const cfg = currentInvestmentsData.config || { monthlyGoal: 1500, targetFixedPct: 60, targetVariablePct: 40 };
  const totalCurrent = assets.reduce((s, a) => s + Number(a.currentValue || 0), 0);
  const rfMonthly = Number(((cfg.monthlyGoal * cfg.targetFixedPct) / 100).toFixed(2));
  const rvMonthly = Number(((cfg.monthlyGoal * cfg.targetVariablePct) / 100).toFixed(2));

  const initEl = document.getElementById('inv-sim-initial');
  const rfEl = document.getElementById('inv-sim-rf-monthly');
  const rvEl = document.getElementById('inv-sim-rv-monthly');
  if (initEl) initEl.value = totalCurrent.toFixed(2);
  if (rfEl) rfEl.value = rfMonthly;
  if (rvEl) rvEl.value = rvMonthly;

  runInvestmentSimulator();
  window.showToast('Simulador sincronizado com sua carteira atual.');
};

function runInvestmentSimulator() {
  const box = document.getElementById('inv-sim-chart-svg');
  if (!box) return;

  const initial = Math.max(0, parseFloat(document.getElementById('inv-sim-initial')?.value) || 0);
  const rfMonthly = Math.max(0, parseFloat(document.getElementById('inv-sim-rf-monthly')?.value) || 0);
  const rfAnnual = Math.max(0, parseFloat(document.getElementById('inv-sim-rf-rate')?.value) || 0);
  const rvMonthly = Math.max(0, parseFloat(document.getElementById('inv-sim-rv-monthly')?.value) || 0);
  const rvAnnual = Math.max(0, parseFloat(document.getElementById('inv-sim-rv-rate')?.value) || 0);
  const years = Math.min(40, Math.max(1, parseInt(document.getElementById('inv-sim-years')?.value, 10) || 10));

  const totalMonthly = rfMonthly + rvMonthly;
  const rfShare = totalMonthly > 0 ? (rfMonthly / totalMonthly) : 0.6;
  let rfBal = initial * rfShare;
  let rvBal = initial * (1 - rfShare);

  const rfMonthlyRate = Math.pow(1 + rfAnnual / 100, 1 / 12) - 1;
  const rvMonthlyRate = Math.pow(1 + rvAnnual / 100, 1 / 12) - 1;

  const points = [{ year: 0, invested: initial, total: initial }];
  let totalInvested = initial;

  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      rfBal = rfBal * (1 + rfMonthlyRate) + rfMonthly;
      rvBal = rvBal * (1 + rvMonthlyRate) + rvMonthly;
      totalInvested += totalMonthly;
    }
    points.push({ year: y, invested: totalInvested, total: rfBal + rvBal });
  }

  const finalVal = rfBal + rvBal;
  const interest = Math.max(0, finalVal - totalInvested);
  const passiveMonthly = (rfBal * rfMonthlyRate) + (rvBal * rvMonthlyRate);

  const outInv = document.getElementById('inv-sim-out-invested');
  const outInt = document.getElementById('inv-sim-out-interest');
  const outFin = document.getElementById('inv-sim-out-final');
  const outPas = document.getElementById('inv-sim-out-passive');
  if (outInv) outInv.textContent = formatCurrency(totalInvested);
  if (outInt) outInt.textContent = formatCurrency(interest);
  if (outFin) outFin.textContent = formatCurrency(finalVal);
  if (outPas) outPas.textContent = formatCurrency(passiveMonthly);

  // Render SVG growth curve
  const svgW = 680;
  const svgH = 180;
  const padL = 24;
  const padR = 24;
  const padT = 18;
  const padB = 26;
  const w = svgW - padL - padR;
  const h = svgH - padT - padB;
  const maxY = Math.max(finalVal, totalInvested, 100) * 1.08;

  const xOf = idx => padL + (idx / years) * w;
  const yOf = val => padT + h - (val / maxY) * h;

  const totalPath = points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(pt.total).toFixed(1)}`).join(' ');
  const areaPath = `${totalPath} L ${xOf(years).toFixed(1)} ${(padT + h).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padT + h).toFixed(1)} Z`;
  const invPath = points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(pt.invested).toFixed(1)}`).join(' ');

  const step = Math.max(1, Math.ceil(years / 10));
  const dotsHtml = points.map((pt, i) => {
    const showLabel = i === 0 || i === years || i % step === 0;
    const cx = xOf(i).toFixed(1);
    const cy = yOf(pt.total).toFixed(1);
    return `
      <g style="cursor: pointer;"
         onmouseenter="window.showChartTooltip(event, 'Ano ${pt.year}', [
           { label: 'Patrimônio Projetado', val: '${formatCurrency(pt.total)}', color: '#3b82f6', cls: 'positive' },
           { label: 'Total Aportado', val: '${formatCurrency(pt.invested)}', color: '#94a3b8', cls: 'neutral' },
           { label: 'Juros Acumulados', val: '${formatCurrency(Math.max(0, pt.total - pt.invested))}', color: '#10b981', cls: 'positive' }
         ])"
         onmousemove="window.positionChartTooltip(event)"
         onmouseleave="window.hideChartTooltip()">
        <circle cx="${cx}" cy="${cy}" r="3.5" fill="#3b82f6" stroke="#0b0e14" stroke-width="1.5" />
        ${showLabel ? `<text x="${cx}" y="${svgH - 7}" text-anchor="middle" font-size="10" fill="var(--text-subtle)">Ano ${pt.year}</text>` : ''}
      </g>
    `;
  }).join('');

  box.innerHTML = `
    <svg viewBox="0 0 ${svgW} ${svgH}" width="100%" height="100%" style="overflow: visible; display: block;">
      <defs>
        <linearGradient id="invSimAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${padT}" x2="${svgW - padR}" y2="${padT}" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.4" />
      <line x1="${padL}" y1="${padT + h / 2}" x2="${svgW - padR}" y2="${padT + h / 2}" stroke="var(--border-subtle)" stroke-dasharray="3 3" opacity="0.4" />
      <line x1="${padL}" y1="${padT + h}" x2="${svgW - padR}" y2="${padT + h}" stroke="var(--border-subtle)" />
      <path d="${areaPath}" fill="url(#invSimAreaGrad)" />
      <path d="${invPath}" fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="4 4" />
      <path d="${totalPath}" fill="none" stroke="#3b82f6" stroke-width="2.4" />
      ${dotsHtml}
    </svg>
  `;
}

