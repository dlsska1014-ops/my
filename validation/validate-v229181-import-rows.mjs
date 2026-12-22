#!/usr/bin/env node
// V22.9.181 가져오기에서 금액·구분을 잘못 정하던 세 가지:
//  A2-11 금액 열이 있는데 그 칸이 빈 행 — 내용의 숫자(‘버스 1001’)를 금액으로 찾지 않고 missing_amount 로 확인하게 한다.
//  A2-12 파일의 부호 규칙(음수 = 지출)은 저장 후보가 될 행만 보고 정하고, 부호와 내용이 어긋난 행은 처음에 체크하지 않는다(관리자 가져오기는 저장하지 않고 돌려준다).
//  A7-01 ‘원’ 을 떼면 다른 금액이 되는 칸(‘2만3원’)은 invalid_amount 로 확인하게 한다(머리글 없는 표도 자연어 해석으로 넘기지 않는다).
// 픽스처 + app.fetch, 바깥 요청 없음.
import { app, BASE, ctx, fixture, post, withClock } from "./lib-audit-v22934.mjs";
import { suite } from "./lib-save-guard-v229181.mjs";
import { parseFlexibleImportRecords } from "../src/index.js";

const { check, assert, show, finish } = suite("V22.9.181 가져오기 — 빈 금액 칸·부호 규칙·‘원’ 을 떼면 다른 금액 검사 통과");
const H = "날짜,내용,금액\n", U = "날짜,금액,내용\n", T = "날짜,구분,금액,내용\n";
const ASK = "파일 전체의 부호 규칙(양수 = 수입)으로 수입 처리했습니다. 내용이 지출로 보여 확인이 필요합니다.", PLAIN = "파일 전체의 부호 규칙(양수 = 수입)으로 수입 처리했습니다.";
// 행마다 ‘구분:금액:내용[:확인]’, 빠진 행은 ‘행번호✕까닭’. 원래 줄 차례로 잇는다.
function read(text, options = {}) {
  const out = parseFlexibleImportRecords(text, "house-home", "user-bin", { source: "my_import", ...options }), lines = new Map();
  for (const entry of out.accepted) lines.set(entry.row_number, `${entry.row.type === "income" ? "수입" : "지출"}:${entry.row.amount}:${entry.row.memo}${entry.row._import_needs_confirmation ? ":확인" : ""}`);
  for (const entry of out.rejected) lines.set(entry.row_number, `✕${entry.reason_code}`);
  return { out, mode: out.sign_convention.mode, seen: [out.sign_convention.amount_rows, out.sign_convention.negative_rows], lines: [...lines].sort((a, b) => a[0] - b[0]).map((entry) => entry[1]), warnings: out.accepted.map((entry) => entry.row._import_warnings) };
}
const same = (text, expected, name, options) => { const got = read(text, options); check(() => assert(show(got.lines) === show(expected), `${show(got.lines)} ≠ ${show(expected)}`), name); return got; };

