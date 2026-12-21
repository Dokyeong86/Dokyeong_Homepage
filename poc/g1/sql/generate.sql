-- Synthetic graph for one owner. psql variables: owner (uuid), tag (text), n (node count).
-- Node k (1..n) id = md5(tag || '-' || k)::uuid (random-order ids, worse B-tree locality than
-- UUIDv7 — conservative). Edges: 5·n directed edges → mean total degree 10 (2E/N).
-- Edge e: src = node (e mod n)+1 (every node has out-degree 5); dst = with p=0.2 one of the
-- n/100 "hub" nodes, else uniform. Deterministic: setseed + no parallel workers.
SET max_parallel_workers_per_gather = 0;
SELECT setseed(0.42);

INSERT INTO entities (owner_id, id, kind)
SELECT :'owner'::uuid,
       md5(:'tag' || '-' || g)::uuid,
       (ARRAY['person', 'event', 'document', 'message', 'project'])[1 + g % 5]
FROM generate_series(1, :n) AS g;

INSERT INTO relations (owner_id, id, src_id, dst_id, kind)
SELECT :'owner'::uuid,
       md5(:'tag' || '-r-' || e)::uuid,
       md5(:'tag' || '-' || (1 + e % :n))::uuid,
       md5(:'tag' || '-' || (CASE WHEN random() < 0.2
                                  THEN 1 + floor(random() * greatest(:n / 100, 1))
                                  ELSE 1 + floor(random() * :n) END)::bigint)::uuid,
       (ARRAY['mentions', 'attends', 'authored', 'related_to'])[1 + e % 4]
FROM generate_series(0, 5 * :n - 1) AS e;
