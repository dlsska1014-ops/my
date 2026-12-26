// 카톡 말 표의 실행부(V22.9.185 문장 표·대화 흐름 검사에서 옮김 — V22.9.186 이 같은 표를 쓴다). 표마다 1:1 과 단톡방에서 돌린다. 오프라인(픽스처 + app.fetch).
// 문장 표의 줄: ‘글 ⇒ [날짜(12-24 가 아닐 때)] 구분 금액 분류 ‘내용’ 결제수단’(여러 건은 ‘ ＋ ’) 또는 ‘글 ⇒ 물음: 답의 첫 줄’. 글 속의 \n 은 줄바꿈이고 # 줄은 갈래 이름이다.
// 장면 표: ‘■ 이름 | 먼저 보낸 기록; …’ 다음 줄마다 ‘말 ⇒ 바뀐 것 ‖ 답의 첫 줄 ‖ 관제 결과’. 바뀐 것은 ＋새 기록·－지운 기록·～고친 기록이고 없으면 ‘-’. 두 채널이 다르면 ‘1:1┃’·‘방┃’ 두 줄. ⏎ 는 줄바꿈.
//  {단추 n = 말}·{안내 n = 말}·{따옴표 n = 말} 은 바로 앞 답의 n번째 단추·보낼 말 줄·따옴표 속 말을 그대로 보내는 걸음이다. (30초 뒤)·(11분 뒤)·(다음 날) 은 시간만 보낸다.
import { fixture, withClock } from "./lib-audit-v22934.mjs";
import { resetIsolate, say, SEED, WAYS } from "./lib-save-guard-v229181.mjs";

export const TABLE_DAY = "2026-12-24";
export const tableLines = (table) => table.split("\n").filter(Boolean);
export const bareReply = (text) => String(text).replaceAll("@말해가계부 ", "");
// 답의 첫 줄 — V22.9.187 부터 단톡방 답에서는 약관 한 줄이 맨 앞 말풍선이라 그 줄은 건너뛴다(준비·참여 안내에 붙은 때는 그 안내가 첫 줄이다).
const TERMS_LINE = "말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.";
export const firstLine = (reply) => bareReply(String((reply.bubbles || []).find((bubble) => bubble !== TERMS_LINE) ?? reply.text).split("\n")[0]);
export const openSkill = (fx) => Object.assign(fx.env, { KAKAO_SKILL_SECRET: "validate-v229181-save-guard-secret", SKILL_RATE_LIMIT: "1000000", TRAFFIC_GUARD_LIMIT: "1000000" });
export async function quietly(work) {
  const keep = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  try { return await work(); } finally { Object.assign(console, keep); }
}

