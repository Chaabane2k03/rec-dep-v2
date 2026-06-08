import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import dayjs from "dayjs";
import "dayjs/locale/fr";
import "./App.css";

dayjs.locale("fr");

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api",
});

const initialForm = {
  id: null,
  type: "income",
  amount: "",
  tpeAmount: 0,
  date: dayjs().format("YYYY-MM-DD"),
  reason: "",
  hasInvoice: false,
  category: "STANDARD",
  employeeName: "",
};

function formatTnd(amount) {
  return `${Number(amount).toFixed(3)} TND`;
}

function App() {
  const [activeView, setActiveView] = useState("landing");
  const [period, setPeriod] = useState("month");
  const [date, setDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [startDate, setStartDate] = useState(dayjs().startOf("month").format("YYYY-MM-DD"));
  const [endDate, setEndDate] = useState(dayjs().endOf("month").format("YYYY-MM-DD"));
  const [invoiceFilter, setInvoiceFilter] = useState("all");
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState("all");
  const [entryTypeFilter, setEntryTypeFilter] = useState("all");
  const [entryReasonFilter, setEntryReasonFilter] = useState("");
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(initialForm);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  
  // PDF specific filters
  const [pdfExpenseCategories, setPdfExpenseCategories] = useState(["STANDARD", "EXCEPTIONAL", "AVANCE"]);

  const periodDisplay = useMemo(() => {
    if (period === "day") return dayjs(date).format("DD MMMM YYYY");
    if (period === "week") {
      const start = dayjs(date).startOf("week").add(1, 'day'); // Monday
      const end = dayjs(date).endOf("week").add(1, 'day'); // Sunday
      return `Du ${start.format("DD/MM")} au ${end.format("DD/MM/YYYY")}`;
    }
    if (period === "month") return dayjs(date).format("MMMM YYYY");
    return `Du ${dayjs(startDate).format("DD/MM")} au ${dayjs(endDate).format("DD/MM/YYYY")}`;
  }, [period, date, startDate, endDate]);

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await api.get("/employees");
      setEmployees(res.data);
    } catch (err) {
      console.error("Erreur lors de la récupération des employés", err);
    }
  }, []);

  const requestData = useCallback(async () => {
    const params = {
      period,
      date,
      invoice: invoiceFilter,
      expenseCategory: expenseCategoryFilter,
    };
    if (period === "range") {
      params.startDate = startDate;
      params.endDate = endDate;
    }
    const [entriesRes, summaryRes] = await Promise.all([
      api.get("/entries", { params }),
      api.get("/summary", { params }),
      fetchEmployees(),
    ]);
    return {
      entries: entriesRes.data.entries,
      totals: summaryRes.data.totals,
    };
  }, [period, date, invoiceFilter, expenseCategoryFilter, startDate, endDate, fetchEmployees]);

  const refreshData = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await requestData();
      setEntries(data.entries);
      setSummary(data.totals);
    } catch (err) {
      setError(err.response?.data?.message || "Erreur lors du chargement des données.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    requestData()
      .then((data) => {
        if (cancelled) return;
        setEntries(data.entries);
        setSummary(data.totals);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.response?.data?.message || "Erreur lors du chargement des données.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [requestData]);

  const advancesSummary = useMemo(() => {
    const advances = entries.filter(e => e.type === "expense" && e.category === "AVANCE");
    const grouped = advances.reduce((acc, a) => {
      const name = a.employeeName || "Inconnu";
      acc[name] = (acc[name] || 0) + a.amount;
      return acc;
    }, {});
    return Object.entries(grouped).sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const timelineSeries = useMemo(() => {
    const grouped = entries.reduce((acc, entry) => {
      const key = dayjs(entry.date).format("DD/MM");
      if (!acc[key]) {
        acc[key] = { income: 0, expense: 0 };
      }
      if (entry.type === "income") {
        acc[key].income += entry.amount;
      } else {
        acc[key].expense += entry.amount;
      }
      return acc;
    }, {});

    const points = Object.keys(grouped).map((label) => ({
      label,
      income: grouped[label].income,
      expense: grouped[label].expense,
    }));

    points.sort((a, b) => {
      const [dayA, monthA] = a.label.split("/");
      const [dayB, monthB] = b.label.split("/");
      return Number(monthA) - Number(monthB) || Number(dayA) - Number(dayB);
    });

    let running = 0;
    return points.map((point) => {
      running += point.income - point.expense;
      return { ...point, cumulativeBalance: running };
    });
  }, [entries]);

  const lineChart = useMemo(() => {
    if (!timelineSeries.length) return null;

    const width = 800;
    const height = 300;
    const padding = 40;
    const drawWidth = width - padding * 2;
    const drawHeight = height - padding * 2;
    
    const allValues = timelineSeries.flatMap(p => [p.income, p.expense, p.cumulativeBalance]);
    const minVal = Math.min(0, ...allValues);
    const maxVal = Math.max(...allValues, 1);
    const range = maxVal - minVal;

    const getY = (val) => padding + drawHeight - ((val - minVal) / range) * drawHeight;
    const getX = (idx) => timelineSeries.length === 1 ? width / 2 : padding + (idx / (timelineSeries.length - 1)) * drawWidth;

    const buildPoints = (key) => timelineSeries.map((p, i) => `${getX(i)},${getY(p[key])}`).join(" ");

    return {
      width, height,
      incomePoints: buildPoints("income"),
      expensePoints: buildPoints("expense"),
      balancePoints: buildPoints("cumulativeBalance"),
      zeroY: getY(0),
      labels: timelineSeries.map((p, i) => ({ label: p.label, x: getX(i) })),
    };
  }, [timelineSeries]);

  const incomeBreakdown = useMemo(() => {
    return entries.filter(e => e.type === "income").reduce((acc, e) => {
      acc.tpe += e.tpeAmount || 0;
      acc.cash += e.amount;
      return acc;
    }, { cash: 0, tpe: 0 });
  }, [entries]);

  const openCreateModal = (type) => {
    setForm({ ...initialForm, type });
    setEntryModalOpen(true);
  };

  const openEditModal = (entry) => {
    setForm({
      id: entry.id,
      type: entry.type,
      amount: entry.type === "income" ? entry.amount + entry.tpeAmount : entry.amount,
      tpeAmount: entry.tpeAmount || 0,
      date: dayjs(entry.date).format("YYYY-MM-DD"),
      reason: entry.reason,
      hasInvoice: !!entry.hasInvoice,
      category: entry.category || "STANDARD",
    });
    setEntryModalOpen(true);
  };

  const closeEntryModal = () => {
    if (busy) return;
    setEntryModalOpen(false);
    setForm(initialForm);
  };

  const askDelete = (entry) => {
    setDeleteTarget(entry);
    setDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    if (busy) return;
    setDeleteModalOpen(false);
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const path = deleteTarget.type === "income" ? `/incomes/${deleteTarget.id}` : `/expenses/${deleteTarget.id}`;
    try {
      setBusy(true);
      await api.delete(path);
      await refreshData();
      closeDeleteModal();
    } catch (err) {
      setError(err.response?.data?.message || "Impossible de supprimer cet element.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setBusy(true);
      const payload = {
        amount: Number(form.amount),
        date: form.date,
        reason: form.reason,
      };
      const isIncome = form.type === "income";
      const basePath = isIncome ? "/incomes" : "/expenses";
      if (isIncome) {
        payload.tpeAmount = Number(form.tpeAmount);
      } else {
        payload.hasInvoice = form.hasInvoice;
        payload.category = form.category;
        if (form.category === "AVANCE") {
          payload.employeeName = form.employeeName;
        }
      }
      if (form.id) {
        await api.put(`${basePath}/${form.id}`, payload);
      } else {
        await api.post(basePath, payload);
      }
      setEntryModalOpen(false);
      setForm(initialForm);
      await refreshData();
    } catch (err) {
      setError(err.response?.data?.message || "Impossible d'enregistrer cet element.");
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async () => {
    try {
      setBusy(true);
      const response = await api.get("/reports/pdf", {
        params: {
          startDate: period === "range" ? startDate : dayjs(date).startOf(period).format("YYYY-MM-DD"),
          endDate: period === "range" ? endDate : dayjs(date).endOf(period).format("YYYY-MM-DD"),
          invoice: invoiceFilter,
          expenseCategory: pdfExpenseCategories.join(","),
        },
        responseType: "blob",
      });
      const fileUrl = URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = fileUrl;
      link.setAttribute("download", "rapport-sidi-ali.pdf");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(fileUrl);
    } catch (err) {
      setError(err.response?.data?.message || "Erreur de génération PDF.");
    } finally {
      setBusy(false);
    }
  };

  const togglePdfCategory = (cat) => {
    setPdfExpenseCategories(prev => 
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  };

  const filteredEntryRows = useMemo(() => {
    return entries.filter((entry) => {
      const typeMatch = entryTypeFilter === "all" || entry.type === entryTypeFilter;
      const reasonMatch =
        !entryReasonFilter.trim() ||
        entry.reason.toLowerCase().includes(entryReasonFilter.trim().toLowerCase());
      return typeMatch && reasonMatch;
    });
  }, [entries, entryTypeFilter, entryReasonFilter]);

  return (
    <main className="app-shell">
      <nav className="navbar" aria-label="Navigation principale">
        <div className="brand">
          <span className="brand-dot" />
          <span>Sidi Ali</span>
        </div>
        <div className="nav-actions">
          <button className={`nav-btn ${activeView === "landing" ? "active" : ""}`} onClick={() => setActiveView("landing")}>Accueil</button>
          <button className={`nav-btn ${activeView === "entry" ? "active" : ""}`} onClick={() => setActiveView("entry")}>Saisie</button>
          <button className={`nav-btn ${activeView === "visualization" ? "active" : ""}`} onClick={() => setActiveView("visualization")}>Visualisation</button>
        </div>
      </nav>

      {error && <p className="error" role="alert">{error}</p>}

      {activeView === "landing" && (
        <section className="landing">
          <div className="hero">
            <p className="eyebrow">Restaurant Sidi Ali</p>
            <h1>Gestion intuitive & Rapports PDF professionnels.</h1>
            <div className="hero-actions">
              <button className="btn btn-primary" onClick={() => setActiveView("entry")}>Aller à la saisie</button>
              <button className="btn btn-secondary" onClick={() => setActiveView("visualization")}>Voir les analyses</button>
            </div>
          </div>
        </section>
      )}

      {(activeView === "entry" || activeView === "visualization") && (
        <section className="manage">
          <header className="manage-header">
            <div>
              <p className="eyebrow">{activeView === "entry" ? "Saisie" : "Analyse"}</p>
              <h1>{periodDisplay}</h1>
            </div>
            {activeView === "visualization" && (
              <div className="header-pdf-controls">
                <div className="pdf-type-pills">
                  <span className="pills-label">Dépenses PDF :</span>
                  <button 
                    type="button"
                    className={`pill ${pdfExpenseCategories.includes("STANDARD") ? "active" : ""}`}
                    onClick={() => togglePdfCategory("STANDARD")}
                  >
                    Standard
                  </button>
                  <button 
                    type="button"
                    className={`pill ${pdfExpenseCategories.includes("EXCEPTIONAL") ? "active" : ""}`}
                    onClick={() => togglePdfCategory("EXCEPTIONAL")}
                  >
                    Exceptionnelle
                  </button>
                  <button 
                    type="button"
                    className={`pill ${pdfExpenseCategories.includes("AVANCE") ? "active" : ""}`}
                    onClick={() => togglePdfCategory("AVANCE")}
                  >
                    Avance
                  </button>
                </div>
                <button className="btn btn-primary" onClick={downloadPdf} disabled={busy}>Générer PDF</button>
              </div>
            )}
            {activeView === "entry" && (
              <div className="header-actions">
                <button className="btn btn-primary" onClick={() => openCreateModal("income")}>+ Recette</button>
                <button className="btn btn-secondary" onClick={() => openCreateModal("expense")}>+ Dépense</button>
              </div>
            )}
          </header>

          <section className="card filters">
            <div className="grid">
              <label>Période
                <select value={period} onChange={(e) => setPeriod(e.target.value)}>
                  <option value="day">Jour</option>
                  <option value="week">Semaine</option>
                  <option value="month">Mois</option>
                  <option value="range">Plage personnalisée</option>
                </select>
              </label>
              {period !== "range" ? (
                <label>Date de référence
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              ) : (
                <>
                  <label>Du <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
                  <label>Au <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
                </>
              )}
              {activeView === "entry" && (
                <>
                  <label>Type
                    <select value={entryTypeFilter} onChange={(e) => setEntryTypeFilter(e.target.value)}>
                      <option value="all">Tous</option>
                      <option value="income">Recettes</option>
                      <option value="expense">Dépenses</option>
                    </select>
                  </label>
                  <label>Recherche <input type="text" value={entryReasonFilter} onChange={(e) => setEntryReasonFilter(e.target.value)} placeholder="Motif..." /></label>
                </>
              )}
            </div>
          </section>

          {activeView === "entry" && (
            <section className="card">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Montant</th>
                      <th>Motif</th>
                      <th>Détails</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntryRows.map((entry) => (
                      <tr key={`${entry.type}-${entry.id}`}>
                        <td>{dayjs(entry.date).format("DD/MM/YY")}</td>
                        <td>{entry.type === "income" ? "Recette" : "Dépense"}</td>
                        <td>{formatTnd(entry.amount)}</td>
                        <td>{entry.reason}</td>
                        <td>
                          {entry.type === "income" 
                            ? `TPE: ${formatTnd(entry.tpeAmount)}`
                            : `${entry.category === "EXCEPTIONAL" ? "Exc." : entry.category === "AVANCE" ? "Avance" : "Std."} ${entry.hasInvoice ? "(Fact.)" : ""} ${entry.employeeName ? `[${entry.employeeName}]` : ""}`}
                        </td>
                        <td className="row-actions">
                          <button className="btn btn-secondary btn-sm" onClick={() => openEditModal(entry)}>Mod.</button>
                          <button className="btn btn-danger btn-sm" onClick={() => askDelete(entry)} disabled={busy}>Sup.</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeView === "visualization" && (
            <>
              <section className="stats">
                <article className="card stat">
                  <h3>Total Recettes (Cash)</h3>
                  <p>{summary ? formatTnd(summary.totalIncome) : "0.000 TND"}</p>
                  <div className="stat-breakdown">
                    <span>Total Brut: {summary ? formatTnd(summary.totalIncome + summary.totalTpe) : "0.000"}</span>
                    <span>TPE: {summary ? formatTnd(summary.totalTpe) : "0.000"}</span>
                  </div>
                </article>
                <article className="card stat">
                  <h3>Total Dépenses</h3>
                  <p>{summary ? formatTnd(summary.totalExpense) : "0.000 TND"}</p>
                  <div className="stat-breakdown">
                    <span>Std: {summary ? formatTnd(summary.expenseStandard) : "0.000"}</span>
                    <span>Exc: {summary ? formatTnd(summary.expenseExceptional) : "0.000"}</span>
                    <span>Avances: {summary ? formatTnd(summary.expenseAvance || 0) : "0.000"}</span>
                  </div>
                </article>
                <article className="card stat">
                  <h3>Solde Final</h3>
                  <p style={{ color: summary?.balance >= 0 ? '#16a34a' : '#ef4444' }}>
                    {summary ? formatTnd(summary.balance) : "0.000 TND"}
                  </p>
                </article>
              </section>

              <section className="chart-grid">
                <article className="card chart-container">
                  <h2>Évolution temporelle</h2>
                  {lineChart ? (
                    <div className="chart-wrap">
                      <svg viewBox={`0 0 ${lineChart.width} ${lineChart.height}`}>
                        <line x1="40" y1={lineChart.zeroY} x2={lineChart.width - 40} y2={lineChart.zeroY} stroke="#e2e8f0" strokeWidth="1" />
                        <polyline className="line line-income" fill="none" points={lineChart.incomePoints} />
                        <polyline className="line line-expense" fill="none" points={lineChart.expensePoints} />
                        <polyline className="line line-balance" fill="none" points={lineChart.balancePoints} strokeDasharray="4" />
                        {lineChart.labels.map((l, i) => (
                          <text key={i} x={l.x} y={lineChart.height - 10} textAnchor="middle" className="axis-label">{l.label}</text>
                        ))}
                      </svg>
                      <div className="legend">
                        <span><i className="dot dot-income" /> Recettes</span>
                        <span><i className="dot dot-expense" /> Dépenses</span>
                        <span><i className="dot dot-balance" style={{ border: '1px dashed #2563eb', background: 'transparent' }} /> Solde cumulé</span>
                      </div>
                    </div>
                  ) : (
                    <p className="empty-cell">Aucune donnée pour générer la courbe.</p>
                  )}
                </article>

                <article className="card">
                  <h2>Répartition Recettes</h2>
                  <div className="income-pie-sim">
                    <div className="bar-group">
                      <div className="bar-label">Espèces ({((incomeBreakdown.cash / ((incomeBreakdown.cash + incomeBreakdown.tpe) || 1)) * 100).toFixed(0)}%)</div>
                      <div className="bar-bg"><div className="bar-fill" style={{ width: `${(incomeBreakdown.cash / ((incomeBreakdown.cash + incomeBreakdown.tpe) || 1)) * 100}%`, background: '#f59e0b' }} /></div>
                    </div>
                    <div className="bar-group">
                      <div className="bar-label">TPE ({((incomeBreakdown.tpe / ((incomeBreakdown.cash + incomeBreakdown.tpe) || 1)) * 100).toFixed(0)}%)</div>
                      <div className="bar-bg"><div className="bar-fill" style={{ width: `${(incomeBreakdown.tpe / ((incomeBreakdown.cash + incomeBreakdown.tpe) || 1)) * 100}%`, background: '#2563eb' }} /></div>
                    </div>
                  </div>
                </article>
              </section>

              {advancesSummary.length > 0 && (
                <section className="card advances-group-viz">
                  <h2>Récapitulatif des Avances par Employé</h2>
                  <div className="advances-list">
                    {advancesSummary.map(([name, total]) => (
                      <div key={name} className="advance-item">
                        <span className="employee-name">{name}</span>
                        <span className="total-amount">{formatTnd(total)}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </section>
      )}

      {entryModalOpen && (
        <div className="modal-backdrop" onClick={closeEntryModal}>
          <section className="modal-card" onClick={(e) => e.stopPropagation()}>
            <header className="modal-header">
              <h2>{form.id ? "Modifier" : "Ajouter"} {form.type === "income" ? "une recette" : "une dépense"}</h2>
            </header>
            <form className="grid" onSubmit={handleSubmit}>
              <label>{form.type === "income" ? "Montant Brut (TND)" : "Montant (TND)"} <input type="number" step="0.001" value={form.amount} onChange={(e) => setForm(p => ({ ...p, amount: e.target.value }))} required /></label>
              {form.type === "income" && (
                <label>Dont TPE (TND) <input type="number" step="0.001" value={form.tpeAmount} onChange={(e) => setForm(p => ({ ...p, tpeAmount: e.target.value }))} /></label>
              )}
              <label>Date <input type="date" value={form.date} onChange={(e) => setForm(p => ({ ...p, date: e.target.value }))} required /></label>
              <label>Motif <input type="text" value={form.reason} onChange={(e) => setForm(p => ({ ...p, reason: e.target.value }))} required /></label>
              {form.type === "expense" && (
                <>
                  <label className="checkbox-line"><input type="checkbox" checked={form.hasInvoice} onChange={(e) => setForm(p => ({ ...p, hasInvoice: e.target.checked }))} /> Avec facture</label>
                  <label>Catégorie
                    <select value={form.category} onChange={(e) => setForm(p => ({ ...p, category: e.target.value }))}>
                      <option value="STANDARD">Standard</option>
                      <option value="EXCEPTIONAL">Exceptionelle</option>
                      <option value="AVANCE">Avance</option>
                    </select>
                  </label>
                  {form.category === "AVANCE" && (
                    <label>Employé
                      <input 
                        type="text" 
                        value={form.employeeName} 
                        onChange={(e) => setForm(p => ({ ...p, employeeName: e.target.value }))} 
                        list="employees-list"
                        required 
                      />
                      <datalist id="employees-list">
                        {employees.map(emp => <option key={emp} value={emp} />)}
                      </datalist>
                    </label>
                  )}
                </>
              )}
              <div className="actions">
                <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "..." : "Enregistrer"}</button>
                <button className="btn btn-secondary" type="button" onClick={closeEntryModal}>Annuler</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteModalOpen && (
        <div className="modal-backdrop" onClick={closeDeleteModal}>
          <section className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <p>Supprimer cette opération ?</p>
            <div className="actions">
              <button className="btn btn-danger" onClick={confirmDelete} disabled={busy}>Supprimer</button>
              <button className="btn btn-secondary" onClick={closeDeleteModal}>Annuler</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
