// HYPERSTAGE 전용: 라이선스 키 만들기 (개인 키는 이 PC에만 — 저장소에 올리지 말 것)
//   처음 한 번:  node tools/make-license.js --init            → license-private.pem 과 공개 키(HF_LICENSE_PUB) 출력
//   키 만들기:   node tools/make-license.js --who "회사" --until 2027-12-31 [--machine <PC ID>]
const fs = require("fs"), crypto = require("crypto"), a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : ""; };
if (a.includes("--init")) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  fs.writeFileSync("license-private.pem", privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  console.log("공개 키 (src/license.js 의 PUBLIC_KEY 에 넣기):\n" + publicKey.export({ type: "spki", format: "der" }).toString("base64"));
  process.exit(0);
}
const pk = crypto.createPrivateKey(fs.readFileSync("license-private.pem"));
const body = Buffer.from(JSON.stringify({ who: arg("--who"), until: arg("--until"), seats: Number(arg("--seats") || 1), machine: arg("--machine") || undefined })).toString("base64url");
console.log(body + "." + crypto.sign(null, Buffer.from(body), pk).toString("base64url"));
