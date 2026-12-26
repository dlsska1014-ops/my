// V22.9.9 — 1년 캐시 자산의 내용이 바뀌면 주소도 바뀌어야 한다.
//
// 이 저장소는 CSS·JS 를 `cache-control: max-age=31536000, immutable` 로 보낸다.
// 그 약속의 뜻은 "이 주소의 바이트는 앞으로 1년간 절대 안 바뀐다" 이다. 내용을 고치고
// 주소를 그대로 두면, **이미 받아 간 브라우저는 1년 동안 옛 화면을 본다.** 새 코드가
// 배포됐는데 사용자 화면만 안 바뀌는 상태이고, 서버 응답은 정상이라 눈치채기 어렵다.
//
// ── 이 파일이 왜 생겼는지 ──
// 머리말을 조이면서 셸 CSS 와 테마 JS 의 내용을 바꿨는데, 주소를 올리지 않은 채로
// 자동 검사 4,612개가 **전부 통과했다.** 아무도 이 성질을 보고 있지 않았다는 뜻이다.
// (같은 일이 전에도 있었다 — 290 KB 의 CSS 가 옮겨 가는 동안 4,232개가 조용했다.)
//
// ── 어떻게 잡는가 ──
// 자산마다 지금 바이트의 해시를 여기 적어 둔다. 내용을 고치면 이 검사가 실패하고,
// 고치는 방법은 둘 중 하나다: 주소를 올리고 새 해시를 적거나(내용이 바뀐 경우),
// 되돌리거나. 어느 쪽이든 **사람이 한 번은 보게 된다** — 그게 이 검사의 전부다.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import app from "../src/index.js";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const ORIGIN = "https://malhaebook.com";

