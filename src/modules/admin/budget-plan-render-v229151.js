// @build:imports-start
import { safeArray } from "./backup-compare.js";
import { budgetStatusLabel } from "../domain/budgets.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.151 예산 화면(/budgets) 개편 — ‘이번 달 계획’ 의 그리기 조각. 숫자는 모두 budgetCenterSummary(domain/budgets.js)가 만든 값을 옮겨 놓기만 한다
// (새로 셈하는 것은 막대의 길이 비율과 ‘예상 수입 − 지출 예산’ 뺄셈 하나뿐이다).
// 홈(V22.9.150)과 같은 문법: 큰 숫자 하나 → 문장 → 그림 → 밑줄 값. 카드마다 강조 하나, 빨강은 예산을 넘었을 때만, 색만으로 말하지 않는다(상태는 글로도).
// - 머리 카드: 남은 예산(큰 숫자) → ‘예산 N원 가운데 M원(P%)을 썼어요’ → 두 줄 눈금 막대(들어온 돈 / 지출 예산 — 같은 눈금) → 밑줄(예상 수입·지출 예산·계획 차액 — V22.9.159 W8 전 이름 ‘계획상 남는 돈’).
// - 분류별 한도: 목록(쓴 돈 / 한도 · 막대 · 남음). 전체 예산 한 줄(__total — 카카오톡 ‘월 예산 …’ 으로도 정한다)만 있는 가계부에는 그 사실과 한 칸짜리 고치기.
// - 들어오는 돈: 예상 수입 종류마다 실제 들어온 돈(이름이 같은 수입 분류)을 한 줄에. 예상에 없던 수입 분류는 따로 줄.
// 금액 가리기: 숫자와 ‘원’ 이 한 글 조각이면 공용 스크립트가 싸고(‘N원’), 큰 숫자만 단위 표식(data-ab-num-unit)을 단다. 첫 그림 흐림은 화면 CSS 의 목록.

const plWonV229151 = (value) => `${numberWithCommas(value)}원`;
// 금액 가리기의 첫 그림 흐림은 금액이 든 글에만 건다(공용 스크립트는 금액을 찾은 자리에만 ‘준비됨’ 을 달아, 금액 없는 안내 글이 흐린 채 남았다 — 재검토).
const plWonClsV229151 = (text) => (/\d[\d,]*\s*원/.test(String(text || "").replace(/<[^>]*>/g, "")) ? " has-won" : "");
const plPctV229151 = (value, digits = 1) => `${Math.max(0, Math.min(100, Number(value) || 0)).toFixed(digits).replace(/\.0+$/, "")}%`;

// 머리 카드의 값(검사가 같은 값을 읽는다).
function budgetPlanHeroModelV229151({ center = null, elapsedRate = null } = {}) {
  const total = Number(center?.totalBudget || 0);
  const spent = Number(center?.budget?.budgetedExpense || 0);
  const expense = Number(center?.budget?.expense || 0);
  const remaining = Number(center?.budget?.remaining || 0);
  const rate = Number(center?.budget?.rate || 0);
  const uncovered = Number(center?.budget?.uncoveredExpense || 0);
  const incomePlan = Number(center?.incomeBudget || 0);
  const incomeActual = Number(center?.actualIncome || 0);
  // 초과는 반올림 사용률이 아니라 실제 금액으로(V22.9.37 감사 D11 과 같은 기준).
  const state = !total ? "" : spent > total ? "over" : spent === total ? "spent" : rate >= 85 ? "warn" : "";
  const outValue = total ? spent : expense;
  const scale = Math.max(incomePlan, incomeActual, total, outValue, 0);
  const lane = (value, plan) => {
    const longest = Math.max(value, plan, 0);
    return { value, plan, track: scale ? (longest / scale) * 100 : 0, fill: longest ? (Math.max(0, value) / longest) * 100 : 0, planAt: plan && value > plan ? (plan / value) * 100 : null };
  };
  const income = incomePlan || incomeActual ? lane(incomeActual, incomePlan) : null;
  const out = total || outValue > 0 ? lane(outValue, total) : null;
  // 오늘 눈금: 이번 달이고 예산이 있을 때만. 한도 길이 안에서의 자리(넘긴 달은 한도가 막대의 일부다).
  const todayAt = out && total && elapsedRate != null ? Math.max(0, Math.min(1, elapsedRate)) * (total / Math.max(total, outValue)) * 100 : null;
  return { total, spent, expense, remaining, rate, uncovered, incomePlan, incomeActual, state, income, out, todayAt, net: incomePlan && total ? incomePlan - total : null };
}

