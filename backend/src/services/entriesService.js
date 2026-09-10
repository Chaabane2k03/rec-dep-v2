const prisma = require("../prisma");
const dayjs = require("dayjs");
const { buildDateRange, normalizePeriod } = require("../utils/dateRange");

function parseAmount(value) {
  return Number(value);
}

function normalizeIncome(income) {
  return {
    id: income.id,
    type: "income",
    amount: parseAmount(income.amount),
    tpeAmount: parseAmount(income.tpeAmount),
    date: income.date,
    reason: income.reason,
    createdAt: income.createdAt,
    updatedAt: income.updatedAt,
  };
}

function normalizeExpense(expense) {
  return {
    id: expense.id,
    type: "expense",
    amount: parseAmount(expense.amount),
    date: expense.date,
    reason: expense.reason,
    hasInvoice: expense.hasInvoice,
    category: expense.category,
    employeeName: expense.employeeName,
    createdAt: expense.createdAt,
    updatedAt: expense.updatedAt,
  };
}

function toDateOrFail(raw) {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    const error = new Error("Date invalide.");
    error.statusCode = 400;
    throw error;
  }
  return date;
}

function parsePositiveInt(value, fallback, { min = 1, max = Infinity } = {}) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

async function listEntries(query, options = {}) {
  const { paginate = true } = options;
  const period = normalizePeriod(query.period);
  const { start, end } = buildDateRange({
    period,
    date: query.date,
    startDate: query.startDate,
    endDate: query.endDate,
  });

  const expenseCategories = query.expenseCategory
    ? Array.isArray(query.expenseCategory)
      ? query.expenseCategory
      : query.expenseCategory.split(",")
    : [];

  const [incomes, expenses] = await Promise.all([
    prisma.income.findMany({
      where: { date: { gte: start, lte: end } },
      orderBy: { date: "asc" },
    }),
    prisma.expense.findMany({
      where: {
        date: { gte: start, lte: end },
        ...(expenseCategories.length > 0 && !expenseCategories.includes("all")
          ? { category: { in: expenseCategories } }
          : {}),
      },
      orderBy: { date: "asc" },
    }),
  ]);

  const sortBy = query.sortBy === "createdAt" ? "createdAt" : "date";
  const sortFactor = query.sortOrder === "desc" ? -1 : 1;

  let entries = [...incomes.map(normalizeIncome), ...expenses.map(normalizeExpense)].sort((a, b) => {
    const timeDiff = new Date(a[sortBy]).getTime() - new Date(b[sortBy]).getTime();
    return timeDiff * sortFactor || a.id - b.id;
  });

  if (query.type === "income" || query.type === "expense") {
    entries = entries.filter((entry) => entry.type === query.type);
  }

  if (query.type !== "income" && query.invoice) {
    if (query.invoice === "with") {
      entries = entries.filter((entry) => entry.type !== "expense" || entry.hasInvoice);
    }
    if (query.invoice === "without") {
      entries = entries.filter((entry) => entry.type !== "expense" || !entry.hasInvoice);
    }
  }

  if (query.reason) {
    const needle = String(query.reason).trim().toLowerCase();
    if (needle) {
      entries = entries.filter((entry) => entry.reason.toLowerCase().includes(needle));
    }
  }

  const total = entries.length;

  const hasPagination =
    paginate &&
    query.pageSize !== undefined &&
    query.pageSize !== null &&
    query.pageSize !== "";

  let page = 1;
  let pageSize = 0;
  let totalPages = 1;

  if (hasPagination) {
    pageSize = parsePositiveInt(query.pageSize, 20, { max: 100 });
    page = parsePositiveInt(query.page, 1);
    totalPages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, totalPages);
    entries = entries.slice((page - 1) * pageSize, page * pageSize);
  }

  return {
    period,
    range: { start, end },
    entries,
    total,
    page,
    pageSize: hasPagination ? pageSize : total,
    totalPages,
  };
}

async function assertPreviousDayIncomeExists(date, excludeId = null) {
  const target = dayjs(date);
  const previous = target.subtract(1, "day");
  const wherePrev = {
    date: { gte: previous.startOf("day").toDate(), lte: previous.endOf("day").toDate() },
  };
  if (excludeId != null) {
    wherePrev.NOT = { id: Number(excludeId) };
  }

  const prevCount = await prisma.income.count({ where: wherePrev });
  if (prevCount > 0) return;

  const whereAny = excludeId != null ? { NOT: { id: Number(excludeId) } } : {};
  const otherCount = await prisma.income.count({ where: whereAny });
  if (otherCount === 0) return;

  const error = new Error(
    `Impossible d'ajouter une recette le ${target.format("DD/MM/YYYY")} : ajoutez d'abord au moins une recette la veille (${previous.format("DD/MM/YYYY")}).`
  );
  error.statusCode = 400;
  throw error;
}

