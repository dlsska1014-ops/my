
// V22.9.149: 정기 수입·지출 화면(/reserve-plans)의 화면 CSS. 예전에는 화면 HTML 안의 <style> 로 실려 매번 37 KB 가 더 내려갔다
// (validate-shared-stylesheet-v2291 의 화면별 인라인 한도 24 KiB). 이 상수는 1년 캐시 자산 /assets/recurring-v229149.css 로 내려간다 —
// 바이트를 바꾸면 주소의 판 번호를 올리고 validate-immutable-asset-addresses-v2299 의 해시를 새로 적는다(옛 주소는 옛 바이트).
// 화면 HTML 은 자기 <style> 바로 뒤, 셸 CSS 링크(html-postprocess 가 </head> 앞에 끼움)보다 앞에 이 링크를 둔다 — 인라인이던 때와 같은 적용 순서.
const RECURRING_SCREEN_CSS_V229149 = `
@property --rp-a{syntax:"<angle>";inherits:false;initial-value:0deg}
.rp2{--rp-in:var(--pos,#087a55);--rp-in-soft:color-mix(in srgb,var(--pos,#087a55) 10%,var(--ab12-surface,#fff));--rp-warn:var(--ab12-warn-text,#9a3412);--rp-neon-a:color-mix(in srgb,var(--ab12-brand,#3182f6) 95%,transparent);--rp-neon-b:color-mix(in srgb,var(--pos,#087a55) 70%,transparent);--rp-glow:0 0 0 1px var(--ab12-brand,#3182f6),0 0 18px color-mix(in srgb,var(--ab12-brand,#3182f6) 28%,transparent);--rp-mark:color-mix(in srgb,var(--ab12-accent,#1d4ed8) 24%,transparent);--rp-ease:var(--ab12-ease,cubic-bezier(.2,.8,.2,1));--rp-spring:cubic-bezier(.34,1.56,.64,1);color:var(--ab12-text,#191f28)}
[data-ab-resolved-theme="dark"] .rp2{--rp-neon-a:var(--ab12-brand,#4e96fa);--rp-neon-b:color-mix(in srgb,var(--pos,#6ee7b7) 85%,transparent);--rp-glow:0 0 0 1px var(--ab12-brand,#4e96fa),0 0 24px color-mix(in srgb,var(--ab12-brand,#4e96fa) 45%,transparent);--rp-mark:color-mix(in srgb,var(--ab12-accent,#93c5fd) 30%,transparent)}
body.abV22812Shell{background:var(--ab12-bg,#f2f4f6)}
.rp2 .rp2Sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.rp2HouseForm{display:flex;gap:8px;align-items:center;margin-top:12px}
.rp2HouseForm select{flex:1 1 auto;max-width:320px}
.rp2HouseForm select,.rp2HouseForm button{min-height:44px;border-radius:12px;border:1px solid var(--ab12-line,#e9ebee);background:var(--ab12-input-bg,#fff);color:var(--ab12-text,#191f28);padding:0 12px;font:inherit}
.rp2Card{position:relative;background:var(--ab12-surface,#fff);border:1px solid var(--ab12-line,#e9ebee);border-radius:20px;padding:16px;margin:0 0 12px;box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04))}
.rp2Card h2,.rp2Hero h2{margin:0;font-size:16px;line-height:1.35;font-weight:700;color:var(--ab12-text,#191f28)}
.rp2Lead{margin:4px 0 12px;color:var(--ab12-muted,#5f6b7a);font-size:14px;line-height:1.5}
.rp2Fine{margin:8px 0 0;color:var(--ab12-muted,#5f6b7a);font-size:12px;line-height:1.5}
.rp2Hero{position:relative;overflow:hidden;isolation:isolate;background:var(--ab12-surface,#fff);border:1px solid var(--ab12-line,#e9ebee);border-radius:24px;padding:8px 12px 16px;margin:0 0 12px;box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04));view-transition-name:rp2Hero}
.rp2Orb{position:absolute;z-index:-1;width:220px;height:220px;right:-70px;top:-90px;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--ab12-brand,#3182f6) 16%,transparent),transparent);transform:translate3d(var(--mx,0px),var(--my,0px),0);transition:transform var(--ab12-dur-slow,320ms) var(--rp-ease);pointer-events:none}
.rp2Orb.is-b{width:180px;height:180px;left:-60px;right:auto;top:auto;bottom:-90px;background:radial-gradient(closest-side,color-mix(in srgb,var(--pos,#087a55) 12%,transparent),transparent)}
.rp2Mesh{position:absolute;inset:0;z-index:-1;pointer-events:none;background-image:radial-gradient(circle,color-mix(in srgb,var(--ab12-brand,#3182f6) 50%,transparent) 1.1px,transparent 1.6px);background-size:18px 18px;background-position:9px 9px;-webkit-mask-image:radial-gradient(260px circle at var(--sx,88%) var(--sy,0%),#000,transparent 72%);mask-image:radial-gradient(260px circle at var(--sx,88%) var(--sy,0%),#000,transparent 72%);opacity:.45;transition:opacity var(--ab12-dur-slow,320ms) var(--rp-ease)}
[data-ab-resolved-theme="dark"] .rp2Mesh{background-image:radial-gradient(circle,color-mix(in srgb,var(--ab12-brand,#4e96fa) 55%,transparent) 1.1px,transparent 1.6px)}
@media (hover:hover) and (pointer:fine){.rp2Hero:hover .rp2Mesh{opacity:.85}}
.rp2Hero::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;background:conic-gradient(from var(--rp-a),transparent 0deg 250deg,var(--rp-neon-b) 300deg,var(--rp-neon-a) 340deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);opacity:0;pointer-events:none;z-index:1}
.rp2Intro .rp2Hero::before{animation:rp2Beam 2.4s var(--rp-ease) .25s 1 both}
.rp2HeroTop{display:flex;align-items:center;justify-content:center;gap:4px}
.rp2HeroTop h2{flex:0 1 auto;min-width:7.5em;text-align:center;font-variant-numeric:tabular-nums}
.rp2Step{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid transparent;color:var(--ab12-text,#191f28);text-decoration:none}
.rp2Step svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.rp2Stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:4px 0 0}
.rp2Stats>div{position:relative;background:var(--ab12-surface-raised,#f4f6f8);border-radius:16px;padding:12px}
.rp2Delta{display:inline-block;margin-left:6px;vertical-align:1px;padding:0 7px;border-radius:999px;font-style:normal;font-size:12px;font-weight:700;line-height:1.5;font-variant-numeric:tabular-nums;color:var(--ab12-accent,#1d4ed8);background:var(--ab12-accent-soft,#e8f3ff)}
.rp2Stats>div:last-child .rp2Delta{color:var(--rp-in);background:color-mix(in srgb,var(--rp-in) 10%,transparent)}
[data-ab-resolved-theme="dark"] .rp2Delta{color:var(--ab12-accent,#93c5fd)}
[data-ab-resolved-theme="dark"] .rp2Stats>div:last-child .rp2Delta{background:color-mix(in srgb,var(--rp-in) 18%,transparent)}
.rp2Js .rp2Delta{opacity:0}
.rp2Js .rp2Delta.is-on{animation:rp2DeltaIn 2.8s var(--rp-ease) both}
.rp2Stats dt{font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2Stats dd{margin:4px 0 0;font-size:14px;font-weight:600;color:var(--ab12-text,#191f28);font-variant-numeric:tabular-nums}
.rp2Stats dd b{font-size:20px;font-weight:700;letter-spacing:-.01em}
.rp2Stats dd.is-in{color:var(--rp-in)}
.rp2Stats dd small{display:block;margin-top:2px;font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2Progress{margin:12px 0 0}
.rp2Bar{position:relative;height:8px;border-radius:999px;background:var(--ab12-surface-raised,#f4f6f8);overflow:hidden}
.rp2Bar i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--ab12-brand,#3182f6),var(--ab12-action,#1d4ed8));transform-origin:0 50%;transform:scaleX(var(--p,0));transition:transform var(--ab12-dur-gauge,620ms) var(--ab12-ease-gauge,cubic-bezier(.2,.8,.2,1))}
.rp2Intro .rp2Bar i{animation:rp2Fill var(--ab12-dur-gauge,620ms) var(--ab12-ease-gauge,cubic-bezier(.2,.8,.2,1)) .2s both}
.rp2Progress p{margin:6px 0 0;font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2Progress.is-full .rp2Bar i{background:linear-gradient(90deg,var(--rp-in),var(--ab12-brand,#3182f6))}
.rp2Progress.is-full .rp2Bar::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 20%,rgba(255,255,255,.7) 50%,transparent 80%);transform:translateX(-100%);animation:rp2Shine 1.2s var(--rp-ease) .9s 2}
.rp2Progress.is-full p{color:var(--rp-in);font-weight:600}
.rp2Rail{position:relative;height:calc(40px + var(--lanes,0) * 14px);margin:20px 6px 4px}
.rp2RailLine{position:absolute;left:0;right:0;bottom:18px;height:2px;border-radius:2px;background:var(--ab12-line,#e9ebee)}
.rp2RailTicks i{position:absolute;bottom:0;left:calc((var(--d) - 1) / (var(--days) - 1) * 100%);transform:translateX(-50%);font-style:normal;font-size:12px;line-height:14px;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums}
.rp2RailToday{position:absolute;bottom:14px;top:0;left:calc((var(--d) - 1) / (var(--days) - 1) * 100%);width:2px;margin-left:-1px;background:var(--ab12-accent,#1d4ed8);border-radius:2px;transform-origin:50% 100%}
.rp2RailToday i{position:absolute;top:-2px;left:50%;transform:translate(-50%,-100%);font-style:normal;font-size:12px;font-weight:600;color:var(--ab12-accent,#1d4ed8);white-space:nowrap}
.rp2Dot{position:absolute;bottom:calc(13px + var(--lane,0) * 14px);left:calc((var(--d) - 1) / (var(--days) - 1) * 100%);width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--ab12-surface,#fff);border:2px solid var(--ab12-text,#191f28);cursor:pointer;transition:transform var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Dot::after{content:"";position:absolute;inset:-10px;border-radius:50%}
.rp2Dot.is-in{border-color:var(--rp-in)}
.rp2Dot.is-done{background:var(--ab12-text,#191f28)}
.rp2Dot.is-in.is-done{background:var(--rp-in)}
.rp2Dot.is-today{box-shadow:0 0 0 3px var(--ab12-accent-soft,#e8f3ff)}
.rp2Dot.is-wait,.rp2Dot.is-miss{border-color:var(--rp-warn)}
.rp2Dot.is-skip{border-style:dashed}
.rp2Dot.is-many{width:14px;height:14px;margin-left:-7px}
.rp2Dot.is-many::before{content:attr(data-count);position:absolute;left:50%;bottom:calc(100% + 3px);transform:translateX(-50%);font-size:11px;font-weight:700;line-height:1;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums;pointer-events:none}
.rp2Intro .rp2Dot{animation:rp2DotIn .44s var(--rp-spring) calc(180ms + var(--d) * 16ms) both}
.rp2Intro .rp2Dot.is-today{animation:rp2DotIn .44s var(--rp-spring) calc(180ms + var(--d) * 16ms) both,rp2Ping 1.6s var(--rp-ease) 1.2s 2}
.rp2Dot.is-added{animation:rp2DotIn .5s var(--rp-spring) .35s both,rp2Ping 1.4s var(--rp-ease) .9s 2}
.rp2Intro .rp2RailToday{animation:rp2Rise .5s var(--rp-ease) .1s both}
.rp2Dot:hover,.rp2Dot.is-hot{transform:scale(1.35);box-shadow:var(--rp-glow)}
.rp2Tip{position:absolute;bottom:calc(100% + 4px);left:0;transform:translateX(-50%);max-width:260px;padding:6px 10px;border-radius:10px;background:var(--ab12-text,#191f28);color:var(--ab12-surface,#fff);font-size:12px;line-height:1.4;white-space:pre-line;width:max-content;pointer-events:none;box-shadow:var(--ab12-elev-float,0 8px 24px rgba(0,0,0,.12));z-index:2;animation:rp2Pop var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Insight{display:grid;gap:8px;margin:12px 0 0;padding:12px;border-radius:16px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-text,#191f28);font-size:14px;line-height:1.5}
.rp2InsightRow{display:flex;align-items:flex-start;gap:8px}
.rp2Insight b{font-weight:700}
.rp2InsightIcon{flex:none;display:inline-grid;place-items:center;width:20px;height:20px;margin-top:1px}
.rp2InsightIcon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.rp2InsightIcon.is-next{color:var(--ab12-accent,#1d4ed8)}
.rp2InsightIcon.is-ratio{color:var(--rp-in)}
[data-ab-resolved-theme="dark"] .rp2InsightIcon.is-next{color:var(--ab12-accent,#93c5fd)}
.rp2Spark{display:inline-block;width:10px;height:10px;margin-right:8px;border-radius:3px;background:linear-gradient(135deg,var(--ab12-brand,#3182f6),var(--rp-in));transform:rotate(45deg);vertical-align:1px}
.rp2Intro .rp2Spark{animation:rp2Twinkle 2.6s ease-in-out 2}
.rp2FoundList,.rp2Rows{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.rp2FoundItem{display:grid;grid-template-columns:1fr auto;gap:4px 12px;align-items:center;padding:12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:16px;background:var(--ab12-surface,#fff)}
.rp2Intro .rp2FoundItem{animation:rp2In var(--ab12-dur-slow,320ms) var(--rp-ease) both;animation-delay:calc(var(--i,0) * 50ms)}
.rp2FoundItem form{grid-column:1/-1}
.rp2Main{display:grid;gap:2px;min-width:0}
.rp2Main b{font-size:16px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.rp2Main small{font-size:12px;color:var(--ab12-muted,#5f6b7a);line-height:1.45}
.rp2Main .rp2Warn{color:var(--rp-warn);font-weight:500}
.rp2Amt{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--ab12-text,#191f28)}
.rp2Amt.is-in{color:var(--rp-in)}
.rp2Mini,.rp2Ghost,.rp2Submit,.rp2DelBtn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;border-radius:14px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.rp2Mini{width:100%}
.rp2Submit{width:100%;min-height:52px;border:0;background:var(--ab12-action,#1d4ed8);color:#fff;font-size:16px}
.rp2DelBtn{border:1px solid transparent;background:transparent;color:var(--ab12-gauge-over,#b91c1c);padding:0 12px}
body.abV22812Shell main.rp2 button.rp2Mini{background:var(--ab12-accent-soft,#e8f3ff)!important;color:var(--ab12-accent,#1d4ed8)!important;border:1px solid transparent!important}
[data-ab-resolved-theme="dark"] body.abV22812Shell main.rp2 button.rp2Mini{color:var(--ab12-accent,#93c5fd)!important}
body.abV22812Shell main.rp2 button.rp2Ghost{width:100%;background:var(--ab12-surface-raised,#f4f6f8)!important;color:var(--ab12-text,#191f28)!important;border:1px solid var(--ab12-line,#e9ebee)!important}
body.abV22812Shell main.rp2 button.rp2Chip{border-radius:999px!important}
.rp2Form{display:grid;gap:12px}
.rp2Chips{display:grid;gap:8px}
.rp2Label{display:block;margin:0;font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2ChipRow{display:flex;flex-wrap:wrap;gap:8px}
.rp2Chip{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--ab12-line,#e9ebee);background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);font:inherit;font-size:14px;font-weight:500;cursor:pointer}
.rp2Chip::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ab12-muted,#5f6b7a);transition:transform var(--ab12-dur,180ms) var(--rp-spring),background var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Chip.is-in::before{background:var(--rp-in)}
.rp2Chip[aria-pressed="true"]{border-color:var(--ab12-brand,#3182f6);background:var(--ab12-accent-soft,#e8f3ff);font-weight:600}
.rp2Chip[aria-pressed="true"]::before{background:var(--ab12-brand,#3182f6);transform:scale(1.6)}
.rp2Kind{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:0;padding:4px;border:0;border-radius:14px;background:var(--ab12-surface-raised,#f4f6f8);min-width:0}
.rp2Kind label{position:relative;z-index:1;margin:0}
.rp2Kind input{position:absolute;opacity:0;inset:0;margin:0;width:100%;height:100%;cursor:pointer}
.rp2Kind span{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:10px;font-size:14px;font-weight:500;color:var(--ab12-muted,#5f6b7a);transition:color var(--ab12-dur,180ms) var(--rp-ease),background var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Kind input:checked+span{background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.rp2Kind input[value="income"]:checked+span{color:var(--rp-in)}
.rp2Kind input:focus-visible+span{outline:3px solid var(--ab12-accent,#1d4ed8);outline-offset:2px}
@supports selector(:has(*)){.rp2Kind::before{content:"";position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 6px);border-radius:10px;background:var(--ab12-surface,#fff);box-shadow:0 1px 3px rgba(0,0,0,.08);transition:transform var(--ab12-dur-slow,320ms) var(--rp-spring)}.rp2Kind:has(input[value="income"]:checked)::before{transform:translateX(calc(100% + 4px))}.rp2Kind input:checked+span{background:transparent;box-shadow:none}}
.rp2Fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rp2FieldName{grid-column:1/-1}
.rp2Field{display:grid;gap:6px;min-width:0;margin:0}
.rp2Field input,.rp2Field select{width:100%;min-height:48px;border:1px solid var(--ab12-line,#e9ebee);border-radius:12px;background:var(--ab12-input-bg,#fff);color:var(--ab12-text,#191f28);padding:0 12px;font:inherit;font-size:16px;transition:border-color var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Field input::placeholder{color:var(--ab12-placeholder,#52606f)}
.rp2Field input:focus,.rp2Field select:focus{outline:none;border-color:var(--ab12-accent,#1d4ed8)!important;box-shadow:0 0 0 4px color-mix(in srgb,var(--ab12-accent,#1d4ed8) 22%,transparent)}
.rp2Money{position:relative;display:block}
.rp2Money input{padding-right:34px;font-variant-numeric:tabular-nums}
.rp2Unit{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:14px;color:var(--ab12-muted,#5f6b7a);pointer-events:none}
.rp2More{border:1px solid var(--ab12-line,#e9ebee);border-radius:14px;padding:0 8px}
.rp2More>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:48px;padding:0 4px;cursor:pointer;list-style:none;font-size:14px;font-weight:600}
.rp2More>summary::-webkit-details-marker{display:none}
.rp2More>summary small{flex:1;font-size:12px;font-weight:400;color:var(--ab12-muted,#5f6b7a);text-align:right}
.rp2More>summary::after{content:"";flex:none;width:8px;height:8px;margin:0 2px 0 4px;border-right:2px solid var(--ab12-muted,#5f6b7a);border-bottom:2px solid var(--ab12-muted,#5f6b7a);transform:rotate(45deg) translateY(-2px);transition:transform var(--ab12-dur,180ms) var(--rp-ease)}
.rp2More[open]>summary::after{transform:rotate(-135deg) translateY(-2px)}
.rp2MoreBody{display:grid;gap:12px;padding:4px 4px 12px}
.rp2Preview{margin:0;padding:12px;border-radius:14px;background:var(--ab12-surface-raised,#f4f6f8);font-size:14px;line-height:1.5;color:var(--ab12-muted,#5f6b7a);transition:background var(--ab12-dur,180ms) var(--rp-ease),color var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Preview.is-ready{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-text,#191f28);font-weight:500}
.rp2Preview.is-bump{animation:rp2Bump var(--ab12-dur-slow,320ms) var(--rp-ease)}
.rp2ListHead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px}
.rp2ListTools{display:flex;align-items:center;gap:8px}
.rp2Count{min-height:28px;display:inline-flex;align-items:center;padding:0 10px;border-radius:999px;background:var(--ab12-surface-raised,#f4f6f8);font-size:12px;font-weight:600;color:var(--ab12-muted,#5f6b7a)}
.rp2AddJump{display:inline-flex;align-items:center;gap:4px;min-height:44px;padding:0 14px;border-radius:999px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8);font-size:14px;font-weight:600;text-decoration:none}
[data-ab-resolved-theme="dark"] .rp2AddJump{color:var(--ab12-accent,#93c5fd)}
.rp2Intro .rp2Item{animation:rp2In var(--ab12-dur-slow,320ms) var(--rp-ease) both;animation-delay:calc(var(--i,0) * 40ms)}
.rp2Row{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:12px;align-items:center;min-height:64px;padding:10px 12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:16px;background:var(--ab12-surface,#fff);list-style:none;transition:border-color var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease),transform var(--ab12-dur-fast,120ms) var(--rp-ease)}
summary.rp2Row{cursor:pointer;grid-template-columns:44px minmax(0,1fr) auto 12px}
summary.rp2Row::-webkit-details-marker{display:none}
.rp2Day{display:grid;place-items:center;align-content:center;width:44px;height:44px;border-radius:12px;background:var(--ab12-surface-raised,#f4f6f8);color:var(--ab12-text,#191f28);line-height:1}
.rp2Day b{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
.rp2Day small{font-size:12px;color:var(--ab12-muted,#5f6b7a);margin-top:2px}
.rp2Day.is-in{background:var(--rp-in-soft);color:var(--rp-in)}
.rp2Item[data-rp2-state="next"] .rp2Day,.rp2Item[data-rp2-state="today"] .rp2Day{background:transparent;outline:1.5px dashed var(--ab12-muted,#5f6b7a);outline-offset:-1.5px}
.rp2Item[data-rp2-state="next"] .rp2Day.is-in{outline-color:var(--rp-in)}
.rp2Item[data-rp2-state="today"] .rp2Day{outline-color:var(--ab12-accent,#1d4ed8);color:var(--ab12-accent,#1d4ed8)}
.rp2Side{display:grid;justify-items:end;gap:4px}
.rp2State{display:inline-flex;align-items:center;gap:4px;min-height:24px;padding:0 8px;border-radius:999px;font-style:normal;font-size:12px;font-weight:600;white-space:nowrap;background:var(--ab12-surface-raised,#f4f6f8);color:var(--ab12-muted,#5f6b7a)}
.rp2State.is-done{background:var(--rp-in-soft);color:var(--rp-in)}
.rp2State.is-done::before{content:"";width:8px;height:5px;border-left:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg) translateY(-1px)}
.rp2State.is-today{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8)}
.rp2State.is-wait,.rp2State.is-miss,.rp2State.is-skip{background:var(--ab12-warn-bg,#fff7ed);color:var(--ab12-warn-text,#9a3412)}
.rp2Chev{width:8px;height:8px;border-right:2px solid var(--ab12-muted,#5f6b7a);border-bottom:2px solid var(--ab12-muted,#5f6b7a);transform:rotate(-45deg);transition:transform var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Fold[open]>.rp2Row .rp2Chev{transform:rotate(45deg)}
.rp2Fold[open]>.rp2Row{border-color:var(--ab12-brand,#3182f6);border-bottom-left-radius:4px;border-bottom-right-radius:4px}
.rp2Edit{margin:4px 0 0;padding:12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:4px 4px 16px 16px;background:var(--ab12-surface,#fff);display:grid;gap:8px}
.rp2Del{display:flex;justify-content:flex-end}
.rp2Item.is-new .rp2Row{animation:rp2Glow 1.4s var(--rp-ease) 2}
.rp2NewTag{display:inline-flex;align-items:center;margin-left:6px;padding:2px 8px;border-radius:999px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8);font-size:12px;font-weight:600;vertical-align:2px}
.rp2Item.is-jump .rp2Row{animation:rp2Glow 1.4s var(--rp-ease) 1}
.rp2Mk,.rp2Item.is-new .rp2Amt{background:linear-gradient(var(--rp-mark),var(--rp-mark)) no-repeat 0 72%/100% 58%;border-radius:3px;padding:0 2px;margin:0 -2px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.rp2Item.is-new .rp2Amt{animation:rp2Sweep 460ms cubic-bezier(.16,1,.3,1) .35s both}
.rp2Item.is-new .rp2Amt.is-in{--rp-mark:color-mix(in srgb,var(--ab12-accent,#1d4ed8) 10%,transparent)}
[data-ab-resolved-theme="dark"] .rp2Item.is-new .rp2Amt.is-in{--rp-mark:color-mix(in srgb,var(--ab12-accent,#93c5fd) 30%,transparent)}
.rp2Apply{margin:12px 0 0}
.rp2Empty{display:grid;justify-items:center;text-align:center;gap:8px;padding:8px 0 4px}
.rp2Empty p{margin:0;display:grid;gap:4px}
.rp2Empty b{font-size:16px;font-weight:700}
.rp2Empty span{font-size:14px;color:var(--ab12-muted,#5f6b7a);line-height:1.55;max-width:320px}
.rp2EmptyArt{width:160px;height:96px;overflow:visible}
.rp2EmptyCal{fill:var(--ab12-surface-raised,#f4f6f8);stroke:var(--ab12-line,#e9ebee);stroke-width:2}
.rp2EmptyTop{stroke:var(--ab12-line,#e9ebee);stroke-width:2}
.rp2EmptyDot{fill:var(--ab12-brand,#3182f6);transform-box:fill-box;transform-origin:center}
.rp2EmptyDot.b{fill:var(--rp-in)}
.rp2EmptyDot.c{fill:var(--ab12-muted,#5f6b7a)}
.rp2EmptyCoin{fill:#fbbf24;stroke:#d97706;stroke-width:2;transform-box:fill-box;transform-origin:center}
.rp2Intro .rp2EmptyDot{animation:rp2Float 3.2s ease-in-out 3}
.rp2Intro .rp2EmptyDot.b{animation-delay:-.8s}
.rp2Intro .rp2EmptyDot.c{animation-delay:-1.6s}
.rp2Intro .rp2EmptyCoin{animation:rp2Float 4s ease-in-out 3 reverse}
.rp2EmptyCoinMark{stroke:#92400e;stroke-width:2;stroke-linecap:round}
.rp2Sched>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;cursor:pointer;list-style:none}
.rp2Sched>summary::-webkit-details-marker{display:none}
.rp2Sched>summary b{display:block;font-size:16px;font-weight:700}
.rp2Sched>summary small{display:block;margin-top:2px;font-size:12px;color:var(--ab12-muted,#5f6b7a);line-height:1.45}
.rp2Sched>summary em{flex:none;display:inline-flex;align-items:center;gap:8px;font-style:normal;font-size:12px;font-weight:600;color:var(--ab12-muted,#5f6b7a)}
.rp2Sched>summary em::after{content:"";width:8px;height:8px;border-right:2px solid var(--ab12-muted,#5f6b7a);border-bottom:2px solid var(--ab12-muted,#5f6b7a);transform:rotate(45deg) translateY(-2px);transition:transform var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Sched[open]>summary em::after{transform:rotate(-135deg) translateY(-2px)}
.rp2Sched>summary small.rp2SchedNext{display:flex;align-items:center;gap:6px;margin-top:8px;font-weight:600;color:var(--ab12-text,#191f28)}
.rp2SchedNext::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:var(--ab12-muted,#5f6b7a)}
.rp2SchedNext.is-alert::before{background:var(--ab12-warn-text,#9a3412);box-shadow:0 0 0 3px var(--ab12-warn-bg,#fff7ed)}
.rp2SchedBody{padding:0 4px 4px}
.rp2SchedBody .card{border:0;box-shadow:none;padding:12px 0 0;margin:0;background:transparent}
.rp2SchedBody .reserveOptional>summary{min-height:44px;padding:10px 0;box-sizing:border-box;cursor:pointer;color:var(--ab12-muted,#5f6b7a)}
.rp2SchedAdd{margin:12px 0 0;border:1px dashed var(--ab12-line,#e9ebee);border-radius:16px;padding:0 12px}
.rp2SchedAdd>summary{display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;list-style:none;font-size:14px;font-weight:600;color:var(--ab12-accent,#1d4ed8)}
[data-ab-resolved-theme="dark"] .rp2SchedAdd>summary{color:var(--ab12-accent,#93c5fd)}
.rp2SchedAdd>summary::-webkit-details-marker{display:none}
.rp2SchedAdd>summary::before{content:"+";display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--ab12-accent-soft,#e8f3ff);font-weight:700;line-height:1}
.rp2SchedAdd[open]>summary::before{content:"−"}
.rp2SchedAdd .card>h2{display:none}
.rp2SchedAdd .card{padding:0 0 12px}
.rp2Toast{display:flex;align-items:center;gap:10px;animation:rp2Drop var(--ab12-dur-slow,320ms) var(--rp-ease) both}
.rp2Toast svg{flex:none;width:22px;height:22px}
.rp2Toast path{fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:24;stroke-dashoffset:24;animation:rp2Draw .42s var(--rp-ease) .12s forwards}
.rp2 :focus-visible{outline:3px solid var(--ab12-accent,#1d4ed8);outline-offset:3px}
.rp2Chip:active,.rp2Row:active,.rp2Mini:active,.rp2Ghost:active,.rp2Submit:active,.rp2Step:active,.rp2AddJump:active{transform:scale(.97)}
.rp2Row:active{transform:scale(.99)}
@media (hover:hover){.rp2Chip:hover,.rp2Row:hover,.rp2FoundItem:hover,.rp2Step:hover,.rp2Ghost:hover,.rp2Mini:hover,.rp2AddJump:hover,.rp2More>summary:hover,.rp2SchedAdd>summary:hover{border-color:var(--ab12-brand,#3182f6);box-shadow:var(--rp-glow)}.rp2Row:hover{transform:translateY(-1px)}.rp2Submit:hover{box-shadow:0 0 0 1px var(--ab12-action,#1d4ed8),0 8px 22px color-mix(in srgb,var(--ab12-action,#1d4ed8) 32%,transparent)}.rp2DelBtn:hover{background:var(--ab12-warn-bg,#fff7ed)}.rp2Chip,.rp2FoundItem,.rp2Step,.rp2Ghost,.rp2Mini,.rp2Submit,.rp2AddJump,.rp2More>summary,.rp2SchedAdd>summary{transition:border-color var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease),transform var(--ab12-dur-fast,120ms) var(--rp-ease),background var(--ab12-dur,180ms) var(--rp-ease)}}
@media (hover:hover) and (pointer:fine){.rp2Lit::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;background:radial-gradient(300px circle at var(--sx,50%) var(--sy,-30%),var(--rp-neon-a),var(--rp-neon-b) 38%,transparent 68%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);opacity:0;transition:opacity var(--ab12-dur-slow,320ms) var(--rp-ease);pointer-events:none;z-index:1}.rp2Lit:hover::after{opacity:1}}
@keyframes rp2In{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes rp2Drop{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@keyframes rp2Draw{to{stroke-dashoffset:0}}
@keyframes rp2Bump{0%{transform:scale(1)}40%{transform:scale(1.012)}100%{transform:scale(1)}}
@keyframes rp2Glow{0%,100%{box-shadow:none}35%{border-color:var(--ab12-brand,#3182f6);box-shadow:var(--rp-glow)}}
@keyframes rp2Ping{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ab12-brand,#3182f6) 45%,transparent)}100%{box-shadow:0 0 0 10px transparent}}
@keyframes rp2Sweep{from{background-size:0% 58%}to{background-size:100% 58%}}
@keyframes rp2Float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes rp2Fill{from{transform:scaleX(0)}}
@keyframes rp2DeltaIn{0%{opacity:0;transform:translateY(6px)}12%{opacity:1;transform:none}80%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-4px)}}
@keyframes rp2Beam{0%{opacity:0;--rp-a:0deg}12%{opacity:1}82%{opacity:1}100%{opacity:0;--rp-a:360deg}}
@keyframes rp2Shine{to{transform:translateX(100%)}}
@keyframes rp2DotIn{from{opacity:0;scale:.2}to{opacity:1;scale:1}}
@keyframes rp2Rise{from{scale:1 0}to{scale:1 1}}
@keyframes rp2Pop{from{opacity:0;translate:0 4px}to{opacity:1;translate:0 0}}
@keyframes rp2Twinkle{0%,100%{rotate:0deg;scale:1}50%{rotate:90deg;scale:.82}}
@media (max-width:759px){.rp2ChipRow{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x proximity;scrollbar-width:none;margin:-7px -16px;padding:7px 16px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 12px,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,transparent,#000 12px,#000 calc(100% - 28px),transparent)}.rp2ChipRow::-webkit-scrollbar{display:none}.rp2Chip{flex:none;scroll-snap-align:start}}
@media (min-width:760px){.rp2Hero{padding:12px 20px 20px}.rp2Stats dd b{font-size:24px}.rp2Fields{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,.8fr)}.rp2FieldName{grid-column:auto}.rp2FoundItem{grid-template-columns:1fr auto auto}.rp2FoundItem form{grid-column:auto}.rp2Mini{width:auto}}
@media (min-width:960px){.rp2Grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);grid-template-areas:"found list" "add list";gap:0 16px;align-items:start}.rp2Grid>.rp2Found{grid-area:found}.rp2Grid>.rp2List{grid-area:list}.rp2Grid>.rp2Add{grid-area:add;position:sticky;top:12px}.rp2Fields{grid-template-columns:1fr 1fr}.rp2FieldName{grid-column:1/-1}.rp2FoundItem{grid-template-columns:1fr auto}.rp2FoundItem form{grid-column:1/-1}.rp2Mini{width:100%}.rp2AddJump{display:none}}
@media (prefers-reduced-motion:no-preference){.rp2{interpolate-size:allow-keywords}@supports selector(::details-content){.rp2 :is(.rp2Fold,.rp2More,.rp2Sched,.rp2SchedAdd)::details-content{height:0;overflow:hidden;opacity:0;transition:height var(--ab12-dur-slow,320ms) var(--rp-ease),opacity var(--ab12-dur,180ms) var(--rp-ease),content-visibility var(--ab12-dur-slow,320ms) allow-discrete}.rp2 :is(.rp2Fold,.rp2More,.rp2Sched,.rp2SchedAdd)[open]::details-content{height:auto;opacity:1}}}
@media (prefers-reduced-motion:reduce){.rp2 *,.rp2 *::before,.rp2 *::after{animation:none!important;transition:none!important}.rp2Js .rp2Delta{opacity:1}.rp2Orb{transform:none!important}.rp2Js .rp2Bar i{transform:scaleX(var(--p,0))}.rp2Hero::before{opacity:0!important}}
html[data-ab-hide-amounts] .rp2 number-flow{filter:blur(10px)}html[data-ab-hide-amounts] .rp2Bar i{animation:none;transition:none}
@media (max-width:359px){.rp2Stats{grid-template-columns:1fr}}
.rp2Fine.is-warn{color:var(--rp-warn);font-weight:500}
.rp2Preview.is-dup{background:var(--ab12-warn-bg,#fff7ed);color:var(--ab12-text,#191f28)}
.rp2PreviewNote{display:block;margin-top:6px;color:var(--rp-warn);font-size:13px;font-weight:600;line-height:1.5}
.rp2Preview.is-bad{background:var(--ab12-warn-bg,#fff7ed);color:var(--ab12-warn-text,#9a3412)}
.rp2Check{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:10px 12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:14px;cursor:pointer}
.rp2Check input[type=checkbox]{width:20px!important;height:20px!important;min-height:0!important;margin:1px 0 0;flex:none;accent-color:var(--ab12-action,#1d4ed8)}
.rp2Check span{display:grid;gap:2px;font-size:14px;font-weight:600;line-height:1.4}
.rp2Check small{font-size:12px;font-weight:400;color:var(--ab12-muted,#5f6b7a)}
body.abV22812Shell main.rp2 a.rp2FindBtn{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8);border:1px solid transparent;text-decoration:none}
[data-ab-resolved-theme="dark"] body.abV22812Shell main.rp2 a.rp2FindBtn{color:var(--ab12-accent,#93c5fd)}
.rp2SchedBody>.rp2Feedback{margin:0 0 12px}
.rp2ToastNote{display:block;margin-top:4px;font-size:13px;font-weight:400;line-height:1.5}
.rp2 button,.rp2 summary,.rp2 a,.rp2 select,.rp2 label,.rp2Rail{touch-action:manipulation}`;
// @build:exports-start
export { RECURRING_SCREEN_CSS_V229149 };
// @build:exports-end
