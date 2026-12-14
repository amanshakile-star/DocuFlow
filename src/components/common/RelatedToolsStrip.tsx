import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export interface RelatedToolLink {
  label: string;
  description: string;
  to: string;
}

export function RelatedToolsStrip({
  heading = 'Related Document Tools',
  links,
}: {
  heading?: string;
  links: RelatedToolLink[];
}) {
  return (
    <section
      aria-label={heading}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{heading}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-blue-700"
          >
            <div>
              <span className="block text-xs font-semibold text-slate-900 group-hover:text-blue-600 dark:text-slate-100 dark:group-hover:text-blue-400">
                {item.label}
              </span>
              <span className="mt-1 block text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {item.description}
              </span>
            </div>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
              <span>Go to {item.label}</span>
              <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

