// @build:imports-start
import { safeArray } from "../admin/backup-compare.js";
import { optionalSupabase } from "../domain/budgets.js";
import { supabase } from "../data/supabase-client.js";
import { formatDate, nowKstDate } from "../nlu/date-payment.js";
// @build:imports-end
// V22.9.95 후원 기록: 설정 표의 한 줄 `supporter:<user_id>` 다(새 표·SQL 없음). 운영자가 송금을 확인한 뒤 관리자 화면(/admin/supporters)에서 적는다.
// 값은 { since, until|null, note } 이고 until 이 지났으면 끝난 것으로 본다(옛 줄의 public_name = 공개 명단 이름은 V22.9.173 부터 읽지도 적지도 않는다).
// V22.9.173: 이 기록으로 켜던 것 — ‘후원자’ 배지(홈·전체 메뉴·참여자)·포인트 색 3가지(쿠키 ab_sp)·공개 명단(/support)·후원자 오픈채팅 단추 — 을 모두 없앴다.
// 카카오 수익화 정책이 챗봇 서비스에 ‘별도의 보상을 지급하지 않는 단순 후원’ 만 허용하기 때문이다(2027-01-31 뒤). 사용자 화면은 이 줄을 읽지 않는다 —
// 읽는 곳은 관리자 화면과 이용 현황의 후원자 수(public/support-page.js supportUsageSummaryV22997), 계정 합치기(my/merge-carry.js)뿐이다.
const SUPPORTER_KEY_PREFIX_V22995 = "supporter:";

function supporterSettingsKey(userId = "") {
  const id = String(userId || "").trim();
  return id ? `${SUPPORTER_KEY_PREFIX_V22995}${id}` : "";
}

function supporterDateV22995(value) {
  const text = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : "";
}

function supporterTextV22995(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

// 저장된 값(JSON 글 또는 jsonb 객체)을 정리한다. 시작일이 없거나 날짜 모양이 틀리면 null(후원자 아님)이다.
function normalizeSupporterFlag(value) {
  let raw = value;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch (_) { return null; }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const since = supporterDateV22995(raw.since);
  if (!since) return null;
  const until = raw.until == null || raw.until === "" ? null : supporterDateV22995(raw.until);
  if (until === "" || (until && until < since)) return null;
  return { since, until, note: supporterTextV22995(raw.note, 200) };
}

function supporterTodayV22995() {
  return formatDate(nowKstDate());
}

// 오늘(KST)이 시작일과 끝나는 날 사이면 켜져 있다. 끝나는 날 당일까지 켜져 있고 다음 날 꺼진다.
function supporterFlagActive(flag, today = supporterTodayV22995()) {
  return !!flag && flag.since <= today && (!flag.until || flag.until >= today);
}

// PostgREST in.(…) 목록 안의 값은 큰따옴표로 감싼다(쉼표·괄호가 섞여도 목록이 깨지지 않게). 따옴표와 역슬래시는 키에 없으므로 뺀다.
function supporterInValueV22995(value = "") {
  return `"${String(value).replace(/["\\]/g, "")}"`;
}

// 설정 여러 줄을 key=in.(…) 한 번으로 읽는다. 읽지 못하면 빈 Map 이다(각 화면이 기본값으로 그린다 — getSettingValue 와 같은 뜻).
async function fetchSettingValuesByKeysV22995(env, keys = [], { onFailure = null } = {}) {
  const list = [...new Set(safeArray(keys).map((key) => String(key || "")).filter(Boolean))];
  const out = new Map();
  if (!list.length) return out;
  const params = new URLSearchParams();
  params.set("key", `in.(${list.map(supporterInValueV22995).join(",")})`);
  params.set("select", "key,value");
  params.set("limit", String(list.length));
  const rows = await optionalSupabase(env, `/rest/v1/accountbook_settings?${params.toString()}`, { method: "GET" }, null);
  // V22.9.173: 못 읽은 것과 줄이 없는 것을 가려야 하는 곳(정산 완료 표시)만 onFailure 를 넘긴다. 나머지는 예전처럼 빈 값이다.
  if (!Array.isArray(rows)) onFailure?.();
  for (const row of safeArray(rows)) out.set(String(row?.key || ""), row?.value);
  return out;
}

// 한 사용자: key=eq. 한 번. 관리자 고치기가 지금 값을 읽을 때 쓴다(꺼진 값도 그대로 돌려준다).
async function fetchSupporterFlag(env, userId = "") {
  const key = supporterSettingsKey(userId);
  if (!key) return null;
  const rows = await optionalSupabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`, { method: "GET" }, []);
  return normalizeSupporterFlag(safeArray(rows)[0]?.value);
}

// 모든 후원자 줄(관리자 목록·이용 현황의 후원자 수). 읽지 못하면 null 이다(관리자 화면은 ‘불러오지 못함’).
async function fetchSupporterRows(env, limit = 200) {
  const params = new URLSearchParams();
  params.set("key", `like.${SUPPORTER_KEY_PREFIX_V22995}*`);
  params.set("select", "key,value");
  params.set("order", "key.asc");
  params.set("limit", String(Math.max(1, Math.min(500, Number(limit) || 200))));
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_settings?${params.toString()}`, { method: "GET" });
    if (!Array.isArray(rows)) return null;
    return rows
      .map((row) => ({ user_id: String(row?.key || "").startsWith(SUPPORTER_KEY_PREFIX_V22995) ? String(row.key).slice(SUPPORTER_KEY_PREFIX_V22995.length) : "", raw: row?.value, flag: normalizeSupporterFlag(row?.value) }))
      .filter((row) => row.user_id);
  } catch (_) {
    return null;
  }
}

// @build:exports-start
export {
  fetchSettingValuesByKeysV22995, fetchSupporterFlag, fetchSupporterRows, normalizeSupporterFlag,
  supporterDateV22995, supporterFlagActive, supporterInValueV22995, supporterSettingsKey,
  supporterTextV22995, supporterTodayV22995,
};
// @build:exports-end
