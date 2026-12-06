import type { APIRoute } from 'astro';
import { BUILD_TIME } from '../../lib/build-info.ts';
import { securityTxt } from '../../lib/root-files.ts';
import { person } from '../../lib/site-content.ts';

export const GET: APIRoute = async () =>
  new Response(securityTxt((await person()).email, BUILD_TIME));
