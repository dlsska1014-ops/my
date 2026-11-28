import { MONITOR_VERSION, PRICING_VERIFIED_AT, DAY, numberOrNull, quotaStatus, monthlyForecast, growthDaysToLimit, freshState, cpuPercent, percentiles, percentileIndex, sanitizeTelemetry, ROUNDTRIP_ALERT_FAILURES, roundtripRecord, roundtripView, USAGE_KEEP_MONTHS, kstMonth, monthShift, usageDue, sanitizeUsage, usageView, HOUR, HOURLY_FIELDS, LATENCY_EDGES, HOURLY_KEEP_DAYS, HOURLY_VIEW_DAYS, HOURLY_BACKFILL_DAYS, HOURLY_PER_RUN, counterHour, counterEnd, cloudflareCounterRows, d1CounterRows, databaseHour, uptimeHour, telemetryAggregateHour, hourlyRow, failedSample } from "./model.mjs";
import { dashboardHtml } from "./dashboard.mjs";

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" };
const json = (data,status=200) => new Response(JSON.stringify(data), { status, headers: { ...HEADERS, "content-type": "application/json; charset=utf-8" } });
const html = body => new Response(body, { headers: { ...HEADERS, "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" } });

async function digest(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)));
}
async function equal(a,b) {
  const [x,y] = await Promise.all([digest(String(a)),digest(String(b))]);
  let diff = 0;
  for(let i=0;i<x.length;i++) diff |= x[i]^y[i];
  return diff === 0;
}
export async function bearerAllowed(request,env) {
  return Boolean(env.OPS_MONITOR_TOKEN) && equal(request.headers.get("authorization") || "",`Bearer ${env.OPS_MONITOR_TOKEN}`);
}
async function sign(data,secret) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(data)))].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function cookieAllowed(request,env) {
  if (!env.OPS_MONITOR_TOKEN) return false;
  const raw=(request.headers.get("cookie")||"").match(/(?:^|;\s*)__Host-ab_monitor=([^;]+)/)?.[1] || "";
  const [data,sig]=raw.split(".");
  const exp=Number(data?.split("-")[0]);
  if (!sig || !Number.isFinite(exp) || exp<Date.now() || exp>Date.now()+8*DAY || raw.length>220) return false;
  return equal(sig,await sign(data,env.OPS_MONITOR_TOKEN));
}
async function readBounded(response,max=262144) {
  const reader=response.body?.getReader();
  if(!reader) return "";
  const chunks=[];
  let bytes=0;
  try {
    while(true) {
      const part=await reader.read();
      if(part.done) break;
      bytes+=part.value.byteLength;
      if(bytes>max) throw new Error("payload_too_large");
      chunks.push(part.value);
    }
  } catch(e) { await reader.cancel().catch(()=>{}); throw e; }
  const all=new Uint8Array(bytes);
  let offset=0;
  for(const part of chunks){all.set(part,offset);offset+=part.length;}
  return new TextDecoder().decode(all);
}
async function requestJson(request,max=16384) { return JSON.parse(await readBounded(request,max)); }
// 1.1.1: Cloudflare Email Service 는 오류를 `code`(E_SENDER_NOT_VERIFIED 등)로 던진다. 그 코드가 있으면 그대로 쓴다.
const failureCode = error => (/^E_[A-Z_]+$/.exec(String(error?.code||""))?.[0]) || /E_[A-Z_]+|not_connected|unauthorized|forbidden|timeout|payload_too_large|invalid_|truncated|graphql|unsupported|empty|delivery_failed|metrics_unavailable|http_\d+/.exec(String(error?.message||error))?.[0] || "collection_failed";

export async function writeCollector(env,name,task,now) {
  const at=now.toISOString();
  try {
    const value=await task();
    const encoded=JSON.stringify(value);
    const bucket=new Date(Math.floor(now.getTime()/300000)*300000).toISOString();
    await env.MONITOR_DB.batch([
      env.MONITOR_DB.prepare("INSERT INTO collector_state(name,last_attempt_at,last_success_at,status,error_code,payload) VALUES(?,?,?,'ok',NULL,?) ON CONFLICT(name) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,last_success_at=excluded.last_success_at,status='ok',error_code=NULL,payload=excluded.payload").bind(name,at,at,encoded),
      env.MONITOR_DB.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES(?,?,?,?) ON CONFLICT(source,bucket) DO UPDATE SET collected_at=excluded.collected_at,payload=excluded.payload").bind(name,bucket,at,encoded)
    ]);
  } catch(error) {
    // 1.1.1: 발송 실패는 채널별 원인(`delivery_failed email:E_SENDER_NOT_VERIFIED webhook:http_500`)을 error_code 에 그대로 남겨
    // 화면의 "확인되지 않은 항목"에 보이게 하고, 모든 수집 실패를 Workers Logs 에도 적는다(예전에는 코드만 남아 원인을 알 수 없었다).
    const message=String(error?.message||error).replace(/\s+/g," ").trim();
    const code=name==="token" ? (/^(?:token_(?:user|account)_(?:transport|http_\d{3}(?:_api_\d+(?:_\d+){0,3})?(?:_unsupported)?))(?:;token_account_(?:transport|http_\d{3}(?:_api_\d+(?:_\d+){0,3})?(?:_unsupported)?))?$/.test(message) ? message : failureCode(error)) : name==="alerts"&&/^delivery_(?:failed|unrecorded)\b/.test(message)?message.slice(0,160):failureCode(error);
    console.error(`monitor collector ${name} failed: ${code}${name==="token"||code===message?"":` — ${message.slice(0,200)}`}`);
    // 1.8.0(V22.9.126): 실패 기록 쓰기마저 실패해도 던지지 않는다. 던지면 collect 가 멈춰 그 실행의 경고 발송·이용 현황이 빠졌다.
    try { await env.MONITOR_DB.prepare("INSERT INTO collector_state(name,last_attempt_at,status,error_code) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,status=excluded.status,error_code=excluded.error_code").bind(name,at,code==="not_connected"?"not_connected":"error",code).run(); }
    catch(writeError) { console.error(`monitor collector ${name} state write failed: ${failureCode(writeError)}`); }
  }
}

async function fetchJson(url,init={}) {
  const response=await fetch(url,{...init,signal:AbortSignal.timeout(8000)});
  if(!response.ok) throw new Error(`http_${response.status}`);
  return JSON.parse(await readBounded(response));
}

export async function collectCloudflare(env,now) {
  if(!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) throw new Error("not_connected");
  const until=new Date(now.getTime()-5*60000);
  const start=new Date(until);start.setUTCHours(0,0,0,0);
  const account=JSON.stringify(env.CF_ACCOUNT_ID);
  const queryRange=(alias,from,to,script="")=>`${alias}: workersInvocationsAdaptive(limit:100,filter:{datetime_geq:${JSON.stringify(from.toISOString())},datetime_lt:${JSON.stringify(to.toISOString())}${script?`,scriptName:${JSON.stringify(script)}`:""}}){sum{requests errors subrequests cpuTimeUs} dimensions{status}}`;
  const query=`query{viewer{accounts(filter:{accountTag:${account}}){${queryRange("today",start,until)} ${queryRange("hour",new Date(until.getTime()-3600000),until)} ${queryRange("app",start,until,env.APP_WORKER_NAME)}}}}`;
  const send=q=>fetchJson("https://api.cloudflare.com/client/v4/graphql",{method:"POST",headers:{authorization:`Bearer ${env.CF_ANALYTICS_TOKEN}`,"content-type":"application/json"},body:JSON.stringify({query:q})});
  let body=await send(query);
  if(body.errors?.some(e=>String(e.message||"").includes("cpuTimeUs"))) body=await send(query.replaceAll(" cpuTimeUs",""));
  if(body.errors?.length) throw new Error("graphql_error");
  const data=body.data?.viewer?.accounts?.[0];
  if(!data) throw new Error("empty_result");
  const totals=rows=>{
    if(!Array.isArray(rows)) throw new Error("unsupported_fields");
    if(rows.length>=100) throw new Error("truncated_result");
    if(!rows.length) return {requests:null,errors:null,subrequests:null,cpu_ms:null,cpu_limit_errors:null,resource_limit_errors:null,observed:false};
    const result=rows.reduce((out,row)=>{
      for(const key of ["requests","errors","subrequests"]){const value=numberOrNull(row.sum?.[key]);if(value===null)throw new Error("unsupported_fields");out[key]+=value;}
      return out;
    },{requests:0,errors:0,subrequests:0});
    result.cpu_ms=rows.every(row=>numberOrNull(row.sum?.cpuTimeUs)!==null)?rows.reduce((n,row)=>n+row.sum.cpuTimeUs,0)/1000:null;
    result.cpu_limit_errors=rows.filter(row=>row.dimensions?.status==="exceededCpu").reduce((n,row)=>n+row.sum.requests,0);
    result.resource_limit_errors=rows.filter(row=>row.dimensions?.status==="exceededResources").reduce((n,row)=>n+row.sum.requests,0);
    result.observed=true;
    return result;
  };
  return { today:totals(data.today),hour:totals(data.hour),app:totals(data.app),period_start:start.toISOString(),period_end:until.toISOString(),scope:"account",includes_monitor:true,sampled:true };
}

async function collectD1(env,now) {
  if(!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) throw new Error("not_connected");
  const day=JSON.stringify(now.toISOString().slice(0,10));
  const query=`query{viewer{accounts(filter:{accountTag:${JSON.stringify(env.CF_ACCOUNT_ID)}}){usage:d1AnalyticsAdaptiveGroups(limit:1,filter:{date_geq:${day},date_leq:${day}}){sum{rowsRead rowsWritten}} storage:d1StorageAdaptiveGroups(limit:100,filter:{date_geq:${day},date_leq:${day}}){dimensions{databaseId} max{databaseSizeBytes}}}}}`;
  const body=await fetchJson("https://api.cloudflare.com/client/v4/graphql",{method:"POST",headers:{authorization:`Bearer ${env.CF_ANALYTICS_TOKEN}`,"content-type":"application/json"},body:JSON.stringify({query})});
  if(body.errors?.length) throw new Error("graphql_error");
  const data=body.data?.viewer?.accounts?.[0];
  // 1.5.0(V22.9.94 C-6): 그날 행이 아직 없는 빈 배열(UTC 하루 첫 몇 분·집계 지연)은 실패가 아니라 데이터 대기다. 예전에는 빈 배열도
  // empty_result 로 던져 아래 0 처리에 닿지 못했다(수집 실패 · D1 세 칸 확인 불가). 빈 사용량은 읽기·쓰기 0, 빈 저장 용량은 null(확인 불가)로
  // 두고 대기 표시를 남긴다. 계정이 없거나 칸이 배열이 아닌 것·숫자가 아닌 값만 실패다.
  if(!data||!Array.isArray(data.usage)||!Array.isArray(data.storage)) throw new Error("empty_result");
  if(data.storage.length>=100) throw new Error("truncated_result");
  const usagePending=!data.usage.length, storagePending=!data.storage.length;
  const rowsRead=usagePending?0:numberOrNull(data.usage[0]?.sum?.rowsRead);
  const rowsWritten=usagePending?0:numberOrNull(data.usage[0]?.sum?.rowsWritten);
  if(rowsRead===null||rowsWritten===null) throw new Error("unsupported_fields");
  const sizes=data.storage.map(row=>numberOrNull(row?.max?.databaseSizeBytes));
  if(sizes.some(size=>size===null)) throw new Error("unsupported_fields");
  return {rows_read:rowsRead,rows_written:rowsWritten,storage_bytes:storagePending?null:sizes.reduce((a,b)=>a+b,0),day:now.toISOString().slice(0,10),scope:"account",storage_measure:"sum_of_daily_database_maxima",sampled:true,...(usagePending?{usage_pending:true}:{}),...(storagePending?{storage_pending:true}:{})};
}

// 1.7.0(V22.9.102, Codex 검토 2026-11-05: Supabase API 요청의 대부분이 5분마다 도는 /ready 였다 — 앱 /ready 는 표 13개·RPC 18개를 매번 묻는다):
// /ready 는 30분에 한 번만 묻고 그 사이 실행은 마지막 정상 답을 그대로 적는다(reused:true, probed_at 은 실제로 물은 시각). 실패한 답은 재사용하지 않고,
// 마지막 실패(ready_failed_at)에서 1시간이 지나기 전까지는 예전처럼 5분마다 묻는다 — 깜빡임 판정(G-3)과 해소 판정(정상 3번 연속)이 실제로 물은 답으로만
// 서게 하려고. /health 는 예전처럼 5분마다 묻는다. 조용한 동안 생긴 /ready 실패는 다음 30분 확인에서 보인다(최대 30분 늦게).
const READY_REUSE_MS=27.5*60000;
const READY_PROBE_AFTER_FAILURE_MS=60*60000;
async function previousReadyState(env,now) {
  const none={check:null,failedAt:null};
  try {
    const row=await env.MONITOR_DB.prepare("SELECT payload FROM collector_state WHERE name='uptime' AND status='ok'").first();
    if(!row?.payload) return none;
    const payload=JSON.parse(row.payload)||{};
    const failedAt=typeof payload.ready_failed_at==="string"&&Number.isFinite(Date.parse(payload.ready_failed_at))?payload.ready_failed_at:null;
    const check=(payload.checks||[]).find(c=>c&&c.path==="/ready");
    if(!check||check.ok!==true||typeof check.probed_at!=="string") return {check:null,failedAt};
    const age=now.getTime()-Date.parse(check.probed_at);
    if(!(age>=0&&age<READY_REUSE_MS)) return {check:null,failedAt};
    if(failedAt&&!(now.getTime()-Date.parse(failedAt)>=READY_PROBE_AFTER_FAILURE_MS)) return {check:null,failedAt};
    return {check:{...check,reused:true},failedAt};
  } catch(_) { return none; }
}

export async function collectUptime(env,now) {
  const origin=new URL(env.APP_ORIGIN);
  if(origin.protocol!=="https:") throw new Error("invalid_origin");
  const previous=env.MONITOR_DB?await previousReadyState(env,now):{check:null,failedAt:null};
  const reused=previous.check;
  const probedAt=now.toISOString();
  const checks=await Promise.all((reused?["/health"]:["/health","/ready"]).map(async path=>{
    const start=Date.now();
    try {
      const response=await fetch(origin.origin+path,{signal:AbortSignal.timeout(7000),redirect:"manual"});
      if(!response.ok) return {path,status:response.status,duration_ms:Date.now()-start,ok:false,error_code:`http_${response.status}`,probed_at:probedAt};
      const body=JSON.parse(await readBounded(response,32768));
      return {path,status:response.status,duration_ms:Date.now()-start,ok:response.ok&&(path==="/ready"?body.ready===true:body.alive===true),version:typeof body.version==="string"?body.version.slice(0,60):null,probed_at:probedAt};
    } catch(error) {return {path,status:null,duration_ms:Date.now()-start,ok:false,error_code:failureCode(error),probed_at:probedAt};}
  }));
  if(reused) checks.push(reused);
  const ready=checks.find(c=>c.path==="/ready");
  const readyFailedAt=ready&&ready.ok!==true&&!ready.reused?probedAt:previous.failedAt;
  return { checks, checked_at:now.toISOString(), same_provider:true, ready_reused:!!reused, ready_failed_at:readyFailedAt };
}

