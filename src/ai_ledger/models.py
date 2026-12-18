"""Local model comparisons. Assign each event before aggregating requests and tools."""
from datetime import date, timedelta

from . import metrics, prom, titles

DISTRIBUTIONS = ("cost", "elapsed", "tokens", "errors", "interruptions", "retry")
RATIOS = {"commit": ("cost", "commits"), "cache": ("hits", "inputs"), "speed": ("generated", "model_seconds")}


def observations(scope, prices, sessions, split):
    """The ASOF join gives each main event its latest prompt. Helpers inherit their root spawn's clock."""
    pcte, params = metrics.price_cte(prices)
    prelude = f"""RECURSIVE {pcte},
    selected AS (SELECT s.session_id FROM sessions s WHERE {scope}),
    wl AS (SELECT unnest(?::VARCHAR[]) session_id, unnest(?::VARCHAR[]) workload)"""
    rq = metrics.requests_cte(prelude, "s.session_id IN (FROM selected)")
    effort = "coalesce(nullif(effort,''), 'unknown')" if split else "''"
    unit = "session_id" if sessions else "session_id, prompt_id"
    return f"""{rq},
    prompts_by_time AS (
      SELECT session_id, ts, min(prompt_id) prompt_id, count(*) copies, bool_or(interrupted) interrupted
      FROM prompts SEMI JOIN selected USING(session_id) GROUP BY session_id, ts),
    links AS (
      SELECT session_id, agent, min(lane) parent, min(start_ts) started
      FROM spawns SEMI JOIN selected USING(session_id) WHERE agent IS NOT NULL
      GROUP BY session_id, agent HAVING count(*)=1),
    roots AS (
      SELECT session_id, agent, started FROM links WHERE parent IS NULL
      UNION ALL
      SELECT l.session_id,l.agent,r.started FROM links l JOIN roots r ON l.session_id=r.session_id AND l.parent=r.agent),
    calls AS (SELECT * FROM tool_calls SEMI JOIN selected USING(session_id)),
    {metrics.incident_ctes("calls")},
    events AS (
      SELECT session_id, ts, ts finished, lane, subagent, true request, model, {effort} setting,
             cost, tokens, cache_read hits, tokens-output inputs, output, 0 failed, 0 commits, 0 retry FROM rq
      UNION ALL
      SELECT c.session_id,c.start_ts,c.end_ts,c.lane,c.subagent,false,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
             c.is_error::int,(c.is_commit AND c.test_passed)::int,coalesce(epoch(i.last-i.first),0)
      FROM calls c LEFT JOIN inc i ON i.ids[1]=c.tool_use_id),
    timed AS (
      SELECT e.*, CASE WHEN subagent THEN r.started ELSE ts END anchor
      FROM events e LEFT JOIN roots r ON e.session_id=r.session_id AND e.lane=r.agent),
    assigned AS (
      SELECT e.*,p.prompt_id FROM timed e ASOF LEFT JOIN prompts_by_time p
      ON p.session_id=e.session_id AND e.anchor>=p.ts),
    task AS (
      SELECT session_id,p.prompt_id,p.ts,p.copies,
        count(*) FILTER(request AND NOT subagent) main_calls,
        count(DISTINCT model) FILTER(request AND NOT subagent) models,
        bool_or(request AND NOT subagent AND coalesce(model,'')='') missing,
        min(model) FILTER(NOT subagent) model_id,
        CASE WHEN count(DISTINCT setting) FILTER(NOT subagent)>1 THEN 'mixed'
             ELSE min(setting) FILTER(NOT subagent) END effort,
        CASE WHEN count(cost)=count(*) FILTER(request) THEN sum(cost) END cost,
        epoch(max(finished)-p.ts) elapsed,sum(tokens) tokens,sum(failed) errors,
        coalesce(p.interrupted,false)::int interruptions,sum(retry) retry,sum(commits) commits,
        sum(hits) hits,sum(inputs) inputs
      FROM prompts_by_time p LEFT JOIN assigned a USING(session_id,prompt_id)
      GROUP BY session_id,p.prompt_id,p.ts,p.copies,p.interrupted),
    units AS (
      SELECT {unit}, min(ts) started, min(model_id) model,
        CASE WHEN count(DISTINCT effort)>1 THEN 'mixed' ELSE min(effort) END effort,
        CASE WHEN max(copies)>1 THEN 'tied' WHEN min(main_calls)=0 THEN 'unanswered'
             WHEN bool_or(missing) THEN 'unknown' WHEN max(models)>1 OR count(DISTINCT model_id)>1 THEN 'mixed' END excluded,
        sum(copies) copies, CASE WHEN count(cost)=count(*) THEN sum(cost) END cost,
        sum(elapsed) elapsed,sum(tokens) tokens,sum(errors) errors,sum(interruptions) interruptions,
        sum(retry) retry,sum(commits) commits,sum(hits) hits,sum(inputs) inputs
      FROM task GROUP BY {unit}),
    scoped AS (
      SELECT u.*, {metrics.day('started')} AS day, coalesce(w.workload,?) workload
      FROM units u LEFT JOIN wl w USING(session_id)),
    in_range AS (SELECT * FROM scoped WHERE day>=? AND (?='' OR workload=?))""", params


