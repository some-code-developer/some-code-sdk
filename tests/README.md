# Tests

Run from the repository root:

```sh
npm run test:unit
npm run test:integration -- --detectOpenHandles
```

Unit suites use `*.unit.test.js`; integration suites use `*.integration.test.js`.
The integration configuration explicitly lists the new isolated suites. Older
integration suites still require their existing `.env`, services and `play-ground`
fixtures, so they are excluded from this command. The existing `npm test` behavior
is unchanged and still discovers those older suites.

The local suites execute the real SDK runner, without replacing its module loader.
They cover UTF-8 file reading, HTML/XML parsing, variable assignment, UUIDs, XLSX
reads and persisted changes, SQLite imports and metadata, saved loop progress,
scheduling with real timers, pauses, terminal bells and hook action entry points.
Temporary workspaces are removed after each test; loop tests restore existing
saved progress. Do not run multiple copies of the loop integration suites at once.

`backup_repository` and `clear_log` currently lack their `backup` and `clearLogs`
utilities in the standalone SDK. Their tests verify explicit error propagation.
Empty visual-only action scripts have no executable behavior to integrate.
Hook entry-point tests cover runtime status only, not inbound event delivery.

## External services

New external service suites are skipped by default. They use real clients and
credentials only when both an explicit flag and a private fixture file are supplied:

```sh
RUN_SERVICE_INTEGRATION_TESTS=true \
SDK_INTEGRATION_CONFIG=/absolute/path/private-integration.json \
npm run test:integration -- --detectOpenHandles
```

The private JSON file has `connections` and/or `actions` sections. Each key is an
exact connection or action directory name and contains an array of cases. Each
case supplies `parameters` and a `status` of `SUCCESS` or `ERROR`. Actions also
require `expected`, an object of output values to match; `{}` explicitly checks
status only. Optional `variables` initializes workflow variables. Case names do
not include parameter values. Parameters must use the names in the corresponding
`properties.json`; the SDK runner does not fill in UI defaults.

For example, validate a dedicated Redis instance and read an existing test key
(preload `sdk:integration:fixture` with the string `ready`):

```json
{
  "connections": {
    "Redis": [
      {
        "parameters": { "host": "127.0.0.1", "port": 6379 },
        "status": "SUCCESS"
      },
      { "parameters": { "port": 0 }, "status": "ERROR" }
    ]
  },
  "actions": {
    "redis_get": [
      {
        "parameters": {
          "connection": { "host": "127.0.0.1", "port": 6379 },
          "key": "sdk:integration:fixture"
        },
        "status": "SUCCESS",
        "expected": { "value": "ready" }
      }
    ]
  }
}
```

Configured services run; omitted services remain skipped. These new suites cover
ChatGPT, Google Indexing, IMAP4, Redis, Telegram, URL checks and ping actions, plus
ChatGPT, Google Indexing, HL7, IMAP4, Kafka, MQTT, Office365, RabbitMQ, Redis and
Telegram connection validators. Action fixtures execute the requested operation:
sending messages, spending API credits or changing remote data requires suitable
dedicated test resources and cleanup. HL7 validates local port availability;
Office365 validates application credentials, not mailbox permissions.
