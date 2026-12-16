import sys
import unittest
from pathlib import Path

TTS_DIR = Path(__file__).resolve().parent.parent
if str(TTS_DIR) not in sys.path:
    sys.path.insert(0, str(TTS_DIR))

from tts_doubao_engine import (  # noqa: E402
    DEFAULT_CHAPTER_GAP_S,
    DEFAULT_SEGMENT_GAP_S,
    DEFAULT_SPEED_PCT,
    EXPRESSIVE_BASE_INSTRUCTIONS,
    ROLE_PRESETS,
    lint_script_before_tts,
    measure_caption_visual_chars,
)


class TestTtsOpeningLint(unittest.TestCase):
    def test_opening_blacklist_uses_195_net_chars_excluding_punctuation(self) -> None:
        # 标点密集的开场段：原始含标点长度 > 165，但剔除标点与空白后净字数仅约 154 字（< 195）
        # 旧逻辑按 len(opening_acc) < 165 会提前截断，漏掉第 2 段的开场黑名单套话；新逻辑必须拦截
        seg1 = "，。！？；：、".join(["这是一句短口播"] * 20)  # 20*7=140 净字（<=148）
        seg2 = "那你付的这笔钱到底买到了什么？"
        errors = lint_script_before_tts(
            [
                {"shot_id": "S01", "display_text": seg1, "cleaned_tts": seg1},
                {"shot_id": "S02", "display_text": seg2, "cleaned_tts": seg2},
            ],
            profile="investigation",
        )
        self.assertTrue(
            any("开场 30s 黑名单" in e for e in errors),
            f"Expected opening blacklist error when net chars < 195, got: {errors}",
        )

    def test_visual_width_matches_node_ssot(self) -> None:
        # 10 个中文字 + 14 个 ASCII 字符（10 + 14*0.55 = 17.7 -> 18 <= 22），旧 len()=24 会误杀
        mixed = "电池能量密度达到 3,464 Wh/kg 左右"
        self.assertEqual(measure_caption_visual_chars(mixed), 18)
        errors = lint_script_before_tts(
            [{"shot_id": "S01", "display_text": mixed, "cleaned_tts": "电池能量密度达到 3,464 瓦时每公斤左右"}],
            profile="investigation",
        )
        self.assertEqual(errors, [], f"Expected mixed CJK+ASCII <= 22 visual width to pass, got: {errors}")

        # 23 个纯中文字符必须被拦
        too_long = "这是一条超过了二十二个中文字符视觉宽度上限的测试句子"
        errors_long = lint_script_before_tts(
            [{"shot_id": "S02", "display_text": too_long, "cleaned_tts": too_long}],
            profile="investigation",
        )
        self.assertTrue(any("单句超长" in e for e in errors_long), f"Expected over-22 visual width error, got: {errors_long}")

    def test_parent_shot_net_chars_over_limit_is_blocked(self) -> None:
        # 22 * 7 = 154 净字 > 148 上限，零费用预检必须阻断要求拆母分镜
        over_shot = "，".join(["这一段话很短凑字数"] * 17)  # 17 * 9 = 153 净字
        errors = lint_script_before_tts(
            [{"shot_id": "S03", "display_text": over_shot, "cleaned_tts": over_shot}],
            profile="investigation",
        )
        self.assertTrue(
            any("母分镜净字数" in e and "拆分为两个母分镜" in e for e in errors),
            f"Expected >148 net chars pre-TTS blocker, got: {errors}",
        )

    def test_spoken_script_persona_banned_words_blocked_pre_tts(self) -> None:
        bad = "总而言之，这项技术正在赋能行业（见表格说明）。"
        errors = lint_script_before_tts(
            [{"shot_id": "S04", "display_text": bad, "cleaned_tts": bad}],
            profile="investigation",
        )
        self.assertTrue(any("SP01_ZONG_ER_YAN_ZHI" in e for e in errors), f"Missing SP01 in {errors}")
        self.assertTrue(any("SP06_FU_NENG" in e for e in errors), f"Missing SP06 in {errors}")
        self.assertTrue(any("SP12_PAREN_ASIDE" in e for e in errors), f"Missing SP12 in {errors}")

    def test_segment_gap_is_half_second_and_instructions_keep_steady_pacing(self) -> None:
        self.assertEqual(DEFAULT_SPEED_PCT, 5)
        self.assertEqual(DEFAULT_SEGMENT_GAP_S, 0.5)
        self.assertEqual(DEFAULT_CHAPTER_GAP_S, 0.9)
        self.assertEqual(ROLE_PRESETS["hook"]["gap_before_s"], 0.0)
        for role, preset in ROLE_PRESETS.items():
            if role != "hook":
                self.assertEqual(preset["gap_before_s"], 0.5, f"{role} gap_before_s 应为 0.5s")
            joined = " ".join(preset["instructions"])
            for volatile_phrase in ("语速略微放慢", "明显沉下来", "略微贴近话筒"):
                self.assertNotIn(volatile_phrase, joined, f"{role} 不应包含会导致忽快忽慢的指令: {volatile_phrase}")
        self.assertTrue(any("统一稳定的音色厚度" in line for line in EXPRESSIVE_BASE_INSTRUCTIONS))
        self.assertTrue(any("自然留出气口" in line for line in EXPRESSIVE_BASE_INSTRUCTIONS))


if __name__ == "__main__":
    unittest.main()
