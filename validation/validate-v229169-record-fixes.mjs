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
//  Codex 처음 검토(12-13) 고침:
//   I-1 기록ID 는 모든 행을 먼저 맞추고(같은 번호의 행이 여럿이면 모두 그 기록), 남은 행을 지출자를 적은 행부터 내용·비슷한 기록으로 견준다(행 순서와 상관없음).
//       내용 칸이 빈 행·머리의 ‘@이름’ 이 다른 내용은 비슷한 기록이 아니다. 묶음 한도는 확인이 필요해진 행보다 다른 저장 후보를 먼저 채운다. 저장 단계도 같은 차례다.
//   R-1 저장 뒤에도 꺼진 항목·구분/금액/내용/지출자가 그대로인 고치기는 이번 달 확인을 하지 않고, 지난달 따라잡기가 남았을 수 있으면 표식을 앞당기지 않는다.
//       맞추는 기록은 내용 전체가 같은 기록(다른 정기 항목의 자동 기록은 뺌), 읽기는 같은 금액 한 번이다. 그 기록을 남긴 사람을 지출자로 고를 수 없으면 다른 안내다.
//   K-1 맨 금액은 창 안의 금액 읽기와 같은 꼴(‘1만삼천원’ 등)이고, 명령은 읽은 금액으로 적는다(40자 넘는 글은 옮기지 않음). 창을 못 지우면 새 기록 줄이 없다.
//  Codex 재검토(12-13) 고침:
//   I-1 내용·비슷한 기록은 지출자를 적은 행을 모두 본 뒤 빈칸 행을 본다(가계부 기록 차례와 상관없음). 칸으로 읽은 표에서 내용 값이 없는 행(내용 열이 없는 표 포함)은
//       비슷한 기록이 아니다. 비슷한 기록 찾기는 묶음마다 내용별 색인이다(한 기록은 한 행에만). 저장 단계는 미리보기 뒤 되살아난 기록도 기록ID 로 먼저 맞춘다.
//   R-1 내용 비교는 머리의 ‘@이름’ 을 지우지 않는다. 꺼 둔 항목을 다시 켜는 고치기는 예약 실행이 지난달 지정일을 지났는지 본다. 지출자가 정해진 고치기의 읽기는
//       그 사람의 기록만이다(500건 경계). 지출자를 고치라는 안내는 고를 수 있음을 확인한 때만이고, 말일에 이미 반영됐으면 하나를 지우라는 안내다. ‘같은 거래이면’.
//   K-1 읽은 맨 금액이 칸 번호보다 먼저다(‘4 천원’ = 금액 4000). 한 자리 금액은 ‘원’ 을 붙이고, 40자 넘는 칸 이름 금액 글은 읽은 금액으로 적는다. ‘한 번 더
//       보내면 저장’ 줄은 그 말이 창 없이도 한 건 기록으로 읽힐 때만이다. 안내에 실린 명령을 꺼내 그대로 보내 원래 기록과 다른 기록을 대조한다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229169-record-fixes.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import app, { runRecurringAutoApply } from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, page, post, putSetting, withClock } from "./lib-audit-v22934.mjs";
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
  return { status: response.status, text: (await response.text()).replace(/^\uFEFF/, "") };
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
    // Codex 처음 검토(검사 P2): 응답 꼴만 보지 않고 결과 화면의 셈(저장 0·중복 1)을 본다.
    ok(done.status === 200 && /<span>저장 완료<\/span><b>0<\/b>/.test(done.text) && /<span>중복 제외<\/span><b>1<\/b>/.test(done.text), `I-1 저장 단계 결과: 저장 0·중복 1 (${done.status} ${done.decoded || ""})`);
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
  ok(String(RECURRING_NOTE).endsWith("같은 거래이면 이 항목의 지출자·수입자를 그 기록과 같게 고쳐 주세요."), `R-1 안내는 항목의 지출자를 고치는 길 하나 (${RECURRING_NOTE})`);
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
// 매일 실행과 같은 부름(달을 정하지 않음) — 지난달 따라잡기(checked_date 뒤의 지정일)까지 한다.
const cronDaily = (fx) => runRecurringAutoApply(fx.env, { today: TODAY, lock: false });

await section("R-1 /admin/recurring/save 지출자 맞추기", async () => {
  await recurringScene({}, async (fx, form, saved) => {
    ok(saved.decoded.includes("msg=recurring_saved_other_recorded") && !rule(fx).last_applied_month, `R-1 다른 참여자의 같은 기록: 저장 안내·이번 달 반영 전 (${saved.decoded})`);
    const landing = await page(fx, saved.location);
    ok(landing.html.includes("이 항목의 지출자·수입자를 그 기록과 같게 고쳐 주세요"), "R-1 정기 화면 알림에 새 안내");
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
async function say(fx, utterance, user, room = "", { failSessionClear = false } = {}) {
  globalThis.__AB_QA_FIXED_NOW_MS += 120000;
  const ids = new Set(fx.db.transactions.map((row) => row.id));
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const request = new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET }, body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "a", params: {}, detailParams: {}, clientExtra: {} } }) });
  const jobs = [];
  let writes = 0, txWrites = 0;
  const restore = intercept(({ url, method, init }) => {
    if (url.hostname !== "mock.supabase.co") throw new Error(`바깥 요청 ${url.hostname}`);
    // 수정 창 지우기(빈 값 쓰기)를 실패시킨다 — 창을 지우지 못한 때의 안내를 본다.
    if (failSessionClear && method === "POST" && url.pathname === "/rest/v1/accountbook_settings" && /"key":"kakao_edit_v4:/.test(String(init?.body || "")) && /"value":""/.test(String(init?.body || ""))) return failure(503, "session clear failed");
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
    const addedIds = fx.db.transactions.filter((row) => !ids.has(row.id)).map((row) => String(row.id));
    const rows = fx.db.transactions.map((row) => ({ id: String(row.id), type: row.type, amount: Number(row.amount), memo: row.memo ?? null, category: row.category ?? null, payment_method: row.payment_method ?? null, user_id: row.user_id ?? null }));
    return { status: response.status, reply, added, addedIds, rows, writes, txWrites, amounts: fx.db.transactions.map((row) => Number(row.amount)).sort((a, b) => a - b) };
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
    for (const [who, step, seconds = 7, options = {}] of actions) {
      // 말 자리에 함수를 두면 앞 걸음들의 결과로 보낼 말을 정한다(안내에 실린 명령을 꺼내 그대로 보내기).
      const text = typeof step === "function" ? step(results) : step;
      time += seconds * 1000;
      globalThis.__AB_QA_FIXED_NOW_MS = time - 120000;
      const RealDate = globalThis.Date;
      globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [time])); } static now() { return time; } };
      try { results.push({ text, ...(await say(fx, text, users[who], roomKey, options)) }); } finally { globalThis.Date = RealDate; }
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
  for (const [label, text, seconds] of [["창 안 ‘금액 13000’", "금액 13000", 30], ["창 안 ‘금액 1만3천원’", "금액 1만3천원", 30], ["창 안 맨 금액(예전 답)", "13000", 299], ["창 안 ‘1만삼천원’", "1만삼천원", 30], ["창 안 ‘1만 삼천원’", "1만 삼천원", 30], ["창 안 ‘일만3천원’", "일만3천원", 30]]) {
    const steps = await chat(`in-${label}`, [...START, [0, text, seconds]]);
    const last = steps.at(-1);
    ok(last.reply.includes("01번 금액을 13,000원으로 변경했어요") && last.added.length === 0, `K-1 ${label}: 그 기록의 금액을 바꾼다 (${last.reply.slice(0, 80)})`);
  }
});

