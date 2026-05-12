import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import dayjs from "dayjs";
import "./App.css";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api",
});

const initialForm = {
  id: null,
  type: "income",
  amount: "",
  date: dayjs().format("YYYY-MM-DD"),
  reason: "",
  hasInvoice: false,
  category: "STANDARD",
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
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(initialForm);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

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
    ]);
    return {
      entries: entriesRes.data.entries,
      totals: summaryRes.data.totals,
    };
  }, [period, date, invoiceFilter, expenseCategoryFilter, startDate, endDate]);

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
        if (cancelled) {
          return;
        }
        setEntries(data.entries);
        setSummary(data.totals);
      })
      .catch((err) => {
        if (cancelled) {
          return;
        }
        setError(err.response?.data?.message || "Erreur lors du chargement des données.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [requestData]);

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
    if (!timelineSeries.length) {
      return null;
    }

    const width = 640;
    const height = 260;
    const padding = 28;
    const drawWidth = width - padding * 2;
    const drawHeight = height - padding * 2;
    const maxValue = Math.max(
      ...timelineSeries.flatMap((item) => [item.income, item.expense, Math.abs(item.cumulativeBalance)]),
      1,
    );

    const buildPoints = (key) =>
      timelineSeries
        .map((item, index) => {
          const x =
            timelineSeries.length === 1
              ? width / 2
              : padding + (index / (timelineSeries.length - 1)) * drawWidth;
          const y = padding + drawHeight - (Math.abs(item[key]) / maxValue) * drawHeight;
          return `${x},${y}`;
        })
        .join(" ");

    return {
      width,
      height,
      incomePoints: buildPoints("income"),
      expensePoints: buildPoints("expense"),
      balancePoints: buildPoints("cumulativeBalance"),
      labels: timelineSeries.map((item, index) => ({
        label: item.label,
        x:
          timelineSeries.length === 1
            ? width / 2
            : padding + (index / (timelineSeries.length - 1)) * drawWidth,
      })),
    };
  }, [timelineSeries]);

  const filteredEntryRows = useMemo(() => {
    return entries.filter((entry) => {
      const typeMatch = entryTypeFilter === "all" || entry.type === entryTypeFilter;
      const reasonMatch =
        !entryReasonFilter.trim() ||
        entry.reason.toLowerCase().includes(entryReasonFilter.trim().toLowerCase());
      return typeMatch && reasonMatch;
    });
  }, [entries, entryTypeFilter, entryReasonFilter]);

  const openCreateModal = (type) => {
    setForm({ ...initialForm, type });
    setEntryModalOpen(true);
  };

  const openEditModal = (entry) => {
    setForm({
      id: entry.id,
      type: entry.type,
      amount: entry.amount,
      date: dayjs(entry.date).format("YYYY-MM-DD"),
      reason: entry.reason,
      hasInvoice: !!entry.hasInvoice,
      category: entry.category || "STANDARD",
    });
    setEntryModalOpen(true);
  };

  const closeEntryModal = () => {
    if (busy) {
      return;
    }
    setEntryModalOpen(false);
    setForm(initialForm);
  };

  const askDelete = (entry) => {
    setDeleteTarget(entry);
    setDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    if (busy) {
      return;
    }
    setDeleteModalOpen(false);
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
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
      if (!isIncome) {
        payload.hasInvoice = form.hasInvoice;
        payload.category = form.category;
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
          startDate:
            period === "range" ? startDate : dayjs(date).startOf(period).format("YYYY-MM-DD"),
          endDate: period === "range" ? endDate : dayjs(date).endOf(period).format("YYYY-MM-DD"),
          invoice: invoiceFilter,
          expenseCategory: expenseCategoryFilter,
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

  return (
    <main className="app-shell">
      <nav className="navbar" aria-label="Navigation principale">
        <div className="brand">
          <span className="brand-dot" />
          <span>Sidi Ali</span>
        </div>
        <div className="nav-actions">
          <button
            className={`nav-btn ${activeView === "landing" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveView("landing")}
          >
            Accueil
          </button>
          <button
            className={`nav-btn ${activeView === "entry" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveView("entry")}
          >
            Saisie
          </button>
          <button
            className={`nav-btn ${activeView === "visualization" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveView("visualization")}
          >
            Visualisation
          </button>
        </div>
      </nav>

      {error && (
        <p className="error" role="alert" aria-live="polite">
          {error}
        </p>
      )}

      {activeView === "landing" && (
        <section className="landing">
          <div className="hero">
            <p className="eyebrow">Restaurant Sidi Ali</p>
            <h1>Une plateforme financière plus intuitive pour votre restaurant.</h1>
            <p>
              Séparez la saisie et l’analyse, utilisez des modales rapides pour les opérations et
              suivez vos performances via des courbes claires.
            </p>
            <div className="hero-actions">
              <button className="btn btn-primary" type="button" onClick={() => setActiveView("entry")}>
                Aller à la saisie
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setActiveView("visualization")}
              >
                Voir les analyses
              </button>
            </div>
          </div>
        </section>
      )}

      {activeView === "entry" && (
        <section className="manage">
          <header className="manage-header">
            <div>
              <p className="eyebrow">Espace de saisie</p>
              <h1>Recettes & dépenses</h1>
            </div>
            <div className="header-actions">
              <button className="btn btn-primary" type="button" onClick={() => openCreateModal("income")}>
                Ajouter recette
              </button>
              <button className="btn btn-secondary" type="button" onClick={() => openCreateModal("expense")}>
                Ajouter dépense
              </button>
            </div>
          </header>

          <section className="card filters">
            <h2>Filtres de saisie</h2>
            <div className="grid">
              <label>
                Période
                <select value={period} onChange={(e) => setPeriod(e.target.value)}>
                  <option value="day">Jour</option>
                  <option value="week">Semaine</option>
                  <option value="month">Mois</option>
                  <option value="range">Plage personnalisée</option>
                </select>
              </label>
              {period !== "range" ? (
                <label>
                  Date de référence
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              ) : (
                <>
                  <label>
                    Du
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Au
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </label>
                </>
              )}
              <label>
                Dépenses facture
                <select value={invoiceFilter} onChange={(e) => setInvoiceFilter(e.target.value)}>
                  <option value="all">Toutes</option>
                  <option value="with">Avec facture</option>
                  <option value="without">Sans facture</option>
                </select>
              </label>
              <label>
                Type de dépense
                <select
                  value={expenseCategoryFilter}
                  onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                >
                  <option value="all">Toutes</option>
                  <option value="STANDARD">Standard</option>
                  <option value="EXCEPTIONAL">Exceptionelle</option>
                </select>
              </label>
              <label>
                Type d’entrée
                <select value={entryTypeFilter} onChange={(e) => setEntryTypeFilter(e.target.value)}>
                  <option value="all">Tous</option>
                  <option value="income">Recettes</option>
                  <option value="expense">Dépenses</option>
                </select>
              </label>
              <label>
                Recherche motif
                <input
                  type="text"
                  value={entryReasonFilter}
                  onChange={(e) => setEntryReasonFilter(e.target.value)}
                  placeholder="ex: achat, fournisseur..."
                />
              </label>
            </div>
          </section>

          <section className="card">
            <h2>Historique filtré</h2>
            <p className="section-description">
              Gérez vos opérations en cliquant sur modifier/supprimer, avec confirmation via modale.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Montant</th>
                    <th>Motif</th>
                      <th>Facture</th>
                      <th>Categorie</th>
                      <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntryRows.map((entry) => (
                    <tr key={`${entry.type}-${entry.id}`}>
                      <td>{dayjs(entry.date).format("DD/MM/YYYY")}</td>
                      <td>{entry.type === "income" ? "Recette" : "Dépense"}</td>
                      <td>{formatTnd(entry.amount)}</td>
                      <td>{entry.reason}</td>
                      <td>{entry.type === "expense" ? (entry.hasInvoice ? "Avec" : "Sans") : "-"}</td>
                      <td>
                        {entry.type === "expense"
                          ? entry.category === "EXCEPTIONAL"
                            ? "Exceptionelle"
                            : "Standard"
                          : "-"}
                      </td>
                      <td className="row-actions">
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() => openEditModal(entry)}
                        >
                          Modifier
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          type="button"
                          onClick={() => askDelete(entry)}
                          disabled={busy}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!filteredEntryRows.length && (
                    <tr>
                        <td colSpan={7} className="empty-cell">
                          Aucune donnée sur cette période.
                        </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </section>
      )}

      {activeView === "visualization" && (
        <section className="manage">
          <header className="manage-header">
            <div>
              <p className="eyebrow">Espace de visualisation</p>
              <h1>Courbes & indicateurs</h1>
            </div>
            <button className="btn btn-primary" onClick={downloadPdf} type="button" disabled={busy}>
              Générer PDF
            </button>
          </header>

          <section className="card filters">
            <h2>Filtres d’analyse</h2>
            <div className="grid">
              <label>
                Période
                <select value={period} onChange={(e) => setPeriod(e.target.value)}>
                  <option value="day">Jour</option>
                  <option value="week">Semaine</option>
                  <option value="month">Mois</option>
                  <option value="range">Plage personnalisée</option>
                </select>
              </label>
              {period !== "range" ? (
                <label>
                  Date de référence
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              ) : (
                <>
                  <label>
                    Du
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Au
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </label>
                </>
              )}
              <label>
                Dépenses facture
                <select value={invoiceFilter} onChange={(e) => setInvoiceFilter(e.target.value)}>
                  <option value="all">Toutes</option>
                  <option value="with">Avec facture</option>
                  <option value="without">Sans facture</option>
                </select>
              </label>
              <label>
                Type de dépense
                <select
                  value={expenseCategoryFilter}
                  onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                >
                  <option value="all">Toutes</option>
                  <option value="STANDARD">Standard</option>
                  <option value="EXCEPTIONAL">Exceptionelle</option>
                </select>
              </label>
            </div>
          </section>

          <section className="stats">
            <article className="card stat">
              <h3>Total recettes</h3>
              <p>{summary ? formatTnd(summary.totalIncome) : "0.000 TND"}</p>
            </article>
            <article className="card stat">
              <h3>Total dépenses</h3>
              <p>{summary ? formatTnd(summary.totalExpense) : "0.000 TND"}</p>
            </article>
            <article className="card stat">
              <h3>Solde</h3>
              <p>{summary ? formatTnd(summary.balance) : "0.000 TND"}</p>
            </article>
          </section>

          <section className="chart-grid">
            <article className="card">
              <h2>Courbe recettes / dépenses</h2>
              <p className="section-description">Évolution journalière sur la période filtrée.</p>
              {lineChart ? (
                <div className="chart-wrap">
                  <svg viewBox={`0 0 ${lineChart.width} ${lineChart.height}`} role="img" aria-label="Courbes recettes dépenses et solde cumulé">
                    <polyline className="line line-income" fill="none" points={lineChart.incomePoints} />
                    <polyline className="line line-expense" fill="none" points={lineChart.expensePoints} />
                    <polyline className="line line-balance" fill="none" points={lineChart.balancePoints} />
                    {lineChart.labels.map((item, idx) => (
                      <text key={`x-${idx}`} className="axis-label" x={item.x} y={248} textAnchor="middle">
                        {item.label}
                      </text>
                    ))}
                  </svg>
                  <div className="legend">
                    <span><i className="dot dot-income" /> Recettes</span>
                    <span><i className="dot dot-expense" /> Dépenses</span>
                    <span><i className="dot dot-balance" /> Solde cumulé</span>
                  </div>
                </div>
              ) : (
                <p className="empty-cell">Pas assez de données pour afficher la courbe.</p>
              )}
            </article>

            <article className="card">
              <h2>Répartition dépenses</h2>
              <p className="section-description">Comparaison avec facture / sans facture.</p>
              <div className="split-bars">
                <div>
                  <span>Avec facture</span>
                  <strong>{summary ? formatTnd(summary.expenseWithInvoice) : "0.000 TND"}</strong>
                </div>
                <div>
                  <span>Sans facture</span>
                  <strong>{summary ? formatTnd(summary.expenseWithoutInvoice) : "0.000 TND"}</strong>
                </div>
                <div>
                  <span>Dépenses standard</span>
                  <strong>{summary ? formatTnd(summary.expenseStandard) : "0.000 TND"}</strong>
                </div>
                <div>
                  <span>Dépenses exceptionelles</span>
                  <strong>{summary ? formatTnd(summary.expenseExceptional) : "0.000 TND"}</strong>
                </div>
              </div>
            </article>
          </section>
        </section>
      )}

      {loading && <p className="loading">Chargement des données...</p>}

      {entryModalOpen && (
        <div className="modal-backdrop" onClick={closeEntryModal}>
          <section className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className="modal-header">
              <h2>{form.id ? "Modifier l’opération" : "Nouvelle opération"}</h2>
              <button className="btn btn-secondary btn-sm" type="button" onClick={closeEntryModal}>
                Fermer
              </button>
            </header>
            <form className="grid" onSubmit={handleSubmit}>
              <label>
                Type
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      type: e.target.value,
                      hasInvoice: false,
                      category: "STANDARD",
                    }))
                  }
                >
                  <option value="income">Recette</option>
                  <option value="expense">Dépense</option>
                </select>
              </label>
              <label>
                Montant (TND)
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={form.amount}
                  onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
                  required
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
                  required
                />
              </label>
              <label>
                Motif
                <input
                  type="text"
                  value={form.reason}
                  onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
                  required
                />
              </label>
              {form.type === "expense" && (
                <>
                  <label className="checkbox-line">
                    <input
                      type="checkbox"
                      checked={form.hasInvoice}
                      onChange={(e) => setForm((prev) => ({ ...prev, hasInvoice: e.target.checked }))}
                    />
                    Dépense avec facture
                  </label>
                  <label>
                    Catégorie de dépense
                    <select
                      value={form.category}
                      onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    >
                      <option value="STANDARD">Standard</option>
                      <option value="EXCEPTIONAL">Exceptionelle</option>
                    </select>
                  </label>
                </>
              )}
              <div className="actions">
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {busy ? "Enregistrement..." : form.id ? "Mettre à jour" : "Ajouter"}
                </button>
                <button className="btn btn-secondary" type="button" onClick={closeEntryModal} disabled={busy}>
                  Annuler
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteModalOpen && (
        <div className="modal-backdrop" onClick={closeDeleteModal}>
          <section className="modal-card modal-sm" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Confirmer la suppression</h2>
            <p>Cette action est définitive. Voulez-vous supprimer cette opération ?</p>
            <div className="actions">
              <button className="btn btn-danger" type="button" onClick={confirmDelete} disabled={busy}>
                {busy ? "Suppression..." : "Supprimer"}
              </button>
              <button className="btn btn-secondary" type="button" onClick={closeDeleteModal} disabled={busy}>
                Annuler
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
