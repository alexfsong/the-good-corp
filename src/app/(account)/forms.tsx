"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { acceptInviteAction } from "@/app/actions";
import { cx, Field, primaryButton } from "@/components/ui";
import { authClient, leaveTo } from "@/lib/auth-client";
import { USERNAME_MAX, USERNAME_MIN } from "@/lib/usernames";

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

function AccountForm({
  submit,
  action,
  pendingLabel,
  children,
}: {
  /** Returns a message when something's wrong. */
  submit: (form: FormData) => Promise<string | null>;
  action: string;
  pendingLabel: string;
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const message = await submit(new FormData(event.currentTarget)).catch(() => OFFLINE);
    // On success the page is already leaving, so the button stays busy.
    if (message) {
      setError(message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-7 grid gap-5">
      {children}
      {error && (
        <p role="alert" className="rounded-lg bg-red-wash px-3 py-2.5 font-medium text-red">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={cx(primaryButton, "min-h-13 text-lg")}>
        {pending ? pendingLabel : action}
      </button>
    </form>
  );
}

export function SignUpForm({ invite }: { invite?: string }) {
  async function submit(form: FormData) {
    const username = String(form.get("username")).trim();
    const { error } = await authClient.signUp.email({
      username,
      name: username,
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (error) return error.message ?? "That didn't work. Try again.";
    if (invite) {
      try {
        await acceptInviteAction(invite);
      } catch {
        // The account exists now, so let them add their friend from the invite page.
        leaveTo(`/join/${encodeURIComponent(invite)}`);
        return null;
      }
    }
    leaveTo("/games");
    return null;
  }

  return (
    <AccountForm submit={submit} action="Get your $1,000" pendingLabel="Creating your account…">
      <Field
        id="username"
        name="username"
        label="Username"
        hint="Your friends will see this. Letters, numbers, dots and underscores."
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        minLength={USERNAME_MIN}
        maxLength={USERNAME_MAX}
        pattern="[A-Za-z0-9_.]+"
        title="Letters, numbers, dots and underscores"
      />
      <Field id="email" name="email" label="Email" type="email" autoComplete="email" required />
      <Field
        id="password"
        name="password"
        label="Password"
        hint="At least 8 characters."
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={128}
      />
    </AccountForm>
  );
}

export function LogInForm() {
  async function submit(form: FormData) {
    const login = String(form.get("login")).trim();
    const password = String(form.get("password"));
    const { error } = login.includes("@")
      ? await authClient.signIn.email({ email: login, password })
      : await authClient.signIn.username({ username: login, password });
    if (error?.status === 429) return "Too many tries. Wait a minute, then try again.";
    if (error) return "That username or password isn't right.";
    // Someone who logs in from an invite link goes back to it.
    const code = new URLSearchParams(window.location.search).get("invite");
    leaveTo(code ? `/join/${encodeURIComponent(code)}` : "/games");
    return null;
  }

  return (
    <AccountForm submit={submit} action="Log in" pendingLabel="Logging in…">
      <Field
        id="login"
        name="login"
        label="Username or email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <Field
        id="password"
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
      />
    </AccountForm>
  );
}
