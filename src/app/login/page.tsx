import { SiteFooter, SiteHeader } from "@/components/storefront";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Sign In", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-14">
        <AuthForm mode="login" />
      </main>
      <SiteFooter />
    </div>
  );
}
