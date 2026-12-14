# RustSec 경보 처리 기준 (cargo-deny × cargo-audit)

- 근거: ADR-0011 §6(cargo-deny advisories = 필수 게이트, cargo-audit = 보조), BASELINE SEC-08, HP-015 / HP-034 ②
- 대상: `deny.toml`, `.gitlab-ci.yml` `supply-chain:rust`·`audit:weekly`, `scripts/ci/cargo-audit.sh`

## 1. 결론

판정 기준은 **cargo-deny 하나**다. cargo-audit은 같은 RustSec DB를 다른 구현으로 한 번 더 읽어, cargo-deny가 놓친 경보가 있는지 확인하는 용도다. 예외(ignore) 목록도 `deny.toml` 한 곳에만 둔다. `cargo-audit.sh`가 `deny.toml [advisories]`의 `RUSTSEC-YYYY-NNNN`을 읽어 `--ignore`로 넘기므로, 같은 경보를 두 번 처리할 일이 생기지 않는다. 별도 `audit.toml`은 만들지 않는다.

## 2. 실행 위치

| 도구 | 버전·설치 | 실행 | 실패 조건 |
|---|---|---|---|
| cargo-deny | 0.22.3, 릴리스 tarball + 공식 `.sha256` 대조 | MR·main `supply-chain:rust`(전체 검사), 주간 `audit:weekly`(advisories) | 취약점, yanked, unmaintained(워크스페이스 직접 의존) — `deny.toml` |
| cargo-audit | 0.23.0(crates.io 게시 2026-11-10), 릴리스 tarball + 고정 SHA-256 | 주간 `audit:weekly`만(cargo-deny 다음 단계, cargo-deny가 실패해도 실행) | 취약점만(기본값). unmaintained·unsound·yanked는 경고로 출력만 |

cargo-audit 릴리스에는 체크섬 파일이 따로 없다(2026-12-14 확인: `.sha256`·`.sha256sum`·`.sha512` 모두 404). 그래서 내려받은 파일로 직접 계산한 SHA-256을 `.gitlab-ci.yml`에 고정했다. 같은 버전의 파일이 바뀌면 job이 실패한다. 이 값은 최초 내려받은 파일을 신뢰하는 방식(TOFU)이다. 원본이 처음부터 변조됐다면 검출하지 못한다는 한계가 있어 **확인 필요**로 둔다. 대안은 `cargo install --locked cargo-audit@0.23.0`이다. crates.io 체크섬으로 소스가 검증되는 대신, 주마다 소스 빌드 시간이 든다.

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

두 번째 명령은 `cargo-audit` 바이너리가 PATH에 있어야 한다(설치: 위 CI와 같은 tarball과 SHA-256).
