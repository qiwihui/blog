import { gzipSync } from "node:zlib";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const ROOT = process.cwd();
const SRC_BLOGS = join(ROOT, "src/blogs");
const DIST_DIR = join(ROOT, "dist");

async function walkHtml(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkHtml(full)));
    else if (e.isFile() && e.name.endsWith(".html")) out.push(full);
  }
  return out;
}

async function fileExists(relPath: string): Promise<boolean> {
  try {
    const s = await stat(join(DIST_DIR, relPath));
    return s.isFile() && s.size > 0;
  } catch {
    return false;
  }
}

async function resolveUrlToDist(pathname: string): Promise<boolean> {
  const clean = decodeURIComponent(pathname.split("#")[0].split("?")[0]);
  if (!clean.startsWith("/")) return true;
  const rel = clean.slice(1);
  if (clean.endsWith("/")) {
    return await fileExists(join(rel, "index.html"));
  }
  return (await fileExists(rel)) || (await fileExists(join(rel, "index.html")));
}

function assert(cond: boolean, msg: string, failures: string[]): void {
  if (!cond) failures.push(msg);
}

async function main() {
  const failures: string[] = [];

  // 1. Verify all 165 source posts have full outputs + redirects
  const srcPosts = (await readdir(SRC_BLOGS)).filter((f) => f.endsWith(".md"));
  assert(srcPosts.length >= 165, `Expected at least 165 source posts, found ${srcPosts.length}`, failures);

  for (const file of srcPosts) {
    const slug = file.slice(0, -3);
    assert(await fileExists(`posts/${slug}/index.html`), `Missing posts/${slug}/index.html`, failures);
    assert(await fileExists(`posts/${slug}/index.md`), `Missing posts/${slug}/index.md`, failures);
    assert(await fileExists(`blogs/${slug}.html`), `Missing legacy redirect blogs/${slug}.html`, failures);
    assert(await fileExists(`${slug}/index.html`), `Missing legacy redirect ${slug}/index.html`, failures);
  }

  // 2. Required root/SEO/GEO artifacts
  const requiredFiles = [
    "index.html",
    "archives/index.html",
    "tags/index.html",
    "about/index.html",
    "projects/index.html",
    "blogs/index.html",
    "404.html",
    "robots.txt",
    "sitemap.xml",
    "atom.xml",
    "rss.xml",
    "llms.txt",
    "llms-full.txt",
    "search-index.json",
    "CNAME",
    "ads.txt",
    "favicon.ico",
    "assets/avatar.webp",
    "assets/og-default.png",
  ];
  for (const rf of requiredFiles) {
    assert(await fileExists(rf), `Missing required artifact dist/${rf}`, failures);
  }

  const searchIdx = JSON.parse(await readFile(join(DIST_DIR, "search-index.json"), "utf8"));
  assert(
    Array.isArray(searchIdx) && searchIdx.length === srcPosts.length,
    `search-index.json count mismatch`,
    failures
  );

  // 3. Inspect all generated HTML files
  const htmlFiles = await walkHtml(DIST_DIR);
  let checkedLinks = 0;
  let mathPages = 0;
  let contentPages = 0;

  for (const file of htmlFiles) {
    const rel = file.slice(DIST_DIR.length + 1);
    const html = await readFile(file, "utf8");
    const isRedirect = html.includes('http-equiv="refresh"');

    // Global hygiene checks
    assert(html.includes('<html lang="zh-CN"'), `${rel}: missing lang="zh-CN"`, failures);
    const headEnd = html.indexOf("</head>");
    if (headEnd !== -1) {
      assert(!html.slice(0, headEnd).includes("<ins "), `${rel}: found <ins> inside <head>`, failures);
    }
    assert(!html.includes("r12f/sonic-book"), `${rel}: found stale r12f/sonic-book reference`, failures);
    assert(!html.includes("zkp-co-learning"), `${rel}: found stale zkp-co-learning reference`, failures);
    assert(!/<script[^>]*MathJax/i.test(html), `${rel}: found MathJax script`, failures);
    assert(!html.includes("mermaid.min.js"), `${rel}: found mermaid.min.js`, failures);

    if (isRedirect) {
      assert(html.includes('rel="canonical"'), `${rel}: redirect missing canonical`, failures);
      continue;
    }

    contentPages++;

    // Single H1 & essential meta
    const h1Count = (html.match(/<h1[\s>]/g) || []).length;
    assert(h1Count === 1, `${rel}: expected 1 <h1>, got ${h1Count}`, failures);
    assert(/<title>[^<]+<\/title>/.test(html), `${rel}: empty or missing <title>`, failures);
    assert(
      /<meta name="description" content="[^"]+">/.test(html),
      `${rel}: empty or missing meta description`,
      failures
    );
    assert(
      /<link rel="canonical" href="https:\/\/qiwihui\.com\/[^"]*">/.test(html),
      `${rel}: missing canonical link`,
      failures
    );

    // JSON-LD parsing
    const jsonLdMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert(jsonLdMatches.length >= 1, `${rel}: missing JSON-LD`, failures);
    for (const m of jsonLdMatches) {
      try {
        const parsed = JSON.parse(m[1]);
        assert(parsed["@context"] === "https://schema.org", `${rel}: invalid JSON-LD @context`, failures);
      } catch (e) {
        failures.push(`${rel}: invalid JSON-LD JSON (${String(e)})`);
      }
    }

    // Conditional KaTeX CSS check
    const hasKatexCss = html.includes("/assets/katex/katex.min.css");
    const hasKatexMarkup = html.includes('class="katex"') || html.includes('class="math-block"');
    if (hasKatexMarkup) {
      mathPages++;
      assert(hasKatexCss, `${rel}: renders math but missing KaTeX CSS`, failures);
      assert(!html.includes("katex-error"), `${rel}: contains katex-error`, failures);
    } else {
      assert(!hasKatexCss, `${rel}: loads KaTeX CSS unnecessarily on non-math page`, failures);
    }

    // Verify all local href="/..." and src="/..." resolve in dist/
    for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      const target = m[1];
      if (target.startsWith("//") || target.startsWith("/media/files/")) continue;
      checkedLinks++;
      const ok = await resolveUrlToDist(target);
      assert(ok, `${rel}: broken local link/asset ${target}`, failures);
    }
  }

  // 4. Payload budget check (< 40 KB gzipped for non-math Home and Post 184)
  const indexHtml = await readFile(join(DIST_DIR, "index.html"));
  const post184Html = await readFile(join(DIST_DIR, "posts/qiwihui-blog-184/index.html"));
  const indexStr = indexHtml.toString("utf8");
  const cssRel = indexStr.match(/href="(\/assets\/style\.[^"]+\.css)"/)?.[1];
  const jsRel = indexStr.match(/src="(\/assets\/app\.[^"]+\.js)"/)?.[1];
  assert(Boolean(cssRel && jsRel), "Could not locate hashed CSS/JS in index.html", failures);

  if (cssRel && jsRel) {
    const cssBytes = await readFile(join(DIST_DIR, cssRel.slice(1)));
    const jsBytes = await readFile(join(DIST_DIR, jsRel.slice(1)));
    const cssGz = gzipSync(cssBytes).length;
    const jsGz = gzipSync(jsBytes).length;
    const indexGz = gzipSync(indexHtml).length;
    const p184Gz = gzipSync(post184Html).length;

    const indexTotalGz = indexGz + cssGz + jsGz;
    const p184TotalGz = p184Gz + cssGz + jsGz;
    console.log(
      `Payload check (gz): CSS=${cssGz} B, JS=${jsGz} B | Home=${indexTotalGz} B | Post184=${p184TotalGz} B`
    );
    assert(indexTotalGz < 40 * 1024, `Home exceeds 40 KB gz budget: ${indexTotalGz}`, failures);
    assert(p184TotalGz < 40 * 1024, `Post184 exceeds 40 KB gz budget: ${p184TotalGz}`, failures);
  }

  if (failures.length > 0) {
    console.error(`VERIFICATION FAILED (${failures.length} issues):`);
    for (const f of failures.slice(0, 30)) console.error(" -", f);
    process.exit(1);
  }

  console.log(
    `VERIFIED: ${contentPages} content pages, ${mathPages} math pages, ${checkedLinks} local links/assets, 0 errors.`
  );
}

await main();
