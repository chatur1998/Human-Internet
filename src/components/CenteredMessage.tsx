import type { ReactNode } from 'react';

export function CenteredMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-full items-center justify-center px-6 text-center">
      <div className="max-w-md">
        <h1 className="font-display text-3xl">{title}</h1>
        <div className="mt-3 text-paper/75">{children}</div>
      </div>
    </main>
  );
}
