import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Reuse visited pages for 5 minutes instead of refetching on every tab switch.
    // Data changes made in the app discard the cache at once (ClientCacheSync).
    staleTimes: {
      dynamic: 300,
      static: 300,
    },
  },
  images: {
    remotePatterns: [
      {
        // Google profile pictures
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        // Supabase Storage
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
};

export default nextConfig;
