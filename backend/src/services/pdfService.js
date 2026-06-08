const PDFDocument = require("pdfkit");
const { listEntries } = require("./entriesService");
const dayjs = require("dayjs");
require("dayjs/locale/fr");

dayjs.locale("fr");

/**
 * Robustly splits an amount into integer and 3-digit decimal parts.
 * Handles precision issues and negative values.
 */
function splitAmount(amount) {
  const absolute = Math.abs(Math.round(amount * 1000) / 1000);
  let i = Math.floor(absolute);
  let d = Math.round((absolute - i) * 1000);
  
  // Handle rounding carry-over
  if (d >= 1000) {
    i += 1;
    d = 0;
  }
  
  const iStr = (amount < 0 ? "-" : "") + i.toString();
  const dStr = d.toString().padStart(3, "0");
  
  return { iStr, dStr };
}

function formatDate(value) {
  return dayjs(value).format("DD/MM/YY");
}

async function streamReportPdf(res, query) {
  const data = await listEntries({
    period: query.period || "range",
    startDate: query.startDate,
    endDate: query.endDate,
    type: query.type || "all",
    invoice: query.invoice || "all",
    expenseCategory: query.expenseCategory,
  });

  const doc = new PDFDocument({ margin: 40, size: "A4" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=rapport-sidi-ali.pdf");
  doc.pipe(res);

  const margin = 40;
  const tableWidth = 515;
  const colWidths = {
    date: 50,
    motif: 205,
    recette: 85,
    depense: 85,
    solde: 90,
  };

  const colPositions = {
    date: margin,
    motif: margin + colWidths.date,
    recette: margin + colWidths.date + colWidths.motif,
    depense: margin + colWidths.date + colWidths.motif + colWidths.recette,
    solde: margin + colWidths.date + colWidths.motif + colWidths.recette + colWidths.depense,
  };

  const subColDWidth = 22; // Width of the decimal "D" column

  function drawTableGrid(doc, y, height, isHeader = false) {
    doc.undash().lineWidth(0.8).strokeColor("#000000");
    
    // Vertical lines
    doc.moveTo(margin, y).lineTo(margin, y + height).stroke();
    doc.moveTo(colPositions.motif, y).lineTo(colPositions.motif, y + height).stroke();
    doc.moveTo(colPositions.recette, y).lineTo(colPositions.recette, y + height).stroke();
    doc.moveTo(colPositions.recette + colWidths.recette - subColDWidth, y).lineTo(colPositions.recette + colWidths.recette - subColDWidth, y + height).stroke();
    doc.moveTo(colPositions.depense, y).lineTo(colPositions.depense, y + height).stroke();
    doc.moveTo(colPositions.depense + colWidths.depense - subColDWidth, y).lineTo(colPositions.depense + colWidths.depense - subColDWidth, y + height).stroke();
    doc.moveTo(colPositions.solde, y).lineTo(colPositions.solde, y + height).stroke();
    doc.moveTo(colPositions.solde + colWidths.solde - subColDWidth, y).lineTo(colPositions.solde + colWidths.solde - subColDWidth, y + height).stroke();
    doc.moveTo(margin + tableWidth, y).lineTo(margin + tableWidth, y + height).stroke();

    if (isHeader) {
      doc.rect(margin, y, tableWidth, height).stroke();
    }
  }

  function drawHeader(doc, data, pageNumber, carryOver = null) {
    doc.font("Times-Bold").fontSize(13);
    const startDate = dayjs(data.range.start);
    const month = startDate.format("MMMM").toUpperCase();
    const year = startDate.format("YYYY");
    
    doc.text(`Mois de : ${month}`, margin, 50);
    doc.text(`Année : ${year}`, margin + 200, 50);
    doc.text(`Page ${pageNumber}`, 500, 50, { align: "right" });
    doc.fontSize(10).text("Sidi Ali", margin, 68);
    
    const headerY = 90;
    const headerHeight = 35;
    
    drawTableGrid(doc, headerY, headerHeight, true);
    
    doc.fontSize(9);
    doc.text("Date", colPositions.date, headerY + 12, { width: colWidths.date, align: 'center' });
    doc.text("Motif", colPositions.motif, headerY + 12, { width: colWidths.motif, align: 'center' });
    doc.text("Recettes", colPositions.recette, headerY + 7, { width: colWidths.recette - subColDWidth, align: 'center' });
    doc.text("D", colPositions.recette + colWidths.recette - subColDWidth, headerY + 12, { width: subColDWidth, align: 'center' });
    doc.text("Dépenses", colPositions.depense, headerY + 7, { width: colWidths.depense - subColDWidth, align: 'center' });
    doc.text("D", colPositions.depense + colWidths.depense - subColDWidth, headerY + 12, { width: subColDWidth, align: 'center' });
    doc.text("Soldes", colPositions.solde, headerY + 7, { width: colWidths.solde - subColDWidth, align: 'center' });
    doc.text("D", colPositions.solde + colWidths.solde - subColDWidth, headerY + 12, { width: subColDWidth, align: 'center' });

    let nextY = headerY + headerHeight;

    if (carryOver) {
      doc.font("Times-Bold").fontSize(8);
      doc.text("REPORT :", colPositions.motif, nextY + 6, { align: 'right', width: colWidths.motif - 10 });
      
      const r = splitAmount(carryOver.totalRecettes);
      const d = splitAmount(carryOver.totalDepenses);
      const s = splitAmount(carryOver.runningBalance);

      doc.text(r.iStr, colPositions.recette, nextY + 6, { align: 'right', width: colWidths.recette - subColDWidth - 4 });
      doc.text(r.dStr, colPositions.recette + colWidths.recette - subColDWidth, nextY + 6, { align: 'center', width: subColDWidth });
      
      doc.text(d.iStr, colPositions.depense, nextY + 6, { align: 'right', width: colWidths.depense - subColDWidth - 4 });
      doc.text(d.dStr, colPositions.depense + colWidths.depense - subColDWidth, nextY + 6, { align: 'center', width: subColDWidth });
      
      doc.text(s.iStr, colPositions.solde, nextY + 6, { align: 'right', width: colWidths.solde - subColDWidth - 4 });
      doc.text(s.dStr, colPositions.solde + colWidths.solde - subColDWidth, nextY + 6, { align: 'center', width: subColDWidth });

      drawTableGrid(doc, nextY, 20);
      doc.moveTo(margin, nextY + 20).lineTo(margin + tableWidth, nextY + 20).stroke();
      nextY += 20;
    }

    return nextY;
  }

  let pageNumber = 1;
  let currentY = drawHeader(doc, data, pageNumber);
  let runningBalance = 0;
  let totalRecettes = 0;
  let totalDepenses = 0;

  doc.font("Times-Roman").fontSize(9);

  if (data.entries.length === 0) {
    doc.text("Aucune donnée pour cette période.", margin, currentY + 20, { align: "center", width: tableWidth });
  } else {
    data.entries.forEach((entry) => {
      const rowHeight = 22;

      if (currentY + rowHeight > 760) {
        // Draw footer "Total à reporter"
        doc.font("Times-Bold").fontSize(8);
        doc.moveTo(margin, currentY).lineTo(margin + tableWidth, currentY).stroke();
        doc.text("TOTAL À REPORTER :", colPositions.motif, currentY + 6, { align: 'right', width: colWidths.motif - 10 });
        
        const r = splitAmount(totalRecettes);
        const d = splitAmount(totalDepenses);
        const s = splitAmount(runningBalance);

        doc.text(r.iStr, colPositions.recette, currentY + 6, { align: 'right', width: colWidths.recette - subColDWidth - 4 });
        doc.text(r.dStr, colPositions.recette + colWidths.recette - subColDWidth, currentY + 6, { align: 'center', width: subColDWidth });
        
        doc.text(d.iStr, colPositions.depense, currentY + 6, { align: 'right', width: colWidths.depense - subColDWidth - 4 });
        doc.text(d.dStr, colPositions.depense + colWidths.depense - subColDWidth, currentY + 6, { align: 'center', width: subColDWidth });
        
        doc.text(s.iStr, colPositions.solde, currentY + 6, { align: 'right', width: colWidths.solde - subColDWidth - 4 });
        doc.text(s.dStr, colPositions.solde + colWidths.solde - subColDWidth, currentY + 6, { align: 'center', width: subColDWidth });

        drawTableGrid(doc, currentY, rowHeight);
        doc.moveTo(margin, currentY + rowHeight).lineTo(margin + tableWidth, currentY + rowHeight).stroke();

        doc.addPage();
        pageNumber++;
        currentY = drawHeader(doc, data, pageNumber, { totalRecettes, totalDepenses, runningBalance });
        doc.font("Times-Roman").fontSize(9);
      }

      const amount = entry.amount;
      if (entry.type === "income") {
        runningBalance += amount;
        totalRecettes += amount;
      } else {
        runningBalance -= amount;
        totalDepenses += amount;
      }

      // Content
      doc.text(formatDate(entry.date), colPositions.date, currentY + 7, { width: colWidths.date, align: 'center' });
      
      let motif = entry.reason;
      if (entry.type === "income" && entry.tpeAmount > 0) {
        motif = `[TPE: ${entry.tpeAmount.toFixed(3)}] ${motif}`;
      }
      doc.text(motif.substring(0, 45), colPositions.motif + 5, currentY + 7, { width: colWidths.motif - 10 });
      
      const a = splitAmount(amount);
      const s = splitAmount(runningBalance);

      if (entry.type === "income") {
        doc.text(a.iStr, colPositions.recette, currentY + 7, { align: 'right', width: colWidths.recette - subColDWidth - 4 });
        doc.text(a.dStr, colPositions.recette + colWidths.recette - subColDWidth, currentY + 7, { align: 'center', width: subColDWidth });
      } else {
        doc.text(a.iStr, colPositions.depense, currentY + 7, { align: 'right', width: colWidths.depense - subColDWidth - 4 });
        doc.text(a.dStr, colPositions.depense + colWidths.depense - subColDWidth, currentY + 7, { align: 'center', width: subColDWidth });
      }
      
      doc.text(s.iStr, colPositions.solde, currentY + 7, { align: 'right', width: colWidths.solde - subColDWidth - 4 });
      doc.text(s.dStr, colPositions.solde + colWidths.solde - subColDWidth, currentY + 7, { align: 'center', width: subColDWidth });

      // Grid
      drawTableGrid(doc, currentY, rowHeight);
      doc.moveTo(margin, currentY + rowHeight)
         .lineTo(margin + tableWidth, currentY + rowHeight)
         .dash(1, { space: 2 })
         .stroke()
         .undash();

      currentY += rowHeight;
    });
  }

  // Final Totals
  const finalRowHeight = 25;
  doc.undash().font("Times-Bold").fontSize(9);
  doc.moveTo(margin, currentY).lineTo(margin + tableWidth, currentY).stroke();
  
  doc.text("TOTAL :", colPositions.motif, currentY + 8, { align: 'right', width: colWidths.motif - 10 });
  
  const tr = splitAmount(totalRecettes);
  const td = splitAmount(totalDepenses);
  const ts = splitAmount(runningBalance);

  doc.text(tr.iStr, colPositions.recette, currentY + 8, { align: 'right', width: colWidths.recette - subColDWidth - 4 });
  doc.text(tr.dStr, colPositions.recette + colWidths.recette - subColDWidth, currentY + 8, { align: 'center', width: subColDWidth });
  
  doc.text(td.iStr, colPositions.depense, currentY + 8, { align: 'right', width: colWidths.depense - subColDWidth - 4 });
  doc.text(td.dStr, colPositions.depense + colWidths.depense - subColDWidth, currentY + 8, { align: 'center', width: subColDWidth });
  
  doc.text(ts.iStr, colPositions.solde, currentY + 8, { align: 'right', width: colWidths.solde - subColDWidth - 4 });
  doc.text(ts.dStr, colPositions.solde + colWidths.solde - subColDWidth, currentY + 8, { align: 'center', width: subColDWidth });

  drawTableGrid(doc, currentY, finalRowHeight);
  doc.moveTo(margin, currentY + finalRowHeight).lineTo(margin + tableWidth, currentY + finalRowHeight).stroke();

  doc.end();
}

module.exports = {
  streamReportPdf,
};
