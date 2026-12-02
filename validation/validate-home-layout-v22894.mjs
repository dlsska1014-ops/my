// V22.8.94 — 통합 작업지시서 8.4(위젯형 홈 커스터마이즈) 검사.
//
// 11장이 건 통과 조건은 하나다: **설정 없는 계정에서 기본 순서 렌더.**
// 이 폴백이 정상 경로다 — 홈 구성 화면을 한 번도 연 적 없는 계정이 대다수이고,
// 폴백이 없으면 그 사람들의 홈이 통째로 비어 보인다. 그래서 "설정 없음" 뿐 아니라
// "설정이 깨졌을 때"까지 기본 순서로 돌아오는지 함께 본다.
//
// 8.4 가 정한 나머지 규칙:
//   · 대상은 리포트 4장(P1)과 바로가기(P3)뿐. P0 와 최근 내역은 **고정**한다 —
//     홈의 뼈대를 지울 수 있으면 "홈이 비었어요" 문의에 답할 방법이 없다.
//   · 저장은 accountbook_settings 의 (가계부·사용자) 키. 새 표를 만들지 않는다.
//   · 편집은 체크와 순서 이동. **드래그는 만들지 않는다**(키보드·스크린리더 비용).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const ORIGIN = "https://malhaebook.com";
const month = "2026-07";
const householdId = "house-home";

