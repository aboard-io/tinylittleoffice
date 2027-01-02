/** A thing to be grouped. */
export interface ClusterVertex {
  id: string;
}

/** A tie between two things, and how strong it is. */
export interface ClusterEdge {
  from: string;
  to: string;
  weight?: number;
}

/** A group, and how many ties are inside it and out of it. */
export interface Cluster {
  id: number;
  vertices: string[];
  internalEdges: number;
  externalEdges: number;
}

/** The groups, which one each thing is in, and how well they part. */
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
