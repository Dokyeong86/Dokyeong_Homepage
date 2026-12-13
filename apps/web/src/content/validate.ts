/**
 * Build-time content validation (SPEC-001 §5.7, AC-040~AC-113). Pure: no file system access — the
 * caller passes parsed YAML documents and a `fileExists` probe, so every rule is unit-testable with
 * in-memory fixtures (AC-102).
 *
 * A tiny hand-written validator instead of a schema library: the rules are few, cross-file rules
 * (skill references, unlocks, anonymized names) need custom code anyway, and the error format must
 * carry file · field path · expected · actual (AC-101). No new dependency.
 */
import type {
  Agent,
  Asset,
  AssetKind,
  AssetManifest,
  BuildMode,
  Branch,
  CareerEntry,
  ContactChannel,
  Content,
  ContentIssue,
  ImageFile,
  MainQuest,
  Metric,
  Org,
  Profile,
  Quest,
  RawContent,
  RawFile,
  Skill,
  SkillsFile,
  Writing,
} from "./types.ts";

export interface ValidateOptions {
  mode: BuildMode;
  /** Probe for asset files, path relative to the repository root. */
  fileExists: (repoRelativePath: string) => boolean;
}

export interface ValidationResult {
  content: Content | null;
  errors: ContentIssue[];
  /** Informational (e.g. a skill nothing references yet, placeholders allowed in preview). */
  warnings: ContentIssue[];
}

export const TBD_PATTERN = /TBD:/;
export const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PHASE_ID = /^P[0-5]$/;
export const AGENT_LABEL = "AI 에이전트 캐릭터";

/** A pre-formatted measurement ("81자", "2개") shown verbatim as the actual value. */
const measured = (text: string) => ({ measured: text });

function describe(value: unknown): string {
  if (isRecord(value) && typeof value.measured === "string") return value.measured;
  if (value === undefined) return "(없음)";
  if (value === null) return "null";
  if (typeof value === "string")
    return JSON.stringify(value.length > 60 ? `${value.slice(0, 57)}...` : value);
  if (Array.isArray(value)) return `배열(${value.length})`;
  if (typeof value === "object") return "객체";
  return String(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Collects issues for one file. */
class Reader {
  readonly file: string;
  readonly errors: ContentIssue[];

  constructor(file: string, errors: ContentIssue[]) {
    this.file = file;
    this.errors = errors;
  }

  error(path: string, expected: string, actual: unknown, rule = "schema"): void {
    this.errors.push({ rule, file: this.file, path, expected, actual: describe(actual) });
  }

  record(value: unknown, path: string): Record<string, unknown> | undefined {
    if (isRecord(value)) return value;
    this.error(path || "(루트)", "객체(키: 값)", value);
    return undefined;
  }

  string(
    obj: Record<string, unknown>,
    key: string,
    path: string,
    opts: { optional?: boolean; max?: number; pattern?: RegExp; patternName?: string } = {},
  ): string | undefined {
    const value = obj[key];
    const at = path ? `${path}.${key}` : key;
    if (value === undefined || value === null || value === "") {
      if (!opts.optional) this.error(at, "비어 있지 않은 문자열", value);
      return undefined;
    }
    if (typeof value !== "string") {
      this.error(at, "문자열", value);
      return undefined;
    }
    if (opts.max !== undefined && [...value].length > opts.max) {
      this.error(at, `${opts.max}자 이하`, measured(`${[...value].length}자`));
    }
    if (opts.pattern && !opts.pattern.test(value)) {
      this.error(at, opts.patternName ?? `형식 ${opts.pattern}`, value);
    }
    return value;
  }

  enumValue<T extends string>(
    obj: Record<string, unknown>,
    key: string,
    path: string,
    allowed: readonly T[],
    opts: { optional?: boolean } = {},
  ): T | undefined {
    const value = obj[key];
    const at = path ? `${path}.${key}` : key;
    if (value === undefined && opts.optional) return undefined;
    if (typeof value === "string" && (allowed as readonly string[]).includes(value))
      return value as T;
    this.error(at, allowed.join(" | "), value);
    return undefined;
  }

  number(obj: Record<string, unknown>, key: string, path: string): number | undefined {
    const value = obj[key];
    const at = path ? `${path}.${key}` : key;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    this.error(at, "숫자", value);
    return undefined;
  }

  boolean(obj: Record<string, unknown>, key: string, path: string): boolean {
    const value = obj[key];
    if (value === undefined) return false;
    if (typeof value === "boolean") return value;
    this.error(path ? `${path}.${key}` : key, "true | false", value);
    return false;
  }

  array(
    obj: Record<string, unknown>,
    key: string,
    path: string,
    opts: { min?: number; optional?: boolean } = {},
  ): unknown[] {
    const value = obj[key];
    const at = path ? `${path}.${key}` : key;
    if (value === undefined && opts.optional) return [];
    if (!Array.isArray(value)) {
      this.error(at, "배열", value);
      return [];
    }
    if (opts.min !== undefined && value.length < opts.min) {
      this.error(at, `${opts.min}개 이상`, measured(`${value.length}개`));
    }
    return value;
  }

  stringList(
    obj: Record<string, unknown>,
    key: string,
    path: string,
    opts: { min?: number; optional?: boolean } = {},
  ): string[] {
    const at = path ? `${path}.${key}` : key;
    const out: string[] = [];
    this.array(obj, key, path, opts).forEach((item, i) => {
      if (typeof item === "string" && item.length > 0) out.push(item);
      else this.error(`${at}[${i}]`, "비어 있지 않은 문자열", item);
    });
    return out;
  }
}

/** Levenshtein distance, for "did you mean" suggestions (AC-041). */
export function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = prev[j] ?? 0;
      prev[j] = Math.min(above + 1, (prev[j - 1] ?? 0) + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = above;
    }
  }
  return prev[b.length] ?? 0;
}

