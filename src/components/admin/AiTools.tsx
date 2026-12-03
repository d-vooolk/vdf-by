"use client";

import { useState } from "react";

import { aiFaqAction } from "@/app/admin/ai-actions";
import { AlertIcon, SpinnerIcon } from "@/components/icons";
import type { AiProductInput, AiTask } from "@/lib/ai";
import type { FaqItem } from "@/lib/schema";

export interface AiSettings {
  ready: boolean;
  prompts: Record<AiTask, string>;
  defaults: Record<AiTask, string>;
}

function AiError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700" role="alert">
      <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  );
}

function NotConnected() {
  return (
    <p className="mt-2 text-xs text-brand-400">
      Рерайт и генерация вопросов заработают, когда в .env на сервере появится
      AI_API_KEY.
    </p>
  );
}

export function RewriteTool({
  settings,
  product,
  onRewrite,
}: {
  settings: AiSettings;
  product: Omit<AiProductInput, "prompt">;
  onRewrite: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previous, setPrevious] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    setStatus("");
    const original = product.description;
    let text = "";
    let started = false;
    let finished = false;

    const fail = (message: string) => {
      if (started) {
        onRewrite(original);
        setPrevious(null);
      }
      setError(message);
    };

    try {
      const response = await fetch("/admin/api/ai/rewrite/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(product),
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        fail(data.error ?? `Сервер ответил ${response.status}`);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as {
            text?: string;
            done?: string;
            error?: string;
            status?: string;
            score?: number;
          };
          if (event.status) setStatus(event.status);
          if (event.error) {
            fail(event.error);
            return;
          }
          if (event.text) {
            if (!started) {
              started = true;
              setPrevious(original);
            }
            text += event.text;
            onRewrite(text);
          }
          if (event.done !== undefined) {
            finished = true;
            onRewrite(event.done);
            if (event.score !== undefined) setStatus(`SEO-оценка: ${event.score}`);
          }
        }
      }
      if (!finished) fail("Генерация оборвалась — попробуйте ещё раз");
    } catch (reason) {
      fail((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={run}
          disabled={busy || !settings.ready}
          className="btn-secondary py-2 text-sm"
        >
          {busy ? (
            <>
              <SpinnerIcon className="h-4 w-4 animate-spin" />
              {status || "Переписываем…"}
            </>
          ) : (
            "Сделать рерайт"
          )}
        </button>
        {previous !== null && !busy && (
          <button
            type="button"
            onClick={() => {
              onRewrite(previous);
              setPrevious(null);
            }}
            className="btn-ghost py-2 text-sm"
          >
            Вернуть исходный текст
          </button>
        )}
      </div>
      {!busy && status && <p className="mt-1.5 text-xs text-brand-500">{status}</p>}
      {!settings.ready && <NotConnected />}
      <AiError message={error} />
    </div>
  );
}

export function FaqTool({
  settings,
  product,
  onGenerate,
}: {
  settings: AiSettings;
  product: Omit<AiProductInput, "prompt">;
  onGenerate: (items: FaqItem[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await aiFaqAction(product);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onGenerate(result.items);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 flex-1 sm:flex-none">
      <button
        type="button"
        onClick={run}
        disabled={busy || !settings.ready}
        className="btn-secondary w-full px-3 py-2 text-sm whitespace-nowrap sm:w-auto sm:px-5"
      >
        {busy ? (
          <>
            <SpinnerIcon className="h-4 w-4 animate-spin" />
            Генерируем…
          </>
        ) : (
          <>
            Сгенерировать<span className="max-sm:hidden"> вопрос-ответ</span>
          </>
        )}
      </button>
      {!settings.ready && <NotConnected />}
      <AiError message={error} />
    </div>
  );
}
