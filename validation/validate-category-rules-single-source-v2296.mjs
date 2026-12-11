// V22.9.6 — 같은 문장에 같은 답을 한다.
//
// 이 앱은 "무엇으로 분류할까"와 "수입인가 지출인가"를 세 곳에서 **따로** 판단했다.
// 세어 보니 규칙이 서로 달랐다:
//
//   서버 CATEGORY_RULES        분류 23개 · 키워드 280개
//   홈 빠른입력 사본           분류 15개 · 키워드 141개   (서버 대비 분류 9개·키워드 94개 부족)
//   다른 화면 사본             분류 11개 · 키워드  79개
//
// 실제로 실행해서 재 보니 대표 문장 16개 중 **13개**에서 세 곳이 다른 답을 냈다.
// "한의원 30000" 은 카카오톡으로 보내면 의료/건강, 홈 빠른입력에 치면 기타지출이었다.
//
// 규칙을 늘린 사람이 잘못한 게 아니다. 늘릴 곳이 셋인 구조가 문제였다. 그래서 정본을
// 하나 두고 클라이언트는 읽기만 하게 바꿨다.
//
// ── 이 검사가 보는 것 ──
// "소스에 같은 상수를 참조한다"가 아니라 **세 곳을 실제로 실행해서 답이 같은지** 본다.
// 참조만 확인하면, 사본이 규칙을 읽고도 다른 알고리즘으로 다른 답을 내는 경우를 놓친다
// (실제로 두 사본의 알고리즘이 달랐다 — 하나는 가중치 합산, 하나는 먼저 걸리는 것).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const ORIGIN = "https://malhaebook.com";

// ---------------------------------------------------------------------------
// 1) 정본이 하나 있고, 캐시되는 자산으로 전달된다
// ---------------------------------------------------------------------------
const RULES_ASSET = "/assets/ab-category-rules-v229167.js";
const rulesResponse = await app.fetch(new Request(`${ORIGIN}${RULES_ASSET}`), {}, {});
eq(rulesResponse.status, 200, "분류 규칙 자산이 서빙된다");
eq(rulesResponse.headers.get("etag"), '"ab-category-rules-v229167-js"', "ETag 가 주소와 맞는다");
ok(String(rulesResponse.headers.get("cache-control") || "").includes("immutable"), "1년 캐시 불변 자산이다");
const rulesJs = await rulesResponse.text();

const win = {};
new Function("window", rulesJs)(win);
ok(Array.isArray(win.AB_CATEGORY_RULES) && win.AB_CATEGORY_RULES.length >= 20, `규칙이 실려 있다 (${(win.AB_CATEGORY_RULES || []).length}개 분류)`);
ok(win.AB_TYPE_HINTS && win.AB_TYPE_HINTS.income && win.AB_TYPE_HINTS.expense, "수입·지출 판별 낱말도 같은 자산에 있다");

// 규칙이 정본에서 생성된다 — 자산에 손으로 적은 목록이 아니다.
for (const name of ["보험", "교육/학습", "반려동물", "미용", "세금/수수료", "용돈", "환급"]) {
  ok(win.AB_CATEGORY_RULES.some((rule) => rule.name === name), `클라이언트가 "${name}" 분류를 안다 (예전엔 서버만 알았다)`);
}

// ---------------------------------------------------------------------------
// 2) 통합한 두 사본이 규칙을 **다시 적지** 않는다
// ---------------------------------------------------------------------------
// 되돌아가는 방식은 하나다: 누군가 편한 자리에 목록을 다시 붙여 넣는 것.
// 두 클라이언트 사본 안에 분류 키워드가 직접 적히면 여기서 걸린다.
const mainStart = source.indexOf("function mobileUiUxClientMain()");
const mainBody = source.slice(mainStart, source.indexOf("\nfunction ", mainStart + 40));
for (const word of ["스타벅스", "하이패스", "홈플러스", "넷플릭스", "다이소"]) {
  ok(!mainBody.includes(word), `다른 화면 사본이 "${word}" 를 직접 들고 있지 않다`);
}

