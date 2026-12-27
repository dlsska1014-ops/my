// Cloudflare Workers 운영 런타임(workerd)은 PBKDF2 반복 횟수가 100,000 을 넘는 deriveBits·deriveKey 를
// NotSupportedError 로 거절한다. Node 에는 이 상한이 없어 210,000 회 해시가 모든 검사를 통과했고 운영 가입만
// 실패했다(V22.9.35). 이 픽스처를 쓰는 검사 프로세스에도 같은 상한을 둔다.
import { createLifecycleContractModel } from "./lifecycle-fixture-v22961.mjs";
import { IDENTITY_LINKS_CHANGE_RPC_V229175, IDENTITY_LINKS_LOOKUP_RPC_V229175, IDENTITY_LINKS_SETTING_KEY, identityLinksRpcModel } from "./lib-identity-links-v229175.mjs";
export const WORKERS_PBKDF2_MAX_ITERATIONS = 100000;
(function installWorkersPbkdf2Cap() {
  const proto = globalThis.crypto?.subtle && Object.getPrototypeOf(globalThis.crypto.subtle);
  if (!proto || Object.prototype.hasOwnProperty.call(proto, "__abWorkersPbkdf2Cap")) return;
  for (const method of ["deriveBits", "deriveKey"]) {
    const original = proto[method];
    Object.defineProperty(proto, method, {
      configurable: true,
      writable: true,
      value: function cappedPbkdf2(algorithm, ...rest) {
        const name = String(algorithm?.name || algorithm || "").toUpperCase();
        const iterations = Number(algorithm?.iterations);
        if (name === "PBKDF2" && iterations > WORKERS_PBKDF2_MAX_ITERATIONS) {
          return Promise.reject(new DOMException(`Pbkdf2 failed: iteration counts above ${WORKERS_PBKDF2_MAX_ITERATIONS} are not supported (requested ${iterations}).`, "NotSupportedError"));
        }
        return original.call(this, algorithm, ...rest);
      },
    });
  }
  Object.defineProperty(proto, "__abWorkersPbkdf2Cap", { value: WORKERS_PBKDF2_MAX_ITERATIONS });
})();

const clone = (value) => JSON.parse(JSON.stringify(value));

// V22.9.154(Codex 재검토 — 본인 확인 줄 정리의 LIKE): like·ilike 의 값을 실제 PostgreSQL LIKE 뜻으로 읽는다(PostgREST 는 맨 바깥 필터의 * 를 % 로
// 바꿔 넘긴다). % 와 * = 아무 글자열(빈 글자열 포함), _ = 아무 한 글자, \ = 다음 글자를 글자 그대로(LIKE 의 기본 이스케이프 — \_ 는 밑줄, \% 는 퍼센트,
// \\ 는 역슬래시). 끝에 홀로 남은 \ 는 PostgreSQL 이 거절한다(22025 — ‘LIKE pattern must not end with escape character’) — 여기서도 400 으로 돌려준다.
// 예전에는 _ 를 글자 그대로 읽어, 운영에서 _ 가 아무 한 글자에 맞는 조건(‘room_reauth_…’ 가 ‘room-reauth-…’ 에도 맞음)을 검사가 잡지 못했다.
// 한 글자는 코드 포인트 하나다(u 깃발 — 데이터베이스 인코딩 UTF-8 에서 이모지 하나도 한 글자).
function wildcardRegex(pattern = "") {
  const text = Array.from(String(pattern));
  const literal = (ch) => ch.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  let source = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\") {
      if (i + 1 >= text.length) throw Object.assign(new Error("LIKE pattern must not end with escape character"), { postgrestSyntax: true, postgrestCode: "22025" });
      source += literal(text[i + 1]);
      i += 1;
    } else if (ch === "%" || ch === "*") source += "[\\s\\S]*";
    else if (ch === "_") source += "[\\s\\S]";
    else source += literal(ch);
  }
  return new RegExp(`^${source}$`, "u");
}

// V22.9.94 R-5: `or=(…)`·`and=(…)` 논리식을 실제 PostgREST 처럼 평가한다. 전에는 무조건 참이라(`return true`) 운영에서 한 번도 돌려 보지 않은
// 카카오 소유 조건(kakaoOwnerFilterV22979)과 정기 규칙 자리 조건(recurringCronAfterFilter)이 검사에서 항상 통과했다 — 문법이 틀려도, 남의 줄이 섞여도.
// 문법: 항목은 쉼표로 나누고(따옴표·괄호 안의 쉼표는 제외), 항목은 `칸.연산자.값`·`칸.not.연산자.값`·`and(…)`·`or(…)`·`not.and(…)`·`not.or(…)`.
// 논리식 안의 값은 큰따옴표로 감쌀 수 있고 `\"`·`\\` 만 이스케이프다(PostgREST pQuotedValue). 문법이 틀리면 실제 서버처럼 400 PGRST100 이다.
// 옛 동작이 꼭 필요한 검사는 `db.__permissive_logic_filters = true` 로 돌릴 수 있다(새 검사에서는 쓰지 않는다).
function splitPostgrestLogicItemsV22994(text = "") {
  const items = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quoted) {
      current += ch;
      if (ch === "\\" && index + 1 < text.length) { current += text[index + 1]; index += 1; }
      else if (ch === "\"") quoted = false;
      continue;
    }
    if (ch === "\"") { quoted = true; current += ch; continue; }
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (depth < 0) throw postgrestLogicSyntaxErrorV22994(`괄호가 맞지 않습니다: ${text}`);
    if (ch === "," && depth === 0) { items.push(current); current = ""; continue; }
    current += ch;
  }
  if (quoted || depth !== 0) throw postgrestLogicSyntaxErrorV22994(`따옴표나 괄호가 닫히지 않았습니다: ${text}`);
  items.push(current);
  return items;
}

function unquotePostgrestLogicValueV22994(value = "") {
  const text = String(value);
  if (text.length >= 2 && text.startsWith("\"") && text.endsWith("\"")) return text.slice(1, -1).replace(/\\(.)/g, "$1");
  return text;
}

function postgrestLogicSyntaxErrorV22994(detail) {
  return Object.assign(new Error(`"failed to parse logic tree" (${detail})`), { postgrestSyntax: true });
}

