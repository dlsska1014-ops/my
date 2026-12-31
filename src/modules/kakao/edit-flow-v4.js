// @build:imports-start
import {
  markKakaoNluOutcomeV229148, rememberOpsEvent, scheduleNluOpsPersistence,
} from "../runtime/ops-telemetry.js";
import {
  deferKakaoAfterReply, isUniqueConstraintError, safeError, withHouseholdDatabaseLease,
} from "../runtime/leases.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import {
  fetchCustomCategories, rememberCategoryKeywordV229162, userCategoryRowsV229171,
} from "../settings/categories-keywords.js";
import {
  applyUserSettingsToParsedTransactions, fetchPaymentAssets, resolveManualInputClassification,
} from "../settings/payment-assets.js";
import {
  commitImportedTransactionRows, importStorageTextIssue,
} from "../import/flexible-import-parser.js";
import { fetchHouseholdMembers, memberNameMap } from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { refundLinkLockedKakaoText, refundLinkLockedReason } from "../domain/refund-links.js";
import { carrySettledMarkV229173 } from "../features/settled-marks-v229173.js";
import { myImportStoredValue, reconcileImportedTransactionIds } from "../my/backup-import.js";
import {
  canChangeMyHouseholdRecords, canManageMyHousehold, canWriteMyHousehold,
  memberRecordOnlyRefusalText, myReturnLocation,
} from "../my/access-control.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import { mergedOptions } from "./reply-texts.js";
import {
  KAKAO_GROUP_MENTION_V229134, isKakaoRequestUniqueConflictV229119, isUncertainStorageWrite,
  kakaoEditSameTextTextV229119, kakaoNextStepReply, kakaoText,
} from "./response-builders.js";
import { KAKAO_EDIT_AMOUNT_V4 } from "./edit-vocabulary.js";
import {
  kakaoDayListSeenAtV229185, rememberKakaoDayListSeenV229185,
} from "./shifted-number-v229185.js";
import {
  kakaoShownKnownV229191, kakaoShownMismatchV229191, rememberKakaoShownDeletedV229191,
  rememberKakaoShownListV229191, rememberKakaoShownNumberV229191, whenKakaoShownV229191,
} from "./shown-number-v229191.js";
import { keepKakaoAskedV229193, useKakaoAskedV229193 } from "./asked-number-v229193.js";
import {
  kakaoMovedIdsV229194, kakaoSeenAtV229194, keepKakaoListSeenV229194, keepKakaoPickedV229194,
  readKakaoMovesV229194,
} from "./moved-number-v229194.js";
import {
  KAKAO_AUDIT_ACTOR_KIND, clearKakaoEditSessionHintV229126, dailySeqForKakaoRow,
  deleteKakaoRowWithUndoV4, findDailyKakaoRowBySeq, getDailyKakaoRows, getKakaoEditSessionV4,
  getKakaoRowById, getLatestKakaoEditByRequesterV229135, getRecentKakaoOwnedTransactionsV2254,
  hasKakaoEditSessionHint, isKakaoDailyListCommand, isKakaoEditCancelCommand,
  isKakaoEditGuideCommand, isKakaoRowOwnedByRequesterV2254, isKakaoSessionSeqReplyV4,
  isKakaoTransactionSpenderChangeCommand, kakaoActiveSpenderMembers, kakaoCategoryButtonLikeV229163,
  kakaoCategoryStepPickTextV229165, kakaoDayLabelV229179, kakaoEditAgainV229191,
  kakaoEditCommandHeadV229185, kakaoEditDayPrefixV4, kakaoEditDeleteFailedReplyV229148,
  kakaoEditDeletedTextV4, kakaoEditGuideText, kakaoEditMenuTextV4, kakaoEditRecordLineV4,
  kakaoEditSeenStateV229181, kakaoEditSeenV229181, kakaoEditTargetRejectTextV4,
  kakaoGuardedCategoryRowStatusV229162, kakaoKeywordCandidateV229162,
  kakaoKeywordMethodNamesV229162, kakaoLatestWordV229167, kakaoRefundLinkUndoNoteV4,
  kakaoRestoreFailedNluV229148, kakaoRestoreRowV4, kakaoRowLabel, kakaoRowOwnerSuffixV229135,
  kakaoRowShortV229185, kakaoShiftedByUndoV229185, parseKakaoCategoryStepOpenV229165,
  parseKakaoCategoryStepPickV229165, parseKakaoDeleteCommandV4, parseKakaoEditCommandV4,
  parseKakaoGuardedCategoryEditV229162, parseKakaoRestoreCommandV4, parseKakaoSpenderChoiceValue,
  readKakaoEditUndoItemsV4, resolveKakaoEditDateV4, saveKakaoEditSessionV4,
  saveKakaoEditStepV229181, splitKakaoEditDatePrefixV4, twoDigitSeq, withKakaoEditUndoLeaseV4,
  writeKakaoEditUndoItemsV4,
} from "./edit-session-v4.js";
import {
  KAKAO_EDIT_DEFAULT_CATEGORIES, KAKAO_EDIT_VALUE_MONEY, MAX_FAILS, MAX_TOTAL_TURNS,
  buildValuePrompt, compact, handleEditMessage, isExactKakaoEditFieldStart, isKakaoAmountAnswer,
  isKakaoBareAmountAnswerV229169, isKakaoEditEraseV229191, isKakaoEditNotValue, isSessionExpired,
  josa, kakaoEditComplaintField, kakaoEditNamedFieldAmountV229169, kakaoEditTypeValue,
  parseEditInput, startsWithKakaoEditField, tokenToField,
} from "./edit-state-machine.js";
import { kakaoGuardFutureBareDayV229120, optionalWithin } from "./request-guards.js";
import { getKakaoSelectedHouseholdId } from "./household-budget-commands.js";
import { kakaoCategoryStepButtonReachesV229165 } from "./skill-handler.js";
import { KAKAO_WEB_ONLY_NUMBER_LINE_V229179 } from "./transaction-save.js";
import { getKakaoBotGroupKey, getLinkedKakaoGroupHousehold } from "./group-links-first-record.js";
import {
  KAKAO_ROLE_CHECK_FAILED_TEXT, readHouseholdRoleOrFailure, roleBlockedMessage,
} from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { kakaoManyDeleteV229185 } from "./plain-talk-v229185.js";
import { parseMultipleTransactions } from "../nlu/transaction-parser.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { extractDate, formatDate, nowKstDate, qaFixedNowMs } from "../nlu/date-payment.js";
import {
  CATEGORY_RULES, LEGACY_CATEGORY_SPLITS, inferCategoryPairV229166,
} from "../nlu/category-rules.js";
import {
  numberWithCommas, updateTransaction, updateTransactionIfUnchangedV22994,
} from "../domain/transactions-core.js";
// @build:imports-end

// =====================================================================
// V4 Worker 통합 — 위 모듈을 실제 카카오 스킬 라우팅·DB에 연결한다.
// =====================================================================

// V22.9.76 카카오 감사 2: 수입·지출 분류 이름표. 다른 구분의 분류를 고르면 반영하지 않는다. 번들의 위쪽 순서와
// 상관없도록 처음 쓸 때 만든다. 사용자 분류는 같은 구분이면 이름이 겹쳐도 받는다(예: 지출 분류 "용돈").
let kakaoEditCategoryTypeSetsCacheV4 = null;
function kakaoEditCategoryTypeSetsV4() {
  if (kakaoEditCategoryTypeSetsCacheV4) return kakaoEditCategoryTypeSetsCacheV4;
  const income = new Set([...CATEGORY_RULES.filter((rule) => rule.type === "income").map((rule) => rule.name), "기타수입", "상여/보너스", "용돈수입", "월급", "상여/성과급", "부수입"]);
  const expense = new Set([...CATEGORY_RULES.filter((rule) => rule.type === "expense").map((rule) => rule.name), ...Object.keys(LEGACY_CATEGORY_SPLITS), "식비", "가족/용돈", "건강", "기타지출"].filter((name) => !income.has(name)));
  kakaoEditCategoryTypeSetsCacheV4 = { income, expense };
  return kakaoEditCategoryTypeSetsCacheV4;
}

// 고른 분류가 기록과 다른 구분의 분류면 그 구분("income"|"expense"), 아니면 "". "기타"와 모르는 이름은 받는다.
function kakaoEditCategoryConflictV4(name = "", rowType = "expense", config = {}) {
  const value = String(name || "").trim();
  if (!value || value === "기타") return "";
  const own = rowType === "income" ? "income" : "expense";
  const other = own === "income" ? "expense" : "income";
  if (safeArray(config.customCategoryTypes?.[own]).includes(value)) return "";
  if (safeArray(config.customCategoryTypes?.[other]).includes(value)) return other;
  const sets = kakaoEditCategoryTypeSetsV4();
  if (sets[own].has(value)) return "";
  return sets[other].has(value) ? other : "";
}

// V22.9.77 감사 K-4: 이 이름이 그 구분의 분류인지(사용자 분류 포함). 구분을 바꿀 때 지금 분류를 그대로 둘 수 있는지 본다.
function kakaoEditCategoryKnownForTypeV4(name = "", type = "expense", config = {}) {
  const own = type === "income" ? "income" : "expense";
  if (safeArray(config.customCategoryTypes?.[own]).includes(name)) return true;
  return kakaoEditCategoryTypeSetsV4()[own].has(name);
}

// V22.9.77 감사 K-4: 구분을 바꾸면 분류도 새 구분의 분류여야 요약·예산이 맞는다. 새 기록과 같은 분류기(사용자 분류·키워드 →
// 기본 규칙)로 메모와 원문을 다시 읽는다. 기본값(기타수입·기타지출)밖에 못 찾았을 때, 지금 분류가 새 구분에도 있는 이름이면
// (사용자 분류 포함) 그대로 두고, 아니면 그 구분의 기본 분류다. 분류기를 읽지 못해도 기본 분류로 바꾼다(다른 구분의 분류를 남기지 않는다).
// V22.9.81 U-10: 원문에서 저절로 채운 메모(원문을 다시 읽은 메모와 같다)는 근거에 다시 넣지 않는다(T-18 의 저장 때 분류와 같다 — manual_memo: false).
// 예전에는 ‘용돈 9000 농협체크’를 지출로 바꾸면 메모 ‘용돈 농협’의 ‘농협’이 장보기를 정했다(같은 문장의 새 지출은 기타지출). 직접 고친 메모와
// 원문이 없는 기록의 메모는 예전처럼 넣는다.
async function kakaoEditTypeChangeCategoryV4(env, householdId = "", row = {}, toType = "expense", config = {}) {
  const fallback = toType === "income" ? "기타수입" : "기타지출";
  let found = "";
  try {
    const rawText = String(row.raw_text || ""), memo = String(row.memo || "");
    const autoMemo = rawText.trim() !== "" && parseMultipleTransactions(rawText, {}).some((parsed) => String(parsed?.memo || "").slice(0, 160) === memo);
    const classified = await resolveManualInputClassification(env, householdId, toType, { raw_text: rawText, memo, ...(autoMemo ? { manual_memo: false } : {}) });
    found = String(classified?.category || "").trim();
  } catch (_) {}
  if (found && found !== fallback) return found.slice(0, 80);
  const current = String(row.category || "").trim();
  if (current && !["기타", "기타수입", "기타지출"].includes(current) && kakaoEditCategoryKnownForTypeV4(current, toType, config)) return current;
  return fallback;
}

// 4장: config 주입 — 이 가계부의 실데이터가 값 옵션이자 검증 규칙이다.
// V22.9.76: 분류 목록은 기록의 구분(rowType)에 맞는 사용자 분류만, 없으면 그 구분의 표준 분류다.
// V22.9.162(Codex 처음 검토 P1): 분류 단추 글을 받는 길은 기록을 맞춰 보느라 결제수단 목록을 먼저 읽는다 — 그 목록(paymentAssets)을 넘기면 다시 읽지 않는다.
// V22.9.162(Codex 재검토 N8): 사용자 분류를 읽지 못했는지(categoriesReadFailed)도 돌려준다 — 분류 단추를 받는 길이 ‘지금 고를 수 있는 분류인지’ 를 읽기 실패로 잘못 말하지 않게.
// strictCategories(Codex 재검토 N8 — 분류 단추만): 사용자 분류 읽기가 실패하면 빈 목록으로 바꾸지 않고 categoriesReadFailed 로 알린다(분류 표가 없는 모드는 실패가
// 아니다 — 설정 줄을 읽는다). 다른 길은 예전 그대로(읽지 못하면 빈 목록 → 기본 분류).
async function buildKakaoEditConfigV4(env, householdId = "", rowType = "expense", { paymentAssets: presetPaymentAssets = null, strictCategories = false } = {}) {
  let categoriesReadFailed = false;
  // V22.9.171(Codex 재검토 P2): 엄격 읽기는 분류 목록 줄을 풀지 못한 것도 읽기 실패로 본다(분류 표가 없는 운영 모드 — 예전에는 빈 목록이 되어 사용자 분류를
  // ‘지금 가계부 분류 목록에 없다’ 고 했다). 호출 수 같음.
  const listNoteV229171 = {};
  const [members, paymentAssets, categoryRows] = await Promise.all([
    fetchHouseholdMembers(env, householdId).catch(() => []),
    Array.isArray(presetPaymentAssets) ? presetPaymentAssets : fetchPaymentAssets(env, householdId).catch(() => []),
    fetchCustomCategories(env, householdId, strictCategories ? { strict: true, readNote: listNoteV229171 } : {}).catch(() => { categoriesReadFailed = true; return []; }),
  ]);
  if (listNoteV229171.listFailed) categoriesReadFailed = true;
  // V22.9.79 감사 N-4: 지출자 고르기의 이름도 저장 답장·웹 지출자 목록·요약·정산과 같은 규칙(memberNameMap — 같은 이름이면 참여 순서
  // 번호 ‘이름 1’·‘이름 2’)이다. 예전에는 같은 이름의 둘째부터 ‘이름·2’를 붙여, 저장 답장의 ‘카카오사용자 2’와 다른 이름으로 보였다.
  // 번호는 명단 전체(조회 전용·승인 대기 포함)로 매기고 고르는 목록에는 지출자가 될 수 있는 사람만 둔다(웹 renderSpenderOptions 와 같다).
  const personNames = memberNameMap(members);
  // V22.9.135 N-2: 다른 사람의 기록을 고친 답에 그 기록의 지출자 이름을 붙일 때도 같은 이름표를 쓴다(읽기는 그대로 한 번).
  const memberOptions = kakaoActiveSpenderMembers(members).slice(0, 20).map((m) => ({
    label: String(personNames[m.user_id] || m.nickname || "구성원").trim().slice(0, 30) || "구성원",
    user_id: m.user_id,
  }));
  const methods = [];
  for (const asset of safeArray(paymentAssets)) {
    const name = String(asset?.name || "").trim().slice(0, 20);
    if (name && !methods.includes(name)) methods.push(name);
    if (methods.length >= 10) break;
  }
  const categoriesByType = { expense: [], income: [] };
  const customCategoryTypes = { expense: [], income: [] };
  // V22.9.162 ③: 기본 분류에 키워드만 단 줄(defaultCategoryKeywordRows — id ‘default_keyword_…’)은 사용자 분류 목록이 아니다. 예전에는 그런 줄만 있는 가계부
  // (웹에서 기본 분류의 키워드를 고친 가계부)의 분류 목록이 그 줄 몇 개와 ‘기타’ 로 줄어, 기본 분류를 값만으로 고르는 말(‘01번 카페/간식으로’)과 분류 고르기 목록이
  // 기본 분류를 잃었다. 이 판부터 카카오 분류 고치기가 키워드를 기억하므로(③) 그런 가계부가 흔해진다. 그런 줄만 있는 구분은 기본 목록 뒤에 그 이름을 잇고(12개까지),
  // 사용자 분류가 있는 구분은 예전 그대로 사용자 분류 뒤에 잇는다(목록 순서·개수가 예전과 같다).
  const keywordDefaults = { expense: [], income: [] };
  for (const categoryRow of safeArray(categoryRows)) {
    const name = String(categoryRow?.name || "").trim();
    const type = categoryRow?.type === "income" ? "income" : "expense";
    if (!name) continue;
    if (!customCategoryTypes[type].includes(name)) customCategoryTypes[type].push(name);
    if (String(categoryRow?.id || "").startsWith("default_keyword_")) { if (!keywordDefaults[type].includes(name)) keywordDefaults[type].push(name); continue; }
    if (!categoriesByType[type].includes(name) && categoriesByType[type].length < 12) categoriesByType[type].push(name);
  }
  for (const type of ["expense", "income"]) {
    const categories = categoriesByType[type];
    const custom = categories.length > 0;
    if (!custom) categories.push(...KAKAO_EDIT_DEFAULT_CATEGORIES[type]);
    for (const name of keywordDefaults[type]) if (!categories.includes(name) && categories.length < 12) categories.push(name);
    if (!custom) continue;
    // V22.9.171 C-3: 사용자 분류 뒤에 그 구분의 기본 분류를 잇는다(끝의 ‘기타’ 까지 12개). 예전에는 사용자 분류가 하나라도 있으면 목록이 사용자 분류와 ‘기타’ 뿐이라
    // 기본 분류를 번호로 고를 수 없었고, 수입 기록은 이름으로도 고를 수 없었다(목록 밖 이름 받기 extraCategoriesV229165 는 지출만). 이 판부터 웹에서 분류를 직접
    // 더하거나 예산 저장이 분류에 없던 이름을 넣으므로(C-1·C-2) 그런 가계부가 생긴다. 사용자 분류가 없는 가계부의 목록은 그대로다.
    for (const name of KAKAO_EDIT_DEFAULT_CATEGORIES[type]) if (!/^기타/.test(name) && !categories.includes(name) && categories.length < 11) categories.push(name);
    if (!categories.includes("기타")) {
      if (categories.length >= 12) categories.pop();
      categories.push("기타");
    }
  }
  const type = rowType === "income" ? "income" : "expense";
  const config = {
    members: memberOptions.map((m) => m.label),
    memberOptions,
    personNames,
    methods,
    // V22.9.162(Codex 처음 검토 P1): 고친 분류를 기억할 낱말·분류 단추 낱말을 고를 때 빼는 결제수단 이름 — 저장 답이 단추를 만들 때와 같은 목록(등록 결제수단 전부).
    keywordMethods: kakaoKeywordMethodNamesV229162(paymentAssets),
    rowType: type,
    categories: categoriesByType[type],
    categoriesByType,
    customCategoryTypes,
    categoriesReadFailed,
  };
  // V22.9.165 K1(N6 — AGY 검토 12-07): 지출 기록의 분류 단계는 보여 주는 목록(기본 11개 또는 사용자 분류 12개까지) 밖이어도 그 가계부에서 고를 수 있는 지출 분류
  // 이름(분류 단추 길과 같은 목록 — 기본 분류 + 사용자 지출 분류, 기타·기타지출·수입 분류 뺌, kakaoGuardedCategorySelectableV229162)이면 받는다. 예전에는 ‘교육/학습’ 을
  // ‘목록의 번호로 골라주세요’ 로 되물었다. 사용자 분류를 읽지 못했으면 기본 분류만 받는다("unknown" 은 받지 않음). 새 읽기 없음.
  // V22.9.171(Codex 처음 검토 P2): 수입 기록도 목록 밖의 수입 분류 이름(기본 수입 분류 + 사용자 수입 분류)을 받는다 — 사용자 수입 분류가 11개를 넘으면 ‘급여’ 를 이름으로도 고를 수 없었다.
  config.extraCategoriesV229165 = type === "expense" ? mergedOptions(DEFAULT_CATEGORIES, safeArray(customCategoryTypes.expense)).filter((name) => kakaoGuardedCategorySelectableV229162(name, config) === true)
    // Codex 재검토 P2: 카톡이 수입으로 아는 이름(상여/보너스·용돈수입 등)과 ‘기타’ 로 시작하는 수입 분류(기타수입·사용자 분류 ‘기타강의료’)도 받는다 — 예전에는 ‘기타’ 로
    // 시작하는 이름을 모두 빼서 목록 밖의 그런 이름을 고를 수 없었다(맨 ‘기타’ 는 목록 끝에 늘 있다).
    : mergedOptions([...KAKAO_EDIT_DEFAULT_CATEGORIES.income, ...kakaoEditCategoryTypeSetsV4().income], safeArray(customCategoryTypes.income)).filter((name) => name && name !== "기타" && !kakaoEditCategoryConflictV4(name, "income", config));
  return config;
}

// V22.9.162(Codex 재검토 N8): 분류 단추가 가리키는 분류를 지금 그 가계부에서 고를 수 있는지 — 웹 분류 고르기 목록과 같은 목록(기본 분류 + 지금 있는 사용자
// 지출 분류 — 저장 답이 단추를 만들 때의 목록, 키워드만 남은 카드 줄은 뺌)에 있고 수입 분류가 아닌지. true · false · "unknown"(사용자 분류를 읽지 못했고 기본 분류도
// 아님). 예전에는 단추를 만든 뒤 그 분류를 지워도 옛 단추가 지운 분류로 바꾸고 그 이름을 키워드로 기억해, 목록에 없는 분류(키워드 카드)로 다음 기록이 저장됐다.
function kakaoGuardedCategorySelectableV229162(category = "", config = {}) {
  const name = String(category || "").trim();
  if (!name || ["기타", "기타지출"].includes(name) || kakaoEditCategoryConflictV4(name, "expense", config)) return false;
  const listed = new Set(mergedOptions(DEFAULT_CATEGORIES, safeArray(config.customCategoryTypes?.expense)));
  if (listed.has(name)) return true;
  return config.categoriesReadFailed ? "unknown" : false;
}

// 6장: 미인식 입력 텔레메트리 — 실패해도 응답 흐름을 막지 않는다.
async function logKakaoEditTelemetryV4(env, payload = {}, entry = {}) {
  try {
    const type = ["unrecognized", "unrecognized_final", "duplicate_reply_guard", "restore_error"].includes(entry.type) ? entry.type : "unrecognized";
    const attempt = Math.max(0, Math.min(3, Math.trunc(Number(entry.attempt) || 0)));
    scheduleNluOpsPersistence(null, env, {
      intent: "EDIT", result: "error", reason: `edit_${type}:attempt_${attempt}`,
    });
  } catch (err) {}
}

// V22.9.126 FC-19(2차 검토): 정리 쓰기가 실패하면 세션이 5분 동안 살아 있어 다음 숫자 말(‘5000’)이 같은 기록을 또 고친다. 한 번 더 써 보고,
// 그래도 실패하면 그 오류를 돌려준다(답은 부르는 곳이 정한다).
async function closeKakaoEditSessionV229126(env, kakaoUserKey, payload) {
  try { await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null); return null; } catch (_) {}
  try { await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null); return null; } catch (err) { return err; }
}

// V22.9.126 FC-19(3·4차 검토): 정리에 실패해 남은 세션은 만료(5분)까지 숫자·짧은 말과 칸 이름으로 시작하는 기록 문장(‘메모지 2000원’)을 그 기록의 답으로
// 받아 새 기록은 5분 뒤로 권한다. 번호는 적지 않는다(창을 열 때의 번호라 날짜를 고치거나 앞 기록을 지우면 다른 기록을 가리킨다).
const KAKAO_EDIT_CLOSE_FAILED_LINE_V229126 = "⚠️ 5분 안에 숫자나 짧은 말을 보내면 수정 창에 열려 있던 기록이 바뀌거나 지워질 수 있어요(수정 창을 닫지 못했어요). 새 기록은 5분 뒤에 ‘커피 4500원’처럼 내용과 금액을 함께 보내 주세요.";
// V22.9.126 FC-19(4차 검토): 창의 기록이 지워졌거나 없으면 숫자·짧은 말은 저장되지 않고 ‘찾지 못했어요’ 를 받으며, ‘복구’ 는 창을 비켜 같은 id 로
// 되살려 창이 다시 그 기록을 고친다.
const KAKAO_EDIT_CLOSE_FAILED_GONE_LINE_V229126 = "⚠️ 5분 안에 이 기록을 되살린 뒤 숫자나 짧은 말을 보내면 그 기록이 바뀌거나 지워질 수 있어요(수정 창을 닫지 못했어요). 새 기록은 5분 뒤에 ‘커피 4500원’처럼 내용과 금액을 함께 보내 주세요.";
function kakaoEditCloseFailedLineV229126(stored, { goneEntryId = "", blockedHouseholdId = "" } = {}) {
  if (!stored?.entryNo || isSessionExpired(stored, Date.now())) return "";
  if (blockedHouseholdId && String(stored.householdId) === String(blockedHouseholdId)) return "";
  return goneEntryId && String(stored.entryId) === String(goneEntryId) ? KAKAO_EDIT_CLOSE_FAILED_GONE_LINE_V229126 : KAKAO_EDIT_CLOSE_FAILED_LINE_V229126;
}

// V22.9.148(Codex 6차 검토 — V148:C-64): 기록 줄(kakaoRowLabel·kakaoEditRecordLineV4 — 사용자가 정한 메모·결제수단·분류)이 든 답은 만든 곳이 관제 결과를
// 적는다(runtime/ops-telemetry.js markKakaoNluOutcomeV229148). 웹에서 고친 메모·분류에는 줄 바꿈이 들 수 있어(admin/transactions-households.js — 앞뒤 공백만
// 뺀다) 답 글을 줄마다 읽던 관제가 메모의 앞 줄(‘서버 오류 수리’)을 봇 말로 읽어 삭제 성공을 오류로 셌다. 적는 결과(kind)는 그 답을 중립 기록으로 만들어
// 관제가 글로 읽은 결과와 같다 — 검사가 기록 줄을 내는 곳마다 실제 바로답과 함께 대조한다. 답 글은 그대로다. 세션 답은 sendKakaoEditReplyV4 의 nlu 로 넘긴다.
function kakaoEditRowReplyV229148(env, kind, text, quickReplies = null) {
  markKakaoNluOutcomeV229148(env, kind, text);
  return kakaoText(text, quickReplies);
}

// V22.9.181: 이어 가려던 수정 창이 그사이 다른 말로 닫혔거나 바뀌었을 때의 답.
function kakaoEditWindowMovedReplyV229181(env) {
  return kakaoEditRowReplyV229148(env, "handled", "그사이 수정 창이 닫혔거나 바뀌었어요. 기록은 바꾸지 않았어요.\n이어서 고치려면 ‘오늘기록’에서 번호를 보고 다시 보내 주세요.", [["오늘기록", "오늘기록"]]);
}

// 5-2장: 최후 방어선 — 수정 플로우의 모든 응답은 예외 없이 이 함수로만 전송한다.
// 직전 봇 메시지와 동일하면 루프를 끊고 흔적(duplicate_reply_guard)을 남긴다.
// nlu: 기록 줄이 든 답의 관제 결과(위 kakaoEditRowReplyV229148). 같은 답이 거듭돼 다른 답으로 바뀌면 그 표시는 쓰이지 않는다(첫 줄이 없어진다).
// V22.9.165 K1: replies — 창을 이어 가는 답에 붙일 바로가기(분류 첫 걸음의 분류 이름 단추). 없으면 예전 그대로(고르기 단계만 두 단추).
async function sendKakaoEditReplyV4(env, ctx, session, reply, nextSession, { gone = false, blocked = false, userCancel = false, nlu = "", replies = null } = {}) {
  const { kakaoUserKey, payload } = ctx;
  if (nlu) markKakaoNluOutcomeV229148(env, nlu, reply);
  let finalReply = String(reply || "");
  let finalNext = nextSession || null;
  if (session && finalReply && finalReply === String(session.lastBotMsg || "")) {
    const guard = (Number(session.guardCount) || 0) + 1;
    if (guard >= 2) {
      // 가드조차 2회면 세션을 강제 폐기하고 탈출 안내
      finalReply = `😅 응답이 반복되어 ${session.entryNo}번 수정을 종료했어요.\n` +
        `다시 하려면: ${kakaoEditCommandHeadV229185(session)} ${session.rowType === "income" ? "수입자" : "지출자"} 엄마`;
      finalNext = null;
    } else {
      finalReply += `\n(같은 안내가 반복됐어요 — '취소'로 나가거나 '도움말'을 보내주세요)`;
      if (finalNext) finalNext.guardCount = guard;
    }
    await logKakaoEditTelemetryV4(env, payload, { userKey: kakaoUserKey, entryNo: session.entryNo, type: "duplicate_reply_guard" });
  }
  // V22.9.191: 번호로 연 답이 그 기록을 보여 줄 때만 본 번호로 기억한다(‘01번 커피 · …’·‘기록: 커피 · …’ 줄). 값을 다시 묻거나 어느 날인지만 묻는 답은 기록을 보여 주지 않는다.
  // 창을 적지 못해 다른 답으로 바뀌면(kakaoEditWindowMovedReplyV229181) 그 기록을 보이지 못한 것이다 — 답이 정해진 뒤에 부른다.
  const shownRow = ctx.shownRowV229191, shownInReply = !!shownRow && new RegExp(`^(?:기록: |${twoDigitSeq(shownRow.seq)}번 ).* · .*\\d원`, "m").test(finalReply);
  const markShown = () => { if (shownInReply) rememberKakaoShownRowsV229191(env, { payload, kakaoUserKey, household: { id: session?.householdId } }, [shownRow]); };
  if (finalNext) {
    finalNext.lastBotMsg = finalReply;
    finalNext.guardCount = Number(finalNext.guardCount) || 0;
  }
  // V22.9.126 FC-19: 끝내는 답의 세션 정리가 두 번 다 실패하면 오류 답 대신 그 답(바꾼 결과, 바꾸지 않은 이유)에 남은 세션의 위험을 한 줄 붙인다.
  // 오류 답이면 이미 바뀐 기록을 다시 고치게 되거나 이유가 사라진다. 사용자가 끝내 달라고 한 ‘취소’ 만 오류로 끝낸다 — 닫는 것이 그 말의 일이다.
  // 3차 검토: 이 요청이 읽은 저장 세션(ctx.stored, 만료된 것 포함)이 없으면 닫을 것이 없어 쓰지 않는다. 세션을 이어 가는 답은 예전처럼 저장 실패가 오류다(I6).
  if (!finalNext) {
    if (ctx.stored === null) { markShown(); clearKakaoEditSessionHintV229126(kakaoUserKey, payload); return kakaoText(finalReply, safeArray(replies).length ? replies : null); }
    const closeError = await closeKakaoEditSessionV229126(env, kakaoUserKey, payload);
    const line = closeError ? kakaoEditCloseFailedLineV229126(ctx.stored, { goneEntryId: gone ? session?.entryId : "", blockedHouseholdId: blocked ? session?.householdId : "" }) : "";
    if (line && userCancel) throw closeError;
    markShown();
    return kakaoText(line ? `${finalReply}\n${line}` : finalReply, safeArray(replies).length ? replies : null);
  }
  // V22.9.181(Codex 처음 검토 P1-03): 열린 창을 이어 가는 답(ctx.sessionStored)은 읽은 그 창이 그대로일 때만 다음 단계를 적는다. 그사이 닫혔거나 바뀌었으면 되살리지 않고 알린다 — 이어 가는
  // 답은 모두 묻는 말이라 기록은 그대로다. 새로 여는 창은 예전처럼 앞 창을 덮는다.
  if (ctx.sessionStored && ctx.stored) {
    if (!(await saveKakaoEditStepV229181(env, kakaoUserKey, payload, ctx.stored, finalNext))) return kakaoEditWindowMovedReplyV229181(env);
  } else await saveKakaoEditSessionV4(env, kakaoUserKey, payload, finalNext); // I6: 전송과 원자적 쌍
  markShown();
  return kakaoText(finalReply, finalNext.step === "choose_record_or_edit" ? [["선택한 기록 보기"], ["취소"]] : (Array.isArray(replies) && replies.length ? replies : null));
}

