import { DOC_LINKS, SITE_TITLE } from "../site.ts";

export default function HomePage() {
  return (
    <main>
      <h1>{SITE_TITLE}</h1>
      <p>저장소 재구축 중입니다. 계획과 결정 기록은 아래 문서를 참고하세요.</p>
      <ul>
        {DOC_LINKS.map((link) => (
          <li key={link.href}>
            <a href={link.href} rel="noopener noreferrer">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
