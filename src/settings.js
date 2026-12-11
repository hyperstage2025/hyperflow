// App settings: workspace folder, tool defaults, and API keys.
// Stored in the Windows user's AppData (%APPDATA%\HyperStudio\settings.json), never inside the shared workspace.
// API keys are never sent back to the UI. They are not encrypted (plain Node has no OS key store),
// so the file lives only in this Windows account's own folder.
const fs = require("fs");
const os = require("os");
const path = require("path");

const KEY_NAMES = ["anthropic", "openai", "google", "higgsfieldKey", "higgsfieldSecret"];
const file = () => require("./platform").appDataDir("settings.json");

function load() {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    return {};
  }
}

function save(s) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(s, null, 2), "utf8");
}

function encrypt(value) {
  return "raw:" + Buffer.from(value, "utf8").toString("base64");
}

function decrypt(stored) {
  if (!stored) return "";
  try {
    // "enc:" keys were saved by the old desktop window and can't be read here; they must be entered again
    if (stored.startsWith("raw:")) return Buffer.from(stored.slice(4), "base64").toString("utf8");
  } catch {
    return "";
  }
  return "";
}

// What the UI is allowed to see: no key values, only whether each one is set.
function publicView() {
  const s = load();
  const keys = {};
  for (const k of KEY_NAMES) keys[k] = Boolean(s.keys && s.keys[k]);
  return {
    workspace: s.workspace || "",
    imageTool: s.imageTool || "ask",
    videoTool: s.videoTool || "ask",
    textTool: s.textTool || "auto",
    plannerEngine: s.plannerEngine || "claude",
    adEngine: s.adEngine || "",
    enginePicked: !!s.enginePicked,
    adModel: s.adModel || {},
    downloadDir: s.downloadDir || "",
    psPath: s.psPath || "", aePath: s.aePath || "", prPath: s.prPath || "",
    setupDone: !!s.setupDone,
    flowSignedIn: !!s.flowSignedIn,
    tourApp2: !!s.tourApp2,
    tourProject5: !!s.tourProject5,
    flowModel: s.flowModel || "Nano Banana 2.1",
    videoModel: s.videoModel || "Veo 3.1 Lite",
    videoCount: [1, 2, 4].includes(Number(s.videoCount)) ? Number(s.videoCount) : 1,
    videoRetry: Number.isFinite(Number(s.videoRetry)) && s.videoRetry !== "" && s.videoRetry != null ? Math.max(0, Math.min(6, Number(s.videoRetry))) : 3,
    runwayModel: s.runwayModel || "",
    runwayImageModel: s.runwayImageModel || "",
    runwaySession: s.runwaySession && typeof s.runwaySession === "object" ? s.runwaySession : {},
    gptModel: s.gptModel || "",
    // 한 번 정해 두는 기본 도구·모델 (확인창은 이 값으로 바로 열림)
    imgTool: s.imgTool || "flow",
    vidTool: s.vidTool || "flow",
    hfImageModel: s.hfImageModel || "",
    hfVideoModel: s.hfVideoModel || "",
    hfVideoDur: s.hfVideoDur || "5",
    roles: Array.isArray(s.roles) ? s.roles : null,
    plugins: Array.isArray(s.plugins) ? s.plugins : null,
    rolesDone: !!s.rolesDone,
    company: s.company || "",
    suggestLevel: s.suggestLevel || "some",
    shareRoots: Array.isArray(s.shareRoots) ? s.shareRoots : [],
    teamRoot: typeof s.teamRoot === "string" ? s.teamRoot : "",
    teamRoles: s.teamRoles || null,
    workWindow: s.workWindow === "show" ? "show" : "back", // 기본: 창 없이 뒤에서 (보고 싶을 때만 라이브)
    autopilot: s.autopilot && typeof s.autopilot === "object" ? s.autopilot : {},
    siteLogin: s.siteLogin && typeof s.siteLogin === "object" ? s.siteLogin : {}, // 사이트별 마지막으로 확인한 로그인 상태 (창이 없어도 보여 주기)
    keys,
    encrypted: false,
  };
}

function update(patch) {
  const s = load();
  for (const k of ["workspace", "imageTool", "videoTool", "textTool", "plannerEngine", "adEngine", "enginePicked", "adModel", "downloadDir", "psPath", "aePath", "prPath", "setupDone", "flowSignedIn", "tourApp2", "tourProject5", "teamRoles", "flowModel", "videoModel", "videoCount", "videoRetry", "runwayModel", "runwayImageModel", "runwaySession", "gptModel", "imgTool", "vidTool", "hfImageModel", "hfVideoModel", "hfVideoDur", "roles", "plugins", "rolesDone", "company", "suggestLevel", "shareRoots", "teamRoot", "autopilot", "workWindow", "siteLogin"]) if (patch[k] !== undefined) s[k] = patch[k];
  save(s);
  return publicView();
}

function setKey(name, value) {
  if (!KEY_NAMES.includes(name)) throw new Error("알 수 없는 키 이름");
  const s = load();
  s.keys = s.keys || {};
  if (value) s.keys[name] = encrypt(String(value).trim());
  else delete s.keys[name];
  save(s);
  return publicView();
}

function getKeys() {
  const s = load();
  const out = {};
  for (const k of KEY_NAMES) out[k] = decrypt(s.keys && s.keys[k]);
  return out;
}

module.exports = { publicView, update, setKey, getKeys, load };
