import type { APIRoute } from 'astro';
import { feedItems } from '../lib/feed-items.ts';
import { jsonFeed } from '../lib/feeds.ts';

export const GET: APIRoute = async () => new Response(jsonFeed(await feedItems()));
