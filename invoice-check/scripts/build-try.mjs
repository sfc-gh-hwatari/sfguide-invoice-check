// Builds the browser-only sample (no Snowflake connection) and places it in ../docs/try for GitHub Pages.
//   npm run build:try
// Preview: node ../tools/serve-pages.mjs ../docs sfguide-invoice-check 4414
//   then open http://localhost:4414/sfguide-invoice-check/try/
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

rmSync('out', { recursive: true, force: true });
execSync('npx next build --webpack', { stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_SAMPLE_MODE: '1' } });
rmSync('../docs/try', { recursive: true, force: true });
mkdirSync('../docs', { recursive: true });
cpSync('out', '../docs/try', { recursive: true });
execSync('node scripts/write-404.mjs ../docs sfguide-invoice-check', { stdio: 'inherit' });
writeFileSync('../docs/.nojekyll', '');
console.log('../docs/try is ready');
