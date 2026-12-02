# Farcaster Frontier, the second social smart contract, and the state of Farcaster and Hypersnap on 2026-12-02

The question was: Balaji created "Farcaster Frontier, a real money testnet" and a
second social smart contract that people need to sign; what is all of this, and what
is the state of the Farcaster protocol and Hypersnap today? Written 2026-12-02 from
the primary text of the vote, the article and the terms, from the production app's own
code, and from every repository at its head. It updates the architecture in
[`../design/registry-architecture.md`](../design/registry-architecture.md) and the
earlier reading in [`both-networks.md`](both-networks.md) and
[`hypersnap.md`](hypersnap.md).

How to read the evidence. **pinned** means a claim is checked by
`scripts/audit-protocol-claims.mjs` against a named commit. **web** means it was read
from a published page or from the production app's code on 2026-12-02 and cannot be
re-checked offline; the audit lists each with the address to re-read. **inference**
means my reasoning from those. Section 9 says exactly how the web material was read,
and one caveat about that belongs to you.

---

## 0. The short answers

**What happened.** On 2026-11-28 Network School, which bought Farcaster's app and
protocol repositories from Neynar on 2026-10-15, declared Farcaster "a real money
testnet" and called the release **Farcaster Frontier**. It asked users to do four
things: move wallet balances above $100 out of the app, download or delete old direct
messages, report security bugs, and **read new terms and sign a second "social smart
contract"** (**web**, §1, §3).

**What the second contract is.** A signed, onchain vote on Base, recorded as an NFT in
the signer's Farcaster wallet, that accepts the new Terms of Use, the Network Code
moderation rules and a "real money testnet" waiver of claims. The first contract
(October) accepted the Network School conduct rules. The second says it "includes all
prior social smart contracts". Declining it, or being restricted under the Network
Code, makes an account **read-only in the Farcaster reference client only**. Keys,
wallet, casts and followers stay as they were (**web**, §2).

**What it does not change.** The protocol. Every protocol repository moved only by
dependency bumps, CI and one request-size hardening since I last read it, and the
open-source client contains none of the vote code (**pinned**, §4). The restriction
sits in Farcaster's own client servers, and the terms say so in terms (**web**, §5).

**What it changes for us.**

1. A new class of person exists who can use Farcaster fully through any other client
   but not through Farcaster's: those who decline, those who are restricted, and those
   who will not accept a waiver. They are the first audience for a sign-in with
   Farcaster path (§7).
2. Anything of ours that calls Farcaster's client APIs is now on notice. Farcaster
   says it is shutting down undocumented access and merging its API with Neynar's, and
   the new terms forbid undocumented endpoints and let the company block any client at
   any time (§5, §7).
3. The Farcaster wallet and direct messages are being wound down on a date: 2026-12-05
   23:59 UTC. Neither is something to build on (§3).
4. Farcaster now says openly that its validator set is "essentially centralized" and
   that it is "looking into ways to host it on a credibly neutral chain", which is
   close to what our architecture proposes. This is the largest strategic fact in the
   page (§4, §7).

**What I could not read.** The address of the second contract is not in the public
code; the app is given it when a user signs. The Network Code's 23 rule prompts were
read only in outline. Whether Farcaster's sign-in relay requires the vote is unknown.
Section 8 lists the rest.

---

## 1. What happened, in order

| Date (2026) | Event | Source |
| --- | --- | --- |
| 10-09 | Network School's Singapore conference; backers value it near $2 billion in a round led by Polychain | web, Nodes Digest #35 |
| 10-15 | Network School acquires "the Farcaster app, the protocol repositories, and related products" from Neynar; said it will rebrand the protocol "Network State Protocol"; first social smart contract (conduct rules, read-only if declined); Neynar's two co-founders leave | web, Rish's cast quoted by Kiwi News 10-18; Nodes Digest #35, 10-20 |
| 10-30 | Security-patch commits across Farcaster's repositories (code-scanning finding NS-2162) | git history |
| 11-01 | "Farcaster protocol update announced in a private group chat": headline only, no text read | web, Kiwi News 11-01 |
| 11-28 19:24 UTC | Balaji Srinivasan (fid 37) posts the article "Farcaster Frontier: A Real Money Testnet", as a published long-form article, with the vote | web, article published 1795893889 s; at reading 222 likes, 81 recasts, 18 replies, 3,100 views |
| 11-29 | Adrienne Shulman's reading of the vote, terms and article | web, Substack |
| 11-30 | Terms of Use "Last Updated: November 30, 2026"; Balaji revises them to say the right to disable accounts applies to the app layer, not the protocol | web, terms; Shulman's update note |
| 12-05 23:59 UTC | Wallets above $100 become withdraw-only; unarchived DMs go offline | web, vote page, §3 |
| end of 2026 | DMs held in "archival storage" are permanently deleted | web, vote page |

