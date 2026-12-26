// 카카오 흐름·해석 결함 고침 검사(2026-12-08 — 12-07 외부 검토 분류 보고와 앞 판 후속 F-3·F-6 — K 갈래, 그 뒤 Codex 처음 검토·고친 부분 재검토 고침). 금액·날짜 읽기는 넓히지 않았다: 새 판정은
// 해석기가 낸 기록과 받은 글의 낱말만 보고, 애매하면 저장하지 않고 되묻는다. DB 구조·SQL·운영 변수·새 설정 줄·1년 캐시 자산은 바꾸지 않았다(수정 창 세션 줄·키워드 줄은 예전 그대로).
//  K1  단톡방 분류 단추 두 걸음: 저장 답의 단추는 ‘NN번 낱말 분류’ 하나(14자 안, 단추 이름 = 보내는 글, 오늘 기록만) → 그 글을 보내면 그 기록의 분류 단계가 열려
//      분류 이름 단추(기본 분류 + 가계부 분류 가운데 고를 수 있는 것, 10개까지)와 ‘목록에 없는 분류는 이름을 보내 주세요’ → 이름·번호로 바꾸고 키워드를 기억한다.
//      첫 걸음에서 번호의 기록이 다르면(이미 다른 분류·낱말 다름·없는 번호) 바꾸지 않고 알리고, 둘째 걸음 전에 기록이 바뀌면(다른 사람의 금액 고침) 바꾸지 않는다.
//      분류 단계에서 금액·내용이 든 기록 꼴(‘밥 5000원’·‘모모 9000원’)은 두 길 안내(아무것도 바꾸지 않음), 강한 기록 말(‘커피 4500원’)은 예전처럼 새 기록.
//      1:1 단추는 그대로(1:1 에서 쓴 첫 걸음 글은 받는다). 기록만 구성원은 단추 없음·글은 거절. 직접 쓴 ‘NN번 낱말 분류 X’ 는 그대로 받는다. 열린 다른 창 위에서도 연다.
//      (Codex 처음 검토) ① 라우터가 다른 명령으로 읽는 이름(‘복구’·‘오늘기록’)은 단추로 내지 않는다(라우터와 같은 판정 — 단추 글이 실제로 그 창의 고르기로 닿는지).
//      ② 분류 단계 단추 글은 ‘이름(NN번)’ — 그 번호의 분류 단계 창에서만 고르기다. 다른 카드의 창·다른 단계의 창(창 그대로)·창 없음·만료면 아무것도 바꾸지 않고 알린다.
//      1:1 은 단추 이름이 분류 이름이고 보내는 글이 같은 꼴이다. ③ 단계 카드에 기록 줄(날짜, 남의 기록이면 지출자 이름)을 보인다. ④ 고를 때 그 말 때 읽은 지금 분류
//      목록으로 다시 본다(창을 연 뒤 지운 분류 = 바꾸지 않고 알림, 사용자 분류를 읽지 못함 = 읽기 실패 답 — 둘 다 쓰기 0). ⑤ 번호 답 = 보인 단추 차례, 단추가 없는 이름
//      (14자를 넘는 단추 글)은 이름을 보내면 받는다. 1:1 저장 답의 한 번에 바꾸는 단추는 표식이 카드 번호 가리기에 지워지는 꼴(‘#88xx1r’)이어도 받는다(다듬기 전 원문으로 읽음).
//  K2  ‘X랑/이랑 Y 금액’ 한 줄에서 한 건만 나오면 원문·메모를 줄 전체로, 나눈 한 건이 기본 분류(기타지출)면 분류도 줄 전체로 — 줄 전체로 읽은 금액·날짜·구분·결제수단이
//      나눈 한 건과 같을 때만. 이미 정해진 분류·여러 줄 글·‘그리고’·수입으로 읽히는 줄 전체는 그대로. 앞 조각이 다른 두 말은 더는 같은 문장(중복)이 아니다.
//      원문이 줄 전체라 저장 전 안전망도 앞 조각을 본다(앞 조각의 읽지 못한 날짜 말 ‘어제는’ 은 날짜 되묻기).
//      (Codex 처음 검토) ‘하고’ 는 동사일 수 있어(‘운동하고 물 1500’) 합치지 않는다(앞 판 그대로). 버린 조각은 줄의 실제 자리 바로 뒤가 ‘랑 ’ 일 때만 앞 조각이다
//      (‘택시랑 커피 4500, 택시’ = 앞 판 그대로). 앞 판 꼴(원문 = 나눈 조각)으로 저장된 같은 말을 120초 안에 다시 보내면 중복이다(배포 직후 — 거래 수·합계 그대로).
//  K3  띄어 쓴 건물 번호(‘101 동 관리비 50000원’·‘101 호 관리비 50000원’·‘101 동 관리비 187000’, 조사가 붙은 ‘101 동의 …’·‘101 호에 …’) 되묻기 — 붙여 쓴 꼴·
//      띄어 쓴 외화 ‘N 동’·‘N 동에’(외화 되묻기)·‘4500 동생’·‘3000 호떡’·‘4500 동안’ 은 그대로.
//  K4  남이 낸 돈(‘치킨 24000원 친구가 냈어’·‘친구가 24000원 냈어’·‘엄마가 카드로 결제했어 …’·‘회사에서 사준 점심 12000원’, 남 주어의 전언형 ‘냈대·냈다고·샀대·사줬대·
//      쐈대·계산했대’) 되묻기 — ‘회사에서 냈어’·‘내가 냈어’·‘친구 거 내가 냈어’·앞 절의 주어(‘부장님이 … 내라 해서 냈다’·‘선생님이 … 잡아주셔서 … 냈어요’)·사람 주어의
//      관형 꼴·주어 없는 ‘치킨 24000원 냈대’·‘친구가 … 샀어’·‘지출’ 을 붙인 말은 그대로.
//  W5  (웹 지적의 카카오 쪽) 한글 수만 쓴 금액 + 통화(‘호텔 백 유로’·‘라멘 만 엔’)·통화 뒤 서술 끝말(‘100 유로였어요’·‘100 불입니다’) = 외화 되묻기, 대출 ‘원리금 이자’·
//      받은 쪽이 분명하지 않은 ‘이자 … 은행에 입금’ = 수입/지출 되묻기. ‘백엔드’·‘엔화 환전 수수료’·‘대출 이자 … 받음’·‘… 입금받음’·‘적금 이자 … 입금’ 은 그대로. 통합 때(Claude 12-08) 웹과 같게: 띄어 쓴 한글 단위 수 + ‘동’·다섯 자리 넘는 수 + ‘동’ + 서술 끝말 = 외화
//      되묻기, 대출 이자 ‘… 입금됨·입금됐’ = 수입/지출 되묻기. 붙여 쓴 ‘백동’·네 자리까지의 ‘101 동이었어’ 는 그대로.
//  (Codex 고친 부분 재검토 — 마지막 검토)
//  R2-K1 분류 단계 단추 글에 그 카드 기록의 표식(기록 id 에서 만든 소문자 — x·i·l·o·숫자 없음)을 싣는다: 방 ‘이름(NN번·표식)’(14자 안 — 이름이 길수록 표식이 짧고
//      두 글자 아래면 단추 없음), 1:1 은 단추 이름 = 분류 이름·보내는 글에 여섯 글자 표식. 창은 자기 기록의 표식과 다르면 쓰기 0 으로 알린다 — 어제 01번 카드·같은 날 삭제로
//      당겨진 01번·다른 사람의 옛 카드(바탕: 번호만 같으면 그 창의 기록을 바꾸고 그 낱말을 기억했다). 쓴 ‘이름(NN번)’ 은 표식이 없어 알림만.
//  R2-K2 지운 분류 알림 등으로 단추를 다시 보이면 창의 번호 목록도 다시 보인 단추 차례(바탕: 번호 답이 처음 목록 차례 — ‘2’ 가 지운 분류 다음 것이 아닌 것을 바꿨다).
//      목록이 같으면 다시 적지 않고, 같은 옛 단추를 또 누르면 같은 알림(쓰기 0).
//  R2-K3 단추 글 = 라우터가 창에 넘기는 글 그대로일 때만 단추(봇 부름으로 시작하는 이름 ‘말해가계부 외식’ 은 단추 없음 — 바탕: 1:1 에서 ‘외식’ 으로 바뀌어 다른 분류).
//  R2-K4 1:1 저장 답 단추의 가려진 표식만 원문에서 되살리고 나머지 칸은 예전 대조 그대로(손으로 바꾼 ‘간식!’ 은 앞 판처럼 ‘단추의 글과 달라’ 거절). 받는 쪽이 받지 않는
//      이름(다듬기가 바꾸는 ‘간식!’·‘(주)회식’ — 이번 달 많이 쓴 분류)은 단추로 내지 않는다(앞 판은 내고 눌러도 거절).
//  R2-K5 분류 단계 단추 글의 창 없음·지난 고르기 판정을 사용자 만들기 전에 끝낸다(처음 온 사람도 사용자·설정·거래·키워드 쓰기 0).
//  R2-K6 한 줄 글에서 해석기가 버린 조각의 날짜 말(‘어제는 운동하고 물 1500’·‘어제는 커피랑 빵 4500, 커피’·‘3일 전에 운동하고 물 1500’)도 날짜 되묻기(앞 판·바탕: 오늘·3일로 저장).
//  R2-K7 앞 판 원문으로 중복이 된 말의 ‘별도 구매 추가 …’ 가 같은 원래 기록을 찾아 후보 → 확인 → 저장(바탕: ‘원래 기록을 확인하지 못했어요’).
//  R2-K8 띄어 쓴 건물 번호 + 겹조사·보조사(‘105 동에서도’·‘101 호까지’·‘101 동부터’·‘101 호로는’·‘101 동에서부터는’) 되묻기. R2-K9 남 주어 뒤 ‘냈답니다·냈다더라고·냈단다·냈다며·샀답니다’ 되묻기.
//  R2-K10 ‘랑’ 앞 조각을 줄 글에서 다시 찾지 않고 나눈 조각 차례로 본다(‘CU랑 커피 4500, CU’ = 앞 판 그대로 ‘CU랑 커피’ — 바탕: ‘CU랑 커피 , CU’).
// DB 호출: 되묻기는 앞 판 되묻기 길 실측(1:1 3·방 7) 이하이고 쓰기 0, 저장 길은 바탕 실측 이하, 첫 걸음은 바탕의 같은 말 이하, 둘째 걸음은 바탕의 ‘수정 NN번 분류’ + 이름 이하,
// 지난 단추·지운 분류·읽기 실패는 바탕(같은 단추를 눌렀을 때 — 바탕은 틀린 기록을 바꿨다) 이하.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST 2026-12-07 월요일). 기록의 생성 시각은 저장한 차례대로 다시 적는다(아래 say — 픽스처의 벽시계
// 밀리초에 기대지 않는다). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { app, BASE, counter, failure, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);
const EDIT = await import(new URL("../src/modules/kakao/edit-session-v4.js", import.meta.url).href);
const SKILL = await import(new URL("../src/modules/kakao/skill-handler.js", import.meta.url).href);
const AMOUNT = await import(new URL("../src/modules/nlu/amount-parser.js", import.meta.url).href);

const SECRET = "validate-v229165-kakao-fixes-secret";
const hex = (label) => crypto.createHash("sha256").update(`v229165-kakao-fixes-${label}`).digest("hex") + "ab";
const { ok, eq: eqRaw, done } = counter("카카오 흐름·해석 결함 고침(단톡방 분류 단추 두 걸음·‘랑’ 앞 조각·띄어 쓴 건물 번호·남이 낸 돈·외화와 대출 이자 — 바뀌지 않는 말·DB 호출)");
const eq = (actual, expected, message) => eqRaw(actual, expected, `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };

const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원, 이름 WIFI♥)
const TODAY = "2026-12-07";
const KEEP_GLOBALS = new Set(["__AB_QA_FIXED_NOW_MS", "__AB_CATEGORY_TABLE_ABSENT_UNTIL"]);
function resetIsolateState() {
  for (const name of Object.keys(globalThis)) {
    if (!name.startsWith("__AB_") || KEEP_GLOBALS.has(name)) continue;
    const value = globalThis[name];
    if (value instanceof Map || value instanceof Set) value.clear();
    else if (Array.isArray(value)) value.length = 0;
  }
}
const clearGuards = () => { for (const name of ["__AB_SKILL_RATE_BUCKETS", "__AB_TRAFFIC_BUCKETS", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.(); };
const at = (ymd, hm = "12:00") => { globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T${hm}:00+09:00`); };
const payloadFor = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
const outputText = (o) => o?.simpleText?.text ?? [o?.textCard?.title, o?.textCard?.description].filter(Boolean).join("\n");
const rowView = (row) => ({ id: String(row.id), date: String(row.transaction_date || ""), type: row.type, amount: Number(row.amount), category: String(row.category || ""), memo: String(row.memo || ""),
  raw: String(row.raw_text || ""), pay: String(row.payment_method || ""), deleted: String(row.deleted_at || ""), house: String(row.household_id || ""), user: String(row.user_id || "") });
