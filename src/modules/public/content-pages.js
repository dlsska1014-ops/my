// @build:imports-start
import { nluOpsConfig } from "../runtime/ops-telemetry.js";
import {
  BUSINESS_FOOTER_INFO, KAKAO_CHATBOT_INVITE_LABEL_V229177, POLICY_NOTICE_DATE,
  POLICY_PURPOSE_REVISION_DATE_V229146, POLICY_REVISION_DATE, PUBLIC_CONTENT_PATHS,
  ROOM_DOOR_GUIDE_DATE_V229192, SUPPORT_REWARDS_REMOVED_DATE_V229173, adSlotMarkup, adsHeadMarkup,
  adsHeaders, adsPolicyLinks, adsPolicyNetwork, adsPolicyText, adsPublicRequestKeyV229106,
  adsensePublisherIdForTxt, appName, kakaoChatbotInviteUrlV229177, kakaoLoginButtonHtml,
  policyDateLabel, publicAdsenseHead, publicAnalyticsHeadersV229142, publicBaseUrl,
  publicSiteFooter, publicSiteNav,
} from "./site-config.js";
import { kakaoSentenceCountV229145 } from "./kakao-sentences-v229145.js";
import {
  REAL_SCREENS_CSS_V229146, realScreensFigureHtml, realScreensSectionHtml,
} from "./real-screens-v229146.js";
import {
  PUBLIC_UPDATES_V229143, publicDemoClient, publicDemoRows, publicDemoSummary, publicGuidePages,
} from "./guide-content.js";
import {
  publicArticleIndex, publicArticleIsLiving, publicArticleReadingMinutes, publicArticleSiteMapLinks,
  publicArticleStarter, publicArticlesHubPage, publicLivingCostArticlesV22974,
  publicNormalizeLivingArticles,
} from "./living-cost-articles-v22974.js";
import { publicLivingCostArticlesV22997 } from "./living-cost-articles-v22997.js";
import { publicSupportPageV22995, withSupportVisitScriptV22997 } from "./support-page.js";
import { withInviteClickScriptV229192 } from "./invite-clicks-v229192.js";
import {
  PUBLIC_ALL_CALCULATORS_V229139, enrichPublicWorksheetsV229106, renderArticleDataChartV229139,
} from "./worksheet-pages.js";
import {
  publicWorksheetResponseV229106, renderInlineWorksheetV229139,
} from "./worksheet-runtime.js";
import { headOnlyResponse, htmlResponse } from "../runtime/http.js";
import { safeArray } from "../admin/backup-compare.js";
import { inspectKakaoLoginConfig } from "../auth/user-session.js";
import { renderReportTopRows } from "../my/reports-premium.js";
import { budgetSummary } from "../domain/budgets.js";
import { homeV2PaceModelV229150 } from "../my/home-v2-model-v229150.js";
import { renderHomeV2ChartV229150 } from "../my/home-v2-chart-v229150.js";
import { AB_CATEGORY_ICON_PATHS, AB_NAV_ICON_PATHS } from "../assets/icon-paths.js";
import { categoryKey } from "../web/quick-chip-icons.js";
import { iconMaskUrl } from "../assets/icon-mask-css.js";
import { HOME_V2_CSS_ASSET_PATH } from "../assets/asset-registry.js";
import {
  AB_OG_IMAGE_ALT, AB_OG_IMAGE_HEIGHT, AB_OG_IMAGE_PATH, AB_OG_IMAGE_WIDTH,
} from "../assets/og-image.js";
import { parseTransaction } from "../nlu/transaction-parser.js";
import { qaFixedNowMs } from "../nlu/date-payment.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.146 애드센스 B5: 처리방침 이용 목적 추가 개정(시행 POLICY_PURPOSE_REVISION_DATE_V229146 — 1절 목적 목록에 한 줄, 2절에 내용, 12절에 개정의 성격)의
// 알림 글. 시행 전에만 /privacy 머리 아래에 둔다(시행 뒤에는 1절·2절·12절 글만 남는다). 오늘 = KST(qaFixedNowMs — 검사는 withClock 으로 시행 앞뒤 날을 본다).
// 공고일은 화면에 적지 않는다(배포가 밀려도 틀린 날짜가 남지 않게). 업데이트 소식의 날짜는 판을 만든 날이라 12절은 공고 통로로 이 방침 맨 위만 적는다.
function publicPolicyPurposeParagraphV229146() {
  return `${policyDateLabel(POLICY_PURPOSE_REVISION_DATE_V229146)}부터는 서비스 이용 기록과 가계부 기록을 개인을 알아볼 수 없게 집계한 통계(예: 카카오톡 기록 문장의 갈래별 비율, 분류별 기록 수의 비율)를 서비스 안내 글에 공개할 수 있습니다. 이용자가 보낸 문장, 가계부와 사람의 이름, 한 건 한 건의 금액과 날짜는 싣지 않으며, 해당하는 사람이 적어 누구인지 짐작할 수 있는 값은 공개하지 않습니다.`;
}
function publicPolicyPurposeNoticeV229146() {
  const today = new Date(qaFixedNowMs() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  if (today >= POLICY_PURPOSE_REVISION_DATE_V229146) return "";
  return `${policyDateLabel(POLICY_PURPOSE_REVISION_DATE_V229146)}부터 처리 목적(1절)에 ‘개인을 알아볼 수 없게 집계한 이용 통계를 서비스 안내 글에 공개’를 더합니다(자세한 내용은 2절). 이용 목적이 늘어나는 변경이라 12절에 따라 시행 30일 전부터 알리며, 그 전에는 이 목적으로 통계를 공개하지 않습니다. 이용자가 보낸 문장이나 이름, 한 건 한 건의 금액은 공개하지 않습니다.`;
}

function publicPageCatalog(env = {}, url = null) {
  // V22.9.92: 카카오 애드핏으로 광고를 내는 서버(adsPolicyNetwork 가 "adfit")에서는 개인정보처리방침·쿠키 안내의 광고 절을
  // 카카오 기준 문장과 링크로 바꾼다(Google 안내·지역별 동의 절은 Google 광고에만 맞는 말이라 뺀다). 그 밖(심사 모드·AdSense)은 지금 그대로다.
  const adfit = adsPolicyNetwork(env) === "adfit";
  // V22.9.95 R-9: 개인정보처리방침 보강(처리 항목 표·보호책임자·위탁과 국외 이전·만 14세·파기·구제·변경 고지). 개정일은 POLICY_REVISION_DATE 한 곳이다.
  // V22.9.114: 이용약관 동의 체크 칸(카카오 로그인·홈 팝업)을 안내 줄·띠로 바꾼 개정 — 약관 2절, 6절 ab_cs 쿠키 설명, 12절 이번 개정 성격.
  // V22.9.121: 후원 확인 때 받아 온 정보(회원 번호 = my/member-code.js·보낸 분 이름·보낸 날짜)와 후원자 표시 기간·공개 명단 이름을 6절 표 ‘후원(원하는
  // 분만)’ 줄로, 후원자 포인트 색 쿠키 ab_sp 를 쿠키 목록에 적고, 12절에 그 개정의 성격(새로 받는 항목이 아니라 더 자세히 적은 것) 한 문단을 더했다.
  // V22.9.118 의 12절 설명 문단은 그대로 둔다.
  // V22.9.173: 후원자 배지·포인트 색·공개 명단을 없애 6절 후원 줄에서 명단 이름을, 쿠키 목록에서 ab_sp 를 빼고 12절에 그 개정 한 문단을 더했다.
  // 항목이 줄어드는 변경이라 알린 날부터다. 배포가 밀려도 틀린 날짜가 남지 않게 문단에는 날짜를 적지 않고, 이 쪽 수정일(글을 고친 날)만 올린다.
  // 항목은 코드로 확인한 것만 적는다. Supabase 리전은 V22.9.95 배포 전에 운영 프로젝트 DB 호스트(db.<ref>.supabase.co)의 주소를 AWS 공식 IP 범위와
  // 대조해 ap-southeast-2(호주 시드니)로 확인했다(E-19). 2026-11-05 19:09 KST 에 운영 DB 를 서울 프로젝트(ref jqzmpzdqvmzkxznnylkp, AWS ap-northeast-2)로
  // 옮겼으므로(docs/deployments/V22_9_102_2026_11_05.md 의 서울 전환 절) V22.9.103 부터 아래 리전 문구는 서울이다. 개정은 공고일에 알리고
  // 공고일 + 7일에 시행한다(E-17). 두 날짜는 site-config.js 상수뿐이다.
  const revision = `시행일 2026년 7월 13일 · 개정 공고 ${policyDateLabel(POLICY_NOTICE_DATE)} · 개정 시행 ${policyDateLabel(POLICY_REVISION_DATE)}`;
  const supportEmail = BUSINESS_FOOTER_INFO.email;
  const databaseRegion = "대한민국 서울 리전(AWS ap-northeast-2)의 데이터센터";
  const catalog = {
    ...publicGuidePages(env),
    ...publicLivingCostArticlesV22974(),
    ...publicLivingCostArticlesV22997(),
    privacy: {
      title: "개인정보처리방침",
      description: "말해가계부가 처리하는 개인정보와 가계부 데이터, 처리 목적, 보관 기간, 처리 위탁과 국외 이전, 개인정보 보호책임자, 광고 쿠키와 이용자 권리를 안내합니다.",
      eyebrow: `${revision} · 이용 목적 추가 개정 시행 ${policyDateLabel(POLICY_PURPOSE_REVISION_DATE_V229146)}`,
      notice: publicPolicyPurposeNoticeV229146(),
      intro: "말해가계부는 서비스 제공에 필요한 범위에서 사용자와 가계부 데이터를 처리합니다. 처리 목적과 보유기간을 벗어나 임의로 이용하지 않으며, 사용자 발화를 AI 모델 학습에 자동 활용하지 않습니다.",
      sections: [
        { title: "1. 처리하는 항목과 목적", paragraphs: ["사용자 식별키와 로그인 정보는 사용자 구분과 세션 유지에 사용합니다. 가계부 이름, 참여자 권한, 초대코드, 표시 이름은 공동 가계부 운영에 사용합니다.", "수입·지출, 날짜, 분류, 결제수단, 메모, 예산과 설정값은 기록·조회·분석·백업 기능을 제공하기 위해 처리합니다. 카카오 거래 입력 원문은 거래 데이터와 함께 보관될 수 있습니다. 단톡방 연결키는 봇을 불러 준비하거나 직접 연결한 공동 가계부와 해당 방을 구분하는 데 사용합니다."], bullets: ["회원 및 세션 관리", "가계부 생성·참여·권한 관리", "거래 기록·예산·요약·정산 제공", "중복 저장 방지와 장애 대응", "법적 의무와 분쟁 대응", `개인을 알아볼 수 없게 집계한 이용 통계의 공개(${policyDateLabel(POLICY_PURPOSE_REVISION_DATE_V229146)}부터, 자세한 내용은 2절)`] },
        { title: "2. 사용자 발화와 자연어 운영 로그", paragraphs: ["사용자 발화는 요청을 이해하고 응답하기 위해 사용합니다. 발화를 외부 AI 모델의 학습 데이터로 자동 전송하거나 자동 학습 데이터로 등록하지 않습니다.", "운영 통계는 의도, 처리 결과, 지연시간과 배포 버전을 집계합니다. 실패한 요청의 일부 문장은 URL·이메일·전화번호·코드·긴 숫자 등을 마스킹하여 임시 메모리에 보관할 수 있습니다. 마스킹이 모든 개인정보를 완전히 제거한다고 보장하지는 않습니다. 별도 실패 사례 저장은 운영 설정에 따르며 거래 데이터의 보관과 구분합니다."] },
        { title: "3. 보유기간과 삭제", paragraphs: [`가계부 거래와 설정은 사용자가 서비스를 이용하는 동안 보관하며 웹에서 직접 수정·삭제할 수 있습니다. 가계부 소유자가 영구 삭제를 완료하면 해당 가계부의 거래와 관련 설정을 삭제합니다. 가계부 나가기는 참여 권한을 종료하며 공동 거래 이력은 보존합니다. 현재 계정 자체를 탈퇴·삭제하는 온라인 기능은 제공하지 않으며 개인정보 삭제 요청은 서비스 문의 경로로 확인합니다. 문의 경로는 7절의 개인정보 보호책임자 이메일(${supportEmail})입니다.`, "세션과 운영 로그는 목적에 필요한 기간만 보관합니다. 법령상 보존 의무가 있는 경우 해당 기간 동안 분리 보관할 수 있습니다."] },
        adfit ? { title: "4. 제3자 광고와 쿠키", paragraphs: [adsPolicyText(env, "privacy"), adsPolicyText(env, "privacy-control")], links: adsPolicyLinks(env) } : { title: "4. 제3자 광고와 쿠키", paragraphs: [adsPolicyText(env, "privacy") || "현재 공개 페이지에서는 Google 광고를 실행하지 않습니다. 향후 광고 기능이 활성화되면 Google을 포함한 제3자 광고 사업자가 쿠키를 사용해 사용자의 이전 방문 정보 등을 바탕으로 광고를 제공하고 성과를 측정할 수 있습니다.", "제3자는 광고 제공 과정에서 브라우저의 쿠키를 저장·조회하거나 웹 비콘과 IP 주소 같은 기술을 사용할 수 있습니다. 말해가계부는 거래 내용, 예산, 가계부 구성원 정보와 사용자 발화 원문을 광고주에게 판매하지 않습니다. 사용자는 Google 광고 설정과 브라우저 설정을 통해 광고 개인화와 쿠키를 관리할 수 있습니다."], links: [...adsPolicyLinks(env), ["Google 광고 및 데이터 이용 안내", "https://policies.google.com/technologies/ads?hl=ko"], ["Google 파트너 사이트 정보 이용 안내", "https://policies.google.com/technologies/partner-sites?hl=ko"], ["Google 개인정보처리방침", "https://policies.google.com/privacy?hl=ko"]] },
        { title: "5. 이용자의 권리", paragraphs: ["사용자는 자신의 기록과 설정을 열람·수정·삭제하고 백업할 수 있습니다. 개인정보 처리에 관한 문의와 권리 행사는 문의 안내에 표시된 경로로 요청할 수 있으며 본인과 권한 확인 후 처리합니다.", "개인정보의 열람·정정·삭제·처리정지 요구는 7절의 개인정보 보호책임자에게 이메일로 할 수 있습니다."] },
        // V22.9.164 W6·Codex 처음 검토 W-R9: 아래 쿠키 목록은 실제로 쓰는 쿠키의 사실만 바로잡는다(목적·항목 본문은 그대로). ab_user 는 보통 로그인이 14일,
        // 카카오톡 단톡방 단추로 연 방 전용 보기(auth/kakao-room-open.js ROOM_VIEW_SESSION_SECONDS_V229130)가 12시간이다.
        { title: "6. 처리하는 개인정보 항목과 보유기간", paragraphs: ["말해가계부는 아래 항목만 처리합니다. 카카오 로그인으로는 카카오 회원번호와 닉네임만 저장하며 프로필 사진·이메일·전화번호는 저장하지 않습니다."], table: { caption: "처리하는 개인정보 항목, 수집 시점과 보유기간", headers: ["구분", "처리 항목", "수집 시점", "보유기간"], rows: [
          ["카카오 로그인", "카카오 회원번호, 카카오 닉네임", "카카오 로그인으로 가입하거나 로그인할 때", "회원 이용 기간(삭제 요청 시까지)"],
          ["로그인 이름 계정", "로그인 이름, 표시 이름, 비밀번호(복원할 수 없게 변환한 값만 저장)", "새 계정을 만들거나 로그인 정보를 바꿀 때", "회원 이용 기간(삭제 요청 시까지)"],
          ["회원 번호", "회원 번호(MB- 로 시작, 계정마다 이미 있는 내부 식별값으로 만든 번호)와 그 번호가 가리키는 계정", "‘내 계정·보안’ 화면을 열 때나 운영자가 후원 확인·문의 때 그 번호로 계정을 찾을 때(번호로 계정을 찾는 데만 씁니다)", "회원 이용 기간(삭제 요청 시까지)"],
          ["카카오톡 챗봇", "카카오가 보내는 챗봇 사용자 식별키(botUserKey 등), 단톡방 식별키(botGroupKey), 보낸 문장 원문", "챗봇에 문장을 보낼 때", "회원 이용 기간. 문장 원문은 그 문장으로 저장한 거래와 함께 보관합니다."],
          ["가계부 데이터", "수입·지출 내역(금액·날짜·분류·결제수단·메모), 예산, 정기 규칙, 가계부 이름, 참여자와 권한, 초대코드, 설정값", "사용자가 입력하거나 설정할 때", "가계부를 영구 삭제할 때까지"],
          ["거래 변경 이력", "고치거나 지운 거래의 바뀌기 전·후 내용, 변경한 사용자, 변경 시각", "거래를 고치거나 지울 때", "최대 180일"],
          ["후원(원하는 분만)", "후원을 확인한 계정의 확인 기록(시작일·끝나는 날, 보낸 분 이름·보낸 날짜처럼 확인에 쓴 메모)", "후원 사실을 메일이나 오픈채팅으로 알려 주실 때(후원 확인과 그 문의에 답하는 데만 씁니다)", "확인 기록을 지울 때까지(요청하면 바로 지움). 알려 주신 메일은 8절의 문의 메일 기준을 따르고, 오픈채팅으로 알려 주신 내용은 그 대화방(카카오톡 오픈채팅)에 남아 카카오톡의 대화 보관 방식을 따릅니다."],
          ["접속·보안 기록", "IP 주소, 브라우저 정보(User-Agent), 요청 경로와 시각", "서비스에 접속할 때 자동으로 생성", "요청 횟수 제한에 쓰는 값은 서버 인스턴스 메모리에만 잠시 두고 저장하지 않습니다. 로그인·가입 시도 제한에는 IP 주소 등을 복원할 수 없게 변환한 값과 시도 횟수만 데이터베이스에 저장하고, 로그인에 성공하면 그 기록을 지웁니다."],
          ["쿠키", "아래 쿠키 목록", "로그인·본인 확인·가계부 선택 때", "아래 쿠키 목록"],
        ] }, bullets: ["ab_user: 로그인 유지(세션), 14일(카카오톡 단톡방 단추로 연 방 전용 보기는 12시간)", "ab_hh: 마지막으로 연 가계부 기억, 1년", "ab_cs: 이용약관 안내 확인 기록을 읽은 결과(가계부 홈의 안내 띠를 띄울지), 14일", "ab_bk·ab_setup: 가계부 기본 설정 안내 띠를 띄울지(로그인 비밀번호 설정 여부·가계부 설정 확인 결과), 14일·1시간", "ab_notice_hide: 공지 띠 ‘오늘 하루 안 보기’, 24시간", "kakao_oauth_state·kakao_oauth_link_user·kakao_oauth_reauth_household·kakao_oauth_return_to: 카카오 로그인 요청 확인, 10분", "ab_credential_reauth·ab_household_delete_reauth·ab_account_link: 본인 확인과 계정 잇기 확인, 5분", "ab_kakao_auto: 카카오톡 안 자동 로그인 시도 상태, 10분~30일(직접 로그아웃하면 30일 동안 멈춤)", "ab_account_link_later·ab_account_link_pause: 계정 잇기 안내 미루기, 7일·10분", "ab_room_reauth: 카카오톡 채팅방에서 하는 본인 확인의 번호와 이 브라우저 확인 값(본인 확인 화면 주소에만 보냄), 10분", "ab_admin: 운영자 관리 화면 로그인(운영자만), 12시간", "sobimon_liked_*·sobimon_viewed_*: 소비몬 카드 공유 화면(그 기능을 연 경우에만)에서 좋아요·조회를 한 번만 세는 표시(값 1, 개인정보 없음), 30일·6시간", "모든 쿠키는 HTTPS 연결에서만 보내고(Secure) 화면의 스크립트가 읽지 못하게(HttpOnly) 설정합니다. 광고 쿠키는 4절을 따릅니다."] },
        { title: "7. 개인정보 보호책임자", paragraphs: [`개인정보 처리 업무를 총괄하고 이용자의 불만 처리와 피해 구제를 맡는 개인정보 보호책임자는 다음과 같습니다. 성명 ${BUSINESS_FOOTER_INFO.representative}(대표), 이메일 ${supportEmail}.`, "개인정보의 열람·정정·삭제·처리정지 요구와 개인정보 관련 문의는 위 이메일로 보내 주세요. 본인임을 확인한 뒤 처리하며, 요구를 받은 날부터 10일 안에 결과를 알립니다. 그 안에 처리하기 어려우면 이유와 처리할 날짜를 알립니다. 이메일에 계정 비밀번호나 연결 코드는 적지 마세요."], links: [["개인정보 보호책임자에게 이메일 보내기", `mailto:${supportEmail}`]] },
        { title: "8. 개인정보 처리 위탁과 국외 이전", paragraphs: ["말해가계부는 서비스를 제공하려고 아래 사업자에게 개인정보 처리 업무를 맡깁니다. 미국 법인에 맡기는 처리는 개인정보의 국외 이전에 해당하며, 서비스 제공 계약을 이행하는 데 필요한 처리 위탁과 보관이므로 이 방침에 알리고 이전합니다. 맡긴 업무 밖으로 개인정보를 쓰지 않도록 관리합니다."], table: { caption: "개인정보 처리 위탁과 국외 이전", headers: ["받는 자(국가)", "맡기는 업무", "이전되는 항목", "이전 시점과 방법", "보유·이용 기간"], rows: [
          ["Cloudflare, Inc.(미국)", "서비스 실행(Workers), 네트워크 전송과 보안, 문의 메일(admin@malhaebook.com) 전달(Email Routing)", "서비스를 이용하며 주고받는 정보(접속 기록 포함), 문의 메일의 내용과 보낸 주소", "이용할 때마다 암호화 통신(HTTPS)으로 전송. 문의 메일은 보낼 때 전달", "위탁 계약이 끝날 때까지(Cloudflare 개인정보처리방침에 따름)"],
          ["Supabase, Inc.(미국 법인)", "데이터베이스 보관과 운영", "6절의 계정·가계부·챗봇·보안 기록", `저장하거나 읽을 때마다 암호화 통신(HTTPS)으로 전송해 ${databaseRegion}에 보관`, "회원 정보 삭제 또는 위탁 계약이 끝날 때까지"],
          ["주식회사 카카오(대한민국)", "카카오 로그인, 카카오톡 챗봇 메시지 전달", "카카오 회원번호·닉네임, 챗봇 식별키·보낸 문장과 답", "로그인하거나 챗봇을 쓸 때 카카오 서버를 거쳐 전달", "카카오 개인정보처리방침에 따름"],
          ["네이버 주식회사(대한민국)", "문의 메일(admin@malhaebook.com) 수신함 제공", "문의 메일의 내용과 보낸 주소", "문의 메일을 보낼 때 Cloudflare Email Routing 을 거쳐 운영자 메일함으로 전달", "문의 처리 뒤 삭제하거나 메일 서비스 이용이 끝날 때까지"],
        ] }, note: "국외 이전을 원하지 않으면 가입하지 않거나 7절의 이메일로 개인정보 삭제를 요청할 수 있습니다. 이 이전은 서비스를 제공하는 데 꼭 필요하므로, 거부하면 서비스를 이용할 수 없습니다. 받는 자의 연락처: Cloudflare, Inc. 는 privacyquestions@cloudflare.com(101 Townsend St., San Francisco, CA 94107, 미국), Supabase 는 privacy@supabase.com, 주식회사 카카오와 네이버 주식회사는 각 회사 개인정보처리방침에 적힌 고객센터입니다.", links: [["Cloudflare 개인정보처리방침", "https://www.cloudflare.com/privacypolicy/"], ["Supabase 개인정보처리방침", "https://supabase.com/privacy"], ["카카오 개인정보처리방침", "https://www.kakao.com/policy/privacy?lang=ko"], ["네이버 개인정보처리방침", "https://privacy.naver.com/"]] },
        // V22.9.104 L-2(커밋 B): 만 14세 미만도 쓸 수 있다. 서비스 제공에 필요한 처리(제15조제1항제4호)만 하고 동의를 근거로 하는 처리는 하지 않으며,
        // 알리는 글은 쉬운 말로 쓴다(제22조의2제3항). 법정대리인의 열람·정정·삭제·처리정지 요청은 7절 보호책임자 연락처로 받는다.
        { title: "9. 만 14세 미만 아동의 개인정보", paragraphs: ["만 14세 미만 아동도 말해가계부를 쓸 수 있습니다. 가계부 기록과 로그인처럼 서비스를 쓰는 데 꼭 필요한 개인정보만 처리합니다. 이 처리는 서비스 이용 계약을 지키는 데 필요한 처리(개인정보 보호법 제15조제1항제4호)라서 따로 동의를 받지 않습니다.", "만 14세 미만 아동의 개인정보로는 꼭 필요하지 않은 정보를 모으거나 이름을 공개하는 일처럼 동의를 받아야 하는 처리를 하지 않습니다. 그런 처리가 필요하면 그 처리에서만 나이를 확인하고 법정대리인(부모 등 보호자)의 동의를 받습니다.", "아동에게 알리는 내용은 알기 쉬운 말로 씁니다(개인정보 보호법 제22조의2제3항).", "법정대리인은 아동의 개인정보를 보거나, 고치거나, 지우거나, 처리를 멈추라고 요청할 수 있습니다. 7절의 개인정보 보호책임자 이메일로 요청하면 법정대리인인지 확인한 뒤 지체 없이 처리합니다."] },
        { title: "10. 개인정보의 파기 절차와 방법", paragraphs: ["보유기간이 끝나거나 처리 목적을 이룬 개인정보는 지체 없이 파기합니다. 다른 법령에 따라 보존해야 하면 다른 정보와 분리해 그 기간 동안만 보관합니다.", "파기 절차: 파기할 개인정보를 정하고 개인정보 보호책임자의 확인을 거쳐 파기합니다. 파기 방법: 전자 파일은 복구할 수 없도록 데이터베이스에서 삭제합니다. 개인정보를 종이로 출력해 두지 않으며, 출력한 것이 있으면 분쇄하거나 소각합니다.", "거래 변경 이력(고치거나 지운 거래의 바뀌기 전 내용)은 실행 취소와 복구를 위해 보관하며, 180일이 지나면 자동으로 삭제합니다.", "사용자가 내려받은 백업 파일은 사용자 기기에 저장되므로 사용자가 직접 지워야 합니다. 장애에 대비해 데이터베이스 사본을 만드는 경우 운영자만 접근하게 하고, 원본에서 지운 정보는 사본의 보관 기간이 끝날 때 함께 지웁니다."] },
        { title: "11. 권익침해 구제 방법", paragraphs: ["개인정보 침해에 대한 신고나 상담이 필요하면 아래 기관에 문의할 수 있습니다."], bullets: ["개인정보침해신고센터(한국인터넷진흥원): privacy.kisa.or.kr, 국번 없이 118", "개인정보분쟁조정위원회: www.kopico.go.kr, 1833-6972", "대검찰청 사이버수사과: www.spo.go.kr, 국번 없이 1301", "경찰청 사이버수사국: ecrm.police.go.kr, 국번 없이 182"] },
        { title: "12. 개인정보처리방침의 변경", paragraphs: ["이 방침을 바꾸면 시행 7일 전부터 서비스 화면에 알립니다. 수집 항목이나 이용 목적이 늘어나는 것처럼 이용자 권리에 중요한 변경은 시행 30일 전부터 알립니다. 동의 절차나 보호 조치를 더하거나 처리 내용을 더 자세히 적는 것처럼 이용자에게 불리하지 않은 변경은 알린 날부터 적용할 수 있습니다.", POLICY_NOTICE_DATE === POLICY_REVISION_DATE ? `이 개정 방침은 ${policyDateLabel(POLICY_NOTICE_DATE)}에 알리고 같은 날부터 시행합니다. 이번 개정은 단톡방에서 기록뿐 아니라 조회나 설명서 보기로 봇을 불러도 그 방의 공동 가계부를 준비하는 지금의 동작에 맞춰 1절의 단톡방 연결키 설명을 고치고, 이용약관·개인정보처리방침 안내를 단톡방의 설명서 첫 화면과 봇만 불렀을 때의 인사(인사에는 이용약관 안내만)에 늘 두고 카카오톡 챗봇을 처음 쓸 때의 답(1:1 첫 기록으로 개인 가계부를 준비하는 답, 단톡방 가계부를 준비하거나 그 가계부에 들어가는 답)에도 붙인 것이어서, 처리하는 개인정보 항목과 목적이 그대로인 이용자에게 불리하지 않은 변경입니다. 다만 처음 쓸 때의 답이 늦어지는 등 일부 답에는 안내가 붙지 않을 수 있습니다. 같은 날 개정에는 후원 확인 방법도 들어 있습니다. 후원을 확인할 때 로그인 이름 대신 ‘내 계정·보안’ 에 보이는 회원 번호를 받도록 하면서 회원 번호와 그 번호가 가리키는 계정을 6절 표에 더하고, 후원 확인 때 받는 정보와 보관 기간을 6절 표에 적고, 후원자 포인트 색 쿠키(ab_sp)를 쿠키 목록에 더했습니다. 회원 번호는 계정마다 이미 있는 내부 식별값으로 만든 번호이고 이용자에게서 새로 받는 정보가 없으며 쓰는 곳도 후원 확인과 문의뿐이어서, 이것도 이용자에게 불리하지 않은 변경입니다.` : `이 개정 방침은 ${policyDateLabel(POLICY_NOTICE_DATE)}에 알리고 ${policyDateLabel(POLICY_REVISION_DATE)}부터 시행합니다.`, "후원자 배지와 포인트 색, 공개 명단을 없앴습니다. 이에 맞춰 6절 표의 후원 줄에서 공개 명단에 올릴 이름을 빼고 확인 기록을 후원 확인과 그 문의에만 쓴다고 고쳤으며, 쿠키 목록에서 후원자 포인트 색 쿠키를 뺐습니다. 처리하는 항목과 쓰는 곳이 줄어드는 변경이라 이용자에게 불리하지 않으며, 알린 날부터 적용합니다.", `${policyDateLabel(POLICY_PURPOSE_REVISION_DATE_V229146)}에 시행하는 개정은 처리 목적(1절)에 집계한 이용 통계를 서비스 안내 글에 공개하는 목적을 더하고 그 내용을 2절에 적은 것입니다. 이용 목적이 늘어나는 변경이라 시행 30일 전부터 이 방침 맨 위에 알리고, 시행 전에는 이 목적으로 통계를 공개하지 않습니다. 처리하는 항목과 보유기간은 그대로입니다.`] },
        { title: "13. 안전성 확보 조치", bullets: ["가계부별 권한 확인", "HTTPS 통신", "관리자 경로와 사용자 경로 분리", "중복 요청 방지", "민감 문자열 마스킹", "백업·복구 전 확인 절차"] },
      ],
    },
    terms: {
      title: "서비스 이용약관",
      description: "말해가계부의 서비스 목적, 사용자 책임, 공동 가계부 권한, 데이터 관리, 광고와 서비스 변경 기준을 안내합니다.",
      eyebrow: revision,
      intro: "본 약관은 말해가계부를 이용할 때 서비스와 사용자 사이의 기본 기준을 설명합니다. 사용자는 최신 약관과 개인정보처리방침을 확인한 뒤 서비스를 이용합니다.",
      sections: [
        { title: "1. 서비스 목적", paragraphs: ["말해가계부는 사용자가 직접 입력한 생활 수입·지출을 개인 또는 공동 가계부 단위로 기록하고 예산·요약·분석·백업 기능을 제공하는 서비스입니다.", "금융상품, 투자, 세무, 법률 자문을 제공하지 않으며 서비스의 계산값은 생활 기록을 돕는 참고자료입니다."] },
        { title: "2. 사용자 책임", paragraphs: ["사용자는 입력한 금액, 날짜, 결제수단, 메모와 분류의 정확성을 확인해야 합니다. 계정, 초대코드와 접근 수단을 안전하게 관리하고 다른 사람의 정보를 권한 없이 입력해서는 안 됩니다.", "로그인 이름으로 새 계정을 만들 때는 이용약관 동의 칸을 체크합니다. 카카오 로그인과 카카오톡에서 여는 가계부는 서비스를 이용하면 이용약관에 동의한 것으로 보며, 로그인 화면과 가계부 홈의 안내 줄, 단톡방의 설명서 첫 화면과 봇만 불렀을 때의 인사(인사에는 이용약관만)에서 이용약관과 개인정보처리방침을 볼 수 있습니다. 카카오톡 챗봇을 처음 쓸 때의 답(1:1 첫 기록으로 개인 가계부를 준비할 때, 단톡방 가계부를 준비하거나 그 가계부에 들어갈 때)에도 같은 안내를 붙이지만, 답이 늦어지는 등 일부 답에는 붙지 않을 수 있습니다. 만 14세 미만도 이용할 수 있으며, 아동의 개인정보는 개인정보처리방침 9절에 따라 처리합니다."] },
        { title: "3. 공동 가계부와 권한", paragraphs: ["가계부 소유자와 관리자는 참여자 초대, 승인, 역할과 표시 이름을 관리할 수 있습니다. 참여자는 부여된 권한 범위에서 조회·기록·수정 기능을 사용합니다.", "가계부가 연결되지 않은 단톡방에서는 그 방의 공동 가계부가 준비되는 호출을 처음 한 사람이 소유자가 되고, 그 뒤 같은 방에서 봇을 부르거나 기록한 사람은 승인 없이 구성원이 됩니다. 기록뿐 아니라 조회나 설명서 보기로 불러도 가계부를 준비하거나 참여하지만, 가계부 만들기·참여·연결·전환처럼 어느 가계부를 쓸지 정하는 명령이나 메뉴·개인정보 안내처럼 안내만 보는 일부 명령을 보낸 경우에는 준비하거나 참여하지 않습니다(가계부가 아직 없는 방에서는 ‘초대’ 명령으로도 준비하지 않으며, 삭제·연결 해제 이력이 있는 방은 자동으로 다시 만들지 않습니다). 또한 그 가계부에서 나갔거나 내보내진 사람은 자동으로 다시 참여하지 않으며, 조회 전용·이용 제한 권한은 봇을 불러도 바뀌지 않습니다. 소유자는 웹 ‘참여자·초대’에서 관리자·구성원에게 소유자를 넘길 수 있습니다. 기존 가계부를 연결하려면 해당 가계부의 소유자 또는 관리자 권한이 필요합니다. 연결을 변경할 때에는 현재 연결된 가계부의 관리 권한도 확인합니다. 기록 전 가계부 이름과 공유 범위를 확인해야 합니다."] },
        { title: "4. 데이터 수정·삭제와 백업", paragraphs: ["사용자는 거래와 설정을 수정·삭제할 수 있으며 중요한 변경 전 백업을 권장합니다. 웹과 카카오톡에서 기록 한 건을 지우면 확인 단계 없이 바로 지워지며, 일정 시간 안에는 웹 화면의 ‘되돌리기’나 카카오톡 답에 나온 ‘복구 01번’ 같은 말로 되살릴 수 있습니다. 가계부를 영구 삭제할 때는 본인 확인을 거칩니다. 가져오기와 일괄 수정은 확인 절차를 제공하지만 모든 실수를 자동 복원한다고 보장하지 않습니다."] },
        { title: "5. 서비스 제한과 장애", paragraphs: ["보안, 과도 요청, 점검, 외부 서비스 장애 또는 법적 필요가 있는 경우 일부 기능을 일시 제한할 수 있습니다. 중복 저장과 데이터 손상을 줄이는 것을 우선하며 장애가 발생하면 안전 안내와 재시도 방법을 제공합니다."] },
        { title: "6. 광고와 외부 링크", paragraphs: ["서비스 운영 과정에서 광고 또는 외부 링크가 표시될 수 있으며 광고는 서비스 콘텐츠와 구분합니다.", "외부 사이트의 내용과 거래에는 해당 제공자의 정책이 적용됩니다."] },
        { title: "7. 약관 변경", paragraphs: ["서비스 운영이나 법령 변경에 따라 약관을 변경할 수 있으며 중요한 변경은 적용 전에 서비스 화면을 통해 안내합니다."] },
      ],
    },
    cookies: {
      title: "쿠키 및 광고 기술 안내",
      description: "말해가계부의 필수 쿠키, 광고 쿠키, 브라우저 설정과 광고 개인화와 쿠키 관리 방법을 안내합니다.",
      eyebrow: "서비스 이용과 광고를 구분",
      intro: "쿠키는 웹사이트가 브라우저에 저장하는 작은 정보입니다. 말해가계부는 로그인과 보안에 필요한 쿠키를 사용할 수 있으며, 광고 기능을 활성화한 경우 제3자 광고 쿠키가 사용될 수 있습니다.",
      sections: [
        { title: "필수 쿠키", paragraphs: ["로그인 세션 유지, 요청 위조 방지, 사용자 화면 설정과 보안 기능에 필요한 쿠키입니다. 필수 쿠키를 차단하면 로그인이나 가계부 기능이 정상 작동하지 않을 수 있습니다."] },
        adfit ? { title: "광고 및 측정 기술", paragraphs: [adsPolicyText(env, "cookies"), adsPolicyText(env, "cookies-control")], links: adsPolicyLinks(env) } : { title: "광고 및 측정 기술", paragraphs: [adsPolicyText(env, "cookies") || "현재 공개 페이지에서는 Google 광고 실행 코드와 광고 쿠키를 사용하지 않습니다. 향후 광고 기능을 활성화하면 Google과 제3자 광고 사업자가 쿠키와 유사 기술을 사용해 광고를 제공하고 성과를 측정할 수 있습니다.", "사용자는 Google 광고 설정과 브라우저의 사이트별 쿠키 설정을 통해 광고 개인화와 저장된 쿠키를 관리할 수 있습니다."], links: [...adsPolicyLinks(env), ["Google 쿠키 사용 안내", "https://policies.google.com/technologies/cookies?hl=ko"], ["Google 광고 및 데이터 이용 안내", "https://policies.google.com/technologies/ads?hl=ko"], ["Google 개인정보처리방침", "https://policies.google.com/privacy?hl=ko"]] },
        // V22.9.142 E4: 공개 화면에서만 허용한 Cloudflare Web Analytics(쿠키 없음)를 알린다. 방침·약관과 동의 기준일(POLICY_REVISION_DATE)은 그대로다.
        { title: "방문 측정", paragraphs: ["로그인 없이 읽는 안내·생활비 글 화면에서는 Cloudflare Web Analytics로 화면별 방문 수와 화면을 불러오는 데 걸린 시간을 셉니다. 이 측정은 쿠키나 브라우저 저장소를 쓰지 않고 방문자 한 사람을 구별하는 값을 만들지 않습니다(Cloudflare 안내 기준). 로그인 화면과 가계부 화면에서는 측정 스크립트가 실행되지 않게 막아 두었습니다.", "공개 화면의 [단톡방에 초대하기] 단추는 어느 화면의 단추를 눌렀는지와 누른 횟수를 날짜별 합계로 셉니다. 한 화면에서 거듭 누르면 한 번으로 셉니다. 누른 사람을 알아볼 수 있는 정보나 IP 주소는 이 합계에 적지 않으며, 이 집계를 위해 쿠키를 만들지 않습니다."] },
        { title: "쿠키 관리", bullets: ["브라우저 설정에서 쿠키 확인·삭제", "사이트별 쿠키 허용 또는 차단", adfit ? "카카오 맞춤형 광고 안내 확인" : "Google 광고 및 개인정보 안내 확인", "공용 기기 사용 후 로그아웃"] },
        ...(adfit ? [] : [{ title: "지역별 동의", paragraphs: ["유럽경제지역, 영국, 스위스 등 별도의 동의 요건이 적용되는 지역에 광고를 제공할 경우 Google이 요구하는 인증된 동의 관리 플랫폼과 관련 절차를 적용합니다."] }]),
      ],
    },
  };
  const config = nluOpsConfig(env);
  catalog.privacy.sections[1].paragraphs.push(config.failure_samples_enabled
    ? `현재 별도 실패 사례 저장은 활성화되어 있으며 설정된 보관 기준은 ${config.retention_days}일입니다. 문장 저장은 ${config.store_redacted_text ? "마스킹한 일부 문장을 포함하도록 설정되어 있습니다" : "비활성화되어 있습니다"}. 기간이 지난 사례는 정리 대상이며 실제 정리 완료 시점은 운영 작업에 따라 달라질 수 있습니다.`
    : "현재 별도 실패 사례의 영구 저장 기능은 비활성화되어 있습니다. 마스킹한 실패 문장의 임시 메모리 기록과 거래 입력 원문 보관은 이 설정과 별개입니다.");
  // V22.9.146 B5: 집계 통계 공개 문단은 실패 사례 설정 문장 뒤에 둔다(그 문장의 ‘이 설정’ 이 통계 문단을 가리키지 않게 — 독립 검토).
  catalog.privacy.sections[1].paragraphs.push(publicPolicyPurposeParagraphV229146());
  for (const key of ["privacy", "terms", "cookies"]) {
    catalog[key].type = "WebPage";
    catalog[key].updated = "2026-10-11";
  }
  // V22.9.95 R-9: 이번 판에 고친 방침·약관은 수정일이 개정 공고일(화면에 올린 날)이다(쿠키 안내는 그대로).
  // V22.9.146 B5: 방침은 이용 목적 추가 개정을 알리는 문단·알림 상자를 더해 수정일이 그 글을 고친 날이다(약관은 그대로).
  // V22.9.173: 후원 줄·쿠키 목록·12절을 고쳐 수정일을 그날로 옮겼다.
  catalog.privacy.updated = SUPPORT_REWARDS_REMOVED_DATE_V229173;
  // V22.9.142 E4: 쿠키 안내는 ‘방문 측정’ 절을 더해 수정일이 2026-11-24 였다. V22.9.192: 그 절에 초대 단추를 누른 수 문단을 더해 그날로 옮겼다(방침·약관 날짜는 그대로).
  catalog.cookies.updated = ROOM_DOOR_GUIDE_DATE_V229192;
  catalog.terms.updated = POLICY_NOTICE_DATE;
  // V22.9.74: 생활비 가이드 글(12편 + 20편)에 분류·작성일을 붙이고, 글 목록 허브와 사이트맵 절을 그 목록으로 만든다.
  publicNormalizeLivingArticles(catalog);
  enrichPublicWorksheetsV229106(catalog);
  const articleIndex = publicArticleIndex(catalog);
  // V22.9.140: 첫 화면 ‘처음이라면 이 글부터’ 는 처음 읽을 순서로 고른 8편(living-cost-articles-v22974.js) + 전체 목록 링크다(V22.9.104 A-2 의 ‘최근 글’ 을 바꿨다).
  // 첫 화면 수정일(화면·JSON-LD·사이트맵 lastmod)은 그 글들의 가장 늦은 수정일보다 이르지 않게 올린다(목록 글을 고치면 첫 화면 목록 제목도 바뀔 수 있으므로).
  const homeStarter = safeArray(catalog.home?.sections).find((section) => section.title === "처음이라면 이 글부터");
  if (homeStarter) {
    const starter = publicArticleStarter(articleIndex);
    homeStarter.links = [...starter.map((item) => [item.title, item.path]), ["생활비 가이드 글 전체 목록 보기", "/articles"]];
    catalog.home.updated = starter.reduce((latest, item) => (item.updated > latest ? item.updated : latest), catalog.home.updated);
  }
  catalog.articles = publicArticlesHubPage(articleIndex);
  const siteMapArticles = safeArray(catalog["site-map"]?.sections).find((section) => section.title === "생활비 가이드 글");
  if (siteMapArticles) siteMapArticles.links = publicArticleSiteMapLinks(articleIndex);
  // V22.9.95 후원: 후원 안내(/support). V22.9.173: 공개 명단을 없애 DB 를 읽지 않는다.
  catalog.support = publicSupportPageV22995(env);
  return catalog;
}

function publicArticleCards(cards = []) {
  return `<ul class="pubCards">${safeArray(cards).map((item) => `<li><a href="${escapeHtml(item.path)}">${escapeHtml(item.title)}</a><p>${escapeHtml(item.description)}</p><small>작성 ${escapeHtml(item.published)}${item.updated !== item.published ? ` · 수정 ${escapeHtml(item.updated)}` : ""}${item.worksheet ? " · 계산표 포함" : item.miniCalculator ? " · 미니 계산기 포함" : ""}</small></li>`).join("")}</ul>`;
}

function publicArticleExtras(page = {}, living = false) {
  const summary = living && safeArray(page.summary).length ? `<aside class="pubSummary" aria-label="핵심 요약"><b>핵심 요약</b><ul>${page.summary.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></aside>` : "";
  const sources = living && safeArray(page.sources).length ? `<section class="pubSection pubSources" id="sources"><h2>참고 자료</h2><ul>${page.sources.map(([label, href]) => `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a><span class="pubSourceHost">${escapeHtml(publicSourceHost(href))}</span></li>`).join("")}</ul><p>공식 자료는 개정될 수 있으므로 최신 기준은 각 기관의 안내를 우선합니다. 글의 수정일은 이 글을 마지막으로 고친 날입니다.</p></section>` : "";
  const service = living && safeArray(page.serviceNote).length ? `<aside class="pubService"><b>말해가계부에서는</b>${page.serviceNote.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}</aside>` : "";
  const related = living && safeArray(page.related).length ? `<aside class="pubRelated"><b>함께 읽을 글</b>${publicContentLinks(page.related)}</aside>` : "";
  return { summary, sources, service, related };
}

function publicSourceHost(href = "") {
  try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return ""; }
}