function matchesPostgrestLogicV22994(row, operator, expression) {
  const body = String(expression ?? "").trim();
  if (!body.startsWith("(") || !body.endsWith(")") || body.length < 3) throw postgrestLogicSyntaxErrorV22994(`${operator}=${body || "(빈 값)"}`);
  const items = splitPostgrestLogicItemsV22994(body.slice(1, -1));
  const results = items.map((item) => {
    let node = item.trim();
    if (!node) throw postgrestLogicSyntaxErrorV22994(`빈 항목: ${operator}=${body}`);
    let negate = false;
    if (/^not\.(and|or)\(/.test(node)) { negate = true; node = node.slice(4); }
    const nested = node.match(/^(and|or)\(([\s\S]*)\)$/);
    if (nested) return negate !== matchesPostgrestLogicV22994(row, nested[1], `(${nested[2]})`);
    const dot = node.indexOf(".");
    if (dot <= 0 || dot === node.length - 1) throw postgrestLogicSyntaxErrorV22994(`항목 꼴이 아닙니다: ${node}`);
    const column = node.slice(0, dot);
    let rest = node.slice(dot + 1);
    let negatedLeaf = false;
    if (rest.startsWith("not.")) { negatedLeaf = true; rest = rest.slice(4); }
    const operatorDot = rest.indexOf(".");
    if (operatorDot <= 0) throw postgrestLogicSyntaxErrorV22994(`연산자 뒤에 값이 없습니다: ${node}`);
    const leafOperator = rest.slice(0, operatorDot);
    const rawValue = rest.slice(operatorDot + 1);
    const value = leafOperator === "in" ? rawValue : unquotePostgrestLogicValueV22994(rawValue);
    return matchesFilter(row, column, `${negatedLeaf ? "not." : ""}${leafOperator}.${value}`);
  });
  return operator === "or" ? results.some(Boolean) : results.every(Boolean);
}

// V22.9.121: 고치기(PATCH)·지우기(DELETE)가 줄을 가리는 열쇠. 설정 표(accountbook_settings)는 운영처럼 key 가 기본 키다 — 예전에는 id·household_id·
// user_id 가 없는 설정 줄이 모두 같은 열쇠(undefined|undefined)가 되어, 설정 줄 하나를 지우거나 고치면 설정 표의 다른 줄도 함께 지워지거나 바뀌었다
// (V22.9.121 독립 검토 4차 반영 때 계정 잇기 검사 11b 가 찾음 — 운영 코드 결함 아님, 픽스처만).
function fixtureRowIdentityV229121(table, row) {
  if (row?.id) return row.id;
  if (table === "accountbook_settings") return `key:${row?.key}`;
  return `${row?.household_id}|${row?.user_id}`;
}

// V22.9.158 (Codex 처음 검토 P1-1·P1-2): 설정 줄의 수정 시각(운영 accountbook_settings.updated_at — 넣을 때 now(), 고칠 때마다 BEFORE UPDATE 트리거가 now())
// 흉내. 기존 검사가 줄 객체를 통째로 견주므로 줄 객체의 모양은 그대로 두고 키 → 버전을 따로 둔다. 줄 객체가 바뀌었거나(넣기·고치기는 새 객체로 바꾼다)
// 값이 바뀌었으면(검사가 값을 직접 바꿈) 다음에 볼 때 새 버전이다. 미리 넣어 둔 줄도 처음 볼 때 버전이 생긴다. select 에 updated_at 을 적은 설정 읽기에만
// 버전을 싣고, updated_at=eq.<값> 을 단 설정 PATCH 는 지금 버전이 그 값인 줄만 고친다(버전은 PostgREST 의 시각 꼴 — 2026-01-01T00:00:00.000001+00:00).
// 버전은 일련번호로 만든다(벽시계에 기대지 않는다).
// 검사가 updated_at 칸을 넣어 심은 줄(관리 기록처럼 그 시각을 화면에 그리는 줄)은 그 칸이 운영의 그 칸이다 — 그 값을 그대로 버전으로 돌려주고,
// 그 줄을 고치는 쓰기(버전 확인 고치기·병합 넣기·보통 고치기 — 운영에서는 모두 UPDATE)는 그 칸을 이전과 다른 새 값으로 바꾼다(트리거 흉내 — Codex 재검토
// 검사 코드 1: 예전에는 병합 넣기·보통 고치기가 그 칸을 그대로 두어, 지난 버전의 고치기가 그사이 저장된 값을 덮어썼다). 심은 값은 첫 고침 전까지만 쓴다.
const FIXTURE_SETTING_VERSIONS_V229158 = new WeakMap();
let fixtureSettingVersionSeqV229158 = 0;
function fixtureNextSettingVersionV229158() {
  fixtureSettingVersionSeqV229158 += 1;
  const n = fixtureSettingVersionSeqV229158;
  return `${new Date(Date.UTC(2026, 0, 1) + Math.floor(n / 1e6) * 1000).toISOString().slice(0, 19)}.${String(n % 1e6).padStart(6, "0")}+00:00`;
}
// 이미 있는 설정 줄을 고친 뒤(병합 넣기·보통 고치기): 그 줄에 updated_at 칸이 있었으면 새 버전으로 바꾼다. 칸이 없던 줄은 새 객체라 다음에 볼 때 새 버전이다.
function fixtureTouchSettingV229158(before, after) {
  if (before && typeof before.updated_at === "string" && before.updated_at && after) after.updated_at = fixtureNextSettingVersionV229158();
  return after;
}
function fixtureSettingVersionV229158(db, key) {
  let versions = FIXTURE_SETTING_VERSIONS_V229158.get(db);
  if (!versions) FIXTURE_SETTING_VERSIONS_V229158.set(db, versions = new Map());
  const wanted = String(key ?? "");
  const row = (db.accountbook_settings || []).find((item) => String(item?.key ?? "") === wanted);
  if (!row) {
    versions.delete(wanted);
    return null;
  }
  if (typeof row.updated_at === "string" && row.updated_at) return row.updated_at;
  const value = row.value ?? null;
  const known = versions.get(wanted);
  if (known && known.row === row && known.value === value) return known.version;
  const version = fixtureNextSettingVersionV229158();
  versions.set(wanted, { row, value, version });
  return version;
}

function matchesFilter(row, key, expression) {
  if (key === "or" || key === "and") return matchesFilter.permissiveLogic ? true : matchesPostgrestLogicV22994(row, key, expression);
  if (key === "not.or" || key === "not.and") return matchesFilter.permissiveLogic ? true : !matchesPostgrestLogicV22994(row, key.slice(4), expression);
  // URL.searchParams has already decoded the query once, as PostgREST receives it.
  const decoded = String(expression || "");
  const dot = decoded.indexOf(".");
  const operator = dot >= 0 ? decoded.slice(0, dot) : "eq";
  const expected = dot >= 0 ? decoded.slice(dot + 1) : decoded;
  const actual = String(row?.[key] ?? "");
  if (operator === "eq") return actual === expected;
  if (operator === "neq") return actual !== expected;
  const comparable = /^-?\d+(?:\.\d+)?$/.test(actual) && /^-?\d+(?:\.\d+)?$/.test(expected)
    ? [Number(actual), Number(expected)]
    : [actual, expected];
  if (operator === "gte") return comparable[0] >= comparable[1];
  if (operator === "gt") return comparable[0] > comparable[1];
  if (operator === "lte") return comparable[0] <= comparable[1];
  if (operator === "lt") return comparable[0] < comparable[1];
  if (operator === "like" || operator === "ilike") {
    // Ordinary PostgREST pSingleVal filters retain quotes literally. Quoted
    // operands are parsed separately only inside list/logic expressions.
    const regex = wildcardRegex(operator === "ilike" ? expected.toLowerCase() : expected);
    return regex.test(operator === "ilike" ? actual.toLowerCase() : actual);
  }
  if (operator === "in") {
    const values = expected.replace(/^\(|\)$/g, "").split(",").map((value) => value.replace(/^"|"$/g, ""));
    return values.includes(actual);
  }
  if (operator === "is") return expected === "null" ? row?.[key] == null || (Array.isArray(row?.[key]) && row[key].length === 0) : actual === expected;
  // V22.9.88 Y-6: not.<연산자>. SQL 처럼 값이 NULL 이면 not.like 등은 맞지 않는다(not.is.null 만 NULL 이 아닌 값에 맞는다).
  if (operator === "not") return expected.startsWith("is.") ? !matchesFilter(row, key, expected) : row?.[key] != null && !matchesFilter(row, key, expected);
  return true;
}

function filteredRows(db, table, url) {
  let rows = clone(db[table] || []);
  const embeddedIdentities = table === "users" && String(url.searchParams.get("select") || "").includes("accountbook_user_identities(");
  if (embeddedIdentities) rows = embedRelatedRows(db, rows, url.searchParams.get("select"), url);
  matchesFilter.permissiveLogic = Boolean(db.__permissive_logic_filters);
  const ignored = new Set(["select", "order", "limit", "offset", "on_conflict"]);
  for (const key of new Set(url.searchParams.keys())) {
    if (ignored.has(key)) continue;
    if (embeddedIdentities && key.startsWith("accountbook_user_identities.")) continue;
    const expressions = url.searchParams.getAll(key);
    rows = rows.filter((row) => expressions.every((expression) => matchesFilter(row, key, expression)));
  }
  const order = String(url.searchParams.get("order") || "");
  if (order) {
    const rules = order.split(",").map((rule) => rule.trim().split("."));
    rows.sort((a, b) => {
      for (const [key, direction] of rules) {
        const av = String(a?.[key] ?? "");
        const bv = String(b?.[key] ?? "");
        if (av === bv) continue;
        return (av < bv ? -1 : 1) * (direction === "desc" ? -1 : 1);
      }
      return 0;
    });
  }
  const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
  const limit = Math.min(Number(db.__max_rows || Infinity), table === "transactions" ? Number(db.__transaction_max_rows || Infinity) : Infinity, Math.max(0, Number(url.searchParams.get("limit") || rows.length || 0)));
  return rows.slice(offset, offset + (Number.isFinite(limit) ? limit : rows.length));
}

// V22.9.16: PostgREST 자원 포함(`select=...,households(id,name)`) 흉내. 다대일 외래키
// `<단수>_id` 로 상대 표의 한 행을 찾아 붙인다. 없으면 null — 실제 PostgREST 와 같다.
// 서버는 외래키가 없을 때 두 단계 조회로 돌아가므로, 픽스처의 `db.__embed_unsupported = true`
// 로 그 길도 검사할 수 있다(그때는 실제 PostgREST 처럼 400 을 돌려준다).
function embedRelatedRows(db, rows, select = "", url = null) {
  const embeds = [...String(select || "").matchAll(/([a-z_]+)\(([^)]*)\)/g)];
  if (!embeds.length) return rows;
  return rows.map((row) => {
    const out = { ...row };
    for (const [, table, columns] of embeds) {
      if (table === "accountbook_user_identities") {
        const wanted = columns.split(",").map(column => column.trim()).filter(Boolean);
        const filters = [...(url?.searchParams || [])].filter(([key]) => key.startsWith(`${table}.`));
        out[table] = (db[table] || []).filter(item => String(item.user_id) === String(row.id) && filters.every(([key, expression]) => matchesFilter(item, key.slice(table.length + 1), expression)))
          .map(item => Object.fromEntries(wanted.map(column => [column, item[column]])));
        continue;
      }
      if (table === "accountbook_user_security") {
        out[table] = (db[table] || []).filter(item => String(item.user_id) === String(row.id)).map(item => ({session_version:item.session_version}));
        continue;
      }
      const foreignKey = `${table.replace(/s$/, "")}_id`;
      const target = (db[table] || []).find((item) => String(item.id) === String(row[foreignKey] ?? "")) || null;
      const wanted = columns.split(",").map((column) => column.trim()).filter(Boolean);
      out[table] = target
        ? Object.fromEntries((wanted.length && !wanted.includes("*") ? wanted : Object.keys(target)).map((column) => [column, target[column]]))
        : null;
    }
    return out;
  });
}

