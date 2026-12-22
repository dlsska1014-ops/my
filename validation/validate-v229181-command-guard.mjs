// V22.9.181 R1 명령 판정 — 예산·수정·본인 확인 말이 지출로 저장되던 결함과, 명령·기록이 한 메시지에 섞인 글의 한쪽만 처리하던 결함.
//  · 까닭: 기록 길(단톡방 방 기록·새 1:1 첫 기록)이 처리기보다 먼저 글을 받고, 처리기는 정확한 꼴만 읽는다. 그래서 ‘예산정하기 20만원’·‘01번금액5000원’·‘본인확인: 234567’ 이 그 금액의
//    지출이 됐고, ‘식비 예산설정 50만원⏎택시 8000원’(1:1)은 예산만 정하고 택시를 버렸다.
//  · 이제 kakao/command-guard-v229181.js 가 받은 글을 줄과 쉼표·이음말 조각마다 보고, 읽지 못하는 명령 꼴과 섞인 글은 아무것도 저장하지 않고 되묻는다. 처리기가
//    읽는 예산 명령(‘이번 달예산설정 50만원’)은 단톡방·새 1:1 에서도 예산이다. 열린 수정 창·흐름은 그대로 남는다.
//  · 지킬 말은 validate-v229181-protected-corpus.mjs 가 본다.
// 오프라인: 픽스처 + app.fetch, 시계 2026-12-21 12:00 KST. 바탕 코드(V22.9.180)에서는 막을 말의 단언이 대부분 실패한다.
import { classifyKakaoBudgetV229181, isKakaoBudgetPlainTargetV229181, parseDirectBudgetSetCommand } from "../src/modules/kakao/household-budget-commands.js";
import { kakaoCommandGuardTextV229181, kakaoCommandGuardV229181, kakaoLooseReauthV229181 } from "../src/modules/kakao/command-guard-v229181.js";
import { withClock } from "./lib-audit-v22934.mjs";
import { addCategory, BOT, DAY, run, say, suite, WAYS } from "./lib-save-guard-v229181.mjs";

const { check, assert, show, fail, finish } = suite("V22.9.181 명령 판정(예산·수정·본인 확인 말을 지출로 저장하지 않음, 섞인 글은 모두 보류, 열린 창·흐름 유지) 검사 통과");
const MONTH = "2026-12";
const TEXT = {
  예산: "예산을 정하시려는 건가요? 저장하지 않았어요.", 수정: "수정할 항목을 확인해 주세요. 새 기록으로 저장하지 않았어요.", 확인: "본인 확인 번호를 기록으로 저장하지 않았어요.",
  "예산 섞임": "예산 명령과 기록이 섞여 있어 모두 저장하지 않았어요.", 섞임: "명령과 기록이 섞여 있어 모두 저장하지 않았어요.", "확인 섞임": "본인 확인과 기록이 섞여 있어 모두 저장하지 않았어요.",
  "예산 여럿": "예산은 한 번에 하나씩 정할 수 있어서 아무것도 저장하지 않았어요.", "명령 여럿": "명령이 여러 개라 아무것도 바꾸지 않았어요.",
};