await section("K-1 금액 단계 창이 끝난 뒤의 맨 금액", async () => {
  // Codex 처음 검토 P1: 창 안에서 금액으로 받는 꼴(섞어 쓴 한글 수 포함)은 모두 같은 안내다. 명령은 보낸 글이 아니라 읽은 금액으로 적는다.
  for (const [label, text, example] of [["‘13000’", "13000", "금액 13000"], ["‘1만3천원’", "1만3천원", "금액 13000"], ["‘13000원’", "13000원", "금액 13000"], ["‘1만삼천원’", "1만삼천원", "금액 13000"], ["‘1만 삼천원’", "1만 삼천원", "금액 13000"], ["‘일만3천원’", "일만3천원", "금액 13000"], ["‘13,000원’", "13,000원", "금액 13000"]]) {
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

await section("K-1 Codex 처음 검토 고침 — 작은 금액·긴 글·창을 못 지움·안내대로 다시 보내기", async () => {
  // P2: 단위 없는 한 자리(창 안에서도 다시 묻는 꼴)·0 은 맨 금액 안내가 아니다(예전 길 그대로 — ‘1’ 은 메뉴 번호 꼴이라 예전 B-3 안내, ‘0’ 은 예전 기록 길).
  for (const text of ["1", "0"]) {
    const steps = await chat(`small-${text}`, [...START, [0, text, 301]]);
    ok(!/01번 금액 [01]$/m.test(steps.at(-1).reply) && !steps.at(-1).reply.includes(AGAIN_LINE), `K-1 5분 뒤 ‘${text}’ 는 맨 금액 안내가 아니다 (${steps.at(-1).reply.slice(0, 80)})`);
  }
  // P2: 40자를 넘는 칸 이름 글은 잘라 옮기지 않고 예시 줄을 적는다.
  const longText = "금액 15000원으로 바꿔 주세요 아까 점심값을 잘못 적어서 다시 보내는 거예요 확인 부탁드려요";
  const long = await chat("long-field", [...START, [0, longText, 301]]);
  ok(long.at(-1).reply.includes(EXPIRED_HEAD) && long.at(-1).reply.includes("👉 @말해가계부 수정 01번 금액 13000") && !long.at(-1).reply.includes("15000원으로 바꿔"), `K-1 40자 넘는 글은 잘라 옮기지 않는다 (${long.at(-1).reply})`);
  eq(long.at(-1).txWrites, 0, "K-1 긴 글: 기록 쓰기 0");
  // P2: 창을 지우지 못하면 ‘한 번 더 보내면 저장’ 줄을 싣지 않는다.
  const stuck = await chat("clear-failed", [...START, [0, "13000", 301, { failSessionClear: true }]]);
  ok(stuck.at(-1).reply.includes(EXPIRED_HEAD) && stuck.at(-1).reply.includes("👉 @말해가계부 수정 01번 금액 13000") && !stuck.at(-1).reply.includes(AGAIN_LINE), `K-1 창을 못 지우면 새 기록 줄 없음 (${stuck.at(-1).reply})`);
  eq(stuck.at(-1).txWrites, 0, "K-1 창을 못 지움: 기록 쓰기 0");
  // 검사 보강(Codex 처음 검토): 안내의 한 줄 명령을 그대로 보내면 원래 기록(점심 24,000원)의 금액이 13,000원이 된다(새 기록 없음).
  const follow = await chat("follow-command", [...START, [0, "1만 삼천원", 301], [0, "수정 01번 금액 13000", 7]], { room: false });
  ok(follow.at(-2).reply.includes("👉 수정 01번 금액 13000"), `K-1 1:1 안내의 명령 (${follow.at(-2).reply.slice(0, 120)})`);
  ok(follow.at(-1).reply.includes("01번 금액을 13,000원으로 변경했어요") && follow.at(-1).added.length === 0 && follow.at(-1).amounts.includes(13000) && !follow.at(-1).amounts.includes(24000), `K-1 명령대로 보내면 원래 기록이 13,000원 (${JSON.stringify(follow.at(-1).amounts)} · ${follow.at(-1).reply.slice(0, 80)})`);
});

// ── Codex 처음 검토(12-13) 고침 검사 — I-1 ─────────────────────────────
await section("I-1 Codex 처음 검토 — 기록ID 를 먼저 모두 맞춘다(행 순서와 상관없음)", async () => {
  // P1: A=점심·B=저녁(같은 날·금액)을 백업한 뒤 A 를 저녁으로 고치고 B 를 지웠다. 어느 차례로 가져와도 A 는 같은 기록, B 는 되살린다(A 의 옛 값 ‘점심’ 을 새로 넣지 않는다).
  for (const order of ["A 먼저", "B 먼저"]) {
    await importScene(async (fx, cookie) => {
      const RA = "00169000-0000-4000-8000-0000000000f1", RB = "00169000-0000-4000-8000-0000000000f2";
      fx.db.transactions.push(rec169(RA, U.bin, { memo: "점심169", amount: 9870, payment_method: "현금", raw_text: "점심169 9870", source: "kakao" }));
      fx.db.transactions.push(rec169(RB, U.bin, { memo: "저녁169", amount: 9870, payment_method: "현금", raw_text: "저녁169 9870", source: "kakao", created_at: "2026-07-12T04:00:00.000Z" }));
      const csv = (await exportCsv(fx, cookie)).text;
      const lines = order === "A 먼저" ? [lineOf(csv, RA), lineOf(csv, RB)] : [lineOf(csv, RB), lineOf(csv, RA)];
      const a = fx.db.transactions.find((row) => row.id === RA);
      a.memo = "저녁169"; a.raw_text = "저녁169 9870";
      fx.db.transactions = fx.db.transactions.filter((row) => row.id !== RB);
      const preview = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${lines.join("\n")}`);
      const readyMemos = preview.ready.map((item) => item?.row?.memo);
      ok(preview.reasonCounts.duplicate === 1 && JSON.stringify(readyMemos) === JSON.stringify(["저녁169"]) && preview.checked.length === 1, `I-1 ${order}: A 는 같은 기록, B(저녁)만 되살릴 후보 (ready ${JSON.stringify(readyMemos)} · ${JSON.stringify(preview.reasonCounts)})`);
      const done = await importCommit(fx, cookie, preview, preview.checked);
      const memos = stored(fx, 9870).map((row) => row.memo).sort();
      ok(JSON.stringify(memos) === JSON.stringify(["저녁169", "저녁169"]) && done.status === 200 && /<span>저장 완료<\/span><b>1<\/b>/.test(done.text), `I-1 ${order}: 저장 뒤 저녁 두 건(옛 값 점심 없음) (${JSON.stringify(memos)} · ${done.status})`);
    });
  }
  // P1: 같은 기록ID 가 파일에 두 번 있으면 둘 다 그 기록이다 — 지출자 칸이 [Bin, 미지정]·[미지정, Bin]·[Bin, Bin] 어느 꼴이든.
  for (const [label, spenders] of [["Bin·미지정", ["Bin", "미지정"]], ["미지정·Bin", ["미지정", "Bin"]], ["Bin·Bin", ["Bin", "Bin"]]]) {
    await importScene(async (fx, cookie) => {
      const R = "00169000-0000-4000-8000-0000000000f3";
      fx.db.transactions.push(rec169(R, U.bin, { memo: "국수169", amount: 6540, payment_method: "현금", raw_text: "국수169 6540", source: "kakao" }));
      const line = lineOf((await exportCsv(fx, cookie)).text, R);
      const cells = line.split(",");
      const rows = spenders.map((name) => { const copy = cells.slice(); copy[6] = name; return copy.join(","); });
      const preview = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${rows.join("\n")}`);
      ok(preview.reasonCounts.duplicate === 2 && preview.ready.length === 0 && preview.checked.length === 0, `I-1 같은 기록ID 두 줄(${label}): 둘 다 중복 (ready ${preview.ready.length} · 체크 ${preview.checked.length} · ${JSON.stringify(preview.reasonCounts)})`);
      eq(stored(fx, 6540).length, 1, `I-1 같은 기록ID 두 줄(${label}): 기록 한 건 그대로`);
    });
  }
});

await section("I-1 Codex 처음 검토 — 비슷한 기록 안내(지출자 먼저·빈 내용·@이름·묶음 한도)", async () => {
  // P1: 두 사람이 같은 날·금액·내용을 카드로 하나씩 적었다. 현금으로 적힌 파일의 [지출자 빈칸, Bin] 어느 차례든 두 행 모두 확인 필요(기본 선택 없음).
  for (const order of ["빈칸 먼저", "Bin 먼저"]) {
    await importScene(async (fx, cookie) => {
      fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000f4", U.bin));
      fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000f5", U.wifi, { created_at: "2026-07-12T05:00:00.000Z" }));
      const blank = "2026-07-12,지출,12340,식비,점심169,현금,", named = "2026-07-12,지출,12340,식비,점심169,현금,Bin";
      const preview = await importPreview(fx, cookie, `${SPENDER_HEADER}\n${(order === "빈칸 먼저" ? [blank, named] : [named, blank]).join("\n")}`);
      const flagged = preview.ready.filter((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록")));
      ok(preview.ready.length === 2 && flagged.length === 2 && preview.checked.length === 0, `I-1 ${order}: 두 행 모두 확인 필요 (ready ${preview.ready.length} · 알림 ${flagged.length} · 체크 ${preview.checked.length})`);
      await importCommit(fx, cookie, preview, preview.checked.length ? preview.checked : [999]);
      eq(stored(fx, 12340).length, 2, `I-1 ${order}: 기본 선택으로는 더 저장하지 않음`);
    });
  }
  // P2: 내용 칸이 빈 행(해석기가 분류 이름을 내용으로 넣음)은 실제 가져오기 길로 넣은 뒤 다시 가져와도 안내하지 않는다.
  await importScene(async (fx, cookie) => {
    const first = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,,국민카드`);
    await importCommit(fx, cookie, first, first.checked);
    ok(stored(fx, 12340).length === 1 && stored(fx, 12340)[0].memo === "식비", `I-1 (준비) 빈 내용 행은 분류 이름이 내용으로 저장됨 (${JSON.stringify(stored(fx, 12340).map((row) => row.memo))})`);
    const again = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,,현금`);
    ok(again.checked.length === 1 && !again.ready.some((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록"))), `I-1 빈 내용 행은 비슷한 기록 안내 없이 체크 (${JSON.stringify(again.ready.map((item) => item.warnings))})`);
  });
  // P2: 머리의 ‘@이름’ 은 지우지 않고 견준다(‘@강남점 커피’ ≠ ‘@인천점 커피’). 내보낼 때 붙인 머리 작은따옴표 꼴은 같은 내용이다.
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169("00169000-0000-4000-8000-0000000000f6", U.bin, { memo: "@강남점 커피", raw_text: "@강남점 커피 12340" }));
    const other = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,@인천점 커피,현금`);
    ok(other.checked.length === 1 && !other.ready.some((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록"))), `I-1 ‘@인천점 커피’ 는 ‘@강남점 커피’ 와 다른 내용 (${JSON.stringify(other.ready.map((item) => [item.row?.memo, item.warnings]))})`);
    const same = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,@강남점 커피,현금`);
    ok(same.checked.length === 0 && same.ready.some((item) => (item.warnings || []).some((text) => text.includes("결제수단만 다른 기록"))), `I-1 ‘@강남점 커피’ 끼리는 같은 내용 (${JSON.stringify(same.ready.map((item) => [item.row?.memo, item.warnings]))})`);
    const quoted = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,'@강남점 커피,현금`);
    ok(quoted.checked.length === 0 && quoted.ready.some((item) => (item.warnings || []).some((text) => text.includes("결제수단만 다른 기록"))), `I-1 머리 작은따옴표 꼴도 같은 내용 (${JSON.stringify(quoted.ready.map((item) => [item.row?.memo, item.warnings]))})`);
  });
  // P2: 묶음 한도(여기서는 10행)는 확인이 필요해진 행보다 다른 저장 후보를 먼저 채운다 — 앞 10행이 모두 그런 행이어도 11번째 새 거래가 이번 묶음에 든다.
  await importScene(async (fx, cookie) => {
    fx.env.MY_IMPORT_LIMIT = "10";
    for (let i = 0; i < 10; i += 1) fx.db.transactions.push(rec169(`00169000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, U.bin, { memo: `반찬${i}`, raw_text: `반찬${i} 12340` }));
    const lines = Array.from({ length: 10 }, (_, i) => `2026-07-12,지출,12340,식비,반찬${i},현금`);
    lines.push("2026-07-12,지출,12340,식비,새반찬,현금");
    const preview = await importPreview(fx, cookie, `${MAPPED_HEADER}\n${lines.join("\n")}`);
    const fresh = preview.ready.find((item) => item?.row?.memo === "새반찬");
    const over = preview.outcomes.filter((item) => item.reason_code === "over_limit").length;
    ok(fresh && preview.checked.includes(Number(fresh.row_number)) && preview.ready.length === 10 && over === 1, `I-1 묶음 한도: 새 거래가 이번 묶음에 들고 확인 필요 행 하나가 다음으로 (ready ${preview.ready.length} · 체크 ${JSON.stringify(preview.checked)} · 한도 초과 ${over})`);
    await importCommit(fx, cookie, preview, preview.checked);
    ok(stored(fx, 12340).some((row) => row.memo === "새반찬"), "I-1 묶음 한도: 새 거래 저장");
    const next = await importPreview(fx, cookie, `${MAPPED_HEADER}\n${lines.join("\n")}`);
    ok(next.reasonCounts.duplicate === 1 && next.ready.length === 10 && next.checked.length === 0, `I-1 다시 분석하면 저장한 새 거래는 중복, 남은 확인 필요 행 10개 (ready ${next.ready.length} · ${JSON.stringify(next.reasonCounts)})`);
  });
});

// ── Codex 처음 검토(12-13) 고침 검사 — R-1 ─────────────────────────────
// 앞 달에 만든 규칙(만든 시각·반영 표식·예약 실행 상태를 정해 둔다)과 이번 달 수동 기록으로 본다.
const R1 = "00169000-0000-4000-8000-0000000000a9", R2 = "00169000-0000-4000-8000-0000000000b9";
async function olderRuleScene({ rules = [], manual = [], checked = "2026-12-11", members = null, today = TODAY, failMembersAfterSave = false } = {}, task) {
  await fixture(async (fx) => withClock(today, async () => {
    resetIsolateState();
    let requests = [], ruleWritten = false;
    const stop = intercept(({ url, method }) => {
      if (url.hostname !== "mock.supabase.co") throw new Error(`바깥 요청 ${url.hostname}`);
      requests.push(`${method} ${url.pathname}${url.search}`);
      if (method !== "GET" && url.pathname === "/rest/v1/accountbook_recurring") ruleWritten = true;
      // 정기 항목을 쓴 뒤의 참여자 읽기만 실패시킨다(저장 안내를 고르는 읽기 — 세션 확인 등 앞 읽기는 그대로).
      if (failMembersAfterSave && ruleWritten && method === "GET" && url.pathname === "/rest/v1/household_members") return failure(503, "members read failed");
      return null;
    });
    try {
      fx.db.transactions.length = 0;
      fx.db.accountbook_recurring.length = 0;
      for (const item of manual) fx.db.transactions.push({ household_id: H, type: "expense", category: "주거", payment_method: "", source: "kakao_skill", created_at: `${item.transaction_date || "2026-12-05"}T02:00:00Z`, transaction_date: "2026-12-05", ...item });
      for (const item of rules) fx.db.accountbook_recurring.push({ household_id: H, type: "expense", category: "주거", payment_method: "", day_of_month: 5, is_active: true, created_at: "2026-09-01T00:00:00Z", ...item });
      putSetting(fx, "cron_recurring_state_v22976", JSON.stringify({ checked_date: checked }));
      if (members) members(fx);
      await task(fx, { take: () => { const out = requests; requests = []; return out; } });
    } finally { stop(); }
  }));
}
const ruleById = (fx, id) => fx.db.accountbook_recurring.find((item) => item.id === id);
const editForm = (fx, id, changes = {}) => {
  const current = ruleById(fx, id);
  return { household_id: H, month: MONTH, id, rev: recurringRuleRevV229159(current), type: current.type, category: current.category, memo: current.memo, amount: String(current.amount), day_of_month: String(current.day_of_month), user_id: current.user_id, ...changes };
};

// Codex 재검토 V-4: 표식이 그대로인지 보는 검사는 저장이 실제로 됐는지(충돌·거절이 아님)와 바뀐 칸을 함께 본다.
const savedOk = (saved) => String(saved?.decoded || "").includes("msg=recurring_saved") && !String(saved?.decoded || "").includes("err=");

await section("R-1 Codex 처음 검토 — 지난달 따라잡기가 남은 항목", async () => {
  // P1: 예약 실행이 11월 20일까지만 처리했고(11월 25일 몫이 남음) 표식이 10월인 항목을 값 그대로 저장해도 표식을 이번 달로 앞당기지 않는다 — 다음 따라잡기가 11월 몫을 넣는다.
  await olderRuleScene({ rules: [{ id: R1, memo: "월세", amount: 650000, user_id: A, day_of_month: 25, last_applied_month: "2026-10" }], manual: [{ id: "m1", user_id: A, memo: "월세", raw_text: "월세", amount: 650000 }], checked: "2026-11-20" }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1));
    ok(saved.decoded.includes("msg=recurring_saved"), `R-1 값 그대로 저장 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, "2026-10", "R-1 값 그대로 저장은 표식을 앞당기지 않는다");
    await cronDaily(fx);
    eq(total(fx, "2026-11"), 650000, "R-1 다음 따라잡기가 11월 몫을 넣는다(예전 판과 같음)");
  });
  // 바뀐 값이 있으면 고치기 전 지난달 몫 넣기가 11월 몫을 먼저 넣고(옛 값), 그 뒤에 이번 달 확인이 표식을 이번 달로 둔다.
  await olderRuleScene({ rules: [{ id: R1, memo: "월세", amount: 650000, user_id: A, day_of_month: 25, last_applied_month: "2026-10" }], manual: [{ id: "m1", user_id: A, memo: "월세", raw_text: "월세", amount: 600000 }], checked: "2026-11-20" }, async (fx) => {
    await post(fx, "/admin/recurring/save", editForm(fx, R1, { amount: "600000" }));
    eq(total(fx, "2026-11"), 650000, "R-1 금액을 고치면 11월 몫(옛 값 65만 원)을 먼저 넣는다");
    eq(ruleById(fx, R1).last_applied_month, MONTH, "R-1 그 뒤 이번 달 확인이 같은 기록(60만 원)을 보고 표식을 이번 달로");
    await cronDaily(fx); await cronDaily(fx);
    eq(total(fx, "2026-11"), 650000, "R-1 따라잡기가 11월 몫을 또 넣지 않는다");
    eq(total(fx), 600000, "R-1 이번 달은 수동 기록 한 건");
  });
});

await section("R-1 Codex 처음 검토 — 맞추는 기록과 확인하는 때", async () => {
  const coffee = { id: R1, memo: "커피", amount: 4500, user_id: A, day_of_month: 20, last_applied_month: "2026-11", category: "카페" };
  // P1: 지정일만 고친 저장은 보지 않는다(원문에 ‘커피’ 가 든 ‘커피포트 부품’ 기록 때문에 표식이 찍혔다).
  await olderRuleScene({ rules: [coffee], manual: [{ id: "m1", user_id: A, memo: "커피포트 부품", raw_text: "커피포트 부품 4500", amount: 4500 }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { day_of_month: "21" }));
    ok(savedOk(saved) && String(ruleById(fx, R1).day_of_month) === "21", `R-1 (검사 보강) 지정일 고치기가 저장됨 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, "2026-11", "R-1 지정일만 고치면 이번 달 확인을 하지 않는다");
  });
  // P1: 내용을 고친 저장도 내용 전체가 같은 기록만 센다(‘커피포트 부품’ ≠ ‘커피’).
  await olderRuleScene({ rules: [{ ...coffee, memo: "차" }], manual: [{ id: "m1", user_id: A, memo: "커피포트 부품", raw_text: "커피포트 부품 4500", amount: 4500 }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { memo: "커피" }));
    ok(savedOk(saved) && ruleById(fx, R1).memo === "커피", `R-1 (검사 보강) 내용 고치기가 저장됨 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, "2026-11", "R-1 원문에 내용이 들기만 한 기록은 같은 기록이 아니다");
  });
  // P1: 다른 정기 항목이 넣은 자동 기록은 이 항목의 몫이 아니다.
  await olderRuleScene({ rules: [{ ...coffee, user_id: B }, { id: R2, memo: "커피", amount: 4500, user_id: A, day_of_month: 3, last_applied_month: MONTH, category: "카페" }], manual: [{ id: "auto2", user_id: A, memo: "커피", raw_text: `recurring:${R2}:${MONTH}`, amount: 4500, source: "recurring_auto", transaction_date: "2026-12-03" }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: A }));
    ok(savedOk(saved) && ruleById(fx, R1).user_id === A, `R-1 (검사 보강) 지출자 고치기가 저장됨 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, "2026-11", "R-1 다른 항목의 자동 기록으로 이번 달 표식을 찍지 않는다");
  });
  // 같은 사람·같은 내용 전체·같은 금액의 수동 기록이면 예전처럼 이번 달은 반영된 것이다(지출자를 고친 때).
  await olderRuleScene({ rules: [{ ...coffee, user_id: B }], manual: [{ id: "m1", user_id: A, memo: "커피", raw_text: "커피 4500", amount: 4500 }] }, async (fx, probe) => {
    probe.take();
    await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: A }));
    const reads = probe.take().filter((line) => line.startsWith("GET /rest/v1/transactions"));
    eq(ruleById(fx, R1).last_applied_month, MONTH, "R-1 같은 기록이면 이번 달은 반영된 것으로");
    // P2: 이 확인의 읽기는 같은 금액의 기록 한 번이다(예전에는 이번 달 같은 구분의 기록을 모두 1,000건씩 쪽으로 읽었다).
    ok(reads.length === 1 && reads[0].includes("amount=eq.4500") && reads[0].includes("limit=501"), `R-1 이번 달 확인 읽기 = 같은 금액 한 번 (${JSON.stringify(reads)})`);
  });
  // P1: 꺼 둔 채 고친 항목은 보지 않는다 — 뒤에 다른 값으로 다시 켜면 이번 달 몫이 그대로 들어간다.
  await olderRuleScene({ rules: [{ ...coffee, is_active: false, user_id: B }], manual: [{ id: "m1", user_id: A, memo: "커피", raw_text: "커피 4500", amount: 4500 }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: A }));
    ok(savedOk(saved) && ruleById(fx, R1).user_id === A, `R-1 (검사 보강) 꺼진 채 지출자 고치기가 저장됨 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, "2026-11", "R-1 꺼진 채 고친 항목에는 표식을 찍지 않는다");
    eq(ruleById(fx, R1).is_active, false, "R-1 (꺼진 채 그대로)");
    await post(fx, "/admin/recurring/save", editForm(fx, R1, { memo: "정기 회비", amount: "9800", day_of_month: "6", reactivate: "1" }));
    eq(ruleById(fx, R1).is_active, true, "R-1 다시 켬");
    eq(ruleById(fx, R1).last_applied_month, "2026-11", "R-1 다시 켠 값(9,800원)의 같은 기록이 없으면 표식 그대로");
    await cron(fx);
    eq(total(fx), 4500 + 9800, "R-1 다시 켠 항목의 이번 달 몫(9,800원)이 들어간다");
  });
  // 다시 켜는 고치기는 고친 뒤의 값으로 본다(같은 기록이 있으면 이번 달은 반영된 것으로).
  await olderRuleScene({ rules: [{ ...coffee, is_active: false }], manual: [{ id: "m1", user_id: A, memo: "커피", raw_text: "커피 4500", amount: 4500 }] }, async (fx) => {
    await post(fx, "/admin/recurring/save", editForm(fx, R1, { reactivate: "1" }));
    eq(ruleById(fx, R1).last_applied_month, MONTH, "R-1 다시 켜는 고치기는 고친 뒤의 값으로 이번 달 확인");
  });
});