function renderBudgetPlanHeroV229151({ center = null, monthLabel = "이번 달", elapsedRate = null, refundNote = "", readFailed = false, refundFailed = false } = {}) {
  // 예산을 읽지 못한 화면: ‘없음’ 이 아니라 ‘확인 불가’(V151 Codex P1 — 예전 그림은 ‘아직 없음’·‘지출 예산이 없어요’ 였다).
  if (readFailed) return `<section class="k2Card pl2Hero is-empty" aria-labelledby="pl2HeroT"><div class="k2Top"><p class="k2Eyebrow" id="pl2HeroT">${escapeHtml(monthLabel)} 남은 예산</p></div><p class="k2Big is-text"><b>확인 불가</b></p><p class="pl2Say">예산을 불러오지 못했어요. 저장된 예산은 그대로이니 잠시 뒤 새로고침해 주세요.</p></section>`;
  const m = budgetPlanHeroModelV229151({ center, elapsedRate });
  // 환불 차감을 읽지 못하면 쓴 돈이 차감 전 금액이다(실제 쓴 돈은 그보다 작거나 같다). 그 금액으로 매긴 넘음·다 씀·거의 다 씀은 실제와 다를 수 있어
  // 상태 표와 색을 달지 않고, 차감 전 금액으로 예산이 남지 않았으면 단정하는 문장 대신 까닭을 적는다(홈 V22.9.150 과 같은 기준 — V151 Codex P1).
  const refundUnsure = Boolean(refundFailed) && m.total > 0 && m.spent >= m.total;
  if (refundFailed) m.state = "";
  const refundLine = refundFailed ? "환불 차감을 확인하지 못했어요. 쓴 돈과 들어온 돈은 차감 전 금액이에요." : refundNote;
  const chip = { over: ["is-over", "예산을 넘었어요"], spent: ["is-warn", "예산을 다 썼어요"], warn: ["is-warn", "거의 다 썼어요"] }[m.state] || null;
  const cls = m.state === "over" ? " is-over" : m.state ? " is-warn" : "";
  const head = `<div class="k2Top"><p class="k2Eyebrow" id="pl2HeroT">${escapeHtml(monthLabel)} 남은 예산</p>${chip ? `<span class="k2Chip ${chip[0]}">${chip[1]}</span>` : ""}</div>`;
  if (!m.total) {
    // 예산이 없는 달: 남은 예산을 지어내지 않는다. 들어온 돈·쓴 돈 막대는 그대로 보인다.
    const lanes = renderBudgetPlanLanesV229151(m, monthLabel);
    return `<section class="k2Card pl2Hero is-empty" aria-labelledby="pl2HeroT">${head}<p class="k2Big is-text"><b>아직 없음</b></p><p class="pl2Say">예산을 정하면 남은 돈이 이 자리에 보여요.</p>${refundFailed ? `<p class="pl2Aside">${escapeHtml(refundLine)}</p>` : ""}${lanes}</section>`;
  }
  const say = refundUnsure
    ? "환불 차감을 확인하지 못했어요. 남은 예산과 사용률은 차감 전 금액으로 셈한 값이에요. 예산이 남았는지는 잠시 뒤 새로고침해 확인해 주세요."
    : m.state === "over"
    ? `예산 <b>${plWonV229151(m.total)}</b>보다 <mark>${plWonV229151(m.spent - m.total)}</mark> 더 썼어요.`
    : m.state === "spent" ? `예산 <b>${plWonV229151(m.total)}</b>을 모두 썼어요.`
      : `예산 <b>${plWonV229151(m.total)}</b> 가운데 <mark>${plWonV229151(m.spent)}</mark>(${numberWithCommas(m.rate)}%)을 썼어요.`;
  const asides = [
    m.uncovered ? `예산 밖 지출 ${plWonV229151(m.uncovered)}은 따로예요 — 예산을 정한 분류만 사용률에 들어가요.` : "",
    refundUnsure ? "" : refundLine,
  ].filter(Boolean).map((text) => `<p class="pl2Aside${plWonClsV229151(text)}">${escapeHtml(text)}</p>`).join("");
  const foot = `<dl class="k2Foot"><div><dt>예상 수입</dt><dd${m.incomePlan ? "" : ' class="is-muted"'}>${m.incomePlan ? plWonV229151(m.incomePlan) : "없음"}</dd></div>`
    + `<div><dt>지출 예산</dt><dd>${plWonV229151(m.total)}</dd></div>`
    // V22.9.159 W8: 셋째 칸은 계획끼리의 차이다(예상 수입 − 지출 예산 — 쓴 돈과 상관없다). ‘계획상 남는 돈’ 이라 하면 예산을 넘긴 달에도 ‘남는 돈 1,900,000원’ 으로
    // 읽혀 큰 숫자(남은 예산)와 헷갈렸다. 이름에 식을 함께 적는다.
    + `<div><dt>계획 차액(예상 수입 − 지출 예산)</dt><dd${m.net == null ? ' class="is-muted"' : ""}>${m.net == null ? "예상 수입을 정하면 보여요" : plWonV229151(m.net)}</dd></div></dl>`;
  return `<section class="k2Card pl2Hero${cls}" aria-labelledby="pl2HeroT">${head}`
    + `<p class="k2Big${numberWithCommas(m.remaining).length >= 11 ? " is-long" : ""}"><b data-ab-num="${m.remaining}" data-ab-num-unit="원" data-ab-num-label="${escapeHtml(monthLabel)} 남은 예산">${numberWithCommas(m.remaining)}</b><small>원</small></p>`
    + `<p class="pl2Say${plWonClsV229151(say)}">${say}</p>${asides}${renderBudgetPlanLanesV229151(m, monthLabel)}${foot}</section>`;
}