// V22.9.33: 실제 PostgREST 는 select 에 적은 칸만 돌려준다. db.__honor_select = true 이면 픽스처도 그렇게 한다.
// 세 칸만 읽은 행으로 수정 폼을 그려 운영에서만 빈 폼이 되던 결함(감사 T1)을 검사가 잡도록 둔다. 기본은 꺼 둔다.
function projectSelectedColumns(rows, select = "") {
  const text = String(select || "").trim();
  if (!text) return rows;
  const columns = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) { columns.push(current.trim()); current = ""; } else current += ch;
  }
  if (current.trim()) columns.push(current.trim());
  if (columns.includes("*")) return rows;
  const pairs = columns.map((column) => {
    const name = column.replace(/\(.*$/s, "").trim();
    const [alias, source] = name.includes(":") ? name.split(":").map((part) => part.trim()) : [name, name];
    return [alias, source];
  }).filter(([alias]) => alias);
  // V22.9.173: JSON 칸의 값 하나(별명:칸->>이름) — 운영처럼 글로 돌려주고, 없으면 null 이다.
  const json = (row, source) => { const value = row[source.split("->>")[0]]?.[source.split("->>")[1]]; return value === undefined || value === null ? null : String(value); };
  return rows.map((row) => Object.fromEntries(pairs.filter(([, source]) => source.includes("->>") || source in row).map(([alias, source]) => [alias, source.includes("->>") ? json(row, source) : row[source]])));
}

function upsert(db, table, item, keys, sequence, statementAt = new Date().toISOString()) {
  const rows = db[table] || (db[table] = []);
  const index = rows.findIndex((row) => keys.every((key) => String(row?.[key] ?? "") === String(item?.[key] ?? "")));
  const existing = index >= 0 ? rows[index] : {};
  const saved = {
    ...existing,
    ...item,
    id: item.id || existing.id || `${table}-${sequence.value++}`,
    created_at: item.created_at || existing.created_at || statementAt,
  };
  if (index >= 0) rows[index] = saved;
  else rows.push(saved);
  return clone(saved);
}

function normalizedReceiptFingerprint(row = {}) {
  return String(row.raw_text || row.memo || "").trim().toLowerCase().replace(/\s+/g, "");
}

function transactionUniqueConflict(rows = [], item = {}) {
  if (item.source === "recurring_auto" && String(item.raw_text || "").trim()) {
    return rows.some((row) => row.source === "recurring_auto" && row.household_id === item.household_id && row.raw_text === item.raw_text);
  }
  if (["receipt_confirmed", "receipt"].includes(String(item.source || ""))) {
    const fingerprint = normalizedReceiptFingerprint(item);
    if (!fingerprint) return false;
    return rows.some((row) => ["receipt_confirmed", "receipt"].includes(String(row.source || ""))
      && row.household_id === item.household_id
      && row.transaction_date === item.transaction_date
      && Number(row.amount || 0) === Number(item.amount || 0)
      && normalizedReceiptFingerprint(row) === fingerprint);
  }
  return false;
}

// V22.9.119 O-1: 운영 DB 에만 있는 유니크 인덱스(2026-11-10 운영 스키마 덤프, 저장소 SQL 에는 없음)를 흉내 낸다. 기본은 꺼짐(인덱스를 지운 뒤의
// 목표 상태 = 지금까지 검사들의 동작)이고, db.__kakao_request_unique = true 일 때만 실제 PostgREST 처럼 409/23505 로 거절한다.
//   CREATE UNIQUE INDEX transactions_kakao_request_unique_idx ON public.transactions (household_id, source_user_key, transaction_date, type, amount, raw_text)
//   WHERE source = 'kakao_skill' AND source_user_key IS NOT NULL AND raw_text IS NOT NULL;
// 칸 값이 NULL 이면 실제 색인처럼 서로 다르게 본다(충돌 없음). 지우는 검토용 SQL: migrations/V22_9_119_DROP_KAKAO_REQUEST_UNIQUE_REVIEW_ONLY.sql.
const KAKAO_REQUEST_UNIQUE_INDEX_V229119 = "transactions_kakao_request_unique_idx";
function kakaoRequestUniqueKeyV229119(row = {}) {
  if (!row || row.source !== "kakao_skill" || row.source_user_key == null || row.raw_text == null) return null;
  if ([row.household_id, row.transaction_date, row.type, row.amount].some((value) => value == null)) return null;
  return JSON.stringify([String(row.household_id), String(row.source_user_key), String(row.transaction_date), String(row.type), Number(row.amount), String(row.raw_text)]);
}

function kakaoRequestUniqueResponseV229119(row = {}) {
  const values = [row.household_id, row.source_user_key, row.transaction_date, row.type, row.amount, row.raw_text].map((value) => String(value)).join(", ");
  return new Response(JSON.stringify({
    code: "23505",
    details: `Key (household_id, source_user_key, transaction_date, type, amount, raw_text)=(${values}) already exists.`,
    hint: null,
    message: `duplicate key value violates unique constraint "${KAKAO_REQUEST_UNIQUE_INDEX_V229119}"`,
  }), { status: 409, headers: { "content-type": "application/json" } });
}

// 한 문장(INSERT 하나·UPDATE 하나)이 끝난 뒤의 행들(finalRows)이 그 인덱스를 어기면 처음 걸린 행을 돌려준다. 바뀌지 않는 행(otherRows)과도 견준다.
// 실제 DB 처럼 문장 전체가 실패한다(일부만 저장되지 않는다).
function kakaoRequestUniqueViolationV229119(otherRows = [], finalRows = []) {
  const seen = new Set(otherRows.map(kakaoRequestUniqueKeyV229119).filter(Boolean));
  for (const row of finalRows) {
    const key = kakaoRequestUniqueKeyV229119(row);
    if (!key) continue;
    if (seen.has(key)) return row;
    seen.add(key);
  }
  return null;
}

