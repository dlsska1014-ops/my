// @build:imports-start
import { abEditOriginalFields } from "../admin/transactions-households.js";
import { memberNameMap, renderSpenderOptions } from "../data/households-members-rows.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { homeUpcomingOut } from "../domain/spending-outlook.js";
import { homeV2RowSourceV229150, homeV2RowTitleV229150 } from "./home-v2-render-v229150.js";
import { memeCollectionFor } from "../features/meme-cards.js";
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENTS } from "../admin/dashboard-fragments.js";
import { mergedOptions } from "../kakao/reply-texts.js";
import { addDays, currentMonthKst, formatDate, nowKstDate } from "../nlu/date-payment.js";
import { calculateStats, escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

function memeHash(input = "") {
  let h = 0;
  const text = String(input || "");
  for (let i = 0; i < text.length; i++) h = ((h << 5) - h + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function memePick(list = [], seed = 0) {
  if (!list.length) return "";
  return list[Math.abs(seed) % list.length];
}

function memeTpl(text = "", vars = {}) {
  return String(text).replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""));
}

function memeAmountByRegex(rows = [], regex) {
  return rows.filter((r) => r.type !== "income" && regex.test(`${r.category || ""} ${r.memo || ""}`)).reduce((a, r) => a + Number(r.amount || 0), 0);
}

function memeCountByRegex(rows = [], regex) {
  return rows.filter((r) => r.type !== "income" && regex.test(`${r.category || ""} ${r.memo || ""}`)).length;
}

function longestNoSpendStreak(rows = [], month = currentMonthKst()) {
  const expenseDays = new Set(rows.filter((r) => r.type !== "income" && String(r.transaction_date || "").slice(0, 7) === month).map((r) => String(r.transaction_date || "")));
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return 0;
  // V22.9.37 감사 SIM-18: 이번 달은 오늘까지, 지난 달은 월 전체, 앞으로 올 달은 세지 않는다(U01 과 같은 규칙).
  // 예전에는 아직 오지 않은 날을 무지출로 세어 달 중순에 "최장 무지출 22일" 같은 숫자가 나왔다.
  const todayStr = formatDate(nowKstDate());
  const thisMonth = todayStr.slice(0, 7);
  if (month > thisMonth) return 0;
  const monthLastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastDay = month === thisMonth ? Math.min(monthLastDay, Number(todayStr.slice(8, 10))) : monthLastDay;
  let best = 0, cur = 0;
  for (let d = 1; d <= lastDay; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    if (expenseDays.has(key)) cur = 0;
    else { cur += 1; if (cur > best) best = cur; }
  }
  return best;
}

function makeMemeCard(def = {}, vars = {}, base = {}) {
  const seed = memeHash(`${base.month || ''}|${base.expense || 0}|${base.topCategory || ''}|${def.id || ''}|${vars.seed || ''}`);
  return {
    id: def.id || `card-${seed}`,
    rarity: def.rarity || 'R',
    level: def.level || '밈',
    theme: def.theme || 'chaos',
    emoji: def.emoji || '😶',
    title: memeTpl(memePick(def.titles || ['오늘의 소비몬'], seed), vars),
    line: memeTpl(memePick(def.lines || ['지갑이 상황을 지켜보고 있습니다.'], seed + 7), vars),
    subtitle: memeTpl(memePick(def.subtitles || ['소비몬 자동 판정'], seed + 13), vars),
    shareTag: def.shareTag || '#소비몬 #가계부밈',
    ...base,
  };
}

function memeCardFor({ rows = [], stats = calculateStats([]), budget = null, month = currentMonthKst() }) {
  const cards = memeCollectionFor(rows, stats, budget, month);
  return cards[0] || { id: 'default', rarity: 'N', level: '평온', title: '오늘의 소비몬', line: '지갑이 아직 숨을 쉽니다.', emoji: '😌', expense: 0, balance: 0, topCategory: '기타', month };
}

// V22.8.86 통합 작업지시서 4.5(지연 로드 계약).
// 수정 폼은 행마다 1,356 B 이고 홈에 10행이 붙어 13.2 KiB 를 차지했다. 열어 보지도 않는
// 폼을 첫 응답에 실어 보내던 셈이라, 초기 HTML 에서 빼고 <details> 를 열 때 받는다.
// 폼 마크업 자체는 한 곳(renderV8TxEditForm)에만 두고 카드·조각·전체 화면이 모두
// 그것을 쓴다 — 삭제 버튼이 소유 폼 안에 있어야 한다는 V22.8.66 의 계약이 세 갈래로
// 갈라지면 다시 깨진다.
function txEditPath(id = "", returnTo = "") {
  const params = new URLSearchParams({ id: String(id || "") });
  const back = String(returnTo || "");
  if (back) params.set("return_to", back);
  return `/transactions/edit?${params.toString()}`;
}

// V22.9.79 V44 F-3: 수정 폼의 분류·결제수단 칸은 홈 빠른 입력과 같은 제안 목록(#categoryList·#paymentList)을 가리킨다.
// 홈 안에서 열리는 폼 조각은 홈이 이미 그려 둔 목록을 쓴다(홈에 같은 id 가 겹치지 않도록 조각에는 목록을 싣지 않는다).
// 홈 밖의 온전한 수정 화면(전체 화면·충돌 안내)은 이 도우미로 목록을 직접 붙인다. 새 조회 없이 기본 목록과 그 기록의 현재 값만 쓴다.
function renderTxEditSuggestionLists(t = {}) {
  const options = (list) => list.map((value) => `<option value="${escapeHtml(value)}"></option>`).join("");
  return `<datalist id="categoryList">${options(mergedOptions(DEFAULT_CATEGORIES, [t.category]))}</datalist><datalist id="paymentList">${options(mergedOptions(DEFAULT_PAYMENTS, [t.payment_method]))}</datalist>`;
}

// V22.9.90(사용자 피드백 2026-10-30): restorableDelete 는 지운 뒤 홈 알림에 ‘되돌리기’가 따라오는 화면(로그인 사용자, 관리자 세션 아님)이다.
// 그때만 삭제 단추에 data-ab-delete-restorable 을 달고, 삭제 스크립트(lucian-b-mains.js)는 그 단추만 묻지 않고 바로 지운다. onclick 확인은 그대로 둔다.
function renderV8TxEditForm(t = {}, currentPath = "", members = [], canEditSpender = false, { restorableDelete = false } = {}) {
  const memo = t.memo || t.raw_text || "-";
  const spenderLabel = t.type === "income" ? "수입자" : "지출자";
  const names = memberNameMap(members);
  const spenderName = t.user_id ? (names[String(t.user_id)] || "이전 참여자") : "미지정";
  const spenderEditor = canEditSpender
    ? `<label class="v8-edit-field"><span>${spenderLabel}</span><select name="user_id" required>${renderSpenderOptions(members, String(t.user_id || ""), `${spenderLabel} 선택`)}</select></label>`
    : `<div class="v8-spender-readonly"><span>${spenderLabel}</span><b>${escapeHtml(spenderName)}</b></div>`;
  return `<form class="v8-edit" method="post" action="/admin/update"><input type="hidden" name="id" value="${escapeHtml(t.id)}"/>${abEditOriginalFields(t)}<input type="hidden" name="return_to" value="${escapeHtml(currentPath)}"/><input type="hidden" name="month" value="${escapeHtml(String(t.transaction_date || "").slice(0, 7) || currentMonthKst())}"/><input type="hidden" name="household_id" value="${escapeHtml(t.household_id || "")}"/><select name="type" aria-label="기록 구분"><option value="expense"${t.type !== "income" ? " selected" : ""}>지출</option><option value="income"${t.type === "income" ? " selected" : ""}>수입</option></select><input type="date" name="transaction_date" value="${escapeHtml(t.transaction_date || "")}" aria-label="거래 날짜"/><input type="number" name="amount" value="${escapeHtml(t.amount || 0)}" required min="1" aria-label="금액"/><input name="memo" value="${escapeHtml(t.memo || "")}" placeholder="${escapeHtml(t.raw_text || "내용")}" aria-label="내용"/><input name="category" list="categoryList" value="${escapeHtml(t.category || "")}" placeholder="분류" aria-label="분류"/><input name="payment_method" list="paymentList" value="${escapeHtml(t.payment_method || "")}" placeholder="결제수단" aria-label="결제수단"/>${spenderEditor}<button type="submit">수정 저장</button><button class="danger" type="submit" formaction="/admin/delete" formnovalidate${restorableDelete ? " data-ab-delete-restorable" : ""} onclick="return confirm('삭제할까요?')">삭제</button></form>`;
}

// V22.8.91 통합 작업지시서 4.3 — "이번 달 리포트" 4장.
//
// 네 장은 각각 한 가지 질문에만 답한다: 어디에 썼나 · 쓰는 속도 · 예산 항목 ·
// 앞으로 나갈 돈. 카드 하단 한 줄은 숫자를 다시 적지 않고 그 숫자의 뜻을 말한다 —
// 같은 값을 두 번 적으면 읽는 사람이 어느 쪽을 봐야 할지 다시 고민하게 된다.
//
// 새 질의는 없다. 넘겨받는 값은 전부 홈이 이미 계산해 둔 것이다(통과 조건).
// V22.9.78 W-5: 넷째 카드만 예외로 이번 달 고정지출 규칙을 홈이 한 번 더 읽는다(정기 항목과 같은 조건·같은 묶음).
// 데스크톱은 2×2 로 넷, 모바일은 앞의 둘만 보여 준다(5장 M2 의 "리포트 2칸").
// 같은 마크업을 CSS 로 나누므로 모바일이 안 쓰는 카드의 바이트만 부담한다.
// V22.8.94 (8.4) 위젯형 홈 커스터마이즈 — 새 표 없이 accountbook_settings 키-값
// 저장소에 (가계부·사용자)별로 담는다(즐겨찾기와 같은 방식).
//
// 대상은 리포트 4장(P1)과 바로가기(P3)뿐이다. **P0 와 최근 내역은 고정**한다 —
// 홈의 뼈대를 사용자가 지울 수 있으면 "홈이 비었어요" 문의에 답할 방법이 없다.
const HOME_LAYOUT_REPORTS = [
  ["where", "어디에 썼나"],
  // V22.9.89 U-11: 이 카드는 최근 7일(오늘 포함)과 직전 7일을 견준다. 한 주(월요일 시작)와 다른 기간이라 이름을 계산대로 ‘최근 7일’로 쓴다
  // (카드 머리는 지난 달이면 ‘마지막 7일’, 이번 달 1~6일이면 ‘이번 달’ — 큰 숫자가 세는 기간).
  ["pace", "최근 7일"],
  ["budget", "예산 항목"],
  ["reserve", "앞으로 나갈 돈"],
];
const HOME_LAYOUT_SHORTCUTS = [
  ["add", "입력"],
  ["budgets", "예산"],
  ["reserve-plans", "정기 수입·지출"],
  ["smart-tools", "스마트"],
  ["categories", "분류"],
  ["menu", "전체"],
];
function homeLayoutKey(householdId, userKey) {
  return `home-layout:v1:${String(householdId || "default").trim() || "default"}:${String(userKey || "shared").trim() || "shared"}`;
}
// 저장된 값이 없거나 깨졌으면 기본 순서를 돌려준다. 이 폴백이 없으면 홈이 비어
// 보인다 — 설정을 한 번도 연 적 없는 계정이 대다수라 여기가 정상 경로다.
function normalizeHomeLayoutSection(value, catalogue) {
  const ids = catalogue.map(([id]) => id);
  const raw = safeObject(value);
  const requested = safeArray(raw.order).map((id) => String(id || "").trim());
  const order = [];
  for (const id of requested) {
    // 모르는 id 는 버린다. 빠진 id 는 뒤에 붙인다 — 나중에 카드가 하나 늘어도
    // 예전 설정을 가진 계정에서 그 카드가 조용히 사라지지 않는다.
    if (ids.includes(id) && !order.includes(id)) order.push(id);
  }
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const hiddenRaw = safeArray(raw.hidden).map((id) => String(id || "").trim());
  const hidden = ids.filter((id) => hiddenRaw.includes(id));
  return { order, hidden };
}
function normalizeHomeLayout(value) {
  let raw = value;
  if (typeof raw === "string") { try { raw = raw ? JSON.parse(raw) : {}; } catch (error) { raw = {}; } }
  const object = safeObject(raw);
  // V22.9.137 U-13(작업 지시서 7단계, 운영자 결정 D-7 = 예): 리포트 카드를 저장한 적이 없으면(그 칸이 없음) 새 기본값은 카드 넷을 모두 끈 것이다 —
  // 홈의 ‘이번 달 요약’ 카드 한 장이 그 자리를 대신한다. 홈 구성을 저장한 사람은 저장한 값 그대로다(켜 둔 채 저장했으면 계속 보인다).
  // 깨진 값(JSON 이 아님, reports 칸이 객체가 아님, 그 hidden 이 배열이 아님)과 읽지 못한 때(빈 값)도 저장하지 않은 것과 같다.
  // 저장 폼(handleHomeLayoutSave)은 늘 reports 칸을 { order: [...], hidden: [...] } 로 함께 저장한다.
  const reportIds = HOME_LAYOUT_REPORTS.map(([id]) => id);
  const savedReports = object.reports && typeof object.reports === "object" && !Array.isArray(object.reports) && Array.isArray(object.reports.hidden) ? object.reports : null;
  return {
    reports: savedReports ? normalizeHomeLayoutSection(savedReports, HOME_LAYOUT_REPORTS) : { order: reportIds, hidden: reportIds.slice() },
    shortcuts: normalizeHomeLayoutSection(object.shortcuts, HOME_LAYOUT_SHORTCUTS),
  };
}
function defaultHomeLayout() {
  return normalizeHomeLayout({});
}
// 순서·표시 여부를 실제 조각에 입히는 한 곳. 리포트와 바로가기가 같은 규칙을 쓴다.
function applyHomeLayoutSection(section, parts) {
  return safeArray(section?.order)
    .filter((id) => !safeArray(section?.hidden).includes(id))
    .map((id) => parts[id] || "")
    .join("");
}

// V22.9.79 W-7: ‘앞으로 나갈 돈’ 기준(homeUpcomingOut)은 월말 예상과 같은 계산이라 domain/spending-outlook.js 로 옮겼다.

function renderHomeReportCards(options = {}) {
  const {
    month = "", householdId = "", rows = [], stats = null, budgetAlerts = [],
    upcoming = null, reserveHref = "", reserveLoaded = true, isCurrentMonth = false,
    layout = null, layoutHref = "",
    // V22.9.150: 새 홈 카드가 같은 내용을 그릴 때 이 묶음에서 뺄 카드 이름(where·reserve).
    skip = [],
  } = options;
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  const analysisHref = `/my/analysis?month=${encodeURIComponent(month)}${hh}`;
  const reportHref = `/my/analysis?view=report&month=${encodeURIComponent(month)}${hh}`;
  const budgetsHref = `/budgets?month=${encodeURIComponent(month)}${hh}`;
  const totalExpense = Number(stats?.totals?.expense || 0);

  // 1. 어디에 썼나 — 가장 큰 분류 하나와 그 비중.
  const cats = safeArray(stats?.categories).filter((c) => Number(c.expense || 0) > 0);
  const topCat = cats[0] || null;
  const topShare = topCat && totalExpense > 0 ? Math.round((Number(topCat.expense || 0) / totalExpense) * 100) : 0;
  const catBars = cats.slice(0, 3).map((c) => {
    const pct = totalExpense > 0 ? Math.max(2, Math.round((Number(c.expense || 0) / totalExpense) * 100)) : 0;
    return `<i style="width:${pct}%"></i>`;
  }).join("");
  // V22.9.86 (V85:R-15): ‘60%를’은 keep-all 이어도 Chrome 이 ‘%’ 뒤에서 줄을 바꿨다(1280px 홈). ‘%’와 조사 사이에 보이지 않는
  // 단어 잇개(U+2060)를 넣어 한 덩어리로 둔다(HTML 3바이트, 읽기 프로그램은 읽지 않는다).
  // V22.9.119 N-13: 지난 달을 보면 ‘이번 달 지출의’ 대신 ‘10월 지출의’ 다(연도 없이 — 홈 35KiB 예산 안에서 글자가 늘지 않게).
  const whereMonth = !/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(String(month)) || month === currentMonthKst() ? "이번 달" : `${Number(String(month).slice(5, 7))}월`;
  const whereCard = `<article class="homeReport"><div class="homeReportTop"><span>어디에 썼나</span><a href="${escapeHtml(analysisHref)}">소비 분석</a></div><b>${topCat ? `${escapeHtml(topCat.category || "미분류")} ${numberWithCommas(topCat.expense || 0)}원` : "아직 기록 없음"}</b><div class="homeReportBars">${catBars}</div><small>${topCat ? `가장 많이 쓴 곳이고 ${whereMonth} 지출의 ${topShare}%\u2060를 차지합니다` : "기록을 남기면 어디에 쓰는지 보여드려요"}</small></article>`;

  // 2. 쓰는 속도 — 지난 4주. 이번 달 주차로 그리면 1주차가 부분 주간이라 비교가 틀린다.
  //    다만 이 화면이 받아 둔 기록은 보고 있는 달뿐이라, 그 달 시작보다 앞선 주는
  //    자료가 없다. 그런 주를 0원으로 그리면 "안 썼다"는 거짓말이 되므로 비워 둔다.
  // V22.9.79 V78 S-3: 오늘로 끝나는 7일 창은 오늘이 속한 달에만 맞다. 지난·과거 달은 그 달 말일로 끝나는 마지막 4주를 쓴다
  //   (예전에는 창 넷이 모두 그 달 밖이라 지출이 있어도 ‘0원 · 직전 7일과 같은 속도입니다’였다). 아직 오지 않은 달은 지난 4주가 없어
  //   창 넷을 비우고 ‘관측 전’이라 적는다. 이번 달의 계산과 문구는 그대로다.
  const monthStart = `${month}-01`;
  const todayDate = nowKstDate();
  const monthShaped = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const paceFuture = monthShaped && month > formatDate(todayDate).slice(0, 7);
  const pacePast = monthShaped && month < formatDate(todayDate).slice(0, 7);
  const paceAnchor = pacePast ? new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0) : todayDate;
  const weeks = [3, 2, 1, 0].map((back) => {
    if (paceFuture) return { covered: false, amount: 0 };
    const end = addDays(paceAnchor, -7 * back);
    const start = addDays(end, -6);
    const startKey = formatDate(start);
    const endKey = formatDate(end);
    const spent = (from) => safeArray(rows)
      .filter((r) => r.type !== "income" && String(r.transaction_date || "") >= from && String(r.transaction_date || "") <= endKey)
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    // V22.9.80 T-20: 이번 달 1~6일에는 오늘로 끝나는 7일 창이 달 앞에서 시작해 지출이 있어도 큰 숫자가 0원이었다. 오늘로 끝나는 창(back 0)만
    //   이 달 1일부터로 줄여 센다(partial) — 새 조회 없이 이미 읽은 이 달 기록으로 된다. 직전 7일 창은 여전히 비우고(견주지 않는다), 지난·과거 달은
    //   말일로 끝나는 창이라 줄어들 일이 없다(V22.9.79 S-3 그대로).
    if (back === 0 && startKey < monthStart) return { covered: true, amount: spent(monthStart), partial: true };
    if (startKey < monthStart) return { covered: false, amount: 0 };
    return { covered: true, amount: spent(startKey) };
  });
  const coveredWeeks = weeks.filter((w) => w.covered);
  const peak = Math.max(1, ...coveredWeeks.map((w) => w.amount));
  const paceBars = weeks.map((w) => w.covered
    ? `<i style="height:${Math.max(4, Math.round((w.amount / peak) * 100))}%"></i>`
    : `<i class="isBlank" aria-hidden="true"></i>`).join("");
  const thisWeek = weeks[3];
  const lastWeek = weeks[2];
  const paceDelta = thisWeek.covered && lastWeek.covered ? thisWeek.amount - lastWeek.amount : null;
  // V22.9.37 감사 D13: 이 카드의 "주"는 월요일 시작 주가 아니라 오늘로 끝나는 7일 묶음이다(분석 화면의 주간 리포트는 월~오늘).
  // 뜻이 다른 두 "주"를 같은 말로 부르지 않도록 "지난주" 대신 "직전 7일"이라고 말한다. 홈 HTML 바이트 예산(35KiB)이
  // 꽉 차 있어 문구는 짧게 둔다.
  // V22.9.79: 지난·과거 달은 ‘속도’가 아니라 그 달의 마지막 7일과 그 앞 7일을 견준 실적이라 과거형으로 말한다.
  const paceRead = paceFuture
    ? `아직 시작하지 않은 달이에요`
    : paceDelta === null
      ? (thisWeek.partial ? `1일부터 오늘까지 쓴 돈이에요. 7일이 쌓이면 최근 7일로 보여드려요` : `이 달에 쌓인 주만 보여드려요. 4주가 모이면 견줄 수 있어요`)
      : pacePast && !thisWeek.amount && !lastWeek.amount
        ? `마지막 2주에는 기록된 지출이 없어요`
        : paceDelta > 0
          ? (pacePast ? `마지막 7일이 직전 7일보다 ▲ ${numberWithCommas(paceDelta)}원 많았어요` : `직전 7일보다 ▲ ${numberWithCommas(paceDelta)}원 더 쓰는 속도입니다`)
          : paceDelta < 0
            ? (pacePast ? `마지막 7일이 직전 7일보다 ▼ ${numberWithCommas(Math.abs(paceDelta))}원 적었어요` : `직전 7일보다 ▼ ${numberWithCommas(Math.abs(paceDelta))}원 덜 쓰는 속도입니다`)
            : (pacePast ? `마지막 7일과 직전 7일이 같았어요` : `직전 7일과 같은 속도입니다`);
  const paceCard = `<article class="homeReport"><div class="homeReportTop"><span>${pacePast ? "마지막 7일" : thisWeek.partial ? "이번 달" : "최근 7일"}</span><a href="${escapeHtml(reportHref)}">종합 리포트</a></div><b>${paceFuture ? "관측 전" : `${numberWithCommas(thisWeek.covered ? thisWeek.amount : 0)}원`}</b><div class="homeReportPace" role="img" aria-label="${paceFuture ? "관측 전" : pacePast ? "마지막 4주 지출" : "최근 4주 지출"}">${paceBars}</div><small>${escapeHtml(paceRead)}</small></article>`;

  // 3. 예산 항목 — 넘겼거나 곧 넘길 분류가 있는지.
  const alerts = safeArray(budgetAlerts);
  const over = alerts.filter((b) => Number(b.spent || 0) > Number(b.budget || 0));
  const near = alerts.filter((b) => Number(b.rate || 0) >= 85 && Number(b.spent || 0) <= Number(b.budget || 0));
  const worst = alerts.slice().sort((a, b) => Number(b.rate || 0) - Number(a.rate || 0))[0] || null;
  const budgetRead = !alerts.length
    ? "분류별 예산을 정하면 넘치는 항목을 미리 알려드려요"
    : over.length
      ? `${escapeHtml(over[0].category || "한 항목")} 등 ${over.length}개가 예산을 넘었습니다`
      : near.length
        ? `${escapeHtml(near[0].category || "한 항목")} 등 ${near.length}개가 예산에 가까워졌습니다`
        : "아직 예산을 넘긴 분류가 없습니다";
  // 막대는 100% 에서 멈춘다. "식비 384%" 와 "식비 100%" 가 같은 길이로 보이므로
  // 색이 유일한 구별 수단인데, 상태가 없어 둘 다 강조색이었다. P0 게이지와 같은 규칙.
  const worstRate = Number(worst?.rate || 0);
  const budgetCardState = !worst ? "" : worstRate > 100 ? " isOver" : worstRate >= 85 ? " isWarn" : "";
  const budgetCard = `<article class="homeReport${budgetCardState}"><div class="homeReportTop"><span>예산 항목</span><a href="${escapeHtml(budgetsHref)}">예산 설정</a></div><b>${worst ? `${escapeHtml(worst.category || "미분류")} ${worstRate}%` : "미설정"}</b><div class="homeReportBars">${worst ? `<i style="width:${Math.max(2, Math.min(100, worstRate))}%"></i>` : ""}</div><small>${budgetRead}</small></article>`;

  // 4. 앞으로 나갈 돈 — 이번 달에 아직 기록되지 않은 고정지출·정기지출(homeUpcomingOut).
  // V22.9.76: 수입만 등록한 집에 "등록 없음", 불러오지 않은 달에 "등록 없음"이라고 하지 않는다.
  // V22.9.78 W-5: 대표 숫자는 그 합계이고, 아래 한 줄은 합계에 든 건수를 출처별로 적는다(금액은 되풀이하지 않는다).
  // 고정지출을 못 읽었으면 일부만 더한 합계를 내지 않는다(V22.9.79 S-2: 정기지출 항목을 못 읽었을 때도 같다).
  const up = upcoming || homeUpcomingOut();
  const upParts = [up.fixedCount ? `고정지출 ${numberWithCommas(up.fixedCount)}건` : "", up.planCount ? `정기지출 ${numberWithCommas(up.planCount)}건` : ""].filter(Boolean).join(" · ");
  const reserveValue = !reserveLoaded ? "이번 달 기준" : !up.available ? "확인 불가" : up.total ? `${numberWithCommas(up.total)}원` : up.expenseItems ? "0원" : up.incomeItems ? "나갈 항목 없음" : "등록 없음";
  const reserveNote = !reserveLoaded ? "정기 항목은 이번 달 화면에서 확인해요" : !up.available ? `${up.rulesKnown === false ? (up.plansKnown === false ? "고정·정기지출" : "고정지출") : "정기지출"}을 불러오지 못했어요` : up.total ? `이번 달 남은 ${upParts}` : up.expenseItems ? "이번 달 남은 고정·정기지출이 없어요" : up.incomeItems ? `정기 수입 ${numberWithCommas(up.incomeItems)}건만 등록돼 있어요` : "세금·보험처럼 큰돈이 나가는 달을 미리 준비합니다";
  // V22.9.126 FC-21: 지출자 자격이 없어 반영되지 않는 고정지출은 합계에서 빠졌다고 한 줄 더 적는다(참여자 목록을 넘긴 계산에만 값이 있다).
  const spenderCheckNote = reserveLoaded && up.available && Number(up.spenderCheckCount || 0) > 0 ? `<small>지출자 확인 필요 ${numberWithCommas(up.spenderCheckCount)}건</small>` : "";
  const reserveCard = `<article class="homeReport"><div class="homeReportTop"><span>앞으로 나갈 돈</span><a href="${escapeHtml(reserveHref)}">정기지출</a></div><b>${escapeHtml(reserveValue)}</b><div class="homeReportBars"></div><small>${escapeHtml(reserveNote)}</small>${spenderCheckNote}</article>`;

  const heading = isCurrentMonth ? "이번 달 리포트" : `${Number(String(month).slice(5, 7))}월 리포트`;
  // 8.4: 순서와 표시 여부는 사용자 설정을 따르고, 설정이 없으면 기본 순서다.
  const section = (layout || defaultHomeLayout()).reports;
  const omit = new Set(safeArray(skip));
  const cards = applyHomeLayoutSection(section, { where: omit.has("where") ? "" : whereCard, pace: paceCard, budget: budgetCard, reserve: omit.has("reserve") ? "" : reserveCard });
  // 네 장을 다 껐다면 섹션째 비운다 — 제목만 남은 빈 상자가 더 이상하다.
  if (!cards) return "";
  const edit = layoutHref ? `<a class="homeReportsEdit" href="${escapeHtml(layoutHref)}">홈 구성</a>` : "";
  return `<section class="homeReports" aria-labelledby="homeReportsTitle"><div class="homeReportsHead"><h2 id="homeReportsTitle">${escapeHtml(heading)}</h2>${edit}</div><div class="homeReportGrid">${cards}</div></section>`;
}

