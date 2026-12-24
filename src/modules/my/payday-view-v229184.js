// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { redirectResponse } from "../runtime/http.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { verifyUserSession } from "../auth/user-session.js";
import { saveSettingValue } from "./reports-premium.js";
import {
  PAYDAY_OFF_RULES_V229184, paydayAddDaysV229184, paydayAddMonthsV229184,
  paydayCompareWindowV229184, paydayDayGapV229184, paydayMonthOfStartV229184, paydayNominalV229184,
  paydayPeriodForMonthV229184, paydayPeriodOfV229184, paydayPeriodV229184, paydayRuleV229184,
  paydayWeekdayV229184, paydayYmdV229184,
} from "../domain/payday-cycle-v229184.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { readHouseholdRoleOrFailure } from "../domain/users-households.js";
import { formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.184 소비 분석(/my/analysis)의 ‘월급날 기준’ 보기(사용자 2026-12-23 시안 승인 — 화면 전체 전환·앞 평일을 먼저 골라 둠·정한 사람에게만).
// 까닭: 25일에 월급을 받는 사람이 12월 10일에 이 화면을 열면 이번 달 수입이 0원이라 월급으로 산 달이 모두 적자로 보인다. 월급날부터 다음 월급날 전날까지를 한 달로 묶어 보여 준다.
// 보기만 바뀐다 — 기록·예산·정산·홈·종합 리포트·생활비 리포트·카카오톡 답은 1일 기준 그대로다.
// 저장: 설정 표에 사람 × 가계부마다 한 줄 payday-view:v1:<가계부>:<사용자> = {"on":true,"day":25,"off":"before"}. 1일 기준으로 돌아가도 정한 월급날은 남는다.
//  가계부를 지울 때 함께 지운다(my/households-lifecycle.js). 계정을 합칠 때는 옮기지 않는다(홈 구성과 같다 — 합친 뒤 한 번 다시 정한다).
// 주소: /my/analysis 는 오늘이 든 기간, cycle=<기간 첫날> 은 지난 기간, setup=payday 는 정하기 칸을 연 화면이다. 지금 기간은 cycle 이 없거나 빈 주소라(목록에서 고르면 빈 값이 붙는다) 다시 열어도 ‘지금’ 이다.
// 이 화면에서 pay* 는 결제수단(payTitle·payChart)이라 화면의 이름은 cycle* 로 쓴다.
// 방 전용 보기(카카오톡 단톡방에서 연 조회 전용 세션)는 저장할 수 없어 전환을 보이지 않고 1일 기준으로 그린다.
const PAYDAY_VIEW_PREFIX_V229184 = "payday-view:v1";
const PAYDAY_LIST_COUNT_V229184 = 12; // 이동 줄의 목록에 늘어놓는 최근 기간 수.
const PAYDAY_WEEKDAYS_V229184 = "일월화수목금토";
const PAYDAY_OFF_LABELS_V229184 = Object.freeze({ before: "앞 평일에 받아요", after: "다음 평일에 받아요", same: "날짜 그대로 볼게요" });
const PAYDAY_NOTICES_V229184 = Object.freeze({
  payday_day_required: "월급날을 골라 주세요.",
  payday_save_failed: "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  payday_save_busy: "다른 저장과 겹쳤어요. 지금 보이는 기준이 고른 것과 다르면 잠시 뒤 다시 눌러 주세요.",
  payday_save_unknown: "저장됐는지 확인하지 못했어요. 지금 보이는 기준이 고른 것과 다르면 2분쯤 뒤에 다시 눌러 주세요.",
});

function paydayViewKeyV229184(householdId = "", userId = "") {
  return `${PAYDAY_VIEW_PREFIX_V229184}:${householdId}:${userId}`;
}

// 저장된 한 줄. 없거나 풀 수 없으면 null(아직 정하지 않은 것과 같다).
function parsePaydayViewV229184(value) {
  let saved = null;
  try { saved = typeof value === "string" ? JSON.parse(value) : value; } catch (_) { saved = null; }
  const rule = paydayRuleV229184(saved);
  return rule ? { on: saved.on === true, rule } : null;
}

// 설정을 읽기 전에 정하는 것: 어느 달의 예산과 기록을 읽을지. 설정은 다른 읽기와 나란히 읽으므로 월급날 기준인지 아직 모르지만, 기간의 첫날만 알면 그 기간이 가장 많이 든 달을 정할 수 있다.
// 기록은 켜든 끄든 그 달까지만 읽고, 월급날 기준인 기간이 다음 달로 넘어가면 넘어간 날만 이어서 읽는다(아래 paydayAheadRangeV229184, my/insight-page.js).
function paydayReadPlanV229184(url, { today = "", roomView = false } = {}) {
  const asked = validMonth(url.searchParams.get("month")) || "";
  const cycle = roomView ? "" : paydayYmdV229184(url.searchParams.get("cycle"));
  const month = cycle ? paydayMonthOfStartV229184(cycle) : asked || today.slice(0, 7);
  return { asked, cycle, month, today, roomView, monthNext: nextMonthStart(month) };
}

// 이어 읽을 날 = 다음 달 첫날부터 그 기간의 끝까지. 기간이 그 달 안에서 끝나면 null 이라 요청이 늘지 않는다.
function paydayAheadRangeV229184({ period }, { monthNext }) {
  return period && period.next > monthNext ? { start: monthNext, end: period.next } : null;
}

function paydayUrlV229184(householdId, extra = {}) {
  const params = new URLSearchParams();
  if (householdId) params.set("household_id", String(householdId));
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, String(value));
  return `/my/analysis?${params.toString()}`;
}

