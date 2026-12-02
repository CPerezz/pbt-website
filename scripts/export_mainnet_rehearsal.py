#!/usr/bin/env python3
"""Export the reviewed rehearsal results without modifying the source archive.

Usage (Python with duckdb and pyarrow installed):
    python scripts/export_mainnet_rehearsal.py --source ../pbt-devnet-1-data

The original exporter supplies the established JSON contract. Temporary catalog
overrides fix overlapping mainnet pulls and select one connected execution chain.
All extra statistics are calculated here; the page never needs the source archive.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

SITE = Path(__file__).resolve().parents[1]


def prepare(db):
    # Retain the most recent complete 50,400-block mainnet window. Repeated
    # pulls are identical, but their overlap must not receive extra weight.
    db.sql("""CREATE TEMP TABLE workload_mainnet AS
        SELECT DISTINCT * FROM read_parquet('data/derived/workload_mainnet.parquet')
        WHERE "window" <> 'recent' OR block_number >
          (SELECT max(block_number) - 50400 FROM read_parquet('data/derived/workload_mainnet.parquet') WHERE "window" = 'recent')""")
    assert db.sql("SELECT count(*), count(DISTINCT block_number) FROM workload_mainnet WHERE \"window\"='recent'").fetchall()[0] == (50400, 50400)

    # Follow parent hashes backwards from the last payload accepted by the
    # most nodes. This selects a complete connected chain, not arbitrary values
    # at heights with competing payloads. Every selected hash has a VALID answer.
    db.sql("""CREATE TEMP TABLE payload_graph AS
        SELECT block_hash AS hash, min(parent_hash) AS parent,
               CAST(block_number AS BIGINT) AS number,
               count(DISTINCT meta_client_name) AS nodes
        FROM xatu_execution_engine_new_payload WHERE status='VALID'
        GROUP BY block_hash, block_number""")
    db.sql("""CREATE TEMP TABLE selected_chain AS WITH RECURSIVE path AS (
        (SELECT * FROM payload_graph ORDER BY number DESC, nodes DESC, hash LIMIT 1)
        UNION ALL SELECT p.* FROM payload_graph p JOIN path child
          ON p.hash=child.parent AND p.number=child.number-1
        ) SELECT * FROM path""")
    lo, hi, count = db.sql("SELECT min(number),max(number),count(*) FROM selected_chain").fetchall()[0]
    assert count == hi-lo+1, 'Execution chain is incomplete'
    assert db.sql("SELECT count(DISTINCT number) FROM selected_chain").fetchall()[0][0] == count
    assert db.sql('''SELECT count(*) FROM (
        SELECT block_hash FROM xatu_execution_engine_new_payload JOIN selected_chain ON block_hash=hash
        WHERE status='VALID' GROUP BY block_hash HAVING count(DISTINCT parent_hash)>1
          OR count(DISTINCT gas_used)>1 OR count(DISTINCT tx_count)>1)''').fetchall()[0][0] == 0, 'Conflicting fields for a selected payload'
    # Fields must describe the same payload, including its first request time.
    db.sql("""CREATE TEMP TABLE selected_payloads AS
        SELECT c.number, c.hash, CAST(n.gas_used AS BIGINT) AS gas_used,
               CAST(n.gas_limit AS BIGINT) AS gas_limit, CAST(n.tx_count AS INT) AS txs,
               n.requested_date_time AS t
        FROM selected_chain c JOIN xatu_execution_engine_new_payload n ON n.block_hash=c.hash
        WHERE n.status='VALID'
        QUALIFY row_number() OVER (PARTITION BY c.hash ORDER BY n.requested_date_time,
          n.event_date_time,n.meta_client_name,n.gas_used,n.tx_count)=1""")
    db.sql("""CREATE TEMP TABLE workload_devnet AS
        SELECT w.* REPLACE(p.gas_used AS gas_used,p.gas_limit AS gas_limit,p.txs AS txs,p.t AS t)
        FROM read_parquet('data/derived/workload_devnet.parquet') w JOIN selected_payloads p USING(number)
        UNION ALL SELECT * FROM read_parquet('data/derived/workload_devnet.parquet')
          WHERE number < (SELECT min(number) FROM selected_chain)""")
    # Keep the first response per node/payload, as in the original methodology,
    # while ensuring latency, status and workload all refer to that payload.
    db.sql("""CREATE TEMP TABLE blocks_node AS
        WITH n AS (
          SELECT split_part(meta_client_name,'lighthouse-',2) AS host,
            CAST(block_number AS BIGINT) AS block, requested_date_time AS t,
            CAST(duration_ms AS DOUBLE) AS np_ms,status,
            CAST(gas_used AS BIGINT) AS gas_used,CAST(tx_count AS INT) AS txs,
            count(*) OVER (PARTITION BY meta_client_name,block_hash) AS calls
          FROM xatu_execution_engine_new_payload JOIN selected_chain ON block_hash=hash
          QUALIFY row_number() OVER (PARTITION BY meta_client_name,block_hash
            ORDER BY requested_date_time,event_date_time,status,duration_ms)=1
        ) SELECT n.*,b.client_ms,b.client_mgas,b.sstore,b.sload,b.creates,b.triedirty_mib
          FROM n LEFT JOIN read_parquet('data/derived/blocks_node.parquet') b USING(host,block)""")
    assert db.sql("SELECT count(*)-count(DISTINCT (host,block)) FROM blocks_node").fetchall()[0][0] == 0

    # Besu has both log and monitor cursors: use the denser log source once,
    # rather than treating overlapping observations as independent elapsed time.
    db.sql("""CREATE TEMP VIEW d3_replay_by_era AS WITH chosen AS (
        SELECT * FROM replay r WHERE src=CASE WHEN EXISTS
          (SELECT 1 FROM replay p WHERE p.run_id=r.run_id AND p.src='besu roll') THEN 'besu roll' ELSE 'watch' END
        ), d AS (SELECT *, cursor-lag(cursor) OVER w AS dn,
          epoch(t)-epoch(lag(t) OVER w) AS dt,lag(cursor) OVER w AS previous_cursor
          FROM chosen WINDOW w AS (PARTITION BY run_id ORDER BY t)),
        b AS (SELECT first_live_block AS live FROM boundaries)
        SELECT run_id,CASE WHEN cursor < b.live THEN 'synthetic' ELSE 'live' END AS era,
          count(*) AS intervals,sum(dn)/sum(dt) AS blk_s,sum(dt) AS seconds
        FROM d CROSS JOIN b WHERE dt BETWEEN 1 AND 600 AND dn>=0
          AND (cursor < b.live OR previous_cursor >= b.live)
        GROUP BY 1,2""")


def resource_timeseries(q, t0, t1):
    """Ten-minute resource samples; retain nulls so missing metrics stay gaps."""
    rows = q(f"""SELECT host, epoch(time_bucket(INTERVAL '10 min', t)),
        avg(host_cpu_busy), max(mem_rss / nullif(mem_limit, 0)), max(datadir) / 2^40
        FROM resources WHERE epoch(t) BETWEEN {int(t0)} AND {int(t1)}
        GROUP BY 1, 2 ORDER BY 1, 2""")
    hosts = {}
    for host, t, cpu, memory, disk in rows:
        hosts.setdefault(host, []).append([int(t), *[
            round(value, 4) if value is not None else None for value in (cpu, memory, disk)]])
    return {'bucket_seconds': 600,
            'columns': ['timestamp', 'mean_cpu_cores', 'peak_memory_fraction', 'peak_datadir_tib'],
            'hosts': hosts}


def resource_phase_stats(q, t0, t1, fork):
    """Quantiles of raw samples, never quantiles of ten-minute aggregates."""
    rows = q(f"""WITH periods AS (
        SELECT host, start AS t0, synced AS t1, 'conversion' AS phase
        FROM a1_runs WHERE status='valid' AND synced IS NOT NULL
        UNION ALL
        SELECT host,t0,least(t1,to_timestamp({int(fork)})), 'dual'
        FROM c0_states WHERE state IN
          ('synced','synced (load)','dual (hex+bin)','dual (hex+bin) (load)')
      ), samples AS (
        SELECT r.host,p.phase,r.t,r.host_cpu_busy AS cpu,
          r.mem_rss/nullif(r.mem_limit,0) AS memory
        FROM resources r JOIN (SELECT DISTINCT host,phase FROM periods) p USING(host)
        WHERE epoch(r.t) BETWEEN {int(t0)} AND {int(t1)}
          AND EXISTS (SELECT 1 FROM periods w WHERE w.host=r.host AND w.phase=p.phase
            AND r.t>=w.t0 AND r.t<w.t1)
      ) SELECT host,phase,quantile_cont(cpu,.5),quantile_cont(cpu,.95),count(cpu),
          quantile_cont(memory,.5),quantile_cont(memory,.95),count(memory)
        FROM samples GROUP BY 1,2 ORDER BY 1,2""")
    result = {}
    for host,phase,cm,cp,cn,mm,mp,mn in rows:
        result.setdefault(host,{})[phase] = {
            metric: {'median':round(median,4) if median is not None else None,
                     'p95':round(p95,4) if p95 is not None else None,'samples':count}
            for metric,median,p95,count in [('cpu',cm,cp,cn),('memory',mm,mp,mn)]}
    return result


def enrich(e, files):
    q = e.q
    dev, methods, val, cost, fork, net = [files[n+'.json'] for n in ('devnet','methods','validating','cost','fork','network')]
    dev['roots']['samples'] = dev['roots']['heights']
    dev['roots']['heights'] = q('SELECT count(DISTINCT height) FROM roots WHERE nodes_with_root>=2')[0][0]
    dev['state']['approximate'] = ['accounts','slots','codes']
    # Retain the historical window for the optional replay model, not as a
    # gas-throughput baseline for this differently configured rehearsal.
    mn = q('SELECT min(block_number),max(block_number),min(ts),max(ts),avg(gas_used)/1e6 FROM workload_mainnet WHERE "window"=\'recent\'')[0]
    dev['load']['mainnet_window'] = dict(zip(('first_block','last_block','t0','t1'),mn[:4]))
    dev['load'].pop('mgas_s', None)
    eras = {era['id']:era for era in dev['load']['eras'] if era['id']!='mainnet'}
    dev['load']['eras'] = [eras[key] for key in ('synthetic','pre','xen')]
    for key,label in [('synthetic','IO-heavy replay window'),('pre','Normal mainnet-like load'),('xen','XEN stress load · large blocks')]:
        eras[key]['label'] = label
    gas_limits = q("SELECT min(gas_limit),max(gas_limit) FROM workload_devnet WHERE era LIKE 'live%' OR era='synthetic N+1→genesis'")[0]
    assert gas_limits == (200000000,200000000), 'Unexpected rehearsal block gas limit'
    migration_blocks,mean_gas = q('''SELECT count(*),avg(gas_used) FROM workload_devnet w
        WHERE EXISTS(SELECT 1 FROM a1_runs a WHERE a.status='valid'
          AND w.t>=a.start AND w.t<a.synced)''')[0]
    dev['load']['gas'] = {'limit':gas_limits[0],'target':gas_limits[0]//2,
        'migration_mean_used':round(mean_gas),'migration_blocks':migration_blocks,
        'mean_definition':'Distinct selected-chain blocks produced while at least one completed migration was building or catching up; overlapping run windows counted once.'}
    dev['load']['io_definition'] = 'Storage writes and code changes are logical state-access counts from stratified block-access-list samples, not physical disk IO. XEN figures describe sampled blocks using at least 150M gas; other phases include all sampled blocks.'
    dev['load']['selection'] = 'Connected payload chain ending at the last block accepted by the most nodes; one observation per payload.'
    chain = q('SELECT min(number),max(number),count(*) FROM selected_chain')[0]
    dev['load']['selected_blocks'] = chain[2]
    gaps = q('''WITH t AS (SELECT DISTINCT t FROM watch_samples), g AS
        (SELECT t-lag(t) OVER(ORDER BY t) AS gap FROM t)
        SELECT count(*),sum(gap)/3600 FROM g WHERE gap>300''')[0]
    coverage = json.loads((e.ROOT/'data/validation.json').read_text())['prom_step_coverage']
    dev['observations'] = {'watch_gaps':gaps[0],'watch_gap_h':round(gaps[1],2),
        'execution_coverage':{h:coverage['execution/'+h] for h in e.HOSTS},
        'latency_response':'First engine response per node and selected payload; VALID responses only for latency charts.'}

    for run in methods['runs']:
        r = q(f"SELECT epoch(start),epoch(synced),synced_source FROM runs WHERE run_id='{run['run_id']}'")[0]
        run['synced_source'] = r[2]
        run['completion_basis'] = 'inferred' if r[2].startswith('inferred:') else 'observed'
        run['verified_before_fork'] = 'check 2' in run['verify']
        run['memory_coverage'] = {span:round(cov,3) for span,cov in q(f"SELECT span,mem_coverage FROM c1_run_resources WHERE run_id='{run['run_id']}'")}
        first,attempts = q(f"SELECT min(epoch(deploy)),count(*) FROM runs WHERE host='{run['host']}' AND method='{run['method']}' AND deploy<=to_timestamp({r[0]})")[0]
        run['attempts'] = attempts
        run['elapsed_from_first_attempt_s'] = round(r[1]-first)
    for lane in files['timeline.json']['lanes']:
        for run in lane['runs']:
            counted = next((r for r in methods['runs'] if r['run_id']==run['run_id']),None)
            if counted:
                run['verified_before_fork'] = counted['verified_before_fork']
                run['completion_basis'] = counted['completion_basis']

    live_runs = []
    for rid, method, build_blocks, replay_blocks, network_mgas_s, validated_mgas_s, processing_mgas_s in q('''
        SELECT a.run_id,a.method,
            (SELECT count(*) FROM blocks_node b WHERE b.host=a.host AND b.status='VALID'
             AND b.t>=a.start AND b.t<a.complete),
            (SELECT count(*) FROM blocks_node b WHERE b.host=a.host AND b.status='VALID'
             AND b.t>=a.complete AND b.t<a.synced),
            (SELECT sum(w.gas_used)/a.t_total_s/1e6 FROM workload_devnet w
             WHERE w.t>=a.start AND w.t<a.synced),
            (SELECT sum(b.gas_used)/a.t_total_s/1e6 FROM blocks_node b
             WHERE b.host=a.host AND b.status='VALID' AND b.t>=a.start AND b.t<a.synced),
            (SELECT sum(b.gas_used)/nullif(sum(b.np_ms),0)/1000 FROM blocks_node b
             WHERE b.host=a.host AND b.status='VALID' AND b.t>=a.start AND b.t<a.synced)
        FROM a1_runs a WHERE a.status='valid' ORDER BY a.run_id'''):
        assert build_blocks > 0 and replay_blocks > 0, 'Live validation must be observed during both build and replay'
        assert processing_mgas_s > 0, 'A positive engine processing rate is required'
        live_runs.append(dict(run_id=rid,method=method,build_valid_blocks=build_blocks,
            replay_valid_blocks=replay_blocks,network_mgas_s=round(network_mgas_s,3),validated_mgas_s=round(validated_mgas_s,3),processing_mgas_s=round(processing_mgas_s,1)))
    methods['live_operation'] = {'runs':live_runs,
        'definition':'Network gas throughput is selected-chain gas processed during each completed build-and-replay window divided by its elapsed time. It describes the observed workload, not client throughput or migration overhead.',
        'validation_definition':'Per-node wall-clock validation rate is gas in selected live payloads with a first VALID engine response during the run, divided by the full build-and-replay elapsed time, including interruptions.',
        'processing_definition':'Client processing throughput is total gas in selected live payloads divided by total engine_newPayload duration for first VALID responses during the migration run: sum(gas_used) / sum(duration_ms) / 1000 Mgas/s. Idle time between blocks is excluded. This is measured processing throughput, not a controlled capacity or migration-overhead benchmark.'}

    sensitivity = []
    for rid,client,cap,be,conservative,rate in q('SELECT run_id,client,cap_gib,breakeven_days,breakeven_days_conservative,r_mainnet FROM j2_projection'):
        live = q(f"SELECT intervals,seconds FROM d3_replay_by_era WHERE run_id='{rid}' AND era='live'")
        entry = {'run_id':rid,'client':client,'cap_gib':cap,'breakeven_d':round(be,1) if be>0 else None,
            'conservative_d':round(conservative,1) if conservative>0 else None,
            'live_intervals':live[0][0] if live else 0,'live_seconds':round(live[0][1]) if live else 0}
        sensitivity.append(entry)
        if cap==16:
            methods['projection']['clients'][client].update(entry)
    methods['projection']['sensitivity'] = sensitivity
    methods['projection']['assumptions'] = '12-second blocks; replay throughput scales linearly with storage writes. Import and self models share the import replay rate. Synthetic replay provides an alternative sensitivity case.'

    # Live block latency during each completed conversion, kept separate by
    # method even when the same host completed both import and self-conversion.
    val['conversion'] = []
    for run in methods['runs']:
        median,p95,p99,count = q(f'''SELECT median(b.np_ms),quantile_cont(b.np_ms,.95),
            quantile_cont(b.np_ms,.99),count(*) FROM blocks_node b JOIN a1_runs a
            ON b.host=a.host AND b.t>=a.start AND b.t<a.synced
            WHERE a.run_id='{run['run_id']}' AND b.status='VALID' AND b.gas_used>=50e6''')[0]
        assert count > 0, 'Conversion latency needs sampled live blocks'
        val['conversion'].append(dict(run_id=run['run_id'],host=run['host'],method=run['method'],
            cap_gib=run['cap_gib'],ms_per_block=e.ms(median),p95_ms=e.ms(p95),p99_ms=e.ms(p99),n=count))

    # Add latency tails for the operating-state samples.
    for host,states in val['grid'].items():
        for state,row in states.items():
            if state=='binary only':
                periods = f"SELECT to_timestamp({val['binary_only_from'][host]}) AS t0,to_timestamp({dev['window']['t1'] + 1}) AS t1"
            else:
                periods = f"SELECT t0,least(t1,to_timestamp({e.FORK})) AS t1 FROM c0_states WHERE host='{host}' AND ({e.PERIOD_SQL})='{state}'"
            tails = q(f"SELECT quantile_cont(np_ms,.95),quantile_cont(np_ms,.99) FROM blocks_node b JOIN ({periods}) p ON b.t>=p.t0 AND b.t<p.t1 WHERE b.host='{host}' AND status='VALID' AND gas_used>=50e6")[0]
            row.update({'p95_ms':e.ms(tails[0]),'p99_ms':e.ms(tails[1])})
    for row in val['replay']:
        samples = q(f"SELECT intervals,seconds FROM d3_replay_by_era WHERE run_id='{row['run_id']}' AND era='live'")
        row['rate_source'] = 'cursor samples' if samples else 'whole replay average'
        row['live_intervals'] = samples[0][0] if samples else 0
        row['live_seconds'] = round(samples[0][1]) if samples else 0
        row['completion_basis'] = next(r['completion_basis'] for r in methods['runs'] if r['run_id']==row['run_id'])

    # Resource averages after migration use the same stable starts as the
    # validation grid; don't count crash-loop time as cheap steady-state work.
    for host in e.HOSTS:
        start,end = val['binary_only_from'][host],dev['window']['t1']
        cpu,disk,io,mem,coverage_h = q(f'''SELECT avg(host_cpu_busy),avg(disk_util),avg(psi_io_wait),
            quantile_cont(mem_rss/mem_limit,.95) FILTER(WHERE NOT EXISTS
              (SELECT 1 FROM failures f WHERE f.host=r.host AND f.kind IN ('oom_kill','jvm_heap_oom') AND abs(epoch(r.t)-epoch(f.ts))<600)),
            count(*)*30/3600.0 FROM resources r WHERE host='{host}' AND t>=to_timestamp({start}) AND t<=to_timestamp({end}) AND mem_limit>0''')[0]
        cost['machines'][host]['binary only'] = dict(cpu_cores=round(cpu,1),disk_busy=round(disk,3),io_wait=round(io,3),mem_p95=round(mem,3),hours=round(coverage_h,1))
    cost['memory_summary'] = []
    component_labels = {'go_used':'Go used','go_held':'Go held','go_heap_inuse':'Go heap in use','go_sys':'Go system',
        'dotnet_managed':'.NET managed','rocksdb_index_filter_pbt':'PBT index/filter','rocksdb_memtable_pbt':'PBT memtables',
        'rocksdb_block_cache':'RocksDB cache','jvm_heap_used':'JVM heap','jvm_nonheap_used':'JVM non-heap','jvm_direct_buffers':'Direct buffers'}
    components = {}
    for host,component,value in q('SELECT host,component,quantile_cont(value,.95)/2^30 FROM internals WHERE ts<1793264400 GROUP BY host,component ORDER BY host,component'):
        if component in component_labels:
            components.setdefault(host,[]).append({'label':component_labels[component],'p95_gib':round(value,1)})
    for host,rss,ws,cache,usage,cl in q('''SELECT host,quantile_cont(mem_rss/2^30,.95),quantile_cont(mem_ws/2^30,.95),
        quantile_cont(mem_cache/2^30,.95),quantile_cont(mem_usage/2^30,.95),quantile_cont(cl_mem_rss/2^30,.95)
        FROM resources WHERE epoch(t)<1793264400 GROUP BY host ORDER BY host'''):
        cost['memory_summary'].append(dict(host=host,rss_gib=round(rss,1),working_set_gib=round(ws,1),cache_gib=round(cache,1),usage_gib=round(usage,1),cl_rss_gib=round(cl,1),components=components.get(host,[])))
    cost['phase_stats'] = resource_phase_stats(q, dev['window']['t0'], dev['window']['t1'], e.FORK)
    cost['timeseries'] = resource_timeseries(q, dev['window']['t0'], dev['window']['t1'])
    cost['binary_only_from'] = val['binary_only_from']
    cost['disk']['growth_definition'] = 'Peak datadir during build and replay minus the last datadir sample at or before the run start. Migration-input files are separate; the observed increase includes ongoing chain growth and database housekeeping.'
    for run in cost['disk']['runs']:
        start, baseline_t, before, peak = q(f'''SELECT epoch(a.start),epoch(b.t),b.datadir/2^30,
            (SELECT max(r.datadir)/2^30 FROM resources r
             WHERE r.host=a.host AND r.t BETWEEN a.start AND a.synced)
            FROM a1_runs a JOIN LATERAL (
                SELECT t,datadir FROM resources r WHERE r.host=a.host AND r.t<=a.start AND r.datadir IS NOT NULL
                ORDER BY t DESC LIMIT 1) b ON TRUE
            WHERE a.run_id='{run['run_id']}' ''')[0]
        assert 0 <= start-baseline_t <= 60, 'A recent pre-run disk baseline is required'
        assert peak >= before > 0, 'Invalid datadir growth measurement'
        run.update(before_datadir_gib=round(before,1),peak_datadir_gib=round(peak,1),
            peak_growth_gib=round(peak-before,1),peak_growth_fraction=round((peak-before)/before,3),
            baseline_t=round(baseline_t),baseline_age_s=round(start-baseline_t,3))

    fork['cost_windows'] = {'pre':[e.utc('10-28 10:11'),e.utc('10-28 14:11')],
        'post':[e.utc('10-30 10:11'),e.utc('10-30 14:12')],'min_gas_exclusive':150000000}
    val['cost_windows'] = fork['cost_windows']
    for host,row in fork['after'].items():
        tails=q(f"SELECT pre_blocks,pre_p95_ms,post_p95_ms FROM n2_postfork_cost WHERE host='{host}'")[0]
        row.update(pre_blocks=tails[0],pre_p95_ms=e.ms(tails[1]),post_p95_ms=e.ms(tails[2]))
        builds=[]
        for start,end in (fork['cost_windows']['pre'],fork['cost_windows']['post']):
            build=q(f"SELECT build FROM lifecycle WHERE host='{host}' AND kind='start' AND build IS NOT NULL AND ts<to_timestamp({end}) ORDER BY ts DESC LIMIT 1")[0][0]
            import re
            match=re.search(r'[0-9a-f]{7,}',build)
            builds.append(match[0][:8] if match else build)
        row['build_pre'],row['build_post']=builds
        row['build'] = builds[0] if builds[0]==builds[1] else ' → '.join(builds)

    # Use observed slot counts, including partial hours, for missed-slot percentages.
    hourly_slots = dict(q('SELECT epoch(hour), slots FROM h1_network_hourly'))
    for row in net['hourly']:
        row['slots'] = int(hourly_slots[row['t']])

    # A prolonged finality gap is >=3 epochs without a new finalized checkpoint.
    # Ordinary 1-epoch (6.4 minute) update spacing isn't counted as an incident.
    pauses=[]
    for a,b,gap in q('''WITH f AS (SELECT t,lag(t) OVER(ORDER BY epoch) AS prev FROM network_events WHERE kind='finalized')
        SELECT epoch(prev),epoch(t),epoch(t)-epoch(prev) FROM f WHERE epoch(t)-epoch(prev)>=3*384 ORDER BY t'''):
        hourly=[h for h in net['hourly'] if a<h['t']+3600 and b>h['t']]
        worst=min(hourly,key=lambda h:h['validating'])
        down=[h for h,rows in net['valid_share'].items() if next((v for t,v in rows if t==worst['t']),1)<.5]
        pauses.append(dict(from_=round(a),to=round(b),duration_s=round(gap),validating=worst['validating'],down=down,
            epochs=max(h['finality_lag'] or 0 for h in hourly),participation_hourly_min=min((h['participation'] for h in hourly if h['participation'] is not None),default=None)))
    for pause in pauses:
        pause['from']=pause.pop('from_')
    net['pauses']=pauses
    net['pause']=max(pauses,key=lambda p:p['duration_s'])
    net['pause_definition']='At least three epochs (19.2 minutes) between new finalized checkpoints; times are first-seen sentry events.'
    invalid=q("SELECT count(*),count(DISTINCT block_number),min(epoch(requested_date_time)),max(epoch(requested_date_time)) FROM xatu_execution_engine_new_payload WHERE status='INVALID'")[0]
    net['rejected_payloads']=dict(responses=invalid[0],heights=invalid[1],t0=round(invalid[2]),t1=round(invalid[3]),reason='State-root validation errors; early rejected payloads, separate from the sampled PBT-root comparisons.')
    # Curated PR links are references, not an automatically proven causal map.
    net['fixes']=[f for f in net['fixes'] if not (f['host'].startswith('erigon') and f['label']=='erigon build')]
    for host in ('erigon-1','erigon-2'):
        for t,build in q(f"SELECT min(epoch(ts)),build FROM lifecycle WHERE host='{host}' AND kind='start' AND ts>=to_timestamp({e.FORK}) AND build LIKE '%d3ce394%' GROUP BY build"):
            net['fixes'].append(dict(host=host,t=round(t),label='erigon d3ce394b',url=None))
    net['fixes'].sort(key=lambda f:(f['t'],f['host']))
    dev['_views'] += ['watch_samples','validation','selected_chain']
    methods['_views'] += ['runs','d3_replay_by_era','blocks_node','workload_devnet','workload_mainnet']
    cost['_views'] += ['internals']
    net['_views'] += ['network_events','execution_engine_new_payload','lifecycle']
    for data in files.values():
        data['_export']={'revision':2,'method':'Reviewed catalog export; connected execution chain and latest distinct mainnet window.',
            'source_manifest_sha256':hashlib.sha256((e.ROOT/'data/MANIFEST.json').read_bytes()).hexdigest()}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,default=SITE.parent/'pbt-devnet-1-data')
    parser.add_argument('--out',type=Path,default=SITE/'uploads/devnets/mainnet-rehearsal')
    args=parser.parse_args()
    source=args.source.resolve();out=args.out.resolve()
    sys.path.insert(0,str(source));os.chdir(source)
    import export_site as e
    e.DB=e.connect()
    prepare(e.DB)
    # erigon's final comparison uses the later build too.
    e.BIN_START.update({'erigon-1':'10-29 14:43','erigon-2':'10-29 15:38'})
    files={name+'.json':fn() for name,fn in (
        ('devnet',e.devnet),('timeline',e.timeline),('methods',e.methods_json),
        ('validating',e.validating),('cost',e.cost),('fork',e.fork_json),('network',e.network_json))}
    for name in ('devnet','fork'):
        (files[name+'.json']['fork'] if name=='devnet' else files[name+'.json'])['window_close_t']=e.window_close_t()
    enrich(e,files)
    out.mkdir(parents=True,exist_ok=True)
    for name,data in files.items():
        # Compact whitespace keeps chart exports within the site's download budget.
        path=out/name
        path.write_text(json.dumps(data,sort_keys=True,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
        print(f'{name}: {path.stat().st_size:,} bytes')
    print('Checked: distinct mainnet window, complete connected execution chain, unique node/payload responses.')


if __name__=='__main__':
    main()
