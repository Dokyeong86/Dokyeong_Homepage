# ADR-0009 사용자 PC 연산: L1 하이브리드(선택형 Tauri 데스크톱 컴패니언, 공용 Rust 코어, E2EE 동기화)

- 상태: **Accepted** — §1(Owner 결정 D-001d, AP-001 §3.3, AP-002 §3.2) / **Proposed** — §3 암호 설계 세부, §4 데스크톱 보안 세부, §6 Owner 미결 질문
- 일자: 2026-12-12
- 결정자: Owner (Architect 초안, PM 리뷰)
- 관련 Duet: D-001d(L1 하이브리드), D-001e(균형 원칙: 데스크톱은 Phase 4 이후 PoC)
- 관련: [AP-001 §3](../architecture/proposals/AP-001-backend-microservices-local-compute.md), ADR-[0003 §4](0003-data-storage.md), [0004](0004-auth-and-token-security.md), [0011](0011-monorepo-and-toolchain.md), BASELINE SEC-33·SEC-34

## 1. 결론 (Accepted)

| 항목 | 결정 |
|---|---|
| 구조 | 웹은 유지하고, **선택형 데스크톱 컴패니언(Tauri 2.x, 조회 2.13.0)** 을 추가. 웹을 대체하지 않음 |
| 공용 코어 | Ontology 엔진은 `crates/ontology-core` **단일 Rust 구현**을 서버 서비스·데스크톱·(선택) 브라우저 WASM이 공유 |
| 데이터 위치 | 사용자 설정으로 명시: **클라우드 / 하이브리드 / 로컬**. 동의 화면·처리방침에 반영 |
| 동기화 | 이벤트 기반(ADR-0003 §4). 로컬·하이브리드 모드에서 서버는 **E2EE 암호문만** 저장 |
| 일정 | 데스크톱은 **Phase 4 이후 PoC**. 지금은 코어가 데스크톱·WASM에서도 빌드 가능한 구조로만 유지(최소 구현) |

## 2. 데이터 위치 정책

| 모드 | 원본 데이터 | Ontology | 임베딩·검색 | 3rd-party 토큰 | 서버가 볼 수 있는 것 | 기능 제약 |
|---|---|---|---|---|---|---|
| 클라우드(기본) | 서버 | 서버 | 서버(pgvector) | token-vault(ADR-0004) | 평문(테넌트 격리·암호화 저장) | 없음 |
| 하이브리드 | PC + 서버 E2EE 사본 | PC(정본) + 서버 E2EE 이벤트 | PC | PC OS 키체인 | 암호문 + 동기화 메타데이터 | 서버 측 검색·비서·브리핑은 PC 온라인 시에만(PC가 처리) |
| 로컬 | PC만 | PC만 | PC | PC OS 키체인 | 계정·기기 목록만 | 멀티 디바이스·모바일 불가, 기기 분실 시 복구는 §3 복구 키에 의존 |

규칙: 모드 전환은 명시적 사용자 동작 + 영향 고지. 클라우드→로컬 전환 시 서버 데이터 삭제 절차(SEC-14) 수행.

## 3. E2EE 동기화 (Proposed — Phase 4 설계에서 확정)

| 요소 | 초안 |
|---|---|
| 키 계층 | 사용자 계정 키(무작위 256-bit) → 기기별 키쌍(X25519)으로 래핑해 기기에 배포. 서버는 래핑된 키만 중계 |
| 기기 추가 | 기존 기기 승인(QR 등) 또는 복구 키. HPKE(RFC 9180) 기반 키 전달 검토 |
| 이벤트 암호화 | AEAD(AES-256-GCM 또는 XChaCha20-Poly1305 — 대량 메시지 nonce 관리 고려해 Phase 4 결정), AAD에 `user_id`·`device_id`·`seq` 바인딩 |
| 라이브러리 | 감사 이력 있는 구현만(aws-lc-rs, RustCrypto 계열 중 선택). 자체 암호 프리미티브 구현 금지 |
| 서버 역할 | 암호문 이벤트 저장·순서 부여·중계. 복호화 키 없음 |

## 4. 데스크톱 보안 요건 (PoC 범위에 포함, Proposed 세부)

| 항목 | 요건 |
|---|---|
| 권한 모델 | Tauri capabilities 최소 허용 목록(파일 접근은 사용자가 고른 경로만), 셸 실행 비활성 |
| Webview | 원격 콘텐츠 로드 금지(번들된 UI만), 엄격 CSP, IPC 명령은 입력 검증 |
| 업데이트 | 서명된 업데이트만 설치(Tauri updater 서명 검증), HTTPS 배포 |
| 코드 서명 | Windows Authenticode, macOS Developer ID + 공증 — **유료 인증서·개발자 계정 필요 → Owner 결정 대상** |
| 토큰 보관 | 3rd-party OAuth는 루프백 redirect + PKCE(RFC 8252), 토큰은 OS 키체인(macOS Keychain, Windows Credential Manager/DPAPI, Linux Secret Service) |
| 로컬 DB | 디스크 암호화(OS 제공) 전제 + 민감 원문은 앱 수준 암호화 검토 |
| 엔터프라이즈 배포 | MDM 배포 패키지 형식은 PoC에서 확인 |

## 5. 지금 하는 최소 구현 (Accepted, 균형 원칙)
- `crates/ontology-core`(Phase 4 생성) 및 모든 `domain-*` crate는 tokio·sqlx·axum·worker 등 런타임·플랫폼 crate 금지(ADR-0011 §5 금지 목록) → 데스크톱·WASM 이식성 확보.
- `ontology-core` 생성 시 CI에 `cargo check -p ontology-core --target wasm32-unknown-unknown` 추가(`rust-toolchain.toml` targets에 추가).
- `apps/desktop`(Tauri UI)은 Phase 4 PoC 전까지 만들지 않는다.

## 6. Owner 결정 필요 (Phase 4 전, 지금은 미결로 둠)
1. 로컬 모드에서 모든 기기와 복구 키를 잃으면 데이터 복구 불가 — 이 정책을 수용할지
2. 코드 서명 인증서·Apple 개발자 계정 등 유료 리소스 승인 시점
3. 로컬 모델 추론(LLM·임베딩) 범위 — 별도 ADR(모델 출처·라이선스 포함)

## 7. 확인 필요 사항
- Tauri 2.13.0의 capabilities·updater 서명 세부(공식 문서)
- 브라우저 WASM 실행 시 저장 한도(OPFS)·데이터 삭제 정책(AP-001 §3.1)
- 로컬·서버 간 데이터 이동의 개인정보 국외 이전 해당 여부 — 법률 검토 필요