// ── 1. 판정 함수 ────────────────────────────────────────────────────────────────────────
const KIND = { 예산: "budget_guide", 수정: "edit", 확인: "reauth", "예산 섞임": "mixed_budget", 섞임: "mixed", "확인 섞임": "reauth_mixed", "예산 여럿": "budget_many", "명령 여럿": "commands_many" };
const BLOCK = [
  // 붙여 쓴 정하는 말·처리기가 읽지 못하는 꼴
  ["예산정하기 20만원", "예산"], ["예산바꾸기 50만원", "예산"], ["예산잡기 30만원", "예산"], ["예산설정해줘 50만원", "예산"], ["예산설정50만원", "예산"], ["식비 예산정하기 30만원", "예산"], ["식비 예산바꾸기 40만원", "예산"],
  ["예산설정할게 20만원", "예산"], ["예산설정하자 20만원", "예산"], ["예산설정해 20만원", "예산"], ["예산설정했어 20만원", "예산"], ["예산정할게요 20만원", "예산"], ["예산잡자 20만원", "예산"], ["식비 예산바꿨어 20만원", "예산"], ["예산올려 20만원", "예산"],
  ["예산등록해줘 55만원", "예산"], ["예산저장해줘 70만원", "예산"], ["예산정하기 20만원?", "예산"], ["예산 정해줘 20만원", "", "알려진 띄어 쓴 꼴은 예전 길"], ["예산정해줘 20만원", "예산"], ["예산입력 30만원", "예산"], ["예산추가 10만원", "예산"],
  ["예산액 30만원", "예산"], ["예산금액 30만원", "예산"], ["예산금액30만원", "예산"], ["식비예산금액 20만원", "예산"], ["카테고리예산설정식비 30만원", "", "정하는 말 뒤에 다른 글자가 붙은 낱말"], ["모임비예산 설정 5만원 했어", "예산"], ["모임비예산설정 회비 7만원", "예산"], ["1. 예산설정 25만원", "예산"],
  ["예산설정할게\n20만원", "예산"], ["예산정하자\n20만원", "예산"], ["예산설정할게, 20만원", "예산"],
  // 불완전한 수정 말
  ["기록, 01번금액5000원", "수정"], ["기록，01번금액5000원", "수정"], ["어제 기록 01번금액5000원", "수정"],
  ["수정 01번을 8000원", "수정"], ["01번금액5000원", "수정"], ["수정 01번을 1만 2천원", "수정"], ["01번금액13000", "수정"], ["1번을 5000원", "수정"], ["어제 01번금액5000원", "수정"], ["수정 01번을 금액 8000원", "수정"], ["기록 01번금액5000원", "수정"], ["기록하기: 01번금액5000원", "수정"], ["기록하기 어제 01번금액5000원", "수정"],
  // 본인 확인 번호
  ["본인확인: 234567", "확인"], ["본인 확인: 123456", "확인"], ["본인확인： 345678", "확인"], ["본인확인 번호 234567", "확인"], ["본인확인번호는 234567", "확인"], ["본인확인 23456", "확인"], ["본인확인 1234567", "확인"], ["본인확인: 234 567", "확인"], ["기록하기 본인확인 234567", "확인"], ["본인확인 234567 카드", "확인"],
  ["본인확인 코드 234567", "확인"], ["본인확인 숫자는 234567", "확인"], ["본인확인번호입니다 234567", "확인"], ["본인확인 인증번호 234567", "확인"], ["본인확인이요 234567", "확인"], ["본인확인 번호는요 234567", "확인"], ["본인확인 코드는요 234567", "확인"], ["본인확인은 234567", "확인"],
  // 섞인 글
  ["커피 4500원\n수정 01번 금액 5000원", "섞임"], ["점심 9000원\n01번금액5000원", "섞임"], ["커피 4500원\n수정 01번을 3000원", "섞임"], ["커피 4500원\n삭제 01번", "섞임"], ["삭제 01번\n커피 4500원", "섞임"], ["커피 4500원\n오늘 요약", "섞임"], ["커피 4500원\n이번달요약", "섞임"], ["커피 4500원\n오늘기록", "섞임"], ["커피 4500원\n남은예산", "섞임"],
  // 쉼표·이음말로 이어 쓴 명령(번호가 든 수정·삭제·복구, 앞 판의 1:1 이 기록을 버리고 그것만 답하던 요약·현황)
  ["커피 4500원, 수정 01번 금액 5000원", "섞임"], ["커피 4500원, 삭제 01번", "섞임"], ["커피 4500원, 복구 01번", "섞임"], ["커피 4500원, 오늘 요약", "섞임"], ["커피 4500원 / 이번달 요약", "섞임"], ["커피 4500원 그리고 오늘 요약", "섞임"], ["커피 4500원, 예산현황", "섞임"], ["커피 4500원\n오늘기록, 내역", "섞임"], ["커피 4500원 그리고 수정 01번 금액 5000원", "섞임"], ["점심 9000원; 01번금액5000원", "섞임"], ["커피 4500원, 빵 3000원, 삭제 01번", "섞임"],
  // 전각 숫자·‘하고’·‘과’·‘이랑’ 으로 이어도, 잇는 말이 없어도 같다(Codex 재검토).
  ["커피 4500원, 수정 ０１번 금액 ５０００원", "섞임"], ["커피 4500원, 삭제 ０１번", "섞임"], ["커피 4500원, 삭제 01번ㅠㅠ", "섞임"], ["커피 4500원하고 수정 01번 금액 5000원", "섞임"], ["커피 4500원과 수정 01번 금액 5000원", "섞임"], ["커피 4500원이랑 삭제 01번", "섞임"], ["커피 4500원 수정 01번 금액 5000원", "섞임"], ["커피 4500원 삭제 01번", "섞임"],
  // 내용까지 적은 줄(또는 금액 줄이 둘) 뒤의 ‘예산’ 은 기록 + 예산 조회일 수 있다.
  ["식비 30만원\n예산", "섞임"], ["커피 4500원\n예산", "섞임"], ["커피\n4500원\n예산", "섞임"], ["50만원\n60만원\n예산", "섞임"], ["커피 4500원\n30만원\n예산", "섞임"], ["식비\n30만원\n40만원\n예산", "섞임"], ["4500원\n남은예산", "섞임"],
  ["커피 4500원\n본인확인: 234567", "확인 섞임"], ["본인확인 123456\n점심 7000원", "확인 섞임"],
  ["예산설정 50만원\n택시 12000원", "예산 섞임"], ["식비 예산설정 50만원\n택시 8000원", "예산 섞임"], ["커피 4500원\n예산설정 30만원", "예산 섞임"], ["커피 4700원, 예산설정 회의 다과 30000원", "예산 섞임"], ["떡 2000원; 예산설정 30000원", "예산 섞임"], ["커피 4700원 그리고 예산설정 30000원", "예산 섞임"], ["커피 4500원\n예산정하기 30만원", "예산 섞임"],
  ["예산설정 50만원\n식비 예산 30만원", "예산 여럿"], ["예산설정\n식비 20만원\n교통 10만원", "예산 여럿"],
  ["수정 01번 금액 5000원\n수정 02번 금액 3000원", "명령 여럿"], ["수정 01번\n수정 02번 금액 3000원", "명령 여럿"], ["어제 삭제 01번\n수정 02번 금액 3000원", "명령 여럿"], ["수정 01번 금액 5000원\n삭제 02번", "명령 여럿"], ["커피 4500원, 삭제 01번, 삭제 02번", "명령 여럿"], ["예산설정 50만원\n수정 01번 금액 5000원", "명령 여럿"],
];
const PASS = [
  "커피 4500원", "커피 4500원\n빵 3000원", "오늘 지출\n커피 4500원", "오늘 요약\n커피 4500원", "정산\n지수 3만원\n민지 2만원", "커피 4500원\n기록해줘", "커피 4500원\n오늘 기록 끝!", "커피 4500원\n정산", "1. 커피 4500원\n2. 빵 3000원", "1번 커피 4500원\n2번 빵 3000원",
  "예산시장 국수 9000원", "예산안 책 15000원", "예산설정회의 다과 30000원", "저예산 영화표 12000원", "저예산 추가 촬영 50000원", "회사예산 회식 80000원", "예산설정 50만원?", "모임비예산설정 5만원 했어",
  "수정 테이프 1500원", "바지 수정 5000원", "2번 출구 3000원", "7번가피자 18000원", "본인확인 수수료 5000원", "본인확인 5000원", "본인확인 5000 원", "본인확인 12,000원", "본인확인 1만원", "본인확인 코드 5000₩", "본인확인코드 ５０００￦", "본인확인 코드 5000원", "본인확인 5000KRW", "본인확인 서비스 5000 won", "본인확인 서류 발급 12000",
  // 쉼표 뒤가 명령이 아닌 말, 쉼표까지 그 칸의 값인 수정 명령
  "커피 4500원, 2번 환승", "버스 1500원, 3번 탐", "커피 4500원, 방금 삼", "커피 4500원, 수정 테이프 1500원", "택시 8000원, 최근 요금 오름", "커피 4500원, 영수증 확인", "수정 01번 내용 점심, 커피 4500원", "수정 01번, 금액 5000원", "수정 01번 금액 5000원, 내용 커피",
  // 한 줄 안에서 쉼표·가운뎃점·괄호 뒤에 덧붙인 낱말 — 조회·복구 말이어도 기록이다(앞 판 그대로 저장)
  "마트 35000원, 내역", "마트 35000원·내역", "사진 네 장 4000원(홈·내역)", "커피 4500원,오늘기록", "커피 4500원, 남은예산", "커피 4500원, 최근기록", "커피 4500원, 빵 3000원, 내역", "노트북 수리 50000원, 복구", "노트북 수리 50000원·복구", "노트북 수리 50000원, 복구 1회", "노트북 수리 50000원, 복구 5000원", "증명사진 15000원·수정 2회 포함", "증명사진 15000원, 수정 2번 포함", "증명사진 15000원 수정 2회", "도자기 15000원 복구 1회", "앱 5000원 삭제 3번 했음", "커피 4500원하고 요약본 인쇄 3000원", "커피 4500원과 빵 3000원", "기록, 커피 4500원", "간식 5000원·예산", "선물 30000원, 예산",
  "예산잡지 5000원", "예산정리노트 3000원", "예산내역서 복사 3000원", "본인확인 코드북 5000원", "기록 커피 4500원",
  "수정 01번 금액 8000원", "01번을 8000원으로", "수정 01번을 8000원으로 바꿔줘", "01번금액 5000원", "수정 01번\n금액 5000원", "수정 01번\n5000원", "수정 01번 금액 5000원\n내용 라떼", "삭제 01번", "복구 01번", "", "안녕", "예산\n식비\n30만원",
];
const DIRECT = ["예산설정 50만원", "이번 달예산설정 50만원", "다음 달예산설정 35만원", "예산설정은 50만원", "식비 예산 30만원", "예산설정\n50만원", "이번 달 예산\n50만원", "예산 100만원", "내년 1월 식비 예산 22만원", "예산 관련 책 15000원",
  // 금액만 적은 줄과 ‘예산’ 을 나눠 쓴 한 명령(예전 그대로 예산이다)
  "50만원\n예산", "식비\n30만원\n예산", "50만원\n월 예산", "５０만원\n예산", "식비\n３０만원\n예산", "만 오천원\n예산"];