// 두 줄 눈금 막대: 들어온 돈(실제 / 예상)과 지출 예산(쓴 돈 / 한도)을 같은 눈금에. 그림 하나로 읽히게 이름표를 단다.
function renderBudgetPlanLanesV229151(m, monthLabel = "이번 달") {
  if (!m.income && !m.out) return "";
  const lanes = [];
  const labels = [];
  if (m.income) {
    const { value, plan } = m.income;
    labels.push(plan ? `들어온 돈 ${plWonV229151(value)}, 예상 수입 ${plWonV229151(plan)}` : `들어온 돈 ${plWonV229151(value)}`);
    lanes.push(`<div class="pl2Lane is-in"><div class="pl2LaneTop"><span>들어온 돈</span><span>${plan ? `<b data-ab-num-unit="원">${numberWithCommas(value)}</b> / ${plWonV229151(plan)}` : `<b>${plWonV229151(value)}</b>`}</span></div>`
      + `<div class="pl2Track" style="--t:${plPctV229151(m.income.track)}"><i style="--f:${plPctV229151(m.income.fill)}"></i>${m.income.planAt == null ? "" : `<s style="--p:${plPctV229151(m.income.planAt)}"></s>`}</div></div>`);
  }
  if (m.out) {
    const { value, plan } = m.out;
    const state = m.state === "over" ? " is-over" : m.state ? " is-warn" : "";
    labels.push(plan ? `예산 쓴 돈 ${plWonV229151(value)}, 지출 예산 ${plWonV229151(plan)}` : `${monthLabel} 지출 ${plWonV229151(value)}`);
    lanes.push(`<div class="pl2Lane is-out${state}"><div class="pl2LaneTop"><span>${plan ? "지출 예산" : `${escapeHtml(monthLabel)} 지출`}</span><span>${plan ? `<b data-ab-num-unit="원">${numberWithCommas(value)}</b> / ${plWonV229151(plan)}` : `<b>${plWonV229151(value)}</b>`}</span></div>`
      + `<div class="pl2Track" style="--t:${plPctV229151(m.out.track)}"><i style="--f:${plPctV229151(m.out.fill)}"></i>${m.out.planAt == null ? "" : `<s style="--p:${plPctV229151(m.out.planAt)}"></s>`}${m.todayAt == null ? "" : `<u style="--n:${plPctV229151(m.todayAt)}"></u>`}</div></div>`);
  }
  const key = m.todayAt == null ? "" : `<p class="pl2LaneKey"><span>오늘까지 한 달의 ${numberWithCommas(Math.round((m.todayAt / 100) * (Math.max(m.total, m.out.value) / m.total) * 100))}%가 지났어요</span></p>`;
  return `<div class="pl2Lanes" role="img" aria-label="${escapeHtml(labels.join(". "))}">${lanes.join("")}</div>${key}`;
}

// 예산 밖에서 쓴 분류(분류별 예산일 때만): 예산 계산(budgetSummary)과 같은 셈 — 지출 행을 분류 이름(normalizeText)으로 모으고, 연결한 환불은 그 분류에서
// 0원까지만 뺀다 — 으로 예산 분류(coveredCategories)에 들지 않는 분류만 남긴다. 화면은 이 합이 머리 카드의 ‘예산 밖 지출’ 과 원 단위로 같을 때만 쓴다.
function budgetPlanOutsideV229151({ rows = [], center = null, refundDeductions = [] } = {}) {
  if (center?.budget?.basis !== "category") return [];
  const covered = new Set(safeArray(center.budget.coveredCategories).map((name) => normalizeText(name)));
  const sums = Object.create(null);
  const names = Object.create(null);
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const key = normalizeText(row.category || "기타");
    sums[key] = (sums[key] || 0) + Number(row.amount || 0);
    if (!names[key]) names[key] = String(row.category || "기타");
  }
  for (const entry of safeArray(refundDeductions)) {
    if (!entry || !(Number(entry.amount) > 0)) continue;
    const key = normalizeText(entry.category || "기타");
    if (sums[key]) sums[key] = Math.max(0, sums[key] - Number(entry.amount));
  }
  return Object.keys(sums).filter((key) => !covered.has(key) && sums[key] > 0).map((key) => ({ category: names[key] || key, spent: sums[key] })).sort((a, b) => b.spent - a.spent);
}

