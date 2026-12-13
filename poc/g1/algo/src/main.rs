//! PoC G1a — in-memory graph algorithms over one user's subgraph (AP-008 §5, §7 G1).
//!
//!   g1a-algo <edges.csv>        # CSV lines: src_uuid,dst_uuid (exported from PostgreSQL)
//!
//! Measures, single-threaded, std only (no petgraph — keeps the PoC dependency-free):
//!   load     : parse CSV + map UUID strings to dense indices
//!   build    : CSR adjacency (out-edges for PageRank, undirected for WCC/LPA)
//!   pagerank : damping 0.85, dangling mass spread uniformly, until L1 change < 1e-6 (≤ 100 it.)
//!   wcc      : weakly connected components (union-find, path halving, union by size)
//!   lpa      : label propagation communities (deterministic: node order, ties → smallest label,
//!              ≤ 20 iterations or until no label changes)
//! Peak memory = VmHWM of the process (Linux /proc), includes the CSV parse buffers.

use std::collections::HashMap;
use std::fs;
use std::time::Instant;

fn vm_kib(field: &str) -> u64 {
    fs::read_to_string("/proc/self/status")
        .ok()
        .and_then(|s| {
            s.lines()
                .find(|l| l.starts_with(field))
                .and_then(|l| l.split_whitespace().nth(1))
                .and_then(|v| v.parse().ok())
        })
        .unwrap_or(0)
}

struct Csr {
    offsets: Vec<u32>,
    targets: Vec<u32>,
}

impl Csr {
    fn build(n: usize, edges: &[(u32, u32)], undirected: bool) -> Self {
        let mut degree = vec![0u32; n + 1];
        for &(s, d) in edges {
            degree[s as usize] += 1;
            if undirected {
                degree[d as usize] += 1;
            }
        }
        let mut offsets = vec![0u32; n + 1];
        for i in 0..n {
            offsets[i + 1] = offsets[i] + degree[i];
        }
        let mut cursor = offsets.clone();
        let mut targets = vec![0u32; offsets[n] as usize];
        for &(s, d) in edges {
            targets[cursor[s as usize] as usize] = d;
            cursor[s as usize] += 1;
            if undirected {
                targets[cursor[d as usize] as usize] = s;
                cursor[d as usize] += 1;
            }
        }
        Self { offsets, targets }
    }

    fn neighbors(&self, v: usize) -> &[u32] {
        &self.targets[self.offsets[v] as usize..self.offsets[v + 1] as usize]
    }
}

fn pagerank(n: usize, out: &Csr) -> (Vec<f64>, usize) {
    let d = 0.85;
    let mut rank = vec![1.0 / n as f64; n];
    let mut next = vec![0.0; n];
    for it in 1..=100 {
        let dangling: f64 = (0..n)
            .filter(|&v| out.neighbors(v).is_empty())
            .map(|v| rank[v])
            .sum();
        let base = (1.0 - d) / n as f64 + d * dangling / n as f64;
        next.iter_mut().for_each(|x| *x = base);
        for (v, r) in rank.iter().enumerate() {
            let nb = out.neighbors(v);
            if !nb.is_empty() {
                let share = d * r / nb.len() as f64;
                for &t in nb {
                    next[t as usize] += share;
                }
            }
        }
        let delta: f64 = rank.iter().zip(&next).map(|(a, b)| (a - b).abs()).sum();
        std::mem::swap(&mut rank, &mut next);
        if delta < 1e-6 {
            return (rank, it);
        }
    }
    (rank, 100)
}

fn wcc(n: usize, edges: &[(u32, u32)]) -> usize {
    let mut parent: Vec<u32> = (0..n as u32).collect();
    let mut size = vec![1u32; n];
    fn find(p: &mut [u32], mut x: u32) -> u32 {
        while p[x as usize] != x {
            p[x as usize] = p[p[x as usize] as usize];
            x = p[x as usize];
        }
        x
    }
    for &(a, b) in edges {
        let (ra, rb) = (find(&mut parent, a), find(&mut parent, b));
        if ra != rb {
            let (big, small) = if size[ra as usize] >= size[rb as usize] {
                (ra, rb)
            } else {
                (rb, ra)
            };
            parent[small as usize] = big;
            size[big as usize] += size[small as usize];
        }
    }
    (0..n as u32).filter(|&v| find(&mut parent, v) == v).count()
}

fn lpa(n: usize, und: &Csr) -> (usize, usize) {
    let mut label: Vec<u32> = (0..n as u32).collect();
    let mut counts: HashMap<u32, u32> = HashMap::new();
    let mut iterations = 0;
    for it in 1..=20 {
        iterations = it;
        let mut changed = 0usize;
        for v in 0..n {
            let nb = und.neighbors(v);
            if nb.is_empty() {
                continue;
            }
            counts.clear();
            for &t in nb {
                *counts.entry(label[t as usize]).or_insert(0) += 1;
            }
            let best = counts
                .iter()
                .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0)))
                .map(|(l, _)| *l)
                .unwrap_or(label[v]);
            if best != label[v] {
                label[v] = best;
                changed += 1;
            }
        }
        if changed == 0 {
            break;
        }
    }
    let mut distinct = label.clone();
    distinct.sort_unstable();
    distinct.dedup();
    (distinct.len(), iterations)
}

fn main() {
    let path = std::env::args()
        .nth(1)
        .expect("usage: g1a-algo <edges.csv>");
    let rss0 = vm_kib("VmRSS:");

    let t = Instant::now();
    let text = fs::read_to_string(&path).expect("read edges");
    let mut index: HashMap<&str, u32> = HashMap::new();
    let mut edges: Vec<(u32, u32)> = Vec::new();
    for line in text.lines() {
        let (s, d) = line.split_once(',').expect("csv line");
        let next = index.len() as u32;
        let si = *index.entry(s).or_insert(next);
        let next = index.len() as u32;
        let di = *index.entry(d).or_insert(next);
        edges.push((si, di));
    }
    let n = index.len();
    drop(index);
    let load = t.elapsed();

    let t = Instant::now();
    let out = Csr::build(n, &edges, false);
    let und = Csr::build(n, &edges, true);
    let build = t.elapsed();
    let rss_graph = vm_kib("VmRSS:");

    let t = Instant::now();
    let (rank, pr_iter) = pagerank(n, &out);
    let pr = t.elapsed();
    let top = rank.iter().cloned().fold(0.0f64, f64::max);

    let t = Instant::now();
    let components = wcc(n, &edges);
    let cc = t.elapsed();

    let t = Instant::now();
    let (communities, lpa_iter) = lpa(n, &und);
    let lp = t.elapsed();

    let algo_ms = (pr + cc + lp).as_secs_f64() * 1e3;
    println!(
        "nodes={n} edges={} load_ms={:.0} build_ms={:.0} pagerank_ms={:.0} (iter={pr_iter}, max_rank={top:.2e}) wcc_ms={:.0} (components={components}) lpa_ms={:.0} (communities={communities}, iter={lpa_iter}) algorithms_total_ms={algo_ms:.0} rss_graph_mib={:.0} vmhwm_mib={:.0}",
        edges.len(),
        load.as_secs_f64() * 1e3,
        build.as_secs_f64() * 1e3,
        pr.as_secs_f64() * 1e3,
        cc.as_secs_f64() * 1e3,
        lp.as_secs_f64() * 1e3,
        rss_graph.saturating_sub(rss0) as f64 / 1024.0,
        vm_kib("VmHWM:") as f64 / 1024.0,
    );
}