// Codex 처음 검토(시계): 픽스처는 기록의 생성 시각을 넣은 때의 벽시계(ms)로 적어, 같은 ms 에 들어간 두 기록의 오늘 번호(01·02)가 무작위 id 순으로 갈릴 수 있었다.
// 장면마다 저장한 차례를 적어 두고, 저장이 있을 때마다 그 차례대로 이번 저장 시각보다 앞선 값(1 ms 씩)으로 다시 적는다 — 다음 요청의 저장은 늘 그 뒤라 번호가 저장 차례
// 그대로다(픽스처 시각이 모두 같아도). 값은 실제 시각 근처라 120초 중복 창은 그대로다.
const SAVED_ORDER = new WeakMap();
function restampCreated(fx, addedIds) {
  const order = SAVED_ORDER.get(fx) || [];
  order.push(...addedIds);
  SAVED_ORDER.set(fx, order);
  if (!addedIds.length) return;
  const stamps = addedIds.map((id) => Date.parse(fx.db.transactions.find((row) => String(row.id) === id)?.created_at || "")).filter(Number.isFinite);
  const anchor = Math.min(Date.now(), ...stamps);
  order.forEach((id, index) => {
    const row = fx.db.transactions.find((r) => String(r.id) === id);
    if (row) row.created_at = new Date(anchor - (order.length - index)).toISOString();
  });
}
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다(inlineCalls = 답까지). 단추 = 바로답 + 카드 단추(방은 카드 단추로 바뀐다).
async function say(fx, utterance, { user = BIN, room = "", keep = false, gap = 20 } = {}) {
  if (!keep) clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Map(fx.db.transactions.map((row) => [String(row.id), JSON.stringify(rowView(row))]));
  const jobs = [];
  let calls = 0, inlineCalls = 0, replied = false, txWrites = 0;
  const tableWrites = {};
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) { calls += 1; if (!replied) inlineCalls += 1; }
    if (method !== "GET" && url.pathname === "/rest/v1/transactions") txWrites += 1;
    // 표마다 쓰기(읽기 아닌 요청 — rpc 는 함수 이름으로).
    if (method !== "GET" && url.pathname.startsWith("/rest/v1/")) { const table = url.pathname.slice("/rest/v1/".length); tableWrites[table] = (tableWrites[table] || 0) + 1; }
    return null;
  });
  let raw = "";
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify(payloadFor(room ? `@말해가계부 ${utterance}` : utterance, { user, room })),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    raw = await response.text();
    replied = true;
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const texts = outputs.map(outputText);
  const added = [], changed = [];
  for (const row of fx.db.transactions) {
    const id = String(row.id);
    if (!before.has(id)) added.push(rowView(row));
    else if (before.get(id) !== JSON.stringify(rowView(row))) changed.push(rowView(row));
  }
  restampCreated(fx, added.map((row) => row.id));
  const cards = outputs.flatMap((o) => o?.textCard?.buttons || []).filter((b) => b?.action !== "mention");
  const buttons = [...(body?.template?.quickReplies || []), ...cards].map((q) => ({ label: String(q.label || ""), text: String(q.messageText ?? "") }));
  const text = texts.join("\n");
  return { raw, text, plain: room ? withoutRoomMention(text) : text, buttons, added, changed, calls, inlineCalls, txWrites, tableWrites };
}
const scene = (task) => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  at(TODAY, "09:00");
  try { return await task(fx); } finally { resetIsolateState(); }
}));
let roomSeq = 0;
async function newRoom(fx) {
  roomSeq += 1;
  const room = hex(`room-${roomSeq}`);
  const linked = await say(fx, "단톡방 연결 HOME2265", { user: BIN, room });
  if (!/연결/.test(linked.text)) throw new Error(`방 연결 실패: ${linked.text.slice(0, 120)}`);
  return room;
}
const dayRows = (fx) => fx.db.transactions.filter((r) => String(r.transaction_date) === TODAY && r.household_id === "house-home" && !r.deleted_at).map(rowView);
const rowById = (fx, id) => rowView(fx.db.transactions.find((r) => String(r.id) === String(id)) || {});
const storedRow = (fx, id) => fx.db.transactions.find((r) => String(r.id) === String(id));
const keywordsOf = (fx) => { try { return JSON.parse(fx.db.accountbook_settings.find((r) => r.key === "category_keywords:house-home")?.value || "{}"); } catch (_) { return {}; } };
const editSessions = (fx) => (fx.db.accountbook_settings || []).filter((r) => String(r.key).startsWith("kakao_edit_v4:")).map((r) => { try { return JSON.parse(r.value); } catch (_) { return {}; } });
const labels = (reply) => reply.buttons.map((b) => `${b.label}→${b.text}`);
const head = (text = "") => String(text).replace(/\n/g, "⏎").slice(0, 200);
const ids = (rows) => rows.map((row) => row.id).join(",");
const writes = (reply) => `${reply.added.length}/${reply.changed.length}/${reply.txWrites}`;
// 분류 단계 단추: 보내는 글 ‘이름(NN번·표식)’ 을 읽은 이름·번호·표식(방은 단추 이름 = 보내는 글, 1:1 은 단추 이름 = 분류 이름).
const pickOf = (text) => EDIT.parseKakaoCategoryStepPickV229165(text);
const pickNames = (reply) => reply.buttons.map((b) => pickOf(b.text)?.name || `?${b.text}`);
// V22.9.171 C-3: 사용자 분류가 있는 가계부의 카톡 목록 = 사용자 분류 뒤에 기본 지출 분류(‘기타지출’ 빼고, 끝 ‘기타’ 까지 12개 — 예전에는 사용자 분류와 ‘기타’ 뿐).
// 단추는 그 목록에서 낼 수 있는 이름(drop = 단추로 내지 않는 이름) 10개까지다.
const KAKAO_EXPENSE_DEFAULTS_V229171 = ["외식", "배달", "카페/간식", "장보기", "편의점", "교통", "생활용품", "쇼핑", "의료/병원", "문화/여가"];
const shownWithDefaultsV229171 = (custom, drop = []) => {
  const list = [...custom];
  for (const name of KAKAO_EXPENSE_DEFAULTS_V229171) if (!list.includes(name) && list.length < 11) list.push(name);
  return list.filter((name) => !drop.includes(name)).slice(0, 10);
};
const pressText = (reply, name) => reply.buttons.find((b) => pickOf(b.text)?.name === name)?.text || "";
// 그 기록(id)의 카드가 내는 글(재검토 R2-K1 — 표식 = 기록 id 에서 만든 글자).
const stepText = (name, no, id, room) => EDIT.kakaoCategoryStepPickTextV229165(name, no, { id, room: !!room });
const MARK_LETTERS = /^[a-hjkmnp-wyz]+$/; // x·i·l·o·숫자 없음
// 사용자 분류: 분류 표(있는 모드)와 설정 줄(표가 없는 모드 — 운영) 둘 다에 같은 목록을 둔다(웹에서 지우는 것도 둘 다에서 뺀다).
function cats(fx, list) {
  const items = list.map((name) => ({ name, type: "expense" }));
  putSetting(fx, "custom_categories:house-home", JSON.stringify(items));
  fx.db.accountbook_categories = (fx.db.accountbook_categories || []).filter((row) => row.household_id !== "house-home");
  items.forEach((item, index) => fx.db.accountbook_categories.push({ id: `cat-v229165-${index}`, household_id: "house-home", name: item.name, type: item.type, sort_order: index + 1, created_at: "2026-11-01T00:00:00.000Z" }));
}
// 사용자 분류 읽기(표·설정 줄)만 실패시킨다.
const failCategoryReads = () => intercept(async ({ url, method }) => (method === "GET" && (url.pathname === "/rest/v1/accountbook_categories"
  || (url.pathname === "/rest/v1/accountbook_settings" && decodeURIComponent(url.search).includes("custom_categories"))) ? failure(500) : null));
// 수정 창의 마지막 손댄 때를 앞으로 당긴다(창 5분은 실제 Date.now() 로 잰다).
const ageSessions = (fx, ms) => { for (const row of fx.db.accountbook_settings) { if (!String(row.key).startsWith("kakao_edit_v4:") || !row.value) continue; const value = JSON.parse(row.value); value.updatedAt -= ms; row.value = JSON.stringify(value); } };
// 길마다 DB 호출 수(답을 낸 뒤의 일까지).
const PATH_CALLS = {};
const notePath = (name, calls) => { (PATH_CALLS[name] ||= []).push(calls); };

// ── K1 단톡방 분류 단추 두 걸음 ────────────────────────────────────────────────────────────────────────────────
const STEP_HEAD = (seq) => `✏️ ${seq}번 기록의 분류를 골라 주세요.`;
const STEP_HINT = "목록에 없는 분류는 이름을 보내 주세요. 예: 교육/학습";
const TWO_WAY = (said) => `‘${said}’을 새로 기록할까요?`;
const STALE_NONE = (name, no) => `‘${name}’ 단추는 ${no}번 기록의 분류 고르기예요. 지금 열린 분류 고르기가 없어 아무것도 바꾸지 않았어요.\n다시 고르려면 저장 답의 ‘${no}번 … 분류’ 단추를 눌러 주세요.`;
const STALE_OPEN = (name, no, open) => `‘${name}’ 단추는 ${no}번 기록의 지난 분류 고르기예요. 아무것도 바꾸지 않았어요.\n지금은 ${open}번 기록의 분류를 고르고 있어요. 마지막 카드의 단추를 누르거나 분류 이름을 보내 주세요.\n(그만하려면: 취소)`;
const STALE_STEP = (name, no, open) => `‘${name}’ 단추는 ${no}번 기록의 지난 분류 고르기예요. 아무것도 바꾸지 않았어요.\n지금 열린 ${open}번 수정은 그대로예요.\n(그만하려면: 취소)`;
const GONE = (name, no) => `‘${name}’ 분류는 지금 가계부 분류 목록에 없어 ${no}번 기록의 분류를 바꾸지 않았어요.\n다른 분류를 고르거나 분류 이름을 보내 주세요.\n(그만하려면: 취소)`;
const UNKNOWN = "가계부 분류 목록을 확인하지 못해 분류를 바꾸지 않았어요. 잠시 후 단추를 다시 눌러 주세요.";
const lines = (reply) => reply.plain.split("\n");

// A. 방: 저장 답의 첫 걸음 단추 → 분류 이름 단추 → 그 단추로 바꾸고 기억.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const saved = await say(fx, "모모 6000원", { room });
  notePath("방 한 건 저장", saved.calls);
  check(() => eq(saved.added.length, 1, "K1 방 ‘모모 6000원’ 한 건 저장"), "K1 A");
  check(() => ok(labels(saved).includes("01번 모모 분류→01번 모모 분류"), `K1 방 저장 답에 첫 걸음 단추 ‘01번 모모 분류’(이름 = 보내는 글): ${labels(saved).join(" | ")}`), "K1 A");
  check(() => ok(!saved.buttons.some((b) => /^\d{2}번 모모 분류 \S/.test(b.text)), `K1 방 저장 답에 한 번에 바꾸는 옛 단추 없음: ${labels(saved).join(" | ")}`), "K1 A");
  check(() => ok(saved.buttons.every((b) => b.label.length <= 14 && (!/분류/.test(b.label) || b.label === b.text)), "K1 방 단추 이름 14자 이하·분류 단추는 이름 = 보내는 글"), "K1 A");

  const step = await say(fx, "01번 모모 분류", { room });
  notePath("방 첫 걸음", step.calls);
  const rowId = saved.added[0]?.id;
  // V22.9.179(답 줄이기): 기록 줄 새 꼴(‘01번 메모 · 금액원 · 분류’)
  check(() => ok(step.plain.includes(STEP_HEAD("01")) && step.plain.includes("01번 모모 · 6,000원") && step.plain.includes(STEP_HINT), `K1 방 첫 걸음 답(기록 줄·이름 안내): ${head(step.plain)}`), "K1 A");
  // ③ 바꾸기 전에 어느 기록인지: 바꾼 뒤 답과 같은 기록 줄(날짜). 내 기록이면 지출자 이름은 붙이지 않는다.
  // V22.9.179(답 줄이기): ‘기록:’ 줄 새 꼴(‘메모 · 금액원 · 12월 7일’ — 예전 ‘/ 2026-12-07’)
  check(() => ok(lines(step).includes("기록: 모모 · 6,000원 · 12월 7일"), `K1-③ 방 첫 걸음 답에 기록 줄(날짜): ${head(step.plain)}`), "K1 A");
  const names = pickNames(step);
  check(() => ok(names.length === 10 && step.buttons.every((b) => b.label === b.text && b.text.length <= 14 && pickOf(b.text)?.entryNo === "01" && !/^기타/.test(pickOf(b.text)?.name || "기타")),
    `K1-② 방 분류 이름 단추 10개(이름 = 보내는 글 ‘이름(01번·표식)’, 14자 이하, 기타 없음): ${labels(step).join(" | ")}`), "K1 A");
  // R2-K1: 보내는 글 = 그 기록(id)의 카드 글 — 표식은 이 기록 id 에서 만든 글자(x·i·l·o·숫자 없음), 이름이 길수록 짧다(14자 안).
  check(() => ok(step.buttons.every((b) => b.text === stepText(pickOf(b.text)?.name, "01", rowId, room) && MARK_LETTERS.test(pickOf(b.text)?.mark || "x")
    && pickOf(b.text).mark.length === Math.min(6, 14 - pickOf(b.text).name.length - 6)), `R2-K1 방 단추 글 = 그 기록의 카드 글(표식 글자·길이): ${labels(step).join(" | ")}`), "R2-K1");
  check(() => ok(["외식", "카페/간식", "장보기", "의료/병원", "문화/여가"].every((n) => names.includes(n)), `K1 방 분류 단추에 이번 달 상위 셋 밖의 분류도(의료/병원·문화/여가): ${names.join(",")}`), "K1 A");
  check(() => ok(step.raw.includes("예: @말해가계부 교육/학습") && step.raw.includes("(그만하려면: @말해가계부 취소)"), "K1 방 첫 걸음 답의 예시·그만하기에 봇 부르기"), "K1 A");
  check(() => eq(writes(step), "0/0/0", "K1 방 첫 걸음은 기록을 쓰지 않음"), "K1 A");
  const session = editSessions(fx).find((s) => String(s.entryId) === String(rowId));
  check(() => eq(`${session?.step}/${session?.field}/${session?.entryNo}/${session?.categoryStepV229165}`, "awaiting_value/category/01/true", "K1 방 첫 걸음이 그 기록의 분류 단계를 엶(분류 단계 표시)"), "K1 A");
  check(() => eq((session?.valueOptions || []).join(","), names.join(","), "K1-⑤ 창의 번호 목록 = 보인 단추 이름 차례"), "K1 A");

  const button = pressText(step, "카페/간식");
  check(() => ok(button === stepText("카페/간식", "01", rowId, room) && /^카페\/간식\(01번·[a-hjkmnp-wyz]{3}\)$/.test(button), `K1-② 방 ‘카페/간식’ 단추가 보내는 글(이름 다섯 자 → 표식 세 글자): ${button}`), "K1 A");
  const pick = await say(fx, button, { room });
  notePath("방 둘째 걸음", pick.calls);
  check(() => ok(pick.plain.startsWith("✅ 01번 분류를 '카페/간식'으로 변경했어요."), `K1 방 둘째 걸음 답: ${head(pick.plain)}`), "K1 A");
  check(() => eq(`${ids(pick.changed)}|${rowById(fx, rowId).category}|${pick.txWrites}`, `${rowId}|카페/간식|1`, "K1 방 둘째 걸음이 그 기록 하나만 바꿈(바뀐 거래 id·저장된 행·쓰기 1)"), "K1 A");
  check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::카페/간식": ["모모"] }), "K1 방 ‘모모’ 를 카페/간식 키워드로 기억(키워드 줄 쓰기)"), "K1 A");
  const past = await say(fx, "어제 하늘 7000원", { room });
  check(() => ok(past.added.length === 1 && past.added[0].date === "2026-12-06" && !past.buttons.some((b) => /분류/.test(b.text)), `K1 방 어제 기록의 저장 답에는 분류 단추 없음(오늘 기록만): ${labels(past).join(" | ")}`), "K1 A");
});

// B. 방: 목록 밖 이름·번호, 분류 단계 중 기록 꼴(두 길 안내)·강한 기록(새 기록).
await scene(async (fx) => {
  const room = await newRoom(fx);
  const first = await say(fx, "모모 6000원", { room });
  const second = await say(fx, "가나 3000원", { room });
  await say(fx, "01번 모모 분류", { room });
  const outside = await say(fx, "교육/학습", { room });
  check(() => eq(rowById(fx, first.added[0]?.id).category, "교육/학습", `K1 방 목록 밖 분류 이름(교육/학습)도 받음: ${head(outside.plain)}`), "K1 B");
  check(() => ok((keywordsOf(fx)["expense::교육/학습"] || []).includes("모모"), "K1 방 목록 밖 이름도 키워드 기억"), "K1 B");

  await say(fx, "02번 가나 분류", { room });
  const lowA = await say(fx, "밥 5000원", { room });
  notePath("방 분류 단계 두 길 안내", lowA.calls);
  check(() => ok(lowA.plain.startsWith(TWO_WAY("밥 5000원")) && labels(lowA).join("|") === "선택한 기록 보기→선택한 기록 보기|취소→취소", `K1 방 분류 단계의 ‘밥 5000원’ 은 두 길 안내: ${head(lowA.plain)} ${labels(lowA).join("|")}`), "K1 B");
  check(() => eq(writes(lowA), "0/0/0", "K1 방 두 길 안내는 아무것도 바꾸지 않음"), "K1 B");
  const lowB = await say(fx, "02번 가나 분류", { room });
  const typo = await say(fx, "모모 9000원", { room });
  check(() => ok(lowB.plain.includes(STEP_HEAD("02")) && typo.plain.startsWith(TWO_WAY("모모 9000원")) && typo.added.length === 0, `K1 방 분류 단계의 ‘모모 9000원’(칸 이름 ‘메모’ 와 닮은 말)도 두 길 안내: ${head(typo.plain)}`), "K1 B");
  await say(fx, "02번 가나 분류", { room });
  const strong = await say(fx, "커피 4500원", { room });
  check(() => ok(strong.plain.startsWith("✏️ 02번 수정은 끝내고, 보낸 내용을 새 기록으로 처리했어요.") && strong.added.length === 1 && strong.added[0].amount === 4500, `K1 방 분류 단계의 강한 기록 말은 예전처럼 새 기록: ${head(strong.plain)}`), "K1 B");
  const again = await say(fx, "02번 가나 분류", { room });
  const third = await say(fx, "3", { room });
  const third3 = pickOf(again.buttons[2]?.text || "")?.name;
  check(() => ok(!!third3 && ids(third.changed) === second.added[0]?.id && rowById(fx, second.added[0]?.id).category === third3, `K1 방 분류 단계의 번호 ‘3’ = 셋째 단추(${third3}) — 그 기록만 바뀜: ${head(third.plain)}`), "K1 B");
});