// 주소 → 그 주소가 지금 돌려주는 바이트의 SHA-256.
// 내용을 고쳤으면 주소의 판 번호를 올리고 여기 해시를 새로 적는다.
const PINNED = {
  // V22.9.188(외화 한 줄 — 함께 고친 결함): 공용 입력 판정(foreignCurrencyAmountIn — 나라 이름·낱말·영문 코드가 붙은 돈)이 바뀌어 그것을 인라인으로 싣는 홈 셸·홈 스크립트의 두 주소를 v229188 로 올렸다. 옛 주소 둘(운영
  // V22.9.187 의 것)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록의 옛 해시 그대로 계속 내려간다. 예산 저장 띠(v229187)·분류 규칙·월급날 보기 CSS 는 바이트가 같아 그대로다. 새 주소 둘은 아직 운영에
  // 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  "/assets/mobile-home-shell-v229188.js": "6467830620546b6a6177f669430e30c03ce97c796f1b898d8e6dc3559f548ba8",
  "/assets/mobile-home-v229188.js": "3fb5a41e2733072de6a09b7d023e947a5cc62c446a8d7a3fc6f534929d61b6c1",
  // V22.9.187(첫 10분 — 함께 고친 옛 읽기 오류): 공용 입력 판정(금액 moneyTokenSpans·구분 transactionTypeFromText·폭 접기 foldInputWidth)이 바뀌어 그것을 인라인으로 싣는 홈 셸·홈 스크립트와 공용 금액 판정을
  // 싣는 예산 저장 띠 스크립트의 세 주소를 v229187 로 올렸다. 옛 주소 셋(홈 셸·홈 스크립트 v229186 — 운영 V22.9.186, 예산 저장 띠 v229185 — V22.9.185 부터)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에
  // 남아 아래 블록의 옛 해시 그대로 계속 내려간다. 분류 규칙(v229167)·월급날 보기 CSS 는 바이트가 같아 그대로다. 세 주소는 2026-12-26 12:35 부터 운영에 나갔다.
  "/assets/mobile-home-shell-v229187.js": "fe7313d9d225e105c3d8b8e40d6cd9ed669c766ff0371100ccc76416189ca67b",
  "/assets/mobile-home-v229187.js": "f58d408b80ee9a5307c8923769419f1126eda1f426909989ebee279795fea460",
  "/assets/accountbook-budget-preview-v229187.js": "10e6005d62e4c58cd5dd79905af3d301fe9e1309b67a2dde227b7e26d0d14b81",
  // V22.9.186(평소 말 되돌림 고침): 공용 입력 판정(폭 접기 foldInputWidth·구분 transactionTypeFromText·결제수단 inputPaymentPatterns·메모 cleanInputMemo)이 바뀌어 그것을 인라인으로 싣는 홈 셸·홈 스크립트의
  // 두 주소를 v229186 으로 올렸다. 옛 주소 둘(v229185 — 운영 V22.9.185)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록의 옛 해시 그대로 계속 내려간다. 예산 저장 띠(v229185)·분류 규칙(v229167)·
  // 월급날 보기 CSS 는 바이트가 같아 그대로다. 두 주소는 2026-12-25 12:35 부터 운영에 나갔다.
  "/assets/mobile-home-shell-v229186.js": "66c930ebb124cabcb46f81b986c2a386a7ee544c9aa00bee8effa42b91527008",
  "/assets/mobile-home-v229186.js": "53d02e2e995e4afecb950dad73f33d6bdb98c32964a826fd56d33a786c32a93f",
  // V22.9.185(평소 말 그대로 적은 기록): 공용 입력 판정(날짜 quickInputDate·구분 transactionTypeFromText·결제수단 detectInputPayment·메모 cleanInputMemo·외화 foreignCurrencyAmountIn·폭 접기 foldInputWidth·
  // 금액 moneyTokenSpans)을 인라인으로 싣는 홈 셸·홈 스크립트와 공용 금액 판정을 싣는 예산 저장 띠 스크립트의 바이트가 바뀌어 세 주소를 v229185 로 올렸다. 옛 주소 셋(홈 셸·홈 스크립트 v229181 —
  // V22.9.181 부터, 예산 저장 띠 v229168 — V22.9.168 부터 앞 판까지)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록의 옛 해시 그대로 계속 내려간다. 분류 규칙(v229167)과 월급날 보기 CSS 는
  // 바이트가 같아 그대로다. 세 주소는 2026-12-24 17:53 부터 운영에 나갔다.
  "/assets/mobile-home-shell-v229185.js": "319cfd106abfc830799e44039681db658c6ae084abbfe7e0bc7499dadc7d48d9",
  "/assets/mobile-home-v229185.js": "9524750e317c4b21483c79111a460c4e72d1ffee0b2bae6fa1b95284f6373f1c",
  "/assets/accountbook-budget-preview-v229185.js": "5d39196c9ff3bc48d28cb3abada1fb2feee83c3ba2043e1a07216931b4189381",
  // V22.9.184: 소비 분석의 월급날 기준 보기 CSS(assets/payday-view-css-v229184.js — 전환 줄·정하기 칸·이동 줄·기간 요약)가 새로 생겼다. 다른 자산의 바이트는 그대로다.
  // 새 주소라 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  "/assets/payday-view-v229184.css": "edf78b6dd30f9c32eda6934fbc89aac624f59949476ca1ea7648504dce348385",
  // V22.9.181(R4 끝까지 읽지 못한 날짜·R5 끝까지 읽지 못한 금액): 공용 입력 판정(quickInputDate·explicitDateIntent·빠른 입력 조종)을 인라인으로 싣는 홈 셸·홈 스크립트의 바이트가 바뀌어 두 주소를
  // v229181 로 올렸다. 옛 주소 둘(v229168 — 운영 V22.9.168~180)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록의 옛 해시 그대로 계속 내려간다. 예산 저장 띠(v229168)와 분류 규칙
  // (v229167)은 바이트가 같아 그대로다. 새 주소 둘은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  "/assets/mobile-home-shell-v229181.js": "6968ddd5f85533c0696088e0c9e5248c68147decd0984cd85b5615d7fc16f840",
  "/assets/mobile-home-v229181.js": "3b9c6a5cd32b202a363210dd169ff9c7d2c426ff49e479198340f0a1a6e58437",
  // V22.9.168(T1 ‘환불’ 의 진행·대기 꼴·T5 긴 소수 금액 조각과 긴 숫자 줄의 판정 시간): 공용 입력 판정(transactionTypeFromText·moneyTokenSpans)을 인라인으로 싣는 홈 셸·홈 스크립트와
  // 공용 금액 판정을 싣는 예산 저장 띠 스크립트의 바이트가 바뀌어 세 주소를 v229168 로 올렸다. 옛 주소 셋(v229167 — 운영 V22.9.167)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아
  // 아래 블록의 옛 해시 그대로 계속 내려간다. 분류 규칙 자산(ab-category-rules-v229167)은 바이트가 같아 그대로다. 새 주소 셋은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의
  // 고침은 해시만 다시 적는다.
  "/assets/mobile-home-shell-v229168.js": "dc51c5c98adcfd60c4552e5920bb002b9ceb9a28b6b12d1dbd737c7d6f6339eb",
  "/assets/mobile-home-v229168.js": "2d3035e995812a6d00d5d36b06d63b9f1a392b1342b64811cd637c06ea08c8b1",
  "/assets/accountbook-budget-preview-v229168.js": "63edc53ce9cd6530f3e8f21056eed9c9e91728cb33b228700d6b2a73a7c65163",
  // V22.9.167(W1 ‘취소’ 로 끝나는 글·W2 ‘환불’ 의 부정·대기 꼴·W5 받은 돈 이름·W6 흔한 낱말·W7 모델 이름 뒤의 금액): 분류 규칙 자산, 그 규칙과 공용 입력 판정을 인라인으로 싣는 홈 셸,
  // 홈 스크립트, 공용 금액 판정(moneyTokenSpans)을 싣는 예산 저장 띠 스크립트의 바이트가 바뀌어 네 주소를 v229167 로 올렸다. 옛 주소 넷(분류 규칙·홈 셸·홈 스크립트 v229166 —
  // 운영 V22.9.166, 예산 저장 띠 v229160 — 운영 V22.9.160~166)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록의 옛 해시 그대로 계속 내려간다.
  // 새 주소 넷은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  // 검토 R1(같은 판 안의 고침): 홈 셸·홈 스크립트·예산 저장 띠가 싣는 공용 판정(incomeNounEndV229166 받은 돈 이름 R1-20·21, moneyTokenSpans 사양 단위 R1-22,
  // transactionTypeFromText 환불 꼴 R1-23~26, cancelEndAskV229167 끝 꾸밈 R1-27)이 바뀌어 세 해시를 다시 적었다(분류 규칙 자산은 그대로).
  // 검토 R2(같은 판 안의 고침): 같은 세 자산이 싣는 공용 판정(transactionTypeFromText 받은 말 R2-18·비용 말 R2-19·물건 낱말이 아닌 말 R2-25, incomeNounEndV229166 받는 쪽 이름 R2-20,
  // moneyTokenSpans 사양 단위 R2-21, cancelEndAskV229167 그림 글자 R2-25)이 바뀌어 세 해시를 다시 적었다(분류 규칙 자산은 그대로).
  "/assets/ab-category-rules-v229167.js": "c1d2cd14fd2d3f22744740a1d1c269ea09e6c9ed186f6dfe302394320740ab63",
  "/assets/mobile-home-shell-v229167.js": "e73440ea40dcfe8c36698df826c3b55b1f845d66d73c43baefc05753a1dfeab3",
  "/assets/mobile-home-v229167.js": "468cf79540f78b81eb931cc67ff7fa85425eba8f6aec4a7ec0b108264d639da2",
  "/assets/accountbook-budget-preview-v229167.js": "66055901907892bba4b104fb15a591155590313613ae716ca692a895617c6f5b",
  // V22.9.166(W1 수입 명사로 끝나는 기록·W2 분류 우선순위·W3 흔한 낱말): 분류 규칙 자산, 그 규칙과 공용 입력 판정을 인라인으로 싣는 홈 셸, 홈 스크립트의 바이트가 바뀌어
  // 세 주소를 v229166 으로 올렸다. 옛 주소 셋(v229165 — 운영 V22.9.165)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록의 옛 해시 그대로 계속 내려간다.
  // 새 주소 셋은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  "/assets/ab-category-rules-v229166.js": "fb6a6b96eb55c2d676097d966e6739616d374444da2908f3c62621c0580c1cec",
  "/assets/mobile-home-shell-v229166.js": "a10d2551fe416e0aea1c41a8c44772fd59e6f162dcc8188c51e94de51716fdb5",
  "/assets/mobile-home-v229166.js": "b1a58dac6a0031e8544a131bf5bda2bc4f54f7cf3b11c3499c5b6c7cc7b2fba4",
  // V22.9.165(W1 분류 낱말·W4 빠른 검색·W5 띄어 쓴 외화 낱말과 대출 이자 구분): 분류 규칙 자산, 그 규칙을 인라인으로 싣는 홈 셸, 홈 스크립트의 바이트가 바뀌어
  // 세 주소를 v229165 로 올렸다. 옛 주소(ab-category-rules-v229162·mobile-home-shell-v229162 — 운영 V22.9.162~164, mobile-home-v229160 — 운영 V22.9.160~164)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록들의 옛 해시 그대로 계속 내려간다. 새 주소 셋은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  // Codex 처음 검토 고침(W1 파스·W3 결제수단 말·W4 칸 사이·W5 외화와 대출 이자): 같은 판 안이라 세 주소 그대로 해시만 다시 적었다.
  // Codex 고친 부분 재검토 고침(R2-W1~W3 외화·W4·W5 대출 이자·W7 결제수단 말의 낱말 경계·W8 외과·W9 두 글자 낱말의 ends): 같은 판 안이라 세 주소 그대로 해시만 다시 적었다.
  "/assets/ab-category-rules-v229165.js": "9f24a886ab33127e485da9bdf3835e911cc2017a8376a3e3ee1dbef8369c218b",
  "/assets/mobile-home-shell-v229165.js": "c0b1200cfe3a95cbe9fc80e1885e1a00ff1df8200a49faddf8c0df057771f22d",
  "/assets/mobile-home-v229165.js": "9c27315dd57b65b760a4d2fea1bdb47c4e46e850f6f494cd6f549a76e5140602",
  // V22.9.162(음식 낱말 — 외식·카페/간식 낱말, Codex 재검토 P1-6 의 끝말 규칙 tail): 분류 규칙 자산과, 그 규칙을 인라인으로 싣는 홈 셸의 바이트가 바뀌어
  // 두 주소를 v229162 로 올렸다. 옛 주소(ab-category-rules-v22995 — 운영 V22.9.95~161, mobile-home-shell-v229160 — 운영 V22.9.160·161)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록들의 옛 해시 그대로 계속 내려간다. 새 주소 둘은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  "/assets/ab-category-rules-v229162.js": "87b967adacbe8e237a7f9ad6af9b3fad528986067d3b5681a76bebc643ca14ed",
  "/assets/mobile-home-shell-v229162.js": "ae4e40fbbf6ebd4f72e5255c4f3e0732828e6588900820e370d65cbf0518316c",
  // V22.9.160(웹 화면 스크립트 고침 — W1~W4·W6·W7·N2·K2d·V159:F-37): V5 번들·검색·알림·즐겨찾기 행 자산·홈 스크립트 두 주소(공용 입력 해석 K2d)·리포트 CSS(주간 탭 대비)·
  // 예산 미리보기 스크립트(‘계획 차액’)의 바이트가 바뀌어 주소를 v229160 으로 올렸다. 옛 주소 여덟(v229138 넷·v22979·v22937·v229151 둘 — 운영 V22.9.159 가 쓰는 주소)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록들의 옛 해시 그대로 계속 내려간다. 새 주소 여덟은 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 해시만 다시 적는다.
  "/assets/accountbook-v5-v229160.js": "16fa9b0c6234d63042238a55392800bd970786af761017aa2c5d316ee0d39128",
  "/assets/accountbook-search-v229160.js": "959b148df460a8733b8793faeeb80b66f0e90d8e42baab36e1a23286a5f2fe61",
  "/assets/accountbook-notif-v229160.js": "c99fb6d2f858e66d7dd34c9ce250f015e1e10bfa7b8d1f24a90222820d67a1c0",
  "/assets/accountbook-favrows-v229160.js": "f6b802365cfb9880de27b6c0c54008ce1b83a50333009815481f57e807d266b2",
  "/assets/mobile-home-v229160.js": "300c8e30cb3cc9e8f5b901ca23da9d86dd2c8123fc6c77cb25ed10c09184e5e5",
  "/assets/mobile-home-shell-v229160.js": "7e915d7fd910f3857cc5c5df60c7ff6cb943ed0f55b84abb1aef23923a798d09",
  "/assets/report-v229160.css": "16e85c6f16d036a9a608f63e9fff7e72cee5037a704b6fd15bb032770a12d75c",
  "/assets/accountbook-budget-preview-v229160.js": "105765f9c2065968af5b67a3e9188c3f9433a787918a2789de7b537d06953282",
  // V22.9.151(계획·리포트 개편 — 예산·정기 수입·지출·생활비 리포트·연간 리포트를 홈 문법으로): 세 화면이 함께 쓰는 공용 CSS(assets/ledger-kit-css-v229151.js),
  // 리포트·연간 CSS(assets/report-css-v229151.js)를 1년 캐시 자산으로 처음 내고, 예산 미리보기 스크립트(client/lucian-d-budget.js)의 주소를 v22993 → v229151 로 올렸다.
  // 옛 미리보기 주소 v22993 의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 해시 그대로 계속 내려간다(V22.9.150 까지의 예산 화면이 부르던 주소).
  // 세 새 주소는 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 주소를 올리지 않고 해시만 다시 적는다. 배포한 뒤로는 바이트를 바꾸면 주소의 판 번호를 올린다.
  "/assets/ledger-v229151.css": "21a2434bf5d908103b0626e296b62e2e4d586a4908663fbf9f4ef197a2cf62e5",
  "/assets/report-v229151.css": "932ed2bd196e77ce656cdb216650f9cb17bc8834602ab368d4135a79b1714c4a",
  "/assets/accountbook-budget-preview-v229151.js": "2f0ec781934a4b12e6c3a53d072064ae238c3f7bcd1dd7fe11f7d5d1b4817f25",
  // V22.9.150(홈 개편 — 흐름이 보이는 장부): 새 홈의 화면 CSS 와 홈 스크립트를 1년 캐시 자산으로 처음 낸다(assets/home-v2-css-v229150.js · client/home-v2-main-v229150.js).
  // 두 주소는 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침은 주소를 올리지 않고 해시만 다시 적는다. 배포한 뒤로는 바이트를 바꾸면 주소의 판 번호를 올린다.
  "/assets/home-v229150.css": "a993feb2c5216c40b56167e02de88dbf57c776f2fb9976a8feeba831a436411a",
  "/assets/home-v229150.js": "65cad34cf928f8bde279e5cbe743809288715032a16c9db797f3e83e868ca7a0",
  // V22.9.149(정기 수입·지출 화면 개편): 그 화면의 CSS 를 처음으로 1년 캐시 자산으로 낸다(assets/recurring-screen-css.js — 예전에는 화면 HTML 안 <style>).
  // 이 주소는 아직 운영에 나간 적이 없어(첫 배포 전) 같은 판 안의 고침(대비·초점 테두리)은 주소를 올리지 않고 해시만 다시 적었다. 배포한 뒤로는 바꾸면 주소를 올린다.
  "/assets/recurring-v229149.css": "7dbb262469cb09c590c23342719b54d8af4e4f37f0511eb48987951ebfad95f9",
  // V22.9.138(빠른 입력 시트 3층 — 지시서 7단계 U-16, V136:S-9·S-10, V137:H-7·H-9): 빠른 입력 자산(해석 결과 한 줄 + [고치기], 금액 단축 단추를 접힌 칸으로),
  // 홈 스크립트 두 주소(‘자세히’ 요약 줄의 날짜 글), V5 번들(시트 머리 날짜 글·입력칸 없는 시트의 초점·알림 링크 표시·첫 안내의 캘린더 단계·빠른 입력 자산 주소),
  // 알림 자산(같은 알림 함수 — 어느 화면도 부르지 않는 주소지만 함수가 바뀌어 함께 올림), 홈 스타일시트(큰 금액 칸 56px·자주 쓰는 칩 한 줄)의 주소를 v229138 로 올렸다.
  // 옛 주소(v22993·v22951·v22995 둘·v22937·v229137 CSS — V22.9.137 이하가 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 블록들의 해시로 계속 내려간다.
  "/assets/accountbook-v5-v229138.js": "332ddb700d1cb4b1b3770927f4d2bb66d22225ede9192f52c3ec30b61fe24bdc",
  "/assets/accountbook-quick-input-v229138.js": "cb3b224dadd7af4f0e3aea8e1b62ccd290f7741c8014d7ce57dc83785c589fc8",
  "/assets/mobile-home-v229138.js": "59b89011a2960ce38d8797999ba7e72cdaf44ec4b565e89dfb59fbe5e91eece7",
  "/assets/mobile-home-shell-v229138.js": "3a8af399b4a53e2bfe351493c4e6ffcede3f324dfe367022009655bc32efdd49",
  "/assets/accountbook-notif-v229138.js": "9fe0f62b0323f1b016873320e31b043a808d00f71d2c4cf175f53abac0c30b7a",
  "/assets/mobile-home-v229138.css": "02d289c5f4b590158907cfc385a1506cc9d90f2a6f360e98f6087e6013b6ee57",
  // V22.9.138 끝
  // V22.9.137(홈 단순화 — 지시서 7단계 U-12·U-13·U-14): 홈 스타일시트 끝에 날짜 머리·한 줄 거래 행·‘이번 달 요약’ 카드·가벼운 챌린지 카드 규칙 한 블록을 더해
  // 주소를 v229136 → v229137 로 올렸다. 옛 주소(mobile-home-v229136.css, V22.9.136 이 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 V22.9.136 블록의 해시로 계속 내려간다.
  "/assets/mobile-home-v229137.css": "714a77f120d5ba9da6f4a57b59bf1ee7c2c2ead0484d61921b89af23fea3322c",
  // V22.9.137 끝
  // V22.9.136(간격·색 정리): 스타일시트 셋(셸·홈·공통)의 간격(3px 이상 홀수 px → 가까운 4의 배수)·회색 글자색(눈금으로)과 어두운 테마의 선택 구분이 바뀌어 주소를 v229136 으로 올렸다.
  // 옛 주소(accountbook-shell-v229125.css·mobile-home-v229125.css·ab-uiux-v229125.css, 운영 V22.9.125~135 가 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 V22.9.125 블록의 해시로 계속 내려간다.
  "/assets/accountbook-shell-v229136.css": "ff413677ad64fe8db4cfc311abbdb4e00fa84cd126beae0d31c4fbaeb277ae23",
  "/assets/mobile-home-v229136.css": "f3be8c9ab992c1cb1a01ed99806b1ec598c02feb5d66e0ec37af22a51a48e1dc",
  "/assets/ab-uiux-v229136.css": "b09809c94e3632e1b881c4609330941bf6da9cf78d0dda6098ce80fcc364eb20",
  // V22.9.136 끝
  // V22.9.125(글자·굵기 눈금, 위계·밀도): 스타일시트 셋(셸·홈·공통)의 글자 크기·굵기·모서리 값이 바뀌어 주소를 v229125 로 올렸다.
  // 옛 주소(accountbook-shell-v229124.css·mobile-home-v22985.css·ab-uiux-v22919.css, 운영 V22.9.124 가 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 옛 해시로 계속 내려간다.
  "/assets/accountbook-shell-v229125.css": "00cf0e5db858612c9b92f6eb5f356eaa071c5f741c36cfa537f536a65cce69ce",
  "/assets/mobile-home-v229125.css": "8c6e0ea2b68525b80ee6d4661ed2bd5e28386b48b7f7ba036fe4ae694d87b602",
  "/assets/ab-uiux-v229125.css": "232228f164aa99d4a93f5b03f4174702e249d0a580b4462d3d1e52ea4099f249",
  // V22.9.125 끝
  // V22.9.124(UI/UX 기준 점검: 좁은 화면의 터치 영역 44px·표를 카드로 쌓기·표 상자 포커스 표시): 셸 CSS 끝에 규칙 한 블록을 더해 주소를 v22993 → v229124 로 올렸다.
  // 옛 주소(accountbook-shell-v22993.css, 운영 V22.9.93~123 이 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 옛 해시(아래 줄)로 계속 내려간다.
  "/assets/accountbook-shell-v229124.css": "1d9051b9dfe27054c5ad0944af51c81736d85db01b774471a59f8725050ab397",
  // V22.9.95(안내·해석: 폭 0·전각 글자 정리, 외화 금액 되묻기, R-16 분류 예외 낱말): 공유 입력 해석이 실리는 홈 스크립트·홈 셸과 분류 규칙의 바이트가
  // 바뀌어 세 주소를 v22995 로 올렸다. 옛 주소(v22993, 운영 V22.9.93·94 가 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 v22993 해시로 계속 내려간다.
  "/assets/ab-category-rules-v22995.js": "1634aa035748a19ab8786347b6c7ee42f0bc6eb6bbf1588e163e70f92950687b",
  "/assets/mobile-home-v22995.js": "df0d2cdfdcd8015b870f308787ad396241108f5218ebf8a56883464c32b515b7",
  "/assets/mobile-home-shell-v22995.js": "b3c5d96634f6d5fe406c45879dd3ff09ca1b7d00765019721ec17bf5f0984b70",
  // V22.9.93(출시 전 입력 시험 Q-1~Q-3·X-27): 공유 입력 해석(foldInputWidth·cleanInputMemo)이 실리는 홈 스크립트·홈 셸과 분류 낱말이 실리는 분류 규칙의 바이트가 바뀌어
  // 세 주소를 v22993 으로 올렸다. 옛 주소(ab-category-rules-v22980·mobile-home-v22990·mobile-home-shell-v22990, 운영 V22.9.90~92 가 쓰는 주소)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 옛 해시(아래 줄)로 계속 내려간다.
  "/assets/ab-category-rules-v22993.js": "9e816c59bac6964109335d80aed1caa2184bb089608d78157035965064e61c9b",
  "/assets/mobile-home-v22993.js": "c13023fab0d6fbb3191d16e01cb2084b3a4a05892d68542ce101a6863c888421",
  "/assets/mobile-home-shell-v22993.js": "3c60dbe02e21bab15df0c906406973c08f81c284e0c23eb63e3079ffe8b2d937",
  "/assets/accountbook-shell-v22993.css": "e5da88f98b1404f6f932820648077e75a1d7ee513f09934ca54217308a965e56",
  "/assets/accountbook-goals-v22993.js": "9df990a3469854d3bd17ff902d54a695a7239201612584aba4a27514d1cd00ae",
  "/assets/accountbook-v5-v22993.js": "789af0f9b7e58fc29dfa55e3962eed7ab6f1f4ff04f99ccf712ee23483777d28",
  // V22.9.90(사용자 피드백 2026-10-30): 삭제를 바로 보내고 돌아간 알림에 ‘되돌리기’(V5 번들의 삭제 스크립트·알림 5초), 한 줄 입력을 한글 조합 중에도
  // 읽기(홈 스크립트·홈 셸)로 세 주소의 바이트가 바뀌어 v22990 으로 올렸다. 옛 주소(accountbook-v5-v22987·mobile-home-v22986·mobile-home-shell-v22986,
  // 운영 V22.9.87·88 이 쓰는 주소)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 옛 해시(아래 줄)로 계속 내려간다.
  "/assets/accountbook-v5-v22990.js": "fec585a716559cee5e4312960ec322d258cb501146976ae423f11a18b7f2ce86",
  "/assets/mobile-home-v22990.js": "e5d18314157ce562849b95db0dec6826a0571637ff454b562d13a33343eea1c6",
  "/assets/mobile-home-shell-v22990.js": "6ff6d7490db7d353049d9c3886f03b0f155f9dca06157eb2c24b79145f4444d9",
  // V22.9.87:디자인 보강 4단계(T-19 데스크톱 독 → 사이드바 검색 줄·머리말 아이콘 단추·빠른 입력 단추 하나, V85:R-9 사이드바 현재 메뉴,
  // T-16 저장 알림 실행 취소)로 셸 CSS·V5 번들·메뉴 스크립트의 바이트가 바뀌어 세 주소를 v22987 로 올렸다. 옛 주소(아래 v22986 세 줄)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 옛 해시로 계속 내려간다(아직 배포 전인 V22.9.86 이 쓰는 주소라 보관 규칙에 든다). 홈 스크립트·홈 셸(v22986)은 그대로다.
  // 사용자 결정(2026-10-29, T-23 글꼴·경고 알림 실행 취소·W-4·R-10)으로 셸과 V5(주석 한 줄)의 v22987 바이트가 다시 바뀌어 해시만 고쳤다.
  // v22987 은 아직 어느 브라우저도 받아 간 적 없는 배포 전 주소라 주소를 올리지 않는다.
  "/assets/accountbook-shell-v22987.css": "8e3d1293487096c95c109f6f0990930acd8e847ee5d22a115f7ca24af22f9ffd",
  "/assets/accountbook-v5-v22987.js": "3375485a211c7caed1c65fc79a4ac052942bfe461c666e5dc440a065d7dabb0b",
  "/assets/accountbook-nav-v22987.js": "de61e7d8dbc8ac10bf3a2f3c60c5b5960e97ff3a786528042eb580073f42be6d",
  // V22.9.87 T-22: 공유 미리보기 이미지(1200×630 PNG, assets/og-image.js 생성 파일)도 1년 캐시 주소다. 그림을 다시 만들면 주소의 판 번호를 올린다.
  "/assets/og-malhaebook-v22987.png": "83b5aa2fd6d5d0a39c6bd293e3544a82b8f28f482af38e8fd5d72f9235791376",
  // V22.9.86: 디자인 보강 3단계(T-11 모바일 홈 머리말·가계부 고르기 시트, T-13 카테고리 동그라미, T-14 입력 바·빠른 입력 시트·미리보기,
  // T-15 저장 알림·새 행 강조, T-17 하단 탭 바, T-18 빈 상태)와 아이콘 생성 고침(첫 상대 이동·채운 점)으로 셸 CSS·V5 번들·메뉴 스크립트·
  // 홈 스크립트·홈 셸의 바이트가 바뀌어 다섯 주소를 v22986 으로 올렸다. 옛 주소(accountbook-shell-v22985.css·accountbook-v5-v22985.js·
  // accountbook-nav-v22985.js·mobile-home-v22984.js·mobile-home-shell-v22984.js)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아
  // 아래 옛 해시로 계속 내려간다(아직 배포 전인 V22.9.84·85 가 쓰는 주소라 보관 규칙에 든다). 홈 스타일시트(mobile-home-v22985.css)는 그대로다.
  "/assets/accountbook-shell-v22986.css": "fabc2973bc245f78e468dbae42cb3c4462ea5ede00bccf858dc7bd9b73d74916",
  "/assets/accountbook-v5-v22986.js": "5d9c48e23fb9d35c3995875299df8147483167d729885a2be008df99eff9283a",
  "/assets/accountbook-nav-v22986.js": "29d58d4199fe0b53d4e76983c6d822960bf7ef9bad0ee175f702d9cec020ccda",
  "/assets/mobile-home-v22986.js": "53b9a3d0e9c2ace514ef299c0c460afa913030a14756a1b89b571c32f8f8c48b",
  "/assets/mobile-home-shell-v22986.js": "3c1fd48e949af77b2f00df8c8c931f2ea871635b973d72dcc61f65ae21e08e54",

  // V22.9.85: 디자인 보강 2단계(T-09 카테고리 판정 공용화·§3-2 팔레트·T-10 아이콘 파이프라인)와 V22.9.83·84 검토 후속(R-1~R-7)으로
  // 셸 CSS·홈 스타일시트·V5 번들·메뉴 스크립트의 바이트가 바뀌어 네 주소를 v22985 로 올렸다.
  // 옛 주소(accountbook-shell-v22984.css·mobile-home-v22984.css·accountbook-v5-v22984.js·accountbook-nav-v22983.js)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 옛 해시로 계속 내려간다(아직 배포 전인 판이 쓰는 주소라 보관 규칙에 든다).
  "/assets/accountbook-shell-v22985.css": "31f5c4f3de168045e1afdd33b77444fceb897ddc262e0b9d93415f81ecac5149",
  "/assets/mobile-home-v22985.css": "9c9d665d22a30c37cd6d456fb2ed1032f77229c6cfab9ac4e31496fcb3e682a2",
  "/assets/accountbook-v5-v22985.js": "de4458256ae9cdd938fe9785d8c58cb6621e5d47bab8dd12c269be30dd940bf2",
  "/assets/accountbook-nav-v22985.js": "787257d3170387ac0d674fc7484953b62c8e93ab5b38eed1f95b7c27441ba529",
  // V22.9.84: 디자인 보강 1단계(T-01 칩·T-02 세그먼트·T-03 거래 행 읽기 이름·T-04 입력 카드 테두리·T-05 금액 색·T-06 줄바꿈·T-07 누름 반응)로
  // 셸 CSS·홈 스타일시트·V5 번들·홈 스크립트·홈 셸의 바이트가 바뀌어 다섯 주소를 v22984 로 올렸다.
  // 옛 주소(accountbook-shell-v22983.css·mobile-home-v22979.css·accountbook-v5-v22980.js·mobile-home(-shell)-v22983.js)의 바이트는
  // AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 옛 해시로 계속 내려간다.
  "/assets/accountbook-shell-v22984.css": "0c97c687fff61ffdaf3e8fa95a3c51a039b42cd2ae9e97f692c0076bbad0f246",
  "/assets/mobile-home-v22984.css": "531267c8ca98ff0c39395e96d1a69df295cd5d1b229af5782b23f8466725babb",
  "/assets/accountbook-v5-v22984.js": "3ca1d073aa029790a01d3a63fc2c3712d2828ab34497919d61758f55975c84f8",
  "/assets/mobile-home-v22984.js": "ff2fd3236932a0e654c033fbaf6dc9f112eca57b304c800e717a8b788a6db063",
  "/assets/mobile-home-shell-v22984.js": "7b2a444839a3b9343e2b7389add2c1c72e62594cf1ad0ad130629a5b4c447f39",
  // V22.9.83:셸 CSS(사이드바 묶음 이름표·달력 제거)·메뉴 스크립트(하단 탭 이름)·홈 스크립트와 홈 셸(납부·입금 일정 추가 양식 안내)·소비 분석 보기 탭의 바이트가 바뀌어 네 주소를 v22983 으로 올렸다.
  // 옛 주소(accountbook-shell-v22981.css·accountbook-nav-v22937.js·mobile-home(-shell)-v22981.js)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 옛 해시로 계속 내려간다.
  "/assets/accountbook-shell-v22983.css": "bdaa586f7ad42d4d480aa3277e0cf7726dc3993b17b7d30b765ffbc32c89e536",
  "/assets/mobile-home-shell-v22983.js": "e3221b1f8a008e5cdfc27490434f4fd3d0f76a55583ab1fd3e29be7cbb521e07",
  "/assets/mobile-home-v22983.js": "f58ba4226efc21458da08fab4b09380bebb99e193c2c155fb199dd6dc0713021",
  "/assets/accountbook-nav-v22983.js": "25b251e0b25c65cbfc4b405a1c643f10ba5545074ff6bcca443b14c796d6b888",
  // V22.9.81: 셸 CSS(U-28·U-29 다크 대비·U-30 수입 색·U-15 빈 날·U-17 넘침)·홈 스크립트·홈 셸(U-7·U-8·U-9·V81 입력 해석)의 바이트가 바뀌어 세 주소를 v22981 로 올렸다.
  // 옛 주소(accountbook-shell-v22979.css·mobile-home(-shell)-v22980.js)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 옛 해시로 계속 내려간다.
  "/assets/accountbook-shell-v22981.css": "79935f106b9aa217a67f12626d2eb604a2717e29d58d17dd7df55167356528e2",
  "/assets/mobile-home-shell-v22981.js": "464100c6530a9f9151963d763b79229814f6582b5f6d071f22fedfb8d8a8862e",
  "/assets/mobile-home-v22981.js": "27f61d38dbd9b7d004351650acb00dc507ae405608300c1871940316833e4e35",
  // V22.9.80: 분류 규칙(T-16)·홈 스크립트·홈 셸(T-15·T-17·T-18 입력 해석)·V5 번들(T-33 달력 KST)의 바이트가 바뀌어 네 주소를 v22980 으로 올렸다.
  // 옛 주소(ab-category-rules-v22976·mobile-home(-shell)-v22979·accountbook-v5-v22979)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 아래 옛 해시로 계속 내려간다.
  "/assets/ab-category-rules-v22980.js": "93026acd3bce2bf8bbc916f95b7f0dd99bb798b16260dbb74c7c3637a2d3f787",
  "/assets/accountbook-v5-v22980.js": "7cffd4e7c0d3b1188e664cd4906a55eb3996bc71bf3fa753f76630860466f492",
  "/assets/mobile-home-shell-v22980.js": "c7809f5493ccde56486a7f6603526d80d42390b2f7361ea0a9fe8ed92f36141d",
  "/assets/mobile-home-v22980.js": "d6ad5e2e7599274b472b022649bf4b83a535e163a8a4d947ed7708ced1c59383",
  // V22.9.79: 홈 스타일시트·홈 스크립트·홈 셸·셸 CSS·검색·V5 번들·예산 미리 보기의 바이트가 바뀌어(F-4·F-8·F-10, 입력 해석 공유, 웹 화면) 일곱 주소를 v22979 로 올렸다.
  // 옛 주소(V22.9.78 이전 주소)는 V22.9.85 옛 주소 정리로 뺐다(아래 RETIRED).
  "/assets/mobile-home-v22979.css": "2fcbe755ae1b608875b4a2eedb38e379459a5bd97f390f9577d61a92cdf50562",
  "/assets/mobile-home-v22979.js": "3731de55ba6311782e720f318ebefb6210d72f03125a7087a1ab18ee6ad8773f",
  "/assets/mobile-home-shell-v22979.js": "387695c142c30077a67fe9fb453a2b47e52aec63718a32438ada521905acdc5f",
  "/assets/accountbook-shell-v22979.css": "8aa69b634c36d83354938e9115a8ac59787922b6433dfb1fda714271759f8923",
  "/assets/accountbook-search-v22979.js": "23294f6783eab195046b6e17e49c48ea2fd43e017ad227c45bc1846d60409a48",
  "/assets/accountbook-v5-v22979.js": "5105846f10fb25f84ece1a3bdbf341f9b03062d1ca32e050468ccfaca3d29787",
  "/assets/accountbook-budget-preview-v22979.js": "8aee568492093d03d361cf49adf33a0b3dfd28c5f2c7913a98c6ff957e3b9bae",
  "/assets/accountbook-budget-preview-v22993.js": "29dbce164610d39d58fc416dd13dec35ca63abca14775ca83d7651d24a0c4b15",
  // V22.9.78(V77 N-12): 홈 스크립트·홈 셸에 실리는 quickInputDate 가 주 없이 쓴 ‘지난·저번 요일’을 오늘을 뺀 앞 요일로 읽게 바뀌어 두 주소를 올렸다.
  // 옛 주소(mobile-home-shell-v22976·mobile-home-v22976)는 V22.9.85 옛 주소 정리로 뺐다(아래 RETIRED).
  // V22.9.76: 홈 스크립트·홈 셸·분류 규칙 자산의 내용이 바뀌어(수입·지출 화면 수정, 분류 규칙 데이터 A-10) 세 주소를 올렸다.
  // 옛 주소(mobile-home-shell-v22951·ab-category-rules-v22948·mobile-home-v22951)는 V22.9.85 옛 주소 정리로 뺐다(아래 RETIRED).
  "/assets/ab-category-rules-v22976.js": "0e31730ab836334dd139eca5f8565980aa5dafbd4598df201e1c45e589968807",
  "/assets/accountbook-quick-input-v22951.js": "59dd629ed042aa52e2c3e6be5f143d327d4a8e5e65bac7ebf3da8821fd722e82",
  // V22.9.46 Lucian E·V22.9.47 B 가 올린 셸 CSS·V5 번들 주소(v22946·v22947)는 V22.9.85 옛 주소 정리로 뺐다(아래 RETIRED). 목표·테마(v22946)는 지금 주소다.
  "/assets/accountbook-goals-v22946.js": "1f882601ea745ed7c9c48bf3fb70ca1bdf9e9bc9ba7b0fb540522cdc4e329ca6",
  "/assets/accountbook-theme-v22946.js": "febcc2cdbaedbeaefabe0cf596b4bfb2a103fc6574591c1f9ecbda4a6fc2e189",
  // V22.9.37 감사 묶음 C: 셸 CSS(U4·U9·U14)와 내비·V5 번들·목표·행 즐겨찾기·검색·알림 JS(H1·U2·U3·U5·U10·U12)가 바뀌어
  // 주소를 올렸다. 옛 CSS 주소(v22925)는 더 내려가지 않고, 옛 JS 주소(nav-v22930·v5-v22934·goals-v22929·favrows-v22836·
  // search-v22929·notif-v22836)도 V22.9.85 옛 주소 정리로 뺐다(아래 RETIRED).
  // V22.9.40 (C2): 셸 CSS 끝에 점진적 최신 규칙 한 블록을 더해 주소를 v22937 → v22940 으로 올렸다. V22.9.37 과 같이
  // 옛 CSS 주소는 더 내려가지 않는다(개인 HTML 은 no-store 라 옛 주소를 부르는 화면이 남지 않는다).
  "/assets/ab-uiux-v22919.css": "59510e82bbd2b373da76dfa1a070d2ccb40232e115e23da5c23251403fcc9f0c",
  "/assets/accountbook-nav-v22937.js": "c6c30dcbf5ea883ca539becccba221d6c7e616c39859441afc7c4e1fd6ba3ed8",
  "/assets/accountbook-favrows-v22937.js": "d74d3a6086ee62c5341e111f6766ec787ecb9670ffd54e0623ed963f0125696c",
  "/assets/accountbook-notif-v22937.js": "84a5d43252c9ff9986e552fa0352dcf67036a9332ba117f8848151b87040687d",
  // V22.9.33(QA B04)·V22.9.34·V22.9.40 A3 에서 올린 홈 스크립트·홈 셸·V5 번들·홈 스타일시트의 옛 주소(v22915~v22934·v22919·v22940 CSS)도
  // V22.9.85 옛 주소 정리로 뺐다(아래 RETIRED).
};

