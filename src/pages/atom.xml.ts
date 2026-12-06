import type { APIRoute } from 'astro';
import { BUILD_TIME } from '../lib/build-info.ts';
import { feedItems } from '../lib/feed-items.ts';
import { atomFeed } from '../lib/feeds.ts';

export const GET: APIRoute = async () => new Response(atomFeed(await feedItems(), BUILD_TIME));
