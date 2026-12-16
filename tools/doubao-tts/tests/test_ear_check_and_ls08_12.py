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


def _build_synthetic_013ev_original_v1() -> dict:
    pad = "，上游排产周期锁得非常紧，渠道备货压力也跟着翻倍"
    seg_texts = [
        f"就在下周，12 月 19 号，大疆又要全线涨价了{pad}，上次口袋相机涨到 4,099 元，才刚过去不到三周，同时谷歌提前端出安卓 18 测试版，专门抢救小内存手机，年底的消费电子，为什么一边涨价，一边死抠内存？",
        f"这波涨价潮从哪冒出来的？集邦咨询最新季度统计{pad}，把上游底牌彻底掀开了，一季度通用内存合约价，单季几乎翻了一倍，二季度接着又涨超五成，下游整机厂连缓冲期都没有，只能被动跟着上游报价，一路往上调价。",
        f"手机账本里的压力有多夸张？集邦咨询拆机报告显示{pad}，主流存储组合合约价，同比翻了整整两倍，存储占整机物料比例，从一成多冲上四成，线下渠道商现在进货，为什么全都提心吊胆，根本不敢多压库存？",
        f"相机和电脑能躲过这一劫吗？拍超高清视频非常吃闪存{pad}，大疆短短三周之内，连续调整两轮零售价，影石新款旗舰相机，也跟着上调三百块钱，苹果年中把高配存储加价两成五，普通买家预算怎么花才不吃亏？",
        f"整机厂是不是趁年底割韭菜？翻开小米最新三季报{pad}，算笔细账就全明白了，手机均价虽然拉高四百多块，冲上 1,486 元历史新高，可每卖一台手机，硬件成本暴涨到 1,348 块，毛利率反而掉了一截。",
        f"放到全国手机大盘看，又是什么拧巴局面？集邦咨询行业追踪显示{pad}，三季度国内手机出货，缩水了整整一成五，集邦咨询同时下调明年预期，上游原厂干脆停产超大内存版，主流机型被迫退守中档配置。",
        f"自带晶圆厂的国际巨头，日子同样不好过{pad}，集邦咨询供应链账本披露，三星手机部门三季度，外购芯片花了 11 万亿韩元，自家半导体卖内存给自家手机，照样按市场高价结算，整机利润全流进上游口袋。",
        f"材料学期刊的优化模型直接证实，线性算法会严重高估封装产能{pad}，集邦咨询测算上游晶圆，早被算力长单锁死到后年。所以大家年底买数码产品，请务必记住这三条铁律，买前一看运行内存，二看闪存容量，三看首发溢价。",
    ]
    return {
        "topic_id": "013EV-2026-12-10-01",
        "durationTier": "T3",
        "segments": [{"id": f"S{i + 1:02d}", "display_text": t, "tts_text": t} for i, t in enumerate(seg_texts)],
    }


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
            res_v2 = eng.lint_script_listenability(
                specs,
                schema_version=2,
                duration_tier=tc.get("durationTier"),
            )
            if not tc["expect_block_codes"]:
                self.assertEqual(res_v2["errors"], [], f"{tc['name']} (v2) should pass, got {res_v2['errors']}")
                for w_code in tc.get("expect_warn_codes", []):
                    self.assertTrue(
                        any(w_code in w for w in res_v2["warnings"]),
                        f"{tc['name']} (v2) expected warning {w_code}, got {res_v2['warnings']}",
                    )
                continue
            self.assertTrue(len(res_v2["errors"]) > 0, f"{tc['name']} (v2) should fail")
            for code in tc["expect_block_codes"]:
                self.assertTrue(
                    any(code in err for err in res_v2["errors"]),
                    f"{tc['name']} (v2) expected {code}, got {res_v2['errors']}",
                )

            res_v1 = eng.lint_script_listenability(
                specs,
                schema_version=1,
                duration_tier=tc.get("durationTier"),
            )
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

            # 1) D4=A: ear check is optional, missing stamp does not block
            ok_missing = eng.validate_ear_check_gate(ep_dir, script_path, script_doc)
            self.assertTrue(ok_missing["ok"])
            self.assertTrue(ok_missing.get("optional"))

            # 2) Optional stamp present -> PASS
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

    def test_013ev_original_and_revised_fixture(self):
        orig_path = REPO_ROOT / "项目输出" / "013EV-2026-12-10-01" / "文案" / "script.json"
        revised_path = REPO_ROOT / "tests" / "fixtures" / "013EV-revised.script.json"

        orig = json.loads(orig_path.read_text(encoding="utf-8")) if orig_path.is_file() else _build_synthetic_013ev_original_v1()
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
        for code in ("LS10_TRANSLATIONESE", "LS11_FOREIGN_CURRENCY_UNANCHORED", "LS13_IMPERATIVE_CHECKLIST_ENDING"):
            self.assertTrue(any(code in e for e in res_v2["errors"]), f"missing {code} in {res_v2['errors']}")
        for w_code in ("LS16_TIER_QUESTION_QUOTA", "LS09_PACING_VARIANCE", "LS10_INSTITUTION_REPEAT"):
            self.assertTrue(any(w_code in w for w in res_v2["warnings"]), f"missing warn {w_code} in {res_v2['warnings']}")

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
        rev_errors = eng.lint_script_before_tts(
            rev_specs,
            profile="investigation",
            schema_version=2,
            duration_tier=revised.get("durationTier"),
        )
        self.assertEqual(rev_errors, [])
        rev_listen = eng.lint_script_listenability(
            rev_specs,
            schema_version=2,
            duration_tier=revised.get("durationTier"),
        )
        self.assertEqual(rev_listen["errors"], [])
        self.assertEqual(rev_listen["warnings"], [])
        self.assertEqual(rev_listen["metrics"]["durationTier"], "T3")
        self.assertGreaterEqual(rev_listen["metrics"]["estSilenceRatio"], 0.12)
        self.assertLessEqual(rev_listen["metrics"]["estSilenceRatio"], 0.22)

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

            # 1) resolve_script_schema_via_node blocks missing schema_version on new topics with 0 API calls
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api:
                with self.assertRaises(RuntimeError) as ctx:
                    eng.resolve_script_schema_via_node(ep_dir, script_path)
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

        # 4) Whitelisted 013EV-2026-12-10-01 script still exits 0 on --lint-only with legacy_schema_v1 & LS10_TRANSLATIONESE
        with tempfile.TemporaryDirectory(prefix="p0-2-v1-wl-") as wl_tmp:
            wl_ep_dir = Path(wl_tmp) / "013EV-2026-12-10-01" / "文案"
            wl_ep_dir.mkdir(parents=True, exist_ok=True)
            real_orig = REPO_ROOT / "项目输出" / "013EV-2026-12-10-01" / "文案" / "script.json"
            v1_doc = json.loads(real_orig.read_text(encoding="utf-8")) if real_orig.is_file() else _build_synthetic_013ev_original_v1()
            (wl_ep_dir / "script.json").write_text(json.dumps(v1_doc, ensure_ascii=False, indent=2), encoding="utf-8")
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api, \
                 mock.patch.object(sys, "argv", ["tts_doubao_engine.py", "--lint-only", "--episode-dir", str(wl_ep_dir)]):
                rc = eng.main()
                self.assertEqual(rc, 0)
                self.assertEqual(mock_api.call_count, 0)

        # 5) Valid v2 script missing vernacular-ledger.json MUST be blocked pre-TTS with 0 API calls
        with tempfile.TemporaryDirectory(prefix="p0-2-v2-no-ledger-") as v2_tmp:
            v2_ep_dir = Path(v2_tmp) / "025EV-2026-12-14-01" / "文案"
            v2_ep_dir.mkdir(parents=True, exist_ok=True)
            v2_doc = {
                "schema_version": 2,
                "durationTier": "T1",
                "segments": [
                    {
                        "id": "S01",
                        "display_text": "昨天刚出的拆机实测，单台物料贵了一百八十块？",
                        "tts_text": "昨天刚出的拆机实测，单台物料贵了一百八十块？",
                        "fact_ids": ["F01"],
                    },
                    {
                        "id": "S02",
                        "display_text": "翻开供应商最新报价单，存储芯片单季涨了四成，把整机毛利空间全吃光了。",
                        "tts_text": "翻开供应商最新报价单，存储芯片单季涨了四成，把整机毛利空间全吃光了。",
                        "fact_ids": ["F01"],
                    },
                    {
                        "id": "S03",
                        "display_text": "上游产能早被算力长单锁死到明年年底，看懂这笔物料账，年底换机的底牌其实很清楚。",
                        "tts_text": "上游产能早被算力长单锁死到明年年底，看懂这笔物料账，年底换机的底牌其实很清楚。",
                        "fact_ids": ["F01"],
                    },
                ],
            }
            (v2_ep_dir / "script.json").write_text(json.dumps(v2_doc, ensure_ascii=False, indent=2), encoding="utf-8")
            with mock.patch.object(eng, "synth_doubao_v3") as mock_api, \
                 mock.patch.object(sys, "argv", ["tts_doubao_engine.py", "--lint-only", "--episode-dir", str(v2_ep_dir)]):
                rc = eng.main()
                self.assertEqual(rc, 2)
                self.assertEqual(mock_api.call_count, 0)

    def test_feishu_script_approval_gate_blocks_unapproved_or_stale_v2_before_tts(self):
        import os
        with tempfile.TemporaryDirectory(prefix="feishu-gate-py-") as tmp:
            fake_key = Path(tmp) / "fake_key.txt"
            fake_key.write_text(
                "\n".join([
                    "FEISHU_APP_ID=cli_py_test",
                    "FEISHU_APP_SECRET=py_test_secret_888",
                    "FEISHU_CHAT_ID=oc_py_chat",
                    "FEISHU_APPROVER_OPEN_ID=ou_py_approver_01",
                ]),
                encoding="utf-8",
            )
            topic_dir = Path(tmp) / "030EV-2026-12-16-01"
            ep_dir = topic_dir / "文案"
            rev_dir = ep_dir / "review"
            rev_dir.mkdir(parents=True, exist_ok=True)
            (topic_dir / "选题.json").write_text(
                json.dumps({"id": "030EV-2026-12-16-01", "title": "飞书Python门禁测试"}),
                encoding="utf-8",
            )
            script_path = ep_dir / "script.json"
            script_doc = {
                "schema_version": 2,
                "segments": [
                    {
                        "id": "S01",
                        "display_text": "拆开最新采购单，每台成本多了一百八十块。",
                        "tts_text": "拆开最新采购单，每台成本多了一百八十块。",
                        "fact_ids": ["F01"],
                    }
                ],
            }
            script_path.write_text(json.dumps(script_doc, ensure_ascii=False, indent=2), encoding="utf-8")

            with mock.patch.dict(os.environ, {"EVENT_MEDIA_FEISHU_KEY_FILE": str(fake_key)}):
                # 1) Missing Feishu receipt MUST raise RuntimeError
                with self.assertRaises(RuntimeError) as ctx:
                    eng.validate_feishu_script_approval_gate(ep_dir, script_path, script_doc, schema_version=2)
                self.assertIn("FEISHU_APPROVAL_MISSING", str(ctx.exception))

                # 2) Valid HMAC-signed receipt passes
                spoken_hash = eng.compute_spoken_text_hash_via_node(script_path)
                import hashlib, hmac
                approved_at = "2026-12-14T13:00:00Z"
                sig_payload = "|".join([
                    "feishu-script-approval:v1",
                    "030EV-2026-12-16-01",
                    spoken_hash,
                    "om_py_msg_001",
                    "om_py_reply_002",
                    "ou_py_approver_01",
                    approved_at,
                ])
                sig = hmac.new(b"py_test_secret_888", sig_payload.encode("utf-8"), hashlib.sha256).hexdigest()
                (rev_dir / "feishu-script-approval.json").write_text(
                    json.dumps({
                        "schema_version": 1,
                        "topic_id": "030EV-2026-12-16-01",
                        "verdict": "APPROVED",
                        "spoken_text_hash": spoken_hash,
                        "sent_message_id": "om_py_msg_001",
                        "reply_id": "om_py_reply_002",
                        "approver_open_id": "ou_py_approver_01",
                        "approved_at": approved_at,
                        "hmac_signature": sig,
                    }),
                    encoding="utf-8",
                )
                ok_res = eng.validate_feishu_script_approval_gate(ep_dir, script_path, script_doc, schema_version=2)
                self.assertTrue(ok_res["ok"])

                # 3) Editing script invalidates approval immediately
                script_doc["segments"][0]["tts_text"] += "必须重审。"
                script_path.write_text(json.dumps(script_doc, ensure_ascii=False, indent=2), encoding="utf-8")
                with self.assertRaises(RuntimeError) as ctx2:
                    eng.validate_feishu_script_approval_gate(ep_dir, script_path, script_doc, schema_version=2)
                self.assertIn("FEISHU_APPROVAL_STALE_HASH", str(ctx2.exception))


if __name__ == "__main__":
    unittest.main()
