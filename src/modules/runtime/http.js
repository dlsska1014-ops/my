// @build:imports-start
import { rememberOpsEvent } from "./ops-telemetry.js";
import { CORS_HEADERS, HTML_HEADERS, JSON_HEADERS } from "./config-readiness.js";
import {
  attachBusinessInfoFooter, attachUiUxRuntime, shellResponseHints,
} from "../web/html-postprocess.js";
import { logWorkerError, safeError } from "./leases.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import { formatMessage } from "../kakao/reply-texts.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

function renderEmergencyErrorHtml(url, err, title = "화면을 안전모드로 전환했어요") {
  const safePath = escapeHtml(`${url?.pathname || "/"}${url?.search || ""}`);
  const rawError = safeError(err);
  const uncertain = isUncertainStorageWrite(err);
  const msg = uncertain ? formatMessage("db_write_unknown") : /timeout|timed out|abort/i.test(rawError) ? "저장소 응답이 지연되고 있습니다." : "요청을 완료하지 못해 원래 데이터는 변경하지 않았습니다.";
  const origin = url?.origin || "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>말해가계부 · 안전모드</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:760px;margin:40px auto;padding:20px}.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:24px;box-shadow:0 18px 44px rgba(15,23,42,.08)}h1{margin-top:0}.muted{color:#64748b;line-height:1.6}.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.btn{display:inline-flex;align-items:center;justify-content:center;background:#111827;color:#fff!important;text-decoration:none;border-radius:14px;padding:11px 14px;font-weight:900}.secondary{background:#eef2f7;color:#111827!important;border:1px solid #d8dee8}.code{background:#f1f5f9;border-radius:14px;padding:12px;word-break:break-all;color:#334155;font-size:13px}</style></head><body><main class="wrap"><section class="card"><h1>${escapeHtml(title)}</h1><p class="muted">일시적으로 해당 화면을 여는 중 문제가 발생해 안전 안내 화면을 표시합니다. 같은 작업을 반복 제출하지 말고 아래 경로로 돌아가 상태를 확인해 주세요.</p><div class="code">경로: ${safePath}<br/>상태: ${escapeHtml(msg)}</div><div class="btns"><a class="btn" href="${origin}${safePath}">${uncertain ? "목록에서 결과 확인" : "다시 시도"}</a><a class="btn secondary" href="${origin}/my/households">가계부 전환·추가</a><a class="btn secondary" href="${origin}/my/backup">백업·복구</a><a class="btn secondary" href="${origin}/start-guide">시작가이드</a></div></section></main></body></html>`;
}

// V22.9.122 F-1(출시 전 점검 2026-11-14): 로그인 확인을 잠깐 못 했을 때의 안내 화면(worker/router.js sessionUnavailableResponseV229122). DB 정보는 적지 않는다.
// V22.9.129: kind "household" = 로그인은 확인됐고 가계부(역할) 읽기만 실패한 때(auth/kakao-room-open.js 의 방 표식 길). 제목·첫 문장만 다르다.
function renderSessionUnavailableHtmlV229122(url, posted = false, kind = "session") {
  // 다시 열기 주소: 경로와 달·가계부·탭 값만 싣는다. 로그인 길(/auth/…)과 그 밖의 주소 값(인증 code·state, 방 키 등)은 다시 쓰지 않는다(독립 검토 1).
  const keep = new URLSearchParams();
  // V22.9.129: 방 표식(room — 단톡방 ‘웹 가계부 열기’ 가 가리키는 가계부 번호, household_id 와 같은 종류의 값)도 싣는다. 다시 열면 그 방 가계부 길로 돌아온다.
  for (const key of ["month", "household_id", "tab", "view", "room"]) { const value = url?.searchParams?.get(key); if (value && value.length <= 80 && (key !== "room" || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value))) keep.set(key, value); }
  const pathname = String(url?.pathname || "/");
  const safePath = escapeHtml(pathname + (keep.toString() ? `?${keep}` : ""));
  const retry = posted || /^\/auth\//.test(pathname) ? "/my" : safePath;
  const note = posted ? "방금 보낸 내용은 저장되지 않았어요. 잠시 뒤 다시 시도해 주세요." : "잠시 뒤 아래 단추로 다시 열어 주세요.";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex"/><title>말해가계부 · 잠시 뒤 다시</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:760px;margin:40px auto;padding:20px}.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:24px;box-shadow:0 18px 44px rgba(15,23,42,.08)}h1{margin-top:0;font-size:22px}.muted{color:#475569;line-height:1.6}.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.btn{display:inline-flex;align-items:center;justify-content:center;background:#111827;color:#fff!important;text-decoration:none;border-radius:14px;padding:11px 14px;font-weight:900}@media (prefers-color-scheme:dark){body{background:#0f172a;color:#f1f5f9}.card{background:#1e293b;border-color:#334155}.muted{color:#cbd5e1}.btn{background:#f1f5f9;color:#0f172a!important}}</style></head><body><main class="wrap"><section class="card"><h1>${kind === "household" ? "가계부를 잠시 불러오지 못했어요" : "로그인 상태를 잠시 확인하지 못했어요"}</h1><p class="muted">${kind === "household" ? "" : "로그아웃된 것은 아니에요. "}저장소 응답이 잠깐 늦어지고 있어요. ${note}</p><div class="btns"><a class="btn" href="${retry}">다시 열기</a></div></section></main></body></html>`;
}

