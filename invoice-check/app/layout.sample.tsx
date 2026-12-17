// サンプル版の layout。app/layout.tsx に、/api/* をブラウザ内で答える SampleInstall を足したもの
import { AppShell } from '@/components/app-shell';
import { QueryProvider } from '@/components/query-provider';
import { SampleInstall } from '@/components/sample-install';
import { ThemeProvider } from '@/components/theme-provider';
import { APP_TITLE, DEFAULT_THEME, LOGO_SRC } from '@/lib/constants';
import '@fontsource-variable/noto-sans-jp';
import '@fontsource/shippori-mincho/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import type { Metadata } from 'next';
import type React from 'react';
import './globals.css';

const THEME_SCRIPT = `try{var t=localStorage.getItem("theme")||${JSON.stringify(DEFAULT_THEME)};if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export const metadata: Metadata = {
  title: `${APP_TITLE}（サンプル版）`,
  description: '届いた請求書と契約書を AI_EXTRACT で読み取り、発注・検収・取引先マスタ・契約と照合して、例外だけを人が見る買掛金の業務アプリの例（合成データ・ブラウザだけで動くサンプル版）',
  icons: { icon: LOGO_SRC },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <SampleInstall />
        <ThemeProvider>
          <QueryProvider>
            <AppShell>{children}</AppShell>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
