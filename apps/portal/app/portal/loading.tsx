import { BloomLoader } from "@/components/BloomLoader";

export default function Loading() {
  return (
    <div className="duga-global-loader" role="status" aria-live="polite" aria-label="Loading">
      <div className="duga-global-loader__box">
        <BloomLoader />
        <span className="duga-global-loader__label">Loading</span>
      </div>
    </div>
  );
}