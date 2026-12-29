// @build:imports-start
import { HTML_HEADERS } from "../runtime/config-readiness.js";
import { htmlResponse } from "../runtime/http.js";
import { AB_SPECULATION_RULES_JSON } from "../assets/icons-manifest.js";
import { kakaoDefaultQuickReplies } from "../kakao/response-builders.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.19: 카카오 로그인 대기 팝업(가계부 팁), 카드사별 사용내역 가져오기 안내, 영수증 사진 등록 제거.
// (V22.9.18: 화면을 실제 브라우저로 띄워 재고 고쳤다 — tools/screen-audit.mjs.)
const APP_VERSION = "V22.9.191-RECORD-MATCH";
const APP_MODE = "asset-dashboard-complete-stability";

const HIDDEN_MEME_PATHS = new Set([
  "/share", "/share/meme", "/share/meme/like", "/share/meme/share", "/share/meme-image",
  "/meme", "/meme-image", "/meme-lab", "/meme-archive", "/meme-rank", "/meme-stats",
  "/meme-card-content", "/meme-card-plan", "/meme-cards", "/meme-content-center", "/meme-library", "/meme-publish-center",
  "/meme-motion-guide", "/nanobanana-prompts", "/meme-animation-guide", "/meme-review-check", "/meme-safety-check", "/meme-policy-check",
  "/meme-share-kit", "/meme-kakao-share-kit", "/meme-share-copy", "/meme-card-catalog.json",
  "/admin/meme/react", "/admin/meme/save", "/admin/meme/delete",
]);
const HIDDEN_CARD_PERFORMANCE_PATHS = new Set(["/card-benefits"]);
const INTERNAL_MEME_OPERATIONS_PATHS = new Set([
  "/meme-card-content", "/meme-card-plan", "/meme-cards", "/meme-content-center", "/meme-library", "/meme-publish-center",
  "/meme-motion-guide", "/nanobanana-prompts", "/meme-animation-guide", "/meme-review-check", "/meme-safety-check", "/meme-policy-check",
  "/meme-share-kit", "/meme-kakao-share-kit", "/meme-share-copy", "/meme-card-catalog.json",
]);

function envFlagEnabled(value, defaultValue = false) {
  const raw = String(value ?? (defaultValue ? "1" : "0")).trim().toLowerCase();
  return ["1", "true", "yes", "on", "enabled"].includes(raw);
}

function incompleteFeatureQaEnabled(env = {}) {
  // 이전 배포에 MEME_CARDS_ENABLED/CARD_PERFORMANCE_ENABLED=1이 남아 있어도
  // 전용 QA 잠금까지 명시적으로 열지 않으면 운영 경로는 계속 404입니다.
  return envFlagEnabled(env.INCOMPLETE_FEATURE_QA_ENABLED, false);
}

function memeCardsEnabled(env = {}) {
  // 미완성 소비 카드/밈 기능은 운영 기본값을 닫습니다. 내부 QA에서 전용 잠금과
  // 기능 플래그를 모두 명시한 경우에만 라우트를 열 수 있습니다.
  return incompleteFeatureQaEnabled(env) && envFlagEnabled(env.MEME_CARDS_ENABLED, false);
}

function cardPerformanceEnabled(env = {}) {
  // 카드 실적·혜택은 조건 데이터 검증이 끝날 때까지 운영 기본값을 닫습니다.
  return incompleteFeatureQaEnabled(env) && envFlagEnabled(env.CARD_PERFORMANCE_ENABLED, false);
}

function premiumBetaEnabled(_env = {}) {
  // V22.7부터 밈·카드실적 QA 잠금 기능을 제외한 스마트 기능은 환경값과
  // 관계없이 무료로 제공합니다. 과거 FREE_FEATURES_ENABLED=0 설정이 남아
  // 있어도 사용자가 다시 유료 안내/차단 화면을 보지 않게 합니다.
  return true;
}

// V22.9.93 Q-5: 없는 주소를 브라우저로 열 때도 이 화면을 쓴다(라우터 마지막). 로그인 전 방문자도 오므로 처음 화면 링크를 같이 둔다.
// V22.9.128 W-2: 휴대폰 폭에서 제목이 낱말 가운데(‘없습니/다.’)에서 꺾이지 않게 낱말 단위로 줄을 바꾼다(word-break:keep-all).
function pageNotFoundResponse() {
  const body = `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex,nofollow"/><title>페이지를 찾을 수 없습니다</title></head><body><main style="max-width:620px;margin:70px auto;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans KR',sans-serif;word-break:keep-all"><h1>페이지를 찾을 수 없습니다.</h1><p style="color:#64748b;line-height:1.65">요청한 페이지가 없거나 현재 사용할 수 없습니다.</p><p><a href="/my" style="display:inline-flex;padding:11px 14px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:900">내 가계부로 이동</a> <a href="/" style="display:inline-flex;padding:11px 14px;border-radius:13px;border:1px solid #cbd5e1;color:#111827;text-decoration:none;font-weight:800">처음 화면</a></p></main></body></html>`;
  return new Response(body, { status: 404, headers: { ...HTML_HEADERS, "x-robots-tag": "noindex, nofollow" } });
}

function hiddenIncompleteFeatureResponse(request, env, url) {
  const path = String(url?.pathname || "");
  if (INTERNAL_MEME_OPERATIONS_PATHS.has(path) && !envFlagEnabled(env.MEME_CONTENT_OPERATIONS_ENABLED, false)) return pageNotFoundResponse();
  if (!memeCardsEnabled(env) && HIDDEN_MEME_PATHS.has(path)) return pageNotFoundResponse();
  if (!cardPerformanceEnabled(env) && HIDDEN_CARD_PERFORMANCE_PATHS.has(path)) return pageNotFoundResponse();
  return null;
}

function normalizeBaseUrl(value = "") {
  const v = String(value || "").trim().replace(/\/+$/, "");
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) return `https://${v}`.replace(/\/+$/, "");
  return v;
}

const DEFAULT_PUBLIC_BASE_URL = "https://malhaebook.com";

function publicBaseUrl(env = {}, url = null) {
  return normalizeBaseUrl(env.PUBLIC_BASE_URL || env.SERVICE_BASE_URL || env.APP_BASE_URL || env.CANONICAL_BASE_URL || DEFAULT_PUBLIC_BASE_URL || url?.origin || "");
}

function currentRequestBaseUrl(url = null) {
  return normalizeBaseUrl(url?.origin || "");
}

// V22.9.177: 카카오톡 채널 ‘말해가계부’ 의 주소는 원본에서 여기 한 곳에만 적는다(validate-v229140-public-examples 가 원본 전체에서 그 주소 글자를 센다).
// 1:1 채팅 주소(공개 웹의 [카카오톡에서 시작하기] — V22.9.140 에 guide-content.js 에 두었던 값을 옮겼다)와 카카오 공식 ‘챗봇 초대하기 링크’(그룹 챗봇 개발 가이드
// ‘플러그인’ 절의 주소 꼴 — 누르면 초대할 단톡방을 고르는 창이 뜬다. 2026-12-18 휴대폰 카카오톡에서 확인)를 여기서 만든다.
// referer 는 어디에 둔 단추인지 적는 표식이다. 확인한 꼴(영문 소문자)만 쓰고 정해 둔 값만 붙인다. 그 값은 채팅방 입장 알림(웹훅)을 카카오에 신청해야
// 우리에게 오고 지금은 오지 않는다 — 카카오가 이 표식으로 무엇을 재 준다고 적지 않는다.
// V22.9.192: 둘러보기(/demo)의 단추 표식 webdemo 를 더했다. 공개 웹의 단추(web…)를 누른 수는 우리 화면이 보내는 신호로 따로 센다(public/invite-clicks-v229192.js).
const KAKAO_CHANNEL_HOME_URL_V229177 = "https://pf.kakao.com/_WpNXX";
const KAKAO_CHANNEL_CHAT_URL_V229177 = `${KAKAO_CHANNEL_HOME_URL_V229177}/chat`;
const KAKAO_CHATBOT_INVITE_LABEL_V229177 = "단톡방에 초대하기";
const KAKAO_CHATBOT_INVITE_REFERERS_V229177 = Object.freeze(["webhome", "webdemo", "webguide", "webgroup", "websettle", "webliving", "chattogether", "chatsettle"]);
function kakaoChatbotInviteUrlV229177(referer = "") {
  const mark = KAKAO_CHATBOT_INVITE_REFERERS_V229177.includes(referer) ? referer : "";
  return `${KAKAO_CHANNEL_HOME_URL_V229177}/chatbot/invite${mark ? `?referer=${mark}` : ""}`;
}