export function suggest(id: string, candidates: readonly string[]): string[] {
  return candidates
    .map((c) => ({ c, d: c.includes(id) || id.includes(c) ? 0 : editDistance(id, c) }))
    .filter(({ d }) => d <= Math.max(2, Math.floor(id.length / 3)))
    .sort((x, y) => x.d - y.d || x.c.localeCompare(y.c))
    .slice(0, 3)
    .map(({ c }) => c);
}

function readOrg(
  r: Reader,
  obj: Record<string, unknown>,
  key: string,
  path: string,
): Org | undefined {
  const at = path ? `${path}.${key}` : key;
  const raw = r.record(obj[key], at);
  if (!raw) return undefined;
  const name = r.string(raw, "name", at);
  const display = r.enumValue(raw, "display", at, ["public", "anonymized"] as const);
  return name && display ? { name, display } : undefined;
}

function readClearance(
  r: Reader,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  optional = false,
) {
  const at = path ? `${path}.${key}` : key;
  if (obj[key] === undefined && optional) return undefined;
  const raw = r.record(obj[key], at);
  if (!raw) return undefined;
  const status = r.enumValue(raw, "status", at, ["approved", "pending"] as const);
  const by = r.enumValue(raw, "by", at, ["owner"] as const);
  const date = r.string(raw, "date", at, { pattern: DATE, patternName: "YYYY-MM-DD" });
  return status && by && date ? { status, by, date } : undefined;
}

function readProfile(file: RawFile, errors: ContentIssue[]): Profile | undefined {
  const r = new Reader(file.file, errors);
  const p = r.record(file.data, "");
  if (!p) return undefined;
  const name = r.string(p, "name", "");
  const nameLatin = r.string(p, "nameLatin", "", { optional: true });
  const cls = r.string(p, "class", "", { max: 40 });
  const factionRaw = r.record(p.faction, "faction");
  const factionLabel = factionRaw ? r.string(factionRaw, "label", "faction") : undefined;
  const factionDisplay = factionRaw
    ? r.enumValue(factionRaw, "display", "faction", ["public", "anonymized"] as const)
    : undefined;
  const tagline = r.string(p, "tagline", "", { max: 80 });
  const summary = r.string(p, "summary", "", { max: 300 });
  let level: Profile["level"];
  if (p.level !== undefined) {
    const lv = r.record(p.level, "level");
    const value = lv ? r.string(lv, "value", "level") : undefined;
    const basis = lv ? r.string(lv, "basis", "level") : undefined;
    if (value && basis) level = { value, basis };
  }
  const base = r.string(p, "base", "", { optional: true });
  const avatar = r.string(p, "avatar", "");

  const career: CareerEntry[] = [];
  r.array(p, "career", "", { min: 1 }).forEach((item, i) => {
    const at = `career[${i}]`;
    const c = r.record(item, at);
    if (!c) return;
    const start = r.string(c, "start", at, { pattern: YEAR_MONTH, patternName: "YYYY-MM" });
    let end: string | null = null;
    if (c.end !== null && c.end !== undefined) {
      end = r.string(c, "end", at, { pattern: YEAR_MONTH, patternName: "YYYY-MM | null" }) ?? null;
    }
    if (start && end && end < start) r.error(`${at}.end`, `start(${start}) 이후`, end);
    const role = r.string(c, "role", at);
    const org = readOrg(r, c, "org", at);
    const sum = r.string(c, "summary", at, { optional: true });
    if (start && role && org)
      career.push({ start, end, role, org, ...(sum ? { summary: sum } : {}) });
  });
  const ongoing = career.filter((c) => c.end === null).length;
  if (ongoing > 1) r.error("career[].end", "null(진행 중)은 최대 1건", measured(`${ongoing}건`));

  const channels: ContactChannel[] = [];
  const contact = r.record(p.contact, "contact");
  if (contact) {
    r.array(contact, "channels", "contact", { min: 1 }).forEach((item, i) => {
      const at = `contact.channels[${i}]`;
      const ch = r.record(item, at);
      if (!ch) return;
      const kind = r.enumValue(ch, "kind", at, [
        "email",
        "github",
        "linkedin",
        "form",
        "other",
      ] as const);
      const label = r.string(ch, "label", at);
      const url = r.string(ch, "url", at, {
        pattern: /^(https:\/\/[^\s]+|mailto:[^\s]+)$/,
        patternName: "https:// 또는 mailto: URL",
      });
      if (kind && label && url) channels.push({ kind, label, url });
    });
  }

  if (!name || !cls || !factionLabel || !factionDisplay || !tagline || !summary || !avatar)
    return undefined;
  return {
    name,
    ...(nameLatin ? { nameLatin } : {}),
    class: cls,
    faction: { label: factionLabel, display: factionDisplay },
    tagline,
    summary,
    ...(level ? { level } : {}),
    ...(base ? { base } : {}),
    avatar,
    career,
    contact: { channels },
  };
}

