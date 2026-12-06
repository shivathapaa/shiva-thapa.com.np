import type { APIRoute } from 'astro';
import { humansTxt } from '../lib/root-files.ts';
import { person } from '../lib/site-content.ts';

export const GET: APIRoute = async () => new Response(humansTxt(await person()));
