// The dev server's data source, set on <html> by the root layout. Unset in production builds.
export function devEnv(): string | undefined {
  return typeof document === 'undefined' ? undefined : document.documentElement.dataset.env
}

// Keeps the browser cache and outbox of the local DB apart from those of prod.
export function storageKey(name: string): string {
  const env = devEnv()
  return env ? `${name}:${env}` : name
}

// Set by the demo build (`NEXT_PUBLIC_DEMO=1`), served at /sparrow with all data in browser storage.
export const DEMO = process.env.NEXT_PUBLIC_DEMO === '1'
export const BASE_PATH = DEMO ? '/sparrow' : ''
