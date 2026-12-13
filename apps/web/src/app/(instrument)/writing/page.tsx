import { InstrumentShell } from "../../../components/InstrumentShell.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { visibleWriting } from "../../../content/derive.ts";
import { getContent } from "../../../site/content.ts";
import { pageMetadata } from "../../../site/metadata.ts";

export function generateMetadata() {
  return pageMetadata({
    title: "Writing — 글 목록",
    description: "제품·전략·기술에 관한 글 목록.",
    path: "/writing",
  });
}

/**
 * Writing list (AC-081). With 0 visible posts the route is removed from out/ after the build
 * (scripts/postbuild.ts, AC-080) and no navigation links to it. Post pages are HP-104.
 */
export default function WritingPage() {
  const content = getContent();
  const posts = visibleWriting(content.writing, content.mode);
  return (
    <InstrumentShell gameHref="/" current="writing">
      <section className="i-section i-article" aria-labelledby="writing-title">
        <p className="tick">글</p>
        <h1 id="writing-title" className="i-h1" lang="en">
          Writing
        </h1>
        <ul className="i-posts">
          {posts.map((post) => (
            <li key={post.slug} className="i-post">
              <h2 className="i-h3">
                <Txt>{post.title}</Txt>{" "}
                {post.status === "draft" ? (
                  <span className="chip chip--draft">DRAFT · preview 전용</span>
                ) : null}
              </h2>
              <p>
                <Txt>{post.summary}</Txt>
              </p>
              <p className="tick">
                게시 <time dateTime={post.publishedAt}>{post.publishedAt}</time>
                {post.updatedAt ? (
                  <>
                    {" "}
                    · 수정 <time dateTime={post.updatedAt}>{post.updatedAt}</time>
                  </>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </InstrumentShell>
  );
}