// C. 방: 지운 기록 뒤 옛 첫 걸음 단추·어긋난 번호(이미 다른 분류·낱말 다름·없는 번호)·직접 쓴 한 번에 바꾸기.
await scene(async (fx) => {
  const room = await newRoom(fx);
  await say(fx, "모모 6000원", { room });
  const later = await say(fx, "모모 7000원", { room });
  await say(fx, "삭제 01번", { room });
  const stale = await say(fx, "01번 모모 분류", { room });
  // V22.9.179(답 줄이기): 기록 줄 새 꼴(‘01번 메모 · 금액원 · 분류’)
  check(() => ok(stale.plain.includes(STEP_HEAD("01")) && stale.plain.includes("01번 모모 · 7,000원"), `K1 방 앞 기록을 지운 뒤 옛 첫 걸음 단추는 지금 01번(7,000원)을 보여 주고 바꾸지 않음: ${head(stale.plain)}`), "K1 C");
  const cancel = await say(fx, "취소", { room });
  check(() => eq(`${stale.changed.length}/${cancel.changed.length}/${rowById(fx, later.added[0]?.id).category}`, "0/0/기타지출", "K1 방 옛 단추 뒤 취소 — 기록 그대로"), "K1 C");
});
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  await say(fx, "하늘 7000원", { room });
  const direct = await say(fx, "01번 모모 분류 외식", { room });
  check(() => eq(rowById(fx, momo.added[0]?.id).category, "외식", `K1 방 직접 쓴 ‘01번 모모 분류 외식’ 은 그대로 받음: ${head(direct.plain)}`), "K1 C");
  const same = await say(fx, "01번 모모 분류", { room });
  notePath("방 첫 걸음 어긋남", same.calls);
  check(() => ok(same.plain.includes("지금 ‘외식’ 분류라 바꾸지 않았어요."), `K1 방 이미 다른 분류면 알리고 바꾸지 않음: ${head(same.plain)}`), "K1 C");
  const other = await say(fx, "02번 모모 분류", { room });
  const missing = await say(fx, "09번 모모 분류", { room });
  notePath("방 첫 걸음 어긋남", other.calls);
  notePath("방 첫 걸음 어긋남", missing.calls);
  check(() => ok(other.plain.includes("번호가 바뀌었어요.") && missing.plain.includes("번호가 바뀌었어요."), `K1 방 낱말 다른 번호·없는 번호는 번호 안내: ${head(other.plain)} / ${head(missing.plain)}`), "K1 C");
  check(() => eq([same, other, missing].map((r) => `${r.changed.length}${r.txWrites}`).join(","), "00,00,00", "K1 방 어긋난 첫 걸음은 기록을 쓰지 않음"), "K1 C");
  check(() => eq(editSessions(fx).filter((s) => s.step === "awaiting_value" && s.field === "category").length, 0, "K1 방 어긋난 첫 걸음은 분류 단계를 열지 않음"), "K1 C");
});

// D. 방: 첫 걸음 뒤 다른 사람이 금액을 고치면 둘째 걸음은 바꾸지도 기억하지도 않음.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  const step = await say(fx, "01번 모모 분류", { room });
  await say(fx, "수정 01번 금액 6500", { user: WIFI, room });
  const late = await say(fx, pressText(step, "외식"), { room });
  check(() => ok(late.plain.startsWith("그사이 기록이 바뀌었어요."), `K1 방 그사이 바뀐 기록 알림: ${head(late.plain)}`), "K1 D");
  check(() => eq(`${rowById(fx, momo.added[0]?.id).category}/${rowById(fx, momo.added[0]?.id).amount}/${late.txWrites}`, "기타지출/6500/0", "K1 방 그사이 바뀐 기록은 분류를 바꾸지 않음(저장된 행)"), "K1 D");
  check(() => eq(JSON.stringify(keywordsOf(fx)), "{}", "K1 방 그사이 바뀐 기록은 키워드를 기억하지 않음"), "K1 D");
});

// E. 방: 열린 다른 수정 창 위에서 첫 걸음.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  const sky = await say(fx, "하늘 7000원", { room });
  await say(fx, "수정 02번", { room });
  const step = await say(fx, "01번 모모 분류", { room });
  const pick = await say(fx, pressText(step, "장보기"), { room });
  check(() => ok(step.plain.includes(STEP_HEAD("01")), `K1 방 열린 창 위의 첫 걸음도 엶: ${head(step.plain)}`), "K1 E");
  check(() => eq(`${rowById(fx, momo.added[0]?.id).category}/${rowById(fx, sky.added[0]?.id).category}/${ids(pick.changed)}`, `장보기/기타지출/${momo.added[0]?.id}`, "K1 방 열린 창 위의 첫 걸음 뒤 단추는 그 기록만 바꿈"), "K1 E");
});

// F. 1:1: 저장 답의 단추는 예전 꼴 그대로, 쓴 첫 걸음 글은 받음(분류 단계 단추 = 이름, 보내는 글 = ‘이름(NN번)’).
await scene(async (fx) => {
  const momo = await say(fx, "모모 6000원");
  const sky = await say(fx, "하늘 7000원");
  notePath("1:1 한 건 저장", sky.calls);
  check(() => ok(sky.buttons.length === 3 && sky.buttons.every((b) => /^2026년 12월 7일 수정 02번 하늘 7000원 분류 \S+ #[0-9a-z]{6}$/.test(b.text)), `K1 1:1 저장 답의 분류 단추는 예전 꼴(해·날짜·금액·표식): ${labels(sky).join(" | ")}`), "K1 F");
  const step = await say(fx, "01번 모모 분류");
  notePath("1:1 첫 걸음", step.calls);
  check(() => ok(step.text.includes(STEP_HEAD("01")) && step.buttons.length === 10 && step.buttons.every((b) => b.text === stepText(b.label, "01", momo.added[0]?.id, "") && /·[a-hjkmnp-wyz]{6}\)$/.test(b.text)),
    `K1 1:1 에서 쓴 첫 걸음 글도 분류 단계를 엶(단추 이름 = 분류 이름, 보내는 글 ‘이름(01번·표식 여섯 글자)’): ${labels(step).slice(0, 3).join(" | ")}`), "K1 F");
  const pick = await say(fx, "의료/병원");
  notePath("1:1 둘째 걸음", pick.calls);
  check(() => eq(`${ids(pick.changed)}|${rowById(fx, momo.added[0]?.id).category}`, `${momo.added[0]?.id}|의료/병원`, "K1 1:1 둘째 걸음(이름을 씀)이 그 기록 분류를 바꿈"), "K1 F");
});

// G. 방: 기록만 구성원 — 저장 답에 분류 단추 없음, 쓴 첫 걸음 글은 거절.
await scene(async (fx) => {
  putSetting(fx, "household_member_policy_v22943:house-home", JSON.stringify({ version: 1, mode: "record_only" }));
  const room = await newRoom(fx);
  const saved = await say(fx, "모모 6000원", { user: WIFI, room });
  check(() => ok(saved.added.length === 1 && !saved.buttons.some((b) => /분류/.test(b.text)), `K1 기록만 구성원 저장 답에 분류 단추 없음: ${labels(saved).join(" | ")}`), "K1 G");
  const step = await say(fx, "01번 모모 분류", { user: WIFI, room });
  check(() => ok(step.plain.includes("‘기록만’으로 정해") && step.changed.length === 0 && editSessions(fx).length === 0, `K1 기록만 구성원의 첫 걸음 글은 거절: ${head(step.plain)}`), "K1 G");
});

// H. K1-① 방: 라우터가 다른 명령으로 읽는 분류 이름(‘복구’·‘오늘기록’)은 단추로 내지 않는다(바탕: 분류 이름 ‘복구’ 단추가 지운 02번을 되살렸다).
//    단추로 낸 이름(‘예산’·‘취소’·‘기록’)은 창에서 그 분류가 되고, 창이 없는 사람이 보내면 명령이 아니라 지난 단추 알림이다.
await scene(async (fx) => {
  cats(fx, ["복구", "예산", "취소", "기록", "오늘기록", "외식"]);
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  const sky = await say(fx, "하늘 5000원", { room });
  await say(fx, "삭제 02번", { room });
  const step = await say(fx, "01번 모모 분류", { room });
  // 재검토 R2-K1: 표식이 붙은 ‘복구(01번·…)’ 는 복구 명령 꼴이 아니라 고르기로 닿아 단추로 낸다(아래 — 창 없는 사람이 눌러도 복구되지 않는다). ‘오늘기록’ 은 여전히 단추 없음.
  check(() => eq(pickNames(step).join(","), shownWithDefaultsV229171(["복구", "예산", "취소", "기록", "오늘기록", "외식"], ["오늘기록"]).join(","), `K1-① 방 명령과 겹치는 이름(오늘기록)은 단추 없음, 표식이 붙은 ‘복구’ 는 단추: ${labels(step).join(" | ")}`), "K1 ①");
  check(() => ok(!pickNames(step).includes("오늘기록"), "K1-① ‘오늘기록’ 단추 없음(V22.9.171 — 기본 분류를 이어도)"), "K1 ①");
  check(() => ok(step.buttons.length > 0 && step.buttons.every((b) => SKILL.kakaoCategoryStepButtonReachesV229165(b.text)), "K1-① 낸 단추 글은 모두 라우터를 지나 분류 고르기로 닿는다(같은 판정)"), "K1 ①");
  for (const name of ["예산", "기록", "복구"]) {
    const other = await say(fx, pressText(step, name), { user: WIFI, room });
    notePath("방 지난 단추(창 없음)", other.calls);
    check(() => eq(other.plain, STALE_NONE(name, "01"), `K1-① 창이 없는 사람의 ‘${name}(01번)’ 은 명령이 아니라 지난 단추 알림`), "K1 ①");
    check(() => eq(writes(other), "0/0/0", `K1-① ‘${name}(01번)’ 쓰기 없음`), "K1 ①");
  }
  const pick = await say(fx, pressText(step, "취소"), { room });
  check(() => eq(`${ids(pick.changed)}|${rowById(fx, momo.added[0]?.id).category}`, `${momo.added[0]?.id}|취소`, `K1-① 창의 ‘취소(01번)’ 단추는 그 기록 분류를 ‘취소’ 로(창 닫기 명령이 아님): ${head(pick.plain)}`), "K1 ①");
  check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::취소": ["모모"] }), "K1-① 고른 분류로 키워드 기억"), "K1 ①");
  check(() => eq(`${storedRow(fx, sky.added[0]?.id) ? "있음" : "지움"}|${ids(dayRows(fx))}`, `지움|${momo.added[0]?.id}`, "K1-① 지운 02번은 지운 그대로(되살아나지 않음 — 오늘 기록 = 01번 하나)"), "K1 ①");
});
// 재검토 R2-K1: 창 주인이 표식이 붙은 ‘복구’ 단추를 누르면 그 기록의 분류가 ‘복구’ — 지운 02번은 지운 그대로(바탕 첫 판: 분류 이름 ‘복구’ 단추가 02번을 되살렸다).
await scene(async (fx) => {
  cats(fx, ["복구", "외식"]);
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  const sky = await say(fx, "하늘 5000원", { room });
  await say(fx, "삭제 02번", { room });
  const step = await say(fx, "01번 모모 분류", { room });
  const restore = await say(fx, pressText(step, "복구"), { room });
  check(() => eq(`${ids(restore.changed)}|${rowById(fx, momo.added[0]?.id).category}|${storedRow(fx, sky.added[0]?.id) ? "있음" : "지움"}|${ids(dayRows(fx))}|${JSON.stringify(keywordsOf(fx))}`,
    `${momo.added[0]?.id}|복구|지움|${momo.added[0]?.id}|${JSON.stringify({ "expense::복구": ["모모"] })}`, `R2-K1 창의 ‘복구’ 단추는 그 기록 분류만 바꿈(지운 02번 그대로): ${head(restore.plain)}`), "K1 ①");
});
// 창이 다르게 읽는 이름(전각 글자)은 단추 없음 — 같은 판정.
await scene(async (fx) => {
  cats(fx, ["２차", "（주）회식", "외식"]);
  const room = await newRoom(fx);
  await say(fx, "모모 6000원", { room });
  const step = await say(fx, "01번 모모 분류", { room });
  check(() => eq(pickNames(step).join(","), shownWithDefaultsV229171(["２차", "（주）회식", "외식"], ["２차", "（주）회식"]).join(","), `K1-① 방 창이 다르게 읽는 이름(２차·（주）회식)은 단추 없음: ${labels(step).join(" | ")}`), "K1 ①");
  check(() => ok(!pickNames(step).some((name) => ["２차", "（주）회식"].includes(name)), "K1-① 전각 이름 단추 없음(V22.9.171 — 기본 분류를 이어도)"), "K1 ①");
});

// I. K1-② 두 카드(방·1:1): 앞 카드의 단추를 뒤에 연 창에서 누르면 아무것도 바꾸지 않고 알린다(창 그대로). 바탕: 앞 카드의 ‘외식’ 이 02번을 바꾸고 ‘하늘’ 을 기억했다.
for (const where of ["방", "1:1"]) {
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const momo = await say(fx, "모모 6000원", { room });
    const sky = await say(fx, "하늘 7000원", { room });
    const c1 = await say(fx, "01번 모모 분류", { room });
    const c2 = await say(fx, "02번 하늘 분류", { room });
    check(() => eq(`${pressText(c1, "외식")}|${pressText(c2, "외식")}`, `${stepText("외식", "01", momo.added[0]?.id, room)}|${stepText("외식", "02", sky.added[0]?.id, room)}`, `K1-② [${where}] 두 카드의 같은 이름 단추는 보내는 글이 다르다`), "K1 ②");
    const stale = await say(fx, pressText(c1, "외식"), { room });
    notePath(`${where} 지난 카드 단추`, stale.calls);
    check(() => ok(stale.plain.startsWith(STALE_OPEN("외식", "01", "02")), `K1-② [${where}] 앞 카드 단추는 알림만: ${head(stale.plain)}`), "K1 ②");
    check(() => eq(`${writes(stale)}|${JSON.stringify(keywordsOf(fx))}`, "0/0/0|{}", `K1-② [${where}] 앞 카드 단추는 기록·키워드를 쓰지 않음`), "K1 ②");
    check(() => eq(stale.buttons.map((b) => b.text).join(","), c2.buttons.map((b) => b.text).join(","), `K1-② [${where}] 알림에 지금 창(02번)의 단추를 다시 냄`), "K1 ②");
    const open = editSessions(fx).find((s) => String(s.entryId) === String(sky.added[0]?.id));
    check(() => eq(`${open?.step}/${open?.field}/${open?.entryNo}`, "awaiting_value/category/02", `K1-② [${where}] 02번 창은 그대로`), "K1 ②");
    const pick = await say(fx, pressText(c2, "외식"), { room });
    check(() => eq(`${ids(pick.changed)}|${rowById(fx, sky.added[0]?.id).category}|${rowById(fx, momo.added[0]?.id).category}`, `${sky.added[0]?.id}|외식|기타지출`, `K1-② [${where}] 지금 카드의 단추는 02번만 바꿈`), "K1 ②");
    check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::외식": ["하늘"] }), `K1-② [${where}] 키워드는 02번 낱말만 기억`), "K1 ②");
  });
}

// J. K1-③ 방: 두 사람이 같은 ‘모모 6000원’ — 앞 기록을 지운 뒤 옛 첫 걸음 단추는 지금 01번(남의 기록)을 연다. 카드가 지출자 이름을 보이고, 바뀌는 것은 카드에 보인 그 기록이다.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const mine = await say(fx, "모모 6000원", { room });
  const theirs = await say(fx, "모모 6000원", { user: WIFI, room });
  await say(fx, "삭제 01번", { room });
  const oldButton = mine.buttons.find((b) => /^\d{2}번 모모 분류$/.test(b.text))?.text || "";
  const step = await say(fx, oldButton, { room });
  // V22.9.179(답 줄이기): ‘기록:’ 줄 새 꼴(‘메모 · 금액원 · 12월 7일’ — 예전 ‘/ 2026-12-07’)
  check(() => ok(oldButton === "01번 모모 분류" && lines(step).includes("기록: 모모 · 6,000원 · 12월 7일 (WIFI♥)"), `K1-③ 남의 기록을 연 카드에 지출자 이름: ${head(step.plain)}`), "K1 ③");
  const pick = await say(fx, pressText(step, "외식"), { room });
  check(() => eq(`${ids(pick.changed)}|${rowById(fx, theirs.added[0]?.id).category}|${storedRow(fx, mine.added[0]?.id) ? "있음" : "지움"}|${ids(dayRows(fx))}`, `${theirs.added[0]?.id}|외식|지움|${theirs.added[0]?.id}`, "K1-③ 바뀌는 기록 = 카드에 보인 기록(내 지운 기록은 지운 그대로)"), "K1 ③");
  // V22.9.179(답 줄이기): ‘기록:’ 줄 새 꼴(‘메모 · 금액원 · 12월 7일’ — 예전 ‘/ 2026-12-07’)
  check(() => ok(pick.plain.includes("기록: 모모 · 6,000원 · 12월 7일 (WIFI♥)"), `K1-③ 바꾼 뒤 답도 같은 기록 줄: ${head(pick.plain)}`), "K1 ③");
});

