import { useEffect, useState } from 'react'
import { DEMO } from './env'

const LATEST = 'https://api.github.com/repos/andrew-personal-software/sparrow/releases/latest'

/** The demo is built without a release tag, so it shows the latest release's version instead. */
export function useLiveVersion(built: string): string {
  const [version, setVersion] = useState(built)
  useEffect(() => {
    if (!DEMO) return
    fetch(LATEST)
      .then((r) => (r.ok ? (r.json() as Promise<{ tag_name?: string }>) : null))
      .then((r) => r?.tag_name && setVersion(r.tag_name.replace(/^v/, '')))
      .catch(() => {})
  }, [])
  return version
}
