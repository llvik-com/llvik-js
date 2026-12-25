import {
  createLlvikApiClient,
  type LlvikApiClient,
  type paths,
  type operations,
  type components,
  type webhooks,
} from '@llvik/llvik-js'

declare const token: string
declare const organization_id: string
declare const request_id: string
const api: LlvikApiClient = createLlvikApiClient({
  baseUrl: 'https://llvik.com',
  token,
})
const params = { path: { organization_id } }
const devices = await api.GET('/v1/organizations/{organization_id}/devices', {
  params,
})
const serial: string | undefined = devices.data?.devices[0]?.serial_number
const query = await api.GET('/v1/devices', { params: { query: { limit: 2 } } })
const cursor: string | null | undefined = query.data?.next_cursor
const logs = await api.GET('/v1/organizations/{organization_id}/api-logs', {
  params,
})
const requestId: string | undefined = logs.data?.items[0]?.request_id
const ack = await api.POST('/v1/deployments', {
  params: { header: { 'Idempotency-Key': request_id } },
  body: { version_id: request_id, target: { device_ids: [request_id] } },
})
const deployment: string | undefined = ack.data?.deployment_id
const kind: keyof webhooks = 'alert.opened'
const operation: keyof operations = 'manageBlueprints'
const path: keyof paths = '/v1/devices'
type Schemas = components['schemas']
const apns = { path: { organization_id, request_id } }
await api.POST('/v1/organizations/{organization_id}/apple/apns/{request_id}', {
  params: apns,
  body: new Uint8Array(3),
})
const download = await api.GET(
  '/v1/organizations/{organization_id}/apple/apns/{request_id}/artifact',
  { params: apns },
)
const file: Blob | undefined = download.data
// @ts-expect-error Organization IDs are required on management operations.
await api.GET('/v1/organizations/{organization_id}/devices')
// @ts-expect-error Only declared operations are callable.
await api.GET('/v1/not-an-operation')
await api.POST('/v1/organizations/{organization_id}/apple/apns/{request_id}', {
  params: apns,
  // @ts-expect-error A typed binary upload must contain bytes.
  body: 'data',
})

const browser = createLlvikApiClient({
  baseUrl: 'https://llvik.com',
  auth: { type: 'session' },
})
const raw: Response = await browser.requestRaw('deviceDetail', {
  path: { organization_id, device_id: request_id },
})
// @ts-expect-error Device ID is mandatory.
await browser.requestRaw('deviceDetail', { path: { organization_id } })
// @ts-expect-error Service and session authentication cannot be combined.
createLlvikApiClient({
  baseUrl: 'https://llvik.com',
  token,
  auth: { type: 'session' as const },
})
// @ts-expect-error Webhooks are not client operations.
await browser.requestRaw('onDeviceEnrolled', {})
