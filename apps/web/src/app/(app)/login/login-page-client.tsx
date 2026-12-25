"use client";

import Image from "next/image";

import loginBackground from "@/assets/image-3.png";
import AuthForm from "@/components/auth-form";
import SiteHeader from "@/components/site-header";

export default function LoginPageClient({ next, showTickets }: { next: string; showTickets: boolean }) {
  return (
    <main className="auth-page">
      <div className="auth-background" aria-hidden="true">
        <Image
          src={loginBackground}
          alt=""
          fill
          priority
          sizes="100vw"
          placeholder="blur"
        />
      </div>

      <SiteHeader showTickets={showTickets} />

      <div className="auth-layout" id="main-content">
        <AuthForm next={next} />
      </div>
    </main>
  );
}
