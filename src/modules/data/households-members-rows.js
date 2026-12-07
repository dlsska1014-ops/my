// @build:imports-start
import { parseStrictSettingsObject, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchUserHouseholds, supabaseWithEmbedFallback } from "./users-household-create.js";
import { recurringSpenderEligible } from "../cron/recurring-auto-apply.js";
import { canReadMyHousehold } from "../my/access-control.js";
import { memberCanBeSpender } from "../my/transactions.js";
import { isMissingCategory, isMissingPayment } from "../kakao/reply-texts.js";
import { supabase } from "./supabase-client.js";
import { escapeHtml, nextMonthStart } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.154 관리 화면: 예전에는 모든 가계부를 오래된 순으로 한도 없이 읽어, 운영 API 가 1,000줄에서 잘라 1,000곳 뒤에 만든 가계부를 어느 관리자 화면에서도
// 고를 수 없었고(가장 최근 가계부가 늘 빠졌다) 요청마다 수천 줄을 읽었다. 이제 맨 처음 가계부 하나 + 최근 200곳(보여 주는 순서는 예전처럼 오래된 것부터)에,
// 주소·폼으로 고른 가계부(requestedIds)를 id 로 바로 읽어 붙인다. 맨 처음 가계부를 앞에 두는 것은 주소에 가계부가 없을 때 고르는 첫 가계부(households[0])를
// 예전과 같게 두려는 것이다. 그 밖의 가계부는 /admin/households(쪽 나눔)·/admin/find 로 찾는다.
const ADMIN_RECENT_HOUSEHOLDS_LIMIT_V229154 = 200;

async function fetchAdminHouseholds(env, requestedIds = []) {
  const select = "select=id,name,invite_code,created_at";
  // V22.9.154 재검토 #13: 최근 목록·맨 처음 가계부 읽기가 실패해도 주소 가계부 읽기 실패와 같은 코드(admin_household_read_failed)로 던진다 — 관리자 /app 등이
  // 500 안전 화면이 아니라 503 ‘가계부를 읽지 못했어요’ 로 답한다(라우터·safeHtmlRoute). 목록을 못 읽은 채 다른 가계부로 그리지 않는 것은 예전과 같다.
  let recent;
  let first;
  try {
    [recent, first] = await Promise.all([
      supabase(env, `/rest/v1/households?${select}&order=created_at.desc,id.desc&limit=${ADMIN_RECENT_HOUSEHOLDS_LIMIT_V229154}`, { method: "GET" }),
      supabase(env, `/rest/v1/households?${select}&order=created_at.asc,id.asc&limit=1`, { method: "GET" }),
    ]);
  } catch (cause) {
    throw Object.assign(new Error("admin_household_read_failed"), { code: "admin_household_read_failed", cause });
  }
  const list = safeArray(recent).slice().reverse();
  const oldest = safeArray(first)[0];
  if (oldest?.id && !list.some((h) => String(h?.id || "") === String(oldest.id))) list.unshift(oldest);
  return withRequestedAdminHouseholdsV229154(env, list, requestedIds);
}

// 목록에 없는 고른 가계부(최대 5곳)를 id 로 읽어 뒤에 붙인다. 없는 가계부면 목록 그대로(고른 가계부가 없다는 안내 — 404 — 는 각 화면의 길).
// V22.9.154 Codex 처음 검토 P1: 예전에는 읽기가 실패해도 목록 그대로 돌려줘, 관리자 /app 이 주소의 가계부 대신 첫 가계부로 넘어가 다른 가계부에
// 기록할 수 있었다. 이제 읽기 실패는 던진다(code admin_household_read_failed — 라우터가 503 으로 답한다). uuid 는 대소문자 없이 견준다(DB 의 uuid 비교와 같게).
// options.soft: 고른 가계부를 목록에 대 보기만 하는 복구 POST(후보 고르기·최종 확인·적용·되돌리기)는 읽기가 실패하면 예전처럼 목록 그대로 둔다 —
// 그 화면들은 목록에 없는 가계부면 멈추므로(SIM-7) 다른 가계부로 넘어가지 않는다.
async function withRequestedAdminHouseholdsV229154(env, households = [], requestedIds = [], options = {}) {
  const list = safeArray(households);
  const have = new Set(list.map((h) => String(h?.id || "").toLowerCase()));
  const wanted = [...new Set((Array.isArray(requestedIds) ? requestedIds : [requestedIds])
    .map((id) => String(id ?? "").trim().toLowerCase())
    .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) && !have.has(id)))].slice(0, 5);
  if (!wanted.length) return list;
  let rows;
  try {
    rows = await supabase(env, `/rest/v1/households?id=in.(${wanted.join(",")})&select=id,name,invite_code,created_at`, { method: "GET" });
  } catch (cause) {
    if (options.soft === true) return list;
    throw Object.assign(new Error("admin_household_read_failed"), { code: "admin_household_read_failed", cause });
  }
  if (!Array.isArray(rows)) {
    if (options.soft === true) return list;
    throw Object.assign(new Error("admin_household_read_failed"), { code: "admin_household_read_failed" });
  }
  const extra = rows.filter((h) => h && wanted.includes(String(h.id || "").toLowerCase()));
  return extra.length ? [...list, ...extra] : list;
}

// V22.9.154 Codex 처음 검토 P2: 전체 수(가계부·참여자 …)는 고르기 목록의 길이가 아니라 정확한 수로 보인다 — HEAD + count=exact 한 번.
// 응답에 수가 없거나 읽기가 실패하면 null(목록 전체를 다시 읽어 세지 않는다 — 요청당 DB 호출 상한).
async function adminExactCountV229154(env, path) {
  try {
    const response = await supabase(env, path, { method: "HEAD", headers: new Headers({ prefer: "count=exact", "range-unit": "items" }), rawHeadResponse: true });
    if (!response?.ok) return null;
    const match = String(response.headers.get("content-range") || "").match(/\/(\d+)$/);
    return match ? Number(match[1]) : null;
  } catch (_) {
    return null;
  }
}

// V22.9.158 (Codex 재검토 P2-a): 함께 보낸 조회가 모두 끝난 뒤(성공·실패 모두) 결과를 돌려주거나, 실패가 있으면 차례상 첫 실패를 던진다(Promise.allSettled
// 꼴). Promise.all 은 먼저 실패한 것을 바로 던져 나머지 조회(연결 오류 뒤 다시 보내기 포함)가 부른 쪽이 끝난 뒤에도 날아간다 — 잠금 안 작업이면 그 조회가
// 잠금 풀기 몫을 써 버릴 수 있었다. 보내는 차례·호출 수는 Promise.all 과 같다(모두 이미 보낸 promise 를 받는다).
async function settleAllInOrderV229158(promises = []) {
  const settled = await Promise.allSettled(promises);
  const failed = settled.find((item) => item.status === "rejected");
  if (failed) throw failed.reason;
  return settled.map((item) => item.value);
}

// options.settleAll(V22.9.158 Codex 재검토 P2-a — 총무 정산의 잠금 안 이름 조회): 한 사람씩 묻는 조회가 하나 실패해도 나머지가 모두 끝난 뒤 던진다. 없으면 예전과
// 같다(먼저 실패한 것을 바로 던진다).
async function fetchRowsByPlainIds(env, table = "", ids = [], select = "*", options = {}) {
  const cleanTable = String(table || "").trim();
  if (!/^[a-z][a-z0-9_]*$/.test(cleanTable)) throw new Error("invalid PostgREST table");
  const cleanIds = [...new Set(safeArray(ids).map((id) => String(id || "").trim()).filter(Boolean))];
  if (!cleanIds.length) return [];
  const bulkIds = cleanIds.filter((id) => /^[A-Za-z0-9_-]{1,160}$/.test(id));
  const rows = [];
  for (let offset = 0; offset < bulkIds.length; offset += 100) {
    const chunk = bulkIds.slice(offset, offset + 100);
    const params = new URLSearchParams();
    params.set("id", `in.(${chunk.join(",")})`);
    params.set("select", select || "*");
    params.set("limit", String(chunk.length));
    rows.push(...safeArray(await supabase(env, `/rest/v1/${cleanTable}?${params.toString()}`, { method: "GET" })));
  }
  const exceptionalIds = cleanIds.filter((id) => !bulkIds.includes(id));
  if (exceptionalIds.length) {
    const lookups = exceptionalIds.map(async (id) => {
      const found = await supabase(env, `/rest/v1/${cleanTable}?id=eq.${encodeURIComponent(id)}&select=${encodeURIComponent(select || "*")}&limit=1`, { method: "GET" });
      return found?.[0] || null;
    });
    const exceptionalRows = options?.settleAll === true ? await settleAllInOrderV229158(lookups) : await Promise.all(lookups);
    rows.push(...exceptionalRows.filter(Boolean));
  }
  return rows;
}

async function getScopedHouseholdsForPage(request, env) {
  // V22.9.16: 관리자 세션 확인과 가계부 목록은 서로 필요 없다. 함께 던진다.
  const [userId, adminOk] = await Promise.all([
    verifyUserSession(request, env),
    verifyAdminSession(request, env),
  ]);
  // V22.9.151 적용분 Codex 재검토 P2: 거르기 전 참여 목록(memberships — 승인 대기·이용 제한 포함)도 함께 돌려준다(읽기는 그대로 한 번). 정기 화면이 기억한 가계부를
  // 열 수 없을 때 이 목록으로 403·404 를 정한다 — 예전에는 같은 목록을 다시 읽었다(그 읽기가 실패하면 500, 두 읽기 사이에 역할이 바뀌면 판정이 어긋났다).
  if (userId) {
    const memberships = await fetchUserHouseholds(env, userId);
    return { userId, adminOk, households: memberships.filter((h) => canReadMyHousehold(h.role)), memberships, scope: "user" };
  }
  if (adminOk) {
    // 사용자 API 는 ?household= 로도 가계부를 고른다 — 둘 다 id 로 바로 읽어 붙인다(최근 200곳 밖이어도 404 가 아니게).
    const params = new URL(request.url).searchParams;
    return { userId: "", adminOk, households: await fetchAdminHouseholds(env, [params.get("household_id") || "", params.get("household") || ""]), scope: "admin" };
  }
  return { userId: "", adminOk: false, households: [], scope: "none" };
}

function selectScopedHousehold(households = [], householdId = "") {
  return safeArray(households).find((h) => String(h.id) === String(householdId || "")) || safeArray(households)[0] || null;
}