// K. K1-④ (방·1:1): 고를 때 그 말 때 읽은 지금 분류 목록으로 다시 본다 — 사용자 분류를 읽지 못하면 읽기 실패 답, 창을 연 뒤 웹에서 지운 분류는 바꾸지 않고 알림.
//    바탕: 읽지 못해도·지운 뒤에도 ‘나의분류’ 로 바꾸고 키워드를 기억했다. 둘 다 창은 그대로, 쓰기 0.
for (const where of ["방", "1:1"]) {
  await scene(async (fx) => {
    cats(fx, ["나의분류", "외식"]);
    const room = where === "방" ? await newRoom(fx) : "";
    const momo = await say(fx, "모모 6000원", { room });
    const step = await say(fx, "01번 모모 분류", { room });
    const shownK4 = shownWithDefaultsV229171(["나의분류", "외식"]);
    check(() => eq(pickNames(step).join(","), shownK4.join(","), `K1-④ [${where}] 사용자 분류 단추`), "K1 ④");
    const restore = failCategoryReads();
    let unknown;
    try { unknown = await say(fx, pressText(step, "나의분류"), { room }); } finally { restore(); }
    notePath(`${where} 분류 읽기 실패`, unknown.calls);
    check(() => ok(unknown.plain.startsWith(UNKNOWN) && unknown.buttons.map((b) => b.text).join(",") === step.buttons.map((b) => b.text).join(","), `K1-④ [${where}] 사용자 분류를 읽지 못하면 읽기 실패 답(단추 그대로): ${head(unknown.plain)}`), "K1 ④");
    check(() => eq(`${writes(unknown)}|${JSON.stringify(keywordsOf(fx))}`, "0/0/0|{}", `K1-④ [${where}] 읽기 실패는 기록·키워드를 쓰지 않음`), "K1 ④");
    cats(fx, ["외식"]);
    const gone = await say(fx, where === "방" ? pressText(step, "나의분류") : "나의분류", { room });
    notePath(`${where} 지운 분류`, gone.calls);
    // V22.9.171 C-3: 남은 단추 = 보였던 단추에서 지운 ‘나의분류’ 만 뺀 것(기본 분류 포함).
    check(() => ok(gone.plain.startsWith(GONE("나의분류", "01")) && gone.buttons.map((b) => b.text).join(",") === shownK4.filter((name) => name !== "나의분류").map((name) => stepText(name, "01", momo.added[0]?.id, room)).join(","), `K1-④ [${where}] 지운 분류(${where === "방" ? "단추" : "이름을 씀"})는 알리고 남은 단추만: ${head(gone.plain)} ${labels(gone).join("|")}`), "K1 ④");
    check(() => eq(`${writes(gone)}|${rowById(fx, momo.added[0]?.id).category}|${JSON.stringify(keywordsOf(fx))}`, "0/0/0|기타지출|{}", `K1-④ [${where}] 지운 분류는 기록·키워드를 쓰지 않음`), "K1 ④");
    const pick = await say(fx, pressText(step, "외식"), { room });
    check(() => eq(`${ids(pick.changed)}|${rowById(fx, momo.added[0]?.id).category}|${JSON.stringify(keywordsOf(fx))}`, `${momo.added[0]?.id}|외식|${JSON.stringify({ "expense::외식": ["모모"] })}`, `K1-④ [${where}] 창은 그대로 — 남은 단추로 고름`), "K1 ④");
  });
}

// L. K1-⑤ (방·1:1): 띄어쓰기가 든 이름도 단추, 14자를 넘는 단추 글의 이름은 단추가 없고 이름을 보내면 받는다. 번호 답 = 보인 단추 차례(바탕: 보인 단추와 다른 전체 목록 차례).
for (const where of ["방", "1:1"]) {
  await scene(async (fx) => {
    cats(fx, ["아주아주긴사용자분류명", "긴 이름", "목록둘"]);
    const room = where === "방" ? await newRoom(fx) : "";
    const momo = await say(fx, "모모 6000원", { room });
    const sky = await say(fx, "하늘 7000원", { room });
    const step = await say(fx, "01번 모모 분류", { room });
    // 재검토 R2-K1: 1:1 은 단추 이름이 분류 이름(14자 안)이라 보내는 글(이름 + 여섯 글자 표식)이 14자를 넘어도 단추를 낸다. 방은 이름 = 보내는 글이라 14자 안의 글만.
    // V22.9.171 C-3: 사용자 분류 뒤에 기본 분류가 이어진다(단추 10개까지) — 방은 14자를 넘는 단추 글의 이름을 빼고 센다.
    const shown = shownWithDefaultsV229171(["아주아주긴사용자분류명", "긴 이름", "목록둘"], where === "방" ? ["아주아주긴사용자분류명"] : []);
    check(() => eq(pickNames(step).join(","), shown.join(","), `K1-⑤ [${where}] 단추 = 띄어 쓴 이름 포함, 방은 14자를 넘는 단추 글의 이름 없음: ${labels(step).join(" | ")}`), "K1 ⑤");
    const first = await say(fx, "1", { room });
    check(() => eq(`${ids(first.changed)}|${rowById(fx, momo.added[0]?.id).category}`, `${momo.added[0]?.id}|${shown[0]}`, `K1-⑤ [${where}] 번호 ‘1’ = 첫 단추 ‘${shown[0]}’: ${head(first.plain)}`), "K1 ⑤");
    await say(fx, "02번 하늘 분류", { room });
    const typed = await say(fx, "아주아주긴사용자분류명", { room });
    check(() => eq(`${ids(typed.changed)}|${rowById(fx, sky.added[0]?.id).category}`, `${sky.added[0]?.id}|아주아주긴사용자분류명`, `K1-⑤ [${where}] 긴 이름은 이름을 보내도 받음(방은 단추가 없어 이것만): ${head(typed.plain)}`), "K1 ⑤");
    const wantKeywords = where === "방" ? { "expense::긴 이름": ["모모"], "expense::아주아주긴사용자분류명": ["하늘"] } : { "expense::아주아주긴사용자분류명": ["모모", "하늘"] };
    check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify(wantKeywords), `K1-⑤ [${where}] 키워드 둘 기억`), "K1 ⑤");
  });
}

// M. K1-② 창 밖의 단추 글(방·1:1): 창 없음·창 만료·다른 단계(내용)의 창 — 아무것도 바꾸지 않고 알림(바탕: 못 알아들음·내용을 ‘외식’ 으로 바꿈). 내용 단계 창은 그대로 이어진다.
for (const where of ["방", "1:1"]) {
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const momo = await say(fx, "모모 6000원", { room });
    // 그 기록 카드의 글과, 표식 없이 쓴 ‘이름(01번)’.
    for (const text of [stepText("외식", "01", momo.added[0]?.id, room), "긴 이름(01번)"]) {
      const none = await say(fx, text, { room });
      notePath(`${where} 지난 단추(창 없음)`, none.calls);
      check(() => eq(`${none.plain}|${writes(none)}`, `${STALE_NONE(pickOf(text).name, "01")}|0/0/0`, `K1-② [${where}] 창 없는 ‘${text}’ 는 알림만`), "K1 창 밖");
    }
    const step = await say(fx, "01번 모모 분류", { room });
    ageSessions(fx, 6 * 60 * 1000);
    const expired = await say(fx, pressText(step, "외식"), { room });
    notePath(`${where} 지난 단추(창 만료)`, expired.calls);
    check(() => eq(`${expired.plain}|${writes(expired)}`, `${STALE_NONE("외식", "01")}|0/0/0`, `K1-② [${where}] 만료된 창의 단추는 알림만`), "K1 창 밖");
    await say(fx, "수정 01번", { room });
    await say(fx, "4", { room });
    const memoStep = await say(fx, pressText(step, "외식"), { room });
    notePath(`${where} 지난 단추(다른 단계)`, memoStep.calls);
    check(() => eq(`${memoStep.plain}|${writes(memoStep)}|${rowById(fx, momo.added[0]?.id).memo}`, `${STALE_STEP("외식", "01", "01")}|0/0/0|모모`, `K1-② [${where}] 내용 단계 창의 분류 단추 글은 메모가 되지 않음`), "K1 창 밖");
    const memo = await say(fx, "점심", { room });
    check(() => eq(`${ids(memo.changed)}|${rowById(fx, momo.added[0]?.id).memo}|${rowById(fx, momo.added[0]?.id).category}`, `${momo.added[0]?.id}|점심|기타지출`, `K1-② [${where}] 알림 뒤 내용 단계 창은 그대로 이어짐: ${head(memo.plain)}`), "K1 창 밖");
  });
}

// N. 판정 단위: 단추로 내는 글 = 라우터를 지나 분류 고르기로 닿는 글 그대로(skill-handler 의 한 판정을 단추·라우터가 같이 쓴다 — 재검토 R2-K3: 창이 받을 글이 단추 글과
//    글자까지 같을 때만).
check(() => {
  const reach = (t) => SKILL.kakaoCategoryStepButtonReachesV229165(t);
  eq(["외식(01번·ab)", "외식(01번·abcdef)", "취소(01번·ab)", "예산(01번·ab)", "기록(01번·ab)", "도움말(01번·ab)", "긴 이름(01번·ab)", "카페/간식(01번·abc)", "외식(01번)"].map(reach).join(","),
    "true,true,true,true,true,true,true,true,true", "K1-① 판정: 분류 고르기로 닿는 글(표식 없이 쓴 ‘외식(01번)’ 도 고르기 글 — 창이 표식을 보고 알림만 한다)");
  // 표식이 붙으면 ‘복구 01번’·‘삭제 01번’ 명령 꼴이 아니라 고르기로 닿는다(표식 없는 ‘복구(01번)’·‘삭제(01번)’ 은 예전처럼 명령 — 단추로 내지 않는다).
  eq(["복구(01번·ab)", "삭제(01번·ab)", "복구(01번)", "삭제(01번)"].map(reach).join(","), "true,true,false,false", "R2-K1 판정: 표식이 붙은 ‘복구·삭제’ 는 고르기, 표식 없는 꼴은 명령");
  eq(["수정(01번·ab)", "오늘기록(01번·ab)", "요약(01번·ab)", "정산(01번·ab)", "어제(01번·ab)", "기록방법(01번·ab)", "외식(1번·ab)", "외식(001번·ab)", "외식", "외식(01번·abcdefg)",
    "외식(01번·AB)", "외식(01번·a1)", "외식(01번ab)"].map(reach).join(","), Array(13).fill("false").join(","), "K1-① 판정: 다른 명령·꼴이 다른 글은 아님");
  // 재검토 R2-K3: 봇 부름이 든 글은 창에 가는 글(부름을 뗀 ‘외식(…)’)이 단추 글과 달라 단추로 내지 않는다(바탕: 양쪽에서 부름을 떼고 견줘 ‘말해가계부 외식’ 단추가 1:1 에서
  // ‘외식’ 을 골랐다).
  eq(["@말해가계부 외식(01번·ab)", "말해가계부 외식(01번·ab)", "@말해가계부 외식(01번)"].map(reach).join(","), "false,false,false", "R2-K3 판정: 봇 부름이 든 글은 아님");
  // 열린 창까지 가는 동안 글이 바뀌는 이름(전각 숫자·괄호·빗금 — 창은 ‘2차’·‘카페/간식’ 으로 읽거나 고르기로 못 읽는다)은 단추로 내지 않는다(눌러도 고를 수 없는 단추).
  eq(["２차(01번·ab)", "（주）회식(01번·ab)", "카페／간식(01번·ab)"].map(reach).join(","), "false,false,false", "K1-① 판정: 창이 다르게 읽는 글은 아님");
  // R2-K1 단추 글 꼴: 방은 14자 안(이름이 길수록 표식이 짧고, 두 글자도 남지 않으면 단추 없음), 1:1 은 이름 14자 안 + 여섯 글자. id·두 자리 번호가 없으면 없음.
  const id = "11111111-2222-4333-8444-555555555555";
  const full = pickOf(stepText("외식", "01", id, ""))?.mark || "";
  eq(`${full.length}|${MARK_LETTERS.test(full)}`, "6|true", "R2-K1 표식: 기록 id 에서 만든 여섯 글자, x·i·l·o·숫자 없음");
  eq(["가", "외식", "목록둘", "긴 이름", "카페/간식", "여섯글자이름", "일곱글자의이름"].map((name) => stepText(name, "01", id, "방")).join("|"),
    `가(01번·${full})|외식(01번·${full})|목록둘(01번·${full.slice(0, 5)})|긴 이름(01번·${full.slice(0, 4)})|카페/간식(01번·${full.slice(0, 3)})|여섯글자이름(01번·${full.slice(0, 2)})|`,
    "R2-K1 방 단추 글: 14자 안, 표식은 남는 자리만큼(두 글자 아래면 없음)");
  eq([stepText("열네글자의아주아주긴분류이름", "01", id, ""), stepText("열다섯글자의아주아주긴분류이름이", "01", id, ""), stepText("외식", "01", "", ""), stepText("외식", "1", id, "")].join("|"),
    `열네글자의아주아주긴분류이름(01번·${full})|||`, "R2-K1 1:1 단추 글: 이름 14자 안 + 여섯 글자, id·두 자리 번호가 없으면 없음");
  eq(JSON.stringify(pickOf("긴 이름(12번)")), JSON.stringify({ name: "긴 이름", seq: 12, entryNo: "12", mark: "" }), "K1-② 단추 글 읽기(표식 없음)");
  eq(JSON.stringify(pickOf("긴 이름(12번·ab)")), JSON.stringify({ name: "긴 이름", seq: 12, entryNo: "12", mark: "ab" }), "R2-K1 단추 글 읽기(표식)");
  // 정해 둔 id 200개 × 이름 넷: 표식 글자·되읽기·라우터 판정(낸 글이 그대로 창에 닿는다)·다듬기(카드 번호 가리기가 표식을 지우지 않는다).
  let bad = 0;
  for (let i = 0; i < 200; i += 1) {
    const h = crypto.createHash("sha256").update(`v229165-r2-step-mark-${i}`).digest("hex");
    const rid = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    for (const [name, where] of [["외식", "방"], ["카페/간식", "방"], ["긴 이름", "방"], ["의료/병원", ""]]) {
      const text = stepText(name, "07", rid, where), parsed = pickOf(text);
      if (!parsed || parsed.name !== name || parsed.entryNo !== "07" || !MARK_LETTERS.test(parsed.mark) || !reach(text) || !AMOUNT.normalizeText(text).endsWith(parsed.mark)) bad += 1;
    }
  }
  eq(bad, 0, "R2-K1 정해 둔 id 200개 × 이름 넷: 표식 글자·되읽기·라우터 판정·다듬기 뒤 표식 그대로");
}, "K1 판정 단위");

