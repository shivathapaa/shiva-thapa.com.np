import { describe, expect, it } from 'vitest';
import type { Person } from '../../src/content/schemas.ts';
import { humansTxt, robotsTxt, securityTxt } from '../../src/lib/root-files.ts';
import { sitemapIndexXml, sitemapXml } from '../../src/lib/sitemap.ts';

describe('robots.txt', () => {
  it('lets every crawler in and points to the sitemap index', () => {
    expect(robotsTxt()).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://shiva-thapa.com.np/sitemap-index.xml\n',
    );
  });
});

describe('security.txt', () => {
  it('expires 180 days after the day of the build, and says where it lives', () => {
    const text = securityTxt('hello@example.com', new Date('2026-12-05T21:00:00Z'));
    expect(text).toContain('Contact: mailto:hello@example.com\n');
    expect(text).toContain('Expires: 2027-06-03T00:00:00.000Z\n');
    expect(text).toContain('Canonical: https://shiva-thapa.com.np/.well-known/security.txt\n');
  });
});

describe('humans.txt', () => {
  it('names the person and links the colophon, with no address to harvest', () => {
    const text = humansTxt({
      name: 'Shiva Thapa',
      locality: 'Kathmandu',
      country: 'Nepal',
      email: 'hello@example.com',
    } as Person);
    expect(text).toContain('From: Kathmandu, Nepal');
    expect(text).toContain('Colophon: https://shiva-thapa.com.np/colophon');
    expect(text).not.toContain('@');
  });
});

describe('sitemap', () => {
  it('lists the URLs given, escaped, and the index points to it', () => {
    expect(sitemapXml(['https://shiva-thapa.com.np', 'https://shiva-thapa.com.np/a&b'])).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://shiva-thapa.com.np</loc></url>\n  <url><loc>https://shiva-thapa.com.np/a&amp;b</loc></url>\n</urlset>\n',
    );
    expect(sitemapIndexXml()).toContain(
      '<sitemap><loc>https://shiva-thapa.com.np/sitemap.xml</loc></sitemap>',
    );
  });
});
