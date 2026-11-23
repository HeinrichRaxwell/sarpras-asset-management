import { NavLink } from 'react-router-dom';
import { Layers, Radio } from 'lucide-react';

const TABS = [
  { to: '/peta-prasarana', label: 'Prasarana', sub: 'Stasiun, jembatan, lintas, gudang, terowongan', icon: Layers },
  { to: '/peta-hidup', label: 'Live Map', sub: 'Posisi kereta real-time seluruh Indonesia', icon: Radio },
];

export default function PetaTabs() {
  return (
    <div className="mb-5 grid gap-1.5 rounded-xl border border-line bg-surface-2/60 p-1.5 sm:grid-cols-2">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3.5 py-2.5 transition-colors ${
              isActive
                ? 'bg-brand text-white shadow-sm'
                : 'text-muted hover:bg-brand-soft/60 hover:text-ink'
            }`
          }
        >
          <t.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
          <span className="min-w-0 leading-tight">
            <span className="block text-[13px] font-bold tracking-tight">{t.label}</span>
            <span className="block truncate text-[11px] font-normal opacity-70">{t.sub}</span>
          </span>
        </NavLink>
      ))}
    </div>
  );
}
