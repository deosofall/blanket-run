import { useEffect, useState } from 'react';

/** Tiny hash router: #/pickups/abc → { page: 'pickups', param: 'abc' }. Works on any static host. */
export interface Route {
  page: string;
  param?: string;
}

function parse(): Route {
  const [page = '', param] = window.location.hash.replace(/^#\/?/, '').split('/');
  return { page: page || 'home', param: param ? decodeURIComponent(param) : undefined };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string) {
  const target = `#/${path.replace(/^#?\/?/, '')}`;
  if (window.location.hash === target) window.scrollTo({ top: 0, behavior: 'smooth' });
  else window.location.hash = target;
}

export const href = (path: string) => `#/${path}`;
