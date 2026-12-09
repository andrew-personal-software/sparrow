'use client'

import { resetDemo } from '@/client/demo'
import { DEMO } from '@/client/env'

export function DemoBar() {
  if (!DEMO) return null
  return (
    <div className="flex items-center justify-center gap-3 bg-amber-50 px-4 py-1 text-xs text-amber-900">
      <span>Demo: changes are saved in this browser only.</span>
      <button
        onClick={() => {
          resetDemo()
          indexedDB.deleteDatabase('keyval-store')
          window.location.reload()
        }}
        className="underline hover:text-amber-700"
      >
        Reset
      </button>
    </div>
  )
}
