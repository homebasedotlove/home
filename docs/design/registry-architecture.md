# Architecture for a Base-rooted network that grows from Farcaster sign-in

Status: **proposal, nothing built. Revision 3, 2026-12-01; noted against Farcaster
Frontier on 2026-12-02 (see the box below, no design change).** It fixes the
architecture before any code. The thesis it serves: our registry on Base is
canonical for our network; Farcaster users sign in with Farcaster to register; the
social graph is then built among the people who did.

**Accepted by the owner, 2026-12-01.**

| Decision | Accepted | Consequence |
| --- | --- | --- |
| Posture | **Additive.** Nobody leaves Farcaster to join; Home posts to both | rule 4; the graph grows inside the experience people already have |
| Validators | **One validator at launch, run by us, with the stated goal that anyone can run a node** | anyone runs a read node on day one; nobody else produces blocks until the set widens by published criteria (§5.5) |
| Chain | **Base** | D1; contracts stay portable |

**Still the owner's to supply:** the sponsor budget; the creation fee; who holds the
multisig and timelock; the network's name and sign-in domain; the entity that operates
the validator; legal review of the licences and of recruiting through Farcaster sign-in.

**What revision 2 changed.** A fresh reviewer, given only this page and the code,
found that the first draft was wrong in ways that would have cost weeks. Every point
below was re-derived from the code before it was accepted.

| First draft said | The code says | Now |
| --- | --- | --- |
| Account numbers from 2^40 work | Hypersnap's node treats every number from 2^32 as a "native" account with no on-chain signer and a special storage key; with that encoding off, numbers are cut to 32 bits and alias each other | Accounts live in a **32-bit band**, 2^30 and up, so no native code runs (D4) |
| Shadow follows to 2^41 plus a number are ordinary messages | A follow's set key uses only the first four bytes of the target, so every target at or above 2^32 collides and a second follow replaces the first | Shadows are in the same 32-bit band (D4, §7) |
| The node's connector gets "a third source" | The connector has two chain values; on Base it lists only the tier and channel contracts, and a `Transfer` event on Base is decoded as a channel NFT transfer | New design: per-contract dispatch (§5.3) |
| Governance "cannot touch accounts or keys" | The key registry's owner can repoint its id registry and add or remove any key; a guardian pause freezes key and recovery operations; both registries have a migrator window | Rewritten honestly, with a mitigation (D11, §3.6) |
| Reuse the whole MIT suite | `StorageRegistry.sol` is **AGPL-3.0-only**, depends on a price feed and a sequencer feed, is capacity-capped, expires after a year, and its `rent` is permissionless, so anyone can fill the capacity | Replace it with our own small fee contract (D3, §3.4) |
| Sign-in proof is enough to link | The proof is a bearer credential: nothing binds it to our account, so anyone can replay a published proof | Bind the nonce to the owner, record custody at claim, require a fresh proof to spend a link (§4, §6) |
| Quota: 1,000 follows take an hour | The burst is 1,008 at once, so 1,000 follows pass instantly; the quota is per node, so N validators give N times | Corrected (§5.8) |

**What the Farcaster Frontier release (2026-11-28) changes here: nothing in the
design, three things in how we plan.** Read in full in
[`../research/farcaster-frontier-2026-12-02.md`](../research/farcaster-frontier-2026-12-02.md).
The protocol repositories did not move with it, the second "social smart contract" gates
only Farcaster's own client servers, and the open-source client holds none of the vote
code (**pinned**). So sign-in, keys and the node plan stand. What changes:

1. **A pre-gate before Phase 0.** Farcaster says its validator set is "essentially
   centralized" and that it is "looking into ways to host it on a credibly neutral
   chain", and promises a "draft roadmap to mainnet" (**web**). That is our design space.
   Before any Phase 0 spend, re-read that roadmap. If Farcaster publishes its own
   registry, the right move may be to link to it, which this architecture already does
   for every foreign network (§4), not to compete with it.
