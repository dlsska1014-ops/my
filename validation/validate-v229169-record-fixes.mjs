// V22.9.169 기록 결함 넷 — 12-13 Codex 분석 셋(UI·UX 연구·가상 사용자 1,000명·정밀 검토 40건)에서 운영 코드로 다시 확인한 것 가운데 사용자가 고른 넷의 검사.
//
// ── 무엇을 보나 ──
//  I-1 백업 가져오기 중복(정밀 검토 R03 — 같은 거래를 다시 가져와 결제수단·원문만 다른 사본이 남음, 운영 기록에서도 같은 꼴을 확인함).
//      · 날짜·구분·금액·내용이 같고 결제수단이나 분류만 다른 기록이 있는 행은 안내를 붙이고 처음에 고르지 않는다(고르면 저장). 예전에는 원문이 같거나
//        분류·내용·결제수단이 모두 같을 때만 중복으로 봐 그대로 체크된 채 저장됐다.
//      · 한 기록은 한 행에만 알리고(파일에 같은 행 둘·가계부에 하나면 하나만), 같은 기록이 있는 행이 먼저 그 기록을 차지한다(행 순서와 상관없음).
//      · 지출자를 적은 행은 그 사람의 기록만 본다. 내용이 빈 행·중복 건너뛰기를 끈 가져오기는 보지 않는다.
//      · 지출자를 아는 앱 백업 행도 기록ID 로 맞춘다 — 백업한 뒤 고친 기록(내용·분류·결제수단)도 같은 기록이라 빼고, 내용까지 같으면 예전처럼 따로 안내하지 않는다.
//        이미 다른 행이 차지한 기록은 다시 쓰지 않아 파일의 건수가 그대로 남는다. 저장 단계도 같은 규칙이다.
//  W-1 휴대폰 홈 ‘입력 바로 기록’ 바로가기(UI·UX 연구): 쓸 수 있는 세션은 빠른 입력을 여는 표시(data-ab-quick-open)를 단다 — 899px 이하에서 #add 칸이 시트 안에
//      숨어 눌러도 아무 일이 없었다. 쓸 수 없는 세션은 예전처럼 #add 칸으로 간다.
//  R-1 정기 항목 지출자 맞추기(정밀 검토 R01): 있는 항목을 고칠 때도 만들 때와 같은 이번 달 확인을 고친 뒤의 값으로 한다 — 저장 안내대로 지출자를 다른 참여자의
//      같은 기록과 같게 고치면 이번 달을 반영된 것으로 둔다. 예전에는 새 항목에만 이번 달 확인을 해 다음 자동 반영이 같은 달을 한 번 더 넣었다(65만 → 130만).
//      안내 글은 그 길 하나만 권한다.
//  K-1 카톡 수정 금액(정밀 검토 C02): 금액을 묻는 예문이 칸 이름을 붙인 꼴(‘금액 13000’)이다. 금액 단계 창이 끝난 바로 뒤(30분 안) 같은 사람이 보낸 맨 금액은
//      새 지출로 저장하지 않고 끝났다고 알린다(같은 말을 한 번 더 보내면 저장). 다른 사람·다른 단계·창이 없을 때의 맨 금액은 예전처럼 기록한다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229169-record-fixes.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import app, { runRecurringAutoApply } from "../src/index.js";
import { BASE, ctx, fixture, intercept, page, post, putSetting, withClock } from "./lib-audit-v22934.mjs";
import { recurringRuleRevV229159 } from "../src/modules/domain/budgets.js";
import { formatMessageText } from "../src/modules/kakao/reply-texts.js";

