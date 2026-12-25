# Llvik SDK for JavaScript and TypeScript

Use [Llvik](https://llvik.com/) from a TypeScript or JavaScript application. One client covers organization management and service accounts with device-group access. Its types come from the [public OpenAPI contract](./openapi.yaml).

[![SDK checks](https://github.com/llvik-com/llvik-js/actions/workflows/ci.yml/badge.svg)](https://github.com/llvik-com/llvik-js/actions/workflows/ci.yml)

[API reference](https://llvik.com/docs/api/) · [Studio](https://llvik.com/dashboard/) · [npm](https://www.npmjs.com/package/@llvik/llvik-js) · [Changelog](./CHANGELOG.md)

## Install

```sh
npm install @llvik/llvik-js
```

Use Node.js 20 or later with ES modules and the built-in Fetch API. For TypeScript, use `NodeNext` or `Bundler` module resolution and include the DOM types for Fetch.

### Migrating from @llvik/api-client

Replace `@llvik/api-client` with `@llvik/llvik-js` in your dependencies and imports, including the `/openapi.yaml` subpath. The `createLlvikApiClient` factory, options, methods and exported types are unchanged.

## Authentication

For services, use the existing `{ baseUrl, token }` options or `{ baseUrl, auth: { type: 'token', token } }`. A service client always omits cookies. Keep service credentials on your server.

A browser application hosted on the Llvik origin can use the current signed-in session for organization operations. Cross-origin sessions and explicit authorization headers are rejected. A separate website should call its own backend with a server-side integration.

```ts
const api = createLlvikApiClient({
  baseUrl: location.origin,
  auth: { type: 'session' },
})
const response = await api.requestRaw('organizationDevices', {
  path: { organization_id },
  query: new URLSearchParams({ state: 'managed' }),
})
```

Use `GET` and `POST` for typed response data. Use `requestRaw(operationId, options)` to inspect the original response, including non-JSON errors and downloads. It resolves the HTTP method and path from the contract. Pass `json` for JSON or `body` for prepared bytes. The client sets the upload media type and accepts `headers` and an abort `signal`.

## List managed Macs

In Studio, select the organization. Under **Developers → API Keys**, issue a service account with `inventory:read`. Set `LLVIK_API_ORIGIN` to your region's HTTPS origin, such as `https://llvik.com`. Copy the organization ID from **Developers → Documentation**. Supply the token from a server-side secret store. Keep tokens out of browser bundles, source control and log output.

```ts
import { createLlvikApiClient } from '@llvik/llvik-js'

const api = createLlvikApiClient({
  baseUrl: process.env.LLVIK_API_ORIGIN!,
  token: process.env.LLVIK_TOKEN!,
})
const organization_id = process.env.LLVIK_ORGANIZATION_ID!

let cursor: string | undefined
do {
  const { data, response } = await api.GET(
    '/v1/organizations/{organization_id}/devices',
    {
      params: {
        path: { organization_id },
        query: { state: 'managed', cursor },
      },
    },
  )
  if (!data) {
    throw new Error(
      `HTTP ${response.status}, request ${response.headers.get('X-Request-ID')}`,
    )
  }
  for (const mac of data.devices)
    console.log(mac.device_id, mac.enrollment_status)
  cursor = data.next_cursor ?? undefined
} while (cursor)
```

If the key has device-group access, grant `devices:read` and use the group-aware endpoint instead. Its response uses `items`.

```ts
const { data } = await api.GET('/v1/devices', {
  params: { query: { limit: 20, enrollment_status: 'managed' } },
})
console.log(data?.items.length)
```

## Call the API

- Pass the origin without a path or a trailing `/v1`. HTTP is allowed only on loopback for local tests. Service clients send a Bearer token and omit cookies. All clients reject redirects.
- Use `GET`, `POST`, `PUT`, `DELETE` or `request(method, path, options)`. The SDK uses [openapi-fetch](https://openapi-ts.dev/openapi-fetch/) conventions. Supply a custom `fetch` to test or instrument your transport. Use trusted middleware only.
- Organization permissions apply across the organization and require the issuing administrator to retain access. Group-restricted service accounts use the eight group-aware operations. Use the least privilege needed by each integration.
- Inspect `response.status`, `data` and `error` for HTTP results. Transport and parsing failures throw. Use the response header `X-Request-ID` in **Developers → API Logs** to trace a request. The SDK never retries writes automatically.
- A `202` acknowledges submission. Track deployment results and device receipts separately. Preserve the same `Idempotency-Key`, token identity and payload when retrying a deployment.
- For binary uploads, pass a `Blob`, `ArrayBuffer` or `Uint8Array`. The SDK sets the media type for each upload. The APNs artifact endpoint returns a `Blob` by default. Pass `parseAs: 'arrayBuffer'` for raw bytes.

### Read a blueprint list

This call needs `blueprints:manage`. The `list` action reads the organization’s Llvik blueprints.

```ts
const blueprints = await api.POST(
  '/v1/organizations/{organization_id}/blueprints',
  {
    params: { path: { organization_id } },
    body: { source: 'llvik', action: 'list' },
  },
)
```

## Types and contract

```ts
import type {
  LlvikApiClient,
  LlvikApiClientOptions,
  components,
  operations,
  paths,
  webhooks,
} from '@llvik/llvik-js'

type DeviceList =
  operations['organizationDevices']['responses']['2XX']['content']['application/json']
type AlertOpened = webhooks['alert.opened']['post']
```

The package exports the OpenAPI document at `@llvik/llvik-js/openapi.yaml`. Some operations return open-ended objects or vendor-defined data. Validate those fields before using them. Webhook types describe payloads. Verify signatures against the original request bytes before processing events.

## Development

```sh
npm ci
npm test
npm pack --dry-run
```

To update the contract, download the OpenAPI file from the [API reference](https://llvik.com/docs/api/), review its changes, replace `openapi.yaml` and run `npm run generate`. Commit the schema and media mapping together. Tests check generated files, compile consumer examples and exercise every method and path with a local mock transport. They require no credentials or devices.

## Publishing

Pull requests and pushes to `main` run [SDK checks](https://github.com/llvik-com/llvik-js/actions/workflows/ci.yml) across Node.js 20, 22, 24 and 26. To validate a release locally, run `npm ci`, `npm test` and `npm run check:package`. A manual [publish workflow](https://github.com/llvik-com/llvik-js/actions/workflows/publish-npm.yml) run validates the archive without publishing it.

1. Update the changelog and run `npm version patch --no-git-tag-version` or select the appropriate release version. Merge both package files and any SDK changes into `main`.
2. After checks pass, tag the tested commit with the exact stable version, e.g. `vX.Y.Z`, and push that tag.
3. The workflow installs the archive into a fresh project, checks consumer types and runtime behavior, then publishes those same bytes using the `npm` environment and [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/). Only the publish job has OIDC permissions.
4. The verification job installs the public version and compares its integrity with the tested archive. It also checks the OpenAPI export and runs `npm audit signatures`. If a check fails after publishing, check the public registry before retrying. Published versions are immutable.

## License

[MIT](./LICENSE)
