// AI가 낸 JSON 고치기: 코드 블록·앞뒤 글 제거 → 그대로 읽기 → 안 되면 흔한 실수를 고쳐서 다시
//  (문자열 안의 따옴표, 줄바꿈, 끝의 쉼표, 굽은 따옴표, 잘린 끝)
function extract(t) {
  t = String(t || "");
  const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  if (m && m[1].includes("{")) t = m[1];
  const a = t.indexOf("{"); if (a < 0) throw new Error("AI 답에서 JSON을 찾지 못했어요.");
  const b = t.lastIndexOf("}");
  return b > a ? t.slice(a, b + 1) : t.slice(a);
}
// 문자열 안의 따옴표: 뒤에 , } ] : 가 오지 않는 " 는 글자로 본다
function repair(s) {
  let out = "", inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (c === "\\") { out += c + (s[i + 1] || ""); i++; continue; }
      if (c === "\n") { out += "\\n"; continue; }
      if (c === "\r") continue;
      if (c === "\t") { out += "\\t"; continue; }
      if (c === '"') {
        let j = i + 1; while (j < s.length && /\s/.test(s[j])) j++;
        const nx = s[j];
        if (nx === undefined || nx === "," || nx === "}" || nx === "]" || nx === ":") { inStr = false; out += c; continue; }
        out += '\\"'; continue;
      }
      out += c;
    } else {
      if (c === '"') inStr = true;
      out += c;
    }
  }
  if (inStr) out += '"';
  out = out.replace(/,\s*([}\]])/g, "$1");
  // 잘린 끝: 열린 괄호를 닫는다
  const st = []; let q = false;
  for (let i = 0; i < out.length; i++) { const c = out[i]; if (q) { if (c === "\\") i++; else if (c === '"') q = false; continue; } if (c === '"') q = true; else if (c === "{" || c === "[") st.push(c); else if (c === "}" || c === "]") st.pop(); }
  out = out.replace(/,\s*$/, "");
  while (st.length) out += st.pop() === "{" ? "}" : "]";
  return out;
}
function parseLoose(text) {
  const raw = extract(text);
  try { return JSON.parse(raw); } catch (e1) {
    const fixed = repair(raw.replace(/[“”]/g, '"'));
    try { return JSON.parse(fixed); } catch { const e = new Error("AI 답의 형식이 깨져서 읽지 못했어요 (" + e1.message.slice(0, 60) + ")"); e.code = "BAD_JSON"; e.raw = raw; throw e; }
  }
}
module.exports = { parseLoose, repair, extract };
