import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";

const DIST_DIR = join(process.cwd(), "dist");
const portArgIdx = Bun.argv.indexOf("--port");
const PORT =
  portArgIdx !== -1 && Bun.argv[portArgIdx + 1]
    ? Number(Bun.argv[portArgIdx + 1])
    : Number(Bun.env.PORT || 4173);

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

async function resolveFile(pathname: string): Promise<string | null> {
  const decoded = decodeURIComponent(pathname).replace(/\.\./g, "");
  const candidates = decoded.endsWith("/")
    ? [join(DIST_DIR, decoded, "index.html")]
    : [join(DIST_DIR, decoded), join(DIST_DIR, decoded, "index.html")];

  for (const candidate of candidates) {
    try {
      const s = await stat(candidate);
      if (s.isFile()) return candidate;
    } catch {}
  }
  return null;
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const filePath = await resolveFile(url.pathname);
    if (!filePath) {
      const notFound = await readFile(join(DIST_DIR, "404.html"));
      return new Response(notFound, {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": String(notFound.byteLength),
        },
      });
    }
    const ext = extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const body = await readFile(filePath);
    return new Response(body, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(body.byteLength),
        "Cache-Control": url.pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      },
    });
  },
});

console.log(`Preview server listening at http://${server.hostname}:${server.port}`);
