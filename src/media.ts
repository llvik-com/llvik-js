// Generated from openapi.yaml with npm run generate.
export const uploads: Readonly<Record<string, string>> = {
  "POST /v1/organizations/{organization_id}/configuration-profiles": "application/x-apple-aspen-config",
  "POST /v1/organizations/{organization_id}/software-packages": "application/octet-stream",
  "POST /v1/organizations/{organization_id}/apple/token/{exchange_id}": "application/pkcs7-mime",
  "POST /v1/organizations/{organization_id}/apple/apns/{request_id}": "application/octet-stream",
  "POST /v1/organizations/{organization_id}/apple/apns/{request_id}/certificate": "application/octet-stream",
  "POST /v1/organizations/{organization_id}/apple/apns/{request_id}/import": "application/octet-stream",
  "POST /v1/organizations/{organization_id}/apple/apns/{request_id}/pair": "application/octet-stream",
  "POST /v1/organizations/{organization_id}/apple/apns/{request_id}/p12": "application/octet-stream"
}
export const downloads: readonly string[] = [
  "GET /v1/organizations/{organization_id}/apple/apns/{request_id}/artifact"
]
