import { OrderSkeleton } from "@/components/commerce/order-skeleton";

export default function Loading() {
  return (
    <main id="main" className="ss-page ss-page-y">
      <OrderSkeleton label="Loading the order form for this team." />
    </main>
  );
}
