import { SITE_CONFIG } from "./config";
import { escapeHtml } from "./markdown";
import type { Heading, Post, StaticPage } from "./types";

export function tagHref(tag: string): string {
  return `/tags/${encodeURIComponent(tag)}/`;
}

function renderTagChips(tags: string[]): string {
  return tags
    .map((t) => `<a class="tag-chip" href="${tagHref(t)}">#${escapeHtml(t)}</a>`)
    .join("");
}

function renderHead(opts: {
  pageTitle: string;
  description: string;
  canonicalUrl: string;
  ogType: "website" | "article";
  cssPath: string;
  hasMath?: boolean;
  markdownUrl?: string;
  post?: Post;
  jsonLd: unknown;
  robots?: string;
}): string {
  const ogImage = `${SITE_CONFIG.url}${SITE_CONFIG.ogDefaultImage}`;
  const articleMeta = opts.post
    ? [
        `<meta property="article:published_time" content="${opts.post.date}T00:00:00+08:00">`,
        `<meta property="article:modified_time" content="${opts.post.updated}T00:00:00+08:00">`,
        `<meta property="article:author" content="${escapeHtml(SITE_CONFIG.author.name)}">`,
        ...opts.post.tags.map(
          (t) => `<meta property="article:tag" content="${escapeHtml(t)}">`
        ),
      ].join("\n")
    : "";

  return `<!DOCTYPE html>
<html lang="${SITE_CONFIG.language}" data-theme="light" data-ga="${SITE_CONFIG.analyticsId}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.pageTitle)}</title>
<meta name="description" content="${escapeHtml(opts.description)}">
<meta name="author" content="${escapeHtml(SITE_CONFIG.author.name)}">
${opts.robots ? `<meta name="robots" content="${escapeHtml(opts.robots)}">\n` : ""}<link rel="canonical" href="${escapeHtml(opts.canonicalUrl)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="alternate" type="application/atom+xml" title="${escapeHtml(SITE_CONFIG.name)} Atom" href="${SITE_CONFIG.url}/atom.xml">
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE_CONFIG.name)} RSS" href="${SITE_CONFIG.url}/rss.xml">
${opts.markdownUrl ? `<link rel="alternate" type="text/markdown" title="Markdown 原文" href="${escapeHtml(opts.markdownUrl)}">\n` : ""}<meta property="og:site_name" content="${escapeHtml(SITE_CONFIG.name)}">
<meta property="og:locale" content="${SITE_CONFIG.locale}">
<meta property="og:type" content="${opts.ogType}">
<meta property="og:title" content="${escapeHtml(opts.pageTitle)}">
<meta property="og:description" content="${escapeHtml(opts.description)}">
<meta property="og:url" content="${escapeHtml(opts.canonicalUrl)}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="${SITE_CONFIG.author.twitterHandle}">
<meta name="twitter:creator" content="${SITE_CONFIG.author.twitterHandle}">
<meta name="twitter:title" content="${escapeHtml(opts.pageTitle)}">
<meta name="twitter:description" content="${escapeHtml(opts.description)}">
<meta name="twitter:image" content="${ogImage}">
${articleMeta}
<script>(function(){try{var t=localStorage.getItem("blog-theme")||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light");document.documentElement.setAttribute("data-theme",t)}catch(e){}})()</script>
<link rel="stylesheet" href="${opts.cssPath}">
${opts.hasMath ? '<link rel="stylesheet" href="/assets/katex/katex.min.css">\n' : ""}<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, "\\u003c")}</script>
</head>`;
}