await withClock(DAY, async () => {
  for (const [text, want, why] of BLOCK) {
    check(() => { const got = kakaoCommandGuardV229181(text).kind; assert(got === (KIND[want] || ""), `판정 ${got || "없음"}`); }, `1 판정: ${JSON.stringify(text)} = ${want || `막지 않음(${why})`}`);
    if (want) check(() => assert(kakaoCommandGuardTextV229181(KIND[want]).startsWith(TEXT[want]), kakaoCommandGuardTextV229181(KIND[want])), `1 답: ${want} 의 글`);
  }
  for (const text of PASS) check(() => { const got = kakaoCommandGuardV229181(text); assert(!got.kind && !got.budget, show(got)); }, `1 막지 않음: ${JSON.stringify(text)}`);
  for (const text of DIRECT) check(() => { const got = kakaoCommandGuardV229181(text); assert(!got.kind && got.budget === true && classifyKakaoBudgetV229181(text) === "direct", show(got)); }, `1 예산 명령 하나: ${JSON.stringify(text)}`);
  // 봇 부르기·전각 숫자·되풀이한 빈칸이 끼어도 같다.
  for (const [text, want] of [[`${BOT} 예산정하기 20만원`, "budget_guide"], [`${BOT} 커피 4500원\n${BOT} 수정 01번 금액 5000원`, "mixed"], ["본인확인　２３４５６７", "reauth"], [`본인확인${" ".repeat(400)}234567`, "reauth"], [`수정 01번을${" ".repeat(400)}8000원`, "edit"]]) {
    check(() => { const got = kakaoCommandGuardV229181(text).kind; assert(got === want, got || "없음"); }, `1 판정: ${JSON.stringify(text.replace(/ {9,}/g, "(빈칸 400)"))} = ${want}`);
  }
  // 칸 줄이 되풀이되는 수정 명령·쉼표로 이은 조각에서도 길이에 비례한다(이어 붙인 글을 줄마다 다시 읽으면 제곱이다 — 상한보다 긴 글로 잰다).
  for (const [name, text, want] of [["수정 01번 + 칸 줄", `수정 01번\n${"메모 하나\n".repeat(3000)}4500원`, "mixed"], ["쉼표 조각", `${"커피 4500원, ".repeat(1500)}수정 테이프`, ""]]) {
    check(() => { const at = process.hrtime.bigint(), got = kakaoCommandGuardV229181(text).kind, ms = Number(process.hrtime.bigint() - at) / 1e6; assert(got === want && ms < 1500, `${got} ${ms.toFixed(0)} ms`); }, `1 긴 글의 판정 시간(${name}, ${text.length}자)`);
  }
  // 글이 네 배로 길어질 때 걸리는 시간도 네 배 안팎이어야 한다(제곱이면 열여섯 배다). 가장 빠른 값끼리 견주고, 느린 기계의 흔들림(30 ms)을 뺀다.
  // V22.9.182: 재는 길이를 1,500 → 6,000 조각에서 375 → 1,500 조각으로 줄였다(받는 글의 상한 1,500자보다는 여전히 길다). 6만 자에서는 정상 코드도 열 배쯤 걸려(쉼표 조각) 여유 100 ms 로만
  // 통과했고, 느린 CI 실행기에서 떨어졌다(61.4 → 667.4 ms). 짧은 쪽에서는 네 배 안팎이라 기계 속도에 기대지 않는다.
  for (const [name, make] of [["수정 01번 + 칸 줄", (n) => `수정 01번\n${"메모 하나\n".repeat(n)}4500원`], ["쉼표 조각", (n) => `${"커피 4500원, ".repeat(n)}수정 테이프`], ["이음말 조각", (n) => `${"커피 4500원하고 ".repeat(n)}빵 3000원`]]) {
    const best = (text) => Math.min(...[1, 2, 3, 4, 5].map(() => { const at = process.hrtime.bigint(); kakaoCommandGuardV229181(text); return Number(process.hrtime.bigint() - at) / 1e6; }));
    check(() => { const short = best(make(375)), long = best(make(1500)); assert(long < short * 9 + 30, `${short.toFixed(1)} → ${long.toFixed(1)} ms`); }, `1 판정 시간은 길이에 비례한다(${name})`);
  }
  // 정하는 말 앞에 이름을 둔 꼴도 꼬리가 금액 하나일 때만 예산이다(예전에는 첫 금액만 꺼내 사용자 분류 ‘모임비’ 의 예산을 덮어썼다).
  for (const text of ["모임비예산 설정 5만원 했어", "모임비예산설정 회비 7만원"]) check(() => assert(parseDirectBudgetSetCommand(text) === null, show(parseDirectBudgetSetCommand(text))), `1 예산 읽기: ‘${text}’ 는 예산 명령이 아니다`);
  for (const [text, category, amount] of [["모임비예산 설정 5만원", "모임비", 50000], ["식비 예산 설정 30만원", "식비", 300000], ["식비 예산 설정 30만원으로", "식비", 300000], ["식비 예산 설정 월 30만원", "식비", 300000], ["다음달 식비 예산 저장 1만 5천원", "식비", 15000]]) {
    check(() => { const got = parseDirectBudgetSetCommand(text); assert(got?.category === category && got?.amount === amount, show(got)); }, `1 예산 읽기: ‘${text}’ 는 예전처럼 ${category} ${amount}`);
  }
  // 만들기·참여 단계를 끊는 예산 명령은 전체·기본 분류만이다(‘우리집 예산 50만원’ 은 새 가계부 이름일 수 있다).
  for (const [text, want] of [["예산설정 50만원", true], ["식비 예산 30만원", true], ["우리집 예산 50만원", false], ["커피 4500원", false]]) check(() => assert(isKakaoBudgetPlainTargetV229181(text) === want, String(!want)), `1 분류를 읽지 않고 아는 예산: ‘${text}’ = ${want}`);
  check(() => assert(["본인확인 수수료 5000원", "본인확인 코드 발급비 5000원", "본인확인 5000원", "우리본인확인 234567", "본인 234567", "확인 234567", ""].every((text) => !kakaoLooseReauthV229181(text)), "본인 확인으로 읽힌다"), "1 본인 확인 꼴이 아닌 말");
});

