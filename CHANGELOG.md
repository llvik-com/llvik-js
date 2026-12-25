# Changelog

## 0.3.0

- Add same-origin session authentication for signed-in browsers. Existing server-side token clients continue to work.
- Add `requestRaw` with generated operation names and path parameters for clients that need to handle the original response.

## 0.2.3

- Publish `@llvik/llvik-js` from GitHub Actions with npm provenance. After installing from the registry, check the OpenAPI export and verify signatures and attestations.
- Existing integrations only need to update the package name and imports.

## 0.2.2

- The npm package is now `@llvik/llvik-js` and the repository is [llvik-com/llvik-js](https://github.com/llvik-com/llvik-js).
- Switch imports from `@llvik/api-client` to `@llvik/llvik-js`, including the OpenAPI subpath. The JavaScript API and TypeScript types are unchanged.

## 0.2.1

- Validate the installed npm archive and public file list before publishing.
- Publish version tags from GitHub Actions using npm trusted publishing with provenance.
- Test the SDK on Node.js 20, 22, 24 and 26. The v0.2.0 API surface is unchanged.

## 0.2.0

First public release, aligned with the Llvik 0.2.0 OpenAPI contract.

- Typed request paths for 77 organization operations and eight group-aware operations.
- Types for device enrollment, deployment completion and alert webhooks.
- Automatic media types for binary uploads and binary APNs artifact downloads.
- Service account authentication, request ID access and custom Fetch transport support.