// V22.9.137 U-13(작업 지시서 7단계 §5-3 6번, 운영자 결정 D-7 = 예): ‘이번 달 요약’ 카드 한 장. 기본값에서 꺼진 리포트 카드 넷과 옛 homeMetrics
// (수입 대비 사용·들어온 돈·나간 돈)를 대신한다. 새 조회는 없다 — 홈이 이미 계산한 값만 받는다.
// - 숫자는 실제 기록 합이라 원 단위 그대로, 요약 카드라 부호 없이 본문색이다(§5-2). ‘원’ 은 작은 글자이고, 금액 가리기(lucian-e 의 마스크)가
//   숫자만 든 글자 마디를 찾도록 숫자 칸에 data-ab-num-unit="원" 을 단다(data-ab-num 은 달지 않는다 — 숫자 움직임 없음).
// - ‘앞으로 나갈 돈’ 은 이번 달이고 정기 지출 항목이 있을 때만 둔다(옛 리포트 넷째 카드와 같은 계산 homeUpcomingOut). 못 읽었으면 ‘확인 불가’ 와
//   옛 카드의 한 줄(무엇을 못 읽었는지)을, 지출자 자격이 없어 합계에서 빠진 고정지출이 있으면 옛 카드의 ‘지출자 확인 필요 N건’ 을 그대로 적는다.
// - 지출 합계가 0 보다 작으면(환불을 음수 지출로 적은 옛 기록이 그달 지출보다 큼) ‘지출’ 대신 ‘돌아온 돈’ 으로 그 크기를 적는다(행의 D-15 와 같은 뜻).
// - 지난달 비교·환불 차감 문장은 옛 ‘나간 돈’ 칸의 것을 그대로 받는다. 머리의 ‘홈 구성’ 은 옛 ‘이번 달 리포트’ 머리의 그 링크다(카드를 다시 켜는 길).
function renderHomeSummaryCard(options = {}) {
  const {
    month = "", householdId = "", stats = null, upcoming = null, reserveLoaded = true, isCurrentMonth = false,
    layoutHref = "", deltaText = "", deltaClass = "", refundNote = "", roomView = false,
  } = options;
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  // 방 전용 보기(V22.9.130)의 세션은 /reports 를 열 수 없다(허용 주소 밖 — 흐린 링크가 된다). 그 세션이 여는 소비 분석의 종합 리포트로 보낸다.
  const reportHref = roomView ? `/my/analysis?view=report&month=${encodeURIComponent(month)}${hh}` : `/reports?month=${encodeURIComponent(month)}${hh}`;
  const money = (value) => `<b data-ab-num-unit="원">${numberWithCommas(Math.max(0, Number(value || 0)))}</b><small>원</small>`;
  const up = upcoming;
  const upShown = isCurrentMonth && reserveLoaded && !!up && (!up.available || Number(up.total || 0) > 0 || Number(up.expenseItems || 0) > 0);
  const upCell = !upShown ? "" : !up.available ? "<b>확인 불가</b>" : money(up.total);
  const upNote = !upShown ? ""
    : !up.available ? `${up.rulesKnown === false ? (up.plansKnown === false ? "고정·정기지출" : "고정지출") : "정기지출"}을 불러오지 못했어요`
      : Number(up.spenderCheckCount || 0) > 0 ? `앞으로 나갈 돈: 지출자 확인 필요 ${numberWithCommas(up.spenderCheckCount)}건` : "";
  const cell = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const expense = Number(stats?.totals?.expense || 0);
  const expenseCell = expense < 0 ? cell("돌아온 돈", money(-expense)) : cell("지출", money(expense));
  const heading = isCurrentMonth || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month)) ? "이번 달 요약" : `${Number(String(month).slice(5, 7))}월 요약`;
  const edit = layoutHref ? `<a class="homeSummaryEdit" href="${escapeHtml(layoutHref)}">홈 구성</a>` : "";
  const line = (text, cls = "") => (text ? `<p class="homeMomLine${cls ? ` ${escapeHtml(cls)}` : ""}">${escapeHtml(text)}</p>` : "");
  const notes = line(deltaText, deltaClass) + line(refundNote) + line(upNote);
  return `<section class="homeSummary" aria-labelledby="homeSummaryTitle"><div class="homeSummaryHead"><h2 id="homeSummaryTitle">${heading}</h2>${edit}</div><dl>${expenseCell}${cell("수입", money(stats?.totals?.income))}${upCell ? cell("앞으로 나갈 돈", upCell) : ""}</dl>${notes}<a class="homeSummaryGo" href="${escapeHtml(reportHref)}">리포트 보기</a></section>`;
}

