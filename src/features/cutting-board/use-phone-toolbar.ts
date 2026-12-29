import { useSyncExternalStore } from 'react'

const QUERY = '(pointer: coarse) and (max-width: 40rem)'

function getMediaQuery(): MediaQueryList | null {
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? null : window.matchMedia(QUERY)
}

function subscribe(callback: () => void): () => void {
  const media = getMediaQuery()
  if (!media) return () => {}
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getSnapshot(): boolean {
  return getMediaQuery()?.matches ?? false
}

export function usePhoneToolbar(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