// 필드 → transactions 컬럼 반영. DB 검증(구성원 존재 등)은 여기서 최종 수행한다.
// guardedLease(V22.9.162 Codex 재검토 N4): 분류 단추 길이 쥔 가계부 잠금({ assertFresh }) — 있으면 쓰기는 읽은 분류·수정 시각 그대로일 때만 바꾸는 조건부 쓰기이고,
// 키워드 기억은 그 잠금을 넘겨받는다. guarded = 단추 글(낱말·분류·날짜 머리) — 조건부 쓰기가 0행이면 다시 읽은 기록으로 답한다.
async function applyKakaoEditFieldV4(env, { session, field, value, config, kakaoUserKey, moduleReply, role = "", sessionStored = false, holdWrite = false, guardedLease = null, guarded = null }) {
  const row = await getKakaoRowById(env, session.householdId, session.userId, kakaoUserKey, session.entryId);
  if (!row) {
    return { reply: `수정하려던 ${session.entryNo}번 기록을 찾지 못했어요.\n‘오늘기록’으로 번호를 다시 확인해 주세요.`, nextSession: null, gone: true };
  }
  const patch = {};
  let reply = moduleReply;
  if (field === "amount") {
    const amount = Number(String(value).replace(/[^\d]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) {
      // V22.9.169 K-1(Codex 처음 검토 P2): 예는 칸 이름을 붙인 꼴이다(금액 단계의 묻는 말과 같다).
      return {
        reply: `⚠️ 금액은 1 이상의 숫자로 보내주세요. 예: 금액 13000`,
        nextSession: { ...session, step: "awaiting_value", field: "amount", valueOptions: null, updatedAt: Date.now() },
      };
    }
    // N3·T11: 새 기록·웹 수정과 같은 20억 상한. 넘으면 바꾸지 않고 다시 묻는다.
    if (amount > MAX_TRANSACTION_AMOUNT) {
      return {
        reply: `⚠️ 금액이 너무 커서 바꾸지 않았어요.\n입력 금액: ${numberWithCommas(amount)}원\n최대 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원까지 기록할 수 있어요. 금액을 다시 보내 주세요.`,
        nextSession: { ...session, step: "awaiting_value", field: "amount", valueOptions: null, updatedAt: Date.now() },
      };
    }
    patch.amount = amount;
  } else if (field === "category") {
    // V22.9.76 카카오 감사 2: 다른 구분의 분류("수정 01번 분류 급여"를 지출 기록에)는 반영하지 않고 같은 구분 목록에서 다시 고르게 한다.
    const rowType = row.type === "income" ? "income" : "expense";
    const conflict = kakaoEditCategoryConflictV4(value, rowType, config);
    if (conflict) {
      const typeText = rowType === "income" ? "수입" : "지출";
      const options = safeArray(config.categoriesByType?.[rowType]).length ? safeArray(config.categoriesByType[rowType]) : [...KAKAO_EDIT_DEFAULT_CATEGORIES[rowType]];
      const head = `⚠️ ‘${String(value).trim()}’ 분류는 ${conflict === "income" ? "수입" : "지출"} 분류라서 ${typeText} 기록에 넣지 않았어요. 기록은 그대로예요.`;
      const count = (Number(session.repeatCount) || 0) + 1;
      if (count >= MAX_FAILS) {
        return { log: { type: "unrecognized_final", entryNo: session.entryNo, input: String(value) }, reply: `${head}\n${typeText} 분류로 한 줄로 보내면 바로 돼요:\n👉 ${kakaoEditCommandHeadV229185(session)} 분류 ${options[0]}`, nextSession: null };
      }
      return {
        log: { type: "unrecognized", entryNo: session.entryNo, input: String(value), attempt: count },
        reply: `${head}\n${typeText} 분류를 번호로 골라 주세요.\n${options.map((name, i) => `${i + 1}. ${name}`).join("  ")}`,
        nextSession: { ...session, rowType, step: "awaiting_value", field: "category", valueOptions: options, pendingField: null, pendingValue: null, repeatCount: count, updatedAt: Date.now() },
      };
    }
    patch.category = String(value).slice(0, 80);
  } else if (field === "method") {
    patch.payment_method = String(value).slice(0, 80);
  } else if (field === "content") {
    patch.memo = String(value).slice(0, 160);
  } else if (field === "type") {
    // V22.9.77 감사 K-4: 수입↔지출 구분 바꾸기. 예전에는 지우고 다시 기록해야 했다. 금액은 그대로(양수)이고, 분류는 새 구분에
    // 맞게 다시 정해 요약·예산이 새 구분으로 센다. 세션을 연 뒤 웹에서 이미 바뀌었으면 아무것도 바꾸지 않는다.
    const word = kakaoEditTypeValue(String(value || ""));
    const fromType = row.type === "income" ? "income" : "expense";
    const fromWord = fromType === "income" ? "수입" : "지출";
    if (!word) {
      return { reply: `⚠️ 구분은 ‘수입’이나 ‘지출’로 보내 주세요. 기록은 그대로예요.\n예: ${kakaoEditCommandHeadV229185(session)} 구분 ${fromType === "income" ? "지출" : "수입"}`, nextSession: null };
    }
    const toType = word === "수입" ? "income" : "expense";
    if (toType === fromType) {
      return { reply: `${session.entryNo}번은 이미 ${fromWord} 기록이에요. 바꾸지 않았어요.\n${kakaoEditRecordLineV4(row)}`, nextSession: null, nlu: "handled" };
    }
    patch.type = toType;
    patch.category = await kakaoEditTypeChangeCategoryV4(env, session.householdId, row, toType, config);
    const before = String(row.category || "").trim() || "-";
    reply = [
      `✅ ${session.entryNo}번 구분을 ${fromWord} → ${word}${josa(word, "으로로")} 바꿨어요.`,
      before === patch.category ? `분류: ${patch.category}(그대로)` : `분류: ${before} → ${patch.category}`,
    ].join("\n");
  } else if (field === "date") {
    // N4·D5: 풀리지 않는 날짜를 오늘로 바꾸지 않는다. 기록은 그대로 두고 다시 묻는다.
    const date = resolveKakaoEditDateV4(value);
    if (!date) {
      const count = (Number(session.repeatCount) || 0) + 1;
      if (count >= MAX_FAILS) {
        return { log: { type: "unrecognized_final", entryNo: session.entryNo, input: String(value) }, reply: `😅 날짜를 알아듣지 못해 ${session.entryNo}번 수정을 끝냈어요. 기록은 그대로예요.\n이렇게 보내면 바로 돼요:\n👉 ${kakaoEditCommandHeadV229185(session)} 날짜 7월 20일`, nextSession: null };
      }
      return {
        log: { type: "unrecognized", entryNo: session.entryNo, input: String(value), attempt: count },
        reply: `⚠️ '${value}'${josa(String(value), "을를")} 날짜로 알아듣지 못했어요. 기록은 그대로예요.\n날짜를 번호로 고르거나 직접 입력해 주세요.\n1. 오늘  2. 어제  3. 그제  (직접 입력 예: 7월 20일)`,
        nextSession: { ...session, step: "awaiting_value", field: "date", valueOptions: ["오늘", "어제", "그제"], pendingField: null, pendingValue: null, repeatCount: count, updatedAt: Date.now() },
      };
    }
    // V22.9.126 FC-12: 달 없이 쓴 ‘N일’ 이 아직 오지 않은 날로 풀리면 새 기록과 같은 판정·문장으로 다시 묻는다(예전에는 이번 달 앞날로 옮겼다).
    // 달을 쓴 날짜(‘12월 25일’·‘11/25’)와 ‘내일’ 은 예전처럼 바꾼다.
    const future = kakaoGuardFutureBareDayV229120(String(value || ""), [{ transaction_date: date }], formatDate(nowKstDate()));
    if (future) {
      const ask = kakaoEditFutureBareDayAskV229126(future);
      const count = (Number(session.repeatCount) || 0) + 1;
      if (count >= MAX_FAILS) {
        return { log: { type: "unrecognized_final", entryNo: session.entryNo, input: String(value) }, reply: `😅 ${session.entryNo}번 수정을 끝냈어요. 기록은 그대로예요.\n이렇게 보내면 바로 돼요:\n👉 ${kakaoEditCommandHeadV229185(session)} 날짜 ${ask.prevMonth}월 ${ask.prevDay}일`, nextSession: null };
      }
      return {
        log: { type: "unrecognized", entryNo: session.entryNo, input: String(value), attempt: count },
        reply: `${ask.text}\n(그만하려면: 취소)`,
        nextSession: { ...session, step: "awaiting_value", field: "date", valueOptions: null, pendingField: null, pendingValue: null, repeatCount: count, updatedAt: Date.now() },
      };
    }
    patch.transaction_date = date;
    reply = `✅ ${session.entryNo}번 날짜를 ${date}${josa(date, "으로로")} 변경했어요.`;
  } else if (field === "payer") {
    // T12: 웹(/my/update)과 같은 규칙 — 지출자는 소유자·관리자만 바꾼다.
    if (!canManageMyHousehold(role)) {
      return { reply: `${row.type === "income" ? "수입자" : "지출자"}는 가계부 소유자·관리자만 바꿀 수 있어요. 기록은 그대로예요.\n금액·분류·결제수단·내용·날짜는 바꿀 수 있어요.`, nextSession: null };
    }
    const options = safeArray(config.memberOptions);
    if (!options.length) {
      return { reply: `변경할 수 있는 구성원이 없어요. 먼저 웹에서 가계부 구성원을 초대해 주세요.`, nextSession: null };
    }
    const hit = options.find((m) => compact(m.label) === compact(String(value)));
    if (!hit) {
      // I2: 실패에는 메뉴 재출력 대신 구체 피드백 + 정확한 다음 행동(숫자 옵션)
      const count = (Number(session.repeatCount) || 0) + 1;
      if (count >= MAX_FAILS) {
        return {
          log: { type: "unrecognized_final", entryNo: session.entryNo, input: String(value) },
          reply:
            `😅 구성원 이름을 찾지 못해 ${session.entryNo}번 수정을 취소했어요.\n` +
            `아래 예시를 그대로 복사해 한 줄로 보내면 바로 돼요:\n` +
            `👉 ${kakaoEditCommandHeadV229185(session)} ${row.type === "income" ? "수입자" : "지출자"} ${options[0].label}\n` +
            `👉 ${kakaoEditCommandHeadV229185(session)} 금액 13000`,
          nextSession: null,
        };
      }
      return {
        log: { type: "unrecognized", entryNo: session.entryNo, input: String(value), attempt: count },
        reply:
          `⚠️ '${value}'${josa(String(value), "을를")} 구성원 목록에서 찾지 못했어요.\n` +
          `번호로 골라주세요.\n${options.map((m, i) => `${i + 1}. ${m.label}`).join("  ")}`,
        nextSession: { ...session, step: "awaiting_value", field: "payer", valueOptions: options.map((m) => m.label), pendingField: null, pendingValue: null, repeatCount: count, updatedAt: Date.now() },
      };
    }
    patch.user_id = hit.user_id;
  } else {
    return { reply: moduleReply, nextSession: null };
  }
  // V22.9.131: 값 확인을 모두 지나 이제 기록을 쓴다. 열린 창에 온 새 기록 꼴의 말이면(holdWrite) 쓰지 않고 돌려보낸다 — 부른 쪽이 두 길 안내로 끝낸다.
  if (holdWrite) return { held: true };
  // V22.9.181 R2: 창을 열 때 본 일곱 칸과 고친 시각을 모두 견준다(edit-session-v4.js kakaoEditSeenStateV229181 — 예전에는 금액과 고친 시각만).
  const seen = kakaoEditSeenStateV229181(session, row);
  if (seen !== "same") {
    // V22.9.179(답 줄이기 설계서 4-0·6절 F7): 기록 줄을 제 줄로 뗀다 — 문장 속에 끼어 있으면 단톡방 변환이 줄 전체를 사용자 글로 읽어 ‘선택한 기록 보기’ 에 봇 부르기를
    // 붙이지 못했다(새 꼴에서는 메모 속 따옴표 말에 붙을 수도 있다).
    const head = seen === "changed" ? "그사이 기록이 바뀌었어요." : KAKAO_EDIT_SEEN_UNKNOWN_V229181;
    return { reply: head + " 지금 기록:\n" + kakaoRowLabel(row, session.entryNo) + "\n이 기록을 고치려면 ‘선택한 기록 보기’를 보내 주세요.", nextSession: { ...session, step: "choose_record_or_edit", updatedAt: Date.now() }, nlu: "handled" };
  }
  try {
    // V22.9.104 J-9(Codex 검토 V102): 구성원(소유자·관리자 아님)이 카카오 기록 표시(source_user_key) 없는 기록(웹에서 만든 내 기록 — 지출자로 내 기록을
    // 가린다)을 고칠 때, 위에서 읽은 뒤 관리자가 지출자를 바꾸면 예전에는 조건 없는 감사 RPC 가 이제 남의 기록이 된 행에 저장했다. 이제는 웹 수정과 같은
    // 조건부 저장(바꾸는 칸의 읽은 값 + ‘지출자 = 나’)이고, 0행이면 바꾸지 않고 충돌로 답한다. 감사 한 줄은 답장 뒤로 미룬다(답 전 DB 요청 수는 감사 RPC 때와 같다).
    // 카카오로 쓴 기록(source_user_key 있음)은 지출자가 바뀌어도 쓴 사람의 기록이라(isKakaoRowOwnedByRequesterV2254) 예전 그대로다. 소유자·관리자도 그대로다.
    // V22.9.135 N-2: 구성원도 다른 사람의 기록을 고친다. 조건은 ‘지출자 = 나’ 가 아니라 ‘지출자 = 방금 읽은 사람’(그사이 지출자가 바뀌지 않았다)이다 —
    // 남의 기록이 늘 충돌로 거절되지 않게 하고, 읽은 뒤 바뀐 기록에 덮어쓰지 않는 것은 그대로 둔다.
    // V22.9.162(Codex 재검토 N4): 분류 단추 길(guardedLease)도 조건부 쓰기다 — 읽은 분류(기타지출)·수정 시각·지출자 그대로일 때만 바꾼다.
    if (sessionStored || guardedLease || (!canManageMyHousehold(role) && !String(row.source_user_key || "").trim())) {
      if (guardedLease) guardedLease.assertFresh();
      const outcome = await updateTransactionIfUnchangedV22994(env, session.entryId, patch, row, {
        householdId: session.householdId, actorUserId: session.userId, actorKind: KAKAO_AUDIT_ACTOR_KIND, path: "/skill", requireUserId: String(row.user_id || ""), strictExpected: sessionStored || !!guardedLease,
        auditRunner: (job) => deferKakaoAfterReply(env, job, { cost: 1, critical: true }),
      });
      if (outcome.status === "missing") return { reply: `수정하려던 ${session.entryNo}번 기록을 찾지 못했어요.\n‘오늘기록’으로 번호를 다시 확인해 주세요.`, nextSession: null, gone: true };
      if (outcome.status !== "updated") {
        rememberOpsEvent({ kind: "record_edit_conflict", severity: "info", path: "/skill", method: "POST", detail: outcome.status === "spender_changed" ? "kakao_edit_spender_changed" : "kakao_edit_changed" });
        if (guardedLease && outcome.row) return kakaoGuardedCategoryChangedResultV229162(outcome.row, session.entryNo, guarded);
        if (sessionStored && outcome.row) return { reply: "그사이 기록이 바뀌었어요. 지금 기록:\n" + kakaoRowLabel(outcome.row, session.entryNo) + "\n최신 내용을 보려면 ‘선택한 기록 보기’를 눌러 주세요.", nextSession: { ...session, step: "choose_record_or_edit", updatedAt: Date.now() }, nlu: "handled" };
        return { reply: kakaoEditConflictTextV229104(session.entryNo, row, outcome.status), nextSession: null };
      }
    } else {
      // 행은 이미 이 가계부에서 찾았다. householdId 를 넘기면 RPC 전 행 조회 한 번이 빠진다.
      // V22.9.37 감사 NEW-9: 웹 수정처럼 행위자(요청한 사용자)와 종류를 감사 기록에 남긴다. 예전에는 행위자 없는 system 이었다.
      await carrySettledMarkV229173(env, { householdId: session.householdId, id: session.entryId, from: row.transaction_date, to: patch.transaction_date }); // V22.9.173: 다른 달로 옮길 때 정산 표시도
      await updateTransaction(env, session.entryId, patch, { householdId: session.householdId, actorUserId: session.userId, actorKind: KAKAO_AUDIT_ACTOR_KIND });
    }
  } catch (err) {
    // T2: 결과를 모르면 다시 보내라고 하지 않는다. 날짜 수정은 번호를 옮겨, 다시 보내면 다른 기록이 바뀐다.
    if (isUncertainStorageWrite(err)) {
      return { reply: `수정 결과를 확인하지 못했어요.\n같은 명령을 다시 보내기 전에 ‘${kakaoEditDayPrefixV4(row.transaction_date) || "오늘 "}기록 보기’로 바뀌었는지 먼저 확인해 주세요.`, nextSession: null };
    }
    // V22.9.119 O-1: 날짜·금액·구분을 바꾸면 그 날짜에 같은 문장·같은 금액의 내 카카오 기록이 둘이 되어 운영 DB 의 유니크 인덱스가 거절했다
    // (‘수정 01번 날짜 어제’ 처럼 전날 같은 문장이 있을 때). 기록은 그대로이고 다시 보내도 같으므로 ‘잠시 후 다시’ 라고 하지 않는다.
    if (isKakaoRequestUniqueConflictV229119(err)) {
      rememberOpsEvent({ kind: "kakao_same_text_exists", severity: "info", path: "/skill", method: "POST", detail: `edit:${field}` });
      return { reply: kakaoEditSameTextTextV229119(session.entryNo, row, patch, { today: env?.__AB_KAKAO_REQUEST?.todayV229120 || "" }), nextSession: null };
    }
    // V22.9.80 T-12: 환불과 연결된 기록은 연결 보호 트리거가 막는다. 다시 보내도 같으므로 이유와 풀 곳을 알린다.
    const lockedReason = refundLinkLockedReason(err);
    if (lockedReason) return { reply: refundLinkLockedKakaoText(session.entryNo, lockedReason), nextSession: null };
    return { reply: `${session.entryNo}번 기록을 바꾸지 못했어요. 기록은 그대로예요.\n잠시 후 다시 보내 주세요.`, nextSession: null };
  }
  // V22.9.135 N-2: 다른 사람의 기록을 고쳤으면 기록 줄 끝에 그 기록의 지출자(수입자) 이름을 붙인다(지출자를 바꾼 답은 이미 그 이름을 말한다).
  const changed = { ...row, ...patch };
  const ownerSuffix = field !== "payer" && String(changed.user_id || "") !== String(session.userId || "") ? kakaoRowOwnerSuffixV229135(changed, config?.personNames) : "";
  // V22.9.162 ③: 지출 기록의 분류를 실제로 바꿨으면(같은 분류로 다시 고른 것은 아님) 메모의 낱말 하나를 그 분류의 키워드로 기억한다 — 다음 같은 말이 그 분류로 저장된다.
  // 여기까지 온 사람은 이 기록을 고칠 수 있는 사람이다(‘기록만’ 구성원·조회 전용은 processKakaoEditResultV4 가 앞에서 막는다). 기억하지 못하면 분류 바꾸기만 하고 줄이 없다.
  const rememberLine = field === "category" && changed.type !== "income" && String(row.category || "") !== String(patch.category || "")
    ? await rememberKakaoCategoryWordV229162(env, { householdId: session.householdId, row: changed, category: patch.category, config, held: guardedLease }) : "";
  // V22.9.185 N23: 다른 날로 옮기면 두 날의 번호가 모두 바뀐다(지운 것처럼 복구 목록에 남지 않아 다음 번호 말에서 되물을 수 없다) — 옮긴 답이 알린다.
  const movedLine = patch.transaction_date && patch.transaction_date !== row.transaction_date ? `\n번호가 바뀌었어요. 다음 번호는 ‘${kakaoEditDayPrefixV4(row.transaction_date) || "오늘"}기록’에서 확인해 주세요.` : "";
  // V22.9.186 K4: 금액은 ‘복구’ 로 되돌릴 수 없다 — 번호 없이 고친 답(방금 …)에는 바꾸기 전 금액을 남긴다(다른 기록을 고쳤을 때 알아채고 다시 적을 수 있게).
  const beforeLine = field === "amount" && session.latestV229186 && Number(row.amount) !== Number(patch.amount) ? `\n바꾸기 전 금액: ${numberWithCommas(row.amount)}원` : "";
  // V22.9.191: 답에 보인 고친 뒤의 금액으로 기억한다(고치기 전 금액을 기억하면 ‘02번 6000원 삭제’ 가 같은 금액의 다른 기록을 지웠다). 다른 날로 옮겼으면 앞서 본 날의 번호로 둔다 — 다음 번호 말에서 묻는다.
  return { reply: `${reply}\n${kakaoEditRecordLineV4(changed)}${ownerSuffix}${beforeLine}${rememberLine ? `\n${rememberLine}` : ""}${movedLine}`, nextSession: null, nlu: "handled", shownRow: movedLine ? row : changed };
}

// V22.9.162 ③: 고친 분류 기억하기. 메모에서 정확히 한 낱말이 남을 때만(kakaoKeywordCandidateV229162) 그 가계부의 지출 키워드에 더한다(rememberCategoryKeywordV229162 —
// 잠금 1·가계부 확인 1·분류 표 0~1·설정 읽기 1·쓰기 0~1·풀기 1 — 분류 단추는 이미 쥔 잠금 안이라 분류 표 0~1·설정 읽기 1·쓰기 0~1). 남은 요청 DB 호출이 그만큼 없으면 하지 않는다.
// Codex 처음 검토(P1): 쓸 상태로 저장 길의 분류기(applyUserSettingsToParsedTransactions — 카카오 저장·웹 입력이 쓰는 것)를 그 낱말에 돌려 바꾼 분류가 나올 때만
// 쓰고 ‘… 키워드로 기억했어요’ 줄을 붙인다(아니면 쓰지도 줄을 붙이지도 않는다 — "shadowed").
const KAKAO_KEYWORD_FULL_LINE_V229162 = "키워드가 가득 차 기억하지 못했어요. 웹 ‘분류·키워드’ 에서 정리해 주세요.";
function kakaoKeywordClassifyV229162(rows = [], word = "") {
  // V22.9.166 Codex 재검토(12-09) ⑭: 저장 길과 같게 앞 판 차례의 분류도 함께 넘긴다(category_before).
  const [category, before] = inferCategoryPairV229166(word, "expense", word);
  const parsed = { type: "expense", raw_text: word, memo: word, category: category || "기타지출", payment_method: "", ...(before && before !== category ? { category_before: before } : {}) };
  return String(applyUserSettingsToParsedTransactions([parsed], rows, [])[0]?.category || "");
}
// held(V22.9.162 Codex 재검토 N4): 부르는 쪽이 이미 쥔 그 가계부 잠금({ assertFresh }) — 넘기면 기억은 잠금을 다시 잡지 않는다(잡기·가계부 확인·풀기 셋이 빠져
// 남은 호출이 4개면 된다). Codex 재검토(N10 P3): 기억한 줄은 앞날을 말하지 않고 한 일만 적는다(‘…를 외식 키워드로 기억했어요’).
async function rememberKakaoCategoryWordV229162(env, { householdId = "", row = {}, category = "", config = {}, held = null } = {}) {
  const word = kakaoKeywordCandidateV229162(row?.memo || "", { methods: config?.keywordMethods || config?.methods || [], category });
  if (!word || !householdId || !hasDatabaseRoom(env, held ? 4 : 7)) return "";
  const outcome = await rememberCategoryKeywordV229162(env, householdId, word, category, { classify: kakaoKeywordClassifyV229162, held });
  if (outcome?.status === "remembered") {
    return `‘${outcome.word}’${josa(outcome.word, "을를")} ${category} 키워드로 기억했어요. 웹 ‘분류·키워드’ 에서 바꿀 수 있어요.`;
  }
  if (outcome?.status === "full") return KAKAO_KEYWORD_FULL_LINE_V229162;
  if (outcome?.status === "failed") rememberOpsEvent({ kind: "kakao_keyword_remember_failed", severity: "warn", path: "/skill", method: "POST", detail: String(outcome.error || "").slice(0, 120) });
  return "";
}

// V22.9.126 FC-12: 새 기록의 ‘future’ 안내(request-guards.js kakaoRecordGuardV229120)와 같은 두 문장. 예시는 고치는 값(날짜)만 적는다 —
// 새 기록 예시(‘… 미용실 30000원’)를 그대로 보내면 고치기가 아니라 새 기록이 된다. 지난달에 없는 날은 그달 마지막 날로 적는다.
function kakaoEditFutureBareDayAskV229126(future = {}) {
  const prevMonth = future.month === 1 ? 12 : future.month - 1;
  const prevDay = Math.min(future.day, new Date(Date.UTC(future.year, future.month - 1, 0)).getUTCDate());
  const text = `‘${future.day}일’이 이번 달 ${future.day}일(${future.month}월 ${future.day}일, 아직 오지 않은 날)로 읽혀서 저장하지 않았어요.\n지난달이면 달을 붙여 다시 보내 주세요.\n${prevMonth}월 ${prevDay}일\n앞으로 낼 돈을 미리 적는 거면 ‘${future.month}월 ${future.day}일’처럼 보내 주세요.`;
  return { prevMonth, prevDay, text };
}

// V22.9.162(Codex 재검토 N4·N8): 분류 단추 길의 잠금을 잡지 못했을 때(같은 가계부의 다른 단추·키워드 기억·방 연결이 쥔 동안 — 몇 초 안에 풀린다)와 사용자 분류를
// 읽지 못했을 때의 답. 둘 다 아무것도 바꾸지 않았다.
const KAKAO_GUARDED_CATEGORY_BUSY_V229162 = "같은 가계부의 다른 변경을 처리하는 중이라 분류를 바꾸지 않았어요. 잠시 후 단추를 다시 눌러 주세요.";
const KAKAO_GUARDED_CATEGORY_UNKNOWN_V229162 = "가계부 분류 목록을 확인하지 못해 분류를 바꾸지 않았어요. 잠시 후 단추를 다시 눌러 주세요.";
// V22.9.171(Codex 재검토 P2): 일반 번호 수정 창은 단추가 없는 창이라 같은 실패를 번호·이름으로 다시 보내라고 알린다.
const KAKAO_EDIT_WINDOW_CATEGORY_UNKNOWN_V229171 = "가계부 분류 목록을 확인하지 못해 분류를 바꾸지 않았어요. 잠시 후 번호나 분류 이름을 다시 보내 주세요.\n(그만하려면: 취소)";
// V22.9.171(Codex 재검토 P1-C): 일반 번호 수정 창의 분류 값을 지금 고를 수 있는지 — 지출 = 분류 단추 길과 같은 판정(기타·기타지출은 늘 받는다), 수입 = 이 말 때 읽은 수입
// 목록·목록 밖 수입 이름(기타·기타수입은 늘 받는다). true · false · "unknown"(사용자 분류를 읽지 못함). 예전에는 ‘기타’ 로 시작하는 이름을 모두 받아 지운 ‘기타장비’ 를 골랐다.
function kakaoEditWindowCategorySelectableV229171(value = "", rowType = "expense", config = {}) {
  const name = String(value || "").trim();
  if (rowType === "income") {
    if (["기타", "기타수입"].includes(name)) return true;
    if (safeArray(config.categoriesByType?.income).includes(name) || safeArray(config.extraCategoriesV229165).includes(name)) return true;
    return config.categoriesReadFailed ? "unknown" : false;
  }
  if (["기타", "기타지출"].includes(name)) return true;
  return kakaoGuardedCategorySelectableV229162(name, config);
}
// V22.9.163(Codex 처음 검토 P1-3): 분류 단추를 닮았지만 받는 꼴이 아닌 말의 답 첫 줄(아무것도 바꾸지 않았다).
const KAKAO_CATEGORY_BUTTON_LIKE_TEXT_V229163 = "분류를 바꾸는 단추의 글과 달라 아무것도 바꾸지 않았어요.";
// 잠금 안의 조건부 쓰기가 0행이었다(그사이 웹에서 분류·메모·지출자가 바뀜). 다시 읽은 기록으로 답한다 — 이미 다른 분류면 단추 길의 같은 답, 아니면 번호를 다시 보게 한다.
function kakaoGuardedCategoryChangedResultV229162(fresh = {}, entryNo = "", guarded = {}) {
  const prefix = String(guarded?.prefix || "");
  if (String(fresh?.category || "") === String(guarded?.category || "")) {
    return { reply: [kakaoRowLabel(fresh, entryNo), `이미 ‘${guarded.category}’ 분류예요. 아무것도 바꾸지 않았어요.`].join("\n"), nextSession: null, nlu: "handled" };
  }
  if (String(fresh?.category || "") !== "기타지출") {
    return { reply: [kakaoRowLabel(fresh, entryNo), `지금 ‘${fresh.category}’ 분류라 바꾸지 않았어요. 바꾸려면 ‘${prefix ? `${prefix} ` : ""}수정 ${entryNo}번 분류 ${guarded.category}’ 라고 보내 주세요.`].join("\n"), nextSession: null, nlu: "edit_target_changed" };
  }
  return { reply: [kakaoRowLabel(fresh, entryNo), `그사이 기록이 바뀌어 분류를 바꾸지 않았어요. ${prefix ? `‘${prefix} 기록 보기’` : "‘오늘기록’"} 에서 확인해 주세요.`].join("\n"), nextSession: null, nlu: "edit_target_changed" };
}

// V22.9.181 R2: 앞 판에서 연 창에 견줄 값이 없을 때(배포 뒤 5분 동안만) — 바뀌었는지 모르므로 고치거나 지우지 않고 지금 기록을 다시 보인다.
const KAKAO_EDIT_SEEN_UNKNOWN_V229181 = "기록을 다시 확인해 주세요. 아무것도 바꾸지 않았어요.";
// V22.9.104 J-9: 고치려던 사이 다른 사람이 이 기록을 먼저 바꿨다(지출자 바뀜은 spender_changed). 아무것도 바꾸지 않았다. 답 글에 주소는 넣지 않는다.
// V22.9.135 N-2: 구성원도 다른 사람의 기록을 고치므로 지출자가 바뀐 것은 ‘내 기록이 아니라서’ 가 아니라 그사이 기록이 바뀐 것이다. 지금 기록을 보라고 한다.
function kakaoEditConflictTextV229104(entryNo = "", row = {}, status = "changed") {
  const look = `‘${kakaoEditDayPrefixV4(row.transaction_date) || "오늘 "}기록 보기’로 지금 기록을 확인해 주세요.`;
  if (status === "spender_changed") return `다른 사람이 ${entryNo}번 기록을 먼저 바꿔서 수정하지 않았어요.\n그 사이 ${row.type === "income" ? "수입자" : "지출자"}가 바뀌었어요. ${look}`;
  return `다른 사람이 ${entryNo}번 기록을 먼저 바꿔서 수정하지 않았어요.\n${look}`;
}

// 3장 표: handleEditMessage 반환 action별 Worker 처리. 다른 해석 금지.
async function processKakaoEditResultV4(env, ctx, session, result, config) {
  const { kakaoUserKey, payload } = ctx;
  if (result?.log) {
    await logKakaoEditTelemetryV4(env, payload, {
      userKey: kakaoUserKey,
      entryNo: result.log.entryNo || session.entryNo,
      input: result.log.input || "",
      attempt: result.log.attempt || 0,
      type: result.log.type || "unrecognized",
    });
  }
  let currentRole = "";
  if (["apply", "delete"].includes(String(result?.action || ""))) {
    // V22.9.81 U-4: 역할 조회가 실패하면 ‘현재 권한으로는 수정·삭제할 수 없어요’라고 하지 않는다(권한이 있는 사람에게 없다고 말하고 세션을 닫았다).
    // 확인하지 못했다고 알리고 기록은 바꾸지 않는다. 열려 있던 세션은 그대로 두어 같은 답을 다시 보내면 이어지고, 한 줄 명령은 세션을 새로 열지 않는다.
    if (ctx.sessionStored) {
      const room = getKakaoBotGroupKey(payload);
      const currentId = room ? (await getLinkedKakaoGroupHousehold(env, room))?.id : await getKakaoSelectedHouseholdId(env, session.userId);
      if (currentId !== session.householdId) return sendKakaoEditReplyV4(env, ctx, session, "현재 가계부가 바뀌었어요. 기록을 바꾸지 않았어요. ‘오늘기록’에서 다시 골라 주세요.", null);
    }
    const lookup = await readHouseholdRoleOrFailure(env, session.userId, session.householdId, { path: "/skill" });
    if (lookup.failed) return sendKakaoEditReplyV4(env, ctx, session, KAKAO_ROLE_CHECK_FAILED_TEXT, ctx.sessionStored ? { ...session, updatedAt: Date.now() } : null);
    currentRole = lookup.role;
    // V22.9.126 FC-19(3차 검토): blocked — 이 가계부에서 기록을 바꿀 수 없다고 정해졌다(남은 세션도 바꾸지 못하므로 정리 실패 줄을 붙이지 않는다).
    if (!canWriteMyHousehold(currentRole)) {
      return sendKakaoEditReplyV4(env, ctx, session, "현재 가계부 권한으로는 기록을 수정하거나 삭제할 수 없어요. 가계부 관리자에게 권한을 확인한 뒤 ‘오늘기록’부터 다시 시작해 주세요.", null, { blocked: true });
    }
    // V22.9.43: 세션을 연 뒤 소유자가 구성원 권한을 ‘기록만’으로 바꿨어도 반영 직전에 다시 본다.
    const refusal = await kakaoRecordChangeRefusalTextV4(env, { id: session.householdId, name: session.householdName }, currentRole);
    if (refusal) return sendKakaoEditReplyV4(env, ctx, session, refusal, null, { blocked: refusal !== KAKAO_RECORD_CHANGE_POLICY_UNKNOWN_TEXT_V229126 });
  }
  if (result?.action === "apply") {
    const applied = await applyKakaoEditFieldV4(env, { session, field: result.field, value: result.value, config, kakaoUserKey, moduleReply: result.reply, role: currentRole, sessionStored: !!ctx.sessionStored, holdWrite: !!ctx.ambiguousRecord, guardedLease: ctx.guardedLeaseV229162 || null, guarded: ctx.guardedV229162 || null });
    // V22.9.131: 열린 창에 온 새 기록 꼴의 말이 값 확인까지 지나 이 기록을 바꾸게 됐다 — 바꾸지 않고 두 길 안내(ctx.ambiguousRecord)로 끝낸다.
    if (applied.held) return processKakaoEditResultV4(env, { ...ctx, ambiguousRecord: null }, session, ctx.ambiguousRecord(), config);
    if (applied.log) {
      await logKakaoEditTelemetryV4(env, payload, { userKey: kakaoUserKey, entryNo: applied.log.entryNo || session.entryNo, input: applied.log.input || "", attempt: applied.log.attempt || 0, type: applied.log.type });
    }
    return sendKakaoEditReplyV4(env, applied.shownRow ? { ...ctx, shownRowV229191: { item: applied.shownRow, seq: Number(session.entryNo) || 0 } } : ctx, session, applied.reply, applied.nextSession || null, { gone: !!applied.gone, nlu: applied.nlu });
  }
  if (result?.action === "delete") {
    const row = await getKakaoRowById(env, session.householdId, session.userId, kakaoUserKey, session.entryId);
    if (!row) {
      return sendKakaoEditReplyV4(env, ctx, session, `삭제하려던 ${session.entryNo}번 기록을 찾지 못했어요.\n‘오늘기록’으로 번호를 다시 확인해 주세요.`, null, { gone: true });
    }
    if (ctx.ambiguousRecord) return processKakaoEditResultV4(env, { ...ctx, ambiguousRecord: null }, session, ctx.ambiguousRecord(), config); // V22.9.131: 위와 같다(지우지 않는다)
    const seq = Number(session.entryNo) || 0;
    // V22.9.181 R2(A5-04·A7-11): 창을 연 뒤 남이 바꾼 기록은 지우지 않는다. 여기서 견준 뒤 지우기 직전에 바뀐 것은 조건부 삭제 함수가 막는다(일곱 칸).
    const seen = kakaoEditSeenStateV229181(session, row);
    if (seen !== "same") {
      const head = seen === "changed" ? "기록이 바뀌어 삭제하지 않았어요." : KAKAO_EDIT_SEEN_UNKNOWN_V229181;
      return sendKakaoEditReplyV4(env, ctx, session, head + " 지금 기록:\n" + kakaoRowLabel(row, session.entryNo) + "\n지우려면 ‘선택한 기록 보기’로 다시 확인해 주세요.", { ...session, step: "choose_record_or_edit", updatedAt: Date.now() }, { nlu: "handled" });
    }
    let deleted = null;
    try {
      deleted = await deleteKakaoRowWithUndoV4(env, { kakaoUserKey, payload, householdId: session.householdId, householdName: session.householdName || "", userId: session.userId, role: currentRole, onlyUnchanged: true, untoldV229194: true }, row, seq); // 이 답은 그 번호를 이어받은 기록을 알리지 않는다
    } catch (err) {
      if (err?.kakaoDeleteConflict) return sendKakaoEditReplyV4(env, ctx, session, "기록이 바뀌어 삭제하지 않았어요. ‘선택한 기록 보기’로 다시 확인해 주세요.", { ...session, step: "choose_record_or_edit", updatedAt: Date.now() }, { nlu: "handled" });
      const failed = kakaoEditDeleteFailedReplyV229148(err, row, seq); // 관제 결과는 갈래마다(V148:C-73)
      return sendKakaoEditReplyV4(env, ctx, session, failed.reply, null, { nlu: failed.nlu });
    }
    rememberKakaoShownDeletedV229191(kakaoShownTalkV229191(env, { payload, kakaoUserKey, household: { id: session.householdId } }), row.transaction_date, seq, row); // V22.9.191
    // V22.9.80 T-13: 환불 연결이 함께 풀렸으면(플래그가 켜진 경우만 버퍼에 칸이 있다) 그 사실을 답장에 붙인다.
    // V22.9.135 N-2: 다른 사람의 기록이면 그 기록의 지출자 이름을 붙인다(수정 창이 이미 읽은 이름표 — 읽기가 늘지 않는다).
    const ownerSuffix = String(row.user_id || "") !== String(session.userId || "") ? kakaoRowOwnerSuffixV229135(row, config?.personNames) : "";
    return sendKakaoEditReplyV4(env, ctx, session, kakaoEditDeletedTextV4(row, seq, deleted?.refund_links, ownerSuffix), null, { gone: true, nlu: "handled" });
  }
  // ask_value / confirm / reprompt / cancel — 모듈의 reply와 nextSession을 그대로 따른다.
  return sendKakaoEditReplyV4(env, ctx, session, result?.reply || "", result?.nextSession || (ctx.sessionStored && result?.keepOpen) || null, { userCancel: !!result?.userCancel, nlu: result?.nlu, replies: result?.replies || null });
}

// V22.9.94 C-1: 열린 수정 세션에 온 ‘5000원 아니야’·‘5000원 아니요’·‘오천원이 아닌데’ 는 바꿀 값도 새 기록도 아니다. 예전에는 금액과
// 낱말이 있는 강한 입력이라 세션을 끝내고 5,000원 지출을 새로 저장했다(직접·방 모두, 고치던 4,500원은 그대로). 금액 하나 뒤에 부정
// 끝맺음만 온 꼴일 때만 이렇게 읽는다. ‘5000원 아니고 6000원’ 처럼 값이 둘인 말과 다른 꼴은 예전 길 그대로다(상태 기계가 다시 묻는다).
// 세션이 없거나 끝난 뒤의 같은 말은 이 판정에 오지 않는다(운영 동작 그대로).
// 끝맺음은 ‘아니다’ 의 말끝만 받는다(아냐·아니라고·아니었어 …). 묻는 말(‘아닌가요’)·조건(‘아니면’)·다른 낱말(‘틀렸어’·‘안 냈어’)은 예전 길이다.
const KAKAO_EDIT_NEGATED_AMOUNT_V22994 = new RegExp(String.raw`^(?:${KAKAO_EDIT_AMOUNT_V4}|[일이삼사오육칠팔구십백천만억]+[십백천만억])\s*(?:이|가|은|는)?\s*(?:아니(?:야|요|오|고|라|에요|예요|에여|예여|지요?|잖아요?|라고요?|라니까요?|거든요?|[었였]어요?)?|아냐|아녜요|아닌데요?|아닙니다|아님)\s*[?？!.~]*$`);

function isKakaoEditNegatedAmountV22994(text = "") {
  return KAKAO_EDIT_NEGATED_AMOUNT_V22994.test(normalizeText(text));
}

// 아무것도 바꾸지 않고 다시 묻는다. 값을 묻던 중이면 그 칸을, 메뉴·확인 단계면 무엇을 바꿀지 묻는다.
// 상태 기계의 실패와 같게 센다(세 번째면 세션을 끝낸다. 대화 턴 상한도 같다).
function kakaoEditNegatedAmountResultV22994(session = {}, utterance = "", config = {}, now = Date.now()) {
  const repeatCount = (Number(session.repeatCount) || 0) + 1;
  const totalTurns = (Number(session.totalTurns) || 0) + 1;
  const log = { type: repeatCount >= MAX_FAILS ? "unrecognized_final" : "unrecognized", entryNo: session.entryNo, input: String(utterance || "").slice(0, 80), attempt: repeatCount };
  if (repeatCount >= MAX_FAILS || totalTurns > MAX_TOTAL_TURNS) {
    return { action: "cancel", log, nextSession: null, reply: `😅 ${session.entryNo}번 수정을 끝냈어요. 기록은 그대로예요.\n다시 하려면 한 줄로 보내 주세요:\n👉 ${kakaoEditCommandHeadV229185(session)} 금액 13000` };
  }
  const asking = session.step === "awaiting_value" && !!session.field;
  const prompt = asking ? buildValuePrompt(session.field, { ...config, rowType: config.rowType || session.rowType }) : null;
  return {
    action: "reprompt",
    log,
    reply: `⚠️ 아니라고 하셔서 바꾸지 않았어요. 기록은 그대로예요.\n✏️ ${prompt ? prompt.prompt : "무엇을 바꿀까요? 번호(1~8)나 ‘금액 13000’처럼 보내 주세요."}\n(그만하려면: 취소)`,
    nextSession: { ...session, step: asking ? "awaiting_value" : "awaiting_field", ...(prompt ? { valueOptions: prompt.options } : {}), pendingField: null, pendingValue: null, repeatCount, totalTurns, updatedAt: now },
  };
}

// V22.9.131: 열린 수정 창에 온 새 기록 꼴의 말이 이 기록을 바꾸게 되는가 — 상태 기계가 낸 답(result)을 보고 정한다.
//  - 값을 묻거나 다시 묻거나 ‘네/아니오’ 로 확인하는 답은 아무것도 바꾸지 않는다 → 이 판 전 그대로 내보낸다(창도 열려 있다). 독립 검토 3: 3차 수정까지는 이런
//    말에도 두 길 안내를 내고 창을 닫아, 이어 보낸 ‘1번 13000원으로’ 가 01번을 고치고 ‘13000’ 이 새 기록이 됐다(창이 열려 있으면 이 기록의 답으로 다뤄지던 말이다).
//  - 그 기록을 고치거나 지우는 답(apply·delete)이 ‘바꾸게 되는 말’ 의 후보다. 그 답도 값 확인(날짜 풀기·구성원 찾기·분류의 구분·권한)에서 거절되면 이 판 전처럼
//    그 자리에서 다시 묻는다 — 두 길 안내는 값 확인을 모두 지나 기록을 쓰기 직전(applyKakaoEditFieldV4 의 holdWrite)에 낸다.
//  - 분류·결제수단 값에 금액 낱말이 들어 상태 기계가 거절한 답(moneyInValue)은 이 판 전에는 그대로 썼다 — 새 기록 꼴의 말이면 두 길 안내를 낸다.
//  - ‘금액 칸 + 금액 하나’ 뿐인 답은 고치는 말이라 뺀다: 첫 낱말이 금액 칸 이름 그대로(금액·가격·얼마·액수)이거나 거기에 고치는 말이나 칸을 가리키는 말(변경·수정·정정·란·칸·부분)·조사나 끝말
//    (은·만·요·이요·은요·을요·이에요·입니다·이야·으로 … 셋까지 — ‘금액만으로는’)·문장부호가 붙었거나 메뉴 1번(‘1’·‘1번’)이고, 상태 기계가 금액을 고친다고 읽었을 때다.
//    ‘금액만 13000원으로요’·‘금액변경 5만원’·‘금액이요 13000원’·‘1번 13000원으로 좀’ 은 고치는 말, ‘가격표 3000원’·‘금액권 5만원’·‘금액대 5만원’ 은 아니다
//    (독립 검토 1·3 — 처음에는 정규식 하나로 가렸다가 예전에 고쳐지던 답을 막았다. 상태 기계의 답과 닫힌 머리 꼴을 함께 본다).
//    독립 검토 4: 머리 꼴은 받아들이는 목록이다(모르는 낱말은 두 길 안내 — ‘가격표’·‘금액권’ 같은 물건 이름을 걸러 내는 쪽이 아니라 고치는 말을 알아보는 쪽).
//    운영이 고치던 ‘금액좀 13000원’·‘금액다시 13000원’·‘금액란에 13000원’·‘금액인데요 13000원’·‘금액바꿔 13000원’ 을 더 받는다(고치는 말·칸을 가리키는 말 하나,
//    조사·끝말 셋까지, 끝의 기호 넷까지). 목록에 없는 꼴(‘금액만큼’·‘금액이야말로’)은 두 길 안내를 받는다.
const KAKAO_EDIT_AMOUNT_HEAD_V229131 = /^(?:1번?|(?:금액|가격|얼마|액수)(?:다시입력|재입력|변경|수정|정정|고침|고쳐|바꿔|바꿈|다시|틀림|오타|란|칸|부분|쪽|항목|값)?(?:은요|는요|이요|을요|를요|도요|만요|이에요|예요|에요|입니다|이야|인데요|인데|이고요|이구요|이라도|이죠|이지|이나|이랑|부터|에서|에는|으론|해서|에|엔|죠|지|임|좀|요|야|으로|로|은|는|이|가|을|를|만|도){0,3}[^0-9A-Za-z가-힣\s]{0,4})$/;
function kakaoEditRecordWouldChangeV229131(result, utterance = "") {
  if (result?.action !== "apply" && result?.action !== "delete") return false;
  return !(result.action === "apply" && result.field === "amount" && KAKAO_EDIT_AMOUNT_HEAD_V229131.test(normalizeText(utterance).split(" ")[0] || ""));
}

// Keep the selected ID while offering a read-only way back to its editing menu.
// V22.9.141 (독립 검토 1): ‘선택’ 단계(바뀐 기록을 알렸거나 고치는 말인지 모를 말을 받은 뒤)에서 이 창의 답처럼 보이는 말은 창을 닫지 않고 아무것도
// 바꾸지 않는다 — 칸 이름·메뉴 번호로 시작하는 말(‘금액 9000’·‘내용 버스’·‘1번 9000’·‘3번 카드’·‘4’)과 금액 답(‘9000’·‘9000원으로’). 첫 작업본(Codex)은 창을
// 닫고 그 말을 기록 경로로 넘겨, ‘그사이 기록이 바뀌었어요’ 뒤에 다시 보낸 ‘1번 9000’ 이 오늘의 01번(다른 기록)을 고치고 ‘9000’ 이 새 기록이 됐다.
// 번호와 수정·삭제·복구 말이 함께 있는 말(‘수정 01번’·‘삭제 01번’)은 기록을 고르는 명령이라 예전처럼 기록 경로로 넘긴다. ‘수정 02번 금액 13000’ 은 앞 단계
// (stripLeadingCommand)가 ‘02번 금액 13000’ 으로 바꿔 넘기므로, 원문이 ‘수정 NN번’ 이었다는 것을 skill-handler 가 explicitEdit 로 알린다(답의 예문인 한 줄 명령).
// 고치는 말인지 모를 말에 ‘같은 말을 한 번 더 보내면 새 기록’ 이라고 답한 뒤 온 그 말(askedText)도 예전처럼 넘긴다(V22.9.131 R-1 의 두 길).
const KAKAO_EDIT_BARE_AMOUNT_V229141 = new RegExp(String.raw`^${KAKAO_EDIT_AMOUNT_V4}$`);
function kakaoEditAskedTextV229141(utterance = "") {
  return Array.from(normalizeText(utterance)).slice(0, 200).join("");
}
function isKakaoEditChooseAnswerV229141(utterance = "") {
  const text = normalizeText(utterance);
  if (/\d{1,2}\s*번/.test(text) && /(?:수정|삭제|제거|지워|지우기|복구)/.test(text)) return false;
  return isExactKakaoEditFieldStart(text) || isKakaoSessionSeqReplyV4(text) || isKakaoAmountAnswer(text) || KAKAO_EDIT_BARE_AMOUNT_V229141.test(text);
}
function kakaoEditChooseHoldTextV229141(session = {}) {
  const other = session.entryNo === "01" ? "02" : "01";
  return [
    "⚠️ 아무것도 바꾸거나 저장하지 않았어요.",
    `${session.entryNo}번 기록을 고치려면 먼저 ‘선택한 기록 보기’를 보내 주세요. 지금 내용을 다시 보여 드려요.`,
    // ‘…’처럼 보내 주세요 꼴이라야 단톡방 답이 봇 부르기를 넣는다(V22.9.134 의 보낼 말 규칙 — 단톡방의 봇은 불린 말만 받는다).
    `다른 기록은 ‘수정 ${other}번’처럼 보내 주세요.`,
  ].join("\n");
}

function kakaoEditAmbiguousRecordResultV229131(session, utterance, { memoValue = "" } = {}) {
  const said = Array.from(normalizeText(utterance)).slice(0, 40).join("");
  const target = session.originalLabel || (session.entryDate + " " + session.entryNo + "번 기록");
  const newRecord = memoValue ? "새 기록이면 품목과 금액만 보내 주세요. 예: " + memoValue : "새 기록이면 같은 말을 한 번 더 보내 주세요.";
  return {
    action: "reprompt",
    nextSession: { ...session, step: "choose_record_or_edit", askedText: kakaoEditAskedTextV229141(utterance), updatedAt: Date.now() },
    // V22.9.179 Codex 처음 검토(제품 P3): 기존 기록 줄을 문장 가운데가 아닌 제 줄에 둔다(F7 과 같은 까닭 — 단톡방 변환이 줄 전체를 사용자 글로 읽어 ‘선택한 기록 보기’ 에
    // 봇 부르기를 붙이지 못했다).
    reply: "‘" + said + "’을 새로 기록할까요?\n아무것도 바꾸거나 저장하지 않았어요.\n" + newRecord + "\n기존 기록:\n" + target + "\n고치려면 ‘선택한 기록 보기’를 보내 주세요.",
    nlu: "flow_question",
  };
}

// V22.9.164 K9: 상태 기계의 낮은 확신 내용 확인(awaiting_field → awaiting_confirm, 내용 칸)이 금액 든 한 건 기록 꼴의 말을 받았는지. 값의 금액은 숫자·한글 수
// 금액 + ‘원’(KAKAO_EDIT_VALUE_MONEY — 칸 값의 금액 판정과 같은 꼴)이거나 세 자리 이상 맨 숫자다. 해석기 읽기는 DB 를 부르지 않는다.
const KAKAO_EDIT_GUESS_BARE_AMOUNT_V229164 = /(?:^|\s)\d{1,3}(?:,\d{3})+(?=\s|$)|(?:^|\s)\d{3,}(?=\s|$)/;
function kakaoEditRecordLikeGuessV229164(session = {}, result = null, utterance = "") {
  if (session.step !== "awaiting_field" || result?.action !== "confirm") return false;
  const next = result.nextSession || {};
  if (next.step !== "awaiting_confirm" || next.pendingField !== "content") return false;
  const value = normalizeText(String(next.pendingValue || ""));
  if (!KAKAO_EDIT_VALUE_MONEY.test(value) && !KAKAO_EDIT_GUESS_BARE_AMOUNT_V229164.test(value)) return false;
  const rows = parseMultipleTransactions(utterance, {});
  return rows.length === 1 && Number(rows[0]?.amount) > 0;
}

// V22.9.165 K1(N6 — AGY 검토 12-07 A5-3 줄기): 분류 단계(awaiting_value·분류 칸)가 분류로 받지 않은 말이 금액과 내용이 든 한 건 기록 꼴인지. 그런 말(‘밥 5000원’ — 내용이
// 한 글자라 위 T6 길이 새 기록으로 넘기지 않는 말, ‘모모 9000원’ — ‘모모’ 가 칸 이름 ‘메모’ 의 오타로 읽혀 넘기지 않는 말)은 ‘목록의 번호로 골라주세요’ 로 삼키거나
// 세 번째에 창을 닫았다. 분류 이름·번호로 고른 답(apply)·사용자 취소·턴 상한 종료는 그대로다. 해석기 읽기는 DB 를 부르지 않는다.
function kakaoEditCategoryStepRecordLikeV229165(session = {}, result = null, utterance = "") {
  if (session.step !== "awaiting_value" || session.field !== "category" || !result || result.action === "apply" || result.userCancel || result.log?.type === "turn_limit_cancel") return false;
  const rows = parseMultipleTransactions(utterance, {});
  return rows.length === 1 && Number(rows[0]?.amount) > 0 && /[가-힣A-Za-z]/.test(String(rows[0]?.memo || ""));
}

// 3장 3단계: 유효 세션 보유 사용자의 메시지는 전부 이 경로가 소비한다.
async function handleKakaoEditSessionMessageV4(env, { utterance, kakaoUserKey, payload, origin, newTransaction = false, recordGuardKind = "", sessionRaw = undefined, explicitEdit = false }) {
  const session = await getKakaoEditSessionV4(env, kakaoUserKey, payload, sessionRaw);
  if (!session) return null;
  // T6: 시간이 지난 세션은 없는 것으로 본다. 다음 말(새 지출·조회)을 만료 안내로 삼키지 않는다.
  if (isSessionExpired(session, Date.now())) {
    // V22.9.169 K-1(Codex 처음 검토 P2): 창을 지우지 못했으면 아래 안내의 ‘한 번 더 보내면 저장’ 줄을 싣지 않는다(다시 보내도 이 안내가 또 나온다).
    let clearedV229169 = false;
    try { await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null); clearedV229169 = true; } catch (_) {}
    // V22.9.76 감사 B-3: 수정 메뉴 5분 뒤 온 "금액 13000"이 새 지출 ‘금액 / 13,000원’으로 저장됐고, "1번 13000"은 오늘의
    // 01번을 바로 바꿀 수 있었다. 세션이 끝난 지 30분 안에 온 수정 값 모양의 말은 끝났다고 알리고 한 줄 명령을 보여 준다.
    const sinceUpdateMs = Date.now() - Number(session.updatedAt || 0);
    // V22.9.169 K-1(12-13 Codex 정밀 검토 C02): 금액을 묻던 창(금액 단계)이면 금액만 있는 답(‘13000’ — 예전 예문 그대로)도 같은 안내다. 예전에는 이 꼴만 빠져
    // 창이 끝난 뒤 같은 사람이 보낸 답이 새 지출로 저장됐다. 다른 단계의 창·다른 사람(창은 사람마다)·창이 없을 때의 맨 금액은 예전처럼 기록한다.
    // 창은 위에서 지웠으므로 새 기록이었으면 같은 말을 한 번 더 보내면 저장된다(안내에 적는다). DB 는 더 부르지 않는다.
    const bareAmountValueV229169 = session.step === "awaiting_value" && session.field === "amount" ? isKakaoBareAmountAnswerV229169(utterance) : "";
    const bareAmountStepV229169 = !!bareAmountValueV229169 && Number(bareAmountValueV229169) <= MAX_TRANSACTION_AMOUNT;
    // V22.9.169 K-1(Codex 재검토 P1·P2): 금액 단계에서 금액 칸 이름으로 시작한 글은 창 안처럼 그 뒤의 금액을 읽어 둔다(40자 넘어 옮겨 적지 않을 때 명령에 쓴다).
    // ‘한 번 더 보내면 저장’ 줄은 그 맨 금액이 창 없이도 한 건 기록으로 읽힐 때만이다(‘20261213’ 은 날짜 꼴이라 다시 보내도 기록이 되지 않는다). 해석기 읽기는 DB 를 부르지 않는다.
    const namedAmountRawV229169 = session.step === "awaiting_value" && session.field === "amount" && !bareAmountStepV229169 ? kakaoEditNamedFieldAmountV229169(utterance) : "";
    const namedAmountV229169 = namedAmountRawV229169 && Number(namedAmountRawV229169) <= MAX_TRANSACTION_AMOUNT ? namedAmountRawV229169 : "";
    const recordLikeV229169 = bareAmountStepV229169 && (() => { const rows = parseMultipleTransactions(utterance, {}); return rows.length === 1 && Number(rows[0]?.amount) === Number(bareAmountValueV229169); })();
    if (session.updatedAt && sinceUpdateMs <= 35 * 60 * 1000 && (isExactKakaoEditFieldStart(utterance) || isKakaoSessionSeqReplyV4(utterance) || isKakaoAmountAnswer(utterance) || bareAmountStepV229169)) {
      return kakaoText(kakaoEditExpiredTextV4(session, utterance, { bareAmount: bareAmountStepV229169 ? bareAmountValueV229169 : "", namedAmount: namedAmountV229169, recordLike: recordLikeV229169, cleared: clearedV229169 }));
    }
    return null;
  }
  // V22.9.165 Codex 처음 검토 K1-②: 분류 단계 단추 글 ‘이름(NN번)’ 은 그 기록(NN번)의 분류 단계 창에서만 분류 고르기다. 다른 기록의 창·다른 단계의 창이면 아무것도
  // 바꾸지 않고 알린다(창은 그대로 — 고르던 것을 이어 한다). 예전에는 단추가 이름만 보내, 앞 카드의 단추가 뒤에 연 창의 기록을 바꾸고 키워드까지 기억했고, 내용 단계
  // 창은 단추 글을 메모로 저장했다. 여기까지 DB 를 부르지 않는다(창이 없으면 라우터가 같은 꼴을 알린다 — skill-handler.js).
  // Codex 재검토 R2-K1: 번호가 같아도 다른 기록의 단추일 수 있다(어제 카드의 01번·같은 날 앞 기록을 지워 당겨진 01번·다른 사람이나 다른 가계부의 01번 카드). 이 창이 낼 글
  // (이 창의 기록 id 표식 — kakaoCategoryStepPickTextV229165)과 글자까지 같을 때만 고른다. 표식이 없거나 다른 글은 다른 카드의 단추로 알린다(쓰기 없음 — 창은 그대로).
  const stepPick = parseKakaoCategoryStepPickV229165(utterance);
  const categoryStep = session.step === "awaiting_value" && session.field === "category" && !!session.categoryStepV229165;
  const stepRoom = !!getKakaoBotGroupKey(payload);
  const ownStepPick = !!stepPick && categoryStep && stepPick.entryNo === String(session.entryNo || "")
    && String(utterance || "").trim() === kakaoCategoryStepPickTextV229165(stepPick.name, session.entryNo, { id: session.entryId, room: stepRoom });
  if (stepPick && !ownStepPick) {
    // 재검토 R2-K1: 번호가 같은 다른 카드의 알림에는 기록 줄(메모)이 들어 만든 곳이 관제 결과를 적는다(처리함 — 글 판정과 같다).
    return kakaoEditRowReplyV229148(env, "handled", kakaoCategoryStepStaleTextV229165(session, stepPick, categoryStep), categoryStep ? kakaoCategoryStepRepliesV229165(session, null, "", { room: stepRoom }) : null);
  }
  if (session.step === "choose_record_or_edit") {
    if (normalizeText(utterance) !== "선택한 기록 보기") {
      const askedAgain = !!session.askedText && kakaoEditAskedTextV229141(utterance) === session.askedText;
      if (!askedAgain && !explicitEdit && !isKakaoEditCancelCommand(utterance) && isKakaoEditChooseAnswerV229141(utterance)) return kakaoText(kakaoEditChooseHoldTextV229141(session), [["선택한 기록 보기"], ["취소"]]);
      await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null);
      if (isKakaoEditCancelCommand(utterance)) return kakaoText("수정을 취소했어요. 기록은 그대로예요.");
      return null;
    }
    const room = getKakaoBotGroupKey(payload);
    const currentId = room ? (await getLinkedKakaoGroupHousehold(env, room))?.id : await getKakaoSelectedHouseholdId(env, session.userId);
    if (currentId !== session.householdId) return kakaoText("현재 가계부가 바뀌었어요. ‘오늘기록’에서 거래를 다시 골라 주세요.", [["오늘기록"]]);
    const lookup = await readHouseholdRoleOrFailure(env, session.userId, session.householdId, { path: "/skill" });
    if (lookup.failed || !canWriteMyHousehold(lookup.role)) return kakaoText("지금은 이 거래의 수정 권한을 확인할 수 없어요. 기록을 바꾸지 않았어요.");
    const row = await getKakaoRowById(env, session.householdId, session.userId, kakaoUserKey, session.entryId);
    if (!row) {
      await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null);
      return kakaoText("선택한 거래가 사라졌어요. ‘오늘기록’에서 다시 골라 주세요.");
    }
    const items = await getDailyKakaoRows(env, session.householdId, session.userId, kakaoUserKey, row.transaction_date);
    const seq = items.findIndex((item) => item.id === row.id) + 1;
    if (!seq) return kakaoText("현재 목록에서 선택한 거래를 찾지 못했어요. 가계부에서 확인해 주세요.");
    const next = { ...session, step: "awaiting_field", entryNo: twoDigitSeq(seq), entryDate: row.transaction_date, rowType: row.type, field: null, pendingField: null, pendingValue: null, updatedAt: Date.now(), ...kakaoEditSeenV229181(row, seq), askedText: "" };
    return sendKakaoEditReplyV4(env, { kakaoUserKey, payload, stored: session, sessionStored: true, shownRowV229191: { item: row, seq } }, next, kakaoEditMenuTextV4(row, seq), next, { nlu: "handled" });
  }
  // V22.9.171(Codex 처음 검토 P1-11): 분류 칸 창에서 보낸 말이 창의 목록 이름과 글자 그대로 같으면 새 기록이 아니라 그 분류 고르기다(예전 자료의 ‘출장비 2026’ 같은 이름 —
  // 이 판부터는 금액으로 읽히는 이름을 분류로 만들지 않는다). 새 기록으로 넘기지 않고(아래 T6) 새 기록 꼴 두 길 안내(recordShaped)에도 넣지 않는다.
  // Codex 재검토 P1-A: 창의 목록 밖 이름도 본다 — 전용 분류 창(‘01번 모모 분류’)의 목록은 단추로 낼 수 있는 이름(열 개까지 — 금액으로 읽히는 이름은 단추가 못 된다)뿐이고
  // 일반 창의 목록은 12개까지라, 그 밖의 ‘출장비 2026’ 을 보내면 2,026원 새 지출이 생겼다. 그 창에서 기록 꼴의 말이 왔고 목록에 없을 때만 사용자 분류를 한 번 읽는다(설정 1·분류 표 0~1 —
  // 새 기록으로 넘어가는 길에만 는다). 글자 그대로 같은 그 구분의 사용자 분류가 있으면 고르기다(지운 분류인지는 아래 같은 판정이 다시 본다).
  if (newTransaction && session.step === "awaiting_value" && session.field === "category") {
    const sameNameV229171 = (name) => String(name || "").trim() === String(utterance || "").trim();
    if (safeArray(session.valueOptions).some(sameNameV229171)) newTransaction = false;
    else if (String(utterance || "").trim().length <= 80 && !/\n/.test(String(utterance || ""))) {
      const rowsV229171 = await fetchCustomCategories(env, session.householdId).catch(() => []);
      const typeV229171 = session.rowType === "income" ? "income" : "expense";
      if (userCategoryRowsV229171(rowsV229171).some((c) => (c.type === "income" ? "income" : "expense") === typeV229171 && sameNameV229171(c.name))) newTransaction = false;
    }
  }
  // T6: 항목 이름 없이 온 분명한 새 기록(금액+내용)은 수정 값이 아니다. 세션을 끝내고 기록 경로로 넘긴다.
  // V22.9.94 C-1: ‘5000원 아니야’ 는 금액과 낱말이 있어 여기서 새 기록으로 넘어갔다. 새 기록도 값도 아니다.
  const negatedAmount = isKakaoEditNegatedAmountV22994(utterance);
  if (newTransaction && !negatedAmount && !startsWithKakaoEditField(utterance)) {
    await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null);
    return { passThrough: true, notice: `✏️ ${session.entryNo}번 수정은 끝내고, 보낸 내용을 새 기록으로 처리했어요.\n` };
  }
  // V22.9.165 Codex 처음 검토 K1-②: 이 창의 단추 글은 그 이름의 목록 번호로 고른다(이름이 번호처럼 읽히는 분류 — ‘1번’ — 도 그 이름이 된다). 분류 단계 창은 사용자 분류
  // 읽기가 실패하면 빈 목록으로 바꾸지 않고 알리게 읽는다(strictCategories — 호출 수 같음, 아래 K1-④ 판정이 쓴다).
  const pickIndex = stepPick ? safeArray(session.valueOptions).indexOf(stepPick.name) : -1;
  const text = stepPick ? (pickIndex >= 0 ? String(pickIndex + 1) : stepPick.name) : isKakaoEditCancelCommand(utterance) ? "취소" : utterance;
  // V22.9.171(Codex 처음 검토 P1-5): 일반 번호 수정 창의 분류 칸(‘수정 01번’ → 분류)도 지출 기록이면 같은 판정을 한다 — 창을 연 뒤 웹에서 지운 사용자 분류를 번호로 고르면
  // 기록이 지운 분류로 바뀌고 그 이름의 키워드 카드까지 생겼다. 그 창도 분류 목록을 엄격하게 읽는다(호출 수 같음).
  // Codex 재검토 P1-C: 수입 기록의 일반 창도 같은 판정을 한다(창을 연 뒤 지운 수입 분류 ‘강의료’ 를 번호로 고르면 기록이 그 이름이 됐다).
  const categoryValueV229171 = categoryStep || (session.step === "awaiting_value" && session.field === "category");
  const config = await buildKakaoEditConfigV4(env, session.householdId, session.rowType, categoryValueV229171 ? { strictCategories: true } : {});
  let result = negatedAmount
    ? kakaoEditNegatedAmountResultV22994(session, utterance, config, Date.now())
    : handleEditMessage(session, text, { ...config, now: Date.now() });
  // V22.9.131 (Codex 점검 2026-11-19 1번 = V126:F-41): 새 기록 꼴(금액+내용)인데 칸 이름·메뉴 번호로 시작하는 말은 그 기록의 답으로 받아 왔다 —
  // ‘메모지 2000원’ 이 내용을 ‘2000원’ 으로, ‘가격표 3000원’·‘금액권 5만원’ 이 금액을, ‘3번 출구 떡볶이 5000원’ 이 결제수단을 묻지 않고 바꿨다.
  // 그런 말이 값 확인까지 지나 이 기록을 바꾸게 될 때(kakaoEditRecordWouldChangeV229131 + holdWrite)는 아무것도 바꾸거나 저장하지 않고 두 길을 알린 뒤 창을 닫는다 — 같은 말을 한 번 더
  // 보내면 새 기록이 되고, 고치려면 한 줄 명령을 쓴다. 상태 기계가 묻거나 확인하는 답(‘사과 5000원’ 의 ‘네/아니오’, ‘1번 커피 5000원’ 의 ‘얼마로 바꿀까요?’)과
  // ‘금액 칸 + 금액 하나’ 뿐인 답은 이 판 전 그대로다. 저장 전 안전망이 고치는 말로 본 말(recordGuardKind "edit" — ‘메모 2025 연말정산으로 바꿔줘’)도 이 판 전
  // 그대로 그 기록의 답이다(독립 검토 3: 그런 말은 한 번 더 보내도 새 기록이 되지 않아 두 길 안내의 말이 틀렸다).
  // 기록 꼴이 아닌 답(‘금액 13000’·‘메모 점심’·‘6번 엄마’·‘13000’)은 newTransaction 이 아니다.
  // V22.9.141 (독립 검토 2): 값의 금액은 숫자 금액(‘3만원’·‘12000원’)이나 천·만·억이 든 한글 금액 낱말(‘만원’·‘삼만원’ — 앞뒤에 한글이 붙지 않은 것)만 본다.
  // 첫 작업본은 한글 수 한 글자 + ‘원’ 을 금액으로 봐서 ‘메모 사원 식당’·‘메모 십원빵’·‘내용 다이소 천원샵’·‘메모 일원동 맛집’ 이 기록에 닿지 않았다.
  const memoWithPrice = result?.action === "apply" && result.field === "content" && /[가-힣A-Za-z]/.test(String(result.value || "").replace(/[천만억원십백]/g, "")) && /\d\s*(?:천|만|억)?\s*원|(?<![가-힣])[일이삼사오육칠팔구십백]*[천만억][일이삼사오육칠팔구십백천만]*\s*원(?![가-힣])/.test(String(result.value || "")) && /^(?:메모|내용|4번?)\s/.test(normalizeText(utterance));
  const recordShaped = !negatedAmount && ((newTransaction && recordGuardKind !== "edit") || (memoWithPrice && !/(?:바꿔|고쳐|수정해|변경해)/.test(utterance)));
  if (recordShaped && result?.moneyInValue) result = kakaoEditAmbiguousRecordResultV229131(session, utterance, { named: false });
  // V22.9.164 K9(AGY A5-3b): 칸을 고르기 전(awaiting_field)에 칸 이름 없이 온 ‘밥 5000원’·‘빵 3000원’·‘사과 5000원’ 을 상태 기계가 내용 값으로 짐작해(낮은 확신)
  // ‘혹시 내용을 '밥 5000원'으로 바꾸는 건가요? (네/아니오)’ 를 물었고, ‘네’ 하면 메모가 ‘밥 5000원’ 이 됐다(금액은 그대로). 짐작한 내용 값에 금액이 들고
  // 해석기가 보낸 말을 금액 있는 한 건 기록으로 읽으면 그 확인 대신 V22.9.131 두 길 안내를 낸다(아무것도 바꾸지 않음 — 같은 말을 한 번 더 보내면 새 기록,
  // 고치려면 ‘선택한 기록 보기’). 칸을 고른 뒤의 값 단계(금액 칸의 ‘5000원’, 내용 칸의 ‘밥 5000원’)와 칸 이름으로 시작한 말은 그대로다.
  if (!negatedAmount && kakaoEditRecordLikeGuessV229164(session, result, utterance)) result = kakaoEditAmbiguousRecordResultV229131(session, utterance);
  // V22.9.165 K1(N6): 분류 단계에서 분류로 받지 않은 기록 꼴의 말도 K9 와 같은 두 길 안내다(아무것도 바꾸거나 저장하지 않음 — 같은 말을 한 번 더 보내면 새 기록, 고치려면
  // ‘선택한 기록 보기’). 새 기록으로 읽히는 말(‘커피 4500원’)은 위 T6 길이 예전처럼 창을 닫고 새 기록으로 저장한다(바탕 규칙 그대로 — 두 길 안내는 그 길이 넘기지 않는 말만).
  if (!negatedAmount && kakaoEditCategoryStepRecordLikeV229165(session, result, utterance)) result = kakaoEditAmbiguousRecordResultV229131(session, utterance);
  // V22.9.165 Codex 처음 검토 K1-④: 분류 단계 창이 고른 분류(단추·번호·이름)를 이 말 때 읽은 지금 분류 목록으로 다시 본다 — 창을 연 뒤 지운 분류(창의 목록은 열 때
  // 저장한 것)는 기록·키워드를 쓰지 않고 알리고, 사용자 분류를 읽지 못했으면 읽기 실패 답이다(분류 단추 길과 같은 판정·같은 답, 새 읽기 없음). 창은 그대로 둔다.
  // 재검토 R2-K2 곁: 이 창이 낸 단추 글인데 이름이 창의 목록에 없으면(아래에서 목록을 다시 적은 뒤 같은 옛 단추를 또 누름) 번호 답이 아니라 그 이름으로 같은 판정을 한다 —
  // 지운 분류면 같은 알림(쓰기 없음). 예전 목록이었다면 번호로 골라 같은 알림이 났다(이름으로 넘기면 ‘목록의 번호로 골라주세요’ 와 반복 셈 쓰기가 났다).
  const stepPickName = categoryStep && stepPick && pickIndex < 0 ? stepPick.name : "";
  if (!categoryStep && categoryValueV229171 && result?.action === "apply" && result.field === "category") {
    // 일반 창은 단추 없이 글로 알린다(창의 번호 목록은 그대로 — 보낸 사람이 본 번호와 같게). 쓰기 없음.
    const value = String(result.value || "");
    const selectable = kakaoEditWindowCategorySelectableV229171(value, session.rowType, config);
    if (selectable === "unknown") return kakaoText(KAKAO_EDIT_WINDOW_CATEGORY_UNKNOWN_V229171);
    if (selectable !== true) return kakaoText(`‘${value}’ 분류는 지금 가계부 분류 목록에 없어 ${session.entryNo}번 기록의 분류를 바꾸지 않았어요.\n다른 번호나 분류 이름을 보내 주세요.\n(그만하려면: 취소)`);
  }
  if (categoryStep && ((result?.action === "apply" && result.field === "category") || stepPickName)) {
    const value = stepPickName || String(result.value || "");
    const selectable = kakaoGuardedCategorySelectableV229162(value, config);
    if (selectable === "unknown") return kakaoText(KAKAO_GUARDED_CATEGORY_UNKNOWN_V229162, kakaoCategoryStepRepliesV229165(session, null, "", { room: stepRoom }));
    if (selectable !== true) {
      const gone = `‘${value}’ 분류는 지금 가계부 분류 목록에 없어 ${session.entryNo}번 기록의 분류를 바꾸지 않았어요.\n다른 분류를 고르거나 분류 이름을 보내 주세요.\n(그만하려면: 취소)`;
      // Codex 재검토 R2-K2: 지운 분류를 빼고 다시 보인 단추가 창의 목록(번호 답이 고르는 차례 — 위 K1-⑤)과 다르면 창의 목록도 다시 보인 이름으로 바꿔 둔다(설정 한 줄 쓰기 —
      // 목록이 바뀔 때만). 예전에는 단추만 다시 보여, 다시 보인 둘째 단추가 ‘셋분류’ 인데 ‘2’ 가 창의 옛 목록 둘째 ‘둘분류’ 를 골랐다. 쓰기가 실패하면 단추 없이 답한다
      // (번호 답은 앞 카드의 차례 그대로 — 그 카드의 단추 글은 이름으로 고르므로 그대로 맞다). 창의 다른 값(시각·반복 막기)은 그대로다.
      let replies = kakaoCategoryStepRepliesV229165(session, config, value, { room: stepRoom });
      const shown = replies.map(([name]) => name);
      const listed = safeArray(session.valueOptions);
      if (shown.length !== listed.length || shown.some((name, k) => name !== listed[k])) {
        try { if (!(await saveKakaoEditStepV229181(env, kakaoUserKey, payload, session, { ...session, valueOptions: shown }))) return kakaoEditWindowMovedReplyV229181(env); } catch (_) { replies = null; }
      }
      return kakaoText(gone, replies);
    }
  }
  const ambiguousRecord = recordShaped && kakaoEditRecordWouldChangeV229131(result, utterance) ? () => kakaoEditAmbiguousRecordResultV229131(session, utterance, { memoValue: memoWithPrice ? String(result.value) : "" }) : null;
  // V22.9.81 U-4: sessionStored — 저장된 세션에 온 답이다(역할 조회가 실패하면 이 세션을 그대로 둔다).
  // V22.9.126 FC-19(3차 검토): stored — 끝내는 답이 닫을 저장 세션(정리가 실패하면 남는 것)이다.
  return processKakaoEditResultV4(env, { kakaoUserKey, payload, origin, sessionStored: true, stored: session, ambiguousRecord }, session, result, config);
}

