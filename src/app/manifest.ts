import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SIGMA — Remember less. Do more.',
    short_name: 'SIGMA',
    description:
      'Company tasks, clear ownership and timely reminders. Assign work, follow progress and stay accountable.',
    id: '/',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    background_color: '#F6F6F3',
    theme_color: '#F6F6F3',
    categories: ['productivity', 'lifestyle'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-1024.png',
        sizes: '1024x1024',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Add a task',
        short_name: 'Add task',
        description: 'Capture a task in seconds.',
        url: '/?add=1',
        icons: [
          {
            src: '/icons/shortcut-add-96.png',
            sizes: '96x96',
            type: 'image/png',
          },
        ],
      },
      {
        name: 'My tasks',
        short_name: 'Tasks',
        description: 'Jump to My Tasks.',
        url: '/?tab=tasks',
        icons: [
          {
            src: '/icons/shortcut-add-96.png',
            sizes: '96x96',
            type: 'image/png',
          },
        ],
      },
      {
        name: 'Team dashboard',
        short_name: 'Team',
        description: 'View delegated tasks & team.',
        url: '/?tab=team',
        icons: [
          {
            src: '/icons/shortcut-add-96.png',
            sizes: '96x96',
            type: 'image/png',
          },
        ],
      },
    ],
  };
}
