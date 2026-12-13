import { InstrumentShell } from "../../../components/InstrumentShell.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { getContent } from "../../../site/content.ts";
import { pageMetadata } from "../../../site/metadata.ts";

export function generateMetadata() {
  const { profile } = getContent();
  return pageMetadata({
    title: `Contact — ${profile.name}에게 연락하기`,
    description: "연락 경로 목록. 이 사이트는 입력 양식을 쓰지 않습니다.",
    path: "/contact",
  });
}

const KIND = {
  email: "이메일",
  github: "GitHub",
  linkedin: "LinkedIn",
  form: "양식",
  other: "기타",
} as const;

/** Contact (AC-090): only `profile.contact.channels`, no form in Phase 1 (form = HP-105). */
export default function ContactPage() {
  const { profile } = getContent();
  return (
    <InstrumentShell gameHref="/" current="contact">
      <section className="i-section i-article" aria-labelledby="contact-title">
        <p className="tick">연락</p>
        <h1 id="contact-title" className="i-h1">
          연락
        </h1>
        <p className="i-lead">
          아래 경로로 연락해 주세요. 이 사이트는 방문자의 개인정보를 입력받지 않습니다.
        </p>
        <ul className="i-channels">
          {profile.contact.channels.map((channel) => (
            <li key={channel.url}>
              <span className="tick">{KIND[channel.kind]}</span>
              <a href={channel.url}>
                <Txt>{channel.label}</Txt>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </InstrumentShell>
  );
}
