"""Explicit skeleton-to-graph reconstruction and traversal module.

Deliberately avoids NetworkX for the core traversal so the adjacency-list
construction, 8-connected neighbor inspection, degree classification, BFS,
and weighted Dijkstra shortest-path algorithms are transparent and inspectable.
"""

from __future__ import annotations

import heapq
import math
from collections import deque
from typing import Dict, List, Optional, Tuple

import numpy as np

Pixel = Tuple[int, int]  # (y, x)


class RouteGraph:
    """8-connected pixel graph built from a 1-pixel-wide binary skeleton."""

    OFFSETS: Tuple[Tuple[int, int], ...] = (
        (-1, -1), (-1, 0), (-1, 1),
        (0, -1),           (0, 1),
        (1, -1),  (1, 0),  (1, 1),
    )

    def __init__(self, skeleton: np.ndarray) -> None:
        self.skeleton = skeleton.astype(bool)
        self.h, self.w = self.skeleton.shape
        self.graph: Dict[Pixel, List[Pixel]] = self._build_graph()
        self.edge_count: int = sum(len(nbrs) for nbrs in self.graph.values()) // 2
        self._nodes_arr: Optional[np.ndarray] = None
        self._node_list: List[Pixel] = list(self.graph.keys())
        if self._node_list:
            self._nodes_arr = np.array(self._node_list, dtype=np.float32)

    def _build_graph(self) -> Dict[Pixel, List[Pixel]]:
        graph: Dict[Pixel, List[Pixel]] = {}
        ys, xs = np.nonzero(self.skeleton)
        for y, x in zip(ys.tolist(), xs.tolist()):
            node: Pixel = (y, x)
            neighbors: List[Pixel] = []
            for dy, dx in self.OFFSETS:
                ny, nx = y + dy, x + dx
                if 0 <= ny < self.h and 0 <= nx < self.w and self.skeleton[ny, nx]:
                    neighbors.append((ny, nx))
            graph[node] = neighbors
        return graph

    def degree(self, node: Pixel) -> int:
        return len(self.graph.get(node, ()))

    def endpoints(self) -> List[Pixel]:
        """Degree-1 pixels represent cable endpoints or open tips."""
        return [n for n, nbrs in self.graph.items() if len(nbrs) == 1]

    def junctions(self) -> List[Pixel]:
        """Degree >= 3 pixels represent branches or crossing candidates."""
        return [n for n, nbrs in self.graph.items() if len(nbrs) >= 3]

    def connected_components(self) -> List[List[Pixel]]:
        """BFS connected-components scan: O(V + E)."""
        visited: set[Pixel] = set()
        components: List[List[Pixel]] = []
        for start in self.graph:
            if start in visited:
                continue
            comp: List[Pixel] = []
            queue = deque([start])
            visited.add(start)
            while queue:
                cur = queue.popleft()
                comp.append(cur)
                for nxt in self.graph[cur]:
                    if nxt not in visited:
                        visited.add(nxt)
                        queue.append(nxt)
            components.append(comp)
        components.sort(key=len, reverse=True)
        return components

    def nearest_node(self, point_xy: Tuple[float, float]) -> Tuple[Optional[Pixel], float]:
        """Return the closest skeleton pixel (y, x) and Euclidean distance in px."""
        if self._nodes_arr is None or len(self._node_list) == 0:
            return None, float("inf")
        px, py = point_xy
        dy = self._nodes_arr[:, 0] - py
        dx = self._nodes_arr[:, 1] - px
        dist_sq = dy * dy + dx * dx
        idx = int(np.argmin(dist_sq))
        return self._node_list[idx], float(math.sqrt(float(dist_sq[idx])))

    def shortest_path_bfs(self, start: Pixel, end: Pixel) -> List[Pixel]:
        """Unweighted BFS shortest path on the skeleton graph: O(V + E)."""
        if start not in self.graph or end not in self.graph:
            return []
        if start == end:
            return [start]

        queue: deque[Pixel] = deque([start])
        parent: Dict[Pixel, Optional[Pixel]] = {start: None}

        while queue:
            current = queue.popleft()
            if current == end:
                break
            for nxt in self.graph[current]:
                if nxt not in parent:
                    parent[nxt] = current
                    queue.append(nxt)

        if end not in parent:
            return []

        path: List[Pixel] = []
        cur: Optional[Pixel] = end
        while cur is not None:
            path.append(cur)
            cur = parent[cur]
        return path[::-1]

    def shortest_path_dijkstra(self, start: Pixel, end: Pixel) -> List[Pixel]:
        """Weighted Dijkstra using true Euclidean step length (1 vs sqrt(2))."""
        if start not in self.graph or end not in self.graph:
            return []
        if start == end:
            return [start]

        heap: List[Tuple[float, Pixel]] = [(0.0, start)]
        dist: Dict[Pixel, float] = {start: 0.0}
        parent: Dict[Pixel, Optional[Pixel]] = {start: None}

        while heap:
            cost, current = heapq.heappop(heap)
            if current == end:
                break
            if cost > dist.get(current, float("inf")):
                continue
            cy, cx = current
            for nxt in self.graph[current]:
                ny, nx = nxt
                step = math.hypot(ny - cy, nx - cx)
                new_cost = cost + step
                if new_cost < dist.get(nxt, float("inf")):
                    dist[nxt] = new_cost
                    parent[nxt] = current
                    heapq.heappush(heap, (new_cost, nxt))

        if end not in parent:
            return []

        path: List[Pixel] = []
        cur: Optional[Pixel] = end
        while cur is not None:
            path.append(cur)
            cur = parent[cur]
        return path[::-1]

    def shortest_path(
        self, start: Pixel, end: Pixel, algorithm: str = "BFS"
    ) -> List[Pixel]:
        if algorithm.upper() == "DIJKSTRA":
            return self.shortest_path_dijkstra(start, end)
        return self.shortest_path_bfs(start, end)

    def path_order_along_cable(
        self,
        start_pixel: Pixel,
        end_pixel: Pixel,
        candidate_nodes: Dict[str, Tuple[float, float]],
        clip_tolerance_px: float,
        algorithm: str = "BFS",
    ) -> Tuple[List[Pixel], Dict[str, Tuple[int, float]]]:
        """Trace the path from start to end and match visited clips in order.

        Returns:
            path: ordered list of (y, x) pixels along the cable from start to end
            hits: mapping node_name -> (first_path_index, min_distance_px)
        """
        path = self.shortest_path(start_pixel, end_pixel, algorithm=algorithm)
        hits: Dict[str, Tuple[int, float]] = {}

        if not path:
            return [], hits

        path_arr = np.array(path, dtype=np.float32)  # (N, 2) -> [y, x]
        for name, (px, py) in candidate_nodes.items():
            dy = path_arr[:, 0] - py
            dx = path_arr[:, 1] - px
            dists = np.sqrt(dy * dy + dx * dx)
            min_idx = int(np.argmin(dists))
            min_dist = float(dists[min_idx])
            if min_dist <= clip_tolerance_px:
                hits[name] = (min_idx, min_dist)

        return path, hits


def max_perpendicular_deviation(
    path_yx: List[Pixel],
    a_xy: Tuple[float, float],
    b_xy: Tuple[float, float],
) -> Tuple[float, float]:
    """Compute (max_dev_px, mean_dev_px) from path points to segment A->B."""
    if not path_yx:
        return 0.0, 0.0

    ax, ay = a_xy
    bx, by = b_xy
    abx, aby = bx - ax, by - ay
    ab_len_sq = abx * abx + aby * aby

    pts = np.array(path_yx, dtype=np.float32)
    px = pts[:, 1]
    py = pts[:, 0]

    if ab_len_sq < 1e-6:
        dists = np.hypot(px - ax, py - ay)
    else:
        t = ((px - ax) * abx + (py - ay) * aby) / ab_len_sq
        t = np.clip(t, 0.0, 1.0)
        proj_x = ax + t * abx
        proj_y = ay + t * aby
        dists = np.hypot(px - proj_x, py - proj_y)

    return float(np.max(dists)), float(np.mean(dists))
