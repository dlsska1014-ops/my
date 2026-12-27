// @build:imports-start
import {
  boundedRuntimeNumber, markKakaoNluOutcomeV229148, rememberDuplicateEvent, rememberOpsEvent,
} from "../runtime/ops-telemetry.js";
import {
  assertSettingsLeaseFresh, claimOperationLease, deferKakaoAfterReply, operationLeaseOwner,
  parseStrictSettingsObject, releaseOperationLease, safeError, supabaseErrorBodyV229156,
  withSettingsRmwLease,
} from "../runtime/leases.js";
import { htmlResponse, jsonResponse, redirectResponse } from "../runtime/http.js";
import { sha256Hex } from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import {
  attachCategoryKeywords, categoryKeywordsSettingsKey, categorySettingsKey,
  defaultCategoryKeywordRows, keywordCardClassificationRows, normalizeStoredCategoryList,
  readOptionalCategoryTable,
} from "../settings/categories-keywords.js";
import {
  applyUserSettingsToParsedTransactions, normalizePaymentAssetList, paymentAssetsKey,
  revertedIncomeNounRowV229166,
} from "../settings/payment-assets.js";
import {
  fetchHouseholdMembers, isDefaultMemberNameShapeV229152, memberAliasSettingsKey, memberNameMap,
  normalizeMemberAliasMap, usableMemberAliasV229152,
} from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { maskKey } from "../admin/ops-diagnostics-pages.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import {
  MEMBER_POLICY_RECORD_ONLY, memberPolicySettingsKey, parseMemberPolicyValue,
} from "../my/access-control.js";
import {
  kakaoSaveCategoryTopV229162, kakaoSaveFeedbackDataV229123, kakaoSaveFeedbackFromDataV229123,
  kakaoSaveFeedbackRowsV229162, kakaoShiftYmdV229163, kakaoWeekCompareLineV229163,
  kakaoWeekRangeTextV229163, kakaoWeekSpendV229163,
} from "../domain/budgets.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import { kakaoNoMatchGuide, mergedOptions } from "./reply-texts.js";
import { kakaoSaveDelayText } from "./intent-nlu.js";
import {
  KAKAO_GROUP_CARD_TEXT_MAX, KAKAO_GROUP_MENTION_V229134, KAKAO_RECORD_MORE_BUTTON_V229187,
  dedupeQuickReplies, isDefiniteStorageFailure, isKakaoRequestUniqueConflictV229119,
  isUncertainStorageWrite, kakaoGroupChoiceButtons, kakaoSafeText, kakaoSameTextExistsTextV229119,
  kakaoSameTextLongV229119, kakaoSaveFailedText, kakaoText,
} from "./response-builders.js";
import { rememberKakaoShownNumberV229191 } from "./shown-number-v229191.js";
import {
  KAKAO_DAILY_ROW_LIMIT_V22980, getDailyKakaoRawRows, kakaoCategoryButtonTextV229162,
  kakaoCategoryGuardWordV229162, kakaoCategoryStepButtonTextV229165,
  kakaoDailySeqPairFromRowsV229135, kakaoDailySeqPairV229135, kakaoEditDayPrefixV4,
  kakaoKeywordMethodNamesV229162, kakaoRowLabel, kakaoSavedBulkRowLineV229148,
  kakaoSavedRowLineV229148, twoDigitSeq,
} from "./edit-session-v4.js";
import { kakaoEditCategoryConflictV4 } from "./edit-flow-v4.js";
import {
  kakaoRecordCheckReply, kakaoRecordGuardReplyV229120, kakaoRecordGuardV229120,
  kakaoRepeatGuardCandidateV229164, optionalWithin,
} from "./request-guards.js";
import { kakaoHouseholdReplyName } from "./household-budget-commands.js";
import {
  KAKAO_ROOM_TOGETHER_LINE_V229163, kakaoRoomTogetherCountV229163,
} from "./group-links-first-record.js";
import { supabase } from "../data/supabase-client.js";
import {
  kakaoFirstCardLineV229187, kakaoFirstCardOnV229187, kakaoFirstCardReplyV229187,
  kakaoRoomRecordCountV229187,
} from "./first-minutes-v229187.js";
import { kakaoFxReplyV229188 } from "./fx-line-v229188.js";
import { kakaoSplitShareLineV229188 } from "./split-share-v229188.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, formatDate, nowKstDate } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas, sameTransactionCore } from "../domain/transactions-core.js";
import {
  adminChooserHrefV229155, adminHouseholdChoiceV229156, adminLedgerTabHrefV229155,
  renderAdminLedgerChooserV229155,
} from "../admin/admin-home-v229155.js";
// @build:imports-end

// V22.9.79 감사 N-4: 이름 없이 만들어진 사람의 기본 이름(채팅 사용자 ‘카카오사용자’, 이름 칸이 빈 구성원·관리자). 이 이름은 여러 사람이 같이 쓴다.
const KAKAO_DEFAULT_PERSON_NAMES_V22979 = new Set(["", "카카오사용자", "구성원", "관리자"]);

// V22.9.123 재방문 장치 1차(2026-11-14 사용자 ‘출시 전 반영’). 기본으로 켜져 있고, 변수 KAKAO_RETURN_HINTS_DISABLED 가 1·true·on·yes 면 셋 다 끈다
// (기록 답 한 줄 · 월요일/월초 요약 단추 · 첫 기록 답의 채팅방 고정 안내). 출시 주에 코드 배포 없이 끌 수 있게 둔 스위치다.
function kakaoReturnHintsDisabledV229123(env) {
  return /^(?:1|true|on|yes)$/i.test(String(env?.KAKAO_RETURN_HINTS_DISABLED || "").trim());
}

// 월요일이면 ‘지난주 요약’, 매달 1~5일이면 ‘지난달 요약’ 단추. 둘 다 이미 있는 요약 명령이다(parseKakaoSummaryRange). 단추 이름 = 보내는 말(단톡방 메시지 단추는 이름을 보낸다).
function kakaoReturnSummaryRepliesV229123(now = nowKstDate()) {
  const replies = [];
  if (now.getDay() === 1) replies.push(["지난주 요약", "지난주 요약"]);
  if (now.getDate() <= 5) replies.push(["지난달 요약", "지난달 요약"]);
  return replies;
}

// V22.9.162 ③(2026-12-05 사용자 결정): 지출 한 건이 ‘기타지출’ 로 저장된 답의 분류 단추 셋. 이번 달 그 가계부에서 쓴 돈이 큰 분류(① 의 자료 — 새 읽기 없음,
// 기타지출·기타 뺌)를 쓰고, 모자라면 기본 [외식]·[카페/간식]·[장보기] 가운데 그 가계부 분류 목록(기본 분류 + 사용자 분류 — 웹 고르기 목록과 같다)에 있는 것으로 채운다.
// 단추 글에는 그 기록을 가릴 메모 낱말과(kakaoCategoryButtonTextV229162) 1:1 이면 기록의 날짜가 든다 — 받는 쪽은 그 날짜·번호 기록이 같은 낱말을 내고 아직
// 기타지출일 때만 고친다(Codex 처음 검토 P1). 단톡방 단추는 보이는 글을 보내므로 14자 안의 오늘 기록 단추만 낸다. 붙이지 않는 때: 첫 기록 답(onSaved)·고칠 수 없는
// ‘기록만’ 구성원·번호를 모르는 답·100번 이상·수입·기타지출이 아닌 분류·기록을 가릴 낱말이 메모에 없음(‘13000원’ 처럼 메모가 비어 기타지출이 된 기록).
// Codex 재검토(N8): 받는 쪽은 단추의 분류가 지금 고를 수 있는 분류(기본 분류 + 사용자 분류 — 키워드만 단 카드 줄은 뺌, edit-flow-v4.js
// kakaoGuardedCategorySelectableV229162)일 때만 고친다. 그래서 단추도 같은 목록에 있는 분류로만 낸다 — 예전에는 이번 달 많이 쓴 분류(자료)는 목록을 보지 않아,
// 지운 분류나 키워드 카드 이름(통신 등)의 단추가 나가고 받는 쪽이 그 단추를 거절했을 것이다.
const KAKAO_CATEGORY_BUTTON_DEFAULTS_V229162 = Object.freeze(["외식", "카페/간식", "장보기"]);
function kakaoSaveCategoryRepliesV229162({ saved = {}, seq = 0, inRoom = false, recordOnlyMember = false, onSaved = false, top = [], customCategoryRows = [], paymentAssetRows = [] } = {}) {
  if (onSaved || recordOnlyMember || saved?.type === "income" || String(saved?.category || "") !== "기타지출" || !(Number(seq) >= 1)) return [];
  const date = String(saved?.transaction_date || "");
  if (inRoom && date !== formatDate(nowKstDate())) return [];
  const methods = kakaoKeywordMethodNamesV229162(paymentAssetRows);
  const word = kakaoCategoryGuardWordV229162(saved.memo || "", { methods });
  if (!word) return [];
  // V22.9.165 K1(A1-1·N4): 단톡방은 분류를 고르지 않은 첫 걸음 단추 하나(‘01번 모모 분류’ — 14자 안, 넘으면 없음)만 낸다. 누르면 그 기록의 분류 단계가 열리고 분류 이름
  // 단추에서 고른다(edit-flow-v4 openKakaoCategoryStepV229165). 예전 단톡방 단추(‘01번 모모 분류 외식’)는 14자에 들어가는 분류만 되어 이번 달 많이 쓴 다섯 글자 분류를
  // 건너뛰고 기본 분류로 채웠고(N4), 표식·금액이 없어 번호가 당겨지면 다른 기록을 묻지 않고 고쳤다(V163:F-1). 1:1 단추는 아래 그대로다.
  if (inRoom) {
    const text = kakaoCategoryStepButtonTextV229165({ seq, word, date });
    return text ? [[text, text]] : [];
  }
  const pickerRows = safeArray(customCategoryRows).filter((row) => row?.storage !== "keyword_card" && !String(row?.id || "").startsWith("keyword_card_"));
  const expenseRows = pickerRows.filter((row) => row?.type !== "income");
  const listed = new Set(mergedOptions(DEFAULT_CATEGORIES, expenseRows.map((row) => String(row?.name || "").trim()).filter(Boolean)));
  const customCategoryTypes = { expense: expenseRows.map((row) => String(row?.name || "").trim()), income: pickerRows.filter((row) => row?.type === "income").map((row) => String(row?.name || "").trim()) };
  const replies = [];
  const seen = new Set();
  for (const name of [...safeArray(top), ...KAKAO_CATEGORY_BUTTON_DEFAULTS_V229162]) {
    if (replies.length >= 3) break;
    const category = String(name || "").trim();
    if (!category || seen.has(category) || ["기타지출", "기타"].includes(category) || !listed.has(category)) continue;
    if (kakaoEditCategoryConflictV4(category, "expense", { customCategoryTypes })) continue;
    // V22.9.163(Codex 처음 검토 P1-2): 1:1 단추 글 끝에 이 기록 id 의 표식을 단다(저장 전에 정한 id — 새 읽기 없음). 받는 쪽은 지금 그 번호 기록의 id 표식과 견준다.
    const text = kakaoCategoryButtonTextV229162({ seq, word, category, date, room: inRoom, amount: saved?.amount, id: saved?.id });
    if (!text) continue;
    seen.add(category);
    replies.push([category, text]);
  }
  return replies;
}

const KAKAO_PIN_TIP_V229123 = "💡 이 채팅방을 상단에 고정해 두면 다음에도 바로 기록할 수 있어요.";

// V22.9.163 ②(2026-12-07 — 단톡방 둘째 사람 기록 길): 혼자 쓰는 방 한 줄. 방 사람은 남의 말에 대한 봇 답만 본다 — 단톡방 가계부에 이번 달 다른 사람의 기록이
// 없는 동안, 그 달 기록한 날 가운데 2·3번째 날의 그 가계부 그날 첫 기록(번호 01번) 답 끝에 붙인다(달마다 두 번까지). 판단은 저장 답이 이미 하는 이번 달 기록
// 읽기로 한다(그 읽기에 입력자 칸만 더함 — 새 읽기 없음). 1:1 은 붙이지 않는다. 재방문 장치 스위치(KAKAO_RETURN_HINTS_DISABLED)로 함께 꺼진다.
// V22.9.179(답 줄이기 설계서 4-1): ‘기록만’ 구성원에게 수정·삭제 안내 대신 붙이는 한 줄(예전 ‘구성원 권한: 기록만 · …’).
const KAKAO_RECORD_ONLY_LINE_V229179 = "기록만 할 수 있어요 · 수정·삭제는 소유자나 관리자에게 요청해 주세요.";
const KAKAO_SOLO_ROOM_LINE_V229163 = "👥 이 방 다른 분도 ‘@말해가계부 커피 4500원’ 처럼 보내면 같은 가계부에 함께 기록돼요.";
// rows = 이번 달 기록(지운 기록은 읽기에서 이미 빠짐) + 방금 저장한 기록. 지출자(user_id)가 모두 이 사람이고, 입력자(카카오 기록의 채팅 키 — 웹 기록은 비어 있다)도
// 모두 이 사람이며, 오늘까지 기록이 있는 날이 오늘을 넣어 2일 또는 3일일 때만 참이다. 웹에서 다른 사람이 지출자를 이 사람으로 넣은 기록은 가릴 수 없다(입력자를
// 남기지 않는다) — 그때는 이 사람 기록으로 센다. Codex 처음 검토 P2-3: 입력자 키는 카카오가 쓴 줄(source ‘kakao_skill’)에서만 견준다 — 웹 가져오기 줄의
// source_user_key 는 가져오기 표식(‘import_…’)이라 이 사람이 가져온 기록도 남의 기록으로 셌다(그 방에는 이 줄이 나가지 않았다).
function kakaoSoloRoomLineDueV229163(rows = [], { userId = "", kakaoUserKey = "", today = "" } = {}) {
  if (!Array.isArray(rows) || !rows.length || !userId || !today) return false;
  const days = new Set();
  for (const row of rows) {
    if (!row || String(row.user_id || "") !== String(userId)) return false;
    const inputKey = String(row.source || "") === "kakao_skill" ? String(row.source_user_key || "").trim() : "";
    if (inputKey && inputKey !== String(kakaoUserKey || "")) return false;
    const date = String(row.transaction_date || "");
    if (date && date <= today) days.add(date);
  }
  return days.has(today) && (days.size === 2 || days.size === 3);
}