I did not find an official Farcaster statement of a date for the end of the testnet.
The terms say it ends when the company "announce[s], within the Services, that the
Testnet Period has ended", and that "this environment may persist for weeks, months or
even years".

---

## 2. The second social smart contract

### 2.1 What it is, from the page and the code

The vote page (key `network-school.vote`, version 1084 when read) is titled
"Farcaster Frontier: A Real Money Testnet" and says, in its fourth request: "You'll
need to vote for this social smart contract to keep posting in the Farcaster reference
client. If you don't, however, your account stays accessible in read-only mode, and
your keys, wallet and onchain data remain yours." The app's notice bar names it:
"Sign social smart contracts for major releases. Social Smart Contract #2." The app's
copy labels the October contract "Social Smart Contract #1: Farcaster Network School"
and this one "Social Smart Contract #2: Farcaster Frontier", with the description
"Includes all prior social smart contracts" (**web**, production bundle).

The terms define it: "each onchain vote or signature, offered in the App, by which you
may accept (opt in to) or decline (opt out of) these Terms, the Network Code or other
rules we present, together with any onchain token, such as an NFT, that records it."
They add that the token "is evidence of your acceptance. It is not the acceptance
itself": burning or transferring it does not undo the acceptance, and the company "may
log you out and require you to sign again" (**web**, terms).

### 2.2 The mechanism

| | Contract 1 (October) | Contract 2 (Frontier) |
| --- | --- | --- |
| Chain | Base (8453) | Base (8453); Base Sepolia (84532) is also allowed |
| Address | `0x4ecfEd276c566AeB49Da1f3A888E8Dbb7263028D`, in the app's code | Not in the code. The server returns it with the signing request |
| Signed data | EIP-712 `OptIn(fid, to, deadline, generation, agreement)`, domain "Network School Farcaster client" v1; `agreement` is the IPFS id `bafkreidd42t6fegjniiheqj2omiucv222sjqhprokfiqdufd5xxmdcfxt4` | EIP-712 `Mint(fid, seriesId, contentHash, to, deadline, generation)`, program "sla-v2", series 0, domain version "1"; `contentHash` is the SHA-256 of the canonical agreement text, so the signature binds to the exact words |
| Token id | the fid | `(seriesId << 64) \| fid` |
| Who signs | the Farcaster wallet attached to the fid ("Your Farcaster wallet is needed to sign") | the same; the app throws an error if the typed data names another wallet; behind a feature flag named `sla-v2-signing` |
| Server calls | `/v2/opt-in/authorization`, `/confirm`, `/mint`, `/votes`, `/opt-out`, `/following-stayed` | `/v2/credentials/authorization`, `/v2/credentials/mint` |

(All **web**, from the production bundle `index-D_eCPIDY.js`, 5,176,356 bytes, SHA-256
prefix `e9b9ae2f9f131c7b`. A later deploy will rename it.) The vote page says "You sign
the social smart contract with your key. Your vote is stored as a signed record", and
the bundle shows the signed message then goes to the company's server to be minted
(**inference**: the company submits the transaction; I did not see who pays gas).

The signature is over text and a hash, not over a rule that code enforces. Nothing
onchain stops an unsigned account from doing anything on Farcaster's protocol. The
contract is a **receipt** the company's servers consult.

### 2.3 What the server gates

The server reports each account's `optInStatus`: `opted_in`, `opted_out`,
`moderated_out` or `pending`. The app refuses 22 named actions until an account is
opted in: likes, recasts, deleting a cast, follow and unfollow, sending a direct
message, creating a group chat, editing a profile, changing a username, adding,
removing or changing a verified address, removing a connected account, and starting an
audio room. (**web**, bundle.) The cast of a new post is gated too, by the vote
page's own words. Everything is checked by the company's servers; none of it touches
the Snapchain messages an account has already published.