// V22.9.76 감사 B-3: 끝난 세션에 수정 값이 왔을 때의 안내. 아무것도 바꾸지 않았다고 말하고, 그 기록을 고치는 한 줄 명령을
// 보낸 말로 만들어 보여 준다(어제 기록이면 ‘어제’·‘8월 4일’을 앞에 붙인다).
function kakaoEditExpiredTextV4(session = {}, utterance = "", options = {}) {
  const head = `${kakaoEditDayPrefixV4(session.entryDate)}수정 ${session.entryNo}번`;
  // V22.9.169 K-1(Codex 처음 검토 P2): 보낸 말을 명령에 옮겨 적는 것은 40자 안일 때만이다 — 예전에는 40자에서 잘라 적어, 잘린 명령을 그대로 보내면 다른 값으로 고쳤다.
  // 더 길면 아래 예시 줄이다.
  const full = normalizeText(utterance);
  const text = full.length <= 40 ? full : "";
  const person = session.rowType === "income" ? "수입자" : "지출자";
  const fieldFirst = !!text && !isKakaoSessionSeqReplyV4(text) && !/^[1-8]$/.test(text) && isExactKakaoEditFieldStart(text);
  // V22.9.169 K-1: 금액 단계 창 뒤의 맨 금액은 읽은 금액으로 한 줄 명령을 적는다(‘1만 삼천원’ → ‘수정 01번 금액 13000’ — 보낸 글을 옮기지 않는다).
  // V22.9.169 K-1(Codex 재검토 P1): 읽은 맨 금액은 칸 번호 판정보다 먼저다 — ‘4 천원’ 의 ‘4’ 를 칸 번호로 읽어 ‘수정 01번 4 천원’(4번 칸 = 내용을 ‘천원’ 으로)을
  // 적었다. 40자 넘어 옮겨 적지 않는 칸 이름 금액 글은 읽은 금액(options.namedAmount)으로 적는다. 한 자리 금액은 ‘원’ 을 붙인다(‘금액 9’ 는 창 안에서 다시 묻는다).
  const amountOf = (value) => /^[1-9]\d*$/.test(String(value || "")) ? String(value) : "";
  const bareAmount = amountOf(options.bareAmount);
  const commandAmount = bareAmount || (!text ? amountOf(options.namedAmount) : "");
  const amountWord = Number(commandAmount) < 10 ? `${commandAmount}원` : commandAmount;
  const examples = [commandAmount ? `${head} 금액 ${amountWord}` : fieldFirst ? `${head} ${text}` : `${head} 금액 13000`, `${head} ${person} 엄마`];
  // 창을 지웠고(options.cleared) 그 맨 금액이 창 없이도 한 건 기록으로 읽히면(options.recordLike) 새 기록이었을 때 같은 말을 한 번 더 보내면 저장된다.
  return [`⏰ 수정 시간이 지나 ${session.entryNo}번 수정을 끝냈어요. 보낸 내용은 반영하지 않았어요.`, "다시 하려면 한 줄로 보내 주세요:", ...[...new Set(examples)].map((line) => `👉 ${line}`), ...(bareAmount && options.cleared === true && options.recordLike === true ? ["새 기록이면 같은 말을 한 번 더 보내 주세요."] : [])].join("\n");
}

