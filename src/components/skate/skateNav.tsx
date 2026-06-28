'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/skate', label: 'Log' },
  { href: '/skate/stats', label: 'Stats' },
  { href: '/skate/history', label: 'History' },
];

export default function SkateNav() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1" aria-label="Skate tracker">
      {links.map((link) => {
        const active =
          link.href === '/skate'
            ? pathname === link.href
            : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded border px-2.5 py-1.5 text-sm transition ${
              active
                ? 'border-gray-800 bg-gray-900 text-white'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
