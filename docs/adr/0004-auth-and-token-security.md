# ADR-0004 인증 및 3rd-party 토큰 보안

- 상태: **Proposed** — Owner 결정 대기(D-007, Phase 2 착수 전)
- 일자: 2026-12-12

> **재검토 중 (2026-12-12)**: Owner 기준 변경(엔터프라이즈 표준 구성)에 따라 v3 제안이 나왔다. [`docs/pm/analysis/D-001-v3-enterprise.md`](../pm/analysis/D-001-v3-enterprise.md) 결정 후 이 ADR을 갱신 또는 대체한다.

## 결론 (PM 권고)
- 사용자 인증: **Better Auth**(자체 호스팅, D1) + **Passkey(WebAuthn)** + Google/GitHub OAuth 로그인.
- 관리자·preview 환경: Cloudflare Access(Zero Trust)로 추가 보호.
- 3rd-party 연동 토큰: **Authorization Code + PKCE**, 최소 scope, refresh token은 **봉투 암호화**(사용자별 DEK + Workers Secret의 KEK, AES-256-GCM, WebCrypto)로 저장하며 브라우저에 절대 전달하지 않는다.

## 대안
| 대안 | 장점 | 단점 |
|---|---|---|
| Clerk 등 Managed Auth | 구현 속도 | PII 외부 저장, 비용, 벤더 종속 |
| Auth.js | 생태계 | Workers 환경 구성 복잡도 |
| 직접 구현 | 완전 통제 | 보안 리스크·유지보수 부담 |

## 세부 통제
- 세션 쿠키: `HttpOnly; Secure; SameSite=Lax`, 회전, 유휴/절대 만료
- OAuth `state`·PKCE 검증, redirect URI 화이트리스트
- 연결 해제·계정 삭제 시 provider 측 토큰 revoke + 로컬 암호문 파기
- 토큰 사용은 서버(Worker/DO) 내부로 한정, 로그 마스킹
- KEK 회전 절차 문서화

## 확인 필요 사항
- Google OAuth 앱 검증 및 restricted scope 보안 평가 현행 요건(ROADMAP R1)
- 선택 라이브러리 버전의 Workers/D1 어댑터 지원 상태(2026-12-12 npm: better-auth 1.7.x)
