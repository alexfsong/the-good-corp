import "server-only";
import { cookies } from "next/headers";
import { parseTimeZone } from "./format";

/** The viewer's time zone, which the browser saves in a cookie on the first visit. */
export async function getTimeZone(): Promise<string> {
  return parseTimeZone((await cookies()).get("tz")?.value);
}