// 1.3.0(V79:T-43): DB 수집 요청에 왕복 확인 id 를 x-ab-monitor-roundtrip 머리로 싣는다. V22.9.81 앱은 그 id 로 사용자 요청 표본과 같은
// 전송(OPS_MONITOR → /internal/telemetry)을 한 번 하고 결과를 답의 roundtrip 에 붙인다. 옛 앱은 머리를 모른 채 예전 답을 낸다.
// DB 지표가 실패(503)해도 답에 roundtrip 이 있으면 쓴다. probe 에는 받은 것만 적고, 판정은 recordRoundtrip 이 한다.
async function collectDatabase(env,probe={}) {
  if(!env.ACCOUNTBOOK || !env.OPS_MONITOR_TOKEN) { probe.error="not_connected"; throw new Error("not_connected"); }
  try {
    const headers={authorization:`Bearer ${env.OPS_MONITOR_TOKEN}`};
    if(probe.id) headers["x-ab-monitor-roundtrip"]=probe.id;
    const response=await env.ACCOUNTBOOK.fetch("https://accountbook.internal/internal/ops-metrics",{headers,signal:AbortSignal.timeout(10000)});
    const text=await readBounded(response,32768);
    // 1.1.0: 앱의 503 본문에는 실제 원인(not_connected·invalid_origin·metrics_unavailable 등)이 있다. 상태 코드만 던지면 그 원인이 사라진다.
    let body=null; try { body=JSON.parse(text); } catch(_) { body=null; }
    probe.http=response.status; probe.reply=body&&typeof body==="object"?body.roundtrip:undefined;
    if(!response.ok) throw new Error(body?.error_code ? `${body.error_code}` : `http_${response.status}`);
    if(!body||!body.ok) throw new Error(body?.error_code || "collection_failed");
    return body.metrics;
  } catch(error) { if(probe.http===undefined) probe.error=failureCode(error); throw error; }
}

// 1.3.0(V79:T-43): 앱의 답과 D1 로 왕복 확인을 판정한다. 확인 표본 행은 받은 것을 확인하면서 지운다(id 는 관제가 만든 값이라
// 사용자 표본과 겹치지 않고, 배포 전환 중 옛 관제가 'incident' 로 받아 둔 행도 함께 지운다). 그래서 요청 표본 통계·1.2.1 화면에 남지 않는다.
async function checkRoundtrip(env,probe) {
  if(probe.http===undefined) return {status:"unknown",error_code:probe.error||"app_unreachable"};
  if(probe.http===401) return {status:"unknown",error_code:"unauthorized"};
  const reply=probe.reply;
  if(!reply||typeof reply!=="object") return {status:"unknown",error_code:"unsupported"};
  if(reply.id!==probe.id) return {status:"unknown",error_code:"invalid_reply"};
  if(reply.result!=="sent") return {status:"failing",error_code:/^[a-z0-9_]{1,40}$/.test(String(reply.result))?reply.result:"invalid_reply"};
  const row=await env.MONITOR_DB.prepare("DELETE FROM telemetry WHERE id=? RETURNING id").bind(probe.id).first();
  return row?.id===probe.id?{status:"ok",error_code:null}:{status:"failing",error_code:"not_received"};
}
async function recordRoundtrip(env,probe,now) {
  try {
    const outcome=await checkRoundtrip(env,probe);
    const previous=await env.MONITOR_DB.prepare("SELECT value FROM settings WHERE key='roundtrip'").first();
    let stored=null; try { stored=previous?.value?JSON.parse(previous.value):null; } catch(_) { stored=null; }
    const record=roundtripRecord(stored,outcome,now.toISOString());
    await env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES('roundtrip',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(record)).run();
    if(outcome.status==="failing") console.error(`monitor roundtrip failing: ${outcome.error_code} (${record.failures} in a row)`);
  } catch(error) { console.error(`monitor roundtrip record failed: ${failureCode(error)}`); }
}

// 1.1.0: 분석 토큰의 만료일. README 4단계는 1년 만료 토큰을 권하지만 아무도 만료일을 보지 않았다.
// Keep reviewed 1.1.2 token validation and bounded, secret-free diagnostics in 1.2.0.
export function tokenVerification(result){if(!result||!["active","disabled","expired"].includes(result.status))throw new Error("unsupported_token_status");const expiry=result.expires_on;if(expiry!==void 0&&expiry!==null){const parts=typeof expiry==="string"&&/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(expiry);if(!parts)throw new Error("invalid_token_expiry");const[,year,month,day,hour,minute,second,offsetHour,offsetMinute]=parts.map((value,index)=>index===0?value:Number(value??0));const leap=year%4===0&&(year%100!==0||year%400===0);const daysInMonth=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1];if(!(day>=1&&day<=daysInMonth)||hour>23||minute>59||second>59||offsetHour>23||offsetMinute>59||!Number.isFinite(Date.parse(expiry)))throw new Error("invalid_token_expiry")}return{status:result.status,expires_on:expiry??null}}

export async function collectToken(env) {
  if (!env.CF_ANALYTICS_TOKEN) throw new Error("not_connected");
  const verify = async (scope) => {
    let response;
    // V22.9.77 N-14: Workers(workerd) 의 fetch 는 redirect 로 follow·manual 만 받고 "error" 는 TypeError 로 거절한다.
    // 1.1.2 는 "error" 를 넣어 토큰이 정상이어도 늘 token_user_transport 로 끝났다. manual 은 3xx 를 따라가지 않고
    // 그 응답을 돌려주므로 아래 !response.ok 가 token_<scope>_http_3xx 로 남긴다(토큰을 다른 주소로 보내지 않는다).
    try {
      response = await fetch(scope === "user" ? "https://api.cloudflare.com/client/v4/user/tokens/verify" : "https://api.cloudflare.com/client/v4/accounts/" + env.CF_ACCOUNT_ID + "/tokens/verify", {
        method: "GET", redirect: "manual",
        headers: { authorization: "Bearer " + env.CF_ANALYTICS_TOKEN },
        signal: AbortSignal.timeout(8000)
      });
    } catch (_) { return { http: null, error: "token_" + scope + "_transport" }; }
    let body = null, issue = null;
    try { body = JSON.parse(await readBounded(response)); } catch (_) { issue = "invalid_body"; }
    const codes = Array.isArray(body?.errors) ? body.errors.map(e => e?.code).filter(c => Number.isSafeInteger(c) && c >= 0).slice(0, 4) : [];
    const safe = "token_" + scope + "_http_" + response.status + (codes.length ? "_api_" + codes.join("_") : "");
    if (!response.ok) return { http: response.status, error: safe };
    if (issue || body?.success !== true) return { http: response.status, error: safe + "_unsupported" };
    try { return { http: response.status, value: { ...tokenVerification(body.result), scope } }; }
    catch (_) { return { http: response.status, error: safe + "_unsupported" }; }
  };
  const user = await verify("user");
  if (user.value) return user.value;
  // User endpoint transport failures also get one bounded account-scoped probe.
  if ((user.http === null || [401, 403].includes(user.http)) && /^[a-fA-F0-9]{32}$/.test(env.CF_ACCOUNT_ID || "")) {
    const account = await verify("account");
    if (account.value) return account.value;
    throw new Error(user.error + ";" + account.error);
  }
  throw new Error(user.error);
}

async function collectSupabasePlan(env) {
  if(!env.SUPABASE_MANAGEMENT_TOKEN) throw new Error("not_connected");
  const data=await fetchJson(`https://api.supabase.com/v1/organizations/${encodeURIComponent(env.SUPABASE_ORG_ID)}`,{headers:{authorization:`Bearer ${env.SUPABASE_MANAGEMENT_TOKEN}`}});
  if(!["free","pro","team","enterprise","platform"].includes(data.plan)) throw new Error("unsupported_plan");
  return {plan:data.plan,scope:"organization"};
}

// ── 1.4.0(V22.9.82) 이용 현황 수집 ─────────────────────────────────────────────
// 직전 시도 뒤 55분이 지난 5분 예약 실행에서만 앱(ACCOUNTBOOK → /internal/ops-usage)에 묻는다. 예약 실행의 다른 수집과 알림 발송이 끝난 뒤
// 돌아 그 시간·순서를 바꾸지 않는다. D1 문장은 실행마다 1개(settings 'usage' 읽기), 묻는 실행에서 2개(달 행·상태 쓰기, 실패면 상태 1개)가 더해진다.
// 상태는 collector_state 가 아니라 settings 의 'usage' 한 행이다: 관제를 1.3.0·1.2.1 로 되돌려도 수집 상태 표·확인되지 않은 항목에
// 모르는 수집기가 남지 않는다(1.3.0 왕복 확인 'roundtrip' 과 같은 방식). 값은 samples(source 'usage', bucket = 한국 시간 달)에 덮어써
// 지난달 행은 그 달 마지막 값을 지닌다. 경고·전체 상태·용량 카드의 확인 불가와 무관하다.
const USAGE_ERROR=/^[a-z0-9_]{1,40}$/;
// 이 수집기가 스스로 정한 코드만 usage_code 로 달아 그대로 남긴다. 나머지(시한·연결 끊김·크기 초과)는 failureCode 가 정한다.
const usageFail=code=>Object.assign(new Error(code),{usage_code:code});

// ── 1.5.0(V22.9.94 R-4) 앱 예약 실행 경보 ────────────────────────────────────────
// 앱의 예약 실행(매일 09:10 KST: 정기 거래 반영·자동 리포트·기록 정리)이 실패하거나 돌지 않아도 관제는 몰랐다(기록은 앱 /ops-dashboard 에만 있었다).
// 이용 현황 요청(55분마다)에 x-ab-monitor-cron: 1 을 실으면 앱 V22.9.94 는 답에 cron(마지막 실행 시각·결과·첫 오류 코드·판·rev)을 붙인다.
// 이용 현황의 성공·실패와 따로 settings 'cron' 한 행에 적는다(collector_state 가 아니라서 1.4.0 으로 되돌려도 수집 상태 표에 모르는 행이 남지 않는다).
// 앱이 cron 을 붙이지 않으면(V22.9.93 이하·401·404·연결 실패) 아무것도 쓰지 않는다. 판정은 cronView, 경고·확인되지 않은 항목은 summary 가 정한다.
const CRON_STALE_MS=130*60000;   // 이용 현황과 같은 기준: 성공 뒤 130분 넘게 새 기록을 받지 못하면 확인 지연
const CRON_MISSED_MS=26*3600000; // 관제가 기록을 받은 시각에 마지막 실행이 26시간보다 오래면 누락(매일 한 번 + 여유)
const CRON_CODE=/^[a-z0-9][a-z0-9_:.-]{0,59}$/;
const CRON_VERSION=/^V[0-9A-Za-z._-]{1,47}$/;
const isPlainObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
// 핵심(마지막 실행 시각·결과)이 계약과 다르면 통째로 버리고(invalid_reply), 덧붙은 칸(오류 코드·판·rev)은 그 칸만 버린다.
function cronData(input) {
  const reject=()=>{ throw new Error("invalid_reply"); };
  if(!isPlainObject(input)) reject();
  const runAt=input.last_run_at===null?null:typeof input.last_run_at==="string"&&input.last_run_at.length<=40&&/^\d{4}-\d{2}-\d{2}T/.test(input.last_run_at)&&Number.isFinite(Date.parse(input.last_run_at))?new Date(Date.parse(input.last_run_at)).toISOString():reject();
  const status=runAt===null?null:["ok","partial","error"].includes(input.last_status)?input.last_status:reject();
  return {last_run_at:runAt,last_status:status,last_error:runAt!==null&&typeof input.last_error==="string"&&CRON_CODE.test(input.last_error)?input.last_error:null,version:runAt!==null&&typeof input.version==="string"&&CRON_VERSION.test(input.version)?input.version:null,rev:Number.isSafeInteger(input.rev)&&input.rev>=0?input.rev:null};
}
// 앱이 기록을 읽지 못했거나(cron.ok false) 계약 밖 값이면 마지막으로 받은 자료와 성공 시각은 그대로 두고 상태·코드만 바꾼다.
function cronRecord(previous,reply,at) {
  const prev=isPlainObject(previous)?previous:{};
  const kept={last_success_at:typeof prev.last_success_at==="string"?prev.last_success_at:null,data:isPlainObject(prev.data)?prev.data:null};
  if(isPlainObject(reply)&&reply.ok===true) { try { return {status:"ok",error_code:null,last_attempt_at:at,last_success_at:at,data:cronData(reply)}; } catch(_) { return {status:"error",error_code:"invalid_reply",last_attempt_at:at,...kept}; } }
  const code=isPlainObject(reply)&&reply.ok===false&&typeof reply.error_code==="string"&&CRON_CODE.test(reply.error_code)?reply.error_code:"invalid_reply";
  return {status:"error",error_code:code,last_attempt_at:at,...kept};
}
// 상태: never(기록 없음)·ok·partial·error(마지막 실행 결과)·missed(26시간 넘게 실행 없음 또는 실행 기록 없음)·stale(130분 넘게 새 기록 없음).
// 누락은 관제가 기록을 받은 시각(last_success_at) 기준이다. 수집이 잠깐 밀린 사이에 실행이 있었는지 모르는 것을 누락으로 세지 않는다.
export function cronView(record,now=Date.now()) {
  const view={status:"never",fresh:false,missed:false,error_code:null,last_attempt_at:null,last_success_at:null,data:null};
  if(!isPlainObject(record)) return view;
  const time=value=>typeof value==="string"&&Number.isFinite(Date.parse(value))?value:null;
  const successAt=time(record.last_success_at);
  const data=isPlainObject(record.data)?record.data:null;
  const age=successAt?now-Date.parse(successAt):NaN;
  const fresh=Boolean(data)&&Number.isFinite(age)&&age>=-60000&&age<=CRON_STALE_MS;
  const failedCode=record.status==="error"?(CRON_CODE.test(String(record.error_code))?record.error_code:"invalid_reply"):null;
  const runAt=data?time(data.last_run_at):null;
  const missed=fresh&&(runAt===null||Date.parse(successAt)-Date.parse(runAt)>CRON_MISSED_MS);
  const status=!fresh?"stale":missed?"missed":["ok","partial","error"].includes(data.last_status)?data.last_status:"error";
  return {status,fresh,missed,error_code:fresh?failedCode:failedCode||"stale",last_attempt_at:time(record.last_attempt_at),last_success_at:successAt,
    data:data?{last_run_at:runAt,last_status:typeof data.last_status==="string"?data.last_status:null,last_error:typeof data.last_error==="string"?data.last_error:null,version:typeof data.version==="string"?data.version:null,rev:Number.isSafeInteger(data.rev)?data.rev:null}:null};
}
async function recordCron(env,probe,at) {
  if(!Object.hasOwn(probe,"cron")) return;
  try {
    const row=await env.MONITOR_DB.prepare("SELECT value FROM settings WHERE key='cron'").first();
    let previous=null; try { previous=row?.value?JSON.parse(row.value):null; } catch(_) { previous=null; }
    const record=cronRecord(previous,probe.cron,at);
    await env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES('cron',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(record)).run();
    if(record.status!=="ok") console.error(`monitor app cron record failed: ${record.error_code}`);
  } catch(error) { console.error(`monitor app cron record failed: ${failureCode(error)}`); }
}