// P. 재검토 R2-K1 같은 번호를 다시 쓴 카드 — 어제 01번 카드(방은 다른 사람, 1:1 은 같은 사람)·같은 날 삭제로 당겨진 01번(같은 사람)·다른 사람이 누른 옛 01번 카드: 지금 열린
//    01번 창의 기록을 바꾸지 않고 알린다(쓰기 0·키워드 그대로·창 그대로 — 알림에 지금 카드의 단추). 그 창은 자기 카드 단추로 고른다. 바탕: 번호만 같으면 지금 창의 기록을 바꾸고
//    그 낱말을 키워드로 기억했다(바탕 호출: 방 21·20, 1:1 19).
const SAME_NO = (name, no) => `‘${name}’ 단추는 다른 카드의 ${no}번 기록(다른 날이거나 번호가 바뀌기 전 기록) 분류 고르기예요. 아무것도 바꾸지 않았어요.`;
async function sameNumberCase(fx, where, { oldButton, owner, sky, step, label }) {
  const room = where.room;
  const stale = await say(fx, oldButton, { user: owner, room });
  notePath(`${where.name} 같은 번호 다른 카드`, stale.calls);
  check(() => ok(!!oldButton && oldButton !== pressText(step, "외식") && pickOf(oldButton)?.entryNo === "01" && pickOf(pressText(step, "외식"))?.entryNo === "01",
    `R2-K1 [${where.name}] ${label}: 같은 01번이어도 두 카드의 글이 다르다(${oldButton} ↔ ${pressText(step, "외식")})`), "R2-K1");
  // V22.9.179(답 줄이기): 기록 줄 새 꼴(‘01번 메모 · 금액원 · 분류’)
  check(() => ok(stale.plain.startsWith(SAME_NO("외식", "01")) && stale.plain.includes("\n지금은 이 기록의 분류를 고르고 있어요.\n기록: 01번 하늘 · 7,000원"),
    `R2-K1 [${where.name}] ${label}: 옛 카드 단추는 알림만: ${head(stale.plain)}`), "R2-K1");
  check(() => eq(`${writes(stale)}|${JSON.stringify(stale.tableWrites)}|${JSON.stringify(keywordsOf(fx))}`, "0/0/0|{}|{}", `R2-K1 [${where.name}] ${label}: 거래·설정·키워드 쓰기 0`), "R2-K1");
  check(() => eq(stale.buttons.map((b) => b.text).join(","), step.buttons.map((b) => b.text).join(","), `R2-K1 [${where.name}] ${label}: 알림에 지금 카드의 단추`), "R2-K1");
  const pick = await say(fx, pressText(step, "외식"), { user: owner, room });
  check(() => eq(`${ids(pick.changed)}|${rowById(fx, sky.added[0]?.id).category}|${JSON.stringify(keywordsOf(fx))}`, `${sky.added[0]?.id}|외식|${JSON.stringify({ "expense::외식": ["하늘"] })}`,
    `R2-K1 [${where.name}] ${label}: 지금 카드의 단추는 그 창의 기록만 바꾸고 그 낱말만 기억`), "R2-K1");
  return pick;
}
// P1. 어제 01번 카드(방: BIN 의 어제 카드를 WIFI 가 오늘 연 01번 창에서, 1:1: 같은 사람).
for (const where of [{ name: "방", other: true }, { name: "1:1", other: false }]) {
  await scene(async (fx) => {
    where.room = where.name === "방" ? await newRoom(fx) : "";
    at("2026-12-06", "12:00");
    const momo = await say(fx, "모모 6000원", { room: where.room });
    const oldStep = await say(fx, "01번 모모 분류", { room: where.room });
    const oldButton = pressText(oldStep, "외식");
    await say(fx, "취소", { room: where.room });
    at(TODAY, "12:00");
    const owner = where.other ? WIFI : BIN;
    const sky = await say(fx, "하늘 7000원", { user: owner, room: where.room });
    const step = await say(fx, "01번 하늘 분류", { user: owner, room: where.room });
    await sameNumberCase(fx, where, { oldButton, owner, sky, step, label: where.other ? "어제 카드(다른 사람)" : "어제 카드" });
    check(() => eq(`${rowById(fx, momo.added[0]?.id).category}|${rowById(fx, momo.added[0]?.id).date}`, "기타지출|2026-12-06", `R2-K1 [${where.name}] 어제 기록은 그대로`), "R2-K1");
  });
}
// P2. 같은 날 앞 기록을 지워 당겨진 01번(같은 사람), P3. 다른 사람이 누른 옛 카드(BIN 의 01번 카드 → 01번을 지운 뒤 WIFI 가 연 01번 창).
for (const presser of [BIN, WIFI]) {
  await scene(async (fx) => {
    const where = { name: "방", room: await newRoom(fx) };
    const momo = await say(fx, "모모 6000원", { room: where.room });
    const sky = await say(fx, "하늘 7000원", { user: presser, room: where.room });
    const oldStep = await say(fx, "01번 모모 분류", { room: where.room });
    const oldButton = pressText(oldStep, "외식");
    await say(fx, "삭제 01번", { room: where.room });
    const step = await say(fx, "01번 하늘 분류", { user: presser, room: where.room });
    await sameNumberCase(fx, where, { oldButton, owner: presser, sky, step, label: presser === BIN ? "같은 날 삭제로 당겨진 번호" : "다른 사람이 누른 옛 카드" });
    check(() => eq(storedRow(fx, momo.added[0]?.id) ? "있음" : "지움", "지움", "R2-K1 지운 01번은 지운 그대로"), "R2-K1");
  });
}
// P4. 방 카드(이 방 가계부의 01번)의 단추 글을 다른 가계부를 고른 1:1 의 01번 창에 보냄 — 알림만(바탕: 번호가 같아 그 가계부의 기록을 바꾸고 기억했다).
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  const oldButton = pressText(await say(fx, "01번 모모 분류", { room }), "외식");
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
  const sky = await say(fx, "하늘 7000원");
  const step = await say(fx, "01번 하늘 분류");
  const tripKeywords = () => fx.db.accountbook_settings.find((r) => r.key === "category_keywords:house-trip")?.value || "{}";
  const stale = await say(fx, oldButton);
  check(() => ok(!!oldButton && stale.plain.startsWith(SAME_NO("외식", "01")) && `${writes(stale)}|${JSON.stringify(stale.tableWrites)}|${tripKeywords()}|${JSON.stringify(keywordsOf(fx))}` === "0/0/0|{}|{}|{}",
    `R2-K1 [다른 가계부 1:1] 방 카드의 단추 글은 알림만(쓰기 0): ${head(stale.plain)}`), "R2-K1");
  const pick = await say(fx, pressText(step, "외식"));
  check(() => eq(`${ids(pick.changed)}|${rowById(fx, sky.added[0]?.id).category}|${rowById(fx, momo.added[0]?.id).category}`, `${sky.added[0]?.id}|외식|기타지출`,
    "R2-K1 [다른 가계부 1:1] 그 창의 단추는 그 가계부 기록만 바꿈(방 가계부 기록 그대로)"), "R2-K1");
});
// 표식 없이 쓴 ‘외식(01번)’ 도 알림만(번호만으로는 그 카드의 기록을 가리지 못한다 — 분류 이름을 보내면 받는다).
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  await say(fx, "01번 모모 분류", { room });
  const typed = await say(fx, "외식(01번)", { room });
  check(() => ok(typed.plain.startsWith(SAME_NO("외식", "01")) && writes(typed) === "0/0/0", `R2-K1 표식 없이 쓴 ‘외식(01번)’ 은 알림만: ${head(typed.plain)}`), "R2-K1");
  const name = await say(fx, "외식", { room });
  check(() => eq(`${ids(name.changed)}|${rowById(fx, momo.added[0]?.id).category}`, `${momo.added[0]?.id}|외식`, "R2-K1 분류 이름을 보내면 그 창의 기록을 바꿈"), "R2-K1");
});

// Q. 재검토 R2-K2 (방·1:1): 지운 분류 알림으로 단추를 다시 보이면 창의 번호 목록도 다시 보인 차례 — ‘2’ = 둘째로 보인 ‘셋분류’(바탕: 처음 목록 차례의 ‘둘분류’ 를 바꾸고 기억했다).
// V22.9.171 C-3: 사용자 분류가 있는 가계부의 목록은 사용자 분류 뒤에 그 구분의 기본 분류를 잇는다(예전에는 사용자 분류뿐) — 단추는 10개까지라 처음 단추는 사용자 셋 + 기본 일곱,
// 다시 보인 단추(= 창의 번호 목록)는 지운 ‘첫분류’ 를 뺀 아홉이다. ‘2’ = 둘째로 보인 ‘셋분류’ 는 그대로다.
const K2_FIRST_V229171 = "첫분류,둘분류,셋분류,외식,배달,카페/간식,장보기,편의점,교통,생활용품";
const K2_AFTER_V229171 = "둘분류,셋분류,외식,배달,카페/간식,장보기,편의점,교통,생활용품";
for (const where of ["방", "1:1"]) {
  await scene(async (fx) => {
    cats(fx, ["첫분류", "둘분류", "셋분류"]);
    const room = where === "방" ? await newRoom(fx) : "";
    const momo = await say(fx, "모모 6000원", { room });
    const step = await say(fx, "01번 모모 분류", { room });
    check(() => eq(pickNames(step).join(","), K2_FIRST_V229171, `R2-K2 [${where}] 처음 단추`), "R2-K2");
    cats(fx, ["둘분류", "셋분류"]);
    const gone = await say(fx, pressText(step, "첫분류"), { room });
    notePath(`${where} 지운 분류 다시 보임`, gone.calls);
    const session = editSessions(fx).find((x) => String(x.entryId) === String(momo.added[0]?.id));
    check(() => ok(gone.plain.startsWith(GONE("첫분류", "01")) && pickNames(gone).join(",") === K2_AFTER_V229171 && (session?.valueOptions || []).join(",") === K2_AFTER_V229171,
      `R2-K2 [${where}] 다시 보인 단추 = 창의 번호 목록: ${labels(gone).join("|")} · ${(session?.valueOptions || []).join(",")}`), "R2-K2");
    check(() => eq(`${writes(gone)}|${JSON.stringify(gone.tableWrites)}|${JSON.stringify(keywordsOf(fx))}`, `0/0/0|${JSON.stringify({ accountbook_settings: 1 })}|{}`, `R2-K2 [${where}] 창의 목록만 다시 적음(설정 쓰기 1, 거래·키워드 0)`), "R2-K2");
    const again = await say(fx, pressText(step, "첫분류"), { room });
    check(() => ok(again.plain.startsWith(GONE("첫분류", "01")) && pickNames(again).join(",") === K2_AFTER_V229171 && JSON.stringify(again.tableWrites) === "{}",
      `R2-K2 [${where}] 같은 단추를 한 번 더: 보인 목록이 창의 목록과 같으면 다시 적지 않음(쓰기 0): ${JSON.stringify(again.tableWrites)}`), "R2-K2");
    const second = await say(fx, "2", { room });
    check(() => eq(`${ids(second.changed)}|${rowById(fx, momo.added[0]?.id).category}|${JSON.stringify(keywordsOf(fx))}`, `${momo.added[0]?.id}|셋분류|${JSON.stringify({ "expense::셋분류": ["모모"] })}`,
      `R2-K2 [${where}] ‘2’ = 둘째로 보인 ‘셋분류’(그 기록만·그 분류로 기억): ${head(second.plain)}`), "R2-K2");
  });
}
// 같은 목록이면 다시 적지 않는다(설정 쓰기 0) — 사용자 분류를 읽지 못한 알림(단추 그대로).
await scene(async (fx) => {
  cats(fx, ["첫분류", "외식"]);
  const momo = await say(fx, "모모 6000원");
  const step = await say(fx, "01번 모모 분류");
  const restore = failCategoryReads();
  let unknown;
  try { unknown = await say(fx, pressText(step, "첫분류")); } finally { restore(); }
  check(() => eq(`${JSON.stringify(unknown.tableWrites)}|${rowById(fx, momo.added[0]?.id).category}`, "{}|기타지출", "R2-K2 읽기 실패 알림은 창을 다시 적지 않음(쓰기 0)"), "R2-K2");
});

// R. 재검토 R2-K3 (1:1·방): 봇 부름으로 시작하는 분류 이름(‘말해가계부 외식’)은 단추 없음 — 창에 가는 글(부름을 뗀 ‘외식(…)’)이 단추 글과 다르다
//    (바탕 1:1: 그 단추가 ‘외식’ 을 골랐다. 방은 표식을 붙이면 14자를 넘어 단추가 없다 — 바탕 방의 ‘말해가계부 외식(01번)’ 은 그 이름을 골랐다).
for (const where of ["1:1", "방"]) {
  await scene(async (fx) => {
    cats(fx, ["말해가계부 외식", "외식"]);
    const room = where === "방" ? await newRoom(fx) : "";
    const momo = await say(fx, "모모 6000원", { room });
    const step = await say(fx, "01번 모모 분류", { room });
    // V22.9.171 C-3: 목록이 사용자 분류 뒤에 기본 분류를 이어, 단추는 사용자 분류 ‘외식’(기본 분류와 같은 이름 — 한 번만) 뒤에 기본 분류 아홉이다. ‘말해가계부 외식’ 단추는 그대로 없다.
    check(() => eq(pickNames(step).join(","), "외식,배달,카페/간식,장보기,편의점,교통,생활용품,쇼핑,의료/병원,문화/여가", `R2-K3 [${where}] ‘말해가계부 외식’ 단추 없음: ${labels(step).join(" | ")}`), "R2-K3");
    check(() => ok(!step.buttons.some((b) => b.text.includes("말해가계부")), `R2-K3 [${where}] 봇 부름이 든 이름은 단추가 아니다`), "R2-K3");
    check(() => ok(step.buttons.every((b) => SKILL.kakaoCategoryStepButtonReachesV229165(b.text) && b.text === stepText(pickOf(b.text)?.name, "01", momo.added[0]?.id, room)), `R2-K3 [${where}] 낸 단추 글은 그대로 창에 닿는다`), "R2-K3");
  });
}

// S. 재검토 R2-K5 (방·1:1): 처음 온 사람이 분류 단계 단추 글을 보내면 사용자를 만들기 전에 알림 — 표마다 쓰기 0(바탕: 사용자 줄·설정 줄·작업 잠금을 먼저 썼다 — 방 호출 9, 1:1 16).
for (const where of ["방", "1:1"]) {
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    await say(fx, "모모 6000원", { room });
    const step = await say(fx, "01번 모모 분류", { room });
    const newcomer = where === "방" ? "kakao_login:9901" : "kakao_login:9902";
    const count = () => [fx.db.users.length, fx.db.accountbook_settings.length, (fx.db.household_members || []).length, fx.db.transactions.length].join("/");
    const before = count();
    const stale = await say(fx, pressText(step, "외식"), { user: newcomer, room });
    notePath(`${where} 처음 온 사람 지난 단추`, stale.calls);
    check(() => eq(stale.plain, STALE_NONE("외식", "01"), `R2-K5 [${where}] 처음 온 사람의 단추 글은 알림만`), "R2-K5");
    check(() => eq(`${JSON.stringify(stale.tableWrites)}|${count()}|${JSON.stringify(keywordsOf(fx))}`, `{}|${before}|{}`, `R2-K5 [${where}] 사용자·설정·구성원·거래·키워드 쓰기 0(표마다 — 사용자/설정/구성원/거래 줄 수 그대로)`), "R2-K5");
  });
}

