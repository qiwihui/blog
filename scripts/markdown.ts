import MarkdownIt from "markdown-it";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import ini from "highlight.js/lib/languages/ini";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import nginx from "highlight.js/lib/languages/nginx";
import objectivec from "highlight.js/lib/languages/objectivec";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import swift from "highlight.js/lib/languages/swift";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import katex from "katex";
import { SITE_CONFIG } from "./config";
import type { Heading, ImageSize } from "./types";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("cpp", cpp);
hljs.registerLanguage("css", css);
hljs.registerLanguage("ini", ini);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("nginx", nginx);
hljs.registerLanguage("objectivec", objectivec);
hljs.registerLanguage("python", python);
hljs.registerLanguage("rust", rust);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("swift", swift);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("yaml", yaml);

const LANG_ALIASES: Record<string, string> = {
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  env: "bash",
  yml: "yaml",
  toml: "ini",
  conf: "ini",
  "c++": "cpp",
  "objective-c": "objectivec",
  jsx: "javascript",
  tsx: "typescript",
  solidity: "javascript",
  sol: "javascript",
  rst: "plaintext",
  text: "plaintext",
  txt: "plaintext",
};

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ParsedFrontmatter {
  data: Record<string, unknown>;
  body: string;
}

export function parseFrontmatter(raw: string): ParsedFrontmatter {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { data: {}, body: normalized };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return { data: {}, body: normalized };
  }
  const yamlBlock = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5);
  const data: Record<string, unknown> = {};
  let currentListKey: string | null = null;

  for (const line of yamlBlock.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (currentListKey && line.match(/^\s+-\s+/)) {
      const val = stripQuotes(line.replace(/^\s+-\s+/, "").trim());
      const arr = data[currentListKey] as string[];
      if (val) arr.push(val);
      continue;
    }

    currentListKey = null;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();

    if (!rawVal) {
      data[key] = [];
      currentListKey = key;
    } else if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      const inner = rawVal.slice(1, -1).trim();
      data[key] = inner
        ? inner.split(",").map((s) => stripQuotes(s.trim())).filter(Boolean)
        : [];
    } else if (rawVal === "true" || rawVal === "false") {
      data[key] = rawVal === "true";
    } else if (/^\d+$/.test(rawVal)) {
      data[key] = Number(rawVal);
    } else {
      data[key] = stripQuotes(rawVal);
    }
  }

  return { data, body };
}

function stripQuotes(s: string): string {
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
  return s;
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      output: "htmlAndMathml",
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function processMathOutsideCode(mdBody: string): {
  processed: string;
  placeholders: string[];
  hasMath: boolean;
} {
  const placeholders: string[] = [];
  let hasMath = false;

  const pushToken = (html: string, isBlock: boolean): string => {
    const idx = placeholders.length;
    placeholders.push(html);
    return isBlock ? `\n\n@@MATH_BLOCK_${idx}@@\n\n` : `@@MATH_INLINE_${idx}@@`;
  };

  // Protect fenced code blocks and inline code spans before math matching
  const codeSegments: string[] = [];
  const maskCode = (s: string): string => {
    const id = codeSegments.length;
    codeSegments.push(s);
    return `\u0000CODE_${id}\u0000`;
  };

  let masked = mdBody.replace(/```[\s\S]*?```/g, (m) => maskCode(m));
  masked = masked.replace(/`[^`\n]+`/g, (m) => maskCode(m));

  // Display math $$...$$
  masked = masked.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => {
    hasMath = true;
    return pushToken(`<div class="math-block">${renderKatexSafe(tex, true)}</div>`, true);
  });

  // Inline math $...$ (avoid matching currency like $100, $1.24亿–$2.30亿, $69K, and escaped \$)
  masked = masked.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\\)(?<!\s)\$(?![\dA-Za-z])/g, (full, tex: string) => {
    if (/^\d[\d,.\s]*$/.test(tex.trim()) || /[\u4e00-\u9fff]/.test(tex)) return full;
    hasMath = true;
    return pushToken(renderKatexSafe(tex, false), false);
  });

  // Restore code segments
  const restored = masked.replace(/\u0000CODE_(\d+)\u0000/g, (_m, id: string) => {
    return codeSegments[Number(id)];
  });

  return { processed: restored, placeholders, hasMath };
}

function slugifyHeading(text: string, used: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "section";

  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

export function stripMarkdownToText(md: string): string {
  return md
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[#*_~>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeReadingStats(body: string): {
  wordCount: number;
  readingMinutes: number;
} {
  const plain = stripMarkdownToText(body);
  const cjkChars = (plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latinWords = (plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ").match(/[A-Za-z0-9_]+/g) || []).length;
  const wordCount = cjkChars + latinWords;
  const minutes = Math.max(1, Math.round(cjkChars / 350 + latinWords / 220));
  return { wordCount, readingMinutes: minutes };
}

export interface RenderMarkdownResult {
  html: string;
  excerptHtml: string;
  excerptText: string;
  headings: Heading[];
  hasMath: boolean;
  hasMermaid: boolean;
}

interface RenderEnv {
  headings: Heading[];
  usedIds: Map<string, number>;
  imageMap: Map<string, { outRel: string; size?: ImageSize }>;
  hasMermaid: boolean;
}

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
});

function renderCodeBox(rawCode: string, displayLang: string, mappedLang: string, highlightedHtml: string): string {
  return (
    `<div class="code-block" data-lang="${escapeHtml(displayLang)}">` +
    `<div class="code-header"><span class="code-lang">${escapeHtml(displayLang)}</span>` +
    `<button type="button" class="copy-btn" aria-label="复制代码">复制</button></div>` +
    `<pre><code class="hljs${mappedLang ? ` language-${escapeHtml(mappedLang)}` : ""}">${highlightedHtml}</code></pre>` +
    `</div>\n`
  );
}

md.renderer.rules.code_block = (tokens, idx) => {
  const token = tokens[idx];
  return renderCodeBox(token.content, "text", "", escapeHtml(token.content));
};

md.renderer.rules.fence = (tokens, idx, _options, env: RenderEnv) => {
  const token = tokens[idx];
  const info = token.info.trim();
  const rawLang = info.split(/\s+/)[0]?.toLowerCase() || "";

  if (rawLang === "mermaid") {
    env.hasMermaid = true;
    return `<div class="mermaid">${escapeHtml(token.content)}</div>\n`;
  }

  const mapped = LANG_ALIASES[rawLang] || rawLang;
  const displayLang = rawLang || "text";
  const highlighted =
    mapped && hljs.getLanguage(mapped)
      ? hljs.highlight(token.content, {
          language: mapped,
          ignoreIllegals: true,
        }).value
      : escapeHtml(token.content);

  return renderCodeBox(token.content, displayLang, mapped, highlighted);
};

const defaultHeadingOpen =
  md.renderer.rules.heading_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.heading_open = (tokens, idx, options, env: RenderEnv, self) => {
  const token = tokens[idx];
  if (token.tag === "h1") {
    token.tag = "h2";
  }
  const tag = token.tag;
  if (tag === "h2" || tag === "h3") {
    const inlineToken = tokens[idx + 1];
    const text = inlineToken?.content ? stripMarkdownToText(inlineToken.content) : "";
    const id = slugifyHeading(text, env.usedIds);
    token.attrSet("id", id);
    env.headings.push({ level: tag === "h2" ? 2 : 3, id, text });
  }
  return defaultHeadingOpen(tokens, idx, options, env, self);
};

const defaultHeadingClose =
  md.renderer.rules.heading_close ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.heading_close = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  if (token.tag === "h1") {
    token.tag = "h2";
  }
  if (token.tag === "h2" || token.tag === "h3") {
    const openToken = tokens[idx - 2];
    const id = openToken?.attrGet("id");
    if (id) {
      return (
        `<a class="heading-anchor" href="#${escapeHtml(id)}" aria-label="锚点">#</a>` +
        defaultHeadingClose(tokens, idx, options, env, self)
      );
    }
  }
  return defaultHeadingClose(tokens, idx, options, env, self);
};

const defaultLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet("href") || "";
  if (/^https?:\/\//i.test(href) && !href.startsWith(SITE_CONFIG.url)) {
    tokens[idx].attrSet("target", "_blank");
    tokens[idx].attrSet("rel", "noopener noreferrer");
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

md.renderer.rules.image = (tokens, idx, _options, env: RenderEnv) => {
  const token = tokens[idx];
  let src = token.attrGet("src") || "";
  const alt = token.content || "";
  let attrs = `alt="${escapeHtml(alt)}" loading="lazy" decoding="async"`;

  const mapped = env.imageMap.get(src) || env.imageMap.get(src.replace(/^\.\//, ""));
  if (mapped) {
    src = mapped.outRel;
    if (mapped.size) {
      attrs += ` width="${mapped.size.width}" height="${mapped.size.height}"`;
    }
  }

  return `<figure class="prose-figure"><img src="${escapeHtml(src)}" ${attrs}>${alt && alt !== "Untitled" && !alt.startsWith("Screenshot") ? `<figcaption>${escapeHtml(alt)}</figcaption>` : ""}</figure>`;
};

const defaultTableOpen =
  md.renderer.rules.table_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
const defaultTableClose =
  md.renderer.rules.table_close ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
  `<div class="table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`;
md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
  `${defaultTableClose(tokens, idx, options, env, self)}</div>`;

export function renderMarkdown(
  rawBody: string,
  imageMap: Map<string, { outRel: string; size?: ImageSize }>,
  descriptionFallback: string
): RenderMarkdownResult {
  const { processed, placeholders, hasMath } = processMathOutsideCode(rawBody);
  const env: RenderEnv = {
    headings: [],
    usedIds: new Map<string, number>(),
    imageMap,
    hasMermaid: false,
  };

  let html = md.render(processed, env);

  html = html.replace(/<p>@@MATH_BLOCK_(\d+)@@<\/p>/g, (_m, i: string) => placeholders[Number(i)]);
  html = html.replace(/@@MATH_BLOCK_(\d+)@@/g, (_m, i: string) => placeholders[Number(i)]);
  html = html.replace(/@@MATH_INLINE_(\d+)@@/g, (_m, i: string) => placeholders[Number(i)]);

  const moreMatch = rawBody.split(/<!--\s*more\s*-->/i);
  let excerptText = descriptionFallback;
  if (moreMatch.length > 1) {
    const lead = stripMarkdownToText(moreMatch[0]);
    if (lead.length >= 20) {
      excerptText = lead.length > 160 ? lead.slice(0, 157).trim() + "..." : lead;
    }
  }
  const excerptHtml = `<p>${escapeHtml(excerptText)}</p>`;

  return {
    html,
    excerptHtml,
    excerptText,
    headings: env.headings,
    hasMath,
    hasMermaid: env.hasMermaid,
  };
}
