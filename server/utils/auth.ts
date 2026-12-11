import { useRuntimeConfig } from 'nitropack/runtime'
import { auditScope } from '@gcs-ssc-portal-portail/audit/kysely'
import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { kyselyAdapter } from '@better-auth/kysely-adapter'
import { useDb } from './db'

const localIpPattern = /^(10(?:\.\d{1,3}){3}|127(?:\.\d{1,3}){3}|169\.254(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2})$/
type RuntimeConfig = ReturnType<typeof useRuntimeConfig>
type ConfiguredAuthOrigin = { origin: string, port: string, protocol: string }
type RequestOrigin = { hostname: string, origin: string, port: string, protocol: string }

interface ResolvedAuthRuntimeConfig {
  authCookieCacheVersion: string
  authSecret: string | undefined
  authTrustedOrigins: string | undefined
  authUrl: string | undefined
  githubClientId: string
  githubClientSecret: string
}

const resolveRailwayAuthUrl = (hostname: string | undefined): string | undefined => {
  if (hostname === undefined || hostname.trim().length === 0) {
    return undefined
  }

  const configuredHostname = hostname.trim()
  return configuredHostname.includes('://')
    ? configuredHostname
    : `https://${configuredHostname}`
}

const resolveConfiguredValue = (
  environmentValue: string | undefined,
  runtimeValue: string | undefined
): string | undefined => {
  if (environmentValue !== undefined && environmentValue.trim().length > 0) {
    return environmentValue.trim()
  }
  if (runtimeValue !== undefined && runtimeValue.trim().length > 0) {
    return runtimeValue.trim()
  }
  return undefined
}

const resolveCookieCacheVersion = (
  environmentValue: string | undefined,
  runtimeValue: string | undefined
): string => {
  const configuredVersion = resolveConfiguredValue(environmentValue, runtimeValue)
  if (configuredVersion !== undefined) {
    return configuredVersion
  }
  return '1'
}

export const resolveAuthRuntimeConfig = (
  runtimeConfig: RuntimeConfig,
  env: NodeJS.ProcessEnv = process.env
): ResolvedAuthRuntimeConfig => {
  const railwayAuthUrl = resolveRailwayAuthUrl(env.RAILWAY_PUBLIC_DOMAIN)

  return {
    authCookieCacheVersion: resolveCookieCacheVersion(
      env.BETTER_AUTH_COOKIE_VERSION,
      runtimeConfig.authCookieCacheVersion
    ),
    authSecret: resolveConfiguredValue(env.BETTER_AUTH_SECRET, runtimeConfig.authSecret),
    authTrustedOrigins: resolveConfiguredValue(
      env.BETTER_AUTH_TRUSTED_ORIGINS,
      runtimeConfig.authTrustedOrigins
    ),
    authUrl: resolveConfiguredValue(
      env.BETTER_AUTH_URL,
      resolveConfiguredValue(runtimeConfig.authUrl, railwayAuthUrl)
    ),
    githubClientId: runtimeConfig.githubClientId,
    githubClientSecret: runtimeConfig.githubClientSecret
  }
}

const normalizeOrigin = (value: string | undefined): string[] => {
  if (!value) {
    return []
  }

  const trimmedValue = value.trim()

  if (trimmedValue.length === 0) {
    return []
  }

  try {
    const url = new URL(trimmedValue)
    return [url.origin]
  } catch {
    return [trimmedValue]
  }
}

const isLocalDevelopmentHostname = (hostname: string): boolean => {
  const normalizedHostname = hostname.trim().toLowerCase()

  return normalizedHostname === 'localhost'
    || normalizedHostname === '0.0.0.0'
    || normalizedHostname === '::1'
    || normalizedHostname === '[::1]'
    || localIpPattern.test(normalizedHostname)
}

const resolveConfiguredAuthOrigin = (
  runtimeConfig: ResolvedAuthRuntimeConfig
): ConfiguredAuthOrigin | null => {
  if (!runtimeConfig.authUrl) {
    return null
  }

  try {
    const url = new URL(runtimeConfig.authUrl)

    return {
      origin: url.origin,
      port: url.port || (url.protocol === 'https:' ? '443' : '80'),
      protocol: url.protocol
    }
  } catch {
    return null
  }
}

const parseRequestOrigin = (requestOrigin: string): RequestOrigin | null => {
  try {
    const url = new URL(requestOrigin)

    return {
      hostname: url.hostname,
      origin: url.origin,
      port: url.port || (url.protocol === 'https:' ? '443' : '80'),
      protocol: url.protocol
    }
  } catch {
    return null
  }
}

const isMatchingLocalDevelopmentOrigin = (
  requestOrigin: RequestOrigin,
  configuredAuthOrigin: ConfiguredAuthOrigin
): boolean => (
  requestOrigin.protocol === configuredAuthOrigin.protocol
  && requestOrigin.port === configuredAuthOrigin.port
  && isLocalDevelopmentHostname(requestOrigin.hostname)
)

