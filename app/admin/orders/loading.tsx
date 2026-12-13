import { OrderSkeleton } from "@/components/commerce/order-skeleton";

export default function Loading() {
  return (
    <div>
      <OrderSkeleton label="Loading orders." />
    </div>
  );
}