const measured = {};
for (const path of Object.keys(PINNED)) {
  const response = await app.fetch(new Request(`${ORIGIN}${path}`), {}, {});
  eq(response.status, 200, `${path} 가 서빙된다`);
  const cache = String(response.headers.get("cache-control") || "");
  ok(cache.includes("immutable"), `${path} 는 불변 자산이라고 선언한다`);
  const bytes = Buffer.from(await response.arrayBuffer());
  measured[path] = createHash("sha256").update(bytes).digest("hex");

  // ETag 는 주소와 같은 판 번호를 달아야 한다. 주소만 올리고 ETag 를 두면
  // 중간 캐시가 옛 바이트를 새 주소에 물려 줄 수 있다. V22.9.87 T-22 부터 PNG(공유 미리보기 이미지)도 같은 규칙이다.
  const version = (path.match(/-(v\d+)\.(css|js|png)$/) || [])[1];
  const etag = String(response.headers.get("etag") || "");
  ok(version && etag.includes(version), `${path} 의 ETag 가 주소와 같은 판이다 (${etag})`);
}

const drifted = Object.keys(PINNED).filter((path) => PINNED[path] && PINNED[path] !== measured[path]);
if (drifted.length) {
  const lines = drifted.map((path) => `  ${path}\n    적힌 값 ${PINNED[path]}\n    실제 값 ${measured[path]}`);
  assert.fail(`1년 캐시 자산의 내용이 바뀌었는데 주소는 그대로입니다.\n`
    + `이미 받아 간 브라우저는 1년 동안 옛 화면을 봅니다. 주소의 판 번호를 올리고\n`
    + `이 파일의 해시를 새로 적으세요(내용을 되돌릴 생각이면 그렇게 해도 됩니다).\n${lines.join("\n")}`);
}
checks += 1;