await withClock("2026-12-21", async () => {
  // ═══ 1. 빈 금액 칸 ══════════════════════════════════════════════════════════════════════════════
  same(H + "2026-12-20,버스 1001,\n2026-12-19,커피,4900\n2026-12-21,주차 1204,", ["✕missing_amount", "지출:4900:커피", "✕missing_amount"], "금액 칸이 빈 두 행은 저장 후보가 아니다");
  same(H + "2026-12-20,커피 4500원,", ["✕missing_amount"], "내용에 금액처럼 보이는 글이 있어도 금액 칸이 비었으면 묻는다");
  same(H + "2026-12-20,커피 4500원,   ", ["✕missing_amount"], "빈칸만 든 금액 칸도 빈 칸이다");
  same(H + "2026-12-20,버스 1001,-\n2026-12-20,버스 1001,0", ["✕invalid_amount", "✕invalid_amount"], "‘-’·‘0’ 은 예전처럼 금액 형식 오류다");
  same("날짜,내용,입금액,출금액\n2026-12-20,버스 1001,,\n2026-12-20,월급,3000000,\n2026-12-20,커피,,4500", ["✕missing_amount", "수입:3000000:월급", "지출:4500:커피"], "입금액·출금액이 모두 빈 행만 빠진다");
  same("날짜,내용,출금액\n2026-12-20,버스 1001,", ["✕missing_amount"], "출금액 열 하나만 있어도 같다");
  same("날짜\t내용\t금액\n2026-12-20\t버스 1001\t", ["✕missing_amount"], "탭으로 나눈 표");
  same('[{"date":"2026-12-20","memo":"버스 1001","amount":null},{"date":"2026-12-20","memo":"커피","amount":4500}]', ["✕missing_amount", "지출:4500:커피"], "JSON 의 빈 금액");
  same("날짜: 2026-12-20 | 내용: 버스 1001 | 금액:\n날짜: 2026-12-20 | 내용: 버스 1001 | 금액: 1500", ["✕missing_amount", "지출:1500:버스 1001"], "‘금액:’ 뒤가 빈 줄");
  same("날짜: 2026-12-20 | 내용: 버스 1001 | 출금액 =", ["✕missing_amount"], "‘출금액 =’ 뒤가 빈 줄");
  same("날짜: 2026-12-20 | 내용: 버스 1001 | 금액：", ["✕missing_amount"], "전각 쌍점으로 끝난 ‘금액：’");
  // Codex 재검토 P1-18: 값이 있는 전각 항목은 그 값이고(예전: 버스 번호 1,001원), 쉼표로 이은 줄은 적어 둔 금액 항목과 찾은 금액이 다르면 확인할 줄이다(예전: 1,001원, ‘12,500’ 은 500원).
  for (const line of ["날짜: 2026-12-20 | 내용: 버스 1001 | 금액： 1500", "날짜: 2026-12-20 | 내용: 버스 1001 | 금액：1500", "날짜： 2026-12-20 | 내용： 버스 1001 | 금액： 1500"]) same(line, ["지출:1500:버스 1001"], `전각 쌍점의 금액 항목: ${line}`);
  for (const line of ["날짜: 2026-12-20, 내용: 버스 1001, 금액: 1500", "날짜: 2026-12-20, 내용: 버스 1001, 금액： 1500", "날짜: 2026-12-20, 내용: 버스 1001, 금액: 12,500"]) same(line, ["✕ambiguous_amount"], `쉼표로 이은 줄의 금액 항목이 찾은 금액과 다름: ${line}`);
  for (const line of ["날짜: 2026-12-20, 내용: 버스 1001, 금액:", "날짜: 2026-12-20, 내용: 버스 1001, 금액："]) same(line, ["✕missing_amount"], `쉼표로 이은 줄의 빈 금액 항목: ${line}`);
  same("2026-12-20 | 버스 1001 | 금액:\n2026-12-20 | 버스 1001 | 금액：", ["✕missing_amount", "✕missing_amount"], "읽은 항목이 없어도 빈 금액 항목이 있으면 내용의 숫자를 금액으로 찾지 않는다");
  same("내용: 버스 1001 | 금액:", ["✕missing_date"], "날짜도 없으면 오늘로 채워 저장하지 않는다");
  // 그대로인 것: 금액 열이 없는 표·키 값 줄·글은 예전처럼 행 안에서 금액을 찾는다.
  { const got = read("날짜,구분,내용\n2026-12-20,지출,커피 4500원"); check(() => assert(got.out.header_row === 0 && got.out.rows.length === 1 && got.out.rows[0].amount === 4500, show(got.lines)), "금액 열이 없는 표는 머리글 없는 표로 읽어 예전 그대로다"); }
  same("날짜: 2026-12-20 | 내용: 커피 4500원", ["지출:4500:커피 4500원"], "금액 항목이 없는 키 값 줄은 예전 그대로다");
  same("2026-12-20,커피,4500\n2026-12-20 저녁 12000원", ["지출:4500:커피", "지출:12000:저녁"], "머리글 없는 표와 글은 예전 그대로다");
  // 미리보기에서 열 연결을 바꾼 표: 금액으로 이은 열을 본다.
  const mapped = "날짜,내용,금액,비고\n2026-12-20,버스 1001,700,\n2026-12-20,커피,800,4500";
  same(mapped, ["지출:700:버스 1001", "지출:800:커피 / 4500"], "열 연결을 바꾸기 전");
  same(mapped, ["✕missing_amount", "지출:4500:커피"], "열 연결로 금액에 이은 칸이 비었다", { mappingMetadata: true, mappingDelta: [{ section: 1, column_index: 2, field: "ignore" }, { section: 1, column_index: 3, field: "amount" }] });

  // ═══ 2. 부호 규칙은 저장 후보만 보고 ═══════════════════════════════════════════════════════════
  const dated = same(H + ",버스,-1500\n,커피,-4900\n2026-12-21,점심,12000", ["✕missing_date", "✕missing_date", "지출:12000:점심"], "날짜 없는 음수 두 행이 점심을 수입으로 만들지 않는다");
  check(() => assert(dated.mode === "default" && !dated.warnings[0].length, show([dated.mode, dated.warnings])), "그 점심에는 경고도 없다");
  for (const [name, bad] of [["읽지 못한 날짜", "미정"], ["달력에 없는 날", "2026-02-30"], ["뒤에 글자가 붙은 날짜", "2026-12-20원"], ["먼 해", "2031-12-20"]]) same(`${H}${bad},버스,-1500\n${bad},커피,-4900\n2026-12-21,점심,12000`, ["✕invalid_date", "✕invalid_date", "지출:12000:점심"], `${name}인 음수 두 행도 같다`);
  same("날짜,내용,입금액,출금액\n2026-12-20,버스,-1500,-1500\n2026-12-20,커피,-4900,-4900\n2026-12-21,점심,,12000", ["✕both_income_expense", "✕both_income_expense", "지출:12000:점심"], "입금액·출금액이 함께 든 행");
  same("날짜,내용,금액,통화\n2026-12-20,버스,-1500,USD\n2026-12-20,커피,-4900,USD\n2026-12-21,점심,12000,KRW", ["✕ambiguous_amount", "✕ambiguous_amount", "지출:12000:점심"], "외화 행");
  same(`${H}2026-12-20,버스,-$1500\n2026-12-20,커피,-3000000000\n2026-12-20,${"가".repeat(170)},-4900\n2026-12-21,점심,12000`, ["✕ambiguous_amount", "✕amount_too_large", "✕memo_too_long", "지출:12000:점심"], "외화 기호·한도를 넘는 금액·긴 메모 행");
  same('날짜,금액,내용,분류\n2026-12-20,-500,커피,"식비\n외식"\n2026-12-20,-500,버스,"교통\n버스"\n2026-12-20,5000,동네가게,기타', ["✕invalid_field", "✕invalid_field", "지출:5000:동네가게"], "줄 바꿈이 든 분류라 빠지는 음수 두 행");
  same('날짜,금액,내용,구분\n2026-12-20,-500,커피,"신한\n카드"\n2026-12-20,-500,버스,"신한\n카드"\n2026-12-20,5000,동네가게,', ["✕invalid_field", "✕invalid_field", "지출:5000:동네가게"], "결제수단으로 읽는 구분 칸에 줄 바꿈이 들어 빠지는 음수 두 행");
  // 저장 후보인 음수 행이 정하는 규칙은 예전 그대로다(빠지는 양수 행이 규칙을 막지도 않는다).
  const bank = same(U + "2026-12-20,-8000,점심\n2026-12-20,-9000,저녁\n2026-12-20,3000000,월급", ["지출:8000:점심", "지출:9000:저녁", "수입:3000000:월급"], "은행식 파일은 예전처럼 음수 = 지출·양수 = 수입이다");
  check(() => assert(bank.mode === "signed" && show(bank.seen) === "[3,2]" && bank.out.warnings.some((line) => line.startsWith("부호 규칙: 금액이 있는 3행 중 2행이 음수라")), show([bank.mode, bank.seen, bank.out.warnings])), "은행식 파일의 부호 안내");
  const partly = same(U + "2026-12-20,-8000,점심\n,-700,껌\n2026-12-20,-9000,저녁\n미정,5000,커피\n미정,6000,커피\n미정,7000,커피\n2026-12-20,3000000,월급", ["지출:8000:점심", "✕missing_date", "지출:9000:저녁", "✕invalid_date", "✕invalid_date", "✕invalid_date", "수입:3000000:월급"], "빠지는 행이 섞여도 남는 행으로 정한다");
  check(() => assert(show(partly.seen) === "[3,2]", show(partly.seen)), "부호 안내의 행 수도 저장 후보만 센다");
  // 부호 규칙은 파일의 연도를 정한 뒤에 정한다: ‘2/29’ 는 2024년 파일에서만 날짜다.
  same(U + "2024-02-28,-8000,점심\n2/29,-9000,저녁\n2024-02-29,3000000,월급", ["지출:8000:점심", "지출:9000:저녁", "수입:3000000:월급"], "연도 없는 윤날이 든 은행식 파일");

  // ═══ 3. 부호와 내용이 어긋난 행 ═══════════════════════════════════════════════════════════════════
  const NEG = "2026-12-20,-8000,점심\n2026-12-20,-9000,저녁\n";
  for (const [memo, ask] of [["커피", true], ["점심값", true], ["카드 결제", true], ["쿠팡", true], ["관리비", true], ["수입맥주 구매", true], ["수입과자", true], ["급여로 커피 결제", true], ["홍길동", false], ["홍길동 이체", false], ["토스 송금", false], ["프로모션입금", false]]) {
    const got = same(`${U}${NEG}2026-12-20,5000,${memo}`, ["지출:8000:점심", "지출:9000:저녁", `수입:5000:${memo}${ask ? ":확인" : ""}`], `부호 파일의 양수 ‘${memo}’`);
    check(() => assert(show(got.warnings[2]) === show([ask ? ASK : PLAIN]), show(got.warnings[2])), `‘${memo}’ 의 경고 글`);
  }
  for (const memo of ["월급", "예금 이자", "용돈", "쿠팡 환불"]) { const got = read(`${U}${NEG}2026-12-20,5000,${memo}`); check(() => assert(got.lines[2].startsWith("수입:5000:") && !got.lines[2].endsWith("확인") && !got.warnings[2].length, show([got.lines, got.warnings])), `내용도 수입인 ‘${memo}’ 는 경고 없이 그대로다`); }
  same(`${T}2026-12-20,지출,-8000,점심\n2026-12-20,지출,-9000,저녁\n2026-12-20,수입,5000,커피`, ["지출:8000:점심", "지출:9000:저녁", "수입:5000:커피"], "구분 칸이 수입이라고 적힌 행은 묻지 않는다");
  same(U + "2026-12-20,-8000,점심\n2026-12-20,5000,커피\n2026-12-20,6000,간식", ["수입:8000:점심:확인", "지출:5000:커피", "지출:6000:간식"], "부호 파일이 아니면 예전 그대로다");

  // ═══ 4. ‘원’ 을 떼면 다른 금액이 되는 칸 ══════════════════════════════════════════════════════════
  for (const cell of ["2만3원", "1억2원", "1천2원", "3만5원", "2만 3원", "2만3 원", "-2만3원", "(2만3원)", "2만3원-", "₩2만3원", "2만3KRW", "2만3 won"]) {
    same(`${U}2026-12-20,${cell},적금`, ["✕invalid_amount"], `금액 칸 ‘${cell}’`);
    same(`2026-12-20,적금,${cell}`, ["✕invalid_amount"], `머리글 없는 표의 ‘${cell}’`);
  }
  same("날짜: 2026-12-20 | 내용: 적금 | 금액: 2만3원", ["✕invalid_amount"], "키 값 줄의 ‘2만3원’");
  same("2026-12-20,적금,2만3원,4500", ["✕ambiguous_amount"], "머리글 없는 표에서 읽을 수 있는 금액이 함께 있으면 후보가 여럿이다");
  for (const [cell, amount] of [["1만2천원", 12000], ["2만3천원", 23000], ["2만3천5백원", 23500], ["2만 3천 원", 23000], ["2만35원", 20035], ["3백원", 300], ["2백3원", 203], ["3백만원", 3000000], ["만원", 10000], ["오천원", 5000], ["이만원", 20000], ["1.5만원", 15000], ["0.1만원", 1000], ["2만원", 20000], ["1억원", 100000000], ["2만3", 23000], ["₩2만3", 23000], ["1천2", 1200], ["만", 10000], ["12000원", 12000], ["₩4500", 4500]]) {
    same(`${U}2026-12-20,${cell},적금`, [`지출:${amount}:적금`], `금액 칸 ‘${cell}’ 은 예전 그대로다`);
    same(`2026-12-20,적금,${cell}`, [`지출:${amount}:적금`], `머리글 없는 표의 ‘${cell}’ 은 예전 그대로다`);
  }
  // 이어 쓴 두 금액이 든 칸도 읽지 못한 칸이다 — 자연어 해석이 뒤쪽 3,000원만 읽어 저장하지 않는다.
  for (const cell of ["2천만3천원", "2천만3천", "1억5천만3천원", "-2천만3천원"]) {
    same(`2026-12-20,적금,${cell}`, ["✕invalid_amount"], `머리글 없는 표의 ‘${cell}’`);
    same(`${U}2026-12-20,${cell},적금`, ["✕invalid_amount"], `금액 칸 ‘${cell}’`);
  }
  // 머리글 없는 표의 마지막 칸에 금액이 둘이면 뒤 금액만 쓰지 않는다(Codex 재검토). 한 금액을 띄어 쓴 칸과 글이 섞인 칸은 예전 그대로다.
  for (const cell of ["2천만원 3천원", "2천만원3천원", "5000원 3000원", "1억원 5천만원"]) same(`2026-12-20,적금,${cell}`, ["✕invalid_amount"], `머리글 없는 표의 ‘${cell}’`);
  same("2026-12-20,적금,1억 5천만원\n2026-12-20,커피 4500원", ["지출:150000000:적금", "지출:4500:,커피"], "한 금액을 띄어 쓴 칸·글이 섞인 칸");
  same("2026-12-20,공사 2천만3천원 계약,50000", ["지출:50000:공사 2천만3천원 계약"], "다른 글이 섞인 칸은 금액 칸으로 보지 않는다(예전 그대로)");
  // 연도를 지정한 가져오기도 잘린 날짜를 읽지 않는다.
  const year = { importYear: 2025, dateBasisMode: "selected" };
  same("12월 2.5,커피,4500원\n12월 25 만원,학원비,\n12월 2.5만원 장보기", ["✕invalid_date", "✕invalid_date", "✕invalid_date"], "지정 연도: 끝까지 읽지 못한 날짜", year);
  { const got = same("12월 25,커피,4500원\n12/25 커피 4500원\n12월 25일 커피 4500원\n2월 29일,커피,4500원", ["지출:4500:커피", "지출:4500:커피", "지출:4500:커피", "지출:4500:커피"], "지정 연도: 끝까지 읽은 날짜는 예전 그대로다", { importYear: 2024, dateBasisMode: "selected" });
    check(() => assert(show(got.out.rows.map((row) => row.transaction_date)) === show(["2024-12-25", "2024-12-25", "2024-12-25", "2024-02-29"]), show(got.out.rows.map((row) => row.transaction_date))), "지정 연도: 그 해의 날짜다(2월 29일도)"); }
  same("2월 29일,커피,4500원", ["✕invalid_date"], "지정 연도에 없는 2월 29일은 오늘로 채우지 않는다", year);
  // 어느 꼴로 적어도 같다(Codex 재검토) — 연도를 지정하지 않은 표도 없는 날을 오늘로 채우지 않는다.
  for (const day of ["2/29", "２／２９", "2-29", "2.29", "4/31"]) same(`${day},커피,4500원`, ["✕invalid_date"], `지정 연도에 없는 날 ‘${day}’`, year);
  same(`${H}2/29,학원비,5000`, ["✕invalid_date"], "머리글 있는 표도 같다", year);
  for (const day of ["2/29", "4/31"]) same(`${day},커피,4500원`, ["✕invalid_date"], `올해에 없는 날 ‘${day}’`);
  { const got = same("2/29,커피,4500원\n2월 29일,학원비,5000원", ["지출:4500:커피", "지출:5000:학원비"], "지정 연도에 있는 2월 29일", { importYear: 2024, dateBasisMode: "selected" });
    check(() => assert(got.out.rows.every((row) => row.transaction_date === "2024-02-29"), show(got.out.rows.map((row) => row.transaction_date))), "지정 연도의 2월 29일로 저장한다"); }
  same(`${H}2월 29 만원,학원비,5000`, ["✕invalid_date"], "뒤에 돈 단위가 온 숫자는 날이 아니다", { importYear: 2024, dateBasisMode: "selected" });
  same("2026-12-20 적금 2만3원", ["지출:20003:적금"], "한 줄 글은 카카오·웹과 같은 읽기 그대로다(20,003원)");

  // ═══ 5. 무작위 표: 부호 규칙이 본 행 = 저장 후보, 저장 후보의 금액은 그 행 금액 칸의 값 ════════════════════════
  let seed = 20261222; const rand = (n) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }, pick = (list) => list[rand(list.length)];
  const VALUES = { "-4500": 4500, "-12000": 12000, "5000": 5000, "3000000": 3000000, "₩4500": 4500, "1만2천원": 12000, "2만3": 23000, "(4500)": 4500, "만원": 10000, "2만3원": 0, "1억2원": 0, "": 0, "-": 0, "$100": 0, "글자": 0, "3000000000": 0 };
  // 저장 후보인가를 만든 표의 값만으로 센다(부호 규칙이 스스로 센 수를 조건으로 쓰지 않는다): 날짜가 있고, 금액 칸의 금액이 있다.
  const DATED = new Set(["2026-12-20", "12/18"]), savable = (row) => DATED.has(row[0]) && VALUES[row[2]] > 0, minus = (row) => /^[-(]/.test(row[2]);
  let uneven = [], wrong = [], signed = 0, looked = 0;
  for (let n = 0; n < 1500; n += 1) {
    const cells = Array.from({ length: 2 + rand(4) }, () => [pick(["2026-12-20", "2026-12-20", "2026-12-20", "12/18", "", "미정", "2026-02-30"]), pick(["", "", "지출", "수입", "이체"]), pick(Object.keys(VALUES)), pick(["커피", "버스 1001", "월급", "홍길동", "커피 4500원", "환불 수수료", "쿠팡 환불"])]);
    const text = T + cells.map((row) => row.join(",")).join("\n"), { out, mode, seen } = read(text);
    if (mode === "signed") signed += 1;
    const kept = cells.filter(savable), negative = kept.filter(minus).length;
    if (kept.length !== out.rows.length) uneven.push(`저장 후보 ${out.rows.length} ≠ ${kept.length}\n${text}`);
    // 음수로 보이는 행(빠지는 행까지)이 둘 이상인 표만 저장 후보를 가려 센다. 그 밖의 표는 부호 파일이 될 수 없다.
    if (cells.filter((row) => minus(row) && VALUES[row[2]] > 0).length >= 2) { looked += 1; if (show(seen) !== show([kept.length, negative])) uneven.push(`${show(seen)} ≠ ${show([kept.length, negative])}\n${text}`); }
    else if (mode === "signed") uneven.push(`음수 행이 둘이 안 되는데 부호 파일\n${text}`);
    for (const entry of out.accepted) if (VALUES[cells[entry.row_number - 2][2]] !== entry.row.amount) wrong.push(`${text} ${entry.row_number}행 ${entry.row.amount}`);
  }
  check(() => assert(!uneven.length && looked > 60 && signed > 25, show([uneven.slice(0, 2), looked, signed])), "부호 규칙이 센 행 수·음수 행 수가 만든 표에서 따로 센 저장 후보와 같다");
  check(() => assert(!wrong.length, show(wrong.slice(0, 3))), "저장 후보의 금액은 그 행의 금액 칸 값뿐이다");

  // ═══ 6. 웹 미리보기·관리자 가져오기 ════════════════════════════════════════════════════════════════
  await fixture(async (fx) => {
    const BIN = "11111111-1111-4111-8111-111111111111"; // 가져오기 저장은 uuid 지출자만 받는다
    for (const [name, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) fx.db[name] = JSON.parse(JSON.stringify(rows).replaceAll("user-bin", BIN));
    const cookie = await fx.cookieFor(BIN); fx.db.__import_rpc_available = true;
    const csv = `${U}${NEG}2026-12-20,5000,커피\n2026-12-20,50000,홍길동\n2026-12-20,,버스 1001\n2026-12-20,2만3원,적금`;
    const preview = await post(fx, "/my/import", { household_id: "house-home", month: "2026-12", csv_text: csv, skip_duplicates: "1" }, { cookie });
    const box = (row) => (preview.text.match(new RegExp(`<input class="importPick"[^>]*value="${row}"[^>]*>`)) || [""])[0];
    check(() => assert(preview.status === 200 && [2, 3, 5].every((row) => /\schecked/.test(box(row))) && box(4) && !/\schecked/.test(box(4)) && !box(6) && !box(7), show([2, 3, 4, 5, 6, 7].map(box))), "미리보기: 어긋난 행(커피)만 처음에 체크되지 않고, 빈 금액·‘2만3원’ 행은 고를 수 없다");
    check(() => assert(preview.text.includes("금액을 찾지 못함") && preview.text.includes("금액 형식을 해석하지 못함") && preview.text.includes(ASK) && preview.text.includes('id="selectedImportIncome">50,000원') && preview.text.includes('id="selectedImportExpense">17,000원'), "없음"), "미리보기: 빠진 까닭·경고와 처음 고른 합계");
    const token = preview.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "", before = fx.db.transactions.length;
    const body = new URLSearchParams({ import_action: "commit", import_token: token }); for (const row of [2, 3, 5]) body.append("selected_rows", String(row));
    const commit = await post(fx, "/my/import", body, { cookie }), saved = fx.db.transactions.slice(before).map((row) => `${row.type}|${row.amount}|${row.memo}`).sort();
    check(() => assert(commit.status === 200 && show(saved) === show(["expense|8000|점심", "expense|9000|저녁", "income|50000|홍길동"].sort()), show([commit.status, saved])), "처음 고른 그대로 저장하면 어긋난 행은 저장되지 않는다");
    // 관리자 가져오기는 확인 없이 바로 저장하는 길이라 어긋난 행을 저장하지 않고 까닭과 함께 돌려준다.
    Object.assign(fx.env, { ADMIN_SESSION_SECRET: "qa-admin-session-secret", ADMIN_PASSWORD: "qa-admin-pass" });
    const login = await post(fx, "/login", { password: "qa-admin-pass", return_to: "/?legacy=1" }, { cookie: "" }), admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
    const send = async (text) => { const count = fx.db.transactions.length, response = await app.fetch(new Request(`${BASE}/admin/import/json`, { method: "POST", headers: { cookie: admin, "content-type": "application/json", accept: "application/json", origin: BASE, "sec-fetch-site": "same-origin" }, body: JSON.stringify({ household_id: "house-home", user_id: BIN, raw_text: text }) }), fx.env, ctx);
      return { status: response.status, body: await response.json(), added: fx.db.transactions.slice(count).map((row) => `${row.type}|${row.amount}`) }; };
    const mixed = await send(csv.replaceAll("2026-12-20", "2026-12-19"));
    check(() => assert(mixed.status === 200 && show(mixed.added) === show(["expense|8000", "expense|9000", "income|50000"]) && mixed.body.held === 1 && mixed.body.held_rows[0].row_number === 4 && mixed.body.held_rows[0].reason_code === "type_ask", show([mixed.status, mixed.added, mixed.body])), "관리자 가져오기: 어긋난 행만 보류하고 나머지는 저장한다");
    const blank = await send(`${H}2026-12-18,버스 1001,`);
    check(() => assert(blank.status === 400 && !blank.added.length, show([blank.status, blank.added])), "관리자 가져오기: 금액 칸이 빈 행뿐이면 저장하지 않는다");
  });
});

finish();