function readSkills(file: RawFile, errors: ContentIssue[]): SkillsFile | undefined {
  const r = new Reader(file.file, errors);
  const s = r.record(file.data, "");
  if (!s) return undefined;
  const branches: Branch[] = [];
  r.array(s, "branches", "", { min: 1 }).forEach((item, i) => {
    const at = `branches[${i}]`;
    const b = r.record(item, at);
    if (!b) return;
    const id = r.string(b, "id", at, { pattern: KEBAB, patternName: "kebab-case" });
    const label = r.string(b, "label", at);
    const order = r.number(b, "order", at);
    if (id && label && order !== undefined) branches.push({ id, label, order });
  });
  const skills: Skill[] = [];
  r.array(s, "skills", "", { min: 1 }).forEach((item, i) => {
    const at = `skills[${i}]`;
    const k = r.record(item, at);
    if (!k) return;
    if ("status" in k || "state" in k || "unlocked" in k) {
      r.error(
        at,
        "상태 필드 없음(해금은 published 퀘스트 참조로 계산)",
        measured("status/state/unlocked 필드 있음"),
        "AC-040",
      );
    }
    const id = r.string(k, "id", at, { pattern: KEBAB, patternName: "kebab-case" });
    const branch = r.string(k, "branch", at);
    const label = r.string(k, "label", at);
    const description = r.string(k, "description", at, { max: 120 });
    const order = r.number(k, "order", at);
    if (id && branch && label && description && order !== undefined) {
      skills.push({ id, branch, label, description, order });
    }
  });
  // AC-103: duplicate IDs and undefined branches.
  const seenBranch = new Set<string>();
  branches.forEach((b, i) => {
    if (seenBranch.has(b.id)) r.error(`branches[${i}].id`, "유일한 브랜치 ID", b.id, "AC-103");
    seenBranch.add(b.id);
  });
  const seenSkill = new Set<string>();
  skills.forEach((k, i) => {
    if (seenSkill.has(k.id)) r.error(`skills[${i}].id`, "전역 유일한 스킬 ID", k.id, "AC-103");
    seenSkill.add(k.id);
    if (!seenBranch.has(k.branch)) {
      r.error(
        `skills[${i}].branch`,
        `정의된 브랜치 (${[...seenBranch].join(", ")})`,
        k.branch,
        "AC-103",
      );
    }
  });
  return { branches, skills };
}

