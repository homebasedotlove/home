# home

A Farcaster client built on one bet: **you should be able to change anything,
and you should never have to go looking for the switch.**

The protocol already made your social graph portable. Your *taste* — the
accumulated work of teaching a client what you want to see — is still locked in.
Home is an attempt to unlock it.

## Where things are

| | |
| --- | --- |
| [`docs/research/`](docs/research/reference-client-audit.md) | What the reference client leaves on the table, with citations |
| [`docs/research/protocol-mechanics.md`](docs/research/protocol-mechanics.md) | Why identity is on OP Mainnet, how a cast reaches Snapchain byte by byte, and how a client reads, writes and subscribes |
| [`docs/research/client-landscape.md`](docs/research/client-landscape.md) | How third-party clients are actually built, what the template repository is, how dominant Neynar is, and what a zero-cost client can and cannot do |
| [`docs/research/hypersnap.md`](docs/research/hypersnap.md) | Running a client on Farcaster versus on Hypersnap: what the fork is in code, where it says it is going, four data sources compared, Opencaster versus the reference client, and what it means for Home |
| [`docs/research/both-networks.md`](docs/research/both-networks.md) | Being a Farcaster client and a Hypersnap client at once: what changed after the Network School deal, what "both" means today and after a pivot, the code changes it implies, and a watch list |
| [`docs/research/optimal-design.md`](docs/research/optimal-design.md) | **The design, as of November 2026:** what changed, five options compared, eleven decisions each with its evidence and what would overturn it, the revised build order, and what was validated |
| [`docs/research/messages-and-wallet.md`](docs/research/messages-and-wallet.md) | **Adding messages and a wallet:** why Hypersnap cannot carry messages and what "Hypersnap for messages" can mean, Quorum against XMTP against Farcaster's inbox, what a Coinbase Smart Wallet can and cannot sign for a Farcaster account, and a recommendation for each with what would overturn it |
| [`docs/research/base-fork-feasibility.md`](docs/research/base-fork-feasibility.md) | **Forking Farcaster or Hypersnap onto Base:** what is on-chain today, four things "on Base" could mean, what exactly would be on-chain, how three networks stay readable together, what keeps validators decentralized, and why the recommendation is a registry on Base rather than a third network |
| [`docs/research/validation-2026-11-25.md`](docs/research/validation-2026-11-25.md) | **Validation of everything above, 2026-11-25:** how it was checked, the errors found in earlier pages and fixed, what five independent reviewers found, and a register of what cannot be known without live access, each with the read-only command that would settle it |
| [`docs/research/base-protocol-bluesky-and-storage.md`](docs/research/base-protocol-bluesky-and-storage.md) | **Our own protocol on Base, Bluesky, and storage practice:** the four layers every social protocol has, how Bluesky's AT Protocol works end to end (DIDs, repositories, the PDS, relays, AppViews, mirrors), the common way this data is stored, three things "rebuild on Base" could mean with what each costs, and a recommendation |
| [`docs/research/farcaster-frontier-2026-12-02.md`](docs/research/farcaster-frontier-2026-12-02.md) | **Farcaster Frontier and the second social smart contract, read from the primary text on 2026-12-02:** what the Base vote is and what it gates, the 12-05 deadlines, what the terms say to anyone building on Farcaster, what did and did not change in the protocol repositories, Hypersnap's state and its unverified $SNAP token, and what it means for Home |
| [`docs/research/interop-layer-on-base.md`](docs/research/interop-layer-on-base.md) | **A social interoperability layer on Base:** why "link, do not copy" is the form that works, how a link is proved on each network, what belongs on Base, three routes for new entrants, the hard problems, and a build order in which each step needs nobody's permission |
| [`docs/design/registry-architecture.md`](docs/design/registry-architecture.md) | **Architecture for a Base-rooted network that grows from Farcaster sign-in:** the four planes, twelve decisions with what would flip each, the reused contracts and the one new key type, link resolution rules, the exact node patch, onboarding steps, the graph mechanics, threats, and a gated build order |
| [`docs/design/experience-walkthrough.md`](docs/design/experience-walkthrough.md) | **What using Home is like, surface by surface:** sign-in, feed, posting, follows, channels, messages, wallet, notifications and the rest, each marked built, designed or dependent on Farcaster's servers, and what the fork changes for each |
| [`docs/design/`](docs/design/README.md) | Principles, the six customization axes, the four signature interactions, information architecture, roadmap |
| [`docs/integration/`](docs/integration/wiring-into-a-fork.md) | The six call sites that connect the kernel to a fork of `farcasterxyz/client` |
| [`docs/operations/`](docs/operations/running-the-client.md) | Every env var, credential and task needed to get a fork running |
| [`docs/operations/validation.md`](docs/operations/validation.md) | What has actually been executed against a real client, and what has not |
| [`docs/operations/plugging-into-snapchain.md`](docs/operations/plugging-into-snapchain.md) | How a client connects to Farcaster and Snapchain in 2026, what the fork does instead, and the limits |
| [`docs/operations/path-to-operational.md`](docs/operations/path-to-operational.md) | What still stands between the repository and a client real people can use, item by item |
| [`docs/operations/setup-end-to-end.md`](docs/operations/setup-end-to-end.md) | The runbook: node options, accounts, devnet, testnet, the Home service, the client seams, every flow and its verification |
| [`docs/operations/plan.md`](docs/operations/plan.md) | **Start here for what to do next:** the decision, this week's four actions, the build order, when to spend money, and the evidence behind each step |
| [`packages/home-personalization/`](packages/home-personalization) | The engine, implemented and tested |

