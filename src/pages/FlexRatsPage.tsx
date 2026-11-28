import { useEffect } from "react";
import SiteShell from "../components/site/SiteShell";
import FlexRatsExperience from "../features/flex-rats/components/FlexRatsExperience";

export default function FlexRatsPage() {
  useEffect(() => {
    document.title = "Flex Your Rats — Blackwater Labs";
  }, []);

  return (
    <SiteShell>
      <FlexRatsExperience />
    </SiteShell>
  );
}