// V22.9.171 C-1: 분류에 없는 이름의 한도 줄을 알린다(note = settings/categories-keywords.js userCategoryBudgetNoteV229171 — 사용자 분류를 읽지 못했으면 null 이라 말하지 않는다).
//  · 넣을 수 있는 이름: 고칠 수 있는 사람(canEdit)에게는 ‘계획을 한 번 더 저장하면 분류로 들어간다’ — 남은 자리(30개)가 모자라면 그 말 대신 지우라는 말. 구성원에게는
//    소유자·관리자가 저장하면 들어간다고만 한다(Codex 처음 검토 P2 — 예전에는 구성원에게도 직접 더하라고 했다). 분류·키워드 화면 길은 고칠 수 있는 사람에게만(categoryHref).
//  · 이름 꼴 때문에 넣을 수 없는 이름(금액으로 읽힘·결제수단 말뿐·글자 없음 등): 이름을 바꾸라고 한다. · 수입 분류와 같은 이름: 지출 한도에는 기록이 들지 않는다고 한다.
// 이름은 줄마다 다섯까지.
// Codex 재검토 P2: 카톡·웹 기록이 ‘이 이름으로 분류되지 않는’ 줄이라고 쓴다(예전 글 ‘기록이 들지 않는 줄’ 은 같은 이름으로 고쳐 둔 지난 기록이 셈에 든 줄 바로 아래에서
// 맞지 않았다). 30개가 찬 가계부의 구성원에게 ‘저장하면 들어간다’ 고 하지 않고, 구성원에게 줄 이름을 바꿔 저장하라고 하지 않는다(구성원은 예산을 저장할 수 없다).
// rename = 분류와 빈칸·대소문자만 다른 줄 — 다음 저장이 분류 이름으로 맞춘다.
function budgetPlanLooseNoteV229171(note = null, { canEdit = false, categoryHref = "" } = {}) {
  if (!note) return "";
  const names = (list) => { const items = safeArray(list).map((name) => String(name || "")).filter(Boolean); return `<b>${items.slice(0, 5).map((name) => escapeHtml(name)).join(" · ")}</b>${items.length > 5 ? ` 그 밖 ${numberWithCommas(items.length - 5)}개` : ""}`; };
  const link = categoryHref ? ` <a href="${escapeHtml(categoryHref)}">분류·키워드</a> 화면에서 직접 더하거나 지울 수 있어요.` : "";
  const ask = "소유자·관리자에게 부탁해 주세요.";
  let html = "";
  if (safeArray(note.addable).length) {
    const how = note.full ? (canEdit ? "분류는 30개까지라 다 넣을 수 없어요. 쓰지 않는 분류를 지운 뒤 계획을 다시 저장해 주세요." : `분류는 30개까지라 다 넣을 수 없어요. 쓰지 않는 분류를 지우는 일은 ${ask}`)
      : canEdit ? "계획을 한 번 더 저장하면 이 이름들이 이 가계부의 분류로 들어가요." : "소유자·관리자가 계획을 저장하면 이 이름들이 이 가계부의 분류로 들어가요.";
    html += `<p class="pl2Out pl2Loose">분류에 없는 이름이라 카톡·웹 기록이 이 이름으로 분류되지 않는 줄: ${names(note.addable)}. ${how}${link}</p>`;
  }
  const renamed = safeArray(note.rename).filter((pair) => Array.isArray(pair) && pair[0] && pair[1]);
  if (renamed.length) {
    const pairs = `<b>${renamed.slice(0, 5).map(([from, to]) => `${escapeHtml(from)} → ${escapeHtml(to)}`).join(" · ")}</b>${renamed.length > 5 ? ` 그 밖 ${numberWithCommas(renamed.length - 5)}개` : ""}`;
    html += `<p class="pl2Out pl2Loose">분류 이름과 빈칸·대소문자만 달라 그 분류의 기록이 셈에 들지 않는 줄: ${pairs}. ${canEdit ? "계획을 한 번 더 저장하면 분류 이름으로 맞춰요." : "소유자·관리자가 계획을 저장하면 분류 이름으로 맞춰요."}</p>`;
  }
  if (safeArray(note.invalid).length) html += `<p class="pl2Out pl2Loose">분류 이름으로 쓸 수 없는 줄(금액·결제수단으로 읽히는 이름 등)이라 카톡·웹 기록이 이 이름으로 분류되지 않아요: ${names(note.invalid)}. ${canEdit ? "줄 이름을 바꿔 저장해 주세요." : `줄 이름을 바꾸는 일은 ${ask}`}</p>`;
  if (safeArray(note.income).length) html += `<p class="pl2Out pl2Loose">수입 분류와 같은 이름이라 지출 한도에는 기록이 들지 않는 줄: ${names(note.income)}.</p>`;
  return html;
}