// V22.9.26: 라우터의 마지막 catch 가 브라우저 폼 제출을 구분하는 데 쓴다.
// JSON 을 기대하는 경로(/api, /u/api, /skill)와 fetch() 호출은 그대로 JSON 을 받는다.
function isJsonApiPath(pathname = "") {
  const path = String(pathname || "");
  return path.startsWith("/api/") || path.startsWith("/u/api/") || path.startsWith("/internal/") || path.endsWith(".json");
}

// Explicit JSON is opt-in for transaction forms; existing HTML submissions keep redirects.
function wantsTransactionDeleteJson(request) {
  if (!request || request.method !== "POST" || new URL(request.url).pathname !== "/admin/delete") return false;
  return String(request.headers.get("accept") || "").split(",").some((part) => part.split(";")[0].trim().toLowerCase() === "application/json");
}

function browserFormRequestFailed(request, url) {
  const path = String(url?.pathname || "");
  if (path === "/skill" || path.startsWith("/cron/") || isJsonApiPath(path)) return false;
  const accept = String(request?.headers?.get("accept") || "");
  return /text\/html/i.test(accept) && !/application\/json/i.test(accept.split(",")[0] || "");
}

function emergencyReturnUrl(request, url) {
  try {
    const referer = new URL(String(request?.headers?.get("referer") || ""));
    if (referer.origin === url.origin && !/^\/(api|u\/api|cron)\//.test(referer.pathname) && referer.pathname !== "/skill") {
      return referer;
    }
  } catch (_) {}
  return new URL("/my", url);
}

async function safeHtmlRoute(request, url, handler, label = "화면") {
  try {
    return await handler();
  } catch (err) {
    logWorkerError({ event: "safe_html_route_error", path: url?.pathname || "", method: request?.method || "GET", label, error: err });
    rememberOpsEvent({ kind: "route_error", severity: "error", path: url?.pathname || "", method: request?.method || "GET", label, detail: safeError(err) });
    // V22.9.154 Codex 처음 검토 P1: 관리자가 주소로 고른 가계부를 id 로 읽지 못했으면(withRequestedAdminHouseholdsV229154) 첫 가계부로 그리지 않고
    // 잠시 뒤 다시 하라는 503 이다(라우터 끝의 같은 규칙 — 이 감싸개가 먼저 받는 화면도 같게).
    if (err?.code === "admin_household_read_failed") return htmlResponse(renderEmergencyErrorHtml(url, err, "가계부를 읽지 못했어요"), 503);
    return htmlResponse(renderEmergencyErrorHtml(url, err, `${label}을 안전모드로 전환했어요`), 500);
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...CORS_HEADERS },
  });
}

function headOnlyResponse(response) {
  const safe = response instanceof Response ? response : new Response(null, { status: 500 });
  return new Response(null, {
    status: safe.status,
    statusText: safe.statusText,
    headers: new Headers(safe.headers),
  });
}