// ── V22.9.15: 그 예외가 사라졌다 ──
// recommendCategory 는 30개짜리 **다른 분류 체계**를 따로 갖고 있었고, 거래를 분류 없이
// 저장하면 그 이름이 그대로 DB 에 들어갔다 — 화면은 "식비"라고 제안하는데 저장은 "외식".
// 어느 체계를 정본으로 할지는 제품 결정이라 그때는 크기만 고정해 뒀는데, 30개(잘게)로
// 가기로 정해졌다. 정본을 그 체계로 다시 쓰고 이 함수는 위임만 한다 — 표가 하나가 됐다.
const recStart = source.indexOf("function recommendCategory(");
const recBody = source.slice(recStart, source.indexOf("\n}\n", recStart));
eq((recBody.match(/\["([^"]+)", \//g) || []).length, 0, "저장 경로가 제 분류 표를 들고 있지 않다");
// V22.9.162(Codex 재검토 P1-6): 저장 경로는 정본 모듈(nlu/category-rules.js)의 inferCategoryFromMemoV229162 에 위임한다 — 그 함수는 inferCategory 를
// 먼저 부르고, 답이 기타일 때만 같은 정본 표(CATEGORY_RULES 의 tail 칸 — 위험한 음식 낱말)로 메모 한 낱말의 끝말을 본다. 표가 하나인 것은 그대로다.
ok(recBody.includes("return inferCategory(") || recBody.includes("return inferCategoryFromMemoV229162("), "저장 경로가 정본에 위임한다");
{
  // V22.9.166 Codex 재검토(12-09) ⑪·⑭: 그 함수는 [분류, 앞 판 차례의 분류] 를 함께 돌려주는 inferCategoryPairV229166 의 첫 값이다. 끝말은 categoryTailV229166 이 정본 표
  // (CATEGORY_RULES 의 tail 칸)에서 본다 — 앞 판의 끝말(false)은 이 판의 낱말보다 먼저, 이 판이 더한 끝말(true)은 마지막이다. 세 함수 모두 제 표를 들고 있지 않다.
  const bodyOf = (head) => { const at = source.indexOf(head); return at < 0 ? "" : source.slice(at, source.indexOf("\n}\n", at)); };
  const memoStart = source.indexOf("function inferCategoryFromMemoV229162(");
  const memoBody = bodyOf("function inferCategoryPairV229166(");
  const tailBody = bodyOf("function categoryTailV229166(");
  ok(memoStart > 0 && bodyOf("function inferCategoryFromMemoV229162(").includes("return inferCategoryPairV229166(text, type, memo)[0];")
    && memoBody.includes("const found = inferCategory(text, type);") && tailBody.includes("CATEGORY_RULES.find(") && ![memoBody, tailBody].some((body) => /\["[^"]+", \//.test(body)),
    "정본 모듈의 메모 끝말 판정도 inferCategory 를 먼저 부르고 정본 표(CATEGORY_RULES)만 쓴다");
  // V22.9.166: 그 함수는 정본 표의 답이 기타일 때만(앞 판의 차례 — 분류 이름·다듬은 메모 — 뒤에) 같은 정본 모듈의 보탬 낱말(CATEGORY_FALLBACK_RULES_V229166)을 읽는다. 보탬 낱말은
  // 서버에만 있다 — 화면 자산의 규칙 표에는 실리지 않으므로(화면 추정은 기타로 두고 분류 요청·저장 때 서버가 정한다) 화면과 서버가 서로 다른 표로 겨루는 일은 없다.
  const moreAt = memoBody.indexOf("inferInputCategory(raw, type, CATEGORY_FALLBACK_RULES_V229166)");
  const order = ["if (!/^기타/.test(found)) return", "categoryNameFromMemoV229165(word, type)", "inferCategoryFromCleanMemoV229165(raw, type, word) ||", "categoryTailV229166(word, type, false)",
    "if (!/^기타/.test(before)) return [before, before];", "inferInputCategory(raw, type, CATEGORY_FALLBACK_RULES_V229166)", "categoryTailV229166(word, type, true)"].map((piece) => memoBody.indexOf(piece));
  ok(moreAt > 0 && order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])),
    "보탬 낱말은 정본 표의 답이 기타일 때만, 앞 판의 차례(분류 이름·다듬은 메모·앞 판의 끝말) 뒤에 읽고, 이 판이 더한 끝말은 마지막이다");
  const moreStart = source.indexOf("const CATEGORY_FALLBACK_WORDS_V229166 = [");
  const moreWords = [...source.slice(moreStart, source.indexOf("\n];\n", moreStart)).matchAll(/(?:words|ends): \[([^\]]+)\]/g)].flatMap((m) => JSON.parse(`[${m[1]}]`));
  const assetWords = new Set(win.AB_CATEGORY_RULES.flatMap((rule) => [...(rule.words || []), ...(rule.exact || []), ...(rule.ends || []), ...(rule.tail || [])]));
  ok(moreStart > 0 && moreWords.length >= 70 && moreWords.every((word) => !assetWords.has(word)), `보탬 낱말 ${moreWords.length}개는 화면 자산 규칙의 낱말 칸(words·exact·ends·tail)에 없다(서버 전용)`);
}
ok(source.includes("out.category = recommendCategory("), "저장 경로에서 그 함수가 여전히 쓰인다");
// 두 갈래로 나뉜 옛 이름들은 지우지 않고 기록해 둔다 — 이미 저장된 기록에 남아 있다.
ok(source.includes("const LEGACY_CATEGORY_SPLITS = Object.freeze({"), "옛 이름이 어느 갈래로 나뉘었는지 적어 두었다");
for (const legacy of ["식비", "교통/차량", "주거/관리", "공과금/통신", "의료/건강"]) {
  ok(new RegExp(`"${legacy.replace("/", "\\/")}":`).test(source), `옛 이름 "${legacy}" 의 갈래가 적혀 있다`);
  ok(!win.AB_CATEGORY_RULES.some((rule) => rule.name === legacy), `"${legacy}" 는 더 이상 새로 만들어지지 않는다`);
}
// 마지막 폴백도 정본과 같은 이름을 쓴다 — "기타"와 "기타지출"이 섞이면 분류가 둘이 된다.
ok(!source.includes('"기타수입" : "기타";'), "저장 경로 폴백이 정본과 같은 이름을 쓴다");

