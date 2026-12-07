import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative } from "node:path";
import { SITE_CONFIG } from "./config";
import {
  computeReadingStats,
  parseFrontmatter,
  renderMarkdown,
} from "./markdown";
import {
  generateAtomXml,
  generateLlmsFullTxt,
  generateLlmsTxt,
  generatePostMarkdownMirror,
  generateRobotsTxt,
  generateRssXml,
  generateSearchIndex,
  generateSitemapXml,
} from "./seo-geo";
import {
  render404Page,
  renderArchivesPage,
  renderHomePage,
  renderPostPage,
  renderRedirectStub,
  renderStaticPage,
  renderTagDetailPage,
  renderTagsIndexPage,
} from "./templates";
import type { ImageSize, Post, StaticPage } from "./types";

const ROOT = process.cwd();
const SRC_BLOGS = join(ROOT, "src/blogs");
const SRC_PAGES = join(ROOT, "src/pages");
const STATIC_DIR = join(ROOT, "static");
const DIST_DIR = join(ROOT, "dist");

function shortHash(content: string | Uint8Array): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 8);
}

function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>~])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}

function minifyJs(js: string): string {
  return js
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function readPngSize(buf: Buffer): ImageSize | undefined {
  if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return undefined;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readWebpSize(buf: Buffer): ImageSize | undefined {
  if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return undefined;
  }
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X" && buf.length >= 30) {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }
  return undefined;
}

async function walkFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full)));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

async function prepareImages(): Promise<Map<string, { outRel: string; size?: ImageSize }>> {
  const imgsRoot = join(SRC_BLOGS, "imgs");
  const files = await walkFiles(imgsRoot);
  const byStem = new Map<string, string[]>();

  for (const f of files) {
    const rel = relative(SRC_BLOGS, f); // e.g., imgs/175/hash.png
    const stem = rel.slice(0, rel.length - extname(rel).length);
    const arr = byStem.get(stem) || [];
    arr.push(f);
    byStem.set(stem, arr);
  }

  const imageMap = new Map<string, { outRel: string; size?: ImageSize }>();

  await Promise.all(
    Array.from(byStem.entries()).map(async ([_stem, candidates]) => {
      // Pick smallest variant (e.g., .webp vs .png)
      let bestFile = candidates[0];
      let bestSizeBytes = Infinity;
      for (const c of candidates) {
        const s = (await stat(c)).size;
        if (s < bestSizeBytes) {
          bestSizeBytes = s;
          bestFile = c;
        }
      }

      const relChosen = relative(SRC_BLOGS, bestFile);
      const outDisk = join(DIST_DIR, "assets", relChosen);
      await mkdir(dirname(outDisk), { recursive: true });
      const buf = await readFile(bestFile);
      await writeFile(outDisk, buf);

      const ext = extname(bestFile).toLowerCase();
      const size = ext === ".webp" ? readWebpSize(buf) : ext === ".png" ? readPngSize(buf) : undefined;
      const outRel = `/assets/${relChosen}`;

      for (const c of candidates) {
        const relCandidate = relative(SRC_BLOGS, c);
        imageMap.set(relCandidate, { outRel, size });
      }
    })
  );

  return imageMap;
}

async function copyStaticAndKatex(): Promise<{ cssPath: string; jsPath: string }> {
  await mkdir(join(DIST_DIR, "assets/katex/fonts"), { recursive: true });

  // Root static files vs /assets/ files
  const rootStatic = new Set(["CNAME", "ads.txt", "favicon.ico", "favicon.png"]);
  const staticEntries = await readdir(STATIC_DIR);
  await Promise.all(
    staticEntries.map(async (name) => {
      const src = join(STATIC_DIR, name);
      const dst = rootStatic.has(name)
        ? join(DIST_DIR, name)
        : join(DIST_DIR, "assets", name);
      await cp(src, dst);
    })
  );

  // Self-hosted KaTeX CSS + woff2 fonts only
  const katexDir = join(ROOT, "node_modules/katex/dist");
  await cp(join(katexDir, "katex.min.css"), join(DIST_DIR, "assets/katex/katex.min.css"));
  const fontFiles = await readdir(join(katexDir, "fonts"));
  await Promise.all(
    fontFiles
      .filter((f) => f.endsWith(".woff2"))
      .map((f) => cp(join(katexDir, "fonts", f), join(DIST_DIR, "assets/katex/fonts", f)))
  );

  // Minify & hash CSS and JS
  const rawCss = await readFile(join(ROOT, "scripts/theme.css"), "utf8");
  const minCss = minifyCss(rawCss);
  const cssName = `style.${shortHash(minCss)}.css`;
  await writeFile(join(DIST_DIR, "assets", cssName), minCss, "utf8");

  const rawJs = await readFile(join(ROOT, "scripts/client.js"), "utf8");
  const minJs = minifyJs(rawJs);
  const jsName = `app.${shortHash(minJs)}.js`;
  await writeFile(join(DIST_DIR, "assets", jsName), minJs, "utf8");

  return { cssPath: `/assets/${cssName}`, jsPath: `/assets/${jsName}` };
}