function readParty(file: RawFile, errors: ContentIssue[]): Agent[] {
  const r = new Reader(file.file, errors);
  const p = r.record(file.data, "");
  if (!p) return [];
  const agents: Agent[] = [];
  r.array(p, "agents", "", { min: 1 }).forEach((item, i) => {
    const at = `agents[${i}]`;
    const a = r.record(item, at);
    if (!a) return;
    const id = r.string(a, "id", at, { pattern: KEBAB, patternName: "kebab-case" });
    const className = r.string(a, "className", at);
    const role = r.string(a, "role", at);
    const animal = r.string(a, "animal", at);
    const asset = r.string(a, "asset", at);
    const description = r.string(a, "description", at);
    const abilities = r.stringList(a, "abilities", at);
    if (abilities.length !== 3)
      r.error(`${at}.abilities`, "정확히 3개", measured(`${abilities.length}개`));
    const passive = r.string(a, "passive", at);
    if (id && className && role && animal && asset && description && passive) {
      agents.push({ id, className, role, animal, asset, description, abilities, passive });
    }
  });
  return agents;
}

function readMainQuest(file: RawFile, errors: ContentIssue[]): MainQuest | undefined {
  const r = new Reader(file.file, errors);
  const m = r.record(file.data, "");
  if (!m) return undefined;
  const title = r.string(m, "title", "");
  const startedAt = r.string(m, "startedAt", "", { pattern: DATE, patternName: "YYYY-MM-DD" });
  const phases: MainQuest["phases"] = [];
  r.array(m, "phases", "", { min: 1 }).forEach((item, i) => {
    const at = `phases[${i}]`;
    const ph = r.record(item, at);
    if (!ph) return;
    const id = r.string(ph, "id", at, { pattern: PHASE_ID, patternName: "P0~P5" });
    if (id && id !== `P${i}`) r.error(`${at}.id`, `P${i} (ROADMAP 순서)`, id);
    const label = r.string(ph, "label", at);
    const status = r.enumValue(ph, "status", at, ["done", "active", "locked"] as const);
    if (id && label && status) phases.push({ id, label, status });
  });
  const active = phases.filter((p) => p.status === "active").length;
  if (active > 1) r.error("phases[].status", "active 최대 1건", measured(`${active}건`));
  // Order must be done* (active)? locked*  ("done 뒤에만 active").
  const rank = { done: 0, active: 1, locked: 2 } as const;
  phases.forEach((p, i) => {
    const prev = phases[i - 1];
    if (prev && rank[p.status] < rank[prev.status]) {
      r.error(
        `phases[${i}].status`,
        `${prev.status} 다음에는 ${prev.status === "locked" ? "locked" : "active | locked"}`,
        p.status,
      );
    }
  });
  if (!title || !startedAt) return undefined;
  return { title, startedAt, phases };
}

const ASSET_KINDS = ["self-generated", "owner-provided", "product-screenshot", "licensed"] as const;
const IMAGE_EXT = /\.(avif|webp|jpg|png)$/;

