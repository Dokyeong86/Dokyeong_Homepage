/**
 * JSON-LD data block (AC-133). `type="application/ld+json"` is never executed, so it does not need
 * a script-src exception; the header generator hashes it like any inline script anyway. `<` is
 * escaped so content can never close the element.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

export function personLd(profile: { name: string; class: string; tagline: string }, url: string) {
  // Only approved, public profile fields (no level/base unless approved — O-9).
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    jobTitle: profile.class,
    description: profile.tagline,
    url,
  };
}
