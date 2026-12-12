# Themes — Instrument · Quest

> 결론: **로그인 전 공개 홈 = Quest(항상 다크), 로그인 후 업무툴과 "빠른 보기" = Instrument(라이트/다크).** 두 테마는 같은 의미 토큰 이름을 공유하므로 컴포넌트는 테마를 모른다 — 값만 바뀐다.

## 1. 비교

| 항목 | Instrument | Quest |
|---|---|---|
| 목적 | 매일 쓰는 도구의 신뢰·효율 | 첫인상·기억에 남는 개성 |
| 대상 화면 | 로그인·가입, Platform 전체, 데스크톱(Tauri), Portfolio 빠른 보기 | 공개 랜딩, 공개 Portfolio(게임 표현) |
| 모드 | light · dark (시스템 따름 + 사용자 선택) | dark 고정 |
| 주 행동 `action.primary` | Instrument Blue | Rarity Gold |
| 링크 `link.default` | Instrument Blue | Instrument Blue(공유) |
| 포커스 `focus.ring` | Blue | Gold |
| 제목 서체 | Pretendard | Barlow Condensed(라틴 대문자) + Pretendard(한글) |
| 이미지 | 제품 화면·다이어그램만 | 별밤 오마주 키 아트, 3D 해달·동물 파티(QUEST.md) |
| 모션 | 120/200ms, 상태 설명용만 | 연출 루프 허용 — 일시정지 버튼·reduced-motion 정지 필수 |
| 밀도 | 높음(`typography.ui` 14px, 행 40px) | 낮음(큰 제목, 넓은 여백) |
| 공유하는 뼈대 | Tick(눈금)·Node(점) | Tick → HUD 진행 막대, Node → 월드맵 지점·파티 연결선 |

## 2. 적용 규칙

| 상황 | 테마 |
|---|---|
| `/` 및 공개 Portfolio 경로 | Quest |
| 공개 경로 + 빠른 보기 선택 | Instrument(시스템 모드) — 콘텐츠·URL 구조 동일 |
| 로그인·가입·비밀번호 등 인증 화면 | Instrument — 보안 입력은 연출 없이 |
| 로그인 후 모든 화면, 데스크톱 컴패니언 | Instrument |
| 오류 페이지(404/500) | 직전 세계를 따른다(공개 → Quest, 앱 → Instrument) |
| 이메일·OG 이미지 | Instrument light(이메일), Quest 키 아트(OG) |

금지: 업무툴 안에 Quest 요소(캐릭터·골드 CTA·Barlow 제목) 혼입. Quest 화면에 Instrument 고밀도 표 삽입(대신 빠른 보기로 안내).

## 3. 모드

| 테마 | 기본 | 사용자 선택 | 저장 |
|---|---|---|---|
| Instrument | `prefers-color-scheme` | 라이트 / 다크 / 시스템 | 로그인 전: 로컬 저장소. 로그인 후: 계정 설정 |
| Quest | dark | 없음 | — |

서버 렌더 HTML에 `data-theme`·`data-mode`를 넣어 첫 페인트 깜박임을 막는다. 테마 토글 전환은 애니메이션하지 않는다.

## 4. 로그인 전환 (CONCEPT §10.1 "세계가 바뀐다")

| 단계 | 일어나는 일 | 토큰 |
|---|---|---|
| 1 | Quest 메뉴 `New Game`(가입) 또는 `Continue`(로그인) 활성화 | — |
| 2 | 모든 Quest 루프(별·소용돌이·호흡·입자) 즉시 정지 | — |
| 3 | 화면 전체가 Instrument `bg.canvas`로 페이드 | `duration.slow` 320ms, `easing.standard` |
| 4 | Instrument 인증 화면 표시, 포커스는 첫 입력 필드의 레이블된 컨트롤 | — |
| 5 | 로그아웃 → 공개 홈(Quest)으로 복귀, 모션 설정은 기존 선택 유지 | — |

- `prefers-reduced-motion: reduce` 또는 HUD에서 모션을 끈 경우: 3단계를 생략하고 즉시 전환.
- 페이드는 전환 연출일 뿐 정보가 아니다 — 페이드 중 입력을 막지 않고, 320ms를 넘기지 않는다.

## 5. 두 세계를 잇는 규칙

1. 같은 콘텐츠: 공개 Portfolio의 Quest 표현과 빠른 보기는 **동일 원문**에서 렌더한다(텍스트 이중 관리 금지).
2. 같은 근거 문법: Quest 스킬 해금 = Instrument Provenance Tick. 근거 없는 주장은 두 세계 모두 "잠김/미확인".
3. 같은 이름: 의미 토큰 이름이 같으므로 Button·Link·Dialog 등은 한 구현으로 두 테마를 지원한다. Quest 전용 컴포넌트는 QuestHUD·QuickViewToggle·캐릭터 카드뿐.