function selectRelatedPosts(target: Post, allPosts: Post[]): Post[] {
  const tagSet = new Set(target.tags);
  return allPosts
    .filter((p) => p.slug !== target.slug)
    .map((p) => {
      let score = 0;
      for (const t of p.tags) {
        if (tagSet.has(t)) score += 3;
      }
      if (p.category === target.category) score += 1;
      return { post: p, score };
    })
    .filter((x) => x.score > 1)
    .sort((a, b) => b.score - a.score || b.post.date.localeCompare(a.post.date))
    .slice(0, 4)
    .map((x) => x.post);
}

async function writeHtmlFile(relPath: string, content: string): Promise<void> {
  await Bun.write(join(DIST_DIR, relPath), content);
}

export async function buildSite(): Promise<{
  postCount: number;
  pageCount: number;
  tagCount: number;
  mathPosts: number;
  elapsedMs: number;
}> {
  const t0 = performance.now();

  await rm(DIST_DIR, { recursive: true, force: true });
  await mkdir(DIST_DIR, { recursive: true });

  const [{ cssPath, jsPath }, imageMap, blogFiles, staticFiles] = await Promise.all([
    copyStaticAndKatex(),
    prepareImages(),
    readdir(SRC_BLOGS),
    readdir(SRC_PAGES),
  ]);

  // Parse and render all blog posts in parallel
  const mdFiles = blogFiles.filter((f) => f.endsWith(".md"));
  const posts: Post[] = (
    await Promise.all(
      mdFiles.map(async (filename): Promise<Post | null> => {
        const raw = await readFile(join(SRC_BLOGS, filename), "utf8");
        const { data, body } = parseFrontmatter(raw);
        if (data.draft === true) return null;

        const slug = filename.slice(0, -3);
        const title = String(data.title || slug);
        const date = String(data.date || "2024-01-01").slice(0, 10);
        const updated = String(data.updated || date).slice(0, 10);
        const category = String(data.category || "技术");
        const tags = Array.isArray(data.tags)
          ? data.tags.map(String).filter(Boolean)
          : [category];
        const issue = typeof data.issue === "number" ? data.issue : undefined;
        const description = String(data.description || title);

        const rendered = renderMarkdown(body, imageMap, description);
        const stats = computeReadingStats(body);
        const url = `/posts/${slug}/`;

        return {
          slug,
          title,
          date,
          updated,
          category,
          tags,
          issue,
          description,
          url,
          canonicalUrl: `${SITE_CONFIG.url}${url}`,
          markdownUrl: `${SITE_CONFIG.url}${url}index.md`,
          rawBody: body,
          html: rendered.html,
          excerptHtml: rendered.excerptHtml,
          excerptText: rendered.excerptText,
          headings: rendered.headings,
          readingMinutes: stats.readingMinutes,
          wordCount: stats.wordCount,
          hasMath: rendered.hasMath,
          hasMermaid: rendered.hasMermaid,
        };
      })
    )
  ).filter((p): p is Post => p !== null);

  // Sort newest first by date, then issue number descending
  posts.sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return (b.issue || 0) - (a.issue || 0);
  });

  // Aggregate tags
  const tagMap = new Map<string, Post[]>();
  for (const p of posts) {
    for (const t of p.tags) {
      const list = tagMap.get(t) || [];
      list.push(p);
      tagMap.set(t, list);
    }
  }
  const sortedTags = Array.from(tagMap.entries())
    .map(([name, items]) => ({ name, count: items.length, posts: items }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"));

  // Parse & render static pages (about, projects)
  const pages: StaticPage[] = await Promise.all(
    staticFiles
      .filter((f) => f.endsWith(".md"))
      .map(async (filename): Promise<StaticPage> => {
        const slug = filename.slice(0, -3);
        const raw = await readFile(join(SRC_PAGES, filename), "utf8");
        const { data, body } = parseFrontmatter(raw);
        const title = String(data.title || slug);
        const description = String(data.description || title);
        const rendered = renderMarkdown(body, imageMap, description);
        const url = `/${slug}/`;
        return {
          slug,
          title,
          description,
          url,
          canonicalUrl: `${SITE_CONFIG.url}${url}`,
          html: rendered.html,
          headings: rendered.headings,
          hasMath: rendered.hasMath,
        };
      })
  );

  // Pagination calculation
  const perPage = SITE_CONFIG.postsPerPage;
  const totalPages = Math.max(1, Math.ceil(posts.length / perPage));
  const featuredPosts = posts.slice(0, 3);

  const writeTasks: Promise<void>[] = [];

  // Home + paginated index pages
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const start = (pageNum - 1) * perPage;
    const pagePosts = posts.slice(start, start + perPage);
    const relOut = pageNum === 1 ? "index.html" : `page/${pageNum}/index.html`;
    writeTasks.push(
      writeHtmlFile(
        relOut,
        renderHomePage({
          allPosts: posts,
          pagePosts,
          featuredPosts,
          topTags: sortedTags.slice(0, 10),
          pageNum,
          totalPages,
          cssPath,
          jsPath,
        })
      )
    );
  }

  // Post pages + Markdown mirrors + Legacy redirects (both Hexo and mdBook URLs)
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const prevPost = i > 0 ? posts[i - 1] : undefined;
    const nextPost = i < posts.length - 1 ? posts[i + 1] : undefined;
    const relatedPosts = selectRelatedPosts(post, posts);

    writeTasks.push(
      writeHtmlFile(
        `posts/${post.slug}/index.html`,
        renderPostPage({ post, prevPost, nextPost, relatedPosts, cssPath, jsPath })
      ),
      writeHtmlFile(`posts/${post.slug}/index.md`, generatePostMarkdownMirror(post)),
      writeHtmlFile(
        `blogs/${post.slug}.html`,
        renderRedirectStub(post.url, post.title)
      ),
      writeHtmlFile(
        `${post.slug}/index.html`,
        renderRedirectStub(post.url, post.title)
      )
    );
  }

  // Legacy mdBook index redirect
  writeTasks.push(
    writeHtmlFile("blogs/index.html", renderRedirectStub("/archives/", "文章归档"))
  );

  // Archives, Tags index, per-tag pages, static pages, 404
  writeTasks.push(
    writeHtmlFile("archives/index.html", renderArchivesPage({ posts, cssPath, jsPath })),
    writeHtmlFile(
      "tags/index.html",
      renderTagsIndexPage({ tags: sortedTags, cssPath, jsPath })
    ),
    writeHtmlFile("404.html", render404Page(cssPath, jsPath))
  );

  for (const tagEntry of sortedTags) {
    writeTasks.push(
      writeHtmlFile(
        `tags/${tagEntry.name}/index.html`,
        renderTagDetailPage({
          tag: tagEntry.name,
          posts: tagEntry.posts,
          cssPath,
          jsPath,
        })
      )
    );
  }

  for (const page of pages) {
    writeTasks.push(
      writeHtmlFile(
        `${page.slug}/index.html`,
        renderStaticPage({ page, cssPath, jsPath })
      )
    );
  }

  // SEO & GEO machine-readable files
  writeTasks.push(
    writeHtmlFile("robots.txt", generateRobotsTxt()),
    writeHtmlFile(
      "sitemap.xml",
      generateSitemapXml(
        posts,
        pages,
        sortedTags.map((t) => t.name),
        totalPages
      )
    ),
    writeHtmlFile("atom.xml", generateAtomXml(posts)),
    writeHtmlFile("rss.xml", generateRssXml(posts)),
    writeHtmlFile("llms.txt", generateLlmsTxt(posts, sortedTags)),
    writeHtmlFile("llms-full.txt", generateLlmsFullTxt(posts)),
    writeHtmlFile("search-index.json", generateSearchIndex(posts))
  );

  await Promise.all(writeTasks);

  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;
  const mathPosts = posts.filter((p) => p.hasMath).length;

  console.log(
    `Built ${posts.length} posts (${mathPosts} math), ${pages.length} pages, ${sortedTags.length} tags in ${elapsedMs} ms -> dist/`
  );

  return {
    postCount: posts.length,
    pageCount: pages.length,
    tagCount: sortedTags.length,
    mathPosts,
    elapsedMs,
  };
}

if (import.meta.main) {
  await buildSite();
}
