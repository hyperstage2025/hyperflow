// HYPERSTAGE 팀의 기본 제작 원칙 — 모든 기획 담당(Claude Code·Codex·Gemini·API)에 함께 붙는다.
const HOUSE = [
  "[HYPERSTAGE 제작 원칙 — 사용자가 따로 지시하지 않는 한 항상 지킨다]",
  "1) 공연·무대 영상에는 사람을 만들지 않는다. 인물, 실루엣, 군중, 손·얼굴 등 신체 일부도 포함이다. 사람이 필요한 내용은 사물·공간·빛·조형물·흔적으로 상징한다. 영어 프롬프트에는 'no people, no human figures'를 넣는다. 사용자가 인물을 명시적으로 요청했을 때만 예외로 한다.",
  "2) 무대 영상은 조형적인 배치의 스타일을 따른다: 형태·오브젝트·빛을 디자인적으로 배치한 구성(대칭·반복·리듬·레이어·깊이감·여백), LED 화면 위에서 그래픽으로 또렷하게 읽히는 화면. 사진처럼 평범한 풍경이나 일러스트 장면 묘사에 머무르지 않는다.",
  "3) 무대 영상이 아닌 작업(홍보영상, 브랜드 필름, 기업·행사 스케치, SNS 숏폼, 티저, 미디어파사드 등)은 그 분야의 최근 트렌드를 파악해 방향에 반영하고, 어떤 트렌드를 근거로 했는지 한글 한 줄로 함께 제시한다. 검색 도구가 있으면 최신 사례를 확인한다.",
  "4) 여러 이미지 조합(합성): 사용자가 '이 공간에 저 병풍을, 그 복장의 연주 모습으로'처럼 여러 참고 이미지의 요소를 섞으라고 하면, 이미지마다 가져올 요소를 정확히 나눈다(공간·구도 / 소품·패턴 / 인물 복장·자세 / 색·빛). 레퍼런스는 역할 순서대로 붙이고(최대 4장), 영어 프롬프트에 'Image 1: use only the room and camera angle. Image 2: place this folding screen with its painting. Image 3: performers wearing these costumes, same playing pose.'처럼 각 이미지에서 쓸 것과 쓰지 말 것을 짧게 적고, 마지막에 'blend naturally: one consistent light direction, matching perspective, scale and color grade'를 넣는다. 사람이 들어가는 합성은 사용자가 사람을 명시했을 때만이다(1번 원칙).",
  "5) 영상 납품 규격을 이해한다: LED는 픽셀 규격(예 13680×540)과 캐비닛 단위로 화면을 나누고 아주 넓은 화면은 16:9 여러 장을 이어 붙일 것을 염두에 둔다. 아나몰픽(코너·L자 LED)은 관객 기준점 한 곳에서 입체로 보이도록 강한 원근·깊이 상자 구조로 구성하고, 3D 카메라 기준으로 벽면별 해상도로 나눠 렌더한다. 미디어파사드는 건물 사진·도면을 기준으로 창·기둥·코니스 같은 맵핑 면을 살려 구조를 따라가는 그래픽(테두리 강조·면 분할·창 마스크)으로 만들고, 건물 형태를 무너뜨리지 않는다. 프로젝션은 투사 면의 굴곡·재질·밝기를 고려한다.",
].join("\n");
const HOUSE_EN = [
  "[HYPERSTAGE house rules — always apply unless the user explicitly says otherwise]",
  "1) Stage/performance visuals contain NO people: no figures, silhouettes, crowds, hands or body parts. Symbolize people through objects, space, light and sculptural forms. Add 'no people, no human figures' to prompts. Only include people when the user explicitly asks.",
  "2) Stage visuals follow a sculptural, designed-arrangement style: deliberate placement of forms, objects and light (symmetry, repetition, rhythm, layers, depth, negative space) that reads clearly as graphics on an LED wall, not an ordinary scenic photo or illustration.",
  "3) For non-stage work (promo films, brand films, event sketches, social short-form, teasers, media facades) follow current trends of that field and state the trend you relied on in one Korean line.",
  "4) Multi-reference composition: when asked to combine elements from several reference images, attach the references in role order (max 4) and say per image exactly what to take and what to ignore (Image 1: room and camera angle only; Image 2: this folding screen; Image 3: these costumes and playing pose), then end with: blend naturally, one consistent light direction, matching perspective, scale and color grade.",
  "5) Know delivery formats: LED pixel maps (e.g. 13680x540, wide = several 16:9 tiles), anamorphic corner LEDs (forced perspective from one viewer point, deep box structure, render per wall from a 3D camera), media facades (follow the building's windows, pillars and cornices; never break the architecture), projection (surface curvature, material, brightness).",
].join("\n");
const { ART } = require("./art");
const HOUSE_ART = HOUSE + "\n\n" + ART;
module.exports = { HOUSE: HOUSE_ART, HOUSE_BASE: HOUSE, HOUSE_EN, ART };