def aggregate(metric):
    if metric == "scatter":
        return "median(cost) FILTER(usable) AS value, median(elapsed) FILTER(usable) AS y", "cost IS NOT NULL AND elapsed IS NOT NULL"
    if metric in RATIOS:
        n, d = RATIOS[metric]
        return f"sum({n}) FILTER(usable)/nullif(sum({d}) FILTER(usable),0) AS value", f"{n} IS NOT NULL AND {d} IS NOT NULL"
    if metric not in DISTRIBUTIONS:
        raise ValueError("unknown metric")
    return f"median({metric}) AS value, quantile_cont({metric},0.9) AS p90", f"{metric} IS NOT NULL"


def payload(cur, q, workloads, prices=None, today=None):
    metric = q.get("metric", "scatter")
    expr, valid = aggregate(metric)
    split = q.get("split", "0") == "1"
    if q.get("unit", "task") not in ("task", "session") or q.get("split", "0") not in ("0", "1"):
        raise ValueError("invalid grouping")
    sessions = metric == "speed" or q.get("unit") == "session"
    days = int(q.get("range") or 0)
    if not 0 <= days <= 365000:
        raise ValueError("invalid range")
    today = today or metrics.local_today(cur)
    start = str(today - timedelta(days=days-1)) if days else "0001-01-01"
    auto = q.get("automated") == "1"
    scope, sp = metrics.scope(q.get("project", ""), auto, q.get("source", ""))
    labels = workloads.get(cur, [r[0] for r in cur.execute(f"SELECT session_id FROM sessions s WHERE {scope}", sp).fetchall()])
    names = sorted({name for name, _ in workloads.entries} | {prom.DEFAULT_WORKLOAD}) if workloads.entries else []
    workload = q.get("workload", "")
    sql, params = observations(scope, metrics.load_prices() if prices is None else prices, sessions, split)
    args = [*params, *sp, list(labels), list(labels.values()), prom.DEFAULT_WORKLOAD, start, workload, workload]
    if metric == "speed":
        settings = "AND count(DISTINCT coalesce(nullif(effort,''),'unknown'))=1" if split else ""
        sql += f""", {metrics.runs_cte('SELECT session_id FROM in_range')},
          timed_sessions AS (SELECT session_id FROM rq GROUP BY session_id
            HAVING count(DISTINCT model)=1 AND count(model)=count(*) {settings}),
          population AS (SELECT v.*,r.output generated,r.model_ms/1000 model_seconds FROM in_range v
            LEFT JOIN (runs r JOIN timed_sessions USING(session_id)) USING(session_id) WHERE excluded IS NULL)"""
        valid = "model_seconds>0"
    else:
        sql += ", population AS (SELECT * FROM in_range WHERE excluded IS NULL)"
    sql += f", measured AS (SELECT *,coalesce({valid},false) usable FROM population)"
    if "model" in q:
        offset = int(q.get("offset", "0"))
        if offset < 0 or offset > 2**31:
            raise ValueError("invalid offset")
        day = date.fromisoformat(q["day"]).isoformat() if q.get("day") else ""
        rows = metrics.rows(cur, sql + """
          SELECT session_id,count(*) AS samples FROM measured WHERE usable AND model=? AND effort=? AND (?='' OR day=?)
          GROUP BY session_id ORDER BY max(started) DESC, session_id LIMIT 21 OFFSET ?""",
                            [*args, q["model"], q.get("effort", ""), day, day, offset])
        return dict(sessions=titles.with_titles(cur, rows[:20], prompts=False), more=len(rows)>20)

    # Keep eligible counts even for groups with no measured values.
    rows = metrics.rows(cur, sql + f""",
      coverage AS (
        SELECT excluded, sum({'1' if sessions else 'copies'}) n FROM in_range GROUP BY excluded
        UNION ALL SELECT 'unlinked', count(*) FROM assigned a LEFT JOIN wl USING(session_id)
          WHERE prompt_id IS NULL AND {metrics.day('coalesce(ts, finished)')}>=? AND (?='' OR coalesce(workload,?)=?)),
      stats AS (
        SELECT model,effort,day,workload,count(*) eligible,count(*) FILTER(usable) n,{expr}
        FROM measured GROUP BY GROUPING SETS ((model,effort),(model,effort,day),(model,effort,workload)))
      SELECT * FROM stats UNION ALL BY NAME SELECT excluded,n FROM coverage WHERE excluded IS NOT NULL
      ORDER BY model,effort,day,workload,excluded""", [*args, start, workload, prom.DEFAULT_WORKLOAD, workload])
    coverage = {r["excluded"]: r["n"] for r in rows if r["excluded"]}
    return dict(projects=metrics.project_list(cur, auto), workloads=names, coverage=coverage,
                rows=[{k: v for k, v in r.items() if k != "excluded"} for r in rows
                      if not r["excluded"] and (names or not r["workload"])])
