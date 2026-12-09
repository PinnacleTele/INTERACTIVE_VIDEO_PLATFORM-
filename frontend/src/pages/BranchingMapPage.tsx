import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Card, Chip, Typography, Button } from '@mui/material';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import { useCan } from '../components/hooks';

interface Node { id: string; title: string; status: string; position: { x: number; y: number } | null; thumbnailUrl: string | null; durationSec: number }
interface Edge { from: string; to: string; overlayId: string; label: string }

const W = 200, H = 150;

/** Overview of all interactive videos and the branches between them (jumpToHypervideo actions). Drag nodes to arrange. */
export default function BranchingMapPage() {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const drag = useRef<{ id: string; ox: number; oy: number; moved: boolean } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const rel = (e: React.PointerEvent) => { const r = boardRef.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const canEdit = useCan('EDITOR');
  const nav = useNavigate();

  useEffect(() => {
    api.get('/projects/map').then((r) => {
      setEdges(r.data.edges);
      setNodes(r.data.nodes.map((n: Node, i: number) => ({ ...n, position: n.position ?? { x: 40 + (i % 4) * 260, y: 40 + Math.floor(i / 4) * 220 } })));
    });
  }, []);

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = rel(e);
    const n0 = nodes.find((x) => x.id === d.id)!;
    const nx = Math.max(0, p.x - d.ox), ny = Math.max(0, p.y - d.oy);
    if (!d.moved && Math.hypot(nx - n0.position!.x, ny - n0.position!.y) < 4) return;
    d.moved = true;
    setNodes((ns) => ns.map((n) => (n.id === d.id ? { ...n, position: { x: nx, y: ny } } : n)));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) { nav(canEdit ? `/projects/${d.id}/edit` : `/projects/${d.id}/analytics`); return; }
    const n = nodes.find((x) => x.id === d.id);
    if (n && canEdit) api.put(`/projects/${n.id}`, { mapPosition: n.position });
  };

  const center = (id: string) => { const n = nodes.find((x) => x.id === id); return n?.position ? { x: n.position.x + W / 2, y: n.position.y + H / 2 } : { x: 0, y: 0 }; };
  const width = Math.max(1000, ...nodes.map((n) => (n.position?.x ?? 0) + W + 40));
  const height = Math.max(600, ...nodes.map((n) => (n.position?.y ?? 0) + H + 40));

  return (
    <>
      <PageHeader title="Branching Map" subtitle="How your interactive videos link to each other. Drag to arrange, click to open." actions={<Button onClick={() => nav('/projects?new=1')} variant="contained">New interactive video</Button>} />
      <Card sx={{ overflow: 'auto', height: 'calc(100vh - 210px)' }}>
        <Box ref={boardRef} sx={{ position: 'relative', width, height, backgroundImage: 'radial-gradient(circle, rgba(127,127,127,.25) 1px, transparent 1px)', backgroundSize: '20px 20px' }}
          onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
          <svg width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#ff7043" /></marker></defs>
            {edges.map((e, i) => {
              const a = center(e.from), b = center(e.to);
              const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
              const ex = b.x - (dx / len) * (W / 2 + 6), ey = b.y - (dy / len) * (H / 2 + 6);
              const mx = (a.x + ex) / 2 - dy * 0.1, my = (a.y + ey) / 2 + dx * 0.1;
              return (
                <g key={i}>
                  <path d={`M ${a.x} ${a.y} Q ${mx} ${my} ${ex} ${ey}`} stroke="#ff7043" strokeWidth={2} fill="none" markerEnd="url(#arrow)" />
                  {e.label && <text x={mx} y={my} fontSize={11} fill="#ff7043" textAnchor="middle">{e.label.slice(0, 24)}</text>}
                </g>
              );
            })}
          </svg>
          {nodes.map((n) => (
            <Card key={n.id} onPointerDown={(e) => { const p = rel(e); drag.current = { id: n.id, ox: p.x - n.position!.x, oy: p.y - n.position!.y, moved: false }; }}
              sx={{ position: 'absolute', left: n.position!.x, top: n.position!.y, width: W, height: H, cursor: 'grab', userSelect: 'none', boxShadow: 3, '& *': { pointerEvents: 'none' } }}>
              <Box sx={{ height: 100, bgcolor: '#111', backgroundImage: n.thumbnailUrl ? `url("${n.thumbnailUrl}")` : undefined, backgroundSize: 'cover', backgroundPosition: 'center', position: 'relative' }}>
                <Chip size="small" label={n.status === 'PUBLISHED' ? 'Published' : 'Draft'} color={n.status === 'PUBLISHED' ? 'success' : 'default'} sx={{ position: 'absolute', top: 6, left: 6, height: 20, bgcolor: n.status === 'PUBLISHED' ? undefined : 'rgba(255,255,255,.85)' }} />
              </Box>
              <Typography variant="subtitle2" sx={{ p: 1 }} noWrap>{n.title}</Typography>
            </Card>
          ))}
          {nodes.length === 0 && <Typography sx={{ p: 4 }} color="text.secondary">No interactive videos yet.</Typography>}
        </Box>
      </Card>
    </>
  );
}
