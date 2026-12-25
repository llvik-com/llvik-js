import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parse } from 'yaml'
import { createLlvikApiClient } from '@llvik/llvik-js'

const spec = parse(
  await readFile(
    new URL(import.meta.resolve('@llvik/llvik-js/openapi.yaml')),
    'utf8',
  ),
)
const host = 'https://api.example.test'
const token = 'example-only'
const id = '00000000-0000-4000-8000-000000000001'
const options = { baseUrl: host + '/', token }
const client = (fetch) => createLlvikApiClient({ ...options, fetch })
const binary = Uint8Array.from([0, 255, 195, 128, 13, 10])
const artifact =
  '/v1/organizations/{organization_id}/apple/apns/{request_id}/artifact'

test('each operation in the contract produces the declared method, URL, auth and body', async () => {
  const identifiers = new Set()
  let uploads = 0
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      if (!op.operationId) continue
      assert(!identifiers.has(op.operationId))
      identifiers.add(op.operationId)
      const params = { path: {}, query: {}, header: {} }
      for (const match of path.matchAll(/\{(\w+)\}/g))
        params.path[match[1]] = id
      for (const p of op.parameters ?? []) {
        if (p.required && p.in !== 'path') params[p.in][p.name] = 'sample'
      }
      const media = Object.keys(op.requestBody?.content ?? {})[0]
      const isBinary = media && media !== 'application/json'
      const body = isBinary ? binary : media ? { example: 'hello' } : undefined
      const api = client(async (req) => {
        assert.equal(req.method, method.toUpperCase())
        const url = new URL(req.url)
        assert.equal(url.origin, host)
        assert.equal(url.pathname, path.replaceAll(/\{\w+\}/g, id))
        assert.equal(req.headers.get('Authorization'), 'Bearer ' + token)
        assert.equal(req.redirect, 'manual')
        assert.equal(req.credentials, 'omit')
        for (const [k, v] of Object.entries(params.header))
          assert.equal(req.headers.get(k), v)
        for (const [k, v] of Object.entries(params.query))
          assert.equal(url.searchParams.get(k), v)
        if (media) assert.equal(req.headers.get('Content-Type'), media)
        if (isBinary) {
          assert.deepEqual(new Uint8Array(await req.arrayBuffer()), binary)
          uploads++
        } else if (body) assert.deepEqual(await req.json(), body)
        else assert.equal(req.body, null)
        return path === artifact
          ? new Response(binary)
          : Response.json({ ok: true })
      })
      const result = await api.request(method, path, { params, body })
      if (path === artifact)
        assert.deepEqual(
          new Uint8Array(await result.data.arrayBuffer()),
          binary,
        )
      else assert.deepEqual(result.data, { ok: true })
    }
  }
  assert.equal(identifiers.size, 85)
  assert.equal(uploads, 8)
  assert.equal(Object.keys(spec.webhooks).length, 4)
})

test('the public client preserves cursors, status codes and request IDs', async () => {
  const cursor = 'a+b&c/d?next=%23'
  const api = client(async (req) => {
    assert.equal(new URL(req.url).searchParams.get('cursor'), cursor)
    return Response.json(
      { error: 'insufficient_scope' },
      {
        status: 403,
        headers: { 'X-Request-ID': id },
      },
    )
  })
  const result = await api.GET('/v1/organizations/{organization_id}/api-logs', {
    params: { path: { organization_id: id }, query: { cursor } },
  })
  assert.equal(result.data, undefined)
  assert.equal(result.error.error, 'insufficient_scope')
  assert.equal(result.response.status, 403)
  assert.equal(result.response.headers.get('X-Request-ID'), id)
})

test('deployment requests keep their idempotency keys and are not retried', async () => {
  const body = { version_id: id, target: { device_group_id: id } }
  let calls = 0
  const api = client(async (req) => {
    calls++
    assert.equal(req.headers.get('Idempotency-Key'), 'ticket-1')
    assert.deepEqual(await req.json(), body)
    return Response.json({ deployment_id: id }, { status: 202 })
  })
  const { data, response } = await api.POST('/v1/deployments', {
    params: { header: { 'Idempotency-Key': 'ticket-1' } },
    body,
  })
  assert.equal(calls, 1)
  assert.equal(response.status, 202)
  assert.equal(data.deployment_id, id)
})

test('binary bodies retain byte offsets, and GET defaults to a Blob with explicit overrides', async () => {
  const params = { path: { organization_id: id, request_id: id } }
  const api = client(async (req) => {
    if (req.method === 'GET') return new Response(binary)
    assert.equal(req.headers.get('Content-Type'), 'application/octet-stream')
    assert.deepEqual(new Uint8Array(await req.arrayBuffer()), binary)
    return Response.json({ id })
  })
  const padded = new Uint8Array([9, ...binary, 9])
  for (const body of [
    new Blob([binary]),
    binary.buffer,
    padded.subarray(1, -1),
  ])
    await api.POST(
      '/v1/organizations/{organization_id}/apple/apns/{request_id}',
      { params, body },
    )
  const { data } = await api.GET(artifact, { params })
  assert(data instanceof Blob)
  assert.deepEqual(new Uint8Array(await data.arrayBuffer()), binary)
  const raw = await api.GET(artifact, { params, parseAs: 'arrayBuffer' })
  assert(raw.data instanceof ArrayBuffer)
  assert.deepEqual(new Uint8Array(raw.data), binary)
})

test('invalid configuration and cross-origin requests fail before sending a token', async () => {
  for (const baseUrl of [
    'http://api.example.test',
    host + '/v1',
    host + '?q=1',
    'https://a:b@example.test/',
  ])
    assert.throws(() => createLlvikApiClient({ baseUrl, token }), TypeError)
  for (const token of ['', 'has space', 'newline\n'])
    assert.throws(
      () => createLlvikApiClient({ baseUrl: host, token }),
      TypeError,
    )
  let calls = 0
  const api = client(async () => {
    calls++
    return Response.redirect(host + '/other')
  })
  await assert.rejects(
    api.GET('/v1/devices', { baseUrl: 'https://other.example.test' }),
    TypeError,
  )
  await assert.rejects(
    api.GET('/v1/devices', { redirect: 'follow' }),
    TypeError,
  )
  assert.equal(calls, 0)
  await assert.rejects(api.GET('/v1/devices'), /redirect/)
  assert.equal(calls, 1)
})

test('a network error is propagated without replaying a write', async () => {
  let calls = 0
  const api = client(async () => {
    calls++
    throw new Error('interrupted')
  })
  await assert.rejects(
    api.POST('/v1/organizations/{organization_id}/operations', {
      params: { path: { organization_id: id } },
      body: { action: 'overview' },
    }),
    /interrupted/,
  )
  assert.equal(calls, 1)
})

test('the service client requires an explicit token and rejects cookie transport', async () => {
  assert.throws(() => createLlvikApiClient({ baseUrl: host }), TypeError)
  const api = client(() => assert.fail('credentials leaked to the transport'))
  await assert.rejects(
    api.GET('/v1/devices', { credentials: 'include' }),
    TypeError,
  )
  await assert.rejects(
    api.GET('/v1/devices', { credentials: 'same-origin' }),
    TypeError,
  )
  await assert.rejects(
    api.GET('/v1/devices', { headers: { Cookie: 'a=b' } }),
    TypeError,
  )
})