2. **Farcaster's client APIs are optional routes, never a dependency.** The company says
   it is closing undocumented access and merging its API with Neynar's, and the new
   terms bar undocumented endpoints and let it block any client. The protocol path (a
   node's HTTP API) is the one that must work; the signed-key-request and channel routes
   through `api.farcaster.xyz` are conveniences.
3. **The audience has a new, self-selected edge.** People who decline the second
   contract, or are restricted under Farcaster's Network Code, can use the protocol
   through any client but not Farcaster's own. How many there are is unknown, and the
   restricted group includes real abusers, so Home needs its own policy first. The
   company's offered reward for "helpful participation by real humans" on the testnet
   pulls the other way.

How to read the evidence. **pinned** means a claim is checked by
`scripts/audit-protocol-claims.mjs` against a named commit. **web** means a search
result or post I could not re-read from a repository. **inference** is my reasoning.
A **decision** is something this page proposes, with what would flip it.

---

## 0. The architecture in one page

**Four planes.**

| Plane | What it holds | Who runs it | Where it comes from |
| --- | --- | --- | --- |
| Identity | accounts, keys, links | contracts on Base | a redeployment of Farcaster's **MIT** `IdRegistry`, `IdGateway`, `KeyRegistry` and `KeyGateway`, plus our own fee contract, scoped-key validator and link registry |
| Data | signed messages: casts, follows, reactions, profiles | one operator at first, then four or more | **a fork of Hypersnap's node**, stripped of native accounts and of the Optimism source, with a new Base identity connector |
| Read | feeds, search, notifications, "who is here" | anyone; Home runs one | Hypersnap's `/v2` layer plus a link resolver |
| Client | the app | Home | Home's existing adapter, which already reads Farcaster and Hypersnap nodes |

**Five rules the rest follows from.**

1. **Identity is on Base and is changed only by its owners.** Accounts and keys are
   contract state. Our nodes read it. Section 3.6 states exactly who can still
   interfere, because the first draft overstated this.
2. **Every message is self-authenticating and exportable.** Anyone can verify a
   message from the registry and the message alone, and anyone can mirror the log.
   That is the exit: another operator can run the same network from the same state.
3. **Links, not copies.** A foreign identity is an attribute of an account, proved
   from both sides and checked on read (see
   [`interop-layer-on-base.md`](../research/interop-layer-on-base.md)).
4. **Joining is additive.** Nobody leaves Farcaster to join. The client posts to both
   by default and the graph grows inside the experience people already have.
5. **Reuse the Farcaster formats.** The message format, scopes, key types and API
   shapes stay Farcaster's, so existing message code and Home's adapter work. Account
   numbers stay in 32 bits, so plain JSON numbers work and no code path is new.

```
 Farcaster user                                              Optimism (Farcaster)
      |  Sign In With Farcaster                                   IdRegistry, KeyRegistry
      v                                                                ^  reads (custody, auth keys)
 +-----------+      sponsored tx        +------------------ Base -----+-----------------+
 | Home app  |------------------------->| IdRegistry  KeyRegistry  FeeVault              |
 | (device   |  register, add scoped    | IdGateway   KeyGateway   ScopedKeyValidator    |
 |  key)     |  key, claim link         | LinkRegistry                                   |
 +-----+-----+                          +--------------------+---------------------------+
       | signed messages (Farcaster format)                  | events (accounts, keys, links)
       v                                                     v
 +--------------------------------------------------------------------+
 | Home nodes: Hypersnap fork. Validate each message against Base      |
 | events. Serve /v1 and /v2. Publish a snapshot stream.               |
 +----------------------------+---------------------------------------+
                              | reads                    ^ reads, verifies links
                              v                          |
                 Home gateway and resolver ----- Farcaster / Hypersnap nodes (same adapter)
```

---

## 1. What the evidence says about the thesis

| Claim in the thesis | What I found | Consequence |
| --- | --- | --- |
| "It doesn't seem easy to make the Farcaster social graph portable" | The graph is **public and readable**: any node serves `/v1/linksByFid` and `/v1/linksByTargetFid` (**pinned**). What a new network cannot do is make follows *as* the user; that needs their key | Portability is a **consent and counterparty** problem, not a data-access one (D8) |
| "Sign in with Farcaster to register" | A sign-in is verified by anyone with an Optimism RPC: a SIWE signature check, then the custody address of the fid or a valid auth address (**pinned**). The Farcaster-run part is the relay that carries the handshake, `relay.farcaster.xyz` by default, a configurable URL; the relay's server code **is** in Farcaster's monorepo (`apps/relay`) and can be self-hosted (**pinned**) | The proof needs no Farcaster server; the handshake has a self-host fallback (D9). But the proof is a **bearer credential** and must be bound (§4, §6) |
| A pool of users to move | 3,356,242 fids existed in October 2026, but about 49 percent only ever had Base App keys; 24,578 signed the Network School vote to stay; at least 481 voted to leave before the API stopped returning leave votes on 19 October, **and 57 of those later signed to stay** (a third-party count, **pinned**). The count who would move is **not known** and the evidence suggests a small fraction | Plan for a **small start**: hundreds of linked users, not millions |
| The Base App accounts | Those accounts likely hold wallets that exist only on Base. Farcaster accepts contract-wallet claims only on chain ids 1 and 10 (**pinned**), so such an account cannot use the verified-address route (§4) | Route B reaches fewer people than it first seems |
| "Vampire attack" | The dissatisfied already have a destination: Hypersnap, with free accounts and no Network School terms (earlier pages, **pinned**) | We compete with Hypersnap for the same people, so the pitch must be something Hypersnap does not offer |
| A new network can be "canonical" | A registry is canonical only for the accounts that use it, and a graph is only as useful as the people in it | Do not require leaving. Make "who is here" visible and let follows wait for people who arrive later (D8) |

**Farcaster's own history is the warning about data planes.** Its original design,
gossip between thousands of nodes with eventually consistent message sets, failed to
keep nodes in sync: its whitepaper says there was "no source of truth to sync from",
that per-node rate limits made nodes diverge, and that pruning made old state a moving
target, with 4,000 nodes and 150 million messages (**pinned**). Our network will have
few nodes at first, so the problem is smaller, and it is why D6 chooses a node with
ordering, not a gossip mesh.

---

## 2. Decisions

| # | Decision | Recommended | What flips it |
| --- | --- | --- | --- |
| D1 | Chain | **Base**, contracts kept portable. Note: the reused contracts are not chain-neutral, because the storage registry reads a **sequencer-uptime feed**; our replacement fee contract does not | Base's reported move to its own stack (Feb 2026, **web**, page unread) breaks standard EVM tooling or sponsorship. Then Optimism |
| D2 | What "canonical" means | Our registry is the **only** source of accounts for **our** network. The fork has **no Optimism source** and no native accounts. Foreign identities are linked attributes | A maintainer of another network offers to honour it |
| D3 | Registry code | Redeploy `IdRegistry`, `IdGateway`, `KeyRegistry` and `KeyGateway` (MIT); **replace `StorageRegistry`** (AGPL, oracle, capped, expiring, drainable) with our own `FeeVault`; add `ScopedKeyValidator` and `LinkRegistry`. **Do not reuse Farcaster's deploy scripts** | An audit finds a problem in the reused code |
| D4 | Account numbering | Accounts from **2^30 + 1** (counter set once at deploy); shadows of Farcaster account n at **2^31 + n**; both below 2^32 | Farcaster's account counter nears 2^30 (it is about 3.4 million now) |
| D5 | Keys | Ed25519, **scoped and expiring**, added by the owner in a sponsored transaction (metadata type 2). **Type 1 is never enabled** | Smart-wallet owners are not needed |
| D6 | Data plane | **Fork Hypersnap**, Farcaster message format, **one validator at first, four as the first fault-tolerant size**, fork isolated from Hypersnap's network | The node cannot run as one validator in mainnet configuration (tests run it in process) |
| D7 | Quotas | No rent; Hypersnap's fixed quota (a per-node guardrail), one-off onboarding allowance if needed | The data volume makes nodes unaffordable |
| D8 | Graph | Prefill and consent: who is here, adopt follows with the device key, waiting follows to shadow ids | None; this is the core mechanism |
| D9 | Sign-in | Verify SIWF ourselves, **bind it to the owner**, three routes | Farcaster blocks third-party sign-in |
| D10 | Spam | A creation fee set by the owner, sponsor pre-funding with off-chain caps, per-account quota, and Home's own ranking hiding unlinked strangers | Abuse appears anyway; then proof of work or invitations |
| D11 | Governance | A multisig behind a timelock holding ownership **through a wrapper that exposes a short list of functions**; burn both migrator windows; freeze both gateways | The reused contracts cannot be made safe this way |
| D12 | Privacy | Links are opt-in, public and revocable; never automatic | A privacy-preserving link is wanted |

---

## 3. Identity plane

### 3.1 What is reused, and what is not (D3)

Farcaster's repository carries an MIT licence file with the copyright of Merkle
Manufactory, **but one source file is different**: `StorageRegistry.sol` is
`AGPL-3.0-only`, while `IdRegistry`, `IdGateway`, `KeyRegistry`, `KeyGateway`,
`SignedKeyRequestValidator` and the abstract contracts are MIT (**pinned**). The
libraries they import (OpenZeppelin, solmate, Chainlink) live in submodules I could
not read, so their licences are unchecked.

| Contract | Use | Notes (**pinned**) |
| --- | --- | --- |
| `IdRegistry` | account number, owner, recovery; transfer and recovery with signatures | The owner may be a contract. Deploys **paused**. Has a migrator window (§3.6) |
| `IdGateway` | the registration entry point; `register(recovery)` registers the **caller**, so a smart wallet registers itself with no signature; it then rents storage | It calls `storageRegistry.rent` and uses `unitPrice()` as the price, so a fee contract with that interface must exist |
| `KeyRegistry` | keys per account, with a **validator per key type and metadata type** that only the owner sets, and a cap of `maxKeysPerFid` | Deploys paused. Has its **own** migrator window |
| `KeyGateway` | adds keys as the caller, or with a signature | |
| `SignedKeyRequestValidator` | used as a **helper** inside our type 2 validator, not enabled as type 1 | |
| ~~`StorageRegistry`~~ | **not reused** | AGPL; needs a price feed and a sequencer feed or deploy fails; `rent` is permissionless and capacity-capped, so anyone can fill `maxUnits` and every later registration reverts; registration stops after a deprecation timestamp unless extended |

**Farcaster's deploy scripts are not reusable as written:** the L2 script passes
extra constructor arguments to the key gateway, and another script has a stale
argument list (reviewer's reading; compile to confirm). Write and test our own.

### 3.2 Account numbering (D4)

All numbers must stay **below 2^32**. The node treats every number from 2^32 as a
validator-assigned native account: custody comes only from the native registry,
`get_active_signer` returns nothing for it, and storage keys use a different encoding;
with that encoding off, numbers are truncated to 32 bits (**pinned**). Either way a
number at or above 2^32 either has no signer or aliases other accounts.

| Range | Meaning |
| --- | --- |
| 1 to about 3.4 million today | Farcaster accounts on Optimism; the counter would need to reach 2^30 to touch ours |
| **2^30 + 1 to 2^31 minus 1** | Home accounts: set the account counter to 2^30 at deploy |
| **2^31 + n**, n below 2^30 | the *shadow* of Farcaster account n: no owner, no keys, exists only so that a follow can point at someone who has not arrived |
| 2^32 and up | Hypersnap native accounts; **untouched** |

A shadow needs no transaction: validation rejects only a zero target (**pinned**), and
because a shadow is below 2^32 its follow stores like any other, one per target.

### 3.3 Scoped, expiring keys (D5)

Key **metadata type 2**, enabled with `setValidator(1, 2, ScopedKeyValidator)`. **Type 1
is never enabled**, and the migration window that can add keys without validation is
closed first (§3.6). The node treats an on-chain key with any metadata type as
unscoped and non-expiring (**pinned**), so enabling type 1 would create exactly the
grandfathered keys we are avoiding.

```
metadata (abi.encode):
  struct ScopedKey {
    uint64  scopesMask;     // bit N set: message type N may be signed; no custody-level types
    uint64  expiresAt;      // unix seconds; at most 90 days after the add
    SignedKeyRequestMetadata app;   // requestFid, requestSigner, signature, deadline
  }
validate(userFid, key, metadata) returns true iff
  expiresAt in (block.timestamp, block.timestamp + 90 days]
  and scopesMask has only admissible message types
  and the app attestation verifies (delegated to SignedKeyRequestValidator logic)
```

- **Who adds it.** The owner. A smart wallet calls `KeyGateway.add` in its own
  transaction; an ordinary key can use the signature variant. A wallet that does not
  exist yet cannot sign (the signature library has no counterfactual support), so it is
  deployed in its first user operation, which also registers.
- **What the node does.** Reads the `Add` event, decodes mask and expiry, and enforces
  them, as a new `ActiveKey` variant beside `OnChain` and `Gasless` (§5.3).
- **Expiry uses block time, not message time.** A message's timestamp is chosen by its
  signer, so the node compares expiry with the **consensus block time**.
- **Renewal needs a new key.** A key can be added once and a removed key can never be
  re-added, and expired keys that are not removed still count toward `maxKeysPerFid`
  (**inference** from the registry's add rule; confirm in test). So: rotate to a fresh
  key, remove the old one, and set the cap high.
- **Scope vocabulary** is Farcaster's message types, at most 16 per key (**pinned**).

### 3.4 The fee contract (D3, D10)

`FeeVault` implements the small interface the gateway uses: `rent(fid, units)`
payable, `unitPrice()`, `price(units)`. It has a **fixed ETH price** set by the owner
under the timelock, **no oracle, no capacity and no expiry**. The gateway pays it on
registration.

- **Sponsoring.** A gateway call needs the price as `msg.value`, and a paymaster covers
  gas but not value. So a sponsor **pre-funds the smart wallet's address** (it is
  deterministic before deployment) and the wallet's first user operation registers.
  For an ordinary owner, the sponsor calls `registerFor` with a signature.
- **Sybils.** The gateway is permissionless, so the fee is the only on-chain gate. A
  price near zero allows unlimited accounts, each with its own quota. The price is set
  after measuring Base fees (unread); the other defences are off-chain: sponsor caps,
  and Home's ranking hiding strangers by default (§7).

### 3.5 Links (D2, D12)

`LinkRegistry`, events plus per-account nonces. Exact definition:

```
EIP-712 domain: name "Home LinkRegistry", version "1", chainId, verifyingContract
LinkClaim(uint256 id, bytes32 network, bytes foreignId, uint8 proofType,
          bytes32 proofHash, address custodyAtClaim, uint256 nonce, uint256 expiry)
claim(LinkClaim c, bytes proof, bytes signature)
    // proofHash must equal keccak256(proof); id must equal idOf(signer);
    // signature checked with the contract-wallet-aware library
revoke(uint256 id, bytes32 network, bytes foreignId, uint256 nonce, uint256 expiry, bytes signature)
event LinkClaimed(uint256 indexed id, bytes32 indexed network, bytes foreignId,
                  uint8 proofType, bytes proof, address custodyAtClaim)
event LinkRevoked(uint256 indexed id, bytes32 indexed network, bytes foreignId)
```

- **The account is derived from the signer** (`idOf(signer)`), not supplied, so one
  cannot claim for another account, and a registration and a claim can share a
  transaction.
- **The proof hash is signed**, so a relayer cannot swap the proof and burn the nonce.
- **`foreignId` has one canonical encoding per network:** for Farcaster, eight
  big-endian bytes of the account number; for others, defined with the proof type.
  Anything else is ignored by the resolver.
- **Claims cost nothing to read and little to write**, so a flood of false claims
  names a verification-cost attack: the resolver verifies at most the first few claims
  per foreign id and caches negatives (§4).

Whether an attestation standard on Base should replace this is unresolved, because
whether it stays a predeploy after Base's stack change is unknown (**web**).

### 3.6 Governance, stated truthfully (D11)

What the first draft called "no power over accounts or keys" was wrong. The actual
surface, from the reused contracts (**pinned**):

| Power | Held by | Effect | Mitigation |
| --- | --- | --- | --- |
| `KeyRegistry.setIdRegistry` | owner, **cannot be frozen** | repoint the registry's id source, then add or remove keys on any account | the owner is a **wrapper contract** that does not expose it, behind a timelock |
| `KeyRegistry.setKeyGateway` | owner, until frozen | choose who may add keys | set and **freeze at deploy** |
| `IdRegistry.setIdGateway` | owner, until frozen | choose who may register | set and **freeze at deploy** |
| `setValidator`, `setMaxKeysPerFid` | owner | enable a key type; raise the cap | exposed through the wrapper with an allowlist: only metadata type 2 |
| Pause | guardians | **blocks transfer, recovery, key add and key remove** while paused; **only the owner unpauses** | few guardians; an unpause path in the wrapper; accept this as a liveness risk |
| Migrator window | the migrator on **both** `IdRegistry` and `KeyRegistry`; the functions work only **while the contract is paused**, and both deploy paused | bulk register, reset and add keys without validation, until the contract is marked migrated and a 24 hour grace period passes; **pausing a contract that was never marked migrated returns these powers** | set the account counter, call `migrate()` on both while paused, wait 24 hours, then unpause. The bulk key add uses key type 1 and metadata type 1 and still needs a registered validator, which we never register, so it reverts |
| `SignedKeyRequestValidator.setIdRegistry` | its owner | change the registry it trusts | do not enable it as a key validator; use only as a library |

Our own contracts (`FeeVault`, `ScopedKeyValidator`, `LinkRegistry`) follow the same
rule: owner functions only through the wrapper, and a timelock on any parameter.
Ownership could later be **renounced** after configuration, trading the ability to fix
bugs for immutability; that is a decision for after audit.

---

## 4. Link resolution (exact)

A link between account `A` and a foreign identity `F` is **verified** at time `t` iff
all of these hold at `t`:

1. A `LinkClaimed(A, network(F), F, ...)` event exists, unexpired, with no later
   `LinkRevoked` for the same triple.
2. **The owner of `A` has not changed since the claim.** The resolver records the owner
   at claim time; a later transfer or recovery of `A` makes the link "needs
   re-confirmation" until the new owner signs again.
3. The foreign proof verifies for its type, against the foreign network's **current**
   state, **and the foreign custody is the one recorded in the claim**:

| Proof type | Proof | Verified by | Notes |
| --- | --- | --- | --- |
| 1 Farcaster sign-in | a SIWE message and signature, bound to the owner (§6) | the signature, then custody of `F` on Optimism equals `custodyAtClaim`, or the signer is a valid auth address **and** custody is still `custodyAtClaim` (**pinned**) | the only type that may **spend** a link |
| 2 Farcaster verified address | none stored | the fid's public verifications include the owner address of `A`, and the claim names that fid | proves "that address is attached to the fid", **not** "the claimant controls the fid"; display only; fails for Base-only smart wallets |
| 3 Hypersnap native | a signature over the claim by the native account's custody key | the node's registry | the signed bytes are the EIP-712 hash of the claim |
| 4 Bluesky (later) | a repository record naming `A` | the DID document and the repository | recovery keys must be plain keys |

4. If several accounts claim the same `F`, the resolver checks claims **earliest first,
   at most the first five**, and the earliest that verifies wins. A foreign transfer
   changes custody, which fails rule 3 until re-claimed.

Two facts shape this. A transfer of a Farcaster account moves custody but **leaves its
keys and verifications in place** (**pinned**), so an old auth address or verified
address can still look valid; only the recorded custody catches that. And a Coinbase
smart wallet lets any owner add or remove owners (**pinned**), so "controls the address"
is weaker for shared wallets.

**Results:** `verified now`, `verified, checked at <time> (stale)`, `needs
re-confirmation`, `one half missing`, `revoked`. Home treats only the first as linked,
caches a verified result briefly, and **requires a fresh type 1 proof in the same
session** before any action that spends the link, such as adopting follows. The
**recovery address** at registration is the user's own, or zero; never Home.

---

## 5. Data plane

### 5.1 Why a Hypersnap fork (D6)

| Option | Cost | Why not |
| --- | --- | --- |
| **Hypersnap fork, small validator set** | a node patch (§5.3) and running validators | chosen |
| Snapchain fork | the same, without the `/v2` layer, the relay or the quota | more code to rebuild; Home's adapter wants the `/v2` shapes |
| Bluesky-style servers and a relay | new servers, a relay, an indexer, a new data model | does not reuse Home's adapter; cannot join Bluesky (two blessed identity methods, **pinned**) |
| Gossip mesh like early Farcaster | little code | the failure Farcaster left (§1) |

Both node families are GPL-3.0 (**pinned**, earlier pages). The licence obliges us to
give source to anyone we give a binary to; we would publish it anyway, because the exit
rule needs others to be able to run the same node.

### 5.2 What stays the same, and what does not

**Same:** the message format (protobuf, BLAKE3 20-byte hash, Ed25519 signature, a data
cap of 2,048 bytes and 16,384 for ten-thousand-byte casts), the message types, the
conflict rules, the scopes, the `/v1` routes and the `/v2` shapes (**pinned**).

**Not the same, and the first draft said it was:**

- The node's storage keys cut a number to 32 bits (**pinned**), so a message that
  reached a Farcaster node under our number would be looked up as that Farcaster account
  and refused only because the **signer does not match**. "Disjoint ids" is not a
  storage-level guarantee. Our band keeps real numbers below 2^30 from colliding, which
  is the property we need.
- **The fork must be isolated from Hypersnap's network:** its gossip topics are
  `hypersnap/*` and it also subscribes to the legacy Snapchain topics for transition;
  identify and DHT scope by network id (**pinned**). Our fork needs its own network id,
  its own topics and no transition topics.
- **Hypersnap's proof-of-work native registration must be removed**, or it is a free
  sybil path into our network.

### 5.3 The node patch, exact

The first draft listed this as "no new design". The reviewer showed it is new design in
several places.

| Change | Where and why |
| --- | --- |
| **A third chain value and per-contract dispatch.** Add our deployment as a chain and dispatch events by **contract kind**, not by chain | The connector's chain type has two values; on Base it lists only the tier and channel contracts; a `Transfer` on Base is decoded as a channel NFT transfer with account 0, because the code assumes the contracts on one chain are disjoint. Our `IdRegistry` `Transfer` and `Recover` would never become account events (`connectors/onchain_events/mod.rs`, `storage/store/node_local_state.rs`) |
| **Polling decision.** Base contracts are polled every 30 seconds today because a filter call failed there; others stream | registration latency up to the poll interval; decide to stream or poll for ours |
| **Confirmations.** The connector reads the latest block and a note says it should wait for one confirmation | a reorged-away event would stay in our blocks, which breaks "same state, another operator". Read at a finality depth we choose |
| **`ActiveKey::OnChainScoped { scopes_mask, expires_at }`** and the signer lookup rule | `storage/store/account/active_key.rs`; `get_active_signer` accepts any metadata type with key type 1 as unscoped (`onchain_event_store.rs`), so it must require metadata type 2 on our chain |
| **Remove** the Optimism source, native accounts, proof-of-work registration and the native-key encoding | else Farcaster's 3.4 million accounts are first-class and a free sybil path exists |
| **Network id, topics, genesis; drop transition topics** | §5.2 |
| **Link events** `LinkClaimed`, `LinkRevoked` and `GET /v1/links/resolve` | a new event type and route |
| **Validator set.** Static file at first. The on-chain pull that moves the set to a registry **exists in Snapchain only** (`cli/`, `scripts/`), is hard-wired to Ethereum and Farcaster's registry address, and is absent from Hypersnap's tree although its docs still mention it | port and re-point it, or it would adopt Farcaster's validator set |
| **Port the request bounds Snapchain added on 2026-11-30**: HTTP request bodies capped at 4 MiB with a 30 second read deadline, and page size capped at 1,000. Hypersnap at `5d5cd82` has neither bound | without it a public node of ours would let anyone exhaust its memory with one request; Home chunks bulk submissions to stay under the cap (**pinned**) |
| **Quota and storage limits** | Hypersnap's existing settings (**pinned**) |

### 5.4 Validators (D6)

- **Start with one.** The pinned tests run **one validator with two shards** through
  consensus and merge a cast (**pinned**), though a comment in the same file warns that
  single-validator, single-shard runs sometimes commit oddly. That is not a mainnet
  configuration; the first test must be a real one.
- **Then four, not two.** A block commits when validators holding **more than two
  thirds** of the weight sign it (**pinned**). With equal weight two validators need
  both, and three need all three; **four is the first size that survives one failure**.
- **What this centralises:** the ordering of messages, not identity. A validator cannot
  forge a message or change an account; it can delay or refuse messages.
- **Direction.** Independent operators and the validator list published on-chain.
  Hypersnap went from eight keys at its fork to eleven, held by nine operators, by
  schedule about nine days after launch (**pinned**: its configuration, not observed), with stalls and halt fixes before and after (commit
  subjects, not in the shallow pin; its commits of 2026-11-27 still fix a
  consensus input stall).

### 5.5 Running a node: who can do what (the goal)

The aim is that anyone can run a node. With one validator that means different
things for different roles, and the page should not promise more than it can.

| Role | Who can run it at launch | What it needs | What it gives |
| --- | --- | --- | --- |
| **Read node** | anyone | our published genesis, validator-set file, bootstrap peers and a snapshot; **no key and no Base RPC**: it learns registry state from blocks (**pinned**) | the full API, a local copy, writes forwarded to the validator |
| **Verifying read node** | anyone with a Base RPC | the above, plus the patch in §5.7 | proof that the validator has not forged a registry event |
| **Mirror** | anyone | a read node and storage | history that survives the operator; the exit's raw material |
| **Resolver and indexer** | anyone | a read node or the API, a Base RPC, an Optimism RPC | links, who-is-here, feeds |
| **Validator** | us only, until the set widens | a key in the validator-set file | produces blocks |

**Widening the set.** Publish the admission criteria before launch: independent
operator, uptime and hardware, a committed period, and a key added by a dated, public
change to the validator-set file at an announced block height, the mechanism Hypersnap
used for its own change of validators (**pinned**). Move the file to an on-chain
registry later (§5.3). Until then the honest statement is: **anyone can read, verify
and mirror; one party orders**.

### 5.6 The exit drill

The claim that identity is not ours to revoke needs a test that someone other than us
can run. **Exit drill:** from a snapshot at height H and the Base registry state,
start a second one-validator network under a different key at an announced height;
the accounts, keys and messages up to H must be identical, and Home's client must work
against either by changing one endpoint. This is a Phase 0 gate (§9).

### 5.7 Verifying read nodes (new design)

A read node accepts a block's registry events because the validator signed the block;
the consensus code does not re-read the chain, so **one validator decides which
registry events appear** (**pinned**, §5.3). Each event carries the chain id, block
number, block hash, transaction hash and log index (**pinned**), so a verifying node
can fetch that transaction's receipt from Base and compare the log's address, topics
and data with the event. On a mismatch it **stops and raises an alarm**. The reverse
check, **omission**, is a standalone audit that replays Base's registry logs and
compares the resulting account and key sets with a node's at the same height.

So a single validator can **delay or censor** but cannot **forge** without being
caught by anyone running the check. This is the main thing that makes one validator
acceptable, and it is new code.

### 5.8 Quota and the import burst (D7)

The fixed quota is **per account, per node, in memory**: a token bucket of 1,008 an
hour with a **burst of 1,008**, reset on restart, and the project's own document calls
it a guardrail, not a network-wide ceiling (**pinned**). So:

- Adopting 1,000 follows **passes at once**; 2,000 would take about an hour. An
  onboarding allowance is needed only for larger graphs.
- With N independent validators a spammer gets up to N times the quota.
- The real spam controls are the creation fee, sponsor caps and ranking (D10).

---

## 6. Onboarding, step by step (D9)

**The order matters.** The sign-in proof must be bound to the owner, so the owner is
chosen **before** the sign-in, and the sign-in nonce is derived from it.

**Route A: Farcaster app sign-in (the main route).**

| Step | What happens | Who signs | Who pays |
| --- | --- | --- | --- |
| 1 | The reader picks or creates the **owner**: a new smart wallet (address known before deployment) or an address they already control | none | none |
| 2 | Home starts a sign-in with `nonce = keccak(owner, chainId, LinkRegistry address, expiry)` in hexadecimal, our domain, and an `expirationTime` | none | none |
| 3 | The Farcaster app approves; Home receives the SIWE message and signature | the account's custody or auth key | none |
| 4 | Home **verifies it**: signature, domain, expiry, that the nonce equals the hash it derived, custody on Optimism | none | none |
| 5 | One sponsored transaction (the smart wallet's first user operation): deploy, register, add a scoped key, claim the link | the owner | Home's sponsor budget, as the wallet's pre-funded balance |
| 6 | Home shows who is here (§7) | none | none |

**Replay.** The proof is published in the claim. Because the nonce commits to the owner,
the registry and an expiry, anyone who copies the proof for **their own** account gets a
claim whose nonce does not match its owner, which the resolver rejects. The Farcaster
relay still sees the nonce and the result of a sign-in; add that to the threat table.

**Route B: no Farcaster server.** For an owner address already verified on Farcaster,
proof type 2 (display only). It cannot spend a link and does not work for Base-only
wallets.

**Route C: new entrant.** Steps 1 and 5, no link. A Basename gives a readable name.
There is **no sybil gate beyond the creation fee**.

**Failure handling.** If step 5 fails nothing is registered or linked. If the key
expires, posting stops until a sponsored renewal with a fresh key. If the relay is
blocked, self-host the relay from Farcaster's monorepo (it is published, **pinned**) or
use route B.

---

## 7. The graph (D8)

| Mechanism | How it works | What it avoids |
| --- | --- | --- |
| **Who is here** | A bulk check of the reader's Farcaster follows and followers against verified links | showing anyone who has not opted in |
| **Adopt follows** | The device key signs ordinary follow messages for the chosen follows, one per person, in a batch; a **fresh** type 1 proof is required first | a wallet prompt per follow; a new message type |
| **Waiting follows** | A follow to a person who has not arrived targets their shadow id, which is below 2^32, so it stores like any follow, one per target | needing the other person to exist; it is what makes joining worth it |
| **Resolution** | "Followers of A" is follows to A plus follows to the shadow of any verified foreign identity of A | rewriting messages when someone links later |
| **What does not import** | Blocks, mutes, lists and channel follows are not protocol data on Farcaster; Home keeps them and does not pretend they moved | overstating portability |

Nothing is created for a person who did not choose it. A follow to a shadow reveals
nothing that Farcaster does not already publish. Revoking a link removes the shadow's
resolution but not the follows.

---

## 8. Trust model and threats

| Who | Can do | Cannot do | Mitigation |
| --- | --- | --- | --- |
| Our validators | delay or refuse messages | forge a message, revoke an account or key | publish the log; exit to another operator; widen the set |
| The multisig and timelock | change fees and parameters; unpause | repoint the key registry or touch keys, **if** the wrapper holds | §3.6 |
| A guardian | pause, which blocks key and recovery operations | unpause | few guardians; a documented unpause path |
| Base's sequencer | delay a registration or key change | forge one | portable contracts; confirmations (§5.3) |
| Farcaster or Network School | block the relay; change terms; **see sign-in nonces and results**; stop answering | stop proof type 3 or 2; hide public data from other nodes | self-hosted relay; the bound nonce makes a seen proof useless to others |
| Hypersnap | copy our public data; offer the same pitch | revoke our accounts | differentiate on what it lacks |
| A spammer | register many accounts for the fee; multiply quota across validators | exceed the fee gate for free | fee; sponsor caps; ranking |
| A phisher | publish a false claim naming a victim's fid | make it verify: the proof must bind to the claimant's owner and custody | bound nonce; custody at claim |
| A claim flooder | publish many false claims on one foreign id | slow the resolver unboundedly | check only the first five; cache negatives |
| A thief of a device key | sign within the scope until it expires | change ownership | scopes, 90 day cap, owner revocation |
| A reorg | un-happen a registration the node already ingested | | read at a finality depth |

---

## 9. Build order and gates

Each gate is a stop point. Thresholds marked **yours** are proposals.

| Phase | Output | Gate (tests that settle the reviewer's open points) |
| --- | --- | --- |
| 0. Test network | contracts on a **local chain first**, then a Base test network; a node on a **real one-validator configuration** reading them; a smart wallet registers and adds a scoped key; a message is accepted | the node runs on one validator; **two follows to different shadow ids both persist**; an event from our `IdRegistry` on Base becomes an account event; an account at 2^30 + 1 signs with a scoped key; the fee contract registers an account with no feed; an expired key stops signing at block time; **a read node follows with no key and no RPC**; **a verifying node catches a forged event**; **the exit drill passes** |
| 1. Link and resolve | `LinkRegistry`, resolver, proof types 1 and 2, bound sign-in | a real Farcaster account links end to end; a replayed proof is rejected |
| 2. Closed alpha | Home users register, adopt follows, post to both | **yours:** a target number of linked users and of those who post here a week later |
| 3. Open | public registration with the fee and sponsor caps | **yours:** abuse stays within the budget |
| 4. Widen | four or more independent validators; validator list on-chain; mirrors | at least three independent operators committed |

**Pre-gate, before Phase 0 spend:** read Farcaster's "draft roadmap to mainnet" when it
appears (promised in the 2026-11-28 article), and decide whether a Farcaster-run registry
would be linked to, not competed with.

**Stop signals** (set the numbers before starting): too few Home users link; linked
users do not post here; creation costs more than the sponsor will pay; the node cannot
run with a small validator set.

---

## 10. Not verified

- **Nothing was built or deployed.** Every contract and node claim is a reading of the
  pinned code; I did not compile the contracts (their library submodules are empty here).
  This sandbox has a Rust toolchain, Node and Docker, but not Foundry or the protobuf
  compiler; whether they can be installed here is untested, so Phase 0 may need your
  machine.
- **The node findings of the reviewer** about storage keys and the link set key are
  confirmed by reading, not by running a test; phase 0 runs them.
- **A real one-validator network** was not tried; the tests run in process.
- **Whether the reused contracts deploy on Base** (feeds, vanity addresses, constructor
  arguments) was not tried. Farcaster's scripts appear to have bugs.
- **The licences of the imported libraries** are unread.
- **Base's stack change** (February 2026, **web**) is unread: the page is outside this
  sandbox's allowlist. Fees, sponsorship and sequencer terms are unread.
- **Whether Farcaster's app approves sign-in for third-party apps** for every account,
  in particular accounts whose keys live in the Base App, is unknown.
- **The size of the willing audience** is unknown.
- **Farcaster after 2026-12-02.** The 2026-12-01 read missed the Frontier release of 2026-11-28 because it came through the vote page and the app, not the repositories; the fuller read is in [`../research/farcaster-frontier-2026-12-02.md`](../research/farcaster-frontier-2026-12-02.md). Still unread there: the address of the second contract, whether Farcaster's sign-in relay or its approval of third-party keys requires the vote, 22 of the 23 Network Code prompts, and the promised "draft roadmap to mainnet". A roadmap that moves Farcaster's validator set to a neutral chain would change this page's premise.
- **How the sign-in library treats time and nonce** is unread (the library is not in the
  sources).
- **Legal and terms questions** about using Farcaster sign-in to recruit its users, and
  about the AGPL file, were not examined.

---

## 11. Evidence

| Source | State read | Used for |
| --- | --- | --- |
| [farcasterxyz/contracts](https://github.com/farcasterxyz/contracts) (`contracts`) | `58d6b28`, 2026-08-13 | the reusable contracts, the licence headers, the owner and migrator powers, the storage registry |
| [farcasterxyz/snapchain](https://github.com/farcasterxyz/snapchain) (`snapchain`, and `snapchain-1130` for the request bounds) | `3839f06`, 2026-11-23, and `4332f50`, 2026-11-30 | the active-key variants, validation, the whitepaper, the node documentation, the registry pull, the request bounds |
| [farcasterorg/hypersnap](https://github.com/farcasterorg/hypersnap) (`hypersnap-fork`) | `5d5cd82`, 2026-11-28 | native accounts, storage keys, the connector, the quota, the tests |
| The Frontier vote, terms and article | read 2026-12-02 (**web**) | the gate, the deadlines, the stated aims for the protocol; see [`../research/farcaster-frontier-2026-12-02.md`](../research/farcaster-frontier-2026-12-02.md) |
| [farcasterxyz/auth-monorepo](https://github.com/farcasterxyz/auth-monorepo) (`auth-monorepo`) | `ae3dffd`, 2026-03-30 | how a sign-in is verified; the relay server |
| [guy-do-or-die/farcaster-census](https://github.com/guy-do-or-die/farcaster-census) (`farcaster-census`) | as pinned | the counts of accounts, votes and leavers |
| [coinbase/smart-wallet](https://github.com/coinbase/smart-wallet) (`coinbase-smart-wallet`) | as pinned | owners can add and remove owners |
| Earlier pages | see each | the interoperability design, the Bluesky model |
