const prisma = require("../prisma");
const { buildDateRange, normalizePeriod } = require("../utils/dateRange");

function parseAmount(value) {
  return Number(value);
}

function normalizeIncome(income) {
  return {
    id: income.id,
    type: "income",
    amount: parseAmount(income.amount),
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

async function listEntries(query) {
  const period = normalizePeriod(query.period);
  const { start, end } = buildDateRange({
    period,
    date: query.date,
    startDate: query.startDate,
    endDate: query.endDate,
  });

  const [incomes, expenses] = await Promise.all([
    prisma.income.findMany({
      where: { date: { gte: start, lte: end } },
      orderBy: { date: "asc" },
    }),
    prisma.expense.findMany({
      where: {
        date: { gte: start, lte: end },
        ...(query.expenseCategory === "STANDARD" || query.expenseCategory === "EXCEPTIONAL"
          ? { category: query.expenseCategory }
          : {}),
      },
      orderBy: { date: "asc" },
    }),
  ]);

  let entries = [...incomes.map(normalizeIncome), ...expenses.map(normalizeExpense)].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );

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

  return {
    period,
    range: { start, end },
    entries,
  };
}

async function createIncome(data) {
  const income = await prisma.income.create({
    data: {
      amount: data.amount,
      date: toDateOrFail(data.date),
      reason: data.reason,
    },
  });
  return normalizeIncome(income);
}

async function updateIncome(id, data) {
  const income = await prisma.income.update({
    where: { id: Number(id) },
    data: {
      amount: data.amount,
      date: toDateOrFail(data.date),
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
    },
  });
  return normalizeExpense(expense);
}

async function deleteExpense(id) {
  await prisma.expense.delete({ where: { id: Number(id) } });
}

async function getSummary(query) {
  const { entries, range, period } = await listEntries(query);
  const totals = entries.reduce(
    (acc, item) => {
      if (item.type === "income") {
        acc.totalIncome += item.amount;
      } else {
        acc.totalExpense += item.amount;
        if (item.hasInvoice) {
          acc.expenseWithInvoice += item.amount;
        } else {
          acc.expenseWithoutInvoice += item.amount;
        }
        if (item.category === "EXCEPTIONAL") {
          acc.expenseExceptional += item.amount;
        } else {
          acc.expenseStandard += item.amount;
        }
      }
      return acc;
    },
    {
      totalIncome: 0,
      totalExpense: 0,
      expenseWithInvoice: 0,
      expenseWithoutInvoice: 0,
      expenseStandard: 0,
      expenseExceptional: 0,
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

module.exports = {
  listEntries,
  createIncome,
  updateIncome,
  deleteIncome,
  createExpense,
  updateExpense,
  deleteExpense,
  getSummary,
};
