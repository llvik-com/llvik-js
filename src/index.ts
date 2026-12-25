import createClient, { type Client, type ClientOptions } from 'openapi-fetch'
import { downloads, routes, uploads } from './media.js'
import type { operations, paths } from './schema.js'

export type { components, operations, paths, webhooks } from './schema.js'
export type LlvikOperation = keyof typeof routes
export type LlvikRawOptions<O extends LlvikOperation> = Pick<
  operations[O]['parameters'],
  'path'
> & {
  query?: string | URLSearchParams
  headers?: HeadersInit
  signal?: AbortSignal
} & ({ json?: unknown; body?: never } | { body?: BodyInit; json?: never })

export type LlvikApiClient = Client<paths> & {
  /** Invoke an OpenAPI operation by ID and read the unconsumed response. */
  requestRaw<O extends LlvikOperation>(
    operation: O,
    options: LlvikRawOptions<NoInfer<O>>,
  ): Promise<Response>
}

export type LlvikApiClientOptions = {
  /** HTTPS origin for the organization, e.g. https://llvik.com. */
  baseUrl: string
  /** Optional transport for instrumentation or tests. */
  fetch?: ClientOptions['fetch']
} & (
  | { token: string; auth?: never }
  | {
      token?: never
      auth: { type: 'token'; token: string } | { type: 'session' }
    }
)

/** Check a dynamic catalog entry before dispatching it through requestRaw. */
export function isLlvikOperation(
  name: string,
  method: string,
  path: string,
): name is LlvikOperation {
  if (!Object.hasOwn(routes, name)) return false
  const [verb, template] = routes[name as LlvikOperation]
  return verb === method && template === path
}

function checkResponse(response: Response) {
  if (
    response.type === 'opaqueredirect' ||
    response.redirected ||
    (response.status >= 300 && response.status < 400)
  )
    throw new Error('Unexpected redirect from Llvik API')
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
      if (downloads.includes(verb + ' ' + args[pathIndex])) {
        const init = args[pathIndex + 1]
        args[pathIndex + 1] = { ...init, parseAs: init?.parseAs ?? 'blob' }
      }
      return Reflect.apply(target, receiver, args)
    },
  })
}

export function createLlvikApiClient(
  options: LlvikApiClientOptions,
): LlvikApiClient {
  const { auth, fetch } = options
  const origin = apiOrigin(options.baseUrl)
  if (
    auth !== undefined &&
    (options.token !== undefined ||
      (auth?.type !== 'token' && auth?.type !== 'session'))
  )
    throw new TypeError('Choose exactly one authentication mode')
  const session = auth?.type === 'session'
  const token = auth?.type === 'token' ? auth.token : options.token
  if (session) {
    if (origin !== globalThis.location?.origin || 'token' in auth)
      throw new TypeError(
        'Session authentication requires the current browser origin and no token',
      )
  } else if (typeof token !== 'string' || !/^[!-~]+$/.test(token)) {
    throw new TypeError('Expected a non-empty service token without whitespace')
  }
  const credentials = session ? 'same-origin' : 'omit'
  const defaults = {
    redirect: 'manual',
    credentials,
    cache: 'no-store',
    ...(session && { mode: 'same-origin' }),
  } as const satisfies RequestInit

  function authorize(headers: Headers, method: string, schemaPath: string) {
    if (headers.has('Cookie'))
      throw new TypeError('Do not supply cookies explicitly')
    if (session) {
      if (
        headers.has('Authorization') ||
        !schemaPath.startsWith('/v1/organizations/')
      )
        throw new TypeError(
          'A browser session can only access organization operations without a token',
        )
    } else {
      headers.set('Authorization', 'Bearer ' + token)
    }
    const media = uploads[method + ' ' + schemaPath]
    if (media) headers.set('Content-Type', media)
  }

  const client = createClient<paths>({
    ...defaults,
    baseUrl: origin,
    fetch,
    bodySerializer(body: unknown) {
      if (
        body instanceof Blob ||
        body instanceof ArrayBuffer ||
        body instanceof Uint8Array
      )
        return body
      return JSON.stringify(body)
    },
  })

  client.use({
    onRequest({ request, schemaPath }) {
      const url = new URL(request.url)
      if (
        url.origin !== origin ||
        !url.pathname.startsWith(session ? '/v1/organizations/' : '/v1/') ||
        request.redirect === 'follow' ||
        request.credentials !== credentials ||
        (session && request.mode !== 'same-origin')
      )
        throw new TypeError(
          'Request must stay on the configured API origin with the selected authentication mode and no redirects',
        )
      authorize(request.headers, request.method, schemaPath)
    },
    onResponse({ response }) {
      checkResponse(response)
    },
  })
  client.GET = withDownloads(client.GET, 0)
  client.request = withDownloads(client.request, 1)

  async function requestRaw<O extends LlvikOperation>(
    operation: O,
    init: LlvikRawOptions<NoInfer<O>>,
  ): Promise<Response> {
    if (!Object.hasOwn(routes, operation))
      throw new TypeError('Unknown Llvik operation')
    const [method, template] = routes[operation]
    const path: Record<string, string> = init.path ?? {}
    const pathname = template.replace(/\{(\w+)\}/g, (_, key: string) => {
      const value = path[key]
      if (
        !Object.hasOwn(path, key) ||
        typeof value !== 'string' ||
        !value ||
        value === '.' ||
        value === '..' ||
        /[\\/]/.test(value)
      )
        throw new TypeError('Invalid path parameter: ' + key)
      return encodeURIComponent(value)
    })
    const query = new URLSearchParams(init.query).toString()
    const target = pathname + (query ? '?' + query : '')
    const headers = new Headers(init.headers)
    let body = init.body
    if (init.json !== undefined) {
      if (body !== undefined) throw new TypeError('Provide either json or body')
      headers.set('Content-Type', 'application/json')
      body = JSON.stringify(init.json)
    }
    authorize(headers, method, template)
    const request = { ...defaults, method, headers, body, signal: init.signal }
    const response = fetch
      ? await fetch(new Request(origin + target, request))
      : await globalThis.fetch(session ? target : origin + target, request)
    checkResponse(response)
    return response
  }

  return Object.assign(client, { requestRaw })
}
