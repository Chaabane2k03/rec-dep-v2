const cron = require("node-cron");
const { exec } = require("child_process");
const path = require("path");
const fs = require("fs");
const dns = require("dns").promises;
const { google } = require("googleapis");

const EXPORT_DIR =
  process.env.EXPORT_DIR ||
  (fs.existsSync("/app/exports")
    ? "/app/exports"
    : path.resolve(__dirname, "../../../backups"));

// Ensure export directory exists
if (!fs.existsSync(EXPORT_DIR)) {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
}


// Runtime status
let backupStatus = {
  isConfigured: false,
  authMode: null, // "OAuth2" or "ServiceAccount"
  accountEmail: null,
  folderId: null,
  folderName: null,
  isOnline: null,
  lastLocalBackup: null,
  lastDriveSync: null,
  pendingCount: 0,
  lastError: null,
  inProgress: false,
};

// Find files helper
function findFirstExistingPath(possiblePaths) {
  for (const p of possiblePaths.filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Locate OAuth client JSON
function findOAuthClientPath() {
  return findFirstExistingPath([
    process.env.GOOGLE_OAUTH_CLIENT_FILE,
    "/app/credentials/oauth-client.json",
    path.join(__dirname, "../../../credentials/oauth-client.json"),
    path.join(__dirname, "../../credentials/oauth-client.json"),
    path.join(__dirname, "../../../client_secret_373477967872-69onceg0njt2o5h58arbtf58jbs3v2b7.apps.googleusercontent.com.json"),
    path.join(__dirname, "../../client_secret_373477967872-69onceg0njt2o5h58arbtf58jbs3v2b7.apps.googleusercontent.com.json"),
  ]);
}

// Locate OAuth tokens JSON (contains refresh_token)
function findOAuthTokensPath() {
  return findFirstExistingPath([
    process.env.GOOGLE_OAUTH_TOKENS_FILE,
    "/app/credentials/oauth-tokens.json",
    path.join(__dirname, "../../../credentials/oauth-tokens.json"),
    path.join(__dirname, "../../credentials/oauth-tokens.json"),
  ]);
}

// Locate Service Account credentials JSON (fallback)
function findServiceAccountPath() {
  return findFirstExistingPath([
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    "/app/credentials/google-credentials.json",
    path.join(__dirname, "../../../credentials/google-credentials.json"),
    path.join(__dirname, "../../credentials/google-credentials.json"),
    path.join(__dirname, "../../../rec-dep-v3-a5c2bc649e74.json"),
    path.join(__dirname, "../../rec-dep-v3-a5c2bc649e74.json"),
  ]);
}

// Check configuration on load
function checkConfiguration() {
  const oauthClientPath = findOAuthClientPath();
  const oauthTokensPath = findOAuthTokensPath();

  // Mode 1: OAuth 2.0 (Personal Drive with 15GB quota)
  if (oauthClientPath && oauthTokensPath) {
    try {
      const tokens = JSON.parse(fs.readFileSync(oauthTokensPath, "utf8"));
      if (tokens.refresh_token || tokens.access_token) {
        backupStatus.isConfigured = true;
        backupStatus.authMode = "OAuth2";
        backupStatus.credentialsPath = oauthTokensPath;
        backupStatus.lastError = null;
        return true;
      }
    } catch (e) {
      backupStatus.lastError = `Erreur lecture tokens OAuth : ${e.message}`;
    }
  } else if (oauthClientPath && !oauthTokensPath) {
    backupStatus.isConfigured = false;
    backupStatus.authMode = "OAuth2_PENDING";
    backupStatus.lastError = "Authentification requise : exécutez 'npm run auth:drive' dans backend pour autoriser l'accès.";
    return false;
  }

  // Mode 2: Service Account (Fallback for Workspace Shared Drives)
  const saPath = findServiceAccountPath();
  if (saPath) {
    try {
      const content = JSON.parse(fs.readFileSync(saPath, "utf8"));
      if (content.type === "service_account") {
        backupStatus.isConfigured = true;
        backupStatus.authMode = "ServiceAccount";
        backupStatus.accountEmail = content.client_email;
        backupStatus.credentialsPath = saPath;
        backupStatus.lastError = null;
        return true;
      }
    } catch (e) {
      backupStatus.lastError = `Erreur lecture clé Service Account : ${e.message}`;
    }
  }

  backupStatus.isConfigured = false;
  backupStatus.lastError = "Aucun identifiant Google Drive valide trouvé.";
  return false;
}

checkConfiguration();

// 2. Check internet connection
async function hasInternetConnection() {
  try {
    await dns.lookup("google.com");
    backupStatus.isOnline = true;
    return true;
  } catch {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch("https://www.googleapis.com", { signal: controller.signal });
      clearTimeout(timeoutId);
      backupStatus.isOnline = res.ok || res.status < 500;
      return backupStatus.isOnline;
    } catch {
      backupStatus.isOnline = false;
      return false;
    }
  }
}

// 3. Get Google Drive API client
function getDriveClient() {
  const oauthClientPath = findOAuthClientPath();
  const oauthTokensPath = findOAuthTokensPath();

  if (oauthClientPath && oauthTokensPath) {
    const clientData = JSON.parse(fs.readFileSync(oauthClientPath, "utf8"));
    const config = clientData.installed || clientData.web;
    const tokens = JSON.parse(fs.readFileSync(oauthTokensPath, "utf8"));

    const oauth2Client = new google.auth.OAuth2(
      config.client_id,
      config.client_secret,
      "http://localhost:3333"
    );
    oauth2Client.setCredentials(tokens);

    oauth2Client.on("tokens", (newTokens) => {
      try {
        const current = JSON.parse(fs.readFileSync(oauthTokensPath, "utf8"));
        fs.writeFileSync(oauthTokensPath, JSON.stringify({ ...current, ...newTokens }, null, 2));
      } catch {}
    });

    backupStatus.authMode = "OAuth2";
    return google.drive({ version: "v3", auth: oauth2Client });
  }

  const saPath = findServiceAccountPath();
  if (saPath) {
    const auth = new google.auth.GoogleAuth({
      keyFile: saPath,
      scopes: ["https://www.googleapis.com/auth/drive"],
    });
    backupStatus.authMode = "ServiceAccount";
    return google.drive({ version: "v3", auth });
  }

  throw new Error("Identifiants Google introuvables.");
}

// 4. Resolve or create target folder
async function resolveDriveFolder(drive) {
  if (process.env.GOOGLE_DRIVE_FOLDER_ID) {
    try {
      const folderRes = await drive.files.get({
        fileId: process.env.GOOGLE_DRIVE_FOLDER_ID,
        fields: "id, name",
        supportsAllDrives: true,
      });
      backupStatus.folderId = folderRes.data.id;
      backupStatus.folderName = folderRes.data.name;
      return folderRes.data.id;
    } catch (err) {
      console.warn(`[Backup] Dossier spécifié non accessible : ${err.message}`);
    }
  }

  // Look for "SidiAli_Backups" or any shared folder
  try {
    const res = await drive.files.list({
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: "files(id, name)",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      pageSize: 20,
    });
    const folders = res.data.files || [];
    const targetFolder = folders.find((f) => f.name === "SidiAli_Backups") || folders[0];

    if (targetFolder) {
      backupStatus.folderId = targetFolder.id;
      backupStatus.folderName = targetFolder.name;
      return targetFolder.id;
    }
  } catch (err) {
    console.warn(`[Backup] Recherche de dossier échouée : ${err.message}`);
  }

  // If using OAuth2 on personal Drive, create the folder automatically!
  if (backupStatus.authMode === "OAuth2") {
    try {
      console.log("[Backup] Création automatique du dossier 'SidiAli_Backups' sur Google Drive...");
      const newFolder = await drive.files.create({
        requestBody: {
          name: "SidiAli_Backups",
          mimeType: "application/vnd.google-apps.folder",
        },
        fields: "id, name",
      });
      backupStatus.folderId = newFolder.data.id;
      backupStatus.folderName = newFolder.data.name;
      console.log(`[Backup] Dossier 'SidiAli_Backups' créé (${newFolder.data.id}).`);
      return newFolder.data.id;
    } catch (err) {
      console.error("[Backup] Erreur création dossier :", err.message);
    }
  }

  throw new Error("Aucun dossier Google Drive accessible trouvé.");
}

// 5. Upload a file to Google Drive
async function uploadToDrive(filePath, filename) {
  const drive = getDriveClient();
  const folderId = await resolveDriveFolder(drive);

  const fileMetadata = {
    name: filename,
    parents: folderId ? [folderId] : [],
  };

  const media = {
    mimeType: "application/gzip",
    body: fs.createReadStream(filePath),
  };

  const res = await drive.files.create({
    requestBody: fileMetadata,
    media: media,
    fields: "id, name, webViewLink",
    supportsAllDrives: true,
  });

  return res.data;
}

// 6. Clean old local backups (keep last 30 days of uploaded files)
function cleanOldBackups() {
  try {
    const files = fs.readdirSync(EXPORT_DIR);
    const now = Date.now();
    const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;

    files.forEach((file) => {
      if (file.includes(".uploaded.")) {
        const filePath = path.join(EXPORT_DIR, file);
        const stats = fs.statSync(filePath);
        if (now - stats.mtimeMs > thirtyDaysInMs) {
          fs.unlinkSync(filePath);
          console.log(`[Backup] Ancien backup supprimé localement : ${file}`);
        }
      }
    });
  } catch (err) {
    console.error(`[Backup] Erreur nettoyage backups : ${err.message}`);
  }
}

// Count local pending files
function updatePendingCount() {
  try {
    const files = fs.readdirSync(EXPORT_DIR).filter(
      (f) => f.endsWith(".sql.gz") && !f.includes(".uploaded.")
    );
    backupStatus.pendingCount = files.length;
    return files;
  } catch {
    backupStatus.pendingCount = 0;
    return [];
  }
}

// 7. Sync pending local backups to Google Drive
async function syncPendingBackupsToDrive() {
  checkConfiguration();
  const pendingFiles = updatePendingCount();

  if (pendingFiles.length === 0) {
    return { synced: 0, message: "Aucun backup en attente." };
  }

  const isConnected = await hasInternetConnection();
  if (!isConnected) {
    console.log(`[Backup] Connexion internet indisponible. ${pendingFiles.length} backup(s) restent en attente.`);
    return { synced: 0, offline: true, pendingCount: pendingFiles.length };
  }

  let syncedCount = 0;
  for (const file of pendingFiles) {
    const filePath = path.join(EXPORT_DIR, file);
    try {
      console.log(`[Backup] Téléversement de ${file} vers Google Drive...`);
      await uploadToDrive(filePath, file);

      const uploadedFilename = file.replace(".sql.gz", ".uploaded.sql.gz");
      const uploadedPath = path.join(EXPORT_DIR, uploadedFilename);
      fs.renameSync(filePath, uploadedPath);

      syncedCount++;
      backupStatus.lastDriveSync = new Date().toISOString();
      backupStatus.lastError = null;
      console.log(`[Backup] ${file} synchronisé sur Google Drive avec succès.`);
    } catch (err) {
      console.error(`[Backup] Erreur lors du téléversement de ${file} :`, err.message);
      backupStatus.lastError = err.message;
      break;
    }
  }

  updatePendingCount();
  cleanOldBackups();
  return { synced: syncedCount, pendingCount: backupStatus.pendingCount };
}

// 8. Create compressed database dump
function createDatabaseDump() {
  return new Promise((resolve, reject) => {
    if (backupStatus.inProgress) {
      return reject(new Error("Une opération de sauvegarde est déjà en cours."));
    }

    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      const err = new Error("DATABASE_URL non définie.");
      backupStatus.lastError = err.message;
      return reject(err);
    }

    backupStatus.inProgress = true;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `backup-${timestamp}.sql.gz`;
    const filepath = path.join(EXPORT_DIR, filename);

    console.log(`[Backup] Création du dump compressé : ${filename}`);
    const command = `pg_dump "${connectionString}" | gzip > "${filepath}"`;

    exec(command, async (error, stdout, stderr) => {
      backupStatus.inProgress = false;

      if (error) {
        console.error(`[Backup] Erreur lors de l'export pg_dump : ${error.message}`);
        backupStatus.lastError = `Erreur pg_dump: ${error.message}`;
        if (fs.existsSync(filepath)) {
          try { fs.unlinkSync(filepath); } catch {}
        }
        return reject(error);
      }

      if (stderr) {
        console.warn(`[Backup] Remarque pg_dump : ${stderr}`);
      }

      try {
        const stats = fs.statSync(filepath);
        if (stats.size === 0) {
          fs.unlinkSync(filepath);
          const emptyErr = new Error("Le fichier de dump généré est vide.");
          backupStatus.lastError = emptyErr.message;
          return reject(emptyErr);
        }

        backupStatus.lastLocalBackup = new Date().toISOString();
        console.log(`[Backup] Dump local compressé réussi (${stats.size} octets) : ${filepath}`);

        await syncPendingBackupsToDrive();
        resolve({ filepath, filename, size: stats.size });
      } catch (err) {
        backupStatus.lastError = err.message;
        reject(err);
      }
    });
  });
}

// 9. Initialize cron schedules
function initCron() {
  checkConfiguration();
  updatePendingCount();

  console.log(`[Backup] Service initialisé en mode : ${backupStatus.authMode || "Non configuré"}`);

  setTimeout(async () => {
    try {
      console.log("[Backup Startup] Exécution du backup initial...");
      await createDatabaseDump();
    } catch (err) {
      console.warn("[Backup Startup] Remarque :", err.message);
    }
  }, 10000);

  cron.schedule("0 */2 * * *", () => {
    console.log("[Backup Cron] Déclenchement automatique (toutes les 2 heures)...");
    createDatabaseDump().catch((err) => {
      console.error("[Backup Cron] Échec :", err.message);
    });
  });

  cron.schedule("*/30 * * * *", () => {
    syncPendingBackupsToDrive().catch((err) => {
      console.error("[Backup Retry] Échec tentative synchro :", err.message);
    });
  });
}

function getStatus() {
  checkConfiguration();
  updatePendingCount();
  return { ...backupStatus };
}

module.exports = {
  initCron,
  createDatabaseDump,
  syncPendingBackupsToDrive,
  getStatus,
};
