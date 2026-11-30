import { compile } from 'tailwindcss';
import fs from 'fs';
import path from 'path';

async function build() {
  const css = fs.readFileSync('src/index.css', 'utf-8');
  
  const compiler = await compile(css, {
    base: process.cwd(),
    loadStylesheet: async (id, base) => {
      try {
        if (id === 'tailwindcss' || id === 'tailwindcss/index.css') {
          const file = path.resolve('node_modules/.pnpm/tailwindcss@4.3.5/node_modules/tailwindcss/index.css');
          return { content: fs.readFileSync(file, 'utf-8'), base: path.dirname(file) };
        }
        if (id === 'tailwindcss/theme.css') {
          const file = path.resolve('node_modules/.pnpm/tailwindcss@4.3.5/node_modules/tailwindcss/theme.css');
          return { content: fs.readFileSync(file, 'utf-8'), base: path.dirname(file) };
        }
        if (id === 'tailwindcss/preflight.css') {
          const file = path.resolve('node_modules/.pnpm/tailwindcss@4.3.5/node_modules/tailwindcss/preflight.css');
          return { content: fs.readFileSync(file, 'utf-8'), base: path.dirname(file) };
        }
        if (id === 'tailwindcss/utilities.css') {
          const file = path.resolve('node_modules/.pnpm/tailwindcss@4.3.5/node_modules/tailwindcss/utilities.css');
          return { content: fs.readFileSync(file, 'utf-8'), base: path.dirname(file) };
        }
        if (id === 'tw-animate-css') {
          const file = path.resolve('node_modules/tw-animate-css/dist/tw-animate.css');
          return { content: fs.readFileSync(file, 'utf-8'), base: path.dirname(file) };
        }
        const resolved = id.startsWith('.') ? path.resolve(base, id) : path.resolve('node_modules', id);
        if (fs.existsSync(resolved)) {
          return { content: fs.readFileSync(resolved, 'utf-8'), base: path.dirname(resolved) };
        }
        console.warn('Unhandled stylesheet:', id, 'from', base);
        return { content: '', base };
      } catch (e) {
        console.error('Failed to load stylesheet:', id, e);
        return { content: '', base };
      }
    },
    loadModule: async (id, base) => {
      try {
        const resolved = id.startsWith('.') ? path.resolve(base, id) : import.meta.resolve(id);
        const mod = await import(resolved);
        return { module: mod.default || mod };
      } catch (e) {
        console.error('Failed to load module:', id, e.message);
        return {};
      }
    }
  });

  const glob = (dir) => {
    let files = [];
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory() && f.name !== 'node_modules' && f.name !== '.git' && f.name !== 'dist') {
        files = files.concat(glob(p));
      } else if (f.isFile() && /\.(tsx?|html)$/.test(f.name)) {
        files.push(p);
      }
    }
    return files;
  };

  const files = glob('src').concat(['index.html']);
  const words = new Set();
  const wordRegex = /[a-zA-Z0-9_\-\/\[\]\:\#\%\.\>\<\@]+/g;
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf-8');
    const matches = content.match(wordRegex) || [];
    for (const m of matches) words.add(m);
  }

  console.log(`Scanning ${files.length} files, found ${words.size} candidate words...`);
  const out = compiler.build(Array.from(words));
  console.log('Generated CSS size:', out.length);
  console.log('Has .flex:', out.includes('.flex'));
  console.log('Has .w-full:', out.includes('.w-full'));
  console.log('Has .grid:', out.includes('.grid'));
  fs.writeFileSync('src/tailwind-built.css', out);
  console.log('Successfully written to src/tailwind-built.css!');
}

build().catch(console.error);
