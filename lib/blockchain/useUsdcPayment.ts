"use client";

type PayWithNativeArgs = {
  to: string;
  amount: number;
};

/**
 * Native value transfers are not USDC purchases.
 * The previous implementation sent `eth_sendTransaction` with `parseEther`
 * while the interface said USDC. That body remains in git history and does not run.
 */
export function useNativePayment() {
  const payWithNative = async (args: PayWithNativeArgs) => {
    void args;
    throw new Error("NATIVE_TRANSFER_IS_NOT_A_USDC_PURCHASE");
  };
  return { payWithNative };
}

export const useUsdcPayment = useNativePayment;
