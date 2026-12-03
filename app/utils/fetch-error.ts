export class AppFetchResponseError extends Error {
  readonly data: unknown
  readonly response: Response

  constructor(response: Response, data: unknown) {
    const message = data && typeof data === 'object' && 'data' in data
      ? String(((data as { data?: { message?: unknown } }).data?.message) || response.statusText || `HTTP ${response.status}`)
      : response.statusText || `HTTP ${response.status}`

    super(message)
    this.name = 'FetchResponseError'
    this.data = data
    this.response = response
  }
}

export const throwFetchResponseError = async (response: Response): Promise<never> => {
  let payload: unknown
  try {
    payload = await response.clone().json() as unknown
  } catch {
    payload = undefined
  }

  if (payload !== undefined) {
    throw new AppFetchResponseError(response, payload)
  }

  const textBody = await response.clone().text().catch(() => '')
  const message = textBody.trim().length > 0
    ? textBody
    : response.statusText.length > 0
      ? response.statusText
      : `HTTP ${response.status}`
  throw new Error(message)
}
