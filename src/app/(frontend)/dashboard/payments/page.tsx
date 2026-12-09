import { Wallet } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function PaymentsPage() {
  return <ComingSoon title="Payments" description="COD, JazzCash, EasyPaisa and bank transfers." icon={Wallet} what="See what you've been paid, check bank-transfer proofs and track COD money from couriers." />;
}
