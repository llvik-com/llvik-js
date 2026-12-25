import createClient, { type Client, type ClientOptions } from 'openapi-fetch'
import {
  isBinaryDownload,
  serializeBody,
  uploadMediaType,
} from '@llvik/api-core'
import type { paths } from '@llvik/api-core'

export type { components, operations, paths, webhooks } from '@llvik/api-core'
export type LlvikApiClient = Client<paths>

export interface LlvikApiClientOptions {
  /** HTTPS origin for the organization, e.g. https://llvik.com. */
  baseUrl: string
  /** Service account token without the Bearer prefix. */
  token: string
  /** Optional transport for instrumentation or tests. */
  fetch?: ClientOptions['fetch']
}

function apiOrigin(baseUrl: string) {
  const url = new URL(baseUrl)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new TypeError(
      'Expected an HTTPS API origin without credentials, path, query or fragment',
    )
  return url.origin
}

// Keep openapi-fetch's generic path and response inference for both calling styles.
function withDownloads<T extends Function>(method: T, pathIndex: 0 | 1): T {
  return new Proxy(method, {
    apply(target, receiver, args) {
      const verb = pathIndex === 0 ? 'GET' : String(args[0]).toUpperCase()
      if (isBinaryDownload(verb, args[pathIndex])) {
        const init = args[pathIndex + 1]
        args[pathIndex + 1] = { ...init, parseAs: init?.parseAs ?? 'blob' }
      }
      return Reflect.apply(target, receiver, args)
    },
  })
}

export function createLlvikApiClient({
  baseUrl,
  token,
  fetch,
}: LlvikApiClientOptions): LlvikApiClient {
  const origin = apiOrigin(baseUrl)
  if (typeof token !== 'string' || !/^[!-~]+$/.test(token))
    throw new TypeError('Expected a non-empty service token without whitespace')

  const client = createClient<paths>({
    baseUrl: origin,
    fetch,
    redirect: 'manual',
    credentials: 'omit',
    cache: 'no-store',
    bodySerializer: serializeBody,
  })

  client.use({
    onRequest({ request, schemaPath }) {
      const url = new URL(request.url)
      if (
        url.origin !== origin ||
        !url.pathname.startsWith('/v1/') ||
        request.redirect === 'follow' ||
        request.credentials !== 'omit' ||
        request.headers.has('Cookie')
      )
        throw new TypeError(
          'Request must stay on the configured API origin without cookies or automatic redirects',
        )
      request.headers.set('Authorization', 'Bearer ' + token)
      const media = uploadMediaType(request.method, schemaPath)
      if (media) request.headers.set('Content-Type', media)
    },
    onResponse({ response }) {
      if (
        response.type === 'opaqueredirect' ||
        (response.status >= 300 && response.status < 400)
      )
        throw new Error('Unexpected redirect from Llvik API')
    },
  })
  client.GET = withDownloads(client.GET, 0)
  client.request = withDownloads(client.request, 1)
  return client
}
