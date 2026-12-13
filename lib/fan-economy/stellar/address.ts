import { StrKey } from "@stellar/stellar-sdk";
import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";

export function assertStellarGAddress(address: string): void {
  if (!address.startsWith("G") || !StrKey.isValidEd25519PublicKey(address)) {
    throw new FanEconomyError("INVALID_STELLAR_ADDRESS");
  }
}
