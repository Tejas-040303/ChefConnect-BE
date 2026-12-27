# Phase 4.3 — Private locations and geocoding

## Try it locally

Set PRIVATE_LOCATIONS=true in backend/.env and restart the backend. No new dependency, browser API key or location migration is required. Leave PHOTON_SEARCH_URL blank for manual coordinates and optional device positioning. Both flags are read at startup. This feature operates independently of the marketplace preview and identity modes.

Open Customer → Settings (/customer/settings) or Chef → Settings (/chef/setting). Save one private service entrance or operating base. Country and address are free text in any script. Postal codes and GPS are optional. Enter latitude then longitude in decimal degrees. The device button requests one position only and requires localhost or a secure browser context. If permission is denied, enter the coordinates manually. Check the entrance and confirm again after any edit.

The app does not infer region, pricing, availability, identity or serviceability from a point. The location does not replace public profile fields, legacy addresses, existing orders or booking snapshots. Coordinate support is global. Provider coverage varies. A search match can be approximate. Phase 4.4 must check coverage, conflicts, precision, access and routes before using any saved point.

## Optional forward search

Set PHOTON_SEARCH_URL to the full HTTPS search endpoint of an approved Photon-compatible service, including its API path. No default public service is contacted. Use an endpoint without credentials, query string or fragment. Restart after configuration. Only enable a provider whose terms allow storing user-confirmed coordinates. Check regional consent, logging, retention, quotas and attribution obligations before real use.

Search is explicit. The server sends the typed query and a five-result limit via HTTPS GET. The operator and its infrastructure may log the query. Keep sensitive details out of search terms. No session token, saved address or separate entrance notes are forwarded. Each result displays its label and coordinates. Selecting one fills the coordinates only. Check the address and correct the point before saving. Provider errors leave manual entry available. Search requests are limited per authenticated account per API process. Use shared quota controls before scaling out.

## API and storage

Use the existing role-specific authenticated routes /customer/locations and /chef/locations. The server derives the owner and purpose from the session. Responses inherit no-store. The only location key is the account ID internal to the separate PrivateLocation collection. MongoDB indexes the GeoJSON point in longitude, latitude order. The profile and discovery queries never populate this collection.

- GET returns enabled, searchEnabled, revision and location. When disabled only enabled=false is returned and write/search routes are absent.
- POST /search accepts query and returns up to five candidate labels and coordinate pairs. No search result is saved by this request.
- PUT replaces the current location with revision, address, country, optional entrance, numeric longitude and latitude, source (manual, device or search) and confirmed=true. Device fixes include accuracyMeters. Source and accuracy are user-supplied hints. Successful writes record a server confirmation time.
- DELETE accepts the current revision. It clears the private location and retains the account key and incremented revision to prevent stale resurrection. Reload after 409. Revisions protect concurrent edits. Historical coordinates are not stored here.

To disable, set PRIVATE_LOCATIONS=false and restart all API instances. This hides the feature and blocks writes. It does not purge saved data. Restrict database and backup access. Do not log request bodies. Include these records in future account erasure and retention workflows. Only synthetic data should be used until the regional privacy review is complete.

## Checks

Run node e2e/check.mjs from the repository root. The temporary browser journey enables the feature without a live provider, then saves, reloads and removes a synthetic entrance for both roles. API checks cover cross-account isolation, stale revisions, validation and deletion. The geocoding tests simulate multiple candidates, failures and the provider request boundary. Real GPS and live provider responses require separate device and provider validation.
