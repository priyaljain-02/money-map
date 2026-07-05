import { seedData } from "./seedData.js?v=26";

const rupee = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const rupeeExact = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const app = document.querySelector("#app");
function loadLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

const savedTransactions = loadLocal("money-map-transactions", []);
const savedBudgets = loadLocal("money-map-budgets", null);
const savedPrefs = loadLocal("money-map-prefs", {});
const savedCategoryEdits = loadLocal("money-map-category-edits", {});
const savedCustomCategories = loadLocal("money-map-custom-categories", []);
const savedTransactionEdits = loadLocal("money-map-transaction-edits", {});

const incomeOnlyCategories = ["Salary", "Interest", "Other Income", "Historical Income"];

function isInvestmentCategory(category = "") {
  return ["Investments", "Investment Redemption", "Mutual Funds", "NPS"].includes(category);
}

const currentBalances = {
  HDFC: { balance: 273630, lastUpdated: "2026-07-04", note: "After ₹1,50,000 transfer to Kotak on Jul 4" },
  Kotak: { balance: 154508.12, lastUpdated: "2026-07-04", note: "User-reconciled current balance" },
  DCB: { balance: 2984.42, lastUpdated: "2026-07-04", note: "Statement closing balance" },
};

const reconciliationTransactions = [
  {
    id: "reconcile-hdfc-kotak-20260704-out",
    date: "2026-07-04",
    account: "HDFC",
    description: "Transfer to Kotak Bank after statement period",
    amount: 150000,
    type: "debit",
    category: "Internal Transfer",
    isTransfer: true,
    isInvestment: false,
    balance: 273630,
    source: "user current balance reconciliation",
  },
];

function applyCategoryEdits(items) {
  return items.map((item) => {
    const category = savedCategoryEdits[item.id];
    const edits = savedTransactionEdits[item.id] || {};
    const next = { ...item, ...edits };
    if (category) next.category = category;
    next.isInvestment = isInvestmentCategory(next.category);
    next.isTransfer = next.category === "Internal Transfer";
    return next;
  });
}

let state = {
  tab: "home",
  period: "month",
  trend: "3m",
  search: "",
  txFilter: null,
  backFilter: null,
  categoryFrequency: "monthly",
  transactions: applyCategoryEdits([...seedData.transactions, ...reconciliationTransactions, ...savedTransactions]),
  budgets: savedBudgets || {
    Rent: 27000,
    Food: 18000,
    Shopping: 20000,
    Travel: 15000,
    Utilities: 7000,
    Internal: 0,
    Others: 12000,
  },
  monthlyIncome: savedPrefs.monthlyIncome || 174050,
  modal: null,
};

const accountMeta = {
  HDFC: { sub: "Salary / investments", mask: "4482", color: "#ef4444" },
  Kotak: { sub: "UPI / rent spends", mask: "2132", color: "#0f4c81" },
  DCB: { sub: "Forex debit card", mask: "5164", color: "#1d4ed8" },
};

const baseCategories = [
  "Rent",
  "Food",
  "Shopping",
  "Travel",
  "Utilities",
  "Investments",
  "Internal Transfer",
  "Salary",
  "Interest",
  "Taxes",
  "Fees",
  "Others",
];

function categoryOptions() {
  return [...new Set([...baseCategories, ...savedCustomCategories])];
}

function persist() {
  const manual = state.transactions.filter((item) => item.manual);
  localStorage.setItem("money-map-transactions", JSON.stringify(manual));
  localStorage.setItem("money-map-budgets", JSON.stringify(state.budgets));
  localStorage.setItem("money-map-prefs", JSON.stringify({ monthlyIncome: state.monthlyIncome }));
  localStorage.setItem("money-map-custom-categories", JSON.stringify(savedCustomCategories));
}

function parseDate(value) {
  return new Date(`${value}T12:00:00`);
}

function monthLabel(key) {
  return new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "short",
    year: "2-digit",
  });
}

function activeRange() {
  if (state.period === "total") {
    return { start: new Date("1900-01-01T12:00:00"), end: new Date("2999-12-31T12:00:00") };
  }
  const latest = state.transactions.reduce((max, item) => {
    const d = parseDate(item.date);
    return d > max ? d : max;
  }, new Date("2026-07-04T12:00:00"));
  const start = new Date(latest);
  if (state.period === "month") start.setDate(1);
  if (state.period === "last") {
    start.setMonth(start.getMonth() - 1, 1);
    const end = new Date(start);
    end.setMonth(end.getMonth() + 1, 0);
    return { start, end };
  }
  if (state.period === "quarter") start.setMonth(start.getMonth() - 2, 1);
  if (state.period === "year") start.setMonth(0, 1);
  return { start, end: latest };
}

function inRange(item) {
  const { start, end } = activeRange();
  const d = parseDate(item.date);
  return d >= start && d <= end;
}

function periodTransactions() {
  return state.transactions.filter(inRange);
}