// ── 2. 장면: 막을 말은 두 채널에서 아무것도 쓰지 않는다 ────────────────────────────────────────────
const digits = /\d{4,}/;
for (const [text, want] of BLOCK) {
  if (!want) continue;
  for (const [way, room] of WAYS) {
    const out = await run(text, { room });
    const name = `2 ${way}: ${JSON.stringify(text)}`;
    check(() => assert(out.status === 200 && out.untouched, show([out.added, out.changed, out.removed, out.budgets])), `${name} — 새 기록·바뀐 기록·예산이 없다`);
    check(() => assert(out.bubbles.length === 1 && out.text.startsWith(TEXT[want]), show(out.text)), `${name} — ‘${want}’ 답 하나`);
    check(() => assert(out.nlu === "clarify" && out.households === 0 && out.users === 0 && !out.writes.length, `${out.nlu} · ${show(out.writes)}`), `${name} — 되묻는 답으로 세고 DB 에 쓰지 않는다`);
    check(() => assert(out.calls <= (text.includes("\n") || /^예산/.test(text) ? 2 : 0), `DB ${out.calls}`), `${name} — DB 호출 0(여러 줄·‘예산…’ 은 열린 예산 단계를 보느라 2)`);
    if (want.startsWith("확인")) check(() => assert(!digits.test(out.text), show(out.text)), `${name} — 답이 번호를 되풀이하지 않는다`);
    if (room) check(() => assert(!out.data?.template?.quickReplies && !JSON.stringify(out.data).includes("carousel"), show(out.data?.template)), `${name} — 단톡방에서 못 쓰는 꼴이 없다`);
  }
}
// 처리기가 읽는 예산 명령은 두 채널 모두 예산이다(예전 단톡방은 지출).
for (const [text, key, amount] of [["이번 달예산설정 50만원", `${MONTH}|__total`, 500000], ["다음 달예산설정 35만원", "2027-01|__total", 350000], ["예산설정은 50만원", `${MONTH}|__total`, 500000], ["예산설정\n50만원", `${MONTH}|__total`, 500000],
  ["50만원\n예산", `${MONTH}|__total`, 500000], ["５０만원\n예산", `${MONTH}|__total`, 500000], ["만 오천원\n예산", `${MONTH}|__total`, 15000], ["식비\n30만원\n예산", `${MONTH}|식비`, 300000], ["예산\n식비\n30만원", `${MONTH}|식비`, 300000]]) {
  for (const [way, room] of WAYS) {
    const out = await run(text, { room });
    check(() => assert(!out.added.length && out.budgets.length === 1 && out.budgets[0] === `${key}|${amount}` && out.text.includes("예산을 설정했어요"), `${show(out.added)} ${show(out.budgets)} — ${show(out.text)}`), `2 ${way}: ${JSON.stringify(text)} = 예산 ${key} ${amount}`);
  }
}
// 사용자 분류가 있으면 그 분류의 예산이고, 알리는 말·다른 말이 낀 꼴로는 그 예산을 덮지 않는다.
for (const [way, room] of WAYS) {
  const prepare = (fx) => { addCategory(fx, "모임비"); addCategory(fx, "관련 책"); };
  const held = await run(["모임비예산설정 5만원", "모임비예산 설정 9만원 했어", "모임비예산설정 회비 7만원"], { room, prepare });
  check(() => assert(!held.added.length && held.budgets.length === 1 && held.budgets[0] === `${MONTH}|모임비|50000`, `${show(held.budgets)} ${show(held.added)}`), `2 ${way}: 사용자 분류 ‘모임비’ 예산은 5만원 그대로(알리는 말이 덮지 않는다)`);
  const book = await run("예산 관련 책 15000원", { room, prepare });
  check(() => assert(!book.added.length && book.budgets[0] === `${MONTH}|관련 책|15000`, `${show(book.budgets)} — ${show(book.text)}`), `2 ${way}: 사용자 분류 ‘관련 책’ 이 있으면 ‘예산 관련 책 15000원’ 은 예전처럼 그 예산`);
}