An account that is `moderated_out` is read-only for a different reason: "after
reviewing your past posts, we've set your account to read-only within this client."
The text offered to such users says: "Your account, casts, and followers remain yours,
and you can keep using them in any other Farcaster client. You can also take the open
source client and run your own version." Appeals go through a form, on two grounds:
the moderation was in error, or it was warranted but the user will change their
behaviour (**web**, `moderation.restricted`).

### 2.4 What the contract says

By signing, a user "recognize[s] that Farcaster is a real money testnet and that you
waive all claims, to the maximum extent permitted by applicable law", and accepts the
terms, the privacy policy and the Network Code (**web**, vote page). The terms are the
operator's: NS0 PTE LTD of Singapore, doing business as NS, Network School and ns.com;
Singapore law; an arbitration clause (**web**, terms). They treat "Farcaster" as the
protocol, the website, the apps, the APIs of farcaster.xyz **and neynar.com** and the
data to run them, "taken together as a whole" as one testnet, while saying this "does
not mean that we own or control the Farcaster Protocol".

---

## 3. What users are asked to do, and by when

| Ask | Deadline and detail | Source |
| --- | --- | --- |
| Move wallet balances over $100 to an external wallet | After 2026-12-05 23:59 UTC, wallets over $100 are withdraw-only (trading, buying and deposits paused); the web wallet is deprecated; the wallet is "non-custodial", needs FaceID above $50, and is "uninsured" | web, vote page |
| Download or delete old DMs | DMs not saved or deleted by 2026-12-05 23:59 UTC go offline; new DMs are kept at most seven days; offline DMs stay in archival storage "until the end of the year", then are permanently deleted; DMs "aren't yet native to the protocol", they are encrypted blobs on the company's servers | web, vote page |
| Report security bugs | `farcaster.xyz/~/security`; bounty offered; undocumented access to reference-client APIs being shut down; Farcaster and Neynar APIs being merged; "anyone who isn't a user of the reference client can still use the protocol level APIs, which we will be expanding" | web, vote page |
| Read the terms and sign | needed to keep posting in the reference client | web, vote page |

Discrepancy: the article's one-line summary says DMs must be handled "by Dec 2,
11:59pm UTC"; the same article's later text and the vote page say Dec 5. I take Dec 5.
Today is Dec 2.

What users are promised: "an open platform", meaning open-sourcing "almost everything:
not just the protocol, but the server and the web/iOS/Android clients"; and, "with no
promises", that "if we are able to issue a digital asset (and we are gaining the
authority to do so), we'll likely take helpful participation by real humans in the
testnet into account" (**web**). The terms define a "Reward" to include a "points,
airdrop, commendation, ranking" and say a Reward may be "reduced, delayed, withheld or
not awarded for any reason".

---

## 4. The protocol and the code, at their heads

### 4.1 Nothing in the protocol repositories changed with this

| Repository | Pin read earlier | Head 2026-12-02 | What moved (pinned) |
| --- | --- | --- | --- |
| Snapchain | `3839f06` (11-23) | `665c680` | 11-25 a warning fix for read-node peers; 11-30 request-size bounds on the public RPC and HTTP APIs (with a trie helper and tests); 12-01 a publish-workflow restriction and a cross-spawn bump; version still 0.17.0 |
| Contracts | `58d6b28` (08-13) | `9894509` | two CI commits only (11-04) |
| Protocol specification | `aa6bdfb` (06-18) | `5a84018` | one CI commit (10-30) |
| Auth monorepo | `ae3dffd` (03-30) | `48eb5f5` | security-dependency bumps (10-30, 11-09) |
| Docs, miniapps | 04-07, 08-04 | `12d870a`, `370d7da` | security-dependency bumps (11-09) |
| Hub monorepo | not pinned | `486776e` | not read |
| Reference client | `d170e89` (11-27) | `d170e89` | unchanged |

The open-source client holds **none** of the vote code: no `optInStatus`, no
`/v2/opt-in`, no `network-code` anywhere in its applications or packages. The
production app has all of it, so **what is published is not what is deployed**. The
company's own words are that open-sourcing the apps and servers is the "first step"
(§3), so this gap may close; today it has not (**pinned**, `d170e89`).

### 4.2 What the article says about the protocol (web, quoted)

- "Right now the validator set is essentially centralized, but we're looking into ways
  to host it on a credibly neutral chain, now that blockchain scaling is largely a
  solved problem."
- "We aim for the whole stack to ultimately be open source; this includes the server
  code currently at farcaster.xyz and neynar.com, and the client code for the iOS and
  Android clients, along with the already open source protocol. [...] We are looking
  into a possible AGPLv3 license."