function getSummary(items = periodTransactions()) {
  return items.reduce(
    (sum, item) => {
      if (item.isTransfer) {
        sum.transfers += item.amount;
      } else if (item.isInvestment) {
        if (item.type === "debit") sum.investments += item.amount;
        else sum.investmentRedemptions += item.amount;
      } else if (item.type === "credit") {
        sum.income += item.amount;
      } else {
        sum.expenses += item.amount;
      }
      return sum;
    },
    { income: 0, expenses: 0, investments: 0, investmentRedemptions: 0, transfers: 0 },
  );
}

function byCategory(items = periodTransactions()) {
  const totals = {};
  const debitSeen = {};
  items
    .filter((item) => !item.isTransfer && !item.isInvestment)
    .forEach((item) => {
      if (item.type === "debit") {
        debitSeen[item.category] = true;
        totals[item.category] = (totals[item.category] || 0) + item.amount;
      } else if (debitSeen[item.category] || !incomeOnlyCategories.includes(item.category)) {
        totals[item.category] = (totals[item.category] || 0) - item.amount;
      }
    });
  return Object.entries(totals)
    .filter(([name, amount]) => Math.abs(amount) > 0.009 && !incomeOnlyCategories.includes(name))
    .map(([name, amount]) => ({ name, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

function metricValueFromSummary(summary, kind) {
  if (kind === "income") return summary.income;
  if (kind === "expenses") return summary.expenses;
  if (kind === "investments") return summary.investments;
  if (kind === "savings") return summary.income - summary.expenses - summary.investments;
  return 0;
}

function metricTrendRows(kind) {
  const all = [...new Set(state.transactions.map((item) => item.date.slice(0, 7)))].sort();
  return all.slice(-6).map((month) => {
    const summary = getSummary(state.transactions.filter((item) => item.date.startsWith(month)));
    return { month, amount: metricValueFromSummary(summary, kind) };
  });
}

function rollingMonths(count) {
  const all = [...new Set(state.transactions.map((item) => item.date.slice(0, 7)))].sort();
  const chosen = all.slice(-count);
  return chosen.map((month) => {
    const items = state.transactions.filter((item) => item.date.startsWith(month));
    const summary = getSummary(items);
    return {
      month,
      income: summary.income,
      expenses: summary.expenses,
      savings: summary.income - summary.expenses - summary.investments,
    };
  });
}

function filterPeriodLabel(period = state.period) {
  return {
    month: "This Month",
    last: "Last Month",
    year: "This Year",
    total: "Total",
  }[period] || "Selected Period";
}

function categoryTrendRows(category, frequency = state.categoryFrequency) {
  const formatter = frequency === "weekly"
    ? (item) => {
        const date = parseDate(item.date);
        const start = new Date(date);
        start.setDate(date.getDate() - date.getDay());
        return start.toISOString().slice(0, 10);
      }
    : (item) => item.date.slice(0, 7);
  const totals = {};
  state.transactions
    .filter((item) => !item.isTransfer && !item.isInvestment && item.category === category)
    .forEach((item) => {
      const key = formatter(item);
      totals[key] = (totals[key] || 0) + (item.type === "debit" ? item.amount : -item.amount);
    });
  return Object.entries(totals)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([period, amount]) => ({ period, amount }));
}

function simpleLinePoints(rows, key = "amount", width = 300, height = 118) {
  return linePointRows(rows, key, width, height).map((point) => `${point.x},${point.y}`).join(" ");
}

function linePointRows(rows, key = "amount", width = 300, height = 118) {
  const safeRows = rows.length ? rows : [{ [key]: 0 }];
  const values = safeRows.map((row) => Number(row[key] || 0));
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const range = max - min || 1;
  return values.map((value, index) => {
      const x = safeRows.length === 1 ? width / 2 : (index / (safeRows.length - 1)) * width;
      const y = height - ((value - min) / range) * height;
      return {
        ...safeRows[index],
        amount: value,
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        labelY: Number(Math.max(12, Math.min(height - 8, y + (index % 2 ? 16 : -12))).toFixed(1)),
      };
    });
}

function trendLinePoints(rows, key, width = 300, height = 128) {
  const values = rows.map((row) => Number(row[key] || 0));
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const range = max - min || 1;
  return values
    .map((value, index) => {
      const x = rows.length === 1 ? width / 2 : (index / (rows.length - 1)) * width;
      const y = height - ((value - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function accountBalances() {
  return seedData.accounts.map((account) => ({
    ...account,
    ...(currentBalances[account.name] || {}),
    ...accountMeta[account.name],
  }));
}

function money(value, exact = false) {
  return (exact ? rupeeExact : rupee).format(Number(value || 0));
}

function shortMoney(value) {
  const numeric = Number(value || 0);
  const amount = Math.abs(numeric);
  const sign = numeric < 0 ? "-" : "";
  if (amount >= 10000000) return `${sign}₹${(amount / 10000000).toFixed(amount >= 100000000 ? 0 : 1)}Cr`;
  if (amount >= 100000) return `${sign}₹${(amount / 100000).toFixed(amount >= 1000000 ? 0 : 1)}L`;
  if (amount >= 1000) return `${sign}₹${(amount / 1000).toFixed(amount >= 10000 ? 0 : 1)}K`;
  return `${sign}₹${Math.round(amount)}`;
}

function pct(value, total) {
  if (!total) return 0;
  return Math.min(100, Math.round((value / total) * 100));
}

function setState(patch) {
  state = { ...state, ...patch };
  render();
}

function openModal(type) {
  state.modal = type;
  render();
}

function closeModal() {
  state.modal = null;
  render();
}

function calculateAmount(rawValue) {
  const rawAmount = String(rawValue || "").trim();
  const cleaned = rawAmount.replace(/[^0-9+\-*/().]/g, "");
  if (!cleaned) return NaN;
  let amount = Number(cleaned);
  try {
    if (/[-+*/()]/.test(cleaned)) {
      amount = Function(`"use strict"; return (${cleaned})`)();
    }
  } catch {
    return NaN;
  }
  return Number(amount);
}

function ensureCustomCategory(category) {
  if (!category) return;
  if (!baseCategories.includes(category) && !savedCustomCategories.includes(category)) {
    savedCustomCategories.push(category);
  }
  if (!state.budgets[category]) {
    state.budgets = { ...state.budgets, [category]: 0 };
  }
}

function addTransaction(form, type) {
  const amount = calculateAmount(form.querySelector("[name='amount']").value);
  if (!Number.isFinite(amount) || amount <= 0) return;
  const currency = form.querySelector("[name='currency']")?.value || "INR";
  const rate = Number(form.querySelector("[name='rate']")?.value || 1);
  const category = form.querySelector("[name='newCategory']").value.trim() || form.querySelector("[name='category']").value;
  const account = form.querySelector("[name='account']").value;
  const converted = currency === "INR" ? amount : amount * rate;
  ensureCustomCategory(category);
  const item = {
    id: `manual-${Date.now()}`,
    date: form.querySelector("[name='date']").value,
    account,
    description: form.querySelector("[name='description']").value || (type === "credit" ? "Manual income" : "Manual expense"),
    amount: Math.round(converted * 100) / 100,
    originalAmount: amount,
    originalCurrency: currency,
    type,
    category,
    isTransfer: false,
    isInvestment: isInvestmentCategory(category),
    balance: null,
    source: "manual",
    manual: true,
  };
  state.transactions = [...state.transactions, item].sort((a, b) => a.date.localeCompare(b.date));
  persist();
  closeModal();
}

function updateBudget(category, value) {
  state.budgets = { ...state.budgets, [category]: Number(value || 0) };
  persist();
  render();
}

function updateIncome(value) {
  state.monthlyIncome = Number(value || 0);
  persist();
  render();
}

function updateCategory(id, category) {
  let nextCategory = category;
  if (category === "__new__") {
    const custom = window.prompt("New category name");
    if (!custom?.trim()) {
      render();
      return;
    }
    nextCategory = custom.trim();
    if (!baseCategories.includes(nextCategory) && !savedCustomCategories.includes(nextCategory)) {
      savedCustomCategories.push(nextCategory);
    }
    if (!state.budgets[nextCategory]) {
      state.budgets = { ...state.budgets, [nextCategory]: 0 };
    }
  }
  savedCategoryEdits[id] = nextCategory;
  localStorage.setItem("money-map-category-edits", JSON.stringify(savedCategoryEdits));
  state.transactions = state.transactions.map((item) =>
    item.id === id
      ? {
          ...item,
          category: nextCategory,
          isInvestment: isInvestmentCategory(nextCategory),
          isTransfer: nextCategory === "Internal Transfer",
        }
      : item,
  );
  persist();
  render();
}

function deleteTransaction(id) {
  const item = state.transactions.find((tx) => tx.id === id);
  if (!item?.manual) return;
  state.transactions = state.transactions.filter((tx) => tx.id !== id);
  persist();
  render();
}

function editTransaction(form) {
  const id = form.dataset.editForm;
  const existing = state.transactions.find((item) => item.id === id);
  if (!existing) return;
  const amount = calculateAmount(form.querySelector("[name='amount']").value);
  if (!Number.isFinite(amount) || amount <= 0) return;
  const category = form.querySelector("[name='newCategory']").value.trim() || form.querySelector("[name='category']").value;
  ensureCustomCategory(category);
  const patch = {
    date: form.querySelector("[name='date']").value,
    account: form.querySelector("[name='account']").value,
    description: form.querySelector("[name='description']").value.trim() || existing.description,
    amount: Math.round(amount * 100) / 100,
    type: form.querySelector("[name='type']").value,
    category,
    isTransfer: category === "Internal Transfer",
    isInvestment: isInvestmentCategory(category),
  };
  if (existing.manual) {
    state.transactions = state.transactions.map((item) => (item.id === id ? { ...item, ...patch } : item));
  } else {
    savedTransactionEdits[id] = patch;
    savedCategoryEdits[id] = category;
    localStorage.setItem("money-map-transaction-edits", JSON.stringify(savedTransactionEdits));
    localStorage.setItem("money-map-category-edits", JSON.stringify(savedCategoryEdits));
    state.transactions = state.transactions.map((item) => (item.id === id ? { ...item, ...patch } : item));
  }
  persist();
  closeModal();
}

function icon(label) {
  return `<span class="glyph" aria-hidden="true">${label}</span>`;
}

function periodControl() {
  const options = [
    ["month", "This Month"],
    ["last", "Last Month"],
    ["year", "This Year"],
    ["total", "Total"],
  ];
  return `<div class="segmented">${options
    .map(
      ([value, label]) =>
        `<button class="${state.period === value ? "active" : ""}" data-period="${value}">${label}</button>`,
    )
    .join("")}</div>`;
}

function homeView() {
  const summary = getSummary();
  const totalBalance = accountBalances().reduce((sum, item) => sum + item.balance, 0);
  const savings = summary.income - summary.expenses - summary.investments;
  const split = byCategory();
  const totalExpense = split.reduce((sum, item) => sum + Math.max(item.amount, 0), 0);
  const donutBase = Math.max(1, totalExpense);
  const investmentTotal = summary.investments;

  return `
    <header class="topbar home-topbar">
      <button class="avatar" data-tab="profile" aria-label="Profile">PJ</button>
      <div>
        <h1>Good morning, Priyal</h1>
        <p>Here's your money snapshot</p>
      </div>
    </header>
    ${periodControl()}
    <button class="hero-card balance-only" data-balance-filter>
      <div>
        <p>Money Available Now <span class="info">i</span></p>
        <strong>${money(totalBalance)}</strong>
        <span>Total of all accounts</span><i>›</i>
      </div>
    </button>
    <section class="metric-strip">
      ${metric("↓", "Income", summary.income, "Excl. transfers", "income")}
      ${metric("↑", "Expenses", summary.expenses, `${pct(summary.expenses, summary.income)}% of income`, "expenses")}
      ${metric("₹", "Savings", savings, `${pct(Math.max(savings, 0), summary.income)}% of income`, "savings")}
      ${metric("↗", "Investments", investmentTotal, `${pct(investmentTotal, summary.income)}% of income`, "investments")}
    </section>
    <section class="panel split-panel category-home">
      <div class="panel-title stacked"><h2>Categories</h2>${periodControl()}</div>
      <div class="category-overview">
        <div>
        <div class="donut" style="--a:${pct(Math.max(split[0]?.amount || 0, 0), donutBase)};--b:${pct(Math.max(split[1]?.amount || 0, 0) + Math.max(split[0]?.amount || 0, 0), donutBase)};--c:${pct(Math.max(split[2]?.amount || 0, 0) + Math.max(split[1]?.amount || 0, 0) + Math.max(split[0]?.amount || 0, 0), donutBase)}"></div>
        <div class="donut-total"><b>${money(totalExpense)}</b><small>Net category spend</small></div>
        </div>
        <div class="legend">${split.map((item, index) => `<button data-category-filter="${item.name}"><i class="dot dot-${index % 6}"></i><span>${item.name}</span><b class="${item.amount < 0 ? "refund" : ""}">${item.amount < 0 ? "+" : ""}${money(Math.abs(item.amount))}</b></button>`).join("")}</div>
      </div>
      <button class="link" data-tab="transactions">View full breakdown ›</button>
    </section>
    <section class="panel budget-panel home-budget">
      <div class="panel-title"><h2>Monthly Budget</h2><span>Live</span></div>
      ${budgetRows(split)}
      <button class="link budget-link" data-tab="budgets"><span>View all budgets</span><b>›</b></button>
    </section>
    <section class="investment-card" data-tab="investments">
      <div><h2>Investments Overview</h2><small>Mutual funds and NPS stay separate from expenses</small></div>
      <strong>${money(investmentTotal)}</strong><i>›</i>
    </section>
    <button class="fab" data-modal="expense">+</button>
  `;
}

function metric(mark, title, amount, sub, filter) {
  const attr = filter ? `data-metric-filter="${filter}"` : "";
  return `<button class="metric" ${attr}><span>${mark}</span><b>${title}</b><strong>${money(amount)}</strong><small>${sub}</small></button>`;
}

function metricTrendsView() {
  const items = [
    ["income", "Income"],
    ["expenses", "Expenses"],
    ["savings", "Savings"],
    ["investments", "Investments"],
  ];
  return `<section class="panel full metric-trends">
    <div class="panel-title"><h2>Metric Trends</h2><span>Monthly totals</span></div>
    ${items.map(([kind, label]) => metricTrendCard(kind, label)).join("")}
  </section>`;
}

function metricTrendCard(kind, label) {
  const rows = metricTrendRows(kind);
  const latest = rows.at(-1)?.amount || 0;
  const points = linePointRows(rows, "amount", 300, 104);
  return `<article class="metric-trend-card ${kind}">
    <div class="metric-trend-head"><b>${label}</b><strong>${money(latest)}</strong></div>
    <svg viewBox="0 0 300 126" preserveAspectRatio="none">
      <polyline points="${points.map((point) => `${point.x},${point.y + 10}`).join(" ")}" />
      ${points.map((point) => `<circle cx="${point.x}" cy="${point.y + 10}" r="3.2" />`).join("")}
    </svg>
    <div class="metric-axis">${rows.map((row) => `<span>${monthLabel(row.month)}</span>`).join("")}</div>
    <div class="metric-months">${rows.map((row) => `<p><span>${monthLabel(row.month)}</span><b>${money(row.amount)}</b></p>`).join("")}</div>
  </article>`;
}

function balancesBreakdownView() {
  const accounts = accountBalances();
  const totalBalance = accounts.reduce((sum, account) => sum + account.balance, 0);
  return `<section class="account-list balance-breakdown">
    ${accounts
      .map(
        (account) => `
      <button class="account-row" data-account-filter="${account.name}">
        <span class="bank-logo ${account.name.toLowerCase()}" style="--bank:${account.color}">${account.name === "DCB" ? "DCB" : account.name.slice(0, 1)}</span>
        <span><b>${account.name}</b><small>${account.sub} • •••• ${account.mask}</small></span>
        <strong>${money(account.balance, account.name !== "HDFC")}</strong>
        <i>›</i>
      </button>`,
      )
      .join("")}
    <div class="total-row"><span>Total Balance</span><b>${money(totalBalance)}</b></div>
  </section>`;
}

function budgetRows(split = byCategory()) {
  const spendByCat = Object.fromEntries(split.map((item) => [item.name, item.amount]));
  return Object.entries(state.budgets)
    .slice(0, 5)
    .map(([category, budget]) => {
      const spent = spendByCat[category] || 0;
      const used = pct(spent, budget);
      const status = used >= 100 ? "danger" : used >= 80 ? "warn" : "ok";
      return `<div class="budget-mini ${status}">
        <span>${category}</span><b>${used}%</b>
        <i><em style="width:${Math.min(100, used)}%"></em></i>
        <small>${money(spent)} of ${money(budget)}</small>
      </div>`;
    })
    .join("");
}

function transactionsView() {
  const filter = state.txFilter;
  if (filter?.kind === "balances") {
    return `
      ${screenHeader("Account Balances", "Tap an account for detailed transactions")}
      ${balancesBreakdownView()}
    `;
  }
  const filtered = state.transactions
    .filter((item) => {
      const q = state.search.toLowerCase();
      const matchesSearch = !q || `${item.description} ${item.category} ${item.account}`.toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (!filter) return true;
      if (filter.kind === "balances") return false;
      if (filter.kind === "account") return item.account === filter.value;
      if (filter.kind === "income") return inRange(item) && item.type === "credit" && !item.isTransfer && !item.isInvestment;
      if (filter.kind === "expenses") return inRange(item) && item.type === "debit" && !item.isTransfer && !item.isInvestment;
      if (filter.kind === "savings") return inRange(item) && !item.isTransfer;
      if (filter.kind === "investments") return inRange(item) && item.isInvestment;
      if (filter.kind === "category") return inRange(item) && !item.isTransfer && !item.isInvestment && item.category === filter.value;
      return true;
    })
    .slice()
    .reverse()
    .slice(0, 160);
  const periodSummary = getSummary(periodTransactions());
  const accountBalance = filter?.kind === "account" ? accountBalances().find((account) => account.name === filter.value)?.balance : null;
  const total = filter?.kind === "account"
    ? accountBalance || 0
    : filter?.kind === "savings"
      ? periodSummary.income - periodSummary.expenses - periodSummary.investments
      : filtered.reduce((sum, item) => {
          if (filter?.kind === "category") return sum + (item.type === "debit" ? item.amount : -item.amount);
          return sum + item.amount;
        }, 0);
  const breakdownLabel = filter?.kind === "account" ? "Current balance" : `${filtered.length} transactions`;
  return `
    ${screenHeader(filter?.label || "Transactions", filter ? `${filter.kind === "account" ? "Account activity" : filterPeriodLabel()} breakdown` : "Search, tag, and reconcile imported entries")}
    ${filter ? `<section class="breakdown-head"><div><span>${breakdownLabel}</span><strong>${money(total, filter.kind === "account" ? filter.value !== "HDFC" : total < 1000)}</strong></div><button class="clear-filter" data-clear-filter>View all transactions</button></section>` : ""}
    ${filter?.kind === "balances" ? balancesBreakdownView() : ""}
    ${["income", "expenses", "savings", "investments"].includes(filter?.kind) ? metricTrendCard(filter.kind, filter.label) : ""}
    ${filter?.kind === "category" ? categoryBreakdownView(filter.value) : ""}
    <div class="search-row">
      <input placeholder="Search merchant, category, account" value="${state.search}" data-search />
      <button data-modal="expense">Add</button>
    </div>
    <div class="notice">Internal transfers are excluded from income and budgets. Category guesses can be corrected by adding cleaner manual entries.</div>
    <section class="feed">
      ${filtered
        .map(
          (item) => `<article class="txn ${item.type}">
        <span class="txn-icon">${item.type === "credit" ? "↓" : "↑"}</span>
        <div><b>${item.description}</b><small>${item.account} • ${item.isTransfer ? "Transfer excluded" : item.source}</small><time>${item.date}</time>
          <select class="category-edit" data-cat-id="${item.id}">
            ${categoryOptions().map((cat) => `<option value="${cat}" ${item.category === cat ? "selected" : ""}>${cat}</option>`).join("")}
            <option value="__new__">+ New category</option>
          </select>
          <button class="edit-entry" data-edit-tx="${item.id}">Edit entry</button>
          ${item.manual ? `<button class="delete-entry" data-delete-tx="${item.id}">Delete added entry</button>` : ""}
        </div>
        <strong>${item.type === "credit" ? "+" : "-"} ${money(item.amount, item.amount < 1000)}</strong>
      </article>`,
        )
        .join("")}
    </section>
  `;
}

function categoryBreakdownView(category) {
  const rows = categoryTrendRows(category);
  const width = 300;
  const height = 118;
  return `<section class="panel full category-breakdown">
    <div class="panel-title">
      <h2>${category} Trend</h2>
      <select data-category-frequency>
        <option value="monthly" ${state.categoryFrequency === "monthly" ? "selected" : ""}>Monthly</option>
        <option value="weekly" ${state.categoryFrequency === "weekly" ? "selected" : ""}>Weekly</option>
      </select>
    </div>
    <div class="category-chart">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <g class="trend-grid"><path d="M0 24 H300" /><path d="M0 64 H300" /><path d="M0 104 H300" /></g>
        <polyline points="${simpleLinePoints(rows, "amount", width, height)}" />
      </svg>
      <div class="trend-labels">${rows.map((row) => `<span>${state.categoryFrequency === "weekly" ? row.period.slice(5) : monthLabel(row.period)}</span>`).join("")}</div>
    </div>
    <div class="category-periods">${rows.map((row) => `<p><span>${state.categoryFrequency === "weekly" ? row.period : monthLabel(row.period)}</span><b>${money(row.amount)}</b></p>`).join("")}</div>
  </section>`;
}

function budgetsView() {
  const split = byCategory();
  const spendByCat = Object.fromEntries(split.map((item) => [item.name, item.amount]));
  return `
    ${screenHeader("Budgets", "Set monthly guardrails by category")}
    <section class="panel full">
      ${Object.entries(state.budgets)
        .map(([category, budget]) => {
          const spent = spendByCat[category] || 0;
          const used = pct(spent, budget);
          const message = used >= 100 ? "Exceeded" : used >= 80 ? "Approaching" : "On track";
          return `<label class="budget-editor">
            <span><b>${category}</b><small>${message} • ${money(spent)} spent</small></span>
            <input type="number" value="${budget}" min="0" step="500" data-budget="${category}" />
            <i><em style="width:${Math.min(100, used)}%"></em></i>
          </label>`;
        })
        .join("")}
    </section>
  `;
}

function investmentsView() {
  const items = state.transactions.filter((item) => item.isInvestment).slice().reverse().slice(0, 80);
  const total = items.reduce((sum, item) => sum + (item.type === "debit" ? item.amount : -item.amount), 0);
  return `
    ${screenHeader("Investments", "Mutual funds, NPS and redemptions")}
    <section class="hero-card compact"><div><p>Net investment activity</p><strong>${money(total)}</strong><span>For selected imported history</span></div></section>
    <section class="feed">${items
      .map(
        (item) => `<article class="txn ${item.type}">
          <span class="txn-icon">↗</span><div><b>${item.description}</b><small>${item.account} • ${item.category}</small><time>${item.date}</time></div>
          <strong>${item.type === "credit" ? "+" : "-"} ${money(item.amount)}</strong>
        </article>`,
      )
      .join("")}</section>
  `;
}

function profileView() {
  return `
    ${screenHeader("Tools", "Income, currency, import notes")}
    <section class="panel full">
      <label class="income-setter"><span><b>Expected monthly income</b><small>Used for savings planning</small></span><input type="number" value="${state.monthlyIncome}" data-income /></label>
      <button class="primary wide" data-modal="income">Add monthly income</button>
      <button class="secondary wide" data-modal="currency">Currency converter</button>
    </section>
    ${importView()}
    ${trendsView()}
    <section class="panel full notes">
      <h2>Import notes</h2>
      ${seedData.notes.map((note) => `<p>${note}</p>`).join("")}
      <p><b>${state.transactions.length}</b> transactions loaded across HDFC, Kotak, DCB, and your June-November 2024 historical summary.</p>
    </section>
  `;
}

function importView() {
  return `<section class="panel full import-panel">
    <div>
      <h2>Import Monthly Statements</h2>
      <p>Add future HDFC, Kotak, or DCB statements to keep the tracker current.</p>
    </div>
    <label class="import-drop">
      <input type="file" accept=".pdf,.csv,.xlsx" multiple data-import-files />
      <span>Choose files</span>
      <small>PDF, CSV, or Excel statements</small>
    </label>
    <div class="import-status">New imports will be reviewed before they affect income, expenses, or balances.</div>
  </section>`;
}

function trendsView() {
  const count = state.trend === "4w" ? 1 : state.trend === "6m" ? 6 : state.trend === "annual" ? 12 : 3;
  const rows = rollingMonths(count);
  const width = 300;
  const height = 128;
  return `<section class="panel full trend-panel">
    <div class="panel-title">
      <h2>Rolling Trend</h2>
      <select data-trend>
        <option value="3m" ${state.trend === "3m" ? "selected" : ""}>3 months</option>
        <option value="4w" ${state.trend === "4w" ? "selected" : ""}>4 weeks</option>
        <option value="6m" ${state.trend === "6m" ? "selected" : ""}>6 months</option>
        <option value="annual" ${state.trend === "annual" ? "selected" : ""}>Annual</option>
      </select>
    </div>
    <div class="trend-chart">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <g class="trend-grid"><path d="M0 20 H300" /><path d="M0 64 H300" /><path d="M0 108 H300" /></g>
        <polyline class="trend-income" points="${trendLinePoints(rows, "income", width, height)}" />
        <polyline class="trend-expenses" points="${trendLinePoints(rows, "expenses", width, height)}" />
        <polyline class="trend-savings" points="${trendLinePoints(rows, "savings", width, height)}" />
      </svg>
      <div class="trend-labels">${rows.map((row) => `<span>${monthLabel(row.month)}</span>`).join("")}</div>
    </div>
    <div class="trend-legend">
      <span><i class="income"></i>Income</span>
      <span><i class="expenses"></i>Expenses</span>
      <span><i class="savings"></i>Savings</span>
    </div>
    <div class="trend-summary">
      ${rows
        .map(
          (row) => `<p><b>${monthLabel(row.month)}</b><span>${money(row.income)} in</span><span>${money(row.expenses)} out</span><span>${money(row.savings)} saved</span></p>`,
        )
        .join("")}
    </div>
  </section>`;
}

function screenHeader(title, sub) {
  return `<header class="subheader"><button class="round ghost" data-back>‹</button><div><h1>${title}</h1><p>${sub}</p></div></header>`;
}

function modal() {
  if (!state.modal) return "";
  if (state.modal.startsWith("edit:")) {
    const id = state.modal.slice(5);
    const item = state.transactions.find((tx) => tx.id === id);
    if (!item) return "";
    return `<div class="modal-backdrop"><form class="sheet entry-sheet" data-edit-form="${item.id}">
      <button type="button" class="close" data-close>×</button>
      <h2>Edit transaction</h2>
      <label class="amount-field">Amount or calculation<input name="amount" inputmode="text" autocomplete="off" enterkeyhint="done" value="${item.amount}" data-calc-input required /></label>
      <output class="calc-preview" data-calc-preview>${money(item.amount, true)}</output>
      <label>Description<input name="description" value="${item.description.replaceAll('"', "&quot;")}" /></label>
      <div class="form-grid even">
        <label>Date<input name="date" type="date" value="${item.date}" /></label>
        <label>Type<select name="type"><option value="debit" ${item.type === "debit" ? "selected" : ""}>Expense</option><option value="credit" ${item.type === "credit" ? "selected" : ""}>Income</option></select></label>
      </div>
      <div class="form-grid even">
        <label>Account<select name="account">${["HDFC", "Kotak", "DCB"].map((account) => `<option ${item.account === account ? "selected" : ""}>${account}</option>`).join("")}</select></label>
        <label>Category<select name="category">${categoryOptions().map((cat) => `<option value="${cat}" ${item.category === cat ? "selected" : ""}>${cat}</option>`).join("")}</select></label>
      </div>
      <label>New custom category<input name="newCategory" placeholder="Optional" /></label>
      <button class="primary" type="submit">Save changes</button>
    </form></div>`;
  }
  if (state.modal === "currency") {
    return `<div class="modal-backdrop"><form class="sheet entry-sheet" data-currency-form>
      <button type="button" class="close" data-close>×</button>
      <h2>Currency converter</h2>
    <div class="form-grid even">
      <label>Amount<input type="number" name="amount" value="100" /></label>
      <label>From<select name="from"><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option></select></label>
    </div>
    <label>Rate to INR<input type="number" name="rate" value="83.5" step="0.01" /></label>
      <output data-converted>₹8,350</output>
      <button class="primary" type="button" data-close>Done</button>
    </form></div>`;
  }
  const type = state.modal === "income" ? "credit" : "debit";
  return `<div class="modal-backdrop"><form class="sheet entry-sheet" data-add-form="${type}">
    <button type="button" class="close" data-close>×</button>
    <h2>${type === "credit" ? "Add income" : "Add daily expense"}</h2>
    <label class="amount-field">Amount or calculation<input name="amount" inputmode="text" autocomplete="off" enterkeyhint="done" placeholder="450 + 80 / 2" data-calc-input required /></label>
    <output class="calc-preview" data-calc-preview>Enter an amount</output>
    <label>Description<input name="description" placeholder="${type === "credit" ? "Salary / freelance / refund" : "Lunch, cab, shopping"}" /></label>
    <div class="form-grid even">
      <label>Date<input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}" /></label>
      <label>Account<select name="account"><option>HDFC</option><option selected>Kotak</option><option>DCB</option></select></label>
    </div>
    <div class="form-grid even">
      <label>Currency<select name="currency"><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option></select></label>
      <label>Rate to INR<input name="rate" type="number" value="1" step="0.01" /></label>
    </div>
    <label>Category<select name="category">${categoryOptions().map((cat) => `<option>${cat}</option>`).join("")}</select></label>
    <label>New custom category<input name="newCategory" placeholder="Optional" /></label>
    <button class="primary" type="submit">Save entry</button>
  </form></div>`;
}

function bottomNav() {
  const tabs = [
    ["home", "⌂", "Home"],
    ["transactions", "▤", "Transactions"],
    ["budgets", "◔", "Budgets"],
    ["investments", "↗", "Investments"],
    ["profile", "PJ", "Profile"],
  ];
  return `<nav class="bottom-nav">${tabs
    .map(([tab, mark, label]) => `<button class="${state.tab === tab ? "active" : ""}" data-tab="${tab}"><span>${mark}</span>${label}</button>`)
    .join("")}</nav>`;
}

function render() {
  let view = "";
  if (state.tab === "home") view = homeView();
  if (state.tab === "transactions") view = transactionsView();
  if (state.tab === "budgets") view = budgetsView();
  if (state.tab === "investments") view = investmentsView();
  if (state.tab === "profile") view = profileView();
  app.innerHTML = `<main class="phone-shell">${view}</main>${bottomNav()}${modal()}`;
}

document.addEventListener("click", (event) => {
  const tab = event.target.closest("[data-tab]");
  if (tab) {
    setState({ tab: tab.dataset.tab, modal: null, txFilter: tab.dataset.tab === "transactions" ? state.txFilter : null, backFilter: null });
    return;
  }

  if (event.target.closest("[data-back]")) {
    if (state.backFilter) {
      setState({ tab: "transactions", txFilter: state.backFilter, backFilter: null, modal: null });
    } else {
      setState({ tab: "home", txFilter: null, backFilter: null, modal: null });
    }
    return;
  }

  const metricFilter = event.target.closest("[data-metric-filter]");
  if (metricFilter) {
    const kind = metricFilter.dataset.metricFilter;
    const labels = {
      income: "Income",
      expenses: "Expenses",
      savings: "Savings",
      investments: "Investments",
    };
    setState({ tab: "transactions", txFilter: { kind, label: labels[kind] || "Transactions", period: state.period }, backFilter: null, modal: null });
    return;
  }

  if (event.target.closest("[data-balance-filter]")) {
    setState({ tab: "transactions", txFilter: { kind: "balances", label: "Account Balances" }, backFilter: null, modal: null });
    return;
  }

  const accountFilter = event.target.closest("[data-account-filter]");
  if (accountFilter) {
    const account = accountFilter.dataset.accountFilter;
    const backFilter = state.txFilter?.kind === "balances" ? state.txFilter : null;
    setState({ tab: "transactions", txFilter: { kind: "account", value: account, label: `${account} Transactions` }, backFilter, modal: null });
    return;
  }

  if (event.target.closest("[data-clear-filter]")) {
    setState({ txFilter: null, backFilter: null });
    return;
  }

  const categoryFilter = event.target.closest("[data-category-filter]");
  if (categoryFilter) {
    const category = categoryFilter.dataset.categoryFilter;
    setState({ tab: "transactions", txFilter: { kind: "category", value: category, label: `${category} Expenses`, period: state.period }, backFilter: null, modal: null });
    return;
  }

  const deleteButton = event.target.closest("[data-delete-tx]");
  if (deleteButton) {
    deleteTransaction(deleteButton.dataset.deleteTx);
    return;
  }

  const editButton = event.target.closest("[data-edit-tx]");
  if (editButton) {
    openModal(`edit:${editButton.dataset.editTx}`);
    return;
  }

  const period = event.target.closest("[data-period]");
  if (period) {
    setState({ period: period.dataset.period });
    return;
  }

  const modalTrigger = event.target.closest("[data-modal]");
  if (modalTrigger) {
    openModal(modalTrigger.dataset.modal);
    return;
  }

  if (event.target.closest("[data-close]") || event.target.classList.contains("modal-backdrop")) {
    closeModal();
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-search]")) {
    state.search = event.target.value;
    render();
  }
  if (event.target.matches("[data-import-files]")) {
    const count = event.target.files?.length || 0;
    const status = document.querySelector(".import-status");
    if (status) status.textContent = count ? `${count} file${count === 1 ? "" : "s"} selected for future import review.` : "No files selected.";
  }

  const currencyForm = event.target.closest("[data-currency-form]");
  if (currencyForm) {
    const amount = Number(currencyForm.amount.value || 0);
    const rate = Number(currencyForm.rate.value || 0);
    currencyForm.querySelector("[data-converted]").textContent = money(amount * rate, true);
  }
  if (event.target.matches("[data-calc-input]")) {
    const form = event.target.closest("form");
    const preview = form?.querySelector("[data-calc-preview]");
    if (preview) {
      const amount = calculateAmount(event.target.value);
      preview.textContent = Number.isFinite(amount) && amount > 0 ? money(amount, true) : "Check calculation";
    }
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-trend]")) setState({ trend: event.target.value });
  if (event.target.matches("[data-category-frequency]")) setState({ categoryFrequency: event.target.value });
  if (event.target.matches("[data-income]")) updateIncome(event.target.value);
  if (event.target.matches("[data-budget]")) updateBudget(event.target.dataset.budget, event.target.value);
  if (event.target.matches("[data-cat-id]")) updateCategory(event.target.dataset.catId, event.target.value);
});

document.addEventListener("submit", (event) => {
  const editForm = event.target.closest("[data-edit-form]");
  if (editForm) {
    event.preventDefault();
    editTransaction(editForm);
    return;
  }
  const form = event.target.closest("[data-add-form]");
  if (!form) return;
  event.preventDefault();
  addTransaction(form, form.dataset.addForm);
});

render();