let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 500)}`); }
}
function resetIsolateState() {
  for (const name of Object.keys(globalThis)) if (name.startsWith("__AB_") && name !== "__AB_QA_FIXED_NOW_MS") globalThis[name]?.clear?.();
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}

// ── I-1 백업 가져오기 ─────────────────────────────────────────────────────
const U = { bin: "00169000-0000-4000-8000-0000000000b1", wifi: "00169000-0000-4000-8000-0000000000b2" };
function useUuids(fx) {
  const map = new Map([["user-bin", U.bin], ["user-wifi", U.wifi]]);
  const swap = (value) => map.get(String(value)) || value;
  for (const user of fx.db.users) user.id = swap(user.id);
  for (const row of fx.db.household_members) row.user_id = swap(row.user_id);
  for (const row of fx.db.transactions) row.user_id = swap(row.user_id);
  putSetting(fx, "member_aliases:house-home", JSON.stringify({ [U.bin]: "Bin", [U.wifi]: "WIFI♥" }));
}
const rec169 = (id, userId, extra = {}) => ({ id, household_id: "house-home", user_id: userId, transaction_date: "2026-07-12", type: "expense", amount: 12340, category: "식비", memo: "점심169", payment_method: "국민카드", source: "my_import", raw_text: "2026-07-12,지출,12340,식비,점심169,국민카드", created_at: "2026-07-12T03:00:00.000Z", ...extra });
const MAPPED_HEADER = "날짜,구분,금액,분류,내용,결제수단";
const SPENDER_HEADER = "날짜,구분,금액,분류,내용,결제수단,지출자";
const BACKUP_HEADER = "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID";
const NEAR_NOTE = (what, label) => `날짜·구분·금액·내용이 같고 ${what}만 다른 기록(${label})이 이미 있어 중복일 수 있습니다. 같은 거래를 다시 가져온 것이면 선택하지 말고, 다른 거래일 때만 선택해 저장하세요.`;
const SAME_ID_NOTE = "이 가계부에 같은 기록ID의 기록(날짜·구분·금액이 같음)이 남아 있어 다시 저장하지 않았습니다. 백업한 뒤 그 기록의 내용·분류·결제수단·지출자를 고쳤어도 같은 기록으로 봅니다. 의도한 중복이면 중복 건너뛰기를 끄고 다시 가져오세요.";

async function exportCsv(fx, cookie, hid = "house-home", month = "2026-07") {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const response = await app.fetch(new Request(`${BASE}/my/backup.csv?household_id=${hid}&month=${month}`, { headers: { cookie } }), fx.env, ctx);
  return { status: response.status, text: (await response.text()).replace(/^﻿/, "") };
}
async function importPreview(fx, cookie, csvText, { hid = "house-home", month = "2026-07", skip = true } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const res = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month, csv_text: csvText, ...(skip ? { skip_duplicates: "1" } : {}) }, { cookie });
  const token = res.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : {};
  const ready = payload.ready || [];
  const picks = [...res.text.matchAll(/<input class="importPick" type="checkbox" name="selected_rows" value="(\d+)"[^>]*>/g)];
  const checked = picks.filter((match) => / checked/.test(match[0])).map((match) => Number(match[1]));
  return { status: res.status, text: res.text, token, ready, checked, reasonCounts: payload.reason_counts || {}, outcomes: payload.outcomes || [] };
}
async function importCommit(fx, cookie, preview, rows, { hid = "house-home", month = "2026-07" } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const values = new URLSearchParams({ import_action: "commit", import_token: preview.token, household_id: hid, month });
  for (const n of rows) values.append("selected_rows", String(n));
  return post(fx, "/my/import", values, { cookie });
}
const stored = (fx, amount, memo = "") => fx.db.transactions.filter((row) => row.household_id === "house-home" && Number(row.amount) === amount && (!memo || row.memo === memo));
const lineOf = (csv, id) => csv.split(/\r?\n/).find((line) => line.endsWith(`,${id}`)) || "";
async function importScene(task) {
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    const cookie = await fx.cookieFor(U.bin);
    await task(fx, cookie);
  });
}

await section("I-1 결제수단만 다른 같은 거래를 다시 가져오기(운영 11-30 꼴)", async () => {
  await importScene(async (fx, cookie) => {
    // 처음 가져오기: 결제수단 칸을 이은 열 연결. 다시 가져오기: 결제수단 칸이 빈 같은 거래.
    const first = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,국민카드`);
    eq(first.checked.length, 1, "I-1 처음 가져오기는 그대로 체크");
    await importCommit(fx, cookie, first, first.checked);
    eq(stored(fx, 12340).length, 1, "I-1 처음 가져오기 저장 1건");
    const again = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,`);
    const entry = again.ready.find((item) => item?.row?.memo === "점심169");
    ok(entry && !again.reasonCounts.duplicate && again.checked.length === 0 && entry.needs_confirmation === true, `I-1 결제수단만 다른 같은 거래: 빼지 않고 처음에 고르지 않음 (ready ${again.ready.length} · 체크 ${again.checked.length} · ${JSON.stringify(again.reasonCounts)})`);
    ok((entry?.warnings || []).includes(NEAR_NOTE("결제수단", "가져오는 분의 기록")), `I-1 안내 글: 무엇이 다른지와 그 기록의 지출자 (${JSON.stringify(entry?.warnings || [])})`);
    ok(again.text.includes('class="importReviewRow"') && again.text.includes("결제수단만 다른 기록(가져오는 분의 기록)이 이미 있어 중복일 수 있습니다"), "I-1 미리보기 표: 확인 필요 줄과 안내가 보인다");
    // 기본 선택(체크된 행만) 그대로 보내면 저장하지 않는다. 그 행을 골라 보내면 저장한다(다른 거래였을 때).
    await importCommit(fx, cookie, again, again.checked);
    eq(stored(fx, 12340).length, 1, "I-1 기본 선택으로 보내면 다시 저장하지 않음");
    const picked = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,`);
    await importCommit(fx, cookie, picked, [picked.ready[0]?.row_number || 2]);
    eq(stored(fx, 12340).length, 2, "I-1 고른 행은 저장(사용자가 다른 거래로 고름)");
  });
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000a1", U.bin));
    const category = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,외식,점심169,국민카드`);
    ok((category.ready[0]?.warnings || []).includes(NEAR_NOTE("분류", "가져오는 분의 기록")) && category.checked.length === 0, `I-1 분류만 다름도 같은 안내 (${JSON.stringify(category.ready[0]?.warnings || [])})`);
    const both = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,외식,점심169,현금`);
    ok((both.ready[0]?.warnings || []).includes(NEAR_NOTE("결제수단·분류", "가져오는 분의 기록")), `I-1 둘 다 다르면 둘을 적는다 (${JSON.stringify(both.ready[0]?.warnings || [])})`);
    const exact = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,국민카드`);
    ok(exact.ready.length === 0 && exact.reasonCounts.duplicate === 1, `I-1 모두 같은 행은 예전처럼 중복으로 뺀다 (ready ${exact.ready.length} · ${JSON.stringify(exact.reasonCounts)})`);
    const memo = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169 곱빼기,현금`);
    ok(memo.checked.length === 1 && !(memo.ready[0]?.warnings || []).some((text) => text.includes("만 다른 기록")), "I-1 내용이 다르면 안내 없이 체크");
    const amount = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12345,식비,점심169,현금`);
    ok(amount.checked.length === 1 && !(amount.ready[0]?.warnings || []).some((text) => text.includes("만 다른 기록")), "I-1 금액이 다르면 안내 없이 체크");
    const off = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,현금`, { skip: false });
    ok(off.checked.length === 1 && !(off.ready[0]?.warnings || []).some((text) => text.includes("만 다른 기록")), "I-1 중복 건너뛰기를 끄면 보지 않는다");
  });
  await importScene(async (fx, cookie) => {
    // 내용이 빈 행은 보지 않는다(같은 날 같은 금액의 이름 없는 기록은 흔하다).
    fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000a2", U.bin, { memo: "", raw_text: "12340" }));
    const blank = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,,현금`);
    ok(!blank.ready.some((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록"))), `I-1 내용이 빈 행은 안내하지 않는다 (${JSON.stringify(blank.ready.map((item) => item.warnings))})`);
  });
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000a3", U.bin));
    // 지출자를 적은 행은 그 사람의 기록만 본다(consume 과 같은 규칙).
    const other = await importPreview(fx, cookie, `${SPENDER_HEADER}\n2026-07-12,지출,12340,식비,점심169,현금,WIFI♥`);
    ok(other.ready.length === 1 && other.checked.length === 1 && !(other.ready[0]?.warnings || []).some((text) => text.includes("만 다른 기록")), `I-1 다른 사람으로 적힌 행은 안내하지 않는다 (${JSON.stringify(other.ready.map((item) => item.warnings))})`);
    const self = await importPreview(fx, cookie, `${SPENDER_HEADER}\n2026-07-12,지출,12340,식비,점심169,현금,Bin`);
    ok((self.ready[0]?.warnings || []).includes(NEAR_NOTE("결제수단", "가져오는 분의 기록")) && self.checked.length === 0, `I-1 같은 사람으로 적힌 행은 안내 (${JSON.stringify(self.ready.map((item) => item.warnings))})`);
    // 지출자를 적지 않은 행은 누구의 기록이든 본다 — 그 기록의 지출자를 안내에 적는다.
    fx.db.transactions.find((row) => row.id === "00169000-0000-4000-8000-0000000000a3").user_id = U.wifi;
    const named = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,현금`);
    ok((named.ready[0]?.warnings || []).includes(NEAR_NOTE("결제수단", "‘WIFI♥’ 님의 기록")), `I-1 다른 사람의 기록이면 그 이름을 적는다 (${JSON.stringify(named.ready.map((item) => item.warnings))})`);
  });
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000a4", U.bin));
    // 한 기록은 한 행에만 알린다 — 파일에 같은 행 둘·가계부에 하나.
    const twice = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,점심169,현금\n2026-07-12,지출,12340,식비,점심169,현금`);
    const flagged = twice.ready.filter((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록")));
    ok(twice.ready.length === 2 && flagged.length === 1 && twice.checked.length === 1, `I-1 같은 행 둘·기록 하나: 하나만 알리고 하나는 체크 (ready ${twice.ready.length} · 알림 ${flagged.length} · 체크 ${twice.checked.length})`);
    // 같은 기록이 있는 행이 행 순서와 상관없이 먼저 그 기록을 차지한다 — 결제수단이 다른 행이 앞에 있어도 그 행은 새 거래다.
    for (const [label, lines] of [["다른 행이 앞", ["점심169,현금", "점심169,국민카드"]], ["같은 행이 앞", ["점심169,국민카드", "점심169,현금"]]]) {
      const mixed = await importPreview(fx, cookie, `${MAPPED_HEADER}\n${lines.map((tail) => `2026-07-12,지출,12340,식비,${tail}`).join("\n")}`);
      const mixedFlagged = mixed.ready.filter((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록")));
      ok(mixed.reasonCounts.duplicate === 1 && mixed.ready.length === 1 && mixedFlagged.length === 0 && mixed.checked.length === 1, `I-1 ${label}: 같은 행은 중복, 다른 행은 안내 없이 체크 (ready ${mixed.ready.length} · 알림 ${mixedFlagged.length} · ${JSON.stringify(mixed.reasonCounts)})`);
    }
  });
});

await section("I-1 지출자를 아는 앱 백업 행의 기록ID", async () => {
  const B1 = "00169000-0000-4000-8000-0000000000c1", B2 = "00169000-0000-4000-8000-0000000000c2", B3 = "00169000-0000-4000-8000-0000000000c3";
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169(B1, U.bin, { memo: "저녁169", amount: 23450, payment_method: "현금", raw_text: "저녁169 23450", source: "kakao" }));
    fx.db.transactions.push(rec169(B2, U.bin, { memo: "간식169", amount: 3450, payment_method: "현금", raw_text: "간식169 3450", source: "kakao" }));
    fx.db.transactions.push(rec169(B3, U.bin, { memo: "커피169", amount: 4560, payment_method: "현금", raw_text: "커피169 4560", source: "kakao" }));
    const csv = (await exportCsv(fx, cookie)).text;
    const lines = [B1, B2, B3].map((id) => lineOf(csv, id));
    ok(lines.every((line) => line && line.split(",")[6] === "Bin"), `I-1 백업 줄 셋(지출자 Bin·기록ID) (${lines.join(" | ")})`);
    // 백업한 뒤 B1 의 결제수단·B2 의 내용을 고쳤다. B3 은 그대로다.
    fx.db.transactions.find((row) => row.id === B1).payment_method = "국민카드";
    fx.db.transactions.find((row) => row.id === B2).memo = "간식169 고침";
    const preview = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${lines.join("\n")}`);
    const byRaw = (memo) => preview.outcomes.find((item) => item.reason_code === "duplicate" && String(item.raw || "").includes(memo));
    ok(preview.ready.length === 0 && preview.reasonCounts.duplicate === 3, `I-1 같은 가계부로 다시 가져온 백업: 고친 기록까지 셋 다 중복 (ready ${preview.ready.length} · ${JSON.stringify(preview.reasonCounts)})`);
    eq(byRaw("저녁169")?.suggestion, SAME_ID_NOTE, "I-1 결제수단을 고친 기록: 같은 기록ID 안내");
    eq(byRaw("간식169")?.suggestion, SAME_ID_NOTE, "I-1 내용을 고친 기록: 같은 기록ID 안내");
    eq(byRaw("커피169")?.suggestion, "중복 건너뛰기가 켜져 있어 저장하지 않았습니다. 의도한 중복이면 옵션을 끄고 다시 가져오세요.", "I-1 그대로인 기록은 예전 중복 안내 그대로(기록ID 안내로 바꾸지 않는다)");
    await importCommit(fx, cookie, preview, [2, 3, 4]);
    ok(stored(fx, 23450).length === 1 && stored(fx, 3450).length === 1 && stored(fx, 4560).length === 1, "I-1 골라 보내도 한 건씩");
    // 구분이 다르면(같은 번호여도) 같은 기록이 아니다.
    const income = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${lines[2].replace(",지출,", ",수입,")}`);
    ok(income.ready.length === 1 && !income.reasonCounts.duplicate, `I-1 같은 기록ID·다른 구분은 빼지 않는다 (ready ${income.ready.length} · ${JSON.stringify(income.reasonCounts)})`);
  });
  // 같은 거래 둘(L1·L2) 가운데 L2 를 지운 뒤 백업을 다시 가져오면 L2 몫 하나만 남는다 — 행 순서와 상관없이.
  for (const order of ["L1 먼저", "L2 먼저"]) {
    await importScene(async (fx, cookie) => {
      const L1 = "00169000-0000-4000-8000-0000000000d1", L2 = "00169000-0000-4000-8000-0000000000d2";
      fx.db.transactions.push(rec169(L1, U.bin, { memo: "라면169", amount: 5670, payment_method: "현금", raw_text: "라면169 5670", source: "kakao" }));
      fx.db.transactions.push(rec169(L2, U.bin, { memo: "라면169", amount: 5670, payment_method: "현금", raw_text: "라면169 5670", source: "kakao", created_at: "2026-07-12T04:00:00.000Z" }));
      const csv = (await exportCsv(fx, cookie)).text;
      const lines = order === "L1 먼저" ? [lineOf(csv, L1), lineOf(csv, L2)] : [lineOf(csv, L2), lineOf(csv, L1)];
      fx.db.transactions = fx.db.transactions.filter((row) => row.id !== L2);
      const preview = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${lines.join("\n")}`);
      ok(preview.reasonCounts.duplicate === 1 && preview.ready.length === 1 && preview.checked.length === 1, `I-1 ${order}: 하나는 중복, 하나는 체크 (ready ${preview.ready.length} · 체크 ${preview.checked.length} · ${JSON.stringify(preview.reasonCounts)})`);
      await importCommit(fx, cookie, preview, preview.checked);
      eq(stored(fx, 5670).length, 2, `I-1 ${order}: 다시 두 건`);
    });
  }
  // 미리보기 때는 원본이 없어 체크된 행이었다가 저장 전에 고친 값으로 되살아나면, 저장 단계도 같은 기록이라 저장하지 않는다.
  await importScene(async (fx, cookie) => {
    const C1 = "00169000-0000-4000-8000-0000000000e1";
    fx.db.transactions.push(rec169(C1, U.bin, { memo: "택시169", amount: 7890, payment_method: "현금", raw_text: "택시169 7890", source: "kakao" }));
    const csv = (await exportCsv(fx, cookie)).text;
    const line = lineOf(csv, C1);
    const original = fx.db.transactions.find((row) => row.id === C1);
    fx.db.transactions = fx.db.transactions.filter((row) => row.id !== C1);
    const preview = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${line}`);
    const entry = preview.ready[0];
    ok(entry && entry.backup_record_id === C1 && preview.checked.length === 1, `I-1 저장 단계: 원본이 없을 때는 체크된 행(기록ID 를 지님) (${entry ? entry.backup_record_id : "행 없음"})`);
    fx.db.transactions.push({ ...original, payment_method: "국민카드" });
    const done = await importCommit(fx, cookie, preview, preview.checked);
    ok(stored(fx, 7890).length === 1 && stored(fx, 7890)[0].id === C1, `I-1 저장 단계: 고쳐서 되살아난 같은 기록이면 저장하지 않는다 (${stored(fx, 7890).map((row) => row.id).join(" · ")})`);
    ok(done.text.includes("같은 기록ID의 기록") || /duplicate|중복/.test(done.decoded || "") || done.status === 303, `I-1 저장 단계 결과 (${done.status} ${done.decoded || ""})`);
  });
});

// ── W-1 휴대폰 홈 바로가기 ───────────────────────────────────────────────
await section("W-1 휴대폰 홈 ‘입력 바로 기록’", async () => {
  await fixture(async (fx) => {
    resetIsolateState();
    const cookie = await fx.cookieFor("user-bin");
    const home = await page(fx, "/app?household_id=house-home&month=2026-07", { cookie });
    ok(home.status === 200 && home.html.includes('<a href="#add" data-ab-quick-open><b>입력</b><span>바로 기록</span></a>'), `W-1 쓸 수 있는 세션: 바로가기가 빠른 입력을 여는 표시를 단다 (${home.status})`);
    ok(home.html.includes('class="abEntryBar" data-ab-quick-open href="#add"'), "W-1 같은 화면의 입력 바와 같은 표시");
    ok(!home.html.includes('<a href="#add"><b>입력</b>'), "W-1 표시 없는 옛 바로가기가 남지 않는다");
    const member = fx.db.household_members.find((row) => row.household_id === "house-home" && row.user_id === "user-bin");
    member.role = "viewer";
    resetIsolateState();
    const viewer = await page(fx, "/app?household_id=house-home&month=2026-07", { cookie });
    ok(viewer.status === 200 && viewer.html.includes('<a href="#add"><b>입력</b><span>바로 기록</span></a>') && !viewer.html.includes("data-ab-quick-open><b>입력</b>"), `W-1 쓸 수 없는 세션: 예전처럼 #add 칸으로 (${viewer.status})`);
    ok(!viewer.html.includes('class="abEntryBar"'), "W-1 쓸 수 없는 세션에는 입력 바도 없다(그 칸의 ‘기록할 수 없어요’ 를 본다)");
  });
});

