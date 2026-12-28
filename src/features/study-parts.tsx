import { useState, type ReactNode } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { Button, Collapsible, TextField, toast } from '../components/ui';
import { parseCheck } from '../lib/study';
import type { NoteCheck } from '../lib/types';

/** Pieces shared by Weekly study and Deep dive. */

export function Bar({ value, target, label }: { value: number; target?: number; label: string }) {
  return (
    <div role="img" aria-label={`${label}: ${value}%${target === undefined ? '' : `, suggested by today ${target}%`}`} className="relative h-2.5 rounded-full bg-sage-soft">
      <span className="absolute inset-y-0 left-0 rounded-full bg-sage-strong transition-[width] duration-500" style={{ width: `${Math.min(100, value)}%` }} />
      {target !== undefined && <span className="absolute -inset-y-1 w-[3px] rounded-full bg-clay" style={{ left: `calc(${Math.min(100, target)}% - ${target > 50 ? 3 : 0}px)` }} />}
    </div>
  );
}

export const H = ({ children }: { children: ReactNode }) => <h2 className="font-serif text-[24px] leading-snug">{children}</h2>;

export function Row({ kicker, title, text, foot, onClick, testid }: { kicker: string; title: string; text: string; foot?: string; onClick: () => void; testid?: string }) {
  return (
    <button onClick={onClick} data-testid={testid} className="lift w-full h-full text-left rounded-[24px] bg-surface border border-line/60 shadow-soft p-4 sm:p-5 hover:border-sage/40">
      <span className="block text-[13px] text-ink-3">{kicker}</span>
      <span className="block font-serif text-[20px] leading-snug mt-0.5 mb-1">{title}</span>
      <span className="block text-[15px] text-ink-2">{text}</span>
      {foot && <span className="block text-[13px] text-ink-3 mt-2">For: {foot}</span>}
    </button>
  );
}

export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-sage-soft text-sage-strong text-sm font-medium">
      <ExternalLink className="size-4" aria-hidden /> {children}
    </a>
  );
}

export function CopyButton({ text, children, onCopied }: { text: string; children: ReactNode; onCopied?: () => void }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast('Copied');
          onCopied?.();
        } catch {
          toast('Copying is blocked here. Select the text instead.');
        }
      }}
    >
      <Copy className="size-4" /> {children}
    </Button>
  );
}

/** What a check found: corrections, gaps, and a harder question. */
export function CheckResult({ c, corrected }: { c: NoteCheck; corrected?: string }) {
  return (
    <div className="mt-4 space-y-3">
      {c.corrections.map((x, i) => (
        <div key={i} className="rounded-2xl bg-clay-soft px-4 py-3 text-[15px] space-y-1">
          <p>
            <span className="font-medium">You wrote:</span> {x.wrote}
          </p>
          <p>
            <span className="font-medium">Correct:</span> {x.fix}
          </p>
          {x.why && <p className="text-ink-2">{x.why}</p>}
        </div>
      ))}
      {c.missing.length > 0 && (
        <div>
          <p className="font-medium">Still to cover</p>
          <ul className="list-disc pl-5 text-[15px] text-ink-2 space-y-1 mt-1">
            {c.missing.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {c.corrected && (
        <Collapsible title={c.score === null && !c.corrections.length ? 'Claude’s reply' : (corrected ?? 'Corrected notes')}>
          <p className="whitespace-pre-wrap break-words text-[15px]">{c.corrected}</p>
        </Collapsible>
      )}
      {c.next && (
        <p>
          <span className="font-medium">Think about this next:</span> {c.next}
        </p>
      )}
    </div>
  );
}

export function ClaudeCheck({ prompt, holds, photos, onSave }: { prompt: string; holds: string; photos?: boolean; onSave: (c: NoteCheck) => Promise<void> | void }) {
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="mt-4 rounded-2xl bg-surface-2/60 p-4 space-y-4">
      <ol className="list-decimal pl-5 space-y-1.5 text-[15px]">
        <li>Copy the request. It holds {holds}, and nothing else from Grounded.</li>
        <li>Paste it into Claude and send it.{photos && ' Attach your photos there too. Tap a photo above to download it.'}</li>
        <li>Copy Claude’s reply and paste it below.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={prompt}>Copy the request</CopyButton>
        <OutLink href="https://claude.ai/new">Open Claude</OutLink>
      </div>
      <Collapsible title="See the request">
        <p className="whitespace-pre-wrap break-words text-[14px] select-all">{prompt}</p>
      </Collapsible>
      <TextField multiline rows={4} label="Claude’s reply" value={reply} onChange={setReply} />
      {error && <p role="alert">{error}</p>}
      <Button
        onClick={() => {
          try {
            void onSave(parseCheck(reply));
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Save the corrections
      </Button>
    </div>
  );
}