// ---------------------------------------------------------------------------
// 3) 세 곳을 실제로 돌려서 답을 맞춰 본다
// ---------------------------------------------------------------------------
function slice(text, from, to) {
  const start = text.indexOf(from);
  assert.ok(start >= 0, `조각을 못 찾음: ${from.slice(0, 40)}`);
  const end = text.indexOf(to, start);
  assert.ok(end > start, `조각 끝을 못 찾음: ${to.slice(0, 40)}`);
  return text.slice(start, end);
}

// ① 홈 빠른입력 — 홈이 실제로 받는 캐시 자산에서 떼어낸다. 소스 문자열을 자르면
//    템플릿 리터럴 이스케이프가 한 겹 더 껴서 브라우저가 받는 것과 다른 코드를 재게 된다.
const shellJs = await (await app.fetch(new Request(`${ORIGIN}/assets/mobile-home-shell-v229167.js`), {}, {})).text();
ok(shellJs.includes("window.AB_CATEGORY_RULES=["), "홈 셸 자산이 규칙을 함께 싣는다(요청이 늘지 않는다)");
const noDom = { querySelectorAll: () => [] };
const sharedType = slice(source,"function transactionTypeFromText(","\nfunction quickInputDate(");
// V22.9.79: 분류 판정(inferInputCategory)·문장 다듬기(normalizeInputText)는 서버와 화면이 같은 공유 함수(client/shared-input-nlu.js)를 쓴다.
// 화면 자산에 실려 가는 그 함수들을 홈이 받는 자산에서 그대로 떼어 세 곳에 모두 넣는다(홈은 대신 옛 사본을 들고 있지 않다는 것도 본다).
const sharedNlu = slice(shellJs, "function foldInputWidth(", "(function(){var q=");
ok(!shellJs.includes("var best=null;quickRules.forEach"), "홈 빠른입력이 분류 점수 계산 사본을 들고 있지 않다(공유 함수를 부른다)");
const homeAsk = new Function("window", "document",
  sharedType + "\n" + sharedNlu + "\n" + slice(shellJs, "function abNorm(v){", "function parseQuickDate(text){")
  + slice(shellJs, "var quickRules=", "function stripQuickMemo(")
  + "\nreturn function(t){var ty=detectQuickType(t);return ty + \"/\" + inferQuickCategory(t,ty);};")(win, noDom);

