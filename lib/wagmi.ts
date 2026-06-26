import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { ritualChain, ritualConfig } from "@/lib/ritual-config";

export const wagmiConfig = createConfig({
  chains: [ritualChain],
  connectors: [injected()],
  transports: {
    [ritualChain.id]: http(ritualConfig.rpcUrl)
  }
});