function readAssets(
  file: RawFile,
  errors: ContentIssue[],
  fileExists: ValidateOptions["fileExists"],
): AssetManifest | undefined {
  const r = new Reader(file.file, errors);
  const m = r.record(file.data, "");
  if (!m) return undefined;
  const sourceDir = r.string(m, "sourceDir", "", {
    pattern: /^[\w./-]+$/,
    patternName: "저장소 루트 기준 상대 경로",
  });
  if (sourceDir && (sourceDir.startsWith("/") || sourceDir.split("/").includes(".."))) {
    r.error("sourceDir", "저장소 안의 상대 경로(.. 금지)", sourceDir);
  }
  const publicPrefix = "/assets/quest";
  const assets: Asset[] = [];
  const seen = new Set<string>();
  r.array(m, "assets", "", { min: 1 }).forEach((item, i) => {
    const at = `assets[${i}]`;
    const a = r.record(item, at);
    if (!a) return;
    const id = r.string(a, "id", at, { pattern: KEBAB, patternName: "kebab-case" });
    if (id && seen.has(id)) r.error(`${at}.id`, "유일한 에셋 ID", id, "AC-103");
    if (id) seen.add(id);
    const rawKind = a.kind;
    if (rawKind === "person-photo") {
      r.error(`${at}.kind`, "person-photo 금지(Phase 1, D-012)", rawKind, "AC-113");
    }
    const kind = rawKind === "person-photo" ? undefined : r.enumValue(a, "kind", at, ASSET_KINDS);
    const label = r.string(a, "label", at, { optional: kind !== "self-generated" });
    const decorative = r.boolean(a, "decorative", at);
    const alt = r.string(a, "alt", at, { optional: true });
    // AC-114: non-decorative needs a non-empty alt; decorative must not carry one.
    if (!decorative && !alt)
      r.error(`${at}.alt`, "비어 있지 않은 alt (또는 decorative: true)", a.alt, "AC-114");
    if (decorative && alt)
      r.error(`${at}.alt`, 'decorative 이미지는 alt 없음(alt="")', alt, "AC-114");
    const method = r.string(a, "method", at, { optional: true });
    const license = r.string(a, "license", at, { optional: kind !== "licensed" });
    const sourceUrl = r.string(a, "sourceUrl", at, {
      optional: kind !== "licensed",
      pattern: /^https:\/\//,
      patternName: "https:// URL",
    });
    const clearance = readClearance(r, a, "clearance", at, kind !== "product-screenshot");
    if (kind === "product-screenshot" && clearance && clearance.status !== "approved") {
      r.error(`${at}.clearance.status`, "approved", clearance.status, "AC-113");
    }
    const provenanceDoc = r.string(a, "provenanceDoc", at, { optional: true });
    const width = r.number(a, "width", at);
    const height = r.number(a, "height", at);

    const files: ImageFile[] = [];
    const responsive = a.responsive;
    if ((responsive === undefined) === (a.file === undefined)) {
      r.error(
        at,
        "responsive 또는 file 중 정확히 하나",
        measured(responsive === undefined ? "둘 다 없음" : "둘 다 있음"),
      );
    } else if (responsive !== undefined) {
      const rs = r.record(responsive, `${at}.responsive`);
      if (rs) {
        const base = r.string(rs, "base", `${at}.responsive`, {
          pattern: /^[\w./-]+$/,
          patternName: "상대 경로",
        });
        const formats = r.stringList(rs, "formats", `${at}.responsive`, { min: 1 });
        const widths = r.array(rs, "widths", `${at}.responsive`, { min: 1 });
        formats.forEach((fmt, fi) => {
          if (!["avif", "webp", "jpg", "png"].includes(fmt)) {
            r.error(`${at}.responsive.formats[${fi}]`, "avif | webp | jpg | png", fmt);
          }
        });
        widths.forEach((w, wi) => {
          if (typeof w !== "number" || !Number.isInteger(w) || w <= 0) {
            r.error(`${at}.responsive.widths[${wi}]`, "양의 정수(px)", w);
          }
        });
        if (base) {
          for (const fmt of formats) {
            for (const w of widths) {
              if (typeof w !== "number") continue;
              const source = `${base}-${w}.${fmt}`;
              files.push({
                source,
                url: `${publicPrefix}/${source.split("/").pop() ?? source}`,
                format: fmt as ImageFile["format"],
                width: w,
              });
            }
          }
        }
      }
    } else {
      const single = r.string(a, "file", at, {
        pattern: IMAGE_EXT,
        patternName: "이미지 파일(.avif/.webp/.jpg/.png)",
      });
      if (single && width !== undefined) {
        const ext = single.split(".").pop() as ImageFile["format"];
        files.push({
          source: single,
          url: `${publicPrefix}/${single.split("/").pop() ?? single}`,
          format: ext,
          width,
        });
      }
    }
    // AC-110 / §5.6: every file of the manifest must exist.
    if (sourceDir) {
      for (const f of files) {
        if (!fileExists(`${sourceDir}/${f.source}`)) {
          r.error(
            `${at}.files`,
            `존재하는 파일 ${sourceDir}/${f.source}`,
            measured("파일 없음"),
            "AC-110",
          );
        }
      }
    }
    if (id && kind && width !== undefined && height !== undefined) {
      assets.push({
        id,
        kind,
        label: label ?? "",
        alt: alt ?? "",
        decorative,
        ...(method ? { method } : {}),
        ...(license ? { license } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
        ...(clearance ? { clearance } : {}),
        ...(provenanceDoc ? { provenanceDoc } : {}),
        width,
        height,
        files,
      });
    }
  });
  const urls = new Map<string, string>();
  for (const asset of assets) {
    for (const f of asset.files) {
      const owner = urls.get(f.url);
      if (owner && owner !== asset.id)
        r.error(`assets(${asset.id})`, "공개 파일명 유일", measured(`${f.url} (${owner}와 충돌)`));
      urls.set(f.url, asset.id);
    }
  }
  if (!sourceDir) return undefined;
  return { sourceDir, publicPrefix, assets };
}

/** AC-105: body text must not carry raw HTML, components or external images. */
export function bodyViolations(text: string): string[] {
  const found: string[] = [];
  if (/<\s*script\b/i.test(text)) found.push("<script>");
  if (/<\s*iframe\b/i.test(text)) found.push("<iframe>");
  if (/<\s*style\b/i.test(text)) found.push("<style>");
  if (/\bon[a-z]+\s*=/i.test(text)) found.push("인라인 이벤트 핸들러(on*=)");
  if (/\bstyle\s*=/i.test(text)) found.push("style= 속성");
  if (
    /!\[[^\]]*\]\(\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(text) ||
    /<\s*img\b[^>]*src\s*=\s*["']?(?:https?:)?\/\//i.test(text)
  ) {
    found.push("외부 이미지 URL");
  }
  const tag = /<\s*\/?\s*([A-Za-z][\w.-]*)/.exec(text);
  if (tag && found.length === 0) found.push(`허용 목록 외 컴포넌트/HTML <${tag[1]}>`);
  return found;
}

function slugFromFile(file: string): string {
  const name = file.split("/").pop() ?? file;
  return name.replace(/\.ya?ml$/, "");
}

function readBody(r: Reader, obj: Record<string, unknown>): string[] {
  const body = r.stringList(obj, "body", "", { optional: true });
  body.forEach((text, i) => {
    for (const v of bodyViolations(text))
      r.error(
        `body[${i}]`,
        "일반 텍스트(허용 목록 외 HTML·컴포넌트·외부 이미지 금지)",
        v,
        "AC-105",
      );
  });
  return body;
}

function readQuest(file: RawFile, errors: ContentIssue[]): Quest | undefined {
  const r = new Reader(file.file, errors);
  const q = r.record(file.data, "");
  if (!q) return undefined;
  const slug = slugFromFile(file.file);
  if (!KEBAB.test(slug)) r.error("(파일명)", "kebab-case 슬러그", slug);
  if ("slug" in q) r.error("slug", "없음(파일명에서 파생)", q.slug);
  const title = r.string(q, "title", "", { max: 60 });
  const summary = r.string(q, "summary", "", { max: 100 });
  const type = r.enumValue(q, "type", "", ["main", "side"] as const);
  const status = r.enumValue(q, "status", "", ["draft", "published"] as const);
  const progress = r.enumValue(q, "progress", "", ["in-progress", "cleared"] as const);
  const periodRaw = r.record(q.period, "period");
  let period: Quest["period"] | undefined;
  if (periodRaw) {
    const start = r.string(periodRaw, "start", "period", {
      pattern: YEAR_MONTH,
      patternName: "YYYY-MM",
    });
    let end: string | null = null;
    if (periodRaw.end !== null && periodRaw.end !== undefined) {
      end =
        r.string(periodRaw, "end", "period", {
          pattern: YEAR_MONTH,
          patternName: "YYYY-MM | null",
        }) ?? null;
    }
    if (start && end && end < start) r.error("period.end", `start(${start}) 이후`, end);
    if (start) period = { start, end };
  }
  const role = r.string(q, "role", "");
  const org = readOrg(r, q, "org", "");
  const skills = r.stringList(q, "skills", "", { min: 1 });
  const objective = r.string(q, "objective", "", { max: 200 });
  const choice = r.string(q, "choice", "", { max: 300 });
  const rewardRaw = r.record(q.reward, "reward");
  const metrics: Metric[] = [];
  let outcome: string | undefined;
  if (rewardRaw) {
    r.array(rewardRaw, "metrics", "reward", { optional: true }).forEach((item, i) => {
      const at = `reward.metrics[${i}]`;
      const mt = r.record(item, at);
      if (!mt) return;
      const label = r.string(mt, "label", at);
      const rawValue = mt.value;
      const value = typeof rawValue === "number" ? String(rawValue) : r.string(mt, "value", at);
      const unit = r.string(mt, "unit", at, { optional: true });
      // AC-108: every metric needs period and source.
      const pd =
        mt.period === undefined || mt.period === "" ? undefined : r.string(mt, "period", at);
      const source =
        mt.source === undefined || mt.source === "" ? undefined : r.string(mt, "source", at);
      if (pd === undefined) r.error(`${at}.period`, "측정 기간", mt.period, "AC-108");
      if (source === undefined) r.error(`${at}.source`, "출처", mt.source, "AC-108");
      if (label && value && pd && source)
        metrics.push({ label, value, ...(unit ? { unit } : {}), period: pd, source });
    });
    outcome = r.string(rewardRaw, "outcome", "reward", { optional: true });
    const metricCount = Array.isArray(rewardRaw.metrics) ? rewardRaw.metrics.length : 0;
    if (metricCount === 0 && !outcome)
      r.error("reward", "metrics 1개 이상 또는 outcome", measured("둘 다 비어 있음"), "AC-108");
  }
  const cover = r.string(q, "cover", "", { optional: true });
  const featured = r.boolean(q, "featured", "");
  const clearance = readClearance(r, q, "clearance", "");
  const locale = r.enumValue(q, "locale", "", ["ko", "en"] as const, { optional: true }) ?? "ko";
  const body = readBody(r, q);
  if (
    !title ||
    !summary ||
    !type ||
    !status ||
    !progress ||
    !period ||
    !role ||
    !org ||
    !objective ||
    !choice ||
    !clearance ||
    !rewardRaw
  ) {
    return undefined;
  }
  return {
    slug,
    file: file.file,
    title,
    summary,
    type,
    status,
    progress,
    period,
    role,
    org,
    skills,
    objective,
    choice,
    reward: { metrics, ...(outcome ? { outcome } : {}) },
    ...(cover ? { cover } : {}),
    featured,
    clearance,
    locale,
    body,
  };
}

function readWriting(file: RawFile, errors: ContentIssue[]): Writing | undefined {
  const r = new Reader(file.file, errors);
  const w = r.record(file.data, "");
  if (!w) return undefined;
  const slug = slugFromFile(file.file);
  if (!KEBAB.test(slug)) r.error("(파일명)", "kebab-case 슬러그", slug);
  const title = r.string(w, "title", "", { max: 60 });
  const summary = r.string(w, "summary", "", { max: 160 });
  const publishedAt = r.string(w, "publishedAt", "", { pattern: DATE, patternName: "YYYY-MM-DD" });
  const updatedAt = r.string(w, "updatedAt", "", {
    optional: true,
    pattern: DATE,
    patternName: "YYYY-MM-DD",
  });
  if (publishedAt && updatedAt && updatedAt < publishedAt)
    r.error("updatedAt", `publishedAt(${publishedAt}) 이후`, updatedAt);
  const tags = r.stringList(w, "tags", "", { optional: true });
  const status = r.enumValue(w, "status", "", ["draft", "published"] as const);
  const locale = r.enumValue(w, "locale", "", ["ko", "en"] as const, { optional: true }) ?? "ko";
  const canonicalUrl = r.string(w, "canonicalUrl", "", {
    optional: true,
    pattern: /^https:\/\//,
    patternName: "https:// URL",
  });
  const body = readBody(r, w);
  if (!title || !summary || !publishedAt || !status) return undefined;
  return {
    slug,
    file: file.file,
    title,
    summary,
    publishedAt,
    ...(updatedAt ? { updatedAt } : {}),
    tags,
    status,
    locale,
    ...(canonicalUrl ? { canonicalUrl } : {}),
    body,
  };
}

/** Walks every string in a value, yielding [fieldPath, text]. */
export function* strings(value: unknown, path = ""): Generator<[string, string]> {
  if (typeof value === "string") {
    yield [path || "(값)", value];
  } else if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) yield* strings(value[i], `${path}[${i}]`);
  } else if (isRecord(value)) {
    for (const [k, v] of Object.entries(value)) yield* strings(v, path ? `${path}.${k}` : k);
  }
}

