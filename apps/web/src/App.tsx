import type { Quest } from "@truegc/contracts";
import { useState } from "react";
import { api, usePoll } from "./api";
import { BrandForm, NewQuest } from "./Quests";
import { CutPanel } from "./Cuts";
import { Submissions } from "./Submissions";

export function App() {
  const quests = usePoll(api.quests, "quests", 10_000);
  const [selected, setSelected] = useState<string>();
  const [created, setCreated] = useState<Quest>();
  const list = quests.data ?? [];
  const quest = list.find((q) => q.id === selected) ?? (created?.id === selected ? created : list[0]);

  return (
    <div className="mx-auto max-w-7xl p-4 md:p-8">
      <header className="mb-6 rounded-3xl bg-linear-to-r from-rose-600 via-fuchsia-600 to-indigo-600 p-6 md:p-8">
        <h1 className="text-3xl font-black tracking-tight md:text-4xl">trueGC</h1>
        <p className="mt-1 text-white/85">Festival quests in, scored clips and branded cuts out.</p>
      </header>

      {quests.error && <p className="mb-4 rounded-xl bg-red-500/15 p-3 text-sm text-red-300">API: {quests.error}</p>}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-4">
          <NewQuest
            onCreated={(q) => {
              setCreated(q);
              setSelected(q.id);
              quests.refresh();
            }}
          />
          <div className="card space-y-1">
            <h2 className="mb-2 font-semibold">Quests</h2>
            {!quests.data && <p className="text-sm text-neutral-400">Loading...</p>}
            {list.map((q) => (
              <button
                key={q.id}
                onClick={() => setSelected(q.id)}
                className={`block w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm ${q.id === quest?.id ? "bg-rose-500/20 text-rose-200" : "hover:bg-white/5"}`}
              >
                {q.title}
              </button>
            ))}
          </div>
        </aside>

        {quest ? (
          <main key={quest.id} className="space-y-6">
            <section className="card">
              <h2 className="text-xl font-bold">{quest.title}</h2>
              <p className="mt-1 text-sm text-neutral-400">{quest.description}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {quest.criteria.map((c) => (
                  <li key={c.id} className="rounded-full border border-white/10 px-3 py-1 text-xs">
                    <span className="mr-1 text-rose-300 uppercase">{c.type}</span> {c.description}
                  </li>
                ))}
              </ul>
              <BrandForm quest={quest} onSaved={quests.refresh} />
            </section>
            <Submissions quest={quest} />
            <CutPanel quest={quest} />
          </main>
        ) : (
          <p className="text-neutral-400">Create a quest to start.</p>
        )}
      </div>
    </div>
  );
}
