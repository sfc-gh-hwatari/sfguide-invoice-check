// True in the static GitHub Pages build (`npm run build:try`). That build has no server:
// every /api/* call is answered in the browser from recorded Live responses (lib/sample).
export const SAMPLE_MODE = process.env.NEXT_PUBLIC_SAMPLE_MODE === '1';
// Prefix for files in public/ (the sample build is served under /<repo>/try).
export const BASE_PATH = SAMPLE_MODE ? '/sfguide-invoice-check/try' : '';
export const asset = (p: string) => BASE_PATH + p;
export const PACK_PAGE = 'https://sfc-gh-hwatari.github.io/sfguide-invoice-check/';