// 그 기간을 여는 주소 값. 지금 기간은 cycle 을 붙이지 않는다.
function paydayCycleParamV229184(period, rule, today) {
  return period.start === paydayPeriodOfV229184(today, rule).start ? "" : period.start;
}

// 읽은 설정과 주소로 이 화면을 정한다. go 가 있으면 그리지 않고 그 주소로 한 번 넘긴다(주소와 화면이 늘 같은 기간·같은 달을 가리키게):
//  · 월급날 기준인데 지난 달을 month 로만 열었거나(다른 화면의 링크) cycle 이 기간의 첫날이 아니면 → 그 기간의 첫날 주소
//  · 지금 기간을 cycle 로 열었거나 앞날의 달·날짜면 → 지금 기간(cycle 없는 주소)
//  · 1일 기준인데 cycle 이 붙어 있으면 → 그 달 주소
// 넘어간 주소는 위 어디에도 걸리지 않으므로 되풀이되지 않는다. 설정을 읽지 못했으면(failed) 넘기지 않고 1일 기준으로 그린다 — 새로고침하면 그대로 이어진다.
function paydayViewStateV229184({ value = "", failed = false, plan, url }) {
  if (plan.roomView) return { shown: false, failed: false, saved: null, period: null, setup: false, notice: "", go: "" };
  const saved = failed ? null : parsePaydayViewV229184(value);
  const code = url.searchParams.get("err") || "";
  const state = { shown: true, failed, saved, period: null, setup: !failed && url.searchParams.get("setup") === "payday", notice: Object.hasOwn(PAYDAY_NOTICES_V229184, code) ? PAYDAY_NOTICES_V229184[code] : "", go: "" };
  if (failed) return state;
  const { asked, cycle, today, month } = plan;
  const thisMonth = today.slice(0, 7);
  const move = (extra) => {
    const params = new URLSearchParams(url.search);
    params.delete("month"); params.delete("cycle");
    for (const [key, one] of Object.entries(extra)) if (one) params.set(key, one);
    return `/my/analysis?${params.toString()}`;
  };
  if (!saved?.on) return cycle ? { ...state, go: move({ month }) } : state;
  const { rule } = saved;
  const live = paydayPeriodOfV229184(today, rule);
  if (!cycle && (!asked || asked === thisMonth)) return { ...state, period: live, live: true, rule, today };
  const wanted = cycle ? (cycle > today ? live : paydayPeriodOfV229184(cycle, rule)) : asked > thisMonth ? live : paydayPeriodForMonthV229184(asked, today, rule);
  if (wanted.start === live.start) return { ...state, go: move({}) };
  if (wanted.start !== cycle) return { ...state, go: move({ cycle: wanted.start }) };
  return { ...state, period: wanted, live: false, rule, today };
}

