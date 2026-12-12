import { useEffect, useState } from "react";
import { BrandAssets } from "./Brand";
import { CampaignPage } from "./Campaign";
import { Campaigns, Dashboard } from "./Dashboard";
import { Review } from "./Review";
import { Icon, Modal } from "./ui";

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
  { page: "dashboard", label: "Dashboard", icon: "dashboard" },
  { page: "campaigns", label: "Campaigns", icon: "campaigns" },
  { page: "brand", label: "Brand Assets", icon: "brand" },
] as const;

export function App() {
  const [page = "", id, sub] = useRoute();
  const [account, setAccount] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") ?? "blue");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);

  const current = page === "campaign" ? "campaigns" : page || "dashboard";

  return (
    <>
      <main className="flex min-h-screen flex-col items-center justify-center px-4 pt-8 pb-28">
        <div className="w-full max-w-6xl">
          {page === "campaigns" ? (
            <Campaigns />
          ) : page === "campaign" && id ? (
            sub === "review" ? <Review key={id} id={id} /> : <CampaignPage key={id} id={id} />
          ) : page === "brand" ? (
            <BrandAssets />
          ) : (
            <Dashboard />
          )}
        </div>
      </main>

      <nav className="bg-base fixed inset-x-0 bottom-0 z-10 flex items-center justify-center gap-10 py-3">
        {NAV.map((n) => (
          <a
            key={n.page}
            href={`#/${n.page}`}
            aria-current={current === n.page ? "page" : undefined}
            className={`flex flex-col items-center gap-1 text-xs font-semibold ${current === n.page ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            <Icon name={n.icon} />
            {n.label}
          </a>
        ))}
        <button className="text-muted hover:text-ink absolute right-6" onClick={() => setAccount(true)} aria-label="Account">
          <Icon name="gear" />
        </button>
      </nav>

      {account && (
        <Modal title="Account" onClose={() => setAccount(false)}>
          <p className="font-semibold">Demo organiser</p>
          <label className="label">
            Colours
            <select className="field" value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="blue">Blue and orange</option>
              <option value="mono">Monochrome</option>
            </select>
          </label>
          <button className="btn-ghost w-full" disabled>
            Log out
          </button>
        </Modal>
      )}
    </>
  );
}
