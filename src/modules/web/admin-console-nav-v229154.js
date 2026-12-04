// @build:imports-start
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.154 관리 화면 틀: 관리자 화면에는 사용자 앱 메뉴(기록·분석·예산·자산·함께·설정)와 휴대폰 아래 탭이 함께 그려졌고, 메뉴가 본문 제목 첫 글자를
// 덮었으며 화면마다 오른쪽 위 단추 줄이 달랐다(사용자 2026-12-03 “좌측 탭 메뉴부터 필터 검색 아이디조회 등등 … 전체적으로 개선해야해”).
// 관리자·운영 범위의 내비는 이 틀 하나로 그린다 — 같은 머리줄(맨 위 통합 찾기 칸) + 문의 처리·운영·데이터·점검·설정 묶음의 왼쪽 메뉴.
// 사용자 범위 내비(renderUnifiedNav 의 user)는 그대로다. 메뉴에는 실제로 응답하는 주소만 둔다.

const ADMIN_CONSOLE_MENU_V229154 = [
  { title: "", items: [["home", "관리 홈", "/?legacy=1"]] },
  { title: "문의 처리", items: [["find", "찾기", "/admin/find"], ["households", "가계부", "/admin/households"], ["users", "사용자·회원 번호", "/admin/users"], ["supporters", "후원자", "/admin/supporters"]] },
  { title: "운영", items: [["ops-dashboard", "운영 대시보드", "/ops-dashboard"], ["ops-monitor", "관제", "/ops-monitor"], ["skill-ops", "스킬 운영", "/skill-ops"], ["nlu-ops", "자연어 운영", "/nlu-ops"], ["operation-center", "운영센터", "/operation-center"]] },
  { title: "데이터", items: [["ledger", "기록 관리", "/?legacy=1&tab=transactions"], ["backup", "백업", "/backup"], ["rollback", "복구", "/backup/rollback-candidates"], ["import-history", "가져오기 이력", "/backup/import-history"]] },
  { title: "점검", items: [["identity-audit", "계정 점검", "/identity-audit"], ["diagnostics", "시스템 진단", "/diagnostics"], ["deployment-check", "배포 점검", "/deployment-check"]] },
  { title: "설정", items: [["settings", "보안 설정", "/settings"]] },
];

// 옛 화면이 넘기는 active 이름을 메뉴 항목으로 옮긴다. 메뉴에 없는 운영 화면(릴리스 점검·감사 화면들)은 운영센터를 켠다.
const ADMIN_CONSOLE_ACTIVE_ALIASES_V229154 = new Map([
  ["overview", "home"], ["records", "ledger"], ["transactions", "ledger"], ["household-detail", "households"], ["user-detail", "users"],
  ["backup-preview", "backup"], ["backup-compare", "backup"], ["backup-select", "backup"], ["backup-final", "backup"], ["backup-apply", "backup"], ["import", "backup"],
  ["rollback-candidates", "rollback"], ["rollback-final", "rollback"],
  ["ops-events", "ops-dashboard"], ["ops-health", "ops-dashboard"], ["ops-traffic", "ops-dashboard"],
  // 관리자 분류 설정은 기록 관리에서, 단톡방 연결 점검은 가계부 문의에서 여는 화면이라 그 항목을 켠다(운영센터가 켜지던 것).
  ["categories", "ledger"], ["group-household-links", "households"],
  // V22.9.156: 카카오 저장 확인(/kakao-recent)의 가계부 고르기는 그 화면을 여는 시스템 진단 항목을 켠다.
  ["kakao-recent", "diagnostics"],
]);
const ADMIN_CONSOLE_DATA_KEYS_V229154 = new Set(["ledger", "backup", "rollback", "import-history"]);

function adminConsoleActiveKeyV229154(active = "") {
  const key = String(active || "").trim();
  if (ADMIN_CONSOLE_MENU_V229154.some((group) => group.items.some((item) => item[0] === key))) return key;
  if (ADMIN_CONSOLE_ACTIVE_ALIASES_V229154.has(key)) return ADMIN_CONSOLE_ACTIVE_ALIASES_V229154.get(key);
  return "operation-center";
}

