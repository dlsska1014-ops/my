// V22.9.150 홈 개편 검사(validate-v229150-home-flow.mjs)가 쓰는 ‘풍부한 예시 달’ — 픽스처 메모리 DB 에만 심는다(운영 DB·망과 무관, 이름·금액은 모두 지어낸 예시).
// 7월 1~16일 기록 약 30건(구성원 둘, 카톡·웹·정기 자동 기록, 메모 없는 기록, 무지출 날 5일·12일), 6월 한 달(지난달 같은 기간 비교·지난주 한 장),
// 예산은 전체 한 줄(__total 1,600,000원 — 분류별 예산 없음), 정기 규칙 다섯(월급·통신비·넷플릭스 반영됨, 보험 21일·관리비 25일 남음).
// 변형(opts.variant):
//   "fast"  — 7월 14일 가전 380,000원을 더해 예산 속도가 빠른 달(사용률 > 경과율, 85% 아래)
//   "over"  — 7월 14일 가전 980,000원을 더해 예산을 넘긴 달
//   "sparse"— 7월 기록을 1~2일 것만 남김(월초 기록 적음 — 시계 7월 2일과 함께)
//   "nobudget" — 지출 예산을 모두 뺌(예산 없는 가계부)
//   "empty" — 이 가계부의 기록·예산·정기 규칙을 모두 뺌(막 만든 가계부)
//   "category" — 예산을 분류별(식비 700,000·카페/간식 120,000·교통 180,000)로 바꿈(지난달 선이 빠지는지 보기)
export const HH = "house-home";
const JULY = [
  // [날, 금액, 분류, 메모(빈 값이면 원문만), 원문, 사람, 경로, 저장 시각(KST 시:분)]
  ["01", 9000, "식비", "점심 김밥", "점심 김밥 9000 국민카드", "user-bin", "kakao", "12:10"],
  ["02", 64200, "식비", "마트 장보기", "마트 장보기 64200", "user-wifi", "kakao", "19:40"],
  ["02", 4500, "카페/간식", "", "커피 4500", "user-bin", "kakao", "08:50"],
  ["03", 52000, "식비", "저녁 외식", "저녁 외식 52000 현대카드", "user-bin", "web", "21:05"],
  ["03", 12800, "교통", "택시", "택시 12800", "user-wifi", "kakao", "23:20"],
  ["04", 28000, "문화", "영화", "영화 28000", "user-wifi", "kakao", "15:30"],
  ["06", 8500, "식비", "점심", "점심 8500", "user-bin", "kakao", "12:20"],
  ["06", 9800, "의료", "약국", "약국 9800", "user-wifi", "kakao", "18:10"],
  ["07", 5200, "카페/간식", "커피", "커피 5200", "user-wifi", "kakao", "09:00"],
  ["08", 9500, "식비", "", "점심 9500", "user-bin", "kakao", "12:35"],
  ["09", 15400, "생활용품", "다이소", "다이소 15400", "user-wifi", "web", "20:15"],
  ["10", 24000, "식비", "치킨 배달", "치킨 24000 배달", "user-wifi", "kakao", "20:40"],
  ["11", 38000, "식비", "브런치", "브런치 38000", "user-bin", "kakao", "11:30"],
  ["11", 59000, "쇼핑", "여름 옷", "여름 옷 59000", "user-wifi", "kakao", "16:50"],
  ["13", 7000, "식비", "점심", "점심 7000", "user-bin", "kakao", "12:15"],
  ["13", 20000, "교통", "교통카드 충전", "교통카드 충전 20000", "user-bin", "web", "08:20"],
  ["14", 41300, "식비", "장보기", "장보기 41300", "user-wifi", "kakao", "19:10"],
  ["14", 4800, "카페/간식", "커피", "커피 4800", "user-bin", "kakao", "09:05"],
  ["15", 9000, "식비", "점심", "점심 9000", "user-bin", "kakao", "12:25"],
  ["16", 4500, "카페/간식", "아이스 아메리카노", "아아 4500", "user-bin", "kakao", "08:40"],
  ["16", 11000, "식비", "점심 국밥", "점심 국밥 11000", "user-wifi", "kakao", "11:56"],
];
// 정기 자동 기록(규칙이 적은 줄 — raw_text ‘recurring:<id>’)
const JULY_AUTO = [["10", 55000, "통신비", "통신비", "rec-phone", "user-bin"], ["15", 13500, "구독", "넷플릭스", "rec-ott", "user-wifi"]];
const JUNE = [
  ["01", 58000, "식비", "장보기"], ["02", 9000, "식비", "점심"], ["02", 4500, "카페/간식", "커피"], ["02", 34000, "식비", "저녁"],
  ["03", 70000, "교통", "주유"], ["04", 31000, "식비", "저녁"], ["05", 26000, "문화", "영화"], ["06", 132000, "식비", "장보기"],
  ["08", 8000, "식비", "점심"], ["08", 20000, "교통", "버스"], ["09", 5000, "카페/간식", "커피"], ["10", 55000, "통신비", "통신비"],
  ["11", 48000, "식비", "저녁 외식"], ["12", 12000, "생활용품", "다이소"], ["13", 36000, "식비", "브런치"], ["13", 110000, "쇼핑", "옷"],
  ["15", 13500, "구독", "넷플릭스"], ["15", 9500, "식비", "점심"], ["16", 47000, "식비", "장보기"], ["17", 11000, "의료", "약국"],
  ["18", 8500, "식비", "점심"], ["18", 4300, "카페/간식", "커피"], ["19", 23000, "식비", "치킨"], ["20", 88000, "식비", "장보기"],
  ["21", 98000, "보험", "보험"], ["22", 9000, "식비", "점심"], ["23", 65000, "교통", "주유"], ["24", 4800, "카페/간식", "커피"],
  ["25", 180000, "관리비", "관리비"], ["26", 44000, "식비", "저녁"], ["27", 76000, "식비", "마트"], ["29", 8000, "식비", "점심"],
  ["30", 5200, "카페/간식", "커피"], ["30", 14000, "교통", "택시"],
];