// 화면 스크립트에 넘기는 기간들. starts 는 기간 첫날을 옛것부터 늘어놓은 것이고 starts[at] 이 보고 있는 기간, 마지막은 그다음 기간의 첫날이다.
// since 는 가계부를 시작한 날(만든 날, 더 앞선 기록이 있으면 그 날) — 위 요약과 같은 날을 보고 견줄지 정한다.
function paydayClientCycleV229184({ period, rule, live }, since = "") {
  const starts = [];
  for (let shift = -(PAYDAY_LIST_COUNT_V229184 - 1); shift <= 1; shift += 1) starts.push(paydayPeriodV229184(paydayAddMonthsV229184(period.ym, shift), rule).start);
  return { starts, at: PAYDAY_LIST_COUNT_V229184 - 1, live, since };
}

// ---------- 저장
// 정하기 칸(월급날·쉬는 날 규칙을 함께 보냄)과 전환 단추(켜고 끄기만 보냄 — 저장된 월급날은 그대로)가 같은 주소로 온다. 내 보기만 바꾸는 일이라 그 가계부를 볼 수 있는
// 사람이면 조회 전용도 바꿀 수 있다. 방 전용 보기는 라우터가 세션을 떼고 넘기므로 로그인하지 않은 사람과 같다.
// 읽고 쓰는 일은 가계부 설정 잠금(챌린지 저장·가계부 지우기와 같은 잠금) 안에서 한다 — 전환 단추는 저장된 월급날을 그대로 다시 적으므로 다른 탭에서 방금 바꾼 월급날을
// 옛 값으로 되돌릴 수 있고, 지우는 중인 가계부에 설정 한 줄이 되살아날 수 있다. 쓰기를 보낸 뒤 결과를 모르면 잠금을 풀지 않고 시한(90초)에 맡긴다 — 늦게 도착한 저장이
// 그 뒤에 고른 월급날을 덮거나, 지운 가계부에 남지 않게(정산 표시와 같다).
// month 는 보던 달, cycle 은 보던 지난 기간의 첫날(지난 기간을 볼 때만)이다. 켜거나 월급날을 바꾸면 보던 기간의 가운데(첫날 + 15일)가 든 기간으로, 끄면 그 달로 돌아간다.
async function handlePaydayViewSaveV229184(request, env) {
  const path = "/my/payday-view/save";
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const text = (name) => String(form.get(name) || "").trim();
  const householdId = text("household_id"), month = validMonth(text("month")) || "", cycle = paydayYmdV229184(text("cycle")), on = text("on") === "1";
  const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path });
  if (failed) return redirectResponse("/app?err=household_role_check_failed");
  if (!role || ["pending", "blocked"].includes(role)) return redirectResponse("/app?err=household_scope");
  const today = formatDate(nowKstDate()), thisMonth = today.slice(0, 7);
  const monthOnly = month && month !== thisMonth ? { month } : {};
  const back = (extra = {}, hash = "") => redirectResponse(`${paydayUrlV229184(householdId, { ...(cycle ? { cycle } : monthOnly), ...extra })}${hash}`);
  const typed = form.has("day"), chosen = typed ? paydayRuleV229184({ day: text("day"), off: text("off") }) : null;
  if (typed && !chosen) return back({ setup: "payday", err: "payday_day_required" }, "#payday");
  const key = paydayViewKeyV229184(householdId, userId);
  let rule = null, writing = false;
  try {
    rule = await withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
      const next = chosen || parsePaydayViewV229184(await getSettingValueStrict(env, key))?.rule;
      if (!next) return null;
      assertFresh();
      writing = true;
      await saveSettingValue(env, key, JSON.stringify({ on, day: next.day, off: next.off }));
      return next;
    }, { keepLeaseOnError: (err) => writing && isUncertainStorageWrite(err) });
  } catch (err) {
    const detail = safeError(err);
    if (/settings_rmw_busy/.test(detail)) return back({ err: "payday_save_busy" });
    rememberOpsEvent({ kind: "my_payday_view_failed", severity: "warn", path, method: "POST", detail });
    if (!(writing && isUncertainStorageWrite(err))) return back({ err: "payday_save_failed" });
    // 저장됐는지 모르면 옛 월급날일 수도 새 월급날일 수도 있다 — 어느 쪽으로 읽어도 보던 기간이 열리게 첫날이 아니라 가운데 날로 돌아간다.
    return back({ ...(on && cycle ? { cycle: paydayAddDaysV229184(cycle, 15) } : {}), err: "payday_save_unknown" });
  }
  // 정한 적이 없는데 켜기만 왔다 → 정하기 칸을 연다. 정한 적이 없는데 끄기가 왔으면 이미 1일 기준이다.
  if (!rule) return on ? back({ setup: "payday" }, "#payday") : back();
  if (!on) return redirectResponse(paydayUrlV229184(householdId, monthOnly));
  const period = cycle ? paydayPeriodOfV229184(paydayAddDaysV229184(cycle, 15), rule) : paydayPeriodForMonthV229184(month && month < thisMonth ? month : thisMonth, today, rule);
  return redirectResponse(paydayUrlV229184(householdId, { cycle: paydayCycleParamV229184(period, rule, today) }));
}

