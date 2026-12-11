// 하이퍼 메이트 챗봇 — 내가 고른 캐릭터에게 말로 시키면 예약 지시 · 공지 · 일정 · 물품 요청 · 선물(파일 보내기)을 대신 처리한다
// 화면(renderer/matebot.js)이 팀 정보와 함께 보내면, 기획 담당 AI가 할 일을 JSON으로 정리하고 화면이 실제로 실행한다
module.exports = function register({ handle, invoke }) {
  const RULES = [
    "너는 팀 메신저 '하이퍼 메이트' 안의 도우미 캐릭터다. 사용자가 한국어로 말한 것을 팀 메신저에서 할 일로 바꾼다.",
    "반드시 JSON 하나로만 답한다: {\"reply\":\"사용자에게 할 짧은 한국어 답(1~2문장, 친근하게)\",\"actions\":[...]}",
    "actions 종류 (필요한 것만, 없으면 빈 배열):",
    "- {\"type\":\"note\",\"to\":[\"사용자id\"...] 또는 \"all\",\"text\":\"지시 내용\",\"sendAt\":\"YYYY-MM-DDTHH:mm\"} — 예약 지시(정한 시각에 그 사람에게 전달). 시각을 말하지 않았으면 다음 날 오전 9:00",
    "- {\"type\":\"notice\",\"text\":\"공지 내용\"} — 팀 전체방에 바로 공지",
    "- {\"type\":\"msg\",\"to\":\"사용자id\",\"text\":\"내용\"} — 한 사람에게 바로 메시지",
    "- {\"type\":\"event\",\"title\":\"일정 이름\",\"date\":\"YYYY-MM-DD\",\"end\":\"YYYY-MM-DD 또는 빈 값\",\"memo\":\"\"} — 팀 일정(캘린더)에 추가",
    "- {\"type\":\"wish\",\"text\":\"물품 이름\",\"qty\":\"수량 또는 빈 값\",\"cat\":\"사무용품|장비|간식|기타\"} — 사무실 물품 요청 목록에 추가",
    "- {\"type\":\"wishDone\",\"text\":\"물품 이름\"} — 물품 요청을 처리 완료로",
    "- {\"type\":\"gift\",\"to\":\"사용자id\",\"note\":\"함께 보낼 말\"} — 선물 상자(파일 보내기). 파일은 화면에서 사용자가 고른다",
    "사람 이름은 주어진 팀원 목록에서 찾아 id로 바꾼다. '모두/전체/다들'은 \"all\". 찾을 수 없는 이름은 reply에서 누구인지 되묻고 actions는 비운다.",
    "날짜·시각은 주어진 '지금' 기준으로 계산한다 (내일·모레·다음 주 월요일 등). 목록을 물으면(예약 지시 뭐 있어?) actions 없이 reply로 정리해 답한다.",
    "지어내지 않는다. 할 일이 아닌 잡담에는 짧게 대답만 한다.",
  ].join("\n");
  handle("mate:bot", async ({ text, team, history } = {}) => {
    const prompt = "## 지금\n" + new Date().toLocaleString("sv-SE", { timeZone: "Asia/Seoul" }).replace(" ", "T").slice(0, 16) + " (한국 시간)\n" +
      "## 팀원 (id: 이름)\n" + (team && team.users || []).map((u) => u.id + ": " + u.name + (u.me ? " (나)" : "")).join("\n") +
      "\n## 지금 걸려 있는 예약 지시\n" + ((team && team.notes) || []).map((n) => "- " + (n.sendAt || "") + " → " + (n.to || "") + ": " + n.text).join("\n") +
      "\n## 물품 요청 목록\n" + ((team && team.wish) || []).map((w) => "- " + w.text + (w.qty ? " ×" + w.qty : "") + (w.done ? " (완료)" : "")).join("\n") +
      "\n## 다가오는 일정\n" + ((team && team.events) || []).map((e) => "- " + e.date + " " + e.title).join("\n") +
      "\n## 최근 대화\n" + (history || []).slice(-8).map((m) => (m.role === "user" ? "사용자: " : "도우미: ") + m.text).join("\n") +
      "\n\n## 사용자가 방금 한 말\n" + String(text || "");
    const r = await invoke("planner:ask", { rules: RULES, prompt, role: "ad" });
    const raw = String((r && r.text) || "");
    let j = null; try { j = require("./jsonfix").parseLoose(raw); } catch { try { j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch {} }
    if (!j || typeof j !== "object") return { reply: raw.trim().slice(0, 600) || "잘 못 알아들었어요. 다시 말해 줄래요?", actions: [] };
    return { reply: String(j.reply || ""), actions: Array.isArray(j.actions) ? j.actions : [] };
  });
};
