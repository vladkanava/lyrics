import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Вписує в sw.js перелік файлів збірки, щоб застосунок відкривався офлайн. */
function precache(): Plugin {
  let out = 'dist';
  return {
    name: 'precache',
    apply: 'build',
    configResolved: (c) => void (out = c.build.outDir),
    closeBundle() {
      const walk = (d: string): string[] =>
        readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
      const files = walk(out).map((f) => relative(out, f).replaceAll('\\', '/')).filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
      const sw = join(out, 'sw.js');
      writeFileSync(
        sw,
        readFileSync(sw, 'utf8').replace('__VERSION__', `${stamp}-${hash.digest('hex').slice(0, 10)}`).replace('__FILES__', JSON.stringify(files)),
      );
    },
  };
}

export default defineConfig({
  base: '/lyrics/',
  plugins: [precache()],
  build: { target: ['es2022', 'safari17.4', 'chrome116'], sourcemap: false,
    // Читання тегів — одним файлом: менше запитів під час встановлення офлайн-копії.
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules') ? 'tags' : /^\0/.test(id) ? 'base' : undefined) } },
  },
});
