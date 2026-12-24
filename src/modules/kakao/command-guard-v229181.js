// @build:imports-start
import { moneyTokenSpans } from "../client/shared-input-parsers.js";
import { foldInputWidth } from "../client/shared-input-nlu.js";
import {
  isKakaoDailyListCommand, kakaoEditInputTextV4, parseKakaoDeleteCommandV4, parseKakaoEditCommandV4,
  parseKakaoRestoreCommandV4, splitKakaoEditDatePrefixV4,
} from "./edit-session-v4.js";
import { startsWithKakaoEditField } from "./edit-state-machine.js";
import { looksLikeKakaoEditCommandV4, stripKakaoBotMention } from "./request-guards.js";
import {
  KAKAO_BUDGET_PIECE_END_V229180, classifyKakaoBudgetV229181, isKakaoBudgetCommandLikeV229181,
  isKakaoBudgetHeadV229181, isKakaoBudgetPlainTargetV229181, parseKakaoSummaryRange,
} from "./household-budget-commands.js";
import { isBudgetCommand, isRecentCommand, isSummaryCommand } from "./simple-commands.js";
import { kakaoManyDeleteV229185 } from "./plain-talk-v229185.js";
import { amountTextCutV229181, normalizeText } from "../nlu/amount-parser.js";
// @build:imports-end
// V22.9.181 R1 명령처럼 보이지만 처리기가 읽지 못하는 말, 명령과 기록이 한 메시지에 섞인 글을 저장 전에 가린다.
//
// 까닭: 새 기록 길(단톡방 방 기록·새 1:1 첫 기록)은 처리기보다 먼저 글을 받는다. 처리기가 정확한 꼴만 읽으므로, 그 꼴에서 조금 벗어난 말(‘예산정하기 20만원’·‘01번금액5000원’·
// ‘본인확인: 234567’)과 여러 줄에 섞인 명령(‘커피 4500원⏎수정 01번 금액 5000원’)이 그 금액의 지출로 저장됐다. 1:1 에서는 섞인 글의 한쪽만 처리하고 다른 쪽을 말없이 버리기도 했다
// (‘식비 예산설정 50만원⏎택시 8000원’ 은 예산만, ‘커피 4500원⏎오늘 요약’ 은 요약만).
//
// 여기서는 저장을 막는 판정만 한다 — 예산·금액·날짜 읽기를 넓히지 않고, 무엇으로도 바꿔 저장하지 않는다. DB 를 부르지 않는다. 정상 명령(처리기가 읽는 꼴)은 여기서 걸리지 않고
// 예전 길로 간다. 받은 글(줄 바꿈·‘수정’ 머리가 남은 원문)로 본다 — 다듬은 글은 줄이 이어지고 ‘수정’ 이 떨어져 있다.

