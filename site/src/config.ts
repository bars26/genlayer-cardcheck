// Deployed contracts and network constants. Kept in sync with ../deployments.json.

export const CARD_CHECK = "0x9a42059F4e259E05c603cF25bF216EbC69dB8df2" as const; // GenLayer Studio
export const VALIDATOR = "0x544da507be6114d788ecab492ca6c4e3d13a5973" as const; // CardCheckValidator, Base Sepolia
export const IDENTITY = "0x8004AA63c570c570eBF15376c0dB199918BFe9Fb" as const; // ERC-8004 Identity Registry
export const VALIDATION = "0x8004C269D0A5647E51E121FeB226200ECE932d55" as const; // ERC-8004 Validation Registry
export const AGENT_REGISTRY = `eip155:84532:${IDENTITY}`;
export const TAG = "cardcheck-v1";
export const AGENTS_SITE = "https://cardcheck-agents-bars26.vercel.app";
export const SANDBOX = (id: number | bigint) => `${AGENTS_SITE}/api/sandbox/${id}`;
export const DEMO_AGENTS = { tally: 2626, concierge: 2627, polyglot: 2628 } as const;
export const STUDIO_RPC = "https://studio.genlayer.com/api";
export const STUDIO_EXPLORER = "https://explorer-studio.genlayer.com";
export const BASE_RPC = "https://sepolia.base.org";
export const BASESCAN = "https://sepolia.basescan.org";
export const REPO_URL = "https://github.com/bars26/genlayer-cardcheck";
export const IPFS_GATEWAY = "https://gateway.pinata.cloud/ipfs/";