// V22.9.182: 예산이 하나도 없는 달의 ‘앞 달 예산 복사’ 카드. center = 앞 달 줄만으로 만든 budgetCenterSummary — 복사한 뒤 머리 카드가 보일 숫자와 같다(분류별 한도가 있으면 그 합계, 없으면
// 전체 예산 한 줄 · 예상 수입 합계). 앞 달에 예산이 없으면 빈 글이다. 언제 보이는지는 부르는 곳(admin/budget-center-recurring.js)이 정한다. 저장은 my/groups-budget-bulk.js
// handleMyBudgetCopyV229182. 달은 늘 이름(‘12월’·‘1월’)으로 적는다.
function renderBudgetCopyCardV229182({ center = null, month = "", previousMonth = "", householdId = "" } = {}) {
  const total = Number(center?.totalBudget || 0);
  const income = Number(center?.incomeBudget || 0);
  if (!total && !income) return "";
  const from = `${Number(String(previousMonth).slice(5, 7))}월`, to = `${Number(String(month).slice(5, 7))}월`;
  const lines = budgetPlanSumLinesV229183(center);
  return `<section class="k2Card" id="budgetCopy" aria-labelledby="pl2CopyT"><div class="k2Head"><h2 id="pl2CopyT">${from} 예산 복사</h2></div>`
    + `<p class="pl2Out has-won" style="margin:0">${to} 예산이 아직 없어요. ${from}에 정한 예산을 그대로 넣을 수 있어요.<br/>${lines.join("<br/>")}</p>`
    + `<form method="post" action="/my/budget-copy/save" style="margin:12px 0 0"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><button class="pl2Save" type="submit">${from} 예산을 ${to}에 복사</button></form>`
    + `<p class="pl2Hint" style="margin:10px 0 0">복사한 뒤 금액을 고칠 수 있어요. ${from} 예산은 그대로 있어요.</p></section>`;
}

// 예산 한 벌의 금액 두 줄(지출·예상 수입) — 앞 달 복사 카드와 매달 같은 예산 카드가 함께 쓴다. center = 그 줄만으로 만든 budgetCenterSummary.
function budgetPlanSumLinesV229183(center = null) {
  const total = Number(center?.totalBudget || 0), income = Number(center?.incomeBudget || 0);
  const plans = safeArray(center?.budget?.categoryAlerts).map((item) => ({ name: String(item.category || ""), amount: Number(item.budget || 0) })).sort((a, b) => b.amount - a.amount);
  const top = plans.slice(0, 3).map((row) => `${escapeHtml(row.name)} ${plWonV229151(row.amount)}`).join(" · ");
  return [
    !total ? "" : plans.length ? `<b>지출 ${plWonV229151(total)}</b> — ${top}${plans.length > 3 ? ` · 그 밖 ${numberWithCommas(plans.length - 3)}개` : ""}` : `<b>전체 예산 ${plWonV229151(total)}</b> 한 줄`,
    income ? `<b>예상 수입 ${plWonV229151(income)}</b>` : "",
  ].filter(Boolean);
}