const KAKAO_REPRESENTATIVE_COMMANDS = Object.freeze([
  { order: 1, label: "시작", command: "시작", messageText: "시작", description: "" },
  { order: 2, label: "새 가계부 만들기", command: "새 가계부 만들기", messageText: "새 가계부 만들기", description: "" },
  { order: 3, label: "초대코드로 참여", command: "초대코드로 참여", messageText: "초대코드로 참여", description: "" },
  { order: 4, label: "단톡방 연결", command: "단톡방 연결", messageText: "단톡방 연결", description: "현재 단톡방을 선택한 가계부에 연결해요." },
  { order: 5, label: "기록 방법", command: "기록 방법", messageText: "기록 방법", description: "입력 예시를 확인해요. 거래는 말하듯 바로 입력할 수 있어요." },
  { order: 6, label: "오늘 기록 보기", command: "오늘 기록 보기", messageText: "오늘 기록 보기", description: "" },
  { order: 7, label: "예산 설정", command: "예산 설정", messageText: "예산 설정", description: "" },
  { order: 8, label: "남은 예산", command: "남은 예산", messageText: "남은 예산", description: "" },
  { order: 9, label: "이번 달 요약", command: "이번 달 요약", messageText: "이번 달 요약", description: "" },
  { order: 10, label: "가계부 전환", command: "가계부 전환", messageText: "가계부 전환", description: "앞으로 기록하고 조회할 가계부를 선택해요." },
  { order: 11, label: "웹 가계부 열기", command: "웹 가계부 열기", messageText: "웹 가계부 열기", description: "웹은 나중에 선택적으로 이어 열어 전체 기록과 분석을 확인해요." },
]);

const KAKAO_SECONDARY_COMMANDS = Object.freeze([
  { command: "/도움말", messageText: "도움말", description: "전체 사용법 확인" },
  { command: "/내이름설정", messageText: "내 이름 설정", description: "가계부에서 표시할 지출자 이름 설정" },
  { command: "/수정", messageText: "수정가이드", description: "오늘 기록의 번호로 수정·삭제하는 방법" },
]);

function kakaoRepresentativeCommands() {
  return KAKAO_REPRESENTATIVE_COMMANDS.map((item) => ({ ...item }));
}

function kakaoChatCommandCatalog(origin = "") {
  return [
    ...KAKAO_REPRESENTATIVE_COMMANDS.map((item) => ({ group: item.order <= 2 ? "시작·기록" : item.order <= 7 ? "조회·예산" : "가계부·공유", command: item.command, message_text: item.messageText, description: item.description, representative: true, chat_first: true, order: item.order })),
    ...KAKAO_SECONDARY_COMMANDS.map((item) => ({ group: "추가 명령", command: item.command, message_text: item.messageText, description: item.description, representative: false, chat_first: true })),
    { group: "자연어 기록", command: "점심 12000원 국민카드", message_text: "점심 12000원 국민카드", description: "슬래시 없이 내용·금액·결제수단을 바로 입력", representative: false, chat_first: true },
    { group: "웹", command: `${origin}/my`, message_text: "", description: "상세 분석·전체 거래 관리·내보내기", representative: false, chat_first: false },
  ];
}

function handleKakaoCommandSystemPage(request, env, url) {
  const origin = publicBaseUrl(env, url);
  const rows = kakaoChatCommandCatalog(origin).map((c) => `<tr><td><span class="pill">${escapeHtml(c.group)}</span></td><td><code>${escapeHtml(c.command)}</code>${c.representative ? ` <b>대표</b>` : ""}</td><td>${escapeHtml(c.description)}</td><td>${c.chat_first ? "카톡 응답" : "웹 이동"}</td></tr>`).join("");
  const qrs = kakaoDefaultQuickReplies().map((q) => `<span>${escapeHtml(q.label)} → ${escapeHtml(q.messageText)}</span>`).join("");
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 카카오 명령어 체계</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1080px;margin:0 auto;padding:18px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#f59e0b));color:#fff}.hero p{color:#fff7ed;line-height:1.6}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.box{background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:15px}.box b{display:block;font-size:18px;margin-bottom:6px}table{width:100%;border-collapse:collapse;background:#fff;min-width:820px}td,th{border-bottom:1px solid #e5e7eb;padding:11px;text-align:left;vertical-align:top}.scroll{overflow:auto}.pill,.chips span{display:inline-flex;border-radius:999px;background:#fff7ed;color:#9a3412;border:1px solid #fed7aa;padding:6px 9px;font-weight:1000;font-size:12px}code{background:#111827;color:#fff;border-radius:10px;padding:5px 8px;font-family:inherit;font-weight:900}.chips{display:flex;gap:8px;flex-wrap:wrap}.notice{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:13px;line-height:1.55}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body><main class="wrap"><section class="hero"><h1>카카오톡 안에서 먼저 해결하는 명령어 체계</h1><p>웹 이동은 로그인·상세 설정·분석·백업에만 쓰고, 기록·조회·초대코드·참여·가계부 생성은 가능한 한 카카오톡 메시지로 처리합니다.</p></section><section class="grid"><div class="box"><b>대표 명령어 설명</b><span>필요한 경우만 짧게 사용</span></div><div class="box"><b>단계형 바로연결</b><span>온보딩·설정 과정에서만 사용</span></div><div class="box"><b>폴백</b><span>자유 입력은 모두 /skill로 전달</span></div></section><section class="card"><h2>단계형 바로연결 후보</h2><div class="chips">${qrs}</div></section><section class="card"><h2>명령어 목록</h2><div class="scroll"><table><thead><tr><th>구분</th><th>명령어</th><th>역할</th><th>처리</th></tr></thead><tbody>${rows}</tbody></table></div></section><section class="notice"><b>오픈챗봇 설정 원칙</b><br/>기존 시나리오명과 블록명은 변경하지 않습니다. 대표 명령어의 실행 문장은 현재 연결된 통합 Skill로 전달하고, 단계형 바로연결은 온보딩·설정 흐름에서만 사용합니다.</section></main></body></html>`);
}

function renderSkillGetHealthHtml(env = {}, url = null) {
  const base = publicBaseUrl(env, url);
  const title = escapeHtml(appName(env));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${title} · 카카오 스킬 연결</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:860px;margin:0 auto;padding:18px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.06)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.6}.ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:13px;font-weight:900}.code{background:#0f172a;color:#e5e7eb;border-radius:14px;padding:14px;word-break:break-all}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:13px;background:#111827;color:#fff!important;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}.btn.light{background:#eff6ff;color:#1e3a8a!important}</style></head><body><main class="wrap"><section class="hero"><h1>카카오 스킬 연결 대기중</h1><p>이 주소는 카카오 OpenBuilder가 POST로 호출하는 Skill endpoint입니다. 브라우저에서 직접 열면 이 안내가 보이는 것이 정상입니다.</p></section><section class="card"><div class="ok">Skill URL 준비 완료 · OpenBuilder에는 아래 주소를 입력하세요.</div><p class="code">${escapeHtml(base)}/skill</p><p><a class="btn" href="${escapeHtml(base)}/my">내 가계부</a><a class="btn light" href="${escapeHtml(base)}/privacy">개인정보 안내</a><a class="btn light" href="${escapeHtml(base)}/terms">이용약관</a></p></section></main></body></html>`;
}

function canonicalRedirectResponse(request, env = {}, url = null) {
  try {
    if (!url || !["GET", "HEAD"].includes(String(request?.method || "GET").toUpperCase())) return null;
    if (["/health", "/ops-snapshot.json", "/meme-card-catalog.json"].includes(url.pathname)) return null;
    const targetBase = publicBaseUrl(env, url);
    const currentBase = currentRequestBaseUrl(url);
    if (!targetBase || !currentBase || targetBase === currentBase) return null;
    const currentHost = new URL(currentBase).host;
    const targetHost = new URL(targetBase).host;
    if (!currentHost || !targetHost) return null;
    if (currentHost === targetHost && new URL(currentBase).protocol !== "http:") return null;
    // V22.9.40: www.<정본 호스트>는 CANONICAL_REDIRECT 설정과 무관하게 정본으로 보낸다. 운영 www 가 같은 문서를 200 으로
    // 내보내 한 문서가 두 주소로 색인될 수 있었다. 옛 도메인·workers.dev 같은 다른 호스트는 예전처럼 변수가 "1" 일 때만 옮긴다.
    if (currentHost !== targetHost && currentHost !== `www.${targetHost}` && String(env.CANONICAL_REDIRECT || "").trim() !== "1") return null;
    // V22.9.126 FC-3: 경로를 주소 글자로 이어 붙이면 `//example.org/x` 가 다른 사이트 주소로 읽혀 그곳으로 보냈다.
    // 목적지는 정본 주소에서 시작하고 경로·쿼리만 옮겨 다른 호스트로 나가지 않게 한다.
    const next = new URL(targetBase);
    next.pathname = url.pathname;
    next.search = url.search;
    next.hash = url.hash;
    return new Response(null, { status: 308, headers: { location: next.toString(), "cache-control": "no-store" } });
  } catch (err) {
    return null;
  }
}

function appName(env) {
  return env.APP_NAME || env.BRAND_NAME || "말해가계부";
}