async function fetchUsage(env,probe={}) {
  if(!env.ACCOUNTBOOK||!env.OPS_MONITOR_TOKEN) throw usageFail("not_connected");
  // 1.5.0(V22.9.94 R-4): x-ab-monitor-cron: 1 = 답에 예약 실행 기록(cron)도 붙여 달라는 뜻. 옛 앱은 머리를 모른 채 예전 답을 낸다.
  const response=await env.ACCOUNTBOOK.fetch("https://accountbook.internal/internal/ops-usage",{headers:{authorization:`Bearer ${env.OPS_MONITOR_TOKEN}`,"x-ab-monitor-cron":"1"},signal:AbortSignal.timeout(10000)});
  // V22.9.81 이하의 앱은 이 경로가 없다(404 → app_not_ready). 401 은 토큰 불일치다. 둘 다 본문을 읽지 않고 닫는다.
  if(response.status===404||response.status===401) { await response.body?.cancel().catch(()=>{}); throw usageFail(response.status===404?"app_not_ready":"unauthorized"); }
  const text=await readBounded(response,32768);
  let body=null; try { body=JSON.parse(text); } catch(_) { body=null; }
  // 예약 실행 기록은 이용 현황의 성공·실패와 따로 받는다(503 rpc_missing 답에도 붙는다). probe 에는 받은 것만 두고 판정은 recordCron 이 한다.
  if(isPlainObject(body)&&Object.hasOwn(body,"cron")) probe.cron=body.cron;
  // 앱의 503 본문 error_code(not_connected·rpc_missing·usage_unavailable·invalid_reply)는 글자이고 형식이 맞을 때만 그대로 쓴다.
  const sent=typeof body?.error_code==="string"&&USAGE_ERROR.test(body.error_code)?body.error_code:null;
  if(!response.ok) throw usageFail(response.status===503&&sent?sent:`http_${response.status}`);
  if(body?.ok!==true) throw usageFail(sent||"invalid_reply");
  // 1.6.0(V22.9.97): 앱이 붙인 후원 집계(support 칸)도 sanitizeUsage 가 걸러 같은 JSON 에 남긴다 — 달 행(samples 'usage')에 함께 저장되고 D1 스키마는 그대로다.
  try { return sanitizeUsage(body.usage); } catch(_) { throw usageFail("invalid_reply"); }
}
export async function collectUsage(env,now=new Date()) {
  try {
    const row=await env.MONITOR_DB.prepare("SELECT value FROM settings WHERE key='usage'").first();
    let previous=null; try { previous=row?.value?JSON.parse(row.value):null; } catch(_) { previous=null; }
    if(!usageDue(previous,now.getTime())) return {skipped:true};
    const at=now.toISOString();
    const save=record=>env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES('usage',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(record));
    // 1.5.0(V22.9.94 R-4): 같은 답에 붙은 예약 실행 기록. 이용 현황을 적은 뒤(성공·실패 모두) 따로 적는다. 앱이 붙이지 않았으면 문장을 더하지 않는다.
    const probe={};
    try {
      const usage=await fetchUsage(env,probe);
      await env.MONITOR_DB.batch([
        env.MONITOR_DB.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('usage',?,?,?) ON CONFLICT(source,bucket) DO UPDATE SET collected_at=excluded.collected_at,payload=excluded.payload").bind(usage.month,at,JSON.stringify(usage)),
        save({status:"ok",error_code:null,last_attempt_at:at,last_success_at:at,month:usage.month})
      ]);
      await recordCron(env,probe,at);
      return {status:"ok",month:usage.month};
    } catch(error) {
      // 이 수집기가 정한 코드(app_not_ready·unauthorized·rpc_missing·http_503·invalid_reply 등)는 그대로, 시한·연결 끊김·크기 초과는 다른 수집기와 같은 failureCode 로 남긴다.
      const code=typeof error?.usage_code==="string"?error.usage_code:failureCode(error);
      console.error(`monitor collector usage failed: ${code}`);
      await save({status:code==="not_connected"?"not_connected":"error",error_code:code,last_attempt_at:at,last_success_at:typeof previous?.last_success_at==="string"?previous.last_success_at:null,month:typeof previous?.month==="string"?previous.month:null}).run();
      await recordCron(env,probe,at);
      return {status:"error",error_code:code};
    }
  } catch(error) { console.error(`monitor usage record failed: ${failureCode(error)}`); return {status:"error",error_code:failureCode(error)}; }
}

export async function collect(env,now=new Date()) {
  if(!env.MONITOR_DB) throw new Error("storage_not_connected");
  // 1.3.0(V79:T-43): 왕복 확인은 DB 수집 요청에 얹고, 그 요청이 끝난 뒤 판정해 settings 'roundtrip' 에 적는다(요청을 더하지 않는다).
  const probe={id:crypto.randomUUID()};
  await Promise.all([
    writeCollector(env,"uptime",()=>collectUptime(env,now),now),
    writeCollector(env,"database",()=>collectDatabase(env,probe),now).then(()=>recordRoundtrip(env,probe,now)),
    writeCollector(env,"cloudflare",()=>collectCloudflare(env,now),now),
    writeCollector(env,"d1",()=>collectD1(env,now),now)
  ]);
  if(now.getUTCMinutes()<5) await writeCollector(env,"supabase_plan",()=>collectSupabasePlan(env),now);
  if(now.getUTCMinutes()<5) await writeCollector(env,"token",()=>collectToken(env),now);
  // Indexed bounded deletion: retention 30 days for aggregates, 7 days for diagnostic samples.
  // 1.8.0(V22.9.126): 정리 문장이 실패해도 던지지 않는다(예전에는 collect 가 멈춰 그 실행의 경고 발송·이용 현황이 빠졌다).
  if(now.getUTCMinutes()<5) {
    try {
      await env.MONITOR_DB.batch([
        env.MONITOR_DB.prepare("DELETE FROM telemetry WHERE id IN (SELECT id FROM telemetry WHERE at < ? ORDER BY at LIMIT 1000)").bind(now.getTime()-7*DAY),
        env.MONITOR_DB.prepare("DELETE FROM settings WHERE key LIKE 'ticket:%' AND CAST(value AS INTEGER) < ?").bind(now.getTime())
      ]);
    } catch(error) { console.error(`monitor hourly cleanup failed: ${failureCode(error)}`); }
    // 1.4.0(V22.9.82): 이용 현황 달 행(source 'usage', bucket 'YYYY-MM')은 30일 정리에서 빼고 이번 달 앞 24개월까지 남긴다(같은 문장 하나).
    // 1.8.0(V22.9.126): 30일 정리는 UTC 0시 실행 한 번뿐이라 그 실행이 끊기거나 실패하면 하루를 건넜다. 마지막으로 성공한 시각(settings
    // 'samples_cleanup')이 오늘(UTC)이 아니면 다음 매시 실행이 메운다. 0시 실행은 읽지 않고, 다른 매시 실행에 1행 읽기가 더해진다.
    try {
      const day=now.toISOString().slice(0,10);
      const done=now.getUTCHours()===0?null:await env.MONITOR_DB.prepare("SELECT value FROM settings WHERE key='samples_cleanup'").first();
      if(String(done?.value||"").slice(0,10)!==day) {
        // 2.0.0: 시간별 묶음 날짜 줄(source 'hourly', bucket 'YYYY-MM-DD')은 40일 남긴다(같은 문장 하나).
        const cleared=await env.MONITOR_DB.prepare("DELETE FROM samples WHERE (source,bucket) IN (SELECT source,bucket FROM samples WHERE (source NOT IN ('usage','hourly') AND bucket < ?1) OR (source='usage' AND bucket < ?2) OR (source='hourly' AND bucket < ?3) LIMIT 2000)").bind(new Date(now.getTime()-30*DAY).toISOString(),monthShift(kstMonth(now.getTime()),-USAGE_KEEP_MONTHS),new Date(now.getTime()-HOURLY_KEEP_DAYS*DAY).toISOString().slice(0,10)).run();
        // 1.8.0(V22.9.126 3차): 지운 행(D1 결과 meta.changes)이 한도(2000행)보다 적을 때만 끝 표시를 쓴다. 지운 뒤 끊겨도 표시가 없어 다음 매시
        // 실행이 이어 지운다(2차는 표시를 함께 쓰고 나중에 지워, 그 사이에 끊기면 다음 0시까지 밀렸다). 값이 없으면 0 으로 보아 표시를 쓴다(하루 한 번).
        if((Number(cleared?.meta?.changes)||0)<2000) await env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES('samples_cleanup',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(now.toISOString()).run();
      }
    } catch(error) { console.error(`monitor daily cleanup failed: ${failureCode(error)}`); }
  }
}

// ── 1.2.0(V44:G-6) 5분 cron 의 CPU ─────────────────────────────────────────────
// Free 의 Cron CPU 한도는 10ms 인데 5분마다 도는 알림 판정이 summary() 전체를 돌려 7일치 DB 표본 2,016행과 요청 표본
// 1,000행을 받아 해석·정렬했다(약 8.7ms, 7일치가 차는 10-19 무렵부터 1102 위험). 알림 판정(alerting)은 경고와 해소 판단에
// 쓰는 값만 D1 에 집계해 묻는다: 성장 예측은 첫 점·끝 점·점 개수, 요청 표본은 건수·실패 수·마지막 시각과 p95 한 행.
// 화면(/api/summary)은 그래프·최근 표본 때문에 예전처럼 전부 읽는다. 두 범위의 경고·상태가 같다는 것은 검사가 확인한다.
// 예외(1.8.0, V22.9.126 FC-29): ‘알림 발송 미확인’ 줄은 화면 범위에만 있어, 다른 문제가 없으면 화면 상태는 확인 불가(unknown)·알림 범위는 정상이다.
const DB_BYTES_POINTS="FROM samples WHERE source='database' AND bucket >= ?1 AND json_type(payload,'$.database_bytes') IN ('integer','real') AND json_extract(payload,'$.database_bytes') >= 0";
async function alertGrowthDays(env,now,value,limit) {
  if(numberOrNull(value)===null||numberOrNull(limit)===null) return null;
  const row=await env.MONITOR_DB.prepare(`SELECT (SELECT COUNT(*) FROM (SELECT 1 ${DB_BYTES_POINTS} LIMIT 3)) AS n,(SELECT collected_at ${DB_BYTES_POINTS} ORDER BY bucket LIMIT 1) AS first_at,(SELECT json_extract(payload,'$.database_bytes') ${DB_BYTES_POINTS} ORDER BY bucket LIMIT 1) AS first_value,(SELECT collected_at ${DB_BYTES_POINTS} ORDER BY bucket DESC LIMIT 1) AS last_at,(SELECT json_extract(payload,'$.database_bytes') ${DB_BYTES_POINTS} ORDER BY bucket DESC LIMIT 1) AS last_value`).bind(new Date(now-7*DAY).toISOString()).first();
  return growthDaysToLimit({at:row?.first_at,value:row?.first_value},{at:row?.last_at,value:row?.last_value},Number(row?.n)||0,value,limit);
}
// 1.8.0(V22.9.126 FC-28): 화면 그래프는 48점만 쓰는데 7일치 2,016행을 읽었다(D1 은 읽은 행을 센다). 7일 창의 첫·끝 bucket 두 행만 찾고
// 예전과 같은 간격(ceil(칸 수/48))의 bucket 을 정확한 키로 묻는다(48행 이하). 수집이 빠진 칸은 점이 빠진다.
async function dashboardHistory(env,now) {
  const span=await env.MONITOR_DB.prepare("SELECT (SELECT bucket FROM samples WHERE source='database' AND bucket >= ?1 ORDER BY bucket LIMIT 1) AS first,(SELECT bucket FROM samples WHERE source='database' AND bucket >= ?1 ORDER BY bucket DESC LIMIT 1) AS last").bind(new Date(now-7*DAY).toISOString()).first();
  const start=Date.parse(span?.first||""), end=Date.parse(span?.last||"");
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start) return [];
  const step=Math.max(1,Math.ceil((Math.floor((end-start)/300000)+1)/48))*300000;
  const keys=[]; for(let t=start;t<=end&&keys.length<48;t+=step) keys.push(new Date(t).toISOString());
  return (await env.MONITOR_DB.prepare(`SELECT collected_at AS at,json_extract(payload,'$.database_bytes') AS value FROM samples WHERE source='database' AND bucket IN (${keys.map(()=>"?").join(",")}) ORDER BY bucket`).bind(...keys).all()).results;
}
// 1.2.0(V44:G-5): '처리 중'으로 먼저 답한 요청(outcome "deferred")의 최종 결과 표본이 10분 넘게 오지 않으면 결과 미확인 실패로 센다.
const DEFERRED_RESULT_GRACE_MS=10*60000;
// 실패 판정(failedSample)은 2.0.0 부터 model.mjs 에 있다 — 시간별 묶음(telemetryHour)이 같은 규칙을 쓴다.
// 1.3.0(V79:T-43): 왕복 확인 표본(sample_kind 'roundtrip')은 관제가 곧바로 지우지만, 지우기 전이나 답을 잃어 남은 행도 요청 표본으로 세지 않는다.
async function dashboardTelemetry(env,now,stuckBefore) {
  const events=(await env.MONITOR_DB.prepare("SELECT route,status,duration_ms,db_count,db_ms,db_failures,outcome,sample_kind,at FROM telemetry WHERE at >= ? AND sample_kind<>'roundtrip' ORDER BY at DESC LIMIT 1000").bind(now-DAY).all()).results;
  const random=events.filter(e=>e.sample_kind==="random");
  const skillRandom=random.filter(e=>e.route==="skill");
  const web=random.filter(e=>e.route==="web");
  const incidents=events.filter(e=>e.sample_kind==="incident"||failedSample(e,stuckBefore));
  // p95 와 가운데값은 경로마다 한 번 정렬한 표본에서 함께 읽는다(2.0.0 검토 고침 — 화면 답마다 같은 1,000건을 두 번 정렬하지 않는다).
  const [skill_p95,skill_p50]=percentiles(skillRandom.map(e=>e.duration_ms),[0.95,0.5]), [web_p95,web_p50]=percentiles(web.map(e=>e.duration_ms),[0.95,0.5]);
  return {count:events.length,last_observed:events.length?Math.max(...events.map(e=>e.at)):null,random:random.length,skill_random:skillRandom.length,web_random:web.length,
    skill_p95,web_p95,incidents:incidents.length,failures:incidents.filter(e=>failedSample(e,stuckBefore)).length,recent:events.slice(0,30),
    // 2.0.0: 화면의 응답 시간 점 그래프(최근 24시간). [시각, 경로 종류, 응답 ms, HTTP, 결과, r=무작위·i=오류·지연 표본, 실패 1·0] — 사람·가계부·문장 없음.
    skill_p50,web_p50,
    points:events.slice(0,600).map(e=>[e.at,e.route,e.duration_ms,e.status,e.outcome,e.sample_kind==="random"?"r":"i",failedSample(e,stuckBefore)?1:0])};
}
const ALERT_EVENTS="WITH e AS (SELECT route,status,duration_ms,db_failures,outcome,sample_kind,at FROM telemetry WHERE at >= ?1 AND sample_kind<>'roundtrip' ORDER BY at DESC LIMIT 1000)";
async function alertTelemetry(env,now,stuckBefore) {
  const row=await env.MONITOR_DB.prepare(`${ALERT_EVENTS} SELECT COUNT(*) AS n,MAX(at) AS last_at,SUM(sample_kind='random') AS random_n,SUM(sample_kind='random' AND route='skill') AS skill_n,SUM(sample_kind='random' AND route='web') AS web_n,SUM(outcome='error' OR status>=500 OR db_failures>0 OR (outcome='deferred' AND at<?2)) AS failures,SUM(sample_kind='incident' OR outcome='error' OR status>=500 OR db_failures>0 OR (outcome='deferred' AND at<?2)) AS incidents FROM e`).bind(now-DAY,stuckBefore).first();
  const count=Number(row?.n)||0;
  const skill=Number(row?.skill_n)||0;
  const index=percentileIndex(skill);
  const p95=index===null?null:await env.MONITOR_DB.prepare(`${ALERT_EVENTS} SELECT duration_ms FROM e WHERE sample_kind='random' AND route='skill' ORDER BY duration_ms LIMIT 1 OFFSET ?2`).bind(now-DAY,index).first();
  return {count,last_observed:count&&Number.isFinite(Number(row?.last_at))?Number(row.last_at):null,random:Number(row?.random_n)||0,skill_random:skill,web_random:Number(row?.web_n)||0,
    skill_p95:p95?numberOrNull(p95.duration_ms):null,web_p95:null,incidents:Number(row?.incidents)||0,failures:Number(row?.failures)||0,recent:[]};
}

