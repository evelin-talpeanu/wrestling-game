import { CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Antetul comun al paginilor: titlul (același nume ca în meniul lateral), acțiunile paginii în dreapta și,
 * opțional, regulile jocului într-un „How it works” pliat, ca pagina să înceapă cu datele, nu cu un paragraf.
 */
export function PageHeader({
  title,
  status,
  help,
  children,
}: {
  title: ReactNode;
  status?: ReactNode;
  help?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {status && <div className="text-sm text-muted-foreground">{status}</div>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
      {help && (
        <details className="group max-w-3xl text-sm text-muted-foreground">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md py-0.5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <CircleHelp className="size-3.5" /> How it works
          </summary>
          <div className="mt-2 space-y-2">{help}</div>
        </details>
      )}
    </div>
  );
}