// 문장 표. cases = [글, 바람, 이름 뒤에 붙일 말].
export const sentenceCases = (table) => tableLines(table).filter((line) => !line.startsWith("#")).map((line) => { const at = line.indexOf(" ⇒ "); return [line.slice(0, at), line.slice(at + 3)]; });
export const sentenceRow = (row) => `${row.transaction_date === TABLE_DAY ? "" : `${row.transaction_date} `}${row.type === "income" ? "수입" : "지출"} ${Number(row.amount)} ${row.category} ‘${row.memo || ""}’${row.payment_method ? ` ${row.payment_method}` : ""}`;
export async function runSentences({ check, assert }, cases) {
  for (const [way, room] of WAYS) await withClock(TABLE_DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate();
    openSkill(fx);
    try {
      // 첫 기록과 ‘바로 열기’ 카드(하루 한 번)를 먼저 쓴 뒤의 상태에서 글마다 다시 시작한다.
      await say(fx, SEED, { room }); await say(fx, "도움말", { room });
      const settings = fx.db.accountbook_settings.map((row) => ({ ...row })), rows = fx.db.transactions.map((row) => ({ ...row })), ids = new Set(rows.map((row) => row.id)), kept = JSON.stringify(rows);
      for (const [text, want, note = ""] of cases) {
        resetIsolate();
        fx.db.accountbook_settings = settings.map((row) => ({ ...row })); fx.db.transactions = rows.map((row) => ({ ...row }));
        const reply = await say(fx, text.replace(/\\n/g, "\n"), { room });
        const saved = fx.db.transactions.filter((row) => !ids.has(row.id));
        if (!want.startsWith("물음: ✅")) check(() => assert(JSON.stringify(fx.db.transactions.filter((row) => ids.has(row.id))) === kept, "앞에 있던 기록이 바뀌었다"), `${way} ‘${text}’${note} 은 앞의 기록을 건드리지 않는다`);
        const got = saved.length ? saved.map(sentenceRow).join(" ＋ ") : `물음: ${firstLine(reply).replace(/ 이대로면 날짜가 틀리게 저장돼요\.$/, "")}`;
        check(() => assert(got === want, `${got} (바람 ${want})`), `${way} ‘${text}’${note}`);
        // 저장하지 않은 답에는 번호로 보이는 숫자를 되풀이하지 않는다(방의 다른 사람에게 다시 보이지 않게).
        if (/^물음: .+(?:번호|비번|운송장)[을를] 금액으로 읽어서/.test(got)) check(() => {
          const numbers = text.match(/\d{2,}/g) || [], shown = new Set(reply.text.match(/\d+/g) || []);
          assert(numbers.length > 0 && !numbers.some((digits) => shown.has(digits) || (digits.length > 3 && reply.text.includes(digits))), reply.text.slice(0, 160));
        }, `${way} ‘${text}’ 답에 번호가 없다`);
      }
    } finally { resetIsolate(); }
  })));
}