// 1.4.0(V22.9.82): 이용 현황 칸. 추이는 달 행에서 숫자 칸만 D1 이 꺼내 주고(json_extract, 최대 13행), 화면 자료는 가장 늦은 달 한 행만 해석한다.
// 읽을 수 없는 행은 json_valid 로 건너뛴다(json_extract 는 깨진 JSON 에서 문장 전체를 실패시킨다).
const USAGE_TREND="SELECT bucket,collected_at,json_extract(payload,'$.current.recorders') AS recorders,json_extract(payload,'$.current.records') AS records,json_extract(payload,'$.through_day') AS through_day,json_extract(payload,'$.previous_full.from') AS previous_from,json_extract(payload,'$.previous_full.recorders') AS previous_recorders,json_extract(payload,'$.previous_full.records') AS previous_records FROM samples WHERE source='usage' AND json_valid(payload) ORDER BY bucket DESC LIMIT 13";
async function usageSummary(env,now,row) {
  let record=null; try { record=row?.value?JSON.parse(row.value):null; } catch(_) { record=null; }
  // 이용 현황은 참고 칸이다: 달 행을 읽다 실패해도 요약 전체·화면을 막지 않고 수집 상태만 보인다.
  try {
    const months=(await env.MONITOR_DB.prepare(USAGE_TREND).all()).results;
    const latest=months.length?await env.MONITOR_DB.prepare("SELECT collected_at,payload FROM samples WHERE source='usage' AND bucket=?").bind(months[0].bucket).first():null;
    return usageView(record,latest,months,now);
  } catch(error) { console.error(`monitor usage summary failed: ${failureCode(error)}`); return usageView(record,null,[],now); }
}

