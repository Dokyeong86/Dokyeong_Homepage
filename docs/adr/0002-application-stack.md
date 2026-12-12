# ADR-0002 애플리케이션 스택

- 상태: **Proposed** — Owner 결정 대기(D-001)
- 일자: 2026-12-12
- 결정자: Owner (PM 초안)

> **재검토 중 (2026-12-12)**: Owner 기준 변경(엔터프라이즈 표준 구성)에 따라 v3 제안이 나왔다. [`docs/pm/analysis/D-001-v3-enterprise.md`](../pm/analysis/D-001-v3-enterprise.md) 결정 후 이 ADR을 갱신 또는 대체한다.

## 결론 (PM 권고)
TypeScript(strict) 단일 언어로, **React Router(framework mode) + Hono**를 **단일 Cloudflare Worker**에 배포한다.
포트폴리오 페이지는 prerender(정적 생성), 플랫폼 영역은 SSR + 클라이언트 전환으로 운영한다.

| 계층 | 선택(권고) | 사유 |
|---|---|---|
| 언어 | TypeScript strict | Workers 1급 지원, 프론트·백 공유 타입 |
| Web/UI | React Router (framework mode) | Cloudflare Vite plugin 기반 dev/prod 런타임 일치, loader/action 패턴 |
| API | Hono | Workers 네이티브, 미들웨어(인증·CORS·rate limit) 구성 용이 |
| 검증 | Zod | 경계 입력 스키마 검증 |
| ORM | Drizzle | D1 및 Durable Object SQLite 지원 |
| 스타일 | Tailwind CSS + 디자인 토큰 | Design agent 토큰과 연결 |
| 콘텐츠 | MDX (repo 내) | 포트폴리오 콘텐츠의 버전관리·리뷰 |
| 테스트 | Vitest(+Workers pool), Playwright | 단위/통합은 workerd에서, E2E는 브라우저 |
| 패키지 | pnpm workspace | 모노레포(`apps/web`, `packages/*`) |

## 선택지 비교
D-001 표 참조(`docs/pm/DUET.md`). 대안 B(Next.js + OpenNext)는 Legacy 친숙도, 대안 C(Astro)는 콘텐츠 사이트 적합성이 장점이나, 본 제품의 무게중심이 로그인 기반 앱·Durable Objects 결합에 있어 A를 권고.

## 되돌리기
UI 프레임워크 교체 비용은 중간 수준. 도메인 로직은 `packages/core`(프레임워크 비의존)로 분리해 교체 비용을 낮춘다.

## 확인 필요 사항
- 스캐폴딩 시점의 각 패키지 메이저 버전 호환성(2026-12-12 npm: react-router 8.5.x, hono 5.0.x, @cloudflare/vite-plugin 2.0.x)
- Worker 번들 크기 한도(요금제별)
