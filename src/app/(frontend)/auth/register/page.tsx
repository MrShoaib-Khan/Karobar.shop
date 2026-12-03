import SignupPanel from  "@/components/auth/SignupPanel";

export default function RegisterPage() {
  return (
    <main className="auth-background min-h-screen p-4 md:p-7">
      <div className="mx-auto max-w-[1500px]">
        <SignupPanel />
      </div>
    </main>
  );
}