// ---------- 그리기 (화면 CSS 는 1년 캐시 자산 assets/payday-view-css-v229184.js)
const paydayShortV229184 = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}`;
const paydayLongV229184 = (ymd) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8))}일`;
const paydayWeekdayNameV229184 = (ymd) => PAYDAY_WEEKDAYS_V229184[paydayWeekdayV229184(ymd)];
const paydayDayNameV229184 = (day) => (day === 31 ? "말일" : `${day}일`);
const paydayWonV229184 = (value) => `${numberWithCommas(Math.round(value))}원`;
// 해가 다른 지난 기간에는 해를 붙인다(12/24 ~ 1/24 는 해마다 있다).
const paydayYearV229184 = (period, live, today) => (live || period.start.slice(0, 4) === today.slice(0, 4) ? "" : `${period.start.slice(0, 4)}년 `);
const paydayRangeV229184 = (period, live, today) => `${paydayYearV229184(period, live, today)}${paydayShortV229184(period.start)} ~ ${paydayShortV229184(period.end)}`;

// 전환 줄. 단추에 붙인 secondary 는 화면 공용의 ‘보내는 단추는 파란 바탕’ 규칙을 비켜 간다 — 없으면 고르지 않은 쪽이 칠해져 둘 다 고른 것처럼 보인다. 고른 쪽은 이 화면을 다시 여는 링크라, 정하기 칸을 열어 둔 화면에서는 칸을 닫는다. 반대쪽은 저장하고 넘어가는 단추다 — 다음에 열 때도 그 기준이다.
function renderPaydayBarV229184({ state, householdId = "", month = "" }) {
  const { saved, period, setup, failed, notice } = state;
  const told = notice ? `<p class="cycleNotice" role="status">${escapeHtml(notice)}</p>` : "";
  if (failed) return `<p class="cycleNotice" role="status">월급날 보기 설정을 불러오지 못해 1일 기준으로 보여 드려요. 잠시 뒤 새로고침해 주세요.</p>${told}`;
  const cycle = period && !state.live ? period.start : "", here = period ? { cycle } : { month };
  const plain = escapeHtml(paydayUrlV229184(householdId, here)), open = escapeHtml(paydayUrlV229184(householdId, { ...here, setup: "payday" }));
  const link = (label, href, current) => `<a href="${href}"${current ? ' aria-current="true"' : ""}>${label}</a>`;
  const toggle = (label, on) => `<form method="post" action="/my/payday-view/save"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/>${paydaySeenFieldsV229184(month, cycle)}<input type="hidden" name="on" value="${on}"/><button type="submit" class="secondary">${label}</button></form>`;
  const first = period ? toggle("1일 기준", "0") : link("1일 기준", plain, !setup);
  const second = period ? link("월급날 기준", plain, true) : setup || !saved ? link("월급날 기준", `${open}#payday`, setup) : toggle("월급날 기준", "1");
  const rule = period ? `<span class="cycleRule">월급날 ${paydayDayNameV229184(saved.rule.day)}<a href="${open}#payday" aria-label="월급날 바꾸기">바꾸기</a></span>` : "";
  return `<div class="cycleBar"><div class="cycleSeg" role="group" aria-label="한 달을 나누는 기준">${first}${second}</div>${rule}</div>${setup ? renderPaydaySetupV229184({ rule: saved?.rule, householdId, month, cycle, close: plain, notice: told }) : told}`;
}

