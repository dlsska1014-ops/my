// V22.9.175 식별 링크 함수 둘(migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql)의 검사용 모형. 메모리 저장소(validation/qa-fixture.mjs)와
// 검사(validate-v229175-identity-links.mjs)가 함께 쓴다. 설정 줄(accountbook_settings 의 user_identity_links)의 값(글)과 잠금 줄들을 받아 저장소가 돌려줄
// 상태·본문과, 바뀌었으면 새 값(글)을 돌려준다. 판정 순서와 오류 이름은 SQL 과 같다 — 실제 SQL 과 견준 시험은 저장소 밖의 PGlite 시험이 한다
// (SQL 이 바뀌면 검사 6부의 해시가 떨어진다). 자바스크립트로 같게 만들 수 없는 것(큰 수의 자릿수·jsonb 의 열쇠 차례)은 그 시험이 본다.
export const IDENTITY_LINKS_LOOKUP_RPC_V229175 = "accountbook_identity_links_lookup_v229175";
export const IDENTITY_LINKS_CHANGE_RPC_V229175 = "accountbook_identity_links_change_v229175";
export const IDENTITY_LINKS_SETTING_KEY = "user_identity_links";
export const IDENTITY_LINKS_LOCK_KEY = "settings-rmw:user_identity_links";

const raise = (message, code = "P0001") => ({ status: 400, body: { code, details: null, hint: null, message } });
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const given = (value) => value !== null && value !== undefined;
// entry ->> 'user_id'(없으면 빈 글), btrim(글) — PostgreSQL 은 빈칸(U+0020)만 떼어 낸다.
const userOf = (entry) => (plainObject(entry) && given(entry.user_id) ? String(entry.user_id) : "");
const btrim = (text) => text.replace(/^ +| +$/g, "");
// jsonb 와 글 칸은 NUL(22P05)과 짝이 없는 서로게이트(22P02)를 받지 않는다.
const storable = (value) => (typeof value === "string" ? !/[\u0000\uD800-\uDFFF]/u.test(value)
  : Array.isArray(value) ? value.every(storable)
    : plainObject(value) ? Object.entries(value).every(([key, item]) => storable(key) && storable(item)) : true);
const badText = (value) => (JSON.stringify(value).includes("\\u0000") ? raise("unsupported Unicode escape sequence", "22P05") : raise("invalid input syntax for type json", "22P02"));

function readLinks(value) {
  if (!given(value) || value === "") return { links: {} };
  let links;
  try { links = JSON.parse(value); } catch (_) { return { error: raise("invalid input syntax for type json", "22P02") }; }
  if (!storable(links)) return { error: badText(links) };
  return plainObject(links) ? { links } : { error: raise("identity_links_invalid_shape") };
}

export function identityLinksLookupModel(value, body) {
  if (!storable(body)) return badText(body);
  const { p_keys: keys = null, p_user_id: userId = null, p_prefix: prefix = null } = body || {};
  if (given(keys) && (!Array.isArray(keys) || keys.some((key) => typeof key !== "string"))) return raise("expected JSON array", "22P02");
  if ([keys, userId, prefix].filter(given).length !== 1 || (keys && keys.length > 50) || userId === "" || (given(prefix) && prefix !== "local_web:")) {
    return raise("identity_links_selector_invalid");
  }
  const read = readLinks(value);
  if (read.error) return read.error;
  const wanted = keys ? new Set(keys) : null;
  const found = Object.entries(read.links).filter(([key, entry]) => (wanted ? wanted.has(key) : given(userId) ? plainObject(entry) && given(entry.user_id) && userOf(entry) === userId : key.startsWith(prefix)));
  return { status: 200, body: { links: Object.fromEntries(found) } };
}

export function identityLinksChangeModel(value, body, { locks = [], now = Date.now() } = {}) {
  if (!storable(body)) return badText(body);
  const set = body?.p_set, expected = body?.p_expected;
  if (!plainObject(set) || !plainObject(expected)) return raise("identity_links_change_invalid");
  const keys = Object.keys(set);
  if (keys.length < 1 || keys.length > 50 || Object.keys(expected).length !== keys.length ||
      keys.some((key) => !btrim(key) || !plainObject(set[key]) || typeof set[key].user_id !== "string" || !btrim(set[key].user_id) || typeof expected[key] !== "string")) {
    return raise("identity_links_change_invalid");
  }
  if (!locks.some((lock) => lock.operation_key === IDENTITY_LINKS_LOCK_KEY && lock.owner === body.p_lock_owner && Date.parse(lock.locked_until) > now)) return raise("identity_links_lock_lost");
  const read = readLinks(value);
  if (read.error) return read.error;
  if (keys.some((key) => btrim(userOf(read.links[key])) !== expected[key])) return raise("identity_links_changed");
  return { status: 200, body: { changed: keys.length }, value: JSON.stringify({ ...read.links, ...set }) };
}

// 저장소의 요청 하나: 함수 이름·방법·본문. 두 함수 모두 POST 본문만 받는다 — 저장소(PostgREST)는 읽기 함수를 GET 으로도 받지만, 그러면 별칭이 주소에 적혀
// 저장소의 요청 기록에 남는다. 앱이 그렇게 부르면 이 모형이 거절해 검사가 떨어진다.
export function identityLinksRpcModel(name, { method = "POST", body = null, value, locks = [], now = Date.now() } = {}) {
  if (method === "POST" && name === IDENTITY_LINKS_LOOKUP_RPC_V229175) return identityLinksLookupModel(value, body);
  if (method === "POST" && name === IDENTITY_LINKS_CHANGE_RPC_V229175) return identityLinksChangeModel(value, body, { locks, now });
  return { status: 405, body: { code: "PGRST101", details: null, hint: null, message: "Cannot use this method on the function" } };
}
