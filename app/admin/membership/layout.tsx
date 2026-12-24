import { MembershipSubnav } from "@/components/admin/membership-subnav";

export default function AdminMembershipLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MembershipSubnav />
      <div className="mt-6">{children}</div>
    </>
  );
}
