import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };

const env = {
  APP_NAME: "말해가계부",
  PUBLIC_BASE_URL: "https://malhaebook.com",
  INCOMPLETE_FEATURE_QA_ENABLED: "1",
  ADMIN_API_TOKEN: "qa-kakao-skill-token",
};

function skillPayload({ userKey, groupKey = "" }) {
  return {
    intent: { id: "start-intent", name: "시작" },
    userRequest: {
      timezone: "Asia/Seoul",
      params: {},
      block: { id: "start-block", name: "시작" },
      utterance: "시작",
      lang: "ko",
      user: {
        id: userKey,
        type: "botUserKey",
        properties: {
          botUserKey: userKey,
          ...(groupKey ? { botGroupKey: groupKey } : {}),
          futureKakaoField: "unknown-fields-must-be-tolerated",
        },
      },
      futureRequestField: { enabled: true },
    },
    bot: { id: "test-bot", name: "말해가계부" },
    action: { id: "start-action", name: "시작", params: {}, detailParams: {}, clientExtra: {} },
    contexts: [],
    futureRootField: ["ignored"],
  };
}

async function callSkill(payload, { authorized = true } = {}) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (authorized) headers.authorization = `Bearer ${env.ADMIN_API_TOKEN}`;
  const response = await app.fetch(new Request("https://malhaebook.com/skill", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  }), env, {});
  return { response, data: JSON.parse(await response.text()) };
}

const blockedPayload = await callSkill(skillPayload({ userKey: "qa-blocked-v2287" }), { authorized: false });
eq(blockedPayload.response.status, 200, "unauthenticated QA-shaped skill request returns the Kakao-safe response envelope");
ok(JSON.stringify(blockedPayload.data).includes("잠시 처리 흐름을 정리"), "unauthenticated QA-shaped skill request cannot execute the test conversation");

