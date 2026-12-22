"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveManagersAction } from "@/app/admin/settings-actions";
import { Field, Problems, Section } from "@/components/admin/form-parts";
import { PlusIcon, SpinnerIcon, TrashIcon } from "@/components/icons";

interface Person {
  name: string;
  phone: string;
}

interface Row extends Person {
  key: number;
}

function PersonLine({ name, phone }: Person) {
  return (
    <p className="flex flex-wrap justify-between gap-x-4 text-sm">
      <span className="font-medium text-brand-900">{name}</span>
      <span className="tnum text-brand-500">{phone}</span>
    </p>
  );
}

export function AccessSettingsForm({
  owners,
  managers,
  editable,
}: {
  owners: Person[];
  managers: Person[];
  editable: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => managers.map(({ name, phone }, key) => ({ key, name, phone })));
  const [nextKey, setNextKey] = useState(managers.length);
  const [problems, setProblems] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const change = (next: Row[]) => {
    setRows(next);
    setSaved(false);
  };
  const edit = (key: number, patch: Partial<Person>) =>
    change(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const add = () => {
    change([...rows, { key: nextKey, name: "", phone: "" }]);
    setNextKey(nextKey + 1);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveManagersAction(rows.map(({ name, phone }) => ({ name, phone })));
      setProblems(result.problems);
      setSaved(result.ok);
      if (result.ok) router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Section title="Создатель" note="Свой номер здесь не меняется, чтобы случайно не закрыть себе вход.">
        {owners.map((person) => (
          <PersonLine key={person.phone} {...person} />
        ))}
      </Section>

      <Section title="Менеджеры" note="Если убрать номер, его вход закроется сразу после сохранения.">
        {!editable && managers.map((person) => <PersonLine key={person.phone} {...person} />)}
        {editable &&
          rows.map((row) => (
            <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="col-span-2 sm:col-span-1">
                <Field label="Имя">
                  <input
                    value={row.name}
                    onChange={(event) => edit(row.key, { name: event.target.value })}
                    maxLength={60}
                    className="field"
                  />
                </Field>
              </div>
              <Field label="Телефон">
                <input
                  type="tel"
                  value={row.phone}
                  onChange={(event) => edit(row.key, { phone: event.target.value })}
                  placeholder="+375 29 123-45-67"
                  className="field tnum"
                />
              </Field>
              <button
                type="button"
                onClick={() => change(rows.filter((entry) => entry.key !== row.key))}
                aria-label={`Убрать ${row.name || "менеджера"}`}
                className="btn-ghost mb-1 px-3 py-2 text-red-700 hover:bg-red-50"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
        {editable && (
          <button type="button" onClick={add} className="btn-secondary py-2 text-sm">
            <PlusIcon className="h-4 w-4" />
            Добавить менеджера
          </button>
        )}
      </Section>

      {editable && (
        <>
          <Problems items={problems} />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={pending} className="btn-primary">
              {pending && <SpinnerIcon className="h-4 w-4 animate-spin" />}
              Сохранить
            </button>
            {saved && (
              <span role="status" className="text-sm text-green-800">
                Сохранено
              </span>
            )}
          </div>
        </>
      )}
    </form>
  );
}