function renderShell(opts: {
  head: string;
  activeNav: string;
  mainHtml: string;
  jsPath: string;
  showProgress?: boolean;
}): string {
  const navHtml = SITE_CONFIG.nav
    .map((item) => {
      const isActive = item.href === opts.activeNav;
      return `<a class="nav-link${isActive ? " active" : ""}" href="${item.href}">${escapeHtml(
        item.label
      )}</a>`;
    })
    .join("");

  return `${opts.head}
<body>
${opts.showProgress ? '<div class="reading-progress" aria-hidden="true"><div class="reading-progress-bar" id="reading-progress-bar"></div></div>\n' : ""}<header class="site-header">
  <div class="nav-inner">
    <a class="brand" href="/">
      <img class="brand-avatar" src="${SITE_CONFIG.author.avatar}" alt="${escapeHtml(SITE_CONFIG.author.name)}" width="30" height="30">
      <span>${escapeHtml(SITE_CONFIG.title)}</span>
    </a>
    <nav class="nav-links" aria-label="主导航">${navHtml}</nav>
    <div class="nav-actions">
      <button type="button" class="icon-btn" id="search-open" aria-label="站内搜索">搜索 <span class="kbd-hint">⌘K</span></button>
      <button type="button" class="icon-btn" id="theme-toggle" aria-label="切换主题">深色</button>
    </div>
  </div>
</header>
<main class="container">
${opts.mainHtml}
</main>
<footer class="site-footer">
  <div class="footer-inner">
    <span>© ${new Date().getFullYear()} ${escapeHtml(SITE_CONFIG.author.name)} · ${escapeHtml(SITE_CONFIG.tagline)}</span>
    <div class="footer-links">
      <a href="/atom.xml">Atom</a>
      <a href="/rss.xml">RSS</a>
      <a href="/sitemap.xml">Sitemap</a>
      <a href="/llms.txt">llms.txt</a>
      <a href="${SITE_CONFIG.author.github}" target="_blank" rel="noopener noreferrer">GitHub</a>
      <a href="${SITE_CONFIG.author.twitter}" target="_blank" rel="noopener noreferrer">X</a>
    </div>
  </div>
</footer>
<div class="search-backdrop" id="search-backdrop" aria-hidden="true" role="dialog" aria-modal="true" aria-label="搜索文章">
  <div class="search-dialog">
    <div class="search-input-wrap">
      <input class="search-input" id="search-input" type="search" placeholder="输入标题、标签或关键词搜索..." autocomplete="off">
      <button type="button" class="icon-btn" id="search-close">ESC</button>
    </div>
    <ul class="search-results" id="search-results"></ul>
  </div>
</div>
<script src="${opts.jsPath}" defer></script>
</body>
</html>`;
}

function personSchema() {
  return {
    "@type": "Person",
    "@id": `${SITE_CONFIG.url}/#author`,
    name: SITE_CONFIG.author.name,
    alternateName: SITE_CONFIG.author.alternateName,
    url: `${SITE_CONFIG.url}/about/`,
    image: `${SITE_CONFIG.url}${SITE_CONFIG.author.avatar}`,
    sameAs: [
      SITE_CONFIG.author.github,
      SITE_CONFIG.author.twitter,
      SITE_CONFIG.author.youtube,
    ],
    knowsAbout: [
      "Blockchain",
      "Zero-Knowledge Proofs",
      "Ethereum",
      "Rust",
      "Python",
      "AI Agents",
    ],
  };
}

function breadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function renderHomePage(opts: {
  allPosts: Post[];
  pagePosts: Post[];
  featuredPosts: Post[];
  topTags: { name: string; count: number }[];
  pageNum: number;
  totalPages: number;
  cssPath: string;
  jsPath: string;
}): string {
  const isFirst = opts.pageNum === 1;
  const canonicalUrl = isFirst
    ? `${SITE_CONFIG.url}/`
    : `${SITE_CONFIG.url}/page/${opts.pageNum}/`;
  const pageTitle = isFirst
    ? `${SITE_CONFIG.name} · 区块链、零知识证明、Rust、Python 与 AI 工程笔记`
    : `第 ${opts.pageNum} 页 · ${SITE_CONFIG.name}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_CONFIG.url}/#website`,
        name: SITE_CONFIG.name,
        url: SITE_CONFIG.url,
        description: SITE_CONFIG.description,
        inLanguage: SITE_CONFIG.language,
        publisher: { "@id": `${SITE_CONFIG.url}/#author` },
        potentialAction: {
          "@type": "SearchAction",
          target: `${SITE_CONFIG.url}/?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      personSchema(),
    ],
  };

  const heroHtml = isFirst
    ? `<section class="hero">
  <div class="hero-top">
    <img class="hero-avatar" src="${SITE_CONFIG.author.avatar}" alt="${escapeHtml(SITE_CONFIG.author.name)}" width="64" height="64">
    <div>
      <h1 class="hero-title">${escapeHtml(SITE_CONFIG.name)}</h1>
      <p class="hero-bio">${escapeHtml(SITE_CONFIG.author.bio)} 共收录 <strong>${opts.allPosts.length}</strong> 篇长文与实践笔记。</p>
    </div>
  </div>
  <div class="hero-topics">
    ${opts.topTags
      .map(
        (t) =>
          `<a class="topic-pill" href="${tagHref(t.name)}">${escapeHtml(
            t.name
          )} <span class="topic-count">${t.count}</span></a>`
      )
      .join("")}
  </div>
  <div class="hero-links">
    <a href="/archives/">全部归档 (${opts.allPosts.length})</a>
    <a href="/projects/">开源项目</a>
    <a href="/atom.xml">Atom 订阅</a>
    <a href="/llms.txt">AI 索引 (llms.txt)</a>
  </div>
</section>
<div class="section-head">
  <h2 class="section-title">近期精选</h2>
  <a class="section-more" href="/archives/">查看全部归档 →</a>
</div>
<section class="featured-grid">
  ${opts.featuredPosts
    .map(
      (p) => `<article class="card">
    <div>
      <div class="card-meta">
        <time datetime="${p.date}">${p.date}</time>
        <span>·</span>
        <span>${p.readingMinutes} 分钟</span>
      </div>
      <h3 class="card-title"><a href="${p.url}">${escapeHtml(p.title)}</a></h3>
      <p class="card-excerpt">${escapeHtml(p.excerptText)}</p>
    </div>
    <div class="tag-row">${renderTagChips(p.tags.slice(0, 3))}</div>
  </article>`
    )
    .join("")}
</section>`
    : `<div class="page-header"><h1>最新文章 · 第 ${opts.pageNum} 页</h1></div>`;

  const feedRows = opts.pagePosts
    .map(
      (p) => `<li class="post-row">
  <div class="post-row-head">
    <h3 class="post-row-title"><a href="${p.url}">${escapeHtml(p.title)}</a></h3>
    <time class="post-row-date" datetime="${p.date}">${p.date}</time>
  </div>
  <p class="post-row-excerpt">${escapeHtml(p.excerptText)}</p>
  <div class="post-row-foot">
    <span>${escapeHtml(p.category)}</span>
    <span>·</span>
    <span>约 ${p.readingMinutes} 分钟</span>
    ${renderTagChips(p.tags.slice(0, 4))}
  </div>
</li>`
    )
    .join("");

  const prevHref =
    opts.pageNum <= 1 ? null : opts.pageNum === 2 ? "/" : `/page/${opts.pageNum - 1}/`;
  const nextHref =
    opts.pageNum < opts.totalPages ? `/page/${opts.pageNum + 1}/` : null;

  const paginationHtml =
    opts.totalPages > 1
      ? `<nav class="pagination" aria-label="分页导航">
  <div>${prevHref ? `<a class="page-btn" href="${prevHref}">← 上一页</a>` : ""}</div>
  <span class="page-info">第 ${opts.pageNum} / ${opts.totalPages} 页</span>
  <div>${nextHref ? `<a class="page-btn" href="${nextHref}">下一页 →</a>` : ""}</div>
</nav>`
      : "";

  const mainHtml = `${heroHtml}
<div class="section-head">
  <h2 class="section-title">${isFirst ? "全部文章" : "文章列表"}</h2>
</div>
<ul class="post-list">${feedRows}</ul>
${paginationHtml}`;

  const head = renderHead({
    pageTitle,
    description: SITE_CONFIG.description,
    canonicalUrl,
    ogType: "website",
    cssPath: opts.cssPath,
    jsonLd,
  });

  return renderShell({
    head,
    activeNav: "/",
    mainHtml,
    jsPath: opts.jsPath,
  });
}

function renderTocItems(headings: Heading[], isAside: boolean): string {
  return headings
    .map((h) => {
      const cls = isAside
        ? `toc-link toc-h${h.level}`
        : `toc-h${h.level}`;
      return `<li class="${isAside ? "toc-item" : cls}"><a class="${cls}" href="#${escapeHtml(
        h.id
      )}">${escapeHtml(h.text)}</a></li>`;
    })
    .join("");
}

