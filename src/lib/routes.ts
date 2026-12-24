import data from '../../site/routes.json';

export interface SiteRoute {
  id: string;
  slug: string;
  type: string;
  schemaType: string;
  status?: string;
  title: string;
  description: string;
  h1: string;
  priority?: number;
  changefreq?: string;
  internalLinks?: string[];
}

export interface SiteMeta {
  domain: string;
  baseUrl: string;
  defaultLocale: string;
  brand: string;
}

export const site = data.site as SiteMeta;
export const routes = data.routes as SiteRoute[];

/** Look a route up by id — throws at build time rather than shipping a broken page. */
export function getRoute(id: string): SiteRoute {
  const route = routes.find((r) => r.id === id);
  if (!route) {
    throw new Error(`site/routes.json has no route with id "${id}"`);
  }
  return route;
}

/** Resolve internal links declared in routes.json for a given route id. */
export function getInternalLinks(id: string): SiteRoute[] {
  const route = getRoute(id);
  return (route.internalLinks ?? []).map((slug) => {
    const match = routes.find((r) => r.slug === slug);
    if (!match) {
      throw new Error(`site/routes.json: route "${id}" links to unknown slug "${slug}"`);
    }
    return match;
  });
}
