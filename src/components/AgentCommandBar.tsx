import { useState, type FormEvent } from 'react';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import type { AgentCommandResponse } from '../types/flight';

interface AgentCommandBarProps {
  geminiConfigured: boolean;
  onSendCommand: (instruction: string) => Promise<AgentCommandResponse>;
}

const EXAMPLE_PROMPTS = [
  'Watch Porto under €80 return in 25 days (direct only)',
  'Set my daily Dublin scan to 08:00 every morning',
  'Which scanned flight from Dublin gives the best value right now?',
];

export function AgentCommandBar({ geminiConfigured, onSendCommand }: AgentCommandBarProps) {
  const [instruction, setInstruction] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = instruction.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const result = await onSendCommand(trimmed);
      setLastReply(result.reply);
      setInstruction('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach flight agent.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Flight Scanner AI Agent</h2>
        </div>
        <span className="text-xs text-slate-500">
          Add DUB routes, adjust daily schedule, or ask about scanned 1-adult fares
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <label htmlFor="agent-instruction" className="sr-only">
          Instruction for Dublin Flight Scanner AI Agent
        </label>
        <input
          id="agent-instruction"
          type="text"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={!geminiConfigured || submitting}
          placeholder='e.g. "Watch Milan and Prague under €90 return leaving in 3 weeks"'
          className="flex-1 h-10 px-3.5 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E] disabled:bg-slate-50 disabled:text-slate-400"
        />
        <button
          type="submit"
          disabled={!geminiConfigured || submitting || !instruction.trim()}
          className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Working</span>
            </>
          ) : (
            <>
              <span>Instruct Agent</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span>Try:</span>
        {EXAMPLE_PROMPTS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={!geminiConfigured || submitting}
            onClick={() => setInstruction(sample)}
            className="text-left text-slate-600 hover:text-[#0F766E] underline underline-offset-2 decoration-slate-300 hover:decoration-[#0F766E] transition-colors disabled:opacity-50"
          >
            {sample}
          </button>
        ))}
      </div>

      {error && (
        <p className="text-xs text-red-700 pt-1" role="alert">
          {error}
        </p>
      )}

      {lastReply && !error && (
        <div className="pt-3 border-t border-slate-100 text-sm text-slate-700 leading-relaxed">
          <span className="font-medium text-slate-900 mr-2">Agent:</span>
          {lastReply}
        </div>
      )}
    </section>
  );
}