await section("R-1 Codex 처음 검토 — 지출자로 고를 수 없는 사람의 같은 기록", async () => {
  const keep = formatMessageText("recurring_saved_other_recorded_keep");
  ok(String(keep).includes("자동 반영된 뒤 두 기록 가운데 하나를 지워 주세요") && !String(keep).includes("그 기록과 같게 고쳐"), `R-1 고를 수 없을 때의 안내 (${keep})`);
  for (const [label, change] of [["조회 전용", (fx) => { fx.db.household_members.find((item) => item.household_id === H && item.user_id === B).role = "viewer"; }], ["나간 사람", (fx) => { fx.db.household_members = fx.db.household_members.filter((item) => !(item.household_id === H && item.user_id === B)); }]]) {
    await olderRuleScene({ manual: [{ id: "m1", user_id: B, memo: "월세", raw_text: "월세", amount: 650000 }], members: change }, async (fx) => {
      const saved = await post(fx, "/admin/recurring/save", { household_id: H, month: MONTH, type: "expense", category: "주거", memo: "월세", user_id: A, amount: "650000", day_of_month: "5" });
      ok(saved.decoded.includes("msg=recurring_saved_other_recorded_keep"), `R-1 ${label}: 지출자를 고치라고 하지 않는다 (${saved.decoded})`);
      const landing = await page(fx, saved.location);
      ok(landing.html.includes("자동 반영된 뒤 두 기록 가운데 하나를 지워 주세요") && !landing.html.includes("그 기록과 같게 고쳐"), `R-1 ${label}: 정기 화면 알림`);
    });
  }
  // 고를 수 있는 사람이면 예전 안내 그대로.
  await olderRuleScene({ manual: [{ id: "m1", user_id: B, memo: "월세", raw_text: "월세", amount: 650000 }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", { household_id: H, month: MONTH, type: "expense", category: "주거", memo: "월세", user_id: A, amount: "650000", day_of_month: "5" });
    ok(saved.decoded.includes("msg=recurring_saved_other_recorded") && !saved.decoded.includes("_keep"), `R-1 고를 수 있는 사람: 예전 안내 (${saved.decoded})`);
  });
  // 원문에만 내용이 든 다른 사람의 기록(‘이번달 월세’)은 고치기가 맞출 수 없어 지출자를 고치라고 하지 않는다.
  await olderRuleScene({ manual: [{ id: "m1", user_id: B, memo: "이번달 월세", raw_text: "이번달 월세 650000", amount: 650000 }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", { household_id: H, month: MONTH, type: "expense", category: "주거", memo: "월세", user_id: A, amount: "650000", day_of_month: "5" });
    ok(!saved.decoded.includes("other_recorded"), `R-1 원문에만 든 기록은 안내하지 않는다 (${saved.decoded})`);
  });
});

// ── Codex 재검토(12-13) 고침 검사 — I-1 ─────────────────────────────
const nearFlagged = (preview) => preview.ready.filter((item) => (item.warnings || []).some((text) => text.includes("만 다른 기록")));
const id169 = (n) => `00169000-0000-4000-8000-000000000${String(n).padStart(3, "0")}`;

await section("I-1 Codex 재검토 — 지출자를 적은 행이 먼저(가계부 기록 차례와 상관없음)", async () => {
  // P1: Bin·다른 사람이 같은 날·금액·내용을 국민카드로 하나씩 적었다. 파일 [지출자 빈칸·국민카드, Bin·현금] 은 가계부 기록 차례가 어느 쪽이든 빈칸 행 = 같은 기록(중복),
  // Bin·현금 = 확인 필요(Bin 의 기록과 결제수단만 다름). 예전에는 Bin 의 기록이 앞이면 빈칸 행이 그 기록을 차지해 Bin·현금 이 안내 없이 체크·저장됐다(3건).
  for (const [label, binId, wifiId, binFirst] of [["Bin 기록이 앞", id169(201), id169(202), true], ["Bin 기록이 뒤", id169(204), id169(203), false]]) {
    await importScene(async (fx, cookie) => {
      const bin = rec169(binId, U.bin), wifi = rec169(wifiId, U.wifi);
      for (const row of binFirst ? [bin, wifi] : [wifi, bin]) fx.db.transactions.push(row);
      const preview = await importPreview(fx, cookie, `${SPENDER_HEADER}\n2026-07-12,지출,12340,식비,점심169,국민카드,\n2026-07-12,지출,12340,식비,점심169,현금,Bin`);
      const flagged = nearFlagged(preview);
      ok(preview.reasonCounts.duplicate === 1 && preview.ready.length === 1 && flagged.length === 1 && preview.checked.length === 0, `I-1 ${label}: 빈칸 행 = 중복, Bin·현금 = 확인 필요 (중복 ${preview.reasonCounts.duplicate} · ready ${preview.ready.length} · 알림 ${flagged.length} · 체크 ${preview.checked.length})`);
      ok(flagged[0]?.row?.payment_method === "현금", `I-1 ${label}: 알림이 붙은 행은 Bin·현금 (${JSON.stringify(flagged.map((item) => item?.row?.payment_method))})`);
      await importCommit(fx, cookie, preview, preview.checked.length ? preview.checked : [999]);
      eq(stored(fx, 12340).length, 2, `I-1 ${label}: 기본 선택으로는 더 저장하지 않는다(예전 3건)`);
    });
  }
});

await section("I-1 Codex 재검토 — 내용 열이 없는 표·비슷한 기록 색인·작은따옴표 둘", async () => {
  // P2: 내용 열이 없는 표(날짜·구분·금액·분류·결제수단)는 해석기가 분류 이름을 내용으로 넣는다 — ‘식비·국민카드’ 를 넣은 뒤 ‘식비·현금’ 을 가져와도 비슷한 기록이 아니다.
  await importScene(async (fx, cookie) => {
    const header = "날짜,구분,금액,분류,결제수단";
    const first = await importPreview(fx, cookie, `${header}\n2026-07-12,지출,12340,식비,국민카드`);
    await importCommit(fx, cookie, first, first.checked);
    ok(stored(fx, 12340).length === 1, `I-1 (준비) 내용 열이 없는 표의 첫 가져오기 저장 (${JSON.stringify(stored(fx, 12340).map((row) => row.memo))})`);
    const again = await importPreview(fx, cookie, `${header}\n2026-07-12,지출,12340,식비,현금`);
    ok(again.ready.length === 1 && again.checked.length === 1 && nearFlagged(again).length === 0, `I-1 내용 열이 없는 표의 행은 비슷한 기록 안내 없이 체크 (${JSON.stringify(again.ready.map((item) => item.warnings))})`);
  });
  // P2(색인): 같은 내용의 Bin 기록이 둘이면 Bin·현금 세 행 가운데 둘만 확인 필요(한 기록은 한 행에만 알림), 셋째는 체크.
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169(id169(205), U.bin), rec169(id169(206), U.bin, { created_at: "2026-07-12T05:00:00.000Z" }));
    const line = "2026-07-12,지출,12340,식비,점심169,현금,Bin";
    const preview = await importPreview(fx, cookie, `${SPENDER_HEADER}\n${[line, line, line].join("\n")}`);
    ok(preview.ready.length === 3 && nearFlagged(preview).length === 2 && preview.checked.length === 1, `I-1 기록 둘·행 셋: 둘만 확인 필요 (ready ${preview.ready.length} · 알림 ${nearFlagged(preview).length} · 체크 ${preview.checked.length})`);
  });
  // 같은 기록인 행(내용·결제수단까지 같음)이 먼저 차지한 기록은 비슷한 기록으로 다시 알리지 않는다(파일 차례와 상관없음).
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169(id169(207), U.bin));
    const preview = await importPreview(fx, cookie, `${SPENDER_HEADER}\n2026-07-12,지출,12340,식비,점심169,현금,Bin\n2026-07-12,지출,12340,식비,점심169,국민카드,Bin`);
    ok(preview.reasonCounts.duplicate === 1 && preview.ready.length === 1 && nearFlagged(preview).length === 0 && preview.checked.length === 1, `I-1 같은 기록인 행이 먼저 차지한 기록은 다시 알리지 않는다 (중복 ${preview.reasonCounts.duplicate} · ready ${preview.ready.length} · 알림 ${nearFlagged(preview).length})`);
  });
  // P3: 파일에 작은따옴표 둘(‘''@강남점 커피’) — 해석 뒤 하나가 남은 ‘'@강남점 커피’ 는 내보낼 때 붙인 꼴이라 ‘@강남점 커피’ 기록과 같은 내용(비교기의 두 번째 꼴).
  await importScene(async (fx, cookie) => {
    fx.db.transactions.push(rec169(id169(208), U.bin, { memo: "@강남점 커피", raw_text: "@강남점 커피 12340" }));
    const quoted = await importPreview(fx, cookie, `${MAPPED_HEADER}\n2026-07-12,지출,12340,식비,''@강남점 커피,현금`);
    const memo = quoted.ready[0]?.row?.memo;
    ok(memo === "'@강남점 커피", `I-1 (준비) 작은따옴표 둘은 해석 뒤 하나가 남는다 (${JSON.stringify(memo)})`);
    ok(quoted.checked.length === 0 && nearFlagged(quoted).length === 1, `I-1 남은 작은따옴표 꼴도 같은 내용 (${JSON.stringify(quoted.ready.map((item) => item.warnings))})`);
  });
});