async function resolveKakaoEditTargetRowV4(env, context, target = {}) {
  const { household, user, kakaoUserKey } = context;
  if (target.latest) {
    // V22.9.116 (V110 카카오 점검 P1, 11-07·11-08 운영 재확인): ‘방금’ 은 마지막으로 저장한 기록이었다. ‘수정 01번 금액 2000’ 으로 다른 기록을
    // 고친 직후 ‘방금 거 지워줘’ 가 고친 기록이 아니라 마지막에 저장한 기록을 묻지 않고 지웠다. 마지막으로 바뀐 기록(updated_at 순)을 같은
    // 단계에서 함께 읽어(직렬 깊이 그대로) 마지막 저장 뒤에 내 다른 기록이 바뀌었으면 어느 쪽도 고르지 않고 두 기록을 번호로 묻는다.
    // 삭제·‘방금 거 5000원으로’·번호 없는 지출자 변경이 모두 이 길이다. 바뀐 시각이 없는 줄(예전 검사 픽스처)은 예전처럼 마지막 저장 기록이다.
    // V22.9.135 N-2: 구성원도 다른 사람의 기록을 고치므로, 마지막 저장 뒤에 내가 고친 남의 기록(감사 기록 — 행위자 = 나, 그 기록이 지금도 있는 것만)도
    // 같은 단계에서 읽는다. 그 읽기가 실패하거나 늦으면(KAKAO_LATEST_EDIT_WAIT_MS_V229135) 없는 것으로 본다 — 그때는 V22.9.134 와 같다(내 기록의 바뀐 순서만 본다).
    const auditUnavailable = Symbol("audit-unavailable");
    const [recent, touchedRows, editedByMe] = await Promise.all([
      getRecentKakaoOwnedTransactionsV2254(env, household.id, user.id, kakaoUserKey, target.namedWord ? 30 : 10), // V22.9.186 K4: 이름을 적은 명령은 같은 이름을 더 앞까지 본다
      getRecentKakaoOwnedTransactionsV2254(env, household.id, user.id, kakaoUserKey, 1, { touched: true }),
      optionalWithin(getLatestKakaoEditByRequesterV229135(env, household.id, user.id).catch(() => auditUnavailable), KAKAO_LATEST_EDIT_WAIT_MS_V229135, auditUnavailable),
    ]);
    // V22.9.148(Codex 7차 검토 — V148:C-78): 고른 기록이 여럿인 답(ambiguousText — 처리함)과 나눠, 읽지 못한 답은 failedText 로 돌려준다(부르는 세 곳이 처리 중
    // 오류로 적는다). 앞 판들은 ok 로 셌고 6차 고침은 ‘처리함’ 으로 적었다. 답 글은 그대로다.
    if (editedByMe === auditUnavailable) return { row: null, seq: 0, failedText: "최근에 고친 거래를 확인하지 못했어요. 아무것도 바꾸지 않았어요. ‘오늘기록’에서 거래를 다시 골라 주세요." };
    const row = recent[0] || null;
    if (!row) return { row: null, seq: 0 };
    // V22.9.81 U-13: 그날 목록(가계부 기록 앞의 500건)에 없으면 번호를 모른다(0). 예전에는 ‘01번’으로 적어 그날 01번(다른 기록)을 가리켰다.
    const rows = await getDailyKakaoRows(env, household.id, user.id, kakaoUserKey, row.transaction_date || formatDate(nowKstDate()));
    const seqIn = (list, item) => list.findIndex((other) => String(other.id) === String(item.id)) + 1;
    // V22.9.93 Q-50: 한 말로 저장한 여러 건은 저장 시각이 같아 ‘방금’ 이 어느 건인지 정할 수 없다(번호도 임의 id 순서다). 아무 건이나 고치거나 지우지 않고 번호로 묻는다.
    // V22.9.135 N-2: 그날 목록은 이제 가계부 전체다. ‘방금’ 은 여전히 내 기록이므로 같은 시각의 기록도 내 것만 센다(번호는 가계부 전체 순서).
    const sameSave = rows.flatMap((item, index) => (item.created_at === row.created_at && isKakaoRowOwnedByRequesterV2254(item, user.id, kakaoUserKey) ? [{ item, seq: index + 1 }] : []));
    // V22.9.185 N24: 한 번에 저장한 기록의 날짜가 서로 다르면(‘어제 커피 4500 ⏎ 택시 8000’) 그날 목록에는 한 건뿐이라 묻지 않고 그 한쪽을 지우거나 고쳤다. 최근 기록(같은 읽기에서 열 건)에서 같은 때 저장한
    // 다른 날 기록도 센다. 번호를 알려 주려고 그날 목록을 더 읽는 것은 이때(되묻는 답)뿐이고, 날짜 셋까지다 — 그 밖은 번호 없이 적는다.
    const stale = (target.latestWord === "방금" || target.latestWord === "아까") && kakaoLatestStaleV229167(row); // 오래된 기록이면 아래에서 바꾸지 않고 답한다 — 다른 날 목록을 읽을 까닭이 없다.
    const elsewhere = stale || !row.created_at ? [] : recent.filter((item) => item.created_at === row.created_at && String(item.transaction_date || "") !== String(row.transaction_date || ""));
    if (elsewhere.length) {
      const days = [...new Set(elsewhere.map((item) => String(item.transaction_date || "")))].slice(0, 3);
      const lists = new Map(await Promise.all(days.map(async (day) => [day, await getDailyKakaoRows(env, household.id, user.id, kakaoUserKey, day).catch(() => [])])));
      sameSave.push(...elsewhere.map((item) => ({ item, seq: seqIn(lists.get(String(item.transaction_date || "")) || [], item) })));
      sameSave.sort((a, b) => String(a.item.transaction_date || "").localeCompare(String(b.item.transaction_date || "")) || a.seq - b.seq);
    }
    // 마지막 저장 뒤에 바뀐 다른 기록: 내 기록의 바뀐 순서(V22.9.116)와 내가 고친 기록(V22.9.135 — 남의 기록 포함) 가운데 더 늦은 것.
    const ownTouched = touchedRows[0] || null;
    const changedAfterSave = [
      ownTouched ? { item: ownTouched, at: ownTouched.updated_at } : null,
      editedByMe?.row ? { item: editedByMe.row, at: editedByMe.at } : null,
    ].filter((entry) => entry && String(entry.item.id) !== String(row.id) && kakaoChangedAfterV229116(entry.at, row.created_at));
    const touched = changedAfterSave.length > 1 && kakaoChangedAfterV229116(changedAfterSave[1].at, changedAfterSave[0].at) ? changedAfterSave[1].item : changedAfterSave[0]?.item || null;
    if (touched) {
      const touchedDay = String(touched.transaction_date || "");
      const touchedList = touchedDay === String(row.transaction_date || "") ? rows : await getDailyKakaoRows(env, household.id, user.id, kakaoUserKey, touchedDay || formatDate(nowKstDate()));
      // 고친 기록은 다시 읽은 지금 행이다(지운 기록은 후보가 아니다 — getLatestKakaoEditByRequesterV229135). 그날 목록에서 번호를 찾고, 목록이 읽는 범위(그날 앞의
      // 500건) 밖이면 번호 없이 적는다.
      const current = touchedList.find((other) => String(other.id) === String(touched.id)) || touched;
      const saved = sameSave.length > 1 ? sameSave : [{ item: row, seq: seqIn(rows, row) }];
      rememberKakaoShownRowsV229191(env, context, [{ item: current, seq: seqIn(touchedList, current) }, ...saved.slice(0, 6)]); // V22.9.191
      return { row: null, seq: 0, dailyLimit: Number(rows.dailyLimit || 0), ambiguousText: kakaoEditTouchedAmbiguousTextV229116({ item: current, seq: seqIn(touchedList, current) }, saved) };
    }
    if (sameSave.length > 1) {
      rememberKakaoShownRowsV229191(env, context, sameSave.slice(0, 6)); // V22.9.191
      return { row: null, seq: 0, dailyLimit: Number(rows.dailyLimit || 0), ambiguousText: kakaoEditAmbiguousLatestTextV4(sameSave) };
    }
    // V22.9.167 K4(E — 사용자 결정 1): ‘방금·아까’ 는 24시간 안에 저장한 기록만 가리킨다 — 마지막에 저장한 내 기록이 그보다 오래면 아무것도 바꾸지 않고(지우기·금액 고치기·
    // 지출자 바꾸기 모두 이 길) 그 기록과 번호로 고치는 법을 답한다(kakaoLatestStaleTextV229167). 위의 두 되묻기(여러 건·뒤에 바뀐 기록)가 먼저다 — 그 답도 아무것도 바꾸지 않는다.
    // V22.9.167 검토 R1-13: 답의 예문은 하려던 일 하나다(kakaoLatestStaleActionV229167 — 지우기·그 글의 금액으로 고치기·그 밖은 번호로 여는 꼴).
    if (stale) {
      rememberKakaoShownRowsV229191(env, context, [{ item: row, seq: seqIn(rows, row) }]); // V22.9.191
      return { row: null, seq: 0, dailyLimit: Number(rows.dailyLimit || 0), ambiguousText: kakaoLatestStaleTextV229167(target.latestWord, row, seqIn(rows, row), kakaoLatestStaleActionV229167(target), Number(rows.dailyLimit || 0)) };
    }
    return { row, rows, recent, seq: seqIn(rows, row), dailyLimit: Number(rows.dailyLimit || 0) };
  }
  const found = await findDailyKakaoRowBySeq(env, household.id, user.id, kakaoUserKey, target.date, target.seq);
  // V22.9.135 N-2: 번호를 찾지 못한 답이 쓰도록 그날 가계부 기록 수를 함께 돌려준다(같은 읽기에서 센 값).
  return { row: found.row, rows: found.rows, seq: Number(target.seq || 0), dailyLimit: Number(found.rows?.dailyLimit || 0), dayCount: Number(found.rows?.length || 0) };
}

