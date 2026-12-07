export interface Heading {
  level: 2 | 3;
  id: string;
  text: string;
}

export interface PostMeta {
  slug: string;
  title: string;
  date: string;
  updated: string;
  category: string;
  tags: string[];
  issue?: number;
  description: string;
  draft?: boolean;
}

export interface Post extends PostMeta {
  url: string;
  canonicalUrl: string;
  markdownUrl: string;
  rawBody: string;
  html: string;
  excerptHtml: string;
  excerptText: string;
  headings: Heading[];
  readingMinutes: number;
  wordCount: number;
  hasMath: boolean;
  hasMermaid: boolean;
}

export interface StaticPage {
  slug: string;
  title: string;
  description: string;
  url: string;
  canonicalUrl: string;
  html: string;
  headings: Heading[];
  hasMath: boolean;
}

export interface ImageSize {
  width: number;
  height: number;
}

export interface BuildAssets {
  cssPath: string;
  jsPath: string;
  imageMap: Map<string, { outRel: string; size?: ImageSize }>;
}
