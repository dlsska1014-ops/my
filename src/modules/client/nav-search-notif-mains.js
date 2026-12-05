// @build:imports-start
import { AB_NAV_ICON_PATHS } from "../assets/icon-paths.js";
import {
  AB_ACCOUNTBOOK_NOTIF_JS_CACHE, AB_ACCOUNTBOOK_SEARCH_JS_CACHE, AB_ACCOUNTBOOK_STAGE4_NAV_JS_CACHE,
  AB_MOBILE_HOME_SHELL_JS_CACHE,
} from "../assets/asset-registry.js";
import { mobileHomeJsAsset } from "../assets/theme-home-assets.js";
import { abCategoryRulesJsAsset } from "../nlu/category-rules.js";
// @build:imports-end

function mobileHomeNavStateClientMain() {
  var mobileLinks = Array.from(document.querySelectorAll(".bottom a.tab"));
  var desktopLinks = Array.from(document.querySelectorAll(".homeDesktopNav nav a"));
  if (!mobileLinks.length && !desktopLinks.length) return;
  var desktopMedia = typeof window.matchMedia === "function" ? window.matchMedia("(min-width:1024px)") : null;
  var allLinks = mobileLinks.concat(desktopLinks);
  function sectionKey(link) {
    var href = String(link?.getAttribute("href") || "");
    if (href === "#feed") return "feed";
    if (href === "#add") return "add";
    if (href === "#top") return "top";
    return "";
  }
  function hashKey() {
    var hash = String(window.location?.hash || "");
    return hash === "#feed" ? "feed" : hash === "#add" ? "add" : "top";
  }
  function activeMobileKey() {
    var active = mobileLinks.find(function(link) { return link.classList.contains("active") && sectionKey(link); });
    return active ? sectionKey(active) : hashKey();
  }
  function setCurrent(key) {
    var nextKey = ["top", "feed", "add"].includes(key) ? key : "top";
    allLinks.forEach(function(link) {
      var matches = sectionKey(link) === nextKey;
      if (sectionKey(link)) link.classList.toggle("active", matches);
      link.removeAttribute("aria-current");
    });
    var visibleLinks = desktopMedia?.matches ? desktopLinks : mobileLinks;
    var current = visibleLinks.find(function(link) { return sectionKey(link) === nextKey; });
    if (current) current.setAttribute("aria-current", "location");
  }
  function syncAfterScroll() {
    var run = function() { setCurrent(activeMobileKey()); };
    if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(run);
    else run();
  }
  allLinks.forEach(function(link) {
    link.addEventListener("click", function() {
      var key = sectionKey(link);
      if (key) setCurrent(key);
    });
  });
  window.addEventListener("hashchange", function() { setCurrent(hashKey()); });
  window.addEventListener("scroll", syncAfterScroll, { passive: true });
  if (desktopMedia) {
    var syncMedia = function() { setCurrent(activeMobileKey()); };
    if (typeof desktopMedia.addEventListener === "function") desktopMedia.addEventListener("change", syncMedia);
    else if (typeof desktopMedia.addListener === "function") desktopMedia.addListener(syncMedia);
  }
  setCurrent(window.location?.hash ? hashKey() : activeMobileKey());
}

function mobileHomeShellJsAsset() {
  if (!AB_MOBILE_HOME_SHELL_JS_CACHE) {
    AB_MOBILE_HOME_SHELL_JS_CACHE = [
      // 분류 규칙이 먼저 정의돼 있어야 이 아래 빠른입력 파서가 읽을 수 있다.
      // 홈은 이 자산을 이미 받고 있으므로 요청이 늘지 않는다.
      abCategoryRulesJsAsset(),
      mobileHomeJsAsset(),
      `(${mobileHomeNavStateClientMain.toString()})();`,
    ].join("\n");
  }
  return AB_MOBILE_HOME_SHELL_JS_CACHE;
}

