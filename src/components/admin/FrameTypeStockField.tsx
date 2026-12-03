"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setFrameTypeStockAction } from "@/app/admin/frame-type-actions";
import { NumberInput } from "@/components/admin/form-parts";
import { CheckIcon } from "@/components/icons";

export function FrameTypeStockField({
  categoryId,
  type,
  initial,
  className = "",
}: {
  categoryId: string;
  type: string;
  initial: number | null;
  className?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const changed = value !== saved;

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || !changed) return;
    startTransition(async () => {
      setProblem("");
      const result = await setFrameTypeStockAction(categoryId, type, value);
      if (!result.ok) {
        setProblem(result.problems.join(" "));
        return;
      }
      setSaved(value);
      setDone(true);
      router.refresh();
    });
  };

  return (
    <form onSubmit={save} className={`flex flex-wrap items-center gap-1 ${pending ? "opacity-60" : ""} ${className}`}>
      <label className="flex items-center gap-1.5 text-xs text-brand-500">
        остаток
        <NumberInput
          value={value}
          onChange={(next) => {
            setValue(next);
            setDone(false);
          }}
          placeholder="—"
          integer
          className="field tnum h-[2.125rem] w-14 py-0 text-sm sm:w-20"
        />
      </label>
      <button
        type="submit"
        disabled={pending || !changed}
        title="Сохранить остаток"
        aria-label={`Сохранить остаток типа ${type}`}
        className="btn-primary h-[2.125rem] px-2 py-0 disabled:opacity-30"
      >
        <CheckIcon className="h-4 w-4" />
      </button>
      {done && !changed && <CheckIcon className="h-4 w-4 text-green-700" />}
      {problem && <span className="text-xs text-red-700">{problem}</span>}
    </form>
  );
}