// V22.9.97 후원 지표: /support 의 송금·오픈채팅 단추는 경유 주소(/support/go/<kind>)지만 바깥 화면으로 가므로 바깥 링크처럼 새 창 + noopener 다.
function publicContentLinks(links = []) {
  return `<div class="pubLinks">${safeArray(links).map(([label, href]) => `<a href="${escapeHtml(href)}"${/^(?:https?:\/\/|\/support\/go\/)/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(label)}<span aria-hidden="true"> →</span></a>`).join("")}</div>`;
}

// V22.9.124 (UI/UX 기준 점검): 열이 넷 이상인 표(개인정보 항목·위탁 표, /demo 의 예제 거래 표 등)는 390px 화면에서 옆으로 밀어야 했다.
// 600px 이하에서는 줄마다 카드로 쌓고 칸 위에 그 열의 머리글을 보인다. 표와 칸의 마크업은 그대로 둔다 — 감싸개에 표식(data-stack)만 달고,
// 칸 위 머리글은 그 표에만 걸리는 CSS(content)로 만든다(공개 화면의 글과 표 구조는 바꾸지 않는다). 규칙은 그런 표가 있는 화면에만 싣는다
// (첫 화면은 36 KiB 예산이고, 다른 공개 화면의 바이트도 그대로 둔다). 머리글 줄(thead)은 화면에서만 감춰 읽어 주는 도구에는 남는다.
const PUBLIC_DEMO_TABLE_HEADERS_V229124 = ["날짜", "분류", "내용", "지출액"];
const PUBLIC_TABLE_STACK_RULES_V229124 = '.pubTableWrap[data-stack]{overflow:visible;border:0;border-radius:0;background:none}.pubTableWrap[data-stack] .pubTable,.pubTableWrap[data-stack] .pubTable tbody{display:block;width:100%}.pubTableWrap[data-stack] .pubTable caption{display:block;padding:0 0 10px}.pubTableWrap[data-stack] .pubTable thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.pubTableWrap[data-stack] .pubTable tbody tr{display:block;margin:0 0 12px;padding:14px 16px;border:1px solid #dce3ef;border-radius:14px;background:#fff}.pubTableWrap[data-stack] .pubTable tbody th,.pubTableWrap[data-stack] .pubTable tbody td{display:block!important;width:auto!important;min-width:0!important;padding:0!important;border:0!important;background:none!important}.pubTableWrap[data-stack] .pubTable tbody td{margin-top:10px}.pubTableWrap[data-stack] .pubTable tbody th::before,.pubTableWrap[data-stack] .pubTable tbody td::before{display:block;font-size:12px;font-weight:700;color:#596579}';
// /demo 계산 입력칸: ab-uiux 의 ‘.abV2281 input…{font-size:inherit!important}’ 가 16px 규칙을 덮어 13px 이었다(iOS 는 16px 미만 입력칸을 누르면 화면을 확대한다).
const PUBLIC_DEMO_INPUT_CSS_V229124 = '.pubDemo .pubDemoInputs label>input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"]){font-size:16px!important}';
function publicTableStacksV229124(table) {
  return !!table && safeArray(table.headers).length >= 4;
}
function publicTableStackLabelCssV229124(table, id) {
  if (!publicTableStacksV229124(table)) return "";
  // 머리글은 CSS 문자열 안에 들어간다. 따옴표·역슬래시·꺾쇠·줄바꿈은 뺀다(지금 머리글에는 없다).
  const text = (label) => String(label || "").split("").filter((ch) => !'"<>'.includes(ch) && ch.charCodeAt(0) !== 92 && ch.charCodeAt(0) >= 32).join("");
  // 줄의 첫 칸은 th(scope=row), 나머지는 td 다. :is() 를 쓰지 않는다 — 모르는 브라우저가 이 규칙만 버리면 머리글 줄은 감춰지고 칸은 표 그대로 남아 잘린다.
  return table.headers.map((label, index) => `.pubTableWrap[aria-labelledby="${id}"] tbody ${index === 0 ? "th" : `td:nth-child(${index + 1})`}::before{content:"${text(label)}"}`).join("");
}

