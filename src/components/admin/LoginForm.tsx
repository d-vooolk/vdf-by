"use client";

import { useActionState } from "react";

import { loginAction, type LoginState } from "@/app/admin/auth-actions";
import { AlertIcon, SpinnerIcon } from "@/components/icons";
import { formatPhone } from "@/lib/phone";

const EMPTY: LoginState = { step: "phone", phone: "", problem: "" };

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, EMPTY);
  const entering = state.step === "code";

  return (
    <form action={action} className="card space-y-4 p-5">
      <input type="hidden" name="next" value={next} />

      {entering ? (
        <div key="code">
          <input type="hidden" name="phone" value={state.phone} />
          <label htmlFor="code" className="label">
            Код из SMS
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            autoFocus
            className="field tnum text-center text-lg tracking-widest"
          />
          <p className="mt-1.5 text-xs text-brand-400">Для номера {formatPhone(state.phone)}</p>
        </div>
      ) : (
        <div key="phone">
          <label htmlFor="phone" className="label">
            Номер телефона
          </label>
          <input
            key={state.phone}
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+375 29 123-45-67"
            defaultValue={state.phone && /^375\d{9}$/.test(state.phone) ? formatPhone(state.phone) : state.phone}
            autoFocus
            required
            className="field"
          />
        </div>
      )}

      {state.problem && (
        <p
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800"
          role="alert"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          {state.problem}
        </p>
      )}

      <button
        type="submit"
        name="intent"
        value={entering ? "enter" : "send"}
        disabled={pending}
        className="btn-primary w-full"
      >
        {pending ? (
          <>
            <SpinnerIcon className="h-5 w-5 animate-spin" />
            Подождите…
          </>
        ) : entering ? (
          "Войти"
        ) : (
          "Получить код"
        )}
      </button>

      {entering && (
        <div className="flex justify-between gap-2">
          <button type="submit" name="intent" value="change" disabled={pending} className="btn-ghost px-2 py-1 text-xs">
            Другой номер
          </button>
          <button type="submit" name="intent" value="send" disabled={pending} className="btn-ghost px-2 py-1 text-xs">
            Отправить ещё раз
          </button>
        </div>
      )}
    </form>
  );
}
