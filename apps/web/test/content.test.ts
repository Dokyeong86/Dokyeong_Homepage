import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anonymizedNames,
  kstStamp,
  mainQuestProgress,
  partySize,
  questJournal,
  skillStates,
  sortSideQuests,
} from "../src/content/derive.ts";
import { buildModeFromEnv, loadContent } from "../src/content/load.ts";
import type { ContentIssue, RawContent } from "../src/content/types.ts";
import { bodyViolations, formatIssue, suggest, validateContent } from "../src/content/validate.ts";
import { fileExists, quest, validRaw } from "./fixtures.ts";

type Mode = "production" | "preview";

function run(raw: RawContent, mode: Mode = "production") {
  return validateContent(raw, { mode, fileExists });
}

/** Mutates a fresh valid fixture and returns the errors of the given rule. */
function errorsFor(
  rule: string,
  mutate: (raw: RawContent) => void,
  mode: Mode = "production",
): ContentIssue[] {
  const raw = validRaw();
  mutate(raw);
  const result = run(raw, mode);
  assert.equal(result.content, null, "invalid content must not produce a content object");
  return result.errors.filter((e) => e.rule === rule);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- deep, rule-specific fixture edits
const data = (file: { data: unknown }) => file.data as Record<string, any>;

test("valid fixture passes in production with no errors", () => {
  const result = run(validRaw());
  assert.deepEqual(result.errors, []);
  assert.ok(result.content);
});

test("repository content: valid in preview, blocked in production only by placeholders (AC-104)", () => {
  const preview = loadContent("preview");
  assert.deepEqual(preview.errors.map(formatIssue), []);
  const production = loadContent("production");
  assert.equal(production.content, null);
  assert.ok(production.errors.length > 0);
  assert.deepEqual([...new Set(production.errors.map((e) => e.rule))], ["AC-104"]);
});

test("build mode is production unless DK_CONTENT_MODE=preview (fail-closed)", () => {
  assert.equal(buildModeFromEnv({}), "production");
  assert.equal(buildModeFromEnv({ DK_CONTENT_MODE: "prod" }), "production");
  assert.equal(buildModeFromEnv({ DK_CONTENT_MODE: "preview" }), "preview");
});

test("AC-101: errors carry file, field path, expected and actual", () => {
  const [error] = errorsFor("schema", (raw) => {
    data(raw.profile).tagline = "가".repeat(81);
  });
  assert.ok(error);
  assert.equal(error.file, "content/profile.yaml");
  assert.equal(error.path, "tagline");
  assert.equal(error.expected, "80자 이하");
  assert.equal(error.actual, "81자");
  assert.match(formatIssue(error), /content\/profile\.yaml › tagline: 기대 80자 이하 \/ 실제 81자/);
});

test("AC-040: skills have no manual state field", () => {
  const errors = errorsFor("AC-040", (raw) => {
    data(raw.skills).skills[0].status = "unlocked";
  });
  assert.equal(errors.length, 1);
  assert.equal(errors[0]?.path, "skills[0]");
});

test("AC-040/042: unlock = published references only (0 / 1 / 2 refs, drafts ignored)", () => {
  const raw = validRaw();
  raw.quests.push(
    quest("side-b", { skills: ["sales"] }),
    quest("draft-c", { status: "draft", skills: ["research"] }),
  );
  const result = run(raw);
  assert.ok(result.content);
  const states = Object.fromEntries(
    skillStates(result.content.skills.skills, result.content.quests).map((s) => [s.skill.id, s]),
  );
  assert.equal(states.sales?.unlocked, true);
  assert.equal(states.sales?.evidence.length, 2);
  assert.equal(states.roadmap?.evidence.length, 1);
  assert.equal(states.research?.unlocked, false, "only a draft references it");
  assert.equal(states.research?.evidence.length, 0);
  // Unreferenced skills are not errors, only info warnings (§4.5 rule 5).
  assert.ok(result.warnings.some((w) => w.path === "skills(research)"));
});

test("AC-041: unknown skill id fails with file, skills[i], id and suggestions — drafts included", () => {
  const errors = errorsFor("AC-041", (raw) => {
    raw.quests.push(quest("draft-x", { status: "draft", skills: ["sales", "salse"] }));
  });
  assert.equal(errors.length, 1);
  assert.equal(errors[0]?.file, "content/quests/draft-x.yaml");
  assert.equal(errors[0]?.path, "skills[1]");
  assert.equal(errors[0]?.actual, '"salse"');
  assert.match(errors[0]?.expected ?? "", /유사 후보: sales/);
});

test("suggest() ranks near ids", () => {
  assert.deepEqual(suggest("roadmp", ["roadmap", "sales", "research"]), ["roadmap"]);
  assert.deepEqual(suggest("zzzzzz", ["roadmap"]), []);
});

test("AC-103: duplicate slug (.yaml + .yml)", () => {
  const errors = errorsFor("AC-103", (raw) => {
    const copy = quest("side-a", {});
    raw.quests.push({ ...copy, file: "content/quests/side-a.yml" });
  });
  assert.ok(errors.some((e) => e.actual.startsWith("side-a")));
});

test("AC-103: duplicate skill id, duplicate branch id, undefined branch", () => {
  const dupSkill = errorsFor("AC-103", (raw) => {
    data(raw.skills).skills.push({
      id: "sales",
      branch: "business",
      label: "x",
      description: "x",
      order: 9,
    });
  });
  assert.ok(dupSkill.some((e) => e.expected === "전역 유일한 스킬 ID"));
  const dupBranch = errorsFor("AC-103", (raw) => {
    data(raw.skills).branches.push({ id: "business", label: "x", order: 9 });
  });
  assert.ok(dupBranch.some((e) => e.expected === "유일한 브랜치 ID"));
  const badBranch = errorsFor("AC-103", (raw) => {
    data(raw.skills).skills[0].branch = "nope";
  });
  assert.ok(badBranch.some((e) => e.path === "skills[0].branch" && e.actual === '"nope"'));
});

test("AC-103: published main quest must be exactly one", () => {
  const none = errorsFor("AC-103", (raw) => {
    data(raw.quests[0]!).type = "side";
  });
  assert.ok(none.some((e) => /0건/.test(e.actual)));
  const two = errorsFor("AC-103", (raw) => {
    raw.quests.push(quest("main-2", { type: "main" }));
  });
  assert.ok(two.some((e) => /2건/.test(e.actual)));
  // A draft main does not count.
  const raw = validRaw();
  raw.quests.push(quest("main-draft", { type: "main", status: "draft" }));
  assert.deepEqual(run(raw).errors, []);
});

test("AC-103: at most 3 featured published quests", () => {
  const errors = errorsFor("AC-103", (raw) => {
    for (const slug of ["f1", "f2", "f3", "f4"]) raw.quests.push(quest(slug, { featured: true }));
  });
  assert.ok(errors.some((e) => e.path === "featured" && /4건/.test(e.actual)));
});

test("AC-104: production rejects TBD placeholders in published content; preview allows them", () => {
  const mutate = (raw: RawContent) => {
    data(raw.profile).tagline = "{{TBD: 한 줄 소개}}";
    data(raw.quests[1]!).objective = "{{TBD: 목표}}";
  };
  const errors = errorsFor("AC-104", mutate);
  assert.deepEqual(errors.map((e) => `${e.file} ${e.path}`).sort(), [
    "content/profile.yaml tagline",
    "content/quests/side-a.yaml objective",
  ]);
  const raw = validRaw();
  mutate(raw);
  const preview = run(raw, "preview");
  assert.ok(preview.content, "preview renders placeholders");
  assert.equal(preview.warnings.filter((w) => w.rule === "AC-104").length, 2);
});

test("AC-104: placeholders in drafts are allowed in production", () => {
  const raw = validRaw();
  raw.quests.push(
    quest("draft-tbd", {
      status: "draft",
      title: "{{TBD: 제목}}",
      clearance: { status: "pending", by: "owner", date: "2026-12-13" },
    }),
  );
  assert.deepEqual(run(raw).errors, []);
});

test("AC-104: production rejects a published quest without approved clearance", () => {
  const errors = errorsFor("AC-104", (raw) => {
    data(raw.quests[1]!).clearance.status = "pending";
  });
  assert.equal(errors.length, 1);
  assert.equal(errors[0]?.path, "clearance.status");
});

test("AC-105: body text rejects raw HTML, handlers, style=, external images and components", () => {
  for (const [text, finding] of [
    ["<script>alert(1)</script>", "<script>"],
    ['<iframe src="https://x"></iframe>', "<iframe>"],
    ["<style>p{}</style>", "<style>"],
    ['<a onclick="x()">', "인라인 이벤트 핸들러(on*=)"],
    ['<p style="color:red">', "style= 속성"],
    ["![x](https://cdn.example.com/a.png)", "외부 이미지 URL"],
    ["<Chart data={1} />", "허용 목록 외 컴포넌트/HTML <Chart>"],
  ] as const) {
    assert.ok(bodyViolations(text).includes(finding), `${text} → ${finding}`);
  }
  assert.deepEqual(bodyViolations("일반 문단. 1 < 2 이고 a=b 입니다."), []);
  const errors = errorsFor("AC-105", (raw) => {
    data(raw.quests[1]!).body = ["좋은 문단", '<img src="https://x/y.png">'];
  });
  assert.equal(errors[0]?.path, "body[1]");
});

test("AC-108: metric needs period and source; metrics and outcome cannot both be empty", () => {
  const missing = errorsFor("AC-108", (raw) => {
    data(raw.quests[1]!).reward.metrics = [{ label: "x", value: "1" }];
  });
  assert.deepEqual(missing.map((e) => e.path).sort(), [
    "reward.metrics[0].period",
    "reward.metrics[0].source",
  ]);
  const empty = errorsFor("AC-108", (raw) => {
    data(raw.quests[1]!).reward = { metrics: [] };
  });
  assert.equal(empty[0]?.path, "reward");
  const raw = validRaw();
  data(raw.quests[1]!).reward = { outcome: "정성 결과" };
  assert.deepEqual(run(raw).errors, []);
});

test("AC-110: unknown asset references and missing files fail", () => {
  const ref = errorsFor("AC-110", (raw) => {
    data(raw.profile).avatar = "char-otterr";
  });
  assert.equal(ref[0]?.path, "avatar");
  assert.match(ref[0]?.expected ?? "", /char-otter/);
  const missing = errorsFor("AC-110", (raw) => {
    data(raw.assets).assets[2].file = "missing.jpg";
  });
  assert.match(missing[0]?.expected ?? "", /docs\/assets\/missing\.jpg/);
});

test("AC-113: person-photo banned; licensed needs license+sourceUrl; product-screenshot needs approved clearance", () => {
  const photo = errorsFor("AC-113", (raw) => {
    data(raw.assets).assets[2].kind = "person-photo";
  });
  assert.equal(photo.length, 1);
  const licensed = errorsFor("schema", (raw) => {
    data(raw.assets).assets[2].kind = "licensed";
  });
  assert.deepEqual(licensed.map((e) => e.path).sort(), [
    "assets[2].license",
    "assets[2].sourceUrl",
  ]);
  const screenshot = errorsFor("AC-113", (raw) => {
    Object.assign(data(raw.assets).assets[2], {
      kind: "product-screenshot",
      clearance: { status: "pending", by: "owner", date: "2026-12-13" },
    });
  });
  assert.equal(screenshot[0]?.path, "assets[2].clearance.status");
});

test("AC-114: alt required unless decorative; decorative must not carry alt", () => {
  const noAlt = errorsFor("AC-114", (raw) => {
    delete data(raw.assets).assets[2].alt;
  });
  assert.equal(noAlt[0]?.path, "assets[2].alt");
  const both = errorsFor("AC-114", (raw) => {
    data(raw.assets).assets[2].decorative = true;
  });
  assert.equal(both.length, 1);
  const raw = validRaw();
  Object.assign(data(raw.assets).assets[2], { decorative: true });
  delete data(raw.assets).assets[2].alt;
  assert.deepEqual(run(raw).errors, []);
});

test("§5.5: party asset must be labelled AI 에이전트 캐릭터", () => {
  const errors = errorsFor("§5.5", (raw) => {
    data(raw.party).agents[0].asset = "char-otter";
  });
  assert.equal(errors[0]?.path, "agents[0].asset");
});

test("§5.5: main-quest phase order, at most one active, active only after done", () => {
  const twoActive = errorsFor("schema", (raw) => {
    data(raw.mainQuest).phases[2].status = "active";
  });
  assert.ok(twoActive.some((e) => e.expected === "active 최대 1건"));
  const outOfOrder = errorsFor("schema", (raw) => {
    data(raw.mainQuest).phases = [
      { id: "P0", label: "a", status: "locked" },
      { id: "P1", label: "b", status: "done" },
    ];
  });
  assert.ok(outOfOrder.some((e) => e.path === "phases[1].status"));
  const wrongId = errorsFor("schema", (raw) => {
    data(raw.mainQuest).phases[1].id = "P3";
  });
  assert.ok(wrongId.some((e) => e.path === "phases[1].id"));
});

test("§5.2: contact URLs must be https or mailto; career end null at most once", () => {
  const url = errorsFor("schema", (raw) => {
    data(raw.profile).contact.channels[0].url = "javascript:alert(1)";
  });
  assert.equal(url[0]?.path, "contact.channels[0].url");
  const ongoing = errorsFor("schema", (raw) => {
    data(raw.profile).career.push({
      start: "2021-01",
      end: null,
      role: "x",
      org: { name: "y", display: "public" },
    });
  });
  assert.ok(ongoing.some((e) => e.path === "career[].end"));
});

test("§5.4: period.end must not precede start; writing updatedAt ≥ publishedAt", () => {
  const period = errorsFor("schema", (raw) => {
    data(raw.quests[1]!).period = { start: "2024-05", end: "2024-01" };
  });
  assert.equal(period[0]?.path, "period.end");
  const writing = errorsFor("schema", (raw) => {
    raw.writing.push({
      file: "content/writing/a.yaml",
      data: {
        title: "t",
        summary: "s",
        publishedAt: "2026-12-10",
        updatedAt: "2026-12-01",
        status: "published",
      },
    });
  });
  assert.equal(writing[0]?.path, "updatedAt");
});

test("AC-060: featured → in progress → period.end descending", () => {
  const q = (slug: string, featured: boolean, end: string | null, start = "2020-01") => ({
    slug,
    featured,
    period: { start, end },
  });
  const sorted = sortSideQuests([
    q("old", false, "2021-01"),
    q("open", false, null),
    q("new", false, "2024-06"),
    q("feat", true, "2019-01"),
  ]);
  assert.deepEqual(
    sorted.map((s) => s.slug),
    ["feat", "open", "new", "old"],
  );
});

test("questJournal: drafts only in preview", () => {
  const raw = validRaw();
  raw.quests.push(quest("draft-z", { status: "draft" }));
  const content = run(raw).content;
  assert.ok(content);
  assert.deepEqual(
    questJournal(content.quests, "production").side.map((q) => q.slug),
    ["side-a"],
  );
  assert.ok(questJournal(content.quests, "preview").side.some((q) => q.slug === "draft-z"));
});

test("AC-020: progress comes from phase states — text, no percentage", () => {
  const p = mainQuestProgress({
    title: "t",
    startedAt: "2026-12-12",
    phases: [
      { id: "P0", label: "Foundation", status: "done" },
      { id: "P1", label: "Portfolio MVP", status: "active" },
      { id: "P2", label: "Accounts", status: "locked" },
      { id: "P3", label: "Integrations", status: "locked" },
      { id: "P4", label: "Ontology", status: "locked" },
      { id: "P5", label: "Beta", status: "locked" },
    ],
  });
  assert.equal(p.text, "Phase 1 / 5 · Portfolio MVP");
  assert.doesNotMatch(p.text + p.spoken, /%/);
  const none = mainQuestProgress({
    title: "t",
    startedAt: "2026-12-12",
    phases: [{ id: "P0", label: "Foundation", status: "locked" }],
  });
  assert.equal(none.text, "Phase 0 / 0 · Foundation");
});

test("AC-021: PARTY n = agents + 1, LAST SAVE is KST", () => {
  assert.equal(partySize(4), 5);
  assert.deepEqual(kstStamp(new Date("2026-12-13T15:30:00Z")), {
    iso: "2026-12-14T00:30+09:00",
    text: "2026-12-14 00:30 KST",
  });
});

test("AC-106: anonymized organisation names are collected for the output check", () => {
  const content = run(validRaw()).content;
  assert.ok(content);
  assert.deepEqual(anonymizedNames(content).sort(), ["Acme Dental", "Secret Corp"]);
});

test("YAML parse errors are reported per file", () => {
  // loadContent on a real directory: covered by the repository content test; here the reader
  // contract — invalid documents become a validation error instead of a crash.
  const raw = validRaw();
  raw.skills = { file: "content/skills.yaml", data: "not a mapping" };
  const result = run(raw);
  assert.ok(result.errors.some((e) => e.file === "content/skills.yaml" && e.path === "(루트)"));
});
