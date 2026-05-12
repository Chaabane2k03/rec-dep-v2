const PDFDocument = require("pdfkit");
const { listEntries } = require("./entriesService");
const dayjs = require("dayjs");

function formatCurrency(value) {
  return `${value.toFixed(3)} TND`;
}

function formatDate(value) {
  return dayjs(value).format("DD/MM/YYYY HH:mm");
}

async function streamReportPdf(res, query) {
  const data = await listEntries({
    period: "range",
    startDate: query.startDate,
    endDate: query.endDate,
    type: query.type || "all",
    invoice: query.invoice || "all",
  });

  const doc = new PDFDocument({ margin: 40, size: "A4" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=rapport-sidi-ali.pdf");
  doc.pipe(res);

  doc.fontSize(18).text("Restaurant Sidi Ali", { align: "center" });
  doc.moveDown(0.5);
  doc.fontSize(13).text("Rapport recettes / depenses", { align: "center" });
  doc
    .fontSize(10)
    .fillColor("#444444")
    .text(`Periode: ${dayjs(data.range.start).format("DD/MM/YYYY")} - ${dayjs(data.range.end).format("DD/MM/YYYY")}`, {
      align: "center",
    });
  doc.moveDown();
  doc.fillColor("#000000");

  if (data.entries.length === 0) {
    doc.fontSize(12).text("Aucune entree sur cette periode.");
    doc.end();
    return;
  }

  data.entries.forEach((entry, index) => {
    const label = entry.type === "income" ? "Recette" : "Depense";
    const invoiceLabel =
      entry.type === "expense" ? ` | Facture: ${entry.hasInvoice ? "Oui" : "Non"}` : "";
    const categoryLabel =
      entry.type === "expense"
        ? ` | Categorie: ${entry.category === "EXCEPTIONAL" ? "Exceptionelle" : "Standard"}`
        : "";
    doc
      .fontSize(11)
      .text(
        `${index + 1}. ${formatDate(entry.date)} | ${label} | ${formatCurrency(entry.amount)}${invoiceLabel}${categoryLabel}`,
      );
    doc.fontSize(10).fillColor("#444444").text(`Motif: ${entry.reason}`);
    doc.fillColor("#000000").moveDown(0.4);
  });

  doc.end();
}

module.exports = {
  streamReportPdf,
};
