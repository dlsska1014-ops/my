// @build:imports-start
import {
  KAKAO_CHATBOT_INVITE_LABEL_V229177, kakaoChatbotInviteUrlV229177,
} from "../public/site-config.js";
import { jsonResponse } from "../runtime/http.js";
// @build:imports-end

// V22.9.65: 버튼으로 따라 하는 사용 설명서.
// 카카오 승인권자 요청 — 기록·예산·리포트·정기지출·웹 관리 사용법을 버튼별로 나누고,
// 초등학생도 따라 할 수 있는 짧은 단계와 예시로 안내한다. 그룹 챗봇은 QuickReplies·Carousel 을
// 지원하지 않으므로 textCard 의 세로 버튼(최대 5개)과 message·mention·inviteMember 액션을 쓴다.
// 설명서는 읽기 전용이다. 사용자·가계부 행을 만들거나 기록을 저장하지 않는다.
// 버튼이 보내는 문장은 모두 아래 KAKAO_MANUAL_TRIGGERS 또는 기존 명령으로 다시 처리된다.
const KAKAO_MANUAL_CARD_DESCRIPTION_MAX = 400;
const KAKAO_MANUAL_BUTTON_LABEL_MAX = 14;
// V22.9.177: 1:1 ‘함께쓰기’ 카드 뒤에 따로 붙는 [단톡방에 초대하기] 카드의 글(카드에 단추 하나 — 앞 카드의 단추 수는 앞 판 그대로 둔다).
const KAKAO_MANUAL_INVITE_TEXT_V229177 = "같이 쓰는 단톡방에 말해가계부가 없으면 아래 단추로 초대해 보세요.";

// V22.9.72: 디자이너 피드백(2026-10-20) — ‘도움말 보기’ 워딩을 ‘도움말’로 맞춘다. 단톡방에서 ‘도움말’ 그대로는
// OpenBuilder 기본 도움말 블록(고정 패턴)이 가로채므로 단톡방 버튼 이름은 ‘도움말 보기’(스킬이 ‘도움말’로 읽는다).
const KAKAO_MANUAL_HOME = { messageText: "도움말", groupMessageText: "도움말 보기" };
// 맨 아래 ‘기록하기’: 단톡방은 입력창에 멘션을 넣는 플러그인, 1:1 은 기록 방법 화면(설명서 첫 화면에서만).
const KAKAO_MANUAL_RECORD = { label: "기록하기", plugin: "mention", fallback: { messageText: "기록방법" } };
// V22.9.187(첫 10분 설계서 3-5): 리포트보기·예산정하기·함께쓰기·웹관리하기·고치기·정기지출의 맨 아래에도 ‘기록하기’ 를 단다 — 2026-10-20 에 정한 규칙(각 화면은 ‘기록하기’ 로 끝난다)이
// 이 여섯에만 빠져 있었다. 단톡방만이다(1:1 의 단추는 그대로). 단추가 이미 다섯인 세 화면은 단톡방에서 [도움말 보기] 자리를 바꾼다.
const KAKAO_MANUAL_RECORD_ROOM_V229187 = { label: "기록하기", plugin: "mention" };
const KAKAO_MANUAL_RECORD_FOR_HOME_V229187 = { label: "기록하기", plugin: "mention", fallback: { messageText: "도움말" } };

