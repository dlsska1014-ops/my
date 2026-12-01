// V22.9.150 홈 개편의 브라우저 스크립트(1년 캐시 자산 /assets/home-v229150.js — 바이트를 바꾸면 주소 판 번호와 해시를 함께 바꾼다).
// 화면은 서버가 완성해 보낸다. 이 스크립트가 없으면 그림을 짚어 보는 것·‘새로’ 표·요약 복사만 없다(움직임은 CSS 만으로 돈다).
// - 흐름 그래프 짚기: 손가락·마우스로 그날 값(쓴 돈·이대로면·고르게 쓸 때·지난달)을 본다. 이 스크립트가 그래프를 슬라이더(role=slider,
//   값 = 날)로 바꾸고 ←·→·Home·End·Esc 를 받는다 — 읽기 프로그램은 날마다 바뀌는 aria-valuetext 를 읽는다(처음 값 글 = 서버의 요약 문장).
//   짚을 수 있는 끝 = 이대로면 선이나 고르게 쓸 때 선(예산)이 있으면 말일, 없으면 그려진 선(이번 달·지난달) 중 긴 쪽(V150 Codex 16·재검토 16).
//   오늘처럼 실선과 점선이 함께 있는 날은 둘 다 말한다. 스크립트가 없으면 그래프는 요약 문장 하나를 가진 그림(role=img)이다.
//   글은 늘 단위를 붙인 꼴이라 금액 가리기(관찰자)가 새 글자도 싼다. 대략 금액은 서버의 approxWon 과 같은 꼴.
// - 금액 가리기: 관찰자는 글자 마디만 싸므로, 읽기 프로그램용 이름(aria-label·aria-valuetext)의 금액은 여기서 ‘금액 가림’ 으로 바꾼다
//   (처음 열 때·눈 단추·다른 탭에서 바꿀 때 — html 의 data-ab-hide-amounts 를 지켜본다). 공통 스크립트가 최근 내역 행의 이름을 이 스크립트
//   뒤에 만들기도 해서, 홈 안에서 이름이 새로 생기거나 바뀌면 그때마다 다시 싼다(V150 Codex 재검토 7).
// - 새로: 이 기기에서 지난번 홈을 본 뒤 저장된 기록(행의 data-c, 저장 시각 밀리초)에 ‘새로’ 표. 기준은 서버가 보낸 ‘이 응답에 든 기록 중
//   가장 늦은 저장 시각’(data-hv2-seen)이라 기기 시계와 상관없다. 처음 여는 기기는 표를 달지 않고 기준만 적는다(기록이 없는 가계부면 0 —
//   다음에 들어온 첫 기록이 ‘새로’). 기준은 뒤로 가지 않는다 — 적기 바로 전에 다시 읽어 더 큰 값만 적는다(다른 탭이 그사이 더 늦은 기준을
//   적었으면 그대로 — 재검토 14). 미리 그려 둔 화면(prerender)은 실제로 보일 때 센다. 기준 시각은 가계부마다 localStorage 한 칸(이 기기에만 —
//   기록 내용은 담지 않는다).
// - 지난주 한 장의 ‘요약 복사’: 클립보드를 쓸 수 있을 때만 단추를 보인다.
function homeV2ClientMainV229150() {
  "use strict";
  var root = document.querySelector(".hv2");
  if (!root) return;
  var html = document.documentElement;
  // 부호 뒤 띄어쓰기만 금액에 넣는다 — 금액 앞 띄어쓰기는 남긴다(‘14일 금액 가림’ 이 ‘14일금액 가림’ 으로 붙지 않게).
  var MONEY = /(?:약\s*)?(?:[+−-]\s*)?\d[\d,]*(?:\.\d+)?(?:\s*(?:억|천|만)\s*\d[\d,]*(?:\.\d+)?)*\s*(?:(?:억|천|만)*\s*원|(?:억|천|만)+(?!\s*(?:원|명|건|개|회|일|개월|년|%)))|100원 미만/g;
  function veil(text) { return html.hasAttribute("data-ab-hide-amounts") ? String(text).replace(MONEY, "금액 가림") : String(text); }
  function won(n) { return Math.round(n).toLocaleString("ko-KR") + "원"; }
  function approx(n) {
    var v = Math.abs(Number(n) || 0), h = Math.round(v / 100) * 100;
    if (h < 100000) return v && !h ? "100원 미만" : "약 " + h.toLocaleString("ko-KR") + "원";
    var man = Math.round(v / 10000);
    if (man < 10000) return "약 " + man.toLocaleString("ko-KR") + "만 원";
    var rest = man % 10000;
    return "약 " + Math.floor(man / 10000).toLocaleString("ko-KR") + "억" + (rest ? " " + rest.toLocaleString("ko-KR") + "만" : "") + " 원";
  }
  function nums(text) { return text ? String(text).split(",").map(Number) : []; }
  var refresh = [];
  Array.prototype.forEach.call(root.querySelectorAll(".hv2Chart"), function (fig) {
    var plot = fig.querySelector(".hv2Plot");
    if (!plot) return;
    var d = fig.dataset;
    var days = Number(d.days) || 0;
    var today = Number(d.today) || 0;
    var total = Number(d.total) || 0;
    var vmin = Number(d.min) || 0;
    var span = Number(d.span) || 1;
    var s = nums(d.s), p = nums(d.p), f = nums(d.f);
    var current = !fig.classList.contains("is-past");
    if (!days || !s.length) return;
    function part(tag, cls) { var n = document.createElement(tag); n.className = cls; n.setAttribute("aria-hidden", "true"); plot.appendChild(n); return n; }
    var guide = part("i", "hv2Guide"), mark = part("i", "hv2Mark"), tip = part("span", "hv2Tip");
    tip.innerHTML = "<b></b><small></small>";
    var last = f.length || total ? days : Math.max(s.length, p.length);
    var summary = plot.getAttribute("aria-label") || "";
    var cur = 0, timer = 0;
    // 짚기를 놓으면(Esc·초점 이탈·손을 뗌) 고른 날도 처음(오늘)으로 — 다음 ←·→ 는 오늘에서 움직인다(V150 Codex 17).
    function rest() { cur = 0; plot.setAttribute("aria-valuenow", String(today || last)); plot.setAttribute("aria-valuetext", veil(summary)); }
    plot.setAttribute("role", "slider");
    plot.setAttribute("aria-label", (d.m || "") + " 지출 흐름");
    plot.setAttribute("aria-valuemin", "1");
    plot.setAttribute("aria-valuemax", String(last));
    plot.tabIndex = 0;
    rest();
    function y(v) { return 100 - ((v - vmin) / span) * 92; }
    function show(day) { clearTimeout(timer); draw(day); }
    function draw(day) {
      day = Math.max(1, Math.min(last, Math.round(day)));
      cur = day;
      var w = plot.clientWidth;
      var x = (day / days) * w;
      var actual = day <= s.length ? s[day - 1] : null;
      var ahead = f.length && day >= today && day - today < f.length ? f[day - today] : null;
      var even = total ? (total * day) / days : null;
      var prevVal = p.length ? p[Math.min(day, p.length) - 1] : null;
      var lines = [];
      if (actual != null) lines.push(actual < 0 ? "돌아온 돈 " + won(-actual) : "쓴 돈 " + won(actual));
      if (ahead != null && ahead !== actual) lines.push("이대로면 " + (ahead < 0 ? "돌아온 돈 " + approx(-ahead) : approx(ahead)));
      if (even != null) lines.push("고르게 쓸 때 " + won(even));
      if (p.length) { var pv = day > p.length ? p[p.length - 1] : p[day - 1]; lines.push((d.pm || "지난달") + (day > p.length ? " 말일까지 " : " ") + (pv < 0 ? "돌아온 돈 " + won(-pv) : won(pv))); }
      // 점: 실선 → 이대로면 → 지난달 → 고르게 쓸 때(예산선만 이어지는 날 — 재검토 16).
      var val = actual != null ? actual : ahead != null ? ahead : prevVal != null ? prevVal : even;
      guide.style.left = x + "px";
      mark.style.left = x + "px";
      mark.style.top = (val == null ? 0 : y(val)) + "%";
      mark.style.visibility = val == null ? "hidden" : "";
      var head = (d.m || "") + " " + day + "일" + (current && day === today ? "(오늘)" : "");
      tip.firstChild.textContent = head + (lines.length ? " · " + lines[0] : "");
      tip.lastChild.textContent = lines.length > 1 ? " " + lines.slice(1).join(" · ") : "";
      tip.lastChild.style.display = lines.length > 1 ? "" : "none";
      plot.setAttribute("aria-valuenow", String(day));
      plot.setAttribute("aria-valuetext", veil([head].concat(lines).join(", ")));
      var tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(w - tw, x - tw / 2)) + "px";
      plot.classList.add("is-scrub");
    }
    function hide() { clearTimeout(timer); plot.classList.remove("is-scrub"); rest(); }
    // 금액 가리기가 바뀌면 글만 다시 쓴다 — 손을 뗀 뒤 처음으로 돌아가는 시계는 그대로 둔다(V150 Codex 재검토 17).
    refresh.push(function () { if (cur) draw(cur); else rest(); });
    function dayAt(clientX) { var r = plot.getBoundingClientRect(); return r.width ? ((clientX - r.left) / r.width) * days : today; }
    plot.addEventListener("pointerdown", function (e) { show(dayAt(e.clientX)); });
    plot.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.buttons) show(dayAt(e.clientX)); });
    plot.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") hide(); });
    plot.addEventListener("pointercancel", hide);
    plot.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") { clearTimeout(timer); timer = setTimeout(hide, 2200); } });
    plot.addEventListener("keydown", function (e) {
      var k = e.key;
      if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); show((cur || today || 1) + (k === "ArrowLeft" ? -1 : 1)); }
      else if (k === "Home") { e.preventDefault(); show(1); }
      else if (k === "End") { e.preventDefault(); show(last); }
      else if (k === "Escape") hide();
    });
    plot.addEventListener("blur", hide);
  });
  // 읽기 프로그램용 이름의 금액(이번 주·지난주 막대·최근 내역 행 — 그래프는 위 슬라이더가 따로 맡는다).
  // orig = 화면 코드가 단 이름(가리지 않은 글), mine = 이 스크립트가 마지막으로 단 이름(제 손으로 바꾼 것을 다시 받지 않게).
  var orig = new Map(), mine = new Map();
  function cover(el) {
    var want = veil(orig.get(el));
    if (el.getAttribute("aria-label") !== want) { mine.set(el, want); el.setAttribute("aria-label", want); }
  }
  function take(el) {
    if (!el || el.nodeType !== 1 || !el.hasAttribute("aria-label") || el.classList.contains("hv2Plot")) return;
    var now = el.getAttribute("aria-label");
    if (mine.get(el) === now) return;
    orig.set(el, now);
    cover(el);
  }
  Array.prototype.forEach.call(root.querySelectorAll("[aria-label]"), take);
  function relabel() {
    orig.forEach(function (_, el) { cover(el); });
    refresh.forEach(function (fn) { fn(); });
  }
  if (typeof MutationObserver === "function") {
    new MutationObserver(relabel).observe(html, { attributes: true, attributeFilter: ["data-ab-hide-amounts"] });
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        if (r.type === "attributes") { take(r.target); return; }
        Array.prototype.forEach.call(r.addedNodes, function (n) {
          if (!n || n.nodeType !== 1) return;
          take(n);
          Array.prototype.forEach.call(n.querySelectorAll("[aria-label]"), take);
        });
      });
    }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label"] });
  }
  // 새로: 지난번 본 기록 뒤에 저장된 기록.
  function markNew() {
    var key = "hv2.seenMs." + (root.getAttribute("data-hv2-hh") || "");
    var latest = Number(root.getAttribute("data-hv2-seen")) || 0;
    var store, saved;
    try { store = window.localStorage; saved = store.getItem(key); } catch (_) { return; }
    if (saved != null) {
      var seen = Number(saved) || 0;
      Array.prototype.forEach.call(root.querySelectorAll("#feed article.v8-tx[data-c]"), function (row) {
        if ((Number(row.getAttribute("data-c")) || 0) <= seen) return;
        row.classList.add("is-new");
        var title = row.querySelector(".v8-tx-main b");
        if (title && !title.querySelector(".hv2New")) {
          var tag = document.createElement("em");
          tag.className = "hv2New";
          tag.innerHTML = '<i class="srOnly"> · </i>새로';
          title.appendChild(tag);
        }
      });
    }
    try {
      var now = store.getItem(key);
      if (now == null || latest > (Number(now) || 0)) store.setItem(key, String(latest));
    } catch (_) { /* 저장을 못 하면 다음에도 같은 기준 */ }
  }
  if (document.prerendering) document.addEventListener("prerenderingchange", markNew, { once: true });
  else markNew();
  // 요약 복사.
  Array.prototype.forEach.call(root.querySelectorAll("button[data-hv2-copy]"), function (button) {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") return;
    button.hidden = false;
    button.addEventListener("click", function () {
      navigator.clipboard.writeText(button.getAttribute("data-hv2-copy") || "").then(function () {
        button.textContent = "복사했어요";
        setTimeout(function () { button.textContent = "요약 복사"; }, 2000);
      }, function () { button.textContent = "복사하지 못했어요"; });
    });
  });
}

function homeV2JsAssetV229150() {
  return `(${homeV2ClientMainV229150.toString()})();\n`;
}

// @build:exports-start
export { homeV2JsAssetV229150 };
// @build:exports-end