// V22.9.185 N23: 하루 번호는 지울 때마다 당겨진다. 지우기 전 번호로 센 말인지 판정할 자료(shifted-number-v229185.js) — 그날 목록을 다시 본 때는 대화마다(단톡방은 방, 1:1 은 사람) 기억한다.
function kakaoDayListScopeV229185({ kakaoUserKey = "", payload = {} } = {}) {
  const room = getKakaoBotGroupKey(payload);
  return room ? `room:${room}|${kakaoUserKey}` : `user:${kakaoUserKey}`; // V22.9.194: 단톡방에서도 본 사람마다 따로다 — 다른 분이 목록을 봤다고 내가 지운 뒤의 물음이 풀렸다
}
function kakaoShiftContextV229185(ctx = {}, { rows = [], date = "", seq = 0 } = {}) {
  const scope = kakaoDayListScopeV229185(ctx), mine = (row) => !!ctx.kakaoUserKey && String(row?.source_user_key || "").trim() === String(ctx.kakaoUserKey);
  return { rows: safeArray(rows), householdId: ctx.household.id, mine, date, seq, seenAt: kakaoDayListSeenAtV229185(scope, ctx.household.id, date, seq) };
}
// 어느 기록인지 묻는 답(아무것도 바꾸지 않았다). 지금 번호의 기록과 지우기 전 그 번호였던 기록을 나란히 보인다.
// V22.9.191: 바로 지우거나 고치는 단추(‘02번 9000원 삭제’·‘지금 수정 02번 …’)를 내지 않는다 — 단추에는 번호와 금액뿐이라, 번호가 또 바뀌거나 가계부를 바꾼 뒤 누르면 다른 기록이 바뀌었다.
// 단추는 그날 목록 보기뿐이고, 맞는 기록은 ‘지금’ 을 붙인 말로 고른다: 그 말은 이 답에 보인 기록이 아직 그 번호일 때만 한다(keepKakaoAskedV229193 — 다른 Worker 로 간 요청도 안다).
// 다른 날의 번호를 물을 때(byDayV229191)는 날짜까지 붙인 말로 고른다(‘12월 23일 지금 삭제 01번’·‘오늘 지금 삭제 01번’) — 자정이 지나거나 가계부를 바꾼 뒤 보내면 다시 묻는다.
// otherNameV229191 = 지금 그 번호의 기록은 말에 적은 이름과 달라 고를 수 없다(보이기만 한다).
const KAKAO_NUMBER_UNREAD_TEXT_V229185 = "번호가 바뀌었는지 확인하지 못해 아무것도 바꾸지 않았어요. 잠시 후 다시 보내 주세요.";
async function kakaoShiftedNumberReplyV229185(env, ctx, raw = "", target = {}, shifted = {}, { erase = false } = {}) {
  const no = twoDigitSeq(target.seq), day = kakaoEditDayPrefixV4(target.date), byDay = !!shifted.byDayV229191, mention = getKakaoBotGroupKey(ctx.payload || {}) ? `${KAKAO_GROUP_MENTION_V229134} ` : "";
  const dateOf = ({ row }) => row.transaction_date || target.date;
  const commandFor = (pick) => `${mention}${kakaoEditDayPrefixV4(dateOf(pick)) || (byDay ? "오늘 " : "")}지금 ${erase ? `삭제 ${twoDigitSeq(pick.seq)}번` : kakaoEditAgainV229191(raw, pick.seq)}`;
  // 100번부터는 번호로 보낼 수 없다(말이 두 자리까지만 받는다) — 못 쓰는 말을 알려 주지 않는다.
  const picks = [...shifted.was, ...(shifted.current && !shifted.otherNameV229191 ? [{ row: shifted.current, seq: Number(target.seq) }] : [])].filter((pick) => Number(pick.seq) <= 99);
  const lines = shifted.shownV229191 ? shifted.shownV229191 : shifted.repeated
    ? [`${day}${no}번은 방금 지웠어요. 지금 ${no}번은 다른 기록이라 아직 지우지 않았어요.`, `지금 ${no}번: ${kakaoRowShortV229185(shifted.current)}`]
    : [`방금 기록을 지워 ${day}번호가 당겨졌어요. 어느 기록인지 몰라 아직 ${erase ? "지우지" : "고치지"} 않았어요.`,
      shifted.current ? `지금 ${no}번: ${kakaoRowShortV229185(shifted.current)}` : `지금은 ${no}번 기록이 없어요.`,
      ...shifted.was.map(({ row, seq }) => `지우기 전 ${no}번: ${kakaoRowShortV229185(row)} (지금 ${twoDigitSeq(seq)}번)`)];
  await keepKakaoAskedV229193(env, kakaoShownTalkV229191(env, ctx), picks.map((pick) => ({ date: dateOf(pick), seq: pick.seq, row: pick.row })), erase);
  const says = picks.map((pick) => `‘${commandFor(pick)}’`), look = [...new Set(picks.map((pick) => `${kakaoEditDayPrefixV4(dateOf(pick)) || "오늘 "}기록`))];
  const guide = !says.length ? "100번부터는 번호로 고를 수 없어요. 웹 가계부에서 골라 주세요." : says.length > 1 ? `맞는 쪽을 ${says.join(" 또는 ")}처럼 보내 주세요.` : shifted.otherNameV229191 ? `${kakaoEditDayPrefixV4(dateOf(picks[0])) || (byDay ? "오늘 " : "지금 ")}${twoDigitSeq(picks[0].seq)}번 기록이 맞으면 ${says[0]}처럼 보내 주세요.` : `이 기록이 맞으면 ${says[0]}처럼 보내 주세요.`;
  return kakaoEditRowReplyV229148(env, shifted.nluV229191 || "edit_target_changed", [...lines, guide].join("\n"), look.map((text) => [text.length > 14 ? "그날 기록" : text, text])); // 단추 이름은 14자까지다(‘2025년 12월 23일 기록’)
}
// V22.9.191: ‘지금’ 을 붙인 말인데 그 번호의 기록을 이 대화의 물음에서 보인 적이 없거나(앞 판의 단추·가계부 전환·자정 뒤) 그 뒤 번호가 또 바뀌었으면, 지금 그 번호의 기록을 보이고 한 번 더 묻는다.
function kakaoNowNumberAskV229191(env, ctx, raw = "", target = {}, row = {}, { erase = false } = {}) {
  const no = `${kakaoEditDayPrefixV4(target.date)}${twoDigitSeq(target.seq)}번`;
  return kakaoShiftedNumberReplyV229185(env, ctx, raw, target, { current: row, was: [], shownV229191: [`지금 ${no}이 어느 기록인지 확인해 주세요. 아직 ${erase ? "지우지" : "고치지"} 않았어요.`, `지금 ${no}: ${kakaoRowShortV229185(row)}`] }, { erase });
}

// V22.9.191(shown-number-v229191.js): 이 대화에서 마지막으로 보인 번호의 기록과 지금 그 번호의 기록이 다르면 바꾸지 않고 묻는다. 물을 것이 없으면 null.
// 다른 날 번호를 물을 때만 그날 목록을 한 번 읽는다(내용과 금액을 답에 보이려고) — 읽지 못하면 어느 날인지 몰라 바꾸지 않는다. 앞서 본 기록이 그사이 다른 번호나 다른 날로 갔으면 지금 자리를 적는다.
const kakaoShownTalkV229191 = (env, ctx = {}) => ({ request: env?.__AB_KAKAO_REQUEST || null, room: getKakaoBotGroupKey(ctx.payload || {}), userKey: String(ctx.kakaoUserKey || ""), householdId: String(ctx.household?.id || "") });
function kakaoShownFoundV229191(env, ctx, target = {}, rows = [], { skipDay = "", seenAt = 0 } = {}) {
  const amount = target.amountV229185;
  return kakaoShownMismatchV229191(kakaoShownTalkV229191(env, ctx), { date: target.date, seq: Number(target.seq), rows: safeArray(rows), bare: kakaoBareNumberV229185(target), amount, skipDay, seenAt });
}
// V22.9.194(moved-number-v229194.js): 최근 10분에 그날 번호가 바뀌었으면, 묻는 사람이 그 뒤 그 번호를 다시 본 때(다른 Worker 가 보인 것까지)를 판정 자료에 더한다. 그 뒤에 이 Worker 가 묻는 사람에게 그 번호를 지금 그 기록으로 보였으면 이력을 볼 것이 없다.
async function kakaoMovedShiftV229194(env, ctx, target = {}, shift = {}, moves = [], row = null) {
  const talk = kakaoShownTalkV229191(env, ctx), seenAt = Math.max(shift.seenAt, await kakaoSeenAtV229194(env, talk, moves, target.date, target.seq, row));
  return { seenAt, movesV229194: kakaoShownKnownV229191(talk, target.date, row, target.seq, Date.now(), seenAt) ? null : moves };
}
function kakaoMovedFoundV229194(shift = {}, items = []) {
  const ids = kakaoMovedIdsV229194({ ...shift, moves: shift.movesV229194, items });
  return ids.length ? { ids } : null;
}
// 이 말이 바로 앞 물음의 답에 보인 그 기록을 고른 것인가: ‘지금’ 을 붙였고, 같은 일(지우기·고치기)을 물은 그 답이 이 사람에게 보인 기록이 아직 그 번호다(10분 안).
async function kakaoConfirmedNumberV229191(env, ctx, target = {}, row = null, erase = false) {
  return !target.latest && !!target.nowNumberV229185 && useKakaoAskedV229193(env, kakaoShownTalkV229191(env, ctx), target.date, target.seq, row, erase);
}
// 고칠 기록의 이름까지 적은 말(‘01번 커피 5000원으로’)은 이름이 맞는 기록만 후보다. 칸 이름과 닮아 이름으로 읽지 않는 한 낱말(‘생수’ — ‘액수’ 의 오타로 본다)은 기록의 내용과 똑같을 때만 이름이다.
// 칸 이름 그대로인 낱말(‘02번 금액 7000’)은 내용이 ‘금액’ 인 기록이 있어도 칸이다 — 이름으로 보면 번호가 당겨졌는데 묻지 않고 그 기록을 고쳤다.
// current = 지금 그 번호의 기록, was = 앞서 본 그 번호의 기록들, lost = 앞서 본 기록이 목록에 없는가. null = 묻지 않는다(지금 그 번호만 맞거나, 맞는 기록이 없어 이름이 다르다는 답이 맡는다).
function kakaoNamedPicksV229191(target = {}, erase = false, { current = null, was = [], lost = false } = {}) {
  const first = target.namedWord || (erase ? "" : /^(\S+)\s+\d\S*$/.exec(String(target.rest || ""))?.[1] || ""), word = isExactKakaoEditFieldStart(first) ? "" : first, names = (row) => (target.namedWord ? kakaoEditNamesRowV4(row, word) : kakaoSameNameV229186(row, word));
  if (!word || !target.namedWord && ![current, ...was.map((item) => item.row)].some(names)) return { was, otherNameV229191: false };
  const same = was.filter((item) => names(item.row)), now = !!current && names(current);
  return same.length || lost && now ? { was: same, otherNameV229191: !now } : null;
}
// 답에 번호와 함께 적은 기록들([{ item, seq }])을 기억한다. 날짜 없이 적힌 오늘 기록이 있으면 그것이 마지막으로 본 날이다.
function rememberKakaoShownRowsV229191(env, ctx, entries = []) {
  const today = formatDate(nowKstDate()), ofToday = ({ item }) => String(item.transaction_date || "") === today;
  for (const { item, seq } of [...entries.filter((entry) => !ofToday(entry)), ...entries.filter(ofToday)]) rememberKakaoShownNumberV229191(kakaoShownTalkV229191(env, ctx), item.transaction_date, seq, item);
}
async function kakaoShownNumberAskV229191(env, ctx, raw = "", target = {}, rows = [], found = null, { erase = false } = {}) {
  if (!found) return null;
  const seq = Number(target.seq), no = twoDigitSeq(seq), day = kakaoEditDayPrefixV4(target.date), yet = `아직 ${erase ? "지우지" : "고치지"} 않았어요.`;
  const listed = found.day ? await getDailyKakaoRows(env, ctx.household.id, ctx.user.id, ctx.kakaoUserKey, found.day).catch(() => null) : [];
  if (!listed) return kakaoEditRowReplyV229148(env, "read_failed", KAKAO_NUMBER_UNREAD_TEXT_V229185);
  const place = (id) => { for (const list of [listed, rows]) { const at = list.findIndex((row) => String(row?.id || "") === id); if (at >= 0) return { row: list[at], seq: at + 1 }; } return null; };
  const seenDay = found.day ? kakaoEditDayPrefixV4(found.day) || "오늘 " : "", unread = !!found.day && !found.id;
  const elsewhere = !found.day ? null : !unread ? place(found.id) : listed[seq - 1] ? { row: listed[seq - 1], seq } : null;
  // 창에서 지운 그 번호를 이어받은 기록이 없으면 다른 날의 번호가 아니다.
  if (unread && !elsewhere && !found.same) return null;
  // 다른 날에 본 기록이 이제 어디에도 없고 오늘 본 번호가 어긋났으면 그 물음만 한다.
  const byDay = !!found.day && !(found.same && !elsewhere), nowDay = unread ? "지금" : "앞서 본", same = found.day ? found.same : found;
  // V22.9.194: ids = 이력에서 다시 센 ‘바뀌기 전’ 그 번호의 기록들(이 대화가 봤는지는 모른다).
  const seen = found.ids ? found.ids.map((id) => ({ label: "", date: target.date, pick: place(id), was: "바뀌기 전" }))
    : [...(byDay ? [{ label: seenDay, date: found.day, pick: elsewhere, when: nowDay }] : []), ...(same && !(byDay && [found.id, String(elsewhere?.row?.id || "")].includes(same.id)) ? [{ label: byDay ? "오늘 " : "", date: target.date, pick: place(same.id) }] : [])];
  const current = rows[seq - 1] || null, picks = kakaoNamedPicksV229191(target, erase, { current, was: seen.map((item) => item.pick).filter(Boolean), lost: seen.some((item) => !item.pick) });
  if (!picks) return null;
  const { was, otherNameV229191 } = picks;
  // 보일 기록이 하나도 없으면 부르는 곳의 ‘번호를 찾지 못했어요’ 답이 맞다.
  if (!current && !was.length) return null;
  const now = rows[seq - 1], at = ({ row, seq: n }, date) => { const moved = String(row.transaction_date || "") !== String(date || ""); return n === seq && !moved ? "" : ` (지금 ${moved ? kakaoEditDayPrefixV4(row.transaction_date) || "오늘 " : ""}${twoDigitSeq(n)}번)`; };
  return kakaoShiftedNumberReplyV229185(env, ctx, raw, target, { current, was, otherNameV229191, byDayV229191: byDay, shownV229191: [
    byDay ? `앞서 ${seenDay}기록의 번호를 봐서 어느 날의 ${no}번인지 몰라 ${yet}` : `그사이 ${day}번호가 바뀌었어요. 어느 기록인지 몰라 ${yet}`,
    now ? `${byDay ? "오늘" : "지금"} ${no}번: ${kakaoRowShortV229185(now)}` : `${byDay ? "오늘은" : "지금은"} ${no}번 기록이 없어요.`,
    ...seen.map(({ label, date, pick, was = "앞서 본", when = was }) => (pick ? `${when} ${label}${no}번: ${kakaoRowShortV229185(pick.row)}${at(pick, date)}` : `${was} ${label}${no}번 기록은 지금 ${label || day || "오늘 "}목록에 없어요.`)),
  ] }, { erase });
}

// V22.9.135 N-2: 다른 사람의 기록이 있으면 기록 줄에 붙일 이름표(구성원 명단 — 저장 답·웹과 같은 이름 규칙 memberNameMap)를 읽기 시작한다.
// 모두 내 기록이면 읽지 않는다(null). 기다리는 쪽은 optionalWithin 으로 짧게만 기다린다 — 늦거나 실패하면 이름 없이 답한다.
const KAKAO_OWNER_NAMES_WAIT_MS_V229135 = 800;
// V22.9.135 N-2: ‘방금’ 을 정할 때 내가 마지막으로 고친 기록(감사 기록)을 기다리는 한도. 다른 두 읽기와 같은 단계라 보통은 그 둘보다 먼저 끝난다.
const KAKAO_LATEST_EDIT_WAIT_MS_V229135 = 1200;
function kakaoOwnerNamesPromiseV229135(env, householdId = "", rows = [], userId = "") {
  if (!safeArray(rows).some((row) => row && String(row.user_id || "") !== String(userId || ""))) return null;
  const promise = fetchHouseholdMembers(env, householdId).then(memberNameMap);
  promise.catch(() => {});
  return promise;
}

// V22.9.79 감사 B-8: 복구가 끝나지 않았을 때의 안내. 예전에는 어느 경우든 "다시 ‘복구’를 입력"하라고 했다.
//  - 잠금 충돌(busy): 다른 요청이 같은 복구 버퍼를 쥐고 있었다. 그 요청이 이 요청이 되살리려던 기록을 이미 되살렸을 수 있어서, 번호 없는
//    "복구"를 그대로 다시 보내면 그다음(더 오래된) 삭제 기록까지 되살아났다. 확인부터 하라고 하고 바로 다시 보내라고 하지 않는다.
//  - 그 밖의 실패: 버퍼는 그대로라 같은 말을 다시 보내면 같은 기록을 한 번만 되살린다(되살릴 때 원래 id 로 이미 있는지 먼저 본다).
//    번호를 붙인 복구는 번호까지 그대로 다시 보내라고 한다 — 번호를 떼고 "복구"만 보내면 가장 최근 삭제가 되살아난다.
// 이 답의 관제 결과는 kakao/edit-session-v4.js kakaoRestoreFailedNluV229148 이 정한다(V148:C-77).
function kakaoRestoreDelayedTextV4(restoreTarget = {}, outcome = {}) {
  const again = restoreTarget.seq ? `복구 ${twoDigitSeq(restoreTarget.seq)}번` : "복구";
  if (outcome.busy) {
    return [
      "복구 요청이 겹쳐서 이번 요청은 처리하지 않았어요.",
      "앞서 보낸 복구가 이미 끝났을 수 있어요. ‘오늘기록’(다른 날 기록은 ‘어제 기록 보기’처럼)으로 되살아났는지 먼저 확인해 주세요.",
      `아직 그대로일 때만 ‘${again}’${josa(again, "을를")} 다시 보내 주세요. 확인 없이 바로 다시 보내면 다른 삭제 기록까지 되살아날 수 있어요.`,
    ].join("\n");
  }
  return [
    "복구가 잠시 지연되고 있어요.",
    outcome.undo ? `복구하려던 기록: ${kakaoRowLabel(outcome.undo.row, outcome.undo.seq)}` : "",
    `잠시 후 같은 ‘${again}’${josa(again, "을를")} 다시 보내 주세요.`,
    "같은 기록이 두 번 생기지 않게 확인한 뒤 되살려요.",
  ].filter(Boolean).join("\n");
}

// V22.9.80 T-10: 그날 기록을 읽은 범위가 500건 한도에 닿았을 때(getDailyKakaoRows 가 돌려준 배열의 dailyLimit) 답장에 붙이는 한 줄.
function kakaoDailyLimitLineV22980(limit = 0) {
  return limit > 0 ? `※ 이 날 가계부 기록이 ${limit}건에 닿아 앞의 ${limit}건까지만 읽었어요. 뒤쪽 기록은 목록에 없을 수 있어요.` : "";
}

function kakaoEditAmbiguousLatestTextV4(sameSave = []) {
  // V22.9.185 N24: 날짜가 섞였으면 줄마다 날짜를 적는다. 번호를 아는 첫 기록으로 예를 든다.
  const mixed = new Set(sameSave.map(({ item }) => String(item.transaction_date || ""))).size > 1, pick = sameSave.find((entry) => Number(entry.seq) >= 1) || sameSave[0];
  const prefix = kakaoEditDayPrefixV4(pick.item.transaction_date);
  const shown = twoDigitSeq(pick.seq);
  const more = sameSave.length > 6 ? [`외 ${sameSave.length - 6}건은 ‘${prefix || "오늘"}기록’에서 볼 수 있어요.`] : [];
  return [`방금 한 번에 저장한 기록이 ${sameSave.length}건이라 어느 기록인지 정하지 못했어요. 아무것도 바꾸지 않았어요.`, ...sameSave.slice(0, 6).map(({ item, seq }) => `${mixed ? kakaoEditDayPrefixV4(item.transaction_date) : ""}${kakaoRowLabel(item, seq)}`), ...more, `번호로 보내 주세요. 예: ${prefix}수정 ${shown}번 금액 13000 / ${prefix}삭제 ${shown}번`].join("\n");
}

// V22.9.116: PostgREST 의 timestamptz(‘2026-11-08T05:23:45.123456+00:00’, 소수 자릿수는 바뀐다)를 마이크로초까지 견준다. 같은 말로 저장한
// 기록은 created_at 과 updated_at 이 같은 값이라 ‘뒤에 바뀜’ 이 아니다. 바뀐 시각이 없으면(예전 검사 픽스처) 아니라고 보고, 둘 다 있는데
// 읽지 못하는 꼴이면 같은 글자가 아닌 한 바뀐 것으로 본다 — 그때는 고르지 않고 묻는다.
function kakaoTimestampMicrosV229116(value = "") {
  const m = String(value || "").trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/);
  if (!m) return NaN;
  const zone = !m[4] || m[4] === "Z" ? "Z" : /^[+-]\d{2}$/.test(m[4]) ? `${m[4]}:00` : m[4].length === 5 ? `${m[4].slice(0, 3)}:${m[4].slice(3)}` : m[4];
  const ms = Date.parse(`${m[1]}T${m[2]}${zone}`);
  return Number.isFinite(ms) ? ms * 1000 + Number(String(m[3] || "").padEnd(6, "0").slice(0, 6)) : NaN;
}
function kakaoChangedAfterV229116(changedAt = "", savedAt = "") {
  const changed = String(changedAt || "").trim(), saved = String(savedAt || "").trim();
  if (!changed || !saved) return false;
  const a = kakaoTimestampMicrosV229116(changed), b = kakaoTimestampMicrosV229116(saved);
  return Number.isFinite(a) && Number.isFinite(b) ? a > b : changed !== saved;
}

// V22.9.167 K4(E — 12-09 후보 재현, 사용자 결정 1 — 2026-12-11): ‘방금·아까’ 가 가리킬 수 있는 기록은 24시간 안에 저장한 것이다. 시각은 대상을 고를 때 이미 읽은 행의
// created_at(저장 시각 — 대상도 created_at 순으로 고른다)을 쓴다(DB 를 더 부르지 않는다). updated_at(고친 시각)은 쓰지 않는다: 결정 1 이 ‘24시간 안에 저장한 기록’ 이고,
// 옛 기록을 방금 고쳤다고 그 기록이 ‘방금 저장한 기록’ 이 되지는 않는다(막는 쪽). 저장 시각을 읽지 못하면 24시간 안이라고 정할 수 없어 바꾸지 않는다. 지금 시각은
// 운영에서 Date.now() 하나다(받은 때와 몇 초 차이는 24시간 경계에 비해 무시된다 — 검사 픽스처의 시계는 아래 R1-17).
const KAKAO_LATEST_FRESH_MS_V229167 = 24 * 60 * 60 * 1000;
// V22.9.167 검토 R1-17: 지금 시각은 요청 하나에 하나다(qaFixedNowMs() — 운영에서는 Date.now()). 예전(K4)에는 두 시계(Date.now()·검사 고정 시각)가 모두 오래됐다고 할 때만
// 오래됨이라 검사 시계와 벽시계가 다른 검사에서 판정이 어느 시계를 따르는지 흐렸다(운영 값은 같다). 검사 픽스처는 저장 시각(created_at)을 벽시계로 적으므로, 고정 시각이
// 벽시계보다 하루 넘게 앞인 검사에서 방금 저장한 기록을 ‘방금’ 으로 가리키려면 저장 시각도 그 고정 시각으로 적어 둔다(V22.9.167 검사의 say 처럼).
function kakaoLatestStaleV229167(row = {}) {
  const saved = kakaoTimestampMicrosV229116(row?.created_at);
  if (!Number.isFinite(saved)) return true;
  return qaFixedNowMs() * 1000 - saved > KAKAO_LATEST_FRESH_MS_V229167 * 1000;
}
// V22.9.167 검토 R1-13: 하려던 일 — "delete"(지우기 — 삭제 명령이 넘긴 꼴), "amount:<금액>"(그 글의 금액으로 고치기 — 수정 말의 값이 금액 하나), 그 밖은 ""(번호로 여는 꼴).
function kakaoLatestStaleActionV229167(target = {}) {
  if (target.staleActionV229167) return target.staleActionV229167;
  const parsed = target.rest ? parseEditInput(target.rest, {}) : null;
  return parsed?.field === "amount" && /^\d+$/.test(String(parsed.value || "")) && parsed.confidence !== "low" ? `amount:${parsed.value}` : "";
}
// V22.9.167 검토 R1-13: 예문은 하려던 일 하나다 — 예전(K4)에는 늘 ‘수정 NN번 금액 13000 / 삭제 NN번’ 이라 지어낸 금액(13000)을 그대로 보내면 그 금액으로 고쳐졌다.
// 지우기 = ‘삭제 NN번’, 금액 고치기 = 받은 글의 금액(‘방금 거 5000원으로’ → ‘수정 NN번 금액 5000’), 그 밖(결제수단·분류·지출자 …) = 그 기록의 수정 창을 여는 ‘수정 NN번’.
// V22.9.167 검토 R1-14: 번호가 99를 넘는 기록(그날 100번째 뒤)은 번호 명령(두 자리)으로 고칠 수 없다 — 번호 예문 대신 웹 가계부의 ‘거래 내역’ 을 안내한다(웹 메뉴의 이름 그대로).
// V22.9.167 검토 R2-17: 그날 목록이 읽는 한도(앞의 500건 — dailyLimit)에 닿아 그 기록의 번호를 모르면(그날 501번째 뒤) 채팅 목록에서도 찾을 수 없다 — ‘오늘기록’ 으로 번호를
// 확인하라는 말 대신 웹 가계부 ‘거래 내역’ 과 그날 목록이 앞의 500건만 읽었다는 줄(kakaoDailyLimitLineV22980 — 수정 창 답과 같은 글)을 쓴다.
function kakaoLatestStaleTextV229167(word = "방금", row = {}, seq = 0, action = "", dailyLimit = 0) {
  const prefix = kakaoEditDayPrefixV4(row.transaction_date);
  const n = Number(seq);
  const shown = n >= 1 && n <= 99 ? twoDigitSeq(seq) : "";
  const example = action === "delete" ? `${prefix}삭제 ${shown}번` : action.startsWith("amount:") ? `${prefix}수정 ${shown}번 금액 ${action.slice(7)}` : `${prefix}수정 ${shown}번`;
  return [
    `‘${word}’${word === "아까" ? "는" : "은"} 24시간 안에 저장한 기록만 가리켜요. 마지막에 저장한 기록은 그보다 오래돼서 아무것도 바꾸지 않았어요.`,
    `${prefix}${kakaoRowLabel(row, seq)}`,
    shown ? `이 기록이 맞으면 번호로 보내 주세요. 예: ${example}`
      : n > 99 ? `이 기록이 맞으면 웹 가계부 ‘거래 내역’에서 ${action === "delete" ? "지워" : "고쳐"} 주세요. 채팅의 번호 명령은 99번까지예요.`
        : dailyLimit > 0 ? `이 기록이 맞으면 웹 가계부 ‘거래 내역’에서 ${action === "delete" ? "지워" : "고쳐"} 주세요.\n${kakaoDailyLimitLineV22980(dailyLimit)}`
          : "‘오늘기록’(다른 날 기록은 ‘어제 기록 보기’처럼)으로 번호를 확인해 보내 주세요.",
  ].join("\n");
}