// ── 2.0.0 시간별 묶음 ────────────────────────────────────────────────────────────────────────────────
// 5분 표본에서 끝난 UTC 한 시간의 값을 묶어 날짜 줄(samples 'hourly', bucket = UTC 날짜)의 "hHH" 칸에 넣는다(model.mjs HOURLY_FIELDS 차례).
// 화면이 열릴 때마다 7·30일치 5분 표본(수천~수만 행)을 읽어 집계하지 않으려는 것이다 — 화면은 날짜 줄 32행 안팎만 읽는다.
// 읽기는 D1 이 꺼낸 숫자 칸만 받는다(payload 전체를 Worker 에서 JSON.parse 하지 않는다). 시간당 읽는 행: Cloudflare·DB·D1·접속 검사 각 13행 안팎 + 그 시간 요청 표본.
// 누계(Cloudflare·D1)는 묶음 범위 앞의 마지막 표본 한 행도 읽는다(UNION ALL 뒤 묶음) — 묶음 첫 시간의 시작 끝점이 바로 앞 표본보다 줄었는지(집계 수정)를
// 범위 가운데 시간과 똑같이 본다(2.0.0 검토 고침: 범위 밖이라 줄어든 시작점을 놓치면 그 시간 증가량이 부풀었다). 다른 UTC 날짜의 행이면 counterHour 가 버린다.
const CF_COLUMNS="json_extract(payload,'$.period_start') AS ps,json_extract(payload,'$.period_end') AS pe,json_extract(payload,'$.app.observed') AS ao,json_extract(payload,'$.app.requests') AS rq,json_extract(payload,'$.app.errors') AS er,json_extract(payload,'$.app.subrequests') AS sr,json_extract(payload,'$.app.cpu_ms') AS cpu,json_extract(payload,'$.app.cpu_limit_errors') AS cl,json_extract(payload,'$.app.resource_limit_errors') AS rl,json_extract(payload,'$.today.observed') AS tob,json_extract(payload,'$.today.requests') AS arq,json_extract(payload,'$.today.errors') AS aer,json_extract(payload,'$.today.cpu_limit_errors') AS acl";
const HOURLY_CF=`SELECT ${CF_COLUMNS} FROM samples WHERE source='cloudflare' AND bucket >= ?1 AND bucket <= ?2 AND json_valid(payload) UNION ALL SELECT ${CF_COLUMNS} FROM (SELECT payload FROM samples WHERE source='cloudflare' AND bucket < ?1 AND json_valid(payload) ORDER BY bucket DESC LIMIT 1)`;
const HOURLY_DB="SELECT bucket,json_extract(payload,'$.database_bytes') AS b,json_extract(payload,'$.connections') AS c,json_extract(payload,'$.max_connections') AS mc,json_extract(payload,'$.memory_available_bytes') AS ma,json_extract(payload,'$.memory_total_bytes') AS mt,json_extract(payload,'$.cpu_counter.total') AS ct,json_extract(payload,'$.cpu_counter.idle') AS ci FROM samples WHERE source='database' AND bucket >= ?1 AND bucket <= ?2 AND json_valid(payload) ORDER BY bucket";
const D1_COLUMNS="bucket,json_extract(payload,'$.day') AS day,json_extract(payload,'$.rows_read') AS rr,json_extract(payload,'$.rows_written') AS rw,json_extract(payload,'$.storage_bytes') AS ds";
const HOURLY_D1=`SELECT ${D1_COLUMNS} FROM samples WHERE source='d1' AND bucket >= ?1 AND bucket <= ?2 AND json_valid(payload) UNION ALL SELECT ${D1_COLUMNS} FROM (SELECT bucket,payload FROM samples WHERE source='d1' AND bucket < ?1 AND json_valid(payload) ORDER BY bucket DESC LIMIT 1) ORDER BY bucket`;
const HOURLY_UP="SELECT s.bucket AS bucket,json_extract(c.value,'$.path') AS p,json_extract(c.value,'$.ok') AS ok,json_extract(c.value,'$.duration_ms') AS ms,json_extract(c.value,'$.reused') AS ru FROM (SELECT bucket,payload FROM samples WHERE source='uptime' AND bucket >= ?1 AND bucket < ?2 AND json_valid(payload)) s, json_each(s.payload,'$.checks') c";
// 요청 표본은 D1 이 시간·경로마다 센다(무작위 표본의 응답 시간 구간 b0~b7, 실패 f, 오류·지연 표본 i, 행 n). 실패 판정은 model.mjs failedSample 과 같은 규칙(?3 = 10분 전).
const TEL_FAILED="(outcome='error' OR status>=500 OR db_failures>0 OR (outcome='deferred' AND at<?3))";
const HOURLY_TEL=`SELECT at-(at%3600000) AS h,route,${[...LATENCY_EDGES.map((edge,i)=>`SUM(sample_kind='random' AND duration_ms IS NOT NULL${i?` AND duration_ms>${LATENCY_EDGES[i-1]}`:""} AND duration_ms<=${edge}) AS b${i}`),`SUM(sample_kind='random' AND duration_ms>${LATENCY_EDGES[LATENCY_EDGES.length-1]}) AS b${LATENCY_EDGES.length}`].join(",")},SUM(${TEL_FAILED}) AS f,SUM(sample_kind='incident' OR ${TEL_FAILED}) AS i,COUNT(*) AS n FROM telemetry WHERE at >= ?1 AND at < ?2 AND sample_kind<>'roundtrip' GROUP BY 1,2`;
// 이미 쓴 시간은 그대로 둔다(json_insert — 2.0.0 검토 고침). 진행 위치가 깨져 처음부터 다시 메워도, 원본 보관(요청 표본 7일)이 지난 시간의 응답 시간 분포·실패 수를
// 빈 값으로 덮지 않는다. 같은 날짜 줄의 다른 시간 칸은 지우지 않고 합친다.
const HOURLY_WRITE="INSERT INTO samples(source,bucket,collected_at,payload) VALUES('hourly',?1,?2,json_object(?3,json(?4))) ON CONFLICT(source,bucket) DO UPDATE SET collected_at=excluded.collected_at,payload=json_insert(CASE WHEN json_valid(samples.payload) THEN samples.payload ELSE '{}' END,'$.'||?3,json(?4))";
const hourKey=h=>`h${new Date(h).toISOString().slice(11,13)}`;
async function hourlyBlock(env,from,to,now) {
  const iso=t=>new Date(t).toISOString();
  const [cf,db,d1,up,tel]=await Promise.all([
    env.MONITOR_DB.prepare(HOURLY_CF).bind(iso(from),iso(to+HOUR+15*60000)).all(),
    env.MONITOR_DB.prepare(HOURLY_DB).bind(iso(from),iso(to+HOUR)).all(),
    env.MONITOR_DB.prepare(HOURLY_D1).bind(iso(from),iso(to+HOUR)).all(),
    env.MONITOR_DB.prepare(HOURLY_UP).bind(iso(from),iso(to+HOUR)).all(),
    env.MONITOR_DB.prepare(HOURLY_TEL).bind(from,to+HOUR,now-DEFERRED_RESULT_GRACE_MS).all()
  ]);
  // 표본 시각은 묶음 한 번에 한 번만 읽는다(DB·D1·접속 검사가 같은 5분 bucket 글을 쓰므로 글마다 한 번). 시간마다 모든 행을 다시 읽으면 8시간 묶음 한 번에 Worker CPU 가 약 5 ms 더 든다.
  const seen=new Map(), stamp=rows=>{ for(const row of rows) { let t=seen.get(row.bucket); if(t===undefined) { t=Date.parse(row.bucket||""); seen.set(row.bucket,t); } row.t=t; } return rows; };
  const dbRows=stamp(db.results||[]), upRows=stamp(up.results||[]), d1Raw=stamp(d1.results||[]);
  const cfRows=cloudflareCounterRows(cf.results||[]), d1Rows=d1CounterRows(d1Raw);
  const lastD1=t=>{ let value=null,seenAt=-Infinity; for(const row of d1Raw) { if(row.t>=t&&row.t<t+HOUR&&row.t>seenAt&&numberOrNull(row.ds)!==null) { value=Number(row.ds); seenAt=row.t; } } return value; };
  const out=[];
  for(let h=from;h<=to;h+=HOUR) {
    const app=counterHour(cfRows,h,["rq","er","sr","cpu","cl","rl","arq","aer","acl"]);
    const store=counterHour(d1Rows,h,["rr","rw"]), ds=lastD1(h);
    // df = D1 집계 수정 표시(fx 는 Cloudflare 몫), ac·rc·wc = 끝점의 하루 누계 그대로(계정 요청·D1 읽기·쓰기 — 화면의 오늘 누적·하루 합계), ae·re = 그 끝점의 분.
    const row=hourlyRow([app,store?{d1m:store.m,rr:store.rr,rw:store.rw,df:store.fx}:null,ds===null?null:{ds},counterEnd(cfRows,h,{ac:"arq"},"ae"),counterEnd(d1Rows,h,{rc:"rr",wc:"rw"},"re"),databaseHour(dbRows,h),uptimeHour(upRows,h),telemetryAggregateHour(tel.results||[],h)]);
    if(row) out.push({h,row});
  }
  return out;
}
// 예약 실행(매시 15분 이후, 이용 현황을 묻지 않은 실행)에서 돈다: 새로 끝난 시간을 먼저, 남는 몫으로 처음 배포 뒤 31일을 거꾸로 메운다(한 번에 8시간).
// 진행 위치는 settings 'hourly'({newest, oldest, at, written}). 실패해도 던지지 않는다(그 실행의 수집·경고 발송은 이미 끝났다).
export async function rollupHourly(env,now=new Date(),{force=false}={}) {
  if(!env.MONITOR_DB) return {skipped:"storage"};
  if(!force&&now.getUTCMinutes()<15) return {skipped:"minute"};
  try {
    const t=now.getTime();
    const last=Math.floor(t/HOUR)*HOUR-HOUR;
    const floor=Math.floor((t-HOURLY_BACKFILL_DAYS*DAY)/HOUR)*HOUR;
    const row=await env.MONITOR_DB.prepare("SELECT value FROM settings WHERE key='hourly'").first();
    const read=typeof row?.value==="string"?row.value:null;
    let cursor=null; try { cursor=read?JSON.parse(read):null; } catch(_) { cursor=null; }
    let newest=Date.parse(cursor?.newest||""), oldest=Date.parse(cursor?.oldest||"");
    // 예약 실행의 now 는 예정 시각이다. 늦게 시작한 앞 회차가 뒤 회차(예정 시각이 더 늦음 — 6시간 안)가 이미 쓴 진행 위치를 읽으면 newest 가 이 회차의 last 보다 늦다.
    // 그때는 손상으로 보고 처음부터 다시 잡지 않고 이 회차를 건너뛴다(앞으로 나간 위치·거꾸로 메운 위치를 되돌리지 않는다 — 2.0.0 재검토 고침).
    const wrote=Date.parse(cursor?.at||"");
    if(Number.isFinite(newest)&&newest>last&&Number.isFinite(wrote)&&wrote>t&&wrote-t<=6*HOUR) return {status:"behind"};
    if(!Number.isFinite(newest)||!Number.isFinite(oldest)||newest>last||oldest>newest+HOUR||newest%HOUR||oldest%HOUR) { newest=last-HOUR; oldest=last; }
    if(newest<floor-HOUR) newest=floor-HOUR;
    const forward=[], backward=[];
    for(let h=newest+HOUR;h<=last&&forward.length<HOURLY_PER_RUN;h+=HOUR) forward.push(h);
    for(let h=Math.min(oldest,forward.length?forward[0]:oldest)-HOUR;h>=floor&&forward.length+backward.length<HOURLY_PER_RUN;h-=HOUR) backward.push(h);
    if(!forward.length&&!backward.length) return {status:"idle"};
    const blocks=[];
    if(forward.length) blocks.push(...await hourlyBlock(env,forward[0],forward[forward.length-1],t));
    if(backward.length) blocks.push(...await hourlyBlock(env,backward[backward.length-1],backward[0],t));
    const at=now.toISOString();
    const next={newest:new Date(forward.length?forward[forward.length-1]:newest).toISOString(),oldest:new Date(backward.length?backward[backward.length-1]:Math.min(oldest,forward.length?forward[0]:oldest)).toISOString(),at,written:blocks.length};
    // 진행 위치는 읽은 값이 그대로일 때만 바꾼다(비교 후 쓰기 — 2.0.0 검토 고침). 겹친 예약 실행 중 느린 쪽이 뒤늦게 끝나도 앞서 나간 위치를 되돌리지 않는다
    // (시간 칸은 json_insert 라 겹쳐 쓴 시간도 처음 값 그대로다).
    const done=await env.MONITOR_DB.batch([
      ...blocks.map(({h,row})=>env.MONITOR_DB.prepare(HOURLY_WRITE).bind(new Date(h).toISOString().slice(0,10),at,hourKey(h),JSON.stringify(row))),
      env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES('hourly',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE settings.value IS ?2").bind(JSON.stringify(next),read)
    ]);
    const moved=Number(done?.[done.length-1]?.meta?.changes)!==0;
    return {status:"ok",forward:forward.length,backward:backward.length,written:blocks.length,...(moved?{}:{cursor:"kept"})};
  } catch(error) { console.error(`monitor hourly rollup failed: ${failureCode(error)}`); return {status:"error",error_code:failureCode(error)}; }
}
// 화면용: 날짜 줄을 D1 이 한 글자열(JSON 배열)로 묶어 준다 — Worker 는 해석하지 않고 /api/summary 답에 그대로 잇는다(summaryResponse).
async function hourlyHistory(env,now) {
  try {
    const [rows,state]=await Promise.all([
      env.MONITOR_DB.prepare("SELECT json_group_array(json_object('d',bucket,'h',json(payload))) AS v FROM (SELECT bucket,payload FROM samples WHERE source='hourly' AND bucket >= ?1 AND json_valid(payload) ORDER BY bucket)").bind(new Date(now-HOURLY_VIEW_DAYS*DAY).toISOString().slice(0,10)).first(),
      env.MONITOR_DB.prepare("SELECT value FROM settings WHERE key='hourly'").first()
    ]);
    let cursor=null; try { cursor=state?.value?JSON.parse(state.value):null; } catch(_) { cursor=null; }
    const text=typeof rows?.v==="string"&&rows.v.startsWith("[")?rows.v:"[]";
    return {json:text,state:cursor&&typeof cursor==="object"?{newest:typeof cursor.newest==="string"?cursor.newest:null,oldest:typeof cursor.oldest==="string"?cursor.oldest:null,at:typeof cursor.at==="string"?cursor.at:null}:null};
  } catch(error) { console.error(`monitor hourly history failed: ${failureCode(error)}`); return {json:null,state:null}; }
}
// /api/summary 답: 시간별 묶음 글자열(hourly_json)을 해석하지 않고 "hourly" 칸으로 잇는다(화면 요청의 CPU — 날짜 줄 32개 ≈ 100 KB 를 parse·stringify 하지 않는다).
function summaryResponse(result) {
  const {hourly_json:raw,...rest}=result;
  const text=JSON.stringify(rest);
  return new Response(typeof raw==="string"&&raw.startsWith("[")?`${text.slice(0,-1)},"hourly":${raw}}`:text,{headers:{...HEADERS,"content-type":"application/json; charset=utf-8"}});
}

export async function summary(env,now=Date.now(),{alerting=false}={}) {
  const rows=(await env.MONITOR_DB.prepare("SELECT * FROM collector_state").all()).results;
  // 1.3.0(V79:T-43): 같은 읽기로 왕복 확인 기록(settings 'roundtrip')도 받는다. 1.4.0(V22.9.82): 이용 현황 수집 상태('usage')도 같이 받는다.
  // 1.5.0(V22.9.94 R-4): 앱 예약 실행 기록('cron')도 같은 읽기로 받는다(문장을 더하지 않는다).
  // 1.8.0(V22.9.126 FC-29): 화면 범위는 같은 문장으로 alert:* 기록도 받아 ‘보내는 중’ 이 남은 메일을 보인다(알림 판정 범위는 그대로).
  const settings=(await env.MONITOR_DB.prepare(`SELECT * FROM settings WHERE key IN ('plans','roundtrip','usage','cron')${alerting?"":" OR key LIKE 'alert:%'"}`).all()).results;
  const planRow=settings.find(row=>row.key==="plans");
  const plans=planRow?JSON.parse(planRow.value):{cloudflare:env.CF_PLAN||"unknown",supabase:env.SUPABASE_PLAN||"unknown",verified_at:env.PLAN_VERIFIED_AT||null};
  const roundtripRow=settings.find(row=>row.key==="roundtrip");
  let roundtripStored=null; try { roundtripStored=roundtripRow?JSON.parse(roundtripRow.value):null; } catch(_) { roundtripStored=null; }
  const roundtrip=roundtripView(roundtripStored,now);
  const cronRow=settings.find(row=>row.key==="cron");
  let cronStored=null; try { cronStored=cronRow?JSON.parse(cronRow.value):null; } catch(_) { cronStored=null; }
  const cron=cronView(cronStored,now);
  // 1.2.1(V77:N-19): 요금제·토큰 확인은 매시 0~4분에만 돈다. 토큰을 5분 수집기와 같은 20분 기준으로 보면 정상이어도 매시간 약 40분 '갱신 지연'으로 보였다.
  const maxAgeMs=name=>name==="supabase_plan"?2*3600000:name==="token"?70*60000:20*60000;
  const states=Object.fromEntries(rows.map(row=>[row.name,{...freshState(row,maxAgeMs(row.name),now),data:row.payload?JSON.parse(row.payload):null}]));
  for(const name of ["cloudflare","database","uptime","supabase_plan","d1"]) if(!states[name]) states[name]={...freshState(null,0,now),data:null};
  const planFresh=Number.isFinite(Date.parse(plans.verified_at))&&now-Date.parse(plans.verified_at)>=-60000&&now-Date.parse(plans.verified_at)<7*DAY;
  // 1.1.0: 확인 기록이 7일을 넘어도 마지막으로 확인한 요금제의 한도는 계속 비교한다. 예전에는 8일째부터 모든 한도가
  // null 이 되어 한도 경고가 전부 꺼졌다(2026-10-08 부터 운영이 그 상태였다). 대신 "재확인 필요"를 참고와 주의로 알린다.
  const planStale=!planFresh&&(plans.cloudflare!=="unknown"||plans.supabase!=="unknown");
  const cfPlan=plans.cloudflare||"unknown";
  const sbPlan=states.supabase_plan.fresh?states.supabase_plan.data.plan:(plans.supabase||"unknown");
  const quotas=[];
  const cf=states.cloudflare;
  const cfFresh=cf.fresh&&cf.data?.period_start?.slice(0,10)===new Date(now).toISOString().slice(0,10);
  const end=Date.parse(cf.data?.period_end||"");
  const reset=new Date(end);reset.setUTCHours(24,0,0,0);
  const forecast=cfFresh&&numberOrNull(cf.data?.today.requests)!==null&&numberOrNull(cf.data?.hour.requests)!==null?cf.data.today.requests+cf.data.hour.requests*Math.max(0,reset.getTime()-end)/3600000:null;
  // 1.8.0(V22.9.126): 예측은 직전 1시간(KST 저녁 첨두)을 남은 UTC 하루에 곱한다. 예측만으로는 실제 사용이 한도의 50% 이상일 때만 ‘전환 검토’ 로 올린다.
  quotas.push({key:"worker_requests",name:"Workers 일간 요청",unit:"requests",scope:"Cloudflare 계정 전체 · 관제 포함",source:"Cloudflare GraphQL",value:cfFresh?cf.data?.today.requests:null,limit:cfPlan==="free"?100000:null,plan:cfPlan,forecast,period_start:cf.data?.period_start,period_end:cf.data?.period_end,reset_at:Number.isFinite(reset.getTime())?reset.toISOString():null,...quotaStatus(cf.data?.today.requests,cfPlan==="free"?100000:null,{fresh:cfFresh,forecast,forecastFrom:0.5})});
  const db=states.database;
  const previous=(await env.MONITOR_DB.prepare("SELECT collected_at,payload FROM samples WHERE source='database' AND collected_at < ? ORDER BY bucket DESC LIMIT 1").bind(db.last_success_at||"").first());
  const cpu=db.fresh?cpuPercent(db.data?.cpu_counter,previous?JSON.parse(previous.payload).cpu_counter:null):null;
  const dbCap=sbPlan==="free"?500*1024*1024:sbPlan==="pro"?8*1024*1024*1024:null;
  // 화면용 7일치도 표본 전체(payload)를 받아 2,016번 JSON.parse 하지 않고 DB 크기 값만 받는다(그래프는 숫자가 아닌 값을 뺀다).
  // 1.8.0(V22.9.126 FC-28): 화면은 그래프 점(48행 이하)만 읽고, 남은 일수는 알림 판정과 같은 SQL(첫 점·끝 점·점 개수)로 낸다.
  const history=alerting?[]:await dashboardHistory(env,now);
  const days=await alertGrowthDays(env,now,db.data?.database_bytes,dbCap);
  // Pro disk allowance differs from logical database size; no incorrect cross-comparison.
  const dbLimit=sbPlan==="free"?dbCap:null;
  const dbQuota=quotaStatus(db.data?.database_bytes,dbLimit,{fresh:db.fresh});
  if(dbQuota.status==="normal"&&days!==null&&days<=7) dbQuota.status="upgrade";
  quotas.push({key:"database_size",name:"DB 논리 용량",unit:"bytes",scope:"Supabase 프로젝트",source:"Supabase Metrics",value:db.fresh?numberOrNull(db.data?.database_bytes):null,limit:dbLimit,plan:sbPlan,days_to_limit:sbPlan==="free"?days:null,...dbQuota});
  const d1=states.d1;
  const d1Fresh=d1.fresh&&d1.data?.day===new Date(now).toISOString().slice(0,10);
  for(const [key,name,field,limit,unit] of [["d1_reads","관제 저장소 포함 D1 읽기","rows_read",5000000,"rows"],["d1_writes","관제 저장소 포함 D1 쓰기","rows_written",100000,"rows"],["d1_storage","D1 저장 용량 · 일간 최대 합계","storage_bytes",5*1024**3,"bytes"]]) {
    const cap=cfPlan==="free"?limit:null;
    quotas.push({key,name,unit,scope:"Cloudflare 계정 전체",source:"Cloudflare D1 GraphQL",value:d1Fresh?d1.data?.[field]:null,limit:cap,...quotaStatus(d1.data?.[field],cap,{fresh:d1Fresh})});
  }
  const manual=(await env.MONITOR_DB.prepare("SELECT * FROM manual_usage ORDER BY key").all()).results;
  for(const [key,name,freeCap,paidCap] of [["egress","Supabase 전송량",5*1024**3,250*1024**3],["cached_egress","Supabase 캐시 전송량",5*1024**3,250*1024**3],["storage","Supabase 파일 저장 용량",1024**3,100*1024**3]]) {
    const row=manual.find(r=>r.key===key);
    const fresh=Boolean(row)&&now-Date.parse(row.verified_at)<DAY&&now>=Date.parse(row.period_start)&&now<Date.parse(row.period_end);
    const limit=sbPlan==="free"?freeCap:sbPlan==="pro"?paidCap:null;
    const predicted=key==="storage"?null:row?monthlyForecast(row.value,row.period_start,row.period_end,row.verified_at):null;
    quotas.push({key,name,unit:"bytes",scope:"Supabase 조직 전체",source:"공식 청구 화면 · 수동 확인",value:fresh?row.value:null,last_verified_at:row?.verified_at||null,limit,forecast:predicted,period_start:row?.period_start,period_end:row?.period_end,...quotaStatus(row?.value,limit,{fresh,forecast:predicted})});
  }
  const tele=alerting?await alertTelemetry(env,now,now-DEFERRED_RESULT_GRACE_MS):await dashboardTelemetry(env,now,now-DEFERRED_RESULT_GRACE_MS);
  const lastObserved=tele.last_observed;
  const telemetryStatus=lastObserved===null?"not_connected":now-lastObserved>3600000?"stale":"ok";
  const alerts=quotas.filter(q=>["warning","upgrade","critical"].includes(q.status)).map(q=>({status:q.status,title:q.name,message:q.status==="upgrade"?"증가 추세와 한도를 확인하고 해당 서비스의 요금제 전환을 검토하세요.":q.status==="critical"?"한도에 근접했습니다. 요청 제한과 용량 확보를 함께 검토하세요.":"사용량 증가 추세를 확인하세요."}));
  if(cf.fresh&&cf.data.hour.requests>=100&&cf.data.hour.errors/cf.data.hour.requests>=0.01) alerts.push({status:cf.data.hour.errors/cf.data.hour.requests>=0.05?"critical":"warning",title:"Workers 런타임 오류 증가",message:"최근 1시간의 계정 전체 런타임 오류입니다. 앱이 반환한 HTTP 오류 및 카카오 처리 실패와 별도로 확인하세요."});
  // 1.1.0: 계정 전체 요청 100건 미만이면 오류율 경고가 영영 꺼져 있었다. 앱 Worker 의 오늘 런타임 오류는 건수로 본다.
  if(cfFresh&&numberOrNull(cf.data.app?.errors)!==null&&cf.data.app.errors>=3) alerts.push({status:cf.data.app.errors>=20?"critical":"warning",title:"앱 Worker 런타임 오류(오늘)",message:`오늘 앱 Worker 런타임 오류가 ${cf.data.app.errors}건입니다. Workers Logs 와 /ops-events 에서 원인을 확인하세요.`});
  if(cf.fresh&&cf.data.app.cpu_limit_errors>0) alerts.push({status:"upgrade",title:"앱 Worker의 CPU 제한 초과",message:"CPU 한도와 코드 처리량을 확인하세요. 유료 전환 또는 처리량 축소가 필요한 근거입니다."});
  // 1.8.0(V22.9.126 FC-29): 계정 전체 CPU 초과에서 앱 몫을 뺀 나머지(관제 몫)는 경고가 없었다. 관제가 끊긴 실행은 수집·경고 발송이 빠진다.
  const monitorCpu=monitorCpuLimitErrors(cf,now);
  if(monitorCpu>0) alerts.push({status:"warning",title:"관제 Worker의 CPU 제한 초과",message:`오늘 계정 전체 CPU 제한 초과 ${cf.data.today.cpu_limit_errors}건에서 앱 Worker 몫을 뺀 ${monitorCpu}건입니다(관제 Worker 또는 같은 계정의 다른 Worker). 끊긴 관제 실행은 그 회차의 수집·경고 발송이 빠집니다. Workers Logs 에서 관제 Worker 의 CPU 초과(exceededCpu) 실행을 확인하세요.`});
  if(cf.fresh&&cf.data.app.resource_limit_errors>0) alerts.push({status:"upgrade",title:"앱 Worker의 리소스 제한 초과",message:"CPU·시작 시간·무료 한도 등 리소스 제한이 관측됐습니다. 제한 종류와 코드 처리량을 확인한 뒤 요금제 전환을 검토하세요."});
  if(states.uptime.fresh&&states.uptime.data.checks.some(c=>!c.ok)) alerts.unshift({status:"critical",title:"서비스 접속 또는 DB 준비 상태 실패",message:"최근 접속 검사 결과를 확인하세요. 요금제 한도와 앱 오류를 구분해야 합니다."});
  if(cpu!==null&&cpu>=85) alerts.push({status:"warning",title:"DB CPU 사용률 상승",message:"쿼리 지연과 연결 수를 함께 확인하세요."});
  if(db.fresh&&numberOrNull(db.data?.connections)!==null&&numberOrNull(db.data?.max_connections)>0&&db.data.connections/db.data.max_connections>=0.85) alerts.push({status:"warning",title:"DB 연결 수 포화 위험",message:"연결 사용량과 쿼리 처리 시간을 확인하세요."});
  const skillP95=tele.skill_p95;
  if(skillP95!==null&&skillP95>=3500) alerts.push({status:"warning",title:"카카오 응답 지연",message:"표본 p95가 3.5초 이상입니다. DB 지연과 저장 오류를 확인하세요."});
  if(tele.failures>0) alerts.push({status:"warning",title:"최근 처리 실패 기록",message:"최근 24시간의 오류 표본을 확인하세요('처리 중'으로 먼저 답한 뒤의 저장 실패·결과 미확인 포함). 실패 횟수는 관제 누락 가능성이 있는 최소 관측값입니다."});
  // 1.3.0(V79:T-43): 왕복 확인이 정상 확인 없이 3번(5분 수집 3번) 실패하면 주의로 알린다. 확인 불가(옛 앱·앱을 부르지 못함)는 경고가 아니다.
  if(roundtrip.status==="failing"&&roundtrip.failures>=ROUNDTRIP_ALERT_FAILURES) alerts.push({status:"warning",title:"앱 요청 표본 전송 실패",message:`관제가 5분마다 앱에 보내게 하는 왕복 확인 표본이 정상 확인 없이 ${roundtrip.failures}번 돌아오지 않았습니다(${roundtrip.error_code}). 앱 Worker 의 OPS_MONITOR 서비스 연결·OPS_MONITOR_TOKEN 과 관제 저장소를 확인하세요. 그동안 카카오 응답 지연·처리 실패 경고는 표본이 없어 울리지 않습니다.`});
  // 1.5.0(V22.9.94 R-4): 앱 예약 실행(매일 09:10 KST)이 실패·일부 처리로 끝났거나 26시간 넘게 실행이 없으면 주의로 알린다(같은 경고는 24시간에 한 번).
  // 제목은 고정이다(같은 경고로 묶는 열쇠). 기록을 130분 넘게 새로 받지 못하면 경고 대신 아래 확인되지 않은 항목이다.
  const cronRun=cron.data?.last_run_at?kstText(Date.parse(cron.data.last_run_at)):"";
  if(cron.status==="error") alerts.push({status:"warning",title:"앱 예약 실행 실패",message:`앱의 마지막 예약 실행(${cronRun} 시작)이 실패로 끝났습니다(오류 ${cron.data.last_error||"코드 없음"}). 정기 거래 반영·자동 리포트·기록 정리가 빠졌을 수 있습니다. 앱 /ops-dashboard 의 ‘최근 예약 실행’과 Workers Logs 에서 원인을 확인하세요.`});
  else if(cron.status==="partial") alerts.push({status:"warning",title:"앱 예약 실행 일부 처리",message:`앱의 마지막 예약 실행(${cronRun} 시작)이 일부만 처리됐습니다(${cron.data.last_error||"사유 없음"}). 앱 /ops-dashboard 의 ‘최근 예약 실행’에서 남은 건수와 사유를 확인하세요.`});
  else if(cron.status==="missed") alerts.push({status:"warning",title:"앱 예약 실행 누락",message:cronRun?`앱의 마지막 예약 실행이 ${cronRun} 시작으로, 26시간 넘게 새 실행이 없습니다(마지막 결과 ${cron.data.last_status||"모름"}). 앱 Worker 의 매일 09:10 KST 예약(Cron Trigger)이 돌았는지 Cloudflare 와 앱 /ops-dashboard 에서 확인하세요.`:"앱에 예약 실행 기록이 없습니다. 앱 Worker 의 매일 09:10 KST 예약(Cron Trigger)이 돌았는지 Cloudflare 와 앱 /ops-dashboard 에서 확인하세요."});
  const unknown=quotas.filter(q=>q.status==="unknown").map(q=>q.name);
  if(cpu===null) unknown.push(db.fresh&&db.data?.cpu_counter ? "DB CPU 비교 표본 부족 또는 카운터 초기화" : "DB CPU 지표 미관측 또는 갱신 지연");
  if(!db.fresh||numberOrNull(db.data?.connections)===null||!(numberOrNull(db.data?.max_connections)>0)) unknown.push("DB 연결 수 또는 최대 연결 수 미관측");
  if(!db.fresh||numberOrNull(db.data?.memory_available_bytes)===null||!(numberOrNull(db.data?.memory_total_bytes)>0)) unknown.push("DB 메모리 지표 미관측");
  // 1.3.0(V79:T-43): 왕복 확인이 정상이면 표본 경로가 살아 있으므로 표본이 없는 것은 요청이 적은 것이다(사고 요청은 모두 보낸다). 참고 사항으로 둔다.
  // 왕복 확인이 실패·확인 불가이면 1.2.1 과 같이 확인되지 않은 항목이다.
  const quietTraffic=telemetryStatus!=="ok"&&roundtrip.status==="ok";
  if(telemetryStatus!=="ok"&&!quietTraffic) unknown.push("앱 요청 표본 미관측 또는 갱신 지연");
  // 1.5.0(V22.9.94 R-4): 예약 실행 기록을 받은 적이 있는데 130분 넘게 새로 받지 못하면 확인되지 않은 항목이다(기록이 아예 없으면 앱 V22.9.94 전이라 넣지 않는다).
  if(cron.status==="stale") unknown.push(`앱 예약 실행 기록 확인 지연(${cron.error_code})`);
  // 1.1.0: p95 표본 부족은 낮은 트래픽에서 정상이다. "확인 불가"가 아니라 참고 사항으로 둔다(예전에는 이 둘 때문에 전체 상태가 늘 확인 불가였다).
  const notes=[];
  if(quietTraffic) notes.push(`${telemetryStatus==="stale"?"최근 1시간":"최근 24시간"} 앱 요청 표본 없음(왕복 확인 정상 — 표본 경로는 살아 있고 요청이 적습니다)`);
  if(skillP95===null) notes.push("카카오 p95 표본 부족(하루 무작위 표본 30건 미만)");
  if(percentileIndex(tele.web_random)===null) notes.push("웹 p95 표본 부족(하루 무작위 표본 30건 미만)");
  if(planStale) { notes.push(`요금제 확인 기록이 7일을 넘었습니다(마지막 확인 ${String(plans.verified_at||"").slice(0,10)||"없음"}). 마지막 확인 요금제의 한도로 비교합니다.`); alerts.push({status:"warning",title:"요금제 확인 기록 만료",message:"공식 Billing 에서 Workers·Supabase 요금제를 다시 확인하고 관제 화면에 저장하세요. 그동안은 마지막 확인 요금제의 한도로 비교합니다."}); }
  if(!cfFresh||numberOrNull(cf.data?.app.requests)===null) unknown.push("앱 Worker 공급자 지표 미관측");
  // 1.1.0: 알림 발송·토큰 만료 상태. 두 수집기는 행이 없으면(아직 한 번도 돌지 않음) 조용히 넘기고, 있으면 다른 수집기와 같이 본다.
  const delivery=states.alerts?{status:states.alerts.status,error_code:states.alerts.error_code,last_success_at:states.alerts.last_success_at,last_attempt_at:states.alerts.last_attempt_at,data:states.alerts.data}:{status:"not_connected",error_code:null,last_success_at:null,last_attempt_at:null,data:null};
  const tokenData=states.token?.data||null;
  const tokenDaysLeft=tokenData?.expires_on&&Number.isFinite(Date.parse(tokenData.expires_on))?Math.floor((Date.parse(tokenData.expires_on)-now)/DAY):null;
  if(tokenData&&tokenData.status!=="active") alerts.push({status:"critical",title:"Cloudflare 분석 토큰 비활성",message:`토큰 상태가 ${tokenData.status}입니다. 새 토큰(Account Analytics Read)을 만들어 CF_ANALYTICS_TOKEN 을 교체하세요.`});
  else if(tokenDaysLeft!==null&&tokenDaysLeft<=30) alerts.push({status:tokenDaysLeft<=7?"critical":"warning",title:"Cloudflare 분석 토큰 만료 임박",message:`${String(tokenData.expires_on).slice(0,10)} 만료(D-${Math.max(0,tokenDaysLeft)})입니다. 새 토큰을 만들어 CF_ANALYTICS_TOKEN 을 교체하세요.`});
  const stateLabels={cloudflare:"Cloudflare 수집",database:"DB 수집",uptime:"접속 검사",supabase_plan:"요금제 자동 확인",d1:"관제 저장소 사용량 수집",token:"분석 토큰 만료 확인",alerts:"알림 발송"};
  for(const [name,state] of Object.entries(states)) if(!state.fresh&&!(name==="supabase_plan"&&sbPlan!=="unknown")&&!(name==="token"&&state.status==="stale"&&tokenData)) unknown.push(name==="alerts"&&state.error_code==="not_connected"?"알림 발송 채널 미연결(ALERT_TO 또는 ALERT_WEBHOOK_URL)":`${stateLabels[name]||name}${state.error_code?`(${state.error_code})`:""}`);
  // 1.8.0(V22.9.126): 한 채널만 닿은 발송은 성공으로 적혀 실패한 채널이 숨었다. 다음 발송까지, 길어야 24시간 확인되지 않은 항목에 남긴다.
  const partial=states.alerts?.fresh&&Array.isArray(states.alerts.data?.failures)?states.alerts.data.failures.filter(item=>typeof item==="string").slice(0,4):[];
  const partialAt=Date.parse(states.alerts?.data?.failures_at||"");
  if(partial.length&&Number.isFinite(partialAt)&&now-partialAt<DAY) unknown.push(`알림 발송 일부 채널 실패(${partial.join(" ")} · ${kstText(partialAt)} 발송)`);
  // 1.8.0(V22.9.126 FC-29): 끊긴 실행이 남긴 ‘보내는 중’ 메일은 닿은 것이 확정될 때까지 보인다.
  for(const record of settings.filter(row=>String(row.key).startsWith("alert:")).map(row=>{ try { return JSON.parse(row.value); } catch(_) { return null; } }).filter(record=>record?.attempt&&Number.isFinite(Date.parse(record.attempt.at||""))).slice(0,3))
    unknown.push(`알림 발송 미확인(${record.attempt.kind==="recovery"?"[해소] ":""}${record.title} · ${kstText(Date.parse(record.attempt.at))} 시도)`);
  // 1.4.0(V22.9.82): 이용 현황은 화면 범위에서만 읽는다(알림 판정 범위는 null). 위에서 상태·경고·확인되지 않은 항목을 다 정한 뒤 붙이므로 그 판정을 바꾸지 않는다.
  const usage=alerting?null:await usageSummary(env,now,settings.find(row=>row.key==="usage"));
  // 2.0.0: 시간별 묶음(화면 범위만). 판정을 다 정한 뒤 붙이므로 상태·경고·확인되지 않은 항목을 바꾸지 않는다.
  const hourly=alerting?null:await hourlyHistory(env,now);
  return {version:MONITOR_VERSION,scope:alerting?"alerts":"full",generated_at:new Date(now).toISOString(),status:alerts.some(a=>a.status==="critical")?"critical":alerts.some(a=>a.status==="upgrade")?"upgrade":alerts.length?"warning":unknown.length?"unknown":"normal",plans:{cloudflare:cfPlan,supabase:sbPlan,verified_at:plans.verified_at,stale:planStale},states,quotas,alerts,unknown,notes,
    delivery:{...delivery,channels:[env.ALERT_EMAIL&&env.ALERT_TO?"email":null,env.ALERT_WEBHOOK_URL?"webhook":null].filter(Boolean)},
    token:{status:tokenData?.status||null,expires_on:tokenData?.expires_on||null,days_left:tokenDaysLeft,checked_at:states.token?.last_success_at||null},
    database:{cpu_percent:cpu,connections:db.fresh?numberOrNull(db.data?.connections):null,max_connections:db.fresh?numberOrNull(db.data?.max_connections):null,memory_used_percent:db.fresh&&numberOrNull(db.data?.memory_available_bytes)!==null&&db.data?.memory_total_bytes?100*(1-db.data.memory_available_bytes/db.data.memory_total_bytes):null},
    application:{telemetry_status:telemetryStatus,last_observed_at:lastObserved===null?null:new Date(lastObserved).toISOString(),random_samples:tele.random,skill_random_samples:tele.skill_random,skill_p95_ms:skillP95,web_p95_ms:tele.web_p95,incident_count:tele.incidents,recent:tele.recent,truncated:tele.count===1000,sample_rate:0.02,sample_bucket_max_per_kind:10,provider_requests:cfFresh?cf.data.app.requests:null,provider_runtime_errors:cfFresh?cf.data.app.errors:null,roundtrip,
      // 2.0.0 화면 전용 칸(알림 판정 범위에는 싣지 않는다): 웹 표본 수·실패 수·가운데값·응답 시간 점 그래프 자료.
      ...(alerting?{}:{web_random_samples:tele.web_random,failure_count:tele.failures,skill_p50_ms:tele.skill_p50??null,web_p50_ms:tele.web_p50??null,points:tele.points||[]})},
    cron,
    usage,
    hourly_fields:alerting?null:HOURLY_FIELDS,latency_edges:alerting?null:LATENCY_EDGES,hourly_state:hourly?.state??null,hourly_json:hourly?.json??null,
    database_history:history.filter((_,i)=>i%Math.max(1,Math.ceil(history.length/48))===0).map(r=>({at:r.at,value:r.value})),
    pricing:{verified_at:PRICING_VERIFIED_AT,workers_base_usd:5,supabase_pro_base_usd:25,currency:"USD",estimate_complete:false,note:"사용량 기반 추가 요금, CPU 합계, 추가 프로젝트·컴퓨트, 세금과 환율을 포함한 실제 청구액은 공식 Billing에서 확인해야 합니다."},
    limitations:["Cloudflare 관제와 앱은 같은 계정의 요청 한도 및 플랫폼 장애를 공유합니다.","GraphQL 집계는 샘플링·반영 지연이 있을 수 있으며 청구서 수치와 차이가 날 수 있습니다.","앱 요청은 2% 무작위 표본과 별도 오류 표본을 수집합니다. 저장은 계정 전체에서 5분마다 유형별 최대 10건으로 제한되며 누락이 발생할 수 있습니다.","관제는 5분마다 DB 수집 요청에 왕복 확인을 실어 앱이 같은 전송으로 확인 표본 하나를 보내게 합니다. 이 표본은 요청 표본 수·p95·실패 수에 넣지 않으며, 왕복 확인을 지원하지 않는 앱(V22.9.80 까지)에서는 확인 불가로 보입니다.","앱 지연은 무작위 표본에서 산출합니다. 표본 30건 미만이면 p95를 산출하지 않습니다.","DB 성장 예측은 최소 3개 표본과 2일 이상의 기록이 쌓인 뒤 표시합니다.","수동 청구 사용량은 24시간 뒤 확인 불가로 전환합니다. 원문 발화·사용자·가계부·거래 값은 관제에 저장하지 않습니다.","이용 현황은 앱이 DB 에서 센 합계 숫자만 한 시간에 한 번 받아 달마다 마지막 값을 24개월 보관합니다. 전체 상태·경고·확인되지 않은 항목에는 넣지 않습니다.","앱 예약 실행(매일 09:10 KST) 기록은 이용 현황을 묻는 요청으로 한 시간에 한 번 받습니다. 마지막 실행이 실패·일부 처리이거나 26시간 넘게 새 실행이 없으면 주의로 알리고(같은 경고는 24시간에 한 번), 130분 넘게 기록을 새로 받지 못하면 확인되지 않은 항목으로 보입니다. 앱 V22.9.93 이하는 이 기록을 보내지 않습니다.","시간별 그래프(2.0.0)는 5분 수집 기록을 매시 15분 이후에 한 시간씩 묶어 만들므로 최대 약 75분 늦게 보이고, 날짜 줄을 40일 보관합니다. UTC 23시(KST 08시)는 55분 관측을 60분으로 환산하고, Cloudflare 집계 수정으로 누계가 줄어든 시간은 비웁니다.","응답 시간 분포와 하루 백분위는 7일 보관하는 2% 무작위 요청 표본만 씁니다(하루 30건 미만이면 계산하지 않습니다). 계정 전체 요청과 D1 값에는 관제와 다른 Worker 가 포함됩니다."]};
}

async function manualUsage(request,env) {
  const body=await requestJson(request);
  if(!["egress","cached_egress","storage"].includes(body.key)||body.scope!=="organization") return json({ok:false,error:"invalid_usage_scope"},400);
  const value=numberOrNull(body.value);
  const start=Date.parse(body.period_start);
  const end=Date.parse(body.period_end);
  if(value===null||value>1024**5||![start,end].every(Number.isFinite)||end<=start||end-start>35*DAY||Date.now()<start||Date.now()>=end) return json({ok:false,error:"invalid_usage_period"},400);
  await env.MONITOR_DB.prepare("INSERT INTO manual_usage(key,value,period_start,period_end,verified_at,scope) VALUES(?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,period_start=excluded.period_start,period_end=excluded.period_end,verified_at=excluded.verified_at,scope=excluded.scope").bind(body.key,value,new Date(start).toISOString(),new Date(end).toISOString(),new Date().toISOString(),"organization").run();
  return json({ok:true});
}

// ── 1.1.0 알림 발송 ────────────────────────────────────────────────────────────
// 경고는 그동안 관리자가 화면을 열 때만 계산됐다. 이제 매 수집 뒤 summary() 를 돌려 새 경고를 이메일(send_email 바인딩)과
// 웹훅으로 보낸다. 같은 경고는 등급별 간격 안에서 다시 보내지 않고, 긴급 경고가 사라지면 "해소"를 한 번 보낸다.
// 발송 기록은 D1 settings 의 alert:* 행이며, 발송에 실패하면 기록을 남기지 않아 다음 수집 때 다시 시도한다.
const ALERT_RESEND_MS={critical:6*3600000,upgrade:12*3600000,warning:24*3600000};
const ALERT_LABELS={critical:"긴급",upgrade:"전환 검토",warning:"주의"};
// 1.2.0(V44:G-3): 경고가 임계값 근처에서 깜빡이면(5분마다 실패·정상) 예전에는 정상 한 번에 기억 행을 지워 다음 실패를 새 경고로
// 보냈다(긴급 1시간 12통, DB CPU 86%·84% 주의 6통). 이제 해소는 5분 수집 3번 연속(10분 이상) 정상일 때만 판정하고, 해소된
// 뒤에도 기억 행과 마지막 발송 시각을 남겨 같은 경고를 등급별 간격 안에 다시 보내지 않는다. 등급이 오르면 바로 보낸다.
// '해소'를 알린 뒤 다시 생기면 운영자가 해소를 믿고 있으므로 한 번 더 보낸다. '해소'는 경고 메일을 보낸 긴급 경고에만, 같은
// 경고마다 6시간에 한 번 보내고(그 사이 다시 해소되면 6시간이 지나 아직 정상일 때 보낸다), 간격이 지난 해소 기록은 지운다.
const ALERT_RECOVERY_CHECKS=3;
const ALERT_RECOVERY_MIN_MS=10*60000;
const ALERT_RANK={warning:1,upgrade:2,critical:3};
// 1.8.0(V22.9.126 FC-29): 예전에는 보낸 뒤에야 기록해, 끊긴 실행 뒤 같은 메일을 5분마다 보내거나 모든 채널 실패 때 5분마다 다시 시도했다.
// 이제 보내기 전에 ‘보내는 중’(attempt)을 쓰고 닿으면 확정한다. 확정 안 된 메일은 15분 뒤부터 간격을 두 배씩 늘려 그 등급의 다시 보내는 간격
// (해소는 긴급 6시간)까지 다시 보낸다(3차). 경고마다 따로 세므로, 끊긴 메일 한 통에 경고가 여럿 실렸으면 경고마다 많아야 1통씩 중복될 수 있다.
const ALERT_RETRY_FIRST_MS=15*60000;
const ALERT_HOLD_MS=15*60000;
const ALERT_HOLD_KEY="alert:hold";
const kstText=at=>new Date(at+9*3600000).toISOString().replace("T"," ").slice(0,16)+" KST";
function alertKey(title) { let hash=2166136261; for(const c of String(title)) hash=Math.imul(hash^c.charCodeAt(0),16777619); return `alert:${(hash>>>0).toString(16)}`; }
function base64Utf8(text) { const bytes=new TextEncoder().encode(text); let binary=""; for(let i=0;i<bytes.length;i+=0x4000) binary+=String.fromCharCode(...bytes.subarray(i,i+0x4000)); return btoa(binary); }
export function rawAlertEmail({from,to,subject,text,now}) {
  const domain=String(from).split("@")[1]||"localhost";
  return [`From: ${from}`,`To: ${to}`,`Subject: =?UTF-8?B?${base64Utf8(subject)}?=`,`Date: ${now.toUTCString()}`,`Message-ID: <${crypto.randomUUID()}@${domain}>`,"MIME-Version: 1.0","Content-Type: text/plain; charset=utf-8","Content-Transfer-Encoding: base64","",base64Utf8(text).replace(/.{76}/g,"$&\r\n"),""].join("\r\n");
}
export function renderAlertText(result,due,recovered,now,origin="") {
  const lines=[`말해가계부 관제 ${kstText(now.getTime())} · 전체 상태 ${ALERT_LABELS[result.status]||result.status}`,""];
  for(const alert of due) lines.push(`[${ALERT_LABELS[alert.status]||alert.status}] ${alert.title}${alert.again?" · 해소 뒤 다시 생김":""}`,`  ${alert.message}`);
  // 1.8.0(V22.9.126 FC-29 3차): 확정되지 않은 긴급 메일 뒤의 해소는 앞선 경고 메일이 닿았는지 모른다고 적는다(받지 못한 경고의 해소일 수 있다).
  for(const prev of recovered) { const resolvedAt=Date.parse(prev.resolved_at||""); lines.push(`[해소] ${prev.title}${Number.isFinite(resolvedAt)&&now.getTime()-resolvedAt>=300000?` · ${kstText(resolvedAt)}부터 정상`:""}${prev.unconfirmed?" · 앞선 경고 메일은 발송이 확인되지 않았습니다":""}`); }
  if(result.unknown?.length) lines.push("",`확인되지 않은 항목: ${result.unknown.join(", ")}`);
  lines.push("",`관제 화면: ${origin?`${origin}/ops-monitor`:"/ops-monitor"}`,"이 메일은 5분 수집마다 새 경고가 있을 때만 발송되며, 같은 경고는 긴급 6시간·전환 검토 12시간·주의 24시간 안에 다시 보내지 않습니다(등급이 오르거나, 해소를 알린 뒤 다시 생기면 보냄). 해소는 5분 수집 3번 연속(10분 이상) 정상일 때 판정하며, 긴급 경고의 해소는 같은 경고마다 6시간에 한 번 알립니다.");
  return lines.join("\n");
}
async function sendAlertEmail(env,subject,text,now) {
  const from=env.ALERT_FROM||`monitor@${new URL(env.APP_ORIGIN).hostname}`;
  const raw=rawAlertEmail({from,to:env.ALERT_TO,subject,text,now});
  let message={from,to:env.ALERT_TO,raw};
  try { const mod=await import("cloudflare:email"); message=new mod.EmailMessage(from,env.ALERT_TO,raw); } catch(_) { /* Node 검사: 바인딩 흉내가 평범한 객체를 받는다 */ }
  await env.ALERT_EMAIL.send(message);
}
// 1.8.0(V22.9.126 FC-29): 관제 몫 CPU 초과 = 계정 전체 − 앱. 창이 오늘(UTC)이 아니거나(0시 직후는 전날 창) 계정·앱 값이 없으면
// 판단하지 않는다(null) — 앱 행이 비면 계정 전체가 관제 몫으로 잘못 잡혔다.
function monitorCpuLimitErrors(cf,now) {
  if(!cf?.fresh||cf.data?.period_start?.slice(0,10)!==new Date(now).toISOString().slice(0,10)) return null;
  const total=numberOrNull(cf.data?.today?.cpu_limit_errors), app=numberOrNull(cf.data?.app?.cpu_limit_errors);
  return total===null||app===null?null:total-app;
}
// Missing alerts are not proof of recovery: an errored or stale collector removes its alerts too.
// Keep its dedupe record until that same source supplies fresh, healthy measurements.
function alertRecoveryConfirmed(result,title) {
  const quota=result.quotas.find(item=>item.name===title);
  if(quota) return quota.status==="normal";
  const cf=result.states.cloudflare;
  const db=result.states.database;
  const uptime=result.states.uptime;
  const token=result.states.token;
  const below=(value,limit)=>numberOrNull(value)!==null&&value<limit;
  switch(title) {
    case "Workers 런타임 오류 증가":
      return cf.fresh&&numberOrNull(cf.data?.hour.requests)!==null&&numberOrNull(cf.data?.hour.errors)!==null&&(cf.data.hour.errors===0||(cf.data.hour.requests>0&&cf.data.hour.errors/cf.data.hour.requests<0.01));
    case "앱 Worker 런타임 오류(오늘)": return cf.fresh&&below(result.application.provider_runtime_errors,3);
    case "앱 Worker의 CPU 제한 초과": return cf.fresh&&cf.data?.app.cpu_limit_errors===0;
    case "관제 Worker의 CPU 제한 초과": { const count=monitorCpuLimitErrors(cf,Date.parse(result.generated_at)); return count!==null&&count<=0; }
    case "앱 Worker의 리소스 제한 초과": return cf.fresh&&cf.data?.app.resource_limit_errors===0;
    case "서비스 접속 또는 DB 준비 상태 실패": return uptime.fresh&&uptime.data?.checks?.length>0&&uptime.data.checks.every(check=>check.ok===true);
    case "DB CPU 사용률 상승": return db.fresh&&below(result.database.cpu_percent,85);
    case "DB 연결 수 포화 위험": return db.fresh&&numberOrNull(result.database.connections)!==null&&result.database.max_connections>0&&result.database.connections/result.database.max_connections<0.85;
    case "카카오 응답 지연": return result.application.telemetry_status==="ok"&&below(result.application.skill_p95_ms,3500);
    case "최근 처리 실패 기록": return result.application.telemetry_status==="ok"&&result.application.incident_count===0;
    case "앱 요청 표본 전송 실패": return result.application.roundtrip?.status==="ok";
    // 1.5.0(V22.9.94 R-4): 새로 받은(130분 안) 기록이 정상일 때만 해소 쪽으로 센다. 확인 지연·누락은 해소가 아니다.
    case "앱 예약 실행 실패":
    case "앱 예약 실행 일부 처리": return result.cron?.fresh===true&&result.cron.status==="ok";
    case "앱 예약 실행 누락": return result.cron?.fresh===true&&result.cron.missed===false;
    case "요금제 확인 기록 만료": return !result.plans.stale&&Number.isFinite(Date.parse(result.plans.verified_at))&&result.plans.cloudflare!=="unknown"&&result.plans.supabase!=="unknown";
    case "Cloudflare 분석 토큰 비활성": return token?.fresh&&token.data?.status==="active";
    case "Cloudflare 분석 토큰 만료 임박": return token?.fresh&&token.data?.status==="active"&&(token.data.expires_on===null||result.token.days_left>30);
    default: return false;
  }
}
export async function deliverAlerts(env,now=new Date()) {
  const channels=[env.ALERT_EMAIL&&env.ALERT_TO?"email":null,env.ALERT_WEBHOOK_URL?"webhook":null].filter(Boolean);
  if(!channels.length) throw new Error("not_connected");
  const result=await summary(env,now.getTime(),{alerting:true});
  const at=now.getTime();const stamp=now.toISOString();
  const time=value=>{ const parsed=Date.parse(value||""); return Number.isFinite(parsed)?parsed:null; };
  const active=result.alerts.filter(alert=>ALERT_RESEND_MS[alert.status]);
  const rows=(await env.MONITOR_DB.prepare("SELECT key,value FROM settings WHERE key LIKE 'alert:%'").all()).results;
  const remembered=new Map(rows.map(row=>{ try { return [row.key,JSON.parse(row.value)]; } catch(_) { return [row.key,{}]; } }));
  const statements=[];
  const put=(key,record)=>env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(key,JSON.stringify(record));
  const drop=key=>env.MONITOR_DB.prepare("DELETE FROM settings WHERE key=?").bind(key);
  const save=(key,record)=>statements.push(put(key,record));
  // 1.8.0(V22.9.126 FC-29): mail = 이번 메일에 실을 것(보내는 중 trying · 닿으면 done · 모든 채널 실패 때 revert · 기다릴 때 held).
  const mail=[];
  const holdRecord=remembered.get(ALERT_HOLD_KEY)||null;
  remembered.delete(ALERT_HOLD_KEY);
  const failedAt=time(holdRecord?.at);
  const hold=failedAt!==null&&at-failedAt<ALERT_HOLD_MS;
  // 1.8.0(V22.9.126 FC-29 3차): 간격 15·30·60·120…분은 그 등급의 다시 보내는 간격에서 멈춘다(2차는 60분마다 끝없이 — 주의도 하루 24통까지 갔다).
  const retryDue=attempt=>{ const tried=time(attempt?.at); return tried!==null&&at-tried>=Math.min(ALERT_RETRY_FIRST_MS*2**(Math.max(Number(attempt.n)||1,1)-1),ALERT_RESEND_MS[attempt.kind==="recovery"?"critical":attempt.status]||ALERT_RESEND_MS.warning); };
  for(const alert of active) {
    const key=alertKey(alert.title);
    const previous=remembered.get(key);
    remembered.delete(key);
    // 1.8.0(V22.9.126 FC-29): sent_at·recovered_at·status 는 닿은 것이 확정된 메일만 뜻한다(보내는 중인 메일은 attempt 에만 적는다).
    const sentAt=time(previous?.sent_at);
    const recoveredAt=time(previous?.recovered_at);
    // 마지막으로 보낸 메일이 '해소'였다면 운영자는 해소를 믿고 있다. 다시 생긴 것을 한 번 알린다.
    const again=sentAt!==null&&recoveredAt!==null&&recoveredAt>=sentAt;
    const attempt=previous?.attempt;
    const rank=ALERT_RANK[alert.status]||0;
    const reset=previous&&(previous.resolved_at||previous.ok)?{...previous,resolved_at:null,ok:0,ok_since:null}:null;
    // 1.8.0(V22.9.126 FC-29 3차): 오른 등급의 메일이 확정되지 않은 채 등급이 확정된 등급 이하로 내려오면, 확정된 메일의 간격 안에서는
    // 그 시도를 버리고 보내지 않는다(2차는 이미 받은 주의를 15분 뒤 다시 보냈다).
    if(attempt?.kind==="alert"&&(ALERT_RANK[attempt.status]||0)>rank&&sentAt!==null&&!again&&at-sentAt<ALERT_RESEND_MS[alert.status]&&rank<=(ALERT_RANK[previous.status]||0)) {
      const {attempt:_,...kept}=reset||previous;
      save(key,kept);
      continue;
    }
    // 1.8.0(V22.9.126 FC-29): 확정 안 된 경고 메일은 간격마다(등급이 오르면 바로) 다시 보낸다. 확정 안 된 해소 메일 뒤 다시 생긴 경고는 바로 알린다.
    const send=attempt?.kind==="alert"?rank>(ALERT_RANK[attempt.status]||0)||retryDue(attempt):attempt?.kind==="recovery"||sentAt===null||again||at-sentAt>=ALERT_RESEND_MS[alert.status]||rank>(ALERT_RANK[previous.status]||0);
    if(!send) {
      // 간격 안: 보내지 않는다. 진행 중이던 해소 판정(연속 정상)만 처음으로 되돌린다.
      if(reset) save(key,reset);
      continue;
    }
    const settled={title:alert.title,status:previous?.status??null,sent_at:previous?.sent_at??null,resolved_at:null,ok:0,ok_since:null,recovered_at:previous?.recovered_at??null};
    const n=attempt?.kind==="alert"&&rank<=(ALERT_RANK[attempt.status]||0)?(Number(attempt.n)||1)+1:1;
    mail.push({key,alert:again?{...alert,again:true}:alert,rank,revert:previous||null,held:reset,trying:{...settled,attempt:{kind:"alert",at:stamp,n,status:alert.status}},done:{...settled,status:alert.status,sent_at:stamp}});
  }
  for(const [key,previous] of remembered) {
    let record=previous;
    let resolvedNow=false;
    if(!record?.resolved_at) {
      // 사라진 경고도 같은 출처의 새 정상 측정이 있어야 해소 쪽으로 센다(수집 오류·지연은 세지 않고 되돌리지도 않는다).
      if(!alertRecoveryConfirmed(result,record?.title)) continue;
      const ok=(Number(record.ok)||0)+1;
      const okSince=time(record.ok_since)??at;
      if(ok<ALERT_RECOVERY_CHECKS||at-okSince<ALERT_RECOVERY_MIN_MS) { save(key,{...record,ok,ok_since:new Date(okSince).toISOString()}); continue; }
      record={...record,ok:0,ok_since:null,resolved_at:stamp};
      resolvedNow=true;
    }
    let changed=false;
    const sentAt=time(record.sent_at);
    const recoveredAt=time(record.recovered_at);
    const confirmedOwed=record.status==="critical"&&sentAt!==null&&!(recoveredAt!==null&&recoveredAt>=sentAt);
    // 1.8.0(V22.9.126 FC-29): 해소된 경고의 확정 안 된 경고 메일은 버린다. 3차: 긴급이었으면 닿았을 수 있어(보낸 뒤 끊김) ‘[해소]’ 를 한 번
    // 보내되 앞선 경고 메일이 확인되지 않았다고 적는다(unconfirmed). 주의·전환 검토는 예전처럼 조용히 버린다.
    if(record.attempt?.kind==="alert") {
      const {attempt:dropped,...rest}=record;
      record=dropped.status==="critical"&&!confirmedOwed&&!(recoveredAt!==null&&recoveredAt>=(time(dropped.at)??0))?{...rest,unconfirmed:dropped.at}:rest;
      changed=true;
    }
    const owed=confirmedOwed||Boolean(record.unconfirmed);
    let attempt=record.attempt?.kind==="recovery"?record.attempt:null;
    // 1.8.0(V22.9.126 FC-29 3차): 출처 수집이 멈춰 확인할 수 없는 해소 메일 시도는 24시간 뒤 버린다(화면의 ‘발송 미확인’ 이 영영 남지 않게).
    // 해소를 알릴 몫(owed)은 남아, 그 출처가 다시 정상을 보이면 보낸다.
    if(attempt&&at-(time(attempt.at)??0)>=DAY) { const {attempt:_,...rest}=record; record=rest; attempt=null; changed=true; }
    // 1.8.0(V22.9.126 FC-29): 확정 안 된 해소 메일은 경고와 같은 간격으로, 아직 정상일 때 다시 보낸다.
    if(attempt?retryDue(attempt)&&alertRecoveryConfirmed(result,record.title):owed&&(recoveredAt===null||at-recoveredAt>=ALERT_RESEND_MS.critical)&&(resolvedNow||alertRecoveryConfirmed(result,record.title))) {
      const {attempt:_,...settled}=record;
      const {unconfirmed:__,...cleared}=settled;
      mail.push({key,record:settled,revert:record,held:resolvedNow||changed?record:null,trying:{...settled,attempt:{kind:"recovery",at:stamp,n:attempt?(Number(attempt.n)||1)+1:1}},done:{...cleared,recovered_at:stamp}});
    } else if(!attempt&&!owed&&at-Math.max(sentAt??0,recoveredAt??0)>=(ALERT_RESEND_MS[record.status]||ALERT_RESEND_MS.warning)) statements.push(drop(key));
    else if(resolvedNow||changed) save(key,record);
  }
  // 1.8.0(V22.9.126 FC-29): 모든 채널이 실패한 뒤 15분은 같은 메일을 다시 시도하지 않는다. 그 메일에 없던 경고나 더 높은 등급이 생기면
  // 기다리지 않고 기다리던 것도 함께 보낸다(등급이 오르면 바로 보내는 규칙이 앞선다). 기다리는 동안은 발송 실패로 둔다.
  const heldRanks=holdRecord?.ranks&&typeof holdRecord.ranks==="object"?holdRecord.ranks:{};
  const blocked=hold&&mail.length>0&&!mail.some(item=>item.alert&&item.rank>(Number(heldRanks[item.key])||0));
  if(!mail.length||blocked) {
    for(const item of blocked?mail:[]) if(item.held) save(item.key,item.held);
    if(holdRecord&&!hold) statements.push(drop(ALERT_HOLD_KEY));
    if(statements.length) await env.MONITOR_DB.batch(statements);
    if(blocked) throw new Error(`delivery_failed ${String(holdRecord?.codes||"")}`);
    // 1.8.0(V22.9.126): 한 채널만 닿은 발송의 실패 채널은 24시간까지 이어 적는다(조용한 실행이 덮어 숨기지 않고, 고친 뒤 영영 남지 않게).
    const last=result.states.alerts?.data;
    const lastFailedAt=time(last?.failures_at);
    const carried=lastFailedAt!==null&&at-lastFailedAt<DAY&&Array.isArray(last?.failures)?last.failures.filter(item=>channels.includes(String(item).split(":")[0])):[];
    return {channels,sent:0,recovered:0,active:active.length,status:result.status,...(carried.length?{failures:carried,failures_at:last.failures_at}:{})};
  }
  const due=mail.filter(item=>item.alert).map(item=>item.alert);
  const recovered=mail.filter(item=>item.record).map(item=>item.record);
  const counts=["critical","upgrade","warning"].map(status=>`${ALERT_LABELS[status]} ${due.filter(a=>a.status===status).length}`).join(" · ");
  const subject=`[말해가계부 관제] ${due.length?counts:"해소 "+recovered.length}${recovered.some(prev=>prev.unconfirmed)?" (앞선 경고 메일 발송 미확인)":""}`;
  const text=renderAlertText(result,due,recovered,now,env.APP_ORIGIN||"");
  // 1.8.0(V22.9.126 FC-29): 보내기 전에 ‘보내는 중’ 기록부터 쓴다. 이 쓰기가 실패해도 메일은 보내고 보낸 뒤 한 번 더 써 본다(1.7.0 순서).
  let unrecorded=null;
  try { await env.MONITOR_DB.batch([...statements,...mail.map(item=>put(item.key,item.trying))]); }
  catch(error) { unrecorded=failureCode(error); console.error(`monitor alert record failed: ${unrecorded}`); }
  const delivered=[];const failures=[];
  const channelFailed=(channel,error)=>{ const code=failureCode(error); failures.push(`${channel}:${code}`); console.error(`monitor alert ${channel} failed: ${code} — ${String(error?.message||error).replace(/\s+/g," ").slice(0,200)}`); };
  if(channels.includes("email")) { try { await sendAlertEmail(env,subject,text,now); delivered.push("email"); } catch(error) { channelFailed("email",error); } }
  if(channels.includes("webhook")) { try { const response=await fetch(env.ALERT_WEBHOOK_URL,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:`${subject}\n${text}`}),signal:AbortSignal.timeout(8000)}); if(!response.ok) throw new Error(`http_${response.status}`); delivered.push("webhook"); } catch(error) { channelFailed("webhook",error); } }
  if(!delivered.length) {
    // 1.8.0(V22.9.126 FC-29): 모든 채널이 실패하면 이번 메일의 기록을 보내기 전 값으로 되돌리고, 실패 시각과 실은 경고의 등급을 alert:hold 에 남긴다.
    // 3차: 실패가 끊기지 않고 이어지는 동안(hold 행이 남아 있는 동안)은 앞선 등급과 키마다 큰 값으로 합친다(깜빡이는 경고가 15분 기다림을 깨지 않게).
    const ranks={...heldRanks};
    for(const item of mail) ranks[item.key]=Math.max(Number(ranks[item.key])||0,item.rank||0);
    try { await env.MONITOR_DB.batch([...(unrecorded===null?[]:statements),...mail.map(item=>item.revert?put(item.key,item.revert):drop(item.key)),put(ALERT_HOLD_KEY,{at:stamp,codes:failures.join(" "),ranks})]); }
    catch(error) { console.error(`monitor alert revert failed: ${failureCode(error)}`); }
    throw new Error(`delivery_failed ${failures.join(" ")}`);
  }
  // 1.8.0(V22.9.126 FC-29): 닿으면 확정한다. 확정 쓰기가 실패하면 ‘보내는 중’ 이 남아 간격 뒤 다시 보낸다. 보내기 전 쓰기가 실패했으면 여기서 처음 쓰고,
  // 이마저 실패하면 기록 없이 나간 메일을 delivery_unrecorded 로 남긴다(다음 실행이 다시 보낼 수 있다). 3차 검토 1: D1 쓰기가 계속 실패하면
  // (예: 하루 쓰기 한도) 수집 신선도를 보지 않는 경고는 1.7.0 처럼 5분마다 다시 간다 — 쓰기 없이 막을 근거가 없다(README 남는 한계).
  try { await env.MONITOR_DB.batch([...(unrecorded===null?[]:statements),...mail.map(item=>put(item.key,item.done)),...(holdRecord?[drop(ALERT_HOLD_KEY)]:[])]); }
  catch(error) { console.error(`monitor alert confirm failed: ${failureCode(error)}`); if(unrecorded!==null) throw new Error(`delivery_unrecorded ${unrecorded} sent:${delivered.join(",")}`); }
  return {channels,delivered,failures,sent:due.length,recovered:recovered.length,active:active.length,status:result.status,titles:due.map(alert=>alert.title).slice(0,10),...(failures.length?{failures_at:stamp}:{})};
}

