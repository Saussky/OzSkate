import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'OzSkate Tracker',
    short_name: 'Skate Tracker',
    description: 'Private skateboarding attempt tracker',
    start_url: '/skate',
    scope: '/skate',
    display: 'standalone',
    background_color: '#f3f4f6',
    theme_color: '#ffffff',
    icons: [
      {
        src: '/skate-icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/skate-icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
