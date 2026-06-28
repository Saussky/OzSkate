import type { Metadata, Viewport } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { validateRequest } from '@/lib/cookies';
import { ensureStarterTricks } from '@/lib/skate/data';
import SkateNav from '@/components/skate/skateNav';

export const metadata: Metadata = {
  title: {
    default: 'Skate Tracker',
    template: '%s | OzSkate',
  },
  description: 'Private skateboarding attempt tracker',
  applicationName: 'OzSkate Tracker',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Skate Tracker',
  },
  icons: {
    apple: '/skate-icons/apple-touch-icon.png',
    icon: [
      {
        url: '/skate-icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        url: '/skate-icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default async function SkateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await validateRequest();
  if (!user) redirect('/login?next=/skate');

  await ensureStarterTricks(user.id);

  return (
    <div className="min-h-dvh bg-gray-100 text-gray-950">
      <header className="sticky top-0 z-30 border-b border-gray-300 bg-white/95 px-[max(1rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] shadow-sm backdrop-blur">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between">
          <Link href="/skate" className="flex items-center gap-2 font-semibold">
            <Image
              src="/ozskate_logo.png"
              alt="OzSkate"
              width={72}
              height={36}
              className="h-9 w-[72px] object-cover"
              priority
            />
            <span className="text-sm text-gray-600">Tracker</span>
          </Link>
          <SkateNav />
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-[max(1rem,env(safe-area-inset-left))] pb-[max(2rem,env(safe-area-inset-bottom))] pt-4">
        {children}
      </main>
    </div>
  );
}