// 화면 안 style 하나(새 1년 캐시 자산 없음). id 는 예전 관리자 내비 style 과 같은 unifiedNavStyle 이라 공용 후처리가 <head> 로 옮긴다.
// 넓은 화면(1024px 이상)은 왼쪽 232px 고정 메뉴 + 본문 왼쪽 여백, 좁은 화면은 머리줄의 [메뉴] 로 여는 서랍이다. 옛 관리자 화면의 고정 사이드바·아래 탭은 숨긴다.
const ADMIN_CONSOLE_NAV_STYLE_V229154 = `<style id="unifiedNavStyle">`
  + `:root{--adc-w:232px}`
  + `body.adcBody{padding-left:var(--adc-w)!important;box-sizing:border-box}`
  + `body.adcBody .pcSidebar,body.adcBody .mobileBottomNav,body.adcBody .abNavBottom,body.adcBody nav.bottom,body.adcBody .topMiniActions{display:none!important}`
  + `body.adcBody.desktopLedger .wrap{margin-left:0!important;max-width:1280px}`
  + `body.adcBody .hero{position:static!important;top:auto!important;margin-left:0!important;margin-right:0!important;height:auto!important;min-height:0!important}`
  // 관리 홈(옛 대시보드)의 머리는 PC 에서 맨 위 띠(높이 64·위 여백 0)였다 — 관리 틀 머리줄 바로 밑에 붙어 보여 카드 모양으로 띄운다.
  + `@media (min-width:1024px){body.adcBody.desktopLedger .hero{margin:16px 0 14px!important;padding:12px 18px!important;border:1px solid #e2e8f0!important;border-radius:14px!important}}`
  // 기록 관리 탭: 빠른 입력(270px)을 표 왼쪽에 두면 1440 폭에서도 표의 금액·처리 칸이 잘렸다(예전부터) — 넓은 화면이 아니면 빠른 입력을 표 위로.
  + `@media (max-width:1600px){body.adcBody.desktopLedger.tab-transactions .txPageGrid{grid-template-columns:1fr!important}body.adcBody.desktopLedger.tab-transactions #quickAddSection{position:relative!important;top:auto!important;width:100%!important}}`
  + `body.adcBody .card{content-visibility:visible}`
  // 백업 화면(백업센터·적용·비교·후보·이력)은 예전에 사용자 셸을 함께 받아 셸의 V22.9.79 F-10 규칙(긴 가계부 이름이 든 select·5칸 격자·표가 든 카드)이 붙었다.
  // 관리 화면은 이제 셸을 받지 않으므로 그 배치 규칙만 관리 틀로 옮긴다(다크 모드는 관리 화면에 없다).
  + `body.adcBody form.upload :is(input,select,button){min-width:0}body.adcBody .card:has(>table){overflow-x:auto}body.adcBody .card:has(>table) :is(th,td){word-break:keep-all}body.adcBody .filters select{min-width:0;max-width:100%}`
  + `@media(max-width:980px){body.adcBody form.upload{grid-template-columns:minmax(0,1fr)}}@media(min-width:981px){body.adcBody form.upload[action="/backup/apply"]{grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))}body.adcBody form.upload[action="/backup/apply"] input[type=file]{grid-column:1/-1}}`
  + `.adcBar{position:sticky;top:0;z-index:80;display:flex;align-items:center;gap:12px;min-height:58px;padding:9px 20px;background:#fff;border-bottom:1px solid #e2e8f0;box-sizing:border-box;font-family:inherit}`
  + `.adcBrand{font-size:15px;font-weight:800;color:#0f172a;text-decoration:none;white-space:nowrap}`
  + `.adcFind{display:flex;align-items:center;gap:6px;flex:1;min-width:0;max-width:620px;margin:0 0 0 auto}`
  // 머리줄 단추·찾기 칸·서랍 [닫기] 는 너비를 못박는다 — 계정 점검처럼 화면이 전역으로 `button{width:100%}` 를 쓰면 390 폭에서 [메뉴]·[찾기] 가 한 줄을 다 차지했다.
  + `#adcBar .adcFind input{flex:1;min-width:0;width:auto!important;height:40px;margin:0;padding:0 12px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;color:#0f172a;font:inherit;font-size:15px;box-sizing:border-box}`
  + `#adcBar .adcFind button,#adcBar .adcMenuBtn{flex:none;width:auto!important;height:40px;min-height:40px;margin:0;padding:0 14px;border:0;border-radius:10px;background:#0f172a;color:#fff;font:inherit;font-size:14px;font-weight:700;white-space:nowrap;cursor:pointer}`
  + `#adcBar .adcMenuBtn{display:none;background:#e2e8f0;color:#0f172a}`
  + `.adcSr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}`
  + `.adcNav{position:fixed;left:0;top:0;bottom:0;z-index:90;width:var(--adc-w);overflow-y:auto;padding:14px 10px 28px;background:#0f172a;color:#e2e8f0;box-sizing:border-box;font-size:14px;line-height:1.35}`
  + `.adcNavHead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 10px 10px;border-bottom:1px solid #1e293b}`
  + `.adcNavHead b{font-size:15px;color:#fff}`
  + `#adcNav .adcNavClose{display:none;flex:none;width:auto!important;min-height:36px;padding:0 10px;border:0;border-radius:8px;background:#1e293b;color:#e2e8f0;font:inherit;cursor:pointer}`
  + `.adcGroup{margin:10px 0 0}`
  + `.adcGroupTitle{margin:0 12px 4px;font-size:12px;font-weight:700;color:#94a3b8}`
  + `#adcNav a{display:flex;align-items:center;min-height:32px;padding:5px 12px;border-radius:8px;background:transparent;color:#cbd5e1;font-weight:500;text-decoration:none}`
  + `#adcNav a:hover,#adcNav a:focus-visible{background:#1e293b;color:#fff}`
  + `#adcNav a[aria-current="page"]{background:#2563eb;color:#fff;font-weight:700}`
  + `#adcNav form{margin:12px 2px 0;padding:10px 0 0;border-top:1px solid #1e293b}`
  + `#adcNav .adcLogout{width:100%;min-height:38px;padding:0 12px;border:1px solid #334155;border-radius:8px;background:transparent;color:#e2e8f0;font:inherit;text-align:left;cursor:pointer}`
  + `.adcScrim{position:fixed;inset:0;z-index:85;background:rgba(15,23,42,.45)}`
  + `.adcScrim[hidden]{display:none}`
  + `@media (max-width:1023px){`
  + `body.adcBody{padding-left:0!important}`
  + `.adcBar{flex-wrap:wrap;padding:8px 12px;gap:8px}`
  + `#adcBar .adcMenuBtn{display:inline-flex;align-items:center}`
  + `.adcFind{order:3;flex:1 1 100%;max-width:none;margin:0}`
  + `.adcNav{width:min(84vw,300px);transform:translateX(-102%);visibility:hidden;transition:transform var(--ab12-dur,180ms) var(--ab12-ease,ease),visibility var(--ab12-dur,180ms)}`
  + `html.adcNavOpen .adcNav{transform:none;visibility:visible}`
  + `#adcNav .adcNavClose{display:inline-flex;align-items:center}`
  + `}`
  + `@media (prefers-reduced-motion:reduce){.adcNav{transition:none}}`
  + `</style>`;