await section("I-1 Codex 재검토 — 저장 단계의 기록ID 차례(미리보기 뒤 되살아난 기록)", async () => {
  // V-1: A=점심·B=저녁(같은 날·금액)을 백업하고 둘 다 지운 뒤 두 행 모두 저장 후보로 미리본다. 저장 전에 A 가 저녁으로 고친 채 되살아나면(다른 기기의 복원 등),
  // 어느 행을 고르든 A 행은 그 기록(중복)이고 B 행은 되살린다 — A 의 옛 값 ‘점심’ 을 새로 넣지 않고, B 를 A 의 기록과 같은 내용으로 빼지 않는다.
  for (const order of ["A 먼저", "B 먼저"]) for (const [label, pick] of [["A만", ["A"]], ["B만", ["B"]], ["둘 다", ["A", "B"]]]) {
    await importScene(async (fx, cookie) => {
      const RA = id169(211), RB = id169(212);
      const a = rec169(RA, U.bin, { memo: "점심169", amount: 9870, payment_method: "현금", raw_text: "점심169 9870", source: "kakao" });
      const b = rec169(RB, U.bin, { memo: "저녁169", amount: 9870, payment_method: "현금", raw_text: "저녁169 9870", source: "kakao", created_at: "2026-07-12T04:00:00.000Z" });
      fx.db.transactions.push(a, b);
      const csv = (await exportCsv(fx, cookie)).text;
      const lines = order === "A 먼저" ? [lineOf(csv, RA), lineOf(csv, RB)] : [lineOf(csv, RB), lineOf(csv, RA)];
      fx.db.transactions = fx.db.transactions.filter((row) => row.id !== RA && row.id !== RB);
      const preview = await importPreview(fx, cookie, `${BACKUP_HEADER}\n${lines.join("\n")}`);
      const rowOf = Object.fromEntries(preview.ready.map((item) => [item?.row?.memo === "점심169" ? "A" : "B", Number(item.row_number)]));
      ok(preview.ready.length === 2 && rowOf.A && rowOf.B, `I-1 (준비) ${order}: 두 행 모두 저장 후보 (${JSON.stringify(preview.ready.map((item) => item?.row?.memo))})`);
      fx.db.transactions.push({ ...a, memo: "저녁169", raw_text: "저녁169 9870" });
      const done = await importCommit(fx, cookie, preview, pick.map((key) => rowOf[key]));
      const memos = stored(fx, 9870).map((row) => row.memo).sort();
      const savedB = pick.includes("B");
      ok(done.status === 200 && JSON.stringify(memos) === JSON.stringify(savedB ? ["저녁169", "저녁169"] : ["저녁169"]) && new RegExp(`<span>저장 완료</span><b>${savedB ? 1 : 0}</b>`).test(done.text), `I-1 ${order}·${label}: A 는 되살아난 그 기록, B 는 ${savedB ? "되살림" : "고르지 않음"} (${JSON.stringify(memos)})`);
    });
  }
});