function htmlResponse(html, status = 200, headers = {}) {
  const operationallyAlignedHtml = String(html || "")
    .replaceAll("schema_v22_8_0_asset_dashboard_complete.sql", "schema_v22_7_1_asset_dashboard.sql")
    .replaceAll("V22.8.0 자산 마이그레이션", "V22.7.1 자산 원자성 마이그레이션");
  const body = attachBusinessInfoFooter(attachUiUxRuntime(operationallyAlignedHtml));
  return new Response(body, {
    status,
    headers: { ...HTML_HEADERS, ...shellResponseHints(body, status), ...headers },
  });
}

function responseHeadersWithCookies(baseHeaders = {}, cookies = []) {
  const headers = new Headers(baseHeaders);
  for (const cookie of cookies) {
    if (cookie) headers.append("set-cookie", cookie);
  }
  return headers;
}

function htmlResponseWithCookies(html, status = 200, cookies = [], headers = {}) {
  const body = attachBusinessInfoFooter(attachUiUxRuntime(html));
  return new Response(body, {
    status,
    headers: responseHeadersWithCookies({ ...HTML_HEADERS, ...shellResponseHints(body, status), ...headers }, cookies),
  });
}

function csvResponse(csv, filename = "accountbook_backup.csv") {
  const safeName = String(filename || "accountbook_backup.csv").replace(/[^\x20-\x7E]+/g, "_").replace(/"/g, "");
  const encodedName = encodeURIComponent(String(filename || "accountbook_backup.csv"));
  return new Response("\ufeff" + csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...CORS_HEADERS,
    },
  });
}

function redirectResponse(location, headers = {}) {
  return new Response(null, {
    status: 303,
    headers: {
      location,
      "cache-control": "no-store",
      ...headers,
    },
  });
}

function redirectResponseWithCookies(location, cookies = [], headers = {}) {
  return new Response(null, {
    status: 303,
    headers: responseHeadersWithCookies({
      location,
      "cache-control": "no-store",
      ...headers,
    }, cookies),
  });
}

function getCookie(request, name) {
  const cookie = request.headers.get("cookie") || "";
  const parts = cookie.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === name) {
      try { return decodeURIComponent(v); }
      catch (err) { return ""; }
    }
  }
  return "";
}

function isMobileRequest(request) {
  const ua = request.headers.get("user-agent") || "";
  return /Android|iPhone|iPod|IEMobile|Opera Mini|Mobile/i.test(ua);
}

function isExplicitAdminUrl(url) {
  return url.pathname === "/admin-view" || url.searchParams.get("admin") === "1" || url.searchParams.get("operator") === "1";
}

async function redirectPublicAwayFromAdmin(request, env, location = "/my") {
  return (await verifyAdminSession(request, env)) ? null : redirectResponse(location);
}

function mobileAppLocation(url) {
  const month = url.searchParams.get("month") || "";
  const householdId = url.searchParams.get("household_id") || "";
  const qs = new URLSearchParams();
  if (month) qs.set("month", month);
  if (householdId) qs.set("household_id", householdId);
  const tab = url.searchParams.get("tab") || "";
  const hash = tab === "calendar" ? "#calendar" : tab === "import" ? "#file" : tab === "transactions" ? "#quick" : "";
  return `/app${qs.toString() ? `?${qs.toString()}` : ""}${hash}`;
}

function base64UrlEncode(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeText(value = "") {
  return base64UrlEncode(new TextEncoder().encode(String(value || "")));
}

function base64UrlDecodeText(value = "") {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function base64UrlDecodeBytes(value = "") {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function constantTimeTextEqual(a = "", b = "") {
  const left = new TextEncoder().encode(String(a || ""));
  const right = new TextEncoder().encode(String(b || ""));
  let diff = left.length ^ right.length;
  const size = Math.max(left.length, right.length);
  for (let i = 0; i < size; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}
// @build:exports-start
export {
  base64UrlDecodeBytes, base64UrlDecodeText, base64UrlEncode, base64UrlEncodeText,
  browserFormRequestFailed, constantTimeTextEqual, csvResponse, emergencyReturnUrl, getCookie,
  headOnlyResponse, htmlResponse, htmlResponseWithCookies, isExplicitAdminUrl, isJsonApiPath,
  isMobileRequest, jsonResponse, mobileAppLocation, redirectPublicAwayFromAdmin, redirectResponse,
  redirectResponseWithCookies, renderEmergencyErrorHtml, renderSessionUnavailableHtmlV229122,
  safeHtmlRoute, wantsTransactionDeleteJson,
};
// @build:exports-end
