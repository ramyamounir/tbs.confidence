import { useState, type ReactNode } from 'react';
import { SectionHeading } from '../ui/SectionHeading';

/** Section heading + body; shared by every sidebar section. Click the heading to fold it. */
export function SidebarSection({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="border-b border-border px-4 py-4">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={`${open ? 'Fold' : 'Unfold'} ${title}`}
          className="-ml-1 flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] text-faint hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
        >
          {open ? '▾' : '▸'}
        </button>
        <SectionHeading aside={open ? aside : undefined} className="min-w-0 flex-1">
          {title}
        </SectionHeading>
      </div>
      {open && <div className="mt-2">{children}</div>}
    </section>
  );
}
