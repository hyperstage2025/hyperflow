// 막힘 해결: 작업이 멈춘 이유를 사람이 알아듣게 설명하고, 앱이 직접 고칠 수 있으면
// 허락 한 번만 받아 고친 뒤 멈춘 단계부터 다시 이어서 한다. ("완료"라고 넘어가지 않는다)
"use strict";
const RULES = [
  { code: "PS_WARN", re: /\[PS_WARN\]|스크립트마다 확인창/, why: "포토샵이 밖에서 보낸 스크립트마다 '실행할까요?' 확인창을 띄워서 자동 작업이 멈춰요.", how: "포토샵 설정에서 이 확인창을 끄고, 포토샵을 한 번 껐다 켤게요. 열려 있는 문서는 저장 여부를 물을 수 있어요.", allow: "확인창 끄고 포토샵 다시 켜기", act: ["edit:psAllow", "edit:psRestart"] },
  { code: "PS_NOTFOUND", re: /포토샵을 찾지 못했/, why: "이 PC에서 포토샵 설치 위치를 자동으로 찾지 못했어요.", how: "Photoshop.exe 위치를 한 번만 골라 주시면 다음부터는 그 위치로 실행해요.", allow: "포토샵 위치 고르기", pick: "ps" },
  { code: "AE_NOTFOUND", re: /애프터 이펙트를 찾지 못했/, why: "이 PC에서 애프터 이펙트 설치 위치를 자동으로 찾지 못했어요.", how: "AfterFX.exe(맥은 After Effects 앱) 위치를 한 번만 골라 주시면 다음부터는 그 위치로 실행해요.", allow: "애프터 이펙트 위치 고르기", pick: "ae" },
  { code: "PS_STUCK", re: /\[PS_STUCK\]/, why: "포토샵이 스크립트에 응답하지 않았어요. 대부분 포토샵 창에 확인·오류 창이 떠 있거나 다른 작업 중일 때예요.", how: "포토샵을 껐다 켠 뒤, 막힌 장면부터 다시 할게요.", allow: "포토샵 다시 켜고 이어서", act: ["edit:psRestart"] },
  { code: "AE_STUCK", re: /\[AE_STUCK\]|애프터 이펙트 오류|애프터 이펙트가 프로젝트를 저장하지 못/, why: "애프터 이펙트가 스크립트 결과를 저장하지 못했어요. AE에서 '스크립트의 파일 쓰기 허용'이 꺼져 있거나, AE에 확인 창이 떠 있을 때 생겨요.", how: "스크립트 파일 쓰기 허용을 켜는 설정을 넣었어요. AE 창에 떠 있는 확인 창이 있으면 닫아 주시고, 막힌 장면부터 다시 할게요.", allow: "다시 이어서" },
  { code: "GEMINI_LOGIN", re: /Gemini 창에서 구글 로그인|Gemini 입력칸/, why: "기획 담당 AI(Gemini) 창이 로그인되지 않았거나 화면이 아직 준비되지 않았어요.", how: "Gemini 창을 앞으로 띄울게요. 로그인이 필요하면 로그인만 해 주세요. 준비되면 자동으로 이어서 해요.", allow: "Gemini 창 열고 이어서", act: ["gemini:open"], wait: "gemini" },
  { code: "CLAUDE_AUTH", re: /Authentication error|isn't signed in|Claude.*로그인|not logged in/i, why: "기획 담당 AI(Claude)에 로그인돼 있지 않아요.", how: "이 PC에서 쓸 수 있는 다른 AI(ChatGPT 또는 Gemini)로 바꿔서 이어서 할게요. 설정에서 언제든 되돌릴 수 있어요.", allow: "다른 AI로 바꿔서 이어서", engine: true },
  { code: "FLOW_NOWIN", re: /Flow 생성 창이 아직 없|FLOW_NOWIN|연결된 Flow 프로젝트가 없/, why: "이 프로젝트에서 그림·영상을 만들 Flow 창이 아직 정해지지 않았어요. (프로젝트마다 따로 써요)", how: "이 프로젝트 전용 Flow 프로젝트를 새로 만들어 연결한 뒤, 멈춘 단계부터 이어서 할게요. 이미 쓰던 Flow 프로젝트로 하려면 생성 창의 [열린 Flow 탭으로 지정]을 쓰세요.", allow: "이 프로젝트용 Flow 새로 만들고 이어서", act: ["gen:newFlowFor"] },
  { code: "FLOW_LOGIN", re: /Flow.*로그인|로그인이 필요합니다/, why: "Flow(구글) 창이 로그인되지 않았어요.", how: "Flow 창을 앞으로 띄울게요. 로그인만 해 주시면 이어서 해요.", allow: "Flow 창 열고 이어서", act: ["setup:flowLogin"] },
  { code: "NO_ACUT", re: /채택 컷이 없|A컷 이미지를 골라|레이어로 나눌 A컷/, why: "작업할 채택 컷이 아직 없어요.", how: "고르기 화면에서 장면마다 한 장씩 채택해 주시거나, 'AI가 골라줘'라고 하시면 AI가 골라서 이어서 해요.", allow: "AI가 골라서 이어서", ops: [{ op: "review", scene: "*", confirm: true }] },
];
function diagnose(msg) {
  const m = String(msg || "");
  const r = RULES.find((x) => x.re.test(m));
  if (r) return Object.assign({ detail: m.replace(/\s*\[[A-Z_]+\]\s*/g, " ").trim().slice(0, 240) }, r, { re: undefined });
  return { code: "OTHER", why: m.replace(/\s*\[[A-Z_]+\]\s*/g, " ").trim().slice(0, 240) || "알 수 없는 오류", how: "같은 단계를 한 번 더 시도해 볼게요. 또 막히면 진단 기록을 남겨요.", allow: "다시 시도", detail: "" };
}
module.exports = { diagnose, RULES };
