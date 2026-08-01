import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import type { PedigreeNode } from '@/hooks/useGenealogy';

function nodeLabel(n: PedigreeNode | null): string {
  if (!n) return 'Desconocido';
  return n.name || n.officialTag || n.privateTag || 'Sin nombre';
}

function PedigreeCell({ node, farmId }: { node: PedigreeNode | null; farmId?: string }) {
  const isMale = node?.sex === 'MALE';
  const isFemale = node?.sex === 'FEMALE';
  const inner = (
    <div
      className={cn(
        'rounded-md border px-2 py-1.5 text-xs leading-tight h-full flex flex-col justify-center min-w-[110px]',
        !node && 'border-dashed border-border bg-muted/30 text-muted-foreground',
        isMale && 'border-blue-300 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800',
        isFemale && 'border-pink-300 bg-pink-50 dark:bg-pink-900/20 dark:border-pink-800',
        node && !isMale && !isFemale && 'border-border bg-card',
      )}
    >
      <span className="font-semibold text-foreground truncate">{nodeLabel(node)}</span>
      {node?.breed && <span className="text-[10px] text-muted-foreground truncate">{node.breed}</span>}
      {node?.officialTag && <span className="text-[10px] text-muted-foreground truncate">#{node.officialTag}</span>}
    </div>
  );
  if (node?.id && farmId) {
    return (
      <Link to={`/farms/${farmId}/animals/${node.id}`} className="block h-full hover:opacity-80 transition-opacity">
        {inner}
      </Link>
    );
  }
  return inner;
}

/** Render recursivo tipo bracket: el animal a la izquierda, ancestros expandiéndose a la derecha. */
function Bracket({ node, depth, farmId }: { node: PedigreeNode | null; depth: number; farmId?: string }) {
  if (depth === 0) {
    return (
      <div className="flex items-stretch py-0.5">
        <PedigreeCell node={node} farmId={farmId} />
      </div>
    );
  }
  return (
    <div className="flex items-stretch">
      <div className="flex flex-col justify-center pr-2">
        <PedigreeCell node={node} farmId={farmId} />
      </div>
      <div className="flex flex-col justify-center gap-0.5 border-l border-border pl-2">
        <Bracket node={node?.sire ?? null} depth={depth - 1} farmId={farmId} />
        <Bracket node={node?.dam ?? null} depth={depth - 1} farmId={farmId} />
      </div>
    </div>
  );
}

export function PedigreeTree({
  tree,
  inbreeding,
  generations = 4,
  farmId,
}: {
  tree: PedigreeNode;
  inbreeding?: { percent: number; complete: boolean };
  generations?: number;
  farmId?: string;
}) {
  const F = inbreeding?.percent ?? 0;
  const risk = F >= 12.5 ? 'high' : F >= 6.25 ? 'medium' : 'low';
  const riskColor =
    risk === 'high'
      ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400'
      : risk === 'medium'
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400'
        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400';
  const riskLabel = risk === 'high' ? 'Alta' : risk === 'medium' ? 'Moderada' : 'Baja';

  return (
    <div className="space-y-3">
      {inbreeding && (
        <div className="flex flex-wrap items-center gap-3">
          <div className={cn('inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium', riskColor)}>
            <span>Consanguinidad (Wright F): {F}%</span>
            <span className="text-[11px] opacity-80">· {riskLabel}</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-300" /> Macho</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-pink-300" /> Hembra</span>
          </div>
        </div>
      )}
      <div className="overflow-x-auto pb-2">
        <Bracket node={tree} depth={generations} farmId={farmId} />
      </div>
    </div>
  );
}
