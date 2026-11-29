import type { LoaderFunctionArgs } from 'react-router';
import { CANONICAL_ORIGIN } from '../../../../packages/marketing/site-origin';
import { runtimeContext } from '../../../../packages/database/context';
export function loader({ request, context }: LoaderFunctionArgs) {
  const env = context.get(runtimeContext).env as Record<string, string>;
  return new Response(
    env.INDEXING_ENABLED==='true' && env.APP_ENV === 'production' && new URL(request.url).origin === CANONICAL_ORIGIN
      ? 'User-agent: *\nAllow: /\nSitemap: '+CANONICAL_ORIGIN+'/sitemap.xml\n'
      : 'User-agent: *\nDisallow: /\n',
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
}