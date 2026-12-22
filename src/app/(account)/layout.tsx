import { Brand } from "@/components/ui";

export default function AccountLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4">
      <header className="py-3">
        <Brand href="/" />
      </header>
      <main className="flex-1 pt-6 pb-16 sm:pt-14">{children}</main>
    </div>
  );
}
