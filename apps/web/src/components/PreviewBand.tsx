import { getContent } from "../site/content.ts";

/** AC-109: every preview page shows this band (and is noindex — see metadata.ts). */
export function PreviewBand() {
  if (getContent().mode !== "preview") return null;
  return (
    <p className="preview-band" data-preview-band="">
      <span lang="en">PREVIEW</span> · 미확정 콘텐츠 — 이 빌드는 자리표시({"{{TBD}}"})와 초안을
      포함하며 검색 엔진에 색인되지 않습니다.
    </p>
  );
}
