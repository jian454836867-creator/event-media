import array
import math
import sys
import unittest
from pathlib import Path

TTS_DIR = Path(__file__).resolve().parent.parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

import tts_doubao_engine as eng  # noqa: E402


def make_sine_pcm_24k(duration_s: float, freq: float = 440.0, amp: int = 8000) -> bytes:
    n = int(round(duration_s * eng.DEFAULT_SR))
    arr = array.array("h", [int(amp * math.sin(2.0 * math.pi * freq * i / eng.DEFAULT_SR)) for i in range(n)])
    return arr.tobytes()


class TestVoiceBlocksAndBeats(unittest.TestCase):
    def test_no_numpy_import(self):
        src = (TTS_DIR / "tts_doubao_engine.py").read_text(encoding="utf-8")
        self.assertNotIn("import numpy", src)
        self.assertNotIn("from numpy", src)

    def test_build_tts_blocks_boundaries(self):
        specs = [
            {"shot_id": "S01", "role_key": "hook", "spoken_text": "第一句结束了。", "raw_tts_text": "第一句结束了。", "gap_s": 0.0, "hold_after_s": 0.0, "speed_pct": 12, "seg": {"actId": "ACT01"}},
            {"shot_id": "S02", "role_key": "setup", "spoken_text": "第二句同一幕。", "raw_tts_text": "第二句同一幕。", "gap_s": 0.5, "hold_after_s": 3.5, "speed_pct": 12, "seg": {"actId": "ACT01", "hold_after_s": 3.5}},
            # S02 有 hold_after_s=3.5 -> S03 必须强制断块
            {"shot_id": "S03", "role_key": "setup", "spoken_text": "第三句没句号，", "raw_tts_text": "第三句没句号，", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 12, "seg": {"actId": "ACT01"}},
            # S03 非强句末标点 -> S04 必须断块
            {"shot_id": "S04", "role_key": "explain", "spoken_text": "第四句切新幕。", "raw_tts_text": "第四句切新幕。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 12, "seg": {"actId": "ACT02"}},
            # S05 显式 voice_block_break -> 必须断块
            {"shot_id": "S05", "role_key": "explain", "spoken_text": "第五句显式断开。", "raw_tts_text": "第五句显式断开。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 12, "seg": {"actId": "ACT02", "voice_block_break": True}},
            # S06 含 [beat=1500ms] -> 必须独立成块
            {"shot_id": "S06", "role_key": "turn", "spoken_text": "答案很残酷。继续看。", "raw_tts_text": "答案很残酷。[beat=1500ms] 继续看。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 12, "seg": {"actId": "ACT02"}},
        ]
        doc = eng.build_tts_blocks(specs, source_spoken_text_hash="abc123", base_speed_pct=12)
        self.assertEqual(doc["source_spoken_text_hash"], "abc123")
        id_groups = [b["segment_ids"] for b in doc["blocks"]]
        self.assertEqual(id_groups, [["S01", "S02"], ["S03"], ["S04"], ["S05"], ["S06"]])

    def test_slice_block_pcm_conservation_800_grid_and_gap_fallback(self):
        # 3 段共 6.0s 24kHz PCM
        block_pcm = make_sine_pcm_24k(6.0)
        seg_texts = ["甲乙丙。", "丁戊己。", "庚辛壬。"]
        events = [
            {"text": "甲乙丙", "start_time": 0.1, "end_time": 1.8},
            # gap = 0.20s -> cut = 1.8 + 0.09 = 1.89s -> 45360 -> nearest 800 grid = 45600
            {"text": "丁戊己", "start_time": 2.0, "end_time": 3.8},
            # gap = 0.25s -> cut = 3.8 + 0.1125 = 3.9125s -> 93900 -> nearest 800 grid = 93600
            {"text": "庚辛壬", "start_time": 4.05, "end_time": 5.8},
        ]
        res = eng.slice_block_pcm_by_word_cursor(block_pcm, events, seg_texts, sr=24000, is_last_block=True)
        self.assertTrue(res["ok"])
        cuts = res["cut_samples"]
        self.assertEqual(cuts[1] % 800, 0)
        self.assertEqual(cuts[2] % 800, 0)
        self.assertEqual(res["boundary_natural_gaps"], [0.2, 0.25])
        # 原始切片采样点之和严格守恒
        raw_sum = sum(len(sl["raw_pcm"]) // 2 for sl in res["slices"])
        self.assertEqual(raw_sum, len(block_pcm) // 2)
        # 内部切口 tail_pad_ms === 0，末段(全片末段) +220ms (5280 samples)
        self.assertEqual(len(res["slices"][0]["wav_pcm"]), len(res["slices"][0]["raw_pcm"]))
        self.assertEqual(len(res["slices"][1]["wav_pcm"]), len(res["slices"][1]["raw_pcm"]))
        self.assertEqual(len(res["slices"][2]["wav_pcm"]) // 2, len(res["slices"][2]["raw_pcm"]) // 2 + round(24000 * 0.22))

        # 模拟 gap < 40ms -> 拒绝硬切，触发单段兜底
        tight_events = [
            {"text": "甲乙丙", "start_time": 0.1, "end_time": 1.98},
            {"text": "丁戊己", "start_time": 2.0, "end_time": 3.8},
            {"text": "庚辛壬", "start_time": 4.05, "end_time": 5.8},
        ]
        fb = eng.slice_block_pcm_by_word_cursor(block_pcm, tight_events, seg_texts, sr=24000)
        self.assertFalse(fb["ok"])
        self.assertEqual(fb["reason"], "gap_too_small")

    def test_stitch_pcm_with_beat_shifts_words_and_aligns_800_grid(self):
        parts = eng.split_text_by_control_tags("答案很残酷。[beat=1650ms] 虫子也爱嗑。")
        self.assertEqual(len(parts), 2)
        self.assertEqual(parts[0]["pause_after"], {"kind": "beat", "ms": 1650})

        p0_pcm = make_sine_pcm_24k(1.0)
        p1_pcm = make_sine_pcm_24k(1.0)
        stitched_pcm, evts, pauses = eng.stitch_pcm_with_control_pauses([
            {"pcm": p0_pcm, "align_events": [{"text": "答案很残酷", "start_time": 0.0, "end_time": 0.9}], "pause_after": {"kind": "beat", "ms": 1650}},
            {"pcm": p1_pcm, "align_events": [{"text": "虫子也爱嗑", "start_time": 0.05, "end_time": 0.9}], "pause_after": None},
        ])
        self.assertEqual(len(pauses), 1)
        inj = pauses[0]["injected_samples"]
        self.assertEqual(inj % 800, 0)
        # 1.0s (24000) + injected + 1.0s (24000)
        self.assertEqual(len(stitched_pcm) // 2, 24000 + inj + 24000)
        # 第二句词轴精确顺延 (24000 + inj) / 24000.0
        expected_shift = (24000 + inj) / 24000.0
        self.assertAlmostEqual(evts[1]["start_time"], expected_shift + 0.05, places=4)

    def test_doubao_nested_words_shift_and_block_slice(self):
        # 验证豆包真实响应格式 {"words": [{"word", "startTime", "endTime"}]} 在 [beat] 拼接与大段回切中的精确同步
        p0_pcm = make_sine_pcm_24k(1.0)
        p1_pcm = make_sine_pcm_24k(1.0)
        stitched_pcm, evts, pauses = eng.stitch_pcm_with_control_pauses([
            {
                "pcm": p0_pcm,
                "align_events": [{"text": "甲乙。", "words": [{"word": "甲", "startTime": 0.0, "endTime": 0.3}, {"word": "乙", "startTime": 0.3, "endTime": 0.6}, {"word": "。", "startTime": 0.6, "endTime": 0.6}]}],
                "pause_after": {"kind": "beat", "ms": 1400},
            },
            {
                "pcm": p1_pcm,
                "align_events": [{"text": "丙丁。", "words": [{"word": "丙", "startTime": 0.05, "endTime": 0.35}, {"word": "丁", "startTime": 0.35, "endTime": 0.7}, {"word": "。", "startTime": 0.7, "endTime": 0.7}]}],
                "pause_after": None,
            },
        ])
        inj = pauses[0]["injected_samples"]
        expected_shift = (24000 + inj) / 24000.0
        self.assertAlmostEqual(evts[1]["words"][0]["startTime"], expected_shift + 0.05, places=4)
        self.assertAlmostEqual(evts[1]["words"][1]["endTime"], expected_shift + 0.7, places=4)

        block_pcm = make_sine_pcm_24k(4.0)
        nested_block_events = [
            {"text": "第一段。", "words": [{"word": "第", "startTime": 0.0, "endTime": 0.4}, {"word": "一", "startTime": 0.4, "endTime": 0.8}, {"word": "段", "startTime": 0.8, "endTime": 1.2}, {"word": "。", "startTime": 1.2, "endTime": 1.2}]},
            {"text": "第二段。", "words": [{"word": "第", "startTime": 1.6, "endTime": 2.0}, {"word": "二", "startTime": 2.0, "endTime": 2.5}, {"word": "段", "startTime": 2.5, "endTime": 3.0}, {"word": "。", "startTime": 3.0, "endTime": 3.0}]},
        ]
        res = eng.slice_block_pcm_by_word_cursor(block_pcm, nested_block_events, ["第一段。", "第二段。"], sr=24000)
        self.assertTrue(res["ok"])
        sl0_words, sl1_words = res["slices"][0]["align_events"][0]["words"], res["slices"][1]["align_events"][0]["words"]
        self.assertEqual("".join(w["word"] for w in sl0_words), "第一段。")
        self.assertEqual("".join(w["word"] for w in sl1_words), "第二段。")
        self.assertGreater(sl1_words[0]["startTime"], 0.05)

    def test_extract_display_to_spoken_rewrites(self):
        rws = eng.extract_display_to_spoken_rewrites(
            "实测功耗压到 15W/cm²，延迟 < 2.4ms。",
            "实测功耗压到每平方厘米十五瓦，延迟不到二点四毫秒。",
        )
        tokens = {(r["display_token"], r["spoken_token"]) for r in rws}
        self.assertIn(("15W/cm²", "每平方厘米十五瓦"), tokens)
        self.assertIn(("< 2.4ms", "不到二点四毫秒"), tokens)

    def test_three_tier_gap_role_speed_and_comma_beat_closure(self):
        self.assertEqual(eng.DEFAULT_SPEED_PCT, 5)
        # 角色微变速：hook/explain 维持 +5%，turn/climax 微缓至 +3%，payoff/bookend 微缓至 +2%
        self.assertEqual(eng.resolve_segment_speed_pct({}, "hook", 5), 5)
        self.assertEqual(eng.resolve_segment_speed_pct({}, "explain", 5), 5)
        self.assertEqual(eng.resolve_segment_speed_pct({}, "turn", 5), 3)
        self.assertEqual(eng.resolve_segment_speed_pct({}, "climax", 5), 3)
        self.assertEqual(eng.resolve_segment_speed_pct({}, "payoff", 5), 2)
        self.assertEqual(eng.resolve_segment_speed_pct({}, "bookend", 5), 2)
        # 分镜级私调 speed_pct 已被默认契约死锁禁用（resolve_segment_speed_pct 仅由角色契约驱动，且前置门禁硬阻断）
        self.assertEqual(eng.resolve_segment_speed_pct({"speed_pct": 15}, "explain", 5), 5)
        lock_errs = eng.validate_default_contract_lock(
            {
                "topic_id": "099EV-2026-12-30-01",
                "schema_version": 2,
                "voice": {"voice_id": "custom_voice", "speed_pct": 8},
                "segments": [
                    {"id": "S01", "speed_pct": 10, "voice_direction": "压低嗓音", "display_text": "测试。", "tts_text": "测试。"}
                ],
            },
            schema_version=2,
        )
        self.assertTrue(any("CONTRACT_SPEED_PCT_LOCKED" in e for e in lock_errs))
        self.assertTrue(any("CONTRACT_VOICE_ID_LOCKED" in e for e in lock_errs))
        self.assertTrue(any("CONTRACT_SEGMENT_VOICE_OVERRIDE_LOCKED" in e for e in lock_errs))
        # 历史豁免选题保持只读兼容
        self.assertEqual(
            eng.validate_default_contract_lock(
                {"topic_id": "016EV-2026-12-12-01", "schema_version": 2, "voice": {"speed_pct": 12}},
                schema_version=2,
            ),
            [],
        )

        # 三级换气梯度：首段 0.0s，同幕 0.50s，跨幕自动升至 0.90s（含模板写死的 0.5s 跨幕段），显式非常规值保留
        self.assertEqual(eng.resolve_effective_segment_gap_s(0, 0.5, prev_act_id="", cur_act_id="CH01"), 0.0)
        self.assertEqual(eng.resolve_effective_segment_gap_s(1, None, prev_act_id="CH01", cur_act_id="CH01"), 0.5)
        self.assertEqual(eng.resolve_effective_segment_gap_s(2, None, prev_act_id="CH01", cur_act_id="CH02"), 0.9)
        self.assertEqual(eng.resolve_effective_segment_gap_s(2, 0.5, prev_act_id="CH01", cur_act_id="CH02"), 0.9)
        self.assertEqual(eng.resolve_effective_segment_gap_s(2, 0.25, prev_act_id="CH01", cur_act_id="CH02"), 0.25)

        # 同幕内 turn/climax/bookend 独立成块，防止转折语气与微缓语速被 explain 稀释
        specs = [
            {"shot_id": "S01", "role_key": "explain", "spoken_text": "第一段常规拆解。", "raw_tts_text": "第一段常规拆解。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 5, "seg": {"actId": "CH02"}},
            {"shot_id": "S02", "role_key": "turn", "spoken_text": "第二段同幕翻盘。", "raw_tts_text": "第二段同幕翻盘。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 3, "seg": {"actId": "CH02"}},
            {"shot_id": "S03", "role_key": "explain", "spoken_text": "第三段继续拆解。", "raw_tts_text": "第三段继续拆解。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 5, "seg": {"actId": "CH02"}},
            {"shot_id": "S04", "role_key": "explain", "spoken_text": "第四段同幕合并。", "raw_tts_text": "第四段同幕合并。", "gap_s": 0.5, "hold_after_s": 0.0, "speed_pct": 5, "seg": {"actId": "CH02"}},
        ]
        doc = eng.build_tts_blocks(specs, source_spoken_text_hash="h1", base_speed_pct=5)
        self.assertEqual([b["segment_ids"] for b in doc["blocks"]], [["S01"], ["S02"], ["S03", "S04"]])
        self.assertEqual(doc["blocks"][1]["dominant_role"], "turn")
        self.assertEqual(doc["blocks"][1]["speed_pct"], 3)

        # 逗号后跟 >=1000ms [beat] 自动将前半子块闭合为句号「。」，避免豆包悬停尾音；<1000ms [breath] 保持原标点
        beat_parts = eng.split_text_by_control_tags("几十年的重担，[beat=1300ms] 真不算轻。")
        self.assertEqual(beat_parts[0]["text"], "几十年的重担。")
        self.assertEqual(beat_parts[0]["pause_after"], {"kind": "beat", "ms": 1300})
        breath_parts = eng.split_text_by_control_tags("先算硬件成本，[breath=500ms] 再看渠道分成。")
        self.assertEqual(breath_parts[0]["text"], "先算硬件成本，")
        self.assertEqual(breath_parts[0]["pause_after"], {"kind": "breath", "ms": 500})

    def test_deliver_48k_segment_wav_iterates_true_peak_to_target(self) -> None:
        import tempfile
        from unittest import mock

        calls = {"n": 0}
        measured = [
            {"input_i": "-16.1", "input_tp": "-0.85"},
            {"input_i": "-16.5", "input_tp": "-0.92"},
            {"input_i": "-16.8", "input_tp": "-1.22"},
        ]

        def fake_measure(*_args, **_kwargs):
            idx = min(calls["n"], len(measured) - 1)
            calls["n"] += 1
            return measured[idx]

        pcm = b"\x00\x10" * 1600
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = Path(tmp) / "S24.wav"
            with mock.patch.object(eng, "write_pcm_to_48k_wav", return_value=0.1), mock.patch.object(
                eng, "measure_loudnorm_wav", side_effect=fake_measure
            ):
                _, w_lufs, w_tp = eng._deliver_48k_segment_wav(pcm, wav_path, refine_threshold_lu=0.80)
        self.assertLessEqual(w_tp, -1.0)
        self.assertEqual(calls["n"], 3)
        self.assertAlmostEqual(w_lufs, -16.8, places=2)


if __name__ == "__main__":
    unittest.main()