export default {
  async scheduled(controller,env,ctx) {
    const now=new Date(Number.isFinite(Number(controller?.scheduledTime))?Number(controller.scheduledTime):Date.now());
    // 1.4.0(V22.9.82): 이용 현황은 다른 수집과 알림 발송이 끝난 뒤 묻는다(55분마다 한 번). 그 앞의 수집·발송 시간을 늦추지 않는다.
    // 2.0.0: 시간별 묶음은 맨 끝에, 이용 현황을 실제로 물은 실행에서는 건너뛴다(한 실행의 CPU 를 겹쳐 쓰지 않는다). 매시 15분 이후 실행만 돈다.
    ctx.waitUntil((async()=>{ await collect(env,now); await writeCollector(env,"alerts",()=>deliverAlerts(env,now),now); const usage=await collectUsage(env,now); if(usage?.skipped) await rollupHourly(env,now); })());
  },
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    if(url.pathname==="/health"&&request.method==="GET") return json({ok:true,version:MONITOR_VERSION,storage_configured:Boolean(env.MONITOR_DB)});
    try {
      const bearer=await bearerAllowed(request,env);
      const cookie=await cookieAllowed(request,env);
      if(url.pathname==="/session"&&request.method==="POST") {
        const form=new URLSearchParams(await readBounded(request,2048));
        const ticket=form.get("ticket")||"";
        if(!/^[a-f0-9-]{36}$/.test(ticket)||!env.MONITOR_DB) return json({ok:false,error:"invalid_ticket"},401);
        const row=await env.MONITOR_DB.prepare("DELETE FROM settings WHERE key=? RETURNING value").bind(`ticket:${ticket}`).first();
        if(!row||Number(row.value)<Date.now()) return json({ok:false,error:"expired_ticket"},401);
        const data=`${Date.now()+7*DAY}-${crypto.randomUUID()}`;
        return new Response(null,{status:303,headers:{...HEADERS,location:"/", "set-cookie":`__Host-ab_monitor=${data}.${await sign(data,env.OPS_MONITOR_TOKEN)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800`}});
      }
      if(!bearer&&!cookie) {
        if(url.pathname==="/"&&request.method==="GET") return html("<!doctype html><html lang=\"ko\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>말해가계부 관제 로그인</title><body><h1>말해가계부 종합 관제</h1><p>관리자 화면에서 관제를 열어 로그인해 주세요. 관제 세션은 앱과 별도로 7일 동안 유지됩니다.</p><a href=\"https://malhaebook.com/ops-monitor/open\">관리자 인증 후 관제 열기</a></body></html>");
        return json({ok:false,error:"admin_required"},401);
      }
      if(!env.MONITOR_DB) return json({ok:false,error:"storage_not_connected"},503);
      if(request.method!=="GET"&&!bearer&&request.headers.get("origin")!==url.origin) return json({ok:false,error:"origin_required"},403);
      if(url.pathname.startsWith("/internal/")&&!bearer) return json({ok:false,error:"internal_auth_required"},403);
      if(url.pathname==="/internal/telemetry"&&request.method==="POST") {
        const data=sanitizeTelemetry(await requestJson(request));
        let hash=2166136261; for(const c of data.id) hash=Math.imul(hash^c.charCodeAt(0),16777619);
        const slot=`${Math.floor(data.at/300000)}:${data.sample_kind}:${(hash>>>0)%10}`;
        // 1.2.0(V44:G-5): '처리 중'으로 먼저 답한 요청의 최종 결과 표본(ref = 첫 표본 id)은 첫 표본 행을 그 결과로 고친다.
        // 첫 표본이 없으면(상한·유실) 최종 결과를 첫 표본 id 로 넣는다. 그러면 늦게 도착한 "deferred" 표본은 같은 id 라 무시된다.
        // 칸(slot)은 최종 표본 자신의 id 로 정해 첫 표본과 같은 칸에 부딪혀 사라지지 않게 한다.
        if(data.ref) {
          const updated=await env.MONITOR_DB.prepare("UPDATE telemetry SET status=?,duration_ms=?,db_count=?,db_ms=?,db_failures=?,outcome=? WHERE id=? AND outcome='deferred'").bind(data.status,data.duration_ms,data.db_count,data.db_ms,data.db_failures,data.outcome,data.ref).run();
          if(Number(updated?.meta?.changes)>0) return json({ok:true},202);
        }
        await env.MONITOR_DB.prepare("INSERT OR IGNORE INTO telemetry(id,at,route,method,status,duration_ms,db_count,db_ms,db_failures,outcome,sample_kind,slot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(data.ref||data.id,data.at,data.route,data.method,data.status,data.duration_ms,data.db_count,data.db_ms,data.db_failures,data.outcome,data.sample_kind,slot).run();
        return json({ok:true},202);
      }
      if(url.pathname==="/internal/ticket"&&request.method==="POST") {
        const ticket=crypto.randomUUID();
        await env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES(?,?)").bind(`ticket:${ticket}`,String(Date.now()+60000)).run();
        return json({ok:true,ticket});
      }
      if(url.pathname==="/api/manual"&&request.method==="POST") return manualUsage(request,env);
      if(url.pathname==="/api/plans"&&request.method==="POST") {
        const data=await requestJson(request);
        if(!["free","paid","unknown"].includes(data.cloudflare)||!["free","pro","team","enterprise","unknown"].includes(data.supabase)) return json({ok:false,error:"invalid_plan"},400);
        await env.MONITOR_DB.prepare("INSERT INTO settings(key,value) VALUES('plans',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify({cloudflare:data.cloudflare,supabase:data.supabase,verified_at:new Date().toISOString()})).run();
        return json({ok:true});
      }
      if(url.pathname==="/api/summary"&&request.method==="GET") return summaryResponse(await summary(env));
      if((url.pathname==="/"||url.pathname==="/dashboard")&&request.method==="GET") return html(dashboardHtml(url.searchParams.get("base")==="/ops-monitor"?"/ops-monitor":""));
      return json({ok:false,error:"not_found"},404);
    } catch(error) {return json({ok:false,error:failureCode(error)},/invalid_|SyntaxError/.test(String(error))?400:503);}
  }
};