// V22.9.95 R-9: 꼬리말에 대표자와 문의 이메일이 없었다. 대표자는 개인정보 보호책임자이고, 이메일은 개인정보처리방침 7절의 요청 경로와 같다.
// 전화번호는 공개하지 않는다.
const BUSINESS_FOOTER_INFO = Object.freeze({
  service: "말해가계부",
  company: "도담 네트워크",
  representative: "백인남",
  businessNumber: "729-24-02288",
  address: "경기도 평택시 신촌3로 12",
  businessType: "정보통신업",
  businessItem: "응용 소프트웨어 개발 및 공급업",
  email: "admin@malhaebook.com",
});

// V22.9.95 R-9: 개인정보처리방침·이용약관의 개정 시행일이자 가입 동의 기록(consent:<user_id>)의 version 이다. 공고일(POLICY_NOTICE_DATE)은 개정
// 내용을 화면에 올린 날(= V22.9.95 배포일)이다. V22.9.96(E-17 재결정, 사용자 2026-11-02 "개정 공고랑 시행 지금 바로"): 이번 개정은 동의 절차·보호 조치를 더하고
// 처리 내용을 더 자세히 적은, 이용자에게 불리하지 않은 변경이라 시행일 = 공고일(알린 날부터 적용). 검사는 시행일이 공고일과 같거나 + 7일인지 본다. 날짜는 이 두 줄만 바꾼다.
// V22.9.104 L-5·L-6(사용자 2026-11-06 "14세 문구 빼고 PR 올려줘"): 만 14세 미만 이용(방침 9절·약관 2절)과 6절 쿠키 목록을 고친 개정도 이용자에게
// 불리하지 않은 변경이라 공고일 = 시행일 = 배포일이다. 배포가 다른 날로 넘어가면 두 줄을 그날로 바꾼다(동의 기록 version 도 따라간다. 읽는 곳은 기록 유무만 본다).
// V22.9.114(사용자 2026-11-09 "팝업을 없애고 안내 띠로 바꿔줘", 앱 심사 담당자 요청): 카카오 로그인·홈의 이용약관 동의 체크 칸을 안내 줄로 바꾸고 약관 2절·방침 6절
// 쿠키 설명·12절을 그에 맞춘 개정. 처리 항목·목적이 그대로라 불리하지 않은 변경 → 공고일 = 시행일 = 배포일. 배포가 다른 날로 넘어가면 두 줄을 그날로 바꾼다.
// V22.9.118(2026-11-12 전체 점검 P-1·P-3): 약관 3절(단톡방 가계부가 준비되는 호출을 처음 한 사람이 소유자, 부르기만 해도 구성원(어느 가계부를 쓸지 정하는 명령·일부 안내 명령 제외), 소유자 양도)·4절(한 건 삭제는 바로 + 되살리기,
// 가계부 영구 삭제는 본인 확인)·방침 1절(단톡방 연결키)·12절을 V22.9.115 동작에 맞추고, 챗봇 첫 사용 답에 약관 안내를 더한 개정. 처리 항목·목적이 그대로라 불리하지 않은
// 변경 → 공고일 = 시행일 = 배포일(2026-11-13 예정). 배포가 다른 날로 넘어가면 두 줄을 그날로 바꾼다.
const POLICY_NOTICE_DATE = "2026-11-13";
const POLICY_REVISION_DATE = "2026-11-13";
// V22.9.118 독립 검토: 이 개정과 함께 고친 안내 쪽의 수정일(화면·구조화 데이터·사이트맵)은 개정 공고일과 같은 날이다. 그 뒤 판에서 글을 고친 쪽은 아래 상수로 옮겨 가
// 지금 이 상수를 쓰는 쪽은 /how-it-works 하나다(V22.9.173). 날짜를 쪽마다 따로 적지 않고 이 상수를 쓴다 — 배포일이 바뀌면 위 두 줄만 고친다. 다음 개정에서 약관·방침 날짜만 바꾸고
// 이 쪽들은 그대로 둘 때는 이 줄을 그 전 날짜 글자로 고정한다(쪽 수정일이 내용 변경 없이 따라 바뀌지 않게).
const PUBLIC_COPY_REVISION_DATE = POLICY_NOTICE_DATE;
// V22.9.126: /kakao-guide 의 ‘잘 읽히는 문장과 다시 묻는 말’ 표를 실제 동작에 맞춰 고친 날이다(날짜가 다른 기록 여러 줄은 저장하지 않고 다시 묻는다 · 카드 승인 문자 한 줄, V122:K-7).
// 이 쪽만 바뀌었으므로 위 상수와 따로 둔다. 글을 고친 날을 적는 값이라 배포일에 맞춰 바꾸지 않는다(앞날 날짜만 아니면 된다).
// 쪽 수정일은 본문·예제가 바뀐 글에만 올린다(V22.9.140 규칙 — 낱말만 바뀐 글은 그대로).
// V22.9.150: 홈을 새로 짜 실제 화면 사진 네 장과 /demo 의 홈 미리보기를 바꾼 날. 사진을 싣는 공개 화면 세 곳(첫 화면·/kakao-guide·/demo)의 수정일이다.
// 사진을 싣는 /group-accountbook 은 V22.9.173 에 글을 더해 아래 SETTLED_GUIDE_DATE_V229173, 처리방침(/privacy)은 SUPPORT_REWARDS_REMOVED_DATE_V229173 이다.
const REAL_SCREENS_SHOT_DATE_V229150 = "2026-12-01";
// V22.9.192: /kakao-guide 에 ‘단톡방에 넣는 두 가지 길’ 절을, /cookies 의 ‘방문 측정’ 에 초대 단추를 누른 수를 센다는 문단을 더한 날 = 두 쪽의 수정일이다.
const ROOM_DOOR_GUIDE_DATE_V229192 = "2026-12-29";
// V22.9.146: /kakao-guide 는 실제 화면 사진 절을 더하고 표 위 문단·표 이름의 ‘가상’ 을 고쳤다(그때 수정일 = 위 사진 날짜, 그 앞 = 2026-11-16, V22.9.126).
const KAKAO_GUIDE_COPY_REVISION_DATE = ROOM_DOOR_GUIDE_DATE_V229192;
// V22.9.192: 웹 정산·총무 정산의 ‘공유 문구’ 맨 끝에 붙는 한 줄. 단톡방에 붙여 넣은 글을 본 사람이 어디서 만든 정산인지 알게 한다. 복사하기 전에 화면에 그대로 보인다.
const SETTLEMENT_COPY_SIGNATURE_V229192 = "말해가계부 · malhaebook.com";
// V22.9.146 애드센스 B5(사용자 2026-11-25 결정 6 = 예): 처리방침 2절 이용 목적에 ‘개인을 알아볼 수 없게 집계한 이용 통계를 서비스 안내 글에
// 공개’ 를 더하는 개정의 시행일. 이용 목적이 늘어나는 변경이라 12절에 따라 시행 30일 전부터 알린다. 화면에는 공고일을 적지 않는다(배포일이
// 밀려도 틀린 날짜가 남지 않게) — 이 판을 2026-12-04 까지 운영에 올리면 시행일 0시까지 만 30일이 넘는다(12-05 낮에 올리면 모자란다)(검사가 CHANGELOG 머리 줄 날짜와 대조하고, 업로드 대조 때
// 그날 날짜도 본다). 시행 전에는 /privacy 머리 아래에 알림 상자를 둔다. 가입 동의 기록의 version(POLICY_REVISION_DATE)은 그대로다(읽는 곳은
// 기록 유무만 본다) — 시행 뒤 판에서 위 공고·시행 상수로 합친다.
const POLICY_PURPOSE_REVISION_DATE_V229146 = "2027-01-04";
// V22.9.173: 후원 보상(배지·포인트 색·공개 명단)을 없애며 /support 와 /privacy(6절 후원 줄·쿠키 목록·12절)를 고친 날 = 두 쪽의 수정일이다.
// 글을 고친 날을 적는 값이라 배포일에 맞춰 바꾸지 않는다(앞날 날짜만 아니면 된다).
const SUPPORT_REWARDS_REMOVED_DATE_V229173 = "2026-12-16";
// V22.9.173: 정산 완료 표시와 지출자 한꺼번에 바꾸기 안내를 더한 날 = /group-accountbook(‘모임 총무로 쓰기’)과 /faq(문항 둘)의 수정일이다.
const SETTLED_GUIDE_DATE_V229173 = "2026-12-16";
// V22.9.184: 소비 분석의 월급날 기준 보기가 생겨 /payday-budget-cycle 의 ‘말해가계부에서는’ 을, 같은 날 /budget-ratio-guide 의 다음 달 예산 안내를 고친 날 = 두 글의 수정일이다. 두 글이 첫 화면의 ‘처음이라면 이 글부터’ 와
// 글 목록에 있어 첫 화면(/)과 /articles 의 수정일도 이 날이 된다(content-pages.js — 목록의 글보다 이르지 않게 올린다).
const PAYDAY_GUIDE_DATE_V229184 = "2026-12-24";

// "2026-07-13" → "2026년 7월 13일"(방침 머리의 시행·공고·개정일 표기).
function policyDateLabel(ymd = POLICY_REVISION_DATE) {
  const [y, m, d] = String(ymd || "").split("-").map((part) => Number(part));
  return y && m && d ? `${y}년 ${m}월 ${d}일` : String(ymd || "");
}

