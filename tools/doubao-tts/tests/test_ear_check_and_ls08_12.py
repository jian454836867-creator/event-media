import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

TTS_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = TTS_DIR.parent.parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

import tts_doubao_engine as eng  # noqa: E402


class TestLS08ToLS12AndEarCheckLock(unittest.TestCase):
    def test_shared_vectors_match_node(self):
        vec_path = REPO_ROOT / "tools" / "shared" / "tests" / "fixtures" / "listenability-vectors.json"
        vectors = json.loads(vec_path.read_text(encoding="utf-8"))
        for tc in vectors["cases"]:
            specs = [
                {
                    "shot_id": s["id"],
                    "display_text": s["display_text"],
                    "cleaned_tts": s.get("tts_text", s["display_text"]),
                    "seg": s,
                }
                for s in tc["segments"]
            ]
            res_v2 = eng.lint_script_listenability(specs, schema_version=2)
            if not tc["expect_block_codes"]:
                self.assertEqual(res_v2["errors"], [], f"{tc['name']} (v2) should pass, got {res_v2['errors']}")
                continue
            self.assertTrue(len(res_v2["errors"]) > 0, f"{tc['name']} (v2) should fail")
            for code in tc["expect_block_codes"]:
                self.assertTrue(
                    any(code in err for err in res_v2["errors"]),
                    f"{tc['name']} (v2) expected {code}, got {res_v2['errors']}",
                )

            res_v1 = eng.lint_script_listenability(specs, schema_version=1)
            self.assertTrue(any("legacy_schema_v1" in w for w in res_v1["warnings"]))
            for code in tc["expect_block_codes"]:
                self.assertFalse(
                    any(code in err for err in res_v1["errors"]),
                    f"{tc['name']} (v1) must not hard-block on {code}",
                )

    def test_ear_check_lock_blocks_before_api_and_survives_fact_ids_edit(self):
        with tempfile.TemporaryDirectory(prefix="ear-lock-") as tmp:
            ep_dir = Path(tmp) / "文案"
            rev_dir = ep_dir / "review"
            rev_dir.mkdir(parents=True, exist_ok=True)
            script_path = ep_dir / "script.json"
            ear_path = rev_dir / "script-ear-check.json"

            script_doc = {
                "schema_version": 2,
                "segments": [
                    {
                        "id": "S01",
                        "display_text": "今天我们把公开账本摊开来算，单台成本多出了一百八十块。",
                        "tts_text": "今天我们把公开账本摊开来算，单台成本多出了一百八十块。",
                        "fact_ids": ["F01"],
                    }
                ],
            }
            script_path.write_text(json.dumps(script_doc, ensure_ascii=False, indent=2), encoding="utf-8")

            # 1) Missing stamp -> RuntimeError, 0 API calls
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api:
                with self.assertRaises(RuntimeError) as ctx:
                    eng.validate_ear_check_gate(ep_dir, script_path, script_doc)
                self.assertIn("盲听签章缺失", str(ctx.exception))
                self.assertEqual(mock_api.call_count, 0)

            # 2) Valid stamp via Node spoken-hash -> PASS
            spoken_hash = eng.compute_spoken_text_hash_via_node(script_path)
            ear_doc = {
                "schema_version": 1,
                "verdict": "PASS",
                "round": 1,
                "p0_count": 0,
                "findings": [],
                "spoken_text_hash": spoken_hash,
                "reviewer_conversation_id": "subagent-ear-test-001",
                "reviewed_at": "2026-12-11T01:00:00Z",
            }
            ear_path.write_text(json.dumps(ear_doc, ensure_ascii=False, indent=2), encoding="utf-8")
            ok_res = eng.validate_ear_check_gate(ep_dir, script_path, script_doc)
            self.assertTrue(ok_res["ok"])

            # 3) D3=B: Only changing fact_ids / metadata MUST keep spoken_text_hash valid
            script_doc["segments"][0]["fact_ids"] = ["F01", "F02"]
            script_doc["segments"][0]["chapterTitle"] = "第一章：新标题"
            script_path.write_text(json.dumps(script_doc, ensure_ascii=False, indent=2), encoding="utf-8")
            ok_after_meta = eng.validate_ear_check_gate(ep_dir, script_path, script_doc)
            self.assertTrue(ok_after_meta["ok"])

            # 4) Editing a single spoken character MUST invalidate stamp before any API call
            script_doc["segments"][0]["display_text"] = "今天我们把公开账本摊开来算，单台成本多出了一百九十块。"
            script_path.write_text(json.dumps(script_doc, ensure_ascii=False, indent=2), encoding="utf-8")
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api:
                with self.assertRaises(RuntimeError) as ctx:
                    eng.validate_ear_check_gate(ep_dir, script_path, script_doc)
                self.assertIn("盲听签章已过期", str(ctx.exception))
                self.assertEqual(mock_api.call_count, 0)

    def test_013ev_original_and_revised_fixture(self):
        orig_path = REPO_ROOT / "项目输出" / "013EV-2026-12-10-01" / "文案" / "script.json"
        revised_path = REPO_ROOT / "tests" / "fixtures" / "013EV-revised.script.json"

        orig = json.loads(orig_path.read_text(encoding="utf-8"))
        orig_specs = [
            {
                "shot_id": s["id"],
                "display_text": s["display_text"],
                "cleaned_tts": s["tts_text"],
                "seg": {**s, "fact_ids": [f"F{i + 1:02d}"]},
            }
            for i, s in enumerate(orig["segments"])
        ]
        res_v1 = eng.lint_script_listenability(orig_specs, schema_version=1)
        self.assertEqual(len(res_v1["errors"]), 0)
        self.assertTrue(any("legacy_schema_v1" in w for w in res_v1["warnings"]))
        self.assertTrue(any("LS10_TRANSLATIONESE" in w for w in res_v1["warnings"]))

        res_v2 = eng.lint_script_listenability(orig_specs, schema_version=2)
        for code in ("LS08_QUESTION_RATIO", "LS09_PACING_VARIANCE", "LS10_INSTITUTION_REPEAT", "LS10_TRANSLATIONESE", "LS11_FOREIGN_CURRENCY_UNANCHORED"):
            self.assertTrue(any(code in e for e in res_v2["errors"]), f"missing {code} in {res_v2['errors']}")

        revised = json.loads(revised_path.read_text(encoding="utf-8"))
        rev_specs = [
            {
                "shot_id": s["id"],
                "display_text": s["display_text"],
                "cleaned_tts": s["tts_text"],
                "seg": s,
            }
            for s in revised["segments"]
        ]
        rev_errors = eng.lint_script_before_tts(rev_specs, profile="investigation", schema_version=2)
        self.assertEqual(rev_errors, [])
        rev_listen = eng.lint_script_listenability(rev_specs, schema_version=2)
        self.assertEqual(rev_listen["errors"], [])
        self.assertEqual(rev_listen["warnings"], [])

    def test_p0_2_missing_schema_version_blocked_on_new_topic_zero_api_calls(self):
        with tempfile.TemporaryDirectory(prefix="p0-2-py-") as tmp:
            topic_dir = Path(tmp) / "014EV-test"
            ep_dir = topic_dir / "文案"
            ep_dir.mkdir(parents=True, exist_ok=True)
            script_path = ep_dir / "script.json"
            script_doc = {
                "segments": [
                    {
                        "id": "S01",
                        "display_text": "单台成本多出一百八十块人民币，这笔账很直接。",
                        "tts_text": "单台成本多出一百八十块人民币，这笔账很直接。",
                    }
                ],
            }
            script_path.write_text(json.dumps(script_doc, ensure_ascii=False, indent=2), encoding="utf-8")

            # 1) resolve_script_schema_via_node & validate_ear_check_gate block with 0 API calls
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api:
                with self.assertRaises(RuntimeError) as ctx:
                    eng.validate_ear_check_gate(ep_dir, script_path, script_doc)
                self.assertIn("schema_version: 2", str(ctx.exception))
                self.assertEqual(mock_api.call_count, 0)

            # 2) main() --lint-only returns non-zero (2) with 0 API calls
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api, \
                 mock.patch.object(sys, "argv", ["tts_doubao_engine.py", "--lint-only", "--episode-dir", str(ep_dir)]):
                rc = eng.main()
                self.assertEqual(rc, 2)
                self.assertEqual(mock_api.call_count, 0)

            # 3) main() normal synthesis path fails before any network call (0 API calls)
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api, \
                 mock.patch.object(eng, "resolve_tts_credentials", return_value={"voice_id": "test"}), \
                 mock.patch.object(sys, "argv", ["tts_doubao_engine.py", "--episode-dir", str(ep_dir)]):
                with self.assertRaises(RuntimeError) as ctx:
                    eng.main()
                self.assertIn("schema_version: 2", str(ctx.exception))
                self.assertEqual(mock_api.call_count, 0)

        # 4) Whitelisted 013EV original script still exits 0 on --lint-only with legacy_schema_v1 & LS10_TRANSLATIONESE
        orig_ep_dir = REPO_ROOT / "项目输出" / "013EV-2026-12-10-01" / "文案"
        with mock.patch.object(eng, "synth_doubao_v3") as mock_api, \
             mock.patch.object(sys, "argv", ["tts_doubao_engine.py", "--lint-only", "--episode-dir", str(orig_ep_dir)]):
            rc = eng.main()
            self.assertEqual(rc, 0)
            self.assertEqual(mock_api.call_count, 0)


if __name__ == "__main__":
    unittest.main()
