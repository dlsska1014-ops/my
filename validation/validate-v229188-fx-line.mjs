// V22.9.188 외화 한 줄: 외화 한 건을 적은 말에 저장하지 않고 원화로 바꾼 금액을 보여 주는 것과, 나라 이름이 붙은 돈(‘180 대만달러’)이 그 수만큼의 원화로 저장되지 않는 것을 지킨다.
// A 읽는 꼴·읽지 않는 꼴 / B 나라 이름·낱말·영문 코드가 붙은 돈은 저장하지 않는다(웹 서버도) / C 답과 단추 → 저장 / D 환율 받기(하루 한 번·실패·일부·이상한 값·오래된 값·늦음) / E 끄는 변수 / F 카카오 규칙과 호출 수.
// 오프라인(픽스처 + app.fetch, 환율 서버는 가짜 응답)이다. 예문은 모두 지어낸 것이다.
import { BASE, failure, fixture, intercept, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";
import { difference, followTestClock, resetIsolate, say, snapshot, suite } from "./lib-save-guard-v229181.mjs";
import { openSkill, quietly } from "./lib-talk-table-v229186.mjs";
import { kakaoFxOnV229188, kakaoFxWordTextV229188, readKakaoFxV229188 } from "../src/modules/kakao/fx-line-v229188.js";
import { foreignCurrencyAmountIn } from "../src/modules/client/shared-input-nlu.js";
followTestClock();

const DAY = "2026-12-26", M = "@말해가계부 ", KEY = "fx-rates:v1", HOUR = 3600000;
const { check, assert, show, finish } = suite("V22.9.188 외화 한 줄 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const ok = (value, name, more = "") => check(() => assert(!!value, `${more}`), name);

// ── A 읽기 ──
const READS = `라멘 2400엔=JPY 2400|라멘 2,400엔=JPY 2400|라멘 2400 엔=JPY 2400|2400엔 라멘=JPY 2400|라멘2400엔=JPY 2400|라멘 1200円=JPY 1200|택시 1만2천엔=JPY 12000|택시 1만 2천 엔=JPY 12000|호텔 3만엔=JPY 30000|라멘 두 그릇 2400엔=JPY 2400|라멘 2400엔 이었어=JPY 2400|공항버스 1300엔 카드=JPY 1300|어제 라멘 2400엔=JPY 2400|지난주 토요일 라멘 2400엔=JPY 2400|이치란 라멘 2400엔 현금=JPY 2400|호텔 $180=USD 180|호텔 US$180=USD 180|호텔 $1,180.50=USD 1180.5|호텔 180달러=USD 180|호텔 180불=USD 180|호텔 180 미국달러=USD 180|커피 $4.50=USD 4.5|커피 100$=USD 100|커피 100 $=USD 100|1,180.50$ 호텔=USD 1180.5|커피 100＄ 카드=USD 100|커피 4.5달러=USD 4.5|커피 $0.75=USD 0.75|물 0.50달러=USD 0.5|커피 1.13달러=USD 1.13|면세점 화장품 85달러=USD 85|에펠탑 입장권 35유로=EUR 35|과자 0.99유로=EUR 0.99|훠궈 120위안=CNY 120|쌀국수 5만동=VND 50000|쌀국수 50000동=VND 50000|쌀국수 50,000 동=VND 50000|그랩 12만5천동=VND 125000|물 8,000동=VND 8000|물 8천동=VND 8000|생수 8000베트남동=VND 8000|수리비 2천동=VND 2000|마사지 300바트=THB 300|ATM 수수료 220바트=THB 220|우육면 180대만달러=TWD 180|딤섬 150 홍콩달러=HKD 150|홍콩 택시 100홍콩달러=HKD 100|칠리크랩 95싱달러=SGD 95|칠리크랩 95 싱가포르 달러=SGD 95|망고 250필리핀페소=PHP 250|라멘 ２４００엔=JPY 2400`;
for (const line of READS.split("|")) { const [text, want] = line.split("="), fx = readKakaoFxV229188(text); eq(fx && `${fx.code} ${fx.value}`, want, `A 읽는다: ‘${text}’`); }
const NOT_READ = `커피 $5$|커피 $5 100$|커피 100$ 3명|커피 100$짜리|홍콩 택시 100$|커피 100HK$|커피 100 NT$|커피 $ 사이즈 업 500|100$|라멘 2400엔 커피 500엔|라멘 2400엔, 커피 500엔|라멘 천엔 커피 500엔|라멘 2400엔 3명|라멘 2400엔 1/5|1월 5일 라멘 2400엔|라멘 (2,400엔) 19800|라멘 2400엔 19800원|100엔샵 3000원|100엔샵 다녀옴|도서 「100엔으로 사는 법」 12000원|환율 100엔|환율 100엔 950원|엔화 5만원 환전|환전 100달러|101동 관리비 187000|101동 관리비|102 동 택배비|관리비 2101동|관리비 2,101동|아파트 1천동 관리비|청소비 2,101동|쌀국수 50동|쌀국수 50k|3동 사람들|삼겹살 2파운드 3만원|스테이크 1파운드|호텔 100 페소|라멘 ¥2400|호텔 1.5만엔|라멘 2400.5엔|라멘 02400엔|라멘 0엔|라멘 20,00엔|라멘 3천5백엔|라멘 이천사백엔|편의점 천엔|호텔 만2천엔|호텔 이만5천엔|호텔 취소 180달러|환불 2400엔|라멘 인당 1200엔|라멘 1200엔씩|라멘 2400엔인데 나눠 내기|세 명 저녁 9000엔|저녁 9000엔 엔빵|점심 30불 셋이 나눔|점심 두 명이 각 10달러|민지한테 빌린 100달러|준호한테 받은 5천엔|용돈 100달러 받음|급여 1000달러|식비 예산 500달러|수정 01번 2400엔|2400엔|금액 2400엔|어제 2400엔 카드|신용카드로 2400엔|호텔 100유로스타|100불만족 후기|300동전 모으기|라멘 2400엔짜리|라멘 2400엔!|라멘 2400엔 기록하지 마|라멘 저장했어요 2400엔|라멘 2400엔 안 먹음|호텔 200달러 결제 안 함|콜라 1달러 50센트|호텔 -180달러|라멘 2400~2600엔|점심 12엔 만나자|택시 밤 11엔 없어|택시 캐나다 20달러|호주 커피 $5|호텔 대만 180달러|타이완 택시 100달러|타이난 숙소 $120|몬트리올 택시 100달러|퍼스 택시 100불|퀸스타운 버스 $30|대만 야시장 200위안|마카오 택시 100위안|엔화로 100달러|유로화 100달러|달러로 2400엔 라멘|커피 200엔 공짜|라멘 1200엔 지우기|홍콩 택시 $100|택시 CAD $100|호텔 HKD 100달러|커피 AUD $20|커피 5달러 한화 오천원쯤|호텔 $100 원|호텔 $1만 원|라멘 2400엔 대신 만원짜리|달러카드 연회비|위안 300|커피 4500|커피 3천|라멘 2400엔\n커피 500엔|${"가".repeat(70)} 2400엔`;
for (const text of NOT_READ.split("|")) eq(readKakaoFxV229188(text), null, `A 읽지 않는다: ‘${text.slice(0, 40)}’`);
eq(["호텔 $180", "호텔 US$1,180.50", "라멘 1200円", "라멘 2400엔"].map((text) => kakaoFxWordTextV229188(readKakaoFxV229188(text), text)), ["호텔 180달러", "호텔 1180.5달러", "라멘 1200엔", "라멘 2400엔"], "A 기호·한자는 낱말로, 낱말은 받은 글 그대로");
eq(kakaoFxWordTextV229188(readKakaoFxV229188("커피 100 $ 카드"), "커피 100 $ 카드"), "커피 100달러 카드", "A 뒤에 적은 기호도 낱말로");

// A 낱말 목록을 하나씩: 목록에서 낱말 하나가 빠지면 여기서 걸린다. 틀 문장은 그 낱말이 없으면 읽힌다.
const each = (list, text, want, name) => { for (const word of list.split("|")) eq(readKakaoFxV229188(text(word))?.code || null, want, `A ${name}: ‘${text(word)}’`); };
each("|시장|간식|오사카|도쿄역|하노이|방콕", (word) => `${word} 라멘 1200엔`, "JPY", "틀 문장은 읽는다");
each("환율|환전|예산|정산|수정|삭제|취소|환불|반품|빌려|빌린|갚음|더치|나눠|나누기|나눔|나눴음|나눈|각자|인당|각각|씩|반반|빼고|할인|쿠폰|받음|보낸|보냈음|보내기|송금|입금|이체|돌려줌|용돈|월급|수입|둘이|셋이|넷이|두 명|세 명|네 명|다섯 명|여섯명|몇 명|각|몫|엔빵|뿜빠이|하지 마|적지마|넣지 마|쓰지마|올리지 마|남기지마|두지 마|치지마|사지마|내지 마|먹지마|하지마세요|하지 마요|하지마라|하지 마시고|하지마십쇼|하지마셔|말아|말고|저장|기록했음|급여|매출|이자|배당|환급|상금|장학금|못 샀음|못 사|못 먹음|못 갔음|못 씀|못샀음|안 샀음|안 썼음|안 씀|안 삼|안 먹음|안 갔음|안 감|안 함|안 했음|안 해|안샀음|공짜|무료|지우기|지워|지울", (word) => `라멘 ${word} 1200엔`, null, "쓴 돈이 아니거나 따로 다루는 말");
// 위의 말이 다른 낱말에 든 것은 읽는다 — 여행에서 흔한 말이다.
each("이자카야|이자까야|이자가야|지우펀 땅콩|지우개|말고기|돼지 마늘구이|미야지마 페리|미야코지마 투어|이시가키지마|바지 마크|수입 맥주|수입과자|수입 과일|수입식품|반반 피자|반반치킨|할인점|할인마트|할인매장|취소 수수료|취소수수료|취소 위약금|환전 수수료|받침대|수정과|수정액|동안 해물탕|천안 해장국|잔못 사탕|사원 입장료|왓포 사원|구원 투어|오이 샌드위치|이 라멘|사 먹은 라멘|구 시가지 투어|천 가방|일 끝나고 맥주|삼 세트|오 마이 버거", (word) => `${word} 1200엔`, "JPY", "다른 낱말에 든 말은 읽는다");
each("퍼스트클래스 업그레이드|퍼스널컬러 진단|호주머니칼|대만족 식당|피지오겔 크림|피지컬 트레이닝", (word) => `${word} 20달러`, "USD", "나라 이름이 든 다른 낱말"); each("대만족 식당", (word) => `${word} 120위안`, "CNY", "나라 이름이 든 다른 낱말");
each("이천|오천|만이천|십만|이천사백|오천원|만원|백원|십원|천 원|5원|한화|원화로", (word) => `라멘 ${word} 1200엔`, null, "한글로 적은 다른 금액");
each("각 라멘", (word) => `${word} 1200엔`, null, "맨 앞의 ‘각’"); each("각", (word) => `라멘 1200엔 ${word}`, null, "맨 끝의 ‘각’");
each("캐나다|밴쿠버|토론토|몬트리올|퀘벡|캘거리|밴프|오타와|호주|시드니|멜버른|멜번|브리즈번|골드코스트|케언즈|퍼스|애들레이드|홍콩|침사추이|대만|타이완|타이베이|타이페이|타이중|타이난|가오슝|지우펀|싱가포르|싱가폴|센토사|뉴질랜드|오클랜드|퀸스타운|마카오|브루나이|피지", (word) => `${word} 택시 20달러`, null, "다른 달러를 쓰는 곳");
each("홍콩|마카오|대만|타이완|타이베이|타이페이|타이중|타이난|가오슝|지우펀", (word) => `${word} 만두 120위안`, null, "중국 위안이라고 정하지 않는 곳");
each("관리비|아파트|주차|경비|택배|현관|라인|상가|주민", (word) => `${word} 50000동`, null, "건물 번호일 수 있는 동"); each("쌀국수", (word) => `${word} 50000동`, "VND", "틀 문장은 읽는다");
each("CAD|AUD|NZD|HKD|TWD|NTD|SGD|MOP|USD|JPY|EUR|CNY|RMB|VND|THB|PHP|GBP|CHF|MYR|IDR|INR|KRW|NT|HK|cad", (word) => `택시 20달러 ${word}`, null, "다른 나라 돈의 영문 코드");
each("엔화|달러화|유로화|위안화|바트화|엔화로|달러로|달러화로|유로로|유로화로|위안으로|위안화로|바트로|바트화로|페소로|엔을|엔은|엔는|엔이|엔가|페소를|달러는|위안이", (word) => `라멘 ${word} 1200엔`, null, "통화가 하나 더"); each("엔화로 라멘", (word) => `${word} 1200엔`, null, "맨 앞의 통화"); each("엔화로", (word) => `라멘 1200엔 ${word}`, null, "맨 끝의 통화");
each("-|−|~|+|×|*|=", (word) => `라멘 ${word} 1200엔`, null, "셈하는 표"); each("-|+|=", (word) => `라멘 ${word}1200엔`, null, "붙은 셈하는 표"); each("-|=", (word) => `${word} 라멘 1200엔`, null, "맨 앞의 셈하는 표"); each("-|=", (word) => `라멘 1200엔 ${word}`, null, "맨 끝의 셈하는 표");
each("오늘밤|어제밤|어젯밤|지난주 토요일|이번 주 화요일|신용카드로|체크카드로|카드로|현금으로|오늘|어제|그제|그저께|엊그제|내일|지난주|이번 주|수요일|카드|현금|체크|체크카드|신용카드|금액|내용|가격|지출|기록|얼마|총|합계|오늘 카드|어제 현금 지출", (word) => `${word} 1200엔`, null, "무엇에 썼는지가 없는 말");
eq([readKakaoFxV229188(`${"가".repeat(53)} 1200엔`)?.value, readKakaoFxV229188(`${"가".repeat(55)} 1200엔`)?.value, readKakaoFxV229188(`라멘${" ".repeat(90)}1200엔`), readKakaoFxV229188("라멘\n1200엔"), readKakaoFxV229188("라멘\v1200엔"), readKakaoFxV229188("라멘\u20281200엔"), readKakaoFxV229188(undefined), readKakaoFxV229188(null)], [1200, undefined, null, null, null, null, null, null], "A 긴 말·여러 줄·빈 말은 읽지 않는다");
eq(["커피 0.50달러", "커피 0달러", "커피 05달러", "커피 00.5달러", "커피 0.00달러", "호텔 1.5천달러", "호텔 1.5만 달러", "쌀국수 50000.5동", "라멘 1200.5엔", "커피 1만2천달러", "쌀국수 8천동", "쌀국수 8000동", "쌀국수 8000 베트남동", "쌀국수 8,000동", "쌀국수 8,100동", "라멘 99엔", "라멘 100엔", "홍콩 택시 20 미국달러"].map((text) => readKakaoFxV229188(text)?.value ?? null), [0.5, null, null, null, null, null, null, null, null, 12000, 8000, null, 8000, 8000, null, null, 100, 20], "A 수의 꼴");
// B 통화 낱말 뒤에 붙는 말을 하나씩(짧은 낱말 = 리라·페소 …, 긴 낱말 = 유로 …), 나라 이름은 통화 앞뒤에서 하나씩, 따옴표 안 제목
const foreign = (list, text, want, name) => { for (const word of list.split("|")) eq(foreignCurrencyAmountIn(text(word), { words: true }), want, `B ${name}: ‘${text(word)}’`); };
foreign("짜리|어치|짜리야|짜리요|짜리임|짜리이야|짜리에요|짜리예요|짜리이에요|짜리였어|짜리였어요|짜리였음|짜리였다|짜리였네|짜리였는데|짜리인데|짜리라서|짜리라|짜리를|짜리로|짜리가|짜리는|짜리도|짜리만|어치도|씩|정도|쯤|가량|이|가|은|는|을|를|에|으로|로|도|만|요|임|이야|이에요|이요|썼음|씀|결제함|사용함|나왔음|나옴|냈음|냄", (word) => `케밥 250 리라${word}`, true, "짧은 낱말 뒤의 말");
foreign("색연필|연필|크레용|크레파스", (word) => `25000 리라${word}`, false, "상표 이름");
foreign("짜리|어치|씩|정도|쯤|가량|이|가|은|는|을|를|에|으로|로|도|만|요|임|썼음|씀|결제함|사용함|나왔음|나옴|냈음|냄", (word) => `호텔 100유로${word}`, true, "긴 낱말 뒤의 말");
foreign("홍콩달러 180|미국달러 20|유럽유로 35|중국위안 120|일본엔화 1200|영국파운드 20|태국바트 300|택시 홍콩달러 180|택시 유럽 유로 35", (word) => word, true, "나라 이름과 통화를 앞에");
foreign("달러|유로|위안|엔화|파운드|바트|엔|불|페소|리라", (word) => `도서 「100 ${word}」 12000원`, true, "제목 안의 띄어 쓴 돈"); foreign("원|달러|유로|위안|엔화|파운드|바트|엔|페소|리라", (word) => `도서 「만 ${word}과 100엔」 12000원`, true, "제목 안의 한글 돈"); foreign("십|백|천|만|억|원", (word) => `도서 「5${word}으로 100엔」 12000원`, true, "제목 안의 단위"); foreign("「100엔으로 사는 법」|“유로와 달러”", (word) => `도서 ${word} 12000원`, false, "돈이 아닌 제목");
eq(["1", "true", "on", "yes", "TRUE", " 1 ", "", "0", "no", "11", undefined].map((value) => kakaoFxOnV229188({ KAKAO_FX_DISABLED: value })), [false, false, false, false, false, false, true, true, true, true, true], "E 끄는 변수로 보는 값");

// ── 환율 서버(가짜). rate = 1원이 그 통화로 얼마인가. ──
const RATE = { JPY: 0.12116, USD: 0.00074812, EUR: 0.00069976, CNY: 0.0050029, VND: 19.47, THB: 0.025435, TWD: 0.024738, HKD: 0.0058679, PHP: 0.047994, SGD: 0.00097232 };
// 진짜 서버처럼 물은 날짜(date=)보다 앞날의 값은 그날 기준으로 준다. blind = 날짜를 무시하는 서버(앞날의 기준일이 그대로 온다).
const server = { mode: "ok", date: "2026-12-24", blind: false, asked: "", hits: [], rate: RATE, extra: [], swap: null };
const rows = (keep = () => true) => [...Object.entries(server.rate).filter(([quote]) => keep(quote)).map(([quote, rate]) => ({ date: !server.blind && server.asked && server.asked < server.date ? server.asked : server.date, base: "KRW", quote, rate, ...(quote === "JPY" && server.swap || {}) })), ...server.extra];
const listen = () => intercept(async ({ url, method, init }) => {
  if (/(^|\.)supabase\.co$/.test(url.hostname)) return null;
  if (url.hostname !== "api.frankfurter.dev") { server.hits.push(`다른 곳 ${url.hostname}`); return null; }
  server.asked = url.searchParams.get("date") || "";
  server.hits.push(`${method} ${url.href} ${JSON.stringify(init.headers || {})} ${init.body === undefined ? "" : "본문"}`.trim());
  if (server.mode === "down") return new Response("x", { status: 503 });
  if (server.mode === "junk") return new Response("<html>점검</html>");
  if (server.mode === "hang") return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
  return new Response(JSON.stringify(rows((quote) => server.mode === "yen" ? quote === "JPY" : server.mode !== "part" || quote !== "THB")), { headers: { "content-type": "application/json" } });
});

// 답을 글로: 말풍선마다 글과 단추. [이름] = 이름을 그대로 보내는 단추, [이름]“말” = 다른 말을 보내는 단추(1:1), [이름]@ = 입력창에 봇 부르기.
const button = (b) => `[${b.label}]${b.action === "message" ? (b.messageText && b.messageText !== b.label ? `“${b.messageText}”` : "") : b.action === "mention" ? "@" : `→${b.action}`}`;
const bubble = (o) => o.simpleText ? o.simpleText.text : [o.textCard?.title, o.textCard?.description, (o.textCard?.buttons || []).map(button).join("")].filter(Boolean).join("\n");
const draw = (reply) => [...(reply.data?.template?.outputs || []).map(bubble), ...((reply.data?.template?.quickReplies || []).length ? [`빠른 답 ${reply.data.template.quickReplies.map(button).join("")}`] : [])];
const money = (list) => list.map((row) => `${row.transaction_date} ${row.type} ${row.amount} ${row.memo}${row.payment_method ? ` ${row.payment_method}` : ""}`);

// F 카카오가 받아 주는 꼴인가: 말풍선 1~3개, 단추 이름 14자·5개까지, 단톡방에는 바로답·이름과 다른 말을 보내는 단추 없음, 글 400자, 글에 주소 없음.
function shaped(reply, group, name) {
  const outputs = reply.data?.template?.outputs || [], quick = reply.data?.template?.quickReplies || [], cards = outputs.map((o) => o.textCard).filter(Boolean), list = [...cards.flatMap((card) => card.buttons || []), ...quick], problems = [];
  if (outputs.length < 1 || outputs.length > 3) problems.push(`말풍선 ${outputs.length}`);
  if (list.some((b) => b.label.length > 14) || cards.some((card) => (card.buttons || []).length > 5)) problems.push(`단추 ${list.map((b) => b.label).join("/")}`);
  if (group && (quick.length || list.some((b) => b.action === "message" && (b.messageText || b.label) !== b.label))) problems.push("단톡방이 못 쓰는 단추");
  if (reply.text.length > 400 || /https?:\/\//.test(reply.text)) problems.push("글이 길거나 주소가 있다");
  ok(!problems.length, `F ${name}: 카카오 규칙`, problems.join(" · "));
}
// 장면 하나: 새 자료에서 말을 차례로. 걸음 = [말, 바라는 답(말풍선 글 목록·들어 있을 글·함수), { saved: 새로 저장된 기록(없으면 저장 0), any: 저장을 따로 본다, hits: 환율을 받은 수, nlu, db }]. 함수 걸음은 자료나 시계를 고친다.
async function scene(name, steps, { group = true, env = {}, day = DAY, mode = "ok" } = {}) {
  await withClock(day, () => fixture((fx) => quietly(async () => {
    resetIsolate(); openSkill(fx); Object.assign(fx.env, env); server.extra = []; server.swap = null; server.mode = mode; server.hits = []; server.date = "2026-12-24"; server.blind = false; server.rate = RATE;
    const stop = listen();
    try {
      for (const step of steps) {
        if (typeof step === "function") { await step(fx); continue; }
        const [text, want, more = {}] = step, label = `${name}: ‘${text}’`, before = snapshot(fx), count = fx.db.transactions.length, asked = server.hits.length;
        const reply = await say(fx, text, { room: group, hook: more.hook || null });
        if (typeof want === "function") want(reply, fx, label); else if (typeof want === "string") ok(reply.text.includes(want), `${label} 답`, reply.text.slice(0, 300)); else eq(draw(reply), want, label);
        if (!more.any) eq(money(fx.db.transactions.slice(count)), more.saved || [], `${label} 뒤 저장된 기록`);
        if (!more.saved && !more.any) { const change = difference(before, snapshot(fx)); eq([change.changed, change.removed, change.budgets], [[], [], []], `${label} 다른 기록·예산도 그대로다`); }
        eq(server.hits.length - asked, more.hits || 0, `${label} 환율을 받은 수`);
        if (more.nlu) eq(`${reply.intent}/${reply.nlu}`, more.nlu, `${label} 관제 이름`);
        if (more.db !== undefined) eq(reply.before, more.db, `${label} 답 전 저장소 호출`);
        shaped(reply, group, label);
      }
    } finally { stop(); resetIsolate(); server.mode = "ok"; }
  })));
}
const wait = (ms) => () => { globalThis.__AB_QA_FIXED_NOW_MS += ms; };
const setting = (fx) => { const raw = settingValue(fx, KEY); return raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null; };
const kept = (fx) => setting(fx)?.rates || {};

const FOOT = "단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.";
const ASK = "외화는 ‘라멘 2400엔’처럼 한 건씩 보내 주세요. 원화로 바꿔 보여 드려요.\n다른 통화는 원화로 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const NO_RATE = "지금은 환율을 불러오지 못했어요. 원화로 바꿔 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const PRESS = "아래 단추를 누르면 저장돼요. 아직 저장하지 않았어요.";
const YEN = "💱 100엔 = 825.35원 · 12월 24일 기준 환율";
const roomShown = (head, rate, name) => [`${head}\n${rate}\n돈 낸 분이 ${PRESS}\n[${name}]`];
const roomCopy = (head, rate, sentence) => (reply, _fx, label) => { eq(draw(reply).length, 1, `${label} 말풍선 하나`); for (const part of [head, rate, "아직 저장하지 않았어요. 돈 낸 분이 아래처럼 보내 주세요.", `• ${M}${sentence}`]) ok(reply.text.includes(part), `${label} 답에 ‘${part}’`, reply.text); eq(reply.buttons.map((b) => b.label), ["기록하기"], `${label} 단추는 [기록하기]`); };
const FIRST = ["생수 910원", "저장했어요", { saved: [`${DAY} expense 910 생수`] }];

// ── C 답과 단추 → 저장 ──
await scene("C 단톡방", [
  FIRST,
  ["라멘 2400엔", roomShown("라멘 2,400엔 → 19,809원", YEN, "라멘 19809원"), { hits: 1, nlu: "FX_LINE/ok" }],
  ["라멘 19809원", "19,809원", { saved: [`${DAY} expense 19809 라멘`] }],
  ["호텔 $180", roomShown("호텔 180달러 → 240,603원", "💱 1달러(미국) = 1,336.68원 · 12월 24일 기준 환율", "호텔 240603원"), { nlu: "FX_LINE/ok" }],
  ["어제 라멘 1200円 카드", roomCopy("어제 라멘 1,200엔 카드 → 9,904원", YEN, "12/25 라멘 9904원 카드")],
  ["12/25 라멘 9904원 카드", "9,904원", { saved: ["2026-12-25 expense 9904 라멘 카드"] }],
  ["딤섬 150 홍콩달러", roomShown("딤섬 150홍콩달러 → 25,563원", "💱 1홍콩달러 = 170.42원 · 12월 24일 기준 환율", "딤섬 25563원")],
  ["우육면 180 대만달러", roomShown("우육면 180대만달러 → 7,276원", "💱 1대만달러 = 40.42원 · 12월 24일 기준 환율", "우육면 7276원")],
  ["쌀국수 5만동", roomShown("쌀국수 50,000동 → 2,568원", "💱 100동(베트남) = 5.14원 · 12월 24일 기준 환율", "쌀국수 2568원")],
  ["마사지 300바트", roomShown("마사지 300바트 → 11,795원", "💱 1바트(태국) = 39.32원 · 12월 24일 기준 환율", "마사지 11795원")],
  ["훠궈 120위안", roomShown("훠궈 120위안 → 23,986원", "💱 1위안(중국) = 199.88원 · 12월 24일 기준 환율", "훠궈 23986원")],
  ["에펠탑 35유로", roomShown("에펠탑 35유로 → 50,017원", "💱 1유로 = 1,429.06원 · 12월 24일 기준 환율", "에펠탑 50017원")],
  ["게 요리 95싱달러", roomShown("게 요리 95싱가포르달러 → 97,704원", "💱 1싱가포르달러 = 1,028.47원 · 12월 24일 기준 환율", "게 요리 97704원")],
  ["망고 250필리핀페소", roomShown("망고 250필리핀페소 → 5,209원", "💱 1필리핀페소 = 20.84원 · 12월 24일 기준 환율", "망고 5209원")],
  ["면세점 화장품 85달러", roomCopy("면세점 화장품 85달러 → 113,618원", "💱 1달러(미국) = 1,336.68원", "면세점 화장품 113618원")],
]);
// 되묻는 말: 여럿·읽지 않는 통화·나누는 말·수입. 되묻는 글에는 부르는 법 한 줄이 붙는다. AT_GUARD = 기록으로 읽혀 저장 직전 안전망이 막은 말(그 되묻기의 단추 [오늘기록] 그대로).
const AT_GUARD = ["케밥 250 리라", "딤섬 150 홍콩달러, 커피 20 홍콩달러", "커피 60 리라"];
// 날을 적은 말의 단추는 하루 뒤·여드레 뒤에 눌러도 그 날에 기록된다 — 띄어 쓰지 않은 말(‘어젯밤’·‘어제라멘’)도. 날을 적지 않은 말은 누른 날이다.
const DAYS = [["어제저녁 1700엔", "12/25 저녁 14031원", "2026-12-25 expense 14031 저녁"], ["어젯밤 술 1400엔", "12/25 술 11555원", "2026-12-25 expense 11555 술"], ["어제라멘 1200엔", "12/25 라멘 9904원", "2026-12-25 expense 9904 라멘"], ["어제저녁에 초밥 1300엔", "12/25 저녁 초밥 10730원", "2026-12-25 expense 10730 저녁 초밥"], ["간밤 택시 1100엔", "12/25 택시 9079원", "2026-12-25 expense 9079 택시"], ["엊저녁 우동 1000엔", "12/25 우동 8254원", "2026-12-25 expense 8254 우동"],
  ["그저께점심 카레 900엔", "12/24 점심 카레 7428원", "2026-12-24 expense 7428 점심 카레"], ["사흘 전 버스 800엔", "12/23 버스 6603원", "2026-12-23 expense 6603 버스"], ["저번주 토요일 입장권 700엔", "12/19 입장권 5777원", "2026-12-19 expense 5777 입장권"], ["금요일 간식 600엔", "12/25 간식 4952원", "2026-12-25 expense 4952 간식"], ["오늘저녁 1500엔", "12/26 저녁 12380원", "2026-12-26 expense 12380 저녁"], ["방금 커피 500엔", "12/26 커피 4127원", "2026-12-26 expense 4127 커피"], ["기념품 400엔 어제", "12/25 기념품 3301원", "2026-12-25 expense 3301 기념품"]];
for (const later of [1, 8]) await scene(`C 날을 적은 말(${later}일 뒤)`, [
  FIRST, ...DAYS.map(([text, sentence], i) => [text, (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), [sentence], `${label} 단추가 보내는 말`), { hits: i ? 0 : 1 }]),
  ["오늘의집 조명 2000엔", (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), ["오늘의집 조명 16507원"], `${label} 날 말이 아니다`)],
  ["지난달 말일 라멘 1200엔", [ASK]], // 날짜로 바꿔 적지 못하면 단추를 주지 않는다
  (_fx) => { globalThis.__AB_QA_FIXED_NOW_MS += later * 24 * 3600000; },
  ...DAYS.map(([, sentence, saved]) => [sentence, "저장했어요", { saved: [saved] }]),
], { group: false });
// 날 말을 하나씩, 때 말이 붙은 꼴을 하나씩
await scene("C 날 말 하나씩", [
  FIRST, ...[["그끄저께", 23], ["그끄제", 23], ["엊그저께", 24], ["엊그제", 24], ["그저께", 24], ["어저께", 25], ["그제", 24], ["어젯밤", 25], ["엊저녁", 25], ["간밤", 25], ["지난밤", 25], ["지난 밤", 25], ["어제", 25], ["전날", 25], ["오늘", 26], ["금일", 26], ["방금", 26], ["내일", 27], ["모레", 28], ["하루 전", 25], ["이틀 전", 24], ["사흘 전", 23], ["나흘 전", 22], ["닷새 전", 21], ["엿새 전", 20], ["이레 전", 19], ["열흘 전", 16], ["보름 전", 11], ["일주일 전", 19], ["지난주 토요일", 19], ["저번주 금요일", 18], ["이번주 수요일", 23], ["요번주 수요일", 23], ["지난 주 일요일", 20], ["월요일", 21], ["화요일", 22], ["수요일", 23], ["목요일", 24], ["금요일", 25], ["토요일", 26], ["일요일", 20], ["어제는", 25], ["어제도", 25], ["어제엔", 25], ["금요일에", 25]]
    .map(([word, day], i) => [`${word} 라멘 1200엔`, (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), [`12/${day} 라멘 9904원`], label), { hits: i ? 0 : 1 }]),
  ...["아침", "점심", "저녁", "밤", "새벽", "오전", "오후"].flatMap((part) => [`어제${part} 라멘 1200엔`, `어제 ${part} 라멘 1200엔`, `어제${part}에 라멘 1200엔`, `어제 ${part}에 라멘 1200엔`, `어제 ${part}엔 라멘 1200엔`, `어제 ${part}에는 라멘 1200엔`].map((text) => [text, (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), [`12/25 ${part} 라멘 9904원`], label)])),
  ...[["그끄저께", 23], ["엊그저께", 24], ["엊그제", 24], ["그저께", 24], ["어저께", 25], ["어제", 25], ["오늘", 26]].map(([word, day]) => [`${word}라멘 1200엔`, (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), day ? [`12/${day} 라멘 9904원`] : [], `${label} 그 날로 굳힌다`)]),
  ["금요일에는 라멘 1200엔", (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), ["12/25 금요일에는 라멘 9904원"], `${label} 원화 기록과 같은 메모로 날짜만 굳힌다`)],
], { group: false });
// 원화 금액은 환율로 한 번 나누고 한 번 반올림한 값이다(환율을 먼저 반올림하면 큰 금액이 어긋난다). 바라는 값은 정수로 따로 셈한다.
const wonOf = (value, code) => { const [whole, part = ""] = String(RATE[code]).split("."), scale = 10n ** BigInt(part.length); const top = BigInt(value) * scale, bottom = BigInt(whole + part); return Number((top * 2n + bottom) / (bottom * 2n)).toLocaleString("en-US"); };
// 꼭 0.5원인 금액: 뒤집은 환율을 먼저 다듬으면 1원 모자란다.
for (const [rate, text, won, sentence] of [[0.12288, "라멘 192엔", "1,563", "라멘 1563원"], [0.112, "라멘 105엔", "938", "라멘 938원"], [0.12, "라멘 300엔", "2,500", "라멘 2500원"]]) await scene(`C 반올림(${rate})`, [() => { server.rate = { ...RATE, JPY: rate }; }, FIRST, [text, `→ ${won}원`, { hits: 1 }], [sentence, `${won}원`, { saved: [`${DAY} expense ${won.replace(",", "")} 라멘`] }]], { group: false });
await scene("C 큰 금액", [
  FIRST, ...[["호텔 1000만동", "VND", 10000000], ["집기 12345만동", "VND", 123450000], ["숙소 98765달러", "USD", 98765], ["기계 9876543엔", "JPY", 9876543], ["장비 87654유로", "EUR", 87654], ["가구 765432위안", "CNY", 765432], ["공사 7654321바트", "THB", 7654321], ["공연 654321대만달러", "TWD", 654321]].map(([text, code, value], i) => [text, `→ ${wonOf(value, code)}원`, { hits: i ? 0 : 1 }]),
], { group: false });
await scene("C 되묻기", [
  FIRST,
  ...["라멘 2400엔, 커피 500엔", "라멘 2400엔 커피 500엔", "커피 $3 라멘 $4", "커피 3파운드", "케밥 250 리라", "홍콩 택시 $100", "딤섬 150 홍콩달러, 커피 20 홍콩달러", "커피 60 리라", "택시 캐나다 20달러", "환율 100엔", "호텔 1.5만엔", "용돈 100달러 받음", "세 명 저녁 9000엔"].map((text) => [text, [`${ASK}\n\n${FOOT}\n${AT_GUARD.includes(text) ? "[오늘기록]" : "[기록하기]@"}`], { nlu: "FX_LINE/clarify" }]),
  ["3동 사람들", (reply, _fx, label) => ok(!reply.text.includes("외화"), `${label} 건물 번호는 외화로 묻지 않는다`, reply.text)],
]);
await scene("C 1:1", [
  FIRST,
  ["라멘 2400엔", [`라멘 2,400엔 → 19,809원\n${YEN}\n${PRESS}`, "빠른 답 [19,809원 저장]“라멘 19809원”"], { hits: 1, nlu: "FX_LINE/ok" }],
  ["면세점 화장품 85달러", [`면세점 화장품 85달러 → 113,618원\n💱 1달러(미국) = 1,336.68원 · 12월 24일 기준 환율\n${PRESS}`, "빠른 답 [113,618원 저장]“면세점 화장품 113618원”"]],
  ["면세점 화장품 113618원", "113,618원", { saved: [`${DAY} expense 113618 면세점 화장품`] }],
  ["어제 라멘 1200円 카드", [`어제 라멘 1,200엔 카드 → 9,904원\n${YEN}\n${PRESS}`, "빠른 답 [9,904원 저장]“12/25 라멘 9904원 카드”"]],
  ["12/25 라멘 9904원 카드", "9,904원", { saved: ["2026-12-25 expense 9904 라멘 카드"] }],
  ["커피 3파운드", (reply, _fx, label) => ok(reply.text.startsWith(ASK), `${label} 되묻기`, reply.text)],
], { group: false });
// 외화가 아닌 작은 수는 예전처럼 묻고, 고치는 말의 외화는 고치기의 예전 글이다. 한 번에 저장할 수 있는 금액을 넘거나 받은 돈으로 읽히면 단추를 주지 않는다.
await scene("C 예전 글", [
  FIRST, ["커피 60", "정말 60원이면"], ["수정 01번 금액 $20", "외화 금액은 원화로 바꿔 적어 주세요"], ["요트 999999999달러", [ASK], { hits: 1 }], ["세뱃돈 100달러", [ASK]], ["보너스 300달러", [ASK]],
], { group: false });
await scene("C 여행에서 흔한 말", [
  FIRST, ...[["이자카야 4500엔", "이자카야 37141원"], ["지우개 100엔", "지우개 825원"], ["사원 입장료 300바트", "사원 입장료 11795원"], ["오이 샌드위치 400엔", "오이 샌드위치 3301원"], ["퍼스트클래스 업그레이드 300달러", "퍼스트클래스 업그레이드 401005원"], ["미야지마 페리 200엔", "미야지마 페리 1651원"], ["돼지 마늘구이 1200엔", "돼지 마늘구이 9904원"], ["말고기 회 1800엔", "말고기 회 14856원"], ["항공권 취소 수수료 50달러", "항공권 취소 수수료 66834원"], ["지우펀 땅콩 아이스크림 50대만달러", "지우펀 땅콩 아이스크림 2021원"]].flatMap(([text, sentence], i) => [
    [text, (reply, _fx, label) => eq(reply.buttons.map((b) => b.say || b.label), [sentence], `${label} 단추`), { hits: i ? 0 : 1 }], [sentence, "저장했어요", { saved: [`${DAY} expense ${sentence.match(/(\d+)원$/)[1]} ${sentence.replace(/ \d+원$/, "")}`] }]]),
], { group: false });
// 새 단톡방의 첫 말: 방 가계부를 준비하고(약관 말풍선 그대로) 첫 카드 대신 환산 답. 단추를 누르면 첫 기록이 된다.
await scene("C 새 단톡방", [
  ["라멘 2400엔", (reply, fx, label) => { const shown = draw(reply); ok(JSON.stringify(shown).includes("이용약관에 동의한 것으로"), `${label} 약관 말풍선`, shown.join("|")); eq(shown.at(-1), roomShown("라멘 2,400엔 → 19,809원", YEN, "라멘 19809원")[0], `${label} 끝 말풍선`); eq(fx.db.transactions.filter((row) => row.memo === "라멘").length, 0, `${label} 저장 없음`); }, { hits: 1 }],
  ["라멘 19809원", "19,809원", { saved: [`${DAY} expense 19809 라멘`] }],
]);
// 가계부가 아직 없는 1:1 의 첫 말이면 앞 판처럼 첫 안내를 낸다(환율도 받지 않는다). 첫 기록 뒤부터 환산한다.
await scene("C 새 1:1", [
  ["라멘 2400엔", "‘커피 4500원’처럼 첫 기록을 보내면 바로 시작돼요.", { nlu: "FIRST_CONTACT/clarify" }],
  ["라멘 19809원", "19,809원", { saved: [`${DAY} expense 19809 라멘`] }],
  ["라멘 2400엔", "라멘 2,400엔 → 19,809원", { hits: 1, nlu: "FX_LINE/ok" }],
], { group: false });
// 열린 단계가 먼저다: 고치는 창·예산 단계에서 온 외화 말은 새 기록도 고침도 되지 않는다. 고치는 말·예산 말의 외화는 예전 글이다.
await scene("C 고치기와 예산", [
  FIRST,
  ["수정 01번 금액 20 홍콩달러", (reply, _fx, label) => ok(!/→/.test(reply.text), `${label} 환산하지 않는다`, reply.text)],
  ["수정 01번", "무엇을 바꿀까요?"], ["180 대만달러", "01번 수정은 끝냈어요.\n외화는 ‘라멘 2400엔’처럼"],
  ["예산 $100", "외화 금액은 원화로 바꿔 적어 주세요"], ["예산설정", "어떤 예산을 설정할까요?"], ["전체 월 예산", "전체 월 예산을 얼마로 설정할까요?"], ["100 홍콩달러", ASK], ["$100", ASK], ["250 리라", ASK], ["150 CAD", ASK],
  (fx) => eq(fx.db.accountbook_budgets.filter((row) => row.month === "2026-12").length, 0, "C 예산 단계의 외화는 예산이 되지 않는다"),
], { group: false });

