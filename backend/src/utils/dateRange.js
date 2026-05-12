const dayjs = require("dayjs");
const isoWeek = require("dayjs/plugin/isoWeek");

dayjs.extend(isoWeek);

function buildDateRange({ period, date, startDate, endDate }) {
  if (period === "range") {
    if (!startDate || !endDate) {
      throw new Error("Pour une plage personnalisée, startDate et endDate sont obligatoires.");
    }
    const start = dayjs(startDate).startOf("day");
    const end = dayjs(endDate).endOf("day");
    if (!start.isValid() || !end.isValid() || end.isBefore(start)) {
      throw new Error("Plage de dates invalide.");
    }
    return { start: start.toDate(), end: end.toDate() };
  }

  const base = date ? dayjs(date) : dayjs();
  if (!base.isValid()) {
    throw new Error("Date invalide.");
  }

  if (period === "day") {
    return { start: base.startOf("day").toDate(), end: base.endOf("day").toDate() };
  }

  if (period === "week") {
    return { start: base.startOf("isoWeek").toDate(), end: base.endOf("isoWeek").toDate() };
  }

  return { start: base.startOf("month").toDate(), end: base.endOf("month").toDate() };
}

function normalizePeriod(input) {
  const allowed = new Set(["day", "week", "month", "range"]);
  return allowed.has(input) ? input : "month";
}

module.exports = {
  buildDateRange,
  normalizePeriod,
};
