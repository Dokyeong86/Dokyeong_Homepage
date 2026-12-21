# DEV-HANDOFF 2026-12-13 — HP-020 PC 개발 환경 확인 (DEV-LOCAL-01 T0)

- 브리프: `docs/pm/briefs/DEV-LOCAL-01.md` T0
- 브랜치: `dev/hp-020-pc-verify` (기준: `claude/tender-ramanujan-e9yruj` @ 66edb4f)
- 산출물: `docs/dev/PC-VERIFY.md` (코드 변경 없음)

## 결론

**HP-020의 "Owner PC 확인 필요"는 아직 닫히지 않았다.** 이 Dev 세션은 Owner PC가 아니라 클라우드 컨테이너에서 실행됐다. 같은 리눅스 환경에서 공통 검사 전체와 preview e2e(134 passed)는 통과했지만, Dev Container 이미지 빌드는 세션 네트워크 정책이 `deb.debian.org`를 막아 apt 단계에서 중단됐다. PC에서 남은 3개 항목(P1 이미지 빌드·고정값 검사, P2 Debian chromium e2e, P3 컨테이너 안 공통 검사)을 `PC-VERIFY.md` §3에 적었다.

## 검증 명령과 결과

| 항목 | 결과 |
|---|---|
| Dev Container 이미지 빌드 | 베이스 이미지 digest 해석·pull 성공 → apt 단계 실패(DNS/프록시 차단). 고정값 검사 미실행 |
| `DK_CONTENT_MODE=preview` e2e | 134 passed / 40초 — Chrome for Testing 158 사용(Debian chromium 아님) |
| 공통 검사(`check-local.sh all` 상당) | 전부 통과. gitleaks 8.30.1·cargo-deny 0.22.3을 체크섬/`--locked`로 세션에만 설치해 실행 |

## 편차

1. 실행 위치: Owner PC 아님(D-023 편차). Owner가 세션 중 "Architect role session과 동일한 레벨에서 진행"을 지시 → Dev를 클라우드 세션으로 운영하는 D-023 개정 등록 여부는 PO 판단.
2. 브라우저: Debian `chromium` 대신 Chrome for Testing 158.
3. A안 불가 → B안(네이티브) 상당으로 검사. 이유: 이미지 빌드에 필요한 Debian 미러가 세션 네트워크에서 차단.

## 확인 필요

- P1~P3(`PC-VERIFY.md` §3) — Owner PC에서만 가능.
- Dev Container의 Debian chromium 버전과 CI Playwright Chromium 버전 차이로 e2e 결과가 달라지는지.

## Owner 조치

- Owner PC에서 `PC-VERIFY.md` §3 P1~P3 실행(또는 Owner PC의 Claude Code에서 Dev 세션을 열어 실행). 결과는 같은 문서 §4에 추가.
- 클라우드 Dev 세션에서 Dev Container 빌드까지 확인하려면 세션 환경의 허용 호스트에 `deb.debian.org`(및 보안 업데이트 미러)를 추가해야 한다 — 필요 여부는 Owner 판단. 이 세션에서는 환경 설정을 바꾸지 않았다.
