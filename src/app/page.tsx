import {
  ReachWorkspace,
  type VerificationBenchmarkReport,
} from "@/components/ReachWorkspace";
import { getDirectory } from "@/server/directory";
import { isBackendEnabled } from "@/server/env";
import verificationSample from "../../docs/verification-sample.json";

// Re-read the founder directory every 5 minutes (it lives in Postgres in backend mode).
export const revalidate = 300;

export default async function HomePage() {
  const directory = await getDirectory();

  return (
    <ReachWorkspace
      startups={directory.startups}
      founders={directory.founders}
      stats={directory.stats}
      verificationBenchmark={verificationSample as VerificationBenchmarkReport}
      accountsEnabled={isBackendEnabled()}
    />
  );
}