// O. 1:1 저장 답의 한 번에 바꾸는 단추: 표식(기록 id 해시 여섯 글자)에 ‘xx’ 와 숫자 둘 이상이 붙으면 다듬기의 카드 번호 가리기가 표식을 지웠다 — 바탕은 ‘단추의 글과 달라’ 로
//    거절(무작위 id 의 0.03% 안팎). 표식이 그렇게 지워지는 id 를 정해 두고 저장한 뒤 실제 단추를 누른다(창 없음·열린 수정 창 위).
const uuidOf = (label) => { const h = crypto.createHash("sha256").update(label).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const markButton = (id) => EDIT.kakaoCategoryButtonTextV229162({ seq: 1, word: "하늘", category: "외식", date: TODAY, amount: 7000, id });
const markEaten = (text) => !AMOUNT.normalizeText(text).endsWith(text.slice(-6));
const MASKED_IDS = [];
for (let i = 0; MASKED_IDS.length < 40 && i < 400000; i += 1) { const id = uuidOf(`v229165-kakao-fixes-mark-${i}`); if (markEaten(markButton(id))) MASKED_IDS.push(id); }
async function sayWithIds(fx, utterance, list, options = {}) {
  const queue = [...list];
  let spare = 0;
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => queue.shift() || uuidOf(`v229165-kakao-fixes-spare-${spare++}`) });
  try { return await say(fx, utterance, options); } finally { delete globalThis.crypto.randomUUID; }
}
check(() => ok(MASKED_IDS.length === 40, `O 표식이 지워지는 id 40개를 정해진 글에서 찾음(${MASKED_IDS.length})`), "O 표식");
for (const opened of [false, true]) {
  await scene(async (fx) => {
    const saved = await sayWithIds(fx, "하늘 7000원", MASKED_IDS);
    const rowId = saved.added[0]?.id;
    const button = saved.buttons.find((b) => b.label === "외식")?.text || "";
    check(() => ok(MASKED_IDS.includes(rowId) && button === markButton(rowId) && markEaten(button), `O 1:1 저장 답 단추의 표식이 다듬기에 지워짐(${button.slice(-8)} → ${AMOUNT.normalizeText(button).slice(-8)})`), "O 표식");
    if (opened) await say(fx, "수정 01번");
    const pressed = await say(fx, button);
    notePath(opened ? "1:1 가린 표식 단추(열린 창)" : "1:1 가린 표식 단추", pressed.calls);
    check(() => ok(pressed.plain.startsWith("✅ 01번 분류를 '외식'으로 변경했어요."), `O 1:1 표식이 지워지는 단추도 받음${opened ? "(열린 수정 창 위)" : ""}: ${head(pressed.plain)}`), "O 표식");
    check(() => eq(`${ids(pressed.changed)}|${rowById(fx, rowId).category}|${pressed.txWrites}|${JSON.stringify(keywordsOf(fx))}`, `${rowId}|외식|1|${JSON.stringify({ "expense::외식": ["하늘"] })}`, `O 1:1 그 기록만 바뀌고 키워드 기억${opened ? "(열린 수정 창 위)" : ""}`), "O 표식");
  });
}
// 받는 쪽 단위: 다듬기 전 원문에서 정확한 꼴만 읽는다(받는 범위는 넓히지 않음 — 표식 꼴이 다르거나 금액 0·날짜 다름이면 예전처럼 다듬은 글로 판정).
check(() => {
  const button = markButton(MASKED_IDS[0]);
  const parsed = EDIT.parseKakaoGuardedCategoryEditV229162(AMOUNT.normalizeText(button), { original: button });
  eq(`${parsed?.seq}|${parsed?.word}|${parsed?.category}|${parsed?.amount}|${parsed?.mark}|${parsed?.date}`, `1|하늘|외식|7000|${button.slice(-6)}|${TODAY}`, "O 다듬기 전 원문의 단추 꼴을 그대로 읽음");
  eq(EDIT.parseKakaoGuardedCategoryEditV229162(AMOUNT.normalizeText(button), { original: `${button}x` })?.mark ?? "", "", "O 표식 뒤에 글자가 붙은 원문은 정확한 꼴이 아님");
}, "O 표식");

// T. 재검토 R2-K4 (1:1): 원문에서는 가려진 표식만 되살리고 다른 칸은 예전 대조 그대로 — 분류 칸을 손으로 바꾼 글(‘간식!’·‘외식!’)은 앞 판처럼 ‘단추의 글과 달라’ 거절
//    (바탕: ‘간식!’ 로 바꾸고 키워드 ‘간식’ 을 기억했다). 표식이 가려지는 기록에서도 같다. 진짜 단추는 받는다.
const HAND_EDITED = "분류를 바꾸는 단추의 글과 달라 아무것도 바꾸지 않았어요.";
// 재검토 R2-K4 곁: 받는 쪽이 예전 대조로 돌아갔으므로, 다듬기가 바꾸는 분류 이름(‘간식!’·‘(주)회식’)은 1:1 저장 답에 단추로 내지 않는다 — V22.9.164 는 이번 달 많이 쓴
// 분류로 그 단추를 내고 누르면 ‘단추의 글과 달라’ 로 거절했다(바탕은 받았지만 손으로 바꾼 글도 받았다 — 위 지적). 낸 단추는 모두 받는다.
for (const odd of ["간식!", "(주)회식"]) {
  await scene(async (fx) => {
    cats(fx, [odd, "외식"]);
    for (const memo of ["과자 3000원", "젤리 2000원"]) {
      const r = await say(fx, memo);
      const row = fx.db.transactions.find((x) => x.id === r.added[0]?.id);
      if (row) row.category = odd;
    }
    const saved = await say(fx, "하늘 7000원");
    check(() => eq(saved.buttons.map((b) => b.label).join(","), "외식,카페/간식,장보기", `R2-K4 [1:1] 이번 달 많이 쓴 ‘${odd}’ 은 단추 없음(받는 쪽이 받지 않는 글)`), "R2-K4");
    const pressed = await say(fx, saved.buttons[0]?.text || "");
    check(() => eq(`${ids(pressed.changed)}|${rowById(fx, saved.added[0]?.id).category}`, `${saved.added[0]?.id}|외식`, `R2-K4 [1:1] 낸 단추는 받음(‘${odd}’ 목록)`), "R2-K4");
  });
}
for (const masked of [false, true]) {
  await scene(async (fx) => {
    const saved = masked ? await sayWithIds(fx, "하늘 7000원", MASKED_IDS) : (await say(fx, "모모 6000원"), await say(fx, "하늘 7000원"));
    const no = masked ? "01" : "02";
    const real = saved.buttons.find((b) => b.label === "외식")?.text || "";
    check(() => ok(real.includes(` ${no}번 하늘 7000원 분류 외식 #`) && (!masked || markEaten(real)), `R2-K4 진짜 단추${masked ? "(표식이 가려지는 기록)" : ""}: ${real}`), "R2-K4");
    for (const fake of [real.replace(" 분류 외식 ", " 분류 간식! "), real.replace(" 분류 외식 ", " 분류 외식! ")]) {
      const r = await say(fx, fake);
      check(() => ok(r.plain.startsWith(HAND_EDITED) && `${writes(r)}|${JSON.stringify(r.tableWrites)}|${JSON.stringify(keywordsOf(fx))}` === "0/0/0|{}|{}",
        `R2-K4 손으로 바꾼 ‘${fake.split(" 분류 ")[1]}’${masked ? "(표식이 가려지는 기록)" : ""} 는 거절·쓰기 0: ${head(r.plain)}`), "R2-K4");
    }
    const pressed = await say(fx, real);
    check(() => eq(`${ids(pressed.changed)}|${rowById(fx, saved.added[0]?.id).category}|${JSON.stringify(keywordsOf(fx))}`, `${saved.added[0]?.id}|외식|${JSON.stringify({ "expense::외식": ["하늘"] })}`,
      `R2-K4 진짜 단추는 받음${masked ? "(표식이 가려지는 기록)" : ""}`), "R2-K4");
  });
}

// ── K2 ‘X랑/이랑 Y 금액’ 앞 조각 ───────────────────────────────────────────────────────────────────────────────
const K2_JOIN = [
  ["gs25 삼김이랑 쫀디기 1500", { amount: 1500, category: "편의점", memo: "gs25 삼김이랑 쫀디기", date: TODAY }],
  ["떡볶이랑 튀김 합쳐서 11000", { amount: 11000, category: "외식", memo: "떡볶이랑 튀김 합쳐서", date: TODAY }],
  ["어제 다이소 수정액이랑 형광펜 3200", { amount: 3200, category: "생활용품", memo: "다이소 수정액이랑 형광펜", date: "2026-12-06" }],
  ["떡볶이랑 튀김 11000 카드", { amount: 11000, category: "외식", memo: "떡볶이랑 튀김", date: TODAY, pay: "카드" }],
  // 나눈 한 건의 분류가 이미 정해졌으면 그대로(원문·메모만 줄 전체).
  ["김밥이랑 커피 9000", { amount: 9000, category: "카페/간식", memo: "김밥이랑 커피", date: TODAY }],
  ["친구랑 술 5만원", { amount: 50000, category: "외식", memo: "친구랑 술", date: TODAY }],
  // 통합(W 갈래 낱말 — ‘우유’ = 장보기) 뒤: 나눈 한 건 ‘바나나우유 3800’ 이 이미 장보기라 분류는 그대로, 원문·메모만 줄 전체(K2 만의 판에서는 기타 → 줄 전체 = 편의점).
  ["gs25 삼김이랑 바나나우유 3800", { amount: 3800, category: "장보기", memo: "gs25 삼김이랑 바나나우유", date: TODAY }],
];
const K2_SAME = [
  // 줄 전체로 읽으면 구분이 다르다(‘용돈’ = 수입 낱말) — 나눈 그대로.
  ["용돈이랑 커피 5000", [{ amount: 5000, category: "카페/간식", memo: "커피", raw: "커피 5000" }]],
  // ‘그리고’ 로 나뉜 조각·여러 줄 글은 그대로(따로 산 것일 수 있다 · 여러 줄 알림은 다른 줄의 잡담이 메모에 붙는다).
  ["택시 그리고 커피 4500", [{ amount: 4500, category: "카페/간식", memo: "커피", raw: "커피 4500" }]],
  ["결제금액 14,900원\n승인\n넷플릭스", [{ amount: 14900, category: "기타지출", memo: "결제금액", raw: "결제금액 14,900원" }]],
  // 앞 조각에 ‘원’ 없는 한글 금액(‘만오천’)이 있으면 줄 전체 메모가 저장 금액과 어긋나 보이므로 나눈 그대로(바탕처럼 커피 몫만 — 택시 몫이 빠지는 것은 바탕 그대로다).
  ["택시 만오천이랑 커피 4500", [{ amount: 4500, category: "카페/간식", memo: "커피", raw: "커피 4500" }]],
  ["김밥 3000 라면 4000", [{ amount: 3000, category: "외식", memo: "김밥", raw: "김밥 3000" }, { amount: 4000, category: "외식", memo: "라면", raw: "라면 4000" }]],
  // Codex 처음 검토 K2-⑦: ‘하고’ 는 동사일 수 있다(‘운동하고’·‘청소하고’) — 합치지 않고 앞 판 그대로(바탕: [운동]·[생활용품]·‘떡볶이하고 튀김’ [외식]).
  ["운동하고 물 1500", [{ amount: 1500, category: "기타지출", memo: "물", raw: "물 1500" }]],
  ["청소하고 물 1500", [{ amount: 1500, category: "기타지출", memo: "물", raw: "물 1500" }]],
  ["떡볶이하고 튀김 11000 카드", [{ amount: 11000, category: "기타지출", memo: "튀김", raw: "튀김 11000 카드" }]],
  // Codex 처음 검토 K2-⑪: 버린 조각은 줄의 실제 자리로 찾는다 — 쉼표 뒤 ‘택시’ 는 ‘랑’ 앞 조각이 아니다(바탕: 메모 ‘택시랑 커피 , 택시’).
  ["택시랑 커피 4500, 택시", [{ amount: 4500, category: "카페/간식", memo: "커피", raw: "커피 4500" }]],
  // 재검토 R2-K10: 버린 조각을 줄 글에서 indexOf 로 다시 찾지 않는다 — 끝 조각이 앞 ‘CU랑’ 의 ‘CU’ 와 글자가 같아도 앞 조각이 아니다(바탕: 메모 ‘CU랑 커피 , CU’). 앞 판과 같다.
  ["CU랑 커피 4500, CU", [{ amount: 4500, category: "카페/간식", memo: "CU랑 커피", raw: "CU랑 커피 4500" }]],
  ["GS랑 우유 2000, GS", [{ amount: 2000, category: "장보기", memo: "GS랑 우유", raw: "GS랑 우유 2000" }]],
  ["우유랑 빵 3000, 우유", [{ amount: 3000, category: "카페/간식", memo: "빵", raw: "빵 3000" }]],
];
for (const where of ["1:1", "방"]) {
  for (const [utterance, want] of K2_JOIN) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      notePath(`${where} 한 건 저장`, reply.calls);
      const row = reply.added[0];
      check(() => eq(reply.added.length, 1, `K2 [${where}] ‘${utterance}’ 한 건 저장`), "K2");
      check(() => eq(`${row?.amount}|${row?.date}|${row?.type}|${row?.category}|${row?.memo}|${row?.raw}|${row?.pay}`,
        `${want.amount}|${want.date}|expense|${want.category}|${want.memo}|${utterance}|${want.pay || ""}`, `K2 [${where}] ‘${utterance}’ 저장 행(원문 = 받은 글, 메모 = 줄 전체, 금액·날짜 그대로)`), "K2");
      check(() => ok(!reply.plain.includes("금액을 읽지 못해 저장하지 않은 말"), `K2 [${where}] ‘${utterance}’ 앞 조각을 못 읽은 말로 알리지 않음: ${head(reply.plain)}`), "K2");
      check(() => ok(!!storedRow(fx, row?.id) && !Object.keys(storedRow(fx, row?.id)).some((key) => /legacy/i.test(key)), `K2 [${where}] ‘${utterance}’ 앞 판 원문(중복 판정용)은 DB 칸으로 보내지 않음`), "K2");
    });
  }
  for (const [utterance, want] of K2_SAME) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.added.map((r) => `${r.amount}|${r.category}|${r.memo}|${r.raw}`).join(" / "), want.map((w) => `${w.amount}|${w.category}|${w.memo}|${w.raw}`).join(" / "), `K2 [${where}] ‘${utterance.replace(/\n/g, " ⏎ ")}’ 은 예전 그대로`), "K2");
    });
  }
  // 앞 조각이 다른 두 말은 더는 같은 문장이 아니다(둘 다 저장). 같은 말을 다시 보내면 예전처럼 같은 문장(저장 안 함).
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const a = await say(fx, "gs25 삼김이랑 바나나우유 3800", { room, gap: 200 });
    const b = await say(fx, "편의점 김밥이랑 바나나우유 3800", { room, gap: 200 });
    const c = await say(fx, "편의점 김밥이랑 바나나우유 3800", { room, gap: 200 });
    check(() => eq(`${a.added.length}/${b.added.length}/${c.added.length}`, "1/1/0", `K2 [${where}] 앞 조각이 다른 두 말은 둘 다 저장, 같은 말 다시 보내기는 중복: ${head(c.plain)}`), "K2");
  });
  // Codex 처음 검토 K2-⑥(㉒): 배포 직전에 앞 판이 원문 = 나눈 조각으로 저장한 같은 말을 120초 안에 다시 보내면 중복이다(바탕: 원문이 달라 한 번 더 저장 — 거래 2건·합계 3,000원).
  await scene(async (fx) => {
    fx.db.__kakao_request_unique = true;
    const room = where === "방" ? await newRoom(fx) : "";
    const line = "gs25 삼김이랑 쫀디기 1500";
    const first = await say(fx, line, { room });
    const legacy = storedRow(fx, first.added[0]?.id);
    // 앞 판(V22.9.164)이 이 말을 저장한 꼴: 원문·메모 = 나눈 조각, 분류 = 기본, 20초 전(실제 시각 — 중복 창은 실제 Date.now() 로 잰다).
    Object.assign(legacy || {}, { raw_text: "쫀디기 1500", memo: "쫀디기", category: "기타지출", created_at: new Date(Date.now() - 20000).toISOString() });
    const again = await say(fx, line, { room });
    notePath(`${where} 앞 판 꼴 다시 보내기`, again.calls);
    // V22.9.179(답 줄이기): 한 건 중복 답의 새 머리 줄(예전 ‘새로 저장 0건 · 중복 저장 안 함 1건’ 줄은 없다)
    check(() => ok(again.plain.startsWith("⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 쫀디기 · 1,500원"), `K2-⑥ [${where}] 앞 판 꼴 행 뒤 같은 말은 중복: ${head(again.plain)}`), "K2 ⑥");
    check(() => eq(`${again.added.length}/${again.txWrites}/${dayRows(fx).length}/${dayRows(fx).reduce((sum, r) => sum + r.amount, 0)}`, "0/0/1/1500", `K2-⑥ [${where}] 거래 수 1·합계 1,500원 그대로`), "K2 ⑥");
  });
  // 원문이 줄 전체라 저장 전 안전망이 앞 조각의 날짜 말도 본다(바탕은 ‘어제는’ 을 못 보고 오늘로 저장했다).
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const reply = await say(fx, "어제는 버스랑 지하철 합쳐서 3200", { room });
    check(() => ok(reply.added.length === 0 && reply.plain.startsWith("날짜로 보이는 ‘어제’ 부분을 읽지 못해서 저장하지 않았어요."), `K2 [${where}] 앞 조각의 날짜 말은 날짜 되묻기: ${head(reply.plain)}`), "K2");
  });
  // 수가 따로 선 앞 조각(‘치킨 2마리’·‘3층 민혁이’)은 예전 그대로 — 나눈 한 건만 저장하고 그 조각을 금액을 못 읽은 말로 알린다.
  for (const [utterance, raw, piece] of [["치킨 2마리랑 콜라 30000", "콜라 30000", "치킨 2마리"], ["3층 민혁이랑 커피 9000", "커피 9000", "3층 민혁이"]]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => ok(reply.added.length === 1 && reply.added[0].raw === raw && reply.plain.includes(`금액을 읽지 못해 저장하지 않은 말: ‘${piece}’`),
        `K2 [${where}] ‘${utterance}’ 수가 든 앞 조각은 예전 그대로(원문 ‘${raw}’ + 못 읽은 말 알림): ${head(reply.plain)} · ${reply.added.map((r) => r.raw).join(",")}`), "K2");
    });
  }
  // 재검토 R2-K6: 한 줄 글에서 해석기가 버린 조각의 날짜 말도 날짜 되묻기(앞 판·바탕: 오늘 또는 머리 ‘3일’ 로 저장). 머리 날짜가 기록에 옮겨진 말·‘오늘’ 이 있는 말은 그대로.
  for (const [utterance, word] of [["어제는 운동하고 물 1500", "어제"], ["어제는 커피랑 빵 4500, 커피", "어제"], ["3일 전에 운동하고 물 1500", "3일 전에"], ["사흘 전에 운동하고 물 1500", "사흘 전에"], ["그제는 청소하고 세제 5000", "그제"], ["이틀 전에 커피하고 빵 3000", "이틀 전에"]]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      notePath(`${where} 날짜 되묻기(버린 조각)`, reply.calls);
      check(() => ok(reply.plain.startsWith(`날짜로 보이는 ‘${word}’ 부분을 읽지 못해서 저장하지 않았어요.`) && `${reply.added.length}/${reply.txWrites}/${dayRows(fx).length}` === "0/0/0",
        `R2-K6 [${where}] ‘${utterance}’ 날짜 되묻기·저장 0: ${head(reply.plain)}`), "R2-K6");
    });
  }
  for (const [utterance, want] of [["어제 운동하고 물 1500", "2026-12-06|1500|물|어제 물 1500"], ["오늘은 운동하고 물 1500", "2026-12-07|1500|물|물 1500"],
    ["어제 회식하고 오늘 해장국 9000", "2026-12-07|9000|해장국|오늘 해장국 9000"], ["어제부터 다이어트하고 샐러드 8000", "2026-12-07|8000|샐러드|샐러드 8000"],
    // 버린 조각의 ‘N일 전에’ 가 기록 원문에도 옮겨져 그 날짜로 읽힌 말·날짜 말이 뒤 조각에만 있는 말은 예전처럼 저장(앞 판과 같음).
    ["사흘 전에 운동하고 사흘 전에 물 1500", "2026-12-04|1500|물|사흘 전에 물 1500"], ["운동하고 3일 전에 물 1500", "2026-12-04|1500|물|3일 전에 물 1500"]]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.added.map((r) => `${r.date}|${r.amount}|${r.memo}|${r.raw}`).join(" / "), want, `R2-K6 [${where}] ‘${utterance}’ 은 예전처럼 저장`), "R2-K6");
    });
  }
  // 재검토 R2-K7: 앞 판 원문으로 중복이 된 말(‘쫀디기 1500’ 뒤 120초 안의 ‘gs25 삼김이랑 쫀디기 1500’ — 앞 판도 같은 말로 봄)의 ‘별도 구매 추가 …’ 가 그 원래 기록을 찾아
  // 후보 → 확인 → 저장(바탕: ‘원래 기록을 확인하지 못했어요’ — 저장하는 길이 없었다). 같은 확인을 다시 보내도 한 번만.
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const first = await say(fx, "쫀디기 1500", { room });
    const dup = await say(fx, "gs25 삼김이랑 쫀디기 1500", { room });
    // V22.9.179(답 줄이기): 한 건 중복 답의 새 머리 줄(예전 ‘새로 저장 0건 · 중복 저장 안 함 1건’ 줄은 없다)
    check(() => ok(dup.added.length === 0 && dup.plain.startsWith("⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 쫀디기 · 1,500원") && dup.plain.includes("‘별도 구매 추가 gs25 삼김이랑 쫀디기 1500’"), `R2-K7 [${where}] 120초 안의 같은 말은 중복(별도 구매 안내): ${head(dup.plain)}`), "R2-K7");
    const add = await say(fx, "별도 구매 추가 gs25 삼김이랑 쫀디기 1500", { room });
    notePath(`${where} 별도 구매 후보`, add.calls);
    const confirm = (add.plain.match(/별도 구매 확인 [0-9a-f]{16}/) || [add.buttons.find((b) => /^별도 구매 확인 [0-9a-f]{16}$/.test(b.text))?.text || ""])[0];
    check(() => ok(add.plain.startsWith("같은 내용의 별도 구매 후보입니다. 아직 추가하지 않았어요.") && !!confirm && add.added.length === 0, `R2-K7 [${where}] 별도 구매 후보(아직 저장 안 함): ${head(add.plain)}`), "R2-K7");
    const done = await say(fx, confirm, { room });
    const again = await say(fx, confirm, { room });
    check(() => ok(done.plain.startsWith("별도 구매 한 건을 저장했어요."), `R2-K7 [${where}] 확인 뒤 저장: ${head(done.plain)}`), "R2-K7");
    check(() => eq(`${done.added.map((r) => `${r.category}|${r.memo}|${r.amount}|${r.raw}`).join(",")}|${again.added.length}|${dayRows(fx).length}|${dayRows(fx).reduce((sum, r) => sum + r.amount, 0)}|${rowById(fx, first.added[0]?.id).memo}`,
      "편의점|gs25 삼김이랑 쫀디기|1500|gs25 삼김이랑 쫀디기 1500|0|2|3000|쫀디기", `R2-K7 [${where}] 새 기록 하나(거래 2·합계 3,000원), 같은 확인 다시 = 0, 원래 기록 그대로`), "R2-K7");
  });
}
// 해석기 단위: 나눈 한 건과 줄 전체 읽기가 금액·날짜·구분·결제수단 하나라도 다르면 줄 전체를 쓰지 않는다(넓히지 않음).
check(() => {
  const listMarker = PARSER.parseMultipleTransactions("1. 떡볶이랑 튀김 11000", {});
  eq(listMarker.map((r) => `${r.amount}|${r.memo}|${r.raw_text}`).join(" / "), "11000|튀김|튀김 11000", "K2 해석기: 번호 목록 표식이 줄 전체 읽기를 바꾸면(금액 다름) 나눈 그대로");
}, "K2 해석기");
check(() => {
  const rows = PARSER.parseMultipleTransactions("gs25 삼김이랑 바나나우유 3800", {});
  eq(`${rows.length}|${JSON.stringify(rows.unread || null)}`, "1|null", "K2 해석기: 줄 전체로 쓴 앞 조각은 읽지 못한 말 목록에서 뺀다");
  eq(PARSER.parseMultipleTransactions("gs25 삼김이랑 쫀디기 1500", {}).map((r) => `${r.raw_text}|${r.legacyRawV229165}`).join(" / "), "gs25 삼김이랑 쫀디기 1500|쫀디기 1500", "K2-⑥ 해석기: 합친 한 건에 앞 판 원문(나눈 조각)을 남김");
  eq(PARSER.parseMultipleTransactions("운동하고 물 1500", {}).map((r) => `${r.raw_text}|${r.legacyRawV229165 ?? "-"}`).join(" / "), "물 1500|-", "K2-⑦ 해석기: ‘하고’ 는 합치지 않음");
}, "K2 해석기");

