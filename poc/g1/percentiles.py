"""Summarise pgbench --log files: p50/p95/p99/max latency in ms (nearest-rank).

Usage: python3 -I percentiles.py <log files...>
pgbench per-transaction log line: client_id transaction_no time_us script_no time_epoch time_us_frac
"""
import math
import sys


def nearest_rank(sorted_values, pct):
    k = max(1, math.ceil(pct / 100 * len(sorted_values)))
    return sorted_values[k - 1]


latencies = []
for path in sys.argv[1:]:
    with open(path, encoding="ascii") as f:
        for line in f:
            parts = line.split()
            if len(parts) >= 3:
                latencies.append(int(parts[2]) / 1000.0)

if not latencies:
    print("n=0")
    sys.exit(1)
latencies.sort()
print(
    "n=%d p50=%.2f p95=%.2f p99=%.2f max=%.2f mean=%.2f"
    % (
        len(latencies),
        nearest_rank(latencies, 50),
        nearest_rank(latencies, 95),
        nearest_rank(latencies, 99),
        latencies[-1],
        sum(latencies) / len(latencies),
    )
)