- "this is the first step on the path to a decentralized and secure mainnet, where
  anyone can run not just their own client but their own server." A "draft roadmap to
  mainnet" is promised for a future post.
- "We also expressly do not want 'reference client' dominance, but we want many
  clients for different communities on the Farcaster protocol."
- The new model is "polycentralized": a decentralized protocol under "demilitarized"
  clients, each moderated, with free exit between them.

### 4.3 The terms on forks and protocol changes (web)

"While the Company is the lead developer of the Farcaster Protocol, the Company is not
responsible for the actions of any third-party validator, node operator or client. We
may decide, in our sole discretion, whether and how to support any fork or protocol
change." That is the sentence that matters for Hypersnap and for us: the operator of
the reference client keeps the right not to honour a fork.

---

## 5. The terms, for anyone who builds on Farcaster

All **web**, Terms of Use "Last Updated: November 30, 2026", 97,401 bytes as read.

| Clause | What it says | Why it matters here |
| --- | --- | --- |
| Moderation scope | The right to disable any account "applies only to Accounts hosted by the Company ... It is moderation by our client and servers, not at the level of the Farcaster protocol", and does not touch keys, assets or published messages | Confirms the restriction is a client matter |
| Prohibited conduct | No access to the Services "through undocumented or private API endpoints, or through any client or interface we have not provided or authorized"; no spoofing of headers or user agents; no reverse engineering of the app; bots only "through documented APIs under their terms or the Farcaster Protocol" | Anything of ours that calls the reference client's API must use only documented endpoints |
| Scope of the Services | "Farcaster API" includes "the Neynar APIs" | Neynar's APIs are now the same counterparty and the same terms |
| Blocking | The company "may restrict, rate limit, or block access to the Services by any client, application, script, or integration at any time, with or without" notice | Any dependency on Farcaster's API can be cut |
| Carve-out | Sections 7.1 and 7.2 do not restrict "your use of the Farcaster Protocol", of documented APIs under their terms, or of open-source licences on published code | Posting through our own client to a node is outside the terms |
| Testnet | alpha, may be "attacked, compromised, interrupted or discontinued at any time"; "our roadmap and public statements describe intentions, not commitments" | Do not plan on the roadmap |
| Content licence | a "perpetual, irrevocable, non-exclusive, transferable, worldwide, royalty-free" licence, with sublicensing, to use, modify and distribute user content "in connection with operating and providing the Services". Shulman says it outlives deletion; I did not check that clause | Relevant to a migration message |

The Network Code (version 828 when read) is a set of 23 prompts, in four groups: seven
post commendations, three account commendations, seven post charges and six account
charges. The company says an "open weights AI model applies the Network Code to every
post and account", with three tiers of offence: felonies (bans), misdemeanours
(suspensions), infractions (warnings), and that it wants "uniform rule-of-code". It
also says "there will be some manual judgment calls". I read the framing and one
sample rule, not all 23 (**web**).

---

## 6. Hypersnap on 2026-12-02

### 6.1 The code (pinned)

The repository `farcasterorg/hypersnap` is at `5d5cd82` (2026-11-28), version 0.17.22,
unchanged since my last reading. Since 11-12 the commit subjects are overwhelmingly
stability and operation, not features: consensus-halt fixes ("various consensus halt
sources", "restarting round from previous block causes halt", proposal recovery,
shard-0 event catch-up), faster catch-up for read nodes, streaming and size-bounded
snapshots, a rate limiter for messages (`feat: rate limiter`, 11-15), a cache for
`GetInfo` statistics, a raised open-file limit, notification fixes, and "vendor
malachite, upgrade libp2p, align relevant snapchain fixes".

**Validator set.** `validators.toml` holds 19 entries. The genesis entry has 5 keys for
all three shards. Entries for the three shards then grow from 5 to 6, 7 and, at the
fork on 2026-11-12, to 8 ("eight validators collected in issue #51"). The newest
entries, one per shard, have **11 keys each**, effective at heights 50,971,518
(shard 0), 51,639,354 (shard 1) and 51,481,322 (shard 2). The newest set of each shard holds the same
11 keys. I did not observe the chain, so I cannot say those
heights have been reached (**inference**: at about one block a second from the heights
reported on 11-07, they probably have). A validator-set change is a coordinated edit
to a file, not an onchain registry.