// ── Codex 재검토(12-13) 고침 검사 — R-1 ─────────────────────────────
const myForm = (changes = {}) => ({ household_id: H, month: MONTH, type: "expense", category: "주거", memo: "월세", user_id: A, amount: "650000", day_of_month: "5", payment_method: "", ...changes });
const msgOf = (saved) => String(saved?.decoded || "").match(/msg=([a-z_]+)/)?.[1] || "";
const txReads = (probe) => probe.take().filter((line) => line.startsWith("GET /rest/v1/transactions"));

await section("R-1 Codex 재검토 — 안내 글", async () => {
  const main = String(formatMessageText("recurring_saved_other_recorded")), keep = String(formatMessageText("recurring_saved_other_recorded_keep")), applied = String(formatMessageText("recurring_saved_other_recorded_applied"));
  ok(![main, keep, applied].some((text) => text.includes("같은 지출이면")) && [main, keep, applied].every((text) => text.includes("같은 거래이면")), `R-1 수입 항목에도 맞는 ‘같은 거래이면’ (${main} / ${keep} / ${applied})`);
  ok(applied.includes("이번 달 몫은 바로 반영됐") && applied.includes("두 기록 가운데 하나를 지워 주세요") && !applied.includes("고쳐 주세요"), `R-1 말일에 바로 반영된 때의 안내 (${applied})`);
});

