const fs = require("fs");
const path = require("path");
const http = require("http");
const url = require("url");
const readline = require("readline");
const { google } = require("googleapis");

const CLIENT_FILE = path.resolve(__dirname, "../../credentials/oauth-client.json");
const TOKENS_FILE = path.resolve(__dirname, "../../credentials/oauth-tokens.json");

if (!fs.existsSync(CLIENT_FILE)) {
  console.error("Fichier introuvable : credentials/oauth-client.json");
  process.exit(1);
}

const clientData = JSON.parse(fs.readFileSync(CLIENT_FILE, "utf8"));
const config = clientData.installed || clientData.web;

if (!config) {
  console.error("Format de client_secret invalide (doit contenir 'installed' ou 'web').");
  process.exit(1);
}

const PORT = 3333;
const REDIRECT_URI = `http://localhost:${PORT}`;

const oauth2Client = new google.auth.OAuth2(
  config.client_id,
  config.client_secret,
  REDIRECT_URI
);

const SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
];

const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  scope: SCOPES,
  prompt: "consent", // Force to return refresh_token
});

console.log("\n========================================================");
console.log("       AUTHENTIFICATION GOOGLE DRIVE (OAUTH 2.0)");
console.log("========================================================\n");
console.log("1. Ouvrez ce lien dans votre navigateur pour autoriser l'accès :\n");
console.log(authUrl);
console.log("\n2. En attente de votre validation (un serveur local écoute sur le port " + PORT + ")...\n");

let server;

async function handleTokens(tokens) {
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
  console.log("\n✅ Authentification réussie !");
  console.log(`Tokens sauvegardés dans : ${TOKENS_FILE}`);

  oauth2Client.setCredentials(tokens);
  const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
  try {
    const userInfo = await oauth2.userinfo.get();
    console.log(`Compte Google connecté : ${userInfo.data.email}`);
  } catch {}

  const drive = google.drive({ version: "v3", auth: oauth2Client });
  console.log("\nTest de connexion avec Google Drive...");
  try {
    const about = await drive.about.get({ fields: "storageQuota, user" });
    const quota = about.data.storageQuota;
    const limitGb = (Number(quota.limit) / (1024 * 1024 * 1024)).toFixed(2);
    const usageGb = (Number(quota.usage) / (1024 * 1024 * 1024)).toFixed(2);
    console.log(`Stockage Google Drive personnel : ${usageGb} Go utilisés sur ${limitGb} Go.`);

    // Find or create "SidiAli_Backups" folder
    console.log("Recherche du dossier 'SidiAli_Backups'...");
    const folderRes = await drive.files.list({
      q: "name = 'SidiAli_Backups' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: "files(id, name)",
    });

    let folderId;
    if (folderRes.data.files && folderRes.data.files.length > 0) {
      folderId = folderRes.data.files[0].id;
      console.log(`Dossier existant trouvé : "SidiAli_Backups" (${folderId})`);
    } else {
      console.log("Création du dossier 'SidiAli_Backups' dans votre Google Drive...");
      const newFolder = await drive.files.create({
        requestBody: {
          name: "SidiAli_Backups",
          mimeType: "application/vnd.google-apps.folder",
        },
        fields: "id, name",
      });
      folderId = newFolder.data.id;
      console.log(`Dossier créé avec succès : "SidiAli_Backups" (${folderId})`);
    }

    console.log("\n🎉 TOUT EST PRÊT ! Les sauvegardes automatiques peuvent maintenant fonctionner.");
  } catch (err) {
    console.error("Erreur lors du test Google Drive :", err.message);
  }

  if (server) server.close();
  process.exit(0);
}

// Start local listener
server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith("/?code=") || req.url.includes("code=")) {
      const qs = new url.URL(req.url, `http://localhost:${PORT}`).searchParams;
      const code = qs.get("code");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h1>Authentification réussie !</h1><p>Vous pouvez fermer cet onglet et revenir dans votre terminal.</p>");

      const { tokens } = await oauth2Client.getToken(code);
      await handleTokens(tokens);
    }
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<h1>Erreur d'authentification</h1><p>" + err.message + "</p>");
    console.error("Erreur exchange token :", err.message);
  }
});

server.listen(PORT, () => {
  // Also offer manual input if browser doesn't redirect
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  rl.question("Ou si la redirection automatique ne fonctionne pas, collez le code d'autorisation ici : ", async (code) => {
    rl.close();
    if (code && code.trim()) {
      try {
        let cleanCode = code.trim();
        if (cleanCode.includes("code=")) {
          const m = cleanCode.match(/code=([^&]+)/);
          if (m) cleanCode = decodeURIComponent(m[1]);
        }
        const { tokens } = await oauth2Client.getToken(cleanCode);
        await handleTokens(tokens);
      } catch (err) {
        console.error("Erreur avec le code fourni :", err.message);
        process.exit(1);
      }
    }
  });
});