function businessFooterText(value = "") {
  return escapeHtml(String(value || "").trim());
}

function renderBusinessInfoFooter() {
  const info = BUSINESS_FOOTER_INFO;
  return `<style>
  .abBusinessFooter{margin:18px 0 0;padding:12px 0 2px;border-top:1px solid #e5e7eb;color:#596579;font-size:12px;line-height:1.45;letter-spacing:-.015em}
  .abBusinessFooterInner{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px}
  .abBusinessFooterTitle{font-weight:400;color:#334155;white-space:nowrap}
  .abBusinessFooterItem{display:inline-flex;gap:4px;align-items:baseline;min-width:0}
  .abBusinessFooterItem b{color:#475467;font-weight:700;white-space:nowrap}
  .abBusinessFooterItem a{display:inline-block;margin:-14px 0;padding:14px 0;color:inherit;text-decoration:underline;overflow-wrap:anywhere}
  @media(max-width:700px){.abBusinessFooterInner{gap:4px 12px}.abBusinessFooterTitle{flex-basis:100%}.abBusinessFooterItem{font-size:12px}}
  </style><footer class="abBusinessFooter" aria-label="사업자 정보"><div class="abBusinessFooterInner">
    <span class="abBusinessFooterTitle">사업자 정보</span>
    <span class="abBusinessFooterItem"><b>상호</b>${businessFooterText(info.company)}</span>
    <span class="abBusinessFooterItem"><b>대표</b>${businessFooterText(info.representative)}</span>
    <span class="abBusinessFooterItem"><b>등록번호</b>${businessFooterText(info.businessNumber)}</span>
    <span class="abBusinessFooterItem"><b>소재지</b>${businessFooterText(info.address)}</span>
    <span class="abBusinessFooterItem"><b>업태</b>${businessFooterText(info.businessType)}</span>
    <span class="abBusinessFooterItem"><b>종목</b>${businessFooterText(info.businessItem)}</span>
    <span class="abBusinessFooterItem"><b>서비스</b>${businessFooterText(info.service)}</span>
    <span class="abBusinessFooterItem"><b>문의</b><a href="mailto:${businessFooterText(info.email)}">${businessFooterText(info.email)}</a></span>
  </div></footer>`;
}

