// @build:imports-start
import { KAKAO_CHATBOT_INVITE_REFERERS_V229177 } from "./site-config.js";
import { supportBeaconCountableV22997 } from "./support-page.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import { supporterTodayV22995 } from "../my/supporters.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end
// V22.9.192 단톡방으로 가는 문: 공개 웹의 [단톡방에 초대하기] 단추를 누른 수를 자리(표식)별로 하루 한 줄에 센다.
// 단추의 주소는 카카오 초대 주소 그대로 두고(휴대폰에서 확인한 길이 그것뿐이라 경유 주소를 쓰지 않는다), 누를 때 이 화면이 신호 한 번(POST /invite/click?at=<표식>, 204)만 보낸다.
// 방식은 후원 지표(public/support-page.js — /support/visit 의 신호, support_stats 의 하루 한 줄)와 같다: 설정 표 한 줄 invite_clicks:<KST 날짜>, 값 { 표식: 수 }. 새 표·SQL 은 없다.
// 읽고-더하고-올리는 방식이라 같은 순간에 겹쳐 누른 것은 하나만 남을 수 있다(대략의 수). 사용자 id·IP·UA·시각은 적지 않는다. 앱 안에 이 값을 보이는 화면은 없고 앱의 백업 파일에도 들지 않는다(운영자가 DB 덤프에서 읽는다).
// 누른 수일 뿐이다 — 카카오톡에서 방을 골라 실제로 넣었는지는 우리에게 오지 않는다.
const INVITE_CLICK_PATH_V229192 = "/invite/click";
const INVITE_CLICKS_PREFIX_V229192 = "invite_clicks:";
// 공개 웹에 둔 표식(web…)만 센다. 카카오톡 카드의 두 표식(chat…)은 우리 화면을 거치지 않아 신호가 없다.
const inviteClickMarksV229192 = () => KAKAO_CHATBOT_INVITE_REFERERS_V229177.filter((mark) => mark.startsWith("web"));
// 같은 화면에서 같은 자리를 거듭 눌러도 한 번만 보낸다(방을 고르다 돌아와 다시 누른 것까지 세지 않는다). 새로 연 화면은 다시 센다. 단추의 이동은 막거나 늦추지 않는다.
const INVITE_CLICK_SCRIPT_V229192 = `<script>(function(){var s={};document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest('a[href*="?referer=web"]'):null;if(!a)return;var m=a.getAttribute("href").split("referer=")[1];if(s[m])return;s[m]=1;try{navigator.sendBeacon("${INVITE_CLICK_PATH_V229192}?at="+encodeURIComponent(m))}catch(_){}})})();</script>`;

// 저장된 값(jsonb 객체 또는 JSON 글)을 정리한다. 모르는 칸은 버리고 틀린 수는 0 이다(0 인 자리는 적지 않는다).
function normalizeInviteClicksV229192(raw) {
  let value = raw;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch (_) { value = null; } }
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(inviteClickMarksV229192().filter((mark) => Object.hasOwn(source, mark) && Number.isSafeInteger(source[mark]) && source[mark] > 0).map((mark) => [mark, source[mark]]));
}

// 그날 줄을 읽어 한 자리에 1 을 더해 올린다. 읽기에 실패하면 쓰지 않는다(0 부터 다시 세어 덮지 않게).
async function bumpInviteClicksV229192(env, mark) {
  const key = `${INVITE_CLICKS_PREFIX_V229192}${supporterTodayV22995()}`;
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`, { method: "GET", timeoutMs: 5000 });
  if (!Array.isArray(rows)) throw new Error("invite_clicks_unreadable");
  const value = normalizeInviteClicksV229192(rows[0]?.value);
  value[mark] = (value[mark] || 0) + 1;
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ key, value }]),
  });
}

// POST /invite/click?at=<표식>: 늘 204(몸 없음·캐시 없음)이라 무엇을 셌는지 알리지 않는다. 모르는 표식·봇·다른 출처·미리 받기·운영자(관리자 세션)는 세지 않는다.
// 응답은 기다리지 않고(ctx.waitUntil) DB 실패는 로그 한 줄로 끝낸다. POST 밖은 다루지 않는다(라우터의 다음 경로).
function inviteClickResponseV229192(request, env, url, ctx) {
  if (String(url?.pathname || "") !== INVITE_CLICK_PATH_V229192 || String(request?.method || "").toUpperCase() !== "POST") return null;
  const mark = String(url.searchParams.get("at") || "");
  if (inviteClickMarksV229192().includes(mark) && supportBeaconCountableV22997(request)) {
    const task = (async () => {
      if (await verifyAdminSession(request, env)) return; // 확인하지 못하면(던지면) 세지 않는다 — 운영자가 누른 것이 섞이지 않게
      await bumpInviteClicksV229192(env, mark);
    })().catch((error) => {
      console.warn(JSON.stringify({ level: "warn", event: "invite_clicks_failed", mark, error: String(error?.message || error).slice(0, 120) }));
    });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(task);
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
}

// 초대 단추가 있는 공개 화면(200)에만 신호 스크립트를 붙인다(content-pages.js handlePublicContentPage).
// 본문(main) 안의 끝에 둔다 — 사업자 바닥글은 문서 끝의 </main></body></html> 을 찾아 그 안에 들어가므로(web/html-postprocess.js attachBusinessInfoFooter), 그 사이에 무엇을 끼우면 바닥글이 본문 폭 밖으로 나간다.
function withInviteClickScriptV229192(html) {
  const text = String(html || ""), end = "</main></body></html>";
  return text.includes(end) ? text.replace(end, () => `${INVITE_CLICK_SCRIPT_V229192}${end}`) : text;
}
// @build:exports-start
export { inviteClickResponseV229192, withInviteClickScriptV229192 };
// @build:exports-end
