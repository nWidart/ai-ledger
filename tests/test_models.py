import json
import unittest
from unittest.mock import patch
from datetime import date

import duckdb

from ai_ledger import models, prom, store


class ModelTest(unittest.TestCase):
    def setUp(self):
        self.c = duckdb.connect()
        self.addCleanup(self.c.close)
        self.c.execute(store.DERIVED_SCHEMA)
        self.c.execute("SET TimeZone='UTC'")
        self.c.execute("""INSERT INTO sessions(session_id,project) VALUES ('s','project');
            INSERT INTO prompts VALUES ('a','s','2026-01-01 23:59',true),('b','s','2026-01-02',false);
            INSERT INTO requests(message_id,session_id,ts,model,effort,reported_cost,subagent,lane,output) VALUES
            ('one','s','2026-01-01 23:59:01','alpha','high',1,false,NULL,20),
            ('two','s','2026-01-02','beta','low',4,false,NULL,10),
            ('child','s','2026-01-02 00:01','beta','low',2,true,'nested',30);
            INSERT INTO spawns(call_id,session_id,start_ts,lane,agent) VALUES
            ('x','s','2026-01-01 23:59:02',NULL,'worker'),('y','s','2026-01-02','worker','nested');
            INSERT INTO tool_calls(tool_use_id,session_id,tool,start_ts,end_ts,is_error,category,subagent,input_summary) VALUES
            ('t','s','Bash','2026-01-01 23:59:10','2026-01-01 23:59:20',true,'broken',false,'private'),
            ('u','s','Bash','2026-01-02 00:00:03','2026-01-02 00:00:05',true,'broken',false,'private')""")
        self.workloads = prom.Workloads("missing-workloads.json")

    def get(self, **q):
        return models.payload(self.c, q, self.workloads, {}, date(2026, 1, 2))

    def test_cross_midnight_and_nested_helpers(self):
        data = self.get(split="1")
        self.assertNotIn("private", json.dumps(data))
        self.assertEqual([(p["model"], p["effort"], p["value"], p["y"]) for p in data["rows"] if not p["day"]],
                         [("alpha", "high", 3, 120), ("beta", "low", 4, 5)])
        self.assertEqual(self.get(unit="session")["coverage"]["mixed"], 1)
        self.assertEqual(self.get(metric="retry")["rows"][0]["value"], 55)
        self.assertEqual(self.get(range="1", model="alpha")["sessions"], [])
        self.assertEqual(self.get(model="beta", day="2026-01-02")["sessions"][0]["samples"], 1)
        self.assertEqual(self.get(project="elsewhere")["rows"], [])
        self.assertEqual(self.get(source="codex")["rows"], [])
        with self.assertRaises(ValueError):
            self.get(metric="bogus")

    def test_result_only_calls_count_on_the_result_day_without_extending_a_task(self):
        self.c.execute("""INSERT INTO tool_calls(tool_use_id,session_id,tool,end_ts,subagent) VALUES
            ('old','s','Bash','2026-01-01 23:59:50',false), ('recent','s','Bash','2026-01-02 12:00',false)""")
        self.assertEqual(self.get()["coverage"]["unlinked"], 2)
        today = self.get(range="1")
        self.assertEqual(today["coverage"]["unlinked"], 1)
        self.assertEqual(today["rows"][0]["y"], 5)

    def test_unknown_price_and_ties(self):
        self.c.execute("""UPDATE requests SET reported_cost=NULL WHERE message_id='child';
            UPDATE requests SET reported_cost=0 WHERE message_id='two'""")
        a, b = [p for p in self.get(metric="cost")["rows"] if not p["day"]]
        self.assertEqual((a["n"], a["value"], b["n"], b["value"]), (0, None, 1, 0))
        self.c.execute("""INSERT INTO prompts VALUES ('tie','s','2026-01-02',false);
            UPDATE spawns SET agent=NULL WHERE call_id='x'""")
        data = self.get()
        self.assertEqual(data["coverage"], {"tied": 2, "unlinked": 1})
        self.assertEqual(data["rows"][0]["value"], 1)

    def test_workload_and_paginated_evidence(self):
        self.c.execute("""INSERT INTO sessions(session_id,project) SELECT 'session-'||i,'project' FROM range(21) t(i);
            INSERT INTO prompts SELECT session_id,session_id,'2026-01-02',false FROM sessions WHERE session_id!='s';
            INSERT INTO requests(message_id,session_id,ts,model,reported_cost,subagent)
            SELECT session_id,session_id,'2026-01-02','alpha',1,false FROM sessions WHERE session_id!='s'""")
        with patch.object(prom, "read_workloads", return_value=([("Reviews", "private prefix")], None)), \
                patch.object(prom.titles, "first_prompts", return_value={"s": "private prefix"}):
            result = self.get(workload="Reviews")
            self.assertNotIn("private prefix", json.dumps(result))
            self.assertEqual(self.get(workload="Reviews", model="alpha")["sessions"][0]["session_id"], "s")
            first = self.get(model="alpha", workload="default")
            second = self.get(model="alpha", workload="default", offset="20")
            self.assertTrue(first["more"])
            self.assertFalse(second["more"])
            ids = [row["session_id"] for row in first["sessions"] + second["sessions"]]
            self.assertEqual(sorted(ids), sorted(f"session-{i}" for i in range(21)))

    def test_ratio_populations(self):
        self.c.execute("""UPDATE requests SET model='alpha';
            INSERT INTO session_runs(session_id,start_ms,api_ms) VALUES ('s',1,2000);
            UPDATE tool_calls SET is_commit=true, test_passed=tool_use_id='t', is_error=false;
            INSERT INTO sessions(session_id,project) VALUES ('untimed','project');
            INSERT INTO prompts VALUES ('p','untimed','2026-01-02',false);
            INSERT INTO requests(message_id,session_id,ts,model,reported_cost,subagent,output)
            VALUES ('r','untimed','2026-01-02','alpha',3,false,1000)""")
        speed = self.get(metric="speed")["rows"][-1]
        self.assertEqual((speed["value"], speed["n"], speed["eligible"]), (30, 1, 2))
        self.assertIsNone(self.get(metric="speed", split="1")["rows"][-1]["value"])
        self.assertEqual(self.get(metric="commit")["rows"][-1]["value"], 10)
        self.assertEqual(self.get(metric="cost")["rows"][-1]["p90"], 3.8)
