import { SITE_CONFIG } from "./config";
import type { Post, StaticPage } from "./types";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toRfc822(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00+08:00`).toUTCString();
}

export function generateRobotsTxt(): string {
  const blocks = [
    "User-agent: *",
    "Allow: /",
    "",
    ...SITE_CONFIG.aiCrawlers.flatMap((bot) => [
      `User-agent: ${bot}`,
      "Allow: /",
      "",
    ]),
    `Sitemap: ${SITE_CONFIG.url}/sitemap.xml`,
    `# LLMs directory: ${SITE_CONFIG.url}/llms.txt`,
    "",
  ];
  return blocks.join("\n");
}

export function generateSitemapXml(
  posts: Post[],
  pages: StaticPage[],
  tags: string[],
  totalPages: number
): string {
  const latestDate = posts[0]?.updated || new Date().toISOString().slice(0, 10);
  const urls: { loc: string; lastmod: string; priority: string }[] = [
    { loc: `${SITE_CONFIG.url}/`, lastmod: latestDate, priority: "1.0" },
    { loc: `${SITE_CONFIG.url}/archives/`, lastmod: latestDate, priority: "0.8" },
    { loc: `${SITE_CONFIG.url}/tags/`, lastmod: latestDate, priority: "0.7" },
    ...pages.map((p) => ({
      loc: p.canonicalUrl,
      lastmod: latestDate,
      priority: "0.7",
    })),
    ...Array.from({ length: Math.max(0, totalPages - 1) }, (_, idx) => ({
      loc: `${SITE_CONFIG.url}/page/${idx + 2}/`,
      lastmod: latestDate,
      priority: "0.5",
    })),
    ...tags.map((t) => ({
      loc: `${SITE_CONFIG.url}/tags/${encodeURIComponent(t)}/`,
      lastmod: latestDate,
      priority: "0.6",
    })),
    ...posts.map((p) => ({
      loc: p.canonicalUrl,
      lastmod: p.updated,
      priority: "0.9",
    })),
  ];

  const items = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`;
}

export function generateAtomXml(posts: Post[]): string {
  const recent = posts.slice(0, 30);
  const updated = `${recent[0]?.updated || "2026-03-17"}T00:00:00+08:00`;

  const entries = recent
    .map(
      (p) => `  <entry>
    <title>${escapeXml(p.title)}</title>
    <id>${escapeXml(p.canonicalUrl)}</id>
    <link href="${escapeXml(p.canonicalUrl)}" rel="alternate"/>
    <published>${p.date}T00:00:00+08:00</published>
    <updated>${p.updated}T00:00:00+08:00</updated>
    <author><name>${escapeXml(SITE_CONFIG.author.name)}</name></author>
    ${p.tags.map((t) => `<category term="${escapeXml(t)}"/>`).join("")}
    <summary type="text">${escapeXml(p.description)}</summary>
    <content type="html">${escapeXml(p.html)}</content>
  </entry>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(SITE_CONFIG.name)}</title>
  <subtitle>${escapeXml(SITE_CONFIG.description)}</subtitle>
  <id>${SITE_CONFIG.url}/</id>
  <link href="${SITE_CONFIG.url}/atom.xml" rel="self"/>
  <link href="${SITE_CONFIG.url}/" rel="alternate"/>
  <updated>${updated}</updated>
  <author>
    <name>${escapeXml(SITE_CONFIG.author.name)}</name>
    <email>${escapeXml(SITE_CONFIG.author.email)}</email>
  </author>
${entries}
</feed>
`;
}

export function generateRssXml(posts: Post[]): string {
  const recent = posts.slice(0, 30);
  const lastBuild = toRfc822(recent[0]?.updated || "2026-03-17");

  const items = recent
    .map(
      (p) => `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(p.canonicalUrl)}</link>
      <guid isPermaLink="true">${escapeXml(p.canonicalUrl)}</guid>
      <pubDate>${toRfc822(p.date)}</pubDate>
      <description>${escapeXml(p.description)}</description>
      ${p.tags.map((t) => `<category>${escapeXml(t)}</category>`).join("")}
    </item>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_CONFIG.name)}</title>
    <link>${SITE_CONFIG.url}/</link>
    <description>${escapeXml(SITE_CONFIG.description)}</description>
    <language>${SITE_CONFIG.language}</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
    <atom:link href="${SITE_CONFIG.url}/rss.xml" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
}