// ── R-1 정기 항목 지출자 맞추기 ─────────────────────────────────────────
const RECURRING_NOTE = formatMessageText("recurring_saved_other_recorded");
await section("R-1 안내 글", async () => {
  ok(String(RECURRING_NOTE).endsWith("같은 지출이면 이 항목의 지출자를 그 기록과 같게 고쳐 주세요."), `R-1 안내는 항목의 지출자를 고치는 길 하나 (${RECURRING_NOTE})`);
  ok(!String(RECURRING_NOTE).includes("그 기록이나"), "R-1 기록 쪽을 고치라는 말이 없다");
});
const H = "house-home", TODAY = "2026-12-12", MONTH = "2026-12";
const A = "user-bin", B = "user-wifi";
const total = (fx, month = MONTH) => fx.db.transactions.filter((row) => row.household_id === H && String(row.transaction_date).startsWith(month)).reduce((sum, row) => sum + Number(row.amount), 0);
const rule = (fx) => fx.db.accountbook_recurring[0];
async function recurringScene({ manualUser = B, manualAmount = 650000 } = {}, task) {
  await fixture(async (fx) => withClock(TODAY, async () => {
    resetIsolateState();
    const stop = intercept(({ url }) => { if (url.hostname !== "mock.supabase.co") throw new Error(`바깥 요청 ${url.hostname}`); });
    try {
      fx.db.transactions.length = 0;
      fx.db.accountbook_recurring.length = 0;
      fx.db.transactions.push({ id: "manual169", household_id: H, user_id: manualUser, type: "expense", category: "주거", memo: "월세", raw_text: "월세", amount: manualAmount, source: "kakao_skill", transaction_date: "2026-12-05", created_at: "2026-12-05T02:00:00Z" });
      const form = { household_id: H, month: MONTH, type: "expense", category: "주거", memo: "월세", user_id: A, amount: "650000", day_of_month: "5" };
      const saved = await post(fx, "/admin/recurring/save", form);
      await task(fx, form, saved);
    } finally { stop(); }
  }));
}
const revOf = async (fx) => (await page(fx, `/reserve-plans?month=${MONTH}&household_id=${H}`)).html.match(/name="rev" value="([^"]+)"/)?.[1] || "";
const cron = (fx) => runRecurringAutoApply(fx.env, { month: MONTH, today: TODAY, lock: false });

