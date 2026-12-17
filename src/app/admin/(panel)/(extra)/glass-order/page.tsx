import type { Metadata } from "next";

import { GlassOrderBoard } from "@/components/admin/GlassOrderBoard";
import { thumbsFor } from "@/lib/admin-thumbs";
import { listGlassOrderRows } from "@/lib/glass-order";

export const metadata: Metadata = { title: "Заказ стёкол" };

export default function GlassOrderPage() {
  const rows = listGlassOrderRows();
  const thumbs = thumbsFor(rows.flatMap((row) => (row.image ? [row.image] : [])));
  return (
    <GlassOrderBoard
      rows={rows.map((row) => ({ ...row, thumb: row.image ? (thumbs[row.image] ?? null) : null }))}
    />
  );
}
