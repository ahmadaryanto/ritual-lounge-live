import { ProfilePage } from "@/components/profile-page";

export default function Page({
  params,
  searchParams
}: {
  params: { address: string };
  searchParams: { name?: string };
}) {
  return <ProfilePage address={params.address as `0x${string}`} initialName={searchParams.name} />;
}
