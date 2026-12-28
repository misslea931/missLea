# Component inventory

`componentInventory(evidence)` is a pure projection of independently collected evidence. It does not inspect a running process, access files, contact services, select revisions or authorize upgrades. The caller is responsible for provenance, freshness and the scope of each observation.

## Evidence contract

The optional `components` object has six recognized keys: `host`, `agent`, `subscriptionAdapter`, `apiAdapter`, `archiveWriter` and `archiveReader`. Each accepts these optional SHA-256 digests, encoded as 64 lowercase hexadecimal characters:

- `observed`: an independently observed artifact.
- `selected`: the artifact selected for activation.
- `loaded`: the artifact actually loaded by the process.
- `packaged`: the artifact included in the distribution.

Missing or malformed digests become null. Comparisons are `match`, `different` or `unknown`. A difference does not by itself establish an error: a selected revision may be waiting for an idle activation boundary. A release label, repository commit or historical revision is not evidence that an artifact is loaded.

A component may include `behaviorTest: {revision, result}`. Only `pass` or `fail` for the exact loaded digest is reported; all other cases are `unknown`. A passing result says only that the supplied test passed, not that every behavior works. Adapter results are independent even when their digests agree.

The optional top-level `archiveTest: {writer, reader, result}` applies only to the exact directional pair of loaded writer and reader digests. Compatibility is not inferred from individual component results, version ordering or revision history.

## Boundaries

Supply trusted plain data containing only the necessary evidence. Do not pass runtime settings, credentials, database rows or private paths. The report is not an attestation, a deployment gate or a recovery procedure. No production collector or runtime binding is introduced here.

Run the synthetic tests from the runtime directory with `node --test test/component-inventory.mjs`.
