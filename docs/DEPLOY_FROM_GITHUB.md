# GitHub 에서 앱 배포하기

`.github/workflows/deploy.yml` 이 앱 Worker(`kakao-accountbook`)의 새 판을 올리고, 대조하고, 운영으로 바꾸고, 확인한다. 하는 일의 순서와 관문은 `tools/deploy-from-github.mjs` 의 머리글에 있다. 업로드·대조·승격 자체는 PC 에서 쓰던 `tools/deploy-worker-version.mjs` 가 그대로 한다. 관제 Worker 에는 쓰지 않는다.

- 손으로 돌릴 때만 움직인다. main 에 병합했다고 저절로 배포되지 않는다.
- 배포는 운영자가 그 판을 배포하라고 말한 뒤에만 돌린다(`AGENTS.md`).
- **되돌리기는 이 작업에 없다.** 운영자가 정한 뒤 PC 의 배포 도구나 Cloudflare 화면으로 한다.

## 처음 한 번

아래를 차례대로 한다. 1번을 먼저 해야 한다 — 없는 환경 이름으로 작업을 돌리면 GitHub 가 잠금 없는 환경을 저절로 만든다.

1. **배포 환경 만들기**: 저장소 Settings → Environments → New environment → 이름 `production` → Deployment branches and tags 를 *Selected branches and tags* 로 바꾸고 가지 규칙 `main` 하나만 둔다.
2. **Cloudflare 토큰 만들기**: Cloudflare 의 Manage Account → Account API Tokens 에서 만든다. 대상은 *Specified Workers* 의 `kakao-accountbook` 하나, 역할은 *Editor*, 만료일을 둔다.
3. **비밀값 넣기**: 1번의 환경 안 *Environment secrets* 에 `CLOUDFLARE_API_TOKEN`(2번의 토큰)과 `CLOUDFLARE_ACCOUNT_ID`(계정 번호)를 넣는다. 저장소 전체 비밀값(Repository secrets)에는 넣지 않는다.
4. **읽기만 돌려 보기**: `mode` 를 `check` 로 두고 한 번 돌린다. 모두 통과하면 준비가 끝난 것이다.

토큰이 만료되면 2·3번만 다시 한다. 토큰이 샌 것 같으면 Cloudflare 에서 그 토큰부터 지운다.

## 돌리기

Actions → Deploy app → Run workflow(가지는 `main`). 넣는 칸:

| 칸 | 무엇 |
|---|---|
| `mode` | `check` = 읽기만(아무 때나 돌려도 된다). `release` = 업로드·대조·승격·확인까지 |
| `app_version` | 배포할 판 이름. 코드의 판 이름과 다르면 멈춘다 |
| `commit` | 배포할 커밋 40자. 지금 `main` 의 머리와 다르면 멈춘다 |
| `live_version` | 지금 운영 버전 id. `release` 에는 꼭 넣는다. 실제 운영과 다르면(그사이 누가 바꿨으면) 멈춘다 |
| `previous_uploads` | 앞 실행이 저장만 하고 멈췄을 때만. 그 실행이 찍어 준 값을 그대로 |
| `allow_any_time` | 배포하지 않는 날·시각을 넘긴다. 운영자가 그렇게 말했을 때만 |

돌리기 전에 사람이 볼 것: 그날 12:30 백업이 실제로 됐는지(이 작업은 시각만 본다), 승격 전 공개 화면 기준선.

## 멈췄을 때

실행 화면의 요약에 지금 상태가 한 줄로 나온다.

| 요약의 말 | 뜻 | 다음 |
|---|---|---|
| 아무것도 올리지 않았습니다 | 운영도 저장된 버전도 그대로 | 떨어진 확인을 고치고 다시 돌린다 |
| 저장만 됐고 승격하지 않습니다 | 운영은 그대로. 새 버전이 저장만 돼 있다 | 까닭을 고치고, 요약에 나온 값을 `previous_uploads` 에 넣어 다시 돌린다. 새 버전을 다시 올려 그것을 승격한다 |
| 배포는 됐지만 확인이 떨어졌습니다 | 운영이 새 판이다. 한 요청이 늦은 것일 때가 많다 | 떨어진 주소를 직접 열어 본다. 되돌릴지는 운영자가 정한다 |
| 지금 운영 버전을 읽지 못했습니다 | 승격이 됐는지 모른다 | Cloudflare 화면에서 운영 버전을 본 뒤 정한다 |

## 공개 저장소라서 지키는 것

실행 기록은 누구나 볼 수 있고, 코드도 누구나 PR 로 보낼 수 있다. `validation/validate-deploy-from-github-v229182.mjs` 가 아래를 지킨다.

- **기록**: 토큰은 도구가 시작하자마자 환경에서 지운다. 배포 도구의 기록에는 계정 이메일이 들어 있어 디스크에 쓰지도, 아티팩트로 올리지도 않는다. 찍는 줄에서 토큰·계정 번호·이메일을 지운다.
- **남의 PR**: 방아쇠가 손으로 돌리기 하나라 PR 로는 시작되지 않고, 저장소 주인이 돌린 것만 받는다.
- **다른 가지**: 비밀값은 `main` 가지에서 돈 작업만 받는다. `main` 은 PR 과 검사 넷을 지나야 바뀐다. 두 잠금이 켜져 있는지 매번 확인하고, 꺼져 있으면 멈춘다.
- **남이 만든 부품**: GitHub 이 만든 `checkout`·`setup-node` 둘만 커밋 값으로 고정해 쓴다. 캐시·npm 설치가 없다.

남는 위험은 저장소 주인의 GitHub 로그인이다. 그 계정에 들어온 사람은 `main` 에 코드를 넣고 배포까지 할 수 있으므로 2단계 인증을 켜 둔다. 배포마다 GitHub 에서 한 번 더 누르게 하고 싶으면 1번 환경의 *Required reviewers* 를 켠다.

## 고칠 때

- 운영 변수를 넣거나 빼면 `tools/deploy-from-github.mjs` 의 `EXPECTED`(바인딩 수, 있어야 하는 변수, 없어야 하는 변수)를 다음 판의 PR 에서 함께 고친다. 고치기 전에는 배포가 멈춘다.
- 새 끄는 변수(`…_DISABLED`)를 코드에 더하거나 번들의 내보내기 수가 바뀌면 검사가 떨어진다. 같은 곳을 고친다.
- main 검사의 작업 이름을 바꾸면 `REQUIRED_CHECKS` 와 저장소의 보호 규칙도 함께 바꾼다.
