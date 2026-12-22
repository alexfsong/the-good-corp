import type { Metadata } from "next";
import Link from "next/link";
import { textLink } from "@/components/ui";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-4xl">Create an account</h1>
      <p className="mt-3 text-soft">You start with $1,000 in paper money.</p>
      <SignUpForm />
      <p className="mt-6 text-soft">
        Already have an account?{" "}
        <Link href="/login" className={textLink}>
          Log in
        </Link>
      </p>
    </>
  );
}
