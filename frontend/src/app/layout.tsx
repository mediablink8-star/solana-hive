import type { Metadata } from 'next';
import { Inter, Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Solana Hive | Paper Trading Workspace',
  description: 'Solana market monitoring, agent analysis, and simulated paper trading.',
  keywords: ['solana', 'trading', 'AI', 'bot', 'paper trading', 'defi'],
  manifest: '/manifest.json',
  applicationName: 'Solana Hive',
  appleWebApp: { capable: true, title: 'Solana Hive', statusBarStyle: 'black-translucent' },
  icons: { icon: [{ url: '/icons/hive-192.svg', type: 'image/svg+xml' }], apple: [{ url: '/icons/hive-192.svg', type: 'image/svg+xml' }] },
  authors: [{ name: 'SOLANA HIVE' }],
  openGraph: {
    title: 'Solana Hive | Paper Trading Workspace',
    description: 'Solana market monitoring and simulated paper trading.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} dark`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <meta name="config:api" content="__API_BASE_URL__" />
        <meta name="config:ws" content="__WS_BASE_URL__" />
        <meta name="theme-color" content="#10091f" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className="min-h-screen bg-hive-bg text-hive-text antialiased">
        {children}
      </body>
    </html>
  );
}