// 토픽별 진입 문장. 공백·물음표 등을 뺀 형태로 비교한다.
// 기존 동작 명령(예산설정·남은예산·오늘기록·웹가계부 등)은 여기에 넣지 않는다.
const KAKAO_MANUAL_TRIGGERS = Object.freeze({
  home: ["사용설명서", "설명서", "사용설명서보기", "설명서보기", "매뉴얼", "메뉴얼", "사용매뉴얼", "사용메뉴얼", "사용가이드", "가이드보기", "전체가이드", "전체사용법", "처음사용하는법", "처음사용법", "멍령어"],
  record: ["기록하기", "기록하는법", "기록하는방법", "기록방법", "기록방법알려줘", "기록하는법알려줘", "입력방법", "입력하는법", "입력하는방법", "입력예시", "기록예시", "가계부입력예시", "지출입력예시", "수입입력예시", "어떻게입력해", "어떻게입력", "어떻게기록해", "어떻게기록", "카톡입력", "수입입력", "지출입력", "입력하기", "예시", "예제"],
  // V22.9.187(설계서 3-4): 적으면 무엇이 보이는지 보여 주는 화면. ‘예시’·‘예제’ 는 예전처럼 기록방법이다.
  example: ["예시보기"],
  budget: ["예산정하기", "예산정하는법", "예산정하는방법", "예산설정방법", "예산설정하는법", "예산설정하는방법", "예산가이드", "예산사용법", "예산사용방법", "예산방법", "예산안내", "예산설명"],
  report: ["리포트보기", "리포트보는법", "리포트보는방법", "리포트", "리포트보기방법", "보고서보는법", "보고서", "통계보는법", "통계보는방법", "요약보는법", "요약보는방법", "조회방법", "조회하는법", "쓴돈보는법"],
  recurring: ["정기지출", "정기지출설정방법", "정기지출설정하는법", "정기지출방법", "정기지출등록방법", "정기지출등록", "정기지출설정", "정기예산", "정기예산설정", "정기예산설정방법", "정기예산설정하는법", "고정지출", "고정지출설정", "고정지출등록", "고정지출방법", "매달나가는돈", "매달나가는돈등록", "정기결제", "정기수입", "정기수입지출", "구독료등록", "월세등록"],
  web: ["웹관리하기", "웹관리방법", "웹에서관리하기", "웹에서관리하는법", "웹관리", "웹사용법", "웹사용방법", "웹가계부사용법", "웹가계부사용방법", "웹이용방법", "웹으로관리하기", "웹가계부관리방법", "웹에서보는법"],
  together: ["함께쓰는법", "함께쓰는방법", "같이쓰는법", "같이쓰는방법", "함께쓰기", "같이쓰기", "친구와함께쓰기", "가족과함께쓰기", "공유방법", "단톡방사용법", "단톡방에서쓰는법", "공동가계부방법"],
  edit: ["고치기", "고치는법", "고치는방법", "고치기지우기", "수정하는법", "지우는법", "삭제하는법", "기록고치는법", "기록지우는법", "수정가이드", "수정방법", "삭제방법", "기록수정방법", "기록삭제방법"],
});

// V22.9.187: 설명서 화면이 관제에서 세는 이름(숫자만 — 어떤 화면이 몇 번 불렸는지). 자연어 판별이 이미 이름을 준 말은 그 이름이 먼저다(skill-handler.js metricIntent).
const KAKAO_MANUAL_INTENTS_V229187 = Object.freeze({
  home: "HELP", record: "INPUT_EXAMPLE", example: "EXAMPLE_VIEW", budget: "BUDGET_SETUP", report: "REPORT_GUIDE",
  recurring: "RECURRING_GUIDE", web: "WEB_GUIDE", together: "TOGETHER_GUIDE", edit: "EDIT_GUIDE",
});

