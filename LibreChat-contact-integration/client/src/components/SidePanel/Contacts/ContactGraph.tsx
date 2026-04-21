// client/src/components/SidePanel/Contacts/ContactGraph.tsx
import { useMemo, useCallback, useRef, useEffect } from 'react';
import { useAllContactsQuery } from '~/data-provider/Contacts/queries';

import type { Contact } from '~/data-provider/Contacts/queries';

interface GraphNode {
  id: string;
  name: string;
  company: string;
  role: string;
  val: number;
  color: string;
}

interface GraphLink {
  source: string;
  target: string;
  label: string;
}

interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

const PALETTE = [
  '#6366f1', '#f43f5e', '#10b981', '#f59e0b', '#8b5cf6',
  '#ec4899', '#14b8a6', '#f97316', '#06b6d4', '#84cc16',
];

const buildGraph = (contacts: Contact[]): GraphData => {
  const companyMap = new Map<string, string[]>();
  const attrLinks: GraphLink[] = [];
  const companyColors = new Map<string, string>();
  let colorIdx = 0;

  for (const c of contacts) {
    const company = c.company?.trim();
    if (company) {
      if (!companyMap.has(company)) companyMap.set(company, []);
      companyMap.get(company)!.push(c._id);
      if (!companyColors.has(company)) {
        companyColors.set(company, PALETTE[colorIdx % PALETTE.length]);
        colorIdx++;
      }
    }
  }

  // Build attribute-based links
  const attrIndex = new Map<string, string[]>();
  for (const c of contacts) {
    if (!c.attributes) continue;
    for (const [key, val] of Object.entries(c.attributes)) {
      if (!val) continue;
      const attrKey = `${key}:${val}`;
      if (!attrIndex.has(attrKey)) attrIndex.set(attrKey, []);
      attrIndex.get(attrKey)!.push(c._id);
    }
  }

  for (const [label, ids] of attrIndex.entries()) {
    if (ids.length < 2) continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        attrLinks.push({ source: ids[i], target: ids[j], label });
      }
    }
  }

  // Build company-based links
  const companyLinks: GraphLink[] = [];
  for (const [company, ids] of companyMap.entries()) {
    if (ids.length < 2) continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        companyLinks.push({ source: ids[i], target: ids[j], label: company });
      }
    }
  }

  const nodes: GraphNode[] = contacts.map((c) => ({
    id: c._id,
    name: c.name,
    company: c.company ?? '',
    role: c.role ?? '',
    val: 4,
    color: companyColors.get(c.company?.trim() ?? '') ?? '#64748b',
  }));

  const linkSet = new Set<string>();
  const links: GraphLink[] = [];
  for (const link of [...companyLinks, ...attrLinks]) {
    const key = [link.source, link.target].sort().join('::');
    if (linkSet.has(key)) continue;
    linkSet.add(key);
    links.push(link);
  }

  return { nodes, links };
};

