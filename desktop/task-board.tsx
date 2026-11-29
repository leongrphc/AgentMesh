import type { AgentTask, TaskStatus } from "../src/core/contracts.js";

export function TaskGraph({ tasks, selected, onSelect }: {
  tasks: Array<AgentTask & { status?: TaskStatus }>;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  if (!tasks.length || tasks.length > 100) return null;
  const known = new Map(tasks.map((task) => [task.id, task]));
  const ranks = new Map<string, number>();
  const visiting = new Set<string>();
  function rank(id: string): number {
    if (ranks.has(id)) return ranks.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const parents = known.get(id)?.dependsOn.filter((parent) => known.has(parent)) ?? [];
    const value = parents.length ? Math.max(...parents.map(rank)) + 1 : 0;
    ranks.set(id, value); visiting.delete(id); return value;
  }
  const slots = new Map<number, number>();
  const positions = new Map(tasks.map((task) => {
    const column = rank(task.id);
    const row = slots.get(column) ?? 0;
    slots.set(column, row + 1);
    return [task.id, { x: 15 + column * 205, y: 15 + row * 65 }];
  }));
  const width = Math.max(...[...positions.values()].map((p) => p.x)) + 190;
  const height = Math.max(...[...positions.values()].map((p) => p.y)) + 65;
  return <div className="graph-scroll"><svg className="task-graph" width={width} height={height} role="group" aria-label="Görev bağımlılıkları">
    {tasks.flatMap((task) => task.dependsOn.filter((id) => positions.has(id)).map((parent) => {
      const a = positions.get(parent)!, b = positions.get(task.id)!;
      return <path key={`${parent}:${task.id}`} d={`M ${a.x + 170} ${a.y + 21} C ${a.x + 187} ${a.y + 21}, ${b.x - 17} ${b.y + 21}, ${b.x} ${b.y + 21}`} />;
    }))}
    {tasks.map((task) => {
      const point = positions.get(task.id)!;
      const cls = [
        selected === task.id ? "graph-selected" : "",
        task.status ? `status-${task.status}` : "",
      ].filter(Boolean).join(" ");
      return <g key={task.id} transform={`translate(${point.x},${point.y})`} tabIndex={0} role="button" aria-label={`${task.title}, önce: ${task.dependsOn.join(", ") || "bağımsız"}`} onClick={() => onSelect(task.id)} onKeyDown={(event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); onSelect(task.id); } }}>
        <title>{task.title}</title><rect width={170} height={43} rx={5} className={cls} /><text x={12} y={18}>{task.title.length > 23 ? task.title.slice(0, 21) + "…" : task.title}</text><text className="graph-agent" x={12} y={32}>{task.agentId}</text>
      </g>;
    })}
  </svg></div>;
}
