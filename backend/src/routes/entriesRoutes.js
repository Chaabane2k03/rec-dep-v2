const express = require("express");
const {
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
} = require("../services/entriesService");
const { streamReportPdf, streamAvanceExpensesPdf } = require("../services/pdfService");
const { incomeSchema, expenseSchema, parseWithSchema } = require("../utils/schemas");

const router = express.Router();

router.get("/entries", async (req, res, next) => {
  try {
    const result = await listEntries(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.get("/summary", async (req, res, next) => {
  try {
    const result = await getSummary(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.get("/recent", async (req, res, next) => {
  try {
    const result = await getRecentEntries();
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.get("/employees", async (req, res, next) => {
  try {
    const employees = await getUniqueEmployees();
    res.json(employees);
  } catch (error) {
    next(error);
  }
});

router.post("/incomes", async (req, res, next) => {
  try {
    const payload = parseWithSchema(incomeSchema, req.body);
    const income = await createIncome(payload);
    res.status(201).json(income);
  } catch (error) {
    next(error);
  }
});

router.put("/incomes/:id", async (req, res, next) => {
  try {
    const payload = parseWithSchema(incomeSchema, req.body);
    const income = await updateIncome(req.params.id, payload);
    res.json(income);
  } catch (error) {
    next(error);
  }
});

router.delete("/incomes/:id", async (req, res, next) => {
  try {
    await deleteIncome(req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post("/expenses", async (req, res, next) => {
  try {
    const payload = parseWithSchema(expenseSchema, req.body);
    const expense = await createExpense(payload);
    res.status(201).json(expense);
  } catch (error) {
    next(error);
  }
});

router.put("/expenses/:id", async (req, res, next) => {
  try {
    const payload = parseWithSchema(expenseSchema, req.body);
    const expense = await updateExpense(req.params.id, payload);
    res.json(expense);
  } catch (error) {
    next(error);
  }
});

router.delete("/expenses/:id", async (req, res, next) => {
  try {
    await deleteExpense(req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

const { getStatus, createDatabaseDump, syncPendingBackupsToDrive } = require("../services/cronService");

router.get("/reports/pdf", async (req, res, next) => {
  try {
    await streamReportPdf(res, req.query);
  } catch (error) {
    next(error);
  }
});

router.get("/reports/avances/pdf", async (req, res, next) => {
  try {
    await streamAvanceExpensesPdf(res);
  } catch (error) {
    next(error);
  }
});

// Backup routes
router.get("/backup/status", (req, res) => {
  res.json(getStatus());
});

router.post("/backup/now", async (req, res) => {
  try {
    await createDatabaseDump();
    res.json({ success: true, status: getStatus() });
  } catch (error) {
    res.status(500).json({ error: error.message, status: getStatus() });
  }
});

router.post("/backup/sync", async (req, res) => {
  try {
    const result = await syncPendingBackupsToDrive();
    res.json({ success: true, result, status: getStatus() });
  } catch (error) {
    res.status(500).json({ error: error.message, status: getStatus() });
  }
});

module.exports = router;