function selectRequestedScopedHousehold(households = [], householdId = "") {
  const requested = String(householdId || "").trim();
  if (!requested) return safeArray(households)[0] || null;
  return safeArray(households).find((h) => String(h.id) === requested) || null;
}

function memberAliasSettingsKey(householdId = "") {
  return `member_aliases:${String(householdId || "default").trim() || "default"}`;
}

async function fetchMemberAliasMap(env, householdId = "", options = {}) {
  const strict = options.strict === true;
  try {
    const key = memberAliasSettingsKey(householdId);
    const value = strict ? await getSettingValueStrict(env, key) : await getSettingValue(env, key);
    return normalizeMemberAliasMap(value, { strict });
  } catch (err) {
    if (strict) throw err;
    return {};
  }
}

function normalizeMemberAliasMap(value = {}, options = {}) {
  let parsed = value;
  if (options.strict === true) parsed = parseStrictSettingsObject(parsed, "member_aliases");
  else if (typeof parsed === "string") {
    try { parsed = parsed ? JSON.parse(parsed) : {}; } catch (_) { parsed = {}; }
  }
  const out = Object.create(null);
  for (const [k, v] of Object.entries(safeObject(parsed))) {
    const uid = String(k || "").trim();
    const name = String(v || "").trim().slice(0, 80);
    if (uid && name) out[uid] = name;
  }
  return out;
}

// V22.9.152: 기본 이름 꼴 — 이름 대신 화면·답에 쓰는 말(‘카카오사용자’·‘구성원’·‘관리자’·‘이전 구성원’·‘미지정’ 등)에 번호나 ‘(나간 구성원)’ 이
// 붙은 꼴이다. 이런 이름을 별명으로 두면 다른 사람의 번호(‘카카오사용자 2’)와 겹치거나 나간 사람처럼 보인다. 새로 저장하지 않고(saveMemberAlias),
// 예전에 저장된 값은 별명이 없는 것으로 본다(usableMemberAliasV229152 — 그 사람은 자기 기본 이름과 번호로 보인다). 공백·대소문자는 가리지 않는다.
// V22.9.152 검토: 앞말과 상관없이 ‘…(나간 구성원)’ 으로 끝나는 이름도 같다 — 정산·요약이 나간 사람에게 붙이는 표시라, 지금 구성원이 그 꼴을 쓰면
// 송금 줄의 보내는 사람과 받는 사람이 같은 이름으로 보였다(‘서연(나간 구성원) → 서연(나간 구성원)’).
const DEFAULT_MEMBER_NAME_SHAPE_V229152 = /^(?:(?:카카오사용자|가계부사용자|사용자|구성원|관리자|이전구성원|나간구성원|미지정|내|나|unknown|user)\d*(?:\(나간구성원\))?|.+\(나간구성원\))$/;

function memberNameKeyV229152(value = "") {
  return String(value || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

function isDefaultMemberNameShapeV229152(value = "") {
  const key = memberNameKeyV229152(value);
  return !key || DEFAULT_MEMBER_NAME_SHAPE_V229152.test(key);
}

function usableMemberAliasV229152(value = "") {
  const alias = String(value || "").trim();
  return alias && !isDefaultMemberNameShapeV229152(alias) ? alias : "";
}

// V22.9.152: 한 사람의 이름 두 가지 — 기본 이름(별명을 빼고 남는 이름: 사용자 행의 이름, 없으면 명단과 같은 역할 기본값)과 쓸 수 있는 별명.
// 별명이 없거나 명단에 기본 이름 칸(base_nickname)이 없으면 예전처럼 nickname 하나를 기본 이름으로 본다(나간 사람 줄·칸이 없는 명단).
function memberLabelPartsV229152(member = {}) {
  const nickname = String(member?.nickname || "").trim() || "구성원";
  const rawAlias = typeof member?.display_alias === "string" ? member.display_alias.trim() : "";
  if (!rawAlias || typeof member?.base_nickname !== "string") return { base: nickname, alias: "" };
  const base = member.base_nickname.trim() || (member.role === "owner" ? "관리자" : "구성원");
  return { base, alias: usableMemberAliasV229152(rawAlias) };
}

// V22.9.152: 같은 가계부의 다른 사람이 지금 보이는 이름(번호가 붙은 이름 포함)·정해 둔 이름(없으면 기본 이름)과 같거나, 그 이름 뒤에 숫자만 붙인
// 꼴(‘민지2’)이면 겹친다고 본다. 숫자만 붙인 꼴은 같은 이름의 사람이 늘 때 붙는 번호(‘민지 2’)와 겹치기 때문이다.
function memberAliasTakenV229152(members = [], userId = "", alias = "") {
  const wanted = memberNameKeyV229152(alias);
  if (!wanted) return false;
  const uid = String(userId || "").trim();
  const labels = memberNameMap(members);
  for (const member of safeArray(members)) {
    const id = String(member?.user_id || "").trim();
    if (!id || id === uid || member.role === "left") continue;
    const parts = memberLabelPartsV229152(member);
    for (const name of [labels[id], parts.alias || parts.base].map(memberNameKeyV229152)) {
      if (!name) continue;
      if (wanted === name || (wanted.startsWith(name) && /^\d+$/.test(wanted.slice(name.length)))) return true;
    }
  }
  return false;
}

function memberAliasRejectedV229152(code = "", name = "") {
  return Object.assign(new Error(code), { code, memberAlias: name });
}

// V22.9.152: 저장하기 전에 기본 이름 꼴과 같은 가계부의 다른 사람 이름을 거른다. 거르면 이유 코드(err.code = member_alias_default_name ·
// member_alias_taken)를 단 오류를 던지고 아무것도 쓰지 않는다 — 부르는 곳(카카오 바로 저장·단계형, 웹 설정·가계부 만들기·참여자 관리)이 그 코드로
// 다시 묻거나 알린다. 겹침은 잠금 안에서 읽은 명단으로 본다(대상 확인에 쓰던 구성원 한 줄 읽기를 명단 읽기로 바꿔 왕복 수는 그대로다).
async function saveMemberAlias(env, householdId = "", userId = "", alias = "") {
  const hid = String(householdId || "").trim();
  const uid = String(userId || "").trim();
  const name = String(alias || "").trim().slice(0, 80);
  if (!hid || !uid || !name) return {};
  if (isDefaultMemberNameShapeV229152(name)) throw memberAliasRejectedV229152("member_alias_default_name", name);
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const aliasesPromise = fetchMemberAliasMap(env, hid, { strict: true });
    const [map, members, userRows, householdRows] = await Promise.all([
      aliasesPromise,
      fetchHouseholdMembers(env, hid, { aliasesPromise }),
      supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id&limit=1`, { method: "GET" }),
      // V22.9.152 재검토: 이 가계부의 초대코드와 같은 이름은 받지 않는다(아래) — 다른 읽기와 나란히 읽어 직렬 깊이는 그대로다.
      supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=invite_code&limit=1`, { method: "GET" }),
    ]);
    // V22.9.152 검토: PostgREST 는 한 번에 1,000줄까지만 돌려준다 — 그만큼 왔으면 명단 끝을 보지 못했을 수 있어, 겹치는지 확인하지 못한 이름은 저장하지 않는다.
    // 재검토: 대상이 1,000줄 뒤에 있으면 ‘대상 없음’ 으로 보이므로 명단을 다 읽었는지부터 본다.
    if (safeArray(members).length >= 1000) throw memberAliasRejectedV229152("member_alias_roster_unavailable", name);
    if (!safeArray(members).some((member) => String(member?.user_id || "") === uid) || !userRows?.[0]) throw new Error("member_alias_target_missing");
    // V22.9.152 재검토: 영문 이름(‘Alice’)을 받으며 실제 초대코드 꼴만 거르는데(isUnsafeKakaoMemberAliasInputV229152), 참여 길은 코드를 대소문자 없이
    // 읽어 ‘abcdefgh’ 도 그 가계부의 코드다 — 이 가계부의 초대코드와 같은 이름(공백·붙임표·대소문자 무시)이면 저장하지 않는다(이름은 요약·정산 공유 글에 나간다).
    const inviteCode = String(householdRows?.[0]?.invite_code || "").replace(/[\s-]/g, "").toUpperCase();
    if (inviteCode && name.replace(/[\s-]/g, "").toUpperCase() === inviteCode) throw memberAliasRejectedV229152("member_alias_invite_code", name);
    if (memberAliasTakenV229152(members, uid, name)) throw memberAliasRejectedV229152("member_alias_taken", name);
    // V22.9.152 검토: 바꾼 뒤 다른 사람의 이름표가 달라지는지 — 예전에 둘이 같은 별명을 저장해 번호가 붙어 있던 가계부에서는 한 사람이 이름을 바꾸면
    // 다른 사람의 번호가 빠진다. 답이 그때도 ‘다른 분 이름은 그대로’ 라고 하지 않도록 돌려주는 맵에 숨은 값(othersRenamedV229152)으로 붙인다.
    const before = memberNameMap(members);
    const after = memberNameMap(safeArray(members).map((member) => String(member?.user_id || "") === uid ? { ...member, nickname: name, display_alias: usableMemberAliasV229152(name) } : member));
    const othersRenamed = Object.keys(before).some((id) => id !== uid && before[id] !== after[id]);
    map[uid] = name;
    assertFresh();
    await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: memberAliasSettingsKey(hid), value: JSON.stringify(map) }),
    });
    return Object.defineProperty(map, "othersRenamedV229152", { value: othersRenamed });
  });
}

function roleRank(role = "") {
  const r = String(role || "member").toLowerCase();
  if (r === "owner") return 60;
  if (r === "admin") return 50;
  if (r === "member") return 40;
  if (r === "viewer") return 30;
  if (r === "pending") return 20;
  if (r === "blocked") return 10;
  return 35;
}

function bestMemberRow(rows = []) {
  const arr = safeArray(rows);
  if (!arr.length) return null;
  return arr.slice().sort((a, b) => {
    const rankDiff = roleRank(b.role) - roleRank(a.role);
    if (rankDiff) return rankDiff;
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  })[0] || null;
}

function bestRoleFromRows(rows = []) {
  return String(bestMemberRow(rows)?.role || "");
}

