// @build:imports-start
import { safeArray } from "../admin/backup-compare.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.150 홈 개편의 공용 조각(앞 시안 ‘홈 인사이트’ 에서 남긴 것 — 인사이트 한 문장·이번 주 7칸·목록·시안 CSS 는 개편 홈(home-v2-*)이 갈아 치웠다).
// 숫자는 모두 홈이 이미 읽은 값에서 낸다 — 새 DB 읽기가 없다. 이름 자르기, 이번 주 칸의 짧은 금액(금액 가리기 표식 포함), ‘앞으로 나갈 돈’ 항목과 그 날의 말.

// 사용자가 적은 이름을 한 줄에 맞게 자른다. 글자 묶음(grapheme) 단위라 ‘👩‍👩‍👦’ 같은 결합 이모지가 반쪽으로 갈리지 않는다
// (Intl.Segmenter 가 없는 곳에서만 코드 포인트 단위로 물러선다).
function homeInsightClipV229150(text = "", max = 16) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  let parts;
  try {
    parts = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter("ko", { granularity: "grapheme" }).segment(value), (piece) => piece.segment)
      : [...value];
  } catch (_) {
    parts = [...value];
  }
  return parts.length > max ? `${parts.slice(0, max - 1).join("")}…` : value;
}

// 이번 주 칸의 짧은 금액(부호 없이): 1만 원 미만은 그대로(‘8,500’), 100만 원 미만은 만 원 단위 한 자리(‘7.2만’), 1억 원 미만은 만 원
// 단위 정수(‘123만’·‘1235만’ — 칸 폭 때문에 쉼표를 넣지 않는다), 그 위는 억 단위(‘1.2억’·‘123억’). 정확한 금액은 같은 칸의 읽기 프로그램용
// 글이 원 단위로 말한다.
function homeWeekAmountV229150(amount = 0) {
  const value = Math.abs(Math.round(Number(amount) || 0));
  if (!value) return "";
  if (value < 10000) return numberWithCommas(value);
  const man1 = Math.round(value / 1000) / 10;
  if (man1 < 100) return `${String(man1).replace(/\.0$/, "")}만`;
  const man = Math.round(value / 10000);
  if (man < 10000) return `${man}만`;
  const eok1 = Math.round(value / 10000000) / 10;
  if (eok1 < 100) return `${String(eok1).replace(/\.0$/, "")}억`;
  return `${Math.round(value / 100000000)}억`;
}

// 짧은 금액을 금액 가리기(client/lucian-e-mains.js accountbookAmountMaskClientMain)가 알아보게 싼다. ‘7.2만’·‘1.2억’ 은 단위가
// 붙어 있어 그대로 잡히고, 단위 없는 1만 원 미만(‘8,500’)만 금액 표식(data-ab-num-unit)을 단다 — 표식이 있으면 숫자만 가려 ‘만’
// 이 남으므로(크기가 드러난다) 단위가 붙은 꼴에는 달지 않는다.
function homeWeekAmountHtmlV229150(amount = 0) {
  const sign = Number(amount) < 0 ? "+" : "";
  const text = homeWeekAmountV229150(amount);
  if (!text) return "<span></span>";
  return Math.abs(Number(amount)) < 10000 ? `<span data-ab-num-unit="원">${sign}${escapeHtml(text)}</span>` : `<span>${sign}${escapeHtml(text)}</span>`;
}

// ③ 곧 나갈 정기 지출 목록. 항목 = homeUpcomingOut 의 대기 규칙(pendingFixed) + 짝 없는 정기지출 납부(planEntries) — 합계가 요약 카드의
// ‘앞으로 나갈 돈’ 과 같다. 날짜가 지났는데 아직 기록되지 않은 규칙은 ‘반영 대기’ 로 적는다(예약 실행이 다음에 넣는다).
function homeUpcomingItemsV229150(upcoming = null, month = "") {
  if (!upcoming || !upcoming.available) return [];
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ""));
  if (!m) return [];
  const lastDay = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  const ruleItems = safeArray(upcoming.pendingFixed).map((rule) => {
    const day = Math.min(lastDay, Math.max(1, Number(rule?.day_of_month || 1)));
    return { name: String(rule?.memo || rule?.category || "정기 지출"), amount: Number(rule?.amount || 0), date: `${month}-${String(day).padStart(2, "0")}` };
  });
  const planItems = safeArray(upcoming.planEntries).map((entry) => ({ name: String(entry?.plan?.name || "정기 지출"), amount: Number(entry?.plan?.amount || 0), date: String(entry?.date || "") }));
  return [...ruleItems, ...planItems]
    // 금액으로 거르지 않는다 — ‘N건’ 이 요약 카드·월말 예상의 건수(pendingFixed + planEntries)와 늘 같아야 한다.
    .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "ko"));
}

function homeUpcomingWhenV229150(date = "", today = "") {
  if (!date || !today) return "";
  if (date < today) return "반영 대기";
  if (date === today) return "오늘";
  const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  return diff === 1 ? "내일" : `${diff}일 뒤`;
}

// @build:exports-start
export {
  homeInsightClipV229150, homeUpcomingItemsV229150, homeUpcomingWhenV229150,
  homeWeekAmountHtmlV229150,
};
// @build:exports-end
