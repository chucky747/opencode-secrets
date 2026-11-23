# Ingenium vault feature parity

Source paths here name files in the pinned revision in [PORTING.md](PORTING.md).
Planned is not acceptance. Each passing row must ultimately link evidence.

| Pinned source | OpenCode equivalent | Item | Acceptance check | Status |
| --- | --- | --- | --- | --- |
| `page.tsx:42–89,156–180` | Status/loading/error, including visible locked-state error (fix) | S11 | Status failure renders Retry in locked state | planned |
| `CreateVaultModal.tsx:97–119,302–330` | Unicode minimum, whitespace rejection, confirmation, acknowledgement, warning | S4/S11 | Unit validation and first-run Desktop flow | planned |
| `UnsealModal.tsx:97–133` | Unlock with generic failure | S4/S11 | Wrong unlock denied; valid unlock succeeds | planned |
| `useVaultAttemptCooldown.ts:21–39` | Server cooldown with countdown and no auto-retry | S4/S11 | Five failures start cooldown; no automatic API call | planned |
| `page.tsx:142–154` | Lock | S4/S11 | Lock clears unlock state | planned |
| `page.tsx:142–154` | Add optional idle auto-lock (fix) | S4/S11 | Fake-clock expiry and Desktop setting | planned |
| `page.tsx:70–93` | Flat list and search instead of folder filter | S12 | Filter matches metadata only | planned |
| `CreateItemModal.tsx:99–219` | Masked create field with Show/Hide | S12 | Save and reload without exposing a value in the list | planned |
| `ItemDetail.tsx:224–314,357–370` | Detail metadata | S12 | Selected item renders details only | planned |
| `ItemDetail.tsx:150–170` | Edit metadata | S4/S12 | Edits persist after reload | planned |
| API `vault.ts:571–587` | Replace token value | S4/S12 | New version and new value verified | planned |
| `ItemDetail.tsx:78–99,127–143` | Reveal hides at 30 seconds, one timer (fix) | S12 | Timer and navigation checks | planned |
| `ItemDetail.tsx:103–112` | Explicit Copy, “Copied!” for 2 seconds | S12 | Desktop clipboard feedback | planned |
| `ItemDetail.tsx:390–420` | Confirm deletion | S12 | Cancel preserves; confirm deletes | planned |
| API `vault.ts:651–673` | Activity view | S8/S12 | Metadata-only audit rows in Desktop | planned |
| `UnsealModal.tsx:136–154` | Explicit destructive reset | S4/S11 | Typed confirmation required | planned |
| `UnsealModal.tsx:273–280` | Passphrase re-entry in place of admin step-up | S9/S12 | Wrong confirmation denies; window expires | planned |
| Core `vault.ts:235–301` | Change passphrase (new) | S4/S11 | Old passphrase fails, new one opens existing data | planned |
| Core `vault.ts:188–206` | Metadata-only projections | S8/S9 | No raw value or ciphertext in listings | planned |
| Core `vault.ts:435–599` | Generic policy refusal | S5/S8 | Denials use same code/message | planned |
| Server `vault.ts:54–58` | No agent reveal tool | S8/S9 | Enumerate schemas and assert no raw value surface | planned |
| Core `vault.ts:553–587,800–812` | Value version bound in AEAD and audit | S3/S4/S8 | Mismatch fails and audit records version | planned |
| Core `vault.ts:435–599` | Per-secret policy, project scope and approval instead of job references | S5/S8 | Denial and approval canary checks | planned |
| `account-credential-boundary.md:49–60` | Known encoding redaction, not process isolation | S6/S7/S16 | Encoding and transcript checks | planned |
| `CreateItemModal.tsx:71–88`; `UnsealModal.tsx:156–258` | Accessible dialogs and focus behavior (fix) | S11/S12/S13 | Keyboard and visual review | planned |
| Core `vault-crypto.ts:33–92` | Bounded stronger KDF and authenticated item identity (fix) | S3 | KDF and AAD checks | planned |
| Core `vault.ts:696–707` | Locked write returns an error, not an ID (fix) | S4/S9 | Locked create does not modify disk | planned |
| `FolderTree.tsx:36–141` | Folders | — | Flat search is the chosen navigation | excluded |
| `ItemDetail.tsx:127–143` | Rotation | — | Local manager cannot rotate third-party API keys | excluded |
| API `vault.ts:641–649` | Password generation | — | Keys and tokens only; provision them at their issuer | excluded |
| `CreateItemModal.tsx:116–130` | OAuth, login and note item types | — | Owner selected API keys and tokens only | excluded |
| API `vault.ts:97–150` | Multi-tenant ownership | — | Single local vault | excluded |
| `UnsealModal.tsx:273–288` | Admin step-up | — | No Ingenium identity service | excluded |
| `UnsealModal.tsx:62–92` | Empty-reset eligibility | — | No upstream references or ownership tables | excluded |
| `docs/usage/secrets.md:259–274` | MCP environment and persistent job references | — | No Ingenium runtime integration | excluded |
| `account-credential-boundary.md:49–60` | Linux `/dev/shm` delivery | — | Do not make raw values reachable as job files | excluded |
