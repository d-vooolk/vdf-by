import { CheckIcon, CloseIcon, PackageIcon, PhoneIcon, SparkIcon, TruckIcon } from "@/components/icons";
import type { OrderStatus } from "@/lib/order-types";

const ICONS: Record<OrderStatus, (props: React.SVGProps<SVGSVGElement>) => React.ReactElement> = {
  new: SparkIcon,
  called: PhoneIcon,
  ready: PackageIcon,
  shipped: TruckIcon,
  done: CheckIcon,
  cancelled: CloseIcon,
};

export function OrderStatusIcon({ status, className = "h-3.5 w-3.5" }: { status: OrderStatus; className?: string }) {
  const Icon = ICONS[status];
  return <Icon className={`shrink-0 ${className}`} />;
}
