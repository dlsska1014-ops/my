// @build:imports-start
import { AB_UI_ICON_PATHS } from "./icon-paths.js";
import { categoryKeyRules } from "../web/quick-chip-icons.js";
import { AB_ICON_MASK, iconMaskUrl } from "./icon-mask-css.js";
// @build:imports-end

// V22.9.151 리포트 개편(/reports 생활비 리포트 월간·주간, /annual 연간 리포트)의 화면 CSS. 1년 캐시 자산 /assets/report-v229160.css 로 내려간다 —
// 바이트를 바꾸면 주소의 판 번호를 올리고 validate-immutable-asset-addresses-v2299 의 해시를 새로 적는다.
// - 홈(V22.9.150 hv2)·예산(V22.9.151 pl2)과 같은 문법: 큰 숫자 하나 → 문장 → 그림 → 밑줄 값. 카드마다 강조 하나, 빨강은 쓰지 않는다(예산을 넘었을 때만의 색),
//   늘고 준 것은 모양(▲▼)과 글(+·−)로 말하고 색은 보조다. 초록은 수입 막대에만. 웹에 이모지 없음.
// - 공용 조각(k2Card·k2Top·k2Eyebrow·k2Big·k2Foot·k2Head·k2Note·k2Flash·k2Sr)은 /assets/ledger-v229151.css 것을 그대로 쓴다(두 화면이 그 파일을 함께 싣는다).
//   여기에는 리포트만의 조각(rp3*)과, 두 화면이 계속 쓰는 옛 이름(.hero·.lrSeg·.lrWeeks·.lrBars·.lrBadges·.lrTag·.lrTrack·.reportMonthNav·.yearNav·.filters·.grid·
//   .tableWrap)을 새 문법으로 다시 꾸미는 규칙만 둔다. 카드는 옛 .card 가 아니라 k2Card 다 — 셸이 어두운 테마에서 .card 안의 글자색을 모두 물려받게 해서다.
//   하나만 예외: 광고 자리 바로 뒤 절(#pattern)은 여는 태그를 광고 검사가 보아 .card 그대로 두고, 셸이 건 모양과 글자색 물려받기를 그 절에서만 되돌린다.
// - 셸과 겨루는 규칙의 머리 main.rp3:is(.rp3,#_) 는 id 한 개의 무게를 낸다(:is 는 목록에서 가장 무거운 선택자의 무게를 갖는다 — #_ 인 요소는 없다).
//   셸이 :is(…)·:not(…) 을 겹쳐 무게를 키운 !important 규칙(머리 카드·표·입력·단추·링크 색)을 한 번에 넘기려는 것이다.
// - 색은 셸 공용 토큰(--ab12-*)만 — 어두운 테마·컬러톤을 그대로 따른다. 움직임은 ‘움직임 줄이기 설정 없음’ 안에만 두고, 없어도 처음부터 끝 모양이다.
// - 소비 분석(/my/analysis)은 이 파일을 싣지 않는다. 그 화면과 함께 쓰는 달 이동 내비(.reportMonthNav)는 마크업 그대로 두고 이 화면 안에서만 다시 꾸민다.
// - /annual 의 조회 줄(.filters)은 폼과 선택 칸이 제 내용보다 좁아질 수 있어야 한다(min-width:0) — 가계부 이름이 길어도 조회 단추가 화면 안에 남는다(감사 U11 과 같은 뜻).
// - 인쇄에서 감추는 것은 조작 요소(기간 고르기·카드 목표 폼·머리 링크)뿐이다. 접어 둔 본문(반복 지출 후보·비교 기준·월별 표)은 PDF 에도 남게 편다 —
//   화면 스크립트(reportPageMainV229151)가 인쇄 직전에 펴고, 스크립트가 없으면 ::details-content 규칙이 같은 일을 한다(아는 브라우저만).
// - 첫 그림 흐림 목록(끝줄)에는 금액이 늘 드는 자리만 둔다 — 공용 스크립트는 금액을 싼 자리에만 ‘준비됨’ 을 달아서, ‘확인 불가’ 같은 글이 든 자리를
//   넣으면 금액 가리기 중에 그 글이 계속 흐리다(금액일 때만 has-won 을 다는 자리: .rp3Sub b, 글자 큰 숫자 .k2Big.is-text 는 뺀다).
// - V22.9.160 W7: 기간 고르기(.lrSeg)의 고르지 않은 탭 글자(--k-mut #5f6b7a)가 밝은 테마의 탭 바탕(잉크 7%)에서 4.30:1 이었다 — 밝은 테마는 #4b5563
//   (5.99:1), 어두운 테마는 지금처럼 --k-mut(#b3bdc9, 7.46:1)이다. 고른 탭(잉크 바탕·흰 글자)은 그대로. 주소는 report-v229160.css 로 올렸다.
function reportCssV229151() {
  const ico = (name) => `--ab-ico:${iconMaskUrl(AB_UI_ICON_PATHS[name])};${AB_ICON_MASK}`;
  const catVars = categoryKeyRules().map((rule) => `.rp3 [data-ck="${rule.key}"]{--rp-ck:var(--ab12-cat-${rule.key}-ink)}`).join("\n");
  const S = "main.rp3:is(.rp3,#_)";
  // 한 색의 다섯 단(몫이 큰 분류부터 진하게). 빨강·초록을 쓰지 않으려고 강조색 하나를 바탕색과 섞는다.
  const step = (pct) => `color-mix(in srgb,var(--k-brand) ${pct}%,var(--k-surf))`;
  return `
.rp3{display:grid;gap:12px;align-content:start}
.rp3>*{min-width:0}
${S}>:is(.hero,.notice){margin:0!important}
${S}>.hero{max-width:none!important;padding:4px 2px 0!important;border:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;color:var(--k-ink)!important}
${S}>.hero h1{margin:0!important;font-size:24px!important;font-weight:800!important;line-height:1.25!important;letter-spacing:-.03em!important;color:var(--k-ink)!important}
${S}>.hero p{margin:4px 0 0!important;font-size:13.5px!important;line-height:1.5!important;color:var(--k-mut)!important}
${S} h2{margin:0!important;font-size:17px!important;font-weight:700!important;line-height:1.3!important;letter-spacing:-.02em!important;color:var(--k-ink)!important}
.rp3 .k2Head{flex-wrap:wrap;gap:4px 10px}
.rp3 .k2Head>span{font-variant-numeric:tabular-nums;white-space:normal;text-align:right}
.rp3 mark{white-space:nowrap}

.rp3Bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 10px}
${S} .lrSeg{display:inline-grid;grid-auto-flow:column;grid-auto-columns:minmax(60px,1fr);gap:4px;margin:0;padding:4px;border-radius:16px;background:color-mix(in srgb,var(--k-ink) 7%,transparent)}
${S} .lrSeg a{display:flex;align-items:center;justify-content:center;min-width:0;padding:0 12px;border:0;border-radius:12px;background:none;box-shadow:none;font-size:15px;font-weight:600;line-height:1.2;color:#4b5563!important;text-decoration:none;white-space:nowrap}
${S} .lrSeg a[aria-current="true"]{background:var(--k-ink);font-weight:700;color:var(--k-surf)!important}
html[data-ab-resolved-theme="dark"] ${S} .lrSeg{background:color-mix(in srgb,var(--k-ink) 10%,transparent)}
html[data-ab-resolved-theme="dark"] ${S} .lrSeg a:not([aria-current="true"]){color:var(--k-mut)!important}
${S} .reportMonthNav{position:static;display:inline-flex;align-items:center;gap:2px;max-width:100%;margin:0;padding:3px;border:1px solid var(--k-line);border-radius:16px;background:var(--k-surf);box-shadow:none;color:var(--k-ink)}
${S} .reportMonthNav :is(a,button){display:inline-flex;align-items:center;justify-content:center;margin:0;border:0;border-radius:12px!important;background:none!important;box-shadow:none;font:inherit;text-decoration:none;white-space:nowrap;cursor:pointer}
${S} .reportMonthArrow{flex:none;width:44px;padding:0;font-size:0!important;color:var(--k-ink)!important}
${S} .reportMonthArrow span{display:none}
${S} .reportMonthArrow::before{content:"";width:18px;height:18px;background:currentColor;${ico("chevron-right")}}
${S} .reportMonthNav>.reportMonthArrow:first-child::before{transform:rotate(180deg)}
${S} .reportMonthNav form{position:relative;display:flex;align-items:center;gap:4px;min-width:0;margin:0}
${S} .reportMonthNav label{display:flex;align-items:center;min-width:0;margin:0}
${S} .reportMonthNav label span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
${S} .reportMonthNav input[type="month"]{width:100%;min-width:0;max-width:168px;margin:0;padding:0 8px;border:1px solid var(--k-line);border-radius:12px!important;background:var(--ab12-input-bg,var(--k-surf))!important;color:var(--k-ink);font:inherit;font-size:16px;font-weight:600}
${S} .reportMonthNav button[type="submit"]{padding:0 12px;background:var(--ab12-action,#1d4ed8)!important;font-size:14px;font-weight:700;color:var(--ab12-on-action,#fff)!important}
${S} .reportMonthNav.abPick label{position:absolute;inset:0;opacity:0;pointer-events:none}
${S} .reportMonthNav.abPick .reportMonthPick{gap:4px;min-width:108px;padding:0 6px;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--k-ink)!important}
${S} .reportMonthPick::after{content:"";flex:none;width:14px;height:14px;background:var(--k-mut);${ico("chevron-down")}}
${S} .reportMonthNav.abPick:not(.isMonthChanged) button[type="submit"]{display:none}
${S} .reportMonthNav>span.reportMonthCurrent{display:none}
${S} .reportMonthNav>a.reportMonthCurrent{padding:0 12px;font-size:14px;font-weight:700;color:var(--k-acc)!important}
${S} .lrWeeks{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none;overflow:visible}
${S} .lrWeeks li{display:flex;margin:0}
${S} .lrWeeks a{display:inline-flex;align-items:center;height:44px;padding:0 14px;border:1px solid var(--k-line);border-radius:999px;background:var(--k-surf);font-size:13.5px;font-weight:600;line-height:1;color:var(--k-ink)!important;text-decoration:none;white-space:nowrap}
${S} .lrWeeks a.isFuture{color:var(--k-mut)!important}
${S} .lrWeeks a[aria-current="true"]{border-color:var(--k-ink);background:var(--k-ink);color:var(--k-surf)!important}

.rp3Cover{padding:20px 18px 0;border-radius:28px;overflow:hidden}
.rp3Cover.is-plain{padding-bottom:20px}
.rp3 .k2Top{align-items:baseline}
.rp3Scope{min-width:0;margin:0;overflow:hidden;font-size:13px;line-height:1.4;color:var(--k-mut);text-align:right;text-overflow:ellipsis;white-space:nowrap}
.rp3Say{margin:10px 0 0;font-size:16px;font-weight:600;line-height:1.55;letter-spacing:-.01em;color:var(--k-ink);word-break:keep-all}
${S} .rp3Say{text-wrap-style:balance}
.rp3 .k2Big{flex-wrap:wrap;row-gap:4px}
.rp3BigTag{margin-left:8px;padding:3px 9px;border-radius:999px;background:var(--k-raised);font-size:12px;font-style:normal;font-weight:700;line-height:1.3;letter-spacing:0;color:var(--k-mut);white-space:nowrap}
.rp3Aside{margin:6px 0 0;font-size:13.5px;line-height:1.5;color:var(--k-mut);word-break:keep-all}
.rp3Nb{display:inline-block}
.rp3Basis{margin:2px 0 0;font-size:12.5px;line-height:1.55;color:var(--k-mut)}
.rp3Basis>summary{display:inline-flex;align-items:center;gap:5px;min-height:44px;margin:0 0 0 -4px;padding:0 4px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer;list-style:none}
.rp3Basis>summary::-webkit-details-marker{display:none}
.rp3Basis>summary::before{content:"";width:15px;height:15px;background:currentColor;${ico("circle-alert")}}
.rp3Basis>p{margin:0 0 6px;word-break:keep-all}
.rp3Cmp{display:grid;gap:12px;margin:14px 0 0}
.rp3Cmp>div{display:grid;gap:6px;min-width:0}
.rp3Cmp p{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0;font-size:13px;line-height:1.4;color:var(--k-mut)}
.rp3Cmp p>b{flex:none;font-size:14px;font-weight:700;color:var(--k-ink);font-variant-numeric:tabular-nums}
.rp3Cmp>div>span{display:block;height:12px;border-radius:6px;background:var(--k-track);overflow:hidden}
.rp3Cmp>div>span>i{display:block;width:var(--f,0%);height:100%;border-radius:6px;background:var(--k-brand)}
.rp3Cmp>.is-prev>span>i{background:color-mix(in srgb,var(--k-ink) 28%,transparent)}
.rp3CoverFoot{margin:18px -18px 0;border-top:1px solid var(--k-line);background:color-mix(in srgb,var(--k-raised) 62%,var(--k-surf))}
.rp3CoverFoot>.k2Foot{margin:0;border:0;background:none}
.rp3 .k2Foot dt{line-height:1.4;word-break:keep-all}
.rp3 .k2Foot .rp3FootNote{order:2;font-size:12px;font-weight:500;line-height:1.45;color:var(--k-mut);word-break:keep-all;overflow-wrap:normal}
.rp3 .k2Foot dt.rp3FootSplit{display:contents}
.rp3 .k2Foot dt.rp3FootSplit>i{display:none}
.rp3 .k2Foot dd:not(.rp3FootNote){order:1}
.rp3 .lrBadges{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0 18px 16px;list-style:none}
.rp3 .lrBadges li{display:inline-flex;align-items:center;gap:5px;min-height:28px;margin:0;padding:3px 10px 3px 8px;border:1px solid var(--k-line);border-radius:999px;background:var(--k-surf);font-size:12.5px;font-weight:600;line-height:1.3;color:var(--k-ink)}
.rp3 .lrBadges li::before{content:"";flex:none;width:13px;height:13px;background:var(--k-brand);${ico("check")}}

.rp3AvgKey{display:inline-flex;align-items:center;gap:6px}
.rp3AvgKey::before{content:"";width:16px;height:0;border-top:1.5px dashed color-mix(in srgb,var(--k-ink) 55%,transparent)}
.rp3 .lrBars{position:relative;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px;height:150px;margin:0;padding:0}
.rp3 .lrBars>span{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-width:0;height:100%}
.rp3 .lrBars i{display:block;flex:none;width:100%;max-width:28px;height:calc((100% - 20px)*var(--h,0));min-height:3px;border-radius:4px 4px 2px 2px;background:${step(34)}}
.rp3 .lrBars i.isTop{background:var(--k-brand)}
.rp3 .lrBars i.isFuture{background:var(--k-track)}
.rp3 .lrBars b{display:block;flex:none;height:16px;margin:4px -8px 0;font-size:11px;font-weight:600;line-height:16px;text-align:center;color:var(--k-mut)}
.rp3Avg{position:absolute;left:0;right:0;bottom:calc(20px + (100% - 20px)*var(--y,0));height:0;border-top:1.5px dashed color-mix(in srgb,var(--k-ink) 55%,transparent);pointer-events:none}
.rp3Daily .rp3Aside{margin-top:12px}
.rp3Daily .rp3BarNote{margin-top:10px}
.rp3Daily .rp3BarNote+.rp3Aside{margin-top:4px}
.rp3Daily.is-flat .lrBars{height:44px}

.rp3Mix{display:flex;gap:2px;height:12px;margin:0 0 14px;border-radius:6px;overflow:hidden}
.rp3Mix i{flex:var(--g,1) 1 0;min-width:3px;background:var(--k-brand)}
.rp3Mix i:nth-child(2){background:${step(72)}}
.rp3Mix i:nth-child(3){background:${step(52)}}
.rp3Mix i:nth-child(4){background:${step(36)}}
.rp3Mix i:nth-child(5){background:${step(24)}}
.rp3Mix i.is-rest{background:var(--k-track)}
${S} .tableWrap{margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;overflow:visible!important}
${S} .tableWrap::before{content:none!important;display:none!important}
${S} table{width:100%;min-width:0;margin:0;border:0;border-collapse:collapse;background:none!important;color:var(--k-ink)!important}
${S} :is(th,td){padding:11px 0!important;border:0!important;border-bottom:1px solid var(--k-line)!important;background:none!important;font-size:15px!important;font-weight:400;line-height:1.35;text-align:left;vertical-align:middle;color:var(--k-ink)!important}
${S} th{padding:0 0 8px!important;font-size:12.5px!important;font-weight:500!important;color:var(--k-mut)!important}
${S} tbody tr:last-child td{padding-bottom:2px!important;border-bottom:0!important}
${S} :is(th,td):nth-child(2){text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
${S} td:nth-child(2){font-weight:700}
${S} :is(th,td):nth-child(3){width:58px;text-align:right;color:var(--k-mut)!important;white-space:nowrap}
${S} td:nth-child(3){font-size:13.5px!important}
${S} td:first-child b{font-weight:600;overflow-wrap:anywhere}
${S} td:first-child:not([colspan])::before{content:"";display:inline-block;width:8px;height:8px;margin-right:9px;border-radius:2px;background:var(--k-track);vertical-align:1px}
${S} tbody tr:nth-child(1) td:first-child::before{background:var(--k-brand)}
${S} tbody tr:nth-child(2) td:first-child::before{background:${step(72)}}
${S} tbody tr:nth-child(3) td:first-child::before{background:${step(52)}}
${S} tbody tr:nth-child(4) td:first-child::before{background:${step(36)}}
${S} tbody tr:nth-child(5) td:first-child::before{background:${step(24)}}
${S} td[colspan]{padding:18px 0 6px!important;font-size:14px!important;text-align:center;color:var(--k-mut)!important}
${S} .rp3RestLine{margin-top:10px}
${S} :is(.rp3MonthTable,.rp3DayTable) table{margin:2px 0 12px}
${S} :is(.rp3MonthTable,.rp3DayTable) tbody th{padding:9px 0!important;font-size:14px!important;font-weight:600!important;color:var(--k-ink)!important}
${S} :is(.rp3MonthTable,.rp3DayTable) td{padding:9px 0!important;font-size:14px!important;font-weight:600;color:var(--k-ink)!important}
${S} .rp3MonthTable td{width:38%}
${S} .rp3MonthTable thead th:not(:first-child){width:38%}
${S} :is(.rp3MonthTable,.rp3DayTable) tbody tr:last-child :is(th,td){padding-bottom:2px!important;border-bottom:0!important}

.rp3Lead{margin:-6px 0 14px;font-size:13.5px;line-height:1.55;color:var(--k-mut);word-break:keep-all}
${S} :is(.rp3Lead,.rp3Empty,.rp3Hint) a{font-weight:700;color:var(--k-acc)!important;text-underline-offset:3px}
.rp3Rows{display:grid;gap:16px;margin:0;padding:0;list-style:none}
.rp3Rows>li{display:grid;gap:6px;min-width:0;margin:0}
.rp3Rows.is-flat{gap:10px}
.rp3Rows.is-flat :is(.rp3Track,.rp3RowSub){display:none}
.rp3RowTop{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.rp3RowTop>b{min-width:0;font-size:15px;font-weight:600;overflow-wrap:anywhere}
.rp3RowTop>strong{flex:none;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.rp3RowSub{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 10px;font-size:13px;line-height:1.4;color:var(--k-mut)}
.rp3Delta{display:inline-flex;align-items:baseline;gap:4px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--k-mut)}
.rp3Delta>i{font-size:9px;font-style:normal;line-height:1;transform:translateY(-1px)}
.rp3Delta.is-up{color:var(--k-warn-t)}
.rp3Delta.is-down{color:var(--k-acc)}
.rp3Track{position:relative;height:8px;border-radius:4px;background:var(--k-track)}
.rp3Track>i{position:absolute;inset:0 auto 0 0;width:var(--f,0%);max-width:100%;border-radius:4px;background:var(--k-brand)}
.rp3Track>u{position:absolute;top:-3px;bottom:-3px;left:var(--n,0%);width:2px;margin-left:-1px;border-radius:1px;background:var(--k-ink);text-decoration:none}
.rp3Key{display:flex;flex-wrap:wrap;gap:4px 12px;margin:12px 0 0;font-size:12.5px;line-height:1.4;color:var(--k-mut)}
.rp3Key span{display:inline-flex;align-items:center;gap:6px}
.rp3Key span::before{content:"";flex:none;width:2px;height:12px;border-radius:1px;background:var(--k-ink)}
.rp3 :is(.k2Card,.card)>.k2Note{margin-top:14px;word-break:keep-all}
.rp3 .k2Card>.k2Flash{margin:0 0 14px}
.rp3Warn{border:1px solid color-mix(in srgb,var(--k-warn) 35%,var(--k-line));background:color-mix(in srgb,var(--k-warn) 8%,var(--k-surf));color:var(--k-ink);word-break:keep-all}
main.rp3 #pattern{margin:0!important;padding:18px!important;border:1px solid var(--k-line)!important;border-radius:24px!important;background:var(--k-surf)!important;box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04))!important;color:var(--k-ink)!important}
main.rp3 #pattern :is(.k2Head>span,.rp3Lead,.rp3Key,.k2Note,.rp3Empty,.rp3Delta){color:var(--k-mut)!important}
main.rp3 #pattern .rp3Delta.is-up{color:var(--k-warn-t)!important}
main.rp3 #pattern .rp3Delta.is-down{color:var(--k-acc)!important}

${S} .rp3Sub{margin:18px 0 6px!important;font-size:13.5px!important;font-weight:600!important;line-height:1.4!important;letter-spacing:0!important;color:var(--k-mut)!important}
${S} :is(.rp3Lead,.k2Head)+.rp3Sub{margin-top:0!important}
.rp3Sub b{margin-left:2px;font-size:15px;font-weight:700;color:var(--k-ink);font-variant-numeric:tabular-nums}
.rp3List{margin:0;padding:0;list-style:none}
.rp3List>li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;min-height:60px;margin:0;padding:8px 0;border-top:1px solid var(--k-line)}
.rp3List>li:first-child{border-top:0}
.rp3List>li.has-day{grid-template-columns:46px minmax(0,1fr) auto}
.rp3Day{display:grid;place-items:center;align-content:center;width:46px;height:46px;border-radius:14px;background:var(--k-raised);font-size:17px;font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;color:var(--k-ink)}
.rp3Day small{font-size:10px;font-weight:600;color:var(--k-mut)}
.rp3List>li>div:not(.amt){display:flex;flex-direction:column;gap:2px;min-width:0}
.rp3List li b{font-size:15px;font-weight:600;line-height:1.35;word-break:keep-all;overflow-wrap:anywhere}
.rp3List li small{font-size:12.5px;line-height:1.4;color:var(--k-mut)}
.rp3List .amt{display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:15px;font-weight:700;line-height:1.3;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--k-ink)}
.rp3 .lrTag{display:inline-flex;align-items:center;gap:4px;height:22px;margin:0;padding:0 8px;border-radius:999px;background:var(--k-raised);font-size:11.5px;font-weight:700;line-height:1;color:var(--k-mut)}
.rp3 .lrTag.isOk{padding-left:6px;background:color-mix(in srgb,var(--k-brand) 14%,var(--k-surf));color:var(--k-acc)}
.rp3 .lrTag.isOk::before{content:"";width:11px;height:11px;background:currentColor;${ico("check")}}
.rp3 .lrTag.isWarn{background:color-mix(in srgb,var(--k-warn) 13%,var(--k-surf));color:var(--k-warn-t)}
.rp3 .lrTag.isWarn::before{content:"";width:6px;height:6px;border-radius:1px;background:currentColor;transform:rotate(45deg)}
.rp3Line{margin:0;font-size:14px;line-height:1.5;color:var(--k-mut)}
.rp3Line b{font-weight:700;color:var(--k-ink);font-variant-numeric:tabular-nums}
.rp3Empty{margin:0;padding:16px 14px;border:1px dashed var(--k-line);border-radius:16px;font-size:13.5px;line-height:1.6;text-align:center;color:var(--k-mut);word-break:keep-all}
.rp3Hint{margin:12px 0 0;font-size:12.5px;line-height:1.55;color:var(--k-mut);word-break:keep-all}
.rp3Fold{margin:10px 0 0;border-top:1px solid var(--k-line)}
.rp3Fold>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;cursor:pointer;list-style:none;font-size:14px;font-weight:600;color:var(--k-ink)}
.rp3Fold>summary::-webkit-details-marker{display:none}
.rp3Fold>summary::after{content:"";flex:none;width:16px;height:16px;background:var(--k-mut);${ico("chevron-right")};transform:rotate(90deg)}
.rp3Fold[open]>summary::after{transform:rotate(-90deg)}
.rp3Fold>.rp3Line{margin:0 0 4px}
.rp3Fold .rp3List>li{min-height:52px}
.rp3Fold .rp3Hint{margin:8px 0 12px}
${S} .rp3Fold+.rp3Sub{margin-top:0!important;padding-top:16px;border-top:1px solid var(--k-line)}

.rp3Cards{display:grid;margin:0;padding:0;list-style:none}
.rp3Cards>li{display:grid;gap:6px;min-width:0;margin:0;padding:14px 0 6px;border-top:1px solid var(--k-line)}
.rp3Cards>li:first-child{padding-top:0;border-top:0}
.rp3Cards>li:last-child{padding-bottom:0}
.rp3 .lrTrack{height:8px;margin:2px 0 0;border-radius:4px;background:var(--k-track);overflow:hidden}
.rp3 .lrTrack i{display:block;height:100%;border-radius:4px;background:var(--k-brand)}
.rp3Goal{margin:0;font-size:13px;line-height:1.45;color:var(--k-mut)}
.rp3Target{margin:0;border-top:0}
.rp3Target>summary{display:inline-flex;justify-content:flex-start;gap:4px;min-height:44px;font-weight:700;color:var(--k-acc)}
.rp3Target>summary::after{width:14px;height:14px;background:currentColor}
${S} .rp3Target form{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin:0;padding:2px 0 6px}
${S} .rp3Target input{width:100%;min-width:0;min-height:48px!important;margin:0;padding:0 12px!important;border:1px solid var(--k-line)!important;border-radius:12px!important;background:var(--ab12-input-bg,var(--k-surf))!important;box-shadow:none;color:var(--k-ink)!important;font:inherit;font-size:16px!important;font-variant-numeric:tabular-nums}
${S} :is(.rp3Target,.rp3Auto,.rp3Actions) button,${S} .rp3Actions a{display:inline-flex;align-items:center;justify-content:center;width:auto;min-height:48px!important;margin:0!important;padding:0 16px!important;border:0!important;border-radius:12px!important;background:var(--ab12-action,#1d4ed8)!important;box-shadow:none!important;font:inherit;font-size:15px!important;font-weight:700!important;line-height:1.3;color:var(--ab12-on-action,#fff)!important;text-decoration:none!important;cursor:pointer}
.rp3Target .rp3Hint{margin:0 0 8px}

${S} .rp3Share .share{display:block;width:100%;height:204px;min-height:120px!important;margin:0;padding:14px 16px!important;border:1px solid var(--k-line)!important;border-radius:18px 18px 18px 6px!important;background:var(--k-raised)!important;box-shadow:none!important;color:var(--k-ink)!important;font:inherit;line-height:1.55!important;resize:vertical}
.rp3Actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0 0}
.rp3Share .rp3Actions{margin-top:0}
.rp3Peek{margin-top:14px}
${S} .rp3Peek .share{margin:0 0 12px}
${S} .rp3Actions :is(button,a).is-quiet{border:1px solid var(--k-line)!important;background:var(--k-surf)!important;color:var(--k-ink)!important}
.rp3Auto{padding:0}
.rp3Auto>details>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:60px;padding:0 18px;border-radius:24px;cursor:pointer;list-style:none}
.rp3Auto>details>summary::-webkit-details-marker{display:none}
.rp3Auto>details>summary>span{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--k-mut);white-space:nowrap}
.rp3Auto>details>summary>span::after{content:"";flex:none;width:16px;height:16px;background:var(--k-mut);${ico("chevron-right")};transform:rotate(90deg)}
.rp3Auto>details[open]>summary>span::after{transform:rotate(-90deg)}
.rp3AutoBody{display:grid;gap:12px;padding:0 18px 18px}
.rp3AutoBody>*{margin:0}
.rp3AutoBody>p:not(.k2Note){font-size:14px;line-height:1.6;color:var(--k-mut);word-break:keep-all}
${S} .rp3Auto form{display:grid;gap:8px;margin:0}
${S} .rp3Auto label{display:flex;align-items:center;gap:10px;min-height:48px;margin:0;padding:0 14px;border:1px solid var(--k-line);border-radius:14px;background:none;font-size:15px;font-weight:600;color:var(--k-ink)!important}
${S} .rp3Auto input[type="checkbox"]{flex:none;width:20px;height:20px;margin:0;accent-color:var(--ab12-action,#1d4ed8)}

${S}.rp3Y>.hero{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.rp3YearHead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;flex:1 1 100%;min-width:0}
${S}.rp3Y>.hero>p{flex:1 1 100%;margin:0!important}
${S} .yearNav{display:inline-flex;align-items:center;gap:2px;margin:0;padding:3px;border:1px solid var(--k-line);border-radius:16px;background:var(--k-surf)}
${S} .yearNav :is(a,span){display:inline-flex;align-items:center;justify-content:center;min-width:44px!important;min-height:44px!important;padding:0!important;border-radius:12px!important;background:none!important;font-size:0!important;color:var(--k-ink)!important;text-decoration:none}
${S} .yearNav :is(a,span)::before{content:"";width:18px;height:18px;background:currentColor;${ico("chevron-right")}}
${S} .yearNav :is(a,span):first-child::before{transform:rotate(180deg)}
${S} .yearNav :is(a.disabled,span.disabled){opacity:.35!important;pointer-events:none}
${S} .yearNav b{min-width:72px;padding:0 4px;font-size:15px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums;color:var(--k-ink)}
${S} .yearNav b::after{content:"년"}
${S} .filters{display:flex;align-items:center;gap:8px;flex:1 1 100%;min-width:0;max-width:100%;margin:0!important;padding:0!important;border:0!important;background:none!important}
${S} .filters select{flex:1 1 auto;width:auto;min-width:0;max-width:340px}
${S} .filters :is(select,button){height:auto!important;min-height:44px!important;margin:0!important;padding:0 12px!important;border:1px solid var(--k-line)!important;border-radius:12px!important;background:var(--ab12-input-bg,var(--k-surf))!important;box-shadow:none!important;color:var(--k-ink)!important;font:inherit;font-size:15px!important}
${S} .filters button{flex:none;border-color:transparent!important;background:var(--ab12-action,#1d4ed8)!important;font-weight:700!important;color:var(--ab12-on-action,#fff)!important;cursor:pointer}
${S}>.notice{padding:14px 16px!important;border:1px solid color-mix(in srgb,var(--k-warn) 35%,var(--k-line))!important;border-radius:16px!important;background:color-mix(in srgb,var(--k-warn) 8%,var(--k-surf))!important;font-size:14px;line-height:1.6;color:var(--k-ink)!important}
.rp3Fig{margin:16px 0 0}
.rp3Months{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;height:136px}
.rp3Months>span{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:minmax(0,1fr) 20px;align-items:end;gap:0 2px;min-width:0;height:100%}
.rp3Months i{display:block;height:calc(100%*var(--h,0));min-height:2px;border-radius:3px 3px 1px 1px}
.rp3Months i.isIn{background:color-mix(in srgb,var(--k-pos) 30%,var(--k-surf));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--k-pos) 55%,transparent)}
.rp3Months i.isOut{background:${step(46)}}
.rp3Months .is-cur i.isOut{background:var(--k-brand)}
.rp3Months i.isZero{background:var(--k-track);box-shadow:none}
.rp3Months b{grid-column:1/-1;align-self:end;font-size:11px;font-weight:600;line-height:16px;text-align:center;color:var(--k-mut)}
.rp3Months .is-cur b{font-weight:800;color:var(--k-ink)}
.rp3Months .is-later b{opacity:.6}
.rp3Fig.is-flat .rp3Months{height:44px}
.rp3Keys{display:flex;flex-wrap:wrap;gap:4px 14px;margin:10px 0 0;font-size:12px;line-height:18px;color:var(--k-mut)}
.rp3Keys span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.rp3Keys span::before{content:"";width:10px;height:10px;border-radius:2px;background:var(--k-brand)}
.rp3Keys .isIn::before{background:color-mix(in srgb,var(--k-pos) 30%,var(--k-surf));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--k-pos) 55%,transparent)}
${S} .rp3Cover>.grid{display:block!important;margin:18px -18px 0!important;padding:0!important;border:0!important;border-top:1px solid var(--k-line)!important;border-radius:0!important;background:color-mix(in srgb,var(--k-raised) 62%,var(--k-surf))!important;box-shadow:none!important}
${S} .rp3Cover>.grid>.k2Foot{margin:0;border:0;background:none}
.rp3CatList{display:grid;gap:14px;margin:0;padding:0;list-style:none}
.rp3CatList li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;margin:0}
${S} .rp3CatList .abCat{width:36px;height:36px}
.rp3CatList p{display:flex;justify-content:space-between;gap:8px;margin:0 0 7px;font-size:15px;font-weight:600;line-height:1.25;color:var(--k-ink)}
.rp3CatList p span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rp3CatList div>span{display:block;height:8px;border-radius:999px;background:var(--k-raised);overflow:hidden}
.rp3CatList div>span>i{display:block;width:var(--w,0%);height:100%;border-radius:inherit;background:var(--rp-ck,var(--k-mut))}
.rp3CatList li>b{min-width:76px;font-size:15px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
${catVars}
.rp3Deduct{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 12px}
.rp3Deduct>div{display:flex;flex-direction:column;gap:3px;min-width:0;padding:14px;border-radius:16px;background:var(--k-raised)}
.rp3Deduct small{font-size:12.5px;line-height:1.4;color:var(--k-mut);word-break:keep-all}
.rp3Deduct b{font-size:17px;font-weight:700;line-height:1.3;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;color:var(--k-ink)}
.rp3Deduct b+small{align-self:flex-start;margin-top:3px;padding:2px 8px;border-radius:999px;background:var(--k-surf);font-size:11.5px;font-weight:700}
.rp3Tax>p:not(.k2Note):not(.rp3Lead){margin:0;font-size:13.5px;line-height:1.6;color:var(--k-mut);word-break:keep-all}

@media (max-width:359px){.rp3Bar>*{flex:1 1 100%}${S} .lrSeg{display:grid}${S} .reportMonthNav{display:flex;justify-content:space-between}.rp3 .k2Foot>div{flex-wrap:wrap}.rp3 .k2Foot .rp3FootNote{flex-basis:100%;text-align:right}.rp3 .k2Top{flex-wrap:wrap}.rp3Scope{flex-basis:100%;text-align:left;white-space:normal}.rp3Actions{grid-template-columns:minmax(0,1fr)}.rp3 .lrBars{gap:2px}.rp3Months{gap:3px}.rp3Months>span{gap:0 1px}.rp3Deduct{grid-template-columns:minmax(0,1fr)}}
@media (min-width:900px){.rp3{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.rp3>*{grid-column:1/-1}.rp3>:is(.rp3Daily,.rp3Cats,#pattern,#fixed,#cards,.rp3Share){grid-column:auto}.rp3Cover{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:36px;align-content:start;padding:24px 26px 0}.rp3Cover>*{grid-column:1}.rp3Cover>.k2Top{grid-column:1/-1}.rp3Cover>:is(.rp3Cmp,.rp3Fig){grid-column:2;grid-row:2/span 5;align-self:center;margin-top:0}.rp3Cover>.rp3CoverFoot,${S} .rp3Cover>.grid{grid-column:1/-1;margin:22px -26px 0!important}.rp3 .rp3Cover .k2Foot{padding:14px 26px 16px}.rp3 .lrBadges{padding:0 26px 16px}.rp3Daily{display:flex;flex-direction:column}.rp3 .lrBars{flex:1 1 188px;height:auto;min-height:188px}.rp3Daily.is-flat .lrBars{flex:0 0 44px;min-height:0}.rp3Export .rp3Actions{grid-template-columns:repeat(2,minmax(0,240px))}.rp3Months{height:168px}.rp3Fig.is-flat .rp3Months{height:44px}.rp3CatList{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 28px}.rp3YearHead{flex:0 1 auto;justify-content:flex-start;gap:8px 20px}${S}.rp3Y>.hero .filters{flex:0 1 340px;margin-left:auto!important}${S}.rp3Y>.hero>p{order:3}.rp3Y:not(:has(>.adSlot))>:is(.rp3Top6,.rp3Tax){grid-column:auto}.rp3Y:not(:has(>.adSlot))>.rp3Top6 .rp3CatList{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:no-preference){
.rp3 .lrBars i,.rp3Months i{transform-origin:50% 100%;animation:rp3Grow .7s var(--k-ease) both}
.rp3Cmp>div>span>i,.rp3Track>i,.rp3 .lrTrack i,.rp3CatList div>span>i{transform-origin:0 50%;animation:rp3GrowX .7s var(--k-ease) both}
.rp3Mix{animation:rp3Wipe .8s var(--k-ease) both}
.rp3Say mark{animation:rp3MarkIn .8s var(--k-ease) .35s both}
.rp3Fold>summary::after,.rp3Auto>details>summary>span::after{transition:transform var(--ab12-dur,180ms) var(--k-ease)}
@keyframes rp3Grow{from{transform:scaleY(0)}}
@keyframes rp3GrowX{from{transform:scaleX(0)}}
@keyframes rp3Wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes rp3MarkIn{from{background-size:0% 62%}}
}
@media (hover:hover) and (pointer:fine){${S} .reportMonthNav :is(a,button):hover,${S} .yearNav a:hover{background:var(--k-raised)!important}.rp3 .k2Head>a:hover{text-decoration:underline}}
@media (forced-colors:active){.rp3Cmp>div>span,.rp3Track,.rp3 .lrTrack,.rp3Mix{border:1px solid CanvasText}.rp3Cmp>div>span>i,.rp3Track>i,.rp3 .lrTrack i,.rp3 .lrBars i,.rp3Months i,.rp3Mix i{background:Highlight;forced-color-adjust:none}.rp3Track>u{background:CanvasText}.rp3Months i.isIn{background:Canvas;border:2px solid CanvasText;box-shadow:none}.rp3Months i.isOut,.rp3Months .is-cur i.isOut{background:Highlight}.rp3Months i.isZero{background:GrayText;border:0}.rp3Keys span::before{background:Highlight;forced-color-adjust:none}.rp3Keys .isIn::before{background:Canvas;border:2px solid CanvasText;box-shadow:none}.rp3Mix i.is-rest{background:Canvas}}
@media print{.rp3 :is(.rp3Target,.rp3Bar,.lrWeeks,.rp3Export,.abDeskActions,.k2Head>a),${S} .abHeadNoteToggle{display:none!important}.rp3 :is(.rp3Fold,.rp3Basis)>summary{pointer-events:none}.rp3 :is(.rp3Fold,.rp3Basis)>summary::after{display:none}.rp3{display:block}.rp3>.k2Card,${S}>.hero,main.rp3 #pattern{margin:0 0 12px!important;box-shadow:none!important;break-inside:avoid}.rp3 *{animation:none!important;transition:none!important}}
@media print{.rp3 :is(.rp3Fold,.rp3Basis):not(.rp3Target)::details-content{content-visibility:visible!important;height:auto!important}}
html[data-ab-hide-amounts] .rp3 :is(.k2Big:not(.is-text) b,.k2Foot dd.has-won,.has-won:is(.rp3Say,.rp3Aside,.rp3Goal,.rp3Lead,.rp3Hint,.rp3Delta),.rp3Cmp p>b,.rp3AvgKey,.rp3Cats td:nth-child(2),.rp3RowTop>strong,.rp3Sub b.has-won,.rp3List .amt,.rp3Line b,.rp3CatList li>b,.rp3Deduct b,.rp3MonthTable td,.rp3DayTable td):not([data-ab-private-ready]){filter:blur(9px)}
`;
}

let REPORT_CSS_CACHE_V229151 = "";
function reportCssAssetV229151() {
  if (!REPORT_CSS_CACHE_V229151) REPORT_CSS_CACHE_V229151 = reportCssV229151();
  return REPORT_CSS_CACHE_V229151;
}

// @build:exports-start
export { reportCssAssetV229151 };
// @build:exports-end