// ── D 환율 받기 ──
await scene("D 하루에 한 번", [
  FIRST,
  ["라멘 2400엔", "19,809원", { hits: 1 }],
  (fx) => { const saved = setting(fx); eq([Object.keys(saved), Object.keys(saved.rates || {}).sort(), saved.rates?.JPY], [["rates"], Object.keys(RATE).sort(), [0.12116, "2026-12-24", globalThis.__AB_QA_FIXED_NOW_MS]], "D 받은 환율을 온 값·기준일·받은 때로 설정 한 줄에 둔다"); },
  () => { eq(server.hits, ['GET https://api.frankfurter.dev/v2/rates?base=KRW&quotes=JPY,USD,EUR,CNY,VND,THB,TWD,HKD,PHP,SGD&date=2026-12-26 {"accept":"application/json"}'], "D 환율 서버에 보내는 것은 통화 이름과 오늘 날짜뿐이다"); server.rate = { ...RATE, JPY: 0.125 }; server.date = "2026-12-25"; },
  wait(10 * HOUR), ["우동 1000엔", "8,254원"],
  () => { globalThis.__AB_KAKAO_FX_RATES_V229188.clear(); }, ["우동 1000엔", "8,254원"], // 다른 Worker: 저장된 줄을 읽는다
  wait(15 * HOUR), ["우동 1000엔", "→ 8,000원", { hits: 1 }], ["우동 1000엔", "12월 25일 기준 환율"],
], { group: false });
await scene("D 받지 못함", [
  FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1, nlu: "FX_LINE/clarify" }], ["라멘 2400엔", [NO_RATE]], // 10분 안에는 다시 받지 않는다
  wait(9 * 60000), ["라멘 2400엔", [NO_RATE]], wait(2 * 60000), () => { server.mode = "ok"; }, ["라멘 2400엔", "19,809원", { hits: 1 }],
], { group: false, mode: "down" });
await scene("D 알 수 없는 답", [FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1 }]], { group: false, mode: "junk" });
await scene("D 답이 없음(1.2초 뒤 포기)", [FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1 }]], { group: false, mode: "hang" });
await scene("D 일부만 옴", [
  FIRST, ["라멘 2400엔", "19,809원", { hits: 1 }], (fx) => eq(Object.keys(kept(fx)).sort(), Object.keys(RATE).filter((code) => code !== "THB").sort(), "D 온 통화만 둔다"),
  // 온 통화는 하루 동안 다시 받지 않고 쓰고, 오지 않은 통화만 환율이 없다고 한다. 그 통화를 물으면 10분에 한 번 다시 받는다.
  ["빵 2400엔", "19,809원"], ["마사지 300바트", [NO_RATE]], ["호텔 $180", "240,603원"],
  wait(11 * 60000), ["빵 1200엔", "9,904원"], ["마사지 300바트", [NO_RATE], { hits: 1 }], ["마사지 300바트", [NO_RATE]], wait(11 * 60000), () => { server.mode = "ok"; }, ["마사지 300바트", "11,795원", { hits: 1 }], ["빵 1300엔", "10,730원"], (fx) => eq(Object.keys(kept(fx)).length, 10, "D 빠졌던 통화가 줄에 더해진다"),
], { group: false, mode: "part" });
await scene("D 이상한 값", [
  () => { server.rate = { ...RATE, JPY: 0.0012116 }; }, FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1 }], ["호텔 $180", "240,603원"],
  (fx) => eq([kept(fx).JPY, Object.keys(kept(fx)).length], [undefined, 9], "D 터무니없는 값은 두지 않는다"),
], { group: false });
const ago = (days) => globalThis.__AB_QA_FIXED_NOW_MS - days * 24 * HOUR, dayAgo = (days) => new Date(ago(days)).toISOString().slice(0, 10);
const putRates = (rates) => (fx) => putSetting(fx, KEY, JSON.stringify({ rates: typeof rates === "function" ? rates() : rates }));
const saveLine = (days, rate = 0.125) => putRates(() => Object.fromEntries(Object.keys(RATE).map((code) => [code, [code === "JPY" ? rate : RATE[code], dayAgo(days), ago(days)]])));
await scene("D 저장된 줄이 새것이면 받지 않는다", [FIRST, saveLine(0.5), ["라멘 2400엔", "→ 19,200원"]], { group: false, mode: "down" });
await scene("D 이레 안의 값", [FIRST, saveLine(6), ["라멘 2400엔", "→ 19,200원", { hits: 1 }]], { group: false, mode: "down" });
await scene("D 이레를 넘긴 값", [FIRST, saveLine(9), ["라멘 2400엔", [NO_RATE], { hits: 1 }]], { group: false, mode: "down" });
await scene("D 저장된 줄이 깨졌거나 이상함", [FIRST, (fx) => putSetting(fx, KEY, "{깨짐"), ["라멘 2400엔", "19,809원", { hits: 1 }]], { group: false });
// 받은 때가 새것이어도 이 통화의 쓸 값이 없으면 다시 받아 고친다(받지 못하면 쓰지 않는다).
await scene("D 저장된 값이 터무니없음", [FIRST, saveLine(0.5, 0.0125), ["라멘 2400엔", "19,809원", { hits: 1 }], (fx) => eq(kept(fx).JPY?.slice(0, 2), [0.12116, "2026-12-24"], "D 이상한 값은 새 값으로 바뀐다"), ["빵 2400엔", "19,809원"]], { group: false });
await scene("D 저장된 값이 터무니없고 받지도 못함", [FIRST, saveLine(0.5, 0.0125), ["라멘 2400엔", [NO_RATE], { hits: 1 }], ["라멘 2400엔", [NO_RATE]], ["마사지 300바트", "→ 11,795원"]], { group: false, mode: "down" });
for (const [name, rates] of [["빈 줄", {}], ["없음", null], ["목록", []], ["받은 때가 없음", { JPY: [0.125, "2026-12-25"] }], ["받은 때가 글자", { JPY: [0.125, "2026-12-25", "어제"] }], ["받은 때가 앞날", () => ({ JPY: [0.125, "2026-12-25", ago(-1)] })], ["기준일이 앞날", () => ({ JPY: [0.125, "2026-12-27", ago(0)] })], ["값이 글자", () => ({ JPY: ["0.125", "2026-12-25", ago(0)] })]]) await scene(`D 저장된 줄이 상함(${name})`, [FIRST, putRates(rates), ["라멘 2400엔", "19,809원", { hits: 1 }]], { group: false });
// 통화마다 기준일이 늦은 값이 이긴다(같으면 늦게 받은 값). 새로 받은 답이 더 오래됐거나 쓸 수 없으면 있던 값을 쓴다.
await scene("D 더 오래된 답", [FIRST, putRates(() => ({ JPY: [0.1, "2026-12-25", ago(1.1)] })), ["우동 1000엔", "→ 10,000원", { hits: 1 }], ["우동 1000엔", "12월 25일 기준 환율"], ["호텔 $180", "240,603원"], (fx) => eq([kept(fx).JPY, kept(fx).USD?.[1]], [[0.1, "2026-12-25", ago(0)], "2026-12-24"], "D 더 새것인 값은 그대로 두고 나머지만 바꾼다")], { group: false });
await scene("D 앞날 답과 쓸 수 있는 옛 값", [() => { server.date = "2026-12-27"; server.blind = true; }, FIRST, putRates(() => ({ JPY: [0.1, "2026-12-25", ago(1.1)] })), ["우동 1000엔", "→ 10,000원", { hits: 1 }], ["우동 1000엔", "→ 10,000원"], (fx) => eq(Object.keys(kept(fx)), ["JPY"], "D 쓸 수 없는 답은 줄을 바꾸지 않는다"), wait(11 * 60000), ["우동 1000엔", "→ 10,000원", { hits: 1 }]], { group: false });
await scene("D 같은 기준일의 새 값", [() => { server.mode = "yen"; server.rate = { ...RATE, JPY: 0.125 }; }, FIRST, putRates(() => ({ JPY: [0.1, "2026-12-24", ago(1.1)] })), ["우동 1000엔", "→ 8,000원", { hits: 1 }], ["빵 1000엔", "→ 8,000원"], wait(11 * 60000), ["떡 1000엔", "→ 8,000원"], (fx) => { putRates({ JPY: [0.1, "2026-12-24", ago(0.9)] })(fx); globalThis.__AB_KAKAO_FX_RATES_V229188.set("rates", { JPY: [0.125, "2026-12-24", ago(1.2)] }); }, ["초밥 1000엔", "→ 10,000원"]], { group: false });
await scene("D 같은 기준일이면 늦게 받은 값", [() => { server.mode = "down"; }, FIRST, putRates(() => ({ JPY: [0.1, "2026-12-24", ago(3)] })), () => { globalThis.__AB_KAKAO_FX_RATES_V229188.set("rates", { JPY: [0.125, "2026-12-24", ago(2)] }); }, ["우동 1000엔", "→ 8,000원", { hits: 1 }], ["빵 1000엔", "→ 8,000원"]], { group: false });
await scene("D 값의 위아래 끝", [() => { server.rate = { ...RATE, JPY: 0.3 }; }, FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1 }], wait(11 * 60000), () => { server.rate = { ...RATE, JPY: 0.05 }; }, ["라멘 2400엔", [NO_RATE], { hits: 1 }]], { group: false });
await scene("D 남은 시간이 모자람", [FIRST, ["라멘 2400엔", [NO_RATE]]], { group: false, env: { KAKAO_RESPONSE_BUDGET_MS: "650" } });
await scene("D 한 통화만 옴", [() => { server.mode = "yen"; }, FIRST, putRates({}), ["라멘 2400엔", "19,809원", { hits: 1 }], ["마사지 300바트", [NO_RATE]], wait(11 * 60000), ["라멘 1200엔", "9,904원"], ["마사지 300바트", [NO_RATE], { hits: 1 }], () => { server.mode = "ok"; }, wait(11 * 60000), ["마사지 300바트", "11,795원", { hits: 1 }]], { group: false });
await scene("D 다른 Worker 가 받아 둔 값", [FIRST, ["라멘 2400엔", "19,809원", { hits: 1 }], wait(25 * HOUR), (fx) => putRates(() => ({ ...kept(fx), JPY: [0.1, "2026-12-26", ago(0)] }))(fx), ["우동 1000엔", "→ 10,000원"], ["마사지 300바트", "11,795원", { hits: 1 }], ["우동 1000엔", "→ 10,000원"], (fx) => eq(kept(fx).JPY?.slice(0, 2), [0.1, "2026-12-26"], "D 더 새것인 엔은 덮지 않는다")], { group: false });
// 환율 서버의 이상한 답: 앞날의 기준일·한 통화에 다른 값 둘·글자로 적은 수·달력에 없는 날은 쓰지 않는다. 같은 값이 두 번 온 것은 괜찮다.
const YEN_ROW = { date: "2026-12-24", base: "KRW", quote: "JPY", rate: 0.12116 };
await scene("D 앞날의 기준일", [() => { server.date = "2026-12-27"; server.blind = true; }, FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1 }], ["라멘 2400엔", [NO_RATE]], wait(15 * HOUR), ["라멘 2400엔", "12월 27일 기준 환율", { hits: 1 }]], { group: false });
for (const [name, patch, want] of [["다른 값 둘", [{ ...YEN_ROW, rate: 0.08 }], [NO_RATE]], ["같은 값 둘", [YEN_ROW], "19,809원"], ["바탕 통화가 다른 줄", [{ ...YEN_ROW, base: "USD", rate: 0.08 }], "19,809원"]]) await scene(`D ${name}`, [() => { server.extra = patch; }, FIRST, ["라멘 2400엔", want, { hits: 1 }], ["호텔 $180", "240,603원"]], { group: false });
for (const [name, change] of [["글자로 적은 수", { rate: "0.12116" }], ["달력에 없는 날", { date: "2026-02-31" }], ["날짜가 아닌 글", { date: "어제" }], ["0", { rate: 0 }]]) await scene(`D ${name}`, [() => { server.swap = change; }, FIRST, ["라멘 2400엔", [NO_RATE], { hits: 1 }], ["호텔 $180", "240,603원"]], { group: false });
await scene("D 설정을 읽지도 쓰지도 못함", [
  FIRST, ["라멘 2400엔", "19,809원", { hits: 1, hook: ({ url }) => /accountbook_settings/.test(url.pathname) && decodeURIComponent(url.search).includes(KEY) ? failure() : null }],
], { group: false });

