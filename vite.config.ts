import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Connect, type ViteDevServer } from "vite";
import { artworkRequestTokenId } from "./src/features/flex-rats/lib/artworkPath";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ARTWORK_DIR =
  "/Volumes/Simon's HD/CURSOR PORJECTS/Blackwater Artwork/Optimised";

/** Production base path. Default `/` for custom domain (blackwater-labs.com). Override for subpath deploys. */
const flexHits = new Map<string, number[]>();

function flexLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (flexHits.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 12) {
    flexHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  flexHits.set(ip, recent);
  return false;
}

function flexArtwork() {
  return {
    name: "flex-artwork",
    configureServer(server: ViteDevServer) {
      const env = loadEnv(server.config.mode, process.cwd(), "");
      const root = resolve(env.RAT_ARTWORK_DIR?.trim() || DEFAULT_ARTWORK_DIR);
      server.middlewares.use((req: Connect.IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
        const pathname = req.url?.split("?")[0] ?? "";
        if (!pathname.startsWith("/artwork/")) {
          next();
          return;
        }
        const tokenId = artworkRequestTokenId(pathname);
        const file = tokenId === null ? "" : resolve(root, `${tokenId}.webp`);
        if (!file || dirname(file) !== root) {
          res.statusCode = 404;
          res.end();
          return;
        }
        stat(file)
          .then((info) => {
            if (!info.isFile()) {
              res.statusCode = 404;
              res.end();
              return;
            }
            res.statusCode = 200;
            res.setHeader("content-type", "image/webp");
            res.setHeader("cache-control", "public, max-age=31536000, immutable");
            res.setHeader("content-length", String(info.size));
            const stream = createReadStream(file);
            stream.on("error", () => {
              if (!res.headersSent) res.statusCode = 404;
              res.end();
            });
            stream.pipe(res);
          })
          .catch(() => {
            res.statusCode = 404;
            res.end();
          });
      });
    },
  };
}

function flexRatsApi() {
  return {
    name: "flex-rats-api",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req: Connect.IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
        const path = req.url?.split("?")[0] ?? "";
        if (path !== "/api/flex-rats") {
          next();
          return;
        }

        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          res.end(JSON.stringify(body));
        };

        if (req.method !== "POST") {
          send(405, { outcome: "error", message: "POST only." });
          return;
        }

        const ip = req.socket.remoteAddress ?? "local";
        if (flexLimited(ip)) {
          send(429, {
            outcome: "error",
            rats: [],
            wallets: [],
            truncated: false,
            message: "Too many searches. Wait a minute and try again.",
          });
          return;
        }

        const chunks: Buffer[] = [];
        let size = 0;
        try {
          for await (const chunk of req) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += buffer.length;
            if (size > 8_000) {
              send(413, { outcome: "error", message: "Request is too large." });
              return;
            }
            chunks.push(buffer);
          }
        } catch {
          send(400, { outcome: "invalid", message: "Enter a valid Ethereum wallet address." });
          return;
        }

        let wallets: string[] = [];
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { wallets?: unknown };
          wallets = Array.isArray(body.wallets)
            ? body.wallets.filter((value): value is string => typeof value === "string")
            : [];
        } catch {
          wallets = [];
        }

        const env = loadEnv(server.config.mode, process.cwd(), "");
        const mod = (await server.ssrLoadModule("/src/features/flex-rats/server/lookup.ts")) as {
          lookupFlexRats: (
            wallets: string[],
            options: { alchemyKey?: string; rpcUrl?: string },
          ) => Promise<{ outcome: string }>;
        };
        const result = await mod.lookupFlexRats(wallets, {
          alchemyKey: env.ALCHEMY_API_KEY || env.VITE_ALCHEMY_API_KEY || "",
          rpcUrl: env.ETHEREUM_RPC_URL || env.VITE_ETHEREUM_RPC_URL || "",
        });
        const status = result.outcome === "invalid" ? 400 : result.outcome === "error" ? 502 : 200;
        send(status, result);
      });
    },
  };
}

const deployBase = process.env.VITE_BASE_PATH
  ? process.env.VITE_BASE_PATH.endsWith("/")
    ? process.env.VITE_BASE_PATH
    : `${process.env.VITE_BASE_PATH}/`
  : "/";

export default defineConfig(({ command }) => ({
  base: command === "build" ? deployBase : "/",
  plugins: [
    react(),
    command === "serve" ? flexRatsApi() : null,
    command === "serve" ? flexArtwork() : null,
    command === "serve" && {
      name: "dev-html-entry",
      configureServer(server: ViteDevServer) {
        server.middlewares.use(
          (req: Connect.IncomingMessage, _res: ServerResponse, next: Connect.NextFunction) => {
          const path = req.url?.split("?")[0] ?? "";
          if (path.startsWith("/api/") || path.startsWith("/artwork/")) {
            next();
            return;
          }
          const isDevModule =
            path.startsWith("/@") ||
            path.startsWith("/node_modules/") ||
            path.startsWith("/src/");
          const isStaticFile = path.includes(".") && !path.endsWith(".html");
          if (!isDevModule && !isStaticFile) {
            req.url = "/index.vite.html";
          }
          next();
        },
        );
      },
    },
  ].filter(Boolean),
  build: {
    rollupOptions: {
      input: resolve(__dirname, "index.vite.html"),
    },
  },
}));
