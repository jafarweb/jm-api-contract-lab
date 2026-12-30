# JM API Contract Lab

A dependency-free, browser-local OpenAPI compatibility workbench. Compare two versions of a service contract to find potentially breaking changes before deployment.

[**Try the interactive public workbench**](https://jm-api-contract-lab.sassyjellyfish32.chatgpt.site)

## Quick start
Node.js 20 or newer:

```sh
node cli.mjs example-before.json example-after.json
node cli.mjs example-before.json example-after.json --json
node cli.mjs example-before.json example-after.json --fail-on-breaking
node --test test.mjs
```

The fictional commerce API demo gives six potential breaking findings, one review finding and one informational finding across four operations in each version. Run the browser edition locally with `python3 -m http.server 8000 --directory dist`, then open http://localhost:8000/. The same comparison engine powers both browsers and CLI. No account, runtime dependencies, or upload server.

## What the engine reviews

- Added and removed HTTP operations; path-level and per-operation parameters.
- New required parameters and request bodies, changed parameter serialization, newly required request properties, and removed guarantees on response properties.
- Direction-aware type and enum changes (request narrowing versus response broadening), nested object properties and array items.
- Removed media types and response statuses, added response statuses, changed security requirements, server configuration and operation IDs.
- Local JSON Pointer references with bounded traversal; unresolved, cyclic or external references are identified for manual review and never fetched.
- Duplicate JSON members are rejected; structural, byte, depth, operation and finding limits prevent unbounded input.

The UI includes endpoint filtering, search, localized English/Arabic interface, a synthetic example, JSON and Markdown reports and file input. Technical messages are currently in English. CLI exit codes: 0 completed; 1 if a requested gate is triggered (`--fail-on-breaking` or `--fail-on-review`); 2 invalid input/error.

## CI integration

```yaml
- run: node cli.mjs baseline-openapi.json openapi.json --fail-on-breaking --fail-on-review
```

Keep the baseline under version control and choose gates with your API team. The engine does **not** prove compatibility. It is a conservative source review tool, not a full OpenAPI validator or schema solver. It may report potential issues that are compatible in your deployment and miss changes outside its supported rules. In particular: JSON only (not YAML), OpenAPI 3.0/3.1, no exhaustive JSON Schema semantics, no path template matching, no request execution, no external ref retrieval; advanced composition, constraints and recursive schemas require review. It does not check business semantics or client behavior. A 1 MiB, 500-operation, 5,000-finding limit applies per comparison; exceeded finding limits produce errors, not partial results. Use synthetic test data; exported location names may expose API paths or parameter names.

## Contributing
Read [CONTRIBUTING.md](CONTRIBUTING.md), browse [issues](https://github.com/jafarweb/jm-api-contract-lab/issues), and coordinate before a substantial PR. We welcome targeted compatibility rules, tests, accessibility feedback, and documentation. MIT license.

[Arabic guide](README.ar.md) · [Security](SECURITY.md)