**Start with** [the audit](docs/research/reference-client-audit.md) for why, then
[the design](docs/design/README.md) for what.

There is also a visual design spec with a **working mix dial** — drag the
weights and watch a sample feed re-rank using the same maths as the kernel:
[The Legible Feed](https://claude.ai/code/artifact/b4b7eae9-44ec-4198-9660-bc8161314756)
(source: [`docs/design/legible-feed.html`](docs/design/legible-feed.html)).

## The short version

The Farcaster API already tells the client *why* every cast is in your feed —
a ten-member `includeReason` union, plus a ranking score, on every item. The
reference client shows that only in a menu, one cast at a time, for eight of the
ten reasons, as text you cannot act on — and drops the score entirely. It
also ships 797 colour tokens behind three theme buttons, and 117 notification
toggles against two feed choices.

So Home:

- **Shows the reason on every cast, and makes it the control.** Tap *Popular* to
  turn Popular down. The explanation and the handle are the same object.
- **Makes feeds things you build.** Source, filters, ranking, and appearance in
  one JSON document that fits in a link. Lists, saved searches, blends.
- **Keeps receipts.** Every removal is logged with the rule that caused it and a
  one-tap undo. An unauditable filter is indistinguishable from a bug.
- **Opens the palette safely.** Themes are ten decisions, not 797 tokens — and
  every derived colour is contrast-checked, so you cannot build a theme you
  cannot read.
- **Lets a session end.** Budgets, quiet hours, and a catch-up feed with a
  bottom. No incumbent will ship this; that is the point.

## The code

Three packages, no runtime dependencies, pinned to the same Node the reference
client uses (20.19.5) and built with its prettier config and tsconfig shape.

| | |
| --- | --- |
| [`home-personalization`](packages/home-personalization) | The kernel: reasons, FeedSpec, the filter/rank pipeline, Oklab theming, boundaries, preferences. No React, no API client, no storage engine. |
| [`farcaster-adapter`](packages/farcaster-adapter) | The type boundary, and the replacement for the reference client's feed `flatMap`. |
| [`home-client-core`](packages/home-client-core) | Everything between storage and the screen, with no screen. |

```bash
pnpm install
pnpm check:all                          # format, typecheck, build, test, compat
pnpm fetch:protocol-sources && pnpm audit:protocol   # the Snapchain page against its sources
pnpm --filter home-client-core demo     # watch the whole mechanism run
```

The demo drives a cold start, a reader tapping a why-chip, a mute expiring after
a week, a session budget winding down, catch-up ending the feed, and a config
moving to a new device — printing the feed at each step. Every claim in
[`docs/design`](docs/design/README.md) is observable there without a simulator,
an API key, or a phone.

### Staying compatible

```bash
SNAPSHOT=../client pnpm verify:compat
```

Compiles the adapter against the snapshot's own generated `api.ts`, asserting
the shape of all 34 fields it reads plus exact equality on the two enumerations
Home mirrors. `pnpm verify:compat:drift` then mutates upstream eleven ways and
fails if any goes undetected — a compatibility check that cannot fail is worse
than no check. Both run in CI.

## Status

The design, the kernel, the adapter, and the client core are done: 259 tests,
green against snapshot `b6922e2` on the client's pinned Node 20.19.5. The feed
seam, a preferences provider, the why-chip and the hidden row have been wired
into a fork of [`farcasterxyz/client`](https://github.com/farcasterxyz/client),
typechecked and built under its toolchain, and tested in its own vitest — see
the [reference patch](docs/integration/reference-patch/README.md). A reader of
the fork can change their feed from a chip and see every removal accounted for.
The fork is branded Home, with the Farcaster purple kept and the dark end of
the palette tinted toward blue instead of black. The React layer beyond that is
not built yet; the remaining [call
sites](docs/integration/wiring-into-a-fork.md) are the next step.

## License

MIT. See [LICENSE](LICENSE).
