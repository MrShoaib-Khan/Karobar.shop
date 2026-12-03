
import SignupPanel from "./SignupPanel";
import LoginPanel from "./LoginPanel"; 

export default function AuthPage() {
  return (
    <main className="auth-background min-h-screen p-4 md:p-7">
      <div className="mx-auto grid max-w-[1500px] grid-cols-1 items-stretch gap-6 xl:grid-cols-2">
        <SignupPanel />
        <LoginPanel />
      </div>
    </main>
  );
}
