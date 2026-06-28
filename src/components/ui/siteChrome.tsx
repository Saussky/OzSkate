'use client';

import { usePathname } from 'next/navigation';

export default function SiteChrome({
  header,
  footer,
  children,
}: {
  header: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isSkateRoute = pathname === '/skate' || pathname.startsWith('/skate/');

  if (isSkateRoute) return children;

  return (
    <>
      {header}
      {children}
      {footer}
    </>
  );
}