async function signedSessionCookie(userId, secret) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const data = `${userId}|${expires}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
  return `ab_user=${encodeURIComponent(`${data}.${Buffer.from(signature).toString("base64url")}`)}`;
}

export async function createV2265QaFixture(options = {}) {
  // Each fixture represents a separate database; only requests within it share the optional-table cache.
  const previousCategoryAbsentUntil = globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL;
  globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL = 0;
  globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191?.clear?.(); // V22.9.191: 새 모의 DB 에는 앞 장면에서 본 번호의 기억이 없다
  const categoriesPresent = options.categoriesPresent ?? process.env.AB_QA_CATEGORIES_ABSENT !== "1";
  // V22.9.90: 운영의 지우는 DB 함수(v227·_if_v22988)는 accountbook_transaction_audit 에 지운 행 전체를 남긴다. 웹 삭제 되돌리기(/my/restore)가
  // 그 기록을 읽으므로 테스트 서버와 그 검사는 이 값을 켠다. 기본은 꺼짐이다(예전 검사의 fx.db 비교가 그대로다).
  const auditDeletes = options.auditDeletes === true;
  // V22.9.135: 운영의 고치는 길도 감사 기록을 남긴다 — 감사 RPC(accountbook_update_transaction_v227)는 action 'update'·행위자·고친 뒤의 행 전체를 쓰고,
  // transactions 의 updated_at 은 트리거(set_transactions_updated_at)가 고칠 때마다 바꾼다(조건부 저장의 감사 한 줄은 앱이 POST 로 쓴다 — 아래 일반 처리).
  // ‘방금’ 이 마지막 저장 뒤에 내가 고친 남의 기록을 알아보는 검사가 이 값을 켠다. 기본은 꺼짐이다(예전 검사의 fx.db 비교가 그대로다).
  const auditUpdates = options.auditUpdates === true;
  // V22.9.173: 운영의 이력 번호(bigint)는 늘어나기만 해 order=id.desc 가 차례를 정한다. 픽스처의 정렬은 글자로 하므로 자릿수를 맞춘다.
  const auditUpdateId = () => `audit-update-${String((db.accountbook_transaction_audit ||= []).length + 1).padStart(7, "0")}`;
  const createdAt = "2026-07-01T00:00:00.000Z";
  const db = {
    users: [
      { id: "user-bin", kakao_user_key: "kakao_login:2265", nickname: "Bin", created_at: createdAt },
      { id: "user-wifi", kakao_user_key: "kakao_login:2266", nickname: "WIFI♥", created_at: createdAt },
    ],
    households: [
      { id: "house-home", name: "우리집 생활비", invite_code: "HOME2265", created_at: createdAt },
      { id: "house-trip", name: "7월 제주여행", invite_code: "TRIP2265", created_at: createdAt },
    ],
    household_members: [
      { household_id: "house-home", user_id: "user-bin", role: "owner", created_at: createdAt },
      { household_id: "house-home", user_id: "user-wifi", role: "member", created_at: "2026-07-02T00:00:00.000Z" },
      { household_id: "house-trip", user_id: "user-bin", role: "owner", created_at: "2026-07-03T00:00:00.000Z" },
    ],
    transactions: [
      { id: "tx-income-1", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-01", type: "income", amount: 3200000, category: "급여", memo: "7월 월급", payment_method: "급여통장", source: "web", raw_text: "월급 320만원" },
      { id: "tx-income-2", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-05", type: "income", amount: 180000, category: "부수입", memo: "중고판매", payment_method: "카카오뱅크", source: "kakao", raw_text: "당근 18만원 입금" },
      { id: "tx-expense-1", household_id: "house-home", user_id: "user-wifi", transaction_date: "2026-07-04", type: "expense", amount: 148000, category: "식비", memo: "주말 장보기", payment_method: "국민카드", source: "kakao", raw_text: "마트 148000 국민카드" },
      { id: "tx-expense-2", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-07", type: "expense", amount: 72000, category: "교통", memo: "주유", payment_method: "현대카드", source: "web", raw_text: "주유 72000 현대카드" },
      { id: "tx-expense-3", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-09", type: "expense", amount: 28600, category: "카페/간식", memo: "가족 카페", payment_method: "카카오페이", source: "kakao", raw_text: "카페 28600 카카오페이" },
      { id: "tx-trip-1", household_id: "house-trip", user_id: "user-bin", transaction_date: "2026-07-12", type: "expense", amount: 215000, category: "여행", memo: "숙소 예약", payment_method: "국민카드", source: "web", raw_text: "숙소 215000" },
    ],
    accountbook_budgets: [
      { id: "budget-income-1", household_id: "house-home", month: "2026-07", category: "__income:급여", amount: 3200000, created_at: createdAt },
      { id: "budget-income-2", household_id: "house-home", month: "2026-07", category: "__income:부수입", amount: 300000, created_at: createdAt },
      { id: "budget-food", household_id: "house-home", month: "2026-07", category: "식비", amount: 800000, created_at: createdAt },
      { id: "budget-traffic", household_id: "house-home", month: "2026-07", category: "교통", amount: 250000, created_at: createdAt },
      { id: "budget-cafe", household_id: "house-home", month: "2026-07", category: "카페/간식", amount: 180000, created_at: createdAt },
      { id: "budget-legacy-total", household_id: "house-home", month: "2026-07", category: "__total", amount: 2500000, created_at: createdAt },
    ],
    accountbook_categories: [],
    accountbook_recurring: [
      { id: "recurring-rent", household_id: "house-home", type: "expense", amount: 650000, category: "주거/관리", memo: "월세", payment_method: "계좌이체", day_of_month: 5, user_id: "user-bin", is_active: true, last_applied_month: "2026-06", created_at: createdAt },
    ],
    accountbook_settings: [
      { id: "setting-alias", key: "member_aliases:house-home", value: JSON.stringify({ "user-bin": "Bin", "user-wifi": "WIFI♥" }), created_at: createdAt },
      { id: "setting-payment", key: "payment_assets:house-home", value: JSON.stringify([{ id: "asset-1", name: "국민카드", kind: "credit_card", balance: 0 }, { id: "asset-2", name: "급여통장", kind: "bank_account", balance: 5200000 }]), created_at: createdAt },
      { id: "setting-reserve", key: "reserve_plans:house-home", value: JSON.stringify([{ id: "reserve-1", name: "자동차보험", amount: 1200000, due_months: [8], recurrence: "annual" }]), created_at: createdAt },
      // V22.9.137 U-13: 홈 구성을 저장하지 않은 사람의 홈은 리포트 카드 넷을 끈 것이 기본이다. homeReports: true 는 두 구성원이 ‘홈 구성’ 에서 네 장을
      // 모두 켠 채 저장한 가계부다(옛 검사가 지키던 리포트 카드 내용을 그대로 보는 길). 기본은 꺼짐 — 저장한 값이 없다.
      ...(options.homeReports === true ? ["user-bin", "user-wifi"].map((user) => ({ id: `setting-home-layout-${user}`, key: `home-layout:v1:house-home:${user}`, value: JSON.stringify({ reports: { order: ["where", "pace", "budget", "reserve"], hidden: [] } }), created_at: createdAt })) : []),
    ],
    accountbook_meme_cards: [],
    accountbook_user_identities: [],
    accountbook_user_security: [],
    accountbook_operation_locks: [],
    nlu_failure_samples: [],
    nlu_intent_metrics_hourly: [],
  };
  const sequence = { value: 1 };
  const lifecycle = createLifecycleContractModel(db, upsert, sequence);
  db.__operation_rpc_available = true;
  db.__rpc_calls = [];
  db.__settings_write_count = 0;
  db.__operation_claim_count = 0;
  db.__operation_release_count = 0;
  const originalFetch = globalThis.fetch;
  // V22.9.94 R-5: 논리식 문법 오류는 실제 PostgREST 처럼 400 PGRST100 으로 돌려준다(검사 프로세스가 죽지 않고, 앱의 4xx 처리 경로가 돈다).
  globalThis.fetch = async (input, init = {}) => {
    try {
      return await mockSupabaseFetchV22994(input, init);
    } catch (error) {
      if (!error?.postgrestSyntax) throw error;
      return new Response(JSON.stringify({ code: error.postgrestCode || "PGRST100", details: null, hint: null, message: error.message }), { status: 400, headers: { "content-type": "application/json" } });
    }
  };
  const mockSupabaseFetchV22994 = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    // V22.9.188: 외화 한 줄의 환율은 검사에서 받으러 나가지 않는다(받지 못한 때의 답이 된다 — 환율이 있는 장면은 검사가 이 위에서 가짜 값을 준다).
    if (url.hostname === "api.frankfurter.dev") return new Response("", { status: 503 });
    if (url.hostname !== "mock.supabase.co") return originalFetch(input, init);
    const method = String(init.method || "GET").toUpperCase();
    const data = init.body ? JSON.parse(String(init.body)) : null;
    const rpcMatch = url.pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/);
    if (rpcMatch) {
      const rpcName = rpcMatch[1];
      // 운영 함수와 같은 칸(V22_9_88_UNDO_DELETE_IF_UNCHANGED_APPLY_REVIEW_ONLY.sql 의 INSERT): 행위자 종류는 비면 'user', 30자까지.
      const auditDelete = (row) => {
        if (!auditDeletes) return;
        (db.accountbook_transaction_audit ||= []).push({
          id: `audit-delete-${db.accountbook_transaction_audit.length + 1}`, transaction_id: row.id, household_id: row.household_id,
          actor_user_id: data?.p_actor_user_id ?? null, actor_kind: String(data?.p_actor_kind ?? "user").slice(0, 30), action: "delete",
          before_value: clone(row), after_value: null, created_at: new Date().toISOString(),
        });
      };
      db.__rpc_calls.push({ name: rpcName, data: clone(data || {}) });
      if (typeof db.__before_rpc === "function") await db.__before_rpc(rpcName, clone(data || {}));
      if (db.__operation_rpc_available === false || (db.__missing_rpcs || []).includes(rpcName)) {
        return new Response(JSON.stringify({ code: "PGRST202", message: "Could not find the function in the schema cache" }), { status: 404, headers: { "content-type": "application/json" } });
      }
      if (["accountbook_import_source_v22960", "accountbook_commit_import_v22960", "accountbook_purge_household_v22960"].includes(rpcName)) return lifecycle.rpc(rpcName, data || {});
      if (lifecycle.installed() && ["accountbook_import_transactions_v227", "accountbook_purge_household_v227"].includes(rpcName)) return Response.json({ code: "P0001", message: "legacy_contract_upgrade_required" }, { status: 400 });
      // Opt-in model of the pre-upgrade function for explicit historical cases.
      if (rpcName === "accountbook_import_transactions_v227" && db.__import_rpc_available === true) {
        const rows = data?.p_rows;
        const householdId = String(data?.p_household_id || "");
        const error = !Array.isArray(rows) ? "rows_must_be_array"
          : rows.length < 1 || rows.length > 1000 ? "invalid_import_size"
          : rows.find(item => String(item.household_id) !== householdId) ? "import_household_scope_mismatch"
          : rows.find(item => !db.household_members.some(member => member.household_id === householdId && member.user_id === item.user_id && !["blocked", "pending"].includes(member.role))) ? "import_spender_not_member"
          : rows.find(item => !(Number(item.amount) > 0)) ? "invalid_import_amount"
          : rows.find(item => !["income", "expense"].includes(item.type)) ? "invalid_import_type" : "";
        // Validate the complete batch before mutation, matching the SQL transaction.
        if (error) return new Response(JSON.stringify({ code: "P0001", message: error }), { status: 400, headers: { "content-type": "application/json" } });
        let inserted = 0;
        let duplicates = 0;
        for (const item of rows) {
          if (db.transactions.some(row => row.id === item.id)) { duplicates++; continue; }
          upsert(db, "transactions", { ...clone(item), source: "my_import" }, ["id"], sequence);
          inserted++;
        }
        return new Response(JSON.stringify({ inserted, duplicates }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_auth_attempt") {
        if (db.__enforce_auth_rate) {
          db.__auth_attempts ||= new Map();
          const attempts = data.p_success ? 0 : Number(db.__auth_attempts.get(data.p_key) || 0)+1;
          db.__auth_attempts.set(data.p_key,attempts);
          return new Response(JSON.stringify({allowed:attempts<=Number(data.p_limit),attempts,blocked_until:null}), {headers:{"content-type":"application/json"}});
        }
        return new Response(JSON.stringify({ allowed: true, attempts: data?.p_success ? 0 : 1, blocked_until: null }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_set_local_identity_v227" && db.__operation_rpc_available !== false) {
        if (!db.users.some(row=>row.id===data.p_user_id) || String(data.p_credential_hash || "").length < 20 || String(data.p_credential_salt || "").length < 16 || Number(data.p_credential_iterations) < 100000) return new Response(JSON.stringify({message:"invalid_credential"}),{status:400});
        const subject=String(data.p_login_name).normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
        if (db.accountbook_user_identities.some(row=>row.provider==="local"&&row.provider_subject===subject&&row.user_id!==data.p_user_id)) return new Response(JSON.stringify({message:"login_name_in_use"}),{status:400});
        const index=db.accountbook_user_identities.findIndex(row=>row.provider==="local"&&row.user_id===data.p_user_id);
        const identity={user_id:data.p_user_id,provider:"local",provider_subject:subject,login_name:data.p_login_name,credential_hash:data.p_credential_hash,credential_salt:data.p_credential_salt,credential_iterations:data.p_credential_iterations,credential_version:2};
        if(index>=0) db.accountbook_user_identities[index]=identity;else db.accountbook_user_identities.push(identity);
        const security=db.accountbook_user_security.find(row=>row.user_id===data.p_user_id);
        const version=Number(security?.session_version||1)+(data.p_revoke_sessions?1:0);
        upsert(db,"accountbook_user_security",{user_id:data.p_user_id,session_version:version,password_changed_at:new Date().toISOString()},["user_id"],sequence);
        return new Response(JSON.stringify({saved:true,session_version:version,login_name:data.p_login_name}),{headers:{"content-type":"application/json"}});
      }
      if (rpcName === "accountbook_create_local_user_v227") {
        if (db.__create_local_user_error) {
          const simulated = db.__create_local_user_error;
          return new Response(JSON.stringify({ code: simulated.code || "PGRST202", message: simulated.message || "simulated account creation failure" }), { status: Number(simulated.status || 404), headers: { "content-type": "application/json" } });
        }
        const loginName = String(data?.p_login_name || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
        const nickname = String(data?.p_nickname || "").trim();
        if (loginName.length < 2 || loginName.length > 80) {
          return new Response(JSON.stringify({ code: "P0001", message: "invalid_login_name" }), { status: 400, headers: { "content-type": "application/json" } });
        }
        if (db.accountbook_user_identities.some((item) => item.provider === "local" && item.provider_subject === loginName)) {
          return new Response(JSON.stringify({ code: "P0001", message: "login_name_in_use" }), { status: 400, headers: { "content-type": "application/json" } });
        }
        if (String(data?.p_credential_hash || "").length < 20 || String(data?.p_credential_salt || "").length < 16 || Number(data?.p_credential_iterations || 0) < 100000) {
          return new Response(JSON.stringify({ code: "P0001", message: "invalid_credential" }), { status: 400, headers: { "content-type": "application/json" } });
        }
        const user = upsert(db, "users", { kakao_user_key: `local_account:qa-${sequence.value}`, nickname: nickname || loginName }, ["kakao_user_key"], sequence);
        upsert(db, "accountbook_user_identities", {
          user_id: user.id,
          provider: "local",
          provider_subject: loginName,
          login_name: String(data?.p_login_name || "").slice(0, 80),
          credential_hash: String(data?.p_credential_hash || ""),
          credential_salt: String(data?.p_credential_salt || ""),
          credential_iterations: Number(data?.p_credential_iterations || 0),
          credential_version: 2,
        }, ["provider", "user_id"], sequence);
        upsert(db, "accountbook_user_security", { user_id: user.id, session_version: 1, password_changed_at: new Date().toISOString() }, ["user_id"], sequence);
        return new Response(JSON.stringify({ id: user.id, kakao_user_key: user.kakao_user_key, nickname: user.nickname }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_claim_operation") {
        db.__operation_claim_count += 1;
        if (db.__fail_next_operation_claim) {
          db.__fail_next_operation_claim = false;
          return new Response(JSON.stringify({ code: "QA_OPERATION_CLAIM_FAILED", message: "simulated operation claim failure" }), { status: 503, headers: { "content-type": "application/json" } });
        }
        const now = Date.now();
        const key = String(data?.p_key || "").slice(0, 180);
        const owner = String(data?.p_owner || "").slice(0, 180);
        const seconds = Math.max(15, Math.min(3600, Number(data?.p_lease_seconds || 600)));
        let row = db.accountbook_operation_locks.find((item) => item.operation_key === key);
        if (!row) {
          row = { operation_key: key, owner, locked_until: new Date(now + seconds * 1000).toISOString(), updated_at: new Date(now).toISOString() };
          db.accountbook_operation_locks.push(row);
        } else if (Date.parse(row.locked_until) <= now || row.owner === owner) {
          Object.assign(row, { owner, locked_until: new Date(now + seconds * 1000).toISOString(), updated_at: new Date(now).toISOString() });
        }
        return new Response(JSON.stringify({ acquired: row.owner === owner && Date.parse(row.locked_until) > now, operation_key: key, owner: row.owner, locked_until: row.locked_until }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_release_operation") {
        db.__operation_release_count += 1;
        if (db.__fail_next_operation_release) {
          db.__fail_next_operation_release = false;
          return new Response(JSON.stringify({ code: "QA_OPERATION_RELEASE_FAILED", message: "simulated operation release failure" }), { status: 503, headers: { "content-type": "application/json" } });
        }
        const row = db.accountbook_operation_locks.find((item) => item.operation_key === String(data?.p_key || "") && item.owner === String(data?.p_owner || ""));
        if (row) row.locked_until = new Date().toISOString();
        return new Response(JSON.stringify({ released: !!row }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_mutate_payment_assets_v2271") {
        const key = `payment_assets:${String(data?.p_household_id || "")}`;
        const setting = db.accountbook_settings.find((item) => item.key === key);
        let assets = [];
        try { assets = JSON.parse(setting?.value || "[]"); } catch (_) { assets = []; }
        const action = String(data?.p_action || "");
        const asset = data?.p_asset && typeof data.p_asset === "object" ? clone(data.p_asset) : {};
        const assetId = String(data?.p_asset_id || asset.id || "");
        if (action === "create") assets = assets.filter((item) => String(item.id) !== String(asset.id)).concat([asset]);
        else if (action === "update") assets = assets.map((item) => String(item.id) === assetId ? asset : item);
        else if (action === "delete") assets = assets.filter((item) => String(item.id) !== assetId);
        else return new Response(JSON.stringify({ code: "QA_ASSET_ACTION_INVALID", message: "asset_action_invalid" }), { status: 400, headers: { "content-type": "application/json" } });
        upsert(db, "accountbook_settings", { key, value: JSON.stringify(assets) }, ["key"], sequence);
        return new Response(JSON.stringify(assets), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_apply_recurring_v227") {
        const householdId = String(data?.p_household_id || "");
        const month = String(data?.p_month || "");
        if (!/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(month)) return new Response(JSON.stringify({ code: "P0001", message: "invalid_month" }), { status: 400 });
        const rules = db.accountbook_recurring.filter((item) => item.household_id === householdId && item.is_active !== false && String(item.last_applied_month || "") !== month);
        if (rules.some((rule) => !rule.user_id || !db.household_members.some((member) => member.household_id === householdId && member.user_id === rule.user_id && !["blocked", "pending"].includes(member.role)))) return new Response(JSON.stringify({ code: "P0001", message: "recurring_spender_required" }), { status: 400 });
        const [year, monthNumber] = month.split("-").map(Number);
        const monthLastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
        let inserted = 0;
        for (const rule of rules) {
          const day = Math.min(monthLastDay, Math.max(1, Number(rule.day_of_month ?? 1)));
          const date = month + "-" + String(day).padStart(2, "0");
          const rawText = "recurring:" + rule.id + ":" + month;
          const type = rule.type === "income" ? "income" : "expense";
          const duplicate = db.transactions.some((tx) => tx.household_id === householdId && tx.source === "recurring_auto" && (tx.raw_text === rawText || (tx.transaction_date === date && tx.type === type && Number(tx.amount) === Number(rule.amount) && tx.memo === rule.memo && tx.category === rule.category)));
          if (!duplicate) {
            upsert(db, "transactions", { household_id: householdId, user_id: rule.user_id, type, amount: rule.amount, category: rule.category, memo: rule.memo, payment_method: rule.payment_method, transaction_date: date, source: "recurring_auto", raw_text: rawText }, ["id"], sequence);
            inserted += 1;
          }
        }
        for (const rule of rules) rule.last_applied_month = month;
        return new Response(JSON.stringify({ inserted, skipped: rules.length - inserted }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_replace_budget_plan_v227") {
        const householdId = String(data?.p_household_id || "");
        const month = String(data?.p_month || "");
        const rows = Array.isArray(data?.p_rows) ? data.p_rows : [];
        db.accountbook_budgets = db.accountbook_budgets.filter((item) => !(item.household_id === householdId && item.month === month));
        for (const item of rows) {
          const category = String(item?.category || "").trim().slice(0, 80);
          const amount = Math.max(0, Math.round(Number(item?.amount || 0)));
          if (!category || !amount) continue;
          upsert(db, "accountbook_budgets", { household_id: householdId, month, category, amount }, ["household_id", "month", "category"], sequence);
        }
        const settingsKey = `budgets:${householdId}:${month}`;
        db.accountbook_settings = db.accountbook_settings.filter((item) => item.key !== settingsKey);
        return new Response(JSON.stringify({ saved: rows.length }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_leave_household_v227") {
        const householdId = String(data?.p_household_id || "");
        const userId = String(data?.p_user_id || "");
        const membership = db.household_members.find((item) => item.household_id === householdId && item.user_id === userId);
        if (!membership) return new Response(JSON.stringify({ left: false }), { status: 200, headers: { "content-type": "application/json" } });
        if (membership.role === "owner") return new Response(JSON.stringify({ code: "P0001", message: "household_owner_cannot_leave" }), { status: 400, headers: { "content-type": "application/json" } });
        db.household_members = db.household_members.filter((item) => !(item.household_id === householdId && item.user_id === userId));
        return new Response(JSON.stringify({ left: true, household_id: householdId, user_id: userId }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_purge_household_v227") {
        const householdId = String(data?.p_household_id || "");
        const household = db.households.find((item) => item.id === householdId);
        if (!household) return new Response(JSON.stringify({ deleted: false }), { status: 200, headers: { "content-type": "application/json" } });
        const memberIds = db.household_members.filter(item => item.household_id === householdId).map(item => String(item.user_id));
        db.households = db.households.filter((item) => item.id !== householdId);
        for (const table of ["household_members", "transactions", "accountbook_budgets", "accountbook_categories", "accountbook_recurring", "accountbook_meme_cards", "accountbook_transaction_audit"]) {
          db[table] = (db[table] || []).filter((item) => item.household_id !== householdId);
        }
        // Match 02_APPLY_HOUSEHOLD_PURGE_V22_8_71.sql's explicit keys/prefixes. An
        // arbitrary household-id substring must not delete durable lifecycle metadata.
        const exactKeys = new Set(["custom_categories", "category_keywords", "payment_assets", "asset_history", "reserve_plans", "member_aliases", "transaction_edit_history", "settlement_history", "free_report_preference", "report_challenge", "goals:v5"].map(prefix => `${prefix}:${householdId}`));
        const prefixes = ["budgets", "favorites:v5", "free_report_snapshot", "kakao_edit_v2254"].map(prefix => `${prefix}:${householdId}:`);
        db.accountbook_settings = db.accountbook_settings.filter(item => {
          const key = String(item.key || "");
          return !exactKeys.has(key) && !prefixes.some(prefix => key.startsWith(prefix)) &&
            !(key.startsWith("kakao_cta_v215:") && key.includes(`:${householdId}:`)) &&
            !(key.startsWith("kakao_selected_household_v2251:") && String(item.value || "").trim() === householdId) &&
            !memberIds.some(id => key.startsWith(`kakao_flow_v215:${id}:`));
        });
        return new Response(JSON.stringify({ deleted: true, household_id: householdId }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_update_transaction_v227") {
        const transactionId = String(data?.p_transaction_id || "");
        const householdId = String(data?.p_household_id || "");
        const patch = data?.p_patch && typeof data.p_patch === "object" ? data.p_patch : {};
        const row = db.transactions.find((item) => String(item.id) === transactionId && String(item.household_id) === householdId);
        if (!row) return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
        // V22.9.119 O-1: 함수 안의 UPDATE 도 같은 유니크 인덱스에 걸린다(켰을 때만). PostgREST 는 함수 호출의 23505 도 409 로 돌려준다.
        if (db.__kakao_request_unique === true) {
          const clash = kakaoRequestUniqueViolationV229119(db.transactions.filter((item) => item !== row), [{ ...row, ...patch }]);
          if (clash) return kakaoRequestUniqueResponseV229119(clash);
        }
        const before = clone(row);
        Object.assign(row, patch);
        if (auditUpdates) {
          row.updated_at = new Date().toISOString();
          (db.accountbook_transaction_audit ||= []).push({
            id: auditUpdateId(), transaction_id: row.id, household_id: row.household_id,
            actor_user_id: data?.p_actor_user_id ?? null, actor_kind: String(data?.p_actor_kind ?? "user").slice(0, 30), action: "update",
            before_value: before, after_value: clone(row), created_at: new Date().toISOString(),
          });
        }
        return new Response(JSON.stringify([clone(row)]), { status: 200, headers: { "content-type": "application/json" } });
      }
      // V22.9.173: 운영 함수(accountbook_bulk_transactions_v227)와 같은 규칙·같은 예외 이름 — 1~500건, 그 가계부에서 찾은 수가 보낸 수와 다르면(겹친 번호 포함)
      // 하나도 바꾸지 않는다. 한 트랜잭션이라 지출자가 지금 구성원이 아니어도(blocked·pending 포함) 모두 그대로다. 감사 줄은 한 건 고치기와 같은 값이다.
      if (rpcName === "accountbook_bulk_transactions_v227") {
        const raise = (message) => new Response(JSON.stringify({ code: "P0001", message }), { status: 400, headers: { "content-type": "application/json" } });
        const ids = (Array.isArray(data?.p_transaction_ids) ? data.p_transaction_ids : []).map(String);
        const householdId = String(data?.p_household_id || "");
        const patch = data?.p_patch && typeof data.p_patch === "object" ? data.p_patch : {};
        const deleting = data?.p_delete === true;
        if (ids.length < 1 || ids.length > 500) return raise("invalid_bulk_size");
        const rows = db.transactions.filter((row) => String(row.household_id) === householdId && ids.includes(String(row.id)));
        if (rows.length !== ids.length) return raise("bulk_household_scope_mismatch");
        if (!deleting && "user_id" in patch && !db.household_members.some((member) => String(member.household_id) === householdId && String(member.user_id) === String(patch.user_id) && !["blocked", "pending"].includes(String(member.role)))) return raise("spender_not_household_member");
        if (deleting) {
          rows.forEach(auditDelete);
          db.transactions = db.transactions.filter((row) => !rows.includes(row));
        } else for (const row of rows) {
          const before = clone(row);
          Object.assign(row, patch);
          if (auditUpdates) {
            row.updated_at = new Date().toISOString();
            (db.accountbook_transaction_audit ||= []).push({
              id: auditUpdateId(), transaction_id: row.id, household_id: row.household_id,
              actor_user_id: data?.p_actor_user_id ?? null, actor_kind: String(data?.p_actor_kind ?? "user").slice(0, 30), action: "update",
              before_value: before, after_value: clone(row), created_at: new Date().toISOString(),
            });
          }
        }
        return new Response(JSON.stringify({ processed: ids.length, deleted: deleting }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (rpcName === "accountbook_delete_transaction_v227") {
        const transactionId = String(data?.p_transaction_id || "");
        const householdId = String(data?.p_household_id || "");
        const row = db.transactions.find((item) => String(item.id) === transactionId && String(item.household_id) === householdId);
        if (!row) return new Response(JSON.stringify({ code: "P0001", message: "transaction_not_found" }), { status: 400, headers: { "content-type": "application/json" } });
        auditDelete(row);
        db.transactions = db.transactions.filter((item) => String(item.id) !== transactionId);
        return new Response(JSON.stringify({ deleted: true, id: transactionId }), { status: 200, headers: { "content-type": "application/json" } });
      }
      // V22.9.88 Y-2: migrations/V22_9_88_UNDO_DELETE_IF_UNCHANGED_APPLY_REVIEW_ONLY.sql 과 같은 판정. 행을 잠근 뒤 일곱 칸을 견주고 같을 때만 지운다.
      if (rpcName === "accountbook_delete_transaction_if_v22988") {
        const transactionId = String(data?.p_transaction_id || "");
        const householdId = String(data?.p_household_id || "");
        const expected = data?.p_expected;
        if (!expected || typeof expected !== "object" || Array.isArray(expected)) return new Response(JSON.stringify({ code: "P0001", message: "expected_row_required" }), { status: 400, headers: { "content-type": "application/json" } });
        const row = db.transactions.find((item) => String(item.id) === transactionId && String(item.household_id) === householdId);
        if (!row) return new Response(JSON.stringify({ code: "P0001", message: "transaction_not_found" }), { status: 400, headers: { "content-type": "application/json" } });
        const text = (value) => String(value ?? "");
        const same = text(row.type) === text(expected.type) && Number(row.amount) === Number(expected.amount) && text(row.transaction_date) === text(expected.transaction_date)
          && ["category", "memo", "payment_method"].every((key) => text(row[key]) === text(expected[key])) && (row.user_id ?? null) === (expected.user_id ?? null);
        if (!same) return new Response(JSON.stringify({ deleted: false, changed: true, id: transactionId }), { status: 200, headers: { "content-type": "application/json" } });
        auditDelete(row);
        db.transactions = db.transactions.filter((item) => String(item.id) !== transactionId);
        return new Response(JSON.stringify({ deleted: true, id: transactionId }), { status: 200, headers: { "content-type": "application/json" } });
      }
      // V22.9.175 식별 링크 함수 둘(migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql 과 같은 판정 — validation/lib-identity-links-v229175.mjs).
      if (rpcName === IDENTITY_LINKS_LOOKUP_RPC_V229175 || rpcName === IDENTITY_LINKS_CHANGE_RPC_V229175) {
        const answer = identityLinksRpcModel(rpcName, { method, body: data, locks: db.accountbook_operation_locks, value: (db.accountbook_settings || []).find((row) => row.key === IDENTITY_LINKS_SETTING_KEY)?.value });
        if (answer.value !== undefined) upsert(db, "accountbook_settings", { key: IDENTITY_LINKS_SETTING_KEY, value: answer.value }, ["key"], sequence);
        return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ code: "PGRST202", message: "RPC not found" }), { status: 404, headers: { "content-type": "application/json" } });
    }
    const table = url.pathname.split("/").filter(Boolean).at(-1);
    // V22.9.158 (Codex 재검토 검사 코드 1): 버전 확인 설정 고치기는 가져오기 보호를 아래 그 길에서 실제로 고칠 줄(버전까지 맞춘 줄)에 건다 — 여기의
    // 주소 거르기는 updated_at 을 줄의 칸으로 견주어(심을 때 칸이 없던 줄은 대상 0) 보호가 실제 고치기와 다른 줄을 보았다.
    const versionedSettingsPatch = method === "PATCH" && table === "accountbook_settings" && url.searchParams.has("updated_at");
    if (!versionedSettingsPatch && lifecycle.protects(table, method, data ? (Array.isArray(data) ? data : [data]) : [], method === "GET" || method === "HEAD" ? [] : filteredRows(db, table, url))) return Response.json({ code: "P0001", message: "legacy_contract_upgrade_required" }, { status: 400 });
    if (table === "accountbook_categories" && !categoriesPresent) return new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table public.accountbook_categories in the schema cache" }), { status: 404, headers: { "content-type": "application/json" } });
    if (!db[table]) db[table] = [];
    if (method === "HEAD" && /count=exact/i.test(new Headers(init.headers || {}).get("prefer") || "")) {
      const countUrl = new URL(url);
      countUrl.searchParams.delete("limit"); countUrl.searchParams.delete("offset");
      const total = filteredRows({ ...db, __max_rows: Infinity, __transaction_max_rows: Infinity }, table, countUrl).length;
      return new Response(null, { status: 200, headers: db.__omit_count_header ? {} : { "content-range": `*/${total}` } });
    }
    if (method === "GET") {
      if (table === "accountbook_settings" && (db.__fail_next_settings_read || (db.__fail_settings_read_key && url.searchParams.get("key") === `eq.${db.__fail_settings_read_key}`))) {
        db.__fail_next_settings_read = false;
        return new Response(JSON.stringify({ code: "QA_SETTINGS_READ_FAILED", message: "simulated settings read failure" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      if (db.__embed_unsupported && /\w+\([^)]*\)/.test(String(url.searchParams.get("select") || ""))) {
        return new Response(JSON.stringify({ code: "PGRST200", message: "Could not find a relationship in the schema cache" }), { status: 400, headers: { "content-type": "application/json" } });
      }
      if ((table === "accountbook_user_security" || String(url.searchParams.get("select") || "").includes("accountbook_user_security(")) && db.__fail_user_security_reads) {
        return new Response(JSON.stringify({ code: "QA_USER_SECURITY_UNAVAILABLE", message: "simulated session security read failure" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      let selectedRows = embedRelatedRows(db, filteredRows(db, table, url), url.searchParams.get("select"), url);
      // V22.9.158: select 에 updated_at 을 적은 설정 읽기 = 줄마다 지금 버전(fixtureSettingVersionV229158).
      if (table === "accountbook_settings" && /(?:^|,)\s*updated_at\s*(?:,|$)/.test(String(url.searchParams.get("select") || ""))) {
        selectedRows = selectedRows.map((row) => ({ ...row, updated_at: fixtureSettingVersionV229158(db, row.key) }));
      }
      const headers = { "content-type": "application/json" };
      let status = 200;
      if (/count=exact/i.test(new Headers(init.headers || {}).get("prefer") || "")) {
        const countUrl = new URL(url); countUrl.searchParams.delete("limit"); countUrl.searchParams.delete("offset");
        const total = filteredRows({ ...db, __max_rows: Infinity, __transaction_max_rows: Infinity }, table, countUrl).length;
        const offset = Number(url.searchParams.get("offset") || 0);
        if (!db.__omit_count_header) Object.assign(headers, { "content-range": selectedRows.length ? `${offset}-${offset + selectedRows.length - 1}/${total}` : `*/${total}`, "range-unit": "items", "preference-applied": "count=exact" });
        status = total > selectedRows.length ? 206 : 200;
      }
      return new Response(JSON.stringify(db.__honor_select || String(url.searchParams.get("select") || "").includes("->>") ? projectSelectedColumns(selectedRows, url.searchParams.get("select")) : selectedRows), { status, headers });
    }
    if (method === "POST") {
      const items = Array.isArray(data) ? data : [data];
      if (table === "accountbook_settings") {
        if (typeof db.__before_settings_write === "function") await db.__before_settings_write(clone(items));
        db.__settings_write_count += 1;
      }
      if (table === "accountbook_settings" && db.__fail_next_settings_write) {
        db.__fail_next_settings_write = false;
        return new Response(JSON.stringify({ code: "QA_SETTINGS_WRITE_FAILED", message: "simulated settings write failure" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      // V22.9.158: 운영 설정 표의 key 유일 인덱스 — resolution= 없이 넣는 POST(덮어쓰지 않는 넣기)는 이미 있는 키이거나 한 번에 보낸 키끼리 같으면
      // 아무 줄도 넣지 않고 409/23505 다(예전 픽스처는 조용히 덮어써, 덮어쓰지 않아야 하는 넣기의 겹침을 검사가 볼 수 없었다).
      if (table === "accountbook_settings" && !/resolution=/.test(new Headers(init.headers || {}).get("Prefer") || "")) {
        const keys = items.map((item) => String(item?.key ?? ""));
        const clash = keys.find((key, index) => keys.indexOf(key) !== index || db.accountbook_settings.some((row) => String(row?.key ?? "") === key));
        if (clash !== undefined) return new Response(JSON.stringify({ code: "23505", details: `Key (key)=(${clash}) already exists.`, hint: null, message: "duplicate key value violates unique constraint" }), { status: 409, headers: { "content-type": "application/json" } });
      }
      // V22.9.182: 운영 예산 표의 (household_id, month, category) 유일 인덱스 — resolution= 없이 넣는 POST(앞 달 예산 복사)는 이미 있는 줄이거나 한 번에 보낸 줄끼리 같으면
      // 아무 줄도 넣지 않고 409/23505 다. 덮어쓰는 넣기(resolution=merge-duplicates — 예산을 정하는 다른 길)는 예전 그대로다.
      if (table === "accountbook_budgets" && !/resolution=/.test(new Headers(init.headers || {}).get("Prefer") || "")) {
        const keyOf = (row) => JSON.stringify([String(row?.household_id ?? ""), String(row?.month ?? ""), String(row?.category ?? "")]);
        const keys = items.map(keyOf);
        const clash = keys.find((key, index) => keys.indexOf(key) !== index || db.accountbook_budgets.some((row) => keyOf(row) === key));
        if (clash !== undefined) return new Response(JSON.stringify({ code: "23505", details: `Key (household_id, month, category)=${clash} already exists.`, hint: null, message: "duplicate key value violates unique constraint" }), { status: 409, headers: { "content-type": "application/json" } });
      }
      if (table === "transactions" && Number(db.__fail_transaction_writes || 0) > 0) {
        db.__fail_transaction_writes = Number(db.__fail_transaction_writes || 0) - 1;
        return new Response(JSON.stringify({ code: "QA_TRANSACTION_WRITE_FAILED", message: "simulated transaction write failure" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      // 운영 transactions 테이블의 NOT NULL 제약을 그대로 재현한다.
      // household_id 없는 INSERT가 검증을 통과해 운영에서만 실패하는 회귀를 막는다.
      if (table === "transactions" && items.some((item) => !item.household_id || !item.user_id)) {
        return new Response(JSON.stringify({ code: "23502", message: "null value in column violates not-null constraint" }), { status: 400, headers: { "content-type": "application/json" } });
      }
      // V22.9.34 감사 B13: PostgREST answers a duplicate primary key with 409/23505 unless Prefer asks for
      // merge-duplicates or ignore-duplicates. The fixture used to upsert silently, which hid PK-based idempotency bugs.
      if (table === "transactions" && db.__strict_primary_keys !== false) {
        const preferHeader = new Headers(init.headers || {}).get("Prefer") || "";
        if (!/resolution=(?:merge|ignore)-duplicates/.test(preferHeader)) {
          const ids = items.map((item) => item && item.id).filter(Boolean).map(String);
          const clash = ids.find((id, index) => ids.indexOf(id) !== index || db.transactions.some((row) => String(row.id) === id));
          if (clash) return new Response(JSON.stringify({ code: "23505", details: `Key (id)=(${clash}) already exists.`, hint: null, message: "duplicate key value violates unique constraint \"transactions_pkey\"" }), { status: 409, headers: { "content-type": "application/json" } });
        }
      }
      if (table === "transactions" && items.some((item) => transactionUniqueConflict(db.transactions, item))) {
        return new Response(JSON.stringify({ code: "23505", message: "duplicate key value violates unique constraint" }), { status: 409, headers: { "content-type": "application/json" } });
      }
      // V22.9.119 O-1: 운영 유니크 인덱스 흉내(켰을 때만). ON CONFLICT (id) DO NOTHING(ignore-duplicates)은 id 가 이미 있는 행만 건너뛰고
      // 다른 유니크 인덱스 위반은 그대로 23505 다. 한 번에 보낸 행끼리 같아도 걸리고, 그때는 아무 행도 저장되지 않는다.
      if (table === "transactions" && db.__kakao_request_unique === true) {
        const ignoreExisting = (new Headers(init.headers || {}).get("Prefer") || "").includes("resolution=ignore-duplicates");
        const replaced = new Set();
        const finalRows = [];
        for (const item of items) {
          const existing = item?.id != null ? db.transactions.find((row) => String(row.id) === String(item.id)) : null;
          if (existing && ignoreExisting) continue;
          if (existing) { replaced.add(existing); finalRows.push({ ...existing, ...item }); continue; }
          finalRows.push(item);
        }
        const clash = kakaoRequestUniqueViolationV229119(db.transactions.filter((row) => !replaced.has(row)), finalRows);
        if (clash) return kakaoRequestUniqueResponseV229119(clash);
      }
      const ignoreDuplicates = new Headers(init.headers || {}).get("Prefer")?.includes("resolution=ignore-duplicates");
      // 실제 DB 는 한 번에 넣은 행의 created_at(기본값 now())이 모두 같다. 행마다 시계를 읽으면 밀리초 경계에서 값이 갈린다.
      const statementAt = new Date().toISOString();
      const saved = items.flatMap((item) => {
        const conflictKeys = table === "users" ? ["kakao_user_key"] : table === "household_members" ? ["household_id", "user_id"] : table === "accountbook_settings" ? ["key"] : table === "accountbook_budgets" ? ["household_id", "month", "category"] : ["id"];
        if (ignoreDuplicates && db[table].some(row => conflictKeys.every(key => String(row[key] ?? "") === String(item[key] ?? "")))) return [];
        if (table === "users") return upsert(db, table, item, ["kakao_user_key"], sequence);
        if (table === "household_members") return upsert(db, table, item, ["household_id", "user_id"], sequence);
        if (table === "accountbook_settings") {
          const before = db.accountbook_settings.find((row) => String(row?.key ?? "") === String(item?.key ?? ""));
          const saved = upsert(db, table, item, ["key"], sequence);
          if (before) {
            const stored = fixtureTouchSettingV229158(before, db.accountbook_settings.find((row) => String(row?.key ?? "") === String(item?.key ?? "")));
            if (stored?.updated_at !== undefined) saved.updated_at = stored.updated_at;
          }
          return saved;
        }
        if (table === "accountbook_budgets") return upsert(db, table, item, ["household_id", "month", "category"], sequence);
        if (table === "accountbook_transaction_audit" && auditUpdates && !item.id) return upsert(db, table, { ...item, id: auditUpdateId() }, ["id"], sequence, statementAt);
        return upsert(db, table, item, ["id"], sequence, statementAt);
      });
      if (table === "transactions" && Number(db.__lose_next_transaction_response || 0) > 0) {
        db.__lose_next_transaction_response = Number(db.__lose_next_transaction_response) - 1;
        return new Response(JSON.stringify({ code: "QA_RESPONSE_LOST", message: "simulated lost response after commit" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      // V22.9.158 (Codex 재검토 P2-b): select 를 적고 return=representation 으로 넣은 설정 줄은 운영 PostgREST 처럼 그 칸만 돌려준다(select=key → [{"key":"…"}]).
      if (table === "accountbook_settings" && url.searchParams.has("select") && /return=representation/.test(new Headers(init.headers || {}).get("Prefer") || "")) {
        return new Response(JSON.stringify(projectSelectedColumns(saved, url.searchParams.get("select"))), { status: 201, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify(saved), { status: 201, headers: { "content-type": "application/json" } });
    }
    if (method === "PATCH" && table === "accountbook_settings" && url.searchParams.has("updated_at")) {
      // V22.9.158: 버전 확인 고치기(updated_at=eq.<읽은 값>) — 지금 버전이 같은 줄만 고치고(운영 트리거처럼 고친 줄은 새 버전), Prefer 에 return=representation
      // 이 있으면 고친 줄을 select 칸만 돌려준다(0줄 = 빈 배열). 설정 쓰기 훅(__before_settings_write·__settings_write_count·__fail_next_settings_write)을
      // 예전 덮어쓰기(POST)처럼 이 길에도 걸고, 버전은 훅 뒤(실제로 반영되는 때)에 본다 — 훅에서 미뤄 둔 쓰기가 그사이 다른 저장을 덮지 못하는지 보려고.
      const patchUrl = new URL(url);
      const versionFilter = String(patchUrl.searchParams.get("updated_at") || "");
      patchUrl.searchParams.delete("updated_at");
      const keyFilter = String(patchUrl.searchParams.get("key") || "");
      if (typeof db.__before_settings_write === "function") await db.__before_settings_write(clone([{ key: keyFilter.startsWith("eq.") ? keyFilter.slice(3) : keyFilter, ...(data || {}) }]));
      db.__settings_write_count += 1;
      if (db.__fail_next_settings_write) {
        db.__fail_next_settings_write = false;
        return new Response(JSON.stringify({ code: "QA_SETTINGS_WRITE_FAILED", message: "simulated settings write failure" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      const expected = versionFilter.startsWith("eq.") ? versionFilter.slice(3) : null;
      const matches = filteredRows(db, table, patchUrl).filter((row) => expected !== null && fixtureSettingVersionV229158(db, row.key) === expected);
      // 가져오기 보호(운영 BEFORE UPDATE 트리거 — P0001)는 바로 이 줄들에 건다(Codex 재검토 검사 코드 1).
      if (lifecycle.protects(table, method, [data || {}], matches)) return Response.json({ code: "P0001", message: "legacy_contract_upgrade_required" }, { status: 400 });
      // 고친 줄: 줄에 updated_at 칸이 있으면(검사가 그 칸을 넣어 심은 줄) 이전과 다른 새 값으로 바꾼다 — 없으면 새 객체라 다음에 볼 때 새 버전이다.
      const touched = new Map(matches.map((row) => {
        const next = { ...row, ...data };
        if (typeof row.updated_at === "string" && row.updated_at) next.updated_at = fixtureNextSettingVersionV229158();
        return [fixtureRowIdentityV229121(table, row), next];
      }));
      db[table] = db[table].map((row) => touched.get(fixtureRowIdentityV229121(table, row)) || row);
      const changed = [...touched.values()].map((row) => ({ ...row }));
      const representation = /return=representation/.test(new Headers(init.headers || {}).get("Prefer") || "");
      return new Response(JSON.stringify(representation ? projectSelectedColumns(changed, patchUrl.searchParams.get("select")) : []), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (method === "PATCH") {
      const matches = filteredRows(db, table, url);
      const ids = new Set(matches.map((row) => fixtureRowIdentityV229121(table, row)));
      // V22.9.119 O-1: 고친 뒤의 행이 운영 유니크 인덱스를 어기면 아무 행도 바꾸지 않고 409/23505(켰을 때만).
      if (table === "transactions" && db.__kakao_request_unique === true && matches.length) {
        const clash = kakaoRequestUniqueViolationV229119(db.transactions.filter((row) => !ids.has(fixtureRowIdentityV229121(table, row))), matches.map((row) => ({ ...row, ...data })));
        if (clash) return kakaoRequestUniqueResponseV229119(clash);
      }
      // V22.9.135: auditUpdates 이면 운영 트리거처럼 고친 기록의 updated_at 을 바꾼다.
      const stamp = auditUpdates && table === "transactions" ? { updated_at: new Date().toISOString() } : {};
      // V22.9.158 (Codex 재검토 검사 코드 1): updated_at 칸을 넣어 심은 설정 줄을 고치면 그 칸도 새 버전(운영 BEFORE UPDATE 트리거).
      const patched = new Map(matches.map((row) => [fixtureRowIdentityV229121(table, row), table === "accountbook_settings" ? fixtureTouchSettingV229158(row, { ...row, ...data, ...stamp }) : { ...row, ...data, ...stamp }]));
      db[table] = db[table].map((row) => patched.get(fixtureRowIdentityV229121(table, row)) || row);
      return new Response(JSON.stringify([...patched.values()].map((row) => ({ ...row }))), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (method === "DELETE") {
      const matches = filteredRows(db, table, url);
      const ids = new Set(matches.map((row) => fixtureRowIdentityV229121(table, row)));
      db[table] = db[table].filter((row) => !ids.has(fixtureRowIdentityV229121(table, row)));
      const representation = new Headers(init.headers || {}).get("Prefer")?.includes("return=representation");
      return new Response(JSON.stringify(representation ? matches : []), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  };

  const env = {
    APP_NAME: "말해가계부",
    PUBLIC_BASE_URL: "https://malhaebook.com",
    SUPABASE_URL: "https://mock.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "qa-key",
    USER_SESSION_SECRET: "qa-user-session-v2265",
    MY_IMPORT_TOKEN_SECRET: "qa-import-v2265",
  };
  const cookie = await signedSessionCookie("user-bin", env.USER_SESSION_SECRET);
  return {
    db,
    env,
    cookie,
    cookieFor(userId) { return signedSessionCookie(userId, env.USER_SESSION_SECRET); },
    restore() { globalThis.fetch = originalFetch; globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL = previousCategoryAbsentUntil; },
  };
}
