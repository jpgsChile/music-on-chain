import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export type CompiledContract = {
  abi: unknown[];
  bytecode: `0x${string}`;
};

type SolcOutput = {
  errors?: Array<{ severity: string; formattedMessage: string }>;
  contracts?: Record<string, Record<string, { abi: unknown[]; evm: { bytecode: { object: string } } }>>;
};

function read(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), "contracts/src", rel), "utf8");
}

/** Compiles the certified purchase contract and the test token. Does not deploy. */
export function compileAtomicPurchaseArtifacts(): {
  purchase: CompiledContract;
  mockUsdc: CompiledContract;
} {
  const solc = require("solc") as {
    compile: (input: string, opts?: { import: (p: string) => { contents?: string; error?: string } }) => string;
  };
  const sources: Record<string, { content: string }> = {
    "purchase/MOCAtomicPurchase.sol": { content: read("purchase/MOCAtomicPurchase.sol") },
    "purchase/vendor/ECDSA.sol": { content: read("purchase/vendor/ECDSA.sol") },
    "mocks/MockUSDC.sol": { content: read("mocks/MockUSDC.sol") },
  };
  const output = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources,
        settings: {
          optimizer: { enabled: true, runs: 200 },
          evmVersion: "paris",
          outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
        },
      }),
      {
        import: (importPath: string) => {
          const normalized = path.posix.normalize(importPath.replace(/^\.\//, ""));
          const candidates = [normalized, `purchase/${normalized}`];
          for (const key of candidates) {
            if (sources[key]) return { contents: sources[key].content };
          }
          return { error: `File not found: ${importPath}` };
        },
      },
    ),
  ) as SolcOutput;
  const errors = (output.errors ?? []).filter((row) => row.severity === "error");
  if (errors.length > 0) throw new Error(errors.map((row) => row.formattedMessage).join("\n"));
  return {
    purchase: pick(output, "purchase/MOCAtomicPurchase.sol", "MOCAtomicPurchase"),
    mockUsdc: pick(output, "mocks/MockUSDC.sol", "MockUSDC"),
  };
}

function pick(output: SolcOutput, file: string, name: string): CompiledContract {
  const contract = output.contracts?.[file]?.[name];
  if (!contract?.evm?.bytecode?.object) throw new Error(`Missing bytecode for ${file}:${name}`);
  return { abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object.replace(/^0x/, "")}` };
}