// 아직 해시를 적지 않은 자산이 있으면 그대로 알려 준다. 빈 값으로 두면 이 검사는
// "통과"하지만 아무것도 지키지 않는다 — 그 상태를 조용히 두지 않는다.
const unpinned = Object.keys(PINNED).filter((path) => !PINNED[path]);
if (unpinned.length) {
  console.log("아래 자산의 해시를 validate-immutable-asset-addresses-v2299.mjs 에 적어 두세요:");
  for (const path of unpinned) console.log(`  "${path}": "${measured[path]}",`);
}
eq(unpinned.length, 0, `모든 불변 자산에 해시가 적혀 있다 (아직 ${unpinned.length}개 비어 있음)`);

// V22.9.85: 운영 V22.9.78 이전에만 쓰인 옛 주소 48개를 AB_HISTORICAL_RUNTIME_ASSETS 에서 뺐다. 개인 HTML 은 no-store 이고 서비스 워커·캐시 API 가
// 없어 옛 주소는 그 판의 HTML 을 받은 화면이 처음 열릴 때만 불린다(V22.9.40 이 셸 CSS v22937 을 뺀 것과 같은 이유). 지운 주소는 404(no-store)다.
// 남기는 기준: 운영에 나간 마지막 두 판(지금 V22.9.79·80)과 아직 배포 전인 아래 판(V22.9.81~84)이 부르는 주소. 판마다 이 기준으로 다시 본다.
// 다시 넣으려면 이 목록에서 빼고 위 PINNED 에 옛 해시를 되살린다(옛 해시는 V22.9.84 의 이 파일에 있다).
const RETIRED = ["/assets/ab-category-rules-v22926.js","/assets/ab-category-rules-v22948.js","/assets/accountbook-budget-preview-v22952.js","/assets/accountbook-budget-preview-v22953.js","/assets/accountbook-favrows-v22836.js","/assets/accountbook-goals-v22929.js","/assets/accountbook-goals-v22937.js","/assets/accountbook-nav-v22925.js","/assets/accountbook-nav-v22930.js","/assets/accountbook-notif-v22836.js","/assets/accountbook-quick-input-v22949.js","/assets/accountbook-quick-input-v22950.js","/assets/accountbook-search-v22929.js","/assets/accountbook-search-v22937.js","/assets/accountbook-shell-v22940.css","/assets/accountbook-shell-v22946.css","/assets/accountbook-shell-v22947.css","/assets/accountbook-theme-v2299.js","/assets/accountbook-v5-v22929.js","/assets/accountbook-v5-v22930.js","/assets/accountbook-v5-v22934.js","/assets/accountbook-v5-v22937.js","/assets/accountbook-v5-v22946.js","/assets/accountbook-v5-v22947.js","/assets/accountbook-v5-v22948.js","/assets/accountbook-v5-v22949.js","/assets/accountbook-v5-v22950.js","/assets/accountbook-v5-v22951.js","/assets/mobile-home-shell-v22926.js","/assets/mobile-home-shell-v22930.js","/assets/mobile-home-shell-v22933.js","/assets/mobile-home-shell-v22934.js","/assets/mobile-home-shell-v22948.js","/assets/mobile-home-shell-v22950.js","/assets/mobile-home-shell-v22951.js","/assets/mobile-home-shell-v22976.js","/assets/mobile-home-shell-v22978.js","/assets/mobile-home-v22919.css","/assets/mobile-home-v22940.css","/assets/mobile-home-v22915.js","/assets/mobile-home-v22930.js","/assets/mobile-home-v22933.js","/assets/mobile-home-v22934.js","/assets/mobile-home-v22948.js","/assets/mobile-home-v22950.js","/assets/mobile-home-v22951.js","/assets/mobile-home-v22976.js","/assets/mobile-home-v22978.js"];
for (const path of RETIRED) {
  const response = await app.fetch(new Request(`${ORIGIN}${path}`), {}, {});
  eq(response.status, 404, `${path} 는 정리한 옛 주소라 더 내려가지 않는다`);
  ok(!Object.hasOwn(PINNED, path), `${path} 는 고정 해시 목록에도 없다`);
}
console.log(`V22.9.9 불변 자산 주소 검사 통과 (${checks} checks)`);