async function createIncome(data) {
  const cashAmount = data.amount - data.tpeAmount;
  if (cashAmount < 0) {
    const error = new Error("Le montant TPE ne peut pas être supérieur au montant total.");
    error.statusCode = 400;
    throw error;
  }
  const date = toDateOrFail(data.date);
  await assertPreviousDayIncomeExists(date);
  const income = await prisma.income.create({
    data: {
      amount: cashAmount,
      tpeAmount: data.tpeAmount,
      date,
      reason: data.reason,
    },
  });
  return normalizeIncome(income);
}

async function updateIncome(id, data) {
  const cashAmount = data.amount - data.tpeAmount;
  if (cashAmount < 0) {
    const error = new Error("Le montant TPE ne peut pas être supérieur au montant total.");
    error.statusCode = 400;
    throw error;
  }
  const date = toDateOrFail(data.date);
  await assertPreviousDayIncomeExists(date, id);
  const income = await prisma.income.update({
    where: { id: Number(id) },
    data: {
      amount: cashAmount,
      tpeAmount: data.tpeAmount,
      date,
      reason: data.reason,
    },
  });
  return normalizeIncome(income);
}

async function deleteIncome(id) {
  await prisma.income.delete({ where: { id: Number(id) } });
}

async function createExpense(data) {
  const expense = await prisma.expense.create({
    data: {
      amount: data.amount,
      date: toDateOrFail(data.date),
      reason: data.reason,
      hasInvoice: data.hasInvoice,
      category: data.category,
      employeeName: data.employeeName,
    },
  });
  return normalizeExpense(expense);
}

async function updateExpense(id, data) {
  const expense = await prisma.expense.update({
    where: { id: Number(id) },
    data: {
      amount: data.amount,
      date: toDateOrFail(data.date),
      reason: data.reason,
      hasInvoice: data.hasInvoice,
      category: data.category,
      employeeName: data.employeeName,
    },
  });
  return normalizeExpense(expense);
}

async function deleteExpense(id) {
  await prisma.expense.delete({ where: { id: Number(id) } });
}

async function getSummary(query) {
  const { entries, range, period } = await listEntries(query, { paginate: false });
  const totals = entries.reduce(
    (acc, item) => {
      if (item.type === "income") {
        acc.totalIncome += item.amount;
        acc.totalTpe += item.tpeAmount;
      } else {
        acc.totalExpense += item.amount;
        if (item.hasInvoice) {
          acc.expenseWithInvoice += item.amount;
        } else {
          acc.expenseWithoutInvoice += item.amount;
        }
        if (item.category === "EXCEPTIONAL") {
          acc.expenseExceptional += item.amount;
        } else if (item.category === "AVANCE") {
          acc.expenseAvance += item.amount;
      } else if (item.category === "VERSEMENT") {
        acc.expenseVersement += item.amount;
      } else {
        acc.expenseStandard += item.amount;
      }
    }
    return acc;
  },
  {
    totalIncome: 0,
    totalTpe: 0,
    totalExpense: 0,
    expenseWithInvoice: 0,
    expenseWithoutInvoice: 0,
    expenseStandard: 0,
    expenseExceptional: 0,
    expenseAvance: 0,
    expenseVersement: 0,
  },
  );

  return {
    period,
    range,
    totals: {
      ...totals,
      balance: totals.totalIncome - totals.totalExpense,
    },
  };
}

async function getRecentEntries() {
  const [incomeByDate, expenseByDate, incomeByCreatedAt, expenseByCreatedAt] = await Promise.all([
    prisma.income.findFirst({ orderBy: { date: "desc" } }),
    prisma.expense.findFirst({ orderBy: { date: "desc" } }),
    prisma.income.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.expense.findFirst({ orderBy: { createdAt: "desc" } }),
  ]);
  return {
    byDate: {
      income: incomeByDate ? normalizeIncome(incomeByDate) : null,
      expense: expenseByDate ? normalizeExpense(expenseByDate) : null,
    },
    byAddedAt: {
      income: incomeByCreatedAt ? normalizeIncome(incomeByCreatedAt) : null,
      expense: expenseByCreatedAt ? normalizeExpense(expenseByCreatedAt) : null,
    },
  };
}

async function getUniqueEmployees() {
  const employees = await prisma.expense.findMany({
    where: { category: "AVANCE", employeeName: { not: null } },
    select: { employeeName: true },
    distinct: ["employeeName"],
  });
  return employees.map(e => e.employeeName).filter(Boolean).sort();
}

module.exports = {
  listEntries,
  createIncome,
  updateIncome,
  deleteIncome,
  createExpense,
  updateExpense,
  deleteExpense,
  getSummary,
  getRecentEntries,
  getUniqueEmployees,
};
