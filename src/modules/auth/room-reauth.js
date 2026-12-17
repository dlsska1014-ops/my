// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import {
  base64UrlDecodeText, base64UrlEncode, constantTimeTextEqual, getCookie, htmlResponse,
  redirectResponse, redirectResponseWithCookies,
} from "../runtime/http.js";
import { hmacSha256, recordAuthAttempt, sha256Hex } from "./crypto-admin-session.js";
import { safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import { safeObject } from "../admin/backup-compare.js";
import { userSessionSecret, verifyUserSession } from "./user-session.js";
import {
  fetchUserIdentityLinksForUserV229175, householdDeleteReauthCookieName, makeCredentialProof,
  makeHouseholdDeleteReauthToken, readPurposeToken, signedPurposeToken,
} from "./identity-reauth.js";
import { fetchUserById } from "../data/users-household-create.js";
import { addQueryToUrl } from "./local-login-pages.js";
import { kakaoText } from "../kakao/response-builders.js";
import { postgrestQuotedValueV22979 } from "../kakao/edit-session-v4.js";
import { kakaoGroupFirstKeys } from "../kakao/group-links-first-record.js";
import {
  getKakaoIdentityAliases, getKakaoNickname, getKakaoUserKey, hasChatFirstKakaoIdentity,
  trustedChatFirstSkillCaller,
} from "../kakao/identity-chat-first.js";
import { ensureUser, readHouseholdRoleOrFailure } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.154 카카오톡에서 본인 확인(사용자 결정 2026-12-03 — 방에서만 쓰는 계정의 본인 확인은 ‘방에서 번호 보내기’).
// 오픈채팅방에서 만든 가계부의 소유자(카카오 로그인·비밀번호 없는 방 계정)는 웹에서 가계부를 지우거나 소유자를 넘길 수 없었다 — 본인 확인 길이
// 카카오 로그인(그 계정에 없음)과 1:1 웹 연결 코드(1:1 계정으로 로그인시킴)뿐이었다. 이 모듈은 그 계정이 카카오톡에서 말한다는 사실로 확인한다.
//  1) 웹(POST /my/room-reauth/start): 6자리 번호를 만들고 설정 표 한 줄(room_reauth_v229154:<사용자 id>, 사람마다 하나 — 새로 시작하면 덮어씀)에
//     번호의 HMAC·용도·가계부·브라우저 표의 해시·만료(10분)·틀린 횟수·확인 시각을 적는다. 번호 원문은 저장하지 않는다. 브라우저 표(128비트)와 번호는
//     이 브라우저의 쿠키(ab_room_reauth, HttpOnly)에만 있다. 번호 화면은 GET /my/room-reauth.
//  2) 봇(‘본인확인 123456’): 앞의 @말해가계부 부름을 뺀 말 전체가 ‘본인확인 + 6자리’ 일 때만 받고(지출 문장을 가로채지 않게), 그때는 기록 해석·
//     되풀이 막기·늦은 답보다 먼저다(kakao/skill-handler.js). 보낸 사람을 기록 저장과 같은 규칙(ensureUser)으로 계정에 정하고, 그 계정의 줄에서만
//     번호를 맞춘다(상수 시간). 맞으면 확인 시각을, 틀리면 틀린 횟수를 조건부로 쓴다(읽은 값 그대로일 때만 — 지면 다시 읽어 다시 쓴다, 동시에 온
//     틀린 번호도 하나씩 센다). 줄이 없으면 보낼 곳을 알리는 답 하나라 다른 사람의 줄에 대해 알려 주는 것이 없다.
//     확인하는 것은 ‘보낸 사람의 카카오톡 계정 = 웹 계정’ 이다(웹 연결 코드와 같은 수준 — 어느 방에서 보냈는지는 보지 않는다).
//  3) 웹(POST /my/room-reauth/finish): 세션 계정 = 줄의 계정, 브라우저 표 일치, 확인됨, 만료 전, 용도·가계부 일치일 때만 줄을 조건부로 지우고
//     (다시 쓰기 막기 — 지운 뒤에도 만료 전이었는지 다시 본다) 지금 있는 5분짜리 본인 확인 표를 준다(삭제·양도 = ab_household_delete_reauth,
//     계정·보안 = ab_credential_reauth). 같은 주소에 cancel=1 을 보내면 취소(줄·쿠키를 버린다).
// 줄 정리: 마친 줄·취소한 줄은 지우고, 만료된 줄은 봇·마치기가 만나면 지운다. 시작할 때 오래된 줄(마지막으로 바뀐 지 20분)을 한꺼번에 지우고,
// 가계부를 지우면(my/households-lifecycle.js purgeHouseholdData) 그 가계부를 가리키는 줄도 지운다.
// 지운(또는 연결을 끊은) 방의 옛 [웹 가계부 열기] 단추 안내도 여기 있다(아래 roomRetired…).

const ROOM_REAUTH_PREFIX_V229154 = "room_reauth_v229154:";
// Codex 재검토(P2 — 처음 검토 #8 고침이 만든 새 결함): 실제 PostgreSQL LIKE 에서 _ 는 아무 한 글자다. 줄 열쇠 머리·값의 칸 이름에 든 _ 를 \_ 로 적어
// 글자 그대로 찾는다(\ 는 LIKE 의 기본 이스케이프). 와일드카드는 따로 붙인다.
const roomReauthLikeLiteralV229154 = (text = "") => String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`);
const ROOM_REAUTH_PREFIX_LIKE_V229154 = roomReauthLikeLiteralV229154(ROOM_REAUTH_PREFIX_V229154);
const ROOM_REAUTH_COOKIE_V229154 = "ab_room_reauth";
const ROOM_REAUTH_COOKIE_PATH_V229154 = "/my/room-reauth";
const ROOM_REAUTH_TTL_MS_V229154 = 10 * 60 * 1000;
const ROOM_REAUTH_MAX_WRONG_V229154 = 5;
const ROOM_REAUTH_START_LIMIT_V229154 = 10;
const ROOM_REAUTH_SENDER_LIMIT_V229154 = 10;
const ROOM_REAUTH_PURPOSES_V229154 = new Set(["household-delete", "owner-transfer", "credential-change"]);
const ROOM_REAUTH_HOUSEHOLD_ID_V229154 = /^[0-9A-Za-z][0-9A-Za-z_-]{0,79}$/;
// Codex 검토(P1): 동시에 온 틀린 번호가 한 번으로 세지지 않게, 조건부 쓰기에 지면 다시 읽어 다시 쓴다 — 이 횟수까지(넘으면 쓰지 않고 ‘잠시 뒤’ 답).
const ROOM_REAUTH_CAS_TRIES_V229154 = 8;
// 시작할 때 지우는 오래된 줄: 마지막으로 바뀐 지 이만큼 지난 줄(만료 10분 + 여유 — 바뀐 시각 + 10분 ≥ 만료라 이 줄은 늘 만료됐다).
const ROOM_REAUTH_SWEEP_AFTER_MS_V229154 = 20 * 60 * 1000;
// 봇 답(카카오 말풍선). 보낸 사람의 줄이 있을 때 틀린 번호·만료·잠김은 모두 같은 답이다. 보낸 사람에게 줄이 없으면(다른 계정으로 보냈거나
// 이미 마침) 보낼 곳을 알린다 — 보낸 사람 자신의 줄만 보므로 다른 사람의 줄에 대해 알려 주는 것이 없다.
// 확인하는 것은 보낸 사람의 카카오톡 계정이 웹 계정과 같은지다(방은 보지 않는다 — Codex 검토 P2, 정책 = 계정 소지 확인). 오픈채팅방의 계정은 같은
// 사람의 1:1 채팅 계정과 다르다(문의 2026-12-03) — 그래서 ‘이 계정으로 기록하는 채팅방’ 이라고 말하고 오픈채팅방 한 줄을 덧붙인다.
const ROOM_REAUTH_PURPOSE_LABELS_V229154 = { "household-delete": "가계부 영구 삭제", "owner-transfer": "소유자 양도", "credential-change": "로그인 이름·비밀번호 정하기" };
function roomReauthOkTextV229154(purpose = "") {
  const label = ROOM_REAUTH_PURPOSE_LABELS_V229154[purpose] || "";
  return `✅ 본인 확인을 마쳤어요${label ? `(${label})` : ""}. 웹 화면에서 [보냈어요 — 확인]을 눌러 주세요.`;
}
const ROOM_REAUTH_OPEN_CHAT_NOTE_V229154 = "오픈채팅방 계정은 1:1 채팅 계정과 달라서, 오픈채팅방에서만 기록했다면 그 오픈채팅방에서 보내야 해요.";
const ROOM_REAUTH_GENERIC_TEXT_V229154 = "번호가 맞지 않거나 시간이 지났어요. 웹 화면에서 새 번호를 받아 주세요.";
const ROOM_REAUTH_NO_PENDING_TEXT_V229154 = `이 카카오톡 계정에는 기다리는 본인 확인이 없어요. 웹에서 번호를 받은 계정으로 기록하는 채팅방에서 보내 주세요. ${ROOM_REAUTH_OPEN_CHAT_NOTE_V229154}`;
const ROOM_REAUTH_FORMAT_TEXT_V229154 = "웹 화면에 보이는 6자리 번호를 함께 보내 주세요. 예) 본인확인 123456";
const ROOM_REAUTH_LIMITED_TEXT_V229154 = "본인 확인 시도가 많아 잠시 막혔어요. 15분쯤 뒤 웹 화면에서 새 번호를 받아 다시 보내 주세요.";
const ROOM_REAUTH_UNAVAILABLE_TEXT_V229154 = "지금은 본인 확인을 하지 못했어요. 잠시 뒤 다시 보내 주세요.";
// Codex 검토(P1): 되풀이 막기·늦은 답의 공통 문장은 보낸 말을 예시로 싣는다(‘별도 구매 추가 …’) — 본인 확인 명령에는 번호 없는 이 답을 쓴다.
const ROOM_REAUTH_GUARD_TEXTS_V229154 = {
  busy: "같은 본인 확인 번호를 지금 확인하고 있어요. 잠시 뒤 웹 화면에서 [보냈어요 — 확인]을 눌러 주세요.",
  deferred: "본인 확인 번호를 확인하고 있어요. 잠시 뒤 웹 화면에서 [보냈어요 — 확인]을 눌러 주세요.",
};
// 취소를 확인하지 못했을 때 돌아가는 번호 화면(쿠키를 그대로 두어 다시 취소할 수 있다 — 화면 맨 위에 다시 누르라는 한 줄).
const ROOM_REAUTH_CANCEL_RETRY_PATH_V229154 = "/my/room-reauth?cancel=retry";
const ROOM_RETIRED_NOTICE_PARAM_V229154 = "room_gone";
const ROOM_RETIRED_NOTICE_PURPOSE_V229154 = "room-retired-notice-v229154";

function roomReauthKeyV229154(userId = "") {
  return `${ROOM_REAUTH_PREFIX_V229154}${String(userId || "").trim()}`;
}

function roomReauthGuardTextV229154(kind = "") {
  return (Object.hasOwn(ROOM_REAUTH_GUARD_TEXTS_V229154, kind) && ROOM_REAUTH_GUARD_TEXTS_V229154[kind]) || ROOM_REAUTH_GUARD_TEXTS_V229154.deferred;
}

function roomReauthOpenChatNoteV229154() {
  return ROOM_REAUTH_OPEN_CHAT_NOTE_V229154;
}

// Codex 검토(P2): 채팅 쪽이 보낸 사람을 확인할 수 있는 구성인지 — 봇은 스킬 Secret 으로 확인된 요청에서만 사람을 정한다(trustedChatFirstSkillCaller).
// Secret 이나 저장소 설정이 없으면 번호를 받아도 마칠 수 없으니 단추를 그리지 않고 번호도 주지 않는다.
function roomReauthChatVerifiableV229154(env = {}) {
  return !!String(env?.KAKAO_SKILL_SECRET || "").trim() && !!env?.SUPABASE_URL && !!env?.SUPABASE_SERVICE_ROLE_KEY;
}

// 줄에 적는 가계부 번호. UUID 꼴은 소문자로 맞춘다(DB 는 대소문자를 가리지 않고 같은 가계부로 읽는다 — 가계부를 지울 때 그 번호로 줄을 찾는다).
function roomReauthHouseholdIdV229154(value = "") {
  const id = String(value || "").trim();
  return /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/.test(id) ? id.toLowerCase() : id;
}

// 카카오톡 채팅에서만 생기는 사용자 키인지(봇이 보낸 사람을 이 계정으로 정할 수 있는 키). 로그인 이름·카카오 로그인·통합된 행·채널 키는 아니다.
function roomReauthChatKeyV229154(key = "") {
  const value = String(key || "").trim();
  return !!value && !/^(?:kakao_login|local_web|local_account|merged|plusfriend|skill_identity):/.test(value);
}

// 이 계정이 카카오톡 채팅으로 말하는 계정인지 — 사용자 행 자체가 채팅 키이거나, 채팅 키가 별칭(skill_identity:)으로 이 계정에 이어져 있다.
// 별칭 표를 읽지 못하면 detail.unavailable 을 적고 행만으로 판단한다(통합 전 계정을 가리키는 별칭은 보지 않는다 — 그런 계정은 카카오 로그인이 있다).
// Codex 검토(P2 — 화면마다 전역 식별 링크 표를 또 읽음): 행이 채팅 키면 읽지 않는다. 그 밖에는 같은 화면의 로그인 수단 판정과 한 번 읽은 표를 함께
// 쓴다(options.identityLinks — auth/identity-reauth.js identityLinksLoaderV229154). 받지 않으면 따로 읽는다(시작 POST — 그 요청에서 처음 읽는다).
async function roomReauthReachableV229154(env, user = {}, detail = null, options = {}) {
  const uid = String(user?.id || "").trim();
  if (!uid || !roomReauthChatVerifiableV229154(env)) return false;
  if (roomReauthChatKeyV229154(user?.kakao_user_key)) return true;
  try {
    const links = typeof options?.identityLinks === "function" ? await options.identityLinks() : await fetchUserIdentityLinksForUserV229175(env, uid);
    return Object.entries(safeObject(links)).some(([key, value]) => String(key || "").startsWith("skill_identity:")
      && roomReauthChatKeyV229154(String(key).slice("skill_identity:".length)) && String(safeObject(value).user_id || "") === uid);
  } catch (err) {
    rememberOpsEvent({ kind: "room_reauth_reach_lookup_failed", severity: "warn", path: "/my", method: "GET", detail: safeError(err) });
    if (detail && typeof detail === "object") detail.unavailable = true;
    return false;
  }
}

function roomReauthRandomBytesV229154(size = 16) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytes;
}

// 6자리 번호(000000~999999). 나머지 치우침이 없게 2^32 의 끝 몫은 버리고 다시 뽑는다.
function roomReauthRandomCodeV229154() {
  const limit = Math.floor(4294967296 / 1000000) * 1000000;
  const word = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(word);
    if (word[0] < limit) return String(word[0] % 1000000).padStart(6, "0");
  }
}

async function roomReauthCodeMacV229154(env, userId = "", nonce = "", code = "") {
  return hmacSha256(userSessionSecret(env), `room-reauth-v229154:code:${userId}:${nonce}:${code}`);
}

async function roomReauthBrowserHashV229154(ticket = "") {
  return sha256Hex(`room-reauth-v229154:browser:${ticket}`);
}

// 브라우저 쿠키 = ‘표.번호’. 표는 이 브라우저만 마칠 수 있게 하는 값(줄에는 해시만), 번호는 같은 화면을 다시 그릴 때 보여 주려고 둔다.
function roomReauthCookieValueV229154(request) {
  const raw = getCookie(request, ROOM_REAUTH_COOKIE_V229154);
  const match = /^([A-Za-z0-9_-]{16,64})\.(\d{6})$/.exec(String(raw || ""));
  return match ? { ticket: match[1], code: match[2] } : { ticket: "", code: "" };
}

function roomReauthSetCookieV229154(value = "") {
  return `${ROOM_REAUTH_COOKIE_V229154}=${encodeURIComponent(value)}; Path=${ROOM_REAUTH_COOKIE_PATH_V229154}; Max-Age=${Math.round(ROOM_REAUTH_TTL_MS_V229154 / 1000)}; HttpOnly; Secure; SameSite=Lax`;
}

function roomReauthClearCookieV229154() {
  return `${ROOM_REAUTH_COOKIE_V229154}=; Path=${ROOM_REAUTH_COOKIE_PATH_V229154}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

// 줄의 값을 받아들이는 꼴(모양이 하나라도 틀리면 없는 줄로 본다).
function parseRoomReauthValueV229154(raw = "") {
  if (typeof raw !== "string" || !raw || raw.length > 2000) return null;
  let value;
  try { value = JSON.parse(raw); } catch (_) { return null; }
  if (!value || typeof value !== "object" || value.v !== 1) return null;
  if (!ROOM_REAUTH_PURPOSES_V229154.has(value.purpose) || typeof value.user_id !== "string" || !value.user_id) return null;
  if (typeof value.household_id !== "string" || (value.purpose === "credential-change" ? value.household_id !== "" : !ROOM_REAUTH_HOUSEHOLD_ID_V229154.test(value.household_id))) return null;
  if (typeof value.nonce !== "string" || typeof value.code_mac !== "string" || typeof value.browser_hash !== "string" || typeof value.return_to !== "string") return null;
  if (!Number.isSafeInteger(value.expires_at) || !Number.isSafeInteger(value.wrong) || value.wrong < 0 || !Number.isSafeInteger(value.confirmed_at) || value.confirmed_at < 0) return null;
  return value;
}

// 그 사람의 줄 하나를 원문 그대로 읽는다(조건부 쓰기·지우기가 이 원문과 같을 때만 되게). 읽지 못하면 던진다.
async function readRoomReauthRowV229154(env, userId = "") {
  const key = roomReauthKeyV229154(userId);
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(key)}&select=key,value&limit=1`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("room_reauth_read_invalid");
  const row = rows.find((item) => item?.key === key);
  return row && typeof row.value === "string" ? { raw: row.value, value: parseRoomReauthValueV229154(row.value) } : null;
}

// 값이 읽은 원문 그대로일 때만 바꾼다. 바뀐 줄이 하나면 true(그사이 누가 바꿨으면 false).
async function casRoomReauthRowV229154(env, userId = "", oldRaw = "", next = {}) {
  const key = roomReauthKeyV229154(userId);
  const params = new URLSearchParams({ key: `eq.${key}`, value: `eq.${oldRaw}` });
  const value = JSON.stringify(next);
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value }) });
  return Array.isArray(rows) && rows.length === 1 && rows[0]?.key === key && rows[0]?.value === value;
}

// 마칠 때 줄을 지운다 — 원문이 그대로일 때만(동시에 두 번 마쳐도 표는 한 번만 나간다).
async function deleteRoomReauthRowV229154(env, userId = "", oldRaw = "") {
  const key = roomReauthKeyV229154(userId);
  const params = new URLSearchParams({ key: `eq.${key}`, value: `eq.${oldRaw}` });
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
  return Array.isArray(rows) && rows.length === 1 && rows[0]?.key === key;
}

// 취소(Codex 재검토 P2 — #16): 이 브라우저가 시작한 발급 건(처음 읽은 줄과 브라우저 표의 해시·nonce 가 같은 줄)만 지운다. 조건부 지우기가 0행이면(그사이
// 봇이 확인했거나 틀린 번호를 셌다 — 같은 발급 건의 다른 칸이 바뀜) 다시 읽어 같은 발급 건일 때만 다시 지운다. 줄이 없어졌거나 다른 발급 건(새 번호 —
// 다른 브라우저의 줄일 수 있다)으로 바뀌었으면 건드리지 않는다 — 이 브라우저의 번호는 이미 쓸 수 없으니 끝난 것이다. true = 지웠거나 이 발급 건이 없어짐을
// 확인함, false = 확인하지 못함(지우기·읽기 실패, 정해 둔 횟수 안에 끝나지 않음).
async function cancelRoomReauthRowV229154(env, userId = "", row = null) {
  const first = row?.value || null;
  if (!first) return true;
  let current = row;
  for (let attempt = 0; attempt < ROOM_REAUTH_CAS_TRIES_V229154; attempt += 1) {
    try {
      if (await deleteRoomReauthRowV229154(env, userId, current.raw)) return true;
      current = await readRoomReauthRowV229154(env, userId);
    } catch (err) {
      rememberOpsEvent({ kind: "room_reauth_cancel_failed", severity: "warn", path: "/my/room-reauth/finish", method: "POST", detail: safeError(err) });
      return false;
    }
    const value = current?.value || null;
    if (!value || value.user_id !== String(userId) || value.nonce !== first.nonce || value.browser_hash !== first.browser_hash) return true;
  }
  rememberOpsEvent({ kind: "room_reauth_cancel_contended", severity: "warn", path: "/my/room-reauth/finish", method: "POST", detail: `tries=${ROOM_REAUTH_CAS_TRIES_V229154}` });
  return false;
}

// 시작한 칸으로 돌아갈 주소. 계정·보안은 늘 그 화면(돌아갈 곳은 그 화면의 return_to), 삭제·양도는 받은 주소(안전한 경로만) 또는 그 칸의 기본 주소.
function roomReauthReturnPathV229154(purpose = "", householdId = "", raw = "") {
  if (purpose === "credential-change") {
    const value = safeUserReturnPath(raw, "/my/households");
    if (/^\/my\/backup-login(?:[?#]|$)/.test(value)) return value;
    return `/my/backup-login?return_to=${encodeURIComponent(value)}`;
  }
  const hid = encodeURIComponent(householdId);
  const fallback = purpose === "owner-transfer" ? `/my/members?household_id=${hid}` : `/my/households?household_id=${hid}&manage=${hid}#manage`;
  return safeUserReturnPath(raw, fallback);
}