// 저장한 뒤 보던 자리로 돌아오게 함께 보내는 칸.
const paydaySeenFieldsV229184 = (month, cycle) => `<input type="hidden" name="month" value="${escapeHtml(month)}"/>${cycle ? `<input type="hidden" name="cycle" value="${escapeHtml(cycle)}"/>` : ""}`;

function renderPaydaySetupV229184({ rule = null, householdId = "", month = "", cycle = "", close = "", notice = "" }) {
  const days = Array.from({ length: 31 }, (_, index) => index + 1).map((day) => `<option value="${day}"${rule?.day === day ? " selected" : ""}>${paydayDayNameV229184(day)}</option>`).join("");
  const offs = PAYDAY_OFF_RULES_V229184.map((off) => `<label><input type="radio" name="off" value="${off}"${off === (rule?.off || "before") ? " checked" : ""}/><span>${PAYDAY_OFF_LABELS_V229184[off]}</span></label>`).join("");
  return `<section class="cycleSet" id="payday" aria-labelledby="cycleSetTitle"><div class="cycleSetHead"><h2 id="cycleSetTitle">월급날이 며칠인가요?</h2><a href="${close}">닫기</a></div><p>월급날부터 다음 월급날 전날까지를 한 달로 묶어 보여 드려요. 나에게만 이렇게 보이고, 예산과 정산은 바뀌지 않아요.</p>${notice}<form method="post" action="/my/payday-view/save"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/>${paydaySeenFieldsV229184(month, cycle)}<input type="hidden" name="on" value="1"/><label class="cycleSetDay"><span>월급날</span><select name="day" required>${rule ? "" : '<option value="" selected>골라 주세요</option>'}${days}</select></label><fieldset><legend>월급날이 쉬는 날이면</legend><div class="cycleSetOffs">${offs}</div></fieldset><button type="submit">월급날 기준으로 보기</button></form></section>`;
}

// 이동 줄(달 이동 줄과 같은 모양). 목록에서 고르면 ‘이동’ 단추가 나타나고, 단추를 눌러야 넘어간다(달 고르개와 같다 — 고르는 중에 넘어가지 않게).
function renderPaydayNavigatorV229184({ state, householdId = "" }) {
  const { period, rule, live, today } = state;
  const now = paydayPeriodOfV229184(today, rule);
  const listed = Array.from({ length: PAYDAY_LIST_COUNT_V229184 }, (_, index) => paydayPeriodV229184(paydayAddMonthsV229184(now.ym, -index), rule));
  if (!listed.some((one) => one.start === period.start)) listed.push(period);
  const options = listed.map((one, index) => `<option value="${index === 0 ? "" : one.start}"${one.start === period.start ? " selected" : ""}>${paydayRangeV229184(one, index === 0, today)}</option>`).join("");
  const before = paydayPeriodV229184(paydayAddMonthsV229184(period.ym, -1), rule), after = paydayPeriodV229184(paydayAddMonthsV229184(period.ym, 1), rule);
  const arrow = (one, inner, name) => `<a class="reportMonthArrow" href="${escapeHtml(paydayUrlV229184(householdId, { cycle: paydayCycleParamV229184(one, rule, today) }))}" aria-label="${name} ${paydayRangeV229184(one, one.start === now.start, today)}로 이동">${inner}</a>`;
  return `<nav class="reportMonthNav cycleNav" aria-label="월급 기간 이동">${arrow(before, "‹ <span>앞 기간</span>", "앞 기간")}<form method="get" action="/my/analysis" autocomplete="off"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><label><span>월급 기간</span><select name="cycle" aria-label="월급 기간" autocomplete="off">${options}</select></label><button type="submit">이동</button></form>${live ? '<a class="reportMonthArrow" role="link" aria-disabled="true" aria-label="다음 기간은 아직 없어요"><span>다음 기간</span> ›</a><span class="reportMonthCurrent" aria-current="date">이번 기간</span>' : `${arrow(after, "<span>다음 기간</span> ›", "다음 기간")}<a class="reportMonthCurrent" href="${escapeHtml(paydayUrlV229184(householdId))}">이번 기간</a>`}</nav><script>(function(){var nav=document.currentScript&&document.currentScript.previousElementSibling,pick=nav&&nav.querySelector("select");if(!pick)return;var start=pick.value;nav.classList.add("isAuto");pick.addEventListener("change",function(){nav.classList.toggle("isMonthChanged",pick.value!==start);});})();</script>`;
}

