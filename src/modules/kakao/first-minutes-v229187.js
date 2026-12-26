// @build:imports-start
import { jsonResponse } from "../runtime/http.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { kakaoFirstCardV229187 } from "./manual-guides.js";
import { optionalWithin, stripKakaoBotMention } from "./request-guards.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst } from "../nlu/date-payment.js";
// @build:imports-end
// V22.9.187 첫 10분(설계서 3-1·3-2·3-6): 아직 기록이 없는 단톡방 가계부에서 처음 받는 답을 메뉴 대신 ‘한 줄 보내 보세요’ 카드로 바꾸는 판정과 답.
// 카드의 글·단추는 manual-guides.js(kakaoFirstCardV229187)에, 약관을 앞 말풍선에 다는 일은 response-builders.js(kakaoTermsNoticeResponseV229118)에 있다.

// 이 요청이 방 가계부를 막 준비했을 때의 한 줄. 참여 안내(skill-handler.js roomJoinNoticeLine)와 첫 기록 답(group-links-first-record.js)이 같은 글을 쓴다 — 두 번 나가지 않게 한 곳에 둔다.
// ‘이 방 누구나 함께 기록할 수 있다’ 는 말은 첫 카드와 첫 기록 답의 👥 줄이 한다.
const KAKAO_ROOM_MADE_LINE_V229187 = "이 방의 공동 가계부를 준비했어요. 방금 부른 분이 소유자예요.";

// 새 첫 카드만 끄는 운영 변수(넣지 않는 것이 기본). 켜면 도움말·시작·인사·모르는 말·가계부 만들기가 앞 판의 글과 단추로 답한다. 약관의 자리·금액 없는 말·메뉴 단추·첫 기록 답은 끄지 않는다.
function kakaoFirstCardOnV229187(env = {}) {
  return !/^(?:1|true|on|yes)$/i.test(String(env?.KAKAO_FIRST_CARD_DISABLED || "").trim());
}

// 글자가 딱 이 여섯일 때만이다(봇 부르기와 빈칸만 정리한다). 이름·모임 종류를 붙인 말(‘여행 가계부 만들어줘’)과 만들기 도중에 보낸 이름은 예전 길이다. ‘새로 만들기’ 같은 단추 이름도 아래
// 여섯이 아니면 예전 그대로다 — 그래서 단추 이름을 바꿔 읽기 전의 원문으로 본다(skill-handler.js KAKAO_LEGACY_BUTTON_LABELS 가 ‘새 가계부’ 를 긴 명령 이름으로 바꾼다).
const KAKAO_LEDGER_WORDS_V229187 = new Set(["가계부", "우리집 가계부", "가계부 등록", "가계부 만들기", "가계부만들기", "새 가계부 만들기"]);
function isKakaoLedgerWordV229187(raw = "") {
  return KAKAO_LEDGER_WORDS_V229187.has(stripKakaoBotMention(String(raw || "").normalize("NFC")).replace(/\s+/g, " ").trim());
}

// 방 가계부가 막 준비된 답에서 인사·모르는 말 카드의 첫 줄. 까닭을 따로 말하는 답(읽지 못한 금액·초대·이름·예산·가계부 안내·안내 주제)은 빈 글이고, 부르는 곳(transaction-save.js)이
// 예전 글로 답한다. 관제는 이 줄로 그 답의 갈래(인사·못 알아들음)를 알아본다.
const KAKAO_WHO_ARE_YOU_V229187 = /^(?:누구세요|이거\s?뭐야|뭐야\s?이거)[\s?!~.]*$/;
function kakaoFirstCardLineV229187(utterance = "", guide = {}) {
  if (!guide.plainV229187) return "";
  if (guide.kind === "greeting") return guide.thanksV229187 ? "저도 고마워요 😊" : "안녕하세요 😊";
  if (guide.kind !== "no_match") return "";
  return KAKAO_WHO_ARE_YOU_V229187.test(normalizeText(stripKakaoBotMention(String(utterance || ""))))
    ? "말해가계부예요. 쓴 돈을 한 줄로 보내면 이 방 가계부에 저장해요."
    : "무슨 뜻인지 이해하지 못했어요.";
}

// 그 가계부에 기록이 하나도 없는가 — 한 줄만 읽는다(지운 기록은 줄이 없다). 읽지 못했거나 늦었거나 이 요청의 DB 호출 여유가 없으면 거짓이다(기록이 있는 방으로 보고 예전 답).
const KAKAO_ROOM_EMPTY_READ_MS_V229187 = 700;
async function kakaoRoomEmptyV229187(env, householdId = "") {
  const id = String(householdId || "").trim();
  if (!id || !hasDatabaseRoom(env, 2)) return false;
  const rows = await optionalWithin(supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(id)}&select=id&limit=1`, { method: "GET" }), KAKAO_ROOM_EMPTY_READ_MS_V229187, null);
  return Array.isArray(rows) && rows.length === 0;
}

// 이 방의 몇 번째 기록인가(1 = 첫 기록, 2 = 둘째). 도움말이나 딴 말을 먼저 보낸 방의 첫 기록은 보통 저장 길로 오므로, 저장과 나란히 이미 읽은 이번 달 기록(방금 저장한 것 포함)으로만 안다 —
// 읽기를 더하지 않는다. 방 가계부가 이번 달에 준비된 방(방 표식 done 의 만든 때)일 때만이고, 달이 바뀌었거나 다른 가계부를 직접 연결한 방이거나 자료가 늦었으면 0(모름 — 예전 답)이다.
function kakaoRoomRecordCountV229187({ done = null, householdId = "", rows = null } = {}) {
  if (!Array.isArray(rows) || !done?.candidate_id || String(done.candidate_id) !== String(householdId || "")) return 0;
  const madeAt = Date.parse(String(done.created_at || ""));
  if (!Number.isFinite(madeAt) || new Date(madeAt + 9 * 60 * 60 * 1000).toISOString().slice(0, 7) !== currentMonthKst()) return 0;
  return rows.length;
}

// 첫 카드 답. notice(준비·참여·이 방 가계부 한 줄)는 답 맨 앞 말풍선이 된다 — 그 줄에 약관 한 줄과 단추가 붙는다. lead 는 카드 글의 첫 줄이다.
function kakaoFirstCardReplyV229187(env, kind = "start", { notice = "", lead = "" } = {}) {
  const outputs = [kakaoFirstCardV229187(kind, lead)];
  const state = env?.__AB_KAKAO_REQUEST;
  if (notice && state) state.roomJoinNotice = notice;
  else if (notice) outputs.unshift({ simpleText: { text: notice } });
  return jsonResponse({ version: "2.0", template: { outputs } }, 200);
}
// @build:exports-start
export {
  KAKAO_ROOM_MADE_LINE_V229187, isKakaoLedgerWordV229187, kakaoFirstCardLineV229187,
  kakaoFirstCardOnV229187, kakaoFirstCardReplyV229187, kakaoRoomEmptyV229187,
  kakaoRoomRecordCountV229187,
};
// @build:exports-end
