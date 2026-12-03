// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { safeError } from "../runtime/leases.js";
import { htmlResponse, jsonResponse, redirectResponse } from "../runtime/http.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import {
  fetchAdminHouseholds, selectRequestedScopedHousehold,
} from "../data/households-members-rows.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchUserById } from "../data/users-household-create.js";
import { saveSettingValue } from "./reports-premium.js";
import {
  getMySelectedHousehold, householdChoiceLabelV229118, householdNotFoundResponse,
  myAccessStatusResponse,
} from "./access-control.js";
import {
  HOME_LAYOUT_REPORTS, HOME_LAYOUT_SHORTCUTS, homeLayoutKey, normalizeHomeLayout,
} from "./home-sections.js";
import { readHouseholdRoleOrFailure } from "../domain/users-households.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

// V22.8.81: 예산(/budgets)·정기(/reserve-plans)·설정(/my/settings) 세 화면이 서로를
//   몰라서 진입점이 흩어져 있었다. 특히 /my/settings 는 좌측 사이드바에서만 열려
//   메인 내비게이션으로는 도달할 길이 없었다. 라우트는 그대로 두고 같은 탭 바를
//   세 화면 위에 올려 하나의 묶음으로 보이게 한다.
//   탭 이름과 부제는 "이번 달만 적용되는 예산"과 "매달 반복되는 정기"를 구분한다.
const MONEY_PLAN_TABS = [
  ["budgets", "이번 달 예산", "/budgets"],
  ["reserve-plans", "정기 수입·지출", "/reserve-plans"],
];