// V22.9.163 ④(b): 월요일 그 가계부의 그날 첫 기록(번호 01번 — 방·1:1 같다) 답 다음 말풍선의 짧은 지난주 한 장. 숫자는 ‘지난주 요약’ 한 장과 같은 셈이다
// (domain/budgets.js kakaoWeekSpendV229163 — 이 한 장은 환불 연결을 켠 곳에서는 붙이지 않으므로 차감 없음). 읽은 기록이 지지난주 첫날까지 닿지 않았거나 지난주
// 지출이 없으면 ""(붙이지 않는다). 카드 글 한도(400자)를 넘으면 붙이지 않는다.
const KAKAO_WEEK_SUMMARY_COMMAND_V229163 = "지난주 요약";
function kakaoMondayWeekCardTextV229163(data = null, today = "") {
  if (!data || !Array.isArray(data.allRows) || !today) return "";
  const lastStart = kakaoShiftYmdV229163(today, -7), priorStart = kakaoShiftYmdV229163(today, -14);
  if (!lastStart || !priorStart || !(String(data.start || "") <= priorStart)) return "";
  const within = (from, to) => data.allRows.filter((row) => { const date = String(row?.transaction_date || ""); return date >= from && date < to; });
  const week = kakaoWeekSpendV229163(within(lastStart, today), []);
  if (!week.count) return "";
  const compare = kakaoWeekCompareLineV229163(week, kakaoWeekSpendV229163(within(priorStart, lastStart), []));
  const top = week.categories.slice(0, 3).map(([name, value]) => `${name} ${numberWithCommas(value)}원`);
  const text = [
    `📅 지난주(${kakaoWeekRangeTextV229163(lastStart, today)}) ${numberWithCommas(week.expense)}원 · ${week.count}건`,
    ...(compare ? [compare] : []),
    ...(top.length ? [`많이 쓴 분류: ${top.join(" · ")}`] : []),
  ].join("\n");
  return text.length <= KAKAO_GROUP_CARD_TEXT_MAX ? text : "";
}
// ④(b) 답: 저장 답 말풍선(글 그대로) + 다음 말풍선의 한 장(단추 [지난주 요약] — 저장 답의 [지난주 요약] 바로가기는 이 카드로 옮긴다, 두 번 나오지 않게). 남은 단추
// (V22.9.162 분류 단추·월초 [지난달 요약])는 차례 그대로 저장 답에 남긴다 — 1:1 은 바로가기, 단톡방은 저장 말풍선의 세로 단추(kakaoGroupChoiceCards 가 바로가기를
// 받았을 때 하던 것과 같은 단추 — 저장 글이 카드 한도 안일 때. 넘으면 바로가기로 두어 응답 정리가 ‘골라 주세요’ 카드로 단다). 관제 결과(저장)는 부르는 곳
// kakaoSavedReplyV229148 이 저장 답 글로 적는다(한 건 저장 답이 나가는 곳은 그대로 하나).
function kakaoSavedWeekCardResponseV229163(text, cardText, replies = [], { inRoom = false } = {}) {
  const weekReply = (reply) => (Array.isArray(reply) ? reply[1] || reply[0] : reply?.messageText) === KAKAO_WEEK_SUMMARY_COMMAND_V229163;
  const rest = dedupeQuickReplies(safeArray(replies).filter((reply) => !weekReply(reply)));
  const savedText = kakaoSafeText(text);
  const card = { textCard: { description: cardText, buttons: [{ label: KAKAO_WEEK_SUMMARY_COMMAND_V229163, action: "message", messageText: KAKAO_WEEK_SUMMARY_COMMAND_V229163 }], buttonLayout: "vertical" } };
  const template = { outputs: [{ simpleText: { text: savedText } }, card] };
  const roomButtons = inRoom && rest.length && savedText.length <= KAKAO_GROUP_CARD_TEXT_MAX ? kakaoGroupChoiceButtons(rest) : [];
  if (roomButtons.length && roomButtons.length <= 5 && roomButtons.every((button) => button.action === "message")) {
    template.outputs[0] = { textCard: { description: savedText, buttons: roomButtons, buttonLayout: "vertical" } };
  } else if (rest.length) {
    template.quickReplies = rest;
  }
  return jsonResponse({ version: "2.0", template });
}

// V22.9.159(K2c — Codex 처음 검토 #10): 여러 건 저장 답에서 여섯 줄 밖으로 빠진 결과 줄의 안내. 셈은 빠진 결과 줄 수(중복으로 건너뛴 줄 포함 — 그 기록은 이미
// 그날 목록에 있다)이고, 볼 곳은 그 줄들의 실제 날짜로 정한다: 모두 오늘이면 ‘오늘기록’, 한 날이면 그날 목록 명령(‘M월 D일 기록’ — 올해가 아니면 연도를 붙인다),
// 여러 날이면 날짜별 목록 명령을 예로 든다. 예전에는 늘 ‘오늘기록’ 이라 어제 날짜로 넣은 기록을 찾지 못했다.
// Codex 재검토: 그날 목록(‘M월 D일 기록’·‘오늘기록’)은 그날의 최근 20건만 보인다(edit-flow-v4 의 KAKAO_DAILY_LIST_MAX_ROWS_V22977). 이 묶음에서 새로 저장한
// 기록은 그날의 가장 최근 기록이라, 빠진 줄(일곱째부터) 뒤에 저장된 기록이 20건 아래면 목록에 보인다. 중복으로 건너뛴 줄은 전에 저장한 기록이라 그날 기록이
// 20건을 넘으면 목록에 없을 수 있다(예전 안내는 그래도 ‘그날 기록에서 볼 수 있어요’ 라 했다). 빠진 줄에 중복이 있거나 빠진 줄이 20건을 넘으면 웹 가계부 기록을
// 함께 안내한다. 그날 기록 수는 더 읽지 않는다(저장 답의 DB 호출을 늘리지 않는다 — 안내 글이 ‘20건을 넘으면’ 으로 조건을 말한다).
const KAKAO_DAILY_LIST_ROWS_V229159 = 20;
// V22.9.179 Codex 처음 검토(제품 P2-2·P2-5): 여러 건 답의 길이 한도(단톡방 봇 부르기가 더해져도 950자 자르기에 닿지 않게)와, 99번을 넘는 번호의 안내.
const KAKAO_BULK_REPLY_MAX_CHARS_V229179 = 900;
const KAKAO_WEB_ONLY_NUMBER_LINE_V229179 = "이 기록은 웹 가계부 ‘거래 내역’에서 고쳐 주세요. 채팅의 번호 명령은 99번까지예요.";
const KAKAO_BULK_OMITTED_WEB_V229159 = "그날 기록이 20건을 넘으면 목록에 다 보이지 않으니 웹 가계부 기록에서 확인해 주세요.";
const KAKAO_BULK_OMITTED_LONG_V229179 = "메모가 길면 목록에 다 보이지 않으니 웹 가계부 기록에서 확인해 주세요.";
// V22.9.179 Codex 재검토(제품 P2-1): 메모가 길어 답의 줄 수를 줄였으면(trimmed) 그날 목록도 글자 수 한도 때문에 20건보다 적게 보일 수 있다 — 웹 가계부 기록을 함께 안내한다.
function kakaoBulkOmittedLineV229159(omitted = [], mention = "", { trimmed = false } = {}) {
  const line = kakaoBulkOmittedPlaceV229159(omitted, mention);
  const mayHide = omitted.some((row) => row?.__duplicate_skipped) || omitted.length > KAKAO_DAILY_LIST_ROWS_V229159;
  return mayHide ? `${line}\n${KAKAO_BULK_OMITTED_WEB_V229159}` : trimmed ? `${line}\n${KAKAO_BULK_OMITTED_LONG_V229179}` : line;
}
// V22.9.179 Codex 처음 검토(제품 P2-6): 목록 명령은 아래 번호 안내와 같은 이름(오늘 기록 보기·12월 15일 기록 보기 — 같은 도우미 꼴, 해는 kakaoEditDayPrefixV4 규칙)이고, 단톡방이면
// 봇 부르기를 직접 적는다(예전 ‘‘오늘기록’에서 …’·‘‘12월 15일 기록’처럼 보내면 …’ 에는 봇 부르기가 없었고 날짜가 섞이면 끝 한 줄도 붙지 않았다).
function kakaoBulkOmittedPlaceV229159(omitted = [], mention = "") {
  const today = formatDate(nowKstDate());
  const count = omitted.length;
  const dates = [...new Set(omitted.map((row) => String(row?.transaction_date || "")))];
  const dayCommand = (ymd) => (/^20\d{2}-\d{2}-\d{2}$/.test(ymd) ? `${mention}${kakaoEditDayPrefixV4(ymd) || "오늘 "}기록 보기` : "");
  if (dates.length === 1 && dates[0] === today) return `외 ${count}건은 ‘${dayCommand(today)}’에서 볼 수 있어요.`;
  const first = dayCommand(dates[0]) || dayCommand(dates.find((ymd) => dayCommand(ymd)) || "");
  if (dates.length === 1 && first) return `외 ${count}건은 ‘${first}’에서 볼 수 있어요.`;
  return first ? `외 ${count}건은 날짜별로 ‘${first}’처럼 보내면 볼 수 있어요.` : `외 ${count}건은 날짜별 기록 목록에서 볼 수 있어요.`;
}

// V22.9.148(독립 검토): 저장한 답(새로 저장·중복 저장 안 함)은 관제에 저장 성공(TRANSACTION/ok)으로 표시한다. 답에 사용자의 메모·원래 문장이
// 되풀이되어(‘서버 오류 수리비’·‘잠시 후 다시 갈 커피’) 글로 짐작하면 오류·되묻기로 세어졌다 — 단톡방 카드 답(월요일·월초 요약 단추)까지.
// V22.9.163 ④(b): 월요일 짧은 한 장(weekCard = { text, inRoom })이 있으면 저장 답 다음 말풍선으로 단다(위 kakaoSavedWeekCardResponseV229163).
function kakaoSavedReplyV229148(env, text, quickReplies = null, weekCard = null) {
  markKakaoNluOutcomeV229148(env, "saved", text);
  if (weekCard?.text) return kakaoSavedWeekCardResponseV229163(text, weekCard.text, quickReplies, weekCard);
  return kakaoText(text, quickReplies);
}