// 1) 본인 확인 번호. 정확한 꼴(auth/room-reauth.js parseRoomReauthUtteranceV229154)은 이 판정보다 먼저 처리된다. 그 꼴이 아닌 ‘본인확인’ + 숫자 4~8자리 이상(쌍점·‘번호는’·‘코드’·‘번호입니다’·숫자 사이 빈칸,
// 자릿수를 틀린 것, 다른 말과 한 메시지)는 기록이 아니다. ‘본인확인 수수료 5000원’·‘본인확인 5000원’·‘본인확인 코드 5000₩’(금액 단위가 붙음)은 예전처럼 기록이다.
// 빈칸은 먼저 한 칸으로 줄인다(긴 빈칸에서 정규식이 느려지지 않게 — 줄 바꿈으로 나눠 보낸 ‘본인확인⏎234567’ 도 같은 꼴이 된다).
const KAKAO_LOOSE_REAUTH_V229181 = /(?:^|[^가-힣\w])본인 ?확인 ?(?:(?:인증 ?)?(?:번호|코드|숫자))? ?(?:(?:은|는)요?|입니다|이에요|예요|이요|요)? ?[:=.]? ?\d(?:[ -]?\d){3,}(?! ?(?:[원만천백십억₩]|krw|won)|[,.]?\d)/i;
function kakaoLooseReauthV229181(raw = "") {
  if (!String(raw || "").includes("본인")) return "";
  const text = String(raw || "").normalize("NFKC").replace(/\s+/g, " ");
  const found = KAKAO_LOOSE_REAUTH_V229181.exec(text);
  if (!found) return "";
  const rest = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`;
  return moneyTokenSpans(rest).length ? "reauth_mixed" : "reauth";
}

// 2) 붙여 쓴 불완전한 수정 말(‘수정 01번을 8000원’·‘01번금액5000원’). 정상 수정 명령(looksLikeKakaoEditCommandV4)이 먼저다. ‘2번 출구 3000원’·‘7번가피자 18000원’·‘수정 테이프 1500원’ 은
// 번호 바로 뒤에 조사·‘금액’ 이 오지 않아 걸리지 않는다. 앞의 날짜 말(‘어제 01번금액5000원’)과 기록 머리(‘기록 01번금액5000원’·‘기록, …’ — 대표 명령어 뒤에 이어 쓴 말)는 떼고 본다.
const KAKAO_GUARD_RECORD_HEAD_V229181 = /^\/?(?:기록하기|입력하기|기록|입력)(?:\s?[:：,，]\s?|\s)/;
const KAKAO_INCOMPLETE_EDIT_V229181 = /^(?:수정\s*)?\d{1,3}\s*번(?:을|를|\s?금액)(?=\s|\d)/;
function isKakaoIncompleteEditV229181(raw = "") {
  const text = normalizeText(stripKakaoBotMention(raw)).replace(KAKAO_GUARD_RECORD_HEAD_V229181, "");
  if (!text.includes("번") || !moneyTokenSpans(text).length || looksLikeKakaoEditCommandV4(raw)) return false;
  return KAKAO_INCOMPLETE_EDIT_V229181.test(text) || KAKAO_INCOMPLETE_EDIT_V229181.test(splitKakaoEditDatePrefixV4(text).body.replace(KAKAO_GUARD_RECORD_HEAD_V229181, ""));
}

// 3) 섞인 글. 줄과 쉼표·이음말로 나뉜 조각마다 무엇인지 보고, 쓰기 명령이 둘 이상이거나 명령과 기록이 함께 있으면 모두 저장하지 않는다. 줄 바꿈만으로는 막지
// 않는다 — ‘예산설정⏎50만원’·‘수정 01번⏎금액 5000원’ 처럼 앞 줄이 값을 기다리는 명령이면 다음 줄과 이어 한 명령으로 본다.
// 조회 말(‘오늘 요약’·‘오늘기록’·‘남은예산’)은 금액 줄이 모두 끝난 뒤에 올 때만 명령이다 — 맨 앞이나 가운데 줄은 목록의 머리말(‘오늘 지출⏎커피 4500원’)로 흔히 쓴다.
// 수정·삭제 명령으로 시작하는 줄은 나누지 않는다(‘수정 01번 내용 점심, 커피 4500원’ — 쉼표 뒤도 그 칸의 값이다. 수정 명령이 예전처럼 받는다).
// 한 줄 안에서 쉼표·가운뎃점 뒤에 붙은 조각은 기록에 덧붙인 말일 때가 많다(‘마트 35000원, 내역’·‘노트북 수리 50000원, 복구 1회’·‘증명사진 15000원·수정 2번 포함’) — 기록 번호까지 읽히는
// 수정·삭제·복구, 예산을 정하는 말, 그리고 앞 판의 1:1 이 기록을 버리고 그것만 답하던 요약·현황일 때만 명령으로 본다.
// ‘정산’ 은 넣지 않는다(‘정산⏎지수 3만원⏎민지 2만원’ 처럼 머리말로 쓴다). 여러 기록 한꺼번에 바꾸기·따로 산 것 추가는 부르는 곳이 먼저 뺀다.
const KAKAO_GUARD_LIST_MARK_V229181 = /^(?:\d{1,2}[.)](?!\d)|[①-⑳]|[-•*·])\s*/;
const KAKAO_GUARD_EDIT_WORD_V229181 = /번|수정|삭제|지워|지우기|복구|되돌려|방금|아까|최근|마지막/;
// 줄 끝까지 조회 명령인 것만 본다(‘오늘 기록 끝!’·‘기록해줘’ 는 기록에 덧붙인 말이다).
const KAKAO_GUARD_QUERY_WORD_V229181 = /(?:요약|기록|내역|목록|예산|현황|보기|조회|확인|(?:보여|알려)\s?(?:줘요?|주세요))$/;
const KAKAO_GUARD_TAIL_QUERY_V229181 = /요약|현황/;
const KAKAO_GUARD_EDIT_OPEN_V229181 = /^(?:금액|가격|분류|카테고리|결제수단|내용|메모|날짜|지출자|수입자|구분)?$/;
// 조각 경계 = 예산 조각의 경계(household-budget-commands.js)에 금액 바로 뒤의 이음말(‘커피 4500원하고 수정 01번 …’)과, 금액 뒤에 이음말 없이 이어 쓴 번호 명령(‘커피 4500원 수정 01번 …’)을 더한 것이다.
let kakaoGuardPieceEndV229181 = null; // 처음 쓸 때 만든다(예산 경계는 다른 모듈의 값이다)
function kakaoGuardPiecesV229181(line = "") {
  kakaoGuardPieceEndV229181 ||= new RegExp(KAKAO_BUDGET_PIECE_END_V229180.source
    + String.raw`|(?<=[\d만천백십억]원?)\s?(?:하고|이랑|랑|이고|과|와)\s|(?<=[\d만천백십억]원?)\s(?=(?:수정|삭제|복구)\s?[\d０-９]{1,3}\s?번)`);
  return line.split(kakaoGuardPieceEndV229181).map((piece) => piece.trim()).filter(Boolean);
}

function kakaoGuardUnitKindV229181(text = "") {
  const money = moneyTokenSpans(text).length > 0;
  if (money && isKakaoBudgetCommandLikeV229181(text)) return "budget";
  if (KAKAO_GUARD_EDIT_WORD_V229181.test(text)) {
    const command = kakaoEditInputTextV4(text);
    if (parseKakaoRestoreCommandV4(command) || parseKakaoDeleteCommandV4(command) || looksLikeKakaoEditCommandV4(text) || isKakaoIncompleteEditV229181(text)) return "edit";
  }
  return money ? "record" : "";
}

// 한 줄에서 기록 뒤에 붙은 조각의 수정·삭제·복구 말이 정말 기록 번호를 가리키는가 — 처리기가 번호를 읽고, 수정이면 그 뒤가 비었거나 칸 이름·금액이다(‘수정 2회’·‘복구 5000원’·‘수정 2번 포함’ 은 덧붙인 말이다).
function kakaoGuardTailNumberedV229181(text = "") {
  const command = kakaoEditInputTextV4(text);
  if (parseKakaoRestoreCommandV4(command)?.seq || parseKakaoDeleteCommandV4(command)?.seq || isKakaoIncompleteEditV229181(text)) return true;
  const edit = parseKakaoEditCommandV4(command);
  return !!edit?.seq && (KAKAO_GUARD_EDIT_OPEN_V229181.test(edit.rest) || startsWithKakaoEditField(edit.rest) || moneyTokenSpans(edit.rest).length > 0);
}

// 앞 조각이 값을 기다리는 명령이라 이 조각과 한 명령인가(예산 말만 있는 줄 + 금액 줄, 칸·값이 빠진 수정 명령 + 다음 줄, 수정 명령 + 칸 이름으로 시작하는 줄).
// 이 조각이 그대로 명령이면(kind — ‘삭제 02번’ 은 칸 이름과도 비슷하다) 잇지 않는다.
function kakaoGuardJoinsV229181(prev, text = "", kind = "") {
  if (!prev || kind === "edit") return false;
  if (!moneyTokenSpans(prev.text).length && isKakaoBudgetHeadV229181(prev.text)) return moneyTokenSpans(text).length > 0;
  if (prev.kind !== "edit") return false;
  const command = parseKakaoEditCommandV4(kakaoEditInputTextV4(prev.text));
  return !!command && (KAKAO_GUARD_EDIT_OPEN_V229181.test(command.rest) || startsWithKakaoEditField(text));
}

function kakaoGuardUnitsV229181(raw = "") {
  const text = String(raw || "");
  let marked = false;
  const lines = text.split(/\r?\n/).map((line) => {
    const bare = stripKakaoBotMention(line);
    const own = bare.replace(KAKAO_GUARD_LIST_MARK_V229181, "").trim();
    if (own && own !== bare) marked = true;
    return own;
  }).filter(Boolean);
  // 같은 조각이 되풀이되는 긴 글(‘01번, 01번, …’)에서 명령 해석기를 조각마다 다시 부르지 않는다.
  const kinds = new Map(), kindOf = (piece) => { if (!kinds.has(piece)) kinds.set(piece, kakaoGuardUnitKindV229181(piece)); return kinds.get(piece); };
  const budgetText = text.includes("예산");
  const pieces = lines.flatMap((line) => {
    const parts = kakaoGuardPiecesV229181(line);
    return (!budgetText && parts.length > 1 && kindOf(parts[0]) === "edit" ? [line] : parts).map((piece, at) => ({ piece, tail: at > 0 }));
  });
  const units = [];
  const isWrite = (unit) => unit?.kind === "budget" || unit?.kind === "edit";
  for (const { piece, tail } of pieces) {
    const prev = units[units.length - 1], found = kindOf(piece), own = tail && found === "edit" && !kakaoGuardTailNumberedV229181(piece) ? (moneyTokenSpans(piece).length ? "record" : "") : found;
    // 칸 줄이 이어지는 수정 명령(‘수정 01번⏎내용 점심⏎메모 …’)은 처음 이을 때 명령인 것을 확인했다 — 늘어난 글을 줄마다 다시 읽지 않는다(긴 글의 CPU).
    if (prev?.headed && prev.kind === "edit" && own !== "edit" && startsWithKakaoEditField(piece)) { prev.text += ` ${piece}`; continue; }
    if (kakaoGuardJoinsV229181(prev, piece, own)) {
      const joined = `${prev.text} ${piece}`;
      const kind = kakaoGuardUnitKindV229181(joined);
      // 이어 붙인 글이 명령이 아니면(‘출장예산⏎항공 30만원’ — 머리말) 두 조각을 따로 둔다.
      if (kind === "budget" || kind === "edit") { units[units.length - 1] = { text: joined, kind, headed: true, tail: prev.tail }; continue; }
    }
    units.push({ text: piece, kind: own, headed: false, tail });
    // 쓰기 명령이 둘이면 판정이 끝난다. 줄마다 명령 해석기를 부르므로 나머지 줄은 읽지 않는다(긴 글의 CPU).
    if (isWrite(units[units.length - 1]) && units.filter(isWrite).length > 1) break;
  }
  return { units, marked };
}

function isKakaoGuardQueryV229181(text = "") {
  if (!KAKAO_GUARD_QUERY_WORD_V229181.test(normalizeText(text))) return false;
  if (isKakaoDailyListCommand(text) || isRecentCommand(text) || isBudgetCommand(text)) return true;
  if (!text.includes("요약")) return false;
  const range = parseKakaoSummaryRange(text);
  return (!!range && !range.unreadable) || isSummaryCommand(text);
}

// 받은 글 하나의 판정. kind = "" 이면 예전 길로 간다. 그 밖에는 아무것도 저장하지 않고 kakaoCommandGuardTextV229181 로 답한다.
//  reauth·reauth_mixed·edit·budget_guide = 말 하나가 명령에 가깝지만 읽지 못함 / budget_many·commands_many = 쓰기 명령이 둘 이상 / mixed_budget·mixed = 명령과 기록이 섞임.
function kakaoCommandGuardV229181(raw = "") {
  const text = String(raw || "").replace(/[^\S\r\n]+/g, " ");
  const reauth = kakaoLooseReauthV229181(text);
  if (reauth) return { kind: reauth };
  const budgetText = text.includes("예산");
  if (!budgetText && !KAKAO_GUARD_EDIT_WORD_V229181.test(text) && !/요약|기록|내역|목록/.test(text)) return { kind: "" };
  if (!moneyTokenSpans(normalizeText(text)).length) return { kind: "" };
  // V22.9.185 N27: ‘1, 2번 삭제’ 는 섞인 글이 아니라 여러 건을 지우려는 말이다 — 고치기 길이 한 건씩 보내는 법을 알린다(지우지 않는다).
  if (text.length <= 80 && kakaoManyDeleteV229185(splitKakaoEditDatePrefixV4(normalizeText(text)).body)) return { kind: "" };
  const { units, marked } = kakaoGuardUnitsV229181(text);
  if (units.length > 1) {
    const writes = units.filter((unit) => unit.kind === "budget" || unit.kind === "edit");
    const records = units.filter((unit) => unit.kind === "record").length;
    if (writes.length > 1) return { kind: writes.every((unit) => unit.kind === "budget") ? "budget_many" : "commands_many" };
    // ‘예산설정⏎식비 20만원⏎교통 10만원’ — 머리말 한 줄 뒤에 여러 분류를 적은 글이다. 기록이 아니라 예산 여럿이다.
    if (writes.length === 1 && records) return { kind: writes[0].kind !== "budget" ? "mixed" : writes[0].headed ? "budget_many" : "mixed_budget" };
    if (records && !writes.length) {
      const last = units.reduce((at, unit, index) => unit.kind === "record" ? index : at, -1);
      if (units.slice(last + 1, last + 4).some((unit) => (!unit.tail || KAKAO_GUARD_TAIL_QUERY_V229181.test(unit.text)) && isKakaoGuardQueryV229181(unit.text))) {
        // ‘50만원⏎예산’·‘식비⏎30만원⏎예산’ — 금액만 적은 줄과 ‘예산’ 을 나눠 쓴 예산 명령(금액 하나)은 예전처럼 처리기가 글 전체를 읽는다. 내용까지 적은 줄(‘식비 30만원⏎예산’)은 기록일 수 있어 섞인 글이다.
        // 줄도 예산 처리기처럼 다듬어 본다(‘５０만원⏎예산’·‘만 오천원⏎예산’).
        const bare = normalizeText(foldInputWidth(units[last].text)), [span] = moneyTokenSpans(bare);
        return span?.raw === bare && isKakaoBudgetPlainTargetV229181(text) ? { kind: "", budget: true } : { kind: "mixed" };
      }
    }
  }
  if (isKakaoIncompleteEditV229181(text)) return { kind: "edit" };
  if (budgetText && units.some((unit) => unit.kind === "budget")) {
    // R5: 이어 쓴 금액의 한쪽만 읽히는 예산(‘예산설정 500 000원’·‘식비 예산 2천만3천원’)도 처리기에 넘기지 않는다.
    if (marked || amountTextCutV229181(text)) return { kind: "budget_guide" };
    const command = classifyKakaoBudgetV229181(text);
    // 머리말과 금액을 이은 예산 말(‘예산설정할게, 20만원’)은 이은 글로도 본다 — 쉼표가 남은 받은 글은 예산 꼴로 보이지 않는다.
    if (command === "guide" || (command !== "direct" && units.some((unit) => unit.headed && unit.kind === "budget" && classifyKakaoBudgetV229181(unit.text) === "guide"))) return { kind: "budget_guide" };
    return { kind: "", budget: command === "direct" };
  }
  return { kind: "" };
}

const KAKAO_COMMAND_GUARD_TEXTS_V229181 = {
  reauth: "본인 확인 번호를 기록으로 저장하지 않았어요. 본인확인 다음에 한 칸을 띄우고 숫자 여섯 자리를 보내 주세요.",
  reauth_mixed: "본인 확인과 기록이 섞여 있어 모두 저장하지 않았어요. 본인 확인은 따로 보내 주세요.",
  edit: "수정할 항목을 확인해 주세요. 새 기록으로 저장하지 않았어요.\n예: 수정 01번 금액 8000원",
  budget_guide: "예산을 정하시려는 건가요? 저장하지 않았어요.\n예: 예산설정 50만원",
  budget_many: "예산은 한 번에 하나씩 정할 수 있어서 아무것도 저장하지 않았어요.\n예: 식비 예산설정 30만원",
  commands_many: "명령이 여러 개라 아무것도 바꾸지 않았어요. 한 번에 하나씩 보내 주세요.\n예: 수정 01번 금액 8000원",
  mixed_budget: "예산 명령과 기록이 섞여 있어 모두 저장하지 않았어요. 예산은 따로 보내 주세요.\n지출이었다면 ‘예산’ 말을 빼고 다시 보내 주세요.",
  mixed: "명령과 기록이 섞여 있어 모두 저장하지 않았어요. 명령과 기록을 따로 보내 주세요.",
};
function kakaoCommandGuardTextV229181(kind = "") {
  return KAKAO_COMMAND_GUARD_TEXTS_V229181[kind] || KAKAO_COMMAND_GUARD_TEXTS_V229181.mixed;
}
function kakaoCommandGuardQuickRepliesV229181(kind = "") {
  if (kind === "budget_guide" || kind === "budget_many") return [["예산설정", "예산설정"]];
  if (kind === "edit" || kind === "commands_many") return [["오늘기록", "오늘기록"]];
  return [];
}
// @build:exports-start
export {
  kakaoCommandGuardQuickRepliesV229181, kakaoCommandGuardTextV229181, kakaoCommandGuardV229181,
  kakaoLooseReauthV229181,
};
// @build:exports-end