// V22.9.151: 탭은 둘이다. 셋째였던 ‘전체 요약’(/my/settings)은 같은 예산 폼을 한 번 더 싣는 화면이라 새 예산 화면이 대신한다(그 주소는 /budgets 로 넘긴다).
// 구성원·조회 역할에게도 같은 두 탭이다(예전에는 canManage 가 아니면 셋째 탭만 뺐다 — 인자는 부르는 쪽 호환을 위해 받기만 한다).
function renderMoneyPlanTabs(active = "budgets", { month = currentMonthKst(), householdId = "" } = {}) {
  const qs = `month=${encodeURIComponent(validMonth(month) || currentMonthKst())}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
  const links = MONEY_PLAN_TABS.map(([key, label, path]) => `<a href="${escapeHtml(`${path}?${qs}`)}"${key === active ? ' class="on" aria-current="page"' : ""}>${escapeHtml(label)}</a>`).join("");
  return `<nav class="abMoneyPlanTabs" aria-label="예산·정기">${links}</nav>`;
}

// V22.9.151: 한 줄 두 칸의 갈래 단추(세로로 쌓인 큰 알약 셋이 첫 화면의 1/3 을 차지했다). 고른 칸은 면·그림자·굵기 + aria-current 로 가른다(색만이 아님).
// 색은 셸 토큰이라 어두운 테마·컬러톤을 따른다.
// V22.9.151 적용(검사 고쳐 쓰기에서 찾음): ① 셸의 어두운 테마 링크 규칙(html[data-ab-resolved-theme="dark"] body.abV22812Shell a{color:var(--ab12-accent)!important}, 명시도 0,2,3)이
// 탭 글자 규칙(0,1,1 · 0,2,1)을 이겨, 어두운 테마의 고른 칸이 밝은 면 위 강조색 글자(대비 1.25~1.60)였다 — 같은 셸 조상을 붙인 선택자를 함께 걸어 명시도를 올린다(0,3,3 · 0,4,3).
// ② 밝은 테마의 안 고른 칸 글자(muted #5f6b7a)가 띠(글자색 7%) 위에서 4.30:1 이었다(15px/600 이라 4.5 필요) — 안 고른 칸도 본문 글자색(약 13:1)으로 쓰고, 고른 칸은 먹색 면·굵기·aria-current 로 가른다.
function moneyPlanTabsCss() {
  return `.abMoneyPlanTabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin:12px 0;padding:4px;border-radius:16px;background:color-mix(in srgb,var(--ab12-text,#191f28) 7%,transparent)}`
    + `.abMoneyPlanTabs a,html[data-ab-resolved-theme] body.abV22812Shell .abMoneyPlanTabs a{display:flex;align-items:center;justify-content:center;min-width:0;min-height:44px;padding:0 10px;border-radius:12px;font-size:15px;font-weight:600;line-height:1.2;color:var(--ab12-text,#191f28)!important;text-decoration:none;white-space:nowrap}`
    + `.abMoneyPlanTabs a.on,html[data-ab-resolved-theme] body.abV22812Shell .abMoneyPlanTabs a.on{background:var(--ab12-text,#191f28);color:var(--ab12-surface,#fff)!important;font-weight:700}`
    + `html[data-ab-resolved-theme="dark"] .abMoneyPlanTabs{background:color-mix(in srgb,var(--ab12-text,#edeff3) 10%,transparent)}`
    // V22.9.151 적용분(Codex 처음 검토 ‘확인 필요’): 강제 색 모드(Windows 고대비)에서는 면이 시스템 색으로 같아지고 셸이 모든 링크에 같은 테두리를 줘, 고른 칸이 굵기(600·700)로만
    // 갈렸다 — 셸 메뉴의 ‘지금 화면’ 표시(.abNavLinks a.active)와 같은 Highlight 외곽선을 고른 칸에 건다. 초점 고리는 셸의 :focus-visible 규칙(명시도 0,2,2)이 이겨 그대로다.
    + `@media(forced-colors:active){.abMoneyPlanTabs a.on{outline:2px solid Highlight!important;outline-offset:-4px}}`;
}


// V22.8.95 (10.1): "마우스 따라오는 표시" 스위치. 기본 켜짐이고 값은 홈 구성과
// 같은 키-값 저장소에 담는다(새 표 없음). 기본값이 켜짐이라 **꺼 둔 사람만** 줄이
// 생긴다 — 대다수 계정에서 저장 자체가 없다.
// V22.9.37 감사 U6: 가계부별로 저장돼 주소에 가계부가 없는 화면(설치 앱)과 다른 가계부 화면에서 다시 켜졌다.
// 사용자별 한 줄로 저장하고 가계부 없이 읽는다. 옛 가계부별 줄은 읽지 않는다(한 번 꺼 둔 사람은 한 번 다시 꺼야 한다).
function cursorPrefKey(userKey) {
  return `cursor:v1:user:${String(userKey || "shared").trim() || "shared"}`;
}
// 옛 가계부별 키. 가계부 삭제 정리(cursor:v1:<가계부>:)와 기존 검사가 이 줄을 보므로 저장할 때 함께 남긴다. 읽지는 않는다.
function legacyCursorPrefKey(householdId, userKey) {
  return `cursor:v1:${String(householdId || "default").trim() || "default"}:${String(userKey || "shared").trim() || "shared"}`;
}
async function handleCursorPreference(request, env, url) {
  const userId = await verifyUserSession(request, env);
  const adminOk = await verifyAdminSession(request, env);
  if (!userId && !adminOk) return jsonResponse({ ok: false, on: true }, 401);
  const value = String(await getSettingValue(env, cursorPrefKey(userId || "shared")).catch(() => "") || "");
  // 값이 없으면 켜짐. 이 폴백이 기본값이다.
  return jsonResponse({ ok: true, on: value !== "off" });
}
async function handleCursorPreferenceSave(request, env) {
  const userId = await verifyUserSession(request, env);
  const adminOk = await verifyAdminSession(request, env);
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const back = `/menu?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  if (!userId && !adminOk) return redirectResponse("/my");
  if (userId && householdId) {
    // V22.9.80 T-35: 역할 조회 실패를 ‘참여자가 아님’으로 읽지 않는다 — 확인하지 못했다고 알리고 저장하지 않는다. 진짜 거절(household_scope)은 그대로다.
    const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/cursor-preference/save" });
    if (failed) return redirectResponse("/app?err=household_role_check_failed");
    if (!role || ["pending", "blocked"].includes(role)) return redirectResponse("/app?err=household_scope");
  }
  const on = String(form.get("cursor") || "") === "on";
  await saveSettingValue(env, cursorPrefKey(userId || "shared"), on ? "on" : "off");
  if (householdId) await saveSettingValue(env, legacyCursorPrefKey(householdId, userId || "shared"), on ? "on" : "off");
  return redirectResponse(`${back}&msg=cursor_saved#abAppearanceTitle`);
}

// V22.8.94 (8.4) 홈 구성 편집 화면.
// 드래그는 만들지 않는다 — 키보드·스크린리더 비용이 크다. 체크와 "위/아래" 버튼
// 두 가지로만 정하고, 둘 다 폼 submit 이라 JS 없이도 끝까지 동작한다.
function renderHomeLayoutSection(title, note, catalogue, section, field) {
  const labels = Object.fromEntries(catalogue);
  const order = safeArray(section.order);
  const rows = order.map((id, index) => {
    const on = !safeArray(section.hidden).includes(id);
    return `<li class="hlRow"><label class="hlPick"><input type="checkbox" name="${field}_on" value="${escapeHtml(id)}"${on ? " checked" : ""}/><span>${escapeHtml(labels[id] || id)}</span></label><input type="hidden" name="${field}_order" value="${escapeHtml(id)}"/><span class="hlMove"><button type="submit" name="move" value="${escapeHtml(`${field}:${id}:up`)}"${index === 0 ? " disabled" : ""} aria-label="${escapeHtml(`${labels[id] || id} 위로`)}">↑</button><button type="submit" name="move" value="${escapeHtml(`${field}:${id}:down`)}"${index === order.length - 1 ? " disabled" : ""} aria-label="${escapeHtml(`${labels[id] || id} 아래로`)}">↓</button></span></li>`;
  }).join("");
  return `<section class="card"><h2>${escapeHtml(title)}</h2><p class="muted">${escapeHtml(note)}</p><ol class="hlList">${rows}</ol></section>`;
}

async function handleHomeLayoutPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  const adminOk = await verifyAdminSession(request, env);
  if (!userId && !adminOk) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  let households = [];
  let selected = null;
  if (userId) {
    const user = await fetchUserById(env, userId);
    const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
    if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
    // V22.9.37 감사 H9: 없는 가계부 id 는 "가계부 없음"으로 돌려보내지 않고 찾을 수 없다고 알린다.
    if (access.invalidRequested) return householdNotFoundResponse({ env, user, requestedId: access.invalidRequested });
    households = access.households;
    selected = access.selected;
  } else {
    households = await fetchAdminHouseholds(env, [url.searchParams.get("household_id")]);
    selected = selectRequestedScopedHousehold(households, url.searchParams.get("household_id") || "");
  }
  if (!selected) return redirectResponse(userId ? "/my/households?err=no_household" : "/?legacy=1");
  const householdId = selected.id || "";
  // V22.9.34 감사 S11: 저장된 홈 구성을 못 읽었으면 기본 구성으로 채운 폼을 그리지 않는다.
  // 그 폼은 전체 구성을 다시 저장하므로, 한 칸만 바꿔도 숨겨 둔 카드·순서가 기본값으로 돌아갔다.
  let layoutReadFailed = false;
  let layout;
  try {
    layout = normalizeHomeLayout(await getSettingValueStrict(env, homeLayoutKey(householdId, userId || "shared")));
  } catch (err) {
    layoutReadFailed = true;
    layout = normalizeHomeLayout("");
    rememberOpsEvent({ kind: "layout_settings_read_failed", severity: "warn", path: "/home-layout", method: "GET", detail: safeError(err) });
  }
  const hh = `month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  const appHref = `/app?${hh}`;
  const msg = url.searchParams.get("msg") || "";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 홈 구성</title><style>*,*:before,*:after{box-sizing:border-box}html,body{max-width:100%;overflow-x:hidden}body{margin:0;background:var(--ab12-bg,#f6f7fb);color:var(--ab12-text,#101828);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:760px;margin:0 auto;padding:16px 16px 120px}.hero,.card{background:var(--ab12-surface,#fff);border:1px solid var(--ab12-line,#e5e7eb);border-radius:var(--ab12-r-lg,16px);padding:var(--ab12-sp-5,20px);margin:12px 0}.hero h1{margin:0 0 7px;font-size:23px}.muted{color:var(--ab12-muted,#667085);line-height:1.6;margin:0 0 12px;font-size:13px}.hlList{list-style:none;margin:0;padding:0;display:grid;gap:8px}.hlRow{display:flex;align-items:center;gap:10px;border:1px solid var(--ab12-line,#e5e7eb);border-radius:var(--ab12-r-md,12px);padding:0 10px;min-height:56px}.hlPick{flex:1;display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;font-weight:800}.hlPick input{width:22px;height:22px}.hlMove{display:flex;gap:6px}.hlMove button{width:44px;height:44px;border:1px solid var(--ab12-line,#e5e7eb);border-radius:var(--ab12-r-sm,8px);background:var(--ab12-surface,#fff);color:var(--ab12-text,#111827);font-size:16px;font-weight:1000;cursor:pointer}.hlMove button[disabled]{opacity:.35;cursor:default}.hlSave{width:100%;min-height:52px;border:0;border-radius:var(--ab12-r-md,12px);background:var(--ab12-action,#111827);color:#fff;font-weight:1000;font-size:15px;cursor:pointer;margin-top:12px}.hlBack{display:inline-flex;align-items:center;min-height:44px;color:var(--ab12-action,#1e3a8a);font-weight:900;text-decoration:none}.ok{background:var(--ab12-accent-soft,#ecfdf5);color:var(--ab12-action,#166534);border-radius:var(--ab12-r-md,12px);padding:12px;font-weight:900;margin:12px 0}.err{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;border-radius:var(--ab12-r-md,12px);padding:12px;font-weight:800;margin:12px 0}.fixedNote{border-left:3px solid var(--ab12-line,#e5e7eb);padding-left:12px;color:var(--ab12-muted,#667085);font-size:13px;line-height:1.7}</style></head><body>${renderUnifiedNav("home", { month, householdId, householdName: householdChoiceLabelV229118(selected, households) || selected.name, role: userId ? String(selected.role || "") : "" })}<main class="wrap"><section class="hero"><h1>홈 구성</h1><p class="muted">${escapeHtml(selected.name || "가계부")} · 홈에 보일 리포트와 바로가기를 고르고 순서를 정합니다. 이 설정은 이 가계부에서 나에게만 적용됩니다.</p><p class="fixedNote">쓸 수 있는 돈, 이번 달 요약, 최근 내역은 홈의 뼈대라 끄거나 옮길 수 없습니다.</p></section>${msg === "saved" ? `<div class="ok">홈 구성을 저장했습니다.</div>` : ""}${layoutReadFailed ? `<div class="err" role="alert">홈 구성을 불러오지 못해 지금은 바꿀 수 없습니다. 저장된 구성은 그대로이니 잠시 뒤 새로고침해 주세요.</div>` : `<form method="post" action="/home-layout/save"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/>${renderHomeLayoutSection("이번 달 리포트", "처음에는 모두 꺼져 있고, 켠 카드는 홈의 ‘이번 달 요약’ 아래에 보입니다. 위아래 버튼으로 순서를 옮깁니다.", HOME_LAYOUT_REPORTS, layout.reports, "reports")}${renderHomeLayoutSection("바로가기", "자주 쓰지 않는 곳은 꺼 두면 홈이 짧아집니다. 전체 메뉴에서는 그대로 갈 수 있습니다.", HOME_LAYOUT_SHORTCUTS, layout.shortcuts, "shortcuts")}<button class="hlSave" type="submit" name="save" value="1">홈 구성 저장</button></form>`}<p><a class="hlBack" href="${escapeHtml(appHref)}">← 홈으로 돌아가기</a></p></main></body></html>`);
}

