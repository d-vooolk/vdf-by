"use client";

import { ContactButtons } from "@/components/ContactButtons";
import { trackGoal } from "@/lib/analytics";
import type { Channel } from "@/lib/contacts";

export function ArticleFitCheck({ channels, article }: { channels: Channel[]; article: string }) {
  if (!channels.length) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 pt-4">
      <p className="text-sm text-brand-600">
        <b className="block font-semibold text-brand-900">Спросить, подойдёт ли</b>
        Пришлите VIN или фото фары — проверим до заказа.
      </p>
      <ContactButtons
        channels={channels}
        size={38}
        onSelect={(channel) => trackGoal("fit_check", { channel: channel.id, article })}
      />
    </div>
  );
}
