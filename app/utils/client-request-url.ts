export const getClientRequestUrl = (path: string | URL) => {
  if (path instanceof URL) {
    return path
  }

  const origin = typeof window === 'undefined'
    ? 'http://localhost'
    : window.location.origin

  return new URL(path, origin)
}