// 서랍 여닫기(좁은 화면). 바깥(어두운 막)·Esc·[닫기] 로 닫는다. 넓은 화면에서는 단추가 숨어 있어 쓰이지 않는다.
const ADMIN_CONSOLE_NAV_SCRIPT_V229154 = `<script id="adcNavRuntime">(function(){var d=document.documentElement,b=document.getElementById("adcMenuBtn"),n=document.getElementById("adcNav"),s=document.getElementById("adcScrim"),c=document.getElementById("adcNavClose");if(!b||!n)return;function set(o){d.classList.toggle("adcNavOpen",o);b.setAttribute("aria-expanded",o?"true":"false");if(s)s.hidden=!o;if(o){var a=n.querySelector("a");if(a)a.focus();}}b.addEventListener("click",function(){set(!d.classList.contains("adcNavOpen"));});if(s)s.addEventListener("click",function(){set(false);});if(c)c.addEventListener("click",function(){set(false);b.focus();});document.addEventListener("keydown",function(e){if(e.key==="Escape"&&d.classList.contains("adcNavOpen")){set(false);b.focus();}});})();</script>`;

function renderAdminConsoleNavV229154(active = "", opts = {}) {
  const scope = ["ops", "admin"].includes(String(opts.scope || "")) ? String(opts.scope) : "admin";
  const householdId = String(opts.householdId || "");
  const hhQuery = householdId ? `household_id=${encodeURIComponent(householdId)}` : "";
  const current = adminConsoleActiveKeyV229154(active);
  const link = ([key, label, href]) => {
    // 데이터 묶음은 지금 보던 가계부를 그대로 넘긴다(백업·복구·가져오기 이력·기록 관리가 같은 가계부로 열린다).
    const target = hhQuery && ADMIN_CONSOLE_DATA_KEYS_V229154.has(key) ? `${href}${href.includes("?") ? "&" : "?"}${hhQuery}` : href;
    return `<a href="${escapeHtml(target)}"${key === current ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`;
  };
  const groups = ADMIN_CONSOLE_MENU_V229154.map((group) => `<div class="adcGroup"${group.title ? ` role="group" aria-label="${escapeHtml(group.title)}"` : ""}>${group.title ? `<p class="adcGroupTitle">${escapeHtml(group.title)}</p>` : ""}${group.items.map(link).join("")}</div>`).join("");
  const query = String(opts.adminQuery || "");
  return `<div class="abNavScope" data-nav-scope="${scope}" data-ab-hh="${escapeHtml(householdId)}" hidden></div>${ADMIN_CONSOLE_NAV_STYLE_V229154}`
    + `<header class="adcBar" id="adcBar"><button type="button" class="adcMenuBtn" id="adcMenuBtn" aria-controls="adcNav" aria-expanded="false">메뉴</button>`
    + `<a class="adcBrand" href="/?legacy=1">말해가계부 관리</a>`
    // V22.9.154 Codex 처음 검토 P1: 찾기는 POST — 붙여 넣은 카카오 주소의 채팅 키가 주소창·브라우저 기록·복귀 주소에 남지 않게 서버가 허용한 식별자만 남겨 넘긴다.
    + `<form class="adcFind" method="post" action="/admin/find" role="search"><label class="adcSr" for="adcFindQ">가계부·사용자 찾기</label>`
    + `<input id="adcFindQ" name="q" type="search" value="${escapeHtml(query)}" placeholder="주소·가계부 id·회원 번호·초대코드·이름" autocomplete="off" spellcheck="false" enterkeyhint="search"/>`
    + `<button type="submit">찾기</button></form></header>`
    + `<aside id="adcNav" class="adcNav" aria-label="관리 메뉴"><div class="adcNavHead"><b>관리 메뉴</b><button type="button" class="adcNavClose" id="adcNavClose">닫기</button></div>`
    + `<nav>${groups}<form method="post" action="/logout"><button type="submit" class="adcLogout">로그아웃</button></form></nav></aside>`
    + `<div class="adcScrim" id="adcScrim" hidden></div>${ADMIN_CONSOLE_NAV_SCRIPT_V229154}`;
}
// @build:exports-start
export { renderAdminConsoleNavV229154 };
// @build:exports-end