const paceName = (name) => (/^(?:최근 7일|마지막 7일|이번 달)$/.test(name) ? "최근 7일" : name); // V22.9.89 U-11: 카드 머리 = 기간 이름(보는 달에 따라 다름)
const reportsOf = (html) => [...html.matchAll(/<article class="homeReport"><div class="homeReportTop"><span>([^<]*)<\/span>/g)].map((m) => paceName(m[1]));
const shortcutsOf = (html) => {
  const nav = (html.match(/<nav class="homeQuick[^"]*">[\s\S]*?<\/nav>/) || [""])[0];
  return [...nav.matchAll(/<b>([^<]*)<\/b>/g)].map((m) => m[1]);
};
const DEFAULT_REPORTS = "어디에 썼나,최근 7일,예산 항목,앞으로 나갈 돈";
const DEFAULT_SHORTCUTS = "입력,예산,정기 수입·지출,스마트,분류,전체";
// V22.9.150 홈 개편: 새 홈 카드가 같은 내용을 그리는 화면에서는 켜 둔 리포트 묶음에서 그 카드만 빠진다 — ‘어디에 썼나’(.hv2Cats, 그 달에 지출이 있을 때)와
// ‘앞으로 나갈 돈’(.hv2Up, 이번 달에 남은 정기 지출이 있을 때). 나머지 카드와 저장한 순서는 그대로다. 그래서 저장한 순서·표시는 두 화면에서 읽는다:
//   · 새 홈 카드가 서지 않는 달(BARE_HOME — 기록이 없는 지난달 6월): 켠 카드 넷이 저장한 순서 그대로 보인다(예전 단언 그대로).
//   · 이번 달 홈(7월): 두 장이 새 홈 카드로 바뀌고 나머지가 저장한 순서로 남는다.
// 어느 화면이 ‘이번 달’ 인지가 결과를 가르므로 시계를 2026-07-15 정오 KST 로 고정한다(서버의 검증 전용 고정 시계 — 예전에는 벽시계라 7월이 늘 지난달 화면이었다).
const BARE_HOME = `/app?month=2026-06&household_id=${householdId}`;
const newCardsOf = (html) => [["어디에 썼나", 'class="hv2Card hv2Cats"'], ["앞으로 나갈 돈", 'class="hv2Card hv2Up"']].filter(([, marker]) => html.includes(marker)).map(([name]) => name).join(",");
const previousFixedNow = globalThis.__AB_QA_FIXED_NOW_MS;
globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");

// ---------------------------------------------------------------------------
// 소스: 새 표를 만들지 않고, 드래그를 만들지 않는다
// ---------------------------------------------------------------------------
ok(source.includes('return `home-layout:v1:${String(householdId || "default").trim() || "default"}:${String(userKey || "shared").trim() || "shared"}`;'), "설정 키가 (가계부·사용자)별이다");
// 즐겨찾기와 같은 방식 — 키-값 저장소만 쓴다.
const saveStart = source.indexOf("async function handleHomeLayoutSave(");
const saveBody = source.slice(saveStart, source.indexOf("\nasync function handleBudgetCenterPage(", saveStart));
ok(saveBody.includes("saveSettingValue(env, homeLayoutKey("), "저장은 기존 키-값 저장소를 쓴다");
for (const table of ["home_layout", "accountbook_home_layout", "widgets"]) {
  eq(source.includes(table), false, `새 표(${table})를 만들지 않는다`);
}
// 드래그는 만들지 않는다.
const pageStart = source.indexOf("async function handleHomeLayoutPage(");
const pageBody = source.slice(pageStart, saveStart);
for (const token of ["draggable", "dragstart", "dragover", "ondrop"]) {
  eq(pageBody.includes(token) || source.slice(source.indexOf("function renderHomeLayoutSection("), pageStart).includes(token), false, `순서 이동에 ${token} 을 쓰지 않는다`);
}
// 편집 화면은 폼 submit 만으로 끝난다 — JS 가 없어도 체크와 순서 이동이 동작한다.
eq(/<script/.test(pageBody), false, "편집 화면에 스크립트가 없다(JS 없이 동작한다)");
ok(source.includes('<button type="submit" name="move" value="${escapeHtml(`${field}:${id}:up`)}"'), "순서 이동은 폼 submit 이다");

const fixture = await createV2265QaFixture();
try {
  const get = async (path, cookie) => {
    const response = await app.fetch(new Request(`${ORIGIN}${path}`, { headers: { cookie, "user-agent": "Mozilla/5.0" } }), fixture.env, {});
    return { status: response.status, text: await response.text() };
  };
  const post = async (params, cookie) => {
    const response = await app.fetch(new Request(`${ORIGIN}/home-layout/save`, {
      method: "POST",
      headers: { cookie, "user-agent": "Mozilla/5.0", origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    }), fixture.env, {});
    return { status: response.status, location: response.headers.get("location") || "" };
  };
  const body = (pairs) => {
    const params = new URLSearchParams();
    params.set("household_id", householdId);
    params.set("month", month);
    for (const [key, value] of pairs) params.append(key, value);
    return params;
  };
  const allReports = [["reports_order", "where"], ["reports_order", "pace"], ["reports_order", "budget"], ["reports_order", "reserve"]];
  const allShortcuts = [["shortcuts_order", "add"], ["shortcuts_order", "budgets"], ["shortcuts_order", "reserve-plans"], ["shortcuts_order", "smart-tools"], ["shortcuts_order", "categories"], ["shortcuts_order", "menu"]];
  const onAll = [["reports_on", "where"], ["reports_on", "pace"], ["reports_on", "budget"], ["reports_on", "reserve"], ["shortcuts_on", "add"], ["shortcuts_on", "budgets"], ["shortcuts_on", "reserve-plans"], ["shortcuts_on", "smart-tools"], ["shortcuts_on", "categories"], ["shortcuts_on", "menu"]];

  // -------------------------------------------------------------------------
  // 통과 조건 — 설정 없는 계정에서 기본 순서 렌더
  // -------------------------------------------------------------------------
  const fresh = await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
  eq(fresh.status, 200, "설정이 없는 계정의 홈이 열린다");
  // V22.9.137 U-13(지시서 7단계, 운영자 결정 D-7 = 예): 설정이 없는 계정의 새 기본값은 리포트 카드 넷을 끈 것이다 — ‘이번 달 요약’ 카드 한 장이 그 자리다.
  // 기본값으로 돌아오는 폴백(아래 깨진 설정)과 ‘홈 구성’ 으로 가는 길은 그대로 지킨다(링크는 요약 카드 머리로 옮겼다).
  eq(reportsOf(fresh.text).join(","), "", "설정이 없으면 리포트 카드가 없다(새 기본값)");
  eq((fresh.text.match(/<section class="homeSummary"/g) || []).length, 1, "설정이 없으면 ‘이번 달 요약’ 카드가 그 자리에 있다");
  eq(shortcutsOf(fresh.text).join(","), DEFAULT_SHORTCUTS, "설정이 없으면 바로가기가 기본 순서다");
  ok(/<a class="homeSummaryEdit" href="\/home-layout\?[^"]*">홈 구성<\/a>/.test(fresh.text), "홈에 '홈 구성' 링크가 있다(요약 카드 머리)");
  // V22.9.150 홈 개편: 이 검사가 두 화면을 가르는 전제 — 이번 달 홈(7월)에는 새 홈 카드 둘이 서고, 기록이 없는 지난달(6월)에는 서지 않는다.
  eq(fresh.text.includes('class="appMonthAway"'), false, "7월 홈이 이번 달 화면이다(다른 달 보기 띠 없음)");
  eq(newCardsOf(fresh.text), "어디에 썼나,앞으로 나갈 돈", "이번 달 홈에는 새 홈 카드(어디에 썼나·앞으로 나갈 돈)가 선다");
  const freshBare = await get(BARE_HOME, fixture.cookie);
  eq(freshBare.status, 200, "기록이 없는 지난달 홈이 열린다");
  eq(newCardsOf(freshBare.text), "", "기록이 없는 지난달 홈에는 새 홈 카드 둘이 서지 않는다");
  eq(reportsOf(freshBare.text).join(","), "", "설정이 없으면 그 달에도 리포트 카드가 없다(새 기본값)");

  // 설정이 **깨졌을 때**도 같은 자리로 돌아온다. 저장된 값을 믿고 그리면
  // 값 하나 깨진 계정의 홈이 통째로 비어 보인다.
  const key = `home-layout:v1:${householdId}:user-bin`;
  for (const broken of ['{"reports":"nope"}', "[]", "not json at all", '{"reports":{"order":["ghost","ghost"],"hidden":"x"}}']) {
    fixture.db.accountbook_settings.length = 0;
    fixture.db.accountbook_settings.push({ key, value: broken, updated_at: "2026-07-01T00:00:00.000Z" });
    const page = await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
    eq(reportsOf(page.text).join(","), reportsOf(fresh.text).join(","), `깨진 설정(${broken.slice(0, 22)})에서도 기본값과 같다`);
    eq(shortcutsOf(page.text).join(","), DEFAULT_SHORTCUTS, `깨진 설정(${broken.slice(0, 22)})에서도 바로가기는 기본 순서다`);
  }
  // 리포트 카드를 켜 둔 채 저장한 계정(V22.9.137 앞에 저장한 사람 포함)은 저장한 값 그대로다 — 순서도 지킨다.
  fixture.db.accountbook_settings.length = 0;
  fixture.db.accountbook_settings.push({ key, value: JSON.stringify({ reports: { order: ["where", "pace", "budget", "reserve"], hidden: [] }, shortcuts: { order: [], hidden: [] } }), updated_at: "2026-07-01T00:00:00.000Z" });
  // V22.9.150 홈 개편: 네 장이 예전 순서로 보이는 것은 새 홈 카드가 서지 않는 달에서 읽는다. 이번 달 홈에서는 새 홈 카드가 대신하는 두 장만 빠지고
  // (그 자리는 새 홈 카드 — 카드가 조용히 사라진 것이 아니다) 나머지 두 장이 예전 순서로 남는다. 같은 이름의 카드가 한 화면에 둘이 되지 않는다.
  const keptBare = await get(BARE_HOME, fixture.cookie);
  eq(reportsOf(keptBare.text).join(","), DEFAULT_REPORTS, "리포트를 켜 둔 채 저장한 계정은 네 장이 예전 순서로 보인다");
  const kept = await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
  eq(reportsOf(kept.text).join(","), "최근 7일,예산 항목", "이번 달 홈에서는 새 홈 카드가 대신하는 두 장만 빠지고 나머지는 예전 순서다");
  eq(newCardsOf(kept.text), "어디에 썼나,앞으로 나갈 돈", "빠진 두 장의 자리는 새 홈 카드가 맡는다");
  eq(kept.text.split("<span>어디에 썼나</span>").length - 1 + (kept.text.split("<span>앞으로 나갈 돈</span>").length - 1), 0, "새 홈 카드가 선 화면의 리포트 묶음에는 같은 이름의 카드가 없다");
  ok(kept.text.includes('class="homeReportsEdit"') && !kept.text.includes('class="homeSummaryEdit"'), "‘홈 구성’ 링크는 한 번만 — 리포트 카드가 있으면 그 머리에 둔다");
  fixture.db.accountbook_settings.length = 0;

  // -------------------------------------------------------------------------
  // 저장 왕복 — 끄기와 순서 이동이 남는다
  // -------------------------------------------------------------------------
  const saved = await post(body([...allReports, ...allShortcuts,
    ["reports_on", "where"], ["reports_on", "pace"], ["reports_on", "budget"],
    ["shortcuts_on", "add"], ["shortcuts_on", "menu"],
    ["move", "reports:pace:up"]]), fixture.cookie);
  eq(saved.status, 303, "저장은 리다이렉트로 끝난다");
  ok(saved.location.includes("msg=saved"), "저장 결과를 알려 준다");
  // V22.9.150 홈 개편: 저장한 순서·끄기는 새 홈 카드가 서지 않는 달에서 네 장 모두로 읽는다(위 설명). 이번 달 홈에서는 ‘어디에 썼나’ 가 새 홈 카드라
  // 빠지고, 옮긴 카드(최근 7일)가 여전히 앞이다.
  const afterBare = await get(BARE_HOME, fixture.cookie);
  eq(reportsOf(afterBare.text).join(","), "최근 7일,어디에 썼나,예산 항목", "끈 카드는 사라지고 옮긴 카드는 위로 간다");
  const after = await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
  eq(reportsOf(after.text).join(","), "최근 7일,예산 항목", "이번 달 홈에서도 끈 카드는 없고 옮긴 카드가 앞이다(‘어디에 썼나’ 는 새 홈 카드)");
  eq(shortcutsOf(after.text).join(","), "입력,전체", "끈 바로가기는 사라진다");
  // 새 표를 만들지 않았다 — 설정 한 줄에만 담긴다.
  eq(fixture.db.accountbook_settings.filter((row) => row.key === key).length, 1, "설정 한 줄에만 담긴다");

  // -------------------------------------------------------------------------
  // P0 와 최근 내역은 고정 — 끌 수 있는 대상 자체가 아니다
  // -------------------------------------------------------------------------
  // 네 장·여섯 개를 전부 끈 상태에서도 홈의 뼈대는 남아야 한다.
  await post(body([...allReports, ...allShortcuts]), fixture.cookie);
  const bare = await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
  eq(reportsOf(bare.text).length, 0, "전부 끄면 리포트가 없다");
  // V22.9.87 V86:V-8: 예산 카드 머리는 보는 달에 따라 '이번 달 쓸 수 있는 돈'·'N월 예산에서 남은 돈'·'N월 쓸 수 있는 돈'이다. 이 검사의 달은 실제 시계로 지난달일 수 있어 카드 머리 자리와 세 이름을 함께 본다.
  // V22.9.150 홈 개편: P0 는 머리 카드(.hv2Hero — 옛 .homeBudgetTop)다. 시계가 고정이라 이 달은 이번 달이고 카드 머리는 ‘이번 달 쓸 수 있는 돈’ 하나, 큰 숫자도 하나다.
  ok(/<section class="hv2Card hv2Hero[^"]*"[^>]*><div class="hv2Top"><h2 class="hv2Eyebrow" id="hv2HeroT">이번 달 쓸 수 있는 돈<\/h2>/.test(bare.text)
    && (bare.text.match(/<p class="hv2Big[ "]/g) || []).length === 1, "그래도 P0 는 남는다");
  ok(bare.text.includes('<section id="feed" class="panel"><h2>최근 내역</h2>'), "그래도 최근 내역은 남는다");
  // V22.9.150 홈 개편: 새 홈 카드(이번 주·앞으로 나갈 돈·어디에 썼나·이번 달 요약)도 홈의 뼈대다 — 리포트 카드와 바로가기를 전부 꺼도 남는다.
  for (const [label, marker] of [["이번 주", 'class="hv2Card hv2Week"'], ["앞으로 나갈 돈", 'class="hv2Card hv2Up"'], ["어디에 썼나", 'class="hv2Card hv2Cats"'], ["이번 달 요약", '<section class="homeSummary"']]) {
    ok(bare.text.includes(marker), `전부 꺼도 ${label} 카드는 남는다`);
  }
  eq(bare.text.includes('class="homeReports"'), false, "카드를 다 끄면 제목만 남은 빈 상자를 두지 않는다");
  // 되돌릴 길이 없으면 끈 사람이 갇힌다.
  ok(bare.text.includes('class="homeQuick homeQuickEmpty"'), "바로가기를 다 꺼도 되돌아갈 자리가 남는다");
  ok(bare.text.includes("/home-layout?"), "그 자리는 홈 구성으로 이어진다");
  // 편집 화면의 목록에 P0·최근 내역이 아예 없다.
  const editor = await get(`/home-layout?month=${month}&household_id=${householdId}`, fixture.cookie);
  eq(editor.status, 200, "홈 구성 화면이 열린다");
  eq((editor.text.match(/class="hlRow"/g) || []).length, 10, "고를 수 있는 것은 리포트 4 + 바로가기 6 뿐이다");
  for (const fixed of ["쓸 수 있는 돈", "최근 내역"]) {
    eq(new RegExp(`name="(reports|shortcuts)_on" value="[^"]*"[^>]*/><span>${fixed}`).test(editor.text), false, `${fixed} 는 끌 수 있는 대상이 아니다`);
  }
  ok(editor.text.includes("홈의 뼈대라 끄거나 옮길 수 없습니다"), "고정이라는 사실을 화면이 말한다");
  // 조작 요소는 44px 이상(1장 공통 규칙).
  ok(editor.text.includes(".hlMove button{width:44px;height:44px"), "순서 이동 버튼이 44px 이다");
  ok(editor.text.includes(".hlPick{flex:1;display:flex;align-items:center;gap:10px;min-height:44px"), "체크 영역이 44px 이다");

  // -------------------------------------------------------------------------
  // 범위 — 내 설정이 남의 홈을 바꾸지 않는다
  // -------------------------------------------------------------------------
  // V22.9.137 U-13: 새 기본값(리포트 카드 꺼짐)과 다르게 저장해 둬야 범위를 가릴 수 있다 — 내 홈에 네 장을 켜고 바로가기 둘만 남겨 저장한다.
  await post(body([...allReports, ...allShortcuts, ["reports_on", "where"], ["reports_on", "pace"], ["reports_on", "budget"], ["reports_on", "reserve"], ["shortcuts_on", "add"], ["shortcuts_on", "menu"]]), fixture.cookie);
  // V22.9.150 홈 개편: 네 장이 다 보이는 화면(새 홈 카드가 서지 않는 달)에서 범위를 가린다 — 이번 달 홈은 두 장이 새 홈 카드라 리포트 묶음에 처음부터 없다.
  eq(reportsOf((await get(BARE_HOME, fixture.cookie)).text).join(","), DEFAULT_REPORTS, "내 홈에는 켠 네 장이 보인다");
  eq(reportsOf((await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie)).text).join(","), "최근 7일,예산 항목", "이번 달 내 홈에는 새 홈 카드가 대신하지 않는 두 장이 보인다");
  const other = await fixture.cookieFor("user-wifi");
  const otherHome = await get(`/app?month=${month}&household_id=${householdId}`, other);
  eq(reportsOf(otherHome.text).join(","), "", "같은 가계부의 다른 참여자는 기본값 그대로다(리포트 카드 없음)");
  eq(reportsOf((await get(BARE_HOME, other)).text).join(","), "", "네 장이 다 보일 화면에서도 다른 참여자에게는 리포트 카드가 없다");
  eq(shortcutsOf(otherHome.text).join(","), DEFAULT_SHORTCUTS, "다른 참여자의 바로가기도 그대로다");
  const otherHousehold = await get(`/app?month=${month}&household_id=house-trip`, fixture.cookie);
  eq(reportsOf(otherHousehold.text).join(","), "", "같은 사람의 다른 가계부도 기본값이다(리포트 카드 없음)");

  // -------------------------------------------------------------------------
  // 앞으로 카드가 늘어도 조용히 사라지지 않는다
  // -------------------------------------------------------------------------
  // 예전 설정에 없던 id 는 뒤에 붙고, 모르는 id 는 버린다.
  fixture.db.accountbook_settings.length = 0;
  fixture.db.accountbook_settings.push({ key, value: JSON.stringify({ reports: { order: ["reserve", "ghost"], hidden: [] } }), updated_at: "2026-07-01T00:00:00.000Z" });
  // V22.9.150 홈 개편: 뒤에 붙는 순서도 네 장이 다 보이는 화면에서 읽는다. 이번 달 홈에서는 앞의 두 장(앞으로 나갈 돈·어디에 썼나)이 새 홈 카드다.
  const partialBare = await get(BARE_HOME, fixture.cookie);
  eq(reportsOf(partialBare.text).join(","), "앞으로 나갈 돈,어디에 썼나,최근 7일,예산 항목", "설정에 없던 카드는 뒤에 붙고 모르는 id 는 버려진다");
  const partial = await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
  eq(reportsOf(partial.text).join(","), "최근 7일,예산 항목", "이번 달 홈에서도 설정에 없던 카드가 뒤에 붙어 보인다(앞의 두 장은 새 홈 카드)");
  fixture.db.accountbook_settings.length = 0;

  // -------------------------------------------------------------------------
  // 권한 — 볼 수 없는 가계부의 키에 쓰지 못한다
  // -------------------------------------------------------------------------
  const createdAt = "2026-07-01T00:00:00.000Z";
  fixture.db.users.push({ id: "user-out", kakao_user_key: "kakao_login:out", nickname: "바깥씨", created_at: createdAt });
  const outsider = await fixture.cookieFor("user-out");
  const before = fixture.db.accountbook_settings.length;
  const denied = await post(body([...allReports, ...allShortcuts, ...onAll]), outsider);
  eq(denied.status, 303, "소속이 없는 사람의 저장은 리다이렉트로 끝난다");
  eq(fixture.db.accountbook_settings.length, before, "소속이 없는 사람은 남의 가계부 키에 쓰지 못한다");

  // -------------------------------------------------------------------------
  // 비용 — 설정 한 줄을 읽는 것 이상은 늘리지 않는다
  // -------------------------------------------------------------------------
  // 절대 횟수로 재지 않는다 — 사용자 조회가 첫 호출 뒤 캐시돼서, 같은 프로세스
  // 안에서는 몇 번째로 재느냐에 따라 10 이 되기도 11 이 되기도 한다. 대신 **무엇이
  // 늘었는지**를 직접 센다: 홈 구성 때문에 늘어난 질의는 그 키 한 줄뿐이어야 한다.
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const requestUrl = new URL(typeof input === "string" ? input : input.url);
    if (requestUrl.hostname === "mock.supabase.co") calls.push(`${requestUrl.pathname}${decodeURIComponent(requestUrl.search)}`);
    return realFetch(input, init);
  };
  try {
    await get(`/app?month=${month}&household_id=${householdId}`, fixture.cookie);
  } finally {
    globalThis.fetch = realFetch;
  }
  const layoutReads = calls.filter((call) => call.includes(`key=eq.home-layout:v1:${householdId}:user-bin`));
  eq(layoutReads.length, 1, `홈 구성은 한 번만 읽는다 (${layoutReads.length})`);
  ok(layoutReads[0].includes("limit=1"), "그 한 번도 한 줄만 가져온다");
  // 나머지는 V22.8.91 그대로여야 한다 — 카드 순서를 정하려고 자료를 다시 받지 않는다.
  eq(calls.filter((call) => call.startsWith("/rest/v1/transactions")).length, 2, "거래 조회는 그대로 두 번이다");
  eq(calls.filter((call) => call.startsWith("/rest/v1/accountbook_budgets")).length, 1, "예산 조회는 그대로 한 번이다");
  // V22.9.16: 가계부 행은 참여 행 조회에 포함돼 온다(PostgREST embedding). 따로 읽지 않는다.
  eq(calls.filter((call) => call.startsWith("/rest/v1/households")).length, 0, "가계부 행은 참여 행에 포함돼 따로 읽지 않는다");
  eq(calls.filter((call) => call.startsWith("/rest/v1/household_members") && call.includes("households(")).length, 1, "참여 행 조회 한 번이 가계부 행을 포함한다");
} finally {
  fixture.restore();
  if (previousFixedNow === undefined) delete globalThis.__AB_QA_FIXED_NOW_MS;
  else globalThis.__AB_QA_FIXED_NOW_MS = previousFixedNow;
}

console.log(`V22.8.94 홈 구성(8.4) 검사 통과 (${checks} checks)`);
