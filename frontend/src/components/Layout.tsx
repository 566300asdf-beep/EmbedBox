import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  Binary,
  Car,
  Cloud,
  CloudOff,
  Cpu,
  FileText,
  Home,
  Image as ImageIcon,
  Lock,
  Menu,
  Moon,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { TOOLS_REGISTRY, ToolDefinition } from '../data/toolsRegistry';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { CommandPalette } from './CommandPalette';
import { AuthModal } from './AuthModal';

export function getToolIcon(toolId: string, className = 'w-4 h-4') {
  switch (toolId) {
    case 'register-editor':
      return <Binary className={className} />;
    case 'crc-calculator':
      return <ShieldCheck className={className} />;
    case 'can-codec':
      return <Car className={className} />;
    case 'hardware-calc':
      return <Sliders className={className} />;
    case 'asset-converter':
      return <ImageIcon className={className} />;
    case 'wavedrom-editor':
      return <Activity className={className} />;
    case 'doc-convert':
      return <FileText className={className} />;
    case 'private-vault':
      return <Shield className={className} />;
    default:
      return <Cpu className={className} />;
  }
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const { authenticated, user, domain, openAuthModal } = useAuth();
  const { theme, toggleTheme, favorites, toggleFavorite, recordRecent, syncing } = useWorkspace();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Track recent tools on route navigation
  const activeTool = TOOLS_REGISTRY.find((t) => location.pathname.startsWith(t.path));
  useEffect(() => {
    if (activeTool && activeTool.access === 'public') {
      recordRecent(activeTool.id);
    }
    setMobileMenuOpen(false);
  }, [activeTool, recordRecent]);

  const categories: ToolDefinition['category'][] = [
    'Embedded Core',
    'Hardware & Assets',
    'Documents',
    'Private Space',
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand header */}
      <div className="px-4 py-4 border-b border-slate-200 dark:border-lab-border flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 flex items-center justify-center text-slate-950 shadow-lg shadow-emerald-500/20">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight flex items-center gap-1.5">
              <span>EmbedBox</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                v1.0
              </span>
            </div>
            <div className="text-[11px] text-slate-500 font-mono truncate max-w-[150px]">
              {domain}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-lab-card"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Ctrl+K trigger */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg hover:border-emerald-500/60 text-slate-500 dark:text-slate-400 text-xs transition-colors"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-emerald-500" />
            <span>Search tools & presets...</span>
          </span>
          <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-lab-card border border-slate-200 dark:border-lab-border font-mono text-[10px]">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        <div>
          <Link
            to="/"
            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
              location.pathname === '/'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-lab-card'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>Workspace Overview</span>
          </Link>
        </div>

        {categories.map((cat) => {
          const catTools = TOOLS_REGISTRY.filter((t) => t.category === cat);
          return (
            <div key={cat} className="space-y-1">
              <div className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>{cat}</span>
                {cat === 'Private Space' && !authenticated && (
                  <span className="text-[10px] text-amber-500 font-normal">Admin</span>
                )}
              </div>
              {catTools.map((tool) => {
                const isActive = location.pathname.startsWith(tool.path);
                const isFav = favorites.includes(tool.id);
                const isLocked = tool.access === 'private' && !authenticated;
                return (
                  <div
                    key={tool.id}
                    className={`group flex items-center justify-between rounded-xl transition-colors ${
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-lab-card border border-transparent'
                    }`}
                  >
                    <Link
                      to={tool.path}
                      className="flex-1 flex items-center gap-2.5 px-3 py-2 text-xs font-medium min-w-0"
                    >
                      <span className={isActive ? 'text-emerald-500' : 'text-slate-400'}>
                        {getToolIcon(tool.id)}
                      </span>
                      <span className="truncate">{tool.shortName}</span>
                    </Link>
                    <div className="pr-2 flex items-center gap-1">
                      {isLocked ? (
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                      ) : (
                        tool.access === 'public' && (
                          <button
                            type="button"
                            onClick={() => toggleFavorite(tool.id)}
                            className={`p-1 rounded transition-opacity ${
                              isFav
                                ? 'text-amber-400 opacity-100'
                                : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:text-amber-400'
                            }`}
                            title={isFav ? 'Remove from favorites' : 'Pin to dashboard'}
                          >
                            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Bottom auth & sync card */}
      <div className="p-3 border-t border-slate-200 dark:border-lab-border">
        <button
          type="button"
          onClick={openAuthModal}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors ${
            authenticated
              ? 'bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/15'
              : 'bg-slate-50 dark:bg-lab-card border-slate-200 dark:border-lab-border hover:border-amber-500/40'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                authenticated
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-500'
              }`}
            >
              {authenticated ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {authenticated ? `${user?.username} · Cloud Sync` : 'Local Mode · Admin Login'}
              </div>
              <div className="text-[10px] text-slate-500 truncate">
                {authenticated
                  ? syncing
                    ? 'Syncing with SQLite...'
                    : 'SQLite cloud sync active'
                  : 'Public tools open · Sign in for sync'}
              </div>
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-lab-bg text-slate-900 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-950/60 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="w-68 max-w-[82vw] h-full bg-white dark:bg-lab-panel border-r border-slate-200 dark:border-lab-border">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-14 px-4 lg:px-6 border-b border-slate-200 dark:border-lab-border bg-white/85 dark:bg-lab-panel/85 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-lab-card"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold truncate">
                {activeTool ? activeTool.name : 'EmbedBox Developer Workbench'}
              </h1>
              {activeTool && (
                <p className="hidden sm:block text-[11px] text-slate-500 truncate">
                  {activeTool.englishName}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg hover:border-emerald-500/60 text-xs text-slate-500 transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-emerald-500" />
              <span>Quick Search</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-lab-card text-[10px] font-mono border border-slate-200 dark:border-lab-border">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card text-slate-500 dark:text-slate-300 transition-colors"
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to oscilloscope dark theme'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={openAuthModal}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                authenticated
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                  : 'bg-slate-900 dark:bg-emerald-600 text-white border-transparent hover:opacity-90'
              }`}
            >
              {authenticated ? <ShieldCheck className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{authenticated ? user?.username : 'Admin Login'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 bg-lab-grid">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <AuthModal />
    </div>
  );
};