function publicSupportEmail(env = {}) {
  const value = String(env.PUBLIC_SUPPORT_EMAIL || env.SUPPORT_EMAIL || "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : "";
}

const DEFAULT_ADSENSE_PUBLISHER_ID = "ca-pub-3546469870344416";

function adsensePublisherId(_env = {}) {
  // The review owner is intentionally pinned. Existing production variables may
  // contain a previous publisher and must not override this reviewed identity.
  return DEFAULT_ADSENSE_PUBLISHER_ID;
}

function adsensePublisherIdForTxt(env = {}) {
  return adsensePublisherId(env).replace(/^ca-/, "");
}

function publicAdsenseHead(env = {}) {
  const client = adsensePublisherId(env);
  if (!client) return "";
  // AdSense review mode is ownership-only. Ad runtime, slots, and ad cookies
  // remain disabled until a later, separately reviewed release enables them.
  // V22.9.40 (B): 그 "나중 판"이 아래 광고 게이트다. 운영 변수를 바꾸기 전(기본값)에는 이 소유권
  // 메타만 나가고, 게이트 함수는 빈 문자열이나 받은 헤더를 그대로 돌려준다.
  return `<meta name="google-adsense-account" content="${escapeHtml(client)}"/>`;
}

// V22.9.40 (B) 광고 게이트. 아래 adsMode 부터 adsHeaders 까지가 한 블록이다. 광고 런타임 주소, 슬롯
// 마크업, 광고 쿠키 고지 문구는 이 블록 안에만 둔다(validate-adsense-v2-v22817 이 블록 밖 소스 전체에
// 광고 호스트가 없는지 본다). 기본값(심사 모드)의 HTML 과 헤더는 게이트가 생기기 전과 바이트 단위로 같다.
function adsMode(env = {}) {
  // 운영 변수 ADS_MODE 는 이 함수에서만 읽는다. 정확히 "live" 일 때만 live(Google AdSense)이고, 값이 없거나
  // "LIVE"·"on"·"1"·"review"·앞뒤 공백이 붙은 값이면 모두 review 다.
  // V22.9.92: 정확히 "adfit" 이면 adfit(카카오 애드핏)이다("ADFIT"·"Adfit"·공백 붙은 값은 review). 애드핏을 따로 변수(예: 광고 네트워크
  // 이름)로 두지 않고 ADS_MODE 의 새 값으로 둔 것은 되돌리기 때문이다. 이 판 전의 판은 "adfit" 을 모르는 값으로 읽어 review(광고 없음)로
  // 돌아간다. live 에 네트워크 변수를 더하는 방식이면 옛 판이 live 를 AdSense 로 읽어 Google 로더를 싣는다.
  const value = env?.ADS_MODE;
  return value === "live" ? "live" : value === "adfit" ? "adfit" : "review";
}

// V22.9.108(사용자 결정 2026-11-07): 광고 허용 화면 = 로그인 없이 읽는 공개 정본 53쪽(안내 12 + 생활비 글 40 + 글 목록 1).
// V22.9.142: 생활비 글 9편을 합쳐 44쪽(안내 12 + 생활비 글 31 + 글 목록 1).
// V22.9.145: 카카오톡 문장 사전을 더해 45쪽(안내 13 + 생활비 글 31 + 글 목록 1).
// V22.9.147: 모임 정산 계산기를 더해 46쪽(안내 14 + 생활비 글 31 + 글 목록 1). 광고 자리는 글(article) 뒤라 계산기 입력칸과 떨어져 있다.
// 정책·신원 6쪽(/about·/contact·/privacy·/terms·/cookies·/site-map)과 후원 안내(/support), 계산표 자산, 로그인 뒤 화면은 넣지 않는다.
// V22.9.106 은 심사 준비로 대표 글 6편만 뒀고, 승인 뒤 나머지 글에 광고가 없는 것을 사용자가 넓히기로 했다(추적표 V107:D-11).
const AD_PAGE_KEYS = Object.freeze([
  "/", "/service-guide", "/how-it-works", "/kakao-guide", "/budget-guide",
  "/group-accountbook", "/security", "/faq", "/guides", "/demo", "/report-guide", "/import-guide",
  // V22.9.145 B3: 카카오톡 문장 사전.
  "/kakao-sentences",
  // V22.9.147: 모임 정산 계산기.
  "/group-settlement",
  // 생활비 가이드 글 12편(V22.9.40).
  "/budget-ratio-guide", "/fixed-cost-checklist", "/subscription-cleanup",
  "/card-spending-threshold", "/shared-living-cost-rules", "/accountbook-habit",
  "/payday-budget-cycle", "/expense-category-rules", "/emergency-fund-basics",
  "/weekly-report-reading", "/family-roles-accountbook", "/cash-flow-table",
  // 글 목록 허브와 생활비 가이드 글 20편(V22.9.74).
  "/articles", "/household-spending-statistics", "/single-household-living-cost", "/food-cost-benchmark",
  "/card-income-deduction-basics",
  "/year-end-tax-expense-check", "/rent-tax-credit-records", "/apartment-maintenance-fee",
  "/mobile-plan-cost-review", "/sinking-fund-annual-expenses", "/debt-repayment-order",
  "/savings-rate-tracking", "/first-job-budget", "/car-ownership-cost", "/childcare-cost-planning",
  "/couple-account-structure", "/roommate-shared-ledger", "/monthly-closing-routine", "/expense-review-questions",
  // 연말정산·절세 글 8편(V22.9.97) — V22.9.142 에 연금 글 한 편만 남았다(나머지 7편은 합친 글로 308).
  "/pension-savings-irp-tax-credit",
]);

function adsSlotId(env = {}) {
  // 선택 변수 ADS_SLOT_CONTENT 도 이 함수에서만 읽는다. 문자열 숫자 8~12자리만 쓰고, 그 밖의 값은
  // 없는 것으로 본다. 검증하지 않은 값을 HTML 에 옮기지 않는다.
  const value = env?.ADS_SLOT_CONTENT;
  return typeof value === "string" && /^[0-9]{8,12}$/.test(value) ? value : "";
}

// V22.9.92: 애드핏 광고 단위. 애드핏이 발급한 광고단위 ID(ADFIT_UNIT_CONTENT, DAN- 뒤 영문·숫자)와 그 단위의 크기(ADFIT_UNIT_SIZE,
// 가로x세로)를 이 함수에서만 읽는다. 공식 SDK 안내(https://github.com/adfit/adfit-web-sdk)는 발급 코드의 광고단위 정보를 고쳐 설치하지
// 말라고 하므로 크기도 대시보드에서 만든 값 그대로 받는다. 휴대폰 폭(360px)에 들어가는 배너 크기만 받는다 — 728x90 같은 PC 크기는
// 휴대폰에서 넘친다. 둘 중 하나라도 맞지 않으면 광고 단위가 없는 것이고, 그러면 애드핏은 어느 화면에도 광고·CSP 확장을 붙이지 않는다.
const ADFIT_UNIT_SIZES = Object.freeze(["320x50", "320x100", "300x250", "250x250"]);

function adfitUnit(env = {}) {
  const id = env?.ADFIT_UNIT_CONTENT;
  const size = env?.ADFIT_UNIT_SIZE;
  if (typeof id !== "string" || !/^DAN-[A-Za-z0-9]{6,32}$/.test(id)) return null;
  if (typeof size !== "string" || !ADFIT_UNIT_SIZES.includes(size)) return null;
  const [width, height] = size.split("x");
  return { id, width, height };
}

// V22.9.92: /ready 에 보이는 애드핏 광고 단위 상태 — 애드핏일 때만 "ok"·"missing", 아니면 "". 광고 단위 ID 는 내보이지 않는다.
function adfitUnitStatus(env = {}) {
  if (adsMode(env) !== "adfit") return "";
  return adfitUnit(env) ? "ok" : "missing";
}

function adsPageLive(env = {}, pageKey = "") {
  const mode = adsMode(env);
  if (mode === "review" || !AD_PAGE_KEYS.includes(pageKey)) return false;
  // V22.9.92: 애드핏은 로그인한 사람만 보는 화면에 광고를 둘 수 없다(애드핏 운영정책 5.2 "허용된 방문자(예: 멤버십 로그인 등)만
  // 조회/열람이 가능한 경우"). 그래서 누구나 여는 공개 정본 문서(PUBLIC_CONTENT_PATHS)에만 둔다. 로그인 뒤 읽는 화면 5개
  // 로그인 뒤 화면은 두 네트워크 모두 제외한다. 광고 단위가 없으면 어디에도 두지 않는다.
  if (mode === "adfit") return PUBLIC_CONTENT_PATHS.includes(pageKey) && !!adfitUnit(env);
  return mode === "live" && !!adsSlotId(env);
}

// 광고 자리는 광고가 늦게 와도 화면이 밀리지 않게 높이를 먼저 잡는다. 주변 버튼·링크와 16px 넘게
// 띄우고(공통 셸의 카드 여백 12px!important 보다 앞서도록 선택자를 높였다), 인쇄에서는 뺀다.
const ADS_SLOT_CSS = `.adSlot{display:block;min-height:120px;margin:24px 0;padding:12px 16px 16px;background:var(--ab12-surface,#fff);border:1px solid var(--ab12-line,#e5e9f0);border-radius:var(--ab12-radius,20px)}.adSlot[hidden],.adSlot:has(ins[data-ad-status="unfilled"]){display:none!important}.adSlot::before{content:"광고";content:"광고"/"";display:block;margin:0 0 8px;color:var(--ab12-muted,#667085);font-size:12px;font-weight:700;line-height:1.4}html body .adSlot.adSlot.adSlot{margin-top:24px!important;margin-bottom:24px!important}@media print{.adSlot{display:none!important}}`;

// V22.9.92: 애드핏 SDK 주소(공식 SDK 안내의 설치 코드). 광고 자리 바로 뒤에 한 번 싣는다.
const ADFIT_SDK_URL = "https://t1.kakaocdn.net/kas/static/ba.min.js";

// V22.9.92 (병합 전 검토): 애드핏 광고는 단위 폭(320·300·250px)보다 좁아지지 않는다. 공개 화면 좌우 여백 18px 과 자리 안쪽
// 여백 16px 을 빼면 360px 휴대폰에서도 320px 광고가 자리 밖으로 넘쳤다. 그래서 애드핏 자리는 좌우 안쪽 여백을 없애고, 화면 폭이
// 단위 폭 + 37px 이하이면 자리를 화면 양 끝까지 넓힌다(좌우 테두리·모서리는 뺀다). 단위 폭보다 좁은 화면(320px 단위면 320px
// 미만)은 맞출 수 없다 — DEPLOYMENT_MATRIX V22.9.92 절.
function adfitSlotCss(unit) {
  return `html body .adSlot.adfitSlot.adfitSlot{padding-left:0;padding-right:0;text-align:center}@media (max-width:${Number(unit.width) + 37}px){html body .adSlot.adfitSlot.adfitSlot{margin-left:calc(50% - 50vw)!important;margin-right:calc(50% - 50vw)!important;border-left:0;border-right:0;border-radius:0}}`;
}

// V22.9.92 (병합 전 검토): 애드핏 SDK 는 미리 렌더링(prerender)을 가리지 않고 실리자마자 광고를 부른다. 공통 규칙은 링크를 누르기
// 시작할 때(conservative) 다음 화면을 미리 렌더링하므로, 누르다 스크롤만 한 경우에도 보이지 않는 광고 요청이 생긴다. 애드핏
// 화면에서는 같은 대상·같은 시점의 미리 받기(prefetch, 스크립트를 실행하지 않음)로 바꾼다. 이 태그가 있으면 attachUiUxRuntime 과
// 홈 응답 머리는 공통 규칙을 더하지 않는다(html-postprocess.js). 광고 없는 화면에서 애드핏 화면으로 가는 링크와 검색·주소창의
// 미리 렌더링은 남는다 — KNOWN-ISSUES V22.9.92. 번들은 한 범위이고 icons-manifest 가 이 모듈 뒤에 오므로 부를 때 만든다.
function adfitSpeculationRulesJson() {
  return JSON.stringify({ prefetch: JSON.parse(AB_SPECULATION_RULES_JSON).prerender });
}

// The publisher runtime is fetched only after activation, on an exact canonical URL.
// The SDK itself and the issued unit attributes are never modified.
// V22.9.107 D-1: 정본은 출처 + 경로다. 목차 앵커(#section-n)나 유입 표시(?utm_source=…)가 붙어도 같은 문서이므로 광고를 시작한다
// (V106 은 href 전체를 비교해 앵커로 연 화면·외부 링크 유입 화면에서 광고가 시작되지 않았다). 다른 호스트·다른 경로는 그대로 시작하지 않는다.
function adsActivationV229106(sdk, canonical, googleStart) {
  let started = false;
  function activate() {
    if (started || document.prerendering || document.visibilityState !== "visible" || document.readyState === "loading") return;
    if (window.location.origin + window.location.pathname !== canonical) return;
    const slot = document.querySelector(".adSlot");
    if (!slot) return;
    started = true;
    slot.hidden = false;
    const loader = document.createElement("script"); loader.async = true; loader.src = sdk;
    if (googleStart) loader.crossOrigin = "anonymous";
    else { loader.type = "text/javascript"; loader.charset = "utf-8"; }
    loader.addEventListener("error", () => { slot.style.display = "none"; }, { once: true });
    slot.appendChild(loader);
    if (googleStart) googleStart();
    document.removeEventListener("prerenderingchange", activate);
    document.removeEventListener("visibilitychange", activate);
    document.removeEventListener("DOMContentLoaded", activate);
  }
  document.addEventListener("prerenderingchange", activate);
  document.addEventListener("visibilitychange", activate);
  document.addEventListener("DOMContentLoaded", activate);
  activate();
}

function adsActivationMarkupV229106(env, pageKey) {
  const network = adsMode(env) === "adfit" ? "adfit" : "adsense";
  const sdk = network === "adfit" ? ADFIT_SDK_URL : `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsensePublisherId(env)}`;
  const args = [sdk, publicBaseUrl(env) + pageKey].map((value) => JSON.stringify(value).replace(/</g, "\\u003c")).join(",");
  const queue = network === "adsense" ? 'function(){(window.adsbygoogle=window.adsbygoogle||[]).push({});}' : "null";
  return `<script data-ad-activation>(${adsActivationV229106.toString()})(${args},${queue});</script>`;
}

// V22.9.107 D-1: 광고 자리·CSP 는 정본 출처(https)와 정확한 경로로 판정한다. 검색 매개변수(?utm_source 같은 유입 표시)는 같은 문서이므로
// 빼지 않는다(V106 은 빼서 외부 링크로 들어온 화면에 광고 자리가 없었다). 프래그먼트는 서버에 오지 않으므로 보지 않는다.
function adsPublicRequestKeyV229106(env, url, key) {
  if (!url || url.origin !== publicBaseUrl(env) || url.protocol !== "https:" || url.pathname !== key) return "";
  return key;
}

function adsHeadMarkup(env = {}, pageKey = "") {
  if (!adsPageLive(env, pageKey)) return "";
  // 애드핏은 공식 안내대로 SDK 를 본문 아래쪽(광고 자리 바로 뒤)에 두므로 머리에는 자리 CSS 와 미리 받기 규칙만 넣는다.
  if (adsMode(env) === "adfit") return `<style>${ADS_SLOT_CSS}${adfitSlotCss(adfitUnit(env))}</style><script type="speculationrules">${adfitSpeculationRulesJson()}</script>`;
  return `<style>${ADS_SLOT_CSS}</style>`;
}

function adSlotMarkup(env = {}, pageKey = "") {
  // V22.9.92: 애드핏 자리. 설치 코드(ins·SDK)는 공식 SDK 안내 그대로이고, 한 화면에 이 자리 하나만 둔다(운영정책 5.2: 한 페이지 4개 이하).
  // 높이는 광고 단위 높이에 ‘광고’ 표시·여백을 더해 먼저 잡는다. 광고가 없거나 요청이 실패하면 data-ad-onfail 함수가 빈 자리를 숨긴다.
  // SDK 자체를 받지 못하면(광고 차단·네트워크) onfail 이 불리지 않으므로, 자리 안 스크립트의 불러오기 실패도 같은 함수로 숨긴다(설치 코드는 그대로).
  if (adsMode(env) === "adfit") {
    const unit = adfitUnit(env);
    if (!adsPageLive(env, pageKey) || !unit) return "";
    return `<section class="card adSlot noPrint adfitSlot" style="min-height:${Number(unit.height) + 56}px" hidden aria-label="광고"><ins class="kakao_ad_area" style="display:none;width:100%;" data-ad-unit="${unit.id}" data-ad-width="${unit.width}" data-ad-height="${unit.height}" data-ad-onfail="malhaeAdfitNoAd"></ins><script>function malhaeAdfitNoAd(el){var slot=el&&el.closest?el.closest(".adSlot"):null;if(slot)slot.style.display="none";}addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="SCRIPT")malhaeAdfitNoAd(t);},true);</script>${adsActivationMarkupV229106(env, pageKey)}</section>`;
  }
  const slot = adsSlotId(env);
  // A valid explicit slot is required; no loader-only or automatic-ads path.
  if (!adsPageLive(env, pageKey) || !slot) return "";
  const client = escapeHtml(adsensePublisherId(env));
  return `<section class="card adSlot noPrint" hidden aria-label="광고"><ins class="adsbygoogle" style="display:block" data-ad-client="${client}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>${adsActivationMarkupV229106(env, pageKey)}</section>`;
}

// 광고를 켜면 개인정보처리방침·쿠키 안내·FAQ 의 "현재 광고를 실행하지 않습니다" 문장을 AdSense 필수 고지(제3자
// 광고 쿠키, Google 광고 쿠키, 맞춤 광고 해제 방법)로 바꾼다. review 에서는 빈 값을 돌려주고 부르는 쪽이 지금
// 문장을 그대로 쓴다.
const ADS_POLICY_TEXT = Object.freeze({
  privacy: "말해가계부는 로그인 없이 읽는 공개 안내·생활비 글 화면(개인정보처리방침·약관·쿠키 안내·문의·소개·사이트맵·후원 안내 제외)의 본문 아래에 Google 광고를 표시합니다. Google을 포함한 제3자 광고 사업자는 쿠키를 사용해 사용자가 이 사이트나 다른 사이트를 방문한 기록을 바탕으로 광고를 제공하고 성과를 측정합니다. Google은 광고 쿠키(DoubleClick 쿠키 등)를 사용해 Google과 파트너가 이 사이트와 다른 사이트 방문 기록을 바탕으로 광고를 제공할 수 있게 합니다. 맞춤 광고는 Google 광고 설정(https://adssettings.google.com)에서 해제할 수 있으며, Google이 광고에 정보를 이용하는 방식은 https://policies.google.com/technologies/ads 에서 확인할 수 있습니다. 거래를 입력·저장하는 화면과 로그인·가입 화면에는 광고를 두지 않습니다.",
  cookies: "말해가계부는 로그인 없이 읽는 공개 안내·생활비 글 화면(개인정보처리방침·약관·쿠키 안내·문의·소개·사이트맵·후원 안내 제외)의 본문 아래에 Google 광고를 표시합니다. 광고가 표시되는 화면에서는 Google과 파트너가 광고 쿠키(DoubleClick 쿠키 등)와 유사 기술을 사용해 광고를 제공하고 성과를 측정합니다. 맞춤 광고는 Google 광고 설정(https://adssettings.google.com)에서 해제할 수 있고, 자세한 내용은 https://policies.google.com/technologies/ads 에서 확인할 수 있습니다. 거래를 입력·저장하는 화면과 로그인·가입 화면에는 광고 코드를 넣지 않습니다.",
  faq: "서비스 운영 비용은 후원과 공개 화면의 광고로 마련합니다. 로그인 없이 읽는 공개 안내·생활비 글 화면(개인정보처리방침·약관·쿠키 안내·문의·소개·사이트맵·후원 안내 제외)의 본문 아래에 Google 광고를 표시하며, 거래를 입력·저장하는 화면과 로그인·가입 화면에는 광고를 두지 않습니다. 광고는 말해가계부의 추천이 아니며 카드사 실적이나 금융상품 안내와도 관계가 없습니다. 맞춤 광고는 Google 광고 설정(https://adssettings.google.com)에서 해제할 수 있습니다.",
});

// V22.9.92: 애드핏을 켠 서버의 고지. 광고 사업자(주식회사 카카오)와 수집하는 행태정보, 광고를 두지 않는 화면, 끄는 방법을 적는다.
// 끄는 곳은 카카오 개인정보처리방침이 맞춤형 광고 거부 방법으로 잇는 ‘카카오 맞춤형 광고 안내’(info.ds.kakao.com/optout.do,
// 2026-10-30 확인)이고, 그 안내대로 쿠키를 지우면 거부 설정도 지워질 수 있다고 적는다. -control 은 정책 화면의 둘째 문단이다.
const ADFIT_POLICY_TEXT = Object.freeze({
  privacy: "말해가계부는 로그인 없이 읽는 공개 안내·생활비 글 화면(개인정보처리방침·약관·쿠키 안내·문의·소개·사이트맵·후원 안내 제외)의 본문 아래에 카카오 애드핏 광고를 표시합니다. 광고가 표시되는 화면에서는 광고 사업자인 주식회사 카카오가 쿠키와 광고 식별자 같은 기술로 이 사이트와 다른 사이트를 방문한 기록(행태정보)을 수집해 맞춤형 광고를 제공하고 광고 성과를 측정할 수 있습니다. 카카오가 수집하는 정보의 항목·보유기간과 처리 방식은 카카오 개인정보처리방침을 따릅니다. 로그인한 사람만 보는 화면, 거래를 입력·저장하는 화면, 로그인·가입 화면에는 광고를 두지 않습니다.",
  "privacy-control": "말해가계부는 광고를 누른 방문자의 개인정보를 따로 수집하지 않고, 거래 내용·예산·가계부 구성원 정보와 사용자 발화 원문을 광고 사업자나 광고주에게 제공하거나 판매하지 않습니다. 맞춤형 광고는 카카오 맞춤형 광고 안내 화면에서 끌 수 있고, 브라우저 설정에서 쿠키를 차단해 거부할 수도 있습니다. 쿠키를 지우면 거부 설정도 함께 지워질 수 있습니다.",
  cookies: "말해가계부는 로그인 없이 읽는 공개 안내·생활비 글 화면(개인정보처리방침·약관·쿠키 안내·문의·소개·사이트맵·후원 안내 제외)의 본문 아래에 카카오 애드핏 광고를 표시합니다. 광고가 표시되는 화면에서는 주식회사 카카오가 광고 쿠키와 유사 기술을 사용해 맞춤형 광고를 제공하고 성과를 측정할 수 있습니다. 로그인한 사람만 보는 화면, 거래를 입력·저장하는 화면, 로그인·가입 화면에는 광고 코드를 넣지 않습니다.",
  "cookies-control": "사용자는 카카오 맞춤형 광고 안내 화면과 브라우저의 사이트별 쿠키 설정으로 맞춤형 광고와 저장된 쿠키를 관리할 수 있습니다. 쿠키를 지우면 맞춤형 광고 거부 설정도 함께 지워질 수 있습니다.",
  faq: "서비스 운영 비용은 후원과 공개 화면의 광고로 마련합니다. 로그인 없이 읽는 공개 안내·생활비 글 화면(개인정보처리방침·약관·쿠키 안내·문의·소개·사이트맵·후원 안내 제외)의 본문 아래에 카카오 애드핏 광고를 표시하며, 로그인한 사람만 보는 화면·거래를 입력·저장하는 화면·로그인·가입 화면에는 광고를 두지 않습니다. 광고는 말해가계부의 추천이 아니며 카드사 실적이나 금융상품 안내와도 관계가 없습니다. 맞춤형 광고는 카카오 맞춤형 광고 안내(https://info.ds.kakao.com/optout.do)에서 끌 수 있습니다.",
});

// V22.9.92: 정책 화면이 쓸 광고 사업자 — 실제로 광고를 낼 수 있을 때만 "adsense"(live)·"adfit", 아니면 ""(지금 문장). 애드핏 광고
// 단위가 없으면 광고가 나가지 않으므로 지금 문장을 그대로 둔다.
function adsPolicyNetwork(env = {}) {
  const mode = adsMode(env);
  if (mode === "live" && adsSlotId(env)) return "adsense";
  return mode === "adfit" && adfitUnit(env) ? "adfit" : "";
}

function adsPolicyText(env = {}, topic = "") {
  const network = adsPolicyNetwork(env);
  const texts = network === "adfit" ? ADFIT_POLICY_TEXT : network === "adsense" ? ADS_POLICY_TEXT : null;
  return texts && Object.hasOwn(texts, topic) ? texts[topic] : "";
}

function adsPolicyLinks(env = {}) {
  const network = adsPolicyNetwork(env);
  if (network === "adfit") return [["카카오 맞춤형 광고 안내(맞춤형 광고 끄기)", "https://info.ds.kakao.com/optout.do"], ["카카오 개인정보처리방침", "https://www.kakao.com/policy/privacy"]];
  return network === "adsense" ? [["Google 광고 설정에서 맞춤 광고 해제", "https://adssettings.google.com"]] : [];
}

// CSP 출처: AdSense 고객센터 "Integrate the AdSense ad code with a Content Security Policy (CSP)"
// https://support.google.com/adsense/answer/16283098 와 GPT 안내
// https://developers.google.com/publisher-tag/guides/content-security-policy (2026-10-12 확인).
// Google 은 광고 도메인이 계속 바뀌어 허용 목록 방식을 지원하지 않는다. 지원하는 정책은
//   object-src 'none'; script-src 'nonce-…' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:; base-uri 'none'
// 이고, 이보다 느슨한 정책은 되지만 더 엄격하면 예고 없이 깨질 수 있다고 적는다(예시에는 default-src 가
// 없어 frame·connect 도 열려 있다). 우리 화면에는 nonce 없는 인라인 처리기(내비 토글·인쇄 버튼)가 있어
// nonce·strict-dynamic 을 걸면 심사 모드 HTML 을 바꾸지 않고는 그 처리기가 막힌다. 그래서 라이브 허용
// 화면에서만, 광고 코드가 문서 안에서 쓰는 지시어를 공식 예시의 하위 호환 해석('unsafe-inline'
// 'unsafe-eval' https:) 수준으로 연다. img-src 는 이미 https: 를 허용한다. default-src·base-uri·
// object-src·frame-ancestors·form-action·font-src·worker-src 와 다른 보안 헤더는 그대로다.
// V22.9.92: 애드핏도 같은 확장을 쓴다. 애드핏은 광고 호스트 허용 목록을 내지 않고(SDK 는 t1.kakaocdn.net, 광고는 iframe·이미지·클릭
// 측정이 여러 카카오 호스트로 간다), 같은 화면·같은 지시어 범위라 AdSense 와 달리 좁힐 근거가 없다.
const ADS_CSP_ADDITIONS = Object.freeze([
  ["script-src", "'unsafe-eval' https:"],
  ["style-src", "https:"],
  ["connect-src", "https:"],
  ["frame-src", "'self' https:"],
]);

// V22.9.92 (병합 전 검토): 애드핏 SDK 는 광고 틀을 같은 출처 iframe(about:blank 에 document.write, srcdoc)에 써서 그 틀이 이 화면의
// CSP 를 물려받는다. 광고 안 글꼴·동영상이 막히지 않게 애드핏 화면에서만 font-src 와 media-src 를 더 연다. AdSense live 는 그대로다.
const ADFIT_CSP_ADDITIONS = Object.freeze([
  ...ADS_CSP_ADDITIONS,
  ["font-src", "https:"],
  ["media-src", "'self' https: blob:"],
]);

function adsLiveCsp(policy = "", additions = ADS_CSP_ADDITIONS) {
  const directives = String(policy || "").split(";").map((part) => part.trim()).filter(Boolean);
  for (const [name, sources] of additions) {
    const index = directives.findIndex((directive) => directive.split(" ")[0] === name);
    if (index >= 0) directives[index] = `${directives[index]} ${sources}`;
    else directives.push(`${name} ${sources}`);
  }
  return directives.join("; ");
}

function adsHeaders(env = {}, pageKey = "", headers = {}) {
  if (!adsPageLive(env, pageKey)) return headers;
  const additions = adsMode(env) === "adfit" ? ADFIT_CSP_ADDITIONS : ADS_CSP_ADDITIONS;
  return { ...headers, "content-security-policy": adsLiveCsp(headers["content-security-policy"] || HTML_HEADERS["content-security-policy"], additions) };
}

// V22.9.142 E4(애드센스 계획 E4, 사용자 11-24 결정 7 “방문 측정 = CSP 에서 허용”): Cloudflare 가 브라우저 요청의 HTML 끝에 끼우는
// Web Analytics 스크립트(static.cloudflareinsights.com — type=module·integrity·crossorigin, 쿠키 없음)를 로그인 없이 읽는 공개 안내·글
// 화면(handlePublicContentPage)에서만 허용한다. 방문 신호는 cloudflareinsights.com 또는 같은 출처 /cdn-cgi/rum 으로 간다('self' 는 이미 허용).
// 로그인 화면·가계부·관리자 화면은 이 함수를 거치지 않아 CSP 가 그대로이고 그 스크립트는 막힌다. 광고 live 화면은 adsHeaders 가 이미
// https: 를 열어 두어 더해도 결과가 같다. 다른 지시어(default-src·frame-ancestors·form-action 등)는 건드리지 않는다.
const PUBLIC_ANALYTICS_CSP_ADDITIONS_V229142 = Object.freeze([
  ["script-src", "https://static.cloudflareinsights.com"],
  ["connect-src", "https://cloudflareinsights.com"],
]);

function publicAnalyticsHeadersV229142(headers = {}) {
  return { ...headers, "content-security-policy": adsLiveCsp(headers["content-security-policy"] || HTML_HEADERS["content-security-policy"], PUBLIC_ANALYTICS_CSP_ADDITIONS_V229142) };
}

const PUBLIC_CONTENT_PATHS = Object.freeze([
  "/", "/service-guide", "/how-it-works", "/kakao-guide", "/budget-guide",
  "/group-accountbook", "/security", "/faq", "/about", "/contact",
  "/privacy", "/terms", "/cookies", "/site-map",
  "/guides", "/demo", "/report-guide", "/import-guide",
  "/budget-ratio-guide", "/fixed-cost-checklist", "/subscription-cleanup",
  "/card-spending-threshold", "/shared-living-cost-rules", "/accountbook-habit",
  "/payday-budget-cycle", "/expense-category-rules", "/emergency-fund-basics",
  "/weekly-report-reading", "/family-roles-accountbook", "/cash-flow-table",
  // V22.9.74: 글 목록 허브 + 생활비 가이드 글 20편. 글 본문은 public/living-cost-articles-v22974.js.
  "/articles", "/household-spending-statistics", "/single-household-living-cost", "/food-cost-benchmark",
  "/card-income-deduction-basics",
  "/year-end-tax-expense-check", "/rent-tax-credit-records", "/apartment-maintenance-fee",
  "/mobile-plan-cost-review", "/sinking-fund-annual-expenses", "/debt-repayment-order",
  "/savings-rate-tracking", "/first-job-budget", "/car-ownership-cost", "/childcare-cost-planning",
  "/couple-account-structure", "/roommate-shared-ledger", "/monthly-closing-routine", "/expense-review-questions",
  // V22.9.97 생활비 글: 연말정산·절세 시즌 글 8편. 글 본문은 public/living-cost-articles-v22997.js.
  // V22.9.142(애드센스 걷어내기): 세무 11편 → 4편, 통계·공과금 2편은 가까운 글에 합쳤다. 옛 주소는 content-pages.js 별칭이 308 로 넘긴다.
  "/pension-savings-irp-tax-credit",
  // V22.9.95 후원: 후원 안내(운영 비용·후원하는 방법). 광고 화면 목록(AD_PAGE_KEYS)에는 넣지 않는다.
  "/support",
  // V22.9.143 D1: 업데이트 소식(목록은 guide-content.js 의 PUBLIC_UPDATES_V229143, RSS 는 /updates.xml). 광고 화면 목록에는 넣지 않는다.
  "/updates",
  // V22.9.145 B3(애드센스 계획): 카카오톡 문장 사전 — 실제 봇 결과 표(kakao-sentences-v229145.js). 광고 화면 목록(AD_PAGE_KEYS)에도 넣는다.
  "/kakao-sentences",
  // V22.9.147: 모임 정산 계산기 — 브라우저에서만 계산하는 공개 도구(group-settlement-v229147.js). 광고 화면 목록(AD_PAGE_KEYS)에도 넣는다.
  "/group-settlement",
]);

// V22.9.87 T-20·T-21: 공개 머리와 로그인 시작 화면의 장부 마크(§3-4 로고 타일 안). 앱 메뉴의 renderAccountbookBrandIcon(web/unified-nav.js)과
// 같은 모양이다(validate-public-brand-v22987 이 두 SVG 의 rect·path 를 비교한다). 색은 타일 CSS 가 정한다(흰 선, 브랜드 #3182f6 바탕).
function ledgerMarkSvg() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 3.5v17M11 8h5M11 12h5M11 16h3"/></svg>';
}