export default function ContactGraph({ onSelectContact }: { onSelectContact: (c: Contact) => void }) {
  const { data, isLoading } = useAllContactsQuery();
  const contacts = data?.contacts ?? [];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<(GraphNode & { x: number; y: number; vx: number; vy: number })[]>([]);
  const linksRef = useRef<GraphLink[]>([]);
  const animRef = useRef<number>(0);
  const hoveredRef = useRef<string | null>(null);
  const dimensionsRef = useRef({ width: 0, height: 0 });

  const graphData = useMemo(() => (contacts.length > 0 ? buildGraph(contacts) : null), [contacts]);

  // Initialize simulation nodes with positions
  useEffect(() => {
    if (!graphData || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.parentElement?.getBoundingClientRect();
    const w = rect?.width ?? 400;
    const h = rect?.height ?? 400;
    canvas.width = w * 2;
    canvas.height = h * 2;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    dimensionsRef.current = { width: w, height: h };

    nodesRef.current = graphData.nodes.map((n) => ({
      ...n,
      x: w / 2 + (Math.random() - 0.5) * w * 0.6,
      y: h / 2 + (Math.random() - 0.5) * h * 0.6,
      vx: 0,
      vy: 0,
    }));
    linksRef.current = graphData.links;

    // Run simple force simulation
    const nodeMap = new Map(nodesRef.current.map((n) => [n.id, n]));
    let ticksLeft = 200;

    const tick = () => {
      const nodes = nodesRef.current;
      const { width, height } = dimensionsRef.current;
      const cx = width / 2;
      const cy = height / 2;

      // Center gravity
      for (const n of nodes) {
        n.vx += (cx - n.x) * 0.001;
        n.vy += (cy - n.y) * 0.001;
      }

      // Repulsion
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[j].x - nodes[i].x;
          const dy = nodes[j].y - nodes[i].y;
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          const force = 800 / (dist * dist);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          nodes[i].vx -= fx;
          nodes[i].vy -= fy;
          nodes[j].vx += fx;
          nodes[j].vy += fy;
        }
      }

      // Attraction along links
      for (const link of linksRef.current) {
        const a = nodeMap.get(link.source as string);
        const b = nodeMap.get(link.target as string);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const force = (dist - 80) * 0.005;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      // Apply velocity with damping
      for (const n of nodes) {
        n.vx *= 0.85;
        n.vy *= 0.85;
        n.x += n.vx;
        n.y += n.vy;
        n.x = Math.max(30, Math.min(width - 30, n.x));
        n.y = Math.max(30, Math.min(height - 30, n.y));
      }

      // Draw
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(2, 2);
      ctx.clearRect(0, 0, width, height);

      // Draw links
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      for (const link of linksRef.current) {
        const a = nodeMap.get(link.source as string);
        const b = nodeMap.get(link.target as string);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Draw nodes
      for (const n of nodes) {
        const isHovered = hoveredRef.current === n.id;
        const radius = isHovered ? 18 : 14;

        // Glow
        if (isHovered) {
          ctx.shadowColor = n.color;
          ctx.shadowBlur = 12;
        }

        // Circle
        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.fill();
        ctx.shadowBlur = 0;

        // Initials
        const initials = n.name
          .split(' ')
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('');
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${isHovered ? 11 : 9}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, n.x, n.y);

        // Name below node
        if (isHovered) {
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '11px Inter, system-ui, sans-serif';
          ctx.fillText(n.name, n.x, n.y + radius + 14);
          if (n.company) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = '10px Inter, system-ui, sans-serif';
            ctx.fillText(n.company, n.x, n.y + radius + 26);
          }
        }
      }

      ctx.restore();

      if (ticksLeft > 0) {
        ticksLeft--;
        animRef.current = requestAnimationFrame(tick);
      }
    };

    animRef.current = requestAnimationFrame(tick);

    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [graphData]);

  // Mouse interaction
  const findNodeAt = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const n of nodesRef.current) {
      const dx = n.x - x;
      const dy = n.y - y;
      if (dx * dx + dy * dy < 18 * 18) return n;
    }
    return null;
  }, []);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const node = findNodeAt(e.clientX, e.clientY);
      const newHovered = node?.id ?? null;
      if (newHovered !== hoveredRef.current) {
        hoveredRef.current = newHovered;
        const canvas = canvasRef.current;
        if (canvas) canvas.style.cursor = newHovered ? 'pointer' : 'default';
        // Trigger one redraw frame
        if (animRef.current) cancelAnimationFrame(animRef.current);
        const nodeMap = new Map(nodesRef.current.map((n) => [n.id, n]));
        const ctx = canvas?.getContext('2d');
        if (!ctx || !canvas) return;
        const { width, height } = dimensionsRef.current;
        ctx.save();
        ctx.scale(2, 2);
        ctx.clearRect(0, 0, width, height);

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        for (const link of linksRef.current) {
          const a = nodeMap.get(link.source as string);
          const b = nodeMap.get(link.target as string);
          if (!a || !b) continue;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }

        for (const n of nodesRef.current) {
          const isHovered = hoveredRef.current === n.id;
          const radius = isHovered ? 18 : 14;
          if (isHovered) {
            ctx.shadowColor = n.color;
            ctx.shadowBlur = 12;
          }
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = n.color;
          ctx.fill();
          ctx.shadowBlur = 0;
          const initials = n.name.split(' ').slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${isHovered ? 11 : 9}px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(initials, n.x, n.y);
          if (isHovered) {
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '11px Inter, system-ui, sans-serif';
            ctx.fillText(n.name, n.x, n.y + radius + 14);
            if (n.company) {
              ctx.fillStyle = '#94a3b8';
              ctx.font = '10px Inter, system-ui, sans-serif';
              ctx.fillText(n.company, n.x, n.y + radius + 26);
            }
          }
        }
        ctx.restore();
      }
    },
    [findNodeAt],
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      const node = findNodeAt(e.clientX, e.clientY);
      if (!node) return;
      const contact = contacts.find((c) => c._id === node.id);
      if (contact) onSelectContact(contact);
    },
    [findNodeAt, contacts, onSelectContact],
  );

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-text-secondary">
        Loading graph…
      </div>
    );
  }

  if (contacts.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-text-secondary">
        Add contacts to see your network graph.
      </div>
    );
  }

  // Collect unique companies for the legend
  const companies = [...new Set(contacts.map((c) => c.company?.trim()).filter(Boolean))] as string[];
  const companyColorMap = new Map<string, string>();
  let cIdx = 0;
  for (const co of companies) {
    companyColorMap.set(co, PALETTE[cIdx % PALETTE.length]);
    cIdx++;
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div
        className="relative flex-1 overflow-hidden rounded-lg border border-border-light bg-surface-secondary"
        style={{ minHeight: 250 }}
      >
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onClick={handleClick}
          className="h-full w-full"
        />
      </div>

      {/* Legend */}
      {companies.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2 px-1">
          {companies.slice(0, 8).map((co) => (
            <div key={co} className="flex items-center gap-1 text-xs text-text-secondary">
              <span
                className="inline-block size-2.5 rounded-full"
                style={{ backgroundColor: companyColorMap.get(co) }}
              />
              <span className="truncate" style={{ maxWidth: 80 }}>
                {co}
              </span>
            </div>
          ))}
          {companies.length > 8 && (
            <span className="text-xs text-text-tertiary">+{companies.length - 8} more</span>
          )}
        </div>
      )}
    </div>
  );
}
