import type { APIRoute } from 'astro';
import { robotsTxt } from '../lib/root-files.ts';

export const GET: APIRoute = () => new Response(robotsTxt());