// 장면 표.
export function sceneList(table) {
  const scenes = [];
  for (const line of tableLines(table)) {
    if (line.startsWith("#")) continue;
    if (line.startsWith("■ ")) { const [name, seeds = ""] = line.slice(2).split(" | "); scenes.push({ name, seeds: seeds.split("; ").filter(Boolean), steps: [[], []] }); continue; }
    const only = line.match(/^(1:1|방)┃/), text = only ? line.slice(only[0].length) : line;
    if (!only || only[1] === "1:1") scenes.at(-1).steps[0].push(text);
    if (!only || only[1] === "방") scenes.at(-1).steps[1].push(text);
  }
  return scenes;
}
const sceneDay = (value) => value === TABLE_DAY ? "" : `${value.startsWith("2026-") ? value.slice(5) : value} `;
const sceneRow = (row) => `${sceneDay(row.transaction_date)}${row.type === "income" ? "수입 " : ""}${row.memo} ${row.amount} ${row.category}${row.payment_method ? ` ${row.payment_method}` : ""}`;
const COMMAND_LINE = /^(?:👉 |예: |예\) |(?=(?:(?:\d{4}년 )?\d{1,2}월 \d{1,2}일 |오늘 |지금 )?(?:수정|삭제|복구) \d{2}번))/;
export async function runScenes({ check, assert }, scenes) {
  const realNow = Date.now;
  for (const [index, [way, room]] of WAYS.entries()) for (const scene of scenes) await withClock(TABLE_DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate();
    openSkill(fx);
    let offset = 0;
    Date.now = () => realNow() + offset;
    try {
      const had = new Set(fx.db.transactions.map((row) => row.id));
      for (const seed of ["생수 910원", ...scene.seeds]) await say(fx, seed, { room });
      // 씨앗은 한 시간 전부터 1분 간격으로 적은 기록이다(‘방금’·지운 지 얼마나 됐는지를 진짜처럼 본다).
      fx.db.transactions.filter((row) => !had.has(row.id)).forEach((row, at) => { row.created_at = row.updated_at = new Date(realNow() - 3600e3 + at * 60e3).toISOString(); });
      const settings = (pattern) => fx.db.accountbook_settings.filter((row) => pattern.test(row.key)).map((row) => `${row.key.split(":")[0]}=${row.value}`).join();
      const state = () => ({ rows: new Map(fx.db.transactions.map((row) => [row.id, sceneRow(row)])), owner: new Map(fx.db.transactions.map((row) => [row.id, `${row.household_id} ${row.user_id}`])), budgets: new Map(fx.db.accountbook_budgets.map((row) => [`${row.month} ${row.category === "__total" ? "전체" : row.category}`, Number(row.amount)])),
        names: settings(/^member_aliases:/), settled: settings(/settle/), households: fx.db.households.length });
      let last = null;
      const known = new Set(fx.db.transactions.map((row) => row.id)); // 한 번이라도 있던 기록 — 되살린 기록은 만든 때를 그대로 지킨다(실제 DB 와 같다, V22.9.189)
      for (const step of scene.steps[index]) {
        const wait = step.match(/^\((\d+)(초|분) 뒤\)$/);
        if (wait) { offset += Number(wait[1]) * (wait[2] === "분" ? 60e3 : 1e3); continue; }
        if (step === "(다음 날)") { offset += 86400e3; globalThis.__AB_QA_FIXED_NOW_MS += 86400e3; continue; }
        const cut = step.indexOf(" ⇒ "), token = step.slice(0, cut).match(/^\{(단추|안내|따옴표) (\d+) = (.+)\}$/);
        let send = step.slice(0, cut).replaceAll(" ⏎ ", "\n");
        if (token) {
          const n = Number(token[2]) - 1, text = bareReply(last.text), button = last.buttons[n];
          send = (token[1] === "단추" ? button && (room ? button.label : button.say || button.label) : token[1] === "안내" ? text.split("\n").filter((line) => COMMAND_LINE.test(line))[n]?.replace(COMMAND_LINE, "") : [...text.matchAll(/‘([^’]+)’/g)][n]?.[1]) || "";
          check(() => assert(send === token[3], `보낼 말 ‘${send}’ (바람 ‘${token[3]}’)`), `${way} ${scene.name}: ${token[1]} ${token[2]}`);
        }
        const other = send.startsWith("B:"); // 두 번째 사람이 보낸 말
        if (other) send = send.slice(2);
        const before = state(), reply = await say(fx, send, { room, ...(other ? { user: "v185-other" } : {}) }), after = state(), changes = [], savedAt = new Date(Date.now()).toISOString(); // 한꺼번에 저장한 기록은 저장한 때가 같다(DB 의 now())
        last = reply;
        for (const [id, text] of before.rows) if (!after.rows.has(id)) changes.push(`－${text}`); else if (after.rows.get(id) !== text) changes.push(`～${text} → ${after.rows.get(id)}`);
        for (const [id, text] of after.rows) if (!before.rows.has(id)) { changes.push(`＋${text}`); if (!known.has(id)) fx.db.transactions.find((row) => row.id === id).created_at = savedAt; known.add(id); }
        for (const [id, who] of before.owner) if (after.owner.has(id) && after.owner.get(id) !== who) changes.push(`낸 사람·가계부 바뀜 ${after.rows.get(id)}`);
        for (const [key, amount] of after.budgets) if (before.budgets.get(key) !== amount) changes.push(`예산 ${key} ${amount}`);
        for (const key of before.budgets.keys()) if (!after.budgets.has(key)) changes.push(`예산 ${key} 없어짐`);
        if (after.names !== before.names) changes.push(`이름 바뀜 ${send}:${after.names.includes(send) ? "그대로" : "없음"}`);
        if (after.households !== before.households) changes.push("가계부 새로");
        if (after.settled !== before.settled) changes.push("정산 표시");
        const got = `${changes.join(" ＋ ") || "-"} ‖ ${firstLine(reply)} ‖ ${reply.nlu}${reply.status === 200 ? "" : ` ${reply.status}`}`;
        check(() => assert(got === step.slice(cut + 3), `${got} (바람 ${step.slice(cut + 3)})`), `${way} ${scene.name}: ‘${send}’`);
        if (room) check(() => assert(reply.buttons.every((button) => (button.say || button.label) === button.label && button.label.length <= 14), JSON.stringify(reply.buttons)), `${way} ${scene.name}: ‘${send}’ 답의 단추 이름 = 보낼 말(14자 안)`);
      }
    } finally { Date.now = realNow; resetIsolate(); }
  })));
}
