import { NavLink } from 'react-router-dom';
import { Layers, Radio } from 'lucide-react';

const TABS = [
  { to: '/peta-prasarana', label: 'Prasarana', sub: 'Stasiun, jembatan, lintas, gudang, terowongan', icon: Layers },
  { to: '/peta-hidup', label: 'Live Map', sub: 'Posisi kereta real-time seluruh Indonesia', icon: Radio },
];

export default function PetaTabs() {
  return (
    <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-2/60 p-1.5">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            `flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors sm:gap-3 sm:px-3.5 sm:py-2.5 ${
              isActive
                ? 'bg-brand text-white shadow-sm'
                : 'text-muted hover:bg-brand-soft/60 hover:text-ink'
            }`
          }
        >
          <t.icon className="h-[16px] w-[16px] shrink-0 sm:h-[18px] sm:w-[18px]" strokeWidth={1.9} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[12.5px] font-bold tracking-tight sm:text-[13px]">{t.label}</span>
            {/* Mobile tidak muat dua baris teks; subteks hanya informatif. */}
            <span className="hidden truncate text-[11px] font-normal opacity-70 sm:block">{t.sub}</span>
          </span>
        </NavLink>
      ))}
    </div>
  );
}