// V22.9.85 (디자인 작업 지시서 T-10): 메뉴 아이콘 26개는 손으로 쓴 path 표 대신 생성 파일(assets/icon-paths.js, Lucide)의 AB_NAV_ICON_PATHS 를
// 인자로 받는다. 이름(home·records·…)은 그대로이고, 모르는 이름은 예전처럼 집 모양으로 돌아간다. 선 굵기·크기는 .abNavIconSvg CSS 가 정한다.
function accountbookStage4NavClientMain(iconPaths) {
  "use strict";
  function iconSvg(name) {
    var d = iconPaths[name] || iconPaths.home;
    return '<svg class="abNavIconSvg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>';
  }
  // V22.9.37 감사 H1·U3: 쿠키로 채운 진입(설치 앱 /app)은 주소에 household_id 가 없다. 서버가 실제로 그린 가계부를 내비 범위
  // 표식(data-ab-hh)에 싣고, 여기서 먼저 읽어 하단 탭·빠른 입력 링크가 그 가계부를 물고 가게 한다.
  function scopeHousehold() {
    var node = document.querySelector(".abNavScope[data-ab-hh]");
    return (node && node.getAttribute("data-ab-hh")) || "";
  }
  function contextQuery() {
    var params = new URLSearchParams(location.search);
    var month = params.get("month") || new Date(Date.now() + 32400000).toISOString().slice(0, 7);
    var household = scopeHousehold() || params.get("household_id") || "";
    return "month=" + encodeURIComponent(month) + (household ? "&household_id=" + encodeURIComponent(household) : "");
  }
  // V22.9.83: 서버 하단 탭(unified-nav.js bottomDefs)과 같은 다섯 칸·같은 이름이다. 예전에는 여기만 홈·기록·입력·예산·전체여서
  // 서버가 그린 탭(홈·거래·입력·통계·예산)이 화면이 뜨는 순간 다른 이름으로 바뀌었다. 전체 메뉴는 위쪽 막대 단추가 연다.
  function items() {
    var query = contextQuery();
    return [
      { key: "home", icon: "home", label: "홈", href: "/app?" + query },
      { key: "records", icon: "records", label: "내역", href: "/app?" + query + "&tab=transactions" },
      { key: "quick", icon: "plus", label: "입력", href: "/app?" + query + "&quick=1#quick", quick: true },
      { key: "stats", icon: "stats", label: "분석", href: "/my/analysis?" + query },
      { key: "budgets", icon: "budget", label: "예산", href: "/budgets?" + query },
    ];
  }
  function activeKey() {
    var path = String(location.pathname || "");
    var params = new URLSearchParams(location.search);
    if (path.indexOf("settlement") >= 0) return "settlement";
    // V22.9.83: 종합 리포트 보기(view=report)도 사이드바의 소비 분석 한 항목이 켠다(따로 있던 "분석" 항목을 뺐다).
    if (path === "/my/analysis") return "stats";
    // V22.9.85 R-4: 설정(전체 요약) 화면은 서버(unified-nav activeAliases settings → budgets)처럼 예산을 켠다. 예전에는 ""를 돌려 서버가 켠 표시까지 지웠다.
    if (path.indexOf("budgets") >= 0 || path === "/my/settings") return "budgets";
    if (path === "/menu") return "menu";
    if (path === "/my/households") return "my-households";
    if (path === "/my/members") return "members";
    if (path === "/my/groups") return "groups";
    if (path === "/my/backup") return params.get("mode") === "import" || location.hash === "#myImportForm" ? "import" : "backup";
    if (path === "/payment-methods") return "payment-methods";
    if (path === "/reserve-plans") return "reserve-plans";
    if (path === "/reports") return "reports";
    if (path === "/annual" || path === "/annual-report") return "annual";
    if (path === "/goals" || path === "/savings-goals") return "goals";
    if (["/budget-alerts", "/today-budget", "/monthly-forecast", "/fixed-preview"].indexOf(path) >= 0) return "budget-alerts";
    if (path === "/smart-tools" || path === "/my/premium") return "smart-tools";
    if (path === "/keyword-guide" || path === "/categories") return "categories";
    if (path === "/my/backup-login") return "backup-login";
    if (path === "/app" && params.get("view") === "calendar") return "calendar";
    if (path === "/app" && (location.hash === "#feed" || params.get("tab") === "transactions")) return "records";
    if (path === "/app") return "home";
    return "";
  }
  function render(nav) {
    var active = activeKey();
    nav.setAttribute("aria-label", "모바일 주요 메뉴");
    nav.innerHTML = items().map(function(item) {
      var on = item.key === active;
      var classes = (on ? "active " : "") + (item.quick ? "abNavQuickInput" : "");
      return '<a data-key="' + item.key + '" class="' + classes.trim() + '" ' + (item.quick ? 'data-ab-quick-open ' : '') + (on ? 'aria-current="page" ' : "") + 'href="' + item.href + '"><i>' + iconSvg(item.icon) + "</i><span>" + item.label + "</span></a>";
    }).join("");
  }
  function hydrateIcons() {
    Array.from(document.querySelectorAll("[data-ab-nav-icon]")).forEach(function(target) {
      target.innerHTML = iconSvg(target.getAttribute("data-ab-nav-icon") || "home");
    });
  }
  var mobileMenuReturnFocus = null;
  function syncActiveNavigation() {
    var active = activeKey();
    var sidebarActive = active === "home" ? "app" : active;
    Array.from(document.querySelectorAll(".abLayoutNav a[data-key]")).forEach(function(link) {
      var on = link.getAttribute("data-key") === sidebarActive;
      link.classList.toggle("active", on);
      if (on) {
        link.setAttribute("aria-current", "page");
        var group = link.closest("details.abNavGroup");
        if (group) group.open = true;
      } else link.removeAttribute("aria-current");
    });
    Array.from(document.querySelectorAll(".abNavBottom a[data-key]")).forEach(function(link) {
      var key = link.getAttribute("data-key") || "";
      var on = key === active || (key === "home" && active === "app") || (key === "records" && active === "calendar") || (key === "budgets" && active === "reserve-plans");
      link.classList.toggle("active", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }
  function syncMobileMenu(open) {
    document.body.classList.toggle("abMobileNavOpen", !!open);
    var button = document.getElementById("abMobileMenuButton");
    if (button) button.setAttribute("aria-expanded", open ? "true" : "false");
    var drawer = document.getElementById("abDesktopSidebar");
    if (drawer && window.matchMedia && window.matchMedia("(max-width:899px)").matches) drawer.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) {
      mobileMenuReturnFocus = document.activeElement;
      var activeLink = drawer && drawer.querySelector('a[aria-current="page"]');
      var target = activeLink || (drawer && drawer.querySelector("a,summary,button"));
      if (target && target.focus) target.focus();
    } else if (mobileMenuReturnFocus && mobileMenuReturnFocus.focus) {
      mobileMenuReturnFocus.focus();
      mobileMenuReturnFocus = null;
    }
  }
  function syncSideNav(collapsed) {
    document.body.classList.toggle("abNavCollapsed", !!collapsed);
    var button = document.getElementById("abDesktopNavToggle");
    if (button) {
      button.setAttribute("aria-expanded", collapsed ? "false" : "true");
      button.setAttribute("aria-label", collapsed ? "사이드바 펼치기" : "사이드바 접기");
    }
  }
  function bindShell() {
    window.syncAbMobileMenu = syncMobileMenu;
    window.syncAbSideNav = syncSideNav;
    window.toggleAbSideNav = function() {
      var collapsed = !document.body.classList.contains("abNavCollapsed");
      syncSideNav(collapsed);
      try { localStorage.setItem("abNavCollapsed", collapsed ? "1" : "0"); } catch (_error) {}
    };
    window.toggleAbMobileNav = function() { syncMobileMenu(!document.body.classList.contains("abMobileNavOpen")); };
    try { syncSideNav(localStorage.getItem("abNavCollapsed") === "1"); } catch (_error) { syncSideNav(false); }
    var mobileMedia = window.matchMedia ? window.matchMedia("(max-width:899px)") : null;
    var syncShellMedia = function() {
      var drawer = document.getElementById("abDesktopSidebar");
      if (!drawer) return;
      if (mobileMedia && mobileMedia.matches) drawer.setAttribute("aria-hidden", document.body.classList.contains("abMobileNavOpen") ? "false" : "true");
      else {
        document.body.classList.remove("abMobileNavOpen");
        drawer.removeAttribute("aria-hidden");
        var button = document.getElementById("abMobileMenuButton");
        if (button) button.setAttribute("aria-expanded", "false");
      }
    };
    syncShellMedia();
    if (mobileMedia) {
      if (typeof mobileMedia.addEventListener === "function") mobileMedia.addEventListener("change", syncShellMedia);
      else if (typeof mobileMedia.addListener === "function") mobileMedia.addListener(syncShellMedia);
    }
    document.addEventListener("click", function(event) {
      var link = event.target && event.target.closest && event.target.closest(".abLayoutNav a");
      if (link && window.matchMedia && window.matchMedia("(max-width:899px)").matches) { syncMobileMenu(false); return; }
      var drawer = event.target && event.target.closest && event.target.closest(".abLayoutNav");
      var top = event.target && event.target.closest && event.target.closest(".abNavMobileTop");
      if (document.body.classList.contains("abMobileNavOpen") && !drawer && !top) syncMobileMenu(false);
    });
    document.addEventListener("keydown", function(event) {
      if (event.key === "Escape") { syncMobileMenu(false); return; }
      if (event.key !== "Tab" || !document.body.classList.contains("abMobileNavOpen")) return;
      var drawer = document.getElementById("abDesktopSidebar");
      if (!drawer) return;
      var focusable = Array.from(drawer.querySelectorAll("a,button,summary")).filter(function(node) { return node.offsetParent !== null && !node.hasAttribute("disabled"); });
      if (!focusable.length) return;
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }
  var globalActionReturnFocus = null;
  function globalActionMarkup() {
    // V22.9.87 T-19: 검색 단추의 ‘/’ 표시는 데스크톱 사이드바에서만 보인다(모바일 서랍에서는 CSS 가 숨긴다).
    // 알림·화면 설정은 데스크톱에서 글자 없는 아이콘 단추가 되므로 마우스용 title 을 둔다(이름은 그대로 aria-label·글자).
    return '<div class="abGlobalActions" data-ab-quick-dock aria-label="빠른 실행">' +
      '<button type="button" class="abGlobalAction" data-abv5-search-open>' + iconSvg("search") + '<span>거래 검색</span><kbd class="abNavKbd" aria-hidden="true">/</kbd></button>' +
      '<a class="abGlobalAction abGlobalActionPrimary abGlobalActionQuick" data-ab-global-direct="quick" data-ab-quick-open href="/app?' + contextQuery() + '#add">' + iconSvg("plus") + '<span>빠른 입력</span></a>' +
      '<button type="button" class="abGlobalAction" data-abv5-notif-open aria-label="알림 센터" title="알림 센터">' + iconSvg("bell") + '<span>알림</span><span class="abV5NotifBadge" hidden></span></button>' +
      '<button type="button" class="abGlobalAction" data-ab-global-open="appearance" title="화면 설정">' + iconSvg("palette") + '<span>화면 설정</span></button>' +
      // V22.8.87 M1: 모바일 상단바의 "작업" 버튼을 뺐다. 그 버튼이 열던 목록은
      // 검색·알림·화면 설정 셋이었고, 셋 다 이제 전체 메뉴 서랍 안에 직접 놓인다.
      // 상단바에 아이콘을 쌓으면 좁은 화면에서 가계부 이름과 자리를 다툰다.
      '</div>';
  }
  function dialogMarkup() {
    return '<dialog id="abGlobalActionDialog" class="abGlobalDialog" aria-labelledby="abGlobalDialogTitle">' +
      '<header class="abGlobalDialogHeader"><div><h2 id="abGlobalDialogTitle">공통 작업</h2><p id="abGlobalDialogDescription">현재 가계부와 기준 월을 유지합니다.</p></div><button type="button" class="abGlobalDialogClose" data-ab-global-close aria-label="닫기">×</button></header>' +
      '<div class="abGlobalDialogBody" data-ab-global-panel="actions"><div class="abGlobalActionGrid">' +
      '<button type="button" class="abGlobalActionChoice" data-abv5-search-open>' + iconSvg("search") + '<span>거래 검색</span></button>' +
      '<a class="abGlobalActionChoice" data-ab-quick-open href="/app?' + contextQuery() + '#add">' + iconSvg("plus") + '<span>빠른 입력</span></a>' +
      '<button type="button" class="abGlobalActionChoice" data-abv5-notif-open>' + iconSvg("bell") + '<span>알림 센터</span><span class="abV5NotifBadge" hidden></span></button>' +
      '<button type="button" class="abGlobalActionChoice" data-ab-global-open="appearance">' + iconSvg("palette") + '<span>화면 설정</span></button>' +
      '</div></div>' +
      '<div class="abGlobalDialogBody" data-ab-global-panel="appearance" hidden><div class="abGlobalAppearance"><div class="abGlobalAppearanceRow"><b>화면 모드</b><div class="abGlobalAppearanceChoices" role="group" aria-label="화면 모드"><button type="button" data-ab-theme-choice="light" aria-pressed="false">라이트</button><button type="button" data-ab-theme-choice="dark" aria-pressed="false">다크</button></div></div><div class="abGlobalAppearanceRow"><b>컬러톤</b><div class="abGlobalAppearanceChoices" role="group" aria-label="컬러톤"><button type="button" data-ab-tone-choice="blue" aria-pressed="false">블루</button><button type="button" data-ab-tone-choice="emerald" aria-pressed="false">그린</button><button type="button" data-ab-tone-choice="violet" aria-pressed="false">바이올렛</button><button type="button" data-ab-tone-choice="amber" aria-pressed="false">앰버</button></div></div><p class="abGlobalAppearanceNote">설정은 이 브라우저에 저장되며 모든 로그인 후 화면에 적용됩니다.</p></div></div>' +
      '</dialog>';
  }
  function openGlobalAction(panelName, trigger) {
    var dialog = document.getElementById("abGlobalActionDialog");
    if (!dialog) return;
    if (!dialog.open) globalActionReturnFocus = trigger || document.activeElement;
    Array.from(dialog.querySelectorAll("[data-ab-global-panel]")).forEach(function(panel) { panel.hidden = panel.getAttribute("data-ab-global-panel") !== panelName; });
    var titles = { actions: ["공통 작업", "현재 가계부와 기준 월을 유지합니다."], appearance: ["화면 설정", "라이트·다크 모드와 포인트 컬러를 선택합니다."] };
    var copy = titles[panelName] || titles.actions;
    var title = document.getElementById("abGlobalDialogTitle");
    var description = document.getElementById("abGlobalDialogDescription");
    if (title) title.textContent = copy[0];
    if (description) description.textContent = copy[1];
    document.body.classList.add("abGlobalDialogOpen");
    if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    else dialog.setAttribute("open", "");
    var focusTarget = dialog.querySelector('[data-ab-global-panel="' + panelName + '"] button, [data-ab-global-panel="' + panelName + '"] a');
    if (focusTarget && focusTarget.focus) focusTarget.focus();
  }
  function closeGlobalAction() {
    var dialog = document.getElementById("abGlobalActionDialog");
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
    document.body.classList.remove("abGlobalDialogOpen");
    if (globalActionReturnFocus && globalActionReturnFocus.focus) globalActionReturnFocus.focus();
    globalActionReturnFocus = null;
  }
  function restoreGlobalActionFocus() {
    document.body.classList.remove("abGlobalDialogOpen");
    if (globalActionReturnFocus && globalActionReturnFocus.focus) globalActionReturnFocus.focus();
    globalActionReturnFocus = null;
  }
  // V22.8.87 M1: 예전에는 "작업" 버튼을 상단바로 옮겨 붙였다. 이제 그 버튼이 없고,
  // 검색·알림·화면 설정 셋을 전체 메뉴 서랍 안으로 옮긴다.
  //
  // 복제가 아니라 이동을 쓴다: 검색·알림 트리거는 첫 번째 요소에만 묶일 수 있어
  // 복제본은 눌러도 아무 일이 없는 채로 조용히 남을 수 있다.
  // 대신 되돌리는 길을 만든다 — 창을 넓혔을 때 서랍에 남아 있으면 데스크톱에서 사라진다.
  // 폭이 바뀔 때마다 제자리를 다시 잡는다.
  //
  // V22.9.87 (작업 지시서 T-19): 900px 이상에서 본문 아래 가운데 떠 있던 4버튼 독이 스크롤 중 글줄을 덮었다(T-08 가림 측정).
  // 데스크톱 제자리를 바꾼다 — 거래 검색은 사이드바 브랜드 아래 한 줄(‘/’ 표시), 알림·화면 설정·금액 가리기는
  // 머리말 오른쪽 위 44px 아이콘 단추 묶음(.abDeskActions), 빠른 입력만 독에 남아 오른쪽 아래 떠 있는 단추가 된다.
  // 묶음은 머리말(.abV5PageHeader, 블록) 첫 자식으로 넣고 CSS 가 오른쪽에 띄운다(float) — 제목·안내문·조작 줄이
  // 그 자리를 비켜 흐르므로 화면마다 비울 너비를 따로 적지 않는다. 머리말이 없는 화면(연간 리포트·전체 메뉴)은
  // 본문 맨 위 오른쪽 한 줄(.abDeskActionsRow)에 둔다. 금액 가리기 눈 단추(lucian-e-mains.js 가 사이드바 위 줄에 붙인 것)도
  // 데스크톱에서는 이 묶음으로 옮기고 모바일 폭에서 제자리로 돌린다.
  var GLOBAL_ACTION_ORDER = ["[data-abv5-search-open]", "[data-ab-quick-open]", "[data-abv5-notif-open]", "[data-ab-global-open='appearance']"];
  var DESK_HEAD_ACTIONS = ["[data-abv5-notif-open]", "[data-ab-global-open='appearance']"];
  var mobileActionQuery = window.matchMedia ? window.matchMedia("(max-width:899px)") : null;
  function findGlobalAction(selector) {
    return document.querySelector(".abGlobalActions " + selector) || document.querySelector(".abNavDrawerActions " + selector) ||
      document.querySelector(".abNavSearchSlot " + selector) || document.querySelector(".abDeskActions " + selector);
  }
  function deskActionHost() {
    var head = document.querySelector(".abV5PageHeader");
    if (head && window.getComputedStyle(head).display === "block") return head;
    return document.getElementById("abMainContent");
  }
  function placeDeskActions() {
    var navTop = document.querySelector(".abLayoutNav .abNavTop");
    var search = findGlobalAction("[data-abv5-search-open]");
    if (navTop && search) {
      var slot = document.querySelector(".abNavSearchSlot");
      if (!slot) {
        slot = document.createElement("div");
        slot.className = "abNavSearchSlot";
        navTop.parentNode.insertBefore(slot, navTop.nextSibling);
      }
      if (search.parentNode !== slot) slot.appendChild(search);
    }
    var host = deskActionHost();
    if (!host) return;
    var cluster = document.querySelector(".abDeskActions");
    if (!cluster) {
      cluster = document.createElement("div");
      cluster.className = "abDeskActions";
      cluster.setAttribute("role", "group");
      cluster.setAttribute("aria-label", "화면 도구");
    }
    if (cluster.parentNode !== host) host.insertBefore(cluster, host.firstChild);
    cluster.classList.toggle("abDeskActionsRow", host.id === "abMainContent");
    DESK_HEAD_ACTIONS.forEach(function(selector) {
      var element = findGlobalAction(selector);
      if (element && element.parentNode !== cluster) cluster.appendChild(element);
    });
    var eye = document.querySelector(".abNavTop .abPrivacyEye");
    if (eye) cluster.appendChild(eye);
  }
  function syncGlobalActionPlacement() {
    var actions = document.querySelector(".abGlobalActions");
    var footer = document.querySelector(".abLayoutNav .abNavFooter");
    if (!actions || !footer) return;
    var wantDrawer = mobileActionQuery ? mobileActionQuery.matches : false;
    var group = footer.querySelector(".abNavDrawerActions");
    if (wantDrawer) {
      if (!group) {
        group = document.createElement("div");
        group.className = "abNavDrawerActions";
        group.setAttribute("aria-label", "빠른 실행");
        footer.insertBefore(group, footer.firstChild);
      }
      // 빠른 입력은 옮기지 않는다 — 모바일에서는 하단 탭 가운데 ＋ 가 그 일을 한다.
      ["[data-abv5-search-open]", "[data-abv5-notif-open]", "[data-ab-global-open='appearance']"].forEach(function(selector) {
        var element = findGlobalAction(selector);
        if (element && element.parentNode !== group) group.appendChild(element);
      });
      var deskEye = document.querySelector(".abDeskActions .abPrivacyEye");
      var navTop = document.querySelector(".abLayoutNav .abNavTop");
      if (deskEye && navTop) navTop.appendChild(deskEye);
      return;
    }
    placeDeskActions();
    if (!group) return;
    // 데스크톱 제자리를 못 찾은 것(사이드바 위 줄·본문이 없는 화면)은 원래 순서대로 독에 다시 붙인다.
    // 옮겨 온 것만 되돌리면 빠른 입력이 맨 앞으로 밀려 독의 차례가 뒤집힌다.
    GLOBAL_ACTION_ORDER.forEach(function(selector) {
      var element = group.querySelector(selector);
      if (element) actions.appendChild(element);
    });
    group.remove();
  }
  // V22.9.87 T-19: 빠른 입력 단추는 아래로 4px 넘게 스크롤하면 원형으로 줄고 위로 4px 넘게 올리면(또는 맨 위면) 펼친다.
  // passive 리스너를 requestAnimationFrame 한 번으로 묶는다. 움직임 줄이기에서는 CSS 가 전환을 꺼 바로 바뀐다.
  // 모바일 폭에서는 독이 숨어 있어 클래스만 바뀐다.
  function bindQuickCompact() {
    var dock = document.querySelector(".abGlobalActions[data-ab-quick-dock]");
    if (!dock) return;
    var lastY = window.pageYOffset || 0;
    var queued = false;
    function update() {
      queued = false;
      var y = window.pageYOffset || 0;
      if (y <= 0) { dock.classList.remove("abQuickCompact"); lastY = 0; return; }
      if (Math.abs(y - lastY) <= 4) return;
      dock.classList.toggle("abQuickCompact", y > lastY);
      lastY = y;
    }
    window.addEventListener("scroll", function() {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(update);
    }, { passive: true });
  }
  function bindGlobalActions() {
    if (!document.querySelector(".abLayoutNav")) return;
    if (document.getElementById("abGlobalActionDialog")) return;
    document.body.insertAdjacentHTML("beforeend", globalActionMarkup() + dialogMarkup());
    syncGlobalActionPlacement();
    bindQuickCompact();
    if (mobileActionQuery) {
      if (mobileActionQuery.addEventListener) mobileActionQuery.addEventListener("change", syncGlobalActionPlacement);
      else if (mobileActionQuery.addListener) mobileActionQuery.addListener(syncGlobalActionPlacement);
    }
    var dialog = document.getElementById("abGlobalActionDialog");
    document.addEventListener("click", function(event) {
      var v5Action = event.target && event.target.closest && event.target.closest("[data-abv5-search-open],[data-abv5-notif-open],[data-ab-quick-open]");
      if (v5Action && dialog && dialog.open) closeGlobalAction();
      var open = event.target && event.target.closest && event.target.closest("[data-ab-global-open]");
      if (open) { openGlobalAction(open.getAttribute("data-ab-global-open") || "actions", open); return; }
      var close = event.target && event.target.closest && event.target.closest("[data-ab-global-close]");
      if (close) closeGlobalAction();
    });
    if (dialog) {
      dialog.addEventListener("cancel", function() { document.body.classList.remove("abGlobalDialogOpen"); });
      dialog.addEventListener("close", restoreGlobalActionFocus);
      dialog.addEventListener("click", function(event) { if (event.target === dialog) closeGlobalAction(); });
    }
    document.addEventListener("keydown", function(event) {
      var target = event.target;
      var editing = target && (target.matches && target.matches("input,textarea,select,[contenteditable=true]"));
      if (event.key === "Escape" && dialog && dialog.open) { event.preventDefault(); closeGlobalAction(); return; }
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !editing) {
        var searchTrigger = document.querySelector("[data-abv5-search-open]");
        if (searchTrigger) { event.preventDefault(); searchTrigger.click(); }
      }
    });
  }
  // V22.8.86 지연 로드 계약(작업지시서 4.5). 수정 폼은 초기 HTML 에 없다.
  // <details> 를 처음 열 때 조각을 받아 슬롯을 채운다. 실패하면 슬롯에 남아 있는
  // 링크를 그대로 두어 화면 이동으로 도달할 수 있게 한다 — 되돌아갈 길을 지운 뒤
  // 실패하는 것이 가장 나쁘다. 이 스크립트가 아예 안 와도 링크는 처음부터 있다.
  function bindDeferredEditForms(root) {
    var scope = root && root.querySelectorAll ? root : document;
    Array.from(scope.querySelectorAll("details[data-ab-edit-src]")).forEach(function (details) {
      if (details.getAttribute("data-ab-edit-bound") === "1") return;
      details.setAttribute("data-ab-edit-bound", "1");
      details.addEventListener("toggle", function () {
        if (!details.open) return;
        if (details.getAttribute("data-ab-edit-state")) return;
        var slot = details._abEditSlot || details.querySelector(".v8-editSlot");
        var src = details.getAttribute("data-ab-edit-src");
        if (!slot || !src) return;
        details.setAttribute("data-ab-edit-state", "loading");
        slot.setAttribute("aria-busy", "true");
        slot.querySelectorAll(".abEditStatus,[data-ab-edit-retry]").forEach(function(node) { node.remove(); });
        var status = document.createElement("p");
        status.className = "abEditStatus";
        status.setAttribute("role", "status");
        status.textContent = "수정 항목을 불러오는 중입니다.";
        slot.prepend(status);
        fetch(src + (src.indexOf("?") >= 0 ? "&" : "?") + "fragment=1", { credentials: "same-origin", headers: { "x-requested-with": "fetch" } })
          .then(function (response) {
            if (!response.ok) throw new Error("status " + response.status);
            return response.text();
          })
          .then(function (html) {
            if (!html) throw new Error("empty");
            slot.innerHTML = html;
            slot.removeAttribute("aria-busy");
            details.setAttribute("data-ab-edit-state", "ready");
            var first = slot.querySelector('select:not(:disabled),input:not([type="hidden"]):not(:disabled),button:not(:disabled)');
            if (first && details.open && slot.getClientRects().length && typeof first.focus === "function") first.focus();
          })
          .catch(function () {
            // 링크는 지우지 않았으므로 그대로 남는다. 재시도할 수 있게 상태만 푼다.
            slot.removeAttribute("aria-busy");
            details.removeAttribute("data-ab-edit-state");
            status.textContent = "수정 항목을 불러오지 못했습니다. 다시 시도하거나 수정 화면을 열어 주세요.";
            var retry = document.createElement("button");
            retry.type = "button";
            retry.setAttribute("data-ab-edit-retry", "");
            retry.textContent = "다시 시도";
            retry.addEventListener("click", function() {
              status.remove(); retry.remove();
              details.open = false;
              requestAnimationFrame(function() { details.open = true; });
            });
            slot.appendChild(retry);
          });
      });
    });
  }

  // V22.8.93 (9장): 서버는 완성된 글자를 보내고(9.3), 여기서는 **값이 처음 바뀌는
  // 순간에만** 그 자리를 <number-flow> 로 바꾼다. 그래서 JS 가 없거나 늦어도 화면은
  // 처음부터 완성 상태이고, 첫 진입에서 0부터 올라오는 카운트업도 일어나지 않는다(9.2).
  // 라이브러리는 초기 HTML 에 없다 — 첫 값 변화 때 import() 로만 내려온다(9.4).
  var abFlowModule = null;
  function abLoadNumberFlow() {
    if (abFlowModule) return abFlowModule;
    abFlowModule = import("/assets/number-flow-v22893.mjs")
      .then(function () { return customElements.whenDefined("number-flow"); });
    return abFlowModule;
  }
  function abNumValue(node) {
    var raw = node && node.getAttribute ? node.getAttribute("data-ab-num") : "";
    var value = Number(raw);
    return raw === "" || raw === null || !isFinite(value) ? null : value;
  }
  // 9.5: 그림자 DOM 안에는 0~9 자릿수 더미가 들어 있어 그대로 읽히면 뜻이 없는 소리가
  // 된다. 단위까지 포함한 완성 문장을 값이 바뀔 때마다 다시 붙인다.
  function abFlowLabel(host, text) {
    var label = (host.getAttribute("data-ab-num-label") || "").trim();
    if (!label) {
      var box = host.closest(".homeBudget,.homeDailyPlan,.budgetP0");
      var lead = box && box.querySelector("span");
      label = lead ? (lead.textContent || "").trim() : "";
    }
    return (label ? label + " " : "") + text + (host.getAttribute("data-ab-num-unit") || "");
  }
  function abUpgradeNumber(host, next) {
    return abLoadNumberFlow().then(function () {
      var flow = host.__abFlow;
      if (!flow) {
        flow = document.createElement("number-flow");
        // 9.5: 설정은 업그레이드 후 · update() 전. 엘리먼트가 정의되기 전에 대입하면
        // 세터에 닿지 않고 죽은 속성으로 남는다 — whenDefined 뒤에 넣는 이유다.
        var spin = { duration: 620, easing: "cubic-bezier(.2,.8,.2,1)" };
        flow.transformTiming = spin;
        flow.spinTiming = spin;
        flow.opacityTiming = { duration: 340, easing: "ease-out" };
        flow.locales = "ko-KR";
        // 퍼센트는 비율을 받는다. 29 를 넘기면 Intl 이 다시 100 을 곱해 2,900% 가 된다.
        if (host.getAttribute("data-ab-num-style") === "percent") flow.format = { style: "percent" };
        flow.style.lineHeight = "0.85";
        flow.style.fontVariantNumeric = "tabular-nums";
        host.textContent = "";
        host.appendChild(flow);
        host.__abFlow = flow;
        // 첫 교체는 지금 화면에 있는 값에서 출발해야 굴러가는 방향이 뜻과 맞는다.
        flow.update(abNumValue(host));
      }
      flow.update(next);
      host.setAttribute("aria-label", abFlowLabel(host, flow.textContent || String(next)));
      host.setAttribute("data-ab-num", String(next));
    });
  }
  // 밖에서 값을 바꿀 때 쓰는 하나의 입구. 값이 그대로면 아무것도 하지 않는다 —
  // 바뀌지 않은 숫자를 굴리면 "무언가 달라졌다"는 거짓 신호가 된다.
  window.abSetNumber = function (host, next) {
    if (!host || !isFinite(Number(next))) return;
    if (abNumValue(host) === Number(next)) return;
    abUpgradeNumber(host, Number(next));
  };
  // 8.2: 저장하고 돌아오면 게이지가 이전 값에서 출발해 실제 값으로 움직인다. 서버가
  // 담아 준 이전 값으로 한 프레임 되돌린 뒤 실제 값을 돌려준다. 동작 줄이기가 켜져
  // 있으면 CSS 쪽 전환이 0 이라 결과만 바뀐다(전환을 건너뛴 것과 같다).
  function bindGaugeHandoff(root) {
    Array.from((root || document).querySelectorAll(".homeProgress i[data-ab-prev-used]")).forEach(function (bar) {
      if (bar.__abHandoff) return;
      bar.__abHandoff = true;
      var target = bar.style.width;
      bar.style.width = bar.getAttribute("data-ab-prev-used") + "%";
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { bar.style.width = target; });
      });
    });
  }

  // V22.8.95 (10장): 데스크톱 커서 로더. 켜는 조건 넷을 **모두** 만족할 때만
  // 스크립트를 내려받는다. 터치 기기와 899px 이하에서는 네트워크에 아무것도 뜨지
  // 않는다(10.5). 초기 HTML 증가 0바이트 — 로더는 이미 내려가던 이 자산 안에 있다.
  var abCursorModule = null;
  var abCursorMotion = null;
  function abCursorAllowed() {
    if (!window.matchMedia) return false;
    if (!window.matchMedia("(hover:hover) and (pointer:fine)").matches) return false;
    if (abCursorMotion && abCursorMotion.matches) return false;
    return Math.min(window.innerWidth || 0, (document.documentElement || {}).clientWidth || 0) >= 900;
  }
  function abCursorStop() {
    if (abCursorModule) abCursorModule.then(function (mod) { if (mod && mod.stop) mod.stop(); });
  }
  function abCursorStart() {
    if (abCursorModule || !abCursorAllowed()) return;
    // 스위치는 (가계부·사용자) 설정이다. 기본은 켜짐이고, 못 읽으면 켜지 않는다 —
    // 꺼 둔 사람에게 잘못 켜는 쪽이 그 반대보다 나쁘다.
    abCursorModule = fetch("/cursor-preference" + location.search, { credentials: "same-origin" })
      .then(function (response) { return response.ok ? response.json() : { on: false }; })
      .then(function (pref) {
        if (!pref || pref.on === false || !abCursorAllowed()) return null;
        return import("/assets/ab-cursor-v22895.mjs").then(function (mod) { mod.start(); return mod; });
      })
      .catch(function () { return null; });
  }
  function bindCursorEffect() {
    if (!window.matchMedia) return;
    abCursorMotion = window.matchMedia("(prefers-reduced-motion:reduce)");
    // 동작 줄이기를 켜면 즉시 해제하고 캔버스를 지운다. 다시 끄면 되살아난다.
    var onMotion = function () { if (abCursorMotion.matches) { abCursorStop(); abCursorModule = null; } };
    if (abCursorMotion.addEventListener) abCursorMotion.addEventListener("change", onMotion);
    else if (abCursorMotion.addListener) abCursorMotion.addListener(onMotion);
    if (!abCursorAllowed()) return;
    window.addEventListener("mousemove", abCursorStart, { once: true });
  }

  function apply() {
    bindGlobalActions();
    Array.from(document.querySelectorAll("nav.bottom,nav.abNavBottom,nav.abUxBottom")).forEach(render);
    hydrateIcons();
    syncActiveNavigation();
    bindDeferredEditForms(document);
    bindGaugeHandoff(document);
    // V22.9.37 감사 U2: 알림 배지 자리(.abV5NotifBadge)는 여기서 만들어진다. 먼저 실행된 알림 스크립트가 다시 찾도록 알린다.
    try { document.dispatchEvent(new CustomEvent("ab:nav-ready")); } catch (e) {}
  }
  bindCursorEffect();
  bindShell();
  apply();
  window.addEventListener("hashchange", apply);
  window.addEventListener("pageshow", apply);
}

