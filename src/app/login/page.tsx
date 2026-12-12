import { SiteFooter, SiteHeader } from "@/components/storefront";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Sign In" };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-14">
        <AuthForm mode="login" />
        <div className="mx-auto mt-6 max-w-md rounded-xl border border-brand-gold/50 bg-brand-goldLight/40 px-4 py-3 text-xs text-brand-navy">
          <p className="font-bold">Demo accounts (seeded)</p>
          <p className="mt-1">Super Admin · admin@dataghmart.com / Admin@123</p>
          <p>Reseller · reseller@dataghmart.com / Reseller@123</p>
          <p>Customer · customer@dataghmart.com / Customer@123</p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
