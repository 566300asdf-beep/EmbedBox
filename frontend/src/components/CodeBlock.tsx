import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

interface CodeBlockProps {
  title?: string;
  code: string;
  language?: string;
  downloadFilename?: string;
  maxHeightClass?: string;
  actions?: React.ReactNode;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  title,
  code,
  language = 'c',
  downloadFilename,
  maxHeightClass = 'max-h-96',
  actions,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    if (!downloadFilename) return;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-lab-border bg-slate-900 text-slate-100 overflow-hidden shadow-sm">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-slate-800/80 border-b border-slate-700/80 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono uppercase text-[10px] tracking-wider">
            {language}
          </span>
          {title && <span className="text-slate-300 font-medium truncate">{title}</span>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {actions}
          {downloadFilename && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-700/70 hover:bg-slate-600 text-slate-200 transition-colors"
              title={`Download ${downloadFilename}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre
        className={`p-3.5 text-xs leading-relaxed font-mono overflow-auto ${maxHeightClass} text-emerald-100/95`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
};
