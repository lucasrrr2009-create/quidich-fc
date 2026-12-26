import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin, type ViteDevServer, type PreviewServer } from 'vite';

const MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Preserves Pillowfort's dual static folder paths (`assets/...` and `public/...`)
 * without triggering Vite's `/public/*` root-remapping warning, and supports
 * HTTP byte-range requests for HTMLAudioElement BGM streaming.
 */
function staticFoldersPlugin(folders: string[]): Plugin {
  let rootDir = process.cwd();
  let outDir = 'dist';

  const attachStaticMiddleware = (server: ViteDevServer | PreviewServer, baseDir: string) => {
    server.middlewares.use((req, res, next) => {
      if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
        next();
        return;
      }
      const cleanUrl = decodeURIComponent(req.url.split('?')[0]);
      const matchedFolder = folders.find(
        (f) => cleanUrl === `/${f}` || cleanUrl.startsWith(`/${f}/`)
      );
      if (!matchedFolder) {
        next();
        return;
      }

      const relPath = cleanUrl.replace(/^\/+/, '');
      const fullPath = path.resolve(baseDir, relPath);
      const allowedRoot = path.resolve(baseDir, matchedFolder);
      if (!fullPath.startsWith(allowedRoot) || !fs.existsSync(fullPath)) {
        next();
        return;
      }

      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) {
        next();
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', 'bytes');

      const range = req.headers.range;
      if (range) {
        const match = /bytes=(\d*)-(\d*)/.exec(range);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
          if (start <= end && end < stat.size) {
            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
            res.setHeader('Content-Length', end - start + 1);
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            fs.createReadStream(fullPath, { start, end }).pipe(res);
            return;
          }
        }
      }

      res.statusCode = 200;
      res.setHeader('Content-Length', stat.size);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
    });
  };

  return {
    name: 'pillowfort-static-folders',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
    },
    configureServer(server) {
      attachStaticMiddleware(server, rootDir);
    },
    configurePreviewServer(server) {
      attachStaticMiddleware(server, path.resolve(rootDir, outDir));
    },
    closeBundle() {
      const targetOut = path.resolve(rootDir, outDir);
      for (const folder of folders) {
        const srcDir = path.resolve(rootDir, folder);
        const destDir = path.resolve(targetOut, folder);
        if (fs.existsSync(srcDir)) {
          fs.cpSync(srcDir, destDir, { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  publicDir: false,
  resolve: {
    preserveSymlinks: true,
  },
  plugins: [staticFoldersPlugin(['assets', 'public'])],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'bundled',
    emptyOutDir: true,
    rollupOptions: {
      // Keep root-relative static font URLs (/assets/fonts/*.ttf) external to CSS bundler
      external: (id) => id.startsWith('/assets/') || id.startsWith('assets/'),
    },
  },
});
