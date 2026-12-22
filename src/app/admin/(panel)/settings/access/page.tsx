import type { Metadata } from "next";

import { AccessSettingsForm } from "@/components/admin/AccessSettingsForm";
import { listAdmins, requireAdmin } from "@/lib/auth";
import { formatPhone } from "@/lib/phone";

export const metadata: Metadata = { title: "Доступ" };

export const dynamic = "force-dynamic";

export default async function AccessSettingsPage() {
  const admin = await requireAdmin();
  const people = listAdmins().map((person) => ({ ...person, phone: formatPhone(person.phone) }));

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-brand-900">Доступ</h1>
        <p className="mt-1 text-sm text-brand-500">
          Эти номера входят в админку по коду из SMS. Добавлять и менять их может только создатель.
        </p>
      </div>
      <AccessSettingsForm
        owners={people.filter((person) => person.role === "owner")}
        managers={people.filter((person) => person.role === "manager")}
        editable={admin.role === "owner"}
      />
    </div>
  );
}
