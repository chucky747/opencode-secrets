# Ingenium vault provenance

Reference: `jtmb/veyra-monorepo@77dc53c86d0a657742e132bb2a12db122fd68c8f`.
The paths below are relative to `apps/veyra/`. The mappings describe design
references, not a data import or a dependency on Ingenium. Check applicable
upstream licensing before copying any source verbatim.

| Upstream path | Git blob | Planned destination and decision |
| --- | --- | --- |
| `packages/ingenium-core/lib/tools/vault-crypto.ts` | `9686ff847f29beded2352134e257f7fa9a72ae42` | `src/crypto.ts`: envelope encryption and buffer disposal; add authenticated identity binding and asynchronous bounded KDF. |
| `packages/ingenium-core/lib/tools/vault.ts` | `640ab5f52880afd07f3a62bd3d4fb7df63c4bd84` | `src/vault.ts`: local lifecycle and metadata projection without the tenancy database or job resolver. |
| `services/ingenium-api/lib/routes/vault.ts` | `f0f44f00a81d20e8bef19442bf63fb80b9af6689` | `src/rpc.ts`: typed lifecycle contract; do not copy Express routes, identity rules or the reveal permission model. |
| `services/ingenium-server/lib/tools/vault.ts` | `08c0e636d118e037e01d43a4d419604f745f956e` | `src/tools.ts`: metadata-only projections; do not copy agent-facing value or passphrase inputs. |
| `services/ingenium-dashboard/src/app/secrets/page.tsx` | `d63432be5e227a9dfd53e22d6407a35615c53c01` | `src/gui.tsx`: adapt lifecycle states to a SolidJS side panel; fix hidden errors while sealed. |
| `services/ingenium-dashboard/src/app/secrets/components/CreateItemModal.tsx` | `35c8bb51822c59cf3894abb6fe7b44a78ecea442` | Secrets view: adapt the masked create form for API keys and tokens only. |
| `services/ingenium-dashboard/src/app/secrets/components/CreateVaultModal.tsx` | `104c8ab4c5271ed3cc65387e539456f3d150b470` | Lock view: retain confirmation, validation and no-recovery acknowledgement. |
| `services/ingenium-dashboard/src/app/secrets/components/FolderTree.tsx` | `de47711b19a200e04b1a910dd933742605f896cf` | Excluded; searchable flat list instead. |
| `services/ingenium-dashboard/src/app/secrets/components/ItemDetail.tsx` | `92d0ea5957bbed63559fd69e221ec829a07255f8` | Secrets view: metadata, replace, timed reveal and delete; fix the timer race; exclude generation/rotation. |
| `services/ingenium-dashboard/src/app/secrets/components/ItemList.tsx` | `9a366ee222bd3f048d0765a8cd1c63f9fa240cfc` | Secrets view: metadata rows and empty state; no value or ciphertext in listings. |
| `services/ingenium-dashboard/src/app/secrets/components/UnsealModal.tsx` | `c8673314a250806afb5edd59140066068e9a8ef9` | Lock view: unlock and cooldown; no installation-admin step-up or empty-reset eligibility API. |
| `services/ingenium-dashboard/src/app/secrets/components/useVaultAttemptCooldown.ts` | `b74b8dcdcf0dfa6fb033825ed19f0dda90eb1139` | Lock view: countdown without automatic resubmission. |
| `packages/ingenium-core/tests/vault-crypto.test.ts` | `2b531e4ecdb8e9ff000e8cb89591ebcd346f2e81` | Crypto tests: known-answer KDF, AEAD round trip, tamper rejection and key wrapping. |
| `packages/ingenium-core/tests/vault.test.ts` | `35efcf75fa737179f62584f50aebc0b8b3c96fdf` | Vault tests: seal, CRUD, version and secret-free metadata/audit. |
| `services/ingenium-api/tests/vault-api.test.ts` | `30caf1ca7a72c540422809d913cec110488cd20c` | RPC tests: no secret in list, cooldown and authorization; no reuse of the HTTP harness. |
| `services/ingenium-dashboard/tests/vault-rate-limit.test.tsx` | `e838c9cca209021c740deb9f306d55a95b949c07` | Lifecycle tests: one submission, server-driven countdown and fresh confirmation. |
| `tests/ingenium-dashboard/vault-first-run.spec.ts` | `52d8f9f201e872468abd52dd07201897ac569f8f` | Desktop acceptance: initial state, passphrase hints, acknowledgement and empty list. |
| `docs/usage/secrets.md` | `3fba873d45f0479b342f5158ab2671c6d6c209d0` | User documentation reference; current code wins where it differs from the guide. |
| `native/docs/decisions/account-credential-boundary.md` | `a24140b4c94b5e0196678f9eb75864048b1038be` | Threat-model reference; do not port the job secret-file delivery mechanism. |