await section("R-1 /admin/recurring/save 지출자 맞추기", async () => {
  await recurringScene({}, async (fx, form, saved) => {
    ok(saved.decoded.includes("msg=recurring_saved_other_recorded") && !rule(fx).last_applied_month, `R-1 다른 참여자의 같은 기록: 저장 안내·이번 달 반영 전 (${saved.decoded})`);
    const landing = await page(fx, saved.location);
    ok(landing.html.includes("이 항목의 지출자를 그 기록과 같게 고쳐 주세요"), "R-1 정기 화면 알림에 새 안내");
    const rev = await revOf(fx);
    ok(!!rev, "R-1 고치기 칸의 판(rev)");
    const edited = await post(fx, "/admin/recurring/save", { ...form, id: rule(fx).id, rev, user_id: B });
    ok(edited.decoded.includes("msg=recurring_saved"), `R-1 지출자 고치기 저장 (${edited.decoded})`);
    eq(rule(fx).user_id, B, "R-1 지출자가 바뀜");
    eq(rule(fx).last_applied_month, MONTH, "R-1 새 지출자의 같은 기록이 있으니 이번 달은 반영된 것으로");
    await cron(fx); await cron(fx);
    eq(total(fx), 650000, "R-1 자동 반영 두 번 뒤에도 이번 달 65만 원 한 건(예전 130만 원)");
  });
  // 지출자는 그대로 두고 날짜만 고치면 다시 확인해도 이 항목의 지출자 기록이 없어 예전 그대로다(이번 달 자동 반영이 넣는다 — 안내대로 지출자를 고쳐야 한다).
  await recurringScene({}, async (fx, form) => {
    const rev = await revOf(fx);
    await post(fx, "/admin/recurring/save", { ...form, id: rule(fx).id, rev, day_of_month: "6" });
    eq(rule(fx).last_applied_month ?? null, null, "R-1 지출자를 그대로 둔 고치기는 다른 참여자의 같은 기록만 있어 이번 달 반영 전 그대로");
    await cron(fx);
    eq(total(fx), 1300000, "R-1 그때는 예전처럼 이번 달 몫을 넣는다(다른 사람의 같은 기록은 이미 반영이 아니다)");
  });
  // 새 지출자의 같은 기록이 없으면(금액이 다름) 표식을 바꾸지 않는다.
  await recurringScene({ manualAmount: 600000 }, async (fx, form) => {
    const rev = await revOf(fx);
    await post(fx, "/admin/recurring/save", { ...form, id: rule(fx).id, rev, user_id: B });
    eq(rule(fx).last_applied_month ?? null, null, "R-1 새 지출자의 같은 금액 기록이 없으면 이번 달 반영 전 그대로");
    await cron(fx);
    eq(total(fx), 1250000, "R-1 그때는 이번 달 몫을 넣는다");
  });
  // 같은 지출자의 기록이 있는데 금액이 달라 만들 때 반영 전이던 항목을 그 기록과 같은 금액으로 고치면, 고칠 때의 이번 달 확인이 반영된 것으로 둔다(예전에는
  // 자동 반영이 같은 달을 한 번 더 넣어 60만 원 + 60만 원).
  await recurringScene({ manualUser: A, manualAmount: 600000 }, async (fx, form, saved) => {
    ok(!saved.decoded.includes("other_recorded") && !rule(fx).last_applied_month, `R-1 (준비) 금액이 다른 같은 지출자 기록: 안내 없음·이번 달 반영 전 (${saved.decoded})`);
    const rev = await revOf(fx);
    await post(fx, "/admin/recurring/save", { ...form, id: rule(fx).id, rev, amount: "600000" });
    eq(rule(fx).last_applied_month, MONTH, "R-1 금액을 같은 지출자의 기록과 같게 고치면 이번 달은 반영된 것으로");
    await cron(fx); await cron(fx);
    eq(total(fx), 600000, "R-1 자동 반영 두 번 뒤에도 이번 달 60만 원 한 건(예전 120만 원)");
  });
  // 이미 반영된 달(표식이 이번 달이나 그 뒤)은 지출자를 바꿔도 표식을 옮기지 않는다.
  await recurringScene({}, async (fx, form) => {
    await cron(fx);
    eq(rule(fx).last_applied_month, MONTH, "R-1 (준비) 자동 반영이 이번 달을 넣음");
    const before = total(fx);
    rule(fx).last_applied_month = "2027-01";
    const rev = await revOf(fx);
    await post(fx, "/admin/recurring/save", { ...form, id: rule(fx).id, rev, user_id: B });
    eq(rule(fx).last_applied_month, "2027-01", "R-1 앞선 표식은 뒤로 옮기지 않는다");
    await cron(fx);
    eq(total(fx), before, "R-1 기록 수 그대로");
  });
});

