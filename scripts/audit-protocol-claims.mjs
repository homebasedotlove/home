#!/usr/bin/env node
/**
 * Re-verify every checkable claim in docs/operations/plugging-into-snapchain.md,
 * docs/research/protocol-mechanics.md, docs/operations/setup-end-to-end.md,
 * docs/research/client-landscape.md, docs/research/hypersnap.md,
 * docs/research/both-networks.md, docs/research/optimal-design.md,
 * docs/design/experience-walkthrough.md, docs/research/messages-and-wallet.md,
 * docs/research/base-fork-feasibility.md and docs/research/farcaster-frontier-2026-12-02.md
 * against the sources they were read from.
 *
 * That page argues from numbers — engine versions and their dates, per-unit
 * storage limits, rate-limit constants, message-type ids, node requirements,
 * endpoint names — and every one of them was read off a repository at a
 * specific commit. Repositories move. This fails loudly when a number no longer
 * matches, and names the claim.
 *
 *   bash scripts/fetch-protocol-sources.sh      # clones the pinned commits
 *   node scripts/audit-protocol-claims.mjs      # must pass
 *
 *   bash scripts/fetch-protocol-sources.sh --latest
 *   node scripts/audit-protocol-claims.mjs      # a failure here = a claim to re-read
 *
 * Claims that live only on the web (FIP statuses, vendor plans, the
 * acquisition) cannot be checked offline; they are listed at the end with the
 * URL to re-read, and `--network` adds a live check of the npm versions.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = resolve(
  process.env.PROTOCOL_SOURCES ?? join(HOME, '.protocol-sources'),
);
const PINS = JSON.parse(
  readFileSync(join(HOME, 'scripts/protocol-sources.json'), 'utf8'),
);
const NETWORK = process.argv.includes('--network');

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'lib', 'build']);

// --- helpers ----------------------------------------------------------------

function findSnapshot() {
  const candidates = [
    process.env.SNAPSHOT,
    join(HOME, 'packages/farcaster-adapter/.snapshot'),
    join(HOME, '../client'),
    join(HOME, '../farcasterxyz/client'),
    join(HOME, '../../client'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(join(c, 'packages/farcaster-client-data/src/types/api.ts'))) {
      return resolve(c);
    }
  }
  return null;
}

function* walk(root, suffixes) {
  const stack = [root].filter((r) => existsSync(r));
  while (stack.length) {
    const dir = stack.pop();
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(name)) stack.push(full);
      } else if (suffixes.some((s) => name.endsWith(s))) {
        yield full;
      }
    }
  }
}

const results = [];
const check = (label, expected, actual) => {
  results.push({
    ok: JSON.stringify(expected) === JSON.stringify(actual),
    label,
    expected,
    actual,
  });
};
const has = (text, needle) =>
  needle instanceof RegExp ? needle.test(text) : text.includes(needle);
const expectText = (label, text, needle) => check(label, true, has(text, needle));
const count = (text, rx) => (text.match(rx) ?? []).length;

// A file that moved upstream must fail the claims that read it, not crash the
// run: the weekly job against upstream HEAD exists to name what moved.
const movedFiles = [];
function source(name) {
  const dir = join(SOURCES, name);
  if (!existsSync(dir)) return null;
  return {
    dir,
    read: (rel) => {
      try {
        return readFileSync(join(dir, rel), 'utf8');
      } catch {
        if (!movedFiles.includes(`${name}/${rel}`)) movedFiles.push(`${name}/${rel}`);
        return '';
      }
    },
    json: (rel) => {
      try {
        return JSON.parse(readFileSync(join(dir, rel), 'utf8'));
      } catch {
        if (!movedFiles.includes(`${name}/${rel}`)) movedFiles.push(`${name}/${rel}`);
        return {};
      }
    },
    exists: (rel) => existsSync(join(dir, rel)),
    body() {
      try {
        return execFileSync('git', ['-C', dir, 'log', '-1', '--format=%B'], { encoding: 'utf8' });
      } catch {
        return '';
      }
    },
    head() {
      try {
        return execFileSync('git', ['-C', dir, 'log', '-1', '--format=%H %cs'], {
          encoding: 'utf8',
        }).trim();
      } catch {
        return 'unknown';
      }
    },
  };
}

const missing = [];
const S = {};
for (const name of Object.keys(PINS)) {
  S[name] = source(name);
  if (!S[name]) missing.push(name);
}
if (missing.length) {
  console.error(
    `error: missing source clone(s) under ${SOURCES}: ${missing.join(', ')}\n` +
      '       run: bash scripts/fetch-protocol-sources.sh',
  );
  process.exit(1);
}

// --- snapchain --------------------------------------------------------------

{
  const sc = S.snapchain;

  const changelog = sc.read('CHANGELOG.md');
  check(
    'Snapchain release the page describes',
    '[0.17.0] - 2026-11-16',
    changelog.match(/^## (\[[^\]]+\] - \d{4}-\d{2}-\d{2})/m)?.[1],
  );

  const ver = sc.read('src/version/version.rs');
  const mainnet = ver.slice(
    ver.indexOf('ENGINE_VERSION_SCHEDULE_MAINNET'),
    ver.indexOf('ENGINE_VERSION_SCHEDULE_TESTNET'),
  );
  const schedule = {};
  for (const m of mainnet.matchAll(
    /active_at:\s*(\d+),[^\n]*\n\s*version:\s*EngineVersion::V(\d+)/g,
  )) {
    schedule[`V${m[2]}`] = new Date(Number(m[1]) * 1000)
      .toISOString()
      .slice(0, 10);
  }
  const dated = ['V5', 'V11', 'V14', 'V16', 'V17', 'V18', 'V19', 'V20', 'V21', 'V22', 'V23', 'V24'];
  check(
    'mainnet activation dates of the engine versions the page dates',
    {
      V5: '2025-06-16',
      V11: '2025-10-08',
      V14: '2025-10-29',
      V16: '2026-05-07',
      V17: '2026-06-04',
      V18: '2026-06-22',
      V19: '2026-07-27',
      V20: '2026-08-13',
      V21: '2026-10-23',
      V22: '2026-10-23',
      V23: '2026-10-29',
      V24: '2026-11-24',
    },
    Object.fromEntries(dated.map((v) => [v, schedule[v]])),
  );
  check('V25 (channels) is not on the mainnet schedule', false, 'V25' in schedule);

  // Walk the arms of `is_enabled`. Grouped arms (`A | B | C => V21`) and the
  // comments between them mean a per-feature regex is not enough: collect the
  // features named between consecutive `=> self >= &EngineVersion::Vn` arms,
  // ignoring comment lines.
  const isEnabledAt = ver.indexOf('pub fn is_enabled');
  const body = ver.slice(isEnabledAt, ver.indexOf('\n    }\n', isEnabledAt));
  const gates = {};
  let armStart = 0;
  for (const m of body.matchAll(/=>\s*self >= &EngineVersion::V(\d+)/g)) {
    const arm = body
      .slice(armStart, m.index)
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n');
    for (const f of arm.matchAll(/ProtocolFeature::(\w+)/g)) gates[f[1]] = m[1];
    armStart = m.index + m[0].length;
  }
  const gate = (feature) => gates[feature];
  check(
    'feature gates named on the page',
    {
      PrimaryAddresses: '5',
      StorageLending: '11',
      StopRevokingExistingMessages: '14',
      GaslessSigners: '16',
      LiveAt: '17',
      StorageExpiryExtension2026: '18',
      BlockLinks: '19',
      IncreaseEmbedLimitForAllUsers: '20',
      UngateProMessageVariants: '21',
      ChainedCasts: '22',
      HeaderTransactionsRoot: '23',
      BoundedPruneSweep: '24',
      ChannelMessages: '25',
      ChannelFollows: '25',
    },
    Object.fromEntries(
      [
        'PrimaryAddresses',
        'StorageLending',
        'StopRevokingExistingMessages',
        'GaslessSigners',
        'LiveAt',
        'StorageExpiryExtension2026',
        'BlockLinks',
        'IncreaseEmbedLimitForAllUsers',
        'UngateProMessageVariants',
        'ChainedCasts',
        'HeaderTransactionsRoot',
        'BoundedPruneSweep',
        'ChannelMessages',
        'ChannelFollows',
      ].map((f) => [f, gate(f)]),
    ),
  );
  expectText(
    'channel rollout blocked on the mainnet registrar',
    ver,
    'blocked on the mainnet registrar deployment',
  );

  const stores = sc.read('src/storage/store/stores.rs');
  const limits = (variant) => {
    const i = stores.indexOf(`StorageUnitType::${variant} => Limits {`);
    const blk = stores.slice(i, stores.indexOf('}', i));
    const g = (k) => Number(blk.match(new RegExp(`${k}:\\s*(\\d+)`))?.[1]);
    return {
      casts: g('casts'),
      links: g('links'),
      reactions: g('reactions'),
      user_data: g('user_data'),
      user_name_proofs: g('user_name_proofs'),
      verifications: g('verifications'),
    };
  };
  check(
    'legacy storage unit limits',
    { casts: 5000, links: 2500, reactions: 2500, user_data: 50, user_name_proofs: 5, verifications: 25 },
    limits('UnitTypeLegacy'),
  );
  check(
    '2024 storage unit limits',
    { casts: 2000, links: 1000, reactions: 1000, user_data: 50, user_name_proofs: 5, verifications: 25 },
    limits('UnitType2024'),
  );
  check(
    '2025 storage unit limits',
    { casts: 100, links: 200, reactions: 200, user_data: 25, user_name_proofs: 2, verifications: 5 },
    limits('UnitType2025'),
  );
  expectText('legacy cohort cut-off: the comment in stores.rs (stale; the constant says 2024-08-29, pinned in the validation pass)', stores, 'Aug 24, 2024');
  expectText('2025 cohort cut-off', stores, 'Jul 16, 2025');

  const expiry = sc.read('src/storage/store/account/onchain_event_store.rs');
  expectText(
    'V18 extends legacy units to 4 years and 2024 units to 3',
    expiry,
    'legacy units become valid for 4 years, 2024 units for 3 years',
  );
  expectText('V18 extends the pre-cutoff 2025 cohort to 2 years', expiry, 'for 2 years');

  const mempool = sc.read('src/mempool/mempool.rs');
  expectText(
    'per-FID hourly budget is max(100, allowance / 10)',
    mempool,
    /Quota::per_hour\(\s*NonZeroU32::new\(100\.max\(storage_allowance \/ 10\)\)/,
  );
  expectText(
    'KEY_ADD limited to one per minute per FID',
    mempool,
    /Quota::per_minute\(\s*NonZeroU32::new\(1\)/,
  );
  expectText(
    'LIVE_AT budget is 5000 per storage unit per hour',
    mempool,
    'RATE_LIMIT_PER_STORAGE_UNIT: u32 = 5000',
  );
  expectText(
    'rate limits are an operator switch, on by default since 2026-11-11',
    mempool,
    /rx_poll_interval: Duration::from_millis\(1\),\s*enable_rate_limits: true,/,
  );
  expectText(
    'blocks carry at most 1000 messages',
    sc.read('src/consensus/consensus.rs'),
    'max_messages_per_block: 1000',
  );

  const cast = sc.read('src/core/validations/cast.rs');
  expectText('plain cast text limit 320 bytes', cast, 'text_bytes.len() > 320');
  expectText('long cast text limit 1024 bytes', cast, 'text_bytes.len() > 1024');
  expectText(
    '10K casts are open to every fid from V21 (Pro only before it)',
    cast,
    /CastType::TenKCast\)\s+if !is_pro_user && !version\.is_enabled\(ProtocolFeature::UngateProMessageVariants\)/,
  );
  expectText(
    'embed cap lifted for everyone behind IncreaseEmbedLimitForAllUsers',
    cast,
    'ProtocolFeature::IncreaseEmbedLimitForAllUsers',
  );
  const castTests = sc.read('src/core/validations/cast_tests.rs');
  expectText(
    'four embeds pass and five fail for every user after V20',
    castTests,
    /validate_embeds\(4, is_pro_user, EngineVersion::V20\)\.is_ok\(\)[\s\S]*validate_embeds\(5, is_pro_user, EngineVersion::V20\)/,
  );
  expectText(
    'future timestamps rejected beyond 10 minutes',
    sc.read('src/core/validations/message.rs'),
    'ALLOWED_CLOCK_SKEW_SECONDS: u64 = 10 * 60',
  );

  const proto = sc.read('proto/definitions/message.proto');
  const enumValue = (name) =>
    Number(proto.match(new RegExp(`${name}\\s*=\\s*(\\d+);`))?.[1]);
  check(
    'message and user-data type ids named on the page',
    {
      MESSAGE_TYPE_LEND_STORAGE: 15,
      MESSAGE_TYPE_KEY_ADD: 16,
      MESSAGE_TYPE_KEY_REMOVE: 17,
      MESSAGE_TYPE_CHANNEL_UPDATE: 18,
      MESSAGE_TYPE_CHANNEL_MEMBER: 19,
      MESSAGE_TYPE_CHANNEL_PIN: 20,
      MESSAGE_TYPE_CHANNEL_MODERATE: 21,
      USER_DATA_TYPE_LIVE_AT: 14,
    },
    Object.fromEntries(
      [
        'MESSAGE_TYPE_LEND_STORAGE',
        'MESSAGE_TYPE_KEY_ADD',
        'MESSAGE_TYPE_KEY_REMOVE',
        'MESSAGE_TYPE_CHANNEL_UPDATE',
        'MESSAGE_TYPE_CHANNEL_MEMBER',
        'MESSAGE_TYPE_CHANNEL_PIN',
        'MESSAGE_TYPE_CHANNEL_MODERATE',
        'USER_DATA_TYPE_LIVE_AT',
      ].map((n) => [n, enumValue(n)]),
    ),
  );
  expectText('KeyAddBody carries scopes', proto, /repeated int32 scopes = 9;/);
  expectText('KeyAddBody carries a ttl', proto, /uint32 ttl = 10;/);

  const http = sc.read('src/network/http_server.rs');
  expectText('node HTTP server allows any origin by default', http, 'cors_origin: "*".to_string()');
  check(
    'HTTP routes the page relies on',
    ['/v1/channelMetadata', '/v1/events', '/v1/signersByFid', '/v1/storageLimitsByFid', '/v1/submitMessage', '/v1/validateMessage'],
    ['/v1/channelMetadata', '/v1/events', '/v1/signersByFid', '/v1/storageLimitsByFid', '/v1/submitMessage', '/v1/validateMessage'].filter((r) => http.includes(`"${r}"`)),
  );

  const connector = sc.read('src/connectors/onchain_events/mod.rs');
  check(
    'contracts the node watches',
    { storage: true, key: true, id: true, tier: true, channelRegistrar: true },
    {
      storage: /00000000fcce7f938e7ae6d3c335bd6a1a7c593d/i.test(connector),
      key: /00000000Fc1237824fb747aBDE0FF18990E59b7e/i.test(connector),
      id: /00000000Fc6c5F01Fc30151999387Bb99A9f489b/i.test(connector),
      tier: /00000000fc84484d585C3cF48d213424DFDE43FD/i.test(connector),
      channelRegistrar: connector.includes('ChannelRegistrarController'),
    },
  );

  const start = sc.read('site/docs/pages/getting-started.mdx');
  check(
    'node requirements',
    ['16 GB of RAM', '4 CPU cores', '2 TB of free storage', 'ports 3381 - 3383', 'The snapshot is several hundred gigabytes'],
    ['16 GB of RAM', '4 CPU cores', '2 TB of free storage', 'ports 3381 - 3383', 'The snapshot is several hundred gigabytes'].filter((t) => start.includes(t)),
  );
  expectText('AWS guide budgets ~$100/month', sc.read('site/docs/pages/guides/running-a-node.mdx'), '$100/month');
  check(
    'both node guides recommend Neynar over running a node',
    { start: true, aws: true },
    {
      start: sc.read('site/docs/pages/getting-started.mdx').includes('consider a managed service like [Neynar](https://neynar.com/) instead of running your own node'),
      aws: sc.read('site/docs/pages/guides/running-a-node.mdx').includes('consider a managed service like [Neynar](https://neynar.com/) instead of running your own node'),
    },
  );

  const writing = sc.read('site/docs/pages/guides/writing-messages.mdx');
  check(
    'gasless signer facts in the writing guide',
    ['max 90 days', 'up to 1000 active gasless keys', '~10$ USD of ETH', 'live on mainnet as of engine version V16'],
    ['max 90 days', 'up to 1000 active gasless keys', '~10$ USD of ETH', 'live on mainnet as of engine version V16'].filter((t) => writing.includes(t)),
  );
  const migrating = sc.read('site/docs/pages/guides/migrating-to-snapchain.mdx');
  check(
    'submitMessage semantics in the migration guide',
    ['HTTP port is `3381` and gRPC is `3383`', 'dataBytes', 'best-effort', '`hub-web` is not fully supported'],
    ['HTTP port is `3381` and gRPC is `3383`', 'dataBytes', 'best-effort', '`hub-web` is not fully supported'].filter((t) => migrating.includes(t)),
  );

  const validatorsDoc = sc.read('site/docs/pages/validators.mdx');
  check('validator table: five Neynar rows, one Uno row', { neynar: 5, uno: 1 }, {
    neynar: count(validatorsDoc, /\| Neynar\s*\|/g),
    uno: count(validatorsDoc, /\| Uno\s*\|/g),
  });
  const toml = sc.read('validators.toml');
  const lastSet = toml.split('[[consensus.validator_sets]]').pop();
  check('latest validator set has seven keys', 7, count(lastSet, /"[0-9a-f]{64}"/g));
}

// --- protocol spec ------------------------------------------------------------

{
  const spec = S.protocol.read('docs/SPECIFICATION.md');
  check('spec repo still omits KEY_ADD', false, spec.includes('KEY_ADD'));
  check('spec repo still omits channel messages', false, spec.includes('ChannelUpdate'));
  expectText('30-day grace period after storage expires: only the specification repository says so; the node has no grace logic (pinned in the validation pass)', spec, '30 day grace period');
}

// --- farcaster docs -------------------------------------------------------------

{
  const d = S.docs;
  const page = (p) => d.read(`src/app/(docs)/${p}/page.mdx`);
  const api = page('reference/farcaster/api');
  expectText('Client API host', api, 'The hostname is always `https://api.farcaster.xyz`');
  expectText('Client API auth is a self-signed app-key token', api, "type: 'app_key'");
  const skr = page('reference/farcaster/signer-requests');
  check(
    'signed key request flow',
    ['/v2/signed-key-requests', '/v2/signed-key-request', '0x00000000fc700472606ed4fa22623acf62c60553', 'ponsor'],
    ['/v2/signed-key-requests', '/v2/signed-key-request', '0x00000000fc700472606ed4fa22623acf62c60553', 'ponsor'].filter((t) => skr.includes(t)),
  );
  expectText('only mobile signs up in the official client', page('learn/what-is-farcaster/apps'), 'signing up is only available on mobile');
  const messages = page('learn/what-is-farcaster/messages');
  expectText('docs still quote $7 per unit (stale)', messages, 'costs $7 today');
  expectText('docs still say 15 minutes (code says 10)', messages, '15 minutes into the future');
  expectText('hello-world budgets ~$10 of ETH', page('developers/guides/basics/hello-world'), '~10$ USD of ETH');
  expectText('direct casts are off-protocol', page('reference/farcaster/direct-casts'), 'not part of the protocol');
}

// --- neynar specs -------------------------------------------------------------

{
  const hub = S.OAS.read('src/hub-api/spec.yaml');
  check(
    'hosted Snapchain API',
    ['url: https://snapchain-api.neynar.com', 'name: x-api-key', '/v1/submitMessage:', '/v1/validateMessage:', '/v1/events:'],
    ['url: https://snapchain-api.neynar.com', 'name: x-api-key', '/v1/submitMessage:', '/v1/validateMessage:', '/v1/events:'].filter((t) => hub.includes(t)),
  );
  const api = S.OAS.read('src/api/spec.yaml');
  check('v2 spec has no for-you feed', 0, count(api, /for_you/g));
  check(
    'v2 endpoints the page relies on',
    ['/v2/farcaster/feed/following/:', '/v2/farcaster/signer/signed_key/:', '/v2/farcaster/user/register/:', '/v2/farcaster/user/fid/:', 'name: x-wallet-id'],
    ['/v2/farcaster/feed/following/:', '/v2/farcaster/signer/signed_key/:', '/v2/farcaster/user/register/:', '/v2/farcaster/user/fid/:', 'name: x-wallet-id'].filter((t) => api.includes(t)),
  );
  const i = api.indexOf('    RegisterSignerKeyReqBody:');
  const body = api.slice(i, api.indexOf('\n    RegisterUser', i));
  check(
    'signed_key request body fields',
    ['app_fid:', 'deadline:', 'signature:', 'signer_uuid:', 'sponsor:'],
    ['app_fid:', 'deadline:', 'signature:', 'signer_uuid:', 'sponsor:'].filter((f) => body.includes(f)),
  );
  expectText('Sign In With Neynar deprecated', api, 'Sign In With Neynar is being retired');
}

// --- contracts, auth, mini apps -----------------------------------------------------

{
  check('SnapchainConfigRegistry contract exists', true, S.contracts.exists('src/SnapchainConfigRegistry.sol'));
  expectText('StorageRegistry prices in USD', S.contracts.read('src/StorageRegistry.sol'), 'uint256 public usdUnitPrice;');
  check(
    'SIWF relay host in auth-client',
    true,
    [...walk(join(S['auth-monorepo'].dir, 'packages/auth-client/src'), ['.ts'])].some((f) => readFileSync(f, 'utf8').includes('relay.farcaster.xyz')),
  );
  expectText('Quick Auth server default', S.miniapps.read('packages/miniapp-sdk/src/quickAuth.ts'), 'https://auth.farcaster.xyz');
}

// --- docs/research/protocol-mechanics.md ------------------------------------------

{
  const sc = S.snapchain;

  const connector = sc.read('src/connectors/onchain_events/mod.rs');
  check(
    'chains and start blocks the node follows',
    { op: '10', opFirst: '108864739', base: '8453', baseFirst: '31180908', eth: true },
    {
      op: connector.match(/OP_MAINNET_CHAIN_ID: u32 = (\d+)/)?.[1],
      opFirst: connector.match(/OP_MAINNET_FIRST_BLOCK: u64 = (\d+)/)?.[1],
      base: connector.match(/BASE_MAINNET_CHAIN_ID: u32 = (\d+)/)?.[1],
      baseFirst: connector.match(/BASE_MAINNET_FIRST_BLOCK: u64 = (\d+)/)?.[1],
      eth: /1 => Some\(Chain::EthMainnet\)/.test(connector),
    },
  );

  const onchain = sc.read('proto/definitions/onchain_event.proto');
  const ev = (name) => Number(onchain.match(new RegExp(`${name}\\s*=\\s*(\\d+);`))?.[1]);
  check(
    'on-chain event type ids',
    { SIGNER: 1, SIGNER_MIGRATED: 2, ID_REGISTER: 3, STORAGE_RENT: 4, TIER_PURCHASE: 5, CHANNEL_REGISTER: 6 },
    {
      SIGNER: ev('EVENT_TYPE_SIGNER'),
      SIGNER_MIGRATED: ev('EVENT_TYPE_SIGNER_MIGRATED'),
      ID_REGISTER: ev('EVENT_TYPE_ID_REGISTER'),
      STORAGE_RENT: ev('EVENT_TYPE_STORAGE_RENT'),
      TIER_PURCHASE: ev('EVENT_TYPE_TIER_PURCHASE'),
      CHANNEL_REGISTER: ev('EVENT_TYPE_CHANNEL_REGISTER'),
    },
  );

  const hubEvent = sc.read('proto/definitions/hub_event.proto');
  const he = (name) => Number(hubEvent.match(new RegExp(`${name}\\s*=\\s*(\\d+);`))?.[1]);
  check(
    'hub event type ids',
    { MERGE_MESSAGE: 1, PRUNE_MESSAGE: 2, REVOKE_MESSAGE: 3, MERGE_USERNAME_PROOF: 6, MERGE_ON_CHAIN_EVENT: 9, MERGE_FAILURE: 10, BLOCK_CONFIRMED: 11, CHANNEL_OWNER_CHANGE_HINT: 12 },
    Object.fromEntries(
      ['MERGE_MESSAGE', 'PRUNE_MESSAGE', 'REVOKE_MESSAGE', 'MERGE_USERNAME_PROOF', 'MERGE_ON_CHAIN_EVENT', 'MERGE_FAILURE', 'BLOCK_CONFIRMED', 'CHANNEL_OWNER_CHANGE_HINT'].map((n) => [n, he(`HUB_EVENT_TYPE_${n}`)]),
    ),
  );
  expectText('hub events carry block number and shard', hubEvent, /uint64 block_number = 12;[\s\S]*uint32 shard_index = 14;/);

  const proto = sc.read('proto/definitions/message.proto');
  const en = (name) => Number(proto.match(new RegExp(`${name}\\s*=\\s*(\\d+);`))?.[1]);
  check(
    'hash, signature and network enums',
    { BLAKE3: 1, ED25519: 1, EIP712: 2, MAINNET: 1, TESTNET: 2, DEVNET: 3 },
    {
      BLAKE3: en('HASH_SCHEME_BLAKE3'),
      ED25519: en('SIGNATURE_SCHEME_ED25519'),
      EIP712: en('SIGNATURE_SCHEME_EIP712'),
      MAINNET: en('FARCASTER_NETWORK_MAINNET'),
      TESTNET: en('FARCASTER_NETWORK_TESTNET'),
      DEVNET: en('FARCASTER_NETWORK_DEVNET'),
    },
  );
  check(
    'first eight message type ids',
    [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14],
    ['CAST_ADD', 'CAST_REMOVE', 'REACTION_ADD', 'REACTION_REMOVE', 'LINK_ADD', 'LINK_REMOVE', 'VERIFICATION_ADD_ETH_ADDRESS', 'VERIFICATION_REMOVE', 'USER_DATA_ADD', 'USERNAME_PROOF', 'FRAME_ACTION', 'LINK_COMPACT_STATE'].map((n) => en(`MESSAGE_TYPE_${n}`)),
  );
  expectText('Message carries optional data_bytes', proto, /optional bytes data_bytes = 7;/);

  const msgv = sc.read('src/core/validations/message.rs');
  check(
    'message size limits',
    { plain: '2048', tenK: '16_384', linkCompact: '65536', usernameProof: '16_384' },
    {
      plain: msgv.match(/const MAX_DATA_BYTES: usize = ([\d_]+);/)?.[1],
      tenK: msgv.match(/const MAX_DATA_BYTES_FOR_10K_CAST: usize = ([\d_]+);/)?.[1],
      linkCompact: msgv.match(/const MAX_DATA_BYTES_FOR_LINK_COMPACT: usize = ([\d_]+);/)?.[1],
      usernameProof: msgv.match(/const MAX_DATA_BYTES_FOR_USERNAME_PROOF: usize = ([\d_]+);/)?.[1],
    },
  );
  expectText('hash is BLAKE3 truncated to 20 bytes', msgv, /let result = blake3_20\(data_bytes\);/);
  expectText('the signature is verified over the hash, not the data bytes', msgv, /validate_signature\(\s*message\.signature_scheme,\s*&message\.hash,/);
  expectText('envelope signatures must be Ed25519', msgv, /signature_scheme != proto::SignatureScheme::Ed25519 as i32/);
  expectText('mainnet nodes accept only mainnet messages', msgv, /if current_network == FarcasterNetwork::Mainnet \{\s*if network != FarcasterNetwork::Mainnet/);
  expectText('at most 10 mentions', sc.read('src/core/validations/cast.rs'), /body\.mentions\.len\(\) > 10/);

  const engine = sc.read('src/storage/store/engine.rs');
  expectText('merge requires an id-register event for the fid', engine, /get_id_register_event_by_fid\(message_data\.fid/);
  expectText('merge requires an active key matching the signer', engine, /get_active_key\([\s\S]{0,200}message_data\.fid,\s*&message\.signer/);
  expectText('gasless keys are scope-checked, on-chain keys grandfathered', engine, /if !active_key\.admits\(msg_type\)/);
  expectText('key messages skip the active-signer check', engine, /if !is_key_message \{/);

  expectText('read nodes gossip submitted messages to validators', sc.read('src/mempool/mempool.rs'), /self\.gossip_message\(message, source\)\.await;\s*self\.statsd_client\s*\.count\("read_mempool\.messages_published"/);
  expectText('fid routes to a shard by SHA-256', sc.read('src/mempool/routing.rs'), /Sha256::digest\(\(fid as FidOnDisk\)\.to_be_bytes\(\)\);[\s\S]*\(hash_u32 % num_shards\) \+ 1/);

  const consensus = sc.read('src/consensus/consensus.rs');
  check(
    'consensus timing in milliseconds',
    { propose: '1000', prevote: '500', precommit: '500', block: '1000' },
    {
      propose: consensus.match(/propose_time: Duration::from_millis\((\d+)\)/)?.[1],
      prevote: consensus.match(/prevote_time: Duration::from_millis\((\d+)\)/)?.[1],
      precommit: consensus.match(/precommit_time: Duration::from_millis\((\d+)\)/)?.[1],
      block: consensus.match(/block_time: Duration::from_millis\((\d+)\)/)?.[1],
    },
  );
  expectText('event ids use 14 sequence bits', sc.read('src/storage/store/account/event.rs'), /pub const SEQUENCE_BITS: u32 = 14;/);
  const cfg = sc.read('src/cfg.rs');
  expectText('events kept for three days by default', cfg, /event_retention: Duration::from_secs\(60 \* 60 \* 24 \* 3\)/);
  expectText('node needs an L1 RPC for ENS proofs', cfg, /pub l1_rpc_url: String,/);
  expectText('read-node mode is a config switch', cfg, /pub read_node: bool,/);
  expectText('RPC auth is a config switch', cfg, /pub rpc_auth: String,/);
  expectText('snapshots come from the public R2 bucket', sc.read('src/storage/db/snapshot.rs'), 'https://pub-d352dd8819104a778e20d08888c5a661.r2.dev');
  expectText('fnames are polled from the fname server', sc.read('src/connectors/fname/mod.rs'), 'https://fnames.farcaster.xyz/transfers');

  const blocks = sc.read('proto/definitions/blocks.proto');
  expectText('block header fields', blocks, /message BlockHeader \{\s*Height height = 1;\s*uint64 timestamp = 2;\s*uint32 version = 3;\s*FarcasterNetwork chain_id = 4;\s*bytes shard_witnesses_hash = 5;\s*bytes parent_hash = 6;\s*bytes state_root = 7;\s*bytes events_hash = 8;/);
  expectText('a transaction is one fid with an account root', blocks, /message Transaction \{\s*uint64 fid = 1;\s*repeated Message user_messages = 2;\s*repeated ValidatorMessage system_messages = 3;\s*bytes account_root = 4;/);
  expectText('subscriptions take event types, from_id and shard', sc.read('proto/definitions/request_response.proto'), /message SubscribeRequest \{\s*repeated HubEventType event_types = 1;\s*optional uint64 from_id = 2;[\s\S]*?optional uint32 shard_index = 4;/);
  expectText('info exposes the next engine version timestamp', sc.read('proto/definitions/request_response.proto'), /uint64 next_engine_version_timestamp = 10;/);
  expectText('events docs: pruned after 3 days', sc.read('site/docs/pages/reference/httpapi/events.md'), 'Hubs prune events older than 3 days');
  expectText('the docs Rust snippet signs the data bytes (the caution in §2.2)', sc.read('site/docs/pages/reference/httpapi/message.md'), 'private_key.sign(&msg_data_bytes)');

  const spec = S.protocol.read('docs/SPECIFICATION.md');
  check(
    'spec: hash width, clock skew, epoch, mentions, chain',
    ['160-bit', 'not more than 600 seconds ahead', 'Jan 1, 2021 00:00:00 UTC', 'up to 10 mentions', 'on Optimism'],
    ['160-bit', 'not more than 600 seconds ahead', 'Jan 1, 2021 00:00:00 UTC', 'up to 10 mentions', 'on Optimism'].filter((t) => spec.includes(t)),
  );
  expectText('spec: ts-proto is the reference serialiser', spec, 'ts-proto@v1.146.0');
  check('spec ships conformance vectors', true, S.protocol.exists('vectors/README.md'));
  expectText('overview: a registry on a Turing-complete blockchain', S.protocol.read('docs/OVERVIEW.md'), 'smart contract registry on a Turing-complete blockchain');

  const cdocs = S.contracts.read('docs/docs.md');
  check(
    'contracts docs: deployment map and OP assumptions',
    ['deployed on OP Mainnet. The Tier Registry contract is deployed on Base Mainnet', 'OP Mainnet will not re-org after 6 confirmations', 'register an fid, rent storage units and register a key in a single transaction', 'requires callers to rent 1'],
    ['deployed on OP Mainnet. The Tier Registry contract is deployed on Base Mainnet', 'OP Mainnet will not re-org after 6 confirmations', 'register an fid, rent storage units and register a key in a single transaction', 'requires callers to rent 1'].filter((t) => cdocs.includes(t)),
  );

  const page = (p) => S.docs.read(`src/app/(docs)/${p}/page.mdx`);
  expectText('docs: onchain kept to a minimum', page('learn/architecture/overview'), 'Use of onchain actions is kept at a minimum to reduce costs and improve performance.');
  expectText('docs: accounts are created by an onchain transaction', page('learn/what-is-farcaster/accounts'), 'Any Ethereum address can register a Farcaster account by making an onchain transaction.');
  expectText('docs FAQ: no testnet deployment', page('reference/contracts/faq'), /Are the Farcaster contracts deployed to a testnet\?\s*No\./);
}

// --- docs/operations/setup-end-to-end.md ------------------------------------------

{
  const sc = S.snapchain;

  const nodes = sc.read('src/network/mesh/nodes.rs');
  check(
    'public node registry: hosts the runbook names',
    ['https://snap.farcaster.xyz:3381', 'https://crackle.farcaster.xyz:3381', 'https://pop.farcaster.xyz:3381', 'https://snap.uno.fun:3381', 'https://iris.farcaster.xyz:3381', 'https://juno.farcaster.xyz:3381', 'https://vega.farcaster.xyz:3381'],
    ['https://snap.farcaster.xyz:3381', 'https://crackle.farcaster.xyz:3381', 'https://pop.farcaster.xyz:3381', 'https://snap.uno.fun:3381', 'https://iris.farcaster.xyz:3381', 'https://juno.farcaster.xyz:3381', 'https://vega.farcaster.xyz:3381'].filter((h) => nodes.includes(h)),
  );
  expectText('pop is a read node', nodes, /name: "pop",[\s\S]{0,120}role: NodeRole::MainnetReader/);
  expectText('iris is a testnet validator', nodes, /name: "iris",[\s\S]{0,120}role: NodeRole::TestnetValidator/);
  expectText('the registry is a public API URL list for the browser UI', nodes, 'public HTTP API base URL the browser UI can hit');

  const mainnetCompose = sc.read('docker-compose.mainnet.yml');
  check(
    'mainnet compose writes a read-node config',
    { readNode: true, mainnet: true, shards: true, noRpc: true, ports: true },
    {
      readNode: /read_node = true/.test(mainnetCompose),
      mainnet: /fc_network="Mainnet"/.test(mainnetCompose),
      shards: /shard_ids = \[1,2\][\s\S]*num_shards = 2/.test(mainnetCompose),
      noRpc: !/rpc_url\s*=/.test(mainnetCompose),
      ports: mainnetCompose.includes('"3381:3381/tcp"') && mainnetCompose.includes('"3382:3382/udp"') && mainnetCompose.includes('"3383:3383/tcp"'),
    },
  );
  expectText('testnet compose exists and is a read node on Testnet', sc.read('docker-compose.testnet.yml'), /fc_network="Testnet"[\s\S]*read_node = true/);

  const main = sc.read('src/main.rs');
  expectText('on-chain connector starts only when an RPC URL is configured', main, /if !app_config\.onchain_events\.rpc_url\.is_empty\(\)/);
  expectText('the OP connector is hard-wired to Optimism with the network tag passed through', main, /node_local_state::Chain::Optimism,\s*app_config\.fc_network,/);

  const readme = sc.read('README.md');
  check(
    'README node facts',
    ['1.5TB of free storage', '< $1,000/month', 'This can take up to 2 hours', 'Ports 3381 - 3383 exposed on both TCP and UDP'],
    ['1.5TB of free storage', '< $1,000/month', 'This can take up to 2 hours', 'Ports 3381 - 3383 exposed on both TCP and UDP'].filter((t) => readme.includes(t)),
  );
  expectText('bootstrap script hands off to snapchain.sh upgrade', sc.read('scripts/snapchain-bootstrap.sh'), /exec \.\/snapchain\.sh "upgrade"/);
  expectText('snapchain.sh installs an auto-upgrade cron', sc.read('scripts/snapchain.sh'), 'snapchain.sh autoupgrade');

  const devCompose = sc.read('docker-compose.yml');
  expectText('devnet compose runs four nodes with node1 on 3381/3383', devCompose, /node1:[\s\S]*"3381:3381\/tcp"[\s\S]*"3383:3383\/tcp"[\s\S]*node4:/);
  expectText('devnet image bakes in admin auth dev:dev', sc.read('Dockerfile'), 'setup_local_testnet --docker --admin-rpc-auth dev:dev');
  expectText('make dev runs the compose with watch', sc.read('Makefile'), /^dev: build\n\tdocker compose up --watch/m);

  const cliReadme = sc.read('cli/README.md');
  check(
    'fc CLI facts',
    ['fc devnet bootstrap --grpc-node http://127.0.0.1:3383 --auth dev:dev', 'Submit a gasless `KEY_ADD`', 'fc subscribe --shard 1 --grpc-node https://iris.farcaster.xyz:3383', 'storage rent, ID-register, and a\nsigner'],
    ['fc devnet bootstrap --grpc-node http://127.0.0.1:3383 --auth dev:dev', 'Submit a gasless `KEY_ADD`', 'fc subscribe --shard 1 --grpc-node https://iris.farcaster.xyz:3383', 'storage rent, ID-register, and a\nsigner'].filter((t) => cliReadme.includes(t)),
  );
  expectText('fc defaults to the iris testnet node', sc.read('cli/src/main.rs'), 'default_value = "https://iris.farcaster.xyz:3381"');
  expectText('devnet bootstrap submits rent, register and signer events', sc.read('cli/src/main.rs'), /"STORAGE_RENT",[\s\S]*"ID_REGISTER",[\s\S]*"SIGNER_ADD",/);
  expectText('admin service accepts synthetic on-chain events', sc.read('proto/definitions/admin_rpc.proto'), 'rpc SubmitOnChainEvent(OnChainEvent) returns (OnChainEvent);');
  expectText('a read node has no local mempool and gossips writes', sc.read('src/mempool/mempool.rs'), "Read nodes don't have a local mempool");

  const api = S.OAS.read('src/api/spec.yaml');
  expectText('Neynar publishes a developer-signed message', api, 'Use the Message.toJSON method on the signed message and pass the JSON in the body of this POST request.');
  check(
    'Neynar webhook event types',
    ['cast.created', 'follow.created', 'reaction.created', 'user.created', 'user.updated'],
    ['cast.created', 'follow.created', 'reaction.created', 'user.created', 'user.updated'].filter((t) => api.includes(`${t}:`)),
  );
  check(
    'Neynar endpoints the runbook relies on',
    ['/v2/farcaster/message/:', '/v2/farcaster/webhook/:', '/v2/farcaster/storage/buy/:', '/v2/farcaster/signer/developer_managed/signed_key/:', '/v2/farcaster/cast/conversation/:', '/v2/farcaster/notifications/:'],
    ['/v2/farcaster/message/:', '/v2/farcaster/webhook/:', '/v2/farcaster/storage/buy/:', '/v2/farcaster/signer/developer_managed/signed_key/:', '/v2/farcaster/cast/conversation/:', '/v2/farcaster/notifications/:'].filter((t) => api.includes(t)),
  );

  const viem = S['auth-monorepo'].read('packages/auth-client/src/clients/ethereum/viemConnector.ts');
  check('SIWF verification reads idOf and keyDataOf over the configured RPC', { idOf: true, keyDataOf: true, rpcUrl: true, warning: true }, {
    idOf: viem.includes('functionName: "idOf"'),
    keyDataOf: viem.includes('functionName: "keyDataOf"'),
    rpcUrl: viem.includes('rpcUrl'),
    warning: viem.includes('using public endpoint. Do not use this in production'),
  });
  expectText('auth-kit config takes rpcUrl, domain and siweUri', S['auth-monorepo'].read('packages/auth-kit/README.md'), /rpcUrl: "https:\/\/mainnet\.optimism\.io",\s*domain: "example\.com",\s*siweUri: "https:\/\/example\.com\/login",/);

  expectText('docs feed guide builds a chronological feed from castsByFid', S.docs.read('src/app/(docs)/developers/guides/apps/feed/page.mdx'), 'client.getCastsByFid({');
}

// --- the reference client -------------------------------------------------------

const SNAPSHOT = findSnapshot();
if (!SNAPSHOT) {
  console.error('error: no client checkout found; set SNAPSHOT=/path/to/client');
  process.exit(1);
}
{
  const r = (rel) => readFileSync(join(SNAPSHOT, rel), 'utf8');
  expectText('web API host', r('apps/farcaster-web/src/constants/api.ts'), "'farcaster.xyz/~api'");
  expectText('web stream host', r('apps/farcaster-web/src/constants/api.ts'), 'wss://ws.farcaster.xyz/stream');
  expectText('mobile API host', r('packages/farcaster-client-data/src/client/AbstractFarcasterApiClient.ts'), "defaultBaseUrl = 'https://client.farcaster.xyz'");
  const client = r('packages/farcaster-client-data/src/client/FarcasterApiClient.ts');
  check(
    'signer endpoints on the private backend',
    ["'/v2/signed-key-requests'", "'/v2/approve-signed-key-requests'", "'/v2/warpcast-signed-key-request'"],
    ["'/v2/signed-key-requests'", "'/v2/approve-signed-key-requests'", "'/v2/warpcast-signed-key-request'"].filter((t) => client.includes(t)),
  );
  check(
    'sign-in endpoints on the private backend',
    ["'/v2/magic-link'", "'/v2/sign-in-with-farcaster'", "'/v2/auth/sessions'"],
    ["'/v2/magic-link'", "'/v2/sign-in-with-farcaster'", "'/v2/auth/sessions'"].filter((t) => client.includes(t)),
  );
  expectText(
    'backend pays the gas for external signers',
    r('packages/farcaster-client-hooks/src/hooks/data/mutations/useCreateExternalUserSigner.ts'),
    'The backend pays the gas',
  );
  expectText('casts are created through the backend', r('packages/farcaster-client-hooks/src/hooks/data/mutations/useCreateCast.ts'), 'apiClient.createCast(');

  const hubLibs = /@farcaster\/(core|hub-nodejs|hub-web)\b/;
  const manifests = [];
  for (const sub of ['apps', 'packages']) {
    for (const f of walk(join(SNAPSHOT, sub), ['package.json'])) {
      if (hubLibs.test(readFileSync(f, 'utf8'))) manifests.push(relative(SNAPSHOT, f));
    }
  }
  check('no hub library in any app or package manifest', [], manifests);

  const api = r('packages/farcaster-client-data/src/types/api.ts');
  const meta = api.slice(api.indexOf('export type ApiCastFeedItemMeta = {'), api.indexOf('};', api.indexOf('export type ApiCastFeedItemMeta = {')));
  check('feed items carry includeReason and score', { includeReason: true, score: true }, {
    includeReason: meta.includes('includeReason?:'),
    score: meta.includes('score?:'),
  });
  const m = api.match(/^export type ApiCastFeedIncludeReason =\n((?:\s+\|.*\n)+)/m);
  check('ten include reasons', 10, m ? m[1].split('\n').filter((l) => l.trim()).length : -1);

  // setup-end-to-end.md: the seams and endpoints the runbook replaces
  const clientSrc = r('packages/farcaster-client-data/src/client/FarcasterApiClient.ts');
  check(
    'media upload endpoints the runbook replaces',
    ["'/v1/generate-image-upload-url'", "'/v1/prepare-video-upload'", "'/v1/upload-video-with-tus'", "'/v1/uploaded-video'"],
    ["'/v1/generate-image-upload-url'", "'/v1/prepare-video-upload'", "'/v1/upload-video-with-tus'", "'/v1/uploaded-video'"].filter((t) => clientSrc.includes(t)),
  );
  check(
    'core screen endpoints the runbook maps',
    ["'/v2/feed-items'", "'/v2/casts'", "'/v2/thread-casts'", "'/v2/user'", "'/v2/user-by-username'", "'/v2/me'", "'/v2/followers'", "'/v2/following'", "'/v2/cast-likes'", "'/v2/cast-recasters'", "'/v2/recasts'", "'/v2/all-channels'", "'/v2/channel'", "'/v2/signed-key-request'", "'/v2/onboarding'"],
    ["'/v2/feed-items'", "'/v2/casts'", "'/v2/thread-casts'", "'/v2/user'", "'/v2/user-by-username'", "'/v2/me'", "'/v2/followers'", "'/v2/following'", "'/v2/cast-likes'", "'/v2/cast-recasters'", "'/v2/recasts'", "'/v2/all-channels'", "'/v2/channel'", "'/v2/signed-key-request'", "'/v2/onboarding'"].filter((t) => clientSrc.includes(t)),
  );
  expectText('the web app constructs one FarcasterApiClient in its provider', r('apps/farcaster-web/src/contexts/WebFarcasterApiClientProvider.tsx'), 'new FarcasterApiClient()');
  expectText('the realtime stream carries unseen counts, not casts', api, /export type ApiWebSocketMessageType =\s*\| 'unseen'\s*\| 'notification-tab-unseen'/);

  // client-landscape.md: what the template repository says about itself
  const templateReadme = r('README.md');
  check(
    'template README statements',
    ['A snapshot of the Farcaster client monorepo codebase without the Farcaster Wallet implementation', 'designed to be a reference for building a social client on top of the Farcaster protocol', 'run locally, pointing to the current production API by Farcaster', 'one-way, automatically generated snapshot', "Fork it and build on it"],
    ['A snapshot of the Farcaster client monorepo codebase without the Farcaster Wallet implementation', 'designed to be a reference for building a social client on top of the Farcaster protocol', 'run locally, pointing to the current production API by Farcaster', 'one-way, automatically generated snapshot', "Fork it and build on it"].filter((t) => templateReadme.includes(t)),
  );
  const licence = r('LICENSE');
  check('template licence', { mit: true, neynar: true }, { mit: licence.includes('MIT License'), neynar: licence.includes('Copyright (c) 2026 Neynar, Inc.') });
  expectText('template points at the community agent guide', r('AGENT_GUIDE.md'), 'https://github.com/danromero/farcaster-client-agent-guide');
  expectText('template syncs API types from a private backend', r('Makefile'), 'BACKEND_PATH ?= ../backend');
}

// --- docs/research/hypersnap.md ---------------------------------------------------

{
  const hs = S.hypersnap;
  const hd = S['hypersnap-docs-web'];
  const hw = S.hypersnapweb;
  const oc = S.opencaster;
  // Upstream as it stood when the page was written; `snapchain` itself has since been re-pinned.
  const sc = S['snapchain-8f82bcc'];
  const lines = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

  // what Hypersnap is
  expectText('Hypersnap is GPL-3.0', hs.read('LICENSE'), /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  const cargo = hs.read('Cargo.toml');
  check(
    'Hypersnap Cargo package and binary',
    { name: 'snapchain', version: '0.13.5', bin: 'hypersnap' },
    {
      name: cargo.match(/^\[package\]\nname = "([^"]+)"/m)?.[1],
      version: cargo.match(/^version = "([^"]+)"/m)?.[1],
      bin: cargo.match(/^\[\[bin\]\]\nname = "([^"]+)"/m)?.[1],
    },
  );
  check(
    'Hypersnap CHANGELOG stops before its Cargo version',
    '[0.13.2] - 2026-06-24',
    hs.read('CHANGELOG.md').match(/^## (\[[^\]]+\] - \d{4}-\d{2}-\d{2})/m)?.[1],
  );

  // the network it joins
  const compose = hs.read('docker-compose.mainnet.yml');
  check(
    'Hypersnap mainnet compose: a read node of Farcaster mainnet with the API on',
    { network: true, readNode: true, shards: true, hyper: true, api: true, image: true },
    {
      network: compose.includes('fc_network="Mainnet"'),
      readNode: compose.includes('read_node = true'),
      shards: compose.includes('shard_ids = [1,2]'),
      hyper: /\[hyper\]\s+enabled = true/.test(compose),
      api: /\[api\]\s+enabled = true/.test(compose),
      image: compose.includes('image: farcasterorg/hypersnap:latest'),
    },
  );
  const peers = (text) =>
    new Set(
      (text.match(/bootstrap_peers = "([^"]+)"/)?.[1] ?? '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean),
    );
  const hsPeers = peers(compose);
  const scPeers = peers(sc.read('docker-compose.mainnet.yml'));
  check(
    'bootstrap peers shared with upstream',
    { hypersnap: 9, upstream: 9, shared: 8 },
    { hypersnap: hsPeers.size, upstream: scPeers.size, shared: [...hsPeers].filter((p) => scPeers.has(p)).length },
  );
  check(
    'upstream ships and runs the onchain validator-config pull; Hypersnap does not',
    { upstreamScript: true, upstreamCompose: true, hypersnapScript: false, hypersnapCompose: false },
    {
      upstreamScript: sc.exists('scripts/apply-onchain-config.sh'),
      upstreamCompose: sc.read('docker-compose.mainnet.yml').includes('apply-onchain-config.sh'),
      hypersnapScript: hs.exists('scripts/apply-onchain-config.sh'),
      hypersnapCompose: compose.includes('apply-onchain-config'),
    },
  );
  const hsVal = hs.read('validators.toml');
  const scVal = sc.read('validators.toml');
  check(
    'validators.toml is upstream 8f82bcc with only the title changed',
    { title: '# Hypersnap Mainnet Validator Sets', restIdentical: true },
    { title: hsVal.split('\n')[0], restIdentical: hsVal.split('\n').slice(1).join('\n') === scVal.split('\n').slice(1).join('\n') },
  );
  check(
    'Hypersnap validators.toml lacks the v18 sets (moria key absent)',
    false,
    hsVal.includes('bd465c947fe1acfac219fec2fb2ae1e8a13e2acd0498c413f2e54c946ea95095'),
  );
  check(
    'a read node verifies commit signatures and drops blocks from unexpected signers',
    { verify: true, drop: true, dropLog: true },
    {
      verify: hs.read('src/consensus/read_validator.rs').includes('verify_signatures(&commits, &self.validator_sets)'),
      drop: hs.read('src/core/util.rs').includes('Block contained signatures from unexpected signers'),
      dropLog: hs.read('src/consensus/read_validator.rs').includes('Dropping decided block because its signatures are invalid'),
    },
  );

  // engine parity
  const ver = hs.read('src/version/version.rs');
  const mainnet = ver.slice(ver.indexOf('ENGINE_VERSION_SCHEDULE_MAINNET'), ver.indexOf('ENGINE_VERSION_SCHEDULE_TESTNET'));
  const schedule = {};
  for (const m of mainnet.matchAll(/active_at:\s*(\d+),[^\n]*\n\s*version:\s*EngineVersion::V(\d+)/g)) {
    schedule[`V${m[2]}`] = new Date(Number(m[1]) * 1000).toISOString().slice(0, 10);
  }
  check(
    'Hypersnap mainnet engine schedule matches upstream for V16-V20',
    { V16: '2026-05-07', V17: '2026-06-04', V18: '2026-06-22', V19: '2026-07-27', V20: '2026-08-13' },
    Object.fromEntries(['V16', 'V17', 'V18', 'V19', 'V20'].map((v) => [v, schedule[v]])),
  );
  check(
    'Hypersnap gates V20 embeds and has no V21 channel gates',
    { v20: true, channelGates: false, upstreamHasChannelGates: true },
    {
      v20: /IncreaseEmbedLimitForAllUsers => self >= &EngineVersion::V20/.test(ver),
      channelGates: ver.includes('ChannelMessages'),
      upstreamHasChannelGates: sc.read('src/version/version.rs').includes('ChannelMessages'),
    },
  );
  const keyBody = (src) => {
    const proto = src.read('proto/definitions/message.proto');
    const body = proto.slice(proto.indexOf('message KeyAddBody {'), proto.indexOf('}', proto.indexOf('message KeyAddBody {')));
    return {
      scopes: body.includes('repeated int32 scopes = 9;'),
      ttl: body.includes('uint32 ttl = 10;'),
      maxTtl: src.read('src/core/validations/key.rs').match(/pub const MAX_KEY_TTL_SECONDS: u32 = ([^;]+);/)?.[1],
    };
  };
  check(
    'gasless keys carry scopes and a sliding ttl capped at 90 days, in Hypersnap as upstream',
    { hypersnap: { scopes: true, ttl: true, maxTtl: '90 * 24 * 60 * 60' }, upstream: { scopes: true, ttl: true, maxTtl: '90 * 24 * 60 * 60' } },
    { hypersnap: keyBody(hs), upstream: keyBody(sc) },
  );

  // the API layer
  let apiLines = 0;
  const apiRoutes = new Set();
  for (const f of walk(join(hs.dir, 'src/api'), ['.rs'])) {
    const text = readFileSync(f, 'utf8');
    apiLines += lines(text);
    for (const m of text.matchAll(/"(\/v2\/farcaster\/[^" ]*)"/g)) {
      const p = m[1].replace(/\/$/, '');
      if (!/cool-app|nonsense/.test(p)) apiRoutes.add(p);
    }
  }
  const oas = S.OAS.read('src/api/spec.yaml');
  const oasPaths = new Set([...oas.matchAll(/^ {2}(\/v2\/farcaster\/[^:\n]+):/gm)].map((m) => m[1].replace(/\/$/, '')));
  // Written as "all but one" so it holds as Neynar adds and removes paths: the
  // page counted 103 of 104 on 2026-10-23, and the spec has since dropped one.
  check(
    'Hypersnap route literals cover all but one path in Neynar OpenAPI',
    { hypersnap: 140, missing: 1, neynarOnly: ['/v2/farcaster/fungible/owner/relevant/bulk'] },
    {
      hypersnap: apiRoutes.size,
      missing: oasPaths.size - [...apiRoutes].filter((p) => oasPaths.has(p)).length,
      neynarOnly: [...oasPaths].filter((p) => !apiRoutes.has(p)).sort(),
    },
  );
  const http = hs.read('src/api/http.rs');
  check('size of the API layer', { httpRs: 5723, srcApi: 30845 }, { httpRs: lines(http), srcApi: apiLines });
  const writeArm = http.slice(http.indexOf("// Write action stubs — these require managed signer infrastructure"), http.indexOf("Write operations require submitting signed Farcaster messages via the gRPC SubmitMessage endpoint"));
  check(
    'mutating routes answer 501 and point at SubmitMessage',
    { text: true, routes: ['/v2/farcaster/message', '/v2/farcaster/signer', '/v2/farcaster/signer/signed_key', '/v2/farcaster/login/nonce', '/v2/farcaster/login/authorize', '/v2/farcaster/user/register', '/v2/farcaster/storage/buy', '/v2/farcaster/reaction', '/v2/farcaster/follow'] },
    {
      text: http.includes('StatusCode::NOT_IMPLEMENTED,\n                    "Write operations require submitting signed Farcaster messages via the gRPC SubmitMessage endpoint"'),
      routes: ['/v2/farcaster/message', '/v2/farcaster/signer', '/v2/farcaster/signer/signed_key', '/v2/farcaster/login/nonce', '/v2/farcaster/login/authorize', '/v2/farcaster/user/register', '/v2/farcaster/storage/buy', '/v2/farcaster/reaction', '/v2/farcaster/follow'].filter((r) => writeArm.includes(`"${r}")`)),
    },
  );
  expectText('managed Neynar endpoints answer 501 on a self-hosted node', http, 'This endpoint requires managed infrastructure not available on a self-hosted node');
  expectText('"for you" is an alias of the trending feed', http, '// "For you" feed — alias to trending as personalization');
  expectText('feeds are following and trending, computed on demand', hs.read('src/api/feeds.rs'), /Feeds are computed on-demand[\s\S]*Following Feed[\s\S]*Trending Feed\*\*: Top casts by engagement score/);
  check('trending keeps the top 1000 and defaults to a 24-hour window', { size: '1000', hours: '24' }, {
    size: hs.read('src/api/feeds.rs').match(/const TRENDING_RANKING_SIZE: usize = (\d+);/)?.[1],
    hours: hs.read('src/api/config.rs').match(/fn default_trending_window_hours\(\) -> u32 \{\s*(\d+)/)?.[1],
  });
  check('search engines', ['Tantivy', 'Meilisearch'], [...(hs.read('src/api/config.rs').match(/pub enum SearchEngine \{([\s\S]*?)\n\}/)?.[1] ?? '').matchAll(/^\s{4}(\w+),/gm)].map((m) => m[1]));
  const server = hs.read('src/network/http_server.rs');
  check(
    'v2 routes share the node HTTP port and the protocol write path is retained',
    { v2: true, submit: true, grpc: true },
    {
      v2: server.includes('if handler.can_handle(req.method(), path)'),
      submit: server.includes('(&Method::POST, "/v1/submitMessage")'),
      grpc: hs.read('src/network/server.rs').includes('async fn submit_message_to_mempool('),
    },
  );
  check(
    'hyper mode: config flag, gossip capability, design doc, stub CLI',
    { config: true, gossip: true, design: '# Hyper Mode Architecture', stub: true, proto: true },
    {
      config: /pub struct HyperConfig \{\s*pub enabled: bool,/.test(hs.read('src/hyper/mod.rs')),
      gossip: hs.read('src/network/gossip.rs').includes('cap == CAPABILITY_HYPER'),
      design: hs.read('docs/hyper.md').split('\n')[0],
      stub: hs.read('src/bin/hyper.rs').includes('let report = HyperDiffReport {'),
      proto: hs.exists('proto/definitions/hyper.proto'),
    },
  );
  expectText('the smoke test defaults to the public node', hs.read('scripts/test-v2-api.sh'), 'BASE="${1:-https://haatz.quilibrium.com}"');
  expectText('the launcher warns there is no token', hs.read('scripts/hypersnap.sh'), 'The network has not yet released a token. Running a node at this time will not earn tokens.');
  const reqs = ['- 16 GB of RAM', '- 4 CPU cores or vCPUs', '- 1.5TB of free storage'];
  check('node requirements are Snapchain\'s', { hypersnap: reqs, upstream: reqs }, {
    hypersnap: reqs.filter((r) => hs.read('README.md').includes(r)),
    upstream: reqs.filter((r) => sc.read('README.md').includes(r)),
  });
  expectText('the build pins a forked signature library', hs.read('README.md'), 'CassOnMars/eth-signature-verifier');

  // what the docs say
  const introLines = [
    'Hypersnap is a Rust implementation of a Farcaster node. Alongside the core consensus + gossip layer, it exposes an HTTP API at `/v2/farcaster/*` that mirrors the shape of the broader Farcaster v2 API ecosystem so existing client SDKs and patterns work unchanged.',
    'It is **not** an identity system. Hypersnap reads identity state from the on-chain `IdRegistry` contract.',
    'It is **not** a walled garden. Every public read endpoint is unauthenticated',
  ];
  check('docs introduction statements', introLines, introLines.filter((t) => hd.read('src/introduction.md').includes(t)));
  const limitLines = [
    'Hypersnap is designed to be run by node operators for their own apps, not as a centralized API vendor',
    'There is **no built-in per-IP rate limit** on the public read endpoints.',
    '- Default: **1000 events per 60 seconds**, per webhook.',
    '- **Webhooks:** `max_webhooks_per_owner` (default **25**).',
  ];
  check('docs rate-limit statements', limitLines, limitLines.filter((t) => hd.read('src/concepts/rate-limits.md').includes(t)));
  expectText('webhook management signs EIP-712 with the Hypersnap domain on chain 10', hd.read('src/concepts/authentication.md'), 'const domain  = { name: "Hypersnap", version: "1", chainId: 10 };');
  const guideLines = ['Every one of these is a single unauthenticated GET against a Hypersnap node.', "- **You don't submit casts through this API.**"];
  check('build-a-client guide statements', guideLines, guideLines.filter((t) => hd.read('src/guides/build-a-client.md').includes(t)));
  expectText('the docs name the public node', hd.read('src/playground.md'), 'haatz.quilibrium.com');

  // what hypersnap.org is generated from
  const site = hw.json('src/data/farcasterorg-sources.json');
  check(
    'hypersnap.org curated facts',
    { org: '2026-02-15', node: 'https://haatz.quilibrium.com', prefix: '/v2/farcaster', requirements: ['16 GB RAM', '4 CPU cores or vCPUs', '1.5 TB free storage', 'Public IP address', 'Ports 3381-3383 exposed on TCP and UDP'], notice: 'The network has not yet released a token. Running a node at this time will not earn tokens.' },
    { org: site.organization?.createdAt?.slice(0, 10), node: site.publicNode?.baseUrl, prefix: site.publicNode?.apiPrefix, requirements: site.node?.requirements, notice: site.node?.noRewardsNotice },
  );
  expectText('the site is built by Arca Computer', hw.read('README.md'), 'built and maintained by [Arca Computer](https://arca.computer)');

  // Opencaster
  expectText('Opencaster is AGPL-3.0', oc.read('LICENSE'), /GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3/);
  const ocLines = ['**An open source client for everyone. Powered by Arca Computer. Runs on Hypersnap.**', 'forked from [Quorum Desktop](https://github.com/QuilibriumNetwork/quorum-desktop)', 'This is an independent client, not an official Quorum or Farcaster release.'];
  check('Opencaster README statements', ocLines, ocLines.filter((t) => oc.read('README.md').includes(t)));
  const worker = oc.read('hypersnap/worker/index.ts');
  check(
    'Opencaster worker: one upstream, the protocol write path, a 64 KiB cap',
    { upstream: true, write: true, cap: true },
    {
      upstream: worker.includes("const UPSTREAM = 'https://haatz.quilibrium.com';"),
      write: worker.includes("const isWrite = path === '/v1/submitMessage';"),
      cap: worker.includes('Signed message exceeds 64 KiB.'),
    },
  );
  const clientLines = [
    'It generates a random Ed25519 posting key in the browser and asks a compatible wallet app to approve it using `eth_signTypedData_v4`.',
    'No Farcaster-operated login service is involved.',
    'gasless KEY_ADD',
    'Default device keys request `[1, 3, 4]`: casts/replies and adding/removing reactions.',
    'require a separate, explicit approval for a new key with `[1, 3, 4, 5, 6, 11]`.',
    'All permission sets use a **seven-day sliding inactivity window**',
    'this version has no failover or independent indexer',
    'Excluded: creating Farcaster accounts, paid storage/on-chain registration, seed recovery, wallet transfers, DM transport, push notifications, video uploads, end-user media deletion, and mini-app execution.',
    'This is a beta, and no independent security audit is claimed.',
    'no Farcaster-hosted API client, account service, websocket, or source dependency was imported',
  ];
  check('Opencaster signing model, gateway dependency, exclusions and status', clientLines, clientLines.filter((t) => oc.read('hypersnap/README.md').includes(t)));
}

// --- docs/research/both-networks.md -------------------------------------------------

{
  const sl = S.snapchain;
  const ma = S['farcasterorg-miniapps'];
  const fl = S.fatline;
  const ce = S['farcaster-census'];

  // Farcaster side after 2026-10-15: the protocol work continued
  expectText('Snapchain release on the day of the deal', sl.read('CHANGELOG.md'), /^## \[0\.14\.3\] - 2026-10-15$/m);
  const val = sl.read('validators.toml');
  check(
    'the v18 validator swap: heights and names',
    { shard0: '48_632_000', shard2: '49_147_000', shard1: '49_311_000', comment: true },
    {
      shard0: val.match(/# v18 \(registry configVersion 18\)[^\n]*\n[^\n]*on block shard 0\n\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)/)?.[1],
      shard2: val.match(/# v18: same swap on message shard 2\n\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)/)?.[1],
      shard1: val.match(/# v18: same swap on message shard 1\n\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)/)?.[1],
      comment: val.includes('# v18 (registry configVersion 18): moria (bd465c...) and isengard (be846f...)'),
    },
  );
  expectText('upstream pulls validator config from the chain at boot', sl.read('docker-compose.mainnet.yml'), '/app/apply-onchain-config.sh config.toml || exit 1');
  const vdoc = sl.read('site/docs/pages/validators.mdx');
  check(
    'validator docs: seven keys, five of them Neynar, five signatures commit',
    { neynar: 5, uno: 1, degen: 1, rule: true },
    {
      neynar: count(vdoc, /\| Neynar \|/g),
      uno: count(vdoc, /\| Uno \|/g),
      degen: count(vdoc, /\| Degen \|/g),
      rule: vdoc.includes('All seven validators carry equal weight. A block commits once more than two thirds of them have signed it, which is five of seven'),
    },
  );
  expectText('fc cast-add gained format_version (chained casts work continues)', sl.read('cli/src/main.rs'), 'format_version: u32,');

  // Cassie Heart's packages: login without Farcaster's server
  expectText('the miniapps fork keeps the Merkle copyright', ma.read('LICENSE'), 'Copyright (c) 2024-present Merkle Manufactory Inc.');
  check(
    'the farcasterorg packages and versions',
    { sdk: ['@farcasterorg/miniapp-sdk', '0.4.0'], auth: ['@farcasterorg/quick-auth', '0.2.0'] },
    {
      sdk: [ma.json('packages/miniapp-sdk/package.json').name, ma.json('packages/miniapp-sdk/package.json').version],
      auth: [ma.json('packages/quick-auth/package.json').name, ma.json('packages/quick-auth/package.json').version],
    },
  );
  const qa = ma.read('packages/quick-auth/README.md');
  const qaLines = [
    'Quick Auth without an auth server.',
    'This library verifies one against\nFarcaster protocol state read from a hub.',
    'drop-in replacement for [`@farcaster/quick-auth`]',
    'const client = createClient() // hubUrl defaults to https://haatz.quilibrium.com',
    '- Starts with `hqa1.`, followed by the base64url message and signature.',
    'Uses `/v1/fidAddressType`, `/v1/verificationsByFid`, `/v1/signer` and\n`/v1/onChainEventsByFid`.',
  ];
  check('quick-auth README statements', qaLines, qaLines.filter((t) => qa.includes(t)));
  expectText('the SDK side: protocol auth with no auth server', ma.read('packages/miniapp-sdk/src/protocolAuth.ts'), 'Protocol Quick Auth: like `sdk.quickAuth`, but with no auth server.');
  check(
    'both node kinds serve the four hub endpoints quick-auth calls',
    { snapchain: 4, hypersnap: 4 },
    {
      snapchain: ['fidAddressType', 'verificationsByFid', 'signer', 'onChainEventsByFid'].filter((e) => S.snapchain.read('src/network/http_server.rs').includes(`"/v1/${e}"`)).length,
      hypersnap: ['fidAddressType', 'verificationsByFid', 'signer', 'onChainEventsByFid'].filter((e) => S.hypersnap.read('src/network/http_server.rs').includes(`"/v1/${e}"`)).length,
    },
  );

  // fatline: the stall as witnessed, and the two-network client design
  expectText('fatline is MIT', fl.read('LICENSE'), 'MIT License');
  const fr = fl.read('README.md');
  const frLines = [
    "Hypersnap: stood still 13:00–18:37 UTC because the validator list in Hypersnap's repository misses Farcaster's 2026-10-22 validator change ([issue #41](https://github.com/farcasterorg/hypersnap/issues/41)); our setup now takes the list from Snapchain, and it is catching up.",
    'Farcaster and Hypersnap side by side need two servers.',
    'Both reported ~914 million messages on 2026-10-21.',
    "Neynar's hosted node API now charges per request over x402 (0.01 USDC) instead of an API key.",
    '| Public keyless node in the config | `crackle.farcaster.xyz:3381` | `haatz.quilibrium.com` |',
    'Choose one and every read and post goes only through it; if it is down, you get an error naming it, never a quiet switch.',
    'a message on both networks becomes one item with two statuses',
    'Checked on 2026-10-22 for FID 18350: haatz and our own Hypersnap node each gave the same 4,824 messages',
  ];
  check('fatline README statements', frLines, frLines.filter((t) => fr.includes(t)));
  const note = fl.read('research/STATE-OF-FARCASTER-2026-10-18.md');
  const noteLines = [
    'was posted **October 17, 2026, 14:47:30 UTC**',
    '| Read nodes do not accept writes | They accept message submissions and relay them to validators |',
    '| An app key needs a small Optimism transaction | Gasless app keys are available |',
    'lists seven equally weighted validator keys: five Neynar, one Uno, and one Degen',
  ];
  check("fatline's note on the prize and its clarification", noteLines, noteLines.filter((t) => note.includes(t)));

  // the vote, counted from public data
  expectText('the census is MIT', ce.read('LICENSE'), 'MIT License');
  const census = ce.json('data/final-numbers.json');
  check(
    'the ballot contract and the counts the page quotes',
    { contract: '0x4ecfed276c566aeb49da1f3a888e8dbb7263028d (Base)', holders: 24578, asOf: 'Base block 52,840,567 = 2026-10-20T04:28:01Z', announcement: '2026-10-15T17:47Z' },
    { contract: census.chain?.contract, holders: census.chain?.holders_signed, asOf: census.chain?.as_of, announcement: census.frames?.announcement },
  );
  check(
    'opt-outs, restrictions and the status endpoint',
    { optOutsMin: true, restricted: true, endpoint: true, tokenIdIsFid: true },
    {
      optOutsMin: JSON.stringify(census).includes('481'),
      restricted: JSON.stringify(census).includes('263'),
      endpoint: ce.read('README.md').includes('`GET client.farcaster.xyz/v2/user?fid=N` → `viewerContext.optInStatus`, no login'),
      tokenIdIsFid: ce.read('README.md').includes('tokenId = fid'),
    },
  );
}

// --- docs/research/optimal-design.md ------------------------------------------------

{
  const hf = S['hypersnap-fork'];
  const sc = S.snapchain;
  const sm = S.smashcast;
  const qc = S.quilcast;
  const on = S['opencaster-now'];
  const hwn = S['hypersnapweb-now'];

  // --- Farcaster's side, as it stands ---
  check(
    'Snapchain and Hypersnap are both GPL-3.0',
    { snapchain: true, snapchainAtOldPin: true, hypersnap: true },
    {
      snapchain: /GNU GENERAL PUBLIC LICENSE\s+Version 3/.test(sc.read('LICENSE')),
      snapchainAtOldPin: /GNU GENERAL PUBLIC LICENSE\s+Version 3/.test(S['snapchain-8f82bcc'].read('LICENSE')),
      hypersnap: /GNU GENERAL PUBLIC LICENSE\s+Version 3/.test(hf.read('LICENSE')),
    },
  );
  const scLog = sc.read('CHANGELOG.md');
  const logLines = [
    '## [0.15.0] - 2026-10-23',
    '- *(cast)* Allow 10k casts and banners for all users, not just Pro (#1054)',
    '- *(version)* Schedule V21 and V22 on mainnet for 2026-10-23 12:00 UTC (#1083)',
    '## [0.16.0] - 2026-10-28',
    '- *(consensus)* Tighten validation of decided values and peer messages (#1089)',
  ];
  check('Snapchain changelog: two releases in the week after the deal', logLines, logLines.filter((t) => scLog.includes(t)));
  let scMentionsHypersnap = 0;
  for (const dir of ['src', 'site/docs']) {
    for (const f of walk(join(sc.dir, dir), ['.rs', '.mdx', '.md'])) {
      if (/hypersnap/i.test(readFileSync(f, 'utf8'))) scMentionsHypersnap += 1;
    }
  }
  check('Snapchain source and docs do not mention Hypersnap', 0, scMentionsHypersnap);

  // --- the fork, as scheduled in code ---
  check('Hypersnap version at the pinned commit (0.17.21 on 2026-11-24, 0.17.22 on 2026-11-27)', '0.17.22', hf.read('Cargo.toml').match(/^version = "([^"]+)"/m)?.[1]);
  const fv = hf.read('validators.toml');
  const forkLines = [
    '# Initial Hypersnap fork: eight validators collected in issue #51.',
    '# Reference time: 2026-11-12 08:52:39 UTC; projected activation: 2026-11-12 20:52:39 UTC (12 hours later).',
    '# Activation time is an estimate; consensus activates at the exact heights below.',
  ];
  check('the fork schedule as written in validators.toml', forkLines, forkLines.filter((t) => fv.includes(t)));
  const sets = [...fv.matchAll(/\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)\nshard_ids = \[ (\d) \]\nvalidator_public_keys = \[\n([\s\S]*?)\n\]/g)].map((m) => ({
    at: Number(m[1].replaceAll('_', '')),
    shard: Number(m[2]),
    keys: [...m[3].matchAll(/"([0-9a-f]{64})"/g)].map((k) => k[1]),
  }));
  // fork heights, validator keys and their rotation: see the 2026-11-25 section
  const table = (name) => {
    const body = fv.slice(fv.indexOf(`[${name}]`)).split('\n\n')[0];
    return Object.fromEntries([...body.matchAll(/^"(\d)" = ([\d_]+)$/gm)].map((m) => [m[1], Number(m[2].replaceAll('_', ''))]));
  };
  check(
    'gossip topics and native registration switch at the same heights',
    { gossip: { 0: 50477529, 1: 51161786, 2: 50996940 }, native: { 0: 50477529, 1: 51161786, 2: 50996940 } },
    { gossip: table('gossip.topic_cutovers'), native: table('consensus.native_registration.activation_heights') },
  );
  check('Hypersnap now carries the v18 sets it lacked on 2026-10-22', true, fv.includes('bd465c947fe1acfac219fec2fb2ae1e8a13e2acd0498c413f2e54c946ea95095'));
  const fver = hf.read('src/version/version.rs');
  const fmain = fver.slice(fver.indexOf('ENGINE_VERSION_SCHEDULE_MAINNET'), fver.indexOf('ENGINE_VERSION_SCHEDULE_TESTNET'));
  const fsched = {};
  for (const m of fmain.matchAll(/active_at:\s*(\d+),[^\n]*\n\s*version:\s*EngineVersion::V(\d+)/g)) {
    fsched[`V${m[2]}`] = new Date(Number(m[1]) * 1000).toISOString().slice(0, 10);
  }
  check(
    "Hypersnap's engine schedule ends at V23, with its own channel gate at V24",
    { V21: '2026-10-23', V22: '2026-10-23', V23: '2026-10-29', V24: false, channelsAtV24: true },
    { V21: fsched.V21, V22: fsched.V22, V23: fsched.V23, V24: 'V24' in fsched, channelsAtV24: /ProtocolFeature::ChannelMessages\s*\|\s*ProtocolFeature::VerificationsOnShardZero => self >= &EngineVersion::V24/.test(fver) },
  );

  // --- the relay ---
  const shuttle = hf.read('docs/shuttle.md');
  const shuttleLines = [
    "network's mempool. It does not relay consensus, block certificates, on-chain\nevents, Fname system transfers, or Hyper envelopes.",
    'Existing Snapchain validators will not relay the new topics',
    'signers and storage. The shuttle cannot transfer those prerequisites between\nnetworks; RPC validation failures are logged and skipped.',
    'A successful publish means gossipsub queued the message to subscribed peers, not\nthat consensus included it.',
    'Both sides use the same Farcaster network ID.',
  ];
  check('relay documentation statements', shuttleLines, shuttleLines.filter((t) => shuttle.includes(t)));
  const relay = hf.read('src/shuttle/relay.rs');
  check(
    'the relay carries message types 1-8 and 11-17 by default, channel types only when listed, and never a native account',
    { types: true, channelsOptIn: true, nativeSkipped: true, keyAdd: true, bytesVerbatim: true },
    {
      types: hf.read('src/shuttle/config.rs').includes('(1..=8).chain(11..=17).collect()'),
      channelsOptIn: shuttle.replace(/\s+/g, ' ').includes('Channel types 18–21 require an explicit allowlist and remain subject to destination protocol validation.'),
      nativeSkipped: /if crate::native_registration::is_native_fid\(data\.fid\)\s*\|\| data\.r#type == proto::MessageType::NativeOnboard as i32\s*\{\s*return None;/.test(relay),
      keyAdd: relay.includes('| (16, Some(Body::KeyAddBody(_)))') && relay.includes('| (17, Some(Body::KeyRemoveBody(_)))'),
      bytesVerbatim: relay.includes('// Preserve signed bytes verbatim.'),
    },
  );
  expectText('README: what the relay is', hf.read('README.md'), "The standalone `shuttle` binary relays compatible signed user messages from each\nnetwork's committed blocks to the opposite mempool");

  // --- native accounts and storage ---
  const native = hf.read('docs/native-registration.md');
  const nativeLines = [
    'work, validator-assigned FIDs beginning at `4294967296` (`2^32`), and a',
    'The port includes no token, staking, reward, fee-market, Falcon, or validator-election\nchanges.',
    'native FIDs as decimal strings; use `BigInt` or strings in clients.',
    'The release uses a 22-bit minimum difficulty',
    'Storage slots stop affecting admission, storage-derived message rate limits,\nverification quotas, and quota pruning at each shard\'s configured fork height.',
    'Neither native registrations nor messages authored by native FIDs are\nrelayed to Snapchain by the shuttle',
  ];
  check('native registration documentation statements', nativeLines, nativeLines.filter((t) => native.includes(t)));
  check(
    'native fids start at 2^32 and storage limits switch off with the fork',
    { first: '1 << 32', gate: true, unlimited: true },
    {
      first: hf.read('src/native_registration.rs').match(/pub const FIRST_NATIVE_FID: u64 = ([^;]+);/)?.[1],
      gate: /pub fn storage_limits_disabled\(&self\) -> bool \{[\s\S]{0,400}crate::native_registration::fork_active\(/.test(hf.read('src/storage/store/stores.rs')),
      unlimited: /if self\.storage_limits_disabled\(\) \{[\s\S]{0,900}limit: u64::MAX,/.test(hf.read('src/storage/store/stores.rs')),
    },
  );

  // --- telling the networks apart, and the node role ---
  const fhttp = hf.read('src/network/http_server.rs');
  const shttp = sc.read('src/network/http_server.rs');
  check(
    'only a Hypersnap node answers the native-registration routes',
    { hypersnap: ['"/v1/nativeAccount"', '"/v1/nativeRegistration"'], snapchain: [] },
    {
      hypersnap: ['"/v1/nativeAccount"', '"/v1/nativeRegistration"'].filter((r) => fhttp.includes(r)),
      snapchain: ['"/v1/nativeAccount"', '"/v1/nativeRegistration"'].filter((r) => shttp.includes(r)),
    },
  );
  const infoMsg = hf.read('proto/definitions/request_response.proto');
  check(
    '/v1/info names no network',
    ['version', 'db_stats', 'peerId', 'num_shards', 'shard_infos', 'next_engine_version_timestamp'],
    [...infoMsg.slice(infoMsg.indexOf('message GetInfoResponse {'), infoMsg.indexOf('}', infoMsg.indexOf('message GetInfoResponse {'))).matchAll(/^\s+(?:repeated )?\w+ (\w+) = \d+;/gm)].map((m) => m[1]),
  );
  expectText('a node infers its role; old read_node settings are ignored', hf.read('site/docs/pages/node-types.mdx'), 'Legacy `read_node` and `SNAPCHAIN_READ_NODE` settings are ignored');

  // --- the API a client would read ---
  const fapiRoutes = new Set();
  for (const f of walk(join(hf.dir, 'src/api'), ['.rs'])) {
    for (const m of readFileSync(f, 'utf8').matchAll(/"(\/v2\/farcaster\/[^" ]*)"/g)) {
      const p = m[1].replace(/\/$/, '');
      if (!/cool-app|nonsense/.test(p)) fapiRoutes.add(p);
    }
  }
  const oasSpec = S.OAS.read('src/api/spec.yaml');
  const oasSet = new Set([...oasSpec.matchAll(/^ {2}(\/v2\/farcaster\/[^:\n]+):/gm)].map((m) => m[1].replace(/\/$/, '')));
  check(
    'route coverage of the pinned Neynar spec at the fork commit',
    { hypersnap: 140, neynar: 103, shared: 102 },
    { hypersnap: fapiRoutes.size, neynar: oasSet.size, shared: [...fapiRoutes].filter((p) => oasSet.has(p)).length },
  );
  const fapi = hf.read('src/api/http.rs');
  const needed = ['feed/following', 'feed/trending', 'feed/channels', 'feed/user/replies_and_recasts', 'following/suggested', 'followers/relevant', 'cast/metrics', 'cast/conversation', 'notifications', 'user/bulk', 'reactions/cast', 'channel'];
  check(
    'the reads Home needs to rank and explain have handlers, not stubs',
    needed,
    needed.filter((r) => new RegExp(`"/v2/farcaster/${r}"[^\\n]*=> \\{`).test(fapi)),
  );
  check(
    '"for you" is still trending; trending filters by the app that registered the signing key',
    { alias: true, include: true, exclude: true, viewer: true },
    {
      alias: fapi.includes('// "For you" feed — alias to trending as personalization'),
      include: hf.read('docs/trending-feed.md').includes('| `include_signer_fids` | Return casts signed by keys registered by any of these app FIDs. |'),
      exclude: hf.read('docs/trending-feed.md').includes('| `exclude_signer_fids` | Skip casts signed by keys registered by any of these app FIDs. |'),
      viewer: fapi.includes('params.get("viewer_fid")'),
    },
  );
  expectText('writes still answer 501 on the v2 API', fapi, 'Write operations require submitting signed Farcaster messages via the gRPC SubmitMessage endpoint');

  // --- a fork of the reference client that went protocol-direct ---
  expectText('SmashCast keeps the reference client licence', sm.read('LICENSE'), 'Copyright (c) 2026 Neynar, Inc.');
  const smr = sm.read('packages/farcaster-protocol/README.md');
  const smLines = [
    '## What was checked against mainnet (16 Oct 2026)',
    '| `https://haatz.quilibrium.com` | Default. Snapchain 0.13.5, `Access-Control-Allow-Origin: *`, `OPTIONS /v1/submitMessage` returns 204, so the browser can submit without a proxy. |',
    '| `https://snap.farcaster.xyz:3381` | Read replica, version 0.14.2. `OPTIONS /v1/submitMessage` is 404, so a browser preflight fails. Server-side validate/submit still parse 0.18.11 messages. |',
    'This costs no gas. It is not proven with a real custody signature in this repo',
    '`0.18.11` ships the `KEY_ADD` protobuf and `makeMessage`, but not `makeKeyAdd` / `getGaslessSignedKeyRequestMetadata`',
    "is the user's own casts plus `castsByFid` for the first page of follows (`linksByFid`, 24 accounts, 4 casts each), merged newest-first.",
  ];
  check('SmashCast protocol package statements', smLines, smLines.filter((t) => smr.includes(t)));
  check(
    'the gasless key signing domain, in a client and in Snapchain',
    { client: true, snapchain: 'Farcaster KeyAdd' },
    {
      client: /export const GASLESS_KEY_DOMAIN = \{\s*name: 'Farcaster KeyAdd',\s*version: '1',\s*chainId: 1,/.test(sm.read('packages/farcaster-protocol/src/constants.ts')),
      snapchain: sc.read('src/core/validations/key.rs').match(/pub const KEY_DOMAIN_NAME: &str = "([^"]+)";/)?.[1],
    },
  );

  // --- clients that already read a node directly ---
  expectText('Quilcast is MIT', qc.read('LICENSE'), 'MIT License');
  const qcLines = [
    'It talks straight to [Hypersnap](https://hypersnap.org), the Farcaster network that Quilibrium runs, rather than through a hosted API, and your signing keys stay in your own browser.',
    'writes are protobuf messages signed in the browser and posted to `/v1/submitMessage`',
    'it depends on the Hypersnap node it reads from (`haatz.quilibrium.com` by default, changeable in Settings)',
  ];
  check('Quilcast README statements', qcLines, qcLines.filter((t) => qc.read('README.md').includes(t)));
  const onLines = [
    'Production configuration currently uses the public Haatz node as its primary during the private-node reinstall',
    'Eligible reads make at most one backup attempt after transport failure, timeout or HTTP 5xx, within one 20-second deadline.',
    'Signed submissions are never replayed automatically',
  ];
  check("Opencaster's gateway policy today", onLines, onLines.filter((t) => on.read('apps/web-client/README.md').includes(t)));
  const snapTs = hwn.read('src/lib/snap.ts');
  check(
    'hypersnap.org on the token and on client developers',
    { contract: true, disclaimer: true, clients: true },
    {
      contract: snapTs.includes('contract: "0x49B5a631F54927c0007232844f06FE18cbf69786"') && snapTs.includes('chain: "Ethereum"'),
      disclaimer: snapTs.includes('// A listing is not evidence of issuer authority or adopted protocol economics.'),
      clients: snapTs.includes("A maintainer intends app-FID-usage-attributed coverage for full-client developers and acknowledges the proposal's omission; not a payable entitlement."),
    },
  );

  // --- running nodes, and small facts the design leans on ---
  const fatlineReadme = S.fatline.read('README.md');
  const costLines = ['~$2.50/day', '(~400 GB compressed, ~600 GB unpacked)', 'Farcaster: in sync at 12:25 UTC (5 h 43 min after it answered)'];
  check("one operator's measured cost, snapshot size and sync time for a read node", costLines, costLines.filter((t) => fatlineReadme.includes(t)));
  check(
    'the following feed can include recasts; a relayed duplicate is dropped by hash',
    { withRecasts: true, dedupe: true },
    {
      withRecasts: hf.read('src/api/http.rs').includes('params.get("with_recasts")'),
      dedupe: hf.read('docs/shuttle.md').includes('publish may be delivered again, which mempool message hashes deduplicate.'),
    },
  );
  check(
    'why browser-posting clients default to the Hypersnap node',
    { writable: true, preflightFails: true },
    {
      writable: sm.read('packages/farcaster-protocol/src/constants.ts').includes("/** Writable public Snapchain node. CORS allows browser submitMessage. */\nexport const DEFAULT_HUB_URL = 'https://haatz.quilibrium.com';"),
      preflightFails: sm.read('packages/farcaster-protocol/src/constants.ts').includes("/** Official read replica. Browser submit preflight fails (OPTIONS 404). */\nexport const SNAP_READ_HUB_URL = 'https://snap.farcaster.xyz:3381';"),
    },
  );

  // --- one node: what a Hypersnap node follows, and what decides it ---
  const forkHeights = ['50_477_529', '50477529', '51_161_786', '51161786', '50_996_940', '50996940', '50_433_538', '50433538', '51_119_199', '51119199', '50_954_121', '50954121'];
  let rustFilesNamingForkHeights = 0;
  for (const f of walk(join(hf.dir, 'src'), ['.rs'])) {
    const text = readFileSync(f, 'utf8');
    if (forkHeights.some((h) => text.includes(h))) rustFilesNamingForkHeights += 1;
  }
  check('the fork is configuration: no Rust source names its heights', 0, rustFilesNamingForkHeights);
  check(
    'without a schedule, mainnet keeps Farcaster gossip topics and storage limits',
    { legacyTopics: true, storageLimitsStay: true },
    {
      legacyTopics: /if self\.cutovers\.is_empty\(\) \{\s*return vec!\[self\.network != proto::FarcasterNetwork::Mainnet\];/.test(hf.read('src/network/topic_schedule.rs')),
      storageLimitsStay: /pub fn storage_limits_disabled\(&self\) -> bool \{\s*if self\.native_registration\.activation_heights\.is_empty\(\) \{\s*return false;/.test(hf.read('src/storage/store/stores.rs')),
    },
  );
  const forkCompose = hf.read('docker-compose.mainnet.yml');
  const peerSet = (text) => new Set((text.match(/bootstrap_peers = "([^"]+)"/)?.[1] ?? '').split(',').map((p) => p.trim()).filter(Boolean));
  const forkPeers = peerSet(forkCompose);
  const upstreamPeers = peerSet(sc.read('docker-compose.mainnet.yml'));
  check(
    "the stock install takes the fork from a mounted validators.toml; its compose file still lists only Farcaster's peers, and the file now ships Hypersnap's discovery seeds",
    { mounted: true, fetched: true, peers: 9, sameAsUpstream: 9, peersInValidatorsToml: true },
    {
      mounted: forkCompose.includes('- ./validators.toml:/app/validators.toml:ro') && forkCompose.includes('cat /app/validators.toml >> config.toml'),
      fetched: hf.read('scripts/hypersnap.sh').includes('fetch_file_from_repo "$VALIDATORS_FILE_PATH" "validators.toml"'),
      peers: forkPeers.size,
      sameAsUpstream: [...forkPeers].filter((p) => upstreamPeers.has(p)).length,
      peersInValidatorsToml: /bootstrap_peers|direct_peers|\/ip4\//.test(fv),
    },
  );
  check(
    'a read node re-executes blocks and stops on a root mismatch; the relay needs a node on each side',
    { rootCheck: true, relayNeedsBoth: true },
    {
      rootCheck: hf.read('src/storage/store/engine.rs').includes('"Shard root mismatch"') && sc.read('src/storage/store/engine.rs').includes('"Shard root mismatch"'),
      relayNeedsBoth: shuttle.includes("You can replace these with your own nodes. RPC must be the gRPC endpoint. Both\nnodes must retain blocks from the requested starting heights."),
    },
  );
  expectText("one operator's Hypersnap node outgrew its disk", fatlineReadme, 'Our Hypersnap node also keeps 1 day of blocks: every block since genesis outgrew its 685 GB disk.');

  // --- Home's own code, where the design says it already fits ---
  const reasons = readFileSync(join(HOME, 'packages/home-personalization/src/reasons/index.ts'), 'utf8');
  const sourcesTs = readFileSync(join(HOME, 'packages/home-client-core/src/sources.ts'), 'utf8');
  check(
    'the kernel already has the reason taxonomy and the fetcher seam the design uses',
    { types: 10, groups: ['direct', 'network', 'discovery', 'promoted'], leafFetcher: true, sourceError: true, allFailed: true },
    {
      types: [...(reasons.match(/export const REASON_TYPES = \[([\s\S]*?)\] as const;/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].length,
      groups: [...(reasons.match(/export const REASON_GROUPS = \[([\s\S]*?)\] as const;/)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]),
      leafFetcher: sourcesTs.includes('export type LeafFetcher = ('),
      sourceError: sourcesTs.includes('export type SourceError = { source: LeafSource; error: unknown };'),
      allFailed: sourcesTs.includes('export class AllSourcesFailedError extends Error'),
    },
  );
}

// --- docs/design/experience-walkthrough.md ------------------------------------------

{
  const hf = S['hypersnap-fork'];
  const sc = S.snapchain;
  const qc = S.quilcast;
  const on = S['opencaster-now'];
  const docs = S.docs;
  const kernel = (rel) => readFileSync(join(HOME, 'packages/home-personalization/src', rel), 'utf8');

  // --- what is on screen today: Home's own copy ---
  const reasonsTs = kernel('reasons/index.ts');
  check(
    'the ten chip labels, in the order of the reason types',
    ['Following', 'Following · older', 'Friend of a friend', 'Recasted', 'Replied to', 'Pinned', 'Popular in channel', 'Popular', 'Suggested', 'Promoted'],
    [...reasonsTs.matchAll(/^\s+chip: '([^']+)',$/gm)].map((m) => m[1]),
  );
  check(
    'the four group labels and the two sheet sentences',
    { groups: ['People you follow', 'Through your network', 'Discovery', 'Promoted'], because: true, unknown: true },
    {
      groups: [...(reasonsTs.match(/export const GROUP_LABELS[^{]*\{([\s\S]*?)\};/)?.[1] ?? '').matchAll(/: '([^']+)'/g)].map((m) => m[1]),
      because: reasonsTs.includes("return `You're seeing this because ${d.because}.`;"),
      unknown: reasonsTs.includes("return `We don't have a description for this yet (${type}).`;"),
    },
  );
  const patch = readFileSync(join(HOME, 'docs/integration/reference-patch/seam-and-chip.patch'), 'utf8');
  const sheetButtons = ['Less of this', 'None of this', 'More of this'];
  check(
    'the patched client ships the sheet buttons, the score line and the hidden row',
    { buttons: sheetButtons, score: true, noBoostForPromoted: true, hiddenRow: true },
    {
      buttons: sheetButtons.filter((b) => new RegExp(`^\\+\\s+${b}$`, 'm').test(patch)),
      score: patch.includes('meta.score {score.toFixed(2)}'),
      noBoostForPromoted: patch.includes('{descriptor?.boostable !== false && ('),
      hiddenRow: patch.includes('data-testid="home-hidden-row"') && patch.includes('{UNDO_LABEL[row.cause]}'),
    },
  );
  const receiptsTs = kernel('pipeline/receipts.ts');
  const actionsTs = kernel('prefs/actions.ts');
  check(
    'receipts copy and mute durations as the page quotes them',
    { summary: true, groupUndo: 'Turn back on', keywordUndo: 'Unmute', durations: ['24 hours', '7 days', '30 days', 'Forever'] },
    {
      summary: receiptsTs.includes("return `${n} cast${n === 1 ? '' : 's'} hidden on this page.`;"),
      groupUndo: receiptsTs.match(/'muted-group': '([^']+)'/)?.[1],
      keywordUndo: receiptsTs.match(/'muted-keyword': '([^']+)'/)?.[1],
      durations: [...(actionsTs.match(/export const MUTE_DURATIONS = \[([\s\S]*?)\] as const;/)?.[1] ?? '').matchAll(/label: '([^']+)'/g)].map((m) => m[1]),
    },
  );
  const specTypes = kernel('feedspec/types.ts');
  check(
    'a feed can be sourced from home, following, a channel, a list, a search or a blend',
    ['home', 'following', 'channel', 'list', 'search', 'blend'],
    [...specTypes.matchAll(/^\s*(?:export type Source\w+ = \{ )?kind: '([a-z]+)'/gm)].map((m) => m[1]),
  );

  // --- what a node gives a client ---
  const http = hf.read('src/api/http.rs');
  const stubsAt = http.indexOf('// Write action stubs');
  const stubs = http.slice(stubsAt, http.indexOf('StatusCode::NOT_FOUND', stubsAt));
  const stubbed = [
    '(Method::POST, "/v2/farcaster/cast")',
    '(Method::POST, "/v2/farcaster/reaction")',
    '(Method::POST, "/v2/farcaster/follow")',
    '(Method::POST, "/v2/farcaster/block")',
    '(Method::POST, "/v2/farcaster/mute")',
    '(Method::POST, "/v2/farcaster/channel/follow")',
    '(Method::DELETE, "/v2/farcaster/channel/member")',
    '(Method::POST, "/v2/farcaster/notifications/mark_seen")',
    '(Method::POST, "/v2/farcaster/storage/buy")',
    '(Method::POST, "/v2/farcaster/user/register")',
  ];
  check(
    'a Hypersnap node answers 501 to channel follows, mutes, blocks, mark-seen and storage purchases',
    { stubbed, notImplemented: true },
    { stubbed: stubbed.filter((t) => stubs.includes(t)), notImplemented: stubs.includes('StatusCode::NOT_IMPLEMENTED') },
  );
  const handled = [
    '"/v2/farcaster/feed/following" =>',
    '"/v2/farcaster/feed/trending" =>',
    '"/v2/farcaster/feed/channels" =>',
    '"/v2/farcaster/channel/search" =>',
    '"/v2/farcaster/channel/trending" =>',
    '"/v2/farcaster/notifications" =>',
    '"/v2/farcaster/cast/search" =>',
    '"/v2/farcaster/user/search" =>',
  ];
  check('the reads each surface needs have handlers on a Hypersnap node', handled, handled.filter((t) => http.includes(t)));
  const channelsRs = hf.read('src/api/channels.rs');
  check(
    'a node derives channels from casts, and a member is an account that posted',
    { indexer: true, members: true, parent: true },
    {
      indexer: channelsRs.startsWith('//! Channels Indexer for tracking Farcaster channel activity.'),
      members: channelsRs.includes('/// Number of unique users who have cast in this channel.\n    pub member_count: u64,'),
      parent: channelsRs.includes('use crate::proto::cast_add_body::Parent;'),
    },
  );

  const fs = on.read('apps/web-client/FEATURE_SUPPORT.md');
  const opencasterSays = [
    "Discover is trending; Hypersnap's `for_you` handler aliases trending, so we do not label it personalized.",
    'Hypersnap leaves `viewer_context` empty.',
    'The node omits reaction subtype and does not provide a complete historical inbox.',
    'Saved channels are browser shortcuts, not network subscriptions. Participant counts represent accounts that posted. Subscription/member writes are upstream stubs and are not shown as supported actions.',
    'Network block/mute writes are stubs.',
    'Unsupported hosted features are not presented as working controls: Farcaster DMs, managed account registration, push delivery, miniapp execution/catalogs, trading, video processing, paid storage, protocol pins, channel subscription management or a personalized recommendation model.',
  ];
  check("another client's feature matrix, written against Hypersnap 0.13.5: what it says (some of it is out of date at 0.17.21, see the validation pass)", opencasterSays, opencasterSays.filter((t) => fs.includes(t)));

  // --- posting and follows ---
  const castRs = sc.read('src/core/validations/cast.rs');
  check(
    'a cast may carry four embeds for every account since V20, and 10,000 bytes',
    { four: true, gate: 'V20', bytes: true },
    {
      four: /if is_pro_user \|\| version\.is_enabled\(ProtocolFeature::IncreaseEmbedLimitForAllUsers\) \{\s+4\s+\} else \{\s+2\s+\}/.test(castRs),
      gate: sc.read('src/version/version.rs').match(/ProtocolFeature::IncreaseEmbedLimitForAllUsers => self >= &EngineVersion::(V\d+)/)?.[1],
      bytes: castRs.includes('Ok(CastType::TenKCast) if text_bytes.len() > 10_000 =>'),
    },
  );
  check(
    'a block is a link type, and follow compaction cannot delete it',
    { accepted: true, durable: true },
    {
      accepted: sc.read('src/core/validations/link_tests.rs').includes('assert!(validations::link::validate_link_type("block").is_ok());'),
      durable: sc.read('src/storage/store/account/link_store.rs').includes('own type (so a "follow" compaction can\'t delete "block" links)'),
    },
  );

  // --- channels, messages: what only Farcaster's servers do ---
  const apiMd = docs.read('docs/reference/farcaster/api.md');
  const apiLines = [
    'The hostname is always `https://api.farcaster.xyz`.',
    'Authenticated endpoints use a self-signed token, signed as an App Key for FID:',
    'List all channels. No parameters. Not paginated. Not authenticated.',
    '- `POST /fc/channel-follows`',
    '- `DELETE /fc/channel-follows`',
  ];
  check("following a channel is a call to Farcaster's API; listing channels is public", apiLines, apiLines.filter((t) => apiMd.includes(t)));
  const dcMd = docs.read('docs/reference/farcaster/direct-casts.md');
  let mentionDirect = 0;
  for (const repo of [sc, hf]) {
    for (const dir of ['src', 'proto']) {
      for (const f of walk(join(repo.dir, dir), ['.rs', '.proto'])) {
        if (/direct.?cast|direct.?message/i.test(readFileSync(f, 'utf8'))) mentionDirect += 1;
      }
    }
  }
  check(
    "direct casts: outside the protocol by Farcaster's own page, and in neither node's source",
    { stated: true, intent: true, filesMentioning: 0 },
    {
      stated: dcMd.includes('Direct casts are currently not part of the protocol.'),
      intent: dcMd.includes('https://farcaster.xyz/~/inbox/create/[fid]?text=[message]'),
      filesMentioning: mentionDirect,
    },
  );

  // --- the reference client: what lives on Farcaster's servers ---
  const clientApi = readFileSync(join(SNAPSHOT, 'packages/farcaster-client-data/src/client/FarcasterApiClient.ts'), 'utf8');
  const endpoints = [...new Set([...clientApi.matchAll(/['`](\/v\d\/[A-Za-z0-9/_-]+)/g)].map((m) => m[1]))];
  const withWord = (w) => endpoints.filter((e) => e.includes(w)).length;
  check(
    "the reference client's calls to Farcaster's servers, by surface",
    { directCast: 33, wallet: 17, upload: 4, bookmark: 1, mutedUsers: true },
    {
      directCast: withWord('direct-cast'),
      wallet: withWord('wallet'),
      upload: withWord('upload'),
      bookmark: withWord('bookmark'),
      mutedUsers: endpoints.includes('/v2/get-muted-users'),
    },
  );
  expectText(
    "the reference web client's wallet page is one sentence",
    readFileSync(join(SNAPSHOT, 'apps/farcaster-web/src/pages/wallet/WalletPage.tsx'), 'utf8'),
    'Farcaster Wallet is available on Farcaster mobile.',
  );

  // --- how one live client handles what the networks do not ---
  const qr = qc.read('README.md');
  const quilcastSays = [
    "Direct casts aren't part of the Farcaster protocol, so the custody key signs farcaster.xyz's authorization once and Quilcast keeps a token that opens direct casts and nothing else",
    'Farcaster only gives upload URLs to accounts that have a Warpcast signer',
    "Farcaster has neither, so they're Quilcast's own",
    'you send about $0.20 of ETH on Optimism',
  ];
  check('Quilcast on its inbox, uploads, mutes and the price of an account', quilcastSays, quilcastSays.filter((t) => qr.includes(t)));
}

// --- docs/research/messages-and-wallet.md -------------------------------------------

{
  const sc = S.snapchain;
  const hf = S['hypersnap-fork'];
  const qc = S.quilcast;
  const qs = S['quorum-shared'];
  const qd = S['quorum-desktop'];
  const qm = S['quorum-mobile'];
  const xd = S['xmtp-docs'];
  const lx = S.libxmtp;
  const sdk = S['base-account-sdk'];
  const sw = S['coinbase-smart-wallet'];
  const wg = S.wagmi;
  const flat = (t) => t.replace(/\s+/g, ' ');

  // --- messages: nothing on either network ---
  const types = (src) =>
    Object.fromEntries(
      [...(src.read('proto/definitions/message.proto').match(/enum MessageType \{([\s\S]*?)\n\}/)?.[1] ?? '').matchAll(/^\s*MESSAGE_TYPE_([A-Z_0-9]+) = (\d+);/gm)]
        .filter((m) => m[1] !== 'NONE')
        .map((m) => [m[1], Number(m[2])]),
    );
  const scTypes = types(sc);
  const hfTypes = types(hf);
  check(
    'Hypersnap carries the message types Snapchain does, plus account registration',
    { snapchain: 19, onlyOnHypersnap: { NATIVE_ONBOARD: 160 }, onlyOnSnapchain: [] },
    {
      snapchain: Object.keys(scTypes).length,
      onlyOnHypersnap: Object.fromEntries(Object.entries(hfTypes).filter(([k]) => !(k in scTypes))),
      onlyOnSnapchain: Object.keys(scTypes).filter((k) => !(k in hfTypes)),
    },
  );

  // --- messages: how two clients reach Farcaster's inbox ---
  const dmRelay = qc.read('server/dm.mjs');
  const upload = qc.read('server/upload.mjs');
  check(
    "Quilcast reaches Farcaster's inbox through a relay that presents as farcaster.xyz",
    { inbox: true, token: true, sig65: true, origin: true, ownSiteOnly: true, signedText: true },
    {
      inbox: dmRelay.includes("inbox: ['GET', '/v2/direct-cast-inbox', ['category', 'filter', 'cursor', 'limit']],"),
      token: dmRelay.includes('`/v2/get-dc-auth-token?${new URLSearchParams({ message, signature })}`'),
      sig65: dmRelay.includes('!/^0x[0-9a-f]{130}$/i.test(signature)'),
      origin: upload.includes("export const FC_HEADERS = { origin: 'https://farcaster.xyz', referer: 'https://farcaster.xyz/', accept: 'application/json' }"),
      ownSiteOnly: upload.includes("// farcaster.xyz's API answers its own site only"),
      signedText: qc.read('src/write.ts').includes('URI: https://client.farcaster.xyz/v2/get-dc-auth-token'),
    },
  );
  const dcAuth = qm.read('services/farcaster/directCastAuth.ts');
  check(
    "Quorum's mobile app reaches Farcaster's inbox the same way",
    { origin: true, ownSiteOnly: true, sameAsQuilcast: true },
    {
      origin: dcAuth.includes("export const FARCASTER_SITE_HEADERS = {\n  origin: 'https://farcaster.xyz',"),
      ownSiteOnly: dcAuth.includes("/** farcaster.xyz's API answers its own site only. */"),
      sameAsQuilcast: flat(dcAuth).includes('`/v2/get-dc-auth-token` exchanges it for the token. Quilcast opens messages * the same way.'),
    },
  );

  // --- messages: Quorum ---
  const qsPkg = qs.json('package.json');
  const cryptoTypes = qs.read('src/crypto/types.ts');
  check(
    'Quorum: an MIT library with X3DH, Double Ratchet and Triple Ratchet on Curve448',
    { name: '@quilibrium/quorum-shared', version: '2.1.0-45', license: 'MIT', sections: ['X3DH Key Agreement', 'Double Ratchet', 'Triple Ratchet'], curve448: true, wasm: true, readme: true },
    {
      name: qsPkg.name,
      version: qsPkg.version,
      license: qsPkg.license,
      sections: [...cryptoTypes.matchAll(/^\/\/ ============ (X3DH Key Agreement|Double Ratchet|Triple Ratchet) ============$/gm)].map((m) => m[1]),
      curve448: cryptoTypes.includes("type: 'ed448';") && cryptoTypes.includes("type: 'x448';"),
      wasm: qs.read('src/crypto/wasm-provider.ts').includes('js_triple_ratchet_encrypt(params: string): string;'),
      readme: qs.read('README.md').includes('End-to-end encryption (Wasm-based) and Ed448 message signing.'),
    },
  );
  const qdReadme = qd.read('README.md');
  const qdCfg = qd.read('src/config/config.quorum.ts');
  check(
    "Quorum's applications are copyleft, in beta on the web, and speak to one company's servers",
    { desktop: true, mobile: true, beta: true, api: true, ws: true, wasmSdk: '^2.1.0-2' },
    {
      desktop: /GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3/.test(qd.read('LICENSE')),
      mobile: /GNU GENERAL PUBLIC LICENSE\s+Version 3/.test(qm.read('LICENSE')),
      beta: qdReadme.includes('- **Web Browser** - [Live app (beta)](https://app.quorummessenger.com/)'),
      api: qdCfg.includes("const PROD_API_URL = 'https://api.quorummessenger.com';"),
      ws: qdCfg.includes("const PROD_WS_URL = 'wss://api.quorummessenger.com/ws';"),
      wasmSdk: qd.json('package.json').dependencies?.['@quilibrium/quilibrium-js-sdk-channels'],
    },
  );
  const cryptoDoc = qd.read('.agents/docs/cryptographic-architecture.md');
  check(
    'Quorum uses Double Ratchet for one-to-one and Triple Ratchet for groups',
    { dm: true, groups: true },
    {
      dm: cryptoDoc.includes('| **Double Ratchet** | DMs (1:1 conversations) | Optimal for two-party communication |'),
      groups: cryptoDoc.includes('| **Triple Ratchet** | Spaces (group conversations) | Efficient for multi-party groups |'),
    },
  );
  expectText(
    "Quorum's own team built a rig to investigate lost and undecryptable messages",
    flat(qdReadme),
    'for the DM transport investigation: reproducing decrypt failures, measuring send-vs-arrive loss, and testing session recovery unattended.',
  );
  const fcLink = qm.read('services/calling/farcaster-link.ts');
  const quorumClient = qm.read('services/api/quorumClient.ts');
  check(
    'a Farcaster account and a Quorum inbox are linked by two signatures and found by fid',
    { custodySigns: true, quorumSigns: true, bidirectional: true, byFid: true, indexTrustsQuorumSide: true },
    {
      custodySigns: fcLink.includes('const fcMessage = `quorum:link:${quorumAddress}`;'),
      quorumSigns: fcLink.includes('const quorumMessage = `farcaster:link:${custodyAddress}`;'),
      bidirectional: fcLink.includes(' * Generate a bidirectional Farcaster ↔ Quorum identity link.'),
      byFid: quorumClient.includes('return await this.fetch(`/users/by-fid/${fid}`, {'),
      indexTrustsQuorumSide: flat(quorumClient).includes('written whenever a user posts a public profile with a * Farcaster link whose Quorum-side signature verifies.'),
    },
  );

  // --- messages: XMTP ---
  const xFaq = xd.read('docs/pages/chat-apps/intro/faq.mdx');
  const xStart = xd.read('docs/pages/fund-agents-apps/get-started.md');
  const xIdentity = xd.read('docs/pages/protocol/identity.mdx');
  const xLines = [
    'Currently supported identity types include Ethereum EOAs, Ethereum smart contract wallets, and passkeys.',
    '- Multiple installations can access the same inbox (up to 10)',
  ];
  check('XMTP identities: ordinary wallets, smart contract wallets and passkeys; ten installations', xLines, xLines.filter((t) => xIdentity.includes(t)));
  check(
    'XMTP: audited MLS, about $5 per 100,000 messages, a gateway for chat apps, nodes run by one company as of April 2026',
    { audit: true, fee: true, usdc: true, gateway: true, operator: true, mainnetExpected: true },
    {
      audit: xFaq.includes('its use of Messaging Layer Security (MLS) was completed by [NCC Group](https://www.nccgroup.com/) in Dec 2024.'),
      fee: xd.read('docs/pages/fund-agents-apps/calculate-fees.mdx').includes('Network fees are estimated to cost $5 per 100,000 chat messages, inclusive of all fee types.'),
      usdc: xd.read('docs/pages/fund-agents-apps/calculate-fees.mdx').includes('**All XMTP network fees are paid in USDC**'),
      gateway: xStart.includes('[Deploy your gateway service](/fund-agents-apps/run-gateway) (required for chat apps only)'),
      operator: xFaq.includes('with all nodes currently hosted by XMTP Labs. XMTP Labs currently absorbs all message storage and retrieval costs.'),
      mainnetExpected: xStart.includes('Mainnet of the decentralized XMTP Network is expected to launch in early 2026.'),
    },
  );
  const scwChains = Object.keys(lx.json('crates/xmtp_id/src/scw_verifier/chain_urls_default.json'));
  const browserPkg = lx.json('sdks/browser/package.json');
  check(
    'XMTP verifies smart wallets on eleven chains including Ethereum, Optimism and Base; its browser storage has one owner',
    { chains: 11, wanted: ['eip155:1', 'eip155:10', 'eip155:8453'], pkg: '@xmtp/browser-sdk', license: 'MIT', oneOwner: true, repoLicense: true },
    {
      chains: scwChains.length,
      wanted: ['eip155:1', 'eip155:10', 'eip155:8453'].filter((c) => scwChains.includes(c)),
      pkg: browserPkg.name,
      license: browserPkg.license,
      oneOwner: lx.read('sdks/browser/README.md').includes('OPFS has one owner per origin. A second tab that opens persistent storage gets'),
      repoLicense: lx.read('LICENSE').startsWith('MIT License'),
    },
  );

  // --- wallet: what a smart wallet can sign for a Farcaster account ---
  const recoverFn = (src) => {
    const t = src.read('src/core/validations/key.rs');
    const at = t.indexOf('fn recover_from_typed_data(');
    return t.slice(at, t.indexOf('\n}\n', at));
  };
  const scKey = sc.read('src/core/validations/key.rs');
  check(
    'a gasless key is approved by recovering an ordinary key from 65 bytes, identically on both nodes',
    { length: true, recover: true, mustEqualCustody: true, sameOnHypersnap: true, noContractPath: true },
    {
      length: recoverFn(sc).includes('if signature.len() != 65 {\n        return Err(ValidationError::InvalidSignature);'),
      recover: recoverFn(sc).includes('sig.recover_address_from_prehash(&prehash)'),
      mustEqualCustody: scKey.includes("/// EIP-712 custody signature; recovered signer must equal the FID's custody address."),
      sameOnHypersnap: recoverFn(sc).length > 100 && recoverFn(sc) === recoverFn(hf),
      noContractPath: !/1271|isValidSignature|contract_signature/.test(scKey),
    },
  );
  const nativeReg = hf.read('src/native_registration.rs');
  check(
    'a Hypersnap-only account is registered by an ordinary key',
    { length: true, recover: true },
    {
      length: nativeReg.includes('if b.custody_signature.len() != 65 || !matches!(b.custody_signature[64], 0 | 1 | 27 | 28) {'),
      recover: /\.recover_address_from_prehash\(&digest\)\s+\.map_err\(\|_\| invalid\("invalid custody signature"\)\)\?\s+!= Address::from\(custody\)/.test(nativeReg),
    },
  );
  const chainsFn = sc.read('src/connectors/onchain_events/mod.rs');
  check(
    'an address on a profile may be a contract wallet, checked on a chain, with the claim on Ethereum or Optimism',
    { verifier: true, claimChains: '[0, 1, 5, 10, 420]', outOfConsensus: true, rpcChains: ['1', '10', '8453'] },
    {
      verifier: sc.read('src/core/validations/contract_signature.rs').startsWith('//! On-chain signature verification for EOA, ERC-1271, and ERC-6492 signatures.'),
      claimChains: sc.read('src/core/validations/verification.rs').match(/const EIP_712_FARCASTER_VERIFICATION_CLAIM_CHAIN_IDS: \[u16; 5\] = (\[[^\]]+\]);/)?.[1],
      outOfConsensus: sc.read('src/core/validations/verification.rs').includes('// Verification of contract signatures must happen out of consensus loop.\n        1 => Ok(()),'),
      rpcChains: [...(chainsFn.match(/pub fn from_chain_id\(chain_id: u32\) -> Option<Self> \{([\s\S]*?)_ => None/)?.[1] ?? '').matchAll(/(\d+) => Some\(Chain::/g)].map((m) => m[1]),
    },
  );
  check(
    "Farcaster's contracts and its sign-in verifier accept contract signatures",
    { idRegistry: true, gateways: true, signIn: true, jfs: true },
    {
      idRegistry: S.contracts.read('src/IdRegistry.sol').includes('isValid = idOf[custodyAddress] == fid && SignatureChecker.isValidSignatureNow(custodyAddress, digest, sig);'),
      gateways: S.contracts.read('src/abstract/Signatures.sol').includes('if (!SignatureChecker.isValidSignatureNow(signer, digest, sig)) {'),
      signIn: S['auth-monorepo'].read('packages/auth-client/README.md').includes('An Ethereum connector, used to query the Farcaster contracts and verify smart contract wallet signatures.'),
      jfs: S['auth-monorepo'].read('packages/jfs/src/index.ts').includes('* When provided, supports ERC-1271, ERC-6492, and ERC-8010 signatures.'),
    },
  );

  // --- wallet: Coinbase Smart Wallet as it stands ---
  const swReadme = sw.read('README.md');
  const swBullets = ['- Multiple owners', '- Passkey owners and Ethereum address owners', '- Cross-chain replayability for owner updates and other actions: sign once, update everywhere. '];
  check(
    'the smart wallet contract: MIT, many owners, passkeys or addresses, signatures bound to chain and address',
    { bullets: swBullets, mit: true, bound: true, addOwner: true, erc4337: true },
    {
      bullets: swBullets.filter((t) => swReadme.includes(t)),
      mit: sw.read('LICENSE.md').startsWith('MIT License'),
      bound: flat(sw.read('src/ERC1271.sol')).includes('The domain separator of this outer hash contains the chain id and address of this contract'),
      addOwner: sw.read('src/MultiOwnable.sol').includes('function addOwnerAddress(address owner) external virtual onlyOwner {'),
      erc4337: swReadme.includes('[ERC-4337](https://eips.ethereum.org/EIPS/eip-4337) compliant smart contract wallet from Coinbase.'),
    },
  );
  const sdkPkg = sdk.json('packages/account-sdk/package.json');
  check(
    "Coinbase's SDK: name, version, licence, its third product name, and the window it opens",
    { name: '@base-org/account', version: '2.6.0', license: 'Apache-2.0', released: true, rebrand: true, window: true },
    {
      name: sdkPkg.name,
      version: sdkPkg.version,
      license: sdkPkg.license,
      released: sdk.read('packages/account-sdk/CHANGELOG.md').includes('## [2.6.0](https://github.com/base/account-sdk/compare/account-v2.5.13...account-v2.6.0) (2026-10-29)'),
      rebrand: sdk.read('README.md').includes('> **Rebrand:** Base Account is now Coinbase Wallet. The npm package remains `@base-org/account` — it has not been renamed or merged. `@base-org/account` is still the current recommended SDK for connecting to Coinbase Wallet until the next-generation Coinbase Wallet SDK is ready.'),
      window: sdk.read('packages/account-sdk/src/core/constants.ts').includes("export const CB_KEYS_URL = 'https://keys.coinbase.com/connect';"),
    },
  );
  const baseConnector = wg.read('packages/connectors/src/baseAccount.ts');
  check(
    'wagmi ships a connector for it',
    { version: '8.2.4', connector: true, wraps: true },
    {
      version: wg.json('packages/connectors/package.json').version,
      connector: baseConnector.includes('export function baseAccount(parameters: BaseAccountParameters = {}) {'),
      wraps: baseConnector.includes("import type { createBaseAccountSDK, ProviderInterface } from '@base-org/account'"),
    },
  );
  const webPkg = JSON.parse(readFileSync(join(SNAPSHOT, 'apps/farcaster-web/package.json'), 'utf8'));
  check(
    'the reference web client uses wagmi with an empty connector list; as of the 2026-11-27 snapshot its package list names neither the wagmi connectors package nor Privy (removed on 11-25 as unused), while its code still names an embedded wallet and the mobile app still has Privy code',
    { wagmi: true, connectorsPkg: false, vendor: false, mobilePrivy: true, empty: true, embedded: true },
    {
      wagmi: 'wagmi' in webPkg.dependencies,
      connectorsPkg: '@wagmi/connectors' in webPkg.dependencies,
      vendor: '@privy-io/react-auth' in webPkg.dependencies,
      mobilePrivy: existsSync(join(SNAPSHOT, 'apps/farcaster-mobile/src/constants/Privy.ts')),
      empty: readFileSync(join(SNAPSHOT, 'apps/farcaster-web/src/utils/wagmi.ts'), 'utf8').includes('  transports,\n  connectors: [],\n});'),
      embedded: readFileSync(join(SNAPSHOT, 'apps/farcaster-web/src/contexts/WalletProvider.tsx'), 'utf8').includes('// Get Warpcast embedded wallet'),
    },
  );
  expectText('Home is MIT, so only MIT and Apache libraries can be used', readFileSync(join(HOME, 'LICENSE'), 'utf8'), 'MIT License');

  // --- limitations, option by option ---
  const sdkSrc = (rel) => sdk.read(`packages/account-sdk/src/${rel}`);
  check(
    "Coinbase's SDK: reporting on by default, a pop-up window, and a header Home must not send",
    { defaultOn: true, onUnlessFalse: true, reportsTo: true, popup: true, coop: true },
    {
      defaultOn: sdkSrc('core/provider/interface.ts').includes('   * Whether to enable functional telemetry.\n   * @default true'),
      onUnlessFalse: sdkSrc('interface/builder/core/createBaseAccountSDK.ts').includes('if (options.preference.telemetry !== false) {'),
      reportsTo: sdkSrc('core/telemetry/initCCA.ts').includes("apiEndpoint: 'https://cca-lite.coinbase.com',"),
      popup: sdkSrc('core/communicator/Communicator.ts').includes(' * This class is responsible for opening a popup window, posting messages to it,'),
      coop: sdkSrc('util/checkCrossOriginOpenerPolicy.ts').includes("Base Account SDK requires the Cross-Origin-Opener-Policy header to not be set to 'same-origin'."),
    },
  );
  expectText(
    'Quorum keeps no messages on a server, so cleared browser storage loses them',
    qd.read('.agents/docs/features/user-data-backup.md'),
    'scenarios where DM data is permanently unrecoverable due to the P2P architecture (no server-side message storage).',
  );
  expectText(
    "Quorum's MIT library is incomplete: hooks and utilities are still in the desktop app",
    qs.read('README.md'),
    '### Hooks *(planned migration)*\nReact Query hooks for data fetching and mutations. Currently in quorum-desktop, will be migrated here.',
  );
  expectText('Quorum has a paid tier, paid on Ethereum', qm.read('services/apex/apexPaymentService.ts'), ' * Quorum Apex subscription on Ethereum mainnet.');
  expectText(
    "Farcaster's inbox token covers text; images and reactions need a full session",
    flat(dcAuth),
    'Images and reactions still go * through the session token (`farcasterAuthToken`), as on farcaster.xyz.',
  );
  check(
    'as of April 2026 XMTP had not marked its browser SDK ready for either the test or the fee-charging network',
    { browserNotReady: 2, mainnetFunding: true },
    {
      browserNotReady: count(xStart, /🔴 Browser/g),
      mainnetFunding: /\| Payer wallets can be funded on Mainnet\s+\| 🔴\s+\|/.test(xStart),
    },
  );

  // --- approvals, interaction by interaction ---
  const signerTs = sdkSrc('sign/base-account/Signer.ts');
  const toWindowAt = signerTs.indexOf("        case 'eth_ecRecover':");
  const toWindow = signerTs.slice(toWindowAt, signerTs.indexOf('return this.sendRequestToPopup(request) as Promise<T>;', toWindowAt));
  const needWindow = ['personal_sign', 'eth_signTypedData_v4', 'eth_sendTransaction', 'wallet_sendCalls'];
  check(
    "signatures and payments open Coinbase's window; accounts, chain and reads are answered in the page",
    { window: needWindow, chainIdLocal: true, switchLocalFirst: true, readsGoToRpc: true },
    {
      window: needWindow.filter((m) => toWindow.includes(`case '${m}':`)),
      chainIdLocal: signerTs.includes("        case 'eth_chainId':\n          return numberToHex(this.chain.id) as T;"),
      switchLocalFirst: signerTs.includes('    const localResult = this.updateChain(chainId);\n    if (localResult) return null;'),
      readsGoToRpc: signerTs.includes('          return fetchRPCRequest(request, this.chain.rpcUrl) as Promise<T>;'),
    },
  );
  const webTs = sdkSrc('util/web.ts');
  check(
    "the window's size, what it is told about the page, and the notice shown when a browser blocks it",
    { width: '420', height: '700', origin: true, title: true, message: true, buttons: ['Continue', 'Cancel'] },
    {
      width: webTs.match(/const POPUP_WIDTH = (\d+);/)?.[1],
      height: webTs.match(/const POPUP_HEIGHT = (\d+);/)?.[1],
      origin: webTs.includes('    origin: window.location.origin,'),
      title: webTs.includes("const POPUP_BLOCKED_TITLE = '{app} wants to continue in Coinbase Wallet';"),
      message: webTs.includes("const POPUP_BLOCKED_MESSAGE = 'This action requires your permission to open a new window.';"),
      buttons: [...webTs.matchAll(/text: '(Continue|Cancel)',/g)].map((m) => m[1]),
    },
  );
  check(
    'the connection is remembered in the browser, and reconnecting asks for accounts without a window',
    { persisted: true, reconnect: true, firstConnect: true },
    {
      persisted: sdkSrc('store/store.ts').includes('storage: createJSONStorage(() => localStorage),'),
      reconnect: /if \(rest\.isReconnecting\)[\s\S]{0,200}method: 'eth_accounts',/.test(baseConnector),
      firstConnect: baseConnector.includes("method: 'wallet_connect',"),
    },
  );
  check(
    'quick pay: an app account whose key cannot be exported, funded by a spending limit, with gas sponsorship as an option',
    { keyNotExtractable: true, fundingDefault: true, routesThroughMain: true, sponsorship: true },
    {
      keyNotExtractable: sdkSrc('kms/crypto-key/index.ts').includes('const keypair = await WebCryptoP256.createKeyPair({ extractable: false });'),
      fundingDefault: sdkSrc('core/provider/interface.ts').includes("   * @default 'spend-permissions'\n   */\n  funding?: SubAccountFundingMode;"),
      routesThroughMain: signerTs.includes('// If we have never had a spend permission, we need to do this tx through the global account'),
      sponsorship: sdkSrc('core/provider/interface.ts').includes('  paymasterUrls?: Record<number, string>;'),
    },
  );
  expectText(
    'a passkey owner signs with a WebAuthn assertion, so every approval needs the passkey',
    swReadme,
    'If the signer is a secp256r1 public key, `signatureData` should be the the ABI encoding of a [`WebAuthnAuth`]',
  );
}

// --- docs/research/base-fork-feasibility.md -----------------------------------------

{
  const sc = S.snapchain;
  const hf = S['hypersnap-fork'];
  const flat = (t) => t.replace(/\s+/g, ' ');
  const oc = sc.read('src/connectors/onchain_events/mod.rs');

  const contractsFn = oc.slice(oc.indexOf('    fn contracts(&self) -> Vec<Contract> {'));
  const opArm = contractsFn.slice(contractsFn.indexOf('node_local_state::Chain::Optimism => vec!['), contractsFn.indexOf('node_local_state::Chain::Base => {'));
  const baseArm = contractsFn.slice(contractsFn.indexOf('node_local_state::Chain::Base => {'), contractsFn.indexOf('                contracts\n            }'));
  check(
    'a node follows accounts, keys and storage on Optimism, and Pro and channel ownership on Base',
    { optimism: ['storage_registry', 'key_registry', 'id_registry'], baseTier: true, baseChannel: true, channelUnsettled: true, firstBlocks: { op: '108864739', base: '31180908' } },
    {
      optimism: [...opArm.matchAll(/Contract::(\w+)\(\)/g)].map((m) => m[1]),
      baseTier: baseArm.includes('None => Contract::tier_registry(),'),
      baseChannel: baseArm.includes('kind: ContractKind::ChannelRegistrarController,') && baseArm.includes('// The mainnet controller address is added as a constant once the'),
      channelUnsettled: flat(oc).includes('and the chain the channel /// registry ends up on for mainnet is not settled.'),
      firstBlocks: {
        op: oc.match(/const OP_MAINNET_FIRST_BLOCK: u64 = (\d+);/)?.[1],
        base: oc.match(/const BASE_MAINNET_FIRST_BLOCK: u64 = (\d+);/)?.[1],
      },
    },
  );
  check(
    'the registry addresses a node follows',
    { id: '00000000Fc6c5F01Fc30151999387Bb99A9f489b', key: '00000000Fc1237824fb747aBDE0FF18990E59b7e', storage: '00000000fcce7f938e7ae6d3c335bd6a1a7c593d', tier: '0x00000000fc84484d585C3cF48d213424DFDE43FD' },
    {
      id: oc.match(/pub fn id_registry\(\) -> Self \{\s+Contract \{\s+address: address!\("([^"]+)"\)/)?.[1],
      key: oc.match(/pub fn key_registry\(\) -> Self \{\s+Contract \{\s+address: address!\("([^"]+)"\)/)?.[1],
      storage: oc.match(/pub fn storage_registry\(\) -> Self \{\s+Contract \{\s+address: address!\("([^"]+)"\)/)?.[1],
      tier: oc.match(/pub fn tier_registry\(\) -> Self \{\s+Contract \{\s+address: address!\("([^"]+)"\)/)?.[1],
    },
  );
  check(
    'names are resolved from ENS on Ethereum and from Basenames on Base',
    { l1: true, base: true },
    {
      l1: oc.includes('static ETH_L1_ENS_REGISTRY: Address = address!("00000000000C2E074eC69A0dFb2997BA6C7d2e1e");'),
      base: oc.includes('static BASE_MAINNET_ENS_REGISTRY: Address = address!("0xB94704422c2a1E396835A571837Aa5AE53285a95");'),
    },
  );
  check(
    'the six kinds of on-chain event a node stores',
    ['SIGNER', 'SIGNER_MIGRATED', 'ID_REGISTER', 'STORAGE_RENT', 'TIER_PURCHASE', 'CHANNEL_REGISTER'],
    [...(sc.read('proto/definitions/onchain_event.proto').match(/enum OnChainEventType \{([\s\S]*?)\n\}/)?.[1] ?? '').matchAll(/^\s*EVENT_TYPE_([A-Z_]+) = \d+;/gm)].map((m) => m[1]).filter((n) => n !== 'NONE'),
  );

  const nodeTypes = sc.read('site/docs/pages/node-types.mdx');
  const nodeLines = [
    '- A **read node** (`read_node = true`) follows the chain, stores the full state and serves the HTTP and gRPC APIs. Anyone can run one, and it is what [`snapchain.sh`](/guides/managing-a-node) installs.',
    '| Validator set and peers | Pulled from the onchain config registry at boot, then watched | Static: `validators.toml` and the compose file |',
    '| Block pruning | Never | Optional (`pruning.block_retention`) |',
    '**Validators** pull three keys from the `SnapchainConfigRegistry` contract every time they boot:',
    'The registry lives on Ethereum mainnet at [`0x00000000fc51aD6eb74EAE89ba4b01b1776fBA85`](https://etherscan.io/address/0x00000000fc51aD6eb74EAE89ba4b01b1776fBA85) for mainnet.',
  ];
  check("Farcaster's validators read their list from a contract on Ethereum; read nodes are open and use a file", nodeLines, nodeLines.filter((t) => nodeTypes.includes(t)));

  const validatorsPage = sc.read('site/docs/pages/validators.mdx');
  const operators = [...validatorsPage.matchAll(/^\| `[0-9a-f]+\.\.\.[0-9a-f]+`\s*\| (\w+) \|$/gm)].map((m) => m[1]);
  check(
    "Farcaster's documentation table still lists the pre-v18 operators: Neynar five, Uno, Degen",
    { count: 7, byOperator: { Neynar: 5, Uno: 1, Degen: 1 }, quorum: true },
    {
      count: operators.length,
      byOperator: Object.fromEntries([...new Set(operators)].map((o) => [o, operators.filter((x) => x === o).length])),
      quorum: validatorsPage.includes('A block commits once more than two thirds of them have signed it, which is five of seven'),
    },
  );
  // the authoritative list is validators.toml: its header names each key's operator and its v18 comment names the swap
  const scToml = sc.read('validators.toml');
  const header = Object.fromEntries([...scToml.matchAll(/^#\s+([0-9a-f]{64})\s+- (\w+) \(validator \d+\)$/gm)].map((m) => [m[1], m[2]]));
  const scSets = [...scToml.matchAll(/\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)\nshard_ids = \[ (\d) \]\nvalidator_public_keys = \[\n([\s\S]*?)\n\]/g)].map((m) => ({ at: Number(m[1].replaceAll('_', '')), shard: Number(m[2]), keys: [...m[3].matchAll(/"([0-9a-f]{64})"/g)].map((k) => k[1]) }));
  const latestSets = scSets.slice(-3);
  const latestKeys = latestSets[0]?.keys ?? [];
  const named = latestKeys.map((k) => header[k] ?? (k.startsWith('bd465c') ? 'moria' : k.startsWith('be846f') ? 'isengard' : '?'));
  check(
    "Farcaster's current validators, from validators.toml: seven keys on every shard, five of them Neynar's, the other two moria and isengard since v18",
    { heights: [48632000, 49147000, 49311000], keysPerShard: [7, 7, 7], sameKeys: true, byOperator: { Neynar: 5, moria: 1, isengard: 1 }, swapComment: true, threshold: '5 of 7' },
    {
      heights: latestSets.map((s) => s.at).sort((a, b) => a - b),
      keysPerShard: latestSets.map((s) => s.keys.length),
      sameKeys: latestSets.every((s) => JSON.stringify([...s.keys].sort()) === JSON.stringify([...latestKeys].sort())),
      byOperator: Object.fromEntries([...new Set(named)].map((o) => [o, named.filter((x) => x === o).length])),
      swapComment: scToml.includes('# v18 (registry configVersion 18): moria (bd465c...) and isengard (be846f...)\n# replace uno (80d780...) and degen (3376e3...) on block shard 0'),
      threshold: `${Math.floor((latestKeys.length * 2) / 3) + 1} of ${latestKeys.length}`,
    },
  );
  expectText(
    'contract signatures are checked before the queue, not in consensus',
    flat(sc.read('src/mempool/l1_validator.rs')),
    '//! Consensus only checks that these messages are well-formed, because the //! answers depend on chain RPCs that validators may see differently.',
  );
  expectText(
    'the design target was more than 9,000 messages a second',
    sc.read('site/docs/pages/whitepaper.mdx'),
    'The initial release of snapchain should support a TPS of [> 9000]',
  );
  check(
    "Hypersnap's own registration path is about 1,500 lines, and it keeps a conformance suite",
    { atLeast1400: true, ported: true, conformance: true },
    {
      atLeast1400: hf.read('src/native_registration.rs').split('\n').length - 1 >= 1400,
      ported: hf.read('docs/native-registration.md').includes("This selectively ports `pow`'s native registration"),
      conformance: hf.exists('tests/conformance/README.md'),
    },
  );
  expectText("Farcaster's contracts are MIT", S.contracts.read('LICENSE.md'), 'The MIT License (MIT)');
}

// --- the fork, after it: re-read 2026-11-13 --------------------------------------------

{
  const hf = S['hypersnap-fork'];
  const first = S['hypersnap-ce9d003'];
  const flat = (t) => t.replace(/\s+/g, ' ');
  const height = (text, re) => Number((text.match(re)?.[1] ?? '').replaceAll('_', ''));

  // --- the first schedule was replaced on the morning it was due ---
  const firstToml = first.read('validators.toml');
  const nowToml = hf.read('validators.toml');
  const firstShard0 = height(firstToml, /# Shard 0: snapshot [\d_]+;[^\n]*\n\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)/);
  const upstreamShard0AtReschedule = height(nowToml, /# Shard 0: snapshot ([\d_]+);/);
  check(
    'the first schedule: version 0.17.4, shard 0 at 50,433,538, projected 2026-11-12 09:25:20 UTC',
    { version: '0.17.4', shard0: 50433538, projected: true, postponedOnce: true },
    {
      version: first.read('Cargo.toml').match(/^version = "([^"]+)"/m)?.[1],
      shard0: firstShard0,
      projected: firstToml.includes('# Height snapshot: 2026-11-06 09:25:20 UTC; projected activation: 2026-11-12 09:25:20 UTC.'),
      postponedOnce: firstToml.includes('# Postponed by three days so peers can prepare after consensus was lost.'),
    },
  );
  check(
    "the schedule was moved twelve hours, after Farcaster's chain had already passed the first shard-0 height",
    { referenceTime: true, sampled: true, upstreamShard0: 50434679, firstHeightAlreadyPassed: true },
    {
      referenceTime: nowToml.includes('# Reference time: 2026-11-12 08:52:39 UTC; projected activation: 2026-11-12 20:52:39 UTC (12 hours later).'),
      sampled: nowToml.includes('# Source: upstream gRPC http://107.20.169.236:3383, sampled 2026-11-12 08:52:44 UTC.'),
      upstreamShard0: upstreamShard0AtReschedule,
      firstHeightAlreadyPassed: upstreamShard0AtReschedule > firstShard0,
    },
  );

  // --- what shipped after the new heights were reached ---
  const discovery = hf.read('docs/peer-discovery.md');
  const seeds = [...(nowToml.slice(nowToml.indexOf('[gossip.discovery]')).match(/bootstrap_peers = \[([\s\S]*?)\n\]/)?.[1] ?? '').matchAll(/"(\/(?:ip4|dns4)\/[^"]+)"/g)].length;
  check(
    'after activation Hypersnap shipped peer discovery and stalled-vote recovery; six of eight validators must be online',
    { title: true, sixOfEight: true, seeds: 6, enabled: true },
    {
      title: discovery.startsWith('# Peer discovery and stalled-vote recovery'),
      sixOfEight: flat(discovery).includes('With eight equal validators, six must remain online;'),
      seeds,
      enabled: nowToml.includes('[gossip.discovery]\nenabled = true'),
    },
  );
  const shuttleNow = hf.read('docs/shuttle.md');
  check(
    'on-chain events do not cross the relay, and a validator follows Optimism only where its operator set an endpoint',
    { notRelayed: true, signerEventsOutside: true, noListeners: true, operatorSwitch: true },
    {
      notRelayed: flat(shuttleNow).includes('It does not relay consensus, block certificates, on-chain events, Fname system transfers, or Hyper envelopes.'),
      signerEventsOutside: shuttleNow.includes('On-chain signer events remain outside the shuttle.'),
      noListeners: flat(shuttleNow).includes('Running the receiver does not start contract-event listeners, activate channel features, or restore storage-quota enforcement after the fork.'),
      operatorSwitch: hf.read('src/main.rs').includes('if !app_config.onchain_events.rpc_url.is_empty() {'),
    },
  );

  // --- what others observed ---
  const zaoos = S['zaoos-fork-result'].read('research/infrastructure/643-hypersnap-run-a-node/README.md');
  const zaoosLines = [
    'The fork activated; reference nodes on 0.17.5 (haatz.quilibrium.com, hypersnap.rainonmeproductions.com) were about 1,070 blocks past the cutover by 21:22Z.',
    'Our read node did not cross: every shard stopped exactly one block below its cutover height',
    'Lesson for any read node: after this fork, the legacy bootstrap list alone does not reach the Hypersnap side; include the validator peers.',
    'pushed 2026-11-12T09:36:59Z per Docker Hub',
  ];
  check('an operator of a read node: the fork activated, and a stock node stopped one block short', zaoosLines, zaoosLines.filter((t) => zaoos.includes(t)));
  const sd = S.snapdiff;
  check(
    'a monitor of both networks: different block rates since the fork, and one 85-second pause on every Hypersnap node',
    { rates: true, pause: true, mit: true },
    {
      rates: sd.read('docs/MULTI-NODE.md').includes('because since the 2026-11-12 fork the networks run at different block rates.'),
      pause: flat(sd.body()).includes('Observed 2026-11-12 23:36 UTC: all seven hypersnap nodes stopped at one height for 85 s'),
      mit: sd.read('LICENSE').startsWith('MIT License'),
    },
  );
  const qp = S['quilcast-post-fork'];
  const join = qp.read('src/join.tsx');
  check(
    'a live client shipped free signup on Hypersnap the night of the fork, and what it says about names and new Optimism accounts',
    { version: '0.79.0', since: true, noUsername: true, optimismAfterFork: true, registers: true },
    {
      version: qp.json('package.json').version,
      since: join.includes('// Hypersnap registers accounts natively and for free since its fork from Snapchain (2026-11-12). Usernames come from'),
      noUsername: join.includes('// the fname server, which only knows Optimism FIDs, so a new account has a display name and no @username.'),
      optimismAfterFork: join.includes("// an FID registered on Optimism after Hypersnap's fork never reaches Hypersnap: that custody registers here too"),
      registers: qp.read('src/write.ts').includes("if (!info.active) throw new Error('Hypersnap is not taking new accounts right now. Try again later.')"),
    },
  );

  // --- Farcaster's side in the same two days ---
  const scMempool = S.snapchain.read('src/mempool/mempool.rs');
  check(
    'Snapchain tightened what it accepts from gossip the day before the fork',
    { signerCheck: true, keyAddAlwaysOn: true },
    {
      signerCheck: scMempool.includes('fn verify_gossiped_signer(&self, message: &proto::Message) -> Result<(), HubError> {'),
      keyAddAlwaysOn: scMempool.includes('// Always-on (not gated by `Config::enable_rate_limits`) because this is a safety guardrail,'),
    },
  );
}

// --- re-read 2026-11-25: what moved after the fork --------------------------------------

{
  const hf = S['hypersnap-fork'];
  const sc = S.snapchain;
  const flat = (t) => t.replace(/\s+/g, ' ');
  const toml = hf.read('validators.toml');

  // --- Hypersnap rotated its validator set about a week after the fork ---
  const sets = [...toml.matchAll(/\[\[consensus\.validator_sets\]\]\neffective_at = ([\d_]+)\nshard_ids = \[ (\d) \]\nvalidator_public_keys = \[\n([\s\S]*?)\n\]/g)].map((m) => ({
    at: Number(m[1].replaceAll('_', '')),
    shard: Number(m[2]),
    keys: [...m[3].matchAll(/"([0-9a-f]{64})",?\s*#\s*([^\n]*)/g)].map((k) => ({ key: k[1], label: k[2].trim() })),
  }));
  const farcasterKeys = new Set(sets.filter((s) => s.at < 50_000_000).flatMap((s) => s.keys.map((k) => k.key)));
  const first = sets.filter((s) => s.at >= 50_000_000).slice(0, 3);
  const second = sets.filter((s) => s.at >= 50_000_000).slice(3);
  const byShard = (list) => Object.fromEntries(list.map((s) => [s.shard, s.at]).sort());
  const labels = (list) => list.flatMap((s) => s.keys.map((k) => k.label));
  const operator = (l) => l.replace(/\s*\d+$/, '').replace(/ \(.*\)$/, '');
  const secondOperators = [...new Set(labels(second.slice(0, 1)).map(operator))];
  check(
    'the fork schedule and its rotation: eight keys, then eleven held by nine operators, none a Farcaster validator',
    {
      first: { heights: { 0: 50477529, 1: 51161786, 2: 50996940 }, keys: [8, 8, 8] },
      second: { heights: { 0: 50971518, 1: 51639354, 2: 51481322 }, keys: [11, 11, 11] },
      secondOperators: 9,
      wakeKeys: 3,
      ivyLeft: true,
      joined: ['feli', 'schmidtiest'],
      distinctKeys: 12,
      sharedWithFarcaster: 0,
    },
    {
      first: { heights: byShard(first), keys: first.map((s) => s.keys.length) },
      second: { heights: byShard(second), keys: second.map((s) => s.keys.length) },
      secondOperators: secondOperators.length,
      wakeKeys: second[0]?.keys.filter((k) => /^wake/.test(k.label)).length,
      ivyLeft: labels(first).includes('ivy') && !labels(second).includes('ivy'),
      joined: labels(second.slice(0, 1)).filter((l) => !labels(first.slice(0, 1)).includes(l) && !/^wake \d/.test(l)).map(operator).sort(),
      distinctKeys: new Set([...first, ...second].flatMap((s) => s.keys.map((k) => k.key))).size,
      sharedWithFarcaster: [...new Set([...first, ...second].flatMap((s) => s.keys.map((k) => k.key)))].filter((k) => farcasterKeys.has(k)).length,
    },
  );
  const discovery = hf.read('docs/peer-discovery.md');
  expectText(
    "Hypersnap's peer-discovery document still reasons about eight validators and six online, and was not updated for eleven keys",
    flat(discovery),
    'With eight equal validators, six must remain online;',
  );

  // --- a fixed per-account admission quota, scheduled by height ---
  const rl = hf.read('docs/message-rate-limits.md');
  const rlLines = [
    'The scheduled fixed quota is 1,008 messages per hour per FID, with a burst capacity of 1,008.',
    'Tokens replenish continuously at 0.28 messages/second.',
    'Storage ownership and `mempool.enable_rate_limits` do not affect this quota.',
    'KEY_ADD retains its separate one-per-minute limit. KEY_REMOVE and native onboarding are exempt from the shared bucket.',
    'Counters are in memory per node, reset on restart, and are not a global network counter.',
  ];
  const rlFlat = flat(rl);
  check('a fixed 1,008-per-hour quota per account on Hypersnap, kept in each node\'s memory', rlLines, rlLines.filter((t) => rlFlat.includes(t)));
  const heightTable = (name) => {
    const body = toml.slice(toml.indexOf(`[${name}]`)).split('\n\n')[0];
    return Object.fromEntries([...body.matchAll(/^"(\d)" = ([\d_]+)$/gm)].map((m) => [m[1], Number(m[2].replaceAll('_', ''))]));
  };
  check(
    'the quota and the native-account repair switch on at their own heights',
    { quota: { 0: 50757411, 1: 51431928, 2: 51267213 }, repair: { 1: 51311487, 2: 51146724 } },
    { quota: heightTable('mempool.fixed_rate_limit_activation_heights'), repair: heightTable('consensus.native_registration.api_activation_heights') },
  );
  const repair = hf.read('docs/native-admission-repair.md');
  check(
    'for the first days after the fork a fresh native account registered, received a signer, and could not post',
    { reproduced: true, error: true, heights: true },
    {
      reproduced: flat(repair).includes('fresh FID `4294967298` registered successfully on Haatz and received a gasless signer.'),
      error: repair.includes('bad_request.validation_failure/unknown fid'),
      heights: repair.includes('| 1 | 51,311,487 |') && repair.includes('| 2 | 51,146,724 |'),
    },
  );
  check(
    'streaming snapshots replace the old archives, and an older binary cannot restore them',
    { title: true, rejects: true, older: true },
    {
      title: hf.read('docs/snapshots.md').startsWith('# Streaming Hypersnap snapshots'),
      rejects: flat(hf.read('docs/snapshots.md')).includes('Legacy tar/gzip archives and manifests without a format are rejected before any chunk download.'),
      older: flat(hf.read('docs/snapshots.md')).includes('Older binaries cannot restore the new format.'),
    },
  );

  // --- the two engines have drifted ---
  const scVer = sc.read('src/version/version.rs');
  const scMain = scVer.slice(scVer.indexOf('ENGINE_VERSION_SCHEDULE_MAINNET'), scVer.indexOf('ENGINE_VERSION_SCHEDULE_TESTNET'));
  const scSched = {};
  for (const m of scMain.matchAll(/active_at:\s*(\d+),[^\n]*\n\s*version:\s*EngineVersion::V(\d+)/g)) scSched[`V${m[2]}`] = new Date(Number(m[1]) * 1000).toISOString().slice(0, 16);
  const hfVer = hf.read('src/version/version.rs');
  const hfMain = hfVer.slice(hfVer.indexOf('ENGINE_VERSION_SCHEDULE_MAINNET'), hfVer.indexOf('ENGINE_VERSION_SCHEDULE_TESTNET'));
  check(
    "Snapchain's V24 went live on 2026-11-24 and ends in V25; Hypersnap's engine schedule has no V24",
    { snapchainV24: '2026-11-24T16:00', snapchainV25: false, hypersnapV24: false, hypersnapV23: true },
    { snapchainV24: scSched.V24, snapchainV25: 'V25' in scSched, hypersnapV24: /EngineVersion::V24/.test(hfMain), hypersnapV23: /EngineVersion::V23/.test(hfMain) },
  );
  check(
    'V24 bounds prune sweeps and ships without channels; channels, channel follows and verifications on shard 0 wait for V25, which has no mainnet date',
    { prune: true, noChannelsAtV24: true, channelsAtV25: true, v25Unscheduled: true },
    {
      prune: /ProtocolFeature::BoundedPruneSweep => self >= &EngineVersion::V24/.test(scVer),
      noChannelsAtV24: scVer.includes('// V24 ships without the channel rollout.\n        assert!(!EngineVersion::V24.is_enabled(ProtocolFeature::ChannelRegistrations));'),
      channelsAtV25: /ProtocolFeature::ChannelMessages\s*\|\s*ProtocolFeature::VerificationsOnShardZero => self >= &EngineVersion::V25/.test(scVer) && /ProtocolFeature::ChannelFollows => self >= &EngineVersion::V25/.test(scVer),
      v25Unscheduled: scVer.includes('V24 is the last scheduled mainnet version and V25\n        // (channels) has no entry yet.'),
    },
  );
  const scLog = sc.read('CHANGELOG.md');
  const scLines = [
    '## [0.17.0] - 2026-11-16',
    '- *(network)* Relay mempool gossip only after the local mempool accepts it (ENG-631) (#1114)',
    '- *(engine)* Bound prune sweeps by the block\'s event id space and schedule V24 (NS-2719) (#1124)',
  ];
  check('Snapchain 0.17.0 and what it changed', scLines, scLines.filter((t) => scLog.includes(t)));
  expectText(
    "Snapchain's own validator list was not changed by this: it still names seven keys and Neynar as operator of five",
    sc.read('site/docs/pages/validators.mdx'),
    'All seven validators carry equal weight.',
  );

  // --- how Hypersnap now describes itself ---
  const readme = hf.read('README.md');
  const readmeLines = [
    'The open-source, canonical implementation of Farcaster\'s Hypersnap network. Not to be confused with Snapchain, the former protocol,',
    'Hypersnap team includes one of the original developers of Snapchain.',
    'In terms of crypto parlance, it is similar to Ethereum (Hypersnap) and Ethereum Classic (Snapchain).',
  ];
  check("Hypersnap's README now calls itself the canonical implementation and Snapchain the former protocol", readmeLines, readmeLines.filter((t) => readme.includes(t)));

  // --- XMTP: the new generation is self-hosted ---
  const lx = S['libxmtp-v8'];
  const lxMigrate = flat(lx.read('apps/docs/src/content/docs/get-started/migrate-to-self-hosted.mdx'));
  const lxLines = [
    'The new XMTP SDKs use a backend that you operate. The backend does not join or copy the previous XMTP network. All participants in a conversation must use the same deployment.',
    'There is no default network or fallback endpoint.',
    'Use **8.0.0-rc4** for Browser, Node, React Native, Kotlin, Swift, Agent, and the backend.',
  ];
  check('XMTP version 8: a backend the app operates, no shared network and no default endpoint', lxLines, lxLines.filter((t) => lxMigrate.includes(t)));
  expectText(
    "XMTP's migration page calls the shipping SDK generation 'legacy': Node 6, Browser 7, Agent 2, iOS 4 and Android 4",
    flat(lx.read('apps/docs/src/pages/get-started/data-migration.md')),
    'the last legacy SDK majors: Node 6, Browser 7, Agent 2, iOS 4, and Android 4',
  );
  const lxRun = flat(lx.read('apps/docs/src/content/docs/get-started/run-the-backend.mdx'));
  check(
    'the backend is one binary on PostgreSQL 17 or later, with all durable state in the database',
    { binary: true, postgres: true, state: true },
    {
      binary: lxRun.includes('The XMTP backend is one binary.'),
      postgres: lxRun.includes('PostgreSQL 17 or later.'),
      state: lxRun.includes('All durable state lives in PostgreSQL.'),
    },
  );
  check(
    'the browser SDK in the main repository is version 8, MIT, and one tab owns its storage',
    { version: '8.0.0', license: 'MIT', oneOwner: true, badge: true },
    {
      version: lx.json('sdks/browser/package.json').version,
      license: lx.json('sdks/browser/package.json').license,
      oneOwner: lx.read('sdks/browser/README.md').includes('OPFS has one owner per origin.'),
      badge: lx.read('README.md').includes('https://img.shields.io/badge/SDKs-8.0.0--rc4-blue'),
    },
  );

  // --- Quilcast, as of today ---
  const qn = S['quilcast-nov25'];
  const qnReadme = qn.read('README.md');
  const qnLines = [
    '- Create a new account for free: a recovery phrase is generated locally and Quilcast registers a native Hypersnap FID (a short proof of work in the browser, then the custody\'s signature)',
    'Hypersnap accounts have no @username, since the fname server only knows Optimism FIDs',
    '**Do I need the official app to use it?** No. You can create a new Farcaster account inside Quilcast (it\'s free)',
  ];
  check('Quilcast creates free native accounts, which have no username', qnLines, qnLines.filter((t) => qnReadme.includes(t)));
  check('Quilcast version', '0.112.0', qn.json('package.json').version);
  const scMerge = sc.read('src/storage/store/account/gasless_key_merge.rs');
  const hfMerge = hf.read('src/storage/store/account/gasless_key_merge.rs');
  check(
    "a key request is valid only for an app account the node knows: Farcaster needs a registration event, Hypersnap also accepts a native account",
    { snapchainNeedsEvent: true, snapchainChecksCustody: true, hypersnapUsesLookup: true, lookupSplits: true, nativeNotL1: true },
    {
      snapchainNeedsEvent: flat(scMerge).includes('.get_id_register_event_by_fid(verified.request_fid, Some(txn_batch))'),
      snapchainChecksCustody: flat(scMerge).includes('if request_fid_custody.to.as_slice() != verified.request_signer.as_slice() {'),
      hypersnapUsesLookup: flat(hfMerge).includes('.get_custody_address(verified.request_fid, Some(txn_batch))'),
      lookupSplits: flat(hf.read('src/storage/store/account/onchain_event_store.rs')).includes('/// Custody comes from the native registry for high FIDs, or IdRegistry for legacy FIDs.'),
      nativeNotL1: flat(hf.read('src/storage/store/account/onchain_event_store.rs')).includes('/// Native records are not synthesized into L1 events.'),
    },
  );
  const regDoc = hf.read('docs/native-registration.md');
  check(
    "neither stock install configures an on-chain event subscriber, and Hypersnap's text intends legacy registrations to keep working",
    { snapchainNoSubscriber: true, hypersnapNoSubscriber: true, intent: true, defaultEmpty: true },
    {
      snapchainNoSubscriber: !/onchain_events|l1_rpc_url/.test(sc.read('docker-compose.mainnet.yml').slice(sc.read('docker-compose.mainnet.yml').indexOf('cat > config.toml'), sc.read('docker-compose.mainnet.yml').indexOf('EOF\n'))),
      hypersnapNoSubscriber: !/onchain_events|l1_rpc_url/.test(hf.read('docker-compose.mainnet.yml').slice(hf.read('docker-compose.mainnet.yml').indexOf('cat > config.toml'), hf.read('docker-compose.mainnet.yml').indexOf('EOF\n'))),
      intent: flat(regDoc).includes('Legacy registrations and signers continue to work through the existing contract-backed path.'),
      defaultEmpty: hf.read('src/cfg.rs').includes('l1_rpc_url: "".to_string(),'),
    },
  );
}

// --- validation pass, 2026-11-25: facts that older third-party documents had wrong ----------

{
  const hf = S['hypersnap-fork'];
  const sc = S.snapchain;
  const flat = (t) => t.replace(/\s+/g, ' ');
  const http = hf.read('src/api/http.rs');
  const types = hf.read('src/api/types.rs');
  check(
    "a Hypersnap node fills the reader's liked, recasted, following and blocking state when the request names the reader",
    { fn: true, liked: true, recasted: true, follow: true, block: true, needsViewer: true, fields: ['liked', 'recasted'] },
    {
      fn: http.includes('async fn add_viewer_context(&self, casts: &mut [Cast], viewer_fid: Option<u64>) {'),
      liked: http.includes('liked: reacted(crate::proto::ReactionType::Like).await,'),
      recasted: http.includes('recasted: reacted(crate::proto::ReactionType::Recast).await,'),
      follow: http.includes('following: hub.has_link(viewer, "follow", user.fid).await,'),
      block: http.includes('blocking: hub.has_link(viewer, "block", user.fid).await,'),
      needsViewer: http.includes('/// seen by `viewer_fid`. Does nothing without a viewer.') || http.includes('as seen by `viewer_fid`. Does nothing without a viewer.'),
      fields: [...(types.match(/pub struct CastViewerContext \{([\s\S]*?)\}/)?.[1] ?? '').matchAll(/pub (\w+): bool/g)].map((m) => m[1]),
    },
  );
  const server = hf.read('src/network/server.rs');
  check(
    'notifications: full history from an index once it is complete, otherwise only the activity on the newest 100 casts; a recast reads as a like unless quotes and deep replies are requested',
    { indexWhenComplete: true, scanFallback: true, recastNeedsFlag: true, defaultLike: true },
    {
      indexWhenComplete: server.includes('if let Some(index) = index.filter(|i| i.is_complete()) {'),
      scanFallback: server.includes('// Until the index is complete: a scan of the user\'s newest casts, which\n        // only reaches the activity on their last 100 casts.'),
      recastNeedsFlag: /Ok\(crate::proto::MessageType::ReactionAdd\)\s+if include_quotes_and_deep_replies && is_recast\(data\) =>\s+\{\s+"recasts"/.test(http),
      defaultLike: /Ok\(crate::proto::MessageType::ReactionAdd\) => "likes",/.test(http),
    },
  );
  check(
    "Farcaster's own node has no notifications route",
    0,
    count(sc.read('src/network/http_server.rs'), /notification/gi),
  );
  const rest = readFileSync(join(HOME, 'docs/design/experience-walkthrough.md'), 'utf8');
  check(
    'the walkthrough no longer says a node leaves the reader\'s like state empty',
    { stale: false, corrected: true },
    { stale: /a node does not tell Home\s+whether the reader already liked a cast/.test(rest), corrected: flat(rest).includes('A Hypersnap node reports it only when the request names the reader') },
  );
  // A browser sends a preflight before a protobuf submit. Farcaster's node code has no handler for it, so a stock
  // node answers 404 unless something in front of it answers instead; Hypersnap's code answers 204 itself.
  const scAll = ['src/network/http_server.rs', 'src/network/server.rs', 'src/main.rs']
    .map((p) => { try { return sc.read(p); } catch { return ''; } }).join('\n');
  const hfHttp = hf.read('src/network/http_server.rs');
  check(
    "browser preflight: Farcaster's node code never answers OPTIONS (it falls to the 404 arm) while Hypersnap's code answers 204 with the allow headers",
    { snapchainHandlesOptions: false, snapchainFallsTo404: true, snapchainOriginHeader: true, hypersnapShortCircuit: true, hypersnapStatus204: true },
    {
      snapchainHandlesOptions: /Method::OPTIONS|"OPTIONS"|CorsLayer/.test(scAll),
      snapchainFallsTo404: /_ => Ok\(Response::builder\(\)\s+\.status\(StatusCode::NOT_FOUND\)/.test(sc.read('src/network/http_server.rs')),
      snapchainOriginHeader: sc.read('src/network/http_server.rs').includes('"Access-Control-Allow-Origin",\n                HeaderValue::from_str(&config.cors_origin).unwrap(),'),
      hypersnapShortCircuit: hfHttp.includes('if req.method() == Method::OPTIONS {'),
      hypersnapStatus204: /if req\.method\(\) == Method::OPTIONS \{[\s\S]*?StatusCode::NO_CONTENT/.test(hfHttp),
    },
  );
  // The read-only commands in the validation page's register name routes, fields, a gRPC method and two contract
  // functions. Each is checked against the pinned code so the commands cannot drift from it unnoticed.
  const scHttp = sc.read('src/network/http_server.rs');
  const ct = S.contracts;
  const valPage = readFileSync(join(HOME, 'docs/research/validation-2026-11-25.md'), 'utf8');
  check(
    "the register's read-only commands: routes, JSON fields, gRPC method and contract functions exist in the pinned sources, and the selectors in the page are the ones computed for them",
    { routes: true, infoFields: true, grpc: true, idCounterIsLast: true, configVersion: true, selectorsInPage: true },
    {
      routes: ['/v1/info', '/v1/castsByFid', '/v1/castById', '/v1/onChainEventsByFid', '/v1/submitMessage'].every((r) => scHttp.includes(`"${r}"`)),
      infoFields: ['"shardInfos"', '"maxHeight"', '"blockDelay"', '"shardId"'].every((f) => scHttp.includes(`rename = ${f}`)),
      grpc: /rpc GetBlocks\(BlocksRequest\) returns \(stream Block\);/.test(sc.read('proto/definitions/rpc.proto')) && /optional uint64 stop_block_number = 3;/.test(sc.read('proto/definitions/request_response.proto')),
      idCounterIsLast: ct.read('src/IdRegistry.sol').includes('fid = ++idCounter;') && ct.read('src/interfaces/IIdRegistry.sol').includes('function idCounter() external view returns (uint256);'),
      configVersion: ct.read('src/interfaces/ISnapchainConfigRegistry.sol').includes('function configVersion() external view returns (uint256);'),
      selectorsInPage: valPage.includes('`0xeb08ab28`') && valPage.includes('`0xdd64d24d`') && valPage.includes('0xdd64d24d'),
    },
  );
}

// --- validation pass, 2026-11-25: what the independent reviewers of the Snapchain pages corrected ------------

{
  const sc = S.snapchain;
  const flat = (t) => t.replace(/\s+/g, ' ');
  const src = (p) => sc.read(p);
  const oes = src('src/storage/store/account/onchain_event_store.rs');
  check(
    'the legacy storage cohort ends on 2024-08-29 in the code constant (the comment in stores.rs that says Aug 24 is stale)',
    { constant: true, date: '2024-08-29', staleComment: true },
    {
      constant: oes.includes('pub const UNIT_TYPE_LEGACY_CUTOFF_TIMESTAMP: u32 = 1724889600;'),
      date: new Date(1724889600 * 1000).toISOString().slice(0, 10),
      staleComment: src('src/storage/store/stores.rs').includes('units rented before Aug 24, 2024'),
    },
  );
  const mp = src('src/mempool/mempool.rs');
  check(
    'KEY_REMOVE has its own limiter of 5 a minute and is kept off the hourly storage budget; a read node passes no limiter at all',
    { removeLimit: 5, offQuota: true, readNodeNone: true, allowanceSumsAllStores: true, lendsOne: true },
    {
      removeLimit: Number(/KEY_REMOVE_RATE_LIMIT_PER_MINUTE: u32 = (\d+);/.exec(mp)?.[1]),
      offQuota: mp.includes('!is_live_at(message) && key_remove_body(message).is_none()'),
      readNodeNone: /local_state_store\.clone\(\),\s*None,\s*\)\s*\.await;/.test(src('src/main.rs')),
      allowanceSumsAllStores: /\.map\(\|limits\| limits\.limit as u32\)\s*\.sum\(\);/.test(mp) && mp.includes('100.max(storage_allowance / 10)'),
      lendsOne: (src('src/storage/store/stores.rs').match(/storage_lends: 1,/g) ?? []).length === 3,
    },
  );
  const cfg = src('src/cfg.rs');
  const cli = /pub struct CliArgs \{([\s\S]*?)\n\}/.exec(cfg)?.[1] ?? '';
  check(
    'the node has no --rpc-auth flag: the credential is the config key rpc_auth or SNAPCHAIN_RPC_AUTH',
    { flags: ['log_format', 'config_path', 'clear_db', 'check_config'], configKey: true, envPrefix: true },
    {
      flags: [...cli.matchAll(/^\s{4}(\w+): [A-Za-z<>]+,$/gm)].map((m) => m[1]),
      configKey: cfg.includes('pub rpc_auth: String,'),
      envPrefix: cfg.includes('Env::prefixed("SNAPCHAIN_").split("__")'),
    },
  );
  const key = src('src/core/validations/key.rs');
  check(
    'a gasless KEY_ADD or KEY_REMOVE needs a non-zero deadline that the custody signature covers, in domain "Farcaster KeyAdd" v1 on chain 1; the envelope is signed by the new key',
    { deadlineFields: 2, nonZero: 2, domain: true, chain1: true, envelopeSigner: true, requestDeadlineEpoch: true },
    {
      deadlineFields: (key.match(/pub deadline: u32,/g) ?? []).length,
      nonZero: (key.match(/if body\.deadline == 0 \{/g) ?? []).length,
      domain: key.includes('KEY_DOMAIN_NAME: &str = "Farcaster KeyAdd";') && key.includes('KEY_DOMAIN_VERSION: &str = "1";'),
      chain1: key.includes('ETH_MAINNET_CHAIN_ID: u32 = 1;'),
      envelopeSigner: src('src/storage/store/account/active_key.rs').includes('if message.signer != body.key {'),
      requestDeadlineEpoch: key.includes('/// 3. `deadline >= current_timestamp` (farcaster epoch seconds)'),
    },
  );
  const routing = src('src/mempool/routing.rs');
  check(
    'KEY_ADD, KEY_REMOVE and LEND_STORAGE route to shard 0, not by fid; channel messages join them at V25',
    true,
    /MessageType::LendStorage\s*\|\s*MessageType::KeyAdd\s*\|\s*MessageType::KeyRemove\s*\|\s*MessageType::ChannelUpdate\s*\|\s*MessageType::ChannelMember\s*\|\s*MessageType::ChannelPin\s*\|\s*MessageType::ChannelModerate => 0,/.test(routing),
  );
  const nt = src('site/docs/pages/node-types.mdx');
  const vm = src('site/docs/pages/validators.mdx');
  check(
    'validators pull their set from the on-chain registry at every boot (on by default); read nodes use the static file; the node code has no registry reader',
    { validatorsPull: true, onByDefault: true, readStatic: true, fcConfigPull: true, noReaderInCode: 0 },
    {
      validatorsPull: nt.includes('**Validators** pull three keys from the `SnapchainConfigRegistry` contract every time they boot'),
      onByDefault: nt.includes('| `ONCHAIN_CONFIG_ENABLED` | On by default.'),
      readStatic: nt.includes('**Read nodes** use static configuration.') && nt.includes('`validators.toml` supplies the validator set history.'),
      fcConfigPull: vm.includes('Validators do not read `validators.toml` directly.') && nt.includes('runs `fc config pull`'),
      noReaderInCode: count(src('src/main.rs') + src('src/cfg.rs') + src('src/consensus/consensus.rs'), /SnapchainConfigRegistry/g),
    },
  );
  const ver = src('src/version/version.rs');
  const rv = src('src/consensus/read_validator.rs');
  check(
    'a node halts on a protocol version that differs from the header, and V18 to V25 all share protocol version 13, so a V24 or V25 engine change alone does not halt a node that missed it',
    { sharedVersion: true, latest13: true, halts: true },
    {
      sharedVersion: /EngineVersion::V18\s*\|\s*EngineVersion::V19\s*\|\s*EngineVersion::V20\s*\|\s*EngineVersion::V21\s*\|\s*EngineVersion::V22\s*\|\s*EngineVersion::V23\s*\|\s*EngineVersion::V24\s*\|\s*EngineVersion::V25 => LATEST_PROTOCOL_VERSION,/.test(ver),
      latest13: ver.includes('const LATEST_PROTOCOL_VERSION: u32 = 13;'),
      halts: rv.includes('if header.version != expected_version {') && rv.includes('SystemMessage::ExitWithError(error_message)'),
    },
  );
  const server = src('src/network/server.rs');
  const errs = src('src/core/error.rs');
  check(
    'validateMessage runs only the stateless check and returns a boolean; the node has five bad_request codes, none of them unknown_signer, unknown_fid, no_storage or prunable',
    { stateless: true, codes: ['decode_error', 'duplicate', 'invalid_param', 'rate_limited', 'validation_failure'], missing: 0 },
    {
      stateless: /async fn validate_message\([\s\S]*?validations::message::validate_message\([\s\S]*?\.map_or_else\(\|_\| false, \|_\| true\);/.test(server),
      codes: [...new Set([...errs.matchAll(/"bad_request\.(\w+)"/g)].map((m) => m[1]))].sort(),
      missing: count(errs, /unknown_signer|unknown_fid|no_storage|prunable/g),
    },
  );
  const msgv = src('src/core/validations/message.rs');
  check(
    'a message with data and no dataBytes is accepted and re-encoded (the migration guide still requires dataBytes)',
    true,
    msgv.includes('message_data = message.data.as_ref().unwrap().clone();') && msgv.includes('data_bytes = message_data.encode_to_vec();'),
  );
  check(
    'channel messages are denied as gasless key scopes, and the mainnet channel registrar is planned for Ethereum L1 under farcasterchannels.eth, not deployed',
    { denied: true, l1: true },
    {
      denied: /Ok\(MessageType::ChannelUpdate\)\s*\|\s*Ok\(MessageType::ChannelMember\)\s*\|\s*Ok\(MessageType::ChannelPin\)\s*\|\s*Ok\(MessageType::ChannelModerate\) => false,/.test(key),
      l1: flat(src('src/core/channel_uri.rs').replace(/^\s*\/\/\/ ?/gm, '')).includes('Mainnet will be Ethereum L1 (chain 1), rooted under `farcasterchannels.eth`'),
    },
  );
  check(
    'the node has no storage grace period: a fid with no active slot has its messages dropped from the block',
    { dropped: true, graceInEngine: 0 },
    {
      dropped: src('src/storage/store/engine.rs').includes('// Drop events if storage slot is inactive'),
      graceInEngine: count(src('src/storage/store/engine.rs'), /grace/gi),
    },
  );
}

// --- validation pass, 2026-11-25: what the reviewers of the other pages corrected ---------------------------

{
  const hf = S['hypersnap-fork'];
  const flat = (t) => t.replace(/\s+/g, ' ');
  const sm = S.smashcast.read('SETUP.md');
  const fd = S.fiddy.read('apps/farcaster-web/README.md');
  const clientApi = readFileSync(join(SNAPSHOT, 'packages/farcaster-client-data/src/client/FarcasterApiClient.ts'), 'utf8');
  const abstractApi = readFileSync(join(SNAPSHOT, 'packages/farcaster-client-data/src/client/AbstractFarcasterApiClient.ts'), 'utf8');
  check(
    "two forks report that the production API answers only an allowlist of origins, and the client's feed call is a JSON POST, so a hosted Home needs a same-origin proxy",
    { smashcastAllowlist: true, origins: ['https://farcaster.xyz', 'https://warpcast.com', 'http://localhost:4173', 'https://localhost:5173'], smashcastLocalhost: true, fiddyRejected: true, fiddyFunction: true, feedItemsPost: true, json: true },
    {
      smashcastAllowlist: flat(sm).includes('only sends `Access-Control-Allow-Origin` for an allowlist'),
      origins: ['https://farcaster.xyz', 'https://warpcast.com', 'http://localhost:4173', 'https://localhost:5173'].filter((o) => sm.includes('`' + o + '`')),
      smashcastLocalhost: flat(sm).includes("`localhost` is on the API's CORS allowlist"),
      fiddyRejected: flat(fd).includes('were rejected by the upstream CORS policy'),
      fiddyFunction: flat(fd).includes('forwards those requests to the fixed Farcaster upstream host'),
      feedItemsPost: clientApi.includes("this.post<ApiGetFeedItems200Response>('/v2/feed-items'"),
      json: abstractApi.includes("'Content-Type': 'application/json; charset=utf-8'"),
    },
  );
  const wk = (f) => readFileSync(join(SNAPSHOT, 'apps/farcaster-web/public/.well-known', f), 'utf8');
  check(
    'only the Apple association file carries REPLACE_ME; assetlinks.json is Farcaster\'s real Android identity; the web build has no outDir, so Vite writes dist',
    { assetlinks: 0, apple: 5, outDir: 0 },
    {
      assetlinks: count(wk('assetlinks.json'), /REPLACE_ME/g),
      apple: count(wk('apple-app-site-association'), /REPLACE_ME/g),
      outDir: count(readFileSync(join(SNAPSHOT, 'apps/farcaster-web/vite.config.js'), 'utf8'), /outDir/g),
    },
  );
  const http = hf.read('src/api/http.rs');
  const oasText = S.OAS.read('src/api/spec.yaml');
  const oasPaths = new Set([...oasText.matchAll(/^ {2}(\/v2\/farcaster\/[^:\n]+):/gm)].map((m) => m[1].replace(/\/$/, '')));
  const lits = (t) => new Set([...t.matchAll(/"(\/v2\/farcaster\/[^"]+)"/g)].map((m) => m[1].replace(/\/$/, '')));
  const writeArm = lits(http.slice(http.indexOf('// Write action stubs'), http.indexOf('Write operations require submitting signed Farcaster messages via the gRPC SubmitMessage')));
  const mi = http.indexOf('This endpoint requires managed infrastructure not available on a self-hosted node');
  const managedArm = lits(http.slice(mi - 2500, mi));
  const inSpec = (s) => [...s].filter((p) => oasPaths.has(p)).length;
  check(
    "of Neynar's 103 paths, 30 sit in Hypersnap's 501 write arm and 23 in its 501 managed arm; 42 answer 501 for at least one method (login nonce and developer-managed signers appear in both arms, by method)",
    { spec: 103, write: 30, managed: 23, union: 42, loginInBoth: true },
    {
      spec: oasPaths.size,
      write: inSpec(writeArm),
      managed: inSpec(managedArm),
      union: inSpec(new Set([...writeArm, ...managedArm])),
      loginInBoth: writeArm.has('/v2/farcaster/login/nonce') && managedArm.has('/v2/farcaster/login/nonce'),
    },
  );
  check(
    "Hypersnap's channel feed is newest first and takes channel_ids from one request; trending takes no channel",
    { newestFirst: true, channelIds: true },
    {
      newestFirst: hf.read('src/api/feeds.rs').includes('reverse: Some(true), // Newest first'),
      channelIds: http.includes('let channel_ids = require_param!(params, "channel_ids");'),
    },
  );
  const hv = hf.read('src/version/version.rs');
  check(
    "Hypersnap's mainnet schedule ends at V23 (2026-10-29) and its V24 gates channels, so engine version numbers mean different things on the two networks",
    { lastEntry: 1793257200, v23: true, v24Channels: true },
    {
      lastEntry: Number(/active_at: (\d+), \/\/ 2026-10-29 7AM UTC[^\n]*\n\s*version: EngineVersion::V23,/.exec(hv)?.[1]),
      v23: /EngineVersion::V23,\s*\},\s*\]\s*\.as_slice\(\);/.test(hv),
      v24Channels: /ProtocolFeature::ChannelRegistrations[\s\S]*?ProtocolFeature::ChannelMessages[\s\S]*?=> self >= &EngineVersion::V24,/.test(hv),
    },
  );
  const hmain = hf.read('src/main.rs');
  check(
    "a Hypersnap node follows Optimism only if its operator sets onchain_events.rpc_url, and the relay leaves on-chain signer events out",
    { subscriberGuard: true, shuttleNote: true },
    {
      subscriberGuard: hmain.includes('if !app_config.onchain_events.rpc_url.is_empty() {'),
      shuttleNote: hf.read('docs/shuttle.md').includes('On-chain signer events remain outside the shuttle.'),
    },
  );
  const hserver = hf.read('src/network/server.rs');
  check(
    "a notification list built without the index scans the newest min(3 x limit, 100) casts; a node validates contract signatures at submit and not in consensus",
    { scan: true, atSubmit: true },
    {
      scan: hserver.includes('let casts_limit = (limit * 3).min(100);'),
      atSubmit: hserver.includes('self.l1_validator.validate_message(&message).await?;'),
    },
  );
  check(
    "a Coinbase Smart Wallet account can have Ethereum-address owners as well as passkey owners",
    true,
    S['coinbase-smart-wallet'].read('README.md').includes('Passkey owners and Ethereum address owners'),
  );
  check(
    "Hypersnap's native-registration module is 1,477 lines and is referred to from dozens of source files",
    { lines: 1477, filesAtLeast: true },
    {
      lines: hf.read('src/native_registration.rs').split('\n').length - 1,
      filesAtLeast: (() => {
        let n = 0;
        const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.rs') && /native_reg|NativeRegistration|native registration/i.test(readFileSync(p, 'utf8'))) n++; } };
        walk(join(hf.dir ?? hf.root ?? '', 'src'));
        return n >= 30;
      })(),
    },
  );
  check(
    'the node guide says crackle is password protected; the registry lists snap and uno as validators and pop as the reader',
    { crackle: true, snap: true, uno: true, pop: true },
    {
      crackle: flat(S.snapchain.read('site/docs/pages/guides/writing-messages.mdx')).includes('crackle is the Farcaster team\'s mainnet node, which is password protected to prevent abuse'),
      snap: /name: "snap",\s*operator: Operator::Merkle,\s*role: NodeRole::MainnetValidator,/.test(S.snapchain.read('src/network/mesh/nodes.rs')),
      uno: /name: "uno",\s*operator: Operator::Community,\s*role: NodeRole::MainnetValidator,/.test(S.snapchain.read('src/network/mesh/nodes.rs')),
      pop: /name: "pop",\s*operator: Operator::Merkle,\s*role: NodeRole::MainnetReader,/.test(S.snapchain.read('src/network/mesh/nodes.rs')),
    },
  );
  const idg = S.contracts.read('src/IdGateway.sol');
  check(
    "the gateway has no registration fee apart from storage: price() is the unit price and register(recovery) rents zero extra units on top of one",
    { price: true, register: true },
    {
      price: /function price\(\) external view returns \(uint256\) \{\s*return storageRegistry\.unitPrice\(\);/.test(idg),
      register: idg.includes('return register(recovery, 0);'),
    },
  );
  check(
    'the VOTE token id is the fid, so the check is ownerOf(fid) and not balanceOf',
    true,
    S['farcaster-census'].read('README.md').includes('tokenId = fid'),
  );
}

// --- docs/research/base-protocol-bluesky-and-storage.md --------------------------------------------------

{
  const aw = S['atproto-website'];
  const at = S.atproto;
  const flat = (t) => t.replace(/\s+/g, ' ');
  const spec = (n) => aw.read(`src/app/[locale]/specs/${n}/en.mdx`);
  const blog = (n) => aw.read(`src/app/[locale]/blog/${n}/en.mdx`);
  const plc = S['did-method-plc'];
  const plcSpec = flat(plc.read('website/spec/v0.1/did-plc.md'));
  check(
    'identity: two blessed DID methods kept as few as possible; did:plc has one to five rotation keys, a 72 hour recovery window, 7,500 byte operations and a 24 character identifier; the directory is trusted for availability and ordering only',
    { methods: true, fewAsPossible: true, rotation: true, window: true, opSize: true, idLen: true, trust: true, attacks: true },
    {
      methods: flat(spec('did')).includes('Currently, atproto supports two DID methods:') && spec('did').includes('`did:plc`') && spec('did').includes('`did:web`'),
      fewAsPossible: flat(spec('did')).includes('keep the "blessed" set as small as possible'),
      rotation: plcSpec.includes('must include least 1 key and at most 5 keys, with no duplication'),
      window: plcSpec.includes('The PLC server provides a 72hr window'),
      opSize: plcSpec.includes('The current limit is 7500 bytes.'),
      idLen: plcSpec.includes('truncated to 24 chars'),
      trust: plcSpec.includes('Some trust is required in the PLC server.'),
      attacks: plcSpec.includes('Denial of service: rejecting valid operations') && plcSpec.includes('Misordering: In the event of a fork'),
    },
  );
  check(
    'governance: the PLC organisation was announced as a Swiss association in 2025 and its README says it was founded in 2026; the directory has read replicas; both are MIT and Apache dual-licensed',
    { swiss: true, notFinal: true, founded2026: true, replicas: true, dual: true },
    {
      swiss: flat(blog('plc-directory-org')).includes('the new entity will form as a Swiss Association'),
      notFinal: flat(blog('plc-directory-org')).includes('we do not expect a single global directory to be the final technical architecture'),
      founded2026: flat(plc.read('README.md')).includes('In 2026 the [PLC Organization](https://plcred.org) was founded'),
      replicas: blog('plc-replicas').includes("date: 'February 18, 2026'"),
      dual: plc.read('README.md').includes('dual-licensed under MIT and Apache 2.0 terms') && flat(at.read('packages/bsky/README.md')).includes('dual-licensed under MIT and Apache 2.0 terms'),
    },
  );
  const repo = flat(spec('repository'));
  check(
    'the repository: a signed Merkle Search Tree of records with fanout 4, commit version 3, exported as CAR v1, intended for single-digit millions of records, deletions leave no tombstone, blobs outside it',
    { fanout: true, v3: true, car: true, size: true, deletion: true, blobs: true, keyPath: true },
    {
      fanout: repo.includes('giving a fanout of 4'),
      v3: repo.includes('fixed value of `3` for this repo format version'),
      car: repo.includes('is [CAR v1]'),
      size: repo.includes('Repositories are intended to store up to single-digit millions records.'),
      deletion: repo.includes('without leaving a trace or "tombstone" of previous contents'),
      blobs: repo.includes('are not stored directly in the repository'),
      keyPath: repo.includes('`<collection>/<record-key>`'),
    },
  );
  check(
    'the protocol leaves follows and avatars to Lexicon schemas, its overview no longer lists non-public data as missing because a spaces specification now exists, and blobs are stored authoritatively on the account\'s PDS with CDN copies from AppViews',
    { lexicons: true, missingPrivateGone: true, spacesSpec: true, spacesLaunch: true, blobsOnPds: true, cdn: true },
    {
      lexicons: flat(spec('atp')).includes('AT Protocol itself does not specify how common social web conventions like follows or avatars should work'),
      missingPrivateGone: !spec('atp').includes('Non-Public Data'),
      spacesSpec: flat(spec('space')).includes('atproto accounts can publish data in multiple **spaces**'),
      spacesLaunch: flat(spec('space')).includes('developed over the course of 2026 and launched to the live network in December 2026'),
      blobsOnPds: flat(spec('blob')).includes("Blobs are authoritatively stored by the account's PDS instance"),
      cdn: flat(spec('blob')).includes('views are commonly served by CDNs associated with individual applications'),
    },
  );
  const syncSpec = spec('sync');
  const relayBlog = flat(blog('relay-updates-sync-v1-1'));
  const relayReadme = flat(S.indigo.read('cmd/relay/README.md'));
  check(
    'sync: a firehose of four event kinds; relays are non-archival since sync 1.1 and need about 2 vCPU, 12 GB and 30 Mbps with disk set by the backfill window (a couple of hundred GB a day); the reference relay is one server with PostgreSQL or SQLite',
    { events: ['#commit', '#identity', '#account', '#sync'], nonArchival: true, hardware: true, backfill: true, single: true, sql: true, scale: true },
    {
      events: ['#commit', '#identity', '#account', '#sync'].filter((e) => syncSpec.includes('### `' + e + '` Events')),
      nonArchival: relayBlog.includes('sync v1.1 relays are now "non-archival"'),
      hardware: relayBlog.includes('on the order of 2 vCPU cores, 12 GByte of RAM, and 30 Mbps of inbound and outbound bandwidth'),
      backfill: relayBlog.includes('A 24-hour backfill currently requires a couple hundred GByte of disk.'),
      single: relayReadme.includes('runs on a single server (not a distributed system)'),
      sql: relayReadme.includes('supporting PostgreSQL in production and sqlite for testing'),
      scale: relayReadme.includes('informally expected to scale to around 100 million accounts'),
    },
  );
  const hub = flat(blog('introducing-hubble-a-public-mirror-for-the-whole-atmosphere'));
  check(
    'Hubble mirrors the current state of every repository and no blobs; 43 million repositories; blobs are petabytes; a $20,000 grant; all relays are non-archival',
    { repos: true, noBlobs: true, petabytes: true, grant: true, allRelays: true, currentState: true },
    {
      repos: hub.includes('keep 43+ million repositories'),
      noBlobs: hub.includes('**No blobs:**'),
      petabytes: hub.includes('(think: *petabytes*)'),
      grant: hub.includes('$20,000 grant from Bluesky'),
      allRelays: hub.includes('All relays in the network now run this way'),
      currentState: hub.includes('Hubble mirrors the current state of the network, not its history.'),
    },
  );
  const road = flat(blog('2026-spring-roadmap'));
  check(
    'the March 2026 roadmap: public data is broadly complete; permissioned data is the next focus; an IETF working group for the protocol was approved',
    { complete: true, permissioned: true, ietf: true },
    {
      complete: road.includes('The protocol components for public data are now broadly complete'),
      permissioned: road.includes('We are referring to this as "permissioned data", meaning non-public data with explicit access control.'),
      ietf: road.includes('creation of an ATP working group was formally approved'),
    },
  );
  const actor = at.read('packages/pds/src/actor-store/actor-store.ts');
  const acct = readdirSync(join(at.dir, 'packages/pds/src/account-manager/db/schema'));
  check(
    'the reference PDS keeps one SQLite file per account under a directory named for the DID, keeps the repository signing key as a file beside it, stores blobs on disk or in S3, and has separate account and sequencer databases',
    { sqlite: true, grouping: true, keyFile: true, keyImport: true, disk: true, s3: true, kms: true, accountTables: true, sequencer: true },
    {
      sqlite: actor.includes('const dbLocation = path.join(directory, `store.sqlite`)'),
      grouping: actor.includes('path.join(this.cfg.directory, didHash.slice(0, 2), did)'),
      keyFile: actor.includes('const keyLocation = path.join(directory, `key`)'),
      keyImport: actor.includes('crypto.Secp256k1Keypair.import(privKey)'),
      disk: at.read('packages/pds/src/disk-blobstore.ts').includes('export class DiskBlobStore implements BlobStore'),
      s3: at.read('packages/aws/src/s3.ts').includes('export class S3BlobStore implements BlobStore'),
      kms: at.read('packages/aws/src/kms.ts').includes('export class KmsKeypair implements crypto.Keypair'),
      accountTables: ['account.ts', 'invite-code.ts', 'refresh-token.ts', 'app-password.ts'].every((f) => acct.includes(f)),
      sequencer: at.read('packages/pds/src/sequencer/db/schema.ts').includes("export type RepoSeqEventType = 'append' | 'sync' | 'identity' | 'account'"),
    },
  );
  const tables = readdirSync(join(at.dir, 'packages/bsky/src/data-plane/server/db/tables'));
  const bskyPkg = at.read('packages/bsky/package.json');
  const pkgs = at.read('packages/README.md');
  check(
    'the open AppView keeps 45 tables in PostgreSQL behind a gRPC data plane, with Redis; the services in the repository are the PDS, the AppView, a sync service and a moderation service',
    { tables: 45, named: true, pg: true, kysely: true, redis: true, grpc: true, services: true },
    {
      tables: tables.length,
      named: ['post.ts', 'follow.ts', 'like.ts', 'repost.ts', 'profile.ts', 'notification.ts', 'feed-item.ts'].every((f) => tables.includes(f)),
      pg: bskyPkg.includes('"pg":'),
      kysely: bskyPkg.includes('"kysely":'),
      redis: bskyPkg.includes('"ioredis":'),
      grpc: bskyPkg.includes('"@connectrpc/connect"'),
      services: ['`pds`', '`bsky`', '`bsync`', '`ozone`'].every((n) => pkgs.includes(`- [${n}]`)),
    },
  );
  check(
    'a popular Nostr relay stores everything in LMDB on the local filesystem; Farcaster and Hypersnap nodes use RocksDB',
    { strfry: true, snapchain: true, hypersnap: true },
    {
      strfry: flat(S.strfry.read('README.md')).includes('All data is stored locally on the filesystem in LMDB'),
      snapchain: S.snapchain.read('Cargo.toml').includes('rocksdb = {git = "https://github.com/rust-rocksdb/rust-rocksdb.git"'),
      hypersnap: S['hypersnap-fork'].read('Cargo.toml').includes('rocksdb = {git = "https://github.com/rust-rocksdb/rust-rocksdb.git"'),
    },
  );
  const oe = S.snapchain.read('src/connectors/onchain_events/mod.rs');
  check(
    "the node's on-chain connector fixes the addresses of the three Optimism registries and the Base tier registry in code and has two chains, so a registry on Base is a code change; on-chain keys are grandfathered with no scope check",
    { optimism: true, base: true, ids: true, grandfathered: true },
    {
      optimism: /node_local_state::Chain::Optimism => vec!\[\s*Contract::storage_registry\(\),\s*Contract::key_registry\(\),\s*Contract::id_registry\(\),\s*\]/.test(oe),
      base: /node_local_state::Chain::Base => \{\s*let mut contracts = vec!\[match self\.override_tier_registry_address/.test(oe),
      ids: oe.includes('address!("00000000Fc6c5F01Fc30151999387Bb99A9f489b")') && oe.includes('address!("00000000Fc1237824fb747aBDE0FF18990E59b7e")') && oe.includes('address!("00000000fcce7f938e7ae6d3c335bd6a1a7c593d")'),
      grandfathered: S.snapchain.read('src/storage/store/account/active_key.rs').includes('On-chain signers are grandfathered (no scope check)'),
    },
  );
}

// --- docs/research/interop-layer-on-base.md ---------------------------------------------------------------

{
  const sc = S.snapchain;
  const flat = (t) => t.replace(/\s+/g, ' ');
  const proto = sc.read('proto/definitions/message.proto');
  const ver = sc.read('src/core/validations/verification.rs');
  const l1 = sc.read('src/mempool/l1_validator.rs');
  const oe = sc.read('src/connectors/onchain_events/mod.rs');
  check(
    'a Farcaster account can verify an address with a message the wallet signs; contract wallets are accepted only with chain id 1 or 10, and the accepted claim chain ids are 0, 1, 5, 10 and 420, so Base is not one',
    { body: true, contractIds: true, list: [0, 1, 5, 10, 420], base: false },
    {
      body: proto.includes('message VerificationAddAddressBody {') && proto.includes('uint32 chain_id = 5; // 0 for EOA verifications, 1 or 10 for contract verifications'),
      contractIds: proto.includes('uint32 verification_type = 4; // Type of verification. 0 = EOA, 1 = contract'),
      list: (/const EIP_712_FARCASTER_VERIFICATION_CLAIM_CHAIN_IDS: \[u16; \d+\] = \[([^\]]*)\];/.exec(ver)?.[1] ?? '').split(',').map((s) => Number(s.trim())),
      base: /EIP_712_FARCASTER_VERIFICATION_CLAIM_CHAIN_IDS: \[u16; \d+\] = \[[^\]]*8453/.test(ver),
    },
  );
  check(
    "Farcaster's node resolves Basename username proofs against Base's ENS registry",
    { basenameType: true, registryConstant: true, suffix: true },
    {
      basenameType: l1.includes('Ok(UserNameType::UsernameTypeBasename) => {'),
      registryConstant: oe.includes('static BASE_MAINNET_ENS_REGISTRY: Address = address!("0xB94704422c2a1E396835A571837Aa5AE53285a95");'),
      suffix: l1.includes('Basename does not end with base.eth'),
    },
  );
  const regi = S.contracts.read('src/IdRegistry.sol');
  check(
    "a Farcaster account takes a recovery address at registration and can change it with the owner's signature",
    { register: true, recoveryOf: true, transfer: true },
    {
      register: regi.includes('function register(address to, address recovery) external whenNotPaused returns (uint256 fid) {'),
      recoveryOf: regi.includes('mapping(uint256 fid => address recovery) public recoveryOf;'),
      transfer: regi.includes('function transferAndChangeRecovery(address to, address recovery, uint256 deadline, bytes calldata sig) external {'),
    },
  );
  const plc = flat(S['did-method-plc'].read('website/spec/v0.1/did-plc.md'));
  const atp = flat(S['atproto-website'].read('src/app/[locale]/specs/atp/en.mdx'));
  check(
    'Bluesky rotation keys are plain secp256k1 or P-256 keys, and applications extend the protocol by publishing record schemas under their own names, which any account can hold in its repository',
    { rotation: true, lexicons: true, interoperate: true },
    {
      rotation: plc.includes('Only `secp256k1` ("k256") and NIST P-256 ("p256") keys are currently supported for rotation keys'),
      lexicons: atp.includes('The core application development and extension mechanism is to design and publish new Lexicon schemas under independent NSID hierarchies.'),
      interoperate: atp.includes('Applications interoperate by reading and writing user data records following published Lexicon schemas.'),
    },
  );
  check(
    "Coinbase's smart wallet lets owners be passkeys or Ethereum addresses and replays owner updates across chains",
    true,
    flat(S['coinbase-smart-wallet'].read('README.md')).includes('Passkey owners and Ethereum address owners') && S['coinbase-smart-wallet'].read('README.md').includes('Cross-chain replayability for owner updates'),
  );
}

// --- docs/design/registry-architecture.md ---------------------------------------------------------------------

{
  const sc = S.snapchain;
  const ct = S.contracts;
  const am = S['auth-monorepo'];
  const flat = (t) => t.replace(/\s+/g, ' ');
  const keyReg = ct.read('src/KeyRegistry.sol');
  const idReg = ct.read('src/IdRegistry.sol');
  const idGw = ct.read('src/IdGateway.sol');
  check(
    "Farcaster's contracts are MIT licensed; the key registry has a validator per key type and metadata type that only the owner sets and that rejects metadata type 0; validators return a bool and are not view functions; keys per account are capped",
    { mit: true, copyright: true, mapping: true, setValidator: true, rejectsZero: true, validate: true, cap: true },
    {
      mit: ct.read('LICENSE.md').startsWith('The MIT License (MIT)'),
      copyright: ct.read('LICENSE.md').includes('Copyright (c) 2020-2024 Merkle Manufactory and others'),
      mapping: keyReg.includes('mapping(uint32 keyType => mapping(uint8 metadataType => IMetadataValidator validator)) public validators;'),
      setValidator: keyReg.includes('function setValidator(uint32 keyType, uint8 metadataType, IMetadataValidator validator) external onlyOwner {'),
      rejectsZero: keyReg.includes('if (metadataType == 0) revert InvalidMetadataType();'),
      validate: ct.read('src/interfaces/IMetadataValidator.sol').includes('function validate(uint256 userFid, bytes memory key, bytes memory metadata) external returns (bool);'),
      cap: keyReg.includes('if (totalKeys(fid, KeyState.ADDED) >= maxKeysPerFid) revert ExceedsMaximum();'),
    },
  );
  check(
    'a smart wallet can register itself in one call (the gateway registers msg.sender), signatures are checked with a library that accepts contract wallets, the gateway rents storage at registration and the price is the unit price, which the storage registry sets through a Chainlink feed',
    { selfRegister: true, signatureChecker: true, price: true, rent: true, chainlink: true, keyGateway: true },
    {
      selfRegister: idGw.includes('fid = idRegistry.register(msg.sender, recovery);'),
      signatureChecker: ct.read('src/abstract/Signatures.sol').includes('SignatureChecker.isValidSignatureNow(signer, digest, sig)'),
      price: /function price\(\) external view returns \(uint256\) \{\s*return storageRegistry\.unitPrice\(\);/.test(idGw),
      rent: idGw.includes('overpayment = _rentStorage(fid, extraStorage, msg.value, msg.sender);'),
      chainlink: ct.read('src/StorageRegistry.sol').includes('import {AggregatorV3Interface} from "chainlink/v0.8/interfaces/AggregatorV3Interface.sol";'),
      keyGateway: /function add\(/.test(ct.read('src/KeyGateway.sol')) && /function addFor\(/.test(ct.read('src/KeyGateway.sol')),
    },
  );
  const mig = ct.read('src/abstract/Migration.sol');
  check(
    'the id registry has a migrator that can set the account counter, bulk register and reset accounts until a 24 hour grace period after migration; only the owner can set or freeze the gateway; guardians pause and only the owner unpauses',
    { grace: true, setCounter: true, bulkRegister: true, reset: true, gateway: true, freeze: true, pause: true, unpause: true, keyReset: true },
    {
      grace: idReg.includes('Migration(24 hours, _migrator, _initialOwner)') && mig.includes('if (isMigrated() && block.timestamp > migratedAt + gracePeriod) {'),
      setCounter: /function setIdCounter\(\s*uint256 _counter\s*\) external onlyMigrator \{/.test(idReg),
      bulkRegister: /function bulkRegisterIds\(/.test(idReg),
      reset: /function bulkResetIds\(/.test(idReg),
      gateway: /function setIdGateway\(/.test(idReg),
      freeze: idReg.includes('function freezeIdGateway() external onlyOwner {'),
      pause: ct.read('src/abstract/Guardians.sol').includes('function pause() external onlyGuardian {'),
      unpause: ct.read('src/abstract/Guardians.sol').includes('function unpause() external onlyOwner {'),
      keyReset: keyReg.includes('emit AdminReset(fid, key, key);'),
    },
  );
  const ak = sc.read('src/storage/store/account/active_key.rs');
  const oev = sc.read('src/connectors/onchain_events/mod.rs');
  check(
    'the node has two active-key kinds, on-chain keys with no scope check and gasless keys with a scope mask and ttl; it reads only metadata type 1 from on-chain key events; validating an account number rejects only zero; Hypersnap treats every number from 2^32 as native',
    { variants: true, grandfathered: true, metadata1: true, validateFid: true, nativeFloor: true, nativeRule: true },
    {
      variants: ak.includes('OnChain,') && ak.includes('Gasless { scopes_mask: u64, ttl_seconds: u32 },'),
      grandfathered: ak.includes('On-chain signers are grandfathered (no scope check)'),
      metadata1: oev.includes('// Only metadata_type 1 is SignedKeyRequest which contains requestFid'),
      validateFid: /match fid \{\s*0 => Err\(ValidationError::FidIsMissing\),\s*_f => Ok\(\(\)\),/.test(sc.read('src/core/validations/mod.rs')),
      nativeFloor: S['hypersnap-fork'].read('src/native_registration.rs').includes('pub const FIRST_NATIVE_FID: u64 = 1 << 32;'),
      nativeRule: /pub fn is_native_fid\(fid: u64\) -> bool \{\s*fid >= FIRST_NATIVE_FID/.test(S['hypersnap-fork'].read('src/native_registration.rs')),
    },
  );
  const cl = am.read('packages/auth-client/src/clients/createClient.ts');
  const vf = am.read('packages/auth-client/src/messages/verify.ts');
  check(
    'a Sign In With Farcaster message is verified with a SIWE signature check, an auth-address check and a custody check on the registries, none of which needs a Farcaster server; the handshake relay defaults to relay.farcaster.xyz and is configurable; the libraries are in packages and the relay server is in apps',
    { siwe: true, authAddress: true, custody: true, relayDefault: true, relayOption: true, packages: ['auth-client', 'auth-kit', 'jfs'] },
    {
      siwe: vf.includes('verifySiweMessage as verifySiweMessageViem'),
      authAddress: vf.includes('isValidAuthAddress(signer, BigInt(response.fid))'),
      custody: vf.includes('fidResult.value !== BigInt(response.fid)'),
      relayDefault: cl.includes('relay: "https://relay.farcaster.xyz",'),
      relayOption: cl.includes('relay?: string;'),
      packages: readdirSync(join(am.dir, 'packages')).sort(),
    },
  );
  const cen = flat(S['farcaster-census'].read('README.md'));
  const wp = flat(sc.read('site/docs/pages/whitepaper.mdx'));
  check(
    "the third-party count of Farcaster accounts and the Network School vote: 3,356,242 fids, about 49 percent only ever with Base App keys, 24,578 who signed to stay, 481 recorded leavers before the API stopped returning leave votes; Farcaster's own whitepaper says the old gossip design had no source of truth to sync from, 4,000 nodes and 150 million messages",
    { fids: true, baseApp: true, stay: true, left: true, stopped: true, noTruth: true, scale: true },
    {
      fids: cen.includes('99.3% of 3,356,242 fids'),
      baseApp: cen.includes('only ever had Base App keys | ~1.65M (49%)'),
      stay: cen.includes('Signed (holds the VOTE token) | 24,578'),
      left: cen.includes('Left (`opted_out`), by 19 Oct | 481'),
      stopped: cen.includes('On 19 Oct between 09:36 and 09:44 UTC the farcaster.xyz API stopped returning leave votes.'),
      noTruth: wp.includes('**There is no source of truth to sync from**'),
      scale: wp.includes('There are 4000 nodes x 150 million messages today'),
    },
  );
}

// --- docs/design/registry-architecture.md, revision 2: what the red-team review corrected -------------------

{
  const hf = S['hypersnap-fork'];
  const sc = S.snapchain;
  const ct = S.contracts;
  const flat = (t) => t.replace(/\s+/g, ' ');
  const msgStore = hf.read('src/storage/store/account/message.rs');
  const linkStore = hf.read('src/storage/store/account/link_store.rs');
  const onchainStore = hf.read('src/storage/store/account/onchain_event_store.rs');
  check(
    "a number at or above 2^32 is a native account in Hypersnap's node: its storage key is the legacy 32-bit cut or a different encoding, a follow's set key uses only the first 4 bytes of the target, and an on-chain key never signs for it",
    { cut: true, native: true, keyPrefix: true, targetBytes: true, noSigner: true },
    {
      cut: msgStore.includes('(fid as u32).to_be_bytes().to_vec()'),
      native: msgStore.includes('[0u32.to_be_bytes().as_slice(), &fid.to_be_bytes()].concat()'),
      keyPrefix: msgStore.includes('native_registration::is_native_fid(fid)'),
      targetBytes: linkStore.includes('const TARGET_ID_BYTE_SIZE: usize = 4;') && linkStore.includes('key.extend_from_slice(&make_fid_key(fid)[..Self::TARGET_ID_BYTE_SIZE])'),
      noSigner: /if crate::native_registration::native_fid_encoding\(\)\s*&& crate::native_registration::is_native_fid\(fid\)\s*\{\s*return Ok\(None\);/.test(onchainStore),
    },
  );
  const ev = hf.read('src/connectors/onchain_events/mod.rs');
  const nls = hf.read('src/storage/store/node_local_state.rs');
  check(
    "the connector has two chain values; on Base it lists only the tier and channel contracts; a Transfer event is dispatched by chain, so on Base it is a channel NFT transfer with account 0",
    { twoChains: true, baseTier: true, baseChannel: true, dispatch: true, base0: true },
    {
      twoChains: /pub enum Chain \{\s*Optimism = 1,\s*Base = 2,\s*\}/.test(nls),
      baseTier: /node_local_state::Chain::Base => \{\s*let mut contracts = vec!\[match self\.override_tier_registry_address/.test(ev),
      baseChannel: ev.includes('kind: ContractKind::ChannelRegistrarController,') && ev.includes('kind: ContractKind::ChannelRegistrarToken,'),
      dispatch: ev.includes('so we dispatch on the chain.'),
      base0: ev.includes('fid is always 0 here.'),
    },
  );
  const kr = ct.read('src/KeyRegistry.sol');
  const mig = ct.read('src/abstract/Migration.sol');
  check(
    'the key registry owner can repoint its id registry and cannot freeze that; migrator functions run only while the contract is paused and both registries deploy paused; the bulk key add uses key type 1 and metadata type 1 and still needs a registered validator',
    { setIdRegistry: true, noFreeze: true, migratorPaused: true, deployPaused: true, bulkAdd: true, validatorNeeded: true },
    {
      setIdRegistry: /function setIdRegistry\(\s*address _idRegistry\s*\) external onlyOwner \{/.test(kr),
      noFreeze: !/freezeIdRegistry/.test(kr),
      migratorPaused: /modifier onlyMigrator\(\) \{[\s\S]*?_requirePaused\(\);/.test(mig),
      deployPaused: /emit SetMigrator\(address\(0\), _migrator\);\s*_pause\(\);/.test(mig),
      bulkAdd: kr.includes('_add(item.fid, 1, item.keys[j].key, 1, item.keys[j].metadata, false);'),
      validatorNeeded: kr.includes('revert ValidatorNotFound(keyType, metadataType);'),
    },
  );
  const sr = ct.read('src/StorageRegistry.sol');
  check(
    'StorageRegistry is AGPL-3.0-only while the other contracts are MIT; its rent is permissionless and capped by maxUnits; it stops accepting rent after a deprecation timestamp; its constructor refreshes a price feed and it reads a sequencer uptime feed',
    { agpl: true, othersMit: true, rent: true, capacity: true, deprecated: true, refresh: true, uptime: true },
    {
      agpl: sr.startsWith('// SPDX-License-Identifier: AGPL-3.0-only'),
      othersMit: ['IdRegistry', 'IdGateway', 'KeyRegistry', 'KeyGateway'].every((n) => ct.read(`src/${n}.sol`).startsWith('// SPDX-License-Identifier: MIT')),
      rent: /function rent\(\s*uint256 fid,\s*uint256 units\s*\) external payable whenNotDeprecated whenNotPaused returns \(uint256 overpayment\) \{/.test(sr),
      capacity: sr.includes('if (rentedUnits + units > maxUnits) revert ExceedsCapacity();'),
      deprecated: sr.includes('uint256 public deprecationTimestamp;'),
      refresh: /_grantRole\(TREASURER_ROLE, _initialTreasurer\);\s*_refreshPrice\(\);/.test(sr),
      uptime: sr.includes('AggregatorV3Interface public uptimeFeed;'),
    },
  );
  const hq = hf.read('src/mempool/mempool.rs');
  const hqDoc = flat(hf.read('docs/message-rate-limits.md'));
  check(
    "Hypersnap's fixed quota is a per-node in-memory token bucket of 1,008 an hour with a burst of 1,008, described by its own document as an admission guardrail and not a network-wide ceiling",
    { constant: true, perHour: true, burst: true, guardrail: true },
    {
      constant: hq.includes('const FIXED_MESSAGES_PER_HOUR: u32 = 1008;'),
      perHour: hq.includes('Quota::per_hour(NonZeroU32::new(FIXED_MESSAGES_PER_HOUR).unwrap())'),
      burst: hq.includes('Fixed per-FID admission quota: 0.28 messages/second, burst 1,008.'),
      guardrail: hqDoc.includes('The rate is an admission guardrail, not a cryptographically enforced network-wide throughput ceiling.'),
    },
  );
  check(
    "Hypersnap's gossip topics are its own plus the legacy transition topics, its identify protocol is scoped by the Farcaster network value, the node runs one validator with two shards in its tests, and a block needs more than two thirds of the weight",
    { topic: true, transition: true, identify: true, singleValidator: true, twoThirds: true },
    {
      topic: hf.read('proto/src/topics.rs').includes('pub const CONSENSUS: &str = "hypersnap/consensus";'),
      transition: hf.read('src/network/gossip.rs').includes('pub(crate) const ALL_TOPICS: [&str; 12] = snapchain_proto::topics::TRANSITION_TOPICS;'),
      identify: hf.read('src/network/gossip.rs').includes('discovery::identify_protocol(fc_network as i32)'),
      singleValidator: hf.read('tests/consensus_test.rs').includes('TestNetwork::create(1, 2)'),
      twoThirds: flat(sc.read('site/docs/pages/node-types.mdx')).includes('A block commits when validators holding more than two thirds of the voting weight sign it.'),
    },
  );
  const am = S['auth-monorepo'];
  check(
    "Farcaster's monorepo contains the sign-in relay server, which can be self-hosted",
    { app: true, readme: true },
    {
      app: existsSync(join(am.dir, 'apps/relay')),
      readme: flat(am.read('README.md')).includes('[@farcaster/auth-relay](./apps/relay) | HTTP relay server'),
    },
  );
  check(
    "Coinbase's smart wallet lets any owner add or remove owners",
    { add: true, remove: true, modifier: true },
    {
      add: S['coinbase-smart-wallet'].read('src/MultiOwnable.sol').includes('function addOwnerAddress(address owner) external virtual onlyOwner {'),
      remove: S['coinbase-smart-wallet'].read('src/MultiOwnable.sol').includes('function removeOwnerAtIndex(uint256 index, bytes calldata owner) external virtual onlyOwner {'),
      modifier: S['coinbase-smart-wallet'].read('src/MultiOwnable.sol').includes('modifier onlyOwner() virtual {'),
    },
  );
}

// --- docs/design/registry-architecture.md, revision 3: running a node and verifying registry events -------------

{
  const sc = S.snapchain;
  const proto = sc.read('proto/definitions/onchain_event.proto');
  const flat = (t) => t.replace(/\s+/g, ' ');
  const msg = /message OnChainEvent \{([\s\S]*?)\n\}/.exec(proto)?.[1] ?? '';
  check(
    'every on-chain event in a block carries its chain id, block number, block hash, transaction hash and log index, which is what a node needs to check it against the chain',
    { chain: true, block: true, hash: true, tx: true, log: true },
    {
      chain: msg.includes('uint32 chain_id = 2;'),
      block: msg.includes('uint32 block_number = 3;'),
      hash: msg.includes('bytes block_hash = 4;'),
      tx: msg.includes('bytes transaction_hash = 6;'),
      log: msg.includes('uint32 log_index = 7;'),
    },
  );
  const setup = flat(readFileSync(join(HOME, 'docs/operations/setup-end-to-end.md'), 'utf8'));
  const vs = S['hypersnap-fork'].read('validators.toml');
  check(
    "a read node needs no chain RPC to follow the network (its connectors start only when an RPC URL is set), and a change of validators is a dated entry with an effective height per shard in the validators file",
    { connectorsOnlyWithRpc: true, effectiveAt: true, shardIds: true, keys: true },
    {
      connectorsOnlyWithRpc: setup.includes('the connectors start only when an RPC URL is configured'),
      effectiveAt: /\[\[consensus\.validator_sets\]\]\s*effective_at = \d/.test(vs),
      shardIds: /shard_ids = \[ ?\d/.test(vs),
      keys: vs.includes('validator_public_keys = ['),
    },
  );
}

// --- re-read 2026-12-01: the public API's request bounds, and whether Hypersnap has them -----------------------

{
  const s30 = S['snapchain-1130'];
  const hs = S['hypersnap-fork'].read('src/network/http_server.rs');
  const sh = s30.read('src/network/http_server.rs');
  check(
    "Snapchain of 2026-11-30 bounds public request bodies at 4 MiB with a 30 second read deadline and caps the page size at 1,000; Hypersnap at 5d5cd82 has neither bound",
    { body: 4194304, timeout: true, bounded: true, pageMax: 1000, hypersnapBody: 0 },
    {
      body: 4 * 1024 * 1024 === Number(/const MAX_REQUEST_BODY_BYTES: usize = (\d+) \* 1024 \* 1024;/.exec(sh)?.[1]) * 1024 * 1024 ? 4194304 : 0,
      timeout: sh.includes('const REQUEST_BODY_READ_TIMEOUT: Duration = Duration::from_secs(30);'),
      bounded: s30.read('src/network/rpc_extensions.rs').includes('page_size.map(|size| (size as usize).min(PAGE_SIZE_MAX))'),
      pageMax: Number(/pub const PAGE_SIZE_MAX: usize = ([\d_]+);/.exec(s30.read('src/storage/constants.rs'))?.[1]?.replace('_', '')),
      hypersnapBody: count(hs, /read_request_body|MAX_REQUEST_BODY_BYTES/g),
    },
  );
}

// --- Farcaster Frontier, 2026-12-02 (docs/research/farcaster-frontier-2026-12-02.md) ---
// The vote, its terms and the article are web-only and listed at the end. What the
// repositories can say is checked here: the vote code is in the production app and
// not in the open client, and Hypersnap's state as read.

{
  let optInFiles = 0;
  for (const f of walk(SNAPSHOT, ['.ts', '.tsx'])) {
    if (/optInStatus|\/v2\/opt-in|network-code|moderated_out/.test(readFileSync(f, 'utf8'))) {
      optInFiles += 1;
    }
  }
  check('the open-source client holds no opt-in, vote or Network Code code', 0, optInFiles);

  const hf = S['hypersnap-fork'];
  const sets = hf
    .read('validators.toml')
    .split(/^\[\[consensus\.validator_sets\]\]/m)
    .slice(1)
    .map((b) => ({
      at: Number((b.match(/^effective_at\s*=\s*([0-9_]+)/m)?.[1] ?? '0').replace(/_/g, '')),
      shards: (b.match(/^shard_ids\s*=\s*\[([^\]]*)\]/m)?.[1] ?? '').trim(),
      keys: (b.match(/^\s*"[0-9a-f]{64}"/gm) ?? []).map((k) => k.trim()),
    }));
  // The file only grows: a rotation adds entries, so these are lower bounds that
  // hold at a later head and name a change if one ever removes history.
  check('Hypersnap validators.toml holds at least 19 entries', true, sets.length >= 19);
  const newest = {};
  for (const s of sets) {
    if (s.shards === '0, 1, 2') continue;
    if (!newest[s.shards] || s.at >= newest[s.shards].at) newest[s.shards] = s;
  }
  check(
    'the newest set of each of the three shards has at least 11 keys',
    [true, true, true],
    ['0', '1', '2'].map((k) => (newest[k]?.keys.length ?? 0) >= 11),
  );
  check(
    'the genesis entry covers all three shards with 5 keys',
    [true, 5],
    [
      sets.some((s) => s.shards === '0, 1, 2' && s.at === 0),
      sets.find((s) => s.shards === '0, 1, 2')?.keys.length,
    ],
  );
  check(
    'native registration is hashcash-gated and a relay is in main',
    [true, true],
    [/hashcash/i.test(hf.read('src/native_registration.rs')), hf.exists('src/shuttle/relay.rs')],
  );
  check('Hypersnap documents its message rate limits', true, hf.exists('docs/message-rate-limits.md'));
}

// --- network (optional) ------------------------------------------------------------

const info = [];
if (NETWORK) {
  const wanted = {
    '@farcaster/core': '0.21.0',
    '@farcaster/hub-nodejs': '0.18.0',
    '@farcaster/hub-web': '0.14.0',
    '@farcaster/shuttle': '1.0.5',
    '@farcaster/auth-client': '0.7.1',
    '@farcaster/auth-kit': '0.8.2',
    '@farcaster/miniapp-sdk': '0.4.0',
    '@farcasterorg/quick-auth': '0.2.0',
    '@farcasterorg/miniapp-sdk': '0.4.0',
    '@base-org/account': '2.6.0',
    '@wagmi/connectors': '8.2.4',
    '@xmtp/browser-sdk': '7.1.0',
    '@quilibrium/quorum-shared': '2.1.0-45',
    '@quilibrium/quilibrium-js-sdk-channels': '2.1.0-2',
  };
  for (const [pkg, v] of Object.entries(wanted)) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 15000);
      const res = await fetch(`https://registry.npmjs.org/${pkg}`, { signal: ctl.signal });
      clearTimeout(t);
      const j = await res.json();
      const latest = j['dist-tags']?.latest;
      info.push(`${latest === v ? 'same ' : 'moved'} ${pkg}: page says ${v}, npm latest ${latest} (${(j.time?.[latest] ?? '').slice(0, 10)})`);
    } catch (e) {
      info.push(`unreachable ${pkg}: ${String(e).slice(0, 60)}`);
    }
  }
}

// --- report ---------------------------------------------------------------------------

console.log(`sources: ${SOURCES}`);
for (const [name, pin] of Object.entries(PINS)) {
  const head = S[name].head();
  const pinned = head.startsWith(pin.sha);
  console.log(`  ${pinned ? 'pinned' : 'MOVED '} ${name.padEnd(14)} ${head.slice(0, 7)} ${head.slice(41)}${pinned ? '' : `  (page read ${pin.sha.slice(0, 7)} ${pin.date})`}`);
}
console.log(`client:  ${SNAPSHOT}\n`);

let failed = 0;
for (const r of results) {
  const tag = r.ok ? '  ok  ' : ' FAIL ';
  console.log(`${tag}  ${r.label.padEnd(66)} ${r.ok ? JSON.stringify(r.actual).slice(0, 60) : ''}`);
  if (!r.ok) {
    failed += 1;
    console.log(`          expected: ${JSON.stringify(r.expected)}`);
    console.log(`          actual:   ${JSON.stringify(r.actual)}`);
  }
}
if (info.length) {
  console.log('\nnpm (informational):');
  for (const line of info) console.log(`  ${line}`);
}
console.log(`
Not checkable offline; re-read when the page is revised:
  FIP #266 Snapchain Signers, finalized 2026-05-12   https://github.com/farcasterxyz/protocol/discussions/266
  FIP #229 Storage Redenomination, $0.20/unit          https://github.com/farcasterxyz/protocol/discussions/229
  FIP #276 Channels on Snapchain, draft, Base default  https://github.com/farcasterxyz/protocol/discussions/276
  FIP #277 Onchain Config Registry, review, L1 address https://github.com/farcasterxyz/protocol/discussions/277
  FIP #225 Auth Addresses, finalized, key type 2       https://github.com/farcasterxyz/protocol/discussions/225
  FIP #238 Signer revokes only impact future messages  https://github.com/farcasterxyz/protocol/discussions/238
  Neynar acquired Farcaster, 2026-01-21                https://neynar.com/blog/neynar-is-acquiring-farcaster
  Neynar plan tiers and credit costs                   https://dev.neynar.com/pricing  https://docs.neynar.com/reference/compute-units
  Sampled client manifests (herocast, nounspace, litecast, tofui, opencast) read 2026-10-14 on GitHub
  OP Mainnet announcement, 2023-08-22                  https://x.com/dwr/status/1693986385315963024
  FIP-6 ($5/unit), FIP-7 ($0.1-$1/key), FIP-10 (<$100k spam) https://github.com/farcasterxyz/protocol/discussions/98 /103 /133
  The production API refuses casts without opt-in (400)     https://github.com/farcasterxyz/client/issues/6  https://github.com/SmashThunderStone/client/pull/3
  Cassie Heart to app developers on the fork, 2026-11-04    https://github.com/farcasterorg/hypersnap/issues/51
  Whether the fork is still producing blocks today          docs/research/optimal-design.md section 6.2 (needs a reachable node; last third-party reading 2026-11-13 01:38 UTC; commits to 2026-11-24 show repeated halt fixes)
  Hypersnap halt fixes in November (commit subjects, not in the shallow pin)  farcasterorg/hypersnap commits 9667dbf, ad39f1a, f101530, af9e2a9, 86e1037, ad9ffb5 and 75f8355
  Hypersnap issue 51 closed 2026-11-14; read nodes failed to sync after the fork (issue 71, open)   https://github.com/farcasterorg/hypersnap/issues/71
  Farcaster production API refusal still unanswered (client issue 6, no reply since 2026-10-21)   https://github.com/farcasterxyz/client/issues/6
  Coinbase Wallet naming, chat on XMTP stored on the device, Base outages of June 2026  help.coinbase.com messaging pages and news summaries, 2026-11-25
  Whether Farcaster's app approves third-party keys, channel follows or the inbox without opt-in   docs/design/experience-walkthrough.md section 12 (needs an account)
  Farcaster direct-cast drafts (FIP 226 draft, FIP 99 idea, issue 5 closed)   https://github.com/farcasterxyz/protocol/discussions/226 /99 and issues/5
  No messaging proposal in the Hypersnap organisation        https://github.com/farcasterorg/hypersnap/issues and https://github.com/orgs/farcasterorg/discussions
  Base App renamed back to Coinbase Wallet, 2026-09-10       https://github.com/coinbase/coinbase-wallet-sdk/pull/1911 and news summaries (sites blocked here)
  Quorum Mobile "full Farcaster support"                     https://x.com/QuilibriumInc/status/2006480591034995194 (search summary)
  XMTP mainnet and fee status after April 2026               https://docs.xmtp.org/fund-agents-apps/get-started (blocked from this sandbox)
  Whether Quilibrium permits other clients on Quorum's servers   no published terms found; ask before building
  Farcaster message volumes in 2024; Base hosted chains (beta, waitlist) and single sequencer   news and documentation search summaries, 2026-11-11 (sites blocked here)
  Whether Hypersnap would honour an account and key registry on Base   not asked yet; docs/research/base-fork-feasibility.md section 6
  Hypersnap fork meeting, open consensus, tokenization   https://github.com/farcasterorg/protocol/discussions/4 /13 /5 /19
  Network School acquired Farcaster from Neynar, 2026-10-15  press excerpts read 2026-10-22; farcasterxyz/client and snapchain unchanged
  State of the public Hypersnap node                   curl -s https://haatz.quilibrium.com/v1/info (blocked from this sandbox)
  Hypersnap read nodes stalled on the v18 swap, 2026-10-22   https://github.com/farcasterorg/hypersnap/issues/41
  Casts quoted in both-networks.md (Rish, Balaji, Cassie)  read from haatz by bettercallzaal/ZAOOS docs 2666/2680 and jpfraneto/fatline; hashes in the page
  FIP #19 sections 16-17 and Appendix A, edited 2026-10-12  https://github.com/orgs/farcasterorg/discussions/19
  Farcaster Frontier vote, Social Smart Contract #2, deadlines 2026-12-05 23:59 UTC   https://farcaster.xyz/~/vote (the page is an empty shell without JavaScript; its text is served by the app)
  Farcaster Terms of Use, last updated 2026-11-30 (NS0 PTE LTD, Singapore; section 7.2 bars undocumented endpoints)   https://farcaster.xyz/~/terms
  Network Code, 23 rule prompts in four groups   https://farcaster.xyz/~/code
  Article "Farcaster Frontier: A Real Money Testnet", fid 37, published 2026-11-28T19:24:49Z   https://farcaster.xyz/balajis.eth/0xa871f041
  Social Smart Contract #1 on Base 0x4ecfEd27...3028D, EIP-712 OptIn, token id = fid (the address is also in the third-party census checked above); contract #2 address not in public code   production web bundle index-D_eCPIDY.js, read 2026-12-02, sha256 prefix e9b9ae2f9f131c7b
  Network School bought Farcaster 2026-10-15; "Network State Protocol" rename reported   https://nsnodes.substack.com/p/nodes-digest-35  https://buttondown.com/kiwi-news-weekly/archive/kiwi-news-weekly-digest-oct-18-2026/
  hypersnap.org is an independent portal (Felirami / Arca) with an editorial review dated 2026-11-07, public node 0.16.0, and a $SNAP guide (Ethereum listing 0x49B5...9786, unverified)   https://hypersnap.org/updates  https://hypersnap.org/snap  https://hypersnap.org/network
  Hypersnap PRs 60-63 (portable pins, validator set, relay, free onboarding): merged or open not established from git   https://github.com/farcasterorg/hypersnap/pulls
`);
if (movedFiles.length) {
  console.log(`Files the claims read that are no longer at their path (${movedFiles.length}):`);
  for (const f of movedFiles) console.log(`  ${f}`);
  console.log('');
}
console.log(failed ? `${failed} of ${results.length} claims FAILED.` : `All ${results.length} claims hold against these sources.`);
process.exit(failed ? 1 : 0);