function kakaoManualCompact(text = "") {
  return String(text || "")
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff\u{fe0f}\u{20e3}]/gu, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/^@\S+\s*/, "")
    .replace(/^\/+/, "")
    .replace(/[\s?？!！.。~·ㆍ,'"‘’“”]/g, "")
    .replace(/(?:좀)?(?:알려줘|알려주세요|보여줘|보여주세요|가르쳐줘|가르쳐주세요)$/, "")
    .toLowerCase();
}

function kakaoManualTopic(text = "") {
  const compact = kakaoManualCompact(text);
  if (!compact || compact.length > 30) return "";
  for (const [topic, words] of Object.entries(KAKAO_MANUAL_TRIGGERS)) {
    if (words.includes(compact)) return topic;
  }
  return "";
}

function kakaoManualMessageButton(label, messageText) {
  return { label: String(label).slice(0, KAKAO_MANUAL_BUTTON_LABEL_MAX), action: "message", messageText: String(messageText) };
}

function kakaoManualButtons(items = [], { group = false, invite = false } = {}) {
  const out = [];
  for (const item of items) {
    if (!item) continue;
    if (item.plugin) {
      // mention·inviteMember·invite 는 그룹 챗봇 전용 플러그인이다. 1:1 에서는 같은 뜻의 메시지 버튼으로 바꾸거나 뺀다.
      // V22.9.176: invite(‘다른 방에서도 쓰기’)는 부르는 곳이 켰을 때만(invite) 낸다 — 껐으면 1:1 처럼 대신할 단추를 쓴다.
      if (group && (item.plugin !== "invite" || invite)) out.push({ label: String(item.label).slice(0, KAKAO_MANUAL_BUTTON_LABEL_MAX), action: item.plugin });
      else if (item.fallback) out.push(kakaoManualMessageButton(item.fallback.messageText, item.fallback.messageText));
      continue;
    }
    // V22.9.72: 단톡방은 버튼 이름을 그대로 보내므로 OpenBuilder 가 가로채는 이름(도움말)은 단톡방용 이름을 따로 둔다.
    const messageText = group && item.groupMessageText ? item.groupMessageText : item.messageText;
    out.push(kakaoManualMessageButton(messageText, messageText));
    if (out.length >= 5) break;
  }
  const seen = new Set();
  return out.filter((button) => {
    const key = button.messageText ? `m:${button.messageText}` : `p:${button.action}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 5);
}

// V22.9.72: 디자이너 피드백(2026-10-20) — 버튼 이름은 띄어쓰기 없는 짧은 명령(리포트보기·예산정하기·함께쓰기·웹관리하기·
// 오늘기록·이번달요약·남은예산·예산설정·웹가계부…)으로 맞추고, ‘기록하기’는 각 화면의 맨 아래 버튼으로 둔다.
// 버튼 이름이 곧 발화이므로 새 이름은 KAKAO_MANUAL_TRIGGERS 또는 skill-handler 의 KAKAO_LEGACY_BUTTON_LABELS 로 읽힌다.
// V22.9.118 독립 검토: 단톡방에서는 이 제목의 첫 화면 답에 약관 안내 카드를 늘 단다(response-builders.js kakaoTermsNoticeResponseV229118 가 제목으로 알아본다).
const KAKAO_MANUAL_HOME_TITLE = "말해가계부 도움말";
// V22.9.187: ‘예시보기’ 의 글 — 단톡방은 보낼 말마다 봇 부르기를 적는다(mention). 1:1 은 빼고 ‘이 방’ 도 쓰지 않는다.
function kakaoManualExampleLinesV229187(mention = "", place = "") {
  return [
    `‘${mention}점심 12000원’ 을 보내면`,
    "01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요",
    "",
    `한 달 뒤 ‘${mention}이번달요약’ 을 보내면`,
    "지출: 412,000원 · 23건",
    "• 외식: 180,000원",
    "• 장보기: 124,000원 …",
    "",
    `둘이 쓴 돈은 ‘${mention}정산’ 을 보내면`,
    "한 사람 몫: 206,000원",
    "• 민지 → 준호: 23,000원",
    "",
    `지어낸 예시예요. ${place}기록에는 넣지 않았어요.`,
  ].join("\n");
}
const KAKAO_MANUAL_PAGES = Object.freeze({
  home: {
    // V22.9.68: 시작·도움말·메뉴가 모두 이 화면으로 온다. 버튼 두 번이면 모든 기능에 닿는다.
    title: KAKAO_MANUAL_HOME_TITLE,
    description: [
      "하고 싶은 것을 눌러 보세요.",
      "기록은 @말해가계부 점심 12000원 처럼 보내면 돼요.",
    ].join("\n"),
    // V22.9.148(첫 기록): 1:1 채팅에서는 봇을 부를 필요가 없다 — 예시에서 ‘@말해가계부’ 를 뺀다(단톡방은 위 글 그대로).
    directDescription: [
      "하고 싶은 것을 눌러 보세요.",
      "기록은 ‘점심 12000원’처럼 보내면 돼요.",
    ].join("\n"),
    buttons: [
      { messageText: "리포트보기" },
      { messageText: "예산정하기" },
      { messageText: "함께쓰기" },
      { messageText: "웹관리하기" },
      KAKAO_MANUAL_RECORD,
    ],
  },
  record: {
    title: "기록하는 법",
    description: [
      "@말해가계부 점심 12000원",
      "처럼 보내면 바로 기록돼요.",
      "예) 어제 병원 15000원 국민카드",
      "수입 예) 월급 250만원 들어옴",
    ].join("\n"),
    directDescription: [
      "‘점심 12000원’처럼 보내면 바로 기록돼요.",
      "예) 어제 병원 15000원 국민카드",
      "수입 예) 월급 250만원 들어옴",
    ].join("\n"),
    buttons: [
      { messageText: "오늘기록" },
      { messageText: "고치기" },
      KAKAO_MANUAL_HOME,
      { label: "기록하기", plugin: "mention" },
    ],
  },
  // V22.9.187(설계서 3-4): 기록이 없는 가계부는 요약도 비어 있어, 적으면 무엇이 보이는지 알 길이 없었다. 저장·요약·정산 답의 줄 꼴을 그대로 쓴 지어낸 예시이고(숫자는 서로 맞는다 —
  // 민지가 낸 183,000원 + 준호가 낸 229,000원 = 412,000원, 한 사람 몫 206,000원, 차이 23,000원) 저장소를 읽거나 쓰지 않는다.
  example: {
    title: "이렇게 쌓여요 (예시)",
    description: kakaoManualExampleLinesV229187("@말해가계부 ", "이 방 "),
    directDescription: kakaoManualExampleLinesV229187("", ""),
    buttons: [
      KAKAO_MANUAL_RECORD,
      { messageText: "전체메뉴" },
    ],
  },
  budget: {
    title: "예산정하기",
    description: [
      "‘예산설정’을 누르고 버튼을 차례로 고르면 끝!",
      "한 번에: 외식 예산설정 30만원",
      "(가계부 주인·관리자만 가능)",
    ].join("\n"),
    buttons: [
      { messageText: "예산설정" },
      { messageText: "남은예산" },
      { messageText: "정기지출" },
      KAKAO_MANUAL_HOME,
      KAKAO_MANUAL_RECORD_ROOM_V229187,
    ],
  },
  report: {
    title: "리포트보기",
    description: [
      "버튼을 누르면 바로 보여 드려요.",
      "다른 기간: 어제 요약 · 지난달 요약",
    ].join("\n"),
    buttons: [
      { messageText: "이번달요약" },
      { messageText: "오늘기록" },
      { messageText: "남은예산" },
      { messageText: "정산" },
      KAKAO_MANUAL_RECORD_FOR_HOME_V229187,
    ],
  },
  recurring: {
    title: "정기지출",
    description: [
      "월세·통신비처럼 매달 나가는 돈은",
      "웹 > 예산 > 정기 수입·지출에 한 번 등록하면",
      "매월 정한 날 자동으로 기록돼요.",
    ].join("\n"),
    buttons: [
      { messageText: "웹가계부" },
      KAKAO_MANUAL_HOME,
      KAKAO_MANUAL_RECORD_ROOM_V229187,
    ],
  },
  web: {
    title: "웹관리하기",
    description: [
      "‘웹가계부’를 눌러 로그인하면",
      "내역 수정·통계·예산을 크게 볼 수 있어요.",
    ].join("\n"),
    buttons: [
      { messageText: "웹가계부" },
      { messageText: "가계부만들기" },
      { messageText: "초대코드참여" },
      { messageText: "가계부전환" },
      KAKAO_MANUAL_RECORD_FOR_HOME_V229187,
    ],
  },
  together: {
    title: "함께쓰기",
    // V22.9.177: 1:1 에서는 이 카드 뒤에 [단톡방에 초대하기] 카드(카카오 공식 챗봇 초대하기 링크, 표식 chattogether)를 따로 하나 붙인다(kakaoManualOutputs).
    directInvite: "chattogether",
    // V22.9.187: 첫 기록 답에서 뺀 권한 줄을 여기로 옮겼다(단톡방만 — 1:1 글은 그대로).
    description: [
      "같은 단톡방에서 기록하면",
      "모두 한 가계부를 함께 써요.",
      "기록만 하게 하려면: @말해가계부 구성원 권한 기록만",
    ].join("\n"),
    directDescription: [
      "같은 단톡방에서 기록하면",
      "모두 한 가계부를 함께 써요.",
    ].join("\n"),
    buttons: [
      { label: "친구 초대하기", plugin: "inviteMember" },
      { messageText: "이름설정" },
      { messageText: "단톡방연결" },
      // V22.9.176: 단톡방에서는 이 자리에 ‘다른 방에서도 쓰기’(챗봇을 다른 채팅방에 초대하는 카카오 기본 단추)를 둔다. 카드 단추는 다섯 개까지라 ‘초대코드’ 와 바꾼다 —
      // ‘초대코드’ 라고 치는 길은 그대로다. 1:1 과, 이 단추를 끈 때(운영 변수 KAKAO_INVITE_BUTTON_DISABLED)는 예전처럼 ‘초대코드’ 다.
      { label: "다른 방에서도 쓰기", plugin: "invite", fallback: { messageText: "초대코드" } },
      KAKAO_MANUAL_RECORD_FOR_HOME_V229187,
    ],
  },
  edit: {
    title: "고치기",
    description: [
      "‘오늘기록’으로 번호를 보고",
      "수정 01번 금액 13000",
      "삭제 01번 처럼 보내요.",
    ].join("\n"),
    buttons: [
      { messageText: "오늘기록" },
      // V22.9.173: 누르면 이 가계부의 이름으로 된 예문과 보내는 법을 알린다(settle-commands-v229173.js).
      { messageText: "지출자 일괄 변경" },
      KAKAO_MANUAL_HOME,
      KAKAO_MANUAL_RECORD_ROOM_V229187,
    ],
  },
});
function kakaoManualCard(page, { group = false, prefix = "", invite = false } = {}) {
  const body = !group && page.directDescription ? page.directDescription : page.description;
  const description = [prefix, body].filter(Boolean).join("\n\n").slice(0, KAKAO_MANUAL_CARD_DESCRIPTION_MAX);
  return {
    textCard: {
      title: page.title,
      description,
      buttons: kakaoManualButtons(page.buttons, { group, invite }),
      buttonLayout: "vertical",
    },
  };
}

// V22.9.176: invite — ‘다른 방에서도 쓰기’ 를 낼지(부르는 곳이 운영 변수를 보고 정한다. 주지 않으면 내지 않는다).
function kakaoManualOutputs(topic = "home", { group = false, statusLine = "", invite = false } = {}) {
  const page = KAKAO_MANUAL_PAGES[topic] || KAKAO_MANUAL_PAGES.home;
  const outputs = [kakaoManualCard(page, { group, invite, prefix: topic === "home" ? statusLine : "" })];
  if (page.more) {
    const more = kakaoManualCard(page.more, { group, invite });
    if (more.textCard.buttons.length) outputs.push(more);
  }
  // V22.9.177: 1:1 에는 그룹 챗봇 기본 단추(invite)가 없다. 대신 directInvite 가 있는 화면(‘함께쓰기’)은 카드 뒤에 [단톡방에 초대하기] 카드를 따로 하나 붙인다 —
  // 앞 카드의 단추 수를 늘리지 않는다(카카오 일반 챗봇 문서는 세로 단추를 3개까지로 적는다 — 앞 카드는 앞 판의 단추 넷 그대로). 같은 운영 변수로 끈다(invite).
  if (!group && invite && page.directInvite) {
    outputs.push({ textCard: { description: KAKAO_MANUAL_INVITE_TEXT_V229177, buttons: [{ label: KAKAO_CHATBOT_INVITE_LABEL_V229177, action: "webLink", webLinkUrl: kakaoChatbotInviteUrlV229177(page.directInvite) }], buttonLayout: "vertical" } });
  }
  return outputs;
}

// V22.9.187(설계서 3-1·3-2·3-6): 아직 기록이 없는 단톡방 가계부의 첫 답. 단추 다섯 개짜리 메뉴 대신 ‘한 줄 보내 보세요’ 와 [기록하기](입력창에 봇 부르기를 넣는 카카오 기본 단추)다.
// 이 두 카드에서만 [기록하기] 를 맨 위에 둔다(사용자 결정 2026-12-25 — 다른 화면은 맨 아래 그대로). 단톡방에서만 쓴다. 약관·준비 안내는 앞 말풍선이 맡는다
// (response-builders.js kakaoTermsNoticeResponseV229118 — start 의 제목은 도움말 첫 화면처럼 늘 약관을 단다). lead 는 카드 첫 줄이다(인사·모르는 말의 한 줄, 이미 있는 가계부 이름).
const KAKAO_FIRST_CARD_TITLE_V229187 = "방금 쓴 돈을 한 줄로 보내 보세요";
const KAKAO_FIRST_CARDS_V229187 = Object.freeze({
  start: {
    title: KAKAO_FIRST_CARD_TITLE_V229187,
    lines: ["예) @말해가계부 점심 12000원", "바로 저장돼요. 이 방 누구나 같은 가계부에 함께 적을 수 있어요."],
    buttons: [KAKAO_MANUAL_RECORD, { messageText: "예시보기" }, { messageText: "전체메뉴" }],
  },
  create: {
    title: "따로 만들지 않아도 바로 쓸 수 있어요",
    lines: ["방금 쓴 돈을 한 줄로 보내 보세요.", "예) @말해가계부 점심 12000원", "이름은 웹가계부에서 바꿀 수 있어요."],
    buttons: [KAKAO_MANUAL_RECORD, { messageText: "예시보기" }, { messageText: "가계부 하나 더 만들기" }],
  },
});
function kakaoFirstCardV229187(kind = "start", lead = "") {
  const card = KAKAO_FIRST_CARDS_V229187[kind] || KAKAO_FIRST_CARDS_V229187.start;
  return {
    textCard: {
      title: card.title,
      description: [lead, ...card.lines].filter(Boolean).join("\n").slice(0, KAKAO_MANUAL_CARD_DESCRIPTION_MAX),
      buttons: kakaoManualButtons(card.buttons, { group: true }),
      buttonLayout: "vertical",
    },
  };
}

function kakaoManualReply(topic = "home", options = {}) {
  return jsonResponse({ version: "2.0", template: { outputs: kakaoManualOutputs(topic, options) } }, 200);
}

// @build:exports-start
export {
  KAKAO_FIRST_CARD_TITLE_V229187, KAKAO_MANUAL_HOME_TITLE, KAKAO_MANUAL_INTENTS_V229187,
  kakaoFirstCardV229187, kakaoManualReply, kakaoManualTopic,
};
// @build:exports-end
