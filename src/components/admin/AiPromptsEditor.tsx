"use client";

import { useState } from "react";

import { saveAiPromptAction } from "@/app/admin/ai-actions";
import { ChevronRightIcon } from "@/components/icons";
import type { AiTask } from "@/lib/ai";

export interface AiPromptInfo {
  task: AiTask;
  title: string;
  description: string;
  places: string[];
}

export function AiPromptsEditor({
  items,
  prompts: initialPrompts,
  defaults,
}: {
  items: AiPromptInfo[];
  prompts: Record<AiTask, string>;
  defaults: Record<AiTask, string>;
}) {
  const [prompts, setPrompts] = useState(initialPrompts);
  const [open, setOpen] = useState<AiTask | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const choose = (task: AiTask) => {
    if (open === task) {
      setOpen(null);
      return;
    }
    setOpen(task);
    setText(prompts[task]);
    setNote("");
  };

  const persist = async (task: AiTask, value: string | null) => {
    setBusy(true);
    setNote("");
    try {
      const saved = await saveAiPromptAction(task, value);
      setPrompts(saved);
      setText(saved[task]);
      setNote(value === null ? "Вернули стандартный промпт" : "Промпт сохранён");
    } catch (error) {
      setNote(`Не сохранилось: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const expanded = open === item.task;
        const isDefault = prompts[item.task].trim() === defaults[item.task].trim();
        const dirty = expanded && text.trim() !== prompts[item.task].trim();
        return (
          <li key={item.task} className="card overflow-hidden">
            <button
              type="button"
              onClick={() => choose(item.task)}
              aria-expanded={expanded}
              className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-brand-50"
            >
              <ChevronRightIcon
                className={`mt-0.5 h-4 w-4 shrink-0 text-brand-400 transition-transform ${expanded ? "rotate-90" : ""}`}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-brand-900">
                  {item.title}
                  {!isDefault && <span className="badge bg-amber-100 text-amber-900">изменён</span>}
                </span>
                <span className="mt-0.5 block text-xs text-brand-500">{item.description}</span>
                <span className="mt-0.5 block text-xs text-brand-400">Где работает: {item.places.join("; ")}</span>
              </span>
            </button>
            {expanded && (
              <div className="space-y-2 border-t border-brand-100 px-4 py-3">
                <textarea
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    setNote("");
                  }}
                  rows={16}
                  className="field resize-y font-mono text-xs leading-relaxed"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => persist(item.task, text)}
                    disabled={busy || !dirty}
                    className="btn-primary py-1.5 text-xs"
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    onClick={() => persist(item.task, null)}
                    disabled={busy || (isDefault && !dirty)}
                    className="btn-ghost py-1.5 text-xs"
                  >
                    Вернуть стандартный
                  </button>
                  {note && <span className="text-xs text-brand-500">{note}</span>}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