// V22.9.183 매달 같은 예산 카드. card = my/monthly-budget-v229183.js monthlyBudgetCardV229183 의 결과(null 이면 빈 글), center = card.rows 만으로 만든 budgetCenterSummary. 언제 보이는지는 부르는 곳
// (admin/budget-center-recurring.js)이 정한다: 예산을 고칠 수 있는 사람이 이번 달이나 그 뒤 달을 볼 때. 켜져 있고 그 달이 비었으면(empty) 앞 달 복사 카드의 자리에, 나머지는 ‘들어오는 돈’ 아래에 온다.
// 꾸밈은 지금 있는 클래스와 줄 안 모양만 쓴다(화면 CSS 는 1년 캐시 자산이라 그대로 둔다). ‘켜짐’ 표시가 b 인 까닭: .k2Head > span 규칙이 색을 덮는다.
// 단추의 배경·글자색·테두리에만 !important 를 붙인다: 화면 공통 CSS 가 모든 보내기 단추(button[type="submit"])를 !important 로 꽉 찬 파란 단추로 만들어, 그냥 적으면 [끄기] 까지 파랗게 나온다.
const PL2_SOFT_BUTTON_V229183 = "width:100%;min-height:44px;margin:0;padding:0 16px;border:0!important;border-radius:14px;background:color-mix(in srgb,var(--k-brand) 12%,var(--k-surf))!important;color:var(--k-acc)!important;font:inherit;font-size:15.5px;font-weight:700;box-shadow:none;cursor:pointer";
const PL2_QUIET_BUTTON_V229183 = "min-height:44px;margin:0;padding:0 18px;border:1px solid var(--k-line)!important;border-radius:14px;background:transparent!important;color:var(--k-ink)!important;font:inherit;font-size:14.5px;font-weight:600;box-shadow:none;cursor:pointer";
function renderMonthlyBudgetCardV229183({ card = null, center = null, month = "", householdId = "" } = {}) {
  if (!card) return "";
  const monthOf = (ym) => `${Number(String(ym).slice(5, 7))}월`, name = monthOf(month), on = card.kind !== "off";
  const form = (action, label, style, button) => `<form method="post" action="/my/monthly-budget/${action}" style="${style}"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><button ${button} type="submit">${label}</button></form>`;
  const soft = `style="${PL2_SOFT_BUTTON_V229183}"`, off = form("off", "끄기", "margin:0", `style="${PL2_QUIET_BUTTON_V229183}"`);
  const box = (html) => `<p class="pl2Out has-won" style="margin:0">${html}</p>`, hint = (text) => `<p class="pl2Hint" style="margin:10px 0 0">${text}</p>`;
  const say = (html) => `<p class="pl2Say${plWonClsV229151(html)}" style="margin:12px 0 0;font-size:15px">${html}</p>`;
  const row = (html) => `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0">${html}</div>`;
  const sum = budgetPlanSumLinesV229183(center);
  let body;
  if (card.kind === "off") {
    const short = sum.map((line) => line.split(" — ")[0]).join(" · ");
    body = box(`켜 두면 ${name} 예산이 다음 달부터 저절로 들어가요.<br/>${short}`) + form("save", `${name} 예산을 매달 쓰기`, "margin:12px 0 0", soft) + hint("달이 바뀌기 3일 전부터, 예산이 비어 있는 다음 달에만 넣어요.");
  } else if (card.kind === "empty") {
    const when = card.passed ? `다음에 저절로 넣는 달은 <b>${monthOf(card.next.month)}</b>이에요.` : `<b>${card.next.when}</b>에 저절로 들어가요.`;
    body = box(`${name} 예산이 아직 없어요. ${when}<br/>${sum.join("<br/>")}`) + row(form("fill", `${name}에 지금 넣기`, "flex:1 1 200px;margin:0", 'class="pl2Save"') + off) + hint(`지금 넣은 뒤 ${name} 금액만 따로 고쳐도 돼요.`);
  } else if (card.kind === "diff") {
    const shown = card.diff.slice(0, 3).map((item) => `${escapeHtml(item.name)} ${item.from ? plWonV229151(item.from) : "없음"} → <b>${item.to ? plWonV229151(item.to) : "없음"}</b>`).join(" · ");
    body = box(sum.join("<br/>")) + say(`${name} 예산과 달라요 — ${shown}${card.diff.length > 3 ? ` · 그 밖 ${numberWithCommas(card.diff.length - 3)}개` : ""}`)
      + row(form("save", `${name} 예산으로 바꾸기`, "flex:1 1 200px;margin:0", soft) + off) + hint(`그대로 두면 ${name}만 다르게 쓰고, 다음에 넣는 달에는 위 금액이 들어가요.`);
  } else {
    body = box(sum.join("<br/>")) + say(`${monthOf(card.next.month)} 예산이 비어 있으면 <b>${card.next.when}</b>에 넣어요.`) + row(off);
  }
  return `<section class="k2Card" id="monthlyBudget"${card.kind === "empty" ? "" : ' style="grid-column:1/-1"'} aria-labelledby="pl2MonthlyT"><div class="k2Head"><h2 id="pl2MonthlyT">매달 같은 예산</h2>${on ? '<b class="k2Chip">켜짐</b>' : ""}</div>${body}</section>`;
}

