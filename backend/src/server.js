require("dotenv").config();
const express = require("express");
const cors = require("cors");
const entriesRoutes = require("./routes/entriesRoutes");
const { initCron } = require("./services/cronService");

const app = express();
const port = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get("/health", (_, res) => {
  res.json({ status: "ok" });
});

app.use("/api", entriesRoutes);

app.use((error, _, res, __) => {
  const statusCode = error.statusCode || 500;
  const message = error.message || "Erreur interne";
  res.status(statusCode).json({ message });
});

app.listen(port, () => {
  console.log(`API Sidi Ali active sur le port ${port}`);
  initCron();
});