// V22.9.143 D1: 업데이트 소식 목록. 달마다 절 하나(h2), 묶음마다 날짜·제목(h3)·판 번호·바뀐 것 목록. 묶음의 쪽 안 앵커 id 는 그 묶음의 가장 새 판 번호
// (V22.9.141 → v229141)이고 RSS 항목의 링크다. 글자 크기·굵기는 V22.9.125 눈금(18px·700) 안에서 고른다. 규칙은 이 화면에만 싣는다.
const PUBLIC_UPDATES_CSS_V229143 = ".pubUpdate{margin:0 0 24px}.pubUpdate h3{margin:0 0 4px;font-size:18px;font-weight:700;line-height:1.5}.pubUpdate .pubMeta{margin:0 0 8px}.pubUpdate h4{margin:12px 0 4px;font-size:14px;font-weight:700;line-height:1.5}";
function publicUpdateIdV229143(entry = {}) {
  const newest = [...safeArray(entry.versions)].sort((a, b) => Number(String(b).split(".")[2]) - Number(String(a).split(".")[2]))[0] || "";
  return `v${String(newest).replace(/[^0-9]/g, "")}`;
}
// 판 번호 표시: 셋 이상 이어지면 ‘V22.9.45~V22.9.62’, 둘이거나 떨어져 있으면 ‘ · ’ 로 잇는다(묶음의 판 번호는 모두 V22.9.N 꼴 — 검사가 확인).
function publicUpdateVersionsLabelV229143(versions = []) {
  const runs = [];
  for (const n of safeArray(versions).map((v) => Number(String(v).split(".")[2])).filter(Number.isInteger).sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (b - a >= 2 ? `V22.9.${a}~V22.9.${b}` : a === b ? `V22.9.${a}` : `V22.9.${a} · V22.9.${b}`)).join(" · ");
}
function publicUpdatesListV229143(entries = []) {
  const months = new Map();
  for (const entry of safeArray(entries)) {
    const month = String(entry.date).slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(entry);
  }
  return [...months].map(([month, list]) => `<section class="pubSection pubUpdates" id="m-${month}"><h2>${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월</h2>${list.map((entry) => {
    const day = entry.label || `${Number(entry.date.slice(5, 7))}월 ${Number(entry.date.slice(8, 10))}일`;
    const items = safeArray(entry.items);
    const howto = safeArray(entry.howto);
    return `<div class="pubUpdate" id="${publicUpdateIdV229143(entry)}"><h3><time datetime="${escapeHtml(entry.label ? entry.date.slice(0, 7) : entry.date)}">${escapeHtml(day)}</time> · ${escapeHtml(entry.title)}</h3><p class="pubMeta">${escapeHtml(publicUpdateVersionsLabelV229143(entry.versions))}</p>${items.length ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}${publicUpdateHowtoV229174(howto)}</div>`;
  }).join("")}</section>`).join("");
}
// V22.9.174: 묶음의 ‘이렇게 쓰세요’(howto) — 바뀐 것 목록 뒤에 소제목과 목록. 줄이 없으면 아무것도 그리지 않는다(앞 묶음들의 화면 그대로).
function publicUpdateHowtoV229174(howto = []) {
  const lines = safeArray(howto);
  return lines.length ? `<h4>이렇게 쓰세요</h4><ul class="pubHowto">${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : "";
}
// RSS 설명 = 바뀐 것 줄, ‘이렇게 쓰세요’ 줄이 있으면 그 뒤에 ‘이렇게 쓰세요:’ 와 그 줄들(V22.9.174).
function publicUpdateFeedTextV229174(entry = {}) {
  const howto = safeArray(entry.howto);
  return [...safeArray(entry.items), ...(howto.length ? ["이렇게 쓰세요:", ...howto] : [])].join(" ");
}
// RSS 2.0. 날짜만 있으므로 그날 09:00 KST(= 00:00 UTC)로 적는다(기간 묶음은 끝날). 항목 링크는 쪽 안 앵커, guid 는 바뀌지 않는 판 번호 표식.
function publicUpdatesRfc822V229143(date) {
  return new Date(`${date}T09:00:00+09:00`).toUTCString();
}
function handlePublicUpdatesFeedV229143(env = {}, url = null) {
  const origin = publicBaseUrl(env, url);
  const items = PUBLIC_UPDATES_V229143.map((entry) => {
    const id = publicUpdateIdV229143(entry);
    return `  <item>
    <title>${escapeHtml(`${entry.title} (${publicUpdateVersionsLabelV229143(entry.versions)})`)}</title>
    <link>${escapeHtml(`${origin}/updates#${id}`)}</link>
    <guid isPermaLink="false">malhaebook-update-${id}</guid>
    <pubDate>${publicUpdatesRfc822V229143(entry.date)}</pubDate>
    <description>${escapeHtml(publicUpdateFeedTextV229174(entry))}</description>
  </item>`;
  }).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>말해가계부 업데이트 소식</title>
  <link>${escapeHtml(`${origin}/updates`)}</link>
  <atom:link href="${escapeHtml(`${origin}/updates.xml`)}" rel="self" type="application/rss+xml"/>
  <description>말해가계부가 판마다 바꾼 것 가운데 이용자가 보게 되는 변화를 최신순으로 적습니다.</description>
  <language>ko</language>
  <lastBuildDate>${publicUpdatesRfc822V229143(PUBLIC_UPDATES_V229143[0]?.date || "2026-11-24")}</lastBuildDate>
${items}
</channel>
</rss>
`;
  return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
}

