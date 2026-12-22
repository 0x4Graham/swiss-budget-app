import { CRITERIA, type CommitteeVerdict } from '@/api/committee';
import { ActionBadge } from './ActionBadge';

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-medium text-stone-800">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-stone-600">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
}

/** The chair's reasoning first, then how each role scored the holding. */
export function VerdictDetails({ verdict }: { verdict: CommitteeVerdict }) {
  const chair = verdict.votes.find((v) => v.role === 'chair');
  return (
    <div className="space-y-5 border-t border-stone-200 pt-4">
      {chair && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-medium text-stone-800">Conclusion</h3>
              <p className="mt-1 text-sm text-stone-600">{chair.rating.conclusion}</p>
              {chair.rating.abstainReason && <p className="mt-1 text-sm text-stone-600">{chair.rating.abstainReason}</p>}
            </div>
            <div>
              <h3 className="text-sm font-medium text-stone-800">Strongest case against</h3>
              <p className="mt-1 text-sm text-stone-600">{chair.rating.bearCase}</p>
            </div>
          </div>
          <div className="space-y-4">
            <List title="What would change this view" items={chair.rating.changeMyMind} />
            <List title="Missing information" items={chair.rating.missingInformation} />
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[38rem] text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left text-stone-500">
              <th className="py-2 pr-2 last:pr-0 font-medium">Role</th>
              <th className="py-2 pr-2 last:pr-0 font-medium">View</th>
              <th className="py-2 pr-2 last:pr-0 text-right font-medium">Score</th>
              <th className="py-2 pr-2 last:pr-0 text-right font-medium">Confidence</th>
              {CRITERIA.map((c) => <th key={c} className="py-2 pr-2 last:pr-0 text-right font-medium capitalize">{c}</th>)}
            </tr>
          </thead>
          <tbody className="tabular-nums text-stone-700">
            {verdict.votes.map((v) => (
              <tr key={v.role} className="border-b border-stone-100 last:border-0">
                <td className="py-2 pr-2 last:pr-0 font-medium text-stone-800">{v.name}</td>
                <td className="py-2 pr-2 last:pr-0"><ActionBadge action={v.action} /></td>
                <td className="py-2 pr-2 last:pr-0 text-right">{v.score.toFixed(1)}</td>
                <td className="py-2 pr-2 last:pr-0 text-right">{Math.round(v.confidence * 100)}%</td>
                {CRITERIA.map((c) => <td key={c} className="py-2 pr-2 last:pr-0 text-right">{v.rating[c].score.toFixed(1)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2">
        {verdict.votes.map((v) => (
          <details key={v.role} className="text-sm">
            <summary className="cursor-pointer text-stone-700">{v.name}: reasoning</summary>
            <div className="mt-2 space-y-2 pl-4 text-stone-600">
              <p>{v.rating.conclusion}</p>
              {v.rating.abstainReason && <p>{v.rating.abstainReason}</p>}
              {CRITERIA.map((c) => (
                <p key={c}><span className="font-medium capitalize text-stone-700">{c}:</span> {v.rating[c].rationale}</p>
              ))}
              <p><span className="font-medium text-stone-700">Case against:</span> {v.rating.bearCase}</p>
            </div>
          </details>
        ))}
      </div>

      {verdict.notes && <p className="whitespace-pre-wrap text-sm text-stone-600"><span className="font-medium text-stone-700">Your notes:</span> {verdict.notes}</p>}
      <p className="text-xs text-stone-500">Rated by {verdict.modelId}. A role takes no view when its confidence is below 50%.</p>
    </div>
  );
}
