export interface ClusterVertex {
  id: string;
}

export interface ClusterEdge {
  from: string;
  to: string;
  weight?: number;
}

export interface Cluster {
  id: number;
  vertices: string[];
  internalEdges: number;
  externalEdges: number;
}

export interface ClusterResult {
  clusters: Cluster[];
  membership: Record<string, number>;
  cutEdges: number;
  totalEdges: number;
  modularity: number;
}

export function connectedComponents(
  vertices: readonly (string | ClusterVertex)[],
  edges: readonly ClusterEdge[],
): string[][];

export function clusterMap(
  vertices: readonly (string | ClusterVertex)[],
  edges: readonly ClusterEdge[],
  opts?: { maxIterations?: number },
): ClusterResult;