// ── 3. 처음 온 사람: 계정·가계부를 만들지 않는다 ──────────────────────────────────────────────────
for (const text of ["예산정하기 20만원", "01번금액5000원", "본인확인: 234567", "커피 4500원\n수정 01번 금액 5000원", "예산설정 50만원\n택시 12000원"]) {
  for (const [way, room] of WAYS) {
    const out = await run(text, { room, seed: "" });
    check(() => assert(out.untouched && out.households === 0 && out.users === 0 && /저장하지 않았어요/.test(out.text), `가계부 +${out.households} 사용자 +${out.users} ${show(out.added)} — ${show(out.text)}`), `3 처음 온 사람(${way}): ${JSON.stringify(text)} 는 가계부·사용자·기록을 만들지 않는다`);
  }
}
for (const text of ["이번 달예산설정 50만원", "예산설정은 50만원"]) {
  const direct = await run(text, { seed: "" });
  const control = await run("예산설정 50만원", { seed: "" });
  check(() => assert(direct.untouched && direct.households === 0 && direct.text === control.text && direct.text.includes("첫 기록을 보내면 바로 시작돼요"), show(direct.text)), `3 처음 온 사람(1:1): ‘${text}’ 는 ‘예산설정 50만원’ 과 같은 시작 안내(예전에는 50만원 지출)`);
  const room = await run(text, { room: true, seed: "" });
  check(() => assert(!room.added.length && room.households === 1 && room.budgets.length === 1 && room.budgets[0] === `${MONTH}|__total|500000`, `${show(room.budgets)} ${show(room.added)} — ${show(room.text)}`), `3 처음 부른 단톡방: ‘${text}’ 는 공동 가계부를 준비하고 예산을 정한다`);
}