// 시작이나 다음 월급날이 적은 날짜와 다를 때의 까닭 한 줄.
function paydayMovedNotesV229184({ period, rule, live }) {
  const notes = [], from = paydayNominalV229184(period.ym, rule.day), next = paydayNominalV229184(paydayAddMonthsV229184(period.ym, 1), rule.day);
  const say = (ymd) => `${paydayLongV229184(ymd)} ${paydayWeekdayNameV229184(ymd)}요일`;
  if (period.start !== from) notes.push(`${paydayLongV229184(from)}은 쉬는 날이라 ${say(period.start)}부터 셌어요.`);
  if (period.next !== next) notes.push(`${paydayLongV229184(next)}은 쉬는 날이라 ${live ? `다음 월급날은 ${say(period.next)}이에요.` : `${say(period.end)}까지 셌어요.`}`);
  return notes;
}

// 기간 요약의 숫자. 쓴 돈·들어온 돈은 그 기간의 기록 전부(오늘 뒤 날짜로 미리 적은 것 포함 — 1일 기준 요약과 같다. 포함했으면 그 칸에 적는다)이고, 앞 기간과의 비교는 오늘까지만 센다.
// 비교는 가계부를 만든 날(더 앞선 기록이 있으면 그 날)이 앞 기간의 첫날보다 뒤면 하지 않는다 — 기록하지 않은 날과 견주면 늘 ‘더 썼어요’ 가 된다.
function paydaySummaryV229184({ period, rule, live, today }, rows = [], startedOn = "") {
  const sum = (income, from, to) => rows.reduce((total, row) => {
    const date = String(row.transaction_date || "").slice(0, 10);
    return (row.type === "income") === income && date >= from && date <= to ? total + Number(row.amount || 0) : total;
  }, 0);
  const seenEnd = live ? today : period.end;
  const expense = sum(false, period.start, period.end), income = sum(true, period.start, period.end), seen = sum(false, period.start, seenEnd);
  const compare = paydayCompareWindowV229184(period, today, rule);
  const comparable = !compare.early && !(startedOn && startedOn > compare.start);
  const previous = comparable ? sum(false, compare.start, compare.end) : 0;
  return {
    expense, income, balance: income - expense, planned: expense - seen, plannedIncome: income - sum(true, period.start, seenEnd),
    compare: comparable && previous > 0 ? { ...compare, amount: previous, gap: seen - previous } : null,
    nth: paydayDayGapV229184(period.start, seenEnd) + 1, left: live ? paydayDayGapV229184(today, period.next) : 0,
  };
}