// 재검토 R2-K6 해석기·안전망 단위: 한 줄 글의 버린 조각만 목록에 남기고(합친 한 건·여러 줄 글은 없음), 안전망은 오늘로 저장될 기록이 있을 때 그 날짜 말을 묻는다.
await withClock(TODAY, () => check(() => {
  eq(JSON.stringify(PARSER.parseMultipleTransactions("어제는 운동하고 물 1500", {}).droppedV229165 ?? null), JSON.stringify(["어제는 운동"]), "R2-K6 해석기: 한 줄 글의 버린 조각을 남김(저장하지 않음)");
  eq(JSON.stringify(PARSER.parseMultipleTransactions("어제는 커피랑 빵 4500, 커피", {}).droppedV229165 ?? null), JSON.stringify(["어제는 커피", "커피"]), "R2-K6 해석기: 버린 조각 둘");
  eq(JSON.stringify(PARSER.parseMultipleTransactions("gs25 삼김이랑 쫀디기 1500", {}).droppedV229165 ?? null), "null", "R2-K6 해석기: 합친 한 건에는 버린 조각 목록 없음");
  eq(JSON.stringify(PARSER.parseMultipleTransactions("어제는 운동하고\n물 1500", {}).droppedV229165 ?? null), "null", "R2-K6 해석기: 여러 줄 글은 예전 그대로(버린 조각 목록 없음)");
  const kind = (u) => GUARDS.kakaoRecordGuardV229120(u, PARSER.parseMultipleTransactions(u, {}), TODAY)?.kind || "save";
  eq(["어제는 운동하고 물 1500", "3일 전에 운동하고 물 1500", "어제 운동하고 물 1500", "오늘은 운동하고 물 1500", "어제 회식하고 오늘 해장국 9000", "어제처럼 운동하고 물 1500", "3일 전에 와인 6만원"].map(kind).join(","),
    "date,date,save,save,save,save,save", "R2-K6 안전망: 버린 조각의 날짜 말만(머리 날짜가 옮겨진 말·‘오늘’·‘어제처럼’·읽은 ‘3일 전에’ 는 그대로)");
}, "R2-K6 단위"));

// ── K3 띄어 쓴 건물 번호 ───────────────────────────────────────────────────────────────────────────────────────
const building = (number, word) => `건물 번호로 보이는 ‘${number} ${word}’${word === "동" ? "을" : "를"} 금액으로 읽어서 저장하지 않았어요.\n번호에 붙여 ‘${number}${word}’ 처럼 다시 보내 주세요.\n예: ${number}${word} 관리비 50000원`;
// V22.9.188 외화 한 줄: 저장하지 않는 것은 그대로다. 정한 꼴이 아닌 외화는 쓰는 법, 정한 꼴 한 건은 환산 금액인데 이 장면에는 환율이 없어 NO_RATE 다(환산 답은 validate-v229188-fx-line).
const CURRENCY = "외화는 ‘라멘 2400엔’처럼 한 건씩 보내 주세요. 원화로 바꿔 보여 드려요.\n다른 통화는 원화로 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const NO_RATE = "지금은 환율을 불러오지 못했어요. 원화로 바꿔 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const K3_ASK = [
  ["101 동 관리비 50000원", building("101", "동")],
  ["102 동 택배비 3000원", building("102", "동")],
  ["101 호 관리비 50000원", building("101", "호")],
  ["101 동 1203 호 관리비 50000원", building("101", "동")],
  ["101 동 관리비 5만원", building("101", "동")],
  ["101 동 관리비 187000", building("101", "동")],
  // Codex 처음 검토 K3-⑧: ‘동·호’ 바로 뒤에 조사가 붙은 꼴(바탕: 101원·금액 두 건 저장).
  ["101 동의 관리비 50000원", building("101", "동")],
  ["101 호에 택배비 3000원", building("101", "호")],
  // 재검토 R2-K8: 겹조사·보조사가 붙은 꼴(바탕·앞 판: 번호와 금액 두 건 저장).
  ["105 동에서도 관리비 50000원", building("105", "동")],
  ["101 호까지 배달비 59000원", building("101", "호")],
  ["101 동에는 관리비 50000원", building("101", "동")],
  ["101 동부터 관리비 50000원", building("101", "동")],
  ["101 호에서는 관리비 50000원", building("101", "호")],
  ["101 동까지는 택배비 3000원", building("101", "동")],
  ["101 호로는 택배비 3000원", building("101", "호")],
  ["101 동에서부터 택배비 3000원", building("101", "동")],
  ["101 동에서부터는 관리비 50000원", building("101", "동")],
  ["101 호에서부터도 택배비 3000원", building("101", "호")],
  // 재검토 R2-K8 덧(W 갈래가 찾음): 서술 끝말이 붙은 꼴(바탕·앞 판: 번호와 금액 두 건 저장). ‘이’ 가 줄어든 꼴(였어·예요·야·요)은 ‘호’ 뒤에서만.
  ["101 동이었어 택배비 3000원", building("101", "동")],
  ["102 호였어 택배비 3000원", building("102", "호")],
  ["101 동인데 관리비 50000원", building("101", "동")],
  ["101 동입니다 관리비 50000원", building("101", "동")],
  ["101 호예요 택배비 3000원", building("101", "호")],
  ["101 동이었는데요 택배비 3000원", building("101", "동")],
  ["101 호야 택배비 3000원", building("101", "호")],
  ["101 호임 택배비 3000원", building("101", "호")],
  ["101 동이라서 택배비 3000원", building("101", "동")],
  ["101 동이었습니다 관리비 50000원", building("101", "동")],
  ["101 호요 택배비 3000원", building("101", "호")],
];
const K3_SAME = [
  ["101동 관리비 50000원", "50000|관리비|101동 관리비"],
  ["101동 1203호 관리비 50000원", "50000|관리비|101동 1203호 관리비"],
  ["커피 4500 동생 빵 3000원", "4500|카페/간식|커피 / 3000|카페/간식|동생 빵"],
  ["어묵 3000 호떡 2000원", "3000|기타지출|어묵 / 2000|카페/간식|호떡"],
  ["커피 2 잔 9000원", "9000|카페/간식|커피 2 잔"],
  ["커피 4500 동안 기다림", "4500|카페/간식|커피 동안 기다림"],
  // 재검토 R2-K8 곁: 조사가 붙은 ‘동생도’·‘호떡도’·‘동네’ 는 그대로.
  ["커피 4500 동생도 빵 3000원", "4500|카페/간식|커피 / 3000|카페/간식|동생도 빵"],
  ["어묵 3000 호떡도 2000원", "3000|기타지출|어묵 / 2000|카페/간식|호떡도"],
  ["커피 4500 동네 빵 3000원", "4500|카페/간식|커피 / 3000|카페/간식|동네 빵"],
  // 재검토 R2-K8 덧 곁: ‘이’ 가 줄어든 끝말은 ‘동’ 뒤에서 보지 않고(‘동지’·‘동네’), 끝말 뒤에 글자가 이어지면 아니다(‘호지차’).
  ["커피 4500 동지 팥죽 3000원", "4500|카페/간식|커피 / 3000|기타지출|동지 팥죽"],
  ["어묵 3000 호지차 4500원", "3000|기타지출|어묵 / 4500|기타지출|호지차"],
];
const K3_OTHER_ASK = [
  // 띄어 쓴 외화 ‘N 동’ 은 앞 판 외화 되묻기가 먼저 받는다(조사가 붙은 ‘N 동에’ 도).
  ["쌀국수 50000 동", NO_RATE],
  ["쌀국수 5000 동 커피 3000원", CURRENCY],
  ["101 동에 관리비 50000원", CURRENCY],
];
// ── K4 남이 낸 돈 ─────────────────────────────────────────────────────────────────────────────────────────────
const PAID_BY_OTHER = "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원";
const K4_ASK = ["치킨 24000원 친구가 냈어", "친구가 24000원 냈어", "회사에서 사준 점심 12000원", "회사에서 사 준 점심 12000원", "엄마가 카드로 결제했어 옷 50000원",
  "동생이 계산함 치킨 24000원", "팀장님이 내주셨어 점심 15000원", "나는 친구가 냈어 24000원",
  // Codex 처음 검토 K4-⑨: 남 주어 뒤의 전언형(바탕: 말한 사람의 지출로 저장).
  "친구가 치킨 24000원 냈대", "친구가 치킨 24000원 냈대요", "엄마가 옷 50000원 내줬대", "친구가 치킨 24000원 냈다고", "친구가 치킨 24000원 샀대", "선배가 밥 12000원 사줬대",
  "선배가 커피 4500원 쐈대", "친구가 밥 12000원 계산했대",
  // 재검토 R2-K9: 다른 전언형 끝말(바탕·앞 판: 말한 사람의 지출로 저장).
  "친구가 치킨 24000원 냈답니다", "친구가 치킨 24000원 냈다더라고", "친구가 치킨 25000원 계산했답니다", "친구가 치킨 24000원 냈단다", "친구가 치킨 24000원 샀답니다",
  "친구가 치킨 24000원 냈다며", "친구가 치킨 24000원 샀더라고", "엄마가 옷 50000원 결제했다면서", "친구가 밥 12000원 사줬답니다"];