await section("R-1 옛 길 /my/recurring/save 지출자 맞추기", async () => {
  await recurringScene({}, async (fx, form) => {
    const sent = { id: rule(fx).id, household_id: H, month: MONTH, memo: "월세", amount: "650000", type: "expense", category: "주거", payment_method: "", day_of_month: "5", user_id: B, rev: recurringRuleRevV229159(rule(fx)) };
    const edited = await post(fx, "/my/recurring/save", sent);
    ok(edited.decoded.includes("msg=recurring_saved"), `R-1 옛 길 지출자 고치기 저장 (${edited.decoded})`);
    eq(rule(fx).last_applied_month, MONTH, "R-1 옛 길도 이번 달은 반영된 것으로");
    await cron(fx);
    eq(total(fx), 650000, "R-1 옛 길도 이번 달 65만 원 한 건");
  });
});

// ── K-1 카톡 수정 금액 ───────────────────────────────────────────────────
const SECRET = "local-audit-fixture";
const hashKey = (s) => createHash("sha256").update(`qa-local:${s}`).digest("hex") + "ab";
async function say(fx, utterance, user, room = "") {
  globalThis.__AB_QA_FIXED_NOW_MS += 120000;
  const ids = new Set(fx.db.transactions.map((row) => row.id));
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const request = new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET }, body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "a", params: {}, detailParams: {}, clientExtra: {} } }) });
  const jobs = [];
  let writes = 0, txWrites = 0;
  const restore = intercept(({ url, method }) => {
    if (url.hostname !== "mock.supabase.co") throw new Error(`바깥 요청 ${url.hostname}`);
    if (url.pathname.startsWith("/rest/v1/") && method !== "GET" && method !== "HEAD") { writes += 1; if (url.pathname.startsWith("/rest/v1/transactions") || url.pathname.includes("/rpc/")) txWrites += 1; }
    return null;
  });
  try {
    const response = await app.fetch(request, fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    const json = await response.json();
    while (jobs.length) await Promise.allSettled(jobs.splice(0));
    const outputs = json?.template?.outputs || [];
    const reply = outputs.map((item) => item.simpleText?.text || item.textCard?.description || item.basicCard?.description || "").join("\n");
    const added = fx.db.transactions.filter((row) => !ids.has(row.id)).map((row) => Number(row.amount));
    return { status: response.status, reply, added, writes, txWrites };
  } finally { restore(); }
}
const T0 = Date.parse("2026-12-12T12:01:00+09:00");
// actions: [누가(0·1), 말, 앞 말 뒤 몇 초]. 시계(Date.now)를 걸음마다 옮긴다.
async function chat(name, actions, { room = true } = {}) {
  const results = [];
  await fixture(async (fx) => {
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    resetIsolateState();
    const roomKey = room ? hashKey(`room169:${name}`) : "";
    const users = [hashKey(`a169:${name}`), hashKey(`b169:${name}`)];
    let time = T0;
    for (const [who, text, seconds = 7] of actions) {
      time += seconds * 1000;
      globalThis.__AB_QA_FIXED_NOW_MS = time - 120000;
      const RealDate = globalThis.Date;
      globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [time])); } static now() { return time; } };
      try { results.push({ text, ...(await say(fx, text, users[who], roomKey)) }); } finally { globalThis.Date = RealDate; }
    }
  });
  delete globalThis.__AB_QA_FIXED_NOW_MS;
  return results;
}
const START = [[0, "점심 24000원"], [1, "커피 6000원"], [0, "수정 01번"], [0, "1"]];
const EXPIRED_HEAD = "⏰ 수정 시간이 지나 01번 수정을 끝냈어요. 보낸 내용은 반영하지 않았어요.";
const AGAIN_LINE = "새 기록이면 같은 말을 한 번 더 보내 주세요.";

