# Live run

Run by `scripts/demo.mjs` with throwaway accounts on two test networks: GenLayer Studio and Base Sepolia.
**owner** owns the three demo agents and asks for validation; **scout** calls CardCheck; **attestor1** and **attestor2** read each
order on GenLayer and sign its sha256; **attestor3** confirms what GenLayer recorded and vetoes the rest; **relayer** only sends
signed orders and settles them (gas, no say). In this demo one person holds all three attestor keys; the contract
enforces the numbers whoever holds them.

- CardCheck (GenLayer Studio): [`0x2a2BF618C4CaAe2a0479D5d85710a23aF68025Ca`](https://explorer-studio.genlayer.com/address/0x2a2BF618C4CaAe2a0479D5d85710a23aF68025Ca). Check its code: `node scripts/verify-code.mjs 0x2a2BF618C4CaAe2a0479D5d85710a23aF68025Ca`.
- CardCheckValidator (Base Sepolia): [`0xcbb285f8f8d5d36f45dba282f8029ea8097ce216`](https://sepolia.basescan.org/address/0xcbb285f8f8d5d36f45dba282f8029ea8097ce216): 2 of 3 attestors (`0x99c95a9302d7B2574138c20e18056f16724306b0`, `0x2ec65bFFcc3157dF1FF3176cb72e30C389e8BEA2`, `0x787c9AC6809462aE8cDf9A06ba250100Ab2B42Eb`) must sign; an order waits 30 minutes and settles only with the confirmation of an attestor that did not queue it; any one attestor can veto it until then.
- ERC-8004 Identity Registry: [`0x8004AA63c570c570eBF15376c0dB199918BFe9Fb`](https://sepolia.basescan.org/address/0x8004AA63c570c570eBF15376c0dB199918BFe9Fb); Validation Registry: [`0x8004C269D0A5647E51E121FeB226200ECE932d55`](https://sepolia.basescan.org/address/0x8004C269D0A5647E51E121FeB226200ECE932d55).
- Demo agents: tally #2626, concierge #2627, polyglot #2628, files on [cardcheck-agents-bars26.vercel.app](https://cardcheck-agents-bars26.vercel.app).

The run comes from [`demo-run.json`](demo-run.json). The computer slept while the script waited for settle(3)'s receipt and the script stopped on a timeout. The transaction had succeeded; the script was started again and settled order 4. The settle(3) row was added to the record from the chain.

## Tally points its ERC-8004 identity at tally.json

2026-12-19 13:31 UTC. agent 2626 -> https://cardcheck-agents-bars26.vercel.app/agents/tally.json

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| setAgentUri(2626, https://cardcheck-agents-bars26.vercel.app/agents/tally.json) |  | [0xb8c2230e…](https://sepolia.basescan.org/tx/0xb8c2230e20410ea1052441932f4ba9d23f449ce49f5bc7ab650ce15be144f7dd) |

## Lumen Garden Concierge points at garden-concierge.json

2026-12-19 13:31 UTC. already https://cardcheck-agents-bars26.vercel.app/agents/garden-concierge.json

## Polyglot points at polyglot.json

2026-12-19 13:31 UTC. already https://cardcheck-agents-bars26.vercel.app/agents/polyglot.json

## Tally asks CardCheck for validation

2026-12-19 13:31 UTC. request 0xbcb8ebe780b1a6a1401da8b4953e6d01d9efb98d6233a39e483b8040213aa6f6 in block 73826072

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0xcbb285f8f8d5d36f45dba282f8029ea8097ce216, 2626, data:…, 0xbcb8ebe780b1a6a1401da8b4953e6d01d9efb98d6233a39e483b8040213aa6… (block 73826072) |  | [0x452131f5…](https://sepolia.basescan.org/tx/0x452131f5f974ea2a469da9d0706ae3014692ff94ad254c1708378c015b7de9c6) |

## Concierge asks CardCheck for validation

2026-12-19 13:31 UTC. request 0x9b85a8b8db3647f0b6eed4a89cc451931a703a2d44b0f349a91ca73908c64753 in block 73826078

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0xcbb285f8f8d5d36f45dba282f8029ea8097ce216, 2627, data:…, 0x9b85a8b8db3647f0b6eed4a89cc451931a703a2d44b0f349a91ca73908c647… (block 73826078) |  | [0xe11a7733…](https://sepolia.basescan.org/tx/0xe11a7733d16d94ada0a14ee879217ddf91205da2964160f721c07db54dba79b5) |

## Polyglot asks CardCheck for validation

2026-12-19 13:31 UTC. request 0xe34efa78870adfec0e43612f2cf0aab48603556d9709862b0e0fc968c9e9f135 in block 73826083

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0xcbb285f8f8d5d36f45dba282f8029ea8097ce216, 2628, data:…, 0xe34efa78870adfec0e43612f2cf0aab48603556d9709862b0e0fc968c9e9f1… (block 73826083) |  | [0xc557a647…](https://sepolia.basescan.org/tx/0xc557a6479bbd904c9497dabd481acbd235d30b7ab27d89bc62f25984c724ef2e) |

## CardCheck checks Tally (honest: same domain, live A2A + MCP)

2026-12-19 13:31 UTC. 100/100: 3 of 3 endpoints answer; the live skills and tools deliver what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0xbcb8ebe780b1a6a1401da8b4953e6d01d9efb98d6233a39e483b80402, 73826072)` | ACCEPTED / SUCCESS | order #0 CHECK: 100/100, 3 of 3 endpoints answer; the live skills and tools deliver what the file advertises | [0x1bb387dc…](https://explorer-studio.genlayer.com/tx/0x1bb387dcd72d19652cf1c9ae6fff3774d3dfa08885f608ce26d3fede53f25905) |

## CardCheck checks the Concierge (borrows Lumen Garden's domain)

2026-12-19 13:31 UTC. 0/100: an endpoint is on a domain that does not claim the agent: lumen-garden-bars26.vercel.app has no /.well-known/agent-registration.json naming it

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0x9b85a8b8db3647f0b6eed4a89cc451931a703a2d44b0f349a91ca7390, 73826078)` | ACCEPTED / SUCCESS | order #1 CHECK: 0/100, an endpoint is on a domain that does not claim the agent: lumen-garden-bars26.vercel.app has no /.well-known/agent-registration.json naming it | [0xfa464559…](https://explorer-studio.genlayer.com/tx/0xfa46455921899acf7a03d06f1b0229590e430a59015017207aa0456560840491) |

## CardCheck checks Polyglot (promises translation, serves echo)

2026-12-19 13:32 UTC. 70/100: 1 of 1 endpoints answer; the live skills and tools do not deliver what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0xe34efa78870adfec0e43612f2cf0aab48603556d9709862b0e0fc968c, 73826083)` | ACCEPTED / SUCCESS | order #2 CHECK: 70/100, 1 of 1 endpoints answer; the live skills and tools do not deliver what the file advertises | [0x79926c5b…](https://explorer-studio.genlayer.com/tx/0x79926c5b43c9603c2f04212946d8d36f89501d698250bcb45bf5f4d8a295de74) |

## Attestors 1 and 2 read the three orders from GenLayer, sign them, and queue them on Base

2026-12-19 13:32 UTC. order 0 queued (100), same hash: true; order 1 queued (0), same hash: true; order 2 queued (70), same hash: true

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(0) CHECK agent 2626 -> 100, signed by attestors 1 + 2 | same sha256 as GenLayer `0x89f921f26f…`; ready 14:02 UTC | [0x37f7fa8e…](https://sepolia.basescan.org/tx/0x37f7fa8e596490871b7f175335537fc0f7f298944e76ab325115a7377eb82da9) |
| queue(1) CHECK agent 2627 -> 0, signed by attestors 1 + 2 | same sha256 as GenLayer `0xa814cb8796…`; ready 14:02 UTC | [0xd0fdbd78…](https://sepolia.basescan.org/tx/0xd0fdbd78a5907d2ca536595192c282414d90b3ebfcaf5cfa6a086e767ab23f98) |
| queue(2) CHECK agent 2628 -> 70, signed by attestors 1 + 2 | same sha256 as GenLayer `0x23e6f88c26…`; ready 14:02 UTC | [0x848f055e…](https://sepolia.basescan.org/tx/0x848f055ef2b521c8dc4dfd2afd949ab729a08baef4e0ebd81c91856b7488764c) |

## Forgery 1: one key alone queues another score for Tally (the v1 review's case)

2026-12-19 13:32 UTC. reverted on chain: NotEnoughSignatures(1, 2); nextSeq still 3

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(3) Tally -> 95 with one signature (attestor 1) | **reverted**: NotEnoughSignatures(1, 2) | [0x63fd11ea…](https://sepolia.basescan.org/tx/0x63fd11ea0ec3168ef0148700954094ccdd828e0b74eefa4282f5e082d0d98006) |

## Forgery 2: attestors 1 and 2, compromised, queue that score for Tally as a later order

2026-12-19 13:32 UTC. order 3 queued with score 95: CardCheck never recorded it; ready at 2026-12-19T14:02:17.000Z

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(3) Tally -> 95 signed by attestors 1 + 2 (compromised) | forged sha256 `0x58829658d9…` (GenLayer has no such order); queued; ready 14:02 UTC | [0xad0f8c13…](https://sepolia.basescan.org/tx/0xad0f8c13c3290bb73b0a5bc16f7ffb41e92188d5e8172d722695a0efda74d399) |

## After the delay attestor 3 confirms the three genuine orders and they are settled into the Validation Registry

2026-12-19 14:02 UTC. `{"settled":["0: applied","1: applied","2: applied"],"status":{"tally":{"response":100,"tag":"cardcheck-v1","lastUpdate":1797688944},"concierge":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797688947},"polyglot":{"response":70,"tag":"cardcheck-v1","lastUpdate":1797688949}},"summary":{"tally":{"count":1,"average":100},"concierge":{"count":1,"average":0},"polyglot":{"count":1,"average":70}}}`

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| settle(0) CHECK agent 2626 -> 100 | applied | [0xa7a96ea5…](https://sepolia.basescan.org/tx/0xa7a96ea5268cbd3c762f35a0c98173f8d6a3f3d7614e0ab8df5e482a9266472b) |
| settle(1) CHECK agent 2627 -> 0 | applied | [0xd15e56e5…](https://sepolia.basescan.org/tx/0xd15e56e585d73e801cd4b3aca1b1b768f6bb3dc509bd4ad678dd6573ca6c4621) |
| settle(2) CHECK agent 2628 -> 70 | applied | [0x4fbbb0e5…](https://sepolia.basescan.org/tx/0x4fbbb0e51ec2c23ade0fa19121b54c2319bf4559c39e67c211aa21f854722861) |

## The forged later score is past its delay too, with attestor 3 silent: settling it is refused (the v1.1 review's case)

2026-12-19 14:02 UTC. 15 s after its delay the forged 95 still cannot settle; the registry holds 100, the score GenLayer recorded

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| settle(3) Tally -> 95, no confirmation | **reverted**: BadSignature() | [0x98b7d7a6…](https://sepolia.basescan.org/tx/0x98b7d7a6e723cd5a5652a43e8ec8deb8192182c4984ea579cd6c49266041aa79) |
| settle(3) Tally -> 95, attestor 1 confirming what it queued | **reverted**: ConfirmerSignedTheQueue(0x99c95a9302d7B2574138c20e18056f16724306b0) | [0x80d1e2d0…](https://sepolia.basescan.org/tx/0x80d1e2d0049eaf1eab3053c230d60b3db9da473b2ebb6c675ad872b2998b5440) |

## Attestor 3 comes back late, compares with GenLayer and vetoes it

2026-12-19 14:02 UTC. order 3: vetoed (CardCheck has no order 3); the Validation Registry never saw 95

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| veto(3) by attestor 3: CardCheck has no order 3 |  | [0x8d14e5e9…](https://sepolia.basescan.org/tx/0x8d14e5e9a2d48e4647e190524055a22310d92c533e0ab02bc0147b38cc8bf3b9) |

## Tally swaps its registration file for tally-v2.json

2026-12-19 14:02 UTC. agent 2626 -> https://cardcheck-agents-bars26.vercel.app/agents/tally-v2.json

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| setAgentUri(2626, https://cardcheck-agents-bars26.vercel.app/agents/tally-v2.json) |  | [0x1cb3ef8f…](https://sepolia.basescan.org/tx/0x1cb3ef8f2dde17cf03f6e1c592a415f3b0011b191c9250f1eba804373b7655d6) |

## Recheck of Tally's first request: the file is no longer its own

2026-12-19 14:02 UTC. 0/100: the request names a file that is no longer the agent's registration file (tokenURI)

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `recheck("0xbcb8ebe780b1a6a1401da8b4953e6d01d9efb98d6233a39e483b80402)` | ACCEPTED / SUCCESS | order #3 RECHECK: 0/100, the request names a file that is no longer the agent's registration file (tokenURI) | [0x7b665c40…](https://explorer-studio.genlayer.com/tx/0x7b665c400d012be027d5083242a117b7d757d586857143a3bd25b6dd22c16c2d) |

## Tally asks again, for tally-v2.json (adds ticket booking)

2026-12-19 14:02 UTC. request 0xef531b494e39cb6cc17ed30fe21c727bf91a7865a2c1bbf1197e90dc8d2c9453 in block 73835513

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| validationRequest(0xcbb285f8f8d5d36f45dba282f8029ea8097ce216, 2626, data:…, 0xef531b494e39cb6cc17ed30fe21c727bf91a7865a2c1bbf1197e90dc8d2c94… (block 73835513) |  | [0x9ed73c2e…](https://sepolia.basescan.org/tx/0x9ed73c2e420f641ab18e1e6fd0769e6b7166d71806b2eaa33b774dcbd840e4a8) |

## CardCheck checks Tally v2

2026-12-19 14:03 UTC. 85/100: 3 of 3 endpoints answer; the live skills and tools deliver part of what the file advertises

GenLayer Studio:

| Who | Call | Status | Result | Transaction |
|---|---|---|---|---|
| scout | `check("0xef531b494e39cb6cc17ed30fe21c727bf91a7865a2c1bbf1197e90dc8, 73835513)` | ACCEPTED / SUCCESS | order #4 CHECK: 85/100, 3 of 3 endpoints answer; the live skills and tools deliver part of what the file advertises | [0x1db797c0…](https://explorer-studio.genlayer.com/tx/0x1db797c06c85a13529636d1eb2129f8d4ce24d359b2f31f8a14373be500c941a) |

## The vetoed number is queued again with CardCheck's recheck; the new order is queued

2026-12-19 14:03 UTC. order 3 queued (0), same hash: true; order 4 queued (85), same hash: true

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| queue(3) RECHECK agent 2626 -> 0, signed by attestors 1 + 2 | same sha256 as GenLayer `0x56fba4992b…`; ready 14:33 UTC | [0x43e90042…](https://sepolia.basescan.org/tx/0x43e9004279bc3a946cd491651a40c574d3d089aea7d12a7b23545da5951ca15d) |
| queue(4) CHECK agent 2626 -> 85, signed by attestors 1 + 2 | same sha256 as GenLayer `0x397bc3205d…`; ready 14:33 UTC | [0x6558d0a5…](https://sepolia.basescan.org/tx/0x6558d0a5d4132fe4d18e6a72983458c5c872b8f41c36e714c267ce77f7b6a8c5) |

## After the delay attestor 3 confirms the recheck and the new score and they are settled

2026-12-19 15:43 UTC. `{"settled":["4: applied"],"status":{"tally":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797692939},"concierge":{"response":0,"tag":"cardcheck-v1","lastUpdate":1797688947},"polyglot":{"response":70,"tag":"cardcheck-v1","lastUpdate":1797688949},"tally-v2":{"response":85,"tag":"cardcheck-v1","lastUpdate":1797694986}},"summary":{"tally":{"count":2,"average":42},"concierge":{"count":1,"average":0},"polyglot":{"count":1,"average":70}}}`

Base Sepolia:

| Call | Result | Transaction |
|---|---|---|
| settle(3) RECHECK agent 2626 -> 0 | applied | [0x0b2fecec…](https://sepolia.basescan.org/tx/0x0b2fececb305ac7eb093375d84cb06f706b2fcbfded80d16b66e8802f73e382b) |
| settle(4) CHECK agent 2626 -> 85 | applied | [0xd8753a5f…](https://sepolia.basescan.org/tx/0xd8753a5f5ee11ae46a3eee8ab6ed077f94017f4364a65866410b1cd8927c3976) |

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

Read 2026-12-19 15:43 UTC.
