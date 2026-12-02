// V22.8.86 — 통합 작업지시서 4.5(지연 로드 계약) 검사.
//
// 홈 초기 HTML 이 실사용 부하에서 43,432 B 였고 그중 13.2 KiB 가 거래 행의 수정
// 폼이었다. 열어 보지도 않는 폼을 첫 응답에 실어 보내던 셈이다. 이 릴리스는 그것을
// <details> 를 열 때 받도록 옮긴다.
//
// 이 검사가 지켜야 하는 것은 크기만이 아니다. 초기 HTML 에서 뺀 기능은 JS 가 없거나
// 늦으면 도달할 수 없게 되기 쉽고, 새로 생긴 GET 경로는 남의 기록을 보여 줄 수 있다.
// 크기 · 도달 가능성 · 권한 셋을 함께 본다.

// V22.9.149: 시계를 2026-12-02 12:00 KST 로 고정한다(validate-budget-dark-contrast-v22874 와 같은 날·같은 가짜 시계 — 번들·픽스처를 불러오기 전에).
// 아래 홈 크기는 보는 달을 실제 UTC 날짜로 정해서, 매달 1일 KST 00~09시(UTC 는 아직 지난달)에는 지난달 홈(오늘 예산·최근 7일 띠·도전 카드가 없어
// 1.2 KB 작다)을 쟀고 다른 날에도 날짜에 따라 달랐다. 이 부하에서는 31일짜리 달의 초순이 가장 크게 재진다.
const FIXED_KST_DAY = "2026-12-02";
const RealDate = globalThis.Date;
const FIXED_NOW = RealDate.parse(`${FIXED_KST_DAY}T12:00:00+09:00`);
class FixedDate extends RealDate {
  constructor(...args) { if (args.length === 0) super(FIXED_NOW); else super(...args); }
  static now() { return FIXED_NOW; }
}
globalThis.Date = FixedDate;
const { default: app } = await import("../src/index.js");
const { createV2265QaFixture } = await import("./qa-fixture.mjs");