// V22.9.87 T-20·T-21: 카카오 로그인 버튼(§3-4: #FEE500 면, 검은 말풍선 심볼, 라벨 ‘카카오 로그인’). /my 시작 화면과 공개 첫 화면의
// 카카오 로그인 띠가 같은 마크업을 쓴다. 색·크기는 각 화면 CSS 의 .kakaoBtn 이 정한다. 설정이 준비된 서버에서만 부른다.
// V22.9.91: 로그인이 풀려 /my?return_to=… 로 온 사람은 카카오 로그인 뒤에도 보던 화면으로 돌아간다(주소는 safeUserReturnPath 를 거친 값만 받는다).
// V22.9.95 R-9: 링크였던 단추를 GET 폼(/auth/kakao/start)의 제출 단추로 바꿨다. 돌아갈 곳(return_to)은 숨은 칸으로 싣는다(서버가 읽는 이름과 값은 예전 주소와 같다).
// V22.9.114: 단추 위 동의 체크 칸(V22.9.95 R-9)을 뺐다. 대신 단추 아래에 ‘계속하면 이용약관에 동의한 것으로 봅니다’ 한 줄(termsNoticeLineHtml)을 둔다.
// 서버도 consent=1 을 더 요구하지 않는다(개인정보는 계약 이행 근거 처리라 동의 대상이 아니고, 약관은 명시 의무만 있다 — 방침 9절·약관 2절).
function kakaoLoginButtonHtml(returnTo = "") {
  const back = returnTo ? `<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}"/>` : "";
  return '<form class="kakaoStart" method="get" action="/auth/kakao/start">' + back + '<button class="kakaoBtn" type="submit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c-5.247 0-9.5 3.343-9.5 7.466 0 2.66 1.77 4.995 4.432 6.316l-.9 3.296a.35.35 0 0 0 .532.383l3.917-2.598c.5.06 1.007.09 1.519.09 5.247 0 9.5-3.343 9.5-7.487C21.5 6.843 17.247 3.5 12 3.5Z"/></svg>카카오 로그인</button></form>' + termsNoticeLineHtml();
}