// V22.9.116: 마지막 저장 뒤에 다른 기록을 고쳤을 때의 ‘방금’ 답. 고친 기록과 마지막에 저장한 기록(한 말로 여러 건이면 그 기록들)을 날짜·번호와 함께 보이고
// 아무것도 바꾸지 않는다. 예시는 고친 기록의 번호로 적는다(번호를 모르면 저장한 기록, 둘 다 모르면 목록 보기 안내).
// V22.9.135(독립 검토 2026-11-21 2차): 구성원이 서로의 기록을 고치게 되어, 내 다른 기록을 남이 고친 뒤에도 이 답이 나온다(E-11). ‘고쳐서’·‘고친 기록’ 은 말한
// 사람이 고친 것처럼 읽혀 ‘바뀌어서’·‘바뀐 기록’ 으로 적는다(누가 고쳤든 맞는 말).
function kakaoEditTouchedAmbiguousTextV229116(touched = {}, saved = []) {
  const line = ({ item, seq }) => `${kakaoEditDayPrefixV4(item.transaction_date)}${kakaoRowLabel(item, seq)}`;
  const pick = Number(touched.seq) >= 1 ? touched : saved.find((entry) => Number(entry.seq) >= 1) || null;
  const prefix = pick ? kakaoEditDayPrefixV4(pick.item.transaction_date) : "";
  const shown = pick ? twoDigitSeq(pick.seq) : "";
  const more = saved.length > 6 ? [`외 ${saved.length - 6}건은 ‘${kakaoEditDayPrefixV4(saved[0].item.transaction_date) || "오늘"}기록’에서 볼 수 있어요.`] : [];
  return [
    "마지막에 저장한 뒤에 다른 기록이 바뀌어서 ‘방금’이 어느 기록인지 정하지 못했어요. 아무것도 바꾸지 않았어요.",
    `마지막에 바뀐 기록: ${line(touched)}`,
    saved.length > 1 ? `마지막에 한 번에 저장한 기록 ${saved.length}건:` : `마지막에 저장한 기록: ${line(saved[0])}`,
    ...(saved.length > 1 ? saved.slice(0, 6).map(line) : []),
    ...more,
    pick ? `번호로 보내 주세요. 예: ${prefix}수정 ${shown}번 금액 13000 / ${prefix}삭제 ${shown}번` : "‘오늘기록’(다른 날 기록은 ‘어제 기록 보기’처럼)으로 번호를 확인해 보내 주세요.",
  ].join("\n");
}

// V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 번호는 이제 그날 가계부 기록 전체의 순서라 누구의 번호든 같은 기록을 가리킨다. V22.9.134 N-1 의
// ‘번호는 기록한 사람마다 따로’ 안내는 없어졌다. 찾지 못한 번호면 그날 기록이 몇 번까지인지(counts.dayCount — 같은 읽기에서 센 값) 말한다.
//  · 그날 읽은 범위가 한도(500건)에 닿았으면 기록이 읽은 범위 밖에 있을 수 있으므로 수를 말하지 않는다 — 예전 글과 한도 줄 그대로다.
//  · 번호 없는 요청(‘방금’)의 답도 예전 그대로다.
function kakaoEditRowNotFoundTextV4(target = {}, dailyLimit = 0, counts = {}) {
  const date = target.date || formatDate(nowKstDate());
  const seqText = target.seq ? ` ${twoDigitSeq(target.seq)}번` : "";
  const dayCount = Math.max(0, Math.round(Number(counts.dayCount || 0)));
  // V22.9.179(설계서 4-3): 날짜는 ‘12월 15일’ 꼴(해가 다르면 해까지)이다 — 그대로 보내면 되는 목록 명령과 같은 글자다(예전 ‘2026-12-15’).
  const day = kakaoDayLabelV229179(date) || date;
  const head = !target.seq || dailyLimit ? `${day}${seqText} 기록을 찾지 못했어요.`
    : dayCount ? `${day}${seqText} 기록을 찾지 못했어요. 이 날 기록은 ${twoDigitSeq(dayCount)}번까지예요.`
    : `${day}${seqText} 기록을 찾지 못했어요. 이 날은 기록이 없어요.`;
  return [head, `"${day} 기록"이라고 입력해 번호를 다시 확인해 주세요.`, kakaoDailyLimitLineV22980(dailyLimit)].filter(Boolean).join("\n");
}

// V22.9.77 감사 A-14: ‘오늘기록’ 목록은 앞의 20건(가장 오래된 기록)에서 끊겼고, 950자를 넘으면 줄 중간이 잘렸다. 다 들어가면
// 예전처럼 01번부터 모두 보인다. 넘치면 최근 기록을 번호순으로 남기고 오래된 기록부터 줄 단위로 뺀다(20건·900자 안 — 카카오
// 답장 안전 길이 950자보다 짧게). 뺀 건수(외 N건)와 전체를 볼 곳(웹 가계부의 그 달 기록)을 적는다. 번호는 저장 순서 그대로다.
const KAKAO_DAILY_LIST_MAX_ROWS_V22977 = 20;
const KAKAO_DAILY_LIST_MAX_CHARS_V22977 = 900;
// V22.9.135 N-2: rows 는 그날 가계부 기록 전체(번호 = 저장 순서)다. names 가 있으면(다른 사람의 기록이 섞인 날) 줄마다 끝에 지출자(수입자) 이름을 붙이고,
// headLine(‘구성원 모두의 기록이에요 …’)은 그런 날에만 온다 — 모두 내 기록인 날의 목록은 예전 모양 그대로다.
// V22.9.179(답 줄이기 설계서 4-3): 제목은 ‘🧾 12월 16일 기록’(해가 다르면 해까지), 빈 줄은 없고, 안내는 ‘👉 수정 01번 · 삭제 01번’ 한 줄이다(단톡방은 명령마다 봇 부르기를
// 직접 적는다 — inRoom). 가계부 줄은 householdShown 일 때만(단톡방은 없음, 1:1 은 가계부가 둘 이상일 때), 조회 전용 구성원에게는 안내 줄을 싣지 않는다(showGuide — 6절 F5).
// 저장 답에서 줄인 수정·삭제 안내는 이 목록에서 늘 찾을 수 있다.
function kakaoDailyListTextV4({ date = "", householdName = "", headLine = "", limitLine = "", rows = [], dayPrefix = "", webLink = "", names = null, inRoom = false, householdShown = true, showGuide = true, seen = null } = {}) {
  const mention = inRoom ? `${KAKAO_GROUP_MENTION_V229134} ` : "";
  const head = [`🧾 ${kakaoDayLabelV229179(date) || date} 기록`, ...(householdShown ? [`가계부: ${householdName || "가계부"}`] : []), ...(headLine ? [headLine] : []), ...(limitLine ? [limitLine] : [])];
  // V22.9.179 Codex 처음 검토(제품 P2-5): 번호 명령은 99번까지라, 안내할 번호가 그보다 크면 웹 가계부 ‘거래 내역’ 을 알린다(저장 답과 같은 글).
  const guide = (seq) => (!showGuide ? [] : Number(seq) > 99 ? [KAKAO_WEB_ONLY_NUMBER_LINE_V229179] : [`👉 ${mention}${dayPrefix}수정 ${seq}번 · ${mention}${dayPrefix}삭제 ${seq}번`]);
  const lines = safeArray(rows).map((r, i) => `${kakaoRowLabel(r, i + 1)}${kakaoRowOwnerSuffixV229135(r, names)}`.replace(/\s*\n+\s*/g, " "));
  const all = [...head, ...lines, ...guide("01")].join("\n");
  if (lines.length <= KAKAO_DAILY_LIST_MAX_ROWS_V22977 && all.length <= KAKAO_DAILY_LIST_MAX_CHARS_V22977) return all;
  for (let shown = Math.min(lines.length - 1, KAKAO_DAILY_LIST_MAX_ROWS_V22977); shown >= 1; shown -= 1) {
    const omitted = lines.length - shown;
    const text = [
      ...head,
      `최근 ${shown}건을 번호순으로 보여요.`,
      ...lines.slice(omitted),
      `… 외 ${omitted}건(01~${twoDigitSeq(omitted)}번)은 웹 가계부 기록에서 볼 수 있어요.`,
      ...(webLink ? [webLink] : []),
      ...guide(twoDigitSeq(omitted + 1)),
    ].join("\n");
    if (text.length <= KAKAO_DAILY_LIST_MAX_CHARS_V22977 || shown === 1) { if (seen) seen.omitted = omitted; return text; }
  }
  return all;
}

// V22.9.185 N32: 다른 날 기록의 수정 창이 열려 있을 때 날짜 없이 번호를 적은 명령(‘12월 20일 수정 01번’ 뒤의 ‘수정 01번 금액 13000’·‘삭제 01번’)은 그 창의 날인지 오늘인지 알 수 없다.
// 바꾸지 않고 두 날을 단추로 보인다(창은 그대로). ‘오늘 수정 01번 …’·‘12월 20일 수정 01번 …’ 처럼 날짜를 적은 말은 묻지 않는다.
const kakaoBareNumberV229185 = (target = {}) => Number(target.seq) >= 1 && !target.latest && !target.prefix && !target.dateError && !target.nowNumberV229185;
// V22.9.191: 두 날의 그 번호 기록을 답에 보이고(그날 목록을 한 번 읽는다), 바로 지우거나 고치는 단추 대신 목록 보기 단추만 낸다 — ‘오늘 기록’ 이라는 단추가 오늘의 01번을 바로 지웠다.
async function kakaoOtherDayNumberReplyV229185(env, ctx, window, raw = "", { row, seq }, { erase = false } = {}) {
  if (!window || isSessionExpired(window) || String(window.householdId || "") !== String(ctx.household?.id || "")) return null;
  const day = kakaoEditDayPrefixV4(window.entryDate).trim(), no = twoDigitSeq(seq);
  if (!day) return null;
  const listed = await getDailyKakaoRows(env, ctx.household.id, ctx.user.id, ctx.kakaoUserKey, window.entryDate).catch(() => null);
  if (!listed) return kakaoEditRowReplyV229148(env, "read_failed", KAKAO_NUMBER_UNREAD_TEXT_V229185);
  const other = listed[Number(seq) - 1] || null;
  return kakaoShiftedNumberReplyV229185(env, ctx, raw, { date: row.transaction_date, seq }, { current: row, was: other ? [{ row: other, seq: Number(seq) }] : [], byDayV229191: true, nluV229191: "hint", shownV229191: [
    `지금 ${day} 기록을 고치고 있어서, 어느 날의 번호인지 몰라 아직 ${erase ? "지우지" : "바꾸지"} 않았어요.`,
    other ? `${day} ${no}번: ${kakaoRowShortV229185(other)}` : `${day}은 ${no}번 기록이 없어요.`,
    `오늘 ${no}번: ${kakaoRowShortV229185(row)}`,
  ] }, { erase });
}

// 3장 1단계: "수정 NN번 [나머지]" — 나머지가 없으면 메뉴, 있으면 모듈 파서로.
// 즉시 반영(apply)되면 세션은 저장되지 않는다.
async function startKakaoEditFlowV4(env, ctx, { row, seq, rest, dailyLimit = 0, directed = false, bareNumber = false, latest = false, config: presetConfig = null }) {
  const { kakaoUserKey, payload, household, user, origin } = ctx;
  // V22.9.81 U-13: 번호를 모르는 기록(‘방금’ 기록이 그날 목록 밖)은 번호로 이어지는 수정 세션을 열지 않는다. 세션 답장·안내가 모두
  // ‘수정 NN번 …’ 꼴이라, 번호를 지어내면 그 번호의 다른 기록을 고치게 된다.
  if (!(Number(seq) >= 1)) return kakaoEditRowReplyV229148(env, "handled", ["방금 기록의 번호를 정하지 못해 아무것도 바꾸지 않았어요.", kakaoRowLabel(row, 0), kakaoDailyLimitLineV22980(dailyLimit), `웹 가계부의 ${kakaoEditDayPrefixV4(row.transaction_date) || "오늘 "}기록에서 고쳐 주세요.`].filter(Boolean).join("\n"));
  const prior = await getKakaoEditSessionV4(env, kakaoUserKey, payload);
  const otherDay = bareNumber && rest ? await kakaoOtherDayNumberReplyV229185(env, ctx, prior, `수정 ${twoDigitSeq(seq)}번${rest.length <= 40 ? ` ${rest}` : ""}`, { row, seq }, { erase: isKakaoEditEraseV229191(rest) }) : null;
  if (otherDay) return otherDay;
  const session = {
    entryNo: twoDigitSeq(seq),
    entryId: row.id,
    ...kakaoEditSeenV229181(row, seq), // V22.9.181 R2: 열 때 본 기록(고치거나 지우기 직전에 견준다)
    entryDate: row.transaction_date || "",
    // V22.9.76 카카오 감사 2·8: 기록의 구분. 분류 목록과 ‘수입자/지출자’ 표기를 정한다.
    rowType: row.type === "income" ? "income" : "expense",
    householdId: household.id,
    householdName: String(household.name || "").slice(0, 60),
    userId: user.id,
    step: "awaiting_field",
    field: null,
    valueOptions: null,
    pendingField: null,
    pendingValue: null,
    repeatCount: 0,
    totalTurns: 0,
    // 직전 세션의 마지막 봇 메시지를 승계해 같은 메뉴의 2연속 전송(I1)을 차단한다.
    guardCount: Number(prior?.guardCount) || 0,
    lastBotMsg: String(prior?.lastBotMsg || ""),
    updatedAt: Date.now(),
    ...(latest ? { latestV229186: true } : {}),
  };
  // V22.9.126 FC-19(3차 검토): 끝내는 답이 닫을 것은 앞서 저장된 세션(prior, 다른 기록의 것일 수 있다)뿐이다. 없으면 정리 쓰기도 없다.
  if (!rest) {
    return sendKakaoEditReplyV4(env, { kakaoUserKey, payload, stored: prior, shownRowV229191: { item: row, seq } }, session, kakaoEditMenuTextV4(row, seq), session, { nlu: "handled" });
  }
  const config = presetConfig || await buildKakaoEditConfigV4(env, household.id, session.rowType);
  const result = handleEditMessage(session, rest, { ...config, now: Date.now(), directed });
  // V22.9.162(Codex 재검토 N4): 분류 단추 길이 쥔 잠금과 단추 글을 고치는 곳까지 넘긴다(다른 길은 둘 다 없다 — 예전 그대로).
  return processKakaoEditResultV4(env, { kakaoUserKey, payload, origin, stored: prior, shownRowV229191: { item: row, seq }, guardedLeaseV229162: ctx.guardedLeaseV229162 || null, guardedV229162: ctx.guardedV229162 || null }, session, result, config);
}

// V22.9.165 K1: 분류 첫 걸음 — 그 기록의 수정 창을 분류 단계(awaiting_value·분류 칸)로 바로 연다. 답 = 그 기록 줄과 고르는 법, 바로가기 = 보이는 분류 목록에서
// 기타·기타지출을 뺀 이름(14자 안·띄어쓰기 없음, 10개까지 — 단톡방은 이름 = 보내는 글). 목록 밖 지출 분류는 이름으로 보내면 창이 받는다(buildKakaoEditConfigV4
// extraCategoriesV229165). 창의 번호 답·취소·5분 만료·반복 막기는 다른 창과 같다.
const KAKAO_CATEGORY_STEP_BUTTON_MAX_V229165 = 10;
async function openKakaoCategoryStepV229165(env, ctx, { row, seq, config }) {
  const { kakaoUserKey, payload, household, user } = ctx;
  const prior = await getKakaoEditSessionV4(env, kakaoUserKey, payload);
  const vp = buildValuePrompt("category", { ...config, rowType: "expense" });
  const session = {
    entryNo: twoDigitSeq(seq),
    entryId: row.id,
    ...kakaoEditSeenV229181(row, seq), // V22.9.181 R2: 열 때 본 기록(고치거나 지우기 직전에 견준다)
    entryDate: row.transaction_date || "",
    rowType: "expense",
    householdId: household.id,
    householdName: String(household.name || "").slice(0, 60),
    userId: user.id,
    step: "awaiting_value",
    field: "category",
    valueOptions: vp.options,
    // V22.9.165 Codex 처음 검토 K1: 분류 단계 창의 표시 — 단추 글 ‘이름(NN번)’ 은 이 창에서만 분류 고르기다(handleKakaoEditSessionMessageV4).
    categoryStepV229165: true,
    pendingField: null,
    pendingValue: null,
    repeatCount: 0,
    totalTurns: 0,
    guardCount: Number(prior?.guardCount) || 0,
    lastBotMsg: String(prior?.lastBotMsg || ""),
    updatedAt: Date.now(),
  };
  // V22.9.165 Codex 처음 검토 K1: ① 단추 글이 라우터를 지나 이 창의 분류 고르기로 그대로 닿는 이름만 단추로 낸다(skill-handler.js kakaoCategoryStepButtonReachesV229165 —
  // 라우터와 같은 판정. 분류 이름 ‘복구’ 단추가 지운 다른 기록을 되살렸다). ② 단추 글은 ‘이름(NN번)’ — 이 카드의 기록 번호를 싣는다(두 카드의 같은 이름 단추가 같은 글이라
  // 앞 카드의 단추가 뒤에 연 창의 기록을 바꾸고 키워드까지 기억했다). 띄어쓰기가 든 이름도 글이 14자 안이면 단추다. ⑤ 창의 번호 답은 보인 단추 이름 목록으로 고른다
  // (예전에는 보인 단추와 다른 전체 목록 순서라 첫 단추 ‘목록둘’ 대신 ‘1’ 이 빠진 이름 ‘긴 이름’ 을 골랐다). 단추가 없는 분류는 이름을 보내면 받는다(지금 목록에 있을 때만).
  // ③ 답에 바꾼 뒤 답과 같은 기록 줄(날짜, 다른 사람 기록이면 지출자 이름)을 보여, 바꾸기 전에 어느 기록인지 보이게 한다. DB 호출은 예전 그대로다.
  // Codex 재검토 R2-K1: 단추 글은 ‘이름(NN번·표식)’ — 표식은 이 기록 id 에서 만든다(단톡방은 14자 안에 들도록 짧게). 단추를 열 개 찾으면 그만 본다(판정 한 번이 해석기를
  // 한 번 부른다 — 예전에는 목록 전체를 본 뒤 열 개를 잘랐다. 고르는 이름과 차례는 같다).
  const room = !!getKakaoBotGroupKey(payload);
  const picks = [];
  for (const name of safeArray(vp.options)) {
    if (picks.length >= KAKAO_CATEGORY_STEP_BUTTON_MAX_V229165) break;
    if (["기타", "기타지출"].includes(name)) continue;
    const text = kakaoCategoryStepPickTextV229165(name, session.entryNo, { id: row.id, room });
    if (text && kakaoCategoryStepButtonReachesV229165(text)) picks.push([name, text]);
  }
  session.valueOptions = picks.map(([name]) => name);
  const ownerSuffix = String(row.user_id || "") !== String(user.id || "") ? kakaoRowOwnerSuffixV229135(row, config?.personNames) : "";
  const reply = [
    `✏️ ${session.entryNo}번 기록의 분류를 골라 주세요.`,
    kakaoRowLabel(row, seq),
    `${kakaoEditRecordLineV4(row)}${ownerSuffix}`,
    "목록에 없는 분류는 이름을 보내 주세요. 예: 교육/학습",
    "(그만하려면: 취소)",
  ].join("\n");
  return sendKakaoEditReplyV4(env, { kakaoUserKey, payload, stored: prior }, session, reply, session, { nlu: "handled", replies: picks });
}

// V22.9.165 Codex 처음 검토 K1: 분류 단계 창의 단추를 다시 낸다(열 때 저장한 목록 — config 를 넘기면 지금 고를 수 있는 이름만, skip 은 뺄 이름). DB 를 부르지 않는다.
// room — 단톡방 창이면 참(표식을 14자 안에 맞춘 글 — 창을 연 대화와 같은 대화에서만 다시 낸다).
function kakaoCategoryStepRepliesV229165(session = {}, config = null, skip = "", { room = false } = {}) {
  return safeArray(session.valueOptions)
    .filter((name) => name !== skip && (!config || kakaoGuardedCategorySelectableV229162(name, config) === true))
    .map((name) => [name, kakaoCategoryStepPickTextV229165(name, session.entryNo, { id: session.entryId, room })])
    .filter(([, text]) => !!text);
}
// V22.9.165 Codex 처음 검토 K1-②: 분류 단계 단추 글 ‘이름(NN번·표식)’ 이 이 창의 분류 고르기가 아닐 때의 답(아무것도 바꾸지 않고 창도 그대로 둔다 — 쓰기 없음).
// 재검토 R2-K1: 번호가 같은 다른 기록의 단추(표식이 다름)는 지금 고르는 기록 줄을 보여 준다(어느 기록의 창인지). 기록 줄(kakaoRowLabel — 메모가 든다)은
// 관제가 빼는 이름표 ‘기록: ’ 줄로 둔다(ops-telemetry.js KAKAO_NLU_NAME_LABELS_V229148 — 메모의 ‘서버 오류’ 같은 낱말을 봇 말로 읽지 않게).
function kakaoCategoryStepStaleTextV229165(session = {}, pick = {}, open = false) {
  if (open && String(pick.entryNo || "") === String(session.entryNo || "")) {
    return [`‘${pick.name}’ 단추는 다른 카드의 ${pick.entryNo}번 기록(다른 날이거나 번호가 바뀌기 전 기록) 분류 고르기예요. 아무것도 바꾸지 않았어요.`,
      "지금은 이 기록의 분류를 고르고 있어요.", `기록: ${session.originalLabel || `${session.entryNo}번`}`,
      "마지막 카드의 단추를 누르거나 분류 이름을 보내 주세요.", "(그만하려면: 취소)"].join("\n");
  }
  const head = `‘${pick.name}’ 단추는 ${pick.entryNo}번 기록의 지난 분류 고르기예요. 아무것도 바꾸지 않았어요.`;
  return open
    ? `${head}\n지금은 ${session.entryNo}번 기록의 분류를 고르고 있어요. 마지막 카드의 단추를 누르거나 분류 이름을 보내 주세요.\n(그만하려면: 취소)`
    : `${head}\n지금 열린 ${session.entryNo}번 수정은 그대로예요.\n(그만하려면: 취소)`;
}

// V22.9.43: 소유자가 구성원 권한을 ‘기록만’으로 정한 가계부에서 구성원은 기록을 고치거나 지우거나 되살리지 못한다.
// 권한을 읽지 못하면 아무것도 바꾸지 않는다(막힌 쪽). 소유자·관리자는 정책을 읽지 않는다.
// V22.9.126 FC-19(3차 검토): 읽지 못한 경우의 글은 따로 둔다 — 정해진 거절과 달리 남은 수정 세션이 다음에 기록을 바꿀 수 있다.
const KAKAO_RECORD_CHANGE_POLICY_UNKNOWN_TEXT_V229126 = "기록 수정 권한을 확인하지 못해 아무것도 바꾸지 않았어요. 잠시 후 다시 보내 주세요.";
async function kakaoRecordChangeRefusalTextV4(env, household = {}, role = "") {
  // V22.9.93 Q-73: 조회 전용 구성원의 ‘최근 기록 삭제’ 에 ‘기록만’ 정책을 안내했다.
  const blocked = roleBlockedMessage(role, household?.name);
  if (blocked) return blocked;
  try {
    if (await canChangeMyHouseholdRecords(env, role, household?.id)) return "";
  } catch (_) {
    return KAKAO_RECORD_CHANGE_POLICY_UNKNOWN_TEXT_V229126;
  }
  return memberRecordOnlyRefusalText(household?.name);
}

// 3장 1·2단계 + 조회·복구: 최상위 수정 관련 명령 라우터.
// 어떤 이해 실패도 메뉴 재출력으로 이어지지 않는다(I8) — 실패는 모듈 fail 경로뿐.
function kakaoEditNamesRowV4(row = {}, word = "") {
  const said = compact(word), memo = compact(row.memo || "");
  return !!memo && (memo.includes(said) || said.includes(memo));
}

// V22.9.186 K4: ‘방금 점심 8000 수정’ 은 바로 앞 기록의 내용이 그 말과 똑같을 때만 고친다 — 들어 있기만 한 이름(‘커피’ 와 ‘커피머신’)도, 끝 글자를 떼야 같은 이름(‘파이’ 와 ‘파’)도 다른 기록일 수 있다.
const kakaoSameNameV229186 = (row = {}, word = "") => !!compact(row?.memo || "") && compact(row.memo) === compact(word);
// 고칠 수 없으면 보낼 답(기록 줄이 들어 있어 관제 결과를 함께 적는다), 고쳐도 되면 null. 이 명령은 대화에 남아 다른 날에도, 단톡방에서는 다른 사람도 누를 수 있다 — 바로 앞 기록이 오늘 것이고 그날 가계부(rows)와 내 최근 서른 건(recent)에
// 같은 이름이 하나뿐일 때만 바로 고친다. 그 밖은 기록을 보이고 번호로 고르게 하며, 번호를 모르는 다른 날 기록이면 그날 목록을 보는 말을 준다. 이미 읽은 두 목록만 본다(DB 를 더 부르지 않는다).
function kakaoLatestNamedChoiceV229186(env, { row, rows = [], recent = [], seq = 0 }, target = {}) {
  const word = target.namedWord, same = (item) => kakaoSameNameV229186(item, word), look = ["오늘기록", "오늘기록"];
  const command = (entry) => `${kakaoEditDayPrefixV4(entry.item.transaction_date)}수정 ${twoDigitSeq(entry.seq)}번 ${target.rest}`, usable = (entry) => entry.seq >= 1 && entry.seq <= 99, shownAs = (entry) => `${kakaoEditDayPrefixV4(entry.item.transaction_date)}${kakaoRowLabel(entry.item, entry.seq)}`;
  const listed = rows.flatMap((item, index) => (same(item) ? [{ item, seq: index + 1 }] : []));
  const others = recent.filter((item) => same(item) && !listed.some((entry) => String(entry.item.id) === String(item.id))).map((item) => ({ item, seq: 0 }));
  const count = listed.length + others.length, latest = same(row), ofToday = String(row.transaction_date || "") === formatDate(nowKstDate());
  if (latest && count === 1 && ofToday) return null;
  if (!count) return kakaoEditRowReplyV229148(env, "handled", [shownAs({ item: row, seq }), `보낸 내용(‘${word}’)과 달라서 고치지 않았어요. 이 기록이 맞다면 이렇게 보내 주세요.`, command({ item: row, seq }), "다른 기록이면 ‘오늘기록’ 으로 번호를 봐 주세요."].join("\n"), [look]);
  const shown = [...listed.slice(-3), ...others.slice(0, 2)], numbered = shown.filter(usable), first = numbered.find((entry) => String(entry.item.id) === String(row.id)) || numbered.at(-1);
  const listOf = (entries) => [...new Set(entries.map((entry) => `${kakaoEditDayPrefixV4(entry.item.transaction_date).trim() || "오늘"}기록`.replace("일기록", "일 기록")))], days = listOf(shown.filter((entry) => !usable(entry)));
  const why = count > 1 ? `‘${word}’ 기록이 ${count}건이라 고치지 않았어요. 고칠 기록의 번호로 보내 주세요.`
    : `${latest ? "오늘 날짜의 기록이" : "바로 앞에 적은 기록이"} 아니라서 고치지 않았어요. 이 기록이 맞다면 ${first ? "이렇게 보내" : `‘${days[0]}’ 으로 번호를 봐`} 주세요.`;
  return kakaoEditRowReplyV229148(env, "handled", [...shown.map(shownAs), why, ...(first ? [command(first)] : []), ...(count > 1 && days.length ? [`번호가 없는 기록은 ‘${days.join("’·‘")}’ 으로 번호를 봐 주세요.`] : [])].join("\n"),
    [...numbered.map((entry) => [command(entry), command(entry)]), ...listOf(shown).filter((day) => day !== "오늘기록").map((day) => [day, day]), look]);
}

