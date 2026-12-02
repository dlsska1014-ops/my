// @build:imports-start
import { AB_UI_ICON_PATHS } from "./icon-paths.js";
import { AB_ICON_MASK, iconMaskUrl } from "./icon-mask-css.js";
// @build:imports-end

// V22.9.151 계획(예산)·리포트 개편의 화면 CSS. 1년 캐시 자산 /assets/ledger-v229151.css 로 내려간다 — 바이트를 바꾸면 주소의 판 번호를 올리고
// validate-immutable-asset-addresses-v2299 의 해시를 새로 적는다.
// - 적용 판(검사 고쳐 쓰기에서 찾음): 막대가 늘어나는 곡선은 막대 전용 칸(--ab12-ease-gauge — V22.9.12 눈금 규칙), 준비 알림이 걸린 일정의
//   날짜 상자는 컬러톤을 따른다(--ab12-accent-soft·--ab12-accent — V22.8.82 사용자 결함 ‘블루 톤에서도 정기 강조가 amber’ 가 다시 나지 않게).
//   적용분 Codex 처음 검토: 같은 알림의 일정 칩·접힌 줄의 점도 강조색. 재검토: 알림 칩에 투명 외곽선 — 강제 색 모드(색이 시스템 색으로 바뀜)에서만 보여
//   알림이 색으로만 갈리지 않게 한다(글은 화면이 칩 뒤 숨은 글·접힌 줄 끝 ‘준비 알림’ 으로 준다).
// - 홈(V22.9.150 hv2)과 같은 문법: 큰 숫자 하나 → 문장 → 그림 → 밑줄 값. 카드마다 강조 하나, 빨강은 예산을 넘었을 때만, 경고색은 85% 부터,
//   색만으로 뜻을 전하지 않음(상태 표는 글 + 모양), 웹에 이모지 없음.
// - 색은 셸 공용 토큰(--ab12-*)만 쓴다(어두운 테마·컬러톤을 그대로 따른다). 공용 조각은 k2*, 예산 화면은 pl2*, 리포트는 rp3*(뒤에 더한다).
// - 옛 화면 클래스(.card·.hero·.metric·.planGrid …)에 걸린 여러 판의 규칙과 겹치지 않게 새 이름만 꾸민다. 저장 스크립트가 기대는 이름(.planLine·
//   .abBudgetPreview·.abBudgetRemove·.abBudgetRowNote)은 그대로 쓰되 .pl2 아래에서 다시 꾸민다(셸의 .abPageBudgets 규칙보다 구체적으로).
// - 움직임은 ‘움직임 줄이기 설정 없음’ 안에만 둔다. 스크립트가 없어도 처음부터 끝 모양이다.
function ledgerKitCssV229151() {
  const chevron = `--ab-ico:${iconMaskUrl(AB_UI_ICON_PATHS["chevron-right"])};${AB_ICON_MASK}`;
  return `
.k2{--k-ink:var(--ab12-text,#191f28);--k-mut:var(--ab12-muted,#5f6b7a);--k-line:var(--ab12-line,#e9ebee);--k-surf:var(--ab12-surface,#fff);--k-raised:var(--ab12-surface-raised,#f4f6f8);--k-brand:var(--ab12-brand,#3182f6);--k-acc:var(--ab12-accent,#1d4ed8);--k-pos:var(--pos,#087a55);--k-warn:var(--ab12-gauge-warn,#c2410c);--k-warn-t:var(--ab12-warn-text,#9a3412);--k-over:var(--ab12-gauge-over,#b91c1c);--k-over-t:var(--ab12-bad-text,var(--ab12-gauge-over,#b91c1c));--k-mark:color-mix(in srgb,var(--k-brand) 26%,transparent);--k-track:color-mix(in srgb,var(--k-ink) 8%,transparent);--k-ease:var(--ab12-ease,cubic-bezier(.2,.8,.2,1));color:var(--k-ink)}
[data-ab-resolved-theme="dark"] .k2{--k-mark:color-mix(in srgb,var(--k-brand) 42%,transparent);--k-track:color-mix(in srgb,var(--k-ink) 14%,transparent)}
.k2 .k2Sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.k2 mark{padding:0 2px;border-radius:3px;background:linear-gradient(var(--k-mark),var(--k-mark)) 0 88%/100% 62% no-repeat;color:inherit;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.k2Card{position:relative;min-width:0;margin:0;padding:18px;border:1px solid var(--k-line);border-radius:24px;background:var(--k-surf);box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04));color:var(--k-ink)}
.k2Head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px;margin:0 0 14px}
.k2Head h2,body .pl2 .k2Head h2{margin:0;font-size:17px!important;font-weight:700;line-height:1.3;letter-spacing:-.02em;color:var(--k-ink)}
.k2Head>a{display:inline-flex;align-items:center;min-height:44px;margin:-8px -8px -8px 0;padding:0 8px;border-radius:12px;font-size:14px;font-weight:600;color:var(--k-acc);text-decoration:none;white-space:nowrap}
.k2Head>a::after{content:"";width:14px;height:14px;margin-left:2px;background:currentColor;${chevron}}
.k2Head>span{font-size:13px;color:var(--k-mut);white-space:nowrap}
.k2Top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px}
.k2 .k2Eyebrow{margin:0;font-size:14px;font-weight:600;line-height:1.4;letter-spacing:-.01em;color:var(--k-mut)}
.k2Chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px 0 10px;border-radius:999px;background:color-mix(in srgb,var(--k-pos) 12%,var(--k-surf));color:var(--k-pos);font-size:13px;font-weight:700;white-space:nowrap}
.k2Chip::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.k2Chip.is-warn{background:color-mix(in srgb,var(--k-warn) 13%,var(--k-surf));color:var(--k-warn-t)}
.k2Chip.is-warn::before{border-radius:1px;transform:rotate(45deg)}
.k2Chip.is-over{background:color-mix(in srgb,var(--k-over) 12%,var(--k-surf));color:var(--k-over-t)}
.k2Chip.is-over::before{width:10px;height:3px;border-radius:2px}
.k2Big{display:flex;align-items:baseline;gap:2px;margin:6px 0 0;line-height:1.05;color:var(--k-ink)}
.k2Big b{font-size:clamp(34px,10.4vw,46px);font-weight:800;letter-spacing:-.04em;font-variant-numeric:tabular-nums}
.k2Big.is-long b{font-size:clamp(28px,8.6vw,46px)}
.k2Big small{font-size:20px;font-weight:700}
.k2Big.is-text b{font-size:26px;letter-spacing:-.02em}
.k2Foot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px -18px 0;padding:14px 18px 16px;border-top:1px solid var(--k-line);background:color-mix(in srgb,var(--k-raised) 62%,var(--k-surf))}
.k2Foot>div{display:flex;flex-direction:column;gap:2px;min-width:0}
.k2Foot dt{font-size:12.5px;color:var(--k-mut)}
.k2Foot dd{margin:0;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.k2Foot dd.is-muted{font-weight:600;color:var(--k-mut)}
.k2Note{margin:0;padding:12px 14px;border-radius:14px;background:var(--k-raised);font-size:13.5px;line-height:1.55;color:var(--k-mut)}
.k2Note b{color:var(--k-ink)}
.k2Flash{margin:0;padding:12px 14px;border:1px solid color-mix(in srgb,var(--k-pos) 35%,var(--k-line));border-radius:14px;background:color-mix(in srgb,var(--k-pos) 8%,var(--k-surf));font-size:14px;font-weight:600;line-height:1.5;color:var(--k-ink)}
.k2Flash.is-error{border-color:color-mix(in srgb,var(--k-over) 45%,var(--k-line));background:color-mix(in srgb,var(--k-over) 8%,var(--k-surf))}
.k2Month{display:inline-flex;align-items:center;gap:2px;height:44px;padding:0 2px;border:1px solid var(--k-line);border-radius:14px;background:var(--k-surf)}
.k2Month a{display:grid;place-items:center;width:40px;height:40px;border-radius:10px;color:var(--k-ink);text-decoration:none}
.k2Month a::before{content:"";width:18px;height:18px;background:currentColor;${chevron}}
.k2Month a:first-child::before{transform:rotate(180deg)}
.k2Month b{min-width:86px;padding:0 2px;text-align:center;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.k2Month a[aria-disabled="true"]{opacity:.35;pointer-events:none}
.k2 :is(a,button,summary,select,input):focus-visible{outline:2px solid var(--k-acc);outline-offset:2px}

.pl2{display:grid;gap:12px;align-content:start}
.pl2>*{margin:0;min-width:0}
.pl2>.abMoneyPlanTabs{margin:0}
.pl2Top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 12px;padding:4px 2px 0}
.pl2Top h1{margin:0;font-size:24px;font-weight:800;line-height:1.25;letter-spacing:-.03em;color:var(--k-ink)}
.pl2House{display:flex;align-items:center;gap:8px;flex:1 1 100%}
.pl2House select{flex:1 1 auto;min-width:0;max-width:340px}
.pl2House select,.pl2House button{min-height:44px;padding:0 12px;border:1px solid var(--k-line);border-radius:12px;background:var(--ab12-input-bg,var(--k-surf));color:var(--k-ink);font:inherit;font-size:15px}
.pl2House button{flex:none;font-weight:600}
.pl2Hero{padding:20px 18px 0;border-radius:28px;overflow:hidden}
.pl2Hero.is-empty{padding-bottom:20px}
.pl2Say{margin:10px 0 0;font-size:16px;font-weight:600;line-height:1.55;letter-spacing:-.01em;color:var(--k-ink)}
.pl2Say b{font-weight:700}
.pl2Aside{margin:6px 0 0;font-size:13.5px;line-height:1.5;color:var(--k-mut)}
.pl2Hero.is-over .pl2Say mark{background:linear-gradient(color-mix(in srgb,var(--k-over) 22%,transparent),color-mix(in srgb,var(--k-over) 22%,transparent)) 0 88%/100% 62% no-repeat}
.pl2Lanes{display:grid;gap:14px;margin:18px 0 0}
.pl2Lane{display:grid;gap:6px;min-width:0}
.pl2LaneTop{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:13px;color:var(--k-mut)}
.pl2LaneTop span:last-child{flex:none;font-variant-numeric:tabular-nums}
.pl2LaneTop b{font-size:14px;font-weight:700;color:var(--k-ink)}
.pl2Track{position:relative;width:var(--t,100%);min-width:10px;height:14px;border-radius:7px;background:var(--k-track)}
.pl2Track i{position:absolute;inset:0 auto 0 0;width:var(--f,0%);max-width:100%;border-radius:7px;background:var(--k-brand)}
.pl2Lane.is-in .pl2Track i{background:var(--k-pos)}
.pl2Lane.is-warn .pl2Track i{background:var(--k-warn)}
.pl2Lane.is-over .pl2Track i{background:var(--k-over)}
.pl2Track u{position:absolute;top:-4px;bottom:-4px;left:var(--n,0%);width:2px;margin-left:-1px;border-radius:1px;background:var(--k-ink);text-decoration:none}
.pl2Track s{position:absolute;top:-3px;bottom:-3px;left:var(--p,100%);width:0;margin-left:-1px;border-left:2px dotted var(--k-ink);text-decoration:none;opacity:.7}
.pl2LaneKey{display:flex;flex-wrap:wrap;gap:4px 12px;margin:2px 0 0;font-size:12.5px;color:var(--k-mut)}
.pl2LaneKey span{display:inline-flex;align-items:center;gap:5px}
.pl2LaneKey span::before{content:"";width:2px;height:12px;border-radius:1px;background:var(--k-ink)}
.pl2Rows{display:grid;gap:16px;margin:0;padding:0;list-style:none}
.pl2Row{display:grid;gap:6px;min-width:0}
.pl2RowTop{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.pl2RowTop>b{min-width:0;font-size:15px;font-weight:700;overflow-wrap:anywhere}
.pl2RowTop>span{flex:none;font-size:14px;color:var(--k-mut);font-variant-numeric:tabular-nums;white-space:nowrap}
.pl2RowTop>span strong{font-weight:700;color:var(--k-ink)}
.pl2Tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--k-warn) 13%,var(--k-surf));color:var(--k-warn-t);font-size:11.5px;font-weight:700;vertical-align:2px;white-space:nowrap}
.pl2Row.is-over .pl2Tag{background:color-mix(in srgb,var(--k-over) 12%,var(--k-surf));color:var(--k-over-t)}
.pl2Row.is-in .pl2Tag{background:color-mix(in srgb,var(--k-pos) 12%,var(--k-surf));color:var(--k-pos)}
.pl2RowBar{height:8px;border-radius:4px;background:var(--k-track);overflow:hidden}
.pl2RowBar i{display:block;width:var(--f,0%);max-width:100%;height:100%;border-radius:4px;background:var(--k-brand)}
.pl2Row.is-in .pl2RowBar i{background:var(--k-pos)}
.pl2Row.is-warn .pl2RowBar i{background:var(--k-warn)}
.pl2Row.is-over .pl2RowBar i{background:var(--k-over)}
.pl2RowNote{font-size:12.5px;line-height:1.45;color:var(--k-mut)}
.pl2Row.is-over .pl2RowNote{font-weight:600;color:var(--k-over-t)}
.pl2Empty{margin:0;padding:18px 14px;border:1px dashed var(--k-line);border-radius:16px;font-size:14px;line-height:1.6;text-align:center;color:var(--k-mut)}
.pl2Empty a,.pl2Jump{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin:10px 0 0;padding:0 16px;border-radius:12px;background:color-mix(in srgb,var(--k-brand) 12%,var(--k-surf));color:var(--k-acc);font-size:14.5px;font-weight:700;text-decoration:none}
.pl2Out{margin:16px 0 0;padding:12px 14px;border-radius:14px;background:var(--k-raised);font-size:13.5px;line-height:1.6;color:var(--k-mut)}
.pl2Out b{color:var(--k-ink)}
.pl2Rec{display:flex;align-items:center;justify-content:space-between;gap:12px;text-decoration:none}
.pl2Rec>div{display:grid;gap:3px;min-width:0}
.pl2Rec b{font-size:16px;font-weight:700;color:var(--k-ink)}
.pl2Rec span{font-size:13.5px;line-height:1.5;color:var(--k-mut)}
.pl2Rec::after{content:"";flex:none;width:18px;height:18px;background:var(--k-mut);${chevron}}
.pl2Edit{padding:0}
.pl2Edit>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:64px;padding:12px 18px;border-radius:24px;cursor:pointer;list-style:none;color:var(--k-ink)}
.pl2Edit>summary::-webkit-details-marker{display:none}
.pl2Edit>summary>span{display:grid;gap:2px;min-width:0}
.pl2Edit>summary b{font-size:16px;font-weight:700}
.pl2Edit>summary small{font-size:13px;font-weight:500;color:var(--k-mut)}
.pl2Edit>summary::after{content:"";flex:none;width:18px;height:18px;background:var(--k-mut);${chevron};transform:rotate(90deg)}
.pl2Edit[open]>summary::after{transform:rotate(-90deg)}
.pl2Edit form{display:grid;gap:20px;margin:0;padding:2px 18px 18px}
.pl2Group{display:grid;gap:8px;min-width:0;margin:0;padding:0;border:0}
.pl2Group>legend{float:left;width:100%;margin:0 0 2px;padding:0;font-size:14.5px;font-weight:700;color:var(--k-ink)}
.pl2Group>legend+*{clear:both}
.pl2Group>legend small{margin-left:6px;font-size:12.5px;font-weight:500;color:var(--k-mut)}
.pl2 .pl2Lines{display:grid;gap:8px}
body.abPageBudgets .pl2 .planLine{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,132px) 44px!important;gap:8px!important;align-items:center;margin:0!important;padding:0;border:0;border-radius:0;background:none;box-shadow:none}
body.abPageBudgets .pl2 .planLine>label{display:block;position:relative;min-width:0;margin:0;padding:0;border:0;background:none!important;font-size:0}
body .pl2 .planLine input{width:100%;min-width:0;min-height:48px;margin:0;padding:0 12px;border:1px solid var(--k-line);border-radius:12px;background:var(--ab12-input-bg,var(--k-surf));color:var(--k-ink);font:inherit;font-size:16px;box-shadow:none}
body.abPageBudgets .pl2 .planLine input[inputmode="numeric"]{padding:0 32px 0 10px!important;text-align:right;font-variant-numeric:tabular-nums}
body .pl2 .planLine>label>i{position:absolute;top:50%;right:12px;transform:translateY(-50%);font-size:15px;font-style:normal;color:var(--k-mut);pointer-events:none}
body .pl2 .planLine input[aria-invalid="true"]{border-color:var(--k-over)}
body .pl2 .abBudgetRemove{display:grid;place-items:center;width:44px;height:44px;min-height:44px;margin:0;padding:0;border:0;border-radius:12px;background:transparent;color:var(--k-mut);font-size:0;box-shadow:none;cursor:pointer}
body .pl2 .abBudgetRemove::before{content:"";width:18px;height:18px;background:currentColor;--ab-ico:${iconMaskUrl(AB_UI_ICON_PATHS.x || AB_UI_ICON_PATHS.close || AB_UI_ICON_PATHS["chevron-right"])};${AB_ICON_MASK}}
body .pl2 .abBudgetRemove:hover{background:var(--k-raised);color:var(--k-ink)}
body .pl2 .abBudgetRowNote{grid-column:1/-1;margin:-2px 2px 2px;font-size:12.5px;line-height:1.45;color:var(--k-mut)}
body .pl2 .abBudgetRowNote:empty{display:none}
body .pl2 .abBudgetRowNote.isError{color:var(--k-over-t)}
body .pl2 .pl2Add{justify-self:start;min-height:44px;margin:0;padding:0 14px;border:1px dashed var(--k-line);border-radius:12px;background:transparent;color:var(--k-acc);font:inherit;font-size:14.5px;font-weight:700;box-shadow:none;cursor:pointer}
.pl2Hint{margin:0;font-size:12.5px;line-height:1.5;color:var(--k-mut)}
.pl2Dock{position:sticky;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:3;display:grid;gap:10px;margin:0 -6px;padding:12px;border:1px solid var(--k-line);border-radius:18px;background:var(--k-surf);box-shadow:0 8px 24px rgba(0,0,0,.10)}
body .pl2 .abBudgetPreview{margin:0;padding:0;border:0;border-radius:0;background:none;color:var(--k-ink)}
body .pl2 .abBudgetPreview dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0}
body .pl2 .abBudgetPreview dt{font-size:12px;color:var(--k-mut)}
body .pl2 .abBudgetPreview dd{margin:1px 0 0;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
body .pl2 .abBudgetPreview dd small{display:block;margin-top:1px;font-size:11.5px;font-weight:500;color:var(--k-mut)}
body .pl2 .abBudgetPreview dd small[hidden]{display:none}
body .pl2 .abBudgetPreview p{margin:6px 0 0;font-size:12.5px;line-height:1.5;color:var(--k-mut)}
body .pl2 .abBudgetPreview [data-budget-errors] p,body .pl2 .abBudgetPreview .abBudgetFailure{color:var(--k-over-t);font-weight:600}
body .pl2 .abBudgetPreview [data-budget-errors]:empty,body .pl2 .abBudgetPreview .abBudgetLive:empty{display:none}
body .pl2 .pl2Save{width:100%;min-height:52px;margin:0;padding:0 16px;border:0;border-radius:14px;background:var(--ab12-action,#1d4ed8);color:var(--ab12-on-action,#fff);font:inherit;font-size:16px;font-weight:700;box-shadow:none;cursor:pointer}
.pl2Rules{font-size:12.5px;line-height:1.6;color:var(--k-mut)}
.pl2Rules>summary{display:inline-flex;align-items:center;min-height:44px;cursor:pointer;font-weight:600;color:var(--k-mut)}
.pl2Rules p{margin:0 0 6px}
.pl2TotalEdit{margin:12px 0 0}
.pl2TotalEdit>summary{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1px solid var(--k-line);border-radius:12px;cursor:pointer;list-style:none;font-size:14px;font-weight:600;color:var(--k-ink)}
.pl2TotalEdit>summary::-webkit-details-marker{display:none}
.pl2TotalEdit[open]>summary{margin-bottom:2px}
.pl2Total{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end;margin:14px 0 0}
.pl2Total label{display:grid;gap:6px;min-width:0;font-size:13px;font-weight:600;color:var(--k-mut)}
.pl2Total label>span{position:relative;display:block}
body.abPageBudgets .pl2 .pl2Total input[inputmode="numeric"]{width:100%;min-height:48px;margin:0;padding:0 32px 0 12px!important;box-shadow:none;border:1px solid var(--k-line);border-radius:12px;background:var(--ab12-input-bg,var(--k-surf));color:var(--k-ink);font:inherit;font-size:16px;text-align:right;font-variant-numeric:tabular-nums}
.pl2Total label>span>i{position:absolute;top:50%;right:12px;transform:translateY(-50%);font-style:normal;color:var(--k-mut);pointer-events:none}
body .pl2 .pl2Total button{min-height:48px;margin:0;padding:0 16px;border:0;box-shadow:none;border-radius:12px;background:var(--ab12-action,#1d4ed8);color:var(--ab12-on-action,#fff);font:inherit;font-size:15px;font-weight:700;cursor:pointer}
.rp2>.rp2Top{margin:14px 0 12px}
.rs2Sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:12px 0 0;padding:12px 0;border-top:1px solid var(--ab12-line,#e9ebee);border-bottom:1px solid var(--ab12-line,#e9ebee)}
.rs2Sum>div{min-width:0;padding:0 10px;border-left:1px solid var(--ab12-line,#e9ebee)}
.rs2Sum>div:first-child{padding-left:0;border-left:0}
.rs2Sum>div:last-child{padding-right:0}
.rs2Sum dt{font-size:12px;line-height:1.4;color:var(--ab12-muted,#5f6b7a)}
.rs2Sum dd{margin:4px 0 0}
.rs2Sum dd b{display:block;font-size:16px;font-weight:700;line-height:1.3;letter-spacing:-.01em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.rs2Sum dd small{display:block;margin-top:2px;font-size:12px;line-height:1.45;color:var(--ab12-muted,#5f6b7a);overflow-wrap:anywhere}
.rs2Sum dd small.is-in{color:var(--rp-in,#087a55)}
.rp2SchedBody .rs2Rows{margin:12px 0 0;padding:0;list-style:none;display:grid;gap:8px}
.rs2Day small{margin:2px 0 0;font-size:11px;line-height:1}
.rp2 .rp2Kind input:checked+span,.rp2 .rp2Kind input[value="income"]:checked+span{background:var(--ab12-text,#191f28);color:var(--ab12-surface,#fff);box-shadow:none}
.rs2Item.is-alert .rs2Day{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8)}
.rs2Item.is-alert .rs2Day small{color:inherit}
.rs2Item.is-alert .rp2State.is-wait{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8)}
.rs2Item.is-alert .rp2State{outline:1px solid transparent;outline-offset:-1px}
.rp2Sched>summary small.rp2SchedNext.is-alert::before{background:var(--ab12-accent,#1d4ed8);box-shadow:0 0 0 3px var(--ab12-accent-soft,#e8f3ff)}
.rs2Item .rp2Row{row-gap:2px}
.rs2Item .rp2Row>.rs2Prep{grid-column:2/-1;font-size:12px;line-height:1.45;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums}
.rs2Empty{margin:12px 0 0}
.rs2When{grid-template-columns:repeat(auto-fill,minmax(96px,1fr))}
.rs2AddBody{padding:4px 0 12px}
.rs2Form [hidden]{display:none!important}
@media (max-width:359px){.rs2Sum{grid-template-columns:minmax(0,1fr);gap:10px}.rs2Sum>div{padding:0;border-left:0}}
.rp2>.rp2Help{margin:12px 0 0}
.rp2Help p+p{padding-top:0;margin-top:-8px}
.rp2HelpLinks{display:flex;flex-wrap:wrap;gap:8px}
.rp2HelpLinks a{display:inline-flex;align-items:center;min-height:36px;padding:0 12px;border:1px solid var(--k-line);border-radius:999px;color:var(--k-ink);font-size:13.5px;font-weight:600;text-decoration:none}
.pl2Help{padding:0}
.pl2Help>summary,body.abPageBudgets .pl2 .pl2Help>summary{display:flex;align-items:center;min-height:56px;padding:0 18px;cursor:pointer;list-style:none;font-size:15px;font-weight:700;color:var(--k-ink)!important;background:none!important}
.pl2Help>summary::-webkit-details-marker{display:none}
.pl2Help p{margin:0;padding:0 18px 18px;font-size:13.5px;line-height:1.65;color:var(--k-mut)}
@media (max-width:359px){.k2Foot{grid-template-columns:minmax(0,1fr);gap:6px}.k2Foot>div{flex-direction:row;align-items:baseline;justify-content:space-between;gap:8px}body.abPageBudgets .pl2 .planLine{grid-template-columns:minmax(0,1fr) minmax(0,108px) 40px!important;gap:6px!important}body .pl2 .abBudgetPreview dl{grid-template-columns:minmax(0,1fr)}body .pl2 .abBudgetPreview dl>div{display:flex;align-items:baseline;justify-content:space-between;gap:8px}}
@media (min-width:900px){.pl2Dock{bottom:12px}.pl2{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.pl2>.abMoneyPlanTabs,.pl2>.pl2Top,.pl2>.pl2Hero,.pl2>.pl2Edit,.pl2>.pl2Help,.pl2>.pl2Rec,.pl2>.k2Flash,.pl2>:not(.k2Card){grid-column:1/-1}.pl2Edit form{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}.pl2Edit form>.pl2Dock,.pl2Edit form>.pl2Rules{grid-column:1/-1}.pl2House{flex:0 1 340px}}
@media (prefers-reduced-motion:no-preference){.pl2Track i,.pl2RowBar i{transition:width var(--ab12-dur-gauge,620ms) var(--ab12-ease-gauge,cubic-bezier(.2,.8,.2,1))}}
@media (forced-colors:active){.pl2Track,.pl2RowBar{border:1px solid CanvasText}.pl2Track i,.pl2RowBar i{background:Highlight}.k2Chip::before{background:CanvasText}}
html[data-ab-hide-amounts] .pl2 :is(.k2Big:not(.is-text) b,.k2Foot dd:not(.is-muted),.pl2LaneTop span:last-child,.pl2RowTop>span,.pl2RowNote.has-won,.pl2Say.has-won,.pl2Aside.has-won,.pl2Out.has-won,.pl2Rec span.has-won):not([data-ab-private-ready]){filter:blur(9px)}
`;
}

function ledgerKitCssAssetV229151() {
  return ledgerKitCssV229151();
}

// @build:exports-start
export { ledgerKitCssAssetV229151 };
// @build:exports-end
