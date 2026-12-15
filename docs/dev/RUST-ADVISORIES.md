# RustSec 경보 처리 기준 (cargo-deny × cargo-audit)

- 근거: ADR-0011 §6(cargo-deny advisories = 필수 게이트, cargo-audit = 보조), BASELINE SEC-08, HP-015 / HP-034 ②
- 대상: `deny.toml`, `.github/workflows/ci.yml` `supply-chain-rust`·`weekly-audit.yml`(HP-036: GitLab `supply-chain:rust`·`audit:weekly`에서 이식), `scripts/ci/cargo-audit.sh`

## 1. 결론

판정 기준은 **cargo-deny 하나**다. cargo-audit은 같은 RustSec DB를 다른 구현으로 한 번 더 읽어, cargo-deny가 놓친 경보가 있는지 확인하는 용도다. 예외(ignore) 목록도 `deny.toml` 한 곳에만 둔다. `cargo-audit.sh`가 `deny.toml [advisories]`의 `RUSTSEC-YYYY-NNNN`을 읽어 `--ignore`로 넘기므로, 같은 경보를 두 번 처리할 일이 생기지 않는다. 별도 `audit.toml`은 만들지 않는다.

## 2. 실행 위치

| 도구 | 버전·설치 | 실행 | 실패 조건 |
|---|---|---|---|
| cargo-deny | 0.22.3, 릴리스 tarball + 공식 `.sha256` 대조 | PR·main `supply-chain-rust`(전체 검사), 주간 `weekly-audit.yml`(advisories) | 취약점, yanked, unmaintained(워크스페이스 직접 의존) — `deny.toml` |
| cargo-audit | 0.23.0(crates.io 게시 2026-11-10), `cargo install --locked "cargo-audit@0.23.0"`(crates.io 체크섬 검증, 자체 Cargo.lock 고정) | 주간 `weekly-audit.yml`만(cargo-deny 다음 단계, cargo-deny가 실패해도 실행) | 취약점만(기본값). unmaintained·unsound·yanked는 경고로 출력만 |

### 2.1 cargo-audit 설치 방식 결정 (REVIEW-HP-034 m2, 2026-12-14)

| 확인 | 결과 |
|---|---|
| 릴리스 체크섬 파일 | 없음(`.sha256`·`.sha256sum`·`.sha512` 모두 404) |
| GitHub 릴리스 API 자산 `digest` 대조 | **이 세션에서 할 수 없음.** `api.github.com/repos/rustsec/rustsec/releases/...`가 403이다(세션 GitHub 접근 범위 밖. 공개 저장소 git 읽기만 허용되고, API는 다른 저장소에 push 권한 연결이 필요해 요청하지 않음) |
| 결정 | 리뷰 기준("접근 불가면 기록 후 `cargo install --locked`로 전환")에 따라 **릴리스 바이너리 + 자체 계산 SHA-256(TOFU) 방식을 폐기**하고 `cargo install --locked "cargo-audit@${CARGO_AUDIT_VERSION}"`로 바꿨다. 소스와 의존성은 crates.io 체크섬과 crate에 포함된 Cargo.lock으로 검증된다 |
| CI 시간 증가 | CI와 같은 이미지(`rust:1.100.1-slim-bookworm`, digest 고정)에서 `--cpus 2`로 실측: 빌드 **3분 41초**(크레이트 290개, `aws-lc-sys` 포함, cmake 없이 성공). 주 1회 → 월 약 +15분(D-022). `weekly-audit.yml` rust job 제한 시간 15분 안에 들어간다(약 5분 예상, GitHub Actions 실측 **확인 필요**) |
| 정책 고정 | `check-ci-policy` 규칙 13: 이 한 줄 외의 `cargo install cargo-audit`나 릴리스 tarball 다운로드가 있으면 실패 |

## 3. 중복·불일치 경보 처리

| 경우 | 의미 | 처리 |
|---|---|---|
| 두 도구가 같은 RUSTSEC ID 보고 | 정상 중복 | **한 건으로 분류**한다. cargo-deny 기준으로 대응(업데이트 또는 예외). 이슈·MR에는 ID 하나만 적는다 |
| cargo-deny만 보고 | cargo-deny 기준이 더 엄격함(unmaintained·yanked를 deny) | cargo-deny 기준대로 처리. cargo-audit 쪽은 할 일 없음 |
| cargo-audit만 보고 (취약점) | 두 도구의 의존성 그래프나 DB 시점이 다름. 예: cargo-deny는 `[graph]`의 기능·대상 기준, cargo-audit은 `Cargo.lock` 전체 | 해당 crate가 실제로 빌드에 들어가는지 확인(`cargo tree -i <crate> --all-features --target all`). 들어가면 cargo-deny 설정에 빠진 부분이 있는 것 → `deny.toml` 보완 MR + 업데이트. 안 들어가면(예: 쓰지 않는 플랫폼 전용) 사유를 붙여 `deny.toml` `ignore`에 추가 |
| cargo-audit만 경고 (unmaintained 등) | 정보성 | 처리 의무 없음. 직접 의존이면 대체재 검토를 백로그에 등록 |
| 한쪽만 DB 갱신 실패 | 네트워크·DB 문제 | 경보로 보지 않는다. 다음 주 실행 또는 수동 재실행으로 확인 |

## 4. 예외 등록 규칙

```toml
# deny.toml
[advisories]
ignore = [
  { id = "RUSTSEC-YYYY-NNNN", reason = "<영향 없음 근거>; 재검토 YYYY-MM-DD; MR !<번호>" },
]
```

- 사유와 재검토 날짜를 함께 적는다. 재검토 날짜는 최대 90일 뒤로 잡는다.
- 예외를 넣는 MR은 Architect 리뷰를 받는다(ADR-0011 §6 공급망 통제 변경).
- 주석 처리된 ID와 `[advisories]` 밖에 적힌 ID는 cargo-audit에 넘기지 않는다(`scripts/ci/test/cargo-audit.test.ts`로 고정).

## 5. 로컬 실행

```bash
cargo deny --locked check advisories
```

```bash
bash scripts/ci/cargo-audit.sh deny.toml
```

두 번째 명령은 `cargo-audit`이 PATH에 있어야 한다(설치: `cargo install --locked "cargo-audit@0.23.0"`, CI와 같음).
