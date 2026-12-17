// V22.9.175 식별 링크 함수 둘(migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql)의 검사용 모형. 메모리 저장소(validation/qa-fixture.mjs)와
// 검사(validate-v229175-identity-links.mjs)가 함께 쓴다. 설정 줄(accountbook_settings 의 user_identity_links)의 값(글)을 받아 저장소가 돌려줄 상태·본문과,
// 바뀌었으면 새 값(글)을 돌려준다. 판정 순서와 오류 이름은 SQL 과 같다 — 실제 SQL 과 견준 시험은 저장소 밖의 PGlite 시험이 한다.
export const IDENTITY_LINKS_LOOKUP_RPC_V229175 = "accountbook_identity_links_lookup_v229175";
export const IDENTITY_LINKS_CHANGE_RPC_V229175 = "accountbook_identity_links_change_v229175";
export const IDENTITY_LINKS_SETTING_KEY = "user_identity_links";

const raise = (message, code = "P0001") => ({ status: 400, body: { code, details: null, hint: null, message } });
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const userOf = (entry) => (plainObject(entry) && entry.user_id !== null && entry.user_id !== undefined ? String(entry.user_id) : "");

// PostgreSQL 배열 글({"a","b\"c"}) → 배열. 앱은 늘 큰따옴표로 감싸 보낸다 — 그 꼴이 아니면 null(저장소는 22P02).
export function parseTextArrayLiteral(raw = "") {
  if (!/^\{[\s\S]*\}$/.test(raw)) return null;
  const out = [];
  const body = raw.slice(1, -1);
  let at = 0;
  while (at < body.length) {
    if (out.length) { if (body[at] !== ",") return null; at += 1; }
    if (body[at] !== '"') return null;
    at += 1;
    let item = "";
    while (at < body.length && body[at] !== '"') {
      if (body[at] === "\\") at += 1;
      if (at >= body.length) return null;
      item += body[at];
      at += 1;
    }
    if (body[at] !== '"') return null;
    at += 1;
    out.push(item);
  }
  return out;
}

function readLinks(value) {
  if (value === undefined || value === null || String(value).trim() === "") return { links: null };
  let links;
  try { links = JSON.parse(value); } catch (_) { return { error: raise("invalid input syntax for type json", "22P02") }; }
  return plainObject(links) ? { links } : { error: raise("identity_links_invalid_shape") };
}

export function identityLinksLookupModel(value, params) {
  const raw = params.get("p_keys"), userId = params.get("p_user_id"), prefix = params.get("p_prefix");
  const keys = raw === null ? null : parseTextArrayLiteral(raw);
  if (raw !== null && !keys) return raise("malformed array literal", "22P02");
  if ([raw, userId, prefix].filter((given) => given !== null).length !== 1 || (keys && keys.length > 50) || userId === "" || (prefix !== null && prefix !== "local_web:")) {
    return raise("identity_links_selector_invalid");
  }
  const read = readLinks(value);
  if (read.error) return read.error;
  const wanted = keys ? new Set(keys) : null;
  const picked = Object.entries(read.links || {}).filter(([key, entry]) => (wanted ? wanted.has(key) : userId !== null ? userOf(entry) === userId : key.startsWith(prefix)));
  return { status: 200, body: Object.fromEntries(picked) };
}

export function identityLinksChangeModel(value, body) {
  const set = body?.p_set, expected = body?.p_expected;
  if (!plainObject(set) || !plainObject(expected)) return raise("identity_links_change_invalid");
  const keys = Object.keys(set);
  if (keys.length < 1 || keys.length > 50 || keys.some((key) => !key.trim() || !plainObject(set[key]) || !userOf(set[key]).trim() || typeof expected[key] !== "string")) {
    return raise("identity_links_change_invalid");
  }
  const read = readLinks(value);
  if (read.error) return read.error;
  const links = read.links || {};
  if (keys.some((key) => userOf(links[key]).trim() !== expected[key])) return raise("identity_links_changed");
  return { status: 200, body: { changed: keys.length }, value: JSON.stringify({ ...links, ...set }) };
}

// 저장소의 요청 하나: 함수 이름·방법(GET·POST)·주소 값·본문. 읽기 함수는 GET(주소 값)만, 쓰기 함수는 POST 만 받는다(PostgREST 는 VOLATILE 함수를 GET 으로 부르면 405).
export function identityLinksRpcModel(name, { method = "POST", params = new URLSearchParams(), body = null, value } = {}) {
  if (name === IDENTITY_LINKS_LOOKUP_RPC_V229175 && method === "GET") return identityLinksLookupModel(value, params);
  if (name === IDENTITY_LINKS_CHANGE_RPC_V229175 && method === "POST") return identityLinksChangeModel(value, body);
  return { status: 405, body: { code: "PGRST101", details: null, hint: null, message: "Cannot use this method on the function" } };
}
