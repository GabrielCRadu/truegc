import { useEffect, useState } from "react";
import { api, prefetch } from "./api";
import { loadAll } from "./data";
import { BrandAssets } from "./Brand";
import { CampaignPage } from "./Campaign";
import { Campaigns, Dashboard } from "./Dashboard";
import { Review } from "./Review";
import { Studio } from "./Studio";
import { Ambient, AmbientContext, Logo, Modal } from "./ui";

function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash.replace(/^#\/?/, "").split("/");
}

const NAV = [
  { page: "dashboard", label: "Control panel" },
  { page: "campaigns", label: "Campaigns" },
  { page: "studio", label: "Studio" },
  { page: "brand", label: "Brand Assets" },
] as const;

export function App() {
  const [page = "", id, sub] = useRoute();
  const [account, setAccount] = useState(false);
  const [ambient, setAmbient] = useState<string | null>(null);
  // Warm the main pages so the first switch is already filled.
  useEffect(() => {
    prefetch("overview", loadAll);
    prefetch("campaigns", api.campaigns);
    prefetch("brand-kit", api.brandKit);
  }, []);
  const current = page === "campaign" ? "campaigns" : page || "dashboard";

  return (
    <AmbientContext.Provider value={setAmbient}>
    <div className="flex min-h-screen flex-col">
      <Ambient url={ambient} />
      <header className="border-line bg-base/75 sticky top-0 z-30 border-b backdrop-blur-md">
        <nav className="mx-auto flex h-16 w-full max-w-[1360px] items-center gap-4 px-4 md:px-10">
          <a href="#/dashboard" className="shrink-0">
            <Logo />
          </a>
          <div className="flex h-full flex-1 items-stretch justify-center-safe gap-1 overflow-x-auto md:gap-7">
            {NAV.map((n) => (
              <a
                key={n.page}
                href={`#/${n.page}`}
                aria-current={current === n.page ? "page" : undefined}
                className={`relative flex items-center px-2 text-[15px] outline-none focus-visible:text-ink font-medium whitespace-nowrap transition-colors ${current === n.page ? "text-ink after:bg-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5" : "text-muted hover:text-ink"}`}
              >
                {n.label}
              </a>
            ))}
          </div>
          <button className="text-muted hover:text-ink flex shrink-0 items-center gap-2.5 text-[15px] font-medium" onClick={() => setAccount(true)} aria-label="Account">
            <span className="hidden md:inline">Demo organiser</span>
            <span className="border-line grid h-8 w-8 place-items-center rounded-full border bg-white/8 text-xs font-semibold text-white">D</span>
          </button>
        </nav>
      </header>

      <main className="flex flex-1 flex-col items-center px-4 pt-8 pb-12 md:px-10 md:pt-12">
        <div className="w-full max-w-[1360px]">
          {page === "campaigns" ? (
            <Campaigns />
          ) : page === "campaign" && id ? (
            sub === "review" ? <Review key={id} id={id} /> : <CampaignPage key={id} id={id} />
          ) : page === "studio" ? (
            <Studio id={id} />
          ) : page === "brand" ? (
            <BrandAssets />
          ) : (
            <Dashboard />
          )}
        </div>
      </main>

      {account && (
        <Modal title="Account" onClose={() => setAccount(false)}>
          <p className="row">
            <span className="text-muted">Signed in</span>
            <span>Demo organiser</span>
          </p>
          <button className="btn-ghost w-full" disabled>
            Log out
          </button>
        </Modal>
      )}
    </div>
    </AmbientContext.Provider>
  );
}
