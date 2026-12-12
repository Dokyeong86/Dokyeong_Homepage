import Link from "next/link";

// Custom 404 without inline style attributes, so the hash-based CSP (style-src 'self') holds.
export default function NotFound() {
  return (
    <main>
      <h1>404</h1>
      <p>페이지를 찾을 수 없습니다.</p>
      <Link href="/">홈으로</Link>
    </main>
  );
}