await section("K-1 금액 예문", async () => {
  const room = await chat("prompt-room", START);
  ok(room[3].reply.includes("얼마로 바꿀까요? 예: @말해가계부 금액 13000 · @말해가계부 금액 1만3천원"), `K-1 단톡방 금액 예문 = 칸 이름 붙인 꼴 (${room[3].reply})`);
  const dm = await chat("prompt-dm", START, { room: false });
  ok(dm[3].reply.includes("얼마로 바꿀까요? 예: 금액 13000 · 금액 1만3천원"), `K-1 1:1 금액 예문 (${dm[3].reply})`);
  for (const [label, text, seconds] of [["창 안 ‘금액 13000’", "금액 13000", 30], ["창 안 ‘금액 1만3천원’", "금액 1만3천원", 30], ["창 안 맨 금액(예전 답)", "13000", 299]]) {
    const steps = await chat(`in-${label}`, [...START, [0, text, seconds]]);
    const last = steps.at(-1);
    ok(last.reply.includes("01번 금액을 13,000원으로 변경했어요") && last.added.length === 0, `K-1 ${label}: 그 기록의 금액을 바꾼다 (${last.reply.slice(0, 80)})`);
  }
});

await section("K-1 금액 단계 창이 끝난 뒤의 맨 금액", async () => {
  for (const [label, text, example] of [["‘13000’", "13000", "금액 13000"], ["‘1만3천원’", "1만3천원", "금액 1만3천원"], ["‘13000원’", "13000원", "금액 13000원"]]) {
    const steps = await chat(`expired-${text}`, [...START, [0, text, 301]]);
    const last = steps.at(-1);
    ok(last.added.length === 0 && last.reply.includes(EXPIRED_HEAD), `K-1 5분 뒤 같은 사람의 ${label}: 저장하지 않고 끝났다고 알림 (${last.added} · ${last.reply.slice(0, 60)})`);
    ok(last.reply.includes(`👉 @말해가계부 수정 01번 ${example}`) && last.reply.includes(AGAIN_LINE), `K-1 ${label}: 그 금액의 한 줄 명령과 새 기록 안내 (${last.reply})`);
    eq(last.txWrites, 0, `K-1 ${label}: 기록 쓰기 0`);
  }
  const again = await chat("expired-again", [...START, [0, "13000", 301], [0, "13000", 7]]);
  ok(again.at(-2).added.length === 0 && JSON.stringify(again.at(-1).added) === "[13000]", `K-1 같은 말을 한 번 더 보내면 새 기록으로 저장 (${JSON.stringify(again.map((step) => step.added))})`);
  const dm = await chat("expired-dm", [...START, [0, "13000", 301], [0, "13000", 7]], { room: false });
  ok(dm.at(-2).added.length === 0 && dm.at(-2).reply.includes("👉 수정 01번 금액 13000") && JSON.stringify(dm.at(-1).added) === "[13000]", `K-1 1:1 도 같다 (${dm.at(-2).reply.slice(0, 80)})`);
});