function renderPaydaySummaryV229184({ state, rows = [], householdId = "", month = "", startedOn = "", refundNote = "" }) {
  const { period, live, today } = state, data = paydaySummaryV229184(state, rows, startedOn);
  const hasIncome = data.income > 0, percent = hasIncome ? Math.round(data.expense / data.income * 100) : 0;
  const rate = hasIncome ? Math.min(100, percent) : Math.round(data.nth / period.days * 100);
  const query = `month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  const early = (value) => (value > 0 ? ` · 미리 적은 ${paydayWonV229184(value)} 포함` : "");
  const tiles = [
    [`쓴 돈${early(data.planned)}`, paydayWonV229184(data.expense)],
    [`들어온 돈${early(data.plannedIncome)}`, hasIncome ? paydayWonV229184(data.income) : "적은 수입 없음"],
    [hasIncome && data.balance < 0 ? "더 쓴 돈" : "남은 돈", hasIncome ? paydayWonV229184(Math.abs(data.balance)) : "–"],
    live ? [`다음 월급날 ${paydayShortV229184(period.next)}(${paydayWeekdayNameV229184(period.next)})`, `${data.left}일 남음`] : ["하루 평균 쓴 돈", paydayWonV229184(data.expense / period.days)],
  ];
  const lines = [], perDay = data.left > 1 ? Math.floor(data.balance / data.left / 100) * 100 : 0;
  if (live && hasIncome && data.balance > 0) {
    if (data.left === 1) lines.push("내일이 월급날이에요.");
    else if (perDay > 0) lines.push(`남은 돈을 다음 월급날까지 나누면 하루 <b>${paydayWonV229184(perDay)}</b>이에요.${data.plannedIncome > 0 ? " 미리 적은 수입까지 넣은 금액이에요." : ""}`);
  }
  if (!hasIncome) lines.push(live ? "월급을 수입으로 적어 두면 남은 돈과 하루에 쓸 수 있는 돈도 보여 드려요." : "월급을 수입으로 적어 두면 남은 돈도 보여 드려요.");
  if (data.compare) {
    const { start, end, whole, gap } = data.compare;
    const name = whole ? "앞 기간" : `지난달 ${Number(end.slice(8))}일까지`;
    lines.push(`${name}(${paydayShortV229184(start)} ~ ${paydayShortV229184(end)})${gap === 0 ? "과 같은 금액을 썼어요." : `보다 <b>${paydayWonV229184(Math.abs(gap))}</b> ${gap < 0 ? "덜" : "더"} 썼어요.`}`);
  }
  const why = paydayMovedNotesV229184(state);
  const gauge = hasIncome ? [percent > 999 ? "999%+" : `${percent}%`, "쓴 비율", `들어온 돈 ${paydayWonV229184(data.income)} 기준`] : [live ? `${data.nth}일째` : `${period.days}일`, live ? `${period.days}일 가운데` : "이 기간", `${paydayLongV229184(period.start)}부터`];
  return `<section class="reportCockpit cycleSummary" aria-labelledby="cycleTitle"><div class="reportCockpitHead"><div><span>월급 기간 요약</span><h2 id="cycleTitle">${paydayYearV229184(period, live, today)}${paydayLongV229184(period.start)} ~ ${paydayLongV229184(period.end)}</h2></div><a href="${escapeHtml(`/app?${query}&view=calendar#calendar`)}">거래 캘린더 보기</a></div>${why.length ? `<p class="cycleWhy">${why.join(" ")}</p>` : ""}<div class="reportCockpitGrid"><div class="reportPace"><div class="reportGauge" style="--report-rate:${rate}%"><div><b>${gauge[0]}</b><span>${gauge[1]}</span></div></div><p>${gauge[2]}</p></div><div class="reportKpis">${tiles.map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join("")}</div></div>${lines.length ? `<div class="reportInsight"><span aria-hidden="true">✦</span><div>${lines.map((line) => `<p>${line}</p>`).join("")}</div></div>` : ""}<p class="cycleFoot">${refundNote}예산은 1일부터 말일까지 기준이라 여기에는 나오지 않아요. <a href="${escapeHtml(`/budgets?${query}`)}">예산 보기</a></p></section>`;
}
// @build:exports-start
export {
  handlePaydayViewSaveV229184, paydayAheadRangeV229184, paydayClientCycleV229184,
  paydayReadPlanV229184, paydayViewKeyV229184, paydayViewStateV229184, renderPaydayBarV229184,
  renderPaydayNavigatorV229184, renderPaydaySummaryV229184,
};
// @build:exports-end
