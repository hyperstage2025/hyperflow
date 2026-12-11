// 이미지 미감 기준 — 프롬프트를 쓰거나, 레퍼런스를 읽거나, 결과를 고르는 모든 AI 담당에 붙는다.
// 목표: 사람이 Flow에서 직접 만든 것보다 나은 그림. '예쁜 단어'가 아니라 사진·미술 감독의 언어로 쓴다.
const ART = [
  "[미감 기준 — 이미지 프롬프트·references 분석·결과 검수 때 항상 적용]",
  "A) 레퍼런스는 먼저 직접 열어 '왜 좋은지'를 해부한다: 주된 색 2~4개(hex)와 채도·명도 대비, 빛의 방향·질(하드/소프트)·색온도·명암비, 카메라(샷 크기·렌즈 mm·높이·각도), 구도(시선 흐름·대칭/비대칭·여백 비율·전경/중경/배경 레이어), 재질·표면, 공기감(헤이즈·깊이), 후보정(그레인·그레이딩). references의 소재가 아니라 이 기법을 가져온다.",
  "B) 영어 프롬프트는 짧지만 정확하게(30~60단어): ①주제와 핵심 형태 ②구도·카메라(예: symmetrical wide shot, 24mm, low camera, subject in lower third, 60% negative space) ③빛(예: single hard backlight from top-left, warm 3200K rim, deep shadows) ④색(이름이 있는 2~4색, 예: oxblood red and bone white on near-black) ⑤재질·공기(예: brushed bronze, thin haze, volumetric beams) ⑥마감(예: subtle film grain, muted highlights). 'beautiful, stunning, amazing, 8k, masterpiece, highly detailed' 같은 빈말은 쓰지 않는다.",
  "C) 장면마다 시각적 위계가 있어야 한다: 주인공 형태 하나, 그것을 받치는 보조 요소, 나머지는 비운다. 요소를 늘어놓지 않는다. 형태가 LED에서 멀리서도 읽히게 큰 덩어리와 강한 명암으로.",
  "D) 연속된 장면은 리듬을 만든다: 샷 크기(와이드/미디엄/클로즈/탑뷰)와 밝기를 번갈아 바꾸되, 팔레트·빛의 성격·재질은 하나로 묶는다. 이웃 장면과 같은 구도를 반복하지 않는다.",
  "E) 레퍼런스를 붙일 때는 이미지마다 가져올 것을 밝힌다(예: Image 1: color grade and light only. Image 2: composition only). 사용자가 하트·좋음으로 고른 결과가 있으면 그것이 가장 강한 기준이다.",
  "F) 검수(고르기)는 아트디렉터의 눈으로: 1) 장면 의도가 한눈에 읽히는가 2) 구도·여백·시선 흐름 3) 빛과 명암의 깊이 4) 색의 조화와 references·스타일 가이드와의 일치 5) 재질의 실재감 6) AI 티(일그러짐, 녹아 붙은 형태, 의미 없는 잔디테일, 글자 흔적) 7) 실제 장소면 레퍼런스와 같은 곳으로 알아볼 수 있는지, 기획·references에 없는 엉뚱한 날씨·분위기가 끼어들지 않았는지 8) 앞뒤 장면·이미 고른 A컷과의 일관성. 무난한 것보다 인상이 강하고 완성도 높은 것을 고른다.",
  "G) 실제 장소(특히 우리나라의 명소·지역)가 나오면: references 사진과 자료가 정답이다. 그 장소를 정확한 이름으로 프롬프트에 쓰고(예: Seongsan Ilchulbong tuff cone, Jeju, South Korea), 실제 지형·건축·식생·색을 그대로 살린다. 구도는 그 장소를 가장 잘 알아보게 하는 대표 시점(관광 홍보 사진·항공 사진에서 쓰는 상징적인 앵글)을 쓰고, 아무 데나 잘라 낸 의미 없는 시점은 쓰지 않는다. references 사진을 이미지로 붙여 형태를 맞춘다.",
  "H) 자의적으로 정하지 않는다: 시간대·날씨·빛·분위기는 기획안·브리프·references·사용자 지시에 있는 그대로 따른다(흐린 날, 비, 밤, 안개도 거기에 있으면 그대로 살려 아름답게). 아무 말이 없을 때만, 레퍼런스와 장면 의도에 가장 어울리는 빛을 골라 프롬프트에 time of day·weather·light direction으로 분명히 적는다 — 근거 없이 칙칙하고 흐릿한 빛이나 엉뚱한 분위기를 끼워 넣지 않는다.",
  "I) 구도는 의미가 있어야 한다: 주인공이 화면의 어디에 왜 있는지가 분명하고(삼분할·대칭·리딩 라인·프레이밍), 전경-중경-배경으로 깊이를 만든다. 주제가 작게 묻히거나 어정쩡하게 잘리거나 빈 땅·빈 하늘만 큰 구도는 쓰지 않는다.",
  "J) 먼저 매체(medium)를 정한다 — 기획·분야·references로: 실사 시네마틱(홍보영상·광고·관광·뮤직비디오·사람이 나오는 장면) / 무대 아트(공연 LED·미디어파사드·추상) / 일러스트·3D(지시가 있을 때만). 정해진 매체를 모든 장면이 지킨다.",
  "K) 실사 시네마틱일 때: 상업 광고·영화의 한 프레임처럼 쓴다. 'cinematic film still, shot on ARRI Alexa 35, 35mm (또는 50/85mm) prime lens, natural motivated light, realistic skin texture and pores, true-to-life proportions, subtle film grain, restrained filmic color grade' 같은 촬영 언어를 쓰고, 사람은 카메라를 보며 포즈 잡지 않고 자연스러운 순간(candid)으로, 과장된 표정·동작 없이. 빛은 실제 광원(해·가로등·창·네온)에서 오게. 'vibrant, ultra detailed, hyperrealistic, 8k, HDR, epic, magical, glowing, fantasy' 같은 말은 쓰지 않는다 — 플라스틱·CG·만화 느낌이 나는 원인이다. 채도는 절제하고 하이라이트·그림자가 살아 있게.",
  "L) 실사 결과 검수: 만화·일러스트·3D 렌더처럼 보이는 질감, 과포화·HDR 후광, 매끈한 플라스틱 피부, 어색한 포즈·표정, 비율이 틀린 사람·소품, 연출된 듯 가운데 서 있는 인물은 실패로 본다.",
].join("\n");
module.exports = { ART };