// V22.9.130 방 전용 보기(auth/user-session.js 의 넷째 칸 설명 참고): 라우터가 요청 처음에 세션 쿠키를 읽어 요청별 env 에 적어 둔 범위
// (env.__AB_ROOM_VIEW = { userId, householdId })를 읽는다. 범위는 그 세션의 사용자 번호로 읽을 때만 걸린다 — 같은 요청에서 다른 사람 번호로 읽는 일
// (구성원 목록·이름 표)은 그대로다. 카카오 스킬·예약 실행·관리자 화면에는 이 값이 없다(세션 쿠키가 없거나 다른 쿠키다).
function roomViewScopeForV229130(env, userId = "") {
  const scope = env?.__AB_ROOM_VIEW;
  const uid = String(userId || "");
  return scope && scope.householdId && scope.userId && uid && scope.userId === uid ? scope : null;
}

// 그 사용자의 역할을 범위에 맞춘다. 범위 밖 가계부는 구성원이 아닌 것("")으로, 범위 안 가계부는 읽을 수 있는 역할(소유자·관리자·구성원·조회 전용)이면
// 조회 전용(viewer)으로 낮춘다. 승인 대기·이용 제한·빈 역할은 그대로 둔다 — 읽을 수 없던 사람이 범위 때문에 읽게 되는 일은 없다.
// 범위가 없으면(보통 세션) 받은 값을 글자 하나 바꾸지 않고 돌려준다.
const ROOM_VIEW_READABLE_ROLES_V229130 = ["owner", "admin", "member", "viewer"];
function roomViewRoleV229130(env, userId = "", householdId = "", role = "") {
  const scope = roomViewScopeForV229130(env, userId);
  if (!scope) return role;
  if (String(householdId || "") !== scope.householdId) return "";
  return ROOM_VIEW_READABLE_ROLES_V229130.includes(String(role || "").toLowerCase()) ? "viewer" : role;
}