// ── E 끄는 변수 ──
await scene("E 끔(단톡방)", [
  FIRST,
  ["라멘 2400엔", (reply, _fx, label) => ok(!/→|💱|한 건씩 보내/.test(reply.text) && !reply.text.includes("저장했어요"), `${label} 앞 판의 답`, reply.text)],
  ["딤섬 150 홍콩달러", (reply, _fx, label) => ok(!/→|💱|한 건씩 보내/.test(reply.text) && !reply.text.includes("저장했어요"), `${label} 앞 판의 답(저장하지 않는 것은 그대로)`, reply.text)],
  ["커피 $3", "외화 금액은 원화로 바꿔 적어 주세요"],
], { env: { KAKAO_FX_DISABLED: "1" } });

// ── B 나라 이름·낱말·영문 코드가 붙은 돈 ──
const FOREIGN = ["우육면 180 대만달러", "우육면 180 대만 달러", "딤섬 150 홍콩달러", "커피 500 캐나다달러", "커피 5 호주달러", "칠리크랩 95 싱가포르달러", "키위 12 뉴질랜드달러", "호텔 180 미국달러", "쌀국수 50000 베트남동", "망고 250 필리핀페소", "마사지 300 태국바트", "훠궈 120 중국위안", "케밥 250 리라", "치즈 30 프랑", "굴라시 4500 포린트", "맥주 60 코루나", "연어 120 크로네", "미트볼 90 크로나", "만두 45 즈워티", "보르시 700 루블", "샤와르마 35 디르함", "아목 20000 리엘", "양고기 30000 투그릭", "나시고렝 50000 루피아", "국수 25 링깃", "커리 400 루피", "우육면 180 TWD", "딤섬 150 HKD", "마사지 300 THB", "쌀국수 50000 VND", "칠리크랩 95 SGD", "커피 5 AUD", "커피 500 CAD", "나시고렝 50000 IDR", "망고 250 PHP", "치즈 30 CHF", "국수 25 MYR"];
const WON = [["프랑스 와인 30000", 30000], ["리라초 3000", 3000], ["CAD 교재 30000원", 30000], ["5000 PHP 책", 5000], ["30000 CAD 도면 출력", 30000], ["31000 CAD 파일 변환", 31000], ["50000 PHP 유지보수", 50000], ["6000 CAD 작업", 6000], ["7000 PHP 외주", 7000], ["미술용품 25000 리라 색연필", 25000], ["홍콩 달러샵 5000", 5000], ["대만 카스테라 8000", 8000], ["호주산 소고기 32000", 32000], ["태국 마사지 45000원", 45000], ["운동화 89000", 89000], ["102동 관리비 187000", 187000], ["PHP책 30000원", 30000], ["크로나 게임 12000", 12000], ["미국달러샵 3000원", 3000]];
for (const text of FOREIGN) ok(foreignCurrencyAmountIn(text, { words: true }), `B 외화로 본다: ‘${text}’`);
for (const [text] of WON) ok(!foreignCurrencyAmountIn(text, { words: true }), `B 외화가 아니다: ‘${text}’`);
// 목록을 하나씩: 영문 코드는 수 앞뒤(CAD·PHP 는 수 뒤에서만, 프로그램 이름이 이어지면 아니다), 나라 이름은 통화 낱말이 바로 이어질 때만, 짧은 낱말은 말끝을 바꿔 가며 본다.
const fxWord = (text, want, label) => eq(foreignCurrencyAmountIn(text, { words: true }), want, `B ${label}: ‘${text}’`);
for (const code of ["HKD", "TWD", "NTD", "SGD", "THB", "VND", "IDR", "MYR", "AUD", "NZD", "CHF"]) { fxWord(`딤섬 1500 ${code}`, true, "코드가 수 뒤"); fxWord(`딤섬 1500${code.toLowerCase()} 저녁`, true, "붙여 쓴 소문자 코드"); fxWord(`딤섬 ${code} 1500`, true, "코드가 수 앞"); fxWord(`딤섬 ${code}X 1500`, false, "다른 낱말"); }
for (const code of ["CAD", "PHP"]) { fxWord(`커피 1500 ${code}`, true, "수 뒤"); fxWord(`${code} 1500`, false, "수 앞은 프로그램 이름"); for (const word of ["책", "교재", "강의", "강좌", "학원", "수업", "인강", "스터디", "도면", "출력", "설계", "프로그램", "개발", "자격증", "시험", "작업", "외주", "파일", "변환", "유지보수", "유지 보수", "의뢰", "용역", "과외", "코딩", "서버", "호스팅", "홈페이지", "웹", "사이트", "플러그인", "모듈", "라이선스", "라이센스", "구독", "소프트웨어", "수정", "모델링", "렌더링", "도안", "제도", "인쇄", "제본", "실무", "기초", "입문", "문제집", "특강", "세미나", "튜터", "멘토링", "학습", "공부", "교육", "자료", "템플릿", "디자인", "프리랜서", "알바", "실습", "연습", "강사비", "강습", "수강료", "클래스", "레슨", "함수책", "코드 리뷰", "프레임워크", "라이브러리", "업그레이드", "설치", "뷰어", "서적", "도서", "전자책", "온라인강의", "온라인 강의", "인터넷 강의", "동영상 강좌"]) for (const gap of [" ", "  ", "\t"]) fxWord(`5000${gap}${code} ${word}`, false, "수 뒤라도 프로그램 이름"); }
for (const land of "홍콩|대만|타이완|싱가포르|싱가폴|호주|캐나다|뉴질랜드|미국|베트남|필리핀|태국|중국|일본|유럽|영국|말레이시아|인도네시아|인도|스위스|튀르키예|터키|체코|헝가리|폴란드|노르웨이|스웨덴|덴마크|멕시코|러시아|몽골|캄보디아".split("|")) {
  for (const money of ["달러", "페소", "크로네"]) { fxWord(`간식 1500 ${land}${money}`, true, "나라 이름이 붙은 돈"); fxWord(`간식 1500${land} ${money}`, true, "띄어 쓴 나라 이름"); }
  fxWord(`간식 ${land}달러 1500`, true, "나라 이름이 앞에 온 돈"); fxWord(`${land} 간식 1500`, false, "나라 이름만"); fxWord(`1500 ${land} 간식`, false, "수 뒤의 나라 이름만");
}
for (const money of ["유로", "위안", "엔화", "파운드", "바트"]) { fxWord(`간식 1500 유럽 ${money}`, true, "나라 이름 뒤의 통화"); fxWord(`간식 유럽 ${money} 1500`, true, "나라 이름 뒤의 통화가 앞에"); }
for (const money of ["리라", "프랑", "코루나", "포린트", "크로네", "크로나", "즈워티", "루블", "디르함", "리엘", "투그릭"]) { for (const end of ["", " 저녁", "짜리", "어치", " 결제", "쯤", "정도", "을 냈어", "으로", "이에요"]) fxWord(`간식 1500 ${money}${end}`, true, "짧은 낱말과 말끝"); fxWord(`간식 1500 ${money}팬 모임`, false, "다른 낱말의 앞부분"); }
fxWord("간식 1500 프랑스 빵", false, "프랑스"); fxWord("치즈 1500 프랑", true, "프랑");
for (const item of ["색연필", "연필", "크레용", "크레파스"]) { fxWord(`화방 25000 리라 ${item}`, false, "상표 이름"); fxWord(`화방 25000 리라${item}`, false, "상표 이름"); }
// 실제로 외화로 쓴 말은 뒤에 무엇이 와도(위의 이름만 빼고) 막는다. 빈칸이 여럿이거나 탭이어도 같다.
for (const text of ["택시 500 CAD", "500 CAD 택시", "500 PHP 택시", "5000 PHP 망고", "커피 500 CAD 카드", "커피 150  CAD", "커피 150\tTWD", "커피 150\u00a0USD", "케밥 250 리라 저녁"]) fxWord(text, true, "외화 지출");
fxWord("커피 3000\nCAD 책 12000", false, "다음 줄의 말");
let wonCount = 0;
for (const [way, group] of [["1:1", false], ["단톡방", true]]) for (const off of [false, true]) await scene(`B ${way}${off ? "(끔)" : ""}`, [
  FIRST, ...FOREIGN.map((text, i) => [text, (reply, _fx, label) => ok(!reply.text.includes("저장했어요"), `${label} 저장했다고 하지 않는다`, reply.text), { hits: !off && i === 0 ? 1 : 0 }]),
  (fx) => { wonCount = fx.db.transactions.length; },
  ...(off ? [] : WON.map(([text, amount]) => [text, (reply, fx, label) => eq([fx.db.transactions.length, fx.db.transactions.at(-1).amount], [wonCount += 1, amount], `${label} 원화 기록은 그대로 하나 저장된다`), { any: true }])),
], { group, env: off ? { KAKAO_FX_DISABLED: "1" } : {} });

