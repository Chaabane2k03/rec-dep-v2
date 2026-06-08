const cron = require("node-cron");
const { exec } = require("child_process");
const path = require("path");
const fs = require("fs");

const EXPORT_DIR = path.join(__dirname, "../../exports");

// Ensure export directory exists
if (!fs.existsSync(EXPORT_DIR)) {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
}

function backupDatabase() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `backup-${timestamp}.sql`;
  const filepath = path.join(EXPORT_DIR, filename);

  // DATABASE_URL format: postgresql://user:password@host:port/dbname
  // pg_dump needs connection string or individual params.
  // We can use the DATABASE_URL directly with pg_dump.
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error("[Cron] DATABASE_URL non définie.");
    return;
  }

  console.log(`[Cron] Démarrage de l'export de la base de données : ${filename}`);

  exec(`pg_dump "${connectionString}" > "${filepath}"`, (error, stdout, stderr) => {
    if (error) {
      console.error(`[Cron] Erreur lors de l'export : ${error.message}`);
      return;
    }
    if (stderr) {
      console.warn(`[Cron] Avertissement pg_dump : ${stderr}`);
    }
    console.log(`[Cron] Export réussi : ${filepath}`);
    
    // Optionnel : Nettoyage des vieux backups (ex: garder les 7 derniers jours)
    cleanOldBackups();
  });
}

function cleanOldBackups() {
  const files = fs.readdirSync(EXPORT_DIR);
  const now = Date.now();
  const sevenDaysInMs = 7 * 24 * 60 * 60 * 1000;

  files.forEach((file) => {
    const filePath = path.join(EXPORT_DIR, file);
    const stats = fs.statSync(filePath);
    if (now - stats.mtimeMs > sevenDaysInMs) {
      fs.unlinkSync(filePath);
      console.log(`[Cron] Backup supprimé car trop ancien : ${file}`);
    }
  });
}

function initCron() {
  // Exécuter tous les jours à minuit
  cron.schedule("0 0 * * *", () => {
    backupDatabase();
  });

  console.log("[Cron] Service de backup initialisé (0 0 * * *).");
  
  // Exécuter un backup au démarrage pour tester si on veut
  // backupDatabase();
}

module.exports = { initCron };