await section("K-1 예전 그대로인 맨 금액", async () => {
  const other = await chat("other", [...START, [1, "13000", 301]]);
  ok(JSON.stringify(other.at(-1).added) === "[13000]", `K-1 다른 사람의 맨 금액은 예전처럼 기록 (${other.at(-1).reply.slice(0, 60)})`);
  const otherInside = await chat("other-inside", [...START, [1, "13000", 30]]);
  ok(JSON.stringify(otherInside.at(-1).added) === "[13000]", "K-1 창이 열려 있어도 다른 사람의 맨 금액은 기록(창은 사람마다)");
  const late = await chat("late", [...START, [0, "13000", 2400]]);
  ok(JSON.stringify(late.at(-1).added) === "[13000]", `K-1 창이 끝나고 30분 넘게 지난 맨 금액은 기록 (${late.at(-1).reply.slice(0, 60)})`);
  const category = await chat("category-step", [[0, "점심 24000원"], [1, "커피 6000원"], [0, "수정 01번"], [0, "2"], [0, "13000", 301]]);
  ok(JSON.stringify(category.at(-1).added) === "[13000]", `K-1 금액 단계가 아닌 창(분류) 뒤의 맨 금액은 기록 (${category.at(-1).reply.slice(0, 60)})`);
  const field = await chat("field-expired", [...START, [0, "금액 13000", 301]]);
  ok(field.at(-1).added.length === 0 && field.at(-1).reply.includes(EXPIRED_HEAD) && !field.at(-1).reply.includes(AGAIN_LINE), "K-1 칸 이름 꼴(‘금액 13000’)은 예전 안내 그대로(새 기록 줄 없음)");
});

if (failures.length) {
  console.error(`FAIL: V22.9.169 기록 결함 넷 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.169 기록 결함 넷 — 가져오기 중복(결제수단·분류만 다른 같은 거래·기록ID)·휴대폰 홈 바로가기·정기 항목 지출자 맞추기·카톡 수정 금액 (${checks} checks)`);
