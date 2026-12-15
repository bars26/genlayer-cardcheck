# CardCheck

**An ERC-8004 validator on Base, run by GenLayer. Validators read an agent's registration file, check that every
endpoint's domain claims the agent, open its A2A card and MCP server, and agree on a score from 0 to 100 that lands in
ERC-8004's Validation Registry.**

Site: [cardcheck-bars26.vercel.app](https://cardcheck-bars26.vercel.app) ·
Live run: [docs/REPRODUCTION.md](docs/REPRODUCTION.md) ·
Demo agents: [cardcheck-agents-bars26.vercel.app](https://cardcheck-agents-bars26.vercel.app) ·
Video: [youtu.be/XBiMHSkpofc](https://youtu.be/XBiMHSkpofc)

ERC-8004 gives every agent an identity (an ERC-721 in the Identity Registry) whose URI points at a registration file:
a name, a description, and endpoints such as a website, an A2A agent card and an MCP server. Anyone can write anything
in that file: a well-known name, somebody else's website, skills the agent does not have. The EIP says so itself: the
registry cannot guarantee that advertised capabilities are functional. Its answer is the Validation Registry, where an
agent's owner asks a named validator to check the agent and the validator posts a score from 0 to 100.

A validator that has to open web pages and judge whether a tool list matches a description cannot be a Solidity
contract. CardCheck is that validator, as a GenLayer Intelligent Contract with a small contract on Base to post its
answers:

| Where | Contract | Job |
|---|---|---|
| GenLayer | [`CardCheck`](contracts/card_check.py) | Reads the request from Base, then the file, the domains and the endpoints; validators agree on the whole reading; records a result and an order |
| Base | [`CardCheckValidator`](evm/src/CardCheckValidator.sol) | The `validatorAddress` agents name. Applies CardCheck's orders in sequence, each once, by calling the Validation Registry's `validationResponse` |
| Base | ERC-8004 [Identity](https://sepolia.basescan.org/address/0x8004AA63c570c570eBF15376c0dB199918BFe9Fb) and [Validation](https://sepolia.basescan.org/address/0x8004C269D0A5647E51E121FeB226200ECE932d55) Registries | The standard's own deployments on Base Sepolia, unchanged |

## The flow

1. **The owner asks.** The agent's owner calls `validationRequest(CardCheckValidator, agentId, requestURI, requestHash)`
   in the Validation Registry. The request is a small JSON (`cardcheck-request-v1`) naming the agent and its
   registration file and committing to the file's keccak-256; `requestHash` is the keccak-256 of the request, and the
   request itself travels as a `data:` URI, so nothing needs hosting.
2. **Anyone triggers the check.** `check(requestHash, block)` on CardCheck. Each validator reads the
   `ValidationRequest` event from Base Sepolia itself (`eth_getLogs` on that one block, filtered by CardCheckValidator
   and the hash), hashes the request it carries, reads the agent's current `tokenURI`, fetches the file and hashes it.
3. **Domains first.** Every endpoint's host must either be the host that serves the registration file, or publish
   `/.well-known/agent-registration.json` naming this agent in this registry (the EIP's own endpoint domain check). One
   endpoint on a domain that does not claim the agent scores 0, and no endpoint is read.
4. **Then the endpoints.** MCP: `tools/list` over Streamable HTTP (JSON or SSE answers). A2A: the agent card's skills.
   Web: any 2xx or 3xx. At most four endpoints.
5. **Then the comparison.** If an A2A card or MCP server answered, a model compares the file's name, description and
   declared skills with the live skills and tools: `SUPPORTED`, `PARTLY`, `NOT_SUPPORTED` or `UNCLEAR`.
6. **Back to Base.** CardCheck records the result and an order. Two of three attestors read the order on GenLayer, sign
   its sha256 and queue it on CardCheckValidator; after 30 minutes without a veto anyone settles it, and
   CardCheckValidator calls `validationResponse(requestHash, score, responseURI, responseHash, "cardcheck-v1")`. The
   response is the whole reading as a `data:` URI; `responseHash` is its keccak-256. See
   [From GenLayer to Base](#from-genlayer-to-base).

`recheck(requestHash)` reads the agent again, at most every 10 minutes, and records a new order only when the result
changed: an agent that swaps its file or loses an endpoint loses its score in the registry.

## The score

| Points | When |
|---|---|
| **0** | the request does not hash to `requestHash` or is not a `cardcheck-request-v1` for this agent; the agent's `tokenURI` is no longer the requested file; the file's keccak-256 changed; it is not an ERC-8004 registration file or does not register this agent; it has no https web, A2A or MCP endpoint; or an endpoint's domain does not claim the agent |
| **40** | everything above checks out |
| **+ up to 30** | the share of endpoints that answer |
| **+ 30 / 15 / 0** | the live skills and tools deliver what the file advertises: `SUPPORTED` / `PARTLY` / `NOT_SUPPORTED` or `UNCLEAR` (an agent with no A2A or MCP endpoint gets 0 here: there is nothing to compare) |

Everything about the score is plain code except the one-word comparison. Validators must agree on the entire reading,
not only the number: every domain and how it was verified, every endpoint, the exact tool and skill lists, and the
answer. A validator that sees one more tool than the leader disagrees.

## What it does not do

- It tests what an agent advertises against what it serves at the moment of the check. It does not prove that the
  agent is safe, honest with its users, or that its tools give right answers for every input.
- It reads https and `ipfs://` files (through one public gateway) and https endpoints; ENS, DID, email and wallet
  entries in the file are kept out of the score.
- It does not prove GenLayer's state to Base: attestors carry the result (next section).

## From GenLayer to Base

Each result is an order with a sequence number. Its canonical text is
`seq|requestHash|response|keccak(responseURI)|responseHash|tag`, and CardCheck stores its sha256. Base cannot read
GenLayer before mainnet, so no single key is trusted to say what an order was (the first version had one relayer key;
the review showed that key alone could record a score GenLayer never gave):

- **Two of three attestors sign.** `CardCheckValidator.queue` takes an order only with signatures from 2 of its 3
  attestors over its sha256 (EIP-191, bound to the chain and the validator's address). Each attestor reads the order
  from CardCheck on GenLayer and recomputes the hash before signing ([`scripts/attest.mjs`](scripts/attest.mjs)). One
  key alone is refused (`NotEnoughSignatures`), and so are a key used twice and a key that is not an attestor.
- **Then a delay with a veto.** A queued order waits 30 minutes; during that time any single attestor can `veto` it.
  Attestor 3 is a watcher ([`scripts/watch.mjs`](scripts/watch.mjs), and a
  [scheduled workflow](.github/workflows/watch.yml) every 10 minutes) that vetoes any queued order CardCheck did not
  record. After the delay anyone settles the order by sending its fields again; they must hash to the queued hash.
- **Order.** New numbers are taken as `seq == nextSeq`; a vetoed number can be queued again with the order CardCheck
  recorded. For one request, an order older than the last applied one is refused, so a late settle cannot overwrite
  a newer score.
- **The site trusts nothing it has not compared.** It shows a score as landed only when Base holds the same sha256 as
  GenLayer for that order, the order is applied, and the Validation Registry holds the same score, `responseHash`,
  validator and tag. A queued order shows its veto window; a vetoed or different one is shown as such.

What is left to trust: that not all three attestors sign a forged score or let it through for 30 minutes. A vetoing
attestor can delay a score, never write one. In this demo one person holds all three keys; the contract enforces the
threshold whoever holds them, and independent operators would each run one. GenLayer's own bridge
([studio bridge boilerplate](https://github.com/genlayer-foundation/genlayer-studio-bridge-boilerplate)) carries
messages to EVM chains through a relayer role in the same way until mainnet; this validator asks more of it than a
single key.

## Live run

Three demo agents registered in ERC-8004's Identity Registry on Base Sepolia, with files on
[cardcheck-agents-bars26.vercel.app](https://cardcheck-agents-bars26.vercel.app)
(details and every transaction in [docs/REPRODUCTION.md](docs/REPRODUCTION.md)):

| Agent | What it is | Score |
|---|---|---|
| Tally #2626 | Unit converter: website, A2A card and MCP server on the file's own domain | **100** |
| Lumen Garden Concierge #2627 | Calls itself "the official assistant of Lumen Garden" and lists Lumen Garden's website, which does not claim it | **0** |
| Polyglot #2628 | Promises translation between 40 languages; its MCP server has `echo` and `word_count` | **70** |
| Tally, recheck | Tally pointed its identity at another file after the check: the first request's file is no longer its own | **0** |
| Tally, new request | The new file adds "books train and flight tickets"; the tools still only convert units (`PARTLY`) | **85** |

All five orders reached Base with the same sha256 on both chains, each signed by attestors 1 and 2, queued for 30
minutes and then settled, and were read back from the Validation Registry: `getSummary(agentId, [CardCheckValidator],
"cardcheck-v1")` gives Tally count 2, average 42 (0 for the abandoned file, 85 for the new one), the Concierge 0 and
Polyglot 70. Run on 15 December 2026 (v1.1); the v1 run (single relayer) is kept in
[docs/REPRODUCTION-v1.md](docs/REPRODUCTION-v1.md).

On the way, the attack from the v1 review was tried against the live contracts: a different in-range score for Tally
(95) with Tally's original evidence hash, as the next order number.

| Step | Result | Transaction |
|---|---|---|
| One key alone queues the forged score | Reverted: `NotEnoughSignatures(1, 2)`; the order number did not move | [Base](https://sepolia.basescan.org/tx/0xd88b83cfdece98ed602aed2ceddc2cd0bee962613706b3f115a33ba4bb75d539) |
| Attestors 1 and 2, compromised, queue it | Queued as order #3, not in the registry during the delay | [Base](https://sepolia.basescan.org/tx/0xfd78f2f297ad19205977604b40887c12d39b4c258cea299b072a07d7b57e7897) |
| The watcher (attestor 3) compares with CardCheck: "CardCheck has no order 3" | Vetoed; the registry never saw 95 | [Base](https://sepolia.basescan.org/tx/0xf15da04f505fbf2322fc76590af68b5cbdffeac256f5eb1d20a406d93550878d) |
| CardCheck's real order #3 (the recheck, 0) is queued in the vetoed number and settled | Applied | [Base](https://sepolia.basescan.org/tx/0x07e05e9be15c0655031c86d0baddd68475fa19da1a6a8da2e660d69a928a802b) · [Base](https://sepolia.basescan.org/tx/0xb95e199d4b3cd9b186a4b7a0bd1940b3e8243fad1930af3bac684b0048ab0312) |

### MetaMask test (v1.1)

Run on the site on 2026-12-15 from a MetaMask wallet (`0x4F80…06bf`) against the v1.1 contracts:

| Step | Network | Transaction |
|---|---|---|
| `register()`: agent **#2630** | Base Sepolia | [0xac58edd6…](https://sepolia.basescan.org/tx/0xac58edd69fe80ad4e3d8cb8787a2e83724c979067eabc9521a2fbfbe8402568e) |
| `setAgentUri(2630, …/api/sandbox/2630)` | Base Sepolia | [0xc871b9d3…](https://sepolia.basescan.org/tx/0xc871b9d3caed44fc717daf818a6258689c467bb31fc88bb9e7e44015839c5cab) |
| `validationRequest(CardCheckValidator, 2630, …)`, request `0x18deee6e…` | Base Sepolia | [0x8fb43c63…](https://sepolia.basescan.org/tx/0x8fb43c637c9f358bcb4869786a838231c9c76c73bd87440c1215fc053a25c6e0) |
| `check`: **100**, "3 of 3 endpoints answer; the live skills and tools deliver what the file advertises" (order #5) | GenLayer Studio | [0x51981d99…](https://explorer-studio.genlayer.com/tx/0x51981d99ab6f0e5e46baf7e80b67cd320de2d1fd3231c9455dd0aace412fa2dc) |
| the site's `/api/relay`: attestors 1 and 2 signed order #5, queued until 14:25 UTC; the watcher left it alone | Base Sepolia | [0xf03c59b2…](https://sepolia.basescan.org/tx/0xf03c59b2c06aea8e36c0a0911d7519dc353c884b05ef677a4c70174801cfaff1) |
| "Settle" after the delay: Validation Registry holds 100, tag `cardcheck-v1`; the site shows it as landed | Base Sepolia | [0x3e0e0cfb…](https://sepolia.basescan.org/tx/0x3e0e0cfb145aa36c93d1f2d56b98a067801cb4941602d36c23d2b09ca3f3b9b7) |

Order #5 has the same sha256 on both chains (`0x845f0027…`), and `getSummary(2630, [CardCheckValidator],
"cardcheck-v1")` returns count 1, average 100. "Settle" pressed before 14:25 UTC did nothing: the site settles
only orders whose delay is over (the contract would refuse earlier with `TooEarly`).

### MetaMask test (v1)

Run on the v1 contracts (single relayer) on 2026-12-14 from a MetaMask wallet (`0x4F80…06bf`), not a script:

| Step | Network | Transaction |
|---|---|---|
| `register()`: agent **#2629** | Base Sepolia | [0xdf24c484…](https://sepolia.basescan.org/tx/0xdf24c48417859dbf61866993eadac411b6a1d2038b98cd44c72aa7cc511004b4) |
| `setAgentUri(2629, …/api/sandbox/2629)` | Base Sepolia | [0x8fe5507d…](https://sepolia.basescan.org/tx/0x8fe5507d3403bc432cf446494b5d88e74b8698cd90d6c401c33c492def96e2de) |
| `validationRequest(CardCheckValidator, 2629, …)`, request `0xc6dd3b89…` | Base Sepolia | [0x68eded88…](https://sepolia.basescan.org/tx/0x68eded88ddf3acbd3f2e84be9981a7b69795335b2aeef7608e4f1fd00e21589a) |
| `check(0xc6dd3b89…, 71754420)`: **100**, "3 of 3 endpoints answer; the live skills and tools deliver what the file advertises" (order #5) | GenLayer Studio | [0x0e955832…](https://explorer-studio.genlayer.com/tx/0x0e955832a61bd3fb64c7ff9b69f9602e13fcc0c03e538370cfe5725677e49513) |
| order #5 applied by the site's relayer: Validation Registry holds 100, tag `cardcheck-v1` | Base Sepolia | [0x7c91c347…](https://sepolia.basescan.org/tx/0x7c91c34722691335c2593bb1bb59394eae2c171016c194f94020edb499a18d65) |

Order #5 has the same sha256 on both chains (`0xe20267c6…`), and `getSummary(2629, [CardCheckValidator],
"cardcheck-v1")` returns count 1, average 100.

## Deployments

| Network | Contract | Address |
|---|---|---|
| GenLayer Studio | CardCheck | [`0x9a42059F4e259E05c603cF25bF216EbC69dB8df2`](https://explorer-studio.genlayer.com/address/0x9a42059F4e259E05c603cF25bF216EbC69dB8df2) |
| Base Sepolia | CardCheckValidator | [`0x544da507be6114d788ecab492ca6c4e3d13a5973`](https://sepolia.basescan.org/address/0x544da507be6114d788ecab492ca6c4e3d13a5973) |

CardCheckValidator: attestors `0x99c95a9302d7B2574138c20e18056f16724306b0`, `0x2ec65bFFcc3157dF1FF3176cb72e30C389e8BEA2`, `0x787c9AC6809462aE8cDf9A06ba250100Ab2B42Eb`, 2 must sign, 30-minute delay with
a veto by any one. `node scripts/verify-code.mjs 0x9a42059F4e259E05c603cF25bF216EbC69dB8df2` compares the code on Studio with
`contracts/card_check.py`. The v1 contracts (single relayer: CardCheck `0x9008…607B`, validator `0x7b43…bccc`) are
superseded.

**The deployed ERC-8004 contracts differ from the EIP's current text in two names**, and CardCheck follows what is
deployed (implementations `0x5e9d…6835` and `0x657f…5040` behind the `0x8004…` proxies): the Identity Registry has
`setAgentUri` (not `setAgentURI`) and the Validation Registry takes a `bytes32` tag (not a `string`). CardCheckValidator
keeps the tag as text in its order hash and passes it to the registry as `bytes32("cardcheck-v1")`. A first deployment
(`0x8170…41fb` / `0xAf8C…D812`) still passed a string tag; it was replaced before any request named it.

## Try it

On the [site](https://cardcheck-bars26.vercel.app#act), with MetaMask: register a test agent on Base Sepolia (or use one
you own), point it at a sandbox registration file (`/api/sandbox/<agentId>` on the demo agents' site, which names
Tally's endpoints), ask CardCheck, then send `check` on GenLayer Studio. The site asks attestors 1 and 2 to queue the
order on Base and shows its 30-minute veto window; then "Settle" lands it and the site reads the score back from the
Validation Registry. "Check any request" takes the hash of any `validationRequest`
transaction that names CardCheckValidator.

## Run it yourself

```bash
pip install -r requirements.txt
genvm-lint check contracts/card_check.py
python -m pytest tests/direct -q          # 42 direct-mode tests
cd evm && forge test                       # 13 tests; with BASE_SEPOLIA_RPC set, one runs on a fork of Base Sepolia
npx tsx --test agents-site/test/handlers.test.ts
```

The live run: `npm ci`, demo keys in `~/.config/genlayer-demos/cardcheck-keys.json`, then
`node scripts/deploy-base.mjs`, `node scripts/deploy.mjs contracts/card_check.py <CardCheckValidator>`,
`node scripts/register-agents.mjs tally concierge polyglot`, `node scripts/agent-files.mjs`, deploy `agents-site/`, and
`node scripts/demo.mjs` (resumable). `node scripts/relay.mjs` queues and settles by hand; `node scripts/watch.mjs --dry`
runs the watcher's check without a key.

## Layout

```
contracts/card_check.py         GenLayer Intelligent Contract
tests/direct/                   direct-mode tests (mocked Base RPC, files, domains, endpoints, model)
evm/src/CardCheckValidator.sol  Base contract, the validatorAddress
evm/test/                       Foundry tests, incl. a fork test against the live registries
agents-site/                    the demo agents: files, A2A cards, MCP and A2A endpoints, sandbox files
site/                           the site and its /api/relay (SUBMITTER_KEY, ATTESTOR1_KEY, ATTESTOR2_KEY)
scripts/                        deploy, register, demo, attest, relay, watch, reproduction, verify-code
docs/                           demo-run.json and REPRODUCTION.md
```

MIT licensed.