// 웹 서버도 같은 판정이다: 금액 칸을 손으로 채우지 않은 외화 글은 저장하지 않는다(예전 화면이 보낸 요청).
await withClock(DAY, () => fixture((fx) => quietly(async () => {
  for (const [text, manual, saved, err] of [["우육면 180 대만달러", "0", 0, "foreign_amount_required"], ["케밥 250 리라", "0", 0, "foreign_amount_required"], ["딤섬 150 HKD", "0", 0, "foreign_amount_required"], ["우육면 180 대만달러", "1", 1, ""], ["프랑스 와인 30000", "0", 1, ""]]) {
    const before = fx.db.transactions.length, amount = manual === "1" ? "7276" : text.match(/\d+/)[0];
    const reply = await post(fx, "/admin/transactions", { household_id: "house-home", month: DAY.slice(0, 7), type: "expense", amount, transaction_date: DAY, category: "식비", memo: text, payment_method: "", raw_text: text, return_to: "/app?household_id=house-home&month=" + DAY.slice(0, 7), quick_manual_amount: manual, quick_manual_date: "0", quick_manual_category: "1", quick_manual_payment: "0", quick_manual_type: "0" });
    eq([fx.db.transactions.length - before, new URL(reply.location, BASE).searchParams.get("err") || ""], [saved, err], "B 웹 저장 ‘" + text + "’(손 금액 " + manual + ")");
  }
})));