export function renderPostPage(opts: {
  post: Post;
  prevPost?: Post;
  nextPost?: Post;
  relatedPosts: Post[];
  cssPath: string;
  jsPath: string;
}): string {
  const { post } = opts;
  const pageTitle = `${post.title} · ${SITE_CONFIG.title}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        headline: post.title,
        description: post.description,
        datePublished: `${post.date}T00:00:00+08:00`,
        dateModified: `${post.updated}T00:00:00+08:00`,
        inLanguage: SITE_CONFIG.language,
        wordCount: post.wordCount,
        keywords: post.tags.join(", "),
        articleSection: post.category,
        isAccessibleForFree: true,
        mainEntityOfPage: {
          "@type": "WebPage",
          "@id": post.canonicalUrl,
        },
        author: personSchema(),
        publisher: personSchema(),
        image: `${SITE_CONFIG.url}${SITE_CONFIG.ogDefaultImage}`,
      },
      breadcrumbSchema([
        { name: "首页", url: `${SITE_CONFIG.url}/` },
        { name: post.category, url: `${SITE_CONFIG.url}/archives/` },
        { name: post.title, url: post.canonicalUrl },
      ]),
    ],
  };

  const hasToc = post.headings.length >= 2;
  const mobileTocHtml = hasToc
    ? `<details class="mobile-toc"><summary>目录 (${post.headings.length})</summary><ul>${renderTocItems(
        post.headings,
        false
      )}</ul></details>`
    : "";

  const asideTocHtml = hasToc
    ? `<aside class="toc-aside" aria-label="文章目录">
  <h2 class="toc-title">目录</h2>
  <ul class="toc-list">${renderTocItems(post.headings, true)}</ul>
</aside>`
    : "";

  const githubEditUrl = `${SITE_CONFIG.repoUrl}/blob/master/src/blogs/${post.slug}.md`;

  const relatedHtml =
    opts.relatedPosts.length > 0
      ? `<section class="related-box">
  <h2 class="section-title">相关文章</h2>
  <ul class="related-list">
    ${opts.relatedPosts
      .map(
        (r) =>
          `<li class="related-item"><a href="${r.url}">${escapeHtml(
            r.title
          )}</a><span>${r.date}</span></li>`
      )
      .join("")}
  </ul>
</section>`
      : "";

  const navCardsHtml = `<nav class="post-nav" aria-label="上下篇导航">
  <div>${
    opts.prevPost
      ? `<a class="post-nav-card" href="${opts.prevPost.url}"><span class="post-nav-label">← 较新一篇</span><span class="post-nav-title">${escapeHtml(
          opts.prevPost.title
        )}</span></a>`
      : ""
  }</div>
  <div>${
    opts.nextPost
      ? `<a class="post-nav-card" href="${opts.nextPost.url}"><span class="post-nav-label">较早一篇 →</span><span class="post-nav-title">${escapeHtml(
          opts.nextPost.title
        )}</span></a>`
      : ""
  }</div>
</nav>`;

  const mainHtml = `<div class="article-layout${hasToc ? "" : " no-toc"}">
  <div>
    <article class="article-card">
      <nav class="breadcrumbs" aria-label="面包屑">
        <a href="/">首页</a>
        <span>/</span>
        <a href="/archives/">${escapeHtml(post.category)}</a>
        ${post.tags[0] ? `<span>/</span><a href="${tagHref(post.tags[0])}">${escapeHtml(post.tags[0])}</a>` : ""}
      </nav>
      <h1 class="article-title">${escapeHtml(post.title)}</h1>
      <div class="article-meta">
        <span>发布于 <time datetime="${post.date}">${post.date}</time></span>
        ${post.updated !== post.date ? `<span>更新于 <time datetime="${post.updated}">${post.updated}</time></span>` : ""}
        <span>约 ${post.readingMinutes} 分钟阅读 · ${post.wordCount} 字</span>
        <a href="${post.markdownUrl}">Markdown 原文</a>
        <a href="${githubEditUrl}" target="_blank" rel="noopener noreferrer">GitHub 源码</a>
      </div>
      ${mobileTocHtml}
      <div class="prose">${post.html}</div>
      <div class="article-footer">
        <div class="tag-row" style="margin-bottom:16px">${renderTagChips(post.tags)}</div>
        <div class="copyright-box">
          版权声明：本文采用 <a href="${SITE_CONFIG.license.url}" target="_blank" rel="noopener noreferrer">${SITE_CONFIG.license.name}</a> 许可协议发布，转载请注明出处：<a href="${post.canonicalUrl}">${escapeHtml(post.canonicalUrl)}</a>。
        </div>
      </div>
    </article>
    ${relatedHtml}
    ${navCardsHtml}
  </div>
  ${asideTocHtml}
</div>`;

  const head = renderHead({
    pageTitle,
    description: post.description,
    canonicalUrl: post.canonicalUrl,
    ogType: "article",
    cssPath: opts.cssPath,
    hasMath: post.hasMath,
    markdownUrl: post.markdownUrl,
    post,
    jsonLd,
  });

  return renderShell({
    head,
    activeNav: "/",
    mainHtml,
    jsPath: opts.jsPath,
    showProgress: true,
  });
}

export function renderArchivesPage(opts: {
  posts: Post[];
  cssPath: string;
  jsPath: string;
}): string {
  const byYear = new Map<string, Post[]>();
  for (const p of opts.posts) {
    const year = p.date.slice(0, 4);
    const list = byYear.get(year) || [];
    list.push(p);
    byYear.set(year, list);
  }

  const yearsHtml = Array.from(byYear.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(
      ([year, items]) => `<section>
  <h2 class="archive-year">${year} <span class="topic-count">${items.length} 篇</span></h2>
  <ul class="archive-list">
    ${items
      .map(
        (p) => `<li class="archive-row">
      <time class="archive-date" datetime="${p.date}">${p.date}</time>
      <a class="archive-title" href="${p.url}">${escapeHtml(p.title)}</a>
      <span class="tag-row">${renderTagChips(p.tags.slice(0, 2))}</span>
    </li>`
      )
      .join("")}
  </ul>
</section>`
    )
    .join("");

  const canonicalUrl = `${SITE_CONFIG.url}/archives/`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `文章归档 · ${SITE_CONFIG.title}`,
        url: canonicalUrl,
        description: `按时间线归档的 ${opts.posts.length} 篇技术与思考文章。`,
        inLanguage: SITE_CONFIG.language,
      },
      breadcrumbSchema([
        { name: "首页", url: `${SITE_CONFIG.url}/` },
        { name: "归档", url: canonicalUrl },
      ]),
    ],
  };

  const mainHtml = `<div class="narrow">
  <div class="page-header">
    <h1>文章归档</h1>
    <p>共 ${opts.posts.length} 篇文章，按发布时间倒序排列。</p>
  </div>
  ${yearsHtml}
</div>`;

  return renderShell({
    head: renderHead({
      pageTitle: `文章归档 · ${SITE_CONFIG.title}`,
      description: `按年份归档的 ${opts.posts.length} 篇博文列表。`,
      canonicalUrl,
      ogType: "website",
      cssPath: opts.cssPath,
      jsonLd,
    }),
    activeNav: "/archives/",
    mainHtml,
    jsPath: opts.jsPath,
  });
}

export function renderTagsIndexPage(opts: {
  tags: { name: string; count: number }[];
  cssPath: string;
  jsPath: string;
}): string {
  const canonicalUrl = `${SITE_CONFIG.url}/tags/`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `标签索引 · ${SITE_CONFIG.title}`,
        url: canonicalUrl,
        description: `按主题分类的 ${opts.tags.length} 个技术与生活标签。`,
      },
      breadcrumbSchema([
        { name: "首页", url: `${SITE_CONFIG.url}/` },
        { name: "标签", url: canonicalUrl },
      ]),
    ],
  };

  const mainHtml = `<div class="narrow">
  <div class="page-header">
    <h1>全部标签</h1>
    <p>共 ${opts.tags.length} 个主题标签，点击查看对应文章。</p>
  </div>
  <div class="tag-cloud">
    ${opts.tags
      .map(
        (t) =>
          `<a class="tag-pill-lg" href="${tagHref(t.name)}">#${escapeHtml(
            t.name
          )} <span class="topic-count">${t.count}</span></a>`
      )
      .join("")}
  </div>
</div>`;

  return renderShell({
    head: renderHead({
      pageTitle: `标签 · ${SITE_CONFIG.title}`,
      description: `按主题浏览 ${SITE_CONFIG.title} 的全部技术标签。`,
      canonicalUrl,
      ogType: "website",
      cssPath: opts.cssPath,
      jsonLd,
    }),
    activeNav: "/tags/",
    mainHtml,
    jsPath: opts.jsPath,
  });
}

export function renderTagDetailPage(opts: {
  tag: string;
  posts: Post[];
  cssPath: string;
  jsPath: string;
}): string {
  const canonicalUrl = `${SITE_CONFIG.url}${tagHref(opts.tag)}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `#${opts.tag} · ${SITE_CONFIG.title}`,
        url: canonicalUrl,
        description: `标签 #${opts.tag} 下的 ${opts.posts.length} 篇文章。`,
      },
      breadcrumbSchema([
        { name: "首页", url: `${SITE_CONFIG.url}/` },
        { name: "标签", url: `${SITE_CONFIG.url}/tags/` },
        { name: `#${opts.tag}`, url: canonicalUrl },
      ]),
    ],
  };

  const mainHtml = `<div class="narrow">
  <div class="page-header">
    <nav class="breadcrumbs"><a href="/">首页</a><span>/</span><a href="/tags/">标签</a><span>/</span><span>#${escapeHtml(opts.tag)}</span></nav>
    <h1>#${escapeHtml(opts.tag)}</h1>
    <p>共 ${opts.posts.length} 篇相关文章。</p>
  </div>
  <ul class="archive-list">
    ${opts.posts
      .map(
        (p) => `<li class="archive-row">
      <time class="archive-date" datetime="${p.date}">${p.date}</time>
      <a class="archive-title" href="${p.url}">${escapeHtml(p.title)}</a>
      <span class="topic-count">${p.readingMinutes} 分钟</span>
    </li>`
      )
      .join("")}
  </ul>
</div>`;

  return renderShell({
    head: renderHead({
      pageTitle: `#${opts.tag} · ${SITE_CONFIG.title}`,
      description: `标签 #${opts.tag} 下的 ${opts.posts.length} 篇博客文章。`,
      canonicalUrl,
      ogType: "website",
      cssPath: opts.cssPath,
      jsonLd,
    }),
    activeNav: "/tags/",
    mainHtml,
    jsPath: opts.jsPath,
  });
}