function publicContentTable(table, id) {
  if (!table) return "";
  return `<div class="pubTableWrap" role="region" aria-labelledby="${id}" tabindex="0"${publicTableStacksV229124(table) ? ' data-stack="1"' : ""}><table class="pubTable"><caption id="${id}">${escapeHtml(table.caption)}</caption><thead><tr>${table.headers.map((label) => `<th scope="col">${escapeHtml(label)}</th>`).join("")}</tr></thead><tbody>${table.rows.map((row) => `<tr>${row.map((cell, index) => index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

// V22.9.139: /demo 의 한 줄 기록 예시는 카카오톡 봇이 쓰는 해석기(parseTransaction)로 이 화면을 만들 때 읽은 결과다.
// 브라우저에서 따로 읽는 체험 칸은 두지 않는다 — 실제 봇과 다르게 읽으면 안 된다(사용자 11-22, 계획 2절·B6).
const PUBLIC_PARSER_EXAMPLES_V229139 = Object.freeze([
  "점심 김치찌개 11,000원 신한카드",
  "저녁 3만5천원",
  "302호 관리비 230000원",
  "택시 14,500원 카카오페이",
  "마트 장보기 52,300원 체크카드",
  "넷플릭스 구독 13,500원 현대카드",
  "월급 320만원",
]);
function publicParserExampleRowsV229139() {
  return PUBLIC_PARSER_EXAMPLES_V229139.map((text) => {
    const parsed = parseTransaction(text, {});
    if (!parsed || parsed.ok === false) return [text, "다시 물어봄", "-", "-", "-", "-"];
    return [text, parsed.type === "income" ? "수입" : "지출", `${Number(parsed.amount).toLocaleString("ko-KR")}원`, parsed.category || "-", parsed.payment_method || "-", parsed.memo || "-"];
  });
}
// 열이 여섯이라 휴대폰 폭에서는 줄마다 카드로 쌓인다(V22.9.124 규칙 — 머리글 규칙은 페이지 스타일에서 같은 머리글로 만든다).
const PUBLIC_PARSER_EXAMPLE_HEADERS_V229139 = Object.freeze(["보낸 문장", "구분", "금액", "분류", "결제수단", "메모"]);
function renderPublicParserExamples() {
  return `<section class="pubSection" id="kakao-examples" aria-labelledby="kakao-examples-title"><h2 id="kakao-examples-title">카카오톡에 이렇게 보내면 이렇게 기록돼요</h2><p>아래 결과는 카카오톡 봇이 기록할 때 쓰는 해석 코드로 이 화면을 만들 때 읽은 값입니다. 날짜를 적지 않은 문장은 보낸 날로 기록합니다.</p>${publicContentTable({ caption: "보낸 문장과 기록 결과", headers: PUBLIC_PARSER_EXAMPLE_HEADERS_V229139, rows: publicParserExampleRowsV229139() }, "kakao-examples-table")}${publicContentLinks([[`문장 ${kakaoSentenceCountV229145()}개의 실제 저장 결과: 카카오톡 문장 사전`, "/kakao-sentences"]])}</section>`;
}

function renderPublicDemo() {
  const rows = publicDemoRows();
  const result = publicDemoSummary(rows, 300000, 100000);
  const metrics = [["total", "전체 지출"], ["budget", "분류 예산 합계"], ["covered", "예산 적용 사용액"], ["uncovered", "예산 밖 지출"], ["remaining", "남은 예산"], ["over", "초과액"]];
  return `<section class="pubDemo" id="example" aria-labelledby="demo-title"><div class="pubDemoHeading"><div><span class="pubEyebrow">예시 데이터 · 2026년 9월의 네 기록</span><h2 id="demo-title">예산을 바꾸면 어떻게 될까요?</h2></div><p>실제 가계부에는 저장되지 않습니다.</p></div>
<dl class="pubMetrics">${metrics.map(([key, label]) => `<div><dt>${label}</dt><dd id="demo-${key}">${result[key].toLocaleString("ko-KR")}원</dd></div>`).join("")}</dl><p class="pubDemoRate">예산 사용률 <strong id="demo-rate">${result.rate}%</strong></p>
<form id="public-demo-form" hidden><fieldset><legend>분류별 예산 바꿔 보기</legend><div class="pubDemoInputs"><label for="demo-food">식비 예산 (원)<input id="demo-food" inputmode="numeric" value="300,000" autocomplete="off" aria-describedby="demo-help"/></label><label for="demo-transport">교통 예산 (원)<input id="demo-transport" inputmode="numeric" value="100,000" autocomplete="off" aria-describedby="demo-help"/></label><button class="pubBtn" type="submit">예산 다시 계산</button><button class="pubBtn secondary" type="button" id="demo-reset">처음 예제로</button></div><p id="demo-help">0원부터 10억원까지 입력할 수 있습니다. 0원인 분류는 예산 비교에서 제외됩니다.</p></fieldset></form><p id="demo-status" role="status" aria-live="polite" aria-atomic="true">식비와 교통비만 예산과 비교합니다. 의료비 30,000원은 예산 밖 지출입니다.</p><noscript><p>현재 기본 예제와 계산 결과를 보고 있습니다. 예산 금액을 바꾸려면 브라우저의 JavaScript를 켜세요.</p></noscript>
${publicContentTable({ caption: "예제에 사용한 거래 목록", headers: PUBLIC_DEMO_TABLE_HEADERS_V229124, rows: rows.map((row) => [row.date, row.category, row.memo, `${row.amount.toLocaleString("ko-KR")}원`]) }, "demo-table")}</section><script>(${publicDemoClient.toString()})(${publicDemoSummary.toString()},${JSON.stringify(rows)});</script>${renderPublicParserExamples()}`;
}

// V22.9.87 T-21: 공개 첫 화면과 /demo 위쪽의 앱 화면 미리보기(가상 데이터, 읽기 전용). 앱 홈 예산 카드(T-12, my/mobile-home.js)와
// 거래 행(T-13, my/home-sections.js 행 + V5 동그라미)과 같은 클래스·마크업이다. 링크·버튼·폼·스크립트가 없어 서버 요청·쿠키·저장이 없다.
// 숫자는 QA 픽스처 홈과 같은 예(예산 1,230,000원·예산 쓴 돈 248,600원 → 981,400원·20%)를 10월 12일(31일 중 39%)로 옮겼다.
// 하루 금액은 앱 규칙대로 981,400 ÷ 오늘 포함 남은 20일 = 49,070원. 문장 틀은 앱 속도 문장(T-12)과 같다 — 앱 문장이 바뀌면 함께 바꾼다
// (validate-public-brand-v22987 이 앱 문장 틀·계산과 대조한다).
// V22.9.89 U-04: 앱은 남은 날이 5일 이하이거나 하루 금액이 최근 7일 하루 평균의 3배를 넘으면 ‘남은 N일, 예산이 넉넉해요.’라고 짧게 말한다.
// 두 미리보기는 하루 금액을 권하는 지금 문장 갈래다(/demo 는 9월 11~17일 지출 30,000원 → 3배 12,857원 ≥ 하루 12,500원, 검사가 확인한다).
// 월말 문장(U-03)과 오늘 쓴 돈 줄은 미리보기에 두지 않는다.
// /demo 는 바로 아래 예산 계산 예제(2026년 9월 네 기록, 식비 300,000·교통 100,000원 예산)를 9월 17일에 웹 홈으로 본 모습이다(사용자 결정
// 2026-10-29: 광고를 두는 공개 화면에서 위 미리보기와 아래 예제의 숫자가 달라 읽는 사람이 헷갈렸다 — AdSense 심사도 이 화면을 본다).
// 숫자는 계산 예제와 같은 함수(publicDemoRows·publicDemoSummary)에서 나온다. 분류별 예산이라 앱 홈처럼 예산을 잡은 분류의 지출(225,000원)만
// 사용률에 넣고 의료비는 둘째 줄 ‘예산 안 정한 지출’로 적는다(my/mobile-home.js budgetUncovered, V22.9.89 U-02 에서 옛 ‘예산 밖’·‘지출’ 이름을 바꿈). 경과율 17 ÷ 30 = 57% 가 사용률 56% 보다 커서
// 앱의 ‘만 썼어요’ 문장이고(검사가 갈래를 확인한다), 하루 금액은 175,000 ÷ 오늘 포함 남은 14일 = 12,500원이다. 거래 행은 최근 세 기록이다.
// V22.9.146 애드센스 B4: 첫 화면의 미리보기 그림은 예시 데이터로 찍은 실제 화면 사진(public/real-screens-v229146.js)으로 바꿨다.
// 이 그림은 /demo 위쪽에만 남는다(위 설명의 첫 화면 갈래·숫자는 V22.9.87~145 기록이다).
// V22.9.150: 앱 홈이 ‘흐름이 보이는 장부’ 로 바뀌어 이 미리보기도 새 머리 카드(큰 숫자 → 문장 → 흐름 그래프 → 밑줄)다. 그래프는 앱 홈과 같은 함수로
// 그리고(예산을 정한 분류의 날마다 누계 — 오늘 값 = 예산 쓴 돈 225,000원), 꾸밈은 앱 홈 CSS 자산(/assets/home-v…css)을 /demo 에만 링크한다.
// 상태 표(여유·빠듯)는 월말 예상이 있어야 정해져 미리보기에는 없다. 예산 안 정한 지출은 앱처럼 밑줄 맨 아래 한 줄이다.
function publicAppPreviewHtml() {
  const row = (ck, type, title, line, amount) => `<article class="v8-tx" data-type="${type}"><div class="v8-tx-main"><span class="abCat" data-ck="${ck}" aria-hidden="true"><i class="abCatIcon"></i></span><div><b>${title}</b><span>${line}</span></div><strong class="${type}">${amount}</strong></div></article>`;
  const won = (amount) => amount.toLocaleString("ko-KR");
  const rows = publicDemoRows();
  const sum = publicDemoSummary(rows, 300000, 100000);
  const day = 17, days = 30;
  const elapsed = Math.round((day / days) * 100);
  const daily = Math.floor(sum.remaining / (days - day + 1));
  const recent = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const today = "2026-09-17";
  const txRows = rows.map((item) => ({ type: "expense", amount: item.amount, category: item.category, memo: item.memo, transaction_date: item.date }));
  const budgets = [{ category: "식비", amount: 300000 }, { category: "교통", amount: 100000 }];
  const chart = renderHomeV2ChartV229150(homeV2PaceModelV229150({ month: today.slice(0, 7), todayStr: today, rows: txRows, budgets, budget: budgetSummary(txRows, budgets) }), { monthLabel: "9월" });
  const todaySpend = rows.filter((item) => item.date === today).reduce((total, item) => total + item.amount, 0);
  const hero = `<div class="hv2"><section class="hv2Card hv2Hero"><div class="hv2Top"><p class="hv2Eyebrow">이번 달 쓸 수 있는 돈</p></div><div class="hv2Num"><p class="hv2Big"><b>${won(sum.remaining)}</b><small>원</small></p><span class="hv2Rate">예산 사용률 <b>${sum.rate}%</b></span></div><div class="hv2Say"><p class="hv2Money">이번 달의 ${elapsed}%가 지났고 예산은 ${sum.rate}%만 썼어요. 하루 <mark><span data-ab-num="${daily}" data-ab-num-unit="원">${won(daily)}</span>원</mark>씩 쓰면 돼요.</p></div>${chart}<div class="hv2Foot"><div><span>예산</span><b>${won(sum.budget)}원</b></div><div><span>예산 쓴 돈</span><b>${won(sum.covered)}원</b></div><div><span>오늘 쓴 돈</span><b${todaySpend ? "" : ' class="is-muted"'}>${todaySpend ? `${won(todaySpend)}원` : "아직 없어요"}</b></div>${sum.uncovered ? `<p>예산 안 정한 지출 ${won(sum.uncovered)}원</p>` : ""}</div></section></div>`;
  return `<figure class="pubPreview"><p class="pubPreviewLabel">아래 예제를 웹 가계부 홈 화면으로 본 모습 · 2026년 9월 17일 기준</p><div class="pubScreen">${hero}${recent.map((item) => row(categoryKey(item.category, "expense", item.memo), "expense", item.memo, `${item.category} · ${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8, 10))}일`, `-${won(item.amount)}원`)).join("")}</div><figcaption>아래 예산 계산 예제와 같은 예시 기록으로 그린 웹 가계부 홈 화면이에요. 실제 기록이 아니고, 누르거나 고칠 수 없어요.</figcaption></figure>`;
}

// 미리보기 CSS: 공개 화면은 셸 CSS 를 싣지 않으므로 앱에서 잰 값(390px 라이트, 셸 토큰 라이트 값)을 .pubPreview 안에만 옮겨 둔다.
// 카테고리 바탕·잉크는 셸 CSS 의 --ab12-cat-<키>-bg/-ink 라이트 값, 아이콘은 같은 Lucide path(icon-paths.js)·같은 마스크 함수다.
// /demo 미리보기는 계산 예제의 교통·의료 기록을 그려서 그 두 동그라미 규칙을 /demo 에만 더한다(첫 화면 바이트는 그대로).
function publicPreviewStyles(onDemo = false) {
  const cat = (key, bg, ink) => `.pubPreview .abCat[data-ck="${key}"]{--ab-ck-bg:${bg};--ab-ck-ink:${ink};--ab-ck-ico:${iconMaskUrl(AB_CATEGORY_ICON_PATHS[key])}}`;
  return `.pubPreview{margin:0;min-width:0}.pubPreview .hv2{margin:0}.pubPreview .hv2Hero .hv2Eyebrow{max-width:none}.pubPreview .hv2Say p,.pubPreview .hv2Foot p{max-width:none}.pubScreen{display:grid;gap:8px;padding:14px;border:1px solid #e9ebee;border-radius:24px;background:#f2f4f6;color:#191f28;letter-spacing:-.01em}.pubPreview figcaption{margin:10px 4px 0;color:#5f6b7a;font-size:13px;line-height:1.6}.pubPreview .pubPreviewLabel{max-width:none;margin:0 0 8px;color:#5f6b7a;font-size:13px;font-weight:400;line-height:1.5}`
    + `.pubPreview .v8-tx{padding:12px;border:1px solid #e8edf4;border-radius:21px;background:#fff;box-shadow:0 8px 20px rgba(15,23,42,.04)}.pubPreview .v8-tx-main{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.pubPreview .v8-tx-main>div{flex:1 1 auto;min-width:0}.pubPreview .v8-tx-main b{display:block;font-size:16px;font-weight:700;line-height:1.55}.pubPreview .v8-tx-main>div>span{display:block;margin-top:4px;color:#5f6b7a;font-size:12px;line-height:1.55}.pubPreview .v8-tx-main strong{font-size:16px;font-weight:700;line-height:1.55;white-space:nowrap}.pubPreview strong.income{color:#087a55}`
    + `.pubPreview .abCat{display:inline-grid;place-items:center;flex:none;align-self:center;width:42px;height:42px;border-radius:50%;background:var(--ab-ck-bg,#eef1f4)}.pubPreview .abCatIcon{display:block;width:50%;height:50%;background:var(--ab-ck-ink,transparent);-webkit-mask:var(--ab-ck-ico) center/contain no-repeat;mask:var(--ab-ck-ico) center/contain no-repeat}`
    + cat("food", "#fff1e6", "#c2410c") + cat("cafe", "#f8efe2", "#8a4b0f") + cat("income", "#e2f4ec", "#087a55")
    + (onDemo ? cat("transport", "#e8f1ff", "#1d4ed8") + cat("medical", "#ffecef", "#be123c") : "")
    + `.pubHero>.pubPreview{max-width:440px;margin:18px 0 6px}@media(min-width:900px){.pubHero:has(>.pubPreview){display:grid;grid-template-columns:minmax(0,1fr) minmax(340px,420px);grid-template-rows:repeat(4,auto) 1fr;column-gap:48px;align-items:start}.pubHero:has(>.pubPreview)>*{grid-column:1}.pubHero:has(>.pubPreview)>p{margin:0 0 16px}.pubHero>.pubPreview{grid-column:2;grid-row:1/-1;margin:0}}`;
}

// V22.9.87 T-21: 공개 첫 화면(랜딩) 순서 — 히어로 → 앱 화면 미리보기 → 세 걸음 → 공동 가계부·정산 → 알아 둘 점(지금 문구) → (기존 안내 절) →
// 카카오 로그인 띠 → 바닥글. 승인 시안(Landing)의 문구다. ‘알아 둘 점’ 문장은 예전 ‘기록 이후에 필요한 도구’ 절에서 그대로 옮겼다.
function publicLandingHtml() {
  const ico = (name) => `<i class="pubIco pubIco-${name}" aria-hidden="true"></i>`;
  return `<section class="pubLand pubLandPreview" id="app-preview" aria-labelledby="land-preview"><div class="pubLandHead"><h2 id="land-preview">웹에서는 이렇게 보여요</h2><span class="pubLandTag">실제 화면</span></div><p class="pubLandLead">카카오톡으로 남긴 기록이 웹 홈에서 남은 예산, 이번 달 속도, 최근 기록으로 정리돼요.</p>${realScreensFigureHtml(["home", "list"], "카카오톡 1:1 채팅으로 보낸 한 줄이 웹 가계부의 홈과 내역에 이렇게 쌓여요.")}<p class="pubShotLead">사진 속 기록을 만든 예시 문장은 <a href="/kakao-guide#real-screens">카카오톡 사용 안내</a>에 그대로 실었어요.</p></section>`
    + `<section class="pubLand" aria-labelledby="land-steps"><h2 id="land-steps">기록은 세 걸음이면 끝나요</h2><ol class="pubSteps"><li>${ico("chat")}<div><b>카카오톡에 한 줄</b><p>1:1 채팅에 ‘점심 만원’이라고 보내면 웹 로그인 없이도 첫 기록이 시작돼요.</p></div></li><li>${ico("sparkle")}<div><b>금액·내용·결제수단 정리</b><p>한 줄에서 금액과 결제수단을 나눠 담고, 분류를 붙여 둬요.</p></div></li><li>${ico("stats")}<div><b>웹에서 예산 확인</b><p>남은 예산, 하루에 쓸 수 있는 돈, 분류별 흐름을 한 화면에서 봐요.</p></div></li></ol></section>`
    + `<section class="pubLand pubLandGroup" aria-labelledby="land-group"><h2 id="land-group">단톡방이면 공동 가계부가 돼요</h2><p>새 단톡방에서 봇을 부르고 ‘점심 12000원’이라고 적으면 그 방의 공동 가계부가 준비돼요. 함께 쓴 돈은 누가 얼마를 보내면 되는지까지 계산해 드려요.</p>${realScreensFigureHtml(["settle"], "네 사람이 여행 경비를 적은 단톡방 가계부의 정산 화면이에요. 송금 금액은 제안만 하고, 실제 송금은 직접 해요.")}${publicContentLinks([["공동 가계부와 정산 사례", "/group-accountbook"]])}</section>`
    + `<section class="pubLand pubLandNote" aria-labelledby="land-note">${ico("shield")}<div><h2 id="land-note">알아 둘 점</h2><p>말해가계부는 사용자가 입력한 생활비를 정리하는 독립 서비스입니다. 은행·카드사 계정을 자동으로 연결하거나 투자·세무 판단을 대신하지 않습니다. 카카오가 직접 제공하는 공식 가계부 서비스는 아닙니다.</p></div></section>`;
}

// V22.9.92(사용자 2026-10-30 "심사자가 가입 없이 전체 기능들과 필요한 주소들을 체험할 수 있는 무언가" → 조사 권장 ‘기능 둘러보기’):
// /demo 맨 위 웹 홈 미리보기 아래에 여섯 가지 기능을 차례로 보인다. 모두 가상 데이터이고 링크 말고는 조작 요소가 없다(폼·단추·스크립트 없음,
// 서버 요청·쿠키·저장 없음). 카카오톡 답은 실제 저장 답과 같은 줄이다 — 9월 9일 ‘식사 60000원 카드’를 1:1 채팅에 보낸 답에서 가계부 이름·
// 분류·지출자만 예제 값으로 둔다(validate-demo-tour-v22992 가 픽스처의 실제 /skill 답과 줄마다 대조한다). 리포트 표는 실제 리포트의
// ‘지출 상위 분류’ 줄 함수(renderReportTopRows)로 아래 예산 예제와 같은 네 기록(publicDemoRows)을 그린다.
const PUBLIC_TOUR_CHAT = Object.freeze({
  utterance: "식사 60000원 카드",
  // V22.9.141: 봇의 한 건 저장 답 꼴(첫 줄 하나 — 그날 첫 기록이라 수정·삭제 안내가 붙는다)과 같다(validate-demo-tour-v22992 가 실제 답과 줄마다 대조).
  // V22.9.179(답 줄이기): 새 답 꼴 — 기록 줄 ‘01번 식사 · 60,000원 · 카드 · 식비 · 💸 지출 저장했어요’, 1:1 이라 지출자 줄이 없고(가계부가 둘인 계정이라 가계부 줄은 있다),
  // 안내는 ‘👉 수정 01번 · 삭제 01번’ 한 줄이다.
  reply: Object.freeze(["01번 식사 · 60,000원 · 카드 · 식비 · 💸 지출 저장했어요", "가계부: 우리집 생활비", "👉 수정 01번 · 삭제 01번"]),
});

// V22.9.97 모임 정산(수익화 검토 3절 1번 ‘모임 총무’ — 이 판은 반응만 본다, 가격·플랜 문구 없음): /demo 일곱째 단계의 단톡방 예시.
// 네 사람이 봇을 부른 단톡방에서 각자 낸 돈을 한 줄씩 기록하고(기록 뒤 저마다 ‘@말해가계부 내 이름 민지’처럼 이름을 정함) 민지가
// ‘정산’을 보낸 장면이다. reply 는 그 말들을 차례로 보낸 실제 /skill 정산 답 그대로다(validate-v22997-demo 가 픽스처에서 같은 말을 보내
// 줄마다 대조한다, 바꾸는 값 없음). 날짜는 위 예산 예제와 같은 2026년 9월이다.
const PUBLIC_TOUR_SETTLE = Object.freeze({
  me: "민지",
  records: Object.freeze([["민지", "@말해가계부 숙소 200000원"], ["준호", "@말해가계부 저녁 120000원"], ["서연", "@말해가계부 렌터카 60000원"], ["도윤", "@말해가계부 커피 20000원"]].map((pair) => Object.freeze(pair))),
  utterance: "@말해가계부 정산",
  // V22.9.134 S-1: 정산 답을 읽기 쉽게 고쳐(무엇을 어떻게 나눴는지 → 누가 누구에게 얼마 → 사람마다 낸 돈과 결과 → 환급 안내) 이 예시도 그 답 그대로 바꿨다.
  reply: Object.freeze(["📊 2026-09 정산", "이번 달 함께 쓴 돈 400,000원을 4명이 똑같이 나눴어요.", "한 사람 몫: 100,000원", "", "💸 이렇게 보내면 돼요", "• 도윤 → 민지: 80,000원", "• 서연 → 민지: 20,000원", "• 서연 → 준호: 20,000원", "", "🧾 한 사람씩 보면", "• 민지: 낸 돈 200,000원 → 100,000원 받아요", "• 준호: 낸 돈 120,000원 → 20,000원 받아요", "• 서연: 낸 돈 60,000원 → 40,000원 보내요", "• 도윤: 낸 돈 20,000원 → 80,000원 보내요", "", "※ 환급(돌려받은 돈)은 이 정산에서 빼지 않아요. 환급 미리보기는 웹 정산 화면에서 볼 수 있고, 일반 정산 금액과 완료 이력에는 반영하지 않습니다."]),
});

function publicTourTopCategories() {
  const totals = new Map();
  for (const row of publicDemoRows()) {
    const item = totals.get(row.category) || { name: row.category, amount: 0, count: 0 };
    item.amount += row.amount;
    item.count += 1;
    totals.set(row.category, item);
  }
  return [...totals.values()].sort((a, b) => b.amount - a.amount);
}

function publicTourHtml() {
  const stop = (id, num, title, body, preview, where, links) => `<li class="pubTourStop" id="tour-${id}"><h3><span aria-hidden="true">${num}</span>${title}</h3><p>${body}</p>${preview}<p class="pubTourWhere">${where}</p>${publicContentLinks(links)}</li>`;
  const chat = `<figure class="pubTourPreview pubChat"><figcaption>카카오톡 1:1 채팅 · 예시</figcaption><p class="pubChatMe"><span class="pubSr">내가 보낸 말: </span>${escapeHtml(PUBLIC_TOUR_CHAT.utterance)}</p><div class="pubChatBot"><b>말해가계부</b><p>${PUBLIC_TOUR_CHAT.reply.map((line) => escapeHtml(line)).join("\n")}</p></div></figure>`;
  const settleSay = (name, text) => (name === PUBLIC_TOUR_SETTLE.me ? `<p class="pubChatMe"><span class="pubSr">내가 보낸 말: </span>${escapeHtml(text)}</p>` : `<div class="pubChatPeer"><b>${escapeHtml(name)}</b><p>${escapeHtml(text)}</p></div>`);
  const settle = `<figure class="pubTourPreview pubChat"><figcaption>카카오톡 단톡방 · ${escapeHtml(PUBLIC_TOUR_SETTLE.me)}의 화면 · 예시</figcaption>${PUBLIC_TOUR_SETTLE.records.map(([name, text]) => settleSay(name, text)).join("")}<p class="pubChatNote">기록마다 오는 저장 답과 이름 정하기(‘내 이름 민지’)는 생략했어요</p>${settleSay(PUBLIC_TOUR_SETTLE.me, PUBLIC_TOUR_SETTLE.utterance)}<div class="pubChatBot"><b>말해가계부</b><p>${PUBLIC_TOUR_SETTLE.reply.map((line) => escapeHtml(line)).join("\n")}</p></div></figure>`;
  const report = `<figure class="pubTourPreview pubTourReport"><figcaption>2026년 9월 · 지출 상위 분류 · 예시</figcaption><table><thead><tr><th scope="col">분류</th><th scope="col">금액</th><th scope="col">건수</th></tr></thead><tbody>${renderReportTopRows({ top_categories: publicTourTopCategories() })}</tbody></table></figure>`;
  return `<section class="pubSection pubTour" id="tour" aria-labelledby="tour-title"><h2 id="tour-title">한눈에 보는 일곱 가지 기능</h2><p>아래 예시의 이름과 금액은 모두 예시 데이터예요. 기록은 카카오톡이나 웹 가계부 홈의 빠른 입력으로 하고, 카드 내역 파일은 ‘가져오기’로 한 번에 옮겨요. 확인과 정리는 로그인한 웹 가계부에서 해요. 각 화면의 주소는 아래 ‘주요 화면 주소’에 모아 두었어요.</p><ol class="pubTourList" role="list">`
    + stop("kakao", 1, "카카오톡에 한 줄로 기록해요", "말해가계부 채널 1:1 채팅이나 봇을 부른 단톡방에 ‘식사 60000원 카드’처럼 보내면 날짜·금액·결제수단·분류를 나눠 저장하고, 고칠 때 쓸 번호를 알려 줘요.", chat, "어디서: 카카오톡 채팅방", [["카카오 입력·수정 방법", "/kakao-guide"], ["첫 기록과 웹 이어 열기", "/how-it-works"]])
    + stop("home", 2, "웹 홈에서 남은 예산을 봐요", "웹 가계부 홈은 이번 달 쓸 수 있는 돈, 예산 사용률, 하루에 써도 되는 금액과 최근 기록을 한 화면에 모아요. 이 페이지 맨 위 화면이 아래 예제를 9월 17일에 홈으로 본 모습이에요.", "", "어디서: 로그인 뒤 /app", [["예산 숫자 읽는 법", "/budget-guide"]])
    + stop("edit", 3, "고치고, 지워도 되돌릴 수 있어요", "웹 가계부의 거래 내역에서 금액·분류·메모를 고치거나 기록을 지울 수 있어요. 지운 직후 5초 동안은 ‘되돌리기’로 다시 살릴 수 있어요. 카카오톡에서는 저장 답의 번호로 ‘수정 01번 금액 13000’, ‘삭제 01번’처럼 보내요.", "", "어디서: 로그인 뒤 /app?tab=transactions(거래 내역) · 카카오톡", [["기능과 권한", "/service-guide"]])
    + stop("report", 4, "리포트로 어디에 많이 썼는지 봐요", "생활비 리포트는 주간·월간 지출을 분류별로 정리하고 지난 기간과 비교해요. 아래 표는 예제 네 기록으로 만든 ‘지출 상위 분류’예요.", report, "어디서: 로그인 뒤 /reports · 1년 흐름은 /annual", [["리포트 읽는 법", "/report-guide"]])
    + stop("budget", 5, "예산을 바꿔 계산해 봐요", "분류별 예산을 정하면 예산을 정한 분류의 지출만 사용률에 넣고, 나머지는 ‘예산 안 정한 지출’로 따로 보여 줘요. 아래 예제에서 식비·교통 예산을 직접 바꿔 보세요.", "", "어디서: 로그인 뒤 /budgets", [["예산 계산 예제로 가기", "#example"], ["예산 계산 방법", "/budget-guide"]])
    + stop("group", 6, "단톡방이면 함께 쓰는 가계부가 돼요", "단톡방에서 봇을 부르고 기록하면 그 방의 공동 가계부가 준비돼요. 참여자와 초대코드는 ‘참여자·초대’에서, 누가 얼마를 보내면 되는지는 ‘정산’에서 봐요. 송금 금액은 제안만 하고 실제 송금은 직접 해요.", "", "어디서: 카카오톡 단톡방 · 로그인 뒤 /my/members · /settlement-summary", [["공동 가계부와 정산 사례", "/group-accountbook"]])
    + stop("settle", 7, "모임 회비·여행 경비도 단톡방에서 정산해요", "동아리 회비, 여행 경비, 커플·친구 모임의 더치페이를 단톡방에서 바로 정리해요. 봇을 부른 단톡방에서 각자 낸 돈을 한 줄씩 기록하고 ‘정산’이라고 보내면, 이번 달 지출을 똑같이 나눠 누가 누구에게 얼마를 보내면 되는지 알려 줘요. 아래는 네 사람이 여행 경비를 나눈 예시예요.", settle, "어디서: 카카오톡 단톡방 · 비율·품목별로 나누려면 로그인 뒤 /settlement-summary", [["모임 총무로 쓰는 법", "/group-accountbook"]])
    + `</ol></section>`;
}

// 둘러보기 CSS: /demo 에만 싣는다. 카카오톡 말풍선은 카카오톡 라이트 화면 색(배경 #bacee0, 내 말 #fee500, 봇 말 흰색)이다.
function publicTourStyles() {
  return `.pubTour .pubSr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.pubTour .pubTourList{display:grid;gap:14px;margin:18px 0 0;padding:0;list-style:none}.pubTour .pubTourStop{padding:20px;border:1px solid #dce3ef;border-radius:18px;background:#fff}.pubTourStop h3{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:19px;line-height:1.45;letter-spacing:-.03em}.pubTourStop h3 span{display:inline-grid;place-items:center;flex:none;width:28px;height:28px;border-radius:50%;background:#e8f3ff;color:#1d4ed8;font-size:14px;font-weight:800}.pubTour .pubTourStop p{margin:0 0 10px}.pubTour .pubTourWhere{margin:10px 0 0;color:#526075;font-size:14px;line-height:1.7}.pubTourStop .pubLinks{margin:8px 0 0}`
    + `.pubTourPreview{max-width:440px;margin:12px 0 4px}.pubTourPreview figcaption{margin:0 0 8px;color:#5f6b7a;font-size:13px;font-weight:500;line-height:1.5}`
    + `.pubChat{display:grid;gap:10px;padding:14px;border-radius:20px;background:#bacee0}.pubChat figcaption{color:#191f28}.pubTour .pubChatMe{justify-self:end;max-width:80%;margin:0;padding:8px 12px;border-radius:14px 4px 14px 14px;background:#fee500;color:#191919;font-size:14px;line-height:1.55}.pubChatBot{justify-self:start;max-width:94%}.pubChatBot b{display:block;margin:0 0 4px;color:#191f28;font-size:13px;font-weight:700}.pubTour .pubChatBot p{max-width:none;margin:0;padding:10px 12px;border-radius:4px 14px 14px 14px;background:#fff;color:#191919;font-size:14px;line-height:1.6;white-space:pre-line}`
    + `.pubTourReport table{width:100%;border-collapse:separate;border-spacing:0;border:1px solid #dce3ef;border-radius:14px;overflow:hidden;background:#fff;font-size:14px;line-height:1.6}.pubTourReport th,.pubTourReport td{padding:10px 12px;border-top:1px solid #e1e7f0;text-align:left}.pubTourReport thead th{border-top:0;background:#f1f5fb;color:#1e293b}.pubTourReport td{color:#43516a}.pubTourReport td:nth-child(n+2),.pubTourReport th:nth-child(n+2){text-align:right;font-variant-numeric:tabular-nums}`
    // V22.9.97 모임 정산: 단톡방 예시의 다른 사람 말풍선(봇 말풍선과 같은 흰 바탕·이름표)과 생략을 알리는 가운데 줄.
    + `.pubChatPeer{justify-self:start;max-width:80%}.pubChatPeer b{display:block;margin:0 0 4px;color:#191f28;font-size:13px;font-weight:700}.pubTour .pubChatPeer p{max-width:none;margin:0;padding:8px 12px;border-radius:4px 14px 14px 14px;background:#fff;color:#191919;font-size:14px;line-height:1.55}.pubTour p.pubChatNote{justify-self:center;max-width:94%;margin:0;padding:4px 12px;border-radius:12px;background:#d6e2ec;color:#191f28;font-size:13px;line-height:1.5;text-align:center}`
    // V22.9.192: 맨 아래 띠(휴대폰 폭에서만 — ROOM_DOOR_CSS_V229192). 첫 화면의 띠(.pubBand)와 같은 모양이다.
    + `.pubDoorEnd{margin:12px 0 4px;padding:26px 20px;border-radius:24px;background:#e8f3ff;text-align:center}.pubDoorEnd h2{margin:0 0 8px;font-size:20px}.pubDoorEnd p{margin:0 0 16px;color:#43516a;font-size:16px;line-height:1.7}.pubDoorEnd .pubBtn{width:100%}`;
}

// 카카오 로그인 띠: 카카오 로그인이 준비된 서버에서는 /my 와 같은 카카오 버튼(/auth/kakao/start), 아니면 /my 로 가는 주 버튼.
function publicLandingBand(env = {}) {
  const start = inspectKakaoLoginConfig(env).ready ? kakaoLoginButtonHtml() : `<a class="pubBtn" href="/my">내 가계부 시작하기</a>`;
  return `<section class="pubBand" aria-labelledby="land-band"><h2 id="land-band">오늘 쓴 돈부터 적어 볼까요?</h2><div class="pubBandActions">${start}<a class="pubBtn secondary" href="/demo">예시 가계부 둘러보기</a></div></section>`;
}

function publicLandingStyles() {
  const ico = (name, d) => `.pubIco-${name}{--ab-ico:${iconMaskUrl(d)}}`;
  return `.pubHome .pubHero{padding:30px 0 26px;border-bottom:0}.pubHome .pubHero .pubEyebrow{display:inline-flex;padding:6px 12px;border-radius:999px;background:#e8f3ff;letter-spacing:0}.pubHome .pubHero h1{margin:14px 0;font-size:clamp(30px,4.4vw,44px);line-height:1.3}.pubHome .pubHero p{font-size:16px;line-height:1.75}`
    + `.pubLand{padding:30px 0;border-top:1px solid #e1e7f0}.pubHome .pubLand h2{margin:0 0 14px;font-size:24px;line-height:1.35}.pubLandHead{display:flex;align-items:baseline;justify-content:space-between;gap:12px}.pubHome .pubLandHead h2{margin:0}.pubLandTag{color:#5f6b7a;font-size:13px;font-weight:400;white-space:nowrap}.pubLandLead{margin:6px 0 16px;color:#526075;font-size:16px;line-height:1.7}`
    + `.pubSteps{display:grid;gap:12px;margin:0;padding:0;list-style:none}.pubSteps li{display:flex;gap:14px;align-items:flex-start;padding:16px;border:1px solid #e9ebee;border-radius:16px;background:#fff}.pubHome .pubSteps b{display:block;font-size:16px;font-weight:700;line-height:1.5}.pubSteps p{margin:4px 0 0;color:#526075;font-size:14px;line-height:1.7}`
    + `.pubIco{display:grid;place-items:center;flex:none;width:44px;height:44px;border-radius:14px;background:#e8f3ff}.pubIco:before{content:"";width:22px;height:22px;background:#1d4ed8;-webkit-mask:var(--ab-ico) center/contain no-repeat;mask:var(--ab-ico) center/contain no-repeat}`
    + ico("chat", AB_NAV_ICON_PATHS.chat) + ico("sparkle", AB_NAV_ICON_PATHS.sparkle) + ico("stats", AB_NAV_ICON_PATHS.stats) + ico("shield", AB_NAV_ICON_PATHS.shield)
    + `.pubLandGroup p{max-width:760px;margin:0;color:#43516a;font-size:16px;line-height:1.8}.pubHome `
    + `.pubLandNote{display:flex;gap:14px;align-items:flex-start}.pubLandNote .pubIco{width:40px;height:40px;border-radius:12px}.pubHome .pubLandNote h2{margin:0 0 6px;font-size:18px}.pubLandNote p{max-width:760px;margin:0;color:#43516a;font-size:16px;line-height:1.8}`
    + `.pubBand{margin:12px 0 4px;padding:26px 20px;border-radius:24px;background:#e8f3ff;text-align:center}.pubHome .pubBand h2{margin:0 0 16px;font-size:20px}.pubBandActions{display:grid;gap:10px;max-width:420px;margin:0 auto}.pubBand .pubBtn{min-height:54px}.pubBand .pubBtn.secondary{background:#fff!important}`
    + `.kakaoBtn{display:flex;align-items:center;justify-content:center;gap:10px;min-height:54px;border-radius:12px;background:#fee500;color:rgba(0,0,0,.85);font-size:16px;font-weight:800;text-decoration:none}.kakaoBtn svg{width:22px;height:22px;fill:#000}`
    // V22.9.95 R-9: 띠의 카카오 로그인은 GET 폼이다(로그인 화면과 같은 마크업). 제출 단추가 글꼴을 물려받는다. V22.9.114: 동의 칸 대신 폼 아래 약관 안내 한 줄(.termsNote).
    + `button.kakaoBtn{width:100%;border:0;font:inherit;font-size:16px;font-weight:800;cursor:pointer}.pubBand .termsNote{margin:8px 0 0;color:#5f6b7a;font-size:12.5px;line-height:1.5;text-align:center;overflow-wrap:anywhere}.pubBand .termsNote a{color:#1d4ed8;font-weight:700;text-decoration:underline}`
    + `@media(min-width:760px){.pubSteps{grid-template-columns:repeat(3,minmax(0,1fr))}.pubSteps li{flex-direction:column}}@media(min-width:860px){.pubLandPreview{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,440px);grid-template-rows:auto auto 1fr;column-gap:48px;align-items:start}.pubLandPreview>*{grid-column:1}.pubLandPreview>.pubShots{grid-column:2;grid-row:1/-1;margin:0}.pubLandPreview>.pubShots ul{flex-wrap:nowrap;overflow-x:visible}.pubLandPreview>.pubShots img{width:170px}.pubLandHead{justify-content:flex-start}}@media(max-width:600px){.pubHome .pubHeroActions{flex-direction:column}.pubHome .pubHero h1{font-size:32px}}`;
}

// V22.9.136(화면 측정 1440 — 공개 화면 머리 메뉴의 현재 위치가 면 대비 1.12 로 다른 메뉴와 구분되지 않았다): 현재 위치(.active, aria-current)에만
// 안쪽 1px 윤곽선(#1d4ed8, 흰 바탕과 6.7:1)을 더한다. 마우스를 올린 메뉴는 예전처럼 면만 바뀐다.
function publicContentStyles() {
  return `
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:92px;scrollbar-gutter:stable}:is(h1,h2,h3){text-wrap-style:balance}p{text-wrap-style:pretty}body{margin:0;background:#f7f9fc;color:#172033;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.02em;word-break:keep-all;overflow-wrap:anywhere}a{color:#1d4ed8}a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible,[tabindex]:focus-visible{outline:3px solid #1d4ed8;outline-offset:4px}.pubSkip{position:absolute;left:16px;top:-80px;z-index:100;background:#fff;padding:12px}.pubSkip:focus{top:8px}.pubHeader{position:sticky;top:0;z-index:50;background:rgba(255,255,255,.97);border-bottom:1px solid #e8edf4}.pubHeaderInner{max-width:1180px;margin:auto;min-height:72px;padding:10px 24px;display:flex;align-items:center;gap:24px}.pubBrand{display:flex;align-items:center;min-height:44px;gap:8px;text-decoration:none;color:#191f28;white-space:nowrap}.pubMark{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:var(--ab12-brand,#3182f6)}.pubMark svg{width:19px;height:19px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.pubBrand b{font-size:18px}.pubDesktopNav{display:flex;align-items:center;gap:2px;flex:1}.pubHeader nav a{display:inline-flex;align-items:center;min-height:44px;color:#526075;text-decoration:none;font-size:14px;font-weight:400;padding:10px;border-radius:10px;white-space:nowrap}.pubHeader nav a:hover,.pubHeader nav a.active{background:#e8f3ff;color:#1d4ed8}.pubHeader nav a.active{box-shadow:inset 0 0 0 1px #1d4ed8}.pubStart{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 12px;border-radius:12px;color:var(--ab12-accent,#1d4ed8);font-size:14px;font-weight:600;text-decoration:none;white-space:nowrap}.pubStart:hover{background:#e8f3ff}.pubMobileMenu{display:none;position:relative}.pubMobileMenu summary{display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;list-style:none;border-radius:12px;background:#f4f6f8;padding:0 12px;cursor:pointer}.pubMobileMenu summary::-webkit-details-marker{display:none}.pubMobileMenu nav{position:absolute;right:0;top:52px;width:min(86vw,320px);max-height:75vh;overflow:auto;display:grid;background:#fff;border:1px solid #dce3ef;border-radius:16px;padding:8px;box-shadow:0 18px 44px #17203320}.pubWrap{max-width:1040px;margin:auto;padding:26px 24px 56px}.pubBreadcrumb{font-size:14px;line-height:1.6;margin:6px 0 20px;color:#596579}.pubBreadcrumb a{display:inline-flex;align-items:center;min-height:44px}.pubHero{padding:38px 0 24px;border-bottom:1px solid #dce3ef}.pubEyebrow{font-size:13px;font-weight:400;letter-spacing:.04em;color:#1d4ed8}.pubHero h1{font-size:clamp(30px,4.2vw,46px);line-height:1.28;letter-spacing:-.045em;margin:14px 0 18px;max-width:800px}.pubHero p{max-width:780px;color:#526075;line-height:1.9;font-size:16px}.pubHeroActions{display:flex;flex-wrap:wrap;gap:10px;margin:24px 0}.pubBtn{border:0;display:inline-flex;align-items:center;justify-content:center;min-height:50px;border-radius:12px;background:var(--ab12-action,#1d4ed8);color:#fff;text-decoration:none;font-size:14px;font-weight:700;padding:10px 18px;cursor:pointer;font-family:inherit}.pubBtn.secondary{background:#fff;color:var(--ab12-action,#1d4ed8);border:1px solid #c8d9ff}.pubMeta{font-size:13px!important;color:#596579!important}.pubToc{display:flex;flex-wrap:wrap;gap:2px 18px;margin:18px 0 30px;padding:14px 0;border-bottom:1px solid #dce3ef}.pubToc b{flex-basis:100%;font-size:13px;color:#596579}.pubToc a{display:inline-flex;align-items:center;min-height:44px;font-size:14px;text-decoration:none}.pubSection{margin:0;padding:30px 0;border-bottom:1px solid #e1e7f0;max-width:100%}.pubSection h2,.pubDemo h2{font-size:26px;line-height:1.4;margin:0 0 18px;letter-spacing:-.035em}.pubSection p,.pubSection li{color:#43516a;line-height:1.9;font-size:16px}.pubSection p{max-width:820px}.pubSection ul,.pubSection ol{padding-left:24px}.pubSection li{padding:4px 0 4px 4px}.pubLinks{display:flex;flex-wrap:wrap;gap:8px 12px;margin:18px 0 4px}.pubLinks a{display:inline-flex;align-items:center;min-height:44px;line-height:1.5;border-radius:10px;background:#e8f3ff;color:#1d4ed8;text-decoration:none;padding:10px 14px;font-size:14px;font-weight:600}.pubLinks span{margin-left:6px}.pubNote{background:#eef6f1;border-left:3px solid #298064;color:#215842;padding:16px 18px;margin:18px 0;line-height:1.8}.pubTableWrap{max-width:100%;overflow-x:auto;margin:20px 0;border:1px solid #dce3ef;border-radius:14px;background:#fff}.pubTable{width:100%;border-collapse:collapse;font-size:14px;line-height:1.75}.pubTable caption{text-align:left;padding:16px 18px;font-weight:700;color:#526075}.pubTable th,.pubTable td{padding:15px 18px;border-top:1px solid #e1e7f0;text-align:left;vertical-align:top;min-width:110px}.pubTable thead th{background:#f1f5fb;color:#1e293b}.pubTable tbody th{font-weight:700;color:#172033}.pubTable td{color:#43516a}.pubFaq{display:grid;gap:10px}.pubFaq details{border:1px solid #dce3ef;border-radius:12px;padding:0 18px;background:#fff}.pubFaq summary{cursor:pointer;min-height:52px;padding:16px 0;font-weight:600;line-height:1.6}.pubFaq p{padding-bottom:4px}.pubDemo{padding:28px;border:1px solid #dce3ef;border-radius:20px;background:#fff;margin:24px 0}.pubDemoHeading p{color:#526075;line-height:1.6}.pubDemoHeading h2{margin:10px 0}.pubMetrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:24px 0}.pubMetrics div{border-top:2px solid #d6e4fb;padding:12px 0}.pubMetrics dt{font-size:13px;color:#596579;line-height:1.7}.pubMetrics dd{font-size:24px;font-weight:700;margin:6px 0;color:#191f28;letter-spacing:-.03em}.pubDemoRate{font-size:16px}.pubDemoRate strong{margin-left:10px;font-size:24px;color:#1d4ed8}.pubDemo fieldset{margin:22px 0 12px;padding:18px;border:1px solid #dce3ef;border-radius:14px;min-width:0}.pubDemo legend{font-weight:500;padding:0 6px}.pubDemoInputs{display:flex;flex-wrap:wrap;align-items:end;gap:12px}.pubDemoInputs label{display:grid;gap:8px;font-size:14px;flex:1 1 180px;min-width:0;color:#43516a}.pubDemoInputs input{width:100%;min-height:46px;border:1px solid #9ca8bd;border-radius:10px;font-size:16px;padding:10px;color:#172033;background:#fff}.pubDemoInputs input[aria-invalid=true]{border-color:#b42318}.pubDemo fieldset p,#demo-status{font-size:14px;color:#526075;line-height:1.8}#demo-status{min-height:50px}.pubFooter{display:grid;grid-template-columns:1fr;gap:10px;margin-top:32px;padding:26px 0;border-top:1px solid #dce3ef;color:#596579}.pubFooter b{color:#263247}.pubFooter p{line-height:1.8;font-size:14px}.pubFooterLinks{display:flex;flex-wrap:wrap;gap:0 18px}.pubFooterLinks a{display:inline-flex;align-items:center;min-height:44px;color:#475467;font-size:13px}.pubReadingNext{padding:28px 0}.pubReadingNext a{display:inline-flex;min-height:44px;align-items:center;font-weight:600}
@media(max-width:960px){.pubDesktopNav{display:none}.pubMobileMenu{display:block}.pubHeaderInner{justify-content:space-between}.pubStart{margin-left:auto}}@media(max-width:600px){.pubWrap{padding:16px 18px 40px}.pubHeaderInner{padding:8px 16px;gap:12px;min-height:64px}.pubBrand b{font-size:16px}.pubStart{padding:0 10px}.pubBtn{min-height:54px;border-radius:14px}.pubHero{padding:20px 0}.pubHero h1{font-size:31px}.pubHero p{font-size:16px}.pubSection{padding:26px 0}.pubSection h2,.pubDemo h2{font-size:23px}.pubMetrics{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.pubMetrics dd{font-size:20px}.pubDemo{padding:20px 16px}.pubTable th,.pubTable td{padding:12px;min-width:96px}.pubTable caption{padding:14px 12px}.pubDemoInputs .pubBtn{flex:1 1 auto}.pubToc{display:block}.pubToc b{display:block}.pubToc a{display:flex}.pubHeroActions .pubBtn{flex:1 1 auto}.pubMeta a{display:inline-block}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
.pubSummary{margin:22px 0 4px;padding:18px 20px;border:1px solid #d6e4fb;border-radius:16px;background:#f3f8ff}.pubSummary b{display:block;font-size:13px;letter-spacing:.04em;color:#1d4ed8;margin-bottom:8px}.pubSummary ul{margin:0;padding-left:22px}.pubSummary li{color:#1e293b;line-height:1.8;font-size:15px;padding:3px 0}.pubMeta .pubPublished{color:inherit}.pubService{margin:26px 0 0;padding:18px 20px;border-left:3px solid #1d4ed8;background:#f1f5fb;color:#1e293b;line-height:1.8}.pubService b{display:block;margin-bottom:6px}.pubService p{margin:6px 0;color:#43516a;font-size:15px}.pubRelated{margin:26px 0 0;padding-top:22px;border-top:1px solid #e1e7f0}.pubRelated b{display:block;font-size:15px;color:#263247}.pubSources ul{padding-left:22px}.pubSources li{line-height:1.9}.pubSources .pubSourceHost{color:#596579;font-size:13px;margin-left:8px}.pubCards{list-style:none;margin:0;padding:0;display:grid;gap:12px}.pubCards li{border:1px solid #dce3ef;border-radius:14px;background:#fff;padding:14px 18px 16px}.pubCards li a{display:inline-flex;align-items:center;min-height:44px;font-size:16px;font-weight:600;line-height:1.5;color:#172033;text-decoration:none}.pubCards li a:hover{text-decoration:underline}.pubCards li p{margin:2px 0 8px;color:#43516a;line-height:1.8;font-size:14px}.pubCards li small{color:#596579;font-size:13px}@media(min-width:720px){.pubCards{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
}

// V22.9.87 T-22: 공유 미리보기 이미지. 카카오톡·SNS 가 글자만 보여 주던 공개 페이지에 1200×630 카드(assets/og-image.js 생성 파일,
// 1년 캐시 주소)를 붙인다. 수집기는 절대 주소를 읽으므로 정본 출처를 앞에 붙인다. twitter:card 는 큰 이미지 카드다.
function publicOgImageMeta(origin) {
  return `<meta property="og:image" content="${escapeHtml(`${origin}${AB_OG_IMAGE_PATH}`)}"/><meta property="og:image:type" content="image/png"/><meta property="og:image:width" content="${AB_OG_IMAGE_WIDTH}"/><meta property="og:image:height" content="${AB_OG_IMAGE_HEIGHT}"/><meta property="og:image:alt" content="${escapeHtml(AB_OG_IMAGE_ALT)}"/><meta name="twitter:card" content="summary_large_image"/>`;
}

// V22.9.177: 머리 단추 묶음 끝에 [단톡방에 초대하기] 를 두는 쪽과 그 단추의 표식(referer — site-config.js 의 정해 둔 값). 단톡방에서 함께 쓰는 이야기가 중심인 쪽만이다.
// V22.9.192: /demo 를 더했다. 첫 화면과 /demo 는 휴대폰 폭의 단추를 따로 둔다(아래 publicHeroActionsV229192).
const PUBLIC_INVITE_PAGES_V229177 = Object.freeze({
  home: "webhome",
  demo: "webdemo",
  "kakao-guide": "webguide",
  "group-accountbook": "webgroup",
  "group-settlement": "websettle",
  "shared-living-cost-rules": "webliving",
});

// V22.9.192 단톡방으로 가는 문(사용자 2026-12-29 “설계대로 만들어줘”): 휴대폰 폭(600px 이하 — 단추를 세로로 쌓는 폭)에서는 [단톡방에 초대하기] 를 앞에 둔다.
// 첫 화면 = [단톡방에 초대하기] → [카카오톡에서 혼자 시작하기] → [가입 없이 계산만 해 보기] 와 그 위 한 줄. /demo = [계산 방법 읽기] 자리에 [단톡방에 초대하기](계산 방법 링크는 본문에 있다)와 맨 아래 띠.
// 그보다 넓은 폭은 예전 차례 그대로다 — 카카오의 PC 초대 화면에는 누를 단추가 보이지 않았다. 초대 주소는 휴대폰에서만 확인했다(2026-12-18).
// 한쪽 묶음은 display:none 이라 보이는 차례·초점 차례·읽어 주는 차례가 같다(CSS order 로 차례만 바꾸면 셋이 어긋난다).
const ROOM_DOOR_LEAD_HTML_V229192 = "같이 쓰는 단톡방에 넣고 <b>@말해가계부 점심 12000원</b>처럼 보내면 적혀요.";
const ROOM_DOOR_CSS_V229192 = "@media(max-width:600px){.pubDoorWide{display:none}}@media not all and (max-width:600px){.pubDoorPhone{display:none}}.pubDoorLead b{color:#172033}@media(min-width:300px){.pubDoorLead b{white-space:nowrap}}.pubHero .pubHeroActions>.pubDoorLead{margin:0;font-size:15px}";
function publicHeroActionsV229192(key, primary, secondary, invite) {
  const button = ([label, href], tone = " secondary", only = "") => `<a class="pubBtn${tone}${only}" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
  if (key === "home") {
    return `<div class="pubHeroActions pubDoorWide">${button(primary, "")}${button(secondary)}${button(invite)}</div><div class="pubHeroActions pubDoorPhone"><p class="pubDoorLead">${ROOM_DOOR_LEAD_HTML_V229192}</p>${button(invite, "")}${button(["카카오톡에서 혼자 시작하기", secondary[1]])}${button(["가입 없이 계산만 해 보기", primary[1]])}</div>`;
  }
  if (key === "demo") return `<div class="pubHeroActions">${button(primary, "")}${button(secondary, " secondary", " pubDoorWide")}${button(invite, " secondary", " pubDoorPhone")}</div>`;
  return `<div class="pubHeroActions">${button(primary, "")}${button(secondary)}${invite ? button(invite) : ""}</div>`;
}

// /demo 맨 아래 띠(휴대폰 폭에서만): 다 둘러본 뒤에 맨 위로 돌아가지 않고 바로 단톡방에 넣게 한다.
function publicRoomDoorBandV229192(invite) {
  return `<section class="pubDoorEnd pubDoorPhone" aria-labelledby="door-end"><h2 id="door-end">우리 단톡방에서 써 볼까요?</h2><p class="pubDoorLead">${ROOM_DOOR_LEAD_HTML_V229192}</p><a class="pubBtn" href="${escapeHtml(invite[1])}">${escapeHtml(invite[0])}</a></section>`;
}

function renderPublicContentPage(env = {}, url = null, key = "home") {
  const catalog = publicPageCatalog(env, url);
  const page = Object.hasOwn(catalog, key) ? catalog[key] : catalog.home;
  const origin = publicBaseUrl(env, url);
  const canonical = `${origin}${key === "home" ? "/" : `/${key}`}`;
  const adKey = adsPublicRequestKeyV229106(env, url, publicContentAdKey(key));
  // V22.9.140: 첫 화면은 히어로 문구(공유 이미지에 같은 글이 있다) 대신 찾는 말(‘카카오톡 가계부’)로 시작하는 문서 제목을 따로 둔다.
  const pageTitle = page.htmlTitle || `${page.title} · ${appName(env)}`;
  const sectionList = safeArray(page.sections);
  const living = publicArticleIsLiving(page);
  const sections = sectionList.map((section, index) => `<section class="pubSection" id="section-${index + 1}"><h2>${escapeHtml(section.title)}</h2>${safeArray(section.paragraphs).map((p) => `<p>${escapeHtml(p)}</p>`).join("")}${section.table ? publicContentTable(section.table, `table-${index + 1}`) : ""}${section.shots ? realScreensSectionHtml(section.shots) : ""}${safeArray(section.steps).length ? `<ol>${section.steps.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ol>` : ""}${safeArray(section.bullets).length ? `<ul>${section.bullets.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>` : ""}${section.cards ? publicArticleCards(section.cards) : ""}${section.invite ? `<p><a class="pubBtn secondary" href="${escapeHtml(kakaoChatbotInviteUrlV229177(section.invite))}">${KAKAO_CHATBOT_INVITE_LABEL_V229177}</a></p>` : ""}${section.note ? `<aside class="pubNote">${escapeHtml(section.note)}</aside>` : ""}${section.links ? publicContentLinks(section.links) : ""}</section>${page.demo && index === 0 ? renderPublicDemo() : ""}`).join("");
  const faqs = safeArray(page.faqs).length ? `<section class="pubSection" id="questions"><h2>자주 묻는 질문</h2><div class="pubFaq">${page.faqs.map(([q, a, link]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p>${link ? publicContentLinks([link]) : ""}</details>`).join("")}</div>${publicContentLinks(living ? [["다른 생활비 가이드 글 보기", "/articles"], ["틀린 내용 알려 주기", "/contact"]] : [["가이드에서 자세히 보기", "/guides"], ["해결되지 않았다면 문의하기", "/contact"]])}</section>` : "";
  // V22.9.97 모임 정산: FAQ 항목의 셋째 값은 답 아래 링크 한 줄이다(구조화 데이터 답에는 넣지 않는다). 그 링크 아래 여백 규칙은 링크를 단 답이
  // 있는 화면(/faq)에만 싣는다(다른 공개 화면의 바이트는 그대로).
  const faqLinkCss = safeArray(page.faqs).some((item) => item?.[2]) ? ".pubFaq .pubLinks{margin:0 0 18px}" : "";
  // V22.9.124: 넓은 표(열 넷 이상)를 600px 이하에서 카드로 쌓는 규칙과 칸 위 머리글, /demo 계산 입력칸 16px. 필요한 화면에만 싣는다(위 faqLinkCss 와 같은 이유).
  const stackLabelCss = sectionList.map((section, index) => publicTableStackLabelCssV229124(section.table, `table-${index + 1}`)).join("") + (page.demo ? publicTableStackLabelCssV229124({ headers: PUBLIC_DEMO_TABLE_HEADERS_V229124 }, "demo-table") + publicTableStackLabelCssV229124({ headers: PUBLIC_PARSER_EXAMPLE_HEADERS_V229139 }, "kakao-examples-table") : "");
  const tableStackCss = stackLabelCss ? `@media(max-width:600px){${PUBLIC_TABLE_STACK_RULES_V229124}${stackLabelCss}}` : "";
  const demoInputCss = page.demo ? PUBLIC_DEMO_INPUT_CSS_V229124 : "";
  const extras = publicArticleExtras(page, living);
  const type = page.type || "Article";
  const primary = page.primary || ["예제로 확인하기", "/demo"];
  const secondary = page.secondary || ["전체 사용 가이드", "/guides"];
  // V22.9.177: 단톡방에서 쓰는 이야기가 중심인 다섯 쪽은 머리 단추 묶음 끝에 [단톡방에 초대하기](카카오 공식 챗봇 초대하기 링크 — site-config.js)를 하나 더 둔다.
  // 있는 단추 모양(pubBtn secondary)을 그대로 쓴다(묶음은 줄을 바꿔 쌓이고 좁은 화면에서는 세로로 선다). V22.9.192: /demo 를 더하고, 첫 화면·/demo 만 휴대폰 폭의 단추를 따로 둔다.
  const inviteMark = Object.hasOwn(PUBLIC_INVITE_PAGES_V229177, key) ? PUBLIC_INVITE_PAGES_V229177[key] : "";
  const invite = inviteMark ? [KAKAO_CHATBOT_INVITE_LABEL_V229177, kakaoChatbotInviteUrlV229177(inviteMark)] : null;
  const chartHtml = living ? renderArticleDataChartV229139(key) : "";
  const chartCss = chartHtml ? ".pubDataChart{margin:20px 0 24px;padding:16px;border:1px solid #dce3ef;border-radius:16px;background:#fff}.pubChartSvg{display:block;width:100%;height:auto;max-height:220px}.pubDataChart figcaption{margin-top:8px;color:#526075;font-size:13.5px;line-height:1.6}" : "";
  // V22.9.147: 모임 정산 계산기(/group-settlement)는 계산기가 쪽의 본론이라 머리·목차 바로 아래에 둔다(page.toolFirst).
  const inlineWorksheet = living || key === "group-accountbook" || key === "group-settlement" ? renderInlineWorksheetV229139(key) : null;
  const toolFirst = Boolean(inlineWorksheet && page.toolFirst);
  const toolHubHtml = key === "articles" ? `<aside class="pubSummary pubToolHub" id="tool-hub" aria-label="인터랙티브 계산표 바로가기"><b>브라우저에서 바로 계산하는 생활비 계산표 ${Object.keys(PUBLIC_ALL_CALCULATORS_V229139).length}종</b><p>아래 ${Object.keys(PUBLIC_ALL_CALCULATORS_V229139).length}편의 글에는 입력값을 바꿔 즉시 검산하고 CSV로 저장할 수 있는 인터랙티브 계산표가 본문 안에 포함되어 있습니다.</p>${publicContentLinks(Object.entries(PUBLIC_ALL_CALCULATORS_V229139).map(([slug, spec]) => [spec.title, `/${slug}`]))}</aside>` : "";
  const structured = JSON.stringify({
    "@context": "https://schema.org", "@type": type, name: page.title,
    description: page.description, url: canonical, inLanguage: "ko-KR", dateModified: page.updated,
    publisher: { "@type": "Organization", name: BUSINESS_FOOTER_INFO.company, url: origin },
    ...(type === "Article" ? { headline: page.title, author: { "@type": "Organization", name: BUSINESS_FOOTER_INFO.company, url: `${origin}/about` }, mainEntityOfPage: canonical } : {}),
    ...(living ? { datePublished: page.published || page.updated, articleSection: page.category, isAccessibleForFree: true } : {}),
    ...(type === "SoftwareApplication" ? { applicationCategory: "FinanceApplication", operatingSystem: "Web" } : {}),
    ...(type === "FAQPage" ? { mainEntity: page.faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) } : {}),
  }).replace(/</g, "\\u003c");
  // V22.9.87 T-21: 랜딩(홈)은 목차 대신 미리보기·세 걸음 묶음이 머리 바로 아래에 온다.
  const toc = !page.landing && sectionList.length >= 3 ? `<nav class="pubToc" aria-label="이 페이지 목차"><b>이 페이지에서</b>${toolFirst ? '<a href="#inline-worksheet">인터랙티브 계산표</a>' : ""}${sectionList.map((section, index) => `<a href="#section-${index + 1}">${escapeHtml(section.title)}</a>`).join("")}${inlineWorksheet && !toolFirst ? '<a href="#inline-worksheet">인터랙티브 계산표</a>' : ""}</nav>` : "";
  // V22.9.74: 생활비 가이드 글은 작성일·수정일·읽는 시간을 함께 적고 현재 위치는 글 목록 허브를 거친다. 수정일 <time> 이
  // 문서의 첫 <time datetime=…> 이어야 한다(validate-public-guides-v22939 가 JSON-LD dateModified 와 대조).
  const crumb = key === "home" ? "" : `<nav class="pubBreadcrumb" aria-label="현재 위치"><a href="/">말해가계부</a> / ${living ? `<a href="/articles">생활비 가이드 글</a> / ` : key === "articles" ? "" : `<a href="/guides">사용 가이드</a> / `}${escapeHtml(page.title)}</nav>`;
  const metaLine = living
    ? `작성·관리: <a href="/about">${escapeHtml(BUSINESS_FOOTER_INFO.company)} 운영팀</a> · 수정 <time datetime="${page.updated}">${page.updated}</time> · 작성 <time class="pubPublished" datetime="${page.published}">${page.published}</time> · 읽는 시간 약 ${publicArticleReadingMinutes(page)}분`
    : `${type === "Article" ? "작성·관리" : "운영"}: <a href="/about">${escapeHtml(BUSINESS_FOOTER_INFO.company)}${type === "Article" ? " 운영팀" : ""}</a> · 안내 수정 <time datetime="${page.updated}">${page.updated}</time>`;
  // V22.9.104 A-4: 글에 기준 한 줄(basis, 세무 글 8편의 귀속연도·확인한 법령 시점)이 있으면 작성·수정일 줄 바로 아래에 같은 모양(pubMeta)으로
  // 단다. 머리(pubHero) 안이라 본문 분량·40자 창 검사에는 들어가지 않고, 새 CSS 가 없어 다른 화면의 바이트는 그대로다.
  const readingNext = living ? `<a href="/articles">생활비 가이드 글 전체 목록 보기 →</a>` : `<a href="/guides">다른 사용 가이드 찾아보기 →</a>`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(pageTitle)}</title><meta name="description" content="${escapeHtml(page.description)}"/><meta name="robots" content="index,follow,max-image-preview:large"/><meta name="theme-color" content="#3182f6"/><link rel="canonical" href="${escapeHtml(canonical)}"/>${page.updatesFeed ? `<link rel="alternate" type="application/rss+xml" title="말해가계부 업데이트 소식" href="${escapeHtml(`${origin}/updates.xml`)}"/>` : ""}<meta property="og:type" content="${type === "Article" ? "article" : "website"}"/><meta property="og:site_name" content="${escapeHtml(appName(env))}"/><meta property="og:locale" content="ko_KR"/><meta property="og:title" content="${escapeHtml(pageTitle)}"/><meta property="og:description" content="${escapeHtml(page.description)}"/><meta property="og:url" content="${escapeHtml(canonical)}"/>${publicOgImageMeta(origin)}${key === "home" ? '<meta name="naver-site-verification" content="7b69a98f38f2f22517982e0b6ed7da0a16160e98"/>' : ""}${publicAdsenseHead(env)}<script type="application/ld+json">${structured}</script><style>${publicContentStyles()}${faqLinkCss}${tableStackCss}${demoInputCss}${page.updatesFeed ? PUBLIC_UPDATES_CSS_V229143 : ""}${chartCss}${inlineWorksheet ? inlineWorksheet.cssHtml : ""}${page.demo ? publicPreviewStyles(true) : ""}${page.landing || sectionList.some((section) => section && section.shots) ? REAL_SCREENS_CSS_V229146 : ""}${page.landing ? publicLandingStyles() : ""}${page.demo ? publicTourStyles() : ""}${page.landing || page.demo ? ROOM_DOOR_CSS_V229192 : ""}</style>${page.demo ? `<link rel="stylesheet" href="${HOME_V2_CSS_ASSET_PATH}"/>` : ""}${adsHeadMarkup(env, adKey)}</head><body${key === "home" ? ' class="pubHome"' : ""}><a class="pubSkip" href="#main">본문으로 건너뛰기</a>${publicSiteNav(key)}<main class="pubWrap" id="main">${crumb}<article><header class="pubHero"><span class="pubEyebrow">${escapeHtml(page.eyebrow || "말해가계부")}</span><h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.intro)}</p>${page.demo ? publicAppPreviewHtml() : ""}<p class="pubMeta">${metaLine}</p>${page.basis ? `<p class="pubMeta pubBasis">${escapeHtml(page.basis)}</p>` : ""}${publicHeroActionsV229192(key, primary, secondary, invite)}</header>${page.notice ? `<p class="pubNote" id="revision-notice" role="note"><b>개정 알림</b> ${escapeHtml(page.notice)}</p>` : ""}${page.landing ? publicLandingHtml() : ""}${page.demo ? publicTourHtml() : ""}${toolHubHtml}${extras.summary}${toc}${chartHtml}${toolFirst ? inlineWorksheet.sectionHtml : ""}${sections}${page.updatesFeed ? publicUpdatesListV229143(PUBLIC_UPDATES_V229143) : ""}${inlineWorksheet && !toolFirst ? inlineWorksheet.sectionHtml : ""}${extras.sources}${faqs}${extras.service}${extras.related}</article>${adSlotMarkup(env, adKey)}<div class="pubReadingNext">${readingNext}</div>${page.landing ? publicLandingBand(env) : ""}${page.demo ? publicRoomDoorBandV229192(invite) : ""}${publicSiteFooter()}${inlineWorksheet ? inlineWorksheet.scriptHtml : ""}</main></body></html>`;
}

// V22.9.40 (B): 광고 게이트가 쓰는 화면 키는 정본 경로다. 정책·신원 페이지는 게이트의 허용 목록에 없다.
function publicContentAdKey(key = "home") {
  return key === "home" ? "/" : `/${key}`;
}

async function handlePublicContentPage(request, env, url, key = "home") {
  // V22.9.97 후원 지표: /support 에는 화면이 실제로 보일 때 방문 신호(POST /support/visit)를 보내는 작은 스크립트를 붙인다.
  // GET 응답에서는 세지 않는다(미리 렌더링 규칙과 GET 무변경 약속, public/support-page.js).
  const html = renderPublicContentPage(env, url, key);
  // V22.9.142 E4: 공개 안내·글 화면은 Cloudflare Web Analytics 스크립트를 CSP 에서 허용한다(site-config.js publicAnalyticsHeadersV229142).
  // V22.9.192: 초대 단추가 있는 쪽에는 단추를 누를 때 신호를 보내는 작은 스크립트를 붙인다(public/invite-clicks-v229192.js).
  const counted = key === "support" ? withSupportVisitScriptV22997(html) : Object.hasOwn(PUBLIC_INVITE_PAGES_V229177, key) ? withInviteClickScriptV229192(html) : html;
  return htmlResponse(counted, 200, publicAnalyticsHeadersV229142(adsHeaders(env, adsPublicRequestKeyV229106(env, url, publicContentAdKey(key)), { "cache-control": "public, max-age=300, stale-while-revalidate=600", "x-robots-tag": "index, follow" })));
}

async function publicDocumentResponse(request, env, url) {
  const worksheet = publicWorksheetResponseV229106(request, url);
  if (worksheet) return worksheet;
  if (!["GET", "HEAD"].includes(request.method) || url.pathname === "/") return null;
  const aliases = [
    ["/sitemap", "/site-map"], ["/service", "/service-guide"],
    ["/usage-guide", "/how-it-works"], ["/kakao-accountbook-guide", "/kakao-guide"],
    ["/budget-management-guide", "/budget-guide"], ["/family-accountbook", "/group-accountbook"],
    ["/data-security", "/security"], ["/about-service", "/about"],
    // V22.9.95 후원: /support 는 이제 /contact 별칭이 아니라 후원 안내 페이지다(/contact 는 그대로).
    ["/cookie-policy", "/cookies"],
    ["/data-policy", "/privacy"], ["/service-policy", "/terms"],
    // V22.9.142(애드센스 걷어내기, 사용자 11-24 결정 3·5): 합친 생활비 글 9편의 옛 주소 → 합친 글의 그 내용 절.
    // 셋째 칸(절 앵커)을 Location 에 붙인다. 붙이지 않으면 브라우저가 옛 주소의 앵커(#section-N)를 그대로 이어 붙여 다른 절로 간다.
    ["/year-end-tax-timeline-checklist", "/year-end-tax-expense-check", "#section-2"],
    ["/medical-education-donation-deductions", "/year-end-tax-expense-check", "#section-4"],
    ["/single-household-year-end-tax", "/year-end-tax-expense-check", "#section-6"],
    ["/dual-income-deduction-allocation", "/year-end-tax-expense-check", "#section-6"],
    ["/tax-refund-money-plan", "/year-end-tax-expense-check", "#section-7"],
    ["/payment-method-switch-nov-dec", "/card-income-deduction-basics", "#section-5"],
    ["/housing-deductions-overview", "/rent-tax-credit-records", "#section-6"],
    ["/inflation-budget-update", "/household-spending-statistics", "#section-7"],
    ["/utility-bills-seasonality", "/apartment-maintenance-fee", "#section-4"],
  ];
  // V22.9.154: 끝의 / 는 끝에서부터 한 번만 훑어 뗀다 — 정규식 /\/+$/ 는 가운데에 / 가 길게 이어진 경로에서 자리마다 다시 훑어(길이의 제곱)
  // 모든 공개 요청이 지나는 이 길에서 / 6만 개짜리 주소 하나가 2초 가까이 걸렸다(관리 화면 경로 정리와 같은 꼴, Codex 처음 검토 P2). 결과는 같다.
  let trimmedEnd = url.pathname.length;
  while (trimmedEnd > 0 && url.pathname.charCodeAt(trimmedEnd - 1) === 47) trimmedEnd -= 1;
  const path = url.pathname.slice(0, trimmedEnd);
  const alias = aliases.find(([from]) => from === path);
  if (alias || (path !== url.pathname && PUBLIC_CONTENT_PATHS.includes(path))) {
    return new Response(null, { status: 308, headers: {
      location: `${publicBaseUrl(env, url)}${alias ? alias[1] : path}${url.search}${alias?.[2] || ""}`,
      "cache-control": "public, max-age=3600",
    } });
  }
  let response = null;
  if (PUBLIC_CONTENT_PATHS.includes(path)) response = await handlePublicContentPage(request, env, url, path.slice(1));
  else if (path === "/robots.txt") response = handlePublicRobots(env, url);
  else if (path === "/sitemap.xml") response = handlePublicSitemap(env, url);
  // V22.9.143 D1: 업데이트 소식 RSS.
  else if (path === "/updates.xml") response = handlePublicUpdatesFeedV229143(env, url);
  else if (path === "/sitemap.xsl") response = handlePublicSitemapStylesheet(env, url);
  else if (path === "/ads.txt") response = handleAdsTxt(env);
  return response && request.method === "HEAD" ? headOnlyResponse(response) : response;
}

function handlePublicRobots(env = {}, url = null) {
  const origin = publicBaseUrl(env, url);
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /admin-view",
    "Disallow: /manage",
    "Disallow: /app",
    "Disallow: /my",
    "Disallow: /api/",
    "Disallow: /skill",
    "Disallow: /nlu-ops",
    "Disallow: /operation-center",
    "Disallow: /u/",
    "Disallow: /auth/",
    "Disallow: /internal/",
    "Disallow: /ops-",
    "Disallow: /backup",
    "Disallow: /transactions/",
    "Disallow: /settings",
    "Disallow: /households",
    "Disallow: /diagnostics",
    "Disallow: /identity-audit",
    "Disallow: /kakao-recent",
    "Disallow: /kakao-login-check",
    // V22.9.118 P-13: 후원 경유 주소(누른 수를 센 뒤 302)는 색인할 쪽이 아니다.
    "Disallow: /support/go/",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

function handlePublicSitemap(env = {}, url = null) {
  const origin = publicBaseUrl(env, url);
  const catalog = publicPageCatalog(env, url);
  const items = PUBLIC_CONTENT_PATHS.map((path) => `  <url>
    <loc>${escapeHtml(`${origin}${path}`)}</loc>
    <lastmod>${catalog[path === "/" ? "home" : path.slice(1)].updated}</lastmod>
    <changefreq>${path === "/" ? "weekly" : "monthly"}</changefreq>
    <priority>${path === "/" ? "1.0" : "0.7"}</priority>
  </url>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items}
</urlset>
`;
  return new Response(xml, { status: 200, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
}

function handlePublicSitemapStylesheet(env = {}, url = null) {
  const origin = publicBaseUrl(env, url);
  const xsl = `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9">
<xsl:output method="html" encoding="UTF-8" omit-xml-declaration="yes"/>
<xsl:template match="/">
<html lang="ko"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex,follow"/><title>말해가계부 XML 사이트맵</title><style>body{margin:0;background:#f7f9fc;color:#172033;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans KR',sans-serif}.wrap{max-width:1040px;margin:0 auto;padding:28px 18px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#312e81));color:#fff;border-radius:26px;padding:28px;margin-bottom:16px}.hero p{color:#e5e7eb;line-height:1.65}.card{background:#fff;border:1px solid #e4eaf2;border-radius:22px;overflow:auto;box-shadow:0 12px 32px rgba(15,23,42,.055)}table{width:100%;border-collapse:collapse;min-width:680px}th,td{padding:13px;text-align:left;border-bottom:1px solid #e8edf4}th{background:#f1f5f9}a{color:#3730a3}.note{color:#64748b;font-size:13px;margin-top:14px}</style></head><body><main class="wrap"><section class="hero"><h1>XML 사이트맵</h1><p>검색엔진이 공개 페이지를 찾도록 제공하는 표준 XML 문서입니다. 일반 사용자는 <a style="color:#FEE500" href="${escapeHtml(origin)}/site-map">웹 사이트맵</a>을 이용할 수 있습니다.</p></section><section class="card"><table><thead><tr><th>주소</th><th>최근 수정</th><th>갱신 주기</th></tr></thead><tbody><xsl:for-each select="s:urlset/s:url"><tr><td><a href="{s:loc}"><xsl:value-of select="s:loc"/></a></td><td><xsl:value-of select="s:lastmod"/></td><td><xsl:value-of select="s:changefreq"/></td></tr></xsl:for-each></tbody></table></section><p class="note">브라우저에서 표로 보이도록 스타일을 적용했으며 XML 구조 자체는 검색엔진용 표준 형식을 유지합니다.</p></main></body></html>
</xsl:template></xsl:stylesheet>`;
  return new Response(xsl, { status: 200, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}

function handleAdsTxt(env = {}) {
  const publisher = adsensePublisherIdForTxt(env);
  if (!publisher) return new Response("# AdSense publisher ID is not configured.\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(`google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

function renderBusinessInfoReviewCard(variant = "") {
  // V19.8.4: 카카오 심사용 본문 카드는 제거하고, 하단 사업자 푸터만 유지합니다.
  return "";
}
// @build:exports-start
export { handlePublicContentPage, publicDocumentResponse, publicOgImageMeta };
// @build:exports-end