**What is in main and what is a proposal.** Native registration with proof of work
(`src/native_registration.rs`, "hashcash") and a message relay (`src/shuttle/relay.rs`)
are in main. hypersnap.org lists as **open proposals** on 11-06: PR #61 (a validator
set change), PR #62 (a bidirectional relay and gossip cutover), PR #63 (free,
hashcash-gated native onboarding, native fids from 2^32, replication through shard 0)
and PR #60 (portable pinned casts, a new message type 15). I could not tell from git
whether each was merged, closed or squashed; none of their head commits is an
ancestor of main (**pinned**, **inference**).

### 6.2 The public site (web, and stale)

`hypersnap.org` is "an independently maintained portal" by Felirami / Arca, not an
official project site. Its editorial review is dated **2026-11-07** and reviewed main
`c0ce1755`; its network page last sampled the public node on 11-07 and reported
version 0.16.0, 914.5 million messages, 743 GB, three shards (heights about 50.0 to
50.7 million) and 3,358,005 fid registrations. Those numbers are 25 days old and the
source version has since moved from 0.16.0 to 0.17.22; I did not reach the
node, so I do not know today's figures. Its requirements: 4 vCPU, 16 GB of RAM, 1.5 TB
of storage, ports 3381 (HTTP), 3382/udp (gossip) and 3383 (gRPC).

### 6.3 The $SNAP token (web, treat with care)

The site now carries a "$SNAP token guide". It says an Ethereum token named
"Hypersnap (SNAP)" is listed at `0x49B5a631F54927c0007232844f06FE18cbf69786`, that the
listing "does not, by itself, verify the issuer or establish it as the adopted native
network asset", that the guide "has not independently verified the distribution or
bridge", that "the sources reviewed ... did not establish a reliable total-supply cap
or allocation breakdown", and that tokenization pull requests #13 and #34 are open and
unmerged. It asks you to connect no wallet. I treat this as unverified and unofficial.
Nothing in our plan depends on it, and nothing should.

### 6.4 The relation between Hypersnap and the new owner

I found **no statement** from Network School about Hypersnap, and Hypersnap's pages
say nothing about the new owner. The terms' sentence that the company may decide
"whether and how to support any fork" (§4.3) is the only relevant text. I do not know
whether Farcaster's apps will ever read Hypersnap, or the reverse.

---

## 7. What this means for Home and the architecture