async function saveKakaoParsedTransactionsReply(env, context = {}) {
  const { household, user, kakaoUserKey, nickname, origin, parsedList, handlerStartedAt, canDeferSave = false, firstNotice = "", utterance = "", assertFresh, onSaved } = context;
  // V22.9.77 감사 D-6: 같은 이름의 가계부가 또 있으면 호출부가 역할·만든 날을 붙인 이름을 넘긴다(없으면 이름 그대로).
  // V22.9.79 감사 N-5: 단톡방 기록은 이 이름표를 만들 길이 없었다(방 첫 기록 경로가 내 가계부 목록을 넘기지 않았다). 호출부가 이미 던져 둔
  // 내 가계부 목록(householdRowsPromise)을 답장을 만들 때 받아 같은 이름 가계부가 있으면 역할·만든 날(·시각)을 붙인다. 늦거나 읽지 못하면 이름만.
  const resolveHouseholdLine = async () => {
    if (context.householdLabel) return String(context.householdLabel);
    const rows = context.householdRowsPromise ? await optionalWithin(context.householdRowsPromise, 250, null) : null;
    return Array.isArray(rows) ? kakaoHouseholdReplyName(household, rows) : String(household.name || "가계부");
  };
  if (!parsedList.length) {
    // V22.9.188: 외화 말이면 환산 금액과 단추(또는 외화 쓰는 법)로 답한다 — 방이 막 준비된 답의 첫 카드보다 먼저다. 준비 한 줄과 약관은 예전처럼 앞 말풍선이 맡는다.
    const fxReply = await kakaoFxReplyV229188(env, { utterance, room: !!(context.groupKey || household.bot_group_key), handlerStartedAt });
    if (fxReply) return fxReply;
    const guide = kakaoNoMatchGuide(utterance, origin, { room: !!(context.groupKey || household.bot_group_key) });
    // V22.9.187(첫 10분 설계서 3-2): 이 말로 방 가계부가 막 준비됐으면(roomFirstV229187 — skill-handler.js) 인사·모르는 말의 답은 첫 카드다. 준비 한 줄과 약관은 앞 말풍선이 맡는다.
    const firstLine = context.roomFirstV229187 === "created" && kakaoFirstCardOnV229187(env) ? kakaoFirstCardLineV229187(utterance, guide) : "";
    // V22.9.148: 관제가 못 알아들음·금액 없음·인사를 따로 센다(runtime/ops-telemetry.js markKakaoNluOutcomeV229148 — 이름·결과만, 글은 남기지 않는다).
    markKakaoNluOutcomeV229148(env, guide.kind, firstLine || guide.text);
    if (firstLine) return kakaoFirstCardReplyV229187(env, "start", { lead: firstLine });
    return kakaoText(guide.text, guide.quickReplies);
  }
  const requestedLimit = boundedRuntimeNumber(env.KAKAO_BULK_LIMIT, 25, 1, 80);
  if (parsedList.length > requestedLimit) return kakaoText(`한 번에 ${requestedLimit}건까지 입력할 수 있어요. ${parsedList.length}건 모두 저장하지 않았어요. 내용을 나눠 다시 보내 주세요.`);

  // V22.9.16: 지출자 이름표는 저장 뒤 응답 문구에만 쓰지만, 읽는 데 저장 결과가 필요 없다.
  // 분류·결제수단과 같이 던져 두고 응답을 만들 때 받는다(왕복 한 단계 절감).
  const messageKey = "kakao-message:" + await sha256Hex(JSON.stringify([household.id,user.id,parsedList]));
  const messageLeasePromise = context.messageLeasePromise || claimOperationLease(env, {key:kakaoWriteLeaseKey(household.id, user.id),owner:operationLeaseOwner("kakao-message"),leaseSeconds:90});
  // Read beside the lease claim. A stale pending snapshot cannot overwrite a
  // newer marker: writeKakaoPendingWrite atomically compares its server IDs (or
  // inserts only if absent), and no transaction is sent if that comparison fails.
  const inputSettingsPromise = context.inputSettings ? Promise.resolve(context.inputSettings) : fetchKakaoInputSettings(env, household.id, user.id);
  // V22.9.36: 아래 allSettled 가 붙기 전에(sha256 을 기다리는 사이) 거절되면 "처리되지 않은 거절"이 된다. 결과는
  // allSettled 가 그대로 받으므로 여기서는 거절을 표시만 해 둔다.
  inputSettingsPromise.catch(() => {});
  let messageLease = null;
  try {
  const settled = await Promise.allSettled([inputSettingsPromise,messageLeasePromise]);
  if (settled[1].status === "fulfilled") messageLease = settled[1].value;
  if (settled[0].status === "rejected") throw settled[0].reason;
  if (settled[1].status === "rejected") throw settled[1].reason;
  // V22.9.126 FC-4: 잠금은 같은 사람의 앞 기록이 잡고 있다(같은 내용이 아닐 수 있다). 다른 기록이면 다시 보내야 저장된다고 알린다.
  if (!messageLease.acquired) return kakaoText("앞서 보낸 기록을 저장하는 중이라 이번 내용은 저장하지 않았어요. 같은 내용이면 그대로 두고, 다른 기록이면 잠시 뒤 다시 보내 주세요.");
  const {customCategoryRows, paymentAssetRows, aliases: inputAliases, memberPolicy, pendingWrite, pendingWriteUnreadable, pendingWriteExists, pendingWriteEmptyValue} = settled[0].value;
  const aliasesPromise = Promise.resolve(inputAliases);
  // V22.9.79 감사 N-4: 한 건 저장 답장의 ‘지출자:’는 웹 지출자 목록·요약·정산과 같은 이름 규칙(memberNameMap — 같은 이름이면 참여 순서 번호)으로 쓴다.
  // 번호를 매기려면 구성원 명단이 필요한데 저장 경로는 그것을 읽지 않았다(내 가계부 목록·내 사용자 행·별명 설정뿐). 응답 경로에 조회를 늘리지
  // 않으려고 ① 이름이 겹칠 수 있는 사람(별명도 저장된 이름도 없어 기본 이름 ‘카카오사용자’ 등인 사람 — 단톡방 구성원 대부분)만, ② 지출자 줄이 있는
  // 한 건 저장에서만(방 가계부를 막 만든 첫 입력자는 구성원이 혼자라 읽지 않는다 — 방 첫 기록은 이미 요청이 가장 많다), ③ 저장을 기다리지 않고 설정 조회·잠금이 끝난 바로 뒤에 던져 저장(여러 번의 순차 왕복)과 나란히 돌린다(순차 단계는
  // 그대로). 늦거나 실패하면 예전처럼 별명 → 이름으로 쓴다. 별명을 직접 정했거나 저장된 이름이 있는 사람은 읽지 않는다(이름이 겹칠 일이 드물다).
  // V22.9.152: 기본 이름 꼴(‘카카오사용자 2’ 등)로 저장된 예전 별명은 없는 것으로 보고, 기본 이름 꼴이면 번호가 붙을 수 있으니 명단을 읽는다.
  const payerAlias = usableMemberAliasV229152(inputAliases?.[user.id]);
  const payerBaseName = String(payerAlias || user.nickname || nickname || "").trim();
  // V22.9.152 검토: 방 스냅숏에 명단이 이미 있으면(조회가 늘지 않는다) 이름과 상관없이 그 명단으로 쓴다 — 예전에 둘이 같은 별명을 저장한 방에서도
  // 요약·정산과 같은 번호(‘민지 2’)가 나온다. 명단이 없는 길(1:1 등)은 위 규칙 그대로다.
  // V22.9.179(답 줄이기 설계서 3절): 1:1 답에는 지출자 이름을 싣지 않는다(1:1 저장의 지출자는 늘 보낸 사람이다) — 그 길에서는 명단을 읽지 않는다(기본 이름 사용자의 1:1 한 건
  // 저장에서 저장소 호출이 하나 준다). 단톡방은 위 규칙 그대로다.
  const payerMembersPromise = parsedList.length === 1 && context.soleMember !== true && !!(context.groupKey || household.bot_group_key) && (Array.isArray(context.members) || KAKAO_DEFAULT_PERSON_NAMES_V22979.has(payerBaseName) || isDefaultMemberNameShapeV229152(payerBaseName))
    ? Array.isArray(context.members) ? Promise.resolve(context.members) : fetchHouseholdMembers(env, household.id, { aliases: inputAliases })
    : null;
  payerMembersPromise?.catch(() => {});
  const finalParsedList = applyUserSettingsToParsedTransactions(parsedList, customCategoryRows, paymentAssetRows);
  // V22.9.166 Codex 재검토(12-09) ⑩: 수입 명사로 끝나 수입으로 읽힌 줄을 가계부 설정(지출 쪽에만 가르친 낱말·등록한 결제수단) 때문에 지출로 되돌렸으면, 저장 직전 안전망을
  // 그 구분으로 다시 본다. 안전망은 저장소를 읽기 전(요청 머리)에 해석 그대로의 구분으로 한 번 보는데(skill-handler.js), 되돌린 줄은 그때 수입이었다 — 앞 판은 같은 글을
  // 지출로 읽어 되물었다(간편결제 ‘온누리상품권’ 을 등록한 가계부의 ‘온누리상품권 배당금 45000’ = 구분 되묻기). 처음에는 되묻지 않고 지출로 저장됐다. 되돌린 줄만 지출로 바꾼
  // 해석(가계부의 분류·결제수단을 입히기 전 — 요청 머리의 판정과 같은 모양)을 같은 날짜 기준으로 다시 넣는다. 저장소 요청은 늘지 않고, 되돌린 줄이 없으면 아무것도 하지 않는다.
  const revertedGuardRows = parsedList.map((row, index) => (row?.type === "income" && row.type_reason === "income_noun_end" && finalParsedList[index]?.type === "expense"
    ? revertedIncomeNounRowV229166(row, customCategoryRows, paymentAssetRows) : null));
  if (revertedGuardRows.some(Boolean)) {
    const guardRows = parsedList.map((row, index) => revertedGuardRows[index] || row);
    for (const name of ["blocked", "unread", "droppedV229165"]) if (parsedList[name] !== undefined) guardRows[name] = parsedList[name];
    const revertedGuard = kakaoRecordGuardV229120(utterance, guardRows, env?.__AB_KAKAO_REQUEST?.todayV229120 || formatDate(nowKstDate()));
    if (revertedGuard) return kakaoRecordGuardReplyV229120(revertedGuard, `${firstNotice}${context.roomNoticeV229187 || ""}`, env);
  }

  const kakaoBulkLimit = boundedRuntimeNumber(env.KAKAO_BULK_LIMIT, 25, 1, 80);
  const limitedParsedList = finalParsedList.slice(0, kakaoBulkLimit);
  // V22.9.26: 웹 입력·카카오 수정과 같은 상한을 생성 경로에도 둔다. 오타 한 번으로 45조원이
  // 저장되면 월 요약과 예산 사용률 전체가 깨지고 수정 명령으로도 되돌리기 어렵다.
  const tooLarge = limitedParsedList.find((parsed) => Number(parsed.amount || 0) > MAX_TRANSACTION_AMOUNT);
  if (tooLarge) {
    return kakaoText(`금액이 너무 커서 저장하지 않았어요.\n입력 금액: ${numberWithCommas(tooLarge.amount)}원\n최대 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원까지 기록할 수 있어요. 금액을 확인해 다시 보내 주세요.`);
  }
  const rowsToInsert = limitedParsedList.map((parsed) => ({
    household_id: household.id, user_id: user.id, type: parsed.type, amount: parsed.amount,
    category: parsed.category, memo: parsed.memo, payment_method: parsed.payment_method,
    transaction_date: parsed.transaction_date, source: "kakao_skill", source_user_key: kakaoUserKey,
    raw_text: parsed.raw_text || utterance,
  }));
  // V22.9.165 Codex 처음 검토 K2-⑥: ‘랑’ 으로 합친 한 건이 V22.9.164 라면 저장했을 원문(나눈 조각 — nlu/transaction-parser.js kakaoJoinedPieceRecordV229165)을 아래 120초 중복
  // 판정에만 넘긴다(보이지 않는 칸 — 저장 칸·표식·답에는 실리지 않는다).
  limitedParsedList.forEach((parsed, index) => { if (parsed.legacyRawV229165) Object.defineProperty(rowsToInsert[index], "legacyRawV229165", { value: String(parsed.legacyRawV229165), enumerable: false }); });
  // V22.9.166(Codex 처음 검토 W1-①): 수입 명사로 끝나 수입으로 읽힌 줄(type_reason — 가계부 설정으로 지출로 되돌린 줄은 아니다)이라는 것도 같은 중복 판정에만 넘긴다
  // (보이지 않는 칸 — 저장 칸·표식·답·메시지 지문에는 실리지 않는다).
  limitedParsedList.forEach((parsed, index) => { if (parsed.type === "income" && parsed.type_reason === "income_noun_end") Object.defineProperty(rowsToInsert[index], "incomeNounEndV229166", { value: true, enumerable: false }); });
  // V22.9.45: waitUntil keeps the same save alive after the 4s response. Bound
  // preparation at 20s, leaving time for the write and lease cleanup; synchronous
  // callers retain the 3.5s gate. Group first-record forwards this via ...context.
  const preparationBudgetMs = canDeferSave ? 20000 : 3500;
  if (Date.now() - handlerStartedAt >= preparationBudgetMs) return kakaoText("저장 전 준비 조회가 지연되어 이 요청의 기록은 아직 저장하지 않았어요. 잠시 후 다시 보내 주세요.");

  // V22.9.123 재방문 장치 1차: 이번 달 날짜의 한 건을 저장하는 보통 기록에만 ‘이번 달 …’ 한 줄을 붙인다. 첫 기록 길(onSaved — 사용자·가계부를 막 만든 요청이라
  // 저장소 호출이 가장 많다)·여러 건·중복 답·다른 달 날짜에는 붙이지 않는다. 읽기 둘(예산·이번 달 기록)은 저장과 나란히 던져 순차 단계를 늘리지 않고,
  // 답을 만들 때 번호·이름과 같은 자리에서 시간 상자로 받는다 — 늦거나 실패하면 그 줄만 빠진다. 이미 2.8초를 썼거나, 남은 저장소 호출 예산이
  // 이 저장과 답 뒤 뒷정리에 쓸 몫(읽기 3 — 환불 연결을 켠 곳은 셋이다 — + 16 + 대기 중인 뒷정리)보다 적으면 읽지 않는다.
  const returnHints = !kakaoReturnHintsDisabledV229123(env);
  const feedbackMonth = returnHints && !onSaved && rowsToInsert.length === 1 ? String(rowsToInsert[0].transaction_date || "").slice(0, 7) : "";
  const afterReplyCost = (env?.__AB_KAKAO_REQUEST?.afterReply || []).reduce((sum, item) => sum + Number(item?.cost || 0), 0);
  // V22.9.163 ②·④(b): 단톡방 저장이면 이 읽기에 입력자 칸을 더하고(② 혼자 쓰는 방 한 줄), 월요일에 오늘 날짜로 남기는 기록이면 읽기 시작을
  //   min(이번 달 1일, 오늘−14일)로 앞당긴다(④(b) 지난주 한 장 — 환불 연결을 켠 곳은 앞당기지 않는다). 둘 다 같은 한 번의 읽기다(호출 수·순차 단계 그대로).
  //   이번 달 한 줄·분류 단추·② 는 그 읽기의 이번 달 기록만 센다(domain/budgets.js kakaoSaveFeedbackDataV229123 의 rows).
  const saveInRoomV229163 = !!(context.groupKey || household.bot_group_key);
  const weekNowV229163 = nowKstDate();
  const weekTodayV229163 = formatDate(weekNowV229163);
  const weekCardReadV229163 = !!feedbackMonth && weekNowV229163.getDay() === 1 && String(rowsToInsert[0]?.transaction_date || "") === weekTodayV229163 && !refundLinksEnabled(env);
  const feedbackPromise = feedbackMonth && feedbackMonth === currentMonthKst() && Date.now() - handlerStartedAt < 2800 && hasDatabaseRoom(env, 3 + 16 + afterReplyCost)
    ? kakaoSaveFeedbackDataV229123(env, household.id, feedbackMonth, { since: weekCardReadV229163 ? kakaoShiftYmdV229163(weekTodayV229163, -14) : "", withSourceKey: saveInRoomV229163 }) : null;
  feedbackPromise?.catch(() => {});

  let savedRows = [];
  let dailyRows = null;
  // T1 starts under the writer lease beside marker persistence. Keep raw rows:
  // deduplication uses user_id, whereas reply numbering uses source_user_key.
  const readCandidates = rowsToInsert.length === 1 ? async () => {
    dailyRows = await getDailyKakaoRawRows(env, household.id, rowsToInsert[0].transaction_date);
    if (dailyRows.length >= KAKAO_DAILY_ROW_LIMIT_V22980) return undefined;
    const cutoff = Date.now() - KAKAO_RETRY_DEDUP_SECONDS * 1000;
    return dailyRows.filter(row => String(row.user_id) === String(user.id) && Number(row.amount) === Number(rowsToInsert[0].amount) && Date.parse(row.created_at) >= cutoff);
  } : undefined;
  try { savedRows = await insertKakaoTransactions(env, rowsToInsert, { messageLeaseHeld:true, fingerprint: messageKey, pendingWrite, pendingWriteUnreadable, pendingWriteExists, pendingWriteEmptyValue, readCandidates, assertFresh:()=>{assertFresh?.();assertSettingsLeaseFresh(messageLease);}, onConfirmed:cleanup => deferKakaoAfterReply(env, cleanup, { cost: 1, held: true }) }); }
  catch (err) {
    // V22.9.119 O-1: 같은 날 같은 문장의 내 기록이 이미 있어 운영 DB 의 유니크 인덱스가 거절했다. 저장소 오류가 아니라 그날은 다시 보내도 같으므로
    // ‘잠시 후 다시’ 대신 무엇을 저장하지 않았고 어느 내용이 이미 있는지, 어떻게 보내면 저장되는지 답한다(운영 이벤트도 오류가 아닌 안내로 남긴다).
    if (err?.kakao_same_text_exists === true) {
      const skippedItems = err.kakao_same_text_skipped || [];
      rememberOpsEvent({ kind: "kakao_same_text_exists", severity: "info", path: "/skill", method: "POST", detail: `items:${err.kakao_same_text_items.length}/${limitedParsedList.length} skipped:${skippedItems.length}` });
      return kakaoText(kakaoSameTextExistsTextV229119(err.kakao_same_text_items, limitedParsedList.length, skippedItems, { long: err.kakao_same_text_long === true, edited: err.kakao_same_text_edited === true, today: env?.__AB_KAKAO_REQUEST?.todayV229120 || "" }));
    }
    // V22.9.26: 저장소가 분명한 실패(4xx·5xx)를 돌려줬으면 저장된 것이 없다. 그때는 "다시 보내지
    // 말라"가 아니라 다시 보내 달라고 해야 기록이 사라지지 않는다. 응답 없이 끊긴 경우(시간
    // 초과·네트워크)만 저장 여부가 불확실하므로 예전 안내를 유지한다.
    rememberOpsEvent({ kind: "kakao_save_failed", severity: "error", path: "/skill", method: "POST", detail: safeError(err) });
    // V22.9.88 Y-1(Codex 지적): 앞서 보낸 다른 기록의 결과를 아직 모르면 이번 문장은 보내지 않았다. 예전에는 ‘같은 내용을 다시 보내지 말고
    // 기다려 주세요’라고 해 이번 내용을 다시 보내면 안 되는 것처럼 읽혔다. 거래를 보내기 전에 실패해 표식까지 지웠으면 저장 실패 안내다.
    if (err?.kakao_previous_unresolved === true) {
      const text = "앞서 보낸 기록의 저장 결과를 아직 확인하지 못해 이번 내용은 저장하지 않았어요. 앞 기록을 확인한 뒤 이번 내용은 잠시 뒤(길어야 10분) 다시 보내 주세요.";
      markKakaoNluOutcomeV229148(env, "previous_unresolved", text);
      return kakaoRecordCheckReply(text, "");
    }
    if (err?.kakao_unsent === true) return kakaoText(kakaoSaveFailedText(origin));
    return isUncertainStorageWrite(err) ? kakaoRecordCheckReply("지금은 저장 확인이 지연되고 있어요. 중복될 수 있으니 같은 내용을 다시 보내지 말고 기다려 주세요.", utterance) : kakaoText(kakaoSaveFailedText(origin));
  }
  if (!savedRows.length) return kakaoText(kakaoSaveDelayText(origin));
  const newCount = savedRows.filter(row => !row.__duplicate_skipped).length;
  const duplicateCount = savedRows.length - newCount;
  // 1:1 의 첫 기록 답에는 채팅방 고정 안내를 한 번 붙인다. V22.9.187(첫 10분 설계서 3-7): 단톡방은 첫 기록 답을 줄이느라 이 줄을 그 방의 둘째 기록 답 끝으로 옮겼다(아래 roomPinTip).
  const pinTip = returnHints && onSaved && newCount && !saveInRoomV229163 ? `\n${KAKAO_PIN_TIP_V229123}` : "";
  // V22.9.187: 방 가계부를 이 요청이 준비했으면(created) 이 방의 첫 기록이고, 기록으로 막 참여했으면(joined) 그 분의 첫 기록이다. 끝에 [하나 더 기록](입력창에 봇 부르기를 넣는 단추)을 단다.
  const roomFirstV229187 = saveInRoomV229163 && ["created", "joined"].includes(context.roomFirstV229187) ? context.roomFirstV229187 : "";
  const recordMoreV229187 = () => [{ ...KAKAO_RECORD_MORE_BUTTON_V229187 }];
  // V22.9.76 카카오 감사 5: 수입과 지출을 함께 보내면 "합계"가 둘을 더한 값이었다. 구분별로 나눠 보인다(지출만이면 예전처럼 "합계").
  // V22.9.179(답 줄이기 설계서 6절 F3): 합계는 이번에 새로 저장한 기록만 더한다(예전에는 중복이라 저장하지 않은 기록까지 더했다).
  const totalOf = (type) => savedRows.filter((row) => !row.__duplicate_skipped && (row.type === "income" ? "income" : "expense") === type).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const expenseTotal = totalOf("expense");
  const incomeTotal = totalOf("income");
  const totalText = incomeTotal && expenseTotal ? `지출 합계 ${numberWithCommas(expenseTotal)}원 · 수입 합계 ${numberWithCommas(incomeTotal)}원`
    : incomeTotal ? `수입 합계 ${numberWithCommas(incomeTotal)}원` : `합계 ${numberWithCommas(expenseTotal)}원`;
  // V22.9.76 카카오 감사 11: 중복으로 건너뛴 기록의 안내를 그 기록의 원래 문장으로 만든다. 수입이면 ‘구매’가 아니라 ‘별도 기록’이다.
  const duplicateRows = savedRows.filter((row) => row.__duplicate_skipped);
  // V22.9.88 Y-4(Codex 지적): 저장 결과는 중복부터 돌아왔는데 안내는 그 자리 번호로 입력 문장을 골라 다른 거래의 문장을 보였다. 이제 결과는
  // 입력 순서이고, 중복 행은 그 행을 만든 입력 문장(__input_raw_text)을 함께 가져온다.
  const duplicateSource = String(duplicateRows[0]?.__input_raw_text || duplicateRows[0]?.raw_text || utterance || "").replace(/\s+/g, " ").trim();
  const duplicateExample = duplicateSource.slice(0, 60);
  // V22.9.179 Codex 처음 검토(제품 P2-9): 예시는 ‘별도 구매 추가 …’ 가 실제로 후보로 받는 글(한 건·강한 기록 입력 — 내용 두 글자 이상, separate-purchase.js prepare)일 때만
  // 든다 — 반복 막기 답(request-guards.js kakaoRepeatGuardCandidateV229164, V22.9.164 K12)과 같다. 예전에는 ‘빵 3100원’ 중복에 ‘별도 구매 추가 빵 3100원’ 을 권했고
  // 그대로 보내면 ‘한 건으로 보내 주세요’ 로 막혔다. 받지 않는 글이면 그 줄을 뺀다(앞 판부터 — 이 판이 글을 고치며 함께). 해석기 읽기만 한다(DB 를 부르지 않는다).
  const duplicateCandidate = !!duplicateCount && kakaoRepeatGuardCandidateV229164(duplicateSource);
  // V22.9.126 FC-19: 60자를 넘는 원래 문장은 잘린 예시를 그대로 보내면 원래 기록을 찾지 못한다. 예시 없이 붙이는 방법만 알린다.
  const duplicateLong = duplicateSource.length > 60;
  // V22.9.179 Codex 처음 검토(제품 P2-9): 수입·지출 말은 예시로 고른 그 기록(첫 중복 줄)의 종류로 정한다 — 예전에는 중복이 모두 수입일 때만 ‘별도 기록’ 이라,
  // 수입 줄이 먼저인 섞인 중복에 ‘서로 다른 구매라면 ‘별도 구매 추가 수입 용돈 45000’’ 을 권했다.
  const duplicateIncome = duplicateRows[0]?.type === "income";
  // V22.9.179(답 줄이기 설계서 2절 2): 단톡방 답의 보낼 말에는 봇 부르기를 답 안에 직접 적는다(단톡방 변환 V22.9.134 M-1 은 안전망으로 남는다).
  const inRoom = !!(context.groupKey || household.bot_group_key);
  const mention = inRoom ? `${KAKAO_GROUP_MENTION_V229134} ` : "";
  const duplicateNotice = !duplicateCandidate ? ""
    : duplicateIncome ? (duplicateLong ? `\n따로 들어온 돈이라면 원래 문장 앞에 ‘${mention}별도 기록 추가’를 붙여 보내 주세요.` : `\n따로 들어온 돈이라면 ‘${mention}별도 기록 추가 ${duplicateExample}’라고 보내 주세요.`)
    : duplicateLong ? `\n서로 다른 구매라면 원래 문장 앞에 ‘${mention}별도 구매 추가’를 붙여 보내 주세요.`
    : `\n서로 다른 구매라면 ‘${mention}별도 구매 추가 ${duplicateExample}’라고 보내 주세요.`;
  const unread = parsedList.unread || [];
  const unreadNotice = unread.length ? `\n금액을 읽지 못해 저장하지 않은 말: ${unread.slice(0, 3).map((text) => `‘${text.slice(0, 20)}’`).join(", ")}${unread.length > 3 ? ` 외 ${unread.length - 3}개` : ""}` : "";
  // V22.9.179(설계서 4-2): 여러 건 머리 줄은 ‘✅ 새로 저장 N건 · 합계 …’ 에 중복이 있을 때만 ‘ · 중복 저장 안 함 N건’ 을 붙인다(‘중복 저장 안 함 0건’ 은 쓰지 않는다).
  // 보낸 것이 모두 중복이면 ✅ 와 ‘새로 저장’ 을 쓰지 않는다 — 반복 방지(request-guards.js AB_KAKAO_PERSISTED_RESPONSE)가 저장한 답으로 읽지 않게 ‘N건 저장’ 꼴도 피한다.
  const resultLine = newCount ? `✅ 새로 저장 ${newCount}건 · ${totalText}${duplicateCount ? ` · 중복 저장 안 함 ${duplicateCount}건` : ""}`
    : `⚠️ ${duplicateCount}건 모두 방금 저장한 기록과 같아 보여서 저장하지 않았어요.`;

  // V22.9.179(설계서 3절): 가계부 이름 줄은 단톡방 답에는 싣지 않는다(방 = 가계부 하나). 1:1 은 내 가계부가 둘 이상일 때만 싣는다 — 호출부가 이미 읽은 목록으로
  // 넘긴 값(multipleHouseholdsV229179)이고, 넘기지 않은 길(1:1 첫 기록 등)은 예전처럼 싣는다. 이름표 규칙(같은 이름이면 역할·만든 날 — 감사 D-6)은 그대로다.
  const householdShown = !inRoom && context.multipleHouseholdsV229179 !== false;
  const householdLine = householdShown ? await resolveHouseholdLine() : "";
  const householdRow = householdShown ? `\n가계부: ${householdLine}` : "";
  let finalizeNotice = "";
  if (onSaved) {
    try { await onSaved(); }
    catch (err) {
      rememberOpsEvent({ kind: "kakao_first_record_finalize_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
      finalizeNotice = "\n기록 저장은 완료되었지만 선택 상태 준비가 지연됐어요. ‘가계부전환’에서 내 개인 가계부를 선택할 수 있어요.";
    }
  }
  // V22.9.159(제보 점검 2026-12-05 — K2b): 예산 설정이 열린 채 기록을 저장했으면(호출부가 stopFlowV229159 를 넘긴 때만) 그 흐름을 닫고 답 끝에 한 줄을 붙인다.
  // 예전에는 흐름이 30분 남아 다음 물음(‘얼마 남았어’)을 금액 답으로 삼켰다. 닫지 못하면 줄도 붙이지 않는다(기록 저장은 이미 끝났다).
  let flowStopNotice = "";
  // Codex 처음 검토 #9: 실제 새 저장이 있을 때만 닫는다(같은 기록을 다시 보내 새 저장이 0건이면 흐름을 그대로 둔다).
  if (typeof context.stopFlowV229159 === "function" && newCount > 0) {
    try {
      const line = await context.stopFlowV229159();
      if (line) flowStopNotice = `\n${line}`;
    } catch (err) {
      rememberOpsEvent({ kind: "kakao_flow_stop_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    }
  }

  if (limitedParsedList.length > 1) {
    // 대량 입력에서 번호 조회를 건별 순차 실행하면 카카오 제한 시간을 넘길 수 있어 저장 결과만 즉시 반환합니다.
    // V22.9.179(설계서 4-2): 줄마다 ‘• 메모 · 금액원’ 이고, 저장하지 않은 중복 줄 끝에는 ‘ — 중복 저장 안 함’ 을 붙인다(예전에는 어느 줄이 중복인지 알 수 없었다 — F3).
    // 모두 중복이면 머리 줄이 그렇게 말하므로 줄마다 붙이지 않는다. 번호는 싣지 않는다(달려면 그날 기록 읽기가 하나 는다).
    // V22.9.179(설계서 4-2·6절 F6): 번호를 찾을 목록은 새로 저장한 기록의 날짜로 알린다(예전에는 지난 날짜로 저장했어도 늘 ‘오늘기록’ 이었다). 날짜가 둘 이상이면 두 날짜까지.
    const listDays = [...new Set(savedRows.filter((row) => !row.__duplicate_skipped).map((row) => String(row.transaction_date || "")))];
    const listCommands = (listDays.length ? listDays : [""]).slice(0, 2).map((day) => `‘${mention}${kakaoEditDayPrefixV4(day) || "오늘 "}기록 보기’`);
    const bulkGuide = !newCount ? ""
      : String(household.role || "").toLowerCase() === "member" && memberPolicy === MEMBER_POLICY_RECORD_ONLY ? `\n${KAKAO_RECORD_ONLY_LINE_V229179}`
      : `\n번호는 ${listCommands.join("·")}에서 확인해 주세요.`;
    // V22.9.179 Codex 처음 검토(제품 P2-2): 앞 판은 중복·읽지 못한 말 안내가 기록 줄보다 앞이라 긴 답이 잘려도(950자 — response-builders.js kakaoSafeText) 남았다.
    // 이제 안내가 줄 뒤에 있으므로, 안내를 먼저 두고 남는 길이(단톡방 봇 부르기 몫을 둔 900자)에 들도록 보일 줄 수를 줄인다 — 빠진 줄은 생략 줄이 센다.
    const head = `${firstNotice}${resultLine}${householdRow}`, tail = `${duplicateNotice}${unreadNotice}${bulkGuide}${finalizeNotice}${pinTip}${flowStopNotice}`;
    const rowLines = savedRows.map((row) => `${kakaoSavedBulkRowLineV229148(row)}${newCount && row.__duplicate_skipped ? " — 중복 저장 안 함" : ""}`);
    const fullShown = Math.min(6, rowLines.length);
    const omittedLength = (shown) => (savedRows.length > shown ? 1 + kakaoBulkOmittedLineV229159(savedRows.slice(shown), mention, { trimmed: shown < fullShown }).length : 0);
    let shown = fullShown;
    while (shown > 1 && head.length + 1 + rowLines.slice(0, shown).join("\n").length + omittedLength(shown) + tail.length > KAKAO_BULK_REPLY_MAX_CHARS_V229179) shown -= 1;
    // V22.9.159(제보 점검 2026-12-05 — K2c): 보이지 않은 건수를 알린다(예전에는 8건을 저장하고 6줄만 보여 2건이 빠진 듯 보였다).
    const lines = rowLines.slice(0, shown);
    if (savedRows.length > shown) lines.push(kakaoBulkOmittedLineV229159(savedRows.slice(shown), mention, { trimmed: shown < fullShown }));
    // V22.9.187(설계서 3-7): 여러 건을 한 번에 보낸 첫 답은 몸통이 그대로고 끝에 [하나 더 기록] 만 단다(모두 중복이면 달지 않는다).
    return kakaoSavedReplyV229148(env, `${head}\n${lines.join("\n")}${tail}`, roomFirstV229187 && newCount ? recordMoreV229187() : null);
  }

  const parsed = limitedParsedList[0];
  const saved = savedRows[0] || parsed;
  const icon = parsed.type === "income" ? "💰" : "💸";
  const typeText = parsed.type === "income" ? "수입" : "지출";
  const enrichBudgetMs = Math.max(150, Math.min(700, 3900 - (Date.now() - handlerStartedAt)));
  // V22.9.135 N-2: 답의 번호는 가계부 전체 순서다(kakaoDailySeqFromRows — ‘오늘기록’ 과 같은 규칙). 예전처럼 저장 전에 읽은 그날 목록(중복 확인용)으로
  // 정하고, 그 목록이 없을 때만 저장한 뒤 읽는다 — 저장소 호출 수와 순차 단계는 V22.9.134 와 같다. 저장 전 읽기와 저장 사이(수십 ms)에 다른 사람이
  // 저장하면 번호가 하나 어긋날 수 있다. 그 순간을 막으려 모든 공동 기록에 읽기를 하나 더하지 않았다: 다른 사람이 앞 번호의 기록을 지우면 번호가 당겨지는
  // 더 흔한 어긋남은 다시 읽어도 막지 못하고, 번호로 지우거나 고친 답에는 그 기록과 지출자 이름이 보이며 지운 기록은 ‘복구’ 로 되살린다.
  // ownSeq 는 내 기록만 센 번호로, 아래 ‘오늘의 첫 기록’ 판단에만 쓴다.
  const [seqPair, aliases, payerMembers, feedbackData] = await Promise.all([
    dailyRows ? kakaoDailySeqPairFromRowsV229135(dailyRows, saved, user.id, kakaoUserKey)
      : optionalWithin(kakaoDailySeqPairV229135(env, household.id, user.id, kakaoUserKey, saved), enrichBudgetMs, { seq: 0, ownSeq: 0 }),
    optionalWithin(aliasesPromise, enrichBudgetMs, {}),
    payerMembersPromise ? optionalWithin(payerMembersPromise, enrichBudgetMs, null) : null,
    // V22.9.123: 한 줄 피드백은 350 ms 안에 온 것만 붙인다(저장소가 느린 날 답을 더 늦추지 않는다).
    feedbackPromise && newCount === 1 ? optionalWithin(feedbackPromise, Math.min(enrichBudgetMs, 350), null) : null,
  ]);
  const seq = Number(seqPair?.seq || 0), ownSeq = Number(seqPair?.ownSeq || 0);
  // V22.9.191: 이 답에 적는 번호를 기억해 둔다(다음에 번호로 지우거나 고칠 때 다른 기록이면 묻는다).
  if (saved?.id) rememberKakaoShownNumberV229191({ request: env?.__AB_KAKAO_REQUEST || null, room: context.groupKey || household.bot_group_key || "", userKey: String(kakaoUserKey || ""), householdId: String(household.id || "") }, saved.transaction_date, seq, saved);
  // 독립 검토 뒤: 읽은 자료가 이상해(원소가 null 등) 줄을 만들다 던지면 저장된 기록에 일반 오류 답이 나가므로, 줄 만들기도 방어 안에 둔다(그 줄만 빠진다).
  // 읽기를 던진 뒤 달이 넘어갔으면(말일 23:59 의 기록) ‘이번 달’ 이라고 부를 수 없으므로 붙이지 않는다.
  let feedbackLine = "";
  if (feedbackData && feedbackMonth === currentMonthKst()) {
    try { feedbackLine = String(kakaoSaveFeedbackFromDataV229123(feedbackData, saved) || ""); }
    catch (err) { rememberOpsEvent({ kind: "kakao_save_feedback_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) }); }
  }
  // V22.9.187(첫 10분 설계서 3-7): 도움말이나 딴 말을 먼저 보낸 방의 첫 기록도 같은 꼴로 답한다. 그 방의 몇 번째 기록인지는 위에서 읽은 이번 달 기록으로만 안다(first-minutes-v229187.js
  // kakaoRoomRecordCountV229187 — 모르면 0 이고 예전 답이다). 첫 기록 답은 방금 적은 것을 되풀이하는 ‘이번 달 …’ 한 줄·요약 단추·혼자 쓰는 방 한 줄·월요일 한 장을 붙이지 않는다.
  let roomCountV229187 = 0;
  if (saveInRoomV229163 && !onSaved && newCount === 1 && feedbackData && feedbackMonth === currentMonthKst()) {
    try { roomCountV229187 = kakaoRoomRecordCountV229187({ done: context.observed?.done, householdId: household.id, rows: kakaoSaveFeedbackRowsV229162(feedbackData, saved) }); }
    catch (err) { rememberOpsEvent({ kind: "kakao_room_record_count_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) }); }
  }
  const firstReplyV229187 = roomFirstV229187 || (roomCountV229187 === 1 ? "created" : "");
  if (firstReplyV229187) feedbackLine = "";
  const payerName = (payerMembers && memberNameMap(payerMembers)[user.id]) || usableMemberAliasV229152(aliases?.[user.id]) || user.nickname || nickname || "나";
  // T2: 오늘이 아닌 날짜로 저장한 기록은 안내에도 그 날짜를 붙인다. 날짜 없는 "수정 01번"은 오늘의 01번이다.
  const dayPrefix = kakaoEditDayPrefixV4(saved.transaction_date);
  // V22.9.179(답 줄이기 설계서 3절): 지출자(수입자) 이름은 단톡방이고 함께 쓰는 사람이 둘 이상일 때만 기록 줄 끝에 ‘ (이름)’ 으로 붙인다(예전 ‘지출자: 이름’ 줄).
  // 명단이 넘어오지 않은 길은 예전처럼 붙인다. 막 만든 방(soleMember)과 1:1 에는 붙이지 않는다. 날짜는 줄 머리에(오늘이면 없음) — 예전 끝의 ‘(2026-12-16)’ 을 뺐다.
  // V22.9.179 Codex 처음 검토(제품 P2-3): 사람 수는 방 인원 한 줄(V22.9.163 kakaoRoomTogetherCountV229163)처럼 가계부를 볼 수 있는 역할만 사람마다 한 번 센다 —
  // 명단에는 승인 대기·이용 제한도 있어, 혼자 쓰는 방에 대기자가 있으면 이름이 붙었다.
  const ownerShown = inRoom && context.soleMember !== true && (!Array.isArray(context.members) || kakaoRoomTogetherCountV229163(context.members) >= 2);
  const numberedLine = `${dayPrefix}${seq ? kakaoRowLabel(saved, seq) : kakaoSavedRowLineV229148(saved)}${ownerShown ? ` (${payerName})` : ""}`;
  // V22.9.43: 구성원 권한이 ‘기록만’인 구성원에게는 할 수 없는 수정·삭제 명령을 안내하지 않는다.
  const recordOnlyMember = String(household.role || "").toLowerCase() === "member" && memberPolicy === MEMBER_POLICY_RECORD_ONLY;
  // V22.9.123: 오늘 날짜로 남긴 오늘의 첫 카카오 기록 답에만 요약 단추를 붙인다(월요일 ‘지난주 요약’, 1~5일 ‘지난달 요약’). 그날 둘째 기록부터는 붙이지 않는다.
  // ‘오늘의 첫 기록’ 은 그날 내 기록만 센 번호(ownSeq)가 1 인 것으로 본다 — 저장소 호출이 늘지 않는다(번호와 같은 읽기). 다른 사람의 기록은 세지 않지만,
  // 내가 오늘 웹에서 먼저 넣은 기록은 내 줄로 센다(그때는 카카오 첫 기록이 2 라 붙지 않는다). V22.9.135: 답의 번호(seq)는 이제 가계부 전체 순서라
  // 그 값으로 보지 않는다(같은 방에서 다른 사람이 먼저 기록한 날에도 사람마다 그날 첫 기록에 붙는다 — V22.9.134 까지와 같다).
  // 번호를 읽지 못했으면(0) 붙이지 않는다. 첫 기록 답(onSaved — 가계부 준비·참여 안내가 든 긴 답)에도 붙이지 않는다.
  // V22.9.163: 아래 ②·④(b) 와 같은 ‘지금’ 을 쓴다(한 번 읽음 — 예전과 같은 값).
  const replyNowV229163 = nowKstDate();
  const replyTodayV229163 = formatDate(replyNowV229163);
  const firstOfToday = returnHints && !onSaved && newCount === 1 && ownSeq === 1 && String(saved.transaction_date || "") === replyTodayV229163;
  const summaryReplies = firstOfToday && !firstReplyV229187 ? kakaoReturnSummaryRepliesV229123(replyNowV229163) : null;
  // V22.9.179(답 줄이기 설계서 2절 2·4-1): 수정·삭제 안내는 ‘👉 수정 01번 · 삭제 01번’ 한 줄이다(단톡방은 명령마다 봇 부르기를 직접 적는다). ‘👉 ’ 머리가 있으면 직접
  // 적기가 빠져도 단톡방 변환이 명령마다 봇 부르기를 붙인다(response-builders.js KAKAO_GROUP_HINT_LEAD_LINE_V229134) — 머리 없는 두 명령 줄은 첫 명령에만 붙는다.
  // 금액을 바로 고치는 꼴(‘수정 01번 금액 13000’)은 수정 메뉴·도움말이 알린다. 번호를 못 읽은 답은 예전 글에서 ‘수정할’ 만 뺐다(지난 날짜면 그 날짜 목록).
  // V22.9.179 Codex 처음 검토(제품 P2-5): 번호 명령은 두 자리(99번)까지만 받는다 — 그날 100번째 뒤의 기록은 번호 대신 웹 가계부 ‘거래 내역’ 을 안내한다
  // (수정 창의 ‘방금’ 답 kakaoLatestStaleTextV229167 과 같은 글).
  const editGuide = recordOnlyMember ? `\n${KAKAO_RECORD_ONLY_LINE_V229179}`
    : seq > 99 ? `\n${KAKAO_WEB_ONLY_NUMBER_LINE_V229179}`
    : seq ? `\n👉 ${mention}${dayPrefix}수정 ${twoDigitSeq(seq)}번 · ${mention}${dayPrefix}삭제 ${twoDigitSeq(seq)}번` : `\n번호는 ‘${mention}${dayPrefix || "오늘 "}기록 보기’에서 확인해 주세요.`;
  // V22.9.179(사용자 2026-12-20 ‘톡방 답이 지저분하고 길다’ → 설계서 4-1, 추천안 그대로 12-20 승인): 한 건 저장 답은 ‘01번 커피 · 4,500원 · 카페/간식 (지수) · 💸 지출
  // 저장했어요’ + 이번 달 한 줄 + (그날 그 사람의 첫 기록·지난 날짜·첫 답·번호 못 읽음이면) 안내 한 줄이다. 가계부·지출자 줄과 빈 줄을 뺐다. 안내는 단톡방도 1:1 과
  // 같은 조건이다(11-22 의 ‘단톡방은 매번’ 을 되돌림 — 번호는 ‘오늘기록’ 이 늘 안내와 함께 보인다). 아래는 그 앞 판의 설명이다.
  // V22.9.141(운영자 2026-11-22 ‘추천대로’): 새 기록 한 건만 저장한 답은 첫 줄 하나로 줄인다 — ‘번호 - 이름 / 금액 / 결제수단 / 분류 · 💸 지출 저장했어요. (날짜)’.
  // 줄은 ‘오늘기록’ 목록과 같은 꼴(kakaoRowLabel — 분류까지)이다. 수정·삭제 안내는 단톡방에서는 매번 붙인다(여러 사람이 답의 번호를 보고 고친다).
  // 1:1 에서는 그날 내 첫 기록(ownSeq 1)·첫 답(onSaved)·‘기록만’ 구성원·오늘이 아닌 날짜의 기록에만 붙인다(같은 날 둘째 기록부터는 번호만으로 고칠 수 있다).
  // 번호를 읽지 못한 답(seq 0 — 그날 기록이 500건을 넘었거나 읽기가 늦음)은 첫 줄에 번호가 없으므로 ‘기록 보기’ 에서 번호를 찾으라는 안내를 늘 붙인다.
  // 중복·읽지 못한 줄이 섞인 답과 여러 건 답은 예전 꼴 그대로다.
  if (newCount === 1) {
    const summary = [`${firstNotice}${numberedLine} · ${icon} ${typeText} 저장했어요${householdRow}`];
    if (feedbackLine) summary.push(feedbackLine);
    // V22.9.188: ‘저녁 80000원 4명 정산’ 처럼 사람 수와 나누라는 말을 함께 적은 지출이면 한 사람 몫 한 줄(저장하는 값은 적은 금액 그대로 — kakao/split-share-v229188.js).
    const shareLine = saved.type === "expense" && !unread.length ? kakaoSplitShareLineV229188(utterance, saved.amount) : "";
    if (shareLine) summary.push(`🧮 ${shareLine}`);
    // V22.9.179 Codex 재검토(제품 P3-1): 99번을 넘는 번호는 둘째 기록이어도 웹 안내를 붙인다(번호 명령으로는 고칠 수 없다).
    const guide = onSaved || firstReplyV229187 || !seq || seq > 99 || ownSeq === 1 || dayPrefix ? editGuide : "";
    // V22.9.187(설계서 3-7): 이 방의 첫 기록 답에는 다른 사람이 어떻게 함께 적는지 한 줄을 붙인다(막 참여한 분의 답에는 앞 말풍선이 함께 쓰는 사람 수를 말하고, ‘기록만’ 인 분께는 권한 줄이 있다).
    const togetherLine = firstReplyV229187 === "created" && !recordOnlyMember ? `\n${KAKAO_ROOM_TOGETHER_LINE_V229163}` : "";
    // V22.9.162 ③: 기타지출로 저장한 한 건이면 분류 단추를 그날 첫 기록의 요약 단추보다 앞에 둔다(위 kakaoSaveCategoryRepliesV229162).
    let categoryReplies = [];
    // V22.9.179 Codex 처음 검토(제품 P2-1): 금액을 읽지 못한 말이 섞인 한 건은 앞 판의 긴 꼴처럼 분류 단추·요약 단추·혼자 쓰는 방 한 줄·월요일 한 장을 붙이지 않는다
    // (그 답은 빠진 말을 다시 보내게 하는 답이다 — 짧은 꼴로 바꾸며 그 조건이 빠졌었다).
    const plainReply = unread.length > 0;
    if (!plainReply) try {
      const top = feedbackData && feedbackMonth === currentMonthKst() ? kakaoSaveCategoryTopV229162(feedbackData, saved) : [];
      // V22.9.187(설계서 3-7): 단톡방은 첫 기록 답에도 분류 단추를 단다(둘째 기록부터 이미 있던 단추가 첫 답에만 빠져 있었다). 1:1 의 첫 답은 예전처럼 달지 않는다.
      categoryReplies = kakaoSaveCategoryRepliesV229162({ saved, seq, inRoom, recordOnlyMember, onSaved: inRoom ? null : onSaved, top, customCategoryRows, paymentAssetRows });
    } catch (err) { rememberOpsEvent({ kind: "kakao_category_buttons_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) }); }
    const replies = firstReplyV229187 ? [...categoryReplies, ...recordMoreV229187()]
      : plainReply ? null : categoryReplies.length ? [...categoryReplies, ...(summaryReplies || [])] : summaryReplies;
    // V22.9.163 ②·④(b): 둘 다 그 가계부 그날 첫 기록(번호 01번)·오늘 날짜·보통 한 건 저장(첫 기록 답 아님)·재방문 장치 켜짐·이번 달 기록 읽기가 시간 안에 옴
    //   (1,000행 아래)일 때만. 만들다 던지면 그 줄·한 장만 빠진다(저장 답은 그대로).
    let soloLine = "", weekCardText = "";
    if (!plainReply && !firstReplyV229187) try {
      const monthData = feedbackData && feedbackMonth === currentMonthKst() ? feedbackData : null;
      const dueToday = returnHints && !onSaved && seq === 1 && !!monthData && String(saved.transaction_date || "") === replyTodayV229163;
      if (dueToday && inRoom && kakaoSoloRoomLineDueV229163(kakaoSaveFeedbackRowsV229162(monthData, saved), { userId: user.id, kakaoUserKey, today: replyTodayV229163 })) soloLine = `\n${KAKAO_SOLO_ROOM_LINE_V229163}`;
      if (dueToday && weekCardReadV229163 && replyTodayV229163 === weekTodayV229163 && (summaryReplies || []).some((reply) => reply[1] === KAKAO_WEEK_SUMMARY_COMMAND_V229163)) weekCardText = kakaoMondayWeekCardTextV229163(monthData, replyTodayV229163);
    } catch (err) { rememberOpsEvent({ kind: "kakao_return_card_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) }); }
    // V22.9.187: 단톡방의 채팅방 고정 안내는 그 방의 둘째 기록 답 끝에 한 번이다. 안내는 한 답에 하나씩 — 혼자 쓰는 방 한 줄(👥)이 붙는 답, 빠진 말을 다시 보내게 하는 답, 막 참여한 분의 첫 답에는
    // 붙이지 않는다. 재방문 장치를 끄면(KAKAO_RETURN_HINTS_DISABLED) 이 줄도 없다.
    const roomPinTip = returnHints && roomCountV229187 === 2 && !firstReplyV229187 && !plainReply && !soloLine ? `\n${KAKAO_PIN_TIP_V229123}` : "";
    const savedText = summary.join("\n") + unreadNotice + guide + togetherLine + finalizeNotice + pinTip + roomPinTip + flowStopNotice + soloLine;
    return kakaoSavedReplyV229148(env, savedText, replies, weekCardText ? { text: weekCardText, inRoom } : null);
  }
  // V22.9.179(설계서 4-2·6절 F4): 한 건이 모두 중복이면 ‘⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.’ + 그 기록 줄 + 다른 구매라면 보낼 말이다. 예전 10줄
  // (‘💸 지출 중복 저장 안 함 😊’·‘새로 저장 0건 …’·날짜·가계부·지출자·이번 달·안내)을 줄였다. 저장하지 않았으므로 수정·삭제 안내와 요약 단추는 붙이지 않는다.
  return kakaoSavedReplyV229148(env, `${firstNotice}⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n${numberedLine}${householdRow}${duplicateNotice}${unreadNotice}${finalizeNotice}${flowStopNotice}`);
  } finally { if (messageLease?.acquired && !context.messageLeasePromise) await deferKakaoAfterReply(env, () => releaseOperationLease(env, messageLease), { cost: 1, critical: true }); }
}

async function fetchKakaoInputSettings(env, householdId, userId = "") {
  // V22.9.43: 구성원 권한(기록만/기록·수정)도 같은 한 번의 조회로 읽는다. 저장 안내의 수정·삭제 문구에만 쓰고 저장 자체는 막지 않는다.
  const keys = kakaoInputSettingKeys(householdId, userId);
  const settingsPromise = readKakaoSettingsSnapshot(env, keys);
  // V22.9.36: 분류 표(accountbook_categories)는 운영 DB 에 없는 선택 표다(/ready 의 unavailable_optional_tables).
  // 웹 경로(fetchCustomCategories)는 표 조회 실패를 설정에 저장된 분류로 대체하지만, V22.9.30 부터 이 함수는
  // 두 조회를 함께 기다리며 실패를 그대로 던졌다. 그래서 운영에서는 카카오 새 기록 저장이 전부 실패했다.
  // 표 조회 실패는 빈 목록으로 보고 설정 저장 분류(keys[1])·기본 분류·키워드만 쓴다. 실패 이유는 인스턴스마다 한 번만 남긴다.
  const [values, categories] = await Promise.all([settingsPromise, fetchKakaoCategoryRows(env, householdId)]);
  return parseKakaoInputSettings(values, householdId, userId, categories);
}

function kakaoInputSettingKeys(householdId, userId = "") {
  return [categoryKeywordsSettingsKey(householdId),categorySettingsKey(householdId),paymentAssetsKey(householdId),memberAliasSettingsKey(householdId),memberPolicySettingsKey(householdId),...(userId ? [kakaoPendingWriteKey(householdId, userId)] : [])];
}

async function readKakaoSettingsSnapshot(env, keys) {
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" });
  if (!Array.isArray(rows) || rows.some(row => !row || !keys.includes(row.key)) || new Set(rows.map(row => row.key)).size !== rows.length) throw new Error("kakao_input_settings_invalid");
  const values = new Map(rows.map(row => [row.key, row.value]));
  for (const key of keys) env.__AB_KAKAO_REQUEST?.settings.set(key, values.get(key) ?? null);
  return values;
}

async function fetchKakaoCategoryRows(env, householdId) {
  try {
    const rows = await readOptionalCategoryTable(env, `/rest/v1/accountbook_categories?household_id=eq.${encodeURIComponent(householdId)}&select=id,household_id,name,type,sort_order,created_at&order=sort_order.asc,created_at.asc&limit=300`);
    if (rows !== null) return rows;
    if (!globalThis.__AB_KAKAO_CATEGORY_TABLE_WARNED) { globalThis.__AB_KAKAO_CATEGORY_TABLE_WARNED = true; rememberOpsEvent({ kind: "kakao_category_table_unavailable", severity: "warn", path: "/skill", method: "GET", detail: "Supabase 404: PGRST205 optional category table absent" }); }
    return [];
  } catch (err) {
    if (!globalThis.__AB_KAKAO_CATEGORY_TABLE_WARNED) { globalThis.__AB_KAKAO_CATEGORY_TABLE_WARNED = true; rememberOpsEvent({ kind: "kakao_category_table_unavailable", severity: "warn", path: "/skill", method: "GET", detail: safeError(err) }); }
    return [];
  }
}

function parseKakaoInputSettings(values, householdId, userId = "", categories = []) {
  const keys = kakaoInputSettingKeys(householdId, userId);
  const map=parseStrictSettingsObject(values.get(keys[0]),"category_keywords");
  const listedCategoryRows=[...attachCategoryKeywords(categories,map),...defaultCategoryKeywordRows(map,householdId),...attachCategoryKeywords(normalizeStoredCategoryList(values.get(keys[1]),householdId),map)];
  // V22.9.76 감사 D-9: 기본 목록에 없는 이름의 키워드 카드(통신·교육/육아·용돈·부수입 등)도 분류에 쓴다. 같은 조회 결과라 DB 왕복은 늘지 않는다.
  const customCategoryRows=[...listedCategoryRows,...keywordCardClassificationRows(map,listedCategoryRows,householdId)];
  let memberPolicy="";
  try { memberPolicy=parseMemberPolicyValue(values.get(keys[4])); } catch (_) {}
  // V22.9.126 FC-19: 읽지 못하는 표식(JSON 이 아니거나 fp·UUID 번호·at 이 없는 꼴 — 이 코드가 쓰는 표식은 늘 읽힌다)은 늦은 전송을 막는 데 쓰지 못하고,
  // 예전에는 여기서 던져 그 사람의 저장을 기한 없이 막았다. 기한 지난 표식처럼 운영 이벤트를 남기고, 새 표식이 그 값과 같을 때만 덮어 쓴다(writeKakaoPendingWrite).
  let pendingWrite = null, pendingWriteUnreadable = false;
  if (keys[5]) { try { pendingWrite = parseKakaoPendingWrite(values.get(keys[5])); } catch (_) { pendingWriteUnreadable = true; } }
  return {customCategoryRows,paymentAssetRows:normalizePaymentAssetList(values.get(keys[2]),householdId),aliases:normalizeMemberAliasMap(values.get(keys[3])),memberPolicy,pendingWrite,pendingWriteUnreadable,pendingWriteExists:!!keys[5] && values.has(keys[5]),pendingWriteEmptyValue:keys[5] ? values.get(keys[5]) : undefined};
}

const KAKAO_RETRY_DEDUP_SECONDS = 120;

function kakaoWriteLeaseKey(householdId, userId) {
  return `kakao-message:writer:${householdId}:${userId}`;
}

function kakaoUnknownWriteError() {
  const error = new Error("kakao_pending_write_unresolved");
  error.uncertain_write = true;
  return error;
}

// V22.9.88 Y-1(Codex 지적): 앞서 보낸 다른 문장의 결과를 아직 모를 때. 이번 문장은 보내지 않았다(답장이 그렇게 안내한다). 다른 경로는 예전처럼
// 결과 불확실로 다룬다.
function kakaoPreviousWriteUnresolvedError() {
  return Object.assign(kakaoUnknownWriteError(), { kakao_previous_unresolved: true });
}

// 확인하지 못한 표식의 기한. 거래 전송은 표식을 쓴 뒤 길어야 1분 안에 끝난다(응답 뒤 이어 저장해도 Workers 의 30초 제한). 10분이 지나도
// 표식의 행이 다 없으면 늦게 들어올 전송은 없다고 본다. 시각은 표식을 만든 Date.now()(at)와 같은 시계다.
const KAKAO_PENDING_WRITE_STALE_MS = 10 * 60 * 1000;
function kakaoPendingWriteStale(pending, now = Date.now()) {
  return !!pending && Number.isSafeInteger(pending.at) && now - pending.at >= KAKAO_PENDING_WRITE_STALE_MS;
}

// V22.9.181 첫 기록 고침: 표식의 번호가 모두 저장돼 있으면 앞 전송은 들어간 것이다. 번호는 이 서버가 그 전송에만 쓰려고 만든 것이고 한 번의 INSERT 로 함께 들어가므로, 그 뒤에 사람이
// 금액·분류를 고쳐 내용이 표식과 달라졌어도 늦게 들어올 전송은 없다. 예전에는 내용까지 같아야 끝난 것으로 봐서, 표식이 남은 채 그 기록을 고치면 다음 기록이 10분 동안 거절됐고,
// 같은 글을 다시 보낼 때마다 표식 시각이 새로 바뀌어 기한이 끝없이 밀렸다. 번호가 하나라도 없으면(안 들어갔거나 그 뒤에 지웠음 — 둘을 가를 수 없다) 예전처럼 기한까지 막는다.
function kakaoPendingWriteLandedV229181(pending, rows = []) {
  const found = new Set((Array.isArray(rows) ? rows : []).map((row) => String(row?.id || "").toLowerCase()));
  return Array.isArray(pending?.ids) && pending.ids.length > 0 && pending.ids.every((id) => found.has(String(id).toLowerCase()));
}
function kakaoPendingWriteSameV229181(pending, rows = []) {
  return Array.isArray(pending?.rows) && rows.length === pending.rows.length && pending.rows.every((expected) => rows.some((actual) => actual.id === expected.id && sameTransactionCore(actual, expected)));
}

// V22.9.165 Codex 처음 검토 K2-⑥: 저장 칸만 남긴 행(clean)에 앞 판 원문(보이지 않는 칸 legacyRawV229165)을 따로 적어 둔다.
function kakaoKeepLegacyRawV229165(legacyRawOf, source = {}, clean = {}) {
  if (source.legacyRawV229165) legacyRawOf.set(clean, String(source.legacyRawV229165).slice(0, 300));
  return clean;
}

// V22.9.166(Codex 처음 검토 W1-①): 저장 칸만 남긴 행(clean)이 수입 명사로 끝나 수입으로 읽힌 줄인지(보이지 않는 칸 incomeNounEndV229166)도 따로 적어 둔다.
function kakaoKeepIncomeNounEndV229166(rows, source = {}, clean = {}) {
  if (source.incomeNounEndV229166 === true && clean.type === "income") rows.add(clean);
  return clean;
}

// V22.9.165 Codex 재검토 R2-K7: 저장 직전 120초 중복 판정이 ‘같은 말’ 로 보는 행인가 — 같은 날·구분·금액에 같은 원문, 앞 판 원문(legacyRaw — 합친 한 건의 나눈 조각
// 원문, 아래 K2-⑥), 또는 분류·메모·결제수단이 모두 같음. 별도 구매 추가(separate-purchase.js)의 원래 기록 찾기도 이 판정을 쓴다 — 중복 답이 권하는 ‘별도 구매 추가 …’ 가
// 그 답이 중복으로 본 원래 기록을 찾게(예전에는 분류·메모가 다른 앞 판 꼴 기록 ‘쫀디기 1500’ 을 찾지 못해 ‘원래 기록을 확인하지 못했어요’ 로 끝났다). DB 를 부르지 않는다.
// V22.9.166(Codex 처음 검토 W1-①): incomeNounEnd = 새 행이 수입 명사로 끝나 수입으로 읽힌 줄이다(앞 판은 같은 글을 지출로 저장했다 — nlu/transaction-parser.js parseTransaction 의
// type_reason). 그런 행은 같은 날·같은 금액·같은 원문의 지출 행도 같은 말로 본다 — 배포 직전에 앞 판이 지출로 저장한 ‘알바 80000’ 을 새 판에 다시 보내면 구분이 달라 한 번 더
// 저장됐다. 원문이 같을 때만이다(분류·메모가 같다는 것만으로는 아니다). 다른 수입 글(‘월급 80000’)과 별도 구매 추가의 원래 기록 찾기(인자 셋)는 예전 판정 그대로다.
// Codex 재검토(12-09) ①: 구분이 다른 행은 원문이 글자 그대로 같을 때만 같은 말이다(앞뒤 빈칸만 뗀다). 다듬어 견주면 괄호가 지워져 ‘편의점(알바) 80000’(괄호 때문에 지출)과
// 뒤에 보낸 ‘편의점 알바 80000, 물 1000’ 의 첫 건(수입)이 같은 말이 됐고, 그 건이 ‘중복’ 으로 빠졌다 — 이 판이 다르게 읽는 두 글이다. 같은 글을 다시 보낸 것은 글자가 같다.
function kakaoSameRecordRowV229165(existing = {}, row = {}, legacyRaw = "", incomeNounEnd = false) {
  const norm = (value) => normalizeText(value || "");
  const legacy = norm(legacyRaw);
  const sameRaw = norm(row.raw_text) && norm(existing.raw_text) === norm(row.raw_text);
  if (incomeNounEnd === true && row.type === "income" && existing.type === "expense") {
    const typed = String(row.raw_text || "").trim();
    return existing.transaction_date === row.transaction_date && Number(existing.amount) === Number(row.amount) && typed !== "" && String(existing.raw_text || "").trim() === typed;
  }
  return existing.transaction_date === row.transaction_date && existing.type === row.type && Number(existing.amount) === Number(row.amount)
    && (sameRaw || (legacy && norm(existing.raw_text) === legacy)
      || (norm(existing.category) === norm(row.category) && norm(existing.memo) === norm(row.memo) && norm(existing.payment_method) === norm(row.payment_method)));
}

async function dedupeKakaoRowsBeforeInsert(env, cleanRows = [], options = {}) {
  const existing = [];
  const fresh = [];
  const resolved = [];
  if (!cleanRows.length) return {existing, fresh, resolved};
  const first = cleanRows[0];
  if (cleanRows.some(row => row.household_id !== first.household_id || row.user_id !== first.user_id)) throw new Error("kakao_batch_scope_invalid");
  const params = new URLSearchParams({household_id: `eq.${first.household_id}`, user_id: `eq.${first.user_id}`, amount: `in.(${[...new Set(cleanRows.map(row => row.amount))].join(",")})`, created_at: `gte.${new Date(Date.now() - KAKAO_RETRY_DEDUP_SECONDS*1000).toISOString()}`, select: "*", limit: "1000"});
  const provided = options.readCandidates ? await options.readCandidates() : undefined;
  const candidates = provided === undefined ? await supabase(env, `/rest/v1/transactions?${params}`, {method:"GET"}) : provided;
  if (!Array.isArray(candidates) || candidates.length >= 1000) throw new Error("kakao_duplicate_scan_incomplete");
  for (const row of cleanRows) {
    // V22.9.165 Codex 처음 검토 K2-⑥: 합친 한 건은 V22.9.164 가 저장했을 원문(나눈 조각)과 같은 원문의 행도 같은 말로 본다 — 배포 직전에 앞 판으로 저장된 ‘gs25 삼김이랑
    // 쫀디기 1500’(원문 ‘쫀디기 1500’)을 새 판에 다시 보내면 1,500원이 한 번 더 저장됐다. 앞 판도 그 둘을 같은 원문으로 보았다(같은 판정, 새 읽기 없음).
    const duplicate = candidates.find(r => kakaoSameRecordRowV229165(r, row, options.legacyRawOfV229165?.get(row) || "", options.incomeNounEndRowsV229166?.has(row) === true));
    if (duplicate) {const found={...duplicate,__duplicate_skipped:true};existing.push(found);resolved.push(found);} else {fresh.push(row);resolved.push(row);}
  }
  return { existing, fresh, resolved };
}

async function insertKakaoTransactions(env, rows, options = {}) {
  if (!Array.isArray(rows) || !rows.length) return [];
  if (!options.messageLeaseHeld) {
    const key = "kakao-message:" + await sha256Hex(JSON.stringify(rows));
    return withSettingsRmwLease(env, key, async ({assertFresh}) => insertKakaoTransactions(env, rows, {...options, messageLeaseHeld:true, assertFresh: () => { options.assertFresh?.(); assertFresh(); }}));
  }
  const bulkLimit = boundedRuntimeNumber(env.KAKAO_BULK_LIMIT, 25, 1, 80);
  const originalCount = rows.length;
  if (originalCount > bulkLimit) rememberDuplicateEvent({ kind: "bulk_limited", source: "kakao_skill", detail: `${originalCount} requested, ${bulkLimit} processed`, path: "/skill", method: "POST" });
  rows = rows.slice(0, bulkLimit);
  const legacyRawOfV229165 = new Map();
  const incomeNounEndRowsV229166 = new Set();
  const cleanRows = rows.map((r) => kakaoKeepIncomeNounEndV229166(incomeNounEndRowsV229166, r, kakaoKeepLegacyRawV229165(legacyRawOfV229165, r, {
    household_id: r.household_id,
    user_id: r.user_id,
    type: r.type === "income" ? "income" : "expense",
    amount: Math.max(0, Math.round(Number(r.amount || 0))),
    category: String(r.category || "기타").slice(0, 80),
    memo: String(r.memo || "").slice(0, 160),
    payment_method: String(r.payment_method || "").slice(0, 40),
    transaction_date: /^20\d{2}-\d{2}-\d{2}$/.test(String(r.transaction_date || "")) ? String(r.transaction_date) : formatDate(nowKstDate()),
    source: "kakao_skill",
    source_user_key: String(r.source_user_key || "").slice(0, 160),
    raw_text: String(r.raw_text || "").slice(0, 300),
  }))).filter((r) => r.household_id && r.user_id && r.amount > 0);

  if (!cleanRows.length) return [];
  // V22.9.34 proto (B13 Kakao): row ids are chosen here. When the same message (same fingerprint) had an UNKNOWN result
  // before, its ids were parked in a pending marker and are reused now, so a late-landing first write collides on the PK.
  const pending = options.pendingWrite;
  // V22.9.126 FC-19: 읽지 못한 표식은 기한 지난 표식과 같은 길로 정리한다(운영 이벤트를 남기고 아래 표식 쓰기가 그 값을 덮어 쓴다).
  if (options.pendingWriteUnreadable) rememberOpsEvent({ kind: "kakao_pending_write_expired", severity: "warn", path: "/skill", method: "POST", detail: "unreadable" });
  if (pending && pending.fp !== options.fingerprint) {
    const recovered = await kakaoRowsByIds(env, cleanRows[0].household_id, pending.ids);
    if (!kakaoPendingWriteLandedV229181(pending, recovered)) {
      // V22.9.88 Y-1(Codex 지적): 확인하지 못한 앞 기록의 표식은 기한(10분)까지만 다른 문장을 막는다. 예전에는 기한이 없어 같은 문장을 다시
      // 보내지 않으면(날짜가 바뀌면 다시 보내도 지문이 달라) 끝까지 막혔다. 기한이 지나면 늦게 들어올 전송은 없다고 보고 표식을 덮어 쓴다.
      if (!kakaoPendingWriteStale(pending)) throw kakaoPreviousWriteUnresolvedError();
      rememberOpsEvent({ kind: "kakao_pending_write_expired", severity: "warn", path: "/skill", method: "POST", detail: `found:${recovered.length}/${pending.ids.length}` });
    }
  }
  const replayIds = pending?.replay_ids || pending?.ids;
  let reuse = !!(pending && options.fingerprint && pending.fp === options.fingerprint && Array.isArray(replayIds) && replayIds.length === cleanRows.length);
  // V22.9.181: 결과를 확인하지 못한(표식이 남은) 글이 다시 왔는데, 앞 전송은 들어갔고 그 뒤에 그 기록을 고쳤다(번호는 모두 있고 내용이 다름). 앞 전송이 늦게 다시 온 것인지 같은 것을
  // 또 산 것인지 가를 수 없으므로(Codex 처음 검토 P1-01) 저장하지 않고 ‘같은 문장으로 저장한 기록이 있고 그 뒤에 바뀌었어요’ 로 답한다(또 산 것이면 낱말을 덧붙여 보낸다). 예전에는 같은 번호로
  // 다시 보내 ‘저장 확인이 지연’ 으로 끝나고 표식 시각만 새로 바뀌어 다음 기록까지 막았다. 번호가 하나라도 없거나 읽지 못하면 결과를 모르는 전송이므로 예전처럼 그 번호를 지킨다(새 번호를
  // 만들지 않는다).
  // Codex 재검토 P1-03: 표식은 지우지 않는다 — 재전송 둘이 겹치면 먼저 온 쪽이 지운 뒤 다른 쪽이 표식을 읽지 못해 고치기 전 금액을 한 번 더 저장했다. 표식의 기한(10분)이 지났으면 늦게 온
  // 재전송이 아니므로 새 기록으로 저장한다(새 번호 — renewed). 그 안에 온 다른 글은 앞 전송이 끝난 것을 보고 그대로 저장한다(위).
  let renewed = false;
  if (reuse) {
    const landed = await kakaoRowsByIds(env, cleanRows[0].household_id, pending.ids).catch(() => null);
    if (landed && kakaoPendingWriteLandedV229181(pending, landed) && !kakaoPendingWriteSameV229181(pending, landed)) {
      if (!kakaoPendingWriteStale(pending)) {
        const items = cleanRows.map((row) => ({ transaction_date: row.transaction_date, type: row.type, amount: row.amount, raw_text: row.raw_text, existing: true, repeated: false }));
        throw Object.assign(new Error("kakao_same_text_exists: settled_replay"), { kakao_same_text_exists: true, kakao_same_text_edited: true, kakao_same_text_items: items, kakao_same_text_skipped: [], kakao_same_text_long: kakaoSameTextLongV229119(items) });
      }
      reuse = false;
      renewed = true;
    }
  }
  cleanRows.forEach((row, index) => { row.id = reuse ? String(replayIds[index]) : crypto.randomUUID(); });
  if (reuse && pending.rows && cleanRows.some(expected => !pending.rows.some(actual => actual.id === expected.id && sameTransactionCore(actual,expected)))) throw kakaoUnknownWriteError();

  options.assertFresh?.();
  // Persist stable IDs before any transaction POST. The duplicate scan is independent
  // and runs in parallel; failure of either prevents the write.
  const initialMarker = kakaoPendingMarker(options.fingerprint || "",cleanRows);
  // V22.9.88 Y-1(Codex 지적): 거래를 보내기 전에 실패하면(중복 조회·표식 저장·잠금 확인·요청 한도) 이 요청이 쓴 표식을 지운다. 예전에는 보내지
  // 않은 번호의 표식이 남아 그 뒤의 다른 문장을 ‘저장 확인 지연’으로 계속 막았다. 같은 문장을 다시 보낸 경우(앞 표식과 지문이 같다)만 남긴다 —
  // 앞 시도의 전송이 늦게 들어올 수 있어 그 번호를 지켜야 한다. 지우기는 이 요청의 지문·번호로 시작하는 표식만 지운다(그사이 다른 요청이 바꾼 표식은 그대로).
  const unsentMarkers = [initialMarker];
  const unsent = async (err) => {
    if (pending && pending.fp === options.fingerprint && !renewed) return err;
    await Promise.all(unsentMarkers.map((marker) => clearKakaoConfirmedPendingWrite(env, cleanRows[0].household_id, cleanRows[0].user_id, marker).catch(() => {})));
    return Object.assign(new Error(`kakao_unsent: ${safeError(err)}`, { cause: err }), { kakao_unsent: true });
  };
  // 둘 다 끝난 뒤에 판단한다. 중복 조회가 먼저 실패했을 때 표식 저장이 끝나기 전에 지우면 늦게 들어온 표식이 남는다.
  const [dedupeResult, markerResult] = await Promise.allSettled([
    dedupeKakaoRowsBeforeInsert(env, cleanRows, legacyRawOfV229165.size || incomeNounEndRowsV229166.size ? { ...options, legacyRawOfV229165, incomeNounEndRowsV229166 } : options),
    writeKakaoPendingWrite(env, cleanRows[0].household_id, cleanRows[0].user_id, initialMarker, {exists:!!options.pendingWriteExists,marker:pending,emptyValue:options.pendingWriteEmptyValue}),
  ]);
  if (markerResult.status === "rejected") throw await unsent(markerResult.reason);
  if (dedupeResult.status === "rejected") throw await unsent(dedupeResult.reason);
  const { existing, fresh, resolved } = dedupeResult.value;
  // A skipped duplicate uses its actual stored ID. Persist that correspondence
  // before a partial write, so failed cleanup never strands unsent UUIDs.
  const finalMarker = kakaoPendingMarker(options.fingerprint || "",resolved);
  if (existing.length) {
    unsentMarkers.push(finalMarker);
    try { await writeKakaoPendingWrite(env,cleanRows[0].household_id,cleanRows[0].user_id,finalMarker,{exists:true,marker:initialMarker}); }
    catch (err) { throw await unsent(err); }
  }
  for (const dup of existing) rememberDuplicateEvent({ kind: "duplicate_skipped", source: "kakao_skill", household_id: dup.household_id, user_id: dup.user_id, amount: dup.amount, transaction_date: dup.transaction_date, detail: dup.memo || dup.raw_text || "", path: "/skill", method: "POST" });
  let insertedRows = [];
  if (fresh.length) {
    try { options.assertFresh?.(); } catch (err) { throw await unsent(err); }
    try {
      const inserted = await supabase(env, "/rest/v1/transactions?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify(fresh),
      });
      insertedRows = Array.isArray(inserted) ? inserted : (inserted ? [inserted] : []);
    } catch (err) {
      // 요청 한도·취소로 보내기 전에 멈췄으면 거래는 나가지 않았다(Y-1).
      if (/_before_dispatch\b/.test(`${err?.code || ""} ${err?.message || ""}`)) throw await unsent(err);
      if (!isUncertainStorageWrite(err)) {
        if (isDefiniteStorageFailure(err)) await clearKakaoConfirmedPendingWrite(env,cleanRows[0].household_id,cleanRows[0].user_id,finalMarker).catch(()=>{});
        // V22.9.119 O-1: 운영 유니크 인덱스(같은 날·같은 문장)가 거절했다. 확실히 저장되지 않았다(문장 전체가 실패, 표식은 위에서 지웠다).
        // ‘결과 불확실’ 도 ‘저장소 오류’ 도 아니므로 어느 내용이 이미 있는지 담은 오류로 바꿔 올린다(답은 saveKakaoParsedTransactionsReply).
        // 후속(독립 검토 A): 같은 글 안에서 120초 중복으로 건너뛴 내용(이미 저장된 행)도 입력 문장으로 함께 싣는다(DB 요청 없음).
        if (isKakaoRequestUniqueConflictV229119(err)) {
          const skipped = resolved.flatMap((row, index) => (row.__duplicate_skipped ? [{ raw_text: cleanRows[index].raw_text, transaction_date: cleanRows[index].transaction_date, type: cleanRows[index].type, amount: cleanRows[index].amount }] : []));
          throw await kakaoSameTextConflictErrorV229119(env, err, fresh, skipped);
        }
        throw err;
      }
      let found = [];
      try { found = await kakaoRowsByIds(env, fresh[0].household_id, fresh.map((row) => row.id)); } catch (_) { found = null; }
      if (!found || found.length < fresh.length) {
        throw err;
      }
      insertedRows = found;
    }
    if (insertedRows.length < fresh.length) {
      const got = new Set(insertedRows.map((row) => String(row.id)));
      const missing = fresh.filter((row) => !got.has(String(row.id)));
      const already = await kakaoRowsByIds(env, missing[0].household_id, missing.map((row) => row.id));
      for (const row of already) existing.push({ ...row, __duplicate_skipped: true, __pending_replay: true });
    }
  }
  const actualRows = [...existing, ...insertedRows];
  if (actualRows.length !== cleanRows.length || !fresh.every(expected => actualRows.some(actual => actual.id === expected.id && sameTransactionCore(actual,expected)))) throw kakaoUnknownWriteError();
  const cleanup = () => clearKakaoSavedPendingWriteV229181(env, cleanRows[0].household_id, cleanRows[0].user_id, finalMarker);
  if (options.onConfirmed) await options.onConfirmed(cleanup);
  else await cleanup();
  // V22.9.88 Y-4(Codex 지적): 입력 순서로 돌려준다(예전에는 중복 먼저라 답장이 자리 번호로 다른 문장을 집었다). 중복 행에는 그 행을 만든
  // 입력 문장을 붙인다. 표식(finalMarker)은 이미 만들었으므로 이 칸은 저장되지 않는다.
  const byId = new Map(actualRows.map((row) => [String(row.id), row]));
  return resolved.map((row, index) => {
    const actual = byId.get(String(row.id)) || row;
    return actual.__duplicate_skipped ? { ...actual, __input_raw_text: cleanRows[index].raw_text } : actual;
  });
}

// V22.9.119 O-1: 운영 유니크 인덱스(household_id, source_user_key, transaction_date, type, amount, raw_text)가 INSERT 를 거절했을 때, 이번에 보낸 행 가운데
// 어느 것이 걸렸는지 정리한다. 한 건이면 그 한 건이 이미 있는 기록과 겹친 것이다(조회 없음). 여러 건이면 DB 는 처음 걸린 하나만 알려 주므로, 같은 날짜의
// 내 카카오 기록을 한 번 읽어(이 실패 경로에서만 +1회) 겹친 것을 모두 찾고, 이번 글 안에서 같은 문장이 두 번 나온 것도 따로 표시한다. 읽기에 실패하면
// 글 안의 겹침만 표시한다(답은 ‘그중에 이미 있는 내용이 있어요’). 저장 동작(건별로 나눠 넣기 등)은 바꾸지 않는다 — 이번 요청은 아무것도 저장하지 않았다.
// skipped(후속, 독립 검토 A): 120초 중복으로 건너뛴 입력 — 답이 ‘이미 저장돼 있어 건너뛴 내용’ 으로 따로 적는다.
async function kakaoSameTextConflictErrorV229119(env, err, fresh = [], skipped = []) {
  const keyOf = (row) => JSON.stringify([String(row.transaction_date), row.type === "income" ? "income" : "expense", Number(row.amount), String(row.raw_text ?? "")]);
  const counts = new Map();
  for (const row of fresh) counts.set(keyOf(row), (counts.get(keyOf(row)) || 0) + 1);
  let stored = null;
  if (fresh.length === 1) stored = new Set([keyOf(fresh[0])]);
  else if (fresh.length > 1) {
    try {
      const params = new URLSearchParams({
        select: "transaction_date,type,amount,raw_text", household_id: `eq.${fresh[0].household_id}`, source: "eq.kakao_skill",
        source_user_key: `eq.${fresh[0].source_user_key}`, transaction_date: `in.(${[...new Set(fresh.map((row) => row.transaction_date))].join(",")})`, limit: "1000",
      });
      const rows = await supabase(env, `/rest/v1/transactions?${params}`, { method: "GET" });
      if (Array.isArray(rows)) stored = new Set(rows.map(keyOf));
    } catch (_) { stored = null; }
  }
  const items = [];
  const listed = new Set();
  for (const row of fresh) {
    const key = keyOf(row);
    if (listed.has(key)) continue;
    const existing = !!stored && stored.has(key);
    const repeated = (counts.get(key) || 0) > 1;
    if (!existing && !repeated) continue;
    listed.add(key);
    items.push({ transaction_date: row.transaction_date, type: row.type, amount: row.amount, raw_text: row.raw_text, existing, repeated });
  }
  // 후속 2(재검토 P2): 걸린 문장 가운데 290자 이상이 있으면(조회 실패로 어느 문장인지 모르면 이번에 보낸 문장 가운데) 답이 ‘문장 앞에’ 라고 한다.
  const long = kakaoSameTextLongV229119(stored ? items : fresh);
  return Object.assign(new Error(`kakao_same_text_exists: ${safeError(err)}`, { cause: err }), { kakao_same_text_exists: true, kakao_same_text_items: items, kakao_same_text_skipped: Array.isArray(skipped) ? skipped : [], kakao_same_text_long: long });
}

function kakaoPendingWriteKey(householdId, userId) {
  // Lives under a prefix that 02_APPLY_HOUSEHOLD_PURGE_V22_8_71.sql already deletes with the household.
  return `kakao_edit_v2254:${householdId}:pending_write:${userId}`;
}

function kakaoPendingMarker(fp, rows) {
  const unique = [...new Map(rows.map(row=>[row.id,row])).values()];
  return {fp,ids:unique.map(row=>row.id),rows:unique.map(({__duplicate_skipped,__pending_replay,...row})=>row),replay_ids:rows.map(row=>row.id),at:Date.now()};
}

async function clearKakaoConfirmedPendingWrite(env, householdId, userId, marker) {
  // Match only this confirmed action's server IDs. Cleanup may overlap lease
  // release, but can never erase a newer action's pending marker. No text goes
  // into this filter, only a server fingerprint and fixed UUIDs.
  const prefix = JSON.stringify({fp:marker.fp,ids:marker.ids}).slice(0,-1) + ",";
  const params = new URLSearchParams({key:`eq.${kakaoPendingWriteKey(householdId,userId)}`,value:`like.${prefix}*`});
  await supabase(env,`/rest/v1/accountbook_settings?${params}`,{method:"DELETE",headers:{Prefer:"return=minimal"}});
}

// V22.9.181 첫 기록 고침: 저장이 확인된 기록의 표식을 지운다. 조건부 DELETE(이 전송의 지문·번호로 시작하는 표식만)라 다시 보내도 안전하므로, 한 번 실패하면 남은 DB 호출 여유가 있을 때만
// 한 번 더 지운다(거래 INSERT 는 다시 보내지 않는다). 끝내 지우지 못하면 관제에 남긴다 — 예전에는 실패를 삼켜, 표식이 남아 다음 기록이 막혀도 까닭을 알 수 없었다.
async function clearKakaoSavedPendingWriteV229181(env, householdId, userId, marker) {
  let failure = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt && !hasDatabaseRoom(env, 1)) break;
    try { await clearKakaoConfirmedPendingWrite(env, householdId, userId, marker); return true; }
    catch (err) { failure = err; }
  }
  rememberOpsEvent({ kind: "kakao_pending_cleanup_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(failure) });
  return false;
}

// V22.9.126 FC-19(2차 검토): 값 칸은 text 라 늘 글자지만 길이 제한이 없다. 긴 값을 eq 로 주소에 실으면 요청이 거절되어 다시 기한 없이 막히므로,
// 200자를 넘으면 앞 200자(LIKE 특수 문자 앞까지)로 비교한다. 같은 사람의 쓰기 잠금 안이라 앞부분 비교로 충분하다.
// 3차 검토: 서로게이트 쌍 가운데서 자르지 않는다(반쪽은 주소에서 U+FFFD 가 되어 맞지 않는다). 앞부분이 64자보다 짧으면(특수 문자로 시작하면 빈 값)
// 이 코드가 쓰는 표식(지문 64자로 시작)까지 맞을 수 있어 예전처럼 값 전체로 비교한다 — 주소가 너무 길면 예전처럼 막힌다.
function kakaoPendingWriteValueFilterV229126(raw = "") {
  if (raw.length <= 200) return `eq.${raw}`;
  const head = /[\uD800-\uDBFF]$/.test(raw.slice(0, 200)) ? raw.slice(0, 199) : raw.slice(0, 200);
  const prefix = head.split(/[*%_\\]/)[0];
  return prefix.length >= 64 ? `like.${prefix}*` : `eq.${raw}`;
}

async function writeKakaoPendingWrite(env, householdId, userId, marker, expected = {exists:false}) {
  const key = kakaoPendingWriteKey(householdId,userId), value = JSON.stringify(marker);
  let rows;
  if (!expected.exists) {
    rows = await supabase(env,"/rest/v1/accountbook_settings?on_conflict=key",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({key,value}),
    });
  } else {
    const prefix = expected.marker ? JSON.stringify({fp:expected.marker.fp,ids:expected.marker.ids}).slice(0,-1)+"," : "";
    // V22.9.126 FC-19: 읽지 못한 표식(emptyValue 에 그 원래 값)은 값이 같을 때만 덮어 쓴다. 빈 값("")은 예전과 같은 "eq." 다.
    const filter = expected.marker ? `like.${prefix}*` : expected.emptyValue == null ? "is.null" : kakaoPendingWriteValueFilterV229126(String(expected.emptyValue));
    const params = new URLSearchParams({key:`eq.${key}`,value:filter});
    rows = await supabase(env,`/rest/v1/accountbook_settings?${params}`,{
      method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({value}),
    });
  }
  // An empty result means a newer action won the compare-and-set. Never turn
  // that into a new UUID, a blind upsert, or a transaction POST.
  if (!Array.isArray(rows) || rows.length!==1 || rows[0].key!==key || rows[0].value!==value) throw kakaoUnknownWriteError();
}

// V22.9.126 FC-19(2차 검토): 표식 번호에는 120초 중복으로 건너뛴 기존 행의 DB 번호도 들어간다(kakaoPendingMarker). 그 번호는 v4 가 아닐 수 있어
// (transactions.id 는 uuid 칸), v4 만 받으면 이 코드가 쓴 표식이 ‘읽지 못함’ 이 되어 번호 재사용과 10분 보류가 사라졌다. UUID 꼴이면 버전과 상관없이 받는다.
// 3차 검토: 번호는 그대로 주소·거래 POST 에 쓰이므로 다듬은 값이 아니라 원래 값을 본다(앞뒤 공백이 붙은 번호는 읽지 못함).
function kakaoPendingWriteRowIdV229126(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function parseKakaoPendingWrite(value) {
  if (value === undefined || value === null || value === "") return null;
  try {
    const parsed = typeof value === "string" ? JSON.parse(value || "null") : value;
    if (!parsed || typeof parsed.fp !== "string" || !parsed.fp || !Array.isArray(parsed.ids) || !parsed.ids.length || parsed.ids.length > 80 || !parsed.ids.every(id => kakaoPendingWriteRowIdV229126(id)) || new Set(parsed.ids).size !== parsed.ids.length || !Number.isSafeInteger(parsed.at) || parsed.at < 0) throw new Error("invalid");
    if (parsed.rows && (!Array.isArray(parsed.rows) || parsed.rows.length !== parsed.ids.length || parsed.rows.some((row, index) => row.id !== parsed.ids[index]))) throw new Error("invalid");
    if (parsed.replay_ids && (!Array.isArray(parsed.replay_ids) || parsed.replay_ids.length>80 || !parsed.replay_ids.length || !parsed.replay_ids.every(id=>parsed.ids.includes(id)))) throw new Error("invalid");
    return parsed;
  } catch (_) { throw kakaoUnknownWriteError(); }
}

async function kakaoRowsByIds(env, householdId, ids = []) {
  const params = new URLSearchParams({ select: "*", household_id: `eq.${householdId}`, id: `in.(${ids.join(",")})`, limit: String(ids.length) });
  const rows = await supabase(env, `/rest/v1/transactions?${params}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("kakao_reconcile_invalid");
  return rows;
}

// V22.9.156 Codex 처음 검토(P1): 카카오 저장 확인(/kakao-recent, 관리자)은 예전에 가계부 조건 없이 모든 가계부의 최근 카카오 기록(금액·메모·원문·가계부
// id)을 한 표에 보였고 주소의 household_id 도 읽지 않았다. 이제 V22.9.155 관리 화면 규칙대로 가계부를 먼저 고른다 — 가계부 없이 열면 그 화면의
// 가계부 고르기(찾기·최근 가계부, 기록 읽기 없음), 서로 다른 가계부가 둘 이상이면 고르기로 돌려보내 알리고, 없는 가계부면 ‘찾지 못함’ 안내와 함께
// 고르기로. 가계부를 고르면 그 가계부의 기록만 읽는다(DB 조건 household_id=eq.). 예전의 ‘기록 전체 보기’(/ledger?all=1 — V22.9.155 부터 기록 관리의
// 가계부 고르기) 대신 그 가계부의 기록 관리·다른 가계부 링크를 둔다.
async function handleKakaoRecentDebug(request, env, url) {
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return redirectResponse(adminChooserHrefV229155("kakao-recent", "", "", { err: "admin_household_many" }));
  if (!householdChoice.id) return htmlResponse(await renderAdminLedgerChooserV229155(env, url, "kakao-recent"));
  const hid = householdChoice.id;
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 20)));
  let household = null;
  let rows;
  try {
    // Codex 재검토(P2): 운영 가계부 id 칸은 uuid 라 uuid 꼴이 아닌 값은 DB 가 형 변환 오류(22P02)로 거절한다 — 그 오류는 저장소 장애(503·운영 사건)가
    // 아니라 ‘찾지 못함’ 이다(예전에는 503 과 kakao_recent_read_failed 경고). 글자 id 로 찾는 길(메모리 픽스처·옛 꼴)은 그대로 두고, 다른 읽기 오류는 예전처럼 503.
    const found = /^[A-Za-z0-9_-]{1,160}$/.test(hid)
      ? await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=id,name&limit=1`, { method: "GET" }).catch((err) => {
        if (supabaseErrorBodyV229156(err)?.code === "22P02") return [];
        throw err;
      })
      : [];
    if (!Array.isArray(found)) throw new Error("kakao_recent_household_invalid");
    household = found[0] || null;
    if (!household) return redirectResponse(adminChooserHrefV229155("kakao-recent", "", "", { err: "admin_household_not_found" }));
    const params = new URLSearchParams();
    params.set("select", "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,source_user_key,raw_text,created_at");
    params.set("household_id", `eq.${hid}`);
    params.set("source", "eq.kakao_skill");
    params.set("order", "created_at.desc");
    params.set("limit", String(limit));
    rows = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" });
    if (!Array.isArray(rows)) throw new Error("kakao_recent_rows_invalid");
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_recent_read_failed", severity: "warn", path: "/kakao-recent", method: "GET", detail: safeError(err) });
    return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>Kakao Recent</title></head><body><h2>최근 카카오 저장 내역</h2><p>가계부나 기록을 읽지 못했습니다. 잠시 뒤 다시 열어 주세요.</p><p><a href="/kakao-recent">다른 가계부 고르기</a></p></body></html>`, 503);
  }
  const householdName = String(household?.name || "").trim() || "이름 없음";
  const ledgerHref = adminLedgerTabHrefV229155("transactions", hid);
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>Kakao Recent</title><style>body{font-family:system-ui,sans-serif;background:#f6f7f9;margin:0;padding:20px}table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid #ddd;padding:8px;font-size:13px}th{background:#f1f5f9}code{font-size:12px}</style></head><body><h2>최근 카카오 저장 내역</h2><p id="kakaoRecentHousehold">가계부: <b>${escapeHtml(householdName)}</b> <code>${escapeHtml(hid)}</code> · <a href="${escapeHtml(ledgerHref)}">이 가계부의 기록 관리</a> · <a href="/kakao-recent">다른 가계부</a></p><p>이 가계부의 최근 카카오 기록 ${rows.length}건</p><table><thead><tr><th>created</th><th>date</th><th>type</th><th>amount</th><th>category</th><th>memo</th><th>household</th><th>user key(마스킹)</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${escapeHtml(r.created_at || "")}</td><td>${escapeHtml(r.transaction_date || "")}</td><td>${escapeHtml(r.type || "")}</td><td>${numberWithCommas(r.amount)}</td><td>${escapeHtml(r.category || "")}</td><td>${escapeHtml(r.memo || r.raw_text || "")}</td><td><code>${escapeHtml(r.household_id || "")}</code></td><td><code>${escapeHtml(maskKey(r.source_user_key || ""))}</code></td></tr>`).join("")}</tbody></table></body></html>`);
}
// @build:exports-start
export {
  KAKAO_DEFAULT_PERSON_NAMES_V22979, KAKAO_RETRY_DEDUP_SECONDS, KAKAO_WEB_ONLY_NUMBER_LINE_V229179,
  clearKakaoConfirmedPendingWrite, fetchKakaoCategoryRows, fetchKakaoInputSettings,
  handleKakaoRecentDebug, kakaoInputSettingKeys, kakaoPendingWriteKey,
  kakaoPendingWriteLandedV229181, kakaoPendingWriteStale, kakaoRowsByIds, kakaoSameRecordRowV229165,
  kakaoUnknownWriteError, kakaoWriteLeaseKey, parseKakaoInputSettings, parseKakaoPendingWrite,
  readKakaoSettingsSnapshot, saveKakaoParsedTransactionsReply,
};
// @build:exports-end