const blockedFixture = await app.fetch(new Request("https://malhaebook.com/kakao-skill-test-payload.json"), env, {});
eq(blockedFixture.status, 404, "Kakao test fixture is hidden without authenticated QA access");
const allowedFixture = await app.fetch(new Request("https://malhaebook.com/kakao-skill-test-payload.json", {
  headers: { authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
}), env, {});
eq(allowedFixture.status, 200, "authenticated QA mode can still retrieve the Kakao test fixture");

const direct = await callSkill(skillPayload({ userKey: "qa-direct-v2287" }));
eq(direct.response.status, 200, "direct skill request succeeds");
eq(direct.data.version, "2.0", "direct response keeps Kakao version 2.0");
// V22.9.68: 1:1 시작도 버튼형 사용 설명서 첫 화면(textCard 메시지 버튼)으로 답한다.
const directButtons = (direct.data.template?.outputs || []).flatMap((o) => o?.textCard?.buttons || []);
ok(directButtons.length >= 3, "direct chat start shows the manual buttons");
ok(directButtons.every((item) => item.action === "message" && item.messageText && item.label === item.messageText), "direct start buttons are message actions whose label is the command");

const group = await callSkill(skillPayload({ userKey: "qa-group-v2287", groupKey: "qa-bot-group-v2287" }));
eq(group.response.status, 200, "group skill request with unknown future fields succeeds");
eq(group.data.version, "2.0", "group response keeps Kakao version 2.0");
ok(!Object.hasOwn(group.data.template || {}, "quickReplies"), "group response never emits unsupported quickReplies");
ok(Array.isArray(group.data.template?.outputs) && group.data.template.outputs.length >= 1, "group response has at least one output");
ok(group.data.template.outputs.length <= 3, "group response stays within the output limit");

const supported = new Set(["simpleText", "simpleImage", "textCard", "basicCard", "listCard", "itemCard"]);
ok(group.data.template.outputs.every((output) => Object.keys(output).length === 1 && supported.has(Object.keys(output)[0])), "group response only uses group-manual output components");
const groupText = group.data.template.outputs.map((output) => output?.simpleText?.text || "").join("\n");
// V22.9.65: 그룹에서 quickReplies 는 글자 목록이 아니라 textCard 세로 메시지 버튼으로 바뀐다.
// V22.9.118 독립 검토 P2: 단톡방 첫 화면 끝의 약관 안내 카드(이용약관·개인정보처리방침 링크 단추)는 선택지가 아니라서 빼고 센다.
const choiceButtons = group.data.template.outputs.filter((output) => output?.textCard?.description !== "말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.").flatMap((output) => output?.textCard?.buttons || []);
ok(!groupText.includes("선택하려면 아래 문구를 그대로 입력해 주세요."), "quick replies no longer become a typed-choice list");
// V22.9.72: 맨 아래 ‘기록하기’는 멘션 플러그인(messageText 없음)이라 메시지 버튼만 센다.
const choiceMessageButtons = choiceButtons.filter((b) => b.action === "message");
ok(choiceMessageButtons.length >= 3 && choiceMessageButtons.every((b) => b.messageText && String(b.label || "").length <= 14) && choiceButtons.every((b) => b.action === "message" || b.action === "mention"), "quick replies become tappable message buttons");
ok(choiceButtons.some((b) => b.label === "기록하기" && b.action === "mention") && choiceButtons.some((b) => b.messageText === "웹관리하기"), "start shows the manual topics as buttons");
ok(choiceButtons.some((b) => b.messageText === "함께쓰기"), "start reaches the together topic");
// V22.9.187: 맨 앞의 약관 말풍선만 가로 단추 둘(이름 8자까지)이다.
ok(group.data.template.outputs.filter((o) => o.textCard).every((o, at) => o.textCard.buttonLayout === "vertical" ? o.textCard.buttons.length <= 5 : at === 0 && o.textCard.buttonLayout === "horizontal" && o.textCard.buttons.length === 2 && o.textCard.buttons.every((b) => b.action === "webLink" && b.label.length <= 8)), "choice cards keep at most five vertical buttons");
ok(groupText.length <= 950, "group simpleText remains within the safe length");

// 카카오 심사 요청: 단톡방에서 봇만 멘션한 빈 발화는 짧은 안내와 도움말·챗봇 멘션하기 버튼으로 응답한다.
const emptyMentionPayload = (opts) => {
  const payload = skillPayload(opts);
  payload.userRequest.utterance = "@말해가계부";
  return payload;
};
const groupEmpty = await callSkill(emptyMentionPayload({ userKey: "qa-group-empty-v22941", groupKey: "qa-bot-group-empty-v22941" }));
eq(groupEmpty.response.status, 200, "group empty mention succeeds");
eq(groupEmpty.data.version, "2.0", "group empty mention keeps Kakao version 2.0");
ok(!Object.hasOwn(groupEmpty.data.template || {}, "quickReplies"), "group empty mention never emits quickReplies");
// V22.9.118(조정자 결정 2026-11-12): 약관 안내는 따로 말풍선으로 붙이지 않고 인사 카드 안에 둔다 — 말풍선 하나, 글 끝 한 줄 + ‘이용약관’ 링크 단추(맨 아래 ‘기록하기’ 앞)
// (글 길이 규칙은 아래 ‘절반 이하’ 단언 그대로 인사 카드 글 전체로 본다).
eq(groupEmpty.data.template?.outputs?.length, 1, "group empty mention is a single greeting bubble (the terms notice lives inside it)");
const emptyCard = groupEmpty.data.template.outputs[0]?.textCard;
ok(emptyCard && typeof emptyCard === "object", "group empty mention uses a textCard so plugin buttons can be attached");
ok(String(emptyCard?.description || "").split("\n").at(-1) === "이용하면 이용약관에 동의한 것으로 봐요.", "group empty mention ends its text with the one-line terms notice");
const emptyButtons = Array.isArray(emptyCard?.buttons) ? emptyCard.buttons : [];
eq(emptyButtons.length, 3, "group empty mention offers exactly three buttons");
ok(emptyButtons[1]?.label === "이용약관" && emptyButtons[1]?.action === "webLink" && /\/terms$/.test(emptyButtons[1]?.webLinkUrl || "") && emptyButtons.at(-1)?.action === "mention", "group empty mention puts the 이용약관 link right above the bottom 기록하기 mention (no URL in text)");
// V22.9.68: 도움말은 버튼형 사용 설명서를 여는 메시지 버튼이다(단톡방은 버튼 이름을 그대로 보낸다).
ok(emptyButtons.some((b) => b.action === "message" && b.label === "도움말 보기" && b.messageText === "도움말 보기"), "group empty mention has the 도움말 보기 message button that opens the manual");
ok(emptyButtons.some((b) => b.action === "mention" && b.label === "기록하기"), "group empty mention has the mention (챗봇 멘션하기) action button");
ok(emptyButtons.every((b) => String(b.label || "").length <= 8), "group empty mention button labels fit the horizontal 8-character limit");
const emptyText = `${emptyCard?.title || ""}\n${emptyCard?.description || ""}`;
ok(!emptyText.includes("선택하려면 아래 문구를 그대로 입력해 주세요."), "group empty mention drops the typed-choice list");
ok(!/https?:\/\//.test(emptyText), "group empty mention stays URL-free");
const fullStartText = [
  "안녕하세요 😊", "카카오톡에서 함께 쓰는 말해가계부입니다.", "", "먼저 가계부를 만들어 보세요!",
  "가족 생활비, 부부·커플, 모임 회비, 여행 경비처럼 용도에 맞게 만들 수 있어요.", "",
  "이미 초대코드가 있다면 기존 가계부에 바로 참여할 수 있습니다.", "",
  "선택하려면 아래 문구를 그대로 입력해 주세요.", "1. 새 가계부 만들기", "2. 초대코드로 참여", "3. 도움말",
].join("\n");
ok(emptyText.length * 2 <= fullStartText.length, "group empty mention text is at most half of the previous start guidance");

const directEmpty = await callSkill(emptyMentionPayload({ userKey: "qa-direct-empty-v22941" }));
eq(directEmpty.response.status, 200, "direct empty utterance still succeeds");
ok((directEmpty.data.template?.outputs || []).flatMap((o) => o?.textCard?.buttons || []).length >= 3, "direct empty utterance shows the manual buttons");
ok(!JSON.stringify(directEmpty.data).includes('"action":"mention"'), "1:1 chat never receives the group-only mention action");

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
eq(group.response.headers.get("x-accountbook-version"), (source.match(/const APP_VERSION = "([^"]+)"/) || [])[1], "runtime header reports the challenge and activity UX release");
const userKeyStart = source.indexOf("function getKakaoUserKey(payload)");
const userKeyEnd = source.indexOf("function getKakaoIdentityAliases", userKeyStart);
const userKeySource = source.slice(userKeyStart, userKeyEnd);
ok(userKeySource.indexOf("props.botUserKey") < userKeySource.indexOf("props.appUserId"), "botUserKey stays ahead of appUserId");
ok(userKeySource.indexOf("props.appUserId") < userKeySource.indexOf("props.plusfriendUserKey"), "plusfriendUserKey remains legacy fallback only");

console.log(`smoke_kakao_group_manual_alignment: ${checks} checks passed`);