/**
 * Validates every content file plus cross-file rules. Returns `content: null` when any error exists,
 * so a page can never render half-valid content.
 */
export function validateContent(raw: RawContent, options: ValidateOptions): ValidationResult {
  const errors: ContentIssue[] = [];
  const warnings: ContentIssue[] = [];
  const { mode } = options;

  const profile = readProfile(raw.profile, errors);
  const skills = readSkills(raw.skills, errors);
  const party = readParty(raw.party, errors);
  const mainQuest = readMainQuest(raw.mainQuest, errors);
  const assets = readAssets(raw.assets, errors, options.fileExists);
  const quests = raw.quests
    .map((f) => readQuest(f, errors))
    .filter((q): q is Quest => q !== undefined);
  const writing = raw.writing
    .map((f) => readWriting(f, errors))
    .filter((w): w is Writing => w !== undefined);

  // AC-103: duplicate slugs (e.g. a.yaml + a.yml).
  for (const [kind, list] of [
    ["quests", quests],
    ["writing", writing],
  ] as const) {
    const seen = new Map<string, string>();
    for (const item of list) {
      const prior = seen.get(item.slug);
      if (prior)
        errors.push({
          rule: "AC-103",
          file: item.file,
          path: "(파일명)",
          expected: `${kind} 안에서 유일한 slug`,
          actual: `${item.slug} (${prior}와 중복)`,
        });
      seen.set(item.slug, item.file);
    }
  }

  // AC-041: every referenced skill must exist — drafts included.
  const skillIds = skills?.skills.map((s) => s.id) ?? [];
  if (skills) {
    for (const q of quests) {
      q.skills.forEach((id, i) => {
        if (!skillIds.includes(id)) {
          const near = suggest(id, skillIds);
          errors.push({
            rule: "AC-041",
            file: q.file,
            path: `skills[${i}]`,
            expected: `${raw.skills.file}에 정의된 스킬 ID${near.length ? ` (유사 후보: ${near.join(", ")})` : ""}`,
            actual: JSON.stringify(id),
          });
        }
      });
    }
  }

  const published = quests.filter((q) => q.status === "published");
  // AC-103: exactly one published main quest, at most 3 featured.
  const mains = published.filter((q) => q.type === "main");
  if (mains.length !== 1) {
    errors.push({
      rule: "AC-103",
      file: "quests/",
      path: "type",
      expected: "published main 퀘스트 정확히 1건",
      actual: `${mains.length}건 (${mains.map((q) => q.slug).join(", ") || "없음"})`,
    });
  }
  const featured = published.filter((q) => q.featured);
  if (featured.length > 3) {
    errors.push({
      rule: "AC-103",
      file: "quests/",
      path: "featured",
      expected: "published 중 최대 3건",
      actual: `${featured.length}건 (${featured.map((q) => q.slug).join(", ")})`,
    });
  }

  // Asset references (AC-110) and agent label (§5.5).
  if (assets) {
    const byId = new Map(assets.assets.map((a) => [a.id, a]));
    const need = (
      file: string,
      path: string,
      id: string | undefined,
      check?: (a: Asset) => string | undefined,
    ) => {
      if (!id) return;
      const asset = byId.get(id);
      if (!asset) {
        errors.push({
          rule: "AC-110",
          file,
          path,
          expected: `${raw.assets.file}의 에셋 ID${suggest(id, [...byId.keys()]).length ? ` (유사 후보: ${suggest(id, [...byId.keys()]).join(", ")})` : ""}`,
          actual: JSON.stringify(id),
        });
        return;
      }
      const problem = check?.(asset);
      if (problem)
        errors.push({
          rule: "§5.5",
          file,
          path,
          expected: problem,
          actual: JSON.stringify(asset.label),
        });
    };
    need(raw.profile.file, "avatar", profile?.avatar);
    party.forEach((a, i) =>
      need(raw.party.file, `agents[${i}].asset`, a.asset, (asset) =>
        asset.label === AGENT_LABEL ? undefined : `label: ${AGENT_LABEL} 인 에셋`,
      ),
    );
    for (const q of quests) need(q.file, "cover", q.cover);
  }

  // Unreferenced skills are LOCKED, not an error (§4.5 rule 5) — informational warning.
  if (skills) {
    for (const s of skills.skills) {
      if (!published.some((q) => q.skills.includes(s.id))) {
        warnings.push({
          rule: "info",
          file: raw.skills.file,
          path: `skills(${s.id})`,
          expected: "published 퀘스트 참조 ≥ 1 (해금)",
          actual: "참조 0건 → LOCKED",
        });
      }
    }
  }

  // AC-104: production refuses placeholders in published content and unapproved published quests.
  const placeholderTarget = mode === "production" ? errors : warnings;
  const scanned: RawFile[] = [raw.profile, raw.skills, raw.party, raw.mainQuest, raw.assets];
  for (const f of raw.quests)
    if (isRecord(f.data) && f.data.status === "published") scanned.push(f);
  for (const f of raw.writing)
    if (isRecord(f.data) && f.data.status === "published") scanned.push(f);
  for (const f of scanned) {
    for (const [path, text] of strings(f.data)) {
      if (TBD_PATTERN.test(text)) {
        placeholderTarget.push({
          rule: "AC-104",
          file: f.file,
          path,
          expected: "확정 값(TBD: 자리표시 없음)",
          actual: describe(text),
        });
      }
    }
  }
  for (const q of published) {
    if (q.clearance.status !== "approved") {
      placeholderTarget.push({
        rule: "AC-104",
        file: q.file,
        path: "clearance.status",
        expected: "approved (published 퀘스트는 Owner 공개 승인 필수)",
        actual: JSON.stringify(q.clearance.status),
      });
    }
  }

  if (errors.length > 0 || !profile || !skills || !mainQuest || !assets) {
    return { content: null, errors, warnings };
  }
  return {
    content: { mode, profile, skills, party, mainQuest, assets, quests, writing },
    errors,
    warnings,
  };
}

export function formatIssue(issue: ContentIssue): string {
  return `[${issue.rule}] ${issue.file} › ${issue.path}: 기대 ${issue.expected} / 실제 ${issue.actual}`;
}

export type { AssetKind };
