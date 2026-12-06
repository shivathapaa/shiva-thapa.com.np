import type { APIRoute } from 'astro';
import { feedItems } from '../lib/feed-items.ts';
import { rssFeed } from '../lib/feeds.ts';

export const GET: APIRoute = async () => new Response(rssFeed(await feedItems()));
