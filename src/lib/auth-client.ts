"use client";

import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({ plugins: [usernameClient()] });

/** Leaves with a full page load, so nothing cached for the last person is shown. */
export function leaveTo(path: string) {
  window.location.assign(path);
}