// V22.9.95 R-9: 가입 폼과 카카오 로그인 폼이 같이 쓰는 동의 칸. 두 링크는 새 탭으로 연다(같은 사이트라 opener 위험이 없다). 서버 오류가 있을 때만
// 칸에 aria-invalid 와 칸 아래 문구(.fieldError)를 붙인다. 미리 체크해 두지 않는다(동의는 사용자가 직접 표시한다).
// V22.9.104 L-2: 필수 칸임을 앞에 적고, 개인정보처리방침은 ‘동의’가 아니라 ‘확인’으로 적는다(서비스 제공에 필요한 처리라 별도 동의를 받지 않는다).
// V22.9.114: 이 칸은 로그인 이름·비밀번호 가입 폼(POST /my/local-signup)만 쓴다. 카카오 로그인·카카오톡 시작 화면·홈은 안내 줄(termsNoticeLineHtml·홈 띠)로 바꿨다.
// V22.9.104 L-2(커밋 B): ‘만 14세 이상이에요’를 뺐다. 법정대리인 동의는 아동의 개인정보를 동의를 근거로 처리할 때만 필요하고(개인정보 보호법
// 제22조의2제1항), 가계부는 서비스 제공에 필요한 처리(제15조제1항제4호)만 한다. 만 14세 미만의 처리는 처리방침 9절에 적었다.
// V22.9.114: 카카오 로그인 단추 아래 안내 한 줄(동의 체크 칸 대신). 두 링크는 새 탭(같은 사이트라 opener 위험 없음). 글은 각 화면 CSS 의 .termsNote 가 꾸민다.
const TERMS_NOTICE_SENTENCE = "계속하면 이용약관에 동의한 것으로 봅니다";
function termsNoticeLineHtml() {
  return `<p class="termsNote">계속하면 <a href="/terms" target="_blank">이용약관</a>에 동의한 것으로 봅니다 · <a href="/privacy" target="_blank">개인정보처리방침</a></p>`;
}