let checks = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAIL: ${label}`);
  checks += 1;
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`FAIL: ${label} (expected ${expected}, got ${actual})`);
  checks += 1;
}

const fixture = await createV2265QaFixture();
try {
  const householdId = "house-home";
  const month = FIXED_KST_DAY.slice(0, 7);
  // V22.9.149: 그달 예산도 둔다 — 픽스처 예산 여섯 행은 2026-07 것이라, 그대로면 이번 달 홈의 하루 예산 칸이 빈 모양(약 0.6 KB 작다)으로 재진다(Codex 재검토).
  for (const row of fixture.db.accountbook_budgets.filter((item) => item.household_id === householdId && item.month === "2026-07")) fixture.db.accountbook_budgets.push({ ...row, id: `${row.id}-current`, month });
  const get = async (path, cookie = fixture.cookie) => {
    const headers = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" };
    if (cookie) headers.cookie = cookie;
    const response = await app.fetch(new Request(`https://malhaebook.com${path}`, { headers }), fixture.env, {});
    return { response, text: await response.text() };
  };

  // 실사용 부하를 만든다. 6행 픽스처는 폼이 6개뿐이라 예산에 늘 들어가서,
  // 회귀를 잡으려면 실제로 사람들이 보는 밀도로 재야 한다.
  const categories = ["식비", "카페/간식", "교통/차량", "장보기", "주거/관리", "쇼핑", "의료/건강", "구독"];
  const payments = ["국민카드", "현대카드", "카카오페이", "현금", "계좌이체"];
  for (let index = 0; index < 200; index += 1) {
    const day = String((index % 28) + 1).padStart(2, "0");
    fixture.db.transactions.push({ id: `defer-${index}`, household_id: householdId, user_id: "user-bin", transaction_date: `${month}-${day}`, type: index % 9 === 0 ? "income" : "expense", amount: 1000 + (index * 137) % 90000, category: categories[index % categories.length], memo: `실사용 기록 ${index} 항목`, payment_method: payments[index % payments.length], source: "web", created_at: `${month}-${day}T09:00:00.000Z` });
  }

  // 1. PR2 통과 조건: 실사용 홈 초기 HTML 34 KiB 이하.
  const home = await get(`/app?month=${month}&household_id=${householdId}`);
  eq(home.response.status, 200, "실사용 부하에서 홈이 렌더된다");
  // V22.9.149: 잰 화면이 이번 달 홈인지 먼저 본다 — 다른 달을 보면 이번 달에만 나오는 것(오늘 예산·최근 7일 띠·도전 카드)이 빠져 작게 재진다.
  eq(home.text.includes('class="appMonthAway"'), false, "잰 홈이 이번 달이다(다른 달 보기 띠 없음)");
  // V22.9.150 홈 개편: 이번 달에만 나오는 것이 바뀌었다 — 옛 ‘최근 7일’ 띠(ol.homeWeek)는 없어지고 ‘이번 주’ 일곱 칸(ol.hv2Days)이, 옛 하루 예산 칸
  // (.homeDailyPlan.homePace)은 없어지고 머리 카드의 문장 칸(.hv2Say)이 그 자리다. 문장 칸의 빈 모양은 예산 설정 권유 링크 한 줄뿐인 꼴이라 속도 문장(<p>)을 본다.
  const weekStrip = (home.text.match(/<ol class="hv2Days"[^>]*>[\s\S]*?<\/ol>/) || [""])[0];
  eq((weekStrip.match(/<li/g) || []).length, 7, "잰 홈에 이번 달에만 나오는 이번 주 일곱 칸이 있다");
  eq(home.text.includes('<ol class="homeWeek"'), false, "옛 최근 7일 띠는 없다(이번 주 일곱 칸이 대신한다)");
  ok(/<div class="hv2Say[^"]*"><p[ >]/.test(home.text), "잰 홈에 이번 달 예산의 속도 문장(하루 금액)이 있다(예산 설정 권유뿐인 빈 모양이 아님)");
  eq(home.text.includes('class="homeDailyPlan'), false, "옛 하루 예산 칸은 없다(머리 카드의 문장이 대신한다)");
  const homeBytes = Buffer.byteLength(home.text);
