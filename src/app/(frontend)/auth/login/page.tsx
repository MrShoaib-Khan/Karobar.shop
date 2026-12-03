import LoginPanel from "@/components/auth/LoginPanel";

export default function LoginPage() {
  return (
    <main className="auth-background min-h-screen p-4 md:p-7">
      <div className="mx-auto max-w-[1500px]">
        <LoginPanel />
      </div>
    </main>
  );
}