// ② 다른 화면(mobileUiUxClientMain)
const mainAt = source.indexOf("function mobileUiUxClientMain()");
const otherAsk = new Function("window",
  sharedType + "\n" + sharedNlu + "\n" + slice(source.slice(mainAt), "  function detectType(text) {", "  // V22.9.79 (V77 N-11")
  + slice(source.slice(mainAt), "  function detectCategory(text, type) {", "\n  function ")
  + '\nreturn function(t){var raw=normalizeInputText(foldInputWidth(t));var ty=detectType(raw);return ty + "/" + (detectCategory(raw,ty)||"기타지출");};')(win);

// ③ 서버
const serverAsk = new Function(
  slice(source, "const AB_TYPE_HINTS = Object.freeze({", "});") + "});"
  + "\n" + slice(source, "const CATEGORY_RULES = [", "\n];") + "\n];"
  + '\nfunction normalizeText(v){return String(v||"").replace(/\\s+/g," ").trim();}\n'
  + slice(source, "function inferInputCategory(raw, type, rules) {", "\nfunction cleanInputMemo")
  + "\n" + slice(source, "function inferCategory(text, type) {", "\nfunction cleanMemo")
  + "\n" + sharedType + "\nfunction detectType(text){return transactionTypeFromText(text,CATEGORY_RULES);}\n"
  + '\nreturn function(t){var ty=detectType(t);return ty + "/" + inferCategory(t,ty);};')();

// 개편 전 이 16개 중 13개에서 세 곳이 갈렸다. 그 13개가 여기 그대로 들어 있다.
//
// 마지막 두 문장은 **알고리즘**을 가르는 자리다. 처음엔 위 16개만 넣었는데, 사본을
// 옛 방식(목록에서 먼저 걸리는 것)으로 되돌리는 실패를 주입해도 그대로 통과했다 —
// 16개 모두 한 분류에만 걸려서 어느 알고리즘이든 답이 같았기 때문이다. "규칙을 같이
// 읽는다"와 "같은 답을 낸다"는 다르고, 후자를 재려면 여러 분류가 동시에 걸리는
// 문장이 있어야 한다. 아래 둘은 목록 순서로는 "쇼핑"(쿠팡), 가중치 합으로는
// "구독"(쿠팡와우·넷플릭스)이 이긴다.
const SENTENCES = [
  "한의원 30000", "영양제 25000", "코스트코 84000", "알뜰폰 요금 19800",
  "대리운전 25000", "SRT 47000", "용돈 받았어 50000", "강아지 사료 32000",
  "미용실 커트 20000", "자동차세 180000", "실비보험 42000", "학원비 350000",
  "넷플릭스 17000", "축의금 100000", "점심 12000", "월급 3000000",
  "쿠팡와우 구독 결제 17000", "쿠팡에서 넷플릭스 결제 17000",
];
for (const sentence of SENTENCES) {
  const server = serverAsk(sentence);
  eq(homeAsk(sentence), server, `"${sentence}" — 홈 빠른입력이 서버와 같은 답을 한다 (${server})`);
  eq(otherAsk(sentence), server, `"${sentence}" — 다른 화면도 같은 답을 한다 (${server})`);
}

// 답이 그냥 "기타"로 몰려서 같아진 게 아니라는 것도 본다. 전부 기타로 만들면
// 위 32개가 통과하므로, 그 통과에 의미가 있으려면 이 줄이 필요하다.
const resolved = SENTENCES.filter((s) => !serverAsk(s).includes("기타")).length;
ok(resolved >= 16, `대부분 실제 분류로 떨어진다 (${resolved}/${SENTENCES.length}) — "전부 기타"로 맞춘 게 아니다`);

console.log(`V22.9.6 분류 규칙 정본 검사 통과 (${checks} checks)`);
