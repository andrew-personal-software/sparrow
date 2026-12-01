const HIDDEN_COOKIE = 'sparrow_hidden'
const YEAR_S = 60 * 60 * 24 * 365

/** Project keys toggled off in the top bar, remembered in a cookie. */
export function loadHidden(): string[] {
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${HIDDEN_COOKIE}=`))
    ?.slice(HIDDEN_COOKIE.length + 1)
  return raw ? decodeURIComponent(raw).split(',').filter(Boolean) : []
}

export function saveHidden(hidden: string[]): void {
  document.cookie = `${HIDDEN_COOKIE}=${encodeURIComponent(hidden.join(','))}; path=/; max-age=${YEAR_S}; samesite=lax`
}
