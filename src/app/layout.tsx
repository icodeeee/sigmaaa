import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SigmaProvider } from '@/hooks/useSigma';

function siteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return 'http://localhost:3000';
}

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: 'SIGMA — Remember less. Do more.',
    template: '%s · SIGMA',
  },
  description:
    'Company tasks, clear ownership and timely reminders. Assign work, follow progress and stay accountable.',
  applicationName: 'SIGMA',
  manifest: '/manifest.webmanifest',
  category: 'productivity',
  keywords: [
    'task reminders',
    'to do list',
    'productivity',
    'motivation',
    'PWA',
    'reminders',
  ],
  authors: [{ name: 'SIGMA' }],
  creator: 'SIGMA',
  icons: {
    icon: [
      { url: '/icons/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [
      {
        url: '/icons/apple-touch-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
    shortcut: ['/icons/favicon-32.png'],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SIGMA',
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: '/',
    siteName: 'SIGMA',
    title: 'SIGMA — Remember less. Do more.',
    description:
      'A quiet task reminder and motivation app. Capture in seconds. Keep the promise.',
    images: [
      {
        url: '/og.png',
        width: 1200,
        height: 630,
        alt: 'SIGMA — Remember less. Do more.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SIGMA — Remember less. Do more.',
    description:
      'A quiet task reminder and motivation app. Capture in seconds. Keep the promise.',
    images: ['/og.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
    },
  },
  other: {
    'mobile-web-app-capable': 'yes',
    'format-detection': 'telephone=no',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F6F3' },
    { media: '(prefers-color-scheme: dark)', color: '#0B0B0C' },
  ],
};

const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('sigma-theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

const SPLASH_SCREENS = [
  ['/splash/splash-1170x2532.png', '390px', '844px'],
  ['/splash/splash-1125x2436.png', '375px', '812px'],
  ['/splash/splash-1179x2556.png', '393px', '852px'],
  ['/splash/splash-1284x2778.png', '428px', '926px'],
  ['/splash/splash-1290x2796.png', '430px', '932px'],
  ['/splash/splash-1320x2868.png', '440px', '956px'],
];

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {SPLASH_SCREENS.map(([href, width, height]) => (
          <link
            key={href}
            rel="apple-touch-startup-image"
            href={href}
            media={`(device-width: ${width}) and (device-height: ${height}) and (-webkit-device-pixel-ratio: 3)`}
          />
        ))}
      </head>
      <body>
        <SigmaProvider>{children}</SigmaProvider>
      </body>
    </html>
  );
}