await section("R-1 Codex 재검토 — 머리의 ‘@이름’ 은 다른 내용", async () => {
  const gangnam = { id: R1, memo: "@강남점 커피", amount: 4500, user_id: A, day_of_month: 20, last_applied_month: "2026-11", category: "카페" };
  const incheonB = { id: "m1", user_id: B, memo: "@인천점 커피", raw_text: "@인천점 커피 4500", amount: 4500, category: "카페" };
  // P1: B 의 ‘@인천점 커피’ 4,500원이 있을 때 ‘@강남점 커피’ 항목의 지출자를 B 로 고쳐도 이번 달 표식을 찍지 않는다(두 길 모두 — 예전에는 강남점 몫이 빠졌다).
  for (const path of ["/admin/recurring/save", "/my/recurring/save"]) {
    await olderRuleScene({ rules: [gangnam], manual: [incheonB] }, async (fx) => {
      const saved = await post(fx, path, editForm(fx, R1, { user_id: B, payment_method: "" }));
      ok(savedOk(saved) && ruleById(fx, R1).user_id === B, `R-1 ${path} (준비) 지출자 고치기 저장 (${saved.decoded})`);
      eq(ruleById(fx, R1).last_applied_month, "2026-11", `R-1 ${path}: ‘@인천점 커피’ 기록으로 ‘@강남점 커피’ 항목의 이번 달 표식을 찍지 않는다`);
    });
  }
  // 만들 때의 안내도 ‘@인천점 커피’ 를 같은 기록으로 보지 않는다(지출자를 고치라고 하지 않음).
  await olderRuleScene({ manual: [incheonB] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", { household_id: H, month: MONTH, type: "expense", category: "카페", memo: "@강남점 커피", user_id: A, amount: "4500", day_of_month: "20" });
    ok(savedOk(saved) && !saved.decoded.includes("other_recorded"), `R-1 ‘@강남점 커피’ 를 만들 때 ‘@인천점 커피’ 는 다른 참여자의 같은 기록이 아니다 (${saved.decoded})`);
  });
  // 같은 ‘@강남점 커피’ 면 예전처럼 맞춘다.
  await olderRuleScene({ rules: [gangnam], manual: [{ ...incheonB, memo: "@강남점 커피", raw_text: "@강남점 커피 4500" }] }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: B }));
    ok(savedOk(saved), `R-1 (준비) 저장 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, MONTH, "R-1 같은 ‘@강남점 커피’ 기록이면 이번 달은 반영된 것으로");
  });
});

await section("R-1 Codex 재검토 — 꺼 둔 항목을 다시 켜는 고치기", async () => {
  const coffeeOff = { id: R1, memo: "커피", amount: 4500, user_id: A, day_of_month: 20, last_applied_month: "2026-10", category: "카페", is_active: false };
  const coffeeB = { id: "m1", user_id: B, memo: "커피", raw_text: "커피 4500", amount: 4500, category: "카페" };
  // P1: 9월에 만들고 10월에 마지막으로 반영한 뒤 꺼 둔 항목. 예약 실행이 12월 11일까지 처리했으면(11월 20일 지정일이 지나감) B 의 같은 기록과 지출자를 맞추며
  // 다시 켜면 이번 달은 반영된 것으로 둔다 — 다음 실행 뒤에도 이번 달 4,500원 한 건(예전 9,000원). 옛 길은 고치기가 늘 다시 켠다.
  for (const path of ["/admin/recurring/save", "/my/recurring/save"]) {
    await olderRuleScene({ rules: [coffeeOff], manual: [coffeeB] }, async (fx) => {
      const saved = await post(fx, path, editForm(fx, R1, { user_id: B, reactivate: "1", payment_method: "" }));
      ok(savedOk(saved) && ruleById(fx, R1).is_active === true && ruleById(fx, R1).user_id === B, `R-1 ${path} (준비) 다시 켜며 지출자 고치기 저장 (${saved.decoded})`);
      eq(ruleById(fx, R1).last_applied_month, MONTH, `R-1 ${path}: 예약 실행이 지난달 지정일을 지났으면 다시 켜는 고치기도 이번 달 확인`);
      await cronDaily(fx); await cronDaily(fx);
      eq(total(fx), 4500, `R-1 ${path}: 다음 실행 뒤에도 이번 달 4,500원 한 건(예전 9,000원)`);
      eq(total(fx, "2026-11"), 0, `R-1 ${path}: 꺼져 있던 11월 몫은 넣지 않는다(예전과 같음)`);
    });
  }
  // 예약 실행이 11월 지정일(20일) 앞까지만 처리했으면(지난달 따라잡기가 남음) 표식을 앞당기지 않는다 — 다음 따라잡기가 11월 몫을 넣는다(예전과 같음).
  await olderRuleScene({ rules: [coffeeOff], manual: [coffeeB], checked: "2026-11-15" }, async (fx) => {
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: B, reactivate: "1" }));
    ok(savedOk(saved) && ruleById(fx, R1).is_active === true, `R-1 (준비) 다시 켜기 저장 (${saved.decoded})`);
    eq(ruleById(fx, R1).last_applied_month, "2026-10", "R-1 지난달 따라잡기가 남은 다시 켜기는 표식을 앞당기지 않는다");
    await cronDaily(fx);
    eq(total(fx, "2026-11"), 4500, "R-1 다음 따라잡기가 11월 몫을 넣는다");
  });
});

await section("R-1 Codex 재검토 — 읽기 경계·안내를 고르는 때", async () => {
  const coffee = { id: R1, memo: "커피", amount: 4500, user_id: A, day_of_month: 20, last_applied_month: "2026-11", category: "카페" };
  const snacks = (user, count) => Array.from({ length: count }, (_, i) => ({ id: `snack-${user}-${i}`, user_id: user, memo: `간식${i}`, raw_text: `간식${i} 4500`, amount: 4500, category: "카페" }));
  // P2(501건): A 의 상관없는 4,500원 기록 500건 + B 의 ‘커피’ 4,500원 — A 의 항목을 B 로 고치면 B 의 기록만 읽어 이번 달은 반영된 것으로(예전에는 501건이라 건너뛰어
  // 다음 실행이 B 의 커피를 한 번 더 넣었다).
  await olderRuleScene({ rules: [coffee], manual: [...snacks(A, 500), { id: "m1", user_id: B, memo: "커피", raw_text: "커피 4500", amount: 4500, category: "카페" }] }, async (fx, probe) => {
    probe.take();
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: B }));
    const reads = txReads(probe);
    ok(savedOk(saved) && reads.length === 1 && reads[0].includes(`user_id=eq.${B}`) && reads[0].includes("limit=501"), `R-1 고치기의 읽기 = 고친 지출자의 같은 금액 기록 한 번 (${JSON.stringify(reads)})`);
    eq(ruleById(fx, R1).last_applied_month, MONTH, "R-1 다른 사람의 같은 금액 기록 500건이 있어도 고친 지출자의 기록으로 확인");
    const before = total(fx);
    await cronDaily(fx);
    eq(total(fx), before, "R-1 다음 실행이 B 의 커피를 또 넣지 않는다");
  });
  // 500건 경계: 고친 지출자의 같은 금액 기록이 500건(맞는 기록 포함)이면 확인하고, 501건이면 건너뛴다(예전처럼 반영 전 그대로 — 읽기는 한 번).
  for (const [others, expected] of [[499, MONTH], [500, "2026-11"]]) {
    await olderRuleScene({ rules: [{ ...coffee, user_id: B }], manual: [...snacks(A, others), { id: "m1", user_id: A, memo: "커피", raw_text: "커피 4500", amount: 4500, category: "카페" }] }, async (fx, probe) => {
      probe.take();
      const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: A }));
      const reads = txReads(probe);
      ok(savedOk(saved) && ruleById(fx, R1).user_id === A && reads.length === 1, `R-1 (준비) ${others + 1}건: 저장·읽기 한 번 (${saved.decoded} · ${reads.length})`);
      eq(ruleById(fx, R1).last_applied_month, expected, `R-1 고친 지출자의 같은 금액 기록 ${others + 1}건: ${expected === MONTH ? "확인" : "건너뜀"}`);
    });
  }
  // 이미 반영한 달(표식이 이번 달)은 고쳐도 기록을 읽지 않는다.
  await olderRuleScene({ rules: [{ ...coffee, user_id: B, last_applied_month: MONTH }], manual: [{ id: "m1", user_id: A, memo: "커피", raw_text: "커피 4500", amount: 4500, category: "카페" }] }, async (fx, probe) => {
    probe.take();
    const saved = await post(fx, "/admin/recurring/save", editForm(fx, R1, { user_id: A }));
    const reads = txReads(probe);
    ok(savedOk(saved) && ruleById(fx, R1).user_id === A && reads.length === 0, `R-1 이미 반영한 달의 고치기는 기록 읽기 0 (${JSON.stringify(reads)})`);
  });
  // P2(옛 길): /my/recurring/save 는 참여자를 읽어 고를 수 있음을 확인한 때만 지출자를 고치라고 한다 — 조회 전용이거나 참여자 읽기가 실패하면(503) 하나를 지우라는 안내.
  const viewerB = (fx) => { fx.db.household_members.find((item) => item.household_id === H && item.user_id === B).role = "viewer"; };
  for (const [label, options, code] of [["고를 수 있음", {}, "recurring_saved_other_recorded"], ["조회 전용", { members: viewerB }, "recurring_saved_other_recorded_keep"], ["참여자 읽기 실패", { failMembersAfterSave: true }, "recurring_saved_other_recorded_keep"]]) {
    await olderRuleScene({ manual: [{ id: "m1", user_id: B, memo: "월세", raw_text: "월세", amount: 650000 }], ...options }, async (fx) => {
      const saved = await post(fx, "/my/recurring/save", myForm());
      eq(msgOf(saved), code, `R-1 옛 길 ${label}: 저장 안내 (${saved.decoded})`);
      eq(fx.db.accountbook_recurring.length, 1, `R-1 옛 길 ${label}: 항목은 저장됨`);
    });
  }
  // P2(말일): 12월 31일(예약 실행이 12월 30일까지 처리)에 B 의 같은 기록이 있는 채 A 의 항목을 만들면 저장 직후 이번 달 몫이 들어간다 — 지출자를 고치라고 하지 않고
  // 두 기록 가운데 하나를 지우라고 알린다(두 길 같음).
  for (const path of ["/admin/recurring/save", "/my/recurring/save"]) {
    await olderRuleScene({ today: "2026-12-31", checked: "2026-12-30", manual: [{ id: "m1", user_id: B, memo: "월세", raw_text: "월세", amount: 650000 }] }, async (fx) => {
      const saved = await post(fx, path, myForm());
      eq(msgOf(saved), "recurring_saved_other_recorded_applied", `R-1 ${path} 말일: 이미 반영된 때의 안내 (${saved.decoded})`);
      eq(total(fx), 1300000, `R-1 ${path} 말일: (그대로) 저장 직후 들어간 이번 달 몫 + B 의 기록`);
      if (path === "/admin/recurring/save") {
        const landing = await page(fx, saved.location);
        ok(landing.html.includes("이번 달 몫은 바로 반영됐는데") && !landing.html.includes("그 기록과 같게 고쳐"), "R-1 말일: 정기 화면 알림");
      }
    });
  }
});

// ── Codex 재검토(12-13) 고침 검사 — K-1 ─────────────────────────────
const commandOf = (reply) => String(reply).match(/👉 ((?:@말해가계부 )?수정 01번 [^\n]+)/)?.[1] || "";
await section("K-1 Codex 재검토 — 안내의 명령을 꺼내 그대로 보내기", async () => {
  // P1·P2·V-5: 금액 단계 창이 끝난 뒤의 말마다, 안내에 실린 첫 명령을 꺼내 그대로 보낸다 — 원래 기록(01번 점심)의 금액만 바뀌고 내용·분류·결제수단과
  // 다른 기록(커피)은 그대로다. ‘4 천원’ 은 예전에 ‘수정 01번 4 천원’(4번 칸 = 내용을 ‘천원’ 으로)이었고 ‘2 원’ 은 분류가 ‘원’ 이 됐다. ‘9원’ 은 ‘금액 9’(다시 물음)였다.
  for (const [label, text, command, amount, again] of [
    ["‘4 천원’(앞 숫자가 칸 번호 꼴)", "4 천원", "수정 01번 금액 4000", 4000, true],
    ["‘2 원’(앞 숫자가 칸 번호 꼴)", "2 원", "수정 01번 금액 2원", 2, true],
    ["‘9원’(한 자리 금액)", "9원", "수정 01번 금액 9원", 9, true],
    ["‘20261213’(창 없이는 기록이 되지 않는 꼴)", "20261213", "수정 01번 금액 20261213", 20261213, false],
    ["40자 넘는 ‘금액 0…012345원’", `금액 ${"0".repeat(36)}12345원`, "수정 01번 금액 12345", 12345, false],
    ["‘1만 삼천원’", "1만 삼천원", "수정 01번 금액 13000", 13000, true],
  ]) for (const room of [true, false]) {
    const where = room ? "단톡방" : "1:1";
    const steps = await chat(`k1r2-${room ? "room" : "dm"}-${text.length}-${amount}`, [...START, [0, text, 301], [0, (done) => commandOf(done.at(-1).reply), 7]], { room });
    const lunchId = steps[0].addedIds[0], coffeeId = steps[1].addedIds[0];
    const expired = steps.at(-2), followed = steps.at(-1);
    const lunch0 = steps[3].rows.find((row) => row.id === lunchId), coffee0 = steps[3].rows.find((row) => row.id === coffeeId);
    ok(expired.reply.includes(EXPIRED_HEAD) && expired.added.length === 0 && expired.txWrites === 0, `K-1 ${where} ${label}: 5분 뒤 저장하지 않고 끝났다고 알림 (${expired.reply.slice(0, 60)})`);
    eq(commandOf(expired.reply), `${room ? "@말해가계부 " : ""}${command}`, `K-1 ${where} ${label}: 안내의 첫 명령`);
    eq(expired.reply.includes(AGAIN_LINE), again, `K-1 ${where} ${label}: ‘한 번 더 보내면 저장’ 줄`);
    const lunch = followed.rows.find((row) => row.id === lunchId), coffee = followed.rows.find((row) => row.id === coffeeId);
    ok(followed.added.length === 0 && followed.rows.length === steps[3].rows.length && lunch?.amount === amount && lunch.memo === lunch0?.memo && lunch.category === lunch0?.category && lunch.payment_method === lunch0?.payment_method && lunch.type === lunch0?.type, `K-1 ${where} ${label}: 그 명령을 보내면 01번의 금액만 ${amount}원 (${JSON.stringify({ lunch0, lunch, reply: followed.reply.slice(0, 80) })})`);
    ok(JSON.stringify(coffee) === JSON.stringify(coffee0), `K-1 ${where} ${label}: 다른 기록(커피)은 그대로`);
  }
  // 다시 보내기 줄이 있는 꼴은 같은 말을 한 번 더 보내면 새 기록 하나다(‘4 천원’ = 4,000원). 줄이 없는 꼴(‘20261213’)은 다시 보내도 기록이 되지 않는다.
  const resend = await chat("k1r2-resend", [...START, [0, "4 천원", 301], [0, "4 천원", 7]]);
  ok(JSON.stringify(resend.at(-1).added) === "[4000]", `K-1 ‘4 천원’ 을 한 번 더 보내면 4,000원 새 기록 (${JSON.stringify(resend.map((step) => step.added))})`);
  const dateLike = await chat("k1r2-date", [...START, [0, "20261213", 301], [0, "20261213", 7]]);
  ok(dateLike.at(-1).added.length === 0, `K-1 ‘20261213’ 은 다시 보내도 기록이 되지 않는다 — 그래서 그 줄을 싣지 않는다 (${dateLike.at(-1).reply.slice(0, 60)})`);
});

if (failures.length) {
  console.error(`FAIL: V22.9.169 기록 결함 넷 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.169 기록 결함 넷 — 가져오기 중복(결제수단·분류만 다른 같은 거래·기록ID)·휴대폰 홈 바로가기·정기 항목 지출자 맞추기·카톡 수정 금액 (${checks} checks)`);
