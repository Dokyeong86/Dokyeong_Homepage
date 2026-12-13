import type { ReactNode } from "react";
import type { Content, Metric, Quest } from "../content/types.ts";
import { assetById, orgLabel } from "../content/derive.ts";
import { Picture } from "./Picture.tsx";
import { Txt } from "./Txt.tsx";

/** Anonymized organisation names never reach the output (AC-106). */
export function OrgName({ org }: { org: Quest["org"] }) {
  return org.display === "public" ? <Txt>{org.name}</Txt> : <>{orgLabel(org)}</>;
}

export function progressLabel(quest: Pick<Quest, "progress">): ReactNode {
  return quest.progress === "cleared" ? <span lang="en">Cleared</span> : "진행 중";
}

export function periodText(period: Quest["period"]): string {
  return `${period.start} – ${period.end ?? "현재"}`;
}

/** AC-061: every metric is shown with its period and source. */
export function MetricList({ metrics }: { metrics: Metric[] }) {
  return (
    <ul className="metrics">
      {metrics.map((m, i) => (
        <li key={i} className="metric">
          <span className="metric__label">
            <Txt>{m.label}</Txt>
          </span>{" "}
          <span className="metric__value">
            <Txt>{m.value}</Txt>
            {m.unit ? ` ${m.unit}` : ""}
          </span>
          <span className="metric__meta">
            기간 <Txt>{m.period}</Txt> · 출처 <Txt>{m.source}</Txt>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DraftChip({ quest }: { quest: Pick<Quest, "status"> }) {
  if (quest.status !== "draft") return null;
  return (
    <span className="chip chip--draft">
      <span lang="en">DRAFT · preview</span> 전용
    </span>
  );
}

/** Quest Journal card: Objective · Choice · Reward (AC-061), cover with label only if present (AC-064). */
export function QuestCard({ quest, content }: { quest: Quest; content: Content }) {
  const cover = quest.cover ? assetById(content, quest.cover) : undefined;
  return (
    <article className="quest-card" aria-labelledby={`quest-${quest.slug}`}>
      {cover ? (
        <figure className="quest-card__cover">
          <Picture asset={cover} sizes="(max-width: 1023px) 100vw, 50vw" />
          <figcaption>{cover.label}</figcaption>
        </figure>
      ) : null}
      <div className="quest-card__body">
        <p className="q-eyebrow">
          <span lang="en">{quest.type === "main" ? "Main quest" : "Side quest"}</span> ·{" "}
          {progressLabel(quest)} <DraftChip quest={quest} />
        </p>
        <h3 id={`quest-${quest.slug}`} className="quest-card__title">
          <a href={`/quests/${quest.slug}`}>
            <Txt>{quest.title}</Txt>
          </a>
        </h3>
        <p className="quest-card__summary">
          <Txt>{quest.summary}</Txt>
        </p>
        <dl className="ocr">
          <div>
            <dt>목표</dt>
            <dd>
              <Txt>{quest.objective}</Txt>
            </dd>
          </div>
          <div>
            <dt>선택</dt>
            <dd>
              <Txt>{quest.choice}</Txt>
            </dd>
          </div>
          <div>
            <dt>보상</dt>
            <dd>
              {quest.reward.metrics.length > 0 ? (
                <MetricList metrics={quest.reward.metrics} />
              ) : null}
              {quest.reward.outcome ? (
                <p>
                  <Txt>{quest.reward.outcome}</Txt>
                </p>
              ) : null}
            </dd>
          </div>
        </dl>
        <p className="tick">
          {periodText(quest.period)} · <OrgName org={quest.org} />
        </p>
      </div>
    </article>
  );
}