// ── B 서버가 만든 무작위 값에 든 통화 코드: 확인 번호(16진 열여섯 자리)·초대코드·분류 단추의 표식은 돈이 아니다. 번호를 정해 놓고 본다(무작위로 두면 어쩌다 한 번만 떨어진다) ──
const NOT_MONEY = "외화는 ‘라멘 2400엔’처럼", TOKENS = ["9f8e7d6c5b45cad0", "a1b2c3d4e5120cad", "ffffffffffff5cad", "120cad1234567890", "5cad5cad5cad5cad", "0123456789abcdef"];
const token = (id) => (fx) => { const row = fx.db.accountbook_settings.find((r) => r.key.includes(":separate:")); row.value = JSON.stringify({ ...JSON.parse(row.value), confirmation_id: id }); };
for (const [way, group] of [["1:1", false], ["단톡방", true]]) for (const id of TOKENS) await scene(`B 확인 번호 ${way}`, [
  FIRST, ["별도 구매 추가 생수 910원", "생수", { any: true }], token(id),
  [`별도 구매 조회 ${id}`, (reply, _fx, label) => ok(!reply.text.includes(NOT_MONEY), `${label} 외화 안내가 아니다`, reply.text), { any: true }],
  [`별도 구매 확인 ${id}`, "저장", { saved: [`${DAY} expense 910 생수`] }],
], { group });
const CODES = ["AB7CAD22", "AB7THB22", "TWD7ABCD", "EUR7ABCD", "2USDMNP5", "ABCD5PHP", "ab7cad22"], reaches = (code) => (reply, _fx, label) => ok(reply.text.includes(`초대코드 ${code.toUpperCase()}`), `${label} 초대코드로 닿는다`, reply.text);
await scene("B 초대코드 1:1", [FIRST, ...CODES.flatMap((code) => [`가계부 참여 ${code}`, `참여 ${code}`, `초대코드 ${code}`, `초대코드: ${code}`, `참여코드 ${code}`].map((text) => [text, reaches(code)])), ...CODES.flatMap((code) => [["초대코드로 참여", () => {}, { any: true }], [code, reaches(code), { any: true }]])], { group: false });
await scene("B 초대코드 단톡방", [FIRST, ...CODES.map((code) => [`단톡방 연결 ${code}`, (reply, _fx, label) => ok(!reply.text.includes(NOT_MONEY), `${label} 외화 안내가 아니다`, reply.text)])]);
for (const [way, group] of [["1:1", false], ["단톡방", true]]) await scene(`B 단추의 표식 ${way}`, [FIRST, ...["a5cad9", "7thb00", "eur5ab", "k3x9q0"].map((mark) => [`수정 01번 생수 910원 분류 식비 #${mark}`, "단추의 글과 달라 아무것도 바꾸지 않았어요"])], { group });
// 빼는 것은 그 값뿐이다: 남은 글에 외화가 있거나, 값의 모양이 금액이면 예전처럼 막는다.
await scene("B 값이 아닌 글", [FIRST, ...["별도 구매 추가 생수 50 CAD", "별도 구매 확인 120cad", "세미나 참여 5000THB", "모임 연결 5000 THB", "23456CAD", "THB23456", "택시 20CAD #a5cad9", "수정 01번 금액 5 CAD", "별도 구매 확인 ffffffffffff5cad 50 CAD"].map((text) => [text, (reply, _fx, label) => ok(/외화는 ‘라멘 2400엔’처럼|외화 금액은 원화로/.test(reply.text), `${label} 외화로 막는다`, reply.text)])], { group: false });

