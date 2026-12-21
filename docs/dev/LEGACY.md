# Legacy 코드 보존 기록 (HP-002)

- 작성: Dev agent, 2026-12-12 (RUN-03 B2)
- 기준 커밋(제거 직전 HEAD): **`ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc`**
  (`docs: switch public home to cinematic business RPG; archive pixel v1; add D-012 image sourcing (HP-103, HP-107)`, 2026-12-12)
- `legacy-v0` 태그: 이번 런에서는 **만들지 않음**(오케스트레이터 지시 — 세션에서 태그 생성·push 금지). Owner가 필요하면 아래 명령으로 생성한다.

```bash
git tag -a legacy-v0 ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc -m "Legacy Next.js 15 + FastAPI app before zero-base rebuild (HP-002)"
git push origin legacy-v0
```

## 제거한 경로

| 경로 | 내용 |
|---|---|
| `src/`, `public/`, `types`, `next.config.ts`, `next-env.d.ts`, `eslint.config.mjs`(구), `postcss.config.mjs`, `tsconfig.json`(구), `package.json`(구), `package-lock.json` | 루트 Next.js 15 앱 |
| `frontend/` | 루트 앱과 중복된 Next.js 15 앱(Tailwind) |
| `backend/` | FastAPI(`main.py`, `requirements.txt`) |
| `vercel.json` | Vercel 배포 설정 — **Vercel 프로젝트 연동 해제는 Owner 수행(D-003-4)** |

유지: `README.md`(갱신), `CLAUDE.md`, `.claude/`, `docs/`, `.gitignore`(새 스택 기준으로 재작성).
`eslint.config.js`(새 flat config)와 `package.json`(새 pnpm workspace 루트)은 같은 이름의 **새 파일**이다.

## 복원 방법

```bash
# 전체 레거시 트리를 별도 디렉터리로 꺼내 보기
git worktree add ../legacy-v0 ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc

# 특정 경로만 현재 브랜치로 복원
git checkout ddad6bbe5b17b1d70fc9426ad5c1b5e912020cfc -- backend/ frontend/
```

## 커밋 분리 권고 (AC HP-002-3)

제거 커밋과 스캐폴드 커밋을 분리한다. 제거 커밋에는 위 "제거한 경로"의 삭제와 이 문서만 넣는다.
