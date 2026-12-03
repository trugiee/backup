import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';
import type { Achievement, Artwork } from '../../types';
import type { ExhibitorStats } from '../../api';

interface StatsTabProps {
  stats: ExhibitorStats | null;
  artworks: Artwork[];
  achievements: Achievement[];
}

/** Sales and artwork numbers for an exhibitor. */
export default function StatsTab({ stats, artworks, achievements }: StatsTabProps) {
  return (
    <div className="w-full px-1 py-4 sm:py-5">
      {/* Ultra-Compact Black & White Stats Bento */}
      <div className="mb-3">
        <div className="flex items-center justify-between mb-2 px-0.5">
          <div className="flex items-center gap-1.5">
            <span className="w-1 h-1 rounded-full bg-white animate-pulse" />
            <p className="text-[9px] font-mono font-bold uppercase tracking-[0.3em] text-zinc-400">Statistics</p>
          </div>
          <span className="text-[8px] font-mono font-semibold text-zinc-500 uppercase tracking-widest hidden sm:inline">Overview</span>
        </div>

        {/* Total Sales (square, right) + the other five metrics (left) */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px] gap-2">
          {/* Total Sales - square hero on the right */}
          <div className="hidden sm:flex sm:order-2 aspect-square bg-black border border-white/20 border-t-white/45 rounded-lg p-4 sm:p-5 flex-col justify-between relative overflow-hidden group hover:-translate-y-0.5 hover:border-white/40 hover:shadow-lg transition-all duration-300">
            <div className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-white/[0.04] blur-xl" />
            <span className="pointer-events-none absolute -right-1 -bottom-3 text-7xl font-extralight text-white/[0.03] select-none font-mono">₱</span>
            <div className="relative z-10 flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
              <span className="text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-zinc-300">Total Sales</span>
            </div>
            <div className="relative z-10">
              <div className="flex items-baseline">
                <span className="text-sm sm:text-base font-bold text-zinc-300 mr-1 font-mono">₱</span>
                <span className="text-4xl sm:text-5xl font-bold tracking-tighter text-white leading-none">
                  {stats ? stats.sales.total.toLocaleString() : '0'}
                </span>
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="text-[7px] font-mono font-semibold bg-white/[0.05] border border-white/10 px-1 py-0.5 rounded-full text-zinc-400 tracking-wider">REVENUE</span>
                <span className="text-[8px] text-zinc-400 font-semibold font-mono">{stats?.sales.count ?? artworks.filter(a => a.status === 'Sold').length} sold</span>
              </div>
            </div>
          </div>

          {/* The other five metrics */}
          <div className="order-2 sm:order-1 grid grid-cols-3 gap-2 sm:grid-rows-2">
            {/* Achievements */}
            <div className="col-span-2 bg-black border border-white/15 border-t-white/35 rounded-lg p-2.5 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-0.5 hover:border-white/35 hover:shadow-lg transition-all duration-300">
              <div className="relative z-10 flex items-center justify-between mb-0.5">
                <div className="flex items-center gap-1">
                  <svg className="w-2.5 h-2.5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.563.563 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" /></svg>
                  <span className="text-[8px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-300">Achievements</span>
                </div>
                <span className="text-[7px] text-zinc-500 font-semibold font-mono">{achievements.filter(a => a.isVerified).length} verified</span>
              </div>
              <span className="relative z-10 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {stats?.achievements ?? achievements.length}
              </span>
            </div>

            {/* Artworks */}
            <div className="bg-black border border-white/[0.08] border-t-white/20 rounded-lg p-2 flex flex-col justify-between hover:-translate-y-0.5 hover:border-white/25 transition-all duration-200">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[7px] font-mono font-bold uppercase tracking-[0.15em] text-zinc-400">Artworks</span>
                <svg className="w-2 h-2 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" strokeWidth="1.5"/><circle cx="8.5" cy="8.5" r="1.5" strokeWidth="1.5"/><path d="M21 15l-5-5L5 21" strokeWidth="1.5"/></svg>
              </div>
              <p className="text-base sm:text-lg font-bold tracking-tight text-white leading-none">{stats?.total ?? artworks.length}</p>
              <span className="text-[7px] text-zinc-500 font-semibold font-mono tracking-wide mt-0.5">total</span>
            </div>

            {/* Available */}
            <div className="bg-black border border-white/[0.08] border-t-white/20 rounded-lg p-2 flex flex-col justify-between hover:-translate-y-0.5 hover:border-white/25 transition-all duration-200">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[7px] font-mono font-bold uppercase tracking-[0.15em] text-zinc-400">Available</span>
                <svg className="w-2 h-2 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z"/></svg>
              </div>
              <p className="text-base sm:text-lg font-bold tracking-tight text-white leading-none">{artworks.filter(a => a.status === 'Available').length}</p>
              <span className="text-[7px] text-zinc-500 font-semibold font-mono tracking-wide mt-0.5">listed</span>
            </div>

            {/* Sold */}
            <div className="bg-black border border-white/[0.08] border-t-white/20 rounded-lg p-2 flex flex-col justify-between hover:-translate-y-0.5 hover:border-white/25 transition-all duration-200">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[7px] font-mono font-bold uppercase tracking-[0.15em] text-zinc-400">Sold</span>
                <svg className="w-2 h-2 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M5 13l4 4L19 7" /></svg>
              </div>
              <p className="text-base sm:text-lg font-bold tracking-tight text-white leading-none">{stats?.sales.count ?? artworks.filter(a => a.status === 'Sold').length}</p>
              <span className="text-[7px] text-zinc-500 font-semibold font-mono tracking-wide mt-0.5">sold</span>
            </div>

            {/* Avg Price */}
            <div className="bg-black border border-white/[0.08] border-t-white/20 rounded-lg p-2 flex flex-col justify-between hover:-translate-y-0.5 hover:border-white/25 transition-all duration-200">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[7px] font-mono font-bold uppercase tracking-[0.15em] text-zinc-400">Avg.</span>
                <span className="text-[7px] text-zinc-500 font-bold font-mono">₱</span>
              </div>
              <p className="text-sm sm:text-base font-bold tracking-tight text-white leading-none truncate">
                {(stats?.sales?.averagePrice && stats.sales.averagePrice > 0)
                  ? `₱${Math.round(stats.sales.averagePrice).toLocaleString()}`
                  : artworks.some(a => (a.price ?? 0) > 0)
                    ? `₱${Math.round(artworks.filter(a => (a.price ?? 0) > 0).reduce((s, a) => s + (a.price ?? 0), 0) / artworks.filter(a => (a.price ?? 0) > 0).length).toLocaleString()}`
                    : '—'}
              </p>
              <span className="text-[7px] text-zinc-500 font-semibold font-mono tracking-wide mt-0.5">price</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 mb-3 uppercase tracking-wider">By Status</h2>
          {artworks.length === 0 ? (
            <p className="text-sm text-zinc-400">No artworks yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={(stats?.byStatus ?? []).map(s => ({ name: s.status, value: s._count }))}
                  cx="50%" cy="50%" innerRadius={55} outerRadius={90}
                  dataKey="value" stroke="none"
                >
                  {(stats?.byStatus ?? []).map((_, i) => (
                    <Cell key={i} fill={['#18181b', '#10b981', '#3b82f6', '#a1a1aa'][i % 4]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 mb-3 uppercase tracking-wider">By Type</h2>
          {(stats?.byType ?? []).length === 0 ? (
            <p className="text-sm text-zinc-400">No artworks yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={(stats?.byType ?? []).map(t => ({ name: t.type.replace(/_/g, ' '), count: t._count }))}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#18181b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 mb-3 uppercase tracking-wider">Artworks Created</h2>
          {(stats?.artworksByMonth ?? []).length === 0 || (stats?.artworksByMonth ?? []).every(m => m.count === 0) ? (
            <p className="text-sm text-zinc-400">No data yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stats?.artworksByMonth ?? []}>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#18181b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 mb-3 uppercase tracking-wider">Sales Over Time</h2>
          {(stats?.sales.byMonth ?? []).length === 0 || (stats?.sales.byMonth ?? []).every(m => m.sales === 0) ? (
            <p className="text-sm text-zinc-400">No sales yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={stats?.sales.byMonth ?? []}>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => [`₱${Number(v).toLocaleString()}`, 'Sales']} />
                <Line type="monotone" dataKey="sales" stroke="#18181b" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
