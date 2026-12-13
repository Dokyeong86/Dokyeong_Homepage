import { InstrumentShell } from "../../../components/InstrumentShell.tsx";
import { getContent } from "../../../site/content.ts";
import { pageMetadata } from "../../../site/metadata.ts";

export function generateMetadata() {
  return pageMetadata({
    title: "Credits — 이미지 출처와 서체 라이선스",
    description: "이 사이트가 쓰는 모든 이미지의 생성 방법·권리와 서체 라이선스(OFL-1.1).",
    path: "/credits",
  });
}

const KIND = {
  "self-generated": "자체 생성(프로젝트 제작)",
  "owner-provided": "Owner 제공",
  "product-screenshot": "제품 화면(공개 승인)",
  licensed: "라이선스 이미지",
} as const;

const FONTS = [
  {
    name: "Barlow Condensed",
    pkg: "@fontsource/barlow-condensed 5.3.1",
    license: "SIL Open Font License 1.1 (OFL-1.1)",
    use: "Quest 화면의 라틴 제목·라벨",
  },
  {
    name: "JetBrains Mono",
    pkg: "@fontsource-variable/jetbrains-mono 5.3.1",
    license: "SIL Open Font License 1.1 (OFL-1.1)",
    use: "눈금(Tick)·데이터 표기",
  },
];

/** Credits (AC-112): the whole asset manifest + font licenses, generated from assets.yaml. */
export default function CreditsPage() {
  const { assets } = getContent();
  return (
    <InstrumentShell gameHref="/">
      <section className="i-section i-article" aria-labelledby="credits-title">
        <p className="tick">출처</p>
        <h1 id="credits-title" className="i-h1" lang="en">
          Credits
        </h1>
        <p className="i-lead">
          모든 이미지는 이 저장소의 코드로 생성했으며, 외부 사진·원작 복제본·스톡 이미지는 쓰지
          않았습니다. 생성 기록: <code>docs/design/assets/quest/PROVENANCE.md</code>
        </p>
        <p>
          키 아트는 빈센트 반 고흐 「별이 빛나는 밤」(1889)의 구도를 참고한 생성형 오마주입니다.
          원작의 퍼블릭 도메인 여부는 법역별로 다를 수 있어 확인 필요 사항으로 기록되어 있습니다.
        </p>
        <h2 className="i-h2">이미지</h2>
        <ul className="i-credits">
          {assets.assets.map((asset) => (
            <li key={asset.id} id={asset.id}>
              <h3 className="i-h3">{asset.label}</h3>
              <dl className="i-meta">
                <div>
                  <dt>종류</dt>
                  <dd>{KIND[asset.kind]}</dd>
                </div>
                {asset.method ? (
                  <div>
                    <dt>생성 방법</dt>
                    <dd>{asset.method}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>권리</dt>
                  <dd>{asset.license ?? "프로젝트 자체 제작"}</dd>
                </div>
                {asset.provenanceDoc ? (
                  <div>
                    <dt>기록 문서</dt>
                    <dd>
                      <code>{asset.provenanceDoc}</code>
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>파일</dt>
                  <dd className="i-files">
                    {asset.files.map((f) => f.url.split("/").pop()).join(", ")}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
        <h2 className="i-h2">서체</h2>
        <ul className="i-credits">
          {FONTS.map((font) => (
            <li key={font.name}>
              <h3 className="i-h3" lang="en">
                {font.name}
              </h3>
              <p>
                {font.license} · {font.pkg} · {font.use}
              </p>
            </li>
          ))}
        </ul>
        <p className="i-note">한글 본문은 기기의 시스템 서체로 표시됩니다(웹폰트 미사용).</p>
      </section>
    </InstrumentShell>
  );
}
