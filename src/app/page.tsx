import {
  ReachWorkspace,
  type VerificationBenchmarkReport,
} from "@/components/ReachWorkspace";
import {
  getDatasetStats,
  getFounders,
  getStartups,
} from "@/lib/data-loader";
import verificationSample from "../../docs/verification-sample.json";

export default function HomePage() {
  const startups = getStartups();
  const founders = getFounders();
  const stats = getDatasetStats();

  return (
    <ReachWorkspace
      startups={startups}
      founders={founders}
      stats={stats}
      verificationBenchmark={verificationSample as VerificationBenchmarkReport}
    />
  );
}