// 분류별 한도 목록. expensePlans = 저장된 한도 행(이름·금액), center.budget.categoryAlerts = 분류마다 쓴 돈.
// V22.9.182: next = { href, label } 이면 지출 예산이 있는 카드 끝에 다음 달 예산 화면으로 가는 링크를 둔다.
function renderBudgetPlanCatsV229151({ center = null, expensePlans = [], legacyTotal = null, canEdit = false, monthLabel = "이번 달", totalFormHtml = "", outside = [], readFailed = false, refundFailed = false, unregistered = null, categoryHref = "", next = null } = {}) {
  if (readFailed) return `<section class="k2Card pl2Cats" aria-labelledby="pl2CatsT"><div class="k2Head"><h2 id="pl2CatsT">지출 예산</h2></div><p class="pl2Empty">지출 예산을 불러오지 못했어요.<br/>잠시 뒤 새로고침해 주세요.</p></section>`;
  const alerts = safeArray(center?.budget?.categoryAlerts);
  const plans = safeArray(expensePlans).map((row) => {
    const usage = alerts.find((item) => item.category === row.name) || alerts.find((item) => normalizeText(item.category) === normalizeText(row.name)) || { spent: 0, rate: 0 };
    const amount = Number(row.amount || 0);
    const spent = Number(usage.spent || 0);
    return { name: String(row.name || ""), amount, spent, rate: Number(usage.rate || 0), over: spent > amount, label: budgetStatusLabel(Math.min(99, Number(usage.rate || 0)), spent, amount) };
  }).sort((a, b) => Number(b.over) - Number(a.over) || b.rate - a.rate || b.spent - a.spent);
  const edit = canEdit ? `<a href="#plan" data-pl2-edit>고치기</a>` : "";
  const legacy = Number(legacyTotal?.amount || 0);
  let body;
  if (plans.length) {
    body = `<ol class="pl2Rows">${plans.map((row) => {
      // 환불 차감을 읽지 못하면 분류의 쓴 돈도 차감 전 금액이다 — 넘음·소진·주의와 남은 금액을 말하지 않는다.
      const state = refundFailed ? "" : row.over ? " is-over" : row.label === "소진" || row.label === "주의" ? " is-warn" : "";
      const tag = refundFailed ? "" : row.over ? "초과" : row.label === "소진" || row.label === "주의" ? row.label : "";
      const note = refundFailed ? "환불 차감을 확인하지 못해 남은 금액은 보여 드리지 못해요(쓴 돈은 차감 전)" : row.over ? `${plWonV229151(row.spent - row.amount)} 넘음 · ${numberWithCommas(row.rate)}%` : `${plWonV229151(Math.max(0, row.amount - row.spent))} 남음 · ${numberWithCommas(row.rate)}%`;
      return `<li class="pl2Row${state}"><div class="pl2RowTop"><b>${escapeHtml(row.name)}${tag ? `<em class="pl2Tag">${tag}</em>` : ""}</b><span><strong data-ab-num-unit="원">${numberWithCommas(row.spent)}</strong> / ${plWonV229151(row.amount)}</span></div>`
        + `<div class="pl2RowBar" aria-hidden="true"><i style="--f:${plPctV229151(row.rate, 0)}"></i></div><span class="pl2RowNote${plWonClsV229151(note)}">${note}</span></li>`;
    }).join("")}</ol>`;
    // 예산 밖에서 쓴 분류: 분류 줄의 합이 머리 카드의 ‘예산 밖 지출’ 과 원 단위로 같을 때만 이름을 적는다(환불로 어긋나는 달은 금액 한 줄만 머리 카드에).
    const outsideList = safeArray(outside).filter((item) => Number(item.spent) > 0);
    const outsideSum = outsideList.reduce((sum, item) => sum + Number(item.spent), 0);
    if (outsideList.length && outsideSum === Number(center?.budget?.uncoveredExpense || 0)) {
      const top = outsideList.slice(0, 3).map((item) => `${escapeHtml(item.category)} ${plWonV229151(item.spent)}`).join(" · ");
      body += `<p class="pl2Out has-won"><b>한도를 정하지 않은 분류에서 ${plWonV229151(outsideSum)}</b> — ${top}${outsideList.length > 3 ? ` · 그 밖 ${numberWithCommas(outsideList.length - 3)}개` : ""}</p>`;
    }
    if (legacy) body += `<p class="pl2Out has-won">전에 정한 전체 예산 ${plWonV229151(legacy)}은 분류별 한도가 있는 동안 계산에 쓰지 않아요.</p>`;
    body += budgetPlanLooseNoteV229171(unregistered, { canEdit, categoryHref });
  } else if (legacy) {
    body = `<p class="k2Note"><b>전체 예산 ${plWonV229151(legacy)}</b> 한 줄로 보고 있어요. 분류별 한도를 저장하면 그 합계가 전체 예산이 돼요.</p>${totalFormHtml}`;
  } else {
    body = `<p class="pl2Empty">아직 ${escapeHtml(monthLabel)} 지출 예산이 없어요.<br/>예산을 정하면 남은 돈과 분류별로 쓴 돈이 여기에 보여요.</p>${totalFormHtml}`;
  }
  if (next && (plans.length || legacy)) body += `<a class="pl2Jump" href="${escapeHtml(next.href)}">${escapeHtml(next.label)}</a>`;
  return `<section class="k2Card pl2Cats" aria-labelledby="pl2CatsT"><div class="k2Head"><h2 id="pl2CatsT">${plans.length ? "분류별 한도" : "지출 예산"}</h2>${edit}</div>${body}</section>`;
}