export function generatePostMarkdownMirror(post: Post): string {
  const frontmatter = [
    "---",
    `title: ${JSON.stringify(post.title)}`,
    `url: ${post.canonicalUrl}`,
    `date: ${post.date}`,
    `updated: ${post.updated}`,
    `author: ${SITE_CONFIG.author.name}`,
    `category: ${JSON.stringify(post.category)}`,
    `tags: [${post.tags.map((t) => JSON.stringify(t)).join(", ")}]`,
    `description: ${JSON.stringify(post.description)}`,
    "---",
    "",
  ].join("\n");

  // Rewrite relative image paths to absolute URLs for AI consumers
  const body = post.rawBody.replace(
    /!\[([^\]]*)\]\((?!https?:\/\/|\/)([^)]+)\)/g,
    (_m, alt: string, path: string) => {
      const normalized = path.replace(/^imgs\//, `${SITE_CONFIG.url}/assets/imgs/`);
      return `![${alt}](${normalized})`;
    }
  );

  return `${frontmatter}# ${post.title}\n\n${body.trim()}\n`;
}

export function generateLlmsTxt(posts: Post[], tags: { name: string; count: number }[]): string {
  const topLines = [
    `# ${SITE_CONFIG.name}`,
    "",
    `> ${SITE_CONFIG.description}`,
    "",
    `- Author: ${SITE_CONFIG.author.name} (${SITE_CONFIG.author.github})`,
    `- Canonical Site: ${SITE_CONFIG.url}/`,
    `- Full Digest: ${SITE_CONFIG.url}/llms-full.txt`,
    `- Sitemap: ${SITE_CONFIG.url}/sitemap.xml`,
    `- Atom Feed: ${SITE_CONFIG.url}/atom.xml`,
    `- Primary Topics: ${tags.slice(0, 10).map((t) => `${t.name} (${t.count})`).join(", ")}`,
    "",
    "## Core Pages",
    "",
    `- [Home](${SITE_CONFIG.url}/): Latest and featured technical articles`,
    `- [Archives](${SITE_CONFIG.url}/archives/): Complete chronological index of ${posts.length} articles`,
    `- [Projects](${SITE_CONFIG.url}/projects/): Open-source tools, smart contracts, and independent products`,
    `- [About](${SITE_CONFIG.url}/about/): Author background and contact channels`,
    "",
    "## Articles (Markdown Mirrors)",
    "",
    ...posts.map(
      (p) =>
        `- [${p.title}](${p.markdownUrl}) (${p.date}, ${p.tags.join(", ")}): ${p.description}`
    ),
    "",
  ];
  return topLines.join("\n");
}

export function generateLlmsFullTxt(posts: Post[]): string {
  const header = [
    `# ${SITE_CONFIG.name} — Complete Knowledge Index`,
    "",
    `> ${SITE_CONFIG.description}`,
    `Author: ${SITE_CONFIG.author.name} | GitHub: ${SITE_CONFIG.author.github} | Twitter: ${SITE_CONFIG.author.twitter}`,
    "",
    `Total Articles: ${posts.length}`,
    "",
    "---",
    "",
  ];

  const entries = posts.map((p) => {
    const sections =
      p.headings.length > 0
        ? `Sections: ${p.headings.map((h) => h.text).join(" | ")}`
        : "";
    return [
      `## ${p.title}`,
      `- URL: ${p.canonicalUrl}`,
      `- Markdown: ${p.markdownUrl}`,
      `- Date: ${p.date} (Updated: ${p.updated})`,
      `- Tags: ${p.tags.join(", ")}`,
      sections ? `- ${sections}` : "",
      `- Summary: ${p.description}`,
      "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  return [...header, ...entries].join("\n");
}

export function generateSearchIndex(posts: Post[]): string {
  const records = posts.map((p) => ({
    title: p.title,
    url: p.url,
    date: p.date,
    tags: p.tags,
    description: p.description,
  }));
  return JSON.stringify(records);
}
