import {
  CarIcon,
  CartIcon,
  ChartIcon,
  ClockIcon,
  DocumentIcon,
  FolderIcon,
  GearIcon,
  GridIcon,
  HeadlightIcon,
  HomeIcon,
  ImagePlusIcon,
  ListIcon,
  PackageIcon,
  SparkIcon,
  SparkleListIcon,
  TrashIcon,
  UserIcon,
  WalletIcon,
  WrenchIcon,
  AlertIcon,
} from "@/components/icons";
import { BOTTOM_NAV_MAX, DEFAULT_BOTTOM_NAV } from "@/lib/admin-prefs";

export interface NavLink {
  href: string;
  label: string;
  short?: string;
  exact?: boolean;
  also?: string[];
  badge?: "orders" | "customers" | "service" | "waitlist" | "extra";
  icon: (props: React.SVGProps<SVGSVGElement>) => React.ReactElement;
}

export interface NavGroup {
  label: string;
  links: NavLink[];
  icon?: NavLink["icon"];
}

export const EXTRA_HREF = "/admin/extra/";

export const EXTRA_GROUPS: NavGroup[] = [
  {
    label: "Работа с клиентами",
    links: [
      { href: "/admin/service-requests/", label: "Установка", badge: "service", icon: WrenchIcon },
      { href: "/admin/waitlist/", label: "Лист ожидания", short: "Ожидание", badge: "waitlist", icon: ClockIcon },
    ],
  },
  {
    label: "Контент",
    links: [
      { href: "/admin/articles/", label: "Статьи", icon: DocumentIcon },
      { href: "/admin/composer/", label: "Генератор картинок", icon: ImagePlusIcon },
      { href: "/admin/ai/", label: "Нейросеть для текста", icon: SparkIcon },
      { href: "/admin/prompts/", label: "Промпты для нейронки", icon: ListIcon },
    ],
  },
  {
    label: "Закупка",
    links: [{ href: "/admin/glass-order/", label: "Заказ стёкол", short: "Закупка", icon: HeadlightIcon }],
  },
  {
    label: "Справочник",
    links: [
      { href: "/admin/vdf-prices/", label: "Курсы и цены", icon: ChartIcon },
      { href: "/admin/cars/", label: "Автомобили", icon: CarIcon },
      { href: "/admin/unused-photos/", label: "Неиспользуемые фото", icon: TrashIcon },
    ],
  },
];

export const EXTRA_LINKS: NavLink[] = EXTRA_GROUPS.flatMap((group) => group.links);

export const NAV: Array<NavLink | NavGroup> = [
  { href: "/admin/", label: "Сводка", exact: true, also: ["/admin/traffic/", "/admin/seo/"], icon: HomeIcon },
  {
    label: "Товары",
    icon: GridIcon,
    links: [
      { href: "/admin/products/", label: "Все товары", short: "Товары", icon: PackageIcon },
      { href: "/admin/categories/", label: "Категории", icon: FolderIcon },
      { href: "/admin/incomplete/", label: "Незаполненные", short: "Пустые", icon: ListIcon },
      { href: "/admin/out-of-stock/", label: "Нет в наличии", short: "Нет", icon: AlertIcon },
      { href: "/admin/frame-types/", label: "Типы рамок", short: "Рамки", icon: HeadlightIcon },
    ],
  },
  { href: "/admin/orders/", label: "Заказы", badge: "orders", icon: CartIcon },
  { href: "/admin/accounting/", label: "Бухгалтерия", short: "Учёт", icon: WalletIcon },
  { href: "/admin/customers/", label: "Покупатели", short: "Клиенты", badge: "customers", icon: UserIcon },
  {
    href: EXTRA_HREF,
    label: "Дополнительно",
    also: EXTRA_LINKS.map((link) => link.href),
    badge: "extra",
    icon: SparkleListIcon,
  },
  { href: "/admin/settings/", label: "Настройки", icon: GearIcon },
];

export const isGroup = (item: NavLink | NavGroup): item is NavGroup => "links" in item;

export const NAV_LINKS: NavLink[] = NAV.flatMap((item) => (isGroup(item) ? item.links : [item]));

const MOBILE_SECTIONS: Array<{ label: string; hrefs: string[] }> = [
  { label: "Главное", hrefs: ["/admin/"] },
  { label: "Продажи", hrefs: ["/admin/orders/", "/admin/accounting/", "/admin/customers/"] },
  {
    label: "Товары",
    hrefs: ["/admin/products/", "/admin/categories/", "/admin/frame-types/", "/admin/incomplete/", "/admin/out-of-stock/"],
  },
  { label: "Дополнительно", hrefs: EXTRA_LINKS.map((link) => link.href) },
  { label: "Система", hrefs: ["/admin/settings/"] },
];

function mobileLink(href: string): NavLink[] {
  const link = [...NAV_LINKS, ...EXTRA_LINKS].find((item) => item.href === href);
  return link ? [link] : [];
}

export const MOBILE_GROUPS: NavGroup[] = MOBILE_SECTIONS.map((section) => ({
  label: section.label,
  links: section.hrefs.flatMap(mobileLink),
}));

export const MOBILE_LINKS: NavLink[] = MOBILE_GROUPS.flatMap((group) => group.links);

export function bottomNavLinks(chosen: string[] | null): NavLink[] {
  const pick = (hrefs: string[]) =>
    hrefs.flatMap((href) => MOBILE_LINKS.filter((link) => link.href === href));
  const picked = pick(chosen?.length ? chosen : DEFAULT_BOTTOM_NAV);
  const links = picked.length ? picked : pick(DEFAULT_BOTTOM_NAV);
  return links.slice(0, BOTTOM_NAV_MAX);
}