const K4_SAME = [
  ["회사에서 냈어 24000원", "24000|기타지출|회사"],
  ["내가 냈어 치킨 24000원", "24000|외식|내가 치킨"],
  ["친구 거 내가 냈어 24000원", "24000|기타지출|친구 거 내가"],
  ["친구가 늦어서 내가 냈어 24000원", "24000|기타지출|친구가 늦어서 내가"],
  ["친구가 먼저 냈고 나는 커피 4500원", "4500|카페/간식|친구가 먼저 냈고 나는 커피"],
  ["엄마가 사준 옷 수선비 10000원", "10000|의류/잡화|엄마가 사준 옷 수선비"],
  ["지출 치킨 24000원 친구가 냈어", "24000|외식|치킨 친구가"],
  ["치킨 24000원 냈어", "24000|외식|치킨"],
  // 가상 말뭉치에서 첫 작업본이 물었던 꼴 — 앞 절의 주어(…해서·…주셔서)는 낸 사람이 아니다.
  ["부장님이 2차는 니가 내라 해서 냈다ㅠㅠ 호프집 64000", "64000|외식|부장님이 2차는 니가 내라 해서 냈다ㅠㅠ 호프집"],
  ["선생님이 보충수업 따로 잡아주셔서 교재비 18000원 냈어요", "18000|교육/학습|선생님이 보충수업 따로 잡아주셔서 교재비" /* V22.9.185: 공손한 말끝도 메모에서 뗀다 */],
  ["친구가 같이 보자해서 넷플 결제함 13500", "13500|구독|친구가 같이 보자해서 넷플"],
  // 전언형은 남 주어가 있을 때만(주어 없는 ‘냈대’ 는 그대로), ‘샀어’ 는 들은 말이 아니라 그대로(앞 판과 같음).
  ["치킨 24000원 냈대", "24000|외식|치킨 냈대"],
  ["친구가 치킨 24000원 샀어", "24000|외식|친구가 치킨"],
  // 재검토 R2-K9 곁: 내가 낸 말·주어 없는 말은 전언형 끝말이어도 그대로.
  ["내가 치킨 24000원 냈답니다", "24000|외식|내가 치킨 냈답니다"],
  ["치킨 24000원 냈답니다", "24000|외식|치킨 냈답니다"],
  ["내가 친구 밥 12000원 사줬답니다", "12000|외식|내가 친구 밥 사줬답니다"],
];
// ── W5 외화·대출 이자(카카오 쪽) ────────────────────────────────────────────────────────────────────────────────
const TYPE_ASK = (said) => `수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n쓴 돈이면 ‘지출 ${said}’, 들어온 돈이면 ‘수입 ${said}’처럼 앞에 구분을 붙여 다시 보내 주세요.`;
const W5_ASK = [
  // 바탕·앞 판: 100원·10,000원(여행·외식), 100원, 100원으로 저장.
  ["호텔 백 유로", CURRENCY], ["라멘 만 엔", CURRENCY], ["호텔 100 유로였어요", CURRENCY], ["호텔 100 불입니다", CURRENCY],
  // 바탕·앞 판: 수입 [이자배당] 으로 저장.
  ["마통 이자 30000원 은행에 입금", TYPE_ASK("마통 이자 30000원 은행에 입금")], ["주담대 원리금 이자 80000원", TYPE_ASK("주담대 원리금 이자 80000원")],
  // 통합 때(Claude 12-08 — 웹과 같게) 바탕·앞 판: 10,000원·50,000원·50,000원 [외식], 수입 [이자배당] 둘로 저장.
  ["쌀국수 만 동", CURRENCY], ["쌀국수 50000 동이었어", CURRENCY], ["반미 50,000 동인데요", CURRENCY],
  ["마통 이자 30000원 입금됨", TYPE_ASK("마통 이자 30000원 입금됨")], ["주담대 이자 52000원 입금됐어", TYPE_ASK("주담대 이자 52000원 입금됐어")],
];
const W5_SAME = [
  ["백엔드 강의 30000원", "expense|30000|교육/학습|백엔드 강의"],
  ["엔화 환전 수수료 3000원", "expense|3000|세금/수수료|엔화 환전 수수료"],
  ["대출 이자 30000원 받음", "income|30000|이자배당|대출 이자"],
  ["대출 이자 30000원 입금받음", "income|30000|이자배당|대출 이자 입금"],
  ["백동 수저 30000원", "expense|30000|기타지출|백동 수저"],
  ["적금 이자 30000원 입금", "income|30000|이자배당|적금 이자"],
];
const ASK_CALLS = { "1:1": 3, "방": 7 };
// V22.9.188: 정한 꼴의 외화 한 건은 모르는 말과 같은 길(가계부·열린 창 확인)로 가서 환산 금액을 답한다 — 그 길의 실측(개인 6 → 처음 읽기 포함 8, 방 9) 이하.
const FX_CALLS = { "1:1": 8, "방": 9 };
for (const where of ["1:1", "방"]) {
  const askCases = [...K3_ASK.map(([u, t]) => [u, t, "K3"]), ...K3_OTHER_ASK.map(([u, t]) => [u, t, "K3 외화"]), ...K4_ASK.map((u) => [u, PAID_BY_OTHER, "K4"]), ...W5_ASK.map(([u, t]) => [u, t, "W5"])];
  for (const [utterance, want, tag] of askCases) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      const cap = (want === NO_RATE ? FX_CALLS : ASK_CALLS)[where];
      notePath(`${where} ${want === NO_RATE ? "외화 답" : "되묻기"}`, reply.calls);
      check(() => eq(reply.plain, want, `${tag} [${where}] ‘${utterance}’ 되묻기 글`), tag);
      check(() => eq(`${reply.added.length}/${reply.txWrites}/${dayRows(fx).length}`, "0/0/0", `${tag} [${where}] ‘${utterance}’ 저장하지 않음(저장된 행 0)`), tag);
      check(() => ok(reply.calls <= cap, `${tag} [${where}] ‘${utterance}’ 되묻기 DB 호출 ${reply.calls} ≤ ${cap}`), tag);
      if (where === "방" && tag === "K3") check(() => ok(reply.raw.includes("예: @말해가계부 "), "K3 [방] 예시 줄에 봇 부르기"), tag);
      if (where === "1:1" && want.startsWith("수입인지 지출인지")) check(() => eq(labels(reply).join(" | "), `지출로 기록→지출 ${utterance} | 수입으로 기록→수입 ${utterance}`, `W5 [1:1] ‘${utterance}’ 구분 단추`), tag);
    });
  }
  for (const [utterance, want, tag] of [...K3_SAME.map(([u, w]) => [u, w, "K3"]), ...K4_SAME.map(([u, w]) => [u, w, "K4"])]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.added.map((r) => `${r.amount}|${r.category}|${r.memo}`).join(" / "), want, `${tag} [${where}] ‘${utterance}’ 은 예전처럼 저장`), tag);
    });
  }
  for (const [utterance, want] of W5_SAME) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.added.map((r) => `${r.type}|${r.amount}|${r.category}|${r.memo}`).join(" / "), want, `W5 [${where}] ‘${utterance}’ 은 예전처럼 저장`), "W5");
    });
  }
}
// 안전망 단위: 띄어 쓴 건물 번호는 그 수가 실제로 기록이 됐을 때만 묻는다(해석기가 101 을 따로 한 건으로 읽는 것이 막는 까닭 — 금액 읽기는 넓히지 않음).
check(() => {
  const text = "101 동 관리비 50000원";
  const rows = PARSER.parseMultipleTransactions(text, {});
  eq(rows.map((r) => r.amount).join(","), "101,50000", "K3 해석기: 띄어 쓴 ‘101 동’ 의 101 이 따로 한 건이 된다(되묻기가 막는 저장)");
  eq(GUARDS.kakaoRecordGuardV229120(text, rows, TODAY)?.kind, "building_number", "K3 안전망: 그 수가 기록이 됐으면 건물 번호 되묻기");
  eq(GUARDS.kakaoRecordGuardV229120(text, rows.filter((r) => r.amount !== 101), TODAY)?.kind ?? "save", "save", "K3 안전망: 그 수가 기록이 아니면 묻지 않는다");
  const josa = "101 동의 관리비 50000원";
  eq(GUARDS.kakaoRecordGuardV229120(josa, PARSER.parseMultipleTransactions(josa, {}), TODAY)?.kind, "building_number", "K3-⑧ 안전망: 조사가 붙은 ‘101 동의’ 도 건물 번호");
}, "K3 안전망");

// ── DB 호출 ───────────────────────────────────────────────────────────────────────────────────────────────────
// 바탕 실측(같은 말·같은 장면, 답 뒤의 일까지 — 있는 모드): 첫 걸음 글 ‘01번 모모 분류’ 는 앞 판에서 내용 짐작 길(방 15·1:1 14) — 재검토 바탕(첫 고침 뒤)에서는 방 14·1:1 13 이라 그 값을
// 상한으로 둔다(하나 늘면 떨어진다). 둘째 걸음은 바탕의 ‘수정 01번 분류’ + 이름
// (방 20·1:1 19 — 같은 분류 단계 길), 어긋난 첫 걸음은 바탕 내용 짐작 길(방 15) 이하. 지난 단추·지운 분류·읽기 실패는 바탕에서 같은 단추(바탕 단추 글 = 이름)를 눌렀을 때 —
// 바탕은 앞 카드 단추로 뒤 기록을 바꾸고(방 20·1:1 19), 읽지 못해도·지운 뒤에도 바꿨다(방 19·20, 1:1 18·19). 창 없음·만료·다른 단계는 바탕의 못 알아들음(방 7·8, 1:1 6·7)·
// 내용 바꾸기(방 14·1:1 13). 1:1 표식 단추는 바탕에서 표식이 지워지지 않는 같은 단추(22·열린 창 23), 앞 판 꼴 다시 보내기는 바탕 저장 길(13).
const BASE_CALLS = { "방 첫 걸음": 14, "1:1 첫 걸음": 13, "방 둘째 걸음": 20, "1:1 둘째 걸음": 19, "방 첫 걸음 어긋남": 15, "방 한 건 저장": 13, "1:1 한 건 저장": 13, "방 분류 단계 두 길 안내": 8,
  "방 지난 카드 단추": 20, "1:1 지난 카드 단추": 19, "방 분류 읽기 실패": 19, "1:1 분류 읽기 실패": 18, "방 지운 분류": 20, "1:1 지운 분류": 19,
  "방 지난 단추(창 없음)": 7, "1:1 지난 단추(창 없음)": 6, "방 지난 단추(창 만료)": 8, "1:1 지난 단추(창 만료)": 7, "방 지난 단추(다른 단계)": 14, "1:1 지난 단추(다른 단계)": 13,
  "1:1 가린 표식 단추": 22, "1:1 가린 표식 단추(열린 창)": 23, "1:1 앞 판 꼴 다시 보내기": 13, "방 앞 판 꼴 다시 보내기": 13,
  // 재검토(바탕 = 첫 고침 뒤, 같은 말): 같은 번호 다른 카드는 바탕이 그 창의 기록을 바꾼 길(방 21·1:1 19), 지운 분류 다시 보임은 바탕 지운 분류 알림(7), 처음 온 사람의 지난 단추는
  // 바탕(방 9·1:1 16 — 사용자·설정을 먼저 썼다). 별도 구매 후보는 바탕이 ‘원래 기록을 확인하지 못했어요’ 로 멈춘 길(1:1 20·방 24)에 후보 저장 하나가 더해진 값 — 같은 말의
  // 앞 판 보통 길(원래 기록을 다섯 칸으로 찾는 ‘쫀디기 1500’ 두 번 → 별도 구매 추가)과 같다(1:1 21·방 25).
  "방 같은 번호 다른 카드": 21, "1:1 같은 번호 다른 카드": 19, "방 지운 분류 다시 보임": 7, "1:1 지운 분류 다시 보임": 7, "방 처음 온 사람 지난 단추": 9, "1:1 처음 온 사람 지난 단추": 16,
  "1:1 별도 구매 후보": 21, "방 별도 구매 후보": 25 };
// 부재 모드(분류 표 없음 — 운영과 같은 모드)는 분류 표 읽기가 빠져 바탕 실측이 더 적다. 재검토 지적(상한이 바탕 실측보다 컸다)대로 이 모드에서는 같은 장면의 바탕(e1be957a)
// 부재 모드 실측을 상한으로 둔다(첫 걸음 방 13·1:1 12 — 하나 늘면 떨어진다). 둘째 걸음 18·17, 같은 번호 다른 카드 19·17, 지운 분류 다시 보임 6·6, 처음 온 사람 9·16,
// 별도 구매 후보 = 바탕 1:1 19·방 23 + 후보 저장 하나. 여기 없는 길은 위 있는 모드 값(부재 모드 실측은 같거나 적다).
const ABSENT_MODE = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const BASE_CALLS_ABSENT = { "방 첫 걸음": 13, "1:1 첫 걸음": 12, "방 둘째 걸음": 18, "1:1 둘째 걸음": 17, "방 같은 번호 다른 카드": 19, "1:1 같은 번호 다른 카드": 17,
  "방 지운 분류 다시 보임": 6, "1:1 지운 분류 다시 보임": 6, "방 처음 온 사람 지난 단추": 9, "1:1 처음 온 사람 지난 단추": 16, "1:1 별도 구매 후보": 20, "방 별도 구매 후보": 24 };
// 알림만 하는 지난 단추는 DB 를 거의 부르지 않는다(창 읽기 — 고친 뒤 실측 2~3).
const NOTICE_CALLS = ["방 같은 번호 다른 카드", "1:1 같은 번호 다른 카드", "방 처음 온 사람 지난 단추", "1:1 처음 온 사람 지난 단추", "방 지난 카드 단추", "1:1 지난 카드 단추", "방 지난 단추(창 없음)", "1:1 지난 단추(창 없음)", "방 지난 단추(창 만료)", "1:1 지난 단추(창 만료)", "방 지난 단추(다른 단계)", "1:1 지난 단추(다른 단계)"];
for (const [name, presentCap] of Object.entries(BASE_CALLS)) {
  const list = PATH_CALLS[name] || [];
  const cap = ABSENT_MODE && Object.hasOwn(BASE_CALLS_ABSENT, name) ? BASE_CALLS_ABSENT[name] : presentCap;
  check(() => ok(list.length > 0 && Math.max(...list) <= cap, `DB 호출 ${name} ${JSON.stringify(list)} ≤ 바탕 ${cap}${ABSENT_MODE ? "(부재 모드)" : ""}`), "DB 호출");
}
for (const name of NOTICE_CALLS) {
  const list = PATH_CALLS[name] || [];
  check(() => ok(list.length > 0 && Math.max(...list) <= 3, `DB 호출 ${name} ${JSON.stringify(list)} ≤ 3(알림만)`), "DB 호출");
}
for (const where of ["1:1", "방"]) {
  const dates = PATH_CALLS[`${where} 날짜 되묻기(버린 조각)`] || [];
  check(() => ok(dates.length === 6 && dates.every((n) => n <= ASK_CALLS[where]), `DB 호출 [${where}] 버린 조각 날짜 되묻기 ${JSON.stringify(dates)} ≤ ${ASK_CALLS[where]}`), "DB 호출");
  const list = PATH_CALLS[`${where} 되묻기`] || [];
  check(() => ok(list.length + (PATH_CALLS[`${where} 외화 답`] || []).length === K3_ASK.length + K3_OTHER_ASK.length + K4_ASK.length + W5_ASK.length && list.every((n) => n <= ASK_CALLS[where]), `DB 호출 [${where}] 되묻기 ${list.length}건 모두 ≤ ${ASK_CALLS[where]}`), "DB 호출");
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