const resolveTrustedOrigins = (
  runtimeConfig: ResolvedAuthRuntimeConfig
): string[] | undefined => {
  const trustedOriginValues = [
    runtimeConfig.authUrl,
    ...(runtimeConfig.authTrustedOrigins?.split(',') ?? [])
  ]

  const trustedOrigins = Array.from(new Set(
    trustedOriginValues.flatMap(normalizeOrigin)
  ))

  return trustedOrigins.length > 0 ? trustedOrigins : undefined
}

const resolveTrustedOriginsForRequest = async (
  runtimeConfig: ResolvedAuthRuntimeConfig,
  request?: Request
): Promise<string[]> => {
  const trustedOrigins = resolveTrustedOrigins(runtimeConfig) ?? []

  if (process.env.NODE_ENV === 'production' || !request) {
    return trustedOrigins
  }

  const requestOrigin = request.headers.get('origin')
  if (!requestOrigin) {
    return trustedOrigins
  }

  const requestUrl = parseRequestOrigin(requestOrigin)
  if (!requestUrl) {
    return trustedOrigins
  }

  const configuredAuthOrigin = resolveConfiguredAuthOrigin(runtimeConfig)
  const isLocalOrigin = configuredAuthOrigin !== null
    && isMatchingLocalDevelopmentOrigin(requestUrl, configuredAuthOrigin)
  const isSameOriginRequest = (requestUrl.protocol === 'http:' || requestUrl.protocol === 'https:')
    && requestOrigin === requestUrl.origin
    && requestUrl.origin === new URL(request.url).origin

  return isLocalOrigin || isSameOriginRequest
    ? Array.from(new Set([...trustedOrigins, requestUrl.origin]))
    : trustedOrigins
}

const createAuthDatabaseAdapter = (db: ReturnType<typeof useDb>): ReturnType<typeof kyselyAdapter> => {
  const factory = kyselyAdapter(db, { type: 'postgres' })
  return options => {
    const adapter = factory(options)
    const create: typeof adapter.create = async input => {
      try {
        if (input.model === 'session' && typeof input.data.userId === 'string') {
          const scope = auditScope.getStore()
          return await auditScope.run({
            ...scope,
            identity: {
              ...scope?.identity,
              actorUserId: scope?.identity?.actorUserId ?? input.data.userId,
              actorKind: 'user',
              requestId: scope?.identity?.requestId ?? null,
              protected: false
            }
          }, async () => await adapter.create(input))
        }
        return await adapter.create(input)
      } catch (error: unknown) {
        if (input.model === 'session' && typeof error === 'object' && error !== null
          && 'code' in error && error.code === '23514'
          && 'constraint' in error && error.constraint === 'session_user_active') {
          throw new APIError('UNAUTHORIZED', {
            code: 'INVALID_EMAIL_OR_PASSWORD',
            message: 'Invalid email or password'
          })
        }
        throw error
      }
    }
    return { ...adapter, create }
  }
}

const createAuth = () => {
  const runtimeConfig = resolveAuthRuntimeConfig(useRuntimeConfig())
  const logger = process.env.BETTER_AUTH_DISABLE_LOGGER === 'true'
    ? { disabled: true as const }
    : undefined
  const socialProviders = runtimeConfig.githubClientId && runtimeConfig.githubClientSecret
    ? {
        github: {
          clientId: runtimeConfig.githubClientId,
          clientSecret: runtimeConfig.githubClientSecret
        }
      }
    : undefined

  if (process.env.NODE_ENV === 'production'
    && runtimeConfig.authSecret === 'dev_only_local_secret_abcdefghijklmnopqrstuvwxyz123456') {
    throw new Error('BETTER_AUTH_SECRET must not use the published development secret')
  }

  return betterAuth({
    database: createAuthDatabaseAdapter(useDb()),
    secret: runtimeConfig.authSecret,
    baseURL: runtimeConfig.authUrl,
    logger,
    trustedOrigins: request => resolveTrustedOriginsForRequest(runtimeConfig, request),
    session: {
      cookieCache: {
        enabled: false
      }
    },
    account: {
      storeStateStrategy: 'database',
      storeAccountCookie: false
    },
    plugins: [{
      id: 'database-owned-oauth-accounts',
      onRequest: async (request, context) => {
        const accountCookieName = context.authCookies.accountData.name
        const headers = new Headers(request.headers)
        const cookies = (headers.get('cookie') ?? '').split(';').filter(cookie => {
          const name = cookie.trim().split('=', 1)[0]
          return name !== accountCookieName && !name?.startsWith(`${accountCookieName}.`)
        })
        headers.set('cookie', cookies.join(';'))
        return { request: new Request(request, { headers }) }
      }
    }],
    emailAndPassword: {
      enabled: true
    },
    socialProviders
  })
}

type AuthInstance = ReturnType<typeof createAuth>

let authInstance: AuthInstance | undefined

const getAuth = (): AuthInstance => {
  if (!authInstance) {
    authInstance = createAuth()
  }

  return authInstance
}

export const auth = new Proxy({} as AuthInstance, {
  get: (_target, property, receiver) => Reflect.get(getAuth(), property, receiver)
})