// ── 4. 열린 수정 창·흐름은 그대로 ─────────────────────────────────────────────────────────────
for (const [way, room] of WAYS) {
  for (const text of ["예산정하기 20만원", "본인확인: 234567", "1번을 5000원", "3번금액5000원", "커피 4500원\n수정 01번 금액 5000원", "예산설정 50만원\n택시 12000원"]) {
    const out = await run(["수정 01번", text, "금액", "5000원"], { room });
    check(() => assert(/저장하지 않았어요/.test(out.replies[1].text) && !out.added.length && !out.budgets.length && out.changed.length === 1 && out.changed[0].includes("|5000|"), `${show(out.replies[1].text)} ${show([out.added, out.changed, out.budgets])}`), `4 수정 창(${way}): ${JSON.stringify(text)} 뒤에도 창이 남아 이어서 금액을 고친다`);
  }
  for (const text of ["이번 달예산설정 50만원", "예산설정은 50만원", "예산설정 50만원"]) {
    const out = await run(["수정 01번", text, "금액", "5000원"], { room });
    check(() => assert(!out.added.length && out.budgets.length === 1 && out.budgets[0] === `${MONTH}|__total|500000` && out.changed.length === 1, `${show(out.budgets)} ${show(out.added)} ${show(out.changed)}`), `4 수정 창(${way}): ‘${text}’ 는 예산을 정하고 창은 남는다`);
  }
  const memo = await run(["수정 01번", "내용", "예산 100만원"], { room });
  check(() => assert(!memo.budgets.length && memo.changed.length === 1 && memo.changed[0].endsWith("|예산 100만원|"), show([memo.changed, memo.budgets])), `4 수정 창(${way}): 정하는 말이 없는 ‘예산 100만원’ 은 예전처럼 ‘내용’ 칸의 값`);
  const record = await run(["수정 01번", "커피 4500원"], { room });
  check(() => assert(record.added.length === 1 && record.added[0].includes("|4500|"), show(record.added)), `4 수정 창(${way}): ‘커피 4500원’ 은 예전처럼 새 기록`);

  // 이름을 묻는 중 — 예산 명령은 예산이 되고 다음 말이 이름이다.
  for (const [text, budgets] of [["예산 설정 50만원", [`${MONTH}|__total|500000`]], ["예산설정 50만원", [`${MONTH}|__total|500000`]], ["예산 50만원", [`${MONTH}|__total|500000`]], ["예산정하기 20만원", []], ["01번금액5000원", []], ["본인확인: 234567", []]]) {
    const out = await run(["내 이름 설정", text, "민지"], { room });
    check(() => assert(!out.added.length && show(out.budgets) === show(budgets) && out.aliases.length === 1 && out.aliases[0] === "민지", `${show(out.budgets)} ${show(out.added)} 이름 ${show(out.aliases)}`), `4 이름 단계(${way}): ‘${text}’ 뒤의 ‘민지’ 가 이름(${budgets.length ? "예산도 정함" : "저장 없음"})`);
  }
  // 새 가계부 만들기·초대코드·가계부 고르기.
  for (const start of ["새 가계부 만들기", "초대코드로 참여"]) {
    for (const [text, key] of [["예산설정 50만원", "__total|500000"], ["식비 예산 30만원", "식비|300000"]]) {
      const out = await run([start, text], { room });
      check(() => assert(out.budgets.length === 1 && out.budgets[0] === `${MONTH}|${key}` && !out.flows.length && out.households === 0 && !out.added.length, `${show(out.budgets)} ${show(out.flows)} — ${show(out.text)}`), `4 ${start}(${way}): ‘${text}’ 는 예산을 정하고 단계를 끝낸다`);
    }
    const near = await run([start, "예산정하기 20만원"], { room });
    check(() => assert(near.untouched && near.flows.length === 1 && near.text.startsWith(TEXT.예산), `${show(near.flows)} — ${show(near.text)}`), `4 ${start}(${way}): 읽지 못하는 예산 말은 단계를 그대로 두고 되묻는다`);
  }
  const named = await run(["새 가계부 만들기", "우리집 예산 50만원"], { room });
  check(() => assert(!named.budgets.length && named.flows.length === 1, `${show(named.budgets)} ${show(named.flows)}`), `4 새 가계부 만들기(${way}): 이름일 수 있는 ‘우리집 예산 50만원’ 은 예전처럼 단계가 받는다`);

  // 예산 단계.
  const total = ["예산설정", "전체 월 예산"], food = ["예산설정", "카테고리별 예산", "식비"];
  for (const [steps, budgets, why] of [
    [[...total, "예산설정 60만원"], [`${MONTH}|__total|600000`], "정하는 말까지 적은 명령은 바로 정한다"], [[...total, "식비 예산설정 30만원"], [`${MONTH}|식비|300000`], "분류를 적은 명령은 그 분류"],
    [[...food, "외식 예산설정 30만원"], [`${MONTH}|외식|300000`], "분류를 적은 명령은 그 분류"], [[...food, "전체 예산설정 30만원"], [`${MONTH}|__total|300000`], "‘전체’ 를 적으면 전체"],
  ]) {
    const out = await run(steps, { room });
    check(() => assert(show(out.budgets) === show(budgets) && !out.flows.length && !out.added.length, `${show(out.budgets)} ${show(out.flows)} — ${show(out.text)}`), `4 예산 단계(${way}): ${steps.slice(1).join(" → ")} — ${why}`);
  }
  for (const [steps, start, why] of [
    [[...food, "예산설정 30만원"], "예산 금액을 묻는 중이라 아직 저장하지 않았어요.\n식비 예산을 30만원으로", "식비 금액을 묻는 중의 전체 예산 명령은 예전처럼 되묻는다"],
    [[...total, "예산은 60만원"], "예산 금액을 묻는 중이라 아직 저장하지 않았어요.", "정하는 말이 없는 꼴은 예전처럼 되묻는다"],
    [[...total, "예산정하기 20만원"], "예산 금액을 묻는 중이라 아직 저장하지 않았어요.\n전체 예산을 20만원으로", "그 금액으로 정할지 단추로 묻는다"],
    [[...total, "외식 예산정하기 30만원"], TEXT.예산, "다른 분류를 적었으면 그 단계의 금액으로 권하지 않는다"],
    [[...total, "본인확인: 234567"], TEXT.확인, "번호를 금액으로 권하지 않는다"],
    [[...total, "01번금액5000원"], TEXT.수정, "번호를 금액으로 권하지 않는다"],
  ]) {
    const out = await run(steps, { room });
    check(() => assert(out.untouched && out.flows.length === 1 && out.text.startsWith(start), `${show(out.flows)} ${show(out.budgets)} — ${show(out.text)}`), `4 예산 단계(${way}): ${steps.slice(1).join(" → ")} — ${why}`);
  }
  for (const text of ["커피 4500원\n전체 예산 90만원", "커피 4500원\n수정 01번 금액 5000원"]) {
    const out = await run([...total, text], { room });
    check(() => assert(out.untouched && !out.flows.length && out.text.startsWith("예산 금액을 묻는 중이라 아직 저장하지 않았어요. 예산 설정은 멈췄어요."), `${show(out.flows)} — ${show(out.text)}`), `4 예산 단계(${way}): 여러 줄 ${JSON.stringify(text)} 는 V22.9.159 답(단계를 닫고 한 줄씩 다시)`);
  }
  const set = await run([...total, "예산정하기 20만원", "예산으로 정하기", { press: "설정하기" }], { room });
  check(() => assert(set.budgets.length === 1 && set.budgets[0] === `${MONTH}|__total|200000` && !set.added.length, `${show(set.budgets)} — ${show(set.text)}`), `4 예산 단계(${way}): 되묻기의 ‘예산으로 정하기’ → 확인 단추로 20만원`);
}