function signupConsentFieldHtml(id = "signupConsent", error = "") {
  const note = error ? ` aria-invalid="true" aria-describedby="${id}Error"` : "";
  return `<label class="consentRow"><input id="${id}" name="consent" type="checkbox" value="1" required${note}/><span>[필수] <a href="/terms" target="_blank">이용약관</a>에 동의하고 <a href="/privacy" target="_blank">개인정보처리방침</a>을 확인했어요</span></label>${error ? `<p class="fieldError" id="${id}Error">${escapeHtml(error)}</p>` : ""}`;
}

function publicSiteNav(active = "home") {
  // V22.9.74: '예산 계산'(/budget-guide, 사용 가이드 모음에서 닿음) 자리에 생활비 가이드 글 허브를 둔다.
  const links = [
    ["home", "서비스", "/"],
    ["demo", "예시 가계부", "/demo"],
    ["guides", "사용 가이드", "/guides"],
    ["articles", "생활비 글", "/articles"],
    ["group-accountbook", "공동 가계부", "/group-accountbook"],
    ["faq", "문제 해결", "/faq"],
  ];
  const linkHtml = links.map(([key,label,href]) => `<a class="${active === key ? "active" : ""}" ${active === key ? `aria-current="page"` : ""} href="${href}">${escapeHtml(label)}</a>`).join("");
  // V22.9.87 T-21: 로고는 앱과 같은 파란 장부 마크 타일(결정 D-2, 노란 ₩ 타일을 뺐다). 오른쪽 /my 링크는 승인 시안대로 ‘로그인’ 글자 링크다
  // (예전 검은 채운 버튼 — 화면의 채운 주 버튼은 히어로의 ‘내 가계부 시작하기’ 하나다). 모바일에서도 보인다. 메뉴 안 ‘가계부 시작하기’는 그대로.
  return `<header class="pubHeader"><div class="pubHeaderInner"><a class="pubBrand" href="/"><span class="pubMark">${ledgerMarkSvg()}</span><b>말해가계부</b></a><nav class="pubDesktopNav" aria-label="공개 페이지">${linkHtml}</nav><a class="pubStart" href="/my">로그인</a><details class="pubMobileMenu"><summary aria-label="공개 페이지 메뉴 열기">메뉴</summary><nav aria-label="모바일 공개 페이지"><a href="/my">가계부 시작하기</a>${linkHtml}</nav></details></div></header>`;
}

function publicSiteFooter() {
  return `<footer class="pubFooter"><div><b>말해가계부</b><p>혼자 또는 함께 쓰는 생활 가계부를 더 쉽고 꾸준하게 기록하도록 돕는 서비스입니다.</p></div><div class="pubFooterLinks"><a href="/about">서비스 소개</a><a href="/contact">문의 안내</a><a href="/privacy">개인정보처리방침</a><a href="/terms">이용약관</a><a href="/cookies">쿠키 정책</a><a href="/site-map">사이트맵</a><a href="/updates">업데이트 소식</a><a href="/support">후원하기</a></div></footer>`;
}
// @build:exports-start
export {
  APP_MODE, APP_VERSION, BUSINESS_FOOTER_INFO, DEFAULT_PUBLIC_BASE_URL,
  KAKAO_CHANNEL_CHAT_URL_V229177, KAKAO_CHATBOT_INVITE_LABEL_V229177,
  KAKAO_CHATBOT_INVITE_REFERERS_V229177, KAKAO_GUIDE_COPY_REVISION_DATE,
  KAKAO_REPRESENTATIVE_COMMANDS, KAKAO_SECONDARY_COMMANDS, PAYDAY_GUIDE_DATE_V229184,
  POLICY_NOTICE_DATE, POLICY_PURPOSE_REVISION_DATE_V229146, POLICY_REVISION_DATE,
  PUBLIC_CONTENT_PATHS, PUBLIC_COPY_REVISION_DATE, REAL_SCREENS_SHOT_DATE_V229150,
  ROOM_DOOR_GUIDE_DATE_V229192, SETTLED_GUIDE_DATE_V229173, SETTLEMENT_COPY_SIGNATURE_V229192,
  SUPPORT_REWARDS_REMOVED_DATE_V229173, adSlotMarkup, adfitUnitStatus, adsHeadMarkup, adsHeaders,
  adsMode, adsPolicyLinks, adsPolicyNetwork, adsPolicyText, adsPublicRequestKeyV229106,
  adsensePublisherIdForTxt, appName, canonicalRedirectResponse, cardPerformanceEnabled,
  currentRequestBaseUrl, envFlagEnabled, handleKakaoCommandSystemPage,
  hiddenIncompleteFeatureResponse, incompleteFeatureQaEnabled, kakaoChatCommandCatalog,
  kakaoChatbotInviteUrlV229177, kakaoLoginButtonHtml, kakaoRepresentativeCommands, ledgerMarkSvg,
  memeCardsEnabled, normalizeBaseUrl, pageNotFoundResponse, policyDateLabel, premiumBetaEnabled,
  publicAdsenseHead, publicAnalyticsHeadersV229142, publicBaseUrl, publicSiteFooter, publicSiteNav,
  publicSupportEmail, renderBusinessInfoFooter, renderSkillGetHealthHtml, signupConsentFieldHtml,
  termsNoticeLineHtml,
};
// @build:exports-end
