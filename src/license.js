// 유료 전환 준비 — 라이선스 잠금 (기본은 꺼져 있다: 지금은 누구나 그대로 쓴다)
// 켜는 법: src/license-policy.json 에 { "required": true } 를 넣고 빌드하면, 앱이 시작할 때 라이선스 키를 확인한다.
// 키 = base64url(JSON{ who, until, seats, machine? }) + "." + Ed25519 서명. 서명은 HYPERSTAGE만 가진 개인 키로 만든다
// (tools/make-license.js). 앱에는 공개 키만 들어 있어서 키를 위조할 수 없다. machine 이 있으면 그 PC에서만 열린다.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// 공개 키 (개인 키는 저장소에 두지 않는다). 처음 잠금을 켤 때 tools/make-license.js --init 으로 만든 값으로 바꾼다.
const PUBLIC_KEY = process.env.HF_LICENSE_PUB || "";

function machineId() {
  const os = require("os");
  const macs = Object.values(os.networkInterfaces()).flat().filter((n) => n && !n.internal && n.mac && n.mac !== "00:00:00:00:00:00").map((n) => n.mac).sort();
  return crypto.createHash("sha256").update(os.hostname() + "|" + (macs[0] || "") + "|" + os.platform()).digest("hex").slice(0, 16);
}
function policy() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "license-policy.json"), "utf8")); } catch { return { required: false }; }
}
function verify(key) {
  if (!key || !PUBLIC_KEY) return { ok: false, why: "키가 없어요" };
  const [body, sig] = String(key).trim().split(".");
  try {
    const ok = crypto.verify(null, Buffer.from(body), crypto.createPublicKey({ key: Buffer.from(PUBLIC_KEY, "base64"), format: "der", type: "spki" }), Buffer.from(sig, "base64url"));
    if (!ok) return { ok: false, why: "올바른 키가 아니에요" };
    const d = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (d.until && Date.now() > Date.parse(d.until)) return { ok: false, why: "사용 기간이 끝났어요 (" + d.until + ")" };
    if (d.machine && d.machine !== machineId()) return { ok: false, why: "다른 PC에서 발급된 키예요" };
    return { ok: true, who: d.who || "", until: d.until || "", seats: d.seats || 1 };
  } catch { return { ok: false, why: "키를 읽지 못했어요" }; }
}

module.exports = function register({ handle }) {
  const file = () => require("./platform").appDataDir("license.json");
  const saved = () => { try { return JSON.parse(fs.readFileSync(file(), "utf8")).key || ""; } catch { return ""; } };
  handle("license:status", () => {
    const pol = policy();
    if (!pol.required) return { required: false, ok: true, machine: machineId() };
    return Object.assign({ required: true, machine: machineId() }, verify(saved()));
  });
  handle("license:set", ({ key }) => { const v = verify(key); if (v.ok) fs.writeFileSync(file(), JSON.stringify({ key: String(key).trim(), at: Date.now() }), "utf8"); return v; });
};
module.exports.verify = verify;
module.exports.machineId = machineId;