// 들어오는 돈: 예상 수입 종류(계획) + 실제 수입 분류(기록). 이름이 같으면 한 줄로 견준다.
function renderBudgetPlanIncomeV229151({ center = null, incomePlans = [], monthLabel = "이번 달", canEdit = false, readFailed = false, refundFailed = false } = {}) {
  const actual = safeArray(center?.actualIncomeCategories);
  const used = new Set();
  const rows = safeArray(incomePlans).filter((row) => Number(row.amount || 0) > 0).map((row) => {
    const hit = actual.find((item) => !used.has(item) && normalizeText(item.category) === normalizeText(row.name));
    if (hit) used.add(hit);
    const plan = Number(row.amount || 0);
    const got = Number(hit?.amount || 0);
    // 기록이 있는데 합이 0원인 줄(연결한 환불로 다 빠진 수입 등)을 ‘기록이 없어요’ 라 하지 않는다 — 기록 유무는 건수로 본다(V151 Codex P2).
    // 환불 차감을 읽지 못하면 연결한 환급이 수입에 그대로 들어 있다(정상이면 0원인 환급 줄이 ‘예상한 만큼 들어왔어요’ 였다 — 재검토 P1). 예상과 견주지 않는다.
    const note = refundFailed ? "환불 차감을 확인하지 못해 예상과 견주지 않아요(들어온 돈은 차감 전)" : !got ? (Number(hit?.count || 0) > 0 ? `기록 ${numberWithCommas(hit.count)}건 · 합계 0원` : "아직 들어온 기록이 없어요") : got === plan ? "예상한 만큼 들어왔어요" : got < plan ? `예상까지 ${plWonV229151(plan - got)} 남았어요` : `예상보다 ${plWonV229151(got - plan)} 더 들어왔어요`;
    return `<li class="pl2Row is-in"><div class="pl2RowTop"><b>${escapeHtml(row.name)}</b><span><strong data-ab-num-unit="원">${numberWithCommas(got)}</strong> / ${plWonV229151(plan)}</span></div>`
      + `<div class="pl2RowBar" aria-hidden="true"><i style="--f:${plPctV229151(plan ? (got / plan) * 100 : 0, 0)}"></i></div><span class="pl2RowNote${plWonClsV229151(note)}">${note}</span></li>`;
  });
  const extra = actual.filter((item) => !used.has(item)).map((item) => `<li class="pl2Row"><div class="pl2RowTop"><b>${escapeHtml(item.category)}</b><span><strong>${plWonV229151(item.amount)}</strong></span></div>`
    + `<span class="pl2RowNote">${rows.length ? "예상에 없던 수입 · " : ""}${numberWithCommas(item.count)}건</span></li>`);
  const list = [...rows, ...extra];
  const legacy = Number(center?.legacyIncomeBudget || 0);
  const body = list.length ? `<ol class="pl2Rows">${list.join("")}</ol>` : `<p class="pl2Empty">아직 ${escapeHtml(monthLabel)} 수입 기록이 없어요.</p>`;
  return `<section class="k2Card pl2Income" aria-labelledby="pl2IncomeT"><div class="k2Head"><h2 id="pl2IncomeT">들어오는 돈</h2>${canEdit ? `<a href="#plan" data-pl2-edit>고치기</a>` : ""}</div>${body}`
    + (readFailed ? `<p class="pl2Out">예상 수입을 불러오지 못해 기록된 수입만 보여요.</p>` : "")
    + (legacy ? `<p class="pl2Out has-won">예전 방식의 월 수입 기준 ${plWonV229151(legacy)}은 종류별 예상 수입이 있는 동안 계산에 쓰지 않아요.</p>` : "") + `</section>`;
}

// 정기 수입·지출로 가는 카드. summary = recurringSummary(켜 둔 규칙의 합) 또는 null(못 읽음).
// 보는 달과 상관없이 지금 등록해 둔 항목의 합이라 그렇게 적는다 — 지난 달을 볼 때 정기 화면(그달에 있던 항목만 센다)과 달라 보였다(V151 Codex P1).
function renderBudgetPlanRecurringV229151({ summary = null, href = "/reserve-plans" } = {}) {
  const line = !summary ? "매달 자동으로 기록되는 돈과 납부·입금 일정"
    : !summary.count ? "매달 나가고 들어오는 돈을 한 번만 넣어 두면 그날 기록에 들어가요"
      : [`지금 등록한 매달 자동 기록 ${numberWithCommas(summary.count)}건`, summary.expense ? `나가는 돈 ${plWonV229151(summary.expense)}` : "", summary.income ? `들어오는 돈 ${plWonV229151(summary.income)}` : ""].filter(Boolean).join(" · ");
  return `<a class="k2Card pl2Rec" href="${escapeHtml(href)}"><div><b>정기 수입·지출</b><span${plWonClsV229151(line) ? ' class="has-won"' : ""}>${escapeHtml(line)}</span></div></a>`;
}

// @build:exports-start
export {
  budgetPlanOutsideV229151, renderBudgetCopyCardV229182, renderBudgetPlanCatsV229151,
  renderBudgetPlanHeroV229151, renderBudgetPlanIncomeV229151, renderBudgetPlanRecurringV229151,
  renderMonthlyBudgetCardV229183,
};
// @build:exports-end
