// V22.9.184: 소비 분석의 월급날 기준 보기(my/payday-view-v229184.js — 전환 줄·정하기 칸·월급 기간 이동 줄·기간 요약)의 화면 CSS. 1년 캐시 자산 /assets/payday-view-v229184.css 로
// 내려간다 — 소비 분석의 문서 안 <style> 은 이미 화면별 한도(24 KiB, validate-shared-stylesheet-v2291·validate-ui-perf-v22940)에 닿아 있다.
// 바이트를 바꾸면 주소의 판 번호를 올리고 validate-immutable-asset-addresses-v2299 의 해시를 새로 적는다(옛 주소는 옛 바이트).
// 화면 HTML 은 자기 <style> 바로 뒤, 셸 CSS 링크(html-postprocess 가 </head> 앞에 끼움)보다 앞에 이 링크를 둔다. 색은 셸 공용 토큰(--ab12-*)만 쓴다 — 어두운 테마·컬러톤을 그대로 따른다.
// body.abV22812Shell 로 시작하는 두 줄은 셸의 ‘보조 단추(.secondary)는 카드 바탕’·‘링크는 강조색’ 규칙을 전환 줄 안에서만 이긴다.
const PAYDAY_VIEW_CSS_V229184 = `
.cycleBar{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin:12px 0 0}
.cycleSeg{display:inline-flex;gap:4px;max-width:100%;padding:4px;border:1px solid var(--ab12-line,#e5e9f0);border-radius:16px;background:var(--ab12-surface,#fff)}
.cycleSeg form{display:flex;margin:0}
.cycleSeg :is(a,button){display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin:0;padding:0 16px;border:0;border-radius:12px;background:transparent;box-shadow:none;color:var(--ab12-muted,#5f6b7a);font:inherit;font-size:15px;font-weight:600;line-height:1.2;text-decoration:none;white-space:nowrap;cursor:pointer}
body.abV22812Shell .cycleBar .cycleSeg :is(a,button.secondary){border:0!important;background:transparent!important;color:var(--ab12-muted,#5f6b7a)!important}
body.abV22812Shell .cycleBar .cycleSeg a[aria-current="true"]{background:var(--ab12-accent-soft,#e8f3ff)!important;box-shadow:inset 0 0 0 1px var(--ab12-accent,#1d4ed8);color:var(--ab12-accent,#1d4ed8)!important;font-weight:900}
.cycleRule{display:inline-flex;align-items:center;gap:4px;color:var(--ab12-muted,#5f6b7a);font-size:13px}
.cycleRule a,.cycleSetHead a{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;color:var(--ab12-accent,#1d4ed8);font-size:14px;font-weight:700;text-decoration:none}
.cycleNotice{margin:10px 0 0;padding:11px 14px;border:1px solid var(--ab12-line,#e5e9f0);border-radius:12px;background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);font-size:13.5px;line-height:1.55}
.cycleSet{margin:12px 0;padding:18px;border:1px solid var(--ab12-line,#e5e9f0);border-radius:20px;background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);box-shadow:0 10px 30px rgba(15,23,42,.06);scroll-margin-top:72px}
.cycleSetHead{display:flex;align-items:center;justify-content:space-between;gap:12px}
.cycleSet h2{margin:0;font-size:19px}
.cycleSet>p{margin:2px 0 0;color:var(--ab12-muted,#5f6b7a);font-size:13.5px;line-height:1.6}
.cycleSet form{display:grid;gap:16px;margin-top:16px}
.cycleSet fieldset,.cycleSetDay{display:grid;gap:8px;min-width:0;margin:0;padding:0;border:0}
.cycleSet legend,.cycleSetDay>span{padding:0;color:var(--ab12-text,#191f28);font-size:13.5px;font-weight:700}
.cycleSet legend{margin-bottom:8px}
.cycleSet select,.cycleNav select{min-width:0;border:1px solid var(--ab12-line,#d9e0ea);border-radius:12px;background-color:var(--ab12-input-bg,#fff);color:var(--ab12-text,#191f28);font:inherit;font-size:16px;font-weight:700}
.cycleSet select{width:100%;max-width:240px;min-height:48px;padding:0 12px}
.cycleSetOffs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,188px),1fr));gap:8px}
.cycleSetOffs label{display:flex;align-items:center;gap:10px;min-height:48px;margin:0;padding:0 14px;border:1px solid var(--ab12-line,#d9e0ea);border-radius:12px;color:inherit;font-size:15px;font-weight:500;cursor:pointer}
.cycleSetOffs label:has(input:checked){border-color:var(--ab12-accent,#1d4ed8);background:var(--ab12-accent-soft,#e8f3ff);font-weight:700}
.cycleSetOffs input{flex:0 0 auto;width:20px;height:20px;margin:0;accent-color:var(--ab12-accent,#1d4ed8)}
.cycleSet button{min-height:50px;padding:0 18px;border:0;border-radius:14px;background:var(--ab12-action,#1d4ed8);color:var(--ab12-on-action,#fff);font:inherit;font-size:16px;font-weight:800;cursor:pointer}
.cycleNav select{width:100%;min-height:44px;padding:0 10px;text-align:center;text-align-last:center}
.cycleNav.isAuto:not(.isMonthChanged) button[type=submit]{display:none}
.cycleNav a[aria-disabled="true"]{opacity:.38;cursor:default}
.cycleWhy{margin:6px 0 0;color:var(--ab12-muted,#5f6b7a);font-size:12.5px;line-height:1.55}
.cycleFoot{margin:12px 2px 0;color:var(--ab12-muted,#5f6b7a);font-size:12.5px;line-height:1.6}
.cycleFoot a{color:var(--ab12-accent,#1d4ed8);font-weight:700}
.cycleSummary .reportInsight{align-items:flex-start}.cycleSummary .reportInsight p+p{margin-top:4px}
.cycleBar :is(a,button):focus-visible,.cycleSet :is(a,button,select,input):focus-visible,.cycleNav select:focus-visible{outline:3px solid var(--ab12-accent,#2563eb)!important;outline-offset:2px}
@media(min-width:1200px){.cycleSet form{grid-template-columns:200px minmax(0,1fr) auto;align-items:end}}`;
// @build:exports-start
export { PAYDAY_VIEW_CSS_V229184 };
// @build:exports-end