async function handleKakaoEditCommandV4(env, ctx) {
  const { utterance, household, user, kakaoUserKey, payload, origin } = ctx;
  const raw = normalizeText(utterance);
  // 고치기·지우기·되살리기 명령으로 확인된 뒤에만 권한을 읽는다(조회·안내는 그대로).
  const refuseRecordChange = async () => {
    const text = await kakaoRecordChangeRefusalTextV4(env, household, ctx.role);
    return text ? kakaoText(text) : null;
  };

  if (isKakaoEditGuideCommand(raw)) return kakaoText(kakaoEditGuideText(origin));

  // V22.9.185 N27: 여러 번호를 한꺼번에 지우려는 말은 지우지 않고, 한 건씩·큰 번호부터 보내라고 알린다(날짜 머리는 예문에 그대로 붙인다).
  const manyDeleteV229185 = splitKakaoEditDatePrefixV4(normalizeText(String(ctx.originalUtteranceV229163 || utterance || "").replace(/(\d\s*번?)\s*[~∼〜～]\s*(?=\d)/g, "$1부터 "))), manyV229185 = manyDeleteV229185.dateError ? null : kakaoManyDeleteV229185(manyDeleteV229185.body);
  if (manyV229185) {
    const head = manyDeleteV229185.prefix ? `${manyDeleteV229185.prefix} ` : "", rest = manyV229185.seqs.slice(1, 4).map((n) => `${twoDigitSeq(n)}번`).join(", ");
    return kakaoEditRowReplyV229148(env, "hint", `기록은 한 번에 한 건씩 지워요. 지우면 뒤 번호가 당겨지니 큰 번호부터 보내 주세요.\n예) ${head}삭제 ${twoDigitSeq(manyV229185.seqs[0])}번\n그다음은 ${rest}${manyV229185.seqs.length > 4 ? " …" : ""} 차례예요. 아직 지운 기록은 없어요.`, [["오늘기록", "오늘기록"]]);
  }

  if (isKakaoDailyListCommand(raw)) {
    // V22.9.76 카카오 감사 6: "어제기록"·"그제기록"·"7월7일기록"처럼 붙여 쓰면 날짜를 못 읽어 오늘 목록을 보였다.
    // 날짜 부분과 뒤의 ‘기록·내역·목록’을 띄어 읽는다.
    const date = extractDate(raw.replace(/\s*(기록|내역|목록)(\s*(?:보기|보여줘|알려줘))?$/, " $1"));
    if (!date) return kakaoText("달력에 없는 날짜라서 기록을 찾지 않았어요.\n예: 어제 기록 보기 · 7월 10일 기록 보기");
    const listedAt = Date.now();
    const rows = await getDailyKakaoRows(env, household.id, user.id, kakaoUserKey, date);
    // V22.9.185 N23. V22.9.191: 답이 실제로 나간 뒤에, 답이 줄인 번호를 빼고 적는다.
    const markSeenV229191 = (omitted = 0) => whenKakaoShownV229191(kakaoShownTalkV229191(env, ctx), () => rememberKakaoDayListSeenV229185(kakaoDayListScopeV229185(ctx), household.id, date, listedAt, omitted));
    if (!rows.length) { markSeenV229191(); rememberKakaoShownListV229191(kakaoShownTalkV229191(env, ctx), date, []); } // V22.9.191: 빈 날을 봤으면 앞서 본 번호는 이제 없다
    // V22.9.72: 빈 날은 짧게 알리고 맨 아래 ‘기록하기’ 버튼으로 잇는다(2026-10-20 디자이너 피드백).
    // V22.9.80 T-10: 그날 기록은 500건까지만 읽는다. 그 한도에 닿았으면 뒤쪽 기록이 목록에 없을 수 있다고 한 줄로 말한다(추가 조회 없음).
    // V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 이 목록은 그날 가계부 기록 전체다(V22.9.76 감사 7 부터 134 까지는 내 기록만 보였다).
    // 번호는 누가 보든 같다. 다른 사람의 기록이 섞인 날에는 줄마다 지출자(수입자) 이름을 붙이고 머리에 한 줄로 알린다(단톡방에서는 이 답을 모두가 본다 —
    // ‘나’ 가 아니라 이름이다). 모두 내 기록인 날(혼자 쓰는 가계부 포함)의 목록은 예전 모양 그대로다. 이름표를 늦게 읽으면 이름 없이 보인다.
    // V22.9.179(설계서 4-3): 단톡방 답에는 가계부 줄을 싣지 않고, 1:1 은 가계부가 둘 이상일 때만(호출부가 넘긴 값 — 넘기지 않으면 예전처럼) 싣는다.
    const inRoom = !!(household?.bot_group_key || getKakaoBotGroupKey(payload));
    const householdShown = !inRoom && ctx.multipleHouseholdsV229179 !== false;
    // V22.9.179(설계서 6절 F5): 조회 전용 구성원(이미 아는 역할)에게는 수정·삭제 안내를 싣지 않는다. ‘기록만’ 구성원은 그 정책을 알려면 설정을 한 번 더 읽어야 해서
    // (방 설정 사본은 기록 말에만 읽는다 — skill-handler.js roomRecordRead) 예전처럼 안내를 보이고, 고치려 하면 그때 권한을 읽어 막는다(DB 호출을 늘리지 않는다).
    const role = String(ctx.role || household?.role || "").toLowerCase();
    // V22.9.179 Codex 처음 검토(제품 P2-11): 조회 전용 구성원의 빈 날에는 기록을 권하지 않는다(‘지금 내역을 기록해 보세요.’·예시·[기록하기] 없이 — 기록할 수 없다).
    if (!rows.length && role === "viewer") return kakaoText([`🧾 ${kakaoDayLabelV229179(date) || date} 기록`, ...(householdShown ? [`가계부: ${household.name || "가계부"}`] : []), "아직 기록이 없어요."].join("\n"));
    if (!rows.length) return kakaoNextStepReply([`🧾 ${kakaoDayLabelV229179(date) || date} 기록`, ...(householdShown ? [`가계부: ${household.name || "가계부"}`] : []), "아직 기록이 없어요.", "지금 내역을 기록해 보세요.", "예) @말해가계부 커피 4500원"].join("\n"), payload);
    const limitLine = kakaoDailyLimitLineV22980(rows.dailyLimit);
    const namesPromise = kakaoOwnerNamesPromiseV229135(env, household.id, rows, user.id);
    const names = namesPromise ? await optionalWithin(namesPromise, KAKAO_OWNER_NAMES_WAIT_MS_V229135, null) : null;
    // V22.9.179: 단톡방은 줄마다 이름이 있으면 머리 줄(‘구성원 모두의 기록이에요 · 괄호 안은 …’)을 뺀다. 이름을 늦게 읽은 날은 섞였다는 표시로 머리 줄을 둔다.
    // V22.9.179 Codex 처음 검토(제품 P2-4): 머리 줄은 다른 사람의 기록 모두에 이름이 붙을 때만 뺀다 — 기록을 남긴 사람이 나가 명단에 없으면 그 줄에는 이름이 없다.
    const everyNamed = !!names && safeArray(rows).every((row) => String(row?.user_id || "") === String(user.id || "") || kakaoRowOwnerSuffixV229135(row, names));
    const headLine = !namesPromise ? "" : names ? (inRoom && everyNamed ? "" : "구성원 모두의 기록이에요 · 괄호 안은 지출자(수입은 수입자)") : "구성원 모두의 기록이에요";
    // T2: 오늘이 아닌 날의 목록은 안내에도 그 날짜를 붙인다. 날짜 없는 "삭제 01번"은 오늘의 01번이다.
    const dayPrefix = kakaoEditDayPrefixV4(date);
    const webLink = origin ? `${origin}${myReturnLocation(date.slice(0, 7), household.id)}` : "";
    const seen = { omitted: 0 }, listed = kakaoDailyListTextV4({ date, householdName: household.name, headLine, limitLine, rows, dayPrefix, webLink, names, inRoom, householdShown, showGuide: role !== "viewer", seen });
    markSeenV229191(seen.omitted);
    rememberKakaoShownListV229191(kakaoShownTalkV229191(env, ctx), date, rows, seen.omitted); // V22.9.191: 답에 보인 번호만
    await keepKakaoListSeenV229194(env, kakaoShownTalkV229191(env, ctx), date, listedAt, seen.omitted); // V22.9.194: 번호가 바뀐 뒤 다시 본 목록이면 다른 Worker 도 안다
    return kakaoEditRowReplyV229148(env, "handled", listed);
  }

  const restoreTarget = parseKakaoRestoreCommandV4(raw);
  if (restoreTarget) {
    if (restoreTarget.invalidSeq) return kakaoText(kakaoEditTargetRejectTextV4({ seq: 0 }));
    { const refused = await refuseRecordChange(); if (refused) return refused; }
    let outcome = null;
    // V22.9.148(Codex 8차 검토 — V148:C-91): 복구하지 못한 답의 관제 결과는 거래 넣기의 단계로 정한다(마지막 오류가 아니라). 넣기를 보냈는데 결과를 모르는 채로
    // 다시 읽기까지 실패하면 그 오류만 바깥으로 나와 저장 실패로 셌고, 잠금 함수의 503(넣기를 시작도 하지 않음)은 그 함수의 ‘결과 모름’ 으로 결과 모름으로 셌다.
    // 실패한 결과는 넣기의 결과를 모르는지(writeUnknown)를 함께 돌려준다(kakao/edit-session-v4.js kakaoRestoreFailedNluV229148). 답 글은 그대로다.
    let restoreStage = "before_write";
    try {
      // S1·T4: 버퍼 읽기·복구·버퍼 정리를 한 잠금 안에서 한다. 겹친 두 "복구"가 같은 기록을 두 번 넣지 못한다.
      outcome = await withKakaoEditUndoLeaseV4(env, kakaoUserKey, payload, async ({ assertFresh }) => {
        const items = await readKakaoEditUndoItemsV4(env, kakaoUserKey, payload);
        // 번호가 겹치면 가장 최근에 지운 것부터 되돌린다. 지운 순서의 역순이 사용자가 기대하는 순서다.
        // V22.9.79 감사 B-9: 복구 버퍼는 가계부와 상관없이 한 사람·한 대화에 하나라, 다른 가계부에서 같은 번호를 더 나중에 지웠으면
        // "복구 01번"이 그쪽 기록을 먼저 잡아 지금 가계부의 01번을 영영 되살릴 수 없었다. 번호를 붙인 복구는 지금 가계부에서 지운 것 중에서
        // 먼저 고르고, 그 번호가 지금 가계부에는 없을 때만 다른 가계부의 기록(아래 안내만 하고 되살리지 않는다)을 잡는다.
        // 번호 없는 "복구"는 가장 최근에 지운 것 그대로다 — 다른 가계부 것이면 어느 쪽을 뜻하는지 모르므로 되살리지 않고 안내한다.
        const ownHousehold = (item) => String(item?.row?.household_id || household.id) === String(household.id);
        const numbered = restoreTarget.seq ? items.filter((item) => Number(item.seq || 0) === restoreTarget.seq) : [];
        const undo = restoreTarget.seq ? (numbered.find(ownHousehold) || numbered[0]) : items[0];
        if (!undo) return { kind: "empty" };
        // T12: 지운 가계부와 지금 가계부가 같을 때만 되살린다. 지금 가계부의 쓰기 권한은 위 라우터가 이미 확인했다.
        const targetHouseholdId = String(undo.row.household_id || household.id);
        if (targetHouseholdId !== String(household.id)) return { kind: "other_household", undo, ownSeq: Number(items.find(ownHousehold)?.seq || 0) };
        const body = kakaoRestoreRowV4(undo.row, household.id);
        // 직전 시도가 응답 단계에서만 실패해 이미 복구됐을 수 있으므로 먼저 존재를 확인한다.
        let restored = body.id ? await getKakaoRowById(env, targetHouseholdId, user.id, kakaoUserKey, body.id) : null;
        if (!restored) {
          assertFresh();
          try {
            if (["my_import", "backup_import_v19_3"].includes(body.source)) {
              if (!body.id || importStorageTextIssue(body)) throw new Error("import_restore_fields_invalid");
              await commitImportedTransactionRows(env, targetHouseholdId, [body]);
              restoreStage = "write_unknown"; // 넣기는 받아들여졌다 — 아래 확인을 마치기 전까지는 넣었는지 모른다(V148:C-91)
              const found = await reconcileImportedTransactionIds(env, targetHouseholdId, [body]);
              if (!found.has(String(body.id))) throw Object.assign(new Error("import_restore_unconfirmed"), { uncertain_write: true });
              restored = body;
            } else {
              const inserted = await supabase(env, "/rest/v1/transactions", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(body) });
              restored = (Array.isArray(inserted) && inserted[0]) || body;
            }
          } catch (err) {
            // T4: 결과를 모르거나 같은 id 가 이미 있으면 다시 넣지 않고 id 로 확인한다. id 를 뺀 재삽입은 중복을 만든다.
            if (!body.id || (!isUncertainStorageWrite(err) && !isUniqueConstraintError(err))) return { kind: "failed", undo, error: err, writeUnknown: restoreStage === "write_unknown" || isUncertainStorageWrite(err) };
            if (isUncertainStorageWrite(err)) restoreStage = "write_unknown";
            restored = await getKakaoRowById(env, targetHouseholdId, user.id, kakaoUserKey, body.id);
            restoreStage = "write_checked";
            // V22.9.119 O-1 후속(독립 검토 B): 같은 id 가 아니라 같은 날·같은 문장·같은 금액의 다른 내 카카오 기록 때문에 운영 유니크 인덱스가 거절했다.
            // 다시 보내도 같으므로 ‘잠시 후 다시’ 가 아니라 그 사실을 답한다(복구 목록은 그대로 둔다).
            // 후속 2(재검토 P3): 이 기록이 목록에 남아 번호 없는 ‘복구’ 는 늘 이 기록을 고른다. 번호를 붙이면 다른 기록이 골라지는 번호(위 고르기 규칙으로
            // 그 번호의 첫 기록이 이 가계부의 다른 기록인 것, 최대 셋)를 답에 알린다. 같은 번호의 앞 기록이 이 기록이면 그 번호는 알리지 않는다.
            if (!restored && isKakaoRequestUniqueConflictV229119(err)) {
              const seqs = [...new Set(items.map((item) => Number(item?.seq || 0)).filter((seq) => seq >= 1))].filter((seq) => {
                const pick = items.filter((item) => Number(item?.seq || 0) === seq).find(ownHousehold);
                return !!pick && pick !== undo;
              });
              return { kind: "same_text_exists", undo, error: err, otherSeqs: seqs.slice(0, 3) };
            }
            if (!restored) return { kind: "failed", undo, error: err, writeUnknown: isUncertainStorageWrite(err) };
          }
        }
        if (["my_import", "backup_import_v19_3"].includes(body.source) && myImportStoredValue(restored) !== myImportStoredValue(body)) return { kind: "failed", undo, error: new Error("import_restore_unconfirmed"), writeUnknown: false };
        // 실제 복구가 확인된 이 한 건만 뺀다. 같은 잠금 안에서 읽은 목록을 쓰므로 다른 삭제분을 지우지 않는다.
        try {
          assertFresh();
          await writeKakaoEditUndoItemsV4(env, kakaoUserKey, payload, items.filter((item) => item !== undo));
        } catch (_) {}
        return { kind: "restored", undo, restored };
      });
    } catch (err) {
      // V22.9.79 감사 B-8: 잠금을 못 잡은 요청(settings_rmw_busy)은 아무것도 읽지도 쓰지도 않았다. 다른 요청이 같은 버퍼를 쥐고 있었다는 뜻이라
      // 그 요청이 방금 기록을 되살렸을 수 있다 — 아래 답장이 구분해서 말한다.
      // 잠금·버퍼 읽기·넣기 전 확인의 실패(넣기를 시작하지 않음)는 저장 실패, 넣기의 결과를 모르는 채 다시 읽기까지 실패한 것(위 restoreStage)은 결과 모름이다.
      outcome = { kind: "failed", undo: null, error: err, busy: /settings_rmw_busy/.test(safeError(err)), writeUnknown: restoreStage === "write_unknown" };
    }
    // V22.9.135 N-2: 구성원이 다른 사람의 기록도 지우게 됐다. 복구 목록은 지운 사람마다 따로라(같은 방이라도), 내가 지우지 않은 기록은 내 ‘복구’ 로 되살릴 수 없다고 말한다.
    if (outcome.kind === "empty") return kakaoText("복구할 삭제 기록이 없어요.\n복구는 기록을 지운 사람이 삭제 직후 안내된 번호로 할 수 있어요. ‘오늘기록’으로 현재 기록을 확인해 주세요.");
    if (outcome.kind === "other_household") {
      // V22.9.79 감사 B-9: 지금 가계부에서 지운 기록이 따로 있으면 그 번호를 알려 준다(다른 가계부 기록을 건드리지 않고 이 가계부 기록만 안내).
      const ownHint = outcome.ownSeq ? `\n지금 가계부에서 지운 기록은 ‘복구 ${twoDigitSeq(outcome.ownSeq)}번’으로 되살릴 수 있어요.` : "";
      // V22.9.81 U-13: 번호 없이 지운 기록(번호를 몰랐던 ‘방금 삭제’)은 ‘복구 00번’이 아니라 ‘복구’로 안내한다.
      return kakaoText(`이 기록은 ‘${outcome.undo.household_name || "다른 가계부"}’에서 지웠어요. 지금 가계부(‘${household.name || "가계부"}’)에는 되살리지 않았어요.\n그 가계부에서 다시 ‘${Number(outcome.undo.seq || 0) >= 1 ? `복구 ${twoDigitSeq(Number(outcome.undo.seq))}번` : "복구"}’을 보내 주세요.${ownHint}`);
    }
    if (outcome.kind === "same_text_exists") {
      rememberOpsEvent({ kind: "kakao_same_text_exists", severity: "info", path: "/skill", method: "POST", detail: "restore" });
      const otherSeqs = Array.isArray(outcome.otherSeqs) ? outcome.otherSeqs : [];
      return kakaoEditRowReplyV229148(env, "handled", [
        "같은 내용의 기록이 이미 있어 복구하지 않았어요.",
        `복구하려던 기록: ${kakaoRowLabel(outcome.undo.row, outcome.undo.seq)}`,
        `‘${kakaoEditDayPrefixV4(outcome.undo.row?.transaction_date) || "오늘 "}기록 보기’로 같은 내용의 기록을 확인해 주세요.`,
        ...(otherSeqs.length ? [`이 기록은 복구 목록에 남아 있어요. 다른 삭제 기록은 ${otherSeqs.map((seq) => `‘복구 ${twoDigitSeq(seq)}번’`).join("·")}으로 되살릴 수 있어요.`] : []),
      ].join("\n"));
    }
    if (outcome.kind !== "restored") {
      // V22.9.148(Codex 8차 검토 — V148:C-90): 이 답은 요청 집계(skill-handler.js — record_nlu_metric 한 번)가 표시로 오류(저장 실패·결과 모름)로 센다. 앞 판들은
      // 여기서 수정 흐름의 진단(logKakaoEditTelemetryV4 — 같은 저장 함수)을 한 번 더 써 한 요청이 오류 두 줄이 됐다(7차 고침 전에는 오류 한 줄 + 처리함 한 줄).
      return kakaoEditRowReplyV229148(env, kakaoRestoreFailedNluV229148(outcome), kakaoRestoreDelayedTextV4(restoreTarget, outcome));
    }
    const restored = outcome.restored;
    // V22.9.81 U-13: 번호를 모르면 지어낸 ‘01번’ 없이 적는다. 되살린 뒤의 번호 조회가 실패해도 복구는 끝났으므로 답장을 실패로 바꾸지 않는다
    // (실패 답장을 보고 ‘복구’를 다시 보내면 그다음 삭제 기록까지 되살아난다).
    // V22.9.135 N-2: 다른 사람의 기록을 되살렸으면 기록 줄에 그 기록의 지출자 이름을 붙인다(번호를 읽는 동안 함께 읽는다 — 늦으면 이름 없이).
    const namesPromise = kakaoOwnerNamesPromiseV229135(env, household.id, [restored], user.id);
    const seq = (await dailySeqForKakaoRow(env, household.id, user.id, kakaoUserKey, restored).catch(() => 0)) || Number(outcome.undo.seq || 0);
    const ownerSuffix = namesPromise ? kakaoRowOwnerSuffixV229135(restored, await optionalWithin(namesPromise, KAKAO_OWNER_NAMES_WAIT_MS_V229135, null)) : "";
    rememberKakaoShownNumberV229191(kakaoShownTalkV229191(env, ctx), restored.transaction_date, seq, restored); // V22.9.191
    // V22.9.80 T-13: 지울 때 버퍼에 적은 환불 연결은 복구로 되살아나지 않는다(연결은 삭제와 함께 지워졌다). 답장이 그 사실을 말한다.
    return kakaoEditRowReplyV229148(env, "handled", `↩️ ${kakaoEditDayPrefixV4(restored.transaction_date)}기록을 복구했어요.\n${kakaoRowLabel(restored, seq)}${ownerSuffix}${kakaoRefundLinkUndoNoteV4(outcome.undo?.refund_links, "restore")}`);
  }

  const deleteTarget = parseKakaoDeleteCommandV4(raw);
  if (deleteTarget) {
    const rejected = kakaoEditTargetRejectTextV4(deleteTarget);
    if (rejected) return kakaoText(rejected);
    { const refused = await refuseRecordChange(); if (refused) return refused; }
    // V22.9.167 검토 R1-13: 오래된 ‘방금’ 답의 예문이 지우기 하나가 되게 하려던 일을 함께 넘긴다.
    // V22.9.185 N32: 번호만 적었으면 다른 날 기록의 수정 창이 열려 있는지 함께 읽어 본다(읽지 못하면 어느 날의 번호인지 몰라 지우지 않는다).
    const windowRead = kakaoBareNumberV229185(deleteTarget) ? getKakaoEditSessionV4(env, kakaoUserKey, payload).catch(() => undefined) : null;
    // V22.9.194: 최근 10분에 그날 번호가 바뀌었는지 이력에서 함께 읽는다(번호만 적은 말 — 금액이나 ‘지금’ 을 붙인 말은 보인 적이 없으면 아래에서 늘 묻는다).
    const movesRead = deleteTarget.latest || deleteTarget.nowNumberV229185 || deleteTarget.amountV229185 !== undefined ? null : readKakaoMovesV229194(env, household.id);
    const { row, rows, seq, dailyLimit, ambiguousText, failedText, dayCount } = await resolveKakaoEditTargetRowV4(env, ctx, { ...deleteTarget, staleActionV229167: "delete" });
    if (failedText) return kakaoEditRowReplyV229148(env, "read_failed", failedText); // V148:C-78
    // V22.9.185 N23: 지우기 전 번호로 센 말이면 지우지 않고 묻는다. 그 번호가 지금 없으면(끝 번호가 당겨졌다) 복구 목록을 한 번 읽어 어느 기록이 됐는지 알린다.
    const priced = deleteTarget.amountV229185 !== undefined; // ‘02번 9000원 삭제’
    const shift = deleteTarget.latest ? null : { ...kakaoShiftContextV229185(ctx, { rows, date: deleteTarget.date, seq }), again: deleteTarget.amountV229185 };
    // V22.9.191: ‘지금 삭제 01번’ 이나 날짜를 붙인 말이 바로 앞 물음에 보인 그 기록이면 다시 묻지 않는다. ‘지금’ 이 붙었는데 보인 적이 없는 기록이면 그 기록을 보이고 한 번 묻는다.
    const confirmed = !!shift && await kakaoConfirmedNumberV229191(env, ctx, deleteTarget, row, true);
    if (row && shift && deleteTarget.nowNumberV229185 && !confirmed) return kakaoNowNumberAskV229191(env, ctx, raw, deleteTarget, row, { erase: true });
    if (movesRead) {
      const moves = await movesRead;
      if (row && !moves) return kakaoEditRowReplyV229148(env, "read_failed", KAKAO_NUMBER_UNREAD_TEXT_V229185);
      Object.assign(shift, await kakaoMovedShiftV229194(env, ctx, deleteTarget, shift, moves, row));
    }
    if (!row && shift) {
      const items = await readKakaoEditUndoItemsV4(env, kakaoUserKey, payload).catch(() => []), shifted = kakaoShiftedByUndoV229185(items, shift);
      if (shifted) return kakaoShiftedNumberReplyV229185(env, ctx, raw, deleteTarget, shifted, { erase: true });
      for (const found of [kakaoShownFoundV229191(env, ctx, deleteTarget, rows, shift), kakaoMovedFoundV229194(shift, items)]) {
        const shown = await kakaoShownNumberAskV229191(env, ctx, raw, deleteTarget, rows, found, { erase: true });
        if (shown) return shown;
      }
    }
    if (!row) return ambiguousText ? kakaoEditRowReplyV229148(env, "handled", ambiguousText) : kakaoText(kakaoEditRowNotFoundTextV4(deleteTarget, dailyLimit, { dayCount }));
    // V22.9.185 Codex ④: 번호와 금액을 적은 삭제(번호 물음의 단추)는 지금 그 번호의 금액이 같을 때만 지운다 — 이미 지운 뒤 다시 눌러도 다음 기록은 그대로다.
    if (priced && Math.round(Number(row.amount)) !== deleteTarget.amountV229185) rememberKakaoShownRowsV229191(env, ctx, [{ item: row, seq }]); // V22.9.191: 아래 답이 지금 그 번호의 기록을 보인다
    if (priced && Math.round(Number(row.amount)) !== deleteTarget.amountV229185) return kakaoEditRowReplyV229148(env, "edit_target_changed", `${twoDigitSeq(seq)}번은 ${numberWithCommas(deleteTarget.amountV229185)}원 기록이 아니라서 지우지 않았어요.\n지금 ${twoDigitSeq(seq)}번: ${kakaoRowShortV229185(row)}\n번호는 지울 때마다 당겨져요. ‘${kakaoEditDayPrefixV4(deleteTarget.date) || "오늘 "}기록’ 으로 지금 번호를 봐 주세요.`, [[`${kakaoEditDayPrefixV4(deleteTarget.date) || "오늘 "}기록`, `${kakaoEditDayPrefixV4(deleteTarget.date) || "오늘 "}기록`]]);
    if (windowRead && await windowRead === undefined) return kakaoEditRowReplyV229148(env, "read_failed", KAKAO_NUMBER_UNREAD_TEXT_V229185);
    const otherDay = windowRead && !confirmed ? await kakaoOtherDayNumberReplyV229185(env, ctx, await windowRead, raw, { row, seq }, { erase: true }) : null;
    if (otherDay) return otherDay;
    // V22.9.191: 다른 날의 번호를 봤으면 여기서 묻는다. 같은 날의 번호가 어긋난 것은 지우기 직전에(내가 지워 당겨진 번호의 물음이 먼저다 — deleteKakaoRowWithUndoV4) 묻는다.
    const shownFound = shift && !confirmed ? kakaoShownFoundV229191(env, ctx, deleteTarget, rows, shift) : null;
    const shownDay = shownFound?.day ? await kakaoShownNumberAskV229191(env, ctx, raw, deleteTarget, rows, shownFound, { erase: true }) : null;
    if (shownDay) return shownDay;
    if (shift && shownFound && !shownFound.day) shift.shownV229191 = shownFound;
    else if (shift && priced && !confirmed) shift.unseenV229191 = !kakaoShownKnownV229191(kakaoShownTalkV229191(env, ctx), deleteTarget.date, row, seq) && !await useKakaoAskedV229193(env, kakaoShownTalkV229191(env, ctx), deleteTarget.date, seq, row, true); // 물은 답이 ‘지금 NN번’ 으로 보인 기록이면 다시 묻지 않는다
    // V22.9.135 N-2: 다른 사람의 기록을 지우면 답의 기록 줄에 그 기록의 지출자 이름을 붙인다. 이름표는 지우는 동안 함께 읽는다(늦으면 이름 없이).
    const namesPromise = kakaoOwnerNamesPromiseV229135(env, household.id, [row], user.id);
    let deleted = null;
    try {
      // Codex 재검토 P1-05: 금액을 적은 삭제는 지우는 순간에도 읽은 값 그대로일 때만 지운다(수정 창의 삭제와 같은 조건부 삭제) — 그사이 고친 기록을 지우고 ‘복구’ 가 옛 금액으로 되돌렸다.
      deleted = await deleteKakaoRowWithUndoV4(env, { kakaoUserKey, payload, householdId: household.id, householdName: household.name, userId: user.id, role: ctx.role, shift: confirmed ? null : shift, onlyUnchanged: priced, untoldV229194: !safeArray(rows)[seq] }, row, seq);
    } catch (err) {
      if (err?.kakaoDeleteShifted?.shownV229191) return kakaoShownNumberAskV229191(env, ctx, raw, deleteTarget, rows, err.kakaoDeleteShifted.shownV229191, { erase: true });
      if (err?.kakaoDeleteShifted?.unseenV229191) return kakaoNowNumberAskV229191(env, ctx, raw, deleteTarget, row, { erase: true });
      if (err?.kakaoDeleteShifted) return kakaoShiftedNumberReplyV229185(env, ctx, raw, deleteTarget, err.kakaoDeleteShifted, { erase: true });
      const failed = kakaoEditDeleteFailedReplyV229148(err, row, seq); // 관제 결과는 갈래마다(V148:C-73)
      return kakaoEditRowReplyV229148(env, failed.nlu, failed.reply);
    }
    rememberKakaoShownNumberV229191(kakaoShownTalkV229191(env, ctx), row.transaction_date, seq, safeArray(rows)[seq] || null, row); // V22.9.191: 지운 답이 그 번호의 새 기록을 알린다
    const ownerSuffix = namesPromise ? kakaoRowOwnerSuffixV229135(row, await optionalWithin(namesPromise, KAKAO_OWNER_NAMES_WAIT_MS_V229135, null)) : "";
    // 삭제는 끝났다. 남은 세션 정리가 실패해도 "다시 보내 주세요"로 바뀌면 안 된다(다시 보내면 다음 번호가 지워진다).
    // V22.9.126 FC-19: 고치기와 같게 한 번 더 써 본다. 두 번 다 실패했을 때만 남은 세션으로 줄을 고르고(3차 검토 — V22.9.185: 위에서 읽어 둔 창이 있으면 다시 읽지 않는다),
    // 그 읽기도 실패하면 정리가 지우기 전에 본 이 isolate 의 힌트로 판단한다(4차 검토 — 저장소가 실패하는 동안에도 창은 남아 있을 수 있다).
    const hinted = hasKakaoEditSessionHint(kakaoUserKey, payload);
    const closeError = await closeKakaoEditSessionV229126(env, kakaoUserKey, payload);
    const deletedText = kakaoEditDeletedTextV4(row, seq, deleted?.refund_links, ownerSuffix, safeArray(rows)[seq] || null);
    const stale = closeError ? await (windowRead || getKakaoEditSessionV4(env, kakaoUserKey, payload).catch(() => undefined)) : null;
    const line = stale === undefined ? (hinted ? KAKAO_EDIT_CLOSE_FAILED_LINE_V229126 : "") : kakaoEditCloseFailedLineV229126(stale, { goneEntryId: row.id });
    return kakaoEditRowReplyV229148(env, "handled", line ? `${deletedText}\n${line}` : deletedText);
  }

  // V22.9.162 ③: 기타지출 저장 답의 분류 단추 글(1:1 ‘12월 5일 수정 01번 포케 분류 외식’·단톡방 ‘01번 포케 분류 외식’ — 단톡방은 오늘 기록만, 날짜가 없으면 오늘).
  // 번호는 그날 가계부 전체 순서라 앞 기록을 지우면 당겨진다. Codex 처음 검토(P1): 그 날짜·번호 기록이 단추를 만들 때와 같은 낱말(같은 함수·같은 결제수단 이름
  // 목록 — kakaoGuardedCategoryRowStatusV229162)을 내고 아직 기타지출인 지출일 때만 분류를 바꾸고 키워드를 기억한다. 어긋나면 기록도 키워드도 그대로 두고 다시
  // 확인해 달라고 한다(관제 = 되묻기 edit_target_changed — 예전에는 메모에 낱말이 들어 있기만 하면 고쳤고, 어긋난 답은 처리함으로 셌다). 이미 단추의 분류면(두 번
  // 누름) 그렇다고만 한다. 읽은 결제수단 목록은 고치는 창의 설정 읽기에 넘겨 다시 읽지 않는다(맞을 때의 DB 호출 수 = 예전). 그 밖은 ‘수정 01번 분류 외식’ 과 같은 길이다.
  // Codex 재검토(N4 P1): 기록 다시 읽기 → 아직 기타지출이고 낱말이 같은지 → 분류 쓰기 → 키워드 기억을 모두 그 가계부 잠금(household-settings-rmw:<가계부> — 키워드
  // 기억·방 연결 정리와 같은 잠금) 하나 안에서 한다. 예전에는 서로 다른 단추 둘을 거의 함께 누르면 둘 다 ‘기타지출’ 을 읽고 둘 다 성공으로 답해, 기록은 나중 쓰기의
  // 분류인데 키워드는 앞 쓰기의 분류에 남거나 두 답이 서로 다른 분류를 말했다. 이제 뒤 요청은 잠금을 못 잡으면 아무것도 바꾸지 않고 다시 눌러 달라고 하고, 잠금이
  // 풀린 뒤 다시 누르면 다시 읽은 기록으로 ‘지금 ‘외식’ 분류라 바꾸지 않았어요’ 가 된다. 쓰기는 읽은 분류·수정 시각이 그대로일 때만 바꾸는 조건부 쓰기다(웹 수정은
  // 이 잠금을 쓰지 않는다 — 그사이 웹에서 바뀌었으면 바꾸지 않고, 바꾼 요청만 기억한다). 잠금 안의 키워드 기억은 이 잠금을 넘겨받아 다시 잡지 않는다(잡기·가계부
  // 확인·풀기 셋이 잠금 밖 길보다 늘고, 기억할 때는 그만큼 기억 쪽에서 줄어든다). 잠금은 같은 isolate 의 다른 요청을 기다리지 않는다(localMutex 없음 — 안에서
  // 같은 잠금을 다시 찾는 길이 있어도 멈추지 않는다).
  // Codex 재검토(R2-3): 1:1 단추의 새 꼴은 다듬기 전 원문(ctx.originalUtteranceV229163 — skill-handler 의 utterance)이 단추 글과 같을 때만 받는다.
  const guarded = parseKakaoGuardedCategoryEditV229162(raw, { original: ctx.originalUtteranceV229163 });
  if (guarded) {
    const rejected = kakaoEditTargetRejectTextV4(guarded);
    if (rejected) return kakaoText(rejected);
    { const refused = await refuseRecordChange(); if (refused) return refused; }
    try {
      return await withHouseholdDatabaseLease(env, household.id, async ({ assertFresh }) => {
        const { row, seq, dailyLimit, ambiguousText, failedText } = await resolveKakaoEditTargetRowV4(env, ctx, guarded);
        if (failedText) return kakaoEditRowReplyV229148(env, "read_failed", failedText);
        if (ambiguousText) return kakaoEditRowReplyV229148(env, "handled", ambiguousText);
        const paymentAssets = row ? await fetchPaymentAssets(env, household.id).catch(() => []) : [];
        // V22.9.163 ⑤: 금액이 든 단추 글이면 그 기록의 금액도 같아야 한다(메모가 같은 두 기록 — V162 남김 F-1). Codex 처음 검토 P1-2: 표식이 든 단추 글이면 그 기록 id 의
        // 표식도 같아야 한다(단추를 받은 뒤 고른 다른 가계부의 같은 날짜·번호 기록, 앞 기록을 지워 당겨진 메모·금액이 같은 기록 — 바꾸지 않는다).
        const status = row ? kakaoGuardedCategoryRowStatusV229162(row, guarded.word, { methods: kakaoKeywordMethodNamesV229162(paymentAssets), amount: guarded.amount, mark: guarded.mark }) : "word";
        if (row && status !== "match") rememberKakaoShownRowsV229191(env, ctx, [{ item: row, seq }]); // V22.9.191: 아래 답이 그 기록을 보인다(맞으면 바꾸는 길이 답을 보고 적는다)
        if (status === "category" && String(row.category || "") === guarded.category) {
          return kakaoEditRowReplyV229148(env, "handled", [kakaoRowLabel(row, seq), `이미 ‘${guarded.category}’ 분류예요. 아무것도 바꾸지 않았어요.`].join("\n"));
        }
        if (status === "category") {
          const command = `${guarded.prefix ? `${guarded.prefix} ` : ""}수정 ${twoDigitSeq(seq)}번 분류 ${guarded.category}`;
          return kakaoEditRowReplyV229148(env, "edit_target_changed", [kakaoRowLabel(row, seq), `지금 ‘${row.category}’ 분류라 바꾸지 않았어요. 바꾸려면 ‘${command}’ 라고 보내 주세요.`].join("\n"));
        }
        if (status !== "match") {
          const look = guarded.prefix ? `‘${guarded.prefix} 기록 보기’` : "‘오늘기록’";
          return kakaoEditRowReplyV229148(env, "edit_target_changed", [row ? kakaoRowLabel(row, seq) : "", `번호가 바뀌었어요. ${look} 에서 번호를 확인해 주세요.`].filter(Boolean).join("\n"));
        }
        const config = await buildKakaoEditConfigV4(env, household.id, "expense", { paymentAssets, strictCategories: true });
        // Codex 재검토(N8 P2): 단추를 만든 뒤 그 분류를 지웠으면(지금 고를 수 있는 분류가 아니면) 바꾸지도 기억하지도 않는다. 사용자 분류를 읽지 못했으면 그렇다고 한다.
        const selectable = kakaoGuardedCategorySelectableV229162(guarded.category, config);
        if (selectable === "unknown") return kakaoEditRowReplyV229148(env, "read_failed", [kakaoRowLabel(row, seq), KAKAO_GUARDED_CATEGORY_UNKNOWN_V229162].join("\n"));
        if (!selectable) return kakaoEditRowReplyV229148(env, "edit_target_changed", [kakaoRowLabel(row, seq), `‘${guarded.category}’ 분류가 지금 가계부 분류 목록에 없어 바꾸지 않았어요. ‘${guarded.prefix ? `${guarded.prefix} ` : ""}수정 ${twoDigitSeq(seq)}번 분류’ 로 지금 분류에서 골라 주세요.`].join("\n"));
        return startKakaoEditFlowV4(env, { ...ctx, guardedLeaseV229162: { assertFresh }, guardedV229162: guarded }, { row, seq, rest: guarded.rest, dailyLimit, config });
      });
    } catch (err) {
      if (/settings_rmw_busy/.test(safeError(err))) return kakaoEditRowReplyV229148(env, "flow_question", KAKAO_GUARDED_CATEGORY_BUSY_V229162);
      throw err;
    }
  }

  // V22.9.163(Codex 처음 검토 P1-3): 분류 단추를 닮았지만 받는 꼴이 아닌 말(범위 밖 금액·해나 ‘수정’·표식이 빠진 꼴·칸 이름으로 읽히는 낱말 —
  // edit-session-v4.js kakaoCategoryButtonLikeV229163)은 예전 고치기 길로 넘기지 않는다. 아무것도 바꾸지 않고(저장소 호출 없음) 다시 하는 법만 답한다.
  // Codex 재검토(R2-2): 여기서는 띄어 쓴 금액·한글 단위 금액도 단추를 닮은 말로 본다(wide — 열린 수정 창 비켜 가기는 좁은 꼴 그대로). R2-6: 번호가 1~99 밖이면
  // 다시 하는 법에 번호를 넣지 않는다(‘수정 (번호)번 분류 외식’ — 예전에는 100번에 ‘수정 01번 …’ 을 적어, 그 글을 그대로 보내면 01번이 바뀌었다).
  const buttonLike = kakaoCategoryButtonLikeV229163(raw, { original: ctx.originalUtteranceV229163, wide: true });
  if (buttonLike) {
    const rejected = kakaoEditTargetRejectTextV4(buttonLike);
    if (rejected) return kakaoText(rejected);
    const look = buttonLike.prefix ? `‘${buttonLike.prefix} 기록 보기’` : "‘오늘기록’";
    const seqText = buttonLike.seq >= 1 && buttonLike.seq <= 99 ? twoDigitSeq(buttonLike.seq) : "(번호)";
    const command = `${buttonLike.prefix ? `${buttonLike.prefix} ` : ""}수정 ${seqText}번 분류 ${buttonLike.category || "외식"}`;
    return kakaoEditRowReplyV229148(env, "edit_target_changed", [KAKAO_CATEGORY_BUTTON_LIKE_TEXT_V229163, `분류를 바꾸려면 ${look} 에서 번호를 확인하고 ‘${command}’ 처럼 보내 주세요.`].join("\n"));
  }

  // V22.9.165 K1(AGY 검토 12-07 A1-1 = V162:F-14·V163:F-1, N4·N6): 단톡방 기타지출 저장 카드의 첫 걸음 단추 ‘01번 모모 분류’(같은 꼴로 쓴 ‘수정 01번 모모 분류’ 도 — 오늘 기록).
  // 그날 그 번호 기록이 단추와 같은 낱말을 내고(단추를 만들 때와 같은 함수·결제수단 이름 목록) 아직 기타지출인 지출일 때만 수정 창의 분류 단계를 그 기록으로 연다 —
  // 답에 그 기록(메모·금액)과 분류 이름 단추(이름 = 보내는 글)를 보이고, 분류는 둘째 걸음(창이 받는 분류 이름·번호)에서 바뀐다. 둘째 걸음은 창이 쥔 기록 id·금액·수정
  // 시각이 그대로일 때만 조건부로 쓴다(applyKakaoEditFieldV4 — 그사이 지워지거나 바뀌면 바꾸지 않음). 어긋나면(지워짐·이미 다른 분류·낱말 다름) 아무것도 바꾸지 않고
  // 짧게 알린다(분류 단추 길과 같은 글). 예전에는 이 말이 ‘01번’ 고치기의 내용 짐작(‘혹시 내용을 '분류'로 바꾸는 건가요?’)이 되어 ‘네’ 하면 메모가 바뀌었다.
  // DB 호출: 결제수단 읽기를 창 설정 읽기에 넘겨 다시 읽지 않는다 — 예전 이 말(내용 짐작 창 열기)과 같은 수.
  const stepOpen = parseKakaoCategoryStepOpenV229165(raw);
  if (stepOpen) {
    { const refused = await refuseRecordChange(); if (refused) return refused; }
    const { row, seq, failedText } = await resolveKakaoEditTargetRowV4(env, ctx, stepOpen);
    if (failedText) return kakaoEditRowReplyV229148(env, "read_failed", failedText);
    const paymentAssets = row ? await fetchPaymentAssets(env, household.id).catch(() => []) : [];
    if (row) rememberKakaoShownRowsV229191(env, ctx, [{ item: row, seq }]); // V22.9.191
    const status = row ? kakaoGuardedCategoryRowStatusV229162(row, stepOpen.word, { methods: kakaoKeywordMethodNamesV229162(paymentAssets) }) : "word";
    if (status === "category") {
      return kakaoEditRowReplyV229148(env, "edit_target_changed", [kakaoRowLabel(row, seq), `지금 ‘${row.category}’ 분류라 바꾸지 않았어요. 바꾸려면 ‘수정 ${twoDigitSeq(seq)}번 분류’ 라고 보내 주세요.`].join("\n"));
    }
    if (status !== "match") return kakaoEditRowReplyV229148(env, "edit_target_changed", [row ? kakaoRowLabel(row, seq) : "", "번호가 바뀌었어요. ‘오늘기록’ 에서 번호를 확인해 주세요."].filter(Boolean).join("\n"));
    const config = await buildKakaoEditConfigV4(env, household.id, "expense", { paymentAssets });
    return openKakaoCategoryStepV229165(env, ctx, { row, seq, config });
  }

  const editTarget = parseKakaoEditCommandV4(raw);
  if (editTarget) {
    // V22.9.63 감사(1:1 1): "수정 01번 02번 금액 5000"처럼 번호가 둘 이상이면 어느 기록인지 정하지 않고 한 건씩 적어 달라고 한다.
    if (editTarget.multi || /^\d{1,2}\s*번(?=\s|$)/.test(String(editTarget.rest || ""))) return kakaoText("한 번에 한 건씩만 수정할 수 있어요. 번호 하나만 적어 주세요.\n예: 수정 01번 금액 5000");
    const rejected = kakaoEditTargetRejectTextV4(editTarget);
    if (rejected) return kakaoText(rejected);
    // V22.9.93 Q-25: ‘1번 취소’ 에 ‘01번 수정을 취소했어요’ 라고 답해 기록이 지워진 줄 알게 했다. 기록은 그대로라고 말한다.
    if (editTarget.seq && /^취소(?:요|\s*해\s*(?:요|줘요?|주세요)?|\s*할(?:게요?|래요?)|\s*합니다|\s*하기)?$/.test(String(editTarget.rest || ""))) {
      const shown = twoDigitSeq(editTarget.seq);
      return kakaoText(`${shown}번 기록은 그대로예요.\n지우려면 ‘${editTarget.prefix ? `${editTarget.prefix} ` : ""}삭제 ${shown}번’이라고 보내 주세요.`);
    }
    { const refused = await refuseRecordChange(); if (refused) return refused; }
    // V22.9.185 N23: 값까지 적은 번호 고치기(‘수정 02번 금액 5000’)는 바로 바뀌고 금액은 되돌릴 수 없다 — 지우기 전 번호로 센 말인지 함께 읽어 본다(복구 목록 한 번, 읽지 못하면 바꾸지 않는다).
    // 값 없는 ‘수정 02번’ 은 그 기록을 보여 주고 묻는 창이라 보지 않는다.
    // V22.9.191: 값이 아닌 말(‘02번 커피 삭제’)은 기록을 바꾸지 않고 보여 주기만 한다 — 어느 기록인지 물으면 알려 준 말을 보내도 아무 일이 없었다.
    // 칸을 짚은 불평(‘02번 금액 이상해’)은 그 칸을 고치는 창을 열어 다음 말이 기록을 바꾸므로 값까지 적은 말처럼 번호를 본다. ‘삭제’ 를 짚은 불평(‘02번 삭제 이상해’·‘삭제 아니야’)은 지우라는 말이 아니라 보여 주기만 한다(V22.9.190 까지 바로 지웠다).
    // ‘수정 01번 7’·‘수정 01번 삭제할게’ 는 지우는 말이다(erase) — 고치는지 물은 답으로 지울 수 없고, 물을 때도 지우기로 묻는다.
    const erase = isKakaoEditEraseV229191(editTarget.rest), complaint = editTarget.rest ? kakaoEditComplaintField(editTarget.rest) : "", deleteComplaint = !!complaint && tokenToField(complaint) === "delete", eraseGuide = erase || deleteComplaint;
    const notValue = !!editTarget.rest && isKakaoEditNotValue(editTarget.rest) && !/^구분(?:\s|$)/.test(editTarget.rest);
    const showOnly = notValue && (!complaint || deleteComplaint);
    const undoRead = !editTarget.latest && !editTarget.nowNumberV229185 && editTarget.rest && !showOnly ? readKakaoEditUndoItemsV4(env, kakaoUserKey, payload).catch(() => undefined) : null;
    const movesRead = undoRead ? readKakaoMovesV229194(env, household.id) : null, readAt = Date.now(); // V22.9.194: 지우기와 같다
    const { row, rows, recent, seq, dailyLimit, ambiguousText, failedText, dayCount } = await resolveKakaoEditTargetRowV4(env, ctx, editTarget);
    if (failedText) return kakaoEditRowReplyV229148(env, "read_failed", failedText); // V148:C-78
    if (undoRead && (await undoRead === undefined || await movesRead === undefined)) return kakaoEditRowReplyV229148(env, "read_failed", KAKAO_NUMBER_UNREAD_TEXT_V229185);
    // V22.9.191: 지우기와 같다 — 물음에 보인 그 기록이면 바로 고치고, ‘지금’ 이 붙었는데 보인 적이 없으면 한 번 묻는다(값 없는 ‘지금 수정 02번’ 은 그 기록을 보여 주는 창이라 그대로 연다).
    // V22.9.193: 적은 이름이 지금 그 번호의 기록이 아니면 아래 ‘보낸 내용과 달라서’ 답이 고칠 말을 바로 알려 준다 — 여기서 먼저 물으면 알려 준 말을 보내도 두 번 더 물었다. 이 말은 물은 기록인지 볼 것이 없다.
    const misnamed = !!row && !!editTarget.namedWord && !editTarget.latest && !notValue && !kakaoEditNamesRowV4(row, editTarget.namedWord);
    const confirmed = !!editTarget.rest && !misnamed && await kakaoConfirmedNumberV229191(env, ctx, editTarget, row, erase);
    if (row && editTarget.rest && !showOnly && editTarget.nowNumberV229185 && !confirmed && !misnamed) return kakaoNowNumberAskV229191(env, ctx, raw, editTarget, row, { erase });
    if (confirmed && !erase) await keepKakaoPickedV229194(env, kakaoShownTalkV229191(env, ctx), editTarget.date, seq, row, readAt); // V22.9.194: 고른 기록을 이어서 고칠 때 다른 Worker 도 다시 묻지 않는다
    const shift = undoRead && !confirmed ? kakaoShiftContextV229185(ctx, { rows, date: editTarget.date, seq }) : null;
    if (shift) Object.assign(shift, await kakaoMovedShiftV229194(env, ctx, editTarget, shift, await movesRead, row));
    const shifted = shift ? kakaoShiftedByUndoV229185(await undoRead, shift) : null;
    const shiftedPicks = shifted ? kakaoNamedPicksV229191(editTarget, erase, shifted) : null; // V22.9.191: 이름을 적었으면 이름이 맞는 기록만 고르게 한다
    if (shiftedPicks) return kakaoShiftedNumberReplyV229185(env, ctx, raw, editTarget, { ...shifted, ...shiftedPicks }, { erase });
    // V22.9.191: 값까지 적은 번호 고치기만 본다(값 없는 말은 그 기록을 보여 주고 묻는다). 다른 날 기록의 수정 창이 열려 있으면 그 창을 아는 V22.9.185 N32 의 물음이 먼저다.
    // ‘어제기록’ 을 본 뒤의 ‘수정 01번 날짜 어제’ 는 어제의 번호가 아니다(어제 기록을 어제로 옮길 까닭이 없다) — 어제는 빼고 본다.
    const toDay = /^(?:날짜|일자|날자)\s*(.+)$/.exec(String(editTarget.rest || ""))?.[1];
    const shownFound = shift ? kakaoShownFoundV229191(env, ctx, editTarget, rows, { skipDay: toDay && resolveKakaoEditDateV4(toDay), seenAt: shift.seenAt }) : null;
    if (shownFound) {
      const window = shownFound.day ? await getKakaoEditSessionV4(env, kakaoUserKey, payload).catch(() => null) : null;
      const shownAsk = window && !isSessionExpired(window) && kakaoEditDayPrefixV4(window.entryDate) && String(window.householdId || "") === String(household.id) ? null : await kakaoShownNumberAskV229191(env, ctx, raw, editTarget, rows, shownFound, { erase });
      if (shownAsk) return shownAsk;
    }
    // V22.9.194: 위에서 물을 것이 없었으면(다른 날의 번호로 보았는데 이어받은 기록이 없는 때 포함) 이력으로 한 번 더 본다.
    const movedAsk = shift ? await kakaoShownNumberAskV229191(env, ctx, raw, editTarget, rows, kakaoMovedFoundV229194(shift, await undoRead), { erase }) : null;
    if (movedAsk) return movedAsk;
    if (!row) return ambiguousText ? kakaoEditRowReplyV229148(env, "handled", ambiguousText) : kakaoText(kakaoEditRowNotFoundTextV4(editTarget, dailyLimit, { dayCount }));
    const bareNumber = !confirmed && kakaoBareNumberV229185(editTarget); // V22.9.185 N32
    // V22.9.93 Q-32: ‘방금 분류 이상해’ 는 그 칸을 다시 묻고, ‘아까 거 내용 뭐였지’ 는 기록을 보여 준다. 둘 다 값이 아니라 기록을 바꾸지 않는다.
    if (notValue) {
      if (!showOnly) return startKakaoEditFlowV4(env, ctx, { row, seq, rest: complaint, dailyLimit, bareNumber });
      rememberKakaoShownRowsV229191(env, ctx, [{ item: row, seq }]); // V22.9.191
      return kakaoEditRowReplyV229148(env, "handled", [kakaoRowLabel(row, seq), `기록은 그대로예요. ${eraseGuide ? "지우려면" : "바꾸려면"} 이렇게 보내 주세요.`, `${Number(seq) >= 1 ? `${kakaoEditDayPrefixV4(row.transaction_date)}${eraseGuide ? "삭제" : "수정"} ${twoDigitSeq(seq)}번` : "방금"}${eraseGuide ? (Number(seq) >= 1 ? "" : " 삭제") : " 내용 점심"}`].join("\n"));
    }
    // V22.9.93 Q-62: 말한 내용이 그 번호의 기록이 아니면 고치지 않는다(‘3번 버스 1400원으로’ 가 3번 김밥 기록의 금액을 덮어썼다. 금액은 ‘복구’ 로 되돌릴 수 없다).
    if (editTarget.namedWord && editTarget.latest) {
      const choice = kakaoLatestNamedChoiceV229186(env, { row, rows, recent, seq }, editTarget); // V22.9.186 K4: ‘방금 점심 8000 수정’
      const same = (item) => kakaoSameNameV229186(item, editTarget.namedWord), named = rows.flatMap((item, index) => (same(item) ? [{ item, seq: index + 1 }] : [])).slice(-3);
      if (choice) rememberKakaoShownRowsV229191(env, ctx, named.length || recent.some(same) ? named : [{ item: row, seq }]); // V22.9.191: 고르게 보인 번호(이름이 맞는 기록이 없으면 보인 그 기록)
      if (choice) return choice;
    } else if (editTarget.namedWord && !kakaoEditNamesRowV4(row, editTarget.namedWord)) {
      const shown = twoDigitSeq(seq);
      // 내가 방금 지워 번호가 당겨진 기록이거나 ‘지금’ 을 붙여 보낸 말이면(V22.9.193) 알려 준 말에 ‘지금’ 을 붙인다 — 붙이지 않으면 그대로 보내도 번호를 한 번 더 물었다.
      // 그 답은 물은 답과 같아 물은 그 사람 것으로만 적는다: 방이 함께 쓰는 본 번호의 기억까지 바꾸면, 앞서 다른 목록을 본 분의 ‘삭제 02번’ 이 묻지 않고 당겨진 기록을 지웠다.
      const now = shifted || editTarget.nowNumberV229185 ? "지금 " : "";
      if (now) await keepKakaoAskedV229193(env, kakaoShownTalkV229191(env, ctx), [{ date: row.transaction_date, seq, row }], erase);
      else rememberKakaoShownRowsV229191(env, ctx, [{ item: row, seq }]); // V22.9.191
      return kakaoEditRowReplyV229148(env, "handled", [kakaoRowLabel(row, seq), `보낸 내용(‘${editTarget.namedWord}’)과 달라서 고치지 않았어요. 이 기록이 맞다면 이렇게 보내 주세요.`, `${kakaoEditDayPrefixV4(row.transaction_date)}${now}수정 ${shown}번 ${editTarget.rest}`].join("\n"));
    }
    return startKakaoEditFlowV4(env, ctx, { row, seq, rest: editTarget.rest, dailyLimit, directed: editTarget.directed, bareNumber, latest: !!editTarget.latest });
  }

  // 번호 없는 "지출자 변경"/"지출자 엄마" — 방금 저장한 기록에 대해 같은 V4 경로로 처리
  if (isKakaoTransactionSpenderChangeCommand(raw)) {
    // V22.9.76 감사 B-4: 바꿀 수 없는 사람에게도 선택지 세션을 열어, 그 세션이 다음 명령(예산 등)을 ‘목록의 번호로
    // 골라주세요’로 삼켰다. 기록 수정 권한과 지출자 변경 권한(소유자·관리자)을 먼저 본다.
    { const refused = await refuseRecordChange(); if (refused) return refused; }
    // V22.9.167 K4: 번호 없는 지출자 변경도 ‘방금·아까’ 로 시작하면 저장 시각(24시간)을 본다.
    const { row, seq, dailyLimit, ambiguousText, failedText } = await resolveKakaoEditTargetRowV4(env, ctx, { latest: true, latestWord: kakaoLatestWordV229167(raw) });
    if (failedText) return kakaoEditRowReplyV229148(env, "read_failed", failedText); // V148:C-78
    if (!row) return ambiguousText ? kakaoEditRowReplyV229148(env, "handled", ambiguousText) : kakaoText("변경할 최근 기록이 없어요. 먼저 ‘오늘기록’에서 번호를 확인해 주세요.");
    if (!canManageMyHousehold(ctx.role)) return kakaoText(`${row.type === "income" ? "수입자" : "지출자"}는 가계부 소유자·관리자만 바꿀 수 있어요. 기록은 그대로예요.\n금액·분류·결제수단·내용·날짜는 바꿀 수 있어요.`);
    const value = parseKakaoSpenderChoiceValue(raw);
    return startKakaoEditFlowV4(env, ctx, { row, seq, rest: value ? `지출자 ${value}` : "지출자", dailyLimit });
  }

  return null;
}
// @build:exports-start
export {
  handleKakaoEditCommandV4, handleKakaoEditSessionMessageV4, kakaoEditCategoryConflictV4,
  kakaoEditCategoryTypeSetsV4,
};
// @build:exports-end