// 칸에 두는 시작 단추(POST — 같은 출처 확인은 라우터가 한다). formId 를 주면 다른 폼 안의 단추가 이 폼을 보내도록(form 속성) 폼만 만든다.
function roomReauthStartFormV229154({ purpose = "", householdId = "", returnTo = "", label = "카카오톡에서 본인 확인", buttonClass = "reauthButton", formId = "" } = {}) {
  const fields = `<input type="hidden" name="purpose" value="${escapeHtml(purpose)}"/>${householdId ? `<input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/>` : ""}<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}"/>`;
  if (formId) return `<form method="post" action="/my/room-reauth/start" id="${escapeHtml(formId)}" class="roomReauthStart" hidden>${fields}</form>`;
  return `<form method="post" action="/my/room-reauth/start" class="roomReauthStart">${fields}<button class="${escapeHtml(buttonClass)}" type="submit">${escapeHtml(label)}</button></form>`;
}

async function handleRoomReauthStartV229154(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const purpose = String(form.get("purpose") || "").trim();
  const householdId = roomReauthHouseholdIdV229154(form.get("household_id"));
  if (!ROOM_REAUTH_PURPOSES_V229154.has(purpose)) return redirectResponse("/my/households");
  const householdPurpose = purpose !== "credential-change";
  if (householdPurpose && !ROOM_REAUTH_HOUSEHOLD_ID_V229154.test(householdId)) return redirectResponse("/my/households");
  const back = roomReauthReturnPathV229154(purpose, householdId, String(form.get("return_to") || ""));
  const fail = (code) => redirectResponse(addQueryToUrl(back, { err: code }));
  // 채팅 쪽이 보낸 사람을 확인할 수 없는 구성이면 번호를 주지 않는다(단추도 그리지 않는다 — roomReauthReachableV229154).
  if (!roomReauthChatVerifiableV229154(env)) return fail("room_reauth_unavailable");
  const user = await fetchUserById(env, userId);
  if (!user?.id) return redirectResponse("/my");
  if (householdPurpose) {
    const roleRead = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/my/room-reauth/start" });
    if (roleRead.failed) return fail("household_role_check_failed");
    if (roleRead.role !== "owner") return fail(purpose === "owner-transfer" ? "owner_transfer_not_owner" : "household_delete_owner_only");
  }
  const reach = {};
  if (!(await roomReauthReachableV229154(env, user, reach))) return fail(reach.unavailable ? "room_reauth_unavailable" : "room_reauth_not_chat");
  const limited = await recordAuthAttempt(env, request, "/my/room-reauth/start", false, { scope: "room-reauth-user", key: userId, limit: ROOM_REAUTH_START_LIMIT_V229154 });
  if (limited.unavailable) return fail("room_reauth_unavailable");
  if (!limited.allowed) return fail("room_reauth_limited");
  const code = roomReauthRandomCodeV229154();
  const ticket = base64UrlEncode(roomReauthRandomBytesV229154(16));
  const nonce = base64UrlEncode(roomReauthRandomBytesV229154(12));
  const value = {
    v: 1, user_id: String(userId), purpose, household_id: householdPurpose ? householdId : "", return_to: back, nonce,
    code_mac: await roomReauthCodeMacV229154(env, String(userId), nonce, code),
    browser_hash: await roomReauthBrowserHashV229154(ticket),
    expires_at: Date.now() + ROOM_REAUTH_TTL_MS_V229154, wrong: 0, confirmed_at: 0,
  };
  const writeRow = () => supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: roomReauthKeyV229154(userId), value: JSON.stringify(value) }),
  });
  try {
    if (householdPurpose) {
      // Codex 재검토(P1 — 처음 검토 #8 덜 고침): 권한을 읽고 기다리는 사이 가계부 삭제가 끝나면, 그 뒤의 쓰기가 지운 가계부 번호·사용자 ID 줄을 다시 만들었다.
      // 삭제(my/households-lifecycle.js purgeHouseholdData)는 이 가계부의 설정 잠금(household-settings-rmw:<가계부>)을 잡고 지우고, 잠금을 푼 뒤 이 가계부를
      // 가리키는 본인 확인 줄을 지운다. 그래서 줄은 같은 잠금 안에서만 쓴다 — 잠금이 가계부가 아직 있는지 먼저 보고(없으면 쓰지 않음), 그 안에서 권한을 다시
      // 읽어 소유자일 때만 쓴다. 삭제보다 먼저 쓴 줄은 삭제가 뒤에 지우고, 삭제 뒤에 온 시작은 가계부가 없음을 본다. 잠금이 바쁘거나(삭제 중) 가계부가
      // 없으면 줄을 쓰지 않고 다시 시도하라고 한다(바뀐 것은 없다).
      const refused = await withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
        const again = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/my/room-reauth/start" });
        if (again.failed) return "household_role_check_failed";
        if (again.role !== "owner") return purpose === "owner-transfer" ? "owner_transfer_not_owner" : "household_delete_owner_only";
        assertFresh();
        await writeRow();
        return "";
      }, { missingHousehold: "noop", missingResult: "room_reauth_unavailable" });
      if (refused) return fail(refused);
    } else {
      await writeRow();
    }
  } catch (err) {
    rememberOpsEvent({ kind: "room_reauth_start_failed", severity: "warn", path: "/my/room-reauth/start", method: "POST", detail: safeError(err) });
    return fail("room_reauth_unavailable");
  }
  await sweepStaleRoomReauthRowsV229154(env);
  return redirectResponseWithCookies("/my/room-reauth", [roomReauthSetCookieV229154(`${ticket}.${code}`)]);
}