function accountbookStage4NavJsAsset() {
  if (!AB_ACCOUNTBOOK_STAGE4_NAV_JS_CACHE) {
    AB_ACCOUNTBOOK_STAGE4_NAV_JS_CACHE = `/*! Lucide icons (lucide-static 1.56.0) ISC · Feather-derived icons MIT · https://lucide.dev/license */(${accountbookStage4NavClientMain.toString()})(${JSON.stringify(AB_NAV_ICON_PATHS)});`;
  }
  return AB_ACCOUNTBOOK_STAGE4_NAV_JS_CACHE;
}

// V22.9.160 검색 창(이 함수는 v5 묶음·단독 검색 자산에 그대로 실린다 — 설명은 함수 밖에 둔다):
// - W1 즐겨찾기는 기록 번호로 맞춘다. 예전 표식(날짜|구분|금액|메모)은 같은 날·같은 금액·같은 메모 두 건의 별을 함께 켰다. favByRecord = 기록 번호 →
//   즐겨찾기 항목(새 항목은 번호를 저장하고, 옛 항목은 서버가 같은 기록을 꼭 하나 찾았을 때만 번호를 붙여 준다 — 여럿·없음이면 그 항목 아래에 알린다).
// - W3 favState = 즐겨찾기 목록을 읽은 상태(loading·ok·error·auth — 불러오는 중·불러오지 못했어요 + 다시 시도·로그인), favSeq = 늦게 온 옛 응답을 버리는 번호.
//   저장에 실패하면 서버 문구를 결과 상자 맨 위 한 줄(role=status, favNotice)로 알린다(예전에는 말없이 별만 되돌렸다). 저장됐는지 모를 때(db_write_unknown·
//   연결 끊김)는 별을 되돌리지 않고 즐겨찾기를 다시 읽어 실제 상태로 맞춘다. 성공하면 목록을 다시 그린다(즐겨찾기 화면에서 끈 항목은 사라진다 — 검색 결과의
//   별은 누른 별의 초점이 사라지지 않게 제자리에서 맞춘다).
// - W4 겹친 창(빠른 입력·검색·알림)은 window.__abLayers 에 연 차례로 쌓는다. Esc·Tab 은 맨 위 창 하나만 받는다. 검색·알림 창이 함께 쓰는 몸통 표식은
//   둘 다 닫혔을 때만 뗀다(예전에는 하나를 닫으면 다른 창이 열려 있어도 뗐다).
// - W6 금액 가리기를 켜면 금액 낱말이 든 제목(서버가 privacy_title 을 붙인 것)은 분류명으로 보인다. 저장한 메모는 그대로다.
// - W7 목록 항목 역할(role=listitem)은 행에 둔다. 링크에 두면 링크 역할을 덮어 읽기 프로그램이 링크로 알리지 않았다.
// - W2 검색·즐겨찾기 링크로 온 기록 찾기(tryFocusFromUrl): 기록 번호(abid)가 있으면 그 번호의 행만 찾는다 — 예전에는 번호로 못 찾으면 메모·금액 부분
//   일치로 다른 행을 강조했다(지운 기록의 링크가 같은 메모의 다른 기록을 가리켰다). 끝내 없으면 ‘지워졌거나 볼 수 없는 기록이에요.’ 라고 알린다. 번호가
//   없는 옛 즐겨찾기 링크만 제목·금액·날짜가 모두 같은 행을 찾고, 그런 행이 꼭 하나일 때만 강조한다(여럿이면 알린다).
// - V22.9.160 Codex 1차: C3 서버가 한 기록으로 맞추지 못한 옛 항목(후보 0·여럿·읽기 실패·잘렸을 수 있는 표식)의 링크에는 찾기 값을 싣지 않는다. 번호 없는
//   링크는 날짜·정수 금액·구분(abft)·제목이 모두 있을 때만, 구분과 금액 부호(화면 행의 +·− 규칙)까지 같은 행을 찾는다 — 빠진 칸이 있으면 강조하지 않고 알린다.
//   C6 목록 읽기와 별 저장이 같은 순번(favSeq)을 쓰고, 저장이 진행 중일 때 온 목록은 버리며, 겹친 저장이 모두 끝나면 서버 목록으로 한 번 확정한다.
//   C7 성공 본문도 분명한 거절(ok:false, 결과 모름 아님)도 확인하지 못하면 결과 모름 — 다시 읽는다. C8 읽는 중이거나 읽지 못했으면 검색 결과에도 알리고
//   (읽지 못했으면 [다시 시도]) 별은 읽기를 확인할 때까지 막는다(aria-disabled).
// - V22.9.160 Codex 재검토: R3 저장이 한 번이라도 겹쳤으면(favOverlap) 마지막 저장이 끝날 때 성공·거절 조합과 상관없이 서버 목록을 한 번 다시 읽어
//   확정한다(예전에는 첫 저장 성공·둘째 저장 거절이면 다시 읽지 않아 화면 0건·서버 1건이었다). R4 검색 결과가 0건이어도 읽기 실패 안내와 [다시 시도]를 보인다.
function accountbookSearchClientMain() {
  var overlay = document.getElementById("abV5Search");
  if (!overlay) return;
  var input = document.getElementById("abV5SearchInput");
  var resultsBox = document.getElementById("abV5SearchResults");
  var timer = null;
  var lastQ = null;
  var favByRecord = Object.create(null);
  var favList = [];
  var favState = "idle";
  var favSeq = 0;
  var favPending = 0;
  var favOverlap = false;
  var favNotice = "";
  var WAIT_NOTICE = "즐겨찾기를 확인한 뒤에 바꿀 수 있어요.";
  var returnFocus = null;
  var panel = overlay.querySelector(".abV5SearchPanel");
  var LAYER = "search";
  function layers() { return window.__abLayers || (window.__abLayers = []); }
  function dropLayer() { var list = layers(); for (var i = list.length - 1; i >= 0; i--) if (list[i].name === LAYER) list.splice(i, 1); }
  function pushLayer() { dropLayer(); layers().push({ name: LAYER, open: isOpen }); }
  function isTop() { var list = layers(); while (list.length && !list[list.length - 1].open()) list.pop(); return !list.length || list[list.length - 1].name === LAYER; }
  function syncBodyClass() {
    var list = layers(), any = false;
    for (var i = 0; i < list.length; i++) if ((list[i].name === "search" || list[i].name === "notif") && list[i].open()) any = true;
    if (any) document.body.classList.add("abV5SearchOpen"); else document.body.classList.remove("abV5SearchOpen");
  }
  function favKeyOf(r) {
    return (r.transaction_date || "") + "|" + (r.type || "expense") + "|" + (r.amount || 0) + "|" + String(r.memo || r.category || "").trim();
  }
  // V22.9.37 감사 U3: 서버가 실제로 그린 가계부(내비 범위 표식)를 먼저 쓴다. 주소에 가계부가 없는 화면에서 첫 가계부를 검색했다.
  function currentHousehold() {
    try {
      var scope = document.querySelector(".abNavScope[data-ab-hh]");
      var marked = scope ? scope.getAttribute("data-ab-hh") : "";
      if (marked) return marked;
      var p = new URLSearchParams(location.search);
      return p.get("household") || p.get("household_id") || "";
    } catch (e) { return ""; }
  }
  function isOpen() { return !overlay.hidden; }
  function fmt(n) { try { return Number(n || 0).toLocaleString("ko-KR"); } catch (e) { return String(n || 0); } }
  function amountsHidden() { var root = document.documentElement; return !!(root && root.hasAttribute && root.hasAttribute("data-ab-hide-amounts")); }
  function setMessage(text) {
    resultsBox.textContent = "";
    var d = document.createElement("div");
    d.className = "abV5SearchEmpty";
    d.textContent = text;
    resultsBox.appendChild(d);
    return d;
  }
  function statusLine(text) {
    var p = document.createElement("p");
    p.className = "abV5SearchFavHead";
    p.setAttribute("role", "status");
    p.textContent = text;
    return p;
  }
  function showNotice() {
    var old = resultsBox.querySelector(".abV5SearchFavStatus");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!favNotice) return;
    var p = statusLine(favNotice);
    p.classList.add("abV5SearchFavStatus");
    resultsBox.insertBefore(p, resultsBox.firstChild);
  }
  function focusable(container) {
    return Array.prototype.slice.call(container.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(function (node) { return node.offsetParent !== null; });
  }
  function open(trigger) {
    if (!isOpen()) returnFocus = trigger || document.activeElement;
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    pushLayer();
    syncBodyClass();
    lastQ = null;
    favNotice = "";
    setTimeout(function () { if (input) { input.focus(); input.select(); } }, 30);
    loadFavorites();
    run(input ? input.value : "");
  }
  function close() {
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    dropLayer();
    syncBodyClass();
    if (returnFocus && returnFocus.focus) returnFocus.focus();
    returnFocus = null;
  }
  function legacyNote(entry) {
    if (!entry || !entry.legacy || entry.record_id) return "";
    if (entry.candidates === null || entry.candidates === undefined) return "지금은 이 기록을 확인하지 못했어요. 잠시 후 다시 열어 주세요.";
    if (entry.candidates > 1) return "같은 날·금액·메모 기록이 여럿이라 어느 기록인지 알 수 없어요. 별을 끄고 그 기록에서 다시 눌러 주세요.";
    if (entry.candidates === 0) return "이 기록을 찾지 못했어요. 지워졌거나 바뀐 기록일 수 있어요.";
    if (entry.cut) return "예전 즐겨찾기라 어느 기록인지 확인할 수 없어요. 별을 끄고 그 기록에서 다시 눌러 주세요.";
    return "";
  }
  function buildRow(r, entry) {
    var rid = entry ? String(entry.record_id || "") : String(r.id || "");
    var fav = entry || (rid ? favByRecord[rid] : null) || null;
    // V22.9.160 (Codex 1차 C3): 서버가 한 기록으로 맞추지 못한 옛 항목(후보 0·여럿·읽기 실패·잘린 표식)은 찾기 값 없이 그날로만 보낸다.
    var findable = !(entry && entry.legacy && !rid);
    var row = document.createElement("div");
    row.className = "abV5SearchRow";
    row.setAttribute("role", "listitem");
    var a = document.createElement("a");
    a.className = "abV5SearchRowLink";
    a.href = "/app?month=" + encodeURIComponent(r.month || "")
      + (currentHousehold() ? "&household_id=" + encodeURIComponent(currentHousehold()) : "")
      + (r.transaction_date ? "&date=" + encodeURIComponent(r.transaction_date) : "")
      + (findable ? "&abfm=" + encodeURIComponent(r.memo || r.category || "") + "&abfa=" + encodeURIComponent(String(r.amount || "")) + "&abft=" + (r.type === "income" ? "income" : "expense") : "")
      // V22.9.79 V44 F-7: 기록 번호를 함께 보내 같은 메모·금액이 여럿이어도 그 기록으로 간다. 그날 기록이 열 건을 넘어도 잘리지 않게 전체로 연다.
      + (rid ? "&abid=" + encodeURIComponent(rid) : "")
      + "&feed=all"
      + "#feed";
    var main = document.createElement("div");
    main.className = "abV5SearchRowMain";
    var memo = document.createElement("b");
    var full = r.memo || r.category || "(메모 없음)";
    memo.setAttribute("data-ab-title-full", full);
    if (r.privacy_title) memo.setAttribute("data-ab-title-safe", r.privacy_title);
    memo.textContent = amountsHidden() && r.privacy_title ? r.privacy_title : full;
    var meta = document.createElement("small");
    var parts = [];
    if (r.transaction_date) parts.push(r.transaction_date);
    if (r.category) parts.push(r.category);
    if (r.payment_method) parts.push(r.payment_method);
    if (r.member) parts.push(r.member);
    meta.textContent = parts.join(" · ");
    main.appendChild(memo);
    main.appendChild(meta);
    var note = legacyNote(entry);
    if (note) {
      var noteLine = document.createElement("small");
      noteLine.className = "abV5SearchFavNote";
      noteLine.textContent = note;
      main.appendChild(noteLine);
    }
    var amt = document.createElement("span");
    amt.className = "abV5SearchAmt " + (r.type === "income" ? "isIncome" : "isExpense");
    amt.textContent = (r.type === "income" ? "+" : "-") + fmt(r.amount) + "원";
    a.appendChild(main);
    a.appendChild(amt);
    var star = document.createElement("button");
    star.type = "button";
    star.className = "abV5SearchFav" + (fav ? " isFav" : "");
    star.setAttribute("aria-label", "즐겨찾기");
    star.setAttribute("aria-pressed", fav ? "true" : "false");
    if (favState !== "ok") star.setAttribute("aria-disabled", "true");
    if (rid) star.setAttribute("data-ab-rid", rid);
    if (entry) star.setAttribute("data-ab-fav-entry", String(entry.id || ""));
    star.textContent = "★";
    star.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); toggleFav(r, entry, star); });
    row.appendChild(a);
    row.appendChild(star);
    return row;
  }
  function ambiguousLegacyIn(list) {
    var keys = Object.create(null), any = false;
    favList.forEach(function (f) { if (f && f.legacy && f.candidates > 1) keys[String(f.id || "")] = true; });
    list.forEach(function (r) { if (keys[favKeyOf(r)]) any = true; });
    return any;
  }
  function render(data) {
    resultsBox.textContent = "";
    var list = (data && data.results) || [];
    if (!list.length) { setMessage("검색 결과가 없어요."); showProblem(); showNotice(); return; }
    if (data && data.has_more) resultsBox.appendChild(statusLine("더 많은 결과가 있어 처음 50건만 표시합니다. 검색어를 더 구체적으로 입력해 주세요."));
    if (ambiguousLegacyIn(list)) resultsBox.appendChild(statusLine("예전에 즐겨찾기한 기록 중 같은 날·금액·메모 기록이 여럿인 것은 별을 켜지 않았어요. 즐겨찾기 목록에서 확인해 주세요."));
    list.forEach(function (r) { resultsBox.appendChild(buildRow(r, null)); });
    showProblem();
    showNotice();
  }
  // V22.9.160 (Codex 1차 C8): 즐겨찾기를 읽지 못했으면 검색 결과에도 그 사실과 [다시 시도]를 보인다(별은 읽기 전까지 막힌다).
  function showProblem() {
    var old = resultsBox.querySelector(".abV5SearchFavProblem");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!lastQ || (favState !== "error" && favState !== "auth")) return;
    var box = document.createElement("div");
    box.className = "abV5SearchFavProblem";
    box.appendChild(statusLine(favState === "auth" ? "로그인이 필요해 즐겨찾기 별을 바꿀 수 없어요." : "즐겨찾기를 불러오지 못해 별 표시가 맞지 않을 수 있어요."));
    if (favState === "error") {
      var retry = document.createElement("button");
      retry.type = "button";
      retry.className = "abV5SearchRetry";
      retry.textContent = "다시 시도";
      retry.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); loadFavorites(); if (input) input.focus(); });
      box.appendChild(retry);
    }
    resultsBox.insertBefore(box, resultsBox.firstChild);
  }
  function renderFavorites() {
    resultsBox.textContent = "";
    if (favState === "idle" || favState === "loading") { setMessage("즐겨찾기를 불러오는 중이에요…"); return; }
    if (favState === "auth") { setMessage("로그인이 필요해요."); return; }
    if (favState === "error") {
      var box = setMessage("즐겨찾기를 불러오지 못했어요. ");
      var retry = document.createElement("button");
      retry.type = "button";
      retry.className = "abV5SearchRetry";
      retry.textContent = "다시 시도";
      retry.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); loadFavorites(); if (input) input.focus(); });
      box.appendChild(retry);
      return;
    }
    if (!favList.length) { setMessage("메모·분류·결제수단·금액으로 검색하거나 ★로 자주 보는 거래를 즐겨찾기하세요."); showNotice(); return; }
    var head = document.createElement("div");
    head.className = "abV5SearchFavHead";
    head.textContent = "즐겨찾기";
    resultsBox.appendChild(head);
    favList.forEach(function (f) { resultsBox.appendChild(buildRow(f, f)); });
    showNotice();
  }
  function applyFavorites(list) {
    favList = Array.isArray(list) ? list : [];
    favByRecord = Object.create(null);
    favList.forEach(function (f) { var rid = f && f.record_id ? String(f.record_id) : ""; if (rid && !favByRecord[rid]) favByRecord[rid] = f; });
  }
  function syncStars() {
    Array.prototype.forEach.call(resultsBox.querySelectorAll(".abV5SearchFav"), function (star) {
      if (favState === "ok") star.removeAttribute("aria-disabled"); else star.setAttribute("aria-disabled", "true");
      if (star.hasAttribute("data-ab-fav-entry")) return;
      var rid = star.getAttribute("data-ab-rid") || "";
      var on = !!(rid && favByRecord[rid]);
      if (on) star.classList.add("isFav"); else star.classList.remove("isFav");
      star.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function refreshView() {
    if (!isOpen()) return;
    if (!lastQ) { renderFavorites(); if (panel && document.activeElement && !panel.contains(document.activeElement) && input) input.focus(); }
    else { syncStars(); showProblem(); showNotice(); }
  }
  // V22.9.160 (Codex 1차 C6): 목록 읽기(GET)와 별 저장(POST)이 같은 순번(favSeq)을 쓴다. 순번이 지난 응답과 저장이 진행 중일 때 온 목록은 버리고,
  // 겹친 저장이 모두 끝나면 서버 목록으로 한 번 확정한다(quiet = 지금 목록을 그대로 둔 채 다시 읽기).
  function loadFavorites(quiet) {
    var seq = ++favSeq;
    if (!quiet) { favState = "loading"; refreshView(); }
    var url = "/u/api/favorites";
    var hh = currentHousehold();
    if (hh) url += "?household=" + encodeURIComponent(hh);
    return fetch(url, { headers: { accept: "application/json" }, credentials: "same-origin" })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(res.status); })
      .then(function (json) {
        if (seq !== favSeq || favPending) return;
        if (!json || json.ok === false || !Array.isArray(json.favorites)) return Promise.reject(0);
        applyFavorites(json.favorites);
        favState = "ok";
        if (favNotice === WAIT_NOTICE) favNotice = "";
        refreshView();
      })
      .catch(function (err) {
        if (seq !== favSeq || favPending) return;
        favState = err === 401 ? "auth" : "error";
        refreshView();
      });
  }
  function setStar(btn, on) {
    if (on) btn.classList.add("isFav"); else btn.classList.remove("isFav");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  function toggleFav(r, entry, btn) {
    if (!btn || btn.getAttribute("aria-busy") === "true") return;
    if (favState !== "ok") {
      favNotice = favState === "auth" ? "로그인이 필요해요." : WAIT_NOTICE;
      showNotice();
      return;
    }
    var rid = entry ? String(entry.record_id || "") : String(r.id || "");
    var current = entry || (rid ? favByRecord[rid] : null) || null;
    var body;
    if (current) body = { household: currentHousehold(), id: String(current.id || ""), remove: true };
    else {
      if (!rid) return;
      body = { household: currentHousehold(), id: rid, record_id: rid, tx: { id: rid, record_id: rid, type: r.type, amount: r.amount, memo: r.memo, category: r.category, payment_method: r.payment_method, transaction_date: r.transaction_date, month: r.month } };
    }
    var on = !current;
    var seq = ++favSeq;
    if (favPending > 0) favOverlap = true;
    favPending += 1;
    favNotice = "";
    showNotice();
    setStar(btn, on);
    btn.setAttribute("aria-busy", "true");
    fetch("/u/api/favorites", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, credentials: "same-origin", body: JSON.stringify(body) })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (json) {
          if (res.ok && json && json.ok === true && Array.isArray(json.favorites)) return json;
          return Promise.reject({ status: res.status, json: json });
        });
      })
      .then(function (json) {
        btn.removeAttribute("aria-busy");
        favPending = Math.max(0, favPending - 1);
        if (favPending) return;
        if (favOverlap || seq !== favSeq) { favOverlap = false; loadFavorites(true); return; }
        applyFavorites(json.favorites);
        favState = "ok";
        refreshView();
      })
      .catch(function (err) {
        btn.removeAttribute("aria-busy");
        favPending = Math.max(0, favPending - 1);
        var json = (err && err.json) || null;
        // V22.9.160 (Codex 1차 C7): 서버가 분명히 거절한 답(ok:false, 결과 모름이 아님)만 실패로 본다. 성공 본문도 거절도 확인하지 못했으면(200 의 본문을 못 읽음 등) 결과 모름 — 다시 읽는다.
        if (!(json && json.ok === false && !json.uncertain && json.error !== "db_write_unknown")) {
          favNotice = (json && json.message) || (err && err.status ? "응답을 확인하지 못해 즐겨찾기가 바뀌었는지 알 수 없어요. 즐겨찾기를 다시 확인할게요." : "연결이 끊겨 즐겨찾기가 바뀌었는지 알 수 없어요. 즐겨찾기를 다시 확인할게요.");
          if (!favPending) favOverlap = false;
          loadFavorites();
          return;
        }
        setStar(btn, !on);
        favNotice = json.message || "즐겨찾기를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.";
        showNotice();
        if (!favPending && (favOverlap || seq !== favSeq)) { favOverlap = false; loadFavorites(true); }
      });
  }
  function retitle() {
    var hidden = amountsHidden();
    Array.prototype.forEach.call(resultsBox.querySelectorAll("b[data-ab-title-safe]"), function (b) {
      b.textContent = hidden ? b.getAttribute("data-ab-title-safe") : b.getAttribute("data-ab-title-full");
    });
  }
  if (typeof MutationObserver === "function") new MutationObserver(retitle).observe(document.documentElement, { attributes: true, attributeFilter: ["data-ab-hide-amounts"] });
  function run(q) {
    var query = String(q || "").trim();
    if (query === lastQ) return;
    if (lastQ !== null && query !== lastQ) favNotice = "";
    lastQ = query;
    if (!query) { renderFavorites(); return; }
    setMessage("검색 중…");
    var url = "/u/api/tx/search?q=" + encodeURIComponent(query);
    var hh = currentHousehold();
    if (hh) url += "&household=" + encodeURIComponent(hh);
    fetch(url, { headers: { accept: "application/json" }, credentials: "same-origin" })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(res.status); })
      .then(function (data) { if (lastQ === query) render(data); })
      .catch(function (err) { if (lastQ === query) setMessage(err === 401 ? "로그인이 필요해요." : "검색 중 문제가 생겼어요."); });
  }
  if (input) {
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var v = input.value;
      timer = setTimeout(function () { run(v); }, 350);
    });
  }
  overlay.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t && t.closest && t.closest("[data-abv5-search-close]")) { close(); }
  });
  document.addEventListener("keydown", function (ev) {
    var k = ev.key;
    if ((ev.metaKey || ev.ctrlKey) && (k === "k" || k === "K")) {
      ev.preventDefault();
      if (!isOpen()) open(document.activeElement);
      else if (isTop()) close();
    } else if (k === "Escape" && isOpen() && isTop() && !ev.defaultPrevented) {
      ev.preventDefault();
      close();
    } else if (k === "Tab" && isOpen() && isTop() && panel) {
      var nodes = focusable(panel);
      if (!nodes.length) { ev.preventDefault(); panel.focus(); return; }
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener("click", function (ev) {
    var btn = ev.target && ev.target.closest && ev.target.closest("[data-abv5-search-open]");
    if (!btn) return;
    ev.preventDefault();
    var focusTarget = btn.closest && btn.closest("#abGlobalActionDialog")
      ? document.querySelector('[data-ab-global-open="actions"]') || btn
      : btn;
    open(focusTarget);
  });
  setMessage("메모·분류·결제수단·금액으로 검색해 보세요.");
  function tryFocusFromUrl() {
    var p; try { p = new URLSearchParams(location.search); } catch (e) { return; }
    var wanted = (p.get("abid") || "").trim();
    var memo = (p.get("abfm") || "").trim();
    var amtRaw = (p.get("abfa") || "").trim();
    var wantedType = (p.get("abft") || "").trim();
    var date = (p.get("date") || "").trim();
    if (!wanted && !memo && !amtRaw) return;
    // V22.9.160 (Codex 1차 C3): 기록 번호 없는 링크는 날짜·정수 금액·구분(지출·수입)·제목이 모두 있을 때만 찾는다. 하나라도 빠지면 어느 행도 강조하지 않고 알린다.
    // 찾을 때는 구분과 금액 부호(돈이 드나든 방향 — 화면 행의 부호 규칙 그대로)까지 견준다.
    var complete = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^-?\d{1,13}$/.test(amtRaw) && (wantedType === "expense" || wantedType === "income") && !!memo;
    var amount = complete ? Number(amtRaw) : 0;
    var wantSign = (wantedType === "income") === (amount >= 0) ? "+" : "-";
    var amtDigits = String(Math.abs(amount));
    var tries = 0;
    function note(text) {
      var old = document.querySelector(".abV5FocusNote");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var box = document.getElementById("feed") || document.querySelector("main") || document.body;
      var line = document.createElement("p");
      line.className = "muted abV5FocusNote";
      line.setAttribute("role", "status");
      line.textContent = text;
      var head = box.querySelector("h2");
      if (head && head.parentNode === box) box.insertBefore(line, head.nextSibling);
      else box.insertBefore(line, box.firstChild);
    }
    function titleText(node) {
      var b = node.querySelector(".v8-tx-main b") || node.querySelector("b");
      if (!b) return "";
      var full = b.querySelector ? b.querySelector(".abTitleFull") : null;
      if (full) return String(full.textContent || "").trim();
      if (!b.childNodes) return String(b.textContent || "").trim();
      var out = "";
      Array.prototype.forEach.call(b.childNodes, function (child) {
        if (child.nodeType === 1 && child.classList && (child.classList.contains("hv2New") || child.classList.contains("abTitleSafe"))) return;
        out += child.textContent;
      });
      return out.trim();
    }
    function dayLabel(key) { return /^\d{4}-\d{2}-\d{2}$/.test(key) ? Number(key.slice(5, 7)) + "월 " + Number(key.slice(8, 10)) + "일" : ""; }
    function exactMatches() {
      var label = dayLabel(date), out = [];
      Array.prototype.forEach.call(document.querySelectorAll(".txRow,.txItem,.timelineItem,.v8-tx"), function (node) {
        if (node.closest && node.closest("#abV5Search")) return;
        if (node.getAttribute("data-type") !== wantedType || titleText(node) !== memo) return;
        var strong = node.querySelector("strong");
        var shown = strong ? String(strong.textContent || "").trim() : "";
        if (shown.charAt(0) !== wantSign || shown.replace(/[^0-9]/g, "") !== amtDigits) return;
        var meta = node.querySelector(".v8-tx-meta");
        if (!meta || String(meta.textContent || "").indexOf(label + " · ") !== 0) return;
        out.push(node);
      });
      return out;
    }
    function attempt() {
      tries += 1;
      var found = null;
      if (wanted) found = document.getElementById("tx-" + wanted);
      else if (!complete) { note("지워졌거나 볼 수 없는 기록이에요."); return; }
      else {
        var matches = exactMatches();
        if (matches.length > 1) { note("같은 날·같은 금액·같은 메모 기록이 여럿이라 어느 기록인지 알 수 없어요."); return; }
        found = matches[0] || null;
      }
      if (found) {
        // V22.9.79 V44 F-7: 이 스크립트는 화면 구성(내비 등)이 끝나기 전에 돌아 그 뒤에 줄이 밀린다(실측: 기록이 하단 내비 뒤로 가려졌다).
        // 다 그려진 뒤(load) 한 번 더 가운데로 맞춘다.
        var reveal = function () { try { found.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} };
        reveal();
        if (document.readyState !== "complete") window.addEventListener("load", function () { setTimeout(reveal, 80); }, { once: true });
        found.classList.add("abV5Focus");
        setTimeout(function () { found.classList.remove("abV5Focus"); }, 2600);
        return;
      }
      if (tries < 12) { setTimeout(attempt, 300); return; }
      note("지워졌거나 볼 수 없는 기록이에요.");
    }
    attempt();
  }
  tryFocusFromUrl();
}

function accountbookSearchJsAsset() {
  if (!AB_ACCOUNTBOOK_SEARCH_JS_CACHE) {
    AB_ACCOUNTBOOK_SEARCH_JS_CACHE = `(${accountbookSearchClientMain.toString()})();`;
  }
  return AB_ACCOUNTBOOK_SEARCH_JS_CACHE;
}

// V22.9.160 W4 알림 창: 겹친 창(빠른 입력·검색·알림)은 window.__abLayers 에 연 차례로 쌓고 Esc·Tab 은 맨 위 창 하나만 받는다(예전에는 검색 창 위에서
// Esc 한 번에 둘 다 닫혔다). 검색 창과 함께 쓰는 몸통 표식(abV5SearchOpen)은 둘 다 닫혔을 때만 뗀다.
function accountbookNotifClientMain() {
  var overlay = document.getElementById("abV5Notif");
  var listBox = document.getElementById("abV5NotifList");
  if (!overlay || !listBox) return;
  var data = [];
  var dismissed = Object.create(null);
  var returnFocus = null;
  var panel = overlay.querySelector(".abV5NotifPanel");
  var LAYER = "notif";
  function layers() { return window.__abLayers || (window.__abLayers = []); }
  function dropLayer() { var list = layers(); for (var i = list.length - 1; i >= 0; i--) if (list[i].name === LAYER) list.splice(i, 1); }
  function pushLayer() { dropLayer(); layers().push({ name: LAYER, open: isOpen }); }
  function isTop() { var list = layers(); while (list.length && !list[list.length - 1].open()) list.pop(); return !list.length || list[list.length - 1].name === LAYER; }
  function syncBodyClass() {
    var list = layers(), any = false;
    for (var i = 0; i < list.length; i++) if ((list[i].name === "search" || list[i].name === "notif") && list[i].open()) any = true;
    if (any) document.body.classList.add("abV5SearchOpen"); else document.body.classList.remove("abV5SearchOpen");
  }
  // V22.9.37 감사 U3: 서버가 실제로 그린 가계부(내비 범위 표식)를 먼저 쓴다.
  function currentHousehold() {
    try {
      var scope = document.querySelector(".abNavScope[data-ab-hh]");
      var marked = scope ? scope.getAttribute("data-ab-hh") : "";
      if (marked) return marked;
      var p = new URLSearchParams(location.search);
      return p.get("household") || p.get("household_id") || "";
    } catch (e) { return ""; }
  }
  var storeKey = "abV5NotifDismissed:" + currentHousehold();
  // V22.9.37 감사 U5: 알림 키에 월이 붙어 다음 달에는 새 키다. 닫은 기록은 {키: 닫은 시각}으로 두고 두 달 뒤 지운다.
  // 옛 배열 형식은 지금 시각으로 읽어 들인다.
  var DISMISS_TTL_MS = 62 * 24 * 60 * 60 * 1000;
  function loadDismissed() {
    try {
      var raw = localStorage.getItem(storeKey);
      var saved = raw ? JSON.parse(raw) : {};
      var now = Date.now();
      dismissed = Object.create(null);
      if (Array.isArray(saved)) saved.forEach(function (k) { dismissed[k] = now; });
      else Object.keys(saved || {}).forEach(function (k) { var at = Number(saved[k]); if (at && now - at < DISMISS_TTL_MS) dismissed[k] = at; });
    } catch (e) { dismissed = Object.create(null); }
  }
  function saveDismissed() {
    try { localStorage.setItem(storeKey, JSON.stringify(dismissed)); } catch (e) {}
  }
  function visible() { return data.filter(function (n) { return !dismissed[n.key]; }); }
  function isOpen() { return !overlay.hidden; }
  function focusable(container) {
    return Array.prototype.slice.call(container.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(function (node) { return node.offsetParent !== null; });
  }
  // V22.9.37 감사 U2: 배지는 내비 스크립트가 나중에 만든다. 시작할 때 한 번 찾아 둔 빈 목록 대신 부를 때마다 찾는다.
  function setBadge() {
    var n = visible().length;
    var badges = document.querySelectorAll(".abV5NotifBadge");
    Array.prototype.forEach.call(badges, function (b) {
      if (n > 0) { b.textContent = n > 99 ? "99+" : String(n); b.hidden = false; }
      else { b.hidden = true; }
    });
  }
  function open(trigger) {
    if (!isOpen()) returnFocus = trigger || document.activeElement;
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    pushLayer();
    syncBodyClass();
    renderList();
    setTimeout(function () {
      var nodes = panel ? focusable(panel) : [];
      var target = nodes[0] || panel;
      if (target && target.focus) target.focus();
    }, 0);
  }
  function close() {
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    dropLayer();
    syncBodyClass();
    if (returnFocus && returnFocus.focus) returnFocus.focus();
    returnFocus = null;
  }
  function dismiss(key) { dismissed[key] = Date.now(); saveDismissed(); renderList(); setBadge(); renderBanner(); }
  // V22.9.138 V136:S-9: 방 전용 보기로 받은 알림은 그 세션으로 열 수 없는 화면의 링크에 closed 가 붙어 온다(서버 handleUserNotifications).
  // 화면의 다른 링크(서버가 표시한 링크)와 같게 표시한다 — 흐리게(띠의 스타일)·aria-disabled·title. 링크는 그대로 눌리고, 누르면 그 방 홈으로 돌아와 띠가 알린다.
  function markClosed(a, n) {
    if (!a || !n || n.closed !== true) return;
    a.setAttribute("data-ab-rv-off", "");
    a.setAttribute("aria-disabled", "true");
    a.setAttribute("title", "로그인해야 열 수 있어요");
  }
  function renderList() {
    listBox.textContent = "";
    var list = visible();
    if (!list.length) {
      var e = document.createElement("div");
      e.className = "abV5NotifEmpty";
      e.textContent = "새 알림이 없어요.";
      listBox.appendChild(e);
      return;
    }
    list.forEach(function (n) {
      var item = document.createElement("div");
      item.className = "abV5NotifItem lvl-" + (n.level || "info");
      var body = document.createElement("div");
      body.className = "abV5NotifItemBody";
      var a = document.createElement("a");
      a.href = n.href || "#";
      markClosed(a, n);
      var b = document.createElement("b"); b.textContent = n.title || "";
      var s = document.createElement("span"); s.textContent = n.body || "";
      a.appendChild(b); a.appendChild(s);
      body.appendChild(a);
      var x = document.createElement("button");
      x.type = "button"; x.className = "abV5NotifDismiss"; x.setAttribute("aria-label", "이 알림 지우기"); x.textContent = "×";
      x.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); dismiss(n.key); });
      item.appendChild(body); item.appendChild(x);
      listBox.appendChild(item);
    });
  }
  function renderBanner() {
    var existing = document.getElementById("abV5Banner");
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (location.pathname !== "/app") return;
    var list = visible();
    var top = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].banner && (list[i].level === "danger" || list[i].level === "warn")) { top = list[i]; break; }
    }
    if (!top) return;
    var bar = document.createElement("div");
    bar.id = "abV5Banner";
    bar.className = "abV5Banner lvl-" + top.level;
    var a = document.createElement("a"); a.href = top.href || "#";
    markClosed(a, top);
    var b = document.createElement("b"); b.textContent = top.title || "";
    var s = document.createElement("span"); s.textContent = top.body || "";
    a.appendChild(b); a.appendChild(s);
    var x = document.createElement("button");
    x.type = "button"; x.className = "abV5BannerClose"; x.setAttribute("aria-label", "배너 닫기"); x.textContent = "×";
    x.addEventListener("click", function (ev) { ev.preventDefault(); dismiss(top.key); });
    bar.appendChild(a); bar.appendChild(x);
    document.body.appendChild(bar);
  }
  function load() {
    // V22.9.37 감사 U12: 로그아웃 화면(사용자 내비 없음)에서는 부르지 않는다 — 401 과 콘솔 오류만 남겼다.
    if (!document.querySelector('.abNavScope[data-nav-scope="user"]')) { data = []; setBadge(); return; }
    var url = "/u/api/notifications";
    var hh = currentHousehold();
    if (hh) url += "?household=" + encodeURIComponent(hh);
    fetch(url, { headers: { accept: "application/json" }, credentials: "same-origin" })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(res.status); })
      .then(function (json) { data = (json && json.notifications) || []; setBadge(); renderBanner(); if (isOpen()) renderList(); })
      .catch(function () { data = []; setBadge(); });
  }
  document.addEventListener("click", function (ev) {
    var btn = ev.target && ev.target.closest && ev.target.closest("[data-abv5-notif-open]");
    if (!btn) return;
    ev.preventDefault();
    var focusTarget = btn.closest && btn.closest("#abGlobalActionDialog")
      ? document.querySelector('[data-ab-global-open="actions"]') || btn
      : btn;
    if (isOpen()) close(); else open(focusTarget);
  });
  overlay.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t && t.closest && t.closest("[data-abv5-notif-close]")) close();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && isOpen() && isTop() && !ev.defaultPrevented) { ev.preventDefault(); close(); }
    else if (ev.key === "Tab" && isOpen() && isTop() && panel) {
      var nodes = focusable(panel);
      if (!nodes.length) { ev.preventDefault(); panel.focus(); return; }
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener("ab:nav-ready", setBadge);
  loadDismissed();
  load();
}

function accountbookNotifJsAsset() {
  if (!AB_ACCOUNTBOOK_NOTIF_JS_CACHE) {
    AB_ACCOUNTBOOK_NOTIF_JS_CACHE = `(${accountbookNotifClientMain.toString()})();`;
  }
  return AB_ACCOUNTBOOK_NOTIF_JS_CACHE;
}
// @build:exports-start
export {
  accountbookNotifClientMain, accountbookNotifJsAsset, accountbookSearchClientMain,
  accountbookSearchJsAsset, accountbookStage4NavJsAsset, mobileHomeShellJsAsset,
};
// @build:exports-end
