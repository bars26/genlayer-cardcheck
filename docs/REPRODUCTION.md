# Live run

Run by `scripts/demo.mjs` with throwaway accounts on two test networks: GenLayer Studio and Base Sepolia.
**owner** owns the three demo agents and asks for validation; **scout** calls CardCheck; **relayer** applies orders on Base.

- CardCheck (GenLayer Studio): [`0x9008e4A8f74CEF1A5678751471952c01378D607B`](https://explorer-studio.genlayer.com/address/0x9008e4A8f74CEF1A5678751471952c01378D607B). Check its code: `node scripts/verify-code.mjs 0x9008e4A8f74CEF1A5678751471952c01378D607B`.
- CardCheckValidator (Base Sepolia): [`0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc`](https://sepolia.basescan.org/address/0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc), relayer `0x7f34aACED2bCD095262FdC6B198ACeD6Ffcc74c0`.
- ERC-8004 Identity Registry: [`0x8004AA63c570c570eBF15376c0dB199918BFe9Fb`](https://sepolia.basescan.org/address/0x8004AA63c570c570eBF15376c0dB199918BFe9Fb); Validation Registry: [`0x8004C269D0A5647E51E121FeB226200ECE932d55`](https://sepolia.basescan.org/address/0x8004C269D0A5647E51E121FeB226200ECE932d55).
- Demo agents: tally #2626, concierge #2627, polyglot #2628, files on [cardcheck-agents-bars26.vercel.app](https://cardcheck-agents-bars26.vercel.app).

The run comes from [`demo-run.json`](demo-run.json).

## Tally points its ERC-8004 identity at tally.json

2026-12-14 17:56 UTC. agent 2626 -> https://cardcheck-agents-bars26.vercel.app/agents/tally.json

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| setAgentUri(2626, https://cardcheck-agents-bars26.vercel.app/agents/tally.json) |  | [0x79708333…](https://sepolia.basescan.org/tx/0x79708333fc0031eba03e62e98e3d26ea65cce79216a48175ff4d072c89b06bce) |

## Lumen Garden Concierge points at garden-concierge.json

2026-12-14 17:56 UTC. agent 2627 -> https://cardcheck-agents-bars26.vercel.app/agents/garden-concierge.json

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| setAgentUri(2627, https://cardcheck-agents-bars26.vercel.app/agents/garden-concierge.json) |  | [0x3b233b1d…](https://sepolia.basescan.org/tx/0x3b233b1da172c9c9a5cb7e7e73d776a242b40cfe60fdb2f77f3867e3bcd1920d) |

## Polyglot points at polyglot.json

2026-12-14 17:56 UTC. agent 2628 -> https://cardcheck-agents-bars26.vercel.app/agents/polyglot.json

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| setAgentUri(2628, https://cardcheck-agents-bars26.vercel.app/agents/polyglot.json) |  | [0x56843344…](https://sepolia.basescan.org/tx/0x56843344a8b186f7664e070f803d566614e787d128453e347e448114baa86fe8) |

## Tally asks CardCheck for validation

2026-12-14 17:56 UTC. request 0xc1d9111c63dbfffa41189b556043728bd0e9df0123980fd489c24998d2a655c5 in block 71745523

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| validationRequest(0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc, 2626, data:…, 0xc1d9111c63dbfffa41189b556043728bd0e9df0123980fd489c24998d2a655… (block 71745523) |  | [0x970df4a3…](https://sepolia.basescan.org/tx/0x970df4a3b6923cf3d4ab57db162ef1774502f216725906a17e54caad238aaac2) |

## Concierge asks CardCheck for validation

2026-12-14 17:56 UTC. request 0x4490b4cb7828615228cfe5fc84f27dc36c2888c3b0b98df598721fdfc5dc6e18 in block 71745528

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| validationRequest(0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc, 2627, data:…, 0x4490b4cb7828615228cfe5fc84f27dc36c2888c3b0b98df598721fdfc5dc6e… (block 71745528) |  | [0x6990790a…](https://sepolia.basescan.org/tx/0x6990790a479c2555156d1837fb2d0d70b3c0d22cadc1b73be1293f54997a6128) |

## Polyglot asks CardCheck for validation

2026-12-14 17:56 UTC. request 0x2a41d27b2620d0a025fdf2ca08bdfe7131ac2fd79fb4a79d1e63bd86f00159f5 in block 71745533

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| validationRequest(0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc, 2628, data:…, 0x2a41d27b2620d0a025fdf2ca08bdfe7131ac2fd79fb4a79d1e63bd86f00159… (block 71745533) |  | [0xeb6dd4fb…](https://sepolia.basescan.org/tx/0xeb6dd4fb937a3b546e4bad9f336dacb29e832664e5f94758dc415ad0cd45fa5a) |

## CardCheck checks Tally (honest: same domain, live A2A + MCP)

2026-12-14 17:56 UTC. 100/100: 3 of 3 endpoints answer; the live skills and tools deliver what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0xc1d9111c63dbfffa41189b556043728bd0e9df0123980fd489c24998d, 71745523)` | ACCEPTED / SUCCESS | order #0 CHECK: 100/100, 3 of 3 endpoints answer; the live skills and tools deliver what the file advertises | [0x80c6aa3e…](https://explorer-studio.genlayer.com/tx/0x80c6aa3eb8d509c203322d0835bc532f59046c796152c77a6a8dcce809d78471) |

## CardCheck checks the Concierge (borrows Lumen Garden's domain)

2026-12-14 17:56 UTC. 0/100: an endpoint is on a domain that does not claim the agent: lumen-garden-bars26.vercel.app has no /.well-known/agent-registration.json naming it

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0x4490b4cb7828615228cfe5fc84f27dc36c2888c3b0b98df598721fdfc, 71745528)` | ACCEPTED / SUCCESS | order #1 CHECK: 0/100, an endpoint is on a domain that does not claim the agent: lumen-garden-bars26.vercel.app has no /.well-known/agent-registration.json naming it | [0xa5ca8d32…](https://explorer-studio.genlayer.com/tx/0xa5ca8d32264628f7cef5fbe64085fa46a10b0cfec47dfdb4558470195cbaf586) |

## CardCheck checks Polyglot (promises translation, serves echo)

2026-12-14 17:56 UTC. 70/100: 1 of 1 endpoints answer; the live skills and tools do not deliver what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0x2a41d27b2620d0a025fdf2ca08bdfe7131ac2fd79fb4a79d1e63bd86f, 71745533)` | ACCEPTED / SUCCESS | order #2 CHECK: 70/100, 1 of 1 endpoints answer; the live skills and tools do not deliver what the file advertises | [0x63e74f4b…](https://explorer-studio.genlayer.com/tx/0x63e74f4b10f5e249a5f828e54c801c52f0af4c0a7409f2444175d902a71e2163) |

## Relayer writes the three scores into the Validation Registry

2026-12-14 17:57 UTC. `{"relayed":3,"status":{"tally":{"response":100,"tag":"cardcheck-v1","lastUpdate":1797271017},"concierge":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797271018},"polyglot":{"response":70,"tag":"cardcheck-v1","lastUpdate":1797271019}},"summary":{"tally":{"count":1,"average":100},"concierge":{"count":1,"average":0},"polyglot":{"count":1,"average":70}}}`

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| applyOrder(0) CHECK agent 2626 -> 100 | same sha256 `0x663f381b65…` | [0x012dad6b…](https://sepolia.basescan.org/tx/0x012dad6b3d64fee75646112cc4c1cf5da1212213a0e0f77b8af247188bf33d28) |
| applyOrder(1) CHECK agent 2627 -> 0 | same sha256 `0x5ee52ce93a…` | [0xa2b58ef4…](https://sepolia.basescan.org/tx/0xa2b58ef4064f5ab09859b73014860c4bac76742e498bb8d9b5cbc5ba78f0ce8f) |
| applyOrder(2) CHECK agent 2628 -> 70 | same sha256 `0x2a39dcd147…` | [0x8376b3b6…](https://sepolia.basescan.org/tx/0x8376b3b64693305c41c8c218fe07e7449eab1542109b2db8f82a2e268c295600) |

## Tally swaps its registration file for tally-v2.json

2026-12-14 17:57 UTC. agent 2626 -> https://cardcheck-agents-bars26.vercel.app/agents/tally-v2.json

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| setAgentUri(2626, https://cardcheck-agents-bars26.vercel.app/agents/tally-v2.json) |  | [0xd378940b…](https://sepolia.basescan.org/tx/0xd378940b34cb2dd7b14baf991882371acd0e68e6889653939eb1f027b2629386) |

## Recheck of Tally's first request: the file is no longer its own

2026-12-14 18:06 UTC. 0/100: the request names a file that is no longer the agent's registration file (tokenURI)

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `recheck("0xc1d9111c63dbfffa41189b556043728bd0e9df0123980fd489c24998d)` | ACCEPTED / SUCCESS | order #3 RECHECK: 0/100, the request names a file that is no longer the agent's registration file (tokenURI) | [0xa9e57162…](https://explorer-studio.genlayer.com/tx/0xa9e571621f66f6321a2526f73c94f4c60ba6f8a13e7f100e04afb683a3b6f965) |

## Tally asks again, for tally-v2.json (adds ticket booking)

2026-12-14 18:06 UTC. request 0xbc0914e6d97443af84d461563b0248076d9fb8f7539faeaf9b258db5c7405d90 in block 71748702

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| validationRequest(0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc, 2626, data:…, 0xbc0914e6d97443af84d461563b0248076d9fb8f7539faeaf9b258db5c7405d… (block 71748702) |  | [0xb24786df…](https://sepolia.basescan.org/tx/0xb24786df47b2f4ba9b0ed1c232e60b05ce04260ff3c32e3dac9adec7822d07c8) |

## CardCheck checks Tally v2

2026-12-14 18:06 UTC. 85/100: 3 of 3 endpoints answer; the live skills and tools deliver part of what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0xbc0914e6d97443af84d461563b0248076d9fb8f7539faeaf9b258db5c, 71748702)` | ACCEPTED / SUCCESS | order #4 CHECK: 85/100, 3 of 3 endpoints answer; the live skills and tools deliver part of what the file advertises | [0x1ed1f0dc…](https://explorer-studio.genlayer.com/tx/0x1ed1f0dc60d606bef5769743e10cdbae7c7b1abc47b41c537e96282974a57df1) |

## Relayer writes the recheck and the new score

2026-12-14 18:07 UTC. `{"relayed":2,"status":{"tally":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797271621},"concierge":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797271018},"polyglot":{"response":70,"tag":"cardcheck-v1","lastUpdate":1797271019},"tally-v2":{"response":85,"tag":"cardcheck-v1","lastUpdate":1797271622}},"summary":{"tally":{"count":2,"average":42},"concierge":{"count":1,"average":0},"polyglot":{"count":1,"average":70}}}`

Base Sepolia:

| Call | Both chains | Transaction |
|---|---|---|
| applyOrder(3) RECHECK agent 2626 -> 0 | same sha256 `0xa426cf8d98…` | [0xb302b9c5…](https://sepolia.basescan.org/tx/0xb302b9c54439eec899df1b22a5441dbc241cff15a4e9fccd0074c1f11a773198) |
| applyOrder(4) CHECK agent 2626 -> 85 | same sha256 `0x6ccdabfd8d…` | [0xa0357080…](https://sepolia.basescan.org/tx/0xa035708086912d9e95ff91998b54f981e4e5c48af4dcc8e3a12b37d05f53e38c) |

## The Validation Registry after the run

| Request | Response | Tag |
|---|---|---|
| tally | 0 | cardcheck-v1 |
| concierge | 0 | cardcheck-v1 |
| polyglot | 70 | cardcheck-v1 |
| tally-v2 | 85 | cardcheck-v1 |

| Agent | getSummary(agent, [CardCheckValidator], cardcheck-v1) |
|---|---|
| tally #2626 | count 2, average 42 |
| concierge #2627 | count 1, average 0 |
| polyglot #2628 | count 1, average 70 |

Read 2026-12-14 18:07 UTC.
