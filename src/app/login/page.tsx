import { redirect } from "next/navigation";
import { FernMark } from "@/components/fern-mark";
import { LoginForm } from "@/components/login-form";
import { isOwnerSignedIn } from "@/lib/auth";

const FLOATING_WORDS = [
  { word: "ephemeral", color: "pink" },
  { word: "lucid", color: "blue" },
  { word: "serene", color: "teal" },
  { word: "zeal", color: "yellow" },
  { word: "candor", color: "purple" },
  { word: "verve", color: "orange" },
];

export default async function LoginPage() {
  if (await isOwnerSignedIn()) redirect("/");
  return (
    <main className="login-shell">
      <div className="login-floaters" aria-hidden="true">
        {FLOATING_WORDS.map(({ word, color }, index) => (
          <span className={`floater tile-${color} floater-${index}`} key={word}>{word}</span>
        ))}
      </div>
      <div className="login-brand">
        <span className="brand-badge large"><FernMark size={34} /></span>
        <span>Fern</span>
      </div>
      <section className="card login-panel">
        <h1>Welcome back</h1>
        <p className="muted">Five minutes a day. Sign in to keep growing your words.</p>
        <LoginForm />
      </section>
      <p className="login-note">Private by design. Only your configured owner login can enter.</p>
    </main>
  );
}
