import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Clock,
  Cloud,
  CloudOff,
  Command,
  Lock,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { TOOLS_REGISTRY, findToolById } from '../data/toolsRegistry';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { getToolIcon } from '../components/Layout';

export const Dashboard: React.FC = () => {
  const { authenticated, user, domain, openAuthModal } = useAuth();
  const { favorites, recent, presets, vaultItems, toggleFavorite } = useWorkspace();

  const publicTools = TOOLS_REGISTRY.filter((t) => t.access === 'public');
  const privateTool = TOOLS_REGISTRY.find((t) => t.access === 'private');
  const favoriteTools = favorites
    .map((id) => findToolById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t && t.access === 'public'));
  const recentTools = recent
    .map((id) => findToolById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t && t.access === 'public'));

  return (
    <div className="space-y-6">
      {/* Hero & Sync/Isolation Status Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-6 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 w-64 h-64 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-xs font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{domain} · Embedded Lab Suite</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">
              Embedded Developer IT-Tools Workbench
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Register bitfield inspection, CRC C99 codegen, CAN / CAN-FD DBC codec, MCU timer/UART/E24/NTC calculators, OLED/HEX converters, WaveDrom timing studio, and local PDF/Word conversion — all in one workspace. Press{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-lab-card border border-slate-200 dark:border-lab-border font-mono text-xs text-emerald-600 dark:text-emerald-400">
                Ctrl + K
              </kbd>{' '}
              anytime to jump to any tool, preset, or private snippet.
            </p>
          </div>

          {/* Right status metrics card */}
          <div className="grid grid-cols-2 gap-3 shrink-0 min-w-[280px]">
            <div className="rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg/90 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Preset Sync</span>
                {authenticated ? (
                  <Cloud className="w-4 h-4 text-emerald-500" />
                ) : (
                  <CloudOff className="w-4 h-4 text-amber-500" />
                )}
              </div>
              <div className="text-base font-bold">
                {authenticated ? 'Cloud SQLite' : 'Local Only'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {presets.length} saved preset{presets.length === 1 ? '' : 's'}
              </div>
            </div>

            <button
              type="button"
              onClick={openAuthModal}
              className="text-left rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg/90 hover:border-emerald-500/50 p-3.5 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Access Scope</span>
                {authenticated ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-500" />
                )}
              </div>
              <div className="text-base font-bold">
                {authenticated ? user?.username : 'Public Open'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {authenticated ? `${vaultItems.length} private vault item${vaultItems.length === 1 ? '' : 's'}` : 'Sign in for admin vault'}
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Recent tools quick bar */}
      {recentTools.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 mr-1">
            <Clock className="w-3.5 h-3.5" />
            Recently Used:
          </span>
          {recentTools.map((tool) => (
            <Link
              key={tool.id}
              to={tool.path}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-white dark:bg-lab-panel border border-slate-200 dark:border-lab-border hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              {getToolIcon(tool.id, 'w-3.5 h-3.5')}
              <span>{tool.shortName}</span>
            </Link>
          ))}
        </div>
      )}

      {/* Favorites */}
      {favoriteTools.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-amber-400 fill-current" />
              Pinned Favorites
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {favoriteTools.map((tool) => (
              <ToolCard
                key={tool.id}
                tool={tool}
                isFav
                onToggleFav={() => toggleFavorite(tool.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* All Core Public Tools */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Command className="w-3.5 h-3.5 text-emerald-500" />
            All Public Tools (Open Access · No Login Required)
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {publicTools.map((tool) => (
            <ToolCard
              key={tool.id}
              tool={tool}
              isFav={favorites.includes(tool.id)}
              onToggleFav={() => toggleFavorite(tool.id)}
            />
          ))}
        </div>
      </section>

      {/* Private Isolated Space Card */}
      {privateTool && (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-500" />
            Server-Isolated Private Space (Administrator Only)
          </h3>
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-lab-border bg-white/80 dark:bg-lab-panel/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  authenticated
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {authenticated ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold">{privateTool.name}</h4>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                      authenticated
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {authenticated ? 'Unlocked' : 'Protected 401'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {privateTool.description}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {authenticated ? (
                <Link
                  to={privateTool.path}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                >
                  <span>Open Private Vault</span>
                  <ArrowUpRight className="w-4 h-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 hover:opacity-90 text-white dark:text-slate-950 text-xs font-semibold transition-opacity"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Admin Sign In</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

interface ToolCardProps {
  tool: (typeof TOOLS_REGISTRY)[number];
  isFav: boolean;
  onToggleFav: () => void;
}

const ToolCard: React.FC<ToolCardProps> = ({ tool, isFav, onToggleFav }) => {
  return (
    <div className="group rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel hover:border-emerald-500/60 transition-all hover:shadow-lg hover:shadow-emerald-500/5 p-5 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
            {getToolIcon(tool.id, 'w-5 h-5')}
          </div>
          <div className="flex items-center gap-1.5">
            {tool.badge && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-100 dark:bg-lab-card text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-lab-border">
                {tool.badge}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleFav}
              className={`p-1.5 rounded-lg transition-colors ${
                isFav
                  ? 'text-amber-400 bg-amber-500/10'
                  : 'text-slate-400 hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-lab-card'
              }`}
              title={isFav ? 'Remove from favorites' : 'Pin to favorites'}
            >
              <Star className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        <div>
          <Link
            to={tool.path}
            className="text-sm font-semibold group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors"
          >
            {tool.name}
          </Link>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            {tool.description}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-lab-border/70">
        <span className="text-[11px] font-mono text-slate-400">{tool.englishName}</span>
        <Link
          to={tool.path}
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
        >
          <span>Open</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
};
