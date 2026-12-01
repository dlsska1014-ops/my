// @build:imports-start
import { AB_UI_ICON_PATHS } from "./icon-paths.js";
import { categoryKeyRules } from "../web/quick-chip-icons.js";
import { AB_ICON_MASK, iconMaskUrl } from "./icon-mask-css.js";
// @build:imports-end

// V22.9.150 홈 개편(디자인 시스템 2판 홈 — ‘흐름이 보이는 장부’)의 화면 CSS. 1년 캐시 자산 /assets/home-v229150.css 로 내려간다
// (홈 HTML 35 KiB 예산 밖). 바이트를 바꾸면 주소의 판 번호를 올리고 validate-immutable-asset-addresses-v2299 의 해시를 새로 적는다.
// - 색은 셸 공용 토큰(--ab12-*)만 쓴다: 어두운 테마·컬러톤을 그대로 따른다(V22.9.149 정기 화면과 같은 방식). 2판의 규칙은 지킨다 —
//   한 카드 한 숫자, 형광펜은 카드마다 하나, 빨강은 예산 넘침에만, 경고색은 85% 부터, 웹에 이모지 없음, 색만으로 뜻을 전하지 않음.
// - 새 클래스(hv2*)만 꾸민다. 옛 홈 클래스(homeBudget 등)에 걸린 여러 판의 !important 규칙과 겹치지 않게 머리 카드도 새 이름이다.
// - 움직임은 ‘움직임 줄이기 설정 없음’(prefers-reduced-motion:no-preference) 안에만 둔다. 스크립트가 없으면 처음부터 끝 모양이다.
// - 금액 가리기: 첫 그림(스크립트가 금액을 싸기 전)에 새 금액 자리도 흐리게 한다(lucian-e-css 의 옛 목록과 같은 방식).
function homeV2CssV229150() {
  const keys = categoryKeyRules().map((rule) => rule.key);
  const catVars = keys.map((key) => `.hv2 [data-ck="${key}"]{--hv-ck:var(--ab12-cat-${key}-ink)}`).join("\n");
  return `/*! Lucide icons (lucide-static 1.56.0) ISC · Feather-derived icons MIT · https://lucide.dev/license */
.hv2{--hv-ink:var(--ab12-text,#191f28);--hv-mut:var(--ab12-muted,#5f6b7a);--hv-line:var(--ab12-line,#e9ebee);--hv-surf:var(--ab12-surface,#fff);--hv-raised:var(--ab12-surface-raised,#f4f6f8);--hv-brand:var(--ab12-brand,#3182f6);--hv-acc:var(--ab12-accent,#1d4ed8);--hv-pos:var(--pos,#087a55);--hv-warn:var(--ab12-gauge-warn,#c2410c);--hv-warn-t:var(--ab12-warn-text,#9a3412);--hv-over:var(--ab12-gauge-over,#b91c1c);--hv-mark:color-mix(in srgb,var(--hv-brand) 26%,transparent);--hv-ease:var(--ab12-ease,cubic-bezier(.2,.8,.2,1));display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin:0 0 12px;color:var(--hv-ink)}
.hv2>*{min-width:0}
[data-ab-resolved-theme="dark"] .hv2{--hv-mark:color-mix(in srgb,var(--hv-brand) 42%,transparent)}
.hv2{--hv-band:color-mix(in srgb,var(--hv-brand) 20%,var(--hv-surf))}
[data-ab-resolved-theme="dark"] .hv2{--hv-band:color-mix(in srgb,var(--hv-brand) 34%,var(--hv-surf))}
.hv2 .hv2Sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.hv2Pair{display:grid;gap:12px;min-width:0}
.hv2Pair>*{min-width:0;margin:0!important}
.hv2Card{position:relative;margin:0;padding:18px;border:1px solid var(--hv-line);border-radius:24px;background:var(--hv-surf);box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04));color:var(--hv-ink)}
.hv2Head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px;margin:0 0 14px}
.hv2Head h2{margin:0;font-size:17px;font-weight:700;line-height:1.3;letter-spacing:-.02em}
.hv2Head>a{display:inline-flex;align-items:center;min-height:44px;margin:-8px -8px -8px 0;padding:0 8px;border-radius:12px;font-size:14px;font-weight:600;color:var(--hv-acc);text-decoration:none;white-space:nowrap}
.hv2Head>a::after{content:"";width:14px;height:14px;margin-left:2px;background:currentColor;--ab-ico:${iconMaskUrl(AB_UI_ICON_PATHS["chevron-right"])};${AB_ICON_MASK}}
.hv2 mark{padding:0 2px;border-radius:3px;background:linear-gradient(var(--hv-mark),var(--hv-mark)) 0 88%/100% 62% no-repeat;color:inherit;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.hv2Hero{padding:20px 18px 0;border-radius:28px;overflow:hidden}
.hv2Top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px}
.hv2 .hv2Eyebrow{margin:0;font-size:14px;font-weight:600!important;line-height:1.4;letter-spacing:-.01em;color:var(--hv-mut)}
.hv2Chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px 0 10px;border-radius:999px;background:color-mix(in srgb,var(--hv-pos) 10%,var(--hv-surf));color:var(--hv-pos);font-size:13px;font-weight:700;white-space:nowrap}
.hv2Chip::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.hv2Chip.is-warn{background:color-mix(in srgb,var(--hv-warn) 13%,var(--hv-surf));color:var(--hv-warn-t)}
.hv2Chip.is-warn::before{border-radius:1px;transform:rotate(45deg)}
.hv2Chip.is-over{background:color-mix(in srgb,var(--hv-over) 12%,var(--hv-surf));color:var(--ab12-bad-text,var(--hv-over))}
.hv2Chip.is-over::before{width:10px;height:3px;border-radius:2px}
.hv2Num{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;margin:6px 0 0}
.hv2 .hv2Big{display:flex;align-items:baseline;gap:2px;min-width:0;margin:0;font-variant-numeric:tabular-nums}
.hv2Big b{font-size:clamp(34px,10.5vw,46px);font-weight:800;line-height:1.12;letter-spacing:-.035em}
.hv2Big small{font-size:20px;font-weight:700}
.hv2Big.is-text b{font-size:28px}
.hv2Big.is-long b{font-size:clamp(28px,8.6vw,46px)}
.hv2Rate{flex:none;font-size:13px;font-weight:600;color:var(--hv-mut);white-space:nowrap}
.hv2Rate b{font-weight:700;color:var(--hv-ink)}
.hv2Msg{display:flex;align-items:flex-end;gap:8px;margin:0 0 12px}
.hv2MsgIco{position:relative;flex:none;width:32px;height:32px;border-radius:11px;background:var(--hv-brand)}
.hv2MsgIco::before{content:"";position:absolute;inset:6px;background:#fff;--ab-ico:${iconMaskUrl("M4 5h16v11H9l-5 4zM9 12v-2M12 12V8M15 12v-3")};${AB_ICON_MASK}}
.hv2 .hv2Msg p{display:flex;flex-direction:column;gap:2px;min-width:0;margin:0;padding:10px 14px;border:1px solid var(--hv-line);border-radius:18px 18px 18px 6px;background:var(--hv-surf);box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04))}
.hv2Msg b{font-size:15px;font-weight:700;line-height:1.45;word-break:keep-all}
.hv2Msg p span{font-size:13px;line-height:1.45;color:var(--hv-mut);word-break:keep-all}
.hv2Msg small{flex:none;margin:0 0 2px;font-size:11px;color:var(--hv-mut);white-space:nowrap}
.hv2Chart{margin:0}
.hv2Plot{position:relative;height:132px;margin:10px 0 0;touch-action:pan-y;outline:0;-webkit-tap-highlight-color:transparent}
.hv2Plot:focus-visible{border-radius:10px;box-shadow:0 0 0 3px var(--hv-surf),0 0 0 5px var(--hv-acc)}
.hv2Plot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.hv2Area{fill:color-mix(in srgb,var(--hv-brand) 11%,transparent)}
[data-ab-resolved-theme="dark"] .hv2MsgIco::before{background:#101216}
.hv2Line{fill:none;stroke:var(--hv-brand);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.hv2Even{stroke:var(--hv-mut);stroke-opacity:.84;stroke-width:1.5;stroke-dasharray:5 5}
.hv2Cap{stroke:var(--hv-mut);stroke-opacity:.84;stroke-width:1;stroke-dasharray:2 4}
.hv2Prev{fill:none;stroke:var(--hv-mut);stroke-opacity:.84;stroke-width:1.5;stroke-linejoin:round}
.hv2Proj{fill:none;stroke:var(--hv-brand);stroke-width:2.4;stroke-linecap:round;stroke-dasharray:.1 6}
.hv2Hero.is-tight .hv2Proj{stroke:var(--hv-warn)}
.hv2Hero.is-over .hv2Proj{stroke:var(--hv-over)}
.hv2Hero.is-over .hv2Line{stroke:var(--hv-over)}
.hv2Hero.is-over .hv2Area{fill:color-mix(in srgb,var(--hv-over) 10%,transparent)}
.hv2CapLabel{position:absolute;left:0;transform:translateY(calc(-100% - 4px));padding:0 6px 0 0;background:var(--hv-surf);font-size:11px;font-weight:600;line-height:15px;color:var(--hv-mut);white-space:nowrap}
.hv2Dot{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:var(--hv-brand);box-shadow:0 0 0 3px var(--hv-surf)}
.hv2Hero.is-over .hv2Dot{background:var(--hv-over)}
.hv2RunOut{position:absolute;width:0;height:0;font-style:normal}
.hv2RunOut::before{content:"";position:absolute;left:-5px;top:-5px;width:10px;height:10px;border-radius:50%;background:var(--hv-surf);box-shadow:inset 0 0 0 2.5px var(--hv-warn)}
.hv2RunOut b{position:absolute;bottom:8px;left:0;transform:translateX(-50%);padding:0 4px;border-radius:4px;background:var(--hv-surf);font-size:11px;font-weight:700;line-height:15px;color:var(--hv-warn-t);white-space:nowrap}
.hv2Guide{position:absolute;top:-6px;bottom:0;left:0;width:1.5px;margin-left:-.75px;background:var(--hv-ink);opacity:0;pointer-events:none}
.hv2Mark{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--hv-surf);box-shadow:inset 0 0 0 2.5px var(--hv-ink);opacity:0;pointer-events:none}
.hv2Tip{position:absolute;top:-34px;left:0;display:block;padding:5px 9px;border-radius:9px;background:var(--hv-ink);color:var(--hv-surf);font-size:12px;font-weight:600;line-height:1.35;white-space:nowrap;font-variant-numeric:tabular-nums;opacity:0;pointer-events:none}
.hv2Tip small{display:block;font-size:11px;font-weight:500;opacity:.78}
.hv2Plot.is-scrub :is(.hv2Guide,.hv2Mark,.hv2Tip){opacity:1}
.hv2Plot.is-scrub .hv2CapLabel{opacity:.35}
.hv2Axis{position:relative;display:flex;justify-content:space-between;height:16px;margin:8px 0 0;font-size:11px;font-weight:600;line-height:16px;color:var(--hv-mut);font-variant-numeric:tabular-nums}
.hv2AxisToday{position:absolute;top:0;transform:translateX(-50%);font-weight:700;color:var(--hv-ink)}
.hv2AxisNow{font-weight:700;color:var(--hv-ink)}
.hv2Keys{display:flex;flex-wrap:wrap;gap:4px 14px;margin:10px 0 0;font-size:12px;line-height:18px;color:var(--hv-mut)}
.hv2Keys span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.hv2Keys span::before{content:"";width:16px;height:0;border-top:3px solid var(--hv-brand);border-radius:2px}
.hv2Hero.is-over .hv2KeyNow::before{border-top-color:var(--hv-over)}
.hv2Keys .hv2KeyEven::before{border-top:1.5px dashed var(--hv-mut)}
.hv2Keys .hv2KeyProj::before{height:4px;border:0;border-radius:0;background:radial-gradient(circle,var(--hv-brand) 1.3px,transparent 1.7px) 0 50%/6px 4px repeat-x}
.hv2Hero.is-tight .hv2KeyProj::before{background-image:radial-gradient(circle,var(--hv-warn) 1.3px,transparent 1.7px)}
.hv2Hero.is-over .hv2KeyProj::before{background-image:radial-gradient(circle,var(--hv-over) 1.3px,transparent 1.7px)}
.hv2Keys .hv2KeyPrev::before{border-top:1.5px solid color-mix(in srgb,var(--hv-mut) 84%,transparent)}
.hv2Say{margin:16px 0 0}
.hv2Say p{margin:0;font-size:16px;font-weight:600;line-height:1.55;letter-spacing:-.015em;word-break:keep-all}
.hv2Say small{display:block;margin:6px 0 0;font-size:13px;line-height:1.5;color:var(--hv-mut);word-break:keep-all}
.hv2Say small+small{margin-top:2px}
.hv2Say.is-over p{color:var(--ab12-bad-text,var(--hv-over))}
.hv2Say a{display:inline-flex;align-items:center;min-height:44px;font-weight:700;color:var(--hv-acc);text-decoration:none}
.hv2 .hv2Hero .abDailyHelp{margin:2px 0 0}
.hv2 .hv2Hero :is(.abHelpButton,.abDailyHelp>summary){gap:5px;margin:0 0 0 -4px;font-size:13px;font-weight:600!important;list-style:none}
.hv2 .hv2Hero :is(.abHelpButton,.abDailyHelp>summary)::before{content:"";width:15px;height:15px;background:currentColor;--ab-ico:${iconMaskUrl(AB_UI_ICON_PATHS["circle-alert"])};${AB_ICON_MASK}}
.hv2 .hv2Hero .abDailyHelp>summary::-webkit-details-marker{display:none}
.hv2Foot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:16px -18px 0;padding:12px 18px 14px;border-top:1px solid var(--hv-line);background:color-mix(in srgb,var(--hv-raised) 55%,var(--hv-surf))}
.hv2Foot>div{display:flex;flex-direction:column;gap:2px;min-width:0}
.hv2Foot span{font-size:12px;line-height:1.4;color:var(--hv-mut)}
.hv2Foot b{font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.hv2Foot b.is-muted{font-weight:600;color:var(--hv-mut)}
.hv2Foot em{font-size:11px;font-style:normal;font-weight:700;color:var(--hv-warn-t)}
.hv2Foot>p{grid-column:1/-1;margin:2px 0 0;font-size:12px;color:var(--hv-mut)}
.hv2Days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));margin:0;padding:0;list-style:none;isolation:isolate}
.hv2Days li{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0}
.hv2Days b{font-size:12px;font-weight:600;line-height:16px;color:var(--hv-mut)}
.hv2Days em{position:relative;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;font-size:14px;font-style:normal;font-weight:600;font-variant-numeric:tabular-nums}
.hv2Days li:is(.is-rec,.is-today) em{font-weight:800}
.hv2Days li.is-today em{background:var(--hv-ink);color:var(--hv-surf)}
.hv2Days li:is(.is-future,.is-out) em{color:var(--hv-mut);font-weight:600}
.hv2Days li.is-rec:not(.is-today) em{background:var(--hv-band)}
.hv2Days li.is-rec+li.is-rec::before{content:"";position:absolute;z-index:-1;top:22px;left:-50%;right:50%;height:34px;background:var(--hv-band)}
.hv2Days li.is-future em{box-shadow:inset 0 0 0 1.5px var(--hv-line)}
.hv2Days li.is-sched em::after{content:"";position:absolute;top:-1px;right:-1px;width:8px;height:8px;border-radius:2px;background:var(--hv-mut);box-shadow:0 0 0 2px var(--hv-surf);transform:rotate(45deg)}
.hv2Days li>:is(span,small){min-height:15px;font-size:11px;font-weight:600;line-height:15px;color:var(--hv-mut);white-space:nowrap}
.hv2Days li.is-nospend>small{color:var(--hv-pos)}
.hv2Days li.is-today>:is(span,small){color:var(--hv-ink)}
.hv2Streak{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px 0 8px;border-radius:999px;background:var(--hv-raised);font-size:13px;font-weight:700;white-space:nowrap}
.hv2Streak::before{content:"";width:14px;height:14px;background:var(--hv-brand);--ab-ico:${iconMaskUrl(AB_UI_ICON_PATHS.flame)};${AB_ICON_MASK}}
.hv2WeekFoot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 12px;margin:14px 0 0;padding-top:12px;border-top:1px solid var(--hv-line);font-size:13px;color:var(--hv-mut)}
.hv2WeekFoot b{font-weight:700;color:var(--hv-ink);font-variant-numeric:tabular-nums}
.hv2WeekFoot a{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:-12px 0;font-weight:700;color:var(--hv-acc);text-decoration:none}
.hv2Recap{--rc-bg:var(--hv-ink);--rc-fg:var(--hv-surf);border-color:transparent;background:var(--rc-bg);color:var(--rc-fg)}
html[data-ab-resolved-theme="dark"] .hv2Recap{--rc-bg:color-mix(in srgb,var(--hv-brand) 30%,var(--hv-surf));--rc-fg:var(--hv-ink);border-color:color-mix(in srgb,var(--hv-brand) 45%,transparent)}
.hv2Recap .hv2Head{margin-bottom:8px}
.hv2Recap #hv2RecapT{color:inherit!important}
.hv2Recap .hv2Head span{font-size:13px;color:color-mix(in srgb,var(--rc-fg) 72%,transparent)}
.hv2RecapBig{margin:0;font-size:32px;font-weight:800;line-height:1.15;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.hv2RecapBig small{font-size:18px}
.hv2RecapBig b{font-weight:inherit}
.hv2RecapDiff{margin:6px 0 0;font-size:14px;line-height:1.5;color:color-mix(in srgb,var(--rc-fg) 80%,transparent)}
.hv2RecapBars{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;height:84px;margin:16px 0 0;padding:0;list-style:none}
.hv2RecapBars li{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;min-width:0}
.hv2RecapBars i{display:block;width:100%;max-width:26px;height:var(--h,0%);min-height:3px;border-radius:6px 6px 3px 3px;background:color-mix(in srgb,var(--rc-fg) 32%,transparent)}
.hv2RecapBars li.is-max i{background:var(--rc-fg)}
.hv2RecapBars b{font-size:11px;font-weight:600;line-height:14px;color:color-mix(in srgb,var(--rc-fg) 72%,transparent)}
.hv2RecapFoot{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:14px 0 0;font-size:13px;font-weight:600}
.hv2Copy{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin:-4px 0 -4px auto;padding:0 16px;border:1px solid color-mix(in srgb,var(--rc-fg) 40%,transparent);border-radius:999px;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}
.hv2Copy:focus-visible{outline:2px solid var(--rc-fg);outline-offset:2px}
.hv2Copy[hidden]{display:none}
.hv2Cats ul,.hv2Up ul{margin:0;padding:0;list-style:none}
.hv2Cats ul{display:grid;gap:14px}
.hv2Cats li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
.hv2Cats .abCat{width:36px;height:36px}
.hv2Cats li.is-rest .abCat{display:grid;place-items:center;background:var(--hv-raised)}
.hv2Cats li.is-rest .abCatIcon{display:block;width:18px;height:18px;background:var(--hv-mut);--ab-ico:${iconMaskUrl("M5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M16 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0")};${AB_ICON_MASK}}
.hv2CatName{display:flex;justify-content:space-between;gap:8px;margin:0 0 7px;font-size:15px;font-weight:600;line-height:1.25}
.hv2CatName span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hv2CatName small{flex:none;font-size:13px;font-weight:600;color:var(--hv-mut);font-variant-numeric:tabular-nums}
.hv2CatBar{height:8px;border-radius:999px;background:var(--hv-raised);overflow:hidden}
.hv2CatBar i{display:block;width:var(--w,0%);height:100%;border-radius:inherit;background:var(--hv-ck,var(--hv-mut))}
.hv2Cats li>b{min-width:76px;font-size:15px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.hv2CatsNote{margin:12px 0 0;font-size:12px;color:var(--hv-mut)}
.hv2UpSum{margin:-8px 0 6px;font-size:14px;color:var(--hv-mut)}
.hv2UpSum b{font-weight:700;color:var(--hv-ink);font-variant-numeric:tabular-nums}
.hv2Up li{display:grid;grid-template-columns:46px minmax(0,1fr) auto;align-items:center;gap:12px;min-height:60px;border-top:1px solid var(--hv-line)}
.hv2Up li:first-child{border-top:0}
.hv2UpDay{display:grid;place-items:center;align-content:center;width:46px;height:46px;border-radius:14px;background:var(--hv-raised);font-size:17px;font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums}
.hv2UpDay small{font-size:10px;font-weight:600;color:var(--hv-mut)}
.hv2Up li.is-soon .hv2UpDay{background:color-mix(in srgb,var(--hv-brand) 10%,var(--hv-surf));color:var(--hv-acc)}
.hv2UpName{display:flex;flex-direction:column;gap:2px;min-width:0}
.hv2UpName b{overflow:hidden;font-size:15px;font-weight:600;text-overflow:ellipsis;white-space:nowrap}
.hv2UpName small{font-size:12px;color:var(--hv-mut)}
.hv2Up li>em{font-size:15px;font-style:normal;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.hv2UpNote{margin:10px 0 0;font-size:13px;font-weight:600;color:var(--hv-warn-t)}
.hv2UpFoot{margin:10px 0 0;padding-top:10px;border-top:1px solid var(--hv-line);font-size:13px;color:var(--hv-mut)}
.hv2Up li.is-more{display:block;min-height:0;padding:10px 0 0;font-size:13px;color:var(--hv-mut)}
${catVars}
.hv2 #feed .v8-tx.is-new{position:relative;isolation:isolate}
.hv2 #feed .v8-tx.is-new::after{content:"";position:absolute;inset:2px -6px;z-index:-1;border-radius:14px;background:var(--hv-mark);opacity:.55}
.hv2 .hv2Src{display:inline-block;margin-left:6px;padding:0 5px;border-radius:5px;background:var(--hv-raised);font-size:11px;font-style:normal;font-weight:700;line-height:17px;color:var(--hv-mut);vertical-align:1px}
.hv2 .hv2New{display:inline-block;margin-left:6px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--hv-brand) 12%,var(--hv-surf));font-size:11px;font-style:normal;font-weight:700;line-height:17px;color:var(--hv-acc);vertical-align:2px}
html[data-ab-hide-amounts] :is(.hv2Msg p,.hv2Big:not(.is-text),.hv2Foot b:not(.is-muted),.hv2Foot>p,.hv2Say .hv2Money,.hv2CapLabel,.hv2Days li>span,.hv2WeekFoot b,.hv2RecapBig,.hv2RecapDiff:not(.is-same),.hv2Cats li>b,.hv2UpSum b,.hv2Up li>em,.hv2Tip):not([data-ab-private-ready]){filter:blur(8px)}
@media (forced-colors:active){.hv2Days li.is-rec em{outline:2px solid CanvasText;outline-offset:-2px}.hv2Dot,.hv2CatBar i,.hv2RecapBars i,.hv2RecapBars li.is-max i{forced-color-adjust:none;background:CanvasText}.hv2Line,.hv2Proj{stroke:CanvasText}.hv2Even,.hv2Cap,.hv2Prev{stroke:GrayText;stroke-opacity:1}.hv2Area{fill:none}}
@media (max-width:359px){.hv2Foot{grid-template-columns:minmax(0,1fr);gap:6px}.hv2Foot>div{flex-direction:row;flex-wrap:wrap;align-items:baseline;justify-content:space-between;column-gap:8px}.hv2Foot em{flex-basis:100%;text-align:right}}
@media (prefers-reduced-motion:no-preference){
.hv2Js .hv2Plot svg{clip-path:inset(0 100% 0 0);animation:hv2Reveal 1.1s var(--hv-ease) .1s forwards}
.hv2Js :is(.hv2Dot,.hv2RunOut,.hv2CapLabel){opacity:0;animation:hv2Fade .4s var(--hv-ease) 1s forwards}
.hv2Js .hv2Chart:not(.is-past) .hv2Dot::after{content:"";position:absolute;inset:-3px;border-radius:50%;box-shadow:0 0 0 2px var(--hv-brand);opacity:0;animation:hv2Ping 1.6s var(--hv-ease) 1.2s 2}
.hv2Js .hv2 mark{animation:hv2MarkIn .8s var(--hv-ease) 1.15s both}
.hv2Js .hv2Chart.is-saved .hv2Plot svg{clip-path:none;animation:none}
.hv2Js .hv2Chart.is-saved .hv2Dot{opacity:1;animation:hv2Rise var(--ab12-dur-gauge,620ms) var(--hv-ease) .25s backwards}
.hv2Js .hv2RecapBars i,.hv2Js .hv2CatBar i{transform-origin:50% 100%;animation:hv2Grow .7s var(--hv-ease) both}
.hv2Js .hv2Days li.is-rec+li.is-rec::before{transform-origin:0 50%;animation:hv2GrowX .5s var(--hv-ease) .25s both}
.hv2Js .hv2Msg p{transform-origin:0 100%;animation:hv2Pop var(--ab12-dur-slow,320ms) var(--hv-ease) .1s both}
.hv2Js .hv2CatBar i{transform-origin:0 50%;animation-name:hv2GrowX}
.hv2Plot :is(.hv2Guide,.hv2Mark,.hv2Tip){transition:opacity var(--ab12-dur-fast,120ms)}
.hv2 #feed .v8-tx.is-new::after{animation:hv2Sweep .9s var(--hv-ease) .3s both}
@keyframes hv2Reveal{to{clip-path:inset(0 0 0 0)}}
@keyframes hv2Fade{to{opacity:1}}
@keyframes hv2Rise{from{top:var(--from)}}
@keyframes hv2MarkIn{from{background-size:0% 62%}}
@keyframes hv2Ping{0%{opacity:.6;transform:scale(1)}100%{opacity:0;transform:scale(2.4)}}
@keyframes hv2Grow{from{transform:scaleY(0)}}
@keyframes hv2GrowX{from{transform:scaleX(0)}}
@keyframes hv2Pop{from{opacity:0;transform:scale(.92)}}
@keyframes hv2Sweep{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
}
@media (hover:hover) and (pointer:fine){.hv2Head>a:hover,.hv2WeekFoot a:hover{text-decoration:underline}.hv2Plot{cursor:crosshair}}
@media (min-width:900px){.hv2Hero{padding:24px 26px 0}.hv2Foot{margin:18px -26px 0;padding:14px 26px 16px}.hv2Plot{height:168px}}
@media (min-width:720px){.hv2Pair{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
`;
}

let HOME_V2_CSS_CACHE_V229150 = "";
function homeV2CssAssetV229150() {
  if (!HOME_V2_CSS_CACHE_V229150) HOME_V2_CSS_CACHE_V229150 = homeV2CssV229150();
  return HOME_V2_CSS_CACHE_V229150;
}

// @build:exports-start
export { homeV2CssAssetV229150 };
// @build:exports-end