// V22.9.137 U-12(작업 지시서 7단계): 행 = 아이콘 | 제목 / ‘분류 · 결제수단 · 지출자’ 한 줄 | 금액. 날짜는 행 위의 날짜 머리가 말하고, 행 안에서는
// 읽기 프로그램에만 ‘7월 9일’ 로 읽힌다(화면에 ISO 날짜를 쓰지 않는다, §5-2). 숨긴 날짜 조각을 줄 글자 맨 앞에 두는 까닭: 1년 캐시 v5 묶음
// (accountbook-v5-v229138.js 의 accountbookCategoryCircleClientMain)이 이 줄 글자를 ‘ · ’ 로 나눈 둘째 조각을 분류로 읽어 동그라미 아이콘을 고른다 —
// 날짜 조각을 빼면 결제수단을 분류로 읽는다. 같은 묶음이 행의 읽기 이름도 ‘제목, 줄 글자, 금액’ 으로 짓는다.
// 지출자는 줄 끝 조각이다(옛 셋째 줄 .v8-spender). 구성원이 둘 이상일 때만, 또는 그 행의 지출자가 지금 구성원이 아닐 때(나간 사람) 쓴다 —
// 부르는 쪽이 showSpender(행) 로 정한다. 넘기지 않으면 예전처럼 늘 쓴다. ‘지출자’·‘수입자’ 낱말은 읽기 프로그램에만 읽힌다.
function txRowDateLabel(date = "") {
  const key = String(date || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일` : "날짜 없음";
}
function renderV8TxCards(rows = [], currentPath = "", canEditRow = null, members = [], canEditSpender = false, { filtered = false, showSpender = null, homeV2 = false } = {}) {
  // V22.9.110 #10: 기록이 있는데 필터·검색으로 비면 '첫 거래를 기록' 안내는 틀린다 — 거래 탭과 같은 '조건에 맞는 기록이 없습니다'를 쓴다.
  if (!rows.length) return filtered
    ? `<div class="v8-empty">조건에 맞는 기록이 없습니다. 필터·검색을 해제하면 다시 볼 수 있어요.</div>`
    : `<div class="v8-empty">아직 기록이 없습니다. 아래 입력 버튼으로 첫 거래를 기록해보세요.</div>`;
  if (!members.length) members = safeArray(rows[0]?.__spenderMembers);
  const names = memberNameMap(members);
  return rows.slice(0, 80).map((t) => {
    // V22.9.150 홈 개편(homeV2): 메모가 없으면 원문 대신 금액 낱말(숫자·한글 금액)을 뺀 원문(금액 가리기가 단위 없는 숫자·한글 금액을 못 잡는다 — V150 검토 중
    // 찾은 운영 결함·V150 Codex 6), 끝에 출처 표(정기 규칙이 적은 기록만 ‘자동’), 행에 저장 시각(data-c, 밀리초 — 홈 스크립트가 지난번 본 뒤 저장된 기록에
    // ‘새로’ 를 단다). 거래내역 탭은 그대로다.
    const memo = homeV2 ? homeV2RowTitleV229150(t) : t.memo || t.raw_text || "-";
    const sourceTag = homeV2 ? homeV2RowSourceV229150(t) : "";
    const savedMs = homeV2 ? Date.parse(String(t.created_at || "")) : NaN;
    // V22.9.76 감사 D-15: 부호는 돈이 드나든 방향으로 한 번만 붙인다. 옛 음수 지출(환불을 음수로 적은 행)이
    // "--12,000원"으로 보였다. 음수 지출은 돌아온 돈이라 "+", 음수 수입은 "-"다.
    const sign = (t.type === "income") === (Number(t.amount || 0) >= 0) ? "+" : "-";
    const cls = t.type === "income" ? "income" : "expense";
    const spenderLabel = t.type === "income" ? "수입자" : "지출자";
    const spenderName = t.user_id ? (names[String(t.user_id)] || "이전 참여자") : "미지정";
    // V22.9.18: 행마다 따로 붙던 "수정/삭제" 접기 줄을 없애고 행 본문을 그 접기의 summary 로 쓴다.
    // 행 어디를 눌러도 같은 편집 칸이 열리고(지연 로드 계약은 그대로), 행 높이가 한 줄 준다.
    // V22.9.76: 결제수단 "미입력" 표시는 지출에만 붙인다. 월급·용돈 같은 수입은 결제수단이 없어도 정리할 것이 없다
    // (정리 필터도 수입을 빼고 센다). 수입에 결제수단이 있으면 그대로 보여 준다.
    const paymentText = t.payment_method ? ` · ${escapeHtml(t.payment_method)}` : t.type === "income" ? "" : " · 미입력";
    const spenderText = typeof showSpender !== "function" || showSpender(t) ? ` · <i class="srOnly">${spenderLabel} </i>${escapeHtml(spenderName)}` : "";
    const body = `<div><b>${escapeHtml(memo)}</b><span class="v8-tx-meta"><i class="srOnly">${escapeHtml(txRowDateLabel(t.transaction_date))} · </i>${escapeHtml(t.category || "미분류")}${paymentText}${spenderText}${sourceTag ? `<em class="hv2Src"><i class="srOnly"> · </i>${sourceTag}</em>` : ""}</span></div><strong class="${cls}">${sign}${numberWithCommas(Math.abs(Number(t.amount || 0)))}원</strong>`;
    const editable = !canEditRow || canEditRow(t);
    return `<article class="v8-tx" id="tx-${escapeHtml(t.id)}" data-type="${escapeHtml(t.type || "")}"${Number.isFinite(savedMs) && savedMs > 0 ? ` data-c="${savedMs}"` : ""}>${editable ? `<details class="v8-editWrap" data-ab-edit-src="${escapeHtml(txEditPath(t.id, currentPath))}"><summary class="v8-tx-main">${body}<i class="srOnly">수정·삭제</i></summary><div class="v8-editSlot"><a class="v8-editOpen" href="${escapeHtml(txEditPath(t.id, currentPath))}">수정·삭제 화면 열기</a></div></details>` : `<div class="v8-tx-main">${body}</div>`}</article>`;
  }).join("");
}

// V22.8.92 (7.2): 거래내역 탭은 카드 스택 대신 날짜 헤더 + 구분선 목록으로 읽는다.
// 헤더 오른쪽에 그날 합계를 두면 "이 날 얼마 썼나"를 행을 더하지 않고 알 수 있다.
// V22.9.137 U-12(§5-2 ‘목록 머리는 오늘 · 어제 · 10월 26일 월요일’): 오늘·어제는 그 말로(KST), 그 밖에는 ‘7월 9일 목요일’. 예전 ‘7월 9일 (목)’.
// 날짜 모양이 아닌 값은 화면에 그대로 쓰지 않고 ‘날짜 없음’ 이다(예전에는 받은 글자 그대로).
function txDayHeadLabel(date = "") {
  const key = String(date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return "날짜 없음";
  const today = formatDate(nowKstDate());
  if (key === today) return "오늘";
  if (key === formatDate(addDays(nowKstDate(), -1))) return "어제";
  const week = ["일", "월", "화", "수", "목", "금", "토"];
  return `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일 ${week[new Date(`${key}T00:00:00Z`).getUTCDay()]}요일`;
}

// V22.8.97 (M2 블록 3): 최근 7일 스트립. 요일 · 날짜 · 3px 막대뿐이고, 막대 높이는
// 그날 지출 ÷ 그 7일 중 최대 지출이다. 숫자를 일곱 칸에 넣지 않는다 — 그러면 P0 의
// 대표 숫자와 경쟁한다.
//
// 상호작용을 만들지 않는다. 지시서가 이 블록에 요구한 것은 "요일 · 날짜 · 3px 막대"
// 뿐이고, 일곱 칸을 링크로 두면 그것만으로 탭 정지점이 일곱 개 늘어난다(달력에서
// 이미 같은 실수를 했다). 날짜로 가는 길은 캘린더와 최근 내역이 이미 갖고 있다.
// 서버가 완성해 보내므로 JS 도 필요 없다.
function renderHomeWeekStrip(rows = [], isCurrentMonth = true) {
  if (!isCurrentMonth) return "";
  const today = nowKstDate();
  const days = [];
  for (let back = 6; back >= 0; back -= 1) days.push(formatDate(addDays(today, -back)));
  const spend = Object.create(null);
  for (const row of safeArray(rows)) {
    if (row.type === "income") continue;
    const key = String(row.transaction_date || "");
    if (days.includes(key)) spend[key] = (spend[key] || 0) + Number(row.amount || 0);
  }
  const peak = Math.max(0, ...days.map((key) => Number(spend[key] || 0)));
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  const todayKey = formatDate(today);
  const cells = days.map((key) => {
    const amount = Number(spend[key] || 0);
    // 막대는 최대 지출 대비 비율이다. 쓴 날인데 막대가 0이 되지 않도록 하한을 둔다.
    const height = peak > 0 && amount > 0 ? Math.max(8, Math.round((amount / peak) * 100)) : 0;
    const weekday = names[new Date(`${key}T00:00:00Z`).getUTCDay()];
    return `<li${key === todayKey ? ' class="isToday" aria-current="date"' : ""}${height ? ` style="--v:${height}%"` : ""}><b>${weekday}</b><i></i><em>${Number(key.slice(8, 10))}</em></li>`;
  }).join("");
  return `<ol class="homeWeek" aria-label="최근 7일 지출">${cells}</ol>`;
}

// V22.9.137 U-12: 홈 최근 내역도 이 묶음을 쓴다(예전에는 홈만 날짜 머리 없이 카드였다). options 는 행 그리기(renderV8TxCards)에 그대로 넘긴다.
function renderV8TxDayGroups(rows = [], currentPath = "", canEditRow = null, members = [], canEditSpender = false, totalRows = null, options = {}) {
  if (!rows.length) return "";
  // V22.9.37 감사 D14: 날짜 합계는 화면에 올린 80건이 아니라 받은 기록 전체로 낸다. 잘린 날은 몇 건을 보여 주는지 적어
  // 부분합이 그날 전체처럼 읽히지 않게 한다(받은 기록이 쪽 단위라면 쪽 경계의 날은 부르는 쪽이 전체 행을 넘겨야 한다).
  // V22.9.40 A5(D14): 거래내역 탭은 쪽(50건)만 넘겨 쪽 경계에 걸린 날의 합계가 그 쪽의 부분합이었다. 부르는 쪽이 필터를 거친
  // 전체 행(totalRows)을 넘기면 그것으로 날짜 합계·건수를 낸다(추가 조회 없음, 쪽에 일부만 보이는 날은 "N건 중 M건 표시").
  const dayTotals = Object.create(null);
  for (const row of Array.isArray(totalRows) ? totalRows : rows) {
    const date = String(row.transaction_date || "");
    if (!dayTotals[date]) dayTotals[date] = { expense: 0, income: 0, count: 0 };
    dayTotals[date][row.type === "income" ? "income" : "expense"] += Number(row.amount || 0);
    dayTotals[date].count += 1;
  }
  const groups = [];
  for (const row of rows.slice(0, 80)) {
    const date = String(row.transaction_date || "");
    const last = groups[groups.length - 1];
    if (last && last.date === date) last.rows.push(row);
    else groups.push({ date, rows: [row] });
  }
  return groups.map((group) => {
    const total = dayTotals[group.date] || { expense: 0, income: 0, count: group.rows.length };
    const expense = total.expense;
    const income = total.income;
    const partial = total.count > group.rows.length ? ` · ${numberWithCommas(total.count)}건 중 ${numberWithCommas(group.rows.length)}건 표시` : "";
    // V22.9.76 감사 D-15: 옛 음수 행 때문에 합계가 음수면 부호를 뒤집어 한 번만 쓴다("--12,000원" 방지).
    const outText = (v) => `${v < 0 ? "+" : "-"}${numberWithCommas(Math.abs(v))}원`;
    const inText = (v) => `${v < 0 ? "-" : "+"}${numberWithCommas(Math.abs(v))}원`;
    const sum = (income
      ? `${inText(income)}${expense ? ` · ${outText(expense)}` : ""}`
      : outText(expense)) + partial;
    return `<section class="txDayGroup"><h3 class="txDayHead"><span>${escapeHtml(txDayHeadLabel(group.date))}</span><b>${escapeHtml(sum)}</b></h3>${renderV8TxCards(group.rows, currentPath, canEditRow, members, canEditSpender, options)}</section>`;
  }).join("");
}

function lastNDaysExpense(rows = [], days = 7) {
  const today = nowKstDate();
  const start = addDays(today, -(days - 1));
  const startKey = formatDate(start);
  return rows.filter((r) => r.type !== "income" && String(r.transaction_date || "") >= startKey).reduce((a, r) => a + Number(r.amount || 0), 0);
}

function todayExpense(rows = []) {
  const today = formatDate(nowKstDate());
  return rows.filter((r) => r.type !== "income" && r.transaction_date === today).reduce((a, r) => a + Number(r.amount || 0), 0);
}
// @build:exports-start
export {
  HOME_LAYOUT_REPORTS, HOME_LAYOUT_SHORTCUTS, applyHomeLayoutSection, homeLayoutKey,
  lastNDaysExpense, longestNoSpendStreak, makeMemeCard, memeAmountByRegex, memeCardFor,
  memeCountByRegex, normalizeHomeLayout, renderHomeReportCards, renderHomeSummaryCard,
  renderTxEditSuggestionLists, renderV8TxCards, renderV8TxDayGroups, renderV8TxEditForm,
  todayExpense, txEditPath,
};
// @build:exports-end
