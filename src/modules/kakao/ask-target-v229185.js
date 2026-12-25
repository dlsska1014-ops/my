// @build:imports-start
import {
  fetchAdminRowsRange, fetchHouseholdMembers, householdPersonLabels, isRowLimitExceededError,
} from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import { kakaoTransactionCategoryNamesV229162 } from "../domain/budgets.js";
import {
  KAKAO_SUMMARY_TOO_MANY_TEXT_V229185, kakaoPeriodWordsV229185, parseKakaoSummaryRange,
} from "./household-budget-commands.js";
import { KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162 } from "./simple-commands.js";
import { extractAmount, normalizeText } from "../nlu/amount-parser.js";
import { formatDate, nowKstDate } from "../nlu/date-payment.js";
import { nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.185 대상을 적은 지출 물음(12-24 점검 N9). ‘스타벅스 얼마 썼어’·‘국민카드 얼마 썼어?’·‘민지 얼마 썼어’·‘어제 점심에 얼마 썼어’·‘12월 식비 얼마 썼어’ 는 예전에 대상을 버리고
// 그 기간의 전체 합계로 답했다(물은 것과 다른 숫자). 이제 그 기간의 기록에서 물은 것만 세어 답하고 전체 지출은 끝 줄에 둔다. 읽기만 한다 — 기록·설정을 바꾸지 않는다.
// 받는 꼴은 예전부터 요약으로 답하던 ‘… 얼마(나) 썼/나갔…’ 하나다(물음 꼴을 넓히지 않는다). 기간은 요약과 같은 읽기(household-budget-commands.js parseKakaoSummaryRange)이고,
// 대상이 없으면(‘이번 달 얼마 썼어’·‘우리 얼마 썼어’) null — 부르는 곳(skill-handler.js)이 예전 요약으로 답한다. DB 읽기는 그 기간의 지출 한 번과, 나 아닌 사람의 지출이 있을 때의 구성원 한 번이다.
const KAKAO_ASK_SPENT_V229185 = /^(\S.*?)\s+(?:돈\s*)?얼마(?:나)?\s*(?:썼|나갔)(?:어|지|죠|나|니|냐|는지|더라)?요?(?:\s*(?:알려줘|보여줘))?$/;
const KAKAO_ASK_PERIOD_V229185 = /(^|\s)(?:(?:이번|지난|저번|지지난)\s*(?:주|달)|이달|전달|전월|금월|오늘|어제|그제|그저께|(?:20\d{2}\s*년\s*)?\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?)(?:에만|에는|에|은|는|엔|만)?(?=\s|$)/;
// 요약이 읽지 못하는 기간 말. 이번 달 전체로 답하지 않고 기간을 다시 묻는다(‘월급날부터’·‘25일까지’·‘일주일 동안’). ‘지금까지’·‘오늘까지’ 는 이번 달 그대로다.
const KAKAO_ASK_SPAN_V229185 = /(?:부터|까지|이후로?|이전|동안)$|^(?:일주일|한달|보름|며칠|열흘)(?:간|에|만에)?$/;
const KAKAO_ASK_SO_FAR_V229185 = /^(?:지금|오늘|현재|여태|이제|아직)까지$/;
const KAKAO_ASK_ME_V229185 = /^(?:나|난|내|내가|나는|나만|저|전|제|제가|저는|저만|본인)$/;
// 대상이 아닌 말(모두를 묻는 말·덧붙인 말). 분류 물음의 흔한 낱말 표(simple-commands.js)와 함께 본다.
const KAKAO_ASK_ALL_V229185 = new Set(["가족", "식구", "우리집", "우리가", "우리는", "저희", "저희가", "저희는", "카드값", "생활비", "총액", "총합", "총합계", "전부", "합쳐서", "합쳐", "다해서", "통틀어", "여태", "현재", "벌써",
  "도대체", "대체", "진짜", "정말", "그래서", "근데", "그럼", "혹시", "이제", "평균", "보통", "매달", "매월", "지출액", "들어", "들어서", "중", "중에", "쓴", "한", "너"]);
// 사람 이름 뒤의 조사와 다른 낱말 뒤의 조사는 다르다(‘민지랑’ 은 민지가 쓴 돈이 아니다). 자리·수단을 나타내는 조사는 늘 떼고, 낱말 끝 글자일 수 있는 조사(‘오이’·‘고기는’)는 그대로
// 찾아 없을 때만 뗀다.
const KAKAO_ASK_PERSON_JOSA_V229185 = /(?:씨가|씨는|씨도|님이|님은|님도|이가|이는|이도|은|는|이|가|도|만|씨|님)$/;
const KAKAO_ASK_PLACE_JOSA_V229185 = /(?:에다가|에다|에서만|에서는|에서도|에서|에게는|에게도|에게|에만|에는|에도|에|으로만|으로는|으로도|으로|한테는|한테도|한테)$/;
const KAKAO_ASK_SOFT_JOSA_V229185 = /(?:이랑|랑|하고|로만|로는|로도|로|은|는|이|가|도|만|을|를|엔)$/;
const kakaoAskKeyV229185 = (value) => normalizeText(String(value || "")).replace(/\s+/g, "").toLowerCase();
const kakaoAskNameV229185 = (value) => kakaoAskKeyV229185(value).replace(/[^\p{L}\p{N}]/gu, "");
function kakaoAskPhraseV229185(token) {
  const known = (word) => KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162.has(word) || KAKAO_ASK_ALL_V229185.has(word);
  return known(token) || known(token.replace(/(?:에는|에서|으로|에|은|는|이|가|도|엔|을|를)$/, ""));
}

// 물음에서 기간과 대상을 나눈다. { range, me, words } · 읽지 못하는 기간이면 { unreadable } · 대상이 없거나 이 꼴이 아니면 null(없는 날짜·읽지 못한 기간은 요약의 안내가 답한다).
function parseKakaoAskTargetV229185(text = "") {
  const t = kakaoPeriodWordsV229185(normalizeText(text)).replace(/\s*[?？!.~]+$/, "");
  const ask = t.length <= 80 && !extractAmount(t) ? t.match(KAKAO_ASK_SPENT_V229185) : null;
  if (!ask) return null;
  const read = parseKakaoSummaryRange(t);
  if (read && (read.unreadable || read.invalidDate || read.focus)) return null;
  const rest = ask[1].replace(KAKAO_ASK_PERIOD_V229185, "$1").replace(/\s+/g, " ").trim();
  if (KAKAO_ASK_PERIOD_V229185.test(rest)) return null;
  const tokens = rest.split(" ").filter((token) => token && !KAKAO_ASK_SO_FAR_V229185.test(token));
  if (tokens.some((token) => KAKAO_ASK_SPAN_V229185.test(token))) return { unreadable: rest.slice(0, 20) };
  const me = tokens.some((token) => KAKAO_ASK_ME_V229185.test(token));
  const words = tokens.filter((token) => !KAKAO_ASK_ME_V229185.test(token) && !kakaoAskPhraseV229185(token));
  if ((!words.length && !me) || words.length > 6) return null;
  return { range: read || parseKakaoSummaryRange("이번 달 요약"), me, words };
}

// 한 낱말로 찾을 꼴: 적은 그대로(자리 조사는 뗀다) → 없으면 끝 조사를 뗀 꼴. 꼴마다 ‘값·비용·비’ 를 뗀 줄기도 함께 본다(‘커피값’ = 커피 + 커피값, ‘택시비’ = 택시 + 택시비).
function kakaoAskWordFormsV229185(word = "") {
  const hard = word.replace(KAKAO_ASK_PLACE_JOSA_V229185, "") || word;
  const soft = hard.replace(KAKAO_ASK_SOFT_JOSA_V229185, "") || hard;
  return [...new Set([hard, soft])].map((form) => {
    const stem = form.replace(/(?:비용|값)$/, "") || form;
    const fee = form.replace(/비$/, "");
    return { label: form, keys: [...new Set([form, stem, ...(fee.length >= 2 ? [fee] : [])].map(kakaoAskKeyV229185).filter(Boolean))] };
  });
}
// 한 기록이 그 꼴에 맞는가 — 내용·분류·결제수단에서 찾는다(여러 건을 한 번에 적은 원문은 보지 않는다 — 다른 기록의 말이 들어 있다). 한 글자는 낱말의 머리에서만 맞춘다(‘술’ 이
// ‘미술학원’ 에 맞지 않게). V22.9.186 K6: 결제수단을 물은 말(‘카드 얼마 썼어’·‘현금으로 얼마 썼어’)은 그 결제수단으로 낸 기록이 있으면 그것만 센다 — 현금으로 산 ‘카드지갑’ 까지 더했다. ‘카드로·현금으로’ 처럼 낸 길을 물은 말은 없어도 0원이다.
const KAKAO_ASK_PAY_V229186 = /(?:카드|페이|현금|계좌이체|이체|체크|토스|상품권|지역화폐)$/;
function kakaoAskRowHasV229185(row = {}, form = {}, paidOnly = false) {
  const fields = (paidOnly ? [row.payment_method] : [row.memo, row.category, row.payment_method]).map((value) => normalizeText(String(value || "")).toLowerCase());
  return safeArray(form.keys).some((key) => key.length > 1 ? fields.some((field) => field.replace(/\s+/g, "").includes(key)) : fields.some((field) => field.split(/[\s/·,()]+/).some((part) => part.startsWith(key))));
}
// 그 기간의 지출(rows)에서 대상만 센다. names = 사람 id → 이름(정산·요약과 같은 이름), categoryOf = 낱말이 기본 분류 이름이면 그 이름을 돌려주는 함수(부르는 곳이 정한다).
function kakaoAskTargetCountV229185(rows = [], ask = {}, { names = new Map(), userId = "", categoryOf = () => "" } = {}) {
  const expenses = safeArray(rows).filter((row) => row && row.type !== "income");
  const sum = (list) => list.reduce((total, row) => total + Number(row.amount || 0), 0);
  let words = [...safeArray(ask.words)], who = "", pool = expenses;
  const personIds = (value) => {
    const wanted = new Set([value, value.replace(KAKAO_ASK_PERSON_JOSA_V229185, "")].map(kakaoAskNameV229185).filter(Boolean));
    return new Set([...names].filter(([, name]) => wanted.has(kakaoAskNameV229185(name))).map(([id]) => String(id)));
  };
  // 사람: ‘나’ 는 물은 사람, 이름은 낱말 전체가 그 이름과 같을 때만(띄어 쓴 이름은 앞의 여러 낱말). 같은 이름이 여럿이면 함께 센다.
  if (ask.me) { who = "내"; pool = expenses.filter((row) => String(row.user_id || "") === String(userId)); }
  else for (let size = words.length; size >= 1; size -= 1) {
    const ids = personIds(words.slice(0, size).join(""));
    if (!ids.size) continue;
    who = names.get([...ids][0]);
    pool = expenses.filter((row) => ids.has(String(row.user_id || "")));
    words = words.slice(size);
    break;
  }
  // 한 낱말(또는 띄어 쓴 이름 전체)이 가리키는 기록: 기본 분류 이름이면 그 분류(아래 분류까지), 아니면 그 말이 든 기록.
  const ofCategory = (name) => {
    const inside = new Set(kakaoTransactionCategoryNamesV229162(name)); // 분류 한 장(domain/budgets.js kakaoCategoryUsageV229162)과 같은 셈 — 묶음 분류면 아래 분류까지, ‘외식’ 은 외식만
    return { label: name, category: name, rows: pool.filter((row) => inside.has(normalizeText(row.category || "기타"))) };
  };
  const pick = (word) => {
    const forms = kakaoAskWordFormsV229185(word), name = categoryOf(word) || categoryOf(forms.at(-1).label) || "";
    // 분류 이름과 같은 말이라도(‘택시’) 그 분류의 기록이 없으면 그 말이 든 기록을 센다 — 택시를 교통으로 적어 온 가계부에 ‘택시 0원’ 이라고 답하지 않는다.
    const own = name ? ofCategory(name) : null;
    if (own?.rows.length) return own;
    const last = forms.at(-1).label;
    if (KAKAO_ASK_PAY_V229186.test(last) && /로(?:는|만|도)?$/.test(word)) return { label: last, category: "", rows: pool.filter((row) => kakaoAskRowHasV229185(row, forms.at(-1), true)), paidOnly: true };
    for (const form of forms) {
      const paid = KAKAO_ASK_PAY_V229186.test(form.label) ? pool.filter((row) => kakaoAskRowHasV229185(row, form, true)) : [];
      const rows = paid.length ? paid : pool.filter((row) => kakaoAskRowHasV229185(row, form));
      if (rows.length) return { label: form.label, category: "", rows };
    }
    return own || { label: forms[KAKAO_ASK_PAY_V229186.test(forms.at(-1).label) ? forms.length - 1 : 0].label, category: "", rows: [] };
  };
  let matched = pool, category = "", hints = [], label = "", paidOnly = false;
  if (words.length) {
    const whole = words.length > 1 ? categoryOf(words.join(" ")) : "";
    const parts = whole ? [ofCategory(whole)] : words.map(pick);
    matched = parts[0].rows.filter((row) => parts.every((part) => part.rows.includes(row)));
    category = parts.length === 1 ? parts[0].category : "";
    label = parts.map((part) => part.label).join(" ");
    paidOnly = parts.length === 1 && !!parts[0].paidOnly;
    // 여러 낱말을 함께 만족하는 기록이 없으면 낱말마다 따로 센 금액을 알린다(두 낱말까지) — 낱말을 말없이 버리고 세지 않는다.
    if (!matched.length && parts.length > 1) hints = parts.filter((part) => part.rows.length).slice(0, 2).map((part) => ({ label: part.label, spent: sum(part.rows), count: part.rows.length }));
  }
  return { who, label, category, hints, paidOnly, words: words.length, rows: matched, spent: sum(matched), count: matched.length, total: sum(expenses), totalCount: expenses.length, onlyMine: !!ask.me && !words.length && pool.length === expenses.length };
}
// 답 글: 첫 줄 = 물은 것의 금액·건수, 최근 세 건, 끝 줄 = 그 기간 전체 지출(예전 답의 숫자). 오늘 뒤 날짜로 미리 적은 금액은 요약처럼 괄호로 알린다.
function kakaoAskTargetTextV229185(found = {}, { label = "이번 달", today = "", ahead = false, refundOn = false } = {}) {
  const won = (n) => `${numberWithCommas(n)}원`;
  const target = found.category ? found.category : found.label ? `‘${found.label}’` : "지출";
  const name = found.who ? `${found.who} ${target}` : target;
  const later = ahead ? found.rows.filter((row) => String(row.transaction_date || "") > today).reduce((total, row) => total + Number(row.amount || 0), 0) : 0;
  const day = (row) => { const [, m, d] = String(row.transaction_date || "").split("-"); return `${Number(m)}월 ${Number(d)}일`; };
  const recent = found.rows.slice(0, 3).map((row) => `${day(row)} ${String(row.memo || row.category || "지출").slice(0, 24)} · ${won(Number(row.amount || 0))}`);
  if (found.count > 3) recent.push(`외 ${found.count - 3}건`);
  return [
    `📊 ${label} ${name} ${won(found.spent)} · ${found.count}건${later ? ` (오늘 뒤 날짜 ${won(later)} 포함)` : ""}`,
    ...(found.count || !found.label || found.category ? [] : [found.words > 1 ? "그 말이 모두 든 지출이 없어요(내용·분류·결제수단에서 찾았어요)." : found.paidOnly ? `결제수단이 ‘${found.label}’ 인 지출이 없어요.` : "내용·분류·결제수단에 그 말이 든 지출이 없어요."]),
    ...(found.hints.length ? [`낱말마다 따로 찾으면 ${found.hints.map((hint) => `‘${hint.label}’ ${won(hint.spent)} · ${hint.count}건`).join(", ")}이에요.`] : []),
    ...recent,
    `${label} 전체 지출: ${won(found.total)} · ${found.totalCount}건`,
    ...(refundOn ? ["연결한 환불은 빼지 않은 금액이에요."] : []),
  ].join("\n");
}
// 그 기간 기록을 읽고, 지출한 사람이 둘 이상이거나 나 아닌 사람이면 구성원 이름을 읽어 답 글을 만든다. 모두 내 지출이어도 물은 말이 든 기록이 하나도 없으면 이름일 수 있어 그때만 이름을 읽는다
// (‘내 이름 하준’ 뒤의 ‘이번 달 하준 얼마 썼어’ 에 0원이라고 답했다 — Codex ⑱). 그 말이 든 기록이 있어도 이름이면 이름이 먼저다(‘하준 커피’ 로 적은 한 건만 답했다 — Codex 재검토 P2-07): 첫 낱말이 한글
// 2~8자이고 분류 이름이 아닐 때만 읽어 본다. ‘내가 얼마 썼어’ 인데 그 기간 지출이 모두 내 것이면 null(예전 요약이 더 자세하다). ‘이번 주’ 는 요약처럼 오늘까지만 센다.
async function kakaoAskTargetReplyTextV229185(env, household = {}, user = {}, ask = {}, { categoryOf } = {}) {
  const { range } = ask, today = formatDate(nowKstDate());
  let rows;
  try {
    rows = await fetchAdminRowsRange(env, { householdId: household.id, start: range.start, end: range.end, type: "expense", limit: 6000 });
  } catch (err) {
    if (!isRowLimitExceededError(err)) throw err;
    return KAKAO_SUMMARY_TOO_MANY_TEXT_V229185;
  }
  if (range.label === "이번 주") rows = rows.filter((row) => String(row.transaction_date || "") <= today);
  const shared = !ask.me && safeArray(rows).some((row) => String(row?.user_id || "") !== String(user.id));
  const members = shared ? await fetchHouseholdMembers(env, household.id) : [];
  const labelsOf = (list) => householdPersonLabels(list, [], safeArray(list).map((member) => member?.user_id));
  let found = kakaoAskTargetCountV229185(rows, ask, { names: labelsOf(members), userId: user.id, categoryOf });
  const nameLike = !found.category && /^[가-힣]{2,8}$/.test(safeArray(ask.words)[0] || "");
  if (!shared && !ask.me && (!found.count || nameLike) && safeArray(ask.words).length && safeArray(rows).length) {
    const named = kakaoAskTargetCountV229185(rows, ask, { names: labelsOf(await fetchHouseholdMembers(env, household.id)), userId: user.id, categoryOf });
    if (named.who) found = named;
  }
  if (found.onlyMine) return null;
  const ahead = range.start === `${today.slice(0, 7)}-01` && range.end === nextMonthStart(today.slice(0, 7));
  return kakaoAskTargetTextV229185(found, { label: range.label, today, ahead, refundOn: refundLinksEnabled(env) });
}
// 분류 한 장(skill-handler.js kakaoCategoryAskReplyV229162)이 0건일 때 덧붙이는 한 줄: 내용·결제수단에 그 말이 든 그 달의 다른 분류 지출(읽기 한 번, 없거나 읽지 못하면 빈 글).
async function kakaoAskOtherCategoryLineV229185(env, householdId = "", { word = "", month = "" } = {}) {
  try {
    const rows = await fetchAdminRowsRange(env, { householdId, start: `${month}-01`, end: nextMonthStart(month), type: "expense", limit: 6000 });
    const form = kakaoAskWordFormsV229185(normalizeText(word)).at(-1), hits = safeArray(rows).filter((row) => row?.type !== "income" && kakaoAskRowHasV229185(row, form));
    return hits.length ? `다른 분류로 적은 ‘${form.label}’ 기록은 ${numberWithCommas(hits.reduce((total, row) => total + Number(row.amount || 0), 0))}원 · ${hits.length}건이에요.` : "";
  } catch (_) { return ""; }
}
// @build:exports-start
export {
  kakaoAskOtherCategoryLineV229185, kakaoAskTargetReplyTextV229185, kakaoAskWordFormsV229185,
  parseKakaoAskTargetV229185,
};
// @build:exports-end
