import { redirect } from "next/navigation";

/** The old post-sign-up step; channels are now step 4 of the onboarding wizard. */
export default function ConnectSocialPage() {
  redirect("/dashboard/onboarding");
}