export function renderStaticPage(opts: {
  page: StaticPage;
  cssPath: string;
  jsPath: string;
}): string {
  const { page } = opts;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        name: page.title,
        url: page.canonicalUrl,
        description: page.description,
        inLanguage: SITE_CONFIG.language,
      },
      breadcrumbSchema([
        { name: "首页", url: `${SITE_CONFIG.url}/` },
        { name: page.title, url: page.canonicalUrl },
      ]),
    ],
  };

  const mainHtml = `<div class="narrow">
  <article class="article-card">
    <h1 class="article-title">${escapeHtml(page.title)}</h1>
    <div class="prose">${page.html}</div>
  </article>
</div>`;

  return renderShell({
    head: renderHead({
      pageTitle: `${page.title} · ${SITE_CONFIG.title}`,
      description: page.description,
      canonicalUrl: page.canonicalUrl,
      ogType: "website",
      cssPath: opts.cssPath,
      hasMath: page.hasMath,
      jsonLd,
    }),
    activeNav: page.url,
    mainHtml,
    jsPath: opts.jsPath,
  });
}

export function render404Page(cssPath: string, jsPath: string): string {
  const mainHtml = `<div class="narrow">
  <article class="article-card" style="text-align:center;padding:56px 24px">
    <h1 class="article-title">404 · 页面不存在</h1>
    <p style="color:var(--ink-secondary);margin-bottom:24px">你访问的路径可能已迁移或尚未创建。</p>
    <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap">
      <a class="page-btn" href="/">返回首页</a>
      <a class="page-btn" href="/archives/">浏览全部文章</a>
    </div>
  </article>
</div>`;

  return renderShell({
    head: renderHead({
      pageTitle: `页面未找到 · ${SITE_CONFIG.title}`,
      description: "页面未找到，返回首页或浏览全部文章。",
      canonicalUrl: `${SITE_CONFIG.url}/404.html`,
      ogType: "website",
      cssPath,
      robots: "noindex, follow",
      jsonLd: { "@context": "https://schema.org", "@type": "WebPage", name: "404" },
    }),
    activeNav: "",
    mainHtml,
    jsPath,
  });
}

export function renderRedirectStub(targetPath: string, title: string): string {
  const fullTarget = `${SITE_CONFIG.url}${targetPath}`;
  return `<!DOCTYPE html>
<html lang="${SITE_CONFIG.language}">
<head>
<meta charset="utf-8">
<title>Redirecting to ${escapeHtml(title)}</title>
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${escapeHtml(fullTarget)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(targetPath)}">
</head>
<body>
<p>Redirecting to <a href="${escapeHtml(targetPath)}">${escapeHtml(title)}</a>...</p>
</body>
</html>`;
}