// Codex 검토(P1 — 중간에 그만둔 줄이 남음): 시작할 때 오래된 줄(마지막으로 바뀐 지 20분 — 늘 만료됨)을 한꺼번에 지운다. 바뀐 시각은 설정 표의 updated_at
// (넣을 때 기본값, 고칠 때 트리거)이다. 지우지 못해도 시작은 그대로다(다음 시작이 다시 지운다).
async function sweepStaleRoomReauthRowsV229154(env) {
  const params = new URLSearchParams();
  // 머리의 _ 는 \_ 로(글자 그대로) — ‘room-reauth-v229154:…’ 처럼 그 자리만 다른 열쇠를 지우지 않게(맨 바깥 필터라 * 는 PostgREST 가 % 로 바꾼다).
  params.append("key", `like.${ROOM_REAUTH_PREFIX_LIKE_V229154}*`);
  params.append("updated_at", "not.is.null");
  params.append("updated_at", `lt.${new Date(Date.now() - ROOM_REAUTH_SWEEP_AFTER_MS_V229154).toISOString()}`);
  try { await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
  catch (err) { rememberOpsEvent({ kind: "room_reauth_sweep_failed", severity: "info", path: "/my/room-reauth/start", method: "POST", detail: safeError(err) }); }
}

// 가계부를 지울 때(my/households-lifecycle.js purgeHouseholdData) 그 가계부를 가리키는 줄을 고르는 조건 — 값에 이 가계부 번호가 적힌 줄만(다른 가계부·
// 계정·보안 줄은 그대로). 번호는 시작이 적은 꼴(UUID 는 소문자)로 맞춘다.
// V22.9.154 통합: 삭제가 화면 기억 줄과 함께 한 번의 DELETE 로 지우도록(따로 지우면 호출이 늘어 방 6개에 이어진 가계부를 지우지 못했다) 여기서는 지우지 않고
// PostgREST 논리식 항목 and(…) 을 돌려준다. 값은 큰따옴표로 감싸고 \" 와 \\ 만 이스케이프한다(PostgREST pQuotedValue — kakao/edit-session-v4.js 와 같은 규칙).
// Codex 재검토(P2): 열쇠 머리와 값의 칸 이름 household_id 의 _ 는 \_ 로 글자 그대로 찾는다(큰따옴표 값 안의 \ 는 위 이스케이프로 \\ 가 되어 서버에는 \_ 로
// 간다). 큰따옴표 값 안의 와일드카드는 * 대신 SQL 의 % 를 쓴다 — 논리식의 큰따옴표 안에서도 * 가 % 로 바뀌는지 공식 문서로 확인되지 않아서다
// (V22.9.121 저장소 규칙, admin/supporters-admin.js). 꼴(논리식 한 조각, 틀린 번호면 '')은 그대로다 — 삭제가 이 조각을 그대로 끼워 쓴다.
function roomReauthHouseholdRowsLogicV229154(householdId = "") {
  const hid = roomReauthHouseholdIdV229154(householdId);
  if (!/^[A-Za-z0-9-]+$/.test(hid)) return "";
  const quoted = (value) => encodeURIComponent(postgrestQuotedValueV22979(value));
  return `and(key.like.${quoted(`${ROOM_REAUTH_PREFIX_LIKE_V229154}%`)},value.like.${quoted(`%"${roomReauthLikeLiteralV229154("household_id")}":"${hid}"%`)})`;
}

// 번호 화면(GET — 읽기만). 이 브라우저의 표와 번호가 지금 줄에 맞을 때만 번호를 보인다.
async function handleRoomReauthPageV229154(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const { ticket, code } = roomReauthCookieValueV229154(request);
  let row = null;
  try { row = await readRoomReauthRowV229154(env, userId); }
  catch (err) {
    rememberOpsEvent({ kind: "room_reauth_read_failed", severity: "warn", path: "/my/room-reauth", method: "GET", detail: safeError(err) });
    return htmlResponse(renderRoomReauthHtmlV229154(env, { state: "unavailable" }), 503, { "cache-control": "no-store", "retry-after": "10" });
  }
  const value = row?.value || null;
  const backTo = value && value.user_id === String(userId) ? value.return_to : "/my/households";
  const mine = !!value && value.user_id === String(userId) && Date.now() < value.expires_at && !!ticket
    && constantTimeTextEqual(await roomReauthBrowserHashV229154(ticket), value.browser_hash)
    && constantTimeTextEqual(await roomReauthCodeMacV229154(env, value.user_id, value.nonce, code), value.code_mac);
  if (!mine) return htmlResponse(renderRoomReauthHtmlV229154(env, { state: "gone", backTo }), 200, { "cache-control": "no-store" });
  const state = value.confirmed_at ? "confirmed" : value.wrong >= ROOM_REAUTH_MAX_WRONG_V229154 ? "locked" : "waiting";
  return htmlResponse(renderRoomReauthHtmlV229154(env, { state, value, code, waitNotice: url?.searchParams?.get("wait") === "1", cancelRetry: url?.searchParams?.get("cancel") === "retry" }), 200, { "cache-control": "no-store" });
}

async function handleRoomReauthFinishV229154(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const { ticket } = roomReauthCookieValueV229154(request);
  const cancel = String(form.get("cancel") || "") === "1";
  let row = null;
  try { row = await readRoomReauthRowV229154(env, userId); }
  catch (err) {
    rememberOpsEvent({ kind: "room_reauth_read_failed", severity: "warn", path: "/my/room-reauth/finish", method: "POST", detail: safeError(err) });
    // Codex 재검토(P2 — 처음 검토 #16 덜 고침): 줄을 읽지 못하면 취소됐는지 알 수 없다(그사이 봇이 확인한 줄은 그대로 쓸 수 있다) — 끝났다고 말하지 않고
    // 쿠키도 두어 번호 화면에서 다시 취소할 수 있게 한다.
    if (cancel) return redirectResponse(ROOM_REAUTH_CANCEL_RETRY_PATH_V229154);
    return redirectResponse("/my/room-reauth");
  }
  const value = row?.value || null;
  const own = !!value && value.user_id === String(userId);
  const back = own ? value.return_to : "/my/households";
  const ticketOk = own && !!ticket && constantTimeTextEqual(await roomReauthBrowserHashV229154(ticket), value.browser_hash);
  // Codex 검토(P2 — ‘취소하고 돌아가기’ 가 링크라 줄이 남아 그 뒤에도 마칠 수 있었다): 취소는 이 브라우저가 시작한 줄을 지우고 쿠키를 버린다.
  // 다른 브라우저가 새로 시작한 줄(표가 다름)·줄이 없음은 건드리지 않고 쿠키만 버린다 — 이 브라우저가 받은 번호는 이미 쓸 수 없다(줄이 없거나 다른 발급 건).
  // Codex 재검토(P2 — #16 덜 고침): 조건부 지우기가 0행이거나 실패해도 ‘받은 번호는 더 쓸 수 없어요’ 라고 했다 — 그사이 봇이 확인했으면 그 줄과 표는 그대로
  // 쓸 수 있었다. 이제 지운 것(또는 이 발급 건이 없어진 것)을 확인했을 때만 그렇게 말한다(cancelRoomReauthRowV229154). 확인하지 못하면 쿠키를 두고
  // 번호 화면으로 돌아가 다시 누르라고 한다.
  if (cancel) {
    if (!ticketOk) return redirectResponseWithCookies(addQueryToUrl("/my/households", { msg: "room_reauth_cancelled" }), [roomReauthClearCookieV229154()]);
    if (!(await cancelRoomReauthRowV229154(env, userId, row))) return redirectResponse(ROOM_REAUTH_CANCEL_RETRY_PATH_V229154);
    return redirectResponseWithCookies(addQueryToUrl(back, { msg: "room_reauth_cancelled" }), [roomReauthClearCookieV229154()]);
  }
  const fail = (code) => redirectResponseWithCookies(addQueryToUrl(back, { err: code }), [roomReauthClearCookieV229154()]);
  if (!own) return fail("room_reauth_expired");
  // 다른 브라우저(표가 없거나 다름)는 마칠 수 없다.
  if (!ticketOk) return fail("room_reauth_other_browser");
  // 만료된 줄은 만난 김에 지운다(원문이 그대로일 때만).
  if (Date.now() >= value.expires_at) {
    await deleteRoomReauthRowV229154(env, userId, row.raw).catch(() => false);
    return fail("room_reauth_expired");
  }
  // 폼의 용도·가계부는 줄과 같아야 한다(다른 용도·다른 가계부로 바꿔 쓰지 못하게). 표는 줄의 값으로만 만든다.
  if (String(form.get("purpose") || "") !== value.purpose || roomReauthHouseholdIdV229154(form.get("household_id")) !== value.household_id) return fail("room_reauth_mismatch");
  if (!value.confirmed_at) return redirectResponse("/my/room-reauth?wait=1");
  const householdPurpose = value.purpose !== "credential-change";
  if (householdPurpose) {
    const roleRead = await readHouseholdRoleOrFailure(env, userId, value.household_id, { path: "/my/room-reauth/finish" });
    if (roleRead.failed) return redirectResponse(addQueryToUrl(back, { err: "household_role_check_failed" }));
    if (roleRead.role !== "owner") return fail(value.purpose === "owner-transfer" ? "owner_transfer_not_owner" : "household_delete_owner_only");
  }
  // 표를 먼저 만든다(만들지 못하면 줄을 남겨 다시 마칠 수 있게 — 만들기만 하고 아직 주지 않는다). 그다음 줄을 조건부로 지우고, 지운 요청 하나만 표를 받는다.
  let ticketCookie = "";
  try {
    ticketCookie = householdPurpose
      ? `${householdDeleteReauthCookieName()}=${encodeURIComponent(await makeHouseholdDeleteReauthToken(env, userId, value.household_id, value.purpose, { via: "room" }))}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`
      : `ab_credential_reauth=${encodeURIComponent(await makeCredentialProof(env, userId))}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`;
  } catch (err) {
    rememberOpsEvent({ kind: "room_reauth_ticket_failed", severity: "warn", path: "/my/room-reauth/finish", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(back, { err: "room_reauth_unavailable" }));
  }
  let consumed = false;
  try { consumed = await deleteRoomReauthRowV229154(env, userId, row.raw); }
  catch (err) {
    rememberOpsEvent({ kind: "room_reauth_finish_failed", severity: "warn", path: "/my/room-reauth/finish", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(back, { err: "room_reauth_unavailable" }));
  }
  if (!consumed) return fail("room_reauth_expired");
  // Codex 검토(P2): 만료는 줄을 쓴(지운) 그 시점에 건다 — 읽은 뒤 지우기 전에 시간이 지났으면 표를 주지 않는다(줄은 이미 지워져 다시 쓸 수 없다).
  if (Date.now() >= value.expires_at) return fail("room_reauth_expired");
  const msg = !householdPurpose ? "room_reauth_credential_verified" : value.purpose === "owner-transfer" ? "room_reauth_verified_transfer" : "room_reauth_verified";
  return redirectResponseWithCookies(addQueryToUrl(back, { msg }), [roomReauthClearCookieV229154(), ticketCookie]);
}

// 지금 브라우저의 5분 본인 확인 표(삭제·양도)가 카카오톡 번호 확인으로 받은 것인지. 칸의 ‘확인 완료’ 글만 가른다 — 권한 판단은
// verifyHouseholdDeleteReauth 가 하고, 이것은 그 확인이 통과한 뒤에만 부른다.
function householdReauthViaRoomV229154(request) {
  const token = String(getCookie(request, householdDeleteReauthCookieName()) || "");
  const dot = token.lastIndexOf(".");
  if (dot < 1 || token.length > 4096) return false;
  try { return JSON.parse(base64UrlDecodeText(token.slice(0, dot)))?.via === "room"; } catch (_) { return false; }
}

// 세 화면(가계부 삭제 칸·참여자 화면·내 계정·보안)이 함께 쓰는 안내 문장. 표에 적은 코드만 찾는다.
const ROOM_REAUTH_MESSAGES_V229154 = {
  room_reauth_verified: "카카오톡에서 본인 확인을 마쳤어요. 5분 안에 삭제 확인을 마치세요.",
  room_reauth_verified_transfer: "카카오톡에서 본인 확인을 마쳤어요. 5분 안에 소유자 양도를 마치세요.",
  room_reauth_credential_verified: "카카오톡에서 본인 확인을 마쳤어요. 5분 안에 아래 2번에서 로그인 이름과 비밀번호를 정해 저장하세요.",
  room_reauth_expired: "본인 확인 번호가 없거나 시간이 지났어요. ‘카카오톡에서 본인 확인’ 을 다시 눌러 새 번호를 받아 주세요. 바뀐 것은 없어요.",
  room_reauth_other_browser: "번호를 받은 브라우저에서만 본인 확인을 마칠 수 있어요. 이 브라우저에서 ‘카카오톡에서 본인 확인’ 을 다시 눌러 새 번호를 받아 주세요.",
  room_reauth_mismatch: "다른 칸에서 받은 번호예요. 이 칸에서 ‘카카오톡에서 본인 확인’ 을 다시 눌러 새 번호를 받아 주세요. 바뀐 것은 없어요.",
  room_reauth_limited: "본인 확인 시도가 많아 잠시 막혔어요. 15분쯤 뒤 다시 시도해 주세요. 바뀐 것은 없어요.",
  room_reauth_unavailable: "지금은 카카오톡 본인 확인을 하지 못했어요. 잠시 후 다시 시도해 주세요. 바뀐 것은 없어요.",
  room_reauth_not_chat: "이 계정은 카카오톡 채팅으로 기록하는 계정이 아니라서 카카오톡에서 본인 확인을 할 수 없어요.",
  room_reauth_cancelled: "카카오톡 본인 확인을 취소했어요. 받은 번호는 더 쓸 수 없어요. 바뀐 것은 없어요.",
};
function roomReauthMessageTextV229154(code = "") {
  const key = String(code || "");
  return (Object.hasOwn(ROOM_REAUTH_MESSAGES_V229154, key) && ROOM_REAUTH_MESSAGES_V229154[key]) || "";
}

function roomReauthKstClockV229154(ms = 0) {
  const date = new Date(Number(ms) + 9 * 60 * 60 * 1000);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

function renderRoomReauthHtmlV229154(env, { state = "gone", value = null, code = "", waitNotice = false, cancelRetry = false, backTo = "/my/households" } = {}) {
  const title = escapeHtml(appName(env));
  const back = escapeHtml(value?.return_to || backTo || "/my/households");
  const whatFor = ROOM_REAUTH_PURPOSE_LABELS_V229154[value?.purpose] || "가계부 영구 삭제";
  // Codex 검토(P2 — 같은 계정이면 다른 방에서 보내도 확인됨): 확인하는 것은 보낸 사람의 카카오톡 계정이다. 안내도 그 사실대로 ‘이 계정으로 기록하는 채팅방’.
  const where = "이 계정으로 기록하는 카카오톡 채팅방";
  const restart = value ? `<form method="post" action="/my/room-reauth/start"><input type="hidden" name="purpose" value="${escapeHtml(value.purpose)}"/>${value.household_id ? `<input type="hidden" name="household_id" value="${escapeHtml(value.household_id)}"/>` : ""}<input type="hidden" name="return_to" value="${escapeHtml(value.return_to)}"/><button type="submit" class="secondary">새 번호 받기</button></form>` : "";
  const finish = value ? `<form method="post" action="/my/room-reauth/finish"><input type="hidden" name="purpose" value="${escapeHtml(value.purpose)}"/><input type="hidden" name="household_id" value="${escapeHtml(value.household_id)}"/><button type="submit">보냈어요 — 확인</button></form>` : "";
  // Codex 검토(P2): 취소는 링크가 아니라 POST — 이 브라우저의 줄과 쿠키를 버린다(같은 마치기 주소의 cancel=1, 새 주소를 라우터에 더하지 않는다).
  const cancelForm = value ? `<form method="post" action="/my/room-reauth/finish" class="rrCancel"><input type="hidden" name="cancel" value="1"/><input type="hidden" name="purpose" value="${escapeHtml(value.purpose)}"/><input type="hidden" name="household_id" value="${escapeHtml(value.household_id)}"/><button type="submit" class="secondary">취소하고 돌아가기</button></form>` : "";
  const message = `@말해가계부 본인확인 ${code}`;
  // Codex 재검토(P2 — #16): 취소를 확인하지 못하고 돌아온 화면(?cancel=retry). 번호는 아직 쓸 수 있을 수 있어 끝났다고 말하지 않는다.
  const retryNote = cancelRetry ? `<p class="error">취소를 마치지 못했어요. 잠시 뒤 ‘취소하고 돌아가기’ 를 다시 눌러 주세요.</p>` : "";
  let body = "";
  if (state === "unavailable") {
    body = `<h1>카카오톡에서 본인 확인</h1><p class="muted">지금은 확인하지 못했어요. 잠시 뒤 이 화면을 새로 고쳐 주세요.</p><p><a class="btn secondary" href="/my/households">가계부 화면으로</a></p>`;
  } else if (state === "gone") {
    body = `<h1>카카오톡에서 본인 확인</h1><p class="muted">번호가 없거나 시간이 지났어요. 처음 화면에서 ‘카카오톡에서 본인 확인’ 을 다시 눌러 새 번호를 받아 주세요.</p><p><a class="btn" href="${back}">처음 화면으로</a></p>`;
  } else if (state === "confirmed") {
    body = `<h1>카카오톡에서 확인됐어요</h1>${retryNote}<p class="muted">아래 단추를 눌러 마쳐 주세요. 그 뒤 5분 안에 ${escapeHtml(whatFor)}를 마치면 돼요.</p>${finish}${cancelForm}`;
  } else if (state === "locked") {
    body = `<h1>카카오톡에서 본인 확인</h1>${retryNote}<p class="error">틀린 번호가 여러 번 와서 이 번호는 더 쓸 수 없어요. 새 번호를 받아 주세요.</p>${restart}${cancelForm}`;
  } else {
    // 단톡방의 봇은 @ 로 고른 부름(멘션)이 붙은 말만 받는다 — 글자로 붙여 넣은 ‘@말해가계부’ 는 부름이 되지 않을 수 있어(V22.9.134 M-3),
    // 복사 단추는 부름을 뺀 ‘본인확인 번호’ 만 담고, 단톡방에서는 평소처럼 봇을 불러 이어 보내라고 적는다(1:1 은 그대로 보내면 된다).
    const copyText = `본인확인 ${code}`;
    body = `<h1>카카오톡에서 본인 확인</h1>${retryNote}<p class="muted">${escapeHtml(whatFor)} 전에 본인 확인을 해요. ${escapeHtml(where)}에서 아래 글을 보내 주세요.</p>`
      + `<div class="rrCodeRow"><code class="rrCode" id="rrCode">${escapeHtml(message)}</code><button type="button" class="secondary rrCopy" id="rrCopy" data-copy="${escapeHtml(copyText)}">번호 글 복사</button></div><span class="rrCopyStatus" id="rrCopyStatus" role="status" aria-live="polite"></span>`
      + `<p class="muted rrHow">단톡방에서는 평소 기록할 때처럼 @말해가계부 를 불러 이어서 보내야 봇이 받아요. 복사한 글에는 봇 부르기가 없어요. 1:1 채팅에서는 복사한 글을 그대로 보내면 돼요.</p>`
      + `<p class="muted rrWhere">같은 카카오톡 계정으로 기록하는 채팅방이면 어느 방에서 보내도 돼요. ${escapeHtml(ROOM_REAUTH_OPEN_CHAT_NOTE_V229154)}</p>`
      + `<p class="note">번호를 다른 사람에게 알려 주지 마세요. 직접 요청하지 않았다면 보내지 마세요. 번호는 ${escapeHtml(roomReauthKstClockV229154(value?.expires_at))}까지 쓸 수 있어요.</p>`
      + (waitNotice ? `<p class="error">아직 카카오톡에서 이 번호를 받지 못했어요. 단톡방에서는 @말해가계부 를 불러 보냈는지 봐 주세요. 봇이 ‘본인 확인을 마쳤어요’ 라고 답하면 다시 눌러 주세요.</p>` : "")
      + `${finish}${restart}${cancelForm}`;
  }
  const script = state === "waiting" ? `<script id="roomReauthCopyRuntime">(function(){var b=document.getElementById("rrCopy"),s=document.getElementById("rrCopyStatus");if(!b)return;b.addEventListener("click",function(){var t=b.getAttribute("data-copy")||"";var done=function(){b.textContent="복사됨";if(s)s.textContent="번호 글을 복사했어요.";setTimeout(function(){b.textContent="복사";},1400)};var ask=function(){window.prompt("복사하세요",t)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done).catch(ask)}else{ask()}})})();</script>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex"/><title>${title} · 카카오톡에서 본인 확인</title><style>
*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:640px;margin:0 auto;padding:18px 16px 110px}.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 18px 44px rgba(15,23,42,.075)}h1{font-size:24px;margin:0 0 10px;letter-spacing:-.03em}.muted{color:#475467;line-height:1.65}.note{color:#9a3412;background:#fff7ed;border:1px solid #fed7aa;border-radius:14px;padding:11px 13px;line-height:1.6;font-size:14px}.error{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;border-radius:14px;padding:11px 13px;line-height:1.6}form{margin:10px 0}.btn,button{display:inline-flex;align-items:center;justify-content:center;min-height:50px;width:100%;border:0;border-radius:14px;background:#111827;color:#fff!important;font:inherit;font-weight:800;padding:0 16px;text-decoration:none;cursor:pointer}.secondary{background:#eef2f7!important;color:#111827!important;border:1px solid #d8dee8}.rrCodeRow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 4px}.rrCode{flex:1 1 220px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:20px;font-weight:800;color:#101828;background:#fffbea;border:1px dashed #e4c45a;border-radius:14px;padding:12px 14px;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}.rrCopy{width:auto!important;flex:none;padding:0 20px}.rrCopyStatus{display:block;min-height:18px;font-size:13px;font-weight:800;color:#067647}html[data-ab-resolved-theme="dark"] .rrCode{background:var(--ab12-surface-raised,#1f2937)!important;color:var(--ab12-text,#f8fafc)!important;border-color:var(--ab12-line,#374151)!important}html[data-ab-resolved-theme="dark"] .rrCopyStatus{color:#6ee7b7!important}
</style></head><body><main class="wrap"><section class="card">${body}</section></main>${script}</body></html>`;
}

// ‘본인확인 123456’ 명령. Codex 검토(P1 — ‘본인확인 수수료 120000 카드’ 같은 지출 문장의 6자리를 번호로 가로챘다): 앞의 @말해가계부 부름과 빈칸만
// 빼고 말 전체가 정확히 ‘본인확인’ + 6자리일 때만 명령이다(‘본인 확인’ 띄어쓰기·번호 앞 빈칸은 있어도 된다). 기다리는 확인이 없어도 같은 규칙이다.
// ‘본인확인’ 만 보낸 말은 번호를 함께 보내 달라고 답한다(금액이 없는 말이라 기록을 가로채지 않는다). 그 밖의 꼴(‘기록 본인확인 …’, 번호 사이 빈칸,
// 5·7자리, 다른 낱말이 붙은 말)은 모두 예전 길로 간다. 받는 말은 카카오가 보낸 원문이다(‘기록’ 머리를 떼기 전).
// Codex 재검토(P2 — 처음 검토 #12 덜 고침): 공용 부름 떼기(kakao/request-guards.js stripKakaoBotMention)는 봇 이름을 뗀 뒤 아무 ‘@이름 ’ 도 하나 더 뗀다 —
// ‘@가맹점 본인확인 654321’·‘@말해가계부 @가맹점 본인확인 654321’ 도 명령이 됐다. 이 명령은 봇 호칭(공용 함수 첫 규칙과 같은 꼴 — 앞의 @ 는 있어도 없어도,
// 옛 이름·‘봇’ 붙임 포함)만 맨 앞에서 한 번 뗀다. 공용 함수는 그대로라 다른 호출자의 동작은 바뀌지 않는다.
// 정규식은 replace 안에 그대로 둔다 — 옛 이름은 멘션을 벗기는 replace 자리에만 남아야 한다(validate-brand-rename-v22920 이 번들 줄로 본다).
function parseRoomReauthUtteranceV229154(text = "") {
  const t = String(text || "").normalize("NFKC").trim().replace(/^@?(?:말해가계부|똑똑한가계부)(?:봇)?\s*/i, "").trim();
  const match = /^본인\s*확인\s*(\d{6})?$/.exec(t);
  return match ? { code: match[1] || "" } : null;
}

// 관제·중복 사건에 넘기는 고정된 명령 이름(본인 확인 명령의 원문 대신 — 번호가 원문·지문으로 남지 않게).
function roomReauthMonitorTextV229154() {
  return "본인확인";
}

// 봇의 답. 보낸 사람은 기록 저장과 같은 규칙으로 정한다(새 계정은 만들지 않는다).
// Codex 검토(P1 — 동시에 온 틀린 번호가 한 번으로 셈, 맞는 번호가 진 경쟁에서 일반 답): 줄을 읽고 판단해 조건부로 쓰고, 그사이 다른 요청이 줄을 바꿔
// 지면 다시 읽어 처음부터 판단한다(정해 둔 횟수까지 — 넘으면 쓰지 않고 ‘잠시 뒤’). 틀린 횟수가 5번이 되면 맞는 번호도 받지 않는다. 만료된 줄은 지운다.
async function kakaoRoomReauthReplyV229154(request, env, payload = {}, parsed = {}) {
  if (!parsed?.code) return kakaoText(ROOM_REAUTH_FORMAT_TEXT_V229154);
  if (!env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) return kakaoText(ROOM_REAUTH_UNAVAILABLE_TEXT_V229154);
  const senderKey = getKakaoUserKey(payload);
  // Secret 으로 확인된 카카오 요청 + 채팅 식별 값이 있을 때만 사람을 정한다(위조한 요청으로 남의 줄을 맞출 수 없게).
  if (!trustedChatFirstSkillCaller(request, env) || !hasChatFirstKakaoIdentity(payload, senderKey)) return kakaoText(ROOM_REAUTH_GENERIC_TEXT_V229154);
  const limited = await recordAuthAttempt(env, request, "/skill/room-reauth", false, { scope: "room-reauth-sender", key: senderKey, limit: ROOM_REAUTH_SENDER_LIMIT_V229154 });
  if (limited.unavailable) return kakaoText(ROOM_REAUTH_UNAVAILABLE_TEXT_V229154);
  if (!limited.allowed) return kakaoText(ROOM_REAUTH_LIMITED_TEXT_V229154);
  try {
    const user = await ensureUser(env, senderKey, getKakaoNickname(payload), getKakaoIdentityAliases(payload, senderKey), { seedChatFirst: false, create: false, trustedKakaoCaller: true });
    if (!user?.id) return kakaoText(ROOM_REAUTH_NO_PENDING_TEXT_V229154);
    const uid = String(user.id);
    // Codex 재검토(P2 — 처음 검토 #10 고침이 만든 새 결함): 다시 읽은 줄이 새 번호(같은 사람이 새로 시작해 nonce 가 바뀐 줄)여도 받아들여, 옛 번호에 대해
    // 처리 중이던 틀린 번호들이 새 번호에 쌓여 받자마자 잠길 수 있었다. 처음 읽은 발급 건의 nonce 를 잡아 두고, 다시 시도는 같은 발급 건에서만 한다 —
    // 바뀌었으면 이 말은 그 번호에 대한 것이 아니므로 세지도 맞추지도 않고 일반 답을 한다(새 번호를 받으라는 말).
    let issuedNonce = "";
    for (let attempt = 0; attempt < ROOM_REAUTH_CAS_TRIES_V229154; attempt += 1) {
      const row = await readRoomReauthRowV229154(env, uid);
      const value = row?.value || null;
      if (!value || value.user_id !== uid) return kakaoText(ROOM_REAUTH_NO_PENDING_TEXT_V229154);
      if (attempt === 0) issuedNonce = value.nonce;
      else if (value.nonce !== issuedNonce) return kakaoText(ROOM_REAUTH_GENERIC_TEXT_V229154);
      if (Date.now() >= value.expires_at) {
        await deleteRoomReauthRowV229154(env, uid, row.raw).catch(() => false);
        return kakaoText(ROOM_REAUTH_GENERIC_TEXT_V229154);
      }
      const okText = roomReauthOkTextV229154(value.purpose);
      const match = constantTimeTextEqual(await roomReauthCodeMacV229154(env, uid, value.nonce, parsed.code), value.code_mac);
      if (value.confirmed_at) return kakaoText(match ? okText : ROOM_REAUTH_GENERIC_TEXT_V229154);
      if (value.wrong >= ROOM_REAUTH_MAX_WRONG_V229154) return kakaoText(ROOM_REAUTH_GENERIC_TEXT_V229154);
      const next = match ? { ...value, confirmed_at: Date.now() } : { ...value, wrong: value.wrong + 1 };
      if (await casRoomReauthRowV229154(env, uid, row.raw, next)) return kakaoText(match ? okText : ROOM_REAUTH_GENERIC_TEXT_V229154);
      // 그사이 다른 요청이 줄을 바꿨다(틀린 번호를 셌거나 확인했거나 새로 시작) — 다시 읽어 판단한다.
    }
    rememberOpsEvent({ kind: "room_reauth_skill_contended", severity: "warn", path: "/skill", method: "POST", detail: `tries=${ROOM_REAUTH_CAS_TRIES_V229154}` });
    return kakaoText(ROOM_REAUTH_UNAVAILABLE_TEXT_V229154);
  } catch (err) {
    rememberOpsEvent({ kind: "room_reauth_skill_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    return kakaoText(ROOM_REAUTH_UNAVAILABLE_TEXT_V229154);
  }
}

// ───────── 지운(또는 연결을 끊은) 방의 옛 [웹 가계부 열기] 단추 ─────────
// 방 연결이 없는 방에서 그 방의 은퇴 표식(markKakaoGroupsRetiredBatch·연결 끊기가 쓰는 줄)이 있을 때만 그 사실을 알린다. 표식이 없으면(처음부터 연결이
// 없던 방 등) 예전처럼 값을 뺀 주소로 간다. 안내 화면은 방·가계부를 가리키지 않는 서명 표(10분)로만 열리고 주소에 카카오 값을 남기지 않는다.
// Codex 재검토(P2 — 처음 검토 #20 고침이 만든 새 결함): 은퇴한 방의 카카오 값에 아무 가계부 번호(room)나 붙이면, 그 번호의 가계부가 있는지에 따라 ‘지워졌어요’
// 와 ‘열 수 없어요’ 가 갈려 가계부가 있는지 알 수 있었다. 이제 ‘지워졌어요’(deleted)는 그 방이 그 가계부를 만들었다는 서버 쪽 기록이 있을 때만 낸다 —
// 방의 첫 기록 완료 표식(kakao_group_first_done_v22931:<방 지문> — 방 키 group_key 와 그 방이 만든 가계부 candidate_id 를 적고, 가계부를 지워도 남는다)이 그
// 번호를 가리키고, 그 가계부가 없음을 읽어 확인했을 때. 그 밖(표식 없음·다른 번호·완료 표식 없음·읽지 못함)은 가계부를 읽지 않고 확인한 사실만 말한다(room).
// 은퇴 표식과 완료 표식은 한 번에 읽는다(저장소 호출 1회 + 관계가 확인된 번호일 때만 가계부 읽기 1회 — 예전과 같거나 적다).
// 돌려주는 값: null = 은퇴 표식이 없음(또는 읽지 못함 — 예전 길), "deleted" | "room" = 안내 종류(서명 표에 싣는 값).
const ROOM_RETIRED_UUID_V229154 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function roomRetiredNoticeKindV229154(env, groupKey = "", markedHouseholdId = "") {
  const value = String(groupKey || "").trim();
  if (!value) return null;
  let keys = null, rows = null;
  try {
    keys = await kakaoGroupFirstKeys(value);
    rows = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${[keys.retired, keys.done].map((item) => encodeURIComponent(`"${item}"`)).join(",")})&select=key,value&limit=2`, { method: "GET" });
  } catch (err) {
    rememberOpsEvent({ kind: "room_retired_read_failed", severity: "warn", path: "/my", method: "GET", detail: safeError(err) });
    return null;
  }
  if (!Array.isArray(rows)) return null;
  const valueOf = (rowKey) => { const raw = rows.find((item) => item?.key === rowKey)?.value; return raw && typeof raw === "object" ? JSON.stringify(raw) : String(raw ?? ""); };
  if (!valueOf(keys.retired).trim()) return null;
  let made = "";
  try {
    const done = JSON.parse(valueOf(keys.done) || "null");
    if (done && done.version === 1 && done.phase === "complete" && done.group_key === value && ROOM_RETIRED_UUID_V229154.test(String(done.candidate_id || "").toLowerCase())) made = String(done.candidate_id).toLowerCase();
  } catch (_) { made = ""; }
  const marked = String(markedHouseholdId || "").trim();
  if (!made || marked !== made) return "room";
  return (await roomEntryHouseholdGoneV229154(env, made)) === true ? "deleted" : "room";
}

// 방 표식(room=<가계부 번호>)이 가리키는 가계부가 없는지 — true = 없음을 확인함, false = 있음, null = 모름(모양이 틀림·읽지 못함). 저장소 호출 1회.
// 그 방이 만든 가계부임을 확인한 번호에만 쓴다(roomRetiredNoticeKindV229154).
async function roomEntryHouseholdGoneV229154(env, householdId = "") {
  const hid = String(householdId || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(hid)) return null;
  try {
    const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=id&limit=1`, { method: "GET" });
    if (!Array.isArray(rows)) return null;
    return !rows.some((row) => String(row?.id || "").toLowerCase() === hid);
  } catch (err) {
    rememberOpsEvent({ kind: "room_entry_household_read_failed", severity: "warn", path: "/my", method: "GET", detail: safeError(err) });
    return null;
  }
}

// Codex 검토(P2): 안내는 확인한 사실만 말한다. 은퇴 표식은 ‘지움’ 과 ‘연결 끊기’ 가 함께 쓰므로, 지웠다고 말하는 것은 그 방이 만든 가계부를 단추가
// 가리켰고 그 가계부가 없음을 확인했을 때뿐이다(deleted — roomRetiredNoticeKindV229154). 그 밖에는 방에 이어진 가계부가 없다는 것까지(room). 방 표식만 온
// 길(PC)은 로그인한 계정으로 열 수 없다는 것(account)만 말한다 — 권한·역할·가계부가 있는지는 말하지 않는다.
// Codex 재검토(P2): 로그인 전 PC 의 방 표식에는 안내를 내지 않는다(예전 link — ‘찾을 수 없어요’ 와 로그인 화면이 갈려 서명 없는 번호의 가계부가 있는지
// 드러났다). 로그인 전에는 표식의 가계부가 있든 없든 같은 로그인 화면이다(auth/kakao-room-open.js kakaoRoomEntryResponse).
const ROOM_RETIRED_NOTICE_KINDS_V229154 = {
  deleted: { title: "이 방의 가계부는 지워졌어요", text: "이 단톡방에서 쓰던 가계부는 삭제됐어요. 단톡방에서 @말해가계부 를 부르면 이 방에서 새로 시작할 수 있어요.", href: "/", label: "말해가계부 처음 화면" },
  room: { title: "이 방에서 가계부를 열 수 없어요", text: "이 단톡방에는 지금 이어진 가계부가 없어요. 쓰던 가계부가 삭제됐거나 이 방과의 연결이 해제됐어요. 단톡방에서 @말해가계부 를 부르면 이 방에서 새로 시작할 수 있어요.", href: "/", label: "말해가계부 처음 화면" },
  account: { title: "이 링크로 가계부를 열 수 없어요", text: "지금 로그인한 계정으로는 이 링크의 가계부를 열 수 없어요. 단톡방에서 쓰던 가계부라면 단톡방에서 @말해가계부 를 불러 ‘웹 가계부 열기’ 를 보내 새 링크를 받아 주세요.", href: "/my", label: "내 가계부 열기" },
};

async function roomRetiredNoticeLocationV229154(env, kind = "room") {
  const k = Object.hasOwn(ROOM_RETIRED_NOTICE_KINDS_V229154, kind) ? kind : "room";
  const token = await signedPurposeToken(env, ROOM_RETIRED_NOTICE_PURPOSE_V229154, { k }, 600);
  return `/my?${ROOM_RETIRED_NOTICE_PARAM_V229154}=${encodeURIComponent(token)}`;
}

async function roomRetiredNoticeResponseV229154(request, env, url) {
  if (!url || url.pathname !== "/my" || !url.searchParams.has(ROOM_RETIRED_NOTICE_PARAM_V229154)) return null;
  const method = String(request?.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return null;
  const payload = await readPurposeToken(env, ROOM_RETIRED_NOTICE_PURPOSE_V229154, url.searchParams.get(ROOM_RETIRED_NOTICE_PARAM_V229154) || "").catch(() => null);
  if (!payload) return redirectResponse("/my");
  const kind = (typeof payload.k === "string" && Object.hasOwn(ROOM_RETIRED_NOTICE_KINDS_V229154, payload.k) && ROOM_RETIRED_NOTICE_KINDS_V229154[payload.k]) || ROOM_RETIRED_NOTICE_KINDS_V229154.room;
  const title = escapeHtml(appName(env));
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex"/><title>${title} · 이 방의 가계부</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:640px;margin:40px auto;padding:20px}.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:24px;box-shadow:0 18px 44px rgba(15,23,42,.08)}h1{margin-top:0;font-size:22px}.muted{color:#475569;line-height:1.65}.btn{display:inline-flex;align-items:center;justify-content:center;background:#eef2f7;color:#111827!important;border:1px solid #d8dee8;text-decoration:none;border-radius:14px;padding:11px 14px;font-weight:800}</style></head><body><main class="wrap"><section class="card"><h1>${escapeHtml(kind.title)}</h1><p class="muted">${escapeHtml(kind.text)}</p><p><a class="btn" href="${escapeHtml(kind.href)}">${escapeHtml(kind.label)}</a></p></section></main></body></html>`;
  return htmlResponse(html, 200, { "cache-control": "no-store", "referrer-policy": "no-referrer" });
}
// @build:exports-start
export {
  handleRoomReauthFinishV229154, handleRoomReauthPageV229154, handleRoomReauthStartV229154,
  householdReauthViaRoomV229154, kakaoRoomReauthReplyV229154, parseRoomReauthUtteranceV229154,
  roomReauthClearCookieV229154, roomReauthGuardTextV229154, roomReauthHouseholdRowsLogicV229154,
  roomReauthMessageTextV229154, roomReauthMonitorTextV229154, roomReauthOpenChatNoteV229154,
  roomReauthReachableV229154, roomReauthStartFormV229154, roomRetiredNoticeKindV229154,
  roomRetiredNoticeLocationV229154, roomRetiredNoticeResponseV229154,
};
// @build:exports-end