// ── 5. 번호는 어디에도 남지 않고, 늦은 답·되풀이한 말도 같은 안내 ─────────────────────────────────────────
// 실패 사례 저장을 켠 가장 나쁜 경우로 본다. 여섯 자리 번호는 글의 지문만 있어도 100만 번 넣어 보면 나오므로, 지문도 고정된 이름(‘본인확인’)의 것이어야 한다.
const fnv = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return `nlu_${(h >>> 0).toString(16).padStart(8, "0")}`; };
// 진단 기록은 NLU 사건의 표본·지문, DB 로 보낸 글(실패 사례·집계 요청 — 아래 sent)과 DB 에 남은 줄에서 본다 — 답까지 나간 말의 스킬 사건(received·ok)은 원래 글을 남기지 않아 볼 것이 없다.
const events = (fx) => ({
  nlu: (globalThis.__AB_NLU_RUNTIME_EVENTS || []).map((event) => [event.sample || "", event.sample_hash || ""]),
  db: JSON.stringify([fx.db.nlu_failure_samples, fx.db.accountbook_settings, fx.db.transactions]),
});
for (const [way, room] of WAYS) {
  const env = { NLU_PERSIST_FAILURE_SAMPLES: "1" }, prepare = () => { for (const name of ["__AB_NLU_RUNTIME_EVENTS", "__AB_SKILL_EVENTS"]) if (Array.isArray(globalThis[name])) globalThis[name].length = 0; };
  const sent = [], record = (request) => { sent.push(`${request.url.pathname} ${request.url.search} ${request.init?.body || ""}`); return null; };
  for (const [text, number] of [["본인확인: 234567", "234567"], ["본인확인 23456", "23456"], ["커피 4500원\n본인확인: 345678", "345678"], ["본인확인 번호 456 789", "456 789"]]) {
    sent.length = 0;
    const out = await run([{ text, hook: record }], { room, env, prepare, inspect: events });
    check(() => assert(out.inspected.nlu.length === 1 && ["", "본인확인"].includes(out.inspected.nlu[0][0]) && out.inspected.nlu[0][1] === fnv("본인확인"), show(out.inspected.nlu)), `5 ${way}: ${JSON.stringify(text)} 의 표본·지문은 고정된 이름의 것`);
    const wire = decodeURIComponent(sent.join("\n")).replace(/\\n|\+/g, " "), digitsOnly = number.replace(/\D/g, "");
    check(() => assert(/rpc\/record_nlu_failure_sample.*p_sample_hash/.test(wire) && ![number, digitsOnly].some((value) => wire.includes(value) || out.inspected.db.includes(value)), show(wire)), `5 ${way}: ${JSON.stringify(text)} 의 번호를 DB 에 보내지도(실패 사례를 보내는 요청 포함) 남기지도 않는다`);
  }
  const control = await run("01번금액5000원", { room, env, prepare, inspect: events });
  check(() => assert(control.inspected.nlu.length === 1 && control.inspected.nlu[0][0].includes("01번금액5000원") && control.inspected.nlu[0][1] !== fnv("본인확인"), show(control.inspected.nlu)), `5 ${way}: 다른 되묻기의 글은 표본에 있다(위 단언의 대조)`);
}
const slow = async ({ url }) => { if (url.pathname.endsWith("/users") || url.pathname.endsWith("/accountbook_settings")) await new Promise((resolve) => setTimeout(resolve, 260)); return null; };
for (const [way, room] of WAYS) {
  for (const text of ["커피 4500원\n수정 01번 금액 5000원", "예산설정 50만원\n택시 12000원"]) {
    const out = await run([{ text, hook: slow }], { room, env: { KAKAO_RESPONSE_BUDGET_MS: "200" } });
    check(() => assert(out.nlu === "deferred" && out.untouched && /모두 저장하지 않았어요/.test(out.text) && !/늦어지고/.test(out.text), `${out.nlu} — ${show(out.text)}`), `5 늦은 답(${way}): ${JSON.stringify(text)} 도 같은 안내(‘저장 확인이 늦어지고 있어요’ 가 아니다)`);
  }
}
{
  // 처리 중에 같은 말이 다시 오면(카카오 재전송) 답이 보낸 번호를 예시로 되풀이하지 않는다.
  const out = await run("커피 4500원", { inspect: async (fx) => {
    const first = say(fx, "본인확인: 234567", { raw: true }), second = say(fx, "본인확인: 234567", { raw: true });
    return (await Promise.all([first, second])).map((reply) => reply.text);
  } });
  check(() => assert(out.inspected.length === 2 && out.inspected.every((text) => text && !digits.test(text)), show(out.inspected)), "5 겹쳐 온 본인 확인 말: 두 답 모두 번호가 없다");
}
if (!BLOCK.length) fail("막을 말이 없다");
finish();
