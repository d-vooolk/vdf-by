import Link from "next/link";

export function RestockTitle({ id, title, option }: { id: string; title: string; option: string | null }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {option && (
        <span className="rounded-md bg-red-600 px-2 py-0.5 text-sm font-bold tracking-wide whitespace-nowrap text-white uppercase">
          {option}
        </span>
      )}
      <Link href={`/admin/products/${id}/`} className="text-brand-900 hover:underline">
        {title}
      </Link>
    </span>
  );
}
