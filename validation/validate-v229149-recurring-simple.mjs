// V22.9.149 정기 수입·지출 화면(/reserve-plans) 개편 — 한 화면(요약 카드·그 달 기록 막대·한 달 흐름 점·안내 줄, 목록과 줄마다 고치기,
// 세 칸 새 항목 폼, 접힌 납부·입금 일정)의 규칙과 Codex 검토(처음 검토 A~I·재검토 R#·N) 고침을 픽스처(운영 DB·망 없음)로 확인한다.
// 1부 = 장면 검사(지출자 자격 = 예약 실행과 같은 판정, 지난달은 그달 실제 기록, ‘방금 추가’ 는 저장 결과·10분 안, 지난 기록에서 찾기, 2판 규칙 등).
// 2부 = 화면 스크립트의 금액 판정(won·judge)이 서버 저장 처리(parseBudgetFormAmount 같은 계약 + 0원·20억 확인)와 어긋나지 않는지 3만여 글로 대조한다.
// 화면 CSS 는 1년 캐시 자산(/assets/recurring-v229149.css)이고 화면 HTML 은 그 링크 하나만 싣는다.
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TREE = fileURLToPath(new URL("..", import.meta.url));
const audit = await import(pathToFileURL(join(TREE, "validation/lib-audit-v22934.mjs")).href);
// V22.9.159 (Codex 처음 검토 19): 있는 정기 항목 고치기는 그 칸을 열 때의 판(rev)을 싣는다(판 없는 고치기는 쓰지 않고 돌려보낸다) — 지금 행의 판.
const { recurringRuleRevV229159 } = await import(pathToFileURL(join(TREE, "src/modules/domain/budgets.js")).href);
const HH = "house-home";
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: Boolean(ok), detail }); };
const rowOf = (html, id) => {
  const at = html.indexOf(`id="rp-${id}"`);
  if (at < 0) return "";
  const end = html.indexOf("</li>", at);
  return html.slice(at, end);
};
const between = (html, from, to) => {
  const a = html.indexOf(from);
  if (a < 0) return "";
  const b = html.indexOf(to, a + from.length);
  return html.slice(a, b < 0 ? undefined : b);
};
const assetCssOf = async (fx, html) => { const href = (html.match(/<link rel="stylesheet" href="(\/assets\/recurring-v\d+\.css)"\/>/) || [])[1]; return href ? (await audit.page(fx, href)).html : ""; };
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const stateIn = (html, id) => (rowOf(html, id).match(/rp2State is-([a-z]+)">([^<]*)/) || []).slice(1).join(" ");
const tipOf = (html, day) => {
  const m = html.match(new RegExp(`class="rp2Dot[^"]*"[^>]*--d:${day};[^>]*data-tip="([^"]*)"`));
  return m ? m[1].replace(/&#10;|\n/g, "\n").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'") : "";
};

await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  const old = "2026-06-01T00:00:00.000Z";
  const now = new Date().toISOString();
  const rule = (id, extra) => ({ id, household_id: HH, type: "expense", category: "기타", payment_method: "", user_id: "user-bin", is_active: true, last_applied_month: "2026-07", created_at: old, ...extra });
  // 저장된 역할이 빈 참여자(화면 읽기는 ‘구성원’ 으로 보정하지만 예약 실행은 건너뛴다 — 재검토 #1·#8).
  fx.db.users.push({ id: "user-norole", kakao_user_key: "kakao_login:2299", nickname: "역할빔", created_at: old });
  fx.db.household_members.push({ household_id: HH, user_id: "user-norole", role: "", created_at: old });
  fx.db.accountbook_recurring.push(
    rule("rec-salary", { type: "income", amount: 3200000, category: "급여", memo: "월급", day_of_month: 1 }),
    rule("rec-phone", { amount: 55000, category: "통신비", memo: "통신비", day_of_month: 10 }),
    rule("rec-same1", { amount: 9900, category: "구독", memo: "음악", day_of_month: 10, user_id: "user-wifi" }),
    rule("rec-same2", { amount: 4900, category: "구독", memo: "사진 보관", day_of_month: 10 }),
    rule("rec-wait", { amount: 30000, category: "기부", memo: "정기 후원", day_of_month: 12, last_applied_month: "2026-06" }),
    rule("rec-gone", { amount: 20000, category: "가족/용돈", memo: "동생 용돈", day_of_month: 16, user_id: "user-gone", last_applied_month: "2026-06" }),
    rule("rec-loan", { amount: 320000, category: "대출/이자", memo: "대출 이자", day_of_month: 17, last_applied_month: "2026-06" }),
    // 4월에 만들어 5월에 기록된 뒤 꺼 둔 규칙(재검토 #7·N4 — 지난달 요약은 그달 있었던 일로).
    rule("rec-off", { amount: 15000, category: "구독", memo: "꺼 둔 구독", day_of_month: 20, is_active: false, last_applied_month: "2026-05", created_at: "2026-04-01T00:00:00.000Z" }),
    rule("rec-day30", { amount: 70000, category: "보험", memo: "실손 보험", day_of_month: 30, last_applied_month: "2026-06" }),
    rule("rec-day31", { amount: 40000, category: "저축", memo: "말일 적금", day_of_month: 31, last_applied_month: "2026-06" }),
    rule("rec-noname", { amount: 12000, category: "통신비", memo: "", day_of_month: 22, last_applied_month: "2026-06" }),
    rule("rec-new", { amount: 180000, category: "관리비", memo: "관리비", day_of_month: 25, last_applied_month: "2026-06", created_at: now }),
    rule("rec-future", { amount: 77000, category: "기타", memo: "앞날 시각", day_of_month: 26, last_applied_month: "2026-06", created_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() }),
    rule("rec-norole", { amount: 8000, category: "구독", memo: "역할 빈 사람 구독", day_of_month: 14, user_id: "user-norole", last_applied_month: "2026-05", created_at: "2026-05-15T00:00:00.000Z" }),
    // 같은 날(3일) 다섯 건 — 이름표는 세 줄 + ‘외 2건’(재검토 N7).
    rule("rec-d3a", { amount: 1000, category: "구독", memo: "구독 하나", day_of_month: 3 }),
    rule("rec-d3b", { amount: 2000, category: "구독", memo: "구독 둘", day_of_month: 3 }),
    // 적용분 Codex 검토: 긴 이름은 이름표에 보이는 세 줄 안에 있어야 줄임을 확인할 수 있다(같은 상태끼리는 이름순이라 ‘아…’ 로 시작한 긴 이름은 ‘외 2건’ 에 들어가 단언이 늘 참이었다).
    rule("rec-d3c", { amount: 3000, category: "구독", memo: "구독 셋", day_of_month: 3 }),
    rule("rec-d3d", { amount: 4000, category: "구독", memo: "가족공유음악스트리밍정기구독", day_of_month: 3 }),
    rule("rec-d3e", { amount: 5000, category: "구독", memo: "구독 다섯", day_of_month: 3 }),
  );
  const tx = (id, date, amount, memo, category) => ({ id, household_id: HH, user_id: "user-bin", transaction_date: date, type: "expense", amount, category, memo, payment_method: "국민카드", source: "web", raw_text: `${memo} ${amount}` });
  fx.db.transactions.push(
    tx("tx-gym-5", "2026-05-03", 59000, "헬스장", "운동"), tx("tx-gym-6", "2026-06-03", 59000, "헬스장", "운동"), tx("tx-gym-7", "2026-07-03", 59000, "헬스장", "운동"),
    tx("tx-end-5", "2026-05-31", 33000, "적금 이체", "저축"), tx("tx-end-6", "2026-06-30", 33000, "적금 이체", "저축"),
  );
  const base = `/reserve-plans?household_id=${HH}&month=2026-07`;
  const get = async (path) => (await audit.page(fx, path)).html;

  // ── 기본 화면
  const html = await get(base);
  check("C 찾기 = 누른 때만(기본 화면에 후보 폼 없음·찾기 단추 있음)", !html.includes('action="/my/recurring/from-candidate"') && html.includes("rp2FindBtn") && html.includes("find=1#rp2Found"));
  check("B 수입 분류 추천 목록(rp2IncomeCategoryList)", html.includes('<datalist id="rp2IncomeCategoryList">') && html.includes('<option value="급여">'));
  check("E 같은 날 점 하나로(10일 = 3건)", /class="rp2Dot[^"]*is-many[^"]*"[^>]*--d:10;[^>]*data-count="3"/.test(html), (html.match(/rp2Dot[^>]*--d:10;[^>]*/) || [""])[0].slice(0, 200));
  const goneRow = rowOf(html, "rec-gone");
  check("D 자격 없는 지출자 = ‘건너뜀’", /rp2State is-skip">건너뜀/.test(goneRow), goneRow.match(/rp2State[^<]*/)?.[0]);
  const insight = between(html, 'class="rp2Insight"', "</section>");
  check("D 다음 기록 = 지정일 지난 ‘반영 대기’ 가 먼저·건너뜀(동생 용돈·역할 빈 사람) 제외", /다음 기록 · <b>반영 대기\(\d+일\)/.test(insight) && !insight.includes("동생 용돈") && !insight.includes("역할 빈 사람"), text(insight).slice(0, 160));
  check("D 비율 줄(수입 있음)", /등록한 정기 수입의 <b class="rp2Mk">\d+%<\/b>/.test(insight));
  // 디자인 시스템 2판(V22.9.149 적용 때 더함): 형광펜은 답 문장의 핵심 숫자 하나, 화면에 ISO 날짜 없음, 화면 전용 색은 공용 토큰에서.
  check("2판 형광펜 = 요약 안내에 한 번(비율 줄의 핵심 숫자)", (insight.match(/class="rp2Mk"/g) || []).length === 1);
  const visible = text(html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<script[\s\S]*?<\/script>/g, " "));
  // V22.9.151 계획·리포트 개편: 일정 카드가 줄 문법으로 바뀌어 ‘다음 납부일 8월 1일’ 은 줄의 읽기 글(aria-label)로, 보이는 날짜는 날짜 상자(‘8월’·‘1’)와 접힌 일정 칸 머리의 ‘가까운 일정’ 줄로 옮겼다 — 세 곳 모두 ‘M월 D일’ 꼴인지 본다.
  const schedLabels = [...between(html, '<ul class="rp2Rows rs2Rows">', "</ul>").matchAll(/<summary class="rp2Row" aria-label="([^"]*)"/g)].map((m) => m[1]);
  check("2판 날짜 = 일정 줄·가까운 일정에 ISO 날짜 없음(‘8월 1일’)", !/\d{4}-\d{2}-\d{2}/.test(visible)
    // V22.9.151 적용분 Codex 재검토(확인 필요): 준비 알림 창 안의 줄은 단추 이름의 남은 날 뒤에 ‘· 준비 알림’(수입은 ‘· 입금 예정’)이 붙는다 — 어느 줄에 붙는지는 새 검사 8부가 본다.
    && schedLabels.length > 0 && schedLabels.every((label) => /^다음 (?:납부|입금)일 \d{1,2}월 \d{1,2}일 .+ (?:\d[\d,]*일 남음|오늘)(?: · (?:준비 알림|입금 예정))? · 눌러서 고치기$/.test(label))
    && /<span class="rp2Day rs2Day[^"]*"><small>\d{1,2}월<\/small><b>\d{1,2}<\/b><\/span>/.test(html)
    && /가까운 일정 · .+? \d{1,2}월 \d{1,2}일\((?:\d[\d,]*일 남음|오늘)\)/.test(visible), (visible.match(/\d{4}-\d{2}-\d{2}/) || [""])[0] || schedLabels.join(" | ").slice(0, 200));
  // 화면 CSS 는 1년 캐시 자산(/assets/recurring-vNNNNNN.css)으로 내려간다 — 화면은 그 링크 하나만 싣는다.
  const cssHref = (html.match(/<link rel="stylesheet" href="(\/assets\/recurring-v\d+\.css)"\/>/) || [])[1] || "";
  const cssRes = cssHref ? await audit.page(fx, cssHref) : { status: 0, html: "" };
  check("CSS 자산 = 화면 HTML 에 정기 화면 CSS 없음·링크 하나·200", cssHref && cssRes.status === 200 && !html.includes(".rp2{--rp-in:") && (html.match(/\/assets\/recurring-v\d+\.css/g) || []).length === 1, cssHref);
  const css = cssRes.html;
  check("2판 색 = 화면 전용 파랑·초록 고정값 없음(공용 토큰·color-mix)", css.includes("--rp-in:var(--pos,") && !/rgba\((?:49,130,246|96,165,250|16,185,129|74,222,128|78,150,250|29,78,216)/.test(css) && !/#(?:dbeafe|93c5fd|a7f3d0|4ade80)\b(?!\))/.test(css.replace(/var\(--[a-z0-9-]+,#[0-9a-f]+\)/g, "")) && !/font-size:10px/.test(css));
  // 적용분 Codex 검토 #2·#3·#12(추적표 V149:F-20·F-21·F-24) — 자산 해시 고정만으로는 뜻이 지켜지지 않는다(다음 고침이 해시를 다시 적으면 그만). 뜻을 직접 본다.
  // 글자·아이콘·선의 색은 accent(어두운 테마에서 밝은 값)다. action 은 어두운 테마에서 어두운 파랑이라 칩 바탕 위 글자가 1.6~3.0:1 이었다 — 채운 바탕·막대·체크 상자(accent-color)만 action.
  const actionText = css.match(/(?<![-\w])color:var\(--ab12-action[^;}]*/g) || [];
  check("대비 = 글자·아이콘·선 색에 action 없음(accent)", actionText.length === 0 && /\.rp2State\.is-today\{[^}]*color:var\(--ab12-accent/.test(css) && /\.rp2NewTag\{[^}]*color:var\(--ab12-accent/.test(css), actionText.slice(0, 3).join(" | "));
  // 밝은 테마의 수입 금액(초록) 위 형광펜은 accent 10%(24% 였을 때 3.55~3.77:1), 어두운 테마는 30% 그대로.
  check("대비 = 방금 추가한 수입 금액의 형광펜 밝은 10%·어두운 30%", css.includes(".rp2Item.is-new .rp2Amt.is-in{--rp-mark:color-mix(in srgb,var(--ab12-accent,#1d4ed8) 10%,transparent)}") && css.includes('[data-ab-resolved-theme="dark"] .rp2Item.is-new .rp2Amt.is-in{--rp-mark:color-mix(in srgb,var(--ab12-accent,#93c5fd) 30%,transparent)}'));
  // 셸의 `body.abV22812Shell :is(input,select,textarea){border-color:var(--ab12-line)!important}` 를 이기려면 화면의 초점 테두리에도 !important 가 있어야 한다.
  check("입력 초점 테두리 = accent + !important(셸 규칙에 덮이지 않음)", /\.rp2Field input:focus,\.rp2Field select:focus\{[^}]*border-color:var\(--ab12-accent[^;}]*\)!important/.test(css), (css.match(/\.rp2Field input:focus[^}]*\}/) || [""])[0]);
  // CSS 를 받지 못해도 흐름 눈금 숫자가 ‘1102031’ 로 붙어 읽히지 않게 눈금 사이에 빈칸.
  // text() 는 태그 자리에 빈칸을 넣으므로 쓰지 않는다 — 브라우저가 CSS 없이 읽는 글(태그만 뗀 글)을 본다.
  const ticks = between(html, '<span class="rp2RailTicks">', "</span>").replace(/<[^>]+>/g, "");
  check("눈금 = 숫자 사이 빈칸(CSS 없이 ‘1 10 20 31’)", ticks === "1 10 20 31", JSON.stringify(ticks));
  check("F 이름 빈 옛 항목 = 분류로 부름", rowOf(html, "rec-noname").includes("<b>통신비</b>"));
  const goneForm = between(goneRow, "<form", "</form>");
  check("B 원래 지출자 자격 없음 → 지출자 칸 필수·안내·‘더 정하기’ 펼침", /<select name="user_id" required>/.test(goneForm) && goneForm.includes("더 기록할 수 없어요") && /<details class="rp2More" open>/.test(goneForm));
  const sameForm = between(rowOf(html, "rec-same1"), "<form", "</form>");
  check("B 고치기 = 원래 지출자 그대로(user-wifi 선택됨)", /<option value="user-wifi"[^>]*selected/.test(sameForm), (sameForm.match(/<select name="user_id"[^]*?<\/select>/) || [""])[0].slice(0, 300));
  check("B 고치기 미리보기 = 저장된 금액으로(쉼표 글 NaN 아님)", sameForm.includes("매달 10일에 ‘음악’ 9,900원을 지출로 기록해요."));
  const offRow = rowOf(html, "rec-off");
  check("A/B 꺼 둔 항목 고치기 = ‘다시 켜기’ 칸", offRow.includes('name="reactivate" value="1"') && offRow.includes("계속 꺼 둡니다"));
  check("H 결과 없으면 rp2Feedback 없음", !html.includes('class="rp2Feedback"'));
  // V22.9.151 계획·리포트 개편: 일정 칸 안의 옛 절(고정 제목 <h2>다가오는 납부·입금</h2> + 지표 칸)은 접힌 일정 칸 머리의 제목 ‘납부·입금 일정’ 과 요약 줄(dl.rs2Sum)로 바뀌었다 — 제목과 지표 세 칸의 이름을 고정으로 본다.
  const sumStrip = between(html, '<dl class="rs2Sum">', "</dl>");
  check("검사 고정 제목 ‘납부·입금 일정’·요약 세 칸 그대로(옛 h2 없음)", between(html, 'id="schedule"', "</summary>").includes("<summary><span><b>납부·입금 일정</b>")
    && ["이번 달 납부 일정", "월 준비 권장액", "준비 알림"].every((name) => sumStrip.includes(`<dt>${name}</dt>`))
    && !html.includes("<h2>다가오는 납부·입금</h2>") && !html.includes("<h2>다가오는 일정</h2>"), sumStrip.slice(0, 200));

  // ── 재검토 #1·#8·N3: 저장된 역할이 빈 사람은 예약 실행처럼 자격 없음
  const noroleRow = rowOf(html, "rec-norole");
  check("R#1 역할 빈 지출자 = ‘건너뜀’(이번 달)", stateIn(html, "rec-norole") === "skip 건너뜀", stateIn(html, "rec-norole"));
  check("R#1 역할 빈 지출자 규칙 고치기 = 다시 고르라는 안내", between(noroleRow, "<form", "</form>").includes("더 기록할 수 없어요"));
  const addForm = between(html, 'id="add-recurring"', "</section>");
  check("R#1 새 항목 지출자 후보에 역할 빈 사람 없음", !addForm.includes('value="user-norole"') && !goneForm.includes('value="user-norole"'), (addForm.match(/<select name="user_id"[^]*?<\/select>/) || ["(칸 없음)"])[0].slice(0, 300));
  check("R#12 앞날 시각의 added 는 무시", !(await get(`${base}&msg=recurring_saved&added=rec-future`)).includes('<span class="rp2NewTag">'));

  // ── 재검토 #6: 31일 규칙도 그달 날짜를 함께
  const railLabel = between(html, 'class="rp2Rail"', ">");
  check("R#6 31일 규칙(7월) = ‘31일(말일)’ 이름표·읽기 글", tipOf(html, 31).startsWith("31일(말일)") && railLabel.includes("31일(말일) 말일 적금"), `${JSON.stringify(tipOf(html, 31))} · ${railLabel.slice(0, 80)}`);
  check("R#6 목록 줄 읽기 글 = ‘31일(말일) 말일 적금’", /aria-label="31일\(말일\) 말일 적금/.test(rowOf(html, "rec-day31")));

  // ── 재검토 N7: 같은 날 다섯 건 = 세 줄 + 외 2건, 긴 이름 줄임
  const tip3 = tipOf(html, 3);
  const tipLines = tip3.split("\n");
  check("N7 이름표 = 날·건수 + 세 줄 + ‘외 2건’", tipLines.length === 5 && tipLines[0] === "3일 · 5건" && tipLines[4] === "외 2건", JSON.stringify(tip3));
  const tip3All = (html.match(/--d:3;[^>]*data-tip="[^"]*"/) || [""])[0];
  check("N7 긴 이름은 줄임(12자 넘음 → 11자 + …)", !tip3All.includes("가족공유음악스트리밍정기구독") && tipLines.slice(1, 4).some((line) => line.startsWith("가족공유음악스트리밍정… 4,000원 · ")), JSON.stringify(tip3));

  // ── 찾기(find=1)
  const found = await get(`${base}&find=1`);
  const foundCard = between(found, 'id="rp2Found"', "</section>");
  check("C find=1 → 후보 폼", foundCard.includes('action="/my/recurring/from-candidate"'), text(foundCard).slice(0, 200));
  const days = [...foundCard.matchAll(/name="day_of_month" value="(\d+)"/g)].map((m) => Number(m[1]));
  check("C 후보 지정일 28 상한 없음(31·30 그대로)", !days.some((d) => d === 28) && days.length > 0, `지정일 ${days.join(",")}`);
  // 적용분 Codex 검토: 후보마다 이름과 지정일을 짝지어 본다 — 말일 후보(5월 31일·6월 30일 → 31일)가 빠지거나 29일로 바뀌어도 위 단언은 통과했다.
  const pairs = [...foundCard.matchAll(/<form\b[^>]*action="\/my\/recurring\/from-candidate"[^>]*>([\s\S]*?)<\/form>/g)]
    .map((m) => `${(m[1].match(/name="memo" value="([^"]*)"/) || [])[1]}=${(m[1].match(/name="day_of_month" value="(\d+)"/) || [])[1]}`).sort();
  check("C 후보 = 헬스장 3일·적금 이체 31일(말일)", pairs.join(" · ") === "적금 이체=31 · 헬스장=3", pairs.join(" · "));
  check("P3 문구 = ‘두 달 이상’(판정 months.size ≥ 2)", foundCard.includes("두 달 이상") && !found.includes("두 달 넘게") && !html.includes("두 달 넘게"));
  // 지난 기록 읽기 실패 → 다시 찾기 링크가 주소를 바꾼다(N2)
  const failFind = (n) => audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/transactions") && url.searchParams.get("type") === "eq.expense" && url.searchParams.getAll("transaction_date").some((v) => v.startsWith("gte.2026-05")) && n-- > 0 ? new Response(JSON.stringify({ message: "down" }), { status: 503, headers: { "content-type": "application/json" } }) : null));
  let restore = failFind(1);
  const failed = await get(`${base}&find=1`);
  restore();
  const retry1 = (between(failed, 'id="rp2Found"', "</section>").match(/href="([^"]*)"[^>]*>다시 찾아보기/) || [])[1] || "";
  check("N2 읽기 실패 → ‘다시 찾아보기’ 주소에 retry=1(지금 주소와 다름)", retry1.includes("find=1") && retry1.includes("retry=1") && retry1.endsWith("#rp2Found"), retry1);
  restore = failFind(1);
  const failed2 = await get(`${base}&find=1&retry=1`);
  restore();
  const retry2 = (between(failed2, 'id="rp2Found"', "</section>").match(/href="([^"]*)"[^>]*>다시 찾아보기/) || [])[1] || "";
  check("N2 또 실패 → retry=2", retry2.includes("retry=2"), retry2);
  const retried = await get(`${base}&find=1&retry=2`);
  check("N2 다시 찾기(읽기 성공) → 후보 폼", between(retried, 'id="rp2Found"', "</section>").includes('action="/my/recurring/from-candidate"'));

  // ── 지난달: 4월(규칙 대부분은 6월에 만듦, rec-off 는 4월에 만들었지만 4월 기록 없음·지금 꺼짐)
  const apr = await get(`/reserve-plans?household_id=${HH}&month=2026-04`);
  const aprHero = between(apr, "data-rp2-hero", "</section>");
  check("D 지난달: 그 뒤에 만든 규칙은 요약·막대에서 뺌(4월)", !aprHero.includes("rp2Dot") && /그 뒤에 넣은 항목 \d+건/.test(aprHero), text(aprHero).slice(0, 200));
  check("D 지난달 목록: ‘그 뒤에 추가’", stateIn(apr, "rec-phone") === "none 그 뒤에 추가", stateIn(apr, "rec-phone"));
  check("D 지난달 진행 글이 ‘기록 안 된 N건’ 으로 부풀지 않음", !/기록 안 된 \d+건/.test(aprHero));
  // 5월: rec-off 는 5월에 기록된 뒤 꺼 둠 → 5월 요약에 ‘기록됨’ 으로 센다(재검토 #7·N4). rec-norole 도 5월 기록.
  const may = await get(`/reserve-plans?household_id=${HH}&month=2026-05`);
  const mayHero = between(may, "data-rp2-hero", "</section>");
  check("R#7 지난달에 기록된 뒤 꺼 둔 규칙 = 그달 목록 ‘기록됨’", stateIn(may, "rec-off") === "done 기록됨", stateIn(may, "rec-off"));
  check("R#7 그달 요약·막대에도 셈(5월 고정지출 2건 모두 기록)", mayHero.includes('data-rp2-target="rp-rec-off"') && text(mayHero).includes("5월 고정지출 2건을 모두 기록했어요"), text(mayHero).slice(0, 220));
  // 6월: rec-norole 은 6월 기록 없음 — 지난달에는 지금 자격을 묻지 않으므로 ‘기록 안 됨’(건너뜀 아님)
  const jun = await get(`/reserve-plans?household_id=${HH}&month=2026-06`);
  check("R#7·N4 지난달에는 지금 자격을 묻지 않음(역할 빈 지출자 = ‘기록 안 됨’)", stateIn(jun, "rec-norole") === "miss 기록 안 됨", stateIn(jun, "rec-norole"));
  check("R#7 6월 꺼 둔 rec-off(6월 기록 없음) = 꺼짐·요약에 없음", stateIn(jun, "rec-off") === "off 꺼짐" && !between(jun, "data-rp2-hero", "</section>").includes('data-rp2-target="rp-rec-off"'));
  check("R#6 31일 규칙(6월, 30일까지) = ‘30일(말일)’", /aria-label="30일\(말일\) 말일 적금/.test(rowOf(jun, "rec-day31")), (rowOf(jun, "rec-day31").match(/aria-label="[^"]*/) || [""])[0]);

  // ── 짧은 달(2027년 2월, 다음 달 이후) — 건너뛸 규칙은 ‘예정’ 에 넣지 않고 따로(재검토 N3)
  const feb = await get(`/reserve-plans?household_id=${HH}&month=2027-02`);
  check("E/F 2월: 30일 규칙 = 28일(말일)", /data-tip="28일\(말일\)/.test(feb) && /id="rp-rec-day30"[^]*?<b>말일<\/b>/.test(feb));
  const febProgress = text(between(feb, 'class="rp2Progress', "</div></div>"));
  check("N3 앞달 진행 글 = ‘C건 중 P건 예정’ + 건너뛸 2건 따로", /지출 (\d+)건 중 (\d+)건 예정 · 그달 지정일마다 기록돼요 · 2건은 지출자 확인이 필요해 기록되지 않아요/.test(febProgress), febProgress.slice(0, 200));
  const fp = febProgress.match(/지출 (\d+)건 중 (\d+)건 예정/);
  check("N3 예정 건수 = 전체 − 건너뜀", fp && Number(fp[1]) - Number(fp[2]) === 2, fp ? fp[0] : febProgress.slice(0, 80));
  const julProgress = text(between(html, 'class="rp2Progress', "</div></div>"));
  check("N3 이번 달 ‘남은’ 에서도 건너뜀을 뺌", /남은 \d+건 [\d,]+원 · 2건은 지출자 확인이 필요해 기록되지 않아요/.test(julProgress), julProgress.slice(0, 200));

  // ── 모두 조회 전용인 가계부(house-trip 에서 Bin 을 조회 전용으로) — 예전에는 거른 후보가 비어 모든 규칙이 ‘예정’(재검토 #8)
  const tripMember = fx.db.household_members.find((m) => m.household_id === "house-trip" && m.user_id === "user-bin");
  tripMember.role = "viewer";
  fx.db.accountbook_recurring.push({ id: "rec-trip", household_id: "house-trip", type: "expense", amount: 50000, category: "기타", memo: "여행 적립", payment_method: "", day_of_month: 20, user_id: "user-bin", is_active: true, last_applied_month: "2026-06", created_at: old });
  const trip = await get(`/reserve-plans?household_id=house-trip&month=2026-07`);
  check("R#8 참여자가 모두 기록할 수 없으면 = ‘건너뜀’", stateIn(trip, "rec-trip") === "skip 건너뜀", stateIn(trip, "rec-trip") || text(trip).slice(0, 120));
  tripMember.role = "owner";

  // ── 방금 추가(added) 믿기
  const fake = await get(`${base}&msg=recurring_saved&added=rec-loan`);
  check("I 오래된 규칙의 added 는 무시", !fake.includes('<span class="rp2NewTag">') && !fake.includes('data-rp2-prev="') && !fake.includes("추가했어요 ·"));
  const bare = await get(`${base}&added=rec-new`);
  check("I 결과 코드 없는 added 는 무시", !bare.includes('<span class="rp2NewTag">') && !bare.includes('data-rp2-prev="'));
  const real = await get(`${base}&msg=recurring_saved&added=rec-new`);
  check("I/F 저장 결과 + 10분 안 → ‘방금 추가’ 글자·숫자 굴림 값", rowOf(real, "rec-new").includes('<span class="rp2NewTag">방금 추가</span>') && real.includes('data-rp2-prev="') && real.includes("방금 추가 · 25일"));
  const other = await get(`${base}&msg=recurring_saved_other_recorded&added=rec-new`);
  check("A 다른 참여자 기록 경고가 ‘추가했어요’ 아래에 남음", other.includes("rp2ToastNote") && other.includes("다른 참여자 이름으로 있어"));

  // ── 결과 안내 자리
  const sched = await get(`${base}&msg=reserve_saved`);
  const schedBody = between(sched, 'class="rp2SchedBody"', "</details>");
  check("H 일정 결과 = 일정 칸 안(data-rp2-sched-result)·위에는 없음", schedBody.includes("data-rp2-sched-result") && sched.indexOf('class="rp2Feedback"') > sched.indexOf("rp2SchedBody"));
  const saved = await get(`${base}&msg=recurring_saved`);
  // V22.9.151 계획·리포트 개편: 화면 제목(h1)이 옛 머리 칸(section.rp2Head)에서 새 머리줄(header.rp2Top)로 옮겨 — 결과 안내가 그 머리줄보다 위인지 본다.
  const topAt = saved.indexOf('<header class="k2 pl2Top rp2Top">');
  check("H 정기 결과 = 위·감싸짐(공용 옮기기가 못 찾음)", saved.indexOf('class="rp2Feedback"') > -1 && topAt > -1 && saved.indexOf('class="rp2Feedback"') < topAt &&!/<main[^>]*>(?:<script>[^]*?<\/script>)?[^]*?<div class="ok/.test(saved.slice(0, saved.indexOf("rp2Feedback"))));
  // 재검토 #14: 일정 고치기를 금액 0 으로 → 처리기 문장 오류 → 일정 칸이 펼쳐지고 그 안에 뜬다
  const zero = await audit.post(fx, "/admin/reserve-plan/update", { household_id: HH, month: "2026-07", id: "reserve-1", name: "자동차보험", amount: "0", type: "expense", recurrence: "annual", due_month_1: "8", due_day: "1" });
  check("R#14 일정 고치기 금액 0 → ‘이름과 금액을 입력해주세요.’", zero.decoded.includes("err=이름과 금액을 입력해주세요."), zero.decoded);
  const zeroPage = await get(zero.location.replace(/^https?:\/\/[^/]+/, ""));
  check("R#14 그 오류 = 일정 칸 펼침·칸 안", /<details class="rp2Card rp2Sched rp2Lit" id="schedule" open>/.test(zeroPage) && between(zeroPage, 'class="rp2SchedBody"', "</details>").includes("일정 이름과 금액(1원부터 20억원까지)을 넣어 주세요."), text(zeroPage.slice(zeroPage.indexOf('id="schedule"'), zeroPage.indexOf('id="schedule"') + 300)));

  // ── 저장 처리기
  const form = (values) => ({ household_id: HH, month: "2026-07", type: "expense", day_of_month: "5", category: "", payment_method: "", ...values });
  const blank = await audit.post(fx, "/admin/recurring/save", form({ memo: "   ", amount: "10000" }));
  check("A 빈칸만 든 이름 = recurring_missing", blank.decoded.includes("err=recurring_missing"), blank.decoded);
  const longPay = "아주긴결제수단이름".repeat(6).slice(0, 60);
  const saveLong = await audit.post(fx, "/admin/recurring/save", form({ memo: "  긴 결제 시험  ", amount: "11,000", payment_method: longPay, category: "   " }));
  const longRow = fx.db.accountbook_recurring.find((r) => r.memo === "긴 결제 시험");
  check("A 이름 앞뒤 빈칸 뗌·결제수단 60자 그대로·빈 분류 = 기타", Boolean(longRow) && longRow.payment_method === longPay && longRow.category === "기타", `${saveLong.decoded} · ${longRow ? `${longRow.payment_method.length}자 ${longRow.category}` : "행 없음"}`);
  check("A 새 항목 저장 → added + 그 줄 주소", /msg=recurring_saved&added=[^#&]+#rp-/.test(saveLong.decoded), saveLong.decoded);
  const keepOff = await audit.post(fx, "/admin/recurring/save", form({ id: "rec-off", rev: recurringRuleRevV229159(fx.db.accountbook_recurring.find((r) => r.id === "rec-off")), memo: "꺼 둔 구독 이름 고침", amount: "15000", day_of_month: "20", user_id: "user-bin" }));
  const offAfter = fx.db.accountbook_recurring.find((r) => r.id === "rec-off");
  check("A 꺼 둔 항목 고치기 = 꺼진 채", offAfter && offAfter.memo === "꺼 둔 구독 이름 고침" && (offAfter.is_active === false || String(offAfter.is_active) === "false"), `${keepOff.decoded} · is_active=${offAfter?.is_active}`);
  const turnOn = await audit.post(fx, "/admin/recurring/save", form({ id: "rec-off", rev: recurringRuleRevV229159(fx.db.accountbook_recurring.find((r) => r.id === "rec-off")), memo: "꺼 둔 구독 이름 고침", amount: "15000", day_of_month: "20", user_id: "user-bin", reactivate: "1" }));
  const onAfter = fx.db.accountbook_recurring.find((r) => r.id === "rec-off");
  check("A ‘다시 켜기’ = 켜짐", onAfter && onAfter.is_active === true, `${turnOn.decoded} · is_active=${onAfter?.is_active}`);
  const otherRec = await audit.post(fx, "/admin/recurring/save", form({ memo: "주말 장보기", amount: "148000", day_of_month: "4" }));
  check("A 다른 참여자가 같은 기록 → recurring_saved_other_recorded", otherRec.decoded.includes("msg=recurring_saved_other_recorded"), otherRec.decoded);
  // 재검토 #9·N5: 같은 새 항목을 곧바로 또 보내면(넣지 않음) ‘다른 참여자 기록’ 안내를 붙이지 않는다
  const again = await audit.post(fx, "/admin/recurring/save", form({ memo: "주말 장보기", amount: "148000", day_of_month: "4" }));
  const weekend = fx.db.accountbook_recurring.filter((r) => r.memo === "주말 장보기");
  check("R#9·N5 두 번 보낸 같은 새 항목 = 한 줄만·안내는 recurring_saved", weekend.length === 1 && again.decoded.includes("msg=recurring_saved") && !again.decoded.includes("other_recorded"), `${again.decoded} · ${weekend.length}줄`);
  // 재검토 #1: 역할 빈 사람을 지출자로 보내면 저장이 거절(예약 실행과 같은 자격)
  const noroleSave = await audit.post(fx, "/admin/recurring/save", form({ memo: "역할 빈 사람 새 구독", amount: "6000", user_id: "user-norole" }));
  check("R#1 저장도 같은 자격 — 역할 빈 지출자 = recurring_spender_ineligible", noroleSave.decoded.includes("err=recurring_spender_ineligible") && !fx.db.accountbook_recurring.some((r) => r.memo === "역할 빈 사람 새 구독"), noroleSave.decoded);

  // ── 화면 스크립트·CSS(브라우저 동작은 찍기 단계에서 본다)
  check("N6 같은 이름 알림 = ‘같은 돈이면 … 그 항목을 고쳐 주세요’(‘둘 다 기록돼요’ 없음)", html.includes("같은 돈이면 새로 넣지 말고 목록에서 그 항목을 고쳐 주세요") && !html.includes("둘 다 매달 기록돼요"));
  check("P3 칩 분류 표식은 분류 칸을 직접 고치면 지움", html.includes("catEl.addEventListener('input',function(){delete f.dataset.chipCategory;})"));
  check("P3 가장 가까운 점 = 곧은 거리 24px(세로 0.6배 없음)", html.includes("dy=r.top+r.height/2-e.clientY,dd=Math.sqrt(dx*dx+dy*dy)") && !html.includes("e.clientY)*.6"));
  check("R#3 가리기 중 막대 움직임 없음(CSS)·이름표 금액 가림", (await assetCssOf(fx, html)).includes("html[data-ab-hide-amounts] .rp2Bar i{animation:none;transition:none}") && html.includes("tip.textContent=hideWon("));
  check("N1 금액 상한 = 저장 처리와 같은 20억", html.includes("var MAXW=2000000000;") && html.includes("금액은 20억원까지 넣을 수 있어요."));

  // ── 지난 기록이 상한(6,000건)을 채우면 알린다(P3) — 마지막에(다른 화면 셈을 바꾸지 않게)
  for (let i = 0; i < 6000; i += 1) fx.db.transactions.push(tx(`tx-bulk-${i}`, `2026-07-${String(1 + (i % 15)).padStart(2, "0")}`, 1000 + i, `잡비 ${i}`, "기타"));
  const capped = await get(`${base}&find=1`);
  check("P3 6,000건을 채우면 ‘가장 최근 6,000건까지만’ 안내", text(between(capped, 'id="rp2Found"', "</section>")).includes("가장 최근 6,000건까지만 살폈어요"), text(between(capped, 'id="rp2Found"', "</section>")).slice(0, 200));
}));


// ── 2부: 금액 판정 대조(V149 Codex 재검토 뒤 규칙)
//   ① 화면이 값을 보이면(ok) 서버도 그 글을 같은 값으로 받아 저장한다.  ② 화면이 막으면(bad) 서버도 그 글을 거절한다(NaN·0·20억 넘음).
//   ③ 그 밖(중립 — ‘저장할 때 숫자로 읽어 확인해요’)은 서버가 받든 거절하든 맞다. 몇 개인지만 센다.
const load = (p) => import(pathToFileURL(join(TREE, p)).href);
const { createBudgetPlanContract } = await load("src/modules/domain/budget-plan-contract.js");
const { normalizeText } = await load("src/modules/nlu/amount-parser.js");
const { moneyTokenSpans } = await load("src/modules/client/shared-input-parsers.js");
const { MAX_TRANSACTION_AMOUNT } = await load("src/modules/admin/transactions-households.js");
check("2부 서버 상한을 읽었다(20억)", MAX_TRANSACTION_AMOUNT === 2_000_000_000, String(MAX_TRANSACTION_AMOUNT));
const contract = createBudgetPlanContract(normalizeText, moneyTokenSpans);
// /admin/recurring/save 와 같은 순서: amount = max(0, round(parse(글 || 0))) → !amount·NaN 이면 recurring_amount_invalid → 20억 넘으면 amount_too_large.
const serverAccepts = (v) => {
  const amount = Math.max(0, Math.round(contract.parseAmount(v || 0)));
  if (!amount || !Number.isFinite(amount)) return null;
  if (amount > MAX_TRANSACTION_AMOUNT) return null;
  return amount;
};
let pageHtml = "";
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => { pageHtml = (await audit.page(fx, `/reserve-plans?household_id=${HH}&month=2026-07`)).html; }));
const pick = (name) => {
  const at = pageHtml.indexOf(`function ${name}(`);
  if (at < 0) throw new Error(`화면 스크립트에 ${name} 없음`);
  return pageHtml.slice(at, pageHtml.indexOf("\n", at));
};
const maxLine = pageHtml.match(/var MAXW=\d+;/)?.[0] || "";
check("2부 화면 상한(MAXW) = 서버 상한", maxLine && Number(maxLine.match(/\d+/)[0]) === MAX_TRANSACTION_AMOUNT, maxLine);
const client = new Function(`${maxLine}\n${pick("won")}\n${pick("judge")}\nreturn { won, judge };`)();
const nums = ["0", "1", "5", "9", "10", "12", "18", "99", "100", "1000", "9999", "10000", "12345", "180000", "007", "2000000000", "2000000001", "1999999999", "99999999999999999999"];
const samples = new Set();
for (const a of nums) {
  for (const pre of ["", " ", "₩", "₩ ", "￦"]) for (const post of ["", "원", " 원", " ", "\t"]) samples.add(`${pre}${a}${post}`);
  for (const u of ["만", "천", "억", "백", "십"]) for (const post of ["", "원", " 원"]) { samples.add(`${a}${u}${post}`); samples.add(`${a} ${u}${post}`); }
  for (const b of nums) { samples.add(`${a}만${b}`); samples.add(`${a}만 ${b}원`); samples.add(`${a}만${b}천`); samples.add(`${a}만 ${b}천원`); samples.add(`${a} ${b}`); samples.add(`${a},${b}`); }
  for (let d = 0; d <= 9; d += 1) for (const sp of ["", " ", "  ", "\t"]) for (const post of ["", "원", " 원", "천"]) samples.add(`${a}만${sp}${d}${post}`);
}
const words = ["일", "이", "삼", "사", "오", "육", "칠", "팔", "구", "십", "백", "천", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열", "스무", "서른", "십오", "이십", "삼만오천"];
for (const w of words) for (const u of ["", "만", "천", "백", "만원", "천원", "백만원", "억"]) { samples.add(`${w}${u}`); samples.add(`${w} ${u}`); samples.add(`약 ${w}${u}`); }
for (const extra of ["1,000", "10,000", "100,000", "1,000,000", "1,00", "12,3456", "1,000원", "₩1,000,000원", "18.5만", "십만", "만원", "천원", "1억 2천만", "-5000", "+5000", "5000won", "abc", "１８００００", "18만천", "만5천", "", "  ",
  "두만원", "다섯만원", "두 만원", "이만원", "한만원", "열만원", "스무만원", "만원원", "원원", "만만", "2,000,000,000", "2,000,000,001", "20억", "21억", "20억1", "약 2만원", "2만원쯤", "18만5", "18만5원", "18 만5", "1억5천", "1억 5천만",
  "1,000만", "1000만", "1,000만원", "삼만오천원", "3만오천원", "0만", "0만원", "00", "0원", "₩0", "9".repeat(300), "1".repeat(20), "18 0000", "1,8000", "18만5000원", "18만 5000", "180000원원", "1.5", "1e5", "0x10", "18만-5", "만 5"]) samples.add(extra);
// 적용분 Codex 검토: 길지만 값이 작은 수 — 서버는 앞뒤 빈칸을 뗀 글이 256자를 넘으면 숫자로 읽지 않는다(경계 256·257자). 예전 표본의 긴 수는 큰 값뿐이라
// ‘0’ 256개 + ‘1’ 을 화면이 1원으로 보이고 서버는 거절하는 어긋남을 놓쳤다.
for (const len of [255, 256, 257, 300]) for (const tail of ["1", "5000"]) {
  const body = "0".repeat(len - tail.length) + tail;
  for (const v of [body, ` ${body} `, `${body}원`, `₩${body}`]) samples.add(v);
}
// 무작위 글: 숫자·빈칸·쉼표·₩·원·단위·한글 수 글자를 섞어 1~8자.
const alphabet = ["0", "1", "2", "5", "9", " ", ",", "₩", "원", "만", "천", "억", "백", "십", ".", "-", "두", "다섯", "오", "약", "\t"];
let seed = 20261130 >>> 0;
// mulberry32 — 늘 같은 순서의 무작위 수(다시 돌려도 같은 글).
const rand = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
for (let i = 0; i < 40000; i += 1) {
  const len = 1 + Math.floor(rand() * 8);
  let s = "";
  for (let k = 0; k < len; k += 1) s += alphabet[Math.floor(rand() * alphabet.length)];
  samples.add(s);
}

let checked = 0;
let shown = 0;
let blocked = 0;
let neutralAccepted = 0;
let neutralRejected = 0;
const problems = [];
for (const v of samples) {
  const j = client.judge(v);
  const s = serverAccepts(v);
  checked += 1;
  if (j.ok) {
    shown += 1;
    if (s !== j.n) problems.push(`화면 ${j.n} 을 보임 · 서버 ${s === null ? "거절" : s} : ${JSON.stringify(v)}`);
  } else if (j.bad) {
    blocked += 1;
    if (s !== null) problems.push(`화면이 막음(${j.why}) · 서버는 ${s} 로 받음 : ${JSON.stringify(v)}`);
  } else if (j.raw) {
    if (s === null) neutralRejected += 1; else neutralAccepted += 1;
  }
}
const must = [["두만원", "neutral"], ["다섯만원", "neutral"], ["18만5", 185000], ["2000000001", "bad"], ["2,000,000,001", "bad"], ["2000000000", 2000000000], ["0", "bad"], ["18 0000", "bad"], ["1,8000", "bad"], ["-5000", "bad"], ["18만5원", "neutral"], ["0".repeat(255) + "1", 1], ["0".repeat(256) + "1", "bad"]];
for (const [v, want] of must) {
  const j = client.judge(v);
  const got = j.ok ? j.n : j.bad ? "bad" : "neutral";
  if (got !== want) problems.push(`꼭 맞아야 할 글 ${JSON.stringify(v)}: 화면 ${got} ≠ 기대 ${want}`);
}
check(`2부 금액 판정 ${checked}개(값을 보임 ${shown} · 막음 ${blocked} · 중립 ${neutralAccepted + neutralRejected}) — 화면과 서버가 어긋남 0`, checked >= 30000 && shown > 1000 && blocked > 5000 && problems.length === 0, problems.slice(0, 5).join(" | "));

const failed = results.filter((r) => !r.ok);
for (const r of failed) console.log(`실패 · ${r.name}${r.detail ? `\n      ${r.detail}` : ""}`);
assert.equal(failed.length, 0, `V22.9.149 정기 수입·지출 화면 검사 실패 ${failed.length}건 / ${results.length}`);
console.log(`V22.9.149 정기 수입·지출 화면 검사 통과 (${results.length} checks)`);