export function seedRich(fx, opts = {}) {
  const variant = String(opts.variant || "");
  const db = fx.db;
  const at = "2026-05-01T00:00:00.000Z";
  const kst = (date, hm) => new Date(Date.parse(`${date}T${hm}:00+09:00`)).toISOString();
  // 가계부는 5월에 만든 것으로(무지출 셈의 시작일이 7월 1일보다 앞 — 1일부터 셈)
  for (const h of db.households) if (h.id === HH) h.created_at = at;
  // 구성원 표시 이름(별명 설정이 있으면 그것이 앞선다 — 별명도 함께 바꾼다)
  for (const s of db.accountbook_settings) if (s.key === `member_aliases:${HH}`) s.value = JSON.stringify({ "user-bin": "민준", "user-wifi": "지은" });
  const tx = (id, date, amount, category, memo, raw, user, source, hm, type = "expense") => ({
    id, household_id: HH, user_id: user, type, amount, category, memo, payment_method: /현대카드/.test(raw) ? "현대카드" : /국민카드/.test(raw) ? "국민카드" : source === "web" ? "현금" : "카드",
    transaction_date: date, source, raw_text: raw, created_at: kst(date, hm),
  });
  const keep = variant === "sparse" ? new Set(["01", "02"]) : null;
  let n = 0;
  for (const [d, amount, category, memo, raw, user, source, hm] of JULY) {
    if (keep && !keep.has(d)) continue;
    db.transactions.push(tx(`rich-${++n}`, `2026-07-${d}`, amount, category, memo, raw, user, source, hm));
  }
  if (!keep) for (const [d, amount, category, memo, rule, user] of JULY_AUTO) {
    db.transactions.push({ ...tx(`rich-auto-${rule}`, `2026-07-${d}`, amount, category, memo, `recurring:${rule}`, user, "recurring", "09:10"), payment_method: "국민카드" });
  }
  if (keep) {
    // 월초 기록 적음: 픽스처의 7월 기록 중 3일 뒤 것은 지운다(7월 2일 시계와 함께 쓴다).
    db.transactions = db.transactions.filter((t) => t.household_id !== HH || !String(t.transaction_date).startsWith("2026-07") || String(t.transaction_date) <= "2026-07-02");
  }
  if (variant === "fast") db.transactions.push(tx("rich-fast", "2026-07-14", 380000, "가전", "에어컨 수리", "에어컨 수리 380000", "user-bin", "web", "14:00"));
  if (variant === "over") db.transactions.push(tx("rich-over", "2026-07-14", 980000, "가전", "냉장고 교체", "냉장고 교체 980000", "user-bin", "web", "14:00"));
  let m = 0;
  for (const [d, amount, category, memo] of JUNE) {
    db.transactions.push(tx(`rich-jun-${++m}`, `2026-06-${d}`, amount, category, memo, `${memo} ${amount}`, m % 3 ? "user-bin" : "user-wifi", "kakao", "12:00"));
  }
  // 찍는 날(opts.clock) 뒤 날짜의 기록은 지운다(그날까지 적힌 상태 — 미리 적은 기록은 따로 심을 때만).
  if (opts.clock) db.transactions = db.transactions.filter((t) => t.household_id !== HH || String(t.transaction_date) <= String(opts.clock));
  // 예산: 7월 지출 예산은 전체 한 줄(분류별 예산 없음). 수입 예산은 그대로.
  db.accountbook_budgets = db.accountbook_budgets.filter((b) => b.household_id !== HH || String(b.category || "").startsWith("__income:"));
  if (variant === "category") {
    db.accountbook_budgets.push(
      { id: "rich-b-food", household_id: HH, month: "2026-07", category: "식비", amount: 700000, created_at: at },
      { id: "rich-b-cafe", household_id: HH, month: "2026-07", category: "카페/간식", amount: 120000, created_at: at },
      { id: "rich-b-move", household_id: HH, month: "2026-07", category: "교통", amount: 180000, created_at: at },
    );
  } else {
    db.accountbook_budgets.push({ id: "rich-b-total", household_id: HH, month: "2026-07", category: "__total", amount: 1600000, created_at: at });
  }
  // 정기 규칙: 픽스처의 월세 규칙은 빼고 다섯을 둔다.
  db.accountbook_recurring = db.accountbook_recurring.filter((r) => r.household_id !== HH);
  db.accountbook_recurring.push(
    { id: "rec-salary", household_id: HH, type: "income", amount: 3200000, category: "급여", memo: "월급", payment_method: "급여통장", day_of_month: 1, user_id: "user-bin", is_active: true, last_applied_month: "2026-07", created_at: at },
    { id: "rec-phone", household_id: HH, type: "expense", amount: 55000, category: "통신비", memo: "통신비", payment_method: "국민카드", day_of_month: 10, user_id: "user-bin", is_active: true, last_applied_month: keep ? "2026-06" : "2026-07", created_at: at },
    { id: "rec-ott", household_id: HH, type: "expense", amount: 13500, category: "구독", memo: "넷플릭스", payment_method: "국민카드", day_of_month: 15, user_id: "user-wifi", is_active: true, last_applied_month: keep ? "2026-06" : "2026-07", created_at: at },
    { id: "rec-insure", household_id: HH, type: "expense", amount: 98000, category: "보험", memo: "실손보험", payment_method: "국민카드", day_of_month: 21, user_id: "user-bin", is_active: true, last_applied_month: "2026-06", created_at: at },
    { id: "rec-mgmt", household_id: HH, type: "expense", amount: 180000, category: "관리비", memo: "관리비", payment_method: "계좌이체", day_of_month: 25, user_id: "user-bin", is_active: true, last_applied_month: "2026-06", created_at: at },
  );
  if (variant === "nobudget" || variant === "empty") db.accountbook_budgets = db.accountbook_budgets.filter((b) => b.household_id !== HH || String(b.category || "").startsWith("__income:"));
  if (variant === "empty") {
    db.transactions = db.transactions.filter((t) => t.household_id !== HH);
    db.accountbook_recurring = db.accountbook_recurring.filter((r) => r.household_id !== HH);
    db.accountbook_budgets = db.accountbook_budgets.filter((b) => b.household_id !== HH);
  }
  if (variant === "big") {
    // 320 폭 점검(V150 Codex ‘확인 필요’): 억 단위 금액과 긴 정기 항목 이름 — 기록·전체 예산·정기 규칙 금액 ×1000.
    for (const t of db.transactions) if (t.household_id === HH) t.amount = Number(t.amount) * 1000;
    for (const b of db.accountbook_budgets) if (b.household_id === HH && b.category === "__total") b.amount = Number(b.amount) * 1000;
    for (const r of db.accountbook_recurring) {
      if (r.household_id !== HH) continue;
      r.amount = Number(r.amount) * 1000;
      if (r.id === "rec-insure") r.memo = "실손보험과 운전자보험 묶음 자동이체";
      if (r.id === "rec-mgmt") r.memo = "아파트 관리비·장기수선충당금 자동이체";
    }
  }
}
