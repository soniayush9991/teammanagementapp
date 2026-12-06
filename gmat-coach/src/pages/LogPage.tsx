import { useState } from "react";
import type { Entry } from "../../shared/types";
import type { AppData } from "../App";
import { EntryForm } from "../components/EntryForm";
import { EntryTable } from "../components/EntryTable";

export function LogPage({ entries, settings, reload, go }: AppData) {
  const [editing, setEditing] = useState<Entry | null>(null);
  return (
    <div className="stack">
      <EntryForm settings={settings} entries={entries} editing={editing} onSaved={reload} onCancelEdit={() => setEditing(null)} />
      <EntryTable entries={entries} settings={settings} editingId={editing?.id ?? null} onEdit={setEditing} onChanged={reload} onExplain={(e) => go("tutor", String(e.id))} />
    </div>
  );
}