// ── F 호출 수: 저장하지 않는 답이라 첫 기록의 저장소 호출 수와 상관없다. 그날 처음 한 번만 설정 읽기 1번이 늘고, 그 뒤에는 늘지 않는다 ──
for (const [way, group] of [["1:1", false], ["단톡방", true]]) {
  const counts = {};
  for (const [name, env, mode] of [["끔", { KAKAO_FX_DISABLED: "1" }, "ok"], ["켬", {}, "ok"]]) await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate(); openSkill(fx); Object.assign(fx.env, env); server.mode = mode; server.date = "2026-12-24"; server.rate = RATE; const stop = listen();
    try { await say(fx, "생수 910원", { room: group }); await say(fx, "도움말", { room: group }); counts[name] = []; for (const text of ["라멘 2400엔", "라멘 2400엔"]) { const reply = await say(fx, text, { room: group }); counts[name].push([reply.before, reply.calls]); } } finally { stop(); resetIsolate(); }
  })));
  eq([counts.켬[0][0] - counts.끔[0][0], counts.켬[1][0] - counts.끔[1][0]], [1, 0], "F " + way + " 답 전 저장소 호출의 차이(처음, 그다음)");
  ok(counts.켬[0][1] - counts.끔[0][1] <= 3 && counts.켬[1][1] === counts.끔[1][1], "F " + way + " 답 뒤까지의 호출", JSON.stringify(counts));
}
finish();