async function handleHomeLayoutSave(request, env) {
  const userId = await verifyUserSession(request, env);
  const adminOk = await verifyAdminSession(request, env);
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const back = `/home-layout?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  if (!userId && !adminOk) return redirectResponse("/my");
  // 홈 구성은 내 화면 설정이라 가계부를 볼 수 있으면 바꿀 수 있다. 다만 볼 수 없는
  // 가계부의 키에 쓰지 못하게 소속은 확인한다.
  if (userId) {
    // V22.9.80 T-35: 표시 설정 저장과 같다.
    const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/home-layout/save" });
    if (failed) return redirectResponse(`/app?err=household_role_check_failed`);
    if (!role || ["pending", "blocked"].includes(role)) {
      return redirectResponse(`/app?err=household_scope`);
    }
  }
  const read = (field) => {
    const order = form.getAll(`${field}_order`).map((id) => String(id || "").trim());
    const on = form.getAll(`${field}_on`).map((id) => String(id || "").trim());
    return { order, hidden: order.filter((id) => !on.includes(id)) };
  };
  const next = { reports: read("reports"), shortcuts: read("shortcuts") };
  // "위/아래" 버튼도 같은 폼을 보낸다 — 누른 버튼의 값으로 한 칸만 옮기고 저장한다.
  const move = String(form.get("move") || "").trim();
  const [moveField, moveId, moveDir] = move.split(":");
  if (moveField && next[moveField]) {
    const order = next[moveField].order;
    const at = order.indexOf(moveId);
    const to = moveDir === "up" ? at - 1 : at + 1;
    if (at >= 0 && to >= 0 && to < order.length) {
      order.splice(to, 0, order.splice(at, 1)[0]);
    }
  }
  const layout = normalizeHomeLayout(next);
  await saveSettingValue(env, homeLayoutKey(householdId, userId || "shared"), JSON.stringify(layout));
  return redirectResponse(`${back}&msg=saved`);
}
// @build:exports-start
export {
  cursorPrefKey, handleCursorPreference, handleCursorPreferenceSave, handleHomeLayoutPage,
  handleHomeLayoutSave, moneyPlanTabsCss, renderMoneyPlanTabs,
};
// @build:exports-end
