import type { Metadata } from "next";
import Link from "next/link";
import { textLink } from "@/components/ui";
import { LogInForm } from "../forms";

export const metadata: Metadata = { title: "Log in" };

export default function LogInPage() {
  return (
    <>
      <h1 className="text-4xl">Log in</h1>
      <LogInForm />
      <p className="mt-6 text-soft">
        New here?{" "}
        <Link href="/signup" className={textLink}>
          Create an account
        </Link>
      </p>
    </>
  );
}