function dedupeMemberRowsByKey(rows = [], keyName = "user_id") {
  const map = new Map();
  for (const row of safeArray(rows)) {
    const key = String(row?.[keyName] || "").trim();
    if (!key) continue;
    const prev = map.get(key);
    if (!prev || roleRank(row.role) > roleRank(prev.role) || (roleRank(row.role) === roleRank(prev.role) && String(row.created_at || "") > String(prev.created_at || ""))) {
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
}

async function fetchHouseholdMembers(env, householdId, options = {}) {
  if (!householdId) return [];
  const aliasesPromise = Object.prototype.hasOwnProperty.call(options || {}, "aliases")
    ? Promise.resolve(normalizeMemberAliasMap(options.aliases))
    : options?.aliasesPromise
      ? Promise.resolve(options.aliasesPromise).then(normalizeMemberAliasMap).catch(() => ({}))
      // V22.9.77 N-15: options.strict(백업)는 별명 읽기 실패를 빈 별명으로 바꾸지 않는다.
      : fetchMemberAliasMap(env, householdId, { strict: options?.strict === true });
  // V22.9.16: 구성원 행에 사용자 행을 포함해 한 번에 읽는다(외래키가 없으면 두 단계로 복귀).
  const memberPath = `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}`;
  const [{ rows: rawMembers, embedded }, aliases] = await Promise.all([
    supabaseWithEmbedFallback(
      env,
      "household_members_users",
      `${memberPath}&select=user_id,role,created_at,users(id,nickname,kakao_user_key,created_at)&order=created_at.asc,user_id.asc`,
      `${memberPath}&select=user_id,role,created_at&order=created_at.asc,user_id.asc`,
    ),
    aliasesPromise,
  ]);
  const list = await householdMemberEntriesV229154(env, rawMembers, embedded, aliases);
  // V22.9.154 재검토 #1(CSV 지출자 이름): 명단은 한 번의 읽기라 서버가 1,000줄에서 자른다. 잘렸을 수 있으면 표시해 두고, 그 명단으로 이름을 붙이는 곳
  // (CSV)이 기록에 나온 사람 가운데 명단에 없는 사람의 지금 참여 여부를 따로 읽는다(completeSpenderMembersV229154). 숨은 값이라 목록·JSON 에는 나오지 않는다.
  Object.defineProperty(list, "rosterMaybeCappedV229154", { value: safeArray(rawMembers).length >= HOUSEHOLD_ROSTER_PAGE_V229154 });
  Object.defineProperty(list, "aliasesV229154", { value: aliases });
  // 같은 요청의 보충 읽기가 몇 번 부를지 미리 셀 때 쓴다(사용자 줄을 함께 읽었으면 조각마다 한 번, 아니면 사용자 줄 한 번 더).
  Object.defineProperty(list, "embeddedV229154", { value: embedded === true });
  return list;
}

// 명단 한 번 읽기의 서버 상한(PostgREST max-rows). 이만큼 읽혔으면 뒤가 잘렸을 수 있다.
const HOUSEHOLD_ROSTER_PAGE_V229154 = 1000;

// 참여 줄(사용자 줄을 함께 읽었으면 embedded) → 화면·CSV 가 쓰는 참여자 목록. fetchHouseholdMembers 와 completeSpenderMembersV229154 가 같은 규칙으로 쓴다.
async function householdMemberEntriesV229154(env, rawMembers = [], embedded = false, aliases = {}) {
  const members = dedupeMemberRowsByKey(rawMembers, "user_id");
  const userRows = embedded
    ? members.map((member) => member.users).filter((user) => user && user.id)
    : await fetchRowsByPlainIds(env, "users", members.map((member) => member.user_id), "id,nickname,kakao_user_key,created_at");
  const usersById = new Map(userRows.map((user) => [String(user.id || ""), user]));
  const list = members.map((m) => {
    const user = usersById.get(String(m.user_id || "")) || {};
    // V22.9.152: 기본 이름 꼴로 저장된 예전 별명은 없는 것으로 본다(usableMemberAliasV229152).
    const alias = usableMemberAliasV229152(aliases[m.user_id]);
    return {
      user_id: m.user_id || "",
      role: m.role || "member",
      nickname: alias || user.nickname || (m.role === "owner" ? "관리자" : "구성원"),
      base_nickname: user.nickname || "",
      display_alias: alias,
      kakao_user_key: user.kakao_user_key || "",
      created_at: m.created_at || user.created_at || "",
    };
  });
  // V22.9.126 FC-21: 정기 규칙 지출자 자격을 예약 실행과 같은 판정(보정 전 역할 행, 역할이 비면 자격 없음)으로 붙여 둔다.
  // 화면 판정용 숨은 값이라(열거되지 않음) JSON·백업·비교에는 나오지 않고, role 보정(권한)은 그대로다.
  for (const member of list) Object.defineProperty(member, "recurringSpender", { value: recurringSpenderEligible(rawMembers, member.user_id) });
  // V22.9.152 검토: 저장된 별명 그대로(기본 이름 꼴이라 쓰지 않는 예전 값 포함) — 이 판 전 규칙의 이름표(legacyMemberLabelsV229151)를 다시 구할 때만
  // 쓰는 숨은 값이다(백업 가져오기).
  for (const member of list) Object.defineProperty(member, "storedAliasV229152", { value: String(aliases[member.user_id] || "").trim() });
  return list;
}

// V22.9.154 재검토 #1(CSV 지출자 이름): 명단(fetchHouseholdMembers)이 1,000줄에서 잘렸을 수 있으면, 기록에 나온 사용자 가운데 명단에 없는 사람의 지금 참여 줄을
// 그 사람들만 골라 읽어 명단에 더한다 — 1,000줄 밖의 지금 참여자가 CSV 에 ‘이전 구성원’ 으로 나가지 않게. 명단이 잘리지 않았으면(대부분) 저장소를 부르지 않는다.
// 100명씩 한 번(명단을 사용자 줄과 함께 읽지 못한 곳이면 사용자 줄 한 번 더 — 둘)이고, 이 요청의 남은 호출 몫으로 끝까지 읽을 수 없으면 읽기 전에 몫 부족
// 오류(row_limit_exceeded, budget)로 멈춘다. 읽는 사이 몫이 떨어져도(드물게 함께 읽기가 중간에 거절될 때) 같은 오류로 바꿔 부르는 쪽이 몫 부족으로 알린다.
// 관리자 CSV·사용자 백업 CSV 가 같은 함수를 쓴다. 이름 번호(‘카카오사용자 2’ 꼴)는 읽은 사람들 사이의 차례로 매긴다.
async function completeSpenderMembersV229154(env, householdId = "", rows = [], members = []) {
  if (!members?.rosterMaybeCappedV229154) return members;
  const known = new Set(safeArray(members).map((member) => String(member?.user_id || "")));
  const missing = [...new Set(safeArray(rows).map((t) => String(t?.user_id || "").trim()).filter((id) => id && !known.has(id)))].sort();
  if (!missing.length) return members;
  const chunks = [];
  for (let offset = 0; offset < missing.length; offset += 100) chunks.push(missing.slice(offset, offset + 100));
  const perChunk = members.embeddedV229154 === true ? 1 : 2;
  const budget = env?.__AB_DB_BUDGET;
  if (budget && Number(budget.used || 0) + Number(budget.reserved || 0) + chunks.length * perChunk > Number(budget.limit || 50)) throw rowBudgetExceededError(null);
  const quoted = (id) => `"${id.replace(/["\\]/g, (ch) => `\\${ch}`)}"`;
  const supplement = [];
  try {
    for (const chunk of chunks) {
      const memberPath = `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=in.(${chunk.map((id) => encodeURIComponent(quoted(id))).join(",")})`;
      const { rows: rawMembers, embedded } = await supabaseWithEmbedFallback(
        env,
        "household_members_users",
        `${memberPath}&select=user_id,role,created_at,users(id,nickname,kakao_user_key,created_at)&order=created_at.asc,user_id.asc`,
        `${memberPath}&select=user_id,role,created_at&order=created_at.asc,user_id.asc`,
      );
      const found = safeArray(rawMembers).filter((row) => chunk.includes(String(row?.user_id || "")));
      supplement.push(...await householdMemberEntriesV229154(env, found, embedded, safeObject(members.aliasesV229154)));
    }
  } catch (err) {
    if (String(err?.code || "") === "supabase_subrequest_budget_before_dispatch") throw rowBudgetExceededError(null);
    throw err;
  }
  return supplement.length ? [...safeArray(members), ...supplement] : members;
}

async function fetchAllHouseholdMembersMap(env, households = []) {
  const out = Object.create(null);
  for (const h of households || []) {
    out[h.id] = await fetchHouseholdMembers(env, h.id);
  }
  return out;
}

// V22.9.37 감사 H8: 가계부마다 참여자를 따로 읽지 않고 한 번에(100개씩) 읽어 가계부별 인원만 센다. 같은 사람의 중복 행은 한 명이다.
async function fetchHouseholdMemberCounts(env, households = []) {
  const ids = [...new Set(safeArray(households).map((h) => String(h?.id || "").trim()).filter((id) => /^[A-Za-z0-9_-]{1,160}$/.test(id)))];
  const counts = Object.create(null);
  for (const id of ids) counts[id] = 0;
  for (let offset = 0; offset < ids.length; offset += 100) {
    const chunk = ids.slice(offset, offset + 100);
    const params = new URLSearchParams();
    params.set("household_id", `in.(${chunk.join(",")})`);
    params.set("select", "household_id,user_id,role,created_at");
    params.set("order", "created_at.asc");
    const rows = await fetchPostgrestRows(env, `/rest/v1/household_members?${params.toString()}`);
    const seen = new Set();
    for (const row of rows) {
      const householdId = String(row?.household_id || "");
      const key = `${householdId}|${String(row?.user_id || "")}`;
      if (!householdId || !row?.user_id || seen.has(key)) continue;
      seen.add(key);
      counts[householdId] = (counts[householdId] || 0) + 1;
    }
  }
  return counts;
}

// 조회 결과가 한도를 넘었다는 오류. 일부 행만으로 합계·리포트·백업을 만들지 않도록 호출부가 이 코드로 구분한다(QA B05).
function rowLimitExceededError(limit) {
  return Object.assign(new Error(`조회 결과가 안전 한도 ${limit}건을 넘었습니다. 기간을 나눠 조회해 주세요.`), { name: "RowLimitExceededError", code: "row_limit_exceeded", limit });
}

function isRowLimitExceededError(error) {
  return error?.code === "row_limit_exceeded";
}

// V22.9.153 (Codex 처음 검토 P2): 이 요청의 DB 호출 몫 안에서 끝까지 읽을 수 없는 크기(fetchStableRowsV229131 이 쪽을 읽기 전에 낸다). 한도 오류와 같은
// 코드라 백업 호출부가 ‘너무 커서 만들지 않았다 — 범위를 좁혀라’ 로 알린다. budget 으로 한도(건수) 오류와 가른다.
// V22.9.153 (Codex 재검토): 건수를 모른 채 몫이 떨어졌으면(표식도 읽지 못함) rows 는 null 이다.
function rowBudgetExceededError(rows) {
  return Object.assign(new Error(`${rows === null ? "조회 결과를" : `조회 결과 ${rows}건을`} 이 요청의 DB 호출 몫 안에서 끝까지 읽을 수 없습니다. 기간을 나눠 조회해 주세요.`), { name: "RowLimitExceededError", code: "row_limit_exceeded", limit: null, rows, budget: true });
}

// pageSize를 서버의 PostgREST `max-rows`보다 크게 잡으면 페이지가 짧게 돌아오고
// 아래 `page.length < remaining` 판정이 이를 데이터 끝으로 오인해 조용히 잘린다.
// 그래서 기존 클램프 상한(1000)을 넘기지 않는 범위에서만 기본값을 올린다.
// 1000을 초과하려면 운영 PostgREST의 max-rows 설정을 먼저 확인해야 한다.
// V22.9.153 (Codex 재검토 P2): expectTotal — 바뀜 표식의 정확한 건수를 알고 읽을 때(fetchStableRowsV229131) 쪽의 정확한 건수가 그와 다르거나 그 쪽을 믿을 수
// 없으면(건수 없음·범위 어긋남) 다음 쪽을 읽지 않는다. 어차피 다시 읽을 읽기라 남은 쪽만큼의 호출 몫을 아낀다(receipt 는 그때까지 본 대로).
async function fetchPostgrestRows(env, path, { pageSize = 1000, limit = null, maxRows = 100000, analysisReceipt = false, expectTotal = null } = {}) {
  const parsed = new URL(String(path || ""), "https://postgrest.local");
  parsed.searchParams.delete("limit");
  parsed.searchParams.delete("offset");
  const wanted = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : null;
  const hardMax = Math.max(1000, Math.floor(Number(maxRows || 100000)));
  const size = Math.max(50, Math.min(1000, Math.floor(Number(pageSize || 500))));
  const rows = [];
  const receipt = { status: "complete", total: null, received: 0, pages: 0 };
  const ids = new Set();
  function uncertain(status) {
    if (receipt.status === "complete" || status === "inconsistent") receipt.status = status;
  }
  let offset = 0;
  while (true) {
    const remaining = wanted === null ? size : Math.min(size, wanted - rows.length);
    if (remaining <= 0) break;
    parsed.searchParams.set("limit", String(remaining));
    parsed.searchParams.set("offset", String(offset));
    const response = await supabase(env, `${parsed.pathname}${parsed.search}`, { method: "GET", ...(analysisReceipt ? {
      analysisGetResponse: true, headers: { prefer: "count=exact" },
    } : {}) });
    const page = analysisReceipt ? response.data : response;
    if (!Array.isArray(page)) throw new Error("PostgREST 목록 응답 형식이 올바르지 않습니다.");
    if (analysisReceipt) {
      receipt.pages++;
      const meta = response.meta;
      const range = String(meta.contentRange || "");
      const match = range.match(/^(?:(\d+)-(\d+)|\*)\/(\d+)$/);
      // A short page alone is never evidence of completion. Exact total is
      // requested on this same GET; missing/unknown metadata cannot prove zero.
      if (!match) uncertain("unknown");
      else {
        const total = Number(match[3]);
        const first = match[1] == null ? null : Number(match[1]);
        const last = match[2] == null ? null : Number(match[2]);
        if (![total, first, last].filter(value => value !== null).every(Number.isSafeInteger) ||
            (page.length ? first !== offset || last < first || last - first + 1 !== page.length || last >= total : first !== null || total > offset) ||
            (receipt.total !== null && receipt.total !== total)) uncertain("inconsistent");
        if (receipt.total === null) receipt.total = total;
      }
      if ((meta.rangeUnit && meta.rangeUnit !== "items") ||
          (meta.preferenceApplied && /count=(?!exact\b)/i.test(meta.preferenceApplied)) || ![200, 206].includes(meta.status)) uncertain("inconsistent");
      if (page.length > remaining) uncertain("inconsistent");
      for (const row of page) {
        const id = row && typeof row.id === "string" ? row.id : "";
        if (!id || ids.has(id)) uncertain("inconsistent");
        ids.add(id);
      }
    }
    if (!page.length) break;
    rows.push(...page);
    offset += page.length;
    if (analysisReceipt && expectTotal !== null && (receipt.status !== "complete" || receipt.total !== expectTotal)) break;
    if (page.length < remaining) {
      if (analysisReceipt && receipt.total !== null && offset < receipt.total) uncertain("response-cap");
      break;
    }
    if (analysisReceipt && receipt.total !== null && offset >= receipt.total) break;
    if (wanted !== null && rows.length >= wanted) break;
    if (rows.length >= hardMax) {
      parsed.searchParams.set("limit", "1");
      parsed.searchParams.set("offset", String(offset));
      const probe = await supabase(env, `${parsed.pathname}${parsed.search}`, { method: "GET" });
      if (Array.isArray(probe) && probe.length) throw rowLimitExceededError(hardMax);
      break;
    }
  }
  if (analysisReceipt) {
    receipt.received = rows.length;
    if (receipt.status === "complete" && receipt.total === null) receipt.status = "unknown";
    if (receipt.status === "complete" && rows.length < receipt.total) receipt.status = "limit";
    return { rows: wanted === null ? rows : rows.slice(0, wanted), receipt };
  }
  return wanted === null ? rows : rows.slice(0, wanted);
}

// V22.9.131 (Codex 점검 2026-11-19 2번): 백업처럼 ‘그 순간의 전부’ 여야 하는 조회. fetchPostgrestRows 는 1,000건씩 offset 으로 넘겨 읽어서,
// 쪽을 넘기는 사이 다른 구성원이 앞쪽 기록을 더하면 다음 쪽 첫 줄이 이미 읽은 기록이 되고(겹침), 지우면 한 건을 건너뛴다(빠짐).
// 쪽마다 정확한 전체 건수를 함께 받아(분석 화면이 쓰는 receipt — 호출 수는 그대로) 건수가 달라지거나 같은 id 가 다시 오면 처음부터 다시 읽는다.
// attempts 번 모두 어긋나면 rows_changed_during_read 오류를 낸다 — 겹치거나 빠진 파일을 온전한 백업처럼 내려보내지 않는다.
//  - complete: 건수·범위·id 가 모두 맞았다. unknown: 서버가 건수를 주지 않았다(겹친 id 는 없다) — 견줄 것이 없어 예전처럼 받는다.
//    (V22.9.153: unknown 은 더 받지 않는다 — 아래 V22.9.153 절.)
//  - inconsistent(건수·범위가 달라짐, 같은 id)·response-cap(쪽이 서버 한도로 짧게 옴)·limit: 다시 읽는다.
//  - 쪽을 넘기는 사이 기록이 지워져 다음 쪽의 시작이 전체 건수를 넘으면 PostgREST 가 416 으로 답한다 — 바뀐 것으로 보고 다시 읽는다.
//  - 다시 읽는 중에 이 요청의 DB 호출 몫(기본 50)이 떨어지면 같은 오류로 끝낸다(쪽이 스물 몇을 넘는 가계부가 읽는 사이 바뀐 경우).
// 한 쪽으로 끝나는 조회는 읽기 한 번이라 어긋날 수 없다. 한도(maxRows)를 넘는 오류(row_limit_exceeded)와 그 밖의 오류는 그대로 올린다.
// V22.9.153 (점검 2026-12-02 4번): 건수·범위·id 만 보면 건수가 그대로인 바뀜을 놓쳤다 — 1,001건에서 첫 쪽을 읽은 뒤 다른 구성원이 첫 쪽의 기록 하나를
// 지우고 지난 날짜 기록 하나를 더하면, 지운 기록과 새 기록이 함께 담기고 내내 있던 기록 한 건이 빠진 1,001줄 파일이 200 으로 나갔다. 앞 쪽과 뒤 쪽의
// 기록을 하나씩 고친 경우도 어느 시점과도 맞지 않는 파일이었다. 그래서 여러 쪽을 읽을 때는 읽기 앞뒤에 ‘바뀜 표식’(stableReadMarkV229153)을 한 번씩
// 읽어 견주고, 다르면 처음부터 다시 읽는다(뒤 표식이 다음 읽기의 앞 표식이다).
// V22.9.153 (Codex 처음 검토): 표식은 같은 조건의 정확한 전체 건수와 마지막으로 바뀐 K줄(STABLE_READ_MARK_ROWS_V229153 — updated_at 이 늦은 차례, 같으면
// id 가 큰 차례)의 id·updated_at 차례다. 처음 고친 판은 맨 위 한 줄만 견줘 ① 건수를 주지 않는 서버에서 지우기만 한 바뀜, ② 지금 최댓값과 같은 updated_at
// 에 id 가 더 작은 새 기록, ③ 먼저 시작해 늦게 끝난 쓰기(앞 표식의 최댓값보다 이른 updated_at)를 지움과 함께 놓쳤고, ④ 앞 표식이 1,001건이어도 건수 없는
// 짧은 첫 응답(500줄)을 그대로 돌려줬다. 이제
//  - 여러 쪽 읽기는 앞뒤 표식과 모든 쪽이 정확한 건수를 줄 때만 돌려준다. 건수가 없으면 확인할 수 없어 다시 읽고, 끝내 같은 오류(rows_changed_during_read)다.
//  - 한 쪽으로 끝난 읽기는 그 응답 자체가 정확한 건수로 온전함을 보였을 때(complete — 건수 = 받은 줄 수)만 바로 돌려준다. V22.9.153 (Codex 재검토 P1):
//    건수가 빠진 응답은 앞 표식의 건수와 받은 줄 수가 같아도 뒤 표식으로 다시 확인한다 — 앞 표식(500건) 뒤에 한 건이 더해지고 응답이 건수 없이 최신 500줄만
//    오면, 내내 있던 기록 한 건이 빠진 500줄 파일이 200 이었다.
//  - 표식의 건수도 쪽처럼 정확한 건수일 때만 쓴다(Preference-Applied 가 count=exact 가 아니면 — planned·estimated — 건수가 없는 것으로 본다. 그 머리가
//    아예 없으면 쪽과 같이 청한 대로 정확한 건수로 받는다). 건수 없는 앞 표식으로는 쪽을 읽지 않는다(아래 호출).
//  - 새 기록의 updated_at 은 넣는 트랜잭션이 시작한 시각(DB 기본값 now())이고, 고칠 때마다 트리거(set_transactions_updated_at — 같은 now())가 그 시각으로
//    바꾸며, 지우면 건수가 준다. 앱 코드와 DB 함수는 이 칸을 직접 적지 않는다(2026-12-03 확인: 거래 쓰기 — 웹·카카오 저장, 고침 RPC·PATCH, 되살리기,
//    가져오기 RPC, 정기 반영, 사용자 합치기 — 는 기본값·트리거만 받고, 앱은 updated_at 을 쓰기 조건 eq 로만 쓴다). 읽는 사이 끝난 더함·고침은 뒤 표식의
//    K줄 안에 들면 차례가 달라 보이고, 지움과 더함이 짝지어 건수가 그대로여도 더함 쪽이 K줄 안에서 보인다. 한 트랜잭션에서 함께 쓴 줄(가져오기·정기 반영)은
//    같은 시각이라 id 차례로 놓인다.
//  - 남는 틈(코드로 막지 않는다 — 그래서 ‘어느 한 시점과 꼭 맞다’ 고 장담하지 않는다. 막으려면 한 스냅숏에서 읽는 DB 함수나 커밋 차례가 보장되는 변경
//    번호가 있어야 한다 — DB 변경이라 남음): 같은 조건(가계부·기간)에 쓰는 트랜잭션이 앞 표식을 읽기 전에 시작해 앞 표식 뒤에 커밋되고, 그 사이 같은
//    조건에서 나중에 시작해 먼저 커밋된 쓰기가 K줄 이상 있으면 그 쓰기의 updated_at 은 마지막으로 바뀐 K줄보다 이르다 — 뒤 표식의 K줄 밖이라 보이지 않는다.
//    그 쓰기가 고침이거나 같은 수의 지움과 짝지으면 건수도 그대로라, 지운 기록이 담기고 내내 있던 기록이 빠진 파일이 200 일 수 있다. 쓰기 하나는 요청
//    하나의 트랜잭션(ms 단위)이고 가져오기는 한 번에 1,000줄까지 한 트랜잭션이라, 한 가계부에서 백업을 읽는 사이에 긴 쓰기와 K줄 넘는 다른 쓰기가 겹칠 때만
//    생긴다. 같은 마이크로초에 따로 시작한 쓰기가 K줄 넘게 같은 시각을 가질 때도 같다. 관리자 JSON 백업의 참여자·예산·정기·분류·적립은 거래와 따로
//    읽는다(같은 시점의 묶음이 아니다).
//  - 호출: 표식은 K줄짜리 조회 한 번이다(20줄 ≈ 2KB, 쪽 1,000줄의 약 0.5%). 한 쪽으로 끝나면 앞 표식 1번만 더(건수가 빠진 응답이면 뒤 표식 1번 더),
//    여러 쪽이면 앞뒤 표식 2번을 더 부른다. 다시 읽을 때마다 모든 쪽 + 뒤 표식 1번이다. 앞 표식의 정확한 건수로 이번 읽기에 드는 호출(쪽 + 뒤 표식)을 미리
//    세어, 이 요청의 DB 호출 몫에 남은 것보다 많으면 쪽을 읽기 전에 끝낸다. 몫이 모자라 끝날 때는 그 크기를 처음부터 읽어도 이 요청의 몫을 넘으면 ‘너무
//    크다’(rowBudgetExceededError — 호출부가 범위를 좁혀 달라고 알린다), 아니면 ‘읽는 사이 바뀌었다’(status budget)다. 한도(maxRows)를 넘는 건수도 쪽을
//    읽기 전에 같은 한도 오류로 끝낸다. V22.9.153 (Codex 재검토 P2): 쪽의 정확한 건수가 앞 표식과 다르면 그 쪽에서 멈추고(expectTotal) 새 건수로 남은 몫을
//    다시 센다 — 예전에는 44,000건 표식 뒤 한 건이 늘면 45쪽을 다 읽은 뒤 뒤 표식에서 몫이 떨어져 500 이었다. 건수 없는 앞 표식이면 쪽을 읽지 않고 표식만
//    다시 읽는다 — 예전에는 표식의 건수 머리만 빠진 46,001건을 끝까지 읽다가 500 이었다. 그 밖에 이 읽기 안에서 몫이 떨어지면 같은 두 오류로 바꿔 올린다
//    (부르는 곳의 일반 오류 화면으로 가지 않는다).
function rowsChangedDuringReadError(status = "") {
  return Object.assign(new Error("조회하는 동안 기록이 바뀌어 전체를 한 번에 읽지 못했습니다. 잠시 후 다시 시도해 주세요."), { name: "RowsChangedDuringReadError", code: "rows_changed_during_read", status });
}

function isRowsChangedDuringReadError(error) {
  return error?.code === "rows_changed_during_read";
}

// V22.9.153 (Codex 처음 검토): 바뀜 표식이 읽는 ‘마지막으로 바뀐 줄’ 수(K). 한 줄이면 같은 시각·더 작은 id 의 새 기록과 늦은 커밋이 맨 위 줄 밑에 숨었다.
// 20줄이면 그런 쓰기는 그보다 늦게 시작해 먼저 끝난 줄이 20줄 이상일 때만 숨는다 — 한 가계부에서 한 쓰기가 진행되는 몇 ms 사이에 따로 끝나는 쓰기는 그만큼
// 없고, 남는 것은 긴 쓰기(1,000줄 가져오기 등)가 끝나기 전에 같은 가계부에서 20줄 넘게 따로 쓰고 끝난 경우뿐이다(위 ‘남는 틈’ — 숨은 쓰기가 고침이거나 같은
// 수의 지움과 짝질 때만 건수까지 같다). 응답은 20줄 ≈ 2KB 라 해석 비용도 작다.
const STABLE_READ_MARK_ROWS_V229153 = 20;

// V22.9.153: 바뀜 표식 — path 와 같은 조건(가계부·기간·구분)의 정확한 전체 건수와, 마지막으로 바뀐 K줄의 id·updated_at 차례(updated_at 이 늦은 차례,
// 같으면 id 가 큰 차례). 서버가 건수를 주지 않거나 건수와 받은 줄(범위)이 맞지 않으면 total 은 null 이다 — 그런 표식으로는 어떤 읽기도 확인하지 않는다.
// V22.9.153 (Codex 재검토): 쪽(fetchPostgrestRows)과 같이 Range-Unit·Preference-Applied·상태도 본다 — 추정 건수(count=planned·estimated)도 null 이다.
// 예전에는 count=planned 의 60,100 을 믿고 실제로는 1,001건인 백업을 ‘너무 크다’ 로 끝냈다.
async function stableReadMarkV229153(env, path) {
  const parsed = new URL(String(path || ""), "https://postgrest.local");
  parsed.searchParams.set("select", "id,updated_at");
  parsed.searchParams.set("order", "updated_at.desc,id.desc");
  parsed.searchParams.set("limit", String(STABLE_READ_MARK_ROWS_V229153));
  parsed.searchParams.delete("offset");
  const response = await supabase(env, `${parsed.pathname}${parsed.search}`, { method: "GET", analysisGetResponse: true, headers: { prefer: "count=exact" } });
  const data = response?.data;
  if (!Array.isArray(data)) throw new Error("PostgREST 목록 응답 형식이 올바르지 않습니다.");
  const meta = response.meta || {};
  const match = String(meta.contentRange || "").match(/^(?:(\d+)-(\d+)|\*)\/(\d+)$/);
  let total = match ? Number(match[3]) : null;
  if (total !== null && (!Number.isSafeInteger(total) || data.length !== Math.min(total, STABLE_READ_MARK_ROWS_V229153) ||
      (data.length ? Number(match[1]) !== 0 || Number(match[2]) !== data.length - 1 : match[1] != null) ||
      (meta.rangeUnit && meta.rangeUnit !== "items") || (meta.preferenceApplied && /count=(?!exact\b)/i.test(meta.preferenceApplied)) ||
      ![200, 206].includes(meta.status))) total = null;
  return { total, seq: data.map((row) => `${String(row?.id ?? "")}|${String(row?.updated_at ?? "")}`).join("\n") };
}

function sameStableReadMarkV229153(before, after) {
  return !!before && !!after && before.total !== null && before.total === after.total && before.seq === after.seq;
}

async function fetchStableRowsV229131(env, path, { maxRows = 100000, attempts = 3 } = {}) {
  let status = "";
  let mark = null;
  // V22.9.153 (Codex 재검토 P2): 몫이 모자라 끝날 때 ‘너무 크다’ 와 ‘읽는 사이 바뀌었다’ 를 가르려고, 마지막으로 본 정확한 건수(known)와 이 읽기에서 바뀜을
  // 본 적이 있는지(changed)를 둔다. 이 요청에 남은 몫은 읽기를 시작할 때(startLeft)와 지금(left) 둘로 본다.
  let known = null;
  let changed = false;
  const hardMax = Math.max(1000, Math.floor(Number(maxRows || 100000)));
  const budget = env?.__AB_DB_BUDGET;
  const left = () => (budget ? budget.limit - Math.max(0, Number(budget.reserved || 0)) - budget.used : Infinity);
  const startLeft = left();
  const pagesOf = (total) => Math.max(1, Math.ceil(total / 1000));
  // 표식 다음에 드는 호출: 쪽 + 여러 쪽이면 뒤 표식.
  const readCost = (total) => pagesOf(total) + (pagesOf(total) > 1 ? 1 : 0);
  // 그 크기를 처음부터(앞 표식부터) 읽어도 이 요청의 몫을 넘으면 ‘너무 크다’ — 범위를 좁혀야 한다. 아니면 ‘읽는 사이 바뀌었다’ — 잠시 뒤 다시 받으면 된다.
  // 건수를 모른 채(바뀜도 못 본 채) 몫이 떨어졌으면 표식도 읽지 못한 것이라 ‘너무 크다’ 다(모든 가계부 백업처럼 거래 앞에서 몫을 쓴 요청).
  const outOfBudget = (total) => (total !== null && 1 + readCost(total) > startLeft) || (total === null && !changed)
    ? rowBudgetExceededError(total) : rowsChangedDuringReadError("budget");
  try {
    for (let attempt = 1; attempt <= Math.max(1, attempts); attempt += 1) {
      if (!mark) mark = await stableReadMarkV229153(env, path);
      // V22.9.153 (Codex 재검토 P2): 건수 없는(추정 건수 포함) 표식으로는 이번 읽기에 드는 호출을 셀 수도, 끝난 뒤 견줄 수도 없다 — 쪽을 읽지 않고 표식만
      // 다시 읽는다. 끝내 건수가 없으면 ‘읽는 사이 바뀌었다’ 와 같은 오류로 끝난다(파일을 만들지 않는다).
      if (mark.total === null) {
        status = "unknown";
        mark = null;
        continue;
      }
      known = mark.total;
      // V22.9.153 (Codex 처음 검토 P2): 앞 표식의 정확한 건수로 미리 본다. 한도(maxRows)를 넘으면 쪽을 읽지 않고 예전과 같은 한도 오류로, 이번 읽기에 드는
      // 호출(쪽 + 여러 쪽이면 뒤 표식)이 이 요청의 DB 호출 몫에 남은 것보다 많으면 쪽을 읽기 전에 끝낸다(outOfBudget).
      if (mark.total > hardMax) throw rowLimitExceededError(hardMax);
      if (readCost(mark.total) > left()) throw outOfBudget(mark.total);
      let result;
      try { result = await fetchPostgrestRows(env, path, { maxRows, analysisReceipt: true, expectTotal: mark.total }); }
      catch (err) {
        if (!/^Supabase 416\b/.test(String(err?.message || ""))) throw err;
        status = "range";
        changed = true;
        mark = null;
        continue;
      }
      const { rows, receipt } = result;
      if (receipt.total !== null && receipt.total !== mark.total) {
        // V22.9.153 (Codex 재검토 P2): 쪽의 정확한 건수가 앞 표식과 다르다 — 그 사이 바뀌었다(fetchPostgrestRows 는 그 쪽에서 멈췄다). 그 한 응답이 정확한
        // 건수로 전부였으면 한 시점의 전부다. 아니면 새 건수로 한도·남은 몫을 다시 보고 처음부터 다시 읽는다.
        changed = true;
        known = receipt.total;
        if (receipt.status === "complete" && receipt.pages <= 1) return rows;
        if (receipt.total > hardMax) throw rowLimitExceededError(hardMax);
        if (1 + readCost(receipt.total) > left()) throw outOfBudget(receipt.total);
        status = "changed";
        mark = null;
        continue;
      }
      // 한 쪽으로 끝났고 그 응답이 정확한 건수로 온전함을 보였으면(complete) 그 한 번의 SELECT 가 한 시점이다 — 뒤 표식을 읽지 않는다.
      if (receipt.status === "complete" && receipt.pages <= 1) return rows;
      // V22.9.153 (Codex 처음 검토): 여러 쪽은 모든 쪽과 앞 표식이 정확한 건수를 줄 때만 확인할 수 있다. V22.9.153 (Codex 재검토 P1): 건수가 빠진 한 쪽 응답은
      // 받은 줄 수가 앞 표식의 건수와 같을 때만 뒤 표식으로 확인한다. 그 밖(건수 없는 여러 쪽·범위 어긋남·잘린 응답)은 뒤 표식을 읽지 않고 다시 읽는다.
      const checkable = receipt.status === "complete" || (receipt.status === "unknown" && receipt.pages <= 1 && rows.length === mark.total);
      if (!checkable) {
        if (receipt.status === "inconsistent") changed = true;
        status = receipt.status;
        mark = null;
        continue;
      }
      const after = await stableReadMarkV229153(env, path);
      // 앞뒤 표식(정확한 건수·마지막으로 바뀐 K줄)이 같고 받은 줄 수가 그 건수와 같을 때만 돌려준다. 다르면 그 사이 누가 더하거나 고치거나 지웠다 —
      // 처음부터 다시 읽는다(뒤 표식이 다음 읽기의 앞 표식이다).
      if (sameStableReadMarkV229153(mark, after) && rows.length === mark.total) return rows;
      if (after.total !== null) { changed = true; known = after.total; }
      status = receipt.status === "complete" ? "changed" : "unknown";
      mark = after;
    }
    throw rowsChangedDuringReadError(status);
  } catch (err) {
    // V22.9.153 (Codex 재검토 P2): 이 읽기 안에서 DB 호출 몫이 떨어지면(뒤 표식·다시 읽기·조회 재시도) 부르는 곳이 알리는 두 오류로 바꾼다 — 예전에는 첫
    // 읽기의 몫 부족이 그대로 올라가 500 이었다.
    if (String(err?.code || "") !== "supabase_subrequest_budget_before_dispatch") throw err;
    throw outOfBudget(known);
  }
}

// 분석 화면용 범위 조회. 한도+1건을 받아 잘렸는지 함께 돌려준다. 합계·리포트·백업에는 쓰지 않는다(QA B05).
async function fetchAnalysisRowsRange(env, options = {}, limit = 6000) {
  const rows = await fetchAdminRowsRange(env, { ...options, limit: limit + 1, complete: false });
  return rows.length > limit ? { rows: rows.slice(0, limit), truncated: true } : { rows, truncated: false };
}

async function supabaseExactCount(env, path, { timeoutMs } = {}) {
  const parsed = new URL(String(path || ""), "https://postgrest.local");
  if (!parsed.searchParams.has("select")) parsed.searchParams.set("select", "id");
  parsed.searchParams.set("limit", "1");
  const headers = new Headers({ prefer: "count=exact", "range-unit": "items" });
  // HEAD uses the same read deadline and monitor accounting as ordinary GETs.
  const response = await supabase(env, `${parsed.pathname}${parsed.search}`, { method: "HEAD", headers, rawHeadResponse: true, timeoutMs });
  if (response.ok) {
    const range = String(response.headers.get("content-range") || "");
    const match = range.match(/\/(\d+)$/);
    if (match) return Number(match[1]);
  } else if (![405, 501].includes(response.status)) {
    throw new Error(`Supabase count ${response.status}`);
  }

  // 일부 프록시·로컬 에뮬레이터는 HEAD 요청을 처리하면서도
  // content-range 헤더를 제거한다. 화면 전체를 실패시키지 않고 같은
  // 필터를 페이지 단위로 조회하되, 안전 상한을 넘으면 명시적으로 중단한다.
  parsed.searchParams.delete("limit");
  parsed.searchParams.delete("offset");
  const rows = await fetchPostgrestRows(env, `${parsed.pathname}${parsed.search}`, {
    pageSize: 1000,
    maxRows: 100000,
  });
  return rows.length;
}

async function countHouseholdTransactions(env, householdId) {
  if (!householdId) return 0;
  return supabaseExactCount(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(householdId)}&select=id`);
}

// V22.9.77 감사 B-5: 이름이 같은 사람이 요약·정산·기록 목록에서 한 사람처럼 보였다. 단톡방 구성원은 payload 에 별명이 없어
// 모두 ‘카카오사용자’라서 "카카오사용자: 36,000원" 한 줄, "카카오사용자 → 카카오사용자" 송금 제안이 나왔다.
// 같은 이름이 둘 이상이면 넘겨받은 순서대로 ‘이름 1’·‘이름 2’를 붙인다. 다른 사람이 이미 쓰는 이름(예: 별명 ‘카카오사용자 1’)은
// 건너뛰고, 이름이 하나뿐이면 그대로 둔다. reserved 는 이 목록 밖에서 이미 쓰는 이름이다(겹치면 하나뿐이어도 번호를 붙인다).
// 돌려주는 Map 은 id → 겹치지 않는 이름이다.
function distinctPersonLabels(entries = [], reserved = new Set()) {
  const labels = new Map();
  const groups = new Map();
  for (const entry of safeArray(entries)) {
    const id = String(entry?.id ?? "").trim();
    if (!id || labels.has(id)) continue;
    const label = String(entry?.label || "").trim() || "구성원";
    labels.set(id, label);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(id);
  }
  const taken = new Set([...reserved, ...labels.values()]);
  for (const [label, ids] of groups) {
    if (ids.length < 2 && !reserved.has(label)) continue;
    let n = 0;
    for (const id of ids) {
      let candidate = "";
      do { n += 1; candidate = `${label} ${n}`; } while (taken.has(candidate));
      taken.add(candidate);
      labels.set(id, candidate);
    }
  }
  return labels;
}

// V22.9.152: 지금 구성원의 이름 — 번호는 ‘기본 이름이 같은 사람끼리의 참여 순서’ 로 매기고, 별명을 정한 사람도 그 자리를 그대로 차지한다.
// 그래서 누가 이름을 바꿔도 다른 사람의 번호가 당겨지지 않는다(예전에는 보이는 이름끼리 묶어, 앞사람이 이름을 바꾸면 그 묶음에서 빠져 뒤 사람 번호가
// 한 칸씩 당겨졌고 기록에는 사람 id 만 있어 지난 기록의 이름까지 바뀌어 보였다 — 정산의 ‘카카오사용자 1’ 이 받는 사람에서 보내는 사람으로 바뀌었다).
// 별명이 없는 사람은 그 번호 이름, 별명을 정한 사람은 별명이다. 예전에 저장된 별명끼리 겹치거나 별명이 다른 사람의 번호 이름과 같으면 별명 쪽에
// 번호를 붙인다(distinctPersonLabels 의 reserved). 아무도 별명을 정하지 않은 가계부는 예전과 같은 이름이다.
function currentMemberLabelsV229152(entries = []) {
  const structural = distinctPersonLabels(entries.map((item) => ({ id: item.id, label: item.base })));
  const fixed = new Set(entries.filter((item) => !item.alias).map((item) => structural.get(item.id)));
  const aliased = distinctPersonLabels(entries.filter((item) => item.alias).map((item) => ({ id: item.id, label: item.alias })), fixed);
  return new Map(entries.map((item) => [item.id, item.alias ? aliased.get(item.id) : structural.get(item.id)]));
}

// 번호는 지금 구성원끼리 참여 순서(가계부에 들어온 시각, fetchHouseholdMembers 와 같은 비교)로 매긴다. 부르는 쪽이 명단을
// 어떤 순서로 넘겨도, 나간 사람(role "left", fetchFormerSpenderMembers)을 섞어 넘겨도 같은 사람은 요약·정산·기록 목록에서
// 같은 이름을 받는다. 나간 사람은 나간 사람끼리 번호를 매기고(정산의 formerMap 과 같다), 지금 구성원과 이름이 겹치면
// 정산의 D-20 규칙처럼 ‘이름(나간 구성원)’으로 쓴다. 겹치지 않으면 예전처럼 기록 당시 이름 그대로다.
// V22.9.152: 지금 구성원의 번호 규칙은 currentMemberLabelsV229152 다(나간 사람 쪽은 예전 그대로).
function memberNameMap(members = []) {
  const ordered = safeArray(members)
    .map((member, index) => ({ member, index }))
    .filter(({ member }) => member && member.user_id)
    .sort(memberJoinOrderV229152);
  const entry = ({ member }) => ({ id: String(member.user_id).trim(), label: String(member.nickname || "").trim() || "구성원" });
  const current = ordered.filter(({ member }) => member.role !== "left").map((item) => ({ ...entry(item), ...memberLabelPartsV229152(item.member) }));
  const currentLabels = currentMemberLabelsV229152(current);
  const reserved = new Set([...current.map((item) => item.label), ...currentLabels.values()]);
  const departedRaw = ordered.filter(({ member }) => member.role === "left").map(entry);
  const departedNumbered = distinctPersonLabels(departedRaw);
  const departed = departedRaw.map((item) => {
    const label = departedNumbered.get(item.id) || item.label;
    return { id: item.id, label: reserved.has(item.label) || reserved.has(label) ? `${label}(나간 구성원)` : label };
  });
  const map = Object.create(null);
  for (const [id, label] of currentLabels) map[id] = label;
  for (const [id, label] of distinctPersonLabels(departed, reserved)) if (!(id in map)) map[id] = label;
  return map;
}

// V22.9.152 검토: 참여 순서 — 들어온 시각, 같은 시각이면 사용자 id(명단 조회·방 스냅숏의 order=created_at.asc,user_id.asc 와 같은 비교), 시각이 없는
// 줄(나간 사람)끼리는 넘겨받은 순서. 예전에는 같은 시각이면 넘겨받은 순서여서, 같은 시각에 들어온 두 사람의 번호가 명단을 읽은 곳에 따라 뒤바뀔 수 있었다.
function memberJoinOrderV229152(a, b) {
  const at = String(a.member.created_at || "");
  const bt = String(b.member.created_at || "");
  if (at !== bt) return at.localeCompare(bt);
  const au = String(a.member.user_id || "");
  const bu = String(b.member.user_id || "");
  if (at && au !== bu) return au < bu ? -1 : 1;
  return a.index - b.index;
}

// V22.9.152 검토: 이 판 전(V22.9.151 까지)의 지금 구성원 이름표 — 보이는 이름(저장된 별명 그대로, 없으면 사용자 이름·역할 기본값)끼리 참여 순서 번호.
// 그 판들이 내보낸 백업의 지출자 칸이 지금 규칙과 다른 사람을 가리키는지 볼 때만 쓴다(backup-import). 나간 사람은 넣지 않는다.
function legacyMemberVisibleNameV229151(member = {}) {
  return String(member.storedAliasV229152 || "").trim()
    || String(typeof member.base_nickname === "string" ? member.base_nickname : member.nickname || "").trim()
    || (member.role === "owner" ? "관리자" : "구성원");
}

function legacyMemberOrderV229151(members = []) {
  return safeArray(members)
    .map((member, index) => ({ member, index }))
    .filter(({ member }) => member && member.user_id && member.role !== "left")
    .sort(memberJoinOrderV229152);
}

function legacyMemberLabelsV229151(members = []) {
  const ordered = legacyMemberOrderV229151(members);
  const map = Object.create(null);
  for (const [id, label] of distinctPersonLabels(ordered.map((item) => ({ id: String(item.member.user_id).trim(), label: legacyMemberVisibleNameV229151(item.member) })))) map[id] = label;
  return map;
}

// V22.9.152 재검토: 이 판 전 이름표마다 그 이름표였을 수 있는 사람(Map 이름표 → 사람 id 목록). 그 판들은 같은 시각에 들어온 사람끼리의 순서를
// DB 가 돌려준 순서로 매겼다(정해진 순서가 아니었다) — 보이는 이름과 참여 시각이 같은 사람들이 차지한 번호들은 그중 누구의 것이었는지 알 수 없어
// 그 번호마다 그 사람들을 모두 후보로 둔다(같은 묶음 안에서 순서만 바뀌면 번호 묶음은 같고 누가 받는지만 바뀐다). 가져오기만 쓴다.
function legacyMemberLabelCandidatesV229152(members = []) {
  const labels = legacyMemberLabelsV229151(members);
  const runs = new Map();
  for (const { member } of legacyMemberOrderV229151(members)) {
    const id = String(member.user_id).trim();
    const run = `${legacyMemberVisibleNameV229151(member)}\u0000${String(member.created_at || "")}`;
    if (!runs.has(run)) runs.set(run, []);
    if (!runs.get(run).includes(id)) runs.get(run).push(id);
  }
  const out = new Map();
  for (const ids of runs.values()) {
    for (const id of ids) {
      const label = labels[id];
      if (!label) continue;
      if (!out.has(label)) out.set(label, []);
      for (const candidate of ids) if (!out.get(label).includes(candidate)) out.get(label).push(candidate);
    }
  }
  return out;
}

// V22.9.77 감사 B-5: 카카오 요약의 지출자별 합계에 쓰는 이름. 정산(buildSettlementModel, V22.9.58 지문으로 고정)과 같은 규칙이다 —
// 지금 구성원은 memberNameMap(같은 이름이면 참여 순서 번호), 나간 사람은 V22.9.76 D-20 규칙(‘별명(나간 구성원)’,
// 이름을 모르면 ‘이전 구성원’·‘이전 구성원 N’). 끝에 한 번 더 겹치지 않게 맞춘다(별명을 일부러 ‘이전 구성원’처럼 지은 경우).
function householdPersonLabels(members = [], formerMembers = [], ids = []) {
  const memberMap = memberNameMap(members);
  const formerMap = memberNameMap(safeArray(formerMembers));
  const list = [...new Set(safeArray(ids).map((id) => String(id ?? "").trim()).filter(Boolean))];
  const departedIds = list.filter((id) => !memberMap[id]);
  const departedName = (id) => formerMap[id] ? `${formerMap[id]}(나간 구성원)` : departedIds.length > 1 ? `이전 구성원 ${departedIds.indexOf(id) + 1}` : "이전 구성원";
  return distinctPersonLabels(list.map((id) => ({ id, label: memberMap[id] || departedName(id) })));
}

function attachSpenderNames(rows = [], members = []) {
  const map = memberNameMap(members);
  return (rows || []).map((t) => ({
    ...t,
    spender_name: t.user_id ? (map[t.user_id] || "이전 구성원") : "미지정",
  }));
}

// V22.9.37 감사 H11: 가계부에서 나가면 참여 행은 지워지지만(RPC) 사용자 행과 기록은 남는다. 참여 명단에 없는 지출자는
// 사용자 행의 이름을 한 번에 읽어 기록 당시 이름으로 보여 주고, 그것도 없을 때만 "이전 구성원"이다.
// V22.9.40 A4: 홈 피드도 같은 조회를 쓰도록 조회 부분을 나눴다. 명단에 없는 지출자가 없으면 DB 를 부르지 않고 빈 목록,
// 조회에 실패해도 빈 목록이다(부르는 쪽은 예전 문구로 그린다). 돌려주는 줄(role "left")은 이름 맵에만 쓰고 지출자 선택지에는 넣지 않는다.
async function fetchFormerSpenderMembers(env, rows = [], members = []) {
  const known = memberNameMap(members);
  const missing = [...new Set(safeArray(rows).map((t) => String(t?.user_id || "").trim()).filter((id) => id && !known[id]))];
  if (!missing.length) return [];
  let users = [];
  try {
    users = await fetchRowsByPlainIds(env, "users", missing, "id,nickname");
  } catch (_) {
    users = [];
  }
  return safeArray(users)
    .filter((user) => user?.id && String(user.nickname || "").trim())
    .map((user) => ({ user_id: String(user.id), nickname: String(user.nickname).trim(), role: "left" }));
}

async function attachSpenderNamesWithHistory(env, rows = [], members = []) {
  const former = await fetchFormerSpenderMembers(env, rows, members);
  return attachSpenderNames(rows, former.length ? [...safeArray(members), ...former] : members);
}

function renderSpenderOptions(members = [], selected = "", blankLabel = "지출자 미지정") {
  const opts = [`<option value=""${!selected ? " selected" : ""}>${escapeHtml(blankLabel)}</option>`];
  // V22.9.77 감사 B-5: 이름이 같은 구성원(‘카카오사용자’ 여럿)도 고를 수 있게 요약·정산과 같은 구분 이름을 쓴다.
  const names = memberNameMap(members);
  for (const m of members) {
    if (!memberCanBeSpender(m)) continue;
    opts.push(`<option value="${escapeHtml(m.user_id)}"${selected === m.user_id ? " selected" : ""}>${escapeHtml(names[m.user_id] || m.nickname || "구성원")} (${escapeHtml(userHouseholdRoleLabel(m.role || "member"))})</option>`);
  }
  return opts.join("");
}

// V22.9.131: stable — 백업 파일용(fetchStableRowsV229131). 화면·합계는 예전 그대로 읽는다.
// V22.9.153 (Codex 처음 검토 P2): 백업 파일(stable)은 DB 조건으로 같게 옮길 수 있는 거름을 쪽·바뀜 표식이 함께 쓰는 조건에 넣는다 — 거른 뒤 남지 않을
// 기록이 읽는 사이 바뀌어도 ‘바뀌었다’ 로 다시 읽거나 끝나지 않게. 분류·결제수단 하나와 꼭 같음(eq)은 그대로 옮기고, 가져오기 이력(importSourcesOnly)은
// source 의 넓은 조건(like 의 ‘_’ 는 아무 한 글자 — 더 많이 맞을 뿐)으로 줄인 뒤 아래에서 예전 판정으로 다시 거른다. 남음: 검색어(q — 여러 칸을 이은 글에서
// 대소문자 없이 찾는다·PostgREST 조건 글자 이스케이프)·‘__missing’(빈 칸·앞뒤 공백·‘기타’ 등 여러 말)·정리 상태(quality)는 같은 뜻의 DB 조건으로 옮길 수
// 없어 예전처럼 읽은 뒤 거른다 — 그런 관리자 CSV 는 걸러지지 않는 기록이 바뀌어도 다시 읽는다.
async function fetchAdminRows(env, { month, householdId, type = "all", date = "", q = "", quality = "all", category = "", payment_method = "", stable = false, importSourcesOnly = false }) {
  const start = `${month}-01`;
  const end = nextMonthStart(month);
  const params = new URLSearchParams();
  params.set("select", "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,raw_text,created_at");
  params.set("transaction_date", `gte.${start}`);
  params.append("transaction_date", `lt.${end}`);
  if (householdId) params.set("household_id", `eq.${householdId}`);
  if (type === "income" || type === "expense") params.set("type", `eq.${type}`);
  if (date) params.set("transaction_date", `eq.${date}`);
  // 빈칸이 든 값은 옮기지 않는다 — 쪽 읽기가 주소를 다시 만들 때 빈칸이 ‘+’ 로 적혀(URLSearchParams) 서버마다 읽는 법이 다를 수 있다. 그런 값은 예전처럼
  // 읽은 뒤 거른다(아래 거름은 어느 쪽이든 그대로 한 번 더 건다).
  if (stable && category && category !== "__missing" && !/\s/.test(category)) params.set("category", `eq.${category}`);
  if (stable && payment_method && payment_method !== "__missing" && !/\s/.test(payment_method)) params.set("payment_method", `eq.${payment_method}`);
  if (stable && importSourcesOnly) params.set("or", "(source.like.*backup_import_*,source.eq.my_import)");
  params.set("order", "transaction_date.desc,created_at.desc,id.desc");
  let rows = stable ? await fetchStableRowsV229131(env, `/rest/v1/transactions?${params.toString()}`) : await fetchPostgrestRows(env, `/rest/v1/transactions?${params.toString()}`);
  const needle = String(q || "").trim().toLowerCase();
  if (needle) rows = rows.filter((t) => String(`${t.memo || ""} ${t.category || ""} ${t.payment_method || ""} ${t.raw_text || ""}`).toLowerCase().includes(needle));
  if (category) {
    rows = rows.filter((t) => category === "__missing" ? isMissingCategory(t.category) : String(t.category || "") === category);
  }
  if (payment_method) {
    rows = rows.filter((t) => payment_method === "__missing" ? isMissingPayment(t.payment_method) : String(t.payment_method || "") === payment_method);
  }
  if (quality === "missing_category") rows = rows.filter((t) => isMissingCategory(t.category));
  if (quality === "missing_payment") rows = rows.filter((t) => t.type === "expense" && isMissingPayment(t.payment_method));
  if (quality === "missing_any") rows = rows.filter((t) => isMissingCategory(t.category) || (t.type === "expense" && isMissingPayment(t.payment_method)));
  if (quality === "kakao_only") rows = rows.filter((t) => String(t.source || "").includes("kakao"));
  if (quality === "web_only") rows = rows.filter((t) => String(t.source || "").includes("web"));
  return rows;
}

// complete(기본)는 한도를 넘는 기록이 있으면 조용히 자르지 않고 row_limit_exceeded 오류를 낸다(QA B05).
// 합계·리포트·백업·검색은 이 방식이어야 한다. complete:false 는 호출부가 한도+1건을 받아 잘림을 직접
// 감지하고 화면에 알리는 경우(분석 화면)나 일부여도 되는 추정(반복 거래 후보)에만 쓴다.
// V22.9.131: stable(complete 일 때만) — 백업 파일용(fetchStableRowsV229131). 리포트·검색·합계는 예전 그대로 읽는다.
async function fetchAdminRowsRange(env, { householdId = "", start = "", end = "", type = "all", limit = 6000, complete = true, analysisReceipt = false, stable = false }) {
  const params = new URLSearchParams();
  params.set("select", "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,raw_text,created_at");
  if (start) params.set("transaction_date", `gte.${start}`);
  if (end) params.append("transaction_date", `lt.${end}`);
  if (householdId) params.set("household_id", `eq.${householdId}`);
  if (type === "income" || type === "expense") params.set("type", `eq.${type}`);
  params.set("order", "transaction_date.desc,created_at.desc,id.desc");
  const rowLimit = Math.max(100, Math.min(Number(limit || 6000), 100000));
  const path = `/rest/v1/transactions?${params.toString()}`;
  if (complete && stable) return fetchStableRowsV229131(env, path, { maxRows: rowLimit });
  return complete
    ? fetchPostgrestRows(env, path, { maxRows: rowLimit })
    : fetchPostgrestRows(env, path, { limit: rowLimit, maxRows: rowLimit, analysisReceipt });
}
// V22.9.163(Codex 처음 검토 P2-1): 카카오 ‘지난주 요약’ 한 장의 기록 읽기. 예전 읽기(위 fetchAdminRowsRange — 지난주 [split, end), 1,000행 쪽, 거래 날짜 내림차순,
// 6,000행 상한)와 같은 칸·같은 차례로 시작만 지지난주 첫날(start)로 앞당겨 읽되, 지난주를 다 읽은 쪽에서 멈춘다 — 지지난주를 읽으려고 쪽을 더 넘기지 않는다.
// 차례가 거래 날짜 내림차순이라 다 찬 쪽의 마지막 줄이 split 앞이면 지난주는 모두 읽혔다. 그래서 GET 수는 예전 읽기와 같다(지난주 N행이면 floor(N/1000)+1,
// 6,000행이면 상한 확인 하나 더). 지난주가 6,000행을 넘으면 예전처럼 row_limit_exceeded 를 던진다. priorComplete = 지지난주까지 끝까지 읽었는가(마지막 쪽이
// 다 차지 않았거나 상한 확인이 빈 답) — 아니면 부르는 곳은 지지난주 대비 줄을 빼야 한다(일부 기록으로 견주지 않는다).
async function fetchLastWeekPairRowsV229163(env, { householdId = "", start = "", split = "", end = "" } = {}) {
  const params = new URLSearchParams();
  params.set("select", "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,raw_text,created_at");
  if (start) params.set("transaction_date", `gte.${start}`);
  if (end) params.append("transaction_date", `lt.${end}`);
  if (householdId) params.set("household_id", `eq.${householdId}`);
  params.set("order", "transaction_date.desc,created_at.desc,id.desc");
  const size = 1000, hardMax = 6000;
  const rows = [];
  let offset = 0;
  while (true) {
    params.set("limit", String(size));
    params.set("offset", String(offset));
    const page = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" });
    if (!Array.isArray(page)) throw new Error("PostgREST 목록 응답 형식이 올바르지 않습니다.");
    rows.push(...page);
    offset += page.length;
    if (page.length < size) return { rows, priorComplete: true };
    if (String(page[page.length - 1]?.transaction_date || "") < String(split)) return { rows, priorComplete: false };
    if (rows.length >= hardMax) {
      params.set("limit", "1");
      params.set("offset", String(offset));
      const probe = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" });
      const next = Array.isArray(probe) ? probe[0] : null;
      if (next && String(next.transaction_date || "") >= String(split)) throw rowLimitExceededError(hardMax);
      return { rows, priorComplete: !next };
    }
  }
}
// @build:exports-start
export {
  adminExactCountV229154, attachSpenderNames, attachSpenderNamesWithHistory, bestRoleFromRows,
  completeSpenderMembersV229154, countHouseholdTransactions, dedupeMemberRowsByKey,
  distinctPersonLabels, fetchAdminHouseholds, fetchAdminRows, fetchAdminRowsRange,
  fetchAnalysisRowsRange, fetchFormerSpenderMembers, fetchHouseholdMemberCounts,
  fetchHouseholdMembers, fetchLastWeekPairRowsV229163, fetchMemberAliasMap, fetchPostgrestRows,
  fetchRowsByPlainIds, getScopedHouseholdsForPage, householdPersonLabels,
  isDefaultMemberNameShapeV229152, isRowLimitExceededError, isRowsChangedDuringReadError,
  legacyMemberLabelCandidatesV229152, memberAliasSettingsKey, memberNameMap,
  normalizeMemberAliasMap, renderSpenderOptions, roleRank, roomViewRoleV229130,
  roomViewScopeForV229130, saveMemberAlias, selectRequestedScopedHousehold, settleAllInOrderV229158,
  supabaseExactCount, usableMemberAliasV229152, withRequestedAdminHouseholdsV229154,
};
// @build:exports-end
