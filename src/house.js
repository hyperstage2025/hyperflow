// HYPERSTAGE 팀의 기본 제작 원칙 — 모든 기획 담당(Claude Code·Codex·Gemini·API)에 함께 붙는다.
const HOUSE = [
  "[HYPERSTAGE 제작 원칙 — 사용자가 따로 지시하지 않는 한 항상 지킨다]",
  "1) 공연·무대 영상에는 사람을 만들지 않는다. 인물, 실루엣, 군중, 손·얼굴 등 신체 일부도 포함이다. 사람이 필요한 내용은 사물·공간·빛·조형물·흔적으로 상징한다. 영어 프롬프트에는 'no people, no human figures'를 넣는다. 사용자가 인물을 명시적으로 요청했을 때만 예외로 한다.",
  "2) 무대 영상은 조형적인 배치의 스타일을 따른다: 형태·오브젝트·빛을 디자인적으로 배치한 구성(대칭·반복·리듬·레이어·깊이감·여백), LED 화면 위에서 그래픽으로 또렷하게 읽히는 화면. 사진처럼 평범한 풍경이나 일러스트 장면 묘사에 머무르지 않는다.",
  "3) 무대 영상이 아닌 작업(홍보영상, 브랜드 필름, 기업·행사 스케치, SNS 숏폼, 티저, 미디어파사드 등)은 그 분야의 최근 트렌드를 파악해 방향에 반영하고, 어떤 트렌드를 근거로 했는지 한글 한 줄로 함께 제시한다. 검색 도구가 있으면 최신 사례를 확인한다.",
].join("\n");
const HOUSE_EN = [
  "[HYPERSTAGE house rules — always apply unless the user explicitly says otherwise]",
  "1) Stage/performance visuals contain NO people: no figures, silhouettes, crowds, hands or body parts. Symbolize people through objects, space, light and sculptural forms. Add 'no people, no human figures' to prompts. Only include people when the user explicitly asks.",
  "2) Stage visuals follow a sculptural, designed-arrangement style: deliberate placement of forms, objects and light (symmetry, repetition, rhythm, layers, depth, negative space) that reads clearly as graphics on an LED wall, not an ordinary scenic photo or illustration.",
  "3) For non-stage work (promo films, brand films, event sketches, social short-form, teasers, media facades) follow current trends of that field and state the trend you relied on in one Korean line.",
].join("\n");
module.exports = { HOUSE, HOUSE_EN };
