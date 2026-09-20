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

function formatDay(date) {
  return dayjs(date)
    .format("dddd D MMMM YYYY")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function expenseCategoryLabel(category) {
  if (category === "EXCEPTIONAL") return "Exceptionnelle";
  if (category === "AVANCE") return "Avance";
  if (category === "VERSEMENT") return "Versement";
  return "Standard";
}

function SortIcon({ direction }) {
  return (
    <svg className="sort-icon" width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        className={`sort-arrow ${direction === "asc" ? "sort-arrow-active" : ""}`}
        d="M6 15l6-6 6 6"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className={`sort-arrow ${direction === "desc" ? "sort-arrow-active" : ""}`}
        d="M6 9l6 6 6-6"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RecentEntryCard({ label, entry, accent, onAdd, addLabel, loading }) {
  return (
    <article className={`card recent-card recent-${accent}`}>
      <div className="recent-card-head">
        <span className={`recent-icon recent-icon-${accent}`} aria-hidden="true">
          {accent === "income" ? "↑" : "↓"}
        </span>
        <div>
          <h3>{label}</h3>
          <p className="recent-day">{entry ? `Opération du ${formatDay(entry.date)}` : "—"}</p>
        </div>
      </div>
      {loading ? (
        <div className="recent-card-body recent-empty">
          <p>Chargement des dernières opérations…</p>
        </div>
      ) : entry ? (
        <div className="recent-card-body">
          <p className="recent-amount">{formatTnd(entry.amount)}</p>
          <p className="recent-reason">{entry.reason}</p>
          <p className="recent-details">
            {entry.type === "income"
              ? `TPE : ${formatTnd(entry.tpeAmount)} · Brut : ${formatTnd(entry.amount + entry.tpeAmount)}`
              : `${expenseCategoryLabel(entry.category)}${entry.hasInvoice ? " · Avec facture" : ""}${entry.employeeName ? ` · ${entry.employeeName}` : ""}`}
          </p>
          <p className="recent-added">Ajoutée le {dayjs(entry.createdAt).format("DD/MM/YYYY [à] HH:mm")}</p>
        </div>
      ) : (
        <div className="recent-card-body recent-empty">
          <p>Aucune opération enregistrée pour le moment.</p>
          <button className="btn btn-secondary btn-sm" onClick={onAdd}>{addLabel}</button>
        </div>
      )}
    </article>
  );
}

function App() {
  const [activeView, setActiveView] = useState("landing");
  const [period, setPeriod] = useState("month");
  const [date, setDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [startDate, setStartDate] = useState(dayjs().startOf("month").format("YYYY-MM-DD"));
  const [endDate, setEndDate] = useState(dayjs().endOf("month").format("YYYY-MM-DD"));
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
  // Avances specific filter
  const [selectedEmployee, setSelectedEmployee] = useState("all");
  
  // PDF specific filters
  const [pdfExpenseCategories, setPdfExpenseCategories] = useState(["STANDARD", "EXCEPTIONAL", "AVANCE", "VERSEMENT"]);

  // Table pagination & sorting
  const [entryPage, setEntryPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortOrder, setSortOrder] = useState("asc");
  const [pagination, setPagination] = useState({ total: 0, page: 1, pageSize: 20, totalPages: 1 });
  // Landing "dernières opérations"
  const [recent, setRecent] = useState({
    byDate: { income: null, expense: null },
    byAddedAt: { income: null, expense: null },
  });
  const [recentLoading, setRecentLoading] = useState(true);

  // Cloud Backup state
  const [backupStatus, setBackupStatus] = useState(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");

  const fetchBackupStatus = useCallback(async () => {
    try {
      const res = await api.get("/backup/status");
      setBackupStatus(res.data);
    } catch (err) {
      console.warn("Impossible de récupérer le statut de sauvegarde:", err.message);
    }
  }, []);

  useEffect(() => {
    fetchBackupStatus();
    const interval = setInterval(fetchBackupStatus, 45000);
    return () => clearInterval(interval);
  }, [fetchBackupStatus]);

  const handleManualBackup = async () => {
    setBackupLoading(true);
    setBackupMessage("");
    try {
      const res = await api.post("/backup/now");
      setBackupStatus(res.data.status);
      setBackupMessage("Sauvegarde locale et synchronisation Drive terminées avec succès !");
    } catch (err) {
      setBackupMessage(err.response?.data?.error || "Erreur lors de la sauvegarde.");
      if (err.response?.data?.status) {
        setBackupStatus(err.response.data.status);
      }
    } finally {
      setBackupLoading(false);
    }
  };

  const handleRetrySync = async () => {
    setBackupLoading(true);
    setBackupMessage("");
    try {
      const res = await api.post("/backup/sync");
      setBackupStatus(res.data.status);
      setBackupMessage(
        res.data.result?.synced > 0
          ? `${res.data.result.synced} fichier(s) synchronisé(s) sur Drive !`
          : "Aucun nouveau fichier ou réseau indisponible."
      );
    } catch (err) {
      setBackupMessage(err.response?.data?.error || "Erreur lors de la synchronisation.");
      if (err.response?.data?.status) {
        setBackupStatus(err.response.data.status);
      }
    } finally {
      setBackupLoading(false);
    }
  };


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
    const res = await api.get("/employees");
    return res.data;
  }, []);

  const requestData = useCallback(async () => {
    const baseParams = {
      period,
      date,
    };
    if (period === "range") {
      baseParams.startDate = startDate;
      baseParams.endDate = endDate;
    }

    const entriesParams = { ...baseParams };

    if (activeView === "entry") {
      entriesParams.page = entryPage;
      entriesParams.pageSize = pageSize;
      entriesParams.sortBy = "date";
      entriesParams.sortOrder = sortOrder;
      if (entryTypeFilter !== "all") entriesParams.type = entryTypeFilter;
      if (entryReasonFilter.trim()) entriesParams.reason = entryReasonFilter.trim();
    }

    if (activeView === "advances") {
      // Request only expense entries of category AVANCE
      entriesParams.page = entryPage;
      entriesParams.pageSize = pageSize;
      entriesParams.sortBy = "date";
      entriesParams.sortOrder = sortOrder;
      entriesParams.type = "expense";
      entriesParams.expenseCategory = "AVANCE";
    }

    // Summary params should reflect the view (for advances we want expense/AVANCE totals)
    const summaryParams = { ...baseParams };
    if (activeView === "advances") {
      summaryParams.type = "expense";
      summaryParams.expenseCategory = "AVANCE";
    }

    const [entriesRes, summaryRes, employees] = await Promise.all([
      api.get("/entries", { params: entriesParams }),
      api.get("/summary", { params: summaryParams }),
      fetchEmployees().catch(() => []),
    ]);

    return {
      entries: entriesRes.data.entries,
      totals: summaryRes.data.totals,
      employees,
      pagination: {
        total: entriesRes.data.total,
        page: entriesRes.data.page,
        pageSize: entriesRes.data.pageSize,
        totalPages: entriesRes.data.totalPages,
      },
    };
  }, [period, date, startDate, endDate, fetchEmployees, activeView, entryPage, pageSize, sortOrder, entryTypeFilter, entryReasonFilter]);

  const refreshData = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await requestData();
      setEntries(data.entries);
      setSummary(data.totals);
      setEmployees(data.employees);
      setPagination(data.pagination);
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
        setEmployees(data.employees);
        setPagination(data.pagination);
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

  useEffect(() => {
    if (activeView !== "landing") return;
    let cancelled = false;
    api
      .get("/recent")
      .then((res) => {
        if (!cancelled) setRecent(res.data);
      })
      .catch((err) => {
        if (!cancelled) console.error("Erreur lors de la récupération des dernières opérations", err);
      })
      .finally(() => {
        if (!cancelled) setRecentLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeView]);

  const advancesSummary = useMemo(() => {
    const advances = entries.filter(e => e.type === "expense" && e.category === "AVANCE");
    const grouped = advances.reduce((acc, a) => {
      const name = a.employeeName || "Inconnu";
      acc[name] = (acc[name] || 0) + a.amount;
      return acc;
    }, {});
    return Object.entries(grouped).sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const filteredAdvances = useMemo(() => {
    return entries.filter(e => e.type === "expense" && e.category === "AVANCE" && (selectedEmployee === "all" || (e.employeeName || "Inconnu") === selectedEmployee));
  }, [entries, selectedEmployee]);

  const totalAdvances = useMemo(() => filteredAdvances.reduce((s, e) => s + e.amount, 0), [filteredAdvances]);

  const versements = useMemo(() => {
    return entries.filter(e => e.type === "expense" && e.category === "VERSEMENT");
  }, [entries]);

  const totalVersements = useMemo(() => versements.reduce((s, e) => s + e.amount, 0), [versements]);

  const timelineSeries = useMemo(() => {
    const grouped = entries.reduce((acc, entry) => {
      const key = dayjs(entry.date).format("DD/MM");
      if (!acc[key]) {
        acc[key] = { income: 0, expense: 0, versement: 0 };
      }
      if (entry.type === "income") {
        acc[key].income += entry.amount;
      } else {
        if (entry.category === "VERSEMENT") {
          acc[key].versement += entry.amount;
        } else {
          acc[key].expense += entry.amount;
        }
      }
      return acc;
    }, {});

    const points = Object.keys(grouped).map((label) => ({
      label,
      income: grouped[label].income,
      expense: grouped[label].expense,
      versement: grouped[label].versement,
    }));

    points.sort((a, b) => {
      const [dayA, monthA] = a.label.split("/");
      const [dayB, monthB] = b.label.split("/");
      return Number(monthA) - Number(monthB) || Number(dayA) - Number(dayB);
    });

    let running = 0;
    return points.map((point) => {
      // For cumulative available cash, subtract both expenses and versements
      running += point.income - point.expense - point.versement;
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
      versementPoints: buildPoints("versement"),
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

  const downloadAdvancesPdf = async () => {
    try {
      setBusy(true);
      const response = await api.get("/reports/avances/pdf", { responseType: "blob" });
      const fileUrl = URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = fileUrl;
      link.setAttribute("download", "avances-sidi-ali.pdf");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(fileUrl);
    } catch (err) {
      setError(err.response?.data?.message || "Erreur de génération PDF Avances.");
    } finally {
      setBusy(false);
    }
  };

  const togglePdfCategory = (cat) => {
    setPdfExpenseCategories(prev => 
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  };

  const toggleDateSort = () => {
    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    setEntryPage(1);
  };

  const handlePageSizeChange = (event) => {
    setPageSize(Number(event.target.value));
    setEntryPage(1);
  };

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
          <button className={`nav-btn ${activeView === "advances" ? "active" : ""}`} onClick={() => setActiveView("advances")}>Avances</button>
          <button
            className={`nav-btn backup-badge ${backupStatus?.lastError ? "backup-warning" : backupStatus?.lastDriveSync ? "backup-success" : "backup-neutral"}`}
            onClick={() => setBackupModalOpen(true)}
            title="Statut et gestion de la sauvegarde Google Drive"
          >
            {backupLoading
              ? "⏳ Sauvegarde..."
              : backupStatus?.lastDriveSync
              ? `☁️ Drive ${dayjs(backupStatus.lastDriveSync).format("HH:mm")}`
              : backupStatus?.pendingCount > 0
              ? `☁️ ${backupStatus.pendingCount} en attente`
              : "☁️ Sauvegarde"}
          </button>
        </div>
      </nav>


      {error && <p className="error" role="alert">{error}</p>}

      {activeView === "landing" && (
        <section className="landing">
          <div className="hero">
            <p className="eyebrow">Restaurant Sidi Ali</p>
            <h1>Gestion intuitive & Rapports PDF professionnels.</h1>
            <p className="section-description">
              Suivez vos recettes et dépenses jour après jour, filtrez par période et générez des rapports PDF en un clic.
            </p>
            <div className="hero-actions">
              <button className="btn btn-primary" onClick={() => setActiveView("entry")}>Aller à la saisie</button>
              <button className="btn btn-secondary" onClick={() => setActiveView("visualization")}>Voir les analyses</button>
            </div>
          </div>

          <section className="card recent-section">
            <header className="recent-header">
              <div>
                <p className="eyebrow">Activité récente</p>
                <h2>Mes dernières opérations</h2>
              </div>
              {recentLoading && <span className="loading">Chargement…</span>}
            </header>
            <div className="recent-groups">
              <div className="recent-group">
                <h3 className="recent-group-title">Par date de l'opération</h3>
                <div className="recent-grid">
                  <RecentEntryCard
                    label="Dernière recette"
                    entry={recent.byDate.income}
                    accent="income"
                    loading={recentLoading}
                    addLabel="+ Ajouter une recette"
                    onAdd={() => {
                      setActiveView("entry");
                      openCreateModal("income");
                    }}
                  />
                  <RecentEntryCard
                    label="Dernière dépense"
                    entry={recent.byDate.expense}
                    accent="expense"
                    loading={recentLoading}
                    addLabel="+ Ajouter une dépense"
                    onAdd={() => {
                      setActiveView("entry");
                      openCreateModal("expense");
                    }}
                  />
                </div>
              </div>
              <div className="recent-group">
                <h3 className="recent-group-title">Par date d'ajout</h3>
                <div className="recent-grid">
                  <RecentEntryCard
                    label="Dernière recette"
                    entry={recent.byAddedAt.income}
                    accent="income"
                    loading={recentLoading}
                    addLabel="+ Ajouter une recette"
                    onAdd={() => {
                      setActiveView("entry");
                      openCreateModal("income");
                    }}
                  />
                  <RecentEntryCard
                    label="Dernière dépense"
                    entry={recent.byAddedAt.expense}
                    accent="expense"
                    loading={recentLoading}
                    addLabel="+ Ajouter une dépense"
                    onAdd={() => {
                      setActiveView("entry");
                      openCreateModal("expense");
                    }}
                  />
                </div>
              </div>
            </div>
          </section>
        </section>
      )}

      {(activeView === "entry" || activeView === "visualization" || activeView === "advances") && (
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
                  <button 
                    type="button"
                    className={`pill ${pdfExpenseCategories.includes("VERSEMENT") ? "active" : ""}`}
                    onClick={() => togglePdfCategory("VERSEMENT")}
                  >
                    Versement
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
                <select value={period} onChange={(e) => { setPeriod(e.target.value); setEntryPage(1); }}>
                  <option value="day">Jour</option>
                  <option value="week">Semaine</option>
                  <option value="month">Mois</option>
                  <option value="range">Plage personnalisée</option>
                </select>
              </label>
              {period !== "range" ? (
                <label>Date de référence
                  <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setEntryPage(1); }} />
                </label>
              ) : (
                <>
                  <label>Du <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setEntryPage(1); }} /></label>
                  <label>Au <input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setEntryPage(1); }} /></label>
                </>
              )}
              {activeView === "entry" && (
                <>
                  <label>Type
                    <select value={entryTypeFilter} onChange={(e) => { setEntryTypeFilter(e.target.value); setEntryPage(1); }}>
                      <option value="all">Tous</option>
                      <option value="income">Recettes</option>
                      <option value="expense">Dépenses</option>
                    </select>
                  </label>
                  <label>Recherche <input type="text" value={entryReasonFilter} onChange={(e) => { setEntryReasonFilter(e.target.value); setEntryPage(1); }} placeholder="Motif..." /></label>
                </>
              )}
            </div>
          </section>

          {activeView === "entry" && (
            <section className="card">
              {loading && <p className="loading">Chargement…</p>}
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>
                        <button
                          type="button"
                          className="sort-btn"
                          onClick={toggleDateSort}
                          aria-label={`Trier par date (${sortOrder === "asc" ? "croissant" : "décroissant"})`}
                          title={`Trier par date (${sortOrder === "asc" ? "croissant" : "décroissant"})`}
                        >
                          <SortIcon direction={sortOrder} />
                          Date
                        </button>
                      </th>
                      <th>Type</th>
                      <th>Montant</th>
                      <th>Motif</th>
                      <th>Détails</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => (
                      <tr key={`${entry.type}-${entry.id}`}>
                        <td>{dayjs(entry.date).format("DD/MM/YY")}</td>
                        <td>{entry.type === "income" ? "Recette" : "Dépense"}</td>
                        <td>{formatTnd(entry.amount)}</td>
                        <td>{entry.reason}</td>
                        <td>
                          {entry.type === "income" 
                            ? `TPE: ${formatTnd(entry.tpeAmount)}`
                            : `${entry.category === "EXCEPTIONAL" ? "Exc." : entry.category === "AVANCE" ? "Avance" : entry.category === "VERSEMENT" ? "Vers." : "Std."} ${entry.hasInvoice ? "(Fact.)" : ""} ${entry.employeeName ? `[${entry.employeeName}]` : ""}`}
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
              {!loading && entries.length === 0 && (
                <p className="empty-cell">Aucune opération sur cette période.</p>
              )}
              <footer className="table-footer">
                <p className="pagination-info">
                  {pagination.total > 0
                    ? `${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.total)} sur ${pagination.total} opération${pagination.total > 1 ? "s" : ""}`
                    : "Aucune opération"}
                </p>
                <div className="pagination-controls">
                  <label className="page-size-label">
                    Par page
                    <select value={pageSize} onChange={handlePageSizeChange}>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                    </select>
                  </label>
                  <div className="pagination-buttons">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEntryPage((p) => Math.max(1, p - 1))}
                      disabled={busy || entryPage <= 1}
                    >
                      ← Précédent
                    </button>
                    <span className="pagination-page">Page {pagination.page} / {pagination.totalPages}</span>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEntryPage((p) => Math.min(pagination.totalPages, p + 1))}
                      disabled={busy || entryPage >= pagination.totalPages}
                    >
                      Suivant →
                    </button>
                  </div>
                </div>
              </footer>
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
                    <span>Versements: {summary ? formatTnd(summary.expenseVersement || 0) : "0.000"}</span>
                  </div>
                </article>
                <article className="card stat">
                  <h3>Solde Final</h3>
                  <p style={{ color: summary?.balance >= 0 ? '#16a34a' : '#ef4444' }}>
                    {summary ? formatTnd(summary.balance) : "0.000 TND"}
                  </p>
                </article>
                <article className="card stat stat-versement">
                  <h3>Versements <span className="stat-badge">fonds réservés</span></h3>
                  <p style={{ color: '#4338ca' }}>
                    {summary ? formatTnd(summary.expenseVersement || 0) : "0.000 TND"}
                  </p>
                  <div className="stat-breakdown">
                    <span>{versements.length} opération{versements.length > 1 ? "s" : ""} sur la période</span>
                  </div>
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
                        <polyline className="line line-versement" fill="none" points={lineChart.versementPoints} strokeDasharray="2" />
                        <polyline className="line line-balance" fill="none" points={lineChart.balancePoints} strokeDasharray="4" />
                        {lineChart.labels.map((l, i) => (
                          <text key={i} x={l.x} y={lineChart.height - 10} textAnchor="middle" className="axis-label">{l.label}</text>
                        ))}
                      </svg>
                      <div className="legend">
                        <span><i className="dot dot-income" /> Recettes</span>
                        <span><i className="dot dot-expense" /> Dépenses</span>
                        <span><i className="dot dot-versement" /> Versements (fonds réservés)</span>
                        <span><i className="dot dot-balance" style={{ border: '1px dashed #2563eb', background: 'transparent' }} /> Solde cumulé (disponible)</span>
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

              <section className="card versements-group-viz">
                <header className="versements-header">
                  <div>
                    <h2>Versements & Fonds réservés</h2>
                    <p className="versements-subtitle">Montants versés et mis de côté pendant la période sélectionnée</p>
                  </div>
                  <div className="versements-total">
                    <span>Total versé</span>
                    <strong>{formatTnd(totalVersements)}</strong>
                  </div>
                </header>
                {versements.length > 0 ? (
                  <div className="versements-list">
                    {versements.map(v => (
                      <div key={`versement-${v.id}`} className="versement-item">
                        <div>
                          <span className="versement-reason">{v.reason}</span>
                          <span className="versement-date">{dayjs(v.date).format("DD/MM/YYYY")}</span>
                        </div>
                        <span className="versement-amount">{formatTnd(v.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty-cell">Aucun versement enregistré sur cette période.</p>
                )}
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

          {activeView === "advances" && (
            <section className="card advances-card">
              <header className="manage-header">
                <div>
                  <p className="eyebrow">Avances</p>
                  <h1>{periodDisplay}</h1>
                </div>
                <div className="header-actions">
                  <button className="btn btn-primary" onClick={downloadAdvancesPdf} disabled={busy}>Générer PDF Avances</button>
                </div>
              </header>

              <section className="card filters">
                <div className="grid">
                  <label>Employé
                    <select value={selectedEmployee} onChange={(e) => setSelectedEmployee(e.target.value)}>
                      <option value="all">Tous</option>
                      {employees.map(emp => <option key={emp} value={emp}>{emp}</option>)}
                    </select>
                  </label>
                </div>
              </section>

              <section className="card">
                <div className="advances-summary">
                  <h3>Total Avances: {formatTnd(totalAdvances)}</h3>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Employé</th>
                        <th>Motif</th>
                        <th>Montant</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAdvances.map((entry) => (
                        <tr key={`avance-${entry.id}`}>
                          <td>{dayjs(entry.date).format("DD/MM/YY")}</td>
                          <td>{entry.employeeName || "Inconnu"}</td>
                          <td>{entry.reason}</td>
                          <td>{formatTnd(entry.amount)}</td>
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
            </section>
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
                      <option value="VERSEMENT">Versement</option>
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

      {backupModalOpen && (
        <div className="modal-backdrop" onClick={() => setBackupModalOpen(false)}>
          <section className="modal-card" onClick={(e) => e.stopPropagation()}>
            <header className="modal-header">
              <h2>Protection & Sauvegarde Google Drive</h2>
              <button className="btn btn-secondary btn-sm" onClick={() => setBackupModalOpen(false)}>✕</button>
            </header>

            <div className="backup-modal-content">
              <p className="backup-intro">
                Vos données de caisse sont protégées : une sauvegarde compressée est créée sur cet ordinateur et synchronisée vers Google Drive dès qu'une connexion internet est active.
              </p>

              <div className="backup-status-grid">
                <div className="backup-stat-card">
                  <span className="backup-stat-label">Connexion Internet</span>
                  <span className={`backup-stat-val ${backupStatus?.isOnline ? "text-success" : "text-warning"}`}>
                    {backupStatus?.isOnline ? "✅ En ligne" : "⚠️ Hors-ligne"}
                  </span>
                </div>

                <div className="backup-stat-card">
                  <span className="backup-stat-label">Dernière sauvegarde locale</span>
                  <span className="backup-stat-val">
                    {backupStatus?.lastLocalBackup
                      ? dayjs(backupStatus.lastLocalBackup).format("DD/MM/YYYY [à] HH:mm")
                      : "Aucune encore"}
                  </span>
                </div>

                <div className="backup-stat-card">
                  <span className="backup-stat-label">Dernier envoi sur Google Drive</span>
                  <span className="backup-stat-val">
                    {backupStatus?.lastDriveSync
                      ? dayjs(backupStatus.lastDriveSync).format("DD/MM/YYYY [à] HH:mm")
                      : "En attente"}
                  </span>
                </div>

                <div className="backup-stat-card">
                  <span className="backup-stat-label">Sauvegardes en attente d'envoi</span>
                  <span className="backup-stat-val">
                    {backupStatus?.pendingCount || 0} fichier(s)
                  </span>
                </div>
              </div>

              {backupStatus?.serviceAccountEmail && (
                <div className="backup-account-box">
                  <p><strong>Compte Google de sauvegarde :</strong></p>
                  <code>{backupStatus.serviceAccountEmail}</code>
                  <p className="backup-account-hint">
                    Assurez-vous d'avoir créé un dossier dans votre Google Drive et de l'avoir partagé avec cet email en accès <strong>Éditeur</strong>.
                  </p>
                </div>
              )}

              {backupStatus?.folderName && (
                <p className="backup-folder-connected">
                  📁 Dossier Drive connecté : <strong>{backupStatus.folderName}</strong>
                </p>
              )}

              {backupStatus?.lastError && (
                <div className="error" style={{ marginTop: "12px" }}>
                  {backupStatus.lastError}
                </div>
              )}

              {backupMessage && (
                <div className="backup-message-banner">
                  {backupMessage}
                </div>
              )}

              <div className="actions" style={{ marginTop: "20px" }}>
                <button
                  className="btn btn-primary"
                  onClick={handleManualBackup}
                  disabled={backupLoading}
                >
                  {backupLoading ? "Sauvegarde en cours..." : "Sauvegarder maintenant"}
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleRetrySync}
                  disabled={backupLoading || backupStatus?.pendingCount === 0}
                >
                  Synchroniser vers Drive
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => setBackupModalOpen(false)}
                >
                  Fermer
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
