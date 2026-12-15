# Live run

Run by `scripts/demo.mjs` with throwaway accounts on two test networks: GenLayer Studio and Base Sepolia.
**owner** owns the three demo agents and asks for validation; **scout** calls CardCheck; **attestor1** and **attestor2** read each
order on GenLayer and sign its sha256; **attestor3** is the watcher that vetoes forged orders; **relayer** only sends
signed orders and settles them (gas, no say). In this demo one person holds all three attestor keys; the contract
enforces the threshold whoever holds them.

- CardCheck (GenLayer Studio): [`0x9a42059F4e259E05c603cF25bF216EbC69dB8df2`](https://explorer-studio.genlayer.com/address/0x9a42059F4e259E05c603cF25bF216EbC69dB8df2). Check its code: `node scripts/verify-code.mjs 0x9a42059F4e259E05c603cF25bF216EbC69dB8df2`.
- CardCheckValidator (Base Sepolia): [`0x544da507be6114d788ecab492ca6c4e3d13a5973`](https://sepolia.basescan.org/address/0x544da507be6114d788ecab492ca6c4e3d13a5973): 2 of 3 attestors (`0x99c95a9302d7B2574138c20e18056f16724306b0`, `0x2ec65bFFcc3157dF1FF3176cb72e30C389e8BEA2`, `0x787c9AC6809462aE8cDf9A06ba250100Ab2B42Eb`) must sign; an order waits 30 minutes, when any one attestor can veto it.
- ERC-8004 Identity Registry: [`0x8004AA63c570c570eBF15376c0dB199918BFe9Fb`](https://sepolia.basescan.org/address/0x8004AA63c570c570eBF15376c0dB199918BFe9Fb); Validation Registry: [`0x8004C269D0A5647E51E121FeB226200ECE932d55`](https://sepolia.basescan.org/address/0x8004C269D0A5647E51E121FeB226200ECE932d55).
- Demo agents: tally #2626, concierge #2627, polyglot #2628, files on [cardcheck-agents-bars26.vercel.app](https://cardcheck-agents-bars26.vercel.app).

The run comes from [`demo-run.json`](demo-run.json).

## Tally points its ERC-8004 identity at tally.json

2026-12-15 12:11 UTC. agent 2626 -> https://cardcheck-agents-bars26.vercel.app/agents/tally.json

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| setAgentUri(2626, https://cardcheck-agents-bars26.vercel.app/agents/tally.json) |  | [0x205fc975…](https://sepolia.basescan.org/tx/0x205fc97517693980adeae08ffe650c0773d026fab0b9a1ed3380e5b8f3972fb4) |

## Lumen Garden Concierge points at garden-concierge.json

2026-12-15 12:11 UTC. already https://cardcheck-agents-bars26.vercel.app/agents/garden-concierge.json

## Polyglot points at polyglot.json

2026-12-15 12:11 UTC. already https://cardcheck-agents-bars26.vercel.app/agents/polyglot.json

## Tally asks CardCheck for validation

2026-12-15 12:11 UTC. request 0x3684cec9b350100bfb68b725d3f468921f7b6c45be92943d75b3deef528143ca in block 72074197

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0x544da507be6114d788ecab492ca6c4e3d13a5973, 2626, data:…, 0x3684cec9b350100bfb68b725d3f468921f7b6c45be92943d75b3deef528143… (block 72074197) |  | [0x1ca39069…](https://sepolia.basescan.org/tx/0x1ca39069e31440a0fd6ce7f6faa6900d4fdac2a412874b54b359a3761d46373b) |

## Concierge asks CardCheck for validation

2026-12-15 12:11 UTC. request 0xef01b8654005e15f3f578f2a8e972f117d92ffea8a41dbae812c889472268850 in block 72074206

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0x544da507be6114d788ecab492ca6c4e3d13a5973, 2627, data:…, 0xef01b8654005e15f3f578f2a8e972f117d92ffea8a41dbae812c8894722688… (block 72074206) |  | [0x76dad0f3…](https://sepolia.basescan.org/tx/0x76dad0f3e6f2921ef70f08fd69cf99b59fc280798cbe6096ff7a3822691f3ece) |

## Polyglot asks CardCheck for validation

2026-12-15 12:11 UTC. request 0x6e54eed2d343f7a28562788cff8d3804381c5d15cf6a1b05f8aec37e13c5a60b in block 72074214

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0x544da507be6114d788ecab492ca6c4e3d13a5973, 2628, data:…, 0x6e54eed2d343f7a28562788cff8d3804381c5d15cf6a1b05f8aec37e13c5a6… (block 72074214) |  | [0x11168932…](https://sepolia.basescan.org/tx/0x1116893212a71d63bd0bb543f237cc0a71f16b38f2b8da26a09e79352cbd0d09) |

## CardCheck checks Tally (honest: same domain, live A2A + MCP)

2026-12-15 12:12 UTC. 100/100: 3 of 3 endpoints answer; the live skills and tools deliver what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0x3684cec9b350100bfb68b725d3f468921f7b6c45be92943d75b3deef5, 72074197)` | ACCEPTED / SUCCESS | order #0 CHECK: 100/100, 3 of 3 endpoints answer; the live skills and tools deliver what the file advertises | [0x7d78ab82…](https://explorer-studio.genlayer.com/tx/0x7d78ab82712fb40e3e23ec3eac97a6fa4859ab456845c5db22c7dbc50b74076d) |

## CardCheck checks the Concierge (borrows Lumen Garden's domain)

2026-12-15 12:12 UTC. 0/100: an endpoint is on a domain that does not claim the agent: lumen-garden-bars26.vercel.app has no /.well-known/agent-registration.json naming it

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0xef01b8654005e15f3f578f2a8e972f117d92ffea8a41dbae812c88947, 72074206)` | ACCEPTED / SUCCESS | order #1 CHECK: 0/100, an endpoint is on a domain that does not claim the agent: lumen-garden-bars26.vercel.app has no /.well-known/agent-registration.json naming it | [0x4c3b975e…](https://explorer-studio.genlayer.com/tx/0x4c3b975e52d522c54b924a50305fd90d0e3189b59510ab3c6f14669450f75f42) |

## CardCheck checks Polyglot (promises translation, serves echo)

2026-12-15 12:12 UTC. 70/100: 1 of 1 endpoints answer; the live skills and tools do not deliver what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0x6e54eed2d343f7a28562788cff8d3804381c5d15cf6a1b05f8aec37e1, 72074214)` | ACCEPTED / SUCCESS | order #2 CHECK: 70/100, 1 of 1 endpoints answer; the live skills and tools do not deliver what the file advertises | [0x4adeabfd…](https://explorer-studio.genlayer.com/tx/0x4adeabfd8cf0b741f234bf2ed74ec2208bfcb98dbb03ac9672c2d0ddce2f137f) |

## Attestors 1 and 2 read the three orders from GenLayer, sign them, and queue them on Base

2026-12-15 12:12 UTC. order 0 queued (100), same hash: true; order 1 queued (0), same hash: true; order 2 queued (70), same hash: true

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(0) CHECK agent 2626 -> 100, signed by attestors 1 + 2 | same sha256 as GenLayer `0x6127ea607a…`; ready 12:42 UTC | [0x09cb8a3f…](https://sepolia.basescan.org/tx/0x09cb8a3fb013dd74a1fceb10070ffaecc899f01fe7ac560b9a7de4f0d713fbbc) |
| queue(1) CHECK agent 2627 -> 0, signed by attestors 1 + 2 | same sha256 as GenLayer `0x69a0487667…`; ready 12:42 UTC | [0x6ce09d64…](https://sepolia.basescan.org/tx/0x6ce09d6421fc3322cc56c59e0744f1e5d963408303fea1c63e72868ef135dcba) |
| queue(2) CHECK agent 2628 -> 70, signed by attestors 1 + 2 | same sha256 as GenLayer `0x07c84316cc…`; ready 12:42 UTC | [0x82df5ec3…](https://sepolia.basescan.org/tx/0x82df5ec39ed3776f66aacff46571fa9abca859d3dd93664844205807c228195a) |

## Forgery 1: one key alone queues another score for Tally (the v1 review's case)

2026-12-15 12:12 UTC. reverted on chain: NotEnoughSignatures(1, 2); nextSeq still 3

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(3) Tally -> 95 with one signature (attestor 1) | **reverted**: NotEnoughSignatures(1, 2) | [0xd88b83cf…](https://sepolia.basescan.org/tx/0xd88b83cfdece98ed602aed2ceddc2cd0bee962613706b3f115a33ba4bb75d539) |

## Forgery 2: attestors 1 and 2, compromised, queue that score for Tally

2026-12-15 12:12 UTC. order 3 queued with score 95: CardCheck never recorded it; ready at 2026-12-15T12:42:52.000Z

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(3) Tally -> 95 signed by attestors 1 + 2 (compromised) | forged sha256 `0xc989e41065…` (GenLayer has no such order); queued; ready 12:42 UTC | [0xfd78f2f2…](https://sepolia.basescan.org/tx/0xfd78f2f297ad19205977604b40887c12d39b4c258cea299b072a07d7b57e7897) |

## The watcher (attestor 3) compares with GenLayer and vetoes it

2026-12-15 12:12 UTC. order 3: vetoed (CardCheck has no order 3); the Validation Registry never saw 95

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| veto(3) by attestor 3: CardCheck has no order 3 |  | [0xf15da04f…](https://sepolia.basescan.org/tx/0xf15da04f505fbf2322fc76590af68b5cbdffeac256f5eb1d20a406d93550878d) |

## After the delay the three genuine orders are settled into the Validation Registry

2026-12-15 12:43 UTC. `{"settled":["0: applied","1: applied","2: applied"],"status":{"tally":{"response":100,"tag":"cardcheck-v1","lastUpdate":1797338576},"concierge":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797338578},"polyglot":{"response":70,"tag":"cardcheck-v1","lastUpdate":1797338580}},"summary":{"tally":{"count":1,"average":100},"concierge":{"count":1,"average":0},"polyglot":{"count":1,"average":70}}}`

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| settle(0) CHECK agent 2626 -> 100 | applied | [0x14caaa2a…](https://sepolia.basescan.org/tx/0x14caaa2a5aa3f2f6279b436a6917dd1effc0dc4da6b4212f700daa338c5a1ce5) |
| settle(1) CHECK agent 2627 -> 0 | applied | [0xbc3e61f6…](https://sepolia.basescan.org/tx/0xbc3e61f6d80b0fa776d23e89eefa79b965b49401da087ad289da037ef35e35d4) |
| settle(2) CHECK agent 2628 -> 70 | applied | [0xdd005526…](https://sepolia.basescan.org/tx/0xdd005526c503bb3e86fe01c3abc215c27ec7c6a05f0d423f04971ed1df5e6ead) |

## Tally swaps its registration file for tally-v2.json

2026-12-15 12:43 UTC. agent 2626 -> https://cardcheck-agents-bars26.vercel.app/agents/tally-v2.json

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| setAgentUri(2626, https://cardcheck-agents-bars26.vercel.app/agents/tally-v2.json) |  | [0x3eca4570…](https://sepolia.basescan.org/tx/0x3eca45706d21cae2af68baf37e28e583ad0435c65443540dc0005bc69035c9cf) |

## Recheck of Tally's first request: the file is no longer its own

2026-12-15 12:43 UTC. 0/100: the request names a file that is no longer the agent's registration file (tokenURI)

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `recheck("0x3684cec9b350100bfb68b725d3f468921f7b6c45be92943d75b3deef5)` | ACCEPTED / SUCCESS | order #3 RECHECK: 0/100, the request names a file that is no longer the agent's registration file (tokenURI) | [0xc15af28a…](https://explorer-studio.genlayer.com/tx/0xc15af28a2e0996e30af0ff900d7f7bcfed0cfe3f83d81b62f436487c3fa4fe42) |

## Tally asks again, for tally-v2.json (adds ticket booking)

2026-12-15 12:43 UTC. request 0x8e8a86ad5e82d13d9bb923ef13b92fb969e881e2ba9cb6d7e5abba33fc407748 in block 72083659

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0x544da507be6114d788ecab492ca6c4e3d13a5973, 2626, data:…, 0x8e8a86ad5e82d13d9bb923ef13b92fb969e881e2ba9cb6d7e5abba33fc4077… (block 72083659) |  | [0xf5e8365f…](https://sepolia.basescan.org/tx/0xf5e8365f760bcc560136e87f2d5ac15297922980bbe53dad954fdef1505a1fef) |

## CardCheck checks Tally v2

2026-12-15 12:43 UTC. 85/100: 3 of 3 endpoints answer; the live skills and tools deliver part of what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0x8e8a86ad5e82d13d9bb923ef13b92fb969e881e2ba9cb6d7e5abba33f, 72083659)` | ACCEPTED / SUCCESS | order #4 CHECK: 85/100, 3 of 3 endpoints answer; the live skills and tools deliver part of what the file advertises | [0x8a19884d…](https://explorer-studio.genlayer.com/tx/0x8a19884d12eaeaf1e1a159c84ae9639c4c33eade0ae2d6caf76327e2a9432188) |

## The vetoed number is queued again with CardCheck's recheck; the new order is queued

2026-12-15 12:43 UTC. order 3 queued (0), same hash: true; order 4 queued (85), same hash: true

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(3) RECHECK agent 2626 -> 0, signed by attestors 1 + 2 | same sha256 as GenLayer `0xd1f0b50669…`; ready 13:13 UTC | [0x07e05e9b…](https://sepolia.basescan.org/tx/0x07e05e9be15c0655031c86d0baddd68475fa19da1a6a8da2e660d69a928a802b) |
| queue(4) CHECK agent 2626 -> 85, signed by attestors 1 + 2 | same sha256 as GenLayer `0xa09405cade…`; ready 13:13 UTC | [0x619f97f0…](https://sepolia.basescan.org/tx/0x619f97f09375ddb83656325db0a1327b5f6a130ae63121bfd777c594b4256ecf) |

## After the delay the recheck and the new score are settled

2026-12-15 13:13 UTC. `{"settled":["3: applied","4: applied"],"status":{"tally":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797340432},"concierge":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797338578},"polyglot":{"response":70,"tag":"cardcheck-v1","lastUpdate":1797338580},"tally-v2":{"response":85,"tag":"cardcheck-v1","lastUpdate":1797340433}},"summary":{"tally":{"count":2,"average":42},"concierge":{"count":1,"average":0},"polyglot":{"count":1,"average":70}}}`

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| settle(3) RECHECK agent 2626 -> 0 | applied | [0xb95e199d…](https://sepolia.basescan.org/tx/0xb95e199d4b3cd9b186a4b7a0bd1940b3e8243fad1930af3bac684b0048ab0312) |
| settle(4) CHECK agent 2626 -> 85 | applied | [0xff8f6911…](https://sepolia.basescan.org/tx/0xff8f691116d8ec30168f3f4a13288f8e9af0be889617f8943c50a768c1986b08) |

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

Read 2026-12-15 13:13 UTC.