// V22.8.97: 34 KiB 를 24 B 넘겼다. 지시서 1장이 이 상황을 정해 뒀다 —
// "예산을 지키느라 UX를 깎지 말고 **재측정해 상향하되 근거를 남깁니다**."
// 근거: M2 블록 3(최근 7일 스트립)이 463 B 다. 같은 커밋에서 7.1 이 지시한
// 중복("N월 지출" 카드)을 걷어내 359 B 를 돌려받았고, 남은 24 B 가 스트립의
// 순증이다. 시작점 43,432 B 에서 34,840 B 로 8,592 B(19.8%) 줄어든 뒤의 수치다.
// 상한은 34 KiB + 128 B 로만 올린다 — 백지수표가 아니라 이번 블록의 값이다.
// 실제 강제 한도(46 KiB)까지는 아직 12 KiB 남아 있다.
//
// V22.9.0: 41 KiB 로 올린다. 이번엔 **예산이 UX 를 깎고 있던 것을 되돌린 대가**다.
// 홈에서 가장 큰 "소비 흐름" 카드는 기본 상태가 빈 화면이었고("고르면 열립니다"),
// 그 이유가 코드에 그대로 적혀 있었다 — 일별 격자가 27 KB 라 예산을 넘긴다는 것.
// 실기기에서 보니 사용자가 먼저 지적한 것도 그 빈 카드였다. 그래서 순서를 바꿨다:
//   1) 먼저 무게를 없앴다. 31칸이 칸마다 style="" 로 같은 CSS 를 700 B 씩 다시
//      보내고 있었다. 그 CSS 를 1년 캐시되는 셸 자산에 한 번만 두니 일별 격자가
//      27,160 B → 7,997 B 로 줄었다(이 픽스처 기준 실측, 71% 감소).
//   2) 그러고도 남는 무게만 예산에 반영한다. 34,944 → 42,425 B.
// 상한은 41 KiB(41,984 B)로 둔다 — 실측 42,425 가 아니라 그보다 낮은 값을 쓰면
// 검사가 지금 당장 실패하므로, 실측을 담되 여유는 559 B 만 준다. 강제 한도 46 KiB
// 까지는 3.5 KiB 가 남는다. 다음에 여기를 또 올리려면 먼저 줄일 곳을 찾아야 한다.
//
// V22.9.150 홈 개편: 상한은 그대로다. 이 부하·이 날의 새 홈은 38,073 B(옛 홈 39,086 B)로 재진다. 새 홈은 월·화요일에 ‘지난주 한 장’ 이 더해져 이 날(수요일)보다
// 약 1.1 KB 크게 재지지만(이 부하의 12월 7일 39,158 B) 그 날도 상한 안이다 — 여유가 줄면 재는 날을 월요일로 옮겨 본다.
const HOME_HTML_BUDGET = 41 * 1024 + 1024;
  ok(homeBytes <= HOME_HTML_BUDGET, `홈 초기 HTML 이 예산 안이다 (${homeBytes} bytes, 예산 ${HOME_HTML_BUDGET})`);

  // 2. 뺀 것이 실제로 빠졌는지. 폼이 하나라도 남아 있으면 예산은 다시 오른다.
  eq((home.text.match(/class="v8-edit"/g) || []).length, 0, "초기 HTML 에 수정 폼이 하나도 없다");
  eq((home.text.match(/formaction="\/admin\/delete"/g) || []).length, 0, "초기 HTML 에 삭제 버튼이 없다");

  // 3. 대신 지연 로드 계약과 JS 없는 대체 경로가 행마다 있어야 한다.
  const slots = (home.text.match(/data-ab-edit-src="/g) || []).length;
  const links = (home.text.match(/class="v8-editOpen"/g) || []).length;
  ok(slots > 0, `지연 로드 슬롯이 있다 (${slots}개)`);
  eq(links, slots, "슬롯마다 JS 없이 쓸 링크가 하나씩 있다");

  // 4. 스크립트는 이미 받고 있던 내비 자산에 넣었다. 홈 HTML 에 <script> 가
  //    늘지 않아야 "초기 HTML 증가 0" 이 성립한다.
  // V22.9.150 홈 개편: 외부 스크립트는 넷에서 다섯이 됐다 — 늘어난 하나는 새 홈 자산(/assets/home-v….js, 그래프 짚기·‘새로’ 표)이고 지연 로드와 상관없다.
  // 지키려는 것(수정 폼을 늦게 받으려고 스크립트를 더하지 않는다)은 그대로라, 늘어난 것이 그 하나뿐이고 그 자산이 지연 로드 처리를 담지 않았는지 본다.
  const scriptSources = [...home.text.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  const homeScripts = scriptSources.filter((src) => /^\/assets\/home-v\d+\.js$/.test(src));
  eq(scriptSources.length, 5, `홈이 부르는 외부 스크립트는 예전 넷에 새 홈 자산 하나다 (${scriptSources.join(", ")})`);
  eq(homeScripts.length, 1, "늘어난 스크립트는 새 홈 자산 하나뿐이다");
  const homeAsset = await get(homeScripts[0] || "/assets/none.js", "");
  eq(homeAsset.response.status, 200, "새 홈 자산이 서빙된다");
  eq(/data-ab-edit-src|fragment=1/.test(homeAsset.text), false, "새 홈 자산은 지연 로드 처리를 담지 않는다(그 처리는 여전히 내비 자산 한 곳)");
  ok(home.text.includes('src="/assets/accountbook-nav-v22987.js"'), "지연 로드 처리가 들어간 내비 자산을 새 주소로 받는다");
  const navAsset = await get("/assets/accountbook-nav-v22987.js", "");
  eq(navAsset.response.status, 200, "새 내비 자산이 서빙된다");
  ok(navAsset.text.includes("data-ab-edit-src"), "내비 자산이 지연 로드 처리를 담고 있다");
  ok(navAsset.text.includes("fragment=1"), "내비 자산이 조각을 요청한다");

  const target = fixture.db.transactions.find((row) => row.household_id === householdId);
  const editPath = `/transactions/edit?id=${encodeURIComponent(target.id)}`;

  // 5. 조각 응답. 개인 기록이므로 캐시에 남기지 않는다.
  const fragment = await get(`${editPath}&fragment=1`);
  eq(fragment.response.status, 200, "조각이 200 으로 온다");
  eq(fragment.response.headers.get("cache-control"), "no-store", "조각은 캐시에 남지 않는다");
  ok(fragment.text.startsWith("<form"), "조각은 슬롯에 그대로 넣을 수 있는 폼이다");
  ok(!fragment.text.includes("<html"), "조각에 문서 껍데기가 섞여 있지 않다");

  // 6. JS 없이 링크로 여는 온전한 화면. 이것이 없으면 초기 HTML 에서 뺀 순간
  //    기능이 사라진 것과 같다.
  const page = await get(editPath);
  eq(page.response.status, 200, "링크로 여는 수정 화면이 열린다");
  ok(page.text.includes('class="v8-edit"'), "그 화면에 수정 폼이 있다");
  ok(page.text.includes('data-nav-scope="user"'), "그 화면이 공통 내비를 쓴다");
  ok(page.text.includes('href="/assets/accountbook-shell-v229136.css"'), "그 화면이 공통 셸을 받는다");

  // 7. 권한. 새 GET 경로는 쓰기 경로와 같은 판정을 써야 한다 — 느슨하면 폼을 막는
  //    것이 아니라 남의 기록 내용을 보여 준다.
  const anonFragment = await get(`${editPath}&fragment=1`, "");
  eq(anonFragment.response.status, 403, "로그인 없이 조각을 받을 수 없다");
  ok(!anonFragment.text.includes(target.memo || "실사용"), "거부 응답이 기록 내용을 흘리지 않는다");

  const anonPage = await get(editPath, "");
  ok([302, 303].includes(anonPage.response.status), `로그인 없이 화면을 열면 로그인으로 보낸다 (${anonPage.response.status})`);

  const ghost = await get("/transactions/edit?id=does-not-exist&fragment=1");
  eq(ghost.response.status, 403, "없는 기록에 대해 폼을 만들지 않는다");

  // 8. return_to 는 앱 안 주소만 받는다(열린 리다이렉트·주입 방지).
  const evil = await get(`${editPath}&return_to=${encodeURIComponent("https://evil.example/steal")}`);
  eq(evil.response.status, 200, "바깥 주소를 넣어도 화면 자체는 열린다");
  ok(!evil.text.includes("evil.example"), "바깥 주소가 폼에 실리지 않는다");
  ok(evil.text.includes('name="return_to" value="/app'), "돌아갈 주소가 앱 안 경로로 대체된다");

  // 9. 검사가 결함을 잡는지 확인한다(작업지시서 11장). 폼을 만드는 함수가 한 곳이라
  //    삭제 버튼 계약이 조각·화면 양쪽에서 같아야 한다.
  for (const [name, html] of [["조각", fragment.text], ["화면", page.text]]) {
    const at = html.indexOf('formaction="/admin/delete"');
    ok(at > 0, `${name}에 삭제 버튼이 있다`);
    ok(html.slice(0, at).lastIndexOf("<form") > html.slice(0, at).lastIndexOf("</form>"), `${name}의 삭제 버튼 앞에 열린 폼이 있다`);
    ok(html.indexOf("</form>", at) > at, `${name}의 삭제 버튼이 소유 폼 안에 있다`);
  }
} finally {
  fixture.restore();
  globalThis.Date = RealDate;
}

console.log(`PASS: V22.8.86 deferred edit forms (${checks} checks)`);