| Fact | Effect | What to do |
| --- | --- | --- |
| The vote gates only Farcaster's own client servers, and the terms say so | A Home client that posts straight to a node is not gated and is permitted by the terms' carve-out | Keep the protocol path as the only path that must work |
| People who decline, or are restricted, keep every right except the reference client | A new, self-selected audience for sign-in with Farcaster, and an honest pitch: "you can use another client", which Farcaster's own copy says | Record it as a hypothesis, not a number; the size is unknown. Restricted accounts include genuine abusers, so Home needs its own policy before recruiting them |
| A third-party census counted 24,578 holders of the first contract (the address in the app's code) at Base block 52,840,567, 2026-10-20, and its token id is the fid | No equivalent count exists for the second contract: its address is not public | Do not size the audience until the address is known; do not probe chains from this sandbox |
| Reference-client API access is being narrowed and merged with Neynar's, and the terms let the company block any client | The signed-key-request and channels routes in `docs/operations/plugging-into-snapchain.md` rely on `api.farcaster.xyz`, which is documented but is the company's to withdraw | Mark those routes optional in the architecture; make the protocol-level path (a node's HTTP API) the default; never use the undocumented `client.farcaster.xyz` routes in anything Home ships |
| The wallet is withdraw-only above $100 from 12-05 and the web wallet is deprecated | Confirms the earlier advice not to build on Farcaster's embedded wallet | Nothing new; `messages-and-wallet.md` already says use the user's own wallet |
| DMs are server-held, kept seven days, and offline for old ones from 12-05 | Confirms Farcaster DMs are not a base for Home messaging | Nothing new |
| Farcaster says its validator set is centralized and may move "to a credibly neutral chain" | The same design space as our proposed registry and one-validator node: they may do it themselves, on a chain we cannot predict, and with a licence not yet chosen | Add a gate to the build order: before any Phase 0 spend, re-read Farcaster's "draft roadmap to mainnet" when it appears; keep the architecture additive so that a Farcaster-run registry can be linked rather than competed with |
| The company may decline to honour any fork | A fork's accounts may never appear in Farcaster's apps | The "link, do not copy" rule already treats foreign networks as read-only evidence; keep it |
| The possible digital asset rewards "helpful participation by real humans" on the testnet | A reason for users to stay on the reference client, which raises the cost of our pitch | Treat the audience estimate as lower, not higher, until the asset's terms are known |
| Hypersnap's validator set is a hand-edited file with 11 keys per shard | One validator at launch for Home is a smaller version of the same trust model; nothing new, but the comparison is now concrete | Cite it when explaining the validator plan |

I made no change to the proposed accounts, keys, link registry or node patches: nothing
in this page contradicts them. I added the gate and the optional-route notes above to
the architecture page's open items and its list of what was not verified.

---

## 8. Not verified

- **The address of Social Smart Contract #2.** It is returned by the server when a
  user signs. I did not log in and did not query any chain, so I have not seen the
  contract, its owner, its token count or its metadata.
- **Whether sign-in with Farcaster (the relay) requires the vote**, and whether the
  app approves third-party signer requests for an account that has not signed. Earlier
  readings said the production API refused writes without opt-in; I did not test it.
- **All 23 Network Code prompts.** Read in outline only.
- **The text of the privacy policy** (35,000 bytes was fetched; I read none of it).
- **The "Network State Protocol" rename.** Reported on 10-20. The app's code has no
  occurrence of the new name, and the terms keep calling the protocol the Farcaster
  Protocol. I do not know whether the rename was dropped or is still to come.
- **The Nov 1 "protocol update announced in a private group chat."** A headline only.
- **The claim, from one search result, of a roughly $31 million loss on Solana on 11-27
  that prompted the security work.** I found no source for it, and the article says
  "we aren't releasing it in response to any specific event" and "we have no known
  compromises". I discount it.
- **Hypersnap's live state**: version, heights, validator participation, and whether
  PRs #60 to #63 are merged. Its public node is outside this sandbox's allowlist and
  the portal's snapshot is from 11-07.
- **Base's own announcements.** `blog.base.dev` is allowed but did not respond.
- **The Gensler-era and other history in the article** I did not check; I quote it only
  as the company's statement of its aims.

---

## 9. How the web material was read, and a caveat

The vote, article, Network Code, terms and privacy policy are not static pages: the app
fetches their text from Farcaster's client servers and renders it in the browser, so the
pages themselves return an empty shell. I read them by calling the same public,
unauthenticated content routes the logged-out web app calls
(`/v2/network-code/content`, `/v2/user-cast`, `/v2/user-article`), and I read the app's
public JavaScript bundle for the contract definitions, the list of gated actions and
the interface text. I did not log in, send a write, or touch any chain.

**The caveat:** the terms forbid accessing the Services "through undocumented or
private API endpoints" and reverse engineering the app. These routes are not in the
published API documentation. I read public text, once, with no account, but it is the
kind of access the terms prohibit. I did not add any of it to the audit script or the
continuous checks, and nothing Home ships should call these routes. If you would
rather this research had not been done this way, say so and I will remove the contract
details from this page and keep the quotations from the public pages.

| Material | Read | Size and fingerprint |
| --- | --- | --- |
| Production bundle `index-D_eCPIDY.js` | 2026-12-02 | 5,176,356 bytes, SHA-256 prefix `e9b9ae2f9f131c7b` |
| Terms of Use, version 1090 | 2026-12-02 | 97,401 bytes, prefix `8868a9ea72ff` |
| Vote and Network Code content (3 entries) | 2026-12-02 | 76,020 bytes, prefix `621f85b624e9` |
| Article body | 2026-12-02 | 30,379 bytes, prefix `b019caadd9e1` |
| Nodes Digest #35 and #36 to #41, Kiwi News digests 10-18, 11-01, 11-29, Shulman's post, hypersnap.org (home, about, updates, network, run a node, $SNAP) | 2026-12-02 | no fingerprint kept |

## 10. Evidence

Pinned sources and the claims that read them are in
`scripts/audit-protocol-claims.mjs` under "Farcaster Frontier, 2026-12-02". The
web-only items are listed at the end of that script's report with the address to
re-read: the vote at `farcaster.xyz/~/vote`, the terms at `farcaster.xyz/~/terms`, the
Network Code at `farcaster.xyz/~/code`, the article at
`farcaster.xyz/balajis.eth/0xa871f041`, and the digests named in section 1.
