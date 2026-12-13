// V22.9.168 (12-12 AGY 점검 H-1): 관리자 쿠키는 서명을 먼저 맞춰 보고, 서명이 맞을 때만 관리자 보안 줄(accountbook_admin_security)을 읽는다.
// 예전에는 서명 전에 그 줄을 읽어, 꼴만 맞춘 가짜 쿠키로도 요청마다 DB 읽기가 생겼다. 맞는 쿠키의 결과·읽기 수는 예전과 같아야 한다.
import assert from "node:assert/strict";
import { app, BASE, ctx, fixture, intercept } from "./lib-audit-v22934.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };

async function adminCookie(fx) {
  fx.env.ADMIN_PASSWORD = "qa-admin-168";
  fx.env.ADMIN_SESSION_SECRET = "qa-admin-session-168";
  const body = new URLSearchParams({ password: fx.env.ADMIN_PASSWORD });
  const res = await app.fetch(new Request(BASE + "/login", { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded", accept: "text/html" }, body }), fx.env, ctx);
  const cookie = (res.headers.getSetCookie?.() || []).join(";").match(/ab_admin=[^;]+/)?.[0] || "";
  ok(cookie, "관리자 로그인이 ab_admin 쿠키를 준다");
  return cookie;
}

async function securityReads(fx, cookie, path = "/kakao-login-check") {
  let reads = 0;
  const restore = intercept(({ url }) => {
    if (url.pathname.endsWith("/accountbook_admin_security")) reads += 1;
    return null;
  });
  try {
    const res = await app.fetch(new Request(BASE + path, { headers: { cookie } }), fx.env, ctx);
    return { reads, status: res.status, location: res.headers.get("location") || "" };
  } finally {
    restore();
  }
}

await fixture(async (fx) => {
  // V22.9.168 검토 R1-16: 기본 픽스처에는 관리자 보안 줄이 없다(코드는 없으면 세션 번호 1 로 본다). 번호 올림을 실제로 시험하려고 줄을 넣는다.
  if (!Array.isArray(fx.db.accountbook_admin_security) || !fx.db.accountbook_admin_security.length) {
    fx.db.accountbook_admin_security = [{ singleton: true, password_version: 1, session_version: 1 }];
  }
  const row = fx.db.accountbook_admin_security[0];
  const real = await adminCookie(fx);
  const value = real.slice("ab_admin=".length);
  const dot = value.lastIndexOf(".");
  const data = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  const plain = decodeURIComponent(data).split("|"); // Set-Cookie 값은 ‘|’ 가 %7C 로 적힌다

  // 맞는 쿠키: 관리자만 여는 진단 화면이 열리고, 보안 줄을 읽는다(세션 번호 대조).
  const good = await securityReads(fx, real);
  eq(good.status, 200, "맞는 관리자 쿠키는 진단 화면을 연다");
  eq(good.reads, 1, "맞는 쿠키는 세션 번호를 DB 와 한 번 견준다");

  // 꼴은 맞고 서명만 틀린 쿠키: 관리자가 아니고, 보안 줄을 한 번도 읽지 않는다.
  const flipped = signature.slice(0, -1) + (signature.endsWith("0") ? "1" : "0");
  for (const forged of [`ab_admin=${data}.${flipped}`, `ab_admin=${data}.${"0".repeat(signature.length)}`, `ab_admin=${data}.x`]) {
    const bad = await securityReads(fx, forged);
    eq(bad.reads, 0, `서명이 틀린 쿠키는 DB 를 읽지 않는다 (${forged.slice(-6)})`);
    ok(bad.status >= 300 && bad.status < 400, "서명이 틀린 쿠키는 관리자 화면 대신 다른 곳으로 보낸다");
  }

  // 서명은 맞지만 세션 번호가 지난 쿠키(다른 곳에서 모두 로그아웃한 뒤): 예전처럼 막히고, 보안 줄은 읽는다.
  const before = row.session_version;
  eq(Number(plain[1]), Number(before), "쿠키의 세션 번호 = 보안 줄의 세션 번호");
  row.session_version = Number(before || 1) + 1;
  const stale = await securityReads(fx, real);
  ok(stale.status >= 300 && stale.status < 400, "세션 번호가 지난 쿠키는 막힌다");
  eq(stale.reads, 1, "세션 번호가 지난 쿠키는 DB 와 한 번 견준 뒤 막힌다");
  row.session_version = before;
  const again = await securityReads(fx, real);
  eq(again.status, 200, "세션 번호를 되돌리면 같은 쿠키가 다시 열린다");

  // V22.9.168 검토 R1-16: 만료는 맞게 발급한 쿠키 그대로(서명이 맞는 채) 시계만 만료 뒤로 옮겨 본다 — 만료 판정을 지우면 이 줄이 떨어진다.
  const exp = Number(plain[0]);
  ok(Number.isFinite(exp) && exp > Math.floor(Date.now() / 1000), "발급한 쿠키의 만료 시각은 앞날이다");
  const realNow = Date.now;
  Date.now = () => (exp + 60) * 1000;
  let late;
  try { late = await securityReads(fx, real); } finally { Date.now = realNow; }
  ok(late.status >= 300 && late.status < 400, "만료 시각이 지난 쿠키(서명은 맞음)는 막힌다");
  eq(late.reads, 0, "만료 시각이 지난 쿠키는 DB 를 읽지 않는다");

  // 지난 시각을 손으로 적은 쿠키(서명은 다른 값의 것)·꼴이 틀린 쿠키는 예전부터 DB 를 읽지 않았다(그대로).
  const expired = await securityReads(fx, `ab_admin=1|1.${signature}`);
  eq(expired.reads, 0, "지난 시각을 적은 쿠키는 DB 를 읽지 않는다");
  const shapeless = await securityReads(fx, "ab_admin=abc");
  eq(shapeless.reads, 0, "꼴이 틀린 쿠키는 DB 를 읽지 않는다");
});

console.log(`validate-v229168-admin-session-order: ${checks} checks passed`);
