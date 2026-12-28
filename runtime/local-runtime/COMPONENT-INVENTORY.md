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

Supply trusted plain data containing only the necessary evidence. Do not pass runtime settings, credentials, database rows or private paths. The report is not an attestation, a deployment gate or a recovery procedure. The projection itself introduces no runtime bindings.

## Local runner evidence

The authenticated local control `status` operation includes an `inventory` snapshot. The runner retains the Host and initial Agent digests verified against settings at startup. These are the packaged artifacts for this process, not a fresh inspection of files on disk. The Host uses the verified startup source throughout the process lifetime.

The Agent selection comes from the revision store. Its loaded digest is the revision tracked by the runner after startup or successful activation. A newly selected revision may differ from both the loaded and packaged revisions until an idle activation boundary. Reading status does not activate a revision.

The runner supplies no independent observed artifact digests, adapter or Archive revisions, behavior test results or Archive compatibility verdicts. Those fields remain null or unknown. A configured binding is not evidence that a component passed a behavior test. The inventory adds no public endpoint and contains no settings, credentials, source text or filesystem paths.

Run `node --test test/local-runtime.mjs` from the runtime directory to exercise the authenticated control operation and pending Agent selection in an isolated Workerd fixture.

Run the synthetic tests from the runtime directory with `node --test test/component-inventory.mjs`.
