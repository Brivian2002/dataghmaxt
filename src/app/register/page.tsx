import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Create Account", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect(user.role === "reseller" ? "/reseller" : user.role.startsWith("super") || user.role === "admin" ? "/admin" : "/buy");

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-14">
        <AuthForm mode="register" />
        <p className="mx-auto mt-6 max-w-md text-center text-xs text-brand-muted">
          By creating an account you agree to our terms of service. Resellers earn a platform-calculated commission on
          every completed order from their customers.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
