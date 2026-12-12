# ADR-0001 호스팅 Cloudflare, 형상관리 GitHub

- 상태: **Accepted** (Owner 지시, 2026-12-12)
- 결정자: Owner
- 관련 Duet: D-000, D-003(계정·도메인 세부)

## 결론
애플리케이션은 Cloudflare 개발자 플랫폼(Workers 및 부속 서비스)에서 호스팅하고, 소스는 GitHub `dokyeong86/dokyeong_homepage`에서 관리한다. 기존 Vercel 배포 구성은 Phase 0(HP-002)에서 제거한다.

## 결정의 결과
- 엣지 런타임(workerd) 제약이 스택 선택의 1순위 기준이 된다 → ADR-0002.
- 데이터 계층은 Cloudflare 네이티브(D1, Durable Objects, R2, KV, Vectorize, Queues/Workflows)를 우선 검토한다 → ADR-0003.
  - **2026-12-12 갱신**: D-001a(v3) 이후 데이터 계층은 관리형 PostgreSQL 중심으로 변경([ADR-0003](0003-data-storage.md) 개정 2), 실행 구조는 [ADR-0007](0007-runtime-platform.md)(엣지 + Gateway Worker + Containers). Cloudflare 호스팅·GitHub 결정 자체는 유지.
- 배포: PR별 preview, main 머지 시 production. 배포 자격증명은 최소 권한 API 토큰을 GitHub Secrets에 Owner가 등록.

## 확인 필요 사항
- 사용 기능별 요금제 요구사항(Free / Paid) — D-003
